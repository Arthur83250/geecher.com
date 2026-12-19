// Étape 699 : le DÉCOR de l'île de Tourelle shoot — tiré de la graine de la carte (le même pour tous les joueurs), hors des zones
// de départ :
//  - des taches de SOL ROCHEUX (celui qui entoure les gros rochers de la Guerre des Dieux-Rois) : rockPatches, à mettre dans
//    terrain.ROCKS avant createIsland (le masque du sol les dessine) ;
//  - des bouquets de CHAMPIGNONS en miniature (l'asset de la Guerre, bien plus petits que les armées) et des TAS DE CAILLOUX (deux
//    ou trois petits blocs) : createScenery.
import * as THREE from 'three';
import { mulberry32 } from '../../biomes/abondance/terrain.js';
import { block, rockAO } from '../../biomes/abondance/rocks.js';
import { mergeColored } from '../../biomes/abondance/rivers.js';
import { MUSHROOMS } from '../../biomes/abondance/mushroom-model.js';

const ROCK_PATCHES = [1.6, 2.6, 3.8]; // m : le rayon de chaque tache de sol rocheux (3 tailles ; étape 700 : plus petites — 4, 7, 11 avant)
const MUSHROOM_COUNT = 20;        // (étape 700 : 10 avant ; étape 706 : 30 → 20)
const MUSHROOM_SCALE = 0.72;      // (l'asset fait ~2,85 m : ici ~1,6 à 2,5 m ; étape 702 : × 2)
const PEBBLE_PILES = 20;          // (étape 700 : 10 avant)
const EDGE = 6;                   // m : la marge au bord de l'île
const START_MARGIN = 4;           // m : la marge autour des zones de départ

/** Des points au hasard sur l'île (rayon `radius`), hors des zones `avoid` ([x, z, r]…) et écartés de `gap` m les uns des autres. */
function scatter(rng, n, radius, avoid, gap, taken) {
  const out = [];
  for (let tries = 0; out.length < n && tries < n * 400; tries++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * (radius - EDGE);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    if ([...taken, ...out].some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < gap + (tr ?? 0))) continue;
    out.push([x, z]);
  }
  return out;
}

/** Les zones à éviter : les zones de départ ([x, z] — START_ZONE_R `startR`). */
const avoidOf = (starts, startR) => starts.map(([x, z]) => [x, z, startR + START_MARGIN]);

/** Les taches de sol rocheux : [{ x, z, r, seed }] (le format de terrain.ROCKS). */
export function rockPatches(seed, radius, starts = [], startR = 6) {
  const rng = mulberry32((seed ?? 1) * 92821 + 17);
  const avoid = avoidOf(starts, startR + 6);
  const out = [];
  for (const r of ROCK_PATCHES) {
    const [p] = scatter(rng, 1, radius - r - 4, avoid, r + 18, out.map((q) => [q.x, q.z, q.r]));
    if (p) out.push({ x: p[0], z: p[1], r, seed: 11 + out.length * 7 });
  }
  return out;
}

const C = (hex) => new THREE.Color(hex);
const CREAM = C('#f1e6c8');
const MUSH_KINDS = [ // (les couleurs des bouquets de la Guerre)
  { stem: C('#5aa640'), cap: C('#d8322b'), alt: C('#f0a030'), dot: C('#f6f1e4') },
  { stem: C('#62ad3c'), cap: C('#e9792a'), alt: C('#f2c23a'), dot: C('#fff3cf') },
  { stem: C('#4f9e44'), cap: C('#8a4fd0'), alt: C('#d0509a'), dot: C('#efe4ff') },
  { stem: C('#56a84a'), cap: C('#2f8fd6'), alt: C('#36b6a8'), dot: C('#ffffff') },
];
/** Un bouquet de champignons en miniature, posé en (x, groundY, z). */
function mushroomGeometry(rng, x, z, groundY, k) {
  const kind = MUSH_KINDS[Math.floor(rng() * MUSH_KINDS.length)];
  const alt = new Set(); while (alt.size < 2) alt.add(Math.floor(rng() * 5));
  const shade = Array.from({ length: 5 }, () => 0.92 + rng() * 0.16);
  const { pos, part, mush, ao } = MUSHROOMS, n = pos.length / 3, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let v = 0; v < n; v++) {
    const t = Math.floor(v / 3), m = mush[t], cap = alt.has(m) ? kind.alt : kind.cap, p = part[t];
    if (p === 0) c.copy(kind.stem); else if (p === 1) c.copy(cap); else if (p === 2) c.copy(cap).lerp(CREAM, 0.55); else c.copy(kind.dot);
    const s = (0.4 + 0.6 * ao[v] / 255) * (p === 3 ? 1 : shade[m]);
    col[v * 3] = c.r * s; col[v * 3 + 1] = c.g * s; col[v * 3 + 2] = c.b * s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g.scale(k, k, k).rotateY(rng() * Math.PI * 2).translate(x, groundY, z);
}

