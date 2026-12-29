// Library: tags and folders for a big character collection (v0.5.0).
// Three parts, all on top of ST's own tags and "tags as folders" (nothing is copied, ST still does the filtering):
//  1. Library bar: one sideways row of tag / folder chips with counts under ST's tag buttons. Tap = filter the list.
//  2. Tag button on every character card (top-left of the picture): a sheet to put tags / folders on that character.
//  3. "Tags & folders" sheet (⋯ at the end of the bar): make a tag a folder, search tags, quick tidy.
// Folder tiles in the list are slimmed down in library-tags.css.
import { hasState, setState } from '../core/state.js';

let api, st, bar, rowEl, hintEl, sheet, undoBuf = null;
const MAX_CHIPS = 40;   // chips in the bar (the rest are in the sheet)
const MAX_ROWS = 60;    // rows / chips drawn in a sheet at once (search finds the rest)

function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
}
const icon = (name) => el('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' });
const byFolderThenCount = (a, b) => (!!b.folder - !!a.folder) || b.count - a.count || a.name.localeCompare(b.name);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- 1. library bar
function chip(label, { on = false, off = false, folder = false, count = null, onTap }) {
    const b = el('button', { class: 'ts-ex-chip ts-lib-chip' + (on ? ' is-on' : '') + (off ? ' is-off' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false' });
    if (folder) b.append(icon('fa-folder'));
    b.append(el('span', { class: 'ts-lib-cn', text: label }));
    if (count != null) b.append(el('span', { class: 'ts-lib-ct', text: String(count) }));
    b.addEventListener('click', onTap);
    return b;
}

function renderBar() {
    if (!bar?.isConnected) return;
    const lib = st.tagLibrary();
    const shown = lib.tags.filter((t) => t.filterable && t.count > 0).sort(byFolderThenCount);
    const anyOn = shown.some((t) => t.state);
    const kids = [];
    if (shown.length) {
        kids.push(chip('All', { on: !anyOn, onTap: () => st.clearTagFilters() }));
        for (const t of shown.slice(0, MAX_CHIPS)) {
            kids.push(chip(t.name, {
                on: t.state === 'on', off: t.state === 'off', folder: !!t.folder, count: t.count,
                onTap: () => st.setTagFilter(t.id, t.state ? '' : 'on'),
            }));
        }
    }
    rowEl.replaceChildren(...kids);
    hintEl.hidden = shown.length > 0;
    bar.classList.toggle('is-empty', !shown.length);
}

let queued = false;
function scheduleBar() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; renderBar(); if (sheet && !sheet.root.hidden) sheet.refresh?.(); });
}

function buildBar() {
    const controls = st.tagControlsEl();
    if (!controls || document.querySelector('#ts-lib')) return;
    rowEl = el('div', { class: 'ts-lib-row', role: 'group', 'aria-label': 'Filter by tag or folder' });
    hintEl = el('div', { class: 'ts-lib-hint', text: 'Tap the tag button on a card to sort it into a folder.', hidden: true });
    const manage = el('button', { class: 'ts-lib-manage', type: 'button', 'aria-label': 'Tags and folders' }, icon('fa-folder-tree'));
    manage.addEventListener('click', openManage);
    bar = el('div', { id: 'ts-lib' }, el('div', { class: 'ts-lib-scroll' }, rowEl, hintEl), manage);
    controls.after(bar);
    st.watchTags(scheduleBar);
    st.watchFolderSwitch(scheduleBar);
    renderBar();
}

// ---------------------------------------------------------------- shared bottom sheet
function buildSheet() {
    if (sheet) return;
    const scrim = el('div', { class: 'ts-lib-scrim' });
    const title = el('h3', { class: 'ts-lib-title' });
    const close = el('button', { class: 'ts-lib-close', type: 'button', 'aria-label': 'Close' }, icon('fa-xmark'));
    const body = el('div', { class: 'ts-lib-body' });
    const panel = el('div', { class: 'ts-lib-panel', role: 'dialog', 'aria-modal': 'true' }, el('div', { class: 'ts-lib-head' }, title, close), body);
    const root = el('div', { id: 'ts-lib-sheet', hidden: true }, scrim, panel);
    scrim.addEventListener('click', closeSheet);
    close.addEventListener('click', closeSheet);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { e.stopPropagation(); closeSheet(); } }, true);
    // ST closes any open panel on touchstart/mousedown outside it (it would close Characters under our sheet): keep presses away from that handler.
    for (const type of ['touchstart', 'mousedown']) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    document.body.append(root);
    sheet = { root, title, body, refresh: null, kind: '' };
}
function openSheet(kind, titleText, refresh) {
    buildSheet();
    sheet.kind = kind;
    sheet.title.textContent = titleText;
    sheet.refresh = refresh;
    sheet.body.replaceChildren();
    refresh();
    sheet.root.hidden = false;
    requestAnimationFrame(() => sheet.root.classList.add('is-open'));
}
function closeSheet() {
    if (!sheet || sheet.root.hidden) return;
    const r = sheet.root;
    sheet.refresh = null;
    r.classList.remove('is-open');
    const done = () => { if (!r.classList.contains('is-open')) r.hidden = true; };
    r.querySelector('.ts-lib-panel').addEventListener('transitionend', done, { once: true });
    setTimeout(done, 220);
}

