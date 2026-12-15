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
// Ce fichier est partagé avec le navigateur (copie : www/assets/js/engine/pillage.js).

import { generateMap, walkableAt, onIsland, SPAWN_COUNT } from '../biomes/abondance/map-gen.js';
import { randomInt } from './rand.js';

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
/** La carte du Grand Pillage (étape 654) : une île de ~140 m, sans eau ni hauteurs. */
export const MAP_OPTIONS = Object.freeze({ radius: 71, water: false, plateaus: false });
export const TURRET_SPEED = 9;         // m/s : la vitesse de pointe de la tourelle
export const TURRET_ACCEL = 20;        // m/s² : la mise en route (pleine vitesse en ~0,45 s)
export const TURRET_GLIDE = 13;        // m/s² : le freinage quand on lâche les touches (de pleine vitesse : ~0,7 s, ~3 m de glisse)
export const HEAD_STIFFNESS = 7;       // la tête : un ressort amorti (pulsation, rad/s) — elle rejoint la visée en ~0,6 s
export const HEAD_MAX_SPEED = Math.PI; // rad/s : la tête tourne d'un demi-tour par seconde au plus
export const SHOT_RANGE = 11.25;       // m : la portée d'un tir (étape 654 : 22,5 ; étape 655 : 11,25)
export const RELOAD_MS = 3000;         // ms : le temps de recharge entre deux tirs (étape 655)
export const SEND_MS = 100;            // les positions sont transmises au plus 10 fois par seconde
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
export function stepTurret(map, s, mx, mz, dt) {
  let { x, z, vx = 0, vz = 0 } = s;
  dt = Math.min(Math.max(dt, 0), 0.25);
  if (!dt) return { x, z, vx, vz };
  const len = Math.hypot(mx, mz);
  const wx = len ? (mx / len) * TURRET_SPEED : 0, wz = len ? (mz / len) * TURRET_SPEED : 0;
  const dx = wx - vx, dz = wz - vz, dv = Math.hypot(dx, dz), lim = (len ? TURRET_ACCEL : TURRET_GLIDE) * dt;
  if (dv <= lim) { vx = wx; vz = wz; } else { vx += (dx / dv) * lim; vz += (dz / dv) * lim; }
  const sp = Math.hypot(vx, vz);
  if (sp > TURRET_SPEED) { vx *= TURRET_SPEED / sp; vz *= TURRET_SPEED / sp; }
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
 * amorti (sans dépasser), à HEAD_MAX_SPEED au plus. Rend { a, w }.
 */
export function turnHead(h, target, dt) {
  let { a, w = 0 } = h;
  dt = Math.min(Math.max(dt, 0), 0.1);
  const err = wrap(target - a);
  w += (HEAD_STIFFNESS * HEAD_STIFFNESS * err - 2 * HEAD_STIFFNESS * w) * dt;
  w = Math.max(-HEAD_MAX_SPEED, Math.min(HEAD_MAX_SPEED, w));
  a = wrap(a + w * dt);
  return { a, w };
}

/**
 * Le point d'impact d'un tir depuis (x, z) dans la direction `aim` (rad, 0 = vers +z : l'orientation de la tête), à `dist` m
 * (au plus SHOT_RANGE), ou au bord du vide s'il est plus près.
 */
export function shotImpact(map, x, z, aim, dist = SHOT_RANGE) {
  const ux = Math.sin(aim), uz = Math.cos(aim), max = Math.max(0, Math.min(SHOT_RANGE, Number.isFinite(dist) ? dist : SHOT_RANGE));
  let d = 0;
  while (d < max) {
    const nd = Math.min(max, d + 0.5);
    if (!onIsland(map, x + ux * nd, z + uz * nd)) break;
    d = nd;
  }
  return [round2(x + ux * d), round2(z + uz * d)];
}

/** L'état de départ : la graine de la carte, et une tourelle par joueur, sur un point de départ (selon sa couleur ou sa place). */
export function newGame(players, now, seed = randomInt(2 ** 31)) {
  const map = pillageMap(seed);
  const spawns = {}, armies = [];
  const used = new Set();
  players.forEach((p, i) => {
    let k = (p.color ?? p.slot ?? i) % SPAWN_COUNT;
    while (used.has(k)) k = (k + 1) % SPAWN_COUNT;
    used.add(k);
    spawns[p.id] = p.color !== null && p.color !== undefined ? p.color + 1 : p.slot !== null && p.slot !== undefined ? p.slot + 1 : i + 1; // (la couleur du joueur)
    const [x, z] = map.SPAWNS[k];
    const aim = Math.atan2(-x, -z); // (la tête tournée vers le centre de l'île)
    armies.push({ id: i + 1, owner: p.id, kind: 'turret', level: 1, x, z, aim: round2(aim), path: [], at: now });
  });
  const game = { pillage: true, seed: map.seed, spawns, startAt: now, armies };
  MAPS.set(game, map);
  return game;
}

/** Ma tourelle a bougé (ou tourné la tête) : msg = { x, z, aim }. Refusé (avec la bonne position) si c'est impossible. */
export function drive(game, playerId, msg, now) {
  const { x, z, aim } = msg ?? {};
  if (![x, z, aim].every((v) => typeof v === 'number' && Number.isFinite(v)) || Math.abs(x) > 1000 || Math.abs(z) > 1000) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t) return fail('bad_phase', { silent: true });
  const reach = TURRET_SPEED * Math.max(0, now - (t.movedAt ?? t.at)) / 1000 * 1.5 + 2; // (de la marge : le réseau groupe parfois deux messages)
  if (Math.hypot(x - t.x, z - t.z) > reach || !walkableAt(mapOf(game), x, z)) return fail('bad_position', { silent: true, fix: { id: t.id, x: t.x, z: t.z } });
  if (t.x !== x || t.z !== z) t.movedAt = now;
  t.x = round2(x);
  t.z = round2(z);
  t.aim = round2(aim);
  game.dirty = true;
  return { ok: true };
}

/**
 * Ma tourelle tire droit devant ses canons (msg.aim : l'orientation de sa tête), à portée : le tir (pour tous), ou un refus
 * (encore en recharge).
 */
export function fire(game, playerId, msg, now) {
  const aim = msg?.aim;
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t) return fail('bad_phase', { silent: true });
  if (now - (t.shotAt ?? -Infinity) < RELOAD_MS * 0.9) return fail('reloading', { silent: true }); // (un peu de marge pour le réseau)
  t.shotAt = now;
  t.aim = round2(aim);
  const [tx, tz] = shotImpact(mapOf(game), t.x, t.z, aim);
  game.dirty = true;
  return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: round2(aim), tx, tz, serverTime: now } };
}

/** Un joueur quitte la partie : sa tourelle disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
}

/** Le message envoyé à tous : les tourelles (positions, têtes). */
export const armiesMessage = (game, now) => ({ type: 'turrets', armies: game.armies.map(({ id, owner, kind, level, x, z, aim }) => ({ id, owner, kind, level, x, z, aim, path: [], at: now })), serverTime: now });