const GREYS = [0xa19f99, 0x8f8d88, 0xb3b0a9, 0x86847f]; // (les gris des rochers de la Guerre)
/** Un tas de deux ou trois petits cailloux autour de (x, z). */
function pebbleGeometries(rng, x, z) {
  rng.salt = Math.floor(rng() * 1000);
  const n = 2 + Math.floor(rng() * 2), parts = [];
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = i === 0 ? 0 : 0.55 + rng() * 0.5, r = (i === 0 ? 0.52 : 0.3) + rng() * 0.22;
    parts.push(block(rng, x + Math.cos(a) * d, z + Math.sin(a) * d, r, r * (0.7 + rng() * 0.4), GREYS[Math.floor(rng() * GREYS.length)]));
  }
  return rockAO(parts);
}

/**
 * Le décor (champignons, cailloux) de l'île : un groupe à ajouter à la scène. `patches` : les taches de sol rocheux (les cailloux
 * s'y trouvent volontiers).
 */
// Étape 794 : `blockers` — les bâtiments neutres ({ x, z, r }) : pas de champignon ni de tas de cailloux dessous (ils seraient
// recouverts) ; le reste du décor ne bouge pas (même tirage).
const BLOCK_MARGIN = 1.2; // m au-delà du rayon du bâtiment (la largeur d'un chapeau de champignon)
export function createScenery({ seed, radius, starts = [], startR = 6, groundY = 0, patches = [], blockers = [] }) {
  const covered = (x, z) => blockers.some((o) => Math.hypot(x - o.x, z - o.z) < (o.r ?? 3) + BLOCK_MARGIN);
  const group = new THREE.Group();
  group.name = 'scenery';
  const rng = mulberry32((seed ?? 1) * 48271 + 5);
  const avoid = avoidOf(starts, startR);
  const mushrooms = scatter(rng, MUSHROOM_COUNT, radius, avoid, 6, []);
  // (un tas de cailloux sur deux près d'une tache de sol rocheux ; les autres au hasard)
  const piles = [];
  for (let i = 0; i < PEBBLE_PILES; i++) {
    const near = patches.length && i % 2 === 0 ? patches[i / 2 % patches.length] : null;
    if (near) {
      const a = rng() * Math.PI * 2, d = near.r * (0.3 + rng() * 0.7), x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
      if (!avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar) && Math.hypot(x, z) < radius - EDGE) { piles.push([x, z]); continue; }
    }
    piles.push(...scatter(rng, 1, radius, avoid, 6, [...piles, ...mushrooms]));
  }
  const parts = [];
  for (const [x, z] of mushrooms) {
    const k = MUSHROOM_SCALE * (0.8 + rng() * 0.4);
    const g = mushroomGeometry(rng, x, z, groundY, k); // (étape 700 : sans ombre au sol)
    if (covered(x, z)) g.dispose(); else parts.push(g); // (étape 794 : sous un bâtiment — tiré quand même, pour garder le même décor ailleurs)
  }
  for (const [x, z] of piles) {
    const hidden = covered(x, z); // (étape 794)
    for (const g of pebbleGeometries(rng, x, z)) { if (hidden) { g.dispose(); continue; } g.deleteAttribute('normal'); g.deleteAttribute('uv'); parts.push(g); } // (étape 700 : sans ombre au sol)
  }
  const geo = mergeColored(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const g of parts) g.dispose();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.userData.noPick = true;
  group.add(mesh);
  return {
    group,
    dispose() { geo.dispose(); mesh.material.dispose(); },
  };
}
