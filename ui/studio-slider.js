// Studio curved slider (replaces the straight "lens" slider in the Studio skin only).
// ST's own <input type=range> stays the source of truth: it is hidden, and this module draws a bowed SVG rail on top.
// Dragging writes the value with api.st.setSlider (same path the rings use); when ST changes the value
// (presets, Reply style, number box) the slider follows. Built/removed on `ts:skin-changed`. Styles: skins/studio/studio.css "Curved slider".
import { PRESETS, ORDER } from '../core/sampler-presets.js';
const NS = 'http://www.w3.org/2000/svg';
const H = 44, Y0 = 14, BOW = 16, PAD = 15, PRESS = 1.5, SNAP = 9; // strip height, rail chord y, bow depth, side padding, bow when touched, detent pull in px
const ROWS = '.ts-range-row,.ts-range-row2,.ts-range-blk';
const PANELS = '#top-settings-holder .drawer-content, #left-nav-panel:not(.ts-sp)';
const RM = matchMedia('(prefers-reduced-motion: reduce)');
let api = null, on = false, mo = null, ro = null, timer = 0, scanT = 0, uid = 0;
const items = new Set();

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const decimals = (s) => (String(s).split('.')[1] || '').length;
const railY = (f, s) => Y0 + 2 * f * (1 - f) * BOW * s; // quadratic bow: thumb y for fraction f

/** Reply-style preset values per ST slider: these become the detents. */
function detentMap() {
    const m = new Map();
    for (const k of Object.keys(PRESETS.balanced.v)) {
        const el = api.st.samplerInput(k);
        if (!el) continue;
        const set = m.get(el) || new Set();
        for (const n of ORDER) set.add(PRESETS[n].v[k]);
        m.set(el, set);
    }
    return m;
}

function build(row, input, detents) {
    const blkWrap = input.parentElement?.classList.contains('range-block-range') ? input.parentElement : null;
    const host = blkWrap ? blkWrap.parentElement : row;
    const id = `tss-sl${++uid}`;
    const root = document.createElement('div');
    root.className = 'tss-sl' + (blkWrap ? '' : ' ts-rk ts-rkn');
    root.tabIndex = 0;
    root.setAttribute('role', 'slider');
    const title = (blkWrap ? row.querySelector('.range-block-title') : row.firstElementChild)?.textContent.trim();
    if (title) root.setAttribute('aria-label', title);
    root.innerHTML = `<svg class="tss-svg" aria-hidden="true"><defs><clipPath id="${id}"><rect class="clip" x="0" y="-30" width="0" height="${H + 60}"/></clipPath></defs>
<g class="rail"><path class="groove"/><path class="trk"/><g class="ticks"></g></g>
<g clip-path="url(#${id})"><g class="rail"><path class="glow"/><path class="fill"/><path class="hi"/></g></g></svg>
<div class="tss-th"><div class="tss-bub"></div><div class="tss-kn"></div></div>`;
    const inst = {
        row, input, root, host, blkWrap, w: 0, s: 1, v: NaN, hit: null, anim: 0, drag: null, noClick: false,
        min: 0, max: 1, step: 0.01, dec: 2,
        det: [...(detents.get(input) || [])].filter((d) => Number.isFinite(d)),
        rails: [...root.querySelectorAll('.rail')], th: root.querySelector('.tss-th'), bub: root.querySelector('.tss-bub'),
        clip: root.querySelector('.clip'), ticks: root.querySelector('.ticks'), svg: root.querySelector('.tss-svg'),
    };
    root._tss = inst;
    input.classList.add('tss-hid');
    blkWrap?.classList.add('tss-hidw');
    if (blkWrap) host.insertBefore(root, blkWrap.nextSibling); else host.insertBefore(root, input.nextSibling);
    row._tss = inst;
    items.add(inst);
    root.addEventListener('pointerdown', (e) => onDown(inst, e));
    root.addEventListener('pointermove', (e) => onMove(inst, e));
    root.addEventListener('pointerup', (e) => onUp(inst, e, true));
    root.addEventListener('pointercancel', (e) => onUp(inst, e, false));
    root.addEventListener('click', (e) => { if (!inst.noClick && inst.w) { read(inst); commit(inst, ...pick(inst, e.clientX - root.getBoundingClientRect().left)); } });
    root.addEventListener('keydown', (e) => onKey(inst, e));
    ro.observe(root);
    read(inst);
    return inst;
}

function destroy(inst) {
    cancelAnimationFrame(inst.anim); cancelAnimationFrame(inst.raf);
    inst.root.remove();
    inst.input.classList.remove('tss-hid');
    inst.blkWrap?.classList.remove('tss-hidw');
    delete inst.row._tss;
    items.delete(inst);
}

