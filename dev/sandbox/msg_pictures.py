"""Pictures in messages keep their proportions (attribute width/height, inline style, tall/wide/square). Phone and laptop."""
from playwright.sync_api import sync_playwright
ok=lambda n,c,i='':print('PASS' if c else 'FAIL',n,i)
JS="""(shape)=>{const [w,h]=shape;const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,w,h);const url=c.toDataURL();
const mes=document.querySelector('#chat .mes .mes_text');const wrap=mes.closest('.mes').querySelector('.mes_media_wrapper');
const a=new Image();a.className='mes_img';a.src=url;a.setAttribute('width',w);a.setAttribute('height',h);const box=document.createElement('div');box.className='mes_img_container';box.style.display='block';box.append(a);wrap.append(box);
const b=new Image();b.src=url;b.style.width='100%';b.style.height='120px';mes.append(b);const d=new Image();d.src=url;d.setAttribute('width','400');d.setAttribute('height','90');mes.append(d);
return new Promise(r=>setTimeout(()=>{const f=(i)=>{const q=i.getBoundingClientRect();return q.width/q.height};r({media:f(a)/(w/h),mesFixed:getComputedStyle(b).objectFit,box:[a.getBoundingClientRect().width|0,a.getBoundingClientRect().height|0]})},300))}"""
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    for label,k in [('laptop',dict(viewport={'width':1366,'height':768})),('phone',dict(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True))]:
        for shape in [(1216,832),(832,1216),(1000,1000)]:
            p=b.new_context(**k).new_page(); p.goto('http://127.0.0.1:8000',timeout=60000); p.wait_for_selector('body.ts-on',state='attached',timeout=60000); p.wait_for_timeout(2500); p.keyboard.press('Escape')
            p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2500)
            if not p.evaluate("!!document.querySelector('#chat .mes')"): p.evaluate("SillyTavern.getContext().selectCharacterById(0)"); p.wait_for_timeout(2000)
            r=p.evaluate(JS,list(shape)); ok(f'{label} {shape}: shape kept',abs(r['media']-1)<0.02,f"{r['box']} ratio off by {r['media']:.3f}; creator picture {r['mesFixed']}"); p.context.close()
    b.close()
