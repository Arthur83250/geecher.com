// Main-d'œuvre (étape 149) : acheter des ouvriers, là où on voit déjà ses ouvriers et son bois.
// Un bouton « + » au bout de la ligne « Ouvriers » ouvre un tiroir juste dessous : l'essentiel seulement (étape 150), le prix
// et les achats +1, +5, +10, +20 et Max (le coût en bois sous chaque bouton).
// Étape 500 : plus d'or — les ouvriers s'achètent avec du bois.

import { SVG } from './resource-bar.js';

const QUICK = [1, 5, 10, 20];
const MAX_BUY = 9999;
const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');
const KEY = 'dn-workforce-open';

function chip(cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `dn-wf-btn ${cls}`;
  const main = document.createElement('span');
  main.className = 'dn-wf-main';
  const sub = document.createElement('span');
  sub.className = 'dn-wf-sub';
  b.append(main, sub);
  return { b, set(m, s) { if (main.textContent !== m) main.textContent = m; if (sub.textContent !== s) sub.textContent = s; } };
}

/**
 * price : bois par ouvrier ; onBuy(n) : acheter n ouvriers. inline (étape 206) : le tiroir est toujours ouvert — il est posé dans le
 * panneau « Ressources » (une colonne « Acheter », d'une autre couleur que les stocks) ; le bouton « + » ne sert plus.
 */
export function createWorkforce({ price, onBuy, inline = false, readOnly = false }) { // (étape 501 : readOnly — plus d'achat ici : ils se forment au centre de commandement)
  // Bouton « + » (à placer au bout de la ligne « Ouvriers »)
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'dn-wf-toggle';
  toggle.textContent = '+';
  toggle.title = 'Acheter des ouvriers';
  toggle.setAttribute('aria-expanded', 'false');

  // Tiroir (à placer sous la ligne)
  const drawer = document.createElement('div');
  drawer.className = 'dn-wf';
  drawer.hidden = true;
  const title = document.createElement('div');
  title.className = 'dn-wf-title';
  const tName = document.createElement('span');
  tName.textContent = inline ? 'Ouvriers' : 'Main-d’œuvre'; // (étape 213 : la colonne montre aussi le bois et les ouvriers)
  const tPrice = document.createElement('span');
  tPrice.className = 'dn-wf-price';
  tPrice.textContent = `${price} bois l’unité`;
  title.append(tName);
  if (!inline) title.append(tPrice);
  const grid = document.createElement('div');
  grid.className = 'dn-wf-grid';
  const quick = (inline ? [5, 10, 20] : QUICK).map((n) => ({ n, ...chip('is-quick') })); // (étape 208 : dans « Commerce » : 5, 10, 20 et Max, en colonne)
  const max = chip('is-max');
  for (const q of quick) grid.append(q.b);
  grid.append(max.b);
  // Étape 213 : le bois (étape 500 : avant, l'or) et les ouvriers disponibles, en tête de la colonne
  const stat = (id, label, color) => {
    const row = document.createElement('div');
    row.className = 'dn-wf-stat';
    row.style.setProperty('--res', color);
    const icon = document.createElement('span');
    icon.className = 'res-icon';
    icon.innerHTML = SVG[id]; // (icône fixe, définie dans le code)
    const name = document.createElement('span');
    name.textContent = label;
    const v = document.createElement('b');
    v.textContent = '0';
    row.append(icon, name, v);
    return { row, set(n) { const t = fmt(n); if (v.textContent !== t) v.textContent = t; } };
  };
  const sWood = stat('wood', 'Bois', '#d9a15a'), sWorkers = stat('workers', 'Ouvriers', '#ffd84d');
  const buyLabel = document.createElement('div');
  buyLabel.className = 'dn-wf-buylabel';
  buyLabel.textContent = readOnly ? `Formés au centre de commandement · ${price} bois l’unité` : `Acheter des ouvriers · ${price} bois l’unité`;
  if (inline) drawer.append(title, sWood.row, sWorkers.row, buyLabel, ...(readOnly ? [] : [grid]));
  else drawer.append(title, grid);
  // (le tiroir est cliquable : ses clics ne vont pas à la carte)
  for (const el of [toggle, drawer]) for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel', 'dblclick']) el.addEventListener(ev, (e) => e.stopPropagation());

  let state = { wood: 0, workers: 0 };
  let enabled = true;
  const canBuy = () => Math.min(MAX_BUY, Math.floor(state.wood / price));
  const buy = (n) => { if (enabled && n >= 1 && n <= canBuy()) onBuy?.(n); };
  for (const q of quick) q.b.addEventListener('click', () => buy(q.n));
  max.b.addEventListener('click', () => buy(canBuy()));

  let open = false;
  try { open = localStorage.getItem(KEY) === '1'; } catch { /* stockage indisponible */ }
  if (inline) drawer.classList.add('is-inline');
  const setOpen = (on) => {
    open = inline || !!on;
    drawer.hidden = !open;
    toggle.classList.toggle('is-open', open);
    toggle.textContent = open ? '−' : '+';
    toggle.title = open ? 'Fermer' : 'Acheter des ouvriers';
    toggle.setAttribute('aria-expanded', String(open));
    try { localStorage.setItem(KEY, open ? '1' : '0'); } catch { /* stockage indisponible */ }
    if (open) render();
  };
  toggle.addEventListener('click', () => setOpen(!open));

  function render() {
    const lim = canBuy();
    sWood.set(state.wood); sWorkers.set(state.workers ?? 0);
    for (const q of quick) {
      q.set(`+${q.n}`, `${fmt(q.n * price)} bois`);
      q.b.disabled = !enabled || q.n > lim;
      q.b.title = q.n > lim ? `Il faut ${fmt(q.n * price)} bois (tu en as ${fmt(state.wood)})` : `Acheter ${q.n} ouvrier${q.n > 1 ? 's' : ''}`;
    }
    max.set('Max', lim >= 1 ? `+${fmt(lim)}` : '—');
    max.b.disabled = !enabled || lim < 1;
    max.b.title = lim >= 1 ? `Acheter ${fmt(lim)} ouvrier${lim > 1 ? 's' : ''} avec ton bois (${fmt(lim * price)} bois)` : `Il faut au moins ${price} bois`;
  }

  setOpen(open);
  return {
    toggle,
    drawer,
    /** s : { wood, workers } ; canAct : actions permises (partie en cours, pas en pause). */
    update(s, canAct = true) {
      state = { ...state, ...s };
      enabled = !!canAct;
      toggle.disabled = false;
      drawer.classList.toggle('is-disabled', !enabled);
      if (open) render();
    },
    /** Ouvre le tiroir (et le fait clignoter) : appelé quand il manque des ouvriers pour une action. */
    reveal() {
      setOpen(true);
      drawer.classList.remove('is-flash'); void drawer.offsetWidth; drawer.classList.add('is-flash');
    },
    element: drawer,
    isOpen: () => open,
  };
}
