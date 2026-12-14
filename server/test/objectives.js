'use strict';

// Règles du jeu (clé, porte, sortie) testées directement sur le gestionnaire de salons,
// avec une horloge simulée : aucun réseau, aucune attente.  Usage : node test/objectives.js

const assert = require('node:assert/strict');
const maze = require('../src/engine/maze.js');
const { RoomManager } = require('../src/engine/rooms.js');

let passed = 0;
const step = (name, fn) => { fn(); passed++; console.log('  ok  ' + name); };

/** Fausse socket : mémorise ce qu'on lui envoie. */
function fakeWs() {
  return { readyState: 1, sent: [], send(data) { this.sent.push(JSON.parse(data)); }, close() {} };
}
const received = (ws, type) => ws.sent.filter((m) => m.type === type);

function newGame(n = 2) {
  const manager = new RoomManager({ batchEconomy: false, graceMs: 100000, emptyTtlMs: 100000 });
  const sockets = [];
  const first = fakeWs();
  const created = manager.createRoom(first, 'Alice');
  sockets.push(first);
  const players = [created.player];
  for (let i = 1; i < n; i++) {
    const ws = fakeWs();
    const joined = manager.joinRoom(ws, created.room.code, 'Joueur' + i);
    sockets.push(ws);
    players.push(joined.player);
  }
  const room = created.room;
  manager.startGame(room, players[0]);
  const level = maze.levelPositions(maze.generateLevel(room.game.seed));
  const t0 = room.game.startAt;
  return { manager, room, players, sockets, level, t0 };
}

/** Position de départ du joueur i. */
const spawnOf = (g, i) => g.level.spawns[g.room.game.spawns[g.players[i].id] - 1];

/**
 * Fait marcher le joueur i vers une cible en pas de 0,25 m toutes les 62 ms (4 m/s), horloge simulée.
 * Le serveur ne connaît pas les murs : le trajet est en ligne droite (il ne vérifie que la vitesse).
 * Retourne l'heure simulée atteinte.
 */
function walk(g, i, target, now) {
  const player = g.players[i];
  if (!player.state) {
    const s = spawnOf(g, i);
    assert.equal(g.manager.setState(g.room, player, { x: s.x, y: 0.02, z: s.z, yaw: 0 }, now), true);
  }
  let { x, z } = player.state;
  for (;;) {
    const dx = target.x - x;
    const dz = target.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6 || !g.room.game) break; // arrivé, ou partie terminée en route
    const stepLength = Math.min(0.25, d);
    x += (dx / d) * stepLength;
    z += (dz / d) * stepLength;
    now += 62;
    g.manager.setState(g.room, player, { x, y: 0.02, z, yaw: 0 }, now);
  }
  return now;
}

/** Pose un joueur quelque part sans passer par les règles (mise en place du test). */
function place(g, i, pos, now) {
  const p = g.players[i];
  p.state = { x: pos.x, y: 0.02, z: pos.z, yaw: 0 };
  p.lastStateAt = now;
  p.budget = 4;
}

const doorFront = (g, back = 2.5) => ({ // un point dans le couloir, devant la porte
  x: g.level.door.x - g.level.door.normal.x * back,
  z: g.level.door.z - g.level.door.normal.z * back,
});

step('démarrage : graine, niveau identique au navigateur, ni clé prise ni porte ouverte', () => {
  const g = newGame(2);
  assert.ok(g.room.game.seed > 0);
  assert.equal(g.room.game.keyBy, null);
  assert.equal(g.room.game.doorOpen, false);
  assert.deepEqual(g.level, maze.levelPositions(maze.generateLevel(g.room.game.seed)));
  const w = g.manager.welcome(g.room, g.players[1]);
  assert.equal(w.game.seed, g.room.game.seed);
  assert.equal(w.game.keyBy, null);
  assert.equal(w.game.level, undefined, 'le serveur n\'envoie pas ses positions internes');
});

