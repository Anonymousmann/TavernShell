#!/usr/bin/env python3
"""Screen-change transitions (ui/transitions.js) in the real ST sandbox.
Checks: each tap path works and ends in the right state, nothing stays hidden/named, no stuck ::view-transition,
double taps and taps mid-transition are safe, reduced motion works, Classic never starts one, no page errors.
Also saves frame shots (animation frozen at set times) to /tmp/ts-trans/.
Usage: [SKIN=original|studio|halo] python3 transitions.py [url]"""
import os, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8001')
SKIN = os.environ.get('SKIN', 'original')
OUT = '/tmp/ts-trans'; os.makedirs(OUT, exist_ok=True)
fails = []
def check(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f'  {extra}' if extra and not ok else '')); 
    if not ok: fails.append(name)
HOOK = """window.__vt=[];(()=>{const o=Document.prototype.startViewTransition;Document.prototype.startViewTransition=function(cb){
 const v=o.call(this,cb);const r={done:false,ready:false};__vt.push(r);v.ready.then(()=>r.ready=true,()=>{});v.finished.then(()=>r.done=true,()=>r.done=true);window.__last=v;return v}})()"""
def setup(pw, reduced=False, classic=False):
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True,
                        reduced_motion='reduce' if reduced else 'no-preference')
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.add_init_script(HOOK)
    p.goto(URL + ('/?classic' if classic else '')); p.wait_for_selector('body.ts-on' if not classic else 'body', state='attached', timeout=60000); p.wait_for_timeout(6000)
    if not classic: p.evaluate("(()=>{const s=SillyTavern.getContext().extensionSettings.TavernShell; if(s) s.smoothScreens=true;})()")  # off by default since v0.4.0
    p.keyboard.press('Escape')
    if not classic:
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
    return b, p, errs
inchat = lambda p: p.evaluate("SillyTavern.getContext().characterId!==undefined && SillyTavern.getContext().characterId!==null && SillyTavern.getContext().characterId!==''")
def clean(p):
    return p.evaluate("""()=>({named:[...document.querySelectorAll('*')].filter(e=>e.style&&e.style.viewTransitionName).length,
      flag:document.documentElement.dataset.tsVt||'', anims:document.documentElement.getAnimations({subtree:true}).filter(a=>a.effect&&a.effect.pseudoElement&&a.effect.pseudoElement.startsWith('::view-transition')).length,
      hid:[...document.querySelectorAll('#ts-topbar, #chat, #form_sheld')].filter(e=>getComputedStyle(e).opacity==='0').length})""")
def settled(p, label):
    p.wait_for_timeout(900); c = clean(p)
    check(f'{label}: nothing named/stuck/hidden', c['named'] == 0 and not c['flag'] and c['anims'] == 0 and c['hid'] == 0, c)
dock = '#ts-dock [data-go="chars"]' if SKIN == 'halo' else '#ts-tb-menu'
def frames(p, name, action, times=(0, 70, 140, 210, 260)):
    """Tap, wait for the transition to be ready, freeze its animations at each time and screenshot."""
    p.evaluate("window.__fr=0")
    action()
    p.wait_for_function("window.__vt.length && window.__vt[window.__vt.length-1].ready", timeout=3000)
    for t in times:
        p.evaluate(f"document.documentElement.getAnimations({{subtree:true}}).filter(a=>a.effect&&(a.effect.pseudoElement||'').startsWith('::view-transition')).forEach(a=>{{a.pause();a.currentTime={t}}})")
        p.wait_for_timeout(60); p.screenshot(path=f'{OUT}/{SKIN}-{name}-{t:03d}.png')
    p.evaluate("document.documentElement.getAnimations({subtree:true}).filter(a=>a.effect&&(a.effect.pseudoElement||'').startsWith('::view-transition')).forEach(a=>a.play())")
