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
  };
}
export const GLIDE_TIME = 0.6;         // s : la glisse depuis la pleine vitesse quand on lâche les touches (le freinage s'y ajuste)
export const HEAD_STIFFNESS = 7;       // la tête : un ressort amorti (pulsation, rad/s) — elle rejoint la visée en ~0,6 s
export const SHOT_MIN = 4;             // m : le tir le plus court (hors du cercle de sélection de la tourelle)
export const START_ZONE_COUNT = 5;     // les zones de départ (et donc les joueurs, au plus)
export const START_ZONE_R = 6;         // m : le rayon d'une zone de départ
export const LEVEL_COUNTDOWN_MS = 5000; // ms : le décompte au début d'un niveau (ni conduite ni tir)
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
  if (sp > TOP) { vx *= TOP / sp; vz *= TOP / sp; }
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
    armies.push({ id: i + 1, owner: p.id, kind: 'turret', level: 1, stats: baseLevels(), x, z, aim: round2(aim), path: [], at: now });
  });
  const game = { pillage: true, seed: map.seed, spawns, startAt: now, armies, starts, level: 1, levelFrom: now, levelAt: now + LEVEL_COUNTDOWN_MS };
  MAPS.set(game, map);
  return game;
}

/** Ma tourelle a bougé (ou tourné la tête) : msg = { x, z, aim }. Refusé (avec la bonne position) si c'est impossible. */
export function drive(game, playerId, msg, now) {
  const { x, z, aim } = msg ?? {};
  if (![x, z, aim].every((v) => typeof v === 'number' && Number.isFinite(v)) || Math.abs(x) > 1000 || Math.abs(z) > 1000) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t) return fail('bad_phase', { silent: true });
  if (now < (game.levelAt ?? 0) && (t.x !== x || t.z !== z)) return fail('countdown', { silent: true, fix: { id: t.id, x: t.x, z: t.z } }); // (le décompte : pas encore)
  const reach = turretStats(t.stats).speed * Math.max(0, now - (t.movedAt ?? t.at)) / 1000 * 1.5 + 2; // (de la marge : le réseau groupe parfois deux messages)
  if (Math.hypot(x - t.x, z - t.z) > reach || !walkableAt(mapOf(game), x, z)) return fail('bad_position', { silent: true, fix: { id: t.id, x: t.x, z: t.z } });
  if (t.x !== x || t.z !== z) t.movedAt = now;
  t.x = round2(x);
  t.z = round2(z);
  t.aim = round2(aim);
  game.dirty = true;
  return { ok: true };
}

/**
 * Ma tourelle tire droit devant ses canons (msg.aim : l'orientation de sa tête), à msg.dist m (étape 656 : le cercle de visée,
 * ramené entre SHOT_MIN et sa portée ; absent : à portée) : le tir (pour tous), ou un refus (encore en recharge).
 */
export function fire(game, playerId, msg, now) {
  const aim = msg?.aim;
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t) return fail('bad_phase', { silent: true });
  if (now < (game.levelAt ?? 0)) return fail('countdown', { silent: true });
  const st = turretStats(t.stats);
  if (now - (t.shotAt ?? -Infinity) < st.reloadMs * 0.9) return fail('reloading', { silent: true }); // (un peu de marge pour le réseau)
  t.shotAt = now;
  t.aim = round2(aim);
  const [tx, tz] = shotImpact(mapOf(game), t.x, t.z, aim, typeof msg.dist === 'number' ? msg.dist : st.range, st.range);
  game.dirty = true;
  return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: round2(aim), tx, tz, serverTime: now } };
}

/** Un joueur quitte la partie : sa tourelle disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
  game.starts = (game.starts ?? []).filter((s) => s.owner !== playerId); // (sa zone de départ disparaît)
}

/** Le message envoyé à tous : les tourelles (positions, têtes). */
export const armiesMessage = (game, now) => ({ type: 'turrets', armies: game.armies.map(({ id, owner, kind, level, stats, x, z, aim }) => ({ id, owner, kind, level, stats, x, z, aim, path: [], at: now })), starts: game.starts ?? [], serverTime: now });
