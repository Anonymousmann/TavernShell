// Gradient sliders: ST's range inputs fill from the left up to the knob.
// CSS can't know the knob position in Chrome, so this module copies each slider's
// position into two CSS variables on the input: --ts-fill (e.g. 37%) and --ts-frac (0.37).
// ST often sets slider values from its own code without firing events, so a light
// re-check also runs on a timer (only while the page is visible).
export function init(api) {
    if (!api.active) return;
    const RANGE = 'input[type="range"]';
    let timer = 0;

    function sync(input) {
        const min = parseFloat(input.min) || 0;
        const max = input.max === '' ? 100 : parseFloat(input.max);
        const span = max - min;
        let f = span > 0 ? (parseFloat(input.value) - min) / span : 0;
        if (!Number.isFinite(f)) f = 0;
        f = Math.min(1, Math.max(0, f));
        const key = String(f);
        if (input._tsFrac === key) return; // nothing moved: no style write
        input._tsFrac = key;
        input.style.setProperty('--ts-fill', `${(f * 100).toFixed(3)}%`);
        input.style.setProperty('--ts-frac', f.toFixed(5));
    }

    // CSS hooks instead of content-based rules: ts-range-row = row holding slider + number box directly;
    // ts-range-row2 = number box inside a child div (that div = ts-range-num). Set once per slider.
    // Children of a marked row get classes so CSS never needs "> *" or ":first-child": ts-rk (every child), ts-rk1 (first), ts-rkn (the others).
    function kids(row) {
        let i = 0;
        for (const c of row.children) { c.classList.add('ts-rk', i++ ? 'ts-rkn' : 'ts-rk1'); }
    }
    function mark(input) {
        if (input._tsMarked) return;
        // Chat Completion blocks: .range-block > title + .range-block-range-and-counter > (.range-block-range > slider, .range-block-counter > number).
        const blk = input.parentElement?.classList.contains('range-block-range') ? input.parentElement.parentElement?.parentElement : null;
        if (blk?.classList.contains('range-block') && blk.querySelector(':scope > .range-block-title') && blk.querySelector(':scope > .range-block-range-and-counter > .range-block-counter')) {
            blk.classList.add('ts-range-blk'); kids(blk); input._tsMarked = true; return;
        }
        if (!input.classList.contains('neo-range-slider')) return;
        const row = input.parentElement;
        if (!row) return;
        if (row.querySelector(':scope > input.neo-range-input')) { row.classList.add('ts-range-row'); kids(row); input._tsMarked = true; return; }
        const num = [...row.children].find((c) => c.tagName === 'DIV' && c.querySelector(':scope > input.neo-range-input'));
        if (num) { row.classList.add('ts-range-row2'); num.classList.add('ts-range-num'); kids(row); input._tsMarked = true; }
    }
    const syncAll = () => document.querySelectorAll(RANGE).forEach((i) => { mark(i); sync(i); });
    const later = () => {
        clearTimeout(timer);
        timer = setTimeout(syncAll, 60);
    };

    const onEdit = (e) => { if (e.target.matches?.(RANGE)) sync(e.target); };
    document.addEventListener('input', onEdit, true);
    document.addEventListener('change', onEdit, true);
    // New sliders appearing (extensions add their own). Chat changes are skipped first thing (streaming = many mutations).
    const chat = document.getElementById('chat');
    new MutationObserver((muts) => {
        for (const m of muts) {
            if (chat && chat.contains(m.target)) continue;
            for (const n of m.addedNodes) {
                if (n.nodeType === 1 && (n.matches(RANGE) || n.querySelector(RANGE))) { later(); return; }
            }
        }
    }).observe(document.body, { childList: true, subtree: true });
    // ST sets values from code without events: re-check, but only sliders in an open panel, and only while one is open.
    setInterval(() => {
        if (document.hidden) return;
        const open = document.querySelectorAll('.drawer-content.openDrawer');
        if (open.length) open.forEach((d) => d.querySelectorAll(RANGE).forEach(sync));
    }, 1000);
    document.addEventListener('click', later, true);
    syncAll();
}
