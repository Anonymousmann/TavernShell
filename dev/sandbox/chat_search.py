import os, sys, json, time, shutil
# Search all chats (ui/chat-search.js, v0.4.2). Usage: python3 chat_search.py [original|studio|halo]; env TS_URL, TS_ST (sandbox dir)
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8001'); ST = os.environ.get('TS_ST', '/home/claude/sandbox-ct1')
OUT = '/tmp/ts-chat-search'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'original'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
CHATS = f'{ST}/data/default-user/chats'
seeded = []

def write_chat(avatar_name, char, stamp, msgs, tag):
    d = f'{CHATS}/{avatar_name}'; os.makedirs(d, exist_ok=True)
    fn = f'{char} - {stamp}'
    lines = [json.dumps({'user_name': 'User', 'character_name': char, 'create_date': stamp, 'chat_metadata': {}})]
    for i, (who, text) in enumerate(msgs):
        lines.append(json.dumps({'name': 'User' if who == 'u' else char, 'is_user': who == 'u', 'is_system': False,
                                 'send_date': f'{stamp[:10]}T10:{i // 60:02d}:{i % 60:02d}.000Z', 'mes': text, 'extra': {}}))
    path = f'{d}/{fn}.jsonl'; open(path, 'w').write('\n'.join(lines) + '\n'); seeded.append(path)
    return fn, path, lines

FILL = ('The wind carried the smell of salt and tar along the quay while gulls argued over the day\'s catch, and nobody on the long pier '
        'seemed to be in any hurry to go home. ')
