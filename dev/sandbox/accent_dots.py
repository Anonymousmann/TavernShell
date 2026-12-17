#!/usr/bin/env python3
"""Portrait accent + typing dots, in a REAL SillyTavern as a phone. Usage: [SKIN=studio|halo] python3 accent_dots.py [url]; shots in /tmp/ts-accent/."""
import os, sys, json
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
OUT = '/tmp/ts-accent'; os.makedirs(OUT, exist_ok=True)
SKIN = os.environ.get('SKIN', 'original')
res = []
def check(n, ok, info=''):
    res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape')
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    acc = lambda: p.evaluate("document.body.style.getPropertyValue('--ts-accent')")
    ev = lambda js: p.evaluate(js)
    pick = lambda name: ev(f"(()=>{{const c=SillyTavern.getContext();const i=c.characters.findIndex(x=>x.name.startsWith({json.dumps(name)}));c.selectCharacterById(i);return i}})()")
    setopt = lambda v: ev(f"(()=>{{SillyTavern.getContext().extensionSettings.TavernShell.portraitAccent={str(v).lower()};document.dispatchEvent(new CustomEvent('ts:settings-changed',{{detail:{{key:'portraitAccent'}}}}))}})()")
    setopt(True)
    check('home: no accent override', acc() == '')
    pick('Charlotte'); p.wait_for_timeout(3500); a1 = acc(); p.screenshot(path=f'{OUT}/{SKIN}-chat-charlotte.png')
    check('chat 1 sets accent', a1.startswith('#'), a1)
    pick('Kael'); p.wait_for_timeout(3500); a2 = acc(); p.screenshot(path=f'{OUT}/{SKIN}-chat-kael.png')
    check('chat 2 has a different accent', a2.startswith('#') and a2 != a1, a2)
    # dots
    ev("SillyTavern.getContext().eventSource.emit(SillyTavern.getContext().eventTypes.GENERATION_STARTED,'normal',{},false)"); p.wait_for_timeout(500)
    st = ev("(()=>{const e=document.querySelector('.ts-gen-status');if(!e||e.hidden)return null;const d=e.querySelector('.ts-gs-dots');return {t:e.querySelector('.ts-gs-text').textContent,dots:getComputedStyle(d).display,ico:getComputedStyle(e.querySelector('.ts-gs-ico')).display,col:getComputedStyle(d.firstElementChild).backgroundColor,anim:getComputedStyle(d.firstElementChild).animationName}})()")
    p.screenshot(path=f'{OUT}/{SKIN}-dots.png')
    check('dots show during generation', st and st['dots'] != 'none' and st['ico'] == 'none' and st['anim'] != 'none', st)
    check('text says "<name> is writing"', st and st['t'].endswith(' is writing'), st and st['t'])
    ev("SillyTavern.getContext().eventSource.emit(SillyTavern.getContext().eventTypes.STREAM_TOKEN_RECEIVED,'Hi')"); p.wait_for_timeout(400)
    check('dots hide when text arrives', ev("(()=>{const e=document.querySelector('.ts-gen-status');return !e||e.hidden||!e.isConnected})()"))
    # off
    setopt(False); p.wait_for_timeout(500)
    check('setting off clears accent', acc() == '')
    pick('Charlotte'); p.wait_for_timeout(3000)
    check('setting off: new chat keeps theme accent', acc() == '')
    setopt(True); p.wait_for_timeout(800)
    check('setting on again applies', acc().startswith('#'), acc())
    # home
    ev("document.querySelector('#ts-menu [data-act=\"close\"]')?.click()") 
    ev("SillyTavern.getContext().closeCurrentChat?.()"); p.wait_for_timeout(2500)
    check('home resets accent', acc() == '', acc())
    p.screenshot(path=f'{OUT}/{SKIN}-home.png')
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)}'); sys.exit(0 if all(res) else 1)
