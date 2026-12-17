// Reply styles (v0.3.5): one tap sets the AI response sliders. Used by ui/reply-styles.js (Original + Halo)
// and ui/rings.js (Studio ring dial), so both sets of buttons give the same values ("two stars one job").
// Keys are the adapter's sampler keys (core/adapter.js SAMPLERS). A key whose slider this AI service
// doesn't show is skipped. Values suit OpenRouter / modern chat models; Top K, Top A, Typical P and TFS are
// put back to "off" so old leftovers can't fight the style.
export const PRESETS = {
    creative: {
        name: 'Creative', icon: 'fa-wand-magic-sparkles', hint: 'Bolder ideas and more surprises.',
        v: { temp: 1.15, top_p: 0.97, top_k: 0, min_p: 0.03, top_a: 0, typical: 1, tfs: 1, rep: 1.05, freq: 0.15, pres: 0.35 },
    },
    balanced: {
        name: 'Balanced', icon: 'fa-scale-balanced', hint: 'Good default for most chats.',
        v: { temp: 0.9, top_p: 0.95, top_k: 0, min_p: 0.05, top_a: 0, typical: 1, tfs: 1, rep: 1.08, freq: 0.1, pres: 0.1 },
    },
    precise: {
        name: 'Precise', icon: 'fa-bullseye', hint: 'Calm and focused. Sticks to the card and the facts.',
        v: { temp: 0.55, top_p: 0.9, top_k: 0, min_p: 0.1, top_a: 0, typical: 1, tfs: 1, rep: 1.05, freq: 0, pres: 0 },
    },
    roleplay: {
        name: 'Roleplay', icon: 'fa-masks-theater', hint: 'Lively, in character, repeats less in long chats.',
        v: { temp: 1.0, top_p: 0.95, top_k: 0, min_p: 0.05, top_a: 0, typical: 1, tfs: 1, rep: 1.1, freq: 0.3, pres: 0.2 },
    },
};
export const ORDER = ['creative', 'balanced', 'precise', 'roleplay'];

const clamp = (el, v) => Math.min(+el.max, Math.max(+el.min, v));
const near = (el, v) => Math.abs(+el.value - clamp(el, v)) < Math.max(1e-6, (+el.step || 0.01) / 2);

/** The style whose values every shown slider has right now, or '' (= the user's own mix). */
export function currentPreset(st) {
    const shown = Object.keys(PRESETS.balanced.v).map((k) => [k, st.samplerInput(k)]).filter(([, el]) => el);
    if (!shown.length) return '';
    return ORDER.find((n) => shown.every(([k, el]) => near(el, PRESETS[n].v[k]))) || '';
}

/** Moves ST's own sliders to the style (ST saves them like a drag). skip = keys the caller sets itself.
 *  Returns the sliders that changed. */
export function applyPreset(st, name, skip = []) {
    const p = PRESETS[name];
    if (!p) return [];
    const moved = [];
    for (const [k, v] of Object.entries(p.v)) {
        if (skip.includes(k)) continue;
        const el = st.samplerInput(k);
        if (!el || near(el, v)) continue;
        st.setSlider(el, clamp(el, v));
        moved.push(el);
    }
    return moved;
}
