// Updates TavernShell by itself (owner, 2027-01-01). Setting autoUpdate (Appearance), on by default.
// Looks for a new version shortly after the start, then every 30 minutes and when you come back to the page. The new files
// only count after a reload, and a reload must never cost anything: it happens by itself on the home screen when nothing is
// open or half-written; inside a chat a note offers it. Also notices when another device already updated the server.
import { hasState, watchState } from '../core/state.js';
import { installedVersion, pullUpdate, wouldLoseWork } from '../core/adapter-update.js';

const EVERY = 30 * 60 * 1000, AGAIN = 10 * 60 * 1000, FIRST = 4000, CALM = 2500;
const DONE = 'ts-auto-updated';   // sessionStorage: the version this tab last reloaded for (never twice for the same one)

export async function init(api) {
    if (!api.active) return;
    const { st, settings } = api;
    const running = await installedVersion();
    if (!running) return;
    let ready = '', last = 0, busy = false, timer = 0, touched = 0;

    const toast = (text, title, opts) => window.toastr?.info(text, title, { timeOut: 9000, ...opts });
    if (sessionStorage.getItem(DONE) === running && !sessionStorage.getItem(DONE + '-told')) {
        sessionStorage.setItem(DONE + '-told', '1');
        setTimeout(() => toast('You have the newest version.', `TavernShell ${running}`, { timeOut: 5000 }), 1500);
    }

    function restart() {
        sessionStorage.setItem(DONE, ready);
        sessionStorage.removeItem(DONE + '-told');
        location.reload();
    }
    const sheetOpen = () => !!document.querySelector('.ts-open:is(#ts-hub, #ts-look, .ts-rpg, .ts-th-root), #ts-explore:not([hidden])');
    const safe = () => hasState('h-home') && !hasState('panel-open') && !sheetOpen() && !st.isGenerating() && !wouldLoseWork();

    /** Restarts once the home screen has been left alone for a moment (at once when the page is in the background). */
    function tryRestart() {
        clearTimeout(timer);
        if (!ready || settings.autoUpdate === false || sessionStorage.getItem(DONE) === ready) return;
        if (!safe()) return;
        const wait = document.hidden ? 0 : CALM - (Date.now() - touched);
        if (wait > 0) timer = setTimeout(tryRestart, wait); else restart();
    }

    async function look() {
        if (busy || settings.autoUpdate === false || Date.now() - last < AGAIN || st.isGenerating()) return;
        busy = true; last = Date.now();
        await pullUpdate();
        const now = await installedVersion();
        busy = false;
        if (!now || now === running || now === ready) return;
        ready = now;
        if (!safe() && sessionStorage.getItem(DONE) !== ready) {
            toast('It starts when you go back to Home. Tap here to start it now.', `TavernShell ${ready} is ready`, {
                onclick: () => { if (st.isGenerating() || wouldLoseWork()) toast('Finish or clear what you are writing first.', 'Not yet', { timeOut: 4000 }); else restart(); },
            });
        }
        tryRestart();
    }

    for (const t of ['pointerdown', 'keydown', 'wheel', 'touchmove']) document.addEventListener(t, () => { touched = Date.now(); if (ready) tryRestart(); }, { passive: true, capture: true });
    for (const s of ['h-home', 'panel-open']) watchState(s, tryRestart);
    document.addEventListener('visibilitychange', () => { if (document.hidden) tryRestart(); else look(); });
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'autoUpdate' && settings.autoUpdate !== false) { last = 0; look(); } });
    setTimeout(look, FIRST);
    setInterval(look, EVERY);
}
