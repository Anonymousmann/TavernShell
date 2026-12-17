// Browse the tavern while the AI writes (v0.6.2).
// 1) Panels, library, settings: SillyTavern keeps writing the reply; when it lands and you are away from the chat,
//    a "Reply ready from X" banner appears. Tap it to go back to the chat.
// 2) Opening ANOTHER character while a reply is being written: SillyTavern silently ignores that tap (one chat at a time).
//    Here the switch is held, a banner says so (Cancel available), and it happens right after the reply is saved.
// Limit: the reply is written by the page itself. If the phone browser freezes or closes the tab, the reply is lost.
// Events: GENERATION_STARTED / GENERATION_ENDED / GENERATION_STOPPED; adapter.setDeferWhileBusy.

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let who = '';
    let pending = null;     // { run, name }
    let ready = null;       // { name }
    let hideTimer = null;
    const baseTitle = document.title;

    const box = document.createElement('div');
    box.className = 'ts-bgr';
    box.hidden = true;
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.innerHTML = `<button type="button" class="ts-bgr-main"><i class="fa-solid fa-comment-dots"></i><span class="ts-bgr-text"></span></button>
        <button type="button" class="ts-bgr-x" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>`;
    document.documentElement.appendChild(box);
    const text = box.querySelector('.ts-bgr-text');
    const main = box.querySelector('.ts-bgr-main');
    const hide = () => { clearTimeout(hideTimer); box.hidden = true; ready = null; document.title = baseTitle; };
    const show = (msg, sticky) => {
        clearTimeout(hideTimer);
        // The banner lives on <html> (outside <body>), so copy the skin's colours and font onto it.
        const cs = getComputedStyle(document.body);
        for (const v of ['--ts-accent', '--ts-bot-bubble', '--ts-bot-text', '--ts-font', '--ts-ease']) { const x = cs.getPropertyValue(v); if (x) box.style.setProperty(v, x); }
        text.textContent = msg;
        box.hidden = false;
        box.classList.remove('ts-bgr-in'); void box.offsetWidth; box.classList.add('ts-bgr-in');
        if (!sticky) hideTimer = setTimeout(hide, 20000);
    };

    const away = () => document.hidden || !st.inChat() || !!document.querySelector('.drawer-content.openDrawer') || !!document.querySelector('.ts-sheet:not([hidden]), .ts-overlay:not([hidden])');

    function goBack() {
        st.closeAllDrawers();
        const c = st.chatScrollerEl();
        if (c) c.scrollTop = c.scrollHeight;
    }

    main.addEventListener('click', () => {
        if (pending) { pending = null; hide(); return; }   // tapping the "opening X" banner cancels the held switch
        goBack(); hide();
    });
    box.querySelector('.ts-bgr-x').addEventListener('click', () => {
        if (pending) pending = null;
        hide();
    });

    st.setDeferWhileBusy((run, name, verb) => {
        pending = { run, name: name || 'that chat', verb: verb || 'Opening' };
        show(`${pending.verb} ${pending.name} when the reply is finished · tap to cancel`, true);
    });

    // Taps on character cards in ST's own list never reach the adapter, so catch them here while a reply is being written.
    document.addEventListener('click', (e) => {
        if (!st.isGenerating()) return;
        const card = e.target.closest?.('#rm_print_characters_block .character_select[data-chid]');
        if (!card || card.classList.contains('character_select_selected')) return;
        const id = card.getAttribute('data-chid');
        e.preventDefault(); e.stopImmediatePropagation();
        st.openCharacter(id);   // held by the adapter until the reply is saved
    }, true);

    const on = (k, fn) => { try { st.on(k, fn); } catch { /* event missing in this ST */ } };
    on('GENERATION_STARTED', (type, _o, dry) => {
        if (dry || type === 'quiet') return;
        who = st.charName() || 'the character';
    });

    async function finished(stopped) {
        const name = who || st.charName() || 'the character';
        who = '';
        if (pending) {
            const p = pending; pending = null;
            // Let ST save the chat first, then switch.
            for (let i = 0; i < 6; i++) {
                await new Promise((r) => setTimeout(r, 500));
                if (!st.isGenerating()) break;
            }
            try { await p.run(); } catch (e) { console.warn('[TavernShell] held switch failed', e); }
            hide();
            if (!stopped && p.verb === 'Opening') show(`Reply from ${name} is saved in their chat`, false);
            return;
        }
        if (stopped) return;
        if (away()) {
            ready = { name };
            show(`Reply ready from ${name} · tap to go back`, false);
            if (document.hidden) document.title = `(1) ${name} replied`;
        }
    }
    on('GENERATION_ENDED', () => finished(false));
    on('GENERATION_STOPPED', () => finished(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = baseTitle; });
    on('CHAT_CHANGED', () => { if (!pending && ready) hide(); });
}
