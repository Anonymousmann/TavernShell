#!/usr/bin/env python3
"""TavernShell UI check suite. One command:  python3 dev/ui-check/check.py

Builds test pages from the real SillyTavern markup, opens each at 390x844 and 360x800 in three theme presets,
folded and unfolded, and FAILS (exit code 1) on overflow, size-budget, crowding, stub, clipped-text and alignment
problems, plus static rule checks on ui/*.css and ui/*.js. See README.md for what each check means.
"""
import argparse, collections, fnmatch, json, os, shutil, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import HERE, REPO, find_st_public, load_presets, load_tokens
import build_pages, static_checks

LIVE_CHECKS = [('overflow', '1 overflow'), ('size', '2 size budget'), ('crowd', '3 crowding'),
               ('stub', '4 stubs'), ('clip', '5 clipped text'), ('align', '6 alignment')]
WIDTHS = {390: 844, 360: 800}


def pick_presets(presets, which):
    if which == 'all':
        return presets
    names = [n.strip() for n in which.split(',') if n.strip()]
    by = {p['name']: p for p in presets}
    chosen = [by[n] for n in names if n in by]
    if chosen:
        return chosen
    out = [by.get('Midnight', presets[0])]
    light = next((p for p in presets if p['mode'] == 'light' and p not in out), None)
    return out + ([light] if light else [])


def allow_match(allow, f, page):
    for e in allow.get('live', []):
        if e['check'] != f['check'] or e.get('page', '*') not in ('*', page):
            continue
        sels = [f['sel']] + ([f['sel2']] if f.get('sel2') else [])
        if any(e['selector'] in s or fnmatch.fnmatch(s, e['selector']) for s in sels):
            e['_hits'] = e.get('_hits', 0) + 1
            return e
    return None


