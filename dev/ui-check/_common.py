"""Shared helpers for the TavernShell UI check suite (dev only, never loaded by the extension)."""
import json, os, re, subprocess, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))

# Panels the "Panel kit" covers: name -> (drawer button id, drawer-content id)
PANELS = {
    'user':        ('user-settings-button',        'user-settings-block'),
    'extensions':  ('extensions-settings-button',  'rm_extensions_block'),
    'ai':          ('ai-config-button',            'left-nav-panel'),
    'advanced':    ('advanced-formatting-button',  'AdvancedFormatting'),
    'persona':     ('persona-management-button',   'PersonaManagement'),
    'worldinfo':   ('WI-SP-button',                'WorldInfo'),
    'api':         ('sys-settings-button',         'rm_api_block'),
    'backgrounds': ('backgrounds-button',          'Backgrounds'),
}


def find_st_public(arg=None):
    """Return the folder that holds ST's index.html. Accepts the clone root or its public/ folder."""
    guesses = [arg] if arg else []
    guesses += [os.environ.get('ST_PUBLIC'),
                os.path.join(REPO, '..', 'st', 'public'),
                os.path.join(REPO, '..', 'SillyTavern', 'public'),
                os.path.join(REPO, 'dev', 'ui-check', 'SillyTavern', 'public'),
                os.path.join(os.getcwd(), 'SillyTavern', 'public'),
                os.path.join(os.getcwd(), 'public')]
    for g in guesses:
        if not g:
            continue
        for cand in (g, os.path.join(g, 'public')):
            if os.path.exists(os.path.join(cand, 'index.html')):
                return os.path.abspath(cand)
    raise SystemExit('Cannot find SillyTavern/public/index.html. Pass the path: python3 dev/ui-check/check.py --st /path/to/SillyTavern')


def node_json(js_file, expr):
    """Import an ES module of the repo with node (via a temp .mjs copy) and print JSON of `expr`."""
    with tempfile.TemporaryDirectory() as d:
        mjs = os.path.join(d, 'm.mjs')
        with open(js_file, encoding='utf8') as f, open(mjs, 'w', encoding='utf8') as o:
            o.write(f.read())
        run = os.path.join(d, 'run.mjs')
        with open(run, 'w') as o:
            o.write(f'import * as M from "./m.mjs"; console.log(JSON.stringify({expr}));')
        return json.loads(subprocess.check_output(['node', run], text=True))


def load_tokens():
    """Default value of every colour/size token (name -> value), read from core/tokens.js."""
    toks = node_json(os.path.join(REPO, 'core', 'tokens.js'), 'M.TOKENS')
    return {k: v[1] for k, v in toks.items() if v[0] in ('color', 'size') and v[1] != ''}


def load_presets():
    """List of {name, mode, tokens} from themes/presets.js, merged over the defaults."""
    defaults = load_tokens()
    out = []
    for p in node_json(os.path.join(REPO, 'themes', 'presets.js'), 'M.PRESETS'):
        t = dict(defaults)
        t.update({k: v for k, v in p['tokens'].items() if k in defaults or k.endswith('-to')})
        # Mirrors the engine: an unset gradient end stop equals this theme's own base colour.
        for base in ('chat-bg', 'bot-bubble', 'user-bubble', 'send-bg', 'topbar-bg', 'accent'):
            t.setdefault(base + '-to', t[base])
        out.append({'name': p['name'], 'mode': p.get('mode', 'dark'), 'tokens': t})
    return out


def module_order():
    """ui/*.css in the order the extension loads them: base.css, then MODULES order, then the rest."""
    idx = open(os.path.join(REPO, 'index.js'), encoding='utf8').read()
    order = ['base'] + [m for m in re.findall(r"'ui/([\w-]+)\.js'", idx)]
    have = sorted(f[:-4] for f in os.listdir(os.path.join(REPO, 'ui')) if f.endswith('.css'))
    seq = [m for m in order if m in have] + [m for m in have if m not in order]
    return [os.path.join(REPO, 'ui', m + '.css') for m in seq]
