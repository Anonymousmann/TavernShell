// Studio ring dial (owner approved 2026-11-29): nested rings at the top of the AI response panel.
// The rings MOVE ST's own sliders (and follow them), so presets, saving and every AI service keep working.
// Only built while the Studio skin is on. Styles: skins/studio/studio.css (section "Ring dial").
import { PRESETS, ORDER, currentPreset, applyPreset as applyRest } from '../core/sampler-presets.js';
const NS = 'http://www.w3.org/2000/svg';
const C = 150, SW = 270, A0 = -135, R = [132, 108, 84, 60];
const DEFS = [
    { key: 'temp', n: 'Temperature', h: 'Higher = wilder replies' },
    { key: 'top_p', n: 'Top P', h: 'Lower = safer word choices' },
    { key: 'min_p', n: 'Min P', h: 'Cuts unlikely words' },
    { key: 'rep', n: 'Repetition', h: 'Higher = fewer repeats' },
];

let api = null;
let root = null;       // the <section>
let rings = [];        // { key, n, h, el (ST slider), min, max, step, v, i (colour slot) }
let sel = 0, drag = false, raf = 0, last = null;
let shown = false, dirty = false, io = null, rect = null; // shown = dial on screen (IntersectionObserver); rect = dial box, read once per drag
let els = null;        // cached nodes, filled by layout(): no querySelectorAll per frame
const lv = [];

const pt = (a, r) => { const t = a * Math.PI / 180; return [C + r * Math.sin(t), C - r * Math.cos(t)]; };
const arcD = (r) => { const [a, b] = pt(A0, r), [c, d] = pt(A0 + SW, r); return `M${a} ${b}A${r} ${r} 0 1 1 ${c} ${d}`; };
const subD = (r, p) => { const e = A0 + SW * Math.max(p, 0.2) / 100, [a, b] = pt(A0, r), [c, d] = pt(e, r); return `M${a} ${b}A${r} ${r} 0 ${e - A0 > 180 ? 1 : 0} 1 ${c} ${d}`; };
const frac = (g) => (g.max > g.min ? (g.v - g.min) / (g.max - g.min) : 0);
const dec = (g) => (g.step < 0.01 ? 3 : 2);
const fmt = (g) => g.v.toFixed(dec(g));
const $ = (sel) => root.querySelector(sel);
const setDrag = (on) => { drag = on; root.classList.toggle('tss-drag', on); };

function build() {
    root = document.createElement('section');
    root.className = 'tss-rings';
    root.setAttribute('aria-label', 'Sampling rings');
    root.innerHTML = `
<div class="tss-rings-head"><h3>Sampling</h3><p>Drag a ring, or tap a box and use − +</p></div>
<div class="tss-dialbox"><svg class="tss-dial" viewBox="0 0 300 300" aria-hidden="true"></svg>
<div class="tss-center"><div class="tss-cn"></div><div class="tss-cv"></div><div class="tss-ch"></div></div></div>
<div class="tss-boxes" role="listbox" aria-label="Sampling values"></div>
<div class="tss-pre">${ORDER.map((k) => `<button type="button" data-p="${k}">${PRESETS[k].name}${k === 'balanced' ? '<small>Recommended</small>' : ''}</button>`).join('')}</div>`;
    const dial = $('.tss-dial');
    dial.addEventListener('pointerdown', onDown);
    dial.addEventListener('pointermove', (e) => { if (drag) move(e); });
    const end = () => { if (!drag) return; setDrag(false); live(sel); };
    dial.addEventListener('pointerup', end);
    dial.addEventListener('pointercancel', end);
    const boxes = $('.tss-boxes');
    let hold = 0, rep = 0;
    boxes.addEventListener('pointerdown', (e) => {
        const box = e.target.closest('.tss-box'); if (!box) return;
        const i = +box.dataset.i; select(i);
        const b = e.target.closest('button'); if (!b) return;
        const step = () => setV(i, rings[i].v + (+b.dataset.d) * rings[i].step);
        step();
        hold = setTimeout(() => { rep = setInterval(step, 70); }, 400);
    });
    const stop = () => { clearTimeout(hold); clearInterval(rep); };
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) boxes.addEventListener(t, stop);
    $('.tss-pre').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) applyPreset(b.dataset.p); });
}

