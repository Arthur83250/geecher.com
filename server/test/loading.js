'use strict';

// Compte à rebours du salon et écran de chargement (étape 182).
// Usage :  node test/loading.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, startCountdownMs: 300, waitLoading: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  manager.setSlot(room, pa, { slot: 3, value: 'easy' });

  await step('l\'hôte lance : compte à rebours pour tous ; le salon est figé ; l\'hôte peut annuler', async () => {
    assert.ok(manager.startGame(room, pa).ok);
    assert.ok(last(b, 'start_countdown')?.endsAt > Date.now());
    assert.equal(room.phase, 'lobby');
    assert.equal(manager.setTeam(room, pb, { team: 'Valérion' }).code, 'starting');
    assert.equal(manager.joinRoom(fakeWs(), room.code, 'Carl', undefined, 'abondance').code, 'in_progress');
    assert.ok(manager.startGame(room, pa).cancelled, 'relancer = annuler');
    assert.ok(last(b, 'start_cancelled'));
    await sleep(400);
    assert.equal(room.phase, 'lobby', 'annulé : rien ne démarre');
  });

  await step('à zéro : la partie est créée, écran de chargement (les IA sont prêtes, les joueurs pas encore)', async () => {
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(400);
    assert.equal(room.phase, 'playing');
    const gs = last(a, 'game_start');
    assert.ok(gs.loading, 'chargement annoncé');
    assert.equal(gs.loading.ready.length, 1, 'l\'IA');
    await sleep(200);
    assert.ok(!last(a, 'game_go'), 'on attend les joueurs');
  });

  await step('quand tous les joueurs ont chargé : départ commun', async () => {
    assert.ok(manager.loaded(room, pa).ok);
    assert.deepEqual(last(b, 'loading').ready.length, 2);
    assert.ok(!last(a, 'game_go'));
    assert.ok(manager.loaded(room, pb).ok);
    const go = last(a, 'game_go');
    assert.ok(go && go.startAt > Date.now(), 'départ dans un instant');
    assert.equal(room.game.startAt, go.startAt);
    assert.ok(Object.values(room.game.economy).every((e) => e.at === go.startAt));
    await sleep(1700);
    assert.ok(last(a, 'zones_final'), 'la partie a commencé');
  });

  console.log(`\n${n} vérifications réussies.`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
