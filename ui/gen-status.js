// Reply status pill at the bottom of the chat, instead of popups:
//   Thinking… (spinner) → AI busy, retrying 2/7 in 4s (spinning arrows) → Reply failed + reason + [Try again] [×]
// It hides as soon as the reply starts appearing. Error popups that come while a reply is being made
// are swallowed and their text is shown in the pill instead.
// Events: ST's GENERATION_* / STREAM_TOKEN_RECEIVED / MESSAGE_RECEIVED / CHAT_CHANGED, and
// ts:gen-retry / ts:gen-ok / ts:gen-fail from ui/auto-retry.js.

export function init(api) {
    if (!api.active) return;
    const st = api.st;
    const chat = st.chatEl();
    if (!chat) return;

    const pill = document.createElement('div');
    pill.className = 'ts-gen-status';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');
    pill.hidden = true;
    pill.innerHTML = `
        <div class="ts-gs-row">
            <span class="ts-gs-ico"><i class="fa-solid fa-circle-notch fa-spin"></i></span>
            <span class="ts-gs-text"></span>
            <span class="ts-gs-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        </div>
        <div class="ts-gs-reason" hidden></div>
        <div class="ts-gs-actions" hidden>
            <button type="button" class="ts-gs-retry"><i class="fa-solid fa-rotate-right"></i><span>Try again</span></button>
            <button type="button" class="ts-gs-close" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>
        </div>`;
    const icon = pill.querySelector('.ts-gs-ico i');
    const textEl = pill.querySelector('.ts-gs-text');
    const reasonEl = pill.querySelector('.ts-gs-reason');
    const actions = pill.querySelector('.ts-gs-actions');

    let state = 'idle';       // idle | thinking | retrying | failed
    let failedAt = 0;
    let countdown = null;

    function keepLast() {
        if (!pill.hidden && chat.lastElementChild !== pill) chat.appendChild(pill);
    }
    new MutationObserver(keepLast).observe(chat, { childList: true });

    function stopCountdown() { if (countdown) { clearInterval(countdown); countdown = null; } }

    function show(next, opts = {}) {
        stopCountdown();
        state = next;
        pill.dataset.state = next;
        pill.classList.toggle('ts-gs-typing', next === 'thinking' && !opts.label);
        if (next === 'idle') { pill.hidden = true; pill.remove(); return; }
        reasonEl.hidden = next !== 'failed';
        actions.hidden = next !== 'failed';
        if (next === 'thinking') {
            icon.className = 'fa-solid fa-circle-notch fa-spin';
            const who = st.getCharacter()?.name;
            textEl.textContent = opts.label || (who ? `${who} is writing` : 'Thinking…');
        } else if (next === 'retrying') {
            icon.className = 'fa-solid fa-rotate fa-spin';
            let left = Math.max(1, Math.round(opts.sec || 1));
            const draw = () => { textEl.textContent = `AI busy · retrying ${opts.n}/${opts.max}${left > 0 ? ` in ${left}s` : '…'}`; };
            draw();
            countdown = setInterval(() => { left -= 1; draw(); if (left <= 0) stopCountdown(); }, 1000);
        } else if (next === 'failed') {
            failedAt = Date.now();
            icon.className = 'fa-solid fa-triangle-exclamation';
            textEl.textContent = 'Reply failed';
            reasonEl.textContent = opts.reason || 'Something went wrong.';
        }
        const wasHidden = pill.hidden;
        pill.hidden = false;
        if (wasHidden) {
            chat.appendChild(pill);
            pill.classList.remove('ts-gs-in');
            void pill.offsetWidth;
            pill.classList.add('ts-gs-in');
            // Keep the pill in view if the user is at the bottom of the chat.
            if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < 160) chat.scrollTop = chat.scrollHeight;
        }
    }

    const busy = () => state === 'thinking' || state === 'retrying';

    pill.querySelector('.ts-gs-retry').addEventListener('click', () => { show('idle'); st.retryReply(); });
    pill.querySelector('.ts-gs-close').addEventListener('click', () => show('idle'));

    const on = (k, fn) => { try { st.on(k, fn); } catch { /* event missing in this ST */ } };
    on('GENERATION_STARTED', (type, _opts, dryRun) => {
        if (dryRun || type === 'quiet') return;
        show('thinking', { label: type === 'impersonate' ? 'Writing as you…' : type === 'continue' ? 'Continuing…' : '' });
    });
    // Reply text is arriving: the message itself shows progress now.
    on('STREAM_TOKEN_RECEIVED', () => { if (busy()) show('idle'); });
    on('MESSAGE_RECEIVED', () => { if (busy()) show('idle'); });
    on('GENERATION_ENDED', () => { if (busy()) show('idle'); });
    on('GENERATION_STOPPED', () => { if (state !== 'failed') show('idle'); });
    on('CHAT_CHANGED', () => show('idle'));

    document.addEventListener('ts:gen-retry', (e) => { if (state !== 'idle') show('retrying', e.detail || {}); });
    document.addEventListener('ts:gen-ok', () => { if (state === 'retrying') show('thinking', { label: 'Got through, thinking…' }); });
    document.addEventListener('ts:gen-fail', (e) => show('failed', { reason: e.detail?.reason }));

    // Error / warning popups while a reply is being made (or just failed) go into the pill instead.
    const t = window.toastr;
    const clean = (m) => String(m ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    for (const kind of ['error', 'warning']) {
        if (typeof t?.[kind] !== 'function') continue;
        const real = t[kind].bind(t);
        t[kind] = function (msg, title, opts) {
            const recentFail = state === 'failed' && Date.now() - failedAt < 6000;
            if (busy() || recentFail) {
                if (kind === 'error' && busy()) show('failed', { reason: clean(msg) || clean(title) });
                return null;
            }
            return real(msg, title, opts);
        };
    }
}
