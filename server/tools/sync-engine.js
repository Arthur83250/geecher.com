'use strict';

// Étape 650 : le MOTEUR DE PARTIE et les RÈGLES des Biomes sont écrits une seule fois, côté serveur (server/src/engine,
// server/src/biomes/<biome>) ; le navigateur en a une copie EXACTE (www/assets/js/engine, www/assets/js/biomes/<biome>) pour
// jouer en solo, sans serveur. Ce script recopie les fichiers du serveur vers le navigateur — à lancer après chaque modification :
//   node tools/sync-engine.js           (copie)
//   node tools/sync-engine.js --check   (vérifie seulement : code de sortie 1 si une copie diffère)
// Le test test/mirror.js fait la même vérification.

const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const WWW = path.join(__dirname, '..', '..', 'www', 'assets', 'js');

/** Les paires [fichier du serveur, sa copie dans le navigateur]. */
function pairs() {
  const out = [];
  const dir = (from, to) => {
    for (const f of fs.readdirSync(from)) if (f.endsWith('.js')) out.push([path.join(from, f), path.join(to, f)]);
  };
  dir(path.join(SRC, 'engine'), path.join(WWW, 'engine'));
  for (const biome of fs.readdirSync(path.join(SRC, 'biomes'))) dir(path.join(SRC, 'biomes', biome), path.join(WWW, 'biomes', biome));
  return out;
}

module.exports = { pairs, WWW };

if (require.main === module) {
  const check = process.argv.includes('--check');
  let differ = 0;
  for (const [from, to] of pairs()) {
    const a = fs.readFileSync(from, 'utf8');
    const b = fs.existsSync(to) ? fs.readFileSync(to, 'utf8') : null;
    if (a === b) continue;
    differ++;
    if (check) console.log('différent :', path.relative(path.join(__dirname, '..', '..'), to));
    else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, a); console.log('copié :', path.relative(path.join(__dirname, '..', '..'), to)); }
  }
  if (check && differ) process.exit(1);
  if (!differ) console.log('Moteur et règles : copies du navigateur à jour.');
}
