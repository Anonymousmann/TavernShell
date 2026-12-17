// Rain / snow over the chat background (owner 2026-12-08). Off by default; setting `weather`: off | rain | snow | auto.
// Design and first code by ChatGPT (owner's request), reviewed and trimmed here.
// Speed: ≤ 28 particles, Web Animations on transform/opacity only, paused + display:none outside a chat,
// in a hidden tab or with reduced motion. Layer sits above the portrait background (z 0) and below the chat (#sheld z 30).
const COUNTS = { rain: { far: 10, near: 12 }, snow: { far: 12, near: 16 } };
const RAIN_RE = /^(rain|storm|drizzl|downpour|thunder)/;
const WORDS_RE = /\b(rain\w*|storm\w*|drizzl\w*|downpour\w*|thunder\w*|snow\w*|blizzard\w*|frost\w*)\b/gi;

export function init(api) {
    if (!api?.active) return;
    let layer = null, mode = null, fadeTimer = 0;
    const anims = [];
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

    const inChat = () => { try { return !!api.st.inChat(); } catch { return false; } };
    // Auto: the LAST weather word in the newest AI message wins.
    const fromText = () => {
        const text = document.querySelector('#chat .last_mes .mes_text')?.textContent || '';
        let m, found = null;
        WORDS_RE.lastIndex = 0;
        while ((m = WORDS_RE.exec(text))) found = RAIN_RE.test(m[0].toLowerCase()) ? 'rain' : 'snow';
        return found;
    };
    const wanted = () => {
        const s = api.settings?.weather;
        return s === 'rain' || s === 'snow' ? s : s === 'auto' ? fromText() : null;
    };

    function ensureLayer() {
        if (layer) return;
        layer = document.createElement('div');
        layer.id = 'ts-weather';
        layer.setAttribute('aria-hidden', 'true');
        layer.style.display = 'none';
        document.body.appendChild(layer);
    }

    function particleAnim(node, type, far) {
        const r = Math.random;
        if (type === 'rain') {
            const dur = far ? 9500 + r() * 2200 : 5200 + r() * 1800;
            const dx = 24 + r() * 34, ang = -10 - r() * 6, op = 0.32;
            const t = (x, y) => `translate3d(${x}px, ${y}, 0) rotate(${ang}deg)`;
            return node.animate([
                { transform: t(0, '0px'), opacity: 0, offset: 0 },
                { transform: t(dx * 0.08, '10dvh'), opacity: op, offset: 0.08 },
                { transform: t(dx * 0.9, '103dvh'), opacity: op, offset: 0.9 },
                { transform: t(dx, '115dvh'), opacity: 0, offset: 1 },
            ], { duration: dur, iterations: Infinity, delay: -r() * dur, easing: 'linear' });
        }
        const dur = far ? 16000 + r() * 5000 : 9500 + r() * 3500;
        const sway = -9 + r() * 18, drift = -18 + r() * 36, op = 0.54;
        return node.animate([
            { transform: 'translate3d(0, 0px, 0)', opacity: 0, offset: 0 },
            { transform: 'translate3d(0, 12dvh, 0)', opacity: op, offset: 0.12 },
            { transform: `translate3d(${sway}px, 55dvh, 0)`, opacity: op, offset: 0.55 },
            { transform: `translate3d(${drift}px, 112dvh, 0)`, opacity: 0, offset: 1 },
        ], { duration: dur, iterations: Infinity, delay: -r() * dur, easing: 'linear' });
    }

    function build(next) {
        for (const a of anims) a.cancel();
        anims.length = 0;
        layer.replaceChildren();
        layer.dataset.weather = next;
        for (const depth of ['far', 'near']) {
            const g = document.createElement('div');
            g.className = `ts-weather__group ts-weather__group--${depth}`;
            for (let i = 0; i < COUNTS[next][depth]; i++) {
                const p = document.createElement('span');
                p.className = next === 'rain' ? 'ts-weather__drop' : 'ts-weather__flake';
                p.style.left = `${Math.random() * 100}%`;
                if (next === 'rain') p.style.setProperty('--ts-weather-length', `${18 + Math.random() * 16}px`);
                else p.style.setProperty('--ts-weather-size', `${2 + Math.random() * 2}px`);
                g.appendChild(p);
                anims.push(particleAnim(p, next, depth === 'far'));
            }
            layer.appendChild(g);
        }
        mode = next;
    }

    function hide(fade) {
        clearTimeout(fadeTimer);
        if (!layer || layer.style.display === 'none') return;
        const done = () => { layer.style.display = 'none'; for (const a of anims) a.pause(); };
        if (!fade) { layer.style.opacity = '0'; done(); return; }
        layer.classList.add('ts-weather--out');
        layer.style.opacity = '0';
        fadeTimer = setTimeout(done, 260);
    }

    function show() {
        clearTimeout(fadeTimer);
        layer.classList.remove('ts-weather--out');
        if (layer.style.display === 'none') {
            layer.style.opacity = '0';
            layer.style.display = 'block';
            void layer.offsetWidth; // start the 400 ms fade from 0
        }
        for (const a of anims) a.play();
        layer.style.opacity = '1';
    }

    function sync() {
        if (document.hidden || !inChat() || motion?.matches) { hide(false); return; }
        const next = wanted();
        if (!next) { hide(true); return; }
        ensureLayer();
        if (next !== mode) build(next);
        show();
    }

    api.st.on('CHAT_CHANGED', sync);
    api.st.on('MESSAGE_RECEIVED', sync);
    document.addEventListener('ts:settings-changed', (e) => { if (e.detail?.key === 'weather') sync(); });
    document.addEventListener('visibilitychange', sync);
    motion?.addEventListener?.('change', sync);
    sync();
}
