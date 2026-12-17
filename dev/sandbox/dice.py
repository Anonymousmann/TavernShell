import os, sys, json
# Dice (ui/dice.js, v0.5.0). Usage: python3 dice.py [original|studio|halo]; env TS_URL
from playwright.sync_api import sync_playwright
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8002'); OUT = '/tmp/ts-dice'; os.makedirs(OUT, exist_ok=True)
SKIN = sys.argv[1] if len(sys.argv) > 1 else 'halo'
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
TA = "document.getElementById('send_textarea')"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.set_default_timeout(8000); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    p.add_init_script("localStorage.setItem('ts_test','1'); if(!sessionStorage.getItem('d0')){localStorage.removeItem('tavernshell_dice');sessionStorage.setItem('d0','1')}")
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    if SKIN in ('studio', 'halo'):
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.evaluate("(()=>{const s=document.getElementById('main_api'); s.value='openai'; s.dispatchEvent(new Event('change',{bubbles:true}));})()"); p.wait_for_timeout(1500)
    idx = p.evaluate("SillyTavern.getContext().characters.findIndex(c=>c.name==='Mira')")
    p.evaluate(f"SillyTavern.getContext().selectCharacterById({idx})"); p.wait_for_timeout(2500)
    for _ in range(3):
        if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)

    # fairness: pure roller
    r = p.evaluate("""(()=>{const {rollInt,doRoll}=window.__tsDice;const c=[0,0,0,0,0,0,0];for(let i=0;i<3000;i++)c[rollInt(6)]++;
      let okAdv=true,okDis=true,bad=0;for(let i=0;i<500;i++){const a=doRoll(20,1,0,'adv'),d=doRoll(20,1,0,'dis');
        if(a.total!==Math.max(...a.dice))okAdv=false;if(d.total!==Math.min(...d.dice))okDis=false;if(a.dice[a.dropped]>a.total)bad++;}
      let lo=99,hi=0;for(let i=0;i<3000;i++){const v=rollInt(100);lo=Math.min(lo,v);hi=Math.max(hi,v)}
      return {c:c.slice(1),okAdv,okDis,bad,lo,hi}})()""")
    chi = sum((x - 500) ** 2 / 500 for x in r['c'])
    check('d6 x3000 spread fair (chi2 < 20.5, p>.001)', chi < 20.5 and min(r['c']) > 0, f"{r['c']} chi2={chi:.1f}")
    check('d100 stays within 1..100', r['lo'] >= 1 and r['hi'] <= 100, f"{r['lo']}..{r['hi']}")
    check('advantage keeps higher, disadvantage lower (x500)', r['okAdv'] and r['okDis'] and r['bad'] == 0)
    s = p.evaluate("""(()=>{const {doRoll}=window.__tsDice;let q=[4,5],i=0;const rng=()=>q[i++%2];
      const a=doRoll(6,2,3,'normal',rng); i=0;q=[14,6]; const v=doRoll(20,1,3,'adv',()=>q[i++]); i=0; const n=doRoll(20,1,-2,'normal',()=>1); i=0; const m=doRoll(20,1,0,'normal',()=>20);
      return [a.text,v.text,n.text,n.nat,m.nat,m.text]})()""")
    check('text 2d6+3', s[0] == '*rolls 2d6+3: 4 + 5 + 3 = 12*', s[0])
    check('text advantage', s[1] == '*rolls d20+3 with advantage: 14 | 6 → 14 + 3 = 17*', s[1])
    check('negative bonus + nat1', s[2] == '*rolls d20-2: 1 - 2 = -1*' and s[3] == 1, s[2])
    check('nat20 detected, plain text', s[4] == 20 and s[5] == '*rolls d20: 20*', s[5])

    # UI
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(700)
    check('sheet opens', p.evaluate("!document.querySelector('.ts-dice').hidden && document.querySelector('.ts-dice').classList.contains('ts-open')"))
    check('7 die chips, d20 selected by default', p.locator('.ts-dice-chip').count() == 7 and p.evaluate("document.querySelector('.ts-dice-chip.ts-on').textContent") == 'd20')
    check('segmented control visible for d20', p.locator('.ts-dice-seg').is_visible())
    p.screenshot(path=f'{OUT}/{SKIN}-1-open.png')
    p.tap('.ts-dice-chip[data-d="6"]'); p.wait_for_timeout(150)
    check('segmented hidden for d6', not p.locator('.ts-dice-seg').is_visible())
    for _ in range(2): p.tap('[data-k=count] button >> nth=1'); p.wait_for_timeout(80)
    for _ in range(3): p.tap('[data-k=bonus] button >> nth=1'); p.wait_for_timeout(80)
    check('steppers: 3 dice, +3', p.evaluate("[...document.querySelectorAll('.ts-dice-sv')].map(o=>o.textContent).join()") == '3,+3')
    # loop through the UI: fairness and totals
    ok = True; seen = set()
    for _ in range(40):
        p.tap('.ts-dice-roll'); 
        t = p.evaluate("[document.querySelector('.ts-dice-total').textContent, document.querySelector('.ts-dice-break').textContent]")
        nums = [int(x) for x in __import__('re').findall(r'\d+', t[1])]
        if not (len(nums) == 5 and all(1 <= x <= 6 for x in nums[:3]) and nums[3] == 3 and sum(nums[:4]) == nums[4] == int(t[0])): ok = False; print(t)
        seen.update(nums[:3])
    check('UI: 40 rolls of 3d6+3 add up, all dice 1..6, all faces seen', ok and seen == {1, 2, 3, 4, 5, 6})
    check('history capped at 8', p.locator('.ts-dice-hrow').count() == 8)
    p.screenshot(path=f'{OUT}/{SKIN}-2-roll.png')
    # reset to d20 adv
    p.tap('.ts-dice-chip[data-d="20"]'); p.tap('.ts-dice-segb[data-m=adv]'); p.wait_for_timeout(100)
    check('advantage forces count 1', p.evaluate("document.querySelector('[data-k=count] output').textContent") == '1' and p.evaluate("document.querySelector('[data-k=count] button').disabled"))
    got = False
    for _ in range(60):
        p.tap('.ts-dice-roll')
        d = p.evaluate("(()=>{const k=[...document.querySelectorAll('.ts-dice-keep')].map(e=>+e.textContent),x=[...document.querySelectorAll('.ts-dice-drop')].map(e=>+e.textContent);return {k,x,t:+document.querySelector('.ts-dice-total').textContent}})()")
        if len(d['k']) + len(d['x']) != 2 or d['t'] - 3 != max(d['k'] + d['x']): got = False; print(d); break
        got = True
        if d['t'] - 3 == 20 or d['t'] - 3 == 1: break
    check('UI advantage: two shown, dropped struck, total = higher + 3', got)
    # force nat 20 / nat 1 visuals
    p.evaluate("window.__force=1")
    def until(want):
        for _ in range(400):
            p.click('.ts-dice-roll')
            if p.evaluate("document.querySelector('.ts-dice-result').classList.contains('ts-nat%d')" % want): return True
        return False
    p.tap('.ts-dice-segb[data-m=normal]')
    for _ in range(3): p.evaluate("document.querySelectorAll('[data-k=count] button')[0].click()")
    check('nat 20 appears with glow + words', until(20) and p.evaluate("document.querySelector('.ts-dice-nat').textContent") == 'Natural 20')
    p.wait_for_timeout(400); p.screenshot(path=f'{OUT}/{SKIN}-3-nat20.png')
    check('nat 1 appears in red token', until(1) and p.evaluate("document.querySelector('.ts-dice-nat').textContent") == 'Natural 1')
    p.wait_for_timeout(400); p.screenshot(path=f'{OUT}/{SKIN}-4-nat1.png')
    # add to message keeps existing text
    p.evaluate(f"(()=>{{const t={TA};t.value='I swing my sword.';t.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
    p.click('.ts-dice-roll'); txt = p.evaluate("(()=>{const h=JSON.parse(localStorage.getItem('tavernshell_dice')).hist[0];return h.text})()")
    p.tap('.ts-dice-add'); p.wait_for_timeout(700)
    v = p.evaluate(f"{TA}.value")
    check('Add to message appends after existing text', v == 'I swing my sword. ' + txt, v)
    check('sheet closed after Add', p.evaluate("document.querySelector('.ts-dice').hidden"))
    # empty box
    p.evaluate(f"{TA}.value=''")
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(600)
    p.tap('.ts-dice-roll'); txt = p.evaluate("JSON.parse(localStorage.getItem('tavernshell_dice')).hist[0].text")
    p.tap('.ts-dice-add'); p.wait_for_timeout(500)
    check('Add into empty box: exact text, no leading space', p.evaluate(f"{TA}.value") == txt, txt)
    # send
    p.evaluate(f"{TA}.value=''")
    # Send: the sandbox has no AI key, so ST itself refuses to start a reply and adds no message.
    # We therefore watch the real Send button: it must be clicked while the box holds the exact text.
    p.evaluate("window.__sent=[];document.getElementById('send_but').addEventListener('click',()=>window.__sent.push(document.getElementById('send_textarea').value),true)")
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(600)
    p.tap('.ts-dice-roll'); txt = p.evaluate("JSON.parse(localStorage.getItem('tavernshell_dice')).hist[0].text")
    p.tap('.ts-dice-send'); p.wait_for_timeout(800)
    sent = p.evaluate("window.__sent")
    check('Send clicks ST send button once with the exact text in the box', sent == [txt], sent)
    check('sheet closed after Send', p.evaluate("document.querySelector('.ts-dice').hidden"))
    # Send with existing text keeps it
    p.evaluate(f"(()=>{{const t={TA};t.value='I attack.';t.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
    p.evaluate("window.__sent=[];document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(600)
    p.tap('.ts-dice-roll'); txt = p.evaluate("JSON.parse(localStorage.getItem('tavernshell_dice')).hist[0].text")
    p.tap('.ts-dice-send'); p.wait_for_timeout(800)
    check('Send with text already typed sends both', p.evaluate("window.__sent") == ['I attack. ' + txt], p.evaluate("window.__sent"))
    # persistence
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(500)
    p.tap('.ts-dice-chip[data-d="12"]'); p.wait_for_timeout(100)
    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape')
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(600)
    check('last die + bonus remembered after reload', p.evaluate("document.querySelector('.ts-dice-chip.ts-on').textContent") == 'd12' and p.evaluate("document.querySelectorAll('.ts-dice-sv')[1].textContent") == '+3')
    p.screenshot(path=f'{OUT}/{SKIN}-5-reload.png')
    p.tap('.ts-dice-clear'); p.wait_for_timeout(100)
    check('Clear empties history', p.locator('.ts-dice-hrow').count() == 0)
    # tap targets
    sm = p.evaluate("[...document.querySelectorAll('.ts-dice button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<36).map(b=>b.className)")
    check('no tap target under 36px', not sm, sm)
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:dice'))"); p.wait_for_timeout(500); p.tap('.ts-dice .ts-rpg-close'); p.wait_for_timeout(500)
    check('closes', p.evaluate("document.querySelector('.ts-dice').hidden"))
    check('no TavernShell console errors', not errs, errs[:2])
    b.close()
print(f'{SKIN}: {sum(res)}/{len(res)} passed'); sys.exit(0 if all(res) else 1)
