// "Write personality" (owner approved 2026-12-03). Many library characters are "private": their creator hid the
// personality, so the card arrives with an empty Personality field. On such a character's page this shows a small card
// with one button. The connected AI reads the rest of the card (description, scenario, first message, examples, notes)
// and writes a personality, which goes into SillyTavern's own Personality field (ST saves it like a typed edit).
// The card then shows the text, an Edit button (opens that box) and Undo, which puts the field back to empty. Works in every skin; Classic mode: nothing.
let api = null;
let card = null, btn = null, msg = null, undo = null;
let out = null, open = null, tag = null;
let busy = false, lastAvatar = null;
const written = new Set(); // characters we wrote for since ST was opened: their card keeps showing the text

const WRITTEN = 'Saved in this character\'s Personality box (in Advanced definitions). This is what it says:';
const SYSTEM = 'You write character card fields for a roleplay app. Reply with the field text only: no title, no preamble, no notes.';

function buildPrompt(c) {
    const part = (label, text, max = 2500) => (text && text.trim() ? `### ${label}\n${text.trim().slice(0, max)}\n\n` : '');
    return `Below is a character card whose "Personality" field is missing (the creator hid it).\n` +
        `Write the missing Personality field for ${c.name}.\n\n` +
        part('Name', c.name) + part('Tags', c.tags) + part('Creator notes', c.notes, 1500) + part('Description', c.description, 4000) +
        part('Scenario', c.scenario) + part('First message', c.first) + part('Example messages', c.examples, 2000) +
        `### Task\nWrite ${c.name}'s personality as it shows in the card above: core traits, how they talk, what they want, ` +
        `what they like and dislike, how they treat {{user}}, and any quirks. Stay true to the card; invent nothing that contradicts it. ` +
        `Write in third person, 120-220 words, plain text (a short paragraph, then a few "Traits: …" style lines if useful). ` +
        `Use {{user}} for the user. Do not repeat the description or retell the scenario.`;
}

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
}

function build() {
    card = el('div', 'ts-pers');
    card.hidden = true;
    const head = el('div', 'ts-pers-head');
    tag = el('span', 'ts-pers-tag', 'Empty');
    head.append(el('span', 'ts-pers-title', 'Personality'), tag);
    out = el('div', 'ts-pers-out');
    out.hidden = true;
    msg = el('div', 'ts-pers-msg', 'This card has no personality. The AI can write one from the rest of the card.');
    const row = el('div', 'ts-pers-row');
    btn = el('button', 'ts-pers-btn');
    btn.type = 'button';
    btn.innerHTML = '<i class="fa-solid fa-feather-pointed"></i><span>Write personality</span>';
    undo = el('button', 'ts-pers-undo', 'Undo');
    undo.type = 'button';
    undo.hidden = true;
    open = el('button', 'ts-pers-undo', 'Edit');
    open.type = 'button';
    open.hidden = true;
    open.addEventListener('click', () => { if (!api.st.openPersonality()) setMsg('Could not open it. Look in Advanced definitions.', true); });
    row.append(btn, open, undo);
    card.append(head, msg, out, row);
    btn.addEventListener('click', write);
    undo.addEventListener('click', () => {
        if (!api.st.setPersonality('')) return;
        written.delete(lastAvatar);
        sync();
        setMsg('Removed. The field is empty again.');
    });
}

const setMsg = (t, err = false) => { msg.textContent = t; msg.classList.toggle('ts-pers-err', err); };

/** Show the card only on an existing character's page whose personality is empty (or right after we wrote one). */
function sync() {
    if (!card) return;
    const c = api.st.characterCard();
    const anchor = api.st.personalityAnchor();
    if (!c || !anchor) { card.hidden = true; return; }
    if (card.nextElementSibling !== anchor) anchor.before(card);
    const text = c.personality.trim();
    const mine = written.has(c.avatar) && !!text; // show what we wrote, as the field holds it now
    if (c.avatar !== lastAvatar || (!mine && !undo.hidden)) { // another character, or the field was cleared
        lastAvatar = c.avatar;
        setMsg('This card has no personality. The AI can write one from the rest of the card.');
    }
    if (mine) setMsg(WRITTEN);
    out.textContent = mine ? text : '';
    tag.textContent = mine ? 'Written by AI' : 'Empty';
    out.hidden = open.hidden = undo.hidden = !mine;
    btn.hidden = mine;
    card.hidden = !!text && !mine;
}

async function write() {
    if (busy) return;
    const c = api.st.characterCard();
    if (!c) return;
    if (api.st.isGenerating()) { setMsg('Wait for the current reply to finish, then try again.', true); return; }
    busy = true;
    btn.disabled = true;
    btn.classList.add('ts-busy');
    btn.querySelector('span').textContent = 'Writing…';
    setMsg(`Asking the AI to read ${c.name}'s card…`);
    try {
        let text = await api.st.writeText({ system: SYSTEM, prompt: buildPrompt(c), length: 500 });
        text = String(text || '').replace(/^\s*(personality\s*:)\s*/i, '').trim();
        const now = api.st.characterCard();
        if (!now || now.avatar !== c.avatar) throw new Error('You switched characters; nothing was changed.');
        if (now.personality.trim()) throw new Error('The field is no longer empty; nothing was changed.');
        if (text.length < 20) throw new Error('The AI sent back an empty answer. Try again.');
        if (!api.st.setPersonality(text)) throw new Error('Could not find the Personality field.');
        written.add(c.avatar);
    } catch (err) {
        setMsg(err?.message ? `Not written: ${err.message}` : 'Not written. Check the AI connection and try again.', true);
    } finally {
        busy = false;
        btn.disabled = false;
        btn.classList.remove('ts-busy');
        btn.querySelector('span').textContent = 'Write personality';
        sync();
    }
}

export function init(a) {
    if (!a.active) return;
    api = a;
    build();
    const later = () => setTimeout(sync, 50);
    for (const k of ['CHAT_CHANGED', 'CHARACTER_EDITED', 'CHARACTER_PAGE_LOADED']) {
        try { a.st.on(k, later); } catch { /* optional event */ }
    }
    try { a.st.watchCharList((shown) => { if (!shown) later(); }); } catch { /* optional */ }
    sync();
}
