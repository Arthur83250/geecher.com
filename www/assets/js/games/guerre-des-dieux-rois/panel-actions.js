// Étape 386 : les ACTIONS de l'élément sélectionné, dans le panneau « Unité / bâtiment » (sa partie droite) — elles remplacent
// le menu du clic droit sur mes propres éléments (centre, tours, casernes, armées, mines…). Mêmes lignes que le menu contextuel
// (context-menu.js : { key, label, detail | detailHtml, hint, disabled, reason, icon, onSelect, stepper }), en boutons, plus :
//   - progress : 0..1 — le bouton se remplit en temps réel (une production en cours) ;
//   - badge    : un petit compteur (« ×5 » en attente) ;
//   - heading  : true — un intertitre (pas un bouton).
// Au survol d'un bouton, sa description (et la raison s'il est grisé) s'affiche dans une bulle au-dessus du panneau.
// Mis à jour SUR PLACE quand les lignes sont les mêmes (mêmes clés) : un clic n'est jamais perdu.

import { unitImageOf } from './unit-images.js';
const TILE_MAX_PX = 120; // (étape 607 : la taille maximale d'une miniature — carrée)

// Rester appuyé : l'action se répète, de plus en plus vite (ex. « +1 soldat », les boutons − / + d'une quantité).
// Un 1er coup tout de suite, une pause, puis des répétitions qui accélèrent jusqu'à HOLD_MIN_MS (sous la limite de messages
// du serveur : 30 par seconde).
const HOLD_FIRST_MS = 400, HOLD_START_MS = 200, HOLD_MIN_MS = 70, HOLD_ACCEL = 0.82;
/**
 * `fire(e)` agit une fois et renvoie false pour arrêter (bouton grisé, limite atteinte) ; `active()` : la répétition est-elle
 * voulue pour ce bouton (sinon, rien ne change : son `click` habituel s'en charge). Le clavier (Entrée, Espace) agit une fois.
 */
function holdRepeat(el, fire, active = () => true) {
  let timer = null, delay = HOLD_START_MS, held = false, first = null;
  const stop = () => { clearTimeout(timer); timer = null; held = false; };
  const tick = () => { if (!fire(first)) { stop(); return; } delay = Math.max(HOLD_MIN_MS, delay * HOLD_ACCEL); timer = setTimeout(tick, delay); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !active() || el.disabled) return;
    e.preventDefault();
    stop();
    held = true;
    first = { shiftKey: e.shiftKey };
    try { el.setPointerCapture(e.pointerId); } catch { /* rien */ }
    if (!fire(first)) { stop(); return; }
    delay = HOLD_START_MS;
    timer = setTimeout(tick, HOLD_FIRST_MS);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, stop);
  window.addEventListener('blur', stop);
  // (le clic qui suit l'appui est ignoré : l'appui a déjà agi ; un clic au clavier — detail 0 — agit une fois)
  el.addEventListener('click', (e) => { if (!active()) return; e.stopImmediatePropagation(); if (e.detail === 0 && !held) fire(e); }, true);
  return stop;
}

