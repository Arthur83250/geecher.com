// Images des unités et des bâtiments (étape 201) : pour le panneau « Unité / bâtiment ». Des images fixes, carrées, en .jpg,
// dans /assets/img/abondance/unites/<nom>.jpg — ajoutées au fur et à mesure ; tant qu'une image manque, placeholder.jpg.
// Toutes sont préchargées au début de la partie (pendant l'écran de chargement).

const DIR = '/assets/img/abondance/unites/';
export const UNIT_PLACEHOLDER = `${DIR}placeholder.jpg`;

/** Nom du fichier (sans .jpg) de chaque sorte d'élément. */
export const UNIT_IMAGES = {
  center: 'centre-0', tower: 'tour', barracks: 'caserne-0', mine: 'mine',
  // (étape 212 : une image par niveau pour le centre de commandement et la caserne — niveaux affichés 0 à 4)
  'center-0': 'centre-0', 'center-1': 'centre-1', 'center-2': 'centre-2', 'center-3': 'centre-3', 'center-4': 'centre-4',
  'barracks-0': 'caserne-0', 'barracks-1': 'caserne-1', 'barracks-2': 'caserne-2', 'barracks-3': 'caserne-3', 'barracks-4': 'caserne-4',
  infantry: 'guerriers', archer: 'canonniers', saboteur: 'saboteurs', // (étape 217 : guerriers, canonniers)
  turret: 'tourelle', troll: 'geant', // (étape 219 : le géant irradié)
  ancient: 'tourelle-ancienne', // (étape 573 : la tourelle ancienne d'Akhénor)
  workers: 'ouvriers', messenger: 'messager', // (étape 310 : le messager)
  // (étape 273 : les armées obscures et la caserne obscure, par niveau)
  'infantry-dark': 'guerriers-obscurs', 'archer-dark': 'canonniers-obscurs', 'saboteur-dark': 'saboteurs-obscurs', 'turret-dark': 'tourelle-obscure', 'troll-dark': 'geant-obscur', 'mine-dark': 'mine-obscure',
  'barracks-dark-0': 'caserne-obscure-0', 'barracks-dark-1': 'caserne-obscure-1', 'barracks-dark-2': 'caserne-obscure-2', 'barracks-dark-3': 'caserne-obscure-3', 'barracks-dark-4': 'caserne-obscure-4',
  forest: 'foret', coal: 'charbon', oil: 'petrole', uranium: 'uranium', crystal: 'cristal',
  forestCut: 'scierie', coalMine: 'mine-charbon', oilPump: 'extracteur', nuclearPlant: 'centrale', crystalDrill: 'foreuse-cristaux', // (étape 269)
  boulder: 'rocher-ressource', rock: 'rocher',
  // (étape 316 : les monuments neutres)
  'decor-statue': 'statue-guerrion', 'decor-arch': 'arc-triomphe', 'decor-ruin': 'ruines-antiques', 'decor-temple': 'temple',
};

const ready = {}; // sorte -> URL qui s'affiche (l'image, ou le placeholder si elle n'existe pas)

/** Précharge toutes les images (une fois par page) ; une image absente prend le placeholder, sans erreur. */
export function preloadUnitImages() {
  const jobs = [decodeImage(UNIT_PLACEHOLDER)];
  const byFile = new Map(); // (plusieurs sortes partagent une image : un seul téléchargement)
  for (const [key, file] of Object.entries(UNIT_IMAGES)) {
    if (ready[key]) continue;
    ready[key] = UNIT_PLACEHOLDER;
    const url = `${DIR}${file}.jpg`;
    if (!byFile.has(url)) byFile.set(url, decodeImage(url));
    jobs.push(byFile.get(url).then((ok) => { if (ok) ready[key] = url; }));
  }
  return Promise.all(jobs);
}

// Étape 594 : les images préchargées sont aussi DÉCODÉES (img.decode()) — et gardées en mémoire : leur premier affichage est
// immédiat, sans clignotement ni décodage en pleine partie.
const kept = new Map();
/** Télécharge et décode une image ; la promesse rend true si elle existe, false sinon (jamais d'erreur). */
export function decodeImage(url) {
  if (kept.has(url)) return kept.get(url).p;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  const p = (img.decode ? img.decode() : new Promise((res, rej) => { img.onload = res; img.onerror = rej; })).then(() => true, () => false);
  kept.set(url, { img, p });
  return p;
}
/** Précharge et décode une liste d'images (fonds de l'interface…) ; la promesse se résout quand toutes sont prêtes. */
export const preloadImages = (urls) => Promise.all(urls.map(decodeImage));

/** L'URL de l'image d'une sorte d'élément (ou le placeholder). */
export const unitImageOf = (key) => ready[key] ?? UNIT_PLACEHOLDER;
