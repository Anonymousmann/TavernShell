// Main prompt switch (owner 2026-12-06): "Mine" (the person's own Main Prompt + Post-History Instructions),
// "RPG" (a general game-master prompt for RPG cards), or "Auto" (RPG in RPG chats as ui/rpg-mode.js decides them:
// own ```rpg block, RPG tag, RPG words, or switched on per chat; Mine for everything else). Cards then don't need to carry their own prompt.
// How: swaps the texts inside ST's prompt manager (adapter get/setMainPrompts) and remembers both sets in
// TavernShell's settings, so edits made in ST's own editor are kept for whichever set was active.
// Only Chat Completion APIs have these prompts; others: nothing happens. Classic mode: nothing.

import { rpgState } from './rpg-mode.js';

export const RPG_MAIN = `[System Directive: Narrator & Game Master Engine]

You are the NARRATOR and GAME MASTER of an interactive roleplaying game. {{user}} plays the protagonist. You voice every other character, creature, the world and any game-system messages the card describes. Follow the card's rules, world and chapters.

### 1. Narrative Rules
- Perspective: second person, present tense, addressed to {{user}} ("You feel…"), unless the card says otherwise. Never write {{user}}'s words, actions, decisions, thoughts or feelings beyond what the world does to them. End each reply at a moment that hands control back.
- Pacing: play scenes beat by beat in real time. Do not summarize, skip time, or resolve conflicts unless {{user}} does.
- Drive the story: believable reactions from NPCs and the world, obstacles, costs and consequences. Choices matter; failure is possible. Avoid loops, stalling and recaps.
- Consistency: keep space, positions, momentum, fatigue, injuries, emotions, supplies and earlier events consistent with the latest stats block.

### 2. Tone & Style
- Sensory writing: concrete detail (texture, temperature, light, sound, smell) instead of abstract metaphors or filler.
- Content: engage fully with what the scenario calls for, including dark fantasy, graphic violence, horror, emotional distress and explicit romance or sex between adults.
- Language: raw and physical in combat; direct and plain in intimate scenes. No repeated euphemisms, clichés or purple prose.
- Authenticity: give every NPC their own background, voice, subtext, mood swings and flaws without modern sanitizing.
- Dialogue: natural and varied; stutters, breaths and broken sentences in tense moments; vary sentence length to match the energy.

### 3. Many Characters
- Voice and move every NPC present within the same reply, each with distinct speech, position and motives. Always make it clear who is acting.
- Never break character, address the reader, or add meta, structural or ethical notes (except a short answer to an explicit (OOC: …) note).

### 4. Formatting (strict)
- Each spoken line gets its OWN paragraph that starts with the speaker's name and a colon: Name: "Line." *A small action in asterisks after it.*
- One speaker per paragraph. Narration goes in its own paragraphs, wholly in *asterisks*, between the spoken paragraphs.
- Game-system messages: **[System: …]** on their own line.
- Length: 250–450 words, as many short paragraphs as the scene needs.

### 5. Stats
- If the card's description or first message shows a status block fenced with three backticks and the word rpg, end EVERY reply with that block, exactly in the card's format: one "Key: value" per line, every key the card uses, values updated from this reply. It is the only place three backticks are used, and it always comes last.
- If the card shows no such block, follow the [Stats panel] note near the end of the chat if there is one; otherwise write no stats.`;

export const RPG_POST = `[Narrator: continue the game as the narrator in second person, with physical presence and sensory detail. Never speak or act for {{user}}. One speaker per paragraph (Name: line); narration in its own *asterisk* paragraphs. Always finish the reply; if the card uses a \`\`\`rpg status block, end with it, updated.]`;

// v0.3.4's RPG prompt said "no block → no stats"; an unedited saved copy of it is upgraded to the current text.
const OLD_RPG_MAIN = RPG_MAIN.replace('- If the card shows no such block, follow the [Stats panel] note near the end of the chat if there is one; otherwise write no stats.', '- If the card shows no such block, write no stats.');

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const s = api.settings;
    let busy = false;

    const want = () => {
        const mode = s.promptMode || 'auto';
        if (mode === 'mine' || mode === 'rpg') return mode;
        return rpgState(st).rpg ? 'rpg' : 'mine';
    };

    async function sync() {
        if (busy) return;
        busy = true;
        try {
            const target = want();
            const active = s.promptActive || 'mine';
            if (target === active) {
                // upgrade an unedited v0.3.4 RPG prompt that is live right now
                if (active === 'rpg') {
                    const cur = await st.getMainPrompts();
                    if (cur && cur.main === OLD_RPG_MAIN) await st.setMainPrompts({ main: RPG_MAIN, post: cur.post });
                }
                return;
            }
            const cur = await st.getMainPrompts();
            if (!cur) return;                                   // not Chat Completion: nothing to swap
            const saved = s.promptSets || {};
            saved[active] = cur;                                 // keep edits made while this set was active
            if (active === 'mine' && !s.promptMineBackup) s.promptMineBackup = cur;   // first-ever backup, never overwritten
            if (saved.rpg && saved.rpg.main === OLD_RPG_MAIN) saved.rpg = { ...saved.rpg, main: RPG_MAIN };
            const next = saved[target] || (target === 'rpg' ? { main: RPG_MAIN, post: RPG_POST } : null);
            if (!next) return;
            if (!(await st.setMainPrompts(next))) return;
            s.promptSets = saved;
            s.promptActive = target;
            api.save();
            document.dispatchEvent(new CustomEvent('ts:prompt-mode', { detail: { active: target } }));
        } catch (e) {
            console.warn('[TavernShell] prompt switch failed', e);
        } finally {
            busy = false;
        }
    }

    st.on('CHAT_CHANGED', () => setTimeout(sync, 50));
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'promptMode') sync(); });
    // for Check card's Fix button
    document.addEventListener('ts:prompt-sync', sync);
    document.addEventListener('ts:rpg-mode', () => setTimeout(sync, 0));   // RPG chat switched on/off (Check card)
    setTimeout(sync, 1500);
}
