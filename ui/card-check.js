// "Check card" (+ menu / Halo ✦ chips; owner 2026-12-06): checks whether this chat's card can run well with the current
// AI settings and lists what is missing, each with a Fix button where TavernShell can fix it through ST's own controls.
// Checks: AI connected, card lorebook imported + linked, card regex allowed, context size, reply length,
// "RPG chat" on/off for this chat (ui/rpg-mode.js), and for RPG chats whether the AI's latest reply kept the block.
// Reuses the RPG sheet's look (ui/rpg-hud.css: .ts-rpg-*). Classic mode: nothing.

import { rpgState, setRpgChat } from './rpg-mode.js';

const RPG_RE = /```rpg[^\n]*\n[\s\S]*?(?:```|$)/i;

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    let openNow = false;

    const root = el('div', 'ts-rpg ts-chk');
    root.hidden = true;
    root.innerHTML = `
        <div class="ts-rpg-scrim"></div>
        <section class="ts-rpg-sheet" role="dialog" aria-modal="true" aria-label="Card check">
            <div class="ts-rpg-handle"><span></span></div>
            <header class="ts-rpg-head">
                <div class="ts-rpg-who"><b class="ts-rpg-name">Card check</b><small class="ts-rpg-when"></small></div>
                <button type="button" class="ts-rpg-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </header>
            <div class="ts-chk-sum"></div>
            <div class="ts-rpg-body ts-chk-list"></div>
        </section>`;
    document.body.append(root);
    const sheet = root.querySelector('.ts-rpg-sheet');
    const list = root.querySelector('.ts-chk-list');
    const sum = root.querySelector('.ts-chk-sum');

    function show() {
        root.hidden = false; openNow = true;
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ts-open')));
    }
    function hide() {
        if (!openNow) return;
        openNow = false; root.classList.remove('ts-open');
        const done = () => { if (!openNow) root.hidden = true; };
        sheet.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 300);
    }
    root.querySelector('.ts-rpg-scrim').addEventListener('click', hide);
    root.querySelector('.ts-rpg-close').addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

    // one row: state ok | warn | bad | info
    function row(state, title, detail, fix) {
        const r = el('div', `ts-chk-row ts-chk-${state}`);
        const icon = { ok: 'fa-circle-check', warn: 'fa-triangle-exclamation', bad: 'fa-circle-xmark', info: 'fa-circle-info' }[state];
        r.innerHTML = `<i class="fa-solid ${icon}"></i>`;
        const tx = el('div', 'ts-chk-tx');
        tx.append(el('b', null, title));
        if (detail) tx.append(el('small', null, detail));
        r.append(tx);
        if (fix) {
            const b = el('button', 'ts-chk-fix', fix.label);
            b.type = 'button';
            b.addEventListener('click', async () => {
                b.disabled = true; b.textContent = '…';
                try { await fix.run(); } catch (e) { console.warn('[TavernShell] card check fix failed', e); }
                setTimeout(run, 600);
            });
            r.append(b);
        }
        return r;
    }

    async function run() {
        list.replaceChildren(el('p', 'ts-rpg-empty', 'Checking…'));
        const info = await st.cardCheckInfo().catch(() => null);
        if (!info) {
            list.replaceChildren(el('p', 'ts-rpg-empty', 'Open a character chat first (group chats are not checked).'));
            sum.textContent = '';
            return;
        }
        root.querySelector('.ts-rpg-when').textContent = info.name;
        const rows = [];
        const m = st.getModelInfo();
        rows.push(m.connected
            ? row('ok', 'AI connected', m.model ? `${m.api} · ${m.model}` : m.api)
            : row('bad', 'AI not connected', 'Open API connections and connect, then check again.'));
        const model = (m.model || '').toLowerCase();
        const big = info.cardTokens > 2500 || /```rpg/i.test(info.description);
        if (m.connected && model) {
            const light = /(lite|mini|nano|tiny|small|haiku|flash-8b|[^\d](1|2|3|4|7|8|9)b\b|gemma)/.test(model);
            if (light && big) rows.push(row('warn', 'Light AI model for a big card', `${m.model} is a fast, cheap model. On long or rule-heavy cards it tends to forget rules (stats block, costs) and drift from the story. Better: a full model (e.g. Gemini Flash or Pro instead of Flash-Lite).`));
            else if (light) rows.push(row('info', 'Light AI model', `${m.model}: fine for simple chats; switch up if replies feel flat.`));
            else rows.push(row('ok', 'Model strength', `${m.model} should handle this card.`));
        }

        if (info.hasBook) {
            rows.push(info.bookLinked
                ? row('ok', 'Card lorebook is on', 'Story notes the AI looks up while you play.')
                : row('bad', 'Card lorebook is not imported', 'The card carries story notes, but SillyTavern only uses them after importing.',
                    { label: 'Import', run: () => st.importCardLore() }));
        }
        if (info.hasRegex) {
            rows.push(info.regexAllowed
                ? row('ok', 'Card scripts allowed', 'They keep old data out of the AI\'s memory.')
                : row('warn', 'Card scripts not allowed', 'Without them, old stats blocks fill the AI\'s memory faster.',
                    { label: 'Allow', run: () => st.allowCardRegex() }));
        }

        // RPG chat? (ui/rpg-mode.js) Shown first among the story rows, with a per-chat switch.
        const rs = rpgState(st);
        const isRpgCard = rs.rpg;
        const auto = { label: 'Auto', run: async () => setRpgChat(st, null) };
        if (rs.rpg) rows.push(row(rs.native ? 'ok' : 'info', 'RPG chat: stats panel on',
            rs.native ? `${rs.why}.` : `Because ${rs.why}. The AI is asked to add a stats block to each reply; the panel shows from the next reply.`,
            rs.forced === 'on' ? auto : { label: 'Turn off', run: async () => setRpgChat(st, 'off') }));
        else rows.push(row('info', 'Not an RPG chat: no stats panel', `${rs.why[0].toUpperCase()}${rs.why.slice(1)}. Turn on if this is a game.`,
            rs.forced === 'off' ? auto : { label: 'Turn on', run: async () => setRpgChat(st, 'on') }));
        if (info.api === 'openai') {
            const active = api.settings.promptActive || 'mine';
            const mode = api.settings.promptMode || 'auto';
            if (isRpgCard) rows.push(active === 'rpg'
                ? row('ok', 'RPG main prompt is on', `Main prompt: ${mode === 'auto' ? 'Auto' : 'RPG'}. Your own prompt comes back for other cards.`)
                : row('bad', 'Your own main prompt is on', 'Its rules (format, length, no stats) don\'t fit an RPG chat with a stats panel.',
                    { label: 'Use RPG', run: async () => { api.settings.promptMode = 'auto'; api.save(); document.dispatchEvent(new CustomEvent('ts:prompt-sync')); } }));
            else rows.push(row('info', `Main prompt: ${active === 'rpg' ? 'RPG' : 'yours'}`, `Mode ${mode}. Change it in Appearance → Chat options.`));
        }
        const isRpg = isRpgCard;
        const needCtx = Math.max(8192, Math.ceil((info.cardTokens + 3000) / 1024) * 1024 * 2);
        if (Number.isFinite(info.maxContext) && info.maxContext > 0) {
            const detail = `Card ≈ ${info.cardTokens.toLocaleString()} tokens. Context ${info.maxContext.toLocaleString()}; good: ${needCtx.toLocaleString()}+.`;
            rows.push(info.maxContext >= needCtx
                ? row('ok', 'Memory (context) is big enough', detail)
                : row(info.maxContext >= info.cardTokens + 2000 ? 'warn' : 'bad', 'Memory (context) is small', `${detail} The AI forgets the story sooner.`,
                    info.api === 'openai' ? { label: `Set ${needCtx >= 32768 ? '32k' : (needCtx / 1024) + 'k'}`, run: () => st.setMaxContext(Math.max(needCtx, 32768)) } : null));
        }
        const needReply = isRpg ? 2000 : 800;
        if (Number.isFinite(info.maxReply) && info.maxReply > 0) {
            rows.push(info.maxReply >= needReply
                ? row('ok', 'Reply length is enough', `${info.maxReply} tokens.`)
                : row('bad', 'Reply length is too short', `${info.maxReply} tokens; this card needs ${needReply}+ (thinking models like Gemini use part of it to think${isRpg ? ', and the stats block comes last, so it gets cut' : ''}).`,
                    info.api === 'openai' ? { label: `Set ${needReply}`, run: () => st.setMaxReply(needReply) } : null));
        }

        if (isRpg) {
            const log = st.chatLog();
            const replies = log.filter((x) => x && !x.is_user && !x.is_system);
            const last = replies[replies.length - 1];
            if (replies.length <= 1) rows.push(row('info', 'Stats block: not tested yet', 'Send your first message; then check again.'));
            else if (RPG_RE.test(last?.mes || '')) rows.push(row('ok', 'AI keeps the stats block', 'The latest reply ended with it.'));
            else rows.push(row('bad', 'AI skipped the stats block', 'Swipe the last reply, or add an OOC note: "end with the ```rpg stats block". If it keeps skipping, the model is too weak for this card or the reply was cut (see Reply length).'));
        }

        list.replaceChildren(...rows);
        const bad = rows.filter((r) => r.classList.contains('ts-chk-bad')).length;
        const warn = rows.filter((r) => r.classList.contains('ts-chk-warn')).length;
        sum.className = `ts-chk-sum ${bad ? 'ts-chk-bad' : warn ? 'ts-chk-warn' : 'ts-chk-ok'}`;
        sum.textContent = bad ? `${bad} thing${bad > 1 ? 's' : ''} to fix` : warn ? 'Works; one thing could be better' : 'All good. This card is ready.';
    }

    document.addEventListener('ts:check-card', () => { show(); run(); });
}
