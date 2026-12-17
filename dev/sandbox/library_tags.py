#!/usr/bin/env python3
"""Library tags and folders (ui/library-tags.js) in the real ST sandbox, as a phone. SKIN=studio|halo runs it in that skin.
Usage: python3 library_tags.py [http://127.0.0.1:8000] ; screenshots in /tmp/ts-sandbox/ (lib-*.png). Needs the 10 sandbox cards."""
import os, sys, json
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
OUT = '/tmp/ts-sandbox'; os.makedirs(OUT, exist_ok=True)
SKIN = os.environ.get('SKIN', '')
results = []
def check(name, ok, info=''):
    ok = bool(ok); results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name + (f'  ({info})' if info else ''))

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'TavernShell' in m.text else None)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.keyboard.press('Escape')
    sk = SKIN or 'original'
    p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
    p.tap(f'.ts-lk-card[data-skin="{sk}"]'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    # Start clean: no tags on characters, folders off (earlier runs / other tests).
    p.evaluate("""async()=>{const c=SillyTavern.getContext();for(const k of Object.keys(c.tagMap))delete c.tagMap[k];
      c.tags.splice(0,c.tags.length);document.getElementById('bogus_folders').checked=false;$('#bogus_folders').trigger('input');
      (await import('/scripts/tags.js')).printTagFilters();(await import('/script.js')).printCharacters(false);}""")
    open_chars = lambda: p.tap('#ts-dock [data-go="chars"]' if SKIN == 'halo' else '#ts-tb-menu')
    open_chars(); p.wait_for_timeout(1200)
    cards = lambda: p.locator('#rm_print_characters_block .character_select')
    n0 = cards().count()
    check('Library bar is on the Characters list', p.locator('#ts-lib').count() == 1)
    check('empty library shows the hint, no chips', p.evaluate("!document.querySelector('#ts-lib .ts-lib-chip') && !document.querySelector('#ts-lib .ts-lib-hint').hidden"))
    p.screenshot(path=f'{OUT}/lib-{sk}-1-empty.png')

    # 1) Tag button on the card corner opens the sheet and does NOT open the character.
    box = cards().nth(0).bounding_box()
    p.touchscreen.tap(box['x'] + 20, box['y'] + 20); p.wait_for_timeout(700)
    check('tapping the card corner opens the tag sheet', p.evaluate("!document.querySelector('#ts-lib-sheet').hidden"))
    check('...and the character page did not open', p.evaluate("document.getElementById('rm_characters_block').offsetParent !== null"))
    name0 = p.locator('#ts-lib-sheet .ts-lib-title').inner_text()
    check('sheet title is the character name', len(name0) > 0, name0)

    # 2) Make a folder from the sheet, put the character in it.
    p.fill('#ts-lib-sheet .ts-lib-input', 'Fantasy'); p.wait_for_timeout(300)
    p.tap('#ts-lib-sheet .ts-lib-btn.is-alt'); p.wait_for_timeout(900)
    on = p.evaluate("[...document.querySelectorAll('#ts-lib-sheet .ts-lib-chip.is-on')].map(e=>e.textContent)")
    check('new folder is created and put on the character', any('Fantasy' in t for t in on), str(on))
    # a plain tag on the same character
    p.fill('#ts-lib-sheet .ts-lib-input', 'Romance'); p.wait_for_timeout(200)
    p.tap('#ts-lib-sheet .ts-lib-btn:not(.is-alt)'); p.wait_for_timeout(700)
    p.screenshot(path=f'{OUT}/lib-{sk}-2-sheet.png')
    p.locator('#ts-lib-sheet .ts-lib-chip', has_text='Romance').first.tap(); p.wait_for_timeout(600)  # take it off again: tags toggle
    gone = p.evaluate("(()=>{const c=SillyTavern.getContext();const r=c.tags.find(t=>t.name==='Romance');return !Object.values(c.tagMap).some(a=>a.includes(r.id))})()")
    check('tapping an assigned tag chip removes it from the character', gone)
    p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(500)
    check('sheet closes', p.evaluate("document.querySelector('#ts-lib-sheet').hidden"))
    saved = p.evaluate("(()=>{const c=SillyTavern.getContext();const m=Object.values(c.tagMap).filter(a=>a.length);return m.length+':'+c.tags.map(t=>t.name+'/'+t.folder_type).join(',')})()")
    check('ST has the tags (its own tag map)', 'Fantasy/CLOSED' in saved and 'Romance/NONE' in saved, saved)

    # 3) Put two more characters into Fantasy by tapping their corners.
    for i in (1, 2):

        cards().nth(i).scroll_into_view_if_needed(); p.wait_for_timeout(300)
        box = cards().nth(i).bounding_box()
        p.touchscreen.tap(box['x'] + 20, box['y'] + 20); p.wait_for_timeout(600)
        p.locator('#ts-lib-sheet .ts-lib-chip', has_text='Fantasy').first.tap(); p.wait_for_timeout(500)
        p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(450)
    cards().nth(3).scroll_into_view_if_needed(); p.wait_for_timeout(300)
    box = cards().nth(3).bounding_box()
    p.touchscreen.tap(box['x'] + 20, box['y'] + 20); p.wait_for_timeout(600)
    p.locator('#ts-lib-sheet .ts-lib-chip', has_text='Romance').first.tap(); p.wait_for_timeout(500)
    p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(1000)
    chips = p.evaluate("[...document.querySelectorAll('#ts-lib .ts-lib-chip')].map(e=>e.textContent)")
    check('bar shows All + Fantasy (folder, 3) + Romance (1)', any('Fantasy' in c and '3' in c for c in chips) and any('Romance' in c for c in chips) and chips[0] == 'All', str(chips))
    p.screenshot(path=f'{OUT}/lib-{sk}-3-bar.png')

    # 4) Filter by chip, then clear with All.
    p.locator('#ts-lib .ts-lib-chip', has_text='Romance').tap(); p.wait_for_timeout(1200)
    n1 = cards().count()
    check('Romance chip filters the list to its characters', n1 == 1, f'{n0} -> {n1}')
    check('the chip shows as on', p.evaluate("!!document.querySelector('#ts-lib .ts-lib-chip.is-on:not(:first-child)')"))
    p.screenshot(path=f'{OUT}/lib-{sk}-4-filtered.png')
    p.locator('#ts-lib .ts-lib-chip', has_text='Romance').tap(); p.wait_for_timeout(1000)
    check('tapping the chip again clears the filter (Fantasy folder is closed: its 3 stay inside it)', cards().count() == n0 - 3, str(cards().count()))
    p.locator('#ts-lib .ts-lib-chip', has_text='Romance').tap(); p.wait_for_timeout(800)
    p.locator('#ts-lib .ts-lib-chip', has_text='All').tap(); p.wait_for_timeout(1000)
    check('All clears the filter', cards().count() == n0 - 3 and p.evaluate("document.querySelector('#ts-lib .ts-lib-chip').classList.contains('is-on')"))

    # 5) Folders: turn the switch on in the manage sheet; the folder is a slim tile and hides its characters from the list.
    p.tap('#ts-lib .ts-lib-manage'); p.wait_for_timeout(800)
    check('manage sheet opens', p.evaluate("!document.querySelector('#ts-lib-sheet').hidden && document.querySelector('#ts-lib-sheet .ts-lib-title').textContent==='Tags & folders'"))
    p.screenshot(path=f'{OUT}/lib-{sk}-5-manage.png')
    on_main = p.evaluate("document.querySelector('.ts-lib-sw-main').classList.contains('is-on')")
    if not on_main:
        p.tap('.ts-lib-sw-main'); p.wait_for_timeout(900)
    check('folders switch is on (ST "Tags as folders")', p.evaluate("document.getElementById('bogus_folders').checked"))
    p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(700)
    tiles = p.evaluate("[...document.querySelectorAll('#rm_print_characters_block .bogus_folder_select')].map(e=>Math.round(e.getBoundingClientRect().height)+':'+e.querySelector('.ch_name')?.textContent)")
    check('Fantasy is a folder tile in the list', any('Fantasy' in t for t in tiles), str(tiles))
    h = int(tiles[0].split(':')[0]) if tiles else 999
    check('folder tile is slim (under 90px)', h < 90, f'{h}px')
    check('its 3 characters left the main list (closed folder)', cards().count() == n0 - 3, f'{cards().count()} of {n0}')
    p.screenshot(path=f'{OUT}/lib-{sk}-6-folder-tile.png')
    # open the folder by tapping the tile; the 3 characters show, Go back works
    p.tap('#rm_print_characters_block .bogus_folder_select'); p.wait_for_timeout(1200)
    check('tapping the folder shows its characters', cards().count() == 3, str(cards().count()))
    p.screenshot(path=f'{OUT}/lib-{sk}-7-in-folder.png')
    p.tap('#rm_print_characters_block .bogus_folder_select_back'); p.wait_for_timeout(1000)
    check('Go back returns to the main list', cards().count() == n0 - 3)

    # 6) Quick tidy needs a plain tag with 3+ characters: Romance has 1, so no tidy offer yet; make folder 'open' via switch.
    p.tap('#ts-lib .ts-lib-manage'); p.wait_for_timeout(700)
    check('no quick-tidy offer when no plain tag has 3+ characters', p.locator('#ts-lib-sheet .ts-lib-btn', has_text='from my biggest tags').count() == 0)
    row = p.locator('#ts-lib-sheet .ts-lib-row2', has_text='Fantasy')
    row.locator('.ts-lib-sw', has_text='Only in folder').tap(); p.wait_for_timeout(1000)
    p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(700)
    check('"Only in folder" off = characters stay in the main list too (open folder)', cards().count() == n0, str(cards().count()))
    # Folder off again = plain tag, tile gone.
    p.tap('#ts-lib .ts-lib-manage'); p.wait_for_timeout(700)
    p.locator('#ts-lib-sheet .ts-lib-row2', has_text='Fantasy').locator('.ts-lib-sw', has_text='Folder').first.tap(); p.wait_for_timeout(1000)
    p.tap('#ts-lib-sheet .ts-lib-close'); p.wait_for_timeout(700)
    check('folder off = no tile, all characters in the list', p.locator('#rm_print_characters_block .bogus_folder_select').count() == 0 and cards().count() == n0)

    # 7) Normal card tap (middle of the picture) still opens the character; star still works.
    cards().nth(5).scroll_into_view_if_needed(); p.wait_for_timeout(300)
    box = cards().nth(5).bounding_box()
    p.touchscreen.tap(box['x'] + box['width'] / 2, box['y'] + 150); p.wait_for_timeout(2000)
    check('tapping the middle of a card still opens the character', p.evaluate("document.getElementById('rm_characters_block').offsetParent === null"))

    errors = [e for e in errors if 'Internal S' not in e]  # ST's own 500 from the sandbox server (also there before TavernShell code)
    check('no TavernShell errors', not errors, '; '.join(errors)[:300])
    b.close()
bad = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(bad)}/{len(results)} passed" + (f"  FAILED: {bad}" if bad else ''))
sys.exit(1 if bad else 0)
