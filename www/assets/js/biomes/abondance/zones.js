// Zones de départ et emplacement des ressources : un disque qui doit tenir ENTIÈREMENT sur la terre ferme.
// Aucune dépendance à Three.js. ATTENTION : ce fichier existe en deux exemplaires strictement identiques
// (comme terrain.js et map-data.js) : server/src/biomes/abondance/ (l'original) et www/assets/js/biomes/abondance/ (la copie).
// Après une modification : `node tools/sync-engine.js` dans server/ (le test mirror.js vérifie qu'ils sont identiques).

import { allRings, isLand, landBounds, mulberry32, rockClearance } from './terrain.js';
import { BUILDING_YAW, DARK_EVENTS, ROCK_HP, BRIDGE_ROCK_HP, ROCK_WOOD, ROCK_WOOD_SKEW, PLACE_SECONDS, START_WORKERS, START_WOOD, EXPLOIT, WORKER_PRICE, ZONE_BASE_RADIUS, EXPLOIT_SHARE, CENTER_ZONE_RADII, ZONE_GROWTH, CENTER_HP, HP, REPAIR_SPEED, REPAIR_WOOD_PER_HP, ARMY_MAX, ARMY_COSTS, ARMY_MEN, ARMY_SPEED, ARMY_SPEED_BOOST, SOLDIER_PRICE, SOLDIER_HP, ARMY_RANGE, ATTACK_SHARE, ARMY_TYPES, ARCHER_RANGE, ARCHER_RANGE_UP, ARCHER_VOLLEY_S, TURRET_SHOT_S, TURRET_DAMAGE, TURRET_DAMAGE_PER_LEVEL, TURRET_LEVEL_COST, TURRET_RANGE_UP, SABOTAGE_MS, SABOTAGE_COOLDOWN_MS, SABOTAGE_EXTRA_RANGE, START_NODES, BOULDER_NODES, CENTER_FOOTPRINT, BARRACKS_FOOTPRINT, ARMY_MAX_MEN, ARMY_FORMATION, ARMY_BODY, ARMY_BODY_GAP, HEROES, CYCLE_PHASES, QUAKE_DPS, QUAKE_MS, QUAKE_COOLDOWN_MS, UPGRADES, TOWER_MAX, TOWER_HP, TOWER_RANGE, TOWER_LEVEL, TOWER_COST, MINE_MAX, MINE_RANGE, MINE_COST, MINE_DAMAGE, MINE_HP, NUKE_COST, NUKE_DELAY_MS, NUKE_RADIUS, NUKE_DAMAGE, ANTINUKE_COST, BARRACKS_COSTS, BARRACKS_WORKERS_LIST, BARRACKS_HP_LEVELS, BARRACKS_RANGE_LEVELS, RESOURCE_NAMES, FOG, BUILD_MS, BUILD_TIMES, VISION_EXPLOIT, VISION_ARMY, VISION_MINE_BURIED, VISION_TOWER_MIN, FOG_CELL, DARK_ARMY, DARK_PRODUCTION, SOLIDS, OBSTACLE_MARGIN, OBSTACLE_RADIUS, TEST_BUILD_MS, DOORS, CENTER_RESERVE, ANCIENT, BURY_MS, BURY_FAST_MS } from './reglages.js';
// Toutes les valeurs de jeu (coûts, armées, améliorations…) sont dans reglages.js : on les republie d'ici.
export * from './reglages.js';
/**
 * Étape 180 : deux joueurs sont-ils alliés (le même, ou la même équipe) ? `game.teams` = { idJoueur: équipe }.
 * Étape 285 : plus d'équipes (chacun son Dieu-roi) — mais une ALLIANCE en cours (game.alliances, par les messagers) en fait des alliés.
 */
export function allied(game, a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return !!game?.alliances?.[pairKey(a, b)]; // (étape 454 : plusieurs joueurs peuvent avoir le même Dieu-roi — ce n'est plus une équipe)
}
/** Étape 285 : la clé d'une paire de joueurs (dans l'ordre), pour game.alliances et game.allyCooldown. */
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** Étape 285 : le messager (un homme à cheval, construit au centre de commandement). */
/** Étape 340 : PV d'un rocher du décor (ROCKS, terrain.js) — ceux des ponts sont moins solides. */
export const rockMaxHp = (k) => (k?.bridge ? BRIDGE_ROCK_HP : ROCK_HP);
/** Étape 340 : or rapporté par un rocher détruit (u : un nombre au hasard entre 0 et 1) — souvent peu, rarement beaucoup. */
export const rockWood = (u = Math.random()) => ROCK_WOOD[0] + Math.floor((ROCK_WOOD[1] - ROCK_WOOD[0] + 1) * Math.min(0.9999, u) ** ROCK_WOOD_SKEW); // (étape 500 : du bois, plus de l'or)
export const isMessenger = (a) => (a?.kind ?? a) === 'messenger';
import { ANCHORS, LAYOUT, MANUAL_FROM } from './map-layout.js';

export const ZONE_RADIUS = 4;     // mètres : le disque bleu du plan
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
  return isLand(x, z) && nearestEdge(x, z).d >= r && rockClearance(x, z) >= r; // ni sur l'eau, ni sur un rocher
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

/**
 * Zone au hasard sur la terre, sans chevaucher `others` ([[x, z], ...]). `rng` : () => [0, 1[.
 * `accept(x, z)` : condition en plus (par exemple : une forêt exploitable dès le début) ; abandonnée si introuvable.
 */
export function randomZone(rng, others = [], r = ZONE_RADIUS, accept = null) {
  const b = landBounds();
  for (const strict of accept ? [true, false] : [false]) {
    for (let i = 0; i < 4000; i++) {
      const x = b.minX + rng() * (b.maxX - b.minX);
      const z = b.minZ + rng() * (b.maxZ - b.minZ);
      if (zoneFree(x, z, others, r) && (!strict || accept(x, z))) return [x, z];
    }
  }
  return fitZone(0, 0, r, others);
}

/**
 * Forêt de départ d'un joueur : un emplacement au hasard DANS sa zone d'influence de départ (centre `center`), sur la terre,
 * sans toucher aucune autre node (`taken` : [[x, z], ...], ressources et centres de commandement). On cherche d'abord une
 * forêt entièrement dans la zone, puis au moins à moitié (exploitable). Renvoie [x, z] ou null (aucune place).
 */
export function startForestSpot(center, taken, rng, r = ZONE_RADIUS) {
  const free = (x, z) => zoneFits(x, z, r + 0.02) && taken.every((o) => Math.hypot(o[0] - x, o[1] - z) >= 2 * r + RESOURCE_GAP);
  const tries = [
    (d) => d + r <= ZONE_BASE_RADIUS,                       // entièrement dans la zone
    (d) => inZone(d, ZONE_BASE_RADIUS - 0.05, r),           // au moins à moitié dedans (petite marge)
  ];
  for (const ok of tries) {
    for (let i = 0; i < 600; i++) {
      const a = rng() * Math.PI * 2;
      const d = 2 * r + RESOURCE_GAP + rng() * (ZONE_BASE_RADIUS + r - 2 * r - RESOURCE_GAP);
      const x = center[0] + Math.cos(a) * d, z = center[1] + Math.sin(a) * d;
      if (ok(d) && free(x, z)) return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
    }
  }
  return null;
}

// ---------- Points de départ et ressources (étape 79) ----------
// 6 points de départ en hexagone (map-layout.js, généré par tools/build-layout.mjs). Les ressources de chaque joueur sont
// fixes (étape 81), comme les ressources libres : toutes dans LAYOUT (générées d'après START_NODES et FREE_NODES).