def filler(n, start='c'):
    return [(('u' if (i % 2) == (0 if start == 'u' else 1) else 'c'), f'{FILL}Line {i}.') for i in range(n)]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')
    def ev(js): return p.evaluate(js)
    def dismiss_popups():
        for _ in range(3):
            if ev("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    def open_chat(avatar, file):
        ev(f"(async()=>{{const c=SillyTavern.getContext();const i=c.characters.findIndex(x=>x.avatar==={json.dumps(avatar)});await c.selectCharacterById(String(i));}})()")
        p.wait_for_timeout(2000); dismiss_popups()
        ev(f"SillyTavern.getContext().openCharacterChat({json.dumps(file)})"); p.wait_for_timeout(2500); dismiss_popups()
    def close_chat():
        ev("(()=>{const e=[...document.querySelectorAll('#option_close_chat')].find(x=>x.offsetParent); if(e) e.click(); })()"); p.wait_for_timeout(1500)
    def open_sheet(): ev("document.dispatchEvent(new CustomEvent('ts:search-chats'))"); p.wait_for_timeout(700)
    def close_sheet(): p.tap('.ts-cs .ts-rpg-close'); p.wait_for_timeout(500)
    def settle():
        p.wait_for_timeout(550)
        p.wait_for_function("!document.querySelector('.ts-cs-bar').classList.contains('on')", timeout=20000); p.wait_for_timeout(300)
    def type_q(q):
        p.fill('.ts-cs-input', ''); p.wait_for_timeout(100)
        p.locator('.ts-cs-input').press_sequentially(q, delay=50)
    def groups():
        return ev("[...document.querySelectorAll('.ts-cs-chat')].map(c=>({name:c.querySelector('.ts-cs-name').textContent,file:c.querySelector('.ts-cs-file').textContent,"
                  "n:c.querySelector('.ts-cs-n').textContent,part:!!c.closest('.ts-cs-partial'),snips:c.querySelectorAll('.ts-cs-snip').length}))")
    def pick(avatar_hint):
        return ev("(()=>{const l=SillyTavern.getContext().characters;return l.map(c=>({n:c.name,a:c.avatar}))})()")

    boot()
    chars = pick(None)
    A = next(c for c in chars if c['a'] == 'Charlotte.png'); B = next(c for c in chars if c['a'] == 'Mira.png')
    nchars = len(chars)
    # ---- seed ----
    a1 = [('c', 'Welcome back to the harbour.'),
          ('u', '<img src=x onerror=window.__pwn=1> I saw a zeppelin marker-a1-xss over the roofs.'),
          ('c', 'A zeppelin marker-a1-early? How rare.')] + filler(26) + [('u', 'The zeppelin marker-a1-late landed at last.'), ('c', 'End.')]
    fa1, pa1, _ = write_chat('Charlotte', A['n'], '2026-11-03@10h00m00s', a1, 'a1')
    fa2, pa2, _ = write_chat('Charlotte', A['n'], '2026-11-10@10h00m00s', [('c', 'The red lantern hung by the old bridge.'), ('u', 'Bring a blue ribbon, please.')], 'a2')
    fa3, pa3, _ = write_chat('Charlotte', A['n'], '2026-11-20@10h00m00s', [('c', 'A red lantern with a blue ribbon on it.')], 'a3')
    b1 = [('c', 'Hello there.'), ('u', 'Hi.'), ('c', 'Nice weather.'), ('u', 'Look, a zeppelin marker-b1 over the bay!')] + filler(20)
    fb1, pb1, lb1 = write_chat('Mira', B['n'], '2026-12-02@09h00m00s', b1, 'b1')
    fb2, pb2, _ = write_chat('Mira', B['n'], '2026-12-03@09h00m00s', [('c', 'Just a quiet day.')], 'b2')
    p.wait_for_timeout(500); boot()
    if SKIN in ('studio', 'halo'):
        ev("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    ev("window.__sc=0; const of=window.fetch; window.fetch=function(u,o){ if(String(u).includes('/api/chats/search')){window.__sc++; const d=window.__delay||0; const f=window.__fail; if(f){ const body=JSON.parse((o&&o.body)||'{}'); if(f==='all'||(body.avatar_url||'')===f) return Promise.reject(new Error('boom')); } return d? new Promise(r=>setTimeout(r,d)).then(()=>of(u,o)) : of(u,o);} return of(u,o); }")
    ev("window.__loads=0; ")

    # ---- home screen: sheet basics ----
    open_chat_none = ev("SillyTavern.getContext().characterId") in (None, 'undefined') or True
    open_sheet()
    check('sheet opens on ts:search-chats (home screen)', ev("!document.querySelector('.ts-cs').hidden && document.querySelector('.ts-cs').classList.contains('ts-open')"))
    check('title "Search chats"', ev("document.querySelector('.ts-cs .ts-rpg-name').textContent") == 'Search chats')
    check('field is focused', ev("document.activeElement===document.querySelector('.ts-cs-input')"))
    check('no chat open: This chat / This character disabled, All chats on', ev("(()=>{const b=[...document.querySelectorAll('.ts-cs-pill')];return b[0].disabled&&b[1].disabled&&!b[2].disabled&&b[2].classList.contains('on')})()"))
    check('empty-state text', 'Searches every chat you have saved' in ev("document.querySelector('.ts-cs-note').textContent"))
    p.screenshot(path=f'{OUT}/{SKIN}-1-empty.png')
    # sizes
    sizes = ev("(()=>{const h=s=>document.querySelector(s).getBoundingClientRect().height;return {pill:h('.ts-cs-pill'),field:h('.ts-cs-field'),close:h('.ts-cs .ts-rpg-close')}})()")
    check('pills >= 36 px, field >= 36, close >= 36', sizes['pill'] >= 36 and sizes['field'] >= 36 and sizes['close'] >= 36, sizes)
    # 1 char
    ev("window.__sc=0"); type_q('z'); p.wait_for_timeout(900)
    check('1 character searches nothing', ev("window.__sc") == 0 and ev("document.querySelectorAll('.ts-cs-chat').length") == 0)
    check('clear button shows when there is text', ev("!document.querySelector('.ts-cs-clear').hidden"))
    # zeppelin, all chats; typed slowly: one run only
    ev("window.__sc=0"); type_q('zeppelin'); settle()
    g = groups()
    check('typing char by char runs the search once per character', ev("window.__sc") == nchars, f"{ev('window.__sc')} of {nchars}")
    check('"zeppelin" finds exactly the 2 seeded chats', len(g) == 2 and {x['name'] for x in g} == {A['n'], B['n']}, g)
    check('newest chat first', g and g[0]['name'] == B['n'], [x['name'] for x in g])
    check('snippets: Mira chat 1, Charlotte chat 3', [x['snips'] for x in g] == [1, 3], [x['snips'] for x in g])
    check('nice date in the chat name + message count', g and '2026' in g[0]['file'] and 'messages' in g[0]['n'] and '@' not in g[0]['file'], g[0] if g else '')
    marks = ev("[...document.querySelectorAll('.ts-cs-chat .ts-cs-snip')].map(s=>[...s.querySelectorAll('mark')].map(m=>m.textContent.toLowerCase()))")
    check('every snippet has <mark>zeppelin</mark>', marks and all(m and all(t == 'zeppelin' for t in m) for m in marks), marks)
    check('progress line ends "Searched all N characters"', ev("document.querySelector('.ts-cs-progtx').textContent") == f'Searched all {nchars} characters', ev("document.querySelector('.ts-cs-progtx').textContent"))
    xss = ev("(()=>{const t=[...document.querySelectorAll('.ts-cs-tx')].map(x=>x.textContent).join('|');return {img:document.querySelectorAll('.ts-cs img[src=\"x\"]').length,pwn:window.__pwn||0,txt:t.includes('<img src=x onerror=window.__pwn=1>')}})()")
    check('HTML in a message shows as text, nothing runs', xss['img'] == 0 and not xss['pwn'] and xss['txt'], xss)
    p.screenshot(path=f'{OUT}/{SKIN}-2-results.png')
    snipH = ev("Math.min(...[...document.querySelectorAll('.ts-cs-snip')].map(s=>s.getBoundingClientRect().height))")
    check('snippet rows and chat heads >= 44 px / 48 px', snipH >= 44 and ev("Math.min(...[...document.querySelectorAll('.ts-cs-head')].map(s=>s.getBoundingClientRect().height))") >= 44, snipH)
    check('no horizontal overflow in the sheet', ev("(()=>{const b=document.querySelector('.ts-cs-body');return b.scrollWidth<=b.clientWidth+1})()"))
    # no match
    type_q('qqqxyzqq'); settle()
    check('no matches message', 'No matches' in ev("document.querySelector('.ts-cs-note').textContent") and ev("document.querySelectorAll('.ts-cs-chat').length") == 0)
    p.screenshot(path=f'{OUT}/{SKIN}-3-nomatch.png')
    # failure of one character does not stop the others
    ev(f"window.__fail={json.dumps(A['a'])}"); type_q('zeppelin'); settle()
    g = groups()
    check('one failing character: others still found, failure counted quietly', len(g) == 1 and g[0]['name'] == B['n'] and 'could not be read' in ev("document.querySelector('.ts-cs-progtx').textContent"), (g, ev("document.querySelector('.ts-cs-progtx').textContent")))
    ev("window.__fail='all'"); type_q('zeppelin'); settle()
    check('all failing: error state with Try again', ev("!!document.querySelector('.ts-cs-retry')") and 'went wrong' in ev("document.querySelector('.ts-cs-note').textContent"))
    p.screenshot(path=f'{OUT}/{SKIN}-4-error.png')
    ev("window.__fail=''"); p.tap('.ts-cs-retry'); settle()
    check('Try again works', len(groups()) == 2)

    # ---- tap from the home screen: opens Mira's chat at that message ----
    ev("window.__cc=0; (()=>{const c=SillyTavern.getContext();c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{window.__cc++})})()")
    def in_view(marker):
        return ev(f"(()=>{{const m=[...document.querySelectorAll('#chat .mes')].find(x=>x.querySelector('.mes_text')?.textContent.includes({json.dumps(marker)}));if(!m)return 'missing';const r=m.getBoundingClientRect(),c=document.getElementById('chat').getBoundingClientRect();return r.bottom>c.top+4&&r.top<c.bottom-4&&r.height>0?'yes':'no'}})()")
    ev("document.querySelector('.ts-cs-chat .ts-cs-snip').scrollIntoView()")
    p.tap('.ts-cs-chat >> nth=0 >> .ts-cs-snip >> nth=0'); p.wait_for_timeout(4500)
    check('tap closes the sheet', ev("document.querySelector('.ts-cs').hidden"))
    check('opened Mira\'s chat (right file)', ev("SillyTavern.getContext().chatId") == fb1, ev("SillyTavern.getContext().chatId"))
    check('message with the text is in view (from home)', in_view('marker-b1') == 'yes', in_view('marker-b1'))
    p.screenshot(path=f'{OUT}/{SKIN}-5-jumped.png')

    # ---- in a chat: pills, scopes ----
    open_chat(A['a'], fa1)
    ev("window.__sc=0"); open_sheet()
    check('chat open: all pills enabled', ev("[...document.querySelectorAll('.ts-cs-pill')].every(b=>!b.disabled)"))
    check('field kept the last search text', ev("document.querySelector('.ts-cs-input').value") == 'zeppelin')
    type_q('zeppelin'); settle()
    check('All chats is the default', ev("document.querySelector('.ts-cs-pill.on').dataset.scope") == 'all' and len(groups()) == 2)
    ev("window.__sc=0"); p.tap('.ts-cs-pill[data-scope="char"]'); p.wait_for_timeout(1500)
    g = groups()
    check('This character narrows to that character\'s chat', len(g) == 1 and g[0]['name'] == A['n'] and g[0]['snips'] == 3 and ev("window.__sc") == 1, (g, ev("window.__sc")))
    ev("window.__sc=0"); p.tap('.ts-cs-pill[data-scope="chat"]'); p.wait_for_timeout(800)
    g = groups()
    check('This chat uses the live chat (no network)', len(g) == 1 and g[0]['snips'] == 3 and ev("window.__sc") == 0, (g, ev("window.__sc")))
    type_q('lantern ribbon'); settle()
    check('This chat: other chats not searched', len(groups()) == 0 and 'No matches' in ev("document.querySelector('.ts-cs-note').textContent"), (groups(), ev("document.querySelector('.ts-cs-note').textContent")))
    p.tap('.ts-cs-pill[data-scope="char"]'); p.wait_for_timeout(1500)
    g = groups()
    check('all words in one message = main list; words in different messages = lower', [x['part'] for x in g] == [False, True] and g[0]['snips'] == 1, g)
    check('"different messages" heading shown', ev("!document.querySelector('.ts-cs-partial').hidden"))
    p.screenshot(path=f'{OUT}/{SKIN}-6-partial.png')
    # tap a snippet of another chat of the same character
    p.tap('.ts-cs-partial .ts-cs-snip >> nth=0'); p.wait_for_timeout(4000)
    check('opened the other chat of the same character (a2)', ev("SillyTavern.getContext().chatId") == fa2, ev("SillyTavern.getContext().chatId"))
    # jump inside long chat, other chat
    open_sheet(); p.tap('.ts-cs-pill[data-scope="all"]'); type_q('zeppelin'); settle()
    snips = ev("[...document.querySelectorAll('.ts-cs-chat')].map(c=>[...c.querySelectorAll('.ts-cs-snip')].map(s=>s.querySelector('.ts-cs-tx').textContent))")
    ai = next(i for i, c in enumerate(groups()) if c['name'] == A['n'])
    early = next(j for j, t in enumerate(snips[ai]) if 'marker-a1-early' in t)
    p.tap(f'.ts-cs-chat >> nth={ai} >> .ts-cs-snip >> nth={early}'); p.wait_for_timeout(4500)
    check('opened Charlotte\'s long chat (a1)', ev("SillyTavern.getContext().chatId") == fa1, ev("SillyTavern.getContext().chatId"))
    check('early message (not at the bottom) is in view', in_view('marker-a1-early') == 'yes', in_view('marker-a1-early'))
    # same chat already open: no reload, jump to a later message
    ev("window.__cc=0"); open_sheet(); type_q('zeppelin'); settle()
    ai = next(i for i, c in enumerate(groups()) if c['name'] == A['n'])
    snips = ev("[...document.querySelectorAll('.ts-cs-chat')].map(c=>[...c.querySelectorAll('.ts-cs-snip')].map(s=>s.querySelector('.ts-cs-tx').textContent))")
    late = next(j for j, t in enumerate(snips[ai]) if 'marker-a1-xss' in t)
    p.tap(f'.ts-cs-chat >> nth={ai} >> .ts-cs-snip >> nth={late}'); p.wait_for_timeout(2500)
    check('chat already open: not reloaded', ev("window.__cc") == 0, ev("window.__cc"))
    check('and the message is in view', in_view('marker-a1-xss') == 'yes', in_view('marker-a1-xss'))
    check('HTML message in the real chat did not run either', not ev("window.__pwn || 0") )

    # ---- message gone ----
    open_sheet(); type_q('zeppelin'); settle()
    bi = next(i for i, c in enumerate(groups()) if c['name'] == B['n'])
    # change the saved chat after the search: drop that message (as if edited or deleted in another tab)
    keep = [l for l in lb1 if 'marker-b1' not in l]; open(pb1, 'w').write('\n'.join(keep) + '\n')
    p.tap(f'.ts-cs-chat >> nth={bi} >> .ts-cs-snip >> nth=0'); p.wait_for_timeout(1500)
    toast = ev("[...document.querySelectorAll('.toast-message')].map(e=>e.textContent.trim()).join('|')")
    check('deleted message: toast "That message was edited or deleted"', 'That message was edited or deleted' in toast, toast)
    check('and the chat stays open', ev("SillyTavern.getContext().chatId") == fb1)
    open(pb1, 'w').write('\n'.join(lb1) + '\n')
    # could not open: unknown character
    ev("window.__t=null; document.querySelector('.ts-cs');")
    # ---- closing mid-search ----
    ev("window.__delay=600; window.__sc=0"); open_sheet(); type_q('zeppelin'); p.wait_for_timeout(1100)
    mid = ev("document.querySelector('.ts-cs-progtx').textContent")
    check('progress shows while searching', mid.startswith('Searched ') and ' of ' in mid, mid)
    p.screenshot(path=f'{OUT}/{SKIN}-7-progress.png')
    close_sheet(); n0 = ev("window.__sc"); p.wait_for_timeout(4500); n1 = ev("window.__sc")
    check('closing mid-search stops it', n0 == n1 and n0 < nchars, (n0, n1, nchars))
    ev("window.__delay=0"); open_sheet(); p.wait_for_timeout(1200); settle()
    check('reopening finishes the cut-off search', len(groups()) == 2, groups())
    # clear button
    p.tap('.ts-cs-clear'); p.wait_for_timeout(300)
    check('clear empties field and results', ev("document.querySelector('.ts-cs-input').value") == '' and len(groups()) == 0 and ev("document.activeElement===document.querySelector('.ts-cs-input')"))
    close_sheet()
    # ---- Escape key, scrim ----
    open_sheet(); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    check('Escape closes', ev("document.querySelector('.ts-cs').hidden"))
    check('no page errors / TavernShell console errors', not errs, errs[:2])
    # cleanup
    for f in seeded:
        try: os.remove(f)
        except OSError: pass
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
