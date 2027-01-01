"""Calm mode on wide screens (ui/wide.js wideMotion): Firefox starts calm, a setting overrides, calm stops movement."""
from playwright.sync_api import sync_playwright
ok=lambda n,c,i='':print('PASS' if c else 'FAIL',n,i)
FF='Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(**k):
        p=b.new_context(viewport={'width':1366,'height':768},**k).new_page(); p.set_default_timeout(5000); p.goto('http://127.0.0.1:8000',timeout=60000)
        p.wait_for_selector('body.ts-on',state='attached',timeout=60000); p.wait_for_timeout(2500); p.keyboard.press('Escape'); return p
    calm=lambda p:p.evaluate("document.body.hasAttribute('data-ts-calm')")
    anim=lambda p:p.evaluate("getComputedStyle(document.querySelector('#ts-amb i')).animationName")
    p=page(); ok('Chrome: moves by default',not calm(p) and anim(p)!='none',anim(p))
    p.hover('.ts-fav >> nth=1'); p.wait_for_timeout(300); ok('Chrome: card tilts',p.evaluate("document.querySelectorAll('.ts-fav')[1].hasAttribute('data-tilt')"))
    p.evaluate("SillyTavern.getContext().extensionSettings.TavernShell.wideMotion=false;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'wideMotion'}}))"); p.wait_for_timeout(300)
    ok('setting false → calm, lights still',calm(p) and anim(p)=='none',anim(p))
    p.mouse.move(5,5); p.hover('.ts-fav >> nth=2'); p.wait_for_timeout(300); ok('calm: no tilt',not p.evaluate("document.querySelectorAll('.ts-fav')[2].hasAttribute('data-tilt')"))
    ok('calm: home still shows cards',p.evaluate("document.querySelectorAll('.ts-fav').length")>0)
    q=page(user_agent=FF); ok('Firefox: calm by itself',calm(q) and anim(q)=='none')
    q.evaluate("SillyTavern.getContext().extensionSettings.TavernShell.wideMotion=true;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'wideMotion'}}))"); q.wait_for_timeout(300)
    ok('Firefox + setting true → moves',not calm(q) and anim(q)!='none')
    r=page(viewport=None) if False else None
    b.close()
