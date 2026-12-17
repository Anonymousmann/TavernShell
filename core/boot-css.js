// Loading screen look (owner, 2026-11-29). One generator, two uses:
//  1) '#preloader' → uploaded to ST as user/files/ts-boot.css and pulled in by ST's own user.css hook,
//     so the loading screen is TavernShell's from the very first moment (no ST file is edited).
//  2) '#ts-boot'   → the overlay index.js shows when TavernShell arrives, then fades into the app.
// Only transform/opacity animate (they run off the main thread, so they don't slow ST's loading).

/** Bump when the generated CSS changes, so every user's saved file is rewritten once. */
export const BOOT_VER = 5;

const SAFE = /^(#[0-9a-f]{3,8}|rgba?\([0-9.,\s%]+\))$/i;
const col = (v, d) => (typeof v === 'string' && SAFE.test(v.trim()) ? v.trim() : d);

/** look = { skin: 'original'|'studio', mood: 'candle'|'neon'|'cine', bg, ink, mut, ac, ac2 } */
export function bootCss(look, sel = '#preloader') {
    const bg = col(look.bg, '#0f1115'), ink = col(look.ink, '#e8eaf0'), ac = col(look.ac, '#6d78ff');
    const ac2 = col(look.ac2, ac);
    const mood = look.skin === 'studio' ? ({ candle: 1, neon: 1, cine: 1 }[look.mood] ? look.mood : 'candle')
        : look.skin === 'halo' ? 'halo' : 'original';
    const S = sel;
    const font = {
        original: '600 24px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
        candle: '600 30px/1 "TS Fraunces",Fraunces,"Noto Serif",Georgia,serif',
        neon: '700 30px/1 "TS Outfit",Outfit,system-ui,sans-serif',
        cine: '700 30px/1 "TS Inter Tight","Inter Tight",system-ui,sans-serif',
        halo: '600 28px/1 "TS Sora",Sora,system-ui,sans-serif',
    }[mood];
    // Studio's bundled heading font (look.font = its URL inside the extension), so the loader matches the app.
    const fam = { candle: ['TS Fraunces', 600], neon: ['TS Outfit', 700], cine: ['TS Inter Tight', 700], halo: ['TS Sora', 600] }[mood];
    const face = fam && typeof look.font === 'string' && /^\/[\w\/.%-]+\.woff2$/.test(look.font)
        ? `@font-face{font-family:"${fam[0]}";src:url("${look.font}") format("woff2");font-weight:${fam[1]};font-display:block}` : '';
    const base = `
${S}{--tsb-on:1;background:${bg}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;display:grid!important;place-items:center;overflow:hidden;color:${ink};opacity:1}
${S}::before,${S}::after{content:"";grid-area:1/1;pointer-events:none}
${S}::after{content:"TavernShell";font:${font};letter-spacing:.02em;color:${ink};white-space:nowrap;position:relative;z-index:1}
@keyframes tsb-spin{to{transform:rotate(1turn)}}
@keyframes tsb-breathe{from{opacity:.55}to{opacity:1}}
@media (prefers-reduced-motion:reduce){${S}::before,${S}::after{animation:none!important}}
#loader.splash-screen{opacity:0!important}
.popup:has(#loader.splash-screen){background:transparent!important;border:0!important;box-shadow:none!important}
.popup:has(#loader.splash-screen)::backdrop{background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
`;
    const d = `animation-delay:var(--tsb-d,0s)`;
    const looks = {
        // Original: accent ring turning above the name; the name breathes.
        original: `
${S}::before{width:58px;height:58px;margin-top:-96px;border-radius:50%;
  background:conic-gradient(from 0deg,transparent 0 30%,${ac2} 70%,${ac});
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));
          mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));
  filter:drop-shadow(0 0 10px ${ac});animation:tsb-spin 1.1s linear infinite;${d}}
${S}::after{margin-top:40px;animation:tsb-breathe 1.6s ease-in-out infinite alternate;${d}}`,
        // Candlelit: a warm flame that flickers above a serif name.
        candle: `
${S}{background:radial-gradient(120% 70% at 50% 42%,color-mix(in srgb,${ac} 14%,${bg}),${bg} 62%)!important}
${S}::before{width:34px;height:54px;margin-top:-110px;border-radius:50% 50% 50% 50%/62% 62% 38% 38%;
  background:radial-gradient(circle at 50% 72%,#fff6d8 0 16%,${ac} 46%,${ac2} 74%,transparent 76%);
  transform-origin:50% 100%;filter:drop-shadow(0 0 16px ${ac}) drop-shadow(0 0 40px ${ac2});
  animation:tsb-flick 1.7s ease-in-out infinite alternate;${d}}
${S}::after{margin-top:40px;animation:tsb-breathe 2.4s ease-in-out infinite alternate;${d}}
@keyframes tsb-flick{0%{transform:scale(1,1)}35%{transform:scale(.93,1.07) rotate(-2deg)}70%{transform:scale(1.05,.95) rotate(1.5deg)}100%{transform:scale(.97,1.04)}}`,
        // Neon night: the name glows and flickers like a sign inside a slowly pulsing ring.
        neon: `
${S}{background:radial-gradient(90% 60% at 50% 50%,color-mix(in srgb,${ac2} 16%,${bg}),${bg} 70%)!important}
${S}::before{width:210px;height:210px;border-radius:50%;border:2px solid ${ac};
  box-shadow:0 0 18px ${ac},inset 0 0 18px ${ac};animation:tsb-ring 2.8s ease-in-out infinite;${d}}
${S}::after{color:#fff;text-shadow:0 0 6px ${ac},0 0 18px ${ac},0 0 42px ${ac2};animation:tsb-sign 4s linear infinite;${d}}
@keyframes tsb-ring{0%,100%{transform:scale(.9);opacity:.45}50%{transform:scale(1.04);opacity:1}}
@keyframes tsb-sign{0%,18%,22%,62%,64%,100%{opacity:1}20%,63%{opacity:.35}}`,
        // Cinematic: soft colour light drifting behind a big name that settles into place.
        cine: `
${S}::before{position:absolute;left:50%;top:50%;width:240%;aspect-ratio:1;height:auto;border-radius:50%;
  background:radial-gradient(circle at 35% 40%,color-mix(in srgb,${ac} 38%,transparent),transparent 42%),
             radial-gradient(circle at 65% 62%,color-mix(in srgb,${ac2} 30%,transparent),transparent 40%);
  animation:tsb-drift 9s ease-in-out infinite alternate;${d}}
${S}::after{animation:tsb-settle 2.6s cubic-bezier(.16,1,.3,1) both,tsb-breathe 2.2s 2.6s ease-in-out infinite alternate}
@keyframes tsb-drift{from{transform:translate(-53%,-52%) rotate(0)}to{transform:translate(-47%,-47%) rotate(40deg)}}
@keyframes tsb-settle{from{transform:scale(1.12);opacity:0}to{transform:none;opacity:1}}`,
        // Halo: a thin ring of light around the name; a bright arc travels the ring, the ring breathes.
        halo: `
${S}{background:radial-gradient(70% 50% at 50% 46%,color-mix(in srgb,${ac} 12%,${bg}),${bg} 70%)!important}
${S}::before{width:220px;height:220px;border-radius:50%;
  background:conic-gradient(from 0deg,transparent 0 62%,${ac} 92%,#fff 100%);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.5px));
          mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.5px));
  filter:drop-shadow(0 0 8px ${ac});animation:tsb-spin 1.6s linear infinite;${d}}
${S}::after{letter-spacing:-.01em;animation:tsb-breathe 1.8s ease-in-out infinite alternate;${d}}`,
    };
    return `/* TavernShell loading screen (made by TavernShell, safe to delete) */${face}${base}${looks[mood]}\n`;
}

/** The empty file used when TavernShell is off (Classic mode): ST's own loading screen comes back. */
export const BOOT_OFF = '/* TavernShell is off: SillyTavern\'s own loading screen. */\n';
