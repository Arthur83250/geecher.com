// Forme du terrain : les îles du plan (map-data.js, généré par tools/build-map.py), sans dépendance à Three.js.
// Unités : mètres, sol à y = 0, centre de la carte en (0, 0).

import { MAP_WIDTH, MAP_DEPTH, LAND, ROCKS as ROCK_LIST, RIVERS, RIVER_HALF, BRIDGES, BRIDGE_LENGTH, BRIDGE_WIDTH, STATUE, RUINS, FLOWERS, PLATEAUS, PLATEAU_HEIGHT, WATER_OUTER, WATER_HOLES, FALLS } from './map-data.js';

export { MAP_WIDTH, MAP_DEPTH, RIVERS, RIVER_HALF, BRIDGES, BRIDGE_LENGTH, BRIDGE_WIDTH, STATUE, RUINS, FLOWERS, PLATEAUS, PLATEAU_HEIGHT, WATER_OUTER, WATER_HOLES, FALLS };
/**
 * Étape 413 : un pont = [x, z, angle de la rivière, longueur (m, sinon BRIDGE_LENGTH), au-dessus du vide (1)]. Les ponts du vide
 * relient chaque territoire à l'îlot central (Guerrion) : longs, sans rocher qui les bloque.
 */
export const bridgeLength = (b) => b?.[3] ?? BRIDGE_LENGTH;
export const isVoidBridge = (b) => !!b?.[4];
/** Étape 416 : largeur (m) d'un pont — ceux du vide, vers l'îlot central, sont deux fois plus larges. */
export const bridgeWidth = (b) => (isVoidBridge(b) ? 2 * BRIDGE_WIDTH : BRIDGE_WIDTH);

/** Étape 340 : rayon (m) des rochers posés sur les ponts (le pont fait BRIDGE_WIDTH = 7 m de large). */
export const BRIDGE_ROCK_R = 3.4;
/** Rochers (décor infranchissable, à contourner comme l'eau) : [{ x, z, r, seed }, ...]. */
export const ROCKS = [
  ...(ROCK_LIST ?? []).map(([x, z, r, seed]) => ({ x, z, r, seed })),
  // Étape 340 : un rocher au milieu de chaque pont — il bloque le passage tant qu'on ne l'a pas détruit (BRIDGE_ROCK_HP)
  ...(BRIDGES ?? []).filter((b) => !isVoidBridge(b)).map(([x, z], i) => ({ x, z, r: BRIDGE_ROCK_R, seed: 1201 + i * 37, bridge: true })), // (étape 413 : pas sur les ponts du vide)
];
/**
 * Étape 167 : tout le décor infranchissable, en disques : les rochers, la statue du spartiate et les ruines romaines
 * [{ x, z, r }] (les fleurs, elles, se traversent).
 */
/** Étape 201 : le décor fixe (statue, ruines) — les rochers, eux, se détruisent : obstacles de la partie (voir rooms.js). */
/**
 * Étape 316 : les MONUMENTS NEUTRES (cristaux pendant l'Obscurité), répartis équitablement. Les rivières découpent l'île en six
 * territoires, un par départ (ANCHORS) ; chaque monument est bien dans l'un d'eux (au moins 40 m de marche de plus pour les autres).
 *   - Guerrion (10) : au carrefour central, à 200–215 m à pied de chaque départ — disputé par tous ;
 *   - territoires 1 et 4 : un arc de triomphe (5) + un temple = 6 cristaux ;
 *   - territoires 0 et 3 : deux ruines (2 + 2) + un temple = 5 ; territoires 2 et 5 : une ruine + trois temples = 5.
 * Symétrie centrale de la carte : chaque monument a son jumeau en (-x, -z) (0 ↔ 3, 1 ↔ 4, 2 ↔ 5).
 * L'ARC DE TRIOMPHE (étape 307) : [x, z, r, yaw] ; face avant tournée vers la caméra (20°).
 */