def shots(pw_page, name, out_dir, preset, tag, width=390):
    """Full-page screenshots, each at most 7900px tall (split into -1, -2... when longer)."""
    pw_page.set_viewport_size({'width': width, 'height': 844})
    pw_page.evaluate('(a)=>window.__tsSetTheme(a[0],a[1])', [preset['tokens'], preset['mode']])
    pw_page.wait_for_timeout(120)
    h = pw_page.evaluate("""()=>{const c=document.querySelector('.drawer-content.openDrawer');
        let m=c.scrollHeight; c.querySelectorAll('*').forEach(e=>{m=Math.max(m,e.scrollHeight)}); return m+40}""")
    H = int(min(h, 15000))
    pw_page.set_viewport_size({'width': width, 'height': H})
    pw_page.wait_for_timeout(200)
    files, y, n = [], 0, 1
    while y < H:
        ch = min(7900, H - y)
        fn = os.path.join(out_dir, f'{name}-{tag}-{preset["name"].replace(" ", "_")}' + (f'-{n}' if H > 7900 else '') + '.png')
        pw_page.screenshot(path=fn, clip={'x': 0, 'y': y, 'width': width, 'height': ch})
        files.append(fn); y += ch; n += 1
    pw_page.set_viewport_size({'width': width, 'height': 844})
    return files


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--st', help='path to the SillyTavern clone (or its public/ folder)')
    ap.add_argument('--out', default=os.path.join(HERE, 'out'), help='where pages and screenshots go (default dev/ui-check/out/)')
    ap.add_argument('--pages', default='all', help='comma list, e.g. user,extensions (default all)')
    ap.add_argument('--presets', default='default', help='"default" = Midnight + one light preset; "all"; or comma list of preset names')
    ap.add_argument('--widths', default='390', help='comma list; default 390. Use --widths 390,360 to add the narrow phone')
    ap.add_argument('--no-shots', action='store_true', help='skip screenshots')
    ap.add_argument('--all', action='store_true', help='print every finding (default: first 12 per page and check)')
    ap.add_argument('--chrome', default=None, help='chrome executable (default /usr/bin/google-chrome if present, else Playwright chromium)')
    a = ap.parse_args()

    st = find_st_public(a.st)
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    allow = json.load(open(os.path.join(HERE, 'allow.json')))
    presets = pick_presets(load_presets(), a.presets)
    pages = build_pages.build(st, out, load_tokens())
    if a.pages != 'all':
        pages = {k: v for k, v in pages.items() if k in a.pages.split(',')}
    audit = open(os.path.join(HERE, 'audit.js'), encoding='utf8').read()
    stub_ok = set(allow.get('stub_classes', []))

    from playwright.sync_api import sync_playwright
    findings = collections.OrderedDict()   # (page, check, sel, sel2, key) -> {msg, conds:set}
    allowed_n = collections.Counter()
    errors = []
    t0 = time.time()
    with sync_playwright() as p:
        exe = a.chrome or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
        br = p.chromium.launch(executable_path=exe, args=['--no-sandbox', '--allow-file-access-from-files'])
        for name, path in pages.items():
            ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e, n=name: errors.append(f'{n}: page error: {e}'))
            pg.goto('file://' + path)
            pg.wait_for_function('window.__tsReady === true', timeout=15000)
            pg.add_style_tag(content='*{transition:none!important;animation:none!important}')
            for m in pg.evaluate('window.__tsModuleErrors || []'):
                errors.append(f'{name}: module failed: {m}')
            for width in [int(w) for w in a.widths.split(',')]:
                height = WIDTHS.get(width, 800)
                pg.set_viewport_size({'width': width, 'height': height})
                for pr in presets:
                    pg.evaluate('(a)=>window.__tsSetTheme(a[0],a[1])', [pr['tokens'], pr['mode']])
                    for state in ('open', 'closed'):
                        op = state == 'open'
                        pg.evaluate('(o)=>window.__tsSetDrawers(o)', op)
                        pg.evaluate('(o)=>document.querySelectorAll(".ts-pm-btn[aria-expanded=%s]").forEach(b=>b.click())' % ('false' if op else 'true'), op)
                        pg.wait_for_timeout(230 if not op else 120)
                        res = pg.evaluate(audit + '(%d)' % width)
                        cond = f'{width}px/{pr["name"]}/{state}'
                        for f in res:
                            if f['check'] == 'stub' and any(c in stub_ok for c in f['sel'].replace('.', ' .').split() if c.startswith('.') and c[1:] in stub_ok):
                                continue
                            hit = allow_match(allow, f, name)
                            if hit:
                                allowed_n[(name, f['check'])] += 1
                                continue
                            k = (name, f['check'], f['sel'], f.get('sel2'), f['key'])
                            e = findings.setdefault(k, {'msg': f['msg'], 'conds': set()})
                            e['conds'].add(cond)
            if not a.no_shots:
                sd = os.path.join(out, 'screens')
                os.makedirs(sd, exist_ok=True)
                mid = presets[0]
                pg.evaluate('()=>window.__tsSetDrawers(true)')
                shots(pg, name, sd, mid, 'open')
                pg.evaluate('()=>window.__tsSetDrawers(false)')
                pg.evaluate('()=>document.querySelectorAll(".ts-pm-btn[aria-expanded=true]").forEach(b=>b.click())')
                shots(pg, name, sd, mid, 'closed')
                for pr in presets[1:]:
                    pg.evaluate('()=>window.__tsSetDrawers(true)')
                    shots(pg, name, sd, pr, 'open')
            ctx.close()
        br.close()

    # ---- static (check 7)
    st_ids = set(__import__('re').findall(r'\bid="([\w-]+)"', open(os.path.join(st, 'index.html'), encoding='utf8').read()))
    static = static_checks.run(allow, st_ids)

    # ---- report
    cnt = collections.Counter((k[0], k[1]) for k in findings)
    print(f'\nTavernShell UI check  (ST: {st})')
    print(f'presets: {", ".join(p["name"] for p in presets)}   widths: {a.widths}   states: open, closed   [{time.time()-t0:.0f}s]\n')
    hdr = f'{"page":12s}' + ''.join(f'{lbl:>16s}' for _, lbl in LIVE_CHECKS)
    print(hdr)
    for name in pages:
        row = f'{name:12s}'
        for c, _ in LIVE_CHECKS:
            n = cnt[(name, c)]
            row += f'{("PASS" if not n else "FAIL " + str(n)):>16s}'
        print(row)
    live_fail = sum(cnt.values())
    print()
    for name in pages:
        for c, lbl in LIVE_CHECKS:
            items = [(k, v) for k, v in findings.items() if k[0] == name and k[1] == c]
            if not items:
                continue
            print(f'--- FAIL  {name}  {lbl}  ({len(items)})')
            for k, v in items if a.all else items[:12]:
                conds = sorted(v['conds'])
                cs = ', '.join(conds[:3]) + (f' (+{len(conds)-3} more)' if len(conds) > 3 else '')
                print(f'  {k[2]}' + (f'\n     <> {k[3]}' if k[3] else ''))
                print(f'     {v["msg"]}   [{cs}]')
            if not a.all and len(items) > 12:
                print(f'  ... {len(items)-12} more (use --all)')
    print('\n7 rule hygiene (static)')
    by = collections.defaultdict(list)
    for lvl, rule, where, msg in static:
        by[rule].append((lvl, where, msg))
    static_fail = 0
    for rule in sorted(set(r for _, r, _, _ in static) | {'7a-selector', '7b-keyframes', '7c-hex', '7d-motion', '7e-st-ids', '7f-version'}):
        its = by.get(rule, [])
        nf = sum(1 for l, _, _ in its if l == 'FAIL'); nw = sum(1 for l, _, _ in its if l == 'WARN'); na = sum(1 for l, _, _ in its if l == 'ALLOWED')
        static_fail += nf
        st_ = 'FAIL' if nf else ('WARN' if nw else 'PASS')
        print(f'  {rule:14s} {st_}   fail {nf}  warn {nw}  allowed {na}')
        shown = 0
        for lvl, where, msg in its:
            if lvl in ('FAIL', 'WARN') or lvl == 'INFO':
                if shown < (999 if a.all else 15):
                    print(f'     {lvl:5s} {where}  {msg}')
                shown += 1
    for e in errors:
        print('ERROR', e)
    na = sum(allowed_n.values()) + sum(1 for l, *_ in static if l == 'ALLOWED')
    unused = [e for e in allow.get('live', []) if not e.get('_hits')]
    for e in unused:
        print(f'note: allow-list entry unused: {e["check"]} {e["selector"]}')
    fails = live_fail + static_fail + len(errors)
    print(f'\nRESULT: {"FAIL" if fails else "PASS"}   live findings {live_fail}, static fails {static_fail}, errors {len(errors)}, allow-listed {na}')
    if not a.no_shots:
        print(f'screenshots: {os.path.join(out, "screens")}')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
