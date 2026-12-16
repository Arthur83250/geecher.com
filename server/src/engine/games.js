// Registre des jeux gérés par le moteur. Un salon appartient à UN jeu, choisi à sa création.
// Pour ajouter un jeu : ajouter une entrée ici, une entrée dans app/games.php (pages du site)
// et un dossier www/assets/js/games/<identifiant>/ côté navigateur.
// Étape 650 : chaque jeu appartient à un BIOME (Abondance…) dont il partage les assets, les règles et le rendu.

import { MAX_PLAYERS as ABONDANCE_MAX_PLAYERS } from '../biomes/abondance/reglages.js';

const GAMES = {
  'guerre-des-dieux-rois': { // (étape 650 : l'ancien jeu « abondance » — Abondance est désormais le Biome)
    name: 'Guerre des Dieux-Rois',
    biome: 'abondance',
    maxPlayers: ABONDANCE_MAX_PLAYERS, // réglé dans reglages.js (6 : les points de départ de la carte)
    placement: true, // la partie commence par le placement des joueurs sur la carte (voir rooms.js)
    slots: true, // un salon à places : couleurs, IA dans les places libres
  },
  'le-grand-pillage': { // (étape 652 : le deuxième jeu du Biome Abondance — une carte générée, une armée de pilleurs)
    name: 'Tourelle shoot', // (étape 666 : l'ancien « Le Grand Pillage »)
    biome: 'abondance',
    maxPlayers: 5, // (étape 658 : les 5 zones de départ de l'île — pillage.js START_ZONE_COUNT)
    slots: true,
    bots: false, // (étape 655 : pas d'IA dans le salon — le jeu aura ses propres niveaux, avec leurs adversaires)
    pillage: true, // les règles : pillage.js
    // (étape 743 : les couleurs des joueurs — seulement des couleurs vives loin du violet (les ennemis) et du rouge (les alertes) :
    // bleu, jaune, vert, orange, cyan — indices de PLAYER_COLORS, www/assets/js/games/shared/palette.js)
    colors: [1, 2, 3, 5, 7],
  },
};

const DEFAULT_GAME = 'guerre-des-dieux-rois'; // un navigateur qui ne précise pas le jeu

/** Anciens identifiants (pages encore en cache chez un joueur, liens partagés) -> le jeu d'aujourd'hui. */
const RENAMED = { damnation: 'guerre-des-dieux-rois', abondance: 'guerre-des-dieux-rois' };

/** Identifiant de jeu valide, ou null. Un identifiant absent donne le jeu par défaut. */
function normalizeGame(raw) {
  if (raw === undefined || raw === null) return DEFAULT_GAME;
  if (typeof raw === 'string' && Object.hasOwn(RENAMED, raw)) return RENAMED[raw];
  return typeof raw === 'string' && Object.hasOwn(GAMES, raw) ? raw : null;
}

export { GAMES, DEFAULT_GAME, normalizeGame };
