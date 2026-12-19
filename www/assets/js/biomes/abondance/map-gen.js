// Le Grand Pillage (étape 652) : une carte du Biome Abondance GÉNÉRÉE au hasard, à partir d'une graine — le serveur et le
// navigateur en tirent exactement la même carte (même code, même graine). Même format que map-data.js (la carte fixe de la
// Guerre des Dieux-Rois) : les terres (contours et trous), les rivières (de la source à l'embouchure), les plateaux, le contour
// de l'eau et les cascades ; le rendu (island.js, ocean.js, falls.js…) les dessine avec les mêmes couches et les mêmes shaders.
//
// Construction (en mètres, centre de la carte en (0, 0)) :
//  - une île d'un seul tenant (~300 m de large : un quart de la carte de la Guerre), au contour irrégulier ;
//  - 2 ou 3 lacs à l'intérieur, et 2 ou 3 rivières qui partent d'un lac (ou d'une source) et se jettent dans le vide au bord ;
//  - quelques plateaux (les hauteurs, inaccessibles) ;
//  - chaque étendue d'eau ne touche le bord qu'une fois, et reste loin des autres : la terre reste d'un seul tenant. Une grille
//    de marche (les cases où une armée passe) le VÉRIFIE (remplissage) ; sinon, on recommence avec la graine suivante.
// Le contour des terres est tiré de la grille par « marching squares » (un trait lissé, interpolé entre les nœuds).

import { mulberry32, smooth } from './terrain.js';

export const GEN_CELL = 2;        // m : pas de la grille (nœuds)
export const GEN_HALF = 176;      // m : la grille couvre [-GEN_HALF, GEN_HALF]² (l'île et ses cascades y tiennent)
const N = Math.round((2 * GEN_HALF) / GEN_CELL) + 1; // nœuds par côté
const ISLAND_R = 142;             // m : rayon moyen de l'île
const RIVER_HALF = 4;             // m : demi-largeur d'une rivière (comme la Guerre)
const PLATEAU_HEIGHT = 5;
const CLEAR = 2.5;                // m : marge d'une armée (une case de marche est à au moins CLEAR m de l'eau, du vide, d'un plateau)
const GAP = 26;                   // m : passage minimal entre deux étendues d'eau, ou entre l'eau et un plateau
const WATER_INSET = 2;            // m : l'eau s'arrête à 2 m du bord de l'île (sous la terre), la cascade part de là
export const SPAWN_COUNT = 6;

const TAU = Math.PI * 2;
const angleDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/** Distance (m) de (x, z) à une ligne brisée. */
function polyDist(line, x, z) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) best = d;
  }
  return best;
}

/** Une forme ronde irrégulière : rayon(θ) = r × (1 + Σ a sin(kθ + φ)). */
function wobble(rng, r, amps) {
  const terms = amps.map(([k, a]) => [k, a * (0.6 + rng() * 0.8), rng() * TAU]);
  return (th) => r * (1 + terms.reduce((s, [k, a, p]) => s + a * Math.sin(k * th + p), 0));
}

/** Une carte (ou null si la graine donne une carte impossible). */
/**
 * Les réglages d'une carte (étape 654) : `radius` (m, le rayon moyen de l'île), `water` (lacs et rivières), `plateaus` (les
 * hauteurs) ; étape 667 : `circle` (l'île en cercle parfait, de rayon `radius`) ; étape 792 : `organic` (avec `circle` : un peu plus
 * grande — de `organic` × 35 % —, ondulée, avec 3 ou 4 avancées de terre jusqu'à `organic` × 120 % de plus). Par défaut : la carte de l'étape 652 (~300 m, lacs, rivières, plateaux).
 */
export const DEFAULT_MAP_OPTIONS = Object.freeze({ radius: ISLAND_R, water: true, plateaus: true, circle: false });

