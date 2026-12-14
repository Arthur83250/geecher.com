'use strict';

// Étape 267 : mode test — la partie commence dans la phase choisie (TEST_PHASE) ; le gisement de cristaux luminescents émerge à
// CHAQUE Obscurité (il n'est plus tiré au hasard). Usage : node test/test-phase.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const TOTAL = zones.CYCLE_PHASES.reduce((s, p) => s + p.ms, 0);

(async () => {
  for (const phase of ['abondance', 'crepuscule', 'obscurite']) {
    const manager = new RoomManager({ batchEconomy: false, boulders: false, instantBuilds: true, placeMs: 100, closeDelayMs: 150, fog: true, cycle: true, testPhase: phase });
    const a = fakeWs(), b = fakeWs();
    manager.createRoom(a, 'Alice', 'abondance');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
    const [pa, pb] = room.sortedPlayers();
    pa.team = 'Valérion'; pb.team = 'Séléna';
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(200);
    const game = room.game;
    const c = zones.cyclePhaseAt(game.startAt + 1000 - game.cycleFrom);
    assert.equal(c.phase.id, phase, `commence en ${phase}`);
    console.log('  ok  la partie commence en ' + phase);
    if (phase !== 'obscurite') continue;
    for (let loop = 0; loop < 3; loop++) {
      const t0 = game.cycleFrom + loop * TOTAL + zones.CYCLE_PHASES[0].ms + zones.CYCLE_PHASES[1].ms;
      manager.tick(t0 + 1000); manager.tick(t0 + 1300); manager.tick(t0 + 1600);
      assert.ok(game.resources.some((r) => r && r[0] === 'crystal'), `cristaux à l'Obscurité ${loop + 1}`);
      assert.notEqual(game.darkEvent.kind, 'crystal', 'les cristaux ne sont pas l\'événement tiré');
      manager.tick(t0 + zones.CYCLE_PHASES[2].ms + 500); manager.tick(t0 + zones.CYCLE_PHASES[2].ms + 800);
      assert.ok(!game.resources.some((r) => r && r[0] === 'crystal'), 'disparus après');
    }
    console.log('  ok  un gisement de cristaux à chaque Obscurité (3 tours), en plus de l\'événement tiré');
  }
  console.log('test-phase : ok');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