export const START_ANCHORS = ANCHORS;
export const RESOURCE_COUNTS = [['forest', 60], ['coal', 40], ['oil', 25], ['uranium', 5], ['crystal', 0]];
const NODE_GAP = 2 * ZONE_RADIUS + 1; // écart minimal entre les centres de deux ressources (elles ne se touchent pas)

/** Couronne (m) où se placent les ressources du niveau `level` : entre la zone du niveau précédent et la sienne. */
export function startRing(level) {
  const R = CENTER_ZONE_RADII[level];
  const from = level <= 1 ? 2 * ZONE_RADIUS + 3 : CENTER_ZONE_RADII[level - 1] + 3; // (pas sur le centre de commandement)
  return { from, to: R - 3 }; // hors de la zone précédente, mais bien dans la sienne (exploitable à ce niveau)
}

/**
 * Les ressources des joueurs pour une partie : [[type, x, z], ...]. UN tirage au hasard (dans chaque couronne, sans se
 * superposer) est appliqué à tous les départs, tourné vers le centre de la carte : chacun a les mêmes ressources, aux mêmes
 * distances et dans la même disposition.
 */
/**
 * Le point (x, z) est-il caché par le centre de commandement en (c[0], c[1]) ? La caméra regarde vers -z (inclinée à 45°) :
 * le centre, haut de ~16 m au dernier niveau et large de ~11 m, cache le sol juste derrière lui (z plus petit), sur environ sa
 * hauteur. Les ressources des joueurs n'y sont jamais placées (étape 95) : plutôt sur les côtés.
 */
export const behindCenter = (x, z, c) => Math.abs(x - c[0]) < 10 && z - c[1] < 0 && z - c[1] > -24;

export function playerNodes(rng = Math.random, anchors = ANCHORS) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const pattern = []; // [type, distance, angle] par rapport à la direction du centre de la carte
    let ok = true;
    for (const level of Object.keys(START_NODES).map(Number).sort((a, b) => a - b)) {
      const { from, to } = startRing(level);
      for (const [type, n] of Object.entries(START_NODES[level])) {
        for (let k = 0; k < n && ok; k++) {
          let placed = false;
          for (let tries = 0; tries < 400 && !placed; tries++) {
            const d = from + rng() * (to - from), a = rng() * Math.PI * 2;
            const px = Math.cos(a) * d, pz = Math.sin(a) * d;
            if (pattern.some(([, dd, aa]) => Math.hypot(Math.cos(aa) * dd - px, Math.sin(aa) * dd - pz) < NODE_GAP)) continue;
            // sur la terre autour de CHAQUE départ (les zones des joueurs sont dégagées : ça passe toujours)
            // … et jamais juste derrière le centre de commandement (vu de la caméra : il la cacherait en grandissant)
            if (!anchors.every((c) => { const t = Math.atan2(-c[1], -c[0]) + a; const x = c[0] + Math.cos(t) * d, z = c[1] + Math.sin(t) * d; return zoneFits(x, z, ZONE_RADIUS + 0.02) && !behindCenter(x, z, c); })) continue;
            pattern.push([type, d, a]);
            placed = true;
          }
          if (!placed) ok = false;
        }
      }
    }
    if (!ok) continue;
    const out = [];
    for (const c of anchors) {
      const toCenter = Math.atan2(-c[1], -c[0]);
      for (const [type, d, a] of pattern) out.push([type, Math.round((c[0] + Math.cos(toCenter + a) * d) * 100) / 100, Math.round((c[1] + Math.sin(toCenter + a) * d) * 100) / 100]);
    }
    return out;
  }
  throw new Error('pas de place pour les ressources des joueurs');
}

/**
 * Les ressources de la carte (étape 81 : toutes fixes, dans map-layout.js) : celles des joueurs, puis les ressources libres.
 * Elles ne changent plus d'une partie à l'autre : les mares et les rochers sont placés en conséquence.
 */
export function mapResources() {
  return LAYOUT.map((r) => [...r]);
}

/**
 * Étape 196 : les ressources recouvertes d'un rocher (indices dans LAYOUT). Pour chaque point de départ et chaque entrée de
 * BOULDER_NODES, la première ressource de ce type dans la couronne de ce niveau : le motif étant le même pour tous les
 * départs, chacun a ses rochers aux mêmes endroits.
 */
export function boulderNodes(resources = LAYOUT, anchors = ANCHORS) {
  const nearest = (x, z) => anchors.reduce((b, c, k) => (Math.hypot(c[0] - x, c[1] - z) < Math.hypot(anchors[b][0] - x, anchors[b][1] - z) ? k : b), 0);
  const out = [];
  anchors.forEach((c, k) => {
    for (const [type, level] of Object.entries(BOULDER_NODES)) {
      const { from, to } = startRing(level);
      for (let i = 0; i < Math.min(MANUAL_FROM, resources.length); i++) {
        const r = resources[i];
        if (!r || r[0] !== type || nearest(r[1], r[2]) !== k) continue;
        const d = Math.hypot(r[1] - c[0], r[2] - c[1]);
        if (d < from - 0.5 || d > to + 0.5) continue;
        out.push(i);
        break;
      }
    }
  });
  return out;
}

/** Points de départ des joueurs : `n` des 6 points d'ancrage, tirés au hasard (`rng` : () => [0, 1[). */
export function startSpots(n, rng = Math.random) {
  // À 2 joueurs : face à face ; à 3 : un emplacement sur deux (tous à la même distance) ; sinon : au hasard parmi les 6.
  // Dans tous les cas, qui va où est tiré au hasard.
  const k = ANCHORS.length, s0 = Math.floor(rng() * k);
  let list = n === 2 && k === 6 ? [s0, (s0 + 3) % k] : n === 3 && k === 6 ? [s0, (s0 + 2) % k, (s0 + 4) % k] : ANCHORS.map((_, i) => i);
  list = list.map((i) => [...ANCHORS[i]]);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list.slice(0, n);
}

// Ancien tirage au hasard de toutes les ressources (gardé pour d'autres cartes)
const RESOURCE_GAP = 0.6; // petit espace entre deux ressources, pour distinguer chaque forme

/**
 * Tire l'emplacement de toutes les ressources. `rng` : () => [0, 1[.
 * Renvoie [[type, x, z], ...] (type : 'forest', 'coal', 'oil', 'uranium' ou 'crystal').
 */
