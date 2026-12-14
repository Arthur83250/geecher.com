'use strict';

// Étape 480 : Akhenor, « roi de l'ombre » — insensible aux dégâts de l'Obscurité, ses unités vont 1,2 fois plus vite pendant
// l'Obscurité ; son INVISIBILITÉ (pendant l'Obscurité, une de ses unités dans sa zone) la cache à ses ennemis, sauf dans la zone
// d'un détecteur ; recharge 1 min ; elle finit avec l'Obscurité.
// Usage : node test/akhenor.js (depuis server/)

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
  const cycleFrom = game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS;
  const phaseStart = (id) => cycleFrom + zones.CYCLE_PHASES.slice(0, zones.CYCLE_PHASES.findIndex((p) => p.id === id)).reduce((s, p) => s + p.ms, 0);
  let t = phaseStart('obscurite') + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id], eb = game.economy[pb.id];
  for (const e of [ea, eb]) { Object.assign(e, { at: t, stock: { ...e.stock, wood: 1e5 }}); e.ccLevel = zones.HERO_ACTIVE_LEVEL; }
  game.teams[pb.id] = 'Akhenor';
  game.teams[pa.id] = 'Valérion';
  game.lastCombat = t; game.lastDark = t;
  const cb = game.zones[pb.id];
  const army = (owner, x, z) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men: 40, hp: 2000, maxHp: 2000, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };

  await step('insensible aux dégâts de l\'Obscurité (météorites, tonnerre)', () => {
    const mine = army(pb.id, cb[0] + 12, cb[1]);
    (game.impacts ??= []).push({ kind: 'meteor', x: cb[0] + 12, z: cb[1], r: 10, dmg: 400, at: t });
    const hc = game.hp.centers[pb.id];
    (game.impacts ??= []).push({ kind: 'meteor', x: cb[0], z: cb[1], r: 10, dmg: 400, at: t });
    run(1);
    assert.equal(mine.hp, 2000, 'son armée');
    assert.equal(game.hp.centers[pb.id], hc, 'son centre');
    game.armies = game.armies.filter((q) => q !== mine);
  });

  await step('ses unités vont 1,2 fois plus vite pendant l\'Obscurité', () => {
    const mine = army(pb.id, cb[0] + 12, cb[1]), other = army(pa.id, cb[0] + 200, cb[1]);
    run(1);
    assert.ok(Math.abs(mine.speed - zones.ARMY_SPEED * 1.2) < 1e-9, `× 1,2 (${mine.speed})`);
    assert.equal(other.speed, zones.ARMY_SPEED, 'pas les autres');
    game.armies = game.armies.filter((q) => q !== mine && q !== other);
  });

  let inv = null;
  await step('l\'invisibilité : Akhenor, pendant l\'Obscurité, une de ses unités dans sa zone ; recharge 1 min', () => {
    inv = army(pb.id, cb[0] + 12, cb[1]);
    assert.equal(manager.heroInvis(room, pa, { target: inv.id }, t).code, 'not_available');
    assert.equal(manager.heroInvis(room, pb, { target: inv.id }, phaseStart('abondance') + 1000).code, 'not_dark');
    const far = army(pb.id, cb[0] + 400, cb[1]);
    assert.equal(manager.heroInvis(room, pb, { target: far.id }, t).code, 'out_of_zone');
    game.armies = game.armies.filter((q) => q !== far);
    assert.ok(manager.heroInvis(room, pb, { target: inv.id }, t).ok);
    assert.ok(inv.invisible);
    assert.equal(manager.heroInvis(room, pb, { target: inv.id }, t).code, 'cooldown', 'recharge');
    assert.ok(eb.invisReadyAt > t + 55000 && eb.invisReadyAt <= t + 60000, '1 min');
  });

  await step('ses ennemis ne la voient plus ni ne la ciblent — sauf dans la zone d\'un détecteur', () => {
    game.noFog = false;
    const foe = army(pa.id, inv.x + 6, inv.z);
    assert.ok(!fog.viewFor(game, pa.id, t).armies.some((q) => q.id === inv.id), 'cachée à Alice');
    assert.ok(fog.viewFor(game, pb.id, t).armies.some((q) => q.id === inv.id), 'Akhenor la voit');
    assert.equal(manager.attack(room, pa, { id: foe.id, target: { kind: 'army', id: inv.id } }, t).code, 'bad_target');
    run(1);
    assert.ok(foe.autoTarget?.id !== inv.id, 'pas prise pour cible toute seule');
    // un détecteur d'Alice : une tourelle mobile à portée
    game.armies.push({ id: game.nextArmyId++, owner: pa.id, kind: 'turret', x: inv.x + 10, z: inv.z, men: 1, hp: 1500, maxHp: 1500, path: null, at: t, speed: 1, level: 1 });
    assert.ok(fog.viewFor(game, pa.id, t).armies.some((q) => q.id === inv.id), 'détectée');
    assert.ok(manager.attack(room, pa, { id: foe.id, target: { kind: 'army', id: inv.id } }, t).ok, 'attaquable une fois détectée');
    // le détecteur disparaît : la cible est perdue de vue
    game.armies.splice(game.armies.findIndex((q) => q.owner === pa.id && q.kind === 'turret'), 1);
    run(1);
    assert.ok(foe.target?.id !== inv.id && foe.autoTarget?.id !== inv.id, 'plus ciblée hors des détecteurs');
  });

  await step('à la fin de l\'Obscurité : visible, vitesse normale', () => {
    t = phaseStart('obscurite') + zones.CYCLE_PHASES.find((p) => p.id === 'obscurite').ms + 1000;
    for (const e of [ea, eb]) e.at = t;
    run(1);
    assert.ok(!inv.invisible, 'visible');
    assert.ok(!(inv.fastF > 1), 'vitesse normale');
  });

  console.log(`akhenor : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
