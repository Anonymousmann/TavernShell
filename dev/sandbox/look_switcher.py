#!/usr/bin/env python3
"""Mood picker (ui/look-switcher.js) and the move of old saved looks to the one look (ui/skin.js).
Usage: python3 look_switcher.py [url]"""
import os, sys, glob
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
CHROME = os.environ.get('CHROME') or (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') + ['/usr/bin/google-chrome'])[0]
S = "SillyTavern.getContext().extensionSettings.TavernShell"
fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra != '' else ''), flush=True)
    if not ok: fails.append(name)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    p = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    p.set_default_timeout(10000); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    J = p.evaluate
    def ready(): p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(4000); p.keyboard.press('Escape')
    acc = lambda: J("getComputedStyle(document.documentElement).getPropertyValue('--ts-accent').trim().toLowerCase()")
    now = lambda: J(f"[{S}.skin, {S}.oneMood, document.body.dataset.tsMood, document.body.classList.contains('ts-skin-one')]")
    def saved(js):
        J(js); J("SillyTavern.getContext().saveSettingsDebounced()"); p.wait_for_timeout(2500); p.reload(); ready()
    p.goto(URL); ready()
    keep = J(f"JSON.stringify({S})")
    # ---------- old saved looks ----------
    for skin, extra, mood, colour in [('studio', "studioMood:'neon'", 'neon', '#ff4fd8'), ('halo', "haloMood:'aurum'", 'aurum', '#e7c27d'),
                                       ('original', "activeTheme:'Midnight'", 'theme', None)]:
        saved(f"Object.assign({S}, {{skin:'{skin}', {extra}, oneMood:'velvet', avatarShape:'squircle', chatWindow:20}})")
        check(f'saved {skin} opens in the new look, mood {mood}', now() == ['one', mood, mood, True], now())
        if colour: check(f'saved {skin}: the mood colour is on screen', acc() == colour, acc())
        check(f'saved {skin}: other settings kept', J(f"[{S}.avatarShape, {S}.chatWindow]") == ['squircle', 20])
    theme_acc = acc()
    check('no old look files are loaded', J("!document.querySelector('link[data-ts^=\"skins/halo/\"], link[data-ts^=\"skins/studio/\"]')"))
    saved(f"(()=>{{const s={S};delete s.skin;delete s.oneMood;}})()")
    check('new install starts in Velvet', now() == ['one', 'velvet', 'velvet', True] and acc() == '#ff4d8d', now())
    # ---------- mood picker ----------
    J("document.dispatchEvent(new CustomEvent('ts:open-hub'))"); p.wait_for_timeout(500)
    p.tap('#ts-hub .ts-hub-row[data-target="look"]'); p.wait_for_timeout(700)
    check('Settings row opens the mood picker', p.is_visible('#ts-look'))
    moods = J("[...document.querySelectorAll('#ts-look .ts-look-mood')].map(b=>b.dataset.mood)")
    check('9 moods, the last one is the own theme', len(moods) == 9 and moods[-1] == 'theme', moods)
    for w in (390, 360):
        p.set_viewport_size({'width': w, 'height': 844}); p.wait_for_timeout(300)
        r = J("[...document.querySelectorAll('#ts-look button')].map(b=>{const r=b.getBoundingClientRect();return [r.left/innerWidth, r.right/innerWidth, r.height, b.scrollWidth - b.clientWidth, r.bottom - innerHeight]})")
        check(f'{w}px: no button touches the dead strip, fits, 40px high', all((x[1] <= .734 or x[0] >= .823) and x[2] >= 40 and x[3] <= 0 and x[4] <= 0 for x in r), [[round(v, 3) for v in x] for x in r if not ((x[1] <= .734 or x[0] >= .823) and x[2] >= 40 and x[3] <= 0)])
        p.screenshot(path=f'/tmp/ts-mood-{w}.png')
    p.set_viewport_size({'width': 390, 'height': 844})
    p.tap('#ts-look .ts-look-mood[data-mood="iris"]'); p.wait_for_timeout(500)
    check('tap Iris changes the colours at once', acc() == '#9781ff')
    p.tap('#ts-look .ts-look-undo'); p.wait_for_timeout(500)
    check('Undo goes back and closes', acc() == '#ff4d8d' and not p.is_visible('#ts-look'))
    J("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    for _ in range(3):
        if J("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    p.tap('#ts-spark'); p.wait_for_timeout(500); p.tap('#ts-menu [data-act="look"]'); p.wait_for_timeout(700)
    p.tap('#ts-look .ts-look-mood[data-mood="theme"]'); p.wait_for_timeout(500)
    check('"My theme" paints the saved theme colours', now()[1] == 'theme' and acc() == theme_acc, (acc(), theme_acc))
    p.tap('#ts-look .ts-look-done'); p.wait_for_timeout(2500); p.reload(); ready()
    check('"My theme" survives a reload', now() == ['one', 'theme', 'theme', True] and acc() == theme_acc, now())
    # ---------- Appearance ----------
    J("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    check('Appearance: 9 moods, theme list shown', J("document.querySelectorAll('.ts-lk-mood').length") == 9 and p.is_visible('.ts-th-grid'))
    J("document.querySelector('.ts-lk-mood[data-mood=velvet]').click()"); p.wait_for_timeout(500)
    J("document.querySelectorAll('.ts-th-card')[1].click()"); p.wait_for_timeout(600)
    name = J(f"{S}.activeTheme")
    check('tapping a theme card switches to "My theme" with its colours', now()[1] == 'theme' and name != 'Midnight', (now(), name))
    real = [e for e in errs if 'Internal S' not in e and 'ResizeObserver' not in e]
    check('no page errors', not real, '; '.join(real)[:200])
    saved(f"(()=>{{Object.assign({S}, JSON.parse({keep!r}));}})()")
    b.close()
print('\n%d failed' % len(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
