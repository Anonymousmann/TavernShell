# While the AI writes, the chat shows the character's portrait, not "Name is writing". Needs ST on :8000 (setup.sh).
import json, os, sys, time, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
OUT = '/tmp/ts-sandbox'; os.makedirs(OUT, exist_ok=True)
MODE = {'think': False, 'fail': False}

class Mock(BaseHTTPRequestHandler):
    def _c(self):
        for k in ('Origin', 'Headers', 'Methods'): self.send_header('Access-Control-Allow-' + k, '*')
    def do_OPTIONS(self): self.send_response(204); self._c(); self.end_headers()
    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers.get('content-length', 0))) or b'{}')
        try:
            if MODE['fail']:
                time.sleep(2); self.send_response(400); self._c(); self.end_headers(); self.wfile.write(b'{"error":{"message":"mock failure"}}'); return
            self.send_response(200); self._c()
            if not req.get('stream'):
                time.sleep(5); self.send_header('Content-Type', 'application/json'); self.end_headers()
                self.wfile.write(json.dumps({'choices': [{'message': {'role': 'assistant', 'content': 'Mock reply.'}, 'finish_reason': 'stop'}]}).encode()); return
            self.send_header('Content-Type', 'text/event-stream'); self.end_headers()
            def send(t):
                self.wfile.write(('data: ' + json.dumps({'choices': [{'index': 0, 'delta': {'content': t}}]}) + '\n\n').encode()); self.wfile.flush()
            time.sleep(4)
            if MODE['think']:
                send('<think>')
                for i in range(8): send('step %d. ' % i); time.sleep(.6)
                send('</think>\n')
            for w in 'Mock reply landed after a while .'.split(): send(w + ' '); time.sleep(.7)
            self.wfile.write(b'data: [DONE]\n\n')
        except (BrokenPipeError, ConnectionResetError): pass
    def log_message(self, *a): pass

srv = ThreadingHTTPServer(('127.0.0.1', 8100), Mock); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = 0
def check(n, ok, i=''):
    global fails; fails += not ok; print(('PASS ' if ok else 'FAIL ') + n + (f' ({i})' if i else ''))
STATE = """(()=>{const g=document.querySelector('.ts-gen-status');const up=!!g&&g.isConnected&&!g.hidden;const m=document.querySelector('#chat .last_mes');
  const face=up?g.querySelector('.ts-gs-face'):null;
  return {pill:up, portrait:up&&g.classList.contains('ts-gs-portrait'), seen:!!face&&face.offsetHeight>100&&face.naturalWidth>0,
    words:up?[...g.querySelectorAll('.ts-gs-text')].some(e=>e.offsetParent):false, state:up?g.dataset.state:null,
    hidden:document.querySelectorAll('#chat .mes[data-ts-waiting]').length, text:m?.querySelector('.mes_text')?.innerText.trim().slice(0,60)}})()"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args=['--no-sandbox'])
    p = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.route('**/api/backends/chat-completions/generate', lambda r: r.continue_(url='http://127.0.0.1:8100/g'))
    p.route('**/api/backends/chat-completions/status', lambda r: r.fulfill(status=200, content_type='application/json', body='{"data":[{"id":"gpt-4o"}]}'))
    p.goto('http://127.0.0.1:8000'); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3000)
    p.evaluate("""async()=>{const c=SillyTavern.getContext();await fetch('/api/secrets/write',{method:'POST',headers:c.getRequestHeaders(),body:JSON.stringify({key:'api_key_openai',value:'sk-test'})});}""")
    p.reload(); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_timeout(3500); p.keyboard.press('Escape')
    setv = """([i,v,e])=>{const x=document.querySelector(i);if(!x)return;if(x.type==='checkbox')x.checked=v;else x.value=v;x.dispatchEvent(new Event(e,{bubbles:true}))}"""
    for a in (['#main_api', 'openai', 'change'], ['#chat_completion_source', 'openai', 'change'], ['#reasoning_auto_parse', True, 'change']):
        p.evaluate(setv, a)
    p.wait_for_timeout(1500); p.evaluate("document.getElementById('api_button_openai')?.click()"); p.wait_for_timeout(2500)
    p.evaluate("SillyTavern.getContext().selectCharacterById('0',{switchMenu:false})"); p.wait_for_timeout(2500)
    errs.clear()  # horde errors at start-up (no internet in the sandbox)
    S = lambda: p.evaluate(STATE)
    def send(t):
        p.evaluate("t=>{const a=document.getElementById('send_textarea');a.value=t;a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('send_but').click()}", t)
    def finish():
        p.wait_for_function("getComputedStyle(document.getElementById('mes_stop')).display==='none'", timeout=40000); p.wait_for_timeout(1200)
    def waiting(name, s):
        check(f'{name}: portrait shown, no words', s['portrait'] and s['seen'] and not s['words'], s)
    def done(name):
        s = S(); check(f'{name}: portrait gone, nothing left hidden', not s['pill'] and s['hidden'] == 0 and 'Mock reply' in (s['text'] or ''), s)

    for stream in (True, False):
        p.evaluate(setv, ['#stream_toggle', stream, 'change']); p.wait_for_timeout(300)
        n = 'stream' if stream else 'no stream'
        send('hi'); p.wait_for_timeout(2000); s = S(); waiting(n, s); p.screenshot(path=f'{OUT}/portrait-{n[:2]}.png')
        if stream: check('stream: empty "..." bubble hidden', s['hidden'] == 1, s)
        finish(); done(n)

    p.evaluate(setv, ['#stream_toggle', True, 'change'])
    MODE['think'] = True; send('think first'); p.wait_for_timeout(6500); waiting('while the model thinks', S()); p.screenshot(path=f'{OUT}/portrait-think.png')
    finish(); done('after thinking'); MODE['think'] = False

    p.evaluate("document.querySelector('#chat .last_mes .swipe_right').click()"); p.wait_for_timeout(2000); waiting('new swipe', S()); finish(); done('new swipe')

    send('stop me'); p.wait_for_timeout(2000); p.evaluate("document.getElementById('mes_stop').click()"); p.wait_for_timeout(2500)
    s = S(); check('Stop: portrait gone, nothing left hidden', not s['pill'] and s['hidden'] == 0, s)

    p.evaluate("document.getElementById('option_continue').click()"); p.wait_for_timeout(1500); s = S()
    check('Continue keeps words and hides nothing', not s['portrait'] and s['hidden'] == 0, s); finish()

    MODE['fail'] = True; send('fail'); p.wait_for_timeout(6000); s = S()
    check('failure: words + Try again, no portrait', s['state'] == 'failed' and not s['portrait'] and s['words'] and s['hidden'] == 0, s); MODE['fail'] = False
    check('no page errors', not [e for e in errs if 'TavernShell' in e], errs[:3])
    b.close()
print(f'{fails} failed'); sys.exit(1 if fails else 0)
