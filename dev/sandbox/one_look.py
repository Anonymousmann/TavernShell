#!/usr/bin/env python3
"""The One look in a real SillyTavern, as a phone. Needs the demo characters: python3 make_demo.py <ST>/data/default-user
Usage: python3 one_look.py [url]. About 45 s."""
import os, sys, glob
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
CHROME = os.environ.get('CHROME') or (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') + ['/usr/bin/google-chrome'])[0]
res = []
def check(n, ok, info=''):
    ok = bool(ok); res.append((n, ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info != '' else ''), flush=True)
MOODS = dict(velvet='#ff4d8d', green='#7fb77e', iris='#9781ff', aurum='#e7c27d', candle='#f7ab3c', neon='#ff4fd8', cine='#ff5a36', daylight='#d02a68')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    p = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)) if 'Internal S' not in str(e) else None)
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    def ready(): p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_selector('.recentChat', state='attached'); p.wait_for_timeout(1800); p.keyboard.press('Escape')
    J = p.evaluate
    acc = lambda: J("getComputedStyle(document.documentElement).getPropertyValue('--ts-accent').trim().toLowerCase()")
    ev = lambda n: J("n => document.dispatchEvent(new CustomEvent(n))", n)
    gap = lambda: J("(()=>{const c=document.querySelector('#chat');return Math.round(c.scrollHeight-c.clientHeight-c.scrollTop)})()")
    p.goto(URL); ready()
    top = J("document.querySelector('.recentChat')?.textContent || ''")
    if 'Lirael Voss' not in top: print('STOP: the newest chat here is not the demo chat, so the chat checks would mean nothing.\nRun first: python3 make_demo.py <ST>/data/default-user  (then start this again)'); b.close(); sys.exit(2)
    check('the one look is on', J("document.body.classList.contains('ts-skin-one')"))
    ev('ts:open-look'); p.wait_for_timeout(300); got = {}
    for m in MOODS: J("m => document.querySelector(`#ts-look [data-mood=${m}]`).click()", m); p.wait_for_timeout(90); got[m] = acc()
    check('all 8 moods apply their colours', got == MOODS, '' if got == MOODS else got)
    # Green = the owner's Greenhouse theme: leaf pictures, leaf corners, Nunito + Fraunces; the other moods load none of its text font.
    nun = "[...document.fonts].filter(f => f.family.includes('Nunito') && f.status === 'loaded').length"
    J("document.querySelector('#ts-look [data-mood=green]').click()"); p.wait_for_timeout(700)
    g = J("(()=>{const c=s=>getComputedStyle(document.querySelector(s));return [document.documentElement.dataset.tsAvatar,c('.ts-fav').borderRadius,c('.ts-h-cont-go').borderRadius,c('.ts-hello-title').fontFamily.includes('Fraunces'),c('.recentChat .chatMessage').fontFamily.includes('Nunito')]})()")
    check('green: leaf pictures, leaf corners, Fraunces and Nunito', g == ['leaf', '56px 56px 56px 10px', '16px 4px', True, True] and J(nun) > 0, g)
    J("document.querySelector('#ts-look [data-mood=velvet]').click()"); p.wait_for_timeout(200)
    check('velvet: round again', J("document.documentElement.dataset.tsAvatar + getComputedStyle(document.querySelector('.ts-fav')).borderRadius") == 'circle20px')
    J("document.querySelector('#ts-look [data-mood=velvet]').click()"); p.tap('.ts-look-done'); p.wait_for_timeout(1600)
    p.reload(); ready()
    check('velvet does not load the green text font', J(nun) == 0)
    check('look and mood survive a reload', J("document.body.classList.contains('ts-skin-one') && document.body.dataset.tsMood") == 'velvet' and acc() == MOODS['velvet'])
    d = J("(()=>{const r=document.querySelector('#ts-dock').getBoundingClientRect();return [r.top,r.right/innerWidth]})()")
    check('main buttons sit at the top, left of the dead strip', d[0] < 20 and d[1] < .734, [round(x, 2) for x in d])
    check('no message box on home', not p.is_visible('#send_form'))
    c = J("(()=>{const r=document.querySelector('.ts-h-cont').getBoundingClientRect();return [r.left,r.top,r.width]})()")
    check('cover fills the top edge to edge', c == [0, 0, 390], c)
    check('chat previews show no * marks', '*' not in J("[...document.querySelectorAll('.recentChat .chatMessage')].map(e=>e.textContent).join('')"))
    p.tap('#ts-dock [data-go=chars]'); p.wait_for_timeout(900)
    check('dock opens Characters', J("!!document.querySelector('#right-nav-panel.openDrawer')") and p.is_visible('#ts-dock'))
    p.tap('#ts-dock [data-go=home]'); p.wait_for_timeout(800)
    check('dock Home closes it again', not J("!!document.querySelector('#right-nav-panel.openDrawer')"))
    p.tap('#ts-dock [data-go=settings]'); p.wait_for_timeout(700); check('dock opens Settings', p.is_visible('#ts-hub .ts-hub-row')); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    # Shared settings parts: − and + move SillyTavern's own slider, on both sides of the dead strip (skins/one/parts.css, ui/slider-steps.js).
    ev('ts:open-hub'); p.wait_for_timeout(400); J("document.querySelector('#ts-hub .ts-hub-row[data-target=ai-config-button]').click()"); p.wait_for_timeout(1000)
    T = "(()=>{const r=[...document.querySelectorAll('#left-nav-panel .ts-steps')].find(e=>e.offsetParent&&/^temp/.test(e.querySelector('input[type=range]').id));return r})()"
    val = lambda: float(J(T + ".querySelector('input[type=range]').value")); num = lambda: float(J(T + ".querySelector('input[type=number]').value"))
    J(T + ".scrollIntoView({block:'center'})"); p.wait_for_timeout(200); v0 = val()
    J(T + ".setAttribute('data-t1','1')"); p.tap('[data-t1] .ts-step-up'); p.wait_for_timeout(200); v1 = val(); n1 = num(); p.tap('[data-t1] .ts-step-down'); p.wait_for_timeout(200)
    check('slider + and − move the slider and its number', v1 > v0 and abs(n1 - v1) < .011 and abs(val() - v0) < .06, f'{v0} -> {v1} (number {n1}) -> {val()}')
    st = J("(()=>{const q=s=>document.querySelector('[data-t1] '+s).getBoundingClientRect();return [q('.ts-step-down').right/innerWidth,q('.ts-step-up').left/innerWidth]})()")
    check('− ends before the dead strip, + starts after it', st[0] <= .734 and st[1] >= .823, [round(x, 3) for x in st])
    sw = J("(()=>{const e=[...document.querySelectorAll('.drawer-content.openDrawer .checkbox_label > input[type=checkbox]')].find(e=>e.offsetParent);if(!e)return null;const r=e.getBoundingClientRect(),l=e.closest('label').getBoundingClientRect();return [r.right/innerWidth,l.width/innerWidth]})()")
    check('switch at the far right, its whole row is tappable', sw and sw[0] > .9 and sw[1] > .85, sw)
    p.tap('#ts-dock [data-go=home]'); p.wait_for_timeout(700)
    p.tap('.ts-h-cont-go'); p.wait_for_timeout(2600)
    check('Resume opens the chat at its newest message', J("document.querySelectorAll('#chat .mes').length") > 1 and gap() <= 2, f'{gap()}px from the end')
    check('chat: main buttons gone, message box and portrait there', not p.is_visible('#ts-dock') and p.is_visible('#send_form') and p.is_visible('#ts-hero'))
    check('time is short, without the date', J("/^\\d{1,2}:\\d\\d/.test(document.querySelector('#chat .mes .timestamp').dataset.tsTime)"))
    J("document.querySelector('#chat').scrollTo(0,0)"); p.wait_for_timeout(400)
    check('portrait shows the name and the card\'s first line', J("document.querySelector('.ts-hero-n').textContent") == 'Lirael Voss' and J("document.querySelector('.ts-hero-s').textContent").startswith('Moon witch'))
    p.tap('#ts-spark'); p.wait_for_timeout(400); r = J("(()=>{const r=document.querySelector('#ts-menu').getBoundingClientRect();return [r.right/innerWidth,r.top]})()")
    check('✦ list opens, left of the dead strip, below the top bar', r[0] < .734 and r[1] > 56, [round(x, 2) for x in r])
    p.tap('#ts-spark'); p.wait_for_timeout(400); check('✦ again closes it', J("document.querySelector('#ts-menu').hidden"))
    J("document.querySelector('#chat').scrollTo(0,520)"); p.wait_for_timeout(300)
    p.tap('#chat .mes[is_user=true] .extraMesButtonsHint'); p.wait_for_timeout(400)
    r = J("(()=>{const m=document.querySelector('.extraMesButtons.visible');if(!m)return null;const r=m.getBoundingClientRect();return [r.left,r.right]})()")
    check('… menu of your message stays on the screen', r and r[0] >= 0 and r[1] <= 390, r)
    J("document.body.click()"); p.wait_for_timeout(300)
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1500); check('‹ goes back home', p.is_visible('.ts-h-cont'))
    f = J("fetch('/user/files/ts-boot.css',{cache:'no-store'}).then(r=>r.ok?r.text():'')"); check('loading screen follows One', 'skins/one/fonts' in f)
    check('no TavernShell errors', not errs, errs[:2] or '')
    b.close()
bad = [n for n, o in res if not o]; print(f'{len(res) - len(bad)}/{len(res)} passed'); sys.exit(1 if bad else 0)
