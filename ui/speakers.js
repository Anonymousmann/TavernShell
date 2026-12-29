// Speaker paragraphs (owner 2026-12-06, "like SpicyChat"). In a rendered message:
//   "Sophie: Help me!"  or  "**Sophie:** Help me!"   → a speaker block: the name as a small label, the line below it
//   "*The scarecrow turns its head…*" (a whole italic paragraph) → a narration block
// Only the display changes; the saved message text stays exactly as written. Option "Give each speaker their own
// paragraph" in Appearance → Chat options (setting speakerSplit, default on). Classic mode: nothing.

const NAME_RE = /^\s*([\p{Lu}\p{Lo}][\p{L}\p{M}'’.\-]*(?:[ ][\p{Lu}\p{Lo}][\p{L}\p{M}'’.\-]*){0,3})\s*[:：]\s+(?=\S)/u;
const NOT_NAMES = new Set(['hp', 'water', 'food', 'stamina', 'sanity', 'words', 'rank', 'day', 'place', 'effects', 'party', 'bag',
    'ability', 'kills', 'name', 'note', 'notes', 'system', 'ooc', 'warning', 'time', 'location', 'status', 'mood', 'goal', 'tip',
    'p.s', 'ps', 'q', 'a', 'edit', 'update', 'reward', 'rewards', 'quest', 'mission', 'result', 'results', 'chapter', 'scene']);

function isNarration(p) {
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let n, any = false;
    while ((n = w.nextNode())) {
        if (!n.nodeValue.trim()) continue;
        any = true;
        if (!n.parentElement.closest('em, i')) return false;
    }
    return any;
}

/** Remove the first `len` characters of p's text (the "Name:" part), dropping elements it empties. */
function cutStart(p, len) {
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = w.nextNode())) nodes.push(n);
    for (const t of nodes) {
        if (len <= 0) break;
        const take = Math.min(len, t.nodeValue.length);
        t.nodeValue = t.nodeValue.slice(take);
        len -= take;
        let e = t.parentElement;
        if (!t.nodeValue) t.remove();
        while (e && e !== p && !e.textContent && !e.querySelector('img')) { const up = e.parentElement; e.remove(); e = up; }
    }
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const on = () => api.settings.speakerSplit !== false;

    function apply(mes) {
        const text = mes.querySelector('.mes_text');
        if (!text) return;
        const me = (st.userName()).trim().toLowerCase();
        for (const p of text.querySelectorAll(':scope > p')) {
            if (p.dataset.tsSpk !== undefined || p.classList.contains('ts-ooc')) continue;
            const m = NAME_RE.exec(p.textContent);
            if (m && !NOT_NAMES.has(m[1].toLowerCase()) && m[1].length <= 30) {
                p.dataset.tsSpk = p.innerHTML;          // original, to put back if the option is turned off
                cutStart(p, m[0].length);
                const label = document.createElement('span');
                label.className = 'ts-spk-name';
                label.textContent = m[1];
                p.prepend(label);
                p.classList.add('ts-say');
                p.classList.toggle('ts-spk-me', !!me && m[1].toLowerCase() === me);
            } else if (isNarration(p)) {
                p.dataset.tsSpk = '';
                p.classList.add('ts-narr');
            }
        }
    }
    function undo(mes) {
        mes.querySelectorAll('.mes_text p[data-ts-spk]').forEach((p) => {
            if (p.classList.contains('ts-say')) p.innerHTML = p.dataset.tsSpk;
            p.classList.remove('ts-say', 'ts-narr', 'ts-spk-me');
            delete p.dataset.tsSpk;
        });
    }

    // ---- Speech colours (setting speakerColours, default off): quoted speech takes the speaker's colour ----
    // Only attributes change (class ts-sc + data-ts-sc="1..8" on each paragraph, CSS does the colouring), never the HTML
    // text, so turning it off restores the message exactly. Colour = chat's main character 1, the persona 2,
    // everyone else 3..8 by a stable hash of the lower-cased name.
    const scOn = () => api.settings.speakerColours === true;
    const norm = (n) => (n || '').trim().toLowerCase();
    const same = (a, b) => !!a && !!b && (a === b || a.startsWith(b + ' ') || b.startsWith(a + ' '));
    function colourOf(name) {
        const n = norm(name);
        if (!n) return 0;
        const c = st.ctx();
        if (same(n, norm(c.name1))) return 2;
        if (!c.groupId && same(n, norm(c.name2))) return 1;
        let h = 5381;
        for (let i = 0; i < n.length; i++) h = ((h * 33) ^ n.charCodeAt(i)) >>> 0;
        return 3 + (h % 6);
    }
    function scTag(el, n) {
        if (n) { el.classList.add('ts-sc'); el.dataset.tsSc = n; } else untag(el);
    }
    function untag(el) { el.classList.remove('ts-sc'); delete el.dataset.tsSc; }
    function colourise(mes) {
        const text = mes.querySelector('.mes_text');
        if (!text) return;
        const own = mes.getAttribute('is_user') === 'true' ? st.ctx().name1 : (mes.getAttribute('ch_name') || mes.querySelector('.ch_name .name_text')?.textContent);
        const base = colourOf(own);
        const ps = text.querySelectorAll(':scope > p');
        if (!ps.length) { scTag(text, base); return; }
        untag(text);
        for (const p of ps) {
            if (p.classList.contains('ts-ooc')) continue;
            const lab = p.querySelector(':scope > .ts-spk-name');
            let name = lab ? lab.textContent : '';
            if (!name) {
                const m = NAME_RE.exec(p.textContent);
                if (m && !NOT_NAMES.has(m[1].toLowerCase()) && m[1].length <= 30) name = m[1];
            }
            scTag(p, name ? colourOf(name) : base);
        }
    }
    function uncolour(mes) {
        mes.querySelectorAll('.mes_text.ts-sc, .mes_text > p.ts-sc').forEach(untag);
    }
    const one = (m) => { if (on()) apply(m); if (scOn()) colourise(m); };
    st.forEachMessage(one);
    // Streaming: ST rewrites the whole text on every token; recolour only the last message, at most every 250 ms.
    let lastRun = 0, timer = 0;
    const stream = () => {
        if (!scOn() || timer) return;
        timer = setTimeout(() => {
            timer = 0; lastRun = Date.now();
            const mes = st.chatEl()?.lastElementChild;
            if (mes?.classList.contains('mes')) colourise(mes);
        }, Math.max(0, 250 - (Date.now() - lastRun)));
    };
    st.on('STREAM_TOKEN_RECEIVED', stream);
    document.addEventListener('ts:settings-changed', (e) => {
        const k = e.detail?.key;
        if (k !== 'speakerSplit' && k !== 'speakerColours') return;
        st.chatEl()?.querySelectorAll('.mes').forEach((m) => {
            if (k === 'speakerSplit') { if (on()) apply(m); else undo(m); }
            if (scOn()) colourise(m); else if (k === 'speakerColours') uncolour(m);
        });
    });
}
