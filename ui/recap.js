// Recap (v0.5.0), "Story so far": an AI-written summary of the open chat, saved in the chat file (chat metadata 'ts_recap')
// and sent to the AI with every reply, so long chats and heavy RPGs keep their thread. Written ONLY when a button is tapped
// (never automatic: the owner's API quota). Event ts:recap (Story tools hub) opens the sheet. Classic mode: nothing.
// Different from ui/memory.js (short pinned facts): other key, other injection id.

const KEY = 'tavernshell_recap';
const MAX = 1500;
const STALE = 10;   // messages added since the recap before "Update" is shown as the main button

const SYSTEM = 'You summarise roleplay chats for the chat\'s own memory. Reply with the summary text only: no title, no preamble, no notes.';

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

function buildPrompt(transcript, old) {
    const rules = 'Write it in neutral third person, past tense, 120 to 220 words. Cover the key events in the order they happened, ' +
        'the relationships and feelings between the characters, and the items, promises and open threads still unresolved. ' +
        'Use the names exactly as in the chat. Do not invent anything that is not in the text. ' +
        'Plain text only: no markdown, no bullet points, no headings.';
    if (old) {
        return `Here is the existing summary of the story so far:\n\n${old}\n\nHere are the newer messages, after that summary:\n\n${transcript}\n\n` +
            `Task: write one updated summary that merges the existing summary with the newer messages. ${rules}`;
    }
    return `Here is a roleplay chat:\n\n${transcript}\n\nTask: write a summary of the story so far. ${rules}`;
}

