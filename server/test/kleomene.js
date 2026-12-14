'use strict';

// Étape 489 : Kleomène, « l'Ardente » — ses unités mettent le feu aux unités ennemies qu'elles frappent (1 PV/s pendant 30 s,
// seulement pendant l'Abondance et le Crépuscule) ; la DÉFLAGRATION : un brasier de 25 m, posé là où elle voit — 10 PV/s
// pendant 50 s aux bâtiments et aux unités ennemis ; une unité qui en sort brûle encore ; l'Obscurité l'éteint ; recharge 3 min.
// Usage : node test/kleomene.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const fog = require('../src/engine/fog.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true, boulders: false, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  game.noFog = false;
  const cycleFrom = game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS;
  const phaseStart = (id) => cycleFrom + zones.CYCLE_PHASES.slice(0, zones.CYCLE_PHASES.findIndex((p) => p.id === id)).reduce((s, p) => s + p.ms, 0);
  let t = phaseStart('abondance') + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 1e5 }}); e.ccLevel = zones.HERO_ACTIVE_LEVEL; }
  game.teams[pb.id] = 'Kleomène';
  delete game.teams[pa.id]; // (Alice : sans Dieu-roi — pas de régénération qui fausserait les PV)
  game.lastCombat = t;
  const cb = game.zones[pb.id], ca = game.zones[pa.id];
  eb.zone.radius = 80; eb.zone.target = null; // (Bob voit loin autour de son centre)
  const army = (owner, x, z, men = 40) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men, hp: 2000, maxHp: 2000, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };
  const drop = (...qs) => { game.armies = game.armies.filter((q) => !qs.includes(q)); };

  await step('passif : une unité ennemie frappée par une unité de Kleomène prend feu (1 PV/s pendant 30 s)', () => {
    const foe = army(pa.id, ca[0] + 30, ca[1]), mine = army(pb.id, ca[0] + 31, ca[1], 1);
    assert.ok(manager.attack(room, pb, { id: mine.id, target: { kind: 'army', id: foe.id } }, t).ok);
    run(1);
    assert.equal(foe.burnBy, pb.id, 'en feu');
    assert.ok(foe.burnUntil > t + 28000 && foe.burnUntil <= t + 30000, '30 s');
    assert.ok(!mine.burnUntil, 'pas l\'attaquant');
    drop(mine);
    const h = foe.hp;
    run(5);
    assert.ok(Math.abs(h - foe.hp - 5) < 0.5, `1 PV/s (${h - foe.hp})`);
    drop(foe);
  });

  // un point que Bob voit, un peu à l'écart de son centre ; et un qu'il ne voit pas (le centre d'Alice)
  const seen = (x, z) => zones.seenBy(zones.visionCircles(game, pb.id, t), x, z, 0);
  const spot = [cb[0] + 30, cb[1]];
  assert.ok(seen(...spot), 'le point est visible de Bob');
  assert.ok(!seen(ca[0], ca[1]), 'le centre d\'Alice ne l\'est pas');

  let foe = null, tower = null;
  await step('la Déflagration : là où elle voit, pendant l\'Abondance et le Crépuscule, centre niv. 3 ; recharge 3 min', () => {
    assert.equal(manager.heroBlaze(room, pa, { x: spot[0], z: spot[1] }, t).code, 'not_available', 'seulement Kleomène');
    assert.equal(manager.heroBlaze(room, pb, { x: ca[0], z: ca[1] }, t).code, 'not_visible');
    eb.ccLevel = 1;
    assert.equal(manager.heroBlaze(room, pb, { x: spot[0], z: spot[1] }, t).code, 'hero_level');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL;
    assert.equal(manager.heroBlaze(room, pb, { x: phaseStart('obscurite') }, phaseStart('obscurite') + 1000).code, 'dark_phase');
    foe = army(pa.id, spot[0] + 5, spot[1] + 3);
    tower = { id: 970, owner: pa.id, x: spot[0] - 8, z: spot[1] };
    game.towers.push(tower); game.hp.towers[970] = 1000;
    assert.ok(manager.heroBlaze(room, pb, { x: spot[0], z: spot[1] }, t).ok);
    assert.equal(manager.heroBlaze(room, pb, { x: spot[0], z: spot[1] }, t).code, 'cooldown');
    assert.ok(eb.blazeReadyAt > t + 179000 && eb.blazeReadyAt <= t + 180000, '3 min');
    assert.ok(fog.viewFor(game, pa.id, t).blazes.length === 1, 'annoncé à tous');
  });

  await step('le brasier : 10 PV/s aux unités et aux bâtiments ennemis ; elles prennent feu', () => {
    const h = foe.hp, ht = game.hp.towers[970], hc = game.hp.centers[pb.id];
    run(2);
    assert.ok(Math.abs(h - foe.hp - 20) < 1.5, `unité : ${h - foe.hp}`);
    assert.ok(Math.abs(ht - game.hp.towers[970] - 20) < 1.5, `tour : ${ht - game.hp.towers[970]}`);
    assert.equal(game.hp.centers[pb.id], hc, 'pas les siens');
    assert.equal(foe.burnBy, pb.id, 'en feu');
  });

  await step('sortie du brasier : elle brûle encore (1 PV/s)', () => {
    foe.x = spot[0] + 80; foe.path = null; foe.at = t;
    const h = foe.hp;
    run(3);
    assert.ok(Math.abs(h - foe.hp - 3) < 0.6, `1 PV/s (${h - foe.hp})`);
  });

  await step('l\'Obscurité éteint le brasier ; la brûlure ne fait plus de dégâts', () => {
    t = phaseStart('obscurite') + 1000;
    for (const e of [ea, eb]) e.at = t;
    game.lastCombat = t; game.lastDark = t;
    foe.burnUntil = t + 20000; foe.at = t;
    const h = foe.hp;
    run(2);
    assert.equal((game.blazes ?? []).length, 0, 'éteint');
    assert.equal(foe.hp, h, 'pas de dégâts');
  });

  console.log(`kleomene : ${n} étapes ok`);
  manager.closeAll?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
