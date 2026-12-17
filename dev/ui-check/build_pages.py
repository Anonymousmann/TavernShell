#!/usr/bin/env python3
"""Build test pages from the REAL SillyTavern index.html markup.

  python3 dev/ui-check/build_pages.py [--st PATH_TO_SillyTavern(/public)] [--out DIR]

One HTML file per settings panel is written to <out>/pages/<name>.html. Each page links ST's own CSS in
ST's order, then TavernShell's ui/*.css in the order the extension loads them, and sets the --ts-* tokens
read from core/tokens.js. It also runs the repo's real ui modules that are safe with a stub api
(sliders.js, preset-more.js with the adapter's presetGroups).
"""
import argparse, html, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import PANELS, REPO, find_st_public, load_tokens, module_order


def st_css_links(st, index):
    out = []
    for tag in re.findall(r'<link\b[^>]*>', index):
        if 'stylesheet' not in tag or 'preload' in tag:
            continue
        m = re.search(r'href="([^"]+)"', tag)
        if not m or re.match(r'(https?:)?//', m.group(1)):
            continue
        p = os.path.join(st, m.group(1))
        if os.path.exists(p) and p not in out:
            out.append(p)
    return out


def extract_panels(index):
    starts = [(m.start(), m.group(1)) for m in re.finditer(r'<div id="([\w-]+)" class="drawer">', index)]
    blocks = {}
    for i, (pos, bid) in enumerate(starts):
        end = starts[i + 1][0] if i + 1 < len(starts) else index.index('</div>', pos)
        blocks[bid] = index[pos:end]
    return blocks


def open_panel(block, content_id):
    pat = re.compile(r'(<div id="%s" class="drawer-content[^"]*?)closedDrawer' % re.escape(content_id))
    new, n = pat.subn(r'\1openDrawer" style="display:block', block, count=1)
    if not n:
        raise SystemExit(f'panel #{content_id} not found in ST index.html')
    return new


def clean(block):
    block = re.sub(r'<audio\b.*?</audio>', '', block, flags=re.S)
    block = re.sub(r'<script\b.*?</script>', '', block, flags=re.S)
    block = re.sub(r'(href|src)="https?://[^"]*"', r'\1="#"', block)
    block = re.sub(r'<img\b[^>]*>', '', block)
    block = re.sub(r'<iframe\b.*?</iframe>', '', block, flags=re.S)
    return block


SELECT2_IDS = ['world_editor_select']   # selects ST replaces with a select2 box (the box is what the user sees)


def select2_standin(block):
    """ST hides these <select>s and draws a select2 box right after them; without the plugin we write the same DOM."""
    for sid in SELECT2_IDS:
        m = re.search(r'<select\b[^>]*\bid="%s"[^>]*>(.*?)</select>' % re.escape(sid), block, flags=re.S)
        if not m:
            continue
        tag = m.group(0)
        first = re.search(r'<option[^>]*>(.*?)</option>', m.group(1), flags=re.S)
        label = re.sub(r'<[^>]+>', '', first.group(1)).strip() if first else ''
        hidden = tag.replace('<select', '<select tabindex="-1" aria-hidden="true"', 1)
        hidden = re.sub(r'class="([^"]*)"', r'class="\1 select2-hidden-accessible"', hidden, count=1) if 'class="' in hidden.split('>')[0] else hidden.replace('<select', '<select class="select2-hidden-accessible"', 1)
        box = ('<span class="select2 select2-container select2-container--default" dir="ltr" style="width: auto;"><span class="selection">'
               '<span class="select2-selection select2-selection--single" role="combobox" tabindex="0"><span class="select2-selection__rendered">'
               + label + '</span><span class="select2-selection__arrow"><b role="presentation"></b></span></span></span><span class="dropdown-wrapper"></span></span>')
        block = block.replace(tag, hidden + box, 1)
    return block