function attempt(seed, o) {
  const R = o.radius;
  const rng = mulberry32(seed);
  // ----- L'île -----
  let islandR = wobble(rng, R, [[2, 0.07], [3, 0.06], [4, 0.04], [6, 0.025], [9, 0.015]]);
  let squash = 0.92 + rng() * 0.12; // (un peu ovale)
  if (o.circle) { islandR = () => R; squash = 1; } // (étape 667 : un cercle parfait — les tirages au hasard restent les mêmes)
  if (o.circle && o.organic > 0) { // (étape 792 : un cercle ORGANIQUE — un peu plus grand, de petites ondulations et quelques avancées de terre ; son propre tirage : les autres ne bougent pas)
    const r2 = mulberry32((seed ^ 0x51ed27) >>> 0), wob = wobble(r2, 1, [[3, 0.018], [5, 0.012], [8, 0.008]]);
    const bumps = Array.from({ length: 3 + (r2() < 0.5 ? 1 : 0) }, () => ({ a: r2() * TAU, h: o.organic * (0.6 + r2() * 0.6), w: 0.22 + r2() * 0.22 }));
    islandR = (th) => R * (wob(th) + o.organic * 0.35 + bumps.reduce((acc, b) => { const d = angleDiff(th, b.a); return acc + b.h * Math.exp(-(d * d) / (2 * b.w * b.w)); }, 0));
  }
  const blob = (x, z) => islandR(Math.atan2(z / squash, x)) - Math.hypot(x, z / squash); // > 0 : dans l'île

  // ----- Les lacs -----
  const lakes = [];
  const lakeCount = o.water ? 2 + (rng() < 0.5 ? 1 : 0) : 0;
  for (let t = 0; t < 200 && lakes.length < lakeCount; t++) {
    const a = rng() * TAU, d = rng() * R * 0.6, r = 13 + rng() * 11;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (blob(x, z) < r * 1.3 + 40) continue;
    if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.3 + GAP + 14)) continue;
    lakes.push({ x, z, r, shape: wobble(rng, r, [[2, 0.12], [3, 0.1], [5, 0.05]]) });
  }
  if (o.water && lakes.length < 2) return null;
  const lakeField = (l, x, z) => Math.hypot(x - l.x, z - l.z) - l.shape(Math.atan2(z - l.z, x - l.x)); // > 0 : hors du lac

  // ----- Les rivières : d'un lac (ou d'une source) jusqu'au vide -----
  const rivers = []; // { line, lake (indice ou -1) }
  const sources = [];
  if (o.water) {
    for (let i = 0; i < lakes.length; i++) if (i === 0 || rng() < 0.6) sources.push(i);
    while (sources.length < 2) sources.push(-1);
    if (sources.length < 3 && rng() < 0.4) sources.push(-1);
  }
  for (const src of sources) {
    let ok = false;
    for (let t = 0; t < 40 && !ok; t++) {
      let sx, sz, dir;
      if (src >= 0) {
        const l = lakes[src];
        dir = (Math.hypot(l.x, l.z) > 20 ? Math.atan2(l.z, l.x) : rng() * TAU) + (rng() - 0.5) * 1.6;
        const rr = l.shape(dir) - 3;
        sx = l.x + Math.cos(dir) * rr; sz = l.z + Math.sin(dir) * rr;
      } else {
        const a = rng() * TAU, d = R * (0.25 + rng() * 0.3);
        sx = Math.cos(a) * d; sz = Math.sin(a) * d;
        dir = a + (rng() - 0.5) * 1.2;
        if (lakes.some((l) => lakeField(l, sx, sz) < GAP + RIVER_HALF + 6)) continue;
      }
      const line = [[sx, sz]];
      const amp = 0.35 + rng() * 0.3, wave = 22 + rng() * 18, phase = rng() * TAU;
      let x = sx, z = sz, h = dir, s = 0, out = false;
      for (let k = 0; k < 140; k++) {
        const radial = Math.atan2(z, x);
        const pull = Math.hypot(x, z) > 25 ? angleDiff(radial, h) * 0.12 : 0; // (vers le bord le plus proche, en douceur)
        h += pull + Math.cos(s / wave + phase) * amp * (5 / wave);
        x += Math.cos(h) * 5; z += Math.sin(h) * 5; s += 5;
        line.push([x, z]);
        if (blob(x, z) < -10) { out = true; break; }
      }
      if (!out) continue;
      // Les règles : loin des autres lacs et rivières ; près du bord, la rivière sort (elle ne longe pas la côte)
      let bad = false, nearEdge = false;
      for (const [px, pz] of line) {
        const b = blob(px, pz);
        if (b < 28) nearEdge = true; else if (nearEdge) { bad = true; break; }
        if (lakes.some((l, i) => i !== src && lakeField(l, px, pz) < GAP + RIVER_HALF)) { bad = true; break; }
        if (rivers.some((r) => polyDist(r.line, px, pz) < GAP + 2 * RIVER_HALF)) { bad = true; break; }
      }
      // (une rivière d'un lac ne revient pas dans son lac)
      if (!bad && src >= 0) for (let k = 4; k < line.length; k++) if (lakeField(lakes[src], line[k][0], line[k][1]) < RIVER_HALF + 8) { bad = true; break; }
      if (bad) continue;
      rivers.push({ line, lake: src });
      ok = true;
    }
  }
  if (o.water && rivers.length < 2) return null;
  // Lacs sans rivière : loin du bord (déjà) ; lacs avec rivière : déjà reliés au bord par elle seule.

  const waterField = (x, z) => {
    let f = Infinity;
    for (const l of lakes) f = Math.min(f, lakeField(l, x, z));
    for (const r of rivers) f = Math.min(f, polyDist(r.line, x, z) - RIVER_HALF);
    return f;
  };
  const landField = (x, z) => Math.min(blob(x, z), waterField(x, z));

  // ----- Les plateaux (les hauteurs) -----
  const plateaus = [];
  const plateauCount = o.plateaus ? 2 + Math.floor(rng() * 3) : 0;
  for (let t = 0; t < 300 && plateaus.length < plateauCount; t++) {
    const a = rng() * TAU, d = rng() * R * 0.75, r = 9 + rng() * 8;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (blob(x, z) < r * 1.3 + GAP + 6) continue;
    if (waterField(x, z) < r * 1.3 + GAP) continue;
    if (plateaus.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r + r) * 1.3 + GAP)) continue;
    const shape = wobble(rng, r, [[2, 0.14], [3, 0.1], [5, 0.06]]);
    const n = 11 + Math.floor(rng() * 4), poly = [];
    for (let i = 0; i < n; i++) {
      const th = (i / n) * TAU + (rng() - 0.5) * 0.25, rr = shape(th) * (0.93 + rng() * 0.14);
      poly.push([Math.round((x + Math.cos(th) * rr) * 100) / 100, Math.round((z + Math.sin(th) * rr) * 100) / 100]);
    }
    plateaus.push({ x, z, r, poly });
  }

  // ----- La grille : terre, marche -----
  const field = new Float32Array(N * N);
  const nodeX = (i) => -GEN_HALF + i * GEN_CELL;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) field[j * N + i] = landField(nodeX(i), nodeX(j));
  const walk = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    if (field[k] <= CLEAR) continue;
    const x = nodeX(i), z = nodeX(j);
    if (plateaus.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * 1.5 + CLEAR && polyEdgeDist(p.poly, x, z) < CLEAR + 0.5)) continue;
    walk[k] = 1;
  }
  // Connexité : toutes les cases de marche d'un seul tenant (quelques miettes, au fond d'une pointe étroite, sont retirées)
  const comp = new Int32Array(N * N).fill(-1);
  const sizes = [];
  for (let k0 = 0; k0 < N * N; k0++) {
    if (!walk[k0] || comp[k0] >= 0) continue;
    const id = sizes.length, stack = [k0];
    comp[k0] = id;
    let n = 0;
    while (stack.length) {
      const k = stack.pop(); n++;
      const i = k % N, j = (k - i) / N;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const q = b * N + a;
        if (walk[q] && comp[q] < 0) { comp[q] = id; stack.push(q); }
      }
    }
    sizes.push(n);
  }
  if (!sizes.length) return null;
  const main = sizes.indexOf(Math.max(...sizes));
  const total = sizes.reduce((s, v) => s + v, 0);
  if (sizes.some((s, id) => id !== main && s > 12) || total - sizes[main] > total * 0.01) return null;
  for (let k = 0; k < N * N; k++) if (walk[k] && comp[k] !== main) walk[k] = 0;

  // ----- Les contours -----
  const rings = contours(field, 0).map((r) => simplify(r, 0.18)).filter((r) => r.length >= 8 && Math.abs(area(r)) > 30);
  const outers = rings.filter((r) => !rings.some((o) => o !== r && Math.abs(area(o)) > Math.abs(area(r)) && inRing(r[0][0], r[0][1], o)));
  if (outers.length !== 1) return null; // (une seule terre)
  const outer = orient(outers[0], 1);
  const holes = rings.filter((r) => r !== outers[0]).map((r) => orient(r, -1));
  const blobField = new Float32Array(N * N), isle = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const b = blob(nodeX(i), nodeX(j)); blobField[j * N + i] = b - WATER_INSET; isle[j * N + i] = b > 0 ? 1 : 0; }
  const waterOuter = contours(blobField, 0).map((r) => simplify(r, 0.18)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  if (!waterOuter) return null;

  // ----- Les cascades : là où chaque rivière passe le bord de l'île -----
  const falls = [];
  for (const { line } of rivers) {
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, az] = line[k], [bx, bz] = line[k + 1];
      const fa = blob(ax, az), fb = blob(bx, bz);
      if (fa >= 0 && fb < 0) {
        const t = fa / (fa - fb);
        falls.push([r2(ax + (bx - ax) * t), r2(az + (bz - az) * t), Math.round(Math.atan2(bz - az, bx - ax) * 1e4) / 1e4]);
        break;
      }
    }
  }

  // ----- Les points de départ : 6 cases bien dégagées, le plus loin possible les unes des autres -----
  const clear = clearance(walk);
  const cands = [];
  for (let k = 0; k < N * N; k++) if (clear[k] >= 6) cands.push(k);
  if (cands.length < SPAWN_COUNT) return null;
  const spawns = [];
  let pick = cands[Math.floor(rng() * cands.length)];
  const dist2 = new Float64Array(cands.length).fill(Infinity);
  for (let s = 0; s < SPAWN_COUNT; s++) {
    spawns.push([nodeX(pick % N), nodeX(Math.floor(pick / N))]);
    let best = -1, bestD = -1;
    cands.forEach((c, ci) => {
      const dx = nodeX(c % N) - nodeX(pick % N), dz = nodeX(Math.floor(c / N)) - nodeX(Math.floor(pick / N));
      dist2[ci] = Math.min(dist2[ci], dx * dx + dz * dz);
      if (dist2[ci] > bestD) { bestD = dist2[ci]; best = c; }
    });
    pick = best;
  }
  if (Math.sqrt(Math.min(...spawns.flatMap((a, i) => spawns.slice(i + 1).map((b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)))) < 50 * (R / ISLAND_R)) return null;

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of outer) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  return {
    seed,
    MAP_WIDTH: r2(maxX - minX), MAP_DEPTH: r2(maxZ - minZ),
    LAND: [{ outer, holes }],
    RIVERS: rivers.map((r) => r.line.map(([x, z]) => [r2(x), r2(z)])),
    RIVER_HALF,
    LAKES: lakes.map((l) => [r2(l.x), r2(l.z), r2(l.r)]),
    PLATEAUS: plateaus.map((p) => p.poly),
    PLATEAU_HEIGHT,
    WATER_OUTER: waterOuter,
    WATER_HOLES: [],
    FALLS: falls,
    ROCKS: [], BRIDGES: [], RUINS: [], FLOWERS: [], STATUE: null,
    SPAWNS: spawns,
    walk, // grille de marche (N × N, 1 : une armée passe)
    isle, // (étape 653) grille de l'île (N × N, 1 : au-dessus de l'île — terre ou eau —, 0 : le vide)
  };
}

