// Un jeu = un identifiant (le même que dans app/games.php et server/src/engine/games.js)
// + un module qui exporte `createGame`. Le code d'un jeu n'est chargé que si on y joue.
// Étape 650 : les jeux d'un Biome (Abondance…) s'appuient sur sa base commune (www/assets/js/biomes/<biome>/).
export const GAME_LOADERS = {
  'guerre-des-dieux-rois': () => import('./guerre-des-dieux-rois/game.js'), // (Biome Abondance)
  'le-grand-pillage': () => import('./le-grand-pillage/game.js'), // (Biome Abondance, étape 652)
};
