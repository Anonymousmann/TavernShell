import os, sys
# Style/layout cost of a 100-message chat, bubbles vs novel (CPU slowed 4x). Usage: SKIN=halo python3 novel_cost.py [url] ; 3 runs each.
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8003'); SKIN = os.environ.get('SKIN', 'original')
ADD = """(([name,mes,isUser])=>{const c=SillyTavern.getContext();const m={name,is_user:isUser,is_system:false,send_date:Date.now(),mes};c.chat.push(m);c.addOneMessage(m);})"""
TXT = '*The corridor smells of rain.* The lamp flickers once, twice, and settles into a steady glow.\n\n"You came back," she says. "I wasn\'t sure you would."\n\nRachel Yu: "Help me!" she cries.'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(5000); p.keyboard.press('Escape')
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    for _ in range(3):
        if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    main = p.evaluate("SillyTavern.getContext().name2"); me = p.evaluate("SillyTavern.getContext().name1")
    for i in range(100): p.evaluate(ADD, [me if i % 3 == 1 else main, TXT, i % 3 == 1])
    p.wait_for_timeout(1500)
    cdp = ctx.new_cdp_session(p); cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    m = lambda: {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    setk = lambda v: p.evaluate("(v)=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s.msgStyle=v;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'msgStyle'}}))}", v)
    SCROLL = "new Promise(r=>{const c=document.getElementById('chat');c.scrollTop=0;let y=0;const i=setInterval(()=>{c.scrollTop=(y+=300);if(y>c.scrollHeight)(clearInterval(i),r())},16)})"
    print('skin', SKIN, 'messages', p.evaluate("document.querySelectorAll('#chat .mes').length"))
    for style in ('bubbles', 'novel', 'bubbles', 'novel'):
        pass
    for style in ('bubbles', 'novel'):
        rows = []
        for run in range(3):
            setk('bubbles' if style == 'novel' else 'novel'); p.wait_for_timeout(600)   # start from the other style
            a = m(); setk(style); p.evaluate("document.body.offsetHeight"); p.wait_for_timeout(500); z = m()   # the switch itself
            sw = (z['RecalcStyleDuration'] + z['LayoutDuration'] - a['RecalcStyleDuration'] - a['LayoutDuration']) * 250  # x1000 ms /4 -> unthrottled-ish? report raw*1000/4
            a = m(); p.evaluate(SCROLL); p.wait_for_timeout(300); z = m()
            st = (z['RecalcStyleDuration'] - a['RecalcStyleDuration']) * 1000; ly = (z['LayoutDuration'] - a['LayoutDuration']) * 1000
            rows.append((sw * 4, st, ly))
        print(style, 'switch(style+layout, ms) / scroll style ms / scroll layout ms:', ' | '.join(f'{x[0]:.0f} / {x[1]:.0f} / {x[2]:.0f}' for x in rows))
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1}); setk('bubbles')
    b.close()
