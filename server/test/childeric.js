'use strict';

// Étape 474 : Childéric, « le fils de l'orage » — le tonnerre du chaos soigne ses armées (au lieu de les blesser) ; pendant
// l'Abondance, son ÉCLAIR frappe une unité ennemie visible : 750 dégâts d'un coup au bout d'une seconde, recharge 1 min 30.
// Usage : node test/childeric.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false, instantBuilds: true, boulders: false, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  const cycleFrom = game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS;
  const phaseStart = (id) => cycleFrom + zones.CYCLE_PHASES.slice(0, zones.CYCLE_PHASES.findIndex((p) => p.id === id)).reduce((s, p) => s + p.ms, 0);
  let t = phaseStart('abondance') + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 1e5 }}); e.ccLevel = zones.HERO_ACTIVE_LEVEL; }
  game.teams[pb.id] = 'Childéric';
  game.teams[pa.id] = 'Valérion';
  game.lastCombat = t;
  const army = (owner, x, z, hp = 2000) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men: 40, hp, maxHp: 2000, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };
  const ca = game.zones[pa.id];

  await step('le tonnerre du chaos soigne les armées de Childéric, et blesse celles des autres', () => {
    const mine = army(pb.id, ca[0] + 60, ca[1], 1000), foe = army(pa.id, ca[0] + 60, ca[1] + 3, 1000);
    (game.impacts ??= []).push({ kind: 'thunder', x: ca[0] + 60, z: ca[1] + 1, r: 8, dmg: 300, at: t });
    run(1);
    assert.ok(mine.hp >= 1250, 'soignée de ce qu\'elle aurait perdu (300 PV — moins le combat avec sa voisine)');
    assert.ok(foe.hp < 1000, 'l\'autre est blessée');
    game.armies = game.armies.filter((q) => q !== mine && q !== foe);
  });

  await step('l\'orage (étape 476) : 30 éclairs dans sa zone, 750 dégâts aux unités ennemies, pas aux siennes ; une fois par Abondance', () => {
    assert.equal(manager.heroStorm(room, pa, {}, t).code, 'not_available', 'Valérion ne l\'a pas');
    assert.equal(manager.heroStorm(room, pb, {}, phaseStart('obscurite') + 1000).code, 'dark_phase', 'pas pendant l\'Obscurité (étape 478 : le Crépuscule, oui)');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL - 1;
    assert.equal(manager.heroStorm(room, pb, {}, t).code, 'hero_level');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL;
    const before = a.sent.length;
    assert.ok(manager.heroStorm(room, pb, {}, t).ok);
    const msg = a.sent.slice(before).find((m) => m.type === 'storm_strike');
    assert.ok(msg && msg.bolts.length === 30, '30 éclairs, annoncés à tous (l\'animation)');
    assert.ok(msg.bolts.every((q) => q.at > t && q.at <= t + 20000), 'pendant 20 s');
    const zonesB = [{ x: game.zones[pb.id][0], z: game.zones[pb.id][1] }];
    assert.ok(msg.bolts.every((q) => Math.hypot(q.x - zonesB[0].x, q.z - zonesB[0].z) <= zones.zoneRadiusAt(eb.zone, t) + 0.01), 'dans sa zone d\'influence');
    // une armée ennemie et une des siennes, sous le premier éclair
    const first = [...game.storms].sort((p, q) => p.at - q.at)[0];
    const foe = army(pa.id, first.x, first.z, 5000), mine = army(pb.id, first.x + 1, first.z, 2000);
    first.at = t + 1000; game.storms = [first]; // (le premier éclair, dans une seconde : peu de combat entre-temps)
    run(1.4);
    assert.ok(foe.hp <= 5000 - 750, 'l\'ennemie touchée (750)');
    assert.ok(mine.hp > 2000 - 750, 'la sienne épargnée par l\'éclair (elle ne perd que le combat avec sa voisine)');
    assert.equal(manager.heroStorm(room, pb, {}, t).code, 'cooldown', 'en recharge (étape 477)');
    assert.ok(eb.stormReadyAt > t + 170000 && eb.stormReadyAt <= t + 182000, '3 min');
  });

  console.log(`childeric : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
