// The look (owner, 2026-12-29): there is one, "One" (skins/one), with moods. Studio, Halo and Original were merged into it.
// A saved choice of an old look opens in One with the matching mood (migrate below); all other settings stay.
// Mood 'theme' = the owner's own chosen TavernShell theme colours (themes/theme-engine.js) in the One look.
import { TOKENS } from '../core/tokens.js';
import { MOODS as ONE } from '../skins/one/moods.js';

const ONE_CSS = ['skins/one/base.css', 'skins/one/chat.css', 'skins/one/parts.css', 'skins/one/pages-ai.css', 'skins/one/pages-user.css', 'skins/one/characters.css', 'skins/one/explore.css', 'skins/one/pages-world.css', 'skins/one/surfaces.css', 'skins/one/wide.css'];
/** The look's own stylesheets, so index.js can fetch them at once while SillyTavern is still starting. */
export const cssFor = () => ONE_CSS;
const moodOk = (m) => m === 'theme' || Object.hasOwn(ONE, m);

let api = null;
let cssLoaded = false;

/** Old saved looks → One. Runs once: afterwards settings.skin is 'one'. studioMood / haloMood stay as they were. */
function migrate(s) {
    if (s.skin === 'studio') s.oneMood = moodOk(s.studioMood) ? s.studioMood : 'candle';
    else if (s.skin === 'halo') s.oneMood = moodOk(s.haloMood) ? s.haloMood : 'velvet';
    else if (s.skin === 'original') s.oneMood = 'theme';
    const changed = s.skin !== 'one';
    s.skin = 'one';
    if (!moodOk(s.oneMood)) s.oneMood = 'velvet';
    return changed;
}

/** What the mood pickers show: the built-in moods, then the owner's chosen theme. */
function moods() {
    const t = api.themes.listThemes().find((x) => x.name === api.themes.activeThemeName());
    const tokens = { accent: TOKENS.accent[1], ...t?.tokens };
    return { ...ONE, theme: { label: 'My theme', tokens } };
}

function apply() {
    const s = api.settings;
    const body = document.body;
    body.classList.add('ts-skin-one');
    if (!cssLoaded) { ONE_CSS.forEach((f) => api.st.loadCss(f)); cssLoaded = true; }
    body.dataset.tsMood = s.oneMood;
    if (s.oneMood === 'theme') api.themes.applyByName(api.themes.activeThemeName());
    else api.themes.applyTheme(ONE[s.oneMood]);
    document.dispatchEvent(new CustomEvent('ts:skin-changed', { detail: { skin: s.skin, mood: s.oneMood } }));
}

function setMood(mood) {
    if (!moodOk(mood)) return;
    api.settings.oneMood = mood;
    api.save();
    apply();
}

/** Called by index.js right after the theme engine starts, so there is never a flash of other colours. */
export function applySkinEarly(a) {
    if (!a.active) return;
    api = a;
    if (migrate(a.settings)) a.save();
    apply();
}

export function init(a) {
    if (!a.active) return; // Classic mode: nothing
    api = a;
    if (migrate(a.settings)) a.save();
    a.skin = {
        moods,
        get: () => api.settings.skin,
        mood: () => api.settings.oneMood,
        setMood,
        /** Paints the current mood again (after something else changed the colours). */
        refresh: apply,
    };
}
