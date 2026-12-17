// Top bar: left button, current character, API status, settings button.
// Left button: on the home screen = Characters (people icon); in a chat = ‹ back to recent chats (closes the chat, one tap).
// Tap the avatar or name = open that character's profile.
export function init(api) {
    if (!api.active) return;
    const st = api.st;

    const bar = document.createElement('div');
    bar.id = 'ts-topbar';
    bar.innerHTML = `
        <button type="button" class="ts-tb-btn" id="ts-tb-menu" aria-label="Characters"><i class="fa-solid fa-user-group"></i></button>
        <div class="ts-tb-who" role="button" tabindex="0" aria-label="Character profile">
            <span class="ts-avatar-wrap ts-tb-avatar"><img class="ts-avatar" alt="" hidden></span>
            <span class="ts-tb-generic" hidden><i class="fa-solid fa-comments"></i></span>
            <div class="ts-tb-text">
                <div class="ts-tb-name"></div>
                <div class="ts-tb-sub"><span class="ts-tb-dot"></span><span class="ts-tb-micon" hidden></span><span class="ts-tb-model"></span></div>
            </div>
        </div>
        <button type="button" class="ts-tb-btn" id="ts-tb-settings" aria-label="Settings"><i class="fa-solid fa-sliders"></i></button>`;
    document.body.appendChild(bar);

    const img = bar.querySelector('img');
    const generic = bar.querySelector('.ts-tb-generic');
    const wrap = bar.querySelector('.ts-tb-avatar');
    const nameEl = bar.querySelector('.ts-tb-name');
    const subEl = bar.querySelector('.ts-tb-sub');
    const iconEl = bar.querySelector('.ts-tb-micon');
    const modelEl = bar.querySelector('.ts-tb-model');

    const menuBtn = bar.querySelector('#ts-tb-menu');
    const menuIcon = menuBtn.querySelector('i');
    let chatOpen = false;
    const panelOpen = () => document.body.classList.contains('ts-panel-open');
    // The ONE Back (owner, v0.1.28): panel open → back inside the panel (ui/drawers.js), in a chat → recent chats,
    // on home → people icon = Characters.
    menuBtn.addEventListener('click', () => {
        if (panelOpen()) document.dispatchEvent(new CustomEvent('ts:panel-back'));
        else if (chatOpen) st.closeChat();
        else st.openCharacterList();
    });
    const who = bar.querySelector('.ts-tb-who');
    // ST closes any open panel on touchstart/mousedown outside it (before our click runs). Then the click saw
    // "no panel open" and opened Characters again. Keep these two buttons' presses away from that ST handler.
    for (const el of [menuBtn, who]) {
        for (const type of ['touchstart', 'mousedown']) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
    // Name/avatar: opens the profile; tapped again while the profile is showing, it goes back to the messages.
    const openProfile = () => {
        if (st.profileShown()) { st.closeAllDrawers(); return; }
        if (st.inChat()) st.openCharacterProfile(); else st.openCharacterList();
    };
    who.addEventListener('click', openProfile);
    who.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProfile(); } });
    bar.querySelector('#ts-tb-settings').addEventListener('click', () =>
        document.dispatchEvent(new CustomEvent('ts:open-hub')));

    function update() {
        let inChat = false;
        try { inChat = st.inChat(); } catch { /* ST not ready */ }
        chatOpen = inChat;
        const mode = panelOpen() ? 'back' : inChat ? 'back' : 'menu';
        if (menuBtn.dataset.mode !== mode) {
            menuBtn.dataset.mode = mode;
            menuIcon.className = mode === 'back' ? 'fa-solid fa-chevron-left' : 'fa-solid fa-user-group';
        }
        menuBtn.setAttribute('aria-label', panelOpen() ? 'Back' : inChat ? 'Back to recent chats' : 'Characters');
        let ch = null;
        try { ch = st.getCharacter(); } catch { /* ST not ready */ }
        if (ch) {
            nameEl.textContent = ch.name;
            if (ch.thumbUrl && img.getAttribute('src') !== ch.thumbUrl) img.src = ch.thumbUrl;
            img.hidden = !ch.thumbUrl;
            wrap.hidden = !ch.thumbUrl;
            generic.hidden = !!ch.thumbUrl;
        } else {
            nameEl.textContent = 'SillyTavern';
            wrap.hidden = true;
            generic.hidden = false;
        }
        let info = { connected: false, api: '', model: '', iconUrl: '' };
        try { info = st.getModelInfo(); } catch { /* ST not ready */ }
        const label = info.connected ? (info.model || 'Connected') : 'Not connected';
        if (modelEl.textContent !== label) modelEl.textContent = label;
        subEl.classList.toggle('ts-tb-off', !info.connected);
        subEl.title = info.connected ? `${info.api}${info.model ? ' · ' + info.model : ''}` : 'Not connected';
        const icon = info.connected && info.iconUrl ? `url("${info.iconUrl}")` : '';
        if (iconEl.dataset.icon !== icon) {
            iconEl.dataset.icon = icon;
            iconEl.style.setProperty('--ts-micon', icon || 'none');
            iconEl.hidden = !icon;
        }
    }

    ['CHAT_CHANGED', 'CHARACTER_EDITED', 'ONLINE_STATUS_CHANGED', 'MAIN_API_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED'].forEach((k) => {
        try { st.on(k, update); } catch { /* event may not exist */ }
    });
    // Panel opened/closed (drawers.js toggles body.ts-panel-open): swap the icon.
    let wasOpen = panelOpen();
    new MutationObserver(() => { if (panelOpen() !== wasOpen) { wasOpen = panelOpen(); update(); } })
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setInterval(() => { if (!document.hidden) update(); }, 10000);  // events do the work; this is only a safety net
    update();
}
