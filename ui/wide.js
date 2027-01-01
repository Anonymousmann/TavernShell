// Movement for wide screens (laptop, desktop): a slow living background, cards that turn towards the pointer, a portrait with
// depth, and the gliding tile in the rail. Styles: skins/one/wide.css (same 1001px limit as ui/drawers.css). On a phone this
// does nothing. The pointer is read once per frame, and only the element under it is touched.
import { hasState, watchState } from '../core/state.js';

const CARDS = '.ts-fav, .ts-ex-card, .ts-h-cont, #rm_print_characters_block .character_select';
const MAX = { card: 9, cover: 2.2 }; // degrees

export function init(api) {
    if (!api.active) return;
    const wide = matchMedia('(min-width: 1001px)');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const mouse = matchMedia('(hover: hover) and (pointer: fine)');
    const $ = (id) => document.getElementById(id);

    // ---- living background ----
    function ambient() {
        if (!wide.matches || $('ts-amb')) return;
        const a = document.createElement('div');
        a.id = 'ts-amb';
        a.setAttribute('aria-hidden', 'true');
        a.append(document.createElement('i'), document.createElement('i'));
        document.body.prepend(a);
    }
    wide.addEventListener('change', () => { if (wide.matches) ambient(); else $('ts-amb')?.remove(); });
    ambient();

    // ---- pointer: tilt, glare, portrait depth ----
    let cur = null, frame = 0, ev = null;
    function rest(el) {
        delete el.dataset.tilt;
        for (const v of ['--rx', '--ry']) el.style.removeProperty(v);
    }
    function paint() {
        frame = 0;
        const card = ev.target.closest?.(CARDS) || null;
        if (cur && cur !== card) rest(cur);
        cur = card;
        if (card) {
            const r = card.getBoundingClientRect();
            const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
            const cover = card.classList.contains('ts-h-cont');
            const deg = cover ? MAX.cover : MAX.card;
            if (!cover && !card.querySelector(':scope > .ts-w-glare')) {
                const g = document.createElement('span');
                g.className = 'ts-w-glare';
                card.append(g);
            }
            card.dataset.tilt = '';
            card.style.setProperty('--rx', ((x - .5) * 2 * deg).toFixed(2));
            card.style.setProperty('--ry', ((y - .5) * 2 * deg).toFixed(2));
            card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
            card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
        }
        if (hasState('h-hero') && !hasState('h-home') && !hasState('panel-open')) {
            const img = document.querySelector('#ts-hero .ts-hero-img');
            if (img) img.style.translate = `${((.5 - ev.clientX / innerWidth) * 16).toFixed(1)}px ${((.5 - ev.clientY / innerHeight) * 12).toFixed(1)}px`;
        }
    }
    document.addEventListener('pointermove', (e) => {
        if (!wide.matches || calm.matches || !mouse.matches || e.pointerType === 'touch') return;
        ev = e;
        if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { if (cur) { rest(cur); cur = null; } });

    // ---- rail: always visible here, so it also has to leave Explore, the settings menu and a chat ----
    const dock = $('ts-dock');
    if (!dock) return;
    const shown = (id, cls) => { const e = $(id); return !!e && !e.hidden && e.classList.contains(cls); };
    function mark() {
        const go = shown('ts-hub', 'ts-open') ? 'settings'
            : shown('ts-explore', 'is-open') ? 'explore'
                : $('right-nav-panel')?.classList.contains('openDrawer') ? 'chars'
                    : hasState('panel-open') ? 'settings' : hasState('h-home') ? 'home' : '';
        const items = [...dock.children];
        const i = items.findIndex((b) => b.dataset.go === go);
        dock.toggleAttribute('data-none', i < 0);
        if (i >= 0) dock.style.setProperty('--i', i);
        if (wide.matches) items.forEach((b, n) => { b.classList.toggle('on', n === i); if (n === i) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    }
    const soon = () => { requestAnimationFrame(() => requestAnimationFrame(mark)); setTimeout(mark, 260); };
    dock.addEventListener('click', (e) => {
        const go = e.target.closest('.ts-dock-btn')?.dataset.go;
        if (!go || !wide.matches) return;
        if (go !== 'settings') document.dispatchEvent(new CustomEvent('ts:close-hub'));
        if (go !== 'explore') document.dispatchEvent(new CustomEvent('ts:close-explore'));
        if (go === 'explore' || go === 'settings') api.st.closeAllDrawers();
        if (go === 'home' && api.st.inChat()) api.st.closeChat();
    }, true);
    for (const s of ['panel-open', 'h-home', 'charlist']) watchState(s, soon);
    for (const t of ['click', 'keyup']) document.addEventListener(t, soon, { passive: true });
    mark();
}
