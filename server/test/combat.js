'use strict';

// Points de vie et combat (jeu "abondance") : test sans réseau, avec de faux joueurs et une horloge simulée.
// Usage :  node test/combat.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const pathfind = require('../src/abondance/pathfind.js');
const { giveBarracks } = require('./_barracks.js'); // (étape 133 : les armées se construisent dans une caserne)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

/** Point praticable à environ `d` m de (x, z), joignable en ligne droite. */
function near(x, z, d) {
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const p = [x + Math.cos(a) * d, z + Math.sin(a) * d];
    if (!pathfind.isWalkable(p[0], p[1])) continue;
    return p;
  }
  return null;
}

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true,  placeMs: 100, closeDelayMs: 150, fog: false });
  const a = fakeWs(), b = fakeWs(), c = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  const [pa, pb, pc] = room.sortedPlayers();
  for (const p of [pa, pb, pc].filter(Boolean)) p.team = 'Valérion'; // (étape 487 : un Dieu-roi fixe — les capacités des autres changeraient les chiffres)
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  for (const p of [pa, pb]) giveBarracks(game, p.id);
  let t = game.startAt + 1000;
  const run = (seconds) => { // simule le temps : pas de 200 ms
    for (let k = 0; k < seconds * 5; k++) { t += 200; manager.combat(room, t); }
  };
  for (const p of [pa, pb, pc]) {
    const e = game.economy[p.id];
    e.stock.wood = 1e6;
    e.zone = { radius: 1000, at: t, from: 1000, target: null, index: null }; // toute la carte : on peut exploiter partout
  }
  manager.combat(room, t); // démarre l'horloge du combat

  await step('points de vie : 1000 par centre de commandement (annoncés au placement)', () => {
    assert.deepEqual(last(b, 'zones_final').hp.centers, { [pa.id]: zones.centerMaxHp(1), [pb.id]: zones.centerMaxHp(1), [pc.id]: zones.centerMaxHp(1) });
  });

  const forest = game.resources.findIndex((r) => r[0] === 'forest');
  await step('une exploitation de forêt a 100 points de vie', () => {
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok);
    assert.equal(game.hp.exploits[forest], zones.HP.forest);
    assert.equal(last(c, 'economy').hp.exploits[forest], 100);
  });

  await step('améliorations : centre niveau 2 puis 3, « Renforcer » double les PV des bâtiments (actuels et futurs)', () => {
    const e = game.economy[pa.id];
    Object.assign(e, { workers: Math.max(e.workers, 20), at: t, stock: { ...e.stock, wood: 1000, coal: 1000 } }); // (étape 344 : le niveau 1 demande des ouvriers)
    e.rates.wood = 0;
    assert.equal(manager.upgrade(room, pa, { id: 'reinforce' }, t).code, 'not_available', 'il faut le niveau 2');
    assert.equal(manager.upgrade(room, pa, { id: 'cc3' }, t).code, 'not_available');
    assert.equal(manager.upgrade(room, pa, { id: 'nope' }, t).code, 'bad_message');
    e.coal = 0;
    game.hp.centers[pa.id] = zones.centerMaxHp(1) / 2; // moitié de vie : l'évolution ajoute la différence des PV max (étape 134)
    assert.ok(manager.upgrade(room, pa, { id: 'cc2' }, t).ok);
    assert.equal(e.ccLevel, 2);
    assert.equal(game.hp.centers[pa.id], zones.centerMaxHp(1) / 2 + zones.centerMaxHp(2) - zones.centerMaxHp(1), 'centre niveau 1 ⭐ : les PV gagnés pendant l\'évolution s\'ajoutent (les dégâts restent)');
    game.hp.centers[pa.id] = zones.centerMaxHp(2);
    assert.equal(e.stock.wood, 900, '100 bois');
    assert.equal(manager.upgrade(room, pa, { id: 'cc2' }, t).code, 'not_available', 'déjà fait');
    const before = game.hp.exploits[forest];
    assert.ok(manager.upgrade(room, pa, { id: 'reinforce' }, t).ok);
    assert.equal(game.hp.centers[pa.id], zones.centerMaxHp(2), '« Renforcer » ne touche pas le centre');
    assert.equal(game.hp.exploits[forest], before * 2, 'exploitation actuelle doublée');
    assert.equal(e.hpMult, 2);
    assert.equal(manager.upgrade(room, pa, { id: 'reinforce' }, t).code, 'not_available', 'une seule fois');
    const f3 = game.resources.findIndex((r, i) => r[0] === 'forest' && game.exploited[i] === undefined);
    e.workers += 5;
    assert.ok(manager.exploit(room, pa, { index: f3 }, t).ok);
    assert.equal(game.hp.exploits[f3], zones.HP.forest * 2, 'les nouvelles exploitations naissent renforcées');
    // Augmentation vitesse des armées (étape 250 : guerriers × 2,5)
    const ar = (assert.ok(manager.buildArmy(room, pa, t).ok), game.armies.at(-1));
    assert.equal(ar.speed, zones.ARMY_SPEED);
    assert.ok(manager.upgrade(room, pa, { id: 'armySpeed' }, t).ok);
    assert.equal(ar.speed, zones.ARMY_SPEED_BOOST.infantry * zones.ARMY_SPEED, 'armées actuelles'); // (étape 468 : × 1,8)
    assert.equal(manager.upgrade(room, pa, { id: 'armySpeed' }, t).code, 'not_available', 'une seule fois');
    game.armies = game.armies.filter((q) => q !== ar);
    e.stock.wood = 1000; e.stock.coal = 149;
    assert.equal(manager.upgrade(room, pa, { id: 'cc3' }, t).code, 'not_enough_resources', 'il faut 150 charbon (étape 157)');
    e.stock.coal = 150; e.stock.wood = 150;
    assert.ok(manager.upgrade(room, pa, { id: 'cc3' }, t).ok);
    assert.equal(e.ccLevel, 3);
    assert.equal(e.stock.wood, 0, '200 bois');
    assert.equal(e.stock.coal, 0, '100 charbon');
    assert.equal(game.hp.centers[pa.id], zones.centerMaxHp(3), 'centre niveau 2 ⭐⭐ : 2000 PV');
    assert.equal(last(c, 'economy').economy[pa.id].ccLevel, 3, 'annoncé à tous (asset du centre)');
  });

  await step('réparer : niveau 2 requis, 1 PV = 1 bois payé au fur et à mesure, 10 PV/s, une seule réparation à la fois, dans la zone', () => {
    const eb = game.economy[pb.id];
    assert.equal(manager.repair(room, pb, { target: { kind: 'center' } }, t).code, 'not_available', 'il faut le niveau 2');
    const ea = game.economy[pa.id];
    assert.equal(manager.repair(room, pa, { target: { kind: 'center' } }, t).code, 'intact');
    // Forêt renforcée (200 PV) à 100 PV : 100 bois au total, payés pendant la réparation
    game.hp.exploits[forest] = 100;
    Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 0 }});
    assert.equal(manager.repair(room, pa, { target: { kind: 'exploit', index: forest } }, t).code, 'not_enough_resources');
    ea.stock.wood = 1000; ea.rates.wood = 0; // (étape 500 : la réparation se paye en bois — production figée)
    assert.ok(manager.repair(room, pa, { target: { kind: 'exploit', index: forest } }, t).ok);
    assert.equal(ea.stock.wood, 1000, 'rien n\'est payé d\'avance');
    assert.equal(manager.repair(room, pa, { target: { kind: 'exploit', index: forest } }, t).code, 'already_repairing');
    assert.equal(manager.repair(room, pa, { target: { kind: 'center' } }, t).code, 'already_repairing', 'une seule réparation à la fois');
    assert.ok(last(a, 'economy').repairs, 'réparations annoncées');
    run(5);
    assert.equal(game.hp.exploits[forest], 150, '10 PV / s');
    assert.equal(ea.stock.wood, 950, '1 bois par PV');
    run(6);
    assert.equal(game.hp.exploits[forest], 200, 'jamais au-delà du maximum');
    assert.equal(ea.stock.wood, 900);
    assert.equal(Object.keys(game.repairs).length, 0, 'terminée');
    // Plus assez de bois : la réparation s'arrête, et le joueur est prévenu
    game.hp.centers[pa.id] = 900;
    ea.stock.wood = 25;
    assert.ok(manager.repair(room, pa, { target: { kind: 'center' } }, t).ok);
    run(4);
    assert.equal(game.hp.centers[pa.id], 925, 'autant de PV que de bois');
    assert.equal(ea.stock.wood, 0);
    assert.equal(Object.keys(game.repairs).length, 0, 'arrêtée');
    const stop = last(a, 'repair_stopped');
    assert.equal(stop?.events[0].owner, pa.id);
    assert.equal(stop.events[0].reason, 'wood');
    game.hp.centers[pa.id] = 1500;
    // Étape 145 : l'infanterie (comme les tireurs et les saboteurs) ne se répare plus
    ea.stock.wood = 1000;
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const inf = game.armies.at(-1);
    Object.assign(inf, { path: null, at: t, men: 4, hp: 150, maxHp: 250 });
    assert.equal(manager.repair(room, pa, { target: { kind: 'army', id: inf.id } }, t).code, 'not_repairable', 'infanterie : pas de réparation');
    game.armies = game.armies.filter((x) => x !== inf);
    // Tourelle mobile (réparable) ; qui sort de la zone : plus réparée
    const near0 = near(game.zones[pa.id][0], game.zones[pa.id][1], 12);
    const q = { id: 9400, owner: pa.id, kind: 'turret', level: 1, men: 1, x: near0[0], z: near0[1], hp: 150, maxHp: 2500, path: null, at: t, speed: 0.75 };
    game.armies.push(q);
    ea.stock.wood = 1000;
    assert.ok(manager.repair(room, pa, { target: { kind: 'army', id: q.id } }, t).ok);
    run(2);
    assert.equal(q.hp, 170);
    assert.equal(ea.stock.wood, 980);
    const zone = ea.zone;
    ea.zone = { ...zone, radius: 0.1, from: 0.1, at: t };
    const bk = game.towers.find((x) => x.owner === pa.id && zones.isBarracks(x));
    bk.buildUntil = Infinity; // (la caserne a aussi sa zone : on l'éteint le temps de la vérification)
    run(1);
    assert.equal(q.hp, 170, 'sortie de la zone : réparation arrêtée');
    assert.equal(Object.keys(game.repairs).length, 0);
    assert.equal(manager.repair(room, pa, { target: { kind: 'army', id: q.id } }, t).code, 'out_of_zone');
    delete bk.buildUntil;
    ea.zone = zone;
    game.armies = game.armies.filter((x) => x !== q);
    assert.equal(manager.repair(room, pa, { target: { kind: 'army', id: 'nope' } }, t).code, 'bad_target');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'dragons' }).code, 'bad_message', 'type d\'armée inconnu');
    void eb;
  });

  await step('pause : n\'importe quel joueur la met, pour tous ; seuls l\'hôte ou ce joueur relancent ; rien ne bouge pendant la pause', () => {
    const eb = game.economy[pb.id];
    const saved = { wood: eb.stock.wood, rate: eb.rates.wood };
    Object.assign(eb, { at: t, stock: { ...eb.stock, wood: 1000 } });
    eb.rates.wood = 2;
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const w1 = eb.stock.wood; // (étape 500 : l'armée payée en bois)
    const q = game.armies.at(-1);
    const goal = near(q.x, q.z, 20);
    assert.ok(manager.moveArmy(room, pb, { id: q.id, x: goal[0], z: goal[1] }, t).ok);
    const t0 = t;
    run(2); // 2 s de marche et de production
    const before = zones.armyPosAt(q, t);
    assert.ok(manager.pause(room, pb, t).ok);
    assert.equal(last(a, 'paused').by, pb.id, 'annoncée à tous');
    assert.equal(manager.pause(room, pc, t).code, 'paused', 'déjà en pause');
    assert.equal(manager.buildArmy(room, pc, t).code, 'paused', 'plus aucune action');
    assert.equal(manager.buyWorker(room, pb, { qty: 1 }, t).code, 'paused');
    run(30); // 30 s de pause
    assert.equal(manager.resume(room, pc, t).code, 'not_allowed', 'ni l\'hôte ni celui qui a mis la pause');
    assert.ok(manager.resume(room, pb, t).ok, 'celui qui a mis la pause relance');
    assert.ok(last(c, 'resumed'));
    const after = zones.armyPosAt(q, t);
    assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.01, 'l\'armée reprend là où elle était');
    assert.ok(manager.buyWorker(room, pb, { qty: 1 }, t).ok); // (le stock encaissé ; un ouvrier : 10 bois)
    assert.ok(Math.abs(eb.stock.wood - (w1 + 4 - 10)) < 1e-6, `4 bois : 2 s de production seulement, rien pendant la pause (${eb.stock.wood - w1 + 10})`);
    // L'hôte, maître absolu, relance une pause mise par un autre
    assert.ok(manager.pause(room, pc, t).ok);
    assert.ok(manager.resume(room, pa, t).ok);
    assert.equal(manager.resume(room, pa, t).code, 'not_paused');
    game.armies = game.armies.filter((x) => x !== q);
    Object.assign(eb, { at: t, stock: { ...eb.stock, wood: saved.wood } });
    eb.rates.wood = saved.rate;
    void t0;
  });

  await step('tireurs (centre niveau 3) : à distance, une salve toutes les 2 s (5 dégâts par tireur), pas de tir ni de riposte au corps à corps ; portée × 2', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
    Object.assign(ea, { at: t, stock: { ...ea.stock, coal: 1e4, oil: 1e4 } }); // (tireurs : or, charbon et pétrole)
    assert.equal(manager.buildArmy(room, pb, t, { kind: 'archer' }).code, 'not_available', 'il faut le centre niveau 3');
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer' }).ok);
    const archer = game.armies.at(-1);
    assert.equal(archer.kind, 'archer');
    const c = game.zones[pa.id];
    const spot = near(c[0], c[1], 40);
    const far = near(spot[0], spot[1], 10);
    Object.assign(archer, { x: spot[0], z: spot[1], path: null, at: t, men: 5, hp: 250, maxHp: 250 });
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    Object.assign(foe, { x: far[0], z: far[1], path: null, at: t, men: 10, hp: 500, maxHp: 500, target: null, speed: 0.01 }); // (étape 158 : elle reste à 10 m — sinon sa riposte l'amène au corps à corps)
    assert.ok(manager.attack(room, pa, { id: archer.id, target: { kind: 'army', id: foe.id } }, t).ok);
    assert.equal(archer.path, null, 'à 10 m : déjà à portée (12 m), pas besoin de marcher');
    run(0.4);
    assert.ok(archer.volleyAt, 'première salve tout de suite (dessinée par les navigateurs)');
    assert.equal(foe.hp, 475, 'étape 622 : tir direct — la salve touche aussitôt : 5 tireurs × 5 dégâts');
    run(1.0);
    assert.equal(foe.hp, 475, 'rien entre deux salves');
    assert.equal(archer.hp, 250, 'l\'infanterie à 10 m ne peut pas répliquer');
    run(1.4);
    assert.equal(foe.hp, 450, 'deuxième salve 2 s plus tard');
    run(0.6);
    assert.equal(foe.hp, 450, 'puis rien jusqu\'à la suivante');
    // Portée × 2 (24 m)
    Object.assign(ea, { at: t, stock: { ...ea.stock, coal: 1e4, oil: 1e4 } });
    assert.ok(manager.upgrade(room, pa, { id: 'archerRange' }, t).ok);
    assert.equal(zones.armyRange(archer, ea), 24, 'portée améliorée : 24 m (15 m de base)');
    // Au corps à corps : l'infanterie attaque les tireurs, qui ne tirent plus et ne ripostent pas
    const melee = near(spot[0], spot[1], 3);
    Object.assign(foe, { x: melee[0], z: melee[1], path: null, at: t });
    assert.ok(manager.attack(room, pb, { id: foe.id, target: { kind: 'army', id: archer.id } }, t).ok);
    const before = foe.hp;
    run(1.2); // (une salve partie avant le corps à corps peut encore toucher)
    const v0 = archer.volleyAt, h0 = foe.hp;
    run(4);
    assert.equal(archer.volleyAt, v0, 'les tireurs ne tirent plus');
    // Étape 158 : ils se défendent au corps à corps (5 tireurs × 5 dégâts / 2 s, comme l'infanterie)
    assert.ok(foe.hp < h0 && foe.hp < before, `ils frappent leur assaillant au corps à corps (${h0} → ${foe.hp} PV)`);
    assert.ok(archer.hp < 250, 'et ils prennent des coups');
    game.armies = game.armies.filter((x) => x !== archer && x !== foe);
  });

  await step('étape 622 : tir direct — la salve touche aussitôt, aucun tir ne reste en vol', () => {
    const saved = game.armies;
    const sp = game.zones[pa.id];
    const base = near(sp[0], sp[1], 45), pf = near(base[0], base[1], 10);
    const archer = { id: 7101, owner: pa.id, kind: 'archer', x: base[0], z: base[1], men: 10, hp: 500, maxHp: 500, path: null, at: t, speed: zones.ARMY_SPEED };
    const foe = { id: 7102, owner: pb.id, kind: 'infantry', x: pf[0], z: pf[1], men: 2, hp: 100, maxHp: 100, path: null, at: t, speed: 1 };
    game.armies = [archer, foe];
    run(0.4);
    assert.ok(archer.volleyAt && archer.volleyTo, 'salve partie (et l\'endroit visé, pour le dessin)');
    assert.equal(game.shots.length, 0, 'aucun tir en vol');
    assert.ok(foe.hp < 100, 'les dégâts sont déjà tombés');
    game.armies = saved;
  });

  await step('attaque automatique : les tireurs tirent sur l\'ennemi qui passe dans leur zone ; l\'infanterie frappe l\'ennemi à sa portée (corps à corps) ; personne ne se déplace seul', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
    assert.deepEqual(zones.armyPrice('archer', 0), { wood: 75, oil: 25 }, 'tireurs : bois et pétrole (étape 157 : plus de charbon)');
    assert.equal(zones.armyPrice('archer', 2), null, 'étape 277 : 2 au plus');
    assert.deepEqual([0, 1, 2].map((i) => zones.armyPrice('saboteur', i)), [{ wood: 30, coal: 10 }, { wood: 100, coal: 50 }, null], 'saboteurs : prix progressif (étape 157 ; étape 277 : 2 au plus)');
    assert.equal(zones.armyPrice('archer', 3), null, '3 armées de tireurs au plus (étape 132)');
    Object.assign(ea, { at: t, stock: { ...ea.stock, coal: 1e4, oil: 1e4 } });
    const owned = game.armies.filter((x) => x.owner === pa.id && x.kind === 'archer').length; // (prix par type d'armée)
    const g0 = ea.stock.wood;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer' }).ok);
    assert.equal(g0 - ea.stock.wood, zones.armyCost(owned, 'archer'));
    const archer = game.armies.at(-1);
    const c = game.zones[pa.id];
    const spot = near(c[0], c[1], 45);
    Object.assign(archer, { x: spot[0], z: spot[1], path: null, at: t, men: 4, hp: 200, maxHp: 200, target: null });
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    const p14 = near(spot[0], spot[1], 14);
    Object.assign(foe, { x: p14[0], z: p14[1], path: null, at: t, men: 10, hp: 500, maxHp: 500, target: null });
    run(1.4); // (étape 154 : dégâts à l'impact, 1,1 s après la salve)
    assert.equal(foe.hp, 480, 'à 14 m (zone de 15 m) : salve automatique (4 tireurs × 5)');
    assert.equal(archer.path, null, 'les tireurs restent sur place');
    assert.equal(archer.hp, 200, 'pas de riposte immédiate (les tireurs sont hors de sa portée)');
    // Étape 119 : touchée de loin, l'infanterie sans ordre se retourne contre les tireurs et va les chercher
    assert.deepEqual(foe.target, { kind: 'army', id: archer.id }, 'riposte : elle prend les tireurs pour cible');
    run(0.4);
    assert.ok(foe.path, 'et se met en marche vers eux');
    Object.assign(foe, { x: p14[0], z: p14[1], path: null, at: t, target: null }); // (on la remet en place pour la suite)
    // Infanterie contre infanterie : rien tant que personne n'attaque, riposte au corps à corps
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const inf = game.armies.at(-1);
    const p3 = near(p14[0], p14[1], 3);
    Object.assign(inf, { x: p3[0], z: p3[1], path: null, at: t, men: 5, hp: 250, maxHp: 250, target: null });
    game.armies = game.armies.filter((x) => x !== archer);
    const hpInf = inf.hp, hpFoe = foe.hp;
    run(2);
    assert.ok(inf.hp < hpInf && foe.hp < hpFoe, 'deux infanteries côte à côte, sans ordre, à portée : elles s\'attaquent toutes seules');
    { const pi = zones.armyPosAt(inf, t), pf = zones.armyPosAt(foe, t);
      assert.ok(Math.hypot(pi.x - pf.x, pi.z - pf.z) >= zones.armySpacing(inf, foe) - 0.6, 'à peine décalées pour ne pas se superposer (étape 97), toujours au combat'); }
    // Hors de portée : rien
    const far = near(p14[0], p14[1], 20);
    Object.assign(inf, { x: far[0], z: far[1], path: null, at: t, hp: 250, target: null, autoTarget: null });
    Object.assign(foe, { path: null, target: null, autoTarget: null });
    const f0 = foe.hp;
    run(2);
    assert.equal(inf.hp, 250, 'à 20 m : pas de combat');
    assert.equal(foe.hp, f0);
    game.armies = game.armies.filter((x) => x !== inf && x !== foe);
  });

  await step('une seule cible à la fois : l\'armée garde sa cible tant qu\'elle est à portée (même si une autre est plus proche)', () => {
    const saved = game.armies;
    const sp = game.zones[pa.id];
    const base = near(sp[0], sp[1], 45);
    const archer = { id: 7001, owner: pa.id, kind: 'archer', x: base[0], z: base[1], men: 4, hp: 100, maxHp: 100, path: null, at: t, speed: zones.ARMY_SPEED };
    const pA = near(base[0], base[1], 12), pB = near(base[0], base[1], 14);
    const A = { id: 7002, owner: pb.id, kind: 'infantry', x: pA[0], z: pA[1], men: 40, hp: 2000, maxHp: 2000, path: null, at: t, speed: 1 };
    const B = { id: 7003, owner: pb.id, kind: 'infantry', x: pB[0], z: pB[1], men: 40, hp: 2000, maxHp: 2000, path: null, at: t, speed: 0.01 }; // (étape 622 : elle reste en place — les dégâts immédiats lui laissent sinon le temps de venir au corps à corps)
    game.armies = [archer, A, B];
    run(0.4);
    assert.equal(archer.engaged, 'army:7002', 'la plus proche d\'abord');
    const pB2 = near(base[0], base[1], 8); // B s'approche : plus proche que A
    Object.assign(B, { x: pB2[0], z: pB2[1] });
    run(4);
    assert.equal(archer.engaged, 'army:7002', 'elle garde sa cible');
    assert.equal(B.hp, 2000, 'une seule cible touchée');
    game.armies = saved;
  });

  await step('obstacles : les armées contournent les ressources (exploitées ou non) et les bâtiments', () => {
    const saved = game.armies;
    const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const L = dx * dx + dz * dz || 1; const u = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L)); return Math.hypot(a[0] + u * dx - px, a[1] + u * dz - pz); };
    let tested = 0;
    for (const [, nx, nz] of game.resources) {
      const A = [nx - 15, nz], B = [nx + 15, nz];
      if (!pathfind.isWalkable(...A) || !pathfind.isWalkable(...B)) continue;
      if (game.resources.some(([, x, z]) => (x !== nx || z !== nz) && Math.hypot(x - nx, z - nz) < 20)) continue; // une ressource isolée
      const army = { id: 7100, owner: pa.id, kind: 'infantry', x: A[0], z: A[1], men: 1, hp: 50, maxHp: 50, path: null, at: t, speed: zones.ARMY_SPEED };
      game.armies = [army];
      if (!manager.moveArmy(room, pa, { id: army.id, x: B[0], z: B[1] }, t).ok) continue;
      const pts = [[A[0], A[1]], ...army.path];
      const d = Math.min(...pts.slice(1).map((q, i) => segDist(nx, nz, pts[i], q)));
      assert.ok(d >= zones.OBSTACLE_RADIUS.node - 0.6, `le chemin passe à ${d.toFixed(1)} m de la ressource`);
      if (++tested >= 3) break;
    }
    assert.ok(tested >= 1, 'au moins une ressource testée');
    game.armies = saved;
  });

  await step('annuler une réparation en cours', () => {
    const ea = game.economy[pa.id];
    game.hp.centers[pa.id] = 500;
    ea.stock.wood = 1000;
    assert.equal(manager.cancelRepair(room, pa, { target: { kind: 'center' } }, t).code, 'not_repairing');
    assert.ok(manager.repair(room, pa, { target: { kind: 'center' } }, t).ok);
    run(1);
    assert.equal(manager.cancelRepair(room, pb, { target: { kind: 'center' } }, t).code, 'not_repairing', 'seulement la sienne');
    assert.ok(manager.cancelRepair(room, pa, { target: { kind: 'center' } }, t).ok);
    const hp = game.hp.centers[pa.id], wood = ea.stock.wood;
    run(2);
    assert.equal(game.hp.centers[pa.id], hp, 'plus de réparation');
    assert.equal(ea.stock.wood, wood, 'plus de bois dépensé');
    game.hp.centers[pa.id] = 1500;
  });

  await step('tours d\'influence (centre niveau 3) : posées dans une zone d\'influence, 5 au plus, prix doublé, 1000 PV ; elles étendent l\'influence ; portée × 2', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    const c = game.zones[pa.id];
    const save = Object.fromEntries(Object.entries(game.economy).map(([k, e]) => [k, e.zone]));
    for (const [k, e] of Object.entries(game.economy)) if (k !== pa.id) e.zone = { radius: 28, at: t, from: 28, target: null, index: null }; // (zones des autres : normales)
    const R0 = 18; // (petite zone de centre, pour tester l'influence des tours)
    ea.zone = { radius: R0, at: t, from: R0, target: null, index: null };
    Object.assign(ea, { at: t, workers: 1e4, stock: { ...ea.stock, wood: 10000, coal: 10000 } }); // (étape 146 : des ouvriers aussi)
    for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
    eb.stock.wood = 1e6;
    assert.equal(manager.buildTower(room, pb, { x: game.zones[pb.id][0] + 10, z: game.zones[pb.id][1] }, t).code, 'not_available', 'il faut le centre niveau 3');
    /** Pose une tour à `d` m de (x, z) : essaie plusieurs directions. Renvoie la tour, ou le code d'erreur. */
    const place = (x, z, d, away = null) => { // away : on essaie d'abord les directions qui s'éloignent de ce point
      let code = null;
      const angles = Array.from({ length: 48 }, (_, k) => (k / 48) * Math.PI * 2);
      if (away) angles.sort((p, q) => Math.hypot(x + Math.cos(q) * d - away[0], z + Math.sin(q) * d - away[1]) - Math.hypot(x + Math.cos(p) * d - away[0], z + Math.sin(p) * d - away[1]));
      for (const a of angles) {
        const r = manager.buildTower(room, pa, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }, t);
        if (r.ok) return game.towers.find((q) => q.id === r.id);
        code = r.code;
      }
      return code;
    };
    assert.ok(['bad_spot', 'enemy_zone'].includes(place(c[0], c[1], 120)), 'hors de toute zone d\'influence : refusé');
    const t1 = place(c[0], c[1], 14.5); // (étape 368 : hors de la zone réservée du centre — 9,7 m)
    assert.ok(t1 && t1.id, 'dans la zone du centre');
    assert.equal(ea.stock.wood, 10000 - zones.TOWER_COST.wood, `prix fixe (étape 120) : ${zones.TOWER_COST.wood} bois`);
    assert.equal(ea.stock.coal, 10000, 'sans charbon');
    assert.equal(game.hp.towers[t1.id], 1000);
    assert.ok(last(b, 'economy').towers.some((q) => q.id === t1.id), 'annoncée à tous');
    // Une 2e tour dans la zone de la 1re (25 m), hors de celle du centre : même prix
    const t2 = place(t1.x, t1.z, 23, c);
    assert.ok(t2 && t2.id, 'posée dans la zone de la première tour');
    assert.ok(Math.hypot(t2.x - c[0], t2.z - c[1]) > R0 + 10, 'hors de la zone du centre');
    assert.equal(ea.stock.wood, 10000 - 2 * zones.TOWER_COST.wood, '2e tour : même prix');
    // L'influence s'étend : recruter près de la 2e tour, pas au-delà
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const q = game.armies.at(-1);
    const p2 = near(t2.x, t2.z, 8);
    Object.assign(q, { x: p2[0], z: p2[1], path: null, at: t });
    assert.ok(manager.recruit(room, pa, { id: q.id, qty: 1 }, t).ok, 'dans la zone d\'une tour : recrutement possible');
    let far = null;
    for (let k = 0; k < 64 && !far; k++) {
      const p = [t2.x + Math.cos(k / 10) * 160, t2.z + Math.sin(k / 10) * 160];
      if (pathfind.isWalkable(p[0], p[1]) && !zones.inInfluence(zones.influenceZones(pa.id, c, R0, game.towers, ea), p[0], p[1])) far = p;
    }
    Object.assign(q, { x: far[0], z: far[1], path: null, at: t });
    // Étape 136 : on peut demander des soldats de n'importe où ; formés par les casernes, ils attendent que l'armée revienne
    // dans la zone d'une caserne pour la rejoindre
    const men0 = q.men;
    const others = game.armies.filter((x) => x !== q && x.owner === pa.id); // (les autres armées d'Alice, à l'écart : elles récupéreraient les soldats)
    game.armies = game.armies.filter((x) => !others.includes(x));
    const kq = q.kind ?? 'infantry';
    const readyQ = () => game.towers.reduce((n, x) => n + (x.owner === pa.id ? x.ready?.[kq] ?? 0 : 0), 0) + (ea.ready?.[kq] ?? 0); // (étape 398 : dans les casernes)
    const r0 = readyQ(); // (déjà en réserve : celui demandé près de la tour)
    assert.ok(manager.recruit(room, pa, { id: q.id, qty: 3 }, t).ok, 'hors de toute influence : la commande est acceptée');
    assert.equal(readyQ(), r0 + 3, 'formés (production immédiate en test), ils attendent dans leur caserne');
    assert.equal(q.men, men0, 'pas encore dans l\'armée');
    const bk = game.towers.find((x) => x.owner === pa.id && zones.isBarracks(x) && x.ready?.[kq] > 0) ?? game.towers.find((x) => x.owner === pa.id && zones.isBarracks(x)); // (étape 398 : celle qui les a formés)
    const home = near(bk.x, bk.z, 6);
    Object.assign(q, { x: home[0], z: home[1], path: null, at: t });
    manager.tick(t);
    assert.equal(q.men, men0 + r0 + 3, 'de retour dans la zone d\'une caserne : les soldats prêts la rejoignent');
    assert.ok(!readyQ(), 'réserve vide');
    game.armies = [...game.armies.filter((x) => x !== q), ...others];
    // Portée × 2 : 40 m → 80 m
    assert.equal(zones.towerRange(ea), 40);
    assert.ok(manager.upgrade(room, pa, { id: 'towerRange' }, t).ok);
    assert.equal(zones.towerRange(ea), 40 * zones.UPGRADES.towerRange.towerRangeMult, 'étape 157 : × 1,5 (60 m)');
    // (étape 382 : la zone d'influence d'un autre joueur n'empêche plus de construire) ; plus de replacement (étape 120)
    const saveB = { c: game.zones[pb.id], z: eb.zone };
    game.zones[pb.id] = [t1.x + 30, t1.z];
    eb.zone = { radius: 20, at: t, from: 20, target: null, index: null };
    { // (étape 382 : la zone de Bob ne bloque plus la construction — la tour posée est retirée aussitôt, pour la suite)
      const tw0 = game.towers.slice();
      // (étape 622 : les combats plus haut laissent parfois une ressource tombée à côté de l'endroit — écartée le temps de la pose)
      const aside = game.resources.filter((q) => q && Math.hypot(q[1] - t1.x - 15, q[2] - t1.z) < 12).map((q) => [q, q[1], q[2]]);
      for (const [q] of aside) { q[1] += 1000; q[2] += 1000; }
      const r = manager.buildTower(room, pa, { x: t1.x + 15, z: t1.z }, t);
      for (const [q, x, z] of aside) { q[1] = x; q[2] = z; }
      assert.ok(r.ok, `poser chez Bob : accepté (${JSON.stringify(r)})`);
      const gone = new Set(game.towers.filter((x) => !tw0.includes(x)).map((x) => x.id));
      game.towers = tw0;
      game.armies = game.armies.filter((q) => !(zones.isConvoy(q) && gone.has(q.convoy?.tower)));
      game.builds = (game.builds ?? []).filter((b) => !gone.has(b.ref) || b.kind !== 'tower');
    }
    assert.ok(zones.inEnemyZone(t1.x + 15, t1.z, [{ x: t1.x + 30, z: t1.z, R: 20 }]) && !zones.inEnemyZone(t1.x, t1.z, [{ x: t1.x + 30, z: t1.z, R: 20 }]));
    game.zones[pb.id] = saveB.c; eb.zone = saveB.z;
    assert.equal(manager.moveTower, undefined, 'plus de replacement de tour');
    // Une tour se répare et s'attaque ; détruite, elle disparaît
    game.hp.towers[t2.id] = 990;
    assert.ok(manager.repair(room, pa, { target: { kind: 'tower', id: t2.id } }, t).ok);
    run(1);
    assert.equal(game.hp.towers[t2.id], 1000);
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    const fp = near(t2.x, t2.z, 4);
    Object.assign(foe, { x: fp[0], z: fp[1], path: null, at: t, men: 600, hp: 600 * 50, maxHp: 600 * 50, target: null });
    assert.ok(manager.attack(room, pb, { id: foe.id, target: { kind: 'tower', id: t2.id } }, t).ok);
    run(2);
    assert.ok(!game.towers.some((x) => x.id === t2.id), 'tour détruite');
    assert.ok(last(a, 'destroyed').events.some((e) => e.kind === 'tower'));
    game.armies = game.armies.filter((x) => x !== foe);
    // Autant de tours qu'on veut (étape 120), toutes au même prix
    Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e6, coal: 1e6 } });
    const mine = () => game.towers.filter((x) => x.owner === pa.id && !zones.isBarracks(x)); // (sans la caserne)
    const g0 = ea.stock.wood;
    for (const d of [10, 16, 22, 28, 34, 40, 46]) place(t1.x, t1.z, d);
    assert.ok(mine().length >= 6, `plus de 5 tours : ${mine().length}`);
    assert.equal(g0 - ea.stock.wood, zones.TOWER_COST.wood * (mine().length - 1), `chacune ${zones.TOWER_COST.wood} bois`);
    for (const [k, z] of Object.entries(save)) game.economy[k].zone = z;
    game.towers = game.towers.filter((x) => zones.isBarracks(x)); game.hp.towers = Object.fromEntries(game.towers.map((x) => [x.id, zones.barracksMaxHp(game.economy[x.owner])])); // (on garde les casernes)
  });

  await step('types d\'armées indépendants (3 de chaque, prix séparés) ; centre niveau 4 ; tourelle mobile (boulet toutes les 5 s à l\'arrêt, 10 dégâts par niveau, portée, blindage)', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e4, coal: 1e4, oil: 1e4 } });
    for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
    const kept = game.armies;
    game.armies = game.armies.filter((q) => q.owner !== pa.id);
    for (let k = 0; k < zones.ARMY_MAX; k++) assert.ok(manager.buildArmy(room, pa, t).ok);
    const g0 = ea.stock.wood;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer' }).ok);
    assert.equal(g0 - ea.stock.wood, 75, '3 infanteries : le premier tireur coûte toujours 75 bois');
    assert.equal(manager.buildArmy(room, pa, t).code, 'army_limit', '3 infanteries au plus (étape 132)');
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'archer' }).ok, 'mais encore des tireurs');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'turret' }).code, 'not_available', 'tourelle mobile : centre niveau 4');
    game.armies = kept;
    // Centre niveau 4 : 500 bois + 250 charbon + 150 pétrole, 3000 PV (étape 134 : + la différence des PV max)
    game.hp.centers[pa.id] = zones.centerMaxHp(3) / 2;
    const o4 = ea.stock.oil;
    assert.ok(manager.upgrade(room, pa, { id: 'cc4' }, t).ok);
    assert.equal(o4 - ea.stock.oil, zones.UPGRADES.cc4.cost.oil);
    assert.equal(ea.ccLevel, 4);
    assert.equal(game.hp.centers[pa.id], zones.centerMaxHp(3) / 2 + zones.centerMaxHp(4) - zones.centerMaxHp(3), 'les dégâts restent');
    game.hp.centers[pa.id] = zones.centerMaxHp(4);
    assert.equal(zones.UPGRADES.turret, undefined, 'plus de tourelle automatique');
    // Tourelle mobile : 450 or + 250 charbon + 150 pétrole, 1500 PV, 2 fois plus lente, pas de recrues
    const others = game.armies;
    game.armies = [];
    const before = { g: ea.stock.wood, c: ea.stock.coal, o: ea.stock.oil };
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'turret' }).ok);
    const tur = game.armies.at(-1);
    assert.deepEqual([before.g - ea.stock.wood, before.c - ea.stock.coal, before.o - ea.stock.oil], [500, 0, 100], '500 bois + 100 pétrole');
    assert.equal(tur.hp, zones.ARMY_TYPES.turret.hp, '1500 PV (étape 230)'); assert.equal(tur.level, 1);
    assert.equal(tur.speed, zones.ARMY_SPEED * zones.ARMY_TYPES.turret.speedFactor * ((ea.armySpeedMult ?? 1) > 1 ? zones.ARMY_SPEED_BOOST.turret : 1), 'plus lente que l\'infanterie (étape 468 : × 1,5 avec l\'amélioration)');
    assert.equal(manager.recruit(room, pa, { id: tur.id, qty: 1 }, t).code, 'not_available');
    assert.deepEqual(zones.armyPrice('turret', 1), { wood: 800, oil: 250 });
    assert.equal(zones.armyPrice('turret', 2), null, '2 tourelles au plus (étape 277)');
    // Elle tire à l'arrêt sur l'armée ennemie à sa portée (30 m) : 30 dégâts, puis une salve toutes les 3 s
    const c = game.zones[pa.id];
    const sp = near(c[0], c[1], 14);
    Object.assign(tur, { x: sp[0], z: sp[1], path: null, at: t });
    eb.stock.wood = 1e6;
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    const fp = near(sp[0], sp[1], 22);
    Object.assign(foe, { x: fp[0], z: fp[1], path: null, at: t, men: 40, hp: 2000, maxHp: 2000, target: null });
    game.armies = [tur, foe];
    run(0.4);
    assert.ok(tur.volleyAt, 'boulet annoncé');
    assert.equal(foe.hp, 2000, 'étape 154 : obus en vol, pas encore de dégâts');
    run(0.8);
    assert.equal(foe.hp, 1970, 'premier boulet : 30 dégâts (à 22 m), quand les 4 obus ont touché');
    run(1.6);
    assert.equal(foe.hp, 1970, 'rien avant 3 s');
    run(1.4);
    assert.equal(foe.hp, 1940, 'deuxième salve (3 s, à son impact)');
    // En marche : elle ne tire pas
    tur.path = [[sp[0] + 40, sp[1]]]; tur.at = t; tur.reload = zones.TURRET_SHOT_S;
    run(1);
    assert.equal(foe.hp, 1940, 'en marche : pas de tir');
    Object.assign(tur, { x: sp[0], z: sp[1], path: null, at: t });
    // Un niveau de plus : 60 or + 30 charbon + 10 pétrole ; 45 dégâts
    const g1 = ea.stock.wood;
    assert.ok(manager.turretLevel(room, pa, { id: tur.id }, t).ok);
    assert.equal(tur.level, 2); assert.equal(g1 - ea.stock.wood, zones.TURRET_LEVEL_COST.wood);
    assert.equal(manager.turretLevel(room, pb, { id: tur.id }, t).code, 'bad_target', 'seulement SA tourelle');
    tur.level = zones.TURRET_MAX_LEVEL;
    assert.equal(manager.turretLevel(room, pa, { id: tur.id }, t).code, 'not_available', 'niveau 30 au plus');
    tur.level = 2;
    tur.reload = zones.TURRET_SHOT_S;
    run(1.2);
    assert.equal(foe.hp, 1895, 'niveau 2 : 45 dégâts par salve');
    // Portée + 20 m (le blindage a été retiré)
    assert.equal(zones.armyRange(tur, ea), 30);
    assert.ok(manager.upgrade(room, pa, { id: 'turretRange' }, t).ok);
    assert.equal(zones.armyRange(tur, ea), 30 + zones.TURRET_RANGE_UP, `portée : 30 → ${30 + zones.TURRET_RANGE_UP} m`);
    assert.equal(manager.upgrade(room, pa, { id: 'turretArmor' }, t).code, 'bad_message', 'plus de blindage de la tourelle');
    game.armies = others;
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  await step('armées : jamais les unes sur les autres (même destination : la dernière se décale, sans détour)', () => {
    const saved = game.armies;
    const sp = game.zones[pa.id];
    const mk = (id, owner, x, z) => ({ id, owner, kind: 'infantry', x, z, men: 1, hp: 50, maxHp: 50, path: null, at: t, speed: zones.ARMY_SPEED });
    const base = near(sp[0], sp[1], 30);
    const A = mk(9001, pa.id, base[0], base[1]), B = mk(9002, pa.id, base[0] + 20, base[1]), E = mk(9003, pb.id, base[0] - 25, base[1]);
    game.armies = [A, B, E];
    const dest = near(sp[0], sp[1], 45);
    assert.ok(manager.moveArmy(room, pa, { id: A.id, x: dest[0], z: dest[1] }, t).ok);
    assert.ok(manager.moveArmy(room, pa, { id: B.id, x: dest[0], z: dest[1] }, t).ok);
    const endA = A.path.at(-1), endB = B.path.at(-1);
    assert.ok(Math.hypot(endA[0] - endB[0], endA[1] - endB[1]) >= zones.armySpacing(A, B) - 0.01, 'deux destinations distinctes dès l\'ordre');
    assert.ok(Math.hypot(endB[0] - dest[0], endB[1] - dest[1]) < Math.max(2.5, zones.armySpacing(A, B)) * 1.3, '… tout près du point visé');
    // Deux armées arrêtées au même endroit (l'une ennemie, sans combat ici : on la met hors de portée ensuite) : la dernière se décale
    Object.assign(E, { x: endA[0] + 0.5, z: endA[1], path: null, at: t });
    run(40); // A et B arrivent ; E est sur A
    const pA = zones.armyPosAt(A, t), pB = zones.armyPosAt(B, t), pE = zones.armyPosAt(E, t);
    const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
    const SP = zones.armySpacing(A, B); // (étape 255 : selon leur encombrement)
    assert.ok(gap(pA, pB) >= SP - 0.6 && gap(pA, pE) >= SP - 0.6 && gap(pB, pE) >= SP - 0.6, `séparées : ${gap(pA, pB).toFixed(1)} / ${gap(pA, pE).toFixed(1)} / ${gap(pB, pE).toFixed(1)}`);
    game.armies = saved;
  });

  await step('saboteurs (niveau 2) : 3 armées au plus (étape 132), 15 PV, 3 fois plus rapides ; sabotage : exploitations ennemies bloquées 30 s, recharge 1 min 30', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e4, coal: 1e4, oil: 1e4 } });
    const kept = game.armies;
    game.armies = [];
    const g0 = ea.stock.wood, c0 = ea.stock.coal;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'saboteur' }).ok);
    const sab = game.armies.at(-1);
    assert.equal(g0 - ea.stock.wood, 30); assert.equal(c0 - ea.stock.coal, 10);
    assert.equal(sab.hp, 15); assert.equal(sab.men, 1);
    assert.equal(sab.speed, zones.ARMY_SPEED * 3 * ((ea.armySpeedMult ?? 1) > 1 ? zones.ARMY_SPEED_BOOST.saboteur : 1), '3 fois l\'infanterie (étape 468 : × 1,8 avec l\'amélioration)');
    for (let k = 0; k < 1; k++) assert.ok(manager.buildArmy(room, pa, t, { kind: 'saboteur' }).ok, 'jusqu\'à 3 armées de saboteurs (étape 132)');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'saboteur' }).code, 'army_limit', 'pas une 3e');
    game.armies = game.armies.filter((q) => q === sab || q.kind !== 'saboteur'); // (la suite : un seul)
    // 100 soldats au plus par armée
    assert.equal(manager.recruit(room, pa, { id: sab.id, qty: 100 }, t).code, 'army_too_many', '1 + 100 : trop');
    assert.ok(manager.recruit(room, pa, { id: sab.id, qty: 99 }, t).ok, 'jusqu\'à 100');
    assert.equal(sab.men, 100);
    assert.equal(manager.recruit(room, pa, { id: sab.id, qty: 1 }, t).code, 'army_full', 'armée complète');
    Object.assign(sab, { men: 1, hp: 15, maxHp: 15 }); Object.assign(ea, { stock: { ...ea.stock, coal: 1e4 } });
    const g0b = ea.stock.wood, c0b = ea.stock.coal;
    assert.ok(manager.recruit(room, pa, { id: sab.id, qty: 2 }, t).ok);
    assert.equal(sab.hp, 45); assert.equal(sab.men, 3);
    assert.equal(g0b - ea.stock.wood, 60, '+ 30 bois par saboteur'); assert.equal(c0b - ea.stock.coal, 20, '+ 10 charbon');
    void g0; void c0;
    game.armies = []; // détruit : on peut en reconstruire un
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'saboteur' }).ok, 'reconstruit après sa destruction');
    const s2 = game.armies.at(-1);
    // (étape 288 : plus de sabotage — les pilleurs : voir pillage.js)
    assert.equal(manager.sabotage(room, pa, { id: s2.id }, t).code, 'not_available');
    assert.equal(zones.UPGRADES.sabotage, undefined, 'plus d\'amélioration « Sabotage »');
    assert.equal(zones.ARMY_TYPES.saboteur.name, 'Pilleurs');
    game.armies = kept;
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  await step('mines explosives : posées dans sa zone sur un endroit libre (250 or + 100 pétrole, 10 au plus), invisibles des autres, explosent sur une armée ennemie', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, stock: { ...ea.stock, wood: 1e4, coal: 1e4, oil: 1e4 } });
    for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
    ea.zone = { radius: zones.ZONE_BASE_RADIUS, at: t, from: zones.ZONE_BASE_RADIUS, target: null, index: null };
    const c = game.zones[pa.id];
    /** Un endroit libre à `d` m du centre (essaie plusieurs directions). */
    const spot = (d) => {
      for (let k = 0; k < 64; k++) {
        const p = [c[0] + Math.cos(k / 10) * d, c[1] + Math.sin(k / 10) * d];
        if (zones.mineSpotOk(p[0], p[1], [{ x: c[0], z: c[1], R: zones.ZONE_BASE_RADIUS }], { nodes: game.resources.map(([, x, z]) => [x, z]), centers: [[c[0], c[1], zones.centerFootprint(ea.ccLevel)]], towers: game.towers.map((q) => [q.x, q.z, zones.isBarracks(q) ? zones.barracksFootprint(zones.barracksLevel(game.economy[q.owner])) : zones.TOWER_RADIUS]), armies: game.armies.map((q) => [q.x, q.z]), mines: game.mines.map((m) => [m.x, m.z]) })) return p; // (étape 212 : le centre grandit avec son niveau)
      }
      return null;
    };
    const p0 = spot(Math.max(12, zones.centerFootprint(ea.ccLevel) + 4));
    // (étape 550 : plus d'amélioration « Mine explosive » à acheter)
    assert.equal(manager.placeMine(room, pa, { x: c[0], z: c[1] }, t).code, 'bad_spot', 'pas sur un bâtiment');
    assert.equal(manager.placeMine(room, pa, { x: c[0] + 60, z: c[1] }, t).code, 'bad_spot', 'pas hors de la zone d\'influence');
    const oil0 = ea.stock.oil;
    const r = manager.placeMine(room, pa, { x: p0[0], z: p0[1] }, t);
    assert.ok(r.ok, `mine posée (${r.code})`);
    assert.equal(oil0 - ea.stock.oil, 100, '100 pétrole (+ 250 or)');
    const mine = game.mines.find((m) => m.id === r.id);
    assert.equal(game.hp.mines[mine.id], zones.MINE_HP, '50 PV');
    assert.deepEqual(last(a, 'economy').mines.map((m) => m.id), [mine.id], 'Alice voit sa mine');
    assert.deepEqual(last(b, 'economy').mines, [], 'Bob ne la voit pas');
    assert.equal(manager.welcome(room, pb).game.mines.length, 0, 'même à la reconnexion');
    // Charge : 1 pétrole = 1 dégât
    assert.equal(manager.chargeMine, undefined, 'plus de charge à augmenter');
    // 10 mines au plus, prix constant
    let n = 1;
    while (n < 10) { const p = spot(6 + n); if (!p) break; if (manager.placeMine(room, pa, { x: p[0], z: p[1] }, t).ok) n++; else break; }
    if (n === 10) { const p = spot(17); if (p) assert.equal(manager.placeMine(room, pa, { x: p[0], z: p[1] }, t).code, 'mine_limit'); }
    game.mines = [mine];
    // Une armée de Bob entre dans la zone : la mine explose (500 dégâts) ; une armée d'Alice ne la déclenche pas
    assert.ok(manager.buildArmy(room, pa, t).ok);
    const friend = game.armies.at(-1);
    Object.assign(friend, { x: mine.x + 3, z: mine.z, path: null, at: t, men: 2, hp: 100, maxHp: 100, target: null });
    const others = game.armies.filter((q) => q !== friend);
    game.armies = [friend];
    run(1);
    assert.equal(game.mines.length, 1, 'pas pour son propriétaire');
    eb.stock.wood = 1e6;
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    Object.assign(foe, { x: mine.x - 25, z: mine.z, path: [[mine.x + 25, mine.z]], at: t, men: 40, hp: 2000, maxHp: 2000, target: null });
    game.armies = [friend, foe];
    friend.x = mine.x + 40; // hors de portée pour la suite
    run(20);
    assert.equal(game.mines.length, 0, 'explosée');
    assert.equal(foe.hp, 2000 - 500, '500 dégâts');
    assert.ok(last(b, 'destroyed').events.some((e) => e.kind === 'mine'), 'l\'explosion est visible par tous');
    // Détection : une tourelle mobile de Bob révèle une mine d'Alice à sa portée ; elle peut alors la détruire (10 PV)
    const m2 = { id: 4242, owner: pa.id, x: mine.x, z: mine.z, charge: 500 };
    game.mines = [m2]; game.hp.mines = { 4242: zones.MINE_HP };
    const tp = near(m2.x, m2.z, 25);
    const tur = { id: 8888, owner: pb.id, kind: 'turret', level: 1, x: tp[0], z: tp[1], men: 1, hp: 1500, maxHp: 1500, path: null, at: t, speed: 0.75 };
    game.armies = [tur];
    assert.deepEqual(zones.detectedMines(game, pb.id, game.mines, t).map((m) => m.id), [4242], 'la tourelle (30 m) détecte la mine (25 m)');
    assert.deepEqual(zones.detectedMines(game, pc.id, game.mines, t), [], 'pas les autres joueurs');
    assert.ok(manager.welcome(room, pb).game.mines.some((m) => m.id === 4242 && m.hp === zones.MINE_HP), 'Bob la reçoit, avec ses PV');
    assert.ok(!manager.welcome(room, pc).game.mines.some((m) => m.id === 4242), 'Cleo non');
    tur.level = 5; // 50 dégâts par salve : une salve suffit
    run(2); // la tourelle tire toute seule sur la mine détectée (étape 154 : dégâts à l'impact des obus)
    assert.equal(game.mines.length, 0, 'mine détruite (50 PV)');
    assert.ok(last(b, 'destroyed').events.some((e) => e.kind === 'mine_destroyed'));
    friend.x = mine.x + 40;
    game.armies = others;
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  await step('uranium (centrale : 50 ouvriers, 350 bois, 250 charbon, 100 pétrole, 1000 PV) ; centre niveau 5 ; troll irradié (1 à la fois, 2000 PV, n\'attaque pas, -10 PV/s autour de lui) ; attaque automatique des bâtiments ; mine : dégâts de zone', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, workers: 50, stock: { wood: 1e4, coal: 1e4, oil: 1e4, uranium: 0, crystal: 0 } });
    for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
    const zoneSave = ea.zone;
    ea.zone = { radius: 1000, at: t, from: 1000, target: null, index: null };
    const u = game.resources.findIndex((r, i) => r[0] === 'uranium' && game.exploited[i] === undefined);
    assert.ok(manager.exploit(room, pa, { index: u }, t).ok);
    assert.equal(ea.workers, 0);
    assert.equal(ea.stock.wood, 1e4 - (zones.EXPLOIT.uranium.cost.wood ?? 0));
    assert.equal(ea.stock.coal, 1e4 - (zones.EXPLOIT.uranium.cost.coal ?? 0));
    assert.equal(ea.stock.oil, 1e4 - (zones.EXPLOIT.uranium.cost.oil ?? 0));
    assert.equal(game.hp.exploits[u], zones.HP.uranium * (ea.hpMult ?? 1));
    assert.equal(ea.rates.uranium, 1, '1 uranium / s');
    ea.zone = zoneSave;
    delete game.exploited[u]; delete game.hp.exploits[u]; ea.rates.uranium = 0;
    // Centre niveau 5 : 1000 bois + 750 charbon + 500 pétrole + 150 uranium
    ea.stock.uranium = zones.UPGRADES.cc5.cost.uranium - 1;
    assert.equal(manager.upgrade(room, pa, { id: 'cc5' }, t).code, 'not_enough_resources');
    ea.stock.uranium = 400;
    const u5 = ea.stock.uranium, o5 = ea.stock.oil;
    assert.ok(manager.upgrade(room, pa, { id: 'cc5' }, t).ok);
    assert.equal(ea.ccLevel, 5);
    assert.equal(u5 - ea.stock.uranium, zones.UPGRADES.cc5.cost.uranium); assert.equal(o5 - ea.stock.oil, zones.UPGRADES.cc5.cost.oil);
    game.hp.centers[pa.id] = zones.centerMaxHp(5);
    // Troll irradié : 2000 or + 150 uranium ; un seul à la fois (détruit, on peut en reconstruire un)
    assert.equal(manager.buildArmy(room, pb, t, { kind: 'troll' }).code, 'not_available');
    const kept = game.armies;
    game.armies = [];
    const g0 = ea.stock.wood, w0 = ea.stock.wood;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'troll' }).ok);
    const troll = game.armies.at(-1);
    assert.equal(g0 - ea.stock.wood, 2000, '2000 bois');
    void w0;
    assert.equal(ea.stock.uranium, 400 - zones.UPGRADES.cc5.cost.uranium - 150, '150 uranium (après ceux du niveau 5)');
    assert.equal(troll.hp, 3000);
    assert.equal(troll.speed, 2 * zones.ARMY_SPEED_BOOST.troll, 'géant : × 1,5 avec l\'amélioration (étape 468)');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'troll' }).code, 'unique_limit', 'un seul à la fois');
    { // détruit : on peut en reconstruire un (au même prix)
      const u = ea.stock.uranium;
      game.armies = []; ea.stock.uranium = 1000;
      assert.ok(manager.buildArmy(room, pa, t, { kind: 'troll' }).ok, 'reconstruit après sa destruction');
      game.armies = [troll];
      ea.stock.uranium = u; ea.stock.wood += 2000;
    }
    assert.equal(manager.recruit(room, pa, { id: troll.id, qty: 1 }, t).code, 'not_available');
    // Ses radiations : -25 PV / s pour chaque armée ennemie à moins de 35 m ; il n'attaque pas
    const c = game.zones[pa.id];
    const tp = near(c[0], c[1], 40);
    Object.assign(troll, { x: tp[0], z: tp[1], path: null, at: t });
    eb.stock.wood = 1e6;
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const f1 = game.armies.at(-1);
    const p1 = near(tp[0], tp[1], 25);
    Object.assign(f1, { x: p1[0], z: p1[1], path: null, at: t, men: 20, hp: 1000, maxHp: 1000, target: null });
    assert.equal(manager.attack(room, pa, { id: troll.id, target: { kind: 'army', id: f1.id } }, t).code, 'no_attack');
    run(2);
    assert.equal(f1.hp, 1000 - 50, '25 PV / s');
    assert.equal(troll.hp, 3000, 'à 25 m, l\'infanterie ne peut pas le toucher');
    game.armies = game.armies.filter((q) => q !== f1);
    // Attaque automatique des bâtiments : une infanterie sans ordre près d'une tour ennemie l'attaque
    game.towers = [...game.towers.filter((x) => zones.isBarracks(x)), { id: 950, owner: pa.id, x: c[0] + 12, z: c[1] }];
    game.hp.towers = { 950: 1000 };
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const raider = game.armies.at(-1);
    const rp = near(c[0] + 12, c[1], 5);
    Object.assign(raider, { x: rp[0], z: rp[1], path: null, at: t, men: 10, hp: 500, maxHp: 500, target: null });
    game.armies = [raider];
    run(1);
    assert.ok(game.hp.towers[950] <= 990, `la tour est attaquée toute seule (${game.hp.towers[950]} PV)`);
    // Mine : chaque armée ennemie dans la zone prend toute la charge
    if (!zones.hasMines(ea)) ea.upgrades.push('mines');
    const far = near(c[0], c[1], 60);
    game.mines = [{ id: 77, owner: pa.id, x: far[0], z: far[1], charge: 500 }];
    game.hp.mines = { 77: zones.MINE_HP };
    game.armies = game.armies.filter((q) => q.owner !== pb.id); // (étape 277 : 2 armées de chaque type au plus)
    const two = [near(far[0], far[1], 4), near(far[0], far[1], 6)].map((p) => {
      assert.ok(manager.buildArmy(room, pb, t).ok);
      const q = game.armies.at(-1);
      Object.assign(q, { x: p[0], z: p[1], path: null, at: t, men: 40, hp: 2000, maxHp: 2000, target: null });
      return q;
    });
    game.armies = two;
    run(0.4);
    assert.deepEqual(two.map((q) => q.hp), [1500, 1500], '500 dégâts pour CHACUNE des deux armées');
    game.armies = kept;
    game.towers = game.towers.filter((x) => zones.isBarracks(x)); game.hp.towers = Object.fromEntries(game.towers.map((x) => [x.id, zones.barracksMaxHp(game.economy[x.owner])])); game.mines = [];
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  await step('séisme du troll (50 dégâts/s aux bâtiments pendant 10 s, toutes les 3 min) ; armées irradiées annoncées ; missile nucléaire (1 min, 1000 dégâts à 50 m, un seul à la fois)', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, stock: { wood: 1e4, coal: 1e4, oil: 1e4, uranium: 1e4, crystal: 0 } });
    for (const k of Object.keys(ea.rates)) ea.rates[k] = 0;
    const kept = game.armies;
    const cb = game.zones[pb.id];
    const tp = near(cb[0], cb[1], 20);
    const troll = { id: 990, owner: pa.id, kind: 'troll', x: tp[0], z: tp[1], men: 100, hp: 5000, maxHp: 5000, path: null, at: t, speed: 2 };
    eb.stock.wood = 1e6;
    assert.ok(manager.buildArmy(room, pb, t).ok);
    const foe = game.armies.at(-1);
    Object.assign(foe, { x: cb[0] + 30, z: cb[1], path: null, at: t, men: 1, hp: 50000, maxHp: 50000, target: null });
    game.armies = [troll, foe];
    const hp0 = game.hp.centers[pb.id] = 3000; // (assez de PV pour ne pas être éliminé pendant le test)
    run(1);
    assert.equal(game.hp.centers[pb.id], hp0, 'ses radiations ne touchent pas les bâtiments');
    if (zones.inZone(Math.hypot(foe.x - troll.x, foe.z - troll.z), 35, 4)) assert.deepEqual(last(a, 'economy').irradiated, [foe.id], 'armée irradiée annoncée (animation)');
    assert.equal(manager.quake(room, pa, { id: troll.id }, t).code, 'not_available', 'il faut l\'amélioration');
    assert.ok(manager.upgrade(room, pa, { id: 'quake' }, t).ok);
    // (étape 154 : une caserne est un bâtiment : le séisme la touche aussi)
    const bk = giveBarracks(game, pb.id, [troll.x, troll.z]);
    const bkHp0 = game.hp.towers[bk.id] = 5000;
    assert.ok(manager.quake(room, pa, { id: troll.id }, t).ok);
    assert.equal(manager.quake(room, pa, { id: troll.id }, t).code, 'cooldown');
    run(10);
    assert.ok(game.hp.towers[bk.id] < bkHp0 - 400, `séisme : la caserne aussi (${bkHp0 - (game.hp.towers[bk.id] ?? 0)} dégâts, à ${Math.round(Math.hypot(bk.x - troll.x, bk.z - troll.z))} m)`);
    game.towers = game.towers.filter((q) => q !== bk); delete game.hp.towers[bk.id];
    assert.ok(Math.abs(game.hp.centers[pb.id] - (hp0 - 750)) <= 2, `séisme : 750 dégâts en 10 s (${hp0 - game.hp.centers[pb.id]})`);
    const h1 = game.hp.centers[pb.id];
    run(2);
    assert.equal(game.hp.centers[pb.id], h1, 'fini au bout de 10 s');
    t += 170000;
    assert.ok(manager.quake(room, pa, { id: troll.id }, t).ok, 'de nouveau prêt 3 minutes après');
    troll.quakeUntil = 0;
    // Étape 221 : foudre radioactive — préparée depuis le géant, jetée dans sa zone d'influence, 1000 dégâts en 10 s
    game.hp.centers[pb.id] = hp0;
    const savedExploits = { exploited: { ...game.exploited }, hp: { ...game.hp.exploits }, rates: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(game.economy).map(([k, v]) => [k, v.rates])))) };
    game.armies = [troll];
    assert.equal(manager.prepareBolt(room, pa, { id: troll.id }, t).code, 'not_available');
    assert.ok(manager.upgrade(room, pa, { id: 'nuke' }, t).ok);
    assert.equal(manager.launchNuke(room, pa, { x: cb[0], z: cb[1] }, t).code, 'bolt_not_ready', 'il faut d\'abord la préparer');
    const u0 = ea.stock.uranium, gn = ea.stock.wood;
    assert.ok(manager.prepareBolt(room, pa, { id: troll.id }, t).ok);
    assert.equal(u0 - ea.stock.uranium, 300, '300 uranium');
    assert.equal(gn - ea.stock.wood, 1500, '+ 1500 bois');
    assert.equal(manager.prepareBolt(room, pa, { id: troll.id }, t).code, 'nuke_pending', 'une seule à la fois');
    run(zones.buildMs('nuke') / 1000 + 0.4);
    assert.ok(troll.bolt, 'prête'); // (étape 440 : la foudre est celle du géant)
    assert.equal(manager.launchNuke(room, pa, { x: troll.x + 80, z: troll.z }, t).code, 'out_of_range', 'seulement dans la zone du géant');
    assert.ok(manager.launchNuke(room, pa, { x: cb[0], z: cb[1] }, t).ok);
    assert.equal(last(c, 'nuke_launched').owner, pa.id, 'tout le monde est prévenu');
    assert.ok(!troll.bolt, 'utilisée');
    Object.assign(foe, { x: cb[0] + 10, z: cb[1], hp: 5000, maxHp: 5000 });
    game.armies = [foe];
    run(5);
    const mid = hp0 - game.hp.centers[pb.id];
    assert.ok(mid > 400 && mid < 600, `la moitié au bout de 5 s (${mid})`);
    run(5.4);
    assert.equal(game.hp.centers[pb.id], Math.max(0, hp0 - 1000), '1000 dégâts au centre en 10 s');
    assert.equal(foe.hp, 4000, '1000 dégâts à l\'armée');
    assert.equal(game.nukes.length, 0, 'finie');
    // Étape 226 : ni le géant ni la tourelle mécanique ne craignent les radiations ; le séisme ébranle la tourelle
    const tur = { id: 994, owner: pb.id, kind: 'turret', x: troll.x + 10, z: troll.z, hp: 2500, maxHp: 2500, men: 1, path: null, at: t, level: 1 };
    const g2 = { id: 995, owner: pb.id, kind: 'troll', x: troll.x - 10, z: troll.z, hp: 5000, maxHp: 5000, men: 100, path: null, at: t, speed: 2 };
    game.armies = [troll, tur, g2];
    run(2);
    assert.equal(g2.hp, 5000, 'le géant ennemi : insensible aux radiations');
    assert.equal(tur.hp, 2500, 'la tourelle mécanique : insensible aux radiations');
    troll.quakeReadyAt = 0; troll.quakeUntil = 0;
    assert.ok(manager.quake(room, pa, { id: troll.id }, t).ok);
    run(2);
    assert.ok(tur.hp < 2500 - 100, `le séisme ébranle la tourelle (${2500 - tur.hp})`);
    troll.quakeUntil = 0;
    game.armies = kept;
    game.hp.centers[pb.id] = zones.centerMaxHp(game.economy[pb.id].ccLevel ?? 1);
    // (le missile a pu toucher des exploitations voisines : on remet tout comme avant pour la suite)
    game.exploited = savedExploits.exploited; game.hp.exploits = savedExploits.hp;
    for (const [k, r] of Object.entries(savedExploits.rates)) game.economy[k].rates = r;
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  await step('blindage des exploitations (PV × 2 encore) ; renforcement des tours (PV × 2) ; anti-missile nucléaire (intercepte un missile dans la zone d\'un bâtiment équipé)', () => {
    const ea = game.economy[pa.id], eb = game.economy[pb.id];
    Object.assign(ea, { at: t, stock: { wood: 1e4, coal: 1e4, oil: 1e4, uranium: 1e4, crystal: 0 } });
    Object.assign(eb, { at: t, stock: { wood: 1e4, coal: 1e4, oil: 1e4, uranium: 1e4, crystal: 0 } });
    for (const e of [ea, eb]) for (const k of Object.keys(e.rates)) e.rates[k] = 0;
    // Blindage : il faut « Renforcer les exploitations » ; ensuite × 2 (× 4 en tout)
    const before = game.hp.exploits[forest];
    assert.equal(ea.hpMult, 2);
    assert.ok(manager.upgrade(room, pa, { id: 'armor' }, t).ok);
    assert.equal(ea.hpMult, 4);
    assert.equal(game.hp.exploits[forest], before * 2);
    // Tours : 1000 → 2000 PV
    const c = game.zones[pa.id];
    game.towers = [...game.towers.filter((x) => zones.isBarracks(x)), { id: 960, owner: pa.id, x: c[0] + 12, z: c[1] }];
    game.hp.towers = { 960: 1000 };
    assert.ok(manager.upgrade(room, pa, { id: 'towerArmor' }, t).ok);
    assert.equal(game.hp.towers[960], 2000);
    assert.equal(zones.towerMaxHp(ea), 2000);
    // Anti-missile : Alice équipe son centre ; Bob (niveau 5, missile) vise le centre d'Alice : le missile explose en vol
    assert.equal(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).code, 'not_available');
    assert.ok(manager.upgrade(room, pa, { id: 'antinuke' }, t).ok);
    const g0 = ea.stock.wood, u0 = ea.stock.uranium;
    assert.ok(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).ok);
    assert.equal(g0 - ea.stock.wood, 1250, '1250 bois');
    assert.equal(u0 - ea.stock.uranium, 150, '+ 150 uranium');
    assert.equal(game.antinukes[`center:${pa.id}`], 1);
    assert.equal(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).code, 'antinuke_installed', 'un seul à la fois');
    assert.equal(ea.stock.uranium, u0 - 150);
    Object.assign(eb, { ccLevel: 5, upgrades: [...(eb.upgrades ?? []), 'nuke'] });
    const giantB = { id: 993, owner: pb.id, kind: 'troll', x: c[0] + 20, z: c[1], men: 100, hp: 5000, maxHp: 5000, path: null, at: t, speed: 2, bolt: true };
    const keptA = game.armies; game.armies = [giantB];
    const hp0 = game.hp.centers[pa.id] = zones.centerMaxHp(5);
    assert.ok(manager.launchNuke(room, pb, { x: c[0], z: c[1] }, t).ok);
    game.armies = keptA;
    run(11);
    assert.equal(game.hp.centers[pa.id], hp0, 'intercepté : aucun dégât');
    assert.equal(game.antinukes[`center:${pa.id}`] ?? 0, 0, 'la protection est consommée');
    assert.ok(manager.addAntinukes(room, pa, { target: { kind: 'center' } }, t).ok, 'rachetable au même prix');
    assert.equal(ea.stock.uranium, u0 - 300);
    assert.ok(last(b, 'destroyed').events.some((e) => e.kind === 'nuke_intercepted'));
    game.towers = game.towers.filter((x) => zones.isBarracks(x)); game.hp.towers = Object.fromEntries(game.towers.map((x) => [x.id, zones.barracksMaxHp(game.economy[x.owner])])); game.antinukes = {};
    eb.ccLevel = 1; eb.upgrades = eb.upgrades.filter((u) => u !== 'nuke');
    ea.stock.wood = 1e6; eb.stock.wood = 1e6;
  });

  const army = (p, x, z, men) => {
    if (!game.towers.some((q) => q.owner === p.id && zones.isBarracks(q))) giveBarracks(game, p.id); // (détruite par un missile plus haut)
    assert.ok(manager.buildArmy(room, p, t).ok);
    const q = game.armies.at(-1);
    Object.assign(q, { x, z, path: null, at: t, men, hp: men * zones.SOLDIER_HP });
    return q;
  };

  await step('attaquer : seulement avec SA armée, seulement une cible adverse', () => {
    const r = game.resources[forest];
    const p = near(r[1], r[2], 5);
    const bob = army(pb, p[0], p[1], 5);
    assert.equal(manager.attack(room, pa, { id: bob.id, target: { kind: 'exploit', index: forest } }, t).code, 'not_yours');
    assert.equal(manager.attack(room, pb, { id: bob.id, target: { kind: 'center', id: pb.id } }, t).code, 'own_target');
    const neutral = game.resources.findIndex((r, i) => game.exploited[i] === undefined);
    assert.equal(manager.attack(room, pb, { id: bob.id, target: { kind: 'exploit', index: neutral } }, t).code, 'bad_target'); // non exploitée
    assert.equal(manager.attack(room, pb, { id: bob.id, target: { kind: 'nope' } }, t).code, 'bad_message');
    room.test = { bob };
  });

  await step('exploitation détruite : 5 soldats = 12,5 dégâts / s ; la forêt redevient neutre, les ouvriers sont perdus', () => {
    const { bob } = room.test;
    game.armies = game.armies.filter((q) => q === bob || q.owner === pa.id); // (les autres armées attaqueraient la forêt toutes seules)
    game.exploited[forest] = pa.id;
    game.hp.exploits[forest] = 200; // (elle a pu être abîmée par les tests précédents)
    const workers = game.economy[pa.id].workers;
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'exploit', index: forest } }, t).ok);
    run(1);
    assert.equal(game.hp.exploits[forest], 188, '5 soldats × 2,5 dégâts/s (5 toutes les 2 s) : 12,5 en 1 s (200 PV : forêt renforcée)');
    assert.equal(bob.engaged, `exploit:${forest}`, 'combat engagé (pour l\'animation)');
    run(39.2);
    assert.equal(game.exploited[forest], undefined, 'redevenue neutre');
    assert.equal(game.hp.exploits[forest], undefined);
    assert.equal(game.economy[pa.id].workers, workers, 'ouvriers perdus (pas rendus)');
    assert.equal(game.economy[pa.id].rates.wood, 0);
    assert.equal(bob.target, null, 'cible détruite : l\'armée s\'arrête');
    assert.ok(b.sent.some((m) => m.type === 'destroyed' && m.events.some((e) => e.kind === 'exploit')), 'explosion annoncée');
  });

  await step('cible hors de portée : l\'armée marche jusqu\'à elle, puis le combat s\'engage', () => {
    const { bob } = room.test;
    const cz = game.zones[pc.id];
    const p = near(cz[0], cz[1], 45);
    Object.assign(bob, { x: p[0], z: p[1], path: null, at: t, men: 5, hp: 5 * zones.SOLDIER_HP });
    game.hp.centers[pc.id] = 5000; // (assez de PV pour que Cleo ne soit pas éliminée pendant le test)
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'center', id: pc.id } }, t).ok);
    assert.ok(bob.path && bob.path.length >= 1, 'en route');
    run(120);
    assert.ok(game.hp.centers[pc.id] < 5000, `le centre de Cleo est attaqué (${game.hp.centers[pc.id]} PV)`);
    game.hp.centers[pc.id] = 500;
    assert.equal(bob.path, null, 'arrêtée à portée');
    // un ordre de marche annule l'attaque
    const q = near(bob.x, bob.z, 20);
    assert.ok(manager.moveArmy(room, pb, { id: bob.id, x: q[0], z: q[1] }, t).ok);
    assert.equal(bob.target, null);
  });

  await step('armée contre armée : dégâts mutuels, riposte automatique, 0 soldat = l\'armée disparaît et libère sa place', () => {
    const { bob } = room.test;
    const cb = game.zones[pb.id];
    const p = near(cb[0], cb[1], 30); // loin des bâtiments adverses (une armée sans ordre les attaquerait toute seule)
    Object.assign(bob, { path: null, at: t, men: 10, hp: 10 * zones.SOLDIER_HP, x: p[0], z: p[1], target: null });
    const q = near(bob.x, bob.z, 5);
    const alice = army(pa, q[0], q[1], 6); // sans ordre : elle ripostera
    const before = game.armies.filter((x) => x.owner === pa.id).length;
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'army', id: alice.id } }, t).ok);
    run(5);
    const full = 6 * zones.SOLDIER_HP;
    assert.ok(alice.hp >= full - 130 && alice.hp <= full - 115, `10 soldats × 2,5 dégâts / s : ~125 PV en 5 s (${alice.hp} PV sur ${full})`);
    assert.equal(alice.men, Math.ceil(alice.hp / zones.SOLDIER_HP), 'les soldats tombent un par un');
    run(40);
    assert.ok(!game.armies.includes(alice), 'l\'armée d\'Alice a disparu');
    assert.ok(bob.men < 10 && bob.hp < 10 * zones.SOLDIER_HP, `Bob a perdu des soldats (riposte) : ${bob.men} (${bob.hp} PV)`);
    assert.equal(game.armies.filter((x) => x.owner === pa.id).length, before - 1, 'place libérée');
    assert.equal(bob.target, null);
  });

  await step('poursuite : une armée ciblée qui s\'éloigne est suivie', () => {
    const { bob } = room.test;
    const q = near(bob.x, bob.z, 20);
    const cleo = army(pc, q[0], q[1], 2);
    const r = near(cleo.x, cleo.z, 25);
    { const mv = manager.moveArmy(room, pc, { id: cleo.id, x: r[0], z: r[1] }, t); assert.ok(mv.ok, JSON.stringify({ mv, from: [cleo.x, cleo.z], r })); } // Cleo s'en va
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'army', id: cleo.id } }, t).ok);
    run(150);
    assert.ok(!game.armies.includes(cleo), 'rattrapée et détruite');
  });

  await step('centre détruit : le joueur est éliminé (exploitations neutres, armées détruites, plus d\'actions)', () => {
    const { bob } = room.test;
    const f2 = game.resources.findIndex((r, i) => r[0] === 'forest' && i !== forest && game.exploited[i] === undefined);
    assert.ok(manager.exploit(room, pc, { index: f2 }, t).ok);
    const cz = game.zones[pc.id];
    const p = near(cz[0], cz[1], 5);
    const cleoArmy = army(pc, ...near(cz[0], cz[1], 30), 1);
    Object.assign(bob, { x: p[0], z: p[1], path: null, at: t, men: 600, hp: 600 * zones.SOLDIER_HP });
    const ec = game.economy[pc.id], eb = game.economy[pb.id];
    ec.stock.wood = 77; ec.at = t; ec.rates.wood = 0;
    const ea = game.economy[pa.id];
    const w0 = eb.stock.wood;
    void ea;
    game.damageLog[pc.id][pa.id] = 125; // Alice a aussi frappé ce centre plus tôt (enregistré pendant toute la partie)
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'center', id: pc.id } }, t).ok);
    run(1.2);
    // Étape 383 : son centre tombé, Cléo reste en jeu tant qu'elle a un bâtiment — Bob abat ensuite sa scierie
    if (!game.eliminated.includes(pc.id)) {
      assert.ok(game.fallen?.[pc.id], 'centre tombé, encore en jeu');
      assert.ok(Object.values(game.exploited).includes(pc.id) || game.towers.some((q) => q.owner === pc.id), 'il lui reste un bâtiment');
      game.towers = game.towers.filter((q) => q.owner !== pc.id);
      const [, fx, fz] = game.resources[f2];
      game.hp.exploits[f2] = 1;
      const fp = near(fx, fz, 6);
      Object.assign(bob, { x: fp[0], z: fp[1], path: null, at: t });
      assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'exploit', index: f2 } }, t).ok);
      run(2);
    }
    assert.ok(game.eliminated.includes(pc.id));
    const logged = game.damageLog[pc.id];
    const shareB = logged[pb.id] / (logged[pb.id] + logged[pa.id]);
    assert.ok(Math.abs(eb.stock.wood - w0 - 77 * shareB) < 0.01 + eb.rates.wood * 2, `ses stocks, au prorata des dégâts : Bob ${(shareB * 100).toFixed(1)} %`);
    assert.ok(b.sent.some((m) => m.type === 'destroyed' && m.events.some((e) => e.kind === 'center' && e.loot?.length === 2)), 'parts annoncées');
    assert.equal(ec.stock.wood, 0);
    assert.equal(game.exploited[f2], undefined);
    assert.ok(!game.armies.includes(cleoArmy));
    assert.equal(manager.buildArmy(room, pc, t).code, 'bad_phase', 'un joueur éliminé ne joue plus');
    assert.equal(room.phase, 'playing', 'il reste deux joueurs : la partie continue');
  });

  await step('dernier survivant : victoire', async () => {
    const { bob } = room.test;
    const az = game.zones[pa.id];
    const p = near(az[0], az[1], 5);
    Object.assign(bob, { x: p[0], z: p[1], path: null, at: t, men: 600, hp: 600 * zones.SOLDIER_HP });
    // (étape 383 : Alice n'est éliminée qu'avec son dernier bâtiment — on ne lui laisse que son centre)
    game.towers = game.towers.filter((q) => q.owner !== pa.id);
    for (const [i, o] of Object.entries(game.exploited)) if (o === pa.id) { delete game.exploited[i]; delete game.hp.exploits[i]; }
    assert.ok(manager.attack(room, pb, { id: bob.id, target: { kind: 'center', id: pa.id } }, t).ok);
    run(10); // 2500 PV (centre niveau 5)
    const over = last(c, 'game_over');
    assert.equal(over?.winnerId, pb.id, 'fin de partie annoncée à tous (encadré final)');
    assert.equal(room.phase, 'playing', 'la scène reste visible');
    assert.equal(manager.buildArmy(room, pb, t).code, 'bad_phase', 'plus aucune action, même pour le gagnant');
    assert.equal(manager.closeGame(room, pc).ok, true, 'un clic sur « Terminer » ramène tout le monde au salon');
    const end = last(a, 'game_end');
    assert.equal(end?.reason, 'victory');
    assert.equal(end.winnerId, pb.id);
    assert.equal(room.phase, 'lobby');
  });

  await step('sans clic sur « Terminer », le salon se ferme tout seul après le délai', async () => {
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(150);
    const g = room.game;
    giveBarracks(g, pb.id);
    for (const id of Object.keys(g.zones)) if (id !== pa.id) g.eliminated.push(id);
    const az = g.zones[pa.id];
    g.eliminated = g.eliminated.filter((id) => id !== pb.id);
    let t2 = g.startAt + 1000;
    const e = g.economy[pb.id]; e.stock.wood = 1e6;
    manager.combat(room, t2);
    assert.ok(manager.buildArmy(room, pb, t2).ok);
    const q = g.armies.at(-1);
    Object.assign(q, { ...Object.fromEntries([['x', near(az[0], az[1], 5)[0]], ['z', near(az[0], az[1], 5)[1]]]), path: null, at: t2, men: 600, hp: 600 * zones.SOLDIER_HP });
    assert.ok(manager.attack(room, pb, { id: q.id, target: { kind: 'center', id: pa.id } }, t2).ok);
    for (let k = 0; k < 6; k++) { t2 += 200; manager.combat(room, t2); }
    assert.ok(g.over, 'partie gagnée');
    await sleep(250);
    assert.equal(room.phase, 'lobby', 'fermé automatiquement');
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
})().catch((e) => { console.error(e); process.exit(1); });
