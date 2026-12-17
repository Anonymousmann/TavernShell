// Dice (v0.5.0): honest dice for RPG chats. The user rolls, then puts the result in the message so the AI must respect it.
// Event ts:dice opens the sheet. Randomness = crypto.getRandomValues with rejection sampling (no modulo bias).
// Classic mode: nothing.

const KEY = 'tavernshell_dice';
const DICE = [4, 6, 8, 10, 12, 20, 100];
const HIST = 8;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

/** Fair whole number 1..n (n up to 2^32). Rejects values from the uneven top slice instead of using modulo bias. */
export function rollInt(n) {
    const range = 0x100000000;
    const limit = range - (range % n);
    const buf = new Uint32Array(1);
    for (;;) {
        crypto.getRandomValues(buf);
        if (buf[0] < limit) return (buf[0] % n) + 1;
    }
}

/** Do one roll. mode: 'normal' | 'adv' | 'dis' (d20 only, rolls two d20). Pure apart from rollInt. */
export function doRoll(sides, count, bonus, mode, rng = rollInt) {
    const adv = sides === 20 && (mode === 'adv' || mode === 'dis');
    let dice, kept, dropped = null;
    if (adv) {
        const a = rng(20), b = rng(20);
        const pick = mode === 'adv' ? Math.max(a, b) : Math.min(a, b);
        dice = [a, b]; kept = [pick];
        dropped = a === b ? 1 : (a === pick ? 1 : 0); // index of the struck die
    } else {
        dice = []; for (let i = 0; i < count; i++) dice.push(rng(sides));
        kept = dice;
    }
    const sum = kept.reduce((s, x) => s + x, 0);
    const total = sum + bonus;
    const n = adv ? 1 : count;
    const label = (n > 1 ? n : '') + 'd' + sides + (bonus ? (bonus > 0 ? '+' : '-') + Math.abs(bonus) : '') + (adv ? (mode === 'adv' ? ' with advantage' : ' with disadvantage') : '');
    const terms = kept.map(String);
    let sumText = terms.join(' + ');
    if (bonus) sumText += (bonus > 0 ? ' + ' : ' - ') + Math.abs(bonus);
    let line;
    if (adv) line = `${dice.join(' | ')} → ${sumText}`;
    else line = sumText;
    const multi = adv || kept.length > 1 || bonus !== 0;
    const breakdown = multi ? `${line} = ${total}` : String(total);
    const single20 = sides === 20 && kept.length === 1;
    const nat = single20 ? (kept[0] === 20 ? 20 : kept[0] === 1 ? 1 : 0) : 0;
    return { sides, count: n, bonus, mode: adv ? mode : 'normal', dice, dropped, total, label, breakdown, nat, text: `*rolls ${label}: ${breakdown}*` };
}

