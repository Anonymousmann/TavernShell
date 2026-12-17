#!/usr/bin/env python3
"""Chat preview: builds a page with two bot messages (thinking block closed + open) from ST's real
message template, for the first 2 presets, and screenshots it at 390px.
  python3 dev/ui-check/chat_preview.py   (ST sparse clone at /home/claude/st/public; edit ST below)
Output: /tmp/ts-chat/*.png"""
import os; os.makedirs("/tmp/ts-chat", exist_ok=True)
import sys,os,re,html
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from _common import load_presets, module_order
from build_pages import st_css_links
st='/home/claude/st/public'
idx=open(st+'/index.html').read()
m=re.search(r'<div id="message_template"[^>]*>(.*?)\n        </div>\n',idx,re.S)
i=idx.index('<div class="mes"', idx.index('id="message_template"'))
# grab mes div by balancing
depth=0;j=i
for t in re.finditer(r'<(/?)div\b',idx[i:]):
    depth+= -1 if t.group(1) else 1
    if depth==0: end=i+t.end(); break
end=idx.index('>',end)+1
mes=idx[i:end]
def msg(open_):
    s=mes.replace('class="mes"','class="mes reasoning" is_user="false"',1)
    s=s.replace('<details class="mes_reasoning_details">',f'<details class="mes_reasoning_details" data-has-content="true"{" open" if open_ else ""}>')
    s=s.replace('Thought for some time','Thought for 12 seconds')
    s=s.replace('<div class="mes_reasoning"></div>','<div class="mes_reasoning"><p>She is angry but hiding it. Keep the reply short and cold.</p></div>')
    s=s.replace('<span class="name_text">${characterName}</span>','<span class="name_text">Desmora</span>')
    s=re.sub(r'<div class="mes_text"></div>','<div class="mes_text"><p><em>She surged to her feet.</em> "Dead. He is entirely dead."</p></div>',s)
    return s
links=''.join(f'<link rel="stylesheet" href="file://{p}">' for p in st_css_links(st,idx)+module_order())
for p in load_presets()[:2]:
    v=''.join(f'--ts-{k}:{x};' for k,x in p['tokens'].items())
    doc=f'<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>:root{{{v}}}</style>{links}</head><body class="ts-on"><div id="sheld"><div id="chat">{msg(False)}{msg(True)}</div></div></body></html>'
    open(f'/tmp/ts-chat/chat_{p["name"].replace(" ","_")}.html','w').write(doc)
    print(p['name'])
import glob
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page(viewport={'width':390,'height':700},device_scale_factor=2)
    for f in sorted(glob.glob('/tmp/ts-chat/chat_*.html')):
        pg.goto('file://'+f); pg.wait_for_timeout(500)
        pg.screenshot(path=f.replace('.html','.png'))
    b.close()
