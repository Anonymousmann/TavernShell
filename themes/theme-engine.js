import { setState } from '../core/state.js';
import { TOKENS, SHAPES, GRADIENT_ENDS, checkValue } from '../core/tokens.js';
import { PRESETS } from './presets.js';

let state = null; // the TavernShell settings object
let save = () => {};

/** `lookFollows`: the chosen look sets its own colours right after this, so don't paint the Original theme first. */
export function initThemes(settings, saveFn, lookFollows = false) {
    state = settings;
    save = saveFn;
    state.customThemes ??= [];
    state.hiddenThemes ??= [];
    state.activeTheme ??= 'Midnight';
    if (!lookFollows) applyByName(state.activeTheme);
}

export const listThemes = () => [
    ...PRESETS.filter((t) => !state.hiddenThemes.includes(t.name)).map((t) => ({ ...t, preset: true })),
    ...state.customThemes.map((t) => ({ ...t, preset: false })),
];

/** Names of built-in themes the owner removed (hidden, can be restored). */
export const removedThemes = () => state.hiddenThemes.filter((n) => PRESETS.some((p) => p.name === n));

/**
 * Removes a theme from the list: built-ins are hidden, imported themes are deleted.
 * The last visible theme can't be removed. Returns false if nothing was removed.
 */
export function removeTheme(name) {
    const visible = listThemes();
    const t = visible.find((x) => x.name === name);
    if (!t || visible.length <= 1) return false;
    if (t.preset) state.hiddenThemes = [...new Set([...state.hiddenThemes, name])];
    else state.customThemes = state.customThemes.filter((x) => x.name !== name);
    if (state.activeTheme === name) applyByName(listThemes()[0].name);
    save();
    return true;
}

/** Brings back every hidden built-in theme. */
export function restoreThemes() {
    state.hiddenThemes = [];
    save();
}

function findTheme(name) {
    return listThemes().find((t) => t.name === name);
}

/**
 * Checks a theme object. Returns { theme, warnings, error }.
 * Bad tokens are dropped with a warning; the theme still loads.
 */
export function validateTheme(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
        // Accept JSON wrapped in ``` fences, as AIs often reply that way.
        const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
        try { obj = JSON.parse(text); } catch { return { error: 'This is not valid JSON. Copy only the { ... } part.' }; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'The theme must be one JSON object.' };
    if (!obj.tokens || typeof obj.tokens !== 'object') return { error: 'The theme needs a "tokens" object.' };
    const name = String(obj.name || 'Imported theme').slice(0, 60).replace(/[<>]/g, '');
    const warnings = [];
    const tokens = {};
    for (const [k, v] of Object.entries(obj.tokens)) {
        const why = checkValue(k, v);
        if (why) warnings.push(`${k}: ${why}`);
        else tokens[k] = v.trim();
    }
    if (tokens['avatar-shape'] === 'custom' && !tokens['avatar-path']) {
        warnings.push('avatar-shape is "custom" but avatar-path is missing, using circle');
        tokens['avatar-shape'] = 'circle';
    }
    return {
        theme: {
            name, author: String(obj.author || '').slice(0, 60).replace(/[<>]/g, ''),
            version: 1, mode: obj.mode === 'light' ? 'light' : 'dark', tokens,
        },
        warnings,
    };
}

function maskUrl(path) {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><path d='${path}'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Until the page is shown (index.js calls themesLive) nobody sees a colour change, so no forced repaint is needed.
let live = false;
export const themesLive = () => { live = true; };
let switchGen = 0;
// Avatar shape: the theme's own shape unless the person picked one in Appearance (settings.avatarShape, v0.3.8).
const PICKED_SHAPES = ['circle', 'squircle', 'rounded', 'leaf'];
let lastAvatar = { shape: 'circle', path: '' };
/** Re-sets only the avatar mask (theme shape, or the person's pick). */
export function reapplyAvatarShape() {
    let path = SHAPES[lastAvatar.shape] || SHAPES.circle;
    if (lastAvatar.shape === 'custom') path = lastAvatar.path || SHAPES.circle;
    const pick = state?.avatarShape;
    if (PICKED_SHAPES.includes(pick)) path = SHAPES[pick];
    document.documentElement.style.setProperty('--ts-avatar-mask', maskUrl(path));
    document.documentElement.dataset.tsAvatar = PICKED_SHAPES.includes(pick) ? pick : lastAvatar.shape; // One: tall pictures follow the leaf too
}
/** Writes all --ts-* variables onto <html>. */
export function applyTheme(theme) {
    const root = document.documentElement;
    const merged = {};
    for (const [k, [, def]] of Object.entries(TOKENS)) merged[k] = def;
    Object.assign(merged, theme?.tokens || {});
    // Gradient end stops: when a theme doesn't set one it equals that theme's own base colour (flat, as before).
    for (const [to, base] of Object.entries(GRADIENT_ENDS)) merged[to] = theme?.tokens?.[to] || merged[base];
    // Colours change at once: transitions are off for this frame (class removed after two animation frames).
    const body = document.body;
    if (body && live) setState('theme-switching', true);
    for (const [k, v] of Object.entries(merged)) {
        if (TOKENS[k][0] === 'shape' || TOKENS[k][0] === 'path') continue;
        root.style.setProperty(`--ts-${k}`, v);
    }
    lastAvatar = { shape: merged['avatar-shape'], path: merged['avatar-path'] };
    reapplyAvatarShape();
    // Chat background is only painted for themes that ask for a gradient (flat themes keep ST's own backdrop).
    if (document.body) {
        const grad = merged['chat-bg-to'] !== merged['chat-bg'];
        if (grad) document.body.dataset.tsGradChat = ''; else delete document.body.dataset.tsGradChat;
    }
    root.dataset.tsMode = theme?.mode === 'light' ? 'light' : 'dark';
    // Speed (v0.3.8): the 4-layer drop-shadow avatar outline costs paint on every message; skip it when the outline is see-through.
    const ab = String(merged['avatar-border'] || '').trim().toLowerCase();
    const noOutline = !ab || /^#([0-9a-f]{3}0|[0-9a-f]{6}00)$/.test(ab) || /^rgba\(.*,\s*0(\.0+)?\s*\)$/.test(ab);
    root.toggleAttribute('data-ts-no-outline', noOutline);
    if (body && live) {
        void body.offsetWidth; // force reflow so the new colours land with transitions off
        const gen = ++switchGen;
        requestAnimationFrame(() => requestAnimationFrame(() => { if (gen === switchGen) setState('theme-switching', false); }));
    }
    document.dispatchEvent(new CustomEvent('ts:theme-applied', { detail: theme }));
}

export function applyByName(name) {
    const t = findTheme(name) || listThemes()[0] || PRESETS[0];
    const same = state.activeTheme === t.name;
    state.activeTheme = t.name;
    applyTheme(t);
    if (!same || live) save(); // not on every start: ST would write its whole settings file each time
    return t;
}

/** Imports (and applies) a theme from JSON text. Returns the validate result. */
export function importTheme(text) {
    const res = validateTheme(text);
    if (res.error) return res;
    let name = res.theme.name;
    if (PRESETS.some((p) => p.name === name)) name = res.theme.name = `${name} (custom)`;
    state.customThemes = state.customThemes.filter((t) => t.name !== name);
    state.customThemes.push(res.theme);
    applyByName(name);
    return res;
}

export function deleteTheme(name) {
    removeTheme(name);
}

export function exportTheme(name) {
    const t = findTheme(name);
    if (!t) return null;
    const { preset, ...clean } = t;
    return JSON.stringify(clean, null, 2);
}

export const activeThemeName = () => state.activeTheme;
