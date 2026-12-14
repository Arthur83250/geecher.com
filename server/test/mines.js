'use strict';

// Étape 234 : la mine d'exploration — construite à la caserne, elle se déplace ; avec « Mine explosive », elle s'enterre
// (invisible, elle explose au passage d'une armée ennemie) et se déterre. Usage : node test/mines.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: false });
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa, pb] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  for (const p of [pa, pb]) giveBarracks(game, p.id);
  let t = game.startAt + 1000;
  const run = (seconds) => { for (let k = 0; k < seconds * 5; k++) { t += 200; manager.combat(room, t); } };
  const ea = game.economy[pa.id];
  Object.assign(ea, { stock: { wood: 1e4, coal: 1e4, oil: 1e4, uranium: 1e4, crystal: 0 } });
  manager.combat(room, t);

  let mine;
  await step('mine d\'exploration : à la caserne, au centre ⭐⭐⭐, sans amélioration ; 250 bois + 100 pétrole ; 50 PV', () => {
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'mine' }).code, 'not_available', 'il faut le centre du bon niveau');
    ea.ccLevel = 4;
    { const e = ea; e.stock.wood += (e.rates.wood ?? 0) * Math.max(0, t - e.at) / 1000; e.at = t; e.rates.wood = 0; }
    const g0 = ea.stock.wood, o0 = ea.stock.oil;
    assert.ok(manager.buildArmy(room, pa, t, { kind: 'mine' }).ok);
    assert.equal(g0 - ea.stock.wood, 250); assert.equal(o0 - ea.stock.oil, 100);
    mine = game.armies.find((q) => q.owner === pa.id && q.kind === 'mine');
    assert.ok(mine, 'elle apparaît (constructions instantanées)');
    assert.equal(mine.hp, 50);
    assert.ok(Math.abs(mine.speed - zones.armySpeedOf('saboteur') * 1.5) < 1e-6, '1,5 fois la vitesse des saboteurs');
    assert.equal(zones.armyVision(mine, ea), zones.armyVision({ kind: 'infantry' }, ea) / 2, 'la moitié de la vision d\'une armée');
    assert.ok(!zones.canAttack(mine), 'elle n\'attaque pas');
  });

  await step('enterrer (étape 550 : dès le départ) : elle devient une mine enterrée (avec ses PV) ; déterrer : de nouveau une armée', () => {
    mine.hp = 40;
    assert.ok(manager.buryMine(room, pa, { id: mine.id }, t).ok);
    run(2);
    assert.ok(game.armies.includes(mine), 'elle creuse encore (5 s), visible');
    run(3.4);
    assert.ok(!game.armies.includes(mine), 'enterrée : plus une armée');
    const m = game.mines.at(-1);
    assert.ok(m && game.hp.mines[m.id] === 40, 'une mine enterrée, avec ses PV');
    assert.equal(manager.buildArmy(room, pa, t, { kind: 'mine' }).ok, true, 'les mines enterrées comptent dans le maximum (ici, 2 sur 10)');
    const u = manager.unburyMine(room, pa, { id: m.id }, t);
    assert.ok(u.ok);
    assert.ok(!game.mines.some((q) => q.id === m.id), 'plus enterrée');
    const back = game.armies.find((q) => q.id === u.id);
    assert.ok(back && back.kind === 'mine' && back.hp === 40 && back.x === m.x, 'de nouveau une mine d\'exploration, au même endroit');
    mine = back;
    // (étape 634 : une mine OBSCURE enterrée puis déterrée reste obscure — PV max et vitesse d'armée obscure)
    const dm = { id: game.nextMineId++, owner: pa.id, x: m.x + 8, z: m.z, charge: zones.MINE_DAMAGE, dark: true };
    game.mines.push(dm); game.hp.mines[dm.id] = 60;
    const ud = manager.unburyMine(room, pa, { id: dm.id }, t);
    assert.ok(ud.ok);
    const dback = game.armies.find((q) => q.id === ud.id);
    assert.ok(dback.dark, 'obscure en ressortant');
    assert.equal(dback.maxHp, Math.round(zones.MINE_HP * zones.DARK_ARMY.hp));
    assert.ok(Math.abs(dback.speed - back.speed * zones.DARK_ARMY.speed) < 1e-6, 'sa vitesse d\'armée obscure');
    game.armies = game.armies.filter((q) => q !== dback);
  });

  await step('un ordre de marche interrompt le creusement ; enterrée, elle explose au passage d\'une armée ennemie, 500 dégâts', () => {
    assert.ok(manager.buryMine(room, pa, { id: mine.id }, t).ok);
    run(1);
    assert.ok(manager.moveArmy(room, pa, { id: mine.id, x: mine.x + 5, z: mine.z }, t).ok);
    run(6);
    assert.ok(game.armies.includes(mine) && !mine.buryUntil, 'interrompue : toujours une mine d\'exploration');
    assert.ok(manager.buryMine(room, pa, { id: mine.id }, t).ok);
    run(5.4);
    const m = game.mines.at(-1);
    assert.ok(m && !game.armies.includes(mine), 'enterrée');
    const foe = { id: 9911, owner: pb.id, kind: 'infantry', x: m.x + 3, z: m.z, men: 100, hp: 4000, maxHp: 4000, path: null, at: t };
    game.armies = [foe];
    run(1);
    assert.ok(!game.mines.some((q) => q.id === m.id), 'explosée');
    assert.ok(foe.hp <= 3500, `500 dégâts (${4000 - foe.hp})`);
  });

  console.log(`${n} vérifications réussies.`);
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
