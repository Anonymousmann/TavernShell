// Every theme token, its kind and its default (Midnight theme).
// kind: color | size | shape | path
export const TOKENS = {
    'bg': ['color', '#0f1115'],
    'topbar-bg': ['color', '#151821'],
    'topbar-text': ['color', '#e8eaf0'],
    'topbar-subtext': ['color', '#9aa1b2'],
    'online': ['color', '#3fb950'],
    'chat-bg': ['color', '#0f1115'],
    'bot-bubble': ['color', '#1b1f2a'],
    'bot-text': ['color', '#e6e6ea'],
    'bot-name': ['color', '#9fa8ff'],
    'user-bubble': ['color', '#2b3350'],
    'user-text': ['color', '#f1f3ff'],
    'user-name': ['color', '#c9d0ff'],
    'quote': ['color', '#f2c48d'],
    'em': ['color', '#a8b0c4'],
    'msg-actions': ['color', '#7d8496'],
    'ooc-bubble': ['color', '#2a2416'],
    'ooc-text': ['color', '#f3dfa8'],
    'ooc-border': ['color', '#8a6d2b'],
    'plus-bg': ['color', '#1a1d26'],
    'plus-icon': ['color', '#e8eaf0'],
    'menu-bg': ['color', '#1a1d26'],
    'menu-text': ['color', '#e8eaf0'],
    'composer-bg': ['color', '#0f1115'],
    'input-bg': ['color', '#1a1d26'],
    'input-text': ['color', '#e8eaf0'],
    'input-placeholder': ['color', '#6f7687'],
    'input-border': ['color', '#2b3040'],
    'send-bg': ['color', '#6d78ff'],
    'send-icon': ['color', '#ffffff'],
    'stop-bg': ['color', '#e05260'],
    'drawer-bg': ['color', '#151821'],
    'drawer-text': ['color', '#e8eaf0'],
    'drawer-border': ['color', '#262b38'],
    'field-bg': ['color', '#1f2330'],
    'field-text': ['color', '#e8eaf0'],
    'accent': ['color', '#6d78ff'],
    'danger': ['color', '#e05260'],
    'scrollbar': ['color', '#3a4052'],
    'slider-from': ['color', '#6d78ff'],
    'slider-to': ['color', '#45c4ff'],
    'slider-track': ['color', '#2d3345'],
    'slider-thumb': ['color', '#f2f4ff'],
    // RPG stats panel (ui/rpg-hud.js): pill + sheet surface, and one colour per stat bar
    'hud-bg': ['color', '#171a23'],
    'hud-text': ['color', '#e8eaf0'],
    'hud-track': ['color', '#2a2f3d'],
    'hud-hp': ['color', '#ff5a6e'],
    'hud-water': ['color', '#4cb8ff'],
    'hud-food': ['color', '#f2a93b'],
    'hud-stamina': ['color', '#4fd08a'],
    'hud-sanity': ['color', '#b28cff'],
    'hud-mana': ['color', '#5b7cff'],
    'hud-xp': ['color', '#ffd35a'],
    'hud-other': ['color', '#5ad1c8'],
    // Speech colours (ui/speakers.js): quoted speech in the speaker's own colour. 1 = the chat's main character, 2 = you, 3-8 = everyone else by name
    'speech-1': ['color', '#ffb86b'],
    'speech-2': ['color', '#8ecbff'],
    'speech-3': ['color', '#ff8a8a'],
    'speech-4': ['color', '#8fe3a6'],
    'speech-5': ['color', '#c4a3ff'],
    'speech-6': ['color', '#5fe0d4'],
    'speech-7': ['color', '#f0e07a'],
    'speech-8': ['color', '#e8a0d8'],
    'toast-bg': ['color', ''],     // popup notices (ST toasts); empty = menu-bg (v0.3.8)
    'toast-text': ['color', ''],   // empty = menu-text
    'toast-warn': ['color', '#f0b44c'],
    'weather': ['color', 'rgba(220,230,255,0.9)'], // rain drops / snow flakes (ui/weather.js); particles fade themselves
    // Optional gradient end stops. '' = not set; the theme engine then copies the base colour (see GRADIENT_ENDS).
    'chat-bg-to': ['color', ''],
    'bot-bubble-to': ['color', ''],
    'user-bubble-to': ['color', ''],
    'send-bg-to': ['color', ''],
    'topbar-bg-to': ['color', ''],
    'accent-to': ['color', ''],
    'bg-overlay': ['color', 'rgba(10,12,18,0.72)'],
    'avatar-border': ['color', '#00000000'],
    'radius-bubble': ['size', '16px'],
    'radius-control': ['size', '12px'],
    'font-size-chat': ['size', '15px'],
    'avatar-shape': ['shape', 'circle'],
    'avatar-path': ['path', ''],
};

/** Gradient end token -> the base token it falls back to when a theme doesn't set it. */
export const GRADIENT_ENDS = {
    'chat-bg-to': 'chat-bg', 'bot-bubble-to': 'bot-bubble', 'user-bubble-to': 'user-bubble',
    'send-bg-to': 'send-bg', 'topbar-bg-to': 'topbar-bg', 'accent-to': 'accent',
    'toast-bg': 'menu-bg', 'toast-text': 'menu-text', // not gradients: same 'falls back to' rule
};

