import os, sys, json
# Novel message style test (ui/novel.js, setting msgStyle). Usage: python3 novel.py [url]  ; SKIN=original|studio|halo|all (default all)
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8003'); OUT = '/tmp/ts-novel'; os.makedirs(OUT, exist_ok=True)
SKINS = ['original', 'studio', 'halo'] if os.environ.get('SKIN', 'all') == 'all' else [os.environ['SKIN']]
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
ADD = """(([name,mes,isUser])=>{const c=SillyTavern.getContext();const m={name,is_user:isUser,is_system:false,send_date:Date.now(),mes};c.chat.push(m);c.addOneMessage(m);
 c.eventSource.emit(isUser?c.eventTypes.USER_MESSAGE_RENDERED:c.eventTypes.CHARACTER_MESSAGE_RENDERED,c.chat.length-1);})"""
SNAP = """(()=>{const g=(el,props)=>{if(!el)return null;const s=getComputedStyle(el);return props.map(p=>s[p]).join('|')};
 const out=[];for(const m of document.querySelectorAll('#chat .mes')){const u=m.getAttribute('is_user')==='true';
  out.push([u, g(m,['display','paddingTop','paddingLeft','paddingBottom','maxWidth','justifyContent']),
   g(m.querySelector('.mes_text'),['backgroundColor','backgroundImage','paddingTop','paddingLeft','borderRadius','boxShadow','fontSize','lineHeight','width','color']),
   g(m.querySelector('.mes_block'),['maxWidth','paddingLeft','borderLeftWidth','alignItems']),
   g(m.querySelector('.name_text'),['fontFamily','fontSize','fontVariantCaps','color']),
   g(m.querySelector('.mesAvatarWrapper'),['position','width','display']),
   g(m,['--x'])].join(' ## '))}return out})()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    for SKIN in SKINS:
        print('=== skin', SKIN)
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        p = ctx.new_page(); p.set_default_timeout(8000); errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
        p.keyboard.press('Escape')
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{SKIN}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(600)
        p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
        for _ in range(3):
            if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
        main = p.evaluate("SillyTavern.getContext().name2"); me = p.evaluate("SillyTavern.getContext().name1")
        add = lambda name, mes, u=False: p.evaluate(ADD, [name, mes, u])
        add(main, '*The corridor smells of rain and old paper.* The lamp flickers once, twice, and then settles into a steady amber glow that makes the shelves look taller than they are.\n\n"You came back," she says. "I wasn\'t sure you would."\n\nRachel Yu: "Help me!" she cries.\n\nTeacher Chen: "Stay calm," he says. "We will manage."')
        add(me, 'I nod slowly. "I said I would. Lead the way."\n\nI follow her into the dark.', True)
        add(main, '*She smiles.* "Mind the third step, it creaks."\n\n(OOC: this is a long scene, keep the pace.)\n\nA very long unbreakable string: ' + 'x' * 120)
        add(main, 'Third reply with a swipe target. "Quote here."')
        p.wait_for_timeout(1000)
        p.evaluate("document.querySelector('#chat').lastElementChild.scrollIntoView()"); p.wait_for_timeout(300)
        setk = lambda k, v: p.evaluate("([k,v])=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s[k]=v;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:k}}))}", [k, v])
        setk('msgStyle', 'bubbles'); p.wait_for_timeout(300)
        snap_b = p.evaluate(SNAP); p.screenshot(path=f'{OUT}/{SKIN}-1-bubbles.png')
        t0 = p.evaluate("performance.now()"); setk('msgStyle', 'novel'); p.wait_for_timeout(200)
        check('body.ts-novel on', p.evaluate("document.body.classList.contains('ts-novel')"))
        snap_n = p.evaluate(SNAP)
        check('novel differs from bubbles', snap_n != snap_b)
        p.evaluate("document.querySelector('#chat').lastElementChild.scrollIntoView()"); p.wait_for_timeout(300)
        p.screenshot(path=f'{OUT}/{SKIN}-2-novel-bottom.png')
        p.evaluate("document.querySelector('#chat .mes:nth-last-child(5)')?.scrollIntoView()"); p.wait_for_timeout(300)
        p.screenshot(path=f'{OUT}/{SKIN}-3-novel-mid.png')
        r = p.evaluate("""(()=>{const mt=[...document.querySelectorAll('#chat .mes .mes_text')].filter(x=>!x.closest('.ts-sys'));
          const t=mt[0];const s=getComputedStyle(t);const u=document.querySelector('#chat .mes[is_user="true"]');
          return {bg:s.backgroundColor,bgi:s.backgroundImage,pad:s.paddingLeft,fs:s.fontSize,lh:s.lineHeight,w:t.getBoundingClientRect().width,
            ublock:getComputedStyle(u.querySelector('.mes_block')).borderLeftWidth,
            av:document.querySelector('#chat .mes:not([is_user="true"]) .mesAvatarWrapper img')?.getBoundingClientRect().width,
            ornament:getComputedStyle(document.querySelectorAll('#chat .mes')[1],'::before').content,
            nameCaps:getComputedStyle(document.querySelector('#chat .mes .name_text')).fontVariantCaps,
            mesPad:getComputedStyle(document.querySelector('#chat .mes')).paddingLeft}})()""")
        print(r)
        check('no bubble (transparent, no image, no padding)', r['bg'] in ('rgba(0, 0, 0, 0)', 'transparent') and r['bgi'] == 'none' and r['pad'] == '0px')
        check('16-17px text, 1.6 line height', r['fs'] in ('16.5px', '16px', '17px') and abs(float(r['lh'][:-2]) / float(r['fs'][:-2]) - 1.6) < .05, f"{r['fs']} {r['lh']}")
        check('side padding 20px', r['mesPad'] == '20px')
        check('avatar ~28px visible', r['av'] and 26 <= r['av'] <= 30, str(r['av']))
        check('user message has left accent rule', r['ublock'] == '2px')
        check('ornament drawn between turns', r['ornament'] not in ('none', 'normal'))
        check('small caps name', 'small-caps' in r['nameCaps'])
        base = 0
        for w in (390, 360):
            if w == 360: setk('msgStyle', 'bubbles'); p.set_viewport_size({'width': 360, 'height': 844}); p.wait_for_timeout(300); base = p.evaluate('document.documentElement.scrollWidth-innerWidth'); setk('msgStyle', 'novel')
            p.set_viewport_size({'width': w, 'height': 844}); p.wait_for_timeout(300)
            ov = p.evaluate("(()=>{const c=document.querySelector('#chat');const bad=[];for(const m of c.querySelectorAll('.mes')){const r=m.getBoundingClientRect();if(r.right>innerWidth+1||r.left<-1)bad.push('mes');for(const e of m.querySelectorAll('.mes_text, .mes_text *, .mes_block, .mes_buttons')){const q=e.getBoundingClientRect();if(q.width&&q.right>innerWidth+1)bad.push(e.tagName+'.'+e.className)}}return [c.scrollWidth-c.clientWidth,document.documentElement.scrollWidth-innerWidth,bad.slice(0,5)]})()")
            check(f'no horizontal overflow at {w} (page-level same as bubbles: {base})', ov[0] <= 0 and ov[1] <= base and not ov[2], str(ov))
        p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
        # speaker + speech classes still apply
        sp = p.evaluate("[document.querySelectorAll('#chat p.ts-say').length, document.querySelectorAll('#chat p.ts-narr').length, document.querySelectorAll('#chat .ts-sc').length, document.querySelectorAll('#chat .ts-ooc, #chat p.ts-ooc').length]")
        check('speaker/narration classes present', sp[0] >= 1 and sp[1] >= 1, str(sp))
        qc = p.evaluate("(()=>{const q=document.querySelector('#chat .mes_text .ts-sc[data-ts-sc] q');if(!q)return null;const t=document.createElement('i');t.style.color=getComputedStyle(document.body).getPropertyValue('--ts-speech-'+q.closest('.ts-sc').dataset.tsSc);document.body.append(t);const ok=getComputedStyle(t).color===getComputedStyle(q).color;t.remove();return ok})()")
        check('speech colour still from token', qc is True or qc is None, str(qc))
        # swipes visible on last bot message
        sw = p.evaluate("(()=>{const m=document.querySelector('#chat .mes.last_mes');const q=m.querySelector('.swipes-counter');const r=q.getBoundingClientRect();const l=m.getBoundingClientRect();return [r.width,r.height,Math.round(r.left-l.left),getComputedStyle(q).visibility,getComputedStyle(q).display]})()")
        check('swipe counter visible, inside the page', sw[0] > 10 and sw[1] > 10 and sw[2] >= 10 and sw[3] == 'visible' and sw[4] != 'none', str(sw))
        # edit mode
        p.evaluate("document.querySelector('#chat .mes.last_mes .mes_edit').click()"); p.wait_for_timeout(500)
        ed = p.evaluate("(()=>{const m=document.querySelector('#chat .mes.last_mes');const t=m.querySelector('.edit_textarea');if(!t)return null;const r=t.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),innerWidth,m.classList.contains('ts-editing'),!!m.querySelector('.mes_edit_done')&&m.querySelector('.mes_edit_done').getBoundingClientRect().width]})()")
        check('edit mode: textarea fits, done button visible', ed and 150 < ed[0] <= ed[2] and ed[3] and ed[4] > 10, str(ed))
        p.screenshot(path=f'{OUT}/{SKIN}-4-novel-edit.png')
        p.evaluate("document.querySelector('#chat .mes.last_mes .mes_edit_cancel').click()"); p.wait_for_timeout(400)
        check('edit mode closed', p.evaluate("!document.querySelector('#chat .mes .edit_textarea')"))
        # thinking block + actions menu
        p.evaluate("""(()=>{const m=document.querySelector('#chat .mes.last_mes');const d=m.querySelector('.mes_reasoning_details');if(d){d.hidden=false;d.style.display='';d.open=true}})()""")
        p.evaluate("document.querySelector('#chat .mes.last_mes .extraMesButtonsHint')?.click()"); p.wait_for_timeout(400)
        mn = p.evaluate("(()=>{const e=document.querySelector('#chat .mes.last_mes .extraMesButtons');if(!e)return null;const r=e.getBoundingClientRect();return [e.classList.contains('visible'),Math.round(r.left),Math.round(r.right),innerWidth]})()")
        check('actions menu opens inside the screen', mn and mn[0] and mn[1] >= 0 and mn[2] <= mn[3], str(mn))
        p.screenshot(path=f'{OUT}/{SKIN}-5-novel-menu.png')
        p.mouse.click(5, 300); p.wait_for_timeout(300)
        # exact restore
        setk('msgStyle', 'bubbles'); p.wait_for_timeout(200)
        check('body.ts-novel off', p.evaluate("!document.body.classList.contains('ts-novel')"))
        snap_r = p.evaluate(SNAP)
        check('off: computed styles identical to bubbles', snap_r == snap_b, '' if snap_r == snap_b else next((f'{a} != {b_}' for a, b_ in zip(snap_r, snap_b) if a != b_), 'len'))
        check('no page errors', not errs, str(errs[:2]))
        ctx.close()
    b.close()
print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
