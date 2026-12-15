// Le Grand Pillage (étape 652) : les règles de la partie. Une carte générée (map-gen.js, à partir d'une graine tirée au
// lancement) et, pour chaque joueur, une TOURELLE MOBILE (étape 653) qu'il pilote au clavier (Z Q S D), dont il oriente la tête à
// la souris, et qui tire au clic gauche. Étape 655 : le tir part droit devant les canons (l'orientation de la tête), à portée, et
// la tourelle doit ensuite recharger (RELOAD_MS). Pas de phases (toujours le jour), pas d'économie, pas d'IA dans le salon (le jeu
// aura ses propres niveaux, avec leurs adversaires).
//
// Étape 654 : l'île est deux fois plus petite (rayon ~71 m), toute en herbe : ni lacs, ni rivières, ni plateaux. La tourelle a de
// l'INERTIE : elle accélère, et glisse encore un peu quand on lâche les touches ; sa tête tourne en douceur (un ressort amorti).
//
// La conduite : le navigateur du joueur déplace sa tourelle tout de suite (aucune attente) avec les règles ci-dessous
// (`stepTurret`, `turnHead`), et envoie sa position ~10 fois par seconde ; le serveur la VÉRIFIE (vitesse possible, terre ferme)
// avant de l'accepter et de la transmettre aux autres — sinon il renvoie au joueur la dernière position valable.
//
// Étape 656 : les caractéristiques de la tourelle ont des NIVEAUX (1 à STAT_MAX_LEVEL = 50 : la marge de progression des
// niveaux de jeu), chacun avec sa valeur réelle (TURRET_STATS : base au niveau 1, pas par niveau ; plafonnée au niveau 50). Le
// joueur règle aussi la DISTANCE du tir (touche F), entre SHOT_MIN et la portée : le tir tombe sur le cercle de visée.
//
// Étape 658 : la MISE EN PLACE d'un niveau. START_ZONE_COUNT (5) zones de départ, réparties régulièrement au bord de l'île : une
// par joueur (donc 5 joueurs au plus), à sa couleur ; sa tourelle y apparaît au début de chaque niveau, et aucun ennemi ne pourra
// y apparaître (inStartZone). Chaque niveau commence par un DÉCOMPTE (LEVEL_COUNTDOWN_MS) : on ne peut ni rouler ni tirer avant
// `levelAt` (le serveur refuse) ; c'est le moment où les ennemis seront placés.
//
// Étape 659 : le NIVEAU 1 — des MINES (l'araignée mécanique de la Guerre), placées au hasard pendant le décompte (hors des zones
// de départ), qui courent ensuite d'un point au hasard à l'autre (deux fois plus vite que la tourelle). Une mine qui touche une
// tourelle explose (MINE.damage) ; un tir abîme les mines dans son souffle (SHOT_BLAST) des dégâts de la tourelle. Deux nouvelles
// caractéristiques : les PV de la tourelle et ses dégâts. Une mine se déplace en ligne droite ({ x, z, path: [[x1, z1]], at,
// speed } : sa position se calcule à toute heure — le serveur n'envoie un trajet qu'à chaque changement de direction).
//
// Étape 660 : le collider des mines épouse leur contour (MINE.radius : l'araignée, pattes comprises) — un tir les touche si son
// souffle (SHOT_BLAST, autour de l'impact) atteint ce contour, et elles explosent quand ce contour touche la boule d'une tourelle
// (TURRET_R). Quand plus aucune tourelle n'est debout (seul : la mienne ; à plusieurs : toutes), c'est la FIN DE PARTIE pour
// tous (game.over, message `game_over`) ; tant qu'il en reste une, les autres continuent le niveau.
//
// Étape 661 : pendant le décompte, les ennemis apparaissent UN PAR UN (spawnAt : régulièrement répartis jusqu'à la fin du
// décompte) — le navigateur les fait surgir à cette heure-là.
//
// Étape 662 : le BOOST — une caractéristique de plus (sa réserve, en secondes). Tant que le joueur le tient (Espace, ou un
// appui bref : BOOST_TAP_S au moins), sa tourelle va BOOST_MULT fois plus vite et la réserve se vide ; elle est pleine au début
// de chaque niveau. Des ennemis portent un BONUS DE BOOST (LEVELS[].boosts) qu'ils lâchent en mourant ; la tourelle qui passe
// dessus (PICKUP_R) remplit sa réserve. Le serveur tient la réserve (drive : msg.boost) pour vérifier la vitesse.
// Ce fichier est partagé avec le navigateur (copie : www/assets/js/engine/pillage.js).

