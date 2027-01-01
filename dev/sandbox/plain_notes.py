import asyncio, json
from playwright.async_api import async_playwright
cases = [
 '</div><div><style>body::before{content:"x";color:red}</style><div class="hdr">**Alice** is a shy student.</div>',
 '<style>body{background:url(http://x/y.png)}',
 'Plain note. Second sentence.',
 '# Title\n\n[Join my server](https://discord.gg/x) ![pic](http://a/b.png)\nShe likes tea &amp; books.',
 '<div style="x"><img src="a.png"><script>alert(1)</script></div>',
 'body::before { content: ""; position: fixed; }\nHello there',
 '<center><h1>♡ Bob ♡</h1><p>A tired knight.</p></center>',
 '---\n***',
]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'))
        pg = await b.new_page()
        await pg.goto('about:blank')
        src = open(''+__import__('os').path.dirname(__file__)+'/../../ui/plain-notes.js').read().replace('export function','function').replace('export ','')
        out = await pg.evaluate(src + '\n;(' + json.dumps(cases) + ').map(plainNotes)')
        for c,o in zip(cases,out): print(repr(c[:50]),'->',repr(o))
        await b.close()
asyncio.run(main())
