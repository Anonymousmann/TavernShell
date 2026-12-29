#!/usr/bin/env python3
"""Explore in a look: screenshots of the grid, filter menu, character sheet, toast, banner and connect screen, plus the
dead-strip check on each. Fake library (lib.test) filled with the sandbox's demo characters (run make_demo.py first).
Usage: SKIN=one WIDTH=390 OUT=/tmp/ts-sandbox/ex [MOOD=daylight] python3 explore_look.py [url]"""
import json, os, re, sys, glob
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
ST = os.environ.get('TS_ST', os.path.expanduser('~/sandbox-st'))
SKIN = os.environ.get('SKIN', 'one'); W = int(os.environ.get('WIDTH', '390')); MOOD = os.environ.get('MOOD', '')
OUT = os.environ.get('OUT', '/tmp/ts-sandbox/ex'); os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get('CHROME') or (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') + ['/usr/bin/google-chrome'])[0]
JS = re.search(r"JS = r'''(.*?)'''", open(os.path.join(HERE, 'dead_strip.py')).read(), re.S).group(1)
NAMES = ['Lirael Voss', 'Kael Riven', 'Noa Kisaragi', 'Desmora Azazel', 'Mira', 'Kanjigai Ibara']
PICS = {n: open(f, 'rb').read() for n in NAMES for f in glob.glob(f'{ST}/data/default-user/characters/{n}*.png')[:1]}
TAGS = ['Fantasy', 'Romance', 'Mystery', 'Sci-Fi', 'Drama', 'Comedy', 'Horror']
items = [{'id': f'c{i}', 'name': NAMES[i % 6], 'creator': 'tester', 'tags': [TAGS[i % 7], TAGS[(i + 2) % 7]], 'blurb': 'b', 'hidden': i % 5 == 2, 'pic': i != 7} for i in range(12)]
CORS = {'Access-Control-Allow-Origin': '*'}

def lib(route):
    u = route.request.url.split('8765', 1)[1]
    js = lambda o: route.fulfill(status=200, content_type='application/json', body=json.dumps(o), headers=CORS)
    if u.startswith('/api/info'): return js({'app': 'tavernshell-library', 'count': 1284, 'tags': [[t, 9] for t in TAGS]})
    if u.startswith('/api/search'): return js({'total': len(items), 'items': items})
    if u.startswith('/api/char/'):
        return js({'id': 'c0', 'name': NAMES[0], 'creator': 'tester', 'tags': TAGS[:4], 'blurb': 'A moon witch who keeps the last lighthouse on a drowned coast.', 'hidden': True, 'pic': True,
                   'data': {'scenario': 'The tide is out for one night only. ' * 6, 'first_mes': '*She does not look up.* "You are late."', 'description': 'Silver hair, violet eyes. ' * 30}})
    i = int(re.search(r'c(\d+)', u).group(1))
    return route.fulfill(status=200, content_type='image/png', body=PICS[NAMES[i % 6]], headers=CORS)

bad = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    p = b.new_context(viewport={'width': W, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('http://lib.test:8765/**', lib)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape')
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-look'))"); p.wait_for_timeout(400)
    if MOOD: p.tap(f'#ts-look [data-mood={MOOD}]'); p.wait_for_timeout(500)
    p.tap('.ts-look-done'); p.wait_for_timeout(1000)
    def look(name):
        p.wait_for_timeout(700); p.screenshot(path=f'{OUT}/{name}.png')
        f = [x for x in p.evaluate(JS) if not x['ok']]
        # the tag row scrolls sideways: a chip under the strip is reached by swiping it along
        f = [x for x in f if not p.evaluate("t => [...document.querySelectorAll('.ts-ex-tags [data-tag]')].some(e => t.includes('\"' + e.dataset.tag + '\"'))", x['name'])]
        print(f"{'PASS' if not f else 'FAIL'} {name}" + ''.join(f"\n      {x['name']} {x['from']}%-{x['to']}%, {x['best']}px usable" for x in f)); bad.extend(f)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-explore'))"); p.wait_for_timeout(900)
    if p.locator('.ts-ex-setup .ts-ex-field').is_visible(): look('setup'); p.fill('.ts-ex-setup .ts-ex-field', 'http://lib.test:8765'); p.tap('.ts-ex-setup .ts-ex-primary')
    else:
        p.tap('.ts-ex-head [aria-label="Change library address"]'); look('setup'); p.fill('.ts-ex-setup .ts-ex-field', 'http://lib.test:8765'); p.tap('.ts-ex-setup .ts-ex-primary')
    p.wait_for_selector('.ts-ex-card', timeout=15000); p.wait_for_timeout(800); look('grid')
    p.tap('.ts-ex-chip-filter'); look('menu'); p.tap('.ts-ex-title')
    p.tap('.ts-ex-card'); p.wait_for_selector('.ts-ex-dname'); look('sheet')
    p.evaluate("document.querySelector('.ts-ex-dscroll').scrollTo(0, 560)"); look('sheet-scrolled')
    p.tap('.ts-ex-dclose'); p.wait_for_timeout(500)
    # Toast and "reply ready" banner, shown by hand (the real ones are tested by explore_import.py and bg_reply.py).
    p.evaluate("""() => { const t = document.createElement('div'); t.className = 'ts-ex-toast is-open';
      t.innerHTML = '<span class="ts-ex-tpic"><span class="ts-avatar-wrap"><img></span><span class="ts-ex-tcheck"><i class="fa-solid fa-check"></i></span></span><span class="ts-ex-ttext"><span class="ts-ex-tname">Lirael Voss</span><span class="ts-ex-tsub">Added to your characters</span></span><button class="ts-ex-tbtn" type="button"><i class="fa-solid fa-comment"></i><span>Chat</span></button><span class="ts-ex-tbar"></span>';
      t.querySelector('img').src = 'http://lib.test:8765/thumb/c0'; document.getElementById('ts-explore').append(t);
      const n = document.createElement('div'); n.className = 'ts-bgr';
      n.innerHTML = '<button type="button" class="ts-bgr-main"><i class="ts-bgr-ico fa-solid fa-clock"></i><span class="ts-bgr-faces"><span class="ts-bgr-face">K</span><span class="ts-bgr-face">M</span></span><span class="ts-bgr-text">2 imports queued</span></button><button type="button" class="ts-bgr-x" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>';
      document.documentElement.append(n); n.style.top = '670px';
      for (const v of ['--ts-accent', '--ts-bot-bubble', '--ts-bot-text', '--ts-font', '--t1-r-btn']) n.style.setProperty(v, getComputedStyle(document.body).getPropertyValue(v)); }""")
    look('toast-banner')
    errors = [e for e in errors if 'Internal S' not in e]
    if errors: print('page errors:', errors[:3])
    b.close()
sys.exit(1 if bad or errors else 0)
