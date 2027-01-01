// Explore: browse the character library served by the laptop (library_server.py)
// and import one into SillyTavern with ST's own import. Nothing is stored on the
// phone until Import. Opened from the settings hub ("Explore characters").
import { setState } from '../core/state.js';

const PAGE = 40;
const SORTS = [['mix', 'Mix'], ['name', 'A–Z'], ['new', 'Newest']];
const TAG_LIMIT = 40;

let api, st, root, grid, sentinel, statusEl, searchEl, sortsEl, tagsEl, countEl, setupEl, bodyEl, detail;
let base = '';
let state = { q: '', sort: 'mix', tags: new Set(), private: 'show', offset: 0, total: 0, loading: false, done: false, req: 0 };
let privateBtn, privateMenu;
const PRIVATE = [['show', 'Show all', 'fa-users'], ['hide', 'Hide private', 'fa-eye-slash'], ['only', 'Only private', 'fa-lock']];
let have = new Set();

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

/** "192.168.1.5" -> "http://192.168.1.5:8765" */
function normalize(url) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    try {
        const p = new URL(u);
        if (!p.port && p.protocol === 'http:') p.port = '8765';
        return p.origin;
    } catch {
        return '';
    }
}

async function fetchJSON(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
        const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
    } finally {
        clearTimeout(t);
    }
}

// A Wi-Fi blip makes the first request fail; try again quietly before giving up.
async function getJSON(path, ms = 8000, tries = 3) {
    for (let i = 1; ; i++) {
        try { return await fetchJSON(base + path, ms); } catch (err) {
            if (i >= tries) throw err;
            await new Promise((r) => setTimeout(r, 800 * i));
        }
    }
}

// ---------------------------------------------------------------- find the laptop again
// After Wi-Fi reconnects the laptop can get a new address (192.168.1.7 -> .9).
// Ask every address on the same network for the Library, 40 at a time.

const isLibrary = (info) => info?.app === 'tavernshell-library';

async function findLibrary(saved) {
    let host, port;
    try { ({ hostname: host, port } = new URL(saved)); } catch { return ''; }
    const m = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(host);
    if (!m) return '';
    port = port || '8765';
    const me = Number(m[2]);
    const order = [];
    for (let d = 1; d < 255; d++) for (const n of [me + d, me - d]) if (n >= 1 && n <= 254 && !order.includes(n)) order.push(n);
    for (let i = 0; i < order.length; i += 40) {
        const batch = order.slice(i, i + 40).map((n) => `http://${m[1]}.${n}:${port}`);
        const hits = await Promise.all(batch.map((u) => fetchJSON(u + '/api/info', 1500).then((r) => (isLibrary(r) ? u : ''), () => '')));
        const hit = hits.find(Boolean);
        if (hit) return hit;
    }
    return '';
}

// ---------------------------------------------------------------- build

