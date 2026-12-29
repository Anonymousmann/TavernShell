// RPG chats get the stats panel automatically (owner 2026-12-08: "make the AI automatically set the buffs/stats panel
// for RPGs only"). Before this, only cards that carry their own ```rpg block (Wildlands) had it.
// 1) Decide if the open chat is an RPG:
//      - the card has its own ```rpg block                → yes ("native": the card's own format is used)
//      - a card tag like RPG / Text adventure / LitRPG    → yes
//      - the card text says RPG / text adventure / game master, or uses 2+ game words (HP: 100, inventory, level up…)
//      - per chat, the person can force it on or off (Check card → "RPG chat"); saved in the chat file.
// 2) For RPG chats WITHOUT their own block, add a short note just above the newest messages telling the AI to end
//    every reply with a ```rpg block it designs for that world (ui/rpg-hud.js then shows it as the panel).
// Other modules ask rpgState() (prompt-mode: Auto picks the RPG prompt; rpg-hud: hides the panel when forced off).
// Group chats: off unless forced on. Classic mode: nothing.
import { setState } from '../core/state.js';

const KEY = 'tavernshell_rpg_stats';
const META = 'ts_rpg';      // chat metadata: 'on' | 'off' | absent (= auto)

const OWN_BLOCK = /```rpg/i;
const TAG_RE = /^(rpg|rpgs|rpg[ -]?(style|game|bot|card|scenario|adventure)|text[ -]?(adventure|rpg|game)|adventure[ -]?(game|rpg)|litrpg|lit ?rpg|game ?master|dungeon ?master|dungeon ?crawler|d&d|dnd|dungeons (and|&) dragons|tabletop|ttrpg|jrpg|survival[ -]?(rpg|game)|isekai[ -]?rpg)$/i;
const STRONG = [
    [/\bt?t?rpg\b|role[- ]?playing game/i, 'RPG'],
    [/\btext[- ]based (adventure|game|rpg)|\btext adventure\b|\binteractive (adventure|fiction game)\b/i, 'text adventure'],
    [/\b(game ?master|dungeon ?master)\b/i, 'game master'],
];
const WEAK = [
    [/\b(HP|MP|Mana|XP|EXP|Stamina|Health)\s*[:=]?\s*\d+/i, 'stat numbers'],
    [/\binventory\b/i, 'inventory'],
    [/\blevel(s|ed)?[ -]up\b|\bexperience points\b/i, 'level up'],
    [/\b(status|stats?) (window|screen|block|panel|sheet|bar)s?\b/i, 'status window'],
    [/\b(skill points|skill tree|ability points)\b/i, 'skill points'],
    [/\b(dice|d20|roll(s|ed)? (a|for))\b/i, 'dice'],
    [/\bquests?\b/i, 'quests'],
    [/\b(hit points|health points|mana points)\b/i, 'hit points'],
];

export const STATS_NOTE = `[Stats panel. This overrides any earlier rule against stats, status lines or three backticks.]
This chat is a role-playing game. End EVERY reply with {{user}}'s status block as the very last thing: fenced with three backticks and the word rpg, one "Key: value" per line, nothing after it, never mentioned in the story.
If an earlier reply has a block, keep exactly its keys and update the values from what happened in this reply. If there is none yet, design one that fits THIS game. The example below is for a fantasy adventure; it is a shape, not a list to copy. Use the card's own stats, money, ranks and resources when it has them, and keep only keys that matter here: a mystery might track Clues and Suspicion instead of HP, a romance game Affection, a heist Alert level. Keep HP only if {{user}} can be hurt.
\`\`\`rpg
Name: {{user}}
HP: 100/100
Mana: 40/40
Stamina: 80/100
Level: 1
XP: 0/100
Gold: 25
Day: 1
Time: dusk
Location: where {{user}} is now
Weather: light rain
Quest: current goal
Effects: none
Party: Name — attitude to {{user}} | Name — attitude
Bag: item, item, item
Ability: Name | cost | what it does
\`\`\`
Rules: Time, Location, Weather and Quest are optional scene lines (short, a few words each): include them when they matter and change them with the story. Anything that fills up or runs out is a bar written "current/max" (e.g. Suspicion: 20/100); one "Ability:" line per skill or spell {{user}} really has; values change only when the story gives a reason (damage, rest, spending, loot, learning).`;

/** Is the open chat an RPG? → { rpg, native, why, forced } */
export function rpgState(st) {
    const forced = st.inChat() ? st.chatMeta(META) : undefined;
    const info = st.inChat() ? st.cardRpgInfo() : null;
    const native = !!info && OWN_BLOCK.test(info.text);
    if (forced === 'off') return { rpg: false, native, why: 'turned off for this chat', forced };
    if (forced === 'on') return { rpg: true, native, why: 'turned on for this chat', forced };
    if (!info) return { rpg: false, native: false, why: st.inChat() ? 'group chat' : 'no chat', forced };
    if (native) return { rpg: true, native, why: 'the card has its own stats block', forced };
    const tag = info.tags.find((t) => TAG_RE.test(t));
    if (tag) return { rpg: true, native, why: `card tag "${tag}"`, forced };
    const strong = STRONG.find(([re]) => re.test(info.text));
    if (strong) return { rpg: true, native, why: `the card says "${strong[1]}"`, forced };
    const weak = WEAK.filter(([re]) => re.test(info.text)).map(([, n]) => n);
    if (weak.length >= 2) return { rpg: true, native, why: `game words in the card: ${weak.slice(0, 3).join(', ')}`, forced };
    return { rpg: false, native, why: weak.length ? `only one game word (${weak[0]})` : 'no RPG signs in the card', forced };
}

/** Force this chat on/off, or back to automatic (null). */
export function setRpgChat(st, value) {
    st.setChatMeta(META, value);
    document.dispatchEvent(new CustomEvent('ts:rpg-mode'));
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    function apply() {
        const s = rpgState(st);
        // set every time: ST empties all such notes when a chat opens (clearChat)
        st.setInjection(KEY, s.rpg && !s.native ? STATS_NOTE : '', 1);
        setState('rpg-chat', s.rpg);
    }
    st.on('CHAT_CHANGED', () => setTimeout(apply, 0));
    // card edited (tags/description) while its chat is open
    st.on('CHARACTER_EDITED', () => setTimeout(apply, 0));
    document.addEventListener('ts:rpg-mode', apply);
    // and right before every generation, so a missed event can never send the wrong note
    st.on('GENERATION_STARTED', apply);
    apply();
}