const r2 = (v) => Math.round(v * 100) / 100;

function polyEdgeDist(poly, x, z) {
  return inRing(x, z, poly) ? -1 : polyDist([...poly, poly[0]], x, z);
}

function inRing(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function area(ring) {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return s / 2;
}
const orient = (ring, sign) => (Math.sign(area(ring)) === sign ? ring : ring.slice().reverse());

/** Retire les points presque alignés (écart < tol m) : des contours plus légers, la même forme. */
function simplify(ring, tol) {
  if (ring.length < 8) return ring;
  const out = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const a = out[out.length - 1], p = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const dev = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / L;
    if (dev > tol || Math.hypot(p[0] - a[0], p[1] - a[1]) > 5) out.push(p);
  }
  return out;
}

/** Marching squares : les contours fermés de { field > level } — [[x, z]…] (interpolés sur les arêtes de la grille). */
function contours(field, level) {
  const nodeX = (i) => -GEN_HALF + i * GEN_CELL;
  const v = (i, j) => field[j * N + i] - level;
  // Un point par arête coupée (clé : arête), et ses deux voisins (un contour passe par deux arêtes de chaque case)
  const pts = new Map(), links = new Map();
  const edgePoint = (key, i0, j0, i1, j1) => {
    if (!pts.has(key)) {
      const a = v(i0, j0), b = v(i1, j1), t = a / (a - b);
      pts.set(key, [r2(nodeX(i0) + (nodeX(i1) - nodeX(i0)) * t), r2(nodeX(j0) + (nodeX(j1) - nodeX(j0)) * t)]);
    }
    return key;
  };
  const link = (a, b) => {
    if (!links.has(a)) links.set(a, []);
    if (!links.has(b)) links.set(b, []);
    links.get(a).push(b); links.get(b).push(a);
  };
  for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) {
    const a = v(i, j) > 0, b = v(i + 1, j) > 0, c = v(i + 1, j + 1) > 0, d = v(i, j + 1) > 0;
    const code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const T = () => edgePoint(`h${i},${j}`, i, j, i + 1, j);         // haut (a-b)
    const R = () => edgePoint(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1); // droite (b-c)
    const B = () => edgePoint(`h${i},${j + 1}`, i, j + 1, i + 1, j + 1); // bas (d-c)
    const L = () => edgePoint(`v${i},${j}`, i, j, i, j + 1);         // gauche (a-d)
    const center = (v(i, j) + v(i + 1, j) + v(i + 1, j + 1) + v(i, j + 1)) > 0;
    switch (code) {
      case 1: case 14: link(T(), L()); break;
      case 2: case 13: link(T(), R()); break;
      case 4: case 11: link(R(), B()); break;
      case 8: case 7: link(B(), L()); break;
      case 3: case 12: link(L(), R()); break;
      case 6: case 9: link(T(), B()); break;
      case 5: if (center) { link(T(), R()); link(B(), L()); } else { link(T(), L()); link(R(), B()); } break;
      case 10: if (center) { link(T(), L()); link(R(), B()); } else { link(T(), R()); link(B(), L()); } break;
    }
  }
  // Les chaînes : chaque point a deux voisins
  const done = new Set(), rings = [];
  for (const start of links.keys()) {
    if (done.has(start)) continue;
    const ring = [];
    let prev = null, cur = start;
    while (cur && !done.has(cur)) {
      done.add(cur);
      ring.push(pts.get(cur));
      const next = links.get(cur).find((k) => k !== prev && !done.has(k));
      prev = cur; cur = next;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Distance (en cases) de chaque case de marche à la plus proche case hors marche (chanfrein 3-4, ramené en cases). */
function clearance(walk) {
  const d = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) d[k] = walk[k] ? 1e9 : 0;
  const relax = (k, q, w) => { if (d[q] + w < d[k]) d[k] = d[q] + w; };
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; relax(k, k - 1, 1); relax(k, k - N, 1); relax(k, k - N - 1, 1.414); relax(k, k - N + 1, 1.414); }
  for (let j = N - 2; j >= 1; j--) for (let i = N - 2; i >= 1; i--) { const k = j * N + i; relax(k, k + 1, 1); relax(k, k + N, 1); relax(k, k + N + 1, 1.414); relax(k, k + N - 1, 1.414); }
  return d;
}

