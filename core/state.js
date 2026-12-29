// Page states on <body>, kept as attributes: setState('panel-open', true) → <body data-ts-panel-open>.
// CSS: body.ts-on[data-ts-panel-open]. Never use a class for a state that changes while the app is used: SillyTavern
// rescans everything inside an element whenever its class changes (scripts/keyboard.js). On <body> that was ~40 ms per
// change on a phone-speed CPU, several times per tap. Attributes cost nothing. (Classes that are set once, like ts-on, are fine.)
export function setState(name, on = true) {
    document.body.toggleAttribute(`data-ts-${name}`, !!on);
    return !!on;
}
export const hasState = (name) => document.body.hasAttribute(`data-ts-${name}`);
/** fn() whenever the named state changes. Returns the observer (disconnect() stops it). */
export function watchState(name, fn) {
    const mo = new MutationObserver(fn);
    mo.observe(document.body, { attributes: true, attributeFilter: [`data-ts-${name}`] });
    return mo;
}
