'use strict';

// Étape 272 : la caserne obscure et les armées obscures — comme les casernes et les armées, + des cristaux ; PV × 1,5, dégâts
// × 1,25, vitesse × 1,2 ; insensibles aux météorites et au tonnerre ; leur vision n'est pas réduite par l'Éclipse totale.
// Usage : node test/dark-army.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const D = zones.DARK_ARMY;

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  game.noCycle = true;
  let t = game.startAt + 1000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id];
  Object.assign(ea, { at: t, workers: 500, ccLevel: 5, stock: { wood: 1e5, coal: 1e5, oil: 1e5, uranium: 1e5, crystal: 0 } });
  for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
  const A = game.zones[pa.id];
  const normal = giveBarracks(game, pa.id);

  let darkB = null;
  await step('caserne obscure : il faut des cristaux en plus ; comptée à part des casernes', () => {
    const tryAt = () => { let res = null; for (let k = 0; k < 60 && !res?.ok; k++) { res = manager.buildBarracks(room, pa, { x: A[0] + Math.cos(k / 7.6) * 22, z: A[1] + Math.sin(k / 7.6) * 22, dark: true }, t); if (res.code === 'not_enough_resources') return res; } return res; };
    assert.equal(tryAt().code, 'not_enough_resources', 'sans cristaux : refusée');
    ea.stock.crystal = 50;
    { const e = ea; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; }
    const wood0 = ea.stock.wood, res = tryAt();
    assert.ok(res?.ok, 'posée');
    darkB = game.towers.find((q) => q.id === res.id);
    assert.ok(darkB.dark && zones.isDarkBarracks(darkB) && zones.isBarracks(darkB));
    assert.equal(50 - ea.stock.crystal, D.barracksCost.crystal, `${D.barracksCost.crystal} cristaux`);
    assert.equal(wood0 - ea.stock.wood, D.barracksCost.wood, `${D.barracksCost.wood} bois`);
    const second = tryAt(); // (étape 374 : deux casernes obscures au plus)
    assert.ok(second?.ok, 'une deuxième caserne obscure');
    assert.equal(tryAt().code, 'barracks_limit', 'pas de troisième caserne obscure');
    game.towers = game.towers.filter((q) => q.id !== second.id); if (game.hp.towers) delete game.hp.towers[second.id]; // (la suite du test : une seule)
    tick(1);
    assert.ok(!darkB.buildUntil && !darkB.awaiting, 'finie');
  });

  let dark = null;
  await step('armée obscure : même prix + 1 cristal ; PV × 1,5, vitesse × 1,2 ; comptée à part', () => {
    const c0 = ea.stock.crystal;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'infantry', barracks: darkB.id }).ok);
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'infantry', barracks: normal.id }).ok);
    tick(1);
    dark = game.armies.find((q) => q.owner === pa.id && q.kind === 'infantry' && q.dark);
    const plain = game.armies.find((q) => q.owner === pa.id && q.kind === 'infantry' && !q.dark);
    assert.ok(dark && plain);
    assert.equal(c0 - ea.stock.crystal, zones.darkArmyCrystals('infantry'), '1 cristal');
    assert.equal(dark.hp, Math.round(plain.hp * D.hp), 'PV × 1,5');
    assert.ok(Math.abs(dark.speed - plain.speed * D.speed) < 1e-9, 'vitesse × 1,2');
    // (étape 277 : 2 guerriers obscurs, comme les guerriers ; la tourelle 10 cristaux, le géant 20 ; 5 mines)
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'infantry', barracks: darkB.id }).ok);
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'infantry', barracks: darkB.id }).code, 'army_limit');
    for (const [kind, c] of [['turret', 10], ['troll', 20]]) {
      const c1 = ea.stock.crystal;
      assert.ok(manager.buildArmy(room, pa, t, { kind, barracks: darkB.id }).ok, kind);
      assert.equal(c1 - ea.stock.crystal, c, `${kind} : ${c} cristaux`);
    }
    for (let k = 0; k < 5; k++) assert.ok(manager.buildArmy(room, pa, t, { kind: 'mine', barracks: darkB.id }).ok, `mine ${k + 1}`);
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'mine', barracks: darkB.id }).code, 'army_limit', '5 mines obscures');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'infantry', barracks: normal.id }).ok, true, 'les guerriers normaux : leur propre compte (le 2e)');
    tick(1);
    game.armies = game.armies.filter((q) => q === dark || q.owner !== pa.id || !q.kind || q.kind !== 'infantry' || !q.dark || q === dark);
  });

  await step('soldats obscurs : + 1 cristal chacun, 1,5 fois plus de PV, ils vont aux armées obscures', () => {
    const c0 = ea.stock.crystal, men0 = dark.men, hp0 = dark.hp;
    Object.assign(dark, { x: darkB.x + 4, z: darkB.z, path: null, at: t });
    assert.ok(manager.recruit(room, pa, { id: dark.id, qty: 3 }, t).ok);
    assert.equal(c0 - ea.stock.crystal, 3 * D.soldierCrystals, '3 cristaux');
    tick(2);
    assert.equal(dark.men, men0 + 3);
    assert.equal(dark.hp - hp0, 3 * zones.unitHp('infantry') * D.hp, 'PV × 1,5 par soldat');
    ea.stock.crystal = 0;
    assert.equal(manager.recruit(room, pa, { id: dark.id, qty: 1 }, t).code, 'not_enough_resources', 'sans cristal : refusé');
  });

  await step('immunité : météorites et tonnerre ne touchent pas les armées obscures', () => {
    game.teams[pa.id] = 'Valérion'; // (étape 279 : pas Akhenor — ses armées seraient soignées)
    const p = zones.armyPosAt(dark, t);
    const plain = game.armies.find((q) => q.owner === pa.id && q.kind === 'infantry' && !q.dark);
    Object.assign(plain, { x: p.x + 1, z: p.z, path: null, at: t });
    const hd = dark.hp, hp = plain.hp;
    game.impacts = [{ id: 1, kind: 'meteor', x: p.x, z: p.z, r: 8, dmg: 30, at: t + 100 }, { id: 2, kind: 'thunder', x: p.x, z: p.z, r: 8, dmg: 30, at: t + 100 }];
    tick(1);
    assert.equal(dark.hp, hd, 'obscure : intacte');
    assert.ok(plain.hp < hp, 'normale : touchée');
  });

  await step('éclipse : la vision des armées obscures n\'est pas réduite', () => {
    const r = () => { const c = zones.visionCircles(game, pa.id, t); const p = zones.armyPosAt(dark, t); return c.find(([x, z]) => Math.abs(x - p.x) < 1e-6 && Math.abs(z - p.z) < 1e-6)[2]; };
    const before = r();
    game.visionMult = 0.5;
    assert.equal(r(), before);
    delete game.visionMult;
  });

  await step('dégâts × 1,25', () => {
    assert.equal(zones.armyDamageMult(dark), D.damage);
    assert.equal(zones.armyDamageMult({ kind: 'infantry' }), 1);
  });

  console.log(`dark-army : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
