'use strict';

// Étape 650 : la PARTIE SOLO — le moteur tourne dans le navigateur (www/assets/js/solo-net.js, sur la copie du moteur) : on crée
// la partie, on ajoute des IA, on la lance ; elle se charge puis avance comme sur le serveur, sans aucun réseau.

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

const file = path.join(__dirname, '..', '..', 'www', 'assets', 'js', 'solo-net.js');
if (!fs.existsSync(file)) { console.log('solo : pas de www à côté (déploiement) — rien à tester'); process.exit(0); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const { SoloNet } = await import(pathToFileURL(file).href);
  const net = new SoloNet();
  const got = [];
  net.on('message', (m) => got.push(m));
  const expect = async (type, ms = 15000) => {
    const t0 = Date.now();
    for (;;) {
      const i = got.findIndex((m) => m.type === type);
      if (i >= 0) return got.splice(i, 1)[0];
      if (Date.now() - t0 > ms) throw new Error(`pas de « ${type} » (reçus : ${got.map((m) => m.type).join(', ')})`);
      await sleep(20);
    }
  };
  const opened = new Promise((r) => net.on('open', r));
  net.connect();
  await opened;

  let welcome;
  await step('la partie solo se crée sans serveur (Guerre des Dieux-Rois, 6 places)', async () => {
    net.send('create_room', { game: 'guerre-des-dieux-rois', name: 'Solo' });
    welcome = await expect('welcome');
    assert.equal(welcome.gameId, 'guerre-des-dieux-rois');
    assert.equal(welcome.maxPlayers, 6);
  });

  await step('trois IA prennent des places', async () => {
    for (const slot of [1, 2, 3]) { net.send('set_slot', { slot, value: 'normal' }); await expect('player_joined'); }
  });

  await step('lancée : écran de chargement, puis la partie commence et le moteur avance', async () => {
    net.send('start_game');
    const start = await expect('game_start');
    assert.ok(start.loading, 'écran de chargement');
    net.send('loaded');
    const go = await expect('game_go', 20000);
    assert.ok(go.startAt > 0);
    await expect('zones_final', 20000); // (la partie a commencé : les zones de départ)
  });

  await step('fermée : le moteur s\'arrête', async () => {
    let closed = false;
    net.on('close', () => { closed = true; });
    net.close();
    assert.ok(closed);
    assert.equal(net.send('state', {}), false);
  });

  console.log(`solo : ${n} étapes ok`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