export function generateResources(rng, r = ZONE_RADIUS) {
  const out = [];
  const free = (x, z) => zoneFits(x, z, r + 0.02) && out.every((o) => Math.hypot(o[1] - x, o[2] - z) >= 2 * r + RESOURCE_GAP); // marge : position arrondie au cm
  const place = (type, box) => {
    for (let i = 0; i < 6000; i++) {
      const x = box.minX + rng() * (box.maxX - box.minX);
      const z = box.minZ + rng() * (box.maxZ - box.minZ);
      if (!free(x, z)) continue;
      out.push([type, Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
      return true;
    }
    return false;
  };

  // Une seule île : tout est tiré au hasard sur la terre (les zones vides reçoivent ensuite des forêts)
  const all = landBounds();
  for (const [type, count] of RESOURCE_COUNTS) {
    for (let k = 0; k < count; k++) place(type, all);
  }
  fillForests(out, r);
  return out;
}

/** Une zone est « vide » quand aucune forêt n'est à moins de cette distance (centre à centre). */
export const FOREST_MAX_GAP = 30;

/**
 * Couche d'équilibrage : on place de nouvelles forêts dans les zones vides. À chaque tour, on cherche sur la terre ferme le point
 * le plus éloigné de toute forêt ; s'il est plus loin que FOREST_MAX_GAP, on y met une forêt (sans toucher ni chevaucher aucune
 * autre ressource, grâce à `free`), et on recommence. Déterministe : aucun tirage au hasard.
 */
export function fillForests(out, r = ZONE_RADIUS, step = 6) {
  const b = landBounds();
  const pts = [];
  for (let x = b.minX; x <= b.maxX; x += step) {
    for (let z = b.minZ; z <= b.maxZ; z += step) if (zoneFits(x, z, r + 0.02)) pts.push([x, z]);
  }
  const forests = () => out.filter((o) => o[0] === 'forest');
  const free = (x, z) => out.every((o) => Math.hypot(o[1] - x, o[2] - z) >= 2 * r + RESOURCE_GAP);
  const dist = (p) => forests().reduce((m, f) => Math.min(m, Math.hypot(f[1] - p[0], f[2] - p[1])), Infinity);
  const dists = pts.map(dist);
  for (let guard = 0; guard < 200; guard++) {
    let best = -1, bestD = FOREST_MAX_GAP;
    for (let i = 0; i < pts.length; i++) {
      if (dists[i] > bestD && free(pts[i][0], pts[i][1])) { bestD = dists[i]; best = i; }
    }
    if (best < 0) break;
    const [x, z] = pts[best];
    out.push(['forest', Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
    for (let i = 0; i < pts.length; i++) dists[i] = Math.min(dists[i], Math.hypot(pts[i][0] - x, pts[i][1] - z));
  }
  return out;
}

// ---------- Économie (étapes 21 et 22) ----------
export const STOCKS = ['wood', 'coal', 'oil', 'uranium', 'crystal']; // les ressources qu'on peut stocker et vendre

// ---------- Zone d'influence du centre de commandement (étape 23, revue à l'étape 69) ----------
// Autour de son centre de commandement, chaque joueur a une zone circulaire : une ressource n'est exploitable que si au moins
// la moitié de sa surface est dans cette zone (ou dans celle d'une de ses tours d'influence). On ne « rejoint » plus une
// ressource en payant : la zone grandit à chaque niveau du centre (28, 43, 58, 74, 83 m).

export const centerZoneRadius = (level = 1) => CENTER_ZONE_RADII[Math.min(5, Math.max(1, level))];
const REACH_MARGIN = 0.05; // petite marge : la zone dépasse très légèrement le seuil, pour absorber les écarts d'horloge

/** Part (0 à 1) du disque de rayon r (à distance d du centre) qui se trouve dans le disque de rayon R. */
export function overlapShare(d, R, r) {
  if (d >= R + r) return 0;
  if (d <= Math.abs(R - r)) return R >= r ? 1 : (R * R) / (r * r);
  const a = r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r));
  const b = R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R));
  const c = 0.5 * Math.sqrt((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R));
  return (a + b - c) / (Math.PI * r * r);
}

/** Une ressource (disque de rayon r à distance d) est-elle assez dans la zone de rayon R ? */
export const inZone = (d, R, r = ZONE_RADIUS) => overlapShare(d, R, r) >= EXPLOIT_SHARE - 1e-3;

/** Plus petit rayon de zone qui rend la ressource exploitable (recherche par dichotomie). */
export function reachRadius(d, r = ZONE_RADIUS) {
  let lo = 0, hi = d + r;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (overlapShare(d, mid, r) >= EXPLOIT_SHARE) hi = mid; else lo = mid;
  }
  return hi + REACH_MARGIN;
}

/**
 * Rayon de la zone à l'instant `nowMs`. z = { radius, at, target } : la zone valait `radius` à l'instant `at` (ms) et grandit
 * à vitesse constante jusqu'à `target` (null : elle ne bouge pas).
 */
export function zoneRadiusAt(z, nowMs) {
  if (z.target === null || z.target === undefined) return z.radius;
  const dt = Math.max(0, nowMs - z.at) / 1000;
  return Math.min(z.target, z.radius + ZONE_GROWTH.speed * dt);
}

/** Durée (secondes) pour qu'une zone de rayon `from` atteigne `to`. */
export const growthSeconds = (from, to) => Math.max(0, to - from) / ZONE_GROWTH.speed;


// ---------- Armées (étape 33, revue à l'étape 76) ----------
/** Ce type d'armée attaque-t-il (le géant irradié n'attaque pas : il irradie) ? */
export const canAttack = (a) => !ARMY_TYPES[a?.kind ?? 'infantry']?.noAttack;
/** Étape 144 : un convoi d'ouvriers (en route vers une ressource) : une « armée » à part, ni commandée ni comptée. */
export const isConvoy = (a) => !!ARMY_TYPES[a?.kind]?.convoy;
/** Ce type d'armée est-il débloqué pour ce joueur (niveau du centre de commandement) ? */
export const armyTypeOffered = (eco, kind) => !!ARMY_TYPES[kind] && !ARMY_TYPES[kind].convoy && (eco?.ccLevel ?? 1) >= (ARMY_TYPES[kind].minLevel ?? 1); // (les convois d'ouvriers ne se construisent pas)
/** Nombre maximum d'armées de ce type EN MÊME TEMPS. */
export const armyMax = (kind) => ARMY_TYPES[kind]?.max ?? ARMY_MAX;
/** Prix complet de la prochaine armée de ce type ({ wood?, coal?, oil?, uranium? }), ou null (maximum atteint). */
export function armyPrice(kind, owned) {
  const t = ARMY_TYPES[kind];
  if (!t || owned >= armyMax(kind)) return null;
  if (t.cost) return { ...t.cost };
  return Object.fromEntries(Object.entries(t.tiers).map(([k, list]) => [k, list[owned]]).filter(([, q]) => q > 0)); // (un prix à 0 : pas de cette ressource)
}
/** Bois de la prochaine armée de ce type (compatibilité ; étape 500 : avant, l'or). */
export const armyCost = (owned, kind = 'infantry') => armyPrice(kind, owned)?.wood ?? null;
/** Prix d'UN soldat de plus pour ce type d'armée, ou null (pas de recrues : troll, tourelle mécanique). */
export const recruitPrice = (kind = 'infantry') => (ARMY_TYPES[kind] ?? ARMY_TYPES.infantry).recruit ?? null;
/** PV d'un soldat de ce type (les saboteurs n'en ont que 10). */
export const unitHp = (kind = 'infantry') => ARMY_TYPES[kind]?.unitHp ?? SOLDIER_HP;
/** Étape 272 : PV d'un soldat de CETTE armée (une armée obscure : × DARK_ARMY.hp). */
export const armyUnitHp = (a) => unitHp(a?.kind ?? 'infantry') * (a?.dark ? DARK_ARMY.hp : 1);
/** Étape 272 : multiplicateur de dégâts d'une armée (obscure : × DARK_ARMY.damage). */
export const armyDamageMult = (a) => (a?.dark ? DARK_ARMY.damage : 1);
/** Étape 272 : une caserne obscure ? */
export const isDarkBarracks = (t) => !!t && t.type === 'barracks' && !!t.dark;
/** Étape 272 : un prix (objet { wood, coal, … }) avec `n` cristaux en plus. */
/** Étape 276 : armées obscures — combien de ce type au plus (1, mines : 5), combien de cristaux en plus de son prix. */
export const darkArmyMax = (kind) => DARK_ARMY.armyMax?.[kind] ?? armyMax(kind); // (étape 277 : comme les armées classiques — 2, géant 1, mines 5)
export const darkArmyCrystals = (kind) => DARK_ARMY.armyCrystals[kind] ?? 1;
/** Étape 276 : prix de la caserne obscure (`owned` : celles qu'il a déjà), ou null (une seule). */
export const darkBarracksCost = (owned) => (owned < DARK_ARMY.barracksMax ? { ...DARK_ARMY.barracksCost } : null);
export const withCrystals = (price, n) => (price && n ? { ...price, crystal: (price.crystal ?? 0) + n } : price);
/** Étape 272 : la clé de la réserve des soldats formés (par type, et obscurs à part). */
export const readyKey = (kind, dark) => (dark ? `${kind}*` : kind);
/** Étape 272 : le nom d'une sorte d'armée (« Guerriers », « Guerriers obscurs »). */
export const armyTypeName = (kind = 'infantry', dark = false) => (dark ? DARK_ARMY.names[kind] ?? `${ARMY_TYPES[kind]?.name ?? 'Armée'} obscure` : ARMY_TYPES[kind]?.name ?? 'Armée');
/** Vitesse d'une armée de ce type (m/s) ; `mult` > 1 : l'amélioration « Augmentation vitesse des armées » est acquise (étape 250 : le gain dépend du type). */
export const armySpeedOf = (kind, mult = 1) => (ARMY_TYPES[kind]?.speed ?? ARMY_SPEED * (ARMY_TYPES[kind]?.speedFactor ?? 1)) * (mult > 1 ? (ARMY_SPEED_BOOST[kind] ?? 1) : 1);

