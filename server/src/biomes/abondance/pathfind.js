// Itinéraire d'une armée sur la terre ferme : l'océan (autour de l'île et dans les lacs) ne se traverse pas.
// Grille de 2 m sur toute la carte (calculée une seule fois), recherche A* en 8 directions, puis lissage : on ne garde
// que les virages nécessaires (lignes droites tant que la vue est dégagée). Module partagé navigateur / serveur.

import { allRings, landBounds, FIXED_SOLIDS, RIVERS, RIVER_HALF, BRIDGES, bridgeLength, bridgeWidth, PLATEAUS } from './terrain.js';

const CELL = 2;       // m
const HW = 1.3;       // poids de l'heuristique de A* (étape 144 : recherches plus rapides)
const MAX_EXPAND = 30000; // cases explorées au plus par une recherche (étape 144)
const MARGIN = 8;     // m de marge autour des terres
const CLEAR = 4;      // m : distance minimale entre le centre d'une armée et l'eau
export const PATH_CLEAR = CLEAR; // (étape 201 : marge autour d'un rocher, obstacle de la partie)
let grid = null;      // { ox, oz, nx, nz, walk: Uint8Array }

function build() {
  const b = landBounds();
  const ox = b.minX - MARGIN, oz = b.minZ - MARGIN;
  const nx = Math.ceil((b.maxX - b.minX + 2 * MARGIN) / CELL) + 1;
  const nz = Math.ceil((b.maxZ - b.minZ + 2 * MARGIN) / CELL) + 1;
  // Terre / mer par balayage de lignes (règle pair-impair : les lacs, trous du polygone, restent de la mer)
  const land = new Uint8Array(nx * nz);
  const xs = [];
  for (let j = 0; j < nz; j++) {
    const z = oz + j * CELL;
    xs.length = 0;
    for (const ring of allRings) {
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [xa, za] = ring[a], [xb, zb] = ring[b];
        if ((za > z) !== (zb > z)) xs.push(xa + ((z - za) * (xb - xa)) / (zb - za));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - ox) / CELL)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - ox) / CELL));
      for (let i = i0; i <= i1; i++) land[j * nx + i] = 1;
    }
  }
  // Étape 167 : les rivières sont de l'eau (on les dessine segment par segment sur la grille)
  for (const line of RIVERS ?? []) {
    for (let s = 0; s + 1 < line.length; s++) {
      const [ax, az] = line[s], [bx, bz] = line[s + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - RIVER_HALF - ox) / CELL)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + RIVER_HALF - ox) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - RIVER_HALF - oz) / CELL)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + RIVER_HALF - oz) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = ox + i * CELL, z = oz + j * CELL;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        if (Math.hypot(ax + dx * t - x, az + dz * t - z) < RIVER_HALF) land[j * nx + i] = 0;
      }
    }
  }
  // Étape 172 : les plateaux surélevés sont inaccessibles (comme l'eau : on en reste à CLEAR m)
  for (const poly of PLATEAUS ?? []) {
    let z0 = Infinity, z1 = -Infinity;
    for (const [, z] of poly) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let j = Math.max(0, Math.floor((z0 - oz) / CELL)); j <= Math.min(nz - 1, Math.ceil((z1 - oz) / CELL)); j++) {
      const z = oz + j * CELL, cuts = [];
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const [xa, za] = poly[a], [xb, zb] = poly[b];
        if ((za > z) !== (zb > z)) cuts.push(xa + ((z - za) * (xb - xa)) / (zb - za));
      }
      cuts.sort((p, q) => p - q);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((cuts[k] - ox) / CELL)), i1 = Math.min(nx - 1, Math.floor((cuts[k + 1] - ox) / CELL));
        for (let i = i0; i <= i1; i++) land[j * nx + i] = 0;
      }
    }
  }
  // Praticable : la terre est partout dans un rayon de CLEAR m (l'armée, 4 m de rayon, ne déborde jamais sur l'eau)
  const k = Math.ceil(CLEAR / CELL);
  const disc = [];
  for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) if (Math.hypot(di, dj) * CELL <= CLEAR + 1e-6) disc.push([di, dj]);
  const walk = new Uint8Array(nx * nz);
  for (let j = k; j < nz - k; j++) {
    for (let i = k; i < nx - k; i++) {
      let ok = 1;
      for (const [di, dj] of disc) if (!land[(j + dj) * nx + i + di]) { ok = 0; break; }
      walk[j * nx + i] = ok;
    }
  }
  // Étape 167 : les ponts — un passage praticable au milieu de chaque pont, d'une rive à l'autre (au-delà des berges)
  // (étape 216 : on note ces cases — `bridge` — : les casernes qui marchent n'y passent pas, elles sont réservées aux armées)
  const bridge = new Uint8Array(nx * nz);
  for (const b of BRIDGES ?? []) {
    const [bx, bz, a] = b;
    const ca = Math.cos(a), sa = Math.sin(a), half = bridgeLength(b) / 2 + CLEAR; // (étape 413 : les ponts du vide sont longs)
    const hw = bridgeWidth(b) / 2 - 2; // (étape 416 : le centre d'une armée reste à 2 m du bord — 1,5 m sur un pont de 7 m)
    for (let s = -half; s <= half; s += CELL / 2) for (let w = -hw; w <= hw + 1e-6; w += Math.max(0.5, hw / Math.ceil(hw / (CELL / 2)))) {
      const x = bx - sa * s + ca * w, z = bz + ca * s + sa * w;
      const i = Math.round((x - ox) / CELL), j = Math.round((z - oz) / CELL);
      if (i >= 0 && j >= 0 && i < nx && j < nz && !walk[j * nx + i]) { walk[j * nx + i] = 1; bridge[j * nx + i] = 1; }
    }
  }
  // Le décor infranchissable (rochers, statue, ruines) : comme l'eau (le centre d'une armée reste à CLEAR m de leur bord)
  for (const r of []) { // (étape 201 : sans les rochers, destructibles : obstacles passés à findPath ; étape 281 : ni la statue ni les ruines, destructibles aussi)
    const R = r.r + CLEAR;
    for (let j = Math.max(0, Math.floor((r.z - R - oz) / CELL)); j <= Math.min(nz - 1, Math.ceil((r.z + R - oz) / CELL)); j++) {
      for (let i = Math.max(0, Math.floor((r.x - R - ox) / CELL)); i <= Math.min(nx - 1, Math.ceil((r.x + R - ox) / CELL)); i++) {
        if (Math.hypot(ox + i * CELL - r.x, oz + j * CELL - r.z) < R) walk[j * nx + i] = 0;
      }
    }
  }
  // Composantes connexes de la zone praticable (4 voisins : ce sont exactement les cases que A* peut relier)
  const components = (ok) => {
    const comp = new Int32Array(nx * nz).fill(-1);
    let label = 0;
    const stack = [];
    for (let c0 = 0; c0 < nx * nz; c0++) {
      if (!ok(c0) || comp[c0] !== -1) continue;
      comp[c0] = label;
      stack.push(c0);
      while (stack.length) {
        const c = stack.pop();
        const i = c % nx;
        for (const n of [c - 1, c + 1, c - nx, c + nx]) {
          if (n < 0 || n >= nx * nz || (n === c - 1 && i === 0) || (n === c + 1 && i === nx - 1)) continue;
          if (ok(n) && comp[n] === -1) { comp[n] = label; stack.push(n); }
        }
      }
      label++;
    }
    return comp;
  };
  const comp = components((c) => walk[c]);
  let landComp = null; // (étape 216 : sans les ponts — calculées à la première caserne qui marche)
  return { ox, oz, nx, nz, walk, comp, bridge, landComp: () => (landComp ??= components((c) => walk[c] && !bridge[c])) };
}
const G = () => (grid ??= build());

