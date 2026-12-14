'use strict';

// Départ en pleine partie (étape 205) : tout ce qui appartient au joueur parti est détruit ; il compte comme éliminé (sans
// butin) ; s'il ne reste qu'une équipe, elle gagne. Même chose à la fin de la période de grâce d'un joueur déconnecté.
// Usage :  node test/leave.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, graceMs: 80, fog: false, instantBuilds: true, boulders: false });
  const a = fakeWs(), b = fakeWs(), c = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  const [pa, pb, pc] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  manager.tick(t);
  Object.assign(game.economy[pb.id], { at: t, stock: { ...game.economy[pb.id].stock, wood: 1e6 }, workers: 500 });
  giveBarracks(game, pb.id);
  assert.ok(manager.buildArmy(room, pb, t).ok);
  const B = game.zones[pb.id];
  const forest = game.resources.findIndex((r) => r && r[0] === 'forest' && Math.hypot(r[1] - B[0], r[2] - B[1]) < zones.CENTER_ZONE_RADII[1] - 4);
  assert.ok(manager.exploit(room, pb, { index: forest }, t).ok);
  for (let k = 0; k < 10; k++) { t += 200; manager.tick(t); }

  await step('Bob quitte la partie : son centre, ses exploitations, ses tours, ses armées et ses chantiers disparaissent', () => {
    assert.ok(game.armies.some((q) => q.owner === pb.id) && game.towers.some((q) => q.owner === pb.id) && game.exploited[forest] === pb.id);
    manager.leave(room, pb);
    assert.ok(game.eliminated.includes(pb.id), 'éliminé');
    assert.equal(game.hp.centers[pb.id], 0);
    assert.ok(!game.armies.some((q) => q.owner === pb.id), 'armées');
    assert.ok(!(game.towers ?? []).some((q) => q.owner === pb.id), 'tours et casernes');
    assert.ok(!Object.values(game.exploited).includes(pb.id), 'exploitations');
    assert.ok(!(game.builds ?? []).some((q) => q.owner === pb.id), 'chantiers');
    const ev = last(a, 'destroyed');
    assert.ok(ev && ev.events.some((e) => e.kind === 'center' && e.owner === pb.id && e.left && !e.loot), 'annoncé, sans butin');
    assert.ok(!game.over, 'Alice et Cleo jouent encore');
  });

  await step('Cleo se déconnecte et ne revient pas : la partie l\'attend (étape 259), puis Alice l\'exclut au bout d\'1 min : idem ; Alice, seule, gagne', async () => {
    manager.handleDisconnect(room, pc, pc.ws);
    await sleep(150);
    assert.ok(!game.eliminated.includes(pc.id) && game.pause?.system, 'en pause : on attend son retour');
    assert.ok(manager.kickDropped(room, pa, { playerId: pc.id }, Date.now() + 61000).ok);
    assert.ok(game.eliminated.includes(pc.id));
    assert.ok(game.over, 'partie gagnée');
    assert.equal(game.over.winnerId, pa.id);
    assert.ok(last(a, 'game_over'));
  });

  console.log(`\n${n} vérifications réussies.`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