// ---------- Tourelle mécanique (étape 76) ----------
export const turretDamage = (level = 1) => TURRET_DAMAGE + TURRET_DAMAGE_PER_LEVEL * (Math.max(1, level) - 1); // 30, 45, 60… (étape 111)
export const isTurret = (a) => a?.kind === 'turret';
/** Étape 462 : la tourelle ancienne d'Atlasien. */
export const isAncient = (a) => a?.kind === 'ancient';
/** Étape 462 : une machine à canon (tourelle mobile ou ancienne) — ne poursuit pas sa cible, riposte de loin, insensible aux radiations. */
export const isGun = (a) => a?.kind === 'turret' || a?.kind === 'ancient';
/** Étape 226 : insensible aux radiations du géant irradié (pas à la foudre radioactive) — les géants irradiés et les tourelles mécaniques. */
export const radiationProof = (a) => a?.kind === 'troll' || a?.kind === 'turret' || a?.kind === 'ancient' || a?.kind === 'mine'; // (étape 234 : la mine, mécanique, non plus)
/** Zone de la capacité « Sabotage » (m) : la zone d'influence des saboteurs + SABOTAGE_EXTRA_RANGE. */
export const sabotageRange = (a, eco) => armyRange(a, eco) + SABOTAGE_EXTRA_RANGE;
/** PV max d'une tourelle mécanique pour ce joueur (+ 1000 avec le blindage). */
export const turretMaxHp = () => ARMY_TYPES.turret.hp; // (le blindage de la tourelle a été retiré : étape 95)

// ---------- Saboteurs et sabotage (étape 76) ----------

/**
 * Emplacement d'une nouvelle armée (disque de rayon r) dans la zone d'influence (centre `center`, rayon `R`) :
 * sur la terre, sans toucher un centre de commandement ni une autre armée, et — SI POSSIBLE — sans toucher de node.
 * On prend le point libre le plus proche du centre de commandement. Renvoie [x, z] ou null (aucune place).
 *   centers : [[x, z], ...] (tous les centres de commandement) ; armies : [[x, z], ...] ; nodes : [[x, z], ...]
 */
/**
 * Étape 258 : la phase du cycle du temps, `elapsedMs` après le début du cycle (avant : la première phase, à son début).
 * { index (0, 1, 2), phase (CYCLE_PHASES[index]), loop (n° du tour de cycle, 0 au premier), into (ms depuis le début de la
 * phase), left (ms jusqu'à la suivante) }.
 */
export function cyclePhaseAt(elapsedMs) {
  const total = CYCLE_PHASES.reduce((s, p) => s + p.ms, 0);
  const e = Math.max(0, elapsedMs);
  const loop = Math.floor(e / total);
  let t = e - loop * total, index = 0;
  while (t >= CYCLE_PHASES[index].ms) { t -= CYCLE_PHASES[index].ms; index++; }
  return { index, phase: CYCLE_PHASES[index], loop, into: t, left: CYCLE_PHASES[index].ms - t };
}

/** Étape 262 : temps passé en Obscurité (ms) entre le début du cycle (cycleFrom) et `t` (heures du serveur). */
function darkBefore(cycleFrom, t) {
  const total = CYCLE_PHASES.reduce((s, p) => s + p.ms, 0);
  const start = CYCLE_PHASES.slice(0, 2).reduce((s, p) => s + p.ms, 0), D = CYCLE_PHASES[2].ms; // (l'Obscurité : la 3e phase)
  const e = Math.max(0, t - cycleFrom), k = Math.floor(e / total);
  return k * D + Math.min(D, Math.max(0, e - k * total - start));
}
/** Étape 262 : l'Obscurité règne-t-elle à l'instant `t` ? */
export const isDarkAt = (cycleFrom, t) => cycleFrom !== null && cycleFrom !== undefined && t >= cycleFrom && cyclePhaseAt(t - cycleFrom).phase.id === 'obscurite';
/**
 * Étape 262 : temps « productif » (ms) entre `from` et `to`. Étape 287 : l'Obscurité compte à DARK_PRODUCTION (× 0,5) — les
 * exploitations y produisent deux fois moins vite (au lieu de rien).
 */
export const productiveMs = (cycleFrom, from, to) => {
  const d = Math.max(0, to - from);
  if (cycleFrom === null || cycleFrom === undefined || d === 0) return d;
  return Math.max(0, d - (darkBefore(cycleFrom, to) - darkBefore(cycleFrom, from)) * (1 - DARK_PRODUCTION));
};

/** Étape 258 : le Dieu-roi d'un joueur (HEROES), d'après son équipe (game.teams : idJoueur -> équipe), ou null. */
export const heroOf = (game, playerId) => HEROES[game?.teams?.[playerId]] ?? null;
/** Étape 258 : un avantage du Dieu-roi d'un joueur (perks[clé]), ou `fallback` s'il n'en a pas. */
export const heroPerk = (game, playerId, key, fallback = null) => heroOf(game, playerId)?.perks?.[key] ?? fallback;

/**
 * Étape 255 : encombrement d'une armée (rayon en m, au sol) — d'après sa formation carrée (entre le demi-côté et la demi-diagonale :
 * l'armée tourne) et la carrure d'un bonhomme ; au moins la largeur de sa bannière. Le géant, la tourelle, la mine : leur asset.
 */
export function armyBodyRadius(a) {
  const kind = a?.kind ?? 'infantry';
  if (ARMY_BODY[kind] !== undefined && kind !== 'banner') return ARMY_BODY[kind];
  const F = ARMY_FORMATION, t = armyTier(a?.men ?? 0), k = kind === 'saboteur' ? F.sabK : 1, pts = armySlots(t, k);
  const side = Math.max(...pts.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z)))), diag = Math.max(...pts.map(([x, z]) => Math.hypot(x, z)));
  return Math.max(ARMY_BODY.banner, (side + diag) / 2 + 0.35 * k * F.scale[t]);
}
/**
 * Étape 670 : la formation CARRÉE (Tourelle shoot) — un carré de n × n bonshommes, n = 1 + un par ARMY_FORMATION.per soldats
 * (10 soldats : 2 × 2 = 4 ; 20 : 3 × 3 = 9 ; … ; 10 × 10 au plus) ; les grands carrés un peu resserrés (SQUARE_SCALE).
 */