step('chaque partie a sa propre graine (donc son propre labyrinthe)', () => {
  const seeds = new Set();
  for (let i = 0; i < 30; i++) seeds.add(newGame(1).room.game.seed);
  assert.ok(seeds.size >= 29);
  const g = newGame(1);
  const first = g.room.game.seed;
  g.manager.endGame(g.room, g.players[0]);
  g.manager.startGame(g.room, g.players[0]);
  assert.notEqual(g.room.game.seed, first);
});

step('première position loin du départ refusée (pas de téléportation sur la clé)', () => {
  const g = newGame(2);
  const a = g.players[0];
  assert.equal(g.manager.setState(g.room, a, { x: g.level.key.x, y: 0.02, z: g.level.key.z, yaw: 0 }, g.t0 + 5000), false);
  assert.equal(a.state, null);
  const s = spawnOf(g, 0);
  assert.equal(g.manager.setState(g.room, a, { x: s.x + 1, y: 0.02, z: s.z, yaw: 0 }, g.t0 + 5000), true);
});

step('marcher à 4 m/s jusqu\'à la clé la prend ; tout le monde est prévenu, une seule fois', () => {
  const g = newGame(2);
  let now = g.t0 + 100;
  now = walk(g, 0, { x: g.level.key.x - 3, z: g.level.key.z }, now);
  assert.equal(g.room.game.keyBy, null, 'à 3 m : pas encore');
  now = walk(g, 0, { x: g.level.key.x - 1.0, z: g.level.key.z }, now);
  assert.equal(g.room.game.keyBy, g.players[0].id);
  for (const ws of g.sockets) {
    const msgs = received(ws, 'key_taken');
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].playerId, g.players[0].id);
  }
  // le deuxième joueur passe aussi sur la clé : rien de plus
  walk(g, 1, { x: g.level.key.x, z: g.level.key.z }, g.t0 + 100);
  assert.equal(received(g.sockets[0], 'key_taken').length, 1);
  assert.equal(g.room.game.keyBy, g.players[0].id);
});

step('la clé n\'est pas prise avant la fin du compte à rebours', () => {
  const g = newGame(1);
  const s = spawnOf(g, 0);
  // même en position valide, rien ne compte avant startAt
  g.manager.setState(g.room, g.players[0], { x: s.x, y: 0.02, z: s.z, yaw: 0 }, g.t0 - 2000);
  g.room.level.key = { x: s.x, z: s.z }; // clé truquée posée sur le joueur
  g.manager.setState(g.room, g.players[0], { x: s.x + 0.1, y: 0.02, z: s.z, yaw: 0 }, g.t0 - 1900);
  assert.equal(g.room.game.keyBy, null);
  g.manager.setState(g.room, g.players[0], { x: s.x + 0.2, y: 0.02, z: s.z, yaw: 0 }, g.t0 + 10);
  assert.equal(g.room.game.keyBy, g.players[0].id);
});

step('sans la clé, s\'approcher de la porte ne l\'ouvre pas', () => {
  const g = newGame(1);
  place(g, 0, doorFront(g, 9), g.t0 + 100);
  walk(g, 0, doorFront(g, 1.5), g.t0 + 100);
  assert.equal(g.room.game.doorOpen, false);
  assert.equal(received(g.sockets[0], 'door_open').length, 0);
});

step('avec la clé (prise par un coéquipier), un autre joueur ouvre la porte en s\'approchant', () => {
  const g = newGame(2);
  g.room.game.keyBy = g.players[0].id; // la clé a été prise par Alice
  let now = g.t0 + 100;
  place(g, 1, doorFront(g, 9), now);
  now = walk(g, 1, doorFront(g, 6), now);
  assert.equal(g.room.game.doorOpen, false, 'à 6 m : trop loin');
  now = walk(g, 1, doorFront(g, 3), now);
  assert.equal(g.room.game.doorOpen, true);
  for (const ws of g.sockets) {
    const msgs = received(ws, 'door_open');
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].playerId, g.players[1].id);
  }
});

