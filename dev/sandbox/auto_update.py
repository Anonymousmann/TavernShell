"""Self-update (ui/auto-update.js) against a real git remote made here. Replaces the sandbox's TavernShell link while it runs.
Usage: python3 auto_update.py [url]"""
import json, os, shutil, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
LINK = os.path.expanduser(os.environ.get('TS_ST', '~/sandbox-st')) + '/data/default-user/extensions/TavernShell'
T = tempfile.mkdtemp(); old = os.readlink(LINK)
def git(d, *a): subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', *a], cwd=d, check=True, capture_output=True)
src, bare, inst = f'{T}/src', f'{T}/remote.git', f'{T}/inst'
shutil.copytree(REPO, src, ignore=shutil.ignore_patterns('.git')); git(src, 'init', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-m', 'a')
git(T, 'clone', '--bare', src, bare); git(T, 'clone', bare, inst); git(src, 'remote', 'add', 'origin', bare)
def release(v):
    f = f'{src}/manifest.json'; m = json.load(open(f)); m['version'] = v; json.dump(m, open(f, 'w')); git(src, 'commit', '-am', v); git(src, 'push', 'origin', 'main')
bad = 0
def ok(n, c, i=''):
    global bad; bad += not c; print('PASS' if c else 'FAIL', n, i, flush=True)
os.remove(LINK); os.symlink(inst, LINK)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        p = b.new_context(viewport={'width': 1366, 'height': 768}).new_page(); loads = []
        p.on('load', lambda _: loads.append(1))
        def start():
            p.goto(URL); p.wait_for_selector('body.ts-on', state='attached', timeout=60000); p.wait_for_selector('#chat .welcomePanel', state='attached', timeout=20000); loads.clear()
        ver = lambda: p.evaluate("fetch('/scripts/extensions/third-party/TavernShell/manifest.json',{cache:'no-store'}).then(r=>r.json()).then(m=>m.version)")
        start(); p.wait_for_timeout(9000); ok('nothing new: no reload', not loads)
        release('90.0.1'); start(); p.wait_for_timeout(12000); ok('on home: updates and restarts by itself', len(loads) == 1 and ver() == '90.0.1', f'{len(loads)} reloads, {ver()}')
        p.wait_for_timeout(7000); ok('restarts only once', len(loads) == 1)
        release('90.0.2'); start(); p.evaluate("SillyTavern.getContext().selectCharacterById(2)"); p.wait_for_timeout(2000); p.fill('#send_textarea', 'half a message'); p.wait_for_timeout(8000)
        ok('in a chat: files updated, page left alone', not loads and ver() == '90.0.2', ver())
        ok('in a chat: a note says so', 'is ready' in (p.text_content('#toast-container') or '')); p.screenshot(path='/tmp/ts-update-note.png')
        ok('the draft is untouched', p.input_value('#send_textarea') == 'half a message')
        p.fill('#send_textarea', ''); p.click('#ts-dock [data-go="home"]'); p.wait_for_timeout(6500); ok('back on home: restarts', len(loads) == 1, f'{len(loads)}')
finally:
    os.remove(LINK); os.symlink(old, LINK); shutil.rmtree(T)
sys.exit(bool(bad))
