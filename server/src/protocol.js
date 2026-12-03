'use strict';

// Contrat entre le navigateur et le serveur : constantes, validation, messages d'erreur.
// Le détail des messages est dans le document d'architecture (section "Protocole").

const crypto = require('node:crypto');

const MAX_PLAYERS = 4;

// Alphabet sans caractères ambigus : ni I, L, O, ni 0, 1  (31 caractères, 31^8 ~ 8,5.10^11 codes)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_RE = /^[A-HJKMNP-Z2-9]{8}$/;

const TOKEN_RE = /^[a-f0-9]{48}$/;

const NAME_MIN = 2;
const NAME_MAX = 16;
const NAME_RE = /^[\p{L}\p{N} _-]+$/u;

// Messages que le client a le droit d'envoyer
const CLIENT_TYPES = new Set([
  'create_room',
  'join_room',
  'set_name',
  'start_game',
  'set_slot',
  'set_team', // (étape 180 : choisir l'équipe d'un joueur, dans le salon)
  'set_color', // (étape 384 : choisir sa couleur, dans le salon)
  'train', // (étape 386 : commander des soldats à une caserne)
  'loaded',   // (étape 182 : écran de chargement : ce joueur est prêt)
  'end_game',
  'state',
  'place',
  'exploit',
  'stop_exploit',
  'buy_worker',
  'build_army',
  'move_army',
  'move_barracks', // (étape 162 : la caserne marche)
  'recruit',
  'attack',
  'close_game',
  'upgrade',
  'repair',
  'cancel_repair',
  'build_tower',
  'rebuild_center', // (étape 448 : reconstruire son centre de commandement)
  'hero_shield', // (étape 449 : le bouclier de Valérion)
  'hero_ancient', // (étape 462 : la tourelle ancienne d'Atlasien)
  'hero_storm', // (étape 474 : l'éclair de Childéric)
  'hero_invis', // (étape 480 : l'invisibilité d'Akhenor)
  'hero_blaze', // (étape 489 : la déflagration de Kleomène)
  'hero_eye', // (étape 496 : l'œil de la nuit de Néoptis)
  'stats', // (étape 458 : la page d'accueil — joueurs en ligne, salons ouverts)
  'build_barracks',
  'place_mine',
  'quake',
  'add_antinukes',
  'launch_nuke',
  'prepare_bolt',
  'bury_mine',
  'unbury_mine',
  'pause',
  'resume',
  'sabotage',
  'turret_level',
  'chat', // (étape 251 : messages entre joueurs)
  'cheat', // (étape 376 : commandes de développement, réservées au maître du salon)
  'kick_dropped', // (étape 259 : exclure un joueur déconnecté)
  'client_log', // (étape 325 : diagnostic de l'affichage 3D d'un joueur, pour le journal)
  'ally_request', // (étape 285 : proposer une alliance, par les messagers)
  'ally_answer',  // (étape 285 : accepter ou refuser une alliance)
  'leave',
]);

