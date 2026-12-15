// Le Grand Pillage (étape 652) : les règles de la partie. Une carte générée (map-gen.js, à partir d'une graine tirée au
// lancement) et, pour chaque joueur, une TOURELLE MOBILE (étape 653) qu'il pilote au clavier (Z Q S D), dont il oriente la tête à
// la souris, et qui tire au clic gauche. Pas de phases (toujours le jour), pas d'économie. Les IA ont leur tourelle, immobile
// (leur cerveau viendra plus tard).
//
// La conduite : le navigateur du joueur déplace sa tourelle tout de suite (aucune attente) avec les mêmes règles qu'ici
// (`stepTurret`), et envoie sa position ~10 fois par seconde ; le serveur la VÉRIFIE (vitesse possible, terre ferme) avant de
// l'accepter et de la transmettre aux autres — sinon il renvoie au joueur la dernière position valable.
// Ce fichier est partagé avec le navigateur (copie : www/assets/js/engine/pillage.js).

import { generateMap, walkableAt, onIsland, SPAWN_COUNT } from '../biomes/abondance/map-gen.js';
import { randomInt } from './rand.js';

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
export const TURRET_SPEED = 9;         // m/s : la vitesse de la tourelle
export const SHOT_RANGE = 45;          // m : la portée d'un tir
export const SHOT_COOLDOWN_MS = 650;   // entre deux tirs
export const SHOT_SPEED = 70;          // m/s : le vol de l'obus (l'affichage)
export const SEND_MS = 100;            // les positions sont transmises au plus 10 fois par seconde
const MAPS = new WeakMap(); // partie -> sa carte (gardée hors de l'état envoyé aux joueurs)

const round2 = (v) => Math.round(v * 100) / 100;
const mapOf = (game) => {
  if (!MAPS.has(game)) MAPS.set(game, generateMap(game.seed));
  return MAPS.get(game);
};

/**
 * Un pas de conduite : la tourelle en (x, z) avance de `dt` s dans la direction (mx, mz) (écran : mz < 0 = vers le haut).
 * Elle glisse le long de l'eau, du vide et des hauteurs (si le pas complet est bloqué, elle essaie chaque axe seul). Rend [x, z].
 */
export function stepTurret(map, x, z, mx, mz, dt) {
  const len = Math.hypot(mx, mz);
  if (!len || !(dt > 0)) return [x, z];
  let dist = TURRET_SPEED * Math.min(dt, 0.25);
  const ux = mx / len, uz = mz / len;
  while (dist > 1e-6) {
    const s = Math.min(dist, 0.5);
    dist -= s;
    if (walkableAt(map, x + ux * s, z + uz * s)) { x += ux * s; z += uz * s; }
    else if (ux && walkableAt(map, x + ux * s, z)) x += ux * s;
    else if (uz && walkableAt(map, x, z + uz * s)) z += uz * s;
    else break;
  }
  return [x, z];
}

/** Le point d'impact d'un tir depuis (x, z) dans la direction `aim` (rad, 0 = vers +z) : à SHOT_RANGE m, ou au bord du vide. */
export function shotImpact(map, x, z, aim) {
  const ux = Math.sin(aim), uz = Math.cos(aim);
  let d = 0;
  while (d + 1 <= SHOT_RANGE && onIsland(map, x + ux * (d + 1), z + uz * (d + 1))) d += 1;
  return [round2(x + ux * d), round2(z + uz * d)];
}

/** L'état de départ : la graine de la carte, et une tourelle par joueur, sur un point de départ (selon sa couleur ou sa place). */
export function newGame(players, now, seed = randomInt(2 ** 31)) {
  const map = generateMap(seed);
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

/** Ma tourelle tire vers `aim` : le tir (pour tous), ou un refus (trop tôt). */
export function fire(game, playerId, msg, now) {
  const aim = msg?.aim;
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t) return fail('bad_phase', { silent: true });
  if (now - (t.shotAt ?? 0) < SHOT_COOLDOWN_MS * 0.85) return fail('too_soon', { silent: true }); // (un peu de marge pour le réseau)
  t.shotAt = now;
  t.aim = round2(aim);
  const [tx, tz] = shotImpact(mapOf(game), t.x, t.z, aim);
  game.dirty = true;
  return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: t.aim, tx, tz, serverTime: now } };
}

/** Un joueur quitte la partie : sa tourelle disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
}

/** Le message envoyé à tous : les tourelles (positions, têtes). */
export const armiesMessage = (game, now) => ({ type: 'turrets', armies: game.armies.map(({ id, owner, kind, level, x, z, aim }) => ({ id, owner, kind, level, x, z, aim, path: [], at: now })), serverTime: now });
