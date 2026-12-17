// Halo skin parts that need a little DOM (owner, 2026-12-03). Built only while Halo is the chosen skin,
// removed when another skin is picked (like ui/rings.js). Styles: skins/halo/*.css (loaded only in Halo).
//  - body.ts-h-home     : the home screen (ST's welcome panel) is showing
//  - #ts-dock           : bottom dock Home · Characters · Explore · Settings (home screen only)
//  - #ts-spark          : ✦ inside the message box; opens the composer's own action menu as a vertical list
//  - #ts-hero           : the character's portrait at the top of a chat; CSS shrinks it as #chat scrolls
//  - .ts-h-cont         : "Continue" card on home (opens the newest recent chat through ST's own item)
//  - #ts-h-start        : "Start chat" on a character's page (closes the panel = shows that chat)
//  - #ts-h-tools        : ⋯ in the Characters toolbar; shows / hides the rarely used tools (body.ts-h-tools)
let api = null;
let on = false;
let built = [];          // elements we added (removed when leaving Halo)
let chatObs = null, bodyObs = null, homeTimer = 0;

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, html = '') {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (html) e.innerHTML = html;
    return e;
}
const keepFromSt = (e) => { for (const t of ['touchstart', 'mousedown']) e.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true }); };

const ICON = {
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3 10.5V21h6.5v-6h5v6H21V10.5L12 3Z"/></svg>',
    chars: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3.3 3.1-6 7-6s7 2.7 7 6v1H2v-1Zm15.5-5.8c2.6.4 4.5 2.4 4.5 4.8v2h-4v-1c0-2.3-.9-4.3-2.4-5.6.6-.1 1.2-.2 1.9-.2Z"/></svg>',
    explore: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm3.5 6.5-2 5-5 2 2-5 5-2Z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.6 4.9 2.6 7.4 8 8.3v1.4c-5.4.9-7.4 3.4-8 8.3h-1.4c-.6-4.9-2.6-7.4-8-8.3v-1.4c5.4-.9 7.4-3.4 8-8.3H12Z"/></svg>',
    dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
};

// ---------- Home state + dock ----------
function syncHome() {
    const home = !!document.querySelector('#chat .welcomePanel');
    document.body.classList.toggle('ts-h-home', home);
    if (home) buildContinue();
    syncDock();
}
const syncHomeSoon = () => { clearTimeout(homeTimer); homeTimer = setTimeout(syncHome, 60); };

function buildDock() {
    const dock = el('nav', { id: 'ts-dock', 'aria-label': 'Main' });
    const item = (id, label, icon) => {
        const b = el('button', { type: 'button', class: 'ts-dock-btn', 'data-go': id, 'aria-label': label },
            `${icon}<span>${label}</span>`);
        keepFromSt(b); // ST closes panels on touch-down outside them; the dock decides itself
        return b;
    };
    dock.append(item('home', 'Home', ICON.home), item('chars', 'Characters', ICON.chars),
        item('explore', 'Explore', ICON.explore), item('settings', 'Settings', ICON.gear));
    dock.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-dock-btn');
        if (!b) return;
        const go = b.dataset.go;
        if (go === 'home') api.st.closeAllDrawers();
        else if (go === 'chars') api.st.openCharacterList();
        else if (go === 'explore') document.dispatchEvent(new CustomEvent('ts:open-explore'));
        else if (go === 'settings') document.dispatchEvent(new CustomEvent('ts:open-hub'));
        setTimeout(syncDock, 80);
    });
    document.body.append(dock);
    built.push(dock);
}
function syncDock() {
    const dock = $('ts-dock');
    if (!dock) return;
    const b = document.body.classList;
    const chars = $('right-nav-panel')?.classList.contains('openDrawer');
    const cur = chars ? 'chars' : b.contains('ts-panel-open') ? 'settings' : 'home';
    for (const x of dock.children) x.classList.toggle('on', x.dataset.go === cur);
}

