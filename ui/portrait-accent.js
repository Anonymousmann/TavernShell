// Accent colour from the current character's picture (setting portraitAccent, default on).
// Sets --ts-accent (and --ts-accent-to when the theme has a different one) on document.body.style, so it overrides the
// theme's values on <html>. Removed on the home screen, in group chats, and when the setting is off. No other token is touched.
// The picture is ST's own thumbnail (adapter getCharacter().thumbUrl), shrunk to 24x24 in an OffscreenCanvas.
const KEY = 'ts-portrait-accent-v1';
const VARS = ['--ts-accent', '--ts-accent-to'];

function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
}
function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r + m, g + m, b + m].map((v) => Math.round(v * 255));
}
const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function parseHex(s) {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})/i.exec((s || '').trim());
    if (!m) return null;
    let h = m[1]; if (h.length === 3) h = [...h].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** Pixels (RGBA, 24x24) → readable accent hex + hue, or null for a grey picture. */
export function pickAccent(data, bg) {
    const bins = new Float64Array(24);
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 200) continue;
        const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
        if (s < 0.25 || l < 0.15 || l > 0.9) continue;
        bins[Math.floor(h / 15) % 24] += s * s * (1 - Math.abs(l - 0.55));
    }
    let best = 0, total = 0;
    for (let i = 0; i < 24; i++) { total += bins[i]; if (bins[i] > bins[best]) best = i; }
    if (total < 3) return null; // grey / dark picture: keep the theme's accent
    // Hue = weighted mean around the best bin (so the colour is not stuck to a bin edge).
    let sx = 0, sy = 0;
    for (let k = -1; k <= 1; k++) {
        const i = (best + k + 24) % 24, a = ((i + 0.5) * 15) * Math.PI / 180;
        sx += bins[i] * Math.cos(a); sy += bins[i] * Math.sin(a);
    }
    const h = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
    const s = 0.65;
    let l = 0.62, rgb = hslToRgb(h, s, l);
    const light = lum(bg) > 0.5;
    for (let n = 0; n < 30 && contrast(rgb, bg) < 3.2; n++) { l += light ? -0.02 : 0.02; rgb = hslToRgb(h, s, Math.min(0.9, Math.max(0.1, l))); }
    return { h, hex: hex(rgb), rgb };
}

export function init(api) {
    if (!api.active) return;
    const { st, settings } = api;
    const mem = new Map();
    let disk = {};
    try { disk = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { disk = {}; }
    let token = 0, applied = null;

    const clear = () => { for (const v of VARS) document.body.style.removeProperty(v); applied = null; };

    function bgRgb() {
        const cs = getComputedStyle(document.body);
        return parseHex(cs.getPropertyValue('--ts-chat-bg')) || parseHex(cs.getPropertyValue('--ts-bg')) || [15, 17, 21];
    }

    async function compute(url) {
        const res = await fetch(url);
        if (!res.ok) throw new Error('thumb');
        const bmp = await createImageBitmap(await res.blob());
        const cv = new OffscreenCanvas(24, 24);
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(bmp, 0, 0, 24, 24);
        bmp.close?.();
        return cx.getImageData(0, 0, 24, 24).data;
    }

    // Cache holds the picked hue only, so a theme change re-clamps the lightness against the new background.
    async function hueFor(ch) {
        const k = ch.avatarFile;
        if (mem.has(k)) return mem.get(k);
        if (k in disk) { mem.set(k, disk[k]); return disk[k]; }
        let r = null;
        try { r = pickAccent(await compute(ch.thumbUrl), [0, 0, 0]); } catch { return undefined; }
        const v = r ? Math.round(r.h) : -1;
        mem.set(k, v); disk[k] = v;
        const keys = Object.keys(disk); if (keys.length > 150) delete disk[keys[0]];
        try { localStorage.setItem(KEY, JSON.stringify(disk)); } catch { /* full */ }
        return v;
    }

    async function refresh() {
        const t = ++token;
        if (!settings.portraitAccent || !st.inChat()) { clear(); return; }
        const ch = st.getCharacter(); // null in group chats
        if (!ch || !ch.thumbUrl) { clear(); return; }
        const h = await hueFor(ch);
        if (t !== token) return;
        if (h === undefined || h < 0) { clear(); return; }
        const bg = bgRgb();
        let l = 0.62, rgb = hslToRgb(h, 0.65, l);
        const light = lum(bg) > 0.5;
        for (let n = 0; n < 30 && contrast(rgb, bg) < 3.2; n++) { l += light ? -0.02 : 0.02; rgb = hslToRgb(h, 0.65, Math.min(0.9, Math.max(0.1, l))); }
        const cs = getComputedStyle(document.documentElement);
        const a = cs.getPropertyValue('--ts-accent').trim(), to = cs.getPropertyValue('--ts-accent-to').trim();
        document.body.style.setProperty('--ts-accent', hex(rgb));
        if (to && to.toLowerCase() !== a.toLowerCase()) document.body.style.setProperty('--ts-accent-to', hex(hslToRgb((h + 40) % 360, 0.7, Math.min(0.9, l + 0.04))));
        else document.body.style.setProperty('--ts-accent-to', hex(rgb));
        applied = hex(rgb);
    }

    const on = (k, fn) => { try { st.on(k, fn); } catch { /* event missing */ } };
    on('CHAT_CHANGED', () => refresh());
    on('CHARACTER_EDITED', () => { const f = st.getCharacter()?.avatarFile; if (f) { mem.delete(f); delete disk[f]; } refresh(); });
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'portraitAccent') refresh(); });
    document.addEventListener('ts:theme-applied', () => { if (applied || settings.portraitAccent) refresh(); });
    refresh();
}
