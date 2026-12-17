// Theme panel: a bottom sheet (#ts-themes). Order: chat options, theme cards
// (each a mini chat preview; Export/Remove only in Edit mode), then folded
// "Import theme" and "AI theme guide" sections.
// Opened by the `ts:open-themes` event. Does nothing in Classic mode.
import { TOKENS, SHAPES } from '../core/tokens.js';
import { reapplyAvatarShape } from '../themes/theme-engine.js';

const MAX_FILE_BYTES = 200 * 1024;

let api = null;
let root = null;
let sheet = null;
let grid = null;
let gridStatus = null;
let restoreBtn = null;
let editBtn = null;
let editing = false;
let importText = null;
let importError = null;
let importResult = null;
let fileInput = null;
let opt = {};
let guideBtn = null;
let guideLabel = null;
let guideMsg = null;

// Small helper: el('div', { class: 'x', text: 'hi' }, child1, child2)
function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else node.setAttribute(k, v);
    }
    node.append(...kids.filter(Boolean));
    return node;
}

/** Restarts the one-shot shake on a node (CSS drops it for reduced motion). */
function shake(...nodes) {
    for (const n of nodes) {
        n.classList.remove('ts-th-shake');
        void n.offsetWidth; // reflow so the animation starts again
        n.classList.add('ts-th-shake');
    }
}

function setMsg(node, text) {
    node.textContent = text;
    node.hidden = !text;
}

/** Copies text to the clipboard. Falls back to a hidden textarea. Returns true on success. */
async function copyText(text) {
    if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
    }
    const ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
}

function setSetting(key, value) {
    api.settings[key] = value;
    api.save();
    document.dispatchEvent(new CustomEvent('ts:settings-changed', { detail: { key } }));
}

// ---------- Themes section ----------

/** A theme's own value for a token, or the default. */
function tok(theme, k) {
    return theme.tokens?.[k] || TOKENS[k][1];
}

/** Same gradient the real UI paints; the end stop falls back to the base colour when the theme lacks it. */
function grad(theme, base, angle = '135deg') {
    return `linear-gradient(${angle} in oklch, ${tok(theme, base)}, ${theme.tokens?.[`${base}-to`] || tok(theme, base)})`;
}

/** Mini chat in the theme's colours: background, a character bubble
 *  (narration + dialogue) and a user bubble. */
function miniChat(theme) {
    const css = (node, styles) => { Object.assign(node.style, styles); return node; };
    const bot = css(el('div', { class: 'ts-th-pv-bot' },
        css(el('span', { text: '*waves* ' }), { color: tok(theme, 'em'), fontStyle: 'italic' }),
        css(el('span', { text: '"Hey!"' }), { color: tok(theme, 'quote') }),
    ), { backgroundColor: tok(theme, 'bot-bubble'), backgroundImage: grad(theme, 'bot-bubble'), color: tok(theme, 'bot-text') });
    const user = css(el('div', { class: 'ts-th-pv-user', text: 'Hi there' }),
        { backgroundColor: tok(theme, 'user-bubble'), backgroundImage: grad(theme, 'user-bubble'), color: tok(theme, 'user-text') });
    const accent = css(el('span', { class: 'ts-th-pv-send' }), { backgroundColor: tok(theme, 'send-bg'), backgroundImage: grad(theme, 'send-bg') });
    return css(el('div', { class: 'ts-th-pv', 'aria-hidden': 'true' }, bot, user, accent),
        { backgroundColor: tok(theme, 'chat-bg'), backgroundImage: grad(theme, 'chat-bg', '160deg') });
}

function setEditing(on) {
    editing = on;
    grid.classList.toggle('is-editing', on);
    editBtn.setAttribute('aria-pressed', String(on));
    editBtn.lastChild.textContent = on ? ' Done' : ' Edit';
    editBtn.firstChild.className = on ? 'fa-solid fa-check' : 'fa-solid fa-pen';
    restoreBtn.hidden = !on || !api.themes.removedThemes().length;
}

function safeFileName(name) {
    return name.replace(/[^\w .()-]+/g, '_').trim() || 'theme';
}

