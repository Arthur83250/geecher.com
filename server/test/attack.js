'use strict';

// Système d'attaque (étape 119) : poursuite dans le brouillard, riposte, détection par la zone d'influence, laisse, et le
// joueur qui garde toujours la main.
// Usage :  node test/attack.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const pathfind = require('../src/biomes/abondance/pathfind.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(s); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
/** Un point praticable près de (x, z), à la distance d (dans la direction `a` si possible). */
function near(x, z, d, a0 = 0) {
  for (let k = 0; k < 64; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1, p = [x + Math.cos(a) * d, z + Math.sin(a) * d];
    if (pathfind.isWalkable(p[0], p[1])) return p;
  }
  throw new Error('pas de place');
}

(async () => {
  const manager = new RoomManager({ batchEconomy: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: true });
  const wa = fakeWs(), wb = fakeWs();
  manager.createRoom(wa, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(wb, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  const A = game.zones[pa.id];
  // Un endroit au milieu de la carte, loin des deux bases (personne ne le voit sans armée)
  // (étape 413 : le milieu de la carte est du vide — un grand terrain dégagé dans un territoire, loin des centres)
  const T0 = require('../src/biomes/abondance/terrain.js');
  const open = (p) => [...Array(24)].every((_, k) => { for (const d of [10, 20, 30]) { const x = p[0] + Math.cos(k / 24 * 6.283) * d, z = p[1] + Math.sin(k / 24 * 6.283) * d; if (!pathfind.isWalkable(x, z) || T0.rockClearance(x, z) < 1) return false; } return true; });
  const mid = (() => { let best = null; for (let r = 70; r < 260; r += 3) for (let q = 0; q < 72; q++) { const p = [Math.cos(q / 72 * 6.283) * r, Math.sin(q / 72 * 6.283) * r]; const far = Math.min(...Object.values(game.zones).map((c) => Math.hypot(c[0] - p[0], c[1] - p[1]))); if (far > 70 && pathfind.isWalkable(p[0], p[1]) && open(p) && (!best || far > best.far)) best = { p, far }; } if (!best) throw new Error('pas de milieu'); return best.p; })();
  const army = (owner, at, extra = {}) => { const a = { id: game.nextArmyId++, owner, kind: 'infantry', x: at[0], z: at[1], men: 10, hp: 500, maxHp: 500, path: null, at: t, speed: zones.ARMY_SPEED, ...extra }; game.armies.push(a); return a; };

  await step('attaque ordonnée : la cible s\'enfuit dans le brouillard -> on va là où on l\'a vue, puis on abandonne', () => {
    const hunter = army(pa.id, mid);
    const prey = army(pb.id, near(mid[0], mid[1], 20), { speed: zones.ARMY_SPEED * 4 }); // plus rapide
    assert.ok(manager.attack(room, pa, { id: hunter.id, target: { kind: 'army', id: prey.id } }, t).ok);
    run(0.4);
    const far = near(mid[0], mid[1], 110, Math.atan2(prey.z - mid[1], prey.x - mid[0]));
    assert.ok(manager.moveArmy(room, pb, { id: prey.id, x: far[0], z: far[1] }, t).ok); // elle file
    run(30);
    assert.equal(hunter.target, null, 'ordre interrompu');
    const hp = zones.armyPosAt(hunter, t), pp = zones.armyPosAt(prey, t);
    assert.ok(Math.hypot(hp.x - pp.x, hp.z - pp.z) > 45, 'il ne l\'a pas suivie jusqu\'au bout (pas de triche)');
    game.armies = [];
  });

  await step('riposte : touchée de loin par des tireurs, une infanterie sans ordre va les chercher', () => {
    const inf = army(pb.id, mid);
    const arch = army(pa.id, near(mid[0], mid[1], 13), { kind: 'archer', men: 6, hp: 150, maxHp: 150 });
    run(1.4); // (étape 154 : la salve touche 1,1 s après son départ)
    assert.ok(inf.hp < 500, 'touchée');
    assert.deepEqual(inf.target, { kind: 'army', id: arch.id }, 'elle prend les tireurs pour cible');
    run(8);
    const pi = zones.armyPosAt(inf, t), pr = zones.armyPosAt(arch, t);
    assert.ok(Math.hypot(pi.x - pr.x, pi.z - pr.z) < 12, 'elle les a rejoints');
    assert.ok(arch.hp < 150 || !game.armies.includes(arch), 'et les frappe');
    game.armies = [];
  });

  await step('détection : un bâtiment ennemi qui touche sa zone d\'influence -> l\'infanterie s\'en approche et l\'attaque', () => {
    const ri = game.resources.findIndex((r) => r[0] === 'forest' && Math.hypot(r[1] - A[0], r[2] - A[1]) < 25);
    game.exploited[ri] = pa.id; game.hp.exploits[ri] = 100;
    const r = game.resources[ri];
    const inf = army(pb.id, near(r[1], r[2], 9)); // (portée 6 m : la forêt touche sa zone sans être à portée)
    run(6);
    assert.ok(game.hp.exploits[ri] < 100 || game.exploited[ri] === undefined, 'l\'exploitation est attaquée');
    game.armies = [];
  });

  await step('laisse : une cible prise toute seule n\'entraîne pas l\'armée à plus de 45 m', () => {
    const guard = army(pa.id, mid);
    const bait = army(pb.id, near(mid[0], mid[1], 8), { speed: zones.ARMY_SPEED * 0.9 });
    run(0.4);
    assert.ok(guard.target?.kind === 'army' || guard.autoTarget?.kind === 'army', 'elle le prend pour cible');
    const away = near(mid[0], mid[1], 100, Math.atan2(bait.z - mid[1], bait.x - mid[0]));
    manager.moveArmy(room, pb, { id: bait.id, x: away[0], z: away[1] }, t);
    run(60);
    const gp = zones.armyPosAt(guard, t);
    assert.equal(guard.target, null, 'elle a abandonné');
    assert.ok(Math.hypot(gp.x - mid[0], gp.z - mid[1]) < 8, 'et elle est revenue à sa place');
    game.armies = [];
  });

  await step('le joueur a la main : un déplacement ou une nouvelle attaque annule l\'ordre en cours ; la riposte ne remplace pas son ordre', () => {
    const mine = army(pa.id, mid);
    const e1 = army(pb.id, near(mid[0], mid[1], 30));
    const e2 = army(pb.id, near(mid[0], mid[1], 30, Math.PI));
    assert.ok(manager.attack(room, pa, { id: mine.id, target: { kind: 'army', id: e1.id } }, t).ok);
    assert.ok(manager.attack(room, pa, { id: mine.id, target: { kind: 'army', id: e2.id } }, t).ok);
    assert.deepEqual(mine.target, { kind: 'army', id: e2.id }, 'la nouvelle attaque remplace l\'ancienne');
    const spot = near(mid[0], mid[1], 15, Math.PI / 2);
    assert.ok(manager.moveArmy(room, pa, { id: mine.id, x: spot[0], z: spot[1] }, t).ok);
    assert.equal(mine.target, null, 'un déplacement annule l\'attaque');
    // Attaque ordonnée sur e2 ; e1 la frappe en route : elle garde l'ordre du joueur
    assert.ok(manager.attack(room, pa, { id: mine.id, target: { kind: 'army', id: e2.id } }, t).ok);
    Object.assign(e1, { x: mine.x + 3, z: mine.z, path: null, at: t });
    manager.attack(room, pb, { id: e1.id, target: { kind: 'army', id: mine.id } }, t);
    run(1);
    assert.deepEqual(mine.target, { kind: 'army', id: e2.id }, 'l\'ordre du joueur passe avant la riposte');
    game.armies = [];
  });

  await step('alerte d\'attaque (étape 133) : seulement pour le joueur attaqué par un adversaire qui a commencé, pas pour l\'attaquant', () => {
    game.engage = {}; game.threatAt = {};
    const mine = army(pa.id, mid, { men: 40, hp: 2000, maxHp: 2000 });
    const foe = army(pb.id, near(mid[0], mid[1], 6), { men: 40, hp: 2000, maxHp: 2000 });
    assert.ok(manager.attack(room, pa, { id: mine.id, target: { kind: 'army', id: foe.id } }, t).ok); // Alice attaque
    run(2);
    assert.ok(foe.hp < 2000 && mine.hp < 2000, 'ils se battent (Bob riposte)');
    const threat = (ws) => ws.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'economy').at(-1)?.threat === true;
    assert.equal(threat(wb), true, 'Bob est alerté : c\'est Alice qui a commencé');
    assert.equal(threat(wa), false, 'Alice ne l\'est pas : c\'est elle qui attaque');
    game.armies = [];
  });

  await step('soldats perdus (étape 145) : les PV max de l\'armée suivent le nombre de soldats restants', () => {
    const inf = army(pa.id, mid, { men: 10, hp: 500, maxHp: 500 });
    const foe = army(pb.id, near(mid[0], mid[1], 6), { men: 40, hp: 2000, maxHp: 2000 });
    assert.ok(manager.attack(room, pb, { id: foe.id, target: { kind: 'army', id: inf.id } }, t).ok);
    for (let k = 0; k < 60 && inf.men > 6 && game.armies.includes(inf); k++) run(0.2);
    assert.ok(inf.men < 10, `des soldats perdus (${inf.men})`);
    assert.equal(inf.maxHp, inf.men * zones.SOLDIER_HP, 'PV max = soldats restants × 50');
    game.armies = [];
  });

  await step('étape 161 : un groupe envoyé au même point — chemins qui convergent, puis décalés à l\'arrivée (pas de chevauchement)', () => {
    game.armies = [];
    const P = near(mid[0], mid[1], 30);
    const group = [0, 1, 2, 3, 4].map((k) => army(pa.id, near(mid[0], mid[1], 8 + k * 7, k * 1.3)));
    for (const a of group) assert.ok(manager.moveArmy(room, pa, { id: a.id, x: P[0], z: P[1], group: true }, t).ok);
    const ends = group.map((a) => a.path.at(-1));
    for (const e of ends) assert.ok(Math.hypot(e[0] - ends[0][0], e[1] - ends[0][1]) < 0.01, 'même point d\'arrivée pour tout le groupe');
    // Étape 164 : pas de chevauchement non plus PENDANT la marche
    let worst = Infinity;
    for (let k = 0; k < 45 * 5; k++) {
      t += 200; manager.tick(t);
      const q = group.map((a) => zones.armyPosAt(a, t));
      for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) worst = Math.min(worst, Math.hypot(q[i].x - q[j].x, q[i].z - q[j].z));
    }
    assert.ok(worst >= zones.armySpacing(group[0], group[1]) - 1.6, `jamais les unes sur les autres en marche (au plus près : ${worst.toFixed(1)} m)`);
    const ps = group.map((a) => zones.armyPosAt(a, t));
    assert.ok(ps.every((q) => q.arrived), 'toutes arrêtées');
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const d = Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z);
      assert.ok(d >= zones.armySpacing(group[i], group[j]) - 0.6, `pas de chevauchement (${d.toFixed(1)} m)`);
    }
    assert.ok(ps.every((q) => Math.hypot(q.x - P[0], q.z - P[1]) < 22), 'regroupées autour du point');
    game.armies = [];
  });

  await step('étape 499 : deux armées ENNEMIES qui se croisent ne se traversent pas', () => {
    game.armies = [];
    // (en croix : chacune part loin de l'autre, et leurs chemins se coupent au milieu au même moment)
    const L = [mid[0] - 16, mid[1]], R = [mid[0] + 16, mid[1]], U = [mid[0], mid[1] - 16], D = [mid[0], mid[1] + 16];
    const x = army(pa.id, L, { kind: 'messenger', men: 1 }), y = army(pb.id, U, { kind: 'messenger', men: 1 }); // (des messagers : ils n'attaquent pas — rien ne les arrête, sauf la collision)
    x.path = [R]; y.path = [D]; // (des chemins droits, qui se coupent au milieu)
    let worst = Infinity;
    for (let k = 0; k < 30 * 5; k++) {
      t += 200; manager.tick(t);
      if (!game.armies.includes(x) || !game.armies.includes(y)) break;
      const p = zones.armyPosAt(x, t), q = zones.armyPosAt(y, t);
      worst = Math.min(worst, Math.hypot(p.x - q.x, p.z - q.z));
    }
    assert.ok(worst >= zones.armySpacing(x, y) - 1.6, `pas l'une à travers l'autre (au plus près : ${worst.toFixed(1)} m)`);
    game.armies = [];
  });

  await step('étape 161 : un groupe qui attaque la même cible — à portée, sans chevauchement', () => {
    game.armies = [];
    const T = near(mid[0], mid[1], 35, 2);
    const tw = { id: game.nextTowerId++, owner: pb.id, x: T[0], z: T[1] };
    game.towers.push(tw); game.hp.towers[tw.id] = 1e6;
    const group = [0, 1, 2, 3].map((k) => army(pa.id, near(mid[0], mid[1], 6 + k * 7, k * 1.1)));
    for (const a of group) assert.ok(manager.attack(room, pa, { id: a.id, target: { kind: 'tower', id: tw.id } }, t).ok);
    run(50);
    const ps = group.map((a) => zones.armyPosAt(a, t));
    // (étape 355 : au corps à corps, une armée frappe un bâtiment depuis son collider — la même règle que le serveur, #reaches)
    const body = zones.solidObstacle(zones.towerSolid(), T[0], T[1]);
    const inRange = (a, q) => pathfind.obstacleGap(body, q.x, q.z) <= Math.max(zones.armyBodyRadius(a) + zones.MELEE_GAP, zones.OBSTACLE_MARGIN + 2.2) + 0.05;
    // (autour de la tour, la place à portée est limitée : celles qui n'en trouvent pas attendent juste derrière)
    for (const [k, q] of ps.entries()) assert.ok(inRange(group[k], q) || group[k].waitFor === `tower:${tw.id}`, 'à portée, ou en attente juste derrière');
    assert.ok(group.filter((a, k) => inRange(a, ps[k])).length >= 3, 'la plupart au combat');
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const d = Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z);
      assert.ok(d >= zones.armySpacing(group[i], group[j]) - 0.6, `pas de chevauchement au combat (${d.toFixed(1)} m)`);
    }
    assert.ok(game.hp.towers[tw.id] < 1e6, 'et elles la frappent');
    assert.ok(group.every((a) => a.target?.kind === 'tower'), 'toujours sur leur cible');
    const waiting = group.find((a) => a.waitFor);
    if (waiting) { // une place se libère : celle qui attendait la prend
      const gone = group.find((a, k) => !a.waitFor && inRange(a, ps[k]));
      game.armies = game.armies.filter((q) => q !== gone);
      run(15);
      const q = zones.armyPosAt(waiting, t);
      assert.ok(inRange(waiting, q) && !waiting.waitFor, 'l\'armée qui attendait prend la place libérée');
    }
    game.towers = game.towers.filter((q) => q !== tw); delete game.hp.towers[tw.id];
    game.armies = [];
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