// ---------- "Continue" card on home ----------
function buildContinue() {
    const panel = document.querySelector('#chat .welcomePanel');
    const first = panel?.querySelector('.recentChat:not(.group)');
    const old = panel?.querySelector('.ts-h-cont');
    if (!panel || !first) { old?.remove(); return; }
    const key = first.dataset.file + '|' + first.dataset.avatar;
    if (old && old.dataset.key === key) return;
    old?.remove();
    const name = first.querySelector('.characterName')?.textContent.trim() || '';
    const msg = first.querySelector('.chatMessage')?.textContent.trim() || '';
    const card = el('button', { type: 'button', class: 'ts-h-cont', 'data-key': key, 'aria-label': `Continue chat with ${name}` });
    const pic = el('span', { class: 'ts-h-cont-pic', 'aria-hidden': 'true' });
    const file = first.dataset.avatar;
    if (file) pic.style.backgroundImage = `url("${api.st.avatarFullUrl(file)}")`;
    const tx = el('span', { class: 'ts-h-cont-tx' });
    const k = el('span', { class: 'ts-h-cont-k' }); k.textContent = 'Continue';
    const n = el('span', { class: 'ts-h-cont-n' }); n.textContent = name;
    const p = el('span', { class: 'ts-h-cont-m' }); p.textContent = msg;
    const go = el('span', { class: 'ts-h-cont-go' }); go.textContent = 'Resume ›';
    tx.append(k, n, p, go);
    card.append(pic, tx);
    card.addEventListener('click', () => first.click()); // ST's own recent-chat item opens the chat
    const anchor = panel.querySelector(':scope > .ts-favs') || panel.querySelector('.welcomeHeader');
    if (anchor) anchor.before(card); else panel.prepend(card);
}

// ---------- Composer ✦ ----------
function buildSpark() {
    const ta = $('send_textarea');
    const plus = $('ts-plus');
    if (!ta || !plus) return;
    const b = el('button', { type: 'button', id: 'ts-spark', 'aria-label': 'Chat actions', 'aria-haspopup': 'true' }, ICON.spark);
    b.addEventListener('click', () => plus.click()); // the composer's own menu (ui/composer.js), shown as a slim list by CSS
    ta.before(b);
    built.push(b);
}

// ---------- Chat portrait (shrinks on scroll, CSS scroll-driven) ----------
function buildHero() {
    const hero = el('div', { id: 'ts-hero', 'aria-hidden': 'true' },
        '<div class="ts-hero-img"></div><div class="ts-hero-tx"><div class="ts-hero-n"></div></div>');
    document.body.append(hero);
    built.push(hero);
    syncHero();
}
function syncHero() {
    const hero = $('ts-hero');
    if (!hero) return;
    let ch = null;
    try { ch = api.st.inChat() ? api.st.getCharacter() : null; } catch { /* ST not ready */ }
    const show = !!(ch && ch.fullUrl);
    document.body.classList.toggle('ts-h-hero', show);
    if (!show) return;
    const img = hero.firstElementChild;
    const url = `url("${ch.fullUrl}")`;
    if (img.style.backgroundImage !== url) img.style.backgroundImage = url;
    const n = hero.querySelector('.ts-hero-n');
    if (n.textContent !== ch.name) n.textContent = ch.name;
}

// ---------- Character page + Characters toolbar ----------
function buildCharParts() {
    const avatar = $('avatar_div');
    if (avatar && !$('ts-h-start')) {
        const s = el('button', { type: 'button', id: 'ts-h-start' }, 'Start chat');
        keepFromSt(s);
        s.addEventListener('click', () => api.st.closeAllDrawers());
        avatar.after(s);
        built.push(s);
    }
    const bar = $('rm_button_bar');
    if (bar && !$('ts-h-tools')) {
        const t = el('button', { type: 'button', id: 'ts-h-tools', 'aria-label': 'More tools', 'aria-expanded': 'false' }, ICON.dots);
        t.addEventListener('click', () => {
            const open = document.body.classList.toggle('ts-h-tools');
            t.setAttribute('aria-expanded', String(open));
        });
        bar.append(t);
        built.push(t);
    }
}

// ---------- Build / tear down ----------
function build() {
    if (on) return;
    on = true;
    buildDock();
    buildSpark();
    buildHero();
    buildCharParts();
    const chat = $('chat');
    // Only #chat's own children (never the whole subtree: streaming fires a change per word).
    if (chat) { chatObs = new MutationObserver(syncHomeSoon); chatObs.observe(chat, { childList: true }); }
    bodyObs = new MutationObserver(syncDock);
    bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    syncHome();
}
function teardown() {
    if (!on) return;
    on = false;
    built.forEach((e) => e.remove());
    built = [];
    document.querySelectorAll('.ts-h-cont').forEach((e) => e.remove());
    chatObs?.disconnect(); bodyObs?.disconnect();
    document.body.classList.remove('ts-h-home', 'ts-h-hero', 'ts-h-tools');
}
const sync = () => (api.settings.skin === 'halo' ? build() : teardown());

export function init(a) {
    if (!a.active) return;
    api = a;
    sync();
    document.addEventListener('ts:skin-changed', sync);
    const onChat = () => { if (on) { syncHero(); syncHomeSoon(); } };
    try {
        a.st.on('CHAT_CHANGED', onChat);
        a.st.on('CHARACTER_EDITED', onChat);
    } catch { /* optional */ }
}