const cellOf = (g, x, z) => [Math.round((x - g.ox) / CELL), Math.round((z - g.oz) / CELL)];
const inside = (g, i, j) => i >= 0 && j >= 0 && i < g.nx && j < g.nz;
const walkable = (g, i, j) => inside(g, i, j) && g.walk[j * g.nx + i] === 1;
const centre = (g, i, j) => [g.ox + i * CELL, g.oz + j * CELL];

/** Le point (x, z) est-il praticable pour une armée ? */
export function isWalkable(x, z) {
  const g = G();
  const [i, j] = cellOf(g, x, z);
  return walkable(g, i, j);
}

/** Cellule praticable la plus proche de (x, z) (recherche en anneaux), ou null. `comp` : seulement dans cette composante. */
function nearestWalkable(g, x, z, comp = -1, wk = walkable, comps = g.comp) {
  let [ci, cj] = cellOf(g, x, z);
  ci = Math.max(0, Math.min(g.nx - 1, ci)); // un clic hors de la carte : on part du bord de la grille
  cj = Math.max(0, Math.min(g.nz - 1, cj));
  const ok = (i, j) => wk(g, i, j) && (comp < 0 || comps[j * g.nx + i] === comp);
  if (ok(ci, cj)) return [ci, cj];
  for (let r = 1; r < Math.max(g.nx, g.nz); r++) {
    let best = null, bestD = Infinity;
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !ok(i, j)) continue;
        const [px, pz] = centre(g, i, j);
        const d = Math.hypot(px - x, pz - z);
        if (d < bestD) { bestD = d; best = [i, j]; }
      }
    }
    if (best) return best;
  }
  return null;
}

