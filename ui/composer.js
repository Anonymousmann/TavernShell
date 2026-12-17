// Composer: + row and menu, OOC note strip, input bar with send/stop.
// ST's real #send_textarea and #send_but do the work; we only restyle and combine text.

const MENU = [
    { id: 'ooc', icon: 'fa-comment-dots', label: 'Add OOC note' },
    { id: 'close', icon: 'fa-door-open', label: 'Close chat' },
    { id: 'check', icon: 'fa-stethoscope', label: 'Check card' },
    { id: 'memories', icon: 'fa-thumbtack', label: 'Memories' },
    { id: 'storytools', icon: 'fa-wand-magic-sparkles', label: 'Story tools' },
    { id: 'search', icon: 'fa-magnifying-glass', label: 'Search chats' },
    { id: 'bookmarks', icon: 'fa-bookmark', label: 'Bookmarks' },
    { id: 'look', icon: 'fa-swatchbook', label: 'Switch look' },
    { id: 'impersonate', icon: 'fa-user-secret', label: 'Impersonate' },
    { id: 'continue', icon: 'fa-forward', label: 'Continue' },
    { id: 'regenerate', icon: 'fa-rotate', label: 'Regenerate' },
    { id: 'attach', icon: 'fa-paperclip', label: 'Attach file' },
    { id: 'extensions', icon: 'fa-puzzle-piece', label: 'Extensions menu' },
    { id: 'options', icon: 'fa-ellipsis', label: 'More options' },
];

function el(tag, cls, attrs = {}) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
}

