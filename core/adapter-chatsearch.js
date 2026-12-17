// ST-specific bits for the "Search chats" sheet (ui/chat-search.js). The only place of this module that knows ST's URLs and element ids.

/** ST's small avatar picture for a character card file name (cheap to load, unlike the full card). */
export const avatarThumbUrl = (file) => `/thumbnail?type=avatar&file=${encodeURIComponent(file)}`;

/** The message element of message #idx in the open chat, or null. */
export const messageEl = (idx) => document.querySelector(`#chat .mes[mesid="${Number(idx)}"]`);

/** True when message #idx is on screen inside the chat scroller. */
export function messageInView(idx) {
    const m = messageEl(idx), sc = document.getElementById('chat');
    if (!m || !sc) return false;
    const a = m.getBoundingClientRect(), b = sc.getBoundingClientRect();
    return a.bottom > b.top + 4 && a.top < b.bottom - 4;
}

/** Backup: scroll message #idx to the middle of the chat when ST's own jump left it out of view. */
export function nudgeIntoView(idx) {
    const m = messageEl(idx);
    if (!m || messageInView(idx)) return;
    try { m.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch { /* old browser */ }
}
