#!/usr/bin/env python3
"""Long-chat cost (run make_longchat.py first). CPU slowed 4x. Prints, per run: open time, DOM size, JS heap,
style+layout ms while opening, dropped frames while scrolling the whole chat, cost of one new message.
Usage: SKIN=original|studio|halo TRUNC=100|0 python3 longchat.py [url]   (3 runs; TRUNC = ST's 'Message limit', 0 = show all)"""
import os, sys, statistics, glob
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
SKIN = os.environ.get('SKIN', 'original'); TRUNC = int(os.environ.get('TRUNC', '100')); RUNS = int(os.environ.get('RUNS', '3')); WIN = os.environ.get('WIN'); CLASSIC = os.environ.get('CLASSIC') == '1'   # CLASSIC=1: plain SillyTavern, for comparison
ST = os.environ.get('TS_ST', '/home/claude/sandbox-st')
BIG = os.path.basename(max(glob.glob(ST + '/data/default-user/chats/*/*.jsonl'), key=os.path.getsize))[:-6]
FRAMES = """(ms)=>new Promise(r=>{const t=[];let last=performance.now();const end=last+ms;
 function f(now){t.push(now-last);last=now;if(now<end)requestAnimationFrame(f);else r(t)}requestAnimationFrame(f)})"""
SCROLL = """new Promise(r=>{const c=document.getElementById('chat');c.scrollTop=c.scrollHeight;let n=0;const i=setInterval(()=>{c.scrollTop-=260;if(++n>400||c.scrollTop<=0){clearInterval(i);r()}},16)})"""
ADD = """(()=>{const c=SillyTavern.getContext();const m={name:c.name2,is_user:false,is_system:false,send_date:Date.now(),mes:'*She smiles.* "One more line."\\n\\nAnd a second paragraph here.',extra:{}};c.chat.push(m);c.addOneMessage(m);})()"""
def one():
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
        p = ctx.new_page(); p.goto(URL + ('/?classic' if CLASSIC else '')); p.wait_for_timeout(5000)
        if not CLASSIC:
            p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.keyboard.press('Escape')
            p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
            p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(800)
        if WIN is not None and not CLASSIC:   # WIN=0|20|40|70: TavernShell's "messages shown" setting
            p.evaluate("(w)=>{SillyTavern.getContext().extensionSettings.TavernShell.chatWindow=w;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'chatWindow'}}))}", int(WIN))
        p.evaluate("(v)=>{const e=$('#chat_truncation');e.val(v).trigger('input')}", TRUNC); p.wait_for_timeout(300)
        cdp = ctx.new_cdp_session(p); cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        m = lambda: {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
        p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
        a = m(); t0 = p.evaluate("performance.now()")
        p.evaluate("(f)=>SillyTavern.getContext().openCharacterChat(f)", BIG)
        p.wait_for_function("document.querySelectorAll('#chat .mes').length>5", timeout=60000)
        p.wait_for_function("(()=>{const n=document.querySelectorAll('#chat .mes').length;window.__n2=window.__n1===n?(window.__n2||0)+1:0;window.__n1=n;return window.__n2>3})()", polling=100, timeout=60000)
        t1 = p.evaluate("performance.now()"); z = m()
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
        r = {'msgs': p.evaluate("document.querySelectorAll('#chat .mes').length"), 'nodes': int(z['Nodes']), 'heapMB': z['JSHeapUsedSize'] / 1e6,
             'open_ms': t1 - t0 - 300 * 0, 'style_ms': (z['RecalcStyleDuration'] - a['RecalcStyleDuration']) * 1000, 'layout_ms': (z['LayoutDuration'] - a['LayoutDuration']) * 1000,
             'script_ms': (z['ScriptDuration'] - a['ScriptDuration']) * 1000}
        p.wait_for_timeout(1500)
        h = p.evaluate_handle(FRAMES, 4500); p.evaluate(SCROLL); fr = h.json_value()
        r['slow_frames'] = len([x for x in fr if x > 34]); r['worst_ms'] = max(fr)
        p.evaluate("(()=>{const c=document.getElementById('chat');c.scrollTop=c.scrollHeight})()"); p.wait_for_timeout(1000)
        a = m(); p.evaluate(ADD); p.evaluate("document.body.offsetHeight"); p.wait_for_timeout(900); z = m()
        r['newmsg_ms'] = (z['RecalcStyleDuration'] + z['LayoutDuration'] + z['ScriptDuration'] - a['RecalcStyleDuration'] - a['LayoutDuration'] - a['ScriptDuration']) * 1000
        b.close(); return r
rows = [one() for _ in range(RUNS)]
print(f'skin={SKIN} trunc={TRUNC} win={WIN} runs={RUNS}')
for k in ['msgs', 'nodes', 'heapMB', 'open_ms', 'script_ms', 'style_ms', 'layout_ms', 'slow_frames', 'worst_ms', 'newmsg_ms']:
    v = [r[k] for r in rows]; print(f'  {k:12s} median {statistics.median(v):9.1f}   runs {[round(x, 1) for x in v]}')
