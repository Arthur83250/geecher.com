// Étape 581 : panneau « Armée » de la barre du bas, à droite de « Unité / bâtiment » — vide quand aucune armée n'est
// sélectionnée ; sinon une GRILLE de miniatures, une par armée sélectionnée (pas une par soldat), dans l'ordre guerriers,
// pilleurs, canonniers, tourelles, mines, géants (puis les autres). 5 colonnes, 3 lignes au plus.

import { panelHeader } from './panel-toggle.js';
import { unitImageOf } from './unit-images.js';

export const ARMY_GRID_COLS = 5;
export const ARMY_GRID_ROWS = 3;
const ORDER = ['infantry', 'saboteur', 'archer', 'turret', 'ancient', 'mine', 'troll', 'messenger'];
const rank = (kind) => { const i = ORDER.indexOf(kind); return i < 0 ? ORDER.length : i; };

export function createArmySelectPanel({ parent }) {
  const el = document.createElement('section');
  el.className = 'dn-army-sel';
  el.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'dn-army-grid';
  grid.style.setProperty('--cols', String(ARMY_GRID_COLS));
  el.append(panelHeader(el, 'Armée', [grid], 'army-sel'), grid);
  parent.append(el);
  let sig = '';
  return {
    element: el,
    /** list : [{ id, kind, image, title }] — les armées sélectionnées (dans n'importe quel ordre). */
    update(list) {
      const sorted = [...list].sort((a, b) => rank(a.kind) - rank(b.kind) || a.id - b.id).slice(0, ARMY_GRID_COLS * ARMY_GRID_ROWS);
      const next = sorted.map((a) => `${a.id}:${a.image}:${a.title}`).join('|');
      if (next === sig) return;
      sig = next;
      grid.replaceChildren(...sorted.map((a) => {
        const img = document.createElement('img');
        img.className = 'dn-army-thumb';
        img.alt = '';
        img.decoding = 'async';
        img.src = unitImageOf(a.image);
        img.title = a.title;
        return img;
      }));
    },
    dispose() { el.remove(); },
  };
}