export const ARCHES = [[103.69, -237.6, 5.5, 0.3491], [-103.69, 237.6, 5.5, 0.3491]]; // (étape 316 : deux arcs, dans deux territoires opposés)
/** Étape 312 : les TEMPLES — petits monuments destructibles (1 cristal) ; étape 316 : dix, répartis dans les territoires (voir ci-dessous). */
export const TEMPLES = [[-148.31, -209.6, 3, 0.3491], [148.31, 209.6, 3, 0.3491], [23.69, -269.6, 3, 0.3491], [-23.69, 269.6, 3, 0.3491], [195.69, -165.6, 3, 0.3491], [-195.69, 165.6, 3, 0.3491], [287.69, -73.6, 3, 0.3491], [-287.69, 73.6, 3, 0.3491], [60.78, -34.73, 3, 0.3491], [-60.78, 34.73, 3, 0.3491]];
export const FIXED_SOLIDS = [
  ...(STATUE ? [{ x: STATUE[0], z: STATUE[1], r: STATUE[2] }] : []),
  ...(RUINS ?? []).map(([x, z, r]) => ({ x, z, r })),
  ...ARCHES.map(([x, z, r]) => ({ x, z, r })),
  ...TEMPLES.map(([x, z, r]) => ({ x, z, r })),
];
/**
 * Étape 281 : la statue et les ruines se détruisent aussi (pendant l'Obscurité) : [{ x, z, r, kind: 'statue' | 'ruin' }],
 * indice 0 = la statue (si elle existe), puis les ruines dans l'ordre de RUINS. Obstacles de la partie (rooms.js), plus
 * dans la grille fixe de pathfind.js ; on ne construit toujours pas à leur place (SOLIDS).
 */
const N_STATUE = STATUE ? 1 : 0, N_RUINS = (RUINS ?? []).length, N_ARCHES = ARCHES.length;
export const DECOR = FIXED_SOLIDS.map((k, i) => {
  const j = i - N_STATUE - N_RUINS;
  if (j < 0) return { ...k, kind: i < N_STATUE ? 'statue' : 'ruin' };
  return j < N_ARCHES ? { ...k, kind: 'arch', yaw: ARCHES[j][3] } : { ...k, kind: 'temple', yaw: TEMPLES[j - N_ARCHES][3] }; // (étape 307 : les arcs de triomphe ; étape 312 : les temples)
});
export const SOLIDS = [
  ...ROCKS.map((k) => ({ x: k.x, z: k.z, r: k.r })),
  ...FIXED_SOLIDS,
];
/** Distance (m) de (x, z) à la ligne médiane de la rivière la plus proche. */
export function riverDistance(x, z) {
  let best = Infinity;
  for (const line of RIVERS ?? []) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) best = d;
    }
  }
  return best;
}
/** (x, z) est-il sur un pont ? `pad` : marge sur les côtés (m). Renvoie le pont [x, z, angle] ou null. */
export function bridgeAt(x, z, pad = 0) {
  for (const b of BRIDGES ?? []) {
    const ca = Math.cos(b[2]), sa = Math.sin(b[2]);
    const along = (x - b[0]) * ca + (z - b[1]) * sa;   // le long de la rivière (la largeur du pont)
    const across = -(x - b[0]) * sa + (z - b[1]) * ca; // en travers (la longueur du pont)
    if (Math.abs(along) <= bridgeWidth(b) / 2 + pad && Math.abs(across) <= bridgeLength(b) / 2 + pad) return b; // (étape 413 : sa longueur ; 416 : sa largeur)
  }
  return null;
}
/**
 * Distance (m) du point (x, z) au bord de l'obstacle de décor le plus proche — rochers, statue, ruines, et (étape 167) les
 * rivières, ponts compris : on ne construit ni dans l'eau ni sur un pont (négative : dedans).
 */
