import os, sys, json, base64, zlib, struct, io
# RPG chats get the stats panel automatically (ui/rpg-mode.js, v0.3.6). Usage: python3 rpg_auto.py [halo|studio|original]
# Adds 3 test cards: "Ashen Quest" (tag RPG, no stats block), "Rust Wastes" (no tag, game words in the text),
# "Quiet Cafe" (plain chat). Checks detection, the note sent to the AI, Auto main prompt, the panel for a
# generic block (Mana/Level/Gold/Inventory), the per-chat switch in Check card, and that the switch is saved.
from PIL import Image
from playwright.sync_api import sync_playwright
CH = os.environ.get('TS_ST', '/home/claude/sandbox-st') + '/data/default-user/characters'

def card(name, desc, tags, first):
    img = Image.new('RGB', (400, 560), (40, 30, 60)); buf = io.BytesIO(); img.save(buf, 'PNG'); png = buf.getvalue()
    c = {'spec': 'chara_card_v2', 'spec_version': '2.0', 'data': {'name': name, 'description': desc, 'personality': '', 'scenario': '',
         'first_mes': first, 'mes_example': '', 'creator_notes': '', 'system_prompt': '', 'post_history_instructions': '',
         'alternate_greetings': [], 'tags': tags, 'creator': 'tester', 'character_version': '', 'extensions': {}}}
    data = b'chara\x00' + base64.b64encode(json.dumps(c).encode())
    chunk = struct.pack('>I', len(data)) + b'tEXt' + data + struct.pack('>I', zlib.crc32(b'tEXt' + data) & 0xffffffff)
    open(os.path.join(CH, name + '.png'), 'wb').write(png[:33] + chunk + png[33:])

card('Ashen Quest', 'A dark fantasy adventure. You are a sellsword in the ashen kingdom of Vael.', ['RPG', 'Fantasy'], '*Rain hammers the tavern roof.*')
card('Rust Wastes', 'Post-apocalyptic survival. Track the player\'s inventory and HP: 100 at the start. Scavenge to survive.', ['Sci-fi'], '*Dust everywhere.*')
card('Quiet Cafe', 'Mina runs a quiet cafe and likes rainy days and old books.', ['Female', 'Wholesome'], '*Mina smiles.* "Welcome back."')

URL = os.environ.get('TS_URL', 'http://127.0.0.1:8000'); OUT = '/tmp/ts-rpg-auto' + os.environ.get('TS_TAG', ''); os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))

