import os, sys, json
# Pin a memory (ui/memory.js, v0.4.0). Usage: python3 memory.py [halo|studio|original]; env TS_URL
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8002'); OUT = '/tmp/ts-mem'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
NOTE = "(SillyTavern.getContext().extensionPrompts?.tavernshell_memories?.value||'')"
META = "(SillyTavern.getContext().chatMetadata?.ts_memories||[])"
PROMPT = """(async()=>{const c=SillyTavern.getContext();let got='';const f=(d)=>{got=JSON.stringify(d.chat||d)};
    c.eventSource.on(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);
    try{await c.generate('normal',{},true)}catch(e){}
    c.eventSource.removeListener(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);return got})()"""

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

    boot()
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)

    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    open_char('Quiet Cafe')
    p.evaluate("(()=>{const c=SillyTavern.getContext();const m={name:c.name1,is_user:true,send_date:Date.now(),mes:'My secret is that I am afraid of thunder.'};c.chat.push(m);c.addOneMessage(m);})()")
    p.wait_for_timeout(800)
    check('empty: nothing injected', p.evaluate(NOTE) == '')
    n = p.evaluate("document.querySelectorAll('#chat .mes').length")
    check('menu item exists in every message', p.evaluate("[...document.querySelectorAll('#chat .mes')].every(m=>m.querySelector('.ts-mem-item'))"), n)

    def open_menu(i):
        p.evaluate(f"document.querySelectorAll('#chat .mes')[{i}].querySelector('.mes_ellipses, .extraMesButtonsHint')?.click()"); p.wait_for_timeout(500)
    def pin_via_menu(i):
        open_menu(i)
        vis = p.evaluate(f"!!document.querySelectorAll('#chat .mes')[{i}].querySelector('.extraMesButtons.visible')")
        it = p.locator(f"#chat .mes >> nth={i} >> .ts-mem-item")
        it.tap(); p.wait_for_timeout(700)
        return vis
    last = n - 1
    vis = pin_via_menu(last)
    check('"…" menu opened and shows "Remember this"', vis)
    p.screenshot(path=f'{OUT}/{SKIN}-1-menu.png')
    check('saved in chat metadata', p.evaluate(META + ".length") == 1 and 'thunder' in p.evaluate(META)[0]['text'])
    check('speaker saved', p.evaluate(META)[0]['who'] != '')
    check('menu closed after pin', not p.evaluate("!!document.querySelector('.extraMesButtons.visible')"))
    check('toast "Remembered"', p.evaluate("[...document.querySelectorAll('.toast-message, #toast-container *')].some(e=>e.textContent.trim()==='Remembered')"))
    check('pin mark shows in header', p.evaluate(f"!!document.querySelectorAll('#chat .mes')[{last}].querySelector('.ts-mem-mark')") and
          p.evaluate(f"getComputedStyle(document.querySelectorAll('#chat .mes')[{last}].querySelector('.ts-mem-mark')).display") != 'none')
    note = p.evaluate(NOTE)
    check('injection text', note.startswith('Key facts to remember:\n- ') and 'afraid of thunder' in note, note[:80])
    sent = p.evaluate(PROMPT)
    check('injection reaches the prompt', 'Key facts to remember' in sent and 'afraid of thunder' in sent, len(sent))
    p.screenshot(path=f'{OUT}/{SKIN}-2-mark.png')
    # duplicate
    pin_via_menu(last)
    check('duplicate ignored', p.evaluate(META + ".length") == 1)
    # selection
    p.evaluate("""(()=>{const t=document.querySelector('#chat .mes[mesid="0"] .mes_text');const r=document.createRange();const w=document.createTreeWalker(t,NodeFilter.SHOW_TEXT);const n=w.nextNode();r.setStart(n,0);r.setEnd(n,Math.min(n.length,12));const s=getSelection();s.removeAllRanges();s.addRange(r);})()""")
    p.wait_for_timeout(300)
    sel = p.evaluate("getSelection().toString().trim()")
    p.evaluate("document.querySelector('#chat .mes[mesid=\"0\"] .ts-mem-item').click()"); p.wait_for_timeout(500)
    m = p.evaluate(META)
    check('selection used instead of the whole message', len(m) == 2 and m[1]['text'] == sel, m[1]['text'] if len(m) > 1 else '')
    # long message trimmed
    p.evaluate("(()=>{const c=SillyTavern.getContext();const m={name:c.name2,is_user:false,send_date:Date.now()+5,mes:'Lorem ipsum dolor sit amet. '.repeat(30)};c.chat.push(m);c.addOneMessage(m);})()"); p.wait_for_timeout(800)
    p.evaluate("document.querySelector('#chat .mes:last-child .ts-mem-item').click()"); p.wait_for_timeout(500)
    m = p.evaluate(META)
    check('long message trimmed to ~300', len(m) == 3 and 280 <= len(m[2]['text']) <= 302, len(m[2]['text']) if len(m) > 2 else '')
    # reload
    p.wait_for_timeout(2500); cafe = p.evaluate("SillyTavern.getContext().chatId"); boot(); open_char('Quiet Cafe')
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)  # a fresh sandbox page opens a NEW chat on select
    check('saved after reload (chat file)', p.evaluate(META + ".length") == 3, p.evaluate(META + ".length"))
    check('injection back after reload', 'afraid of thunder' in p.evaluate(NOTE))
    check('mark shows after reload', p.evaluate("document.querySelectorAll('#chat .mes .ts-mem-mark').length") >= 1)
    # sheet
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:memories'))"); p.wait_for_timeout(700)
    rows = p.evaluate("document.querySelectorAll('.ts-mem-row').length")
    check('sheet lists 3 memories', rows == 3, rows)
    p.screenshot(path=f'{OUT}/{SKIN}-3-sheet.png')
    # edit
    p.tap('.ts-mem-row >> nth=0 >> .ts-mem-text'); p.wait_for_timeout(300)
    p.fill('.ts-mem-edit', 'Edited fact about thunder'); p.keyboard.press('Enter'); p.wait_for_timeout(500)
    check('tap-to-edit saves', p.evaluate(META)[0]['text'] == 'Edited fact about thunder' and 'Edited fact' in p.evaluate(NOTE))
    p.screenshot(path=f'{OUT}/{SKIN}-4-edited.png')
    # delete
    for k in range(3):
        p.tap('.ts-mem-del >> nth=0'); p.wait_for_timeout(500)
    check('delete removes all', p.evaluate(META + ".length") == 0)
    check('injection removed when empty', p.evaluate(NOTE) == '')
    check('empty hint shown', p.evaluate("!!document.querySelector('.ts-mem .ts-rpg-empty')"))
    check('marks removed', p.evaluate("document.querySelectorAll('#chat .mes .ts-mem-mark').length") == 0)
    p.screenshot(path=f'{OUT}/{SKIN}-5-empty.png')
    p.evaluate("document.querySelector('.ts-mem .ts-rpg-close').click()"); p.wait_for_timeout(400)
    # per chat: pin in cafe, other chat none
    p.evaluate("document.querySelector('#chat .mes:last-child .ts-mem-item').click()"); p.wait_for_timeout(500)
    p.wait_for_timeout(2500)
    check('pinned again (cafe)', p.evaluate(META + ".length") == 1)
    open_char('Ashen Quest')
    check('other chat: no memories, no note', p.evaluate(META + ".length") == 0 and p.evaluate(NOTE) == '')
    p.evaluate(f"SillyTavern.getContext().selectCharacterById(SillyTavern.getContext().characters.findIndex(c=>c.name==='Quiet Cafe'))"); p.wait_for_timeout(2500)
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    check('back in cafe: memory still there', p.evaluate(META + ".length") == 1 and p.evaluate(NOTE) != '')
    p.evaluate("SillyTavern.getContext().chatMetadata.ts_memories=undefined; delete SillyTavern.getContext().chatMetadata.ts_memories; SillyTavern.getContext().saveMetadata()"); p.wait_for_timeout(800)
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
