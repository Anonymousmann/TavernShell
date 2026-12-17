// Skin switch (owner, 2026-11-29): "Original" = the TavernShell look with its theme list,
// "Studio" = the new design with its own moods. Same features underneath; only the look changes.
// Studio's stylesheet is loaded only when Studio is chosen, so Original pays nothing for it.
// Every Studio rule is scoped to body.ts-on.ts-skin-studio, so switching back needs no reload.
import { MOODS } from '../skins/studio/moods.js';
import { MOODS as HALO } from '../skins/halo/moods.js';

// Halo (owner, 2026-12-03): third skin. Its CSS files load only when Halo is chosen.
const HALO_CSS = ['skins/halo/base.css', 'skins/halo/chat.css', 'skins/halo/characters.css', 'skins/halo/panels.css'];
const SKINS = ['original', 'studio', 'halo'];

let api = null;
let cssLoaded = false;
let haloLoaded = false;

function clean(settings) {
    if (!SKINS.includes(settings.skin)) settings.skin = 'original';
    if (!MOODS[settings.studioMood]) settings.studioMood = 'candle';
    if (!HALO[settings.haloMood]) settings.haloMood = 'velvet';
}

const moodOf = (s) => (s.skin === 'halo' ? s.haloMood : s.studioMood);

function apply() {
    const s = api.settings;
    const studio = s.skin === 'studio';
    const halo = s.skin === 'halo';
    const body = document.body;
    body.classList.toggle('ts-skin-studio', studio);
    body.classList.toggle('ts-skin-halo', halo);
    if (studio) {
        if (!cssLoaded) { api.st.loadCss('skins/studio/studio.css'); cssLoaded = true; }
        body.dataset.tsMood = s.studioMood;
        api.themes.applyTheme(MOODS[s.studioMood]);
    } else if (halo) {
        if (!haloLoaded) { HALO_CSS.forEach((f) => api.st.loadCss(f)); haloLoaded = true; }
        body.dataset.tsMood = s.haloMood;
        api.themes.applyTheme(HALO[s.haloMood]);
    } else {
        delete body.dataset.tsMood;
        api.themes.applyByName(api.themes.activeThemeName()); // back to the chosen Original theme
    }
    document.dispatchEvent(new CustomEvent('ts:skin-changed', { detail: { skin: s.skin, mood: moodOf(s) } }));
}

function setSkin(skin) {
    if (skin === api.settings.skin) return;
    api.settings.skin = SKINS.includes(skin) ? skin : 'original';
    api.save();
    apply();
}

function setMood(mood) {
    // Moods belong to the current skin (Studio or Halo).
    const halo = api.settings.skin === 'halo';
    if (halo ? !HALO[mood] : !MOODS[mood]) return;
    if (halo) api.settings.haloMood = mood;
    else { api.settings.studioMood = mood; api.settings.skin = 'studio'; }
    api.save();
    apply();
}

/** Look switcher (ui/look-switcher.js): load Studio's and Halo's stylesheets ahead so a live preview switches at once. */
function preload() {
    if (!cssLoaded) { api.st.loadCss('skins/studio/studio.css'); cssLoaded = true; }
    if (!haloLoaded) { HALO_CSS.forEach((f) => api.st.loadCss(f)); haloLoaded = true; }
}
/** ...and drop the ones the chosen skin does not use (Original pays nothing for them). */
function trim() {
    const s = api.settings.skin;
    if (s !== 'studio' && cssLoaded) { document.querySelectorAll('link[data-ts^="skins/studio/"]').forEach((l) => l.remove()); cssLoaded = false; }
    if (s !== 'halo' && haloLoaded) { document.querySelectorAll('link[data-ts^="skins/halo/"]').forEach((l) => l.remove()); haloLoaded = false; }
}

/** Called by index.js right after the theme engine starts, so Studio users never see an Original-coloured flash. */
export function applySkinEarly(a) {
    if (!a.active) return;
    api = a;
    clean(a.settings);
    if (a.settings.skin !== 'original') apply(); // Studio or Halo (v0.3.0: Halo was missed here, so it vanished on reload)
}

export function init(a) {
    if (!a.active) return; // Classic mode: nothing
    api = a;
    clean(a.settings);
    a.skin = {
        moods: MOODS,
        moodsFor: (skin) => (skin === 'halo' ? HALO : skin === 'studio' ? MOODS : {}),
        get: () => api.settings.skin,
        mood: () => moodOf(api.settings),
        set: setSkin,
        setMood,
        preload,
        trim,
    };
}