function exportTheme(name) {
    const json = api.themes.exportTheme(name);
    if (!json) return;
    copyText(json); // called synchronously in the click, so the browser allows it
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = el('a', { href: url, download: `${safeFileName(name)}.json` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg(gridStatus, `Exported "${name}": copied and downloaded.`);
}

async function removeTheme(theme) {
    if (api.themes.listThemes().length <= 1) {
        setMsg(gridStatus, 'Keep at least one theme.');
        return;
    }
    const question = theme.preset
        ? `Remove "${theme.name}"? You can bring it back with "Restore removed themes".`
        : `Delete "${theme.name}"? Export it first if you want to keep it. Backups of the built-in themes are in Google Drive.`;
    const ok = await api.st.ctx().callGenericPopup(question, 2);
    if (!ok) return;
    if (!api.themes.removeTheme(theme.name)) return;
    setMsg(gridStatus, theme.preset ? `Removed "${theme.name}".` : `Deleted "${theme.name}".`);
    renderGrid();
}

function restoreThemes() {
    const n = api.themes.removedThemes().length;
    api.themes.restoreThemes();
    setMsg(gridStatus, `Restored ${n} theme${n === 1 ? '' : 's'}.`);
    renderGrid();
}

function themeCard(theme, selected) {
    const actions = el('div', { class: 'ts-th-actions' },
        el('button', { class: 'ts-th-ico', type: 'button', title: 'Export', 'aria-label': `Export ${theme.name}` },
            el('i', { class: 'fa-solid fa-file-export' })),
        el('button', { class: 'ts-th-ico ts-th-ico-danger', type: 'button', title: 'Remove', 'aria-label': `Remove ${theme.name}` },
            el('i', { class: 'fa-solid fa-trash-can' })),
    );
    const [exportBtn, removeBtn] = actions.children;
    exportBtn.addEventListener('click', (e) => { e.stopPropagation(); exportTheme(theme.name); });
    removeBtn.addEventListener('click', (e) => { e.stopPropagation(); removeTheme(theme); });

    const card = el('div', {
        class: 'ts-th-card' + (selected ? ' is-selected' : ''),
        role: 'button',
        tabindex: '0',
        'aria-pressed': String(selected),
    },
        miniChat(theme),
        el('div', { class: 'ts-th-name', text: theme.name }),
        actions,
    );
    card.title = theme.name;
    card.addEventListener('click', () => { if (!editing) api.themes.applyByName(theme.name); });
    card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); }
    });
    return card;
}

function renderGrid() {
    const active = api.themes.activeThemeName();
    grid.replaceChildren(...api.themes.listThemes().map((t) => themeCard(t, t.name === active)));
    const n = api.themes.removedThemes().length;
    restoreBtn.hidden = !editing || !n;
    restoreBtn.lastChild.textContent = ` Restore removed themes (${n})`;
}

// ---------- Import section ----------

function applyImport() {
    const text = importText.value;
    setMsg(importError, '');
    importResult.hidden = true;
    if (!text.trim()) {
        setMsg(importError, 'Paste a theme first.');
        shake(importText, importError);
        return;
    }
    const res = api.themes.importTheme(text);
    if (res.error) {
        setMsg(importError, res.error);
        shake(importText, importError);
        return;
    }
    const warnings = res.warnings || [];
    importResult.replaceChildren(
        el('div', { class: 'ts-th-ok', text: `Applied: ${res.theme.name}` }),
        warnings.length
            ? el('ul', { class: 'ts-th-muted ts-th-warn' }, ...warnings.map((w) => el('li', { text: w })))
            : null,
    );
    importResult.hidden = false;
}

function onFilePicked() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
        setMsg(importError, 'That file is too big for a theme (max 200 KB).');
        shake(importText, importError);
        return;
    }
    const reader = new FileReader();
    reader.onload = () => {
        importText.value = String(reader.result);
        applyImport();
    };
    reader.onerror = () => { setMsg(importError, 'Could not read that file.'); shake(importText, importError); };
    reader.readAsText(file);
}

// ---------- Chat options section ----------

function toggleRow(key, label) {
    const input = el('input', { type: 'checkbox', class: 'ts-th-switch' });
    input.addEventListener('change', () => {
        setSetting(key, input.checked);
        if (key === 'autoRetry' && opt.retryRow) opt.retryRow.hidden = !input.checked;
    });
    opt[key] = input;
    return el('label', { class: 'ts-th-row' }, el('span', { text: label }), input);
}

