import os, sys, json
# Message bookmarks (ui/bookmarks.js, v0.4.2). Usage: python3 bookmarks.py [halo|studio|original]; env TS_URL, TS_SANDBOX
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8002'); OUT = '/tmp/ts-bookmarks'; os.makedirs(OUT, exist_ok=True)
SANDBOX = os.environ.get('TS_SANDBOX', '/home/claude/sandbox-ct2')
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
BM = "(SillyTavern.getContext().extensionSettings.TavernShell.bookmarks||[])"
EVIL = 'Bookmark me <img src=x onerror=window.__pwn=1> about thunder **bold** ```code block``` end'
SEED_FILE = 'bm-seed-chat'

def seed_chat(avatar, name):
    d = os.path.join(SANDBOX, 'data/default-user/chats', avatar.replace('.png', ''))
    os.makedirs(d, exist_ok=True)
    lines = [{"user_name": "User", "character_name": name, "create_date": "2026-12-01@10h00m00s", "chat_metadata": {}}]
    for i in range(130):
        lines.append({"name": 'User' if i % 2 else name, "is_user": bool(i % 2), "is_system": False,
                      "send_date": f"2026-12-01T10:{i // 60:02d}:{i % 60:02d}.000Z", "mes": f"Seed message number {i}. " + "Filler words to make it a few lines long. " * 3, "extra": {}})
    with open(os.path.join(d, SEED_FILE + '.jsonl'), 'w') as f:
        f.write('\n'.join(json.dumps(x) for x in lines) + '\n')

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
    def open_menu(sel):
        p.evaluate(f"document.querySelector('{sel}').querySelector('.mes_ellipses, .extraMesButtonsHint')?.click()"); p.wait_for_timeout(500)
    def bm_via_menu(mesid):
        sel = f'#chat .mes[mesid="{mesid}"]'
        open_menu(sel)
        vis = p.evaluate(f"!!document.querySelector('{sel} .extraMesButtons.visible')")
        p.locator(f"{sel} .ts-bm-item").tap(); p.wait_for_timeout(700)
        return vis
    def toast(text):
        return p.evaluate("t=>[...document.querySelectorAll('#toast-container *')].some(e=>e.children.length===0&&e.textContent.includes(t))", text)
    def clear_toasts(): p.evaluate("window.toastr&&toastr.clear()"); p.wait_for_timeout(200)
    def open_sheet():
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:bookmarks'))"); p.wait_for_timeout(700)
    def close_sheet():
        p.evaluate("document.querySelector('.ts-bm .ts-rpg-close').click()"); p.wait_for_timeout(500)
    def rows(): return p.evaluate("document.querySelectorAll('.ts-bm-row').length")
    def in_view(sel):
        return p.evaluate("""s=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect(),c=document.getElementById('chat').getBoundingClientRect();
            return r.height>0&&r.top>=c.top-2&&r.bottom<=c.bottom+2}""", sel)

    boot()
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    p.evaluate("(()=>{const t=SillyTavern.getContext().extensionSettings.TavernShell; t.bookmarks=[]; SillyTavern.getContext().saveSettingsDebounced();})()")

    # a second character gets a seeded chat file with 130 messages
    other = p.evaluate("(()=>{const c=SillyTavern.getContext().characters.find(c=>c.name==='Kael Riven'); return {avatar:c.avatar,name:c.name}})()")
    seed_chat(other['avatar'], other['name'])

    open_char('Mira')
    p.evaluate(f"""(async()=>{{const c=SillyTavern.getContext();
        for(const [i,t] of [[1,{json.dumps(EVIL)}],[2,'Second saved line about rain'],[3,'Third plain line']]){{
          const m={{name:c.name1,is_user:true,send_date:'2026-12-02T09:00:0'+i+'.000Z',mes:t}};c.chat.push(m);c.addOneMessage(m);}}
        await c.saveChat();}})()""")
    p.wait_for_timeout(1200)
    n = p.evaluate("document.querySelectorAll('#chat .mes').length")
    cafe = p.evaluate("SillyTavern.getContext().chatId")
    m1, m2, m3 = n - 3, n - 2, n - 1
    check('menu item exists in every message', p.evaluate("[...document.querySelectorAll('#chat .mes')].every(m=>m.querySelector('.ts-bm-item'))"), n)

    # ---- save through the real menu ----
    vis = bm_via_menu(m1)
    check('"…" menu opened', vis)
    p.screenshot(path=f'{OUT}/{SKIN}-1-menu.png')
    e = p.evaluate(BM)
    check('entry saved in settings', len(e) == 1 and e[0]['kind'] == 'char' and e[0]['file'] == cafe and e[0]['idx'] == m1 and e[0]['d'] == '2026-12-02T09:00:01.000Z', e[:1])
    check('entry fields (who, avatar, chat, at)', e and e[0]['who'] and e[0]['avatar'].endswith('.png') and e[0]['chat'] == 'Mira' and e[0]['at'] > 1e12 and e[0]['id'] and e[0]['groupId'] == '')
    check('text clipped, markdown and ``` stripped', e and 'thunder' in e[0]['text'] and '**' not in e[0]['text'] and 'code block' not in e[0]['text'] and len(e[0]['text']) <= 161, e[0]['text'] if e else '')
    check('menu closed after bookmarking', not p.evaluate("!!document.querySelector('.extraMesButtons.visible')"))
    check('toast "Bookmarked"', toast('Bookmarked'))
    sel = f'#chat .mes[mesid="{m1}"]'
    check('mark in header + class ts-bookmarked', p.evaluate(f"!!document.querySelector('{sel} .ts-bm-mark')") and p.evaluate(f"document.querySelector('{sel}').classList.contains('ts-bookmarked')")
          and p.evaluate(f"getComputedStyle(document.querySelector('{sel} .ts-bm-mark')).display") != 'none')
    check('no injection from message text', p.evaluate("window.__pwn") is None and p.evaluate("!document.querySelector('.ts-bm img[src=\"x\"], #toast-container img')"))
    # ---- thumbtack + bookmark together ----
    p.evaluate(f"document.querySelector('{sel} .ts-mem-item').click()"); p.wait_for_timeout(700)
    both = p.evaluate(f"""(()=>{{const m=document.querySelector('{sel}');const a=m.querySelector('.ts-mem-mark'),b=m.querySelector('.ts-bm-mark');
        if(!a||!b)return null;const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
        return {{gap:Math.round((b.offsetLeft-a.offsetLeft-a.offsetWidth)*10)/10, same:Math.abs((ra.top+ra.bottom)/2-(rb.top+rb.bottom)/2)<4, order:a.compareDocumentPosition(b)&4?'mem-first':'bm-first'}}}})()""")
    check('thumbtack and bookmark marks side by side', both and both['same'] and 3 <= both['gap'] <= 5 and both['order'] == 'mem-first', both)
    p.screenshot(path=f'{OUT}/{SKIN}-2-marks.png', clip={'x': 0, 'y': 150, 'width': 390, 'height': 694})
    p.evaluate("SillyTavern.getContext().chatMetadata.ts_memories=undefined; SillyTavern.getContext().saveMetadata()")
    # ---- survives reload ----
    p.wait_for_timeout(2500)
    boot(); open_char('Mira')
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(cafe)})"); p.wait_for_timeout(2500)
    check('bookmark survives reload (settings)', len(p.evaluate(BM)) == 1, len(p.evaluate(BM)))
    check('mark shows after reload', p.evaluate(f"!!document.querySelector('#chat .mes[mesid=\"{m1}\"] .ts-bm-mark')"))
    # ---- toggle off / on / dedup ----
    clear_toasts()
    bm_via_menu(m1)
    check('tap again removes it', len(p.evaluate(BM)) == 0 and p.evaluate(f"!document.querySelector('{sel} .ts-bm-mark') && !document.querySelector('{sel}').classList.contains('ts-bookmarked')"))
    check('toast "Bookmark removed"', toast('Bookmark removed'))
    bm_via_menu(m1); bm_via_menu(m1); bm_via_menu(m1)
    check('dedup: on/off/on leaves exactly one', len(p.evaluate(BM)) == 1)
    bm_via_menu(m2)
    check('second message saved', len(p.evaluate(BM)) == 2)
    # ---- sheet ----
    open_sheet()
    check('sheet: header + "2 saved"', p.evaluate("document.querySelector('.ts-bm .ts-rpg-name').textContent") == 'Bookmarks' and p.evaluate("document.querySelector('.ts-bm .ts-rpg-when').textContent") == '2 saved')
    check('sheet: default scope "This chat"', p.evaluate("document.querySelector('.ts-bm-pill.on').dataset.scope") == 'chat' and rows() == 2)
    check('sheet: newest first', p.evaluate("document.querySelector('.ts-bm-row .ts-bm-snip').textContent").find('rain') >= 0)
    check('sheet: no HTML from message text', p.evaluate("window.__pwn") is None and p.evaluate("document.querySelectorAll('.ts-bm-list img[src=\"x\"], .ts-bm-list [onerror]').length") == 0)
    check('sheet: avatar picture', p.evaluate("!!document.querySelector('.ts-bm-pic img[src*=\"/thumbnail?type=avatar\"]')"))
    check('sheet: delete button 40px', p.evaluate("(()=>{const r=document.querySelector('.ts-bm-del').getBoundingClientRect();return r.width>=40&&r.height>=40})()"))
    check('sheet: no sideways overflow', p.evaluate("(()=>{const s=document.querySelector('.ts-bm .ts-rpg-sheet');return s.scrollWidth<=s.clientWidth+1 && document.querySelector('.ts-bm-list').scrollWidth<=document.querySelector('.ts-bm-list').clientWidth+1})()"))
    p.screenshot(path=f'{OUT}/{SKIN}-3-sheet.png')
    # filter
    p.locator('.ts-bm-filter').tap(); p.keyboard.type('thunder'); p.wait_for_timeout(300)
    check('filter by text', rows() == 1 and p.evaluate("!!document.querySelector('.ts-bm-hit')"))
    p.screenshot(path=f'{OUT}/{SKIN}-4-filter.png')
    p.fill('.ts-bm-filter', 'zzzz'); p.wait_for_timeout(300)
    check('filter: nothing matches', rows() == 0 and 'Nothing matches' in p.evaluate("document.querySelector('.ts-bm-list .ts-rpg-empty').textContent"))
    p.fill('.ts-bm-filter', 'mira'); p.wait_for_timeout(300)
    check('filter by character name', rows() == 2)
    p.fill('.ts-bm-filter', ''); p.wait_for_timeout(300)
    close_sheet()
    # ---- seed entries in another chat (+ a deleted message + a vanished chat) ----
    p.evaluate(f"""(()=>{{const t=SillyTavern.getContext().extensionSettings.TavernShell; const o={json.dumps(other)};
        const base={{kind:'char',avatar:o.avatar,groupId:'',file:{json.dumps(SEED_FILE)},chat:o.name}};
        t.bookmarks.push({{...base,id:'seed1',idx:6,d:'2026-12-01T10:00:06.000Z',who:o.name,text:'Seed message number 6. Filler words',at:Date.now()-1000}});
        t.bookmarks.push({{...base,id:'seed2',idx:7,d:'gone-forever',who:'Nobody',text:'A line that was deleted from the chat',at:Date.now()-2000}});
        t.bookmarks.push({{...base,id:'seed3',file:'no-such-chat-file',idx:1,d:'x',who:'Nobody',text:'Chat that vanished',at:Date.now()-3000}});
        SillyTavern.getContext().saveSettingsDebounced();}})()""")
    open_sheet()
    check('This chat: only this chat', rows() == 2 and p.evaluate("document.querySelector('.ts-bm .ts-rpg-when').textContent") == '5 saved')
    p.tap('.ts-bm-pill[data-scope="all"]'); p.wait_for_timeout(300)
    check('All chats: everything', rows() == 5, rows())
    p.screenshot(path=f'{OUT}/{SKIN}-5-all.png')
    p.tap('.ts-bm-pill[data-scope="chat"]'); p.wait_for_timeout(300)
    check('back to This chat', rows() == 2)
    # tap the bookmark of a vanished chat: toast, no new chat file is created
    files_before = p.evaluate(f"(async()=>{{const c=SillyTavern.getContext();const r=await fetch('/api/chats/search',{{method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify({{query:'',avatar_url:{json.dumps(other['avatar'])}}})}});return (await r.json()).length}})()")
    p.tap('.ts-bm-pill[data-scope="all"]'); p.wait_for_timeout(300)
    clear_toasts()
    p.locator('.ts-bm-row', has_text='Chat that vanished').locator('.ts-bm-main').tap(); p.wait_for_timeout(1500)
    check('vanished chat: toast, sheet closed', toast('Could not open that chat') and not p.evaluate("document.querySelector('.ts-bm').classList.contains('ts-open')"))
    files_after = p.evaluate(f"(async()=>{{const c=SillyTavern.getContext();const r=await fetch('/api/chats/search',{{method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify({{query:'',avatar_url:{json.dumps(other['avatar'])}}})}});return (await r.json()).length}})()")
    check('vanished chat: no new chat created', files_before == files_after and p.evaluate("SillyTavern.getContext().chatId") == cafe, f'{files_before}/{files_after}')
    # tap a bookmark in another chat -> opens it, message in view
    open_sheet(); p.tap('.ts-bm-pill[data-scope="all"]'); p.wait_for_timeout(300)
    p.locator('.ts-bm-row', has_text='Seed message number 6').locator('.ts-bm-main').tap(); p.wait_for_timeout(1000)
    p.wait_for_function(f"SillyTavern.getContext().chatId==={json.dumps(SEED_FILE)}", timeout=10000); p.wait_for_timeout(2500)
    check('other chat opened', p.evaluate("SillyTavern.getContext().chatId") == SEED_FILE and p.evaluate("SillyTavern.getContext().characters[SillyTavern.getContext().characterId].name") == other['name'])
    check('sheet closed after tap', not p.evaluate("document.querySelector('.ts-bm').classList.contains('ts-open')"))
    check('message 6 is in the viewport', in_view('#chat .mes[mesid="6"]'))
    p.screenshot(path=f'{OUT}/{SKIN}-6-jumped.png')
    # same chat already open: jump without reload
    p.evaluate("document.getElementById('chat').scrollTo(0, document.getElementById('chat').scrollHeight)"); p.wait_for_timeout(800)
    p.evaluate("window.__same=1"); open_sheet()
    check('sheet in new chat: default This chat shows its bookmarks', p.evaluate("document.querySelector('.ts-bm-pill.on').dataset.scope") == 'chat' and rows() == 2, rows())
    p.locator('.ts-bm-row', has_text='Seed message number 6').locator('.ts-bm-main').tap(); p.wait_for_timeout(2500)
    check('already-open chat: no reload, still in view', in_view('#chat .mes[mesid="6"]') and p.evaluate("window.__same") == 1)
    # deleted message
    open_sheet(); clear_toasts()
    p.locator('.ts-bm-row', has_text='deleted from the chat').locator('.ts-bm-main').tap(); p.wait_for_timeout(1500)
    check('deleted message: toast, no crash', toast('edited or deleted') and p.evaluate("document.querySelectorAll('#chat .mes').length") > 0)
    # real delete of a message that is bookmarked -> mark disappears from the next message / jump fails nicely
    # delete button
    open_sheet(); clear_toasts()
    before = rows(); p.tap('.ts-bm-del >> nth=0'); p.wait_for_timeout(500)
    check('delete button removes at once + toast', rows() == before - 1 and len(p.evaluate(BM)) == 4 and toast('Bookmark removed'), f'{before}->{rows()}')
    p.tap('.ts-bm-pill[data-scope="all"]'); p.wait_for_timeout(300)
    while rows(): p.tap('.ts-bm-del >> nth=0'); p.wait_for_timeout(300)
    check('all removed, empty state text', len(p.evaluate(BM)) == 0 and p.evaluate("document.querySelector('.ts-bm-list .ts-rpg-empty').textContent") == 'No bookmarks yet. Open a message\'s "…" menu and tap "Bookmark".')
    p.screenshot(path=f'{OUT}/{SKIN}-7-empty.png')
    close_sheet()
    # ---- home screen (no chat open) ----
    p.evaluate("[...document.querySelectorAll('#option_close_chat')].forEach(e=>e.click())"); p.wait_for_timeout(2500)
    p.evaluate("(()=>{const t=SillyTavern.getContext().extensionSettings.TavernShell;t.bookmarks=[{id:'h1',kind:'char',avatar:'x.png',groupId:'',file:'f',chat:'Someone',idx:0,d:'1',who:'Someone',text:'Home screen row',at:Date.now()}]})()")
    open_sheet()
    check('home screen: opens on All chats, "This chat" disabled', p.evaluate("document.querySelector('.ts-bm-pill.on').dataset.scope") == 'all' and p.evaluate("document.querySelector('.ts-bm-pill[data-scope=\"chat\"]').disabled") and rows() == 1)
    p.screenshot(path=f'{OUT}/{SKIN}-8-home.png')
    close_sheet()
    p.evaluate("(()=>{const t=SillyTavern.getContext().extensionSettings.TavernShell;t.bookmarks=[];SillyTavern.getContext().saveSettingsDebounced();})()")
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
