'use strict';

// Étape 448 : le centre de commandement détruit, son niveau est remis à zéro ; le joueur peut le reconstruire (niveau 0, 500 or),
// n'importe où sur la carte hors des obstacles, depuis une tour : un chantier, puis le centre revient avec sa zone.
// Usage : node test/rebuild.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const fog = require('../src/engine/fog.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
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
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 5000 }, workers: 300 }); e.ccLevel = 3; }
  const cb = game.zones[pb.id];
  eb.zone.radius = 80; eb.zone.target = null;
  const forest = game.resources.map((r, i) => [r, i]).filter(([r, i]) => r && r[0] === 'forest' && game.exploited[i] === undefined)
    .sort((u, v) => Math.hypot(u[0][1] - cb[0], u[0][2] - cb[1]) - Math.hypot(v[0][1] - cb[0], v[0][2] - cb[1]))[0][1];
  assert.ok(manager.exploit(room, pb, { index: forest }, t).ok);
  run(2);
  assert.ok(game.hp.exploits[forest] > 0, 'la scierie de Bob est bâtie');

  const army = (x, z, target) => {
    const q = { id: game.nextArmyId++, owner: pa.id, kind: 'infantry', x, z, men: 200, hp: 1e6, maxHp: 1e6, path: null, at: t, speed: zones.ARMY_SPEED };
    game.armies.push(q);
    assert.ok(manager.attack(room, pa, { id: q.id, target }, t).ok);
    return q;
  };

  await step('centre détruit : niveau remis à zéro, évolutions à racheter, les autres améliorations restent', () => {
    eb.upgrades = ['cc2', 'cc3', 'towerRange'];
    game.hp.centers[pb.id] = 5;
    const q = army(cb[0] + zones.centerFootprint(3) + 3, cb[1], { kind: 'center', id: pb.id });
    run(3);
    assert.ok(game.fallen[pb.id], 'tombé');
    assert.equal(eb.ccLevel, 1, 'niveau 0');
    assert.deepEqual(eb.upgrades, ['towerRange']);
    game.armies = game.armies.filter((x) => x !== q);
  });

  manager.instantBuilds = false;
  const spotArgs = () => ({
    nodes: game.resources.filter(Boolean).map(([, rx, rz]) => [rx, rz]),
    centers: Object.entries(game.zones).filter(([id]) => !game.eliminated.includes(id) && !game.fallen?.[id]).map(([, c]) => [c[0], c[1], zones.CENTER_RESERVE]),
    towers: game.towers.map((tw) => [tw.x, tw.z, 6]),
  });
  let spot = null;
  for (let r = 20; r < 160 && !spot; r += 4) for (let k = 0; k < 24 && !spot; k++) {
    const x = cb[0] + Math.cos(k / 24 * Math.PI * 2) * r, z = cb[1] + Math.sin(k / 24 * Math.PI * 2) * r;
    if (zones.centerSpotOk(x, z, spotArgs())) spot = [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
  }

  await step('reconstruire : 500 bois, hors des obstacles, puis un chantier', () => {
    assert.ok(spot, 'une place libre');
    eb.at = t; eb.rates.wood = 0; eb.stock.wood = 400;
    assert.equal(manager.rebuildCenter(room, pb, { x: spot[0], z: spot[1] }, t).code, 'not_enough_resources');
    eb.stock.wood = 600;
    assert.equal(manager.rebuildCenter(room, pb, { x: 0, z: 0 }, t).code, 'bad_spot', 'pas dans le vide');
    assert.equal(manager.rebuildCenter(room, pa, { x: spot[0], z: spot[1] }, t).code, 'not_available', 'seulement sans centre');
    assert.ok(manager.rebuildCenter(room, pb, { x: spot[0], z: spot[1] }, t).ok);
    assert.equal(eb.stock.wood, 100, '500 bois');
    assert.equal(manager.rebuildCenter(room, pb, { x: spot[0], z: spot[1] }, t).code, 'building', 'un seul chantier');
    assert.ok(game.fallen[pb.id], 'encore sans centre pendant le chantier');
  });

  await step('sa scierie détruite pendant le chantier : il n\'est pas éliminé (le chantier compte)', () => {
    game.hp.exploits[forest] = 1;
    const [, x, z] = game.resources[forest];
    const q = army(x + 7, z, { kind: 'exploit', index: forest });
    run(3);
    assert.ok(!game.eliminated.includes(pb.id));
    game.armies = game.armies.filter((y) => y !== q);
  });

  await step('chantier fini : le centre (niveau 0) est là, avec ses PV et sa zone', () => {
    run(zones.buildMs('center') / 1000 + 1);
    assert.ok(!game.fallen[pb.id], 'plus tombé');
    assert.deepEqual(game.zones[pb.id], spot, 'à sa nouvelle place');
    assert.equal(eb.ccLevel, 1);
    assert.equal(game.hp.centers[pb.id], zones.centerMaxHp(1));
    assert.ok(manager.upgrade(room, pb, { id: 'cc2' }, t).code !== 'no_center', 'de nouveau des améliorations');
  });

  console.log(`rebuild : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