// Étape 388 : layout 'tiles' — une grille de MINIATURES (image de ce qu'on construit, sans texte) avec, en dessous, son coût ;
// le libellé et la description s'affichent au survol. Champs : image (sorte d'élément, unit-images.js) ou icon (SVG), count
// (« 0/2 », en surimpression), progress (la miniature se remplit pendant la production).
export function createPanelActions({ parent }) {
  const el = document.createElement('div');
  el.className = 'dn-acts';
  el.hidden = true;
  const titleEl = document.createElement('div');
  titleEl.className = 'dn-acts-title';
  const list = document.createElement('div');
  list.className = 'dn-acts-list';
  // Étape 404 : des ONGLETS (comme les améliorations) — { tabs: [{ key, label, locked, dot, title }], defaultTab } ; chaque ligne
  // porte son onglet (it.tab) ; seules celles de l'onglet actif s'affichent
  const tabsEl = document.createElement('div');
  tabsEl.className = 'dn-up-tabs dn-acts-tabs';
  tabsEl.hidden = true;
  el.append(titleEl, tabsEl, list);
  parent.append(el);
  let activeTab = null, tabPicked = false, tabsSig = '', lastArgs = null;
  const tip = document.createElement('div');
  tip.className = 'dn-act-tip';
  tip.hidden = true;
  document.body.append(tip);
  let tipRow = null;
  function showTip(node, it) {
    if (it.tileTip) { tileTip(node, it); return; } // (étape 544 : une miniature — comme les améliorations)
    if (!it.hint && !(it.disabled && it.reason)) { hideTip(); return; }
    tipRow = node;
    const parts = [];
    if (it.tile && it.label) { const t = document.createElement('strong'); t.textContent = it.label; parts.push(t); } // (miniature : son nom au survol)
    if (it.hint) { const p = document.createElement('p'); p.textContent = it.hint; parts.push(p); }
    if (it.disabled && it.reason) { const p = document.createElement('p'); p.className = 'dn-act-tip-why'; p.textContent = it.reason; parts.push(p); }
    tip.replaceChildren(...parts);
    tip.hidden = false;
    const r = node.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    const y = r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(r.bottom + 8, window.innerHeight - h - 8);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  /**
   * Étape 544 : la bulle d'une miniature (unité, bâtiment), comme celle des améliorations — son nom ; son coût et son temps de
   * production sur une ligne ; ses statistiques (PV, dégâts) ; et, si elle est grisée, pourquoi. (Le coût n'est plus sous l'image.)
   */
  function tileTip(node, it) {
    tipRow = node;
    const parts = [];
    const t = document.createElement('strong'); t.textContent = it.label ?? ''; parts.push(t);
    const cost = document.createElement('div'); cost.className = 'dn-act-tip-cost';
    const sep = '<span class="ctx-cost-sep">·</span>';
    const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const what = it.detailHtml ?? (it.detail ? esc(it.detail) : ''); // (HTML du jeu : icônes des ressources)
    cost.innerHTML = [what, it.tipTime ? `⏱ ${esc(it.tipTime)}` : ''].filter(Boolean).join(sep);
    if (cost.innerHTML) parts.push(cost);
    for (const line of it.tipStats ?? []) { const p = document.createElement('p'); p.className = 'dn-act-tip-stat'; p.textContent = line; parts.push(p); }
    if (it.disabled && it.reason) { const p = document.createElement('p'); p.className = 'dn-act-tip-why'; p.textContent = it.reason; parts.push(p); }
    tip.replaceChildren(...parts);
    tip.hidden = false;
    const r = node.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    const y = r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(r.bottom + 8, window.innerHeight - h - 8);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function hideTip() { tipRow = null; tip.hidden = true; }
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu']) el.addEventListener(ev, (e) => e.stopPropagation());
  list.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

  let rows = []; // [{ key, kind, el, patch }]
  const keyOf = (it) => it.key ?? it.label;
  const kindOf = (it) => (it.unit ? `unit:${it.one ? 1 : 0}` : it.heading ? 'head' : it.chip ? 'chip' : it.stepper ? 'step' : it.button ? 'pill' : 'act');

  function setFill(fill, p) {
    const on = Number.isFinite(p);
    fill.hidden = !on;
    if (on) fill.style.width = `${(Math.max(0, Math.min(1, p)) * 100).toFixed(1)}%`;
  }
  /** Les parties communes d'un bouton : la jauge, l'icône, le libellé, le compteur, le détail (coût, temps). */
  function face() {
    const fill = document.createElement('i'); fill.className = 'dn-act-fill';
    const ico = document.createElement('span'); ico.className = 'dn-act-ico';
    const label = document.createElement('span'); label.className = 'dn-act-label';
    const badge = document.createElement('b'); badge.className = 'dn-act-badge';
    const top = document.createElement('span'); top.className = 'dn-act-top';
    top.append(ico, label, badge);
    const small = document.createElement('small'); small.className = 'dn-act-detail';
    let icoHtml = null, smallHtml = null;
    const patch = (it) => {
      if (label.textContent !== it.label) label.textContent = it.label;
      if ((it.icon ?? '') !== icoHtml) { icoHtml = it.icon ?? ''; ico.innerHTML = icoHtml; ico.hidden = !icoHtml; } // (SVG fixe : menu-icons.js)
      const bd = it.badge ?? '';
      if (badge.textContent !== bd) badge.textContent = bd;
      badge.hidden = !bd;
      if (it.detailHtml !== undefined) { if (it.detailHtml !== smallHtml) { smallHtml = it.detailHtml; small.innerHTML = smallHtml; } small.hidden = !it.detailHtml; } // (coût : icônes des ressources, HTML du jeu)
      else { smallHtml = null; const d = it.detail ?? ''; if (small.textContent !== d) small.textContent = d; small.hidden = !d; }
      setFill(fill, it.progress);
    };
    return { parts: [fill, top, small], patch };
  }

  function headRow(it) {
    const h = document.createElement('div');
    h.className = 'dn-act-head';
    const patch = (x) => { if (h.textContent !== x.label) h.textContent = x.label; };
    patch(it);
    return { el: h, patch };
  }
  function actRow(it) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dn-act';
    const f = face();
    b.append(...f.parts);
    let cur = it;
    b.addEventListener('mouseenter', () => showTip(b, cur));
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('click', () => { if (!cur.disabled) cur.onSelect?.(); });
    const patch = (x) => {
      cur = x;
      f.patch(x);
      b.disabled = !!x.disabled;
      b.classList.toggle('is-info', !x.onSelect && !x.button); // (une ligne d'information : pas un bouton)
      b.classList.toggle('is-pill', !!x.button); // (étape 418 : une capacité d'unité — un vrai bouton, à la largeur de son texte)
      b.classList.toggle('is-busy', Number.isFinite(x.progress));
      if (tipRow === b) showTip(b, x);
    };
    patch(it);
    return { el: b, patch };
  }
  /**
   * Étape 428 : une CAPACITÉ d'unité — un bouton qui ne porte que le nom de l'action (et un petit symbole à droite : `sym`) ;
   * le coût (detailHtml, avec les icônes des ressources) ou l'état (detail : recharge, temps…) est écrit juste en dessous, hors du bouton.
   */
  function pillRow(it) {
    const wrap = document.createElement('div');
    wrap.className = 'dn-pill';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dn-act is-pill';
    const fill = document.createElement('i'); fill.className = 'dn-act-fill';
    const label = document.createElement('span'); label.className = 'dn-act-label';
    const sym = document.createElement('span'); sym.className = 'dn-pill-sym';
    const badge = document.createElement('b'); badge.className = 'dn-act-badge';
    b.append(fill, label, sym, badge);
    const under = document.createElement('small'); under.className = 'dn-pill-under';
    const line = document.createElement('div'); line.className = 'dn-pill-line';
    const queue = document.createElement('span'); queue.className = 'dn-pill-queue'; queue.title = 'En file d\'attente';
    line.append(b, queue);
    wrap.append(line, under);
    let cur = it, underHtml = null;
    b.addEventListener('mouseenter', () => showTip(b, cur));
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('click', () => { if (!cur.disabled) cur.onSelect?.(); });
    const patch = (x) => {
      cur = x;
      if (label.textContent !== x.label) label.textContent = x.label;
      const sy = x.sym ?? '';
      if (sym.textContent !== sy) sym.textContent = sy;
      sym.hidden = !sy;
      const bd = x.badge ?? '';
      if (badge.textContent !== bd) badge.textContent = bd;
      badge.hidden = !bd;
      const h = x.detailHtml ?? (x.detail ? x.detail.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : '');
      if (h !== underHtml) { underHtml = h; under.innerHTML = h; }
      under.hidden = !h;
      setFill(fill, x.progress);
      b.disabled = !!x.disabled;
      b.classList.toggle('is-busy', Number.isFinite(x.progress));
      const qv = Number.isFinite(x.queue) ? String(x.queue) : '';
      if (queue.textContent !== qv) queue.textContent = qv;
      queue.hidden = !qv; // (étape 434 : la case à côté du bouton — le nombre en file d'attente)
      if ((b.dataset.tone ?? '') !== (x.tone ?? '')) { if (x.tone) b.dataset.tone = x.tone; else delete b.dataset.tone; } // (étape 431 : foudre verte, séisme marron)
      if (tipRow === b) showTip(b, x);
    };
    patch(it);
    return { el: wrap, patch };
  }
  /** Étape 434 : une pastille d'information en haut du bloc (ex. « Détecteur » de la tourelle). */
  function chipRow(it) {
    const wrap = document.createElement('div');
    wrap.className = 'dn-chip-wrap';
    const c = document.createElement('span');
    c.className = 'dn-chip';
    const desc = document.createElement('small'); // (étape 438 : une courte description sous la pastille)
    desc.className = 'dn-chip-desc';
    wrap.append(c, desc);
    let cur = it;
    c.addEventListener('mouseenter', () => showTip(c, cur));
    c.addEventListener('mouseleave', hideTip);
    const patch = (x) => {
      cur = x;
      if (c.textContent !== x.chip) c.textContent = x.chip;
      const d = x.desc ?? '';
      if (desc.textContent !== d) desc.textContent = d;
      desc.hidden = !d;
    };
    patch(it);
    return { el: wrap, patch };
  }
  /** Bouton avec quantité : [ − | n | + ] puis le bouton (le libellé dit la quantité). Molette : ± 1 (Maj : ± 10). */
  function stepRow(it) {
    const row = document.createElement('div');
    row.className = 'dn-act dn-act-step';
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'dn-act-main';
    const f = face();
    main.append(...f.parts);
    const ctl = document.createElement('span');
    ctl.className = 'dn-act-qty';
    const minus = document.createElement('button'), plus = document.createElement('button'), val = document.createElement('span');
    minus.type = plus.type = 'button';
    minus.textContent = '−'; plus.textContent = '+';
    minus.title = 'Moins (Maj : par 10)'; plus.title = 'Plus (Maj : par 10)';
    val.className = 'dn-act-qty-val';
    ctl.append(minus, val, plus);
    row.append(main, ctl);
    let cur = it;
    const step = (d, e) => { e?.preventDefault(); const s = cur.stepper; const v = Math.max(s.min, Math.min(s.max, s.value + d)); if (v !== s.value) s.onChange(v); };
    // (étape 651 : rester appuyé sur − ou + fait défiler la quantité, de plus en plus vite)
    const stepFire = (d) => (e) => { const s = cur.stepper, before = s.value; step((e?.shiftKey ? 10 : 1) * d); return cur.stepper.value !== before && !(d > 0 ? cur.stepper.value >= cur.stepper.max : cur.stepper.value <= cur.stepper.min); };
    holdRepeat(minus, stepFire(-1));
    holdRepeat(plus, stepFire(1));
    row.addEventListener('wheel', (e) => step((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1), e), { passive: false });
    main.addEventListener('mouseenter', () => showTip(main, cur));
    main.addEventListener('mouseleave', hideTip);
    main.addEventListener('click', () => { if (!cur.disabled) cur.onSelect?.(cur.stepper.value); });
    const patch = (x) => {
      cur = x;
      f.patch(x);
      main.disabled = !!x.disabled;
      row.classList.toggle('is-disabled', !!x.disabled);
      row.classList.toggle('is-busy', Number.isFinite(x.progress));
      const v = String(x.stepper.value);
      if (val.textContent !== v) val.textContent = v;
      minus.disabled = x.stepper.value <= x.stepper.min;
      plus.disabled = x.stepper.value >= x.stepper.max;
      if (tipRow === main) showTip(main, x);
    };
    patch(it);
    return { el: row, patch };
  }

  /** Une miniature : l'image (ou le pictogramme), le compteur, la jauge ; le coût en dessous. */
  function tileRow(it) {
    const wrap = document.createElement('div');
    wrap.className = 'dn-tile';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dn-tile-btn';
    const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false;
    const ico = document.createElement('span'); ico.className = 'dn-tile-ico';
    const fill = document.createElement('i'); fill.className = 'dn-tile-fill';
    const count = document.createElement('b'); count.className = 'dn-tile-count';
    const time = document.createElement('span'); time.className = 'dn-tile-time';
    const over = document.createElement('span'); over.className = 'dn-tile-over'; // (étape 404 : « +1 » sur l'image)
    b.append(img, ico, fill, over, count, time);
    const cost = document.createElement('div'); cost.className = 'dn-tile-cost';
    wrap.append(b, cost);
    let cur = it, icoHtml = null, costHtml = null;
    b.addEventListener('mouseenter', () => showTip(b, { ...cur, tileTip: true })); // (étape 544)
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('click', () => { if (!cur.disabled) cur.onSelect?.(); });
    holdRepeat(b, () => { if (cur.disabled) return false; cur.onSelect?.(); return true; }, () => !!cur.repeat); // (étape 651 : « +1 » — rester appuyé)
    const patch = (x) => {
      cur = x;
      const src = x.image ? unitImageOf(x.image) : '';
      if (img.getAttribute('src') !== src) { if (src) img.src = src; else img.removeAttribute('src'); }
      img.hidden = !src;
      if ((x.icon ?? '') !== icoHtml) { icoHtml = x.icon ?? ''; ico.innerHTML = icoHtml; } // (SVG fixe : menu-icons.js)
      ico.hidden = !!src || !icoHtml;
      const ov = x.overlay ?? '';
      if (over.textContent !== ov) over.textContent = ov;
      over.hidden = !ov;
      const c = x.count ?? '';
      if (count.textContent !== c) count.textContent = c;
      count.hidden = !c;
      const on = Number.isFinite(x.progress);
      fill.hidden = !on;
      if (on) fill.style.height = `${(Math.max(0, Math.min(1, x.progress)) * 100).toFixed(1)}%`;
      const tt = x.time ?? '';
      if (time.textContent !== tt) time.textContent = tt;
      time.hidden = !tt;
      const h = x.detailHtml ?? null;
      if (h !== null) { if (h !== costHtml) { costHtml = h; cost.innerHTML = h; } } // (le coût : icônes des ressources — HTML construit par le jeu)
      else { costHtml = null; const d = x.detail ?? ''; if (cost.textContent !== d) cost.textContent = d; }
      b.disabled = !!x.disabled;
      wrap.classList.toggle('is-disabled', !!x.disabled);
      wrap.classList.toggle('is-busy', on);
      wrap.classList.toggle('is-done', !!x.done); // (étape 442 : terminé — la case en vert)
      b.setAttribute('aria-label', x.label ?? '');
      if (tipRow === b) showTip(b, { ...x, tileTip: true });
    };
    patch(it);
    return { el: wrap, patch };
  }

  /**
   * Étape 397 : layout 'units' (la caserne) — par type d'unité. Étape 400 : la MINIATURE est le bouton « nouvelle armée » (elle
   * se remplit pendant la production ; « n/max » en surimpression ; aucun texte) et, à côté, une petite case carrée « +1 » (un
   * soldat de plus) ; sous chacune, son coût et son compteur (caption, HTML du jeu). Le nom et la description : au survol.
   * Item : { key, unit: true, image, label, hint, main: { count, time, progress, caption, disabled, reason, onSelect },
   *          one: { label, time, progress, caption, disabled, reason, hint, onSelect } | null }.
   */
  function unitRow(it) {
    const wrap = document.createElement('div');
    wrap.className = 'dn-unit';
    const mk = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e; };
    // la miniature (nouvelle armée)
    const mainBox = mk('dn-unit-main');
    const pic = mk('dn-unit-pic', 'button'); pic.type = 'button';
    const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false;
    const fill = mk('dn-unit-fill', 'i'), count = mk('dn-unit-count', 'b'), time = mk('dn-unit-time', 'span');
    pic.append(img, fill, count, time);
    const cap = mk('dn-unit-cap');
    mainBox.append(pic, cap);
    wrap.append(mainBox);
    // « +1 »
    const oneBox = mk('dn-unit-onebox');
    const one = mk('dn-unit-one', 'button'); one.type = 'button';
    const oFill = mk('dn-unit-fill', 'i'), oLabel = mk('dn-unit-one-label', 'span'), oTime = mk('dn-unit-time', 'span');
    one.append(oFill, oLabel, oTime);
    const oCap = mk('dn-unit-cap');
    oneBox.append(one, oCap);
    if (it.one) wrap.append(oneBox);
    let cur = it, capH = null, oCapH = null;
    const tipMain = () => ({ ...cur.main, label: cur.label, tile: true, hint: cur.main?.hint ?? cur.hint });
    pic.addEventListener('mouseenter', () => showTip(pic, tipMain()));
    pic.addEventListener('mouseleave', hideTip);
    pic.addEventListener('click', () => { if (cur.main && !cur.main.disabled) cur.main.onSelect?.(); });
    one.addEventListener('mouseenter', () => cur.one && showTip(one, { ...cur.one, tile: true }));
    one.addEventListener('mouseleave', hideTip);
    one.addEventListener('click', () => { if (cur.one && !cur.one.disabled) cur.one.onSelect?.(); });
    holdRepeat(one, () => { if (!cur.one || cur.one.disabled) return false; cur.one.onSelect?.(); return true; }); // (étape 651 : rester appuyé sur « +1 »)
    const setFill = (f, p, vertical) => { const on = Number.isFinite(p); f.hidden = !on; if (on) f.style[vertical ? 'height' : 'width'] = `${(Math.max(0, Math.min(1, p)) * 100).toFixed(1)}%`; return on; };
    const setText = (n, v) => { v = v ?? ''; if (n.textContent !== v) n.textContent = v; n.hidden = !v; };
    const patch = (x) => {
      cur = x;
      const m = x.main ?? {};
      const src = x.image ? unitImageOf(x.image) : '';
      if (img.getAttribute('src') !== src) { if (src) img.src = src; else img.removeAttribute('src'); }
      pic.setAttribute('aria-label', x.label ?? '');
      const busy = setFill(fill, m.progress, true);
      setText(count, m.count);
      setText(time, m.time);
      if ((m.caption ?? '') !== capH) { capH = m.caption ?? ''; cap.innerHTML = capH; } // (le coût : icônes des ressources — HTML construit par le jeu)
      pic.disabled = !!m.disabled;
      mainBox.classList.toggle('is-disabled', !!m.disabled);
      mainBox.classList.toggle('is-busy', busy);
      wrap.classList.toggle('is-locked', !!x.locked);
      if (tipRow === pic) showTip(pic, tipMain());
      if (x.one) {
        const o = x.one;
        setText(oLabel, '+1');
        const ob = setFill(oFill, o.progress, true);
        setText(oTime, o.time);
        if ((o.caption ?? '') !== oCapH) { oCapH = o.caption ?? ''; oCap.innerHTML = oCapH; }
        one.disabled = !!o.disabled;
        oneBox.classList.toggle('is-disabled', !!o.disabled);
        oneBox.classList.toggle('is-busy', ob);
        one.setAttribute('aria-label', o.label ?? '+1');
        if (tipRow === one) showTip(one, { ...o, tile: true });
      }
    };
    patch(it);
    return { el: wrap, patch };
  }

  let layout = 'list';
  let oneRow = false; // (étape 515 : toutes les miniatures sur une seule ligne)
  /**
   * Étape 391 : la taille des miniatures, d'après la hauteur disponible — 3 rangées entières. Étape 392 : au plus 14,7 rem (étape 394 : 22 rem)
   * (× 1,5), et les 3 colonnes tiennent dans la largeur du panneau (800 px au plus).
   */
  function sizeTiles() {
    if (layout !== 'tiles' || el.hidden) return;
    const h = list.clientHeight;
    if (!(h > 0)) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const rowGap = 0.25 * rem, under = 1.25 * rem; // (l'espace entre deux rangées ; le coût sous la miniature)
    const panel = parent.closest('.dn-info');
    // (étape 393 : pas de largeur limite — seulement ne pas sortir de l'écran, à droite)
    const maxW = panel ? window.innerWidth - panel.getBoundingClientRect().left - 16 : Infinity;
    const other = panel ? panel.offsetWidth - parent.offsetWidth : 0; // (tout ce qui n'est pas la colonne des actions)
    const sidePad = parseFloat(getComputedStyle(parent).paddingLeft) || 0;
    const n = oneRow ? Math.max(3, Number(list.style.getPropertyValue('--cols')) || 3) : 3; // (étape 515 : une seule ligne — autant de colonnes que de miniatures)
    const byWidth = (maxW - other - sidePad - 2 - (n - 1) * rowGap) / n;
    const t = Math.floor(Math.max(3.5 * rem, Math.min(7.5 * rem, TILE_MAX_PX, byWidth))); // (étape 607 : 120 px au plus) // (étape 395 : plus limitée par la hauteur — les rangées qui ne tiennent pas défilent)
    const v = `${t}px`;
    if (list.style.getPropertyValue('--tile') !== v) list.style.setProperty('--tile', v);
  }
  function fill(title, items, lay = 'list') {
    hideTip();
    layout = lay;
    titleEl.textContent = title ?? '';
    titleEl.hidden = !title;
    list.classList.toggle('is-tiles', lay === 'tiles');
    list.classList.toggle('is-units', lay === 'units');
    list.classList.toggle('is-pills', lay === 'list' && items.length > 0 && items.every((it) => it.button || it.chip || it.heading) && items.some((it) => !it.heading)); // (étape 517 : avec les titres des blocs) // (étape 427 : que des boutons — la colonne se resserre)
    // (étape 407 : avec des onglets — la caserne —, toujours 2 colonnes : la même largeur sur tous les onglets ; sinon 3)
    list.style.setProperty('--cols', tabsEl.hidden ? '3' : '2');
    // (étape 515 : oneRow — toutes les miniatures de l'onglet sur UNE ligne : le CDC)
    oneRow = !!lastArgs?.oneRow && lay === 'tiles';
    if (oneRow) list.style.setProperty('--cols', String(Math.max(1, items.filter((it) => !it.chip && !it.heading).length)));
    rows = items.map((it) => {
      const r = it.unit ? unitRow(it) : it.chip ? chipRow(it) /* (étape 481 : une pastille, même parmi les miniatures) */ : lay === 'tiles' && !it.heading ? tileRow({ ...it, tile: true }) : it.heading ? headRow(it) : it.chip ? chipRow(it) : it.stepper ? stepRow(it) : it.button ? pillRow(it) : actRow(it);
      return { ...r, key: keyOf(it), kind: kindOf(it), tile: lay === 'tiles' };
    });
    list.replaceChildren(...rows.map((r) => r.el));
  }

  /** Étape 404 : les onglets (s'il y en a) ; renvoie les lignes de l'onglet actif. */
  function applyTabs(args) {
    const tabs = args.tabs ?? null;
    tabsEl.hidden = !tabs?.length;
    tabsEl.classList.toggle('is-fit', !!args.oneRow); // (étape 516 : les onglets à la taille de leur texte — ils ne changent plus d'un onglet à l'autre)
    if (!tabs?.length) { activeTab = null; tabsSig = ''; tabsEl.replaceChildren(); return args.items; }
    if (!tabPicked || !tabs.some((t) => t.key === activeTab && !t.onSelect)) activeTab = args.defaultTab ?? tabs[0].key;
    const sig = tabs.map((t) => `${t.key}:${t.label}:${t.onSelect ? 'b' : ''}`).join('|');
    if (sig !== tabsSig) {
      tabsSig = sig;
      tabsEl.replaceChildren(...tabs.map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dn-up-tab';
        b.dataset.key = t.key;
        if (t.icon) { b.innerHTML = t.icon; b.classList.add('has-icon'); } else b.textContent = t.label; // (icône fixe, menu-icons.js)
        // Étape 515 : un « onglet » avec onSelect est un BOUTON direct (ex. Réparer) : il agit, sans changer d'onglet
        if (t.onSelect) { b.classList.add('is-action'); b.addEventListener('click', () => { hideTip(); t.onSelect(); }); return b; }
        b.addEventListener('click', () => { tabPicked = true; activeTab = t.key; if (lastArgs) { fill(lastArgs.title, applyTabs(lastArgs), lastArgs.layout ?? 'list'); sizeTiles(); } });
        return b;
      }));
    }
    for (const b of tabsEl.children) {
      const t = tabs.find((q) => q.key === b.dataset.key);
      b.classList.toggle('is-active', b.dataset.key === activeTab && !t?.onSelect);
      b.classList.toggle('is-locked', !!t?.locked);
      b.classList.toggle('has-ready', !!t?.dot);
      b.title = t?.title ?? '';
    }
    return args.items.filter((it) => !it.tab || it.tab === activeTab);
  }

  // Étape 419 : sans aucune action (le messager…), pas d'extension à droite — elle revient d'elle-même si une action apparaît
  let empty = false;
  const close = () => { if (el.hidden) return; el.hidden = true; hideTip(); rows = []; list.replaceChildren(); tabsEl.hidden = true; tabsSig = ''; tabsEl.replaceChildren(); parent.classList.remove('has-actions'); };
  const show = (args) => {
    tabPicked = false; lastArgs = args;
    empty = !args.items?.length && !args.tabs?.length;
    if (empty) { close(); return; }
    fill(args.title, applyTabs(args), args.layout ?? 'list'); el.hidden = false; parent.classList.add('has-actions'); sizeTiles();
  };
  return {
    element: el,
    isOpen: () => !el.hidden || empty, // (vide : toujours « ouvert » — mis à jour, au cas où une action apparaîtrait)
    /** Affiche les actions { title, items, layout, tabs, defaultTab } (remplace les précédentes ; un nouvel élément : l'onglet par défaut). */
    show,
    /** Met à jour les actions affichées (sur place si ce sont les mêmes lignes). */
    update(args) {
      const none = !args.items?.length && !args.tabs?.length;
      if (empty) { if (!none) show(args); return; } // (des actions sont apparues)
      if (el.hidden) return;
      if (none) { empty = true; close(); return; }
      lastArgs = args;
      const { title, layout: lay = 'list' } = args;
      const items = applyTabs(args);
      const same = lay === layout && rows.length === items.length && rows.every((r, i) => r.key === keyOf(items[i]) && r.kind === kindOf(items[i]));
      if (!same) { fill(title, items, lay); sizeTiles(); return; }
      if (titleEl.textContent !== (title ?? '')) { titleEl.textContent = title ?? ''; titleEl.hidden = !title; }
      rows.forEach((r, i) => r.patch(r.tile ? { ...items[i], tile: true } : items[i]));
      sizeTiles(); // (la hauteur du panneau a pu changer)
    },
    hide() { empty = false; close(); },
    dispose() { tip.remove(); el.remove(); },
  };
}
