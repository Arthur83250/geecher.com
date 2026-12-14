'use strict';

// Étape 281 : le décor maudit — pendant l'Obscurité seulement, les rochers du décor, la statue et les ruines se brisent et
// rapportent des ressources ; le passage se libère ; ce qui a été détruit réapparaît pendant l'Abondance suivante.
// Les objets de la nuit sont 50. Usage : node test/decor.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const pathfind = require('../src/biomes/abondance/pathfind.js');
const { ROCKS, DECOR } = require('../src/biomes/abondance/terrain.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const MIN = 60000;

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: false, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  let t = game.startAt + 2000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  manager.tick(t);
  const army = (owner, x, z, men = 100) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men, hp: men * 40, maxHp: men * 40, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };
  const ea = game.economy[pa.id];
  const statue = DECOR[0];

  await step('aucun avantage des dieux de l\'ombre actif', () => {
    assert.ok(Object.values(zones.HEROES).every((h) => !Object.keys(h.perks).some((k) => Object.values(zones.DARK_GOD_PERKS).some((p) => k in p))) /* (étape 449 : Valérion a ses propres avantages) */);
  });

  await step('pendant l\'Abondance : statue, ruines et arcs de triomphe debout, indestructibles (les rochers, eux, se brisent toujours)', () => {
    assert.equal(Object.keys(game.rocks).length, ROCKS.length);
    assert.equal(Object.keys(game.decor).length, DECOR.length);
    const count = (k) => DECOR.filter((d) => d.kind === k).length;
    assert.deepEqual([count('statue'), count('arch'), count('ruin'), count('temple')], [1, 2, 6, 10], 'étape 316 : 1 statue, 2 arcs, 6 ruines, 10 temples');
    const D = zones.NIGHT_DECOR;
    assert.deepEqual([D.statue.hp, D.arch.hp, D.ruin.hp, D.temple.hp], [6500, 3250, 1625, 650]);
    assert.deepEqual([D.statue.crystal, D.arch.crystal, D.ruin.crystal, D.temple.crystal], [10, 5, 2, 1]);
    assert.equal(DECOR.reduce((s, d) => s + D[d.kind].crystal, 0), 42, '7 cristaux par départ');
    const q = army(pa.id, statue.x + statue.r + 4, statue.z);
    for (let i = 0; i < DECOR.length; i++) assert.equal(manager.attack(room, pa, { id: q.id, target: { kind: 'decor', index: i } }, t).code, 'not_dark', `monument ${i} (${DECOR[i].kind}) indestructible hors Obscurité`);
    tick(2);
    assert.equal(Object.keys(game.decor).length, DECOR.length, 'tous debout');
    game.armies = game.armies.filter((x) => x !== q);
    assert.ok(pathfind.isWalkable(statue.x, statue.z), 'plus dans la grille fixe');
    const p = pathfind.findPath(statue.x - statue.r - 6, statue.z, statue.x + statue.r + 6, statue.z, [[statue.x, statue.z, statue.r + pathfind.PATH_CLEAR]]);
    assert.ok(!p.some(([x, z]) => Math.hypot(x - statue.x, z - statue.z) < statue.r), 'debout : elle se contourne');
  });

  game.forceDarkEvent = 'calme';
  game.cycleFrom = t - 9 * MIN - 500; // (l'Obscurité commence)
  tick(1);

  await step('étape 307 : le butin — des cristaux luminescents : statue 10, arc 5, ruines 2, amphore 1, rocher rien ; plus de cristaux, plus de PV', () => {
    assert.deepEqual(zones.rollNightLoot(zones.NIGHT_DECOR.statue.crystal), { crystal: 10 });
    assert.deepEqual(zones.rollNightLoot(zones.NIGHT_DECOR.arch.crystal), { crystal: 5 });
    assert.deepEqual(zones.rollNightLoot(zones.NIGHT_DECOR.ruin.crystal), { crystal: 2 });
    assert.deepEqual(zones.rollNightLoot(zones.NIGHT_RELICS.types.vase.crystal), { crystal: 1 });
    assert.equal(zones.rollNightLoot(zones.NIGHT_DECOR.rock.crystal), null);
    const D = zones.NIGHT_DECOR;
    assert.ok(D.statue.hp > D.arch.hp && D.arch.hp > D.ruin.hp, 'les PV suivent la récompense');
    assert.equal(zones.NIGHT_RELICS.spellChance, 0, 'plus de sorts pour l\'instant');
  });

  // Étape 317 : les objets de la nuit n'apparaissent plus ; pour tester ce qui reste de leur mécanique, on en pose à la main
  const seedRelics = (n = 8) => {
    const pf = require('../src/biomes/abondance/pathfind.js'), T = require('../src/biomes/abondance/terrain.js'), types = Object.keys(zones.NIGHT_RELICS.types);
    for (let x = -250; x <= 250 && game.relics.length < n; x += 23) for (let z = -250; z <= 250 && game.relics.length < n; z += 23) {
      if (![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dz]) => pf.isWalkable(x + dx, z + dz))) continue;
      if (Object.values(game.zones).some((c) => Math.hypot(c[0] - x, c[1] - z) < 45) || T.SOLIDS.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 6)) continue;
      if (game.resources.some((r) => r && Math.hypot(r[1] - x, r[2] - z) < 10) || game.relics.some((q) => Math.hypot(q.x - x, q.z - z) < 20)) continue;
      const type = types[game.relics.length % types.length], hp = zones.NIGHT_RELICS.types[type].hp;
      game.relics.push({ id: (game.nextRelicId = (game.nextRelicId ?? 0) + 1), type, x, z, hp, maxHp: hp, ry: 0 });
    }
  };
  await step('étape 317 : Obscurité — plus aucun objet de la nuit', () => {
    assert.equal(game.relics.length, 0);
    seedRelics();
  });

  await step('étape 320 : les météorites ne font aucun dégât aux monuments neutres', () => {
    const hp0 = DECOR.map((_, i) => game.decor[i]);
    for (const [i, k] of DECOR.entries()) (game.impacts ??= []).push({ id: 9000 + i, kind: 'meteor', x: k.x, z: k.z, r: 12, dmg: 5000, at: t + 100 });
    tick(1);
    assert.deepEqual(DECOR.map((_, i) => game.decor[i]), hp0);
  });

  await step('Obscurité : la statue se brise — 10 cristaux (étape 307), le passage se libère', () => {
    const q = army(pa.id, statue.x + statue.r + 3, statue.z, 200);
    q.hp = q.maxHp = 1e5;
    const c0 = ea.stock.crystal ?? 0;
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'decor', index: 0 } }, t).ok);
    tick(60);
    assert.equal(game.decor[0], undefined, 'brisée');
    assert.ok(a.sent.some((m) => m.type === 'destroyed' && m.events.some((e) => e.kind === 'decor' && e.index === 0 && e.to === pa.id && e.gift)));
    assert.ok((ea.stock.crystal ?? 0) - c0 >= 10 && (ea.stock.crystal ?? 0) - c0 < 11, `+${(ea.stock.crystal ?? 0) - c0} cristaux`);
    assert.ok(!a.sent.filter((m) => m.type === 'economy').at(-1).decor[0], 'tout le monde le sait');
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('un rocher du décor se brise aussi — étape 321 : il rapporte du bois (étape 500)', () => {
    const k = ROCKS[0];
    const q = army(pa.id, k.x + k.r + 3, k.z, 200);
    q.hp = q.maxHp = 1e5;
    { const e = ea; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; }
    const g0 = ea.stock.wood, n0 = a.sent.length;
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'rock', index: 0 } }, t).ok);
    tick(30);
    assert.equal(game.rocks[0], undefined);
    const ev = a.sent.slice(n0).flatMap((m) => m.events ?? []).find((e) => e.kind === 'rock');
    assert.ok(ev && ev.to === pa.id && ev.gift.wood >= zones.ROCK_WOOD[0] && ev.gift.wood <= zones.ROCK_WOOD[1], JSON.stringify(ev));
    assert.ok(Math.abs(ea.stock.wood - g0 - ev.gift.wood) < 5, `bois : +${ea.stock.wood - g0}`);
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('étape 283 : des guerriers s\'approchent jusqu\'au bord d\'un objet de la nuit avant de frapper', () => {
    const r = game.relics[1];
    const q = army(pa.id, r.x, r.z, 10);
    { const path = require('../src/biomes/abondance/pathfind.js').findPath(r.x, r.z, r.x + 30, r.z + 30, null); const e = path.at(-1); Object.assign(q, { x: e[0], z: e[1] }); }
    const hp0 = r.hp;
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'relic', id: r.id } }, t).ok);
    tick(30);
    const p = zones.armyPosAt(q, t);
    assert.ok(r.hp < hp0 || !game.relics.includes(r), `il frappe (${JSON.stringify({ p, r: [r.x, r.z], tg: q.target, path: q.path })})`);
    assert.ok(Math.hypot(p.x - r.x, p.z - r.z) <= zones.NIGHT_RELICS.types[r.type].r * 0.8 + zones.armyBodyRadius(q) + 1.7, `au contact (${Math.hypot(p.x - r.x, p.z - r.z).toFixed(1)} m)`);
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('fin de l\'Obscurité : une armée qui frappait le décor s\'arrête', () => {
    const r = DECOR[1];
    const q = army(pa.id, r.x + r.r + 3, r.z, 5);
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'decor', index: 1 } }, t).ok);
    game.cycleFrom = t - 13 * MIN - 100; // (fin de l'Obscurité : l'Abondance revient)
    tick(1);
    assert.equal(q.target, null);
    assert.ok(game.decor[1] > 0);
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('Abondance : le décor détruit réapparaît au cours de la phase', () => {
    assert.ok(game.regrow['decor:0'] !== undefined, 'programmé');
    assert.equal(game.regrow['rock:0'], undefined, 'pas le rocher (étape 307 : il ne revient plus)');
    assert.ok(game.regrow['decor:0'] <= t + 6 * MIN);
    for (const k of Object.keys(game.regrow)) game.regrow[k] = t + 500;
    tick(1);
    assert.ok(game.decor[0] === zones.NIGHT_DECOR.statue.hp, 'la statue est revenue');
    assert.equal(game.rocks[0], undefined, 'le rocher, lui, ne revient pas');
  });

  console.log(`decor : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
