// Search all chats (v0.4.2): a bottom sheet (event ts:search-chats) that finds words in every saved chat, shows where, and
// opens the chat at that message. ST only searches inside one chat; this asks ST's own chat search for each character (and group),
// loads the chats that match and shows up to 3 snippets per chat. Classic mode: nothing.
// ST specifics (thumbnail URL, message element) live in core/adapter-chatsearch.js; chat access goes through the adapter.
import { avatarThumbUrl, nudgeIntoView } from '../core/adapter-chatsearch.js';

const MIN = 2;          // shortest search
const WAIT = 350;       // ms after the last key before a search starts
const PARALLEL = 4;     // characters searched at the same time
const PER_CHAT = 3;     // snippets shown per chat
const CAP = 80;         // snippets in total
const SNIP = 140;       // characters per snippet

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Any date ST may have saved (ISO text, milliseconds, "2026-12-01@10h00m00s", old long dates) → milliseconds, 0 when unknown. */
function timeOf(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (v == null || v === '') return 0;
    const s = String(v);
    if (/^\d{10,13}$/.test(s)) return Number(s);
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return t;
    const m = s.match(/(\d{4})-(\d\d)-(\d\d)@(\d\d)h(\d\d)m(\d\d)/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
}
function fmtDate(v) {
    const t = timeOf(v);
    if (!t) return '';
    const d = new Date(t);
    const same = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(same ? {} : { year: 'numeric' }) });
}
/** "Seraphina - 2026-12-01@10h00m00s" → "1 Dec 2026, 10:00". Any other name stays as it is. */
function niceFile(file) {
    const m = String(file).match(/(\d{4})-(\d\d)-(\d\d)@(\d\d)h(\d\d)m(\d\d)/);
    if (!m) return String(file);
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (Number.isNaN(d.getTime())) return String(file);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
/** About SNIP characters of the message around its first matched word. */
function snippetOf(text, re) {
    const flat = String(text).replace(/\s+/g, ' ').trim();
    re.lastIndex = 0;
    const first = re.exec(flat);
    const at = first ? first.index : 0, len = first ? first[0].length : 0;
    let start = Math.max(0, at - 50);
    if (start > 0) { const sp = flat.indexOf(' ', start); if (sp !== -1 && sp < at) start = sp + 1; }
    let end = Math.min(flat.length, start + SNIP);
    if (end < flat.length) { const sp = flat.lastIndexOf(' ', end); if (sp > at + len) end = sp; }
    return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}
/** Text with the matched words wrapped in <mark> (built as nodes, never as HTML). */
function marked(text, re) {
    const f = document.createDocumentFragment();
    let last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
        if (!m[0]) { re.lastIndex++; continue; }
        if (m.index > last) f.append(document.createTextNode(text.slice(last, m.index)));
        f.append(el('mark', 'ts-cs-mark', m[0]));
        last = m.index + m[0].length;
    }
    if (last < text.length) f.append(document.createTextNode(text.slice(last)));
    return f;
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-cs');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Search chats">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Search chats</b></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-cs-top">
                <div class="ts-cs-field">
                    <i class="fa-solid fa-magnifying-glass ts-cs-mag"></i>
                    <input type="text" class="ts-cs-input" placeholder="Search words or a name" aria-label="Search chats" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" maxlength="120">
                    <button type="button" class="ts-cs-clear" aria-label="Clear" hidden><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="ts-cs-pills" role="group" aria-label="Where to search">
                    <button type="button" class="ts-cs-pill" data-scope="chat">This chat</button>
                    <button type="button" class="ts-cs-pill" data-scope="char">This character</button>
                    <button type="button" class="ts-cs-pill on" data-scope="all">All chats</button>
                </div>
                <div class="ts-cs-prog" aria-live="polite"><span class="ts-cs-progtx"></span><span class="ts-cs-bar"><i></i></span></div>
            </div>
            <div class="ts-rpg-body ts-cs-body">
                <div class="ts-cs-note"></div>
                <div class="ts-cs-full"></div>
                <div class="ts-cs-partial" hidden>
                    <p class="ts-cs-sub">The words are in different messages</p>
                    <div class="ts-cs-plist"></div>
                </div>
            </div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const input = root.querySelector('.ts-cs-input');
    const clearBtn = root.querySelector('.ts-cs-clear');
    const pills = [...root.querySelectorAll('.ts-cs-pill')];
    const progTx = root.querySelector('.ts-cs-progtx');
    const barI = root.querySelector('.ts-cs-bar i');
    const note = root.querySelector('.ts-cs-note');
    const fullBox = root.querySelector('.ts-cs-full');
    const partBox = root.querySelector('.ts-cs-partial');
    const partList = root.querySelector('.ts-cs-plist');

    let openNow = false, scope = 'all', runId = 0, timer = 0, incomplete = false, run = null;

    // ---- showing the sheet ----
    const chatOpen = () => !!(st.inChat?.() && st.currentChatRef?.());
    function pillState() {
        const ok = chatOpen();
        for (const b of pills) {
            const off = b.dataset.scope !== 'all' && !ok;
            b.disabled = off; b.setAttribute('aria-disabled', off ? 'true' : 'false');
            b.classList.toggle('on', b.dataset.scope === scope);
            b.setAttribute('aria-pressed', b.dataset.scope === scope ? 'true' : 'false');
        }
    }
    function show() {
        if (!chatOpen() && scope !== 'all') scope = 'all';
        pillState();
        if (openNow) { input.focus({ preventScroll: true }); return; }
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
        input.focus({ preventScroll: true });
        input.select();
        if (incomplete && input.value.trim().length >= MIN) go();   // a search was cut off when the sheet closed
        else if (!run) idle();
    }
    function hide() {
        if (!openNow) return;
        openNow = false;
        if (run && !run.finished) incomplete = true;
        runId++; clearTimeout(timer);                 // stops any search still going
        input.blur();
        root.classList.remove('ts-open');
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 320);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openNow) hide(); });

    // ---- small states ----
    function setNote(text, tryAgain) {
        note.replaceChildren();
        note.hidden = !text;
        if (!text) return;
        note.append(el('p', 'ts-rpg-empty ts-cs-empty', text));
        if (tryAgain) {
            const b = el('button', 'ts-cs-retry', 'Try again');
            b.type = 'button';
            b.addEventListener('click', () => go());
            note.append(b);
        }
    }
    function setProg(text, frac) {
        progTx.textContent = text || '';
        barI.style.transform = `scaleX(${Math.max(0, Math.min(1, frac || 0))})`;
        barI.parentElement.classList.toggle('on', frac != null && frac < 1 && !!text);
    }
    function clearList() {
        fullBox.replaceChildren(); partList.replaceChildren(); partBox.hidden = true;
    }
    function idle() {
        runId++; clearList(); run = null; incomplete = false;
        const n = input.value.trim().length;
        setProg('', 0);
        setNote(n === 0 ? 'Type a word or a name. Searches every chat you have saved.' : 'Keep typing: use at least 2 letters.');
    }

    // ---- typing, scope ----
    function afterEdit() {
        clearBtn.hidden = !input.value;
        clearTimeout(timer);
        runId++;
        if (input.value.trim().length < MIN) { idle(); return; }
        timer = setTimeout(go, WAIT);
    }
    input.addEventListener('input', afterEdit);
    input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        clearTimeout(timer);
        if (input.value.trim().length >= MIN) go();
        input.blur();   // hides the phone keyboard so the results show
    });
    clearBtn.addEventListener('click', () => { input.value = ''; afterEdit(); input.focus({ preventScroll: true }); });
    for (const b of pills) {
        b.addEventListener('click', () => {
            if (b.disabled || b.dataset.scope === scope) return;
            scope = b.dataset.scope; pillState();
            clearTimeout(timer); runId++;
            if (input.value.trim().length >= MIN) go(); else idle();
        });
    }

    // ---- finding ----
    function collect(msgs, words) {
        const full = [], part = [];
        for (let i = 0; i < msgs.length; i++) {
            const low = String(msgs[i].mes || '').toLowerCase();
            let n = 0;
            for (const w of words) if (low.includes(w)) n++;
            if (n === words.length) { full.push(i); if (full.length >= PER_CHAT) break; }
            else if (n > 0 && part.length < PER_CHAT) part.push(i);
        }
        return full.length ? { partial: false, idx: full } : { partial: part.length > 0, idx: part };
    }

    async function go() {
        clearTimeout(timer);
        const q = input.value.trim();
        if (q.length < MIN) { idle(); return; }
        const id = ++runId;
        const words = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))];
        const re = new RegExp(words.slice().sort((a, b) => b.length - a.length).map(escRe).join('|'), 'gi');
        const r = run = { id, q, words, re, groups: 0, snips: 0, capped: false, failed: 0, done: 0, total: 0, finished: false };
        incomplete = false;
        clearList(); setNote('');
        const alive = () => id === runId && openNow;

        // what to look through
        let sources = [];
        const cur = st.currentChatRef?.();
        if (scope === 'chat') {
            if (!cur) { setNote('Open a chat first, or search all chats.'); return; }
            setProg('Searching…', 0);
            const live = st.chatLog().map((m) => ({ name: m?.name, is_user: m?.is_user, mes: typeof m?.mes === 'string' ? m.mes : '', send_date: m?.send_date }));
            if (collect(live, words).idx.length) addChat({ kind: cur.kind, avatar: cur.avatar, groupId: cur.groupId, name: cur.name }, cur.file, live, r);
            return finish(r);
        }
        if (scope === 'char') {
            if (!cur) { setNote('Open a chat first, or search all chats.'); return; }
            sources = [cur.kind === 'group' ? { kind: 'group', groupId: cur.groupId, avatar: '', name: cur.name } : { kind: 'char', avatar: cur.avatar, groupId: '', name: cur.name }];
        } else {
            sources = st.allCharacters().map((c) => ({ kind: 'char', avatar: c.avatar, groupId: '', name: c.name }));
            for (const g of st.allGroups()) sources.push({ kind: 'group', groupId: g.id, avatar: '', name: g.name });
        }
        r.total = sources.length;
        r.hasGroups = sources.some((s) => s.kind === 'group');
        progress(r);

        let next = 0;
        const worker = async () => {
            while (alive() && !r.capped) {
                const s = sources[next++];
                if (!s) break;
                try {
                    const files = await st.searchChatFiles(q, { avatar: s.avatar, groupId: s.groupId });
                    for (const f of files) {
                        if (!alive() || r.capped) break;
                        try {
                            const msgs = await st.loadChatMessages({ avatar: s.avatar, groupId: s.groupId, file: f.file_name, name: s.name });
                            if (!alive()) break;
                            if (msgs.length) addChat(s, f.file_name, msgs, r); else r.failed++;
                        } catch { r.failed++; }
                    }
                } catch { r.failed++; }
                if (!alive()) break;
                r.done++; progress(r);
            }
        };
        await Promise.all(Array.from({ length: Math.min(PARALLEL, sources.length) }, worker));
        if (!alive()) return;
        finish(r);
    }

    function progress(r) {
        if (r.total > 1) setProg(`Searched ${r.done} of ${r.total} ${r.hasGroups ? 'characters and groups' : 'characters'}…`, r.done / r.total);
        else setProg('Searching…', 0.4);
    }
    function finish(r) {
        r.finished = true;
        let text = '';
        if (r.failed && !r.groups) text = '';
        else if (r.capped) text = `Showing the first ${CAP}`;
        else if (r.total > 1) text = `Searched all ${r.total} ${r.hasGroups ? 'characters and groups' : 'characters'}`;
        if (r.failed && r.groups) text += (text ? ' · ' : '') + `${r.failed} could not be read`;
        setProg(text, 1);
        if (!r.groups) {
            if (r.failed) setNote('Something went wrong while searching.', true);
            else setNote(`No matches for “${r.q}”. Try fewer or shorter words.`);
        }
    }

    // ---- results ----
    function addChat(src, file, msgs, r) {
        const found = collect(msgs, r.words);
        let rows = found.idx;
        if (r.snips + rows.length > CAP) rows = rows.slice(0, Math.max(0, CAP - r.snips));
        const last = msgs.length ? timeOf(msgs[msgs.length - 1].send_date) : 0;
        const g = {
            kind: src.kind, avatar: src.avatar, groupId: src.groupId, name: src.name, file, count: msgs.length, last,
            rows: rows.map((i) => ({
                index: i, who: msgs[i].name || '', date: msgs[i].send_date, prefix: String(msgs[i].mes).slice(0, 40),
                text: snippetOf(msgs[i].mes, r.re),
            })),
        };
        r.snips += g.rows.length; r.groups++;
        if (r.snips >= CAP || r.groups >= CAP) r.capped = true;
        const node = chatNode(g, r.re);
        const box = found.partial ? partList : fullBox;
        if (found.partial) partBox.hidden = false;
        let before = null;
        for (const c of box.children) if (c._last < g.last) { before = c; break; }
        box.insertBefore(node, before);
    }

    function chatNode(g, re) {
        const box = el('div', 'ts-cs-chat');
        box._last = g.last;
        const head = el('button', 'ts-cs-head');
        head.type = 'button';
        const av = el('span', 'ts-cs-av');
        if (g.kind === 'group') av.append(el('i', 'fa-solid fa-users'));
        else {
            const img = el('img');
            img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
            img.src = avatarThumbUrl(g.avatar);
            img.addEventListener('error', () => { img.remove(); av.textContent = (g.name || '?').trim().charAt(0).toUpperCase(); }, { once: true });
            av.append(img);
        }
        const tx = el('span', 'ts-cs-htx');
        tx.append(el('b', 'ts-cs-name', g.name || 'Chat'), el('small', 'ts-cs-file', niceFile(g.file)));
        const n = el('span', 'ts-cs-n', `${g.count} ${g.count === 1 ? 'message' : 'messages'}`);
        head.append(av, tx, n);
        head.addEventListener('click', () => open(g, null));
        box.append(head);
        for (const row of g.rows) {
            const b = el('button', 'ts-cs-snip');
            b.type = 'button';
            const top = el('span', 'ts-cs-top1');
            top.append(el('b', 'ts-cs-who', row.who || '…'));
            const d = fmtDate(row.date);
            if (d) top.append(el('small', 'ts-cs-date', d));
            const tx2 = el('span', 'ts-cs-tx');
            tx2.append(marked(row.text, re));
            b.append(top, tx2);
            b.addEventListener('click', () => open(g, row));
            box.append(b);
        }
        return box;
    }

    // ---- opening a result ----
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    async function open(g, row) {
        hide();
        let ok = false;
        try { ok = !!(await st.openSavedChat({ kind: g.kind, avatar: g.avatar, groupId: g.groupId, file: g.file })); } catch { ok = false; }
        // ST finishes loading the chat a moment later: wait until its file is the open one and has messages
        for (let i = 0; ok && i < 50 && !(st.chatId?.() === g.file && st.chatLog().length); i++) await wait(120);
        if (!ok || st.chatId?.() !== g.file) { st.notify('error', 'Could not open that chat'); return; }
        if (!row) return;
        const log = st.chatLog();
        let idx = st.findMessageIndex(row.date, row.index);
        // the saved position is only a guess: trust it when the date matches or the message still starts the same
        if (idx >= 0 && String(log[idx]?.send_date) !== String(row.date) && !String(log[idx]?.mes || '').startsWith(row.prefix)) idx = -1;
        let shown = false;
        if (idx >= 0) {
            try { shown = await st.jumpToMessage(idx); } catch { shown = false; }
        }
        if (!shown) { st.notify('info', 'That message was edited or deleted'); return; }
        await wait(500);
        nudgeIntoView(idx);
    }

    document.addEventListener('ts:search-chats', show);
}
