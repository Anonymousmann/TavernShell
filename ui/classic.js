// "Classic ST" safety switch: one tap brings back SillyTavern's normal interface.
export function init({ settings, save, active }) {
    const btn = document.createElement('button');
    btn.id = 'ts-classic-toggle';
    btn.type = 'button';
    btn.title = active ? 'Switch to Classic ST' : 'Switch to TavernShell';
    btn.textContent = active ? 'Classic' : 'Turn on TavernShell';
    btn.addEventListener('click', () => {
        if (active) document.dispatchEvent(new CustomEvent('ts:leaving'));  // modules give ST's own settings back
        settings.enabled = !active;
        save();
        btn.textContent = 'Switching…';
        const url = new URL(location.href);
        if (active) url.searchParams.set('classic', '');
        else url.searchParams.delete('classic');
        // ST saves settings about 1 s after a change; wait so the choice survives restarts.
        setTimeout(() => location.replace(url.toString()), 2000);
    });
    document.body.appendChild(btn);
}
