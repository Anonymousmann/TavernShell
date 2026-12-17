// Worker for ui/sharp-images.js: downloads a full-size picture and makes the WebP copy OFF the main thread,
// so scrolling, typing and panel animations never wait for image work. (Not a module in index.js's list.)
self.onmessage = async (e) => {
    const { id, url, w, h, q } = e.data;
    try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bmp = await createImageBitmap(await res.blob());
        const scale = Math.min(1, w / bmp.width, h / bmp.height); // never upscale
        const cw = Math.max(1, Math.round(bmp.width * scale));
        const ch = Math.max(1, Math.round(bmp.height * scale));
        const canvas = new OffscreenCanvas(cw, ch);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, 0, 0, cw, ch);
        bmp.close();
        const blob = await canvas.convertToBlob({ type: 'image/webp', quality: q });
        self.postMessage({ id, blob });
    } catch (err) {
        self.postMessage({ id, error: String(err?.message || err) });
    }
};
