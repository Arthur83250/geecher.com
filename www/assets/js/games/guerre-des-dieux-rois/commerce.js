// Panneau « Ressources » (ex-« Commerce », étapes 90-91) : la première section de la barre du bas.
// Étape 502 : une seule COLONNE — une ligne par ressource déjà produite : son icône, son nom, son stock. Rien d'autre
// (plus de production par seconde, plus d'achat d'ouvriers : ils se forment au centre de commandement — étape 501).

import { SVG, ROWS } from './resource-bar.js';
import { STOCK_PLURAL } from '../../biomes/abondance/zones.js';
import { panelHeader } from './panel-toggle.js';

const KINDS = ['wood', 'coal', 'oil', 'uranium', 'crystal']; // (étape 264 : + les cristaux luminescents)
const COLOR = Object.fromEntries(ROWS.map((r) => [r.id, r.color]));
const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');

export function createCommerce({ parent }) {
  const el = document.createElement('section');
  el.className = 'dn-commerce';
  el.hidden = true;
  const list = document.createElement('div');
  list.className = 'dn-commerce-list';
  el.append(panelHeader(el, 'Ressources', [list], 'commerce'), list);
  // Les clics dans le panneau ne doivent pas atteindre la carte (sélection, cadre, ordres)
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  parent.append(el);

  /** Une ligne : l'icône, le nom, le stock. */
  function makeRow(k) {
    const row = document.createElement('div');
    row.className = 'dn-commerce-res';
    row.style.setProperty('--res', COLOR[k]);
    row.hidden = true;
    const icon = document.createElement('span');
    icon.className = 'res-icon';
    icon.innerHTML = SVG[k]; // contenu fixe défini dans resource-bar.js, jamais venu du réseau
    const name = document.createElement('span');
    name.className = 'dn-commerce-name';
    name.textContent = k === 'crystal' ? 'Cristaux' : STOCK_PLURAL[k].replace(/^./, (ch) => ch.toUpperCase()); // (étape 271 : « Cristaux », plus court)
    const have = document.createElement('b');
    have.className = 'dn-commerce-have';
    row.append(icon, name, have);
    list.append(row);
    return { row, have, shown: false };
  }
  const rows = Object.fromEntries(KINDS.map((k) => [k, makeRow(k)]));

  return {
    /** stock : { wood, coal, … } (valeurs actuelles) ; rates : production (une ligne apparaît dès la 1re production). */
    update(stock, rates, canAct) {
      el.classList.toggle('is-disabled', !canAct);
      for (const k of KINDS) {
        const r = rows[k];
        const n = stock?.[k] ?? 0;
        r.shown ||= n >= 1 || (rates?.[k] ?? 0) > 0; // (reste affichée ensuite, même à 0)
        r.row.hidden = !r.shown;
        if (!r.shown) continue;
        const t = fmt(n);
        if (r.have.textContent !== t) r.have.textContent = t;
      }
    },
    element: el,
    show(on) { el.hidden = !on; },
    dispose() { el.remove(); },
  };
}
