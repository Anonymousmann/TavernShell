// The ONLY file that knows SillyTavern's element IDs and internals.
// If an ST update breaks something, fix it here.

export const ctx = () => SillyTavern.getContext();
const $id = (id) => document.getElementById(id);
const click = (sel) => {
    const el = document.querySelector(sel);
    if (el) { el.click(); return true; }
    console.warn('[TavernShell] Missing ST element:', sel);
    return false;
};

/** Folder this extension is served from, e.g. /scripts/extensions/third-party/TavernShell/ */
export const BASE = new URL('..', import.meta.url).pathname;

const arriving = [];
/** Resolves when every stylesheet asked for so far has arrived (or failed), at most `ms` later. */
export const cssArrived = (ms = 8000) => Promise.race([Promise.all(arriving), new Promise((ok) => setTimeout(ok, ms))]);

export function loadCss(relPath) {
    const href = BASE + relPath;
    if (document.querySelector(`link[data-ts="${relPath}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.ts = relPath;
    // A look's stylesheet always goes before the parts' stylesheets, whether it is loaded at start or switched to later.
    arriving.push(new Promise((ok) => { link.onload = link.onerror = ok; }));
    const parts = relPath.startsWith('skins/') && document.querySelector('link[data-ts^="ui/"]');
    if (parts) parts.before(link); else document.head.appendChild(link);
}
/** Fetches several stylesheets at once and switches them all on together (one restyle). Order = cascade order.
 *  Resolves when they are on; a missing or very slow file never holds the start back for more than 8 s. */
export function preloadCss(relPaths) {
    const frag = document.createDocumentFragment();
    const links = relPaths.map((relPath) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.media = 'not all';
        link.dataset.ts = relPath;
        link.href = BASE + relPath;
        frag.append(link);
        return link;
    });
    const all = Promise.all(links.map((l) => new Promise((ok) => { l.onload = l.onerror = ok; })));
    document.head.append(frag);
    return Promise.race([all, new Promise((ok) => setTimeout(ok, 8000))]).then(() => { for (const l of links) l.media = 'all'; });
}

/** Listen to an ST event by its key, e.g. on('CHAT_CHANGED', fn). */
export function on(eventKey, fn) {
    const c = ctx();
    c.eventSource.on(c.eventTypes[eventKey] ?? eventKey, fn);
}

// ---------- Sending and generation ----------
export function sendMessage(text) {
    const ta = $id('send_textarea');
    if (!ta) return false;
    ta.value = text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return click('#send_but');
}
export const stopGeneration = () => click('#mes_stop');
export const regenerate = () => click('#option_regenerate');
export const continueReply = () => click('#option_continue');
export const impersonate = () => click('#option_impersonate');
export const attachFile = () => click('#attachFile') || click('#file_form_input');
export function isGenerating() {
    // ST shows its stop button with an inline display and hides it in its stylesheet otherwise.
    // (Reading the computed style here forced a full style pass several times per chat open.)
    const shown = $id('mes_stop')?.style.display;
    return !!shown && shown !== 'none';
}

// ---------- Panels (ST's own drawers) ----------
/** Drawer ids: ai-config-button, sys-settings-button, advanced-formatting-button, WI-SP-button,
 * user-settings-button, backgrounds-button, extensions-settings-button, persona-management-button,
 * rightNavHolder (characters) */
export function toggleDrawer(drawerId) {
    return click(`#${drawerId} .drawer-toggle`);
}
export function openCharacterList() {
    const panel = $id('right-nav-panel');
    if (panel && !panel.classList.contains('openDrawer')) toggleDrawer('rightNavHolder');
    click('#rm_button_characters');
}
// Characters panel: is the list showing, or a character's own page? (Back goes to the list first.)
export function charListShown() {
    const list = $id('rm_characters_block');
    return !!list && list.offsetParent !== null;
}
export const showCharacterList = () => click('#rm_button_characters');
/** Call fn(listShown) now and whenever ST switches the Characters panel between the list and a page. */
export function watchCharList(fn) {
    const list = $id('rm_characters_block');
    if (!list) return;
    let last;
    const run = () => { const v = list.style.display !== 'none'; if (v !== last) { last = v; fn(v); } };
    new MutationObserver(run).observe(list, { attributes: true, attributeFilter: ['style'] });
    run();
}
// Current character's (or group's) own page in the Characters panel.
export function openCharacterProfile() {
    const panel = $id('right-nav-panel');
    if (panel && !panel.classList.contains('openDrawer')) toggleDrawer('rightNavHolder');
    return click('#rm_button_selected_ch');
}
/** Star on each character card: tap toggles favourite without opening the character (saved through ST's own
 *  merge-attributes endpoint; for the open character ST's own star button is used so ST's state stays right). */
export function enableCardStars() {
    const list = $id('rm_print_characters_block');
    if (!list || list.dataset.tsStars) return;
    list.dataset.tsStars = '1';
    list.addEventListener('click', async (e) => {
        const star = e.target.closest?.('.character_select .ch_fav_icon');
        if (!star) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const card = star.closest('.character_select');
        // ST labels list cards with data-chid (id="CharID<n>"); older builds used chid.
        const chid = card.dataset.chid ?? card.getAttribute('chid') ?? card.id.replace(/^CharID/, '');
        const c = ctx();
        const ch = c.characters?.[chid];
        if (!ch) return;
        const fav = !(ch.fav === true || ch.fav === 'true');
        card.classList.toggle('is_fav', fav);  // show it at once
        if (String(c.characterId) === String(chid)) { click('#favorite_button'); ch.fav = fav; return; }
        const headers = c.getRequestHeaders();
        const post = (url, body) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
        try {
            // 1) ST's partial save (same one ST uses for small changes).
            let r = await post('/api/characters/merge-attributes', { avatar: ch.avatar, fav, data: { extensions: { fav } } });
            // 2) Older/stricter cards: ST's one-field save.
            if (!r.ok) r = await post('/api/characters/edit-attribute', { avatar_url: ch.avatar, ch_name: ch.name, field: 'fav', value: fav });
            if (!r.ok) throw new Error(`${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`);
            ch.fav = fav;
            if (ch.data?.extensions) ch.data.extensions.fav = fav;
            // Let ST refresh its own lists (favourites filter, home Favourites, hot-swaps) like its own star does.
            try { await c.getCharacters?.(); } catch { /* list stays as shown */ }
        } catch (err) {
            card.classList.toggle('is_fav', !fav);  // undo on failure
            console.warn('[TavernShell] favourite not saved', err);
            notify('error', `Couldn't save the favourite for ${ch.name}: ${err.message}`);
        }
    }, true);
}
// ---------- Character pictures (ui/sharp-images.js) ----------
/** Where ST shows character pictures as small thumbnails: the card list and the character page picture. */
export const charListEl = () => $id('rm_print_characters_block');
export const profilePictureEl = () => $id('avatar_load_preview');
/** The avatar file name from one of ST's thumbnail URLs (/thumbnail?type=avatar&file=X), or null. */
export function avatarFileFromThumb(src) {
    const m = /^\/thumbnail\?type=avatar&file=([^&]+)/.exec(src || '');
    return m ? decodeURIComponent(m[1]) : null;
}
/** Every character's avatar file (for making sharp copies ahead of time). */
export function allAvatarFiles() {
    return (ctx().characters || []).map((c) => c?.avatar).filter((a) => a && a !== 'none');
}
/** Full-size picture URL for an avatar file. */
export const avatarFullUrl = (file) => `/characters/${encodeURIComponent(file)}`;

/** The current character's own page is showing in the Characters panel. */
export function profileShown() {
    const panel = $id('right-nav-panel');
    return !!panel && panel.classList.contains('openDrawer') && !charListShown();
}
/** A character or group chat is open (false on the home screen). */
export function inChat() {
    const c = ctx();
    return !!(c.groupId || (c.characterId !== undefined && c.characterId !== null && c.characterId !== ''));
}
/** Close the chat and go back to the home screen (recent chats). */
export function closeChat() {
    const c = ctx();
    if (typeof c.closeCurrentChat === 'function') return c.closeCurrentChat();
    return click('#options [id="option_close_chat"]:not(.displayNone)');
}

// Starred characters for the home screen.
export function favoriteCharacters() {
    const c = ctx();
    const out = [];
    (c.characters || []).forEach((ch, i) => {
        if (ch && (ch.fav === true || ch.fav === 'true')) out.push({ id: i, name: ch.name, thumb: c.getThumbnailUrl('avatar', ch.avatar) });
    });
    return out;
}
/** ST ignores a character switch while a reply is being written. ui/bg-reply.js sets this to hold the switch until the reply lands. */
let deferWhileBusy = null;
export const setDeferWhileBusy = (fn) => { deferWhileBusy = fn; };
/** Run fn() now, or (if a reply is being written) right after it is saved. verb: 'Opening' | 'Importing' | 'Restoring'. Returns true when held. */
export function whenIdle(fn, name, verb, thumb) {
    if (!isGenerating() || !deferWhileBusy) { fn(); return false; }
    deferWhileBusy(fn, name, verb, thumb);
    return true;
}
export const openCharacter = (id) => {
    if (isGenerating() && deferWhileBusy) { deferWhileBusy(() => ctx().selectCharacterById(String(id), { switchMenu: false }), ctx().characters?.[id]?.name); return; }
    return ctx().selectCharacterById(String(id), { switchMenu: false });
};

// ---------- Reply status (ui/gen-status.js) ----------
/** "Try again" after a failed reply: if the last message is yours, ask for a reply to it; otherwise regenerate. */
export function retryReply() {
    const c = ctx();
    const last = c.chat?.[c.chat.length - 1];
    const ta = $id('send_textarea');
    if (last?.is_user && ta && !ta.value.trim()) return click('#send_but');
    return regenerate();
}

/** Full picture of whoever is writing: the open character, or in a group the drafted member. Null if none. */
export function replyingPortrait(draftedId) {
    const c = ctx();
    const ch = c.characters?.[c.groupId ? draftedId : c.characterId];
    if (!ch?.avatar || ch.avatar === 'none') return null;
    return { name: ch.name, url: `/characters/${encodeURIComponent(ch.avatar)}` };
}
/** The reply bubble ST adds before any words arrive (still empty or "..."), else null. */
export function emptyReplySlot() {
    const m = $id('chat')?.querySelector(':scope > .mes:nth-last-child(1 of .mes)');
    if (!m || m.getAttribute('is_user') === 'true') return null;
    return hasReplyText(m) ? null : m;
}
export function hasReplyText(mes) {
    const t = mes.querySelector('.mes_text');
    if (!t) return false;
    // A half-arrived "<think>" shows as plain text for a moment before ST moves it into the thinking box.
    const words = t.textContent.trim().replace(/^<[^>]{0,20}>?$/, '');
    return !['', '...', '…'].includes(words) || !!t.querySelector('img, video, iframe');
}

export function openOptionsMenu() { return click('#options_button'); }
export function openExtensionsMenu() { return click('#extensionsMenuButton'); }
/** The element that holds ST's settings panels (watched for panels opening). */
export function settingsHolder() { return $id('top-settings-holder'); }

/** ST UI themes can carry "Custom CSS" (ST puts it in <style id="custom-style">). With TavernShell on,
 *  that CSS fights our theme (e.g. a green "Greenhouse" chat under a pink TavernShell theme), so we
 *  switch it off with media="not all". Classic mode never calls this, so ST's theme works there. */
export function muteStCustomCss() {
    const mute = () => {
        const el = $id('custom-style');
        if (el && el.media !== 'not all') el.media = 'not all';
    };
    mute();
    // ST re-creates or refills the tag when the user changes theme or edits Custom CSS.
    new MutationObserver(mute).observe(document.head, { childList: true, subtree: true, characterData: true });
}
export function closeAllDrawers() {
    document.querySelectorAll('.drawer-content.openDrawer').forEach((d) => {
        d.parentElement?.querySelector(':scope > .drawer-toggle')?.click();
    });
}

// ---------- Data ----------
/** Current character, or null in group chats / no chat. */
export function getCharacter() {
    const c = ctx();
    if (c.groupId || c.characterId === undefined || c.characterId === null) return null;
    const ch = c.characters?.[c.characterId];
    if (!ch) return null;
    const file = ch.avatar;
    return {
        name: ch.name,
        avatarFile: file,
        fullUrl: file && file !== 'none' ? `/characters/${encodeURIComponent(file)}` : null,
        thumbUrl: file && file !== 'none' ? c.getThumbnailUrl('avatar', file) : null,
    };
}
export const getUserName = () => ctx().name1;

// ---------- Write personality (ui/personality.js) ----------
/** The open character's card fields (null in groups / no character / ST's "create" page). */
export function characterCard() {
    const c = ctx();
    if (c.groupId || c.characterId === undefined || c.characterId === null || c.characterId === '') return null;
    if (document.getElementById('form_create')?.getAttribute('actiontype') === 'createcharacter') return null;
    const ch = c.characters?.[c.characterId];
    if (!ch) return null;
    const d = ch.data || {};
    return {
        avatar: ch.avatar, name: ch.name || '', description: ch.description || '', personality: ch.personality || '',
        scenario: ch.scenario || '', first: ch.first_mes || '', examples: ch.mes_example || '',
        notes: d.creator_notes || ch.creatorcomment || '', tags: (ch.tags || d.tags || []).join(', '),
    };
}
/** Where the "Write personality" card goes on the character's page (just above Description). */
export const personalityAnchor = () => $id('description_div');
/** Puts text into ST's own Personality field; the jQuery 'input' makes ST save it like a typed edit. */
export function setPersonality(text) {
    const ta = $id('personality_textarea');
    if (!ta) return false;
    jQuery(ta).val(text).trigger('input');
    const c = ctx(); const ch = c.characters?.[c.characterId];
    if (ch) ch.personality = text; // ST copies it on its debounced save; keep our check in step at once
    return true;
}
/** Opens ST's Advanced definitions popup at the Personality box. */
export function openPersonality() {
    const b = $id('advanced_div'), ta = $id('personality_textarea');
    if (!b || !ta) return false;
    if (!ta.offsetParent) b.click();
    setTimeout(() => ta.scrollIntoView({ block: 'center' }), 350);
    return true;
}
/** One quiet AI request with the current connection (no chat message is added). */
export async function writeText({ system, prompt, length }) {
    return ctx().generateRaw({ systemPrompt: system, prompt, responseLength: length });
}
export const getApiName = () => ctx().mainApi;
export const getOnlineStatus = () => ctx().onlineStatus;

/** Connection state, API id (matches ST's /img/<api>.svg icons) and short model name. */
export function getModelInfo() {
    const c = ctx();
    const status = c.onlineStatus;
    const connected = !!status && status !== 'no_connection';
    let api = c.mainApi || '';
    let model = '';
    if (api === 'openai') {
        api = c.chatCompletionSettings?.chat_completion_source || 'openai';
        try { model = c.getChatCompletionModel?.() || ''; } catch { /* ignore */ }
    } else {
        if (api === 'textgenerationwebui') {
            const type = c.textCompletionSettings?.type;
            api = type && type !== 'ooba' ? type : 'textgenerationwebui';
        }
        model = connected ? String(status) : '';
    }
    if (model === 'Valid') model = '';
    model = model.split('/').pop();
    return { connected, api, model, iconUrl: api ? `/img/${api}.svg` : '' };
}

/** Turns on ST's own "model icon" and "message token count" options (User Settings). */
export function enableMessageMeta() {
    ['#messageModelIconEnabled', '#messageTokensEnabled'].forEach((sel) => {
        const box = document.querySelector(sel);
        if (box && !box.checked) box.click();
    });
}
/**
 * Imports a character card (PNG or JSON File) through ST's own import box,
 * so ST does the work (tags, avatar, opening the character).
 */
export function importCharacterFile(file) {
    const input = $id('character_import_file');
    if (!input) return false;
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
}
/** Index (chid) of the character whose avatar file is `file`, or -1. */
export function characterIndexByAvatar(file) {
    return (ctx().characters || []).findIndex((c) => c?.avatar === file);
}
/**
 * Waits until ST's character list holds an avatar file that is not in `before`
 * (ST's import finished). Resolves with that file, or '' after `ms`.
 */
export function waitForNewCharacter(before, ms = 20000) {
    const end = Date.now() + ms;
    return new Promise((resolve) => {
        (function check() {
            const added = allAvatarFiles().find((a) => !before.has(a));
            if (added) return resolve(added);
            if (Date.now() > end) return resolve('');
            setTimeout(check, 250);
        })();
    });
}
/**
 * Resolves once ST has finished the import started by importCharacterFile, including any
 * "Import tags?" question it asks (ST empties its import box as the very last step), or after `ms`.
 */
export function whenImportDone(ms = 180000) {
    const end = Date.now() + ms;
    return new Promise((resolve) => {
        (function check() {
            const input = $id('character_import_file');
            if (!input || !input.files.length || Date.now() > end) return resolve();
            setTimeout(check, 250);
        })();
    });
}
/** Marks ST's success toasts on screen now (e.g. "Character Created") so CSS can hide them. */
export function tagSuccessToasts(cls) {
    document.querySelectorAll('#toast-container > .toast-success').forEach((t) => t.classList.add(cls));
}
/** Lower-case names of characters already in ST. */
export function characterNames() {
    return new Set((ctx().characters || []).map((c) => String(c?.name || '').trim().toLowerCase()));
}
export const isBusy = () => isGenerating();
/** Small ST pop-up note (toastr), if available. */
export function notify(kind, text) {
    const t = window.toastr;
    if (t && typeof t[kind] === 'function') t[kind](text);
}
/** Token count ST saved for a message (only when its token count option is on). */
export function getMessageTokens(mesId) {
    const n = ctx().chat?.[mesId]?.extra?.token_count;
    return Number.isFinite(n) && n > 0 ? n : 0;
}

// ---------- AI response sliders (Reply style buttons) ----------
// The same setting has a different slider per AI service; the one ST shows for the current service wins.
const SAMPLERS = {
    temp: ['temp_openai', 'temp_textgenerationwebui', 'temp', 'temp_novel'],
    top_p: ['top_p_openai', 'top_p_textgenerationwebui', 'top_p', 'top_p_novel'],
    min_p: ['min_p_openai', 'min_p_textgenerationwebui', 'min_p', 'min_p_novel'],
    rep: ['repetition_penalty_openai', 'rep_pen_textgenerationwebui', 'rep_pen', 'rep_pen_novel'],
    // v0.3.5 Reply styles (core/sampler-presets.js) also set these.
    top_k: ['top_k_openai', 'top_k_textgenerationwebui', 'top_k', 'top_k_novel'],
    top_a: ['top_a_openai', 'top_a_textgenerationwebui', 'top_a', 'top_a_novel'],
    typical: ['typical_p_textgenerationwebui', 'typical_p', 'typical_p_novel'],
    tfs: ['tfs_textgenerationwebui', 'tfs', 'tail_free_sampling_novel'],
    freq: ['freq_pen_openai', 'freq_pen_textgenerationwebui'],
    pres: ['pres_pen_openai', 'presence_pen_textgenerationwebui'],
};
/** Sliders ST shows but never sends to the current AI service. Text Completion → OpenRouter: ST's server
 *  forwards only OPENROUTER_KEYS (src/constants.js), which has no typical_p or tfs. */
export function samplersNotSent() {
    const api = document.getElementById('main_api')?.value;
    const type = document.getElementById('textgen_type')?.value;
    if (api !== 'textgenerationwebui' || type !== 'openrouter') return [];
    return ['typical_p_textgenerationwebui', 'tfs_textgenerationwebui'].map((id) => document.getElementById(id)).filter(Boolean);
}
export const aiPanelInner = () => document.querySelector('#left-nav-panel .scrollableInner');
/** ST's visible range slider for a setting (temp | top_p | min_p | rep), or null if this AI service has none. */
export function samplerInput(key) {
    const panel = document.getElementById('left-nav-panel');
    if (!panel) return null;
    const shown = (el) => { for (let n = el; n && n !== panel; n = n.parentElement) if (getComputedStyle(n).display === 'none') return false; return true; };
    for (const id of SAMPLERS[key] || []) {
        const el = document.getElementById(id);
        if (el && el.type === 'range' && shown(el)) return el;
    }
    return null;
}
/** Moves ST's own slider; jQuery trigger so ST's own handlers save it and update its number box. */
export function setSlider(el, value) {
    el.value = String(value);
    jQuery(el).trigger('input');
}
/** fn() whenever any AI-response slider changes (ST's own triggers included) or the service/preset changes. */
export function onAiSettingsChange(fn) {
    jQuery(document).on('input change', '#left-nav-panel input[type="range"]', (e) => { if (!e.originalEvent?.tsRing) fn(); });
    for (const k of ['MAIN_API_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'PRESET_CHANGED', 'OAI_PRESET_CHANGED_AFTER', 'SETTINGS_LOADED_AFTER']) on(k, () => setTimeout(fn, 50));
}

/** fn() each time the AI response panel opens (watches only that panel's class). */
export function onAiPanelOpen(fn) {
    const panel = document.getElementById('left-nav-panel');
    if (!panel) return;
    let was = panel.classList.contains('openDrawer');
    new MutationObserver(() => {
        const now = panel.classList.contains('openDrawer');
        if (now && !was) setTimeout(fn, 60);
        was = now;
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
}

// ---------- Files ----------
/** Saves a small text file into the user's ST files folder (served at /user/files/<name>). Used for the loading screen. */
export async function saveUserFile(name, text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const r = await fetch('/api/files/upload', {
        method: 'POST',
        headers: ctx().getRequestHeaders(),
        body: JSON.stringify({ name, data: btoa(bin) }),
    });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`);
}

// ---------- Settings ----------
export function getSettings(defaults) {
    const all = ctx().extensionSettings;
    all.TavernShell = Object.assign({}, structuredClone(defaults), all.TavernShell || {});
    return all.TavernShell;
}
export const saveSettings = () => ctx().saveSettingsDebounced();

// ---------- Messages ----------
export const chatEl = () => $id('chat');
/** Calls fn(mesElement) for every rendered message now and in future. */
export function forEachMessage(fn) {
    const run = () => document.querySelectorAll('#chat .mes').forEach((m) => fn(m));
    run();
    const one = (id) => { const m = document.querySelector(`#chat .mes[mesid="${id}"]`); if (m) fn(m); };
    on('USER_MESSAGE_RENDERED', one);
    on('CHARACTER_MESSAGE_RENDERED', one);
    on('MESSAGE_UPDATED', one);
    on('MESSAGE_EDITED', one);
    on('MESSAGE_SWIPED', one);
    on('CHAT_CHANGED', () => setTimeout(run, 50));
    on('MORE_MESSAGES_LOADED', run);
}

// ---------- Preset groups (select + Save/Rename/Import/... icon buttons) ----------
// ST builds each preset picker the same way: a <select data-preset-manager-for="x"> in a row, plus
// icon buttons marked data-preset-manager-<role> (or fixed ids for Chat Completion and UI Theme).
// Returns [{ row, keep, more: [{el, role, icon, danger}] }]. `more` is ordered, delete last.
// Also tags the nodes (class ts-pm-hide on hidden buttons / emptied wrappers) so CSS can hide them.
const PRESET_ROLES = ['new', 'rename', 'restore', 'import', 'export', 'delete'];
const PRESET_ICONS = { new: 'fa-file-circle-plus', rename: 'fa-pencil', restore: 'fa-recycle', import: 'fa-file-import', export: 'fa-file-export', delete: 'fa-trash-can' };
const PRESET_IDS = {
    import_oai_preset: 'import', export_oai_preset: 'export', delete_oai_preset: 'delete',
    update_oai_preset: 'update', new_oai_preset: 'new',
    ui_preset_import_button: 'import', ui_preset_export_button: 'export', 'ui-preset-delete-button': 'delete',
    'ui-preset-update-button': 'update', 'ui-preset-save-button': 'new',
};
function presetRole(el) {
    if (el.id && PRESET_IDS[el.id]) return PRESET_IDS[el.id];
    for (const n of el.getAttributeNames()) {
        const m = /^data-preset-manager-(update|rename|new|import|export|restore|delete)$/.exec(n);
        if (m) return m[1];
    }
    return null;
}
export function presetGroups() {
    const out = [];
    document.querySelectorAll('select[data-preset-manager-for], select#themes').forEach((sel) => {
        const row = sel.parentElement;
        const box = row?.parentElement;
        if (!row || !box || row.closest('#chat')) return;
        const name = sel.getAttribute('data-preset-manager-for');
        const sameGroup = (el) => {
            const own = el.getAttributeNames().find((n) => n.startsWith('data-preset-manager-') && n !== 'data-preset-manager-for');
            return !own || !name || el.getAttribute(own) === name;
        };
        let keep = null;
        const more = [];
        box.querySelectorAll('[data-preset-manager-update],[data-preset-manager-rename],[data-preset-manager-new],[data-preset-manager-import],[data-preset-manager-export],[data-preset-manager-restore],[data-preset-manager-delete],#import_oai_preset,#export_oai_preset,#delete_oai_preset,#update_oai_preset,#new_oai_preset,#ui_preset_import_button,#ui_preset_export_button,#ui-preset-delete-button,#ui-preset-update-button,#ui-preset-save-button').forEach((el) => {
            if (el.matches('input') || !sameGroup(el)) return;
            const role = presetRole(el);
            if (role === 'update') keep = el;
            else if (role) more.push({ el, role, icon: PRESET_ICONS[role], danger: role === 'delete' });
        });
        if (!keep || !more.length) return;
        more.sort((a, b) => PRESET_ROLES.indexOf(a.role) - PRESET_ROLES.indexOf(b.role));
        more.forEach((m) => m.el.classList.add('ts-pm-hide'));
        // Header/button wrappers left with nothing visible are hidden too.
        new Set(more.map((m) => m.el.parentElement)).forEach((w) => {
            if (w && ![...w.children].some((c) => !c.classList.contains('ts-pm-hide') && !c.matches('input[type=file]') && getComputedStyle(c).display !== 'none')) w.classList.add('ts-pm-hide');
        });
        out.push({ row, keep, more });
    });
    return out;
}

// ---------- Drawer hooks (speed job) ----------
// CSS used to find these rows with a parent selector (slow: re-checked on every change). Now each known ST row gets a class
// once; ui/drawers.css styles the class. Marks the PARENT of each element (the row that holds it).
const DRAWER_HOOKS = [
    ['#world_editor_select', 'ts-wi-pick'],                          // World Info: "Pick to Edit" row
    ['#persona_search_bar', 'ts-persona-bar'],                       // Persona: Create + search row
    ['#auto_swipe_minimum_length', 'ts-autoswipe'],                  // User settings: auto-swipe section content
    ['label[for="extensions_notify_updates"]', 'ts-ext-head'],       // Extensions: title + bell row
    ['label[for="extensions_autoconnect"]', 'ts-ext-autoconn'],      // Extensions: auto-connect row
];
export function markDrawerHooks() {
    for (const [sel, cls] of DRAWER_HOOKS) document.querySelector(sel)?.parentElement?.classList.add(cls);
}

// ST's swipe gesture (left = new reply, right = back) fires on a swipe ANYWHERE in the chat screen,
// e.g. while scrolling the chip row above the message box (ST bug: its `.closest('.last_mes')` check is
// always true). Let the gesture through only when it starts on the last message; ST then runs as normal.
export function limitSwipeGesturesToLastMessage() {
    const guard = (e) => {
        const t = e.target;
        if (!(t instanceof Element) || !t.closest('#sheld')) return; // not ST's chat gesture: leave alone
        if (!t.closest('#chat .last_mes')) e.stopImmediatePropagation();
    };
    window.addEventListener('swiped-left', guard, true);
    window.addEventListener('swiped-right', guard, true);
}

// ---------- Chat data (RPG stats panel) ----------
/** ST's chat array for the open chat: [{ name, is_user, is_system, mes, swipe_id, ... }]. */
export const chatLog = () => ctx().chat || [];
/** Id of the open chat (changes when another chat opens). */
export const chatId = () => { try { return ctx().getCurrentChatId?.() || ''; } catch { return ''; } };
/** Put text into the message box (does not send), cursor at the end. */
export function putInInput(text) {
    const ta = $id('send_textarea');
    if (!ta) return false;
    ta.value = ta.value ? ta.value.replace(/\s*$/, ' ') + text : text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    wantFocusAt = performance.now();
    ta.focus();
    try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch { /* some keyboards refuse */ }
    return true;
}

// ---------- Card check (ui/card-check.js) ----------
/** Everything the card check needs to know about the open character and the AI settings. */
export async function cardCheckInfo() {
    const c = ctx();
    const chid = c.characterId;
    const ch = (chid !== undefined && chid !== null && chid !== '') ? c.characters[chid] : null;
    if (!ch) return null;
    let worldNames = [];
    try { worldNames = (await import('/scripts/world-info.js')).world_names || []; } catch { /* older ST */ }
    let regexAllowed = true;
    try { regexAllowed = (await import('/scripts/extensions/regex/engine.js')).isScopedScriptsAllowed(ch); } catch { /* no regex ext */ }
    const oai = c.chatCompletionSettings || {};
    const d = ch.data || {};
    const count = async (t) => { try { return await c.getTokenCountAsync(String(t || '')); } catch { return Math.ceil(String(t || '').length / 3.6); } };
    const constLore = (d.character_book?.entries || []).filter((e) => e.constant && e.enabled !== false).map((e) => e.content).join('\n');
    const cardTokens = await count([d.description, d.personality, d.scenario, d.system_prompt, d.post_history_instructions, d.mes_example, constLore].join('\n'));
    return {
        name: ch.name,
        api: c.mainApi,
        maxContext: c.mainApi === 'openai' ? Number(oai.openai_max_context) : Number(c.maxContext),
        maxReply: c.mainApi === 'openai' ? Number(oai.openai_max_tokens) : Number(c.amount_gen ?? NaN),
        streaming: c.mainApi === 'openai' ? !!oai.stream_openai : null,
        hasBook: !!d.character_book?.entries?.length,
        bookLinked: !!(d.extensions?.world && worldNames.includes(d.extensions.world)),
        hasRegex: !!d.extensions?.regex_scripts?.length,
        regexAllowed,
        cardTokens,
        description: d.description || '',
        hasOwnPrompt: !!(d.system_prompt || '').trim(),
        hasOwnInstr: !!(d.post_history_instructions || '').trim(),
        preferOwnPrompt: c.powerUserSettings?.prefer_character_prompt !== false,
        preferOwnInstr: c.powerUserSettings?.prefer_character_jailbreak !== false,
    };
}
/** Import the card's embedded lorebook and link it (ST's own "Import Card Lore"). */
export async function importCardLore() {
    const c = ctx();
    const wi = await import('/scripts/world-info.js');
    const chid = c.characterId;
    const ch = c.characters[chid];
    const book = ch?.data?.character_book?.name || `${ch?.name}'s Lorebook`;
    wi.checkEmbeddedWorld(chid);
    await wi.importEmbeddedWorldInfo(true);
    // ST links it through its character-world dropdown, which doesn't always stick on phones: link it directly too.
    if (ch?.data?.extensions?.world !== book) await c.writeExtensionField(chid, 'world', book);
}
/** Allow the card's own regex scripts (ST's "allow scoped scripts"). */
export async function allowCardRegex() {
    const c = ctx();
    const ch = c.characters[c.characterId];
    const rx = await import('/scripts/extensions/regex/engine.js');
    rx.allowScopedScripts(ch);
    c.saveSettingsDebounced();
}
/** Set Chat Completion "Max response length" (ST's own field, so ST saves it). */
export function setMaxReply(n) {
    const el = $id('openai_max_tokens');
    if (!el) return false;
    el.value = String(n);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
}
/** Set Chat Completion context size; unlocks ST's slider limit when needed. */
export function setMaxContext(n) {
    const unlock = $id('oai_max_context_unlocked');
    const range = $id('openai_max_context');
    if (!range) return false;
    if (Number(range.max) < n && unlock && !unlock.checked) unlock.click();
    range.value = String(n);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    return Number(range.value) === n;
}

/** The user's persona name ({{user}}). */
export const userName = () => ctx().name1 || '';

/** ST focuses the message box by itself (e.g. when a character/chat opens), which pops the phone keyboard up
 *  (owner 2026-12-06). Allow focus only right after the person touched the message box area, or when
 *  TavernShell asks for it (putInInput). */
let wantFocusAt = 0;
export function noAutoKeyboard() {
    const ta = $id('send_textarea');
    if (!ta) return;
    let tappedAt = 0;
    const mark = (e) => { if (e.target === ta || e.target.closest?.('#send_form, #form_sheld')) tappedAt = performance.now(); };
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('keydown', mark, true);
    document.addEventListener('focusin', (e) => {
        if (e.target !== ta) return;
        const now = performance.now();
        if (now - tappedAt < 1000 || now - wantFocusAt < 1000) return;
        // after ST's own focus code finishes (jQuery trigger('focus') re-focuses once)
        setTimeout(() => { if (document.activeElement === ta && performance.now() - tappedAt > 1000) ta.blur(); }, 30);
    }, true);
}


// ---------- Main prompt switch (ui/prompt-mode.js) ----------
// Chat Completion's "Main Prompt" (identifier 'main') and "Post-History Instructions" (identifier 'jailbreak')
// live in ST's prompt manager. Reading/writing them here keeps ST's own UI and saving in charge.
async function promptManager() {
    try { return (await import('/scripts/openai.js')).promptManager || null; } catch { return null; }
}
/** { main, post } texts, or null when not on Chat Completion / not ready. */
export async function getMainPrompts() {
    if (ctx().mainApi !== 'openai') return null;
    const pm = await promptManager();
    const m = pm?.getPromptById('main'), j = pm?.getPromptById('jailbreak');
    if (!m) return null;
    return { main: m.content ?? '', post: j?.content ?? '' };
}
/** Write both texts into ST's prompt manager and save, as if typed in ST's own editor. */
export async function setMainPrompts({ main, post }) {
    const pm = await promptManager();
    const m = pm?.getPromptById('main'), j = pm?.getPromptById('jailbreak');
    if (!m) return false;
    m.content = main;
    if (j && post != null) j.content = post;
    try { await pm.saveServiceSettings(); } catch { ctx().saveSettingsDebounced(); }
    try { pm.render(false); } catch { /* panel closed */ }
    return true;
}
/** The open character's card text where an RPG stats block would show (description + first message). */
export function cardText() {
    const c = ctx();
    const ch = (c.characterId !== undefined && c.characterId !== null && c.characterId !== '') ? c.characters[c.characterId] : null;
    return ch ? `${ch.data?.description || ch.description || ''}\n${ch.first_mes || ch.data?.first_mes || ''}` : '';
}

// ---------- RPG chats (ui/rpg-mode.js) ----------
/** What the open character's card says about itself: tags (card + ST's tag list) and its text. null in group chats. */
export function cardRpgInfo() {
    const c = ctx();
    if (c.groupId) return null;
    const ch = (c.characterId !== undefined && c.characterId !== null && c.characterId !== '') ? c.characters[c.characterId] : null;
    if (!ch) return null;
    const d = ch.data || {};
    const tags = new Set((d.tags || ch.tags || []).map((t) => String(t).trim()));
    try {
        for (const id of (c.tagMap?.[ch.avatar] || [])) {
            const t = (c.tags || []).find((x) => x.id === id);
            if (t?.name) tags.add(String(t.name).trim());
        }
    } catch { /* tags not loaded */ }
    const text = [d.description ?? ch.description, d.personality ?? ch.personality, d.scenario ?? ch.scenario,
        d.first_mes ?? ch.first_mes, d.system_prompt, d.creator_notes ?? ch.creatorcomment].filter(Boolean).join('\n');
    return { tags: [...tags], text };
}
/** Per-chat value saved inside the chat file (ST's chat metadata), so it follows the chat. */
export function chatMeta(key) {
    return ctx().chatMetadata?.[key];
}
export function setChatMeta(key, value) {
    const c = ctx();
    if (!c.chatMetadata) return false;
    if (value == null) delete c.chatMetadata[key]; else c.chatMetadata[key] = value;
    (c.saveMetadataDebounced || c.saveMetadata)?.();
    return true;
}
/** A note added to what the AI receives, just above the newest messages (ST's extension prompt, system role).
 *  Empty text removes it. Not saved anywhere: TavernShell sets it again for each chat. */
export function setInjection(key, text, depth = 1) {
    try { ctx().setExtensionPrompt(key, text || '', 1 /* IN_CHAT */, depth, false, 0 /* SYSTEM */); return true; } catch { return false; }
}

// ---------- Memories (v0.4.0) ----------
/** Pinned memories of the open chat (saved in the chat file under 'ts_memories'). */
export function memories() {
    const v = chatMeta('ts_memories');
    return Array.isArray(v) ? v : [];
}
export function setMemories(list) {
    return setChatMeta('ts_memories', list && list.length ? list : null);
}
/** { who, text, date } of one message in the open chat, from ST's chat array (null if missing). */
export function messageInfo(mesId) {
    const m = ctx().chat?.[Number(mesId)];
    return m ? { who: m.name || '', text: String(m.mes || ''), date: m.send_date ?? '' } : null;
}
// ---------- Transitions (v0.4.0) ----------
/** Call fn() once ST finishes opening/closing a chat (CHAT_CHANGED). Returns an off() function. */
export function onceChatChanged(fn) {
    const c = ctx();
    const type = c.eventTypes.CHAT_CHANGED;
    const h = () => { c.eventSource.removeListener?.(type, h); fn(); };
    c.eventSource.on(type, h);
    return () => c.eventSource.removeListener?.(type, h);
}
/** Call fn() once the Characters panel switches between the list and a character's page. Returns an off() function. */
export function onceCharPageToggled(fn) {
    const list = $id('rm_characters_block');
    if (!list) return () => {};
    const was = list.style.display;
    const mo = new MutationObserver(() => { if (list.style.display !== was) { mo.disconnect(); fn(); } });
    mo.observe(list, { attributes: true, attributeFilter: ['style'] });
    return () => mo.disconnect();
}
/** The picture where the Characters panel shows the open character, the top bar avatar, and the character list. */
export const topbarAvatarEl = () => document.querySelector('#ts-topbar .ts-tb-avatar');
export const chatScrollerEl = () => $id('chat');

// ---------- Director / Ideas (v0.5.0) ----------
/** The AI writes its next reply now (ST's own send button with an empty box: no new user message). False while a reply is running. */
export function replyNow() {
    if (isGenerating()) return false;
    return click('#send_but');
}
/** Name of the character (or group) the open chat is with. */
export const charName = () => ctx().name2 || '';
// ---------- Dice (v0.5.0) ----------
/** Add text to what is already in the message box (a space/newline first when it is not empty). Returns the new text, or null. */
export function appendToComposer(text) {
    const ta = $id('send_textarea');
    if (!ta) return null;
    const cur = ta.value;
    ta.value = cur && cur.trim() ? cur.replace(/\s+$/, '') + (cur.includes('\n') ? '\n' : ' ') + text : text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return ta.value;
}
// ---------- Recap (v0.5.0) ----------
/** The saved recap of the open chat: { text, upto, at, send } or null (chat file key 'ts_recap'). */
export function recap() {
    const v = chatMeta('ts_recap');
    return v && typeof v.text === 'string' && v.text ? v : null;
}
export function setRecap(value) { return setChatMeta('ts_recap', value || null); }
/** Plain text of the open chat for the AI to summarise: messages from index `from` on, hidden/system ones skipped,
 *  code blocks and "thinking" blocks removed, each message cut to `perMsg` chars, newest kept when over `maxChars`.
 *  Returns { text, total (messages in the chat), used (messages in the text) }. */
export function chatTranscript({ from = 0, perMsg = 600, maxChars = 6000 } = {}) {
    const chat = ctx().chat || [];
    const strip = (s) => String(s || '')
        .replace(/<(think|thinking|thought)>[\s\S]*?(<\/\1>|$)/gi, ' ')
        .replace(/```[\s\S]*?(```|$)/g, ' ')
        .replace(/\s+/g, ' ').trim();
    const lines = [];
    for (let i = Math.max(0, from); i < chat.length; i++) {
        const m = chat[i];
        if (!m || m.is_system) continue;
        let t = strip(m.mes);
        if (!t) continue;
        if (t.length > perMsg) t = t.slice(0, perMsg).replace(/\s+\S*$/, '') + '…';
        lines.push(`${m.name || (m.is_user ? 'User' : 'Character')}: ${t}`);
    }
    const out = [];
    let len = 0;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (len + lines[i].length + 1 > maxChars && out.length) break;
        out.unshift(lines[i].slice(0, maxChars)); len += lines[i].length + 1;
    }
    return { text: out.join('\n'), total: chat.length, used: out.length };
}
// ---------- Chat search, bookmarks, backup (v0.4.2) ----------
const post = (url, body) => fetch(url, { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify(body) });
/** Every character: { id (index in ST's list), avatar (file name), name }. */
export function allCharacters() {
    return (ctx().characters || []).map((c, id) => ({ id, avatar: c.avatar, name: c.name || '' })).filter((c) => c.avatar);
}
/** Every group: { id, name, chats: [chat ids] }. */
export function allGroups() {
    return (ctx().groups || []).map((g) => ({ id: g.id, name: g.name || 'Group', chats: Array.isArray(g.chats) ? g.chats : [] }));
}
/** Which chat is open: { kind: 'char'|'group', avatar, groupId, file, name } or null (home screen). */
export function currentChatRef() {
    const c = ctx();
    const file = c.chatId || '';
    if (c.groupId) { const g = (c.groups || []).find((x) => x.id === c.groupId); return { kind: 'group', avatar: '', groupId: c.groupId, file, name: g?.name || 'Group' }; }
    const ch = c.characters?.[c.characterId];
    if (!ch || !file) return null;
    return { kind: 'char', avatar: ch.avatar, groupId: '', file, name: ch.name || '' };
}
/** ST's own chat search for one character or group. Returns [{ file_name, file_size, message_count, last_mes, preview_message }]. */
export async function searchChatFiles(query, { avatar = '', groupId = '' } = {}) {
    const r = await post('/api/chats/search', groupId ? { query, group_id: groupId } : { query, avatar_url: avatar });
    if (!r.ok) return [];
    const j = await r.json().catch(() => []);
    return Array.isArray(j) ? j : [];
}
/** All messages of one saved chat (without the first metadata line): [{ name, is_user, mes, send_date }]. */
export async function loadChatMessages({ avatar = '', groupId = '', file = '', name = '' }) {
    const r = groupId
        ? await post('/api/chats/group/get', { id: file })
        : await post('/api/chats/get', { ch_name: name, file_name: file, avatar_url: avatar });
    if (!r.ok) return [];
    const j = await r.json().catch(() => []);
    return Array.isArray(j) ? j.filter((m) => m && typeof m.mes === 'string') : [];
}
/** Open a saved chat (and its character or group). Resolves true when it is open. */
export async function openSavedChat({ kind = 'char', avatar = '', groupId = '', file = '' }) {
    const c = ctx();
    const cur = currentChatRef();
    if (cur && cur.file === file && (kind === 'group' ? cur.groupId === groupId : cur.avatar === avatar)) return true;
    if (isGenerating() && deferWhileBusy) {
        const who = (c.characters || []).find((x) => x.avatar === avatar)?.name || 'that chat';
        deferWhileBusy(() => openSavedChat({ kind, avatar, groupId, file }), who);
        return false;
    }
    if (kind === 'group') {
        await c.openGroupChat(groupId, file);
        return true;
    }
    const id = (c.characters || []).findIndex((x) => x.avatar === avatar);
    if (id < 0) return false;
    if (String(c.characterId) !== String(id)) await c.selectCharacterById(String(id), { switchMenu: false });
    if (ctx().chatId !== file) await ctx().openCharacterChat(file);
    return true;
}
/** Index of the message in the open chat with this send_date (fallback: the saved index when it still points at a message with the same start of text). */
export function findMessageIndex(sendDate, fallbackIdx = -1) {
    const chat = ctx().chat || [];
    const i = sendDate == null || sendDate === '' ? -1 : chat.findIndex((m) => String(m.send_date) === String(sendDate));
    if (i >= 0) return i;
    return fallbackIdx >= 0 && fallbackIdx < chat.length ? fallbackIdx : -1;
}
/** Scroll the open chat to message #idx (loads older messages when needed) and flash it. Returns true when found. */
export async function jumpToMessage(idx) {
    const chat = ctx().chat || [];
    if (idx < 0 || idx >= chat.length) return false;
    try { await ctx().executeSlashCommandsWithOptions(`/chat-jump ${idx}`, { handleParserErrors: false, handleExecutionErrors: false }); } catch { /* fall through */ }
    const mes = document.querySelector(`#chat .mes[mesid="${idx}"]`);
    if (mes) await keepInView(mes);
    return !!mes;
}
/** A long chat that just opened is still settling (messages above are drawn and change height), so ST's jump can land
 *  off the message. Look again for a short while and put it back. A touch or wheel stops it: the person is scrolling. */
async function keepInView(mes) {
    const box = $id('chat');
    let moved = false;
    const stop = () => { moved = true; };
    for (const t of ['touchstart', 'wheel']) box?.addEventListener(t, stop, { passive: true });
    for (let i = 0; box && i < 4 && !moved && mes.isConnected; i++) {
        await new Promise((r) => setTimeout(r, 300));
        const r = mes.getBoundingClientRect(), b = box.getBoundingClientRect();
        const seen = r.top >= b.top - 2 && (r.bottom <= b.bottom + 2 || r.top <= b.top + b.height / 3);
        if (!seen && !moved) box.scrollTop += r.top - b.top - Math.max(0, (b.height - r.height) / 2);
    }
    for (const t of ['touchstart', 'wheel']) box?.removeEventListener(t, stop);
}
/** Download a text file from the page (a real save to the phone's Downloads). */
export function downloadTextFile(name, text, mime = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Tags and folders (ui/library-tags.js)
export * from "./adapter-tags.js";
// Lighter copies of ST's heaviest CSS rules
export * from "./adapter-speed.js";

// ---------- Long chats (v0.5.0, ui/long-chat.js) ----------
/** ST's own "Message limit" (how many messages a chat shows at first; 0 = all). */
export function messageLimit() {
    const v = Number($id('chat_truncation')?.value);
    return Number.isFinite(v) ? v : null;
}
/** Sets ST's Message limit through its own slider (ST saves it like a drag). */
export function setMessageLimit(n) {
    const e = $id('chat_truncation');
    if (!e) return false;
    if (Number(e.value) === n) return true;
    e.value = String(n);
    e.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
}
/** True while ST has older messages it has not drawn yet (its "Show more messages" button exists). */
export const hasOlderMessages = () => !!$id('show_more_messages');
/** Taps ST's own "Show more messages"; resolves when ST has added them (or after ms). */
export function showOlderMessages(ms = 3000) {
    const btn = $id('show_more_messages');
    if (!btn) return Promise.resolve(false);
    return new Promise((resolve) => {
        const c = ctx();
        const type = c.eventTypes.MORE_MESSAGES_LOADED;
        const done = (v) => { clearTimeout(t); c.eventSource.removeListener?.(type, h); resolve(v); };
        const h = () => done(true);
        const t = setTimeout(() => done(false), ms);
        c.eventSource.on(type, h);
        btn.click();
    });
}
/** Removes the drawn messages above the newest `keep` (ST keeps them in its chat array; they come back through
 * "Show more messages"). Returns how many were removed. Does nothing while a message is being edited. */
export function dropOldDrawnMessages(keep) {
    const chat = $id('chat');
    if (!chat || chat.querySelector('.edit_textarea')) return 0;
    const mes = chat.querySelectorAll(':scope > .mes');
    const cut = mes.length - keep;
    if (cut <= 0) return 0;
    for (let i = 0; i < cut; i++) mes[i].remove();
    if (!$id('show_more_messages')) {
        const b = document.createElement('div');
        b.id = 'show_more_messages';
        b.textContent = 'Show more messages';
        chat.prepend(b);
    }
    return cut;
}

// ---------- The enlarged picture (ST's "zoomed avatar") ----------
// A tap outside the picture closes it, like its ✕. The tap does nothing else, so it can't press
// Stop, Send or a button that happens to be underneath. (The template copy of .zoomed_avatar is
// skipped: it sits inside #zoomed_avatar_template, not directly in body / #movingDivs.)
export function enableZoomOutsideClose() {
    const open = () => [...document.querySelectorAll(':is(body, #movingDivs) > .zoomed_avatar:not([data-ts-closing])')];
    let startedInside = false; // a drag that begins on the picture and ends outside it is not a tap outside
    document.addEventListener('pointerdown', (e) => { startedInside = !!e.target.closest?.('.zoomed_avatar'); }, true);
    document.addEventListener('click', (e) => {
        const zoomed = open();
        // A tap on a picture beside a message stays ST's: it switches to or closes that picture.
        if (!zoomed.length || startedInside || e.target.closest?.('.zoomed_avatar, .mes .avatar')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        zoomed.forEach((z) => { z.dataset.tsClosing = ''; z.querySelector('.dragClose')?.click(); });
    }, true);
}
