// Tags and folders (ui/library-tags.js). Part of the adapter: adapter.js re-exports this file, so the rule
// "only the adapter knows ST's ids and functions" still holds. Kept in its own file so it is easy to find.
//
// What ST already has, and we reuse (nothing is copied):
//  - tags: ctx().tags (the list) and ctx().tagMap (character avatar file -> tag ids)
//  - folders: a tag whose folder_type is OPEN or CLOSED (ST calls them "bogus folders"), shown as folder cards in the
//    list while the "Tags as folders" switch (#bogus_folders) is on
//  - filters: the real tag buttons in `.rm_tag_filter` (a click cycles on -> hidden -> off; ST filters the list itself)

const ctx = () => SillyTavern.getContext();
const FILTER = '#rm_characters_block .rm_tag_filter';
let tagsMod = null;
let scriptMod = null;
const loadTags = async () => (tagsMod ||= await import('/scripts/tags.js'));
const loadScript = async () => (scriptMod ||= await import('/script.js'));
const filterEl = (id) => document.querySelector(`${FILTER} .tag[id="${CSS.escape(String(id))}"]`);
const stateOf = (el) => (!el ? '' : el.classList.contains('selected') ? 'on' : el.classList.contains('excluded') ? 'off' : '');

/** The tag filter bar of the Characters list (ST rebuilds it when tags change). */
export const tagFilterBarEl = () => document.querySelector(FILTER);
/** The bar that holds ST's tag buttons: the place to add our own row under. */
export const tagControlsEl = () => document.querySelector('#rm_characters_block .rm_tag_controls');

/** Every tag with how many characters use it, plus whether folders are switched on. Counts only characters ST has loaded. */
export function tagLibrary() {
    const c = ctx();
    const have = new Set((c.characters || []).map((x) => x?.avatar).filter(Boolean));
    const counts = new Map();
    for (const [key, ids] of Object.entries(c.tagMap || {})) {
        if (!have.has(key) || !Array.isArray(ids)) continue;
        for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    }
    // One pass over ST's tag buttons instead of one DOM search per tag (a big library has hundreds of tags).
    const btn = new Map();
    document.querySelectorAll(`${FILTER} .tag:not(.actionable)`).forEach((e) => btn.set(e.id, e));
    const tags = (c.tags || []).map((t) => ({
        id: t.id,
        name: String(t.name ?? ''),
        folder: t.folder_type === 'OPEN' ? 'open' : t.folder_type === 'CLOSED' ? 'closed' : '',
        count: counts.get(t.id) || 0,
        state: stateOf(btn.get(t.id)),
        filterable: btn.has(t.id),
    }));
    return { tags, foldersOn: !!document.getElementById('bogus_folders')?.checked, total: have.size };
}

/** Turn a tag filter on ('on'), to "hide these" ('off') or off (''), by clicking ST's own tag button until it matches. */
export function setTagFilter(id, want) {
    const el = filterEl(id);
    if (!el) return false;
    for (let i = 0; i < 3 && stateOf(filterEl(id)) !== want; i++) (filterEl(id) || el).click();
    return stateOf(filterEl(id)) === want;
}
/** Clear every tag filter (favourites / groups / folder-only buttons too, like ST's own "clear filters"). Search text is kept. */
export function clearTagFilters() {
    const bar = tagFilterBarEl();
    if (!bar) return;
    bar.querySelectorAll('.tag.selected, .tag.excluded').forEach((el) => {
        for (let i = 0; i < 3 && (el.classList.contains('selected') || el.classList.contains('excluded')); i++) el.click();
    });
}

/** Tag ids of one character (by avatar file). */
export const charTagIds = (avatar) => [...(ctx().tagMap?.[avatar] || [])];
/** The character behind a list card (ST labels cards data-chid). */
export function cardCharacter(card) {
    const chid = card?.dataset?.chid ?? card?.getAttribute?.('chid') ?? card?.id?.replace(/^CharID/, '');
    const ch = ctx().characters?.[chid];
    return ch?.avatar ? { avatar: ch.avatar, name: ch.name || ch.avatar.replace(/\.[^.]+$/, ''), chid } : null;
}

