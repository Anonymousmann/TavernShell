import os, sys
# Speech colours test (ui/speakers.js, setting speechColors). Usage: python3 speech_colors.py [url] ; SKIN=studio|halo
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8002'; OUT = '/tmp/ts-speech'; os.makedirs(OUT, exist_ok=True)
SKIN = os.environ.get('SKIN', 'original')
res = []
def check(n, ok, info=''): res.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (f'  ({info})' if info else ''))
ADD = """(([name,mes,isUser])=>{const c=SillyTavern.getContext();const m={name,is_user:isUser,is_system:false,send_date:Date.now(),mes};c.chat.push(m);c.addOneMessage(m);
 c.eventSource.emit(isUser?c.eventTypes.USER_MESSAGE_RENDERED:c.eventTypes.CHARACTER_MESSAGE_RENDERED,c.chat.length-1);})"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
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
    add(main, f'*The room goes quiet.*\n\nRachel Yu: "Help me!" she cries.\n\nTeacher Chen: "Stay calm," he says. "We will manage."\n\nWayne Yang: "I don\'t like it."\n\n{main}: "Welcome."\n\nHe said "plain quote" to nobody.')
    add(me, 'I nod. "I will go first."', True)
    add(main, 'Rachel Yu: "Again, please."\n\nA lone "quote" here.')
    p.wait_for_timeout(1000)
    sc = """(()=>{const o={};document.querySelectorAll('#chat .mes_text p').forEach(p=>{const q=p.querySelector('q');if(!q)return;
      const n=p.querySelector('.ts-spk-name')?.textContent||('['+p.closest('.mes').getAttribute('ch_name')+']');(o[n]=o[n]||new Set()).add(p.dataset.tsSc+'|'+getComputedStyle(q).color);});
      return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,[...v]]))})()"""
    r = p.evaluate(sc); print(r)
    cols = {k: {x.split('|')[1] for x in v} for k, v in r.items()}
    check('quotes found for several speakers', len(r) >= 5, str(list(r)))
    check('each speaker has a single colour (same name -> same colour across messages)', all(len(v) == 1 for v in cols.values()), str(cols))
    ids = {k: v[0].split('|')[0] for k, v in r.items()}
    check('Rachel / Chen / Wayne have different colours', len({cols[n].copy().pop() for n in ('Rachel Yu', 'Teacher Chen', 'Wayne Yang')}) == 3)
    check('Rachel: two messages, same colour', ids.get('Rachel Yu') in '345678' and len(cols['Rachel Yu']) == 1)
    check('main character is speech-1 (labelled and plain paragraphs)', ids.get(main) == '1' and ids.get('[' + main + ']') == '1', str(ids))
    check('user quotes are speech-2', ids.get('[' + me + ']') == '2', str(ids))
    check('colour comes from the token', p.evaluate("(()=>{const q=document.querySelector('#chat .mes_text .ts-sc[data-ts-sc=\"1\"] q');const t=document.createElement('i');t.style.color=getComputedStyle(document.body).getPropertyValue('--ts-speech-1');document.body.append(t);const ok=getComputedStyle(t).color===getComputedStyle(q).color;t.remove();return ok})()"))
    check('narration (no quote) not coloured by this feature', p.evaluate("(()=>{const n=document.querySelector('#chat p.ts-narr');return !n || !n.querySelector('q')})()"))
    p.evaluate("document.querySelector('#chat').lastElementChild.scrollIntoView()"); p.wait_for_timeout(300)
    p.screenshot(path=f'{OUT}/{SKIN}-1-on.png')
    p.evaluate("document.querySelector('#chat .mes').scrollIntoView()"); p.wait_for_timeout(300); p.screenshot(path=f'{OUT}/{SKIN}-2-top.png')
    # off: exact restore (with speakerSplit off too, the whole HTML equals ST's own)
    setk = lambda k, v: p.evaluate("([k,v])=>{const s=SillyTavern.getContext().extensionSettings.TavernShell;s[k]=v;document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:k}}))}", [k, v])
    SER = "[...document.querySelectorAll('#chat .mes_text')].map(x=>{const c=x.cloneNode(true);c.querySelectorAll('*').forEach(e=>{const a=[...e.attributes].map(t=>t.name+'='+t.value).sort();[...e.attributes].forEach(t=>e.removeAttribute(t.name));a.forEach(t=>e.setAttribute('x-'+t.split('=')[0],t.slice(t.indexOf('=')+1)))});return c.innerHTML}).join('|')"
    html_on = p.evaluate(SER)
    setk('speechColors', False); p.wait_for_timeout(300)
    check('off: no ts-sc / data-ts-sc left', p.evaluate("!document.querySelector('#chat .ts-sc, #chat [data-ts-sc]')"))
    check('off: quotes back to the plain quote colour', p.evaluate("(()=>{const q=document.querySelector('#chat .mes_text q');return getComputedStyle(q).color!==getComputedStyle(document.body).getPropertyValue('--ts-speech-1')&&getComputedStyle(q).color!=='rgb(255, 184, 107)'})()"))
    setk('speakerSplit', False); p.wait_for_timeout(300)
    raw = p.evaluate("[...document.querySelectorAll('#chat .mes_text')].map(x=>x.innerHTML).join('|')")
    raw_nr = raw.replace('class="ts-rpg-raw"', '')  # rpg-hud's own mark on ```rpg blocks (RPG cards in the sandbox), not this feature's
    check('off + speakers off: HTML has no TavernShell marks', 'ts-' not in raw_nr and 'data-ts' not in raw_nr)
    setk('speechColors', True); setk('speechColors', False); p.wait_for_timeout(200)
    raw2 = p.evaluate("[...document.querySelectorAll('#chat .mes_text')].map(x=>x.innerHTML).join('|')")
    check('off -> on -> off: HTML byte-identical', raw2 == raw)
    setk('speakerSplit', True); setk('speechColors', True); p.wait_for_timeout(300)
    html_back = p.evaluate(SER)
    check('on again: identical to the first state', html_back == html_on)
    # streaming: rewrite the last message the way ST does, token by token
    add(main, 'x')
    p.evaluate("""(async()=>{const c=SillyTavern.getContext();const el=document.querySelector('#chat').lastElementChild.querySelector('.mes_text');
      const full='Wayne Yang: "I told you so," he sighs.\\n\\nRachel Yu: "Quiet!"';
      for(let i=10;i<=full.length+5;i+=6){i=Math.min(i,full.length);const parts=full.slice(0,i).split('\\n\\n').map(t=>'<p>'+t.replace(/"([^"]*)"/g,'<q>"$1"</q>')+'</p>');el.innerHTML=parts.join('');
        await c.eventSource.emit(c.eventTypes.STREAM_TOKEN_RECEIVED, full.slice(0,i)); await new Promise(r=>setTimeout(r,60));if(i>=full.length)break;}})()""")
    p.wait_for_timeout(700)
    st = p.evaluate("[...document.querySelector('#chat').lastElementChild.querySelectorAll('.mes_text > p')].map(x=>x.dataset.tsSc+':'+(x.querySelector('q')?getComputedStyle(x.querySelector('q')).color:'-'))")
    check('streaming: both speakers coloured in the last message, differently', len(st) == 2 and 'undefined' not in st[0] + st[1] and st[0].split(':')[1] != st[1].split(':')[1], str(st))
    check('no page errors', not errs, str(errs[:3]))
    b.close()
print(f'{sum(res)}/{len(res)}'); sys.exit(0 if all(res) else 1)
