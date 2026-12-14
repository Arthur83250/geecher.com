'use strict';

// Rochers (étape 196) : certaines ressources de départ sont recouvertes d'un rocher (1000 PV) ; tant qu'il est là, elles ne
// s'exploitent pas ; une armée le détruit et libère la ressource. Les mêmes pour chaque joueur (équité).
// Usage :  node test/boulders.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const A = game.zones[pa.id];
  const ea = game.economy[pa.id];
  Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e6 }, workers: 500 });

  await step('3 rochers par départ (charbon, pétrole, uranium — étape 439 : plus sur les forêts), aux mêmes distances pour tous', () => {
    const idx = Object.keys(game.boulders).map(Number);
    assert.equal(idx.length, 3 * zones.START_ANCHORS.length);
    assert.ok(Object.values(game.boulders).every((hp) => hp === zones.BOULDER_HP));
    const sig = (c) => idx.map((i) => game.resources[i]).filter((r) => Math.hypot(r[1] - c[0], r[2] - c[1]) < 90)
      .map((r) => `${r[0]}:${Math.hypot(r[1] - c[0], r[2] - c[1]).toFixed(1)}`).sort().join(' ');
    const ref = sig(zones.START_ANCHORS[0]);
    assert.deepEqual(ref.split(' ').map((x) => x.split(':')[0]).sort(), ['coal', 'oil', 'uranium']);
    for (const c of zones.START_ANCHORS) assert.equal(sig(c), ref);
    assert.ok(last(a, 'game_start').boulders, 'annoncés au départ');
    tick(1);
    assert.ok(a.sent.filter((m) => m.type === 'economy').some((m) => m.boulders), 'et à chaque mise à jour');
  });

  // (étape 439 : plus de rocher sur les forêts — pour tester la mécanique, on en pose un sur une forêt de la zone de départ)
  const forest = game.resources.findIndex((r) => r && r[0] === 'forest' && Math.hypot(r[1] - A[0], r[2] - A[1]) < zones.CENTER_ZONE_RADII[1] - 4 && game.exploited[game.resources.indexOf(r)] === undefined);
  if (forest >= 0) game.boulders[forest] = zones.BOULDER_HP;

  await step('sous un rocher : la ressource ne s\'exploite pas', () => {
    assert.ok(forest !== undefined, 'une forêt à rocher dans la zone de départ');
    assert.equal(manager.exploit(room, pa, { index: forest }, t).code, 'boulder');
  });

  await step('une armée l\'attaque (cible neutre) et le détruit : la ressource se libère, tout le monde le sait', () => {
    if (!game.towers.some((q) => q.owner === pa.id && zones.isBarracks(q))) giveBarracks(game, pa.id);
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const q = game.armies.at(-1);
    const [, fx, fz] = game.resources[forest];
    Object.assign(q, { x: fx + 5, z: fz, path: null, at: t, men: 50, hp: 50 * zones.SOLDIER_HP });
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'boulder', index: forest } }, t).ok);
    tick(1);
    assert.ok(game.boulders[forest] < zones.BOULDER_HP, 'il perd des PV');
    tick(60);
    assert.equal(game.boulders[forest], undefined, 'détruit');
    assert.equal(q.target, null, 'l\'armée s\'arrête');
    assert.ok(a.sent.some((m) => m.type === 'destroyed' && m.events.some((e) => e.kind === 'boulder' && e.index === forest)));
    assert.equal(last(b, 'economy').boulders[forest], undefined);
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok, 'exploitable');
  });

  await step('étape 307 : les rochers du décor se brisent à tout moment (même hors de l\'Obscurité)', () => {
    const { ROCKS } = require('../src/biomes/abondance/terrain.js');
    assert.equal(Object.keys(game.rocks).length, ROCKS.length);
    const i = 0, k = ROCKS[i];
    const q = game.armies.find((x) => x.owner === pa.id);
    Object.assign(q, { x: k.x + k.r + 4.5, z: k.z, path: null, at: t, target: null, men: 50, hp: 50 * zones.SOLDIER_HP });
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'rock', index: i } }, t).ok);
    tick(1);
    assert.ok(game.rocks[i] < zones.ROCK_HP, 'entamé');
    q.target = null; game.rocks[i] = zones.ROCK_HP;
  });

  await step('une IA envoie une armée libre casser le rocher d\'une ressource de sa zone', async () => {
    const m = new RoomManager({ batchEconomy: false, placeMs: 50, closeDelayMs: 100, fog: false, instantBuilds: true });
    m.createRoom(fakeWs(), 'Humain', 'abondance');
    const r = [...m.rooms.values()][0];
    const h = r.sortedPlayers()[0];
    assert.ok(m.setSlot(r, h, { slot: 1, value: 'normal' }).ok);
    assert.ok(m.startGame(r, h).ok);
    await sleep(100);
    const g = r.game;
    const bot = r.sortedPlayers().find((p) => p.bot);
    const C = g.zones[bot.id];
    { const fi = g.resources.findIndex((r) => r && r[0] === 'forest' && Math.hypot(r[1] - C[0], r[2] - C[1]) < zones.CENTER_ZONE_RADII[1] - 4 && g.exploited[g.resources.indexOf(r)] === undefined); if (fi >= 0) g.boulders[fi] = zones.BOULDER_HP; } // (étape 439 : plus de rocher sur les forêts — on en pose un dans sa zone)
    let tb = g.startAt + 60000;
    g.armies = g.armies.filter((q) => q.owner !== bot.id);
    g.armies.push({ id: g.nextArmyId++, owner: bot.id, kind: 'infantry', x: C[0] + 12, z: C[1], men: 30, hp: 1500, maxHp: 1500, path: null, at: tb, speed: zones.ARMY_SPEED });
    let sent = null;
    for (let k = 0; k < 100 && !sent; k++) { tb += 200; m.tick(tb); sent = g.armies.find((q) => q.owner === bot.id && q.target?.kind === 'boulder'); }
    assert.ok(sent, 'une armée part vers un rocher');
    const rk = g.resources[sent.target.index];
    assert.ok(Math.hypot(rk[1] - C[0], rk[2] - C[1]) < zones.CENTER_ZONE_RADII[1], 'celui de sa zone de départ');
    m.shutdown?.();
  });

  console.log(`\n${n} vérifications réussies.`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
