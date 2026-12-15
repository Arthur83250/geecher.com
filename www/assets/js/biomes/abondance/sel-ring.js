// Étape 580 : l'ARC DE SÉLECTION — un cercle fin, non terminé (un arc de 80 %), qui tourne autour d'une unité ou d'un bâtiment,
// ajusté à son contact avec le sol. Il remplace les sceaux pleins : sélection (à ma couleur), élément adverse inspecté (à sa
// couleur), et cible d'une attaque (à ma couleur). Le trait garde la même épaisseur quel que soit le rayon (une géométrie par
// rayon, arrondi au décimètre, partagée).

import * as THREE from 'three';

export const SEL_RING_WIDTH = 0.1;          // m : l'épaisseur du trait, au plus (étape 586 : × 0,5)
export const SEL_RING_TAPER = 0.22;         // (étape 586 : la part de l'arc, à chaque bout, où le trait s'affine jusqu'à la pointe)
export const SEL_RING_ARC = Math.PI * 2 * 0.8; // l'arc tracé (le reste : l'ouverture)
export const SEL_RING_SPIN = 0.9;           // rad/s

const cache = new Map();

/**
 * Un arc à plat (plan xz), de rayon extérieur r (m). Étape 586 : ses deux bouts sont en POINTE — le trait part d'une épaisseur
 * nulle et s'épaissit en s'éloignant du bout (sur SEL_RING_TAPER de l'arc), jusqu'à `width` (SEL_RING_WIDTH ; étape 659 : réglable).
 */
export function selRingGeometry(r, width = SEL_RING_WIDTH) {
  const k = Math.max(0.5, Math.round(r * 10) / 10), key = `${k}|${width}`;
  let g = cache.get(key);
  if (!g) {
    const n = Math.max(64, Math.round(k * 24)), mid = k - width / 2;
    const pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = t * SEL_RING_ARC;
      const e = Math.min(1, t / SEL_RING_TAPER, (1 - t) / SEL_RING_TAPER);
      const w = width * Math.sin(e * Math.PI / 2); // (un affinement arrondi, pas une ligne droite)
      const c = Math.cos(a), sn = Math.sin(a);
      pos.push(c * (mid - w / 2), 0, -sn * (mid - w / 2), c * (mid + w / 2), 0, -sn * (mid + w / 2));
      if (i < n) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    cache.set(key, g);
  }
  return g;
}

/** Libère les géométries partagées (fin de partie). */
export function disposeSelRings() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
