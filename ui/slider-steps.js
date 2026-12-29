// − and + beside the number of every settings slider (One look). Owner, 2026-12-29: the phone has a dead vertical strip, so a slider
// knob can't reach the values that lie in it. Tap = one handy step, hold = keeps going. They move ST's own slider; ST does the rest.
// Rows are found by the classes ui/sliders.js sets (ts-range-row / -row2 / -blk). Styles: skins/one/parts.css. Built only in One.
export function init(api) {
    if (!api.active) return;
    const ROWS = '.ts-range-row, .ts-range-row2, .ts-range-blk';
    const isOne = () => document.body.classList.contains('ts-skin-one');

    // A handy step: about 1/40 of the range as 1, 2 or 5 × a power of ten, never finer than the slider's own step.
    function handy(input) {
        const own = parseFloat(input.step) || 1;
        const span = (parseFloat(input.max) || 100) - (parseFloat(input.min) || 0);
        const raw = span / 40;
        const p = 10 ** Math.floor(Math.log10(raw));
        const nice = [1, 2, 5, 10].map((n) => n * p).find((n) => n >= raw * 0.999);
        return Math.max(own, Math.round(nice / own) * own);
    }
    function move(input, dir) {
        if (input.disabled) return;
        const min = parseFloat(input.min) || 0;
        const max = input.max === '' ? 100 : parseFloat(input.max);
        const s = handy(input);
        const now = parseFloat(input.value) || 0;
        // Land on round values: 0.73 + → 0.75, not 0.78.
        const k = now / s;
        const next = dir > 0 ? (Math.floor(k + 1e-6) + 1) * s : (Math.ceil(k - 1e-6) - 1) * s;
        const v = Math.min(max, Math.max(min, next));
        if (v === now) return;
        input.value = String(Number(v.toFixed(6)));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function button(input, dir, name) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ts-step ${dir > 0 ? 'ts-step-up' : 'ts-step-down'}`;
        b.setAttribute('aria-label', `${dir > 0 ? 'More' : 'Less'}: ${name}`);
        b.textContent = dir > 0 ? '+' : '−';
        let wait = 0, run = 0, held = false;
        const stop = () => { clearTimeout(wait); clearInterval(run); };
        b.addEventListener('pointerdown', () => {
            held = false; stop();
            wait = setTimeout(() => { held = true; run = setInterval(() => (b.isConnected ? move(input, dir) : stop()), 90); }, 420);
        });
        for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, stop);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!held) move(input, dir); held = false; });
        return b;
    }

    function add(row) {
        if (row._tsSteps) return;
        const slider = row.querySelector('input[type="range"]');
        const num = row.classList.contains('ts-range-row') ? row.querySelector(':scope > input.neo-range-input')
            : row.querySelector('.ts-range-num > input, .range-block-counter > input');
        if (!slider || !num) return;
        const name = (row.querySelector('.ts-rk1, .range-block-title')?.textContent || 'value').trim().replace(/\s+/g, ' ').slice(0, 60);
        const down = button(slider, -1, name), up = button(slider, 1, name);
        num.before(down); num.after(up);
        row.classList.add('ts-steps');
        // Several sliders squeezed side by side (Mirostat): give each its own line.
        const p = row.parentElement;
        const wrap = p && [...p.children].filter((c) => c.matches(ROWS)).length > 1 && getComputedStyle(p).display === 'flex' ? p : null;
        wrap?.classList.add('ts-steps-wrap');
        row._tsSteps = { down, up, wrap };
        built.add(row);
    }
    // Sliders with no number box on User settings and Extensions: a − … + bar under the slider (− and + clear the dead strip).
    const BARE = '#user-settings-block input[type="range"], #rm_extensions_block input[type="range"]';
    const bars = new Set();
    function addBare(input) {
        if (input._tsBar || input.closest(ROWS) || input.style.display === 'none') return;
        const label = input.id && document.querySelector(`label[for="${input.id}"]`);
        const name = (label?.textContent || input.title || 'value').trim().replace(/\s+/g, ' ').slice(0, 60);
        const bar = document.createElement('div');
        bar.className = 'ts-stepbar';
        bar.append(button(input, -1, name), button(input, 1, name));
        // The two-knob width slider: both bars go under the pair, each named for its edge.
        const pair = input.closest('.doubleRangeInputContainer')?.parentElement;
        if (pair) {
            const right = input.id.endsWith('_right');
            const cap = document.createElement('small');
            cap.textContent = right ? 'Right edge' : 'Left edge';
            bar.children[0].after(cap);
            const last = [...bars].map((i) => i._tsBar).filter((x) => x.parentElement === pair.parentElement).pop();
            (last || pair).after(bar);
        } else input.after(bar);
        input._tsBar = bar;
        bars.add(input);
    }
    const built = new Set();
    function remove() {
        for (const input of bars) { input._tsBar.remove(); input._tsBar = null; }
        bars.clear();
        for (const row of built) {
            row._tsSteps.down.remove(); row._tsSteps.up.remove(); row._tsSteps.wrap?.classList.remove('ts-steps-wrap');
            row.classList.remove('ts-steps'); row._tsSteps = null;
        }
        built.clear();
    }
    let timer = 0;
    const later = (ms) => { clearTimeout(timer); timer = setTimeout(() => { if (!isOne()) return; document.querySelectorAll(ROWS).forEach(add); document.querySelectorAll(BARE).forEach(addBare); }, ms); };
    // Panels, folds and new extension sliders all show after a tap; ui/sliders.js marks their rows 60 ms after it.
    document.addEventListener('click', () => { if (isOne() && document.querySelector('.drawer-content.openDrawer')) later(120); }, true);
    // A dropdown pick can build new sliders (voice provider).
    document.addEventListener('change', (e) => { if (isOne() && e.target.tagName === 'SELECT') later(400); }, true);
    document.addEventListener('ts:skin-changed', () => { if (isOne()) later(120); else remove(); });
    if (isOne()) later(1500);
}
