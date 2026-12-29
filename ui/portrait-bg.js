// Character portrait background (ARCHITECTURE 5b).
// Own layer behind ST's chat. Never gets a shape/mask: avatar shapes are for avatars only.
import { setState } from '../core/state.js';
export function init(api) {
    if (!api.active) return;
    const { st, settings } = api;
    const POS = { top: 'center top', center: 'center' };
    let layer, img, curUrl = null, token = 0;

    function build() {
        layer = document.createElement('div');
        layer.id = 'ts-portrait-bg';
        layer.hidden = true;
        img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        const overlay = document.createElement('div');
        overlay.className = 'ts-portrait-overlay';
        layer.append(img, overlay);
        document.body.appendChild(layer);
    }

    // Keep the layer as tall as the tallest window seen (keyboard open = shorter window): the picture must not rescale.
    let maxH = 0, lastW = 0;
    function fit() {
        if (!layer) return;
        const w = window.innerWidth, h = window.innerHeight;
        if (Math.abs(w - lastW) > 80) maxH = 0; // rotated / different window: start again
        lastW = w; maxH = Math.max(maxH, h);
        layer.style.setProperty('--ts-pbg-h', maxH + 'px');
    }

    function applyPos() { if (img) img.style.objectPosition = POS[settings.portraitPos] || POS.top; }

    function show(on) {
        layer.hidden = !on;
        layer.classList.toggle('ts-visible', on);
        setState('portrait-on', on);
    }

    function refresh() {
        const t = ++token;
        if (!settings.portraitBg) { show(false); curUrl = null; return; }
        const url = st.getCharacter()?.fullUrl;
        if (!url) { show(false); curUrl = null; return; }
        applyPos();
        if (url === curUrl && layer.classList.contains('ts-visible')) return;
        const pre = new Image();
        pre.onload = () => {
            if (t !== token) return;
            curUrl = url;
            layer.classList.remove('ts-visible');
            img.src = url;
            layer.hidden = false;
            requestAnimationFrame(() => { if (t === token) show(true); });
        };
        pre.onerror = () => { if (t === token) { show(false); curUrl = null; } };
        // cache-bust on edit is handled by ST's own image cache headers
        pre.src = url;
    }

    function changed(key) {
        document.dispatchEvent(new CustomEvent('ts:settings-changed', { detail: { key } }));
    }

    function syncRow() {
        const t = document.getElementById('ts-portrait-toggle');
        const s = document.getElementById('ts-portrait-pos');
        if (t) t.checked = !!settings.portraitBg;
        if (s) s.value = settings.portraitPos === 'center' ? 'center' : 'top';
    }

    function buildRow() {
        const host = document.getElementById('Backgrounds');
        if (!host || document.getElementById('ts-portrait-row')) return;
        const row = document.createElement('div');
        row.id = 'ts-portrait-row';
        row.innerHTML = `
            <label class="ts-portrait-line">
                <input type="checkbox" id="ts-portrait-toggle">
                <span><i class="fa-solid fa-user-large"></i> Use character portrait as background</span>
            </label>
            <label class="ts-portrait-line">
                <span>Position</span>
                <select id="ts-portrait-pos">
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                </select>
            </label>`;
        const anchor = document.getElementById('bg_tabs');
        if (anchor && anchor.parentElement === host) host.insertBefore(row, anchor);
        else host.appendChild(row);
        row.querySelector('#ts-portrait-toggle').addEventListener('change', (e) => {
            settings.portraitBg = e.target.checked;
            api.save(); changed('portraitBg');
        });
        row.querySelector('#ts-portrait-pos').addEventListener('change', (e) => {
            settings.portraitPos = e.target.value;
            api.save(); changed('portraitPos');
        });
        syncRow();
    }

    function stBgVisibility() {
        document.body.classList.toggle('ts-portrait-active', !!settings.portraitBg);
    }

    function onSettings() { stBgVisibility(); syncRow(); applyPos(); refresh(); }

    function userPickedStBg() {
        if (!settings.portraitBg) return;
        settings.portraitBg = false;
        api.save(); changed('portraitBg');
    }

    build();
    fit();
    window.addEventListener('resize', fit, { passive: true });
    buildRow();
    stBgVisibility();
    applyPos();
    refresh();

    document.addEventListener('ts:settings-changed', (e) => {
        const k = e.detail?.key;
        if (!k || k === 'portraitBg' || k === 'portraitPos') onSettings();
    });
    st.on('CHAT_CHANGED', () => setTimeout(refresh, 80));
    st.on('CHARACTER_EDITED', () => { curUrl = null; refresh(); });
    st.on('FORCE_SET_BACKGROUND', userPickedStBg);
    // ST tiles are re-rendered; delegate from the stable container.
    document.addEventListener('click', (e) => {
        if (e.target.closest?.('#bg_menu_content .bg_example, #bg_custom_content .bg_example')) userPickedStBg();
    }, true);
}
