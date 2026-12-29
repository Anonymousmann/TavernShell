# TavernShell theme guide for AIs

Paste this whole file into any AI, then describe the look you want.

**Task:** Create a TavernShell theme. Reply with **only** one JSON object, no other text.

**Format:**
```json
{
  "name": "Theme name",
  "author": "Your name",
  "version": 1,
  "mode": "dark",
  "tokens": {
    "token-name": "#RRGGBB"
  }
}
```

**Rules**
1. `mode` is `"dark"` or `"light"`.
2. Values must be `#RRGGBB`, `#RRGGBBAA`, `rgb(...)` / `rgba(...)`, or a size like `"16px"` (only for `radius-*` and `font-size-*` tokens). Exception: `avatar-shape` takes one of the listed words.
3. Use only the token names below. Leave out any token you don't want to change.
4. Contrast: text tokens must have a contrast ratio of at least 4.5:1 against their own background token (listed in brackets).
5. Keep the three bubbles (bot, user, OOC) clearly different from each other.

**Tokens**

| Token | What it colors | Background it sits on |
|---|---|---|
| `bg` | App background behind everything | — |
| `topbar-bg` | Top bar | — |
| `topbar-text` | Name and icons in top bar | [topbar-bg] |
| `topbar-subtext` | Model name and token count | [topbar-bg] |
| `online` | Green "connected" dot in the top bar | — |
| `chat-bg` | Chat area | — |
| `bot-bubble` | AI message bubble | — |
| `bot-text` | AI message text | [bot-bubble] |
| `bot-name` | AI name above bubble | [chat-bg] |
| `user-bubble` | Your message bubble | — |
| `user-text` | Your message text | [user-bubble] |
| `user-name` | Your name above bubble | [chat-bg] |
| `quote` | "Dialogue in quotes" | [bot-bubble] |
| `em` | *Actions in italics* | [bot-bubble] |
| `msg-actions` | Regenerate / edit / copy icons | [chat-bg] |
| `ooc-bubble` | OOC message bubble | — |
| `ooc-text` | OOC message text | [ooc-bubble] |
| `ooc-border` | OOC bubble dashed border and input border in OOC mode | — |
| `plus-bg` | + button | — |
| `plus-icon` | + icon | [plus-bg] |
| `menu-bg` | + menu panel | — |
| `menu-text` | + menu items | [menu-bg] |
| `chat-bg-to` | Optional. End colour of a chat background gradient (blended from `chat-bg`, top-left to bottom-right-ish, 160deg) | — |
| `bot-bubble-to` | Optional. End colour of an AI bubble gradient (from `bot-bubble`) | — |
| `user-bubble-to` | Optional. End colour of your bubble gradient (from `user-bubble`) | — |
| `send-bg-to` | Optional. End colour of the send button gradient (from `send-bg`) | — |
| `topbar-bg-to` | Optional. End colour of the top bar gradient (from `topbar-bg`) | — |
| `accent-to` | Optional. End colour of accent gradients: filled switches, Edit pill, chosen pills (from `accent`) | — |
| `bg-overlay` | Dark layer over the portrait background, use rgba, e.g. `"rgba(10,12,18,0.72)"` | — |
| `avatar-shape` | Avatar shape. Either a preset word: `"circle"`, `"rounded"`, `"square"`, `"squircle"`, `"leaf"`, `"hexagon"`, `"octagon"`, `"diamond"`, `"star"`, `"heart"`, `"shield"`, `"blob"`. Or `"custom"` and fill `avatar-path`. Never affects the background | — |
| `avatar-path` | Only when `avatar-shape` is `"custom"`: SVG path data drawn in a 100×100 box, e.g. `"M50 0 L100 50 L50 100 L0 50 Z"`. Any shape works (cat ears, crest, flame). Allowed characters: path letters `MLHVCSQTAZ` (any case), numbers, spaces, commas, dots, minus | — |
| `avatar-border` | Outline color drawn around the avatar shape (use `"#00000000"` for none) | — |
| `composer-bg` | Band behind the + button and input bar (hidden when the user picks "see-through") | — |
| `input-bg` | Message input bar | — |
| `input-text` | Typed text | [input-bg] |
| `input-placeholder` | Placeholder text | [input-bg] |
| `input-border` | Input bar border | — |
| `send-bg` | Send button | — |
| `send-icon` | Send arrow | [send-bg] |
| `stop-bg` | Stop-generation button | — |
| `drawer-bg` | Side panels and bottom sheets | — |
| `drawer-text` | Text in panels | [drawer-bg] |
| `drawer-border` | Dividers inside panels | — |
| `field-bg` | Settings inputs and dropdowns | — |
| `field-text` | Text in settings inputs | [field-bg] |
| `accent` | Links, toggles, sliders, selected items | — |
| `danger` | Delete buttons and errors | — |
| `scrollbar` | Scrollbar thumb | — |
| `slider-from` | Left end of the slider fill gradient (sliders fill from the left up to the knob) | [slider-track] |
| `slider-to` | Right end of the slider fill gradient (a lighter or shifted hue of `slider-from`) | [slider-track] |
| `slider-track` | Empty part of a slider bar | [drawer-bg] |
| `slider-thumb` | Slider knob | [slider-track] |
| `hud-bg` | RPG stats pill and stats sheet (shows only in chats whose AI writes a stats block) | — |
| `hud-text` | Text in the RPG stats pill and sheet | [hud-bg] |
| `hud-track` | Empty part of the RPG stat bars | [hud-bg] |
| `hud-hp` | Health bar | [hud-track] |
| `hud-water` | Water bar | [hud-track] |
| `hud-food` | Food bar | [hud-track] |
| `hud-stamina` | Stamina bar | [hud-track] |
| `hud-sanity` | Sanity bar | [hud-track] |
| `hud-mana` | Mana / MP bar (any RPG chat) | [hud-track] |
| `hud-xp` | Experience (XP) bar (any RPG chat) | [hud-track] |
| `hud-other` | A game's own bars (Suspicion, Trust, Oxygen…) | [hud-track] |
| `speech-1` | Quoted speech: Main character of the chat | [bot-bubble] and [user-bubble] |
| `speech-2` | Quoted speech: You (the persona) | [bot-bubble] and [user-bubble] |
| `speech-3` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `speech-4` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `speech-5` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `speech-6` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `speech-7` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `speech-8` | Quoted speech: Other speakers (by name) | [bot-bubble] and [user-bubble] |
| `toast-bg` | Optional. Pop-up notices (errors, warnings, info) at the top (from `menu-bg`) | — |
| `toast-text` | Optional. Text of pop-up notices (from `menu-text`) | [toast-bg] |
| `weather` | Rain drops and snow flakes over the chat (Appearance → Weather) | — |
| `toast-warn` | Warning notices: side bar and icon (errors use `danger`, info/success use `accent`) | [toast-bg] |
| `radius-bubble` | Bubble corner roundness, e.g. `"16px"` | — |
| `radius-control` | Button/input roundness, e.g. `"12px"` | — |
| `font-size-chat` | Chat text size, e.g. `"15px"` | — |

**Gradients (optional).** Six tokens end in `-to` (`chat-bg-to`, `bot-bubble-to`, `user-bubble-to`, `send-bg-to`, `topbar-bg-to`, `accent-to`). Each is the second colour of a gradient that starts at its base token. Leave one out and it equals the base colour, so the part stays flat. Colours are blended in OKLCH so the middle stays vivid, not muddy. Text contrast (rule 4) must hold against **both** ends. Example: `"user-bubble": "#2ee6f2", "user-bubble-to": "#4a86ff"`.

**Example request to the AI:** "Make a TavernShell theme: dark ocean feel, teal accent, warm cream text for the AI, OOC bubble in muted gold."

**Speech colours.** `speech-1`…`speech-8` colour the "quotes" of each speaker (setting speechColors). Rule: the chat's main character always gets `speech-1`, you get `speech-2`, everyone else gets one of `speech-3`…`speech-8` by a stable hash of their name (same name = same colour everywhere). Pick 8 colours that read on both bubble colours.
