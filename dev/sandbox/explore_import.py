#!/usr/bin/env python3
"""Explore import (v0.4.1): after Import, Explore stays open, our toast shows the picture + name,
ST's own "Character Created" toast is hidden, the grid card gets a tick, and Chat opens the character.
Fake library: Playwright answers http://lib.test:8765/* with one test card from the sandbox.
Usage: [SKIN=studio|halo] python3 explore_import.py [http://127.0.0.1:8000]"""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
ST = os.environ.get('TS_ST', '/home/claude/sandbox-st')
OUT = '/tmp/ts-sandbox'; os.makedirs(OUT, exist_ok=True)
CARD = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rpg-test-card.png'), 'rb').read()
NAME = 'Explore Import Test'
results = []
def check(name, ok, info=''):
    ok = bool(ok); results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  ({info})' if info else ''))

def lib(route):
    u = route.request.url.split('8765', 1)[1]
    js = lambda o: route.fulfill(status=200, content_type='application/json', body=json.dumps(o), headers={'Access-Control-Allow-Origin': '*'})
    png = lambda: route.fulfill(status=200, content_type='image/png', body=CARD, headers={'Access-Control-Allow-Origin': '*'})
    if u.startswith('/api/info'): return js({'app': 'tavernshell-library', 'count': 1, 'tags': [['Fantasy', 1]]})
    if u.startswith('/api/search'): return js({'total': 1, 'items': [{'id': 'x1', 'name': NAME, 'creator': 'tester', 'tags': ['Fantasy'], 'blurb': 'b', 'hidden': False, 'pic': True}]})
    if u.startswith('/api/char/'): return js({'id': 'x1', 'name': NAME, 'creator': 'tester', 'tags': ['Fantasy'], 'blurb': 'A test.', 'hidden': False, 'pic': True, 'data': {'scenario': 's', 'first_mes': 'Hi', 'description': 'd'}})
    return png()  # /thumb, /image, /card

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('http://lib.test:8765/**', lib)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    SKIN = os.environ.get('SKIN', 'original')
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    before = p.evaluate("SillyTavern.getContext().characters.length")
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-explore'))"); p.wait_for_timeout(800)
    if p.locator('.ts-ex-setup .ts-ex-field').is_visible():
        p.fill('.ts-ex-setup .ts-ex-field', 'http://lib.test:8765'); p.tap('.ts-ex-setup .ts-ex-primary')
    p.wait_for_selector('.ts-ex-card', timeout=15000); p.wait_for_timeout(500)
    p.tap('.ts-ex-card'); p.wait_for_selector('.ts-ex-dname', timeout=10000); p.wait_for_timeout(500)
    p.tap('.ts-ex-import')
    p.wait_for_function("SillyTavern.getContext().characters.length > %d" % before, timeout=20000); p.wait_for_timeout(800)
    # ST may ask "Import tags?" (its own popup, setting = Ask): the toast must wait for the answer.
    if p.locator('dialog.popup[open]').count():
        check('toast waits while ST asks about tags', not p.locator('.ts-ex-toast.is-open').count())
        p.keyboard.press('Escape')
    p.wait_for_selector('.ts-ex-toast.is-open', timeout=20000); p.wait_for_timeout(450)
    p.screenshot(path=f'{OUT}/explore-toast-{SKIN}.png')
    check('character really imported into ST', p.evaluate("SillyTavern.getContext().characters.length") == before + 1)
    check('toast shows the name', p.inner_text('.ts-ex-tname') == NAME)
    check('toast picture loaded', p.evaluate("(()=>{const i=document.querySelector('.ts-ex-toast img');return !!i&&i.complete&&i.naturalWidth>0})()"))
    check("ST's own success toast is hidden", p.evaluate("[...document.querySelectorAll('#toast-container > .toast-success')].every(t=>getComputedStyle(t).display==='none')"))
    p.wait_for_timeout(800)
    check('Explore stays open after import', p.evaluate("(()=>{const r=document.getElementById('ts-explore');return r&&!r.hidden&&r.classList.contains('is-open')})()"))
    check('back on the grid (sheet closed)', p.evaluate("document.querySelector('.ts-ex-detail').hidden"))
    check('grid card has the tick', p.locator('.ts-ex-card [data-have]').count() == 1)
    want = p.evaluate("document.querySelector('.ts-ex-toast').dataset.avatar")
    p.tap('.ts-ex-tbtn'); p.wait_for_timeout(2500)
    p.screenshot(path=f'{OUT}/explore-chat-{SKIN}.png')
    check('Chat closes Explore', p.evaluate("document.getElementById('ts-explore').hidden"))
    check('Chat opens the imported character', p.evaluate("a=>{const c=SillyTavern.getContext();return c.characterId!==undefined&&c.characters[c.characterId]?.avatar===a}", want), want)
    errors = [e for e in errors if 'Internal S' not in e]  # old sandbox error (no API connected), not ours
    check('no page errors', not errors, '; '.join(errors)[:300])
    b.close()
print(f"{sum(ok for _, ok in results)}/{len(results)} passed")
