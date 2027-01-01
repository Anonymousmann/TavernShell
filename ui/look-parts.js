// Parts of the One look that need a little DOM. Styles: skins/one/*.css. (Was ui/halo.js.)
// The dock is a row at the TOP LEFT (owner's phone has a dead strip on the right, see skins/one/base.css), the Continue
// card is a full-width cover at the top of home (body[data-ts-h-cover]), the chat portrait has a short line under the name.
//  - body[data-ts-h-home]     : the home screen (ST's welcome panel) is showing
//  - #ts-dock           : bottom dock Home · Characters · Explore · Settings (home screen only)
//  - #ts-spark          : ✦ inside the message box; opens the composer's own action menu as a vertical list
//  - #ts-hero           : the character's portrait at the top of a chat; CSS shrinks it as #chat scrolls
//  - .ts-h-cont         : "Continue" card on home (opens the newest recent chat through ST's own item)
//  - #ts-h-start        : "Start chat" on a character's page (closes the panel = shows that chat)
//  - #ts-h-tools        : ⋯ in the Characters toolbar; shows / hides the rarely used tools (body[data-ts-h-tools])
import { setState, hasState, watchState } from '../core/state.js';
let api = null;
let on = false;         // built
let homeTimer = 0;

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
    setState('h-home', home);
    if (home) { buildContinue(); plainPreviews(); }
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
}
function syncDock() {
    const dock = $('ts-dock');
    if (!dock) return;
    const chars = $('right-nav-panel')?.classList.contains('openDrawer');
    const cur = chars ? 'chars' : hasState('panel-open') ? 'settings' : 'home';
    for (const x of dock.children) x.classList.toggle('on', x.dataset.go === cur);
}

/** Recent chats show "She looks up." instead of "*She looks up.*" (ST's full text stays in the tooltip). */
function plainPreviews() {
    document.querySelectorAll('#chat .recentChat .chatMessage').forEach((m) => {
        if (/[*_`]/.test(m.textContent)) m.textContent = m.textContent.replace(/[*_`]+/g, '').trim();
    });
}

// ---------- "Continue" card on home ----------
function buildContinue() {
    const panel = document.querySelector('#chat .welcomePanel');
    const first = panel?.querySelector('.recentChat:not(.group)');
    const old = panel?.querySelector('.ts-h-cont');
    setState('h-cover', !!(panel && first));
    if (!panel || !first) { old?.remove(); return; }
    const key = first.dataset.file + '|' + first.dataset.avatar;
    if (old && old.dataset.key === key) return;
    old?.remove();
    const name = first.querySelector('.characterName')?.textContent.trim() || '';
    const msg = (first.querySelector('.chatMessage')?.textContent || '').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
    const card = el('button', { type: 'button', class: 'ts-h-cont', 'data-key': key, 'aria-label': `Continue chat with ${name}` });
    const pic = el('span', { class: 'ts-h-cont-pic', 'aria-hidden': 'true' });
    const file = first.dataset.avatar;
    if (file) {
        const url = api.st.avatarFullUrl(file);
        pic.style.backgroundImage = `url("${url}")`;
        const im = new Image();   // its shape, so a wide screen can show the whole picture (skins/one/wide.css --ar)
        im.onload = () => pic.style.setProperty('--ar', Math.min(1.3, Math.max(.5, im.naturalWidth / im.naturalHeight)).toFixed(4));
        im.src = url;
    }
    const tx = el('span', { class: 'ts-h-cont-tx' });
    const k = el('span', { class: 'ts-h-cont-k' }); k.textContent = 'Continue';
    const n = el('span', { class: 'ts-h-cont-n' }); n.textContent = name;
    const p = el('span', { class: 'ts-h-cont-m' }); p.textContent = msg;
    const go = el('span', { class: 'ts-h-cont-go' }); go.textContent = 'Resume ›';
    tx.append(k, n, p, go);
    card.append(pic, tx);
    card.addEventListener('click', () => first.click()); // ST's own recent-chat item opens the chat
    panel.prepend(card);
}

// ---------- Composer ✦ ----------
function buildSpark() {
    const ta = $('send_textarea');
    const plus = $('ts-plus');
    if (!ta || !plus) return;
    const b = el('button', { type: 'button', id: 'ts-spark', 'aria-label': 'Chat actions', 'aria-haspopup': 'true' }, ICON.spark);
    b.addEventListener('click', () => plus.click()); // the composer's own menu (ui/composer.js), shown as a slim list by CSS
    ta.before(b);
}