const CACHE = new Map();
/** La carte de la graine `seed` (la même partout), selon `options` (DEFAULT_MAP_OPTIONS) ; une graine impossible passe à la suivante. Gardée en mémoire (8 au plus). */
export function generateMap(seed, options = DEFAULT_MAP_OPTIONS) {
  const o = { ...DEFAULT_MAP_OPTIONS, ...options };
  const key = `${seed >>> 0}|${o.radius}|${o.water ? 1 : 0}|${o.plateaus ? 1 : 0}|${o.circle ? 1 : 0}|${o.organic ?? 0}`;
  seed = seed >>> 0;
  if (CACHE.has(key)) return CACHE.get(key);
  let map = null;
  for (let k = 0; k < 400 && !map; k++) map = attempt((seed + k * 7919) >>> 0, o);
  if (!map) throw new Error('map-gen : aucune carte possible');
  if (CACHE.size >= 8) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, map);
  return map;
}

// ---------- Marche : la case d'un point, un chemin ----------

const cellOf = (x, z) => [Math.round((x + GEN_HALF) / GEN_CELL), Math.round((z + GEN_HALF) / GEN_CELL)];
const inGrid = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
/** Une armée peut-elle se tenir en (x, z) ? */
export function walkableAt(map, x, z) {
  const [i, j] = cellOf(x, z);
  return inGrid(i, j) && map.walk[j * N + i] === 1;
}

