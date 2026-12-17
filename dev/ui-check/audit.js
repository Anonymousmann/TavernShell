// Runs inside the test page (injected by check.py). Returns a list of findings:
// { check, sel, sel2?, msg, key }
(function (VW) {
  const panel = document.querySelector('.drawer-content.openDrawer');
  const out = [];
  if (!panel) return [{ check: 'overflow', sel: 'page', msg: 'no open panel found', key: 'nopanel' }];
  const R = (e) => e.getBoundingClientRect();
  const r1 = (n) => Math.round(n * 10) / 10;

  function clipped(e) { // hidden by a collapsed/clipping ancestor (the scrolling panel itself does not count)
    const r = R(e);
    const dt = e.closest('details:not([open])');
    if (dt && !(e.parentElement === dt && e.tagName === 'SUMMARY') && !e.closest('summary')) return true; // inside a closed <details>
    for (let a = e.parentElement; a && a !== panel; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (+cs.opacity < 0.05) return true;
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const ar = R(a);
        if (r.right <= ar.left + 0.5 || r.left >= ar.right - 0.5 || r.bottom <= ar.top + 0.5 || r.top >= ar.bottom - 0.5) return true;
      }
    }
    return false;
  }
  function vis(e) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility !== 'visible' || +cs.opacity < 0.05) return false;
    if (/^rect\(0(px)?,? ?0(px)?,? ?0(px)?,? ?0(px)?\)$/.test(cs.clip) || /inset\(50%\)|inset\(100%\)/.test(cs.clipPath)) return false; // visually hidden (screen-reader only)
    const r = R(e);
    if (r.width < 2 || r.height < 2) return false;
    return !clipped(e);
  }
  const txt = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
  function sel(e) {
    if (e.id) return e.tagName.toLowerCase() + '#' + e.id;
    const parts = [];
    let n = e;
    for (let d = 0; n && n !== panel && d < 4; d++, n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) { parts.unshift(s + '#' + n.id); break; }
      const cl = [...n.classList].slice(0, 2);
      s += cl.map((c) => '.' + c).join('');
      if (n === e && n.getAttribute('for')) s += '[for=' + n.getAttribute('for') + ']';
      parts.unshift(s);
    }
    let s = parts.join(' > ');
    const t = txt(e).slice(0, 20);
    if (t && !/^(div|section)$/.test(e.tagName.toLowerCase())) s += ' "' + t + '"';
    return s;
  }
  const add = (check, el, msg, key, el2) => out.push({ check, sel: sel(el), sel2: el2 ? sel(el2) : undefined, msg, key });
  const all = [...panel.querySelectorAll('*')];
  const V = all.filter(vis);
  const isV = new Set(V);

  // 1. horizontal overflow ----------------------------------------------------------------------------------
  const de = document.scrollingElement;
  if (de.scrollWidth > VW) add('overflow', document.body, `page scrollWidth ${de.scrollWidth} > viewport ${VW}`, 'doc');
  if (panel.scrollWidth > panel.clientWidth + 1) add('overflow', panel, `panel scrollWidth ${panel.scrollWidth} > clientWidth ${panel.clientWidth}`, 'panel');
  const offenders = new Set();
  for (const e of V) {
    const r = R(e);
    if (r.right > VW + 0.5 || r.left < -0.5) {
      // skip if inside a horizontally scrollable container (other than the panel)
      let sc = false;
      for (let a = e.parentElement; a && a !== panel; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(auto|scroll|hidden)/.test(cs.overflowX) && R(a).right <= VW + 0.5) { sc = true; break; }
      }
      if (!sc) offenders.add(e);
    }
  }
  for (const e of offenders) {
    if (e.parentElement && offenders.has(e.parentElement)) continue; // report the outermost one
    const r = R(e);
    add('overflow', e, `right edge ${r1(r.right)} > ${VW} (left ${r1(r.left)}, width ${r1(r.width)})`, 'edge');
  }

  // 2. size budget ---------------------------------------------------------------------------------------------
  const TEXT_T = /^(text|search|number|password|email|url|tel)$/;
  for (const e of V) {
    const tag = e.tagName;
    const r = R(e);
    if ((tag === 'INPUT' && TEXT_T.test(e.getAttribute('type') || 'text') && !e.classList.contains('select2-search__field')) || tag === 'SELECT' || e.classList.contains('select2-selection--single')) {
      if (r.height > 32.5) add('size', e, `field height ${r1(r.height)} > 32`, 'field-h');
    }
    if (e.matches('.menu_button, button, .ts-pm-pill') && !e.closest('label.checkbox_label')) {
      const t = txt(e);
      const labelled = t.length > 0 && !e.matches('.inline-drawer-header *');
      if (labelled && r.height > 32.5) add('size', e, `pill height ${r1(r.height)} > 32`, 'pill-h');
      if (!labelled && !e.matches('.inline-drawer-header *') && (e.querySelector('i, svg') || [...e.classList].some((c) => c.startsWith('fa-')))) {
        if (r.width > 36.5 || r.height > 36.5 || r.width < 27.5 || r.height < 27.5) add('size', e, `icon button ${r1(r.width)}x${r1(r.height)} (allowed 28..36)`, 'icon-wh');
      }
    }
    if (e.matches('.inline-drawer-header') && r.height > 36.5) add('size', e, `folding-section header height ${r1(r.height)} > 36`, 'hdr-h');
    if (tag === 'INPUT' && e.type === 'checkbox') {
      if (Math.abs(r.width - 38) > 0.6 || Math.abs(r.height - 22) > 0.6) add('size', e, `switch ${r1(r.width)}x${r1(r.height)} (must be 38x22)`, 'switch-wh');
    }
  }

  // 3. crowding ----------------------------------------------------------------------------------------------------
  const ISEL = 'button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, .menu_button, [role=button], .interactable, label:has(> input[type=checkbox]), label:has(> input[type=radio]), .select2-container, .ts-pm-pill, .ts-pm-btn, a[href]';
  const items = V.filter((e) => e.matches(ISEL) && !e.matches('.inline-drawer-icon'));
  const textLabels = V.filter((e) => e.tagName === 'LABEL' && !e.matches('.checkbox_label, .radio_label') && !e.querySelector('input,select,textarea') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  function textRect(e) {
    const rg = document.createRange();
    let l = 1e9, t = 1e9, rr = -1e9, b = -1e9;
    for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      rg.selectNodeContents(n);
      for (const q of rg.getClientRects()) { l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); b = Math.max(b, q.bottom); }
    }
    return l > 1e8 ? null : { left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t };
  }
  const seen = new Set();
  function pair(a, ra, b, rb, kind) {
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
    const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    const hmin = Math.min(ra.bottom - ra.top, rb.bottom - rb.top);
    const k = [sel(a), sel(b)].sort().join(' <> ');
    if (seen.has(k)) return;
    if (ox > 1 && oy > 1) { seen.add(k); add('crowd', a, `${kind} overlap ${r1(ox)}x${r1(oy)}px`, 'overlap:' + k, b); return; }
    if (oy > hmin * 0.35) {
      const gap = Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right);
      if (gap < 4) { seen.add(k); add('crowd', a, `${kind} gap ${r1(gap)}px on the same row (min 4)`, 'gap:' + k, b); }
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.contains(b) || b.contains(a)) continue;
      pair(a, R(a), b, R(b), 'controls');
    }
  }
  for (const l of textLabels) {
    const tr = textRect(l);
    if (!tr) continue;
    for (const b of items) {
      if (l.contains(b) || b.contains(l)) continue;
      pair(l, tr, b, R(b), 'label text and control');
    }
  }

  // 4. stubs: fields narrower than 120px ---------------------------------------------------------------------------------
  for (const e of V) {
    const tag = e.tagName;
    const isSel = tag === 'SELECT' || e.classList.contains('select2-selection--single');
    const isTxt = tag === 'INPUT' && /^(text|search|password|email|url|tel)$/.test(e.getAttribute('type') || 'text') && !e.classList.contains('select2-search__field');
    if (!isSel && !isTxt) continue;
    const w = R(e).width;
    if (w < 119.5) add('stub', e, `${isSel ? 'select' : 'text input'} only ${r1(w)}px wide (min 120)`, 'stub');
  }

  // 5. clipped text -----------------------------------------------------------------------------------------------------
  const CSEL = '.menu_button, button, label, .inline-drawer-header, .inline-drawer-header > *, h1, h2, h3, h4, .checkbox_label > span, small, .ts-pm-pill';
  for (const e of V) {
    if (!e.matches(CSEL) || getComputedStyle(e).display === 'inline') continue;
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && txt(e)) {
      add('clip', e, `text wider than its box: scrollWidth ${e.scrollWidth} > clientWidth ${e.clientWidth}`, 'clip');
    }
  }

  // 6. alignment of switch rows ---------------------------------------------------------------------------------------
  for (const l of V.filter((e) => e.matches('label.checkbox_label'))) {
    const c = [...l.children].find((x) => x.matches('input[type=checkbox]'));
    if (!c || !isV.has(c)) continue;
    const L = R(l), S = R(c);
    let P = l.parentElement;
    while (P && getComputedStyle(P).display === 'contents') P = P.parentElement;
    const PR = R(P), pcs = getComputedStyle(P);
    const sibs = items.filter((x) => x !== l && !l.contains(x) && !x.contains(l) && Math.min(R(x).bottom, L.bottom) - Math.max(R(x).top, L.top) > 2);
    const alone = sibs.length === 0;
    const rowRight = alone ? PR.right - parseFloat(pcs.paddingRight) - parseFloat(pcs.borderRightWidth) : L.right;
    const d = Math.abs(S.right - rowRight);
    if (d > 2.01) add('align', l, `switch right edge ${r1(S.right)} is ${r1(d)}px from the row's right edge ${r1(rowRight)} (max 2)`, 'sw-right');
    // Nothing to the switch's right on its line? Then it must reach the section's right edge
    // (catches half-width rows such as Extras "Auto-connect", 2026-11-21).
    const box = c.closest('.inline-drawer-content, .inline-drawer, .drawer-content');
    if (box) {
      // The usable edge is the innermost content edge between the switch and that box (padding counts).
      let edge = Infinity;
      for (let a = l.parentElement; a; a = a.parentElement) {
        const ar = R(a), acs = getComputedStyle(a);
        if (ar.width > 0) edge = Math.min(edge, ar.right - parseFloat(acs.paddingRight) - parseFloat(acs.borderRightWidth));
        if (a === box) break;
      }
      const rightOf = items.some((x) => x !== c && !x.contains(c) && R(x).left >= S.right - 1 && Math.min(R(x).bottom, S.bottom) - Math.max(R(x).top, S.top) > 2);
      if (!rightOf && edge - S.right > 2.01) add('align', l, `switch ends ${r1(edge - S.right)}px before the section's right edge (max 2)`, 'sw-edge');
    }
    if (L.height < 40) {
      const sp = [...l.children].find((x) => !x.matches('input') && isV.has(x));
      const tr = textRect(sp || l);
      if (tr) {
        const dy = Math.abs((tr.top + tr.bottom) / 2 - (S.top + S.bottom) / 2);
        if (dy > 3.01) add('align', l, `label text and switch centres differ by ${r1(dy)}px (max 3)`, 'sw-vcenter');
      }
    }
  }
  return out;
})
