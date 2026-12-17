// Adapter for ui/backup.js (the only place that knows how ST stores and saves its settings).
import { ctx } from './adapter.js';

/** Version string from this extension's manifest.json ('' when it can't be read). */
export async function extensionVersion(base) {
    try {
        const r = await fetch(`${base}manifest.json`, { cache: 'no-store' });
        const j = await r.json();
        return String(j.version || '');
    } catch { return ''; }
}

/** TavernShell's settings as the SERVER has them now (null when it can't be read). */
export async function serverSettings() {
    try {
        const r = await fetch('/api/settings/get', { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify({}) });
        if (!r.ok) return null;
        const j = await r.json();
        const all = JSON.parse(j.settings);
        return all?.extension_settings?.TavernShell || null;
    } catch { return null; }
}

/**
 * Ask ST to save its settings, then wait until the server really holds the given values.
 * `live` = the settings object, `keys` = the keys that must match (compared as JSON, against the live values each time).
 * Resolves true when saved, false when it did not arrive in time.
 */
export async function saveAndConfirm(live, keys, timeoutMs = 12000) {
    ctx().saveSettingsDebounced();
    const end = Date.now() + timeoutMs;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    while (Date.now() < end) {
        await new Promise((r) => setTimeout(r, 600));
        const s = await serverSettings();
        if (s && keys.every((k) => same(s[k], live[k]))) return true;
    }
    return false;
}
