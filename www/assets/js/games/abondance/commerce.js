// Panneau « Ressources » (ex-« Commerce », étapes 90-91) : permanent, en bas à gauche de l'écran. Une COLONNE par ressource
// déjà produite : la ressource (icône, nom), son stock et sa production par seconde.
// Étape 500 : plus d'or, donc plus de vente des ressources — le panneau ne fait plus que montrer ses stocks.
// (Étape 206 : l'achat des ouvriers est ici, tout à gauche, d'une autre couleur : workforce.js, posé par le jeu.)

import { SVG, ROWS } from './resource-bar.js';
import { STOCK_PLURAL } from './zones.js';
import { panelHeader } from './panel-toggle.js';

const KINDS = ['wood', 'coal', 'oil', 'uranium', 'crystal']; // (étape 264 : + les cristaux luminescents)
const COLOR = Object.fromEntries(ROWS.map((r) => [r.id, r.color]));
const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');
const fmtRate = (r) => (Math.round(r * 10) / 10).toLocaleString('fr-FR');

export function createCommerce({ parent }) {
  const el = document.createElement('section');
  el.className = 'dn-commerce';
  el.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'dn-commerce-grid';
  // Étape 206 : l'achat des ouvriers (étape 209 : tout à gauche, avant les ressources) (workforce.js, posé ici par le jeu)
  const row = document.createElement('div');
  row.className = 'dn-commerce-row';
  const stocks = document.createElement('div');
  stocks.className = 'dn-commerce-sell';
  stocks.append(grid);
  const buy = document.createElement('div');
  buy.className = 'dn-commerce-buy';
  row.append(buy, stocks); // (étape 209 : l'achat tout à gauche : il ne se décale plus quand de nouvelles ressources apparaissent)
  el.append(panelHeader(el, 'Ressources', [row], 'commerce'), row);
  // Les clics dans le panneau ne doivent pas atteindre la carte (sélection, cadre, ordres)
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  parent.append(el);

  /** Une colonne : la ressource, son stock, sa production. */
  function makeColumn(k) {
    const col = document.createElement('div');
    col.className = 'dn-commerce-col';
    col.style.setProperty('--res', COLOR[k]);
    col.hidden = true;
    const head = document.createElement('div');
    head.className = 'dn-commerce-head';
    const icon = document.createElement('span');
    icon.className = 'res-icon';
    icon.innerHTML = SVG[k]; // contenu fixe défini dans resource-bar.js, jamais venu du réseau
    const name = document.createElement('span');
    name.className = 'dn-commerce-name';
    name.textContent = k === 'crystal' ? 'Cristaux' : STOCK_PLURAL[k].replace(/^./, (ch) => ch.toUpperCase()); // (étape 271 : « Cristaux », plus court)
    head.append(icon, name);
    const have = document.createElement('div');
    have.className = 'dn-commerce-have';
    const rate = document.createElement('div');
    rate.className = 'dn-commerce-price';
    col.append(head, have, rate);
    grid.append(col);
    return { col, have, rate, shown: false, stock: 0 };
  }
  const cols = Object.fromEntries(KINDS.map((k) => [k, makeColumn(k)]));
  const setText = (node, t) => { if (node.textContent !== t) node.textContent = t; };

  return {
    /** stock : { wood, coal, … } (valeurs actuelles) ; rates : production (une colonne apparaît dès la 1re production). */
    update(stock, rates, canAct) {
      el.classList.toggle('is-disabled', !canAct);
      let any = false;
      for (const k of KINDS) {
        const c = cols[k];
        c.stock = stock?.[k] ?? 0;
        const r = rates?.[k] ?? 0;
        c.shown ||= c.stock >= 1 || r > 0; // (reste affichée ensuite, même à 0)
        c.col.hidden = !c.shown;
        if (!c.shown) continue;
        any = true;
        setText(c.have, `${fmt(c.stock)} en stock`);
        setText(c.rate, r > 0 ? `+${fmtRate(r)} / s` : 'pas de production');
      }
      grid.hidden = !any;
    },
    element: el,
    /**
     * Étape 207 : la hauteur de référence des panneaux du bas — celle de ce panneau avec UNE ressource (et l'achat des
     * ouvriers), mesurée en affichant un instant la première colonne ; tout revient comme avant (rien ne se voit).
     */
    measureReference() {
      const c = cols[KINDS[0]];
      const saved = { colHidden: c.col.hidden, grid: grid.hidden, collapsed: el.classList.contains('is-collapsed'), folded: row.classList.contains('dn-folded') };
      const haveText = c.have.textContent, rateText = c.rate.textContent;
      if (!haveText) { c.have.textContent = '0 en stock'; c.rate.textContent = 'pas de production'; }
      c.col.hidden = false; grid.hidden = false;
      el.classList.remove('is-collapsed'); row.classList.remove('dn-folded');
      el.style.height = ''; // (sa hauteur naturelle)
      const h = el.offsetHeight;
      c.have.textContent = haveText; c.rate.textContent = rateText;
      c.col.hidden = saved.colHidden; grid.hidden = saved.grid;
      el.classList.toggle('is-collapsed', saved.collapsed); row.classList.toggle('dn-folded', saved.folded);
      return h;
    },
    /** Étape 206 : la place de l'achat des ouvriers, à gauche des ressources. */
    buySlot: buy,
    show(on) { el.hidden = !on; },
    dispose() { el.remove(); },
  };
}