export const SQUARE_SCALE = Object.freeze([1, 1, 1, 0.97, 0.95, 0.93, 0.92, 0.9, 0.88, 0.87]);
export const squareSide = (men = 0) => Math.max(1, Math.min(SQUARE_SCALE.length, Math.floor(men / ARMY_FORMATION.per) + 1));
export function squareSlots(side, k = 1) {
  const n = Math.max(1, Math.min(SQUARE_SCALE.length, side)), gap = ARMY_FORMATION.gap * k * SQUARE_SCALE[n - 1], out = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out.push([(c - (n - 1) / 2) * gap, ((n - 1) / 2 - r) * gap]);
  return out;
}
/** Étape 414 : palier de formation d'une armée (étape 425 : un tous les ARMY_FORMATION.per soldats). */
export const armyTier = (men = 0) => Math.max(0, Math.min(ARMY_FORMATION.rows.length - 1, Math.floor(men / ARMY_FORMATION.per)));
/**
 * Étape 425 : places (x, z) des soldats d'un palier — des rangs (ARMY_FORMATION.rows) centrés sur l'armée, le premier devant
 * (+z). Chaque rang a un nombre pair de bonshommes : la bannière, au centre, passe entre deux colonnes.
 */
export function armySlots(tier, k = 1) {
  const F = ARMY_FORMATION, t = Math.max(0, Math.min(F.rows.length - 1, tier)), rows = F.rows[t], gap = F.gap * k * F.scale[t], out = [];
  rows.forEach((n, r) => { for (let c = 0; c < n; c++) out.push([(c - (n - 1) / 2) * gap, ((rows.length - 1) / 2 - r) * gap]); });
  return out;
}
/** Étape 255 : distance minimale entre les centres de deux armées (arrêtées) : chacune son encombrement, plus une petite marge. */
export const armySpacing = (a, b) => armyBodyRadius(a) + armyBodyRadius(b) + ARMY_BODY_GAP;

export function armySpot(center, R, { centers = [], armies = [], nodes = [], minD = null } = {}, r = ZONE_RADIUS, step = 1.5) {
  const pts = [];
  for (let d = minD ?? 2 * r; d <= R; d += step) { // (étape 213 : minD — autour d'une caserne, au plus près de ses murs)
    const n = Math.max(6, Math.round((2 * Math.PI * d) / step));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      pts.push([center[0] + Math.cos(a) * d, center[1] + Math.sin(a) * d, d]);
    }
  }
  const clear = (x, z, list) => list.every((o) => Math.hypot(o[0] - x, o[1] - z) >= (o[2] ?? 2 * r) + 0.02); // marge : la position est arrondie au cm (étape 255 : o[2] = l'écart voulu avec cette armée)
  const base = (x, z, d) => clear(x, z, centers) && clear(x, z, armies) && zoneFits(x, z, r); // (étape 144 : les tests rapides d'abord)
  const tries = [
    (x, z, d) => d + r <= R && base(x, z, d) && clear(x, z, nodes), // entièrement dans la zone, hors des nodes
    (x, z, d) => base(x, z, d) && clear(x, z, nodes),               // au moins son centre dans la zone, hors des nodes
    (x, z, d) => base(x, z, d),                                     // pas le choix : sur une node
  ];
  for (const ok of tries) {
    const p = pts.find(([x, z, d]) => ok(x, z, d));
    if (p) return [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
  }
  return null;
}

// ---------- Déplacement des armées (étape 34) ----------

/**
 * Position d'une armée à l'instant `nowMs`. a = { x, z, path, at } : l'armée était en (x, z) à l'instant `at` (ms) et suit
 * `path` ([[x, z], ...] : points de passage jusqu'à l'arrivée, calculés par pathfind.js ; null ou vide : elle ne bouge pas).
 * Renvoie { x, z, arrived, leg } (leg : indice du prochain point de passage).
 */
export function armyPosAt(a, nowMs) {
  const path = a.path;
  if (!path || path.length === 0) return { x: a.x, z: a.z, arrived: true, leg: 0 };
  let left = (a.speed ?? ARMY_SPEED) * Math.max(0, nowMs - a.at) / 1000; // vitesse propre (amélioration × 2)
  let px = a.x, pz = a.z;
  for (let k = 0; k < path.length; k++) {
    const [qx, qz] = path[k];
    const len = Math.hypot(qx - px, qz - pz);
    if (left < len) {
      const t = left / len;
      return { x: px + (qx - px) * t, z: pz + (qz - pz) * t, arrived: false, leg: k };
    }
    left -= len;
    px = qx; pz = qz;
  }
  return { x: px, z: pz, arrived: true, leg: path.length };
}

// ---------- Points de vie et combat (étape 37) ----------
export const exploitHp = (type) => HP[type] ?? HP.default;
/** La cible (emprise de rayon r, à distance d de l'armée) est-elle à portée ? */
export const inRange = (d, r = ZONE_RADIUS) => overlapShare(d, ARMY_RANGE, r) >= ATTACK_SHARE - 1e-3;
/** Même règle, pour une zone d'influence de rayon R (les canonniers ont la leur). */
export const inRangeOf = (d, R, r = ZONE_RADIUS) => overlapShare(d, R, r) >= ATTACK_SHARE - 1e-3;
// ---------- Canonniers (étape 55) ----------
export const isArcher = (a) => a?.kind === 'archer';
/** Rayon de la zone d'influence d'une armée (ce qu'elle peut attaquer). `eco` : l'économie de son propriétaire. */
export const armyRange = (a, eco) => (isArcher(a) ? ((eco?.archerRangeMult ?? 1) > 1 ? ARCHER_RANGE_UP : ARCHER_RANGE)
  : isTurret(a) ? ARMY_TYPES.turret.range + ((eco?.upgrades ?? []).includes('turretRange') ? TURRET_RANGE_UP : 0)
  : isAncient(a) ? ARMY_TYPES.turret.range * ANCIENT.rangeMult + ((eco?.upgrades ?? []).includes('turretRange') ? TURRET_RANGE_UP : 0) // (étape 462 ; étape 468 : + 10 m avec l'amélioration, comme la tourelle mobile)
    : ARMY_TYPES[a?.kind]?.range ?? ARMY_RANGE);
// Dégâts : chaque soldat inflige 1 point de dégât par seconde à la cible de son armée.

// ---------- Améliorations du centre de commandement (étape 48) ----------
/** Niveaux du centre : l'amélioration qui y mène (cc2 → niveau 2…). */
export const CENTER_LEVEL_UP = { cc2: 2, cc3: 3, cc4: 4, cc5: 5 };
/**
 * Niveau du centre AFFICHÉ (étape 93) : de 0 à 4 (le niveau interne 1 est affiché « niveau 0 », sans étoile), et ses étoiles :
 * une par niveau affiché.
 */
export const ccDisplayLevel = (level = 1) => Math.max(0, level - 1);
export const ccStars = (level = 1) => '⭐'.repeat(ccDisplayLevel(level));
/** L'amélioration `id` est-elle proposée à ce joueur (indépendamment de ce qu'il peut payer) ? */
export function upgradeOffered(eco, id) {
  const u = UPGRADES[id];
  if (!u || !eco) return false;
  const level = eco.ccLevel ?? 1;
  if (u.fromLevel !== undefined && level !== u.fromLevel) return false;
  if (u.minLevel !== undefined && level < u.minLevel) return false;
  if (u.once && (eco.upgrades ?? []).includes(id)) return false;
  if (u.requires && !(eco.upgrades ?? []).includes(u.requires)) return false; // il faut d'abord l'amélioration précédente
  return true;
}

export const centerMaxHp = (level = 1) => CENTER_HP[level] ?? CENTER_HP[1];

// ---------- Réparation (étapes 50 et 54) ----------
/** Coût d'une réparation complète : 1 bois par PV manquant (étape 500 : avant, de l'or). Renvoie { wood } (vide = intact). */
export function repairCost(kind, { missing }) {
  return missing > 0 ? { wood: Math.ceil(missing * REPAIR_WOOD_PER_HP) } : {};
}

