// RPG stats panel (owner 2026-12-06, for the "Wildlands RPG" card, but works for any card that does this).
// When the AI ends its replies with a fenced block like
//     ```rpg
//     HP: 92/100
//     Water: 64/100
//     Words: 6665
//     Ability: Bang | 1 word | invisible air bullet
//     ```
// the raw block is hidden in the chat and its numbers show as a slim pill under the top bar.
// Tap the pill → a sheet with two tabs: Stats (bars, effects, party, bag) and Abilities (tap one to put it in the message box).
// Nothing shows in chats without such a block. ui/rpg-mode.js asks the AI for a block in every RPG chat (2026-12-08);
// any card's keys work (MP/Health/Inventory are renamed to Mana/HP/Bag). All skins; Classic mode: nothing.
import { setState } from '../core/state.js';

// [key, colour/token name, icon, label, other names the AI may use]
import { rpgState } from './rpg-mode.js';

const BARS = [
    ['HP', 'hp', 'fa-heart', 'Health', ['Health', 'Hit points']],
    ['Mana', 'mana', 'fa-wand-sparkles', 'Mana', ['MP', 'Magic', 'Energy', 'Qi', 'Chakra']],
    ['Water', 'water', 'fa-droplet', 'Water'],
    ['Food', 'food', 'fa-drumstick-bite', 'Food'],
    ['Stamina', 'stamina', 'fa-bolt', 'Stamina'],
    ['Sanity', 'sanity', 'fa-brain', 'Sanity'],
    ['XP', 'xp', 'fa-star', 'XP', ['EXP', 'Experience']],
];
const PILL_MAX = 3;                       // bars in the pill: the first 3 the block has, in BARS order (Wildlands: HP Water Food)
const BIG = ['Words', 'Level', 'Rank', 'Gold', 'Kills'];   // big numbers on top of the Stats tab; first one also in the pill
const LIST_KEYS = ['Party', 'Bag', 'Inventory', 'Effects'];
const SCENE = ['Time', 'Location', 'Weather', 'Quest'];   // scene bar chips (v0.4.0); never tiles/bars
const KNOWN = new Set([...BARS.map((b) => b[0]), ...BIG, 'Day', 'Place', 'Name', ...LIST_KEYS, ...SCENE]);
const BAR_VAL = /^\s*-?\d+(\.\d+)?\s*\/\s*\d+/;     // "40/100"
const NUM_VAL = /^\s*-?\d+(\.\d+)?\s*$/;                 // "3"
/** The game's own "current/max" stats (Suspicion, Trust, Oxygen…): drawn as bars like the known ones. */
const customBars = (s) => Object.keys(s).filter((k) => !KNOWN.has(k) && BAR_VAL.test(s[k]));
/** Rename alias keys (MP → Mana, Health → HP, Inventory → Bag) so any card's block lands in the same places. */
function normalize(stats) {
    for (const [key, , , , alias] of BARS) {
        if (stats[key] != null || !alias) continue;
        const hit = alias.find((a) => stats[a] != null);
        if (hit) { stats[key] = stats[hit]; delete stats[hit]; }
    }
    if (stats.Bag == null && stats.Inventory != null) { stats.Bag = stats.Inventory; delete stats.Inventory; }
    for (const [key, aliases] of [['Location', ['Place', 'Where']], ['Quest', ['Goal', 'Objective']]]) {
        if (stats[key] != null) { for (const a of aliases) delete stats[a]; continue; }
        const hit = aliases.find((a) => stats[a] != null);
        if (hit) { stats[key] = stats[hit]; delete stats[hit]; }
    }
    if (stats.Money != null && stats.Gold == null) { stats.Gold = stats.Money; delete stats.Money; }
    return stats;
}
const BLOCK_RE = /```rpg[^\n]*\n([\s\S]*?)(?:```|$)/i;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

/** Parse the text inside ```rpg … ``` into { stats: {key: value}, abilities: [{name, cost, effect}] }. */
export function parseBlock(body) {
    const stats = {}, abilities = [];
    for (const raw of body.split('\n')) {
        const line = raw.trim();
        const m = /^([A-Za-z][\w ]{0,20}?)\s*:\s*(.*)$/.exec(line);
        if (!m) continue;
        const key = m[1].trim(), val = m[2].trim();
        if (/^abilit(y|ies)$/i.test(key)) {
            const [name, cost, ...rest] = val.split('|').map((x) => x.trim());
            if (name) abilities.push({ name, cost: cost || '', effect: rest.join(' | ') });
        } else stats[key[0].toUpperCase() + key.slice(1)] = val;
    }
    return { stats: normalize(stats), abilities };
}

