// Preset rows: ST shows up to 7 icon buttons per preset picker. This keeps the dropdown + Save visible,
// adds one chevron at the end of the row, and expands the other actions as pills right under the row.
// The pills click ST's real (CSS-hidden) buttons. Which buttons belong to a group is the adapter's business.
export function init(api) {
    if (!api.active || !api.st.presetGroups) return;
    let timer = 0;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');

    function collapse(btn, panel) {
        btn.setAttribute('aria-expanded', 'false');
        panel.classList.remove('ts-pm-open');
        const done = () => { if (btn.getAttribute('aria-expanded') === 'false') panel.style.display = 'none'; };
        if (reduce.matches) done(); else setTimeout(done, 160);
    }
    function expand(btn, panel, g) {
        panel.replaceChildren();
        for (const m of g.more) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ts-pm-pill' + (m.danger ? ' ts-pm-danger' : '');
            const i = document.createElement('i');
            i.className = `fa-fw fa-solid ${m.icon}`;
            const s = document.createElement('span');
            s.textContent = m.el.getAttribute('title') || m.role;
            b.append(i, s);
            b.addEventListener('click', () => { collapse(btn, panel); m.el.click(); });
            panel.appendChild(b);
        }
        panel.style.display = 'flex';
        btn.setAttribute('aria-expanded', 'true');
        void panel.offsetWidth; // start the transition from the closed state
        panel.classList.add('ts-pm-open');
    }

    function setup() {
        for (const g of api.st.presetGroups()) {
            if (g.row.querySelector(':scope > .ts-pm-btn')) continue; // one per row, ever
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ts-pm-btn';
            btn.title = 'More preset actions';
            btn.setAttribute('aria-label', 'More preset actions');
            btn.setAttribute('aria-expanded', 'false');
            btn.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
            const panel = document.createElement('div');
            panel.className = 'ts-pm-panel';
            panel.style.display = 'none';
            g.row.appendChild(btn);
            g.row.after(panel);
            btn.addEventListener('click', () => {
                if (btn.getAttribute('aria-expanded') === 'true') collapse(btn, panel);
                else expand(btn, panel, g);
            });
        }
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(setup, 150); };

    setup();
    // ST builds some of this markup late and shows one preset block at a time: check when nodes are added.
    new MutationObserver((muts) => {
        for (const m of muts) {
            if (!api.st.inSettingsPanels(m.target)) continue;  // character cards: many changes, never presets
            for (const n of m.addedNodes) {
                if (n.nodeType === 1 && (n.matches('select,.drawer-content,.inline-drawer-content') || n.querySelector('select'))) { later(); return; }
            }
        }
    }).observe(api.st.settingsHolder() || document.body, { childList: true, subtree: true });
    // Opening a panel or folding section. (It used to run after every tap anywhere and forced a style pass each time.)
    document.addEventListener('click', (e) => { if (api.st.inSettingsPanels(e.target)) later(); }, true);
}
