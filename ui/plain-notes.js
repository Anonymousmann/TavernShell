// Character cards show the creator's notes as a small preview line. ST prints the raw text there, so cards that keep HTML or
// CSS in their notes showed "</div><div><style>body::before...". This module turns that preview into plain words.
// Only the preview changes. The full notes (character page) are ST's own: sanitised, with the creator's styles kept inside the notes.
const LIST = '#rm_print_characters_block';
const MAX = 240;

/** Raw creator notes -> the plain words a person would read. Nothing here runs scripts or loads pictures (DOMParser is inert). */
export function plainNotes(raw) {
    let s = String(raw || '');
    if (!s) return '';
    // Unclosed <style>/<script> (cut-off notes) would leak their CSS as text: drop them to the end first.
    s = s.replace(/<(style|script|noscript|template|svg|iframe)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ');
    if (/[<&]/.test(s)) {
        try {
            const doc = new DOMParser().parseFromString('<body>' + s.replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '$&\n') + '</body>', 'text/html');
            doc.querySelectorAll('style,script,img,video,audio,canvas,button,input,select,textarea').forEach(n => n.remove());
            s = doc.body.textContent || '';
        } catch { s = s.replace(/<[^>]*>/g, ' '); }
    }
    s = s.replace(/<\/?[a-z][^>]*>/gi, ' ')                 // tags left over from broken markup
        .replace(/[^{}\n]*\{[^{}]*:[^{}]*\}/g, ' ')         // loose CSS rules: body::before { color: red; }
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')              // markdown pictures
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')            // markdown links keep their words
        .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')          // bare links
        .replace(/^[ \t]*(#{1,6}|>|[-*_=~]{3,}|[-*+]\s)/gm, ' ') // headings, quotes, rulers, bullets
        .replace(/[*_~`|]{1,3}/g, '')                       // bold / italic marks
        .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
        .replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(s)) return '';
    return s.length > MAX ? s.slice(0, MAX).replace(/\s+\S*$/, '') + '…' : s;
}

export function init(api) {
    if (!api.active) return;
    let queued = 0;
    function scan() {
        queued = 0;
        for (const d of document.querySelectorAll(`${LIST} .ch_description`)) {
            const now = d.textContent;
            if (d.dataset.tsPn === now) continue;
            if (!/[<>{}&]/.test(now)) { d.dataset.tsPn = now; continue; } // already plain: leave ST's text alone
            const clean = plainNotes(now);
            d.textContent = clean;
            d.dataset.tsPn = clean;
            d.style.display = clean ? '' : 'none';
        }
    }
    const soon = () => { if (!queued) queued = requestAnimationFrame(scan); };
    const start = () => {
        const list = document.querySelector(LIST);
        if (!list) return false;
        new MutationObserver(soon).observe(list, { childList: true, subtree: true });
        soon();
        return true;
    };
    if (!start()) document.addEventListener('ts:ready', start, { once: true });
}
