'use strict';

// Temps de production (étapes 106-108) : exploitations, tours, améliorations, armées, soldats, mines, anti-missiles, missile.
// Usage :  node test/builds.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const pathfind = require('../src/biomes/abondance/pathfind.js');
const { giveBarracks } = require('./_barracks.js'); // (étape 133)

const sec = (key) => zones.buildMs(key) / 1000; // temps de production (s)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, placeMs: 100, closeDelayMs: 150, fog: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  const tick = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const ea = game.economy[pa.id];
  const readyInf = () => (game.towers ?? []).reduce((n, q) => n + (q.owner === pa.id ? q.ready?.infantry ?? 0 : 0), 0) + (ea.ready?.infantry ?? 0); // (étape 398)
  Object.assign(ea, { at: t, workers: 500, stock: { wood: 1e5, coal: 1e5, oil: 1e5, uranium: 1e5, crystal: 0 } });
  for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
  const A = game.zones[pa.id];
  const barracks = giveBarracks(game, pa.id);

  await step('exploitation (étape 144) : un convoi d\'ouvriers part du centre ; le chantier (20 s pour une forêt) commence à son arrivée, puis elle produit', () => {
    const forest = game.resources.findIndex((r) => r[0] === 'forest' && Math.hypot(r[1] - A[0], r[2] - A[1]) < zones.CENTER_ZONE_RADII[1] - 4);
    const w0 = ea.workers;
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok);
    assert.equal(game.exploited[forest], pa.id, 'réservée tout de suite');
    assert.equal(ea.workers, w0 - zones.EXPLOIT.forest.workers, 'les ouvriers partent');
    const convoy = game.armies.find((q) => zones.isConvoy(q) && q.convoy.index === forest);
    assert.ok(convoy, 'un convoi d\'ouvriers');
    assert.equal(convoy.hp, zones.EXPLOIT.forest.workers * 25, '25 PV par ouvrier');
    assert.ok(Math.hypot(convoy.x - A[0], convoy.z - A[1]) < 10, 'il part du centre de commandement' /* (étape 339 : devant ses murs) */);
    assert.ok(!game.builds.some((q) => q.kind === 'exploit' && q.ref === forest), 'pas encore de chantier');
    assert.equal(manager.moveArmy(room, pa, { id: convoy.id, x: A[0], z: A[1] }, t).code, 'bad_target', 'il ne se commande pas');
    assert.equal(manager.exploit(room, pa, { index: forest }, t).code, 'already_exploited', 'pas deux fois');
    tick((convoy.arriveAt - t) / 1000 + 0.4);
    assert.ok(!game.armies.includes(convoy), 'arrivé : le convoi disparaît');
    assert.equal(ea.rates.wood, 0, 'pas encore de production');
    assert.ok(last(a, 'economy').builds.some((q) => q.kind === 'exploit' && q.ref === forest), 'le chantier commence à son arrivée');
    tick(sec('exploit:forest') - 0.6);
    assert.equal(ea.rates.wood, 0, 'toujours en chantier');
    tick(0.8);
    assert.equal(ea.rates.wood, 1, 'fini : elle produit');
    assert.ok(!game.builds.some((q) => q.kind === 'exploit'));
    // Un convoi détruit en route : ouvriers perdus, ressource libérée
    const f2 = game.resources.findIndex((r, i) => r[0] === 'forest' && game.exploited[i] === undefined && Math.hypot(r[1] - A[0], r[2] - A[1]) < zones.CENTER_ZONE_RADII[1] - 4);
    if (f2 >= 0) {
      ea.workers += 5;
      const w1 = ea.workers;
      assert.ok(manager.exploit(room, pa, { index: f2 }, t).ok);
      const c2 = game.armies.find((q) => zones.isConvoy(q) && q.convoy.index === f2);
      game.armies = game.armies.filter((q) => q !== c2); // (détruit)
      tick(0.4);
      assert.equal(game.exploited[f2], undefined, 'ressource libérée');
      assert.equal(ea.workers, w1 - zones.EXPLOIT.forest.workers, 'les ouvriers sont perdus');
      assert.ok(!game.builds.some((q) => q.kind === 'exploit' && q.ref === f2), 'pas de chantier');
    }
    ea.rates.wood = 1;
  });

  await step('amélioration du centre : payée tout de suite, appliquée au bout de 30 s ; pas deux fois en même temps', () => {
    { const e = ea; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; } // (stock figé)
    ea.workers = Math.max(ea.workers, 20); ea.stock.wood = Math.round(Math.max(ea.stock.wood ?? 0, 500));
    const w0 = ea.workers, b0 = ea.stock.wood;
    assert.ok(manager.upgrade(room, pa, { id: 'cc2' }, t).ok);
    assert.equal(b0 - ea.stock.wood, 100, 'payée (100 bois)');
    assert.equal(w0 - ea.workers, 0, "ni d'ouvriers");
    assert.equal(ea.ccLevel, 1, 'pas encore');
    assert.equal(manager.upgrade(room, pa, { id: 'cc2' }, t).code, 'building', 'déjà en cours');
    tick(sec('upgrade:cc2') - 1);
    assert.equal(ea.ccLevel, 1, 'pas encore');
    tick(1.2);
    assert.equal(ea.ccLevel, 2, 'niveau 1 ⭐');
  });

  await step('PV des chantiers (étape 134) : 10 % au début, gagnés au fil de la construction ; les dégâts subis restent ; pas de réparation pendant le chantier', () => {
    const forest = game.resources.findIndex((r, i) => r[0] === 'forest' && game.exploited[i] === undefined && Math.hypot(r[1] - A[0], r[2] - A[1]) < zones.CENTER_ZONE_RADII[1] - 4);
    ea.workers += 5;
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok);
    for (let k = 0; k < 600 && !game.builds.some((q) => q.kind === 'exploit' && q.ref === forest); k++) tick(0.2); // (le convoi d'ouvriers arrive : étape 144)
    const max = zones.exploitHp('forest') * (ea.hpMult ?? 1);
    assert.ok(Math.abs(game.hp.exploits[forest] - Math.round(max * zones.BUILD_HP_START)) <= max * 0.02, '10 % au début');
    tick(sec('exploit:forest') / 2);
    const mid = game.hp.exploits[forest];
    assert.ok(Math.abs(mid - max * (zones.BUILD_HP_START + (1 - zones.BUILD_HP_START) / 2)) <= max * 0.03, `la moitié du reste à mi-chantier (${mid})`);
    if ((ea.ccLevel ?? 1) >= 2) assert.equal(manager.repair(room, pa, { target: { kind: 'exploit', index: forest } }, t).code, 'building', 'pas de réparation pendant le chantier');
    game.hp.exploits[forest] -= 20; // une attaque
    tick(sec('exploit:forest') / 2 + 0.4);
    assert.ok(!game.builds.some((q) => q.kind === 'exploit' && q.ref === forest), 'fini');
    assert.equal(game.hp.exploits[forest], max - 20, 'les dégâts subis restent');
  });

  await step('évolution du centre (étape 525) : il gagne ses PV en plus d\'un coup, à la fin de l\'évolution', () => {
    const hp0 = game.hp.centers[pa.id] = zones.centerMaxHp(ea.ccLevel) - 100; // (abîmé)
    const lvl = ea.ccLevel;
    const id = Object.keys(zones.CENTER_LEVEL_UP).find((k) => zones.UPGRADES[k].fromLevel === lvl);
    Object.assign(ea, { stock: { wood: 1e5, coal: 1e5, oil: 1e5, uranium: 1e5, crystal: 0 } });
    assert.ok(manager.upgrade(room, pa, { id }, t).ok);
    const gain = zones.centerMaxHp(lvl + 1) - zones.centerMaxHp(lvl);
    tick(sec(`upgrade:${id}`) / 2);
    assert.equal(game.hp.centers[pa.id], hp0, 'rien de gagné à mi-évolution');
    assert.equal(ea.ccLevel, lvl, 'pas encore');
    tick(sec(`upgrade:${id}`) / 2 + 0.4);
    assert.equal(ea.ccLevel, lvl + 1);
    assert.equal(game.hp.centers[pa.id], hp0 + gain, 'les 100 PV perdus le restent');
    game.hp.centers[pa.id] = zones.centerMaxHp(ea.ccLevel);
  });

  await step('armées : construites au centre l\'une après l\'autre (20 s chacune pour l\'infanterie)', () => {
    const before = game.armies.length;
    assert.ok(manager.buildArmy(room, pa, t).ok);
    assert.ok(manager.buildArmy(room, pa, t).ok);
    assert.equal(game.armies.length, before, 'pas encore là');
    tick(sec('army:infantry') + 0.2);
    assert.equal(game.armies.length, before + 1, 'la première');
    tick(sec('army:infantry'));
    assert.equal(game.armies.length, before + 2, 'puis la deuxième');
  });

  await step('pause : les constructions s\'arrêtent aussi', () => {
    while (manager.buildArmy(room, pa, t).ok) tick(sec('army:infantry') + 0.2); // (jusqu'au maximum : pas d'armée de départ depuis l'étape 139)
    assert.equal(manager.buildArmy(room, pa, t).code, 'army_limit', '3 infanteries au plus (étape 132)');
    game.armies.splice(game.armies.findIndex((q) => q.owner === pa.id), 1); // (on en retire une pour la suite)
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const bd = game.builds.find((q) => q.kind === 'army');
    const left = bd.until - t;
    assert.ok(manager.pause(room, pa, t).ok);
    t += 30000;
    assert.ok(manager.resume(room, pa, t).ok);
    assert.equal(bd.until - t, left, 'le temps restant est gardé');
    tick(sec('army:infantry') + 0.2);
  });

  await step('recrues (étape 386) : commandées à une caserne — une file par type ; les soldats arrivent un par un', () => {
    const army = game.armies.find((q) => q.owner === pa.id && (q.kind ?? 'infantry') === 'infantry');
    const men0 = army.men, per = zones.buildMs('soldier:infantry');
    const total = () => army.men + readyInf(); // (dans l'armée, ou dans la réserve de sa caserne s'il est loin)
    const t0 = total();
    assert.ok(manager.recruit(room, pa, { id: army.id, qty: 2 }, t).ok);
    assert.equal(total(), t0, 'pas tout de suite');
    const bd = game.builds.find((q) => q.kind === 'train' && q.armyKind === 'infantry');
    assert.ok(bd && bd.count === 2 && bd.until - t === per, 'formés dans une caserne, un par un');
    assert.ok(manager.recruit(room, pa, { id: army.id, qty: 3 }, t).ok);
    assert.equal(game.builds.filter((q) => q.kind === 'train').length, 1, 'une seule file pour ce type');
    assert.equal(bd.count, 5, 'la file s\'allonge');
    assert.equal(manager.recruit(room, pa, { id: army.id, qty: zones.ARMY_MAX_MEN - men0 + 1 }, t).code, 'army_too_many');
    tick(per / 1000 + 0.2);
    assert.equal(total(), t0 + 1, 'le premier');
    tick(4 * per / 1000);
    assert.equal(total(), t0 + 5, 'tous');
    assert.ok(!game.builds.some((q) => q.kind === 'train'), 'file terminée');
  });

  await step('caserne (étape 133) : 30 s de chantier (pas d\'armée avant) ; chaque caserne produit pour elle-même (étape 386)', () => {
    ea.stock.wood = 1e6;
    let res = null;
    const w0 = ea.workers, owned0 = game.towers.filter((q) => q.owner === pa.id && zones.isBarracks(q)).length;
    for (let k = 0; k < 48 && !res?.ok; k++) res = manager.buildBarracks(room, pa, { x: A[0] + Math.cos(k / 7.6) * 20, z: A[1] + Math.sin(k / 7.6) * 20 }, t);
    assert.ok(res?.ok, 'posée');
    const bk = game.towers.find((q) => q.id === res.id);
    // Étape 146 : 10 ouvriers partent du centre en convoi ; le chantier commence à leur arrivée
    assert.equal(w0 - ea.workers, zones.barracksWorkers(owned0), 'ses ouvriers (étape 213 : 5 pour la première, 10 ensuite)');
    const convoy = game.armies.find((q) => zones.isConvoy(q) && q.convoy?.tower === bk.id);
    assert.ok(convoy && bk.awaiting, 'les ouvriers sont en route ; la caserne attend');
    assert.equal(zones.towerRangeAt(bk, ea, t), 0, 'pas encore de zone');
    assert.equal(game.hp.towers[bk.id], undefined, 'pas encore de PV (rien à attaquer)');
    tick((convoy.arriveAt - t) / 1000 + 0.4);
    assert.ok(!bk.awaiting && !game.armies.includes(convoy), 'arrivés : le chantier commence');
    assert.equal(zones.towerRangeAt(bk, ea, t), 0, 'en chantier : pas de zone');
    assert.ok(last(a, 'economy').builds.some((q) => q.kind === 'barracks' && q.ref === bk.id), 'le chantier est annoncé');
    const bmax = zones.barracksMaxHp(ea);
    assert.ok(Math.abs(game.hp.towers[bk.id] - Math.round(bmax * zones.BUILD_HP_START)) <= bmax * 0.03, 'en chantier : 10 % de ses PV (étape 134), destructible');
    tick(sec('barracks') / 2);
    assert.ok(Math.abs(game.hp.towers[bk.id] - bmax * 0.55) <= bmax * 0.03, `ses PV montent pendant le chantier (${game.hp.towers[bk.id]})`);
    // (étape 386 : chaque caserne produit pour elle-même — en chantier, elle ne produit rien)
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'saboteur', barracks: bk.id }).code, 'barracks_building');
    tick(sec('barracks') / 2 + 0.2);
    assert.equal(game.hp.towers[bk.id], bmax, 'finie : tous ses PV');
    assert.equal(zones.towerRangeAt(bk, ea, t), zones.barracksRange(ea), 'finie : sa zone (selon le niveau du centre)');
    // Deux casernes : chacune sa file (les deux armées sont construites en même temps)
    game.armies = game.armies.filter((q) => q.owner !== pa.id || q.kind !== 'archer');
    Object.assign(ea, { ccLevel: Math.max(ea.ccLevel, 3) });
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer', barracks: barracks.id }).ok);
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer', barracks: bk.id }).ok);
    const q2 = game.builds.filter((q) => q.kind === 'army');
    assert.equal(q2.length, 2);
    assert.ok(q2.every((q) => q.from === t), 'en parallèle');
    // Étape 386 : un autre type dans la même caserne avance EN MÊME TEMPS (une file par type, pas une seule file)
    game.armies = game.armies.filter((q) => q.owner !== pa.id || q.kind !== 'saboteur');
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'saboteur', barracks: bk.id }).ok);
    const sab = game.builds.find((q) => q.kind === 'army' && q.ref === 'saboteur');
    assert.ok(sab.at === bk.id && sab.from === t, 'un autre type : en même temps, dans cette caserne');
    // bk détruite : ce qu'elle produisait est perdu ; l'autre caserne continue
    game.hp.towers[bk.id] = 1;
    const foe = { id: 9200, owner: pb.id, kind: 'infantry', x: bk.x + 5, z: bk.z, men: 50, hp: 2500, maxHp: 2500, path: null, at: t, speed: 1.5, target: { kind: 'tower', id: bk.id } };
    game.armies.push(foe);
    tick(1);
    assert.ok(!game.towers.some((q) => q.id === bk.id), 'caserne détruite');
    game.armies = game.armies.filter((q) => q !== foe);
    const before = game.armies.filter((q) => q.owner === pa.id && q.kind === 'archer').length;
    tick(sec('army:archer'));
    const after = game.armies.filter((q) => q.owner === pa.id && q.kind === 'archer');
    assert.equal(after.length, before + 1, 'l\'armée de la caserne restante arrive');
    assert.ok(Math.hypot(after.at(-1).x - barracks.x, after.at(-1).z - barracks.z) <= zones.BARRACKS_SPAWN + 1e-6, 'autour de sa caserne');
    assert.ok(!game.builds.some((q) => q.kind === 'army'), 'celles de la caserne détruite sont perdues');
  });

  await step('soldats (étapes 136-137 ; étape 386 : formés dans UNE caserne) ; prêts, ils vont dans la réserve du joueur (par type) ; n\'importe quelle armée de ce type les récupère dans la zone d\'une caserne', () => {
    const b2 = giveBarracks(game, pa.id);
    game.builds = game.builds.filter((q) => q.kind !== 'army');
    for (const q of game.towers) if (q.ready) delete q.ready.infantry; // (étape 386 : la réserve repart de zéro)
    const infantry = game.armies.filter((q) => q.owner === pa.id && (q.kind ?? 'infantry') === 'infantry');
    const army = infantry[0];
    const per = zones.buildMs('soldier:infantry');
    // Toutes les infanteries partent loin de toute caserne
    const farFrom = (k0) => { for (let k = k0; k < k0 + 64; k++) { const p = [A[0] + Math.cos(k / 10) * 150, A[1] + Math.sin(k / 10) * 150]; if (pathfind.isWalkable(p[0], p[1]) && game.towers.every((q) => Math.hypot(q.x - p[0], q.z - p[1]) > 60)) return p; } return null; };
    infantry.forEach((q, i) => { const p = farFrom(i * 7); Object.assign(q, { x: p[0], z: p[1], path: null, at: t }); });
    const men0 = army.men;
    assert.ok(manager.recruit(room, pa, { id: army.id, qty: 4 }, t).ok, 'demandés hors zone : accepté');
    const order = game.builds.find((q) => q.kind === 'train' && q.armyKind === 'infantry');
    assert.equal(order.until - t, per, 'une caserne : un soldat à la fois');
    tick(per / 1000 + 0.2);
    assert.equal(readyInf(), 1, 'un soldat prêt dans la réserve');
    assert.equal(army.men, men0, 'l\'armée est loin : il attend');
    tick(per / 1000 * 3);
    assert.equal(readyInf(), 4, 'les 4 prêts');
    assert.ok(!game.builds.some((q) => q.kind === 'train'), 'commande terminée (la réserve reste)');
    const near = (b) => { for (let k = 0; k < 32; k++) { const q = [b.x + Math.cos(k / 5) * 7, b.z + Math.sin(k / 5) * 7]; if (pathfind.isWalkable(q[0], q[1])) return q; } return [b.x + 6, b.z]; };
    // Une AUTRE infanterie, complète, passe à la caserne : elle ne prend rien
    const other = infantry[1] ?? (() => { const q = { ...army, id: 9300, men: zones.ARMY_MAX_MEN, hp: 5000, maxHp: 5000 }; game.armies.push(q); return q; })();
    const save = other.men;
    Object.assign(other, { men: zones.ARMY_MAX_MEN });
    const bkR = game.towers.find((q) => q.ready?.infantry > 0) ?? b2; // (étape 398 : là où ils ont été formés)
    const h1 = near(bkR);
    Object.assign(other, { x: h1[0], z: h1[1], path: null, at: t });
    tick(0.4);
    assert.equal(readyInf(), 4, 'une armée complète ne récupère rien');
    // Pas complète : c'est elle qui les récupère (pas forcément celle qui les a demandés)
    Object.assign(other, { men: zones.ARMY_MAX_MEN - 3 });
    tick(0.4);
    assert.equal(other.men, zones.ARMY_MAX_MEN, 'elle en prend 3 (jusqu\'à son maximum)');
    assert.equal(readyInf(), 1, 'il en reste 1');
    other.men = save;
    const fo = farFrom(40); Object.assign(other, { x: fo[0], z: fo[1], path: null, at: t });
    // La première revient : elle récupère le reste
    const h2 = near(bkR);
    Object.assign(army, { x: h2[0], z: h2[1], path: null, at: t });
    tick(0.4);
    assert.equal(army.men, men0 + 1, 'de retour dans la zone d\'une caserne : elle récupère ce qui reste');
    assert.ok(!readyInf(), 'réserve vide');
    // Dans la zone : ils arrivent au fur et à mesure
    assert.ok(manager.recruit(room, pa, { id: army.id, qty: 2 }, t).ok);
    tick(per / 1000 + 0.2);
    assert.equal(army.men, men0 + 2, 'un par un');
    tick(per / 1000);
    assert.equal(army.men, men0 + 3);
    // Sans caserne : impossible
    const kept = game.towers;
    game.towers = game.towers.filter((q) => !(q.owner === pa.id && zones.isBarracks(q)));
    assert.equal(manager.recruit(room, pa, { id: army.id, qty: 1 }, t).code, 'no_barracks');
    game.towers = kept;
    game.armies = game.armies.filter((q) => q.id !== 9300);
  });

  await step('armée détruite pendant la formation de ses soldats (étape 142) : la production continue, vers la réserve de son type', () => {
    ea.stock.wood = 1e6;
    const army = game.armies.find((q) => q.owner === pa.id && (q.kind ?? 'infantry') === 'infantry');
    const per = zones.buildMs('soldier:infantry');
    // (personne pour les récupérer : toutes les infanteries d'Alice sont retirées après la commande)
    assert.ok(manager.recruit(room, pa, { id: army.id, qty: 2 }, t).ok);
    const order = game.builds.find((q) => q.kind === 'train' && q.armyKind === 'infantry');
    const kept = game.armies;
    game.armies = game.armies.filter((q) => !(q.owner === pa.id && (q.kind ?? 'infantry') === 'infantry')); // (détruites)
    const r0 = readyInf() ?? 0;
    tick((per / 1000) * 2 + 0.4);
    assert.equal(readyInf() - r0, 2, 'les 2 soldats sont formés quand même, et attendent la prochaine infanterie');
    assert.ok(!game.builds.includes(order), 'commande terminée');
    game.armies = kept;
    tick(0.4); // (une infanterie revenue à la caserne les récupère éventuellement)
    for (const q of game.towers) if (q.ready) delete q.ready.infantry;
  });

  await step('tour d\'influence : sans zone pendant son chantier', () => {
    Object.assign(ea, { ccLevel: 3 });
    let tower = null;
    for (let k = 0; k < 48 && !tower; k++) {
      const r = manager.buildTower(room, pa, { x: A[0] + Math.cos(k / 7.6) * 16, z: A[1] + Math.sin(k / 7.6) * 16 }, t);
      if (r.ok) tower = game.towers.find((q) => q.id === r.id);
    }
    assert.ok(tower, 'posée');
    const convoy = game.armies.find((q) => zones.isConvoy(q) && q.convoy?.tower === tower.id);
    assert.ok(convoy && convoy.men === zones.TOWER_WORKERS, '15 ouvriers en route (étape 146)');
    assert.equal(zones.towerRangeAt(tower, ea, t), 0, 'pas de zone');
    tick((convoy.arriveAt - t) / 1000 + 0.4);
    assert.equal(zones.towerRangeAt(tower, ea, t), 0, 'en chantier : pas de zone');
    // Un convoi détruit en route : la construction est annulée (ouvriers perdus)
    let other = null;
    for (let k = 0; k < 48 && !other; k++) { const r = manager.buildTower(room, pa, { x: A[0] + Math.cos(k / 5.3) * 24, z: A[1] + Math.sin(k / 5.3) * 24 }, t); if (r.ok) other = game.towers.find((q) => q.id === r.id); }
    if (other) {
      game.armies = game.armies.filter((q) => !(zones.isConvoy(q) && q.convoy?.tower === other.id)); // (détruit)
      tick(0.4);
      assert.ok(!game.towers.includes(other), 'tour annulée');
    }
    tick(sec('tower') + 0.2);
    assert.equal(zones.towerRangeAt(tower, ea, t), zones.towerRange(ea), 'finie : sa zone');
  });

  await step('foudre radioactive : préparée par le géant (1 min 30), puis jetée (10 s) ; protection anti-foudre installée au bout de 25 s', () => {
    Object.assign(ea, { ccLevel: 5, upgrades: [...(ea.upgrades ?? []), 'nuke', 'antinuke'] });
    assert.ok(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).ok);
    assert.equal(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).code, 'building');
    assert.ok(!game.antinukes?.[`center:${pa.id}`], 'pas encore');
    const B = game.zones[pb.id];
    const giant = { id: 991, owner: pa.id, kind: 'troll', x: B[0] + 20, z: B[1], men: 100, hp: 5000, maxHp: 5000, path: null, at: t, speed: 2 };
    game.armies.push(giant);
    assert.ok(manager.prepareBolt(room, pa, { id: giant.id }, t).ok);
    assert.equal(manager.prepareBolt(room, pa, { id: giant.id }, t).code, 'nuke_pending', 'une seule à la fois');
    assert.ok(!giant.bolt, 'en préparation'); // (étape 440 : la foudre est celle du géant)
    tick(sec('antinuke') + 0.2);
    assert.equal(game.antinukes[`center:${pa.id}`], 1, 'installé');
    tick(sec('nuke') - sec('antinuke'));
    assert.ok(giant.bolt, 'prête');
    assert.ok(manager.launchNuke(room, pa, { x: B[0], z: B[1] }, t).ok);
    assert.ok(last(b, 'nuke_launched'), 'tout le monde est prévenu au lancement');
    assert.equal(game.nukes[0].until - game.nukes[0].at, zones.BOLT_MS, 'elle frappe pendant 10 s');
    game.armies = game.armies.filter((q) => q !== giant);
    game.nukes = []; // (pour la suite : on ne le laisse pas tomber)
  });

  await step('tourelle mobile : son niveau ne monte que dans sa zone d\'influence, 20 s par niveau (minuteur de l\'armée)', () => {
    const p = [A[0] + 300, A[1]];
    const tur = { id: 9100, owner: pa.id, kind: 'turret', level: 1, x: p[0], z: p[1], men: 1, hp: 1500, maxHp: 1500, path: null, at: t, speed: 0.75 };
    game.armies.push(tur);
    if (!zones.inInfluence(zones.influenceZones(pa.id, A, 1000 * 0 + zones.zoneRadiusAt(ea.zone, t), game.towers, ea, t), p[0], p[1])) {
      assert.equal(manager.turretLevel(room, pa, { id: tur.id }, t).code, 'army_out_of_zone');
    }
    const near = (() => { for (let k = 0; k < 32; k++) { const q = [A[0] + Math.cos(k / 5) * 14, A[1] + Math.sin(k / 5) * 14]; if (pathfind.isWalkable(q[0], q[1])) return q; } return A; })();
    Object.assign(tur, { x: near[0], z: near[1] });
    assert.ok(manager.turretLevel(room, pa, { id: tur.id }, t).ok, 'dans sa zone : possible');
    assert.ok(manager.turretLevel(room, pa, { id: tur.id }, t).ok, 'deux niveaux commandés');
    assert.equal(tur.level, 1, 'pas tout de suite : le minuteur de l\'armée');
    const bd = game.builds.find((q) => q.kind === 'recruit' && q.ref === tur.id);
    assert.equal(bd.until - t, 2 * zones.buildMs('soldier:turret'), 'un seul minuteur, qui s\'allonge (20 s par niveau)');
    tick(sec('soldier:turret') + 0.2);
    assert.equal(tur.level, 2);
    tick(sec('soldier:turret'));
    assert.equal(tur.level, 3);
    assert.equal(tur.men, 1, 'pas de soldat en plus');
  });

  await step('étape 162 : au dernier niveau du centre, la caserne marche (0,5 m/s), n\'importe où, et produit en marchant', () => {
    const lvl0 = ea.ccLevel;
    ea.ccLevel = 4;
    const far = (() => { for (let r = 40; r < 200; r += 5) for (let q = 0; q < 24; q++) { const p = [barracks.x + Math.cos(q / 3.8) * r, barracks.z + Math.sin(q / 3.8) * r]; if (pathfind.isWalkable(p[0], p[1]) && pathfind.findPath(barracks.x, barracks.z, p[0], p[1])) return p; } throw new Error('pas de destination'); })();
    assert.equal(manager.moveBarracks(room, pa, { id: barracks.id, x: far[0], z: far[1] }, t).code, 'not_available', 'pas avant le dernier niveau');
    ea.ccLevel = 5;
    assert.equal(manager.moveBarracks(room, pb, { id: barracks.id, x: far[0], z: far[1] }, t).code, 'not_yours');
    const x0 = barracks.x, z0 = barracks.z;
    assert.ok(manager.moveBarracks(room, pa, { id: barracks.id, x: far[0], z: far[1] }, t).ok);
    assert.ok(barracks.path?.length, 'un chemin');
    assert.equal(barracks.speed, zones.BARRACKS_SPEED);
    tick(10);
    const moved = Math.hypot(barracks.x - x0, barracks.z - z0);
    assert.ok(Math.abs(moved - 10 * zones.BARRACKS_SPEED) < 1.5, `environ ${zones.BARRACKS_SPEED} m/s (${moved.toFixed(1)} m en 10 s)`);
    assert.ok(zones.towerRangeAt(barracks, ea, t) > 0, 'sa zone la suit');
    tick(800);
    assert.equal(barracks.path, null, 'arrivée');
    assert.ok(Math.hypot(barracks.x - far[0], barracks.z - far[1]) < 17, 'au point demandé (ou tout près)');
    ea.ccLevel = lvl0;
  });

  await step('étape 501 : les ouvriers se forment au centre, un par un, payés tout de suite, puis attendent au centre', () => {
    const w0 = ea.workers;
    ea.stock.wood = 100;
    assert.ok(manager.buyWorker(room, pa, { qty: 3 }, t).ok);
    assert.equal(ea.stock.wood, 100 - 3 * zones.WORKER_PRICE, 'payés à la commande');
    assert.equal(ea.workers, w0, 'pas encore prêts');
    const q = () => (game.builds ?? []).find((b) => b.kind === 'workers' && b.owner === pa.id);
    assert.equal(q()?.count, 3, 'en formation');
    assert.ok(manager.buyWorker(room, pa, { qty: 2 }, t).ok);
    assert.equal(q().count, 5, 'une seule file : on ajoute');
    tick(sec('worker'));
    assert.equal(ea.workers, w0 + 1, 'un ouvrier prêt');
    tick(4 * sec('worker'));
    assert.equal(ea.workers, w0 + 5, 'tous prêts');
    assert.equal(q(), undefined, 'file terminée');
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