import { generateMap, walkableAt, onIsland } from '../biomes/abondance/map-gen.js';
import { randomInt } from './rand.js';

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
/** La carte du Grand Pillage (étape 654) : une île de ~140 m, sans eau ni hauteurs. */
export const MAP_OPTIONS = Object.freeze({ radius: 71, water: false, plateaus: false });
/**
 * Les caractéristiques de la tourelle (étape 656), par niveau : valeur = base + pas × (niveau − 1), le niveau allant de 1 à
 * STAT_MAX_LEVEL (le plafond : au-delà, rien ne change). Au niveau 1 : des chiffres ronds.
 */
export const STAT_MAX_LEVEL = 50;
export const TURRET_STATS = Object.freeze({
  range:   Object.freeze({ base: 12,  step: 0.5,    unit: 'm' }),   // portée du tir : 12 m → 36,5 m
  reload:  Object.freeze({ base: 3,   step: -0.04,  unit: 's' }),   // temps de recharge : 3 s → 1,04 s
  speed:   Object.freeze({ base: 4.5, step: 0.075,  unit: 'm/s' }), // vitesse de pointe (étape 657 : deux fois moins) : 4,5 m/s → 8,18 m/s
  startup: Object.freeze({ base: 1,   step: -0.014, unit: 's' }),   // mise en route (de l'arrêt à pleine vitesse) : 1 s → 0,31 s
  head:    Object.freeze({ base: 180, step: 10,     unit: '°/s' }), // vitesse de la tête : 180 °/s → 670 °/s
  hp:      Object.freeze({ base: 50,  step: 5,      unit: 'PV' }),  // points de vie (étape 659) : 50 → 295
  damage:  Object.freeze({ base: 10,  step: 1,      unit: 'PV' }),  // dégâts d'un tir (étape 659) : 10 → 59
  boost:   Object.freeze({ base: 3,   step: 0.1,    unit: 's' }),   // réserve de boost (étape 662) : 3 s → 7,9 s
});
export const STAT_KEYS = Object.freeze(Object.keys(TURRET_STATS));
/** Un niveau valable (entier, entre 1 et le plafond). */
export const clampLevel = (lv) => Math.max(1, Math.min(STAT_MAX_LEVEL, Math.floor(Number.isFinite(lv) ? lv : 1)));
/** La valeur réelle d'une caractéristique à un niveau (plafonnée). */
export const statValue = (key, lv) => {
  const s = TURRET_STATS[key];
  return Math.round((s.base + s.step * (clampLevel(lv) - 1)) * 1000) / 1000;
};
/** Les niveaux de départ (tout au niveau 1). */
export const baseLevels = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 1]));
/** Les valeurs utilisées par les règles, pour des niveaux donnés (absents : niveau 1). */
export function turretStats(levels = {}) {
  const v = (k) => statValue(k, levels?.[k] ?? 1);
  const speed = v('speed'), head = (v('head') * Math.PI) / 180;
  return {
    range: v('range'), reloadMs: Math.round(v('reload') * 1000), speed, accel: speed / v('startup'),
    glide: speed / GLIDE_TIME, headMax: head, headK: HEAD_STIFFNESS * Math.sqrt(head / Math.PI),
    hp: v('hp'), damage: v('damage'), boost: v('boost'),
  };
}
export const GLIDE_TIME = 0.6;         // s : la glisse depuis la pleine vitesse quand on lâche les touches (le freinage s'y ajuste)
export const HEAD_STIFFNESS = 7;       // la tête : un ressort amorti (pulsation, rad/s) — elle rejoint la visée en ~0,6 s
export const SHOT_MIN = 4;             // m : le tir le plus court (hors du cercle de sélection de la tourelle)
export const START_ZONE_COUNT = 5;     // les zones de départ (et donc les joueurs, au plus)
export const START_ZONE_R = 6;         // m : le rayon d'une zone de départ
export const LEVEL_COUNTDOWN_MS = 5000; // ms : le décompte au début d'un niveau (ni conduite ni tir)
export const SHOT_BLAST = 1;           // m : le souffle d'un tir autour de l'impact (étape 660 : il doit atteindre le contour d'une mine)
export const TURRET_R = 2;             // m : la boule de la tourelle (army-models.js : TURRET_BALL_R 1,94)
/**
 * Étape 659 : la mine — ses PV, ses dégâts (en touchant une tourelle), sa vitesse. Étape 660 : `radius`, son contour (le corps et
 * ses six pattes : ~1,96 m au modèle) ; `touch`, la distance (centre à centre) où elle touche une tourelle.
 */