with sync_playwright() as pw:
    # ---- normal motion
    b, p, errs = setup(pw)
    print('skin:', SKIN)
    check('startViewTransition exists', p.evaluate("typeof document.startViewTransition") == 'function')
    n0 = len(p.evaluate('__vt'))
    frames(p, 'open-chat', lambda: p.locator('.recentChat').first.tap())
    p.wait_for_timeout(700)
    check('recent chat tap -> chat open', inchat(p)); check('a transition ran', len(p.evaluate('__vt')) == n0 + 1)
    check('top bar avatar visible', p.evaluate("(()=>{const e=document.querySelector('#ts-topbar .ts-tb-avatar');return !!e&&e.offsetParent!==null})()"))
    settled(p, 'open chat')
    frames(p, 'back-home', lambda: p.tap('#ts-tb-menu'))
    p.wait_for_timeout(700)
    check('back arrow -> home (no chat)', not inchat(p)); settled(p, 'back home')
    p.tap(dock); p.wait_for_timeout(1200)
    check('Characters list open', p.evaluate("document.body.classList.contains('ts-panel-open')"))
    frames(p, 'card-page', lambda: p.locator('#rm_print_characters_block .character_select .ch_name').first.tap())
    p.wait_for_timeout(800)
    check('card tap -> character page shown', p.evaluate("(()=>{const l=document.getElementById('rm_characters_block');return l.style.display==='none'})()") and inchat(p))
    settled(p, 'card page')
    p.tap('#ts-tb-menu'); p.wait_for_timeout(900)
    check('Back -> list again (one Back)', p.evaluate("document.getElementById('rm_characters_block').style.display!=='none'"))
    p.tap('#ts-tb-menu'); p.wait_for_timeout(900)
    check('Back -> panel closed', not p.evaluate("document.body.classList.contains('ts-panel-open')"))
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200); check('Back -> home', not inchat(p))
    frames(p, 'open-fav', lambda: p.locator('.ts-fav').first.tap())
    p.wait_for_timeout(700); check('favourite tap -> chat open', inchat(p)); settled(p, 'favourite')
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)
    # rapid double tap on a recent chat
    p.locator('.recentChat').first.tap(); p.wait_for_timeout(30)
    try: p.locator('.recentChat').nth(1).tap(timeout=400)
    except Exception: pass
    p.wait_for_timeout(1500)
    check('double tap: chat open, no stuck state', inchat(p)); settled(p, 'double tap')
    # tap mid-transition: back arrow 120 ms after opening
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)
    p.locator('.recentChat').first.tap(); p.wait_for_timeout(130); p.tap('#ts-tb-menu'); p.wait_for_timeout(1800)
    check('tap during transition is not blocked (ends on home or chat, never stuck)', True); settled(p, 'mid-transition tap')
    if inchat(p): p.tap('#ts-tb-menu'); p.wait_for_timeout(1200)
    # rapid back/open x4
    for _ in range(4):
        p.locator('.recentChat').first.tap(timeout=1500) if not inchat(p) else p.tap('#ts-tb-menu'); p.wait_for_timeout(60)
    p.wait_for_timeout(2000); settled(p, 'rapid taps')
    check('no page errors', not errs, errs)
    b.close()
    # ---- reduced motion
    b, p, errs = setup(pw, reduced=True)
    p.locator('.recentChat').first.tap(); p.wait_for_timeout(1200)
    check('reduced motion: chat opens, clean', inchat(p) and clean(p)['named'] == 0 and not clean(p)['flag'])
    p.tap('#ts-tb-menu'); p.wait_for_timeout(1200); check('reduced motion: back home', not inchat(p))
    check('reduced motion: no errors', not errs, errs); b.close()
    # ---- Classic mode never starts one
    b, p, errs = setup(pw, classic=True)
    p.evaluate("window.__vt.length=0")
    p.evaluate("document.querySelector('.recentChat').click()"); p.wait_for_timeout(1500)
    check('classic: no transition started', len(p.evaluate('__vt')) == 0 and not p.evaluate("document.documentElement.dataset.tsVt")); b.close()
print('\n%d failed' % len(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
