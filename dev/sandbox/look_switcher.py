#!/usr/bin/env python3
"""Look switcher strip (ui/look-switcher.js): opens from Settings and the + menu, previews live, Done keeps, Undo reverts.
Usage: python3 look_switcher.py [url]   (starts from Original)"""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra else ''))
    if not ok: fails.append(name)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(5000); p.keyboard.press('Escape')
    skin = lambda: p.evaluate("document.body.classList.contains('ts-skin-halo')?'halo':document.body.classList.contains('ts-skin-studio')?'studio':'original'")
    links = lambda: p.evaluate("document.querySelectorAll('link[data-ts^=\"skins/\"]').length")
    p.evaluate("(()=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s.skin='original'})()"); p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(500)
    p.tap('.ts-lk-card[data-skin="original"]'); p.keyboard.press('Escape'); p.wait_for_timeout(800)
    check('starts in Original', skin() == 'original')
    # from Settings
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-hub'))"); p.wait_for_timeout(500)
    p.tap('#ts-hub .ts-hub-row[data-target="look"]'); p.wait_for_timeout(700)
    check('Settings row "Switch look" opens the strip', p.is_visible('#ts-look'))
    p.tap('#ts-look .ts-look-skin[data-skin="halo"]'); p.wait_for_timeout(900)
    check('tap Halo previews it at once', skin() == 'halo' and p.evaluate("document.querySelector('#ts-look .ts-look-skin[data-skin=halo]').getAttribute('aria-checked')") == 'true')
    check('Halo moods shown (3)', p.evaluate("document.querySelectorAll('#ts-look .ts-look-mood').length") == 3)
    p.tap('#ts-look .ts-look-mood[data-mood="iris"]'); p.wait_for_timeout(500)
    check('tap Iris changes the accent', p.evaluate("getComputedStyle(document.body).getPropertyValue('--ts-accent').trim().toLowerCase()") == '#9781ff')
    p.screenshot(path='/tmp/ts-look-halo.png')
    p.tap('#ts-look .ts-look-skin[data-skin="studio"]'); p.wait_for_timeout(900)
    check('tap Studio previews it', skin() == 'studio' and p.evaluate("document.querySelectorAll('#ts-look .ts-look-mood').length") == 3)
    p.screenshot(path='/tmp/ts-look-studio.png')
    p.tap('#ts-look .ts-look-undo'); p.wait_for_timeout(900)
    check('Undo goes back to Original and closes', skin() == 'original' and not p.is_visible('#ts-look'))
    check('Original drops the Studio/Halo stylesheets again', links() == 0, str(links()))
    # Done keeps; from the chat + menu
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    for _ in range(3):
        if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    p.tap('#ts-plus'); p.wait_for_timeout(400)
    check('+ menu has Switch look', p.is_visible('#ts-menu [data-act="look"]'))
    p.tap('#ts-menu [data-act="look"]'); p.wait_for_timeout(700)
    check('strip opens in a chat', p.is_visible('#ts-look'))
    p.tap('#ts-look .ts-look-skin[data-skin="halo"]'); p.wait_for_timeout(900)
    p.tap('#ts-look .ts-look-done'); p.wait_for_timeout(700)
    check('Done keeps Halo and closes the strip', skin() == 'halo' and not p.is_visible('#ts-look') and p.evaluate("SillyTavern.getContext().extensionSettings.TavernShell.skin") == 'halo')
    p.tap('#ts-spark'); p.wait_for_timeout(500)
    check('Halo ✦ menu has Switch look', p.is_visible('#ts-menu [data-act="look"]'))
    p.tap('#ts-menu [data-act="look"]'); p.wait_for_timeout(600); p.screenshot(path='/tmp/ts-look-chat.png')
    p.tap('#ts-look .ts-look-skin[data-skin="original"]'); p.wait_for_timeout(700)
    check('Original shows a "Pick a colour theme" button', p.is_visible('#ts-look .ts-look-themes'))
    p.tap('#ts-look .ts-look-done'); p.wait_for_timeout(500)
    real = [e for e in errs if 'Internal S' not in e and 'ResizeObserver' not in e]
    check('no page errors', not real, '; '.join(real)[:200])
    b.close()
print('\n%d failed' % len(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