// ---------- Tours d'influence (étape 56) ----------
// Centres annexes : chacune a sa propre zone d'influence (un cercle), qui s'ajoute à celle du centre de commandement. Tout ce qui
// demande « dans ta zone » (exploiter, réparer, recruter, poser une autre tour) marche dans l'une OU l'autre de ces zones.
/** PV maximum d'une tour (× 2 avec « Renforcement des tours d'influence »). */
/** Une caserne (étape 133) : rangée avec les tours (zone, PV, combat, brouillard), avec `type: 'barracks'`. */
export const isBarracks = (t) => t?.type === 'barracks';
/** Étape 135 : niveau d'une caserne = celui (affiché, 0 à 4) du centre de son joueur ; ses PV max, sa zone ; son prix. */
export const barracksLevel = (eco) => Math.max(0, Math.min(BARRACKS_HP_LEVELS.length - 1, (eco?.ccLevel ?? 1) - 1));
export const barracksMaxHp = (eco) => BARRACKS_HP_LEVELS[barracksLevel(eco)];
// Étape 213 : 5 m (au lieu de 15) comptés depuis le bord de la caserne (elle grandit : étape 212), pour que les armées puissent
// toujours s'y placer pour récupérer leurs soldats (le centre de la caserne leur est fermé).
export const barracksRange = (eco) => Math.round((barracksFootprint(barracksLevel(eco)) + BARRACKS_RANGE_LEVELS[barracksLevel(eco)]) * 10) / 10;
/** Ouvriers qu'il faut pour la caserne n° owned + 1 (étape 213). */
export const barracksWorkers = (owned = 0) => BARRACKS_WORKERS_LIST[Math.min(owned, BARRACKS_WORKERS_LIST.length - 1)];
export const barracksCost = (owned = 0) => (owned < BARRACKS_COSTS.length ? { wood: BARRACKS_COSTS[owned] } : null); // (étape 500 : en bois)
export const towerMaxHp = (eco, tower = null) => (isBarracks(tower) ? barracksMaxHp(eco) : TOWER_HP * (eco?.towerHpMult ?? 1));
export const TOWER_RADIUS = 4.1;     // emprise (étape 358 : celle de la tour importée, tour-influence.glb — avant : 2 m)
/** Étape 212 : emprise (rayon, m) du centre de commandement au niveau `level` (1 à 5), et de la caserne au niveau `bk` (0 à 4). */
export const centerFootprint = (level = 1) => CENTER_FOOTPRINT[Math.max(1, Math.min(5, level))];
export const barracksFootprint = (bk = 0) => BARRACKS_FOOTPRINT[Math.max(0, Math.min(BARRACKS_FOOTPRINT.length - 1, bk))];
// ---------- Étape 355 : colliders ajustés aux assets (SOLIDS) ----------
export const centerSolid = (level = 1) => SOLIDS.center[Math.max(1, Math.min(5, level))];
export const barracksSolid = (bk = 0) => SOLIDS.barracks[Math.max(0, Math.min(SOLIDS.barracks.length - 1, bk))];
export const towerSolid = () => SOLIDS.tower;
/** Collider d'une exploitation, selon sa ressource (forest, coal, oil, uranium, crystal). */
export const exploitSolid = (type) => SOLIDS.exploit[type] ?? { r: OBSTACLE_RADIUS.node };
/** Étape 356 : collider d'une node libre (ou réservée), selon sa ressource. */
export const nodeSolid = (type) => SOLIDS.node?.[type] ?? { r: OBSTACLE_RADIUS.node };
/** Rayon du cercle qui contient le collider. */
export const solidRadius = (s) => s.r ?? Math.hypot(s.hx, s.hz);
/**
 * Obstacle (pour les trajets) d'un collider posé en (x, z), agrandi de `margin` m : un disque [x, z, r] ou une boîte
 * [x, z, marge, hx, hz, yaw] (voir pathfind.obstacleGap).
 */
/**
 * Étape 429 : l'entrée d'un bâtiment posé en (x, z) — `door` : le seuil (sur la façade), `out` : juste devant, hors de son collider
 * (et de sa marge) : le premier point où l'on peut marcher. kind : 'center' (level : son niveau actuel) ou 'tower'.
 */
export function buildingDoor(kind, x, z, level = 1) {
  const s = kind === 'center' ? centerSolid(level) : towerSolid();
  const d = kind === 'center' ? DOORS.center[Math.max(1, Math.min(5, level))] : DOORS.tower;
  const o = (s.r ?? s.hz) + OBSTACLE_MARGIN + 0.6;
  const sx = Math.sin(BUILDING_YAW), sz = Math.cos(BUILDING_YAW), r2 = (v) => Math.round(v * 100) / 100;
  return { door: [r2(x + sx * d), r2(z + sz * d)], out: [r2(x + sx * o), r2(z + sz * o)] };
}
export const solidObstacle = (s, x, z, margin = 0, yaw = BUILDING_YAW) => (s.r !== undefined ? [x, z, s.r + margin] : [x, z, margin, s.hx, s.hz, yaw]);
/** Rayon d'obstacle « rond » (le cercle qui contient l'obstacle) : départs des convois, détection des bâtiments. */
export const centerObstacle = (level = 1) => solidRadius(centerSolid(level)) + OBSTACLE_MARGIN;
export const barracksObstacle = (bk = 0) => solidRadius(barracksSolid(bk)) + OBSTACLE_MARGIN;
/**
 * Étape 342 : l'emprise RECTANGULAIRE des casernes (étape 355 : d'après leurs colliders, SOLIDS.barracks) — demi-largeur,
 * demi-profondeur (m), tournée de BUILDING_YAW. Les niveaux ronds : un disque (barracksFootprint).
 */
export const BARRACKS_RECT = Object.fromEntries(SOLIDS.barracks.map((s, bk) => [bk, s]).filter(([, s]) => s.hx !== undefined));
/** Obstacles d'une caserne pour les trajets — `margin` m autour de ses murs (étape 355 : son collider exact, boîte ou disque). */
export function barracksDiscs(x, z, bk = 0, margin = OBSTACLE_MARGIN) {
  return [solidObstacle(barracksSolid(bk), x, z, margin)];
}
/** Prix de la prochaine tour (étape 120 : fixe, et pas de limite ; `owned` gardé pour compatibilité). */
export function towerCost(owned = 0) {
  if (owned >= TOWER_MAX) return null;
  return { ...TOWER_COST };
}
export const towerRange = (eco) => TOWER_RANGE * (eco?.towerRangeMult ?? 1);
/** Zone d'une tour à l'instant `nowMs` (0 pendant son chantier). */
export const towerRangeAt = (tower, eco, nowMs) => (tower?.awaiting || (tower?.buildUntil && nowMs !== undefined && nowMs < tower.buildUntil) ? 0 : /* (étape 146 : ouvriers en route : pas encore de zone) */ isBarracks(tower) ? barracksRange(eco) : towerRange(eco));

/**
 * Zones d'influence d'un joueur : [{ x, z, R }] — son centre de commandement (rayon actuel `centerRadius`) puis ses tours.
 * `towers` : [{ x, z, owner }] (on ne garde que celles de `owner`).
 */