function build() {
    root = el('div', { id: 'ts-explore', role: 'dialog', 'aria-label': 'Explore characters', hidden: true });

    const back = el('button', { class: 'ts-ex-iconbtn', type: 'button', 'aria-label': 'Close Explore' }, icon('fa-chevron-left'));
    back.addEventListener('click', close);
    countEl = el('div', { class: 'ts-ex-count' });
    const addr = el('button', { class: 'ts-ex-iconbtn', type: 'button', title: 'Library address', 'aria-label': 'Change library address' }, icon('fa-link'));
    addr.addEventListener('click', () => showSetup(''));
    const head = el('div', { class: 'ts-ex-head' }, back,
        el('div', { class: 'ts-ex-titles' }, el('div', { class: 'ts-ex-title', text: 'Explore' }), countEl), addr);

    searchEl = el('input', { class: 'ts-ex-search', type: 'search', placeholder: 'Search names, tags, creators', enterkeyhint: 'search', 'aria-label': 'Search characters' });
    let deb;
    searchEl.addEventListener('input', () => {
        clearTimeout(deb);
        deb = setTimeout(() => { state.q = searchEl.value.trim(); reload(); }, 300);
    });
    const searchWrap = el('label', { class: 'ts-ex-searchwrap' }, icon('fa-magnifying-glass'), searchEl);

    // "Private" = characters whose personality the creator hid. Menu: show all / hide / only.
    privateBtn = el('button', { class: 'ts-ex-chip ts-ex-chip-filter', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
        icon('fa-users'), el('span', { text: 'Private' }), icon('fa-chevron-down ts-ex-caret'));
    privateMenu = el('div', { class: 'ts-ex-pmenu', role: 'menu' },
        ...PRIVATE.map(([id, label, ic]) => el('button', { class: 'ts-ex-pitem', type: 'button', role: 'menuitemradio', 'data-private': id },
            icon(ic), el('span', { text: label }), icon('fa-check ts-ex-pcheck'))));
    const setMenu = (open) => {
        privateMenu.classList.toggle('is-open', open);
        privateBtn.setAttribute('aria-expanded', String(open));
    };
    privateBtn.addEventListener('click', (e) => { e.stopPropagation(); setMenu(!privateMenu.classList.contains('is-open')); });
    privateMenu.addEventListener('click', (e) => {
        const b = e.target.closest('[data-private]');
        if (!b) return;
        setMenu(false);
        if (b.dataset.private === state.private) return;
        state.private = b.dataset.private;
        api.settings.explorePrivate = state.private;
        api.save();
        paintChips();
        reload();
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.ts-ex-pmenu')) setMenu(false); });
    sortsEl = el('div', { class: 'ts-ex-sorts', role: 'radiogroup', 'aria-label': 'Sort' },
        ...SORTS.map(([id, label]) => el('button', { class: 'ts-ex-chip', type: 'button', role: 'radio', 'data-sort': id, text: label })),
        privateBtn);
    sortsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sort]');
        if (!b || b.dataset.sort === state.sort) return;
        state.sort = b.dataset.sort;
        paintChips();
        reload();
    });
    tagsEl = el('div', { class: 'ts-ex-tags', 'aria-label': 'Filter by tag' });
    tagsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-tag]');
        if (!b) return;
        const t = b.dataset.tag;
        state.tags.has(t) ? state.tags.delete(t) : state.tags.add(t);
        paintChips();
        reload();
    });
    const sortsRow = el('div', { class: 'ts-ex-sortsrow' }, sortsEl, privateMenu);
    const tools = el('div', { class: 'ts-ex-tools' }, searchWrap, sortsRow, tagsEl);

    grid = el('div', { class: 'ts-ex-grid' });
    grid.addEventListener('click', (e) => {
        const card = e.target.closest('.ts-ex-card');
        if (card) openDetail(card.dataset.id);
    });
    statusEl = el('div', { class: 'ts-ex-status', role: 'status' });
    sentinel = el('div', { class: 'ts-ex-sentinel' });
    setupEl = el('div', { class: 'ts-ex-setup', hidden: true });
    bodyEl = el('div', { class: 'ts-ex-body' }, setupEl, grid, statusEl, sentinel);

    root.append(head, tools, bodyEl);
    buildDetail();
    document.body.appendChild(root);

    new IntersectionObserver((entries) => {
        if (entries.some((x) => x.isIntersecting)) loadMore();
    }, { root: bodyEl, rootMargin: '800px 0px' }).observe(sentinel);

    root.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!detail.root.hidden) closeDetail(); else close();
    });
}

