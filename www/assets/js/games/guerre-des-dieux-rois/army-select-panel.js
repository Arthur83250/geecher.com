// Étape 581 : panneau « Armée » de la barre du bas, à droite de « Unité / bâtiment » — vide quand aucune armée n'est
// sélectionnée ; sinon une GRILLE de miniatures, une par armée sélectionnée (pas une par soldat), dans l'ordre guerriers,
// pilleurs, canonniers, tourelles, mines, géants (puis les autres). 5 colonnes, 3 lignes au plus ; étape 582 : au-delà, des
// ONGLETS sous le titre (1, 2, 3…) — une grille par onglet.

import { panelHeader } from './panel-toggle.js';
import { unitImageOf } from './unit-images.js';

export const ARMY_GRID_COLS = 6; // (étape 583 : 6 colonnes, 2 lignes)
export const ARMY_GRID_ROWS = 2;
const ORDER = ['infantry', 'saboteur', 'archer', 'turret', 'ancient', 'mine', 'troll', 'messenger'];
const rank = (kind) => { const i = ORDER.indexOf(kind); return i < 0 ? ORDER.length : i; };

export function createArmySelectPanel({ parent }) {
  const el = document.createElement('section');
  el.className = 'dn-army-sel';
  el.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'dn-army-grid';
  grid.style.setProperty('--cols', String(ARMY_GRID_COLS));
  const tabs = document.createElement('div');
  tabs.className = 'dn-army-tabs';
  tabs.hidden = true;
  el.append(panelHeader(el, 'Armée', [grid], 'army-sel'), tabs, grid);
  parent.append(el);
  let sig = '', page = 0, last = [];
  const PER = ARMY_GRID_COLS * ARMY_GRID_ROWS;
  function render() {
    const pages = Math.max(1, Math.ceil(last.length / PER));
    page = Math.min(page, pages - 1);
    tabs.hidden = pages < 2;
    if (tabs.childElementCount !== (pages < 2 ? 0 : pages)) {
      tabs.replaceChildren(...(pages < 2 ? [] : Array.from({ length: pages }, (_, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dn-army-tab';
        b.textContent = String(k + 1);
        b.addEventListener('click', () => { page = k; render(); });
        return b;
      })));
    }
    [...tabs.children].forEach((b, k) => b.classList.toggle('is-active', k === page));
    grid.replaceChildren(...last.slice(page * PER, (page + 1) * PER).map((a) => {
      const img = document.createElement('img');
      img.className = 'dn-army-thumb';
      img.alt = '';
      img.decoding = 'async';
      img.src = unitImageOf(a.image);
      img.title = a.title;
      return img;
    }));
  }
  return {
    element: el,
    /** list : [{ id, kind, image, title }] — les armées sélectionnées (dans n'importe quel ordre). */
    update(list) {
      const sorted = [...list].sort((a, b) => rank(a.kind) - rank(b.kind) || a.id - b.id);
      const next = sorted.map((a) => `${a.id}:${a.image}:${a.title}`).join('|');
      if (next === sig) return;
      if (!list.length || sig === '') page = 0; // (une nouvelle sélection : le premier onglet)
      sig = next;
      last = sorted;
      render();
    },
    dispose() { el.remove(); },
  };
}
