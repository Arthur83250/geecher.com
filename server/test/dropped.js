'use strict';

// Étape 259 : un joueur se déconnecte en pleine partie — pause pour tous, compte à rebours d'1 min, puis exclusion possible ;
// à son retour (ou une fois exclu), la partie reprend toute seule. Usage : node test/dropped.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); }, close() { ws.readyState = 3; } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false, graceMs: 50 });
  const a = fakeWs(), b = fakeWs(), c = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  const [pa, pb, pc] = room.sortedPlayers();
  pa.team = 'Valérion'; pb.team = 'Thibalde'; pc.team = 'Séléna';
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  game.startAt = Date.now() - 5000; // (la partie a commencé)

  await step('déconnexion en pleine partie : pause pour tous, annoncée avec le compte à rebours ; il n\'est pas retiré au bout de la période de grâce', async () => {
    manager.handleDisconnect(room, pb, b);
    assert.ok(game.pause?.system, 'pause « système »');
    const d = last(a, 'dropped');
    assert.equal(d.players.length, 1);
    assert.equal(d.players[0].id, pb.id);
    assert.equal(d.players[0].kickAt - d.players[0].at, 60000);
    await sleep(120);
    assert.ok(room.players.has(pb.id), 'toujours là (on l\'attend)');
    assert.equal(manager.resume(room, pa).code, 'player_dropped', 'pas de reprise à la main tant qu\'on l\'attend');
  });

  await step('il revient : la partie reprend toute seule', () => {
    const b2 = fakeWs();
    assert.ok(manager.joinRoom(b2, room.code, 'Bob', pb.token, 'abondance').ok);
    assert.equal(game.pause, null);
    assert.equal(last(a, 'dropped').players.length, 0);
    assert.ok(last(a, 'resumed'));
  });

  await step('exclusion : pas avant 1 min ; ensuite, il compte comme parti et la partie reprend', () => {
    manager.handleDisconnect(room, pc, c);
    assert.ok(game.pause?.system);
    assert.equal(manager.kickDropped(room, pa, { playerId: pc.id }).code, 'too_early');
    assert.equal(manager.kickDropped(room, pc, { playerId: pc.id }, Date.now() + 61000).code, 'not_allowed');
    assert.ok(manager.kickDropped(room, pa, { playerId: pc.id }, Date.now() + 61000).ok);
    assert.ok(!room.players.has(pc.id), 'retiré');
    assert.ok(game.eliminated.includes(pc.id), 'compte comme parti (éliminé)');
    assert.equal(game.pause, null, 'la partie reprend');
  });

  await step('une pause manuelle reste en place quand le déconnecté revient', () => {
    assert.ok(manager.pause(room, pa).ok);
    const b3 = fakeWs();
    manager.handleDisconnect(room, pb, room.players.get(pb.id).ws);
    assert.ok(!game.pause.system, 'la pause du joueur est gardée');
    manager.joinRoom(b3, room.code, 'Bob', pb.token, 'abondance');
    assert.ok(game.pause, 'toujours en pause (c\'est Alice qui l\'a mise)');
    assert.ok(manager.resume(room, pa).ok);
  });

  console.log(`dropped : ${n} étapes ok`);
  process.exit(0);
})();