/** Finds ST's sliders for the current AI service and (re)draws the rings for the ones that exist. */
function refresh() {
    if (!root) return;
    const found = DEFS.map((d) => ({ ...d, el: api.st.samplerInput(d.key) })).filter((d) => d.el);
    const same = found.length === rings.length && found.every((d, i) => d.el === rings[i].el);
    if (!same) {
        rings = found.map((d, i) => ({ ...d, i, min: +d.el.min, max: +d.el.max, step: +d.el.step || 0.01, v: +d.el.value }));
        sel = Math.min(sel, Math.max(0, rings.length - 1));
        layout();
    }
    for (const g of rings) { g.min = +g.el.min; g.max = +g.el.max; g.v = +g.el.value; }
    root.hidden = !rings.length;
    rings.forEach((_, i) => draw(i));
    if (rings.length) select(sel);
    markPreset();
}

function layout() {
    const dial = $('.tss-dial');
    dial.innerHTML = '<defs>' + rings.map((g, i) => `<mask id="tss-m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="300">
<path class="mk" pathLength="100" d="${arcD(R[i])}" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/></mask>`).join('') + '</defs>'
        + rings.map((g, i) => `<g data-i="${i}" style="--k:var(--tss-r${i + 1})"><path class="trk" d="${arcD(R[i])}"/>
<path class="halo" pathLength="100" d="${arcD(R[i])}"/><path class="arc" pathLength="100" d="${arcD(R[i])}"/>
<g mask="url(#tss-m${i})" style="--dl:${-i * 1.1}s"><path class="pl a" pathLength="100"/><path class="pl b" pathLength="100"/></g>
<circle class="knob" r="8"/></g>`).join('');
    $('.tss-boxes').innerHTML = rings.map((g, i) => `<div class="tss-box" role="option" data-i="${i}" style="--k:var(--tss-r${i + 1})" aria-selected="false">
<div class="t"><span class="dot"></span>${g.n}</div>
<div class="row"><span class="val"></span><span class="st"><button type="button" data-d="-1" aria-label="Lower ${g.n}">−</button><button type="button" data-d="1" aria-label="Raise ${g.n}">+</button></span></div></div>`).join('');
    const gs = [...dial.querySelectorAll(':scope > g')];
    els = {
        g: gs, arc: gs.map((x) => x.querySelector('.arc')), halo: gs.map((x) => x.querySelector('.halo')),
        pl: gs.map((x) => [...x.querySelectorAll('.pl')]), knob: gs.map((x) => x.querySelector('.knob')),
        mk: [...dial.querySelectorAll('.mk')], val: [...root.querySelectorAll('.tss-box .val')], box: [...root.querySelectorAll('.tss-box')],
        cv: $('.tss-cv'), cn: $('.tss-cn'), ch: $('.tss-ch'), dial,
    };
}