step('la porte ouverte : franchir son seuil termine la partie, gagnant et temps annoncés', () => {
  const g = newGame(2);
  g.room.game.keyBy = g.players[0].id;
  let now = g.t0 + 20000;
  place(g, 1, doorFront(g, 9), now);
  now = walk(g, 1, doorFront(g, 3), now);
  assert.equal(g.room.game.doorOpen, true);
  // juste devant le seuil : pas fini
  now = walk(g, 1, doorFront(g, 0.5), now);
  assert.ok(g.room.game, 'pas encore sorti');
  const beyond = { x: g.level.door.x + g.level.door.normal.x * 0.6, z: g.level.door.z + g.level.door.normal.z * 0.6 };
  now = walk(g, 1, beyond, now);
  assert.equal(g.room.game, null);
  assert.equal(g.room.phase, 'lobby');
  for (const ws of g.sockets) {
    const end = received(ws, 'game_end');
    assert.equal(end.length, 1);
    assert.equal(end[0].reason, 'exit');
    assert.equal(end[0].winnerId, g.players[1].id);
    assert.equal(end[0].winnerName, 'Joueur1');
    assert.ok(Math.abs(end[0].durationMs - (now - g.t0)) <= 70, `temps ${end[0].durationMs}`);
  }
});

step('porte fermée : même en se plaçant derrière, personne ne gagne', () => {
  const g = newGame(1);
  const beyond = { x: g.level.door.x + g.level.door.normal.x * 0.8, z: g.level.door.z + g.level.door.normal.z * 0.8 };
  const a = g.players[0];
  const s = spawnOf(g, 0);
  g.manager.setState(g.room, a, { x: s.x, y: 0.02, z: s.z, yaw: 0 }, g.t0 + 100);
  // un client truqué ne peut pas non plus s'y rendre : la vitesse est limitée
  assert.equal(g.manager.setState(g.room, a, { x: beyond.x, y: 0.02, z: beyond.z, yaw: 0 }, g.t0 + 200), false);
  assert.ok(g.room.game);
});

step('latéral : franchir à côté de la porte ne compte pas', () => {
  const g = newGame(1);
  g.room.game.keyBy = g.players[0].id; g.room.game.doorOpen = true;
  const d = g.level.door;
  place(g, 0, doorFront(g, 5), g.t0 + 100);
  const side = { x: d.x + d.normal.x * 0.6 + Math.abs(d.normal.z) * 2.2, z: d.z + d.normal.z * 0.6 + Math.abs(d.normal.x) * 2.2 };
  walk(g, 0, side, g.t0 + 100);
  assert.ok(g.room.game, 'sorti à côté de la porte : ignoré');
});

step('terminer la partie par l\'hôte : pas de gagnant ; plus de position acceptée', () => {
  const g = newGame(2);
  g.manager.endGame(g.room, g.players[0]);
  const end = received(g.sockets[1], 'game_end')[0];
  assert.equal(end.reason, 'host');
  assert.equal(end.winnerId, undefined);
  assert.equal(g.room.level, null);
  assert.equal(g.manager.setState(g.room, g.players[1], { x: 0, y: 0, z: 0, yaw: 0 }, g.t0), false);
});

step('reconnexion en cours de partie : la graine et l\'avancement sont renvoyés', () => {
  const g = newGame(2);
  g.room.game.keyBy = g.players[0].id; g.room.game.doorOpen = true;
  const ws = fakeWs();
  const back = g.manager.joinRoom(ws, g.room.code, undefined, g.players[1].token);
  assert.equal(back.reconnected, true);
  const w = g.manager.welcome(g.room, back.player);
  assert.deepEqual([w.game.seed, w.game.keyBy, w.game.doorOpen], [g.room.game.seed, g.players[0].id, true]);
});

console.log(`\n${passed} vérifications réussies.`);
process.exit(0);