function load() {
    try {
        const o = JSON.parse(localStorage.getItem(KEY) || '{}');
        return {
            sides: DICE.includes(o.sides) ? o.sides : 20,
            count: Math.min(10, Math.max(1, Number(o.count) || 1)),
            bonus: Math.min(20, Math.max(-20, Number(o.bonus) || 0)),
            mode: ['normal', 'adv', 'dis'].includes(o.mode) ? o.mode : 'normal',
            hist: Array.isArray(o.hist) ? o.hist.filter((h) => h && typeof h.text === 'string').slice(0, HIST) : [],
        };
    } catch { return { sides: 20, count: 1, bonus: 0, mode: 'normal', hist: [] }; }
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const S = load();
    let cur = null;
    let openNow = false;
    const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ignore */ } };

    if (localStorage.getItem('ts_test') === '1') window.__tsDice = { rollInt, doRoll };

    const root = el('div', 'ts-rpg ts-dice');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Dice">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Dice</b><small class="ts-rpg-when">Honest rolls, then into the chat</small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body ts-dice-body">
                <div class="ts-dice-chips" role="radiogroup" aria-label="Die"></div>
                <div class="ts-dice-row"><span>How many</span><div class="ts-dice-step" data-k="count"></div></div>
                <div class="ts-dice-row"><span>Bonus</span><div class="ts-dice-step" data-k="bonus"></div></div>
                <div class="ts-dice-seg" role="radiogroup" aria-label="Advantage" hidden></div>
                <button type="button" class="ts-dice-roll"><i class="fa-solid fa-dice"></i> Roll</button>
                <div class="ts-dice-result" aria-live="polite"></div>
                <div class="ts-dice-acts" hidden>
                    <button type="button" class="ts-dice-add">Add to message</button>
                    <button type="button" class="ts-dice-send">Send</button>
                </div>
                <div class="ts-dice-histhead" hidden><span>Recent rolls</span><button type="button" class="ts-dice-clear">Clear</button></div>
                <div class="ts-dice-hist"></div>
            </div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const chips = root.querySelector('.ts-dice-chips');
    const seg = root.querySelector('.ts-dice-seg');
    const resBox = root.querySelector('.ts-dice-result');
    const acts = root.querySelector('.ts-dice-acts');
    const histBox = root.querySelector('.ts-dice-hist');
    const histHead = root.querySelector('.ts-dice-histhead');

    for (const d of DICE) {
        const b = el('button', 'ts-dice-chip', 'd' + d);
        b.type = 'button'; b.dataset.d = d; b.setAttribute('role', 'radio');
        chips.append(b);
    }
    for (const [v, t] of [['normal', 'Normal'], ['adv', 'Advantage'], ['dis', 'Disadvantage']]) {
        const b = el('button', 'ts-dice-segb', t);
        b.type = 'button'; b.dataset.m = v; b.setAttribute('role', 'radio');
        seg.append(b);
    }
    for (const box of root.querySelectorAll('.ts-dice-step')) {
        const minus = el('button', 'ts-dice-sb', '−'); minus.type = 'button'; minus.setAttribute('aria-label', 'Less');
        const val = el('output', 'ts-dice-sv');
        const plus = el('button', 'ts-dice-sb', '+'); plus.type = 'button'; plus.setAttribute('aria-label', 'More');
        box.append(minus, val, plus);
        const k = box.dataset.k;
        const [lo, hi] = k === 'count' ? [1, 10] : [-20, 20];
        const bump = (n) => { S[k] = Math.min(hi, Math.max(lo, S[k] + n)); persist(); sync(); };
        minus.addEventListener('click', () => bump(-1));
        plus.addEventListener('click', () => bump(1));
    }
    chips.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-dice-chip'); if (!b) return;
        S.sides = Number(b.dataset.d); persist(); sync();
    });
    seg.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-dice-segb'); if (!b) return;
        S.mode = b.dataset.m; persist(); sync();
    });

    function sync() {
        const is20 = S.sides === 20;
        const two = is20 && S.mode !== 'normal';
        for (const b of chips.children) { const on = Number(b.dataset.d) === S.sides; b.classList.toggle('ts-on', on); b.setAttribute('aria-checked', on); }
        for (const b of seg.children) { const on = b.dataset.m === S.mode; b.classList.toggle('ts-on', on); b.setAttribute('aria-checked', on); }
        seg.hidden = !is20;
        const cb = root.querySelector('[data-k=count]');
        cb.parentElement.classList.toggle('ts-dim', two);
        cb.querySelectorAll('button').forEach((b) => { b.disabled = two; });
        cb.querySelector('output').textContent = two ? '1' : S.count;
        const bb = root.querySelector('[data-k=bonus]');
        bb.querySelector('output').textContent = S.bonus > 0 ? '+' + S.bonus : S.bonus < 0 ? '−' + Math.abs(S.bonus) : '0';
        bb.children[0].disabled = S.bonus <= -20; bb.children[2].disabled = S.bonus >= 20;
        cb.children[0].disabled = two || S.count <= 1; cb.children[2].disabled = two || S.count >= 10;
    }

    function renderResult(animate) {
        resBox.replaceChildren();
        resBox.className = 'ts-dice-result';
        acts.hidden = !cur;
        if (!cur) { resBox.append(el('p', 'ts-rpg-empty', 'Pick a die and tap Roll.')); return; }
        const r = cur;
        if (r.nat === 20) resBox.classList.add('ts-nat20');
        if (r.nat === 1) resBox.classList.add('ts-nat1');
        if (r.nat) resBox.append(el('div', 'ts-dice-nat', r.nat === 20 ? 'Natural 20' : 'Natural 1'));
        const big = el('div', 'ts-dice-total', String(r.total)); big.dataset.total = r.total;
        resBox.append(big);
        const small = el('div', 'ts-dice-what', r.label);
        resBox.append(small);
        const bd = el('div', 'ts-dice-break');
        if (r.mode !== 'normal') {
            r.dice.forEach((x, i) => {
                const s = el('span', i === r.dropped ? 'ts-dice-drop' : 'ts-dice-keep', String(x));
                bd.append(s); if (i === 0) bd.append(document.createTextNode(' | '));
            });
            bd.append(document.createTextNode(' → ' + r.breakdown.split('→ ')[1]));
        } else bd.textContent = r.breakdown;
        resBox.append(bd);
        if (animate) { void resBox.offsetWidth; resBox.classList.add('ts-pop'); }
    }

    function renderHist() {
        histBox.replaceChildren();
        histHead.hidden = !S.hist.length;
        for (const h of S.hist) {
            const row = el('div', 'ts-dice-hrow');
            row.append(el('span', 'ts-dice-hl', h.label), el('b', 'ts-dice-ht', String(h.total)));
            histBox.append(row);
        }
    }

    root.querySelector('.ts-dice-roll').addEventListener('click', () => {
        cur = doRoll(S.sides, S.count, S.bonus, S.mode);
        S.hist.unshift({ label: cur.label, total: cur.total, text: cur.text });
        S.hist.length = Math.min(S.hist.length, HIST);
        persist(); renderResult(true); renderHist();
    });
    root.querySelector('.ts-dice-clear').addEventListener('click', () => { S.hist = []; persist(); renderHist(); });
    root.querySelector('.ts-dice-add').addEventListener('click', () => {
        if (!cur) return;
        st.appendToComposer(cur.text);
        hide();
    });
    root.querySelector('.ts-dice-send').addEventListener('click', () => {
        if (!cur) return;
        const full = st.appendToComposer(cur.text);
        if (full != null) st.sendMessage(full);
        hide();
    });

    function show() {
        sync(); renderResult(false); renderHist();
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow) return;
        openNow = false; root.classList.remove('ts-open');
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openNow) hide(); });
    document.addEventListener('ts:dice', show);
}
