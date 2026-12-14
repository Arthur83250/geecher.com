'use strict';

// Salon à 6 places et joueurs IA (étape 115).
// Usage :  node test/bots.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');

const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ boulders: false, batchEconomy: false, placeMs: 100, closeDelayMs: 150, graceMs: 50 });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  const pa = room.sortedPlayers()[0];

  await step('l\'hôte prend la place 1 ; seul, il ne peut pas lancer la partie', () => {
    assert.equal(pa.slot, 0);
    assert.equal(manager.startGame(room, pa).code, 'not_enough_players');
  });

  await step('l\'hôte met une IA dans une place libre (nom de personnage historique) ; un autre joueur ne peut pas', () => {
    assert.ok(manager.setSlot(room, pa, { slot: 2, value: 'normal' }).ok);
    const bot = [...room.players.values()].find((p) => p.bot);
    assert.equal(bot.slot, 2); assert.equal(bot.bot, 'normal'); assert.equal(bot.name, zones.BOT_NAMES[0]);
    assert.ok(a.sent.some((m) => m.type === 'player_joined' && m.player.bot === 'normal' && m.player.slot === 2), 'annoncée à tous');
    manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
    const pb = room.sortedPlayers().find((p) => p.name === 'Bob');
    assert.equal(pb.slot, 1, 'Bob prend la première place libre');
    assert.equal(manager.setSlot(room, pb, { slot: 3, value: 'easy' }).code, 'not_host');
    assert.equal(manager.setSlot(room, pa, { slot: 1, value: 'easy' }).code, 'slot_taken', 'pas la place d\'un joueur');
    assert.equal(manager.setSlot(room, pa, { slot: 9, value: 'easy' }).code, 'bad_message');
    assert.equal(manager.setSlot(room, pa, { slot: 3, value: 'expert' }).code, 'bad_message');
  });

  await step('changer le niveau d\'une IA, la retirer, en remettre une', () => {
    assert.ok(manager.setSlot(room, pa, { slot: 2, value: 'hard' }).ok);
    assert.equal([...room.players.values()].find((p) => p.slot === 2).bot, 'hard');
    assert.ok(a.sent.some((m) => m.type === 'player_updated' && m.player.bot === 'hard'));
    assert.ok(manager.setSlot(room, pa, { slot: 2, value: 'open' }).ok);
    assert.ok(![...room.players.values()].some((p) => p.bot), 'retirée');
    for (const s of [2, 3, 4, 5]) assert.ok(manager.setSlot(room, pa, { slot: s, value: 'easy' }).ok);
    assert.equal(new Set([...room.players.values()].map((p) => p.name)).size, 6, 'noms tous différents');
    assert.equal(manager.joinRoom(fakeWs(), room.code, 'Carl', undefined, 'abondance').code, 'room_full', '6 places prises');
    assert.equal(manager.stats().players, 2, 'les IA ne comptent pas comme des connectés');
  });

  await step('la partie démarre avec les IA : chacun sa couleur (sa place), son centre, son économie', () => {
    assert.ok(manager.startGame(room, pa).ok);
    const m = a.sent.filter((q) => q.type === 'game_start').at(-1);
    for (const p of room.players.values()) assert.equal(m.spawns[p.id], p.slot + 1);
    for (const p of room.players.values()) assert.ok(room.game.economy[p.id], 'économie de ' + p.name);
  });

  await step('une IA n\'est jamais hôte ; plus aucun humain : les IA partent et le salon se vide', () => {
    manager.leave(room, pa);
    const pb = room.sortedPlayers().find((p) => p.name === 'Bob');
    assert.equal(room.hostId, pb.id, 'Bob devient hôte (pas une IA)');
    manager.leave(room, pb);
    assert.equal(room.players.size, 0);
    assert.equal(room.game, null);
  });

  // ----- IA v1 (étape 116) : une partie à elle seule face à un humain qui ne fait rien -----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pathfind = require('../src/biomes/abondance/pathfind.js');
  const m2 = new RoomManager({ boulders: false, batchEconomy: false, placeMs: 50, closeDelayMs: 100, fog: true });
  m2.createRoom(fakeWs(), 'Humain', 'abondance');
  const r2 = [...m2.rooms.values()][0];
  const h = r2.sortedPlayers()[0];
  assert.ok(m2.setSlot(r2, h, { slot: 1, value: 'normal' }).ok);
  assert.ok(m2.startGame(r2, h).ok);
  await sleep(100);
  const g2 = r2.game;
  const bot = r2.sortedPlayers().find((p) => p.bot);
  let t = g2.startAt + 500;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; m2.tick(t); } };

  await step('IA normale : en 6 min, elle exploite, achète des ouvriers, améliore son centre et lève une armée', () => {
    run(360);
    const e = g2.economy[bot.id];
    const owned = Object.values(g2.exploited).filter((o) => o === bot.id).length;
    assert.ok(owned >= 6, `exploitations : ${owned}`);
    assert.ok(e.ccLevel >= 2, `niveau du centre : ${e.ccLevel}`);
    assert.ok(e.rates.wood >= 4, 'du bois');
    assert.ok(g2.armies.some((a) => a.owner === bot.id), 'une armée');
  });

  await step('IA : une armée ennemie entre dans sa zone, ses armées l\'attaquent', () => {
    const C = g2.zones[bot.id];
    const p = (() => { for (let d = 14; d < 30; d += 2) for (let q = 0; q < 24; q++) { const x = C[0] + Math.cos(q / 3.8) * d, z = C[1] + Math.sin(q / 3.8) * d; if (pathfind.isWalkable(x, z)) return [x, z]; } return null; })();
    const intruder = { id: 99001, owner: h.id, kind: 'infantry', x: p[0], z: p[1], men: 3, hp: 150, maxHp: 150, path: null, at: t, speed: zones.ARMY_SPEED };
    g2.armies.push(intruder);
    run(4);
    const mine = g2.armies.filter((a) => a.owner === bot.id);
    assert.ok(mine.some((a) => a.target?.kind === 'army' && a.target.id === intruder.id), 'au moins une armée de l\'IA vise l\'intrus');
    run(40);
    assert.ok(!g2.armies.includes(intruder) || intruder.hp < 150, 'l\'intrus prend des coups (ou est détruit)');
  });
  m2.shutdown();

  // ----- Mode survie (étape 118) : une IA facile perd toutes ses armées -----
  const m4 = new RoomManager({ boulders: false, batchEconomy: false, placeMs: 50, closeDelayMs: 100, fog: true });
  m4.createRoom(fakeWs(), 'Humain', 'abondance');
  const r4 = [...m4.rooms.values()][0];
  const h4 = r4.sortedPlayers()[0];
  assert.ok(m4.setSlot(r4, h4, { slot: 1, value: 'easy' }).ok);
  assert.ok(m4.startGame(r4, h4).ok);
  await sleep(100);
  const g4 = r4.game;
  const b4 = r4.sortedPlayers().find((p) => p.bot);
  const brain4 = r4.bots[0];
  let t4 = g4.startAt + 500;
  const run4 = (sec) => { for (let k = 0; k < sec * 5; k++) { t4 += 200; m4.tick(t4); } };
  await step('mode survie : armées détruites -> elle se reconstruit en dépensant tout, puis reprend sa part habituelle', () => {
    run4(12 * 60);
    const before = g4.armies.filter((a) => a.owner === b4.id).length;
    assert.ok(before >= 2, `armées avant : ${before}`);
    g4.armies = g4.armies.filter((a) => a.owner !== b4.id); // (toutes détruites)
    run4(10);
    assert.ok(brain4.survival, 'mode survie');
    let back = false;
    for (let k = 0; k < 8 * 60 && !back; k++) { run4(1); back = !brain4.survival; }
    assert.ok(back, 'reconstruite (fin du mode survie) en moins de 8 min');
    assert.ok(g4.armies.filter((a) => a.owner === b4.id).length >= before, 'autant d\'armées qu\'avant');
  });
  await step('une armée reste toujours défendre la base (jamais envoyée en raid ni à l\'attaque)', () => {
    assert.ok(brain4.guardId !== null, 'une garde');
    assert.ok(!brain4.raiding.has(brain4.guardId), 'pas en mission');
  });
  m4.shutdown();

  // ----- Attaque organisée (étape 120) -----
  {
    const m5 = new RoomManager({ boulders: false, batchEconomy: false, placeMs: 50, closeDelayMs: 100, fog: false });
    m5.createRoom(fakeWs(), 'Humain', 'abondance');
    const r5 = [...m5.rooms.values()][0];
    const h5 = r5.sortedPlayers()[0];
    assert.ok(m5.setSlot(r5, h5, { slot: 1, value: 'normal' }).ok);
    assert.ok(m5.startGame(r5, h5).ok);
    await sleep(100);
    const g5 = r5.game;
    const b5 = r5.sortedPlayers().find((p) => p.bot);
    const brain5 = r5.bots[0];
    let t5 = g5.startAt + 13 * 60000; // (les attaques commencent à 12 min)
    const C5 = g5.zones[b5.id], T5 = g5.zones[h5.id];
    const spot5 = (c, d, k) => { for (let q = 0; q < 48; q++) { const a = (k + q) * 0.37; const p = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]; if (pathfind.isWalkable(p[0], p[1])) return p; } return c; };
    const mk = (kind, men, k) => { const p = spot5(C5, 16, k); const a = { id: g5.nextArmyId++, owner: b5.id, kind, x: p[0], z: p[1], men, hp: men * 50, maxHp: men * 50, path: null, at: t5, speed: zones.ARMY_SPEED }; g5.armies.push(a); return a; };
    g5.armies = []; // (sans les armées de départ : on place les armées nous-mêmes)
    const guard5 = mk('infantry', 12, 0);
    const force5 = [mk('infantry', 40, 3), mk('infantry', 40, 6), mk('archer', 30, 9), mk('archer', 30, 12)];
    brain5.lastScout = t5 + 10 * 60000; // (exploration déjà faite : aucune armée ne part en éclaireur pendant le test)
    for (let k = 0; k < 40 && !brain5.op; k++) { t5 += 200; m5.tick(t5); }
    await step('attaque organisée : regroupement en tenaille (deux côtés), tireurs derrière l\'infanterie, la garde reste', () => {
      const op = brain5.op;
      assert.ok(op, 'une attaque est lancée');
      assert.ok(!op.members[guard5.id], 'la garde reste à la maison');
      const st = (a) => op.members[a.id];
      const ang = (p) => Math.atan2(p[1] - T5[1], p[0] - T5[0]);
      const sides = new Set(force5.map((a) => Math.round(ang(st(a)) * 10)));
      assert.ok(sides.size >= 2, 'deux côtés (tenaille)');
      for (const arch of force5.filter((a) => a.kind === 'archer')) {
        const inf = force5.filter((a) => a.kind === 'infantry').sort((x, y) => Math.abs(ang(st(x)) - ang(st(arch))) - Math.abs(ang(st(y)) - ang(st(arch))))[0];
        const d = (p) => Math.hypot(p[0] - T5[0], p[1] - T5[1]);
        assert.ok(d(st(arch)) > d(st(inf)) + 5, 'tireurs derrière l\'infanterie');
      }
    });
    // Elles arrivent au point d'attente ; une armée humaine défend : toutes la visent
    for (const a of force5) { const p = op5(a); Object.assign(a, { x: p[0], z: p[1], path: null, at: t5 }); }
    function op5(a) { return brain5.op.members[a.id]; }
    const def = { id: g5.nextArmyId++, owner: h5.id, kind: 'infantry', x: T5[0] + 20, z: T5[1], men: 20, hp: 1000, maxHp: 1000, path: null, at: t5, speed: zones.ARMY_SPEED };
    const def2 = { id: g5.nextArmyId++, owner: h5.id, kind: 'infantry', x: T5[0] - 20, z: T5[1], men: 5, hp: 250, maxHp: 250, path: null, at: t5, speed: zones.ARMY_SPEED };
    g5.armies.push(def, def2);
    for (let k = 0; k < 30; k++) { t5 += 200; m5.tick(t5); }
    await step('attaque organisée : toutes les armées frappent la même cible (IA normale : la plus faible)', () => {
      assert.equal(brain5.op?.phase, 'strike');
      const targets = force5.filter((a) => g5.armies.includes(a) && a.target).map((a) => JSON.stringify(a.target));
      assert.ok(targets.length >= 3 && new Set(targets).size === 1, `une seule cible : ${[...new Set(targets)]}`);
      assert.equal(JSON.parse(targets[0]).id, def2.id, 'la plus faible d\'abord');
    });
    m5.shutdown();
  }

  // ----- IA v2 (étape 117) : une IA difficile en 30 min de jeu -----
  const m3 = new RoomManager({ boulders: false, batchEconomy: false, placeMs: 50, closeDelayMs: 100, fog: true });
  m3.createRoom(fakeWs(), 'Humain', 'abondance');
  const r3 = [...m3.rooms.values()][0];
  const h3 = r3.sortedPlayers()[0];
  assert.ok(m3.setSlot(r3, h3, { slot: 1, value: 'hard' }).ok);
  assert.ok(m3.startGame(r3, h3).ok);
  await sleep(100);
  const g3 = r3.game;
  const b3 = r3.sortedPlayers().find((p) => p.bot);
  let t3 = g3.startAt + 500;
  const seen = { scouted: false, kinds: new Set(), attacked: false };
  g3.hp.centers[h3.id] = 1e9; // (le centre de l'humain tient : on regarde seulement s'il est attaqué)
  for (let k = 0; k < 30 * 300 && !g3.over; k++) {
    t3 += 200; m3.tick(t3);
    if (k % 50 === 0) {
      for (const a of g3.armies.filter((q) => q.owner === b3.id)) seen.kinds.add(a.kind ?? 'infantry');
      if (require('../src/engine/fog.js').viewFor(g3, b3.id, t3).zones[h3.id]) seen.scouted = true;
      if (g3.hp.centers[h3.id] < 1e9) seen.attacked = true;
      g3.hp.centers[h3.id] = 1e9;
    }
  }
  await step('IA difficile : centre au niveau maximum (tour d\'influence vers l\'uranium), armées de tous types, exploration, attaque', () => {
    const e = g3.economy[b3.id];
    assert.equal(e.ccLevel, 5, `niveau du centre : ${e.ccLevel}`);
    assert.ok(g3.towers.some((q) => q.owner === b3.id), 'une tour d\'influence');
    assert.ok(e.rates.uranium > 0, 'de l\'uranium');
    assert.ok(seen.kinds.size >= 4, `types d'armées : ${[...seen.kinds]}`);
    assert.ok((e.upgrades ?? []).length >= 4, `améliorations : ${(e.upgrades ?? []).length}`);
    assert.ok(seen.scouted, 'elle a trouvé le centre de l\'humain (exploration)');
    assert.ok(seen.attacked, 'elle a attaqué le centre de l\'humain');
  });
  m3.shutdown();

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