export const MINE = Object.freeze({ hp: 10, damage: 25, speedMult: 2, radius: 2, touch: 2 + TURRET_R });
/** Étape 660 : la distance (de l'impact au centre d'une mine) à laquelle un tir la touche. */
export const MINE_HIT = MINE.radius + SHOT_BLAST;
/** Les niveaux : leurs ennemis. */
export const LEVELS = Object.freeze([
  Object.freeze({ n: 1, mines: 10, boosts: 3 }), // (étape 662 : 3 mines lâchent un bonus de boost)
]);
export const BOOST_MULT = 2;           // le boost : la vitesse (et l'accélération) × 2
export const BOOST_TAP_S = 0.3;        // s : un appui bref donne au moins ce boost
export const PICKUP_R = 2.6;           // m : une tourelle ramasse un bonus à cette distance (centre à centre)
export const SEND_MS = 100;            // les positions sont transmises au plus 10 fois par seconde
// (Les valeurs au niveau 1.)
export const TURRET_SPEED = statValue('speed', 1);
export const TURRET_ACCEL = TURRET_SPEED / statValue('startup', 1);
export const HEAD_MAX_SPEED = (statValue('head', 1) * Math.PI) / 180;
export const SHOT_RANGE = statValue('range', 1);
export const RELOAD_MS = statValue('reload', 1) * 1000;
const BASE = turretStats();
const MAPS = new WeakMap(); // partie -> sa carte (gardée hors de l'état envoyé aux joueurs)

