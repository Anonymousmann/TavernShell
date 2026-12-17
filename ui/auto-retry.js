// Auto-retry for "busy" AI errors (Google AI Studio: 503 overloaded / high demand / spike, 429 per-minute limit).
// Catches the failed reply before ST sees it, waits, and sends the same request again.
// Tells ui/gen-status.js what is happening (events ts:gen-retry / ts:gen-ok / ts:gen-fail); that pill in the chat
// replaces the old popups. Also hides ST's red error popup for these busy errors.

const GEN_URL = '/api/backends/chat-completions/generate';
// Retries come from the Appearance sheet (3 / 5 / 7 / 10, default 7). Waits: 2, 4, 6, 8, then 10 s each.
const waitFor = (n) => Math.min(2 * n, 10);
const BUSY = /overload|high demand|spike|unavailable|try again later|resource.?exhausted|rate.?limit|too many requests|\b(429|500|502|503|504)\b/i;
const NEVER = /per.?day|daily|billing|api key|permission|safety|blocked/i;  // retrying can't fix these

const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

// Short, readable reason from an error reply body (JSON or text).
function reasonOf(status, text) {
    let msg = '';
    try { const j = JSON.parse(text); msg = j?.error?.message || j?.message || j?.error || ''; } catch { msg = text; }
    msg = String(msg || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/overload|high demand|spike|unavailable|503/i.test(msg) || status === 503) return 'The AI is busy right now.';
    if (/per.?day|daily/i.test(msg)) return 'Daily limit reached for this model.';
    if (status === 429 || /rate.?limit|too many|exhausted/i.test(msg)) return 'Too many requests. Wait a minute.';
    if (/api key|permission|401|403/i.test(msg)) return 'API key problem. Check API settings.';
    if (/safety|blocked/i.test(msg)) return 'The AI blocked this reply (safety filter).';
    return msg.slice(0, 140) || `Error ${status}`;
}

function wait(sec, signal) {
    return new Promise((ok, fail) => {
        const id = setTimeout(ok, sec * 1000);
        signal?.addEventListener('abort', () => { clearTimeout(id); fail(new DOMException('Aborted', 'AbortError')); }, { once: true });
    });
}

// Google sometimes says how long to wait, e.g. "retryDelay": "23s"
function googleDelay(text) {
    const m = /retryDelay"?\s*:\s*"?(\d+)/i.exec(text);
    return m ? Math.min(Number(m[1]) + 1, 30) : 0;
}

// ST's "Test Message" button in API settings sends exactly one message: "Hi". Leave it alone.
function isApiTest(init) {
    try {
        const m = JSON.parse(init?.body || '{}').messages;
        return Array.isArray(m) && m.length === 1 && m[0]?.content === 'Hi';
    } catch { return false; }
}

function isRetryable(status, text) {
    if (NEVER.test(text)) return false;
    if ([429, 502, 503, 504].includes(status)) return true;
    return BUSY.test(text);  // ST sends Google's non-stream errors as plain 500
}

export function init(api) {
    if (!api.active) return;
    if (window.__tsAutoRetry) return;
    window.__tsAutoRetry = true;

    const realFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : input?.url || '';
        if (!url.includes(GEN_URL) || isApiTest(init)) return realFetch(input, init);
        const retries = api.settings.autoRetry === false ? 0
            : [3, 5, 7, 10].includes(api.settings.retryCount) ? api.settings.retryCount : 7;
        const MAX_TRIES = retries + 1;

        const signal = init?.signal;
        let res;
        for (let tryNo = 1; tryNo <= MAX_TRIES; tryNo++) {
            try {
                res = await realFetch(input, init);
            } catch (err) {
                if (err?.name !== 'AbortError') emit('ts:gen-fail', { reason: 'No connection to SillyTavern or the AI.' });
                throw err;
            }
            if (res.ok) {
                emit('ts:gen-ok', { tries: tryNo });
                return res;
            }
            const text = await res.clone().text().catch(() => '');
            if (!isRetryable(res.status, text) || tryNo === MAX_TRIES) break;
            const sec = googleDelay(text) || waitFor(tryNo);
            emit('ts:gen-retry', { n: tryNo, max: MAX_TRIES - 1, sec });
            await wait(sec, signal);   // pressing Stop cancels the wait
        }
        if (res && !res.ok) {
            const text = await res.clone().text().catch(() => '');
            if (isRetryable(res.status, text)) window.__tsHideBusyError = Date.now();
            emit('ts:gen-fail', { reason: reasonOf(res.status, text), status: res.status });
        }
        return res;
    };

    // Hide ST's red popup for busy errors (only the one right after we gave up, so real errors still show).
    const t = window.toastr;
    if (t?.error) {
        const realError = t.error.bind(t);
        t.error = function (msg, title, opts) {
            // ST's popup comes right after the failed reply we passed back
            if (Date.now() - (window.__tsHideBusyError || 0) < 4000) { window.__tsHideBusyError = 0; return null; }
            return realError(msg, title, opts);
        };
    }
}
