// Pin a memory (v0.4.0): "Remember this" in a message's "…" menu saves a short fact (the message, or the selected part)
// in the chat file (chat metadata 'ts_memories', max 20) and sends them to the AI as a note near the newest messages.
// A thumbtack shows in the header of a pinned message; the "Memories" sheet (event ts:memories) lists, edits, deletes.
// Classic mode: nothing.

const KEY = 'tavernshell_memories';
const MAX = 20;
const CUT = 300;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
const clean = (s) => String(s || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\s+/g, ' ').trim();
const clip = (s) => (s.length <= CUT ? s : s.slice(0, CUT).replace(/\s+\S*$/, '') + '…');

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const chat = document.getElementById('chat');
    let openNow = false;

    // ---- the note for the AI ----
    function apply() {
        const list = st.inChat?.() === false ? [] : st.memories();
        const text = list.length ? 'Key facts to remember:\n' + list.map((m) => `- ${m.who ? m.who + ': ' : ''}${m.text}`).join('\n') : '';
        st.setInjection(KEY, text, 4);
    }
    st.on('CHAT_CHANGED', () => setTimeout(() => { apply(); marks(); }, 0));
    st.on('GENERATION_STARTED', apply);
    apply();

    // ---- selection inside a message (a tap on the menu item can clear it, so keep the last one briefly) ----
    let sel = null;
    document.addEventListener('selectionchange', () => {
        if (document.activeElement?.matches('textarea, input')) return; // typing also fires this, once per letter
        const s = window.getSelection();
        const t = s && !s.isCollapsed ? s.toString().trim() : '';
        const mes = t && s.anchorNode ? (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement)?.closest('#chat .mes .mes_text') : null;
        if (mes) sel = { mes: mes.closest('.mes'), text: t, at: Date.now() };
    });

    // ---- pin ----
    function pin(mes) {
        const id = Number(mes.getAttribute('mesid'));
        const info = st.messageInfo(id);
        if (!info) return;
        let text = '';
        if (sel && sel.mes === mes && Date.now() - sel.at < 20000) text = clean(sel.text);
        sel = null;
        if (!text) text = clean(info.text);
        text = clip(text);
        if (!text) return;
        const list = st.memories().slice();
        if (list.some((m) => m.text === text && m.who === info.who)) { st.notify('info', 'Already remembered'); return; }
        if (list.length >= MAX) { st.notify('warning', `Memory is full (${MAX}). Delete one first.`); return; }
        list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), who: info.who, text, d: String(info.date) });
        st.setMemories(list);
        apply(); marks();
        st.notify('success', 'Remembered');
        if (openNow) render();
    }

    // ---- menu item in each message's "…" menu ----
    function addItem(mes) {
        const box = mes.querySelector('.extraMesButtons');
        if (!box || box.querySelector('.ts-mem-item')) return;
        const d = el('div', 'mes_button ts-mem-item fa-solid fa-thumbtack interactable');
        d.title = 'Remember this'; d.tabIndex = 0; d.setAttribute('role', 'button');
        box.append(d);
    }
    // mark (thumbtack in the header) for pinned messages
    function mark(mes) {
        const dates = new Set(st.memories().map((m) => m.d));
        const info = st.messageInfo(mes.getAttribute('mesid'));
        const on = !!info && dates.has(String(info.date));
        const name = mes.querySelector('.ch_name .name_text');
        const had = mes.querySelector('.ts-mem-mark');
        if (!on) { had?.remove(); mes.classList.remove('ts-pinned'); return; }
        mes.classList.add('ts-pinned');
        if (had || !name) return;
        const i = el('i', 'ts-mem-mark fa-solid fa-thumbtack'); i.title = 'Remembered';
        name.after(i);
    }
    function marks() { chat?.querySelectorAll('.mes').forEach((m) => { try { addItem(m); mark(m); } catch { /* ignore */ } }); }
    marks();
    if (chat) {
        new MutationObserver((muts) => {
            for (const mu of muts) mu.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('mes')) { addItem(n); mark(n); } });
        }).observe(chat, { childList: true });
        chat.addEventListener('click', (e) => {
            const b = e.target.closest?.('.ts-mem-item');
            if (!b) return;
            pin(b.closest('.mes'));  // chat-view.js closes the "…" menu after any item
        });
    }
    for (const ev of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MORE_MESSAGES_LOADED']) {
        st.on(ev, () => setTimeout(marks, 50));
    }

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-mem');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Memories">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Memories</b><small class="ts-rpg-when"></small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body ts-mem-list"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const list = root.querySelector('.ts-mem-list');
    const when = root.querySelector('.ts-rpg-when');

    function show() {
        render();
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow) return;
        openNow = false; root.classList.remove('ts-open');
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

    function save(items) { st.setMemories(items); apply(); marks(); render(); }

    function render() {
        const items = st.memories();
        when.textContent = `${items.length} of ${MAX}`;
        list.replaceChildren();
        if (!items.length) {
            list.append(el('p', 'ts-rpg-empty', 'Nothing pinned yet. Open a message\'s "…" menu and tap "Remember this". Pinned facts are sent to the AI with every reply.'));
            return;
        }
        for (const m of items) {
            const row = el('div', 'ts-mem-row');
            row.append(Object.assign(el('i', 'fa-solid fa-thumbtack ts-mem-ico'), {}));
            const tx = el('div', 'ts-mem-tx');
            tx.append(el('b', null, m.who || 'Note'));
            const p = el('p', 'ts-mem-text', m.text);
            p.tabIndex = 0; p.title = 'Tap to edit';
            p.addEventListener('click', () => {
                const ta = el('textarea', 'ts-mem-edit');
                ta.value = m.text; ta.rows = Math.min(7, Math.max(2, Math.ceil(m.text.length / 38)));
                ta.maxLength = CUT + 20;
                p.replaceWith(ta); ta.focus();
                let done = false;
                const fin = (ok) => {
                    if (done) return; done = true;
                    const v = clean(ta.value);
                    if (ok && v && v !== m.text) save(st.memories().map((x) => (x.id === m.id ? { ...x, text: clip(v) } : x)));
                    else render();
                };
                ta.addEventListener('blur', () => fin(true));
                ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fin(true); } });
            });
            tx.append(p);
            row.append(tx);
            const del = el('button', 'ts-mem-del');
            del.type = 'button'; del.setAttribute('aria-label', 'Delete memory');
            del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
            del.addEventListener('click', () => save(st.memories().filter((x) => x.id !== m.id)));
            row.append(del);
            list.append(row);
        }
    }

    document.addEventListener('ts:memories', show);
}