/** La ligne droite de a à b ne quitte-t-elle jamais la terre praticable ? (échantillonnée tous les 0,5 m) */
function clearLine(g, a, b, wk = walkable) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / (CELL / 4)));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const [i, j] = cellOf(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (!wk(g, i, j)) return false;
  }
  return true;
}

// ---------- Obstacles (étape 105), gardés en mémoire (étape 114) ----------
// Pour chaque case : le nombre d'obstacles qui la couvrent (0 = libre). La carte n'est recalculée que si la liste des
// obstacles change (une tour posée, détruite ou replacée, un centre éliminé) : les ressources, elles, ne bougent jamais.
let occ = null, occKey = '';
/**
 * Étape 355 : distance (m) d'un point au BORD d'un obstacle — négative à l'intérieur. Un obstacle est un disque [x, z, r] ou
 * une boîte [x, z, marge, hx, hz, yaw] (demi-largeur hx, demi-profondeur hz dans son repère, tourné de yaw autour de y comme
 * un objet three.js ; la marge s'ajoute tout autour).
 */
export function obstacleGap(o, px, pz) {
  const dx = px - o[0], dz = pz - o[1];
  if (o.length < 4) return Math.hypot(dx, dz) - o[2];
  const c = Math.cos(o[5]), s = Math.sin(o[5]);
  const qx = Math.abs(dx * c - dz * s) - o[3], qz = Math.abs(dx * s + dz * c) - o[4];
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - o[2];
}
/** Rayon du cercle qui contient l'obstacle. */
export const obstacleReach = (o) => (o.length < 4 ? o[2] : Math.hypot(o[3], o[4]) + o[2]);

