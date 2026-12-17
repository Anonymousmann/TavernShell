// Scrollbars: ST's own bars are hidden (they took space and squeezed the page). While something scrolls,
// a thin bar floats on top of its right edge, then fades out. Nothing is resized.

export function init(api) {
    if (!api.active) return;
    const thumb = document.createElement('div');
    thumb.className = 'ts-scroll-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    document.body.append(thumb);

    let target = null, raf = 0, hideTimer = 0;
    const isPage = (el) => el === document || el === document.documentElement || el === document.body;

    function draw() {
        raf = 0;
        const el = target;
        if (!el) return;
        const page = isPage(el);
        const sh = page ? document.documentElement.scrollHeight : el.scrollHeight;
        const ch = page ? innerHeight : el.clientHeight;
        if (sh <= ch + 2) return;
        const r = page ? { top: 0, right: innerWidth, height: innerHeight } : el.getBoundingClientRect();
        const pos = page ? scrollY : el.scrollTop;
        const h = Math.max(28, (r.height * ch) / sh);
        const top = r.top + (r.height - h) * Math.min(1, Math.max(0, pos / (sh - ch)));
        thumb.style.height = `${h}px`;
        thumb.style.transform = `translate(${r.right - 6}px, ${top}px)`;
        thumb.classList.add('is-on');
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => thumb.classList.remove('is-on'), 700);
    }

    document.addEventListener('scroll', (e) => {
        const el = e.target;
        // Sideways-only rows (favourites, tag chips) don't get a bar.
        if (el.nodeType === 1 && !isPage(el) && el.scrollHeight <= el.clientHeight + 2) return;
        target = el;
        if (!raf) raf = requestAnimationFrame(draw);
    }, { capture: true, passive: true });
}
