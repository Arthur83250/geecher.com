'use strict';

// Étape 496 : Néoptis, « l'Œil du néant » — pendant l'Obscurité, ses armées et ses bâtiments sont à l'abri de ses dangers, et
// les unités ennemies dans sa zone d'influence vont 2 fois moins vite ; l'ŒIL DE LA NUIT révèle toute la carte pendant 20 s
// (ennemis compris), sans que les autres le sachent ; recharge 2 min.
// Usage : node test/neoptis.js (depuis server/)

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
  let t = phaseStart('obscurite') + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 1e5 }}); e.ccLevel = zones.HERO_ACTIVE_LEVEL; }
  game.teams[pb.id] = 'Néoptis';
  delete game.teams[pa.id];
  game.lastCombat = t; game.lastDark = t;
  const cb = game.zones[pb.id], ca = game.zones[pa.id];
  const army = (owner, x, z) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men: 40, hp: 2000, maxHp: 2000, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };

  await step('Obscurité : ses armées et ses bâtiments à l\'abri des météorites', () => {
    const mine = army(pb.id, cb[0] + 12, cb[1]);
    const hc = game.hp.centers[pb.id];
    (game.impacts ??= []).push({ kind: 'meteor', x: cb[0] + 12, z: cb[1], r: 10, dmg: 400, at: t }, { kind: 'meteor', x: cb[0], z: cb[1], r: 10, dmg: 400, at: t });
    run(1);
    assert.equal(mine.hp, 2000, 'son armée');
    assert.equal(game.hp.centers[pb.id], hc, 'son centre');
    game.armies = game.armies.filter((q) => q !== mine);
  });

  let foe = null;
  await step('Obscurité : une unité ennemie dans sa zone va 2 fois moins vite ; hors de sa zone, à sa vitesse', () => {
    foe = army(pa.id, cb[0] + 8, cb[1]);
    const far = army(pa.id, ca[0] + 8, ca[1]);
    const mine = army(pb.id, cb[0] + 10, cb[1]);
    run(1);
    assert.equal(foe.voidF, 0.5, 'ralentie');
    assert.ok(Math.abs(foe.speed - zones.ARMY_SPEED * 0.5) < 1e-9, `vitesse ÷ 2 (${foe.speed})`);
    assert.equal(foe.voidBy, pb.id);
    assert.ok(!far.voidF, 'pas hors de sa zone');
    assert.ok(!mine.voidF, 'pas les siennes');
    game.armies = game.armies.filter((q) => q !== far && q !== mine);
  });

  await step('l\'Obscurité finie : vitesse normale', () => {
    t = phaseStart('obscurite') + zones.CYCLE_PHASES.find((p) => p.id === 'obscurite').ms + 1000;
    for (const e of [ea, eb]) e.at = t;
    game.lastCombat = t; game.lastDark = t;
    run(1);
    assert.ok(!foe.voidF, 'plus ralentie');
    assert.ok(Math.abs(foe.speed - zones.ARMY_SPEED) < 1e-9, `vitesse normale (${foe.speed})`);
    game.armies = game.armies.filter((q) => q !== foe); // (elle attaquerait le centre de Bob)
  });

  await step('l\'Œil de la nuit : toute la carte pendant 20 s, ennemis compris — à l\'insu des autres ; recharge 2 min', () => {
    assert.equal(manager.heroEye(room, pb, t).code, 'not_dark', 'pas hors de l\'Obscurité');
    t = phaseStart('obscurite') + 2000; // (étape 498 : seulement pendant l'Obscurité — on y revient)
    for (const e of [ea, eb]) e.at = t;
    game.lastCombat = t; game.lastDark = t; game.lastFog = 0; // (l'horloge du test recule)
    const spy = army(pa.id, ca[0] + 6, ca[1]); spy.men = 1; // (seule, loin de Bob)
    assert.ok(!fog.viewFor(game, pb.id, t).armies.some((q) => q.id === spy.id), 'cachée avant');
    assert.equal(manager.heroEye(room, pa, t).code, 'not_available', 'seulement Néoptis');
    eb.ccLevel = 1;
    assert.equal(manager.heroEye(room, pb, t).code, 'hero_level');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL;
    const before = a.sent.length;
    assert.ok(manager.heroEye(room, pb, t).ok);
    assert.equal(manager.heroEye(room, pb, t).code, 'cooldown');
    assert.ok(eb.eyeReadyAt > t + 119000 && eb.eyeReadyAt <= t + 120000, '2 min');
    const v = fog.viewFor(game, pb.id, t + 1000);
    assert.equal(v.fog, false, 'sans brouillard');
    assert.ok(v.armies.some((q) => q.id === spy.id), 'l\'armée d\'Alice, vue');
    assert.ok(v.zones[pa.id], 'le centre d\'Alice, vu');
    const va = fog.viewFor(game, pa.id, t + 1000);
    assert.equal(va.economy[pb.id].eyeUntil, undefined, 'Alice ne le sait pas');
    assert.equal(va.economy[pb.id].eyeReadyAt, undefined);
    assert.ok(!a.sent.slice(before).some((m) => JSON.stringify(m).includes('eyeUntil')), 'rien d\'annoncé à Alice');
    run(21);
    assert.equal(eb.eyeUntil, undefined, 'refermé');
    const v2 = fog.viewFor(game, pb.id, t);
    assert.equal(v2.fog, true, 'le brouillard revient');
    assert.ok(!v2.armies.some((q) => q.id === spy.id), 'cachée de nouveau');
  });

  console.log(`neoptis : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