export const SHAPES = {
    circle: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
    rounded: 'M18 0H82A18 18 0 0 1 100 18V82A18 18 0 0 1 82 100H18A18 18 0 0 1 0 82V18A18 18 0 0 1 18 0Z',
    square: 'M0 0H100V100H0Z',
    leaf: 'M50 0A50 50 0 0 1 100 50A50 50 0 0 1 50 100H16A16 16 0 0 1 0 84V50A50 50 0 0 1 50 0Z', // round, with one near-square corner at the bottom left
    squircle: 'M100 50L99.97 63.09L99.89 67.81L99.76 71.31L99.57 74.18L99.33 76.66L99.03 78.86L98.68 80.83L98.27 82.63L97.81 84.27L97.28 85.79L96.70 87.20L96.06 88.51L95.36 89.72L94.59 90.84L93.76 91.89L92.86 92.86L91.89 93.76L90.84 94.59L89.72 95.36L88.51 96.06L87.20 96.70L85.79 97.28L84.27 97.81L82.63 98.27L80.83 98.68L78.86 99.03L76.66 99.33L74.18 99.57L71.31 99.76L67.81 99.89L63.09 99.97L50 100L36.91 99.97L32.19 99.89L28.69 99.76L25.82 99.57L23.34 99.33L21.14 99.03L19.17 98.68L17.37 98.27L15.73 97.81L14.21 97.28L12.80 96.70L11.49 96.06L10.28 95.36L9.16 94.59L8.11 93.76L7.14 92.86L6.24 91.89L5.41 90.84L4.64 89.72L3.94 88.51L3.30 87.20L2.72 85.79L2.19 84.27L1.73 82.63L1.32 80.83L0.97 78.86L0.67 76.66L0.43 74.18L0.24 71.31L0.11 67.81L0.03 63.09L0 50L0.03 36.91L0.11 32.19L0.24 28.69L0.43 25.82L0.67 23.34L0.97 21.14L1.32 19.17L1.73 17.37L2.19 15.73L2.72 14.21L3.30 12.80L3.94 11.49L4.64 10.28L5.41 9.16L6.24 8.11L7.14 7.14L8.11 6.24L9.16 5.41L10.28 4.64L11.49 3.94L12.80 3.30L14.21 2.72L15.73 2.19L17.37 1.73L19.17 1.32L21.14 0.97L23.34 0.67L25.82 0.43L28.69 0.24L32.19 0.11L36.91 0.03L50 0L63.09 0.03L67.81 0.11L71.31 0.24L74.18 0.43L76.66 0.67L78.86 0.97L80.83 1.32L82.63 1.73L84.27 2.19L85.79 2.72L87.20 3.30L88.51 3.94L89.72 4.64L90.84 5.41L91.89 6.24L92.86 7.14L93.76 8.11L94.59 9.16L95.36 10.28L96.06 11.49L96.70 12.80L97.28 14.21L97.81 15.73L98.27 17.37L98.68 19.17L99.03 21.14L99.33 23.34L99.57 25.82L99.76 28.69L99.89 32.19L99.97 36.91Z', // true superellipse n=4.5 (v0.3.8)
    hexagon: 'M25 3H75L100 50L75 97H25L0 50Z',
    octagon: 'M30 0H70L100 30V70L70 100H30L0 70V30Z',
    diamond: 'M50 0L100 50L50 100L0 50Z',
    star: 'M50 2L61 37H98L68 59L79 95L50 73L21 95L32 59L2 37H39Z',
    heart: 'M50 92C20 70 0 52 0 30C0 14 12 2 27 2C37 2 45 8 50 16C55 8 63 2 73 2C88 2 100 14 100 30C100 52 80 70 50 92Z',
    shield: 'M50 0L95 15V45C95 72 75 90 50 100C25 90 5 72 5 45V15Z',
    blob: 'M53 2C73 3 93 16 97 37C101 58 92 80 73 92C54 103 28 98 13 82C-2 66 -2 40 10 23C21 7 35 1 53 2Z',
};

const RE = {
    hex: /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,
    rgb: /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+|1\.0+)\s*)?\)$/i,
    size: /^\d{1,3}(\.\d+)?px$/,
    path: /^[MLHVCSQTAZmlhvcsqtaz0-9\s,.\-]{1,4000}$/,
};

/** Returns null if valid, or a short reason if not. */
export function checkValue(name, value) {
    const t = TOKENS[name];
    if (!t) return 'unknown token';
    if (typeof value !== 'string') return 'must be text';
    const v = value.trim();
    switch (t[0]) {
        case 'color': return RE.hex.test(v) || RE.rgb.test(v) ? null : 'not a hex or rgb() color';
        case 'size': return RE.size.test(v) && parseFloat(v) <= 200 ? null : 'not a px size';
        case 'shape': return v === 'custom' || SHAPES[v] ? null : 'unknown shape';
        case 'path': return v === '' || RE.path.test(v) ? null : 'path has characters that are not allowed';
    }
    return 'bad kind';
}
