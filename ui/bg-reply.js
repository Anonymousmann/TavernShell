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
    let queue = [];         // [{ run, name, verb, thumb }] waiting for the reply to be saved
    let ready = null;       // { name }
    let hideTimer = null;
    const baseTitle = document.title;

    const box = document.createElement('div');
    box.className = 'ts-bgr';
    box.hidden = true;
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.innerHTML = `<button type="button" class="ts-bgr-main"><i class="ts-bgr-ico fa-solid fa-comment-dots"></i><span class="ts-bgr-faces"></span><span class="ts-bgr-text"></span></button>
        <button type="button" class="ts-bgr-x" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>`;
    document.documentElement.appendChild(box);
    const text = box.querySelector('.ts-bgr-text');
    const main = box.querySelector('.ts-bgr-main');
    const faces = box.querySelector('.ts-bgr-faces');
    const ico = box.querySelector('.ts-bgr-ico');
    const hide = () => { clearTimeout(hideTimer); box.hidden = true; ready = null; document.title = baseTitle; };
    const skin = () => {
        // The banner lives on <html> (outside <body>), so copy the skin's colours and font onto it.
        const cs = getComputedStyle(document.body);
        for (const v of ['--ts-accent', '--ts-bot-bubble', '--ts-bot-text', '--ts-font', '--ts-ease', '--t1-r-btn']) { const x = cs.getPropertyValue(v); if (x) box.style.setProperty(v, x); }
    };
    const reveal = (sticky) => {
        box.hidden = false;
        box.classList.remove('ts-bgr-in'); void box.offsetWidth; box.classList.add('ts-bgr-in');
        clearTimeout(hideTimer);
        if (!sticky) hideTimer = setTimeout(hide, 20000);
    };
    const show = (msg, sticky) => {
        skin();
        faces.replaceChildren();
        ico.hidden = false;
        text.hidden = false;
        text.textContent = msg;
        reveal(sticky);
    };
    // A face: the character's picture (or its first letter when it has none).
    const face = (item, n) => {
        const f = document.createElement('span');
        f.className = 'ts-bgr-face';
        f.dataset.n = n;
        f.title = `${item.verb} ${item.name}: tap to cancel`;
        if (item.thumb) {
            const im = document.createElement('img');
            im.alt = item.name; im.decoding = 'async'; im.src = item.thumb;
            im.addEventListener('error', () => { im.remove(); f.textContent = (item.name || '?').trim().charAt(0).toUpperCase(); }, { once: true });
            f.append(im);
        } else f.textContent = (item.name || '?').trim().charAt(0).toUpperCase();
        return f;
    };
    // Waiting list: one face per thing that will happen after the reply. Tap a face to drop it.
    function showQueue() {
        if (!queue.length) { hide(); return; }
        skin();
        faces.replaceChildren(...queue.map(face));
        const verbs = [...new Set(queue.map((q) => q.verb))];
        ico.hidden = true;
        text.hidden = false;
        text.textContent = `${verbs.join(' / ')} after the reply`;
        reveal(true);
    }
    // "Imported X" with the picture; several in a row pile up as faces in one toast.
    let done = [];
    function showDone(name, thumb) {
        done.push({ name, thumb, verb: 'Imported' });
        skin();
        faces.replaceChildren(...done.map((d) => { const f = face(d, 0); f.title = `${d.name} imported`; return f; }));
        ico.hidden = true;
        text.hidden = false;
        text.textContent = done.length === 1 ? `${name} imported` : `${done.length} characters imported`;
        reveal(false);
        hideTimer = setTimeout(() => { done = []; if (queue.length) showQueue(); else hide(); }, 4500);
    }
    document.addEventListener('ts:imported', (e) => showDone(e.detail?.name || 'Character', e.detail?.thumb || ''));

    const away = () => document.hidden || !st.inChat() || !!document.querySelector('.drawer-content.openDrawer') || !!document.querySelector('.ts-sheet:not([hidden]), .ts-overlay:not([hidden])');

    function goBack() {
        st.closeAllDrawers();
        const c = st.chatScrollerEl();
        if (c) c.scrollTop = c.scrollHeight;
    }

    main.addEventListener('click', (e) => {
        if (queue.length) {
            const f = e.target.closest?.('.ts-bgr-face');
            if (f) queue.splice(Number(f.dataset.n), 1);   // tapping a face drops that one
            else queue.length = 0;                          // tapping anywhere else drops all
            showQueue();
            return;
        }
        goBack(); hide();
    });
    box.querySelector('.ts-bgr-x').addEventListener('click', () => { queue.length = 0; hide(); });

    st.setDeferWhileBusy((run, name, verb, thumb) => {
        verb = verb || 'Opening'; name = name || 'that chat';
        if (verb === 'Opening') queue = queue.filter((q) => q.verb !== 'Opening');   // only the newest chat switch counts
        if (!queue.some((q) => q.verb === verb && q.name === name)) queue.push({ run, name, verb, thumb: thumb || '' });
        showQueue();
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
        if (queue.length) {
            const todo = queue; queue = [];
            // Let ST save the chat first, then do them one by one.
            for (let i = 0; i < 6; i++) {
                await new Promise((r) => setTimeout(r, 500));
                if (!st.isGenerating()) break;
            }
            for (const p of todo) {
                try { await p.run(); } catch (e) { console.warn('[TavernShell] held job failed', e); }
            }
            const opened = todo.some((p) => p.verb === 'Opening');
            if (!queue.length && opened && !stopped) show(`Reply from ${name} is saved in their chat`, false);
            else if (!queue.length && !document.querySelector('.ts-bgr:not([hidden]) .ts-bgr-face')) hide();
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
    on('CHAT_CHANGED', () => { if (!queue.length && ready) hide(); });
}
