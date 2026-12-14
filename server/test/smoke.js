'use strict';

// Test de bout en bout du lobby : lance un vrai serveur sur un port de test,
// puis simule plusieurs joueurs. Usage :  node test/smoke.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const maze = require('../src/engine/maze.js');
const { spawn } = require('node:child_process');
const path = require('node:path');
const WebSocket = require('ws');

const PORT = 3100;
const URL = `ws://127.0.0.1:${PORT}/ws`;
const ORIGIN = 'https://geecher.com';

class Client {
  constructor(origin = ORIGIN) {
    this.queue = [];
    this.waiters = [];
    this.closeCode = null;
    this.ws = new WebSocket(URL, { headers: { Origin: origin } });
    this.ws.on('message', (data) => this.#receive(JSON.parse(data.toString())));
    this.ws.on('close', (code) => { this.closeCode = code; });
    this.ws.on('error', () => {});
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('unexpected-response', (_req, res) => reject(new Error('HTTP ' + res.statusCode)));
      this.ws.once('error', reject);
    });
  }

  send(obj) { this.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); }

  #receive(msg) {
    const i = this.waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) {
      const [w] = this.waiters.splice(i, 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    } else {
      this.queue.push(msg);
    }
  }

  /** Attend un message d'un type donné (ou le récupère s'il est déjà arrivé). */
  expect(type, ms = 2000) {
    const i = this.queue.findIndex((m) => m.type === type);
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout en attendant "${type}"`)), ms);
      this.waiters.push({ type, resolve, timer });
    });
  }

  /** Vérifie qu'aucun message de ce type n'arrive pendant un court délai. */
  async expectNone(type, ms = 300) {
    await sleep(ms);
    assert.equal(this.queue.some((m) => m.type === type), false, `message inattendu "${type}"`);
  }

  closed(ms = 2000) {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve(this.closeCode);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('La socket ne s\'est pas fermée')), ms);
      this.ws.once('close', (code) => { clearTimeout(timer); resolve(code); });
    });
  }

  close() { this.ws.close(); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Retire et renvoie tous les snapshots déjà reçus par un client. */
function drain(c) {
  const out = [];
  let i;
  while ((i = c.queue.findIndex((m) => m.type === 'snapshot')) >= 0) out.push(c.queue.splice(i, 1)[0]);
  return out;
}

/** Dernière position connue d'un joueur chez c, après un court délai. */
async function lastSeen(c, id, ms = 150) {
  await sleep(ms);
  return drain(c).at(-1)?.p.find((e) => e[0] === id) ?? null;
}

async function connect(origin) {
  const c = new Client(origin);
  await c.open();
  return c;
}

let passed = 0;
async function step(name, fn) {
  await fn();
  passed++;
  console.log('  ok  ' + name);
}

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), GRACE_MS: '400', EMPTY_TTL_MS: '600', START_COUNTDOWN_MS: '0', WAIT_LOADING: '0' }, // (étape 182 : sans compte à rebours ni écran de chargement)
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (d.toString().includes('en écoute')) resolve(); });
    server.on('exit', (code) => reject(new Error('Le serveur s\'est arrêté (code ' + code + ')')));
    setTimeout(() => reject(new Error('Le serveur ne démarre pas')), 5000);
  });

  const clients = [];
  const track = async (origin) => { const c = await connect(origin); clients.push(c); return c; };

  try {
    let startMsg = null, A = null, B = null; // graine reçue, points de départ d'Alice et de Bob
    let code, alice, bob, carol, dave, aliceId, bobId, bobToken, carolId;

    await step('une origine étrangère est refusée', async () => {
      await assert.rejects(connect('https://evil.example'), /403/);
    });

    await step('création de salon : code valide, hôte, pseudo', async () => {
      alice = await track();
      alice.send({ type: 'create_room', name: 'Alice' });
      const w = await alice.expect('welcome');
      assert.match(w.code, /^[A-HJKMNP-Z2-9]{8}$/);
      assert.equal(w.hostId, w.playerId);
      assert.equal(w.players.length, 1);
      assert.equal(w.players[0].name, 'Alice');
      assert.equal(w.phase, 'lobby');
      assert.match(w.token, /^[a-f0-9]{48}$/);
      code = w.code;
      aliceId = w.playerId;
    });

    await step('un invité rejoint (code en minuscules accepté) et l\'hôte est prévenu', async () => {
      bob = await track();
      bob.send({ type: 'join_room', code: code.toLowerCase(), name: 'Bob' });
      const w = await bob.expect('welcome');
      assert.equal(w.players.length, 2);
      assert.equal(w.hostId, aliceId);
      bobId = w.playerId;
      bobToken = w.token;
      const joined = await alice.expect('player_joined');
      assert.equal(joined.player.name, 'Bob');
    });

    await step('pseudo en double : un suffixe est ajouté', async () => {
      carol = await track();
      carol.send({ type: 'join_room', code, name: 'alice' });
      const w = await carol.expect('welcome');
      const me = w.players.find((p) => p.id === w.playerId);
      assert.equal(me.name, 'alice 2');
      carolId = w.playerId;
    });

    await step('sans pseudo : un pseudo aléatoire est généré', async () => {
      dave = await track();
      dave.send({ type: 'join_room', code });
      const w = await dave.expect('welcome');
      const me = w.players.find((p) => p.id === w.playerId);
      assert.match(me.name, /^Joueur-\d{4}$/);
      assert.equal(w.players.length, 4);
    });

    await step('salon complet : le 5e joueur est refusé', async () => {
      const eve = await track();
      eve.send({ type: 'join_room', code, name: 'Eve' });
      assert.equal((await eve.expect('error')).code, 'room_full');
    });

    await step('code inconnu et code mal formé', async () => {
      const x = await track();
      x.send({ type: 'join_room', code: 'ZZZZZZZZ', name: 'X' });
      assert.equal((await x.expect('error')).code, 'room_not_found');
      x.send({ type: 'join_room', code: 'abc' });
      assert.equal((await x.expect('error')).code, 'bad_code');
    });

    await step('pseudo invalide refusé', async () => {
      const x = await track();
      x.send({ type: 'create_room', name: '<script>alert(1)</script>' });
      assert.equal((await x.expect('error')).code, 'bad_name');
      x.send({ type: 'create_room', name: 'A' });
      assert.equal((await x.expect('error')).code, 'bad_name');
    });

    await step('changement de pseudo diffusé à tous', async () => {
      bob.send({ type: 'set_name', name: 'Robert' });
      const msg = await alice.expect('player_renamed');
      assert.deepEqual([msg.playerId, msg.name], [bobId, 'Robert']);
    });

    await step('seul l\'hôte peut lancer la partie', async () => {
      bob.send({ type: 'start_game' });
      assert.equal((await bob.expect('error')).code, 'not_host');
    });

    await step('lancement : tous reçoivent game_start avec leur spawn', async () => {
      alice.send({ type: 'start_game' });
      for (const c of [alice, bob, carol, dave]) {
        const g = await c.expect('game_start');
        assert.equal(Object.keys(g.spawns).length, 4);
        assert.equal(g.spawns[aliceId], 1);
        assert.ok(g.startAt > g.serverTime);
        assert.ok(Number.isInteger(g.seed) && g.seed > 0);
        startMsg ??= g;
        assert.equal(g.seed, startMsg.seed, 'tous les joueurs reçoivent la même graine');
      }
      const pos = maze.levelPositions(maze.generateLevel(startMsg.seed));
      A = pos.spawns[0]; B = pos.spawns[1];
    });

    await step('rejoindre une partie en cours est refusé sans token', async () => {
      const x = await track();
      x.send({ type: 'join_room', code, name: 'Retard' });
      assert.equal((await x.expect('error')).code, 'in_progress');
    });

    await step('reconnexion pendant la partie avec le token : même identité', async () => {
      bob.close();
      const status = await alice.expect('player_status');
      assert.deepEqual([status.playerId, status.connected], [bobId, false]);

      const bob2 = await track();
      bob2.send({ type: 'join_room', code, token: bobToken });
      const w = await bob2.expect('welcome');
      assert.equal(w.playerId, bobId);
      assert.equal(w.phase, 'playing');
      assert.ok(w.game && w.game.startAt);
      const back = await alice.expect('player_status');
      assert.deepEqual([back.playerId, back.connected], [bobId, true]);
      bob = bob2;
    });

    const r2 = (v) => Math.round(v * 100) / 100;

    await step('positions : un joueur bouge, les AUTRES reçoivent un snapshot (pas lui)', async () => {
      alice.send({ type: 'state', x: A.x + 1.234, y: 0.01, z: A.z + 2.5, yaw: 0.5 });
      const snap = await bob.expect('snapshot');
      const mine = snap.p.find((e) => e[0] === aliceId);
      assert.deepEqual(mine.slice(1), [r2(A.x + 1.234), 0.01, r2(A.z + 2.5), 0.5]);
      assert.equal(snap.p.some((e) => e[0] === bobId), false);
      assert.ok(Math.abs(snap.t - Date.now()) < 2000);
      await alice.expectNone('snapshot', 200);
    });

    await step('positions : plusieurs joueurs, chacun voit tous les autres', async () => {
      bob.send({ type: 'state', x: B.x - 3, y: 0, z: B.z + 3, yaw: -1 });
      const snap = await alice.expect('snapshot');
      assert.ok(snap.p.some((e) => e[0] === bobId && e[1] === r2(B.x - 3)));
    });

    await step('positions : téléportation, NaN, hors limites refusés', async () => {
      drain(bob);
      alice.send({ type: 'state', x: A.x + 1.5, y: 0, z: A.z + 2.5, yaw: 0 });
      assert.equal((await lastSeen(bob, aliceId))[1], r2(A.x + 1.5));
      alice.send({ type: 'state', x: 30, y: 0, z: 30, yaw: 0 }); // 60 m d'un coup
      alice.send({ type: 'state', x: 'a', y: 0, z: 0, yaw: 0 });
      alice.send({ type: 'state', x: A.x + 1.5, y: 0, z: A.z + 2.5 }); // yaw manquant
      alice.send({ type: 'state', x: 500, y: 0, z: 0, yaw: 0 });
      alice.send({ type: 'state', x: A.x + 1.5, y: 99, z: A.z + 2.5, yaw: 0 });
      assert.equal(await lastSeen(bob, aliceId, 250), null);
      await alice.expectNone('error', 50);
      await sleep(200);
      alice.send({ type: 'state', x: A.x + 2, y: 0, z: A.z + 2.5, yaw: 0 }); // un petit pas normal reste accepté
      assert.equal((await lastSeen(bob, aliceId))[1], r2(A.x + 2));
    });

    await step('positions : le yaw est ramené entre -π et π', async () => {
      await sleep(150);
      alice.send({ type: 'state', x: A.x + 2, y: 0, z: A.z + 2.5, yaw: 7 });
      const yaw = (await lastSeen(bob, aliceId))[4];
      assert.ok(Math.abs(yaw - (7 - 2 * Math.PI)) < 0.002, String(yaw));
    });

    await step('positions : la course (6 m/s) passe, 20 m/s est bloqué', async () => {
      await sleep(300);
      drain(bob);
      let x = A.x + 2;
      for (let i = 0; i < 20; i++) { // 1 s à 6 m/s, un message toutes les 50 ms
        x += 0.3;
        alice.send({ type: 'state', x, y: 0, z: A.z + 2.5, yaw: 0 });
        await sleep(50);
      }
      const run = await lastSeen(bob, aliceId);
      assert.ok(run[1] > x - 0.5, `course refusée : ${run[1]} au lieu de ${x}`);

      const startX = run[1]; // vitesse folle : 1 m toutes les 50 ms = 20 m/s, pendant 2 s
      for (let i = 0; i < 40; i++) { x += 1; alice.send({ type: 'state', x: Math.min(x, 44), y: 0, z: A.z + 2.5, yaw: 0 }); await sleep(50); }
      const end = (await lastSeen(bob, aliceId))[1];
      assert.ok(end - startX < 9 * 2 + 4 + 1, `avancée de ${end - startX} m en 2 s`);
    });

    await step('fin de partie : retour au lobby', async () => {
      alice.send({ type: 'end_game' });
      for (const c of [alice, bob, carol, dave]) await c.expect('game_end');
      drain(bob);
      alice.send({ type: 'state', x: A.x, y: 0, z: A.z, yaw: 0 });
      await bob.expectNone('snapshot', 250);
    });

    await step('une 2e socket avec le même token remplace la première', async () => {
      const bob3 = await track();
      bob3.send({ type: 'join_room', code, token: bobToken });
      await bob3.expect('welcome');
      assert.equal(await bob.closed(), 4000);
      const status = await alice.expect('player_status');
      assert.deepEqual([status.playerId, status.connected], [bobId, true]);
      await alice.expectNone('player_left');
      bob = bob3;
    });

    await step('déconnexion au-delà de la grâce : le joueur est retiré', async () => {
      carol.close();
      assert.equal((await alice.expect('player_status')).connected, false);
      const left = await alice.expect('player_left', 2000);
      assert.equal(left.playerId, carolId);
    });

    await step('l\'hôte part : le plus ancien devient hôte', async () => {
      alice.send({ type: 'leave' });
      assert.equal(await alice.closed(), 1000);
      const host = await bob.expect('host_changed');
      assert.equal(host.hostId, bobId);
    });

    await step('messages invalides : JSON, type inconnu, binaire', async () => {
      const x = await track();
      x.send('{pas du json');
      assert.equal((await x.expect('error')).code, 'bad_message');
      x.send({ type: 'hack' });
      assert.equal((await x.expect('error')).code, 'bad_message');
      x.send({ type: 'start_game' });
      assert.equal((await x.expect('error')).code, 'not_in_room');
      x.ws.send(Buffer.from([1, 2, 3]));
      assert.equal((await x.expect('error')).code, 'bad_message');
    });

    await step('jeux : type de jeu inconnu refusé, salons "labyrinthe" par défaut, salon "abondance" sans monde 3D', async () => {
      const bad = await track();
      bad.send({ type: 'create_room', game: 'nimportequoi' });
      assert.equal((await bad.expect('error')).code, 'bad_game');
      bad.send({ type: 'create_room', game: 42 });
      assert.equal((await bad.expect('error')).code, 'bad_game');

      const m1 = await track();
      m1.send({ type: 'create_room', name: 'Mona', game: 'abondance' });
      const w = await m1.expect('welcome');
      assert.equal(w.gameId, 'guerre-des-dieux-rois', 'étape 650 : l\'ancien nom « abondance » ouvre la Guerre des Dieux-Rois');
      assert.equal(w.maxPlayers, 6, 'Abondance : 6 joueurs');

      const defaultRoom = await track(); // sans précision : labyrinthe (anciens navigateurs)
      defaultRoom.send({ type: 'create_room', name: 'Vieux' });
      assert.equal((await defaultRoom.expect('welcome')).gameId, 'labyrinthe');

      // Le code d'un salon "abondance" n'ouvre pas la page du labyrinthe, et inversement
      const wrong = await track();
      wrong.send({ type: 'join_room', code: w.code, game: 'labyrinthe', name: 'Intrus' });
      assert.equal((await wrong.expect('error')).code, 'room_not_found');

      const m2 = await track();
      m2.send({ type: 'join_room', code: w.code, game: 'abondance', name: 'Max' });
      const w2 = await m2.expect('welcome');
      assert.equal(w2.gameId, 'guerre-des-dieux-rois');
      await m1.expect('player_joined');

      // Démarrage : pas de graine, pas de position, pas de snapshot
      m1.send({ type: 'start_game' });
      const g1 = await m1.expect('game_start');
      await m2.expect('game_start');
      assert.equal(g1.seed, undefined);
      assert.equal(Object.keys(g1.spawns).length, 2);
      m1.send({ type: 'state', x: 0, y: 0, z: 0, yaw: 0 });
      m2.send({ type: 'state', x: 0, y: 0, z: 0, yaw: 0 });
      await m2.expectNone('snapshot', 250);
      await m1.expectNone('error', 50);

      m1.send({ type: 'end_game' });
      const end = await m2.expect('game_end');
      assert.equal(end.reason, 'host');
      m1.send({ type: 'leave' }); m2.send({ type: 'leave' }); wrong.close(); bad.close(); defaultRoom.send({ type: 'leave' });
    });

    await step('message trop gros : connexion coupée (1009)', async () => {
      const x = await track();
      x.send({ type: 'create_room', name: 'x'.repeat(2000) });
      assert.equal(await x.closed(), 1009);
    });

    await step('trop de messages : rate_limited', async () => {
      const x = await track();
      for (let i = 0; i < 80; i++) x.send({ type: 'start_game' });
      // Les 30 premiers messages sont traités (erreur not_in_room), les suivants sont bloqués
      const codes = [];
      for (let i = 0; i < 31; i++) codes.push((await x.expect('error')).code);
      assert.equal(codes.filter((c) => c === 'not_in_room').length, 30);
      assert.equal(codes.at(-1), 'rate_limited');
    });

    await step('salon vide supprimé après le délai', async () => {
      dave.close();
      bob.send({ type: 'leave' });
      await bob.closed();
      await sleep(1500); // grâce de dave (400 ms) + délai du salon vide (600 ms)
      const x = await track();
      x.send({ type: 'join_room', code, name: 'Tard' });
      assert.equal((await x.expect('error')).code, 'room_not_found');
    });

    console.log(`\n${passed} vérifications réussies.`);
  } finally {
    for (const c of clients) { try { c.ws.terminate(); } catch { /* ignore */ } }
    server.removeAllListeners('exit');
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('\nÉCHEC :', err.message);
  process.exit(1);
});
