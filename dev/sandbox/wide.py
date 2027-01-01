"""Wide-screen layout (skins/one/wide.css, ui/wide.js). Usage: python3 wide.py laptop | phone  (phone = pixel check that nothing changed there)."""
import sys
from playwright.sync_api import sync_playwright
ok=lambda n,c,i='':print('PASS' if c else 'FAIL',n,i)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(**k):
        p=b.new_context(**k).new_page(); p.set_default_timeout(5000); p.goto('http://127.0.0.1:8000',timeout=60000); p.wait_for_selector('body.ts-on',state='attached',timeout=60000); p.wait_for_timeout(2500); p.keyboard.press('Escape'); return p
    if sys.argv[1]=='phone':
        p=page(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
        ok('no background layer on phone',p.evaluate("!document.getElementById('ts-amb')"))
        p.add_style_tag(content='*,*::before,*::after{animation-play-state:paused!important;transition:none!important;caret-color:transparent!important}')
        def both(n):
            p.wait_for_timeout(500); a=p.screenshot(); p.evaluate("document.querySelector('link[data-ts=\"skins/one/wide.css\"]').disabled=true"); p.wait_for_timeout(300); c=p.screenshot()
            p.evaluate("document.querySelector('link[data-ts=\"skins/one/wide.css\"]').disabled=false"); p.wait_for_timeout(200); ok('phone identical: '+n,a==c)
        both('home'); p.tap('#ts-dock [data-go="chars"]'); both('characters')
        p.evaluate("SillyTavern.getContext().selectCharacterById(2)"); p.wait_for_timeout(1200); p.evaluate("SillyTavern.getContext().selectCharacterById(2)"); p.wait_for_timeout(800); both('character / chat')
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-hub'))"); both('settings')
    else:
        p=page(viewport={'width':1366,'height':768})
        cur=lambda:p.evaluate("document.querySelector('#ts-dock .on')?.dataset.go||''"); go=lambda g:(p.click(f'#ts-dock [data-go="{g}"]'),p.wait_for_timeout(700))
        for g in ['chars','explore','settings','home','explore','chars','settings','home']:
            go(g); ok('rail → '+g,cur()==g,cur())
        ok('home closes everything',p.evaluate("(document.getElementById('ts-hub')?.hidden??true)&&document.getElementById('ts-explore').hidden&&!document.body.hasAttribute('data-ts-panel-open')"))
        p.hover('.ts-fav >> nth=1'); p.wait_for_timeout(300); ok('card tilts',p.evaluate("document.querySelectorAll('.ts-fav')[1].hasAttribute('data-tilt')"))
        p.click('.ts-fav >> nth=1'); p.wait_for_timeout(1500); ok('chat opens, nothing marked',cur()=='' )
        ok('no sideways scroll',p.evaluate("document.getElementById('chat').scrollWidth<=document.getElementById('chat').clientWidth"))
        p.click('#ts-topbar .ts-tb-who'); p.wait_for_timeout(700); ok('name opens the character panel',p.evaluate("document.querySelector('#right-nav-panel').classList.contains('openDrawer')"))
        p.click('#ts-tb-menu'); p.wait_for_timeout(600); p.screenshot(path='/tmp/ts-wide-back.png')
        go('home'); ok('rail home leaves the chat',p.evaluate("document.body.hasAttribute('data-ts-h-home')") and cur()=='home')
        # frame times while the pointer moves over cards and the background lives, CPU slowed 4x
        c=p.context.new_cdp_session(p); c.send('Emulation.setCPUThrottlingRate',{'rate':4})
        p.evaluate("()=>{window.__f=[];let l=performance.now();const t=n=>{__f.push(n-l);l=n;requestAnimationFrame(t)};requestAnimationFrame(t)}")
        for i in range(60): p.mouse.move(150+i*16,520+(i%10)*12); p.wait_for_timeout(16)
        f=sorted(p.evaluate("__f.slice(5)")); ok('motion is smooth (4x slower CPU)',f[int(len(f)*.95)]<40,f'median {f[len(f)//2]:.1f} ms, 95% {f[int(len(f)*.95)]:.1f} ms')
        c.send('Emulation.setCPUThrottlingRate',{'rate':1})
        p.emulate_media(reduced_motion='reduce'); p.wait_for_timeout(300); ok('reduced motion stops the background',p.evaluate("getComputedStyle(document.querySelector('#ts-amb i')).animationName")=='none')
