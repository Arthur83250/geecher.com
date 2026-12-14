'use strict';

// Étape 384 : chacun choisit sa couleur dans le salon (une par joueur) ; la partie l'utilise.
// Usage : node test/colors.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false, instantBuilds: true, boulders: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();

  await step('chacun reçoit une couleur libre (celle de sa place)', () => {
    assert.deepEqual([pa.color, pb.color], [0, 1]);
    assert.equal(pa.toPublic().color, 0);
  });

  await step('choisir une couleur libre ; une couleur prise est refusée', () => {
    assert.ok(manager.setColor(room, pb, { color: 10 }).ok, 'une des nouvelles couleurs (étape 385)');
    assert.ok(manager.setColor(room, pb, { color: 4 }).ok);
    assert.equal(pb.color, 4);
    assert.equal(manager.setColor(room, pb, { color: 0 }).code, 'color_taken');
    assert.equal(manager.setColor(room, pb, { color: 12 }).code, 'bad_message', 'étape 385 : 12 couleurs (0 à 11)');
    assert.equal(manager.setColor(room, pb, { playerId: pa.id, color: 2 }).code, 'not_allowed_color', 'pas celle d\'un autre joueur');
    assert.ok(b.sent.some((m) => m.type === 'player_updated' && m.player.id === pb.id && m.player.color === 4));
  });

  await step('l\'hôte choisit celle d\'une IA ; une IA ajoutée prend une couleur libre', () => {
    assert.ok(manager.setSlot(room, pa, { slot: 2, value: 'easy' }).ok);
    const bot = [...room.players.values()].find((p) => p.bot);
    assert.ok(![0, 4].includes(bot.color));
    assert.ok(manager.setColor(room, pa, { playerId: bot.id, color: 5 }).ok);
    assert.equal(manager.setColor(room, pb, { playerId: bot.id, color: 3 }).code, 'not_allowed_color');
    room.players.delete(bot.id);
  });

  await step('la partie utilise la couleur choisie', async () => {
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(200);
    assert.deepEqual([room.game.spawns[pa.id], room.game.spawns[pb.id]], [1, 5]);
    assert.equal(manager.setColor(room, pb, { color: 2 }).code, 'bad_phase', 'plus de changement en partie');
  });

  console.log(`colors : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