/** Reads ST's slider (range + value) into the instance and redraws when something changed. */
function read(inst) {
    const el = inst.input;
    const min = parseFloat(el.min) || 0, max = el.max === '' ? 100 : parseFloat(el.max);
    const step = parseFloat(el.step) || 0.01, v = parseFloat(el.value);
    if (min !== inst.min || max !== inst.max || step !== inst.step) { inst.min = min; inst.max = max; inst.step = step; inst.dec = decimals(el.step || step); if (inst.w) layout(inst, inst.w); }
    if (v !== inst.v) { inst.v = v; draw(inst); }
}
const frac = (inst) => { const sp = inst.max - inst.min; return sp > 0 && Number.isFinite(inst.v) ? clamp((inst.v - inst.min) / sp, 0, 1) : 0; };
const fx = (inst, f) => PAD + f * (inst.w - 2 * PAD);

/** Width known (or changed): rebuild the rail paths and detent ticks. Not run per frame. */
function layout(inst, w) {
    inst.w = w;
    if (!w) return;
    inst.svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    const d = `M${PAD} ${Y0}Q${w / 2} ${Y0 + BOW} ${w - PAD} ${Y0}`;
    for (const p of inst.root.querySelectorAll('.rail path')) p.setAttribute('d', d);
    const sp = inst.max - inst.min;
    inst.ticks.replaceChildren(...inst.det.map((v) => (v - inst.min) / sp).filter((f) => f > 0.02 && f < 0.98).map((f) => svg('circle', { cx: fx(inst, f), cy: railY(f, 1), r: 1.7 })));
    draw(inst);
}

function draw(inst) {
    if (!inst.w) return;
    const f = frac(inst), x = fx(inst, f);
    inst.th.style.transform = `translate(${x}px,${railY(f, inst.s)}px)`;
    inst.clip.setAttribute('width', x);
    const t = inst.v.toFixed(inst.dec);
    if (inst.bub.textContent !== t) { inst.bub.textContent = t; inst.root.setAttribute('aria-valuenow', t); inst.root.setAttribute('aria-valuemin', inst.min); inst.root.setAttribute('aria-valuemax', inst.max); }
}

/** Damped spring of the rail's bow (scaleY about the chord): ≤ 250 ms, transform only. Reduced motion: jumps. */
function bow(inst, target) {
    cancelAnimationFrame(inst.anim);
    const set = (s) => { inst.s = s; const t = `scaleY(${s.toFixed(3)})`; for (const r of inst.rails) r.style.transform = t; draw(inst); };
    if (RM.matches) { set(target); return; }
    let x = inst.s - target, vel = 0, last = performance.now();
    const t0 = last, W = 28, Z = 0.5;
    const step = (now) => {
        const dt = Math.min(0.034, (now - last) / 1000); last = now;
        vel += (-W * W * x - 2 * Z * W * vel) * dt; x += vel * dt;
        if (now - t0 > 250 || (Math.abs(x) < 0.004 && Math.abs(vel) < 0.05)) { set(target); return; }
        set(target + x);
        inst.anim = requestAnimationFrame(step);
    };
    inst.anim = requestAnimationFrame(step);
}

/** Finger x (px inside the strip) → value, pulled to a detent when close. */
function pick(inst, x) {
    const sp = inst.max - inst.min;
    let v = inst.min + clamp((x - PAD) / (inst.w - 2 * PAD), 0, 1) * sp, hit = null;
    let best = SNAP;
    for (const d of inst.det) { const dist = Math.abs(fx(inst, (d - inst.min) / sp) - x); if (dist < best) { best = dist; v = d; hit = d; } }
    if (hit === null) v = Math.round((v - inst.min) / inst.step) * inst.step + inst.min;
    return [clamp(+v.toFixed(inst.dec + 1), inst.min, inst.max), hit];
}
function commit(inst, v, hit) {
    if (hit !== inst.hit) { inst.hit = hit; if (hit !== null) navigator.vibrate?.(4); }
    if (v === inst.v && String(+inst.input.value) === String(v)) return;
    inst.v = v;
    if (String(+inst.input.value) !== String(v)) api.st.setSlider(inst.input, v);
    draw(inst);
}

