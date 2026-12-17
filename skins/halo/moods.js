// Halo skin moods (owner, 2026-12-03). Each mood is a full theme (same token names as core/tokens.js),
// applied by ui/skin.js through the theme engine. One attention colour per mood; near-black layers.
const mk = (name, label, c) => ({
    name: `Halo · ${name}`, label, mode: 'dark', tokens: {
        'bg': c.bg, 'topbar-bg': c.bg, 'topbar-text': c.ink, 'topbar-subtext': c.mut,
        'chat-bg': c.bg, 'chat-bg-to': c.bg, 'bot-bubble': c.s1, 'bot-bubble-to': c.s1,
        'bot-text': c.ink, 'bot-name': c.ac, 'user-bubble': c.ub, 'user-bubble-to': c.ub,
        'user-text': c.ink, 'user-name': c.ac2, 'quote': c.ac2, 'em': c.mut,
        'msg-actions': c.mut, 'ooc-bubble': c.s2, 'ooc-text': c.ac2, 'ooc-border': c.acd,
        'plus-bg': c.s2, 'plus-icon': c.ink, 'menu-bg': c.s2, 'menu-text': c.ink,
        'composer-bg': c.bg, 'input-bg': c.s1, 'input-text': c.ink, 'input-placeholder': c.mut,
        'input-border': c.s3, 'send-bg': c.ac, 'send-bg-to': c.ac, 'send-icon': c.aci,
        'stop-bg': '#ff6b6b', 'drawer-bg': c.bg, 'drawer-text': c.ink, 'drawer-border': c.s3,
        'field-bg': c.s1, 'field-text': c.ink, 'accent': c.ac, 'accent-to': c.ac,
        'danger': '#ff6b6b', 'scrollbar': c.s3, 'slider-from': c.ac, 'slider-to': c.ac2,
        'slider-track': c.s3, 'slider-thumb': '#ffffff', 'bg-overlay': c.ov,
        'radius-bubble': '20px', 'radius-control': '14px',
    },
});
export const MOODS = {
    velvet: mk('Velvet', 'Velvet', { bg: '#0b080d', s1: '#141017', s2: '#1c1620', s3: '#2b2130', ink: '#f6eef7', mut: '#a597ab', ac: '#ff4d8d', ac2: '#ffb3cc', acd: '#7a2a4a', aci: '#1a0710', ub: '#3a1a2a', ov: 'rgba(11,8,13,0.78)' }),
    iris: mk('Iris', 'Iris', { bg: '#08080e', s1: '#11111b', s2: '#181926', s3: '#26273b', ink: '#eeeefb', mut: '#9a9aba', ac: '#9781ff', ac2: '#cfc5ff', acd: '#4a3d8f', aci: '#0c0820', ub: '#262248', ov: 'rgba(8,8,14,0.78)' }),
    aurum: mk('Aurum', 'Aurum', { bg: '#0b0a09', s1: '#141311', s2: '#1c1a17', s3: '#2b2823', ink: '#f4efe6', mut: '#a39c90', ac: '#e7c27d', ac2: '#f3dcae', acd: '#6e5a33', aci: '#1a1307', ub: '#352d1f', ov: 'rgba(11,10,9,0.78)' }),
};