export function init(api) {
    if (!api.active) return;
    const { st, settings } = api;
    const $ = (id) => document.getElementById(id);
    const formSheld = $('form_sheld');
    const sendForm = $('send_form');
    const ta = $('send_textarea');
    const items = $('nonQRFormItems');
    if (!formSheld || !sendForm || !ta || !items) {
        console.warn('[TavernShell] composer: ST input elements not found');
        return;
    }

    st.noAutoKeyboard();  // no keyboard pop-up when a character/chat opens

    // ---------- DOM ----------
    const plusRow = el('div', null, { id: 'ts-plusrow' });
    const plus = el('button', null, { id: 'ts-plus', type: 'button', 'aria-label': 'More actions', 'aria-haspopup': 'true', 'aria-expanded': 'false' });
    plus.innerHTML = '<i class="fa-solid fa-plus"></i>';
    const menu = el('div', null, { id: 'ts-menu', role: 'menu' });
    menu.hidden = true;
    for (const m of MENU) {
        const b = el('button', 'ts-menu-item', { type: 'button', role: 'menuitem', 'data-act': m.id });
        b.innerHTML = `<i class="fa-solid ${m.icon}"></i><span>${m.label}</span>`;
        menu.appendChild(b);
    }
    plusRow.append(plus, menu);

    const ooc = el('div', null, { id: 'ts-ooc' });
    ooc.hidden = true;
    const oocLabel = el('span', 'ts-ooc-label');
    oocLabel.textContent = 'OOC';
    const oocInput = el('input', null, { id: 'ts-ooc-input', type: 'text', placeholder: 'Note to the AI', autocomplete: 'off', enterkeyhint: 'send' });
    const oocClose = el('button', null, { id: 'ts-ooc-close', type: 'button', 'aria-label': 'Remove OOC note' });
    oocClose.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    ooc.append(oocLabel, oocInput, oocClose);

    const sendBtn = el('button', null, { id: 'ts-send', type: 'button', 'aria-label': 'Send' });
    sendBtn.innerHTML = '<i class="fa-solid fa-arrow-up"></i>';

    sendForm.before(plusRow, ooc);
    items.appendChild(sendBtn);

    // ---------- Menu ----------
    const setMenu = (open) => {
        // "Close chat" only makes sense while a character or group chat is open (not on the home screen).
        if (open) { let c = false; try { c = st.inChat(); } catch { /* ST not ready */ } for (const a of ['close', 'check', 'memories', 'storytools']) { const ci = menu.querySelector(`[data-act="${a}"]`); if (ci) ci.hidden = !c; } }
        menu.hidden = !open;
        plusRow.classList.toggle('open', open);
        plus.setAttribute('aria-expanded', String(open));
    };
    plus.addEventListener('click', () => setMenu(menu.hidden));
    document.addEventListener('pointerdown', (e) => {
        // #ts-spark (Halo's ✦ in the message box) toggles the menu itself.
        if (!menu.hidden && !plusRow.contains(e.target) && !e.target.closest?.('#ts-spark')) setMenu(false);
    }, true);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !menu.hidden) { setMenu(false); plus.focus(); }
    });

    // Open ST's own popup menus without letting the click bubble to ST's "click outside closes" handler.
    const openStMenu = (id) => setTimeout(() => {
        const b = $(id);
        if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: false, cancelable: true }));
    }, 0);

    const actions = {
        ooc: () => showOoc(true),
        close: () => st.closeChat(),  // ST's own close (adapter)
        impersonate: () => st.impersonate(),
        continue: () => st.continueReply(),
        regenerate: () => st.regenerate(),
        attach: () => st.attachFile(),
        extensions: () => openStMenu('extensionsMenuButton'),
        options: () => openStMenu('options_button'),
        check: () => document.dispatchEvent(new CustomEvent('ts:check-card')),  // ui/card-check.js
        memories: () => document.dispatchEvent(new CustomEvent('ts:memories')),  // ui/memory.js
        storytools: () => document.dispatchEvent(new CustomEvent('ts:story-tools')),  // ui/story-tools.js
        search: () => document.dispatchEvent(new CustomEvent('ts:search-chats')),  // ui/chat-search.js
        bookmarks: () => document.dispatchEvent(new CustomEvent('ts:bookmarks')),  // ui/bookmarks.js
        look: () => document.dispatchEvent(new CustomEvent('ts:open-look')),  // ui/look-switcher.js
    };
    menu.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-menu-item');
        if (!b) return;
        actions[b.dataset.act]?.();
        setMenu(false);
    });

    // ---------- OOC note ----------
    function showOoc(show) {
        ooc.hidden = !show;
        if (show) setTimeout(() => oocInput.focus(), 0);
        else oocInput.value = '';
        syncSend();
    }
    oocClose.addEventListener('click', () => showOoc(false));
    const oocText = () => (ooc.hidden ? '' : oocInput.value.trim());

    // ---------- Sending ----------
    let hideNext = false;

    function compose() {
        const text = ta.value.trim();
        const note = oocText();
        if (!note) return text;
        const fmt = settings.oocFormat || '(OOC: {{text}})';
        const o = fmt.split('{{text}}').join(note);
        return text ? `${text}\n\n${o}` : o;
    }

    function doSend() {
        const note = oocText();
        const text = ta.value.trim();
        if (!note) {
            // Plain send: let ST handle it (including its empty-send behaviour).
            document.getElementById('send_but')?.click();
            return;
        }
        hideNext = !text && !!settings.hideOocFromAi;
        st.sendMessage(compose());
        if (!settings.keepOocNote) showOoc(false);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        syncSend();
    }

    sendBtn.addEventListener('click', () => {
        if (st.isGenerating()) st.stopGeneration();
        else doSend();
    });
    oocInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!st.isGenerating()) doSend(); }
    });

    // Enter in the textarea: combine when an OOC note exists. Capture phase = before ST's handler.
    let sendOnEnterFn = null;
    import('/scripts/RossAscends-mods.js').then((m) => { sendOnEnterFn = m.shouldSendOnEnter; }).catch(() => {});
    const sendOnEnter = () => {
        try { if (sendOnEnterFn) return !!sendOnEnterFn(); } catch { /* fall through */ }
        const mode = st.ctx().powerUserSettings?.send_on_enter ?? 0;
        if (mode === 1) return true;
        if (mode === -1) return false;
        return !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    };
    ta.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
        if (!oocText() || !sendOnEnter()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!st.isGenerating()) doSend();
    }, true);

    // Hide a note-only message from the AI once ST has added it.
    st.on('MESSAGE_SENT', async (id) => {
        if (!hideNext) return;
        hideNext = false;
        try {
            await st.ctx().executeSlashCommandsWithOptions('/hide ' + id);
        } catch (err) { console.warn('[TavernShell] could not hide OOC message', err); }
    });

    // ---------- Send / stop state ----------
    function syncSend() {
        const gen = st.isGenerating();
        sendBtn.classList.toggle('ts-stop', gen);
        sendBtn.setAttribute('aria-label', gen ? 'Stop generating' : 'Send');
        sendBtn.firstElementChild.className = gen ? 'fa-solid fa-stop' : 'fa-solid fa-arrow-up';
    }
    ['GENERATION_STARTED', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'MESSAGE_RECEIVED'].forEach((k) => {
        st.on(k, () => { syncSend(); setTimeout(syncSend, 150); });
    });
    const stopEl = $('mes_stop');
    if (stopEl) new MutationObserver(syncSend).observe(stopEl, { attributes: true, attributeFilter: ['style', 'class'] });
    syncSend();

    // ---------- Textarea auto-grow (fallback when CSS field-sizing is missing) ----------
    if (!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'))) {
        const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 132) + 'px'; };
        ta.addEventListener('input', grow);
        new MutationObserver(grow).observe(ta, { attributes: true, attributeFilter: ['value'] });
        setInterval(grow, 500);
    }

    // ---------- Publish composer height ----------
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--ts-composer-h', Math.ceil(formSheld.getBoundingClientRect().height) + 'px');
    new ResizeObserver(publish).observe(formSheld);
    publish();

    // Input area background: solid band (default) or see-through.
    const applyBg = () => document.body.classList.toggle('ts-composer-clear', api.settings.composerSolid === false);
    applyBg();
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'composerSolid') applyBg(); });
}
