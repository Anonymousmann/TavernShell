// Speed: lighter versions of a few very expensive SillyTavern CSS rules (re-exported by adapter.js).
// ST's style.css / toggle-dependent.css style "#top-settings-holder:has(…)". That box holds every settings panel and all
// character cards, so each small change inside it (ST animates panels every frame) made the browser check the whole box
// again: about a third of the time it took to open a character. Here the same rules keep working, but read an attribute that
// is set when the state changes. Only the page's copy in memory is changed, never ST's files; Classic mode never runs this.
// If an ST update renames these rules, nothing matches and ST's own rules simply stay as they are.
const HOLDER = '#top-settings-holder';
// ST's condition → [attribute on the box, how often to repeat it so the rule keeps the same weight].
const SWAPS = [
    [`${HOLDER}:has(#main_api option[value="openai"]:checked)`, 'data-ts-st-cc'],
    [`${HOLDER}:has(.drawer-content.openDrawer:not(.fillLeft):not(.fillRight))`, 'data-ts-st-front'],
];
// The z-index rule also starts with body:has(<something open>): folded into data-ts-st-front below.
const BODY_HAS = /body:has\((?:[^()]|\([^()]*\))*\)\s+(?=#top-settings-holder\[data-ts-st-front\])/g;

function swapText(sel) {
    let out = sel;
    for (const [from, attr] of SWAPS) out = out.split(from).join(`${HOLDER}${`[${attr}]`.repeat(4)}:not(#ts-none)`);
    return out === sel ? sel : out.replace(BODY_HAS, 'body:not(#ts-none) ');
}
function eachRule(rules, fn) {
    for (const r of rules) {
        if (r.selectorText) fn(r);
        else if (r.styleSheet) { try { eachRule(r.styleSheet.cssRules, fn); } catch { /* not ours to read */ } }
        else if (r.cssRules) eachRule(r.cssRules, fn);
    }
}

let done = false;
/** Swaps the heavy rules (once). Safe to call before SillyTavern has finished starting. */
export function lightenStStyles() {
    const box = document.querySelector(HOLDER);
    if (done || !box) return;
    done = true;
    const api = document.getElementById('main_api');
    const popup = document.getElementById('character_popup');
    const flag = (name, on) => { if (box.hasAttribute(name) !== on) box.toggleAttribute(name, on); };
    const syncCc = () => flag('data-ts-st-cc', api?.value === 'openai');
    const panels = [...box.querySelectorAll('.drawer-content')];
    const syncFront = () => flag('data-ts-st-front',
        panels.some((p) => p.classList.contains('openDrawer') && !p.classList.contains('fillLeft') && !p.classList.contains('fillRight'))
        && (!!popup?.classList.contains('open') || panels.some((p) => p.classList.contains('maximized') || p.classList.contains('open'))));
    const mo = new MutationObserver(syncFront);
    for (const p of [...panels, popup]) if (p) mo.observe(p, { attributes: true, attributeFilter: ['class'] });
    jQuery(document).on('change', '#main_api', syncCc); // jQuery: ST also triggers it from code
    const { eventSource, eventTypes } = SillyTavern.getContext();
    for (const k of ['MAIN_API_CHANGED', 'SETTINGS_LOADED_AFTER', 'APP_READY']) if (eventTypes[k]) eventSource.on(eventTypes[k], syncCc);
    syncCc(); syncFront();
    for (const sheet of document.styleSheets) {
        if (!sheet.href || new URL(sheet.href).origin !== location.origin || sheet.href.includes('/scripts/extensions/')) continue;
        try {
            eachRule(sheet.cssRules, (r) => {
                if (!r.selectorText.includes(`${HOLDER}:has(`)) return;
                const next = swapText(r.selectorText);
                if (!next.includes(`${HOLDER}:has(`)) r.selectorText = next;
            });
        } catch { /* sheet still loading or not readable: ST's rule stays */ }
    }
}

// ---------- Which clicks / additions can bring new preset rows (ui/preset-more.js) ----------
/** The settings box, when `node` sits in one of its panels other than Characters (which has no preset rows). */
export function inSettingsPanels(node) {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    return !!el?.closest?.(HOLDER) && !el.closest('#rightNavHolder');
}
