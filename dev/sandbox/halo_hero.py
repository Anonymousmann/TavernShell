#!/usr/bin/env python3
"""Halo chat picture + avatar checks in the real SillyTavern sandbox (390x844, 360 wide, keyboard resize).
Owner bug (2026-12-08): with "character portrait as background" the picture looked broken: a second, differently cropped
copy (the 330px header portrait) popped out as the chat became scrollable, the picture rescaled when the keyboard changed
the window height, and a flat black overlay covered it. Usage: python3 halo_hero.py [http://127.0.0.1:8001]; shots in /tmp/ts-halo/."""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8001'
OUT = '/tmp/ts-halo'; os.makedirs(OUT, exist_ok=True)
res = []
def check(name, ok, info=''):
    ok = bool(ok); res.append(ok); print(('PASS ' if ok else 'FAIL ') + name + (f'  ({info})' if info else ''))
INFO = """(()=>{const r=e=>{const x=document.querySelector(e);if(!x)return null;const b=x.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]};
 const cs=(e,k)=>{const x=document.querySelector(e);return x?getComputedStyle(x)[k]:null};
 return {mes:document.querySelectorAll('#chat .mes').length,pbg:r('#ts-portrait-bg'),pimg:r('#ts-portrait-bg img'),on:document.body.classList.contains('ts-portrait-on'),
  heroImg:cs('#ts-hero .ts-hero-img','display'),heroTx:cs('#ts-hero .ts-hero-tx','display'),ov:cs('#ts-portrait-bg .ts-portrait-overlay','backgroundImage'),
  avBot:r('#chat .mes:not([is_user="true"]) .mesAvatarWrapper .avatar img'),avTop:r('#ts-topbar .ts-tb-avatar img'),
  overflowX:document.documentElement.scrollWidth>innerWidth}})()"""
ADD = """(i)=>{const c=SillyTavern.getContext();c.chat.push({name:i%2?'User':'Charlotte',is_user:i%2==1,is_system:false,mes:'Message '+i+' lorem ipsum dolor sit amet, consectetur adipiscing elit.',send_date:Date.now(),extra:{}});c.addOneMessage(c.chat[c.chat.length-1])}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    for W in (390, 360):
        ctx = b.new_context(viewport={'width': W, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        p = ctx.new_page()
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(4000); p.keyboard.press('Escape')
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap('.ts-lk-card[data-skin="halo"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(400)
        p.evaluate("(()=>{const t=document.getElementById('ts-portrait-toggle');t.checked=true;t.dispatchEvent(new Event('change',{bubbles:true}))})()")
        p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(3000)
        a = p.evaluate(INFO); p.screenshot(path=f'{OUT}/hero_{W}_1.png')
        check(f'{W}: portrait background is on in the Halo chat', a['on'] and a['pbg'][3] >= 844, a['pbg'])
        check(f'{W}: no second header copy of the picture while the background is on', a['heroImg'] == 'none')
        check(f'{W}: overlay is a gradient, not a flat colour', a['ov'] and 'gradient' in a['ov'])
        check(f'{W}: bot avatar in the message is 40px', a['avBot'] and a['avBot'][2] == 40 and a['avBot'][3] == 40, a['avBot'])
        check(f'{W}: top-bar avatar is 44px', a['avTop'] and a['avTop'][2] == 44, a['avTop'])
        check(f'{W}: no sideways overflow', not a['overflowX'])
        n = 0
        for target in (2, 20):
            while n < target - 1:
                n += 1; p.evaluate(ADD, n); p.wait_for_timeout(60)
            p.wait_for_timeout(700)
            c = p.evaluate(INFO); p.screenshot(path=f'{OUT}/hero_{W}_{target}.png')
            check(f'{W}: picture identical at {target} messages', c['pbg'] == a['pbg'] and c['pimg'] == a['pimg'], f"{c['pbg']} {c['pimg']}")
        p.set_viewport_size({'width': W, 'height': 500}); p.wait_for_timeout(600)
        k = p.evaluate(INFO); p.screenshot(path=f'{OUT}/hero_{W}_kb.png')
        check(f'{W}: picture keeps its size when the keyboard shrinks the window', k['pimg'] == a['pimg'] and k['pbg'][3] >= 844, f"{k['pimg']} vs {a['pimg']}")
        # portrait background OFF: the header portrait is the picture and stays 330px tall
        p.set_viewport_size({'width': W, 'height': 844})
        p.evaluate("(()=>{const t=document.getElementById('ts-portrait-toggle');t.checked=false;t.dispatchEvent(new Event('change',{bubbles:true}))})()"); p.wait_for_timeout(600)
        o = p.evaluate(INFO)
        check(f'{W}: with the background off the header portrait shows again', o['heroImg'] == 'block' and not o['on'])
        ctx.close()
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