const round2 = (v) => Math.round(v * 100) / 100;
/** Le hasard d'une partie (mulberry32 sur game.rs : le même tirage pour la même graine — utile aux tests). */
const rand = (game) => {
  let t = (game.rs = (game.rs + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const pillageMap = (seed) => generateMap(seed, MAP_OPTIONS);
const mapOf = (game) => {
  if (!MAPS.has(game)) MAPS.set(game, pillageMap(game.seed));
  return MAPS.get(game);
};

/**
 * Un pas de conduite (étape 654 : avec inertie). `s` = { x, z, vx, vz } ; (mx, mz) : la direction voulue à l'écran (mz < 0 =
 * vers le haut ; 0, 0 : aucune touche). La vitesse rejoint la vitesse voulue (accélération limitée ; sans touche, la tourelle
 * glisse jusqu'à l'arrêt) ; elle glisse le long du vide (si le pas est bloqué, chaque axe seul ; l'axe bloqué perd sa vitesse).
 * Rend le nouvel état { x, z, vx, vz }.
 */
export function stepTurret(map, s, mx, mz, dt, st = BASE) {
  const { speed: TOP, accel, glide } = st;
  let { x, z, vx = 0, vz = 0 } = s;
  dt = Math.min(Math.max(dt, 0), 0.25);
  if (!dt) return { x, z, vx, vz };
  const len = Math.hypot(mx, mz);
  const wx = len ? (mx / len) * TOP : 0, wz = len ? (mz / len) * TOP : 0;
  const dx = wx - vx, dz = wz - vz, dv = Math.hypot(dx, dz), lim = (len ? accel : glide) * dt;
  if (dv <= lim) { vx = wx; vz = wz; } else { vx += (dx / dv) * lim; vz += (dz / dv) * lim; }
  const sp = Math.hypot(vx, vz);
  if (sp > TOP) { // (étape 662 : au-dessus de la vitesse de pointe — après un boost — elle ralentit en douceur)
    const prev = Math.hypot(s.vx ?? 0, s.vz ?? 0), cap = Math.max(TOP, prev - glide * dt);
    if (sp > cap) { vx *= cap / sp; vz *= cap / sp; }
  }
  if (sp < 0.02 && !len) return { x, z, vx: 0, vz: 0 };
  const n = Math.max(1, Math.ceil((sp * dt) / 0.5));
  for (let k = 0; k < n; k++) {
    const sx = (vx * dt) / n, sz = (vz * dt) / n;
    if (walkableAt(map, x + sx, z + sz)) { x += sx; z += sz; }
    else if (sx && walkableAt(map, x + sx, z)) { x += sx; vz = 0; }
    else if (sz && walkableAt(map, x, z + sz)) { z += sz; vx = 0; }
    else { vx = vz = 0; break; }
  }
  return { x, z, vx, vz };
}

/**
 * La tête de la tourelle (étape 654) : `h` = { a, w } (angle, vitesse de rotation) rejoint l'angle `target` comme un ressort
 * amorti (sans dépasser), à la vitesse de la tête au plus (`st` : turretStats). Rend { a, w }.
 */
export function turnHead(h, target, dt, st = BASE) {
  const { headK: K, headMax } = st;
  let { a, w = 0 } = h;
  dt = Math.min(Math.max(dt, 0), 0.1);
  const err = wrap(target - a);
  w += (K * K * err - 2 * K * w) * dt;
  w = Math.max(-headMax, Math.min(headMax, w));
  a = wrap(a + w * dt);
  return { a, w };
}

/**
 * Le point d'impact d'un tir depuis (x, z) dans la direction `aim` (rad, 0 = vers +z : l'orientation de la tête), à `dist` m
 * (entre SHOT_MIN et la portée `range`), ou au bord du vide s'il est plus près.
 */
export function shotImpact(map, x, z, aim, dist = SHOT_RANGE, range = SHOT_RANGE) {
  const max = shotDistance(dist, range), ux = Math.sin(aim), uz = Math.cos(aim);
  let d = 0;
  while (d < max) {
    const nd = Math.min(max, d + 0.5);
    if (!onIsland(map, x + ux * nd, z + uz * nd)) break;
    d = nd;
  }
  return [round2(x + ux * d), round2(z + uz * d)];
}

/** La distance d'un tir, ramenée entre SHOT_MIN et la portée. */
export const shotDistance = (dist, range = SHOT_RANGE) => Math.max(Math.min(SHOT_MIN, range), Math.min(range, Number.isFinite(dist) ? dist : range));

/**
 * Les START_ZONE_COUNT zones de départ d'une carte : sur des rayons régulièrement espacés depuis le centre (tournés selon la
 * graine), au bord de l'île, la zone entière sur la terre ferme. Rend [[x, z], …].
 */
export function startZones(map) {
  const out = [], a0 = ((map.seed % 997) / 997) * Math.PI * 2;
  const inside = (x, z, r) => { for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; if (!walkableAt(map, x + Math.sin(a) * r, z + Math.cos(a) * r)) return false; } return walkableAt(map, x, z); };
  for (let i = 0; i < START_ZONE_COUNT; i++) {
    const a = a0 + (i / START_ZONE_COUNT) * Math.PI * 2, ux = Math.sin(a), uz = Math.cos(a);
    let edge = 0;
    while (edge < 400 && onIsland(map, ux * (edge + 0.5), uz * (edge + 0.5))) edge += 0.5;
    let r = edge - START_ZONE_R - 3;
    while (r > 0 && !inside(ux * r, uz * r, START_ZONE_R + 1)) r -= 1;
    out.push([round2(ux * Math.max(0, r)), round2(uz * Math.max(0, r))]);
  }
  return out;
}

/** Ce point est-il dans une zone de départ (d'un joueur présent) ? Aucun ennemi ne doit y apparaître. */
export const inStartZone = (game, x, z, margin = 0) => (game.starts ?? []).some((s) => Math.hypot(x - s.x, z - s.z) <= START_ZONE_R + margin);

/** L'état de départ : la graine de la carte, et une tourelle par joueur, sur un point de départ (selon sa couleur ou sa place). */
export function newGame(players, now, seed = randomInt(2 ** 31)) {
  const map = pillageMap(seed);
  const zones = startZones(map);
  const spawns = {}, armies = [], starts = [];
  const used = new Set();
  players.slice(0, START_ZONE_COUNT).forEach((p, i) => {
    let k = (p.color ?? p.slot ?? i) % START_ZONE_COUNT;
    while (used.has(k)) k = (k + 1) % START_ZONE_COUNT;
    used.add(k);
    spawns[p.id] = p.color !== null && p.color !== undefined ? p.color + 1 : p.slot !== null && p.slot !== undefined ? p.slot + 1 : i + 1; // (la couleur du joueur)
    const [x, z] = zones[k];
    starts.push({ owner: p.id, x, z });
    const aim = Math.atan2(-x, -z); // (la tête tournée vers le centre de l'île)
    const stats = baseLevels(), hp = turretStats(stats).hp;
    armies.push({ id: i + 1, owner: p.id, kind: 'turret', level: 1, stats, hp, maxHp: hp, boost: 0, boostMax: 0, x, z, aim: round2(aim), path: [], at: now });
  });
  const game = { pillage: true, seed: map.seed, rs: (map.seed ^ 0x2545f491) | 0, spawns, startAt: now, armies, starts, mines: [], nextMineId: 1001, pickups: [], nextPickupId: 1 };
  MAPS.set(game, map);
  startLevel(game, 1, now);
  return game;
}

/**
 * Étape 659 : un niveau commence — le décompte, les tourelles remises à neuf, et ses ennemis placés au hasard (sur la terre
 * ferme, hors des zones de départ, écartés les uns des autres) ; ils partent à la fin du décompte.
 */
export function startLevel(game, n, now) {
  const def = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, n - 1))], map = mapOf(game);
  Object.assign(game, { level: n, levelFrom: now, levelAt: now + LEVEL_COUNTDOWN_MS, mines: [], pickups: [] });
  for (const t of game.armies) { const st = turretStats(t.stats); t.hp = t.maxHp = st.hp; t.boost = t.boostMax = st.boost; } // (étape 662 : la réserve de boost pleine)
  const R = MAP_OPTIONS.radius * 1.4, speed = TURRET_SPEED * MINE.speedMult;
  for (let tries = 0; game.mines.length < def.mines && tries < 4000; tries++) {
    const x = (rand(game) * 2 - 1) * R, z = (rand(game) * 2 - 1) * R;
    if (!walkableAt(map, x, z) || inStartZone(game, x, z, 6)) continue;
    if (game.mines.some((m) => Math.hypot(m.x - x, m.z - z) < 8)) continue;
    const m = { id: game.nextMineId++, kind: 'mine', owner: 'enemy', dark: true, hp: MINE.hp, maxHp: MINE.hp, x: round2(x), z: round2(z), path: [], at: game.levelAt, speed };
    const q = waypoint(game, map, m.x, m.z);
    if (q) m.path = [q];
    game.mines.push(m);
  }
  const carriers = [...game.mines]; // (étape 662 : les porteurs de bonus de boost, au hasard)
  for (let k = 0; k < Math.min(def.boosts ?? 0, carriers.length); k++) carriers.splice(Math.floor(rand(game) * carriers.length), 1)[0].drop = 'boost';
  const count = game.mines.length; // (étape 661 : l'heure où chacun apparaît, un par un jusqu'à la fin du décompte)
  game.mines.forEach((m, i) => { m.spawnAt = Math.round(game.levelFrom + ((i + 1) / (count + 1)) * LEVEL_COUNTDOWN_MS); });
  game.dirty = true;
}

