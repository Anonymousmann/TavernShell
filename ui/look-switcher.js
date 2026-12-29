// Mood picker (was the look switcher, v0.5.0; one look since 2026-12-29): one tap from the ✦/+ menu or Settings opens
// a panel at the bottom with every mood. Each tap applies at once to the real screen behind it (live preview).
// Done keeps it, Undo goes back to the mood you had when you opened it. Classic mode: nothing.
// Owner's phone: taps between 73.4% and 82.3% of the width do nothing. The moods sit left of that strip and
// Undo / Done right of it (ui/look-switcher.css).
import { setState } from '../core/state.js';
function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

export function init(api) {
    if (!api.active || !api.skin) return;
    let root = null, moodRow = null, start = null, openNow = false, hideTimer = 0;

    const keepFromSt = (n) => { for (const t of ['touchstart', 'mousedown']) n.addEventListener(t, (e) => e.stopPropagation(), { passive: true }); };

    function build() {
        root = el('div');
        root.id = 'ts-look';
        root.hidden = true;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'Change mood');
        const title = el('span', 'ts-look-title', 'Mood');
        const undo = el('button', 'ts-look-undo', 'Undo');
        undo.type = 'button';
        const done = el('button', 'ts-look-done', 'Done');
        done.type = 'button';
        moodRow = el('div', 'ts-look-moods');
        moodRow.setAttribute('role', 'radiogroup');
        moodRow.setAttribute('aria-label', 'Mood');
        root.append(title, moodRow, undo, done);
        document.body.append(root);
        keepFromSt(root);

        moodRow.addEventListener('click', (e) => {
            const b = e.target.closest('.ts-look-mood');
            if (b) api.skin.setMood(b.dataset.mood);
        });
        done.addEventListener('click', close);
        undo.addEventListener('click', () => {
            if (start) api.skin.setMood(start);
            close();
        });
    }

    function sync() {
        if (!openNow || !root) return;
        const mood = api.skin.mood();
        if (!moodRow.childElementCount) {
            moodRow.replaceChildren(...Object.entries(api.skin.moods()).map(([id, m]) => {
                const b = el('button', 'ts-look-mood');
                b.type = 'button';
                b.dataset.mood = id;
                b.setAttribute('role', 'radio');
                b.style.setProperty('--ts-lk-m', m.tokens.accent);
                b.style.setProperty('--ts-lk-m2', m.tokens['accent-to'] || m.tokens.accent);
                b.append(el('span', 'ts-look-dot'), el('span', null, m.label));
                return b;
            }));
        }
        for (const b of moodRow.children) b.setAttribute('aria-checked', String(b.dataset.mood === mood));
    }

    function open() {
        if (openNow) return;
        if (!root) build();
        openNow = true;
        start = api.skin.mood();
        clearTimeout(hideTimer);
        moodRow.replaceChildren(); // "My theme" shows the colours of the theme chosen now
        root.hidden = false;
        sync();
        void root.offsetWidth;
        root.classList.add('ts-open');
        setState('look-open', true);
    }
    function close() {
        if (!openNow) return;
        openNow = false;
        root.classList.remove('ts-open');
        setState('look-open', false);
        hideTimer = setTimeout(() => { root.hidden = true; }, 220);
    }

    document.addEventListener('ts:open-look', open);
    document.addEventListener('ts:skin-changed', sync);
}
