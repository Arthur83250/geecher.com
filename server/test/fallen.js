'use strict';

// Étape 383 : un joueur n'est éliminé que lorsque TOUS ses bâtiments sont détruits. Son centre de commandement détruit, il reste
// en jeu tant qu'il a une tour, une caserne ou une exploitation (plus de zone ni de vision du centre, plus d'amélioration).
// Usage : node test/fallen.js (depuis server/)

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

  await step('le centre de Bob détruit : il reste en jeu (il a une scierie), sans zone du centre, sans amélioration', () => {
    game.hp.centers[pb.id] = 5;
    const q = army(cb[0] + zones.centerFootprint(3) + 3, cb[1], { kind: 'center', id: pb.id });
    run(3);
    assert.equal(game.hp.centers[pb.id], 0, 'centre détruit');
    assert.ok(!game.eliminated.includes(pb.id), 'pas éliminé');
    assert.ok(game.fallen[pb.id]);
    assert.ok(!game.over);
    assert.deepEqual(fog.viewFor(game, pa.id, t).fallen, [pb.id], 'annoncé à tous');
    assert.ok(!zones.visionCircles(game, pb.id, t).some(([x, z]) => x === cb[0] && z === cb[1]), 'plus de vision du centre');
    assert.equal(manager.upgrade(room, pb, { id: 'cc2' }, t).code, 'no_center'); // (étape 448 : son niveau est remis à zéro — l'évolution suivante est cc2)
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('sa dernière exploitation détruite : Bob est éliminé, Alice gagne', () => {
    game.hp.exploits[forest] = 1;
    const [, x, z] = game.resources[forest];
    army(x + 7, z, { kind: 'exploit', index: forest });
    run(3);
    assert.ok(game.eliminated.includes(pb.id), 'éliminé');
    const ev = b.sent.filter((m) => m.type === 'destroyed').flatMap((m) => m.events);
    assert.equal(ev.filter((e) => e.kind === 'center').length, 1, 'le centre n\'explose qu\'une fois');
    assert.ok(ev.some((e) => e.kind === 'eliminated' && e.owner === pb.id));
    assert.ok(game.over, 'victoire');
  });

  console.log(`fallen : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
