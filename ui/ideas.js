// Ideas (v0.5.0): "Story tools" > Ideas (event ts:ideas). The connected AI suggests three ways the story could go next.
// One request each time the sheet opens, plus "More ideas"; never in the background. Nothing is added to the chat.
// "Use as my move" puts the idea in the message box; "Direct it" sends it to the Director (ts:director-set, ui/director.js).
// Classic mode: nothing.

const SYSTEM = 'You suggest story directions for an interactive roleplay. Reply with only a JSON array of exactly 3 strings. No other text.';
const MSGS = 8, CUT = 500, TOTAL = 3500, MAXW = 30;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
const noCode = (s) => String(s || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');

/** The last few messages as "Name: text" lines, newest kept, total length limited. */
export function recent(log) {
    const out = [];
    let sum = 0;
    for (let i = log.length - 1; i >= 0 && out.length < MSGS; i--) {
        const m = log[i];
        if (!m || m.is_system) continue;
        const t = cut(noCode(m.mes), CUT);
        if (!t) continue;
        const line = `${m.name || (m.is_user ? 'User' : 'Character')}: ${t}`;
        if (sum + line.length > TOTAL && out.length) break;
        out.unshift(line.slice(0, TOTAL));
        sum += line.length;
    }
    return out;
}

export function buildPrompt(char, user, lines, avoid) {
    return `Character: ${char}\nThe user's name: ${user}\n\nRecent story:\n${lines.join('\n') || '(just started)'}\n\n` +
        `Suggest exactly 3 different ideas for where the story could go next, as a JSON array of 3 strings.\n` +
        `Kinds: 1 calm, 2 bold, 3 surprising. Each idea is a short action or event of at most 20 words, ` +
        `for example "A stranger knocks, carrying a letter with your name."` +
        (avoid.length ? `\nDo not repeat these: ${avoid.map((a) => `"${a}"`).join('; ')}` : '') +
        `\nReply with the JSON array only.`;
}

/** Ideas out of whatever the AI sent: a JSON array (maybe in code fences or with prose around it), or numbered / bulleted lines. */
export function parseIdeas(raw) {
    let text = String(raw || '').replace(/```(?:json)?/gi, ' ');
    let list = [];
    const a = text.indexOf('['), z = text.lastIndexOf(']');
    if (a >= 0 && z > a) {
        try {
            const v = JSON.parse(text.slice(a, z + 1));
            if (Array.isArray(v)) list = v.map((x) => (typeof x === 'string' ? x : x && (x.idea || x.text || x.event) || ''));
        } catch { /* fall through to lines */ }
    }
    if (!list.length) {
        const q = [...text.matchAll(/"([^"\n]{8,})"/g)].map((m) => m[1]);
        const lines = text.split('\n').map((l) => l.trim()).filter((l) => /^(\d+[.):]|[-*•])\s+/.test(l)).map((l) => l.replace(/^(\d+[.):]|[-*•])\s+/, ''));
        list = lines.length ? lines : q;
    }
    const seen = new Set();
    return list.map((s) => String(s).replace(/^["'“”\s]+|["'“”\s]+$/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim())
        .filter((s) => /[a-z]/i.test(s) && s.split(' ').length >= 3 && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
        .map((s) => { const w = s.split(' '); return w.length > MAXW ? w.slice(0, MAXW).join(' ') + '…' : s; })
        .slice(0, 3);
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let openNow = false, run = 0, shown = [];   // run: a newer request (or closing the sheet) makes an older answer ignored

    const root = el('div', 'ts-rpg ts-ideas');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Ideas">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Ideas</b><small class="ts-rpg-when">Three ways the story could go</small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body ts-ideas-body"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const body = root.querySelector('.ts-ideas-body');

    function show() {
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
        shown = [];
        ask();
    }
    function hide() {
        if (!openNow) return;
        openNow = false; run++; root.classList.remove('ts-open');
        let done = false;
        const fin = () => { if (done) return; done = true; if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', fin, { once: true });
        setTimeout(fin, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    st.on('CHAT_CHANGED', hide);

    function loading() {
        body.replaceChildren(el('p', 'ts-ideas-wait', 'Thinking of ideas…'));
        for (let i = 0; i < 3; i++) body.append(el('div', 'ts-idea-sk'));
    }
    function problem(msg) {
        body.replaceChildren(el('p', 'ts-ideas-msg', msg));
        const b = el('button', 'ts-ideas-btn', 'Try again');
        b.type = 'button';
        b.addEventListener('click', ask);
        body.append(b);
    }
    function cards(list) {
        body.replaceChildren();
        for (const text of list) {
            const c = el('div', 'ts-idea');
            c.append(el('p', 'ts-idea-text', text));
            const row = el('div', 'ts-idea-row');
            const use = el('button', 'ts-idea-use', 'Use as my move');
            const dir = el('button', 'ts-idea-dir', 'Direct it');
            use.type = dir.type = 'button';
            use.addEventListener('click', () => { hide(); st.putInInput(text); });
            dir.addEventListener('click', () => { hide(); document.dispatchEvent(new CustomEvent('ts:director-set', { detail: { text, mode: 'once' } })); });
            row.append(use, dir);
            c.append(row);
            body.append(c);
        }
        const more = el('button', 'ts-ideas-btn ts-ideas-more', 'More ideas');
        more.type = 'button';
        more.addEventListener('click', ask);
        body.append(more);
    }

    async function ask() {
        if (st.inChat() === false) { problem('Open a chat first, then ask for ideas.'); return; }
        if (st.isGenerating()) { problem('Wait for the current reply to finish, then try again.'); return; }
        const me = ++run;
        loading();
        try {
            const lines = recent(st.chatLog());
            const text = await st.writeText({ system: SYSTEM, prompt: buildPrompt(st.charName() || 'the character', st.userName() || 'the user', lines, shown.slice(-6)), length: 300 });
            if (me !== run || !openNow) return;
            const list = parseIdeas(text);
            if (!list.length) throw new Error('junk');
            shown.push(...list);
            cards(list);
        } catch {
            if (me === run && openNow) problem('The AI did not come up with ideas this time. Check the connection and try again.');
        }
    }

    document.addEventListener('ts:ideas', show);
}
