'use strict';

// Étape 462 : Atlasien, « le prospère » — pendant l'Abondance, ses productions vont 1,25 fois plus vite ; sa TOURELLE ANCIENNE,
// invoquée à l'entrée de son centre (centre niv. 3, Abondance, une fois par Abondance), tire même en marche et son explosion
// touche toutes les armées ennemies autour du point visé.
// Usage : node test/atlasien.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false, instantBuilds: false, boulders: false, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  const cycleFrom = game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS;
  const phaseStart = (id, loop = 0) => cycleFrom + loop * zones.CYCLE_PHASES.reduce((s, p) => s + p.ms, 0)
    + zones.CYCLE_PHASES.slice(0, zones.CYCLE_PHASES.findIndex((p) => p.id === id)).reduce((s, p) => s + p.ms, 0);
  let t = phaseStart('abondance') + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 1e5 }, workers: 500 }); e.ccLevel = zones.HERO_ACTIVE_LEVEL; for (const k of zones.STOCKS) e.stock[k] = 1e4; }
  game.teams[pb.id] = 'Atlasien';
  game.teams[pa.id] = 'Valérion';
  game.lastCombat = t;

  await step('Prospérité : pendant l\'Abondance, un soldat d\'Atlasien se forme 1,25 fois plus vite', () => {
    const bb = giveBarracks(game, pb.id), ba = giveBarracks(game, pa.id);
    assert.ok(manager.train(room, pb, { barracks: bb.id, kind: 'infantry', qty: 1 }, t).ok);
    assert.ok(manager.train(room, pa, { barracks: ba.id, kind: 'infantry', qty: 1 }, t).ok);
    const per = (pid) => game.builds.find((q) => q.kind === 'train' && q.owner === pid).per;
    assert.equal(per(pa.id), zones.buildMs('soldier:infantry'));
    assert.equal(per(pb.id), Math.round(zones.buildMs('soldier:infantry') / 1.25));
  });

  await step('étape 470 : Crépuscule encore plus vite ; Obscurité, vitesse normale ; les bâtiments jamais', () => {
    const bb = game.towers.find((q) => q.owner === pb.id && zones.isBarracks(q));
    const per = (at) => {
      game.builds = game.builds.filter((q) => q.kind !== 'train');
      assert.ok(manager.train(room, pb, { barracks: bb.id, kind: 'infantry', qty: 1 }, at).ok);
      return game.builds.find((q) => q.kind === 'train' && q.owner === pb.id).per;
    };
    assert.equal(per(phaseStart('crepuscule') + 1000), Math.round(zones.buildMs('soldier:infantry') / 1.25), 'Crépuscule : plus vite');
    assert.equal(per(phaseStart('obscurite') + 1000), zones.buildMs('soldier:infantry'), 'Obscurité : normal');
    game.builds = game.builds.filter((q) => q.kind !== 'train');
    eb.at = t;
    assert.ok(manager.upgrade(room, pb, { id: 'reinforce' }, t).ok);
    const up = game.builds.find((q) => q.kind === 'upgrade' && q.owner === pb.id && q.ref === 'reinforce');
    assert.equal(up.until - up.from, zones.buildMs('upgrade:reinforce'), 'une amélioration : vitesse normale');
  });

  let tur = null;
  await step('la tourelle ancienne : Atlasien seulement, centre niv. 3, à l\'entrée du centre, une fois par Abondance', () => {
    assert.equal(manager.heroAncient(room, pa, t).code, 'not_available', 'Valérion ne l\'a pas');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL - 1;
    assert.equal(manager.heroAncient(room, pb, t).code, 'hero_level');
    eb.ccLevel = zones.HERO_ACTIVE_LEVEL;
    assert.equal(manager.heroAncient(room, pb, phaseStart('crepuscule') + 1000).code, 'not_abundance');
    const r = manager.heroAncient(room, pb, t);
    assert.ok(r.ok);
    tur = game.armies.find((q) => q.id === r.id);
    const c = game.zones[pb.id], door = zones.buildingDoor('center', c[0], c[1], eb.ccLevel);
    assert.deepEqual([tur.x, tur.z], door.out, 'à l\'entrée du centre');
    assert.equal(tur.hp, 2250);
    assert.equal(manager.heroAncient(room, pb, t).code, 'ancient_used', 'une seule par Abondance');
    game.armies = game.armies.filter((q) => q !== tur);
    assert.equal(manager.heroAncient(room, pb, t).code, 'ancient_used', 'même détruite');
    assert.ok(manager.heroAncient(room, pb, phaseStart('abondance', 1) + 1000).ok, 'de nouveau à l\'Abondance suivante');
    tur = game.armies.find((q) => q.owner === pb.id && q.kind === 'ancient');
  });

  await step('elle tire en marchant ; l\'explosion touche toutes les armées ennemies autour du point visé', () => {
    t = phaseStart('abondance', 1) + 2000; game.lastCombat = t;
    for (const e of [ea, eb]) e.at = t;
    const base = [tur.x, tur.z];
    Object.assign(tur, { x: base[0], z: base[1], at: t, path: [[base[0] + 20, base[1]]], reload: zones.ANCIENT.shotS });
    const foe = (dx, dz) => { const q = { id: game.nextArmyId++, owner: pa.id, kind: 'infantry', x: base[0] + dx, z: base[1] + dz, men: 100, hp: 1e5, maxHp: 1e5, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };
    const A = foe(25, 0), B = foe(25, 4);
    // (un ordre de marche vers l'ennemi : à portée, elle tire d'elle-même sans s'arrêter)
    run(2);
    assert.ok(!zones.armyPosAt(tur, t - 1500).arrived, 'elle était en marche');
    assert.ok(A.hp < 1e5, 'la cible est touchée');
    assert.ok(B.hp < 1e5, 'sa voisine aussi (dégâts de zone)');
  });

  await step('Obscurité : la tourelle ancienne se détruit d\'elle-même (étape 463)', () => {
    const before = b.sent.length;
    t = phaseStart('obscurite', 1) + 1000; game.lastCombat = t - 200;
    for (const e of [ea, eb]) e.at = t;
    run(1);
    assert.ok(!game.armies.some((q) => q.kind === 'ancient'), 'détruite');
    assert.ok(b.sent.slice(before).some((m) => m.type === 'destroyed' && m.events.some((e) => e.kind === 'army' && e.armyKind === 'ancient')), 'annoncée (elle se disloque)');
  });

  console.log(`atlasien : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
