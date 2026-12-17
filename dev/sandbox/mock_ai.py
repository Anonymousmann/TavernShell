# Slow fake AI for dev/sandbox/bg_reply.py: python3 mock_ai.py 8   (answers after 8 s on :8100)
import json, time, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
D=float(sys.argv[1]) if len(sys.argv)>1 else 8
class H(BaseHTTPRequestHandler):
    def _c(self):
        self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Headers','*'); self.send_header('Access-Control-Allow-Methods','*')
    def do_OPTIONS(self): self.send_response(204); self._c(); self.end_headers()
    def do_POST(self):
        n=int(self.headers.get('content-length',0)); self.rfile.read(n); time.sleep(D)
        b=json.dumps({"choices":[{"message":{"role":"assistant","content":"Mock reply landed."},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":9}}).encode()
        self.send_response(200); self._c(); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self,*a): pass
ThreadingHTTPServer(('127.0.0.1',8100),H).serve_forever()
