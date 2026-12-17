// Look switcher (v0.5.0): one tap from the ✦/+ menu or Settings opens a slim strip at the bottom with the three looks
// (Original, Studio, Halo) and the current look's moods. Each tap applies at once to the real screen behind it
// (live preview). Done keeps it, Undo goes back to what you had when you opened it. Classic mode: nothing.
const SKINS = [
    { id: 'original', name: 'Original', sw: 'linear-gradient(135deg,#6f74f0,#3b3f9e)' },
    { id: 'studio', name: 'Studio', sw: 'linear-gradient(135deg,#ffb454,#ff5ea8)' },
    { id: 'halo', name: 'Halo', sw: 'linear-gradient(135deg,#ff4d8d,#9781ff)' },
];
function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

export function init(api) {
    if (!api.active || !api.skin) return;
    let root = null, skinsRow = null, moodRow = null, start = null, openNow = false, hideTimer = 0;

    const keepFromSt = (n) => { for (const t of ['touchstart', 'mousedown']) n.addEventListener(t, (e) => e.stopPropagation(), { passive: true }); };

    function build() {
        root = el('div');
        root.id = 'ts-look';
        root.hidden = true;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'Switch look');
        const head = el('div', 'ts-look-head');
        const title = el('span', 'ts-look-title', 'Look');
        const undo = el('button', 'ts-look-undo', 'Undo');
        undo.type = 'button';
        const done = el('button', 'ts-look-done', 'Done');
        done.type = 'button';
        head.append(title, undo, done);
        skinsRow = el('div', 'ts-look-skins');
        skinsRow.setAttribute('role', 'radiogroup');
        for (const k of SKINS) {
            const b = el('button', 'ts-look-skin');
            b.type = 'button';
            b.dataset.skin = k.id;
            b.setAttribute('role', 'radio');
            const sw = el('span', 'ts-look-sw');
            sw.style.background = k.sw;
            b.append(sw, el('span', 'ts-look-name', k.name));
            skinsRow.append(b);
        }
        moodRow = el('div', 'ts-look-moods');
        root.append(head, skinsRow, moodRow);
        document.body.append(root);
        keepFromSt(root);

        skinsRow.addEventListener('click', (e) => {
            const b = e.target.closest('.ts-look-skin');
            if (b) api.skin.set(b.dataset.skin);
        });
        moodRow.addEventListener('click', (e) => {
            const b = e.target.closest('.ts-look-mood');
            if (b) api.skin.setMood(b.dataset.mood);
            else if (e.target.closest('.ts-look-themes')) { close(); document.dispatchEvent(new CustomEvent('ts:open-themes')); }
        });
        done.addEventListener('click', close);
        undo.addEventListener('click', () => {
            if (start) {
                api.skin.set(start.skin);
                if (start.skin !== 'original') api.skin.setMood(start.mood);
            }
            close();
        });
    }

    function sync() {
        if (!openNow || !root) return;
        const skin = api.skin.get(), mood = api.skin.mood();
        for (const b of skinsRow.children) b.setAttribute('aria-checked', String(b.dataset.skin === skin));
        if (moodRow.dataset.skin !== skin) {
            moodRow.dataset.skin = skin;
            if (skin === 'original') {
                const b = el('button', 'ts-look-themes', 'Pick a colour theme…');
                b.type = 'button';
                moodRow.replaceChildren(b);
            } else {
                moodRow.replaceChildren(...Object.entries(api.skin.moodsFor(skin)).map(([id, m]) => {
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
        }
        for (const b of moodRow.querySelectorAll('.ts-look-mood')) b.setAttribute('aria-checked', String(b.dataset.mood === mood));
    }

    function open() {
        if (openNow) return;
        if (!root) build();
        openNow = true;
        start = { skin: api.skin.get(), mood: api.skin.mood() };
        api.skin.preload();
        clearTimeout(hideTimer);
        moodRow.dataset.skin = '';
        root.hidden = false;
        sync();
        void root.offsetWidth;
        root.classList.add('ts-open');
        document.body.classList.add('ts-look-open');
    }
    function close() {
        if (!openNow) return;
        openNow = false;
        root.classList.remove('ts-open');
        document.body.classList.remove('ts-look-open');
        api.skin.trim();  // Original does not keep Studio's / Halo's stylesheets
        hideTimer = setTimeout(() => { root.hidden = true; }, 220);
    }

    document.addEventListener('ts:open-look', open);
    document.addEventListener('ts:skin-changed', sync);
}
