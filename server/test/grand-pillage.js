'use strict';

// Étape 652 : LE GRAND PILLAGE — la carte générée (d'un seul tenant, la même pour une même graine, des lacs, des rivières qui
// se jettent dans le vide, 6 points de départ) ; en partie (solo, moteur dans le navigateur) : une armée de pilleurs par joueur,
// qui marche où on l'envoie sans traverser l'eau.

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const gen = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'map-gen.js')).href);
  const zones = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'zones.js')).href);

  await step('la carte : une seule terre, des lacs, des rivières jusqu\'au vide (une cascade chacune), 6 départs', async () => {
    for (const seed of [1, 42, 777, 123456, 99999999]) {
      const m = gen.generateMap(seed);
      assert.equal(m.LAND.length, 1);
      assert.ok(m.LAKES.length >= 2, 'des lacs');
      assert.ok(m.RIVERS.length >= 2, 'des rivières');
      assert.equal(m.FALLS.length, m.RIVERS.length, 'une cascade par rivière');
      assert.equal(m.SPAWNS.length, 6);
      assert.ok(m.MAP_WIDTH > 220 && m.MAP_WIDTH < 360 && m.MAP_DEPTH > 220 && m.MAP_DEPTH < 360, 'environ un quart de la carte de la Guerre');
      for (const [x, z] of m.SPAWNS) assert.ok(gen.walkableAt(m, x, z));
    }
  });

  await step('la même graine donne la même carte', async () => {
    const a = gen.generateMap(31337), b = JSON.parse(JSON.stringify(gen.generateMap(31337)));
    assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
  });

  await step('tout le terrain est relié : un chemin entre chaque paire de départs, qui ne passe jamais dans l\'eau', async () => {
    for (const seed of [5, 6, 7]) {
      const m = gen.generateMap(seed);
      for (const a of m.SPAWNS) for (const b of m.SPAWNS) {
        if (a === b) continue;
        const p = gen.findPath(m, a[0], a[1], b[0], b[1]);
        assert.ok(p && p.length, `chemin ${a} -> ${b}`);
        let [px, pz] = a;
        for (const [qx, qz] of p) {
          const steps = Math.ceil(Math.hypot(qx - px, qz - pz) / 0.5);
          for (let s = 0; s <= steps; s++) { // (à moins d'1 m d'une case de marche — elles sont toutes à 2,5 m de l'eau au moins)
            const x = px + ((qx - px) * s) / steps, z = pz + ((qz - pz) * s) / steps;
            assert.ok([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => gen.walkableAt(m, x + dx, z + dz)), `sur la terre ferme (${x}, ${z})`);
          }
          [px, pz] = [qx, qz];
        }
      }
    }
  });

  const file = path.join(__dirname, '..', '..', 'www', 'assets', 'js', 'solo-net.js');
  if (!fs.existsSync(file)) { console.log(`grand-pillage : ${n} vérifications (pas de www : pas de partie solo)`); return; }
  const { SoloNet } = await import(pathToFileURL(file).href);
  const net = new SoloNet();
  const got = [];
  net.on('message', (m) => got.push(m));
  const expect = async (type, ms = 10000) => {
    const t0 = Date.now();
    for (;;) {
      const i = got.findIndex((m) => m.type === type);
      if (i >= 0) return got.splice(i, 1)[0];
      if (Date.now() - t0 > ms) throw new Error(`pas de « ${type} » (reçus : ${got.map((m) => m.type).join(', ')})`);
      await sleep(10);
    }
  };
  const opened = new Promise((r) => net.on('open', r));
  net.connect();
  await opened;
  let me;
  await step('un salon du Grand Pillage : 6 places, une IA peut en prendre une', async () => {
    net.send('create_room', { game: 'le-grand-pillage', name: 'Solo' });
    const w = await expect('welcome');
    me = w.playerId;
    assert.equal(w.gameId, 'le-grand-pillage');
    assert.equal(w.maxPlayers, 6);
    net.send('set_slot', { slot: 1, value: 'normal' });
    await expect('player_joined');
  });

  let start;
  await step('lancée : la graine de la carte et une armée de pilleurs par joueur, chacune sur son départ', async () => {
    net.send('start_game');
    start = await expect('game_start');
    assert.ok(Number.isInteger(start.seed));
    assert.equal(start.armies.length, 2);
    assert.ok(!start.loading, 'pas d\'écran de chargement');
    const m = gen.generateMap(start.seed);
    for (const a of start.armies) {
      assert.equal(a.kind, 'saboteur');
      assert.ok(m.SPAWNS.some(([x, z]) => x === a.x && z === a.z));
    }
  });

  await step('mon armée part où je l\'envoie (l\'armée de l\'IA ne m\'obéit pas)', async () => {
    const m = gen.generateMap(start.seed);
    const mine = start.armies.find((a) => a.owner === me), other = start.armies.find((a) => a.owner !== me);
    const [tx, tz] = m.SPAWNS.find(([x, z]) => x !== mine.x || z !== mine.z);
    net.send('move_army', { id: mine.id, x: tx, z: tz });
    const msg = await expect('raiders');
    const a = msg.armies.find((q) => q.id === mine.id);
    assert.deepEqual(a.path.at(-1), [tx, tz]);
    const later = zones.armyPosAt(a, msg.serverTime + 1000);
    assert.ok(Math.hypot(later.x - a.x, later.z - a.z) > 4, 'elle avance (pilleurs : rapides)');
    net.send('move_army', { id: other.id, x: tx, z: tz });
    const err = await expect('error');
    assert.equal(err.code, 'not_yours');
  });

  net.close?.();
  console.log(`grand-pillage : ${n} vérifications`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
