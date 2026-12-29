// Loading screen (owner, 2026-11-29): keeps user/files/ts-boot.css in step with the current look.
// ST's user.css (one-time setup: boot/setup-loading-screen.sh) imports that file, so the very first
// screen of SillyTavern already looks like TavernShell. The fade into the app is done by index.js (#ts-boot).
import { bootCss, BOOT_OFF, BOOT_VER } from '../core/boot-css.js';

const FILE = 'ts-boot.css';
let api = null;
let timer = 0;

// These three moods have their own loader animation and heading font; the others use the ring of light and Sora.
const OWN_FONT = { candle: 'fraunces-latin-600-normal.woff2', neon: 'outfit-latin-700-normal.woff2', cine: 'inter-tight-latin-700-normal.woff2' };

/** Current look, read from the live theme variables. */
export function currentLook(settings, base = '') {
    const v = (k) => getComputedStyle(document.documentElement).getPropertyValue(`--ts-${k}`).trim();
    const own = OWN_FONT[settings.oneMood];
    // 'studio' / 'halo' are the loader styles' names from the looks One merged; saved bootLook strings use them.
    return {
        font: `${base}skins/one/fonts/${own || 'sora-latin-600-normal.woff2'}`,
        skin: own ? 'studio' : 'halo', mood: own ? settings.oneMood : 'velvet',
        bg: v('bg'), ink: v('topbar-text'), ac: v('accent'), ac2: v('accent-to') || v('accent'),
    };
}

async function sync() {
    const s = api.settings;
    const look = s.enabled ? JSON.stringify(currentLook(s, api.st.BASE)) : 'off';
    if (look === s.bootLook && s.bootVer === BOOT_VER) return;
    try {
        await api.st.saveUserFile(FILE, look === 'off' ? BOOT_OFF : bootCss(JSON.parse(look)));
        s.bootLook = look;
        s.bootVer = BOOT_VER;
        api.save();
    } catch (err) {
        console.warn('[TavernShell] loading screen not saved', err);
    }
}
const later = () => { clearTimeout(timer); timer = setTimeout(sync, 1200); };

export function init(a) {
    api = a;
    // Classic mode (setting off): put SillyTavern's own loading screen back, nothing else.
    if (!a.settings.enabled) { sync(); return; }
    if (!a.active) return; // ?classic in the address: temporary, leave the file alone
    later();
    document.addEventListener('ts:theme-applied', later);
}