def drawer(title, open_, inner):
    d = 'up' if open_ else 'down'
    return (f'<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>{title}</b>'
            f'<div class="inline-drawer-icon fa-solid fa-circle-chevron-{d} {d}"></div></div>'
            f'<div class="inline-drawer-content" style="display:{"block" if open_ else "none"}">{inner}</div></div>')


def fake_extensions():
    """A few realistic extension blocks in ST's real structure (inline-drawer > header(b + icon) > content)."""
    sw = lambda t, c=False: f'<label class="checkbox_label"><input type="checkbox"{" checked" if c else ""}><span>{t}</span></label>'
    ico = lambda i: f'<div class="menu_button menu_button_icon fa-solid {i}" title="action"></div>'
    pill = lambda i, t: f'<div class="menu_button menu_button_icon"><i class="fa-solid {i}"></i><span>{t}</span></div>'
    nested = drawer('Advanced options', False, sw('Use raw prompt') + '<div class="flex-container alignItemsCenter"><label>Target length</label><input type="number" class="text_pole" value="300"></div>')
    summ = drawer('Summarize', False, sw('Enabled', True) + sw('Pause summarization') +
                  '<div class="flex-container"><label for="s1">Source</label><select id="s1" class="text_pole"><option>Main API</option><option>Extras API</option></select></div>'
                  '<div class="flex-container">' + pill('fa-pen', 'Summarize now') + ico('fa-rotate') + '</div>' + nested)
    qr = drawer('Quick Reply', False, sw('Enable Quick Replies', True) + sw('Place quick replies before the input') +
                '<div class="flex-container alignItemsCenter"><select class="text_pole flex1"><option>Global set</option></select>' + ico('fa-plus') + ico('fa-pen') + ico('fa-trash') + '</div>'
                '<div class="flex-container">' + pill('fa-file-import', 'Import') + pill('fa-file-export', 'Export') + '</div>')
    vec = drawer('Vector Storage', False, sw('Enable for chat messages', True) + '<h4>Query</h4>'
                 '<div class="flex-container"><input class="text_pole" type="text" value="5">' + pill('fa-database', 'Vectorize all') + '</div>' + nested +
                 '<div class="flex-container">' + pill('fa-trash', 'Purge') + '</div>')
    img = drawer('Image Generation', False, '<div class="flex-container alignItemsCenter"><label for="i1">Source</label><select id="i1" class="text_pole flex1"><option>Stable Diffusion Web UI</option></select></div>'
                 '<div class="flex-container alignItemsCenter"><label for="i2">Model</label><select id="i2" class="text_pole flex1"><option>none</option></select>' + ico('fa-rotate') + '</div>'
                 + sw('Interactive mode') + sw('Free prompt wrap'))
    rx = drawer('Regex', False, sw('Enabled', True) + '<div class="flex-container">' + pill('fa-pen', 'Open Editor') + pill('fa-file-import', 'Import') + '</div>')
    tts = drawer('Text to Speech', False, sw('Enabled') + '<label for="t1">Select TTS Provider</label><div class="flex-container alignItemsCenter"><select id="t1" class="text_pole flex1"><option>System</option></select>' + ico('fa-play') + '</div>')
    exp = drawer('Character Expressions', False, sw('Enabled', True) + sw('Translate text to English before classification') + '<div class="flex-container">' + pill('fa-image', 'Upload sprite') + '</div>')
    return '<div class="extension_container">' + ''.join(f'<div>{x}</div>' for x in (summ, qr, vec, img, rx, tts, exp)) + '</div>'


