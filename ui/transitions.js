// Smooth screen changes (v0.4.0): shared-avatar glide + cross-fade using same-document View Transitions.
// How: on the tap we hold ST's click for one frame, start the transition (so the browser captures the OLD screen),
// then inside the update callback we replay the click. The callback then waits for ST's own finish event
// (CHAT_CHANGED / list<->page switch), capped at CAP ms, so nothing ever waits long.
// Never touches touchstart/mousedown (ST's panel-closing trap); only listens to click in the capture phase.
// Unsupported browser, a transition already running, or anything odd -> ST's click goes through untouched.
import { hasState } from '../core/state.js';

const CAP = 300;       // longest the page update may wait for ST (ms)
const START_CAP = 450; // if the browser never calls the update callback, replay the click anyway (ms)
const NAME = 'ts-hero';

export function init(api) {
    if (!api.active) return;
    if (typeof document.startViewTransition !== 'function') return;
    const st = api.st;
    const body = document.body;
    const root = document.documentElement;
    let running = false;
    let named = [];

    const tag = (el) => { if (el) { el.style.viewTransitionName = NAME; named.push(el); } };
    function untagAll() {
        for (const el of named) el.style.viewTransitionName = '';
        named = [];
    }

    /**
     * kind: 'chat' | 'home' | 'page' (data-ts-vt on <html>, lets CSS tune each)
     * hit: the element the user tapped (its click is replayed); source: picture to glide from (or null)
     * target(): picture to glide to once ST is done (or null); arm(done): subscribe to ST's finish signal, returns off()
     * Returns false if no transition was started (caller must not swallow the click then).
     */
    function go(kind, hit, source, target, arm) {
        if (running) return false;
        let vt;
        let replayed = false;
        let off = () => {};
        let finish = () => {};
        const replay = () => {
            if (replayed) return;
            replayed = true;
            try { if (hit.isConnected) hit.click(); } catch (err) { console.warn('[TavernShell] replay failed', err); }
        };
        running = true;
        root.dataset.tsVt = kind;
        tag(source);
        const clean = () => { running = false; untagAll(); off(); delete root.dataset.tsVt; };
        try {
            vt = document.startViewTransition(() => new Promise((resolve) => {
                untagAll();  // old screen is captured; the source must not keep the name in the new one
                let done = false;
                let timer = 0;
                finish = () => {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    off();
                    // Let ST's own render land, then name the target. Not rAF: frames are paused while this callback is pending.
                    setTimeout(() => {
                        const t = target && target();
                        if (t && t.isConnected && t.offsetParent !== null) tag(t);
                        resolve();
                    }, 20);
                };
                off = arm(finish);   // listen first, then let ST do its work
                timer = setTimeout(finish, CAP);
                replay();
            }));
        } catch {
            clean();
            return false;
        }
        vt.finished.then(clean, clean);
        vt.ready.catch(() => {});
        // Safety nets: the browser never ran the callback -> replay; something stuck -> end the transition.
        setTimeout(replay, START_CAP);
        setTimeout(() => { if (running) { try { vt.skipTransition(); } catch { /* already over */ } clean(); } }, 1800);
        return true;
    }

    const panelOpen = () => hasState('panel-open');

    document.addEventListener('click', (e) => {
        if (running || !e.isTrusted || e.defaultPrevented) return;
        if (api.settings.smoothScreens !== true) return; // Appearance switch, off by default (new in v0.4.0: owner tries it first)
        const t = e.target;
        if (!t || !t.closest) return;
        let started = false;
        // 1) Recent chat / favourite on the home screen -> chat
        const recent = t.closest('.recentChat');
        const fav = !recent && t.closest('.ts-fav');
        if (recent || fav) {
            if (t.closest('.recentChatPinned, .renameChat, .deleteChat, .recentChatActions, .menu_button, button:not(.ts-fav)')) return;
            const src = recent ? recent.querySelector('.avatar img') : fav.querySelector('.ts-avatar-wrap');
            started = go('chat', t, src, st.topbarAvatarEl, st.onceChatChanged);
        // 2) Back arrow in a chat -> home
        } else if (t.closest('#ts-tb-menu')) {
            if (panelOpen() || !st.inChat()) return;
            started = go('home', t, null, null, st.onceChatChanged);
        // 3) Card in the character list -> the character's page
        } else {
            const card = t.closest('#rm_print_characters_block .character_select');
            if (!card || t.closest('.ch_fav_icon') || !st.charListShown()) return;
            started = go('page', t, card.querySelector('.avatar img'), st.profilePictureEl, st.onceCharPageToggled);
        }
        if (started) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
}
