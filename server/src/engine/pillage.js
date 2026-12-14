// Le Grand Pillage (étape 652) : les règles de la partie. Pour l'instant : une carte générée (map-gen.js, à partir d'une
// graine tirée au lancement) et, pour chaque joueur, une armée de pilleurs qu'il dirige (clic droit). Pas de phases (toujours
// le jour), pas d'économie. Les IA ont leur armée, immobile (leur cerveau viendra plus tard).

import { generateMap, findPath, SPAWN_COUNT } from '../biomes/abondance/map-gen.js';
import { armyPosAt, armySpeedOf, unitHp } from '../biomes/abondance/zones.js';
import { randomInt } from './rand.js';

const fail = (code) => ({ ok: false, code });
export const RAIDERS_MEN = 10; // pilleurs par armée, au départ
const MAPS = new WeakMap(); // partie -> sa carte (gardée hors de l'état envoyé aux joueurs)

const round2 = (v) => Math.round(v * 100) / 100;
const mapOf = (game) => {
  if (!MAPS.has(game)) MAPS.set(game, generateMap(game.seed));
  return MAPS.get(game);
};

/** L'état de départ : la graine de la carte, et une armée par joueur, sur un point de départ (selon sa couleur ou sa place). */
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
    const hp = RAIDERS_MEN * unitHp('saboteur');
    armies.push({ id: i + 1, owner: p.id, kind: 'saboteur', men: RAIDERS_MEN, hp, maxHp: hp, x, z, path: [], at: now, speed: armySpeedOf('saboteur') });
  });
  const game = { pillage: true, seed: map.seed, spawns, startAt: now, armies };
  MAPS.set(game, map);
  return game;
}

/** Un joueur envoie son armée en (x, z) : elle y va par le chemin le plus court (sans traverser l'eau, le vide, les hauteurs). */
export function moveArmy(game, playerId, msg, now) {
  const { id, x, z } = msg ?? {};
  if (!Number.isInteger(id) || ![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
  const army = game.armies.find((a) => a.id === id);
  if (!army) return fail('bad_message');
  if (army.owner !== playerId) return fail('not_yours');
  const pos = armyPosAt(army, now);
  const path = findPath(mapOf(game), pos.x, pos.z, x, z);
  if (!path) return fail('no_path');
  army.x = round2(pos.x);
  army.z = round2(pos.z);
  army.path = path;
  army.at = now;
  return { ok: true };
}

/** Un joueur quitte la partie : son armée disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
}

/** Le message envoyé à tous quand les armées changent. */
export const armiesMessage = (game, now) => ({ type: 'raiders', armies: game.armies, serverTime: now });
