"""Rain/snow layer (ui/weather.js): off by default, shows only in a chat, rain/snow particle counts, auto from reply words, gone on home.
Usage: python3 weather.py [URL]"""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
ok = 0; total = 0
def check(name, cond, info=''):
    global ok, total; total += 1; ok += bool(cond); print(('PASS ' if cond else 'FAIL ') + name + (f'  ({info})' if info else ''))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    setw = lambda v: p.evaluate("v=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s.weather=v;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'weather'}}))}", v)
    shown = lambda: p.evaluate("(()=>{const l=document.getElementById('ts-weather');return !!l&&l.style.display!=='none'})()")
    setw('off'); p.wait_for_timeout(300)
    check('off: no layer shown', not shown())
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    setw('rain'); p.wait_for_timeout(600)
    check('rain: layer shown in a chat', shown())
    check('rain: 22 drops', p.evaluate("document.querySelectorAll('#ts-weather .ts-weather__drop').length") == 22)
    check('layer below the chat (z 1) and not clickable', p.evaluate("(()=>{const c=getComputedStyle(document.getElementById('ts-weather'));return c.zIndex==='1'&&c.pointerEvents==='none'})()"))
    check('only transform/opacity animate', p.evaluate("document.getElementById('ts-weather').getAnimations({subtree:true}).every(a=>a.effect.getKeyframes().every(k=>Object.keys(k).every(x=>['transform','opacity','offset','easing','composite','computedOffset'].includes(x))))"))
    setw('snow'); p.wait_for_timeout(600)
    check('snow: 28 flakes, no drops', p.evaluate("document.querySelectorAll('#ts-weather .ts-weather__flake').length===28&&!document.querySelector('#ts-weather .ts-weather__drop')"))
    p.screenshot(path='/tmp/ts-weather-snow.png')
    setw('auto'); p.wait_for_timeout(600)
    txt = p.evaluate("document.querySelector('#chat .last_mes .mes_text')?.textContent||''")
    has = any(w in txt.lower() for w in ['rain', 'storm', 'drizzl', 'snow', 'blizzard', 'frost', 'thunder', 'downpour'])
    check('auto: follows the last reply', shown() == has, f'weather words in reply: {has}')
    setw('rain'); p.wait_for_timeout(400)
    p.evaluate("document.querySelector('#options [id=\"option_close_chat\"]:not(.displayNone)')?.click()"); p.wait_for_timeout(2000)
    check('home: layer hidden and paused', not shown() and p.evaluate("document.getElementById('ts-weather').getAnimations({subtree:true}).every(a=>a.playState!=='running')"))
    setw('off')
    check('no page errors', not errs, '; '.join(errs[:2]))
    print(f'{ok}/{total} passed')
    b.close()
