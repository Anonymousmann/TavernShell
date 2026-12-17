// Story tools (v0.5.0): one menu item "Story tools" (✦/+ menu) opens a small sheet with four tiles:
// Direct (hidden steering note), Ideas (3 next-step suggestions), Dice, Recap (story so far).
// Each tile fires its own event; the work lives in ui/director.js, ui/ideas.js, ui/dice.js, ui/recap.js.
// Sheet shell = the RPG sheet (.ts-rpg-* in ui/rpg-hud.css). Classic mode: nothing.

const TILES = [
    { ev: 'ts:director', icon: 'fa-clapperboard', name: 'Direct', hint: 'Steer the next reply in secret' },
    { ev: 'ts:ideas', icon: 'fa-lightbulb', name: 'Ideas', hint: 'Three ways the story could go' },
    { ev: 'ts:dice', icon: 'fa-dice-d20', name: 'Dice', hint: 'Roll for your actions' },
    { ev: 'ts:recap', icon: 'fa-book-open', name: 'Recap', hint: 'The story so far' },
];

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

export function init(api) {
    if (!api.active) return;
    let openNow = false;
    const root = el('div', 'ts-rpg ts-stools');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Story tools">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Story tools</b><small class="ts-rpg-when">Shape the story</small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-rpg-body ts-stools-grid"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const grid = root.querySelector('.ts-stools-grid');
    for (const t of TILES) {
        const b = el('button', 'ts-stools-tile');
        b.type = 'button'; b.dataset.ev = t.ev;
        b.innerHTML = `<i class="fa-solid ${t.icon}"></i><b></b><small></small>`;
        b.querySelector('b').textContent = t.name;
        b.querySelector('small').textContent = t.hint;
        grid.append(b);
    }

    function show() {
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide(done2) {
        if (!openNow) { done2?.(); return; }
        openNow = false; root.classList.remove('ts-open');
        let fired = false;
        const done = () => { if (fired) return; fired = true; if (!openNow) root.hidden = true; done2?.(); };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', () => hide());
    root.querySelector('.ts-rpg-close').addEventListener('click', () => hide());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    grid.addEventListener('click', (e) => {
        const b = e.target.closest('.ts-stools-tile');
        if (!b) return;
        hide(() => document.dispatchEvent(new CustomEvent(b.dataset.ev)));
    });
    document.addEventListener('ts:story-tools', show);
}