/** Étape 662 : les valeurs des règles pendant un boost (vitesse et accélération × BOOST_MULT). */
export const boosted = (st) => ({ ...st, speed: st.speed * BOOST_MULT, accel: st.accel * BOOST_MULT, glide: (st.speed * BOOST_MULT) / GLIDE_TIME });

/** Étape 662 : une mine meurt en (x, z) : son bonus, s'il en porte un, tombe là (rendu, ou null). */
function dropOf(game, m, x, z) {
  if (!m.drop) return null;
  const d = { id: game.nextPickupId++, kind: m.drop, x: round2(x), z: round2(z) };
  game.pickups.push(d);
  return d;
}

/** Étape 662 : la tourelle `t` ramasse les bonus à sa portée — rend les événements. */
function collect(game, t, now) {
  const events = [];
  for (const d of [...(game.pickups ?? [])]) {
    if (Math.hypot(d.x - t.x, d.z - t.z) > PICKUP_R) continue;
    game.pickups = game.pickups.filter((q) => q !== d);
    if (d.kind === 'boost') t.boost = t.boostMax;
    events.push({ type: 'pickup', id: d.id, kind: d.kind, by: t.id, owner: t.owner, boost: round2(t.boost), serverTime: now });
    game.dirty = true;
  }
  return events;
}

