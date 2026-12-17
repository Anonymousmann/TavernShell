// Loading screen (owner, 2026-11-29): keeps user/files/ts-boot.css in step with the current look.
// ST's user.css (one-time setup: boot/setup-loading-screen.sh) imports that file, so the very first
// screen of SillyTavern already looks like TavernShell. The fade into the app is done by index.js (#ts-boot).
import { bootCss, BOOT_OFF, BOOT_VER } from '../core/boot-css.js';

const FILE = 'ts-boot.css';
let api = null;
let timer = 0;

/** Current look, read from the live theme variables. */
const FONTS = { candle: 'fraunces-latin-600-normal.woff2', neon: 'outfit-latin-700-normal.woff2', cine: 'inter-tight-latin-700-normal.woff2' };

export function currentLook(settings, base = '') {
    const v = (k) => getComputedStyle(document.documentElement).getPropertyValue(`--ts-${k}`).trim();
    const studio = settings.skin === 'studio';
    const halo = settings.skin === 'halo';
    return {
        font: halo ? `${base}skins/halo/fonts/sora-latin-600-normal.woff2`
            : studio && FONTS[settings.studioMood] ? `${base}skins/studio/fonts/${FONTS[settings.studioMood]}` : '',
        skin: studio || halo ? settings.skin : 'original',
        mood: halo ? settings.haloMood : settings.studioMood,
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