function onDown(inst, e) {
    if (!inst.w || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const r = inst.root.getBoundingClientRect(), x = e.clientX - r.left;
    read(inst);
    const tx = fx(inst, frac(inst));
    inst.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, left: r.left, off: Math.abs(x - tx) <= 20 ? tx - x : 0, act: false, ev: null };
    inst.root.classList.add('tss-down');
    if (e.pointerType === 'mouse') inst.root.setPointerCapture(e.pointerId);
}
function onMove(inst, e) {
    const d = inst.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.act) {
        const dx = Math.abs(e.clientX - d.sx), dy = Math.abs(e.clientY - d.sy);
        if (dx < 6 && dy < 6) return;
        if (dy > dx) { if (e.pointerType === 'mouse') onUp(inst, e, false); return; } // vertical = the page scrolls (touch-action: pan-y)
        d.act = true; inst.root.classList.add('tss-act'); bow(inst, PRESS);
    }
    d.ev = e;
    if (!inst.raf) inst.raf = requestAnimationFrame(() => { inst.raf = 0; if (d.ev) commit(inst, ...pick(inst, d.ev.clientX - d.left + d.off)); });
}
function onUp(inst, e, ok) {
    const d = inst.drag;
    if (!d || d.id !== e.pointerId) return;
    inst.drag = null;
    cancelAnimationFrame(inst.raf); inst.raf = 0;
    inst.root.classList.remove('tss-down', 'tss-act');
    if (d.act) {
        if (ok) commit(inst, ...pick(inst, e.clientX - d.left + d.off));
        inst.input.dispatchEvent(new Event('change', { bubbles: true }));
        inst.noClick = true; setTimeout(() => { inst.noClick = false; }, 60);
        inst.hit = null;
        bow(inst, 1);
    }
}
function onKey(inst, e) {
    const k = e.key, big = (inst.max - inst.min) / 10;
    const dv = k === 'ArrowRight' || k === 'ArrowUp' ? inst.step : k === 'ArrowLeft' || k === 'ArrowDown' ? -inst.step : k === 'PageUp' ? big : k === 'PageDown' ? -big : 0;
    if (!dv && k !== 'Home' && k !== 'End') return;
    e.preventDefault(); read(inst);
    commit(inst, clamp(+(k === 'Home' ? inst.min : k === 'End' ? inst.max : inst.v + dv).toFixed(inst.dec + 1), inst.min, inst.max), null);
    inst.input.dispatchEvent(new Event('change', { bubbles: true }));
}

function scan() {
    scanT = 0;
    if (!on) return;
    for (const i of [...items]) if (!i.row.isConnected) destroy(i);
    let det = null;
    for (const row of document.querySelectorAll(ROWS)) {
        if (row._tss || !row.closest(PANELS)) continue;
        const input = row.querySelector('input[type="range"]');
        if (!input) continue;
        build(row, input, det || (det = detentMap()));
    }
}
const later = () => { if (on && !scanT) scanT = setTimeout(scan, 160); }; // after ui/sliders.js has marked new rows (60 ms)
const follow = (e) => { const t = e.target; if (on && t?.matches?.('input[type="range"]')) for (const i of items) if (i.input === t && !i.drag) read(i); };

function start() {
    if (on) return;
    on = true;
    ro = new ResizeObserver((es) => { for (const en of es) { const i = en.target._tss; if (!i) continue; const w = Math.round(en.contentRect.width); if (w !== i.w) layout(i, w); } });
    document.addEventListener('input', follow, true); document.addEventListener('change', follow, true);
    window.jQuery?.(document).on('input.tssl change.tssl', 'input[type="range"]', follow); // ST sets sliders with jQuery .trigger (native listeners never see it)
    document.addEventListener('click', later, true);
    mo = new MutationObserver((muts) => {
        const chat = document.getElementById('chat');
        for (const m of muts) {
            if (chat && chat.contains(m.target)) continue;
            for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('input[type="range"]') || n.querySelector('input[type="range"]'))) { later(); return; }
        }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    // ST sometimes sets values without any event: re-read, but only sliders that are on screen (width 0 = panel closed).
    timer = setInterval(() => { if (!document.hidden) for (const i of items) if (i.w && !i.drag) read(i); }, 1000);
    scan();
}
function stop() {
    if (!on) return;
    on = false;
    clearTimeout(scanT); scanT = 0; clearInterval(timer);
    document.removeEventListener('input', follow, true); document.removeEventListener('change', follow, true);
    document.removeEventListener('click', later, true);
    window.jQuery?.(document).off('.tssl');
    mo?.disconnect(); ro?.disconnect(); mo = ro = null;
    for (const i of [...items]) destroy(i);
}

export function init(a) {
    if (!a.active) return;
    api = a;
    const sync = () => (api.skin?.get() === 'studio' ? start() : stop());
    sync();
    document.addEventListener('ts:skin-changed', sync);
}