function draw(i) {
    const g = rings[i], p = frac(g) * 100;
    if (!els || !els.g[i]) return;
    const dash = `${Math.max(p, 0.01)} 100`;
    els.arc[i].setAttribute('stroke-dasharray', dash);
    els.halo[i].setAttribute('stroke-dasharray', dash);
    els.mk[i].setAttribute('stroke-dasharray', dash);
    const sd = subD(R[i], p);
    els.pl[i][0].setAttribute('d', sd); els.pl[i][1].setAttribute('d', sd);
    const [x, y] = pt(A0 + SW * p / 100, R[i]);
    els.knob[i].setAttribute('cx', x); els.knob[i].setAttribute('cy', y);
    const t = fmt(g);
    if (els.val[i].textContent !== t) els.val[i].textContent = t;
    if (i === sel && els.cv.textContent !== t) els.cv.textContent = t;
}
function select(i) {
    if (!rings[i]) return;
    sel = i;
    els.g.forEach((g, j) => g.classList.toggle('dim', j !== i));
    els.box.forEach((b, j) => b.setAttribute('aria-selected', String(j === i)));
    els.cn.textContent = rings[i].n;
    els.ch.textContent = rings[i].h;
    els.cv.textContent = fmt(rings[i]); els.cv.style.color = `var(--tss-r${i + 1})`;
}
function live(i) {
    const g = els?.g[i]; if (!g) return;
    g.classList.add('live');
    clearTimeout(lv[i]);
    lv[i] = setTimeout(() => { if (!(drag && sel === i)) g.classList.remove('live'); }, 900);
}
function setV(i, v, push = true) {
    const g = rings[i];
    v = Math.round((v - g.min) / g.step) * g.step + g.min;
    g.v = Math.min(g.max, Math.max(g.min, +v.toFixed(4)));
    draw(i); live(i);
    if (push && String(+g.el.value) !== String(g.v)) api.st.setSlider(g.el, g.v);
    markPreset();
}
let markT = 0;
function markPreset() {
    // Same rule as the Reply style buttons (every shown slider must match); checked once the values settle.
    clearTimeout(markT);
    markT = setTimeout(() => {
        if (!shown) return;
        const cur = rings.length ? currentPreset(api.st) : '';
        for (const b of root.querySelectorAll('.tss-pre button')) b.setAttribute('aria-pressed', String(b.dataset.p === cur));
    }, 120);
}
function applyPreset(name) {
    const p = PRESETS[name]?.v; if (!p) return;
    applyRest(api.st, name, rings.map((g) => g.key)); // sliders without a ring (Top K, penalties…) move at once
    const from = rings.map((g) => g.v), to = rings.map((g) => Math.min(g.max, Math.max(g.min, p[g.key] ?? g.v)));
    const D = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 320, t0 = performance.now();
    const tick = (t) => {
        const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
        rings.forEach((g, i) => { g.v = from[i] + (to[i] - from[i]) * e; draw(i); });
        if (k < 1) requestAnimationFrame(tick);
        else rings.forEach((g, i) => setV(i, to[i])); // ST's sliders get the final values once
    };
    requestAnimationFrame(tick);
}

function local(e) {
    const r = rect || (rect = els.dial.getBoundingClientRect()); // one layout read per drag, not per move
    return [(e.clientX - r.left) * 300 / r.width - C, (e.clientY - r.top) * 300 / r.height - C];
}
function onDown(e) {
    if (!rings.length) return;
    rect = null; // re-measured (once) for this drag
    const [x, y] = local(e), d = Math.hypot(x, y);
    let best = -1, bd = 1e9;
    rings.forEach((_, i) => { const dd = Math.abs(d - R[i]); if (dd < bd) { bd = dd; best = i; } });
    if (bd <= 14) select(best);
    setDrag(true);
    els.dial.setPointerCapture(e.pointerId);
    live(sel);
    move(e);
}
function move(e) {
    last = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
        raf = 0;
        if (!drag || !last) return;
        const [x, y] = local(last), g = rings[sel];
        let a = Math.atan2(x, -y) * 180 / Math.PI;
        if (a < A0 || a > A0 + SW) a = frac(g) > 0.5 ? A0 + SW : A0;
        setV(sel, g.min + (a - A0) / SW * (g.max - g.min));
    });
}

function mount() {
    if (io && root) io.observe(root);
    const inner = api.st.aiPanelInner();
    if (!inner) return;
    if (!root) build();
    if (!root.isConnected) inner.prepend(root);
    watch();
    refresh();
}
function unmount() { root?.remove(); io?.disconnect(); shown = false; root?.classList.add('tss-off'); }
/** Tracks whether the dial is on screen: the idle pulse pauses and ST slider events are ignored while it is not. */
function watch() {
    if (io || !('IntersectionObserver' in window)) { shown = true; return; }
    io = new IntersectionObserver((en) => {
        shown = en[en.length - 1].isIntersecting;
        root.classList.toggle('tss-off', !shown);
        if (shown && dirty) { dirty = false; refresh(); }
    });
    io.observe(root);
}
const sync = () => (api.skin?.get() === 'studio' ? mount() : unmount());

export function init(a) {
    if (!a.active) return;
    api = a;
    sync();
    document.addEventListener('ts:skin-changed', sync);
    a.st.onAiSettingsChange(() => { if (!root?.isConnected || drag) return; if (shown) refresh(); else dirty = true; });
    // Values may have changed while the panel was closed (presets, another device): re-read when it opens.
    a.st.onAiPanelOpen(() => { if (root?.isConnected) { dirty = false; refresh(); } });
}
