import os, sys, json
# Director (ui/director.js, v0.5.0). Usage: python3 director.py [halo|studio|original]; env TS_URL
# The AI is a stub: the chat-completion request is intercepted, so the real prompt ST builds can be read.
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8001'); OUT = '/tmp/ts-director'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('SKIN', 'halo')
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
NOTE = "(SillyTavern.getContext().extensionPrompts?.tavernshell_director?.value||'')"
META = "(SillyTavern.getContext().chatMetadata?.ts_director||null)"
NCHAT = "SillyTavern.getContext().chat.length"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []; reqs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    def fake_ai(route, request):
        reqs.append(request.post_data or '')
        route.fulfill(status=200, content_type='application/json', body=json.dumps({'choices': [{'message': {'role': 'assistant', 'content': 'Stub reply %d.' % len(reqs)}, 'finish_reason': 'stop'}]}))
    p.route('**/api/backends/chat-completions/generate', fake_ai)
    sent_with = lambda i: "Director's note" in reqs[i]

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')
    def connect():
        p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
        p.evaluate("SillyTavern.getContext().chatCompletionSettings.stream_openai=false")
        p.evaluate("import('/script.js').then(m=>m.setOnlineStatus('Connected'))"); p.wait_for_timeout(400)
    def open_char(name):
        idx = p.evaluate(f"SillyTavern.getContext().characters.findIndex(c=>c.name==={json.dumps(name)})")
        p.evaluate(f"SillyTavern.getContext().selectCharacterById({idx})"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"):
                p.keyboard.press('Escape'); p.wait_for_timeout(400)
    def sheet_open(): return p.evaluate("document.querySelector('.ts-dir').classList.contains('ts-open')")
    def open_sheet():
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:director'))"); p.wait_for_timeout(600)
    def wait_reply(n):
        for _ in range(30):
            if len(reqs) >= n and not p.evaluate("document.getElementById('mes_stop') && getComputedStyle(document.getElementById('mes_stop')).display!=='none'"): break
            p.wait_for_timeout(200)
        p.wait_for_timeout(500)
    strip_vis = lambda: p.evaluate("(()=>{const e=document.getElementById('ts-dir');return !!e&&!e.hidden&&e.offsetParent!==null})()")

    boot()
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    connect(); open_char('Mira')
    p.evaluate("(()=>{const c=SillyTavern.getContext();const m={name:c.name1,is_user:true,send_date:Date.now(),mes:'We sit by the window and watch the rain.'};c.chat.push(m);c.addOneMessage(m);})()"); p.wait_for_timeout(600)
    p.evaluate("SillyTavern.getContext().chatMetadata.ts_director=undefined; delete SillyTavern.getContext().chatMetadata.ts_director")
    check('start: no note, no strip', p.evaluate(NOTE) == '' and not strip_vis())

    # --- hub tile opens the sheet ---
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:story-tools'))"); p.wait_for_timeout(600)
    p.tap('.ts-stools-tile[data-ev="ts:director"]'); p.wait_for_timeout(900)
    check('Story tools "Direct" tile opens the sheet', sheet_open())
    check('sheet title', p.inner_text('.ts-dir .ts-rpg-name') == 'Direct the story')
    check('Clear hidden when no note', p.evaluate("document.querySelector('.ts-dir-clear').hidden"))
    check('default mode is "Next reply only"', p.evaluate("document.querySelector('.ts-dir-seg button.on').dataset.mode") == 'once')
    p.screenshot(path=f'{OUT}/{SKIN}-1-sheet.png')
    # chips
    p.tap('.ts-dir-chip >> text=Time skip'); p.tap('.ts-dir-chip >> text=More dialogue'); p.tap('.ts-dir-chip >> text=More dialogue')
    v = p.input_value('.ts-dir-ta')
    check('chips fill/append (no duplicate)', v == 'Skip ahead a few hours. Focus on dialogue.', v)
    p.fill('.ts-dir-ta', 'A stranger knocks at the door with a letter. [x]')
    p.screenshot(path=f'{OUT}/{SKIN}-2-filled.png')
    n0 = p.evaluate(NCHAT)
    p.tap('.ts-dir-save'); p.wait_for_timeout(700)
    m = p.evaluate(META)
    check('Save: metadata saved (brackets stripped)', m == {'text': 'A stranger knocks at the door with a letter. x', 'mode': 'once'}, m)
    note = p.evaluate(NOTE)
    check('injection has the wrapper and text', note.startswith("[Director's note: in your next reply, make this happen. Never mention, quote or explain this note.") and 'stranger knocks' in note, note[:60])
    check('sheet closed after Save', not sheet_open())
    check('strip shows above the message box', strip_vis())
    lab = p.inner_text('#ts-dir .ts-dir-lbl')
    check('strip text', lab.startswith('Directing: A stranger knocks'), lab)
    g = p.evaluate("(()=>{const s=document.getElementById('ts-dir').getBoundingClientRect(),f=document.getElementById('send_form').getBoundingClientRect(),x=document.querySelector('#ts-dir .ts-dir-x').getBoundingClientRect();return {sb:s.bottom,ft:f.top,sl:s.left,sr:s.right,h:s.height,xw:x.width,xh:x.height,vw:innerWidth}})()")
    check('strip sits above the input bar, inside the screen, slim', g['sb'] <= g['ft'] + 0.5 and g['sl'] >= 0 and g['sr'] <= g['vw'] and g['h'] <= 44, g)
    check('✕ tap target ≥ 38x38', g['xw'] >= 38 and g['xh'] >= 38)
    p.screenshot(path=f'{OUT}/{SKIN}-3-chat-strip.png')
    check('saving adds no chat message', p.evaluate(NCHAT) == n0)
    n_before = p.evaluate(NCHAT)
    # tap text reopens the sheet with the note
    p.tap('#ts-dir .ts-dir-open'); p.wait_for_timeout(700)
    check('tap on strip text opens the sheet with the note', sheet_open() and 'stranger knocks' in p.input_value('.ts-dir-ta') and not p.evaluate("document.querySelector('.ts-dir-clear').hidden"))
    p.screenshot(path=f'{OUT}/{SKIN}-4-reopen.png')
    # dry run keeps the note and includes it
    got = p.evaluate("""(async()=>{const c=SillyTavern.getContext();let got='';const f=(d)=>{got=JSON.stringify(d.chat||d)};
        c.eventSource.on(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);
        try{await c.generate('normal',{},true)}catch(e){}
        c.eventSource.removeListener(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);return got})()""")
    check('dry run: note in the prompt and NOT used up', 'stranger knocks' in got and p.evaluate(META) is not None)
    # --- Save and write reply ---
    p.fill('.ts-dir-ta', 'The storm knocks the lights out.')
    p.tap('.ts-dir-go'); wait_reply(1)
    check('Save and write reply: the AI request started', len(reqs) == 1, len(reqs))
    check('...and the request contains the note', len(reqs) == 1 and sent_with(0) and 'storm knocks the lights out' in reqs[0])
    chat = p.evaluate("SillyTavern.getContext().chat.map(m=>[m.is_user,m.mes.slice(0,30)])")
    check('exactly one new message, from the AI, no empty user message', p.evaluate(NCHAT) == n_before + 1 and not chat[-1][0] and chat[-1][1].startswith('Stub reply'), chat[-2:])
    check('the note is NOT in the chat text', not p.evaluate("[...document.querySelectorAll('#chat .mes_text')].some(e=>/Director|storm knocks/.test(e.textContent))"))
    check('"next reply only": note removed after the reply', p.evaluate(META) is None and p.evaluate(NOTE) == '' and not strip_vis())
    p.evaluate("document.getElementById('send_but').click()"); wait_reply(2)
    check('second reply: the prompt has no note', len(reqs) == 2 and not sent_with(1))
    # --- Always mode ---
    open_sheet(); p.fill('.ts-dir-ta', 'Keep the scene tense.'); p.tap('.ts-dir-seg button[data-mode="always"]')
    p.screenshot(path=f'{OUT}/{SKIN}-5-always.png')
    p.tap('.ts-dir-save'); p.wait_for_timeout(500)
    check('always: strip says every reply', strip_vis() and 'every reply' in p.inner_text('#ts-dir .ts-dir-lbl'))
    p.screenshot(path=f'{OUT}/{SKIN}-6-always-strip.png')
    for k in (3, 4):
        p.evaluate("document.getElementById('send_but').click()"); wait_reply(k)
    check('always: note in both following requests', len(reqs) == 4 and sent_with(2) and sent_with(3))
    check('always: note still active afterwards', p.evaluate(META) is not None and strip_vis())
    p.tap('#ts-dir .ts-dir-x'); p.wait_for_timeout(500)
    check('✕ clears note, meta, injection, strip', p.evaluate(META) is None and p.evaluate(NOTE) == '' and not strip_vis())
    p.evaluate("document.getElementById('send_but').click()"); wait_reply(5)
    check('after ✕ the next request has no note', len(reqs) == 5 and not sent_with(4))
    # --- Idea hand-off ---
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:director-set',{detail:{text:'A cat jumps on the table.',mode:'once'}}))"); p.wait_for_timeout(500)
    check('ts:director-set sets the note without opening the sheet', p.evaluate(META) == {'text': 'A cat jumps on the table.', 'mode': 'once'} and not sheet_open() and strip_vis())
    check('toast "Direction set"', p.evaluate("[...document.querySelectorAll('.toast-message, #toast-container *')].some(e=>e.textContent.trim()==='Direction set')"))
    # --- Clear button ---
    open_sheet(); p.tap('.ts-dir-clear'); p.wait_for_timeout(500)
    check('sheet Clear removes the note', p.evaluate(META) is None and not strip_vis())
    # --- reload keeps it ---
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:director-set',{detail:{text:'Reload test note.',mode:'always'}}))"); p.wait_for_timeout(2500)
    cafe = p.evaluate("SillyTavern.getContext().chatId")
    boot(); connect(); open_char('Mira')
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    check('after reload the note is in the chat file', (p.evaluate(META) or {}).get('text') == 'Reload test note.', p.evaluate(META))
    check('after reload: injection and strip are back', 'Reload test note' in p.evaluate(NOTE) and strip_vis())
    # other chat: nothing
    open_char('Kael Riven')
    check('other chat: no note, no strip', p.evaluate(NOTE) == '' and not strip_vis())
    # Escape / scrim close
    open_sheet(); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    check('Escape closes the sheet', not sheet_open())
    p.evaluate(f"SillyTavern.getContext().selectCharacterById(SillyTavern.getContext().characters.findIndex(c=>c.name==='Mira'))"); p.wait_for_timeout(2500)
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    p.tap('#ts-dir .ts-dir-x'); p.wait_for_timeout(2500)   # leave the chat file clean
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
