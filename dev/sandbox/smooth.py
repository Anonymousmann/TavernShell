#!/usr/bin/env python3
"""Smoothness check in the real SillyTavern sandbox, CPU slowed 4× (≈ mid-range phone).
Counts dropped frames (>34 ms) while opening Characters, scrolling the cards, opening a character page, going back.
Usage: python3 smooth.py [url]"""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
MEASURE = """(ms)=>new Promise(r=>{const t=[];let last=performance.now();const end=last+ms;
 function f(now){t.push(now-last);last=now;if(now<end)requestAnimationFrame(f);else r(t)}requestAnimationFrame(f)})"""
def report(name, frames):
    bad = [round(x) for x in frames if x > 34]
    print(f'{name:32s} frames {len(frames):3d}  slow {len(bad):2d}  worst {round(max(frames)) if frames else 0} ms')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(6000)
    p.keyboard.press('Escape')
    skin = os.environ.get('SKIN', 'original')  # SKIN=studio|halo python3 smooth.py → measure that skin
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{skin}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
    print('skin:', skin)
    cdp = ctx.new_cdp_session(p); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    def run(name, action, ms=900):
        h = p.evaluate_handle(MEASURE, ms); action(); report(name, h.json_value())
    run('open Characters', lambda: p.tap('#ts-dock [data-go="chars"]' if skin == 'halo' else '#ts-tb-menu'))  # Halo: the dock
    run('scroll cards', lambda: p.evaluate("(()=>{const l=document.getElementById('rm_print_characters_block');let y=0;const i=setInterval(()=>{l.scrollTop=(y+=40);if(y>1200)clearInterval(i)},16)})()"), 1200)
    run('open a character', lambda: p.locator('#rm_print_characters_block .character_select .ch_name').first.tap(), 1500)
    run('back to the list', lambda: p.tap('#ts-tb-menu'))
    run('close panel', lambda: p.tap('#ts-tb-menu'))
    p.wait_for_timeout(800)
    run('open settings hub', lambda: p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-hub'))"))
    run('open AI response', lambda: p.locator('#ts-hub .ts-hub-row', has_text='AI response').tap(), 1200)
    if skin == 'studio':
        def drag():
            bx = p.locator('.tss-dial').bounding_box()
            p.mouse.move(bx['x'] + bx['width'] * .2, bx['y'] + bx['height'] * .8); p.mouse.down()
            p.mouse.move(bx['x'] + bx['width'] * .5, bx['y'] + bx['height'] * .02, steps=12); p.mouse.move(bx['x'] + bx['width'] * .95, bx['y'] + bx['height'] * .6, steps=12); p.mouse.up()
        run('drag a ring', drag, 1500)
        run('rings idle (pulse running)', lambda: None, 1500)
    run('close AI response', lambda: p.tap('#ts-tb-menu'))
    b.close()
