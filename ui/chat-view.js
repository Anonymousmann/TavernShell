// Chat view: tags ST's real messages so chat-view.css can restyle them, and renders OOC notes.
export function init(api) {
    if (!api.active) return;
    const { st } = api;
    st.limitSwipeGesturesToLastMessage();  // swipe = new reply only on the last message, not on chips/composer
    st.enableZoomOutsideClose();           // tap outside an enlarged picture = its ✕

    // ---- OOC helpers ----
    let oocCache;  // parsed once, cleared when settings change (this ran for every message on every streamed word)
    function oocParts() {
        if (oocCache !== undefined) return oocCache;
        return (oocCache = oocParts0());
    }
    function oocParts0() {
        const fmt = String(api.settings.oocFormat || '');
        const i = fmt.indexOf('{{text}}');
        if (i < 0) return null;
        const prefix = fmt.slice(0, i).trim();
        const suffix = fmt.slice(i + 8).trim();
        if (!prefix && !suffix) return null;
        const raw = prefix.replace(/^[\s([{<*_~"'-]+/, '').replace(/\s+$/, '');
        // Long formats carry instructions for the AI; show a short label instead.
        const label = raw && raw.length <= 12 ? raw : 'OOC:';
        return { prefix, suffix, label };
    }

    function firstTextNode(el) {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) if (n.nodeValue.trim()) return n;
        return null;
    }
    function lastTextNode(el) {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n, last = null;
        while ((n = w.nextNode())) if (n.nodeValue.trim()) last = n;
        return last;
    }

    function unwrapOoc(mes) {
        mes.querySelectorAll('.mes_text p.ts-ooc').forEach((p) => {
            if (p.dataset.tsOrig !== undefined) p.innerHTML = p.dataset.tsOrig;
            delete p.dataset.tsOrig;
            p.classList.remove('ts-ooc');
        });
        mes.classList.remove('ts-ooc-only');
    }

    function decorateOoc(mes, parts) {
        const text = mes.querySelector('.mes_text');
        if (!text || text.querySelector('textarea')) return;
        if (!parts) { unwrapOoc(mes); return; }
        text.querySelectorAll(':scope > p').forEach((p) => {
            if (p.classList.contains('ts-ooc')) return;
            const t = p.textContent.trim();
            if (!t.startsWith(parts.prefix) || !t.endsWith(parts.suffix)) return;
            if (t.length < parts.prefix.length + parts.suffix.length) return;
            const first = firstTextNode(p);
            const last = lastTextNode(p);
            if (!first || !last) return;
            const lead = first.nodeValue.match(/^\s*/)[0];
            if (!first.nodeValue.slice(lead.length).startsWith(parts.prefix)) return;
            p.dataset.tsOrig = p.innerHTML;
            // cut the suffix first (it may live in the same node as the prefix)
            if (parts.suffix) {
                const trail = last.nodeValue.match(/\s*$/)[0];
                const body = last.nodeValue.slice(0, last.nodeValue.length - trail.length);
                if (body.endsWith(parts.suffix)) last.nodeValue = body.slice(0, body.length - parts.suffix.length);
            }
            first.nodeValue = first.nodeValue.slice(lead.length + parts.prefix.length).replace(/^\s+/, '');
            const b = document.createElement('b');
            b.className = 'ts-ooc-label';
            b.textContent = parts.label.endsWith(':') ? parts.label : parts.label + ':';
            p.insertBefore(b, p.firstChild);
            p.classList.add('ts-ooc');
        });
        const kids = [...text.childNodes].filter((n) => !(n.nodeType === 3 && !n.nodeValue.trim()));
        const only = kids.length > 0 && kids.every((n) => n.nodeType === 1 && n.matches('p.ts-ooc'));
        mes.classList.toggle('ts-ooc-only', only);
    }

    // ---- per-message tagging ----
    function decorate(mes) {
        try { decorate0(mes); } catch (e) { console.error('[TavernShell] chat-view decorate failed', e); }
    }
    function decorate0(mes) {
        if (!mes?.isConnected) return;
        const img = mes.querySelector('.mesAvatarWrapper .avatar img');
        if (img) {
            img.classList.add('ts-avatar');
            img.parentElement.classList.add('ts-avatar-wrap');
        }
        let m = null;
        try { m = st.ctx().chat?.[Number(mes.getAttribute('mesid'))]; } catch { /* ignore */ }
        const isSys = mes.getAttribute('is_system') === 'true';
        const real = !!m && (m.is_system && (m.extra?.type || m.name === 'System' || mes.classList.contains('smallSysMes')));
        mes.classList.toggle('ts-sys', isSys && (real || mes.classList.contains('smallSysMes') || !m));
        mes.classList.toggle('ts-hidden', isSys && !mes.classList.contains('ts-sys'));
        decorateOoc(mes, oocParts());
        // Token count from ST's saved data, shown after the time (ST's own counter sits in the
        // hidden avatar column, so it would vanish on your messages).
        const time = mes.querySelector('.timestamp');
        if (time) {
            const n = st.getMessageTokens(Number(mes.getAttribute('mesid')));
            // Short clock ("1:45 PM") from ST's long date, for looks that show it with CSS (One). ST's text stays in the page.
            const clock = /\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?/i.exec(time.textContent);
            if (clock) time.dataset.tsTime = clock[0]; else delete time.dataset.tsTime;
            if (n) time.dataset.tsTok = `${n}t`; else delete time.dataset.tsTok;
        }
    }

    // Model icon + token count come from ST's own options; switch them on once.
    if (api.settings.messageMeta) { try { st.enableMessageMeta(); } catch { /* ST not ready */ } }

    // New messages slide in; messages loaded with a chat do not (no load cascade).
    let quiet = true;
    const calm = () => { quiet = true; setTimeout(() => { quiet = false; }, 800); };
    calm();
    st.on('CHAT_CHANGED', calm);
    st.on('MORE_MESSAGES_LOADED', calm);
    function enter(mes) {
        if (quiet || !mes || mes.dataset.tsEntered) return;
        mes.dataset.tsEntered = '1';
        mes.classList.add('ts-enter');
        mes.addEventListener('animationend', () => mes.classList.remove('ts-enter'), { once: true });
    }

    st.forEachMessage(decorate);
    // Token count is saved when a reply finishes; refresh the newest messages then.
    st.on('GENERATION_ENDED', () => setTimeout(() => {
        [...document.querySelectorAll('#chat .mes')].slice(-2).forEach(decorate);
    }, 300));

    // Safety net: messages added or changed without a render event. Only the messages that actually changed
    // are looked at (it used to re-check every message in the chat for every streamed word).
    const chat = document.getElementById('chat');
    if (chat) {
        const dirty = new Set();
        let queued = false;
        const flush = () => {
            queued = false;
            for (const m of dirty) {
                if (!m.isConnected) continue;
                // ts-editing: this message is being edited (ST puts a textarea in it). CSS hook.
                m.classList.toggle('ts-editing', !!m.querySelector('.edit_textarea'));
                if (!m.dataset.tsSeen || !m.querySelector('.ts-avatar')) {
                    if (!m.dataset.tsSeen && !m.nextElementSibling?.classList.contains('mes')) enter(m);  // newest message (the status pill may sit after it)
                    m.dataset.tsSeen = '1';
                    decorate(m);
                } else if (!m.querySelector('textarea')) {
                    decorateOoc(m, oocParts());
                }
            }
            dirty.clear();
        };
        new MutationObserver((muts) => {
            for (const mu of muts) {
                if (mu.target === chat) {
                    mu.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('mes')) dirty.add(n); });
                } else {
                    const m = mu.target.nodeType === 1 ? mu.target.closest('.mes') : mu.target.parentElement?.closest('.mes');
                    if (m) dirty.add(m);
                }
            }
            if (dirty.size && !queued) { queued = true; requestAnimationFrame(flush); }
        }).observe(chat, { childList: true, subtree: true });
    }

    // "…" menu: close it after an action is picked (ST only closes it on a tap outside).
    if (chat) {
        chat.addEventListener('click', (e) => {
            if (!e.target.closest?.('.extraMesButtons.visible > div')) return;
            setTimeout(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })), 60);
        });
    }

    // Format changed: undo old wrapping, apply new.
    document.addEventListener('ts:settings-changed', () => {
        oocCache = undefined;
        document.querySelectorAll('#chat .mes').forEach((m) => { unwrapOoc(m); decorate(m); });
    });
}
