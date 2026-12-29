#!/usr/bin/env python3
"""Dead strip check (owner's phone, 2026-12-29): taps between 73.4% and 82.3% of the screen's width do nothing, top to bottom.
Finds every visible thing you can tap on the main screens and measures how much of it really answers OUTSIDE the strip.
FAIL = less than 30 px wide (or less than its own full width, for something smaller). Usage: python3 dead_strip.py [url]
WIDTH=360 (default 390). LOOSE=1 prints but does not fail for sliders, which need their own - / + buttons."""
import os, sys, glob
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
SKIN = 'one'; W = int(os.environ.get('WIDTH', '390')); OUT = os.environ.get('OUT', '')
CHROME = os.environ.get('CHROME') or (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') + ['/usr/bin/google-chrome'])[0]
JS = r'''() => {
  const L = innerWidth * .734, R = innerWidth * .823, out = [];
  const sel = 'button,a[href],input:not([type=hidden]),select,textarea,label.checkbox_label,[role=button],[role=switch],.menu_button,.mes_button,.swipe_left,.swipe_right,.interactable,.ch_fav_icon,.recentChat,.character_select';
  const seen = new Set();
  for (const e of document.querySelectorAll(sel)) {
    const b = e.getBoundingClientRect();
    if (b.width < 6 || b.height < 6 || b.bottom < 4 || b.top > innerHeight - 4 || b.right < 2 || b.left > innerWidth - 2) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || +cs.opacity === 0) continue;
    const y = Math.max(2, Math.min(innerHeight - 2, b.top + b.height / 2));
    let run = 0, best = 0, all = 0;
    for (let x = Math.max(1, b.left - 24); x <= Math.min(innerWidth - 1, b.right + 24); x += 2) {
      const h = document.elementFromPoint(x, y), hit = h && (h === e || e.contains(h));
      if (hit) all += 2;
      if (hit && (x < L || x > R)) { run += 2; best = Math.max(best, run); } else run = 0;
    }
    if (!all) continue;  // covered by something else
    const need = Math.min(30, all);
    const name = (e.id ? '#' + e.id : '.' + [...e.classList].slice(0, 3).join('.')) + ' "' + (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().slice(0, 24) + '"';
    const key = name + Math.round(b.left); if (seen.has(key)) continue; seen.add(key);
    out.push({ name, from: Math.round(b.left / innerWidth * 100), to: Math.round(b.right / innerWidth * 100), ok: best >= need || (e.type === 'range' && !!e.closest('.ts-steps')), best, range: e.type === 'range' });
  }
  return out;
}'''
bad = total = 0
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    p = b.new_context(viewport={'width': W, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    p.set_default_timeout(10000)
    p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(2500); p.keyboard.press('Escape')
    def look(name):
        global bad, total
        if OUT: p.screenshot(path=f'{OUT}/strip-{SKIN}-{name}.png')
        r = p.evaluate(JS); f = [x for x in r if not x['ok'] and not (x['range'] and os.environ.get('LOOSE'))]
        total += len(r); bad += len(f)
        print(f"{'PASS' if not f else 'FAIL'} {name}: {len(r)} tappable, {len(f)} depend on the dead strip")
        for x in f: print(f"      {x['name']}  {x['from']}%-{x['to']}%, {x['best']}px usable")
    ev = lambda n: p.evaluate("n => document.dispatchEvent(new CustomEvent(n))", n)
    PAGES = os.environ.get('PAGES')  # PAGES=all or a comma list of hub targets: only the settings pages, two screens each
    if PAGES:
        for t in (['ai-config-button', 'sys-settings-button', 'advanced-formatting-button', 'WI-SP-button', 'user-settings-button', 'backgrounds-button', 'extensions-settings-button', 'persona-management-button'] if PAGES == 'all' else PAGES.split(',')):
            ev('ts:open-hub'); p.wait_for_timeout(350); p.evaluate("t => document.querySelector(`#ts-hub .ts-hub-row[data-target='${t}']`).click()", t); p.wait_for_timeout(900); look(t)
            p.evaluate("(()=>{for(const e of document.querySelectorAll('.drawer-content.openDrawer, .drawer-content.openDrawer *'))if(e.scrollHeight>e.clientHeight+40&&/auto|scroll/.test(getComputedStyle(e).overflowY)){e.scrollTop=700;return}})()"); p.wait_for_timeout(250); look(t + ' (lower)')
        b.close(); print(f'{total - bad}/{total} usable outside the strip'); sys.exit(1 if bad else 0)
    look('home'); p.evaluate("document.querySelector('#chat').scrollTo(0, 560)"); p.wait_for_timeout(400); look('home-scrolled')
    p.evaluate("document.querySelector('#ts-dock [data-go=chars], #ts-tb-menu').click()"); p.wait_for_timeout(1200); look('characters')
    p.evaluate("(document.querySelector('#ts-dock [data-go=home]') || document.querySelector('#ts-tb-menu')).click()"); p.wait_for_timeout(700)
    ev('ts:open-hub'); p.wait_for_timeout(700); look('settings'); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    ev('ts:open-themes'); p.wait_for_timeout(800); look('appearance'); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    p.evaluate("document.querySelector('.recentChat').click()"); p.wait_for_timeout(3000); look('chat')
    p.evaluate("document.querySelector('#chat').scrollTo(0, 520)"); p.wait_for_timeout(400); look('chat-middle')
    p.evaluate("(document.querySelector('#ts-spark') || document.querySelector('#ts-plus')).click()"); p.wait_for_timeout(500); look('chat-menu'); p.keyboard.press('Escape'); p.wait_for_timeout(300)
    p.evaluate("document.querySelector('.ts-tb-who').click()"); p.wait_for_timeout(1300); look('character-page')
    b.close()
print(f'{total - bad}/{total} usable outside the strip'); sys.exit(1 if bad else 0)
