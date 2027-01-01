// Home screen (ST's welcome panel): adds a "Favourites" row of starred characters above Recent Chats.
// Tap a face = open that character. The panel itself stays ST's; home.css only restyles it.

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const chat = st.chatEl();
    if (!chat) return;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function buildFavs() {
        const favs = st.favoriteCharacters();
        const box = el('section', 'ts-favs');
        const head = el('div', 'ts-favs-head');
        const star = el('i', 'fa-solid fa-star ts-sec-ico');
        head.append(star, el('h3', 'ts-favs-title', 'Favourites'));
        if (favs.length) head.append(el('span', 'ts-favs-count', String(favs.length)));
        box.append(head);
        if (!favs.length) {
            const empty = el('div', 'ts-favs-empty');
            const ico = el('span', 'ts-empty-ico');
            ico.append(el('i', 'fa-regular fa-star'));
            const txt = el('span', 'ts-empty-text');
            txt.append(el('span', 'ts-empty-line', 'No favourites yet'), el('span', 'ts-empty-hint', 'Open a character and tap \u2605'));
            empty.append(ico, txt);
            box.append(empty);
            return box;
        }
        const row = el('div', 'ts-favs-row');
        for (const f of favs) {
            const b = el('button', 'ts-fav');
            b.type = 'button';
            b.title = f.name;
            const wrap = el('span', 'ts-avatar-wrap ts-fav-pic');
            const img = el('img', 'ts-avatar');
            img.src = f.thumb;
            img.alt = '';
            img.loading = 'lazy';
            wrap.append(img);
            b.append(wrap, el('span', 'ts-fav-name', String(f.name).split(/\s+/)[0]));
            b.addEventListener('click', () => st.openCharacter(f.id));
            row.append(b);
        }
        box.append(row);
        document.dispatchEvent(new CustomEvent('ts:sharp-scan'));
        return box;
    }

    // "Good evening, <your name>" + a short line, inside ST's header row (logo + version are hidden by CSS).
    function greeting() {
        const h = new Date().getHours();
        const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
        const name = st.getUserName();
        const box = el('div', 'ts-hello');
        box.append(el('div', 'ts-hello-title', name ? `${part}, ${name}` : part), el('div', 'ts-hello-sub', 'Pick up where you left off'));
        return box;
    }

    // "24/11/2026" -> "12:18" today, "Yesterday", "Thu" this week, else "24 Nov". ST's full date stays in the tooltip.
    function shortDates(panel) {
        const now = new Date();
        const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        panel.querySelectorAll('.recentChat .chatDate').forEach((n) => {
            if (n.dataset.tsShort) return;
            n.dataset.tsShort = '1';
            const d = new Date(n.title || '');
            if (isNaN(d)) return;
            const days = Math.round((day(now) - day(d)) / 864e5);
            n.textContent = days <= 0 ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                : days === 1 ? 'Yesterday'
                : days < 7 ? d.toLocaleDateString([], { weekday: 'short' })
                : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
            n.classList.toggle('ts-today', days <= 0);
        });
    }

    function addFavs() {
        chat.querySelectorAll('.welcomePanel').forEach((panel) => {
            shortDates(panel);
            panel.querySelectorAll('.recentChat').forEach((c) => c.classList.toggle('ts-pinned', !!c.querySelector(':scope > .recentChatPinned')));  // CSS hook
            if (panel.querySelector(':scope > .ts-favs')) return;
            const title = panel.querySelector(':scope > .welcomeHeaderTitle');
            if (title && !title.querySelector('.ts-hello')) title.prepend(greeting());
            const before = panel.querySelector(':scope > .welcomeHeader');
            panel.insertBefore(buildFavs(), before || null);
        });
    }

    // SillyTavern moves the chat by however much our bars shrink it, so home could start a little scrolled down.
    document.addEventListener('ts:ready', () => { if (chat.querySelector('.welcomePanel')) chat.scrollTop = 0; }, { once: true });
    new MutationObserver(addFavs).observe(chat, { childList: true });
    addFavs();
}
