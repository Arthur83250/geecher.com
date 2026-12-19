'use strict';

// Étape 652 : LE GRAND PILLAGE — la carte générée (d'un seul tenant, la même pour une même graine, des lacs, des rivières qui
// se jettent dans le vide, 6 points de départ) ; en partie (solo, moteur dans le navigateur) : une tourelle mobile par joueur
// (étape 653), pilotée par le joueur (position vérifiée par le serveur), qui tire.

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const gen = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'map-gen.js')).href);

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
  await step('un salon du Grand Pillage : 5 places (étape 658 : les 5 zones de départ), sans IA (étape 655 : le jeu aura ses niveaux)', async () => {
    net.send('create_room', { game: 'le-grand-pillage', name: 'Solo' });
    const w = await expect('welcome');
    me = w.playerId;
    assert.equal(w.gameId, 'le-grand-pillage');
    assert.equal(w.maxPlayers, 5);
    net.send('set_slot', { slot: 1, value: 'normal' });
    const err = await expect('error');
    assert.equal(err.code, 'bad_message', 'pas d\'IA');
  });

  let start;
  const pill = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'engine', 'pillage.js')).href);
  /** Étape 683 : une partie au niveau 3 (ses mines — étape 684 : seul le niveau 3 en a), son décompte de 0 à 5 s. */
  let zsPos = null, zsSide = null; // (armyPosAt : la position d'une armée — zones.js)
  const OLD3 = { n: 3, mines: 5, warriors: 5, men: 10, turrets: 5 }; // (étape 685 : l'ancien niveau 3 — les mines et les tourelles ennemies ne sont plus d'aucun niveau, mais restent testées)
  /** Étape 712 : tous les ennemis déjà apparus, à la fin du décompte (ils apparaissent d'ordinaire étalés sur 20 s). */
  const spawned = (g) => { for (const e of [...g.mines, ...g.warriors]) { e.spawnAt = g.levelAt; e.at = g.levelAt; } return g; };
  const level3 = (players, seed) => { const g = pill.newGame(players, 0, seed); pill.gotoLevel(g, 3, 0, OLD3); return spawned(g); };
  const OLD4 = { n: 4, warriors: 10, pillagers: 10, gunners: 10, mines: 5, men: 10 }; // (étape 715 : l'ancien niveau 4 — les mines ne sont plus d'aucun niveau, mais restent testées)
  const level4 = (players, seed) => { const g = pill.newGame(players, 0, seed); pill.gotoLevel(g, 4, 0, OLD4); return spawned(g); }; // (étape 710 : les mines)
  await step('lancée (étape 665 : seul, en solo) : la graine de la carte et une tourelle mobile par joueur, chacune sur son départ ; l\'écran de chargement', async () => {
    net.send('start_game');
    start = await expect('game_start');
    assert.ok(Number.isInteger(start.seed));
    assert.equal(start.armies.length, 1, 'seul : une tourelle');
    // (étape 665 : l'écran de chargement, comme la Guerre — rien ne bouge avant que tout le monde soit prêt ; le niveau part après)
    assert.deepEqual(start.loading, { ready: [] }, 'un écran de chargement');
    net.send('drive', { x: start.armies[0].x + 0.5, z: start.armies[0].z, aim: 0 });
    assert.equal((await expect('error')).code, 'bad_phase', 'pas de conduite pendant le chargement');
    net.send('loaded');
    const go = await expect('game_go');
    let msg;
    for (;;) { msg = await expect('turrets'); if (msg.levelFrom === go.startAt) break; }
    assert.equal(msg.levelAt, go.startAt + pill.LEVEL_COUNTDOWN_MS, 'le décompte du niveau commence à la fin du chargement');
    assert.ok(msg.warriors.length === pill.LEVELS[0].warriors && msg.warriors.every((q) => q.spawnAt >= msg.levelAt && q.at === q.spawnAt), 'les ennemis aussi (étape 712 : après le décompte)');
    start = { ...start, mines: msg.mines, warriors: msg.warriors, armies: msg.armies, levelFrom: msg.levelFrom, levelAt: msg.levelAt, serverTime: msg.serverTime };
    // (étape 698 : la même île à tous les niveaux — 75 m de rayon, 150 m de diamètre ; étape 792 : plus un cercle parfait — un peu
    // plus grande, ondulée, avec des avancées de terre)
    assert.deepEqual([1, 2, 3, 4].map(pill.levelRadius), [75, 75, 75, 75]);
    for (const [radius, m] of [[30, pill.pillageMap(start.seed, 30)], [75, pill.pillageMap(start.seed, 75)]]) {
      const ds = m.LAND[0].outer.map(([x, z]) => Math.hypot(x, z));
      assert.ok(Math.min(...ds) >= radius * 0.98 && Math.max(...ds) <= radius * 1.2, `de ${radius} m à 20 % de plus`);
      assert.ok(Math.max(...ds) - Math.min(...ds) > radius * 0.05, 'pas un cercle parfait : des avancées de terre');
      assert.deepEqual(pill.pillageMap(start.seed, radius).LAND[0].outer, m.LAND[0].outer, 'la même pour tous (la graine)');
    }
    const m = pill.pillageMap(start.seed, 75);
    assert.equal(m.LAKES.length + m.RIVERS.length + m.PLATEAUS.length + m.FALLS.length, 0, 'ni lacs, ni rivières, ni plateaux');
    assert.equal(m.LAND[0].holes.length, 0);
    for (const a of start.armies) {
      assert.equal(a.kind, 'turret');
      const z = start.starts.find((q) => q.owner === a.owner);
      assert.ok(z && z.x === a.x && z.z === a.z, 'au centre de sa zone de départ');
      assert.ok(Math.hypot(a.x, a.z) < 75 * 1.2 - pill.START_ZONE_R, 'sur l\'île'); // (étape 792 : l'île organique — jusqu'à 20 % de plus)
    }
    assert.equal(start.starts.length, 1, 'seul : une seule zone');
    assert.equal(start.level, 1);
    assert.equal(start.levelAt - start.levelFrom, pill.LEVEL_COUNTDOWN_MS);
  });

  await step('les 5 zones de départ : régulièrement réparties au bord de l\'île, entières sur la terre ferme ; inStartZone', async () => {
    for (const seed of [1, 42, 777, 123456, start.seed]) {
      const m = pill.pillageMap(seed), zs = pill.startZones(m);
      assert.equal(zs.length, pill.START_ZONE_COUNT);
      const reach = Math.max(m.MAP_WIDTH, m.MAP_DEPTH) / 2;
      for (const [x, z] of zs) {
        assert.ok(Math.hypot(x, z) > reach * 0.55, `au bord (${Math.hypot(x, z).toFixed(1)} m du centre)`);
        for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; assert.ok(gen.walkableAt(m, x + Math.sin(a) * pill.START_ZONE_R, z + Math.cos(a) * pill.START_ZONE_R), 'la zone entière sur la terre'); }
      }
      const angles = zs.map(([x, z]) => Math.atan2(x, z)).sort((a, b) => a - b);
      for (let i = 0; i < angles.length; i++) {
        const gap = ((angles[(i + 1) % angles.length] - angles[i]) + Math.PI * 2) % (Math.PI * 2);
        assert.ok(Math.abs(gap - (Math.PI * 2) / 5) < 0.01, 'à intervalles réguliers');
      }
      for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) assert.ok(Math.hypot(zs[i][0] - zs[j][0], zs[i][1] - zs[j][1]) > 4 * pill.START_ZONE_R, 'bien séparées');
    }
    const z = start.starts[0];
    assert.ok(pill.inStartZone(start, z.x + 2, z.z) && !pill.inStartZone(start, z.x + pill.START_ZONE_R + 1, z.z), 'aucun ennemi ici');
  });

  await step('étape 683 : niveau 1 — 5 armées de 10 guerriers (10 PV, 25 dégâts), placées pendant le décompte, sur l\'île de 30 m, hors des zones de départ', async () => {
    const m = pill.pillageMap(start.seed, 75);
    assert.deepEqual({ ...pill.LEVELS[0] }, { n: 1, warriors: 30, men: 10 }); // (étape 728 ; étape 752 : 30)
    assert.equal(pill.levelRadius(1), 75);
    assert.equal(start.mines.length, 0, 'plus de mines au niveau 1');
    assert.equal(start.warriors.length, pill.LEVELS[0].warriors);
    const t = start.armies.find((a) => a.owner === me);
    assert.deepEqual([t.hp, t.maxHp], [10, 10], 'la tourelle : 10 PV (étape 752)');
    for (const q of start.warriors) {
      assert.deepEqual([q.kind, q.men, q.hp, pill.WARRIOR.damage], ['infantry', 10, 10, 25]);
      assert.ok(gen.walkableAt(m, q.x, q.z) && !pill.inStartZone(start, q.x, q.z, 5), 'hors des zones de départ');
      assert.equal(q.at, q.spawnAt, 'étape 712 : chacun part à son heure');
    }
    const times = start.warriors.map((q) => q.spawnAt).sort((x, y) => x - y); // (étape 661 : un par un, tout le long du décompte)
    for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], 'un par un');
    // (étape 712 : décompte de 5 s, rien sur la carte ; puis les apparitions, étalées sur 20 s)
    assert.deepEqual([pill.LEVEL_COUNTDOWN_MS, pill.SPAWN_MS], [5000, 20000]);
    assert.equal(start.levelAt - start.levelFrom, 5000);
    assert.equal(times[0], start.levelAt, 'le premier à la fin du décompte');
    assert.equal(times.at(-1), start.levelAt + 20000, 'le dernier 20 s plus tard');
    // (étape 710 : les mines, au niveau 4 : 10 PV, 50 dégâts, la moitié de la vitesse des pilleurs, la zone des canonniers)
    const g = level4([{ id: 'a', color: 0 }], 4242);
    // (étape 730 : 25 niveaux — les géants à partir du 19 ; étape 736 : les météorites à partir du 26 ; étape 737 : les obscurs à partir du 31 ; étape 738 : le 50, le boss final)
    const T = { warriors: [30, 15, 15, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 15, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], pillagers: [0, 15, 0, 10, 30, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], gunners: [0, 0, 15, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], warriors50: [0, 0, 0, 0, 0, 10, 15, 15, 10, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 10, 0, 0, 5, 0, 10, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], pillagers50: [0, 0, 0, 0, 0, 0, 15, 0, 10, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 10, 0, 0, 0, 5, 10, 0, 10, 0, 5, 10, 5, 0, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0], gunners50: [0, 0, 0, 0, 0, 0, 0, 15, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 10, 0, 10, 5, 0, 5, 0, 10, 5, 0, 0, 10, 0, 0, 10, 0, 0, 0, 5, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0], mines: [0, 0, 0, 0, 0, 0, 0, 5, 10, 15, 10, 15, 30, 10, 20, 0, 10, 0, 0, 10, 0, 20, 0, 5, 5, 10, 0, 20, 10, 10, 10, 0, 15, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 0, 0, 0, 10, 0, 0, 0], turrets: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 5, 8, 10, 12, 15, 0, 0, 8, 0, 12, 5, 10, 0, 8, 0, 8, 10, 0, 8, 0, 8, 5, 10, 0, 5, 0, 8, 8, 0, 0, 0, 10, 0, 0, 0, 0, 0], giants: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 3, 2, 3, 5, 2, 2, 3, 3, 5, 2, 2, 3, 3, 3, 3, 4, 4, 4, 2, 3, 3, 3, 0, 2, 0, 2, 0, 0, 0], darkWarriors: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 10, 0, 0, 5, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], darkPillagers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], darkGunners: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0], darkMines: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 15, 0, 10, 0, 15, 0, 10, 10, 0], darkTurrets: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 5, 0, 8, 0, 5, 10, 8, 10, 0], darkWarriors50: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 5, 0, 10, 0, 0, 5, 0, 0], darkGiants: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 2, 2, 2, 3, 3, 5, 0], darkPillagers50: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 5, 0, 10, 5, 10, 0], darkGunners50: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 10, 0, 5, 0, 0], boss: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], mineBoss: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, ...Array(40).fill(0)] /* (étape 756 : la mine géante) */, bossMines: [...Array(9).fill(0), 15, ...Array(40).fill(0)] /* (étape 788 : 15 au hasard au départ, avant les 15 qui suivent) */ /* (étape 781 : plus de mini-araignées au départ) */ /* (étape 765 : ses 30 mini-araignées) */ };
    const TOTAL = [30, 30, 30, 30, 30, 30, 30, 35, 40, 31, 20, 30, 30, 25, 28, 25, 22, 25, 21, 22, 19, 23, 24, 28, 30, 27, 20, 33, 36, 35, 32, 25, 33, 26, 28, 33, 29, 22, 24, 31, 26, 24, 24, 30, 29, 32, 35, 36, 35, 1]; // (étape 780 : les niveaux 2, 3, 6 à 9 revus)
    assert.equal(pill.LEVELS.length, 50);
    assert.deepEqual(pill.LEVELS.map((l) => l.meteors ?? 0), [...Array(25).fill(0), ...Array.from({ length: 25 }, (_, i) => i + 1)], 'étape 736 : une météorite de plus par niveau, à partir du 26');
    assert.ok(pill.LEVELS.slice(0, 30).every((l) => !Object.keys(l).some((k) => k.startsWith('dark'))) && pill.LEVELS.slice(30, 49).every((l) => Object.keys(l).some((k) => k.startsWith('dark'))), 'étape 737 : des obscurs à chaque niveau à partir du 31, aucun avant');
    pill.LEVELS.forEach((l, i) => {
      assert.equal(l.n, i + 1);
      for (const k of Object.keys(T)) assert.equal(l[k] ?? 0, T[k][i], `niveau ${i + 1} : ${k}`);
      assert.equal(Object.keys(T).reduce((a, k) => a + (l[k] ?? 0), 0), TOTAL[i]);
      const g2 = pill.newGame([{ id: 'a', color: 0 }], 0, 80 + i);
      pill.gotoLevel(g2, i + 1, 0);
      assert.equal(g2.mines.length + g2.warriors.length, TOTAL[i], `niveau ${i + 1} : tous placés`);
    });
    assert.deepEqual([pill.MINE.hp, pill.MINE.damage, pill.MINE.range, pill.MINE.darkRange], [10, 50, pill.MINE.touch, pill.GUNNER.range], 'étape 757 : une mine classique explose au contact ; étape 750 : la zone d\'une mine classique, la moitié ; une obscure, comme avant');
    assert.deepEqual([pill.mineRange({}), pill.mineRange({ dark: true }), pill.MINE_BOSS.range], [4, 10, undefined]); // (étape 762 : la mine géante, 10 m de rayon ; étape 788 : plus de zone — aucun dégât au contact)
    assert.equal(g.mines.length, 5);
    assert.equal(g.warriors.length, 30);
    for (const q of g.mines) assert.deepEqual([q.kind, q.speed, q.at], ['mine', pill.PILLAGER.speed * 0.5, g.levelAt]);
  });

  await step('étape 710 : les mines poursuivent la tourelle la plus proche (sur la terre) ; une tourelle dans leur zone (10 m) : elles explosent (50)', async () => {
    const g = level4([{ id: 'a', color: 0 }], 4242);
    g.warriors = []; // (seulement les mines)
    const m = pill.pillageMap(g.seed, pill.levelRadius(4)), tur = g.armies[0];
    tur.hp = tur.maxHp = 1000;
    const others = g.mines.slice(1);
    g.mines = [g.mines[0]];
    for (const q of [...g.mines, ...others]) delete q.drop; // (pas de bonus sous la tourelle)
    const mine = g.mines[0];
    assert.equal(pill.step(g, 1000).length, 0, 'pendant le décompte : rien');
    let now = g.levelAt, boom = null, d0 = Infinity;
    for (; now < g.levelAt + 60000 && !boom; now += 50) {
      const p = pill.minePos(mine, now), d = Math.hypot(p.x - tur.x, p.z - tur.z);
      const ev = pill.step(g, now);
      boom = ev.find((e) => e.type === 'mine_boom');
      if (boom) { assert.ok(d <= pill.MINE.range && d > pill.MINE.range - 1, `elle explose en entrant dans sa zone (${d.toFixed(2)} m)`); break; }
      assert.ok(gen.walkableAt(m, p.x, p.z), 'sur la terre');
      if (now - g.levelAt > 2000) assert.ok(d <= d0 + 0.01, 'elle se rapproche');
      d0 = d;
    }
    assert.ok(boom, 'elle l\'a rattrapée');
    assert.deepEqual([boom.target, boom.hp, boom.r, tur.hp, g.mines.length], [tur.id, 950, pill.MINE.range, 950, 0]);
    assert.deepEqual(boom.hits, [{ id: tur.id, hp: 950 }]);
    // (elle suit la tourelle qui bouge)
    assert.ok(!g.cleared && g.clearAt === now + pill.CLEAR_DELAY_MS, 'étape 748 : le dernier ennemi — le niveau attend la fin des animations');
    pill.step(g, g.clearAt - 1);
    assert.ok(!g.cleared, 'pas encore');
    assert.ok(pill.step(g, g.clearAt).some((e) => e.type === 'level_clear'));
    assert.ok(g.cleared && !g.over, 'le dernier ennemi : niveau gagné (étape 715 : le niveau 4 n\'est plus le dernier)');
  });

  await step('étape 710 : une mine suit la tourelle qui bouge ; à 0 PV, la tourelle surchauffe puis explose', async () => {
    const g = level4([{ id: 'a', color: 0 }], 4243);
    g.warriors = [];
    const tur = g.armies[0], [q, ...others] = g.mines;
    for (const o of g.mines) delete o.drop;
    g.mines = [q, others[0]];
    Object.assign(others[0], { x: 0, z: 0, speed: 0, path: [] }); // (une immobile, loin : le niveau continue)
    let now = g.levelAt;
    Object.assign(q, { x: tur.x + 30 * Math.sign(-tur.x || 1), z: tur.z, path: [], at: now });
    pill.step(g, now + 50);
    const [gx, gz] = q.path[0];
    assert.ok(Math.hypot(gx - tur.x, gz - tur.z) < 1, 'vers elle');
    tur.z += 5;
    pill.step(g, now + 50 + pill.MINE.followMs);
    assert.ok(Math.hypot(q.path[0][0] - tur.x, q.path[0][1] - tur.z) < 1, 'elle la suit');
    // (à 0 PV)
    now += 1000;
    Object.assign(q, { x: tur.x + (pill.MINE.range - 1) * Math.sign(-tur.x || 1), z: tur.z, path: [], at: now });
    const ev = pill.step(g, now);
    assert.equal(ev[0].type, 'mine_boom');
    assert.deepEqual([ev[0].hp, tur.hp], [0, 0]);
    // (étape 697 : elle surchauffe 2 s — encore là, sans action ni cible —, puis elle explose)
    assert.deepEqual([ev[1].type, ev[1].ms, g.armies.length, g.over], ['turret_dying', 2000, 1, undefined]);
    assert.equal(pill.drive(g, 'a', { x: tur.x + 0.5, z: tur.z, aim: 0 }, now + 100).code, 'bad_phase', 'plus de conduite');
    assert.equal(pill.fire(g, 'a', { aim: 0 }, now + 100).code, 'bad_phase', 'ni de tir');
    g.gears.a = 10;
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'hp' }).code, 'bad_phase', 'ni de points');
    assert.equal(pill.armiesMessage(g, now + 100).armies[0].dyingAt, now);
    g.mines = [others[1], others[0]];
    Object.assign(others[1], { x: tur.x + 3 * Math.sign(-tur.x || 1), z: tur.z, path: [], at: now });
    assert.ok(!pill.step(g, now + 1900).some((e) => e.type === 'turret_down' || e.type === 'mine_boom'), 'le jeu continue ; plus une cible');
    const end = pill.step(g, now + 2000);
    assert.deepEqual(end.map((e) => e.type), ['turret_down', 'game_over'], 'seul : fin de partie');
    assert.equal(g.armies.length, 0, 'la tourelle détruite');
  });

  await step('étape 710 : l\'explosion d\'une mine — étape 736 : seulement sa cible (un seul joueur touché à la fois)', async () => {
    const g = level4([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 99);
    g.warriors = [];
    const [ta, tb] = g.armies, q = g.mines[0];
    g.mines = [q]; delete q.drop;
    Object.assign(tb, { x: ta.x + 6, z: ta.z });
    const now = g.levelAt + 1000;
    Object.assign(q, { x: ta.x + 3, z: ta.z + 2, /* (étape 757 : au contact des deux) */ path: [], at: now });
    const boom = pill.step(g, now).find((e) => e.type === 'mine_boom');
    assert.deepEqual(boom.hits.map((h) => h.id), [boom.target]);
    const [hit, spared] = boom.target === ta.id ? [ta, tb] : [tb, ta];
    assert.deepEqual([hit.hp, spared.hp], [0, pill.TURRET_STATS.hp.base]);
  });

  await step('à plusieurs : une tourelle détruite, les autres continuent ; la dernière détruite, fin de partie pour tous', async () => {
    const g = level3([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 777);
    g.warriors = [];
    const now = g.levelAt + 1000;
    const kill = (t) => { const evs = []; for (let k = 0; k < 4 && t.hp > 0; k++) { g.pickups = []; for (const q of g.mines) delete q.drop; const p = pill.minePos(g.mines[0], now); Object.assign(t, { x: p.x, z: p.z }); evs.push(...pill.step(g, now)); } evs.push(...pill.step(g, now + pill.DYING_MS)); return evs; }; // (étape 697 : sa surchauffe)
    const [ta, tb] = g.armies;
    let evs = kill(ta);
    assert.ok(evs.some((e) => e.type === 'turret_down' && e.owner === 'a'));
    assert.ok(!evs.some((e) => e.type === 'game_over') && !g.over, 'b joue encore');
    assert.ok(pill.drive(g, 'b', { x: tb.x, z: tb.z, aim: 0 }, now).ok);
    evs = kill(tb);
    const over = evs.find((e) => e.type === 'game_over');
    assert.ok(over && g.over && over.reason === 'defeat' && over.level === 3);
    assert.equal(pill.step(g, now + 5000).length, 0, 'plus rien ne se passe');
    assert.equal(pill.checkOver(g, now), null, 'une seule fois');
  });

  await step('le boost : la réserve (3 s), pleine au début du niveau ; × 2 sur la vitesse ; 3 mines lâchent un bonus qui la remplit', async () => {
    const g = level3([{ id: 'a', color: 0 }], 31);
    g.warriors = [];
    const t = g.armies[0], m = pill.pillageMap(g.seed, pill.levelRadius(3));
    assert.deepEqual([t.boost, t.boostMax], [3, 3], 'pleine');
    g.mines[0].drop = 'boost'; // (un porteur)
    // (la vitesse doublée, sur la terre ferme)
    let a = { x: t.x, z: t.z }, b = { x: t.x, z: t.z };
    const st = pill.turretStats(t.stats), dir = [-Math.sign(t.x) || 1, 0];
    for (let k = 0; k < 6; k++) { a = pill.stepTurret(m, a, ...dir, 0.05, st); b = pill.stepTurret(m, b, ...dir, 0.05, pill.boosted(st)); }
    assert.ok(Math.hypot(b.vx, b.vz) > Math.hypot(a.vx, a.vz) * 1.8, 'plus vite');
    // (après le boost : elle ralentit en douceur, pas d'un coup)
    const after = pill.stepTurret(m, { ...b, vx: st.speed * 2, vz: 0 }, 1, 0, 0.05, st);
    assert.ok(after.vx > st.speed && after.vx < st.speed * 2, 'en douceur');
    // (le serveur : la réserve se vide pendant le boost ; un saut à vitesse double est permis)
    const now = g.levelAt + 1000;
    t.drivenAt = now - 100; t.movedAt = now - 100;
    const step2 = st.speed * 2 * 0.1;
    const res = pill.drive(g, 'a', { x: t.x + dir[0] * step2, z: t.z, aim: 0, boost: true }, now);
    assert.ok(res.ok, 'à vitesse double');
    assert.ok(Math.abs(t.boost - 2.9) < 1e-6, 'la réserve se vide');
    assert.equal(pill.armiesMessage(g, now).armies.find((o) => o.id === t.id).boosting, true, 'étape 695 : les autres voient le boost');
    assert.ok(pill.drive(g, 'a', { x: t.x, z: t.z, aim: 0.1 }, now + 50).ok);
    assert.equal(pill.armiesMessage(g, now + 50).armies.find((o) => o.id === t.id).boosting, false, '… et sa fin');
    // (une mine porteuse détruite par un tir : son bonus tombe ; la tourelle passe dessus et la réserve est pleine)
    const q = g.mines.find((o) => o.drop === 'boost');
    const aim = 0.3, d = 8, now2 = now + 5000;
    Object.assign(q, { x: Math.round((t.x + Math.sin(aim) * d) * 100) / 100, z: Math.round((t.z + Math.cos(aim) * d) * 100) / 100, path: [], at: now2 });
    t.boost = 0.5;
    const shot = pill.fire(g, 'a', { aim, dist: d }, now2);
    assert.equal(shot.shot.drops.length, 1, 'le bonus tombe');
    const drop = shot.shot.drops[0];
    assert.deepEqual(g.pickups.map((p) => p.id), [drop.id]);
    Object.assign(t, { x: drop.x + 1, z: drop.z, movedAt: now2 - 10000 });
    const ev = pill.step(g, now2 + 50).filter((e) => e.type === 'pickup');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].boost, 3, 'la réserve pleine');
    assert.equal(t.boost, 3);
    assert.equal(g.pickups.length, 0);
  });

  await step('étape 672 : chaque ennemi lâche une croix de santé à 10 %, sinon un boost à 50 % ; la croix rend tous les PV', async () => {
    assert.deepEqual({ ...pill.DROP_CHANCE }, { lightning: 0.01, gatling: 0.01, shield: 0.01, heal: 0.05, boost: 0.1 }); // (étape 730 ; étape 732 : le tableau d'équilibrage)
    const n = { lightning: 0, gatling: 0, shield: 0, heal: 0, boost: 0, none: 0 };
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const g = pill.newGame([{ id: 'a', color: 0 }], 0, seed);
      for (const m of g.warriors) { n[m.drop ?? 'none']++; total++; }
    }
    assert.equal(total, 200 * pill.LEVELS[0].warriors);
    for (const k of Object.keys(pill.DROP_CHANCE)) assert.ok(Math.abs(n[k] / total - pill.DROP_CHANCE[k]) < 0.015, `${k} : ${n[k]} sur ${total}`);
    const none = 1 - Object.values(pill.DROP_CHANCE).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(n.none / total - none) < 0.03, `rien : ${n.none}`); // (un seul tirage : jamais deux bonus)
    // (la croix ramassée : tous les PV)
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 32);
    const t = g.armies[0], now = g.levelAt + 1000;
    t.hp = 7;
    g.pickups.push({ id: 99, kind: 'heal', x: t.x + 1, z: t.z });
    const ev = pill.step(g, now).filter((e) => e.type === 'pickup');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].kind, ev[0].hp, t.hp], ['heal', t.maxHp, t.maxHp]);
    assert.equal(g.pickups.length, 0);
  });

  await step('niveau gagné (plus d\'ennemis) → on attend l\'hôte (étape 671), puis le niveau 2 (PV gardés ; une détruite revient avec 10 PV) : 5 armées de 10 guerriers et 5 mines (étape 672) ; les tourelles reviennent à leur zone', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 55);
    let now = g.levelAt + 1000;
    const [ta, tb] = g.armies;
    ta.x += 3; ta.hp = 7; // (elle a roulé ; elle a perdu des PV)
    g.armies = g.armies.filter((t) => t !== tb); g.fallen.b = tb; // (celle de b a été détruite)
    g.mines = []; g.warriors = [];
    g.pickups.push({ id: 77, kind: 'boost', x: 0, z: 0 }, { id: 78, kind: 'heal', x: ta.x, z: ta.z + 20 });
    pill.step(g, now); now += pill.CLEAR_DELAY_MS; // (étape 748 : l'attente, avant la fin du niveau)
    let ev = pill.step(g, now);
    const clear = ev.find((e) => e.type === 'level_clear');
    assert.ok(clear && clear.level === 1 && clear.next === 2, 'niveau 1 gagné');
    assert.ok(g.cleared && pill.armiesMessage(g, now).cleared);
    assert.deepEqual([g.pickups, pill.armiesMessage(g, now).pickups], [[], []], 'étape 680 : les bonus restants disparaissent');
    assert.equal(pill.drive(g, 'a', { x: ta.x + 0.5, z: ta.z, aim: 0 }, now + 100).code, 'bad_phase', 'étape 680 : plus de conduite');
    assert.equal(pill.fire(g, 'a', { aim: 0 }, now + 100).code, 'bad_phase', 'ni de tir');
    g.gears.a = 10;
    assert.ok(pill.upgradeStat(g, 'a', { stat: 'range' }).ok, 'la répartition des points, elle, reste possible');
    assert.deepEqual(pill.step(g, now + 60000), [], 'rien ne se passe : on attend l\'hôte');
    assert.equal(g.level, 1);
    now += 60000;
    const res = pill.nextLevel(g, now);
    assert.ok(res.ok && res.event.type === 'level_start' && res.event.level === 2);
    assert.equal(pill.nextLevel(g, now).code, 'bad_phase', 'une seule fois');
    assert.equal(g.level, 2);
    assert.equal(g.levelAt, now + pill.LEVEL_COUNTDOWN_MS, 'un nouveau décompte');
    assert.equal(g.mines.length, 0);
    assert.deepEqual(g.warriors.map((w) => w.kind).sort(), [...Array(15).fill('infantry'), ...Array(15).fill('saboteur')], 'étape 780 : 15 armées de guerriers et 15 de pilleurs');
    for (const w of g.warriors) {
      assert.deepEqual([w.men, w.hp, w.dark], [10, 10, undefined]); // (étape 664 : 1 PV par soldat ; armées classiques)
      assert.ok(Math.abs(w.speed - (w.kind === 'saboteur' ? 4 : 1) * 1.7 * 1.8) < 1e-9, 'la vitesse des guerriers de la Guerre, améliorée (étape 705 : le double pour les pilleurs)');
      assert.ok(!pill.inStartZone(g, w.x, w.z, 2));
    }
    assert.equal(g.armies.length, 2, 'la tourelle détruite revient');
    for (const t of g.armies) {
      const z = g.starts.find((q) => q.owner === t.owner);
      assert.deepEqual([t.x, t.z, t.maxHp], [z.x, z.z, pill.statValue('hp', 1)], 'à sa zone de départ');
    }
    assert.equal(ta.hp, 7, 'étape 673 : elle garde ses PV');
    // (étape 698 : la même île à tous les niveaux — 75 m ; les zones de départ restent à son bord)
    const zs = pill.startZones(pill.pillageMap(g.seed, 75));
    for (const z of g.starts) assert.deepEqual([z.x, z.z], zs[z.k]);
    assert.ok(g.starts.every((z) => Math.hypot(z.x, z.z) > 55), 'au bord de l\'île (75 m)');
    assert.equal(tb.hp, pill.RESPAWN_HP, 'étape 673 : la détruite revient avec 10 PV');
    assert.equal(pill.RESPAWN_HP, 10);
  });

  zsPos = (await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'zones.js')).href)).armyPosAt;
  zsSide = (await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'zones.js')).href)).squareSide;
  await step('étape 683 : les guerriers vont tout droit jusqu\'au bord de l\'île, puis repartent au hasard ; ils frappent la tourelle qu\'ils touchent (25), puis reprennent leur route', async () => {
    const g = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 56));
    g.obstacles = []; // (étape 751 : sans obstacle — un guerrier va jusqu'au bord)
    const m = pill.pillageMap(g.seed, 75), t = g.armies[0];
    Object.assign(t, { x: 500, z: 500 }); // (loin : personne à frapper)
    let now = g.levelAt;
    pill.step(g, now);
    for (const w of g.warriors) {
      assert.equal(w.path.length, 1, 'une ligne droite');
      const [ex, ez] = w.path[0];
      assert.ok(gen.walkableAt(m, ex, ez) && Math.hypot(ex, ez) > 75 - 8, `jusqu'au bord (${Math.hypot(ex, ez).toFixed(1)} m du centre)`);
      assert.ok(Math.hypot(ex - w.x, ez - w.z) >= pill.WARRIOR.minRun - 0.01 || Math.hypot(w.x, w.z) > 20);
    }
    const w0 = g.warriors[0], first = w0.path[0], dir0 = w0.dir;
    const len = Math.hypot(first[0] - w0.x, first[1] - w0.z), arrive = now + (len / w0.speed) * 1000;
    for (; now < arrive + 100; now += 50) pill.step(g, now);
    assert.ok(w0.path.length === 1 && (w0.path[0][0] !== first[0] || w0.path[0][1] !== first[1]), 'arrivé au bord : une nouvelle direction');
    assert.ok(Math.hypot(w0.x - first[0], w0.z - first[1]) < 0.5, 'reparti du bord');
    assert.notEqual(w0.dir, dir0);
    for (let k = 0; k < 600; k++) { now += 50; pill.step(g, now); for (const q of g.warriors) { const p = zsPos(q, now); assert.ok(gen.walkableAt(m, p.x, p.z), 'toujours sur l\'île'); } }
    // (une tourelle sur sa route : il s'arrête, la frappe — 25 toutes les 2 s —, lui fait face ; elle s'en va : il reprend sa direction)
    const q = g.warriors[1], p = zsPos(q, now), dir = q.dir;
    Object.assign(t, { x: p.x, z: p.z, hp: 1000, maxHp: 1000 });
    let hits = pill.step(g, now).filter((e) => e.type === 'warrior_hit' && e.id === q.id);
    assert.deepEqual([hits.length, hits[0].dmg, t.hp, q.engaged, q.target, q.path.length], [1, 25, 975, true, t.id, 0]);
    assert.equal(pill.step(g, now + 1000).filter((e) => e.type === 'warrior_hit' && e.id === q.id).length, 0, 'toutes les 2 s');
    assert.equal(pill.step(g, now + 2000).filter((e) => e.type === 'warrior_hit' && e.id === q.id).length, 1);
    Object.assign(t, { x: 500, z: 500 });
    pill.step(g, now + 2100);
    assert.deepEqual([q.engaged, q.dir, q.path.length], [false, dir, 1], 'il reprend sa direction');
    // (un tir sur une armée : −10 PV, un soldat de moins)
    const g2 = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 57));
    g2.mines = [];
    const t2 = g2.armies[0], w = g2.warriors[0], aim = 0.4, at = g2.levelAt + 1;
    Object.assign(w, { x: Math.round((t2.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((t2.z + Math.cos(aim) * 8) * 100) / 100, path: [], at });
    const res = pill.fire(g2, 'a', { aim, dist: 8 }, at);
    const h = res.shot.hits.find((q) => q.id === w.id);
    assert.equal(h.hp, 0, 'étape 664 : 10 soldats, 10 PV — un tir (10 dégâts) détruit l\'armée');
    assert.ok(!g2.warriors.includes(w));
  });

  await step('étape 705 : les pilleurs vont tout droit comme les guerriers, deux fois plus vite, et frappent au contact (25 toutes les 2 s)', async () => {
    assert.equal(pill.PILLAGER.speed, 4 * pill.WARRIOR.speed); // (étape 707 : × 4)
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 63);
    pill.gotoLevel(g, 2, 0); spawned(g);
    g.warriors = g.warriors.filter((w) => w.kind === 'saboteur');
    assert.equal(g.warriors.length, 15); // (étape 718 ; étape 780 : 15)
    assert.ok(g.warriors.every((w) => w.speed === pill.PILLAGER.speed));
    const t = g.armies[0];
    t.hp = t.maxHp = 1000;
    pill.step(g, g.levelAt);
    const w = g.warriors[0], [ex, ez] = w.path[0];
    // (sa route : tout droit, quelle que soit la tourelle — elle ne change pas quand la tourelle bouge)
    Object.assign(t, { x: t.x + 6, z: t.z });
    pill.step(g, g.levelAt + 500);
    assert.deepEqual(w.path[0], [ex, ez], 'il ne la suit pas');
    // (la tourelle sur sa route : il s'arrête et frappe)
    const p = zsPos(w, g.levelAt + 1000);
    Object.assign(t, { x: p.x, z: p.z });
    const ev = pill.step(g, g.levelAt + 1000).filter((e) => e.type === 'warrior_hit' && e.id === w.id);
    assert.deepEqual([ev.length, ev[0]?.dmg, w.engaged, w.target], [1, 25, true, t.id], 'au contact : il frappe');
  });

  await step('étape 709 : à l\'apparition, les armées ne se chevauchent pas, mais peuvent être dans la zone d\'un canonnier', async () => {
    const gap = 2 * pill.armyRadius(10) + 1;
    assert.ok(gap < pill.GUNNER.range);
    let inZone = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const g = pill.newGame([{ id: 'a', color: 0 }], 0, seed);
      pill.gotoLevel(g, 3, 0, { n: 3, warriors: 10, pillagers: 10, gunners: 10, men: 10 }); // (étape 715 : 30 armées, comme l'ancien niveau 3)
      assert.equal(g.warriors.length, 30);
      for (const a of g.warriors) for (const b of g.warriors) if (a !== b) {
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(d >= gap - 0.02, `écart ${d.toFixed(2)} m`);
        if (a.kind === 'archer' && d <= pill.GUNNER.range) inZone++;
      }
    }
    assert.ok(inZone > 0, 'des ennemis dans la zone d\'un canonnier');
  });

  await step('étape 712 : décompte de 5 s sans ennemi ; puis les apparitions sur 20 s — un ennemi pas encore apparu n\'agit pas, et le niveau n\'est gagné que quand tous sont apparus et détruits', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 71);
    const t = g.armies[0];
    t.hp = t.maxHp = 100000;
    const late = g.warriors.reduce((a, b) => (b.spawnAt > a.spawnAt ? b : a));
    assert.equal(late.spawnAt, g.levelAt + pill.SPAWN_MS);
    // (le dernier, posé sur la tourelle avant son heure : rien)
    Object.assign(late, { x: t.x, z: t.z, path: [] });
    const ev = pill.step(g, late.spawnAt - 100);
    assert.ok(!ev.some((e) => e.id === late.id), 'pas encore apparu : il ne frappe pas');
    assert.deepEqual([late.x, late.z], [t.x, t.z], 'ni ne bouge');
    assert.equal(pill.fire(g, 'a', { aim: Math.atan2(late.x - t.x, late.z - t.z) }, late.spawnAt - 100).shot?.hits?.some((h) => h.id === late.id) ?? false, false, 'ni ne peut être touché');
    // (tous les autres détruits : pas encore gagné)
    g.warriors = [late];
    Object.assign(late, { x: 0, z: 0 });
    assert.ok(!pill.step(g, late.spawnAt - 50).some((e) => e.type === 'level_clear') && !g.cleared, 'il en reste un à venir');
    // (le voilà — détruit : gagné)
    pill.step(g, late.spawnAt + 50);
    g.warriors = [];
    pill.step(g, late.spawnAt + 100);
    assert.ok(pill.step(g, late.spawnAt + 100 + pill.CLEAR_DELAY_MS).some((e) => e.type === 'level_clear'));
  });

  await step('étape 712 : la commande « god » — les tourelles des joueurs ne perdent plus de PV (la même commande l\'enlève)', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const wa = fakeWs(), wb = fakeWs();
    manager.createRoom(wa, 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(wb, room.code, 'Bob', undefined, 'le-grand-pillage');
    const [pa] = room.sortedPlayers();
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(50);
    const g = spawned(room.game), res = () => wa.sent.filter((m) => m.type === 'cheat_result').pop();
    let t = g.levelAt + 1000;
    manager.cheat(room, pa, { text: 'apeus is the best' }, t);
    manager.cheat(room, pa, { text: 'GOD' }, t);
    assert.equal(res().ok, true);
    assert.equal(g.god, true);
    const tur = g.armies.find((q) => q.owner === pa.id), w = g.warriors[0];
    // (étape 716 : ma tourelle, toutes ses caractéristiques au maximum — PV et boost pleins ; pas celle de Bob)
    const top = pill.turretStats(Object.fromEntries(pill.STAT_KEYS.map((k) => [k, pill.STAT_MAX_LEVEL])));
    assert.ok(pill.STAT_KEYS.every((k) => tur.stats[k] === pill.statMaxLevel(k)), "étape 752 : chacune à son plafond (les PV : 39)");
    assert.deepEqual([pill.statMaxLevel("hp"), pill.statValue("hp", 39), pill.statValue("hp", 150), pill.statMaxLevel("range")], [39, 200, 200, pill.STAT_MAX_LEVEL], "étape 752 : 200 PV au plus");
    assert.deepEqual([tur.maxHp, tur.hp, tur.boostMax, tur.boost], [top.hp, top.hp, top.boost, top.boost]);
    assert.ok(g.armies.find((q) => q.owner !== pa.id).maxHp < top.hp, 'pas celle de Bob');
    assert.ok(wa.sent.some((m) => m.type === 'turrets' && m.armies.find((q) => q.id === tur.id)?.stats?.range === pill.STAT_MAX_LEVEL), 'envoyé à tous');
    for (let k = 0; k < 10; k++) { Object.assign(w, { x: tur.x, z: tur.z, path: [], at: t, hitAt: undefined }); manager.tick(t); t += 60; }
    assert.ok(wa.sent.some((m) => m.type === 'warrior_hit'), 'attaquée');
    assert.equal(tur.hp, tur.maxHp, 'aucun PV perdu');
    manager.cheat(room, pa, { text: 'god' }, t);
    assert.equal(g.god, false);
    Object.assign(w, { x: tur.x, z: tur.z, path: [], at: t, hitAt: undefined }); manager.tick(t);
    assert.ok(tur.hp < tur.maxHp, 'de nouveau vulnérable');
    manager.shutdown?.();
  });

  await step('étape 700 : les ennemis n\'apparaissent que dans le disque central — l\'anneau des 5 zones de départ en est exclu', async () => {
    for (const seed of [64, 65, 66]) {
      const g = pill.newGame([{ id: 'a', color: 0 }], 0, seed), m = pill.pillageMap(g.seed, 75), R = pill.spawnRadius(m);
      const zs = pill.startZones(m);
      assert.ok(R > 40 && zs.every(([x, z]) => Math.hypot(x, z) - pill.START_ZONE_R >= R + pill.SPAWN_MARGIN - 1e-9));
      for (const n of [1, 2, 3]) {
        pill.gotoLevel(g, n, 0);
        for (const e of [...g.mines, ...g.warriors]) assert.ok(Math.hypot(e.x, e.z) <= R + 0.01, `niveau ${n} : dans le disque (${Math.hypot(e.x, e.z).toFixed(1)} m)`);
      }
      pill.gotoLevel(g, 3, 0, OLD3);
      for (const e of [...g.mines, ...g.warriors]) assert.ok(Math.hypot(e.x, e.z) <= R + 0.01);
    }
  });

  await step('étape 685 : niveau 3 — les canonniers ; un canonnier tire (25 toutes les 2 s) sur une tourelle dans sa zone de 10 m (étape 687) ; étape 726 : il poursuit la tourelle la plus proche', async () => {
    assert.deepEqual({ ...pill.GUNNER }, { range: 10, damage: 25, cadence: 2, followMs: 400 });
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 64);
    pill.gotoLevel(g, 3, 0); spawned(g);
    assert.equal(g.mines.length, 0);
    assert.deepEqual(g.warriors.map((w) => w.kind).sort(), [...Array(15).fill('archer'), ...Array(15).fill('infantry')] /* (étape 728 ; étape 752 ; étape 780 : 15 et 15) */);
    g.warriors = g.warriors.filter((w) => w.kind === 'archer');
    for (const w of g.warriors) assert.deepEqual([w.men, w.hp, w.speed], [10, 10, w.kind === 'saboteur' ? pill.PILLAGER.speed : pill.WARRIOR.speed]); // (étape 705 : les pilleurs, deux fois plus vite)
    const t = g.armies[0];
    t.hp = t.maxHp = 1000;
    g.warriors = g.warriors.filter((w) => w.kind === 'archer').slice(0, 1);
    const [w] = g.warriors;
    let now = g.levelAt + 1;
    // (loin : il marche vers la tourelle, sans tirer — étape 726 : il la poursuit)
    Object.assign(w, { x: Math.round((t.x * 0.2) * 100) / 100, z: Math.round((t.z * 0.2) * 100) / 100, path: [], at: now });
    if (Math.hypot(w.x - t.x, w.z - t.z) <= 16) Object.assign(t, { x: -w.x, z: -w.z });
    assert.equal(pill.step(g, now).filter((e) => e.type === 'gunner_shot').length, 0);
    assert.ok(w.path.length && !w.engaged, 'il marche');
    assert.ok(Math.hypot(w.path[0][0] - t.x, w.path[0][1] - t.z) < 1, 'vers elle');
    // (une tourelle à 14 m : il s'arrête, lui fait face, tire)
    now += 100;
    const q = zsPos(w, now);
    Object.assign(t, { x: Math.round((q.x + 9.5) * 100) / 100, z: q.z });
    let ev = pill.step(g, now).filter((e) => e.type === 'gunner_shot');
    assert.deepEqual([ev.length, ev[0]?.dmg, ev[0]?.target, t.hp, w.engaged, w.target, w.path.length], [1, 25, t.id, 975, true, t.id, 0]);
    assert.equal(pill.step(g, now + 1000).filter((e) => e.type === 'gunner_shot').length, 0, 'la cadence');
    assert.equal(pill.step(g, now + 2000).filter((e) => e.type === 'gunner_shot').length, 1, '2 s plus tard');
    assert.equal(pill.armiesMessage(g, now + 2000).warriors[0].engaged, true);
    // (elle sort de la zone : il la poursuit — étape 726)
    Object.assign(t, { x: Math.round((w.x + 11) * 100) / 100, z: w.z });
    assert.equal(pill.step(g, now + 2100).filter((e) => e.type === 'gunner_shot').length, 0);
    assert.ok(!w.engaged && w.path.length, 'il repart');
    assert.ok(Math.hypot(w.path[0][0] - t.x, w.path[0][1] - t.z) < 1, 'derrière elle');
    // (elle continue de bouger : sa route suit, toutes les 400 ms)
    t.z += 6;
    pill.step(g, now + 2100 + pill.GUNNER.followMs);
    assert.ok(Math.hypot(w.path[0][0] - t.x, w.path[0][1] - t.z) < 1, 'il la suit');
  });

  await step('étape 669 : les roues crantées — 10 par ennemi détruit (au tireur) ; une capacité passive +1 pour 10, à tout moment', async () => {
    const g = level3([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 61);
    g.warriors = [];
    const [ta] = g.armies, now = g.levelAt + 1, aim = 0.3;
    const place = (q, d) => Object.assign(q, { x: Math.round((ta.x + Math.sin(aim) * d) * 100) / 100, z: Math.round((ta.z + Math.cos(aim) * d) * 100) / 100, path: [], at: now });
    place(g.mines[0], 8.5); place(g.mines[1], 8);
    const near = g.mines[1].id;
    let res = pill.fire(g, 'a', { aim, dist: 8 }, now);
    assert.deepEqual(res.shot.hits.map((h) => [h.id, h.hp]), [[near, 0]], 'étape 670 : une seule unité touchée — la plus proche de l\'impact');
    assert.equal(g.mines.length, 4);
    assert.deepEqual([res.shot.gain, res.shot.gears, res.shot.allGears, g.gears.b ?? 0], [5, 5, undefined, 0], 'une mine : 5 roues, au tireur seul (étape 778 : plus de partage)');
    res = pill.fire(g, 'a', { aim, dist: 8 }, now + 3000);
    assert.equal(res.shot.hits.length, 1);
    assert.deepEqual([res.shot.gain, res.shot.gears, g.gears.a ?? 0, g.gears.b ?? 0], [5, 10, 10, 0], 'la deuxième, au tir suivant — au tireur');
    assert.deepEqual(pill.armiesMessage(g, now).gears, { a: 10 });
    // (étape 778 : donner des roues — seulement entre deux niveaux, au plus ce que l'on a, à un autre joueur de la partie)
    assert.equal(pill.giveGears(g, 'a', { to: 'b', amount: 5 }).code, 'bad_phase', 'pas pendant le niveau');
    g.cleared = true;
    assert.equal(pill.giveGears(g, 'a', { to: 'b', amount: 11 }).code, 'not_enough_gears');
    assert.equal(pill.giveGears(g, 'a', { to: 'a', amount: 5 }).code, 'bad_target', 'pas à soi');
    assert.equal(pill.giveGears(g, 'a', { to: 'z', amount: 5 }).code, 'bad_target', 'pas à un inconnu');
    assert.equal(pill.giveGears(g, 'a', { to: 'b', amount: 5 }, ['a']).code, 'bad_target', 'pas à un joueur parti');
    assert.equal(pill.giveGears(g, 'a', { to: 'b', amount: 2.5 }).code, 'bad_message');
    assert.equal(pill.giveGears(g, 'a', { to: 'b', amount: 0 }).code, 'bad_message');
    const gift = pill.giveGears(g, 'a', { to: 'b', amount: 7 }, ['a', 'b']);
    assert.deepEqual([gift.ok, gift.event, g.gears], [true, { type: 'gears_given', from: 'a', to: 'b', amount: 7, gears: { a: 3, b: 7 } }, { a: 3, b: 7 }]);
    g.cleared = false; g.gears = { a: 10, b: 10 };
    g.gears.b = 9;
    assert.equal(pill.upgradeStat(g, 'b', { stat: 'range' }).code, 'not_enough_gears');
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'boost' }).code, 'bad_message', 'le boost : une capacité active');
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'head' }).code, 'bad_message');
    assert.ok(pill.PASSIVE_STATS.includes('damage'), 'étape 753 : les dégâts, de nouveau améliorables');
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'startup' }).code, 'bad_message', 'étape 678 : ni d\'accélération');
    g.gears.a = 20; // (étape 759 : 12 roues — deux améliorations à 10)
    let up = pill.upgradeStat(g, 'a', { stat: 'range' });
    assert.ok(up.ok);
    assert.deepEqual([up.event.type, up.event.stat, up.event.level, up.event.gears, ta.stats.range], ['stat_up', 'range', 2, 10, 2]);
    assert.equal(pill.turretStats(ta.stats).range, 8.1); // (étape 732 : +0,1 m par niveau)
    ta.hp = 7;
    up = pill.upgradeStat(g, 'a', { stat: 'hp' });
    assert.deepEqual([ta.maxHp, ta.hp, up.event.hp, g.gears.a], [15, 12, 12, 0], 'des PV en plus, aussitôt (étape 752 : +5)');
    // (étape 752 : 200 PV au plus — au niveau 39, plus d'amélioration des PV)
    const saved = { ...ta.stats }, savedHp = [ta.hp, ta.maxHp];
    g.gears.a = 10; ta.stats = { ...ta.stats, hp: 38 }; ta.maxHp = pill.statValue('hp', 38); ta.hp = 190;
    up = pill.upgradeStat(g, 'a', { stat: 'hp' });
    assert.deepEqual([ta.stats.hp, ta.maxHp, ta.hp], [39, 200, 195], 'le plafond : 200 PV (+5, aussitôt)');
    g.gears.a = 10;
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'hp' }).code, 'max_level', 'au-delà : refusé');
    ta.stats = saved; [ta.hp, ta.maxHp] = savedHp; g.gears.a = 0;
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'reload' }).code, 'not_enough_gears');
    g.gears.a = 10; ta.stats.speed = pill.STAT_MAX_LEVEL;
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'speed' }).code, 'max_level');
    // (ma tourelle détruite : je l'améliore quand même ; « Réessayer » : plus de roues)
    g.armies = g.armies.filter((q) => q !== ta); g.fallen.a = ta;
    assert.ok(pill.upgradeStat(g, 'a', { stat: 'reload' }).ok);
    assert.equal(ta.stats.reload, 2);
    g.over = { reason: 'defeat' };
    assert.equal(pill.upgradeStat(g, 'a', { stat: 'reload' }).code, 'bad_phase');
    g.gears.a = 50;
    pill.retry(g, now + 10);
    assert.deepEqual(g.gears, {});
    assert.equal(ta.stats.reload, 1);
    assert.deepEqual([ta.hp, ta.maxHp], [10, 10], 'étape 673 : « Réessayer » rend tous les PV');
  });

  await step('étape 670 : les armées en carré (10 soldats : 2 × 2 ; 20 : 3 × 3…) ; une armée et une mine superposées : le tir n\'en touche qu\'une', async () => {
    const zs = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'biomes', 'abondance', 'zones.js')).href);
    assert.deepEqual([5, 10, 19, 20, 30, 45].map((m) => zs.squareSlots(zs.squareSide(m)).length), [1, 4, 4, 9, 16, 25]);
    assert.ok(pill.armyRadius(20) > pill.armyRadius(10) && pill.armyRadius(10) < 3 * pill.UNIT_SCALE);
    const g = level3([{ id: 'a', color: 0 }], 62);
    const t = g.armies[0], aim = 1, now = g.levelAt + 1;
    const at = (d) => [Math.round((t.x + Math.sin(aim) * d) * 100) / 100, Math.round((t.z + Math.cos(aim) * d) * 100) / 100];
    const [w, m] = [g.warriors[0], g.mines[0]];
    Object.assign(w, { x: at(8)[0], z: at(8)[1], path: [], at: now });
    Object.assign(m, { x: at(9)[0], z: at(9)[1], path: [], at: now });
    const res = pill.fire(g, 'a', { aim, dist: 8 }, now);
    assert.deepEqual(res.shot.hits.map((h) => h.id), [w.id], 'l\'armée (la plus proche), pas la mine');
    assert.ok(g.mines.includes(m) && m.hp === pill.MINE.hp, 'la mine : intacte');
  });

  await step('étape 670 : à plusieurs, toutes les tourelles détruites reviennent au niveau suivant', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const ws = [fakeWs(), fakeWs(), fakeWs()];
    manager.createRoom(ws[0], 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(ws[1], room.code, 'Bob', undefined, 'le-grand-pillage');
    manager.joinRoom(ws[2], room.code, 'Carla', undefined, 'le-grand-pillage');
    const ps = room.sortedPlayers();
    assert.ok(manager.startGame(room, ps[0]).ok);
    const g = spawned(room.game);
    let t = g.levelAt + 500;
    for (const p of ps.slice(0, 2)) { // (A et B détruites ; C joue encore)
      const tur = g.armies.find((q) => q.owner === p.id), w = g.warriors[0];
      Object.assign(w, { x: tur.x, z: tur.z, path: [], at: t, hitAt: undefined });
      tur.hp = 1; manager.tick(t); t += 60;
    }
    t += pill.DYING_MS; manager.tick(t); // (étape 697 : leur surchauffe)
    assert.deepEqual(g.armies.map((q) => q.owner), [ps[2].id]);
    assert.ok(!g.over);
    g.mines = []; g.warriors = []; manager.tick(t); // (niveau gagné par C)
    for (const w of ws) w.sent.length = 0;
    manager.tick(t + 60000);
    assert.equal(g.level, 1, 'on attend l\'hôte');
    assert.equal(manager.pillageNext(room, ps[1], t).code, 'not_host', 'seul l\'hôte lance le niveau suivant');
    assert.ok(manager.pillageNext(room, ps[0], t + 60000).ok);
    assert.equal(g.level, 2);
    assert.deepEqual(g.armies.map((q) => q.owner).sort(), ps.map((p) => p.id).sort(), 'les trois tourelles');
    for (const q of g.armies) assert.equal(q.hp, q.owner === ps[2].id ? q.maxHp : pill.RESPAWN_HP, 'étape 673 : les détruites reviennent avec 10 PV');
    for (const w of ws) assert.ok(w.sent.some((msg) => msg.type === 'turrets' && msg.armies.length === 3), 'annoncé à tous');
    manager.shutdown?.();
  });

  await step('le dernier niveau gagné : victoire, fin de partie', async () => {
    const g = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 58));
    assert.equal(pill.LAST_LEVEL, 10, 'étape 774 : la version publiée s\'arrête au niveau 10 (les 50 niveaux restent de côté)');
    for (let n = 1; n < pill.LAST_LEVEL; n++) { g.mines = []; g.warriors = []; pill.step(g, g.levelAt + 1); const ev = pill.step(g, g.levelAt + 1 + pill.CLEAR_DELAY_MS); assert.ok(ev.some((e) => e.type === 'level_clear') && !g.over, `niveau ${n} : le suivant`); pill.nextLevel(g, g.levelAt + 2 + pill.CLEAR_DELAY_MS); } // (étape 748 : l'attente)
    assert.equal(g.level, pill.LAST_LEVEL);
    g.mines = []; g.warriors = [];
    pill.step(g, g.levelAt + 1);
    assert.ok(!g.over, 'étape 748 : la victoire aussi attend la fin des animations (la mort du boss)');
    const ev = pill.step(g, g.levelAt + 1 + pill.CLEAR_DELAY_MS);
    const over = ev.find((e) => e.type === 'game_over');
    assert.ok(over && over.reason === 'victory' && g.over && over.level === 10, 'étape 774 : la victoire après le niveau 10');
  });

  await step('étape 717 : les tourelles mobiles ennemies — 50 PV, la lenteur de la tourelle de la Guerre ; elles poursuivent la tourelle la plus proche, s\'arrêtent à 15 m et tirent (50)', async () => {
    assert.deepEqual({ ...pill.FOE_TURRET }, { hp: 50, damage: 50, range: 3 * pill.GUNNER.range /* (étape 766 : 30 m) */, reloadMs: 2000, speed: 1.19, followMs: 400, ballSpeed: 8, ballR: 0.6, darkBall: 2, darkRange: 1.75, darkCut: 5 }); // (étape 772 : 5 m de moins) (étape 764 : un boulet toutes les 2 s ; étape 771 : l'obscure)
    const g = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 59));
    assert.equal(pill.gotoLevel(g, 8, g.levelAt, { n: 8, turrets: 2, warriors: 5, men: 10 }).level, 8); spawned(g);
    const foes = g.warriors.filter((w) => w.kind === 'turret');
    assert.equal(foes.length, 2);
    for (const f of foes) assert.deepEqual([f.owner, f.hp, f.maxHp, f.speed], ['enemy', 50, 50, 1.19]);
    // (elle poursuit la tourelle, sans tirer tant qu'elle est loin)
    const f = foes[0], t = g.armies[0];
    g.mines = []; g.warriors = [f];
    t.hp = t.maxHp = 1000;
    let now = g.levelAt + 100;
    Object.assign(f, { x: t.x + 40 * Math.sign(-t.x || 1), z: t.z, path: [], at: now }); // (étape 766 : hors de ses 30 m)
    const d0 = Math.hypot(f.x - t.x, f.z - t.z);
    let shots = [];
    for (let k = 0; k < 60; k++) { now += 50; shots.push(...pill.step(g, now).filter((e) => e.type === 'foe_ball')); }
    assert.equal(shots.length, 0, 'trop loin : pas de tir');
    const p = zsPos(f, now), d1 = Math.hypot(p.x - t.x, p.z - t.z);
    assert.ok(d1 < d0 - 3 && d1 > d0 - 4, `elle se rapproche, lentement (${(d0 - d1).toFixed(2)} m en 3 s)`);
    // (la tourelle à 14,5 m : elle s'arrête, vise, tire un boulet — étape 764 : il va tout droit, à 8 m/s, et explose sur elle : 50 dégâts)
    Object.assign(f, { x: t.x + 14.5, z: t.z, path: [], at: now, shotAt: undefined });
    let ev = pill.step(g, now + 50).filter((e) => e.type === 'foe_ball');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].from, ev[0].target, ev[0].dmg, ev[0].dx, ev[0].dz, t.hp], [f.id, t.id, 50, -1, 0, 1000], 'un boulet vers elle — pas encore arrivé');
    assert.equal(f.path.length, 0, 'arrêtée');
    const wm = pill.armiesMessage(g, now + 50).warriors[0];
    assert.deepEqual([wm.engaged, wm.target], [true, t.id], 'sa tête vise la tourelle');
    assert.equal(pill.armiesMessage(g, now + 50).balls.length, 1, 'en vol, annoncé à tous');
    assert.equal(pill.step(g, now + 100).filter((e) => e.type === 'foe_ball').length, 0, 'la recharge');
    let boom = [];
    for (let k = 1; k <= 40 && !boom.length; k++) boom = pill.step(g, now + 100 + k * 50).filter((e) => e.type === 'ball_boom');
    assert.deepEqual([boom[0]?.target, boom[0]?.hp, t.hp, g.balls.length], [t.id, 950, 950, 0], 'touchée : 50 dégâts');
    assert.ok(Math.abs(boom[0].x - (t.x + pill.TURRET_R + 0.6)) < 0.5, `il explose contre elle (${boom[0].x - t.x})`);
    // (esquivé : la tourelle s'écarte — le boulet va tout droit et explose au bord de la zone, 30 m de son départ, sans dégâts)
    now += 2100;
    Object.assign(f, { shotAt: undefined });
    ev = pill.step(g, now).filter((e) => e.type === 'foe_ball');
    assert.equal(ev.length, 1);
    t.z += 5; f.shotAt = now + 1e6; // (plus d'autre tir pendant ce temps)
    boom = [];
    for (let k = 1; k <= 100 && !boom.length; k++) boom = pill.step(g, now + k * 50).filter((e) => e.type === 'ball_boom' && e.id === ev[0].id);
    assert.deepEqual([boom[0]?.target, t.hp], [undefined, 950], 'esquivé');
    assert.ok(Math.abs(Math.hypot(boom[0].x - ev[0].x, boom[0].z - ev[0].z) - pill.FOE_TURRET.range) < 0.01, 'au bord de sa zone');
    t.z -= 5;
    // (étape 771 : une tourelle obscure — sa zone, 1,75 fois plus grande (52,5 m) ; ses boulets, 2 fois plus rapides (16 m/s), qui vont jusqu'à 52,5 m)
    assert.deepEqual([pill.foeRange(f), pill.foeRange({ dark: true }), pill.foeBallSpeed(f), pill.foeBallSpeed({ dark: true })], [30, 47.5, 8, 16]); // (étape 772 : 52,5 − 5 m)
    {
      const dark = { ...f, id: 9999, dark: true, shotAt: undefined, path: [], at: now + 3000 };
      const l = Math.hypot(t.x, t.z) || 1;
      Object.assign(dark, { x: Math.round((t.x - (t.x / l) * 45) * 100) / 100, z: Math.round((t.z - (t.z / l) * 45) * 100) / 100 });
      const saved = g.warriors; g.warriors = [dark]; g.balls = [];
      const db = pill.step(g, now + 3000).filter((e) => e.type === 'foe_ball');
      assert.deepEqual([db.length, db[0]?.speed, db[0]?.range, db[0]?.dmg], [1, 16, 47.5, 100], 'à 45 m : l\'obscure tire — vite, loin, 100 dégâts');
      // (étape 772 : son boost — 20 s après, vitesse × BOOST_MULT pendant 3 s, puis de nouveau 20 s plus tard)
      const v0 = dark.speed, T = now + 3000;
      pill.step(g, T + 19950); assert.deepEqual([dark.speed, dark.boostUntil ?? null], [v0, null], 'pas encore');
      pill.step(g, T + 20000); assert.deepEqual([dark.speed, dark.boostUntil], [v0 * pill.BOOST_MULT, T + 23000], 'le boost');
      assert.equal(pill.armiesMessage(g, T + 20000).warriors[0].boostUntil, T + 23000, 'montré aux joueurs');
      pill.step(g, T + 23000); assert.deepEqual([dark.speed, dark.boostUntil], [v0, null], 'fini');
      pill.step(g, T + 40000); assert.deepEqual([dark.speed, dark.boostUntil], [v0 * pill.BOOST_MULT, T + 43000], 'le suivant');
      assert.equal(f.boostUntil, undefined, 'pas la classique');
      assert.deepEqual([pill.DARK.boostEveryMs, pill.DARK.boostMs], [20000, 3000]);
      g.warriors = saved; g.balls = [];
    }
    // (à 30,5 m : pas de tir, elle repart vers elle)
    { const l = Math.hypot(t.x, t.z) || 1; Object.assign(f, { x: Math.round((t.x - (t.x / l) * 30.5) * 100) / 100, z: Math.round((t.z - (t.z / l) * 30.5) * 100) / 100, path: [], at: now + 6000, followAt: undefined }); } // (vers le centre de l'île — étape 766 : 30 m)
    assert.equal(pill.step(g, now + 6000).filter((e) => e.type === 'foe_ball').length, 0, 'hors de sa zone');
    assert.ok(f.path.length && Math.hypot(f.path[0][0] - t.x, f.path[0][1] - t.z) < 1, 'elle la poursuit');
    // (un tir du joueur sur une tourelle ennemie : 10 dégâts — 5 tirs pour la détruire, puis 10 roues crantées)
    const g2 = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 60));
    pill.gotoLevel(g2, 10, g2.levelAt, { n: 10, turrets: 2, warriors: 5, men: 10 }); spawned(g2);
    const t2 = g2.armies[0], foe = g2.warriors.find((w) => w.kind === 'turret'), aim = 0.4;
    g2.mines = []; g2.warriors = [foe];
    let at = g2.levelAt + 1;
    for (let k = 1; k <= 5; k++, at += 10000) {
      Object.assign(foe, { x: Math.round((t2.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((t2.z + Math.cos(aim) * 8) * 100) / 100, path: [], at });
      assert.equal(pill.fire(g2, 'a', { aim, dist: 8 }, at).shot.hits[0]?.hp, 50 - 10 * k);
    }
    assert.ok(!g2.warriors.includes(foe));
    assert.equal(g2.gears.a, 5); // (étape 719 : une tourelle ; étape 761 : 5 roues, comme tous)
  });

  await step('étape 719 : les roues crantées selon l\'ennemi détruit (guerrier 2, pilleur 5, canonnier 8, mine 10, tourelle 20, géant 50) — une armée deux fois plus grosse, le double', async () => {
    // (étape 758 : tous les ennemis — 10 roues, quels que soient leurs PV)
    assert.deepEqual({ ...pill.GEARS }, { infantry: 5, saboteur: 5, archer: 5, mine: 5, turret: 5, giant: 5 }); // (étape 761 : 5)
    assert.equal(pill.gearsOf({ kind: 'infantry', men: 10, maxHp: 10 }), 5);
    assert.equal(pill.gearsOf({ kind: 'infantry', men: 20, maxHp: 50 }), 5, '50 PV : 5 roues aussi');
    assert.equal(pill.gearsOf({ kind: 'saboteur', men: 3, maxHp: 10 }), 5);
    assert.equal(pill.gearsOf({ kind: 'archer', men: 10, maxHp: 10, dark: true }), 5, 'obscur : 5 aussi');
    assert.equal(pill.gearsOf({ kind: 'mine', maxHp: 10 }), 5);
    assert.equal(pill.gearsOf({ kind: 'turret', maxHp: 50 }), 5);
    // (un vrai tir : un canonnier de 10 PV, détruit — 10 roues)
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 66);
    pill.gotoLevel(g, 3, 0, { n: 3, gunners: 5, men: 10 }); spawned(g); g.obstacles = []; // (étape 728 : les canonniers)
    const t = g.armies[0], w = g.warriors.find((q) => q.kind === 'archer'), aim = 0.4, at = g.levelAt + 1;
    g.mines = []; g.warriors = [w, ...g.warriors.filter((q) => q !== w)];
    Object.assign(w, { x: Math.round((t.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((t.z + Math.cos(aim) * 8) * 100) / 100, path: [], at, hp: 1, men: 1 });
    const res = pill.fire(g, 'a', { aim, dist: 8 }, at);
    assert.deepEqual([res.shot.hits[0].id, res.shot.hits[0].hp, res.shot.gain, g.gears.a, res.shot.allGears?.b], [w.id, 0, 5, 5, undefined]);
  });

  await step('étape 730 : les capacités actives ramassées — le mitraillage (clic maintenu, sans recharge), le bouclier (50 dégâts absorbés), l\'éclair (5 s de paralysie)', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 90);
    pill.gotoLevel(g, 1, 0, { n: 1, warriors: 3, pillagers: 1, mines: 1, men: 10 }); spawned(g);
    const t = g.armies[0], now = g.levelAt + 1000;
    for (const e of [...g.mines, ...g.warriors]) delete e.drop;
    t.hp = t.maxHp = 1000;
    // (ramassés : la jauge pleine ; une charge de plus, au plus POWER_MAX)
    g.pickups.push({ id: 91, kind: 'gatling', x: t.x, z: t.z }, { id: 92, kind: 'shield', x: t.x, z: t.z }, { id: 93, kind: 'lightning', x: t.x, z: t.z });
    const got = pill.step(g, g.levelAt).filter((e) => e.type === 'pickup');
    assert.deepEqual(got.map((e) => e.kind).sort(), ['gatling', 'lightning', 'shield']);
    assert.deepEqual([t.gatling, t.powers], [pill.GATLING.seconds, { shield: 1, lightning: 1 }]);
    assert.deepEqual(pill.armiesMessage(g, now).armies[0].powers, { shield: 1, lightning: 1 });
    // (le mitraillage : un tir normal, puis un toutes les GATLING.intervalMs pendant la recharge — la jauge se vide d'autant)
    const I = pill.GATLING.intervalMs;
    for (const w of g.warriors) Object.assign(w, { x: 500, z: 500, path: [] }); for (const m of g.mines) Object.assign(m, { x: 500, z: 500, path: [] });
    assert.ok(pill.fire(g, 'a', { aim: 0, dist: 8 }, now).ok);
    assert.equal(t.gatling, pill.GATLING.seconds, 'recharge finie : rien de pris');
    assert.ok(I * 2 < pill.RELOAD_MS, 'plus vite que la recharge');
    assert.equal(pill.fire(g, 'a', { aim: 0, dist: 8 }, now + I / 2).code, 'reloading', 'trop tôt');
    assert.equal(pill.fire(g, 'a', { aim: 0, dist: 8 }, now + I).code, 'reloading', 'étape 756 : le clic gauche ne mitraille plus');
    const r = pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, now + I); // (étape 756 : le clic droit)
    assert.ok(r.ok);
    const left = Math.round((pill.GATLING.seconds - I / 1000) * 100) / 100;
    assert.deepEqual([t.gatling, r.shot.gatling], [left, left]);
    let at = now + I, shots = 1;
    while (t.gatling > 0) { at += I; assert.ok(pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, at).ok); shots++; }
    assert.equal(shots, pill.GATLING.seconds * 1000 / I, 'la jauge : autant de tirs que de pas');
    assert.equal(pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, at + I).code, 'no_gatling', 'la jauge vide');
    assert.equal(pill.fire(g, 'a', { aim: 0, dist: 8 }, at + I).code, 'reloading', 'la recharge revient');
    // (le bouclier : il absorbe 50 dégâts — les PV ne bougent pas — puis se brise ; le reste passe)
    const T = 1e6;
    assert.equal(pill.usePower(g, 'a', { power: 'nope' }, T).code, 'bad_message');
    const sh = pill.usePower(g, 'a', { power: 'shield' }, T);
    assert.ok(sh.ok && sh.event.type === 'power_used' && sh.event.shield === pill.SHIELD.hp);
    assert.deepEqual([t.shield, t.powers.shield], [50, 0]);
    assert.equal(pill.usePower(g, 'a', { power: 'shield' }, T).code, 'no_power');
    const w = g.warriors.find((q) => q.kind === 'infantry');
    g.warriors = [w]; g.mines = [];
    Object.assign(w, { x: t.x + 1, z: t.z, path: [], at: T, hitAt: undefined, engaged: false });
    let ev = pill.step(g, T);
    const hit = ev.find((e) => e.type === 'warrior_hit');
    assert.deepEqual([hit.hp, t.hp, t.shield], [1000, 1000, 25], 'absorbé');
    assert.ok(ev.some((e) => e.type === 'shield_hit' && e.shield === 25 && !e.broke));
    Object.assign(w, { hitAt: T - 10000 });
    ev = pill.step(g, T + 10);
    assert.ok(ev.some((e) => e.type === 'shield_hit' && e.broke), 'brisé');
    assert.deepEqual([t.hp, t.shield], [1000, undefined]);
    Object.assign(w, { hitAt: T - 10000 });
    ev = pill.step(g, T + 20);
    assert.equal(ev.find((e) => e.type === 'warrior_hit').hp, 975, 'plus de bouclier : les PV');
    // (l'éclair : les ennemis apparus figés 5 s — ni coup ni marche ; ceux pas encore apparus, épargnés)
    const late = { ...w, id: 9999, spawnAt: T + 1e5, at: T + 1e5, x: 300, z: 300 };
    g.warriors.push(late);
    const li = pill.usePower(g, 'a', { power: 'lightning' }, T + 30);
    assert.ok(li.ok);
    assert.deepEqual([li.event.ids, li.event.until], [[w.id], T + 30 + pill.LIGHTNING.ms]);
    assert.equal(late.stunUntil, undefined);
    Object.assign(w, { hitAt: T - 10000 });
    assert.equal(pill.step(g, T + 1000).filter((e) => e.type === 'warrior_hit').length, 0, 'paralysé : pas de coup');
    assert.deepEqual(pill.armiesMessage(g, T + 1000).warriors.find((q) => q.id === w.id).stunUntil, T + 30 + pill.LIGHTNING.ms);
    assert.equal(pill.step(g, T + 30 + pill.LIGHTNING.ms + 10).filter((e) => e.type === 'warrior_hit').length, 1, '5 s plus tard : il frappe de nouveau');
    // (« Réessayer » : plus rien)
    t.gatling = 3; t.powers = { shield: 2, lightning: 0 }; t.shield = 10;
    g.over = { reason: 'defeat' };
    pill.retry(g, T + 1e6);
    assert.deepEqual([t.gatling, t.powers, t.shield], [undefined, undefined, undefined]);
  });

  await step('étape 732 : une tourelle détruite perd ses bonus ramassés (mitraillage, charges, bouclier) ; au niveau suivant, seul son boost revient', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 91);
    pill.gotoLevel(g, 1, 0, { n: 1, warriors: 1, men: 10 }); spawned(g);
    const t = g.armies.find((q) => q.owner === 'a'), w = g.warriors[0], T = g.levelAt + 1000;
    delete w.drop;
    Object.assign(t, { gatling: 3, powers: { shield: 1, lightning: 1 }, hp: 1, boost: 0 });
    Object.assign(w, { x: t.x + 1, z: t.z, path: [], at: T, hitAt: undefined });
    pill.step(g, T);
    assert.ok(t.dyingAt != null, 'elle surchauffe');
    w.x = 400; w.z = 400; // (plus de coups)
    const ev = pill.step(g, T + pill.DYING_MS + 10);
    assert.ok(ev.some((e) => e.type === 'turret_down' && e.owner === 'a'));
    assert.deepEqual([t.gatling, t.powers, t.shield], [undefined, undefined, undefined], 'tout perdu');
    g.warriors = []; pill.step(g, T + pill.DYING_MS + 20); pill.step(g, T + pill.DYING_MS + 20 + pill.CLEAR_DELAY_MS); // (étape 748)
    assert.ok(g.cleared);
    pill.nextLevel(g, T + 1e5);
    const back = g.armies.find((q) => q.owner === 'a');
    assert.deepEqual([back.boost, back.boostMax, back.hp], [pill.statValue('boost', 1), pill.statValue('boost', 1), pill.RESPAWN_HP], 'le boost plein, 10 PV');
    assert.deepEqual(pill.armiesMessage(g, T + 1e5).armies.find((q) => q.owner === 'a').powers, { shield: 0, lightning: 0 });
  });

  await step('étape 723 : les armées à 50 PV — autant de dégâts ; étape 724 : 20 soldats de 2,5 PV (3 × 3 en carré) ; 5 fois plus de roues', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 67);
    pill.gotoLevel(g, 1, 0, { n: 1, warriors50: 2, pillagers50: 1, gunners50: 1, warriors: 1, men: 10 }); spawned(g);
    const big = g.warriors.filter((w) => w.maxHp === 50);
    assert.deepEqual(big.map((w) => w.kind).sort(), ['archer', 'infantry', 'infantry', 'saboteur']);
    for (const w of big) assert.deepEqual([w.men, w.hp, w.unitHp], [20, 50, 2.5]); // (étape 724 : 20 soldats — 9 en carré, 3 × 3)
    assert.equal(pill.armyRadius(20) > pill.armyRadius(10), true);
    assert.equal(g.warriors.find((w) => w.maxHp === 10).unitHp, undefined);
    assert.equal(pill.gearsOf(big.find((w) => w.kind === 'infantry')), 5);
    // (un tir : 10 dégâts — 2 soldats de moins)
    const t = g.armies[0], w = big.find((q) => q.kind === 'infantry'), aim = 0.4, at = g.levelAt + 1;
    g.warriors = [w];
    Object.assign(w, { x: Math.round((t.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((t.z + Math.cos(aim) * 8) * 100) / 100, path: [], at });
    const res = pill.fire(g, 'a', { aim, dist: 8 }, at);
    assert.deepEqual([res.shot.hits[0].hp, res.shot.hits[0].men], [40, 20], 'étape 727 : toujours 9 soldats (3 × 3)');
    // (étape 727 : à la moitié de ses PV, 4 soldats (2 × 2) — jusqu'au bout)
    const men = [];
    for (let k = 1; k <= 4; k++) { w.shotAt = undefined; t.shotAt = undefined; Object.assign(w, { path: [], at: at + k * 10000 }); men.push(pill.fire(g, 'a', { aim, dist: 8 }, at + k * 10000).shot.hits[0].men); }
    assert.deepEqual(men, [20, 10, 10, 10], '30 PV : 9 ; 20 et 10 PV : 4 ; puis détruite');
    assert.equal(w.hp, 0);
    for (const n of [20, 10]) assert.equal(zsSide(n), n === 20 ? 3 : 2);
    // (au contact : 25 dégâts, comme une armée de 10 PV)
    const w2 = big.find((q) => q.kind === 'infantry' && q !== w); g.warriors = [w2]; // (une armée de 50 PV encore entière)
    t.hp = t.maxHp = 1000;
    Object.assign(w2, { x: t.x, z: t.z, path: [], at: at + 10, hitAt: undefined });
    const ev = pill.step(g, at + 10).find((e) => e.type === 'warrior_hit');
    assert.equal(ev.dmg, 25);
  });

  await step('étape 723 : les géants — zone de 22,5 m ; tout droit au hasard ; une tourelle dans la zone : séisme (25 PV/s à toutes celles de la zone) tant qu\'elle y reste', async () => {
    assert.equal(pill.GIANT.range, 22.5); // (étape 766 : la zone des tourelles ennemies doublée — pas celle du géant)
    assert.equal(pill.GIANT.dps, 25);
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 68);
    pill.gotoLevel(g, 1, 0, { n: 1, giants: 1, men: 10 }); spawned(g);
    const w = g.warriors[0], [ta, tb] = g.armies;
    assert.deepEqual([w.kind, w.hp, w.speed], ['troll', pill.GIANT.hp, pill.WARRIOR.speed]);
    assert.equal(pill.gearsOf(w), 5); // (étape 761)
    // (loin de tout : il marche tout droit)
    ta.hp = ta.maxHp = tb.hp = tb.maxHp = 1000;
    Object.assign(ta, { x: 500, z: 500 }); Object.assign(tb, { x: 500, z: 510 });
    let now = g.levelAt;
    pill.step(g, now);
    assert.equal(w.path.length, 1, 'une ligne droite');
    // (les deux tourelles dans sa zone : il s'arrête ; 25 PV/s chacune)
    now += 1000;
    const p = zsPos(w, now);
    Object.assign(ta, { x: p.x + 20, z: p.z }); Object.assign(tb, { x: p.x - 5, z: p.z });
    pill.step(g, now);
    assert.ok(w.engaged && !w.path.length, 'il s\'arrête');
    let hits = [];
    for (let k = 1; k <= 20; k++) hits.push(...pill.step(g, now + k * 50).filter((e) => e.type === 'quake_hit'));
    assert.deepEqual([ta.hp, tb.hp], [975, 975], '25 PV en 1 s');
    assert.ok(hits.every((e) => e.id === w.id && e.dmg === 5));
    assert.ok(pill.armiesMessage(g, now).warriors[0].engaged, 'le séisme se voit');
    // (elles sortent de la zone : il reprend sa route)
    Object.assign(ta, { x: 500, z: 500 }); Object.assign(tb, { x: 500, z: 510 });
    pill.step(g, now + 1100);
    assert.ok(!w.engaged && w.path.length === 1, 'reparti');
    assert.equal(pill.step(g, now + 2000).filter((e) => e.type === 'quake_hit').length, 0);
    // (le tir le touche ; 200 PV — 20 tirs ; détruit : 50 roues)
    Object.assign(ta, { x: p.x + 60, z: p.z, shotAt: undefined });
    Object.assign(w, { x: Math.round((ta.x + Math.sin(0.4) * 8) * 100) / 100, z: Math.round((ta.z + Math.cos(0.4) * 8) * 100) / 100, path: [], at: now + 3000, hp: 10 });
    const res = pill.fire(g, 'a', { aim: 0.4, dist: 8 }, now + 3000);
    assert.deepEqual([res.shot.hits[0]?.id, res.shot.hits[0]?.hp, res.shot.gain], [w.id, 0, 5]); // (étape 761 : 5 roues)
  });

  await step('étape 725 : les tourelles des joueurs ne se traversent pas — repoussée et elle glisse le long ; le serveur garde une tolérance', async () => {
    assert.deepEqual([pill.TURRET_GAP, pill.TURRET_GAP_TOL], [4, 1.5]);
    // (chez soi : poussée au bord de l'autre, sa vitesse vers elle retirée, celle le long gardée)
    const o = { x: 0, z: 0 };
    let s2 = pill.separateTurret(null, { x: 3, z: 0, vx: -4, vz: 2 }, { x: 3.2, z: 0 }, [o]);
    assert.ok(Math.abs(Math.hypot(s2.x, s2.z) - 4) < 1e-9, 'au contact');
    assert.deepEqual([s2.vx, s2.vz], [0, 2], 'elle glisse');
    s2 = pill.separateTurret(null, { x: 5, z: 0, vx: -4, vz: 0 }, { x: 5.2, z: 0 }, [o]);
    assert.deepEqual([s2.x, s2.vx], [5, -4], 'loin : rien');
    // (le serveur)
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 69);
    const [ta, tb] = g.armies, now = g.levelAt + 1000;
    Object.assign(ta, { x: 0, z: 0, movedAt: now - 1000 }); Object.assign(tb, { x: 6, z: 0 });
    assert.ok(pill.drive(g, 'a', { x: 2.8, z: 0, aim: 0 }, now).ok, 'un léger chevauchement (le réseau) : accepté');
    ta.movedAt = now;
    const r = pill.drive(g, 'a', { x: 4, z: 0, aim: 0 }, now + 500);
    assert.deepEqual([!!r.ok, r.code, ta.x], [false, 'bad_position', 2.8], 'trop enfoncée : refusée, remise en place');
    assert.ok(pill.drive(g, 'a', { x: 2.5, z: 0, aim: 0 }, now + 600).ok, 'en s\'éloignant : toujours permis');
  });

  await step('le collider des mines épouse leur contour : un tir les touche si son souffle atteint l\'araignée', async () => {
    assert.equal(pill.MINE_HIT, pill.MINE.radius + pill.SHOT_BLAST);
    assert.ok(pill.MINE.radius >= 1.9 && pill.MINE_HIT > 2.5, 'un peu plus large qu\'avant (2,5 m)');
    assert.equal(pill.MINE.touch, pill.MINE.radius + pill.TURRET_R);
  });

  await step('un tir détruit une mine dans son souffle (10 dégâts contre 10 PV)', async () => {
    const g = level3([{ id: 'a', color: 0 }], 99);
    const t = g.armies[0], now = g.levelAt + 1;
    const aim = Math.atan2(-t.x, -t.z);
    const q = g.mines[0];
    Object.assign(q, { x: Math.round((t.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((t.z + Math.cos(aim) * 8) * 100) / 100, path: [], at: now });
    const res = pill.fire(g, 'a', { aim, dist: 8 }, now);
    assert.ok(res.ok);
    assert.deepEqual(res.shot.hits.map((h) => [h.id, h.hp]), [[q.id, 0]]);
    assert.ok(!g.mines.includes(q), 'détruite');
  });

  await step('le décompte du niveau : ni conduite ni tir avant la fin', async () => {
    const t = start.armies.find((a) => a.owner === me);
    net.send('drive', { x: t.x + 0.5, z: t.z, aim: 0 });
    const fix = await expect('turret_fix');
    assert.ok(fix.x === t.x && fix.z === t.z, 'elle reste à sa place');
    net.send('fire', { aim: 0 });
    await sleep(150);
    assert.ok(!got.some((q) => q.type === 'turret_shot'), 'pas de tir');
    await sleep(Math.max(0, start.levelAt - start.serverTime) + 100);
  });

  await step('la conduite (mêmes règles ici et dans le navigateur) : on roule sur la terre, on glisse contre le vide ; de l\'inertie', async () => {
    const m = pill.pillageMap(start.seed);
    for (const [sx, sz] of m.SPAWNS) for (const [mx, mz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
      let st = { x: sx, z: sz };
      for (let k = 0; k < 600; k++) {
        st = pill.stepTurret(m, st, mx, mz, 0.05);
        assert.ok(gen.walkableAt(m, st.x, st.z), 'toujours sur la terre ferme');
        assert.ok(Math.hypot(st.vx, st.vz) <= pill.TURRET_SPEED + 1e-9);
      }
    }
    const still = pill.stepTurret(m, { x: m.SPAWNS[0][0], z: m.SPAWNS[0][1] }, 0, 0, 1);
    assert.deepEqual([still.x, still.z], m.SPAWNS[0], 'à l\'arrêt, sans touche, elle ne bouge pas');
    // (de l'élan : elle accélère, puis, les touches lâchées, glisse encore avant de s'arrêter)
    const c = m.SPAWNS.reduce((b, p) => (Math.hypot(p[0], p[1]) < Math.hypot(b[0], b[1]) ? p : b));
    let st = { x: c[0], z: c[1] };
    st = pill.stepTurret(m, st, 1, 0, 0.1);
    assert.ok(st.vx > 0 && st.vx < pill.TURRET_SPEED, 'elle accélère');
    st = { x: c[0], z: c[1] };
    for (let k = 0; k < 10; k++) st = pill.stepTurret(m, st, -Math.sign(c[0]) || 1, 0, 0.1); // (1 s : pleine vitesse, vers le centre)
    const x0 = st.x;
    let glide = 0;
    for (let k = 0; k < 30 && Math.hypot(st.vx, st.vz) > 0; k++) { const nx = pill.stepTurret(m, st, 0, 0, 0.05); glide += Math.abs(nx.x - st.x); st = nx; }
    assert.ok(glide > 0.5 && Math.hypot(st.vx, st.vz) === 0, `elle glisse jusqu'à l'arrêt (${glide.toFixed(2)} m)`);
    assert.ok(Math.abs(st.x - x0) > 0.5);
    // (la tête : elle rejoint la visée en douceur, sans dépasser la vitesse limite)
    let h = { a: 0, w: 0 };
    for (let k = 0; k < 6; k++) { const prev = h.a; h = pill.turnHead(h, 2, 0.05); assert.ok(Math.abs(h.a - prev) <= pill.HEAD_MAX_SPEED * 0.05 + 1e-9); }
    assert.ok(h.a > 0 && h.a < 2, 'pas d\'un coup');
    for (let k = 0; k < 60; k++) h = pill.turnHead(h, 2, 0.05);
    assert.ok(Math.abs(h.a - 2) < 0.02, 'puis elle y arrive');
    for (const [sx, sz] of m.SPAWNS) for (let a = 0; a < 6.28; a += 0.5) for (const d of [5, 100]) {
      const [tx, tz] = pill.shotImpact(m, sx, sz, a, d);
      const got = Math.hypot(tx - sx, tz - sz);
      assert.ok(got <= Math.min(d, pill.SHOT_RANGE) + 0.01 && gen.onIsland(m, tx, tz), 'l\'obus tombe sur l\'île, au curseur, dans la portée');
    }
  });

  await step('ma tourelle roule (position vérifiée par le serveur, transmise à tous) ; un saut impossible est refusé', async () => {
    const m = pill.pillageMap(start.seed);
    const t = start.armies.find((a) => a.owner === me);
    let st = { x: t.x, z: t.z };
    for (let k = 0; k < 4; k++) st = pill.stepTurret(m, st, 1, 0, 0.1);
    const { x, z } = st;
    await sleep(120);
    got.length = 0; // (étape 659 : les mines envoient aussi des « turrets » — on attend celui qui suit la conduite)
    net.send('drive', { x, z, aim: 1.2 });
    let a;
    for (let k = 0; k < 50 && !(a && a.aim === 1.2); k++) a = (await expect('turrets')).armies.find((q) => q.id === t.id);
    assert.equal(a.kind, 'turret');
    assert.ok(Math.abs(a.x - x) < 0.02 && Math.abs(a.z - z) < 0.02 && a.aim === 1.2);
    net.send('drive', { x: x + 80, z, aim: 1.2 });
    const fix = await expect('turret_fix');
    assert.ok(Math.abs(fix.x - x) < 0.02, 'la dernière position valable');
  });

  await step('les caractéristiques ont des niveaux (1 à 50, plafonnés), aux valeurs rondes au niveau 1 ; la distance du tir est bornée', async () => {
    assert.equal(pill.STAT_MAX_LEVEL, 150); // (étape 722 ; étape 732 : le tableau d'équilibrage)
    assert.deepEqual(pill.STAT_KEYS.map((k) => Math.round(pill.statValue(k, 150) * 1000) / 1000), [22.9, 0.51, 7.725, 200, 150, 17.9] /* (étape 752 : les PV plafonnés à 200 ; étape 753 : les dégâts) */);
    assert.deepEqual(pill.STAT_KEYS.map((k) => pill.statValue(k, 1)), [8, 2, 4, 10, 10, 3]); // (étape 753 : les dégâts reviennent, 10 au niveau 1 ; étape 669 : plus de « tête » ; étape 678 : ni accélération, ni dégâts)
    assert.deepEqual(pill.PASSIVE_STATS, ['range', 'reload', 'speed', 'hp', 'damage']);
    assert.deepEqual([pill.turretStats({ damage: 6 }).damage, pill.TURRET_STATS.damage.step], [15, 1], 'étape 753 : +1 dégât par niveau');
    assert.deepEqual([pill.TURRET_STATS.damage.max, pill.statMaxLevel('damage'), pill.statValue('damage', pill.STAT_MAX_LEVEL)], [150, 141, 150], 'étape 765 : 150 dégâts au plus — atteints au niveau 141');
    // (étape 678 : des dégâts fixes, 10 — et tout ennemi a 10 PV ; l'accélération suit la vitesse : pleine vitesse en 1 s)
    assert.equal(pill.TURRET_DAMAGE, 10);
    assert.deepEqual([pill.MINE.hp, pill.FOE_TURRET.hp, 10 * pill.WARRIOR.hp], [10, 50, 10]); // (étape 717 : la tourelle ennemie, 50 PV)
    for (const lv of [1, 20, 50]) { const st = pill.turretStats({ speed: lv }); assert.equal(st.damage, 10); assert.ok(Math.abs(st.accel - st.speed / pill.STARTUP_S) < 1e-9); }
    assert.equal(pill.STARTUP_S, 1);
    for (const k of pill.STAT_KEYS) {
      assert.equal(pill.statValue(k, 999), pill.statValue(k, pill.STAT_MAX_LEVEL), 'plafonné');
      assert.equal(pill.statValue(k, -3), pill.statValue(k, 1));
      assert.ok(pill.TURRET_STATS[k].base + pill.TURRET_STATS[k].step * (pill.STAT_MAX_LEVEL - 1) > 0, 'toujours positif');
    }
    assert.deepEqual([pill.SHOT_RANGE, pill.RELOAD_MS, pill.TURRET_SPEED, pill.HEAD_MAX_SPEED], [8, 2000, 4, 2 * Math.PI]); // (étape 669 : la tête, fixe, deux fois plus vite)
    const top = pill.turretStats(Object.fromEntries(pill.STAT_KEYS.map((k) => [k, 50])));
    assert.ok(top.range > 12 && top.reloadMs > 1000 && top.speed < 9 && top.headMax === 2 * Math.PI, 'des maximums raisonnables ; la tête ne change pas');
    assert.equal(pill.shotDistance(1), pill.SHOT_MIN);
    assert.equal(pill.shotDistance(100), pill.SHOT_RANGE);
    assert.equal(pill.shotDistance(NaN), pill.SHOT_RANGE);
    assert.deepEqual(start.armies.find((a) => a.owner === me).stats, pill.baseLevels(), 'ma tourelle part au niveau 1');
  });

  await step('elle tire droit devant ses canons, sur le cercle de visée ; pendant la recharge (3 s), un autre tir est ignoré', async () => {
    net.send('fire', { aim: 0.5, dist: 6 });
    const shot = await expect('turret_shot');
    assert.equal(shot.owner, me);
    const d = Math.hypot(shot.tx - shot.x, shot.tz - shot.z);
    assert.ok(d <= 6.01, 'à la distance visée');
    if (d > 0.5) assert.ok(Math.abs(Math.atan2(shot.tx - shot.x, shot.tz - shot.z) - 0.5) < 0.02, 'dans l\'orientation de la tête');
    net.send('fire', { aim: 0.5 });
    await sleep(150);
    assert.ok(!got.some((q) => q.type === 'turret_shot' || q.type === 'error'), 'ignoré, sans message d\'erreur');
  });

  await step('étape 778 : au salon — donner des roues crantées à un autre joueur présent, entre deux niveaux (annoncé à tous)', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const ws = [fakeWs(), fakeWs(), fakeWs()];
    manager.createRoom(ws[0], 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(ws[1], room.code, 'Bob', undefined, 'le-grand-pillage');
    manager.joinRoom(ws[2], room.code, 'Carla', undefined, 'le-grand-pillage');
    const [pa, pb, pc] = room.sortedPlayers();
    assert.ok(manager.startGame(room, pa).ok);
    const g = room.game;
    delete g.loading;
    g.gears = { [pa.id]: 30, [pb.id]: 0, [pc.id]: 0 };
    assert.equal(manager.pillageGive(room, pa, { to: pb.id, amount: 10 }).code, 'bad_phase', 'pas pendant le niveau');
    g.cleared = true;
    for (const w of ws) w.sent.length = 0;
    assert.ok(manager.pillageGive(room, pa, { to: pb.id, amount: 10 }).ok);
    for (const w of ws) assert.ok(w.sent.some((q) => q.type === 'gears_given' && q.from === pa.id && q.to === pb.id && q.amount === 10), 'annoncé à tous');
    assert.deepEqual([g.gears[pa.id], g.gears[pb.id]], [20, 10]);
    pc.connected = false;
    assert.equal(manager.pillageGive(room, pa, { to: pc.id, amount: 5 }).code, 'bad_target', 'pas à un joueur déconnecté');
    manager.shutdown?.();
  });

  await step('étape 677 : la pause — pour tout le monde ; seuls l\'hôte et celui qui l\'a mise relancent ; à la reprise, rien n\'a bougé', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const ws = [fakeWs(), fakeWs(), fakeWs()];
    manager.createRoom(ws[0], 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(ws[1], room.code, 'Bob', undefined, 'le-grand-pillage');
    manager.joinRoom(ws[2], room.code, 'Carla', undefined, 'le-grand-pillage');
    const [pa, pb, pc] = room.sortedPlayers();
    assert.ok(manager.startGame(room, pa).ok);
    const g = room.game;
    g.loading = { ready: [], go: false };
    assert.equal(manager.pause(room, pb, Date.now()).code, 'bad_phase', 'pas pendant le chargement');
    delete g.loading;
    let t = g.levelAt + 2000;
    manager.tick(t); // (les guerriers sont en route)
    const m = g.warriors[0], before = { x: m.x, z: m.z, path: JSON.stringify(m.path), at: m.at };
    assert.ok(manager.pause(room, pb, t).ok);
    assert.equal(manager.pause(room, pa, t).code, 'paused');
    for (const w of ws) assert.ok(w.sent.some((q) => q.type === 'paused' && q.by === pb.id), 'annoncée à tous');
    const tb = g.armies.find((q) => q.owner === pb.id);
    const drv = manager.pillageDrive(room, pb, { x: tb.x + 0.5, z: tb.z, aim: 0 }, t + 100);
    assert.deepEqual([drv.ok, drv.code, drv.silent], [false, 'paused', true], 'plus de conduite');
    assert.equal(manager.pillageFire(room, pb, { aim: 0 }, t + 100).code, 'paused');
    g.gears[pb.id] = 10;
    assert.equal(manager.pillageUpgrade(room, pb, { stat: 'range' }).code, 'paused');
    const levelAt = g.levelAt;
    manager.tick(t + 30000);
    assert.equal(manager.resume(room, pc, t + 30000).code, 'not_allowed', 'ni l\'hôte, ni celui qui l\'a mise');
    for (const w of ws) w.sent.length = 0;
    assert.ok(manager.resume(room, pa, t + 30000).ok, 'l\'hôte relance');
    assert.equal(g.pause, null);
    assert.equal(g.levelAt, levelAt + 30000, 'les heures décalées de la pause');
    assert.deepEqual([m.x, m.z, JSON.stringify(m.path), m.at], [before.x, before.z, before.path, before.at + 30000], 'l\'armée n\'a pas bougé');
    for (const w of ws) assert.ok(w.sent.some((q) => q.type === 'resumed') && w.sent.some((q) => q.type === 'turrets'), 'reprise annoncée, avec la situation');
    manager.shutdown?.();
  });

  await step('au salon (à deux) : fin de partie annoncée à tous quand la dernière tourelle tombe ; « Réessayer » ; la console (niveau N) ; « Quitter la partie » ramène tout le monde au salon', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const wa = fakeWs(), wb = fakeWs();
    manager.createRoom(wa, 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(wb, room.code, 'Bob', undefined, 'le-grand-pillage');
    const [pa, pb] = room.sortedPlayers();
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(50);
    let g = spawned(room.game);
    assert.ok(g?.pillage, 'lancée');
    let t = g.levelAt + 1000;
    const kill = (owner) => { for (let k = 0; k < 80; k++) { g.pickups = []; const turret = g.armies.find((q) => q.owner === owner); if (!turret) return; Object.assign(g.warriors[0], { x: turret.x, z: turret.z, path: [], at: t, hitAt: undefined }); manager.tick(t); t += 60; } }; // (étape 683 : un guerrier sur la tourelle)
    kill(pa.id);
    assert.ok(wb.sent.some((m) => m.type === 'turret_down' && m.owner === pa.id), 'annoncé à Bob');
    assert.ok(!wa.sent.some((m) => m.type === 'game_over'), 'Bob joue encore');
    kill(pb.id);
    for (const ws of [wa, wb]) assert.ok(ws.sent.some((m) => m.type === 'game_over' && m.reason === 'defeat'), 'fin de partie pour tous');
    // (étape 664 : « Réessayer » — tout le monde repart au niveau 1, caractéristiques de départ)
    g.armies[0] && (g.armies[0].stats.range = 7);
    for (const t of Object.values(g.fallen)) t.stats.range = 7;
    wa.sent.length = wb.sent.length = 0;
    assert.ok(manager.retryGame(room, pb, t).ok);
    // (étape 733 : une partie entièrement nouvelle, relancée comme depuis le salon — game_start, l'écran de chargement)
    for (const ws of [wa, wb]) assert.ok(ws.sent.some((m) => m.type === 'game_start' && m.level === 1), 'relancée pour tous');
    assert.ok(room.game !== g && room.phase === 'playing', 'une nouvelle partie');
    g = spawned(room.game);
    t = g.levelAt + 1000;
    assert.ok(!g.over && g.level === 1 && g.armies.length === 2 && !Object.keys(g.gears).length && !Object.keys(g.fallen).length);
    for (const q of g.armies) assert.deepEqual([q.stats?.range ?? 1, q.hp], [1, q.maxHp]);
    assert.equal(manager.retryGame(room, pb, t).ok, false, 'seulement après la fin de partie');
    // (étape 664 : la console — « niveau 2 », pour le maître du salon, après la phrase d'activation)
    const res = () => wa.sent.filter((m) => m.type === 'cheat_result').pop();
    manager.cheat(room, pa, { text: 'niveau 2' }, t);
    assert.equal(res().ok, false, 'pas encore activées');
    manager.cheat(room, pa, { text: 'apeus is the best' }, t);
    assert.equal(res().ok, true);
    t += g.levelAt - t + pill.SPAWN_MS + 100; manager.tick(t); // (les ennemis sont sur le terrain — étape 712 : tous apparus)
    for (const q of g.armies) q.x += 3;
    const before = g.mines.length + g.warriors.length;
    wb.sent.length = 0;
    manager.cheat(room, pa, { text: 'niveau 2' }, t);
    assert.equal(res().ok, true);
    const ls = wb.sent.find((m) => m.type === 'level_start');
    assert.ok(ls && ls.level === 2 && ls.killed.length === before, 'les ennemis du niveau précédent détruits');
    assert.ok(wb.sent.some((m) => m.type === 'turrets' && m.warriors.length === 30), 'étape 752 : 20 guerriers et 10 pilleurs');
    for (const q of g.armies) { const z = g.starts.find((s) => s.owner === q.owner); assert.deepEqual([q.x, q.z], [z.x, z.z], 'replacées dans leur zone'); }
    manager.cheat(room, pa, { text: 'niveau 51' }, t); // (étape 738 : 50 niveaux)
    assert.equal(res().ok, false);
    manager.cheat(room, pb, { text: 'niveau 1' }, t);
    assert.equal(wb.sent.filter((m) => m.type === 'cheat_result').pop().ok, false, 'réservé au maître du salon');
    // (étape 763 : « spawn » hors du niveau test — refusé ; « niveau test » — vide, sans fin ; « spawn gunners » — au centre)
    manager.cheat(room, pa, { text: 'spawn gunners' }, t);
    assert.ok(!res().ok && /niveau test/.test(res().text), 'spawn : seulement dans le niveau test');
    manager.cheat(room, pa, { text: 'niveau test' }, t);
    assert.ok(res().ok && g.level === pill.TEST_LEVEL && !g.mines.length && !g.warriors.length && !g.obstacles.length, 'vide');
    t = g.levelAt + 100;
    for (let k = 0; k < 20; k++) manager.tick(t += 500);
    assert.ok(!g.cleared && g.clearAt == null && !g.over, 'jamais gagné');
    wb.sent.length = 0;
    manager.cheat(room, pa, { text: 'spawn gunners' }, t);
    assert.ok(res().ok);
    const gun = g.warriors[0];
    assert.deepEqual([g.warriors.length, gun.kind, gun.hp, gun.x, gun.z, gun.spawnAt], [1, 'archer', 10, 0, 0, t], 'des canonniers de 10 PV, au centre, aussitôt');
    assert.ok(wb.sent.some((m) => m.type === 'turrets' && m.warriors.length === 1), 'montrés à tous');
    manager.cheat(room, pa, { text: 'spawn MineBoss' }, t);
    assert.ok(res().ok && g.mines.some((m) => m.giant && m.x === 0 && m.z === 0), 'la casse ignorée');
    manager.cheat(room, pa, { text: 'spawn dragons' }, t);
    assert.ok(!res().ok && /inconnu/.test(res().text));
    manager.cheat(room, pa, { text: 'spawn darkGiants' }, t);
    assert.ok(res().ok && g.warriors.some((w) => w.kind === 'troll' && w.dark));
    g.warriors = []; g.mines = [];
    for (let k = 0; k < 20; k++) manager.tick(t += 500);
    assert.ok(!g.cleared && g.clearAt == null, 'plus d\'ennemis : toujours pas gagné');
    manager.cheat(room, pa, { text: 'niveau 3' }, t);
    manager.cheat(room, pa, { text: 'spawn gunners' }, t);
    assert.equal(res().ok, false, 'de retour dans un niveau classique');
    // (étape 787 : « next » — les rouages de tous les ennemis restants, puis le niveau suivant ; pas au niveau test ni au dernier)
    {
      const ga = g.gears?.[pa.id] ?? 0, gb = g.gears?.[pb.id] ?? 0;
      const due = [...g.mines, ...g.warriors].reduce((n, e) => n + pill.gearsOf(e), 0);
      assert.ok(due > 0);
      wb.sent.length = 0;
      manager.cheat(room, pa, { text: 'next' }, t);
      assert.ok(res().ok && g.level === 4 && g.gears[pa.id] === ga + due && (g.gears[pb.id] ?? 0) === gb, 'tous les rouages du niveau 3, au joueur qui tape');
      assert.ok(wb.sent.some((m) => m.type === 'level_start' && m.level === 4) && wb.sent.some((m) => m.type === 'turrets' && m.gears?.[pa.id] === ga + due), 'annoncé à tous');
      manager.cheat(room, pa, { text: 'niveau 10' }, t);
      const before10 = { a: g.gears[pa.id] ?? 0, b: g.gears[pb.id] ?? 0 };
      manager.cheat(room, pa, { text: 'next' }, t);
      assert.ok(!res().ok && g.level === 10 && /dernier/.test(res().text), 'le dernier niveau : refusé');
      manager.cheat(room, pa, { text: 'niveau 9' }, t);
      const due9 = [...g.mines, ...g.warriors].reduce((n, e) => n + pill.gearsOf(e), 0);
      manager.cheat(room, pa, { text: 'next' }, t);
      assert.ok(res().ok && g.level === 10 && g.gears[pa.id] === before10.a + due9, 'niveau 9 → 10');
      g.mines = g.mines.filter((m) => m.giant);
      const b10 = { a: g.gears[pa.id], b: g.gears[pb.id] ?? 0 };
      const r = pill.skipLevel({ ...g, level: 9, mines: g.mines, warriors: [] }, pa.id, t);
      assert.ok(r.ok);
      assert.deepEqual([g.gears[pa.id] - b10.a, (g.gears[pb.id] ?? 0) - b10.b], [50, 50], 'un boss : ses rouages à chaque joueur');
      manager.cheat(room, pa, { text: 'niveau test' }, t);
      manager.cheat(room, pa, { text: 'next' }, t);
      assert.ok(!res().ok && g.level === pill.TEST_LEVEL, 'pas dans le niveau test');
      manager.cheat(room, pa, { text: 'niveau 3' }, t);
    }
    g.over = { reason: 'defeat' };
    assert.ok(manager.closeGame(room, pb).ok);
    assert.equal(room.phase, 'lobby');
    for (const ws of [wa, wb]) assert.ok(ws.sent.some((m) => m.type === 'game_end'), 'retour au salon');
    manager.shutdown?.();
  });

  await step('étape 736 : les météorites — annoncées, puis l\'impact : 25 dégâts à toutes les tourelles de la zone', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 3131);
    pill.gotoLevel(g, 26, 0, { n: 26, warriors: 1, meteors: 2, men: 10 });
    spawned(g);
    const [ta, tb] = g.armies, gap = pill.METEOR.periodMs / 2;
    assert.equal(g.meteorNext, g.levelAt + gap, 'la première, un écart après le décompte');
    assert.ok(!pill.step(g, g.levelAt + gap - pill.METEOR.warnMs - 10).some((e) => e.type === 'meteor_warn'), 'pas encore annoncée');
    const t0 = g.levelAt + gap - pill.METEOR.warnMs;
    const warn = pill.step(g, t0).find((e) => e.type === 'meteor_warn');
    assert.ok(warn && warn.at === g.levelAt + gap && warn.r === pill.METEOR.radius && g.meteors.length === 1, 'annoncée warnMs avant son impact');
    const tgt = [ta, tb].find((t) => Math.hypot(t.x - warn.x, t.z - warn.z) <= pill.METEOR.spread + 0.01);
    assert.ok(tgt, 'elle vise une tourelle');
    assert.deepEqual(pill.armiesMessage(g, t0).meteors.map((m) => m.id), [warn.id], 'dans la situation (une reconnexion)');
    // les deux tourelles dans la zone : toutes les deux touchées
    for (const t of [ta, tb]) Object.assign(t, { x: warn.x + (t === ta ? 1 : -1), z: warn.z, hp: 100 });
    g.warriors[0].spawnAt = Infinity; // (l'armée ne se mêle de rien)
    const hit = pill.step(g, warn.at).find((e) => e.type === 'meteor_hit');
    assert.deepEqual(hit.hits.map((h) => h.hp), [75, 75]);
    assert.equal(g.meteors.length, 0);
    // hors de la zone : rien
    const w2 = pill.step(g, warn.at + gap - pill.METEOR.warnMs).find((e) => e.type === 'meteor_warn');
    assert.ok(w2 && w2.at === warn.at + gap, 'la suivante, régulièrement');
    for (const t of [ta, tb]) Object.assign(t, { x: w2.x + 20 * (t === ta ? 1 : -1), z: w2.z });
    assert.deepEqual(pill.step(g, w2.at).find((e) => e.type === 'meteor_hit').hits, []);
    // une pause : décalée ; un niveau sans météorites : plus rien
    const w3 = pill.step(g, w2.at + gap - pill.METEOR.warnMs).find((e) => e.type === 'meteor_warn');
    pill.shiftTimes(g, 5000);
    assert.equal(g.meteors[0].at, w3.at + 5000);
    pill.gotoLevel(g, 25, w3.at);
    assert.deepEqual([g.meteors.length, g.meteorNext], [0, null]);
    assert.ok(!pill.step(g, g.levelAt + 60000).some((e) => e.type === 'meteor_warn'));
  });

  await step('étape 737 : les armées obscures — 2 fois les PV, 2 fois les dégâts, 1,5 fois la vitesse ; 2 fois les roues crantées', async () => {
    const def = { n: 31, warriors: 1, darkWarriors: 1, darkWarriors50: 1, darkMines: 1, darkTurrets: 1, darkGiants: 1, men: 10 };
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 4747);
    pill.gotoLevel(g, 31, 0, def); spawned(g);
    const plain = g.warriors.find((w) => w.kind === 'infantry' && !w.dark), dark = g.warriors.find((w) => w.kind === 'infantry' && w.dark && !w.unitHp);
    const dark50 = g.warriors.find((w) => w.dark && w.unitHp), giant = g.warriors.find((w) => w.kind === 'troll'), foe = g.warriors.find((w) => w.kind === 'turret'), mine = g.mines[0];
    assert.deepEqual([plain.hp, plain.speed, dark.hp, dark.men, dark.speed], [10, pill.WARRIOR.speed, 20, 10, pill.WARRIOR.speed * 1.5]);
    assert.deepEqual([dark50.hp, dark50.men, giant.hp, giant.dark, foe.hp, mine.hp, mine.dark], [100, 20, 400, true, 100, 20, true]);
    assert.ok(Math.abs(giant.speed - pill.GIANT.speed * 1.5) < 1e-9 && Math.abs(foe.speed - pill.FOE_TURRET.speed * 1.5) < 1e-9 && Math.abs(mine.speed - pill.PILLAGER.speed * pill.MINE.speedMult * 1.5) < 1e-9);
    const msg = pill.armiesMessage(g, g.levelAt);
    assert.ok(msg.warriors.find((w) => w.id === dark.id).dark && !msg.warriors.find((w) => w.id === plain.id).dark && msg.mines[0].dark, 'annoncés obscurs (leurs couleurs)');
    assert.deepEqual([pill.gearsOf(plain), pill.gearsOf(dark), pill.gearsOf(giant), pill.gearsOf(mine)], [5, 5, 5, 5]); // (étape 761)
    // un coup d'une armée obscure : 50 (25 × 2)
    const t = g.armies[0];
    t.hp = 500;
    g.warriors = [dark]; g.mines = [];
    const now = g.levelAt + 1000;
    Object.assign(dark, { x: t.x + 3, z: t.z, path: [], at: now, hitAt: undefined });
    const hit = pill.step(g, now).find((e) => e.type === 'warrior_hit');
    assert.deepEqual([hit.dmg, t.hp], [50, 450]);
    // un tir (10) sur l'armée obscure : un soldat (2 PV) sur deux PV perdus
    const r = pill.fire(g, 'a', { aim: Math.atan2(dark.x - t.x, dark.z - t.z), dist: 3 }, now + 100);
    assert.deepEqual([dark.hp, dark.men], [10, 5]);
    assert.ok(r.ok);
    // (étape 773 : le boost de TOUTES les unités obscures — × BOOST_MULT pendant 3 s, sans saut de position ; pas les classiques)
    const g3 = pill.newGame([{ id: 'a', color: 0 }], 0, 4848);
    pill.gotoLevel(g3, 31, 0, { n: 31, warriors: 1, darkWarriors: 1, darkMines: 1, darkGiants: 1, men: 10 }); spawned(g3);
    g3.armies[0].hp = 1e9;
    const t3 = g3.levelAt + 1000, units = [...g3.warriors, ...g3.mines];
    pill.step(g3, t3);
    for (const u of units) u.boostAt = t3 + 50;
    const v = units.map((u) => u.speed), before = units.map((u) => (u.kind === 'mine' ? pill.minePos(u, t3 + 50) : zsPos(u, t3 + 50)));
    pill.step(g3, t3 + 50);
    const after = units.map((u) => (u.kind === 'mine' ? pill.minePos(u, t3 + 50) : zsPos(u, t3 + 50)));
    assert.deepEqual(units.map((u, k) => u.speed / v[k]), units.map((u) => (u.dark ? pill.BOOST_MULT : 1)), 'les obscurs, × BOOST_MULT');
    assert.ok(units.every((u, k) => Math.hypot(after[k].x - before[k].x, after[k].z - before[k].z) < 0.02), 'sans saut');
    assert.ok(pill.armiesMessage(g3, t3 + 50).mines[0].boostUntil === t3 + 3050, 'montré aux joueurs');
    pill.step(g3, t3 + 3050);
    assert.deepEqual(units.map((u, k) => u.speed / v[k]), units.map(() => 1), 'fini');
  });

  await step('étape 739 : en solo au niveau 50, 25 météorites par 30 s — mais seulement 2 visent la tourelle, les autres au hasard sur l\'île', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 6161);
    pill.gotoLevel(g, 50, 0, { n: 50, meteors: 25, men: 10 });
    g.warriors = [{ id: 9999, kind: 'infantry', men: 10, hp: 10, maxHp: 10, x: 0, z: 0, path: [], at: 0, spawnAt: Infinity, speed: 1 }]; // (le niveau continue)
    const t = g.armies[0];
    t.hp = 1e9;
    const warns = [];
    for (let now = g.levelAt; now < g.levelAt + 3 * pill.METEOR.periodMs; now += 100) warns.push(...pill.step(g, now).filter((e) => e.type === 'meteor_warn'));
    const last = warns.filter((w) => w.at > g.levelAt + 2 * pill.METEOR.periodMs && w.at <= g.levelAt + 3 * pill.METEOR.periodMs);
    const aimed = last.filter((w) => Math.hypot(w.x - t.x, w.z - t.z) <= pill.METEOR.spread + 0.01);
    assert.ok(last.length >= 24 && last.length <= 26, `toujours la même pluie (${last.length})`);
    assert.equal(aimed.length, pill.METEOR.aimed, '2 visées par période');
    const map = pill.pillageMap(g.seed, pill.levelRadius(50));
    assert.ok(last.every((w) => gen.walkableAt(map, w.x, w.z)), 'sur la terre ferme');
  });

  await step('étape 738 : le boss final — 1000 PV, il poursuit la plus proche, son séisme (35/s), sa foudre radioactive hors de sa zone', async () => {
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 5858);
    pill.gotoLevel(g, 50, 0);
    spawned(g);
    const [boss] = g.warriors, [ta, tb] = g.armies, B = pill.BOSS;
    assert.deepEqual([g.warriors.length, boss.kind, boss.boss, boss.dark, boss.size, boss.hp, g.meteorRate], [1, 'troll', true, true, 4, 1000, 25]);
    assert.ok(Math.abs(boss.speed - pill.GIANT.speed * 1.5) < 1e-9, 'la vitesse d\'un géant obscur');
    assert.ok(pill.armiesMessage(g, 0).warriors[0].boss);
    g.meteorRate = 0; g.meteorNext = null; // (les météorites : déjà vérifiées)
    // il poursuit la tourelle la plus proche
    const now = g.levelAt + 100;
    Object.assign(boss, { x: 0, z: 0, path: [], at: now, boltAt: Infinity });
    Object.assign(ta, { x: 50, z: 0 }); Object.assign(tb, { x: -60, z: 0, hp: 1000 });
    pill.step(g, now);
    assert.ok(boss.path.length && boss.path[0][0] > 0 && !boss.engaged, 'vers la plus proche');
    // dans sa zone : son séisme, 35 par seconde
    ta.hp = 1000;
    Object.assign(boss, { x: ta.x - 10, z: 0, path: [], at: now + 200 });
    pill.step(g, now + 200);
    let dmg = 0;
    for (let k = 1; k <= 5; k++) dmg += pill.step(g, now + 200 + k * 200).filter((e) => e.type === 'quake_hit' && e.target === ta.id).reduce((a, e) => a + e.dmg, 0);
    assert.deepEqual([boss.engaged, dmg, tb.hp], [true, 35, 1000]);
    // sa foudre : sur la tourelle hors de sa zone, annoncée 2 s avant, 50 par seconde pendant 7 s
    const t1 = now + 1400;
    boss.boltAt = t1;
    const bolt = pill.step(g, t1).find((e) => e.type === 'boss_bolt');
    assert.ok(bolt && bolt.x === tb.x && bolt.z === tb.z && bolt.r === B.bolt.radius && bolt.at === t1 + 2000 && bolt.until === t1 + 9000);
    assert.equal(boss.boltAt, t1 + 20000, 'toutes les 20 s');
    assert.ok(!pill.step(g, t1 + 1900).some((e) => e.type === 'bolt_hit'), 'pas avant la fin de l\'alerte');
    let bdmg = 0;
    for (let t = t1 + 2200; t <= t1 + 9600; t += 200) bdmg += pill.step(g, t).filter((e) => e.type === 'bolt_hit').reduce((a, e) => a + e.dmg * e.hits.filter((h) => h.id === tb.id).length, 0);
    assert.deepEqual([bdmg, g.bolts.length], [350, 0], '50 × 7 s');
    // plus personne hors de sa zone : pas de foudre
    Object.assign(tb, { x: ta.x, z: 5 });
    boss.boltAt = t1 + 9600;
    assert.ok(!pill.step(g, t1 + 9600).some((e) => e.type === 'boss_bolt'));
    assert.deepEqual([pill.gearsOf(boss), B.gears], [50, 50]); // (étape 758)
  });

  await step('étape 741 : un géant obscur poursuit la tourelle la plus proche (un géant classique va tout droit) ; la foudre du boss, 25 m de diamètre', async () => {
    assert.equal(pill.BOSS.bolt.radius * 2, 25);
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 7272);
    pill.gotoLevel(g, 40, 0, { n: 40, giants: 1, darkGiants: 1, men: 10 });
    spawned(g);
    const t = g.armies[0], dark = g.warriors.find((w) => w.dark), plain = g.warriors.find((w) => !w.dark);
    const now = g.levelAt + 100;
    Object.assign(t, { x: 40, z: 0 });
    Object.assign(dark, { x: -10, z: 5, path: [], at: now });
    Object.assign(plain, { x: -10, z: -5, path: [], at: now, dir: Math.PI });
    pill.step(g, now);
    const toward = (w) => { const q = w.path[0]; return q && Math.hypot(q[0] - t.x, q[1] - t.z) < Math.hypot(w.x - t.x, w.z - t.z) - 5; };
    assert.ok(toward(dark), 'l\'obscur va vers la tourelle');
    // elle se déplace : il la suit
    Object.assign(t, { x: 0, z: 45 });
    pill.step(g, now + pill.GIANT.followMs + 10);
    const q = dark.path[0], p0 = { x: dark.x, z: dark.z };
    assert.ok(q && Math.hypot(q[0] - t.x, q[1] - t.z) < Math.hypot(p0.x - t.x, p0.z - t.z) - 5, 'sa route recalculée vers elle');
    assert.ok(plain.followAt === undefined && dark.followAt !== undefined, 'le géant classique ne poursuit personne (tout droit, au hasard)');
  });

  await step('étape 743 : les couleurs des joueurs — bleu, jaune, vert, orange, cyan (ni violet comme les ennemis, ni rouge comme les alertes)', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false });
    const wa = fakeWs(), wb = fakeWs();
    manager.createRoom(wa, 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(wb, room.code, 'Bob', undefined, 'le-grand-pillage');
    const [pa, pb] = room.sortedPlayers();
    assert.deepEqual([pa.color, pb.color], [1, 2], 'les premières couleurs de la liste');
    assert.deepEqual(manager.welcome(room, pa).colors, [1, 2, 3, 5, 7], 'le salon sait lesquelles proposer');
    for (const c of [0, 4, 6, 9]) assert.equal(manager.setColor(room, pa, { color: c }).ok, false, `pas la couleur ${c}`);
    assert.equal(manager.setColor(room, pa, { color: 2 }).ok, false, 'déjà prise');
    assert.ok(manager.setColor(room, pa, { color: 7 }).ok);
    assert.equal(pa.color, 7);
    manager.shutdown?.();
    // (la Guerre des Dieux-Rois : toutes les couleurs, comme avant)
    const m2 = new RoomManager({ batchEconomy: false }), w2 = fakeWs();
    m2.createRoom(w2, 'Alice', 'guerre-des-dieux-rois');
    const r2 = [...m2.rooms.values()][0], p2 = r2.sortedPlayers()[0];
    assert.ok(m2.setColor(r2, p2, { color: 9 }).ok && !m2.welcome(r2, p2).colors);
    m2.shutdown?.();
  });

  await step('étape 734 : un compte à rebours avant l\'écran de chargement (en multijoueur comme en solo) ; l\'hôte peut l\'annuler', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false, waitLoading: true, pillageCountdownMs: 40 });
    const wa = fakeWs(), wb = fakeWs();
    manager.createRoom(wa, 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    manager.joinRoom(wb, room.code, 'Bob', undefined, 'le-grand-pillage');
    const [pa] = room.sortedPlayers();
    assert.ok(manager.startGame(room, pa).ok);
    assert.equal(room.phase, 'lobby', 'pas encore');
    for (const ws of [wa, wb]) assert.ok(ws.sent.some((m) => m.type === 'start_countdown'), 'le compte à rebours, pour tous');
    assert.ok(manager.startGame(room, pa).cancelled, 'relancer : annulé');
    assert.ok(wb.sent.some((m) => m.type === 'start_cancelled'));
    await sleep(80);
    assert.equal(room.phase, 'lobby');
    assert.ok(manager.startGame(room, pa).ok);
    await sleep(80);
    assert.equal(room.phase, 'playing');
    assert.ok(wb.sent.some((m) => m.type === 'game_start' && m.loading), 'puis l\'écran de chargement');
    manager.shutdown?.();
    // (en solo aussi)
    const solo = new RoomManager({ batchEconomy: false, solo: true, waitLoading: true, startCountdownMs: 0, pillageCountdownMs: 40 });
    const ws = fakeWs();
    solo.createRoom(ws, 'Solo', 'le-grand-pillage');
    const r2 = [...solo.rooms.values()][0];
    assert.ok(solo.startGame(r2, r2.sortedPlayers()[0]).ok);
    assert.ok(r2.phase === 'lobby' && ws.sent.some((m) => m.type === 'start_countdown'));
    await sleep(80);
    assert.equal(r2.phase, 'playing');
    solo.shutdown?.();
  });

  await step('étape 665 : en multijoueur, pas de partie seul (au moins deux joueurs) ; l\'écran de chargement, puis le départ commun', async () => {
    const { RoomManager } = require('../src/engine/rooms.js');
    const fakeWs = () => { const ws = { readyState: 1, sent: [], send(x) { ws.sent.push(JSON.parse(x)); } }; return ws; };
    const manager = new RoomManager({ batchEconomy: false, waitLoading: true, loadMinMs: 0 });
    const wa = fakeWs(), wb = fakeWs();
    manager.createRoom(wa, 'Alice', 'le-grand-pillage');
    const room = [...manager.rooms.values()][0];
    const [pa] = room.sortedPlayers();
    assert.equal(manager.startGame(room, pa).ok, false, 'seul : refusé');
    assert.equal(room.phase, 'lobby');
    manager.joinRoom(wb, room.code, 'Bob', undefined, 'le-grand-pillage');
    const pb = room.sortedPlayers()[1];
    assert.ok(manager.startGame(room, pa).ok);
    const g = room.game;
    assert.ok(wb.sent.some((m) => m.type === 'game_start' && m.loading), 'l\'écran de chargement');
    const before = JSON.stringify(g.warriors);
    manager.tick(Date.now() + 60000);
    assert.equal(JSON.stringify(g.warriors), before, 'rien ne bouge pendant le chargement');
    assert.equal(manager.pillageFire(room, pa, { aim: 0 }).ok, false);
    manager.loaded(room, pa);
    assert.ok(!g.loading.go, 'Bob charge encore');
    manager.loaded(room, pb);
    const go = wa.sent.find((m) => m.type === 'game_go');
    assert.ok(go && g.loading.go);
    assert.deepEqual([g.levelFrom, g.levelAt], [go.startAt, go.startAt + pill.LEVEL_COUNTDOWN_MS]);
    assert.ok(wb.sent.some((m) => m.type === 'turrets' && m.levelAt === g.levelAt), 'les nouvelles heures, à tous');
    manager.shutdown?.();
    // (en solo : on joue seul)
    const solo = new RoomManager({ batchEconomy: false, solo: true });
    solo.createRoom(fakeWs(), 'Solo', 'le-grand-pillage');
    const r2 = [...solo.rooms.values()][0];
    assert.ok(solo.startGame(r2, r2.sortedPlayers()[0]).ok);
    solo.shutdown?.();
  });

  await step('étape 751 : des OBSTACLES à chaque niveau (1 à 5, 10 PV) hors des zones de départ, posés avant les ennemis ; les ennemis centrés, en anneaux symétriques, plus loin des joueurs', async () => {
    const kinds = new Set();
    for (let seed = 1; seed <= 30; seed++) {
      const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, seed);
      const m = pill.pillageMap(g.seed, 75), zones = pill.startZones(m);
      assert.ok(g.obstacles.length >= pill.OBSTACLE.min && g.obstacles.length <= pill.OBSTACLE.max, `${g.obstacles.length} obstacles`);
      for (const o of g.obstacles) {
        kinds.add(o.kind);
        assert.equal(o.r, pill.OBSTACLE_KINDS[o.kind]);
        assert.deepEqual([o.hp, o.maxHp], [10, 10]);
        assert.ok(zones.every(([x, z]) => Math.hypot(o.x - x, o.z - z) >= pill.START_ZONE_R + pill.OBSTACLE.startMargin + o.r - 0.01), 'loin des départs');
      }
      for (const e of [...g.mines, ...g.warriors]) {
        assert.ok(!pill.obstacleAt(m.obstacles ? m : { ...m, obstacles: g.obstacles }, e.x, e.z, 1), 'aucun ennemi sur un obstacle');
        assert.ok(zones.every(([x, z]) => Math.hypot(e.x - x, e.z - z) >= pill.START_ZONE_R + pill.SPAWN_MARGIN - 0.01), 'loin des départs (SPAWN_MARGIN)');
      }
      assert.deepEqual(pill.armiesMessage(g, 0).obstacles.map((o) => o.id), g.obstacles.map((o) => o.id), 'annoncés à tous');
    }
    assert.ok(kinds.size === 5 && !kinds.has('arch'), `des sortes variées, sans arc de triomphe (${[...kinds]})`);
    assert.equal(pill.SPAWN_MARGIN, 12);
    // (symétrie : 7 armées sans obstacle — une au centre, six sur un anneau, à égale distance)
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 5);
    pill.gotoLevel(g, 2, 0, { n: 2, warriors: 7, men: 10, obstacles: 0 });
    const pos = g.warriors.map((w) => [w.x, w.z]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    assert.ok(Math.hypot(...pos[0]) < 0.01, 'une au centre');
    const ring = pos.slice(1).map((p) => Math.hypot(...p));
    assert.ok(ring.every((r) => Math.abs(r - ring[0]) < 0.02) && ring[0] > 5, 'les autres sur un même anneau');
    const ang = pos.slice(1).map(([x, z]) => Math.atan2(x, z)).sort((a, b) => a - b);
    for (let i = 0; i < ang.length; i++) { const d = ((ang[(i + 1) % ang.length] - ang[i]) + Math.PI * 2) % (Math.PI * 2); assert.ok(Math.abs(d - Math.PI / 3) < 0.01, 'à égale distance'); }
    // (le boss : au centre)
    const b = pill.newGame([{ id: 'a', color: 0 }], 0, 6);
    pill.gotoLevel(b, 50, 0, { n: 50, boss: 1, warriors: 4, men: 10, obstacles: 0 });
    const boss = b.warriors.find((w) => w.boss);
    assert.ok(Math.hypot(boss.x, boss.z) < 0.01, 'le boss au centre');
  });

  await step('étape 751 : un obstacle bloque les tourelles (elles glissent autour) et les tirs ; un tir le détruit (10 PV) ; les armées y rebondissent, ceux qui poursuivent le contournent', async () => {
    const g = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 57));
    g.mines = []; g.warriors = [];
    const t = g.armies[0], m = pill.pillageMap(g.seed, 75);
    const o = { id: 9, kind: 'temple', x: t.x - Math.sign(t.x) * 9, z: t.z, r: 3, yaw: 0, hp: 10, maxHp: 10 }; // (à portée : son bord à 6 m)
    g.obstacles = [o];
    m.obstacles = g.obstacles;
    // (la tourelle roule vers lui : elle s'arrête à son contact)
    let s = { x: t.x, z: t.z, vx: 0, vz: 0 };
    for (let k = 0; k < 200; k++) s = pill.stepTurret(m, s, -Math.sign(t.x), 0, 0.05);
    assert.ok(Math.hypot(s.x - o.x, s.z - o.z) >= o.r + pill.TURRET_R - 0.01, 'contre l\'obstacle, pas dedans');
    assert.equal(pill.drive(g, 'a', { x: o.x + Math.sign(t.x) * 3, z: o.z, aim: 0 }, g.levelAt + 60000).code, 'bad_position', 'le serveur refuse une tourelle dans un obstacle');
    // (un tir vers lui s'y arrête et le détruit)
    const aim = Math.atan2(o.x - t.x, o.z - t.z);
    const [ix, iz] = pill.shotImpact(m, t.x, t.z, aim, 15, 15);
    assert.ok(Math.abs(Math.hypot(ix - t.x, iz - t.z) - 15) < 0.01, 'étape 753 : le cercle de visée traverse l\'obstacle');
    const shot = pill.fire(g, 'a', { aim, dist: 9 }, g.levelAt + 1000).shot;
    assert.deepEqual(shot.hits, [{ id: 9, obstacle: true, x: o.x, z: o.z, hp: 0 }]);
    assert.equal(g.obstacles.length, 0, 'détruit');
    assert.ok(!pill.armiesMessage(g, g.levelAt + 1000).obstacles.length);
    // (une armée qui va tout droit vers un obstacle : sa route s'arrête contre lui, puis elle rebondit)
    const o2 = { id: 10, kind: 'rock', x: 0, z: 0, r: 2.1, yaw: 0, hp: 10, maxHp: 10 };
    g.obstacles = [o2];
    Object.assign(t, { x: 500, z: 500 });
    const w = { id: 77, kind: 'infantry', owner: 'enemy', men: 10, hp: 10, maxHp: 10, x: 0, z: -20, path: [], at: g.levelAt + 2000, speed: 3, dir: 0, engaged: true, spawnAt: 0 };
    g.warriors = [w];
    pill.step(g, g.levelAt + 2000);
    const [ex, ez] = w.path[0];
    assert.ok(Math.abs(ex) < 0.01 && ez < -2.1 && ez > -2.1 - 3, `arrêtée contre le rocher (${ez})`);
    assert.ok(Number.isFinite(w.bounce) && Math.abs(Math.abs(w.bounce) - Math.PI) < 0.01, 'elle repartira en arrière');
    // (une mine qui poursuit une tourelle derrière un obstacle : elle le contourne)
    Object.assign(t, { x: 0, z: 20 });
    const mine = { id: 78, kind: 'mine', owner: 'enemy', hp: 10, maxHp: 10, x: 0, z: -20, path: [], at: g.levelAt + 3000, speed: 6, spawnAt: 0 };
    g.warriors = []; g.mines = [mine]; g.obstacles = [{ ...o2, r: 5 }];
    pill.step(g, g.levelAt + 3000);
    const [gx, gz] = mine.path[0];
    assert.ok(Math.abs(gx) > 5 && Math.abs(gz) < 1, `elle passe à côté (${gx}, ${gz})`);
  });

  await step('étape 753 : de 2 à 10 obstacles, une seule statue de Guerrion ; les dégâts améliorables ; « clearing » pendant l\'attente de fin de niveau', async () => {
    assert.deepEqual([pill.OBSTACLE.min, pill.OBSTACLE.max, pill.OBSTACLE_LIMITS.statue], [2, 10, 1]);
    let most = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = pill.newGame([{ id: 'a', color: 0 }], 0, seed);
      for (const lv of [1, 20, 45]) {
        pill.gotoLevel(g, lv, 0);
        const obs = g.obstacles;
        assert.ok(obs.length >= 2 && obs.length <= 10, `${obs.length} obstacles (niveau ${lv})`);
        assert.ok(obs.filter((o) => o.kind === 'statue').length <= 1, 'une statue au plus');
        assert.ok(obs.every((o) => o.kind !== 'arch'));
        assert.equal(new Set(obs.map((o) => o.id)).size, obs.length, 'des numéros uniques');
        most = Math.max(most, obs.length);
      }
    }
    assert.ok(most >= 8, `jusqu'à 10 (vu : ${most})`);
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 3);
    pill.gotoLevel(g, 2, 0, { n: 2, warriors: 0, mines: 1, men: 10, obstacles: 4 });
    assert.equal(g.obstacles.length, 4, 'def.obstacles : le nombre imposé');
    // (les dégâts : +1 par amélioration, 10 roues — un obstacle de 30 PV perd 15 PV au niveau 6)
    const t = g.armies[0];
    g.gears = { a: 50 };
    for (let k = 0; k < 5; k++) assert.ok(pill.upgradeStat(g, 'a', { stat: 'damage' }).ok);
    assert.deepEqual([t.stats.damage, g.gears.a], [6, 0]);
    const o = { id: 5, kind: 'rock', x: t.x - Math.sign(t.x) * 8, z: t.z, r: 2.1, yaw: 0, hp: 30, maxHp: 30 };
    g.obstacles = [o];
    const shot = pill.fire(g, 'a', { aim: Math.atan2(o.x - t.x, o.z - t.z), dist: 8 }, g.levelAt + 1000).shot;
    assert.equal(shot.hits[0].hp, 15);
    // (le dernier ennemi tombé : « clearing » le temps de l'attente, puis « cleared »)
    g.obstacles = []; g.mines = []; g.warriors = [];
    assert.equal(pill.armiesMessage(g, g.levelAt + 2000).clearing, false);
    pill.step(g, g.levelAt + 2000);
    assert.equal(pill.armiesMessage(g, g.levelAt + 2000).clearing, true, 'tous vaincus : Bravo');
    pill.step(g, g.levelAt + 2000 + pill.CLEAR_DELAY_MS + 10);
    const msg = pill.armiesMessage(g, g.levelAt + 2000 + pill.CLEAR_DELAY_MS + 10);
    assert.deepEqual([msg.clearing, msg.cleared], [false, true]);
  });

  await step('étape 756 : le mitraillage, un tir à part (clic droit) qui vide toujours sa jauge ; la mine géante du niveau 10', async () => {
    // (le mitraillage : même avec une recharge plus courte que l'intervalle, chaque tir vide la jauge — plus de rafale sans fin)
    const g = spawned(pill.newGame([{ id: 'a', color: 0 }], 0, 21));
    g.mines = []; g.warriors = []; g.obstacles = [];
    const t = g.armies[0];
    t.stats = { ...t.stats, reload: pill.STAT_MAX_LEVEL };
    t.gatling = 1;
    let now = g.levelAt + 1000, n = 0;
    for (let k = 0; k < 20; k++, now += pill.GATLING.intervalMs) if (pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, now).ok) n++;
    assert.equal(n, 2, `1 s de jauge : 2 tirs (${n})`);
    assert.equal(t.gatling, 0);
    assert.equal(pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, now + 5000).code, 'no_gatling');
    assert.ok(pill.fire(g, 'a', { aim: 0, dist: 8 }, now + 5000).ok, 'le tir classique, lui, ne touche pas à la jauge');
    t.gatling = 5;
    assert.ok(pill.fire(g, 'a', { aim: 0, dist: 8 }, now + 10000).ok);
    assert.equal(t.gatling, 5, 'un tir classique ne vide pas la jauge');
    assert.ok(pill.fire(g, 'a', { aim: 0, dist: 8, gatling: true }, now + 10100).ok, 'le mitraillage n\'attend pas la recharge');
    // (la mine géante : 150 PV, 10 m de diamètre, au niveau 10)
    assert.deepEqual([pill.MINE_BOSS.hp, 2 * pill.MINE_BOSS.radius, pill.MINE_BOSS.damage], [1000, 20, undefined]); // (étape 788 : 1000 PV, plus de dégâts au contact) // (étape 762 : 20 m de diamètre)
    const b = pill.newGame([{ id: 'a', color: 0 }], 0, 9);
    pill.gotoLevel(b, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
    const m = b.mines.find((q) => q.giant);
    assert.ok(m && m.hp === 1000 && pill.armiesMessage(b, 0).mines[0].giant, 'annoncée');
    assert.deepEqual([m.x, m.z], [0, 0], 'étape 774 : au centre de l\'île');
    const tb = b.armies[0];
    m.spawnAt = 0;
    let at = b.levelAt + 100;
    pill.step(b, at); pill.step(b, at + 2500);
    assert.deepEqual([m.path.length, m.x, m.z, m.act ?? null], [0, 0, 0, null], 'étape 784 : immobile avant sa première capacité (au bout de 3 s)');
    m.nextAt = Infinity; // (plus de capacités : le contact seul)
    // (étape 788 : une tourelle à son contact — plus aucun dégât)
    Object.assign(m, { x: tb.x + 11.5, z: tb.z, path: [], at });
    tb.hp = tb.maxHp = 200;
    let ev = [];
    for (let k = 0; k < 10; k++) ev.push(...pill.step(b, at += 500));
    assert.ok(!ev.some((e) => e.type === 'mine_boom') && tb.hp === 200, 'étape 788 : son contact ne fait aucun dégât');
    assert.ok(b.mines.includes(m) && m.hp === 1000, 'ni détruite, ni abîmée');
    // (étape 784 : MINOTHOR — une capacité à la fois, tirée au hasard)
    assert.deepEqual(JSON.parse(JSON.stringify(pill.MINOTHOR)), {
      firstMs: 3000, gapMs: 1500,
      lay: { warnMs: 2000, wander: 3, chase: 2, ring: 4 },
      quake: { warnMs: 2000, ms: 5000, tickMs: 1000, range: 22, damage: 8 },
      shell: { warnMs: 1000, ms: 9000, wander: 2, chase: 3 },
      move: { speed: 15, minRun: 20, maxRun: 70, tries: 60 },
      rage: { hp: 250, speed: 1.25 },
      chain: { delayMs: 600, everyMs: 150 },
    });
    {
      const setup = (seed) => {
        const mb = pill.newGame([{ id: 'a', color: 0 }], 0, seed);
        pill.gotoLevel(mb, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
        mb.obstacles = [];
        const M = mb.mines.find((q) => q.giant), ta2 = mb.armies[0];
        M.spawnAt = 0; ta2.hp = ta2.maxHp = 5000;
        Object.assign(ta2, { x: -60, z: 0 }); // (loin : ni contact, ni onde de choc)
        const t0 = mb.levelAt + 100;
        pill.step(mb, t0);
        return { mb, M, ta2, t0 };
      };
      const force = (mb, M, act, now) => { mb.rs = 0; for (let k = 0; k < 2000; k++) { const s = mb.rs; const pick = pill.MINOTHOR_ACTS.filter((a) => !(a === 'move' && M.last === 'move')); const r = (() => { let t = (s + 0x6D2B79F5) | 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(); if (pick[Math.floor(r * pick.length)] === act) break; mb.rs = (mb.rs + 7919) | 0; } M.nextAt = now; return pill.step(mb, now); };
      // le tirage au hasard : en 40 capacités, les quatre reviennent, la même parfois deux fois d'affilée, jamais deux déplacements de suite
      {
        const { mb, M, t0 } = setup(19);
        const seq = [];
        for (let now = t0, k = 0; seq.length < 40 && k < 40000; k++, now += 50) {
          const was = M.act;
          pill.step(mb, now);
          mb.mines = mb.mines.filter((q) => q.giant);
          if (M.act && M.act !== was) seq.push(M.act);
          assert.ok(!(was && M.act && was !== M.act), 'une seule capacité à la fois');
        }
        assert.equal(seq.length, 40);
        assert.deepEqual([...new Set(seq)].sort(), ['lay', 'move', 'quake', 'shell'], 'les quatre');
        assert.ok(seq.some((a, k) => k && a === seq[k - 1]), 'la même, deux fois d\'affilée');
        assert.ok(!seq.some((a, k) => k && a === 'move' && seq[k - 1] === 'move'), 'jamais deux déplacements de suite');
      }
      // la ponte : 3 au hasard + 2 qui suivent, autour d'elle (à 14 m de son centre), d'abord leur cercle d'apparition 2 s ; elle dure 2 s
      {
        const { mb, M, t0 } = setup(19);
        const at = t0 + 3000;
        let evs = force(mb, M, 'lay', at);
        assert.equal(M.act, 'lay');
        const born = mb.mines.filter((q) => q.spawned);
        assert.deepEqual([born.length, born.filter((q) => q.straight).length, born.filter((q) => !q.straight).length, evs.filter((e) => e.type === 'mine_laid').length], [5, 3, 2, 5], 'la ponte : 3 + 2');
        assert.ok(born.every((q) => q.spawnAt === at + 2000 && Math.abs(Math.hypot(q.x - M.x, q.z - M.z) - (pill.MINE_BOSS.radius + 4)) < 0.05 && pill.gearsOf(q) === 0), 'autour d\'elle, dans 2 s, sans rouages');
        assert.equal(pill.armiesMessage(mb, at).mines.filter((q) => q.spawnAt === at + 2000).length, 5, 'annoncées aux joueurs (leurs cercles rouges)');
        pill.step(mb, at + 1000);
        assert.ok(born.filter((q) => !q.straight).every((q) => !q.path.length), 'pas encore là');
        pill.step(mb, at + 2000);
        assert.ok(born.filter((q) => !q.straight).every((q) => q.path.length), 'puis elles suivent la tourelle');
        assert.deepEqual([M.act, M.nextAt], [null, at + 3500], 'finie : la suivante 1,5 s plus tard');
      }
      // l'onde de choc : annoncée (cercle de 22 m) 2 s, puis le séisme 5 s — 8 PV par seconde dans sa zone (40 en tout)
      {
        const { mb, M, ta2, t0 } = setup(19);
        const at = t0 + 3000;
        const evs = force(mb, M, 'quake', at);
        const warn = evs.find((e) => e.type === 'boss_quake_warn');
        assert.deepEqual([warn?.r, warn?.at, warn?.until, pill.armiesMessage(mb, at).mines[0].quakeHitAt, pill.armiesMessage(mb, at).mines[0].quakeUntil], [22, at + 2000, at + 7000, at + 2000, at + 7000]);
        Object.assign(ta2, { x: M.x - 20, z: M.z });
        const hits = [];
        for (let now = at + 100; now <= at + 9000; now += 100) for (const e of pill.step(mb, now)) if (e.type === 'boss_quake') hits.push([e.tick, e.hits.map((h) => h.hp)[0]]);
        assert.deepEqual(hits, [[1, 4992], [2, 4984], [3, 4976], [4, 4968], [5, 4960]], 'touchée à 20 m, 5 fois');
        assert.ok(M.act !== 'quake' && M.quakeHitAt == null, 'fini');
      }
      // la carapace : annoncée 1 s, active 9 s — les tirs ricochent ; rien d'autre pendant ce temps
      {
        const { mb, M, ta2, t0 } = setup(19);
        const at = t0 + 3000;
        const evs = force(mb, M, 'shell', at);
        assert.deepEqual(evs.filter((e) => e.type === 'boss_shell').map((e) => [e.from, e.until]), [[at + 1000, at + 10000]]);
        const laid = mb.mines.filter((q) => q.spawned);
        assert.deepEqual([laid.length, laid.filter((q) => q.straight).length, laid.filter((q) => !q.straight).length, laid.every((q) => q.spawnAt === at + 2000)], [5, 2, 3, true], 'étape 788 : pendant sa carapace, il pond — 2 au hasard, 3 qui suivent');
        mb.mines = [M];
        Object.assign(ta2, { x: M.x - 13, z: M.z });
        for (let now = at + 100; now < at + 10000; now += 100) { pill.step(mb, now); assert.equal(M.act, 'shell', 'pas d\'autre capacité pendant la carapace'); }
        let sh = pill.fire(mb, 'a', { aim: Math.PI / 2, dist: 8 }, at + 5000).shot;
        assert.deepEqual([sh.hits[0].hp, sh.hits[0].shelled, M.hp], [1000, true, 1000], 'pendant la carapace : aucun dégât');
        sh = pill.fire(mb, 'a', { aim: Math.PI / 2, dist: 8 }, at + 10100).shot;
        assert.deepEqual([sh.hits[0].hp, sh.hits[0].shelled], [990, undefined], 'après : les dégâts');
      }
      // le déplacement : vite (15 m/s), loin du joueur ; elle n'attaque pas en route ; arrivée, elle s'arrête
      {
        const { mb, M, ta2, t0 } = setup(19);
        Object.assign(ta2, { x: -40, z: 0 });
        const at = t0 + 3000;
        force(mb, M, 'move', at);
        assert.equal(M.act, 'move');
        const [gx, gz] = M.path[0], run = Math.hypot(gx, gz);
        assert.ok(run >= 20 && run <= 70 && M.speed === 15, 'de 20 à 70 m, à 15 m/s');
        assert.ok(Math.hypot(gx - ta2.x, gz - ta2.z) > 40 + 10, 'elle s\'éloigne du joueur');
        const end = M.actUntil;
        assert.ok(Math.abs(end - (at + (run / 15) * 1000)) < 1);
        for (let now = at + 100; now < end; now += 100) { pill.step(mb, now); assert.equal(M.act, 'move'); }
        pill.step(mb, end + 1);
        assert.deepEqual([M.act, M.x, M.z, M.path.length, M.last], [null, gx, gz, 0, 'move'], 'arrivée');
      }
      // la rage : à 250 PV ou moins, la pause 1,25 fois plus courte (1,2 s)
      {
        const { mb, M, t0 } = setup(19);
        M.hp = 250;
        const at = t0 + 3000;
        force(mb, M, 'shell', at);
        pill.step(mb, at + 10000);
        assert.deepEqual([M.act, M.nextAt], [null, at + 11200], 'la rage');
      }
    }
    { // (une mine qui suit : elle va vers la tourelle)
      const c = { id: 7777, kind: 'mine', spawned: true, owner: 'enemy', hp: 10, maxHp: 10, x: 14, z: 0, path: [], at, speed: pill.PILLAGER.speed * pill.MINE.speedMult, spawnAt: 0 };
      b.mines = [m, c]; m.nextAt = Infinity;
      const cl = Math.hypot(c.x, c.z) || 1; Object.assign(tb, { x: Math.round((-c.x / cl) * 15 * 100) / 100, z: Math.round((-c.z / cl) * 15 * 100) / 100 }); // (de l'autre côté de la géante, sur l'île)
      pill.step(b, at += 400);
      assert.ok(c.path.length && Math.hypot(c.path[c.path.length - 1][0] - tb.x, c.path[c.path.length - 1][1] - tb.z) < 2, 'elle la suit');
    }
    m.hp = 500;
    // (un tir la touche à 5 m de son centre ; 150 roues quand elle tombe)
    Object.assign(tb, { x: m.x - 12, z: m.z });
    b.mines = [m];
    const shot = pill.fire(b, 'a', { aim: Math.PI / 2, dist: 8 }, at + 100).shot;
    assert.deepEqual(shot.hits.map((h) => [h.id, h.hp]), [[m.id, 490]]);
    assert.equal(pill.gearsOf(m), 50);
  });

  await step('étape 786 : la dernière unité — seule 30 s, elle poursuit les joueurs (les boss non compris)', async () => {
    assert.deepEqual({ ...pill.LONE }, { ms: 30000, followMs: 500 });
    const g = pill.newGame([{ id: 'a', color: 0 }], 0, 21);
    pill.gotoLevel(g, 1, 0, { n: 1, warriors: 2, men: 10, obstacles: 0 });
    g.obstacles = [];
    const [ta] = g.armies;
    ta.hp = ta.maxHp = 5000;
    for (const w of g.warriors) w.spawnAt = 0;
    const t0 = g.levelAt + 100;
    pill.step(g, t0);
    g.warriors.pop(); // (il n'en reste qu'un)
    const w = g.warriors[0];
    Object.assign(w, { x: Math.round(ta.x * 0.3 * 100) / 100, z: Math.round(ta.z * 0.3 * 100) / 100, path: [], at: t0 }); // (vers le centre de l'île)
    pill.step(g, t0 + 100);
    for (let now = t0 + 200; now < t0 + 100 + 30000; now += 500) pill.step(g, now);
    assert.ok(!w.hunt, 'pas avant 30 s');
    pill.step(g, t0 + 100 + 30000);
    assert.ok(w.hunt, 'seule depuis 30 s : elle poursuit');
    Object.assign(w, { x: Math.round(ta.x * 0.3 * 100) / 100, z: Math.round(ta.z * 0.3 * 100) / 100, path: [], at: t0 + 100 + 30000, engaged: false }); // (loin d'elle à nouveau)
    const d0 = Math.hypot(w.x - ta.x, w.z - ta.z);
    pill.step(g, t0 + 100 + 30100); // (sa route, vers la tourelle)
    const q = zsPos(w, t0 + 100 + 31100);
    assert.ok(Math.hypot(q.x - ta.x, q.z - ta.z) < d0 - 1, 'elle se rapproche de la tourelle');
    // (deux ennemis : personne ne poursuit, le compte repart)
    const h = pill.newGame([{ id: 'a', color: 0 }], 0, 22);
    pill.gotoLevel(h, 1, 0, { n: 1, warriors: 2, men: 10, obstacles: 0 });
    for (const q of h.warriors) q.spawnAt = 0;
    for (let now = h.levelAt + 100; now < h.levelAt + 40000; now += 500) pill.step(h, now);
    assert.ok(h.warriors.every((q) => !q.hunt) && h.loneSince == null, 'deux : chacun au hasard');
    // (Minothor ne compte pas : une mine pondue seule avec lui, au bout de 30 s, poursuit)
    const b = pill.newGame([{ id: 'a', color: 0 }], 0, 23);
    pill.gotoLevel(b, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
    b.obstacles = [];
    const M = b.mines.find((q) => q.giant);
    M.spawnAt = 0; M.nextAt = Infinity;
    b.armies[0].hp = b.armies[0].maxHp = 5000;
    Object.assign(b.armies[0], { x: -60, z: 0 });
    const c = { id: 8888, kind: 'mine', straight: true, spawned: true, owner: 'enemy', hp: 10, maxHp: 10, x: 30, z: 0, path: [], at: b.levelAt, speed: pill.PILLAGER.speed * pill.MINE.speedMult, spawnAt: 0 };
    b.mines.push(c);
    for (let now = b.levelAt + 100; now <= b.levelAt + 100 + 30000; now += 500) pill.step(b, now);
    assert.ok(c.hunt && c.followAt != null, 'la mine, seule avec le boss, poursuit');
  });

  await step('étape 758 : un boss détruit — 50 roues à chaque joueur ; le niveau 10, la mine géante seule', async () => {
    assert.deepEqual({ ...pill.LEVELS[9] }, { n: 10, bossMines: 15, mines: 15, mineBoss: 1, men: 10 }); // (étape 788 : 15 mines au hasard, 15 qui suivent, Minothor)
    const lv = pill.newGame([{ id: 'a', color: 0 }], 0, 13);
    pill.gotoLevel(lv, 10, 0);
    const boss = lv.mines.find((m) => m.giant), wand = lv.mines.filter((m) => m.straight), chas = lv.mines.filter((m) => !m.giant && !m.straight);
    assert.deepEqual([!!boss, wand.length, chas.length, lv.warriors.length, boss.x, boss.z], [true, 15, 15, 0, 0, 0], 'étape 788 : 15 + 15 + le boss, au centre');
    assert.ok(Math.max(...wand.map((m) => m.spawnAt)) < Math.min(...chas.map((m) => m.spawnAt)) && Math.max(...chas.map((m) => m.spawnAt)) < boss.spawnAt, 'dans cet ordre : au hasard, puis qui suivent, puis le boss');
    // (étape 788 : Minothor tombé — les mines explosent l'une après l'autre, puis le niveau est gagné)
    {
      const ch = pill.newGame([{ id: 'a', color: 0 }], 0, 14);
      pill.gotoLevel(ch, 10, 0);
      ch.obstacles = [];
      const M = ch.mines.find((q) => q.giant), [tc] = ch.armies, aim = 0.4, t = ch.levelAt + 30000;
      for (const q of ch.mines) q.spawnAt = Math.min(q.spawnAt, t - 1);
      ch.mines.at(-2).spawnAt = t + 99999; // (une pas encore apparue : elle disparaît aussitôt)
      tc.hp = tc.maxHp = 1e6;
      M.nextAt = Infinity;
      Object.assign(M, { spawnAt: 0, hp: 1, x: Math.round((tc.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((tc.z + Math.cos(aim) * 8) * 100) / 100, path: [], at: t });
      for (const q of ch.mines) if (!q.giant) Object.assign(q, { x: q.x * 0.5 + 0, z: q.z * 0.5, path: [], at: t }); // (loin de la tourelle)
      const left = ch.mines.length - 2;
      pill.fire(ch, 'a', { aim, dist: 8 }, t);
      assert.ok(!ch.mines.includes(M) && ch.chain, 'le boss tombé : la chaîne commence');
      const booms = [];
      for (let now = t + 50; now <= t + 600 + 150 * left + 200; now += 50) {
        for (const e of pill.step(ch, now)) if (e.type === 'mine_boom') { booms.push([e.chain, now, e.hits.length]); }
        if (now < t + 600 + 150 * (left - 1)) assert.ok(!ch.cleared && ch.clearAt == null, 'pas gagné avant la dernière');
      }
      assert.equal(booms.length, left, 'chacune explose');
      assert.ok(booms.every((b, k) => b[0] && b[2] === 0 && (k === 0 || b[1] > booms[k - 1][1])), 'l\'une après l\'autre, sans toucher personne');
      assert.ok(!ch.mines.length && ch.clearAt != null, 'la dernière tombée : le niveau est gagné');
    }
    // (étape 788 : les mines pondues peuvent lâcher des bonus — leur tirage, comme les autres ennemis)
    {
      const dr = pill.newGame([{ id: 'a', color: 0 }], 0, 15);
      pill.gotoLevel(dr, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
      const M = dr.mines.find((q) => q.giant);
      M.spawnAt = 0;
      Object.assign(dr.armies[0], { x: -60, z: 0 });
      let laid = 0, withDrop = 0;
      for (let now = dr.levelAt + 100, k = 0; k < 6000; k++, now += 50) {
        pill.step(dr, now);
        for (const q of dr.mines) if (q.spawned && !q.counted) { q.counted = true; laid++; if (q.drop) withDrop++; }
        dr.mines = dr.mines.filter((q) => q.giant);
      }
      assert.ok(laid > 30 && withDrop > 0, `des bonus possibles (${withDrop} sur ${laid})`);
    }
    const g = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }], 0, 12);
    pill.gotoLevel(g, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
    g.obstacles = [];
    const m = g.mines.find((q) => q.giant), [ta] = g.armies, aim = 0.4, at = g.levelAt + 100;
    g.mines = [m]; g.gears = { a: 3 };
    Object.assign(m, { spawnAt: 0, hp: 1, x: Math.round((ta.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((ta.z + Math.cos(aim) * 8) * 100) / 100, path: [], at });
    const shot = pill.fire(g, 'a', { aim, dist: 8 }, at).shot;
    assert.deepEqual([shot.gain, shot.gears, shot.allGears, g.gears], [50, 53, { a: 53, b: 50 }, { a: 53, b: 50 }]);
    { // (étape 789 : chaque joueur reçoit les 50 rouages du boss — même celui dont la tourelle est détruite, même sans rouages avant)
      const g3 = pill.newGame([{ id: 'a', color: 0 }, { id: 'b', color: 1 }, { id: 'c', color: 2 }], 0, 12);
      pill.gotoLevel(g3, 10, 0, { n: 10, mineBoss: 1, obstacles: 0 });
      g3.obstacles = [];
      const m3 = g3.mines.find((q) => q.giant), ta3 = g3.armies.find((t) => t.owner === 'a'), tc3 = g3.armies.find((t) => t.owner === 'c');
      g3.armies = g3.armies.filter((t) => t !== tc3); g3.fallen = { c: tc3 }; // (la tourelle de c, détruite)
      g3.mines = [m3]; g3.gears = {};
      Object.assign(m3, { spawnAt: 0, hp: 1, x: Math.round((ta3.x + Math.sin(aim) * 8) * 100) / 100, z: Math.round((ta3.z + Math.cos(aim) * 8) * 100) / 100, path: [], at });
      const s3 = pill.fire(g3, 'a', { aim, dist: 8 }, at).shot;
      assert.deepEqual(g3.gears, { a: 50, b: 50, c: 50 }, '50 rouages chacun, peu importe le tireur');
      assert.deepEqual(s3.allGears, { a: 50, b: 50, c: 50 });
    }
  });

  net.close?.();
  console.log(`grand-pillage : ${n} vérifications`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
