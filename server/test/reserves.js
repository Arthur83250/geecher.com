'use strict';

// Réserves des ressources (étape 170) : une ressource exploitée se vide (NODE_RESERVE unités) ; étape 319 : vide, elle reste à l'arrêt
// de la carte (sa place est libre) et ses ouvriers rentrent au centre.
// Usage :  node test/reserves.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id];
  Object.assign(ea, { at: t, workers: 500, stock: { wood: 0, coal: 0, oil: 0, uranium: 0, crystal: 0 } });
  const A = game.zones[pa.id];
  const forest = game.resources.findIndex((r) => r[0] === 'forest' && Math.hypot(r[1] - A[0], r[2] - A[1]) < zones.CENTER_ZONE_RADII[1] - 4);
  const [, fx, fz] = game.resources[forest];

  await step('chaque ressource a une réserve de 1500 (étape 319) ; elle ne baisse que pendant que l\'exploitation produit', () => {
    assert.equal(zones.NODE_RESERVE, 1500);
    assert.ok(game.reserves.every((r) => r.left === 1500));
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok);
    tick(1);
    assert.equal(ea.rates.wood, 1, 'elle produit');
    tick(10);
    const r = game.reserves[forest];
    const left = r.left - (r.rate * (t - r.at)) / 1000;
    assert.ok(Math.abs(left - (1500 - 10)) < 1.5, `réserve ${left}`);
    assert.deepEqual(Object.keys(last(a, 'economy').reserves), [String(forest)], 'le joueur connaît sa réserve');
  });

  await step('pause : la réserve ne bouge pas', () => {
    const before = game.reserves[forest].left - (game.reserves[forest].rate * (t - game.reserves[forest].at)) / 1000;
    assert.ok(manager.pause(room, pa, t).ok);
    tick(30);
    assert.ok(manager.resume(room, pa, t).ok);
    const r = game.reserves[forest];
    assert.ok(Math.abs(r.left - (r.rate * (t - r.at)) / 1000 - before) < 0.3);
  });

  await step('étape 319 — épuisée : plus d\'explosion, l\'exploitation reste à l\'arrêt ; les ouvriers rentrent à pied et comptent une fois arrivés', () => {
    manager.tick(t); // (réserve recalée)
    const r = game.reserves[forest];
    r.left = 5; r.at = t; // (presque vide)
    ea.at = t; ea.stock.wood = 0;
    const w0 = ea.workers;
    tick(6);
    assert.deepEqual(game.resources[forest], ['forest', fx, fz], 'la ressource reste');
    assert.equal(game.exploited[forest], pa.id, 'l\'exploitation aussi');
    assert.ok(game.hp.exploits[forest] > 0);
    assert.ok(game.exhausted[forest], 'à l\'arrêt');
    assert.equal(ea.rates.wood, 0, 'plus de production');
    ea.stock.wood += 10; manager.buyWorker(room, pa, { qty: 1 }, t); ea.workers -= 1; // (stock encaissé : un ouvrier acheté avec 10 bois donnés, puis retiré)
    assert.ok(Math.abs(ea.stock.wood - 5) < 0.01, `exactement la réserve : ${ea.stock.wood}`);
    const home = game.armies.find((q) => q.owner === pa.id && q.convoy?.home);
    assert.ok(home && home.men === zones.EXPLOIT.forest.workers, 'un convoi d\'ouvriers rentre au centre');
    assert.equal(ea.workers, w0, 'pas encore comptés');
    assert.deepEqual(game.depleted, [], 'rien n\'a disparu');
    const ev = a.sent.filter((m) => m.type === 'depleted').at(-1);
    assert.ok(ev && ev.events[0].type === 'forest' && ev.events[0].x === fx, 'annoncé au joueur');
    assert.ok(last(b, 'economy').exhausted[forest], 'tout le monde sait qu\'elle est épuisée');
    tick(Math.ceil((home.arriveAt - t) / 1000) + 2);
    assert.ok(!game.armies.includes(home), 'arrivé');
    assert.equal(ea.workers, w0 + zones.EXPLOIT.forest.workers, 'les ouvriers comptent, une fois arrivés');
    tick(5);
    assert.equal(ea.rates.wood, 0, 'toujours à l\'arrêt');
    assert.ok(!manager.exploit(room, pa, { index: forest }, t).ok, 'on ne la réexploite pas');
  });

  await step('étape 319 : une exploitation épuisée détruite — la node vide disparaît, aucun ouvrier perdu', () => {
    game.hp.exploits[forest] = 1;
    game.acc = game.acc ?? {};
    const q = { id: game.nextArmyId++, owner: pb.id, kind: 'infantry', x: fx + 6, z: fz, men: 50, hp: 2000, maxHp: 2000, path: null, at: t, speed: zones.ARMY_SPEED };
    game.armies.push(q);
    const w0 = ea.workers, r0 = ea.rates.wood;
    const res = manager.attack(room, pb, { id: q.id, target: { kind: 'exploit', index: forest } }, t);
    if (!res.ok) { game.economy[pb.id] && console.log(res); }
    tick(15);
    assert.equal(game.resources[forest], null, 'disparue');
    assert.ok(!game.exhausted[forest]);
    assert.deepEqual(game.depleted, [forest]);
    assert.equal(ea.workers, w0); assert.equal(ea.rates.wood, r0);
    game.armies = game.armies.filter((x) => x !== q);
  });

  console.log(`\n${n} vérifications réussies.`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
