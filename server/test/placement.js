'use strict';

// Placement des joueurs sur la carte (jeu "abondance") : test sans réseau, avec de faux joueurs.
// Usage :  node test/placement.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const { MANUAL_FROM } = require('../src/abondance/map-layout.js');
const pathfind = require('../src/abondance/pathfind.js');
const { isLand, landmasses, landmassIndex, ROCKS } = require('../src/abondance/terrain.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const zero = () => ({ wood: 0, coal: 0, oil: 0, uranium: 0, crystal: 0 });
const eco0 = (at) => ({ workers: 5, gold: zones.START_GOLD, ccLevel: 1, upgrades: [], hpMult: 1, stock: zero(), rates: zero(), at, zone: { radius: zones.ZONE_BASE_RADIUS, at, from: zones.ZONE_BASE_RADIUS, target: null, index: null } });
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);

let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  await step('les copies navigateur et serveur de la carte et des zones sont identiques', () => {
    const www = path.join(__dirname, '..', '..', 'www', 'assets', 'js', 'games', 'abondance');
    if (!fs.existsSync(www)) return; // arborescence de déploiement sans www à côté : rien à comparer
    for (const f of ['map-data.js', 'map-layout.js', 'terrain.js', 'zones.js', 'reglages.js', 'pathfind.js']) {
      assert.equal(fs.readFileSync(path.join(__dirname, '..', 'src', 'abondance', f), 'utf8'), fs.readFileSync(path.join(www, f), 'utf8'), f);
    }
  });

  await step('une zone voulue en mer ou au bord est ramenée entièrement sur la terre', () => {
    for (const [x, z] of [[-200, 100], [0, 0], [-228, 72], [250, -130], [-250, 140], [-215, 108]]) {
      const f = zones.fitZone(x, z);
      assert.ok(f && zones.zoneFits(f[0], f[1]), `${x},${z}`);
      assert.ok(isLand(f[0], f[1]));
    }
  });

  await step('carte : une île à symétrie centrale (contour, lacs, mares, rochers) ; 126 forêts, 60 charbon, 36 pétrole, 10 uranium, toutes fixes, sur la terre, sans se toucher', () => {
    // (étape 413 : le milieu est du vide — 6 territoires et l'îlot central de Guerrion)
    assert.equal(landmasses.length, 7, '6 territoires et l\'îlot central');
    assert.equal(landmasses.flatMap((m) => m.holes).length, 16, 'étape 168 : les lacs et les mares sont remis');
    // Étape 168 : les lacs passent avant les décors : aucun rocher, ruine, statue ni fleur dans l'eau d'un lac ; aucun lac sur une rivière
    {
      const T = require('../src/abondance/terrain.js');
      for (const s of T.SOLIDS.filter((q) => !T.bridgeAt(q.x, q.z))) for /* (étape 340 : sauf les rochers des ponts) */ (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        assert.ok(isLand(s.x + Math.cos(a) * s.r, s.z + Math.sin(a) * s.r), `décor hors des lacs (${s.x}, ${s.z})`);
      }
      for (const [x, z] of T.FLOWERS) assert.ok(isLand(x, z), `fleurs hors des lacs (${x}, ${z})`);
      for (const h of landmasses.flatMap((m) => m.holes)) for (const [x, z] of h) assert.ok(T.riverDistance(x, z) > T.RIVER_HALF + 2, `lac hors des rivières (${x}, ${z})`);
    }
    // Étape 167 : 6 rivières (infranchissables, sauf par leurs 18 ponts) ; aucune ressource dans l'eau ; rien ne se pose dans une rivière ni sur un pont
    const T = require('../src/abondance/terrain.js');
    assert.equal(T.RIVERS.length, 12); assert.equal(T.BRIDGES.length, 18); // (étape 413 : chaque rivière coupée en deux — vers le vide et vers le bord ; 6 ponts près de la statue remplacés par 6 ponts au-dessus du vide)
    for (const [, x, z] of zones.mapResources()) assert.ok(T.riverDistance(x, z) > T.RIVER_HALF + 4, `ressource hors de l'eau (${x}, ${z})`);
    const line = T.RIVERS[0], mid = line[Math.floor(line.length / 2)];
    assert.ok(!zones.zoneFits(mid[0], mid[1]), 'pas dans une rivière');
    assert.ok(!zones.zoneFits(T.BRIDGES[0][0], T.BRIDGES[0][1]), 'pas sur un pont');
    assert.ok(T.SOLIDS.length === T.ROCKS.length + 1 + 6 + 2 + 10, 'rochers + statue + 6 ruines + 2 arcs + 10 temples (étape 316) : infranchissables');
    // Étape 169 : tout le décor est un obstacle (on ne marche ni ne construit dessus), sauf les fleurs ; les rivières sont de l'eau (creusées dans l'île)
    // (étape 201 : les rochers se détruisent : ce sont des obstacles de la partie, plus de la grille fixe — voir boulders.js)
    // (étape 281 : la statue et les ruines se détruisent aussi : obstacles de la partie — voir decor.js)
    assert.equal(T.DECOR.length, 19); assert.equal(T.DECOR[0].kind, 'statue'); assert.ok(T.DECOR.slice(1, 7).every((d) => d.kind === 'ruin')); assert.ok(T.DECOR.slice(7, 9).every((d) => d.kind === 'arch')); assert.ok(T.DECOR.slice(9).every((d) => d.kind === 'temple')); // (étape 316 : 1 + 6 + 2 + 10)
    for (const s of T.SOLIDS) assert.ok(!zones.zoneFits(s.x, s.z), 'rien ne se pose sur le décor');
    for (const k of T.ROCKS) assert.ok(!pathfind.findPath(k.x - k.r - 6, k.z, k.x, k.z, k && T.ROCKS.map((q) => [q.x, q.z, q.r + pathfind.PATH_CLEAR])).some(([x, z]) => Math.hypot(x - k.x, z - k.z) < k.r), 'un rocher debout se contourne');
    assert.ok(T.FLOWERS.filter(([x, z]) => pathfind.isWalkable(x, z)).length > T.FLOWERS.length * 0.6, 'les fleurs se traversent');
    assert.ok(!isLand(mid[0], mid[1]), 'la rivière est de l\'eau');
    for (const [bx, bz] of T.BRIDGES) assert.ok(pathfind.isWalkable(bx, bz), `pont praticable (${bx}, ${bz})`);
    // Étape 172 : des plateaux surélevés, inaccessibles (ni marche ni construction), symétriques, hors des zones des joueurs
    assert.ok(T.PLATEAUS.length >= 6 && T.PLATEAUS.length % 2 === 0, 'des plateaux, par paires symétriques');
    for (const poly of T.PLATEAUS) {
      const c = poly.reduce((s, q) => [s[0] + q[0] / poly.length, s[1] + q[1] / poly.length], [0, 0]);
      const inside = T.plateauDistance(c[0], c[1]) < 0 ? c : poly.map((q) => [q[0] * 0.98 + c[0] * 0.02, q[1] * 0.98 + c[1] * 0.02]).find((q) => T.plateauDistance(q[0], q[1]) < -0.5);
      if (inside) { assert.ok(!pathfind.isWalkable(inside[0], inside[1]), 'plateau inaccessible'); assert.ok(!zones.zoneFits(inside[0], inside[1]), 'rien ne se pose sur un plateau'); }
      for (const [x, z] of poly) for (const a of zones.START_ANCHORS) assert.ok(Math.hypot(a[0] - x, a[1] - z) > zones.centerZoneRadius(5), 'hors des zones des joueurs');
    }
    for (const [, x, z] of zones.mapResources()) assert.ok(T.plateauDistance(x, z) > 6, `ressource hors des plateaux (${x}, ${z})`);
    for (const [x, z] of [[100, 40], [-30, 120], [250, -10], [84, -56], [88, 48], [52, -34], [64, 66], [0, 0], [180, 280]]) assert.equal(isLand(x, z), isLand(-x, -z), `symétrie en (${x}, ${z})`);
    const res = zones.mapResources();
    assert.deepEqual(zones.mapResources(), res, 'toujours les mêmes');
    const count = (t) => res.filter((r) => r[0] === t).length;
    assert.deepEqual(['forest', 'coal', 'oil', 'uranium', 'crystal'].map(count), [126, 60, 36, 12, 0]); // (étape 318 : 6 uraniums libres, un par territoire)
    const anchors = zones.START_ANCHORS;
    for (let i = 0; i < res.length; i++) for (let j = i + 1; j < res.length; j++) {
      assert.ok(Math.hypot(res[i][1] - res[j][1], res[i][2] - res[j][2]) >= 2 * zones.ZONE_RADIUS, 'aucune ressource ne touche une autre');
    }
    for (const [, x, z] of res) {
      assert.ok(zones.zoneFits(x, z), 'sur la terre, hors des rochers');
      for (const a of anchors) assert.ok(Math.hypot(a[0] - x, a[1] - z) >= 2 * zones.ZONE_RADIUS, 'ni sur un point de départ');
      for (const a of anchors) assert.ok(!zones.behindCenter(x, z, a), 'jamais juste derrière un centre de commandement (caché à la caméra)');
    }
    // Rochers : symétriques, hors des zones des joueurs (niveau 5) et du centre, infranchissables
    assert.ok(ROCKS.length >= 20, 'des rochers');
    for (const k of ROCKS) {
      assert.ok(ROCKS.some((q) => Math.abs(q.x + k.x) < 0.02 && Math.abs(q.z + k.z) < 0.02 && q.r === k.r), `symétrique : (${k.x}, ${k.z})`);
      for (const a of anchors) assert.ok(Math.hypot(a[0] - k.x, a[1] - k.z) - k.r >= zones.centerZoneRadius(5), 'hors des zones des joueurs');
      assert.ok(!zones.zoneFits(k.x, k.z, 0.5), 'rien ne se construit sur un rocher');
      // (étape 201 : infranchissable tant qu'il est debout : un obstacle de la partie, voir plus haut et boulders.js)
    }
  });

  await step('6 départs en hexagone (2 voisins à 200 m chacun) ; par niveau, chacun a exactement les mêmes ressources aux mêmes distances', () => {
    const anchors = zones.START_ANCHORS;
    assert.equal(anchors.length, 6);
    for (let i = 0; i < 6; i++) {
      assert.ok(zones.zoneFits(anchors[i][0], anchors[i][1], zones.centerZoneRadius(1)), 'terre dégagée autour (zone de niveau 1 : pas de mare)');
      const d = anchors.map((b) => Math.hypot(anchors[i][0] - b[0], anchors[i][1] - b[1])).sort((p, q) => p - q);
      assert.ok(Math.abs(d[1] - 200) < 0.2 && Math.abs(d[2] - 200) < 0.2 && d[3] > 340, '2 voisins à 200 m, les autres bien plus loin');
    }
    for (const r of [zones.mapResources()]) {
      const near = (a) => r.map(([t, x, z]) => [t, Math.hypot(x - a[0], z - a[1])]).filter(([, d]) => d <= 140).sort((p, q) => p[1] - q[1]);
      const ref = near(anchors[0]);
      for (const a of anchors.slice(1)) { // mêmes types aux mêmes distances (à l'arrondi des coordonnées près)
        const l = near(a);
        assert.equal(l.length, ref.length, `équitable pour ${a}`);
        const key = (list) => list.map(([t, d]) => `${t}`).join();
        assert.ok(l.every(([t, d], k) => Math.abs(d - ref[k][1]) < 0.15) && [...l].sort().map((q) => q[0]).join() === [...ref].sort().map((q) => q[0]).join(), `équitable pour ${a}`);
        void key;
      }
      // Par niveau : 4 forêts ; + 3 charbons et 2 forêts ; + 2 pétroles, 3 forêts, 2 charbons ; + 3 de chaque ; + 1 uranium et 5 forêts
      const a = anchors[0];
      const byLevel = [1, 2, 3, 4, 5].map((lv) => {
        const { from, to } = zones.startRing(lv);
        const list = r.filter(([, x, z]) => { const d = Math.hypot(x - a[0], z - a[1]); return d >= from - 1e-6 && d <= to + 1e-6; });
        return Object.fromEntries(['forest', 'coal', 'oil', 'uranium'].map((t) => [t, list.filter((q) => q[0] === t).length]).filter(([, n]) => n));
      });
      assert.deepEqual(byLevel, [{ forest: 4 }, { forest: 2, coal: 3 }, { forest: 3, coal: 2, oil: 2 }, { forest: 3, coal: 3, oil: 3 }, { forest: 5, uranium: 1 }]);
      // chaque ressource d'un niveau est exploitable à ce niveau, et pas avant
      for (let lv = 1; lv <= 5; lv++) {
        const { from, to } = zones.startRing(lv);
        assert.ok(zones.inZone(to, zones.centerZoneRadius(lv)), `niveau ${lv} : exploitable`);
        if (lv > 1) assert.ok(!zones.inZone(from, zones.centerZoneRadius(lv - 1)), `niveau ${lv} : pas avant`);
      }
    }
    // À 2 joueurs : face à face (400 m) ; à 3 : un emplacement sur deux (346 m) ; qui va où : au hasard
    for (let k = 0; k < 20; k++) {
      const two = zones.startSpots(2, Math.random);
      assert.ok(Math.abs(Math.hypot(two[0][0] - two[1][0], two[0][1] - two[1][1]) - 400) < 0.5, '2 joueurs : face à face');
      const three = zones.startSpots(3, Math.random);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(Math.hypot(three[i][0] - three[(i + 1) % 3][0], three[i][1] - three[(i + 1) % 3][1]) - 346.4) < 0.5, '3 joueurs : à égale distance');
    }
    // Tirage des points : distincts
    const spots = zones.startSpots(4, Math.random);
    assert.equal(new Set(spots.map((p) => p.join())).size, 4);
    for (const p of spots) assert.ok(anchors.some((a) => a[0] === p[0] && a[1] === p[1]));
  });

  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true,  placeMs: 3000, fog: false });
  const a = fakeWs(), b = fakeWs(), c = fakeWs(), d = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  const pa = room.sortedPlayers()[0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  manager.joinRoom(d, room.code, 'Dan', undefined, 'abondance');
  const [, pb, pc, pd] = room.sortedPlayers();
  const place = (p, x, z) => manager.placeZone(room, p, { x, z });

  await step('seul l\'hôte lance ; chaque joueur reçoit au lancement un point de départ (au hasard parmi les 8)', () => {
    assert.equal(manager.startGame(room, pb).code, 'not_host');
    assert.ok(manager.startGame(room, pa).ok);
    const m = last(b, 'game_start');
    assert.equal(m.radius, 4);
    assert.ok(m.startAt - m.placeFrom === 3000);
    assert.equal(Object.keys(m.zones).length, 4);
    for (const z of Object.values(m.zones)) assert.ok(zones.START_ANCHORS.some((a) => a[0] === z[0] && a[1] === z[1]));
    assert.equal(new Set(Object.values(m.zones).map((z) => z.join())).size, 4, 'tous différents');
  });

  await step('ressources : toutes fixes, annoncées au lancement ; plus de choix de zone', () => {
    const res = room.game.resources;
    assert.deepEqual(last(b, 'game_start').resources, res);
    assert.deepEqual(res, zones.mapResources(), 'toujours les mêmes');
    const before = JSON.stringify(room.game.zones);
    assert.equal(place(pd, 0, 0).code, 'not_available');
    assert.equal(JSON.stringify(room.game.zones), before);
  });

  await step('exploiter pendant le placement : refusé ; départ avec 5 ouvriers par joueur', () => {
    const forest = room.game.resources.findIndex((r) => r[0] === 'forest');
    assert.equal(manager.exploit(room, pa, { index: forest }).code, 'bad_phase');
    for (const p of [pa, pb, pc, pd]) assert.deepEqual(room.game.economy[p.id], eco0(room.game.startAt));
    assert.deepEqual(last(b, 'game_start').economy, room.game.economy);
  });

  await step('à la fin du délai : les centres apparaissent sur les points de départ, sans changement', async () => {
    const before = JSON.stringify(room.game.zones);
    await sleep(3100);
    const m = last(a, 'zones_final');
    assert.deepEqual(m.random, []);
    assert.equal(JSON.stringify(m.zones), before);
    assert.deepEqual(m.resources, room.game.resources);
    assert.equal(Object.keys(m.zones).length, 4);
    for (const id of Object.keys(m.zones)) assert.equal(m.hp.centers[id], zones.centerMaxHp(1));
  });

  await step('exploiter une forêt : 5 ouvriers décomptés, le bois produit 1 par seconde, annoncé à tous', () => {
    const resources = room.game.resources;
    const forests = resources.map((r, i) => (r[0] === 'forest' ? i : -1)).filter((i) => i >= 0);
    const t0 = room.game.startAt + 100;

    assert.equal(manager.exploit(room, pa, { index: 'x' }, t0).code, 'bad_message');
    assert.equal(manager.exploit(room, pa, { index: 999 }, t0).code, 'bad_message');

    // Ces tests ne portent pas sur la zone : on la rend immense (la zone est testée plus bas)
    for (const p of [pa, pb]) room.game.economy[p.id].zone = { radius: 1000, at: room.game.startAt, from: 1000, target: null, index: null };
    const zoneA = { ...room.game.economy[pa.id].zone };
    assert.ok(manager.exploit(room, pa, { index: forests[0] }, t0).ok);
    const m = last(b, 'economy');
    assert.equal(m.exploited[forests[0]], pa.id);
    assert.deepEqual(m.economy[pa.id], { ...eco0(t0), workers: 0, rates: { ...zero(), wood: 1 }, zone: { ...zoneA, at: t0 } });

    assert.equal(manager.exploit(room, pa, { index: forests[1] }, t0).code, 'not_enough_workers'); // plus d'ouvriers
    assert.equal(manager.exploit(room, pb, { index: forests[0] }, t0).code, 'already_exploited');

    // Une 2e forêt (on donne 5 ouvriers de plus à Alice) : 3 s plus tard, 3 de bois sont encaissés et la production double
    room.game.economy[pa.id].workers = 5;
    assert.ok(manager.exploit(room, pa, { index: forests[1] }, t0 + 3000).ok);
    assert.deepEqual(room.game.economy[pa.id], { ...eco0(t0 + 3000), workers: 0, stock: { ...zero(), wood: 3 }, rates: { ...zero(), wood: 2 }, zone: { ...zoneA, at: t0 + 3000 } });
    assert.deepEqual(room.game.economy[pb.id], { ...eco0(room.game.startAt), zone: { ...zoneA } }, 'Bob ne produit rien');
    assert.deepEqual(manager.welcome(room, pc).game.exploited, room.game.exploited, 'reconnexion : état complet');
    room.test = { forests, t0 };
  });

  await step('arrêter une exploitation : impossible (les ouvriers restent engagés)', () => {
    const { forests, t0 } = room.test;
    assert.equal(manager.stopExploit(room, pa, { index: forests[0] }, t0 + 5000).code, 'not_available');
    assert.equal(room.game.exploited[forests[0]], pa.id, 'toujours exploitée');
    // Pour la suite des tests : on remet l'état d'avant (une seule forêt exploitée par Alice), comme si elle n'avait pas été prise
    const eco = room.game.economy[pa.id];
    eco.stock.wood = 7; eco.at = t0 + 5000; eco.rates.wood = 1; eco.workers = 5;
    delete room.game.exploited[forests[0]];
    delete room.game.hp.exploits[forests[0]];
  });

  await step('vendre : la quantité choisie (1 bois = 1 or), refus si le stock est insuffisant', () => {
    const { t0 } = room.test;
    const eco = room.game.economy[pa.id];
    assert.equal(manager.sell(room, pa, { resource: 'wood', qty: 8 }, t0 + 5000).code, 'not_enough_resources'); // 7 bois seulement
    assert.equal(manager.sell(room, pa, { resource: 'coal', qty: 1 }, t0 + 5000).code, 'not_enough_resources'); // 0 charbon
    assert.equal(manager.sell(room, pa, { resource: 'or', qty: 1 }, t0 + 5000).code, 'bad_message');
    for (const qty of [undefined, 0, -3, 1.5, '2']) assert.equal(manager.sell(room, pa, { resource: 'wood', qty }, t0 + 5000).code, 'bad_message');
    const g0 = eco.gold;
    assert.ok(manager.sell(room, pa, { resource: 'wood', qty: 3 }, t0 + 5000).ok);
    assert.equal(eco.gold, g0 + 3);
    assert.equal(eco.stock.wood, 4);
    // 4 + 1/s : à t0 + 5000 + 46 s on a 50 bois
    assert.ok(manager.sell(room, pa, { resource: 'wood', qty: 50 }, t0 + 5000 + 46000).ok);
    assert.equal(eco.gold, g0 + 53);
    assert.equal(eco.stock.wood, 0);
    for (const k of ['coal', 'oil', 'uranium', 'crystal']) {
      eco.stock[k] = 2;
      assert.equal(manager.sell(room, pa, { resource: k, qty: 3 }, t0 + 51000).code, 'not_enough_resources');
      const before = eco.gold;
      assert.ok(manager.sell(room, pa, { resource: k, qty: 2 }, t0 + 51000).ok);
      assert.equal(eco.gold, before + 2 * zones.SELL[k], k);
      assert.equal(eco.stock[k], 0);
    }
  });

  await step('acheter un ouvrier : 10 or', () => {
    const { t0 } = room.test;
    const eco = room.game.economy[pa.id];
    const workers = eco.workers;
    eco.gold = 9;
    assert.equal(manager.buyWorker(room, pa, {}, t0 + 50000).code, 'not_enough_gold');
    eco.gold = 25;
    assert.ok(manager.buyWorker(room, pa, {}, t0 + 50000).ok);
    assert.equal(eco.gold, 15);
    assert.equal(eco.workers, workers + 1);
    // plusieurs d'un coup
    assert.equal(manager.buyWorker(room, pa, { qty: 2 }, t0 + 50000).code, 'not_enough_gold');
    eco.gold = 30;
    assert.ok(manager.buyWorker(room, pa, { qty: 3 }, t0 + 50000).ok);
    assert.equal(eco.gold, 0);
    assert.equal(eco.workers, workers + 4);
    for (const qty of [0, -1, 1.5, 'x']) assert.equal(manager.buyWorker(room, pa, { qty }, t0 + 50000).code, 'bad_message');
  });

  await step('casernes (étape 133) : 100 or, 5 au plus, posées dans sa zone ; armées : 3 au plus de chaque type (étape 132), prix progressifs, construites dans une caserne et placées autour d\'elle', () => {
    const t = room.game.startAt + 60000;
    const eco = room.game.economy[pb.id];
    eco.zone = { radius: zones.ZONE_BASE_RADIUS, at: t, from: zones.ZONE_BASE_RADIUS, target: null, index: null };
    const saved = Object.fromEntries(Object.entries(room.game.economy).map(([k, e]) => [k, e.zone])); // (une étape plus haut agrandit des zones)
    for (const e of Object.values(room.game.economy)) e.zone = { radius: zones.ZONE_BASE_RADIUS, at: t, from: zones.ZONE_BASE_RADIUS, target: null, index: null };
    assert.equal(room.game.armies.filter((x) => x.owner === pb.id).length, 0, 'aucune armée au départ (étape 139 : il faut d\'abord une caserne)');
    room.game.armies = room.game.armies.filter((x) => x.owner !== pb.id); // (sans elle : on vérifie l'échelle des prix depuis la 1re)
    eco.gold = 1000;
    assert.equal(manager.buildArmy(room, pb, t).code, 'no_barracks', 'sans caserne : pas d\'armée');
    eco.workers = 1000; // (étape 146 : une caserne demande 10 ouvriers)
    // Une caserne : dans sa zone, 100 or
    const centre = room.game.zones[pb.id];
    const spots = [];
    for (let d = 10; d <= zones.ZONE_BASE_RADIUS; d += 2) for (let k = 0; k < 24; k++) spots.push([centre[0] + Math.cos(k / 24 * Math.PI * 2) * d, centre[1] + Math.sin(k / 24 * Math.PI * 2) * d]);
    assert.ok(['bad_spot', 'enemy_zone'].includes(manager.buildBarracks(room, pb, { x: centre[0] + 500, z: centre[1] }, t).code), 'hors de sa zone : refusée');
    let res = null;
    const codes = {};
    for (const [x, z] of spots) { res = manager.buildBarracks(room, pb, { x, z }, t); if (res.ok) break; codes[res.code] = (codes[res.code] ?? 0) + 1; }
    assert.ok(res?.ok, `posée ${JSON.stringify(codes)} R=${zones.ZONE_BASE_RADIUS}`);
    assert.equal(1000 - eco.gold, zones.BARRACKS_COSTS[0], 'la première : 80 or (étape 213)');
    const bk = room.game.towers.find((x) => x.id === res.id);
    assert.ok(zones.isBarracks(bk));
    assert.equal(eco.ccLevel ?? 1, 1);
    assert.equal(room.game.hp.towers[bk.id], 750, 'niveau 0 : 750 PV (étape 135)');
    assert.equal(zones.towerRangeAt(bk, eco, t), zones.barracksFootprint(0) + 5, 'niveau 0 : 5 m autour de ses murs (étape 213)');
    // Elle évolue avec le centre : niveau 1 ⭐ -> 1000 PV, 20 m ; les dégâts subis restent
    room.game.hp.towers[bk.id] -= 50;
    const keep = { gold: eco.gold, stock: { ...eco.stock } };
    Object.assign(eco, { stock: { ...eco.stock, wood: 1e4 } });
    assert.ok(manager.upgrade(room, pb, { id: 'cc2' }, t).ok);
    assert.equal(eco.ccLevel, 2);
    assert.equal(room.game.hp.towers[bk.id], 1000 - 50, 'niveau 1 : 1000 PV (moins les 50 perdus)');
    assert.equal(zones.towerRangeAt(bk, eco, t), zones.barracksRange(eco), `niveau 1 : 5 m autour de ses murs`);
    Object.assign(eco, keep, { ccLevel: 1, upgrades: [] });
    room.game.hp.towers[bk.id] = 750;
    eco.gold = 49;
    assert.equal(manager.buildArmy(room, pb, t).code, 'not_enough_gold', 'la première armée coûte 50 or');
    eco.gold = 50 + 500 + 1500 + 5000 + 50000;
    for (let k = 0; k < zones.ARMY_MAX; k++) {
      const before = eco.gold;
      const r = manager.buildArmy(room, pb, t, { barracks: bk.id });
      if (!r.ok) { assert.equal(r.code, 'no_room'); break; } // pas de place : refusé proprement
      assert.equal(before - eco.gold, zones.ARMY_COSTS[k]);
    }
    const mine = room.game.armies.filter((x) => x.owner === pb.id);
    assert.ok(mine.length >= 1);
    assert.deepEqual(last(a, 'economy').armies, room.game.armies, 'les armées sont annoncées à tous');
    for (const army of mine) {
      assert.ok(Math.hypot(army.x - bk.x, army.z - bk.z) <= zones.BARRACKS_SPAWN + 1e-6, 'autour de la caserne');
      assert.ok(zones.zoneFits(army.x, army.z), 'sur la terre');
      for (const c of Object.values(room.game.zones)) assert.ok(Math.hypot(army.x - c[0], army.z - c[1]) >= 2 * zones.ZONE_RADIUS - 1e-6, 'pas sur un centre');
      for (const o of mine) if (o !== army) assert.ok(Math.hypot(army.x - o.x, army.z - o.z) >= 2 * zones.ZONE_RADIUS - 1e-6, 'pas sur une autre armée');
    }
    assert.equal(zones.ARMY_MAX, 2); // (étape 277)
    if (mine.length === zones.ARMY_MAX) assert.equal(manager.buildArmy(room, pb, t).code, 'army_limit');
    // 5 casernes au plus, prix progressif : 100, 250, 500, 750, 1000 or
    let n = room.game.towers.filter((x) => x.owner === pb.id && zones.isBarracks(x)).length;
    for (const [x, z] of spots) {
      if (n >= zones.BARRACKS_MAX) break;
      const g0 = eco.gold;
      if (manager.buildBarracks(room, pb, { x, z }, t).ok) { assert.equal(g0 - eco.gold, [100, 250, 500, 750, 1000][n], `la caserne n°${n + 1}`); n++; }
    }
    if (n === zones.BARRACKS_MAX) assert.equal(manager.buildBarracks(room, pb, { x: spots[0][0], z: spots[0][1] }, t).code, 'barracks_limit', 'pas une 6e');
    // (nettoyage pour la suite)
    for (const [k, z] of Object.entries(saved)) room.game.economy[k].zone = z;
    // armySpot : préfère éviter les nodes, mais s'y pose s'il n'y a pas le choix
    const c0 = [0, 0];
    const spot = zones.armySpot(c0, 14, { nodes: [] }, 4);
    if (spot) {
      const blocked = zones.armySpot(c0, 14, { nodes: [spot] }, 4);
      assert.ok(blocked && Math.hypot(blocked[0] - spot[0], blocked[1] - spot[1]) >= 8 - 1e-6, 'évite la node');
    }
  });

  await step('zone d\'influence : exploiter hors zone refusé ; plus de « rejoindre » ; niveau n du centre = n × la zone de départ', () => {
    const t = room.game.startAt + 100000;
    const forests = room.test.forests;
    const eco = room.game.economy[pc.id];
    const f = room.game.resources[forests[2]];
    room.game.zones[pc.id] = [f[1] - 38, f[2]]; // le centre de Cleo est à 38 m de cette forêt
    eco.zone = { radius: zones.ZONE_BASE_RADIUS, at: t, from: zones.ZONE_BASE_RADIUS, target: null, index: null };
    Object.assign(eco, { ccLevel: 1, upgrades: [], workers: 100, at: t, gold: 1000, stock: { wood: 1000, coal: 1000, oil: 1000, uranium: 1000, crystal: 0 } });
    assert.equal(zones.START_GOLD, 50, 'or de départ (étape 121)');
    assert.equal(manager.exploit(room, pc, { index: forests[2] }, t).code, 'out_of_zone');
    assert.equal(manager.joinResource, undefined, 'la jonction payante n\'existe plus');
    assert.deepEqual([1, 2, 3, 4, 5].map(zones.centerZoneRadius), [29, 43, 58, 74, 83]);
    // Coûts des niveaux du centre (équilibrage étape 157)
    assert.deepEqual(['cc2', 'cc3', 'cc4', 'cc5'].map((id) => zones.UPGRADES[id].cost),
      [{ wood: 100 }, { wood: 150, coal: 150 }, { coal: 200, oil: 200 }, { oil: 250, uranium: 250 }]);
    assert.ok(manager.upgrade(room, pc, { id: 'cc2' }, t).ok);
    assert.equal(eco.gold, 1000); assert.equal(eco.workers, 100); assert.equal(eco.stock.wood, 900); // (étape 357 : 100 bois)
    assert.equal(eco.zone.target, 43, 'niveau 2 : 43 m');
    assert.equal(manager.exploit(room, pc, { index: forests[2] }, t + 200).code, 'out_of_zone', 'la zone grandit encore');
    const total = zones.growthSeconds(29, 43);
    assert.ok(total <= 2.01, 'la zone grandit vite (2 s)');
    assert.ok(manager.exploit(room, pc, { index: forests[2] }, t + (total + 0.5) * 1000).ok, 'la zone a atteint la ressource');
    assert.equal(eco.zone.target, null, 'croissance terminée');
    assert.equal(eco.zone.radius, 43);
    eco.ccLevel = 1; eco.upgrades = [];
  });

  await step('déplacer une armée : vitesse constante, seul son propriétaire la commande, 100 hommes à la construction', () => {
    const t = room.game.startAt + 700000;
    const army = room.game.armies.find((x) => x.owner === pb.id);
    assert.equal(army.men, zones.ARMY_MEN);
    assert.equal(manager.moveArmy(room, pa, { id: army.id, x: 0, z: 0 }, t).code, 'not_yours');
    assert.equal(manager.moveArmy(room, pb, { id: 999, x: 0, z: 0 }, t).code, 'bad_message');
    assert.equal(manager.moveArmy(room, pb, { id: army.id, x: 'a', z: 0 }, t).code, 'bad_message');
    const p0 = zones.armyPosAt(army, t);
    const start = [p0.x, p0.z];
    // une destination à 30 m, en ligne droite sur la terre
    let goal = null;
    for (let k = 0; k < 64 && !goal; k++) {
      const g = [start[0] + Math.cos(k * Math.PI / 32) * 30, start[1] + Math.sin(k * Math.PI / 32) * 30];
      const obst = [...room.game.resources.map(([, x, z]) => [x, z, zones.OBSTACLE_RADIUS.node]), ...Object.values(room.game.zones).map((c) => [c[0], c[1], zones.OBSTACLE_RADIUS.center])];
      const p = pathfind.findPath(start[0], start[1], g[0], g[1], obst); // (les ressources et les centres sont contournés)
      const clear = room.game.resources.every(([, x, z]) => Math.hypot(x - g[0], z - g[1]) > 8) && Object.values(room.game.zones).every((c) => Math.hypot(c[0] - g[0], c[1] - g[1]) > 10)
        && room.game.armies.every((o) => o === army || Math.hypot(o.x - g[0], o.z - g[1]) > 8); // (ni sur un obstacle, ni sur une armée : pas de décalage)
      if (clear && p && p.length === 1 && Math.hypot(p[0][0] - g[0], p[0][1] - g[1]) < 0.01) goal = p[0];
    }
    assert.ok(goal, 'une destination dégagée à 30 m');
    assert.ok(manager.moveArmy(room, pb, { id: army.id, x: goal[0], z: goal[1] }, t).ok);
    assert.deepEqual(last(c, 'economy').armies.find((x) => x.id === army.id).path, [goal], 'les autres joueurs voient l\'ordre');
    const mid = zones.armyPosAt(army, t + 5000);
    assert.ok(Math.abs(Math.hypot(mid.x - start[0], mid.z - start[1]) - 5 * zones.ARMY_SPEED) < 1e-6 && !mid.arrived, 'vitesse constante');
    assert.ok(zones.armyPosAt(army, t + 31000 / zones.ARMY_SPEED).arrived, JSON.stringify({ a: army, start, goal }));
    // Recruter des soldats : 50 or chacun, seulement dans ses propres armées
    const eco = room.game.economy[pb.id];
    eco.gold = 120;
    assert.equal(manager.recruit(room, pa, { id: army.id, qty: 1 }, t).code, 'not_yours');
    assert.equal(manager.recruit(room, pb, { id: army.id, qty: 3 }, t).code, 'not_enough_gold');
    for (const qty of [0, -2, 1.5, 'x']) assert.equal(manager.recruit(room, pb, { id: army.id, qty }, t).code, 'bad_message');
    assert.ok(manager.recruit(room, pb, { id: army.id, qty: 2 }, t).ok);
    assert.equal(eco.gold, 20);
    assert.equal(army.men, zones.ARMY_MEN + 2);
    assert.equal(last(c, 'economy').armies.find((x) => x.id === army.id).men, zones.ARMY_MEN + 2, 'visible par tous');
    // Nouvel ordre en route : repart de la position actuelle
    assert.ok(manager.moveArmy(room, pb, { id: army.id, x: start[0], z: start[1] }, t + 5000).ok);
    assert.ok(Math.abs(army.x - mid.x) < 0.01 && Math.abs(army.z - mid.z) < 0.01);
    assert.ok(zones.armyPosAt(army, t + 5000 + 5100).arrived, 'retour en 5 s');
  });

  await step('itinéraire : jamais sur l\'océan (île et lacs) ; une destination en mer est ramenée au rivage', () => {
    const T = require('../src/abondance/terrain.js');
    const onLand = (p, q) => {
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.5);
      for (let k = 0; k <= n; k++) {
        const x = p[0] + (q[0] - p[0]) * k / n, z = p[1] + (q[1] - p[1]) * k / n;
        if (!isLand(x, z) && !T.bridgeAt(x, z, 0.5)) return false; // (étape 169 : les rivières sont de l'eau ; on les passe sur les ponts)
      }
      return true;
    };
    const rng = Math.random;
    let tested = 0, detours = 0;
    for (let k = 0; k < 300 && tested < 40; k++) {
      const a = [(rng() - 0.5) * 480, (rng() - 0.5) * 260], b = [(rng() - 0.5) * 480, (rng() - 0.5) * 260];
      if (!pathfind.isWalkable(a[0], a[1])) continue;
      const path = pathfind.findPath(a[0], a[1], b[0], b[1]);
      assert.ok(path, 'une seule île : tout est accessible');
      let prev = a;
      for (const q of path) { assert.ok(onLand(prev, q), `segment sur la terre ${JSON.stringify(prev)} → ${JSON.stringify(q)}`); prev = q; }
      if (path.length > 1) detours++;
      if (!isLand(b[0], b[1])) assert.ok(pathfind.isWalkable(prev[0], prev[1]), 'arrivée ramenée sur la terre');
      tested++;
    }
    assert.ok(tested >= 20 && detours > 0, `${tested} trajets, ${detours} contournements`);
    // armyPosAt suit bien les points de passage
    const army = { x: 0, z: 0, at: 0, path: [[3, 0], [3, 4]] };
    assert.deepEqual(zones.armyPosAt(army, 3000 / zones.ARMY_SPEED), { x: 3, z: 0, arrived: false, leg: 1 });
    const p = zones.armyPosAt(army, 6000 / zones.ARMY_SPEED);
    assert.ok(Math.abs(p.x - 3) < 1e-9 && Math.abs(p.z - 3) < 1e-9);
    assert.ok(zones.armyPosAt(army, 9000 / zones.ARMY_SPEED).arrived);
  });

  await step('mine de charbon (10 ouvriers + 100 bois) et extracteur de pétrole (50 ouvriers + 300 bois + 100 charbon)', () => {
    const t = room.game.startAt + 900000;
    const eco = room.game.economy[pd.id];
    const coal = room.game.resources.findIndex((r, i) => r[0] === 'coal' && room.game.exploited[i] === undefined);
    eco.zone = { radius: 1000, at: t, from: 1000, target: null, index: null };
    Object.assign(eco, { workers: 9, at: t, rates: zero(), stock: { ...zero(), wood: 500 } });
    assert.equal(manager.exploit(room, pd, { index: coal }, t).code, 'not_enough_workers');
    eco.workers = 10; eco.stock.wood = 99;
    assert.equal(manager.exploit(room, pd, { index: coal }, t).code, 'not_enough_resources');
    eco.stock.wood = 150;
    assert.ok(manager.exploit(room, pd, { index: coal }, t).ok);
    assert.equal(eco.workers, 0);
    assert.equal(eco.stock.wood, 50, '100 bois dépensés');
    assert.equal(eco.rates.coal, 1);
    assert.equal(room.game.hp.exploits[coal], zones.HP.coal);
    assert.ok(manager.sell(room, pd, { resource: 'coal', qty: 10 }, t + 10000).ok);
    assert.equal(eco.stock.coal, 0);
    assert.equal(manager.stopExploit(room, pd, { index: coal }, t + 10000).code, 'not_available');
    // Extracteur de pétrole : 50 ouvriers, 300 bois, 100 charbon ; 1 pétrole / s, vendu 3 or
    const oil = room.game.resources.findIndex((r, i) => r[0] === 'oil' && room.game.exploited[i] === undefined);
    Object.assign(eco, { workers: 50, at: t + 10000, stock: { ...eco.stock, wood: 300, coal: 99 } });
    assert.equal(manager.exploit(room, pd, { index: oil }, t + 10000).code, 'not_enough_resources');
    eco.stock.coal = 100;
    assert.ok(manager.exploit(room, pd, { index: oil }, t + 10000).ok);
    assert.equal(eco.rates.oil, 1);
    assert.equal(room.game.hp.exploits[oil], zones.HP.oil);
    const g0 = eco.gold;
    assert.ok(manager.sell(room, pd, { resource: 'oil', qty: 4 }, t + 14000).ok);
    assert.equal(eco.gold, g0 + 12);
  });

  await step('invariant : aucune zone ne chevauche une autre', () => {
    const list = Object.values(room.game.zones);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(!zones.overlaps(list[i][0], list[i][1], [list[j]]), `${i}/${j}`);
  });

  await step('pendant la partie : plus aucun placement', () => {
    assert.equal(manager.placeZone(room, pa, { x: 0, z: 0 }).code, 'not_available');
  });

  await step('reconnexion pendant la partie : le welcome contient les zones', () => {
    const w = manager.welcome(room, pa);
    assert.equal(Object.keys(w.game.zones).length, 4);
  });

  await step('le labyrinthe n\'est pas concerné (pas de placement)', () => {
    const l = fakeWs();
    manager.createRoom(l, 'Lou', 'labyrinthe');
    const r2 = [...manager.rooms.values()].at(-1);
    assert.ok(manager.startGame(r2, r2.sortedPlayers()[0]).ok);
    assert.equal(last(l, 'game_start').placeFrom, undefined);
    assert.equal(manager.placeZone(r2, r2.sortedPlayers()[0], { x: 0, z: 0 }).code, 'bad_phase');
  });

  await step('fin de partie avant la fin du délai : le minuteur est annulé', async () => {
    const x = fakeWs();
    manager.createRoom(x, 'Xav', 'abondance');
    const r3 = [...manager.rooms.values()].at(-1);
    const h = r3.sortedPlayers()[0];
    manager.startGame(r3, h);
    manager.endGame(r3, h);
    await sleep(1400);
    assert.equal(x.sent.filter((m) => m.type === 'zones_final').length, 0);
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
})().catch((e) => { console.error(e); process.exit(1); });
