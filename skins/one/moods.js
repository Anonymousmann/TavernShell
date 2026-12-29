// Moods of the One look (owner, 2026-12-29: Studio + Halo + Original merged into one look, moods kept as options).
// Each mood is a full theme (token names of core/tokens.js), applied by ui/skin.js through the theme engine.
// velvet / iris / aurum come from Halo, candle / neon / cine from Studio, daylight is new (light), green = the owner's green theme.
// Any Original theme (presets, imported, own) also works in this look: mood id 'theme' (ui/skin.js).
// c: bg page · s1 s2 s3 surfaces, low to high · ink text · mut quiet text · ac ac2 accent and its gradient end ·
//    tint light version of the accent · aci ink on the accent · ub ub2 your bubble · ov overlay on portrait background
const mk = (label, c, mode = 'dark') => ({
    name: `One · ${label}`, label, mode, tokens: {
        'bg': c.bg, 'topbar-bg': c.bg, 'topbar-text': c.ink, 'topbar-subtext': c.mut,
        'chat-bg': c.bg, 'chat-bg-to': c.bg, 'bot-bubble': c.s2, 'bot-bubble-to': c.s1,
        'bot-text': c.ink, 'bot-name': c.name || c.ac, 'user-bubble': c.ub, 'user-bubble-to': c.ub2,
        'user-text': c.uink || c.ink, 'user-name': c.tint, 'quote': c.quote || c.tint, 'em': c.em || c.mut,
        'msg-actions': c.mut, 'ooc-bubble': c.s2, 'ooc-text': c.tint, 'ooc-border': c.ac,
        'plus-bg': c.s2, 'plus-icon': c.ink, 'menu-bg': c.s2, 'menu-text': c.ink,
        'composer-bg': c.bg, 'input-bg': c.s2, 'input-text': c.ink, 'input-placeholder': c.mut,
        'input-border': c.s3, 'send-bg': c.ac, 'send-bg-to': c.ac2, 'send-icon': c.aci,
        'stop-bg': c.bad || '#ff6b6b', 'drawer-bg': c.bg, 'drawer-text': c.ink, 'drawer-border': c.s3,
        'field-bg': c.s2, 'field-text': c.ink, 'accent': c.ac, 'accent-to': c.ac2,
        'danger': c.bad || '#ff6b6b', 'scrollbar': c.s3, 'slider-from': c.ac, 'slider-to': c.ac2,
        'slider-track': c.s3, 'slider-thumb': '#ffffff', 'bg-overlay': c.ov,
        'hud-bg': c.s2, 'hud-text': c.ink, 'hud-track': c.s3,
        'radius-bubble': '22px', 'radius-control': '14px', ...c.more,
    },
});
export const MOODS = {
    velvet: mk('Velvet', { bg: '#110a12', s1: '#1b111d', s2: '#261829', s3: '#3b2740', ink: '#fbf1f8', mut: '#b7a2b8', ac: '#ff4d8d', ac2: '#ff7a5c', tint: '#ffb3cc', aci: '#1d0510', ub: '#7a2350', ub2: '#5a1c4a', ov: 'rgba(17,10,18,0.76)' }),
    // Colours from the owner's own SillyTavern theme "Greenhouse at night" (owner 2026-12-29: "midnight green"): white speech, green names,
    // leaf-shaped pictures; its leaf corners (16 4 16 4) and fonts (Nunito, Fraunces) are in base.css.
    green: mk('Midnight Green', { bg: '#16201a', s1: '#1a261f', s2: '#1e2b23', s3: '#2f4236', ink: '#ffffff', mut: '#8fa294', ac: '#7fb77e', ac2: '#5e9f86', tint: '#a9d6a0', quote: '#ffffff', em: '#a9d6a0', aci: '#0b150e', ub: '#2e4a35', ub2: '#263f2e', ov: 'rgba(22,32,26,0.76)', more: { 'avatar-shape': 'leaf' } }),
    iris: mk('Iris', { bg: '#0b0a16', s1: '#141226', s2: '#1d1a36', s3: '#302b56', ink: '#f1efff', mut: '#a5a0cc', ac: '#9781ff', ac2: '#5fa8ff', tint: '#cfc5ff', aci: '#0c0820', ub: '#443694', ub2: '#2d3a8c', ov: 'rgba(11,10,22,0.76)' }),
    aurum: mk('Aurum', { bg: '#0f0c08', s1: '#1a1610', s2: '#252018', s3: '#3d3426', ink: '#f8f1e4', mut: '#b5a88f', ac: '#e7c27d', ac2: '#c98f4a', tint: '#f3dcae', aci: '#1a1307', ub: '#5b4524', ub2: '#443218', ov: 'rgba(15,12,8,0.76)' }),
    candle: mk('Candlelit', { bg: '#160d07', s1: '#22150c', s2: '#2f1e12', s3: '#4a301d', ink: '#fbeedd', mut: '#c3a586', ac: '#f7ab3c', ac2: '#ec6a4c', tint: '#ffd493', aci: '#1f1003', ub: '#7a431c', ub2: '#6a2c1a', ov: 'rgba(22,13,7,0.76)' }),
    neon: mk('Neon night', { bg: '#080613', s1: '#120d26', s2: '#1b1438', s3: '#33265f', ink: '#f5f1ff', mut: '#a99fd4', ac: '#ff4fd8', ac2: '#8b5cff', tint: '#7ae9ff', aci: '#ffffff', ub: '#7a1f86', ub2: '#43249e', bad: '#ff5a7a', ov: 'rgba(8,6,19,0.76)' }),
    cine: mk('Cinematic', { bg: '#0a0b0d', s1: '#14161a', s2: '#1e2126', s3: '#343941', ink: '#ffffff', mut: '#a2a8b3', ac: '#ff5a36', ac2: '#ff9a3d', tint: '#ffc2ad', aci: '#1c0700', ub: '#3a3f49', ub2: '#2a2e36', bad: '#ff5b5b', ov: 'rgba(10,11,13,0.74)' }),
    daylight: mk('Daylight', { bg: '#f4eef0', s1: '#fffafb', s2: '#ffffff', s3: '#dccfd6', ink: '#2a1a26', mut: '#75606e', ac: '#d02a68', ac2: '#e0633a', tint: '#a81f55', name: '#b8215a', aci: '#ffffff', ub: '#c22b66', ub2: '#a3246b', uink: '#ffffff', bad: '#c62f3e', ov: 'rgba(244,238,240,0.8)' }, 'light'),
};