/** Étape 653 : (x, z) est-il au-dessus de l'île (terre ou eau), pas dans le vide ? */
export function onIsland(map, x, z) {
  const [i, j] = cellOf(x, z);
  return inGrid(i, j) && map.isle[j * N + i] === 1;
}

/** La case de marche la plus proche de (x, z) (cherchée en anneaux, jusqu'à `maxR` cases), ou null. */
function nearestWalk(map, x, z, maxR = 40) {
  const [ci, cj] = cellOf(x, z);
  for (let r = 0; r <= maxR; r++) {
    let best = null, bestD = Infinity;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !inGrid(i, j) || !map.walk[j * N + i]) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bestD) { bestD = d; best = [i, j]; }
    }
    if (best) return best;
  }
  return null;
}

/** La ligne droite de (ax, az) à (bx, bz) reste-t-elle sur des cases de marche ? */
function lineClear(map, ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / (GEN_CELL * 0.35)));
  for (let s = 0; s <= n; s++) if (!walkableAt(map, ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n)) return false;
  return true;
}

/**
 * Le chemin d'une armée de (fx, fz) à (tx, tz) : [[x, z]…] (sans le point de départ), en contournant l'eau, le vide et les
 * hauteurs (A* sur la grille, 8 directions, puis les détours inutiles retirés). Une destination hors de la terre ferme
 * devient la case de marche la plus proche. null : aucun chemin.
 */
