// Smooth long chats (v0.5.0). ST draws every message of a chat as real page elements, so a 300-message chat
// costs a lot to open, scroll and add to. Here ST only draws the newest N messages (its own "Message limit"),
// older ones come in by themselves when you scroll up, and when you are back at the bottom after chatting
// the far-away ones are taken off the page again. Nothing is deleted: ST keeps the whole chat.
// Setting: settings.chatWindow = 0 (off = ST's own limit) | 20 | 40 | 70.
export function init(api) {
    if (!api.active) return;
    const { st } = api;
    const s = api.settings;
    const want = () => { const n = Number(s.chatWindow); return Number.isFinite(n) && n > 0 ? n : 0; };
    let chat = null, busy = false, raf = 0, trimTimer = 0;

    // ---- keep ST's Message limit at our window (remember the person's own number to give it back) ----
    function apply() {
        const n = want(), cur = st.messageLimit();
        if (cur === null) return;
        if (n) {
            if (cur !== n) {
                // ST's number is not ours, so it is the person's own: remember it (it comes back on Off / Classic).
                if (s.chatWindowOrig !== cur) { s.chatWindowOrig = cur; api.save(); }
                st.setMessageLimit(n);
            }
        } else restore();
    }
    function restore() {
        if (s.chatWindowOrig === undefined || s.chatWindowOrig === null) return;
        st.setMessageLimit(s.chatWindowOrig);
        delete s.chatWindowOrig;
        api.save();
    }

    // ---- older messages come in when you scroll near the top ----
    async function loadOlder() {
        if (busy || !st.hasOlderMessages()) return;
        busy = true;
        const top = chat.scrollTop, h = chat.scrollHeight;
        await st.showOlderMessages();
        requestAnimationFrame(() => {
            // ST puts you back itself only when its button was on screen; otherwise keep the same line in view.
            if (Math.abs(chat.scrollTop - top) < 2) chat.scrollTop = top + (chat.scrollHeight - h);
            busy = false;
            onScroll();  // still near the top (very short messages)? keep going
        });
    }
    function onScroll() {
        if (raf || busy) return;
        raf = requestAnimationFrame(() => { raf = 0; if (chat && chat.scrollTop < 700) loadOlder(); });
    }

    // ---- after chatting, drop the far-away messages again (only when you are at the bottom) ----
    function trim() {
        trimTimer = 0;
        const n = want();
        if (!n || !chat) return;
        if (st.isGenerating() || chat.scrollHeight - chat.scrollTop - chat.clientHeight > 400) { trimTimer = setTimeout(trim, 4000); return; }
        if (chat.querySelectorAll(':scope > .mes').length <= n * 2) return;
        const atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 4;
        if (st.dropOldDrawnMessages(n) && atEnd) chat.scrollTop = chat.scrollHeight;
    }
    const trimSoon = () => { if (want() && !trimTimer) trimTimer = setTimeout(trim, 1500); };

    function bind() {
        const c = st.chatEl();
        if (!c || c === chat) return;
        chat = c;
        chat.addEventListener('scroll', onScroll, { passive: true });
    }

    bind();
    apply();
    st.on('APP_READY', () => { bind(); apply(); });
    st.on('CHAT_CHANGED', () => { bind(); apply(); });
    st.on('USER_MESSAGE_RENDERED', trimSoon);
    st.on('CHARACTER_MESSAGE_RENDERED', trimSoon);
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'chatWindow') apply(); });
    document.addEventListener('ts:leaving', restore);  // Classic switch: hand ST its own number back
}
