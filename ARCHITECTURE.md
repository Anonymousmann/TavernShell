# TavernShell — Architecture

A new mobile-first interface for SillyTavern (ST), with its own clearly separated colors, an OOC button and theme import.

## 1. Key decision: an extension, not a fork

| Option | Keeps all ST functions? | Survives ST updates? | Verdict |
|---|---|---|---|
| Rewrite ST's frontend from scratch | No. ST's `public/` has 27,000+ lines in just 3 files, plus dozens of script files | No. ST updates often, and a fork breaks every time | Rejected |
| Fork ST and edit `index.html` / `style.css` | Yes | No. Every `git pull` causes merge conflicts | Rejected |
| **ST UI extension that replaces the visible layer** | **Yes. ST's own code still does all the work** | **Yes. It only reads ST's events and element IDs** | **Chosen** |

How it works: TavernShell hides ST's default layout and draws its own. Every button in the new layout calls ST's real functions (or clicks ST's real hidden buttons). So generation, swipes, World Info, presets, extensions and slash commands all keep working.

How ST's functions are kept, three rules:
1. **Reuse, don't copy.** ST's own buttons, inputs and settings panels stay exactly where ST put them. TavernShell clicks them (send: put text in `#send_textarea`, click `#send_but`) and **restyles ST's real panels in place** as full-screen phone sheets. Nothing is moved or cloned, so every setting keeps working.
2. **Listen, don't patch.** TavernShell reads ST's events (`MESSAGE_RECEIVED`, `CHAT_CHANGED`…) and never edits ST's files.
3. **One door.** Only `core/adapter.js` knows ST's IDs. If an update renames something, one file gets fixed.

Install on Termux (two ways):
- **Git URL (recommended):** put TavernShell in a free GitHub repo, then ST → Extensions → "Install extension" → paste the URL. Updates are one tap.
- **Manual:** copy the `TavernShell` folder into `SillyTavern/data/default-user/extensions/` (folder confirmed in ST's server code; `default-user` is the normal profile name), then reload ST.

## 2. Verified ST hooks (checked in ST's source, Nov 2026)

| Need | ST hook |
|---|---|
| Extension format | `manifest.json` with `display_name`, `loading_order`, `js`, `css`, `hooks.activate` |
| ST data and events | `SillyTavern.getContext()` → `eventSource`, `chat`, `characters`, etc. |
| Events | `MESSAGE_SENT`, `MESSAGE_RECEIVED`, `CHAT_CHANGED`, `GENERATION_STARTED` |
| Input box / send | `#send_textarea`, `#send_but`, `#send_form` |
| Chat area | `#chat`, messages are `.mes` |
| Side panels | `#leftNavDrawerIcon`, `#rightNavDrawerIcon`, `#options_button` |
| System note | `/sys` slash command |

Rule: TavernShell must never edit ST's own files. If ST renames an ID, only `adapter.js` needs fixing.

## 3. Structure chart (real files, v0.1.27)

```
TavernShell (ST extension)
├── manifest.json        version; ST reads it to load the extension
├── index.js             loads every ui/*.js (+ its .css) in order; settings defaults
├── core/
│   ├── adapter.js       the ONLY file that touches ST's ids and functions
│   ├── boot-css.js      loading-screen CSS generator (first screen + #ts-boot overlay)
│   ├── adapter-tags.js  tags + folders half of the adapter (re-exported by adapter.js)
│   ├── adapter-speed.js lighter versions of three slow ST css rules, made in memory (re-exported by adapter.js)
│   ├── state.js         body states as attributes (setState / hasState / watchState); why: IMPACT_MAP section 7
│   ├── sampler-presets.js  Reply style values (Creative/Balanced/Precise/Roleplay), used by reply-styles.js
│   └── tokens.js        every theme colour/size token and its default
├── boot/setup-loading-screen.sh  one-time Termux setup: adds the @import line to ST's data/_css/user.css
├── skins/one/          One (v0.7.0): the three old looks merged. moods.js (8 moods), base.css (shared values, top bar, dock, home), chat.css, parts.css (shared settings parts), explore.css, fonts/
├── themes/
│   ├── theme-engine.js  applies, validates, imports, exports themes
│   └── presets.js       the built-in themes
├── ui/                  one part per file; each X.js has an X.css
│   ├── base.css         shared variables (ease, tap size, radius) + page basics
│   ├── classic.js       Classic-mode switch (normal ST look)
│   ├── skin.js          the One look: loads skins/one, applies the mood, moves old saved looks to it
│   ├── look-parts.js    parts of the look that need DOM: dock, ✦ button, chat portrait, home cover / Continue card, Start chat, ⋯ tools
│   ├── reply-styles.js  Reply style buttons (Creative/Balanced/Precise/Roleplay) on AI response settings; values in core/sampler-presets.js
│   ├── boot.js          keeps the loading-screen file (user/files/ts-boot.css) in step with the look
│   ├── topbar.js        ‹ / people button, avatar + name (opens profile), model, settings
│   ├── chat-view.js     message bubbles, thinking pill, swipes, OOC strips, token counts
│   ├── composer.js      + menu, OOC note, text box, send/stop
│   ├── gen-status.js    reply status pill in the chat: thinking / retrying / failed + Try again
│   ├── auto-retry.js    retries busy AI errors; tells gen-status what happens
│   ├── rpg-mode.js      Is this chat an RPG? (own ```rpg block / RPG tag / RPG words / per-chat switch) → asks the AI for a stats block
│   ├── rpg-hud.js       RPG stats pill + sheet from a ```rpg block in AI replies (hides the raw block)
│   ├── card-check.js    "Check card" (+ menu): AI/model/context/reply length/lorebook/regex/prompt checks with Fix buttons
│   ├── speakers.js      "Name: line" paragraphs → speaker blocks, *italic* paragraphs → narration (display only)
│   ├── prompt-mode.js   Main prompt switch Mine / RPG / Auto (swaps ST's Main + Post-History prompt texts)
│   ├── drawers.js       settings hub sheet, "‹ Back" bars, ST panels restyled, Characters panel
│   ├── portrait-bg.js   character portrait chat background
│   ├── sliders.js       gradient fill on ST's range sliders
│   ├── slider-steps.js  − / + beside every settings slider (One; the owner's phone has a dead strip)
│   ├── preset-more.js   tidy preset rows (extra actions behind a chevron)
│   ├── text-colors.js   Own dialogue / narration colours (+ .css)
│   ├── theme-panel.js   Appearance sheet: presets, editor, import/export, chat options
│   ├── library-tags.js  Library: tag/folder chips bar, card tag button, Tags & folders sheets, slim folder tiles
│   ├── explore.js       Explore: the laptop character library, import into ST
│   ├── home.js          home screen: greeting, Favourites, recent chats, empty states
│   ├── sharp-images.js  sharp WebP copies of character pictures (cards + character page), kept in Cache Storage
│   ├── sharp-worker.js  the image work for sharp-images.js, off the main thread (not in the module list)
│   └── scrollbar.js     thin floating scrollbar
├── dev/sandbox/         real SillyTavern 1.19.1 test sandbox: setup.sh, smoke.py (phone taps), smooth.py (dropped frames)
└── dev/ui-check/        page tests (ST never loads it): check.py, chat_preview.py
```

Docs: AGENTS.md (rules), IMPACT_MAP.md (what else to check), DECISIONS.md (owner's choices, dated),
THEME_GUIDE.md (make a theme), this file (how it fits together).

## 4. Color separation (fixes ST's main color problem)

ST paints most of its UI with about 9 shared variables. For example, `--SmartThemeBorderColor` appears 47 times in `style.css`, so changing one border color changes many unrelated boxes.

TavernShell gives **every part its own token**, prefixed `--ts-`. A token is used in exactly one kind of place. Changing the OOC bubble never touches the user bubble.

## 5. Composer: + menu and OOC note

Layout, top to bottom:
1. **+ button**, on its own row, above the input bar. It opens a menu: Add OOC note, Impersonate, Continue, Regenerate, Attach file, Quick replies (each calls ST's real action through `adapter.js`).
2. **OOC note field** (only when added): gold dashed strip with its own input and an × to remove it.
3. **Message input bar**: textarea + send.

Sending:
- Message only → sent as normal.
- Message + OOC → one message: `message text` + blank line + `(OOC: note)`.
- OOC only → `(OOC: note)` alone.
- Text goes to ST through the real `#send_textarea` + `#send_but`, so it works with every API.
- In chat, the `(OOC: …)` part is shown as a gold strip **inside** the user bubble (or on its own if there is no message text).
- Settings: "OOC format" (default `(OOC: {{text}})`), "Keep OOC note after sending" (default off), "Hide OOC notes from the AI's later context" (default off).
- Limit: some models may still answer the OOC note inside the story. A clear format reduces this but can't fully prevent it.
- The exact way SpicyChat does it is unverified; this copies the idea, not their code.

## 5b. Character portrait background

- New option **"Character portrait"** added beside ST's own backgrounds (inserted into ST's `#bg_menu_content` list).
- Uses the character's **full-size** image from `/characters/<avatar file>` (not ST's small thumbnail, which would look blurry).
- Updates on `CHAT_CHANGED`, so switching character switches the background.
- Drawn as its own layer behind the chat with `object-fit: cover` (fills the space, crops edges, never stretches) and a dark overlay (`bg-overlay` token) so text stays readable.
- **The background never copies the avatar shape.** The avatar shape (`avatar-shape` token: circle, rounded, square, hexagon) applies only to the avatar `<img>` elements. The background layer has no `border-radius` or `clip-path`, and theme files can't target it with shape tokens.
- Setting "Portrait position": top / center (default top, so faces aren't cropped off).

## 5c. Flexible avatar shapes

- Shapes are applied with a **mask** (an invisible stencil laid over the picture) on avatar images only.
- Presets are built-in paths. `custom` lets a theme give any SVG path in a 100×100 box; the engine builds the mask itself and scales it to any avatar size.
- Safety: the engine checks the path with a strict character list before using it, so a theme can't sneak code or links in through this field.
- If the path is broken, the avatar falls back to `circle` and the theme panel shows a warning.

## 5d. "Classic ST" safety switch

- A floating button and a setting turn TavernShell off instantly and show ST's normal interface.
- Also reachable by adding `?classic` to the page address, in case the new UI ever fails to load.
- Reason: if an ST update breaks something, you can keep chatting while it gets fixed.

## 6. History

The original work orders (skeleton → adapter → themes → top bar → chat → composer → drawers → theme panel → polish)
are all built. What changed since, and why, is in DECISIONS.md.

## 7. Safety rules for themes

- Theme files are JSON only. The engine accepts **only** known token names and only these value types: hex color, `rgb()/rgba()`, `px` sizes, or font names from a safe list.
- No CSS, no URLs, no scripts are accepted from theme files. This stops a theme copied from the internet from running code or loading trackers.
- Unknown tokens are ignored with a warning; missing tokens use the default.

## 8. Theme guide for AIs

Moved to THEME_GUIDE.md (one copy only, so the token table can't drift).

## 9. Not included (on purpose)

- Custom background images in themes: blocked for now for speed and safety. Can be added later as a separate local-file setting.
- Rebuilding ST's settings screens: they are moved into new sheets, not rewritten, so nothing gets lost.

- `ui/long-chat.js`: smooth long chats (draws only the newest messages, loads older on scroll). `ui/look-switcher.js` (+ css): mood picker at the bottom, each tap shows at once.