export function rockClearance(x, z) {
  let best = Infinity;
  for (const k of SOLIDS) best = Math.min(best, Math.hypot(k.x - x, k.z - z) - k.r);
  if (RIVERS?.length) best = Math.min(best, riverDistance(x, z) - RIVER_HALF - (bridgeAt(x, z, 2) ? 4 : 0));
  if (PLATEAUS?.length) best = Math.min(best, plateauDistance(x, z));
  return best;
}

/** Étape 172 : rectangles englobants des plateaux (pour aller vite). */
const PLATEAU_BOXES = (PLATEAUS ?? []).map((p) => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of p) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  return { minX, maxX, minZ, maxZ };
});
// Pour aller vite (appelée très souvent) : une grille de distances (1 m) autour de chaque plateau, calculée une fois au
// chargement, lue avec une interpolation ; au-delà de la bande (PLATEAU_BAND m), la distance au rectangle englobant suffit.
const PLATEAU_BAND = 14, PG = 1;
const PLATEAU_GRIDS = (PLATEAUS ?? []).map((p, k) => {
  const b = PLATEAU_BOXES[k];
  const ox = b.minX - PLATEAU_BAND, oz = b.minZ - PLATEAU_BAND;
  const nx = Math.ceil((b.maxX - b.minX + 2 * PLATEAU_BAND) / PG) + 1, nz = Math.ceil((b.maxZ - b.minZ + 2 * PLATEAU_BAND) / PG) + 1;
  const d = new Float32Array(nx * nz).fill(PLATEAU_BAND + 1);
  // (distance : chaque segment du contour ne met à jour que les nœuds proches de lui)
  for (let a = 0, c = p.length - 1; a < p.length; c = a++) {
    const [ax, az] = p[c], [bx, bz] = p[a];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - PLATEAU_BAND - ox) / PG)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + PLATEAU_BAND - ox) / PG));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - PLATEAU_BAND - oz) / PG)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + PLATEAU_BAND - oz) / PG));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = ox + i * PG, z = oz + j * PG;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      const e = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (e < d[j * nx + i]) d[j * nx + i] = e;
    }
  }
  // (signe : négatif dedans — remplissage ligne par ligne)
  for (let j = 0; j < nz; j++) {
    const z = oz + j * PG, cuts = [];
    for (let a = 0, c = p.length - 1; a < p.length; c = a++) {
      const [xa, za] = p[a], [xb, zb] = p[c];
      if ((za > z) !== (zb > z)) cuts.push(xa + ((z - za) * (xb - xa)) / (zb - za));
    }
    cuts.sort((u, v) => u - v);
    for (let q = 0; q + 1 < cuts.length; q += 2) {
      for (let i = Math.max(0, Math.ceil((cuts[q] - ox) / PG)); i <= Math.min(nx - 1, Math.floor((cuts[q + 1] - ox) / PG)); i++) d[j * nx + i] = -d[j * nx + i];
    }
  }
  return { ox, oz, nx, nz, d };
});
/** Étape 172 : distance (m) au bord du plateau le plus proche (négative : sur un plateau, inaccessible). */
export function plateauDistance(x, z) {
  let best = Infinity;
  for (let k = 0; k < PLATEAU_GRIDS.length; k++) {
    const g = PLATEAU_GRIDS[k];
    const fx = (x - g.ox) / PG, fz = (z - g.oz) / PG;
    if (fx < 0 || fz < 0 || fx >= g.nx - 1 || fz >= g.nz - 1) {
      const b = PLATEAU_BOXES[k];
      const out = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
      if (out < best) best = out; // (hors de la bande : au moins PLATEAU_BAND m)
      continue;
    }
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, o = j * g.nx + i;
    const v = (g.d[o] * (1 - tx) + g.d[o + 1] * tx) * (1 - tz) + (g.d[o + g.nx] * (1 - tx) + g.d[o + g.nx + 1] * tx) * tz;
    if (v < best) best = v;
  }
  return best;
}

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
export function smooth(ring, passes = 2) {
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
