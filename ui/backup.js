// Backup and restore (v0.4.2): all of TavernShell's settings (themes, look, bookmarks, prompts...) in ONE file.
// Sheet opens on document event `ts:backup` (Settings hub row "Backup and restore").
//  - Save backup file: JSON { app, format, version, created, settings } downloaded to the phone.
//  - Restore: the file is checked first (only known settings of the right kind are taken, everything else is ignored),
//    a summary is shown, and only then "Restore" changes anything. The settings before the restore are kept once
//    in localStorage ('ts-backup-undo') so "Undo last restore" can bring them back.
//  - After a restore we wait until the SERVER really holds the new settings, then reload the page.
// Characters, chats and API keys are NOT in the file (they live in SillyTavern's data folder).
// Classic mode: nothing.

import { extensionVersion, saveAndConfirm } from '../core/adapter-backup.js';

const UNDO_KEY = 'ts-backup-undo';
const MAX_FILE = 3 * 1024 * 1024;   // 3 MB
const MAX_STR = 200 * 1024;         // longest text value we accept (200 KB)
const MAX_ITEMS = 5000;             // longest list we accept
const OLD_DAYS = 14;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Never restored: the loading-screen cache, the backup clock, the on/off switch (a restore must never switch TavernShell off)
// and the "which prompt is live in SillyTavern right now" marker (it describes ST, not a preference).
const SKIP = new Set(['bootLook', 'bootVer', 'lastBackup', 'enabled', 'promptActive']);
// Settings that only exist once the person has used the feature: accepted although a fresh install lacks them.
const LATE = { promptSets: 'object', promptMineBackup: 'object', hiddenThemes: 'array' };
const CHOICES = {
    skin: ['original', 'studio', 'halo', 'one'],
    studioMood: ['candle', 'neon', 'cine'],
    haloMood: ['velvet', 'iris', 'aurum'],
    avatarShape: ['theme', 'circle', 'squircle', 'rounded', 'leaf'],
    msgStyle: ['bubbles', 'novel'],
    weather: ['off', 'rain', 'snow', 'auto'],
    promptMode: ['auto', 'mine', 'rpg'],
};

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pad = (n) => String(n).padStart(2, '0');
const fileDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Deep copy of plain JSON data. Drops __proto__ / constructor / prototype keys. Returns undefined when it is not acceptable. */
function sane(v, depth = 0) {
    if (depth > 12) return undefined;
    const k = kind(v);
    if (k === 'string') return v.length > MAX_STR ? undefined : v;
    if (k === 'boolean' || k === 'null') return v;
    if (k === 'number') return Number.isFinite(v) ? v : undefined;
    if (k === 'array') {
        if (v.length > MAX_ITEMS) return undefined;
        const out = [];
        for (const x of v) { const c = sane(x, depth + 1); if (c === undefined) return undefined; out.push(c); }
        return out;
    }
    if (k === 'object') {
        const out = {};
        let n = 0;
        for (const key of Object.keys(v)) {
            if (BAD_KEYS.has(key)) continue;
            if (++n > MAX_ITEMS) return undefined;
            const c = sane(v[key], depth + 1);
            if (c === undefined) return undefined;
            out[key] = c;
        }
        return out;
    }
    return undefined;
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const S = api.settings;
    let openNow = false;
    let busy = false;
    let pending = null;     // checked file waiting for "Restore": { plan, info }
    let message = null;     // { kind: 'error'|'ok', text } shown under the buttons

    // ---- checking a settings object against what this install knows ----
    function expectedKind(key) {
        if (key in S) return kind(S[key]);
        return LATE[key] || null;
    }
    /** { take: {key: value}, ignored: [key...] } for a `settings` object read from a file. Nothing is changed. */
    function plan(raw) {
        const take = {};
        const ignored = [];
        for (const key of Object.keys(raw)) {
            if (SKIP.has(key)) continue;
            const want = BAD_KEYS.has(key) ? null : expectedKind(key);
            if (!want || kind(raw[key]) !== want) { ignored.push(key); continue; }
            let v = sane(raw[key]);
            if (v === undefined) { ignored.push(key); continue; }
            if (CHOICES[key] && !CHOICES[key].includes(v)) { ignored.push(key); continue; }
            if (key === 'customThemes') {
                // every theme goes through the theme engine's own check (unknown tokens and bad values are dropped)
                v = v.map((t) => api.themes.validateTheme(t)?.theme).filter(Boolean).slice(0, 60);
            } else if (key === 'hiddenThemes') {
                v = v.filter((x) => typeof x === 'string').slice(0, 200);
            } else if (key === 'bookmarks') {
                v = v.filter((x) => kind(x) === 'object');
            } else if (key === 'activeTheme') {
                v = v.slice(0, 80);
            }
            take[key] = v;
        }
        return { take, ignored };
    }
    /** What the current settings are, as a plain copy without the loading-screen cache. */
    function snapshot() {
        const copy = sane(JSON.parse(JSON.stringify(S))) || {};
        delete copy.bootLook; delete copy.bootVer;
        return copy;
    }

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-bk');
    root.hidden = true;
    const scrim = el('div', 'ts-rpg-scrim');
    const sheet = el('section', 'ts-rpg-sheet');
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Backup and restore');
    const handle = el('div', 'ts-rpg-handle'); handle.append(el('span'));
    const head = el('header', 'ts-rpg-head');
    const who = el('div', 'ts-rpg-who');
    who.append(el('b', 'ts-rpg-name', 'Backup and restore'));
    const when = el('small', 'ts-rpg-when');
    who.append(when);
    const close = el('button', 'ts-rpg-close');
    close.type = 'button'; close.setAttribute('aria-label', 'Close');
    close.append(el('i', 'fa-solid fa-xmark'));
    head.append(who, close);
    const body = el('div', 'ts-rpg-body ts-bk-body');
    sheet.append(handle, head, body);
    root.append(scrim, sheet);
    document.body.append(root);

    const file = el('input');
    file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
    root.append(file);

    function show() {
        pending = null; message = null;
        render();
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow || busy) return;
        openNow = false; root.classList.remove('ts-open');
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    scrim.addEventListener('click', hide);
    close.addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    document.addEventListener('ts:backup', show);

    function lastText() {
        const t = Number(S.lastBackup) || 0;
        if (!t) return 'Last backup: never';
        const days = Math.round((dayStart(Date.now()) - dayStart(t)) / 86400000);
        if (days <= 0) return 'Last backup: today';
        if (days === 1) return 'Last backup: yesterday';
        return `Last backup: ${days} days ago`;
    }
    function worthSaving() {
        const t = Number(S.lastBackup) || 0;
        const old = !t || Date.now() - t > OLD_DAYS * 86400000;
        const has = (Array.isArray(S.customThemes) && S.customThemes.length) || (Array.isArray(S.bookmarks) && S.bookmarks.length);
        return old && has;
    }
    function button(label, icon, cls, onTap) {
        const b = el('button', 'ts-bk-btn ' + cls);
        b.type = 'button';
        if (icon) b.append(el('i', 'fa-solid ' + icon));
        b.append(el('span', null, label));
        b.addEventListener('click', onTap);
        return b;
    }

    function render() {
        when.textContent = lastText();
        body.replaceChildren();

        // 1) Back up
        const a = el('section', 'ts-bk-block');
        a.append(el('h3', 'ts-bk-h', 'Back up'));
        a.append(el('p', 'ts-bk-p', 'Saves one file to your phone with your TavernShell settings.'));
        if (worthSaving()) a.append(el('p', 'ts-bk-soft', 'You have things worth saving.'));
        const row1 = el('div', 'ts-bk-row');
        row1.append(button('Save backup file', 'fa-download', 'ts-bk-primary', saveBackup));
        a.append(row1);
        body.append(a);

        // 2) Restore
        const b = el('section', 'ts-bk-block');
        b.append(el('h3', 'ts-bk-h', 'Restore'));
        if (pending) b.append(summaryCard());
        else {
            b.append(el('p', 'ts-bk-p', 'Pick a backup file. You will see what is inside before anything changes.'));
            const row2 = el('div', 'ts-bk-row');
            row2.append(button('Choose backup file', 'fa-folder-open', 'ts-bk-ghost', () => { file.value = ''; file.click(); }));
            b.append(row2);
            if (hasUndo()) {
                const row3 = el('div', 'ts-bk-row');
                row3.append(button('Undo last restore', 'fa-rotate-left', 'ts-bk-ghost ts-bk-undo', undo));
                b.append(row3);
            }
        }
        if (message) {
            const m = el('p', 'ts-bk-msg ' + (message.kind === 'error' ? 'ts-bk-err' : 'ts-bk-ok'), message.text);
            m.setAttribute('role', message.kind === 'error' ? 'alert' : 'status');
            b.append(m);
        }
        body.append(b);

        body.append(el('p', 'ts-bk-note', 'This saves TavernShell settings (themes, look, bookmarks, prompts). It does not include characters, chats or API keys: those are inside SillyTavern\'s data folder.'));
    }

    // ---- back up ----
    async function saveBackup() {
        if (busy) return;
        try {
            const settings = snapshot();
            const version = await extensionVersion(st.BASE);
            const now = new Date();
            const data = { app: 'TavernShell', format: 1, version, created: now.toISOString(), settings };
            st.downloadTextFile(`tavernshell-backup-${fileDate(now)}.json`, JSON.stringify(data, null, 1));
            S.lastBackup = now.getTime();
            api.save();
            message = { kind: 'ok', text: 'Backup saved to your Downloads.' };
            st.notify('success', 'Backup saved to your Downloads');
        } catch (e) {
            console.warn('[TavernShell] backup failed', e);
            message = { kind: 'error', text: 'Could not make the backup file.' };
            st.notify('error', 'Could not make the backup file');
        }
        render();
    }

    // ---- restore: read + check ----
    file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        if (!f) return;
        pending = null;
        const fail = (text) => { message = { kind: 'error', text }; render(); };
        if (f.size > MAX_FILE) return fail('That file is too big (3 MB at most). It is not a TavernShell backup.');
        let data;
        try { data = JSON.parse(await f.text()); } catch { return fail('That file is not a readable backup. Nothing was changed.'); }
        if (kind(data) !== 'object' || data.app !== 'TavernShell') return fail('That is not a TavernShell backup file. Nothing was changed.');
        if (typeof data.format !== 'number' || !(data.format >= 1) || data.format > 1) return fail('This backup was made by a newer TavernShell. Update TavernShell first.');
        if (kind(data.settings) !== 'object') return fail('That backup has no settings inside. Nothing was changed.');
        const p = plan(data.settings);
        const made = new Date(data.created);
        pending = {
            plan: p,
            info: {
                date: Number.isNaN(made.getTime()) ? 'unknown date' : made.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
                version: typeof data.version === 'string' && data.version ? data.version.slice(0, 20) : 'unknown version',
            },
        };
        message = null;
        render();
    });

    function summaryCard() {
        const { plan: p, info } = pending;
        const card = el('div', 'ts-bk-card');
        card.append(el('b', 'ts-bk-card-t', `Backup from ${info.date}, TavernShell ${info.version}`));
        const ul = el('ul', 'ts-bk-list');
        const themes = Array.isArray(p.take.customThemes) ? p.take.customThemes.length : null;
        const marks = Array.isArray(p.take.bookmarks) ? p.take.bookmarks.length : null;
        ul.append(el('li', null, `Custom themes: ${themes == null ? 'none in this file' : themes}`));
        ul.append(el('li', null, `Bookmarks: ${marks == null ? 'none in this file' : marks}`));
        const skin = p.take.skin ? String(p.take.skin) : '';
        ul.append(el('li', null, `Look: ${skin ? skin[0].toUpperCase() + skin.slice(1) : 'not in this file'}`));
        ul.append(el('li', null, `${plural(Object.keys(p.take).length, 'setting', 'settings')} will be restored`));
        if (p.ignored.length) {
            const names = p.ignored.slice(0, 3).map((k) => String(k).slice(0, 24)).join(', ') + (p.ignored.length > 3 ? '…' : '');
            ul.append(el('li', 'ts-bk-ign', `${plural(p.ignored.length, 'item', 'items')} will be ignored (not known here): ${names}`));
        }
        card.append(ul);
        card.append(el('p', 'ts-bk-p', 'Restoring replaces these settings on this phone, then reloads the page.'));
        const row = el('div', 'ts-bk-row');
        const go = button('Restore', 'fa-check', 'ts-bk-primary', () => applyPlan(p.take, true));
        const no = button('Cancel', '', 'ts-bk-ghost', () => { if (busy) return; pending = null; message = null; render(); });
        row.append(go, no);
        card.append(row);
        return card;
    }

    // ---- restore: apply ----
    function hasUndo() {
        try { return !!localStorage.getItem(UNDO_KEY); } catch { return false; }
    }
    function setBusy(on, text) {
        busy = on;
        body.querySelectorAll('button').forEach((b) => { b.disabled = on; });
        if (on && text) {
            body.querySelector('.ts-bk-msg')?.remove();
            const m = el('p', 'ts-bk-msg ts-bk-ok', text);
            m.setAttribute('role', 'status');
            body.querySelector('.ts-bk-card, .ts-bk-block:nth-child(2)')?.append(m);
        }
    }
    /** Change `S` in place, keep the old values, save, wait for the server, reload. */
    async function applyPlan(take, keepUndo) {  // keepUndo false = this IS the undo
        if (busy) return;
        // Restoring reloads the page, which would throw away a reply that is being written: wait for it.
        if (st.isBusy()) { st.whenIdle(() => applyPlan(take, keepUndo), 'your backup', 'Restoring'); return; }
        const keys = Object.keys(take);
        if (!keys.length) { message = { kind: 'error', text: 'There was nothing to restore in that file.' }; pending = null; render(); return; }
        setBusy(true, 'Restoring…');
        const before = {};
        for (const k of keys) before[k] = k in S ? sane(JSON.parse(JSON.stringify(S[k]))) : undefined;
        if (keepUndo) {
            try { localStorage.setItem(UNDO_KEY, JSON.stringify({ at: Date.now(), settings: snapshot() })); } catch { /* too big or blocked: no undo this time */ }
        }
        for (const k of keys) S[k] = take[k];
        let ok = false;
        try { ok = await saveAndConfirm(S, keys); } catch { ok = false; }
        if (!ok) {
            // never leave half a restore: put the old values back
            for (const k of keys) { if (before[k] === undefined) delete S[k]; else S[k] = before[k]; }
            api.save();
            if (keepUndo) { try { localStorage.removeItem(UNDO_KEY); } catch { /* ignore */ } }
            busy = false; pending = null;
            message = { kind: 'error', text: 'SillyTavern did not confirm the save, so nothing was changed. Try again.' };
            st.notify('error', 'Restore failed, nothing changed');
            render();
            return;
        }
        if (!keepUndo) { try { localStorage.removeItem(UNDO_KEY); } catch { /* ignore */ } }
        location.reload();
    }
    function undo() {
        if (busy) return;
        let snap = null;
        try { snap = JSON.parse(localStorage.getItem(UNDO_KEY)); } catch { /* ignore */ }
        if (kind(snap) !== 'object' || kind(snap.settings) !== 'object') {
            try { localStorage.removeItem(UNDO_KEY); } catch { /* ignore */ }
            message = { kind: 'error', text: 'The saved undo copy is not readable any more.' };
            render();
            return;
        }
        applyPlan(plan(snap.settings).take, false);
    }
}
