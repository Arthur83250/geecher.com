// Zones de départ et emplacement des ressources : un disque qui doit tenir ENTIÈREMENT sur la terre ferme.
// Aucune dépendance à Three.js. ATTENTION : ce fichier existe en deux exemplaires strictement identiques
// (comme terrain.js et map-data.js) : www/assets/js/games/modele/ (navigateur) et server/src/modele/ (serveur).
// Si tu en modifies un, copie-le à l'autre endroit (un test vérifie qu'ils sont identiques).

import { allRings, isLand, landBounds, landmasses, landmassIndex, landmassBounds } from './terrain.js';

export const ZONE_RADIUS = 4;     // mètres : le disque bleu du plan
export const PLACE_SECONDS = 20;  // durée du placement
const MARGIN = 0.05;              // marge de sécurité au bord

// Tous les segments des contours, à plat : [x1, z1, x2, z2, ...]
const SEGMENTS = (() => {
  const out = [];
  for (const ring of allRings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      out.push(a[0], a[1], b[0], b[1]);
    }
  }
  return Float64Array.from(out);
})();

/** Point du bord le plus proche de (x, z) : { d: distance, px, pz }. */
function nearestEdge(x, z) {
  let best = Infinity, bx = 0, bz = 0;
  for (let i = 0; i < SEGMENTS.length; i += 4) {
    const x1 = SEGMENTS[i], z1 = SEGMENTS[i + 1];
    const dx = SEGMENTS[i + 2] - x1, dz = SEGMENTS[i + 3] - z1;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = x1 + t * dx, qz = z1 + t * dz;
    const d2 = (x - qx) * (x - qx) + (z - qz) * (z - qz);
    if (d2 < best) { best = d2; bx = qx; bz = qz; }
  }
  return { d: Math.sqrt(best), px: bx, pz: bz };
}

/** Le disque de centre (x, z) et de rayon r est-il entièrement sur la terre ? */
export function zoneFits(x, z, r = ZONE_RADIUS) {
  return isLand(x, z) && nearestEdge(x, z).d >= r;
}

/** La zone (x, z) chevauche-t-elle l'une des zones `others` ([[x, z], ...]) ? Deux zones qui se touchent ne se chevauchent pas. */
export function overlaps(x, z, others, r = ZONE_RADIUS) {
  return others.some((o) => Math.hypot(o[0] - x, o[1] - z) < 2 * r - 0.01);
}

/** Zone valide : entièrement sur la terre ET sans chevaucher les autres. */
export function zoneFree(x, z, others = [], r = ZONE_RADIUS) {
  return !overlaps(x, z, others, r) && zoneFits(x, z, r);
}

/**
 * Ramène une zone voulue en (x, z) à l'endroit valide le plus proche :
 *  1. on la repousse le long du bord pour qu'elle tienne sur la terre ;
 *  2. si elle chevauche encore une autre zone (ou si on est dans un détroit étroit), on cherche en spirale
 *     autour du point cliqué la première place libre.
 * Renvoie [x, z] ou null s'il n'y a aucune place.
 */
export function fitZone(x, z, r = ZONE_RADIUS, others = []) {
  let cx = x, cz = z;
  for (let i = 0; i < 12; i++) {
    const inside = isLand(cx, cz);
    const e = nearestEdge(cx, cz);
    if (inside && e.d >= r) break;
    let nx = inside ? cx - e.px : e.px - cx;
    let nz = inside ? cz - e.pz : e.pz - cz;
    const len = Math.hypot(nx, nz);
    if (len < 1e-9) { nx = 1; nz = 0; } else { nx /= len; nz /= len; }
    cx = e.px + nx * (r + MARGIN);
    cz = e.pz + nz * (r + MARGIN);
  }
  if (zoneFree(cx, cz, others, r)) return [cx, cz];
  if (zoneFree(x, z, others, r)) return [x, z];

  for (let rho = 0.5; rho <= 500; rho += 0.5) {
    const n = Math.max(12, Math.ceil((2 * Math.PI * rho) / 1.5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const px = x + Math.cos(a) * rho, pz = z + Math.sin(a) * rho;
      if (!overlaps(px, pz, others, r) && zoneFits(px, pz, r)) return [px, pz]; // test peu coûteux d'abord
    }
  }
  return null;
}

/** Zone au hasard sur la terre, sans chevaucher `others` ([[x, z], ...]). `rng` : () => [0, 1[. */
export function randomZone(rng, others = [], r = ZONE_RADIUS) {
  const b = landBounds();
  for (let i = 0; i < 4000; i++) {
    const x = b.minX + rng() * (b.maxX - b.minX);
    const z = b.minZ + rng() * (b.maxZ - b.minZ);
    if (zoneFree(x, z, others, r)) return [x, z];
  }
  return fitZone(0, 0, r, others);
}

// ---------- Ressources (étape 18) ----------
// Chaque ressource occupe un disque de la taille d'une zone de joueur. Tout est tiré au hasard sur la terre,
// avec une seule règle : au moins une forêt sur chaque île.

export const RESOURCE_COUNTS = [['crystal', 1], ['uranium', 3], ['oil', 6], ['coal', 8], ['forest', 16]];
const RESOURCE_GAP = 0.6; // petit espace entre deux ressources, pour distinguer chaque forme

/**
 * Tire l'emplacement de toutes les ressources. `rng` : () => [0, 1[.
 * Renvoie [[type, x, z], ...] (type : 'forest', 'coal', 'oil', 'uranium' ou 'crystal').
 */
export function generateResources(rng, r = ZONE_RADIUS) {
  const out = [];
  const free = (x, z) => zoneFits(x, z, r) && out.every((o) => Math.hypot(o[1] - x, o[2] - z) >= 2 * r + RESOURCE_GAP);
  const place = (type, box, island = -1) => {
    for (let i = 0; i < 6000; i++) {
      const x = box.minX + rng() * (box.maxX - box.minX);
      const z = box.minZ + rng() * (box.maxZ - box.minZ);
      if (island >= 0 && landmassIndex(x, z) !== island) continue;
      if (!free(x, z)) continue;
      out.push([type, Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
      return true;
    }
    return false;
  };

  let forests = 0;
  for (let i = 0; i < landmasses.length; i++) if (place('forest', landmassBounds(i), i)) forests++; // une forêt par île
  const all = landBounds();
  for (const [type, count] of RESOURCE_COUNTS) {
    const todo = type === 'forest' ? count - forests : count;
    for (let k = 0; k < todo; k++) place(type, all);
  }
  return out;
}
