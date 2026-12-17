#!/usr/bin/env python3
"""Write test character cards (PNG with an embedded V2 card, like Spice Shelf makes) into a SillyTavern data folder.
Usage: python3 make_cards.py <ST>/data/default-user/characters [count]"""
import sys, os, json, base64, zlib, struct, random
from PIL import Image, ImageDraw

def png_with_card(img, card):
    import io
    buf = io.BytesIO(); img.save(buf, 'PNG'); png = buf.getvalue()
    data = b'chara\x00' + base64.b64encode(json.dumps(card).encode())
    chunk = struct.pack('>I', len(data)) + b'tEXt' + data + struct.pack('>I', zlib.crc32(b'tEXt' + data) & 0xffffffff)
    return png[:33] + chunk + png[33:]

NAMES = ['Desmora Azazel', 'Kanjigai Ibara', 'Noa Kisaragi', 'Lirael Voss', 'Charlotte', 'Miss Landers', 'Kael Riven', 'Mira']
out = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 8
os.makedirs(out, exist_ok=True)
random.seed(1)
for i in range(n):
    name = NAMES[i % len(NAMES)] + ('' if i < len(NAMES) else f' {i}')
    w, h = 1000, 1400
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    c1 = [random.randint(20, 200) for _ in range(3)]; c2 = [random.randint(20, 200) for _ in range(3)]
    for y in range(h):
        t = y / h; d.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(c1, c2)))
    for k in range(0, w, 40): d.line([(k, 0), (k, h)], fill=(255, 255, 255), width=1)  # fine lines show blur
    d.ellipse([w * .25, h * .12, w * .75, h * .48], outline=(255, 255, 255), width=8)
    d.text((40, h - 120), name, fill=(255, 255, 255))
    card = {'spec': 'chara_card_v2', 'spec_version': '2.0', 'data': {
        'name': name, 'description': f'{name} is a test character.', 'personality': '', 'scenario': '',
        'first_mes': f'*{name} looks up.* "Hello."', 'mes_example': '', 'creator_notes': f'Your test friend number {i + 1}. Two lines of notes to check clamping in cards.',
        'system_prompt': '', 'post_history_instructions': '', 'alternate_greetings': [], 'tags': ['Female', 'Dominant', 'Gothic'][: 1 + i % 3],
        'creator': 'tester', 'character_version': '', 'extensions': {}}}
    open(os.path.join(out, f'{name}.png'), 'wb').write(png_with_card(img, card))
print('wrote', n, 'cards to', out)