export function influenceZones(owner, center, centerRadius, towers = [], eco = null, nowMs = undefined) {
  const out = [];
  if (center) out.push({ x: center[0], z: center[1], R: centerRadius });
  for (const t of towers) if (t.owner === owner) out.push({ x: t.x, z: t.z, R: towerRangeAt(t, eco, nowMs) }); // (une tour replacée regrandit)
  return out;
}
/** L'élément de rayon r en (x, z) est-il (au moins à moitié) dans l'une de ces zones ? */
export const inInfluence = (list, x, z, r = ZONE_RADIUS) => list.some((q) => inZone(Math.hypot(x - q.x, z - q.z), q.R, r));
/** (x, z) est-il dans une des zones d'influence `enemies` ([{ x, z, R }]) des AUTRES joueurs ? */
export const inEnemyZone = (x, z, enemies = []) => enemies.some((q) => Math.hypot(x - q.x, z - q.z) <= q.R);
// ---------- Étape 596 : les OBSTACLES d'une pose de bâtiment — une seule définition, pour le serveur (la règle) et le client
// (le fantôme rouge ou vert, les zones hachurées) ----------
/** L'emprise (m) d'une tour, ou d'une caserne (au niveau du centre de son propriétaire : `eco`). */
export const buildingRadius = (t, eco) => (isBarracks(t) ? barracksFootprint(barracksLevel(eco)) : TOWER_RADIUS);
/**
 * Les obstacles d'une pose : { nodes: [[x, z]], centers: [[x, z, r]], towers: [[x, z, r]] }.
 * `resources` : [[type, x, z] | null] ; `centers` : [[x, z]] — les centres qui comptent (debout, ou en chantier), chacun avec sa
 * zone réservée (CENTER_RESERVE) ; `towers` : [{ x, z, type, owner }] — tours et casernes, à leur emprise ; `economy` : { id: eco }.
 */
export function buildingObstacles({ resources = [], centers = [], towers = [], economy = {} } = {}) {
  return {
    nodes: resources.filter(Boolean).map(([, x, z]) => [x, z]),
    centers: centers.map(([x, z]) => [x, z, CENTER_RESERVE]),
    towers: towers.map((t) => [t.x, t.z, buildingRadius(t, economy?.[t.owner])]),
  };
}
/**
 * Un élément de rayon `r` en (x, z) est-il à l'écart de tous ces groupes de points ? `groups` : [[points, rayon par défaut], ...] —
 * un point [x, z] prend le rayon par défaut de son groupe, un point [x, z, r] le sien ; `gap` : l'écart minimal en plus (m).
 */
export const spotClear = (x, z, r, gap, groups) => groups.every(([pts, rr]) => pts.every(([ox, oz, or]) => Math.hypot(ox - x, oz - z) >= (or ?? rr) + r + gap));
/** Les disques NON CONSTRUCTIBLES de ces obstacles (cristaux compris) : [{ x, z, r }] — les zones hachurées de la pose. */
export function obstacleDiscs({ nodes = [], centers = [], towers = [] } = {}) {
  const out = [];
  for (const [pts, rr] of [[nodes, ZONE_RADIUS], [CRYSTAL_SPOTS, ZONE_RADIUS], [centers, ZONE_RADIUS], [towers, TOWER_RADIUS]]) {
    for (const [x, z, r] of pts) out.push({ x, z, r: r ?? rr });
  }
  return out;
}
/**
 * Une tour peut-elle être posée en (x, z) ? Sur la terre, son centre dans une zone d'influence du joueur, sans toucher
 * les ressources (`nodes`), les centres de commandement (`centers`) ni les autres tours (`towers`) : [[x, z], ...], et hors
 * des zones d'influence des autres joueurs (`enemies` : [{ x, z, R }]).
 */
export function towerSpotOk(x, z, list, { nodes = [], centers = [], towers = [], enemies = [] } = {}) {
  if (!zoneFits(x, z, TOWER_RADIUS + 0.05)) return false;
  if (!list.some((q) => Math.hypot(x - q.x, z - q.z) <= q.R)) return false;
  // (étape 382 : on peut désormais construire dans la zone d'influence d'un autre joueur — `enemies` n'est plus utilisé)
  // (étape 212 : un centre ou une caserne peut donner son propre rayon : [x, z, r])
  return spotClear(x, z, TOWER_RADIUS, 0.3, [[nodes, ZONE_RADIUS], [CRYSTAL_SPOTS, ZONE_RADIUS], [centers, ZONE_RADIUS], [towers, TOWER_RADIUS]]);
}
/**
 * Étape 448 : un centre de commandement reconstruit (niveau 0) peut-il être posé en (x, z) ? N'importe où sur la carte : sur la
 * terre, loin de l'eau, des rochers, du décor neutre, des rivières et des ponts (sa zone réservée, CENTER_RESERVE), sans toucher
 * les ressources (`nodes`), les autres centres (`centers` : [x, z, r]) ni les tours et casernes (`towers` : [x, z, r]).
 */
export function centerSpotOk(x, z, { nodes = [], centers = [], towers = [] } = {}) {
  const R = CENTER_RESERVE;
  if (!zoneFits(x, z, R)) return false;
  return spotClear(x, z, R, 0.3, [[nodes, ZONE_RADIUS], [CRYSTAL_SPOTS, ZONE_RADIUS], [centers, CENTER_RESERVE], [towers, TOWER_RADIUS]]);
}
/** Étape 380 : les emplacements des cristaux luminescents (ils sortent de terre à chaque Obscurité) — jamais de bâtiment dessus. */
export const CRYSTAL_SPOTS = DARK_EVENTS.crystal.spots;

// ---------- Mines explosives (étape 60, amélioration avancée) ----------
// Posées depuis le centre de commandement, dans la zone d'influence du joueur, sur un endroit libre. Invisibles pour les autres.
// Une armée ennemie qui entre dans la zone de la mine la fait exploser : chaque armée ennemie dans la zone prend `charge` dégâts.
export const MINE_RADIUS = 0.8;     // emprise de la mine
/** Étape 550 : les mines d'exploration s'enterrent (et explosent) dès le départ — plus d'amélioration à acheter. */
export const hasMines = () => true;
/** Étape 550 : le temps pour enterrer une mine — 5 s, 1 s avec « Vitesse enfouissement mine ». */
export const buryMsOf = (eco) => ((eco?.upgrades ?? []).includes('buryFast') ? BURY_FAST_MS : BURY_MS);
/**
 * Une mine peut-elle être posée en (x, z) ? Dans une zone d'influence du joueur (`list`), sur la terre, et sur un endroit
 * complètement libre : ni ressource (`nodes`), ni centre (`centers`), ni tour (`towers`), ni armée (`armies`), ni autre mine.
 */
export function mineSpotOk(x, z, list, { nodes = [], centers = [], towers = [], armies = [], mines = [] } = {}) {
  if (!zoneFits(x, z, MINE_RADIUS + 0.05)) return false;
  if (!list.some((q) => Math.hypot(x - q.x, z - q.z) <= q.R)) return false;
  return spotClear(x, z, MINE_RADIUS, 0.2, [[nodes, ZONE_RADIUS], [CRYSTAL_SPOTS, ZONE_RADIUS], [centers, ZONE_RADIUS], [towers, TOWER_RADIUS], [armies, ZONE_RADIUS], [mines, MINE_RADIUS]]);
}

// ---------- Séisme du géant irradié et missile nucléaire (étape 65, améliorations avancées du niveau 5) ----------
export const hasUpgrade = (eco, id) => (eco?.upgrades ?? []).includes(id);

// ---------- Anti-missiles nucléaires (étape 66) ----------

// ---------- Brouillard de guerre (étape 82) ----------
// Chaque joueur voit autour de ses bâtiments et de ses armées. Le serveur n'envoie à chacun que ce qu'il voit (les armées
// ennemies) ou a déjà vu (les bâtiments ennemis, tels qu'il les a vus la dernière fois) ; le navigateur dessine le brouillard.

