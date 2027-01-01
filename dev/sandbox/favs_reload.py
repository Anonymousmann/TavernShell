"""Home favourites while ST reloads its character list (it empties the list for a moment). Was the random smoke failure 'no favourite shown'."""
from playwright.sync_api import sync_playwright
ok=lambda n,c,i='':print('PASS' if c else 'FAIL',n,i)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    p=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True).new_page()
    p.goto('http://127.0.0.1:8000',timeout=60000); p.wait_for_selector('body.ts-on',state='attached',timeout=60000); p.wait_for_timeout(3000); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    n=lambda:p.evaluate("document.querySelectorAll('.ts-fav').length")
    before=n(); ok('favourites shown at start',before>0,before)
    # the moment inside getCharacters(): list emptied, Home rebuilt
    p.evaluate("""()=>{const c=SillyTavern.getContext();window.__saved=c.characters.slice();c.characters.splice(0,c.characters.length);
        const ch=document.getElementById('chat');document.querySelectorAll('.ts-favs').forEach(e=>e.remove());ch.append(document.createElement('div'));}""")
    p.wait_for_timeout(300); ok('while the list is empty: no favourites',n()==0)
    p.evaluate("SillyTavern.getContext().getCharacters()"); p.wait_for_timeout(2500)
    ok('after ST reloads the list: favourites are back by themselves',n()==before,n())
    b.close()