/** A small on/off pill (role=switch). */
function toggle(label, on, onChange, extra = '') {
    const b = el('button', { class: 'ts-lib-sw' + (on ? ' is-on' : '') + (extra ? ' ' + extra : ''), type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false' },
        el('span', { class: 'ts-lib-knob' }), el('span', { class: 'ts-lib-swl', text: label }));
    b.addEventListener('click', () => onChange(!on));
    return b;
}

// ---------------------------------------------------------------- 2. tags of one character
function openCharSheet(ch) {
    let q = '';
    const input = el('input', { class: 'ts-lib-input', type: 'text', placeholder: 'Find or make a tag…', maxlength: '40', autocomplete: 'off', enterkeyhint: 'done' });
    const chipsEl = el('div', { class: 'ts-lib-chips' });
    const addRow = el('div', { class: 'ts-lib-addrow' });
    const note = el('p', { class: 'ts-lib-note', text: 'A folder keeps its characters together. Open it from the bar or the list.' });
    let busy = false;

    const refresh = () => {
        const lib = st.tagLibrary();
        const mine = new Set(st.charTagIds(ch.avatar));
        const ql = q.trim().toLowerCase();
        let tags = lib.tags.filter((t) => !ql || t.name.toLowerCase().includes(ql));
        tags.sort((a, b) => (mine.has(b.id) - mine.has(a.id)) || byFolderThenCount(a, b));
        const more = Math.max(0, tags.length - MAX_ROWS);
        chipsEl.replaceChildren(...tags.slice(0, MAX_ROWS).map((t) => chip(t.name, {
            on: mine.has(t.id), folder: !!t.folder, count: t.count,
            onTap: async () => { if (busy) return; busy = true; await st.setCharTag(ch.avatar, t.id, !mine.has(t.id)); busy = false; refresh(); },
        })));
        if (more) chipsEl.append(el('span', { class: 'ts-lib-more', text: `+${more} more: type to search` }));
        if (!tags.length && !ql) chipsEl.append(el('span', { class: 'ts-lib-more', text: 'No tags yet. Type a name below to make one.' }));
        const exact = lib.tags.some((t) => t.name.toLowerCase() === ql);
        addRow.replaceChildren();
        if (ql && !exact) {
            const make = (folder) => async () => {
                if (busy) return; busy = true;
                const id = await st.createTag(q, folder);
                if (id) await st.setCharTag(ch.avatar, id, true);
                busy = false; q = ''; input.value = ''; refresh();
            };
            const a = el('button', { class: 'ts-lib-btn', type: 'button' }, icon('fa-tag'), el('span', { text: `Add tag "${q.trim().slice(0, 24)}"` }));
            const f = el('button', { class: 'ts-lib-btn is-alt', type: 'button' }, icon('fa-folder-plus'), el('span', { text: 'As folder' }));
            a.addEventListener('click', make(''));
            f.addEventListener('click', make('closed'));
            addRow.append(a, f);
        }
    };
    input.addEventListener('input', () => { q = input.value; refresh(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow.querySelector('.ts-lib-btn')?.click(); input.blur(); } });
    openSheet('chars', ch.name, () => {
        if (!sheet.body.contains(chipsEl)) sheet.body.replaceChildren(input, addRow, chipsEl, note);
        refresh();
    });
}

// ---------------------------------------------------------------- 3. tags & folders sheet
async function setFolderMode(t, mode) {
    await st.setTagFolder(t.id, mode);
}

function openManage() {
    let q = '';
    let shownRows = MAX_ROWS;
    const input = el('input', { class: 'ts-lib-input', type: 'text', placeholder: 'Search tags, or type a new one…', maxlength: '40', autocomplete: 'off', enterkeyhint: 'done' });
    const top = el('div', { class: 'ts-lib-top' });
    const rows = el('div', { class: 'ts-lib-rows' });
    const foot = el('div', { class: 'ts-lib-foot' });

    const refresh = () => {
        const lib = st.tagLibrary();
        const ql = q.trim().toLowerCase();
        // 1) folders switch + quick tidy
        top.replaceChildren(toggle('Show folders in the list', lib.foldersOn, (v) => { st.setFoldersOn(v); setTimeout(refresh, 50); }, 'ts-lib-sw-main'));
        const big = lib.tags.filter((t) => !t.folder && t.count >= 3).sort((a, b) => b.count - a.count).slice(0, 6);
        if (undoBuf) {
            const u = el('button', { class: 'ts-lib-btn is-alt', type: 'button' }, icon('fa-rotate-left'), el('span', { text: 'Undo quick tidy' }));
            u.addEventListener('click', async () => { const b = undoBuf; undoBuf = null; for (const id of b) await st.setTagFolder(id, ''); refresh(); });
            top.append(el('p', { class: 'ts-lib-note', text: 'Done. Those characters now show inside their folder. Folder tiles sit above the characters.' }), u);
        } else if (big.length) {
            const go = el('button', { class: 'ts-lib-btn', type: 'button' }, icon('fa-wand-magic-sparkles'), el('span', { text: `Make ${plural(big.length, 'folder')} from my biggest tags` }));
            go.addEventListener('click', async () => { undoBuf = big.map((t) => t.id); for (const t of big) await st.setTagFolder(t.id, 'closed'); refresh(); });
            top.append(el('p', { class: 'ts-lib-note', text: `${big.map((t) => `${t.name} (${t.count})`).join(', ')}. Characters inside show only when you open the folder.` }), go);
        }
        // 2) one row per tag
        let tags = lib.tags.filter((t) => !ql || t.name.toLowerCase().includes(ql)).sort(byFolderThenCount);
        const total = tags.length;
        tags = tags.slice(0, shownRows);
        const list = tags.map((t) => {
            const row = el('div', { class: 'ts-lib-row2' + (t.folder ? ' is-folder' : '') });
            row.append(
                el('div', { class: 'ts-lib-rname' }, t.folder ? icon('fa-folder') : icon('fa-tag'), el('span', { class: 'ts-lib-rn', text: t.name }), el('span', { class: 'ts-lib-ct', text: String(t.count) })),
                el('div', { class: 'ts-lib-rctl' },
                    toggle('Folder', !!t.folder, (v) => setFolderMode(t, v ? 'closed' : '').then(refresh)),
                    t.folder ? toggle('Only in folder', t.folder === 'closed', (v) => setFolderMode(t, v ? 'closed' : 'open').then(refresh)) : null));
            return row;
        });
        if (total > shownRows) {
            const m = el('button', { class: 'ts-lib-btn is-alt', type: 'button', text: `Show ${Math.min(MAX_ROWS, total - shownRows)} more (${total - shownRows} left)` });
            m.addEventListener('click', () => { shownRows += MAX_ROWS; refresh(); });
            list.push(m);
        }
        if (!tags.length) list.push(el('p', { class: 'ts-lib-note', text: ql ? 'No tag with that name.' : 'No tags yet. Use the tag button on a character card.' }));
        rows.replaceChildren(...list);
        // 3) make a tag from the search text
        foot.replaceChildren();
        if (ql && !lib.tags.some((t) => t.name.toLowerCase() === ql)) {
            const make = (folder) => async () => { await st.createTag(q, folder); q = ''; input.value = ''; refresh(); };
            const a = el('button', { class: 'ts-lib-btn', type: 'button' }, icon('fa-tag'), el('span', { text: `New tag "${q.trim().slice(0, 24)}"` }));
            const f = el('button', { class: 'ts-lib-btn is-alt', type: 'button' }, icon('fa-folder-plus'), el('span', { text: 'New folder' }));
            a.addEventListener('click', make(''));
            f.addEventListener('click', make('closed'));
            foot.append(a, f);
        }
        const adv = el('button', { class: 'ts-lib-link', type: 'button', text: "More: rename, colours, delete (SillyTavern's own tag manager)" });
        adv.addEventListener('click', () => { closeSheet(); setTimeout(() => st.openStTagManager(), 250); });
        foot.append(adv);
    };
    input.addEventListener('input', () => { q = input.value; shownRows = MAX_ROWS; refresh(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    undoBuf = null;
    openSheet('manage', 'Tags & folders', () => {
        if (!sheet.body.contains(rows)) sheet.body.replaceChildren(top, input, rows, foot);
        refresh();
    });
}

// ---------------------------------------------------------------- card tag button
// The button is drawn by CSS on the card's top-left corner (no extra elements in a list of hundreds of cards);
// a tap in that corner opens the sheet instead of the character.
const CORNER = 46;
function enableCardButtons() {
    const list = st.charListEl();
    if (!list || list.dataset.tsLib) return;
    list.dataset.tsLib = '1';
    list.addEventListener('click', (e) => {
        if (hasState('lib-bulk') || document.body.classList.contains('charListGrid')) return;
        const card = e.target.closest?.('.character_select');
        if (!card) return;
        const r = card.getBoundingClientRect();
        if (e.clientX - r.left > CORNER || e.clientY - r.top > CORNER || e.clientX < r.left || e.clientY < r.top) return;
        const ch = st.cardCharacter(card);
        if (!ch) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        openCharSheet(ch);
    }, true);
}
/** ST's bulk-select mode puts its own checkbox on the card corner: leave that corner alone then. */
const watchBulk = () => st.watchBulkEdit((on) => setState('lib-bulk', on));

export function init(a) {
    api = a; st = a.st;
    if (!api.active) return;
    buildBar();
    enableCardButtons();
    watchBulk();
}