/** Rayon de vision d'une armée (m) : sa zone d'influence + 10 m ; canonniers, tourelle mécanique et troll : leur portée. */
export const armyVision = (a, eco) => { if (a?.kind === 'mine' || isMessenger(a)) return VISION_ARMY * 0.5; // (étape 382 : le messager aussi, 15 m)
   const r = armyRange(a, eco); return ['turret', 'troll', 'ancient'].includes(a?.kind) ? r : Math.max(VISION_ARMY, r); }; // (étape 110 : 30 m ; étape 234 : la mine d'exploration, 15 m)

/**
 * Cercles de vision [[x, z, rayon], ...] du joueur `owner`. `view` : { zones, economy, towers, exploited, resources, armies,
 * eliminated } (l'état de la partie, ou ce qu'en sait le navigateur) ; `nowMs` sur la même horloge que ces données.
 */
export function visionCircles(view, owner, nowMs) {
  const out = [];
  if ((view.eliminated ?? []).includes(owner)) return out;
  const vm = view.visionMultFor?.[owner] ?? view.visionMult ?? 1; // (étape 264 : Éclipse totale — la vision de tous divisée par deux ; étape 279 : Akhenor × 1,2)
  const eco = view.economy?.[owner];
  const c = view.fallen?.[owner] ? null : view.zones?.[owner]; // (étape 383 : un centre tombé ne voit plus)
  if (c) out.push([c[0], c[1], (eco?.zone ? zoneRadiusAt(eco.zone, nowMs) : ZONE_BASE_RADIUS) * vm]); // le centre : sa zone d'influence
  for (const t of view.towers ?? []) if (t.owner === owner) out.push([t.x, t.z, Math.max(VISION_TOWER_MIN, towerRangeAt(t, eco, nowMs)) * vm]);
  for (const [i, o] of Object.entries(view.exploited ?? {})) {
    const r = o === owner ? view.resources?.[i] : null;
    if (r) out.push([r[1], r[2], VISION_EXPLOIT * vm]);
  }
  for (const m of view.mines ?? []) if (m.owner === owner) out.push([m.x, m.z, VISION_MINE_BURIED * vm]); // (étape 260 : les mines enterrées voient encore un peu)
  for (const a of view.armies ?? []) if (a.owner === owner) { const p = armyPosAt(a, nowMs); out.push([p.x, p.z, armyVision(a, eco) * (a.dark ? Math.max(1, vm) : vm)]); } // (étape 272 : les armées obscures voient à travers l'éclipse)
  return out;
}

/** Le point (x, z) est-il vu (à `margin` m près : la taille de l'élément) ? */
export const seenBy = (circles, x, z, margin = 0) => circles.some(([cx, cz, r]) => (cx - x) ** 2 + (cz - z) ** 2 <= (r + margin) ** 2);

/** Grille de la carte « déjà explorée » : { ox, oz, nx, nz, cell } (cases de FOG_CELL m, sur toute l'île et un peu au-delà). */
export function fogGrid(cell = FOG_CELL) {
  const b = landBounds(), M = 24;
  const ox = Math.floor((b.minX - M) / cell) * cell, oz = Math.floor((b.minZ - M) / cell) * cell;
  return { ox, oz, nx: Math.ceil((b.maxX + M - ox) / cell), nz: Math.ceil((b.maxZ + M - oz) / cell), cell };
}

/** Marque comme explorées (1) les cases de `bits` (Uint8Array nx × nz) dont le centre est dans un cercle. Renvoie true si une case change. */
export function markExplored(bits, grid, circles) {
  let changed = false;
  const { ox, oz, nx, nz, cell } = grid;
  for (const [x, z, r] of circles) {
    const i0 = Math.max(0, Math.floor((x - r - ox) / cell)), i1 = Math.min(nx - 1, Math.floor((x + r - ox) / cell));
    const j0 = Math.max(0, Math.floor((z - r - oz) / cell)), j1 = Math.min(nz - 1, Math.floor((z + r - oz) / cell));
    for (let j = j0; j <= j1; j++) {
      const cz = oz + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (bits[k]) continue;
        const cx = ox + (i + 0.5) * cell;
        if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) { bits[k] = 1; changed = true; }
      }
    }
  }
  return changed;
}

// ---------- Détection des mines (étape 98) ----------
// Les mines sont invisibles pour les adversaires, sauf dans la zone d'un « détecteur » : un bâtiment équipé de l'anti-missile
// nucléaire (centre de commandement ou tour d'influence : sa zone d'influence) ou une tourelle mécanique (sa portée).

/** Cercles de détection [[x, z, rayon], ...] du joueur `owner`. `view` : { zones, economy, towers, armies, antinukes }. */
export function detectorCircles(view, owner, nowMs) {
  const out = [];
  if ((view.eliminated ?? []).includes(owner)) return out;
  const eco = view.economy?.[owner];
  const anti = view.antinukes ?? {};
  const c = view.zones?.[owner];
  if (c && anti[`center:${owner}`] > 0) out.push([c[0], c[1], eco?.zone ? zoneRadiusAt(eco.zone, nowMs) : ZONE_BASE_RADIUS]);
  for (const t of view.towers ?? []) if (t.owner === owner && anti[`tower:${t.id}`] > 0) out.push([t.x, t.z, towerRangeAt(t, eco, nowMs)]);
  for (const a of view.armies ?? []) if (a.owner === owner && isGun(a)) { const p = armyPosAt(a, nowMs); out.push([p.x, p.z, armyRange(a, eco)]); } // (étape 481 : la tourelle ancienne aussi)
  return out;
}

/**
 * Étape 480 : une armée rendue invisible (Akhenor) est-elle cachée à `viewer` ? Oui, sauf pour son propriétaire et ses alliés, ou
 * dans la zone d'un détecteur de `viewer` (comme les mines enterrées). `view` : le jeu (ou une vue : zones, economy, towers, armies, antinukes).
 */
export function hiddenFrom(view, a, viewer, nowMs) {
  if (!a?.invisible || allied(view, a.owner, viewer)) return false;
  const p = armyPosAt(a, nowMs);
  return !detectorCircles(view, viewer, nowMs).some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) <= r);
}
/** Les mines de mes adversaires que je détecte (parmi `mines`). */
export const detectedMines = (view, owner, mines, nowMs) => {
  const circles = detectorCircles(view, owner, nowMs);
  return circles.length ? mines.filter((m) => !allied(view, m.owner, owner) && seenBy(circles, m.x, m.z, MINE_RADIUS)) : [];
};

// ---------- Dégâts des armées (étape 100) ----------
/** Dégâts par seconde d'UN soldat au corps à corps (guerriers, saboteurs) : damage / cadence. */
export const meleeDps = (kind = 'infantry') => { const t = ARMY_TYPES[kind] ?? ARMY_TYPES.infantry; return (t.damage ?? 1) / (t.cadence ?? 1); };

// ---------- Temps de construction (étape 106) ----------
/** Durée (ms) d'une construction : « exploit:forest », « tower », « army:infantry », « upgrade:cc2 »… (BUILD_TIMES, sinon BUILD_MS). */
export const buildMs = (key) => TEST_BUILD_MS ?? BUILD_TIMES[key] ?? BUILD_MS; // (étape 367 : TEST_BUILD_MS — le mode test)
/** La construction en cours de ce genre ({ kind, ref }) pour ce joueur, ou null. builds : [{ id, owner, kind, ref, from, until }] */
export const buildOf = (builds, owner, kind, ref) => (builds ?? []).find((b) => b.owner === owner && b.kind === kind && String(b.ref) === String(ref)) ?? null;

/** Étape 307 : le butin d'un objet brisé — `n` cristaux luminescents : { crystal } (null : rien). */
export function rollNightLoot(n) {
  return n > 0 ? { crystal: n } : null;
}
