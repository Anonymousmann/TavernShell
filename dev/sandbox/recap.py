import os, sys, json
# Recap "Story so far" (ui/recap.js, v0.5.0). Usage: python3 recap.py [halo|studio|original]; env TS_URL
# The AI is a STUB (generateRaw replaced), never a real model.
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8003'); OUT = '/tmp/ts-recap'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
NOTE = "(SillyTavern.getContext().extensionPrompts?.tavernshell_recap?.value||'')"
META = "(SillyTavern.getContext().chatMetadata?.ts_recap||null)"
PROMPT = """(async()=>{const c=SillyTavern.getContext();let got='';const f=(d)=>{got=JSON.stringify(d.chat||d)};
    c.eventSource.on(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);
    try{await c.generate('normal',{},true)}catch(e){}
    c.eventSource.removeListener(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);return got})()"""
GOOD = 'Mara and the traveller met in the cafe and spoke about the storm. Mara promised to keep the back room ready, and the traveller admitted a fear of thunder. The two agreed to meet again at dawn.'
MESSY = "# Summary\n\n**Story so far:**\n- Mara met the *traveller* in the cafe\n- She promised the back room\n* They agreed to meet at dawn\n1. The storm is still outside\n\n```\ncode\n```\n[link](http://x.y) `tick`"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')
    def open_char(name):
        idx = p.evaluate(f"SillyTavern.getContext().characters.findIndex(c=>c.name==={json.dumps(name)})")
        p.evaluate(f"SillyTavern.getContext().selectCharacterById({idx})"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"):
                p.keyboard.press('Escape'); p.wait_for_timeout(400)
    def push(n, prefix='m', size=0, user_first=True):
        p.evaluate("""([n,prefix,size,uf])=>{const c=SillyTavern.getContext();for(let i=0;i<n;i++){const u=(i%2===0)===uf;
            const m={name:u?c.name1:c.name2,is_user:u,send_date:Date.now()+i,mes:prefix+i+' '+'word '.repeat(size)};c.chat.push(m);}}""", [n, prefix, size, user_first])
    def sheet_open(): p.evaluate("document.dispatchEvent(new CustomEvent('ts:recap'))"); p.wait_for_timeout(700)
    def stub(js): p.evaluate(f"window.__tsGen = {js}; window.__tsCalls = window.__tsCalls || []; 0")
    def calls(): return p.evaluate("window.__tsCalls")
    def shot(n): p.screenshot(path=f'{OUT}/{SKIN}-{n}.png')

    boot()
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    open_char('Mira')
    p.evaluate("(()=>{const c=SillyTavern.getContext(); if(c.chat.length>1){c.chat.splice(1);} delete c.chatMetadata.ts_recap; c.saveChat?.(); c.setExtensionPrompt('tavernshell_recap','',1,4,false,0);})()"); p.wait_for_timeout(800)  # earlier runs left messages
    cafe = p.evaluate("SillyTavern.getContext().chatId")
    p.evaluate("window.__tsGC = SillyTavern.getContext; window.__tsCalls = []; window.__tsGen = null; SillyTavern.getContext = () => Object.assign(window.__tsGC(), { generateRaw: async (a) => { window.__tsCalls.push(a); return window.__tsGen(a); } }); 0")
    # a short chat, with code / stats blocks and a thinking block that must not reach the summariser
    p.evaluate("""(()=>{const c=SillyTavern.getContext();const add=(u,t,x={})=>{const m=Object.assign({name:u?c.name1:c.name2,is_user:u,send_date:Date.now(),mes:t},x);c.chat.push(m);c.addOneMessage(m)};
        add(true,'My secret is that I am afraid of thunder.');
        add(false,'<think>PLAN-SECRET reasoning</think>Mara nods. "The back room is yours."\\n```rpg\\nHP: 42/50\\n```');
        add(false,'Hidden system line',{is_system:true});})()""")
    p.wait_for_timeout(800)
    check('no recap: nothing injected', p.evaluate(NOTE) == '')

    # ---- empty sheet ----
    sheet_open()
    check('sheet opens, title "Story so far"', p.evaluate("document.querySelector('.ts-recap .ts-rpg-name').textContent") == 'Story so far' and p.is_visible('.ts-recap .ts-rpg-sheet'))
    check('empty state text + Write recap button', 'Nothing written yet' in p.evaluate("document.querySelector('.ts-recap-empty').textContent") and p.evaluate("document.querySelector('.ts-recap-btn span').textContent") == 'Write recap')
    shot('1-empty')
    # failure
    stub("async()=>{throw new Error('no connection')}")
    p.tap('.ts-recap-btn'); p.wait_for_timeout(250)
    toast = p.evaluate("[...document.querySelectorAll('.toast-message, #toast-container *')].some(e=>/Recap not written/.test(e.textContent))"); p.wait_for_timeout(600)
    check('failure: friendly message, nothing saved, nothing injected', p.evaluate("document.querySelector('.ts-recap-msg.ts-recap-err')?.textContent||''").startswith('Could not write') and p.evaluate(META) is None and p.evaluate(NOTE) == '')
    check('failure: toast shown', toast)
    shot('2-failed')
    # writing state (slow stub)
    stub("()=>new Promise(r=>setTimeout(()=>r(" + json.dumps(GOOD) + "),1500))")
    p.tap('.ts-recap-btn'); p.wait_for_timeout(400)
    check('writing state: button says Writing… and is disabled', p.evaluate("document.querySelector('.ts-recap-btn').textContent.trim()") == 'Writing…' and p.evaluate("document.querySelector('.ts-recap-btn').disabled"))
    shot('3-writing')
    p.wait_for_timeout(1800)
    r = p.evaluate(META)
    check('saved in chat metadata {text, upto, at, send}', r and r['text'] == GOOD and r['upto'] == p.evaluate("SillyTavern.getContext().chat.length") and r['send'] is True and r['at'], r)
    cl = calls()
    last = cl[-1]
    check('transcript: names + messages in, code/think/hidden out',
          'Mara nods' in last['prompt'] and 'afraid of thunder' in last['prompt'] and 'HP: 42' not in last['prompt'] and 'PLAN-SECRET' not in last['prompt'] and 'Hidden system line' not in last['prompt'], last['prompt'][:80])
    check('prompt rules: 120 to 220 words, third person, no inventing, plain text', all(s in last['prompt'] for s in ['120 to 220 words', 'third person', 'Do not invent', 'Plain text only']))
    check('one AI call per tap, none on its own (2 taps = 2 calls)', len(cl) == 2, len(cl))
    shot('4-recap')
    check('sheet shows text, coverage line, 3 buttons, switch', p.evaluate("document.querySelector('.ts-recap-text').textContent") == GOOD and 'Covers' in p.evaluate("document.querySelector('.ts-recap-cover').textContent") and
          p.evaluate("[...document.querySelectorAll('.ts-recap-btn span')].map(s=>s.textContent).join()") == 'Update,Rewrite,Delete' and p.evaluate("document.querySelector('.ts-recap-sw').getAttribute('aria-checked')") == 'true')
    print('   coverage:', p.evaluate("document.querySelector('.ts-recap-cover').textContent"))
    check('Update is NOT prominent while fresh', p.evaluate("!document.querySelector('.ts-recap-btn').classList.contains('ts-recap-main')"))
    # delivery
    note = p.evaluate(NOTE)
    check('injection text', note == 'Story so far (summary of earlier events):\n' + GOOD)
    sent = p.evaluate(PROMPT)
    check('recap reaches the AI prompt', 'Story so far (summary of earlier events)' in sent and 'keep the back room ready' in sent, len(sent))
    # switch off
    p.tap('.ts-recap-sw'); p.wait_for_timeout(400)
    check('switch off: stored send=false, injection empty, not in prompt', p.evaluate(META)['send'] is False and p.evaluate(NOTE) == '' and 'Story so far (summary' not in p.evaluate(PROMPT))
    shot('5-switch-off')
    p.tap('.ts-recap-sw'); p.wait_for_timeout(400)
    check('switch on again: back in the prompt', p.evaluate(META)['send'] is True and 'keep the back room ready' in p.evaluate(PROMPT))
    # edit in place
    p.tap('.ts-recap-text'); p.wait_for_timeout(300)
    p.fill('.ts-recap-edit', 'Edited recap about the storm.'); p.keyboard.press('Enter'); p.wait_for_timeout(500)
    check('tap-to-edit: Enter saves, injection follows', p.evaluate(META)['text'] == 'Edited recap about the storm.' and 'Edited recap' in p.evaluate(NOTE))
    p.tap('.ts-recap-text'); p.fill('.ts-recap-edit', 'Should not be kept'); p.keyboard.press('Escape'); p.wait_for_timeout(400)
    check('Escape cancels an edit', p.evaluate(META)['text'] == 'Edited recap about the storm.')
    # ---- Update: old recap + only new messages ----
    upto0 = p.evaluate(META)['upto']
    push(12, 'NEWMSG', 3, user_first=False)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:recap'))"); p.wait_for_timeout(500)
    p.evaluate("document.querySelector('.ts-recap .ts-rpg-close').click()"); p.wait_for_timeout(500); sheet_open()
    check('12 new messages: Update becomes the prominent button', p.evaluate("document.querySelector('.ts-recap-btn').classList.contains('ts-recap-main')") and 'Covers %d of %d' % (upto0, upto0 + 12) in p.evaluate("document.querySelector('.ts-recap-cover').textContent"), p.evaluate("document.querySelector('.ts-recap-cover').textContent"))
    shot('6-stale')
    n0 = len(calls())
    stub("async()=>" + json.dumps(MESSY))
    p.tap('.ts-recap-btn >> nth=0'); p.wait_for_timeout(1000)
    up = calls()[n0]
    check('Update: sends old recap + new messages only', 'Edited recap about the storm' in up['prompt'] and 'NEWMSG11' in up['prompt'] and 'afraid of thunder' not in up['prompt'] and 'Mara nods' not in up['prompt'])
    t = p.evaluate(META)['text']
    check('messy reply tidied: no markdown, bullets or code', not any(s in t for s in ['*', '#', '```', '`', '](', '\n- ', '1. ']) and not t.startswith('-') and not t.lower().startswith(('summary','story so far')) and 'Mara met the traveller in the cafe.' in t and 'code' not in t.replace('Story so far', ''), repr(t))
    check('Update: covers all messages now', p.evaluate(META)['upto'] == p.evaluate("SillyTavern.getContext().chat.length"))
    shot('7-updated')
    # Update with nothing new
    n1 = len(calls())
    p.tap('.ts-recap-btn >> nth=0'); p.wait_for_timeout(600)
    check('Update with nothing new: friendly note, no AI call', len(calls()) == n1 and 'Nothing new' in p.evaluate("document.querySelector('.ts-recap-msg')?.textContent||''"))
    # ---- very long chat (60 messages), Rewrite ----
    push(60, 'LONG', 40)
    n2 = len(calls())
    stub("async()=>" + json.dumps('x' * 100 + '. ' + ('Long sentence about the story. ' * 80)))
    p.tap('.ts-recap-btn >> nth=1'); p.wait_for_timeout(1000)
    rw = calls()[n2]['prompt']
    trans = rw.split('Here is a roleplay chat:\n\n')[1].split('\n\nTask:')[0]
    check('Rewrite: whole chat, transcript <= 6000 chars, newest kept, oldest cut', len(trans) <= 6000 and 'LONG59' in trans and 'afraid of thunder' not in trans and 'Edited recap' not in rw, len(trans))
    check('each message cut to 600 chars', all(len(l) < 700 for l in trans.split('\n')))
    r = p.evaluate(META)
    check('long reply hard-trimmed to <= 1500 chars at a sentence end', 1000 < len(r['text']) <= 1500 and r['text'].endswith('.'), len(r['text']))
    shot('8-long')
    # prompt truncation by ST: oldest messages dropped, recap still present
    p.evaluate("(()=>{const e=document.getElementById('openai_max_context'); window.__ctxOld=e.value; e.value=2048; e.dispatchEvent(new Event('input',{bubbles:true}));})()")
    sent = p.evaluate(PROMPT)
    p.evaluate("(()=>{const e=document.getElementById('openai_max_context'); e.value=window.__ctxOld; e.dispatchEvent(new Event('input',{bubbles:true}));})()")
    check('long chat through ST context: oldest message truncated, recap still reaches the AI', 'LONG59' in sent and 'afraid of thunder' not in sent and 'Story so far (summary' in sent, 'LONG0 present=%s' % ('LONG0 ' in sent))
    # ---- per chat ----
    p.evaluate("document.querySelector('.ts-recap .ts-rpg-close').click()"); p.wait_for_timeout(500)
    p.wait_for_timeout(2500)
    open_char('Kael Riven')
    check('other chat: no recap, no note, not in prompt', p.evaluate(META) is None and p.evaluate(NOTE) == '' and 'Story so far (summary' not in p.evaluate(PROMPT))
    sheet_open(); shot('9-other-chat-empty')
    check('other chat sheet is the empty state', p.evaluate("!!document.querySelector('.ts-recap-empty')"))
    p.evaluate("document.querySelector('.ts-recap .ts-rpg-close').click()"); p.wait_for_timeout(500)
    p.evaluate("SillyTavern.getContext().selectCharacterById(SillyTavern.getContext().characters.findIndex(c=>c.name==='Mira'))"); p.wait_for_timeout(2500)
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    check('back in the first chat: recap and note are back', p.evaluate(META) is not None and 'Long sentence' in p.evaluate(NOTE))
    # ---- delete (two taps) ----
    sheet_open()
    p.tap('.ts-recap-del'); p.wait_for_timeout(300)
    check('Delete asks "Sure?" first, nothing deleted yet', p.evaluate("document.querySelector('.ts-recap-del span').textContent") == 'Sure?' and p.evaluate(META) is not None)
    shot('10-sure')
    p.tap('.ts-recap-del'); p.wait_for_timeout(500)
    check('Delete: metadata, note and prompt cleared; empty state back', p.evaluate(META) is None and p.evaluate(NOTE) == '' and 'Story so far (summary' not in p.evaluate(PROMPT) and p.evaluate("!!document.querySelector('.ts-recap-empty')"))
    # ---- reload persistence ----
    stub("async()=>" + json.dumps(GOOD))
    p.tap('.ts-recap-btn'); p.wait_for_timeout(1000)
    p.wait_for_timeout(2500); boot(); open_char('Mira')
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    check('saved after reload (chat file) and injected again', (p.evaluate(META) or {}).get('text') == GOOD and 'back room' in p.evaluate(NOTE))
    p.evaluate("(()=>{const c=SillyTavern.getContext();delete c.chatMetadata.ts_recap;c.saveMetadata()})()"); p.wait_for_timeout(800)
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