/** Les cases couvertes par un obstacle (disque ou boîte, voir obstacleGap) : le centre d'une armée reste hors de l'obstacle. */
function cellsOf(g, o) {
  const out = [], [x, z] = o, r = obstacleReach(o);
  const i0 = Math.max(0, Math.floor((x - r - g.ox) / CELL)), i1 = Math.min(g.nx - 1, Math.ceil((x + r - g.ox) / CELL));
  const j0 = Math.max(0, Math.floor((z - r - g.oz) / CELL)), j1 = Math.min(g.nz - 1, Math.ceil((z + r - g.oz) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (obstacleGap(o, g.ox + i * CELL, g.oz + j * CELL) < 0) out.push(j * g.nx + i);
  return out;
}
/** Signature d'une liste d'obstacles (elle change dès qu'un obstacle apparaît, disparaît ou bouge). */
function keyOf(obstacles) {
  let s1 = 0, s2 = 0;
  for (let k = 0; k < obstacles.length; k++) {
    const [x, z, r, hx = 0, hz = 0, yaw = 0] = obstacles[k];
    s1 += (x * 1.7 + z * 3.1 + r * 7.3 + hx * 5.9 + hz * 2.3 + yaw * 11.1) * (k + 1);
    s2 += x * x * 0.01 + z * 0.37 + r + hx * 0.71 + hz * 0.53;
  }
  return `${obstacles.length}|${s1}|${s2}`;
}
function obstacleMap(g, obstacles) {
  const key = keyOf(obstacles);
  if (occ && key === occKey) return occ;
  occ ??= new Uint16Array(g.nx * g.nz);
  occ.fill(0);
  for (const o of obstacles) for (const k of cellsOf(g, o)) occ[k]++;
  occKey = key;
  return occ;
}

/** Petit tas binaire (file de priorité) pour A*. */
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = v[0];
    const lk = k.pop(), lv = v.pop();
    if (k.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mk = lk;
        if (l < k.length && k[l] < mk) { m = l; mk = k[l]; }
        if (r < k.length && k[r] < mk) { m = r; mk = k[r]; }
        if (m === i) break;
        k[i] = k[m]; v[i] = v[m]; i = m;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

/**
 * Itinéraire de (x0, z0) vers (x1, z1) en contournant l'océan. Une destination en mer (ou trop près de l'eau) est ramenée au
 * point praticable le plus proche. Renvoie les points de passage [[x, z], ...] (sans le départ, avec l'arrivée), ou null.
 */
export function findPath(x0, z0, x1, z1, obstacles = null, { noBridges = false } = {}) {
  const g = G();
  // Étape 216 : `noBridges` (une caserne qui marche) — les ponts sont réservés aux armées : elle contourne les rivières
  const base = noBridges ? (gg, i, j) => walkable(gg, i, j) && !gg.bridge[j * gg.nx + i] : walkable;
  const comps = noBridges ? g.landComp() : g.comp;
  if (!obstacles?.length) return search(g, x0, z0, x1, z1, base, comps);
  // Obstacles (étape 105) : contournés ; celui où se trouve l'armée au départ est ignoré (elle doit pouvoir en sortir)
  const map = obstacleMap(g, obstacles);
  const freed = [];
  for (const o of obstacles) if (obstacleGap(o, x0, z0) < 0) for (const k of cellsOf(g, o)) { map[k]--; freed.push(k); }
  try {
    return search(g, x0, z0, x1, z1, (gg, i, j) => base(gg, i, j) && map[j * gg.nx + i] === 0, comps);
  } finally {
    for (const k of freed) map[k]++; // (on remet l'obstacle ignoré)
  }
}

// Mémoire de la recherche A*, réutilisée d'un appel à l'autre (étape 114) : une case n'a de coût que si son tampon `seen`
// vaut le numéro de la recherche en cours (pas de remise à zéro, pas de nouvelle réservation de mémoire à chaque appel)
let buf = null, gen = 0;
function buffers(N) {
  if (!buf || buf.N !== N) buf = { N, cost: new Float32Array(N), prev: new Int32Array(N), seen: new Uint32Array(N), closed: new Uint32Array(N) };
  if (++gen >= 0xffffffff) { buf.seen.fill(0); buf.closed.fill(0); gen = 1; }
  return buf;
}

function search(g, x0, z0, x1, z1, walkable, comps = g.comp) {
  const s = nearestWalkable(g, x0, z0, -1, walkable, comps);
  if (!s) return null;
  // Arrivée : le point praticable le plus proche de la destination, PARMI ceux qu'on peut atteindre depuis le départ
  const sc = comps[s[1] * g.nx + s[0]];
  const e = nearestWalkable(g, x1, z1, sc, walkable, comps);
  if (!e) return null;
  const [ei, ej] = cellOf(g, x1, z1);
  const from = walkable(g, ...cellOf(g, x0, z0)) ? [x0, z0] : centre(g, ...s);
  const to = walkable(g, ei, ej) && comps[ej * g.nx + ei] === sc ? [x1, z1] : centre(g, ...e);
  if (clearLine(g, from, to, walkable)) return [to.map((v) => Math.round(v * 100) / 100)];

  const N = g.nx * g.nz;
  const { cost, prev, seen, closed } = buffers(N);
  const G0 = gen;
  const costOf = (n) => (seen[n] === G0 ? cost[n] : Infinity);
  const prevOf = (n) => (seen[n] === G0 ? prev[n] : -1);
  const start = s[1] * g.nx + s[0], goal = e[1] * g.nx + e[0];
  // (étape 144 : heuristique pondérée × 1,3 — beaucoup moins de cases explorées, chemin à peine plus long ; le lissage
  // en ligne droite qui suit efface presque toute la différence)
  const h = (i, j) => { const dx = Math.abs(i - e[0]), dz = Math.abs(j - e[1]); return HW * (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)); };
  const open = new Heap();
  cost[start] = 0; prev[start] = -1; seen[start] = G0;
  open.push(h(s[0], s[1]), start);
  // (étape 144 : recherche bornée — au-delà de MAX_EXPAND cases, on s'arrête et l'armée va au point atteint le plus proche de
  // sa destination : une arrivée enfermée par des bâtiments ne fait plus explorer toute l'île)
  let expanded = 0, best = start, bestH = h(s[0], s[1]), end = goal;
  while (open.size) {
    const cur = open.pop();
    if (cur === goal) break;
    if (closed[cur] === G0) continue;
    closed[cur] = G0;
    { const hi = cur % g.nx, hh = h(hi, (cur - hi) / g.nx); if (hh < bestH) { bestH = hh; best = cur; } }
    if (++expanded > MAX_EXPAND) { end = best; break; }
    const ci = cur % g.nx, cj = (cur - ci) / g.nx;
    for (const [di, dj, w] of DIRS) {
      const i = ci + di, j = cj + dj;
      if (!walkable(g, i, j)) continue;
      if (di && dj && (!walkable(g, ci + di, cj) || !walkable(g, ci, cj + dj))) continue; // pas de coupe en diagonale le long de l'eau
      const n = j * g.nx + i;
      const c = cost[cur] + w;
      if (c < costOf(n)) { cost[n] = c; prev[n] = cur; seen[n] = G0; open.push(c + h(i, j), n); }
    }
  }
  if (end === goal && prevOf(goal) === -1 && goal !== start) end = best; // inaccessible (obstacles) : au plus près
  if (end === start) return null;

  const cells = [];
  for (let c = end; c !== -1; c = prevOf(c)) cells.push(centre(g, c % g.nx, Math.floor(c / g.nx)));
  cells.reverse();
  cells[0] = from;
  if (end === goal) cells[cells.length - 1] = to;
  // Lissage : depuis chaque point gardé, on file en ligne droite vers le point le plus lointain encore visible
  const out = [];
  let a = 0;
  while (a < cells.length - 1) {
    let b = cells.length - 1;
    while (b > a + 1 && !clearLine(g, cells[a], cells[b], walkable)) b--;
    out.push(cells[b]);
    a = b;
  }
  return out.map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
}
