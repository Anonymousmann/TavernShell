// Reply styles (v0.3.5, owner 2026-12-08): Creative / Balanced / Precise / Roleplay buttons at the top of
// AI response settings. One tap moves SillyTavern's own sliders (so ST saves them and presets keep working).
// Original + Halo skins; Studio has the same buttons under its ring dial (ui/rings.js, same values).
// Also fades the sliders ST shows but never sends to the current AI service (adapter samplersNotSent).
import { PRESETS, ORDER, currentPreset, applyPreset } from '../core/sampler-presets.js';

let api = null, root = null, timer = 0, unsent = [];

function build() {
    root = document.createElement('section');
    root.className = 'ts-rs';
    root.setAttribute('aria-label', 'Reply style');
    root.innerHTML = `<div class="ts-rs-head"><span class="ts-rs-t">Reply style</span><span class="ts-rs-now"></span></div>
<div class="ts-rs-row" role="group" aria-label="Reply style">${ORDER.map((k) => `<button type="button" class="ts-rs-b" data-p="${k}" aria-pressed="false"><i class="fa-solid ${PRESETS[k].icon}" aria-hidden="true"></i><span>${PRESETS[k].name}</span></button>`).join('')}</div>
<p class="ts-rs-hint"></p>`;
    root.querySelector('.ts-rs-row').addEventListener('click', (e) => {
        const b = e.target.closest('.ts-rs-b');
        if (!b) return;
        const moved = applyPreset(api.st, b.dataset.p);
        bump(moved);
        refresh();
    });
}

// Changed value pills give a short pulse so you can see what the style touched.
function bump(els) {
    for (const el of els) {
        const pill = el.parentElement?.querySelector('.neo-range-input') || el.closest('.range-block')?.querySelector('.range-block-counter input');
        if (!pill) continue;
        pill.classList.remove('ts-rs-bump');
        void pill.offsetWidth;
        pill.classList.add('ts-rs-bump');
        setTimeout(() => pill.classList.remove('ts-rs-bump'), 420);
    }
}

function refresh() {
    clearTimeout(timer);
    timer = 0;
    // Sliders this AI service never receives: faded, with a "Not sent" tag (CSS).
    const now = api.st.samplersNotSent();
    for (const el of unsent) if (!now.includes(el)) el.parentElement?.classList.remove('ts-sl-unsent');
    for (const el of now) el.parentElement?.classList.add('ts-sl-unsent');
    unsent = now;
    if (!root?.isConnected) return;
    const has = ORDER.length && api.st.samplerInput('temp');
    root.hidden = !has;
    if (!has) return;
    const cur = currentPreset(api.st);
    for (const b of root.querySelectorAll('.ts-rs-b')) b.setAttribute('aria-pressed', String(b.dataset.p === cur));
    root.querySelector('.ts-rs-now').textContent = cur ? PRESETS[cur].name : 'Custom';
    root.querySelector('.ts-rs-hint').textContent = cur ? PRESETS[cur].hint : 'Your own mix. Tap a style to set every slider at once.';
}
const later = () => { if (!timer) timer = setTimeout(refresh, 150); };

function mount() {
    const inner = api.st.aiPanelInner();
    if (!inner) return;
    if (!root) build();
    if (!root.isConnected) inner.prepend(root);
    refresh();
}
const sync = () => { if (api.skin?.get() === 'studio') { root?.remove(); refresh(); } else mount(); };

export function init(a) {
    if (!a.active) return;
    api = a;
    sync();
    document.addEventListener('ts:skin-changed', sync);
    a.st.onAiSettingsChange(later);
    a.st.onAiPanelOpen(() => { if (!root?.isConnected && api.skin?.get() !== 'studio') mount(); else refresh(); });
}
