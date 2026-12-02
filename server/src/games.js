'use strict';

// Registre des jeux gérés par le serveur. Un salon appartient à UN jeu, choisi à sa création.
// Pour ajouter un jeu : ajouter une entrée ici, une entrée dans app/games.php (page d'accueil)
// et un dossier www/assets/js/games/<identifiant>/ côté navigateur.

const GAMES = {
  labyrinthe: {
    name: 'Labyrinthe',
    maxPlayers: 4,
    world: 'maze', // labyrinthe 3D généré par graine : positions des joueurs, clé et porte gérées par le serveur
  },
  abondance: {
    name: 'Abondance',
    maxPlayers: require('./abondance/reglages.js').MAX_PLAYERS, // réglé dans reglages.js (6 : les points de départ de la carte)
    world: null, // aucune scène : le serveur ne gère que le salon et le déroulement de la partie
    placement: true, // la partie commence par le placement des joueurs sur la carte (voir rooms.js)
  },
};

const DEFAULT_GAME = 'labyrinthe'; // un navigateur qui ne précise pas le jeu joue au labyrinthe

/** Identifiant de jeu valide, ou null. Un identifiant absent donne le jeu par défaut. */
function normalizeGame(raw) {
  if (raw === undefined || raw === null) return DEFAULT_GAME;
  if (raw === 'damnation') return 'abondance'; // (ancien nom du jeu : une page encore en cache chez un joueur)
  return typeof raw === 'string' && Object.hasOwn(GAMES, raw) ? raw : null;
}

module.exports = { GAMES, DEFAULT_GAME, normalizeGame };
