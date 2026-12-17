// Director (v0.5.0): a secret steering note for the AI's next reply ("Story tools" > Direct, event ts:director).
// Never a chat message. Sent as a system note near the newest messages (api.st.setInjection), saved in the chat file
// (chat metadata 'ts_director' = {text, mode}). Mode 'once' = removed after the reply that used it; 'always' = until cleared.
// A slim "Directing: ..." strip above the message box shows while a note is active. Ideas (ui/ideas.js) can set a note by
// firing ts:director-set {text, mode}. Classic mode: nothing.

const KEY = 'tavernshell_director';
const META = 'ts_director';
const MAX = 400;
const CHIPS = [
    ['Time skip', 'Skip ahead a few hours.'],
    ['Add a twist', 'Add an unexpected twist.'],
    ['Slow down', 'Slow down and stay in the moment.'],
    ['More dialogue', 'Focus on dialogue.'],
    ['More action', 'Focus on action and movement.'],
    ['Raise the stakes', 'Raise the stakes.'],
];

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
const tidy = (s) => String(s || '').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX);

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let note = null;      // { text, mode } or null
    let pending = null;   // the note a running reply is using (cleared when that reply is done, mode 'once')
    let openNow = false;
    let mode = 'once';

    // ---- the note for the AI ----
    const wrap = (n) => `[Director's note: in your ${n.mode === 'always' ? 'replies' : 'next reply'}, make this happen. Never mention, quote or explain this note. ${n.text}]`;
    function apply(type) {
        const skip = type === 'quiet' || type === 'impersonate';
        st.setInjection(KEY, note && !skip ? wrap(note) : '', 1);
    }
    function load() {
        const v = st.chatMeta(META);
        note = v && typeof v.text === 'string' && v.text.trim() ? { text: tidy(v.text), mode: v.mode === 'always' ? 'always' : 'once' } : null;
        pending = null;
        apply(); strip();
    }
    function set(n) {
        note = n && n.text ? n : null;
        st.setChatMeta(META, note);
        apply(); strip();
    }
    st.on('CHAT_CHANGED', () => setTimeout(load, 0));
    st.on('GENERATION_STARTED', (type, _params, dry) => {
        apply(type);
        if (!dry && note && note.mode === 'once' && type !== 'quiet' && type !== 'impersonate') pending = note;
    });
    st.on('GENERATION_ENDED', () => {
        if (pending && pending === note) set(null);   // used up: removed AFTER the reply, never before the prompt is built
        pending = null;
    });
    st.on('GENERATION_STOPPED', () => { pending = null; });   // stopped by the user: keep the note for the next try

    // ---- strip above the message box ----
    const bar = el('div', 'ts-dir-strip');
    bar.id = 'ts-dir';
    bar.hidden = true;
    bar.innerHTML = '<button type="button" class="ts-dir-open"><i class="fa-solid fa-clapperboard"></i><span class="ts-dir-lbl"></span></button>' +
        '<button type="button" class="ts-dir-x" aria-label="Clear direction"><i class="fa-solid fa-xmark"></i></button>';
    const lbl = bar.querySelector('.ts-dir-lbl');
    function place() {
        if (bar.isConnected) return;
        const ooc = document.getElementById('ts-ooc');
        if (ooc) ooc.before(bar); else document.getElementById('send_form')?.before(bar);
    }
    function strip() {
        place();
        const on = !!note && st.inChat() !== false;
        bar.hidden = !on;
        if (!on) return;
        lbl.textContent = `Directing${note.mode === 'always' ? ' (every reply)' : ''}: ${note.text}`;
    }
    bar.querySelector('.ts-dir-open').addEventListener('click', show);
    bar.querySelector('.ts-dir-x').addEventListener('click', () => { set(null); if (openNow) fill(); });

    // ---- sheet ----
    const root = el('div', 'ts-rpg ts-dir');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Direct the story">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Direct the story</b><small class="ts-rpg-when">A secret note. Never shown in the chat.</small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body">
                <textarea class="ts-dir-ta" rows="4" maxlength="${MAX}" placeholder="What should happen next? Only the AI sees this." aria-label="Direction for the AI"></textarea>
                <div class="ts-dir-chips"></div>
                <div class="ts-dir-seg" role="group" aria-label="How long">
                    <button type="button" data-mode="once">Next reply only</button>
                    <button type="button" data-mode="always">Every reply until I clear it</button>
                </div>
                <div class="ts-dir-btns">
                    <button type="button" class="ts-dir-clear">Clear</button>
                    <button type="button" class="ts-dir-save">Save</button>
                    <button type="button" class="ts-dir-go"><i class="fa-solid fa-feather-pointed"></i><span>Save and write reply</span></button>
                </div>
            </div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const ta = root.querySelector('.ts-dir-ta');
    const chips = root.querySelector('.ts-dir-chips');
    const clearBtn = root.querySelector('.ts-dir-clear');
    for (const [name, text] of CHIPS) {
        const b = el('button', 'ts-dir-chip', name);
        b.type = 'button'; b.dataset.text = text;
        chips.append(b);
    }
    chips.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-dir-chip');
        if (!b) return;
        const t = b.dataset.text, cur = ta.value.trim();
        if (!cur) ta.value = t;
        else if (!cur.includes(t)) ta.value = (cur + ' ' + t).slice(0, MAX);
    });
    function setMode(m) {
        mode = m;
        root.querySelectorAll('.ts-dir-seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    }
    root.querySelector('.ts-dir-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
    function fill() {
        ta.value = note ? note.text : '';
        setMode(note ? note.mode : 'once');
        clearBtn.hidden = !note;
    }
    function show() {
        fill();
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow) return;
        openNow = false; root.classList.remove('ts-open');
        let done = false;
        const fin = () => { if (done) return; done = true; if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', fin, { once: true });
        setTimeout(fin, 300);
    }
    function save() { const t = tidy(ta.value); set(t ? { text: t, mode } : null); return !!t; }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    clearBtn.addEventListener('click', () => { set(null); hide(); st.notify('info', 'Direction cleared'); });
    root.querySelector('.ts-dir-save').addEventListener('click', () => { const ok = save(); hide(); st.notify(ok ? 'success' : 'info', ok ? 'Direction saved' : 'Direction cleared'); });
    root.querySelector('.ts-dir-go').addEventListener('click', () => {
        const ok = save();
        hide();
        if (!ok) { st.notify('info', 'Write a direction first'); return; }
        setTimeout(() => { if (!st.replyNow()) st.notify('warning', 'Saved. Wait for the current reply to finish, then send.'); }, 120);
    });

    document.addEventListener('ts:director', show);
    document.addEventListener('ts:director-set', (e) => {
        const t = tidy(e.detail?.text);
        if (!t) return;
        set({ text: t, mode: e.detail?.mode === 'always' ? 'always' : 'once' });
        st.notify('success', 'Direction set');
    });
    load();
}
