'use strict';

// Étape 650 : le moteur de partie et les règles des Biomes — la copie du navigateur (partie solo) est EXACTEMENT celle du
// serveur (server/tools/sync-engine.js la refait).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pairs, WWW } = require('../tools/sync-engine.js');

let n = 0;
if (!fs.existsSync(WWW)) { console.log('mirror : pas de www à côté (déploiement) — rien à comparer'); process.exit(0); }
for (const [from, to] of pairs()) {
  assert.ok(fs.existsSync(to), `copie manquante : ${to} (node tools/sync-engine.js)`);
  assert.equal(fs.readFileSync(to, 'utf8'), fs.readFileSync(from, 'utf8'), `copie différente : ${to} (node tools/sync-engine.js)`);
  n++;
}
console.log(`mirror : ${n} fichiers identiques`);
