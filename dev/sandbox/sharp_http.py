"""Sharp pictures over plain http (no Cache Storage, like the laptop reading the phone). Fails if favourites or cards stay 96x144."""
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c=b.new_context(viewport={'width':1366,'height':768},device_scale_factor=1.25)
    c.add_init_script("Object.defineProperty(window,'caches',{value:undefined,configurable:true})")
    p=c.new_page(); errs=[]; p.on('pageerror',lambda e:errs.append(str(e)))
    p.goto('http://127.0.0.1:8000',timeout=60000); p.wait_for_selector('body.ts-on',state='attached',timeout=60000); p.wait_for_timeout(5000); p.keyboard.press('Escape')
    print('caches',p.evaluate("typeof caches"))
    nat=lambda sel:p.evaluate("s=>[...document.querySelectorAll(s)].map(i=>i.naturalWidth+'x'+i.naturalHeight+' '+i.src.slice(0,9))",sel)
    print('favs',nat('.ts-fav-pic img'))
    p.click('#ts-dock [data-go="chars"]'); p.wait_for_timeout(3000)
    print('cards',nat('#rm_print_characters_block .character_select .avatar img')[:4])
    print('idb keys',p.evaluate("new Promise(r=>{const q=indexedDB.open('ts-sharp');q.onsuccess=()=>{const g=q.result.transaction('c').objectStore('c').getAllKeys();g.onsuccess=()=>r(g.result.length)}})"))
    p.screenshot(path='/tmp/http-chars.png')
    p.reload(); p.wait_for_selector('body.ts-on',state='attached'); p.wait_for_timeout(2500)
    print('after reload favs',nat('.ts-fav-pic img')); print('errors',errs)
    b.close()
