'use strict';

// Brouillard de guerre (étape 82) : chaque joueur ne reçoit que ce qu'il voit, et se souvient des bâtiments ennemis vus.
// Usage :  node test/fog.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const pathfind = require('../src/abondance/pathfind.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
function near(x, z, d) {
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2, p = [x + Math.cos(a) * d, z + Math.sin(a) * d];
    if (pathfind.isWalkable(p[0], p[1])) return p;
  }
  throw new Error('pas de place');
}

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true,  placeMs: 100, closeDelayMs: 150, fog: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);

  await step('au lancement : chacun ne connaît que son point de départ ; l\'économie des autres reste secrète', () => {
    const m = last(a, 'game_start');
    assert.deepEqual(Object.keys(m.zones), [pa.id]);
    assert.equal(m.fog, true);
    assert.equal(m.economy[pb.id].gold, undefined);
    assert.equal(m.economy[pb.id].stock, undefined);
    assert.ok(m.economy[pa.id].gold >= 0);
  });

  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  manager.combat(room, t);
  const A = game.zones[pa.id], B = game.zones[pb.id];

  await step('fin du placement : seulement mon centre (et ses points de vie)', () => {
    const m = last(b, 'zones_final');
    assert.deepEqual(Object.keys(m.zones), [pb.id]);
    assert.deepEqual(Object.keys(m.hp.centers), [pb.id]);
  });

  // Une armée de Bob, près de chez lui : Alice ne la voit pas
  const bArmy = { id: game.nextArmyId++, owner: pb.id, x: near(B[0], B[1], 12)[0], z: near(B[0], B[1], 12)[1], kind: 'infantry', men: 5, hp: 250, maxHp: 250, path: null, at: t, speed: zones.ARMY_SPEED };
  game.armies.push(bArmy);
  const aArmy = { id: game.nextArmyId++, owner: pa.id, x: near(A[0], A[1], 12)[0], z: near(A[0], A[1], 12)[1], kind: 'infantry', men: 5, hp: 250, maxHp: 250, path: null, at: t, speed: zones.ARMY_SPEED };
  game.armies.push(aArmy);
  t += 250; manager.tick(t);

  await step('les armées ennemies hors de vue ne sont pas envoyées ; les miennes, si', () => {
    const m = last(a, 'economy');
    assert.ok(m.armies.some((q) => q.id === aArmy.id));
    assert.ok(!m.armies.some((q) => q.id === bArmy.id));
    assert.deepEqual(Object.keys(m.zones), [pa.id]);
  });

  // Bob exploite une ressource à lui ; Alice va voir (son armée à côté du centre de Bob)
  const bRes = game.resources.findIndex((r) => r[0] === 'forest' && Math.hypot(r[1] - B[0], r[2] - B[1]) < zones.CENTER_ZONE_RADII[1]);
  assert.ok(manager.exploit(room, pb, { index: bRes }, t).ok);
  assert.equal(last(a, 'economy').exploited[bRes], undefined, 'pas vue');
  const mid = [(B[0] + game.resources[bRes][1]) / 2, (B[1] + game.resources[bRes][2]) / 2];
  [aArmy.x, aArmy.z] = near(mid[0], mid[1], 2);
  [bArmy.x, bArmy.z] = near(mid[0], mid[1], 8); // (l'armée de Bob, dans la vision de celle d'Alice)
  t += 250; manager.tick(t);

  await step('mon armée arrive chez l\'adversaire : je découvre son centre, ses exploitations et ses armées', () => {
    const m = last(a, 'economy');
    assert.deepEqual(m.zones[pb.id], B);
    assert.equal(m.hp.centers[pb.id], game.hp.centers[pb.id]);
    assert.equal(m.exploited[bRes], pb.id);
    assert.ok(m.armies.some((q) => q.id === bArmy.id));
    assert.equal(m.economy[pb.id].ccLevel, 1);
    assert.equal(m.economy[pb.id].gold, undefined);
  });

  // Alice repart ; pendant ce temps, l'exploitation de Bob est détruite et son centre perd des PV
  [aArmy.x, aArmy.z] = near(A[0], A[1], 12);
  t += 250; manager.tick(t);
  const seenHp = last(a, 'economy').hp.centers[pb.id];
  game.hp.centers[pb.id] -= 100;
  delete game.exploited[bRes]; delete game.hp.exploits[bRes];
  t += 250; manager.tick(t);

  await step('je repars : ses armées disparaissent, ses bâtiments restent tels que je les ai vus', () => {
    const m = last(a, 'economy');
    assert.ok(!m.armies.some((q) => q.id === bArmy.id));
    assert.deepEqual(m.zones[pb.id], B, 'son centre : toujours connu');
    assert.equal(m.hp.centers[pb.id], seenHp, 'ses PV : la dernière fois que je l\'ai vu');
    assert.equal(m.exploited[bRes], pb.id, 'son exploitation détruite : je ne le sais pas encore');
  });

  await step('reconnexion : la mémoire et la carte explorée sont renvoyées, rien de plus', () => {
    const msg = manager.welcome(room, pa);
    assert.equal(msg.game.fog, true);
    assert.equal(msg.game.damageLog, undefined);
    assert.deepEqual(Object.keys(msg.game.zones).sort(), [pa.id, pb.id].sort());
    assert.ok(!msg.game.armies.some((q) => q.id === bArmy.id));
    assert.ok(typeof msg.game.explored.bits === 'string' && msg.game.explored.nx > 0);
    const bytes = Buffer.from(msg.game.explored.bits, 'base64');
    const { ox, oz, nx, cell } = msg.game.explored;
    const bit = (x, z) => { const k = Math.floor((z - oz) / cell) * nx + Math.floor((x - ox) / cell); return (bytes[k >> 3] >> (k & 7)) & 1; };
    assert.equal(bit(A[0], A[1]), 1, 'chez moi : exploré');
    assert.equal(bit(B[0], B[1]), 1, 'chez lui : exploré (j\'y suis allé)');
    const C = zones.START_ANCHORS.find((q) => q.join() !== A.join() && q.join() !== B.join());
    assert.equal(bit(C[0], C[1]), 0, 'un autre emplacement : jamais vu');
  });

  // Alice revient : elle voit que l'exploitation a disparu, et les nouveaux PV
  [aArmy.x, aArmy.z] = near(mid[0], mid[1], 2);
  t += 250; manager.tick(t);
  await step('je reviens : ma carte se met à jour (exploitation détruite, nouveaux PV)', () => {
    const m = last(a, 'economy');
    assert.equal(m.exploited[bRes], undefined);
    assert.equal(m.hp.centers[pb.id], game.hp.centers[pb.id]);
    assert.ok(game.hp.centers[pb.id] < seenHp);
  });

  await step('explosions : seulement celles que je vois (et les miennes)', () => {
    const before = a.sent.length, beforeB = b.sent.length;
    const far = zones.START_ANCHORS.find((q) => q.join() !== A.join() && q.join() !== B.join());
    // un événement loin de tout le monde, appartenant à Bob : Bob le reçoit, Alice non
    game.armies = game.armies.filter((q) => q !== aArmy);
    manager.combat(room, t); // (rien à combattre)
    const send = (ev) => { for (const p of [pa, pb]) { const l = require('../src/fog.js').eventsFor(game, p.id, [ev], t); if (l.length) p.send({ type: 'destroyed', events: l }); } };
    send({ kind: 'army', x: far[0], z: far[1], owner: pb.id });
    assert.equal(a.sent.length, before);
    assert.equal(b.sent.length, beforeB + 1);
    send({ kind: 'nuke', x: far[0], z: far[1], owner: pb.id });
    assert.equal(a.sent.length, before + 1, 'un missile nucléaire : tout le monde le voit');
  });

  await step('partie finie : plus de brouillard, chacun voit tout', () => {
    game.over = { winnerId: pa.id, winnerName: 'Alice', durationMs: 1, closeAt: t + 1000 };
    t += 250; manager.tick(t);
    const m = last(a, 'economy');
    assert.equal(m.fog, false);
    assert.ok(m.armies.some((q) => q.id === bArmy.id));
    assert.deepEqual(Object.keys(m.zones).sort(), [pa.id, pb.id].sort());
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
