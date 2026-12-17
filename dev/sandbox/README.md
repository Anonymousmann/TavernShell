# Sandbox: a real SillyTavern for tests

A real SillyTavern **1.19.1** (same as the owner's phone) with TavernShell linked in, 10 test characters
(1000×1400 pictures with fine lines, so blur is easy to spot), welcome screen skipped. Tests run as a phone:
390×844, 2.75× pixels, touch taps (so ST's touch handlers fire like on the phone).

Why: two bugs passed the old page-only tests and failed on the phone (cards labelled `data-chid`, not `chid`;
ST closing panels on touch-down). Both are caught here.

    bash dev/sandbox/setup.sh                 # once per session (clones ST, npm ci, cards, link, starts ST on :8000)
    python3 dev/sandbox/smoke.py              # 13 checks: Characters, cards, star + reload, one Back, name tap, sharp picture, errors
    python3 dev/sandbox/explore_import.py     # Explore import: stays open, avatar toast, Chat button (SKIN=studio|halo too)
    python3 dev/sandbox/smooth.py             # dropped frames with the CPU slowed 4× (≈ mid-range phone)

Screenshots: /tmp/ts-sandbox/. If ST is not running: `cd /home/claude/sandbox-st && node server.js --port 8000 --listen false --browserLaunchEnabled false &`.
Add a check to smoke.py for every bug the owner reports, so it can't come back.
