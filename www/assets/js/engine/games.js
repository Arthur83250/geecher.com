// Registre des jeux gérés par le moteur. Un salon appartient à UN jeu, choisi à sa création.
// Pour ajouter un jeu : ajouter une entrée ici, une entrée dans app/games.php (pages du site)
// et un dossier www/assets/js/games/<identifiant>/ côté navigateur.
// Étape 650 : chaque jeu appartient à un BIOME (Abondance…) dont il partage les assets, les règles et le rendu.

import { MAX_PLAYERS as ABONDANCE_MAX_PLAYERS } from '../biomes/abondance/reglages.js';

const GAMES = {
  labyrinthe: {
    name: 'Labyrinthe',
    maxPlayers: 4,
    world: 'maze', // labyrinthe 3D généré par graine : positions des joueurs, clé et porte gérées par le serveur
  },
  'guerre-des-dieux-rois': { // (étape 650 : l'ancien jeu « abondance » — Abondance est désormais le Biome)
    name: 'Guerre des Dieux-Rois',
    biome: 'abondance',
    maxPlayers: ABONDANCE_MAX_PLAYERS, // réglé dans reglages.js (6 : les points de départ de la carte)
    world: null, // aucune scène : le serveur ne gère que le salon et le déroulement de la partie
    placement: true, // la partie commence par le placement des joueurs sur la carte (voir rooms.js)
  },
};

const DEFAULT_GAME = 'labyrinthe'; // un navigateur qui ne précise pas le jeu joue au labyrinthe

/** Anciens identifiants (pages encore en cache chez un joueur, liens partagés) -> le jeu d'aujourd'hui. */
const RENAMED = { damnation: 'guerre-des-dieux-rois', abondance: 'guerre-des-dieux-rois' };

/** Identifiant de jeu valide, ou null. Un identifiant absent donne le jeu par défaut. */
function normalizeGame(raw) {
  if (raw === undefined || raw === null) return DEFAULT_GAME;
  if (typeof raw === 'string' && Object.hasOwn(RENAMED, raw)) return RENAMED[raw];
  return typeof raw === 'string' && Object.hasOwn(GAMES, raw) ? raw : null;
}

export { GAMES, DEFAULT_GAME, normalizeGame };
