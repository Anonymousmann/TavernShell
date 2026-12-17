import os, sys, json, re
# Backup and restore (ui/backup.js, v0.4.2). Usage: python3 backup.py [halo|studio|original]; env TS_URL
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8003'); OUT = '/tmp/ts-backup'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'original'
OTHER = 'studio' if SKIN == 'halo' else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
S = "SillyTavern.getContext().extensionSettings.TavernShell"
THEME = {'name': 'Backup Test', 'author': 'me', 'version': 1, 'mode': 'dark', 'tokens': {'accent': '#ff8800'}}
MARK = {'id': 'b1', 'kind': 'char', 'avatar': 'x.png', 'groupId': '', 'file': 'f', 'chat': 'c', 'idx': 1, 'd': '1', 'who': 'Me', 'text': 'hello', 'at': 1}
SERVER = """(async()=>{const c=SillyTavern.getContext();const r=await fetch('/api/settings/get',{method:'POST',headers:c.getRequestHeaders(),body:'{}'});
    return JSON.parse((await r.json()).settings).extension_settings.TavernShell})()"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    p = ctx.new_page(); p.set_default_timeout(10000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')
    def skin(name):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{name}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    def save_wait():
        p.evaluate("SillyTavern.getContext().saveSettingsDebounced()"); p.wait_for_timeout(2500)
    def open_sheet():
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:backup'))"); p.wait_for_timeout(700)
    def pick(content, name='b.json'):
        p.set_input_files('.ts-bk input[type=file]', files=[{'name': name, 'mimeType': 'application/json', 'buffer': content if isinstance(content, bytes) else content.encode()}]); p.wait_for_timeout(500)
    def msg(): return p.evaluate("document.querySelector('.ts-bk .ts-bk-msg')?.textContent||''")
    def reload_after(fn):
        with p.expect_navigation(timeout=40000):
            fn()
        p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape')

    boot()
    if SKIN != 'original': skin(SKIN)
    else: skin('original')
    # sane starting state
    p.evaluate(f"""(()=>{{const s={S};s.skin={json.dumps(SKIN)};s.avatarShape='squircle';s.customThemes=[{json.dumps(THEME)}];s.bookmarks=[{json.dumps(MARK)}];s.lastBackup=0;}})()""")
    save_wait(); localstorage_clear = p.evaluate("localStorage.removeItem('ts-backup-undo')")

    open_sheet()
    check('sheet opens with header', p.evaluate("document.querySelector('.ts-bk .ts-rpg-name')?.textContent") == 'Backup and restore')
    check('last backup: never', 'never' in p.evaluate("document.querySelector('.ts-bk .ts-rpg-when').textContent"))
    check('soft note shown (never saved, themes+bookmarks)', p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-soft')].some(e=>e.textContent==='You have things worth saving.')"))
    check('plain-language note under the buttons', 'does not include characters, chats or API keys' in p.evaluate("document.querySelector('.ts-bk .ts-bk-note')?.textContent||''"))
    check('Save + Choose buttons have the right text', p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-btn')].map(b=>b.textContent)") == ['Save backup file', 'Choose backup file'])
    h = p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-btn, .ts-bk .ts-rpg-close')].map(b=>b.getBoundingClientRect().height)")
    check('tap targets >= 36 px', all(x >= 36 for x in h), h)
    check('file input accepts json, hidden', p.evaluate("(()=>{const i=document.querySelector('.ts-bk input[type=file]');return i.hidden&&i.accept.includes('.json')})()"))
    check('no horizontal overflow at 390', p.evaluate("(()=>{const s=document.querySelector('.ts-bk .ts-rpg-sheet');return s.scrollWidth<=s.clientWidth+1})()"))
    p.screenshot(path=f'{OUT}/{SKIN}-1-sheet.png')

    # ---- back up ----
    with p.expect_download() as dl:
        p.tap('.ts-bk .ts-bk-primary')
    d = dl.value; path = f'{OUT}/{SKIN}-dl.json'; d.save_as(path)
    check('file name pattern', re.fullmatch(r'tavernshell-backup-\d{4}-\d{2}-\d{2}\.json', d.suggested_filename), d.suggested_filename)
    data = json.load(open(path))
    manifest = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'manifest.json')))
    check('JSON shape', data['app'] == 'TavernShell' and data['format'] == 1 and data['version'] == manifest['version'] and re.match(r'\d{4}-\d\d-\d\dT', data['created']) and isinstance(data['settings'], dict), (data.get('version'), manifest['version']))
    check('no bootLook / bootVer in file', 'bootLook' not in data['settings'] and 'bootVer' not in data['settings'])
    check('file holds skin, avatarShape, theme, bookmark', data['settings']['skin'] == SKIN and data['settings']['avatarShape'] == 'squircle' and data['settings']['customThemes'][0]['name'] == 'Backup Test' and len(data['settings']['bookmarks']) == 1)
    check('toast "Backup saved to your Downloads"', p.evaluate("[...document.querySelectorAll('#toast-container *')].some(e=>e.textContent.trim()==='Backup saved to your Downloads')"))
    check('last backup: today', 'today' in p.evaluate("document.querySelector('.ts-bk .ts-rpg-when').textContent"))
    check('soft note gone after backup', not p.evaluate("!!document.querySelector('.ts-bk .ts-bk-soft')"))
    check('lastBackup stored', p.evaluate(S + ".lastBackup") > 0)
    p.screenshot(path=f'{OUT}/{SKIN}-2-saved.png')
    # older than 14 days -> note again
    p.evaluate(f"{S}.lastBackup=Date.now()-20*86400000"); p.keyboard.press('Escape'); p.wait_for_timeout(500); open_sheet()
    check('soft note after 20 days', p.evaluate("!!document.querySelector('.ts-bk .ts-bk-soft')") and '20 days ago' in p.evaluate("document.querySelector('.ts-bk .ts-rpg-when').textContent"))
    p.evaluate(f"{S}.lastBackup=Date.now()-3*86400000"); p.keyboard.press('Escape'); p.wait_for_timeout(500); open_sheet()
    check('"3 days ago", no note', '3 days ago' in p.evaluate("document.querySelector('.ts-bk .ts-rpg-when').textContent") and not p.evaluate("!!document.querySelector('.ts-bk .ts-bk-soft')"))

    # ---- change things ----
    p.evaluate(f"""(()=>{{const s={S};s.avatarShape='circle';s.customThemes=[];s.bookmarks=[];}})()""")
    p.keyboard.press('Escape'); skin(OTHER); save_wait()
    check('changed: skin is the other one', p.evaluate(S + ".skin") == OTHER)

    # ---- invalid files change nothing ----
    snap = p.evaluate("JSON.stringify(" + S + ")")
    open_sheet()
    bad = [
        ('not JSON', 'this is not json {{{', 'not a readable backup'),
        ('wrong app', json.dumps({'app': 'Other', 'format': 1, 'settings': {'skin': 'halo'}}), 'not a TavernShell backup'),
        ('format too new', json.dumps({'app': 'TavernShell', 'format': 2, 'settings': {'skin': 'halo'}}), 'newer TavernShell'),
        ('format not a number', json.dumps({'app': 'TavernShell', 'format': '1', 'settings': {'skin': 'halo'}}), 'newer TavernShell'),
        ('settings is an array', json.dumps({'app': 'TavernShell', 'format': 1, 'settings': [1, 2]}), 'no settings'),
        ('top level array', '[]', 'not a TavernShell backup'),
        ('huge file (> 3 MB)', b'{"app":"TavernShell","format":1,"settings":{"x":"' + b'a' * (3 * 1024 * 1024 + 10) + b'"}}', 'too big'),
    ]
    for name, content, want in bad:
        pick(content)
        m = msg()
        check(f'rejected: {name}', want in m and not p.evaluate("!!document.querySelector('.ts-bk .ts-bk-card')"), m)
    check('rejected files changed nothing', p.evaluate("JSON.stringify(" + S + ")") == snap)
    p.screenshot(path=f'{OUT}/{SKIN}-3-error.png')
    # only unknown / wrong-typed keys -> nothing to restore
    pick(json.dumps({'app': 'TavernShell', 'format': 1, 'settings': {'evil': 1, 'skin': 5, 'customThemes': {}}}))
    card = p.evaluate("document.querySelector('.ts-bk .ts-bk-card')?.textContent||''")
    check('summary: all-wrong keys ignored (3 items)', '3 items will be ignored' in card and '0 settings will be restored' in card, card[:160])
    p.tap('.ts-bk .ts-bk-card .ts-bk-primary'); p.wait_for_timeout(800)
    check('restoring nothing is refused, page not reloaded', 'nothing to restore' in msg() and p.evaluate("JSON.stringify(" + S + ")") == snap)

    # ---- summary card + Cancel ----
    pick(open(path, 'rb').read())
    card = p.evaluate("document.querySelector('.ts-bk .ts-bk-card')?.textContent||''")
    check('summary: "Backup from <date>, TavernShell <ver>"', card.startswith('Backup from ') and f"TavernShell {manifest['version']}" in card, card[:70])
    check('summary: counts', 'Custom themes: 1' in card and 'Bookmarks: 1' in card and ('Look: ' + SKIN.capitalize()) in card, card)
    check('summary: Restore + Cancel buttons', p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-card .ts-bk-btn')].map(b=>b.textContent)") == ['Restore', 'Cancel'])
    p.screenshot(path=f'{OUT}/{SKIN}-4-summary.png')
    p.tap('.ts-bk .ts-bk-card .ts-bk-ghost'); p.wait_for_timeout(400)
    check('Cancel: card gone, nothing changed, no undo copy', not p.evaluate("!!document.querySelector('.ts-bk .ts-bk-card')") and p.evaluate("JSON.stringify(" + S + ")") == snap and p.evaluate("localStorage.getItem('ts-backup-undo')") is None)

    # ---- real restore ----
    pick(open(path, 'rb').read())
    reload_after(lambda: p.tap('.ts-bk .ts-bk-card .ts-bk-primary'))
    st = p.evaluate(S)
    check('after reload: values are back', st['skin'] == SKIN and st['avatarShape'] == 'squircle' and st['customThemes'][0]['name'] == 'Backup Test' and len(st['bookmarks']) == 1, (st['skin'], st['avatarShape']))
    check('skin class applied', p.evaluate(f"document.body.classList.contains('ts-skin-{SKIN}')") if SKIN != 'original' else not p.evaluate("document.body.classList.contains('ts-skin-halo')||document.body.classList.contains('ts-skin-studio')"))
    sv = p.evaluate(SERVER)
    check('server file has the restored values', sv['skin'] == SKIN and sv['avatarShape'] == 'squircle' and sv['customThemes'][0]['name'] == 'Backup Test' and len(sv['bookmarks']) == 1)
    check('still enabled, bootLook untouched', st['enabled'] is True)
    # fresh browser context = what a fresh phone page sees
    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); q = ctx2.new_page()
    q.goto(URL); q.wait_for_selector('body.ts-on', state='attached', timeout=60000); q.wait_for_timeout(2500)
    s2 = q.evaluate(S)
    check('fresh page load: restored values persisted', s2['skin'] == SKIN and s2['avatarShape'] == 'squircle' and len(s2['bookmarks']) == 1 and s2['customThemes'][0]['name'] == 'Backup Test')
    ctx2.close()

    # ---- undo ----
    check('undo copy stored', p.evaluate("!!localStorage.getItem('ts-backup-undo')"))
    open_sheet()
    check('"Undo last restore" shown', p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-btn')].some(b=>b.textContent==='Undo last restore')"))
    p.screenshot(path=f'{OUT}/{SKIN}-5-undo.png')
    reload_after(lambda: p.tap('.ts-bk .ts-bk-undo'))
    st = p.evaluate(S)
    check('after undo: previous values back (circle, no themes/bookmarks, other skin)', st['skin'] == OTHER and st['avatarShape'] == 'circle' and st['customThemes'] == [] and st['bookmarks'] == [], (st['skin'], st['avatarShape']))
    check('undo copy removed', p.evaluate("localStorage.getItem('ts-backup-undo')") is None)
    sv = p.evaluate(SERVER)
    check('server has the undone values', sv['skin'] == OTHER and sv['avatarShape'] == 'circle' and sv['bookmarks'] == [])
    open_sheet()
    check('no undo button any more', not p.evaluate("[...document.querySelectorAll('.ts-bk .ts-bk-btn')].some(b=>b.textContent==='Undo last restore')"))
    p.keyboard.press('Escape'); p.wait_for_timeout(400)

    # ---- hostile file: __proto__, wrong type, unknown ----
    evil = '{"app":"TavernShell","format":1,"settings":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted2":1}},"enabled":"yes","skin":"halo","avatarShape":"rounded","nope":1,"customThemes":[{"name":"<img src=x onerror=alert(1)>","tokens":{"accent":"red;}body{display:none","chat-bg":"#101010"}},5]}}'
    open_sheet(); pick(evil)
    card = p.evaluate("document.querySelector('.ts-bk .ts-bk-card')?.textContent||''")
    check('hostile: summary shows ignored items', 'will be ignored' in card, card[-140:])
    check('hostile: nothing changed before Restore', p.evaluate(S + ".skin") == OTHER)
    reload_after(lambda: p.tap('.ts-bk .ts-bk-card .ts-bk-primary'))
    st = p.evaluate(S)
    check('hostile: skin + avatarShape applied', st['skin'] == 'halo' and st['avatarShape'] == 'rounded', (st['skin'], st['avatarShape']))
    check('hostile: enabled stays boolean true', st['enabled'] is True)
    check('hostile: nothing polluted', p.evaluate("({}).polluted===undefined && ({}).polluted2===undefined && Object.prototype.polluted===undefined"))
    check('hostile: unknown key dropped', 'nope' not in st and not p.evaluate(S + ".hasOwnProperty('__proto__')"))
    ct = st['customThemes']
    check('hostile: theme kept but its bad token dropped, junk entry dropped', len(ct) == 1 and ct[0]['tokens'].get('chat-bg') == '#101010' and 'accent' not in ct[0]['tokens'], ct)
    check('hostile: no injected element', not p.evaluate("!!document.querySelector('img[src=x]')"))
    check('hostile: page still styled (body visible)', p.evaluate("getComputedStyle(document.body).display") != 'none')

    # ---- clean up: sane sandbox ----
    p.evaluate(f"""(()=>{{const s={S};s.skin='original';s.enabled=true;s.avatarShape='theme';s.customThemes=[];s.bookmarks=[];s.lastBackup=0;localStorage.removeItem('ts-backup-undo');}})()""")
    save_wait(); boot()
    skin('original'); save_wait()
    sv = p.evaluate(SERVER)
    check('sandbox restored: skin original, enabled', sv['skin'] == 'original' and sv['enabled'] is True)
    check('no TavernShell errors in console', not errs, errs[:2])
    b.close()
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