NOTE = "(SillyTavern.getContext().extensionPrompts?.tavernshell_rpg_stats?.value||'')"
MAIN = "(async()=>(await import('/scripts/openai.js')).promptManager.getPromptById('main').content.slice(0,60))()"
PILL = "(()=>{const p=document.querySelector('.ts-rpg-pill');return p&&!p.hidden&&getComputedStyle(p).display!=='none'})()"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))

    def boot():
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')

    def open_char(name):
        idx = p.evaluate(f"SillyTavern.getContext().characters.findIndex(c=>c.name==={json.dumps(name)})")
        p.evaluate(f"SillyTavern.getContext().selectCharacterById({idx})"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"):
                p.keyboard.press('Escape'); p.wait_for_timeout(400)
        return idx

    def check_card():
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:check-card'))"); p.wait_for_timeout(1500)
        return p.evaluate("[...document.querySelectorAll('.ts-chk-row')].map(r=>r.querySelector('b').textContent+' | '+(r.querySelector('.ts-chk-fix')?.textContent||''))")

    def tap_fix(title_start):
        p.evaluate(f"[...document.querySelectorAll('.ts-chk-row')].find(r=>r.querySelector('b').textContent.startsWith({json.dumps(title_start)})).querySelector('.ts-chk-fix').click()")
        p.wait_for_timeout(1200)

    def close_check():
        p.evaluate("document.querySelector('.ts-chk .ts-rpg-close').click()"); p.wait_for_timeout(400)

    boot()
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    p.evaluate("(async()=>{const pm=(await import('/scripts/openai.js')).promptManager; pm.getPromptById('main').content='MY OWN PROMPT'; pm.getPromptById('jailbreak').content='MY OWN POST'; const t=SillyTavern.getContext().extensionSettings.TavernShell; t.promptActive='mine'; t.promptSets={};})()")  # start from a known state (earlier runs leave 'rpg' active)

    # 1. plain chat
    open_char('Quiet Cafe')
    check('plain chat: no stats note for the AI', p.evaluate(NOTE) == '')
    check('plain chat: own main prompt', 'MY OWN PROMPT' in p.evaluate(MAIN), p.evaluate(MAIN))
    check('plain chat: no pill', not p.evaluate(PILL))

    # 2. tagged RPG card without its own block
    open_char('Ashen Quest')
    note = p.evaluate(NOTE)
    check('RPG tag: stats note added', 'Stats panel' in note and '```rpg' in note, note[:40])
    check('RPG tag: Auto main prompt = RPG', 'Narrator & Game Master' in p.evaluate(MAIN), p.evaluate(MAIN))
    check('RPG tag: no pill before the AI writes a block', not p.evaluate(PILL))
    # the note really reaches the AI: build the prompt without sending (dry run)
    sent = p.evaluate("""(async()=>{const c=SillyTavern.getContext();let got='';const f=(d)=>{got=JSON.stringify(d.chat||d)};
        c.eventSource.on(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);
        try{await c.generate('normal',{},true)}catch(e){}
        c.eventSource.removeListener(c.eventTypes.CHAT_COMPLETION_PROMPT_READY,f);return got})()""")
    check('the note is in the prompt sent to the AI, {{user}} filled in', 'Stats panel' in sent and '{{user}}' not in sent.split('Stats panel')[1][:900], f'{len(sent)} chars')

    # 3. an AI reply with a generic block
    p.evaluate("""(()=>{const c=SillyTavern.getContext();const m={name:c.name2,is_user:false,send_date:Date.now(),mes:'*You draw your blade.*\\n\\n```rpg\\nName: Rook\\nHP: 80/100\\nMP: 15/40\\nStamina: 70/100\\nLevel: 2\\nXP: 40/200\\nGold: 31\\nPlace: Vael · tavern\\nEffects: Soaked\\nInventory: sword, rope, 2 torches\\nAbility: Fireball | 10 MP | burns one foe\\nAbility: Parry | 5 Stamina | blocks one hit\\n```'};c.chat.push(m);c.addOneMessage(m);c.eventSource.emit(c.eventTypes.MESSAGE_RECEIVED,c.chat.length-1);c.eventSource.emit(c.eventTypes.CHARACTER_MESSAGE_RENDERED,c.chat.length-1);})()""")
    p.wait_for_timeout(1500)
    check('generic block: pill shows', p.evaluate(PILL))
    pill = p.evaluate("document.querySelector('.ts-rpg-pill').textContent")
    check('pill: HP, Mana, Stamina, Level', all(x in pill for x in ['80', '15', '70', 'Lv 2']), pill)
    check('raw block hidden', p.evaluate("[...document.querySelectorAll('#chat .mes pre')].every(x=>getComputedStyle(x).display==='none')"))
    p.screenshot(path=f'{OUT}/{SKIN}-1-pill.png')
    p.tap('.ts-rpg-pill'); p.wait_for_timeout(600)
    bars = p.evaluate("[...document.querySelectorAll('.ts-rpg-bar .ts-rpg-bl')].map(x=>x.textContent)")
    check('sheet: Health, Mana, Stamina, XP bars', bars == ['Health', 'Mana', 'Stamina', 'XP'], ','.join(bars))
    vals = p.evaluate("[...document.querySelectorAll('.ts-rpg-bar .ts-rpg-bv')].map(x=>x.textContent)")
    check('sheet: bar values filled (MP shown as Mana)', vals == ['80/100', '15/40', '70/100', '40/200'], ','.join(vals))
    big = p.evaluate("[...document.querySelectorAll('.ts-rpg-big small')].map(x=>x.textContent)")
    check('sheet: Level and Gold on top', big == ['Level', 'Gold'], ','.join(big))
    check('sheet: Inventory shown as Bag', p.evaluate("[...document.querySelectorAll('.ts-rpg-sec h4')].some(h=>h.textContent==='Bag')"))
    check('mana bar has its own colour', p.evaluate("getComputedStyle(document.querySelector('.ts-rpg-mana .ts-rpg-fill')).backgroundColor") not in ('', 'rgba(0, 0, 0, 0)'))
    p.screenshot(path=f'{OUT}/{SKIN}-2-stats.png')
    p.tap('.ts-rpg-tabs [data-tab="abil"]'); p.wait_for_timeout(300)
    p.screenshot(path=f'{OUT}/{SKIN}-3-abil.png')
    p.tap('.ts-rpg-ab'); p.wait_for_timeout(500)
    check('ability tap puts an action in the message box', p.evaluate("document.getElementById('send_textarea').value") == '*uses Fireball*', p.evaluate("document.getElementById('send_textarea').value"))
    p.evaluate("document.getElementById('send_textarea').value=''")

    p.evaluate("document.querySelector('.ts-rpg .ts-rpg-close').click()"); p.wait_for_timeout(400)
    # 3b. a game with no HP-style stats at all (mystery): its own bars and numbers show instead
    p.evaluate("""(()=>{const c=SillyTavern.getContext();const m={name:c.name2,is_user:false,send_date:Date.now(),mes:'*The inspector frowns.*\\n\\n```rpg\\nName: Rook\\nSuspicion: 35/100\\nTrust: 60/100\\nClues: 3\\nPlace: Manor library\\nBag: torn letter\\n```'};c.chat.push(m);c.addOneMessage(m);c.eventSource.emit(c.eventTypes.MESSAGE_RECEIVED,c.chat.length-1);c.eventSource.emit(c.eventTypes.CHARACTER_MESSAGE_RENDERED,c.chat.length-1);})()""")
    p.wait_for_timeout(1500)
    pill = p.evaluate("document.querySelector('.ts-rpg-pill').textContent")
    check('no-HP game: pill shows its own stats with names', all(x in pill for x in ['Suspicion35', 'Trust60', 'Clues3']), pill)
    p.screenshot(path=f'{OUT}/{SKIN}-3b-mystery-pill.png')
    p.tap('.ts-rpg-pill'); p.wait_for_timeout(600)
    p.tap('.ts-rpg-tabs [data-tab="stats"]'); p.wait_for_timeout(300)
    bars = p.evaluate("[...document.querySelectorAll('.ts-rpg-bar .ts-rpg-bl')].map(x=>x.textContent)")
    check('no-HP game: Suspicion and Trust drawn as bars', bars == ['Suspicion', 'Trust'], ','.join(bars))
    check('no-HP game: Clues shown as a big number', p.evaluate("[...document.querySelectorAll('.ts-rpg-big small')].map(x=>x.textContent).join()") == 'Clues')
    p.screenshot(path=f'{OUT}/{SKIN}-3c-mystery-sheet.png')
    p.evaluate("document.querySelector('.ts-rpg .ts-rpg-close').click()"); p.wait_for_timeout(400)
    note = p.evaluate(NOTE)
    check('note tells the AI HP is optional', 'Keep HP only if' in note)

    # 4. per-chat switch in Check card
    rows = check_card()
    check('Check card: "RPG chat" row with Turn off', any(r.startswith('RPG chat: stats panel on | Turn off') for r in rows), '; '.join(rows))
    p.screenshot(path=f'{OUT}/{SKIN}-4-check.png')
    tap_fix('RPG chat')
    rows = check_card()
    check('after Turn off: row says not RPG, offers Auto', any(r.startswith('Not an RPG chat') and r.endswith('Auto') for r in rows), '; '.join(rows))
    close_check()
    check('after Turn off: note removed', p.evaluate(NOTE) == '')
    check('after Turn off: pill hidden', not p.evaluate(PILL))
    p.wait_for_timeout(800)
    check('after Turn off: own main prompt back', 'MY OWN PROMPT' in p.evaluate(MAIN), p.evaluate(MAIN))
    p.wait_for_timeout(1500)   # metadata save is debounced
    chat_id = p.evaluate("SillyTavern.getContext().getCurrentChatId()")
    boot(); open_char('Ashen Quest')
    # a brand-new test card may open a fresh chat after reload: open the same chat file again
    p.evaluate(f"SillyTavern.getContext().openCharacterChat({json.dumps(chat_id)})"); p.wait_for_timeout(2500)
    check('Turn off is saved with the chat (after reload)', p.evaluate(NOTE) == '' and not p.evaluate(PILL))
    check_card(); tap_fix('Not an RPG chat'); close_check()
    check('Auto again: note back', 'Stats panel' in p.evaluate(NOTE))
    check('Auto again: pill back', p.evaluate(PILL))

    # 5. game words without a tag
    open_char('Rust Wastes')
    check('game words (inventory + HP: 100): stats note added', 'Stats panel' in p.evaluate(NOTE))

    # 6. plain chat switched on by hand
    open_char('Quiet Cafe')
    rows = check_card()
    check('plain chat: Check card offers Turn on', any(r.startswith('Not an RPG chat') and r.endswith('Turn on') for r in rows), '; '.join(rows))
    tap_fix('Not an RPG chat'); close_check()
    check('plain chat turned on: note added', 'Stats panel' in p.evaluate(NOTE))
    check_card(); tap_fix('RPG chat'); close_check()   # back to Auto (it was forced on → button is Auto)
    check('back to Auto: plain chat has no note', p.evaluate(NOTE) == '')

    # 7. a card with its own block (Wildlands) gets no extra note
    if p.evaluate("SillyTavern.getContext().characters.some(c=>c.name.startsWith('Wildlands'))"):
        p.evaluate("SillyTavern.getContext().selectCharacterById(SillyTavern.getContext().characters.findIndex(c=>c.name.startsWith('Wildlands')))"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"):
                p.keyboard.press('Escape'); p.wait_for_timeout(400)
        check('own-block card: no extra note (card format wins)', p.evaluate(NOTE) == '')
        check('own-block card: pill still shows', p.evaluate(PILL))

    check('no page errors', not errs, '; '.join(errs[:3]))
    b.close()
print(f'\n{sum(res)}/{len(res)} passed')