export function findPath(map, fx, fz, tx, tz) {
  const start = walkableAt(map, fx, fz) ? cellOf(fx, fz) : nearestWalk(map, fx, fz, 6);
  const goal = nearestWalk(map, tx, tz);
  if (!start || !goal) return null;
  const nodeX = (i) => -GEN_HALF + i * GEN_CELL;
  const exact = walkableAt(map, tx, tz);
  const end = exact ? [tx, tz] : [nodeX(goal[0]), nodeX(goal[1])];
  if (lineClear(map, fx, fz, end[0], end[1])) return [[r2(end[0]), r2(end[1])]];
  const s = start[1] * N + start[0], g = goal[1] * N + goal[0];
  const gScore = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  const heap = []; // [f, k]
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const gi = goal[0], gj = goal[1];
  const h = (i, j) => { const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
  gScore[s] = 0;
  push(h(start[0], start[1]), s);
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  let found = false;
  while (heap.length) {
    const [, k] = pop();
    if (closed[k]) continue;
    if (k === g) { found = true; break; }
    closed[k] = 1;
    const i = k % N, j = (k - i) / N;
    for (const [di, dj, w] of DIRS) {
      const a = i + di, b = j + dj;
      if (!inGrid(a, b)) continue;
      const q = b * N + a;
      if (!map.walk[q] || closed[q]) continue;
      if (di && dj && (!map.walk[j * N + a] || !map.walk[b * N + i])) continue; // (pas de coin coupé)
      const ng = gScore[k] + w;
      if (ng < gScore[q]) { gScore[q] = ng; from[q] = k; push(ng + h(a, b), q); }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let k = g; k !== -1; k = from[k]) cells.push([nodeX(k % N), nodeX(Math.floor(k / N))]);
  cells.reverse();
  cells[cells.length - 1] = end;
  // Les détours inutiles : de chaque point, on file au point le plus lointain encore visible en ligne droite
  const out = [];
  let cx = fx, cz = fz, idx = 0;
  while (idx < cells.length - 1) {
    let far = idx;
    for (let k = cells.length - 1; k > idx; k--) if (lineClear(map, cx, cz, cells[k][0], cells[k][1])) { far = k; break; }
    if (far === idx) far = idx + 1;
    out.push([r2(cells[far][0]), r2(cells[far][1])]);
    [cx, cz] = cells[far];
    idx = far;
  }
  if (!out.length) out.push([r2(end[0]), r2(end[1])]);
  return out;
}

/**
 * La vue « terrain » d'une carte générée, avec les mêmes noms que terrain.js (la carte de la Guerre) : les modules de rendu
 * (island.js, ocean.js, falls.js, shadow.js, water-info.js, ground-patches.js) acceptent l'une ou l'autre.
 */
export function terrainOf(map) {
  const landmasses = map.LAND.map((m) => ({ outer: smooth(m.outer, 1), holes: m.holes.map((h) => smooth(h, 1)) }));
  const allRings = landmasses.flatMap((m) => [m.outer, ...m.holes]);
  const isLand = (x, z) => landmasses.some((m) => inRing(x, z, m.outer) && !m.holes.some((h) => inRing(x, z, h)));
  const landBounds = () => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const m of landmasses) for (const [x, z] of m.outer) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    return { minX, maxX, minZ, maxZ };
  };
  return {
    ...map, landmasses, allRings, isLand, landBounds, mulberry32, smooth,
  };
}