/** Make the AI's reply plain text: no markdown or bullets, one block, at most MAX chars. */
export function tidy(raw) {
    const paras = String(raw || '').replace(/\r/g, '').replace(/```[\s\S]*?(```|$)/g, ' ').split(/\n\s*\n/).map((para) => {
        const lines = para.split('\n').map((l) => {
            let s = l.trim();
            if (/^[-*_=]{3,}$/.test(s)) return '';
            if (/^#{1,6}\s/.test(s) && s.split(/\s+/).length <= 7) return '';   // a heading line
            if (/^[*_#\s]*(story so far|summary|recap)\s*:?[*_\s]*$/i.test(s)) return '';   // a bare label
            s = s.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, '').replace(/^([-*•+]|\d+[.)])\s+/, '');
            s = s.replace(/(\*\*|__)(.*?)\1/g, '$2').replace(/(\*|_)(\S(?:.*?\S)?)\1/g, '$2').replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
            s = s.replace(/\s+/g, ' ').trim();
            if (s && !/[.!?…"')\]:]$/.test(s)) s += '.';
            return s;
        }).filter(Boolean);
        return lines.join(' ');
    }).filter(Boolean);
    let t = paras.join('\n\n').replace(/^\s*(story so far|summary|recap)\s*:\s*/i, '').trim();
    if (t.length > MAX) {
        t = t.slice(0, MAX);
        const k = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
        t = k > MAX * 0.6 ? t.slice(0, k + 1) : t.replace(/\s+\S*$/, '') + '…';
    }
    return t;
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let openNow = false, busy = false, msgText = '', msgErr = false, delArmed = false, delTimer = 0;

    // ---- the note for the AI ----
    function apply() {
        const r = st.inChat?.() === false ? null : st.recap();
        const on = !!r && r.send !== false;
        st.setInjection(KEY, on ? 'Story so far (summary of earlier events):\n' + r.text : '', 4);
    }
    st.on('CHAT_CHANGED', () => setTimeout(() => { apply(); if (openNow) { msgText = ''; render(); } }, 0));
    st.on('GENERATION_STARTED', apply);
    apply();

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-recap');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Story so far">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Story so far</b><small class="ts-rpg-when"></small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body ts-recap-body"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const body = root.querySelector('.ts-recap-body');
    const when = root.querySelector('.ts-rpg-when');

    function show() {
        if (st.inChat?.() === false) { st.notify('info', 'Open a chat first'); return; }
        msgText = ''; delArmed = false;
        render();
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
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

    function save(r) { st.setRecap(r); apply(); render(); }

    // ---- writing (only from a button tap) ----
    async function write(mode) {   // 'new' | 'update' | 'rewrite'
        if (busy) return;
        if (st.isGenerating()) { msgText = 'Wait for the current reply to finish, then try again.'; msgErr = true; render(); return; }
        const old = st.recap();
        const upd = mode === 'update' && old;
        const tr = st.chatTranscript({ from: upd ? old.upto : 0 });
        if (!tr.text) {
            msgText = upd ? 'Nothing new to add since the last recap.' : 'There is nothing to summarise yet. Chat a little first.';
            msgErr = false; render(); return;
        }
        const cid = st.chatId();
        busy = true; msgText = ''; msgErr = false; render();
        try {
            const raw = await st.writeText({ system: SYSTEM, prompt: buildPrompt(tr.text, upd ? old.text : ''), length: 500 });
            const text = tidy(raw);
            if (st.chatId() !== cid) throw new Error('You switched chats; nothing was saved.');
            if (text.length < 40) throw new Error('The AI sent back too little. Try again.');
            const send = old ? old.send !== false : true;
            msgText = '';
            busy = false;
            save({ text, upto: tr.total, at: new Date().toISOString(), send });
            st.notify('success', 'Recap written');
        } catch (err) {
            busy = false;
            msgText = err?.message && /switched|too little/.test(err.message) ? err.message : 'Could not write the recap. Check the AI connection and try again.';
            msgErr = true;
            st.notify('error', 'Recap not written');
            render();
        }
    }

    function btn(label, icon, cls, fn) {
        const b = el('button', 'ts-recap-btn ' + cls);
        b.type = 'button';
        b.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
        b.querySelector('span').textContent = label;
        b.addEventListener('click', fn);
        return b;
    }

    function render() {
        body.replaceChildren();
        const r = st.recap();
        const total = (st.chatTranscript({ from: 1e9 }).total) || 0;
        when.textContent = r ? `Written ${new Date(r.at).toLocaleDateString()}` : '';
        if (!r) {
            body.append(el('p', 'ts-rpg-empty ts-recap-empty', 'Nothing written yet. A recap is a short summary of what happened so far. The AI reads it every reply, so long chats keep their thread.'));
            const row = el('div', 'ts-recap-row ts-recap-center');
            const b = btn(busy ? 'Writing…' : 'Write recap', 'fa-feather-pointed', 'ts-recap-main' + (busy ? ' ts-busy' : ''), () => write('new'));
            b.disabled = busy;
            row.append(b);
            body.append(row);
            if (msgText && !busy) body.append(el('p', 'ts-recap-msg' + (msgErr ? ' ts-recap-err' : ''), msgText));
            return;
        }
        const p = el('p', 'ts-recap-text', r.text);
        p.tabIndex = 0; p.title = 'Tap to edit';
        p.addEventListener('click', () => {
            if (busy) return;
            const ta = el('textarea', 'ts-recap-edit');
            ta.value = r.text; ta.rows = Math.min(12, Math.max(4, Math.ceil(r.text.length / 38)));
            ta.maxLength = MAX;
            p.replaceWith(ta); ta.focus();
            let done = false;
            const fin = (ok) => {
                if (done) return; done = true;
                const v = ta.value.replace(/[ \t]+\n/g, '\n').trim();
                const cur = st.recap();
                if (ok && v && cur && v !== cur.text) save({ ...cur, text: v.slice(0, MAX) });
                else render();
            };
            ta.addEventListener('blur', () => fin(true));
            ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fin(true); } });
        });
        body.append(p);
        const upto = Math.min(r.upto, total);
        body.append(el('p', 'ts-recap-cover', `Covers ${upto} of ${total} messages`));

        const stale = total - r.upto >= STALE;
        const row = el('div', 'ts-recap-row');
        const upB = btn(busy ? 'Writing…' : 'Update', 'fa-arrows-rotate', (stale ? 'ts-recap-main' : 'ts-recap-sec') + (busy ? ' ts-busy' : ''), () => write('update'));
        const reB = btn('Rewrite', 'fa-pen-nib', 'ts-recap-sec', () => write('rewrite'));
        const delB = btn(delArmed ? 'Sure?' : 'Delete', 'fa-trash-can', 'ts-recap-sec ts-recap-del', () => {
            if (!delArmed) { delArmed = true; clearTimeout(delTimer); delTimer = setTimeout(() => { delArmed = false; if (openNow) render(); }, 3000); render(); return; }
            clearTimeout(delTimer); delArmed = false; msgText = '';
            save(null);
        });
        upB.disabled = reB.disabled = delB.disabled = busy;
        row.append(upB, reB, delB);
        body.append(row);
        if (msgText) body.append(el('p', 'ts-recap-msg' + (msgErr ? ' ts-recap-err' : ''), msgText));

        const sw = el('button', 'ts-recap-sw');
        sw.type = 'button'; sw.setAttribute('role', 'switch');
        const on = r.send !== false;
        sw.setAttribute('aria-checked', String(on));
        sw.append(el('span', 'ts-recap-sw-label', 'Send to the AI with every reply'), el('span', 'ts-recap-sw-track'));
        sw.querySelector('.ts-recap-sw-track').append(el('i'));
        sw.addEventListener('click', () => { const cur = st.recap(); if (cur) save({ ...cur, send: cur.send === false }); });
        body.append(sw);
    }

    document.addEventListener('ts:recap', show);
}
