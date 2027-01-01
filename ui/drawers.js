// Drawers + settings hub: a bottom sheet that lists every ST panel, and a
// "‹ Back" bar injected into each of ST's own panels. Nothing of ST is moved or cloned.
import { setState } from '../core/state.js';
const ROWS = [
    { id: 'explore', icon: 'fa-compass', label: 'Explore characters', sub: 'Browse your library on the laptop' },
    { id: 'characters', icon: 'fa-address-book', label: 'Characters', sub: 'Browse and create characters' },
    { id: 'themes', icon: 'fa-palette', label: 'Themes and look', sub: 'Colors, bubbles, avatar shape' },
    { id: 'look', ev: 'ts:open-look', icon: 'fa-swatchbook', label: 'Change mood (live)', sub: 'Colours: tap one to try it' },
    { id: 'sys-settings-button', icon: 'fa-plug', label: 'API connections', sub: 'Choose the AI service and key' },
    { id: 'ai-config-button', icon: 'fa-sliders', label: 'AI response settings', sub: 'Presets, temperature, length' },
    { id: 'advanced-formatting-button', icon: 'fa-font', label: 'Advanced formatting', sub: 'Prompt format and templates' },
    { id: 'WI-SP-button', icon: 'fa-book-atlas', label: 'World Info', sub: 'Lorebooks and world details' },
    { id: 'user-settings-button', icon: 'fa-user-cog', label: 'User settings', sub: 'Interface and chat options' },
    { id: 'backgrounds-button', icon: 'fa-panorama', label: 'Backgrounds', sub: 'Pick a chat background' },
    { id: 'extensions-settings-button', icon: 'fa-cubes', label: 'Extensions', sub: 'Manage add-ons' },
    { id: 'persona-management-button', icon: 'fa-face-smile', label: 'Persona', sub: 'Who you are in the chat' },
    { id: 'search', ev: 'ts:search-chats', icon: 'fa-magnifying-glass', label: 'Search chats', sub: 'Find words in all your old chats' },
    { id: 'bookmarks', ev: 'ts:bookmarks', icon: 'fa-bookmark', label: 'Bookmarks', sub: 'Saved messages, tap to jump back' },
    { id: 'backup', ev: 'ts:backup', icon: 'fa-box-archive', label: 'Backup and restore', sub: 'Save TavernShell settings to one file' },
    { id: 'classic', icon: 'fa-clock-rotate-left', label: 'Switch to Classic ST', sub: 'Normal SillyTavern look, one tap to return' },
];
const PANEL_TITLES = { 'right-nav-panel': 'Characters', 'left-nav-panel': 'AI response settings' };

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const doc = document;
    let hub = null, sheet = null, closing = null;

    function el(tag, cls, html) {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }

    function build() {
        hub = el('div');
        hub.id = 'ts-hub';
        hub.hidden = true;
        hub.setAttribute('role', 'dialog');
        hub.setAttribute('aria-label', 'Settings');
        const backdrop = el('div', 'ts-hub-backdrop');
        sheet = el('div', 'ts-hub-sheet');
        const handle = el('div', 'ts-hub-handle');
        handle.appendChild(el('span'));
        const head = el('div', 'ts-hub-head');
        head.appendChild(el('div', 'ts-hub-title', 'Settings'));
        const x = el('button', 'ts-hub-close', '<i class="fa-solid fa-xmark"></i>');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close settings');
        head.appendChild(x);
        const list = el('div', 'ts-hub-list');
        for (const r of ROWS) {
            const b = el('button', 'ts-hub-row');
            b.type = 'button';
            b.dataset.target = r.id;
            b.innerHTML = `<span class="ts-hub-ico"><i class="fa-solid ${r.icon}"></i></span>` +
                `<span class="ts-hub-txt"><span class="ts-hub-label"></span><span class="ts-hub-sub"></span></span>` +
                `<i class="fa-solid fa-chevron-right ts-hub-chev"></i>`;
            b.querySelector('.ts-hub-label').textContent = r.label;
            b.querySelector('.ts-hub-sub').textContent = r.sub;
            list.appendChild(b);
        }
        sheet.append(handle, head, list);
        hub.append(backdrop, sheet);
        doc.body.appendChild(hub);

        backdrop.addEventListener('click', closeHub);
        x.addEventListener('click', closeHub);
        list.addEventListener('click', (e) => {
            const row = e.target.closest('.ts-hub-row');
            if (!row) return;
            const id = row.dataset.target;
            closeHub(true);
            setTimeout(() => {
                const ev = ROWS.find((r) => r.id === id)?.ev;
                if (ev) doc.dispatchEvent(new CustomEvent(ev));
                else if (id === 'themes') doc.dispatchEvent(new CustomEvent('ts:open-themes'));
                else if (id === 'explore') doc.dispatchEvent(new CustomEvent('ts:open-explore'));
                else if (id === 'characters') st.openCharacterList();
                else if (id === 'classic') doc.getElementById('ts-classic-toggle')?.click();
                else st.toggleDrawer(id);
            }, 30);
        });

        // Drag the handle/header down to dismiss.
        let y0 = null, dy = 0;
        const start = (e) => { y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; };
        const move = (e) => {
            if (y0 == null) return;
            dy = Math.max(0, e.touches[0].clientY - y0);
            sheet.style.transform = `translateY(${dy}px)`;
        };
        const end = () => {
            if (y0 == null) return;
            y0 = null;
            sheet.style.transition = '';
            sheet.style.transform = '';
            if (dy > 80) closeHub();
        };
        for (const t of [handle, head]) {
            t.addEventListener('touchstart', start, { passive: true });
            t.addEventListener('touchmove', move, { passive: true });
            t.addEventListener('touchend', end);
            t.addEventListener('touchcancel', end);
        }
    }

    function openHub() {
        if (!hub) build();
        clearTimeout(closing);
        hub.hidden = false;
        void hub.offsetWidth;
        hub.classList.add('ts-open');
    }
    function closeHub(instant) {
        if (!hub || hub.hidden) return;
        hub.classList.remove('ts-open');
        clearTimeout(closing);
        if (instant === true) { hub.hidden = true; return; }
        closing = setTimeout(() => { hub.hidden = true; }, 180);
    }

    doc.addEventListener('ts:open-hub', openHub);
    doc.addEventListener('ts:close-hub', () => closeHub());
    doc.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && hub && !hub.hidden) { e.preventDefault(); closeHub(); }
    });

    // "‹ Back" bar at the top of each of ST's own panels (injected once per panel).
    function injectBars() {
        doc.querySelectorAll('#top-settings-holder .drawer-content').forEach((panel) => {
            if (panel.querySelector(':scope > .ts-backbar')) return;
            const owner = panel.closest('.drawer');
            const row = ROWS.find((r) => r.id === owner?.id);
            const title = PANEL_TITLES[panel.id] || row?.label || '';
            const bar = el('div', 'ts-backbar');
            const b = el('button', 'ts-backbtn', '<i class="fa-solid fa-chevron-left"></i><span>Back</span>');
            b.type = 'button';
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                // Characters panel on a character's page: Back = back to the list (ST's own list button is hidden).
                if (panel.id === 'right-nav-panel' && !st.charListShown()) { st.showCharacterList(); return; }
                if (!phone.matches || panel.dataset.tsSlide === 'out') { if (!phone.matches) st.closeAllDrawers(); return; }
                panel.dataset.tsSlide = 'out'; // leaves to the right, then ST closes it
                setTimeout(() => { st.closeAllDrawers(); delete panel.dataset.tsSlide; }, reduce.matches ? 100 : 150);
            });
            const t = el('span', 'ts-backtitle');
            t.textContent = title;
            bar.append(b, t);
            panel.insertBefore(bar, panel.firstChild);
        });
    }
    injectBars();
    setTimeout(injectBars, 1500);
    try { st.enableCardStars(); } catch (err) { console.warn('[TavernShell] card stars', err); }
    // body[data-ts-charlist] while the Characters panel shows its list (an attribute, not a content-based selector: ST animates
    // style attributes inside the panel every frame, and a content-based selector re-checked the whole panel each time).
    try { st.watchCharList((shown) => setState('charlist', shown)); } catch { /* optional */ }
    // The top bar's ‹ is the only Back button: it asks the open panel to go back (same steps as the old bar button).
    doc.addEventListener('ts:panel-back', () => {
        const btn = doc.querySelector('#top-settings-holder .drawer-content.openDrawer > .ts-backbar .ts-backbtn');
        if (btn) btn.click(); else st.closeAllDrawers();
    });

    // Forward slide: whenever one of ST's panels gets opened (from the hub or the top bar), it enters from the right.
    const phone = matchMedia('(max-width: 1000px)');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const holder = st.settingsHolder();
    function slideIn(panel) {
        panel.dataset.tsSlide = 'pre'; // an attribute, not a class: ST rescans the whole panel on a class change
        void panel.offsetWidth; // start from the shifted state
        panel.dataset.tsSlide = 'go';
        setTimeout(() => { if (panel.dataset.tsSlide === 'go') delete panel.dataset.tsSlide; }, 260);
    }
    if (holder) {
        // body[data-ts-panel-open] while any panel is open (top bar uses it; cheaper than a content-based body rule).
        const panels = holder.getElementsByClassName('drawer-content'); // live list, a handful of panels
        const markOpen = () => setState('panel-open', [...panels].some((p) => p.classList.contains('openDrawer')));
        markOpen();
        new MutationObserver((muts) => {
            if (!muts.some((m) => m.target.classList.contains('drawer-content'))) return; // a button or card changed, not a panel
            markOpen();
            if (!phone.matches) return;
            for (const m of muts) {
                const t = m.target;
                if (t.classList?.contains('drawer-content') && t.classList.contains('openDrawer') && !(m.oldValue || '').includes('openDrawer')) slideIn(t);
            }
        }).observe(holder, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    }
    doc.addEventListener('ts:open-hub', injectBars);

    // ---- Panel hooks: CSS classes that replace parent-lookup rules (speed job, v0.2.2) ----
    // ST's panels are fixed markup, so each row/button gets a class once and drawers.css styles the class.
    //   ts-fc-btn      .flex-container holding a .menu_button directly     ts-fc-select  ... holding a <select>
    //   ts-fc-small    ... holding a <small>                                ts-fc-cbl     ... holding a .checkbox_label
    //   ts-fc-cbvis    ... holding a .checkbox_label with a visible switch  ts-lbl-num    label with <small> + number box
    //   ts-cb / ts-cb-vis  .checkbox_label with a switch / a visible switch
    //   ts-mb-label    .menu_button with a text/label child   ts-mb-icon  icon-only   ts-mb-bare  no children   ts-mb-nospan  no span/small/b
    //   ts-open        .inline-drawer whose content is open (ST sets the content's inline display)
    //   ts-checked / ts-fv   label whose switch is on / has keyboard focus
    // Rows tied to one ST id are marked in core/adapter.js (markDrawerHooks).
    const NOT_LABEL = 'i, input, .displayNone, [style*="none"]';
    const NOT_VIS = ':not(.displayNone, [style*="none"])';
    const tog = (e, c, on) => { if (e.classList.contains(c) !== on) e.classList.toggle(c, on); };
    // Several classes in one go: SillyTavern re-checks an element after every single class change (scripts/keyboard.js).
    const togs = (e, map) => {
        const add = [], del = [];
        for (const c in map) if (e.classList.contains(c) !== !!map[c]) (map[c] ? add : del).push(c);
        if (add.length) e.classList.add(...add);
        if (del.length) e.classList.remove(...del);
    };
    function markButton(b) {
        const kids = b.children;
        const label = [...kids].some((c) => !c.matches(NOT_LABEL));
        togs(b, {
            'ts-mb-label': label,
            'ts-mb-icon': !label && [...kids].some((c) => c.tagName === 'I'),
            'ts-mb-bare': kids.length === 0,
            'ts-mb-nospan': !b.querySelector('span, small, b'),
        });
        const p = b.parentElement;
        if (p?.classList.contains('flex-container')) tog(p, 'ts-fc-btn', true);
    }
    function syncDrawer(d) {
        const c = d.querySelector(':scope > .inline-drawer-content');
        if (c) tog(d, 'ts-open', (c.getAttribute('style') || '').includes('block'));
    }
    function syncLabel(l) {
        const i = l.querySelector('input[type="checkbox"]');
        if (i) tog(l, 'ts-checked', i.checked);
    }
    const CARD = '.character_select, .group_select, .bogus_folder_select';
    function markIn(root) {
        const hit = (sel) => { const a = [...root.querySelectorAll(sel)].filter((e) => !e.closest(CARD)); if (root.matches?.(sel)) a.push(root); return a; };
        hit('.menu_button').forEach(markButton);
        const own = root.closest?.('.menu_button');
        if (own) markButton(own);
        hit('.checkbox_label').forEach((l) => {
            const cb = [...l.children].find((c) => c.matches('input[type="checkbox"]'));
            const vis = !!cb && cb.matches(NOT_VIS);
            togs(l, { 'ts-cb': !!cb, 'ts-cb-vis': vis });
            const p = l.parentElement;
            if (p?.classList.contains('flex-container')) togs(p, vis ? { 'ts-fc-cbl': true, 'ts-fc-cbvis': true } : { 'ts-fc-cbl': true });
        });
        hit('.flex-container').forEach((f) => {
            const k = f.children;
            togs(f, { 'ts-fc-select': [...k].some((c) => c.tagName === 'SELECT'), 'ts-fc-small': [...k].some((c) => c.tagName === 'SMALL') });
        });
        hit('label').forEach((l) => {
            const k = [...l.children];
            tog(l, 'ts-lbl-num', k.some((c) => c.tagName === 'SMALL') && k.some((c) => c.matches('input[type="number"]')));
            syncLabel(l);
        });
        hit('.inline-drawer').forEach(syncDrawer);
    }
    function markHooks() {
        st.markDrawerHooks();
        // Children of the Extensions auto-connect row (a child selector "> *" would be tried on every element).
        doc.querySelectorAll('.flex-container.ts-ext-autoconn').forEach((r) => { for (const c of r.children) c.classList.add('ts-eak'); });
    }
    markHooks();
    setTimeout(markHooks, 1500);
    // The panels are closed at start, so their ~1200 elements are marked one panel at a time when the phone is idle
    // (all at once cost about half a second of the start at phone speed). A panel opened earlier is marked as it opens, below.
    const toMark = [...doc.querySelectorAll('.drawer-content')];
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 100));
    const markNext = () => {
        const p = toMark.shift();
        if (!p) return;
        markIn(p);
        idle(markNext, { timeout: 3000 });
    };
    toMark.filter((p) => p.classList.contains('openDrawer')).forEach(markIn);
    setTimeout(() => idle(markNext, { timeout: 3000 }), 600);
    // Folding sections: ST toggles the content's inline display (animated), the chevron flips at once.
    doc.addEventListener('click', (e) => {
        const d = e.target.closest?.('.inline-drawer-toggle')?.closest('.inline-drawer');
        if (!d) return;
        setTimeout(() => syncDrawer(d), 30);
        setTimeout(() => syncDrawer(d), 450);  // closing: ST hides the content when its 400 ms slide ends
    }, true);
    doc.addEventListener('inline-drawer-toggle', (e) => { if (e.target.classList?.contains('inline-drawer')) syncDrawer(e.target); }, true);
    doc.addEventListener('change', (e) => { const l = e.target.closest?.('label'); if (l && e.target.matches?.('input[type="checkbox"]')) syncLabel(l); }, true);
    // Keyboard focus ring on the label (mirrors :focus-visible of its switch).
    const fv = (e, on) => { const l = e.target.matches?.('label > input[type="checkbox"]') && e.target.parentElement; if (l) tog(l, 'ts-fv', on && e.target.matches(':focus-visible')); };
    doc.addEventListener('focusin', (e) => fv(e, true), true);
    doc.addEventListener('focusout', (e) => fv(e, false), true);
    // Rows ST adds later (extension lists, World Info entries...): look at the added parts only; the character cards are skipped.
    if (holder) {
        const added = new Set();
        let queued = false;
        const flush = () => {
            queued = false;
            for (const n of added) if (n.isConnected) markIn(n);
            added.clear();
        };
        new MutationObserver((muts) => {
            for (const m of muts) for (const n of m.addedNodes) {
                if (n.nodeType !== 1 || n.matches(CARD) || n.closest(CARD)) continue;
                added.add(n);
            }
            if (added.size && !queued) { queued = true; requestAnimationFrame(flush); }
        }).observe(holder, { childList: true, subtree: true });
        // Whenever a panel opens, refresh the state-based marks (ST sets some switches / hidden labels from code).
        new MutationObserver((muts) => {
            for (const m of muts) {
                const t = m.target;
                if (t.classList?.contains('drawer-content') && t.classList.contains('openDrawer') && !(m.oldValue || '').includes('openDrawer')) markIn(t);
            }
        }).observe(holder, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    }
}
