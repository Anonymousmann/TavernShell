#!/usr/bin/env python3
"""Demo characters (drawn portraits) + short chats, so looks can be judged and photographed on something real.
The plain gradient cards of make_cards.py are for tests; these are for pictures.
Usage: python3 make_demo.py <ST>/data/default-user      (restart SillyTavern or reload the page afterwards)"""
import sys, os, json, glob, io, datetime, base64, struct, zlib
from PIL import Image
from playwright.sync_api import sync_playwright

def png_with_card(img, card):  # same as make_cards.py (that file writes cards as soon as it is imported)
    buf = io.BytesIO(); img.save(buf, 'PNG'); png = buf.getvalue()
    data = b'chara\x00' + base64.b64encode(json.dumps(card).encode())
    chunk = struct.pack('>I', len(data)) + b'tEXt' + data + struct.pack('>I', zlib.crc32(b'tEXt' + data) & 0xffffffff)
    return png[:33] + chunk + png[33:]

CHROME = os.environ.get('CHROME') or (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') + ['/usr/bin/google-chrome'])[0]

# Each portrait: sky (top, middle, low), light colour, hair, hair light, skin, skin shade, coat, scene, hair shape, eye colour
P = {
 'Lirael Voss':     dict(sky=('#1b0f3a', '#5a2a86', '#ff8ab8'), light='#ffd0e6', hair='#e9e4f7', hairs='#a99bd6', skin='#f7d9d0', shade='#c98fa6', coat='#241640', trim='#d8b35a', scene='moon', cut='long', eye='#8a5bff'),
 'Kael Riven':      dict(sky=('#07131f', '#123c56', '#e8743b'), light='#ffc48a', hair='#1c1a22', hairs='#5b4a55', skin='#e8bd9d', shade='#a8694f', coat='#15222e', trim='#e8743b', scene='city', cut='short', eye='#ffb052'),
 'Noa Kisaragi':    dict(sky=('#0c1b3a', '#1f5fa8', '#8fe6ff'), light='#d5f6ff', hair='#2b4a86', hairs='#6fb2f0', skin='#fbe2d8', shade='#c99aa8', coat='#f2f5fb', trim='#2f7de0', scene='rain', cut='bob', eye='#38c4ff'),
 'Desmora Azazel':  dict(sky=('#16040a', '#5c0d1e', '#ff5a3c'), light='#ffb08a', hair='#5a0c18', hairs='#d23a3a', skin='#f3cdbd', shade='#a85b5b', coat='#120609', trim='#ff5a3c', scene='embers', cut='horns', eye='#ffcf4d'),
 'Mira':            dict(sky=('#0a2a26', '#2b7a5c', '#f4e39a'), light='#fff3bd', hair='#c8743a', hairs='#ffb56b', skin='#fadcc4', shade='#c98c6a', coat='#2e5a44', trim='#f4e39a', scene='forest', cut='braid', eye='#3fae72'),
 'Kanjigai Ibara':  dict(sky=('#1a1020', '#6b3a5e', '#ffc4a3'), light='#ffe0cc', hair='#20151f', hairs='#7a4a66', skin='#f9ddd0', shade='#c58a8c', coat='#8c2f45', trim='#ffd9a0', scene='petals', cut='bun', eye='#d8506a'),
}

HAIR_BACK = {
 'long':  'M300 470C270 250 400 130 505 130S745 250 712 480C700 640 770 800 800 1010C820 1160 760 1260 700 1300L300 1300C230 1250 190 1150 212 1010C240 800 318 660 300 470Z',
 'short': 'M322 440C300 250 400 150 510 145S720 240 700 440L690 560L640 600L380 600L335 560Z',
 'bob':   'M280 480C260 250 395 135 508 135S755 250 735 480C730 590 742 660 726 730C690 770 650 775 620 770L400 770C360 778 318 768 288 728C276 660 288 590 280 480Z',
 'horns': 'M286 470C262 250 398 140 506 140S750 250 726 480C716 650 790 760 838 900C800 890 780 880 770 870C790 960 780 1040 750 1100L262 1100C230 1040 222 960 242 868C230 882 206 892 170 900C224 760 296 650 286 470Z',
 'braid': 'M296 470C272 250 398 140 506 140S740 250 716 470C710 580 724 640 712 700L640 760L380 760L306 700C292 640 304 580 296 470Z',
 'bun':   'M310 460C290 260 402 160 508 158S722 260 702 460L694 620L640 660L380 660L322 620Z',
}
FRINGE = {
 'long':  'M318 470C318 300 410 214 512 212S706 300 700 474C676 420 650 372 612 330C606 372 590 404 566 430C566 390 560 352 540 318C500 372 420 392 372 398C350 420 330 444 318 470Z',
 'short': 'M322 452C312 290 416 196 520 200S716 300 698 452C690 420 676 396 660 378L640 408L622 352L586 396L560 338L512 392L494 344L438 398L430 362L376 420L368 392C346 410 330 430 322 452Z',
 'bob':   'M306 500C300 310 408 212 510 212S722 310 712 500L690 500C690 460 684 430 672 402L350 402C336 430 330 460 330 500Z',
 'horns': 'M314 480C308 300 410 210 512 210S712 300 704 480C690 424 664 384 628 352L606 420L574 340L520 404L486 340L444 416L412 360C366 390 330 430 314 480Z',
 'braid': 'M316 474C310 300 410 212 512 212S710 300 702 474C660 440 610 372 566 312C530 372 420 420 366 424C346 438 330 454 316 474Z',
 'bun':   'M322 470C316 304 414 220 512 220S704 304 696 470C684 416 660 372 624 340C560 396 440 404 380 384C352 408 332 438 322 470Z',
}

def scene(k, c):
    import random
    r = random.Random(k); s = ''
    if k == 'moon':
        s += f'<circle cx="720" cy="330" r="230" fill="{c["light"]}" opacity=".9"/><circle cx="720" cy="330" r="330" fill="{c["light"]}" opacity=".14"/>'
        s += ''.join(f'<circle cx="{r.randint(0,1000)}" cy="{r.randint(0,700)}" r="{r.choice([2,3,4])}" fill="#fff" opacity="{r.random():.2f}"/>' for _ in range(70))
        s += f'<path d="M0 900L160 700L300 860L460 640L640 860L800 700L1000 900V1400H0Z" fill="{c["sky"][0]}" opacity=".55"/>'
    if k == 'city':
        x = 0
        while x < 1000:
            w = r.randint(60, 130); h = r.randint(380, 900); s += f'<rect x="{x}" y="{1400-h}" width="{w}" height="{h}" fill="#0a1a26" opacity=".85"/>'
            for yy in range(1400-h+24, 1300, 44):
                for xx in range(x+12, x+w-16, 26):
                    if r.random() < .42: s += f'<rect x="{xx}" y="{yy}" width="12" height="20" fill="{c["light"]}" opacity="{.25+r.random()*.6:.2f}"/>'
            x += w + 6
        s += f'<circle cx="260" cy="560" r="180" fill="{c["sky"][2]}" opacity=".5"/>'
    if k == 'rain':
        s += ''.join(f'<circle cx="{r.randint(0,1000)}" cy="{r.randint(100,1300)}" r="{r.randint(24,80)}" fill="{r.choice([c["light"],"#ff9ad5","#7fd0ff"])}" opacity="{.08+r.random()*.2:.2f}"/>' for _ in range(34))
        s += ''.join(f'<path d="M{(x:=r.randint(0,1050))} {(y:=r.randint(-50,1300))}l-18 90" stroke="#fff" stroke-width="2.5" opacity="{.15+r.random()*.35:.2f}"/>' for _ in range(90))
    if k == 'embers':
        s += f'<ellipse cx="500" cy="1050" rx="720" ry="420" fill="{c["sky"][2]}" opacity=".45"/>'
        s += ''.join(f'<circle cx="{r.randint(0,1000)}" cy="{r.randint(0,1300)}" r="{r.choice([3,4,6,9])}" fill="{r.choice(["#ffd27a","#ff7a3c"])}" opacity="{.3+r.random()*.7:.2f}"/>' for _ in range(80))
    if k == 'forest':
        s += f'<circle cx="300" cy="300" r="260" fill="{c["light"]}" opacity=".45"/>'
        for x in (40, 170, 800, 930): s += f'<path d="M{x} 0h56l22 1400h-100Z" fill="#0c3028" opacity=".7"/>'
        s += ''.join(f'<ellipse cx="{r.randint(0,1000)}" cy="{r.randint(0,300)}" rx="{r.randint(60,150)}" ry="{r.randint(30,70)}" fill="{r.choice(["#1d5a45","#2f7d5a","#123f34"])}" opacity=".8"/>' for _ in range(26))
        s += ''.join(f'<circle cx="{r.randint(0,1000)}" cy="{r.randint(300,1300)}" r="{r.choice([4,6,8])}" fill="{c["light"]}" opacity="{.3+r.random()*.6:.2f}"/>' for _ in range(34))
    if k == 'petals':
        s += f'<circle cx="500" cy="420" r="380" fill="{c["light"]}" opacity=".35"/>'
        s += ''.join(f'<ellipse transform="rotate({r.randint(0,180)} {(x:=r.randint(0,1000))} {(y:=r.randint(0,1350))})" cx="{x}" cy="{y}" rx="{r.randint(12,26)}" ry="{r.randint(7,13)}" fill="{r.choice(["#ffb7c9","#ffdbe4","#f58aa5"])}" opacity="{.5+r.random()*.5:.2f}"/>' for _ in range(60))
    return s

def eye(x, c):
    f = 1 if x > 508 else -1
    return (f'<ellipse cx="{x}" cy="486" rx="33" ry="27" fill="#fff"/><ellipse cx="{x}" cy="488" rx="20" ry="25" fill="{c["eye"]}"/>'
            f'<ellipse cx="{x}" cy="492" rx="10" ry="14" fill="#160c18"/><circle cx="{x-8}" cy="478" r="7" fill="#fff"/>'
            f'<path d="M{x-40*f} 480Q{x} 440 {x+42*f} 470" stroke="#20121c" stroke-width="9" fill="none" stroke-linecap="round"/>'
            f'<path d="M{x-34*f} 428Q{x} 408 {x+36*f} 426" stroke="{c["hairs"]}" stroke-width="7" fill="none" stroke-linecap="round" opacity=".9"/>')

def svg(c):
    cut = c['cut']; extra = ''
    if cut == 'horns':
        for f in (1, -1):
            extra += f'<path transform="translate({508} 0) scale({f} 1)" d="M96 236C150 190 176 110 150 30C230 90 236 210 168 300Z" fill="#2a0a10" stroke="{c["trim"]}" stroke-width="5"/>'
    if cut == 'bun':
        extra += f'<circle cx="508" cy="118" r="82" fill="{c["hair"]}"/><path d="M440 90Q508 40 576 92" stroke="{c["hairs"]}" stroke-width="10" fill="none"/><path d="M390 176L640 70" stroke="{c["trim"]}" stroke-width="10" stroke-linecap="round"/>'
    braid = ''
    if cut == 'braid':
        braid = ''.join(f'<ellipse cx="{690-i*9}" cy="{720+i*62}" rx="{50-i*3}" ry="42" fill="{c["hair"]}" stroke="{c["hairs"]}" stroke-width="5"/>' for i in range(8))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1400" width="1000" height="1400">
<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="{c["sky"][0]}"/><stop offset=".55" stop-color="{c["sky"][1]}"/><stop offset="1" stop-color="{c["sky"][2]}"/></linearGradient>
<linearGradient id="h" x1=".2" x2=".8" y2="1"><stop stop-color="{c["hairs"]}"/><stop offset=".35" stop-color="{c["hair"]}"/><stop offset="1" stop-color="{c["hair"]}"/></linearGradient>
<linearGradient id="f" x2="1" y2=".9"><stop offset=".35" stop-color="{c["skin"]}"/><stop offset="1" stop-color="{c["shade"]}"/></linearGradient>
<linearGradient id="c" x2=".6" y2="1"><stop stop-color="{c["coat"]}"/><stop offset="1" stop-color="{c["sky"][0]}"/></linearGradient>
<radialGradient id="g"><stop stop-color="{c["light"]}" stop-opacity=".75"/><stop offset="1" stop-color="{c["light"]}" stop-opacity="0"/></radialGradient></defs>
<rect width="1000" height="1400" fill="url(#s)"/>{scene(c["scene"], c)}
<ellipse cx="500" cy="480" rx="470" ry="520" fill="url(#g)" opacity=".55"/>
<g transform="translate(0 95)">{extra}<path d="{HAIR_BACK[cut]}" fill="url(#h)"/></g>
<path d="M150 1400C150 1130 210 990 400 920L616 920C806 990 866 1130 866 1400Z" fill="url(#c)"/>
<path d="M430 640H590V880C590 940 550 1000 510 1010C468 1000 430 940 430 880Z" fill="{c["shade"]}"/>
<path d="M400 918L510 1120L618 918L700 960L560 1400H460L318 960Z" fill="{c["coat"]}" stroke="{c["trim"]}" stroke-width="6"/>
<g transform="translate(0 95)"><path d="M336 440C330 580 380 690 508 752C636 690 688 580 682 440C676 300 610 240 508 240S342 300 336 440Z" fill="url(#f)"/>
<ellipse cx="410" cy="574" rx="40" ry="18" fill="#ff7a8a" opacity=".28"/><ellipse cx="610" cy="574" rx="40" ry="18" fill="#ff7a8a" opacity=".28"/>
{eye(430, c)}{eye(588, c)}
<path d="M512 552q10 20 -6 26" stroke="{c["shade"]}" stroke-width="6" fill="none" stroke-linecap="round"/>
<path d="M468 638Q510 664 552 634" stroke="#a8485a" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="{FRINGE[cut]}" fill="url(#h)"/>{braid}
<path d="M372 300Q440 236 520 236" stroke="{c["light"]}" stroke-width="12" fill="none" stroke-linecap="round" opacity=".55"/></g>
<path d="M160 1400C164 1140 220 1006 396 934" stroke="{c["light"]}" stroke-width="8" fill="none" opacity=".55"/>
</svg>'''

CARD = {
 'Lirael Voss': ('Moon witch of the drowned library. Trades secrets, never answers for free.', ['Fantasy', 'Magic', 'Slow burn'],
   '*The candles lean toward her as she turns a page that was never written.* "You are late, {{user}}. The moon has been asking about you."\n\n*She closes the book on one finger, keeping her place.* "Sit. Tell me which door you opened, and I will tell you what came out of it."'),
 'Kael Riven': ('Ex-courier in a city that never sleeps. Owes everyone, trusts you.', ['Sci-fi', 'Action'],
   '*Rain ticks on the van roof. Kael does not look up from the map.* "Two ways out of the district. One is fast."\n\n"The other one is where we both make it."'),
 'Noa Kisaragi': ('Night-shift barista, terrible liar, excellent listener.', ['Modern', 'Comfort'],
   '*She slides a cup over before you order.* "Rough day face. I know that one." *A small smile.* "It has two shots in it. Do not tell my manager."'),
 'Desmora Azazel': ('Duchess of the ember court. Bored of eternity until today.', ['Gothic', 'Dominant'],
   '*The throne room falls quiet.* "A mortal who knocks." *Her chin rests on her hand.* "How charming. How very brief."'),
 'Mira': ('Ranger and map-maker. Talks to foxes, argues with maps.', ['Adventure', 'Fantasy'],
   '*She crouches by the track.* "Fresh. An hour, maybe less." *Her eyes flick to you.* "Stay behind me and step where I step."'),
 'Kanjigai Ibara': ('Head of the tea house. Every word is measured twice.', ['Historical', 'Drama'],
   '"Please, come in from the cold." *Ibara pours without spilling a drop.* "We can speak plainly here. The walls are loyal."'),
}
CHAT = {
 'Lirael Voss': [
   (1, 'I put the key on the table. "The blue door. The one under the stairs."'),
   (0, '*Her hand stops above the key. For the first time tonight, she looks less than certain.*\n\n"That door has no key," *Lirael says slowly.* "I made sure of it. Four hundred years ago."\n\n*She lifts it by its ribbon and lets it turn in the candlelight. Somewhere below you, wood creaks.*\n\n"So. Either you are lying to me, or something down there wanted you to find this."'),
   (1, '"I never lie to witches. Not twice."'),
   (0, '*A laugh escapes her, quick and surprised.* "Good. Then take the lantern and stay close."\n\n*She is already at the stairs, silver hair catching the last of the moon.* "And {{user}}? If it says my name, do not answer for me."')],
 'Kael Riven': [(1, '"Then we take the slow way."'), (0, '*He finally looks up, and grins.* "Knew I picked the right partner. Seat belt. Slow is still pretty fast."')],
 'Noa Kisaragi': [(1, '"You are the best thing about this street."'), (0, '*She drops the spoon.* "That is, um. That is the coffee talking." *She is bright red.* "Same time tomorrow?"')],
 'Desmora Azazel': [(1, '"I came for the wager."'), (0, '"Oh?" *She rises, and the fires rise with her.* "Then name your stake, little spark."')],
}

def main():
    root = sys.argv[1]; now = datetime.datetime.now()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=CHROME); p = b.new_page(viewport={'width': 1000, 'height': 1400})
        for i, (name, c) in enumerate(P.items()):
            p.set_content('<style>*{margin:0}</style>' + svg(c))
            img = Image.open(io.BytesIO(p.screenshot())).convert('RGB')
            notes, tags, first = CARD[name]
            card = {'spec': 'chara_card_v2', 'spec_version': '2.0', 'data': {'name': name, 'description': notes, 'personality': '', 'scenario': '',
                'first_mes': first, 'mes_example': '', 'creator_notes': notes, 'system_prompt': '', 'post_history_instructions': '', 'alternate_greetings': [],
                'tags': tags, 'creator': 'demo', 'character_version': '', 'extensions': {'fav': i in (0, 1, 2, 3, 5)}}, 'chat': f'{name} - demo', 'fav': i in (0, 1, 2, 3, 5)}
            open(f'{root}/characters/{name}.png', 'wb').write(png_with_card(img, card))
            t = f'{root}/thumbnails/avatar/{name}.png'
            if os.path.exists(t): os.remove(t)  # ST's cached small picture
        b.close()
    order = ['Desmora Azazel', 'Noa Kisaragi', 'Kael Riven', 'Lirael Voss']  # last = newest
    for k, name in enumerate(order):
        d = f'{root}/chats/{name}'; os.makedirs(d, exist_ok=True)
        for old in glob.glob(d + '/*.jsonl'): os.remove(old)  # demo characters only: every run starts from the same chats
        t0 = now - datetime.timedelta(hours=(len(order) - k) * 9 - 8, minutes=20)
        rows = [{'user_name': 'User', 'character_name': name, 'create_date': t0.isoformat() + 'Z', 'chat_metadata': {}}]
        for j, (u, txt) in enumerate([(0, CARD[name][2])] + CHAT[name]):
            at = (t0 + datetime.timedelta(minutes=2 * j)).isoformat() + 'Z'
            m = {'name': 'User' if u else name, 'is_user': bool(u), 'is_system': False, 'send_date': at, 'mes': txt.replace('{{user}}', 'traveller'), 'extra': {}}
            if not u: m.update(swipes=[m['mes'], m['mes'] + ' ', m['mes'] + '  '], swipe_id=1, swipe_info=[{'send_date': at, 'extra': {}}] * 3)
            rows.append(m)
        f = f'{d}/{name} - demo.jsonl'
        open(f, 'w').write('\n'.join(json.dumps(r) for r in rows))
        ts = (now - datetime.timedelta(hours=(len(order) - 1 - k) * 9)).timestamp(); os.utime(f, (ts, ts))
    print('demo: 6 characters,', len(order), 'chats')

if __name__ == '__main__': main()
