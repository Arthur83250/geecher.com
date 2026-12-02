'use strict';

// Étape 262 : l'Obscurité — plus de production ni de nouvelle exploitation ; météorites (unités et bâtiments) et tonnerre du
// chaos (unités seulement), n'importe où sur la carte. Usage : node test/dark.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }
const MIN = 60000;
const settleNow = (manager, room, p, t) => { room.game.economy[p.id].stock.wood += 10; manager.buyWorker(room, p, { qty: 1 }, t); }; // (encaisse le stock)

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: false, cycle: true });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  pa.team = 'Valérion'; pb.team = 'Séléna';
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(200);
  const game = room.game;
  let t = game.startAt + 2000;
  manager.tick(t);
  const ea = game.economy[pa.id];
  const C = game.zones[pa.id];
  const forest = game.resources.findIndex((r) => r && r[0] === 'forest' && Math.hypot(r[1] - C[0], r[2] - C[1]) < 30);

  await step('Abondance : on exploite, la forêt produit', () => {
    assert.ok(!zones.isDarkAt(game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS, t));
    assert.ok(manager.exploit(room, pa, { index: forest }, t).ok);
    for (let k = 0; k < 10; k++) { t += 200; manager.tick(t); }
    assert.ok(ea.rates.wood > 0, 'elle produit');
  });

  await step('Obscurité : la production ralentit (deux fois moins vite), plus de nouvelle exploitation', () => {
    game.forceDarkEvent = Math.random() < 0.5 ? 'meteor' : 'thunder'; // (étape 264 : il y a aussi l'éclipse et les cristaux)
    game.cycleFrom = t - 9 * MIN - 1000; // (l'Obscurité a commencé il y a 1 s)
    assert.ok(zones.isDarkAt(game.cycleFrom, t));
    t += 200; manager.tick(t);
    settleNow(manager, room, pa, t);
    const w0 = ea.stock.wood;
    t += 30000; manager.tick(t);
    const other = game.resources.findIndex((r, i) => r && i !== forest && game.exploited[i] === undefined && zones.EXPLOIT[r[0]]);
    assert.equal(manager.exploit(room, pa, { index: other }, t).code, 'dark_phase');
    settleNow(manager, room, pa, t);
    const expect = ea.rates.wood * 30 * zones.DARK_PRODUCTION; // (étape 287 : × 0,5 pendant l'Obscurité)
    assert.ok(Math.abs(ea.stock.wood - w0 - expect) < 0.5, `deux fois moins de bois pendant l'Obscurité (${w0} -> ${ea.stock.wood}, attendu +${expect})`);
    assert.equal(game.reserves[forest].rate, zones.EXPLOIT.forest.rate * zones.DARK_PRODUCTION, 'la réserve baisse deux fois moins vite');
  });

  await step('un seul événement par Obscurité, tiré au hasard : météorites (~50/min) ou tonnerre du chaos (~150/min), annoncés à tous', () => {
    a.sent.length = 0;
    game.hp.exploits[forest] = 1e9; // (une météorite pourrait tomber dessus)
    for (let k = 0; k < 5 * 60; k++) { t += 200; manager.tick(t); } // 1 min
    const ev = a.sent.filter((m) => m.type === 'sky').flatMap((m) => m.events);
    const kinds = new Set(ev.map((e) => e.kind));
    assert.equal(kinds.size, 1, `un seul événement (${[...kinds]})`);
    assert.equal([...kinds][0], game.darkEvent.kind);
    const lo = game.darkEvent.kind === 'meteor' ? 30 : 110, hi = game.darkEvent.kind === 'meteor' ? 75 : 195; // (étape 264 : ~50 et ~150 par minute)
    assert.ok(ev.length >= lo && ev.length <= hi, `${game.darkEvent.kind} : ${ev.length} en 1 min`);
    assert.ok(ev.every((e) => e.r >= 3 && e.r <= 15 && e.dmg >= 50 && e.dmg <= 700));
    assert.ok(b.sent.some((m) => m.type === 'sky'), 'Bob les voit aussi');
  });

  await step('à l\'impact : une météorite frappe les armées et les bâtiments, le tonnerre seulement les armées', () => {
    game.impacts = [];
    const B = game.zones[pb.id];
    const army = { id: 9901, owner: pb.id, kind: 'infantry', x: B[0] + 20, z: B[1], men: 20, hp: 800, maxHp: 800, path: null, at: t, speed: 1.7 };
    game.armies.push(army);
    const c0 = game.hp.centers[pb.id];
    game.impacts.push({ id: 1, kind: 'thunder', x: B[0], z: B[1], r: 10, dmg: 300, at: t + 100 }, { id: 2, kind: 'thunder', x: army.x, z: army.z, r: 5, dmg: 200, at: t + 100 });
    t += 400; manager.combat(room, t);
    assert.equal(game.hp.centers[pb.id], c0, 'le tonnerre épargne les bâtiments');
    assert.ok(Math.abs(army.hp - 600) < 1e-6, `l'armée prend 200 (${army.hp})`);
    game.impacts.push({ id: 3, kind: 'meteor', x: B[0], z: B[1], r: 6, dmg: 400, at: t + 100 });
    t += 400; manager.combat(room, t);
    assert.ok(Math.abs(game.hp.centers[pb.id] - (c0 - 400)) < 1e-6, `la météorite frappe le centre (${c0} -> ${game.hp.centers[pb.id]})`);
  });

  await step('retour de l\'Abondance : la production reprend', () => {
    game.cycleFrom = t - 13 * MIN - 1000; game.impacts = [];
    t += 200; manager.tick(t);
    assert.equal(game.exploited[forest], pa.id, 'la forêt est toujours exploitée');
    settleNow(manager, room, pa, t);
    const w0 = ea.stock.wood;
    t += 10000; manager.tick(t);
    settleNow(manager, room, pa, t);
    assert.ok(ea.stock.wood > w0, 'du bois de nouveau');
  });

  await step('étape 287 : l\'événement de chaque Obscurité, dans l\'ordre — tonnerre, météorites, éclipse — puis en boucle', () => {
    delete game.forceDarkEvent; delete game.darkEvent; // (celui des étapes d'avant : imposé)
    const seen = [];
    for (let loop = 0; loop < 4; loop++) {
      game.cycleFrom = t - loop * 13 * MIN - 9 * MIN - 1000; // (l'Obscurité de la boucle `loop` a commencé il y a 1 s)
      t += 200; manager.tick(t);
      seen.push(game.darkEvent.kind);
    }
    assert.deepEqual(seen, ['thunder', 'meteor', 'eclipse', 'thunder']);
  });

  console.log(`dark : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
