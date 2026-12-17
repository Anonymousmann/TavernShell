#!/usr/bin/env python3
"""Screen-change smoothness, CPU slowed 4x. Counts slow frames (>34 ms) and the worst gap for each moment,
with View Transitions ON (default) or OFF (NOVT=1 removes document.startViewTransition before the page loads).
Usage: [SKIN=halo|studio|original] [NOVT=1] [RUNS=3] python3 trans_perf.py [url]"""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8001')
SKIN = os.environ.get('SKIN', 'original'); NOVT = os.environ.get('NOVT'); RUNS = int(os.environ.get('RUNS', '3'))
MEASURE = """(ms)=>new Promise(r=>{const t=[];let last=performance.now();const end=last+ms;
 function f(now){t.push(now-last);last=now;if(now<end)requestAnimationFrame(f);else r(t)}requestAnimationFrame(f)})"""
res = {}; waits = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    for run in range(RUNS):
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
        p = ctx.new_page()
        if NOVT: p.add_init_script("document.startViewTransition = undefined")
        else: p.add_init_script("""window.__w=[];(()=>{const o=Document.prototype.startViewTransition;Document.prototype.startViewTransition=function(cb){const s=performance.now();return o.call(this,async()=>{await cb();__w.push(Math.round(performance.now()-s))})}})()""")
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(6000)
        p.keyboard.press('Escape')
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
        cdp = ctx.new_cdp_session(p); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        def run(name, action, ms=1100):
            h = p.evaluate_handle(MEASURE, ms); action(); f = h.json_value()
            res.setdefault(name, []).append((len([x for x in f if x > 34]), round(max(f))))
            p.wait_for_timeout(500)
        dock = '#ts-dock [data-go="chars"]' if SKIN == 'halo' else '#ts-tb-menu'
        run('home -> chat (recent)', lambda: p.locator('.recentChat').first.tap())
        run('chat -> home (back)', lambda: p.tap('#ts-tb-menu'))
        p.tap(dock); p.wait_for_timeout(1200)
        run('list card -> page', lambda: p.locator('#rm_print_characters_block .character_select .ch_name').first.tap())
        p.tap('#ts-tb-menu'); p.wait_for_timeout(900)   # back to list
        p.tap('#ts-tb-menu'); p.wait_for_timeout(900)   # close panel
        p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)  # chat -> home
        run('home -> chat (favourite)', lambda: p.locator('.ts-fav').first.tap())
        if not NOVT: waits.append(p.evaluate('__w'))
        ctx.close()
    b.close()
print(f"skin={SKIN} {'VT OFF' if NOVT else 'VT ON'}")
for k, v in res.items():
    print(f"{k:28s} slow {[a for a, _ in v]}  worst {[w for _, w in v]} ms")
if waits: print('update wait tap->new state (ms) per run [recent, back, card, fav]:', waits)
