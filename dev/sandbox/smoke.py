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
                        user_agent='Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)) if 'Internal S' not in str(e) else None)  # 'Internal S…' = ST's own server without internet
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    home_y = p.evaluate("document.querySelector('#chat .welcomePanel') ? document.getElementById('chat').scrollTop : 'no home panel'")
    check('home starts at its top', isinstance(home_y, (int, float)) and home_y < 2, home_y)
    # There is no people button on home: the dock opens Characters.
    open_chars = lambda: p.tap('#ts-dock [data-go="chars"]')
    # One: on the Characters list the ‹ is replaced by the Home button at the top.
    back = lambda: p.tap('#ts-tb-menu' if p.is_visible('#ts-tb-menu') else '#ts-dock [data-go="home"]')
    shot(p, '01-home')
    check('loading overlay is gone once TavernShell is ready', p.evaluate("!document.querySelector('.ts-boot-cover, #preloader')"))
    panel_open = lambda: p.evaluate("!!document.querySelector('#right-nav-panel.openDrawer')")

    # Characters panel from the home screen.
    open_chars(); p.wait_for_timeout(900)
    check('people button opens Characters', panel_open())
    shot(p, '02-characters')
    cards = p.locator('#rm_print_characters_block .character_select')
    h = p.evaluate("(()=>{const c=document.querySelector('#rm_print_characters_block .character_select');if(!c)return 0;const r=c.getBoundingClientRect();return Math.round(100*r.height/r.width)})()")
    check('cards are tall portrait cards (not squashed)', h >= 125, f'height {h}% of the width')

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
    back(); p.wait_for_timeout(1200)
    check('top-bar ‹ closes Characters (stays closed)', not panel_open())

    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(2500)
    open_chars(); p.wait_for_timeout(900)
    card = p.locator('#rm_print_characters_block .character_select', has_text=name).first
    check('favourite saved after reload', ('is_fav' in card.get_attribute('class')) == now)

    # Tapping a card opens that character (ST shows its page over the new chat).
    card.tap()  # the middle of the card, as a thumb does (in One the name lets taps through)
    p.wait_for_timeout(2500)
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
    check('Write personality: the card shows what was written', p.is_visible('.ts-pers-out') and p.inner_text('.ts-pers-out') == val.strip())
    p.tap('.ts-pers-row button:has-text("Edit")'); p.wait_for_timeout(1200)
    check('Write personality: Edit opens the Personality box', p.is_visible('#personality_textarea'))
    shot(p, '06c-personality-edit')
    p.evaluate("document.getElementById('character_cross').click()"); p.wait_for_timeout(800)
    p.tap('.ts-pers-row button:has-text("Undo")'); p.wait_for_timeout(1500)
    check('Write personality Undo empties the field again', p.evaluate("!document.getElementById('personality_textarea').value"))
    p.evaluate("SillyTavern.getContext = window.__tsGC; 0")
    # ‹ on the page goes to the list, ‹ again closes.
    back(); p.wait_for_timeout(1000)
    check('‹ on the page goes to the character list', panel_open() and p.evaluate("getComputedStyle(document.getElementById('rm_characters_block')).display !== 'none'"))
    back(); p.wait_for_timeout(1200)
    check('‹ on the list closes the panel', not panel_open())
    # In a chat, ‹ = back to recent chats (home).
    back(); p.wait_for_timeout(2000)
    check('‹ in a chat goes home', p.evaluate("!!document.querySelector('#chat .welcomePanel, #chat .ts-hello')"))
    shot(p, '07-home-again')
    # v0.2.1 owner report: favourite pictures cut off by their scrolling row.
    try: p.wait_for_selector('.ts-fav-pic', timeout=5000)   # Home fills its favourites just after ST reloads its list; still fails if none ever show
    except Exception: pass
    cut = p.evaluate("(()=>{const r=document.querySelector('.ts-favs-row'),f=document.querySelector('.ts-fav-pic');if(!r||!f)return 'no favourite shown';const a=r.getBoundingClientRect(),b=f.getBoundingClientRect();return Math.min(b.top-a.top,a.bottom-b.bottom,b.left-a.left)})()")
    check('favourite picture is not cut off', isinstance(cut, (int, float)) and cut >= 0, cut)


    acc = lambda: p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ts-accent').trim().toLowerCase()")
    check('no empty swipe pill on messages without swipes', p.evaluate("[...document.querySelectorAll('#chat .mes .swipes-counter')].every(c=>{const s=getComputedStyle(c);return s.display==='none'||s.visibility==='hidden'||+s.opacity===0||!c.offsetParent||/\\d+\\s*\\/\\s*\\d+/.test(c.textContent)})"))

    # v0.2.3: "Close chat" lives in the + menu right after "Add OOC note" (not on the home screen), and closes the chat.
    p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    p.tap('#ts-spark'); p.wait_for_timeout(400)
    order = p.evaluate("[...document.querySelectorAll('#ts-menu .ts-menu-item')].filter(b=>!b.hidden).map(b=>b.dataset.act).slice(0,2)")
    check('+ menu shows Close chat right after Add OOC note', order == ['ooc', 'close'], str(order))
    p.tap('#ts-menu [data-act="close"]'); p.wait_for_timeout(1500)
    check('Close chat in the + menu leaves the chat', not p.evaluate("(()=>{const c=SillyTavern.getContext();return c.characterId!==undefined&&c.characterId!==null&&c.characterId!==''})()"))
    p.evaluate("document.querySelector('#ts-plus').click()"); p.wait_for_timeout(400)
    check('Close chat is hidden on the home screen', p.evaluate("document.querySelector('#ts-menu [data-act=\"close\"]').hidden"))
    p.keyboard.press('Escape')

    # Moods: pick one in Appearance, it applies at once and survives a reload. Dock, ✦ list, chat portrait.
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    check('Appearance shows the 9 moods', p.evaluate("document.querySelectorAll('.ts-lk-mood').length") == 9)
    p.evaluate("document.querySelector('.ts-lk-mood[data-mood=aurum]').click()"); p.wait_for_timeout(400)
    check('a mood chip changes the colours', acc() == '#e7c27d', acc())
    p.evaluate("document.querySelector('.ts-lk-mood[data-mood=velvet]').click()"); p.wait_for_timeout(1500)
    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    check('the mood survives a reload', p.evaluate("document.body.dataset.tsMood === 'velvet'") and acc() == '#ff4d8d', acc())
    p.keyboard.press('Escape'); p.wait_for_timeout(800)
    check('dock shows on home, message box hidden', p.is_visible('#ts-dock') and not p.is_visible('#send_form'))
    p.tap('#ts-dock [data-go="chars"]'); p.wait_for_timeout(1000)
    check('dock Characters opens the list', panel_open() and p.evaluate("document.querySelector('#ts-dock [data-go=chars]').classList.contains('on')"))
    shot(p, '11-chars')
    p.tap('#ts-dock [data-go="home"]'); p.wait_for_timeout(1000)
    check('dock Home closes the panel', not panel_open())
    shot(p, '12-home')
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
    check('chat: dock hidden, message box shown, portrait on', not p.is_visible('#ts-dock') and p.is_visible('#send_form') and p.is_visible('#ts-hero'))
    # 2026-12-30 owner: a tap outside an enlarged picture closes it, and presses nothing underneath.
    zoomed = lambda: p.evaluate("document.querySelectorAll(':is(body, #movingDivs) > .zoomed_avatar').length")
    pic = p.locator('#chat .mes .avatar').last
    pic.tap(); p.wait_for_timeout(900); shot(p, '12b-zoomed')
    check('tapping a message picture enlarges it', zoomed() == 1)
    p.locator(':is(body, #movingDivs) > .zoomed_avatar img').tap(); p.wait_for_timeout(600)
    check('tapping the enlarged picture keeps it open', zoomed() == 1)
    p.evaluate("window.__under = 0; document.getElementById('send_textarea').addEventListener('click', () => window.__under++)")
    p.tap('#send_textarea'); p.wait_for_timeout(900)
    check('tapping outside closes it and presses nothing underneath', zoomed() == 0 and p.evaluate("window.__under") == 0)
    p.tap('#send_textarea'); p.wait_for_timeout(300)
    check('with no picture open, taps work as before', p.evaluate("window.__under") == 1)
    pic.tap(); p.wait_for_timeout(900); p.tap('#closeZoom >> visible=true'); p.wait_for_timeout(900)
    check('the small cross still closes it', zoomed() == 0)
    p.evaluate("document.activeElement?.blur()"); p.wait_for_timeout(300)
    # 2026-12-08 owner bug: with the portrait as background, a second copy of the picture sat in the chat header.
    pbg = lambda on: p.evaluate("on => { const t = document.getElementById('ts-portrait-toggle'); t.checked = on; t.dispatchEvent(new Event('change', { bubbles: true })) }", on)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(500); pbg(True); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
    look = "[document.body.hasAttribute('data-ts-portrait-on'), getComputedStyle(document.querySelector('#ts-hero .ts-hero-img')).display, getComputedStyle(document.querySelector('#ts-portrait-bg .ts-portrait-overlay')||document.body).backgroundImage.includes('gradient')]"
    got = p.evaluate(look)
    check('portrait background: one copy of the picture, soft gradient over it', got == [True, 'none', True], got)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(500); pbg(False); p.keyboard.press('Escape'); p.wait_for_timeout(800)
    p.tap('#ts-spark'); p.wait_for_timeout(400)
    row = p.evaluate("(()=>{const m=document.getElementById('ts-menu');const t=[...m.querySelectorAll('.ts-menu-item')].filter(b=>!b.hidden).map(b=>Math.round(b.getBoundingClientRect().top));const r=m.getBoundingClientRect();return !m.hidden && t.length>2 && new Set(t).size===t.length && r.height<560 && r.width<280})()")
    check('✦ opens the actions as a slim vertical list', row)
    shot(p, '13-spark')
    # 2026-12-05 owner bug: scrolling the chips sideways made ST make a new reply. Swipe gestures count only on the last message.
    sw = p.evaluate("""(()=>{let n=0;const f=()=>n++;document.addEventListener('swiped-left',f);
      const fire=el=>el.dispatchEvent(new CustomEvent('swiped-left',{bubbles:true,cancelable:true}));
      fire(document.querySelector('#ts-menu .ts-menu-item:not([hidden])'));const chip=n;
      fire(document.querySelector('#chat .last_mes .mes_text'));document.removeEventListener('swiped-left',f);return [chip,n]})()""")
    check('swipe on the chip row does not make a new reply; swipe on the last message still does', sw == [0, 1], str(sw))
    p.tap('#ts-spark'); p.wait_for_timeout(400)
    check('✦ again closes the chips', p.evaluate("document.getElementById('ts-menu').hidden"))
    p.wait_for_timeout(2200)
    check('loading screen file follows the look', 'skins/one/fonts' in p.evaluate("fetch('/user/files/ts-boot.css',{cache:'no-store'}).then(r=>r.ok?r.text():'')"))
    # 2026-12-08 owner bug: on Text Completion → OpenRouter, "Do Sample" / "Add BOS" showed (ST hides them for that service)
    # with a big gap above. And the Reply style buttons must move ST's real sliders .
    was_api = p.evaluate("[$('#main_api').val(), $('#textgen_type').val()]")
    p.evaluate("$('#main_api').val('textgenerationwebui').trigger('change'); $('#textgen_type').val('openrouter').trigger('change');")
    p.wait_for_timeout(600)
    p.evaluate("document.querySelector('#leftNavDrawerIcon')?.click()"); p.wait_for_timeout(1200)
    hid = p.evaluate("['do_sample_textgenerationwebui','add_bos_token_textgenerationwebui'].map(i=>getComputedStyle(document.getElementById(i).closest('label')).display)")
    check('AI settings: switches ST hides for OpenRouter stay hidden', hid == ['none', 'none'], str(hid))
    rows = p.evaluate("(()=>{const a=document.getElementById('skip_special_tokens_textgenerationwebui').closest('label').getBoundingClientRect(),b=document.getElementById('include_reasoning_textgenerationwebui').closest('label').getBoundingClientRect(),w=document.querySelector('#left-nav-panel').getBoundingClientRect();return [b.top>=a.bottom-1, b.right<=w.right+1]})()")
    check('AI settings: switch rows stack, none pushed off-screen', rows == [True, True], str(rows))
    btn = '.ts-rs-b[data-p="precise"]'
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