PAGE_JS = r"""
// ST fills "current value" spans (e.g. #character_names_display) from JS; give them realistic text so overlap shows up.
document.querySelectorAll('[id$="_display"]:empty').forEach(function (e) { e.textContent = 'Default value'; });
// Stand-in for ST's own click handler on .inline-drawer-toggle (script.js): flips the icon classes and shows/hides the content.
document.addEventListener('click', function (ev) {
  var h = ev.target.closest('.inline-drawer-toggle');
  if (!h || ev.target.classList.contains('text_pole')) return;
  var d = h.closest('.inline-drawer'); if (!d) return;
  var icon = d.querySelector(':scope > .inline-drawer-header .inline-drawer-icon');
  var c = d.querySelector(':scope > .inline-drawer-content');
  if (icon) { icon.classList.toggle('down'); icon.classList.toggle('up'); icon.classList.toggle('fa-circle-chevron-down'); icon.classList.toggle('fa-circle-chevron-up'); }
  if (c) c.style.display = getComputedStyle(c).display === 'none' ? 'block' : 'none';
});
// Test hooks used by check.py and the preview.
window.__tsSetDrawers = function (open) {
  document.querySelectorAll('details').forEach(function (d) { d.open = open; });
  document.querySelectorAll('.inline-drawer').forEach(function (d) {
    var icon = d.querySelector(':scope > .inline-drawer-header .inline-drawer-icon');
    var c = d.querySelector(':scope > .inline-drawer-content');
    if (icon) { icon.classList.toggle('up', open); icon.classList.toggle('down', !open); icon.classList.toggle('fa-circle-chevron-up', open); icon.classList.toggle('fa-circle-chevron-down', !open); }
    if (c) c.style.display = open ? 'block' : 'none';
  });
};
window.__tsSetTheme = function (vars, mode) {
  var r = document.documentElement;
  for (var k in vars) r.style.setProperty('--ts-' + k, vars[k]);
  r.dataset.tsMode = mode;
  if (vars['chat-bg-to'] && vars['chat-bg-to'] !== vars['chat-bg']) document.body.dataset.tsGradChat = ''; else delete document.body.dataset.tsGradChat;
};
"""


def build(st, out, tokens):
    index = open(os.path.join(st, 'index.html'), encoding='utf8').read()
    blocks = extract_panels(index)
    css = st_css_links(st, index) + module_order()
    vars_ = ''.join(f'--ts-{k}:{v};' for k, v in tokens.items())
    pages_dir = os.path.join(out, 'pages')
    os.makedirs(pages_dir, exist_ok=True)
    repo_url = 'file://' + REPO
    made = {}
    for name, (btn, cid) in PANELS.items():
        body = select2_standin(clean(open_panel(blocks[btn], cid)))
        if name == 'extensions':
            body = body.replace('<div id="summarize_container" class="extension_container"></div>', fake_extensions(), 1)
            assert 'Quick Reply' in body, 'extension container not found'
        links = ''.join(f'<link rel="stylesheet" href="file://{p}">' for p in css)
        # The real ui modules, loaded as ES modules from the repo. The stub api mimics what index.js passes.
        mods = f"""
import * as st from '{repo_url}/core/adapter.js';
const api = {{ active: true, st, settings: {{}}, save() {{}}, themes: {{}} }};
for (const m of ['sliders', 'preset-more']) {{
  try {{ (await import('{repo_url}/ui/' + m + '.js')).init(api); }} catch (e) {{ console.error('module ' + m + ' failed', e); window.__tsModuleErrors = (window.__tsModuleErrors || []).concat(m + ': ' + e); }}
}}
window.__tsReady = true;"""
        doc = ('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
               f'<title>{name}</title><style>:root{{{vars_}}}</style>{links}</head>'
               f'<body class="ts-on"><div id="top-settings-holder">{body}</div>'
               f'<script>{PAGE_JS}</script><script type="module">{mods}</script></body></html>')
        path = os.path.join(pages_dir, f'{name}.html')
        open(path, 'w', encoding='utf8').write(doc)
        made[name] = path
    return made


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('st', nargs='?', help='path to the SillyTavern clone (or its public/ folder)')
    ap.add_argument('--st', dest='st_opt')
    ap.add_argument('--out', default=os.path.join(REPO, 'dev', 'ui-check', 'out'))
    a = ap.parse_args()
    st = find_st_public(a.st_opt or a.st)
    made = build(st, os.path.abspath(a.out), load_tokens())
    for n, p in made.items():
        print(f'{n:12s} {p}')


if __name__ == '__main__':
    main()
