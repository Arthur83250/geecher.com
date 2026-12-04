// Étape 580 : l'ARC DE SÉLECTION — un cercle fin, non terminé (un arc de 80 %), qui tourne autour d'une unité ou d'un bâtiment,
// ajusté à son contact avec le sol. Il remplace les sceaux pleins : sélection (à ma couleur), élément adverse inspecté (à sa
// couleur), et cible d'une attaque (à ma couleur). Le trait garde la même épaisseur quel que soit le rayon (une géométrie par
// rayon, arrondi au décimètre, partagée).

import * as THREE from 'three';

export const SEL_RING_WIDTH = 0.2;          // m : l'épaisseur du trait
export const SEL_RING_ARC = Math.PI * 2 * 0.8; // l'arc tracé (le reste : l'ouverture)
export const SEL_RING_SPIN = 0.9;           // rad/s

const cache = new Map();

/** Un arc à plat (plan xz), de rayon extérieur r (m). */
export function selRingGeometry(r) {
  const k = Math.max(0.5, Math.round(r * 10) / 10);
  let g = cache.get(k);
  if (!g) {
    g = new THREE.RingGeometry(Math.max(0.05, k - SEL_RING_WIDTH), k, Math.max(48, Math.round(k * 20)), 1, 0, SEL_RING_ARC).rotateX(-Math.PI / 2);
    cache.set(k, g);
  }
  return g;
}

/** Libère les géométries partagées (fin de partie). */
export function disposeSelRings() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