function buildOocField() {
    opt.oocFormat = el('input', { type: 'text', class: 'ts-th-line', spellcheck: 'false', autocomplete: 'off' });
    opt.oocError = el('div', { class: 'ts-th-msg ts-th-err', hidden: '' });
    opt.oocFormat.addEventListener('input', () => setMsg(opt.oocError, ''));
    opt.oocFormat.addEventListener('change', () => {
        const value = opt.oocFormat.value.trim();
        if (!value.includes('{{text}}')) {
            setMsg(opt.oocError, 'The OOC format must contain {{text}}, where the note goes. Example: (OOC: {{text}})');
            return;
        }
        setMsg(opt.oocError, '');
        opt.oocFormat.value = value;
        setSetting('oocFormat', value);
    });
    return el('div', { class: 'ts-th-field' },
        el('label', { class: 'ts-th-label' }, 'OOC format',
            el('span', { class: 'ts-th-muted', text: ' (must contain {{text}})' })),
        opt.oocFormat,
        opt.oocError,
    );
}

function buildPortraitPos() {
    // Two pill buttons (Top / Center) on a soft tinted row; the chosen one is filled.
    const pick = (value) => {
        for (const btn of opt.portraitPos.children) {
            const on = btn.dataset.value === value;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': value, text: label });
        btn.addEventListener('click', () => { pick(value); setSetting('portraitPos', value); });
        return btn;
    };
    opt.portraitPos = el('div', { class: 'ts-th-seg', role: 'radiogroup', 'aria-label': 'Portrait position' },
        pill('top', 'Top'), pill('center', 'Center'));
    opt.portraitPos.pick = pick;
    return el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Portrait position' }), opt.portraitPos);
}

function buildAvatarShape() {
    // Theme / Circle / Squircle / Rounded pills with a small shape preview (owner 2026-12-08: no silly shapes).
    const pick = (value) => {
        for (const btn of opt.avatarShape.children) {
            const on = btn.dataset.value === value;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const preview = (value) => {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.add('ts-th-shape-pv');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', SHAPES[value] || SHAPES.circle);
        path.setAttribute('fill', value === 'theme' ? 'none' : 'currentColor');
        if (value === 'theme') { path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '12'); path.setAttribute('stroke-dasharray', '14 10'); }
        svg.appendChild(path);
        return svg;
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': value }, preview(value), el('span', { text: label }));
        btn.addEventListener('click', () => { pick(value); setSetting('avatarShape', value); reapplyAvatarShape(); });
        return btn;
    };
    opt.avatarShape = el('div', { class: 'ts-th-seg ts-th-shape-seg', role: 'radiogroup', 'aria-label': 'Avatar shape' },
        pill('theme', 'Theme'), pill('circle', 'Circle'), pill('squircle', 'Squircle'), pill('rounded', 'Rounded'));
    opt.avatarShape.pick = pick;
    return el('div', { class: 'ts-th-row ts-th-row-hl ts-th-shape-row' }, el('span', { text: 'Avatar shape' }), opt.avatarShape);
}

function buildWeather() {
    // Rain / snow over the chat (ui/weather.js). Same pills as Portrait position. Auto = follows the newest reply's weather words.
    const pick = (value) => {
        for (const btn of opt.weather.children) {
            const on = btn.dataset.value === value;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': value, text: label });
        btn.addEventListener('click', () => { pick(value); setSetting('weather', value); });
        return btn;
    };
    opt.weather = el('div', { class: 'ts-th-seg ts-th-seg-sm', role: 'radiogroup', 'aria-label': 'Weather' },
        pill('off', 'Off'), pill('rain', 'Rain'), pill('snow', 'Snow'), pill('auto', 'Auto'));
    opt.weather.pick = pick;
    return el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Weather' }), opt.weather);
}

function buildMsgStyle() {
    // Message style: Bubbles / Novel (ui/novel.js). Same pills as Portrait position.
    const pick = (value) => {
        for (const btn of opt.msgStyle.children) {
            const on = btn.dataset.value === value;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': value, text: label });
        btn.addEventListener('click', () => { pick(value); setSetting('msgStyle', value); });
        return btn;
    };
    opt.msgStyle = el('div', { class: 'ts-th-seg ts-th-seg-sm', role: 'radiogroup', 'aria-label': 'Message style' },
        pill('bubbles', 'Bubbles'), pill('novel', 'Novel'));
    opt.msgStyle.pick = pick;
    return el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Message style' }), opt.msgStyle);
}

function buildChatWindow() {
    // Long chats: how many messages are drawn at once (ui/long-chat.js). Older ones load as you scroll up.
    const pick = (value) => {
        for (const btn of opt.chatWindow.children) {
            const on = Number(btn.dataset.value) === Number(value);
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': String(value), text: label });
        btn.addEventListener('click', () => { pick(value); setSetting('chatWindow', value); });
        return btn;
    };
    opt.chatWindow = el('div', { class: 'ts-th-seg ts-th-seg-sm', role: 'radiogroup', 'aria-label': 'Messages shown at once' },
        pill(0, 'All'), pill(20, '20'), pill(40, '40'), pill(70, '70'));
    opt.chatWindow.pick = pick;
    return el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Messages shown (long chats)' }), opt.chatWindow);
}

function buildPromptMode() {
    // Main prompt: Mine / RPG / Auto (ui/prompt-mode.js). Same pills as Portrait position.
    const pick = (value) => {
        for (const btn of opt.promptMode.children) {
            const on = btn.dataset.value === value;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value, label) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': value, text: label });
        btn.addEventListener('click', () => { pick(value); setSetting('promptMode', value); });
        return btn;
    };
    opt.promptMode = el('div', { class: 'ts-th-seg ts-th-seg-sm', role: 'radiogroup', 'aria-label': 'Main prompt' },
        pill('auto', 'Auto'), pill('mine', 'Mine'), pill('rpg', 'RPG'));
    opt.promptMode.pick = pick;
    const row = el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Main prompt' }), opt.promptMode);
    const hint = el('div', { class: 'ts-th-msg', text: 'Auto: the RPG prompt for cards with a stats panel, your own prompt for everything else.' });
    return el('div', {}, row, hint);
}

function buildRetryCount() {
    // How many times auto-retry re-sends when the AI is busy. Same pills as Portrait position.
    const pick = (value) => {
        for (const btn of opt.retryCount.children) {
            const on = btn.dataset.value === String(value);
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-checked', String(on));
        }
    };
    const pill = (value) => {
        const btn = el('button', { type: 'button', class: 'ts-th-seg-btn', role: 'radio', 'data-value': String(value), text: String(value) });
        btn.addEventListener('click', () => { pick(value); setSetting('retryCount', value); });
        return btn;
    };
    opt.retryCount = el('div', { class: 'ts-th-seg ts-th-seg-sm', role: 'radiogroup', 'aria-label': 'Retries' },
        pill(3), pill(5), pill(7), pill(10));
    opt.retryCount.pick = pick;
    opt.retryRow = el('div', { class: 'ts-th-row ts-th-row-hl' }, el('span', { text: 'Retries' }), opt.retryCount);
    return opt.retryRow;
}

function syncOptions() {
    const s = api.settings;
    for (const key of ['portraitBg', 'keepOocNote', 'hideOocFromAi']) opt[key].checked = !!s[key];
    opt.speakerSplit.checked = s.speakerSplit !== false;
    opt.speechColors.checked = s.speechColors !== false;
    opt.portraitAccent.checked = s.portraitAccent !== false;
    opt.promptMode.pick(['auto', 'mine', 'rpg'].includes(s.promptMode) ? s.promptMode : 'auto');
    opt.composerSolid.checked = s.composerSolid !== false;
    opt.portraitPos.pick(s.portraitPos === 'center' ? 'center' : 'top');
    opt.msgStyle.pick(s.msgStyle === 'novel' ? 'novel' : 'bubbles');
    opt.smoothScreens.checked = s.smoothScreens === true;
    opt.chatWindow.pick([0, 20, 40, 70].includes(Number(s.chatWindow)) ? Number(s.chatWindow) : 40);
    opt.weather.pick(['off', 'rain', 'snow', 'auto'].includes(s.weather) ? s.weather : 'off');
    opt.avatarShape.pick(['circle', 'squircle', 'rounded'].includes(s.avatarShape) ? s.avatarShape : 'theme');
    opt.autoRetry.checked = s.autoRetry !== false;
    opt.retryCount.pick([3, 5, 7, 10].includes(s.retryCount) ? s.retryCount : 7);
    opt.retryRow.hidden = !opt.autoRetry.checked;
    opt.oocFormat.value = s.oocFormat || '';
    setMsg(opt.oocError, '');
}

// ---------- AI guide section ----------

async function copyGuide() {
    guideBtn.disabled = true;
    setMsg(guideMsg, '');
    let text = '';
    try {
        const res = await fetch(api.st.BASE + 'THEME_GUIDE.md');
        if (!res.ok) throw new Error('not found');
        text = await res.text();
        if (!text.trim() || text.trimStart().startsWith('<')) throw new Error('not found');
    } catch {
        setMsg(guideMsg, 'Guide file not found');
        guideBtn.disabled = false;
        return;
    }
    const ok = await copyText(text);
    guideBtn.disabled = false;
    if (!ok) {
        setMsg(guideMsg, 'Could not copy. Try again.');
        return;
    }
    guideLabel.textContent = 'Copied';
    setTimeout(() => { guideLabel.textContent = 'Copy AI theme guide'; }, 2000);
}

// ---------- Look section (skin switch: Original / Studio, owner 2026-11-29) ----------

const look = {};
let originalOnly = []; // Original-only sections (theme list, import, AI guide), hidden while Studio is on

function buildLook() {
    if (!api.skin) return null;
    const card = (id, title, sub) => {
        const btn = el('button', { type: 'button', class: 'ts-lk-card', 'data-skin': id, 'aria-pressed': 'false' },
            el('span', { class: `ts-lk-pv ts-lk-pv-${id}`, 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
            el('span', { class: 'ts-lk-t', text: title }),
            el('span', { class: 'ts-lk-s', text: sub }));
        btn.addEventListener('click', () => api.skin.set(id));
        return btn;
    };
    look.cards = el('div', { class: 'ts-lk-cards' },
        card('original', 'Original', 'Your current look and themes'),
        card('studio', 'Studio', 'Raised, warm, with moods'),
        card('halo', 'Halo', 'Newest: light on the edges'));
    look.moods = el('div', { class: 'ts-lk-moods', role: 'radiogroup', 'aria-label': 'Mood' });
    look.moodWrap = el('div', { class: 'ts-lk-moodwrap', hidden: '' },
        el('div', { class: 'ts-th-label', text: 'Mood' }), look.moods);
    return el('section', { class: 'ts-th-sec' }, el('h3', { text: 'Look' }), look.cards, look.moodWrap);
}

function syncLook() {
    if (!look.cards) return;
    const skin = api.skin.get();
    const mood = api.skin.mood();
    for (const c of look.cards.children) c.setAttribute('aria-pressed', String(c.dataset.skin === skin));
    // Mood buttons belong to the chosen skin (Studio or Halo): rebuild them when the skin changes.
    if (look.moods.dataset.skin !== skin) {
        look.moods.dataset.skin = skin;
        look.moods.replaceChildren(...Object.entries(api.skin.moodsFor(skin)).map(([id, m]) => {
            const btn = el('button', { type: 'button', class: 'ts-lk-mood', role: 'radio', 'data-mood': id, 'aria-checked': 'false' },
                el('span', { class: 'ts-lk-dot', 'aria-hidden': 'true' }), document.createTextNode(m.label));
            btn.style.setProperty('--ts-lk-m', m.tokens.accent);
            btn.style.setProperty('--ts-lk-m2', m.tokens['accent-to'] || m.tokens.accent);
            btn.addEventListener('click', () => api.skin.setMood(id));
            return btn;
        }));
    }
    for (const b of look.moods.children) b.setAttribute('aria-checked', String(b.dataset.mood === mood));
    look.moodWrap.hidden = skin === 'original';
    for (const n of originalOnly) n.hidden = skin !== 'original';
}

// ---------- Sheet ----------

function build() {
    grid = el('div', { class: 'ts-th-grid' });
    gridStatus = el('div', { class: 'ts-th-msg ts-th-muted', hidden: '' });
    restoreBtn = el('button', { class: 'ts-th-btn ts-th-restore', type: 'button', hidden: '' },
        el('i', { class: 'fa-solid fa-rotate-left' }), document.createTextNode(' Restore removed themes'));
    restoreBtn.addEventListener('click', restoreThemes);

    importText = el('textarea', {
        class: 'ts-th-text',
        placeholder: 'Paste theme JSON from an AI',
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
    });
    importError = el('div', { class: 'ts-th-msg ts-th-err', hidden: '' });
    importResult = el('div', { class: 'ts-th-msg', hidden: '' });
    fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: '' });

    const applyBtn = el('button', { class: 'ts-th-btn ts-th-btn-primary', type: 'button' }, 'Apply');
    const chooseBtn = el('button', { class: 'ts-th-btn', type: 'button' },
        el('i', { class: 'fa-solid fa-folder-open' }), ' Choose file');

    importText.addEventListener('input', () => {
        setMsg(importError, '');
        importResult.hidden = true;
    });
    applyBtn.addEventListener('click', applyImport);
    chooseBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', onFilePicked);

    guideLabel = el('span', { text: 'Copy AI theme guide' });
    guideBtn = el('button', { class: 'ts-th-btn', type: 'button' },
        el('i', { class: 'fa-solid fa-copy' }), ' ', guideLabel);
    guideBtn.addEventListener('click', copyGuide);
    guideMsg = el('div', { class: 'ts-th-msg ts-th-err', hidden: '' });

    const closeBtn = el('button', { class: 'ts-th-close', type: 'button', 'aria-label': 'Close' },
        el('i', { class: 'fa-solid fa-xmark' }));
    closeBtn.addEventListener('click', close);

    editBtn = el('button', { class: 'ts-th-edit', type: 'button', 'aria-pressed': 'false' },
        el('i', { class: 'fa-solid fa-pen' }), document.createTextNode(' Edit'));
    editBtn.addEventListener('click', () => setEditing(!editing));

    // Folded section: a <details> whose summary looks like the section title.
    const fold = (title, ...kids) => el('details', { class: 'ts-th-sec ts-th-fold' },
        el('summary', {}, el('h3', { text: title }), el('i', { class: 'fa-solid fa-chevron-down ts-th-chev' })),
        el('div', { class: 'ts-th-fold-body' }, ...kids));

    const lookSec = buildLook();
    const body = el('div', { class: 'ts-th-body' },
        ...(lookSec ? [lookSec] : []),
        el('section', { class: 'ts-th-sec' },
            el('h3', { text: 'Chat options' }),
            toggleRow('composerSolid', 'Solid background behind the input bar'),
            toggleRow('portraitBg', 'Use character portrait as background'),
            buildPortraitPos(),
            buildAvatarShape(),
            buildWeather(),
            buildMsgStyle(),
            buildChatWindow(),
            toggleRow('smoothScreens', 'Smooth screen changes (new, try it)'),
            toggleRow('keepOocNote', 'Keep OOC note after sending'),
            toggleRow('hideOocFromAi', 'Hide OOC-only messages from the AI'),
            toggleRow('speakerSplit', 'Give each speaker their own paragraph'),
            toggleRow('speechColors', "Colour each speaker's quotes"),
            toggleRow('portraitAccent', 'Accent colour from the character picture'),
            buildPromptMode(),
            buildOocField(),
            toggleRow('autoRetry', 'Auto-retry when the AI is busy'),
            buildRetryCount(),
        ),
        el('section', { class: 'ts-th-sec ts-th-orig' },
            el('div', { class: 'ts-th-sec-head' }, el('h3', { text: 'Themes' }), editBtn),
            grid,
            restoreBtn,
            gridStatus,
        ),
        fold('Import theme',
            importText,
            importError,
            el('div', { class: 'ts-th-btns' }, applyBtn, chooseBtn),
            importResult,
            fileInput,
        ),
        fold('AI theme guide',
            el('p', { class: 'ts-th-muted ts-th-p', text: 'Paste this guide into any AI, then describe the look you want.' }),
            guideBtn,
            guideMsg,
        ),
    );

    originalOnly = [...body.querySelectorAll('.ts-th-orig, .ts-th-fold')];

    sheet = el('section', {
        class: 'ts-th-sheet',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'ts-th-title',
        tabindex: '-1',
    },
        el('div', { class: 'ts-th-grip' }),
        el('header', { class: 'ts-th-head' },
            el('h2', { id: 'ts-th-title', text: 'Appearance' }),
            closeBtn,
        ),
        body,
    );

    const backdrop = el('div', { class: 'ts-th-backdrop' });
    backdrop.addEventListener('click', close);

    root = el('div', { id: 'ts-themes', class: 'ts-th-root', hidden: '' }, backdrop, sheet);
    document.body.appendChild(root);
}

function open() {
    syncOptions();
    syncLook();
    renderGrid();
    clearTimeout(hideTimer);
    root.hidden = false;
    void root.offsetHeight; // let the closed position paint first, so the slide-in runs
    root.classList.add('ts-open');
    sheet.focus({ preventScroll: true });
}

let hideTimer = 0;
function close() {
    if (root.hidden) return;
    root.classList.remove('ts-open');
    if (editing) setEditing(false);
    // Hide after the 200ms slide-out (the timer also covers reduced motion).
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { root.hidden = true; }, 220);
}

export function init(a) {
    if (!a.active) return; // Classic mode: add no DOM
    api = a;
    build();
    document.addEventListener('ts:open-themes', open);
    document.addEventListener('ts:skin-changed', syncLook);
    document.addEventListener('ts:theme-applied', () => { if (!root.hidden) renderGrid(); });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || root.hidden) return;
        // Let ST's own popup (e.g. the delete confirm) handle Escape first.
        if (document.querySelector('dialog[open]')) return;
        close();
    });
}
