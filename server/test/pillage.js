'use strict';

// Étape 288 : les PILLEURS (ex-saboteurs). Étape 381 : clic droit sur une EXPLOITATION ennemie, « Détourner » : au bout de 20 s
// à portée sans interruption, l'exploitation devient la leur ; interrompu, le minuteur repart de zéro.
// Usage : node test/pillage.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const pillageMsgs = (ws) => ws.sent.filter((m) => m.type === 'pillage');
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false, instantBuilds: true, boulders: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  game.noCycle = true;
  let t = game.startAt + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  manager.tick(t);
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 5000 }, workers: 300 }); for (const k of Object.keys(e.rates)) e.rates[k] = 0; e.ccLevel = 3; }
  Object.assign(eb.stock, { wood: 500, coal: 500, oil: 4, uranium: 0, crystal: 20 });
  Object.assign(ea.stock, { wood: 1000, coal: 1000, oil: 0, uranium: 0, crystal: 0 });
  giveBarracks(game, pa.id);
  { const r = manager.buildArmy(room, pa, t, { kind: 'saboteur' }); assert.ok(r.ok, JSON.stringify(r)); }
  const sab = game.armies.find((q) => q.owner === pa.id && q.kind === 'saboteur');
  sab.men = 10; sab.hp = sab.maxHp = 1e5;
  const cb = game.zones[pb.id];

  await step('les saboteurs s\'appellent les pilleurs ; plus de sabotage', () => {
    assert.equal(zones.ARMY_TYPES.saboteur.name, 'Pilleurs');
    assert.equal(manager.sabotage(room, pa, { id: sab.id }, t).code, 'not_available');
    assert.equal(zones.UPGRADES.sabotage, undefined);
  });

  // Bob exploite une forêt et une mine de charbon (instantBuilds : tout de suite)
  const near = (type) => game.resources.map((r, i) => [r, i]).filter(([r, i]) => r && r[0] === type && game.exploited[i] === undefined)
    .sort((u, v) => Math.hypot(u[0][1] - cb[0], u[0][2] - cb[1]) - Math.hypot(v[0][1] - cb[0], v[0][2] - cb[1]))[0][1];
  eb.zone.radius = 80; eb.zone.target = null; // (assez grande pour exploiter alentour)
  const forest = near('forest'), coal = near('coal');
  for (const i of [forest, coal]) { const r = manager.exploit(room, pb, { index: i }, t); assert.ok(r.ok, JSON.stringify(r)); }
  run(2);
  assert.ok(game.hp.exploits[forest] > 0 && game.hp.exploits[coal] > 0, 'exploitations bâties');
  assert.equal(eb.rates.wood, 1); assert.equal(eb.rates.coal, 1);
  const stockAt = (e, k) => e.stock[k] + (e.rates[k] ?? 0) * (t - e.at) / 1000; // (le stock n'est encaissé qu'à la demande)
  const at = (army, i) => { const [, x, z] = game.resources[i]; Object.assign(army, { x: x + 7, z, path: null, at: t }); };

  await step('« Piller » : seulement des pilleurs, seulement une exploitation ennemie (plus les centres)', () => {
    giveBarracks(game, pa.id);
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'infantry' }).ok);
    const inf = game.armies.find((q) => q.owner === pa.id && q.kind === 'infantry');
    assert.equal(manager.attack(room, pa, { id: inf.id, target: { kind: 'exploit', index: forest }, pillage: true }, t).code, 'bad_target');
    assert.equal(manager.attack(room, pa, { id: sab.id, target: { kind: 'center', id: pb.id }, pillage: true }, t).code, 'bad_target');
    game.armies = game.armies.filter((q) => q !== inf);
  });

  await step('« Détourner » la forêt de Bob : un minuteur de 20 s, rien ne change avant ; pas de dégâts', () => {
    at(sab, forest);
    const hp0 = game.hp.exploits[forest];
    assert.ok(manager.attack(room, pa, { id: sab.id, target: { kind: 'exploit', index: forest }, pillage: true }, t).ok);
    run(10);
    assert.equal(game.hp.exploits[forest], hp0, 'ils détournent, ils ne frappent pas');
    assert.equal(game.exploited[forest], pb.id, 'encore à Bob');
    assert.deepEqual([ea.rates.wood, eb.rates.wood], [0, 1]);
    const c = game.pillaged[forest];
    assert.ok(c && c.by === pa.id && c.until - c.since === zones.CAPTURE_MS, 'le minuteur');
    assert.equal(pillageMsgs(b).filter((m) => m.event === 'start').length, 1, 'Bob est prévenu, une fois');
    assert.equal(pillageMsgs(a).filter((m) => m.event === 'begin').length, 1);
    const fog = require('../src/engine/fog.js');
    assert.deepEqual(fog.viewFor(game, pb.id, t).captures[forest], [pa.id, c.since, c.until, sab.id], 'le minuteur, dans l\'état envoyé');
  });

  await step('il part avant la fin : le minuteur s\'arrête ; il revient : il repart de zéro', () => {
    const ca = game.zones[pa.id];
    assert.ok(manager.moveArmy(room, pa, { id: sab.id, x: (ca[0] + cb[0]) / 2, z: (ca[1] + cb[1]) / 2 }, t).ok);
    run(1);
    assert.ok(!game.pillaged?.[forest], 'arrêté');
    assert.ok(pillageMsgs(b).some((m) => m.event === 'stop') && pillageMsgs(a).some((m) => m.event === 'stop'));
    at(sab, forest);
    assert.ok(manager.attack(room, pa, { id: sab.id, target: { kind: 'exploit', index: forest }, pillage: true }, t).ok);
    run(2);
    assert.ok(game.pillaged[forest].until - t > zones.CAPTURE_MS - 3000, 'de zéro');
  });

  await step('20 s sans interruption : la forêt est à Alice (sa production avec), les pilleurs s\'arrêtent', () => {
    run(20);
    assert.equal(game.exploited[forest], pa.id);
    assert.deepEqual([ea.rates.wood, eb.rates.wood], [1, 0]);
    assert.ok(!game.pillaged?.[forest]);
    assert.equal(sab.target, null); assert.ok(!sab.pillage);
    assert.ok(pillageMsgs(b).some((m) => m.event === 'captured' && m.index === forest));
    assert.equal(eb.rates.coal, 1, 'son charbon, lui, reste à Bob');
  });

  await step('le pilleur détruit en cours de route : le minuteur s\'arrête, le charbon reste à Bob', () => {
    giveBarracks(game, pa.id);
    { const r = manager.buildArmy(room, pa, t, { kind: 'saboteur' }); assert.ok(r.ok, JSON.stringify(r)); }
    const sab2 = game.armies.find((q) => q.owner === pa.id && q.kind === 'saboteur' && q !== sab);
    game.armies = game.armies.filter((q) => q !== sab); // (sans ordre, ils attaqueraient d'eux-mêmes le charbon voisin)
    sab2.men = 10; sab2.hp = sab2.maxHp = 1e5;
    at(sab2, coal);
    assert.ok(manager.attack(room, pa, { id: sab2.id, target: { kind: 'exploit', index: coal }, pillage: true }, t).ok);
    run(10);
    assert.ok(game.pillaged[coal]);
    game.armies = game.armies.filter((q) => q !== sab2);
    run(15);
    assert.ok(!game.pillaged?.[coal]);
    assert.equal(game.exploited[coal], pb.id);
    assert.deepEqual([ea.rates.coal, eb.rates.coal], [0, 1]);
  });

  console.log(`pillage : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
