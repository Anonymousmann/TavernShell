#!/usr/bin/env python3
"""Self-contained preview (tabs, theme dropdown, live sliders, preset arrows, foldable pills): python3 make_preview.py --st PATH --out FILE"""
import argparse, base64, html, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import REPO, find_st_public, load_presets, load_tokens
import build_pages
ap = argparse.ArgumentParser(); ap.add_argument('--st'); ap.add_argument('--out', default=os.path.expanduser('~/out/v13-preview.html')); a = ap.parse_args()
st = find_st_public(a.st)
build_pages.build(st, '/tmp/_prev', load_tokens())
font = base64.b64encode(open(st + '/webfonts/fa-solid-900.woff2', 'rb').read()).decode()
def inline_css(p):
    s = open(p, encoding='utf8').read(); d = os.path.dirname(p)
    def imp(m):
        fp = os.path.normpath(os.path.join(d, m.group(1))); return inline_css(fp) if os.path.exists(fp) else ''
    s = re.sub(r"@import\s+url\(\s*['\"]?([^'\")]+)['\"]?\s*\)\s*;", imp, s)
    s = re.sub(r"url\(\s*['\"]?[^)'\"]*fa-solid-900\.woff2['\"]?\s*\)", f"url(data:font/woff2;base64,{font})", s)
    s = re.sub(r",\s*url\([^)]*\.ttf[^)]*\)\s*format\(['\"]truetype['\"]\)", "", s)
    s = re.sub(r"url\(\s*['\"]?(?!data:)[^)]*\)", "url(data:,)", s)
    return re.sub(r'/\*.*?\*/', '', s, flags=re.S)
tabs = {'user': 'User settings', 'extensions': 'Extensions', 'ai': 'AI response', 'advanced': 'Advanced formatting'}
pg = {k: open(f'/tmp/_prev/pages/{k}.html', encoding='utf8').read() for k in tabs}
links = re.findall(r'<link rel="stylesheet" href="file://([^"]+)">', pg['user'])
css = '\n'.join(inline_css(p) for p in links if os.path.exists(p))
bodies = ''
for k in tabs:
    m = re.search(r'<div id="top-settings-holder">(.*?)</div><script>', pg[k], flags=re.S)
    b = re.sub(r'(href)="https?://[^"]*"', r'\1="#"', m.group(1))
    bodies += f'<div class="ts-tab" data-tab="{k}" style="display:none">{b}</div>'
def strip_mod(p): return open(os.path.join(REPO, p), encoding='utf8').read().replace('export function init', 'function init')
ad = open(os.path.join(REPO, 'core/adapter.js'), encoding='utf8').read()
ad = ad[ad.index('// ---------- Preset groups'):].replace('export function', 'function')
js = re.search(r'<script>(.*?)</script>', pg['user'], flags=re.S).group(1)
vars_ = ''.join(f'--ts-{k}:{v};' for k, v in load_tokens().items())
inner = ('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{' + vars_ + '}' + css + 'html,body{background:var(--ts-drawer-bg)}</style></head><body class="ts-on"><div id="top-settings-holder">' + bodies + '</div><script>' + js +
 '</script><script>' + strip_mod('ui/sliders.js') + '\ninit({active:true});' + '</script><script>' + ad + '\n' + strip_mod('ui/preset-more.js') + '\ninit({active:true,st:{presetGroups}});' +
 """
window.showTab=function(t){document.querySelectorAll('.ts-tab').forEach(function(e){e.style.display=e.dataset.tab==t?'':'none'})};showTab('user');
var pos=[.5,.22,.7,.35,.85,.1,.6,.45];document.querySelectorAll('input[type=range]').forEach(function(r,i){var mn=+r.min||0,mx=r.max===''?100:+r.max,st=+r.step||1;r.value=Math.round((mn+(mx-mn)*pos[i%8])/st)*st;var p=document.querySelector('input[type=number][data-for="'+r.id+'"]');if(p)p.value=r.value;r.dispatchEvent(new Event('input',{bubbles:true}))});
document.addEventListener('input',function(e){var t=e.target;if(t.matches('input[type=range]')){var p=document.querySelector('input[type=number][data-for="'+t.id+'"]');if(p)p.value=t.value}else if(t.matches('input[type=number][data-for]')){var r=document.getElementById(t.dataset['for']);if(r){r.value=t.value;r.dispatchEvent(new Event('input',{bubbles:true}))}}});
</script></body></html>""")
presets = load_presets(); themes = {p['name']: p['tokens'] for p in presets}; modes = {p['name']: p['mode'] for p in presets}
btns = ''.join(f'<button id="t_{k}"{" class=on" if k=="user" else ""}>{v}</button>' for k, v in tabs.items())
outer = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TavernShell preview</title>
<style>html,body{{margin:0;height:100%;background:#0b0d12;font-family:system-ui,sans-serif}}#bar{{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;padding:10px}}
#bar button,#bar select{{height:36px;padding:0 14px;border-radius:999px;border:1px solid #2b3040;background:#1a1d26;color:#e8eaf0;font:600 13px system-ui;cursor:pointer}}#bar button.on{{background:#6d78ff;border-color:#6d78ff}}
#wrap{{display:flex;justify-content:center;height:calc(100% - 110px)}}iframe{{width:100%;max-width:430px;height:100%;border:1px solid #262b38;border-radius:14px}}</style></head>
<body><div id="bar">{btns}<select id="th"></select></div><div id="wrap"><iframe id="f" srcdoc="{html.escape(inner, quote=True)}"></iframe></div>
<script>var T={json.dumps(themes)},M={json.dumps(modes)},K={json.dumps(list(tabs))};var f=document.getElementById('f'),th=document.getElementById('th');
Object.keys(T).forEach(function(n){{var o=document.createElement('option');o.textContent=n;th.appendChild(o)}});
function setT(){{var r=f.contentDocument.documentElement,b=f.contentDocument.body,t=T[th.value];if(t['chat-bg-to']!==t['chat-bg'])b.dataset.tsGradChat='';else delete b.dataset.tsGradChat;for(var k in T[th.value])r.style.setProperty('--ts-'+k,T[th.value][k]);r.dataset.tsMode=M[th.value]}}
K.forEach(function(k){{document.getElementById('t_'+k).onclick=function(){{f.contentWindow.showTab(k);K.forEach(function(j){{document.getElementById('t_'+j).className=j==k?'on':''}})}}}});th.onchange=setT;</script></body></html>'''
open(a.out, 'w', encoding='utf8').write(outer); print(len(outer), 'http' in re.sub('http://www.w3.org', '', outer))
