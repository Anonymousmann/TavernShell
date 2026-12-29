import os, sys
# Your own dialogue / narration colours (ui/text-colors.js). Usage: python3 text_colors.py [url] ; SKIN=original|studio|halo|one
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'; OUT = '/tmp/ts-textcolors'; os.makedirs(OUT, exist_ok=True)
SKIN = 'one'
SAY, NARR = 'rgb(255, 143, 199)', 'rgb(118, 221, 154)'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info and not ok else ''))
ADD = """(([name,mes,isUser])=>{const c=SillyTavern.getContext();const m={name,is_user:isUser,is_system:false,send_date:Date.now(),mes};c.chat.push(m);c.addOneMessage(m);
 c.eventSource.emit(isUser?c.eventTypes.USER_MESSAGE_RENDERED:c.eventTypes.CHARACTER_MESSAGE_RENDERED,c.chat.length-1);})"""
# Colour of the element that holds each marker word.
READ = """(words)=>{const o={};for(const w of words){const it=document.createTreeWalker(document.querySelector('#chat'),NodeFilter.SHOW_TEXT);let n;
 while((n=it.nextNode()))if(n.data.includes(w)){o[w]=getComputedStyle(n.parentElement).color;break;}}return o}"""
AI_SAY, AI_NARR, ME_SAY, ME_NARR = ['aiquote', 'aiemq', 'labelq'], ['plainstory', 'starred', 'labelplain'], ['myplain', 'myquote'], ['mystar']
WORDS = AI_SAY + AI_NARR + ME_SAY + ME_NARR
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    p = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    themes = lambda: (p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"), p.wait_for_timeout(700))
    themes(); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    def chat():
        p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
        main = p.evaluate("SillyTavern.getContext().name2"); me = p.evaluate("SillyTavern.getContext().name1")
        p.evaluate(ADD, [main, 'plainstory here. "aiquote and *aiemq*" she says. *starred*\n\nRachel Yu: "labelq" then labelplain.', False])
        p.evaluate(ADD, [me, 'myplain words "myquote" *mystar*', True]); p.wait_for_timeout(900)
    def pick(key, hex_):
        d = f'.ts-tc-part[data-key="{key}"]'
        if not p.evaluate(f"document.querySelector('{d}').open"): p.tap(f'{d} > summary'); p.wait_for_timeout(500)
        p.tap(f'{d} .ts-tc-sw[data-hex="{hex_}"]'); p.wait_for_timeout(250)
    chat(); before = p.evaluate(READ, WORDS)
    check('all marker words found', len(before) == len(WORDS), str(before))
    themes(); pick('textSay', '#ff8fc7'); pick('textNarr', '#76dd9a')
    p.screenshot(path=f'{OUT}/{SKIN}-panel.png')
    wide = p.evaluate("[...document.querySelectorAll('.ts-tc-part[open] .ts-tc-sw, .ts-tc-part summary')].filter(e=>e.matches('.ts-tc-sw')&&e.getBoundingClientRect().right>innerWidth*0.734).length")
    check('no swatch reaches the dead strip', wide == 0, str(wide))
    p.keyboard.press('Escape'); p.wait_for_timeout(500)
    r = p.evaluate(READ, WORDS)
    for w in AI_SAY + ME_SAY: check(f'dialogue colour: {w}', r.get(w) == SAY, r.get(w))
    for w in AI_NARR + ME_NARR: check(f'narration colour: {w}', r.get(w) == NARR, r.get(w))
    p.evaluate("document.querySelector('#chat').scrollTop=1e7"); p.wait_for_timeout(300); p.screenshot(path=f'{OUT}/{SKIN}-chat.png')
    # one colour only: the other side keeps the look's own colours
    themes(); pick('textSay', ''); p.keyboard.press('Escape'); p.wait_for_timeout(400)
    r = p.evaluate(READ, WORDS)
    check('narration only: narration still picked', all(r[w] == NARR for w in AI_NARR + ME_NARR), str(r))
    check('narration only: quotes keep the look colour', all(r[w] == before[w] for w in ('aiquote', 'labelq', 'myquote')), str((r, before)))
    check('narration only: italic inside quotes follows its quote', r['aiemq'] == r['aiquote'], str(r))
    themes(); pick('textSay', '#ff8fc7'); p.keyboard.press('Escape'); p.wait_for_timeout(400)
    p.wait_for_timeout(1500); p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    check('still picked after a reload', p.evaluate("document.body.hasAttribute('data-ts-say') && document.body.hasAttribute('data-ts-narr')"))
    themes(); pick('textSay', ''); pick('textNarr', ''); p.keyboard.press('Escape'); p.wait_for_timeout(300)
    check('Auto removes everything', p.evaluate("!document.body.hasAttribute('data-ts-say') && !document.body.hasAttribute('data-ts-narr')"))
    p.wait_for_timeout(1500)
    errs = [e for e in errs if 'Internal S' not in e]  # sandbox: AI Horde is unreachable (500)
    check('no page errors', not errs, str(errs[:3]))
    b.close()
print(f'{sum(res)}/{len(res)} passed')
