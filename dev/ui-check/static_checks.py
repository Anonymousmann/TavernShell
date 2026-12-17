"""Check 7: rule hygiene. Static, no browser. Returns a list of (level, rule, where, message); level is FAIL or WARN."""
import glob, os, re, subprocess
from _common import REPO

OK_PROPS = {'transform', 'opacity', 'background-color', 'color', 'border-color', 'none'}
# Owner exception 2026-11-21 (AGENTS rule 8): folding sections may animate height. Only inside these fold rules.
FOLD_PROPS = {'height', 'block-size', 'content-visibility', 'border-radius'}
FOLD_SEL = re.compile(r'details-content|inline-drawer|ts-th-fold')


def strip_comments(s):
    return re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), s, flags=re.S)


def parse_css(src):
    """Yield (line, selector_text, body, at_rule_stack). Very small parser: nested @media/@supports, @keyframes kept as one."""
    src = strip_comments(src)
    out = []

    def walk(start, end, stack):
        i = start
        while i < end:
            j = i
            while j < end and src[j] not in '{;':
                j += 1
            if j >= end:
                break
            head = src[i:j].strip()
            if src[j] == ';':
                i = j + 1
                continue
            depth, k = 1, j + 1
            while k < end and depth:
                depth += (src[k] == '{') - (src[k] == '}')
                k += 1
            body = src[j + 1:k - 1]
            line = src.count('\n', 0, i + (len(src[i:j]) - len(src[i:j].lstrip()))) + 1
            if head.startswith('@'):
                name = head.split()[0]
                if name in ('@media', '@supports', '@layer', '@container'):
                    walk(j + 1, k - 1, stack + [head])
                else:
                    out.append((line, head, body, stack))
            else:
                out.append((line, head, body, stack))
            i = k

    walk(0, len(src), [])
    return out


def split_top(sel):
    parts, depth, cur = [], 0, ''
    for ch in sel:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur.strip()); cur = ''
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    return parts


def allowed(allow, rule, where, text):
    for e in allow.get('static', []):
        if e['rule'] == rule and e.get('file', '*') in ('*', os.path.basename(where.split(':')[0])) and e.get('match', '') in text:
            e['_hits'] = e.get('_hits', 0) + 1
            return e
    return None


def run(allow, st_ids):
    res = []

    def emit(level, rule, where, msg, text=''):
        a = allowed(allow, rule, where, text or msg)
        if a:
            res.append(('ALLOWED', rule, where, msg + '  [allowed: ' + a['reason'] + ']'))
        else:
            res.append((level, rule, where, msg))

    css_files = sorted(glob.glob(os.path.join(REPO, 'ui', '*.css')))
    for f in css_files:
        rel = os.path.relpath(f, REPO)
        src = open(f, encoding='utf8').read()
        for line, head, body, stack in parse_css(src):
            where = f'{rel}:{line}'
            if head.startswith('@keyframes') or head.startswith('@-webkit-keyframes'):
                emit('FAIL', '7b-keyframes', where, f'{head} (keyframes need an allow-list entry; AGENTS rule 8)', head)
                continue
            if head.startswith('@'):
                continue
            # 7a every selector starts with body.ts-on
            for s in split_top(head):
                if not s.startswith('body.ts-on'):
                    emit('FAIL', '7a-selector', where, f'selector does not start with body.ts-on: {s[:90]}', s)
            # 7c hex colours (only in CSS values, not in selectors)
            for m in ([] if rel.endswith('classic.css') else re.finditer(r'#[0-9a-fA-F]{3,8}\b', body)):
                emit('FAIL', '7c-hex', where, f'hex colour {m.group(0)} outside tokens.js/presets.js/classic.css', m.group(0))
            # 7d transitions / animations
            for m in re.finditer(r'(?<![\w-])(transition(?:-property)?|animation(?:-name)?)\s*:\s*([^;}]+)', body):
                prop, val = m.group(1), m.group(2)
                if prop.startswith('animation'):
                    emit('WARN', '7d-motion', where, f'animation used: {val.strip()[:60]}', val)
                    continue
                if prop == 'transition-property':
                    names = [x.strip() for x in val.split(',')]
                else:
                    # split on top-level commas, first token of each item is the property
                    items = split_top(val)
                    names = [it.split()[0] if it.split() else '' for it in items]
                if 'allow-discrete' in val:
                    names = [n for n in names if n not in ('display', 'overlay', 'visibility')]
                if FOLD_SEL.search(head):
                    names = [n for n in names if n not in FOLD_PROPS]
                for n in names:
                    if n and n not in OK_PROPS and not n.startswith('var('):
                        emit('WARN', '7d-motion', where, f'transition on "{n}" (only transform/opacity/background-color/color/border-color)', n)
    # 7e JS must not touch ST ids
    js_files = [p for p in glob.glob(os.path.join(REPO, '**', '*.js'), recursive=True)
                if '/dev/' not in p and '/node_modules/' not in p and not p.endswith(('core/adapter.js', 'core/adapter-tags.js'))]
    for f in sorted(js_files):
        rel = os.path.relpath(f, REPO)
        for n, line in enumerate(open(f, encoding='utf8').read().split('\n'), 1):
            code = re.sub(r'^\s*//.*$', '', line)
            if 'getElementById(' in code:
                emit('WARN', '7e-st-ids', f'{rel}:{n}', 'getElementById( outside core/adapter.js', code)
            for m in re.finditer(r'''['"`][^'"`\n]*#([A-Za-z][\w-]*)''', code):
                if m.group(1) in st_ids and not m.group(1).startswith('ts-'):
                    emit('WARN', '7e-st-ids', f'{rel}:{n}', f'ST element id #{m.group(1)} outside core/adapter.js', m.group(1))
    # 7f manifest version vs git
    try:
        import json
        cur = json.load(open(os.path.join(REPO, 'manifest.json')))['version']
        git = lambda *a: subprocess.check_output(['git', '-C', REPO, *a], text=True, stderr=subprocess.DEVNULL).strip()
        git('rev-parse', '--git-dir')
        ver = lambda v: tuple(int(x) for x in re.findall(r'\d+', v)[:4])
        try:
            tag = git('describe', '--tags', '--abbrev=0')
            base, src_name = tag.lstrip('v'), f'tag {tag}'
            dirty = True
        except subprocess.CalledProcessError:
            base = json.loads(git('show', 'HEAD:manifest.json'))['version']
            src_name = 'HEAD'
            dirty = bool([l for l in git('status', '--porcelain').split('\n')
                          if l and not re.search(r'(^|\s)(dev/|.*\.md$)', l[3:])])
        if dirty and ver(cur) <= ver(base):
            emit('FAIL', '7f-version', 'manifest.json', f'version {cur} is not greater than {src_name} version {base} (bump it for every release)')
        else:
            res.append(('INFO', '7f-version', 'manifest.json', f'version {cur} vs {src_name} {base}'))
    except Exception as e:  # no git, no manifest: skip
        res.append(('INFO', '7f-version', 'manifest.json', f'skipped ({type(e).__name__})'))
    return res