const ERRORS = {
  bad_message: 'Message invalide',
  player_dropped: 'Un joueur s\'est déconnecté : la partie attend son retour (ou son exclusion).',
  too_early: 'Pas encore : on attend encore un peu le joueur déconnecté.',
  emerging: 'Le gisement sort encore de terre : patiente quelques secondes.',
  army_mad: 'Cette armée est prise de folie : elle n\'obéit plus pour l\'instant.',
  no_dark_barracks: 'Il te faut une caserne obscure : c\'est elle qui forme les soldats obscurs.',
  vanishing: 'Le gisement s\'enfonce dans la terre : il va disparaître.',
  dark_phase: 'L\'Obscurité règne : la nature est morte, plus aucune ressource ne peut être exploitée.',
  not_dark: 'Le décor ne se brise que pendant l\'Obscurité.', // (étape 281)
  chat_too_fast: 'Doucement : attends un peu avant d\'envoyer un autre message.',
  bad_name: 'Pseudo invalide : 2 à 16 caractères (lettres, chiffres, espace, _ ou -)',
  bad_code: 'Code de salon invalide',
  bad_game: 'Jeu inconnu',
  room_not_found: "Ce salon n'existe pas ou n'existe plus",
  room_full: 'Ce salon est complet (4 joueurs maximum)',
  in_progress: 'La partie a déjà commencé',
  server_busy: 'Le serveur est occupé, réessaie dans un instant',
  not_in_room: "Tu n'es dans aucun salon",
  already_in_room: 'Tu es déjà dans un salon',
  not_host: "Seul l'hôte peut faire cela",
  slot_taken: 'Cette place est occupée par un joueur',
  not_enough_players: 'Il faut au moins 2 participants (joueurs ou IA)',
  one_team: 'Il faut au moins 2 joueurs différents pour lancer la partie',
  starting: 'La partie va commencer : le salon est figé',
  not_allowed_team: 'Tu ne peux choisir que ton propre Dieu-roi (l\'hôte choisit celui des autres)',
  ally_target: 'Tu ne peux pas attaquer un allié',
  team_taken: 'Ce Dieu-roi est déjà pris par un autre joueur', // (étape 285)
  color_taken: 'Cette couleur est déjà prise par un autre joueur', // (étape 384)
  not_allowed_color: 'Tu ne peux choisir que ta couleur (et celle des IA si tu es l\'hôte)', // (étape 384)
  already_allied: 'Vous êtes déjà alliés',
  ally_cooldown: 'Vous venez de rompre une alliance : attends un peu avant de vous en reproposer une',
  ally_pending: 'Une demande d\'alliance est déjà en cours entre vous',
  messengers_apart: 'Vos messagers doivent être à 5 m l\'un de l\'autre',
  no_request: 'Cette demande d\'alliance n\'est plus valable',
  bad_phase: "Action impossible pour l'instant",
  not_enough_workers: "Pas assez d'ouvriers prêts : forme-les au centre de commandement",
  no_center: 'Il te faut un centre de commandement', // (étape 501 : les ouvriers s'y forment)
  already_exploited: 'Cette ressource est déjà exploitée',
  not_yours: "Cette ressource n'est pas à toi",
  not_enough_resources: 'Pas assez de ressources',
  out_of_zone: 'Cette ressource est hors de ta zone d\'influence',
  already_in_zone: 'Cette ressource est déjà dans ta zone',
  not_exploitable: "Cette ressource ne peut pas encore être exploitée",
  boulder: 'Un rocher recouvre cette ressource : détruis-le d\'abord avec une armée',
  army_limit: "Tu as déjà le maximum d'armées de ce type",
  barracks_limit: 'Tu as déjà 5 casernes',
  not_repairable: 'Les guerriers, les canonniers et les saboteurs ne se réparent pas : recrute des soldats',
  no_barracks: 'Construis d\'abord une caserne (menu du centre de commandement) : les armées s\'y construisent',
  barracks_building: 'La caserne est encore en construction',
  no_room: "Plus de place dans ta zone d'influence pour une armée",
  no_path: "Impossible d'atteindre cet endroit",
  bad_target: "Cette cible n'existe plus",
  own_target: 'Tu ne peux pas attaquer tes propres bâtiments',
  not_available: "Cette amélioration n'est pas disponible",
  already_repairing: 'Une réparation est déjà en cours (une seule à la fois)',
  paused: 'La partie est en pause',
  unique_limit: 'Tu en as déjà un (un seul à la fois) : il faut qu\'il soit détruit pour en reconstruire un',
  no_attack: 'Le géant irradié n\'attaque pas : ses radiations agissent toutes seules',
  cooldown: 'Capacité en recharge',
  dark_phase: "Impossible pendant l'Obscurité", // (étape 449 : le bouclier de Valérion)
  shield_active: 'Ton bouclier est déjà actif',
  hero_level: 'Il faut un centre de commandement de niveau 3', // (étape 450)
  not_abundance: 'Seulement pendant l\'Abondance', // (étape 462)
  ancient_used: 'Déjà invoquée pendant cette Abondance',
  storm_used: 'Orage déjà déchaîné pendant cette Abondance', // (étape 476)
  not_dark: "Seulement pendant l'Obscurité", // (étape 480)
  not_visible: 'Cette zone doit être visible', // (étape 489 : la déflagration de Kleomène)
  nuke_pending: 'Ta foudre radioactive est déjà en préparation, prête ou en train de frapper (une seule à la fois)',
  bolt_not_ready: 'Ta foudre radioactive n\'est pas prête : prépare-la d\'abord (clic droit sur ton géant irradié)',
  no_giant: 'Il te faut ton géant irradié pour jeter la foudre radioactive',
  out_of_range: 'Hors de portée : la foudre se jette dans la zone d\'influence de ton géant irradié',
  mine_limit: 'Tu as déjà 10 mines posées',
  army_full: 'Cette armée a déjà son maximum de soldats',
  army_too_many: 'Trop de soldats : cela dépasse le maximum d\'une armée',
  enemy_zone: 'Impossible : cet endroit est dans la zone d\'influence d\'un autre joueur',
  antinuke_installed: 'Ce bâtiment a déjà sa protection anti-foudre',
  tower_limit: 'Tu as déjà construit tes 5 tours d\'influence',
  bad_spot: 'Impossible de construire ici : hors de ta zone d\'influence, ou sur un autre élément',
  army_out_of_zone: 'L\'armée doit être dans ta zone d\'influence (centre ou tour)',
  building: 'Déjà en cours de construction',
  not_repairing: 'Aucune réparation en cours ici',
  not_paused: 'La partie n\'est pas en pause',
  not_allowed: 'Seul l\'hôte ou le joueur qui a mis la pause peut relancer la partie',
  intact: "Ce bâtiment n'a pas de dégâts",
  rate_limited: 'Trop de messages, ralentis',
};

function randomCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function randomGuestName() {
  return 'Joueur-' + crypto.randomInt(1000, 10000);
}

/** Renvoie le code normalisé (majuscules) ou null s'il est invalide. */
function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** Renvoie le token s'il a le bon format, sinon null. */
function normalizeToken(raw) {
  return typeof raw === 'string' && TOKEN_RE.test(raw) ? raw : null;
}

/**
 * Valide un pseudo.
 *  - absent ou vide        -> { ok: true, name: null }  (le serveur en générera un)
 *  - valide                -> { ok: true, name }
 *  - invalide              -> { ok: false }
 */
function cleanName(raw) {
  if (raw === undefined || raw === null) return { ok: true, name: null };
  if (typeof raw !== 'string') return { ok: false };

  const name = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name === '') return { ok: true, name: null };

  const length = Array.from(name).length;
  if (length < NAME_MIN || length > NAME_MAX || !NAME_RE.test(name)) return { ok: false };
  return { ok: true, name };
}

/**
 * Décode un message reçu. Renvoie { ok: true, msg } ou { ok: false }.
 * Seuls les objets JSON dont "type" est connu sont acceptés.
 */
function parseClientMessage(data, isBinary) {
  if (isBinary) return { ok: false };

  let msg;
  try {
    msg = JSON.parse(data.toString('utf8'));
  } catch {
    return { ok: false };
  }

  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return { ok: false };
  if (typeof msg.type !== 'string' || !CLIENT_TYPES.has(msg.type)) return { ok: false };
  return { ok: true, msg };
}

// --- Positions des joueurs (étape 6) ---
const MAP_LIMIT = 45; // le labyrinthe fait 75 m (±37,5 m) : tout ce qui dépasse ±45 m est refusé
const Y_MIN = -1;
const Y_MAX = 4;
const MAX_SPEED = 6; // m/s horizontal en course (voir player.js côté navigateur)
const SPEED_TOLERANCE = 1.5; // marge pour les paquets groupés par le réseau
const BUDGET_CAP = 4; // mètres de "retard rattrapable" au maximum

/** Valide un message `state`. Renvoie { x, y, z, yaw } arrondis, ou null s'il est invalide. */
function cleanState(msg) {
  const { x, y, z, yaw } = msg;
  for (const v of [x, y, z, yaw]) if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (Math.abs(x) > MAP_LIMIT || Math.abs(z) > MAP_LIMIT || y < Y_MIN || y > Y_MAX) return null;
  const r = (v, k) => Math.round(v * k) / k;
  // yaw ramené dans [-PI, PI] : la valeur du navigateur grandit sans limite quand on tourne
  const wrapped = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  return { x: r(x, 100), y: r(y, 100), z: r(z, 100), yaw: r(wrapped, 1000) };
}

module.exports = {
  MAX_SPEED,
  SPEED_TOLERANCE,
  BUDGET_CAP,
  cleanState,
  MAX_PLAYERS,
  NAME_MAX,
  ERRORS,
  randomCode,
  randomGuestName,
  normalizeCode,
  normalizeToken,
  cleanName,
  parseClientMessage,
};
