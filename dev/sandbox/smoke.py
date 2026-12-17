#!/usr/bin/env python3
"""Smoke test TavernShell inside a REAL SillyTavern (see README.md here), as a phone: 390×844, touch taps.
Usage: python3 smoke.py [http://127.0.0.1:8000] ; screenshots go to /tmp/ts-sandbox/."""
import os, sys, time
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
OUT = '/tmp/ts-sandbox'; os.makedirs(OUT, exist_ok=True)
results = []

def check(name, ok, info=''):
    ok = bool(ok)  # never keep a live list as the result (the font list kept growing and turned a FAIL into a pass in the summary)
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  ({info})' if info else ''))

def shot(p, name): p.screenshot(path=f'{OUT}/{name}.png')

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True,
                        user_agent='Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    fonts = []
    p.on('request', lambda r: fonts.append(r.url.rsplit('/', 1)[-1]) if r.url.endswith('.woff2') and '/skins/studio/' in r.url else None)
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    SKIN = os.environ.get('SKIN', '')
    if SKIN in ('studio', 'halo'):  # SKIN=studio|halo python3 smoke.py → run every check in that skin too
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    elif not SKIN:  # plain run = Original, whatever the last run left
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap('.ts-lk-card[data-skin="original"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    # Halo has no people button on home: its dock opens Characters.
    open_chars = lambda: p.tap('#ts-dock [data-go="chars"]' if SKIN == 'halo' else '#ts-tb-menu')
    shot(p, '01-home')
    check('loading overlay is gone once TavernShell is ready', p.evaluate("!document.querySelector('.ts-boot-cover, #preloader')"))
    panel_open = lambda: p.evaluate("!!document.querySelector('#right-nav-panel.openDrawer')")

    # Characters panel from the home screen.
    open_chars(); p.wait_for_timeout(900)
    check('people button opens Characters', panel_open())
    shot(p, '02-characters')
    cards = p.locator('#rm_print_characters_block .character_select')
    h = p.evaluate("(()=>{const c=document.querySelector('#rm_print_characters_block .character_select');return c?c.getBoundingClientRect().height:0})()")
    check('cards are tall portrait cards (not squashed)', h > 250, f'height {h:.0f}px')

    # Card star toggles favourite and survives a reload.
    third = cards.nth(2)
    name = third.locator('.ch_name').inner_text()
    was = 'is_fav' in third.get_attribute('class')
    third.locator('.ch_fav_icon').tap(); p.wait_for_timeout(1500)
    card = p.locator('#rm_print_characters_block .character_select', has_text=name).first
    now = 'is_fav' in card.get_attribute('class')
    check('card star toggles at once', now != was, f'{name}: {was} -> {now}')
    shot(p, '03-star')

    # One Back: ‹ closes the panel and it stays closed.
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)
    check('top-bar ‹ closes Characters (stays closed)', not panel_open())

    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(2500)
    open_chars(); p.wait_for_timeout(900)
    card = p.locator('#rm_print_characters_block .character_select', has_text=name).first
    check('favourite saved after reload', ('is_fav' in card.get_attribute('class')) == now)

    # Tapping a card opens that character (ST shows its page over the new chat).
    card.locator('.ch_name').tap(); p.wait_for_timeout(2500)
    shot(p, '04-card-opened')
    check('tapping a card shows its page', panel_open())
    # Name tap while the page shows = back to the messages; tap again = page again.
    p.tap('.ts-tb-who'); p.wait_for_timeout(1200)
    check('name tap on the page goes back to the messages', not panel_open())
    shot(p, '05-messages')
    p.tap('.ts-tb-who'); p.wait_for_timeout(1500)
    check('name tap in the chat opens the page', panel_open())
    nat = p.evaluate("document.getElementById('avatar_load_preview').naturalWidth")
    check('character page picture is sharp (not the 96px thumbnail)', nat > 300, f'{nat}px wide')
    shot(p, '06-profile')
    # Write personality (v0.3.1): card on a page whose personality is empty; AI text goes into ST's own field; Undo empties it.
    p.evaluate("document.querySelector('.ts-pers')?.scrollIntoView({block:'center'})"); p.wait_for_timeout(300)
    check('Write personality card shows on a character with no personality', p.is_visible('.ts-pers') and p.evaluate("!SillyTavern.getContext().characters[SillyTavern.getContext().characterId].personality"))
    # getContext() builds a new object each call, so stub generateRaw by wrapping getContext itself.
    p.evaluate("window.__tsGC = SillyTavern.getContext; window.__tsGen = null; SillyTavern.getContext = () => Object.assign(window.__tsGC(), { generateRaw: (...a) => window.__tsGen(...a) }); 0")
    p.evaluate("window.__tsGen = async () => { throw new Error('no connection'); }; 0")  # '; 0': Playwright would call a returned function
    p.tap('.ts-pers-btn'); p.wait_for_timeout(800)
    check('Write personality: an AI error shows a message and changes nothing', p.evaluate("document.querySelector('.ts-pers-msg').classList.contains('ts-pers-err') && !document.getElementById('personality_textarea').value"))
    p.evaluate("window.__tsGen = async () => 'Personality: Calm, dry humour, fiercely loyal to {{user}}; speaks in short sentences and hates being pitied.'; 0")
    p.tap('.ts-pers-btn'); p.wait_for_timeout(1500)
    val = p.evaluate("document.getElementById('personality_textarea').value")
    check('Write personality fills SillyTavern\'s Personality field', val.startswith('Calm, dry humour'), val[:40])
    shot(p, '06b-personality')
    p.tap('.ts-pers-undo'); p.wait_for_timeout(1500)
    check('Write personality Undo empties the field again', p.evaluate("!document.getElementById('personality_textarea').value"))
    p.evaluate("SillyTavern.getContext = window.__tsGC; 0")
    # ‹ on the page goes to the list, ‹ again closes.
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1000)
    check('‹ on the page goes to the character list', panel_open() and p.evaluate("getComputedStyle(document.getElementById('rm_characters_block')).display !== 'none'"))
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)
    check('‹ on the list closes the panel', not panel_open())
    # In a chat, ‹ = back to recent chats (home).
    p.tap('#ts-tb-menu'); p.wait_for_timeout(2000)
    check('‹ in a chat goes home', p.evaluate("!!document.querySelector('#chat .welcomePanel, #chat .ts-hello')"))
    shot(p, '07-home-again')


    # Skin switch (Original / Studio, 2026-11-29): Appearance → Look.
    acc = lambda: p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ts-accent').trim().toLowerCase()")
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap('.ts-lk-card[data-skin="original"]'); p.wait_for_timeout(500)  # known start, whatever the last run left
    orig_acc = acc()
    p.tap('.ts-lk-card[data-skin="studio"]'); p.wait_for_timeout(500)
    check('Studio card switches the look at once', p.evaluate("document.body.classList.contains('ts-skin-studio')") and acc() in ('#f2a93b', '#ff4fd8', '#ff5a36') and acc() != orig_acc, acc())
    # v0.2.1 owner reports: favourite rings cut off; empty swipe pill under the welcome message.
    clip = p.evaluate("(()=>{const r=document.querySelector('.ts-favs-row'),f=document.querySelector('.ts-fav-pic');if(!r||!f)return null;return f.getBoundingClientRect().top-r.getBoundingClientRect().top})()")
    check('Studio favourite rings have room (not cut off)', clip is None or clip >= 8, f'{clip}px above the picture' if clip is not None else 'no favourites shown')
    # v0.2.2 owner report: "the glow is cut". The ring + glow (20px out from the picture) must fit inside the scrolling row on all sides.
    glow = p.evaluate("(()=>{const r=document.querySelector('.ts-favs-row'),f=document.querySelector('.ts-fav-pic');if(!r||!f)return null;const a=r.getBoundingClientRect(),b=f.getBoundingClientRect();return Math.min(b.top-a.top,a.bottom-(b.bottom),b.left-a.left)})()")
    check('Studio favourite glow is not clipped by its scroller', glow is None or glow >= 20, f'{glow}px of room' if glow is not None else 'no favourites shown')
    check('no empty swipe pill on messages without swipes', p.evaluate("[...document.querySelectorAll('#chat .mes .swipes-counter')].every(c=>{const s=getComputedStyle(c);return s.display==='none'||s.visibility==='hidden'||+s.opacity===0||!c.offsetParent||/\\d+\\s*\\/\\s*\\d+/.test(c.textContent)})"))
    check('Studio loads its own stylesheet', p.evaluate("!!document.querySelector('link[data-ts=\"skins/studio/studio.css\"]')"))
    check('Studio hides the Original theme list', p.evaluate("document.querySelector('.ts-th-orig').hidden") and p.is_visible('.ts-lk-moods'))
    shot(p, '08-look-studio')
    p.tap('.ts-lk-mood[data-mood="neon"]'); p.wait_for_timeout(400)
    check('mood chip changes the colours', acc() == '#ff4fd8', acc())
    p.wait_for_timeout(2200)
    check('loading screen file follows the mood (Neon)', 'tsb-ring' in p.evaluate("fetch('/user/files/ts-boot.css',{cache:'no-store'}).then(r=>r.ok?r.text():'')"))  # ST saves settings ~1 s after a change
    fonts.clear()
    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    fonts = p.evaluate("performance.getEntriesByType('resource').filter(e => e.name.includes('/skins/studio/fonts/')).map(e => e.name.split('/').pop() + '@' + (e.startTime | 0))")
    # The point: no OTHER mood's font loads. (Right after a reload the list can be empty: the font comes from the memory cache.)
    check('Studio loads no other mood font', all(f.startswith('outfit-') for f in fonts), ', '.join(fonts) or 'none listed')
    check('Studio + mood survive a reload', p.evaluate("document.body.classList.contains('ts-skin-studio') && document.body.dataset.tsMood === 'neon'") and acc() == '#ff4fd8', acc())
    p.keyboard.press('Escape')
    # Ring dial (Studio, AI response panel): rings move ST's own sliders and follow them.
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-hub'))"); p.wait_for_timeout(800)
    p.locator('#ts-hub .ts-hub-row', has_text='AI response').tap(); p.wait_for_timeout(1200)
    shot(p, '10-rings')
    check('Studio shows the ring dial in AI response', p.evaluate("!!document.querySelector('#left-nav-panel .tss-rings:not([hidden])') && document.querySelectorAll('.tss-dial > g').length >= 2"))
    st_temp = "(()=>{const v=[...document.querySelectorAll('#left-nav-panel input[type=range]')].find(e=>/^temp/.test(e.id)&&e.offsetParent);return v?v.value:null})()"
    before = p.evaluate(st_temp)
    p.tap('.tss-box[data-i="0"] .st button[data-d="1"]'); p.wait_for_timeout(300)
    after = p.evaluate(st_temp)
    check('ring + moves SillyTavern\'s own Temperature slider', before is not None and after is not None and float(after) > float(before), f'{before} -> {after}')
    p.evaluate("(()=>{const v=[...document.querySelectorAll('#left-nav-panel input[type=range]')].find(e=>/^temp/.test(e.id)&&e.offsetParent);jQuery(v).val(0.7).trigger('input')})()"); p.wait_for_timeout(300)
    check('ring follows SillyTavern\'s slider', p.evaluate("document.querySelector('.tss-box[data-i=\"0\"] .val').textContent") == '0.70', p.evaluate("document.querySelector('.tss-box[data-i=\"0\"] .val').textContent"))
    p.evaluate("(()=>{const v=[...document.querySelectorAll('#left-nav-panel input[type=range]')].find(e=>/^temp/.test(e.id)&&e.offsetParent);jQuery(v).val(1).trigger('input')})()"); p.wait_for_timeout(300)
    p.tap('#ts-tb-menu'); p.wait_for_timeout(800)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap('.ts-lk-mood[data-mood="candle"]'); p.wait_for_timeout(300)  # leave the default mood for the next run
    p.tap('.ts-lk-card[data-skin="original"]'); p.wait_for_timeout(500)
    check('Original brings the old theme back', not p.evaluate("document.body.classList.contains('ts-skin-studio')") and acc() == orig_acc and not p.evaluate("document.querySelector('.ts-th-orig').hidden"), acc())
    shot(p, '09-look-original')
    p.wait_for_timeout(2200)
    check('Original has no ring dial', not p.evaluate("!!document.querySelector('.tss-rings')"))
    check('loading screen file back to Original', 'tsb-spin' in p.evaluate("fetch('/user/files/ts-boot.css',{cache:'no-store'}).then(r=>r.ok?r.text():'')"))

    # v0.2.3: "Close chat" lives in the + menu right after "Add OOC note" (not on the home screen), and closes the chat.
    p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    p.tap('#ts-plus'); p.wait_for_timeout(400)
    order = p.evaluate("[...document.querySelectorAll('#ts-menu .ts-menu-item')].filter(b=>!b.hidden).map(b=>b.dataset.act).slice(0,2)")
    check('+ menu shows Close chat right after Add OOC note', order == ['ooc', 'close'], str(order))
    p.tap('#ts-menu [data-act="close"]'); p.wait_for_timeout(1500)
    check('Close chat in the + menu leaves the chat', not p.evaluate("(()=>{const c=SillyTavern.getContext();return c.characterId!==undefined&&c.characterId!==null&&c.characterId!==''})()"))
    p.tap('#ts-plus'); p.wait_for_timeout(400)
    check('Close chat is hidden on the home screen', p.evaluate("document.querySelector('#ts-menu [data-act=\"close\"]').hidden"))
    p.keyboard.press('Escape')

    # Halo (2026-12-03): third skin. Dock on home, ✦ chips, chat portrait, its own files only when chosen.
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    check('Halo css not loaded before Halo is chosen', SKIN == 'halo' or not p.evaluate("!!document.querySelector('link[data-ts^=\"skins/halo/\"]')"))
    p.tap('.ts-lk-card[data-skin="halo"]'); p.wait_for_timeout(500)
    check('Halo card switches the look', p.evaluate("document.body.classList.contains('ts-skin-halo')") and acc() in ('#ff4d8d', '#9781ff', '#e7c27d'), acc())
    check('Halo mood row shows its own 3 moods', p.evaluate("[...document.querySelectorAll('.ts-lk-mood')].map(b=>b.dataset.mood).join()") == 'velvet,iris,aurum')
    p.tap('.ts-lk-mood[data-mood="aurum"]'); p.wait_for_timeout(400)
    check('Halo mood chip changes the colours', acc() == '#e7c27d', acc())
    p.tap('.ts-lk-mood[data-mood="velvet"]'); p.wait_for_timeout(1500)
    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    check('Halo + mood survive a reload', p.evaluate("document.body.classList.contains('ts-skin-halo') && document.body.dataset.tsMood === 'velvet'") and acc() == '#ff4d8d', acc())
    p.keyboard.press('Escape'); p.wait_for_timeout(800)
    check('Halo dock shows on home, message box hidden', p.is_visible('#ts-dock') and not p.is_visible('#send_form'))
    p.tap('#ts-dock [data-go="chars"]'); p.wait_for_timeout(1000)
    check('Halo dock Characters opens the list', panel_open() and p.evaluate("document.querySelector('#ts-dock [data-go=chars]').classList.contains('on')"))
    shot(p, '11-halo-chars')
    p.tap('#ts-dock [data-go="home"]'); p.wait_for_timeout(1000)
    check('Halo dock Home closes the panel', not panel_open())
    shot(p, '12-halo-home')
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    check('Halo chat: dock hidden, message box shown, portrait on', not p.is_visible('#ts-dock') and p.is_visible('#send_form') and p.is_visible('#ts-hero'))
    p.tap('#ts-spark'); p.wait_for_timeout(400)
    row = p.evaluate("(()=>{const m=document.getElementById('ts-menu');const t=[...m.querySelectorAll('.ts-menu-item')].filter(b=>!b.hidden).map(b=>Math.round(b.getBoundingClientRect().top));const r=m.getBoundingClientRect();return !m.hidden && t.length>2 && new Set(t).size===t.length && r.height<460 && r.width<280})()")
    check('Halo ✦ opens the actions as a slim vertical list', row)
    shot(p, '13-halo-spark')
    # 2026-12-05 owner bug: scrolling the chips sideways made ST make a new reply. Swipe gestures count only on the last message.
    sw = p.evaluate("""(()=>{let n=0;const f=()=>n++;document.addEventListener('swiped-left',f);
      const fire=el=>el.dispatchEvent(new CustomEvent('swiped-left',{bubbles:true,cancelable:true}));
      fire(document.querySelector('#ts-menu .ts-menu-item:not([hidden])'));const chip=n;
      fire(document.querySelector('#chat .last_mes .mes_text'));document.removeEventListener('swiped-left',f);return [chip,n]})()""")
    check('swipe on the chip row does not make a new reply; swipe on the last message still does', sw == [0, 1], str(sw))
    p.tap('#ts-spark'); p.wait_for_timeout(400)
    check('Halo ✦ again closes the chips', p.evaluate("document.getElementById('ts-menu').hidden"))
    p.wait_for_timeout(2200)
    check('loading screen file follows Halo', 'TS Sora' in p.evaluate("fetch('/user/files/ts-boot.css',{cache:'no-store'}).then(r=>r.ok?r.text():'')"))
    if SKIN != 'halo':
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap('.ts-lk-card[data-skin="original"]'); p.wait_for_timeout(600)
        check('leaving Halo removes its dock, ✦ and portrait', not p.evaluate("!!document.querySelector('#ts-dock, #ts-spark, #ts-hero')") and p.is_visible('#ts-plus'))
        p.keyboard.press('Escape')
    # 2026-12-08 owner bug: on Text Completion → OpenRouter, "Do Sample" / "Add BOS" showed (ST hides them for that service)
    # with a big gap above. And the Reply style buttons must move ST's real sliders (Studio: the ring dial's buttons).
    was_api = p.evaluate("[$('#main_api').val(), $('#textgen_type').val()]")
    p.evaluate("$('#main_api').val('textgenerationwebui').trigger('change'); $('#textgen_type').val('openrouter').trigger('change');")
    p.wait_for_timeout(600)
    p.evaluate("document.querySelector('#leftNavDrawerIcon')?.click()"); p.wait_for_timeout(1200)
    hid = p.evaluate("['do_sample_textgenerationwebui','add_bos_token_textgenerationwebui'].map(i=>getComputedStyle(document.getElementById(i).closest('label')).display)")
    check('AI settings: switches ST hides for OpenRouter stay hidden', hid == ['none', 'none'], str(hid))
    rows = p.evaluate("(()=>{const a=document.getElementById('skip_special_tokens_textgenerationwebui').closest('label').getBoundingClientRect(),b=document.getElementById('include_reasoning_textgenerationwebui').closest('label').getBoundingClientRect(),w=document.querySelector('#left-nav-panel').getBoundingClientRect();return [b.top>=a.bottom-1, b.right<=w.right+1]})()")
    check('AI settings: switch rows stack, none pushed off-screen', rows == [True, True], str(rows))
    btn = '.tss-pre button[data-p="precise"]' if p.evaluate("!!document.querySelector('.tss-rings')") else '.ts-rs-b[data-p="precise"]'
    p.locator(btn).scroll_into_view_if_needed(); p.tap(btn); p.wait_for_timeout(700)
    v = p.evaluate("[document.getElementById('temp_textgenerationwebui').value, document.getElementById('freq_pen_textgenerationwebui').value, SillyTavern.getContext().textCompletionSettings?.temp]")
    check('Reply style Precise moves and saves ST sliders', v[0] == '0.55' and v[1] == '0' and str(v[2]) == '0.55', str(v))
    pill = p.evaluate("(()=>{const s=document.getElementById('min_p_textgenerationwebui'),n=document.getElementById('min_p_counter_textgenerationwebui'),l=s.parentElement.firstElementChild;const a=n.getBoundingClientRect(),b=l.getBoundingClientRect(),c=s.getBoundingClientRect();return Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<8 && c.top>=a.bottom-2})()")
    check('slider value chip sits on the name line, rail below', pill)
    shot(p, '15-ai-sliders')
    p.evaluate("document.querySelector('#leftNavDrawerIcon')?.click()"); p.wait_for_timeout(600)
    p.evaluate(f"$('#main_api').val({was_api[0]!r}).trigger('change'); $('#textgen_type').val({(was_api[1] or 'ooba')!r}).trigger('change');")
    check('no TavernShell errors in the console', not errors, '; '.join(errors[:3]))
    b.close()

fails = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(fails)}/{len(results)} passed. Screenshots: {OUT}/')
sys.exit(1 if fails else 0)
