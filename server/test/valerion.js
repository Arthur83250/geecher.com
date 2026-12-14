'use strict';

// Étape 449 : Valérion, « le Protecteur » — ses bâtiments se régénèrent pendant l'Abondance ; son bouclier (dans sa zone) encaisse
// 3000 dégâts, puis se recharge en 3 min ; pas pendant l'Obscurité.
// Usage : node test/valerion.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const fog = require('../src/engine/fog.js');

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

  game.teams[pb.id] = 'Valérion';
  delete game.teams[pa.id]; // (étape 454 : tous les Dieux-rois ont pour l'instant les capacités de Valérion — Alice n'en a aucun ici)
  game.noCycle = false;
  const ca = game.zones[pa.id];
  const cycleFrom = game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS;
  const phaseStart = (id) => cycleFrom + zones.CYCLE_PHASES.slice(0, zones.CYCLE_PHASES.findIndex((p) => p.id === id)).reduce((s, p) => s + p.ms, 0);

  await step('Abondance : les bâtiments de Valérion se régénèrent (5 PV/s) ; pas ceux des autres', () => {
    t = Math.max(t, phaseStart('abondance') + 1000);
    for (const e of [ea, eb]) e.at = t;
    game.lastCombat = t;
    game.hp.centers[pb.id] = 500; game.hp.centers[pa.id] = 500;
    const f0 = game.hp.exploits[forest] = 20;
    run(2);
    assert.ok(Math.abs(game.hp.centers[pb.id] - 510) < 1.5, `centre : ${game.hp.centers[pb.id]}`);
    assert.ok(game.hp.exploits[forest] > f0 + 8, 'la scierie aussi');
    assert.equal(game.hp.centers[pa.id], 500, 'pas Alice');
  });

  await step('un bâtiment attaqué ne se régénère pas (étape 450)', () => {
    const h = game.hp.centers[pb.id];
    game.lastHit = { [`center:${pb.id}`]: t };
    run(1);
    assert.equal(game.hp.centers[pb.id], h, 'frappé il y a moins de 3 s');
    run(3);
    assert.ok(game.hp.centers[pb.id] > h, 'plus attaqué : il se régénère de nouveau');
  });

  await step('un bâtiment en construction ne se régénère pas (étape 488)', () => {
    const site = { owner: pb.id, kind: 'exploit', ref: forest, from: t, until: t + 1e9 };
    (game.builds ??= []).push(site);
    game.hp.exploits[forest] = 20;
    run(2);
    assert.equal(game.hp.exploits[forest], 20, 'chantier : pas de régénération');
    game.builds = game.builds.filter((b) => b !== site);
    run(1);
    assert.ok(game.hp.exploits[forest] > 20, 'bâtie : elle se régénère');
  });

  await step('Crépuscule : plus de régénération', () => {
    t = phaseStart('crepuscule') + 1000; game.lastCombat = t;
    const h = game.hp.centers[pb.id];
    run(2);
    assert.equal(game.hp.centers[pb.id], h);
  });

  await step('le bouclier : seulement Valérion, sur son élément, dans sa zone', () => {
    assert.equal(manager.heroShield(room, pa, { target: { kind: 'center' } }, t).code, 'not_available', 'Alice n\'est pas Valérion');
    assert.equal(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).code, 'hero_level', 'centre niv. 2 : pas encore (étape 450)');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL;
    assert.equal(manager.heroShield(room, pb, { target: { kind: 'exploit', index: 99999 } }, t).code, 'bad_target');
    assert.ok(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).ok);
    assert.equal(game.shields[`center:${pb.id}`].hp, 3000);
    assert.equal(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).code, 'shield_active', 'un à la fois');
  });

  await step('il encaisse 3000 dégâts, puis se brise et se recharge en 3 min', () => {
    const q = { id: game.nextArmyId++, owner: pa.id, kind: 'infantry', x: cb[0] + zones.centerFootprint(zones.HERO_ACTIVE_LEVEL) + 3, z: cb[1], men: 100, hp: 1e6, maxHp: 1e6, path: null, at: t, speed: zones.ARMY_SPEED };
    game.armies.push(q);
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'center', id: pb.id } }, t).ok);
    const h0 = game.hp.centers[pb.id] = zones.centerMaxHp(eb.ccLevel);
    run(1);
    assert.equal(game.hp.centers[pb.id], h0, 'le bouclier encaisse');
    assert.ok(game.shields[`center:${pb.id}`].hp < 3000);
    for (let k = 0; k < 200 && game.shields?.[`center:${pb.id}`]; k++) run(1);
    assert.ok(!game.shields[`center:${pb.id}`], 'brisé');
    assert.ok(eb.shieldReadyAt > t + 170000 && eb.shieldReadyAt <= t + 180000, 'recharge de 3 min');
    assert.equal(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).code, 'cooldown');
    game.armies = game.armies.filter((x) => x !== q);
    void ca;
  });

  await step('une mine qui s\'enterre garde son bouclier (invisible), et le retrouve en se déterrant (étape 455)', () => {
    eb.shieldReadyAt = 0; eb.upgrades = [...(eb.upgrades ?? []), 'mines']; eb.at = t;
    const mine = { id: game.nextArmyId++, owner: pb.id, kind: 'mine', x: cb[0] + 12, z: cb[1], men: 1, hp: zones.MINE_HP, maxHp: zones.MINE_HP, path: null, at: t, speed: zones.ARMY_SPEED };
    game.armies.push(mine);
    assert.ok(manager.heroShield(room, pb, { target: { kind: 'army', id: mine.id } }, t).ok);
    game.shields[`army:${mine.id}`].hp = 1234;
    assert.ok(manager.buryMine(room, pb, { id: mine.id }, t).ok);
    run(6);
    const buried = game.mines.find((m) => m.owner === pb.id);
    assert.ok(buried, 'enterrée');
    assert.equal(game.shields[`mine:${buried.id}`]?.hp, 1234, 'le bouclier la suit sous terre');
    assert.ok(!game.shields[`army:${mine.id}`]);
    const r = manager.unburyMine(room, pb, { id: buried.id }, t);
    assert.ok(r.ok);
    assert.equal(game.shields[`army:${r.id}`]?.hp, 1234, 'et la retrouve, dans le même état');
    delete game.shields[`army:${r.id}`];
  });

  await step('Obscurité : le bouclier est retiré pour de bon (sans recharge), et on ne peut pas en poser (étape 459)', () => {
    eb.shieldReadyAt = 0; eb.at = t;
    assert.ok(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).ok);
    t = phaseStart('obscurite') + 1000; eb.at = t; game.lastCombat = t;
    run(1);
    assert.deepEqual(game.shields, {}, 'retiré');
    assert.ok(!(eb.shieldReadyAt > t), 'pas de recharge : à replacer');
    assert.equal(manager.heroShield(room, pb, { target: { kind: 'center' } }, t).code, 'dark_phase');
  });

  console.log(`valerion : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
