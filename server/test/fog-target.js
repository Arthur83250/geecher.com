'use strict';

// Étape 610 : viser sous le brouillard — une armée peut attaquer un bâtiment qu'elle ne voit pas (dont son joueur se souvient).
// S'il a été détruit entre-temps (sans qu'il le voie), l'ordre devient un simple déplacement jusqu'à l'endroit connu ; pareil
// pour les pilleurs qui veulent détourner une exploitation disparue.
// Usage : node test/fog-target.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true, boulders: false });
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
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 5000, coal: 1000 }, workers: 300 }); for (const k of Object.keys(e.rates)) e.rates[k] = 0; e.ccLevel = 3; }
  giveBarracks(game, pa.id);
  for (const kind of ['infantry', 'saboteur']) { const r = manager.buildArmy(room, pa, t, { kind }); assert.ok(r.ok, JSON.stringify(r)); }
  const inf = game.armies.find((q) => q.owner === pa.id && q.kind !== 'saboteur' && q.kind !== 'workers');
  const sab = game.armies.find((q) => q.owner === pa.id && q.kind === 'saboteur');
  assert.ok(inf && sab);
  // Bob exploite deux ressources près de son centre (loin d'Alice : dans son brouillard)
  const cb = game.zones[pb.id];
  eb.zone.radius = 80; eb.zone.target = null;
  const free = game.resources.map((r, i) => [r, i]).filter(([r, i]) => r && game.exploited[i] === undefined)
    .sort((u, v) => Math.hypot(u[0][1] - cb[0], u[0][2] - cb[1]) - Math.hypot(v[0][1] - cb[0], v[0][2] - cb[1])).slice(0, 2).map(([, i]) => i);
  for (const i of free) { const r = manager.exploit(room, pb, { index: i }, t); assert.ok(r.ok, JSON.stringify(r)); }
  run(2);
  const [e1, e2] = free;
  assert.ok(game.hp.exploits[e1] > 0 && game.hp.exploits[e2] > 0, 'exploitations bâties');
  const spot = (i) => ({ x: game.resources[i][1], z: game.resources[i][2] });
  const destroy = (i) => { delete game.exploited[i]; delete game.hp.exploits[i]; };

  await step('détruite en route, sous le brouillard : l\'attaque devient un déplacement jusqu\'à l\'endroit connu', () => {
    const r = manager.attack(room, pa, { id: inf.id, target: { kind: 'exploit', index: e1 }, at: spot(e1) }, t);
    assert.ok(r.ok, JSON.stringify(r));
    run(1);
    assert.ok(inf.path?.length, 'en route');
    const end = inf.path.at(-1);
    destroy(e1);
    run(0.4);
    assert.equal(inf.target, null, 'plus de cible');
    assert.ok(inf.path?.length, 'elle continue son chemin');
    assert.deepEqual(inf.path.at(-1), end, 'vers le même endroit');
  });

  await step('déjà détruite au moment de l\'ordre : un simple déplacement (avec l\'endroit connu) ; sans lui, refusé', () => {
    destroy(e2);
    assert.equal(manager.attack(room, pa, { id: sab.id, target: { kind: 'exploit', index: e2 }, pillage: true }, t).code, 'bad_target');
    const r = manager.attack(room, pa, { id: sab.id, target: { kind: 'exploit', index: e2 }, pillage: true, at: spot(e2) }, t);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(sab.target ?? null, null, 'pas de cible');
    assert.ok(!sab.pillage, 'pas de détournement');
    assert.ok(sab.path?.length, 'les pilleurs y vont');
    const end = sab.path.at(-1);
    assert.ok(Math.hypot(end[0] - spot(e2).x, end[1] - spot(e2).z) < 12, 'près de l\'exploitation disparue');
  });

  await step('jamais pour une armée disparue : refusé', () => {
    assert.equal(manager.attack(room, pa, { id: inf.id, target: { kind: 'army', id: 99999 }, at: spot(e2) }, t).code, 'bad_target');
  });

  console.log(`fog-target : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
