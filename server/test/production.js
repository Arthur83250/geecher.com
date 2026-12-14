'use strict';
// Étape 386 : chaque caserne produit pour elle-même (plus de production partagée, étape 342). Une file par TYPE d'unité dans
// chaque caserne : des types différents avancent en même temps ; le même type, l'un après l'autre. Deux casernes : chacune sa
// production. Les soldats (train) vont dans la réserve, sans limite.
const assert = require('node:assert');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const step = async (name, fn) => { await fn(); n++; console.log('  ok ', name); };
(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, placeMs: 50, closeDelayMs: 100, fog: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance'); const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa] = room.sortedPlayers(); manager.startGame(room, pa);
  await sleep(150);
  const game = room.game; let t = game.startAt + 1000;
  const ea = game.economy[pa.id]; Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e7 }, workers: 500, ccLevel: 5 });
  for (const k of Object.keys(ea.stock)) ea.stock[k] = 1e5;
  const tick = (sec) => { for (let k = 0; k < sec * 5; k++) { t += 200; manager.tick(t); } };
  const B = [giveBarracks(game, pa.id), giveBarracks(game, pa.id)];
  assert.equal(B.filter(Boolean).length, 2);
  const per = zones.buildMs('soldier:infantry'), sab = zones.buildMs('soldier:saboteur');
  const armyMs = (k) => zones.buildMs(`army:${k}`);
  await step('une caserne : 5 pilleurs, une tourelle et 15 guerriers commandés — tout avance en même temps', () => {
    assert.ok(manager.train(room, pa, { barracks: B[0].id, kind: 'saboteur', qty: 5 }, t).ok);
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'turret', barracks: B[0].id }).ok);
    assert.ok(manager.train(room, pa, { barracks: B[0].id, kind: 'infantry', qty: 15 }, t).ok);
    const jobs = game.builds.filter((q) => q.at === B[0].id);
    assert.equal(jobs.length, 3);
    assert.ok(jobs.every((q) => q.from === t), 'en parallèle');
    assert.equal(jobs.find((q) => q.armyKind === 'saboteur').until - t, sab);
    assert.equal(jobs.find((q) => q.armyKind === 'infantry').until - t, per);
  });
  await step('le même type dans la même caserne : il attend son tour (la file de ce type)', () => {
    assert.ok(manager.train(room, pa, { barracks: B[0].id, kind: 'infantry', qty: 5 }, t).ok);
    const inf = game.builds.filter((q) => q.kind === 'train' && q.armyKind === 'infantry');
    assert.equal(inf.length, 1); assert.equal(inf[0].count, 20, 'ajoutés à la file');
    game.armies = game.armies.filter((q) => !(q.owner === pa.id && q.kind === 'archer'));
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer', barracks: B[0].id }).ok);
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer', barracks: B[0].id }).ok);
    const ar = game.builds.filter((q) => q.kind === 'army' && q.ref === 'archer').sort((p, q) => p.from - q.from);
    assert.equal(ar[0].from, t); assert.equal(ar[1].from, t + armyMs('archer'), 'la 2e après la 1re');
  });
  await step('une deuxième caserne produit la même chose en parallèle, de son côté', () => {
    assert.ok(manager.train(room, pa, { barracks: B[1].id, kind: 'infantry', qty: 3 }, t).ok);
    const o = game.builds.find((q) => q.kind === 'train' && q.at === B[1].id);
    assert.ok(o && o.from === t && o.count === 3, 'sa propre file');
  });
  await step('les soldats vont dans la réserve, au-delà de ce que les armées peuvent porter', () => {
    assert.ok(manager.train(room, pa, { barracks: B[1].id, kind: 'saboteur', qty: 300 }, t).ok, 'pas de limite');
    const readyInf = () => game.towers.reduce((n, q) => n + (q.owner === pa.id ? q.ready?.infantry ?? 0 : 0), 0);
    const r0 = readyInf();
    tick(per / 1000 + 0.4);
    const gained = readyInf() - r0 + game.armies.filter((q) => q.owner === pa.id && q.kind === 'infantry').reduce((s, q) => s + q.men, 0);
    assert.ok(gained >= 2, `un guerrier par caserne (${gained})`);
  });
  await step('règles : pas de soldats pour la tourelle ; caserne d\'un autre : refusée', () => {
    assert.equal(manager.train(room, pa, { barracks: B[0].id, kind: 'turret', qty: 1 }, t).code, 'not_available');
    assert.equal(manager.train(room, pa, { barracks: 999999, kind: 'infantry', qty: 1 }, t).code, 'no_barracks');
    assert.equal(manager.train(room, pa, { barracks: B[0].id, kind: 'infantry', qty: 0 }, t).code, 'bad_message');
  });
  await step('étape 398 : les soldats prêts restent dans LEUR caserne', () => {
    assert.ok(B.some((q) => q.ready?.infantry > 0), 'dans la caserne');
    assert.ok(!(ea.ready?.infantry > 0), 'pas dans une réserve commune');
  });
  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