const refreshList = async () => {
    try { (await loadScript()).printCharactersDebounced(); } catch { /* ST redraws on its own next time */ }
};
const refreshFilters = async () => {
    try { (await loadTags()).printTagFilters(); } catch { /* filter bar updates on next open */ }
};
const save = () => { try { ctx().saveSettingsDebounced?.(); } catch { /* ST saves later */ } };

/** Put one tag on / take it off a character with ST's own functions. */
export async function setCharTag(avatar, tagId, on) {
    const T = await loadTags();
    const tag = (ctx().tags || []).find((t) => t.id === tagId);
    if (!tag) return false;
    if (on) T.addTagsToEntity(tag, avatar); else T.removeTagFromEntity(tag, avatar);
    await refreshFilters();
    return true;
}

/** Make a tag (or return the one that already has this name, any capital letters). `folder`: '' | 'open' | 'closed'. */
export async function createTag(name, folder = '') {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return null;
    const c = ctx();
    const old = (c.tags || []).find((t) => String(t.name).toLowerCase() === clean.toLowerCase());
    if (old) return old.id;
    // Same fields ST gives a new tag (tags.js newTag).
    const t = {
        id: crypto.randomUUID(), name: clean, folder_type: folder === 'closed' ? 'CLOSED' : folder === 'open' ? 'OPEN' : 'NONE',
        filter_state: 'UNDEFINED', sort_order: Math.max(0, ...(c.tags || []).map((x) => Number(x.sort_order) || 0)) + 1,
        is_hidden_on_character_card: false, color: '', color2: '', create_date: Date.now(),
    };
    c.tags.push(t);
    save();
    if (folder) setFoldersOn(true);
    await refreshFilters();
    return t.id;
}

/** Make a tag a folder: '' = plain tag, 'open' = folder (characters stay in the main list too), 'closed' = folder (characters show only inside it). */
export async function setTagFolder(tagId, folder) {
    const t = (ctx().tags || []).find((x) => x.id === tagId);
    if (!t) return false;
    t.folder_type = folder === 'closed' ? 'CLOSED' : folder === 'open' ? 'OPEN' : 'NONE';
    if (folder) setFoldersOn(true);
    save();
    await refreshFilters();
    await refreshList();
    return true;
}

/** ST's "Tags as folders" switch (settings). */
export function setFoldersOn(on) {
    const cb = document.getElementById('bogus_folders');
    if (!cb || cb.checked === !!on) return;
    cb.checked = !!on;
    cb.dispatchEvent(new Event('input', { bubbles: true }));
    refreshList();
}
/** ST's own tag manager popup (rename, colours, delete, merge). */
export function openStTagManager() {
    const b = document.querySelector('#rm_characters_block .rm_tag_filter .manageTags');
    if (b) { b.click(); return true; }
    return false;
}
/** Call fn() when ST rebuilds or changes the tag buttons (tags added, filter turned on/off). Returns an off() function. */
export function watchTags(fn) {
    const bar = tagFilterBarEl();
    if (!bar) return () => {};
    const mo = new MutationObserver(fn);
    mo.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
}
/** Same for the "Tags as folders" switch. */
export function watchFolderSwitch(fn) {
    const cb = document.getElementById('bogus_folders');
    if (!cb) return () => {};
    cb.addEventListener('input', fn);
    return () => cb.removeEventListener('input', fn);
}
/** ST's bulk-select mode (✓✓ button) is on. Call fn(isOn) when it changes (and once now). */
export function watchBulkEdit(fn) {
    const b = document.getElementById('bulkEditButton');
    if (!b) return;
    const sync = () => fn(b.classList.contains('bulk_edit_overlay_active'));
    new MutationObserver(sync).observe(b, { attributes: true, attributeFilter: ['class'] });
    sync();
}
