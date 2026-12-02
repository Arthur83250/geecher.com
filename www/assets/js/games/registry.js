// Un jeu = un identifiant (le même que dans app/games.php et server/src/games.js)
// + un module qui exporte `createGame`. Le code d'un jeu n'est chargé que si on y joue.
export const GAME_LOADERS = {
  labyrinthe: () => import('./labyrinthe/game.js'),
  abondance: () => import('./abondance/game.js'),
};
