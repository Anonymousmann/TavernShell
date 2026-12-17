#!/usr/bin/env python3
"""Fills the first sandbox character's chat with N realistic roleplay messages and saves it (ST writes the .jsonl).
Usage: python3 make_longchat.py [N=350] [url]   -> then run longchat.py. Needs the sandbox ST running."""
import os, sys, random
from playwright.sync_api import sync_playwright
N = int(sys.argv[1]) if len(sys.argv) > 1 else 350
URL = sys.argv[2] if len(sys.argv) > 2 else os.environ.get('TS_URL', 'http://127.0.0.1:8000')
random.seed(7)
ACT = ['*The corridor smells of rain.*', '*She tilts her head, a strand of hair catching the lamplight.*', '*He leans against the doorframe, arms crossed.*',
       '*Thunder rolls somewhere far off.*', '*Her fingers drum a slow rhythm on the table.*', '*The floorboards creak under his weight.*',
       '*A faint smile tugs at the corner of her mouth.*', '*Steam curls up from the cup between her hands.*']
SAY = ['"You came back," she says. "I wasn\'t sure you would."', '"Tell me what you saw," he murmurs. "Every detail. Do not leave anything out."',
       '"It is not that simple," she answers, voice low. "Nothing here ever is."', '"Then we leave at dawn. Pack light, and trust no one at the gate."',
       '"I have kept this for years," he admits, "waiting for someone who would understand it."', '"Funny," she says. "I was about to ask you the same thing."']
USER = ['I step closer and look at the map on the table.', 'Okay. What do we do about the guards?', '"I trust you. Lead the way."', 'I laugh quietly and sit down across from her.',
        'Tell me more about the old lighthouse.', '*I pull my coat tighter against the cold.* "Then let\'s not waste time."']
def para(): return ' '.join(random.choice(ACT + SAY) for _ in range(random.randint(2, 4)))
def ai(): return '\n\n'.join(para() for _ in range(random.randint(1, 4)))
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2.75, is_mobile=True, has_touch=True)
    p = ctx.new_page(); p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(5000); p.keyboard.press('Escape')
    p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(3000)
    for _ in range(3):
        if p.evaluate("!!document.querySelector('.popup[open], dialog[open]')"): p.keyboard.press('Escape'); p.wait_for_timeout(400)
    me = p.evaluate("SillyTavern.getContext().name1"); main = p.evaluate("SillyTavern.getContext().name2")
    msgs = [{'name': me if i % 2 else main, 'is_user': bool(i % 2), 'is_system': False, 'send_date': 1700000000000 + i * 60000, 'mes': random.choice(USER) if i % 2 else ai(), 'extra': {}} for i in range(N)]
    p.evaluate("(m)=>{const c=SillyTavern.getContext();c.chat.length=0;m.forEach(x=>c.chat.push(x))}", msgs)
    p.evaluate("SillyTavern.getContext().saveChat()"); p.wait_for_timeout(4000)
    print('saved', N, 'messages for', main)
    b.close()
