#!/usr/bin/env python3
"""Checks for ui/long-chat.js in the real SillyTavern sandbox (run make_longchat.py 350 first).
Usage: python3 long_chat_test.py [url]"""
import os, sys, glob
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
ST = os.environ.get('TS_ST', os.path.expanduser('~/sandbox-st'))
BIG = os.path.basename(max(glob.glob(ST + '/data/default-user/chats/*/*.jsonl'), key=os.path.getsize))[:-6]
fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra else '')); 
    if not ok: fails.append(name)
N = "document.querySelectorAll('#chat > .mes').length"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(5000); p.keyboard.press('Escape')
    p.evaluate("SillyTavern.getContext().extensionSettings.TavernShell.chatWindow=40; $('#chat_truncation').val(100).trigger('input')")
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    for _ in range(3):
        if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    p.evaluate("(f)=>SillyTavern.getContext().openCharacterChat(f)", BIG); p.wait_for_function(f"{N}>5", timeout=30000); p.wait_for_timeout(1500)
    check('chat opens with the newest 40 messages', p.evaluate(N) == 40, str(p.evaluate(N)))
    check('last message is #349', p.evaluate("document.querySelector('#chat > .mes:last-of-type').getAttribute('mesid')") == '349')
    check("ST's Show more messages button exists", p.evaluate("!!document.getElementById('show_more_messages')"))
    check("ST's Message limit is 40 and the old 100 is remembered", p.evaluate("[$('#chat_truncation').val(), SillyTavern.getContext().extensionSettings.TavernShell.chatWindowOrig]") == ['40', 100])
    # a jump to an old message (bookmarks / search use /chat-jump) still works while only 40 are drawn
    p.evaluate("SillyTavern.getContext().executeSlashCommandsWithOptions('/chat-jump 12')"); p.wait_for_timeout(2500)
    check('jump to message #12 works with a 40-message window', p.evaluate("!!document.querySelector('#chat .mes[mesid=\"12\"]')"), str(p.evaluate(N)))
    p.evaluate("(f)=>SillyTavern.getContext().openCharacterChat(f)", BIG); p.wait_for_function(f"{N}>5", timeout=30000); p.wait_for_timeout(2000)
    # scroll near the top: older messages come in by themselves and the reader keeps their place
    mark = p.evaluate("""(()=>{const c=document.getElementById('chat');c.scrollTop=450;const ms=[...c.querySelectorAll(':scope > .mes')];
        const m=ms.find(x=>x.getBoundingClientRect().top>60)||ms[0];window.__m=m;return [m.getAttribute('mesid'),m.getBoundingClientRect().top]})()""")
    p.wait_for_timeout(1200)
    p.evaluate("document.getElementById('chat').dispatchEvent(new Event('scroll'))"); p.wait_for_timeout(1500)
    n1 = p.evaluate(N); top = p.evaluate("window.__m.getBoundingClientRect().top")
    check('scrolling up loads 40 older messages by itself', n1 == 80, str(n1))
    check('reader keeps their place (same message, same spot ±40px)', abs(top - mark[1]) < 40, f'{mark[1]:.0f} -> {top:.0f}')
    # keep going to the very first message
    for _ in range(12):
        p.evaluate("document.getElementById('chat').scrollTop=0"); p.wait_for_timeout(900)
        if not p.evaluate("!!document.getElementById('show_more_messages')"): break
    check('all 349 messages reachable, first is #0, button gone', p.evaluate(N) >= 349 and p.evaluate("document.querySelector('#chat > .mes').getAttribute('mesid')") == '0', str(p.evaluate(N)))
    # back at the bottom, one new message: far-away messages leave the page again
    p.evaluate("(()=>{const c=document.getElementById('chat');c.scrollTop=c.scrollHeight})()"); p.wait_for_timeout(800)
    p.evaluate("""(()=>{const c=SillyTavern.getContext();const m={name:c.name2,is_user:false,is_system:false,send_date:Date.now(),mes:'One more.',extra:{}};c.chat.push(m);c.addOneMessage(m);
        c.eventSource.emit(c.eventTypes.CHARACTER_MESSAGE_RENDERED, c.chat.length-1)})()""")
    p.wait_for_timeout(4000)
    n2 = p.evaluate(N)
    check('after a new message at the bottom the page is trimmed to 40', n2 == 40, str(n2))
    check('still at the bottom, button back', p.evaluate("(()=>{const c=document.getElementById('chat');return c.scrollHeight-c.scrollTop-c.clientHeight<8 && !!document.getElementById('show_more_messages')})()"))
    check('older messages still come back after trimming', (p.evaluate("document.getElementById('chat').scrollTop=0") or True) and (p.wait_for_timeout(1800) or p.evaluate(N) >= 80), str(p.evaluate(N)))
    # setting off gives ST its own number back
    p.evaluate("(()=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s.chatWindow=0;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'chatWindow'}}))})()"); p.wait_for_timeout(500)
    check('Off hands ST its Message limit (100) back', p.evaluate("$('#chat_truncation').val()") == '100' and p.evaluate("SillyTavern.getContext().extensionSettings.TavernShell.chatWindowOrig") is None)
    real = [e for e in errs if 'ResizeObserver' not in e and 'Internal S' not in e]  # 'Internal S…' = sandbox has no internet (old, unrelated)
    check('no page errors', not real, '; '.join(real)[:200])
    b.close()
print('\n%d failed' % len(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
