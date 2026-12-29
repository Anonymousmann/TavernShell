// Your own colours for dialogue and narration (settings textSay / textNarr, '' = the look's own colour).
// Dialogue = quoted speech on both sides + your own plain messages (the owner types no quotes).
// Narration = the AI's text outside quotes + *asterisk* text on both sides.
// The pick wins over the theme, the look, per-speaker colours and ST. Only body attributes + variables change;
// CSS (ui/text-colors.css) does the colouring, so streaming and message HTML are untouched.
const PARTS = [
    { key: 'textSay', attr: 'data-ts-say', css: '--ts-pick-say', title: 'Dialogue colour', note: 'Words in "quotes", and everything you type' },
    { key: 'textNarr', attr: 'data-ts-narr', css: '--ts-pick-narr', title: 'Narration colour', note: 'Story text and *actions*' },
];
const SWATCHES = [
    ['White', '#ffffff'], ['Cream', '#f6ead2'], ['Grey', '#9aa1ad'], ['Black', '#111114'],
    ['Pink', '#ff8fc7'], ['Rose', '#ff7b8a'], ['Peach', '#ffb38a'], ['Orange', '#ff9f43'], ['Gold', '#f5cd6a'],
    ['Yellow', '#f4ee7c'], ['Lime', '#b9e769'], ['Green', '#76dd9a'], ['Teal', '#5fe0d4'], ['Sky', '#8ecbff'],
    ['Blue', '#6fa0ff'], ['Lavender', '#bba6ff'], ['Purple', '#d58cf5'], ['Red', '#ff5d5d'],
];
const HEX = /^#[0-9a-f]{6}$/i;
const value = (api, p) => (HEX.test(api.settings[p.key]) ? api.settings[p.key] : '');

function apply(api) {
    for (const p of PARTS) {
        const v = value(api, p);
        document.body.toggleAttribute(p.attr, !!v);
        if (v) document.body.style.setProperty(p.css, v); else document.body.style.removeProperty(p.css);
    }
}

function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
}

/** The "Text colours" section of the Appearance sheet (ui/theme-panel.js). */
export function buildTextColors(api) {
    const box = node('div', 'ts-tc');
    const sample = node('div', 'ts-tc-sample');
    sample.append(node('span', 'ts-tc-s-narr', 'She looks up. '), node('span', 'ts-tc-s-say', '"Stay a little longer?"'));
    const syncs = [];
    const set = (p, v) => {
        api.settings[p.key] = v;
        api.save();
        apply(api);
        syncs.forEach((f) => f());
    };
    box.append(sample);
    for (const p of PARTS) {
        const fold = node('details', 'ts-tc-part');
        fold.dataset.key = p.key;
        const sum = node('summary');
        const names = node('span', 'ts-tc-names');
        names.append(node('b', '', p.title), node('small', '', p.note));
        const now = node('span', 'ts-tc-now');
        const dot = node('i', 'ts-tc-dot');
        const word = node('span');
        now.append(dot, word);
        sum.append(names, now);

        const grid = node('div', 'ts-tc-grid');
        const buttons = [['Default', ''], ...SWATCHES].map(([name, hex]) => {
            const b = node('button', hex ? 'ts-tc-sw' : 'ts-tc-sw ts-tc-def', hex ? '' : 'Auto');
            b.type = 'button';
            b.dataset.hex = hex;
            b.setAttribute('aria-label', `${p.title}: ${name}`);
            if (hex) b.style.setProperty('--sw', hex);
            b.addEventListener('click', () => set(p, hex));
            return b;
        });
        // Any other colour: the phone's own colour picker.
        const custom = node('label', 'ts-tc-sw ts-tc-custom', '+');
        const input = node('input');
        input.type = 'color';
        input.setAttribute('aria-label', `${p.title}: any colour`);
        input.addEventListener('change', () => set(p, input.value));
        custom.append(input);
        grid.append(...buttons, custom);
        fold.append(sum, grid);
        box.append(fold);

        syncs.push(() => {
            const v = value(api, p);
            const known = SWATCHES.find(([, hex]) => hex === v.toLowerCase());
            word.textContent = v ? (known ? known[0] : 'Custom') : 'Auto';
            dot.style.background = v || 'transparent';
            buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hex === v.toLowerCase())));
            custom.setAttribute('aria-pressed', String(!!v && !known));
            if (v) input.value = v;
        });
    }
    syncs.forEach((f) => f());
    return box;
}

export function init(api) {
    if (!api.active) return;
    apply(api);
}
