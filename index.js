import * as st from './core/adapter.js';
import { initThemes } from './themes/theme-engine.js';
import * as themes from './themes/theme-engine.js';
import { applySkinEarly } from './ui/skin.js';
import { bootCss } from './core/boot-css.js';

export const DEFAULTS = {
    enabled: true,
    oocFormat: '(OOC: {{text}})',
    keepOocNote: false,
    hideOocFromAi: false,
    portraitBg: false,
    speechColors: true,    // ui/speakers.js: quoted speech in each speaker's own colour (tokens speech-1..8)
    portraitAccent: true,
    weather: 'off',
    msgStyle: 'bubbles',   // ui/novel.js: 'bubbles' | 'novel' (book-page reading mode)
    smoothScreens: false,  // ui/transitions.js: View Transitions on chat open/back and card -> page (off until the owner has tried it)        // ui/weather.js: off | rain | snow | auto  // ui/portrait-accent.js: accent colour follows the character's picture
    portraitPos: 'top',
    avatarShape: 'theme',  // Appearance pick: theme | circle | squircle | rounded (overrides the theme's shape)
    composerSolid: true,
    messageMeta: true,
    libraryUrl: '',
    explorePrivate: 'show',
    activeTheme: 'Midnight',
    customThemes: [],
    autoRetry: true,
    retryCount: 7,
    promptMode: 'auto',    // ui/prompt-mode.js: auto | mine | rpg (promptActive / promptSets / promptMineBackup kept there)
    speakerSplit: true,    // ui/speakers.js: "Name: line" paragraphs as speaker blocks, *italic* paragraphs as narration
    chatWindow: 40,        // ui/long-chat.js: messages drawn at once in a chat (0 = off, ST's own Message limit)
    skin: 'original',      // 'original' | 'studio' | 'halo' (ui/skin.js)
    studioMood: 'candle',  // Studio mood: candle | neon | cine
    haloMood: 'velvet',    // Halo mood: velvet | iris | aurum
    bootLook: '',          // last loading-screen look saved to user/files/ts-boot.css (ui/boot.js)
    bootVer: 0,
    bookmarks: [],         // ui/bookmarks.js: saved messages [{id, kind, avatar, groupId, file, chat, idx, d, who, text, at}]
    lastBackup: 0,         // ui/backup.js: time of the last backup file (ms)
};

// Each UI part lives in its own file and exports init(api).
// If one part fails, the others still load.
const MODULES = [
    'ui/classic.js',
    'ui/skin.js',
    'ui/topbar.js',
    'ui/chat-view.js',
    'ui/composer.js',
    'ui/drawers.js',
    'ui/portrait-bg.js',
    'ui/portrait-accent.js',
    'ui/sliders.js',
    'ui/preset-more.js',
    'ui/theme-panel.js',
    'ui/explore.js',
    'ui/home.js',
    'ui/scrollbar.js',
    'ui/auto-retry.js',
    'ui/gen-status.js',
    'ui/bg-reply.js',
    'ui/sharp-images.js',
    'ui/boot.js',
    'ui/rings.js',
    'ui/studio-slider.js',
    'ui/reply-styles.js',
    'ui/halo.js',
    'ui/personality.js',
    'ui/rpg-mode.js',
    'ui/rpg-hud.js',
    'ui/card-check.js',
    'ui/speakers.js',
    'ui/prompt-mode.js',
    'ui/toasts.js',
    'ui/weather.js',
    'ui/memory.js',
    'ui/story-tools.js',
    'ui/director.js',
    'ui/ideas.js',
    'ui/dice.js',
    'ui/recap.js',
    'ui/novel.js',
    'ui/transitions.js',
    'ui/chat-search.js',
    'ui/bookmarks.js',
    'ui/backup.js',
    'ui/library-tags.js',
    'ui/long-chat.js',
    'ui/look-switcher.js',
];

// Modules with no stylesheet of their own (their CSS is a skin's and loads only with that skin).
const NO_CSS = new Set(['ui/long-chat.js', 'ui/halo.js', 'ui/studio-slider.js', 'ui/prompt-mode.js', 'ui/rpg-mode.js']);

