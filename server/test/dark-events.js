'use strict';

// Étape 264 : événements de l'Obscurité — Éclipse totale (vision ÷ 2) et Cristaux luminescents (un gisement émerge au centre,
// exploitable même dans l'Obscurité, où il produit). Usage : node test/dark-events.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const MIN = 60000;

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: true, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  pa.team = 'Valérion'; pb.team = 'Séléna';
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  let t = game.startAt + 2000;
  manager.tick(t);
  const lastEco = (ws) => ws.sent.filter((m) => m.type === 'economy').at(-1);

  await step('Éclipse totale : la vision de chacun divisée par deux, annoncée aux joueurs', () => {
    const before = zones.visionCircles(game, pa.id, t)[0][2];
    game.forceDarkEvent = 'eclipse';
    game.cycleFrom = t - 9 * MIN - 1000;
    t += 200; manager.tick(t); t += 200; manager.tick(t);
    assert.equal(game.darkEvent.kind, 'eclipse');
    assert.equal(game.visionMult, 0.5);
    assert.ok(Math.abs(zones.visionCircles(game, pa.id, t)[0][2] - before / 2) < 1e-6, 'vision du centre ÷ 2');
    assert.equal(lastEco(a).darkEvent, 'eclipse');
    game.cycleFrom = t - 13 * MIN - 1000; // (retour de l'Abondance)
    t += 200; manager.tick(t); t += 200; manager.tick(t);
    assert.equal(game.visionMult, undefined, 'vision normale');
    assert.equal(lastEco(a).darkEvent, null);
  });

  await step('Cristaux luminescents : un gisement émerge près du centre (20 s) ; exploitable dans l\'Obscurité (750 or, 200 bois, 25 ouvriers), il y produit', () => {
    game.forceDarkEvent = 'crystal';
    game.cycleFrom = t - 9 * MIN - 1000 - (13 * MIN); // (Obscurité du 2e tour)
    t += 200; manager.tick(t); t += 200; manager.tick(t);
    const i = game.resources.findIndex((r) => r && r[0] === 'crystal');
    assert.ok(i >= 0, 'le gisement est sur la carte');
    assert.ok(zones.DARK_EVENTS.crystal.spots.some(([x, z]) => x === game.resources[i][1] && z === game.resources[i][2]), 'à l\'un des 4 emplacements autour de Guerrion (étape 318)');
    assert.ok(a.sent.some((m) => m.type === 'resource_spawn' && m.index === i) && b.sent.some((m) => m.type === 'resource_spawn'), 'annoncé à tous');
    // (on donne à Alice ce qu'il faut, et une zone qui couvre le centre)
    const ea = game.economy[pa.id];
    Object.assign(ea, { workers: 30 }); { const e = ea; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; } ea.stock.wood = 1000; // (étape 500 : 950 bois — avant 750 or + 200 bois)
    game.zones[pa.id] = [game.resources[i][1] * 0.5, game.resources[i][2] * 0.5 + 10]; ea.zone = { radius: 30, at: t, from: 30, target: null, index: null }; // (étape 318 : près du gisement, où qu'il soit)
    assert.equal(manager.exploit(room, pa, { index: i }, t).code, 'emerging', 'pas pendant l\'émergence');
    t += 20500; manager.tick(t);
    const r = manager.exploit(room, pa, { index: i }, t);
    if (!r.ok) console.log(r);
    assert.ok(r.ok, 'exploitable en pleine Obscurité');
    assert.equal(ea.workers, 5); assert.ok(Math.abs(ea.stock.wood - 50) < 1e-6);
    assert.equal(zones.exploitHp('crystal'), 250);
    for (let k = 0; k < 400; k++) { t += 200; manager.tick(t); } // (le chantier, puis la production)
    assert.ok(zones.isDarkAt(game.cycleFrom, t), 'toujours l\'Obscurité');
    ea.stock.wood += 10; manager.buyWorker(room, pa, { qty: 1 }, t);
    assert.ok(ea.stock.crystal > 5, `des cristaux produits dans l'Obscurité (${ea.stock.crystal})`);
  });

  await step('Étape 265 : 20 s avant la fin de l\'Obscurité, le gisement s\'enfonce (son exploitation explose), puis disparaît', () => {
    const i = game.resources.findIndex((r) => r && r[0] === 'crystal');
    assert.equal(game.exploited[i], pa.id);
    const left = zones.cyclePhaseAt(t - game.cycleFrom).left;
    t += left - 15000; manager.tick(t);
    assert.equal(game.exploited[i], undefined, 'exploitation détruite');
    assert.equal(game.hp.exploits[i], undefined);
    assert.ok(a.sent.some((m) => m.type === 'resource_vanish' && m.index === i), 'annoncé');
    assert.ok(a.sent.some((m) => m.type === 'destroyed' && m.events?.some((e) => e.kind === 'exploit')), 'explosion annoncée');
    assert.equal(manager.exploit(room, pa, { index: i }, t).code, 'vanishing');
    t += 16000; manager.tick(t);
    assert.equal(game.resources[i], null, 'disparu à la fin de la phase');
    assert.ok(game.depleted.includes(i));
    assert.equal(game.crystal, undefined);
  });

  await step('Étape 265 : au début de l\'Obscurité, les ouvriers en route vers une exploitation rentrent (et sont rendus)', () => {
    game.forceDarkEvent = 'eclipse';
    const ea = game.economy[pa.id];
    const f = game.resources.findIndex((r, k) => r && r[0] === 'forest' && game.exploited[k] === undefined);
    const C = game.zones[pa.id];
    game.exploited[f] = pa.id;
    const conv = { id: game.nextArmyId++, owner: pa.id, kind: 'workers', x: C[0] + 8, z: C[1], men: 5, hp: 5 * zones.unitHp('workers'), maxHp: 5 * zones.unitHp('workers'), path: [[game.resources[f][1], game.resources[f][2]]], at: t, speed: zones.armySpeedOf('workers'), convoy: { index: f }, arriveAt: t + 600000 };
    game.armies.push(conv);
    const w0 = ea.workers;
    const c = zones.cyclePhaseAt(t - game.cycleFrom);
    assert.notEqual(c.phase.id, 'obscurite');
    t += c.left + (c.phase.id === 'abondance' ? zones.CYCLE_PHASES[1].ms : 0) + 500; conv.at = t - 300; manager.tick(t); t += 200; manager.tick(t);
    assert.ok(zones.isDarkAt(game.cycleFrom, t), 'Obscurité');
    assert.ok(conv.convoy.home, 'demi-tour');
    assert.equal(game.exploited[f], undefined, 'ressource libérée');
    for (let k = 0; k < 200 && game.armies.includes(conv); k++) { t += 200; manager.tick(t); }
    assert.ok(!game.armies.includes(conv), 'rentrés');
    assert.equal(ea.workers, w0 + 5, 'ouvriers rendus');
  });

  console.log(`dark-events : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