/** Où est une mine à l'heure `now` (en ligne droite vers path[0], partie à `at`) : { x, z, arrived, end } (end : l'heure d'arrivée). */
export function minePos(m, now) {
  const q = m.path?.[0];
  if (!q) return { x: m.x, z: m.z, arrived: true, end: m.at };
  const len = Math.hypot(q[0] - m.x, q[1] - m.z), end = m.at + (len / m.speed) * 1000;
  if (now >= end || len < 1e-6) return { x: q[0], z: q[1], arrived: true, end };
  const k = Math.max(0, now - m.at) / (end - m.at);
  return { x: m.x + (q[0] - m.x) * k, z: m.z + (q[1] - m.z) * k, arrived: false, end };
}

/** Le prochain point d'une mine : au hasard, à 10–35 m, le trajet entier sur la terre ferme et hors des zones de départ. */
function waypoint(game, map, x, z) {
  for (let k = 0; k < 40; k++) {
    const a = rand(game) * Math.PI * 2, d = 10 + rand(game) * 25;
    const qx = x + Math.sin(a) * d, qz = z + Math.cos(a) * d;
    let ok = true;
    for (let s = 1; s <= Math.ceil(d) && ok; s++) {
      const px = x + (qx - x) * (s / Math.ceil(d)), pz = z + (qz - z) * (s / Math.ceil(d));
      if (!walkableAt(map, px, pz) || inStartZone(game, px, pz, 2)) ok = false;
    }
    if (ok) return [round2(qx), round2(qz)];
  }
  return null;
}

/**
 * Le pas des ennemis (appelé par le serveur 20 fois par seconde) : les mines arrivées repartent ailleurs ; une mine qui touche
 * une tourelle explose. Rend les événements à envoyer à tous.
 */
export function step(game, now) {
  const events = [];
  if (game.over || !game.mines?.length || now < (game.levelAt ?? 0)) return events;
  const map = mapOf(game);
  for (const m of [...game.mines]) {
    let p = minePos(m, now);
    for (let guard = 0; p.arrived && guard < 4; guard++) { // (arrivée : elle repart de là, à l'heure où elle y est arrivée)
      const at = m.path?.length ? Math.min(now, p.end) : now;
      Object.assign(m, { x: round2(p.x), z: round2(p.z), at, path: [] });
      const q = waypoint(game, map, m.x, m.z);
      if (q) m.path = [q];
      game.dirty = true;
      if (!q) break;
      p = minePos(m, now);
    }
    const t = game.armies.find((a) => a.kind === 'turret' && Math.hypot(a.x - p.x, a.z - p.z) <= MINE.touch);
    if (!t) continue;
    game.mines = game.mines.filter((o) => o !== m);
    t.hp = Math.max(0, t.hp - MINE.damage);
    const drop = dropOf(game, m, p.x, p.z);
    events.push({ type: 'mine_boom', id: m.id, x: round2(p.x), z: round2(p.z), target: t.id, hp: t.hp, ...(drop && { drop }), serverTime: now });
    if (t.hp <= 0) {
      game.armies = game.armies.filter((a) => a !== t);
      events.push({ type: 'turret_down', id: t.id, owner: t.owner, x: t.x, z: t.z, serverTime: now });
      const over = checkOver(game, now);
      if (over) { events.push(over); break; }
    }
    game.dirty = true;
  }
  if (!game.over) for (const t of game.armies) events.push(...collect(game, t, now)); // (étape 662 : un bonus tombé sous une tourelle)
  return events;
}

