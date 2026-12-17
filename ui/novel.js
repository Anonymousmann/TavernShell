// Novel message style (owner 2026-12-08): a book-page reading mode. Setting msgStyle: 'bubbles' (default) | 'novel'.
// Only toggles body.ts-novel; every rule lives in ui/novel.css, so switching is one class change (no re-render, no jump).
// Classic mode: nothing. The setting is written by the Appearance panel (ui/theme-panel.js) and announced with ts:settings-changed.

export function init(api) {
    if (!api.active) return;
    const apply = () => document.body.classList.toggle('ts-novel', api.settings.msgStyle === 'novel');
    apply();
    document.addEventListener('ts:settings-changed', (e) => { if (!e.detail || e.detail.key === 'msgStyle') apply(); });
}
