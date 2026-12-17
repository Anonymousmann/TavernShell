import os, sys, json
# Ideas (ui/ideas.js, v0.5.0). Usage: python3 ideas.py [halo|studio|original]; env TS_URL
# The AI is a stub (wraps SillyTavern.getContext().generateRaw, see smoke.py). NOT tried with a real AI here.
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8001'); OUT = '/tmp/ts-ideas'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('SKIN', 'halo')
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
NCHAT = "SillyTavern.getContext().chat.length"
GOOD = json.dumps(['The rain stops and a stranger knocks, carrying a letter with your name.', 'Mira slams her hand on the table and demands the truth.', 'The lights flicker and a hidden door in the wall creaks open.'])

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape')
    def open_char(name):
        idx = p.evaluate(f"SillyTavern.getContext().characters.findIndex(c=>c.name==={json.dumps(name)})")
        p.evaluate(f"SillyTavern.getContext().selectCharacterById({idx})"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"):
                p.keyboard.press('Escape'); p.wait_for_timeout(400)
    jl = lambda lst: json.dumps(json.dumps(lst))   # a list of ideas as a JS string literal holding a JSON array
    def stub(js, delay=0):  # next answers of the fake AI: a JS expression returning a string (or throwing)
        p.evaluate(f"window.__tsGen = async () => {{ await new Promise(r => setTimeout(r, {delay})); return ({js}); }}; 0")
    def opened(): return p.evaluate("document.querySelector('.ts-ideas').classList.contains('ts-open')")
    def open_ideas(): p.evaluate("document.dispatchEvent(new CustomEvent('ts:ideas'))")
    calls = lambda: p.evaluate("window.__tsCalls.length")
    cards = lambda: p.evaluate("[...document.querySelectorAll('.ts-ideas .ts-idea-text')].map(e=>e.textContent)")

    boot()
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    open_char('Mira')
    # a chat with 10 more messages, one with a code block, one very long
    p.evaluate("""(()=>{const c=SillyTavern.getContext();
        for(let i=0;i<10;i++){const m={name:i%2?c.name2:c.name1,is_user:i%2==0,send_date:Date.now()+i,mes:i==3?'Look: ```js\\nsecretcode()\\n``` done':(i==5?'LONGTEXT '.repeat(200):'Line number '+i+' of the story.')};c.chat.push(m);c.addOneMessage(m);}})()""")
    p.wait_for_timeout(600)
    p.evaluate("window.__tsGC = SillyTavern.getContext; window.__tsCalls = []; window.__tsGen = null; SillyTavern.getContext = () => Object.assign(window.__tsGC(), { generateRaw: (...a) => { window.__tsCalls.push(a[0]); return window.__tsGen(...a); } }); 0")
    stub(json.dumps(GOOD), 1500)
    check('nothing asked before the sheet opens', calls() == 0)
    n0 = p.evaluate(NCHAT)
    # --- Story tools tile opens it and starts exactly one request ---
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:story-tools'))"); p.wait_for_timeout(600)
    p.tap('.ts-stools-tile[data-ev="ts:ideas"]'); p.wait_for_timeout(700)
    check('Story tools "Ideas" tile opens the sheet', opened() and p.inner_text('.ts-ideas .ts-rpg-name') == 'Ideas')
    check('loading: "Thinking of ideas…" and 3 skeleton rows', 'Thinking of ideas' in p.inner_text('.ts-ideas-body') and p.evaluate("document.querySelectorAll('.ts-idea-sk').length") == 3)
    p.screenshot(path=f'{OUT}/{SKIN}-1-loading.png')
    check('exactly one request started by opening', calls() == 1, calls())
    pr = p.evaluate("window.__tsCalls[0]")
    P = pr['prompt']
    check('prompt: character + user name', 'Mira' in P and p.evaluate("SillyTavern.getContext().name1") in P)
    check('prompt: last messages only, newest present, ≤3500 chars of story', 'Line number 9' in P and 'Line number 0' not in P and len(P.split('Recent story:')[1].split('Suggest exactly')[0]) <= 3600, len(P))
    check('prompt: code block stripped, long message cut', 'secretcode' not in P and P.count('LONGTEXT') <= 62)
    check('prompt: asks for 3 ideas as JSON, ≤ 20 words', 'JSON array' in P and '20 words' in P and 'calm' in P and 'surprising' in P)
    p.wait_for_timeout(1800)
    c = cards()
    check('three idea cards', len(c) == 3 and c[0].startswith('The rain stops'), c)
    check('each card has "Use as my move" and "Direct it"', p.evaluate("[...document.querySelectorAll('.ts-idea')].every(e=>e.querySelector('.ts-idea-use').textContent==='Use as my move'&&e.querySelector('.ts-idea-dir').textContent==='Direct it')") and p.is_visible('.ts-ideas-more'))
    p.screenshot(path=f'{OUT}/{SKIN}-2-cards.png')
    check('nothing added to the chat', p.evaluate(NCHAT) == n0)
    # --- More ideas ---
    stub(jl(['The barista admits she has been waiting for you.', 'A sudden storm cuts the power to the whole street.', 'Someone leaves a mysterious key on the counter.']))
    p.tap('.ts-ideas-more'); p.wait_for_timeout(900)
    check('More ideas: a second request that avoids the first ideas', calls() == 2 and 'Do not repeat these' in p.evaluate("window.__tsCalls[1].prompt") and 'stranger knocks' in p.evaluate("window.__tsCalls[1].prompt"))
    check('More ideas: new cards shown', cards()[0].startswith('The barista'))
    # --- Direct it ---
    p.tap('.ts-idea >> nth=1 >> .ts-idea-dir'); p.wait_for_timeout(800)
    m = p.evaluate("SillyTavern.getContext().chatMetadata?.ts_director")
    check('Direct it: sets a "next reply only" direction and closes', m and m['mode'] == 'once' and m['text'].startswith('A sudden storm') and not opened(), m)
    check('Direct it: strip shows, toast "Direction set"', p.evaluate("!!document.getElementById('ts-dir') && !document.getElementById('ts-dir').hidden") and p.evaluate("[...document.querySelectorAll('.toast-message, #toast-container *')].some(e=>e.textContent.trim()==='Direction set')"))
    p.tap('#ts-dir .ts-dir-x'); p.wait_for_timeout(400)
    # --- Use as my move ---
    stub(jl(['A stranger knocks, carrying a letter with your name.', 'You ask Mira what she is hiding.', 'The floor lights up with a glowing symbol.']))
    p.evaluate("(()=>{window.__inp=0;document.getElementById('send_textarea').addEventListener('input',()=>window.__inp++);})()")
    open_ideas(); p.wait_for_timeout(900)
    p.tap('.ts-idea >> nth=0 >> .ts-idea-use'); p.wait_for_timeout(800)
    v = p.input_value('#send_textarea')
    check('Use as my move: idea is in the message box as plain text', v == 'A stranger knocks, carrying a letter with your name.', v)
    check('...ST was told (input event) and the sheet closed', p.evaluate("window.__inp") >= 1 and not opened())
    check('...nothing was sent', p.evaluate(NCHAT) == n0)
    p.screenshot(path=f'{OUT}/{SKIN}-3-used.png')
    p.evaluate("(()=>{const t=document.getElementById('send_textarea');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}))})()")
    n1 = p.evaluate(NCHAT)
    # --- failure case ---
    stub("(() => { throw new Error('no connection'); })()")
    open_ideas(); p.wait_for_timeout(900)
    txt = p.inner_text('.ts-ideas-body')
    check('failure: friendly message + Try again, no cards', 'did not come up with ideas' in txt and p.is_visible('.ts-ideas-btn >> text=Try again') and not cards(), txt)
    check('failure: nothing added to the chat', p.evaluate(NCHAT) == n1)
    p.screenshot(path=f'{OUT}/{SKIN}-4-failed.png')
    # --- messy formats ---
    stub('"Sure! Here you go:\\n```json\\n[\\"A letter slides under the door.\\", \\"Mira asks you to dance with her.\\", \\"The clock strikes thirteen.\\"]\\n```\\nHope these help!"')
    p.tap('.ts-ideas-btn >> text=Try again'); p.wait_for_timeout(800)
    check('messy: JSON in code fences with prose around it', cards() == ['A letter slides under the door.', 'Mira asks you to dance with her.', 'The clock strikes thirteen.'], cards())
    stub('"Here are three ideas:\\n1. A letter slides under the door.\\n2) Mira asks you to dance.\\n- The clock strikes thirteen loudly.\\nEnjoy!"')
    p.tap('.ts-ideas-more'); p.wait_for_timeout(800)
    check('messy: numbered / bulleted lines', len(cards()) == 3 and cards()[1] == 'Mira asks you to dance.', cards())
    stub('"I\'m sorry, I can\'t help with that."')
    p.tap('.ts-ideas-more'); p.wait_for_timeout(800)
    check('junk answer: friendly message, no cards', not cards() and p.is_visible('.ts-ideas-btn >> text=Try again'))
    stub(jl(['one', 'two words', 'A ' + 'very ' * 40 + 'long idea that never ends']))
    p.tap('.ts-ideas-btn >> text=Try again'); p.wait_for_timeout(800)
    c = cards()
    check('too-short items dropped, very long item cut', len(c) == 1 and len(c[0].split(' ')) <= 31, c)
    # closing while loading: the late answer is ignored
    stub(jl(['The late answer should never show up.', 'Another late idea for nobody.', 'A third late idea for nobody.']), 1500)
    p.tap('.ts-ideas-btn >> text=More ideas'); p.wait_for_timeout(300)
    p.tap('.ts-ideas .ts-rpg-close'); p.wait_for_timeout(2000)
    check('closed while thinking: nothing appears', not opened() and p.evaluate("document.querySelector('.ts-ideas').hidden"))
    n2 = calls()
    p.wait_for_timeout(1500)
    check('no background requests', calls() == n2)
    check('reopening asks again (fresh request)', (open_ideas(), p.wait_for_timeout(300), calls())[2] == n2 + 1)
    p.keyboard.press('Escape'); p.wait_for_timeout(400)
    check('Escape closes', not opened())
    check('no page errors', not errs, errs[:2])
    p.evaluate("SillyTavern.getContext = window.__tsGC; 0")
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
