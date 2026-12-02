'use strict';

// Étape 279 : les objets de la nuit (ressources ou sorts : marque, folie) et les avantages des dieux de l'ombre pendant
// l'Obscurité — Séléna (marque, contrôle d'une armée folle), Akhenor (éclipse, météorites qui soignent), Néoptis (bouclier),
// Thibalde (butin de la nuit, garde des traîtres). Usage : node test/night.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
// (étape 281 : les avantages des dieux de l'ombre sont mis de côté — remis ici le temps du test, le code est resté en place)
assert.ok(Object.values(zones.HEROES).every((h) => !Object.keys(h.perks).some((k) => Object.values(zones.DARK_GOD_PERKS).some((p) => k in p))) /* (étape 449 : Valérion a ses propres avantages) */, 'aucun avantage actif');
for (const [k, p] of Object.entries(zones.DARK_GOD_PERKS)) zones.HEROES[k].perks = { ...p };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const MIN = 60000;

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: true, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  pa.team = 'Thibalde'; pb.team = 'Séléna';
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  let t = game.startAt + 2000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  manager.tick(t);
  game.forceDarkEvent = 'meteor';
  game.cycleFrom = t - 9 * MIN - 500; // (l'Obscurité commence)
  tick(1);
  game.impacts = []; // (pas de météorites dans ces tests, sauf celles qu'on lance)
  const lastView = (ws) => ws.sent.filter((m) => m.type === 'economy').at(-1);
  const army = (owner, x, z, men = 40) => { const q = { id: game.nextArmyId++, owner, kind: 'infantry', x, z, men, hp: men * 40, maxHp: men * 40, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(q); return q; };
  const noSky = () => { game.forceDarkEvent = 'eclipse'; game.darkEvent.kind = 'eclipse'; };
  noSky();

  // Étape 317 : les objets de la nuit n'apparaissent plus ; pour tester ce qui reste de leur mécanique, on en pose à la main
  const seedRelics = (n = 8) => {
    const pf = require('../src/abondance/pathfind.js'), T = require('../src/abondance/terrain.js'), types = Object.keys(zones.NIGHT_RELICS.types);
    for (let x = -250; x <= 250 && game.relics.length < n; x += 23) for (let z = -250; z <= 250 && game.relics.length < n; z += 23) {
      if (![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dz]) => pf.isWalkable(x + dx, z + dz))) continue;
      if (Object.values(game.zones).some((c) => Math.hypot(c[0] - x, c[1] - z) < 45) || T.SOLIDS.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 6)) continue;
      if (game.resources.some((r) => r && Math.hypot(r[1] - x, r[2] - z) < 10) || game.relics.some((q) => Math.hypot(q.x - x, q.z - z) < 20)) continue;
      const type = types[game.relics.length % types.length], hp = zones.NIGHT_RELICS.types[type].hp;
      game.relics.push({ id: (game.nextRelicId = (game.nextRelicId ?? 0) + 1), type, x, z, hp, maxHp: hp, ry: 0 });
    }
  };
  await step('étape 317 : plus aucun objet de la nuit pendant l\'Obscurité (seuls les monuments neutres se récoltent)', () => {
    assert.equal(game.relics.length, 0);
    tick(0.4);
    assert.equal((lastView(a).relics ?? []).length, 0);
    seedRelics(24);
    assert.ok(game.relics.length >= 12, `${game.relics.length} objets posés pour la suite`);
  });

  const breakOne = (q, chance, rnd) => {
    const r = game.relics[0];
    Object.assign(q, { x: r.x + 3, z: r.z, path: null, at: t, men: 100, hp: Math.max(q.hp, 4000), maxHp: Math.max(q.maxHp, 4000) });
    zones.NIGHT_RELICS.spellChance = chance;
    const real = Math.random;
    if (rnd !== undefined) Math.random = () => rnd;
    try { assert.ok(manager.attack(room, { id: q.owner }, { id: q.id, target: { kind: 'relic', id: r.id } }, t).ok); tick(25); } finally { Math.random = real; }
    assert.ok(!game.relics.includes(r), 'brisé');
    return r;
  };

  await step('briser un objet : des cristaux luminescents (étape 307), le nombre de son type ; plus d\'or', () => {
    const q = army(pb.id, 0, 0);
    const eb = game.economy[pb.id];
    eb.rates = Object.fromEntries(Object.keys(eb.rates ?? {}).map((k) => [k, 0]));
    game.relics.sort((u, v) => zones.NIGHT_RELICS.types[v.type].crystal - zones.NIGHT_RELICS.types[u.type].crystal); // (un objet qui en donne)
    game.relics.unshift(game.relics.splice(game.relics.findIndex((q2) => q2.type === 'vase' || q2.type === 'urn'), 1)[0]);
    const g0 = eb.gold, c0 = eb.stock.crystal ?? 0;
    const r = breakOne(q, 0);
    assert.equal((eb.stock.crystal ?? 0) - c0, zones.NIGHT_RELICS.types[r.type].crystal, 'ses cristaux');
    assert.ok(eb.gold - g0 < 5, 'pas d\'or');
  });

  await step('Thibalde : un objet ne lui jette jamais de sort', () => {
    const q = army(pa.id, 0, 0);
    const ea = game.economy[pa.id], g0 = ea.gold;
    breakOne(q, 1, 0.1);
    assert.ok(!q.marked && !q.mad, 'pas de sort');
    assert.ok(ea.gold - g0 < 5, 'pas d\'or (étape 307)');
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('la marque : Séléna voit l\'armée marquée à travers le brouillard, jusqu\'à la fin de l\'Obscurité', () => {
    pa.team = 'Valérion'; game.teams[pa.id] = 'Valérion';
    const q = army(pa.id, 0, 0);
    breakOne(q, 1, 0.1);
    assert.ok(q.marked, 'marquée');
    Object.assign(q, { x: game.zones[pa.id][0] + 6, z: game.zones[pa.id][1], path: null, at: t });
    tick(0.6);
    assert.ok(lastView(b).armies.some((x) => x.id === q.id), 'Séléna la voit (chez Alice, hors de sa vision)');
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('la folie, avec Séléna : elle contrôle l\'armée 20 s, puis elle revient à son propriétaire', () => {
    const q = army(pa.id, 0, 0);
    breakOne(q, 1, 0.9);
    assert.ok(q.mad, 'folle');
    assert.equal(q.owner, pb.id, 'à Séléna');
    assert.ok(manager.moveArmy(room, pb, { id: q.id, x: q.x + 5, z: q.z }, t).ok, 'Séléna la commande');
    assert.equal(manager.moveArmy(room, pa, { id: q.id, x: q.x, z: q.z }, t).code, 'not_yours', 'Alice ne la commande plus');
    tick(21);
    assert.equal(q.owner, pa.id, 'revenue à Alice');
    assert.ok(!q.mad);
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('la folie, sans Séléna : 20 s incontrôlable, elle frappe l\'armée la plus proche (même alliée)', () => {
    game.teams[pb.id] = 'Valérion'; pb.team = 'Valérion';
    const q = army(pa.id, 0, 0);
    breakOne(q, 1, 0.9);
    assert.ok(q.mad && !q.mad.by && q.owner === pa.id);
    assert.equal(manager.moveArmy(room, pa, { id: q.id, x: q.x, z: q.z }, t).code, 'army_mad');
    const p = zones.armyPosAt(q, t);
    const mate = army(pa.id, p.x + 4, p.z);
    for (const o of game.armies) if (o !== q && o !== mate && Math.hypot(zones.armyPosAt(o, t).x - p.x, zones.armyPosAt(o, t).z - p.z) < 35) Object.assign(o, { x: o.x + 200, path: null, at: t }); // (seule voisine : sa propre armée)
    const hp0 = mate.hp;
    tick(4);
    assert.ok(mate.hp < hp0, 'elle frappe sa propre armée');
    tick(18);
    assert.ok(!q.mad, 'guérie');
    game.armies = game.armies.filter((x) => x !== q && x !== mate);
  });

  await step('Néoptis : bouclier — dégâts reçus ÷ 2 pendant l\'Obscurité', () => {
    const measure = (team) => {
      game.teams[pb.id] = team;
      const foe = army(pa.id, 0, 0, 40), mine = army(pb.id, 4, 0, 40);
      foe.target = { kind: 'army', id: mine.id };
      const h = mine.hp;
      tick(2);
      game.armies = game.armies.filter((x) => x !== foe && x !== mine);
      return h - mine.hp;
    };
    const d1 = measure('Néoptis'), d2 = measure('Kleomène');
    assert.ok(d1 > 0 && Math.abs(d1 / d2 - 0.5) < 0.15, `÷ 2 (${d1} contre ${d2})`);
  });

  await step('Akhenor : météorites qui soignent ses armées (moitié des dégâts), ses bâtiments épargnés ; éclipse : vision × 1,2', () => {
    game.teams[pb.id] = 'Akhenor';
    const q = army(pb.id, 0, 0, 40);
    q.hp = 800;
    const c = game.zones[pb.id], hc = game.hp.centers[pb.id];
    game.impacts = [{ id: 900, kind: 'meteor', x: 0, z: 0, r: 6, dmg: 300, at: t + 50 }, { id: 901, kind: 'meteor', x: c[0], z: c[1], r: 8, dmg: 300, at: t + 50 }];
    tick(0.6);
    assert.equal(q.hp, 950, 'soignée de 150');
    assert.equal(game.hp.centers[pb.id], hc, 'centre épargné');
    game.darkEvent.kind = 'eclipse'; tick(0.4);
    assert.equal(game.visionMultFor?.[pb.id], 1.2);
    const r = zones.visionCircles(game, pb.id, t).find(([x, z]) => x === c[0] && z === c[1])[2];
    assert.ok(Math.abs(r - zones.zoneRadiusAt(game.economy[pb.id].zone, t) * 1.2) < 1e-6, 'vision × 1,2');
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('Thibalde : la garde — une armée ennemie dans sa zone est révélée et ralentie ; le butin de la nuit', () => {
    pa.team = 'Thibalde'; game.teams[pa.id] = 'Thibalde';
    const c = game.zones[pa.id];
    const q = army(pb.id, c[0] + 8, c[1] + 2);
    const s0 = q.speed;
    tick(1);
    assert.equal(q.guardBy, pa.id, 'révélée');
    assert.ok(Math.abs(q.speed - s0 * 0.6) < 1e-9, 'ralentie');
    Object.assign(q, { x: 0, z: 0, path: null, at: t });
    tick(1);
    assert.equal(q.guardBy, undefined, 'sortie de sa zone');
    assert.ok(Math.abs(q.speed - s0) < 1e-9, 'vitesse normale');
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('Thibalde : le butin de la nuit — un bâtiment ennemi détruit lui rapporte un quart de ses PV max en or', () => {
    game.teams[pb.id] = 'Kleomène';
    const tw = { id: game.nextTowerId++, owner: pb.id, x: 30, z: 30, type: 'tower' };
    game.towers.push(tw);
    game.hp.towers[tw.id] = 5;
    const q = army(pa.id, 34, 30);
    q.target = { kind: 'tower', id: tw.id };
    const ea = game.economy[pa.id], g0 = ea.gold;
    tick(2);
    assert.ok(!game.towers.includes(tw), 'détruite');
    assert.equal(Math.round(ea.gold - g0), Math.round(zones.towerMaxHp(game.economy[pb.id]) * zones.NIGHT_PILLAGE));
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('étape 282 : le sort frappe l\'unité qui a porté le coup fatal, même de loin (canonniers)', () => {
    for (const k of Object.keys(zones.HEROES)) zones.HEROES[k].perks = {};
    const r = game.relics[0];
    const melee = army(pb.id, r.x + 2, r.z, 1); // (elle frappe un peu, mais pas le dernier coup)
    const arch = army(pa.id, r.x + 10, r.z, 100);
    Object.assign(arch, { kind: 'archer', hp: 1e5, maxHp: 1e5 });
    r.hp = 30;
    zones.NIGHT_RELICS.spellChance = 1;
    const real = Math.random;
    Math.random = () => 0.1;
    try {
      assert.ok(manager.attack(room, pa, { id: arch.id, target: { kind: 'relic', id: r.id } }, t).ok);
      tick(6);
    } finally { Math.random = real; }
    assert.ok(!game.relics.includes(r), 'brisé');
    assert.ok(arch.marked, 'le canonnier, qui a porté le coup fatal, est marqué');
    assert.ok(!melee.marked);
    game.armies = game.armies.filter((x) => x !== arch && x !== melee);
  });

  await step('fin de l\'Obscurité : les objets disparaissent, les marques s\'effacent', () => {
    const q = army(pa.id, 0, 0); q.marked = true;
    game.cycleFrom = t - 13 * MIN - 500;
    tick(1);
    assert.equal(game.relics.length, 0);
    assert.ok(!q.marked);
  });

  console.log(`night : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