// ---------- Chat portrait (shrinks on scroll, CSS scroll-driven) ----------
function buildHero() {
    const hero = el('div', { id: 'ts-hero', 'aria-hidden': 'true' },
        '<div class="ts-hero-img"></div><div class="ts-hero-tx"><div class="ts-hero-n"></div><div class="ts-hero-s"></div></div>');
    document.body.append(hero);
    syncHero();
}
function syncHero() {
    const hero = $('ts-hero');
    if (!hero) return;
    let ch = null;
    try { ch = api.st.inChat() ? api.st.getCharacter() : null; } catch { /* ST not ready */ }
    const show = !!(ch && ch.fullUrl);
    setState('h-hero', show);
    if (!show) return;
    const img = hero.firstElementChild;
    const url = `url("${ch.fullUrl}")`;
    if (img.style.backgroundImage !== url) img.style.backgroundImage = url;
    const n = hero.querySelector('.ts-hero-n');
    if (n.textContent !== ch.name) n.textContent = ch.name;
    const line = heroLine();
    const s = hero.querySelector('.ts-hero-s');
    if (s.textContent !== line) s.textContent = line;
}
/** First sentence of the card's creator notes, only when it is short plain text (many cards hold links or HTML there). */
function heroLine() {
    let notes = '';
    try { notes = String(api.st.characterCard()?.notes || ''); } catch { /* ST not ready */ }
    if (/[<>{}]|https?:|www\./i.test(notes)) return '';
    const first = notes.trim().split(/(?<=[.!?])\s|\n/)[0] || '';
    return first.length <= 90 ? first : '';
}

// ---------- Character page + Characters toolbar ----------
function buildCharParts() {
    const avatar = $('avatar_div');
    if (avatar && !$('ts-h-start')) {
        const s = el('button', { type: 'button', id: 'ts-h-start' }, 'Start chat');
        keepFromSt(s);
        s.addEventListener('click', () => api.st.closeAllDrawers());
        avatar.after(s);
    }
    const bar = $('rm_button_bar');
    if (bar && !$('ts-h-tools')) {
        const t = el('button', { type: 'button', id: 'ts-h-tools', 'aria-label': 'More tools', 'aria-expanded': 'false' }, ICON.dots);
        t.addEventListener('click', () => {
            const open = setState('h-tools', !hasState('h-tools'));
            t.setAttribute('aria-expanded', String(open));
        });
        bar.append(t);
    }
}

// ---------- Build ----------
function build() {
    if (on) return;
    on = true;
    buildDock();
    buildSpark();
    buildHero();
    buildCharParts();
    const chat = $('chat');
    // Only #chat's own children (never the whole subtree: streaming fires a change per word).
    if (chat) {
        new MutationObserver(() => {
            // A chat opens from home: leave the home state NOW, before ST scrolls to the newest message. While it was still
            // set, the messages were hidden, there was nothing to scroll, and the chat opened at the top (seen 2026-12-29).
            if (hasState('h-home') && !chat.querySelector('.welcomePanel') && chat.querySelector('.mes')) { syncHome(); syncHero(); }
            else syncHomeSoon();
        }).observe(chat, { childList: true });
    }
    watchState('panel-open', syncDock);
    syncHome();
}
export function init(a) {
    if (!a.active) return;
    api = a;
    build();
    const onChat = () => { if (on) { syncHero(); syncHomeSoon(); } };
    // Names, times and buttons are added to the messages just after ST scrolled to the newest one, so the chat opened
    // ~60px short of the end. Only a small gap is closed: a chat opened at an older message (search, bookmark) stays there.
    const toEnd = () => {
        const c = $('chat');
        const gap = c ? c.scrollHeight - c.clientHeight - c.scrollTop : 0;
        if (on && gap > 1 && gap < 140 && !hasState('h-home')) c.scrollTop = c.scrollHeight;
        return c ? c.scrollTop : 0;
    };
    const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => {
        const at = toEnd();
        setTimeout(() => { if (Math.abs(($('chat')?.scrollTop ?? 0) - at) < 2) toEnd(); }, 450); // late growth; not if you scrolled meanwhile
    }));
    try {
        a.st.on('CHAT_CHANGED', () => { onChat(); settle(); });
        a.st.on('CHARACTER_EDITED', onChat);
    } catch { /* optional */ }
}
