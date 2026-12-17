#!/usr/bin/env python3
"""Studio curved slider (ui/studio-slider.js) in the real SillyTavern sandbox, 390x844 touch.
Usage: python3 studio_slider.py [http://127.0.0.1:8003]; screenshots to /tmp/ts-slider/."""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8003'
OUT = '/tmp/ts-slider'; os.makedirs(OUT, exist_ok=True)
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    cdp = ctx.new_cdp_session(p)
    def touch(kind, x, y):
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y}] if kind != 'touchEnd' else []})
    def skin(name):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{name}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(800)
    def openai():
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-hub'))"); p.wait_for_timeout(600)
        p.locator('#ts-hub .ts-hub-row', has_text='AI response').tap(); p.wait_for_timeout(1500)
    skin('studio'); openai()
    n = p.evaluate("document.querySelectorAll('.tss-sl').length")
    check('curved sliders built in Studio', n >= 4, n)
    # find the Temperature slider: its row, ST input and number box
    info = p.evaluate("""(()=>{const el=document.getElementById('temp_textgenerationwebui')||document.getElementById('temp_openai')||[...document.querySelectorAll('#left-nav-panel input[type=range]')].find(i=>i.offsetParent!==null||i.classList.contains('tss-hid'));
      const row=el.closest('.ts-range-row,.ts-range-row2,.ts-range-blk'); return {id:el.id, has:!!row?._tss, min:+el.min,max:+el.max, step:el.step}})()""")
    sid = info['id']; print('slider', info)
    check('slider row has a curved strip and ST input is invisible but not display:none', info['has'] and p.evaluate(f"(()=>{{const c=getComputedStyle(document.getElementById('{sid}'));return c.opacity==='0'&&c.display!=='none'}})()"))
    strip = f"document.getElementById('{sid}').closest('.ts-range-row,.ts-range-row2,.ts-range-blk').querySelector('.tss-sl')"
    p.evaluate(f"{strip}.scrollIntoView({{block:'center'}})"); p.wait_for_timeout(500)
    bb = p.evaluate(f"(()=>{{const r={strip}.getBoundingClientRect();return {{x:r.x,y:r.y,w:r.width,h:r.height}}}})()")
    check('hit strip is full-width and >= 40px tall', bb['h'] >= 40 and bb['w'] > 250, bb)
    check('touch-action pan-y on the strip', p.evaluate(f"getComputedStyle({strip}).touchAction")=='pan-y')
    val = lambda: float(p.evaluate(f"document.getElementById('{sid}').value"))
    num = lambda: p.evaluate(f"(()=>{{const r=document.getElementById('{sid}').closest('.ts-range-row,.ts-range-row2,.ts-range-blk');const n=r.querySelector('input.neo-range-input,.range-block-counter input');return n?n.value:null}})()")
    p.screenshot(path=f'{OUT}/rest.png')
    y = bb['y'] + 22; v0 = val()
    touch('touchStart', bb['x'] + bb['w'] * .3, y)
    for i in range(1, 15): touch('touchMove', bb['x'] + bb['w'] * (.3 + .035 * i), y); p.wait_for_timeout(16)
    p.wait_for_timeout(300)
    check('bubble up + rail flexed mid-drag', p.evaluate(f"{strip}.classList.contains('tss-act') && getComputedStyle({strip}.querySelector('.tss-bub')).opacity")=='1' and p.evaluate(f"{strip}.querySelector('.rail').style.transform").startswith('scaleY(1.5'))
    p.screenshot(path=f'{OUT}/mid-drag.png', clip={'x': 0, 'y': max(0, bb['y'] - 90), 'width': 390, 'height': 170})
    v1 = val(); n1 = num()
    check('drag changed ST value and number box', v1 != v0 and n1 is not None and abs(float(n1) - v1) < 1e-6, f'{v0}->{v1} box {n1}')
    touch('touchEnd', 0, 0); p.wait_for_timeout(500)
    check('rail springs back after release', p.evaluate(f"{strip}.querySelector('.rail').style.transform")in ('scaleY(1)', 'scaleY(1.000)') and not p.evaluate(f"{strip}.classList.contains('tss-act')"))
    # ST changes value -> slider follows
    th = lambda: p.evaluate(f"{strip}.querySelector('.tss-th').style.transform")
    t0 = th()
    p.evaluate(f"(()=>{{const e=document.getElementById('{sid}'); e.value=e.min; e.dispatchEvent(new Event('input',{{bubbles:true}}))}})()"); p.wait_for_timeout(200)
    t1 = th(); check('ST value set (native input event) moves the thumb', t1 != t0 and t1.startswith('translate(15px'), f'{t0} -> {t1}')
    p.evaluate(f"(()=>{{const e=document.getElementById('{sid}'); e.value=e.max; jQuery(e).trigger('input')}})()"); p.wait_for_timeout(200)
    t2 = th(); check('ST value set (jQuery trigger) moves the thumb', t2 != t1)
    p.evaluate(f"(()=>{{const e=document.getElementById('{sid}'); e.value=e.min; }})()"); p.wait_for_timeout(1300)
    check('silent value change followed by the 1 s re-check', th() == t1)
    # number box typing
    r = p.evaluate(f"(()=>{{const e=document.getElementById('{sid}');const n=e.closest('.ts-range-row,.ts-range-row2,.ts-range-blk').querySelector('input.neo-range-input,.range-block-counter input');n.focus();n.value=String((+e.min + +e.max)/2);n.dispatchEvent(new Event('input',{{bubbles:true}}));n.dispatchEvent(new KeyboardEvent('keyup',{{bubbles:true}}));n.blur();return n.value}})()"); p.wait_for_timeout(300)
    check('number box typing moves the slider', th() not in (t1, t2), th())
    # preset buttons (Reply style) move it
    pre = p.locator('.tss-pre button[data-p="creative"]')
    if pre.count():
        p.evaluate("document.querySelector('.tss-rings').scrollIntoView()"); p.wait_for_timeout(300)
        p.evaluate("document.querySelector('.tss-pre button[data-p=creative]').click()"); p.wait_for_timeout(900); a = th()
        p.evaluate("document.querySelector('.tss-pre button[data-p=precise]').click()"); p.wait_for_timeout(900); c = th()
        check('preset buttons move the slider', a != c and val() == 0.55 or abs(val() - 0.55) < 1e-6, f'{a} {c} val {val()}')
    # detent: drag near a preset value (temp 0.9) vibrates and snaps
    p.evaluate("window.__vib=[];navigator.vibrate=(n)=>{window.__vib.push(n);return true}")
    p.evaluate(f"{strip}.scrollIntoView({{block:'center'}})"); p.wait_for_timeout(300)
    bb = p.evaluate(f"(()=>{{const r={strip}.getBoundingClientRect();return {{x:r.x,y:r.y,w:r.width,h:r.height}}}})()")
    mn, mx = info['min'], info['max']; x09 = bb['x'] + 15 + (0.9 - mn) / (mx - mn) * (bb['w'] - 30)
    touch('touchStart', bb['x'] + 250, bb['y'] + 22)
    for i in range(1, 12): touch('touchMove', bb['x'] + 250 + (x09 + 3 - bb['x'] - 250) * i / 11, bb['y'] + 22); p.wait_for_timeout(20)
    p.wait_for_timeout(100); touch('touchEnd', 0, 0); p.wait_for_timeout(200)
    check('detent snaps to the preset value with a vibrate tick', abs(val() - 0.9) < 1e-6 and 4 in p.evaluate("window.__vib"), f'val {val()} vib {p.evaluate("window.__vib")}')
    # vertical swipe scrolls, value unchanged
    p.evaluate(f"{strip}.scrollIntoView({{block:'center'}})"); p.wait_for_timeout(300)
    bb = p.evaluate(f"(()=>{{const r={strip}.getBoundingClientRect();return {{x:r.x,y:r.y,w:r.width,h:r.height}}}})()")
    sc = lambda: p.evaluate("document.querySelector('#left-nav-panel .scrollableInner')?.scrollTop ?? document.querySelector('#left-nav-panel').scrollTop")
    s0, vv = sc(), val(); cx = bb['x'] + bb['w'] * .6
    touch('touchStart', cx, bb['y'] + 22)
    for i in range(1, 12): touch('touchMove', cx + i, bb['y'] + 22 + 14 * i); p.wait_for_timeout(16)
    touch('touchEnd', 0, 0); p.wait_for_timeout(500)
    # fall back: swipe the other way if at the bottom
    check('vertical swipe keeps the value', val() == vv and not p.evaluate(f"{strip}.classList.contains('tss-act')"), f'{vv} -> {val()}')
    check('vertical swipe scrolls the panel', sc() != s0, f'{s0} -> {sc()}')
    # hidden rows stay hidden
    bad = p.evaluate("[...document.querySelectorAll('.tss-sl')].filter(s=>{const r=s.closest('.ts-range-row,.ts-range-row2,.ts-range-blk');return getComputedStyle(r).display==='none'&&s.getBoundingClientRect().height>0}).length")
    hid = p.evaluate("[...document.querySelectorAll('.tss-sl')].filter(s=>s.getBoundingClientRect().height===0).length")
    check('rows ST hides stay hidden (no strip shows)', bad == 0, f'{hid} strips hidden')
    # smoothness: CPU 4x slower, a long drag + release must not drop frames
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    p.evaluate(f"{strip}.scrollIntoView({{block:'center'}})"); p.wait_for_timeout(400)
    bb = p.evaluate(f"(()=>{{const r={strip}.getBoundingClientRect();return {{x:r.x,y:r.y,w:r.width}}}})()")
    h = p.evaluate_handle("(ms)=>new Promise(r=>{const t=[];let l=performance.now();const e=l+ms;function f(n){t.push(n-l);l=n;n<e?requestAnimationFrame(f):r(t)}requestAnimationFrame(f)})", 1600)
    touch('touchStart', bb['x'] + 30, bb['y'] + 22)
    for i in range(1, 40): touch('touchMove', bb['x'] + 30 + 8 * i, bb['y'] + 22); p.wait_for_timeout(16)
    touch('touchEnd', 0, 0)
    fr = h.json_value(); slow = [round(x) for x in fr if x > 34]
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    check('drag + spring-back at 4x CPU slowdown: <= 1 slow frame', len(slow) <= 1, f'{len(fr)} frames, slow {slow}')
    # moods
    for m in ('candle', 'neon', 'cine'):
        p.keyboard.press('Escape'); p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(600)
        p.tap(f'.ts-lk-mood[data-mood="{m}"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(600)
        if not p.evaluate(f"{strip}.getBoundingClientRect().height"): openai()
        p.evaluate(f"{strip}.scrollIntoView({{block:'center'}})"); p.wait_for_timeout(200)
        bb = p.evaluate(f"(()=>{{const r={strip}.getBoundingClientRect();return {{x:r.x,y:r.y}}}})()")
        touch('touchStart', bb['x'] + 120, bb['y'] + 22)
        for i in range(1, 6): touch('touchMove', bb['x'] + 120 + 10 * i, bb['y'] + 22); p.wait_for_timeout(16)
        p.wait_for_timeout(300)
        p.screenshot(path=f'{OUT}/mood-{m}.png', clip={'x': 0, 'y': max(0, bb['y'] - 120), 'width': 390, 'height': 230})
        touch('touchEnd', 0, 0); p.wait_for_timeout(300)
    # Chat Completion blocks
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(2500)
    if not p.evaluate("[...document.querySelectorAll('.ts-range-blk')].some(b=>b._tss&&b.offsetParent!==null)"): openai()
    blk = p.evaluate("[...document.querySelectorAll('.ts-range-blk')].filter(b=>getComputedStyle(b).display!=='none')")
    cc = p.evaluate("[...document.querySelectorAll('.ts-range-blk')].filter(b=>b._tss&&b.offsetParent!==null).length")
    check('Chat Completion blocks get curved sliders', cc >= 2, cc)
    if cc:
        i0 = p.evaluate("(()=>{const b=[...document.querySelectorAll('.ts-range-blk')].find(b=>b._tss&&b.offsetParent!==null);const s=b._tss;s.root.scrollIntoView({block:'center'});return s.input.id})()"); p.wait_for_timeout(400)
        bb = p.evaluate("(()=>{const b=[...document.querySelectorAll('.ts-range-blk')].find(b=>b._tss&&b.offsetParent!==null);const r=b._tss.root.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width}})()")
        bv = p.evaluate(f"document.getElementById('{i0}').value")
        hi = p.evaluate(f"(()=>{{const e=document.getElementById('{i0}');return (+e.value-+e.min)/(+e.max-+e.min)>.5}})()")  # drag away from where the value is now (earlier runs persist it)
        a, z = (.9, .3) if hi else (.1, .7)
        touch('touchStart', bb['x'] + bb['w'] * (.5 if hi else .5), bb['y'] + 22)
        for i in range(1, 12): touch('touchMove', bb['x'] + bb['w'] * (.5 + (z - .5) * i / 11), bb['y'] + 22); p.wait_for_timeout(16)
        touch('touchEnd', 0, 0); p.wait_for_timeout(300)
        check('Chat Completion slider drag changes ST value', p.evaluate(f"document.getElementById('{i0}').value") != bv, bv)
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='textgenerationwebui'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    # leaving Studio removes everything
    p.keyboard.press('Escape'); skin('original')
    left = p.evaluate("document.querySelectorAll('.tss-sl').length + document.querySelectorAll('input.tss-hid, .tss-hidw').length")
    check('leaving Studio removes the slider DOM and un-hides ST inputs', left == 0, left)
    skin('studio'); openai()
    check('back in Studio they are rebuilt', p.evaluate("document.querySelectorAll('.tss-sl').length") >= 4)
    check('no page errors', not errs, ' | '.join(errs[:3]))
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