function paintChips() {
    sortsEl.querySelectorAll('[data-sort]').forEach((b) => {
        const on = b.dataset.sort === state.sort;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
    });
    const p = PRIVATE.find(([id]) => id === state.private) || PRIVATE[0];
    privateBtn.classList.toggle('is-on', state.private !== 'show');
    privateBtn.firstChild.className = `fa-solid ${p[2]}`;
    privateBtn.title = p[1];
    privateMenu.querySelectorAll('[data-private]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.private === state.private)));
    tagsEl.querySelectorAll('[data-tag]').forEach((b) => {
        const on = state.tags.has(b.dataset.tag);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
    });
}

// ---------------------------------------------------------------- setup / connect

function showSetup(error) {
    setupEl.replaceChildren();
    const input = el('input', { class: 'ts-ex-field', type: 'url', inputmode: 'url', placeholder: 'http://192.168.1.5:8765', 'aria-label': 'Library address' });
    input.value = api.settings.libraryUrl || '';
    const go = el('button', { class: 'ts-ex-primary', type: 'button', text: 'Connect' });
    const msg = el('div', { class: 'ts-ex-error', role: 'alert', text: error || '' });
    msg.hidden = !error;
    const submit = async () => {
        const u = normalize(input.value);
        if (!u) { msg.textContent = 'Enter the address shown in the laptop window.'; msg.hidden = false; return; }
        go.disabled = true;
        go.textContent = 'Connecting…';
        api.settings.libraryUrl = u;
        api.save();
        const ok = await connect();
        go.disabled = false;
        go.textContent = 'Connect';
        if (!ok) { msg.textContent = "Can't reach the laptop. Check that the Library window is open and the phone is on the same Wi-Fi."; msg.hidden = false; }
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    setupEl.append(
        el('div', { class: 'ts-ex-setup-ico' }, icon('fa-laptop')),
        el('h3', { text: 'Connect your library' }),
        el('p', { text: 'On the laptop, double-click "Start Library Server" in your Library folder. Type the address it shows (same Wi-Fi as this phone).' }),
        input, go, msg,
    );
    setupEl.hidden = false;
    grid.hidden = true;
    statusEl.textContent = '';
    root.classList.add('is-setup');
    setTimeout(() => input.focus(), 50);
}

// "Reconnecting…" screen: keeps trying by itself while Explore is open.
let retryTimer = 0, connecting = false;
function showWaiting(text) {
    setupEl.replaceChildren(
        el('div', { class: 'ts-ex-setup-ico ts-ex-wait-ico' }, icon('fa-wifi')),
        el('h3', { text: 'Reconnecting to the laptop…' }),
        el('p', { text }),
        el('button', { class: 'ts-ex-link', type: 'button', text: 'Change address' }),
    );
    setupEl.querySelector('.ts-ex-link').addEventListener('click', () => { clearTimeout(retryTimer); showSetup(''); });
    setupEl.hidden = false;
    grid.hidden = true;
    statusEl.textContent = '';
    root.classList.add('is-setup');
}

async function connect({ quiet = false } = {}) {
    if (connecting) return false;
    clearTimeout(retryTimer);
    base = normalize(api.settings.libraryUrl);
    if (!base) { showSetup(''); return false; }
    connecting = true;
    let info;
    try {
        info = await getJSON('/api/info', 6000, 2);
        if (!isLibrary(info)) throw new Error('not a library');
    } catch {
        if (!quiet) showWaiting('Looking for the Library on this Wi-Fi…');
        const found = await findLibrary(base);
        if (found) {
            api.settings.libraryUrl = found;
            api.save();
            base = found;
            try { info = await getJSON('/api/info', 6000, 2); } catch { info = null; }
        }
        if (!isLibrary(info)) {
            connecting = false;
            showWaiting('Is the Library window open on the laptop, and the phone on the same Wi-Fi? Trying again every few seconds.');
            if (!root.hidden) retryTimer = setTimeout(() => connect({ quiet: true }), 4000);
            return false;
        }
    }
    connecting = false;
    setupEl.hidden = true;
    grid.hidden = false;
    root.classList.remove('is-setup');
    state.libraryCount = Number(info.count) || 0;
    state.private = ['show', 'hide', 'only'].includes(api.settings.explorePrivate) ? api.settings.explorePrivate
        : (api.settings.exploreHidePrivate ? 'hide' : 'show');
    countEl.textContent = `${state.libraryCount.toLocaleString()} characters`;
    searchEl.placeholder = `Search ${Number(info.count).toLocaleString()} characters`;
    tagsEl.replaceChildren(...(info.tags || []).slice(0, TAG_LIMIT).map(([t]) =>
        el('button', { class: 'ts-ex-chip', type: 'button', 'data-tag': t, text: t })));
    paintChips();
    reload();
    return true;
}

// ---------------------------------------------------------------- grid

function reload() {
    state.offset = 0;
    state.done = false;
    state.req++;
    state.loading = false;
    grid.replaceChildren();
    bodyEl.scrollTop = 0;
    loadMore();
}

async function loadMore() {
    if (!base || state.loading || state.done || root.hidden || !setupEl.hidden) return;
    state.loading = true;
    const req = state.req;
    statusEl.textContent = state.offset ? 'Loading more…' : '';
    if (!state.offset) grid.replaceChildren(...Array.from({ length: 8 }, skeleton));
    const qs = new URLSearchParams({ q: state.q, sort: state.sort, offset: String(state.offset), limit: String(PAGE) });
    if (state.tags.size) qs.set('tags', [...state.tags].join(','));
    if (state.private !== 'show') qs.set('private', state.private);
    try {
        const res = await getJSON('/api/search?' + qs);
        if (req !== state.req) return;
        grid.querySelectorAll('.ts-ex-skel').forEach((n) => n.remove());
        state.total = res.total;
        state.offset += res.items.length;
        state.done = state.offset >= res.total || !res.items.length;
        grid.append(...res.items.map(card));
        countEl.textContent = state.private !== 'show' || state.q || state.tags.size
            ? `${res.total.toLocaleString()} of ${state.libraryCount.toLocaleString()} characters`
            : `${state.libraryCount.toLocaleString()} characters`;
        statusEl.textContent = !res.total ? 'No characters match. Try fewer tags or another word.'
            : state.done ? `${res.total.toLocaleString()} shown` : '';
    } catch {
        if (req !== state.req) return;
        // Lost the laptop mid-scroll: reconnect quietly, then carry on where we were.
        statusEl.textContent = 'Reconnecting…';
        state.loading = false;
        retryTimer = setTimeout(async () => {
            if (req !== state.req || root.hidden) return;
            try { await getJSON('/api/info', 4000, 2); loadMore(); } catch { connect(); }
        }, 2500);
        return;
    } finally {
        if (req === state.req) state.loading = false;
    }
    // Short pages don't scroll; keep filling until the sentinel is off-screen.
    if (req === state.req && !state.done && sentinel.getBoundingClientRect().top < bodyEl.clientHeight + 800) loadMore();
}

// Grey placeholder card shown while the first page of the list loads (removed when the real cards arrive).
function skeleton() {
    return el('div', { class: 'ts-ex-skel', 'aria-hidden': 'true' },
        el('span', { class: 'ts-ex-pic ts-ex-shine' }),
        el('span', { class: 'ts-ex-skel-line' }),
        el('span', { class: 'ts-ex-skel-line is-short' }),
    );
}

function card(c) {
    const pic = el('div', { class: 'ts-ex-pic' });
    if (c.pic) {
        pic.classList.add('ts-ex-shine'); // skeleton shimmer until the thumbnail arrives
        const img = el('img', { alt: '', loading: 'lazy', decoding: 'async', src: `${base}/thumb/${encodeURIComponent(c.id)}` });
        img.addEventListener('load', () => { img.classList.add('is-loaded'); pic.classList.remove('ts-ex-shine'); }, { once: true });
        // One quiet retry (Wi-Fi blip), then fall back to the icon.
        img.addEventListener('error', function retry() {
            if (img.dataset.retried) { img.remove(); pic.classList.remove('ts-ex-shine'); return; }
            img.dataset.retried = '1';
            setTimeout(() => { img.src = `${base}/thumb/${encodeURIComponent(c.id)}?r=1`; img.addEventListener('error', retry, { once: true }); }, 3000);
        }, { once: true });
        pic.append(img);
    }
    pic.append(el('span', { class: 'ts-ex-noimg' }, icon('fa-user')));
    const badges = el('div', { class: 'ts-ex-badges' });
    if (have.has(c.name.trim().toLowerCase())) badges.append(el('span', { class: 'ts-ex-badge', 'data-have': '', title: 'Already in SillyTavern' }, icon('fa-check')));
    if (c.hidden) badges.append(el('span', { class: 'ts-ex-badge', title: 'Personality hidden by the creator' }, icon('fa-eye-slash')));
    pic.append(badges);
    return el('button', { class: 'ts-ex-card', type: 'button', 'data-id': c.id, 'aria-label': c.name },
        pic,
        el('span', { class: 'ts-ex-name', text: c.name }),
        el('span', { class: 'ts-ex-meta', text: c.tags.slice(0, 3).join(' · ') || (c.creator ? '@' + c.creator : '') }),
    );
}

// ---------------------------------------------------------------- detail sheet

function buildDetail() {
    const scrim = el('div', { class: 'ts-ex-scrim' });
    const closeBtn = el('button', { class: 'ts-ex-iconbtn ts-ex-dclose', type: 'button', 'aria-label': 'Close' }, icon('fa-xmark'));
    const hero = el('div', { class: 'ts-ex-hero' });
    const content = el('div', { class: 'ts-ex-dcontent' });
    const importBtn = el('button', { class: 'ts-ex-primary ts-ex-import', type: 'button' });
    const sheet = el('div', { class: 'ts-ex-sheet', role: 'dialog', 'aria-modal': 'true' },
        el('div', { class: 'ts-ex-dscroll' }, hero, content),
        el('div', { class: 'ts-ex-dfoot' }, importBtn), closeBtn);
    const droot = el('div', { class: 'ts-ex-detail', hidden: true }, scrim, sheet);
    scrim.addEventListener('click', closeDetail);
    closeBtn.addEventListener('click', closeDetail);
    importBtn.addEventListener('click', () => doImport());
    root.append(droot);
    detail = { root: droot, sheet, hero, content, importBtn, scroll: sheet.firstChild, current: null };
}

function section(title, text, clamp) {
    if (!text || !String(text).trim()) return null;
    const body = el('div', { class: 'ts-ex-text' + (clamp ? ' is-clamped' : ''), text: String(text).trim() });
    const sec = el('section', { class: 'ts-ex-sec' }, el('h4', { text: title }), body);
    if (clamp && String(text).length > 420) {
        const more = el('button', { class: 'ts-ex-more', type: 'button', text: 'Show more' });
        more.addEventListener('click', () => {
            const open = body.classList.toggle('is-clamped');
            more.textContent = open ? 'Show more' : 'Show less';
        });
        sec.append(more);
    } else {
        body.classList.remove('is-clamped');
    }
    return sec;
}

function setImportState(kind) {
    const b = detail.importBtn;
    b.disabled = kind === 'busy' || kind === 'queued';
    b.classList.toggle('is-done', kind === 'done');
    const label = { busy: 'Importing…', done: 'Imported', again: 'Import again', queued: 'Queued: imports after the reply', ready: 'Import to SillyTavern' }[kind];
    b.replaceChildren(icon(kind === 'busy' ? 'fa-spinner fa-spin' : kind === 'queued' ? 'fa-clock' : kind === 'done' ? 'fa-check' : 'fa-file-import'), el('span', { text: label }));
}

async function openDetail(id) {
    const c = { id };
    detail.current = c;
    detail.hero.replaceChildren(el('span', { class: 'ts-ex-noimg' }, icon('fa-user')));
    detail.content.replaceChildren(el('div', { class: 'ts-ex-status', text: 'Loading…' }));
    setImportState('ready');
    detail.root.hidden = false;
    detail.scroll.scrollTop = 0;
    requestAnimationFrame(() => detail.root.classList.add('is-open'));
    let d;
    try {
        d = await getJSON('/api/char/' + encodeURIComponent(id));
    } catch {
        if (detail.current !== c) return;
        detail.content.replaceChildren(el('div', { class: 'ts-ex-error', text: "Couldn't load this character. Is the laptop still on?" }));
        return;
    }
    if (detail.current !== c) return;
    c.data = d;
    if (d.pic) {
        // Thumbnail first (already cached), then the full-size original on top.
        const low = el('img', { alt: '', src: `${base}/thumb/${encodeURIComponent(id)}` });
        const full = el('img', { class: 'ts-ex-full', alt: d.name, decoding: 'async', src: `${base}/image/${encodeURIComponent(id)}` });
        full.addEventListener('load', () => full.classList.add('is-loaded'), { once: true });
        detail.hero.replaceChildren(low, full);
    }
    const x = d.data || {};
    const tags = (x.tags || d.tags || []).slice(0, 12);
    detail.content.replaceChildren(...[
        el('h2', { class: 'ts-ex-dname', text: d.name }),
        d.creator ? el('div', { class: 'ts-ex-dby', text: '@' + d.creator }) : null,
        tags.length ? el('div', { class: 'ts-ex-dtags' }, ...tags.map((t) => el('span', { class: 'ts-ex-tag', text: t }))) : null,
        d.hidden ? el('div', { class: 'ts-ex-note' }, icon('fa-eye-slash'), el('span', { text: 'The creator hid this personality on SpicyChat; only the public parts were saved.' })) : null,
        section('About', d.blurb, false),
        section('Scenario', x.scenario, true),
        section('First message', x.first_mes, true),
        section('Description', x.description, true),
    ].filter(Boolean));
    setImportState(have.has(String(d.name).trim().toLowerCase()) ? 'again' : 'ready');
}

function closeDetail() {
    if (detail.root.hidden) return;
    detail.current = null;
    detail.root.classList.remove('is-open');
    const done = () => { if (!detail.root.classList.contains('is-open')) detail.root.hidden = true; };
    detail.sheet.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 220);
}

async function doImport(c = detail.current, fromQueue = false) {
    if (!c?.data) return;
    // SillyTavern refuses imports while a reply is being written: queue the import (several can wait) until the reply is saved.
    if (!fromQueue && st.isBusy()) {
        // (the waiting list ignores the same name twice)
        st.whenIdle(() => doImport(c, true), c.data.name || 'this character', 'Importing', c.data.pic ? `${base}/thumb/${encodeURIComponent(c.id)}` : '');
        if (detail.current === c) setImportState('queued');
        return;
    }
    if (detail.current === c) setImportState('busy');
    const before = new Set(st.allAvatarFiles());
    // ST shows its own "Character Created" toast; ours (with the picture) replaces it while Explore is open.
    setState('ex-quiet', true);
    let added = '';
    try {
        const r = await fetch(`${base}/card/${encodeURIComponent(c.id)}`, { cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const blob = await r.blob();
        const isPng = (r.headers.get('Content-Type') || '').includes('png');
        const safe = String(c.data.name || 'character').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 60) || 'character';
        const file = new File([blob], `${safe}.${isPng ? 'png' : 'json'}`, { type: isPng ? 'image/png' : 'application/json' });
        if (!st.importCharacterFile(file)) throw new Error('import box missing');
        await st.whenImportDone();
        added = await st.waitForNewCharacter(before, 1500);
        if (!added) throw new Error('import did not finish');
    } catch {
        setState('ex-quiet', false);
        if (detail.current === c) setImportState('ready');
        st.notify('error', "Import failed. Is the laptop still on?");
        return;
    }
    // (ST may have asked "Import tags?" on the way; we only get here once it was answered.)
    st.tagSuccessToasts('ts-ex-hush');
    setState('ex-quiet', false);
    const key = String(c.data.name).trim().toLowerCase();
    have.add(key);
    markCardImported(c.id);
    if (detail.current === c) setImportState('done');
    showToast(c, added);
    if (fromQueue) document.dispatchEvent(new CustomEvent('ts:imported', { detail: { name: c.data.name, thumb: c.data.pic ? `${base}/thumb/${encodeURIComponent(c.id)}` : '' } }));
    // Stay in Explore: just drop back to the grid so the next character is one tap away.
    setTimeout(() => { if (detail.current === c) closeDetail(); }, 700);
}

/** Grid card gets the "already in SillyTavern" tick right away. */
function markCardImported(id) {
    const card = grid.querySelector(`.ts-ex-card[data-id="${CSS.escape(String(id))}"]`);
    const badges = card?.querySelector('.ts-ex-badges');
    if (badges && !badges.querySelector('[data-have]')) {
        badges.prepend(el('span', { class: 'ts-ex-badge', 'data-have': '', title: 'Already in SillyTavern' }, icon('fa-check')));
    }
}

// ---------------------------------------------------------------- "imported" toast
// Slides up from the bottom of Explore: picture, name, Chat button, 4 s timer line.

let toast, toastTimer;
const TOAST_MS = 4000;

function buildToast() {
    const img = el('img', { class: 'ts-avatar', alt: '', decoding: 'async' });
    const name = el('b', { class: 'ts-ex-tname' });
    const chat = el('button', { class: 'ts-ex-tbtn', type: 'button' }, icon('fa-comment'), el('span', { text: 'Chat' }));
    const bar = el('span', { class: 'ts-ex-tbar', 'aria-hidden': 'true' });
    const box = el('div', { class: 'ts-ex-toast', role: 'status', 'aria-live': 'polite', hidden: true },
        el('span', { class: 'ts-ex-tpic' },
            el('span', { class: 'ts-avatar-wrap' }, img),
            el('span', { class: 'ts-ex-tcheck', 'aria-hidden': 'true' }, icon('fa-check'))),
        el('span', { class: 'ts-ex-ttext' }, name, el('span', { class: 'ts-ex-tsub', text: 'Added to your characters' })),
        chat, bar);
    box.addEventListener('click', (e) => { if (!e.target.closest('.ts-ex-tbtn')) hideToast(); });
    chat.addEventListener('click', () => {
        const chid = st.characterIndexByAvatar(box.dataset.avatar);
        hideToast();
        closeDetail();
        close();
        if (chid >= 0) st.openCharacter(chid);
    });
    root.append(box);
    toast = { box, img, name, bar };
}

function showToast(c, avatarFile) {
    if (!toast) buildToast();
    const { box, img, name, bar } = toast;
    clearTimeout(toastTimer);
    box.dataset.avatar = avatarFile;
    name.textContent = c.data.name;
    img.hidden = !c.data.pic;
    if (c.data.pic) img.src = `${base}/thumb/${encodeURIComponent(c.id)}`; // already cached from the grid
    box.classList.remove('is-open');
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    box.hidden = false;
    void box.offsetWidth; // start the slide-in from the closed position
    box.classList.add('is-open');
    bar.style.transition = `transform ${TOAST_MS}ms linear`;
    bar.style.transform = 'scaleX(0)';
    toastTimer = setTimeout(hideToast, TOAST_MS);
}

function hideToast() {
    if (!toast || toast.box.hidden) return;
    clearTimeout(toastTimer);
    const { box } = toast;
    box.classList.remove('is-open');
    const done = () => { if (!box.classList.contains('is-open')) box.hidden = true; };
    box.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 220);
}

// ---------------------------------------------------------------- open / close

function open() {
    if (!root) build();
    try { have = st.characterNames(); } catch { have = new Set(); }
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add('is-open'));
    if (!base || base !== normalize(api.settings.libraryUrl) || !grid.childElementCount) connect();
}

// Phone back online / app back on screen: if Explore was waiting, try right away.
function wake() {
    if (root && !root.hidden && root.classList.contains('is-setup') && setupEl.querySelector('.ts-ex-wait-ico')) connect({ quiet: true });
}

function close() {
    if (!root || root.hidden) return;
    clearTimeout(retryTimer);
    hideToast();
    root.classList.remove('is-open');
    const done = () => { if (!root.classList.contains('is-open')) root.hidden = true; };
    root.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 200);
}

export function init(a) {
    api = a;
    if (!api.active) return;
    st = api.st;
    document.addEventListener('ts:open-explore', open);
    document.addEventListener('ts:close-explore', close);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}
