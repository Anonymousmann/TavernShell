// Bookmarks (v0.4.2): "Bookmark" in a message's "…" menu saves a message; the "Bookmarks" sheet (event ts:bookmarks)
// lists them, and a tap opens that chat and scrolls to the message. Saved in the extension settings (api.settings.bookmarks).
// A small bookmark shows in the header of a saved message. Classic mode: nothing.
import { thumbUrl } from '../core/adapter-bookmarks.js';

const MAX = 300;
const CUT = 160;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
// plain text of a message: no ``` blocks, no markdown marks, no HTML tags
const clean = (s) => String(s || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>)\s*/gm, '')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ').trim();
const clip = (s) => (s.length <= CUT ? s : s.slice(0, CUT).replace(/\s+\S*$/, '') + '…');
const keyOf = (kind, avatar, groupId, file, d) => `${kind === 'group' ? 'g:' + groupId : 'c:' + avatar}|${file}|${d}`;
const keyOfEntry = (e) => keyOf(e.kind, e.avatar, e.groupId, e.file, e.d);
// "Quiet Cafe - 2026-12-01@10h00m00s" -> "2026-12-01 10:00"
function chatLabel(file, name) {
    let s = String(file || '');
    if (name && s.toLowerCase().startsWith(name.toLowerCase() + ' - ')) s = s.slice(name.length + 3);
    const m = s.match(/^(\d{4}-\d{2}-\d{2})@(\d{2})h(\d{2})m/);
    return m ? `${m[1]} ${m[2]}:${m[3]}` : s;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const chat = document.getElementById('chat');
    let openNow = false;
    let busy = false;
    let scope = 'chat';
    let query = '';

    // ---- data ----
    const all = () => (Array.isArray(api.settings.bookmarks) ? api.settings.bookmarks : (api.settings.bookmarks = []));
    let keys = null, keysFor = null;  // Set of keys, rebuilt after any change (or when the saved list was replaced from outside)
    const keySet = () => {
        const a = all();
        if (!keys || keysFor !== a) { keys = new Set(a.map(keyOfEntry)); keysFor = a; }
        return keys;
    };
    function commit(list) { api.settings.bookmarks = list; keys = null; api.save(); }
    function refKey(ref, d) { return keyOf(ref.kind, ref.avatar, ref.groupId, ref.file, d); }

    // ---- marks in message headers ----
    function addItem(mes) {
        const box = mes.querySelector('.extraMesButtons');
        if (!box || box.querySelector('.ts-bm-item')) return;
        const d = el('div', 'mes_button ts-bm-item fa-solid fa-bookmark interactable');
        d.title = 'Bookmark'; d.tabIndex = 0; d.setAttribute('role', 'button');
        box.append(d);
    }
    function mark(mes, ref) {
        ref = ref || st.currentChatRef();
        const info = ref ? st.messageInfo(mes.getAttribute('mesid')) : null;
        const on = !!info && info.date !== '' && keySet().has(refKey(ref, String(info.date)));
        const had = mes.querySelector('.ts-bm-mark');
        mes.classList.toggle('ts-bookmarked', on);
        if (!on) { had?.remove(); return; }
        if (had) return;
        const name = mes.querySelector('.ch_name .name_text');
        if (!name) return;
        const i = el('i', 'ts-bm-mark fa-solid fa-bookmark'); i.title = 'Bookmarked';
        const pin = mes.querySelector('.ts-mem-mark');
        (pin || name).after(i);
    }
    function one(mes) { try { addItem(mes); mark(mes); } catch { /* ignore */ } }
    function oneById(id) {
        if (id == null || isNaN(Number(id))) return;
        const mes = chat?.querySelector(`.mes[mesid="${Number(id)}"]`);
        if (mes) one(mes);
    }
    // whole chat: only on opening a chat, a delete, or a change made by the user (never while streaming)
    function marks() {
        if (!chat) return;
        const ref = st.currentChatRef();
        chat.querySelectorAll('.mes').forEach((m) => { try { addItem(m); mark(m, ref); } catch { /* ignore */ } });
    }
    marks();
    st.on('CHAT_CHANGED', () => setTimeout(marks, 0));
    if (chat) {
        new MutationObserver((muts) => {
            for (const mu of muts) mu.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('mes')) one(n); });
        }).observe(chat, { childList: true });
        chat.addEventListener('click', (e) => {
            const b = e.target.closest?.('.ts-bm-item');
            if (!b) return;
            toggle(b.closest('.mes'));  // chat-view.js closes the "…" menu after any item
        });
    }
    for (const ev of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED']) {
        st.on(ev, (id) => setTimeout(() => oneById(id), 50));
    }
    st.on('MESSAGE_DELETED', () => setTimeout(marks, 50));   // later messages get new numbers
    st.on('MORE_MESSAGES_LOADED', () => setTimeout(marks, 50));

    // ---- save / remove ----
    function toggle(mes) {
        if (!mes) return;
        const ref = st.currentChatRef();
        const id = Number(mes.getAttribute('mesid'));
        const info = st.messageInfo(id);
        if (!ref || !info) return;
        const d = String(info.date);
        if (!d) { st.notify('warning', 'This message cannot be bookmarked'); return; }
        const key = refKey(ref, d);
        if (keySet().has(key)) {
            commit(all().filter((b) => keyOfEntry(b) !== key));
            one(mes); st.notify('info', 'Bookmark removed');
        } else {
            if (all().length >= MAX) { st.notify('warning', `Bookmarks are full (${MAX}). Delete one first.`); return; }
            const text = clip(clean(info.text)) || '(no text)';
            commit([...all(), {
                id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                kind: ref.kind, avatar: ref.avatar || '', groupId: ref.groupId || '', file: ref.file,
                chat: ref.name, idx: id, d, who: info.who, text, at: Date.now(),
            }]);
            one(mes); st.notify('success', 'Bookmarked');
        }
        if (openNow) render();
    }

    // ---- go to a bookmark ----
    async function go(b) {
        if (busy) return;
        busy = true;
        hide();
        try {
            const cur = st.currentChatRef();
            const same = !!cur && cur.file === b.file && (b.kind === 'group' ? cur.groupId === b.groupId : cur.avatar === b.avatar);
            let ok = true;
            if (!same) {
                // look first: opening a chat file that is gone would start a new empty chat
                const files = await st.searchChatFiles('', { avatar: b.avatar, groupId: b.groupId }).catch(() => []);
                ok = files.some((f) => String(f.file_name || '').replace(/\.jsonl$/i, '') === b.file);
                if (ok) ok = await st.openSavedChat(b).catch(() => false);
            }
            if (!ok) { st.notify('error', 'Could not open that chat. It may have been renamed or deleted. Open Bookmarks and tap the bin to remove this one.'); return; }
            for (let i = 0; i < 30; i++) {   // wait for ST to finish drawing the chat
                const r = st.currentChatRef();
                if (r && r.file === b.file && st.chatLog().length && chat?.querySelector('.mes')) break;
                await wait(100);
            }
            await wait(150);
            let idx = st.findMessageIndex(b.d, -1);
            if (idx < 0 && b.idx >= 0) {   // not found by date: accept the old place only if it is the same message
                const info = st.messageInfo(b.idx);
                const head = clean(b.text).replace(/…$/, '').slice(0, 30);
                if (info && info.who === b.who && head && clean(info.text).startsWith(head)) idx = b.idx;
            }
            if (idx < 0 || !(await st.jumpToMessage(idx))) st.notify('warning', 'That message was edited or deleted');
        } catch (e) {
            console.warn('[TavernShell] bookmark jump failed', e);
            st.notify('error', 'Could not open that chat. It may have been renamed or deleted.');
        } finally { busy = false; }
    }

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-bm');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Bookmarks">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Bookmarks</b><small class="ts-rpg-when"></small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-bm-tools">
                <div class="ts-bm-pills" role="group" aria-label="Show">
                    <button type="button" class="ts-bm-pill" data-scope="chat">This chat</button>
                    <button type="button" class="ts-bm-pill" data-scope="all">All chats</button>
                </div>
                <input type="text" class="ts-bm-filter" placeholder="Search saved messages" aria-label="Search saved messages" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
            </div>
            <div class="ts-rpg-body ts-bm-list"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const listEl = root.querySelector('.ts-bm-list');
    const when = root.querySelector('.ts-rpg-when');
    const filter = root.querySelector('.ts-bm-filter');
    const pills = [...root.querySelectorAll('.ts-bm-pill')];

    function show() {
        scope = st.currentChatRef() ? 'chat' : 'all';
        query = ''; filter.value = '';
        render();
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow) return;
        openNow = false; root.classList.remove('ts-open');
        filter.blur();
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    for (const p of pills) p.addEventListener('click', () => {
        if (p.disabled) return;
        scope = p.dataset.scope; render();
    });
    filter.addEventListener('input', () => { query = filter.value.trim().toLowerCase(); render(); });
    filter.addEventListener('keydown', (e) => { if (e.key === 'Enter') filter.blur(); });

    function remove(b) {
        commit(all().filter((x) => x.id !== b.id));
        const cur = st.currentChatRef();
        if (cur && cur.file === b.file) {   // one-time look at the open chat: take the mark off that message
            chat?.querySelectorAll('.mes').forEach((m) => { if (m.classList.contains('ts-bookmarked')) one(m); });
        }
        render();
        st.notify('info', 'Bookmark removed');
    }

    function charName(b) {
        if (b.kind === 'group') return st.allGroups().find((g) => g.id === b.groupId)?.name || b.chat || 'Group';
        return st.allCharacters().find((c) => c.avatar === b.avatar)?.name || b.chat || '';
    }
    // text with the search words shown as <mark> (built as nodes, never as HTML)
    function lit(parent, text) {
        const t = String(text);
        const at = query ? t.toLowerCase().indexOf(query) : -1;
        if (at < 0) { parent.append(document.createTextNode(t)); return; }
        parent.append(document.createTextNode(t.slice(0, at)));
        parent.append(el('mark', 'ts-bm-hit', t.slice(at, at + query.length)));
        parent.append(document.createTextNode(t.slice(at + query.length)));
    }
    const when2 = (ts) => {
        const d = new Date(ts); if (isNaN(d)) return '';
        const now = new Date();
        return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: '2-digit' });
    };

    function render() {
        const items = all();
        const cur = st.currentChatRef();
        if (scope === 'chat' && !cur) scope = 'all';
        when.textContent = `${items.length} saved`;
        for (const p of pills) {
            p.classList.toggle('on', p.dataset.scope === scope);
            p.setAttribute('aria-pressed', String(p.dataset.scope === scope));
            if (p.dataset.scope === 'chat') p.disabled = !cur;
        }
        let rows = items.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
        if (scope === 'chat' && cur) rows = rows.filter((b) => b.file === cur.file && (b.kind === 'group' ? b.groupId === cur.groupId : b.avatar === cur.avatar));
        if (query) rows = rows.filter((b) => [b.text, b.who, charName(b), b.chat, chatLabel(b.file, b.chat)].some((s) => String(s || '').toLowerCase().includes(query)));
        listEl.replaceChildren();
        if (!rows.length) {
            let msg = 'No bookmarks yet. Open a message\'s "…" menu and tap "Bookmark".';
            if (items.length && query) msg = 'Nothing matches that search.';
            else if (items.length) msg = 'No bookmarks in this chat. Tap "All chats" to see the rest.';
            listEl.append(el('p', 'ts-rpg-empty', msg));
            return;
        }
        for (const b of rows) {
            const row = el('div', 'ts-bm-row');
            const main = el('button', 'ts-bm-main');
            main.type = 'button';
            const pic = el('span', 'ts-bm-pic');
            const url = b.kind === 'group' ? '' : thumbUrl(b.avatar);
            if (url) {
                const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = url;
                img.addEventListener('error', () => { img.remove(); pic.append(el('i', 'fa-solid fa-user')); }, { once: true });
                pic.append(img);
            } else pic.append(el('i', 'fa-solid ' + (b.kind === 'group' ? 'fa-users' : 'fa-user')));
            const tx = el('span', 'ts-bm-tx');
            const nm = charName(b), lab = chatLabel(b.file, nm);
            const top = el('span', 'ts-bm-top');
            const ttl = el('b', 'ts-bm-title'); lit(ttl, nm + (lab ? ' · ' + lab : ''));
            top.append(ttl, el('small', 'ts-bm-date', when2(b.at)));
            const sn = el('span', 'ts-bm-snip');
            if (b.who) { const w = el('b', 'ts-bm-who'); lit(w, b.who + ': '); sn.append(w); }
            lit(sn, b.text);
            tx.append(top, sn);
            main.append(pic, tx);
            main.addEventListener('click', () => go(b));
            const del = el('button', 'ts-bm-del');
            del.type = 'button'; del.setAttribute('aria-label', 'Remove bookmark');
            del.append(el('i', 'fa-solid fa-trash-can'));
            del.addEventListener('click', () => remove(b));
            row.append(main, del);
            listEl.append(row);
        }
    }

    document.addEventListener('ts:bookmarks', show);
}
