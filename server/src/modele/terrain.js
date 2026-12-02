// Forme du terrain : les îles du plan (map-data.js, généré par tools/build-map.py), sans dépendance à Three.js.
// Unités : mètres, sol à y = 0, centre de la carte en (0, 0).

import { MAP_WIDTH, MAP_DEPTH, LAND } from './map-data.js';

export { MAP_WIDTH, MAP_DEPTH };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lissage de Chaikin : arrondit les angles du contour (2 passes ≈ côte naturelle). */
function smooth(ring, passes = 2) {
  let pts = ring;
  for (let k = 0; k < passes; k++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
      out.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    pts = out;
  }
  return pts;
}

/** Les masses de terre : [{ outer: [[x, z]...], holes: [[[x, z]...]...] }] */
export const landmasses = LAND.map((m) => ({ outer: smooth(m.outer), holes: m.holes.map((h) => smooth(h)) }));

/** Tous les contours (extérieurs et trous) : pour dessiner les plages, la carte de côte, les bords... */
export const allRings = landmasses.flatMap((m) => [m.outer, ...m.holes]);

function inRing(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Le point (x, z) est-il sur la terre ferme ? (pour placer des éléments sur le terrain) */
export function isLand(x, z) {
  for (const m of landmasses) {
    if (inRing(x, z, m.outer) && !m.holes.some((h) => inRing(x, z, h))) return true;
  }
  return false;
}

/** Numéro de la masse de terre (île) qui contient (x, z), ou -1 en mer. */
export function landmassIndex(x, z) {
  return landmasses.findIndex((m) => inRing(x, z, m.outer) && !m.holes.some((h) => inRing(x, z, h)));
}

/** Rectangle englobant d'une masse de terre : { minX, maxX, minZ, maxZ }. */
export function landmassBounds(i) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of landmasses[i].outer) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

/** Rectangle englobant de toutes les terres : { minX, maxX, minZ, maxZ }. */
export function landBounds() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of landmasses.flatMap((m) => m.outer)) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}
