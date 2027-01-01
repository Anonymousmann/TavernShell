// Updating TavernShell through SillyTavern's own extension updater (a git pull of this folder, done by ST's server).
// ST itself only auto-updates extensions when SillyTavern gets a new version, so ui/auto-update.js asks for it.
import { BASE, ctx } from './adapter.js';

const folder = decodeURIComponent(BASE.split('/').filter(Boolean).pop() || '');
let isGlobal = null;

/** Version of the files on ST's server right now (not of the code running in this page). '' = unknown. */
export async function installedVersion() {
    try {
        const r = await fetch(`${BASE}manifest.json`, { cache: 'no-store' });
        return r.ok ? String((await r.json()).version || '') : '';
    } catch { return ''; }
}

/** Asks ST to fetch the newest version. True = ST answered (new or already newest). Quiet when offline or not installed from GitHub. */
export async function pullUpdate() {
    try {
        if (isGlobal === null) {
            const list = await (await fetch('/api/extensions/discover')).json();
            isGlobal = list.find((x) => x.name === `third-party/${folder}`)?.type === 'global';
        }
        const r = await fetch('/api/extensions/update', {
            method: 'POST', headers: ctx().getRequestHeaders(), signal: AbortSignal.timeout(60000),
            body: JSON.stringify({ extensionName: folder, global: isGlobal }),
        });
        return r.ok;
    } catch { return false; }
}

/** Something a reload would throw away or cut off: a reply being written, a draft, an edit, an open popup. */
export function wouldLoseWork() {
    if (document.querySelector('#chat .edit_textarea, dialog.popup[open]')) return true;
    if (document.getElementById('send_textarea')?.value.trim()) return true;
    const a = document.activeElement;
    return !!a && (a.isContentEditable || a.matches?.('textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"])'));
}
