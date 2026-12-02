// Petit menu contextuel (clic droit) : un titre et des actions, certaines grisées avec leur raison.
// Se ferme au clic ailleurs, avec Échap, à la molette (hors du menu) ou quand la fenêtre change de taille.
//
// Deux sortes de lignes :
//   - action simple : { label, detail?, hint?, disabled?, reason?, keepOpen?, onSelect }
//     `hint` : description affichée au survol de la ligne, dans une bulle à côté du menu (avec la raison si la ligne est grisée).
//   - action avec quantité (« slider ») : { key, stepper: { value, min, max, onChange(v) }, label, detail?, disabled?, reason?, onSelect }
//     flèches haut / bas (au clic ou à la molette) pour choisir la quantité ; clic sur le libellé pour valider.

export function createContextMenu({ container }) {
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.hidden = true;
  menu.addEventListener('contextmenu', (e) => e.preventDefault());
  container.append(menu);
  // Bulle de description (survol d'une ligne qui a un `hint`)
  const hintEl = document.createElement('div');
  hintEl.className = 'ctx-hint';
  hintEl.hidden = true;
  container.append(hintEl);
  let hintRow = null; // { el, current() }
  function showHint(el, it) {
    if (!it.hint) { hideHint(); return; }
    hintRow = el;
    const lines = [it.hint];
    if (it.disabled && it.reason) lines.push(it.reason);
    hintEl.replaceChildren(...lines.map((t, i) => { const p = document.createElement(i ? 'small' : 'span'); p.textContent = t; return p; }));
    hintEl.hidden = false;
    // À droite du menu, à la hauteur de la ligne ; à gauche s'il n'y a pas la place ; toujours dans le cadre
    const cw = container.clientWidth || window.innerWidth, ch = container.clientHeight || window.innerHeight;
    const crect = container.getBoundingClientRect();
    const m = menu.getBoundingClientRect(), r = el.getBoundingClientRect();
    const w = hintEl.offsetWidth, h = hintEl.offsetHeight;
    let x = m.right - crect.left + 6;
    if (x + w > cw - MARGIN) x = m.left - crect.left - 6 - w;
    x = Math.max(MARGIN, Math.min(x, cw - w - MARGIN));
    const y = Math.max(MARGIN, Math.min(r.top - crect.top, ch - h - MARGIN));
    hintEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function hideHint() { hintRow = null; hintEl.hidden = true; }

  const MARGIN = 10; // marge minimale avec les bords du cadre
  let anchor = { x: 0, y: 0 }; // position voulue (le clic droit)
  let onHide = null;
  let rows = []; // [{ el, key, patch(item) }]
  let titleEl = null;

  function hide() {
    if (menu.hidden) return;
    menu.hidden = true;
    hideHint();
    menu.replaceChildren();
    rows = [];
    const cb = onHide;
    onHide = null;
    cb?.();
  }

  const keyOf = (item) => item.key ?? item.label;

  /** Ligne simple : un bouton. */
  function actionRow(item) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ctx-item';
    const label = document.createElement('span');
    const small = document.createElement('small');
    const ico = document.createElement('span'); // (étape 299 : `icon` — un pictogramme SVG devant le libellé)
    ico.className = 'ctx-ico';
    label.className = 'ctx-label';
    const left = document.createElement('span');
    left.className = 'ctx-left';
    left.append(ico, label);
    b.append(left, small);
    let current = item, icoHtml = null, smallHtml = null;
    b.addEventListener('mouseenter', () => showHint(b, current));
    b.addEventListener('mouseleave', hideHint);
    b.addEventListener('click', () => {
      if (!current.keepOpen) hide();
      current.onSelect?.();
    });
    const patch = (it) => {
      current = it; // le clic lit toujours l'élément courant : le menu peut être mis à jour sur place
      if (label.textContent !== it.label) label.textContent = it.label;
      if ((it.icon ?? '') !== icoHtml) { icoHtml = it.icon ?? ''; ico.innerHTML = icoHtml; ico.hidden = !icoHtml; } // (SVG fixe, défini dans menu-icons.js)
      if (it.detailHtml !== undefined) { // (étape 299 : un coût avec les icônes des ressources — HTML construit par le jeu)
        if (it.detailHtml !== smallHtml) { smallHtml = it.detailHtml; small.innerHTML = smallHtml; }
        small.hidden = !it.detailHtml;
      } else {
        smallHtml = null;
        const d = it.detail ?? '';
        if (small.textContent !== d) small.textContent = d;
        small.hidden = !d;
      }
      b.disabled = !!it.disabled;
      if (it.reason && !it.hint && (it.disabled || it.title)) b.title = it.reason; else b.removeAttribute('title'); // avec un `hint`, la raison est dans la bulle
      if (hintRow === b) showHint(b, it); // la bulle suit les changements (or, stocks)
    };
    patch(item);
    return { el: b, key: keyOf(item), patch };
  }

  /** Ligne avec quantité : [ libellé (valide) | ▲ ▼ ]. La molette sur la ligne change la quantité. */
  function stepperRow(item) {
    const row = document.createElement('div');
    row.className = 'ctx-item ctx-stepper';
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'ctx-step-main';
    const label = document.createElement('span');
    const small = document.createElement('small');
    main.append(label, small);
    const arrows = document.createElement('span');
    arrows.className = 'ctx-arrows';
    const up = document.createElement('button');
    const down = document.createElement('button');
    up.type = down.type = 'button';
    up.className = down.className = 'ctx-arrow';
    up.textContent = '▲';
    down.textContent = '▼';
    up.title = 'Plus';
    down.title = 'Moins';
    arrows.append(up, down);
    row.append(main, arrows);

    let current = item;
    const step = (delta, e) => {
      e?.preventDefault();
      const s = current.stepper;
      const next = Math.max(s.min, Math.min(s.max, s.value + delta));
      if (next !== s.value) s.onChange(next);
    };
    // Maj enfoncée : par 10
    up.addEventListener('click', (e) => step(e.shiftKey ? 10 : 1, e));
    down.addEventListener('click', (e) => step(e.shiftKey ? -10 : -1, e));
    row.addEventListener('wheel', (e) => { e.stopPropagation(); step((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1), e); }, { passive: false });
    main.addEventListener('click', () => current.onSelect?.(current.stepper.value));

    const patch = (it) => {
      current = it;
      if (label.textContent !== it.label) label.textContent = it.label;
      const d = it.detail ?? '';
      if (small.textContent !== d) small.textContent = d;
      small.hidden = !d;
      main.disabled = !!it.disabled;
      row.classList.toggle('is-disabled', !!it.disabled);
      up.disabled = it.stepper.value >= it.stepper.max;
      down.disabled = it.stepper.value <= it.stepper.min;
      if (it.reason && it.disabled) main.title = it.reason; else main.title = 'Clic : vendre · molette ou flèches : quantité (Maj : par 10)';
    };
    patch(item);
    return { el: row, key: keyOf(item), patch };
  }

  function fill(title, items) {
    hideHint();
    menu.replaceChildren();
    titleEl = document.createElement('div');
    titleEl.className = 'ctx-title';
    titleEl.textContent = title;
    menu.append(titleEl);
    rows = items.map((it) => (it.stepper ? stepperRow(it) : actionRow(it)));
    for (const r of rows) menu.append(r.el);
  }

  /**
   * Garde le menu ENTIÈREMENT dans le cadre, avec une marge : au clic droit s'il y a la place, sinon au plus proche
   * (décalé vers le haut ou la gauche). Plus haut que le cadre lui-même : il défile.
   */
  function place() {
    if (menu.hidden) return;
    const cw = container.clientWidth || window.innerWidth;
    const ch = container.clientHeight || window.innerHeight;
    menu.style.maxHeight = `${Math.max(80, ch - 2 * MARGIN)}px`;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    const x = Math.max(MARGIN, Math.min(anchor.x, cw - w - MARGIN));
    const y = Math.max(MARGIN, Math.min(anchor.y, ch - h - MARGIN));
    const t = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (menu.style.transform !== t) menu.style.transform = t;
  }

  // (l'étiquette de l'élément sélectionné se déplace à la souris : la saisir ne ferme pas son menu)
  const onOutside = (e) => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest?.('.hover-tip.is-pinned')) hide(); };
  const onKey = (e) => { if (e.key === 'Escape') hide(); };
  const onWheel = (e) => { if (!menu.contains(e.target)) hide(); }; // la molette sur le menu sert aux quantités
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('resize', hide);

  return {
    hide,
    isOpen: () => !menu.hidden,

    /**
     * @param x,y     position du curseur (pixels, dans le conteneur)
     * @param title   titre (nom de l'élément)
     * @param items   lignes (voir en tête de fichier)
     * @param onClose appelé quand le menu se ferme
     */
    show({ x, y, title, items, onClose }) {
      if (!menu.hidden) { const cb = onHide; onHide = null; cb?.(); } // un autre menu était ouvert
      onHide = onClose ?? null;
      fill(title, items);
      menu.hidden = false;
      anchor = { x, y };
      place();
    },

    /**
     * Remplace le contenu du menu ouvert, sans le déplacer. Quand les lignes sont les mêmes (mêmes clés), elles sont mises à jour
     * SUR PLACE : reconstruire les boutons toutes les 500 ms les faisait clignoter et pouvait perdre un clic.
     */
    update({ title, items }) {
      if (menu.hidden) return;
      const same = titleEl?.textContent === title && rows.length === items.length
        && rows.every((r, i) => r.key === keyOf(items[i]) && !!items[i].stepper === r.el.classList.contains('ctx-stepper'));
      if (!same) fill(title, items); // sous-menu : il peut être plus long (ou plus large) que le précédent
      else rows.forEach((r, i) => r.patch(items[i]));
      place();
    },

    dispose() {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', hide);
      menu.remove();
      hintEl.remove();
    },
  };
}
