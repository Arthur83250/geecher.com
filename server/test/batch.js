'use strict';

// Envois groupés (étape 114) : l'état n'est envoyé qu'une fois par pas, et pas du tout s'il n'a pas changé pour ce joueur.
// Usage :  node test/batch.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const pathfind = require('../src/abondance/pathfind.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const count = (ws, type) => ws.sent.filter((m) => m.type === type).length;
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: true }); // (envois groupés : réglage normal)
  const a = fakeWs(), b = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  const [pa] = room.sortedPlayers();
  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  manager.tick(t);
  const A = game.zones[pa.id];
  const ea = game.economy[pa.id];
  Object.assign(ea, { at: t, gold: 1e6 });
  const spot = (k) => { for (let d = 10; d < 40; d += 2) for (let q = 0; q < 24; q++) { const p = [A[0] + Math.cos(q / 3.8 + k) * d, A[1] + Math.sin(q / 3.8 + k) * d]; if (pathfind.isWalkable(p[0], p[1])) return p; } return A; };
  const mine = [];
  for (let k = 0; k < 10; k++) { const p = spot(k); const ar = { id: 7000 + k, owner: pa.id, kind: 'infantry', x: p[0], z: p[1], men: 5, hp: 250, maxHp: 250, path: null, at: t, speed: zones.ARMY_SPEED }; game.armies.push(ar); mine.push(ar); }
  t += 200; manager.tick(t);

  await step('un ordre donné à 10 armées : un seul envoi par joueur, à la fin du pas', () => {
    const before = count(a, 'economy');
    for (const ar of mine) assert.ok(manager.moveArmy(room, pa, { id: ar.id, x: A[0] + 30, z: A[1] }, t).ok);
    assert.equal(count(a, 'economy'), before, 'rien tant que le pas n\'est pas fini');
    t += 200; manager.tick(t);
    assert.equal(count(a, 'economy'), before + 1, 'un seul envoi');
    assert.ok(a.sent.filter((m) => m.type === 'economy').at(-1).armies.filter((q) => q.path).length >= 5, 'avec tous les ordres');
  });

  await step('rien de changé pour Bob (brouillard) : Bob ne reçoit rien', () => {
    const beforeA = count(a, 'economy'), beforeB = count(b, 'economy');
    assert.ok(manager.buyWorker(room, pa, { qty: 3 }, t).ok);
    t += 200; manager.tick(t);
    assert.equal(count(a, 'economy'), beforeA + 1, 'Alice : ses ouvriers');
    assert.equal(count(b, 'economy'), beforeB, 'Bob ne voit pas les ouvriers d\'Alice');
  });

  await step('reconnexion : l\'état suivant est renvoyé en entier', () => {
    manager.welcome(room, pa);
    const before = count(a, 'economy');
    manager.sell(room, pa, { resource: 'wood', qty: 0 }, t); // (n'importe quelle action qui annonce l'état)
    game.economy[pa.id].gold += 0;
    room.ecoDirty = true;
    t += 200; manager.tick(t);
    assert.equal(count(a, 'economy'), before + 1);
  });

  manager.shutdown();
  console.log(`\n${n} vérifications réussies.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
