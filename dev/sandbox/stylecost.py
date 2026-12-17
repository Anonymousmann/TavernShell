#!/usr/bin/env python3
"""Style-recalc cost in the real ST sandbox (CPU slowed 4×): open a character + back, twice.
Prints milliseconds the browser spent recalculating styles. Lower is better. Plain ST (?classic) was ~96 ms on 2026-11-29;
TavernShell v0.2.0 was ~790 ms. Usage: python3 stylecost.py [original|studio|halo|classic]  (needs the sandbox running)."""
import os, sys
from playwright.sync_api import sync_playwright
mode = sys.argv[1] if len(sys.argv) > 1 else 'original'
URL = os.environ.get('TS_URL', 'http://127.0.0.1:8000') + ('/?classic' if mode == 'classic' else '')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    p.goto(URL); p.wait_for_timeout(9000); p.keyboard.press('Escape')
    if mode != 'classic':
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(700)
        p.tap(f'.ts-lk-card[data-skin="{mode}"]'); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
    if os.environ.get('TS_NOVEL'):  # TS_NOVEL=1: measure with the Novel message style
        p.evaluate("(()=>{SillyTavern.getContext().extensionSettings.TavernShell.msgStyle='novel';document.dispatchEvent(new CustomEvent('ts:settings-changed',{detail:{key:'msgStyle'}}))})()")
    cdp = ctx.new_cdp_session(p); cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    m = lambda: {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    click = lambda sel: p.evaluate(f"document.querySelector('{sel}').click()")
    if mode == 'classic': click('#rightNavDrawerIcon')
    elif mode == 'halo': p.tap('#ts-dock [data-go="chars"]')  # Halo: the dock opens Characters on home
    else: p.tap('#ts-tb-menu')
    p.wait_for_timeout(1500)
    style = n = 0
    for _ in range(2):
        a = m()
        click('#rm_print_characters_block .character_select'); p.wait_for_timeout(2000)
        if mode == 'classic': click('#rm_button_characters')
        else: p.tap('#ts-tb-menu')
        p.wait_for_timeout(1500); z = m()
        style += z['RecalcStyleDuration'] - a['RecalcStyleDuration']; n += z['RecalcStyleCount'] - a['RecalcStyleCount']
    print(f'{mode}: style recalc {style * 500:.0f} ms per open+back ({n / 2:.0f} recalcs)')
    if mode in ('studio', 'halo'):  # leave the sandbox in Original for the next test
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1}); p.tap('#ts-tb-menu'); p.wait_for_timeout(800)
        p.evaluate("document.dispatchEvent(new CustomEvent('ts:open-themes'))"); p.wait_for_timeout(500)
        p.tap('.ts-lk-card[data-skin="original"]'); p.wait_for_timeout(2500)
    b.close()
