import * as st from './core/adapter.js';
import { initThemes } from './themes/theme-engine.js';
import * as themes from './themes/theme-engine.js';
import { applySkinEarly, cssFor } from './ui/skin.js';
import { bootCss } from './core/boot-css.js';

export const DEFAULTS = {
    enabled: true,
    oocFormat: '(OOC: {{text}})',
    keepOocNote: false,
    hideOocFromAi: false,
    portraitBg: false,
    speakerColours: false, // ui/speakers.js: other speakers' quotes in their own colours (tokens speech-2..8). New key: the old speechColors was saved as true and did nothing in One
    portraitAccent: true,
    textSay: '',           // ui/text-colors.js: your dialogue colour (#rrggbb, '' = the look's own)
    textNarr: '',          // ui/text-colors.js: your narration colour
    weather: 'off',
    msgStyle: 'bubbles',   // ui/novel.js: 'bubbles' | 'novel' (book-page reading mode)
    // wideMotion (ui/wide.js): true = laptop motion always, false = calm, left out = automatic. Not listed here on purpose.
    autoUpdate: true,      // ui/auto-update.js: fetch new TavernShell versions and restart on the home screen
    smoothScreens: false,  // ui/transitions.js: View Transitions on chat open/back and card -> page (off until the owner has tried it)        // ui/weather.js: off | rain | snow | auto  // ui/portrait-accent.js: accent colour follows the character's picture
    portraitPos: 'top',
    avatarShape: 'theme',  // Appearance pick: theme | circle | squircle | rounded | leaf (overrides the theme's shape)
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
    skin: 'one',           // the one look (ui/skin.js). Older saves hold 'original' | 'studio' | 'halo' and are moved to it.
    studioMood: 'candle',  // old Studio / Halo moods: only read when an old save or backup is moved to One
    haloMood: 'velvet',
    oneMood: 'velvet',     // One mood: velvet | green | iris | aurum | candle | neon | cine | daylight | theme (= the chosen TavernShell theme)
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
    'ui/slider-steps.js',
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
    'ui/reply-styles.js',
    'ui/look-parts.js',
    'ui/personality.js',
    'ui/rpg-mode.js',
    'ui/rpg-hud.js',
    'ui/card-check.js',
    'ui/speakers.js',
    'ui/text-colors.js',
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
    'ui/wide.js',
    'ui/plain-notes.js',
    'ui/auto-update.js',
];

// Modules with no stylesheet of their own.
const NO_CSS = new Set(['ui/skin.js', 'ui/slider-steps.js', 'ui/long-chat.js', 'ui/look-parts.js', 'ui/prompt-mode.js', 'ui/rpg-mode.js', 'ui/wide.js', 'ui/plain-notes.js', 'ui/auto-update.js']);

// ---------- Fetch everything at once, while SillyTavern is still starting (speed, v0.7.0) ----------
// This file runs seconds before SillyTavern is ready. The parts used to be fetched one after another AFTER that
// (about 90 requests in a row). Now they are all on their way at once, and start() only has to run them in order.
// Nothing runs early: a module does nothing until its init(), and the stylesheets stay off (media="not all")
// until every one has arrived, so the page restyles once instead of 45 times.
const cssReady = st.preloadCss(MODULES.filter((p) => !NO_CSS.has(p)).map((p) => p.replace(/\.js$/, '.css')));
const loading = new Map(MODULES.map((p) => {
    const job = import(`./${p}`);
    job.catch(() => {}); // reported by start(), where one failed part doesn't stop the others
    return [p, job];
}));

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
        st.lightenStStyles();
        cssFor().forEach(st.loadCss); // the chosen look's own files, fetched together with the rest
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
    if (active) { st.muteStCustomCss(); st.lightenStStyles(); }

    initThemes(settings, st.saveSettings, active);
    const api = { st, settings, save: st.saveSettings, themes, active };
    applySkinEarly(api); // the mood's colours before anything paints
    await Promise.all([cssReady, st.cssArrived()]); // modules that measure the page must see the finished styles

    for (const path of MODULES) {
        try {
            const mod = await loading.get(path);
            await mod.init?.(api);
        } catch (err) {
            console.error(`[TavernShell] ${path} failed to load`, err);
        }
    }
    themes.themesLive();
    // Two frames later everything is laid out: last touch-ups (ui/home.js), then fade into the finished app.
    requestAnimationFrame(() => requestAnimationFrame(() => { document.dispatchEvent(new CustomEvent('ts:ready')); hideBoot(); }));
    console.log(`[TavernShell] loaded (${active ? 'on' : 'classic mode'})`);
}

// Wait until ST has finished building its page.
const { eventSource, eventTypes } = SillyTavern.getContext();
let started = false;
eventSource.on(eventTypes.APP_READY, () => { if (!started) { started = true; start().catch((e) => { hideBoot(); console.error('[TavernShell] start failed', e); }); } });
