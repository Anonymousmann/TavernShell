# TavernShell UI check (dev only; ST never loads this folder)

Run before handing over any UI change:

    python3 dev/ui-check/check.py

Needs: python3, `pip install playwright`, Google Chrome (`/usr/bin/google-chrome`, or `--chrome PATH`), node (reads core/tokens.js and themes/presets.js), and a sparse SillyTavern clone:

    git clone --depth 1 --filter=blob:none --sparse https://github.com/SillyTavern/SillyTavern
    cd SillyTavern
    git sparse-checkout set --no-cone /public/index.html /public/style.css /public/css/ /public/webfonts/ /public/script.js

Point at it with `--st /path/to/SillyTavern` (or env `ST_PUBLIC`); default guesses: `../st/public`, `../SillyTavern/public`.
Options: `--out DIR` (pages + screenshots, default dev/ui-check/out/), `--widths 390,360`, `--presets all`, `--pages user,ai`, `--no-shots`, `--all`.
Default: 390px, Midnight + one light preset, panels folded and unfolded. Exit code 1 on any FAIL.

`build_pages.py` builds one page per panel (User settings, Extensions with fake extensions, AI response, Advanced formatting, Persona, World Info, API connections, Backgrounds) from ST's real index.html, ST css in ST's order, then ui/*.css, plus the real sliders.js and preset-more.js. Not emulated: select2 (only `#world_editor_select` gets a stand-in), jQuery slide animation.

## Checks (only visible elements inside the open panel)
1. Overflow: page or panel scrollWidth > viewport, or an element's right edge > viewport.
2. Size budget: text inputs/selects <= 32px tall; labelled pills <= 32; icon buttons 28-36; folding headers <= 36; switches exactly 38x22.
3. Crowding: two controls (or a label's text and a control) overlap, or sit < 4px apart on one row.
4. Stubs: selects / text inputs < 120px wide (number inputs excluded).
5. Clipped text: buttons, labels, headers whose text is wider than their box.
6. Alignment: switch right edge within 2px of the row's right edge; label and switch centres within 3px.
7. Rule hygiene (static): 7a every ui/*.css selector starts with `body.ts-on`; 7b no `@keyframes` unless allow-listed; 7c no hex colours in ui/*.css (classic.css exempt); 7d WARN on transitions/animations other than transform/opacity/colours; 7e WARN on ST ids / getElementById outside core/adapter.js; 7f manifest version must exceed the last release (tag, else HEAD) when code changed.

Exceptions go in `allow.json`, each with a reason.
