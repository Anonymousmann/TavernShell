# Rules for any AI working on TavernShell

Paste this file (plus ARCHITECTURE.md and IMPACT_MAP.md) into any AI before asking it to change TavernShell's code.
**Before any change, open IMPACT_MAP.md, find the part you're changing and check everything it lists** (look-alike parts, tokens, states, known traps).
For making a theme only, use THEME_GUIDE.md instead.

## What TavernShell is
A SillyTavern (ST) UI extension that gives ST a modern, phone-first look. ST's own code still does all the work.
The owner is not a coder: they paste code and test on an Android phone (Termux + Chrome). Write for that.

## Hard rules
1. **Never edit SillyTavern's own files.** Only files inside this extension folder.
2. **Reuse, don't copy.** Click or restyle ST's real elements. Never clone ST controls, never remove ST elements from the page (hiding them with CSS is fine).
3. **One door.** Only `core/adapter.js` and the `core/adapter-*.js` files beside it (one per feature, e.g. adapter-tags.js, adapter-backup.js) may use ST's element IDs or internal functions. Everything else calls the adapter. If ST renames something, only the adapter changes.
4. **Classic mode must stay untouched.** Every CSS rule starts with `body.ts-on`. In JS, if `api.active` is false, do nothing. Only exception: the loading screen (core/boot-css.js, ui/boot.js), which runs before TavernShell; it writes an empty file when TavernShell is off.
5. **One colour token = one kind of place.** Use only `var(--ts-<token>)` from `core/tokens.js`. Never reuse a token for a different part (e.g. never use `--ts-user-bubble` for a panel). New part that needs its own colour = add a new token to `core/tokens.js` AND to the token table in THEME_GUIDE.md.
6. **Avatar shapes apply only to avatars** (`img.ts-avatar` inside `.ts-avatar-wrap`). Never mask/clip backgrounds or anything else.
7. **Theme files are data only.** The theme engine accepts known token names with hex / rgb() / px / shape-word / safe SVG path values. Never let a theme inject CSS, URLs or scripts.
8. **Phone first.** 390 px wide screen. Tap targets about 40-44 px. No heavy blur, no external fonts, images or CDNs (fonts bundled inside the extension are fine: skins/one/fonts, owner 2026-11-29).
   **Motion** follows the owner's ux-motion rules: animate only `transform`/`opacity`; press 100-150 ms, menus 150-250 ms, sheets 250-400 ms, never over 500 ms; closing 30-50% faster than opening; menus grow from their trigger; no `@keyframes` on anything the user can reverse; respect `prefers-reduced-motion` (fade only). Exception (owner, 2026-11-21): folding sections may animate height using interpolate-size / ::details-content, 200-300ms, never other layout properties.
9. **ST quirk:** ST puts a transform on `<html>` with zero height, so `position: fixed` with `inset: 0` or `bottom: 0` collapses. Use explicit `top`, `width: 100vw`, `height: 100dvh` instead.
10. **ST's select boxes** are often replaced by a "select2" box placed right after them. Style `#id + .select2-container`, not the hidden `<select>`.

## Files
- `index.js` loads every `ui/*.js` module and its matching `ui/*.css`. A module exports `init(api)`.
- `api.st` = adapter, `api.settings` = saved settings, `api.save()`, `api.themes` = theme engine, `api.active`.
- Body states that change during use: `setState()` from core/state.js (an attribute), never a class (IMPACT_MAP section 7, Speed).
- Modules talk through DOM events: `ts:ready` (built and laid out), `ts:open-hub`, `ts:open-themes`, `ts:open-explore`, `ts:settings-changed` ({key}), `ts:theme-applied`, `ts:gen-retry` / `ts:gen-ok` / `ts:gen-fail` (auto-retry → gen-status).
- CSS variables shared between modules: `--ts-topbar-h`, `--ts-composer-h`, `--ts-safe-top`.

## How to hand over a change
- Send only new or changed code, and say which file and where.
- Bump `"version"` in `manifest.json` for every release.
- Say what the owner should see on the phone when it works.
- Record any decision the owner makes in DECISIONS.md (one line, dated).

## Pushing (owner, 2026-11-24)
- **Push ONCE, after the whole request is done** (all parts built and checked). Never push after each part or each small fix.
- Commit locally as you go if you like; one `git push` at the end. If the chat may end first, save unpushed work to the project as a patch.

## Before handing over a UI change
- Run the real-SillyTavern sandbox: `bash dev/sandbox/setup.sh` once, then `python3 dev/sandbox/smoke.py` (and `smooth.py` for animation/scroll changes). See dev/sandbox/README.md. Add a smoke check for every bug the owner reports.
- Run `python3 dev/ui-check/check.py` (setup in `dev/ui-check/README.md`).
- Fix every FAIL, or add an entry with a reason to `dev/ui-check/allow.json`. Never hand over with FAILs.
- Add `--widths 390,360 --presets all` for a bigger sweep.