/** Ma tourelle a bougé (ou tourné la tête) : msg = { x, z, aim }. Refusé (avec la bonne position) si c'est impossible. */
export function drive(game, playerId, msg, now) {
  const { x, z, aim } = msg ?? {};
  if (![x, z, aim].every((v) => typeof v === 'number' && Number.isFinite(v)) || Math.abs(x) > 1000 || Math.abs(z) > 1000) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t || game.over) return fail('bad_phase', { silent: true });
  if (now < (game.levelAt ?? 0) && (t.x !== x || t.z !== z)) return fail('countdown', { silent: true, fix: { id: t.id, x: t.x, z: t.z } }); // (le décompte : pas encore)
  // (étape 662 : le boost — la réserve se vide du temps écoulé depuis le message précédent ; la vitesse permise double, et le
  // reste un instant après, le temps que la tourelle ralentisse)
  const since = Math.min(500, Math.max(0, now - (t.drivenAt ?? now))) / 1000;
  t.drivenAt = now;
  if (msg.boost === true && t.boost > 0) { t.boost = Math.max(0, t.boost - since); t.boostedAt = now; }
  const mult = now - (t.boostedAt ?? -Infinity) < 1500 ? BOOST_MULT : 1;
  const reach = turretStats(t.stats).speed * mult * Math.max(0, now - (t.movedAt ?? t.at)) / 1000 * 1.5 + 2; // (de la marge : le réseau groupe parfois deux messages)
  if (Math.hypot(x - t.x, z - t.z) > reach || !walkableAt(mapOf(game), x, z)) return fail('bad_position', { silent: true, fix: { id: t.id, x: t.x, z: t.z } });
  if (t.x !== x || t.z !== z) t.movedAt = now;
  t.x = round2(x);
  t.z = round2(z);
  t.aim = round2(aim);
  game.dirty = true;
  return { ok: true, events: collect(game, t, now) };
}

/**
 * Ma tourelle tire droit devant ses canons (msg.aim : l'orientation de sa tête), à msg.dist m (étape 656 : le cercle de visée,
 * ramené entre SHOT_MIN et sa portée ; absent : à portée) : le tir (pour tous), ou un refus (encore en recharge).
 */
export function fire(game, playerId, msg, now) {
  const aim = msg?.aim;
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t || game.over) return fail('bad_phase', { silent: true });
  if (now < (game.levelAt ?? 0)) return fail('countdown', { silent: true });
  const st = turretStats(t.stats);
  if (now - (t.shotAt ?? -Infinity) < st.reloadMs * 0.9) return fail('reloading', { silent: true }); // (un peu de marge pour le réseau)
  t.shotAt = now;
  t.aim = round2(aim);
  const [tx, tz] = shotImpact(mapOf(game), t.x, t.z, aim, typeof msg.dist === 'number' ? msg.dist : st.range, st.range);
  const hits = [], drops = []; // (étape 659 : les mines dans le souffle ; étape 662 : les bonus qu'elles lâchent)
  for (const m of [...(game.mines ?? [])]) {
    const p = minePos(m, now);
    if (Math.hypot(p.x - tx, p.z - tz) > MINE_HIT) continue;
    m.hp = Math.max(0, m.hp - st.damage);
    hits.push({ id: m.id, x: round2(p.x), z: round2(p.z), hp: m.hp });
    if (m.hp <= 0) { game.mines = game.mines.filter((o) => o !== m); const d = dropOf(game, m, p.x, p.z); if (d) drops.push(d); }
  }
  game.dirty = true;
  return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: round2(aim), tx, tz, hits, drops, serverTime: now } };
}

/**
 * Étape 660 : plus aucune tourelle debout → la FIN DE PARTIE (une fois) : rend le message pour tous, sinon null. Les mines
 * s'arrêtent d'exploser ; plus de conduite ni de tir.
 */
export function checkOver(game, now) {
  if (game.over || game.armies.some((a) => a.kind === 'turret')) return null;
  game.over = { reason: 'defeat', level: game.level, durationMs: Math.max(0, now - (game.startAt ?? now)) };
  return { type: 'game_over', ...game.over, serverTime: now };
}

/** Un joueur quitte la partie : sa tourelle disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
  game.starts = (game.starts ?? []).filter((s) => s.owner !== playerId); // (sa zone de départ disparaît)
}

/** Le message envoyé à tous : les tourelles (positions, têtes). */
export const armiesMessage = (game, now) => ({
  type: 'turrets',
  armies: game.armies.map(({ id, owner, kind, level, stats, hp, maxHp, boost, boostMax, x, z, aim }) => ({ id, owner, kind, level, stats, hp, maxHp, boost: round2(boost ?? 0), boostMax, x, z, aim, path: [], at: now })),
  pickups: game.pickups ?? [], // (étape 662)
  mines: (game.mines ?? []).map(({ id, kind, owner, dark, hp, maxHp, x, z, path, at, speed, spawnAt }) => ({ id, kind, owner, dark, hp, maxHp, x, z, path, at, speed, spawnAt })), // (étape 659)
  starts: game.starts ?? [], level: game.level, levelFrom: game.levelFrom, levelAt: game.levelAt, serverTime: now,
});
