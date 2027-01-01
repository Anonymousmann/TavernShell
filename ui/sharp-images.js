// Sharp character pictures without slowing the phone.
// ST shows 96×144 thumbnails, which look blurry on big cards. For each picture we make ONE high-quality WebP copy at
// the size it is actually shown (cards 480×640, character page 900×1200), in the browser, from the full-size original,
// and keep it in the browser's Cache Storage. Next time it loads instantly (small file, no re-work).
// - Never upscales: a small original is kept at its own size (still re-encoded as WebP, quality 0.9).
// - Only pictures on or near the screen are done, two at a time, so scrolling stays smooth.
// - Already-made copies are used at once (no queue); new ones are made two at a time.
// - When the phone is idle, copies for every character are made ahead of time, so opening the list or a
//   character page shows sharp pictures straight away (v0.1.34, owner: "fixes itself late, not smoothly").
// - The swap waits until the sharp picture is decoded, so it never flashes empty; the character page picture
//   fades in once (it stays hidden for at most 700 ms while its copy loads).

const CACHE = 'ts-sharp-v1';
const SIZES = { card: [480, 640], page: [900, 1200] };
const QUALITY = 0.9;

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    if (typeof createImageBitmap !== 'function') return; // old browser: keep ST's thumbnails
    // Cache Storage only exists on https or localhost. The laptop opens the phone's SillyTavern over plain http (home Wi-Fi),
    // where `caches` is missing: the copies went unmade and the soft thumbnails stayed (owner 2027-01-01). Use IndexedDB there.
    const caches_ = window.caches || idbCaches();

    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); // false = reading SillyTavern over a network link
    const queue = [];
    let running = 0;
    const pending = new Map(); // key -> Promise<Blob|null>

    const keyOf = (file, kind, version) => `/ts-sharp/${kind}/${encodeURIComponent(file)}?v=${encodeURIComponent(version || '')}`;
    let cacheP = null;
    const openCache = () => (cacheP ||= caches_.open(CACHE));
    async function cached(file, kind, version) {
        const hit = await (await openCache()).match(keyOf(file, kind, version));
        return hit ? hit.blob() : null;
    }

    // Which copies exist, by name only. (The idle job used to read every saved picture from storage just to see that it was there.)
    const plain = (key) => { const u = new URL(key, location.origin); return u.pathname + u.search; };
    async function savedKeys() { return new Set((await (await openCache()).keys()).map((r) => plain(r.url))); }

    // Image work runs in a worker (ui/sharp-worker.js) so the page never stutters; main thread only as a fallback.
    let worker = null, seq = 0;
    const waiting = new Map();
    try {
        worker = new Worker(new URL('./sharp-worker.js', import.meta.url));
        worker.onmessage = (e) => { const j = waiting.get(e.data.id); if (j) { waiting.delete(e.data.id); e.data.blob ? j.ok(e.data.blob) : j.bad(new Error(e.data.error)); } };
        worker.onerror = () => { worker = null; waiting.forEach((j) => j.bad(new Error('worker stopped'))); waiting.clear(); };
    } catch { worker = null; }
    async function encode(url, w, h) {
        if (worker) return new Promise((ok, bad) => { const id = ++seq; waiting.set(id, { ok, bad }); worker.postMessage({ id, url, w, h, q: QUALITY }); });
        const res = await fetch(url);
        if (!res.ok) return null;
        const bmp = await createImageBitmap(await res.blob());
        const scale = Math.min(1, w / bmp.width, h / bmp.height);
        const cw = Math.max(1, Math.round(bmp.width * scale)), ch = Math.max(1, Math.round(bmp.height * scale));
        const canvas = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, 0, 0, cw, ch); bmp.close?.();
        return new Promise((r) => canvas.toBlob(r, 'image/webp', QUALITY));
    }

    async function sharpBlob(file, kind, version) {
        const [w, h] = SIZES[kind];
        const key = keyOf(file, kind, version);
        if (pending.has(key)) return pending.get(key);
        const job = (async () => {
            const cache = await openCache();
            const hit = await cache.match(key);
            if (hit) return hit.blob();
            const out = await encode(st.avatarFullUrl(file), w, h);
            if (!out) return null;
            await cache.put(key, new Response(out, { headers: { 'Content-Type': out.type } })).catch(() => {});
            return out;
        })().catch((err) => { console.warn('[TavernShell] sharp picture failed', file, err); return null; })
            .finally(() => pending.delete(key));
        pending.set(key, job);
        return job;
    }

    function pump() {
        while (running < (local ? 2 : 4) && queue.length) {
            const { img, kind } = queue.shift();
            running++;
            upgrade(img, kind).finally(() => { running--; delete img.dataset.tsQueued; pump(); });
        }
    }

    async function upgrade(img, kind) {
        const thumb = img.getAttribute('src');
        const file = st.avatarFileFromThumb(thumb);
        if (!file || !img.isConnected) return;
        const version = new URLSearchParams(thumb.split('?')[1] || '').get('t') || '';
        const blob = await sharpBlob(file, kind, version);
        if (!blob || img.getAttribute('src') !== thumb) return; // ST changed the picture meanwhile
        await swapIn(img, thumb, blob);
    }

    async function showOriginal(img, thumb, file, expect = thumb) {
        const url = st.avatarFullUrl(file);
        try { const pre = new Image(); pre.src = url; await pre.decode(); } catch { /* swap anyway */ }
        if (img.getAttribute('src') !== expect) return;
        img.dataset.tsSharp = thumb;
        img.setAttribute('src', url);
        img.classList.remove('ts-sharp-wait');
        delete img.dataset.tsQueued; // ST may set the same thumbnail again later (reopening a character)
    }

    async function swapIn(img, thumb, blob) {
        const url = URL.createObjectURL(blob);
        try { const pre = new Image(); pre.src = url; await pre.decode(); } catch { /* swap anyway */ }
        if (img.getAttribute('src') !== thumb) { URL.revokeObjectURL(url); return; }
        img.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
        img.dataset.tsSharp = thumb;
        img.setAttribute('src', url);
        img.classList.remove('ts-sharp-wait');
        delete img.dataset.tsQueued; // ST may set the same thumbnail again later (reopening a character)
    }

    const want = async (img, kind) => {
        const thumb = img.getAttribute('src');
        if (img.dataset.tsQueued === thumb) return;
        const file = st.avatarFileFromThumb(thumb);
        if (!file) return;
        img.dataset.tsQueued = thumb;
        const version = new URLSearchParams(thumb.split('?')[1] || '').get('t') || '';
        const hit = await cached(file, kind, version).catch(() => null);
        if (hit) { swapIn(img, thumb, hit); return; }
        if (kind === 'page') {
            // One big picture: show the full-size original right away (local, fast), make the WebP copy for next time.
            // Over a network link the original takes a while: if the card copy already exists, show that meanwhile (sharper than ST's thumbnail).
            const card = await cached(file, 'card', version).catch(() => null);
            let expect = thumb;
            if (card) { await swapIn(img, thumb, card); expect = img.getAttribute('src'); }
            showOriginal(img, thumb, file, expect);
            sharpBlob(file, kind, version);
            return;
        }
        queue.push({ img, kind });
        pump();
    };

    // Cards: only when on (or near) the screen.
    const seen = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (!e.isIntersecting) continue;
            seen.unobserve(e.target);
            want(e.target, 'card');
        }
    }, { rootMargin: '300px 0px' });

    const list = st.charListEl();
    const scanList = () => list?.querySelectorAll('.character_select .avatar img').forEach((img) => {
        if (img.dataset.tsWatched === img.getAttribute('src')) return;
        img.dataset.tsWatched = img.getAttribute('src');
        seen.observe(img);
    });
    if (list) {
        let queued = false;
        new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; scanList(); });
        }).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
        scanList();
    }

    // Home favourites (built by ui/home.js, which sends ts:sharp-scan after each build).
    const scanFavs = () => requestAnimationFrame(() => {
        document.querySelectorAll('.ts-fav-pic img').forEach((img) => {
            if (img.dataset.tsWatched === img.getAttribute('src')) return;
            img.dataset.tsWatched = img.getAttribute('src');
            seen.observe(img);
        });
    });
    document.addEventListener('ts:sharp-scan', scanFavs);
    scanFavs();

    // Character page picture.
    const pic = st.profilePictureEl();
    if (pic) {
        const fix = () => {
            if (!st.avatarFileFromThumb(pic.getAttribute('src'))) return;
            pic.classList.add('ts-sharp-wait');
            setTimeout(() => pic.classList.remove('ts-sharp-wait'), 700); // never stay hidden
            want(pic, 'page');
        };
        new MutationObserver(fix).observe(pic, { attributes: true, attributeFilter: ['src'] });
        fix();
    }

    // Idle pre-warm: make the card copies (then the page copies) for every character, one at a time,
    // only while the phone has nothing else to do and the page is visible.
    const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 200));
    const work = [];
    let stepping = false; // one idle job at a time, however often a character is edited
    const prewarm = async () => {
        let files = [], saved;
        try { files = st.allAvatarFiles(); saved = await savedKeys(); } catch { return; }
        work.length = 0;
        const wanted = new Set();
        for (const kind of (innerWidth > 1000 ? ['card'] : ['card', 'page'])) for (const f of files) {
            const key = plain(keyOf(f, kind, ''));
            wanted.add(key);
            if (!saved.has(key)) work.push([f, kind]);
        }
        // Copies of characters that were deleted only take up space.
        if (files.length) for (const key of saved) if (!wanted.has(key.replace(/\?v=.*$/, '?v='))) (await openCache()).delete(key).catch(() => {});
        if (work.length && !stepping) { stepping = true; idle(step, { timeout: 4000 }); }
    };
    let lastTouch = 0;
    for (const t of ['pointerdown', 'scroll', 'keydown']) addEventListener(t, () => { lastTouch = performance.now(); }, { capture: true, passive: true });
    async function step(deadline) {
        if (document.hidden || running || performance.now() - lastTouch < 2000) { setTimeout(() => idle(step, { timeout: 4000 }), 1500); return; }
        if (work.length && deadline.timeRemaining() > 4) {
            const [f, kind] = work.shift();
            await sharpBlob(f, kind, ''); // one new copy per idle slot keeps scrolling and typing smooth
        }
        if (work.length) setTimeout(() => idle(step, { timeout: 4000 }), 250); else stepping = false;
    }
    // Not over a network link: a laptop reading the phone's SillyTavern would pull every full-size original across Wi-Fi.
    // There copies are made only for pictures that are shown, once (they are kept in IndexedDB).
    if (local) setTimeout(prewarm, 5000);
    try { if (local) st.on('CHARACTER_EDITED', () => setTimeout(prewarm, 3000)); } catch { /* optional */ }
}

/** The small part of Cache Storage this module uses (open, match, put, keys, delete), kept in IndexedDB. */
function idbCaches() {
    const db = new Promise((ok, bad) => {
        const r = indexedDB.open('ts-sharp', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('c');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => bad(r.error);
    });
    const run = async (mode, fn) => {
        const d = await db;
        return new Promise((ok, bad) => {
            const st = d.transaction('c', mode).objectStore('c');
            const q = fn(st);
            q.onsuccess = () => ok(q.result);
            q.onerror = () => bad(q.error);
        });
    };
    const cache = {
        match: async (key) => { const b = await run('readonly', (s) => s.get(String(key))); return b ? { blob: async () => b } : undefined; },
        put: async (key, res) => { const b = await res.blob(); await run('readwrite', (s) => s.put(b, String(key))); },
        keys: async () => (await run('readonly', (s) => s.getAllKeys())).map((k) => ({ url: new URL(k, location.origin).href })),
        delete: async (key) => { await run('readwrite', (s) => s.delete(String(key))); },
    };
    return { open: async () => cache };
}