// ---------- Loading screen overlay (#ts-boot) ----------
// TavernShell's code arrives near the end of SillyTavern's loading. From here until TavernShell is built,
// a copy of the loading screen sits on top (same look as user/files/ts-boot.css), then fades into the app,
// so the half-built page is never seen.
let bootEl = null;
const BOOT_FADE = 'opacity .38s cubic-bezier(.7,0,.84,0),transform .38s cubic-bezier(.7,0,.84,0)';
function showBoot() {
    try {
        const s = SillyTavern.getContext().extensionSettings?.TavernShell;
        if (!s || s.enabled === false || new URLSearchParams(location.search).has('classic')) return;
        const pre = document.getElementById('preloader');
        if (pre && getComputedStyle(pre).getPropertyValue('--tsb-on').trim() === '1') {
            // The first screen is already TavernShell's (user/files/ts-boot.css). Keep a copy of it on top:
            // ST removes the first #preloader only, so this copy (same id = same styles) stays until we fade it.
            bootEl = pre.cloneNode(false);
        } else if (s.bootLook && s.bootLook !== 'off') {
            // No user.css setup: draw the loading screen ourselves for the last part of the loading.
            const style = document.createElement('style');
            style.textContent = bootCss(JSON.parse(s.bootLook), '#ts-boot');
            bootEl = document.createElement('div');
            bootEl.id = 'ts-boot';
            bootEl.append(style);
        } else return;
        bootEl.setAttribute('aria-hidden', 'true');
        bootEl.classList.add('ts-boot-cover');
        Object.assign(bootEl.style, { position: 'fixed', top: '0', left: '0', width: '100vw', height: '100dvh', zIndex: '2147483000', transition: BOOT_FADE });
        // Keep the animations in step with the first screen (both started when the page did).
        bootEl.style.setProperty('--tsb-d', `${-(performance.now() / 1000).toFixed(3)}s`);
        document.documentElement.append(bootEl);
        setTimeout(hideBoot, 30000); // never trap the user behind it
    } catch (err) {
        console.warn('[TavernShell] loading overlay skipped', err);
    }
}
function hideBoot() {
    const el = bootEl;
    if (!el) return;
    bootEl = null;
    el.style.opacity = '0';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.style.transform = 'scale(1.04)';
    setTimeout(() => el.remove(), 420);
}
showBoot();

async function start() {
    const settings = st.getSettings(DEFAULTS);
    const params = new URLSearchParams(location.search);
    // Way back from Classic mode without finding the pill: open  /?tavernshell
    if (params.has('tavernshell')) {
        settings.enabled = true;
        st.saveSettings();
        params.delete('tavernshell');
        params.delete('classic');
        const q = params.toString();
        history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    }
    const classicByUrl = params.has('classic');
    const active = settings.enabled && !classicByUrl;
    document.body.classList.toggle('ts-on', active);
    if (active) st.muteStCustomCss();

    initThemes(settings, st.saveSettings);
    const api = { st, settings, save: st.saveSettings, themes, active };
    applySkinEarly(api); // Studio colours before anything paints

    for (const path of MODULES) {
        try {
            if (!NO_CSS.has(path)) st.loadCss(path.replace(/\.js$/, '.css'));
            const mod = await import(`./${path}`);
            await mod.init?.(api);
        } catch (err) {
            console.error(`[TavernShell] ${path} failed to load`, err);
        }
    }
    requestAnimationFrame(() => requestAnimationFrame(hideBoot)); // fade into the finished app
    console.log(`[TavernShell] loaded (${active ? 'on' : 'classic mode'})`);
}

// Wait until ST has finished building its page.
const { eventSource, eventTypes } = SillyTavern.getContext();
let started = false;
eventSource.on(eventTypes.APP_READY, () => { if (!started) { started = true; start().catch((e) => { hideBoot(); console.error('[TavernShell] start failed', e); }); } });
