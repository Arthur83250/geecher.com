'use strict';

// Étape 285 : le MESSAGER et les ALLIANCES. Chacun commence avec un messager (un cavalier : 75 PV, vitesse fixe, pas d'attaque,
// un seul, 120 or au centre de commandement). Deux messagers à 5 m l'un de l'autre : l'un propose une alliance, l'autre accepte
// ou refuse (15 s). Alliés 5 minutes : vision partagée, plus d'attaques automatiques entre eux ; attaquer son allié rompt
// l'alliance (trahison) ; ensuite 2 minutes d'attente. Les IA répondent seules. Usage : node test/alliance.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
const allianceMsgs = (ws) => ws.sent.filter((m) => m.type === 'alliance');
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const MIN = 60000;

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true, boulders: false, messengers: true });
  const a = fakeWs(), b = fakeWs(), c = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  assert.ok(manager.setSlot(room, room.sortedPlayers()[0], { slot: 3, value: 'easy' }).ok);
  const [pa, pb, pc] = room.sortedPlayers();
  const bot = [...room.players.values()].find((p) => p.bot);
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(250);
  const game = room.game;
  let t = game.startAt + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  manager.tick(t);
  for (const p of [pa, pb, pc, bot]) Object.assign(game.economy[p.id], { at: t, stock: { ...game.economy[p.id].stock, wood: 1e6 }, workers: 500 });
  const msgr = (p) => game.armies.find((q) => q.owner === p.id && q.kind === 'messenger');
  const put = (q, x, z) => Object.assign(q, { x, z, path: null, at: t, target: null, autoTarget: null });
  const army = (p, x, z, men) => {
    if (!game.towers.some((q) => q.owner === p.id && zones.isBarracks(q))) giveBarracks(game, p.id);
    const old = game.armies.filter((q) => q.owner === p.id && (q.kind ?? 'infantry') === 'infantry');
    if (old.length >= zones.armyMax('infantry')) game.armies = game.armies.filter((q) => q !== old[0]); // (2 au plus : la plus ancienne s'en va)
    assert.ok(manager.buildArmy(room, p, t).ok);
    const q = game.armies.at(-1);
    return Object.assign(put(q, x, z), { men, hp: men * zones.SOLDIER_HP });
  };
  const mid = (p, q) => { const u = game.zones[p.id], v = game.zones[q.id]; return [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]; };

  await step('chacun commence avec son messager : un cavalier de 75 PV, vitesse fixe (celle des saboteurs), sans attaque', () => {
    for (const p of [pa, pb, pc, bot]) {
      const m = msgr(p);
      assert.ok(m, `${p.name} a son messager`);
      assert.equal(m.hp, 75);
      const c = game.zones[p.id];
      assert.ok(Math.hypot(m.x - c[0], m.z - c[1]) >= zones.MESSENGER.spawnMin - 0.05, `loin du château (étape 287) : ${Math.hypot(m.x - c[0], m.z - c[1]).toFixed(1)} m`);
      assert.equal(m.speed, zones.ARMY_SPEED * 3);
    }
    game.economy[pa.id].armySpeedMult = 2;
    assert.equal(zones.armySpeedOf('messenger', 2), zones.ARMY_SPEED * 3, 'pas touché par l\'amélioration de vitesse des armées');
    const foe = msgr(pb);
    assert.equal(manager.attack(room, pa, { id: msgr(pa).id, target: { kind: 'army', id: foe.id } }, t).code, 'no_attack');
  });

  await step('un seul messager ; détruit, il se reconstruit au centre de commandement pour 120 bois', () => {
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'messenger' }).code, 'unique_limit');
    game.armies = game.armies.filter((q) => q !== msgr(pa));
    { const e = game.economy[pa.id]; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; }
    const g0 = game.economy[pa.id].stock.wood;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'messenger' }).ok, 'sans caserne');
    assert.equal(g0 - game.economy[pa.id].stock.wood, 120);
    const m = msgr(pa);
    assert.ok(m, 'il apparaît près du centre');
    const c0 = game.zones[pa.id];
    const d = Math.hypot(m.x - c0[0], m.z - c0[1]);
    assert.ok(d < 40 && d >= zones.MESSENGER.spawnMin - 0.05 && d > zones.centerObstacle(5) + 1.5, `hors du château, même à son plus haut niveau (${d.toFixed(1)} m)`); // (étape 287)
  });

  await step('les armées ennemies ne s\'en prennent pas d\'elles-mêmes à un messager (seulement sur ordre)', () => {
    const cz = game.zones[pc.id], x = cz[0] + 14, z = cz[1];
    put(msgr(pa), x, z);
    const guard = army(pc, x + 4, z, 30);
    const hp0 = msgr(pa).hp;
    run(3);
    assert.equal(msgr(pa).hp, hp0);
    assert.equal(guard.autoTarget, null);
    assert.ok(manager.attack(room, pc, { id: guard.id, target: { kind: 'army', id: msgr(pa).id } }, t).ok);
    run(4);
    assert.ok(!msgr(pa) || msgr(pa).hp < hp0, 'sur ordre : il est frappé');
    game.armies = game.armies.filter((q) => q !== guard);
    if (msgr(pa)) game.armies = game.armies.filter((q) => q !== msgr(pa));
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'messenger' }).ok);
  });

  const [mx, mz] = mid(pa, pb);
  await step('loin l\'un de l\'autre : pas d\'alliance possible ; à 5 m : la demande part, l\'autre la reçoit', () => {
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 12, mz);
    assert.equal(manager.allyRequest(room, pa, { to: pb.id }, t).code, 'messengers_apart');
    put(msgr(pb), mx + 4.5, mz);
    assert.ok(manager.allyRequest(room, pa, { to: pb.id }, t).ok);
    assert.equal(allianceMsgs(b).at(-1).event, 'request');
    assert.equal(allianceMsgs(b).at(-1).from, pa.id);
    assert.equal(allianceMsgs(a).at(-1).event, 'sent');
    assert.equal(manager.allyRequest(room, pb, { to: pa.id }, t).code, 'ally_pending');
    assert.equal(last(b, 'economy').allyRequests.length, 1);
    assert.equal(manager.allyAnswer(room, pc, { from: pa.id, accept: true }, t).code, 'no_request', 'seul Bob peut répondre');
  });

  await step('il accepte : alliés 10 minutes (étape 342) — vision partagée, plus d\'attaques automatiques entre eux', () => {
    assert.ok(manager.allyAnswer(room, pb, { from: pa.id, accept: true }, t).ok);
    assert.ok(zones.allied(game, pa.id, pb.id));
    assert.equal(allianceMsgs(a).at(-1).event, 'formed');
    assert.equal(last(a, 'economy').alliances[pb.id], t + zones.MESSENGER.allianceMs);
    // Une armée de Bob loin de tout ce que voit Alice : Alice la voit (la vision de Bob s'ajoute à la sienne)
    const bz = game.zones[pb.id];
    const far = army(pb, bz[0] + 8, bz[1], 10);
    run(1);
    assert.ok(last(a, 'economy').armies.some((q) => q.id === far.id), 'Alice voit ce que voit Bob');
    // Une armée d'Alice à côté de l'armée de Bob : pas de combat
    const near = army(pa, bz[0] + 12, bz[1], 30);
    const hp0 = far.hp;
    run(3);
    assert.equal(far.hp, hp0, 'pas d\'attaque automatique');
    assert.equal(near.autoTarget, null);
    game.armies = game.armies.filter((q) => q !== near && q !== far);
  });

  await step('au bout de 10 minutes, l\'alliance se rompt ; 30 s avant de pouvoir se reproposer', () => {
    run(zones.MESSENGER.allianceMs / 1000);
    assert.ok(!zones.allied(game, pa.id, pb.id));
    const end = allianceMsgs(a).at(-1);
    assert.equal(end.event, 'ended'); assert.equal(end.reason, 'expired');
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 3, mz);
    assert.equal(manager.allyRequest(room, pa, { to: pb.id }, t).code, 'ally_cooldown');
    run(zones.MESSENGER.cooldownMs / 1000 + 1);
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 3, mz);
    assert.ok(manager.allyRequest(room, pa, { to: pb.id }, t).ok, 'après l\'attente');
  });

  await step('refus, ou pas de réponse en 15 s : pas d\'alliance', () => {
    assert.ok(manager.allyAnswer(room, pb, { from: pa.id, accept: false }, t).ok);
    assert.equal(allianceMsgs(a).at(-1).event, 'refused');
    assert.ok(!zones.allied(game, pa.id, pb.id));
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 3, mz);
    assert.ok(manager.allyRequest(room, pb, { to: pa.id }, t).ok);
    run(16);
    assert.equal(allianceMsgs(a).at(-1).event, 'expired');
    assert.equal(game.allyRequests.length, 0);
  });

  await step('la trahison : attaquer son allié rompt l\'alliance aussitôt', () => {
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 3, mz);
    assert.ok(manager.allyRequest(room, pa, { to: pb.id }, t).ok);
    assert.ok(manager.allyAnswer(room, pb, { from: pa.id, accept: true }, t).ok);
    assert.ok(zones.allied(game, pa.id, pb.id));
    const bz = game.zones[pb.id];
    const q = army(pa, bz[0] + 10, bz[1], 30);
    assert.ok(manager.attack(room, pa, { id: q.id, target: { kind: 'center', id: pb.id } }, t).ok);
    assert.ok(!zones.allied(game, pa.id, pb.id));
    const end = allianceMsgs(b).at(-1);
    assert.equal(end.reason, 'betrayal'); assert.equal(end.by, pa.id);
    game.armies = game.armies.filter((x) => x !== q);
  });

  await step('une IA répond toute seule : elle accepte si on ne l\'attaque pas, refuse sinon', () => {
    const [x, z] = mid(pc, bot);
    put(msgr(pc), x, z); put(msgr(bot), x + 3, z);
    assert.ok(manager.allyRequest(room, pc, { to: bot.id }, t).ok);
    run(5);
    assert.ok(zones.allied(game, pc.id, bot.id), 'acceptée');
    delete game.alliances[zones.pairKey(pc.id, bot.id)];
    const [y, w] = mid(pa, bot);
    put(msgr(pa), y, w); put(msgr(bot), y + 3, w);
    const bz = game.zones[bot.id];
    const raid = army(pa, bz[0] + 6, bz[1], 30);
    raid.target = null;
    assert.ok(manager.allyRequest(room, pa, { to: bot.id }, t).ok);
    run(5);
    assert.ok(!zones.allied(game, pa.id, bot.id), 'refusée : Alice l\'attaque');
    assert.equal(allianceMsgs(a).at(-1).event, 'refused');
    game.armies = game.armies.filter((x2) => x2 !== raid);
  });

  await step('un joueur éliminé : ses alliances disparaissent ; la victoire reste au dernier joueur debout', () => {
    put(msgr(pa), mx, mz); put(msgr(pb), mx + 3, mz);
    game.allyCooldown = {};
    assert.ok(manager.allyRequest(room, pa, { to: pb.id }, t).ok);
    assert.ok(manager.allyAnswer(room, pb, { from: pa.id, accept: true }, t).ok);
    // (étape 383 : un joueur n'est éliminé qu'avec son DERNIER bâtiment — on ne leur laisse que leur centre)
    const strip = (id) => {
      game.towers = game.towers.filter((q) => q.owner !== id);
      for (const [i, o] of Object.entries(game.exploited)) if (o === id) { delete game.exploited[i]; delete game.hp.exploits[i]; }
    };
    for (const victim of [pc, bot]) {
      strip(victim.id);
      const cz = game.zones[victim.id];
      const hit = army(pa, cz[0] + 6, cz[1], 600);
      assert.ok(manager.attack(room, pa, { id: hit.id, target: { kind: 'center', id: victim.id } }, t).ok);
      for (let k = 0; k < 14; k++) { strip(victim.id); run(1); } // (l'IA rebâtit vite)
      assert.ok(game.eliminated.includes(victim.id), `${victim.name} éliminé`);
    }
    assert.ok(!last(a, 'game_over'), 'Alice et Bob, alliés, restent : pas encore de vainqueur');
    strip(pb.id);
    const cz = game.zones[pb.id];
    const hit = army(pa, cz[0] + 6, cz[1], 600);
    assert.ok(manager.attack(room, pa, { id: hit.id, target: { kind: 'center', id: pb.id } }, t).ok, 'trahison');
    for (let k = 0; k < 14; k++) { strip(pb.id); run(1); }
    assert.equal(last(a, 'game_over')?.winnerId, pa.id);
  });

  console.log(`\nalliance : ${n} étapes ok`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