/** "92/100" → [92, 100]; "64" → [64, 100]. */
function nums(v) {
    const m = /(-?\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?/.exec(v || '');
    if (!m) return null;
    const cur = +m[1], max = m[2] ? +m[2] : 100;
    return [cur, max > 0 ? max : 100];
}
const pct = (v) => { const n = nums(v); return n ? Math.max(0, Math.min(100, (n[0] / n[1]) * 100)) : 0; };
const splitList = (v) => (v || '').split(/\s*[|;]\s*/).map((x) => x.trim()).filter((x) => x && !/^none$/i.test(x));

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let data = null, lastText = '', sheetOpen = false, tab = 'stats';

    // ---------- pill ----------
    const pill = el('button', 'ts-rpg-pill');
    pill.type = 'button';
    pill.hidden = true;
    pill.setAttribute('aria-label', 'Show stats and abilities');
    // one row under the top bar: pill first, scene chips after it (v0.4.0)
    const row = el('div', 'ts-rpg-row');
    const scene = el('div', 'ts-scene');
    scene.hidden = true;
    row.append(pill, scene);
    document.body.append(row);

    // ---------- sheet ----------
    const root = el('div', 'ts-rpg');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Stats and abilities">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name"></b><small class="ts-rpg-when"></small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-tabs" role="tablist">
                <button type="button" role="tab" data-tab="stats">Stats</button>
                <button type="button" role="tab" data-tab="abil">Abilities</button>
            </div>
            <div class="ts-rpg-body"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const body = root.querySelector('.ts-rpg-body');

    function open() {
        if (!data) return;
        render();
        root.hidden = false;
        sheetOpen = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function close() {
        if (!sheetOpen) return;
        sheetOpen = false;
        root.classList.remove('ts-open');
        const done = () => { if (!sheetOpen) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    pill.addEventListener('click', open);
    scene.addEventListener('click', open);
    root.querySelector('.ts-rpg-scrim').addEventListener('click', close);
    root.querySelector('.ts-rpg-close').addEventListener('click', close);
    root.querySelectorAll('.ts-rpg-tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    // drag the handle/header down to close
    let y0 = null;
    sheet.addEventListener('touchstart', (e) => {
        if (!e.target.closest('.ts-rpg-handle, .ts-rpg-head')) return;
        y0 = e.touches[0].clientY;
    }, { passive: true });
    sheet.addEventListener('touchend', (e) => {
        if (y0 == null) return;
        if (e.changedTouches[0].clientY - y0 > 70) close();
        y0 = null;
    });

    // ---------- render ----------
    function bar(key, tok, icon, label, s) {
        const row = el('div', `ts-rpg-bar ts-rpg-${tok}`);
        const v = s[key];
        const p = pct(v);
        if (p < 20) row.classList.add('ts-rpg-low');
        row.innerHTML = `<i class="fa-solid ${icon}"></i><span class="ts-rpg-bl"></span><span class="ts-rpg-track"><span class="ts-rpg-fill"></span></span><b class="ts-rpg-bv"></b>`;
        row.querySelector('.ts-rpg-bl').textContent = label;
        row.querySelector('.ts-rpg-fill').style.transform = `scaleX(${p / 100})`;
        row.querySelector('.ts-rpg-bv').textContent = v ?? '—';
        return row;
    }
    function section(title, items, cls) {
        if (!items.length) return null;
        const s = el('div', 'ts-rpg-sec');
        s.append(el('h4', null, title));
        const ul = el('ul', `ts-rpg-list ${cls || ''}`);
        for (const it of items) ul.append(el('li', null, it));
        s.append(ul);
        return s;
    }
    function renderPill() {
        const s = data.stats;
        pill.replaceChildren();
        for (const b of BARS.filter((x) => s[x[0]]).slice(0, PILL_MAX)) {
            const k = b[0];
            const span = el('span', `ts-rpg-pv ts-rpg-${b[1]}`);
            if (pct(s[k]) < 20) span.classList.add('ts-rpg-low');
            span.innerHTML = `<i class="fa-solid ${b[2]}"></i>`;
            span.append(String(nums(s[k])?.[0] ?? s[k]));
            pill.append(span);
        }
        const big = BIG.find((k) => k !== 'Rank' && k !== 'Kills' && s[k]);
        if (big) {
            const w = el('span', 'ts-rpg-pv ts-rpg-words');
            w.innerHTML = `<i class="fa-solid ${{ Words: 'fa-quote-left', Level: 'fa-arrow-up', Gold: 'fa-coins' }[big]}"></i>`;
            w.append(big === 'Level' ? 'Lv ' + s[big] : s[big]);
            pill.append(w);
        }
        // games without HP-style stats: their own bars, then plain numbers, with a short name so they make sense
        const own = [...customBars(s), ...Object.keys(s).filter((k) => !KNOWN.has(k) && NUM_VAL.test(s[k]))];
        for (const k of own.slice(0, Math.max(0, PILL_MAX - pill.childElementCount))) {
            const span = el('span', 'ts-rpg-pv ts-rpg-other');
            span.append(el('small', null, k.length > 9 ? k.slice(0, 8) + '…' : k), String(nums(s[k])?.[0] ?? s[k]));
            pill.append(span);
        }
        if (!pill.childElementCount) pill.append(el('span', 'ts-rpg-pv', 'Status'));
        if (splitList(s.Effects).length) pill.append(el('span', 'ts-rpg-dot'));
    }
    // scene chips: Time · Location · Weather · Quest, whatever the block has (only runs when a new block arrives)
    const weatherIcon = (w) => /snow|blizzard|frost|sleet|hail/i.test(w) ? 'fa-snowflake'
        : /rain|drizzle|shower|storm|thunder|downpour|wet/i.test(w) ? 'fa-cloud-rain'
        : /fog|mist|haze|smoke/i.test(w) ? 'fa-smog'
        : /wind|gale|breez/i.test(w) ? 'fa-wind'
        : /sun|clear|fair|hot|warm|bright/i.test(w) ? 'fa-sun' : 'fa-cloud';
    function renderScene() {
        const s = data.stats;
        const items = [['time', 'fa-clock', s.Time], ['place', 'fa-location-dot', s.Location],
            ['weather', weatherIcon(s.Weather || ''), s.Weather], ['quest', 'fa-flag', s.Quest]].filter((x) => x[2] && !/^(none|n\/a|-+)$/i.test(x[2]));
        scene.replaceChildren();
        for (const [kind, icon, text] of items) {
            const c = el('button', `ts-scene-chip ts-scene-${kind}`);
            c.type = 'button';
            c.innerHTML = `<i class="fa-solid ${icon}"></i>`;
            c.append(el('span', null, text));
            c.title = text;
            scene.append(c);
        }
        scene.hidden = !items.length;
        row.classList.toggle('ts-has-scene', !!items.length);
        scene.scrollLeft = 0;
    }
    function render() {
        const s = data.stats;
        root.querySelector('.ts-rpg-name').textContent = s.Name || 'Status';
        root.querySelector('.ts-rpg-when').textContent = [s.Day && /^\d/.test(s.Day) ? 'Day ' + s.Day : s.Day, s.Location].filter(Boolean).join('  ·  ');
        root.querySelectorAll('.ts-rpg-tabs button').forEach((b) => {
            b.classList.toggle('on', b.dataset.tab === tab);
            b.setAttribute('aria-selected', String(b.dataset.tab === tab));
            if (b.dataset.tab === 'abil') b.textContent = `Abilities${data.abilities.length ? ' · ' + data.abilities.length : ''}`;
        });
        body.replaceChildren();
        if (tab === 'stats') {
            const top = el('div', 'ts-rpg-top');
            // the game's own plain numbers (Clues: 3, Days left: 4) join the big tiles
            const ownNums = Object.keys(s).filter((k) => !KNOWN.has(k) && NUM_VAL.test(s[k])).slice(0, 3);
            for (const k of [...BIG, ...ownNums]) {
                if (!s[k]) continue;
                const c = el('div', 'ts-rpg-big');
                c.append(el('b', null, k === 'Rank' ? s.Rank.split('(')[0].trim() : s[k]), el('small', null, k === 'Words' ? 'Words left' : k));
                top.append(c);
            }
            if (top.childNodes.length) body.append(top);
            const bars = el('div', 'ts-rpg-bars');
            for (const b of BARS) if (s[b[0]] != null) bars.append(bar(b[0], b[1], b[2], b[3], s));
            for (const k of customBars(s)) bars.append(bar(k, 'other', 'fa-chart-simple', k, s));
            body.append(bars);
            const fx = splitList(s.Effects);
            const fxs = section('Effects', fx, 'ts-rpg-chips'); if (fxs) body.append(fxs);
            const party = section('Party', splitList(s.Party)); if (party) body.append(party);
            const bag = section('Bag', (s.Bag || '').split(/\s*[,;|]\s*/).filter(Boolean), 'ts-rpg-chips'); if (bag) body.append(bag);
            // any other keys the card adds
            const drawn = new Set([...customBars(s), ...ownNums]);
            const extra = Object.entries(s).filter(([k]) => !KNOWN.has(k) && !drawn.has(k)).map(([k, v]) => `${k}: ${v}`);
            const ex = section('More', extra); if (ex) body.append(ex);
        } else {
            if (!data.abilities.length) body.append(el('p', 'ts-rpg-empty', 'No abilities yet.'));
            const list = el('div', 'ts-rpg-abils');
            for (const a of data.abilities) {
                const card = el('button', 'ts-rpg-ab');
                card.type = 'button';
                const head = el('div', 'ts-rpg-ab-h');
                head.append(el('b', null, a.name));
                if (a.cost) head.append(el('span', 'ts-rpg-cost', a.cost));
                card.append(head);
                if (a.effect) card.append(el('p', null, a.effect));
                card.addEventListener('click', () => {
                    const word = a.name.replace(/\s*\(.*?\)\s*/g, '').trim();
                    // Word Magic cards (a Words stat): say the word. Other games: an action.
                    if (st.putInInput(data.stats.Words != null ? `"${word}!"` : `*uses ${word}*`)) close();
                });
                list.append(card);
            }
            body.append(list);
            if (data.abilities.length) body.append(el('p', 'ts-rpg-hint', data.stats.Words != null ? 'Tap a word to put it in your message.' : 'Tap one to put it in your message.'));
        }
    }

    // ---------- read the newest block from ST's chat ----------
    function refresh() {
        let found = null;
        if (st.inChat() && rpgState(st).forced !== 'off') {
            const log = st.chatLog();
            for (let i = log.length - 1; i >= 0 && i >= log.length - 40; i--) {
                const m = log[i];
                if (!m || m.is_user || m.is_system) continue;
                const hit = BLOCK_RE.exec(m.mes || '');
                if (hit) { found = hit[1]; break; }
            }
        }
        if (found === lastText && (found != null) === !!data) return;
        lastText = found;
        data = found != null ? parseBlock(found) : null;
        if (data && !Object.keys(data.stats).length && !data.abilities.length) data = null;
        setState('rpg-on', !!data);
        pill.hidden = !data;
        row.hidden = !data;
        if (!data) { close(); return; }
        renderPill();
        renderScene();
        if (sheetOpen) render();
    }

    // ---------- hide the raw block inside messages ----------
    function hideRaw(mes) {
        mes.querySelectorAll('pre:not(.ts-rpg-raw)').forEach((pre) => {
            const code = pre.querySelector('code');
            const cls = code?.className || '';
            const t = (code || pre).textContent || '';
            if (/\blanguage-rpg\b|\brpg\b/.test(cls) || (/^\s*HP\s*:/.test(t) && /\n\s*(Water|Words)\s*:/.test(t))) pre.classList.add('ts-rpg-raw');
        });
    }
    st.forEachMessage((m) => { hideRaw(m); });

    let t = 0;
    const soon = () => { clearTimeout(t); t = setTimeout(refresh, 60); };
    document.addEventListener('ts:rpg-mode', soon);
    for (const ev of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED', 'GENERATION_ENDED', 'CHARACTER_MESSAGE_RENDERED']) st.on(ev, soon);
    // while a reply streams in, keep its raw block hidden (cheap: only the last message, at most every 150 ms)
    let s = 0;
    st.on('STREAM_TOKEN_RECEIVED', () => {
        if (s) return;
        s = setTimeout(() => { s = 0; const last = st.chatEl()?.querySelector('.mes.last_mes'); if (last) hideRaw(last); }, 150);
    });
    refresh();
}
