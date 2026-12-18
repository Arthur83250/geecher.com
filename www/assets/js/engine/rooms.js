// Salons et joueurs, en mémoire. Aucune dépendance au réseau, à part l'envoi sur la socket du joueur.
// Étape 650 : le MOTEUR DE PARTIE, partagé — exécuté par le serveur (multijoueur) et par le navigateur (partie solo, sans
// serveur : www/assets/js/engine/, copie exacte — server/tools/sync-engine.js). Rien de propre à Node ici.

import { GAMES, normalizeGame } from './games.js';
import * as zones from '../biomes/abondance/zones.js'; // zones de départ (module ES partagé avec le navigateur)
import * as pathfind from '../biomes/abondance/pathfind.js';
import { ROCKS, DECOR, isLand, landBounds } from '../biomes/abondance/terrain.js'; // (étape 201 : les rochers du décor se détruisent)
import * as pillage from './pillage.js'; // (étape 652 : Le Grand Pillage)
import { filterMessage } from './chat-filter.js'; // (étape 251 : messages entre joueurs)
import { randomInt, randomHex } from './rand.js';
const ECO_GAME = new WeakMap(); // (étape 262 : l'économie d'un joueur -> sa partie, pour le cycle du temps)
const DROP_KICK_MS = 60000, DROP_MAX_MS = 10 * 60000; // (étape 259 : exclusion possible au bout d'1 min ; retiré d'office au bout de 10 min)
const CHAT_MAX = 200, CHAT_PER_WINDOW = 4, CHAT_WINDOW_MS = 5000;
import { Bot } from './bot.js'; // joueurs IA (étapes 115-116)
import * as fog from './fog.js'; // brouillard de guerre (étape 82) : chacun ne reçoit que ce qu'il voit // itinéraires des armées (contournent l'océan)
import {
  NAME_MAX,
  randomCode,
  randomGuestName,
  cleanName,
  normalizeCode,
  normalizeToken,
} from './protocol.js';

const WS_OPEN = 1;
const COUNTDOWN_MS = 3000;
const PLACE_MS = zones.PLACE_SECONDS * 1000; // durée du placement des joueurs (jeux avec `placement`)
const LOAD_MAX_MS = 45000; // étape 182 : écran de chargement : la partie part au plus tard après ce délai (un joueur bloqué)
const GO_MS = 1500;        // étape 182 : tout le monde est prêt : la partie commence ce délai plus tard (fin de l'écran de chargement)

const fail = (code) => ({ ok: false, code });

class Player {
  constructor(name, order) {
    this.id = 'p' + randomHex(4); // public : vu par les autres joueurs
    this.token = randomHex(24); // secret : sert à se reconnecter
    this.name = name;
    this.order = order; // ordre d'arrivée dans le salon (le plus petit devient hôte)
    this.ws = null;
    this.connected = false;
    this.graceTimer = null;
    this.bot = null;  // étape 115 : joueur IA ('easy' | 'normal' | 'hard'), sans connexion
    this.slot = null; // place dans le salon (0 à 5 ; jeux à places : Abondance) = sa couleur et son numéro de départ
    this.team = null; // étape 180 : son équipe (un Dieu-roi, zones.TEAMS) ; même équipe = alliés
    this.color = null; // étape 384 : sa couleur (0 à 5, palette des joueurs), choisie dans le salon — une par joueur
  }

  toPublic() {
    return { id: this.id, name: this.name, connected: this.connected, ...(this.bot ? { bot: this.bot } : {}), ...(this.slot !== null ? { slot: this.slot } : {}), ...(this.team ? { team: this.team } : {}), ...(this.color !== null ? { color: this.color } : {}) };
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WS_OPEN) this.ws.send(JSON.stringify(obj));
  }

  /** Envoie un message déjà sous forme de texte JSON. */
  sendRaw(text) {
    if (this.ws && this.ws.readyState === WS_OPEN) this.ws.send(text);
  }
}

class Room {
  constructor(code, gameId) {
    this.code = code;
    this.gameId = gameId; // 'guerre-des-dieux-rois'... (voir games.js)
    this.def = GAMES[gameId];
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby'; // 'lobby' | 'playing'
    this.game = null; // l'état de la partie en cours (voir #launch)
    this.nextOrder = 0;
    this.emptyTimer = null;
    this.placeTimer = null; // fin du placement (jeux avec `placement`)
  }

  sortedPlayers() {
    return [...this.players.values()].sort((a, b) => a.order - b.order);
  }

  /** Les joueurs humains (pas les IA). */
  humans() {
    return [...this.players.values()].filter((p) => !p.bot);
  }

  /** Jeux à places (Abondance, étape 115) : la première place libre, ou null. */
  freeSlot() {
    if (!this.def.slots) return null;
    const used = new Set([...this.players.values()].map((p) => p.slot));
    for (let i = 0; i < this.def.maxPlayers; i++) if (!used.has(i)) return i;
    return null;
  }

  /** Étape 384 : une couleur que personne n'a (de préférence `prefer`, la couleur de sa place), ou null. */
  freeColor(prefer = null) {
    if (!this.def.slots) return null;
    const used = new Set([...this.players.values()].map((p) => p.color));
    const list = this.colorChoices(); // (étape 743 : celles du jeu)
    if (this.def.colors && Number.isInteger(prefer)) prefer = list[prefer] ?? null; // (la place `prefer` : la couleur de même rang dans la liste)
    if (Number.isInteger(prefer) && list.includes(prefer) && !used.has(prefer)) return prefer;
    for (const i of list) if (!used.has(i)) return i;
    return null;
  }

  /** Étape 743 : les couleurs que l'on peut choisir dans ce jeu (indices de la palette) — par défaut, les `maxPlayers` premières. */
  colorChoices() {
    return this.def.colors ?? Array.from({ length: this.def.maxPlayers }, (_, i) => i);
  }

  /** Étape 180 : une équipe que personne n'a encore (tirée au hasard), ou au hasard parmi toutes si elles sont toutes prises. */
  freeTeam() {
    if (!this.def.placement) return null;
    const used = new Set([...this.players.values()].map((p) => p.team));
    const free = zones.PLAYABLE_TEAMS.filter((t) => !used.has(t)); // (étape 487 : seulement les Dieux-rois jouables)
    const list = free.length ? free : zones.PLAYABLE_TEAMS;
    return list[randomInt(list.length)];
  }

  publicPlayers() {
    return this.sortedPlayers().map((p) => p.toPublic());
  }

  broadcast(obj, exceptId = null) {
    for (const p of this.players.values()) {
      if (p.id !== exceptId) p.send(obj);
    }
  }

  /** Le plus ancien joueur restant, en préférant ceux qui sont connectés. */
  pickNewHost() {
    const sorted = this.sortedPlayers();
    const humans = sorted.filter((p) => !p.bot); // (une IA n'est jamais hôte)
    return (humans.find((p) => p.connected) ?? humans[0] ?? null)?.id ?? null;
  }
}

const ATTACK_QUIET_MS = 20000; // étape 133 : 20 s sans coup entre deux joueurs -> le prochain coup ouvre un nouvel engagement
const THREAT_MS = 3000;        // un joueur reste « menacé » 3 s après le dernier coup reçu d'un engagement adverse

/** Étape 342 : dernière répartition annoncée de chaque commande de la production partagée des casernes. */
const POOL_SEEN = new WeakMap();

class RoomManager {
  /**
   * Étape 119 : mémoire de poursuite de chaque armée (pas envoyée aux navigateurs) : { auto, leash, lastSeen }.
   * auto : cible prise toute seule (riposte, ennemi détecté) ; leash : d'où elle est partie (elle n'en s'éloigne pas trop) ;
   * lastSeen : où elle a vu sa cible pour la dernière fois (une cible dans le brouillard : on va jusque-là, pas plus).
   */
  #chase = new WeakMap();
  constructor({ maxRooms = 50, graceMs = 15000, emptyTtlMs = 60000, placeMs = PLACE_MS, startCountdownMs = 0, waitLoading = false, pillageCountdownMs = null, loadMinMs = 0, closeDelayMs = 60000, testStart = null, testPhase = null, testDarkEvent = null, cycle = false, fog: fogOn = zones.FOG, instantBuilds = false, batchEconomy = true, boulders = true, messengers = false, solo = false, log = () => {} } = {}) {
    this.messengers = messengers; // étape 285 : chacun commence avec son messager (server.js : MESSENGER.start ; false pour les anciens tests)
    this.boulders = boulders; // étape 196 : rochers sur certaines ressources (false : aucun, pour les anciens tests)
    this.instantBuilds = instantBuilds; // (tests : constructions instantanées)
    this.batchEconomy = batchEconomy; // étape 114 : l'état est envoyé une fois par pas (false : tout de suite, pour les tests)
    this.fog = fogOn; // brouillard de guerre (false : tout le monde voit tout)
    this.testStart = testStart;
    this.testPhase = testPhase; // (étape 267 : mode test — la phase du cycle par laquelle la partie commence)
    this.testDarkEvent = testDarkEvent; // (étape 267 : mode test — l'événement de l'Obscurité)
    this.cycle = cycle; // (étape 262 : le cycle du temps a des conséquences — l'Obscurité ; le serveur l'active, les anciens tests non) // MODE TEST : chaque joueur démarre avec cette quantité de tout (null : partie normale)
    this.closeDelayMs = closeDelayMs; // fin de partie : le salon se ferme tout seul après ce délai
    this.placeMs = placeMs;
    this.startCountdownMs = startCountdownMs; // étape 182 : compte à rebours dans le salon avant le lancement (0 : tout de suite)
    this.solo = solo;                         // étape 665 : la partie solo (SoloNet, dans le navigateur)
    this.pillageCountdownMs = pillageCountdownMs; // étape 734 : Tourelle shoot — son compte à rebours avant l'écran de chargement (null : startCountdownMs), même en solo
    this.waitLoading = waitLoading;           // étape 182 : écran de chargement : la partie part quand tout le monde est prêt
    this.loadMinMs = loadMinMs;               // étape 184 : l'écran de chargement dure au moins ce temps
    this.maxRooms = maxRooms;
    this.graceMs = graceMs;
    this.emptyTtlMs = emptyTtlMs;
    this.log = log;
    this.rooms = new Map();
  }

  // ---------- Création / arrivée ----------

  createRoom(ws, rawName, rawGame) {
    if (this.rooms.size >= this.maxRooms) return fail('server_busy');

    const gameId = normalizeGame(rawGame);
    if (!gameId) return fail('bad_game');

    const cleaned = cleanName(rawName);
    if (!cleaned.ok) return fail('bad_name');

    let code;
    do { code = randomCode(); } while (this.rooms.has(code));

    const room = new Room(code, gameId);
    const player = new Player(cleaned.name ?? randomGuestName(), room.nextOrder++);
    player.slot = room.freeSlot(); // (jeux à places : la place 1)
    player.color = room.freeColor(player.slot); // (étape 384)
    player.team = room.freeTeam(); // (étape 180 : une équipe libre, au hasard ; il peut en changer)
    room.players.set(player.id, player);
    room.hostId = player.id;
    this.rooms.set(code, room);
    this.#attach(player, ws);

    this.log('salon créé', code);
    return { ok: true, room, player };
  }

  joinRoom(ws, rawCode, rawName, rawToken, rawGame) {
    const code = normalizeCode(rawCode);
    if (!code) return fail('bad_code');

    const room = this.rooms.get(code);
    if (!room) return fail('room_not_found');

    // Un code de salon n'ouvre que la page de son jeu
    if (rawGame !== undefined && rawGame !== null && normalizeGame(rawGame) !== room.gameId) return fail('room_not_found'); // (étape 650 : les anciens noms du jeu comptent)

    // Reconnexion : le token identifie un joueur déjà présent dans ce salon
    const token = normalizeToken(rawToken);
    if (token) {
      const existing = [...room.players.values()].find((p) => p.token === token);
      if (existing) return this.#reconnect(room, existing, ws);
    }

    if (room.phase !== 'lobby' || room.countdown) return fail('in_progress');
    if (room.players.size >= room.def.maxPlayers) return fail('room_full');

    const cleaned = cleanName(rawName);
    if (!cleaned.ok) return fail('bad_name');

    const name = this.#uniqueName(room, cleaned.name ?? randomGuestName(), null);
    const player = new Player(name, room.nextOrder++);
    player.slot = room.freeSlot(); // (jeux à places : la première case libre)
    player.color = room.freeColor(player.slot); // (étape 384)
    player.team = room.freeTeam(); // (étape 180)
    room.players.set(player.id, player);
    if (room.hostId === null) room.hostId = player.id; // salon vide : le premier arrivé devient hôte

    this.#clearEmptyTimer(room);
    this.#attach(player, ws);
    room.broadcast({ type: 'player_joined', player: player.toPublic() }, player.id);

    this.log('joueur arrivé', code, player.id);
    return { ok: true, room, player };
  }

  #reconnect(room, player, ws) {
    const old = player.ws;
    if (old && old !== ws) {
      try { old.close(4000, 'replaced'); } catch { /* déjà fermée */ }
    }
    this.#attach(player, ws);
    room.broadcast({ type: 'player_status', playerId: player.id, connected: true }, player.id);
    if (room.game?.dropped?.[player.id]) this.#undrop(room, player.id, Date.now()); // (étape 259 : il est revenu : la partie reprend)

    this.log('joueur reconnecté', room.code, player.id);
    return { ok: true, room, player, reconnected: true };
  }

  #attach(player, ws) {
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
    player.ws = ws;
    player.connected = true;
  }

  // ---------- Départs ----------

  /** La socket s'est fermée : le joueur garde sa place pendant la période de grâce. */
  handleDisconnect(room, player, ws) {
    if (room.game?.loading) setTimeout(() => this.#maybeGo(room), 0); // (étape 182 : on n'attend pas un joueur déconnecté)
    if (player.ws !== ws) return; // une socket plus récente a pris le relais
    player.ws = null;
    player.connected = false;
    room.broadcast({ type: 'player_status', playerId: player.id, connected: false });

    clearTimeout(player.graceTimer);
    if (this.#inPlay(room, player)) { // étape 259 : en pleine partie, on l'attend (pause, compte à rebours, exclusion possible)
      this.#dropPlayer(room, player, Date.now());
      player.graceTimer = setTimeout(() => { this.#undrop(room, player.id, Date.now()); this.#remove(room, player); }, DROP_MAX_MS);
      return;
    }
    player.graceTimer = setTimeout(() => this.#remove(room, player), this.graceMs);
  }

  /**
   * Départ volontaire (« Quitter le salon ») : le joueur est retiré tout de suite. Si c'était l'hôte, le plus ancien des autres
   * joueurs humains le devient ; s'il ne reste plus aucun humain, le salon est SUPPRIMÉ aussitôt (IA comprises) — personne n'y
   * reviendra. (Une simple déconnexion, elle, garde le salon le temps de la grâce puis de emptyTtlMs : un rechargement de page.)
   */
  leave(room, player) {
    this.#remove(room, player, { deleteIfEmpty: true });
  }

  /**
   * Étape 205 : un joueur quitte une partie en cours (départ volontaire, ou fin de la période de grâce) : tout ce qui lui
   * appartient est détruit (centre, exploitations, tours, casernes, armées, mines, chantiers) ; il compte comme éliminé — sans
   * butin pour personne. Puis on regarde s'il ne reste qu'une équipe.
   */
  #forfeit(room, player, now = Date.now()) {
    const game = room.game;
    if (room.phase !== 'playing' || !game?.zones?.[player.id] || game.placeFrom === undefined || game.over || game.eliminated.includes(player.id)) return;
    if (game.damageLog) delete game.damageLog[player.id]; // (pas de butin : il est parti)
    if (game.hp?.centers) game.hp.centers[player.id] = 0;
    const events = this.#eliminate(game, player.id, now);
    events[0].left = true; // (étape 383 : kind 'eliminated' si son centre était déjà tombé) // (les navigateurs : « X a quitté la partie »)
    game.builds = (game.builds ?? []).filter((b) => b.owner !== player.id);
    for (const [k, r] of Object.entries(game.repairs ?? {})) if (r?.owner === player.id) delete game.repairs[k];
    this.#broadcastEvents(room, 'destroyed', events, now);
    this.#announceEconomy(room, now);
    this.#checkVictory(room, now);
  }

  #remove(room, player, { deleteIfEmpty = false } = {}) {
    if (!room.players.has(player.id)) return;
    if (room.game?.dropped?.[player.id]) this.#undrop(room, player.id, Date.now()); // (étape 259 : il part pour de bon)
    try { this.#forfeit(room, player); } catch (e) { this.log('erreur départ', room.code, e?.message); } // (étape 205 : ses biens sont détruits)
    if (room.game?.pillage) { // (étape 652)
      pillage.removePlayer(room.game, player.id);
      room.broadcast(pillage.armiesMessage(room.game, Date.now()), player.id);
      const over = room.players.size > 1 ? pillage.checkOver(room.game, Date.now()) : null; // (étape 660 : il ne reste aucune tourelle debout)
      if (over) room.broadcast(over, player.id);
    }
    room.players.delete(player.id);
    clearTimeout(player.graceTimer);
    player.graceTimer = null;

    room.broadcast({ type: 'player_left', playerId: player.id });
    this.log('joueur parti', room.code, player.id);
    if (room.countdown && this.#startProblem(room)) this.#cancelCountdown(room, 'player_left'); // (étape 182)
    if (room.game?.loading) this.#maybeGo(room); // (étape 182 : on n'attend plus celui qui est parti)

    if (room.hostId === player.id) {
      room.hostId = room.pickNewHost();
      if (room.hostId !== null) room.broadcast({ type: 'host_changed', hostId: room.hostId });
    }

    if (room.players.size > 0 && room.humans().length === 0) room.players.clear(); // plus aucun humain : les IA partent aussi
    if (room.players.size === 0) {
      clearTimeout(room.winnerTimer);
      room.winnerTimer = null;
      clearTimeout(room.placeTimer);
      room.placeTimer = null;
      room.phase = 'lobby';
      room.game = null;
      if (deleteIfEmpty) this.#deleteRoom(room);
      else this.#scheduleEmptyDeletion(room);
    }
  }

  /** Supprime un salon vide sur-le-champ (et ses minuteurs). */
  #deleteRoom(room) {
    this.#clearEmptyTimer(room);
    if (room.countdown) { clearTimeout(room.countdown.timer); room.countdown = null; }
    clearTimeout(room.loadTimer);
    room.loadTimer = null;
    if (this.rooms.get(room.code) === room) {
      this.rooms.delete(room.code);
      this.log('salon supprimé (le dernier joueur est parti)', room.code);
    }
  }

  #scheduleEmptyDeletion(room) {
    this.#clearEmptyTimer(room);
    room.emptyTimer = setTimeout(() => {
      if (room.players.size === 0 && this.rooms.get(room.code) === room) {
        this.rooms.delete(room.code);
        this.log('salon supprimé (vide)', room.code);
      }
    }, this.emptyTtlMs);
  }

  #clearEmptyTimer(room) {
    clearTimeout(room.emptyTimer);
    room.emptyTimer = null;
  }

  // ---------- Actions dans un salon ----------

  /**
   * Étape 251 : un message d'un joueur — aux alliés (son équipe, lui compris) ou à tous les joueurs du salon. Au plus
   * 200 caractères, sans caractères de contrôle ; les mots grossiers sont remplacés par des étoiles ; 4 messages par 5 s au plus.
   */
  chat(room, player, msg, now = Date.now()) {
    if (typeof msg?.text !== 'string') return fail('bad_message');
    const text = Array.from(msg.text.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, CHAT_MAX).join('');
    if (!text) return { ok: true };
    player.chatTimes = (player.chatTimes ?? []).filter((t) => now - t < CHAT_WINDOW_MS);
    if (player.chatTimes.length >= CHAT_PER_WINDOW) return fail('chat_too_fast');
    player.chatTimes.push(now);
    const scope = msg.scope === 'all' ? 'all' : 'team';
    // (étape 285 : « aux alliés » — ceux avec qui il a une alliance en cours ; dans le salon : à lui seul)
    const out = { type: 'chat', from: player.id, name: player.name, scope, text: filterMessage(text), at: now };
    for (const p of room.players.values()) if (scope === 'all' || p.id === player.id || (room.game && zones.allied(room.game, p.id, player.id))) p.send(out);
    return { ok: true };
  }

  /**
   * Étape 376 : les COMMANDES DE DÉVELOPPEMENT (la console du jeu, touche F4) — réservées au maître du salon, et seulement après
   * la phrase d'activation (« apeus is the best »). Le texte est nettoyé comme celui du chat ; la réponse ne va qu'à lui :
   * { type: 'cheat_result', ok, text }. Commandes : « ressources N », « time N » (secondes, ou « time off »), « brouillard 0 | 1 »,
   * « phase abondance | crepuscule | obscurite », « alert » (l'alerte d'attaque, pour la tester).
   */
  cheat(room, player, msg, now = Date.now()) {
    if (typeof msg?.text !== 'string' || msg.text.length > 200) return fail('bad_message');
    const reply = (ok, text, extra = {}) => { player.send({ type: 'cheat_result', ok, text, ...extra }); return { ok: true }; }; // (étape 446 : extra — { view })
    const text = msg.text.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
    if (!text) return { ok: true };
    player.cheatTimes = (player.cheatTimes ?? []).filter((t) => now - t < 10000);
    if (player.cheatTimes.length >= 20) return reply(false, 'Trop de commandes : patiente quelques secondes.');
    player.cheatTimes.push(now);
    if (room.hostId !== player.id) return reply(false, 'Commandes réservées au maître du salon.');
    if (text === 'apeus is the best') { room.devBy = player.id; this.log('cheat', room.code, player.id, 'activées'); return reply(true, 'dev commands are enabled'); }
    if (room.devBy !== player.id) return reply(false, 'Commande inconnue.');
    const game = room.game;
    if (game?.pillage) return this.#pillageCheat(room, player, text, reply, now); // (étape 664 : Le Grand Pillage, ses propres commandes)
    if (!game?.economy || game.over) return reply(false, 'Aucune partie en cours.');
    const words = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(' '); // (sans accents : « obscurité » = « obscurite »)
    if (words.length === 1 && words[0] === 'god') { // (étape 382 : « god » — tous les joueurs : 9999 de tout, plus de brouillard, constructions en 1 s)
      if (game.pause) return reply(false, 'Partie en pause.');
      const ecos = Object.entries(game.economy).filter(([id]) => !game.eliminated.includes(id)).map(([, e]) => e);
      for (const eco of ecos) { this.#settle(eco, now); eco.workers = 9999; for (const k of zones.STOCKS) eco.stock[k] = 9999; }
      game.noFog = true;
      game.cheatBuildMs = 1000;
      this.#announceEconomy(room, now);
      return reply(true, `Mode dieu : 9999 de chaque ressource pour tous les joueurs (${ecos.length}), brouillard désactivé, constructions en 1 s, vue libre.`, { view: true }); // (étape 446 : + « view on »)
    }
    if (words.length === 1 && words[0] === 'alert') { // (étape 561 : « alert » — l'alerte « Ta base est attaquée ! », chez lui seul, pour la tester)
      return reply(true, 'Alerte d\'attaque déclenchée.', { alert: true });
    }
    const all = words.length === 3 && words[2] === 'all' && /^ressources?$/.test(words[0]); // (étape 377 : « ressources N all » — à tout le monde)
    if (words.length !== 2 && !all) return reply(false, 'Commande inconnue (god, alert, ressources N [all], <ressource> N, time N, brouillard 0|1, phase nom, view on|off).');
    const [cmd0, arg] = words, cmd = cmd0 === 'ressource' ? 'ressources' : cmd0; // (« ressource » ou « ressources »)
    if (cmd === 'view') { // (étape 446 : « view on » — la caméra recule sur toute la carte et zoome très près ; « view off » : normale)
      if (arg !== 'on' && arg !== 'off') return reply(false, 'Usage : view on ou view off.');
      return reply(true, arg === 'on' ? 'Vue libre : toute la carte, zoom très rapproché.' : 'Caméra normale.', { view: arg === 'on' });
    }
    this.log('cheat', room.code, player.id, cmd, arg);
    // Étape 436 : « petrole 400 » — s'octroyer N d'une ressource (ajoutés à ce qu'on a) : ouvriers, bois, charbon, pétrole, uranium, cristal (étape 500 : plus d'or)
    const ONE = { ouvrier: 'workers', ouvriers: 'workers', bois: 'wood', charbon: 'coal', petrole: 'oil', uranium: 'uranium', cristal: 'crystal', cristaux: 'crystal' };
    if (ONE[cmd]) {
      const n = Number(arg);
      if (!/^\d{1,7}$/.test(arg) || !Number.isInteger(n)) return reply(false, `Usage : ${cmd} N (N de 0 à 9999999).`);
      const eco = this.#economyOf(room, player, now);
      if (!eco) return reply(false, game.pause ? 'Partie en pause.' : 'Impossible maintenant.');
      this.#settle(eco, now);
      const k = ONE[cmd];
      if (k === 'workers') eco.workers += n; else eco.stock[k] = (eco.stock[k] ?? 0) + n;
      this.#announceEconomy(room, now);
      const total = k === 'workers' ? eco.workers : Math.floor(eco.stock[k]);
      return reply(true, `+${n} ${k === 'workers' ? 'ouvriers' : zones.STOCK_NAMES?.[k] ?? cmd} (total : ${total}).`);
    }
    if (cmd === 'ressources') {
      const n = Number(arg);
      if (!/^\d{1,7}$/.test(arg) || !Number.isInteger(n)) return reply(false, 'Usage : ressources N [all] (N de 0 à 9999999).');
      const mine = this.#economyOf(room, player, now);
      if (!mine) return reply(false, game.pause ? 'Partie en pause.' : 'Impossible maintenant.');
      // (étape 377 : « all » — tous les joueurs encore en jeu, IA comprises ; sinon le maître du salon seul)
      const ecos = all ? Object.entries(game.economy).filter(([id]) => !game.eliminated.includes(id)).map(([, e]) => e) : [mine];
      for (const eco of ecos) {
        this.#settle(eco, now);
        eco.workers = n;
        for (const k of zones.STOCKS) eco.stock[k] = n;
      }
      this.#announceEconomy(room, now);
      return reply(true, `Ouvriers et chaque ressource : ${n}${all ? `, pour tous les joueurs (${ecos.length})` : ''}.`);
    }
    if (cmd === 'time') {
      if (arg === 'off') { delete game.cheatBuildMs; return reply(true, 'Temps de construction normaux.'); }
      const n = Number(arg);
      if (!/^\d{1,4}(\.\d{1,2})?$/.test(arg) || !(n >= 0 && n <= 3600)) return reply(false, 'Usage : time N (secondes, de 0 à 3600) ou time off.');
      game.cheatBuildMs = Math.round(n * 1000);
      return reply(true, `Toutes les constructions : ${n} s (les prochaines).`);
    }
    if (cmd === 'brouillard') {
      if (arg !== '0' && arg !== '1') return reply(false, 'Usage : brouillard 0 (désactivé) ou brouillard 1 (activé).');
      game.noFog = arg === '0';
      this.#announceEconomy(room, now);
      return reply(true, `Brouillard de guerre ${arg === '0' ? 'désactivé' : 'activé'}.`);
    }
    if (cmd === 'phase') {
      const k = zones.CYCLE_PHASES.findIndex((ph) => ph.id === arg);
      if (k < 0) return reply(false, `Phases : ${zones.CYCLE_PHASES.map((ph) => ph.id).join(', ')}.`);
      if (game.noCycle) return reply(false, 'Pas de cycle du temps dans cette partie.');
      if (game.pause) return reply(false, 'Partie en pause.');
      const total = zones.CYCLE_PHASES.reduce((sum, ph) => sum + ph.ms, 0);
      const from = RoomManager.#cycleFrom(game), loop = now >= from ? zones.cyclePhaseAt(now - from).loop : 0;
      game.cycleFrom = now - (loop * total + zones.CYCLE_PHASES.slice(0, k).reduce((sum, ph) => sum + ph.ms, 0)); // (le début de cette phase, maintenant ; même tour du cycle)
      this.#announceEconomy(room, now);
      return reply(true, `Phase : ${zones.CYCLE_PHASES[k].name ?? arg}.`);
    }
    return reply(false, 'Commande inconnue (god, alert, ressources N [all], <ressource> N, time N, brouillard 0|1, phase nom, view on|off).');
  }

  /** Étape 376 : durée d'une construction — celle imposée par la commande « time » (console de développement), sinon la normale. */
  #bms(game, key, owner = null, at = null) { // (étape 462 : owner, at — la prospérité d'Atlasien pendant l'Abondance)
    if (game?.cheatBuildMs !== undefined) return game.cheatBuildMs;
    // (étape 470 : seulement les unités — nouvelles armées et soldats, pas les niveaux de tourelle —, pendant l'Abondance et le Crépuscule)
    const ms = zones.buildMs(key), k = owner ? zones.heroPerk(game, owner, 'prosperity', 1) : 1;
    const unit = (key.startsWith('army:') || key.startsWith('soldier:')) && key !== 'soldier:turret';
    return k > 1 && unit && this.#prosperous(game, at ?? Date.now()) ? Math.round(ms / k) : ms;
  }
  /** Étape 462 : l'heure `now` est-elle dans une Abondance (avec le cycle du temps) ? */
  #abundance(game, now) { return !!this.cycle && !game?.noCycle && zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).phase.id === 'abondance'; }
  /** Étape 470 : la prospérité d'Atlasien — pendant l'Abondance et le Crépuscule (pas l'Obscurité). */
  #prosperous(game, now) { return !!this.cycle && !game?.noCycle && zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).phase.id !== 'obscurite'; }

  setName(room, player, rawName) {
    if (room.phase !== 'lobby') return fail('bad_phase');

    const cleaned = cleanName(rawName);
    if (!cleaned.ok || cleaned.name === null) return fail('bad_name');

    player.name = this.#uniqueName(room, cleaned.name, player.id);
    room.broadcast({ type: 'player_renamed', playerId: player.id, name: player.name });
    return { ok: true };
  }

  /**
   * Étape 115 : l'hôte choisit ce qu'il y a dans une case libre du salon : `value` = 'open' (libre) ou un niveau d'IA
   * ('easy', 'normal', 'hard'). Une case occupée par un joueur humain ne se change pas.
   */
  setSlot(room, player, msg = {}) {
    if (room.hostId !== player.id) return fail('not_host');
    if (room.phase !== 'lobby') return fail('bad_phase');
    if (room.countdown) return fail('starting');
    if (!room.def.slots) return fail('bad_message');
    const { slot, value } = msg;
    if (!Number.isInteger(slot) || slot < 0 || slot >= room.def.maxPlayers) return fail('bad_message');
    if (value !== 'open' && !Object.hasOwn(zones.BOT_LEVELS, value)) return fail('bad_message');
    if (value !== 'open' && room.def.bots === false) return fail('bad_message'); // (étape 655 : Le Grand Pillage — pas d'IA dans le salon : le jeu a ses niveaux)
    const there = [...room.players.values()].find((p) => p.slot === slot);
    if (there && !there.bot) return fail('slot_taken');
    if (value === 'open') {
      if (there) { room.players.delete(there.id); room.broadcast({ type: 'player_left', playerId: there.id }); }
      return { ok: true };
    }
    if (there) { // une IA change de niveau
      there.bot = value;
      room.broadcast({ type: 'player_updated', player: there.toPublic() });
      return { ok: true };
    }
    const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    const name = zones.BOT_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? this.#uniqueName(room, 'IA', null);
    const bot = new Player(name, room.nextOrder++);
    Object.assign(bot, { bot: value, slot, connected: true, team: room.freeTeam(), color: room.freeColor(slot) }); // (étape 180 : une équipe restante, au hasard ; étape 384 : une couleur libre)
    room.players.set(bot.id, bot);
    room.broadcast({ type: 'player_joined', player: bot.toPublic() });
    this.log('IA ajoutée', room.code, bot.id, value);
    return { ok: true };
  }

  /**
   * Étape 180 : choisir une équipe dans le salon. Chacun choisit la sienne ; l'hôte peut choisir celle de tout le monde
   * (joueurs et IA). msg = { playerId?, team } (sans playerId : la sienne).
   */
  setTeam(room, player, msg = {}) {
    if (room.phase !== 'lobby') return fail('bad_phase');
    if (room.countdown) return fail('starting');
    if (!room.def.placement) return fail('bad_message');
    const targetId = msg.playerId ?? player.id;
    if (typeof targetId !== 'string' || typeof msg.team !== 'string' || !zones.PLAYABLE_TEAMS.includes(msg.team)) return fail('bad_message'); // (étape 487 : pas les Dieux-rois masqués)
    const target = room.players.get(targetId);
    if (!target) return fail('bad_message');
    if (target.id !== player.id && room.hostId !== player.id) return fail('not_allowed_team');
    if (target.team === msg.team) return { ok: true };
    // (étape 454 : plusieurs joueurs peuvent choisir le même Dieu-roi)
    target.team = msg.team;
    room.broadcast({ type: 'player_updated', player: target.toPublic() });
    return { ok: true };
  }

  /**
   * Étape 384 : choisir sa couleur dans le salon (msg.color : 0 à 5), si personne ne l'a déjà. L'hôte choisit aussi celle des IA.
   */
  setColor(room, player, msg = {}) {
    if (room.phase !== 'lobby') return fail('bad_phase');
    if (room.countdown) return fail('starting');
    if (!room.def.slots) return fail('bad_message');
    const targetId = msg.playerId ?? player.id, color = msg.color;
    if (typeof targetId !== 'string' || !Number.isInteger(color) || color < 0 || color >= zones.PLAYER_COLOR_COUNT) return fail('bad_message'); // (étape 385 : 12 couleurs)
    const target = room.players.get(targetId);
    if (!target) return fail('bad_message');
    if (target.id !== player.id && !(target.bot && room.hostId === player.id)) return fail('not_allowed_color');
    if (room.def.colors && !room.def.colors.includes(color)) return fail('bad_color'); // (étape 743 : pas une couleur de ce jeu)
    if (target.color === color) return { ok: true };
    if ([...room.players.values()].some((p) => p !== target && p.color === color)) return fail('color_taken');
    target.color = color;
    room.broadcast({ type: 'player_updated', player: target.toPublic() });
    return { ok: true };
  }

  /** Étape 285 : le Dieu-roi de chaque joueur : { idJoueur: Dieu-roi }. Étape 454 : plusieurs joueurs peuvent avoir le même. */
  static #uniqueHeroes(room) {
    const out = {};
    for (const p of room.sortedPlayers()) {
      if (!p.team) p.team = zones.TEAMS[0];
      out[p.id] = p.team;
    }
    return out;
  }

  /** Les conditions pour lancer une partie : null si tout va bien, sinon le code d'erreur. */
  #startProblem(room) {
    if (room.phase !== 'lobby') return 'bad_phase';
    if (room.def.placement && room.players.size < 2) return 'not_enough_players';
    if (room.def.pillage && !this.solo && room.humans().length < 2) return 'not_enough_players'; // (étape 665 : Le Grand Pillage — en multijoueur, au moins deux joueurs ; seul : la partie solo)
    // (étape 454 : le même Dieu-roi pour tous est permis — plus de condition « deux Dieux-rois différents »)
    return null;
  }

  /**
   * L'hôte lance la partie. Étape 182 : (jeux à places) un compte à rebours de `startCountdownMs` dans le salon, puis la
   * partie ; l'hôte peut l'annuler en relançant pendant le compte à rebours. Pendant ce temps, le salon est figé.
   */
  startGame(room, player) {
    if (room.hostId !== player.id) return fail('not_host');
    if (room.countdown) { this.#cancelCountdown(room, 'host'); return { ok: true, cancelled: true }; }
    const problem = this.#startProblem(room);
    if (problem) return fail(problem);
    // (étape 734 : Tourelle shoot aussi — le même compte à rebours que la Guerre des Dieux-Rois, avant l'écran de chargement)
    const countdownMs = room.def.pillage ? (this.pillageCountdownMs ?? this.startCountdownMs) : room.def.placement ? this.startCountdownMs : 0;
    if (countdownMs > 0) {
      const now = Date.now();
      room.countdown = { endsAt: now + countdownMs, timer: setTimeout(() => this.#endCountdown(room), countdownMs) };
      room.broadcast({ type: 'start_countdown', endsAt: room.countdown.endsAt, serverTime: now });
      this.log('compte à rebours', room.code);
      return { ok: true };
    }
    return this.#launch(room);
  }

  #cancelCountdown(room, reason) {
    if (!room.countdown) return;
    clearTimeout(room.countdown.timer);
    room.countdown = null;
    room.broadcast({ type: 'start_cancelled', reason });
  }

  #endCountdown(room) {
    if (!room.countdown) return;
    clearTimeout(room.countdown.timer);
    room.countdown = null;
    const problem = this.#startProblem(room);
    if (problem) { room.broadcast({ type: 'start_cancelled', reason: problem }); return; }
    this.#launch(room);
  }

  /** Étape 182 : un joueur a fini de charger la partie (écran de chargement). Quand tous sont prêts, elle part. */
  loaded(room, player) {
    const g = room.game;
    if (room.phase !== 'playing' || !g?.loading) return fail('bad_phase');
    if (!g.loading.ready.includes(player.id)) g.loading.ready.push(player.id);
    room.broadcast({ type: 'loading', ready: g.loading.ready });
    this.#maybeGo(room);
    return { ok: true };
  }

  #maybeGo(room) {
    const g = room.game;
    if (!g?.loading || g.loading.go) return;
    const waiting = room.humans().filter((p) => p.connected && !g.loading.ready.includes(p.id));
    if (waiting.length === 0) this.#go(room);
  }

  /** Tout le monde est prêt (ou le délai de chargement est passé) : la partie commence dans GO_MS. */
  #go(room) {
    const g = room.game;
    if (!g?.loading || g.loading.go) return;
    const now = Date.now();
    const startAt = Math.max(now + GO_MS, (g.loading.from ?? now) + this.loadMinMs); // (étape 184 : au moins loadMinMs d'écran de chargement)
    g.loading.go = true;
    clearTimeout(room.loadTimer);
    g.startAt = startAt;
    for (const eco of Object.values(g.economy ?? {})) { eco.at = startAt; if (eco.zone) eco.zone.at = startAt; }
    if (g.pillage) { // (étape 665 : Le Grand Pillage — le niveau commence à la fin de l'écran de chargement)
      pillage.delayStart(g, startAt);
      room.broadcast({ type: 'game_go', startAt, serverTime: now });
      room.broadcast(pillage.armiesMessage(g, now)); g.sentAt = now; g.dirty = false;
      this.log('tout le monde est prêt', room.code);
      return;
    }
    clearTimeout(room.placeTimer);
    room.placeTimer = setTimeout(() => this.#finishPlacement(room), startAt - now);
    room.broadcast({ type: 'game_go', startAt, serverTime: now });
    this.log('tout le monde est prêt', room.code);
  }

  #launch(room) {
    const now = Date.now();
    if (room.def.pillage) return this.#launchPillage(room, now);
    const placeMs = room.def.placement && this.waitLoading ? LOAD_MAX_MS : this.placeMs; // (étape 182 : on attend que tous aient chargé)
    const spawns = {};
    room.sortedPlayers().forEach((p, i) => { spawns[p.id] = p.color !== null ? p.color + 1 : p.slot !== null ? p.slot + 1 : i + 1; }); // couleur : celle choisie dans le salon (étape 384), sinon sa place

    room.phase = 'playing';
    room.game = { spawns, startAt: now + COUNTDOWN_MS };
    room.bots = room.sortedPlayers().filter((p) => p.bot).map((p) => new Bot(this, room, p)); // leurs « cerveaux »
    if (room.def.placement) {
      // Départ : chaque joueur reçoit au hasard l'un des 6 points d'ancrage FIXES de la carte (hexagone).
      // `startAt` : la fin des 3 s pendant lesquelles chacun voit son point de départ.
      const resources = zones.mapResources(); // toutes les ressources sont fixes (étape 81)
      const spots = zones.startSpots(room.sortedPlayers().length, Math.random);
      const startZones = Object.fromEntries(room.sortedPlayers().map((p, i) => [p.id, spots[i]]));
      // Économie : chaque joueur démarre avec ses ouvriers. Chaque stock valait `stock[k]` à l'instant `at` et monte de `rates[k]`
      // par seconde depuis (le bois ne monte qu'une fois une forêt exploitée).
      const economy = {};
      for (const p of room.sortedPlayers()) {
        economy[p.id] = {
          workers: this.testStart ?? zones.START_WORKERS,
          ccLevel: 1,    // niveau du centre de commandement
          upgrades: [],  // améliorations achetées
          hpMult: 1,     // multiplicateur des PV de ses bâtiments (Renforcer les exploitations : × 2)
          stock: Object.fromEntries(zones.STOCKS.map((k) => [k, this.testStart ?? (k === 'wood' ? zones.START_WOOD : 0)])), // (étape 500 : 50 bois au départ — plus d'or)
          rates: Object.fromEntries(zones.STOCKS.map((k) => [k, 0])),
          at: now + placeMs,
          zone: { radius: zones.ZONE_BASE_RADIUS, at: now + placeMs, from: zones.ZONE_BASE_RADIUS, target: null, index: null },
        };
      }
      room.game = { spawns, startAt: now + placeMs, placeFrom: now, radius: zones.ZONE_RADIUS, zones: startZones, resources, exploited: {}, economy, armies: [], nextArmyId: 1,
        hp: { centers: {}, exploits: {}, towers: {}, mines: {} }, eliminated: [], acc: {}, lastCombat: 0, towers: [], nextTowerId: 1, mines: [], nextMineId: 1, nukes: [], nextNukeId: 1, irradiated: [],
        damageLog: {}, repairs: {}, noFog: !this.fog, builds: [], nextBuildId: 1,
        teams: RoomManager.#uniqueHeroes(room), // (étape 180 : le Dieu-roi de chacun ; étape 285 : un par joueur — chacun pour soi)
        alliances: {}, allyRequests: [], allyCooldown: {}, // (étape 285 : les alliances par les messagers)
        reserves: resources.map(() => ({ left: zones.NODE_RESERVE, rate: 0, at: now })), depleted: [],
        boulders: this.boulders ? Object.fromEntries(zones.boulderNodes(resources).map((i) => [i, zones.BOULDER_HP])) : {},
        rocks: Object.fromEntries(ROCKS.map((k, i) => [i, zones.rockMaxHp(k)])) /* (étape 340 : ceux des ponts, 500) */, decor: Object.fromEntries(DECOR.map((d, i) => [i, zones.NIGHT_DECOR[d.kind].hp])) }; /* (étape 281 : la statue et les ruines : indice dans DECOR -> PV) */ // (étape 201 : rochers du décor : indice -> PV) // (étape 196 : rochers sur des ressources : indice -> PV) // (étape 170 : réserve de chaque ressource ; ressources épuisées) // builds : constructions en cours (étape 106) // repairs : clé de bâtiment -> réparation en cours // idJoueur (centre attaqué) -> { idAttaquant: dégâts infligés à son centre depuis le début }
      room.placeTimer = setTimeout(() => this.#finishPlacement(room), placeMs);
      if (this.waitLoading) { // étape 182 : écran de chargement (les IA sont prêtes tout de suite) ; au plus LOAD_MAX_MS
        room.game.loading = { ready: room.sortedPlayers().filter((p) => p.bot).map((p) => p.id), go: false, from: now };
        const game = room.game;
        clearTimeout(room.loadTimer);
        room.loadTimer = setTimeout(() => { if (room.game === game) this.#go(room); }, LOAD_MAX_MS - GO_MS);
      }
    }
    const { startAt, placeFrom, radius, resources } = room.game;
    for (const p of room.players.values()) { // brouillard : chacun ne connaît que son point de départ
      const v = placeFrom !== undefined ? fog.viewFor(room.game, p.id, now) : null;
      p.send({
        type: 'game_start', spawns, startAt, serverTime: now,
        ...(v && { placeFrom, radius, zones: v.zones, resources, boulders: room.game.boulders ?? {}, rocks: room.game.rocks ?? {}, decor: room.game.decor ?? {}, exploited: v.exploited, economy: v.economy, armies: v.armies, fog: v.fog }),
        ...(room.game.loading && { loading: { ready: room.game.loading.ready } }), // (étape 182)
      });
    }

    this.log('partie lancée', room.code);
    return { ok: true };
  }

  /** Étape 652 : Le Grand Pillage — la carte (sa graine) et l'armée de chacun ; pas de placement, pas de chargement commun. */
  #launchPillage(room, now) {
    room.phase = 'playing';
    room.game = pillage.newGame(room.sortedPlayers(), now);
    if (this.waitLoading) { // (étape 665 : l'écran de chargement, comme la Guerre — la partie part quand tout le monde est prêt)
      room.game.loading = { ready: [], go: false, from: now };
      const game = room.game;
      clearTimeout(room.loadTimer);
      room.loadTimer = setTimeout(() => { if (room.game === game) this.#go(room); }, LOAD_MAX_MS - GO_MS);
    }
    room.bots = []; // (les IA de ce jeu ne sont pas encore prêtes : leur armée attend)
    const { spawns, startAt, seed, armies, mines, warriors, pickups, starts, level, levelFrom, levelAt } = room.game;
    room.broadcast({ type: 'game_start', spawns, startAt, serverTime: now, seed, armies, mines, warriors, pickups, starts, level, levelFrom, levelAt, ...(room.game.loading && { loading: { ready: [] } }) }); // (étape 665 : l'écran de chargement) // (étape 663 : les guerriers) // (étape 659 : les mines du niveau) // (étape 658 : les zones de départ, le décompte du niveau)
    this.log('partie lancée (Tourelle shoot)', room.code, seed);
    return { ok: true };
  }

  endGame(room, player) {
    if (room.hostId !== player.id) return fail('not_host');
    if (room.phase !== 'playing') return fail('bad_phase');

    this.#finish(room, { reason: 'host' });
    return { ok: true };
  }

  /** Les points de départ sont fixes (attribués au lancement) : on ne choisit plus sa zone. */
  placeZone(room, player, msg, now = Date.now()) {
    const game = room.game;
    if (room.phase !== 'playing' || !game || game.placeFrom === undefined) return fail('bad_phase');
    return { ok: false, code: 'not_available', silent: true };
  }

  /** L'économie du joueur, si les actions économiques sont possibles (placement terminé). */
  #economyOf(room, player, now) {
    const game = room.game;
    if (room.phase !== 'playing' || !game || game.placeFrom === undefined || now < game.startAt) return null;
    if (game.eliminated.includes(player.id) || game.over) return null; // joueur éliminé (spectateur) ou partie terminée
    if (game.pause) return null; // partie en pause : plus aucune action
    return game.economy[player.id] ?? null;
  }

  // ---------- Pause ----------

  /** Mettre la partie en pause (pour tout le monde) : n'importe quel joueur encore en lice, ou l'hôte. */
  pause(room, player, now = Date.now()) {
    const game = room.game;
    if (game?.pillage) { // (étape 677 : Tourelle shoot — n'importe quel joueur de la partie, ou l'hôte ; pas pendant le chargement)
      if (room.phase !== 'playing' || game.over || (game.loading && !game.loading.go)) return fail('bad_phase');
      if (game.pause) return fail('paused');
      if (!game.starts.some((z) => z.owner === player.id) && room.hostId !== player.id) return fail('bad_phase');
      game.pause = { by: player.id, byName: player.name, at: now };
      room.broadcast({ type: 'paused', ...game.pause, serverTime: now });
      this.log('pause', room.code, player.id);
      return { ok: true };
    }
    if (room.phase !== 'playing' || !game || game.placeFrom === undefined || now < game.startAt || game.over) return fail('bad_phase');
    if (game.pause) return fail('paused');
    const inGame = !!game.zones[player.id] && !game.eliminated.includes(player.id);
    if (!inGame && room.hostId !== player.id) return fail('bad_phase'); // spectateur (éliminé) : il regarde seulement
    game.pause = { by: player.id, byName: player.name, at: now };
    room.broadcast({ type: 'paused', ...game.pause, serverTime: now });
    this.log('pause', room.code, player.id);
    return { ok: true };
  }

  /**
   * Relancer la partie : seulement l'hôte (le maître absolu) ou le joueur qui a mis la pause. Toutes les heures de la partie
   * (productions, zones qui grandissent, armées en marche, combat) sont décalées de la durée de la pause : rien n'a bougé.
   */
  resume(room, player, now = Date.now()) {
    const game = room.game;
    if (room.phase !== 'playing' || !game) return fail('bad_phase');
    if (!game.pause) return fail('not_paused');
    if (Object.keys(game.dropped ?? {}).length) return fail('player_dropped'); // (étape 259 : on attend un joueur déconnecté, ou son exclusion)
    if (player.id !== room.hostId && player.id !== game.pause.by) return fail('not_allowed');
    this.#unpause(room, now, player);
    this.log('reprise', room.code, player.id);
    return { ok: true };
  }

  /** La reprise elle-même (étape 259 : aussi automatique, au retour d'un joueur déconnecté) : tout est décalé de la pause. */
  #unpause(room, now, player = null) {
    const game = room.game;
    const d = Math.max(0, now - game.pause.at);
    if (game.pillage) { // (étape 677 : Tourelle shoot — tout est décalé de la pause, puis la nouvelle situation pour tous)
      pillage.shiftTimes(game, d);
      game.pause = null;
      room.broadcast({ type: 'resumed', by: player?.id ?? null, byName: player?.name ?? null, serverTime: now });
      room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
      return;
    }
    game.cycleFrom = (game.cycleFrom ?? game.startAt + zones.CYCLE_DELAY_MS) + d; // (étape 258 : le cycle du temps s'arrête pendant la pause)
    for (const eco of Object.values(game.economy)) {
      eco.at += d;
      if (eco.zone) eco.zone.at += d;
      if (eco.shieldReadyAt) eco.shieldReadyAt += d; // (étape 449 : le bouclier de Valérion)
      if (eco.stormReadyAt) eco.stormReadyAt += d; // (étape 477 : sa recharge)
      if (eco.invisReadyAt) eco.invisReadyAt += d; // (étape 480 : l'invisibilité d'Akhenor)
      if (eco.blazeReadyAt) eco.blazeReadyAt += d; // (étape 489 : la déflagration de Kleomène)
      if (eco.eyeReadyAt) eco.eyeReadyAt += d; // (étape 496 : l'œil de Néoptis)
      if (eco.eyeUntil) eco.eyeUntil += d;
    }
    for (const st of game.storms ?? []) st.at += d; // (étape 476 : l'orage de Childéric reprend après la pause — étape 489 : une seule fois, plus une par joueur)
    for (const b of game.blazes ?? []) { b.from += d; b.until += d; } // (étape 489 : le brasier de Kleomène)
    for (const a of game.armies) {
      a.at += d;
      if (a.quakeUntil) a.quakeUntil += d;
      if (a.quakeReadyAt) a.quakeReadyAt += d;
      if (a.sabotageReadyAt) a.sabotageReadyAt += d;
      if (a.buryUntil) { a.buryUntil += d; a.buryFrom += d; } // (étape 236)
      if (a.arriveAt) a.arriveAt += d; // (étape 265 : l'arrivée d'un convoi d'ouvriers)
      if (a.mad) { a.mad.until += d; if (a.mad.next) a.mad.next += d; } // (étape 279 : la folie)
      if (a.burnUntil) a.burnUntil += d; // (étape 489 : la brûlure)
    }
    for (const k of Object.keys(game.regrow ?? {})) game.regrow[k] += d; // (étape 281 : le décor qui doit réapparaître)
    for (const al of Object.values(game.alliances ?? {})) al.until += d; // (étape 285 : les alliances, les demandes, l'attente avant de se reproposer)
    for (const r of game.allyRequests ?? []) r.until += d;
    for (const k of Object.keys(game.allyCooldown ?? {})) game.allyCooldown[k] += d;
    for (const k of Object.keys(game.emerging ?? {})) game.emerging[k] += d; // (étape 265 : un gisement qui sort de terre)
    if (game.crystal?.vanishAt) game.crystal.vanishAt += d;
    for (const sb of Object.values(game.sabotaged ?? {})) sb.until += d; // le blocage reprend où il s'était arrêté
    for (const c of Object.values(game.pillaged ?? {})) { c.since += d; c.until += d; } // (étape 381 : le détournement reprend où il s'était arrêté)
    for (const n of game.nukes ?? []) { n.at += d; if (n.until) n.until += d; if (n.last) n.last += d; } // la foudre reprend où elle s'était arrêtée
    for (const sh of game.shots ?? []) sh.at += d; // (étape 154 : tirs en vol)
    for (const imp of game.impacts ?? []) imp.at += d; // (étape 262 : météorites et tonnerres en chute)
    if (game.lastDark) game.lastDark += d;
    for (const m of game.mines ?? []) if (m.armAt) m.armAt += d; // (étape 234)
    for (const b of game.builds ?? []) { b.from += d; b.until += d; if (b.lastAt) b.lastAt += d; } // les constructions aussi (et les commandes de soldats)
    for (const t of game.towers ?? []) if (t.path) t.at += d; // (étape 162 : une caserne en marche reprend où elle en était)
    for (const t of game.towers ?? []) if (t.buildUntil) t.buildUntil += d;
    if (game.lastCombat) game.lastCombat += d;
    for (const r of game.reserves ?? []) if (r) r.at += d; // (étape 170 : la réserve ne s'est pas vidée pendant la pause)
    game.pause = null;
    room.broadcast({ type: 'resumed', by: player?.id ?? null, byName: player?.name ?? null, serverTime: now });
    this.#announceEconomy(room, now);
  }

  // ---------- Étape 259 : joueurs déconnectés en pleine partie ----------
  // Un joueur encore en jeu perd sa connexion : la partie se met en pause pour tous (sauf si elle l'était déjà) et chacun voit
  // le compte à rebours de sa reconnexion. Au bout de DROP_KICK_MS, les autres peuvent l'exclure (il compte alors comme parti) ;
  // s'il revient avant, ou quand tous les déconnectés sont revenus ou exclus, la partie reprend toute seule (sauf pause d'un
  // joueur). Sans personne pour l'exclure, il est retiré au bout de DROP_MAX_MS.

  /** Le joueur compte-t-il dans la partie (en jeu, pas éliminé, partie en cours) ? */
  #inPlay(room, player) {
    const g = room.game;
    return room.phase === 'playing' && !!g?.zones?.[player.id] && g.placeFrom !== undefined && !g.over && !g.eliminated.includes(player.id) && !player.bot;
  }

  #announceDropped(room, now) {
    const g = room.game;
    const list = Object.entries(g?.dropped ?? {}).map(([id, d]) => ({ id, name: d.name, at: d.at, kickAt: d.at + DROP_KICK_MS }));
    room.broadcast({ type: 'dropped', players: list, serverTime: now });
  }

  #dropPlayer(room, player, now) {
    const g = room.game;
    (g.dropped ??= {})[player.id] = { at: now, name: player.name };
    if (!g.pause && now >= g.startAt) { // (pendant le placement, rien à mettre en pause)
      g.pause = { by: null, byName: null, at: now, system: true };
      room.broadcast({ type: 'paused', ...g.pause, serverTime: now });
    }
    this.#announceDropped(room, now);
    this.log('joueur déconnecté en partie', room.code, player.id);
  }

  /** Le joueur n'est plus attendu (revenu ou exclu) : la partie reprend quand plus personne ne l'est. */
  #undrop(room, playerId, now) {
    const g = room.game;
    if (!g?.dropped?.[playerId]) return;
    delete g.dropped[playerId];
    if (!Object.keys(g.dropped).length && g.pause?.system && !g.over) this.#unpause(room, now);
    this.#announceDropped(room, now);
  }

  /** Exclure un joueur déconnecté depuis au moins DROP_KICK_MS (n'importe quel autre joueur en jeu, ou l'hôte). */
  kickDropped(room, player, msg, now = Date.now()) {
    const g = room.game;
    const id = msg?.playerId;
    const d = typeof id === 'string' ? g?.dropped?.[id] : null;
    if (!d) return fail('bad_message');
    if (id === player.id || (!this.#inPlay(room, player) && room.hostId !== player.id)) return fail('not_allowed');
    if (now - d.at < DROP_KICK_MS) return fail('too_early');
    const target = room.players.get(id);
    this.#undrop(room, id, now);
    if (target) this.#remove(room, target);
    this.log('joueur exclu', room.code, id, 'par', player.id);
    return { ok: true };
  }

  /** Encaisse la production depuis la dernière mise à jour : le stock redevient exact à l'instant `now`. */
  #settle(eco, now) {
    const g = ECO_GAME.get(eco);
    const seconds = zones.productiveMs(g && !g.noCycle ? RoomManager.#cycleFrom(g) : null, eco.at, now) / 1000;
    const full = Math.max(0, now - eco.at) / 1000; // (étape 264 : les cristaux luminescents produisent normalement dans l'Obscurité ; étape 287 : le reste, deux fois moins vite)
    for (const k of zones.STOCKS) eco.stock[k] = Math.round((eco.stock[k] + eco.rates[k] * (k === 'crystal' ? full : seconds)) * 1000) / 1000;
    eco.at = now;
  }

  /** Étape 262 : début du cycle du temps (heure du serveur) — 1 min après le début de la partie, décalé par les pauses. */
  static #cycleFrom(game) { return game.cycleFrom ?? (game.startAt ?? 0) + zones.CYCLE_DELAY_MS; }
  static #isDark(game, now) { return !!game?.hp && !game.noCycle && zones.isDarkAt(RoomManager.#cycleFrom(game), now); }

  /**
   * Étape 262 : les événements de l'Obscurité — météorites (unités et bâtiments) et tonnerre du chaos (unités seulement),
   * n'importe où sur l'île, pendant toute la phase. Chacun est annoncé à tous dès son départ (sa chute se voit), ses dégâts
   * tombent à l'impact (combat). Renvoie true si quelque chose a été lancé.
   */
  #darkStep(room, now) {
    const game = room.game;
    const dt = game.lastDark ? Math.min(1, (now - game.lastDark) / 1000) : 0;
    game.lastDark = now;
    const darkNow = !!(dt > 0) && RoomManager.#isDark(game, now);
    if (darkNow !== !!game.wasDark) { // (étape 264 : début / fin : à annoncer)
      game.wasDark = darkNow; room.ecoDirty = true;
      if (!darkNow) { delete game.visionMult; delete game.visionMultFor; this.#nightEnds(game, now); } // (étape 279 : objets, marques, gardes : fin de la nuit)
      else this.#convoysHome(game, (a) => a.convoy?.index !== undefined && game.resources[a.convoy.index]?.[0] !== 'crystal', now); // (étape 265 : les ouvriers en route vers une exploitation rentrent)
    }
    if (game.crystal && dt > 0) this.#crystalStep(room, darkNow, now); // (étape 265 : le gisement de cristaux s'enfonce et disparaît à la fin de l'Obscurité)
    if (dt > 0 && this.#madStep(game, now)) room.ecoDirty = true; // (étape 279 : armées prises de folie)
    if (dt > 0 && this.#regrowStep(game, now)) room.ecoDirty = true; // (étape 281 : le décor détruit réapparaît pendant l'Abondance)
    for (const e of Object.values(game.economy)) { // (étape 496 : l'œil de Néoptis se referme — sa vue retrouve le brouillard)
      if (e.eyeUntil && now >= e.eyeUntil) { delete e.eyeUntil; room.ecoDirty = true; }
    }
    if (dt > 0 && this.#voidStep(game, darkNow, now)) room.ecoDirty = true; // (étape 496 : Néoptis — les ennemis ralentis dans sa zone)
    { // (étape 480 : Akhenor — ses unités vont plus vite pendant l'Obscurité, y compris celles qui naissent pendant)
      for (const a of game.armies) {
        const f = darkNow ? zones.heroPerk(game, a.owner, 'darkSpeed', 1) : 1;
        if ((a.fastF ?? 1) !== f) { this.#fastFactor(a, f, now); room.ecoDirty = true; }
      }
    }
    if (!darkNow) return false;
    if (this.#guardStep(game, now)) room.ecoDirty = true; // (étape 279 : Thibalde — la garde des traîtres)
    const b = (this.landBox ??= landBounds());
    const out = [];
    // Étape 263 : un seul événement par Obscurité, tiré au hasard à son début, qui dure toute la phase
    const loop = zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).loop;
    if (game.darkEvent?.loop !== loop) {
      const kinds = Object.keys(zones.DARK_EVENTS).filter((k) => !zones.DARK_EVENTS[k].always); // (étape 267 : les cristaux, à chaque fois)
      const order = zones.DARK_EVENT_ORDER.filter((k) => kinds.includes(k)); // (étape 287 : dans l'ordre — tonnerre, météorites —, en boucle)
      game.darkEvent = { loop, kind: game.forceDarkEvent ?? this.testDarkEvent ?? order[((loop % order.length) + order.length) % order.length] };
      this.log('obscurité', room.code, game.darkEvent.kind);
      room.ecoDirty = true;
      this.#spawnCrystal(room, now); // (étape 267 : à chaque Obscurité, un gisement de cristaux luminescents émerge au centre)
      game.relics = []; // (étape 317 : plus d'objets de la nuit — amphores, statues… : pendant l'Obscurité, seuls les monuments neutres se récoltent)
    }
    delete game.visionMult; delete game.visionMultFor; // (étape 649 : plus d'éclipse — la vision reste normale)
    for (const [kind, ev] of Object.entries(zones.DARK_EVENTS)) {
      if (kind !== game.darkEvent.kind || !ev.perMin) continue;
      let n = (ev.perMin / 60) * dt;
      while (n > 0) {
        if (Math.random() >= Math.min(1, n)) break; // (en moyenne perMin par minute)
        n -= 1;
        let x = 0, z = 0, ok = false;
        for (let k = 0; k < 20 && !ok; k++) { x = b.minX + Math.random() * (b.maxX - b.minX); z = b.minZ + Math.random() * (b.maxZ - b.minZ); ok = isLand(x, z); }
        if (!ok) continue;
        const u = Math.random() ** 1.6; // (plus souvent petites)
        const r = ev.rMin + (ev.rMax - ev.rMin) * u;
        const dmg = Math.round(ev.dmgMin + (ev.dmgMax - ev.dmgMin) * u);
        const imp = { id: (game.nextImpactId = (game.nextImpactId ?? 0) + 1), kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: Math.round(r * 100) / 100, dmg, at: now + ev.fallMs };
        (game.impacts ??= []).push(imp);
        out.push(imp);
      }
    }
    if (out.length) room.broadcast({ type: 'sky', events: out, serverTime: now });
    return out.length > 0;
  }

  /** Étape 279 : fin de l'Obscurité — les objets tombent en poussière, les marques s'effacent, la garde de Thibalde relâche. */
  #nightEnds(game, now) {
    game.relics = [];
    for (const a of game.armies) {
      if (RoomManager.#cursed(a.target)) a.target = null; // (étape 281 : le décor n'est plus destructible)
      if (RoomManager.#cursed(a.autoTarget)) a.autoTarget = null;
      delete a.marked;
      delete a.invisible; // (étape 480 : l'invisibilité d'Akhenor ne dure que l'Obscurité)
      if (a.guardBy !== undefined) { this.#speedFactor(a, 1, now); delete a.guardBy; }
    }
  }

  /** Étape 480 : le facteur de vitesse d'Akhenor la nuit (× darkSpeed ; 1 : rien), en recalant la position (elle continue sa route). */
  #fastFactor(a, f, now) {
    const p = zones.armyPosAt(a, now);
    a.x = Math.round(p.x * 100) / 100; a.z = Math.round(p.z * 100) / 100;
    a.path = a.path && !p.arrived ? a.path.slice(p.leg) : null;
    a.at = now;
    a.speed = (a.speed / (a.fastF ?? 1)) * f;
    if (f === 1) delete a.fastF; else a.fastF = f;
  }
  /** Étape 279 : change le facteur de vitesse d'une armée (ralentie : < 1), en recalant sa position (elle continue sa route). */
  #speedFactor(a, f, now) {
    const p = zones.armyPosAt(a, now);
    a.x = Math.round(p.x * 100) / 100; a.z = Math.round(p.z * 100) / 100;
    a.path = a.path && !p.arrived ? a.path.slice(p.leg) : null;
    a.at = now;
    a.speed = (a.speed / (a.slowF ?? 1)) * f;
    if (f === 1) delete a.slowF; else a.slowF = f;
  }

  /**
   * Étape 496 : Néoptis — pendant l'Obscurité, une unité ennemie dans sa zone d'influence va `voidSlow` fois moins vite (a.voidF,
   * a.voidBy) ; hors de sa zone, ou l'Obscurité finie, elle reprend sa vitesse. Renvoie true si quelque chose a changé.
   */
  #voidStep(game, darkNow, now) {
    const lords = darkNow ? Object.keys(game.zones).filter((id) => !game.eliminated.includes(id) && !game.fallen?.[id] && zones.heroPerk(game, id, 'voidSlow')) : [];
    if (!lords.length && !game.armies.some((a) => a.voidF !== undefined)) return false;
    if (lords.length && now - (game.lastVoid ?? 0) < 250) return false;
    game.lastVoid = now;
    let changed = false;
    const zonesOf = new Map(lords.map((id) => [id, this.#influenceOf(game, id, now)]));
    for (const a of game.armies) {
      const p = lords.length ? zones.armyPosAt(a, now) : null;
      const by = lords.find((id) => !zones.allied(game, id, a.owner) && zones.inInfluence(zonesOf.get(id), p.x, p.z, 0)) ?? null;
      const f = by === null ? 1 : zones.heroPerk(game, by, 'voidSlow');
      if ((a.voidF ?? 1) === f && (a.voidBy ?? null) === by) continue;
      const pp = zones.armyPosAt(a, now);
      a.x = Math.round(pp.x * 100) / 100; a.z = Math.round(pp.z * 100) / 100;
      a.path = a.path && !pp.arrived ? a.path.slice(pp.leg) : null;
      a.at = now;
      a.speed = (a.speed / (a.voidF ?? 1)) * f;
      if (f === 1) { delete a.voidF; delete a.voidBy; } else { a.voidF = f; a.voidBy = by; }
      changed = true;
    }
    return changed;
  }

  /**
   * Étape 279 : Thibalde, « la garde des traîtres » — pendant l'Obscurité, une armée ennemie dans sa zone d'influence lui est
   * révélée (même hors de sa vision) et ralentie (× nightGuard). Renvoie true si quelque chose a changé.
   */
  #guardStep(game, now) {
    const guards = Object.keys(game.zones).filter((id) => !game.eliminated.includes(id) && zones.heroPerk(game, id, 'nightGuard'));
    if (!guards.length && !game.armies.some((a) => a.guardBy !== undefined)) return false;
    if (now - (game.lastGuard ?? 0) < 400) return false;
    game.lastGuard = now;
    let changed = false;
    const zonesOf = new Map(guards.map((id) => [id, this.#influenceOf(game, id, now)]));
    for (const a of game.armies) {
      if (zones.isConvoy(a)) continue;
      const p = zones.armyPosAt(a, now);
      const by = guards.find((id) => !zones.allied(game, id, a.owner) && zones.inInfluence(zonesOf.get(id), p.x, p.z, 0)) ?? null;
      if ((a.guardBy ?? null) === by) continue;
      changed = true;
      if (by === null) { this.#speedFactor(a, 1, now); delete a.guardBy; continue; }
      a.guardBy = by;
      this.#speedFactor(a, zones.heroPerk(game, by, 'nightGuard'), now);
    }
    return changed;
  }

  /**
   * Étape 279 : la folie — une armée frappée par un esprit (objet de la nuit) pendant NIGHT_RELICS.madnessMs : contrôlée par
   * Séléna (mad.by : elle lui appartient le temps de la folie), ou incontrôlable (elle frappe l'armée la plus proche, même
   * alliée, ou erre). À la fin, elle revient à son propriétaire, à l'arrêt. Renvoie true si quelque chose a changé.
   */
  #madStep(game, now) {
    let changed = false;
    for (const a of [...game.armies]) {
      const m = a.mad;
      if (!m) continue;
      if (now >= m.until || (m.by && game.eliminated.includes(m.by))) {
        if (m.by) {
          if (game.eliminated.includes(m.owner)) { game.armies = game.armies.filter((q) => q !== a); changed = true; continue; }
          a.owner = m.owner;
        }
        delete a.mad;
        a.target = null; a.autoTarget = null; this.#chase.delete(a); this.#halt(a, now);
        changed = true;
        continue;
      }
      if (m.by || now < (m.next ?? 0)) continue;
      m.next = now + 1500;
      const p = zones.armyPosAt(a, now);
      let best = null, bd = 30;
      for (const q of game.armies) {
        if (q === a || zones.isConvoy(q)) continue;
        const qp = zones.armyPosAt(q, now), d = Math.hypot(qp.x - p.x, qp.z - p.z);
        if (d < bd) { bd = d; best = q; }
      }
      if (best && zones.canAttack(a)) { if (a.target?.id !== best.id) { a.target = { kind: 'army', id: best.id }; a.repathAt = 0; this.#chase.set(a, { auto: false, leash: null, lastSeen: null }); changed = true; } continue; }
      a.target = null;
      const ang = Math.random() * Math.PI * 2, dx = p.x + Math.cos(ang) * 8, dz = p.z + Math.sin(ang) * 8;
      if (!isLand(dx, dz)) continue;
      this.#halt(a, now);
      const path = pathfind.findPath(a.x, a.z, dx, dz, this.#obstacles(game));
      if (path) { a.path = path; a.at = now; changed = true; }
    }
    return changed;
  }

  /**
   * Étape 279 : un objet de la nuit brisé par `owner` (avec l'armée `army`) : un sort (NIGHT_RELICS.spellChance — sauf pour
   * Thibalde) ou des ressources. Renvoie l'événement à annoncer.
   */
  #breakRelic(game, relic, owner, army, now) {
    const R = zones.NIGHT_RELICS, type = R.types[relic.type];
    const ev = { kind: 'relic', id: relic.id, type: relic.type, x: relic.x, z: relic.z, to: owner ?? null };
    const spell = army && !army.dark && !zones.heroPerk(game, owner, 'relicSafe') && Math.random() < R.spellChance;
    if (spell) {
      ev.army = army.id;
      if (Math.random() < 0.5) { army.marked = true; ev.spell = 'mark'; return ev; } // (visible de Séléna jusqu'à la fin de l'Obscurité)
      ev.spell = 'madness';
      const p = zones.armyPosAt(army, now);
      const selenas = Object.keys(game.zones).filter((id) => id !== owner && !game.eliminated.includes(id) && !zones.allied(game, id, owner) && zones.heroPerk(game, id, 'relicMadness'));
      const by = selenas.sort((u, v) => Math.hypot(game.zones[u][0] - p.x, game.zones[u][1] - p.z) - Math.hypot(game.zones[v][0] - p.x, game.zones[v][1] - p.z))[0] ?? null;
      this.#halt(army, now);
      army.target = null; army.autoTarget = null; this.#chase.delete(army);
      army.mad = { until: now + R.madnessMs, owner: army.owner, ...(by && { by }) };
      if (by) { army.owner = by; ev.by = by; }
      return ev;
    }
    const gift = this.#giveLoot(game, owner, type.crystal, now); // (étape 307 : des cristaux luminescents)
    if (gift) ev.gift = gift;
    return ev;
  }

  /** Étape 307 : le butin d'un objet brisé — `n` cristaux luminescents, donnés à `owner` (plus d'or). Renvoie { crystal }, ou null. */
  #giveLoot(game, owner, n, now) {
    const eco = owner ? game.economy[owner] : null;
    if (!eco || game.eliminated.includes(owner)) return null;
    const gift = zones.rollNightLoot(n);
    if (!gift) return null;
    eco.stock.crystal = (eco.stock.crystal ?? 0) + gift.crystal;
    return gift;
  }

  /** Étape 281 : le butin d'un élément du décor brisé, pour celui qui a porté le coup fatal (`last` ; sinon celui qui lui a fait le plus de dégâts) : { to, gift } (ou {}). */
  #decorLoot(game, hits, n, now, last = null) {
    const to = last ?? Object.entries(hits ?? {}).filter(([o]) => o && o !== 'null').sort((u, v) => v[1] - u[1])[0]?.[0] ?? null;
    const gift = to && this.#giveLoot(game, to, n, now);
    return gift ? { to, gift } : {};
  }

  /**
   * Étape 281 : le décor détruit réapparaît pendant l'Abondance — chacun à un moment tiré au hasard dans la phase (game.regrow :
   * 'rock:i' | 'decor:i' -> heure) ; il émerge du sol (le client l'anime), sauf si une armée ou un bâtiment est à sa place
   * (il réessaie un peu plus tard). Renvoie true si quelque chose a réapparu.
   */
  #regrowStep(game, now) {
    if (game.noCycle) return false;
    const ph = zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game));
    if (now < RoomManager.#cycleFrom(game) || ph.phase.id !== 'abondance') return false;
    const N = zones.NIGHT_DECOR, regrow = (game.regrow ??= {});
    const gone = [
      // (étape 307 : les rochers brisés ne reviennent plus)
      ...DECOR.map((k, i) => ['decor', i, k]).filter(([, i]) => !(game.decor?.[i] > 0)),
    ];
    let changed = false;
    for (const [kind, i, k] of gone) {
      const key = `${kind}:${i}`;
      if (regrow[key] === undefined) { regrow[key] = now + Math.random() * Math.max(0, ph.left - N.emergeMs - 2000); continue; }
      if (now < regrow[key]) continue;
      const busy = game.armies.some((a) => { const p = zones.armyPosAt(a, now); return Math.hypot(p.x - k.x, p.z - k.z) < k.r + 3; })
        || (game.towers ?? []).some((t) => Math.hypot(t.x - k.x, t.z - k.z) < k.r + this.#towerR(game, t))
        || (game.mines ?? []).some((m) => Math.hypot(m.x - k.x, m.z - k.z) < k.r + 1)
        || (game.builds ?? []).some((b) => b.x !== undefined && Math.hypot(b.x - k.x, b.z - k.z) < k.r + 3)
        || Object.entries(game.zones).some(([id, c]) => !game.eliminated.includes(id) && Math.hypot(c[0] - k.x, c[1] - k.z) < k.r + zones.CENTER_RESERVE); // (étape 366 : la zone réservée du centre)
      if (busy) { regrow[key] = now + N.retryMs; continue; }
      delete regrow[key];
      (game.decor ??= {})[i] = N[k.kind].hp;
      changed = true;
    }
    return changed;
  }

  /**
   * Étape 264 : Obscurité « Cristaux luminescents » — un gisement émerge au centre de la carte, entre les 4 uraniums (20 s
   * d'émergence), sauf s'il y en a déjà un. Il reste ensuite sur la carte jusqu'à son épuisement, comme les autres.
   */
  #spawnCrystal(room, now) {
    const game = room.game, ev = zones.DARK_EVENTS.crystal;
    if (game.crystal && game.resources[game.crystal.index]) return; // (déjà là)
    const [x, z] = ev.spots[Math.floor(Math.random() * ev.spots.length)]; // (étape 318 : un des 4 emplacements autour de Guerrion, au hasard)
    const index = game.resources.length;
    game.resources.push(['crystal', x, z]);
    (game.reserves ??= []).push({ left: zones.NODE_RESERVE, rate: 0, at: now });
    (game.emerging ??= {})[index] = now + ev.emergeMs;
    game.crystal = { index }; // (étape 265 : il disparaît à la fin de l'Obscurité)
    room.broadcast({ type: 'resource_spawn', index, resource: ['crystal', x, z], emergeAt: now + ev.emergeMs, serverTime: now });
  }

  /**
   * Étape 265 : le gisement de cristaux luminescents ne vit que pendant son Obscurité. emergeMs (20 s) avant la fin de la phase,
   * il commence à s'enfoncer dans la terre : son exploitation explose (ouvriers perdus) et les ouvriers en route vers lui
   * rentrent au centre de commandement ; à la fin de la phase, il disparaît de la carte.
   */
  #crystalStep(room, darkNow, now) {
    const game = room.game, c = game.crystal, i = c.index, res = game.resources[i];
    if (!res) { delete game.crystal; return; }
    const ev = zones.DARK_EVENTS.crystal;
    const left = darkNow ? zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).left : 0;
    if (!c.vanishAt && left <= ev.emergeMs) {
      c.vanishAt = now;
      const events = [];
      if (game.exploited[i] !== undefined && game.hp.exploits?.[i] !== undefined) events.push(this.#destroyExploit(game, i, now));
      this.#convoysHome(game, (a) => a.convoy?.index === i, now);
      delete game.exploited[i];
      if (events.length) this.#broadcastEvents(room, 'destroyed', events, now);
      room.broadcast({ type: 'resource_vanish', index: i, goneAt: now + left, serverTime: now });
      room.ecoDirty = true;
    }
    if (!darkNow) { // fin de la phase : il n'existe plus
      game.resources[i] = null;
      if (game.reserves) game.reserves[i] = null;
      if (game.emerging) delete game.emerging[i];
      (game.depleted ??= []).push(i);
      delete game.crystal;
      room.ecoDirty = true;
      this.log('cristaux disparus', room.code);
    }
  }

  /**
   * Étape 265 : les convois d'ouvriers choisis par `pick` font demi-tour vers leur centre de commandement ; arrivés, leurs
   * ouvriers reviennent dans sa réserve (sauf s'ils sont détruits en chemin). La ressource visée est libérée tout de suite.
   */
  /** Étape 319 : `men` ouvriers repartent à pied de (x, z) vers le centre de commandement de `owner` (un convoi qui rentre). */
  #workersHome(game, owner, x, z, men, now) {
    const c = game.zones[owner];
    if (!c || men <= 0) { const eco = game.economy[owner]; if (eco) eco.workers += men; return; }
    const dd = Math.hypot(c[0] - x, c[1] - z) || 1, ux = (c[0] - x) / dd, uz = (c[1] - z) / dd;
    const start = this.#outOfObstacles(game, x + ux * (zones.ZONE_RADIUS + 1.5), z + uz * (zones.ZONE_RADIUS + 1.5));
    // (étape 429 : ils rentrent par l'ENTRÉE du centre — jusqu'à son seuil, où ils disparaissent)
    const door = zones.buildingDoor('center', c[0], c[1], this.#ccLevelOf(game, owner));
    const path = (this.instantBuilds ? null : pathfind.findPath(start[0], start[1], door.out[0], door.out[1], this.#obstacles(game))) ?? [door.out];
    // (étape 340 : ils sortent du centre de l'exploitation)
    this.#spawnConvoy(game, owner, men, RoomManager.#throughWalls([x, z], start, path, door.door), { home: true }, now);
  }

  #convoysHome(game, pick, now) {
    for (const a of game.armies) {
      if (!zones.isConvoy(a) || a.convoy?.home || !pick(a)) continue;
      const c = game.zones[a.owner];
      if (!c) continue;
      const p = zones.armyPosAt(a, now);
      if (a.convoy.index !== undefined && game.exploited[a.convoy.index] === a.owner && game.hp.exploits?.[a.convoy.index] === undefined) delete game.exploited[a.convoy.index];
      const door = zones.buildingDoor('center', c[0], c[1], this.#ccLevelOf(game, a.owner)); // (étape 429 : ils rentrent par l'entrée)
      const path = (this.instantBuilds ? null : pathfind.findPath(p.x, p.z, door.out[0], door.out[1], this.#obstacles(game))) ?? [door.out];
      if (!this.instantBuilds) path.push(door.door); // (jusqu'au seuil, où ils disparaissent)
      let len = 0, q = [p.x, p.z];
      for (const w of path) { len += Math.hypot(w[0] - q[0], w[1] - q[1]); q = w; }
      a.x = Math.round(p.x * 100) / 100; a.z = Math.round(p.z * 100) / 100;
      a.path = path.length ? path : null;
      a.at = now;
      a.arriveAt = now + Math.round((len / (a.speed || 1)) * 1000);
      a.convoy = { home: true };
    }
  }

  /** Met à jour la zone du joueur (elle grandit vers sa cible) : renvoie son rayon exact à l'instant `now`. */
  #settleZone(eco, now) {
    const z = eco.zone;
    const r = zones.zoneRadiusAt(z, now);
    z.radius = Math.round(r * 1000) / 1000;
    z.at = now;
    if (z.target !== null && z.radius >= z.target - 1e-6) { z.radius = z.target; z.target = null; z.index = null; }
    return z.radius;
  }

  /** Distance entre le centre de commandement du joueur et une ressource (m), ou null s'il n'a pas de centre. */
  #distanceToResource(room, player, index) {
    const centre = room.game.zones[player.id];
    const res = room.game.resources[index];
    return centre && res ? Math.hypot(res[1] - centre[0], res[2] - centre[1]) : null;
  }

  /**
   * L'état de la partie a changé (étape 114) : il sera envoyé à la fin du pas en cours (tick, 5 fois par seconde au plus),
   * une seule fois même si plusieurs actions ont eu lieu entre-temps (un ordre donné à 10 armées : 1 envoi au lieu de 10).
   */
  #announceEconomy(room, now) {
    if (this.batchEconomy) { room.ecoDirty = true; return; }
    this.#flushEconomy(room, now);
  }

  /** Envoie l'état à chaque joueur. Brouillard de guerre : chacun reçoit ce qu'il voit (et ce dont il se souvient). */
  #flushEconomy(room, now) {
    room.ecoDirty = false;
    const g = room.game;
    if (!g) return;
    for (const p of room.players.values()) this.#sendView(room, p, now, fog.viewFor(g, p.id, now));
  }

  #sendView(room, p, now, view) {
    const { sig, ...v } = view;
    room.fogSig ??= {};
    const mines = this.#minesFor(room.game, p.id, now);
    room.fogSig[p.id] = sig.includes('|m') ? sig : `${sig}|m${mines.map((m) => m.id).join(',')}`;
    // Étape 114 : un état identique au dernier envoyé à ce joueur n'est pas renvoyé (avec le brouillard, une action d'un
    // adversaire ne change souvent rien à ce qu'il voit). L'heure du serveur est ajoutée à part.
    const threat = now - (room.game.threatAt?.[p.id] ?? -Infinity) < THREAT_MS; // attaqué par un adversaire qui a commencé (étape 133)
    const darkEvent = room.game.wasDark ? room.game.darkEvent?.kind ?? null : null; // (étape 264 : l'événement de l'Obscurité en cours)
    const body = JSON.stringify({ ...v, mines, builds: this.#buildsFor(room.game, p.id, v), cycleFrom: room.game.cycleFrom ?? room.game.startAt + zones.CYCLE_DELAY_MS, darkEvent, ...(threat && { threat: true }) }); // (étape 258 : début du cycle du temps)
    room.lastEco ??= {};
    if (room.lastEco[p.id] === body) return;
    room.lastEco[p.id] = body;
    p.sendRaw(`{"type":"economy","serverTime":${now},${body.slice(1)}`);
  }

  /**
   * Les mines qu'un joueur connaît (étape 98) : les siennes, et celles de ses adversaires dans la zone d'un de ses détecteurs
   * (anti-missile nucléaire, tourelle mécanique). Joueur éliminé ou partie finie : toutes. Chacune avec ses PV.
   */
  #minesFor(game, pid, now) {
    const all = game.mines ?? [];
    const list = fog.fogOff(game, pid) && (game.over || game.eliminated.includes(pid)) ? all
      : [...all.filter((m) => m.owner === pid), ...zones.detectedMines(game, pid, all, now)];
    return list.map((m) => ({ ...m, hp: game.hp.mines?.[m.id] ?? zones.MINE_HP }));
  }

  /** Constructions connues d'un joueur (étape 106) : toutes les siennes ; chez les autres, les chantiers qu'il voit (ou a vus). */
  #buildsFor(game, pid, view) {
    return (game.builds ?? []).filter((b) => b.owner === pid || (view.fog === false)
      || (b.kind === 'exploit' && view.exploited?.[b.ref] === b.owner) || ((b.kind === 'tower' || b.kind === 'barracks') && (view.towers ?? []).some((t) => t.id === b.ref)));
  }

  /** 5 fois par seconde : une armée entre dans la vision d'un joueur, ou en sort ; il revoit un bâtiment ennemi… */
  #fogStep(room, now) {
    const g = room.game;
    for (const p of room.players.values()) {
      const view = fog.viewFor(g, p.id, now);
      view.sig += `|m${this.#minesFor(g, p.id, now).map((m) => m.id).join(',')}`; // une mine ennemie détectée (ou perdue de vue)
      if (view.sig !== room.fogSig?.[p.id]) this.#sendView(room, p, now, view);
    }
  }

  /** Envoie des événements (explosions…) à chacun, s'il peut les voir. */
  #broadcastEvents(room, type, events, now = Date.now()) {
    for (const p of room.players.values()) {
      const list = fog.eventsFor(room.game, p.id, events, now);
      if (list.length) p.send({ type, events: list });
    }
  }

  /**
   * Un joueur exploite une ressource (pour l'instant : une forêt, 5 ouvriers). Les ouvriers sont décomptés tout de suite ;
   * tant que la ressource est exploitée, elle produit (le bois monte de 1 par seconde et par forêt).
   */
  exploit(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const index = msg.index;
    if (!Number.isInteger(index) || index < 0 || index >= game.resources.length) return fail('bad_message');

    if (!game.resources[index]) return fail('depleted'); // (étape 170 : ressource épuisée, elle n'existe plus)
    if (RoomManager.#isDark(game, now) && game.resources[index][0] !== 'crystal') return fail('dark_phase'); // (étape 262 : l'Obscurité — la nature est morte ; étape 264 : sauf les cristaux luminescents)
    if (game.emerging?.[index] > now) return fail('emerging');
    if (game.crystal?.index === index && game.crystal.vanishAt) return fail('vanishing'); // (étape 265 : le gisement s'enfonce) // (étape 264 : le gisement sort encore de terre)
    if (game.boulders?.[index] > 0) return fail('boulder'); // (étape 196 : un rocher la recouvre : il faut d'abord le détruire)
    const rule = zones.EXPLOIT[game.resources[index][0]];
    if (!rule) return fail('not_exploitable');
    if (game.exploited[index] !== undefined) return fail('already_exploited');
    if (eco.workers < rule.workers) return fail('not_enough_workers');

    // Il faut qu'au moins la moitié de la ressource soit dans la zone du centre de commandement
    const d = this.#distanceToResource(room, player, index);
    this.#settleZone(eco, now);
    const res = game.resources[index];
    if (d === null || !this.#inOwnZone(game, player.id, res[1], res[2], now)) return fail('out_of_zone'); // zone du centre OU d'une tour

    this.#settle(eco, now);
    for (const [k, qty] of Object.entries(rule.cost ?? {})) if (eco.stock[k] < qty) return fail('not_enough_resources');
    // Étape 144 : les ouvriers partent du centre de commandement (un convoi) et marchent jusqu'à la ressource ; le chantier
    // ne commence qu'à leur arrivée. Le convoi part du côté du centre qui fait face à la ressource, et arrive devant elle.
    const route = this.#convoyRoute(game, player.id, res[1], res[2], zones.OBSTACLE_RADIUS.node, rule.workers);
    if (!route) return fail('no_path');
    for (const [k, qty] of Object.entries(rule.cost ?? {})) eco.stock[k] = Math.round((eco.stock[k] - qty) * 1000) / 1000; // ressources dépensées (non rendues)
    eco.workers -= rule.workers;
    game.exploited[index] = player.id; // (réservée tout de suite : les ouvriers sont en route)
    this.#spawnConvoy(game, player.id, rule.workers, route, { index }, now);
    if (this.instantBuilds) { this.#buildStep(room, now); this.#buildStep(room, now); } // (en test : arrivée, puis chantier fini)
    this.#announceEconomy(room, now);
    this.log('ressource exploitée', room.code, player.id, game.resources[index][0]);
    return { ok: true };
  }

  /**
   * Étape 144 : trajet d'un convoi d'ouvriers, du centre de commandement (du côté qui fait face à la cible) jusque devant la
   * cible (x, z) d'emprise r. Renvoie { start, path, len } ou null (inaccessible).
   */
  #convoyRoute(game, owner, x, z, r, men = 0) {
    if (!game.zones[owner]) return null;
    // Étape 381 : les ouvriers partent du bâtiment le plus proche du chantier — le centre de commandement ou une de ses tours
    // d'influence terminées (pas une caserne, pas une tour encore en chantier)
    const lv = this.#ccLevelOf(game, owner); // (étape 429 : le niveau ACTUEL — un centre en évolution garde son entrée)
    const sources = game.fallen?.[owner] ? [] : [{ c: game.zones[owner], R0: zones.centerObstacle(lv) + 0.6, door: zones.buildingDoor('center', game.zones[owner][0], game.zones[owner][1], lv) }]; // (étape 212 : selon la taille du centre ; étape 383 : pas d'un centre tombé)
    for (const t of game.towers ?? []) if (t.owner === owner && !zones.isBarracks(t) && !t.awaiting && !t.buildUntil) sources.push({ c: [t.x, t.z], R0: zones.OBSTACLE_RADIUS.tower + 0.6, door: zones.buildingDoor('tower', t.x, t.z) });
    if (!sources.length) return null;
    const { c, R0, door } = sources.reduce((a, b) => (Math.hypot(b.c[0] - x, b.c[1] - z) < Math.hypot(a.c[0] - x, a.c[1] - z) ? b : a));
    const dd = Math.hypot(c[0] - x, c[1] - z) || 1;
    const ux = (c[0] - x) / dd, uz = (c[1] - z) / dd;
    const dest = this.#outOfObstacles(game, x + ux * (r + 0.6), z + uz * (r + 0.6));
    const obstacles = this.#obstacles(game);
    // Étape 429 : les ouvriers apparaissent à l'ENTRÉE du bâtiment (son seuil), en sortent tout droit, puis vont à la cible
    {
      const blocked = obstacles.some((o) => pathfind.obstacleGap(o, door.out[0], door.out[1]) < 0 && Math.hypot(o[0] - c[0], o[1] - c[1]) > 0.5);
      const path = blocked ? null : this.instantBuilds ? [] : pathfind.findPath(door.out[0], door.out[1], dest[0], dest[1], obstacles);
      if (path) return RoomManager.#throughWalls(door.door, door.out, path, [x, z], this.instantBuilds);
    }
    // (sinon — l'entrée bouchée par une exploitation collée — : le bord du bâtiment face à la cible, ou on en fait le tour)
    const a0 = Math.atan2(-uz, -ux);
    for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI]) {
      const start = [Math.round((c[0] + Math.cos(a0 + da) * R0) * 100) / 100, Math.round((c[1] + Math.sin(a0 + da) * R0) * 100) / 100];
      if (da && obstacles.some((o) => pathfind.obstacleGap(o, start[0], start[1]) < 1 && Math.hypot(o[0] - c[0], o[1] - c[1]) > 0.5)) continue;
      const path = this.instantBuilds ? [] : pathfind.findPath(start[0], start[1], dest[0], dest[1], obstacles);
      if (!path) continue;
      return RoomManager.#throughWalls(c, start, path, [x, z], this.instantBuilds);
    }
    return null;
  }

  /**
   * Étape 340 : les ouvriers entrent DANS les bâtiments — ils partent du centre exact de leur centre de commandement (`from`),
   * en sortent par `edge`, suivent `path` jusque devant la cible, puis vont jusqu'à son centre exact (`to`) : { start, path, len }.
   */
  static #throughWalls(from, edge, path, to, instant = false) {
    const r2 = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
    const start = r2(from);
    if (instant) return { start, path: [], len: 0 };
    const pts = [r2(edge), ...path, r2(to)].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.01);
    let len = 0, q = start;
    for (const w of pts) { len += Math.hypot(w[0] - q[0], w[1] - q[1]); q = w; }
    return { start, path: pts, len };
  }

  /** Un convoi de `men` ouvriers (une seule masse : 25 PV par ouvrier) sur ce trajet ; `info` : { index } ou { tower }. */
  #spawnConvoy(game, owner, men, route, info, now) {
    const speed = zones.armySpeedOf('workers');
    const hp = men * zones.unitHp('workers');
    const convoy = { id: game.nextArmyId++, owner, kind: 'workers', x: route.start[0], z: route.start[1], men, hp, maxHp: hp,
      path: route.path.length ? route.path : null, at: now, speed, convoy: info, arriveAt: now + Math.round((route.len / speed) * 1000) };
    game.armies.push(convoy);
    return convoy;
  }

  /** Arrêter une exploitation n'est plus possible : une fois engagés, les ouvriers y restent (jusqu'à sa destruction). */
  stopExploit() {
    return fail('not_available');
  }

  // (Étape 500 : plus d'or — la vente des ressources au centre de commandement n'existe plus.)

  /** Étape 500 : peut-on payer `cost` × `qty` ({ wood, coal, … } : les stocks) ? */
  static #canPay(eco, cost, qty = 1) {
    return Object.entries(cost ?? {}).every(([k, q]) => (eco.stock[k] ?? 0) >= q * qty);
  }

  /** Étape 500 : retire `cost` × `qty` des stocks (vérifié avant : #canPay). */
  static #pay(eco, cost, qty = 1) {
    for (const [k, q] of Object.entries(cost ?? {})) eco.stock[k] = Math.round(((eco.stock[k] ?? 0) - q * qty) * 1000) / 1000;
  }

  /**
   * Envoie une de SES armées vers un point de la carte, à vitesse constante. L'itinéraire contourne l'océan (autour de l'île
   * et les lacs) ; une destination en mer est ramenée au rivage le plus proche. Un nouvel ordre repart de la position actuelle.
   */
  moveArmy(room, player, msg, now = Date.now()) {
    if (room.def.pillage) return fail('bad_message'); // (étape 653 : la tourelle se pilote au clavier — drive)
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { id, x, z } = msg;
    if (!Number.isInteger(id) || ![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    const army = game.armies.find((a) => a.id === id);
    if (!army) return fail('bad_message');
    if (army.owner !== player.id) return fail('not_yours');
    if (army.mad && !army.mad.by) return fail('army_mad'); // (étape 279 : prise de folie, elle n'obéit plus)
    if (zones.isConvoy(army)) return fail('bad_target'); // (étape 144 : un convoi d'ouvriers ne se commande pas)
    delete army.buryFrom; delete army.buryUntil; // (étape 236 : une mine qui s'enterrait repart)
    const pos = zones.armyPosAt(army, now);
    army.x = Math.round(pos.x * 100) / 100;
    army.z = Math.round(pos.z * 100) / 100;
    // Destination déjà prise (une armée y est arrêtée, ou y va) : un point libre tout près (étape 97), sans détour plus tard.
    // Étape 161 : un ordre donné à un GROUPE d'armées : toutes vont au même point (leurs chemins convergent) ; à l'arrivée,
    // celles qui se touchent se décalent toutes seules (#unstack)
    const [ox, oz] = this.#outOfObstacles(game, x, z); // (un clic sur une ressource ou un bâtiment : juste à côté)
    const [dx, dz] = msg.group === true ? [ox, oz] : this.#freeSpot(game, army, ox, oz, now) ?? [ox, oz];
    const path = pathfind.findPath(army.x, army.z, dx, dz, this.#obstacles(game));
    if (!path) return fail('no_path');
    army.path = path;
    army.at = now;
    army.settledAt = null;
    army.target = null; // un ordre de marche annule l'attaque en cours (même prise toute seule)
    delete army.pillage; // (étape 288 : et le pillage — le butin, lui, reste dans les sacs)
    army.waitFor = null;
    army.paused = null;
    army.autoTarget = null;
    this.#chase.delete(army);
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /**
   * Étape 664 : Le Grand Pillage — les commandes de la console : « niveau N » (aller au niveau N) ; étape 712 : « god » (invincibles) ;
   * étape 763 : « niveau test » (le niveau 0, vide, sans fin) et « spawn <clé> » (un ennemi au centre — dans le niveau test seulement) ;
 * étape 787 : « next » (les rouages des ennemis restants, puis le niveau suivant).
   */
  #pillageCheat(room, player, text, reply, now) {
    const game = room.game;
    if (room.phase !== 'playing' || game.over) return reply(false, 'Aucune partie en cours.');
    const words = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(' ');
    if (words.length === 1 && words[0] === 'god') { // (étape 712 : les tourelles des joueurs invincibles — la même commande l'enlève)
      game.god = !game.god;
      this.log('cheat', room.code, player.id, 'god', game.god);
      if (game.god && pillage.maxStats(game, player.id)) { room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false; } // (étape 716 : et ma tourelle au maximum)
      return reply(true, game.god ? 'Mode dieu : les tourelles ne perdent plus de PV ; la tienne, au maximum.' : 'Mode dieu désactivé.');
    }
    if (words.length === 1 && words[0] === 'bonus') { // (étape 730 : les capacités actives ramassées — le mitraillage plein, 3 boucliers, 3 éclairs)
      const t = game.armies.find((a) => a.owner === player.id);
      if (!t) return reply(false, 'Pas de tourelle.');
      t.gatling = pillage.GATLING.seconds; t.powers = { shield: 3, lightning: 3 };
      this.log('cheat', room.code, player.id, 'bonus');
      room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
      return reply(true, 'Mitraillage plein, 3 boucliers, 3 éclairs.');
    }
    if (words[0] === 'spawn') { // (étape 763 : « spawn <clé> » — un ennemi au centre de l'île, seulement dans le niveau test)
      if (game.level !== pillage.TEST_LEVEL) return reply(false, 'La commande spawn n\'est valable que dans le niveau test (tape « niveau test »).');
      if (words.length !== 2) return reply(false, `Usage : spawn <clé> (${pillage.SPAWN_KEYS.join(', ')}).`);
      const res = pillage.spawnTest(game, words[1], now);
      if (!res.ok) return reply(false, res.code === 'bad_key' ? `Ennemi inconnu : ${words[1]} (${pillage.SPAWN_KEYS.join(', ')}).` : 'Impossible maintenant.');
      this.log('cheat', room.code, player.id, 'spawn', res.key);
      room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
      return reply(true, `${res.key} : apparu au centre de la carte.`);
    }
    if (words.length === 1 && words[0] === 'next') { // (étape 787 : les rouages des ennemis restants, puis le niveau suivant)
      const res = pillage.skipLevel(game, player.id, now);
      if (!res.ok) return reply(false, res.code === 'last_level' ? 'C\'est le dernier niveau.' : res.code === 'test_level' ? 'Pas dans le niveau test (tape « niveau N »).' : 'Impossible maintenant.');
      this.log('cheat', room.code, player.id, 'next', game.level, res.gain);
      room.broadcast(res.event);
      room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
      return reply(true, `+${res.gain} rouages — niveau ${game.level}.`);
    }
    if (words.length === 2 && words[0] === 'niveau' && words[1] === 'test') { // (étape 763 : le niveau test — vide, sans fin)
      this.log('cheat', room.code, player.id, 'niveau', 'test');
      room.broadcast(pillage.gotoLevel(game, pillage.TEST_LEVEL, now));
      room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
      return reply(true, 'Niveau test : vide et sans fin. « spawn <clé> » fait apparaître un ennemi au centre de la carte.');
    }
    if (words.length !== 2 || words[0] !== 'niveau') return reply(false, 'Commande inconnue (niveau N, niveau test, next, spawn <clé>, god, bonus).');
    const n = Number(words[1]), max = pillage.LEVELS.length;
    if (!/^\d{1,3}$/.test(words[1]) || n < 1 || n > max) return reply(false, `Usage : niveau N (N de 1 à ${max}).`);
    this.log('cheat', room.code, player.id, 'niveau', n);
    room.broadcast(pillage.gotoLevel(game, n, now));
    room.broadcast(pillage.armiesMessage(game, now)); game.sentAt = now; game.dirty = false;
    return reply(true, `Niveau ${n}.`);
  }

  /** Étape 671 : Tourelle shoot — l'hôte lance le niveau suivant (après un niveau gagné). */
  pillageNext(room, player, now = Date.now()) {
    if (room.phase !== 'playing' || !room.game?.pillage) return fail('bad_phase');
    if (room.game.pause) return fail('paused'); // (étape 677)
    if (room.hostId !== player.id) return fail('not_host');
    const res = pillage.nextLevel(room.game, now);
    if (!res.ok) return res;
    room.broadcast(res.event);
    room.broadcast(pillage.armiesMessage(room.game, now)); room.game.sentAt = now; room.game.dirty = false;
    return res;
  }

  /** Étape 730 : Tourelle shoot — lancer une capacité active ramassée (msg = { power }) : un bouclier, un éclair. */
  pillagePower(room, player, msg, now = Date.now()) {
    if (room.phase !== 'playing' || !room.game?.pillage || (room.game.loading && !room.game.loading.go)) return fail('bad_phase');
    if (room.game.pause) return { ok: false, code: 'paused', silent: true };
    const res = pillage.usePower(room.game, player.id, msg, now);
    if (!res.ok) return res;
    room.broadcast(res.event);
    if (msg.power === 'lightning') { room.broadcast(pillage.armiesMessage(room.game, now)); room.game.sentAt = now; room.game.dirty = false; } // (les ennemis figés là où ils sont)
    return res;
  }

  /** Étape 778 : Tourelle shoot — donner des roues crantées à un autre joueur présent (msg = { to, amount }), entre deux niveaux. */
  pillageGive(room, player, msg) {
    if (room.phase !== 'playing' || !room.game?.pillage) return fail('bad_phase');
    const present = [...room.players.values()].filter((p) => p.connected !== false).map((p) => p.id);
    const res = pillage.giveGears(room.game, player.id, msg, present);
    if (res.ok) { room.broadcast(res.event); this.log('don de roues (Tourelle shoot)', room.code, player.id, '->', msg.to, msg.amount); }
    return res;
  }

  /** Étape 669 : Tourelle shoot — augmenter une capacité passive (msg = { stat }) contre des roues crantées. */
  pillageUpgrade(room, player, msg) {
    if (room.phase !== 'playing' || !room.game?.pillage) return fail('bad_phase');
    if (room.game.pause) return fail('paused'); // (étape 677)
    const res = pillage.upgradeStat(room.game, player.id, msg);
    if (res.ok) room.broadcast(res.event);
    return res;
  }

  /**
   * Étape 664 : Le Grand Pillage — « Réessayer » (après la fin de partie), pour tous. Étape 733 : une partie ENTIÈREMENT
   * nouvelle, relancée comme depuis le salon (game_start, puis l'écran de chargement) — tout est remis à zéro.
   */
  retryGame(room, player, now = Date.now()) {
    const game = room.game;
    if (room.phase !== 'playing' || !game?.pillage || !game.over) return fail('bad_phase');
    this.log('réessayer (Tourelle shoot)', room.code, player.id);
    return this.#launchPillage(room, now);
  }

  /** Étape 653 : Le Grand Pillage — ma tourelle a bougé ou tourné la tête (msg = { x, z, aim }). */
  pillageDrive(room, player, msg, now = Date.now()) {
    if (room.phase !== 'playing' || !room.game?.pillage || (room.game.loading && !room.game.loading.go)) return fail('bad_phase');
    if (room.game.pause) return { ok: false, code: 'paused', silent: true }; // (étape 677 : en pause, plus rien ne bouge) // (étape 665 : pas pendant le chargement)
    const res = pillage.drive(room.game, player.id, msg, now);
    if (res.fix) player.send({ type: 'turret_fix', ...res.fix, serverTime: now }); // (position refusée : la dernière valable)
    for (const ev of res.events ?? []) room.broadcast(ev); // (étape 662 : un bonus ramassé)
    return res;
  }

  /** Étape 653 : Le Grand Pillage — ma tourelle tire (msg = { aim }) ; le tir est montré à tous. */
  pillageFire(room, player, msg, now = Date.now()) {
    if (room.phase !== 'playing' || !room.game?.pillage || (room.game.loading && !room.game.loading.go)) return fail('bad_phase');
    if (room.game.pause) return { ok: false, code: 'paused', silent: true }; // (étape 677 : en pause, plus rien ne bouge)
    const res = pillage.fire(room.game, player.id, msg, now);
    if (res.ok) room.broadcast(res.shot);
    return res;
  }

  // ---------- Combat ----------

  /**
   * Étape 133 : qui a commencé le combat entre deux joueurs ? Le premier coup après 20 s de calme ouvre un « engagement » et
   * en désigne l'auteur ; chaque coup le prolonge. Le joueur touché par un engagement que l'AUTRE a commencé est menacé
   * (`threatAt`) : c'est seulement dans ce cas que son écran affiche l'alerte d'attaque (pas quand il a lui-même attaqué).
   */
  #engage(game, by, victim, now) {
    if (by === undefined || by === null || victim === undefined || victim === null || by === victim) return;
    const key = by < victim ? `${by}|${victim}` : `${victim}|${by}`;
    game.engage ??= {};
    const e = game.engage[key];
    if (!e || now - e.last > ATTACK_QUIET_MS) game.engage[key] = { by, last: now };
    else e.last = now;
    if (game.engage[key].by !== victim) (game.threatAt ??= {})[victim] = now;
  }

  /** Cible d'attaque : { kind: 'center', id } | { kind: 'exploit', index } | { kind: 'army', id }. Renvoie { x, z, owner } ou null. */
  #targetInfo(game, t, now) {
    if (!t) return null;
    if (t.kind === 'center') {
      const z = game.zones[t.id];
      return z && !game.eliminated.includes(t.id) && game.hp.centers[t.id] > 0 ? { x: z[0], z: z[1], owner: t.id, reach: this.#centerR(game, t.id) - zones.ZONE_RADIUS, body: zones.solidObstacle(zones.centerSolid(this.#ccLevelOf(game, t.id)), z[0], z[1]) } : null; // (étape 212 : un grand centre se frappe depuis son bord ; étape 355 : body — son collider)
    }
    if (t.kind === 'exploit') {
      const owner = game.exploited[t.index];
      const r = game.resources[t.index];
      // (étape 154 : détruite puis aussitôt réservée de nouveau — ouvriers en route, pas de PV — : plus rien à attaquer ; l'armée s'arrête)
      return owner !== undefined && r && game.hp.exploits?.[t.index] !== undefined ? { x: r[1], z: r[2], owner, body: zones.solidObstacle(zones.exploitSolid(r[0]), r[1], r[2]) } : null; // (étape 355 : body — son collider)
    }
    if (t.kind === 'army') {
      const a = game.armies.find((q) => q.id === t.id);
      if (!a) return null;
      const p = zones.armyPosAt(a, now);
      return { x: p.x, z: p.z, owner: a.owner };
    }
    if (t.kind === 'tower') {
      const tw = (game.towers ?? []).find((q) => q.id === t.id);
      return tw && !tw.awaiting ? { x: tw.x, z: tw.z, owner: tw.owner, reach: Math.max(0, this.#towerR(game, tw) - zones.TOWER_RADIUS), body: zones.isBarracks(tw) ? zones.barracksDiscs(tw.x, tw.z, zones.barracksLevel(game.economy?.[tw.owner]), 0)[0] : zones.solidObstacle(zones.towerSolid(), tw.x, tw.z) } : null; // (ouvriers en route : rien à attaquer encore ; étape 212 : grande caserne ; étape 355 : body — son collider)
    }
    if (t.kind === 'rock') { // (étape 201 : un rocher du décor — neutre ; reach : on le frappe depuis son bord)
      const k = ROCKS[t.index];
      return k && game.rocks?.[t.index] > 0 ? { x: k.x, z: k.z, owner: null, reach: k.r + 2, near: k.r * zones.NIGHT_DECOR.rock.near } : null; // (étape 283 : near — on s'en approche jusqu'au bord)
    }
    if (t.kind === 'decor') { // (étape 281 : la statue ou des ruines — neutres)
      const k = DECOR[t.index];
      return k && game.decor?.[t.index] > 0 ? { x: k.x, z: k.z, owner: null, reach: k.r + 2, near: k.r * zones.NIGHT_DECOR[k.kind].near } : null;
    }
    if (t.kind === 'relic') { // (étape 279 : un objet de la nuit — neutre)
      const r = (game.relics ?? []).find((q) => q.id === t.id);
      return r ? { x: r.x, z: r.z, owner: null, reach: zones.NIGHT_RELICS.types[r.type]?.r ?? 1, near: (zones.NIGHT_RELICS.types[r.type]?.r ?? 1) * 0.8 } : null;
    }
    if (t.kind === 'boulder') { // (étape 196 : un rocher sur une ressource — neutre, à personne)
      const r = game.resources[t.index];
      return r && game.boulders?.[t.index] > 0 ? { x: r[1], z: r[2], owner: null } : null;
    }
    if (t.kind === 'mine') { // une mine ennemie (seulement si elle est détectée : vérifié à l'ordre d'attaque)
      const m = (game.mines ?? []).find((q) => q.id === t.id);
      return m ? { x: m.x, z: m.z, owner: m.owner } : null;
    }
    return null;
  }

  static #key(t) { return t.kind === 'exploit' || t.kind === 'boulder' || t.kind === 'rock' || t.kind === 'decor' ? `${t.kind}:${t.index}` : `${t.kind}:${t.id}`; }

  /**
   * Étape 449 : le BOUCLIER de Valérion (« le Protecteur ») — { target } : une de ses armées ou un de ses bâtiments, dans sa zone
   * d'influence. Un seul à la fois ; pas pendant l'Obscurité ; détruit, il se recharge (shield.cooldownMs).
   */
  heroShield(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const rule = zones.heroPerk(game, player.id, 'shield');
    if (!rule) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level'); // (étape 450 : centre niv. 3 au moins)
    if (RoomManager.#isDark(game, now)) return fail('dark_phase');
    if (Object.values(game.shields ?? {}).some((s) => s.owner === player.id)) return fail('shield_active');
    if (eco.shieldReadyAt && now < eco.shieldReadyAt) return fail('cooldown');
    const tg = this.#ownTarget(game, player, msg?.target, now);
    if (!tg) return fail('bad_target');
    if (!this.#inOwnZone(game, player.id, tg.x, tg.z, now)) return fail('out_of_zone');
    (game.shields ??= {})[tg.key] = { owner: player.id, hp: rule.hp, max: rule.hp, at: now };
    this.#announceEconomy(room, now);
    this.log('bouclier de Valérion', room.code, player.id, tg.key);
    return { ok: true };
  }
  /**
   * Étape 462 : la TOURELLE ANCIENNE d'Atlasien — invoquée à l'entrée de son centre (centre niv. 3 au moins), pendant l'Abondance,
   * une seule fois par période d'Abondance (même détruite, pas de seconde avant la suivante).
   */
  heroAncient(room, player, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.heroPerk(game, player.id, 'ancientTurret')) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level');
    if (!this.#abundance(game, now)) return fail('not_abundance');
    const loop = zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).loop;
    if (eco.ancientLoop === loop) return fail('ancient_used');
    const c = game.zones[player.id];
    const door = zones.buildingDoor('center', c[0], c[1], eco.ccLevel ?? 1);
    const hp = zones.ARMY_TYPES.ancient.hp;
    const army = { id: game.nextArmyId++, owner: player.id, kind: 'ancient', x: door.out[0], z: door.out[1], men: 1, hp, maxHp: hp, path: null, at: now,
      speed: zones.armySpeedOf('ancient', eco.armySpeedMult ?? 1) };
    game.armies.push(army);
    eco.ancientLoop = loop;
    this.#announceEconomy(room, now);
    this.log('tourelle ancienne', room.code, player.id);
    return { ok: true, id: army.id };
  }
  /**
   * Étape 474 ; étape 476 : l'ORAGE de Childéric — pendant l'Abondance (centre niv. 3 au moins), une fois par Abondance : `bolts`
   * éclairs tombent au hasard dans sa zone d'influence pendant `durationMs` (heures tirées ici, annoncées à tous).
   */
  heroStorm(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const rule = zones.heroPerk(game, player.id, 'stormStrike');
    if (!rule) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level');
    if (!this.#prosperous(game, now)) return fail('dark_phase'); // (étape 478 : pendant l'Abondance ET le Crépuscule)
    void msg;
    if (eco.stormReadyAt && now < eco.stormReadyAt) return fail('cooldown'); // (étape 477 : une recharge de 3 min, au lieu d'une fois par Abondance)
    const zonesOf = this.#influenceOf(game, player.id, now).filter((q) => q.R > 0);
    if (!zonesOf.length) return fail('out_of_zone');
    const total = zonesOf.reduce((s, q) => s + q.R * q.R, 0);
    const bolts = [];
    for (let k = 0; k < rule.bolts; k++) { // (une zone au hasard, selon sa surface ; un point au hasard dedans)
      let u = Math.random() * total, z = zonesOf[0];
      for (const q of zonesOf) { u -= q.R * q.R; if (u <= 0) { z = q; break; } }
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * z.R;
      const b = { owner: player.id, x: Math.round((z.x + Math.cos(a) * d) * 100) / 100, z: Math.round((z.z + Math.sin(a) * d) * 100) / 100, r: rule.radius, dmg: rule.dmg, at: now + 600 + Math.round(Math.random() * (rule.durationMs - 600)) };
      bolts.push(b);
    }
    (game.storms ??= []).push(...bolts);
    eco.stormReadyAt = now + rule.cooldownMs;
    room.broadcast({ type: 'storm_strike', owner: player.id, bolts: bolts.map((b) => ({ x: b.x, z: b.z, at: b.at })), serverTime: now });
    this.#announceEconomy(room, now);
    this.log('éclair de Childéric', room.code, player.id);
    return { ok: true };
  }

  /**
   * Étape 496 : l'ŒIL DE LA NUIT de Néoptis — toute la carte révélée (ennemis compris) pendant `durationMs`, pendant l'Obscurité (étape 498) (centre
   * niv. 3 au moins) ; recharge `cooldownMs`. Rien n'est annoncé aux autres (fog.viewFor : seulement sa vue).
   */
  heroEye(room, player, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const rule = zones.heroPerk(game, player.id, 'nightEye');
    if (!rule) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level');
    if (!RoomManager.#isDark(game, now)) return fail('not_dark'); // (étape 498 : seulement pendant l'Obscurité)
    if (eco.eyeReadyAt && now < eco.eyeReadyAt) return fail('cooldown');
    eco.eyeUntil = now + rule.durationMs;
    eco.eyeReadyAt = now + rule.cooldownMs;
    this.#announceEconomy(room, now);
    this.log('œil de Néoptis', room.code, player.id);
    return { ok: true };
  }

  /**
   * Étape 489 : la DÉFLAGRATION de Kleomène — { x, z } : un point qu'elle voit ; pendant l'Abondance et le Crépuscule (centre
   * niv. 3 au moins), recharge `cooldownMs`. Un brasier de `radius` m s'y allume pendant `durationMs` (voir combat).
   */
  heroBlaze(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const rule = zones.heroPerk(game, player.id, 'blaze');
    if (!rule) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level');
    if (!this.#prosperous(game, now)) return fail('dark_phase');
    if (eco.blazeReadyAt && now < eco.blazeReadyAt) return fail('cooldown');
    const x = msg?.x, z = msg?.z;
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    if (!fog.fogOff(game, player.id)) { // (là où elle voit — elle ou ses alliés)
      const circles = Object.keys(game.economy).filter((id) => id === player.id || zones.allied(game, id, player.id)).flatMap((id) => zones.visionCircles(game, id, now));
      if (!zones.seenBy(circles, x, z, 0)) return fail('not_visible');
    }
    const burn = zones.heroPerk(game, player.id, 'burnOnHit') ?? { dps: 1, durationMs: 30000 };
    (game.blazes ??= []).push({ owner: player.id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: rule.radius, dps: rule.dps, from: now, until: now + rule.durationMs, burn: { dps: burn.dps, durationMs: burn.durationMs } });
    eco.blazeReadyAt = now + rule.cooldownMs;
    this.#announceEconomy(room, now);
    this.log('déflagration de Kleomène', room.code, player.id);
    return { ok: true };
  }

  /**
   * Étape 480 : l'INVISIBILITÉ d'Akhenor — { target } : une de ses armées, dans sa zone d'influence, pendant l'Obscurité (centre
   * niv. 3 au moins) ; elle reste invisible jusqu'à la fin de l'Obscurité. Recharge : `cooldownMs`.
   */
  heroInvis(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const rule = zones.heroPerk(game, player.id, 'invisibility');
    if (!rule) return fail('not_available');
    if (game.fallen?.[player.id] || (eco.ccLevel ?? 1) < zones.HERO_ACTIVE_LEVEL) return fail('hero_level');
    if (!RoomManager.#isDark(game, now)) return fail('not_dark');
    if (eco.invisReadyAt && now < eco.invisReadyAt) return fail('cooldown');
    const tg = this.#ownTarget(game, player, { kind: 'army', id: msg?.target }, now);
    if (!tg) return fail('bad_target');
    if (!this.#inOwnZone(game, player.id, tg.x, tg.z, now)) return fail('out_of_zone');
    const a = game.armies.find((q) => q.id === msg.target);
    a.invisible = true;
    eco.invisReadyAt = now + rule.cooldownMs;
    for (const q of game.armies) { // (ceux qui la visaient la perdent de vue — sauf détectée)
      if (q.target?.kind === 'army' && q.target.id === a.id && zones.hiddenFrom(game, a, q.owner, now)) q.target = null;
      if (q.autoTarget?.kind === 'army' && q.autoTarget.id === a.id && zones.hiddenFrom(game, a, q.owner, now)) q.autoTarget = null;
    }
    this.#announceEconomy(room, now);
    this.log('invisibilité d\'Akhenor', room.code, player.id);
    return { ok: true };
  }

  /** Étape 455 : un bouclier suit sa cible quand elle change de clé (la mine qui s'enterre, puis se déterre) — même état. */
  static #moveShield(game, from, to) {
    if (!game.shields?.[from]) return;
    game.shields[to] = game.shields[from];
    delete game.shields[from];
  }
  /** Étape 449 : un bouclier détruit (ou sa cible disparue) — il se recharge. */
  #shieldBroken(game, key, now) {
    const sh = game.shields?.[key];
    if (!sh) return;
    delete game.shields[key];
    const eco = game.economy[sh.owner], rule = zones.heroPerk(game, sh.owner, 'shield');
    if (eco && rule) eco.shieldReadyAt = now + rule.cooldownMs;
  }
  /**
   * Étape 449 : Valérion — pendant l'Abondance, ses bâtiments se régénèrent (abundanceRegen PV/s) ; les boucliers dont la cible
   * a disparu sont perdus (rechargement). Renvoie true si quelque chose a changé.
   */
  #livionStep(game, dt, now) {
    let changed = false;
    // (étape 459 : l'Obscurité retire les boucliers pour de bon — sans recharge : il faudra les replacer à l'Abondance suivante)
    if (RoomManager.#isDark(game, now) && Object.keys(game.shields ?? {}).length) { game.shields = {}; changed = true; }
    for (const key of Object.keys(game.shields ?? {})) {
      const i = key.indexOf(':'), kind = key.slice(0, i), ref = key.slice(i + 1);
      const t = kind === 'exploit' ? { kind, index: Number(ref) } : { kind, id: kind === 'center' ? ref : Number(ref) };
      if (!this.#targetInfo(game, t, now)) { this.#shieldBroken(game, key, now); changed = true; }
    }
    const abundance = this.cycle && !game.noCycle && zones.cyclePhaseAt(now - RoomManager.#cycleFrom(game)).phase.id === 'abondance'; // (étape 454 : sans cycle du temps — les tests —, pas de régénération)
    if (!abundance) return changed;
    for (const [id, eco] of Object.entries(game.economy)) {
      const rate = zones.heroPerk(game, id, 'abundanceRegen', 0);
      if (!(rate > 0) || game.eliminated.includes(id)) continue;
      // (étape 450 : pas un bâtiment frappé il y a moins de REGEN_HIT_PAUSE_MS — il ne se régénère que s'il n'est pas attaqué)
      // (étape 488 : pas un bâtiment en construction — exploitation, tour, caserne, centre rebâti : ses PV viennent du chantier)
      const site = new Set((game.builds ?? []).filter((b) => b.owner === id).map((b) => b.kind === 'exploit' ? `exploit:${b.ref}` : b.kind === 'tower' || b.kind === 'barracks' ? `tower:${b.ref}` : b.kind === 'center' ? `center:${id}` : null));
      const calm = (key) => !site.has(key) && !(now - (game.lastHit?.[key] ?? -Infinity) < zones.REGEN_HIT_PAUSE_MS);
      const heal = (table, k, max, key) => { const hp = table[k]; if (hp > 0 && hp < max && calm(key)) { table[k] = Math.min(max, hp + rate * dt); changed = true; } };
      if (!game.fallen?.[id]) heal(game.hp.centers, id, zones.centerMaxHp(eco.ccLevel), `center:${id}`);
      for (const tw of game.towers ?? []) if (tw.owner === id && !tw.awaiting && !tw.buildUntil) heal(game.hp.towers, tw.id, zones.towerMaxHp(eco, tw), `tower:${tw.id}`);
      for (const [index, o] of Object.entries(game.exploited)) if (o === id && game.hp.exploits?.[index] !== undefined) heal(game.hp.exploits, index, zones.exploitHp(game.resources[index]?.[0]) * (eco.hpMult ?? 1), `exploit:${index}`);
    }
    return changed;
  }

  /** Séisme du géant irradié (amélioration avancée) : 10 s de dégâts aux bâtiments ennemis autour de lui, toutes les 3 minutes. */
  quake(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    if (!zones.hasUpgrade(eco, 'quake') || (eco.ccLevel ?? 1) < 5) return fail('not_available');
    const troll = room.game.armies.find((a) => a.id === msg.id && a.owner === player.id && zones.ARMY_TYPES[a.kind]?.aura);
    if (!troll) return fail('bad_target');
    if (troll.quakeReadyAt && now < troll.quakeReadyAt) return fail('cooldown');
    troll.quakeUntil = now + zones.QUAKE_MS;
    troll.quakeReadyAt = now + zones.QUAKE_COOLDOWN_MS;
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Le géant irradié d'un joueur (un seul à la fois), ou null. */
  #giantOf(game, owner) { return game.armies.find((a) => a.owner === owner && a.kind === 'troll') ?? null; }

  /**
   * Étape 221 : préparer une foudre radioactive (amélioration « Foudre radioactive », centre du dernier niveau) — depuis le
   * géant irradié ({ id } : le géant). 1500 or + 300 uranium ; elle se prépare pendant le temps « nuke », puis elle est prête
   * (giant.bolt — étape 440 : propre à chaque géant) : le joueur la jette quand il veut (launchNuke). Une à la fois par géant.
   */
  prepareBolt(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.hasUpgrade(eco, 'nuke') || (eco.ccLevel ?? 1) < 5) return fail('not_available');
    const giant = game.armies.find((a) => a.id === msg?.id && a.owner === player.id && a.kind === 'troll');
    if (!giant) return fail('bad_target');
    // (étape 440 : la foudre est propre à CHAQUE géant — une à la fois par géant : en préparation, prête ou en train de frapper)
    if (giant.bolt || (game.nukes ?? []).some((n) => n.giant === giant.id) || (game.builds ?? []).some((b) => b.kind === 'nuke' && b.ref === giant.id)) return fail('nuke_pending');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, zones.NUKE_COST)) return fail('not_enough_resources'); // 1500 bois + 300 uranium
    RoomManager.#pay(eco, zones.NUKE_COST);
    this.#startBuild(game, player.id, 'nuke', giant.id, 'nuke', now);
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /**
   * Étape 221 : jeter la foudre radioactive prête, en (x, z), dans la zone d'influence de son géant irradié. Pendant BOLT_MS,
   * des orages frappent un rayon de NUKE_RADIUS m (NUKE_DAMAGE en tout à chaque armée et bâtiment ennemis). Une protection
   * anti-foudre ennemie dont la zone couvre la cible la dissipe (elle est consommée).
   */
  launchNuke(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.hasUpgrade(eco, 'nuke') || (eco.ccLevel ?? 1) < 5) return fail('not_available');
    const { x, z } = msg ?? {};
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    // (étape 440 : le géant qui la jette — { id } ; sinon le premier dont la foudre est prête)
    const giants = game.armies.filter((a) => a.owner === player.id && a.kind === 'troll');
    const giant = msg?.id === undefined ? giants.find((a) => a.bolt) ?? giants[0] : giants.find((a) => a.id === msg.id);
    if (!giant) return fail('no_giant');
    if (!giant.bolt) return fail('bolt_not_ready');
    const p = zones.armyPosAt(giant, now);
    if (Math.hypot(x - p.x, z - p.z) > zones.ARMY_TYPES.troll.range + 0.5) return fail('out_of_range');
    delete giant.bolt;
    const bolt = { id: game.nextNukeId++, owner: player.id, giant: giant.id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, at: now, until: now + zones.BOLT_MS };
    const shield = this.#boltShield(game, bolt, now);
    if (shield) {
      delete game.antinukes[shield]; // consommée : rachetable au même prix
      (game.boltEvents ??= []).push({ kind: 'nuke_intercepted', x: bolt.x, z: bolt.z, owner: bolt.owner, by: shield });
    } else {
      (game.nukes ??= []).push(bolt);
      room.broadcast({ type: 'nuke_launched', ...bolt, serverTime: now });
    }
    this.#announceEconomy(room, now);
    this.log('foudre radioactive', room.code, player.id);
    return { ok: true };
  }

  /** La protection anti-foudre (ennemie) dont la zone couvre la foudre : sa clé (« center:id » / « tower:id »), ou null. */
  #boltShield(game, bolt, now) {
    const hit = Object.entries(game.antinukes ?? {}).find(([key, n]) => {
      if (!(n > 0)) return false;
      const [kind, ref] = key.split(':');
      if (kind === 'center') {
        const c = game.zones[ref], e = game.economy[ref];
        return !zones.allied(game, ref, bolt.owner) && c && e && !game.eliminated.includes(ref) && Math.hypot(c[0] - bolt.x, c[1] - bolt.z) <= zones.zoneRadiusAt(e.zone, now);
      }
      const t = game.towers.find((q) => q.id === Number(ref));
      return t && !zones.allied(game, t.owner, bolt.owner) && Math.hypot(t.x - bolt.x, t.z - bolt.z) <= zones.towerRangeAt(t, game.economy[t.owner], now);
    });
    return hit ? hit[0] : null;
  }

  /**
   * Poser une mine explosive (amélioration « Mine explosive », depuis le centre de commandement) en (x, z) : dans sa zone
   * d'influence, sur un endroit complètement libre. 50 pétrole, 10 mines au plus en même temps.
   */
  placeMine(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.hasMines(eco)) return fail('not_available');
    const { x, z } = msg;
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    if (game.mines.filter((m) => m.owner === player.id).length >= zones.MINE_MAX) return fail('mine_limit');
    const px = Math.round(x * 100) / 100, pz = Math.round(z * 100) / 100;
    const ok = zones.mineSpotOk(px, pz, this.#influenceOf(game, player.id, now), {
      ...this.#buildObstacles(game), // (étape 596)
      armies: game.armies.map((a) => { const p = zones.armyPosAt(a, now); return [p.x, p.z, zones.armySpacing(a, { kind: 'infantry', men: zones.ARMY_MEN })]; }), // (étape 255 : écart selon les deux encombrements)
      mines: game.mines.filter((m) => m.owner === player.id).map((m) => [m.x, m.z]), // (celles des autres restent secrètes)
    });
    if (!ok) return fail('bad_spot');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, zones.MINE_COST)) return fail('not_enough_resources'); // 250 bois + 100 pétrole
    RoomManager.#pay(eco, zones.MINE_COST);
    const mine = { id: game.nextMineId++, owner: player.id, x: px, z: pz, charge: zones.MINE_DAMAGE };
    game.mines.push(mine);
    const site = this.#startBuild(game, player.id, 'mine', mine.id, 'mine', now); // étape 108 : armée seulement au bout de 30 s
    (game.hp.mines ??= {})[mine.id] = this.#siteHp(site, zones.MINE_HP); // destructible une fois détectée (étape 134 : PV qui montent pendant le chantier)
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true, id: mine.id };
  }

  /**
   * Étape 234 : enterrer une mine d'exploration ({ id } : l'armée « mine ») — il faut l'amélioration « Mine explosive ». Là où
   * elle est, elle devient une mine enterrée (invisible pour les adversaires sans détecteur), qui explose au passage d'une armée
   * ennemie (comme avant). Elle garde ses PV. Étape 236 : il lui faut 5 s pour s'enterrer (elle reste visible pendant ce temps).
   */
  buryMine(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.hasMines(eco)) return fail('not_available');
    const a = game.armies.find((q) => q.id === msg?.id && q.owner === player.id && q.kind === 'mine');
    if (!a) return fail('bad_target');
    if (a.buryUntil) return fail('building');
    // Étape 236 : elle s'arrête et creuse pendant BURY_MS (encore visible, et destructible) ; un ordre de marche l'interrompt
    const p = zones.armyPosAt(a, now);
    Object.assign(a, { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, path: null, at: now, buryFrom: now, buryUntil: now + zones.buryMsOf(eco) }); // (étape 550 : 1 s avec « Vitesse enfouissement mine »)
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Étape 236 : fin du creusement — la mine d'exploration devient une mine enterrée (armée aussitôt), avec ses PV. */
  #finishBury(game, a, now) {
    const mine = { id: game.nextMineId++, owner: a.owner, x: a.x, z: a.z, charge: zones.MINE_DAMAGE, ...(a.dark && { dark: true }), fromArmy: a.id }; // (étape 641 : fromArmy — la sélection la suit) // (étape 276 : une mine obscure reste comptée à part)
    game.mines.push(mine);
    (game.hp.mines ??= {})[mine.id] = Math.min(zones.MINE_HP * (a.dark ? zones.DARK_ARMY.hp : 1), a.hp);
    game.armies = game.armies.filter((q) => q !== a);
    for (const q of game.armies) { if (q.target?.kind === 'army' && q.target.id === a.id) q.target = null; if (q.autoTarget?.kind === 'army' && q.autoTarget.id === a.id) q.autoTarget = null; }
    RoomManager.#moveShield(game, `army:${a.id}`, `mine:${mine.id}`); // (étape 455 : son bouclier reste actif sous terre — invisible)
    void now;
    return mine;
  }

    /** Étape 234 : déterrer une de ses mines ({ id } : la mine) — elle redevient une mine d'exploration (visible), avec ses PV. */
  unburyMine(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const m = (game.mines ?? []).find((q) => q.id === msg?.id && q.owner === player.id);
    if (!m) return fail('bad_target');
    const hp = game.hp.mines?.[m.id] ?? zones.MINE_HP;
    game.mines = game.mines.filter((q) => q !== m);
    delete game.hp.mines?.[m.id];
    if (game.builds) game.builds = game.builds.filter((b) => !(b.kind === 'mine' && b.ref === m.id));
    for (const q of game.armies) { if (q.target?.kind === 'mine' && q.target.id === m.id) q.target = null; if (q.autoTarget?.kind === 'mine' && q.autoTarget.id === m.id) q.autoTarget = null; }
    // (étape 634 : une mine OBSCURE le reste en ressortant — PV max, vitesse et couleur d'armée obscure)
    const dk = m.dark ? zones.DARK_ARMY : null;
    const army = { id: game.nextArmyId++, owner: player.id, x: m.x, z: m.z, kind: 'mine', men: 1, hp, maxHp: Math.round(zones.MINE_HP * (dk?.hp ?? 1)), path: null, at: now,
      speed: zones.armySpeedOf('mine', eco.armySpeedMult ?? 1) * (dk?.speed ?? 1), ...(m.dark && { dark: true }), unburied: now, fromMine: m.id }; // (étape 641 : fromMine — la sélection la suit) // (étape 636 : sortie de terre — dessinée sans animation d'apparition ; étape 639 : quand — la terre jaillit 0,5 s)
    game.armies.push(army);
    RoomManager.#moveShield(game, `mine:${m.id}`, `army:${army.id}`); // (étape 455 : son bouclier réapparaît, dans le même état)
    this.#announceEconomy(room, now);
    return { ok: true, id: army.id };
  }

  /** Installer LE système anti-missile nucléaire d'un de ses bâtiments ({ kind: 'center' } ou { kind: 'tower', id }) : un seul à la fois. */
  addAntinukes(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    if (!zones.hasUpgrade(eco, 'antinuke') || (eco.ccLevel ?? 1) < 5) return fail('not_available');
    const { target } = msg;
    const qty = 1;
    if (!target || typeof target !== 'object') return fail('bad_message');
    let key = null;
    if (target.kind === 'center') key = `center:${player.id}`;
    else if (target.kind === 'tower' && game.towers.some((t) => t.id === target.id && t.owner === player.id && !zones.isBarracks(t))) key = `tower:${target.id}`; // (pas sur une caserne)
    if (!key) return fail('bad_target');
    if ((game.antinukes?.[key] ?? 0) >= 1) return fail('antinuke_installed');
    if ((game.builds ?? []).some((b) => b.kind === 'antinuke' && b.ref === key)) return fail('building');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, zones.ANTINUKE_COST, qty)) return fail('not_enough_resources');
    RoomManager.#pay(eco, zones.ANTINUKE_COST, qty);
    this.#startBuild(game, player.id, 'antinuke', key, 'antinuke', now); // étape 108 : installé au bout de 25 s
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Tour d'influence détruite : elle disparaît, et sa zone d'influence avec elle. */
  #destroyTower(game, id) {
    const t = game.towers.find((q) => q.id === id);
    if (game.builds) game.builds = game.builds.filter((b) => !((b.kind === 'tower' || b.kind === 'barracks') && b.ref === id) && !(b.kind === 'army' && b.at === id && !b.pool)); // (chantier détruit ; caserne : sa file d'armées est perdue — étape 342 : la production partagée continue ailleurs)
    for (const b of game.builds ?? []) if (b.pool && b.at === id && !b.done) { delete b.at; b.slots = 0; } // (une armée en cours : reprise par une autre caserne)
    game.towers = game.towers.filter((q) => q.id !== id);
    delete game.hp.towers[id];
    if (game.antinukes) delete game.antinukes[`tower:${id}`]; // et ses anti-missiles
    return { kind: 'tower', x: t?.x ?? 0, z: t?.z ?? 0, owner: t?.owner ?? null, ...(zones.isBarracks(t) && { barracks: true }) };
  }

  /**
   * Places occupées par les armées autres que `self` : là où une armée est arrêtée, ou la destination d'une armée en marche
   * (sans cible d'attaque). [[x, z], ...]
   */
  #armySpots(game, self, now) {
    const out = [];
    for (const a of game.armies) {
      if (a === self) continue;
      const p = zones.armyPosAt(a, now);
      const end = a.path?.[a.path.length - 1];
      out.push((!a.target || a.repos) && end && !p.arrived ? [end[0], end[1], a] : [p.x, p.z, a]); // (étape 161 : une armée qui se décale au combat : sa nouvelle place est prise ; étape 255 : + l'armée, pour son encombrement)
    }
    return out;
  }

  /**
   * Un point libre (praticable, assez loin des autres armées — étape 255 : selon leur encombrement, armySpacing) le plus près possible de (x, z), ou null si (x, z)
   * l'est déjà. Les armées ne se superposent jamais exactement : on peut toujours les distinguer et les sélectionner.
   */
  #freeSpot(game, army, x, z, now, keep = null) { // keep(x, z) : condition en plus (rester à portée de sa cible)
    const S = Math.max(2.5, 2 * zones.armyBodyRadius(army) + zones.ARMY_BODY_GAP); // (étape 255 : pas des anneaux de recherche, selon sa taille)
    const taken = this.#armySpots(game, army, now);
    const obst = this.#obstacles(game);
    const free = (px, pz) => taken.every(([qx, qz, b]) => Math.hypot(qx - px, qz - pz) >= zones.armySpacing(army, b) - 1e-6)
      && obst.every((o) => pathfind.obstacleGap(o, px, pz) >= 0); // (ni sur une ressource, ni sur un bâtiment)
    if (free(x, z)) return null;
    const from = zones.armyPosAt(army, now);
    // (étape 161 : autour d'une cible à garder à portée, des anneaux plus serrés — assez de places pour tout un groupe)
    const rings = keep ? [3, 4.5, 6, 7, 7.5, 8.5, 10, 12, 14, 16].map((r) => [r, Math.ceil((2 * Math.PI * r) / 2)]) : [1, 2, 3, 4, 5, 6].map((k) => [k * S, k * 8]);
    for (const [r, n] of rings) {
      const cands = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; cands.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
      cands.sort((p, q) => Math.hypot(p[0] - from.x, p[1] - from.z) - Math.hypot(q[0] - from.x, q[1] - from.z)); // du côté d'où elle vient
      const good = cands.filter(([px, pz]) => pathfind.isWalkable(px, pz) && free(px, pz) && (!keep || keep(px, pz)));
      const ok = good[0];
      if (ok) return [Math.round(ok[0] * 100) / 100, Math.round(ok[1] * 100) / 100];
    }
    return null;
  }

  /**
   * Étape 164 : collisions EN MARCHE entre armées d'un même joueur (même quand leurs chemins convergent) — étape 499 : entre
   * TOUTES les armées (alliées et ennemies aussi : elles ne se traversent plus, et peuvent se bloquer). À chaque pas, chaque
   * armée en marche regarde un peu devant elle ; si elle va toucher une de ses armées :
   *   - arrêtée près de sa propre destination : elle s'arrête là (elle est arrivée, à côté d'elle) — en attaque : une place
   *     libre à portée de la cible, ou elle attend juste derrière ;
   *   - arrêtée ailleurs sur sa route : elle la contourne (nouvel itinéraire, au plus une fois par seconde) ;
   *   - en marche : elle lui laisse le passage (elle attend sur place, puis la contourne si ça dure) — face à face, la plus
   *     récente cède.
   */
  #avoidCollisions(game, now) {
    const S = (a, b) => zones.armySpacing(a, b); // (étape 255 : selon l'encombrement des deux armées)
    let changed = false;
    const pos = new Map(game.armies.map((a) => [a.id, zones.armyPosAt(a, now)]));
    const moving = (a) => !!a.path && !pos.get(a.id).arrived;
    const ahead = (a, d) => { // position à `d` m plus loin sur son chemin
      const p = pos.get(a.id);
      let left = d, px = p.x, pz = p.z;
      const path = a.paused ? a.paused.path : a.path.slice(p.leg);
      for (const [qx, qz] of path) {
        const len = Math.hypot(qx - px, qz - pz);
        if (left <= len) { const t = len ? left / len : 0; return [px + (qx - px) * t, pz + (qz - pz) * t]; }
        left -= len; px = qx; pz = qz;
      }
      return [px, pz];
    };
    const blockerOf = (a, look) => {
      const p = pos.get(a.id), la = ahead(a, look);
      let best = null, bd = Infinity;
      for (const b of game.armies) {
        if (b === a || zones.isConvoy(b)) continue;
        if (b.owner !== a.owner && zones.hiddenFrom(game, b, a.owner, now)) continue; // (étape 499 : une unité invisible qu'elle ne voit pas ne la gêne pas)
        if ((a.target?.kind === 'army' && a.target.id === b.id) || (a.autoTarget?.kind === 'army' && a.autoTarget.id === b.id)) continue; // (sa cible : elle va au contact)
        const q = pos.get(b.id);
        const dNow = Math.hypot(p.x - q.x, p.z - q.z), dNext = Math.hypot(la[0] - q.x, la[1] - q.z);
        if (dNext < S(a, b) - 0.3 && dNext < dNow - 0.05 && dNext < bd) { bd = dNext; best = b; } // (elle s'en approche)
      }
      return best;
    };
    const obstaclesWith = (a, extra) => this.#obstacles(game).concat(extra.map((b) => { const q = pos.get(b.id); return [q.x, q.z, S(a, b) - 0.6]; }));
    for (const a of game.armies) {
      if (zones.isConvoy(a) || (!moving(a) && !a.paused)) continue;
      const look = Math.max(2, (a.speed ?? zones.ARMY_SPEED) * 0.7);
      const b = blockerOf(a, look);
      const p = pos.get(a.id);
      if (a.paused) { // elle attend : la voie est libre -> elle repart ; ça dure -> elle contourne
        if (!b) { a.path = a.paused.path; a.at = now; a.paused = null; a.settledAt = null; changed = true; continue; }
        if (now - a.paused.since > 2500) {
          const end = a.paused.path.at(-1);
          const path = pathfind.findPath(a.x, a.z, end[0], end[1], obstaclesWith(a, [b]));
          a.paused = path ? null : { ...a.paused, since: now };
          if (path) { a.path = path; a.at = now; changed = true; }
        }
        continue;
      }
      if (!b) continue;
      const end = a.path.at(-1);
      const q = pos.get(b.id);
      if (!moving(b) && !b.paused) {
        if (Math.hypot(q.x - end[0], q.z - end[1]) < S(a, b) * 1.6) { // près de sa destination : elle est arrivée, à côté
          this.#halt(a, now);
          if (a.target) { // en attaque : une place à portée, sinon elle attend juste derrière
            const info = this.#targetInfo(game, a.target, now);
            const spot = info && this.#rangeSpot(game, a, info, now);
            const path = spot && pathfind.findPath(a.x, a.z, spot[0], spot[1], obstaclesWith(a, [b]));
            if (path) { a.path = path; a.at = now; a.repos = true; } else if (info) a.waitFor = RoomManager.#key(a.target);
          }
          changed = true;
          continue;
        }
        if (now - (a.detourAt ?? 0) > 1000) { // sur sa route : elle la contourne
          a.detourAt = now;
          this.#halt(a, now);
          const path = pathfind.findPath(a.x, a.z, end[0], end[1], obstaclesWith(a, [b]));
          a.path = path ?? [end];
          a.at = now;
          changed = true;
        }
        continue;
      }
      // b est en marche : céder le passage (face à face : la plus récente cède)
      const bBlocked = blockerOf(b, Math.max(2, (b.speed ?? zones.ARMY_SPEED) * 0.7)) === a;
      if (bBlocked && a.id < b.id) continue;
      const rest = a.path.slice(p.leg);
      this.#halt(a, now);
      a.paused = { path: rest.length ? rest : [end], since: now };
      a.path = [[a.x, a.z]]; // (l'ordre reste : elle est simplement arrêtée là pour l'instant)
      changed = true;
    }
    return changed;
  }

  /** Étape 161 : une place libre à portée de la cible `info` pour cette armée (ou null). */
  #rangeSpot(game, army, info, now) {
    const R = zones.armyRange(army, game.economy[army.owner]);
    return this.#freeSpot(game, army, info.x, info.z, now, (x, z) => this.#reaches(game, army, info, x, z, R)); // (étape 201 : depuis le bord d'un rocher)
  }

  /**
   * Armées arrêtées les unes sur les autres (étape 97), alliées ou ennemies : la DERNIÈRE arrivée se décale vers un point libre
   * tout proche. Une armée qui combat reste à portée de sa cible. Renvoie true si une armée s'est déplacée.
   */
  #unstack(game, now, engaged) {
    let moved = false;
    const still = [];
    for (const a of game.armies) {
      if (zones.isConvoy(a)) continue; // (étape 146 : un convoi d'ouvriers va droit à son chantier, on ne le déplace pas)
      const stopped = (!a.path || zones.armyPosAt(a, now).arrived) && !a.paused; // (une armée qui attend le passage n'est pas arrivée)
      if (!stopped) { a.settledAt = null; continue; }
      a.repos = false; // (étape 161 : décalage terminé)
      a.settledAt ??= now;
      still.push(a);
    }
    for (const a of still) {
      // En attaque sur ordre : seulement une fois arrivée au combat (étape 161 : plusieurs armées envoyées sur la même cible
      // s'arrêtent au même endroit — elles se décalent, en restant à portée)
      if (a.target && (!engaged.get(a.id) || a.target.kind === 'army')) continue; // (contre une armée, qui bouge : comme avant)
      const p = zones.armyPosAt(a, now);
      const before = still.some((b) => b !== a && (b.settledAt < a.settledAt || (b.settledAt === a.settledAt && b.id < a.id))
        && Math.hypot(zones.armyPosAt(b, now).x - p.x, zones.armyPosAt(b, now).z - p.z) < zones.armySpacing(a, b) - 0.3);
      if (!before) continue;
      const key = engaged.get(a.id) ?? null;
      let keep = null, around = [p.x, p.z];
      if (key) { // elle combat : sa nouvelle place doit rester à portée de sa cible
        const [kind, ref] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
        const info = this.#targetInfo(game, kind === 'exploit' || kind === 'boulder' || kind === 'rock' || kind === 'decor' ? { kind, index: Number(ref) } : { kind, id: kind === 'center' ? ref : Number(ref) }, now);
        if (!info) continue;
        const R = zones.armyRange(a, game.economy[a.owner]);
        keep = (x, z) => this.#reaches(game, a, info, x, z, R);
        around = [info.x, info.z]; // autour de la cible (étape 161 : bâtiment compris), toujours à portée
      }
      let spot = this.#freeSpot(game, a, around[0], around[1], now, keep);
      if (!spot && keep && a.target) { // (étape 161 : plus de place à portée : elle attend juste derrière, sans chevauchement)
        spot = this.#freeSpot(game, a, around[0], around[1], now);
        if (spot) a.waitFor = RoomManager.#key(a.target);
      }
      if (!spot) continue;
      this.#halt(a, now);
      const path = pathfind.findPath(a.x, a.z, spot[0], spot[1], this.#obstacles(game));
      if (!path) continue;
      a.path = path;
      a.at = now;
      a.settledAt = null;
      if (a.target) a.repos = true; // (le combat ne l'arrête pas pendant ce petit décalage)
      moved = true;
    }
    return moved;
  }

  /**
   * Obstacles que les armées contournent (étape 105), comme les rochers et les lacs : toutes les ressources (exploitées ou
   * non), les centres de commandement et les tours d'influence. [[x, z, rayon], ...]
   */
  /** (x, z) poussé hors des obstacles (au bord du plus proche, côté (x, z)). */
  #outOfObstacles(game, x, z) {
    for (let k = 0; k < 3; k++) {
      const o = this.#obstacles(game).find((q) => pathfind.obstacleGap(q, x, z) < 0);
      if (!o) break;
      const d = Math.hypot(x - o[0], z - o[1]), ux = d > 1e-5 ? (x - o[0]) / d : 1, uz = d > 1e-5 ? (z - o[1]) / d : 0;
      // (étape 355 : l'obstacle peut être une boîte — on cherche le long de cette direction le premier point à 0,3 m de son bord)
      let lo = d, hi = pathfind.obstacleReach(o) + 0.3;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (pathfind.obstacleGap(o, o[0] + ux * m, o[1] + uz * m) < 0.3) lo = m; else hi = m; }
      x = o[0] + ux * hi; z = o[1] + uz * hi;
    }
    return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
  }

  // Étape 212 : le centre de commandement et la caserne grandissent avec le niveau du centre de leur propriétaire
  #ccLevelOf(game, id) { return game.economy?.[id]?.ccLevel ?? 1; }
  #centerR(game, id) { return zones.centerFootprint(this.#ccLevelOf(game, id)); }
  #towerR(game, t) { return zones.buildingRadius(t, game.economy?.[t.owner]); }
  /**
   * Étape 596 : les obstacles d'une pose de bâtiment (zones.buildingObstacles) — les centres debout ; `rebuild` (un centre
   * reconstruit) : sans les centres tombés, avec ceux en chantier.
   */
  #buildObstacles(game, { rebuild = false } = {}) {
    const centers = Object.entries(game.zones).filter(([id]) => !game.eliminated.includes(id) && !(rebuild && game.fallen?.[id])).map(([, c]) => c);
    if (rebuild) for (const b of game.builds ?? []) if (b.kind === 'center') centers.push([b.x, b.z]);
    return zones.buildingObstacles({ resources: game.resources, centers, towers: game.towers, economy: game.economy });
  }
  #towerObstacle(game, t) { return zones.isBarracks(t) ? zones.barracksObstacle(zones.barracksLevel(game.economy?.[t.owner])) : zones.OBSTACLE_RADIUS.tower; }

  #obstacles(game) {
    // (étape 355 : une exploitation construite — son collider, au ras de son socle ; une ressource libre ou réservée : 3,5 m — étape 356 : la node uranium, son collider)
    const out = game.resources.map((r, i) => (!r ? null : game.hp.exploits?.[i] !== undefined ? zones.solidObstacle(zones.exploitSolid(r[0]), r[1], r[2]) : zones.solidObstacle(zones.nodeSolid(r[0]), r[1], r[2]))).filter(Boolean); // (étape 170 : une ressource épuisée libère sa place)
    for (const [id, c] of Object.entries(game.zones)) if (!game.eliminated.includes(id) && !game.fallen?.[id]) out.push(zones.solidObstacle(zones.centerSolid(this.#ccLevelOf(game, id)), c[0], c[1], zones.OBSTACLE_MARGIN)); // (étape 355 : son collider exact)
    for (const t of game.towers ?? []) { if (zones.isBarracks(t)) out.push(...zones.barracksDiscs(t.x, t.z, zones.barracksLevel(game.economy?.[t.owner]))); else out.push(zones.solidObstacle(zones.towerSolid(), t.x, t.z, zones.OBSTACLE_MARGIN)); } // (étape 342 : la caserne de niveau 1, rectangulaire ; étape 355 : toutes, leur collider)
    for (const [x, z, r] of this.#decorSolids(game)) out.push([x, z, r + 1.2]); // (étape 201 : les rochers encore debout ; étape 281 : la statue, les ruines ; étape 283 : au plus près de l'asset)
    return out;
  }

  /**
   * L'armée, en (x, z), peut-elle frapper la cible `info` ? Étape 283 : un objet destructible (`near` : son rayon réel) se frappe
   * au contact — les armées au corps à corps s'en approchent jusqu'à son bord ; les tireurs (canonniers, tourelle) gardent leur
   * portée. Étape 355 : de même pour un bâtiment (`body` : son collider, ajusté à l'asset) — au corps à corps, le bord de la
   * formation vient à MELEE_GAP de ses murs. Sinon : la zone d'influence de l'armée doit couvrir assez la cible (depuis son bord : `reach`).
   */
  #reaches(game, army, info, x, z, R = zones.armyRange(army, game.economy[army.owner])) {
    const dist = Math.hypot(info.x - x, info.z - z);
    const melee = !zones.isArcher(army) && !zones.isGun(army);
    // (étape 355 : au moins à la marge des obstacles + 2,2 m — les trajets suivent une grille de 2 m : une petite armée ne peut
    // pas toujours s'arrêter plus près du mur ; elle frapperait sinon dans le vide sans jamais arriver)
    if (info.body && melee) return pathfind.obstacleGap(info.body, x, z) <= Math.max(zones.armyBodyRadius(army) + zones.MELEE_GAP, zones.OBSTACLE_MARGIN + 2.2);
    if (info.near !== undefined && melee) return dist <= info.near + zones.armyBodyRadius(army) + 1.6;
    if (info.near !== undefined) return dist - info.near <= R; // (étape 626 : un rocher, un monument, un objet de la nuit — à distance, le cercle de portée doit toucher son bord visible)
    return zones.inRangeOf(Math.max(0, dist - (info.reach ?? 0)), R, game.radius);
  }

  /** Étape 281 : le décor destructible encore debout (rochers, statue, ruines) : [[x, z, r], ...] — r : son rayon réel (étape 283). */
  #decorSolids(game) {
    const out = [];
    for (const i of Object.keys(game.rocks ?? {})) { const k = ROCKS[i]; if (k) out.push([k.x, k.z, k.r * zones.NIGHT_DECOR.rock.near]); }
    for (const i of Object.keys(game.decor ?? {})) { const k = DECOR[i]; if (k) out.push([k.x, k.z, k.r * zones.NIGHT_DECOR[k.kind].near]); }
    return out;
  }
  /** Étape 281 : une cible du décor maudit (destructible seulement pendant l'Obscurité). */
  static #cursed(t) { return t?.kind === 'decor'; } // (étape 307 : les rochers se brisent à tout moment)

  /** Arrête une armée là où elle est. */
  #halt(army, now) {
    const p = zones.armyPosAt(army, now);
    army.x = Math.round(p.x * 100) / 100;
    army.z = Math.round(p.z * 100) / 100;
    army.path = null;
    army.at = now;
  }

  /**
   * Attaque : l'armée sélectionnée vise un bâtiment ou une armée ADVERSE. Hors de portée, elle marche jusqu'à la cible (et la
   * poursuit si c'est une armée) ; à portée, le combat est engagé (géré par `combat`). Une autre attaque ou un ordre de marche l'annule.
   */
  // ---------- Étape 285 : les alliances, par les messagers ----------

  /** Le messager d'un joueur (vivant), ou null. */
  static #messengerOf(game, owner) { return game.armies.find((a) => a.owner === owner && zones.isMessenger(a)) ?? null; }

  /** Les messagers de ces deux joueurs sont-ils à portée l'un de l'autre (MESSENGER.range, + une petite marge) ? */
  static #messengersMeet(game, a, b, now) {
    const ma = RoomManager.#messengerOf(game, a), mb = RoomManager.#messengerOf(game, b);
    if (!ma || !mb) return false;
    const p = zones.armyPosAt(ma, now), q = zones.armyPosAt(mb, now);
    return Math.hypot(p.x - q.x, p.z - q.z) <= zones.MESSENGER.range + 0.75;
  }

  /** Envoie un message à un joueur de la partie (s'il est là). */
  static #tell(room, id, obj) { room.players.get(id)?.send(obj); }

  /**
   * « Demander une alliance » : msg = { to: idJoueur }. Il faut que les deux messagers soient à portée l'un de l'autre, que
   * les deux joueurs ne soient pas déjà alliés, qu'aucune demande ne soit en cours entre eux et qu'ils ne viennent pas de rompre.
   */
  allyRequest(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const to = msg?.to;
    if (typeof to !== 'string' || to === player.id || !game.zones[to] || game.eliminated.includes(to)) return fail('bad_message');
    if (zones.allied(game, to, player.id)) return fail('already_allied');
    const key = zones.pairKey(to, player.id);
    if ((game.allyCooldown?.[key] ?? 0) > now) return fail('ally_cooldown');
    if ((game.allyRequests ?? []).some((r) => zones.pairKey(r.from, r.to) === key)) return fail('ally_pending');
    if (!RoomManager.#messengersMeet(game, player.id, to, now)) return fail('messengers_apart');
    const req = { from: player.id, to, at: now, until: now + zones.MESSENGER.requestMs };
    (game.allyRequests ??= []).push(req);
    const target = room.players.get(to);
    if (target?.bot) req.botAt = now + 1500 + Math.random() * 2500; // (une IA répond après un instant)
    RoomManager.#tell(room, to, { type: 'alliance', event: 'request', from: player.id, to, until: req.until });
    RoomManager.#tell(room, player.id, { type: 'alliance', event: 'sent', from: player.id, to, until: req.until });
    this.#announceEconomy(room, now);
    this.log('alliance demandée', room.code, player.id, '->', to);
    return { ok: true };
  }

  /** Réponse à une demande d'alliance : msg = { from: idJoueur, accept: bool }. */
  allyAnswer(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    if (typeof msg?.from !== 'string' || typeof msg.accept !== 'boolean') return fail('bad_message');
    return this.#answer(room, msg.from, player.id, msg.accept, now);
  }

  #answer(room, from, to, accept, now) {
    const game = room.game;
    const req = (game.allyRequests ?? []).find((r) => r.from === from && r.to === to && r.until > now);
    if (!req) return fail('no_request');
    game.allyRequests = game.allyRequests.filter((r) => r !== req);
    if (accept && !game.eliminated.includes(from) && !game.eliminated.includes(to)) {
      const until = now + zones.MESSENGER.allianceMs;
      (game.alliances ??= {})[zones.pairKey(from, to)] = { a: from, b: to, from: now, until };
      for (const id of [from, to]) RoomManager.#tell(room, id, { type: 'alliance', event: 'formed', from, to, until });
      // Leurs armées arrêtent de se battre : les cibles devenues alliées sont abandonnées
      for (const a of game.armies) for (const k of ['target', 'autoTarget']) {
        const info = a[k] && (a.owner === from || a.owner === to) ? this.#targetInfo(game, a[k], now) : null;
        if (info && zones.allied(game, info.owner, a.owner) && info.owner !== a.owner) a[k] = null;
      }
      this.log('alliance conclue', room.code, from, to);
    } else {
      for (const id of [from, to]) RoomManager.#tell(room, id, { type: 'alliance', event: 'refused', from, to });
    }
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Fin d'une alliance — `reason` : 'expired' (son temps est écoulé) ou 'betrayal' (`by` a attaqué son allié). */
  #endAlliance(room, a, b, reason, now, by = null) {
    const game = room.game, key = zones.pairKey(a, b);
    if (!game.alliances?.[key]) return;
    delete game.alliances[key];
    (game.allyCooldown ??= {})[key] = now + zones.MESSENGER.cooldownMs;
    for (const id of [a, b]) RoomManager.#tell(room, id, { type: 'alliance', event: 'ended', from: a, to: b, reason, ...(by && { by }), cooldownUntil: now + zones.MESSENGER.cooldownMs });
    this.#announceEconomy(room, now);
    this.log('alliance finie', room.code, a, b, reason);
  }

  /** Les alliances qui arrivent à leur terme, les demandes sans réponse, et les réponses des IA. */
  #allianceStep(room, now) {
    const game = room.game;
    for (const [key, al] of Object.entries(game.alliances ?? {})) if (al.until <= now) this.#endAlliance(room, al.a, al.b, 'expired', now);
    for (const r of [...(game.allyRequests ?? [])]) {
      if (r.until <= now) {
        game.allyRequests = game.allyRequests.filter((q) => q !== r);
        for (const id of [r.from, r.to]) RoomManager.#tell(room, id, { type: 'alliance', event: 'expired', from: r.from, to: r.to });
        room.ecoDirty = true;
      } else if (r.botAt !== undefined && now >= r.botAt) this.#answer(room, r.from, r.to, this.#botAccepts(game, r.to, r.from, now), now);
    }
  }

  /**
   * Une IA accepte-t-elle l'alliance que `from` lui propose ? Non s'il l'attaque en ce moment (une de ses armées dans la zone
   * d'influence de l'IA, ou il a frappé son centre il y a peu) ; oui sinon.
   */
  #botAccepts(game, bot, from, now) {
    const mine = this.#influenceOf(game, bot, now);
    const hostile = game.armies.some((a) => a.owner === from && !zones.isMessenger(a) && (() => { const p = zones.armyPosAt(a, now); return zones.inInfluence(mine, p.x, p.z, 0); })());
    return !hostile;
  }

  attack(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { id, target } = msg;
    if (!Number.isInteger(id) || !target || typeof target !== 'object') return fail('bad_message');
    const army = game.armies.find((a) => a.id === id);
    if (!army) return fail('bad_message');
    if (army.owner !== player.id) return fail('not_yours');
    if (army.mad && !army.mad.by) return fail('army_mad'); // (étape 279)
    if (!zones.canAttack(army)) return fail('no_attack'); // le géant irradié n'attaque pas
    let t = null;
    if (target.kind === 'center' && typeof target.id === 'string') t = { kind: 'center', id: target.id };
    else if (target.kind === 'exploit' && Number.isInteger(target.index)) t = { kind: 'exploit', index: target.index };
    else if (target.kind === 'army' && Number.isInteger(target.id)) t = { kind: 'army', id: target.id };
    else if (target.kind === 'tower' && Number.isInteger(target.id)) t = { kind: 'tower', id: target.id };
    else if (target.kind === 'mine' && Number.isInteger(target.id)) t = { kind: 'mine', id: target.id };
    else if (target.kind === 'boulder' && Number.isInteger(target.index)) t = { kind: 'boulder', index: target.index }; // (étape 196)
    else if (target.kind === 'rock' && Number.isInteger(target.index)) t = { kind: 'rock', index: target.index }; // (étape 201)
    else if (target.kind === 'relic' && Number.isInteger(target.id)) t = { kind: 'relic', id: target.id }; // (étape 279)
    else if (target.kind === 'decor' && Number.isInteger(target.index)) t = { kind: 'decor', index: target.index }; // (étape 281)
    if (!t) return fail('bad_message');
    const pillage = msg.pillage === true; // (étape 288 : « Piller » — les pilleurs ; étape 320 : sur une exploitation ennemie)
    if (pillage && (army.kind !== 'saboteur' || t.kind !== 'exploit')) return fail('bad_target');
    if (RoomManager.#cursed(t) && !RoomManager.#isDark(game, now)) return fail('not_dark'); // (étape 281 : seulement pendant l'Obscurité)
    if (t.kind === 'mine' && !zones.detectedMines(game, player.id, game.mines ?? [], now).some((m) => m.id === t.id)) return fail('bad_target'); // mine non détectée
    const info = this.#targetInfo(game, t, now);
    if (!info) {
      // Étape 610 : un bâtiment ou un objet visé sous le brouillard, déjà détruit (le joueur ne le savait pas) : l'armée va
      // simplement à l'endroit où il le voyait (msg.at) — jamais pour une armée ou une mine
      const at = msg.at;
      if (t.kind !== 'army' && t.kind !== 'mine' && at && typeof at === 'object') return this.moveArmy(room, player, { id, x: at.x, z: at.z }, now);
      return fail('bad_target');
    }
    if (t.kind === 'army' && zones.hiddenFrom(game, game.armies.find((q) => q.id === t.id), player.id, now)) return fail('bad_target'); // (étape 480 : invisible — Akhenor)
    if (info.owner === player.id) return fail('own_target');
    if (zones.allied(game, info.owner, player.id)) { // (étape 180) — étape 285 : un allié par alliance : l'attaquer la rompt (trahison)
      if (!game.alliances?.[zones.pairKey(info.owner, player.id)]) return fail('ally_target');
      this.#endAlliance(room, info.owner, player.id, 'betrayal', now, player.id);
    }

    this.#halt(army, now);
    army.target = t;
    if (pillage) army.pillage = { since: null }; else delete army.pillage; // (étape 288)
    army.waitFor = null;
    army.paused = null;
    army.autoTarget = null;
    army.repathAt = 0;
    this.#chase.set(army, { auto: false, leash: null, lastSeen: [info.x, info.z] }); // ordre du joueur : il a la main
    if (!this.#reaches(game, army, info, army.x, army.z, zones.armyRange(army, eco))) {
      const path = pathfind.findPath(army.x, army.z, info.x, info.z, this.#obstacles(game));
      if (!path) { army.target = null; return fail('no_path'); }
      army.path = path;
      army.repathAt = now;
    }
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /**
   * Un pas de combat (appelé ~5 fois par seconde) : marche vers les cibles, poursuite, dégâts (1 soldat = 1 dégât / s, dégâts
   * mutuels, riposte automatique d'une armée sans ordre), destructions et élimination des joueurs sans centre de commandement.
   */
  combat(room, now = Date.now()) {
    const game = room.game;
    if (room.phase !== 'playing' || !game || game.placeFrom === undefined || now < game.startAt || !game.hp || game.over || game.pause) return;
    const dt = game.lastCombat ? Math.min(1, (now - game.lastCombat) / 1000) : 0;
    game.lastCombat = now;
    if (dt <= 0) return;
    const repaired = this.#repairStep(room, dt, now) | this.#sabotageStep(game, now) | this.#bankStep(room, now) | this.#pillageStep(room, now) | this.#livionStep(game, dt, now); // (étape 449 : Valérion — régénération, boucliers) // (étape 288 : le butin des pilleurs rentré ; étape 320 : le pillage des exploitations)
    if (game.armies.length === 0 && !(game.nukes ?? []).length && !(game.impacts ?? []).length && !(game.blazes ?? []).length) { if (repaired) this.#announceEconomy(room, now); return; } // (étape 489 : un brasier brûle aussi les bâtiments)

    let changed = !!repaired;
    const damage = new Map(); // clé de cible -> dégâts de ce pas
    const by = new Map(); // clé de cible -> { idJoueur: dégâts } (pour savoir qui a porté le coup fatal)
    const darkNow = RoomManager.#isDark(game, now); // (étape 279 : les avantages des dieux de l'ombre)
    const lastBy = new Map(); // (étape 282 : clé de cible -> { owner, army } : la dernière unité qui l'a frappée — le coup fatal)
    // (étape 489 : Kleomène — une unité ennemie mise à feu : elle brûle `rule.durationMs` (prolongé à chaque coup ; annoncé au plus 1 fois/s))
    const ignite = (v, owner, rule) => {
      const until = now + rule.durationMs;
      if (v.burnUntil > until - 1000 && v.burnBy === owner) return;
      v.burnUntil = until; v.burnBy = owner; v.burnDps = rule.dps;
      changed = true;
    };
    const hit = (t, dmg, owner, armyId = null) => {
      const victim = this.#targetInfo(game, t, now)?.owner;
      this.#engage(game, owner, victim, now); // qui a commencé ? (alerte d'attaque : étape 133)
      if (darkNow && victim) dmg *= zones.heroPerk(game, victim, 'darkShield', 1); // (étape 279 : Néoptis — son bouclier, dégâts ÷ 2)
      const k = RoomManager.#key(t);
      if (t.kind !== 'army') (game.lastHit ??= {})[k] = now; // (étape 450 : un bâtiment frappé ne se régénère plus — Valérion)
      const sh = darkNow ? null : game.shields?.[k]; // (étape 449 : le bouclier de Valérion encaisse d'abord — sauf pendant l'Obscurité)
      if (sh) {
        const took = Math.min(sh.hp, dmg);
        sh.hp -= took; dmg -= took;
        if (sh.hp <= 1e-6) this.#shieldBroken(game, k, now);
        if (dmg <= 0) return;
      }
      if (armyId !== null && owner && t.kind === 'army') { // (étape 489 : frappée par une unité de Kleomène — elle prend feu)
        const rule = zones.heroPerk(game, owner, 'burnOnHit');
        const v = rule && game.armies.find((q) => q.id === t.id);
        if (v && !zones.allied(game, v.owner, owner)) ignite(v, owner, rule);
      }
      damage.set(k, (damage.get(k) ?? 0) + dmg);
      const m = by.get(k) ?? {};
      m[owner] = (m[owner] ?? 0) + dmg;
      by.set(k, m);
      if (owner) lastBy.set(k, { owner, army: armyId });
    };
    const engagedNow = new Map(); // id d'armée -> clé de la cible frappée
    // (étape 463 : l'Obscurité arrivée, la tourelle ancienne d'Atlasien se détruit d'elle-même — elle se disloque comme sous les coups)
    if (darkNow) for (const a of game.armies) if (zones.isAncient(a)) hit({ kind: 'army', id: a.id }, a.hp + 1, null);
    let mineEvents = game.boltEvents?.length ? game.boltEvents.splice(0) : []; // mines qui explosent pendant ce pas (étape 221 : et les foudres dissipées)
    // Tireurs : une salve toutes les 3 s (la première dès qu'une cible est à portée) ; attaqués au corps à corps, ils ne tirent pas
    const pos = new Map(game.armies.map((a) => [a.id, zones.armyPosAt(a, now)]));
    // (étape 486 : une unité invisible — Akhenor — sortie de la zone des détecteurs : ceux qui la visaient la perdent de vue)
    for (const q of game.armies) for (const k of ['target', 'autoTarget']) {
      const tg = q[k];
      if (tg?.kind !== 'army') continue;
      const v = game.armies.find((w) => w.id === tg.id);
      if (v?.invisible && zones.hiddenFrom(game, v, q.owner, now)) { q[k] = null; if (k === 'target') { this.#chase.delete(q); this.#halt(q, now); } changed = true; }
    }
    if ((game.storms ?? []).length) { // (étape 474 ; étape 476 : l'orage de Childéric — chaque éclair, à son impact, frappe les unités ennemies autour)
      const keep = [];
      for (const st of game.storms) {
        if (st.at > now) { keep.push(st); continue; }
        for (const a of game.armies) {
          if (zones.allied(game, a.owner, st.owner)) continue; // (ni les siennes, ni celles de ses alliés)
          const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
          if (Math.hypot(q.x - st.x, q.z - st.z) <= st.r + zones.armyBodyRadius(a) * 0.5) hit({ kind: 'army', id: a.id }, st.dmg, st.owner);
        }
      }
      game.storms = keep;
    }
    // (étape 489 : Kleomène — le BRASIER de la Déflagration : bâtiments et unités ennemis dedans ; l'Obscurité l'éteint)
    const inBlaze = new Set();
    if ((game.blazes ?? []).length) {
      const n0 = game.blazes.length;
      game.blazes = darkNow ? [] : game.blazes.filter((b) => now < b.until);
      if (game.blazes.length !== n0) changed = true;
      for (const b of game.blazes) {
        if (now < b.from) continue;
        const foe = (o) => o && !zones.allied(game, o, b.owner);
        const near = (x, z, r) => Math.hypot(x - b.x, z - b.z) <= b.r + r;
        for (const a of game.armies) {
          if (!foe(a.owner)) continue;
          const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
          if (!near(q.x, q.z, zones.armyBodyRadius(a) * 0.5)) continue;
          hit({ kind: 'army', id: a.id }, b.dps * dt, b.owner);
          inBlaze.add(a.id);
          ignite(a, b.owner, b.burn); // (elle en sort : elle brûle encore)
        }
        for (const [id, c] of Object.entries(game.zones)) if (foe(id) && !game.eliminated.includes(id) && !game.fallen?.[id] && game.hp.centers[id] > 0 && near(c[0], c[1], zones.centerObstacle(this.#ccLevelOf(game, id)))) hit({ kind: 'center', id }, b.dps * dt, b.owner);
        for (const tw of game.towers ?? []) if (foe(tw.owner) && !tw.awaiting && near(tw.x, tw.z, this.#towerObstacle(game, tw))) hit({ kind: 'tower', id: tw.id }, b.dps * dt, b.owner);
        for (const [index, owner] of Object.entries(game.exploited)) {
          const r = game.resources[index];
          if (r && foe(owner) && game.hp.exploits?.[index] !== undefined && near(r[1], r[2], zones.solidRadius(zones.exploitSolid(r[0])))) hit({ kind: 'exploit', index: Number(index) }, b.dps * dt, b.owner);
        }
      }
    }
    // (étape 489 : la BRÛLURE — `burnDps` PV/s jusqu'à `burnUntil`, seulement pendant l'Abondance et le Crépuscule ; pas en plus du brasier)
    for (const a of game.armies) {
      if (!a.burnUntil) continue;
      if (now >= a.burnUntil) { delete a.burnUntil; delete a.burnBy; delete a.burnDps; changed = true; continue; }
      if (!darkNow && !inBlaze.has(a.id)) hit({ kind: 'army', id: a.id }, (a.burnDps ?? 1) * dt, a.burnBy);
    }
    // Étape 158 : un ennemi (pas un tireur) qui frappe les tireurs au corps à corps — ils ne tirent plus et se défendent au corps à corps
    const meleeFoe = (archer) => game.armies.find((o) => !zones.allied(game, o.owner, archer.owner) && !zones.isArcher(o) && zones.canAttack(o)
      && ((o.target?.kind === 'army' && o.target.id === archer.id) || (o.autoTarget?.kind === 'army' && o.autoTarget.id === archer.id))
      && zones.inRange(Math.hypot(pos.get(o.id).x - pos.get(archer.id).x, pos.get(o.id).z - pos.get(archer.id).z), game.radius)) ?? null;
    for (const a of game.armies) if (zones.isArcher(a)) a.reload = Math.min(zones.ARCHER_VOLLEY_S, (a.reload ?? zones.ARCHER_VOLLEY_S) + dt);
    // Tourelles mécaniques : un boulet toutes les 5 s, seulement à l'arrêt (le canon se recharge aussi en marche)
    for (const a of game.armies) if (zones.isTurret(a)) a.reload = Math.min(zones.TURRET_SHOT_S, (a.reload ?? zones.TURRET_SHOT_S) + dt);
    for (const a of game.armies) if (zones.isAncient(a)) a.reload = Math.min(zones.ANCIENT.shotS, (a.reload ?? zones.ANCIENT.shotS) + dt); // (étape 462)
    /** L'armée frappe sa cible pendant ce pas : en continu (infanterie) ou par salves (tireurs). Renvoie false si elle ne peut pas. */
    const attackers = new Map(); // armée touchée -> armée qui l'a frappée (pour la riposte)
    // Étape 154 : tirs en vol (tireurs, tourelle) — les dégâts arrivent à l'impact ; si la cible a disparu entre-temps (détruite
    // par une autre unité), le tir est perdu
    game.shots ??= [];
    const shoot = (army, t, dmg, at) => { game.shots.push({ by: army.id, owner: army.owner, t: { ...t }, dmg, at }); };
    if (game.shots.length) {
      const keep = [];
      for (const sh of game.shots) {
        if (sh.at > now) { keep.push(sh); continue; }
        if (sh.aoe) { // (étape 462 : la salve de la tourelle ancienne explose — la cible et toutes les armées ennemies autour)
          const info = this.#targetInfo(game, sh.t, now);
          if (info && !zones.allied(game, info.owner, sh.owner)) hit(sh.t, sh.dmg, sh.owner, sh.by);
          for (const a of game.armies) {
            if (zones.allied(game, a.owner, sh.owner) || (sh.t.kind === 'army' && sh.t.id === a.id)) continue;
            const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
            if (Math.hypot(q.x - sh.aoe.x, q.z - sh.aoe.z) <= sh.aoe.r + zones.armyBodyRadius(a)) hit({ kind: 'army', id: a.id }, sh.dmg, sh.owner, sh.by);
          }
          continue;
        }
        const info = this.#targetInfo(game, sh.t, now);
        if (!info || zones.allied(game, info.owner, sh.owner)) continue; // (cible disparue : tir perdu)
        hit(sh.t, sh.dmg, sh.owner, sh.by);
        if (sh.t.kind === 'army' && game.armies.some((q) => q.id === sh.by)) attackers.set(sh.t.id, sh.by);
      }
      game.shots = keep;
    }
    const strike = (army, t) => {
      if (t.kind === 'army') attackers.set(t.id, army.id);
      if (zones.isAncient(army)) { // (étape 462 : la tourelle ancienne — elle tire même en marche ; l'explosion touche tout autour)
        if (army.reload >= zones.ANCIENT.shotS - 1e-9) {
          army.reload -= zones.ANCIENT.shotS;
          const info = this.#targetInfo(game, t, now), ap = zones.armyPosAt(army, now);
          const fly = zones.ANCIENT.fly; void ap; // (étape 465 : les boulets touchent en 0,1 s — dégâts et dessin ensemble)
          game.shots.push({ by: army.id, owner: army.owner, t: { ...t }, dmg: zones.ANCIENT.damage * zones.armyDamageMult(army), at: now + fly * 1000, aoe: { x: info.x, z: info.z, r: zones.ANCIENT.radius } });
          army.volleyAt = now;
          army.volleyTo = [Math.round(info.x * 100) / 100, Math.round(info.z * 100) / 100];
          changed = true;
        }
        return true;
      }
      if (zones.isTurret(army)) {
        if (army.path && !zones.armyPosAt(army, now).arrived) return false; // en marche : elle ne tire pas
        if (army.reload >= zones.TURRET_SHOT_S - 1e-9) {
          army.reload -= zones.TURRET_SHOT_S;
          // (étape 627 : comme la tourelle ancienne — le tir touche aussitôt)
          const info = this.#targetInfo(game, t, now);
          shoot(army, t, zones.turretDamage(army.level ?? 1) * zones.armyDamageMult(army), now);
          army.volleyAt = now; // les navigateurs dessinent le boulet
          army.volleyTo = [Math.round(info.x * 100) / 100, Math.round(info.z * 100) / 100]; // (là où il vise : dessiné même si la cible disparaît)
          changed = true;
        }
        return true;
      }
      if (!zones.isArcher(army)) { hit(t, army.men * zones.meleeDps(army.kind) * zones.armyDamageMult(army) * dt, army.owner, army.id); return true; } // infanterie : 5 dégâts / 2 s par soldat
      const foe = meleeFoe(army);
      if (foe) { // (étape 158 : au corps à corps, ils ne tirent plus mais frappent leur assaillant, comme l'infanterie)
        hit({ kind: 'army', id: foe.id }, army.men * zones.meleeDps('archer') * zones.armyDamageMult(army) * dt, army.owner, army.id); // (étape 489 : l'unité qui frappe — la brûlure de Kleomène)
        attackers.set(foe.id, army.id);
        return true;
      }
      if (army.reload >= zones.ARCHER_VOLLEY_S - 1e-9) {
        army.reload -= zones.ARCHER_VOLLEY_S;
        // (étape 154 : la salve part maintenant, ses dégâts arrivent à l'impact — chaque tireur : 5 dégâts)
        const info = this.#targetInfo(game, t, now);
        shoot(army, t, army.men * zones.ARMY_TYPES.archer.damage * zones.armyDamageMult(army), now + zones.ARCHER_FLIGHT_S * 1000);
        army.volleyAt = now; // les navigateurs dessinent la salve (boulets lancés en cloche)
        army.volleyTo = [Math.round(info.x * 100) / 100, Math.round(info.z * 100) / 100];
        changed = true;
      }
      return true;
    };

    // Étape 119 : brouillard de guerre (une armée poursuivie qui disparaît) et laisse (une cible prise toute seule)
    const fogOn = zones.FOG && !game.noFog && !game.over;
    const visionCache = new Map();
    const sees = (owner, x, z) => { if (!visionCache.has(owner)) visionCache.set(owner, zones.visionCircles(game, owner, now)); return zones.seenBy(visionCache.get(owner), x, z, 4); };
    const giveUp = (army) => { army.target = null; army.waitFor = null; army.paused = null; this.#chase.delete(army); this.#halt(army, now); changed = true; };
    for (const army of game.armies) {
      if (!army.target) continue;
      const info = this.#targetInfo(game, army.target, now);
      if (!info || (zones.allied(game, info.owner, army.owner) && !(army.mad && !army.mad.by))) { // cible détruite (ou devenue la sienne, ou alliée) : l'armée s'arrête (étape 279 : sauf une armée folle)
        // Étape 610 : un bâtiment ou un objet détruit sous le brouillard (son joueur ne le voit pas) : l'attaque devient un simple
        // déplacement — l'armée continue jusqu'à l'endroit où il était
        const seenAt = this.#chase.get(army)?.lastSeen;
        if (!info && fogOn && army.target.kind !== 'army' && army.path && seenAt && !sees(army.owner, seenAt[0], seenAt[1])) {
          army.target = null; army.waitFor = null; army.paused = null; delete army.pillage; this.#chase.delete(army); changed = true;
          continue;
        }
        giveUp(army);
        continue;
      }
      const p = zones.armyPosAt(army, now);
      const memo = this.#chase.get(army) ?? { auto: false, leash: null, lastSeen: [info.x, info.z] };
      this.#chase.set(army, memo);
      // Cible prise toute seule : elle ne la suit pas trop loin de là où elle était
      if (memo.auto && memo.leash && Math.hypot(p.x - memo.leash[0], p.z - memo.leash[1]) > zones.CHASE_LEASH) {
        giveUp(army); // trop loin : elle abandonne et retourne là d'où elle est partie (sans rien attaquer en route)
        const back = pathfind.findPath(army.x, army.z, memo.leash[0], memo.leash[1], this.#obstacles(game));
        if (back) { army.path = back; army.at = now; }
        continue;
      }
      // Une armée poursuivie dans le brouillard : on va là où on l'a vue pour la dernière fois ; toujours rien : on abandonne
      let dest = [info.x, info.z];
      if (army.target.kind === 'army' && fogOn) {
        if (sees(army.owner, info.x, info.z)) memo.lastSeen = [info.x, info.z];
        else {
          dest = memo.lastSeen ?? [p.x, p.z];
          if (Math.hypot(p.x - dest[0], p.z - dest[1]) < 4) { giveUp(army); continue; }
        }
      }
      const d = Math.max(0, Math.hypot(info.x - p.x, info.z - p.z) - (info.reach ?? 0)); // (étape 201 : un gros rocher se frappe depuis son bord)
      // Étape 161 : plus de place libre à portée de la cible (le groupe l'entoure déjà) : elle attend juste derrière, sans
      // monter sur les autres ; dès qu'une place se libère à portée, elle la prend
      if (army.waitFor && army.target.kind === 'army' && d > zones.armyRange(army, game.economy[army.owner]) + 12) army.waitFor = null; // (l'ennemi s'éloigne : on le poursuit)
      if (army.waitFor && !this.#reaches(game, army, info, p.x, p.z)) {
        if (now - (army.waitCheck ?? 0) > 1000 && (!army.path || zones.armyPosAt(army, now).arrived)) {
          army.waitCheck = now;
          const spot = this.#rangeSpot(game, army, info, now);
          if (spot) {
            const path = pathfind.findPath(army.x, army.z, spot[0], spot[1], this.#obstacles(game));
            if (path) { this.#halt(army, now); army.path = path; army.at = now; army.settledAt = null; army.repos = true; army.waitFor = null; changed = true; }
          }
        }
        continue;
      }
      if (this.#reaches(game, army, info, p.x, p.z)) {
        army.waitFor = null;
        if (army.path && !army.repos) { this.#halt(army, now); changed = true; } // (étape 161 : sauf pendant un décalage, à portée)
        if (army.pillage && army.target.kind === 'exploit') { // (étape 288 : les pilleurs pillent au lieu de frapper ; étape 320 : une exploitation)
          this.#engage(game, army.owner, info.owner, now);
          army.pillage.at = now; // (#pillageStep détourne sa production)
          continue;
        }
        if (strike(army, army.target)) engagedNow.set(army.id, RoomManager.#key(army.target));
        continue;
      }
      if (army.paused) continue; // (étape 164 : elle attend qu'une armée alliée lui laisse le passage)
      // Hors de portée : marcher vers la cible (ou là où on l'a vue), et recalculer l'itinéraire si elle a bougé (au plus 1 fois / s)
      const end = army.path?.[army.path.length - 1];
      const stale = !army.path || zones.armyPosAt(army, now).arrived
        || (army.target.kind === 'army' && end && Math.hypot(end[0] - dest[0], end[1] - dest[1]) > 3 && now - (army.repathAt ?? 0) > 1000);
      if (stale) {
        this.#halt(army, now);
        const path = pathfind.findPath(army.x, army.z, dest[0], dest[1], this.#obstacles(game));
        if (path) { army.path = path; army.repathAt = now; } else { army.target = null; this.#chase.delete(army); }
        changed = true;
      }
    }
    // Attaque automatique d'une armée sans ordre (ni cible, ni marche) — elle ne se déplace jamais toute seule : elle frappe
    // l'armée adverse la plus proche qui est dans sa zone d'influence (infanterie : au corps à corps ; tireurs : à distance,
    // et pas quand ils sont eux-mêmes attaqués au corps à corps).
    // Sans armée ennemie à portée, elle attaque le bâtiment ennemi le plus proche dans sa zone (centre, tour, exploitation).
    const buildings = []; // [{ t, x, z, owner, r }] (r : rayon de son emprise au sol)
    for (const [id, c] of Object.entries(game.zones)) if (!game.eliminated.includes(id) && game.hp.centers[id] > 0) buildings.push({ t: { kind: 'center', id }, x: c[0], z: c[1], owner: id, r: zones.centerObstacle(this.#ccLevelOf(game, id)) });
    for (const tw of game.towers ?? []) if (!tw.awaiting) buildings.push({ t: { kind: 'tower', id: tw.id }, x: tw.x, z: tw.z, owner: tw.owner, r: this.#towerObstacle(game, tw) }); // (pas une tour dont les ouvriers sont en route ; casernes comprises)
    // (une ressource seulement réservée — ouvriers en route, pas encore de PV — n'est pas un bâtiment)
    for (const [index, owner] of Object.entries(game.exploited)) { const r = game.resources[index]; if (r && game.hp.exploits?.[index] !== undefined) buildings.push({ t: { kind: 'exploit', index: Number(index) }, x: r[1], z: r[2], owner, r: zones.solidRadius(zones.exploitSolid(r[0])) }); }
    for (const army of game.armies) {
      if (!zones.canAttack(army)) continue; // le géant irradié n'attaque pas
      if (army.target || (army.path && !zones.armyPosAt(army, now).arrived && !zones.isAncient(army))) continue; // (étape 462 : la tourelle ancienne vise et tire en marchant)
      const p = zones.armyPosAt(army, now);
      const R = zones.armyRange(army, game.economy[army.owner]);
      // Étape 119 : détection = un ennemi qui touche sa zone d'influence. À portée : elle frappe ; sinon elle s'en approche
      // (cible prise toute seule, en laisse) — sauf la tourelle mécanique, qui ne tire qu'à l'arrêt : elle attend à sa place
      const touches = (d, r) => d < R + r;
      let best = null, bestD = Infinity, bestR = game.radius;
      for (const other of game.armies) {
        if (zones.allied(game, other.owner, army.owner) || zones.isMessenger(other)) continue;
        if (zones.hiddenFrom(game, other, army.owner, now)) continue; // (étape 480 : invisible — Akhenor —, sauf détectée) // (étape 285 : on ne s'en prend à un messager que sur ordre)
        const q = zones.armyPosAt(other, now);
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (touches(d, game.radius) && d < bestD) { bestD = d; best = { kind: 'army', id: other.id }; }
      }
      if (!best) { // une mine ennemie détectée (avant les bâtiments : elle est dangereuse)
        for (const m of zones.detectedMines(game, army.owner, game.mines ?? [], now)) {
          const d = Math.hypot(m.x - p.x, m.z - p.z);
          if (touches(d, zones.MINE_RADIUS) && d < bestD) { bestD = d; best = { kind: 'mine', id: m.id }; bestR = zones.MINE_RADIUS; }
        }
      }
      if (!best) {
        for (const b of buildings) {
          if (zones.allied(game, b.owner, army.owner)) continue;
          const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (touches(d, game.radius) && d < bestD) { bestD = d; best = b.t; }
        }
      }
      // Une seule cible à la fois (étape 104) : l'armée garde celle qu'elle frappe tant qu'elle existe et reste à portée
      // (sauf pour passer d'un bâtiment à une armée ennemie qui arrive) ; sinon, la plus proche.
      const lock = army.autoTarget;
      let locked = false;
      if (lock && !(best?.kind === 'army' && lock.kind !== 'army')) {
        const info = this.#targetInfo(game, lock, now);
        const detected = lock.kind !== 'mine' || zones.detectedMines(game, army.owner, game.mines ?? [], now).some((m) => m.id === lock.id);
        const r = lock.kind === 'mine' ? zones.MINE_RADIUS : game.radius;
        if (info && !zones.allied(game, info.owner, army.owner) && detected && zones.inRangeOf(Math.hypot(info.x - p.x, info.z - p.z), R, r)) { best = lock; locked = true; }
      }
      if (best && !locked && !zones.inRangeOf(bestD, R, bestR)) {
        if (!zones.isGun(army)) { // hors de portée : elle y va (et laisse tomber si la cible l'entraîne trop loin)
          const info = this.#targetInfo(game, best, now);
          army.target = best;
          army.autoTarget = null;
          army.repathAt = 0;
          this.#chase.set(army, { auto: true, leash: [p.x, p.z], lastSeen: info ? [info.x, info.z] : null });
          changed = true;
          continue;
        }
        best = null; // (la tourelle attend qu'elle soit à portée)
      }
      army.autoTarget = best;
      if (best && strike(army, best)) engagedNow.set(army.id, RoomManager.#key(best));
    }
    // Riposte (étape 119) : une armée touchée qui n'a pas d'ordre du joueur se retourne contre celle qui l'a frappée (même à
    // distance : elle va la chercher). Un ordre du joueur (marche ou attaque) passe toujours avant.
    for (const [victimId, attackerId] of attackers) {
      const victim = game.armies.find((q) => q.id === victimId);
      const foe = game.armies.find((q) => q.id === attackerId);
      if (!victim || !foe || !zones.canAttack(victim) || zones.allied(game, foe.owner, victim.owner)) continue;
      if (zones.hiddenFrom(game, foe, victim.owner, now)) continue; // (étape 486 : on ne riposte pas contre une unité invisible)
      const memo = this.#chase.get(victim);
      if (victim.target && !memo?.auto) continue; // attaque ordonnée par le joueur
      if (!victim.target && victim.path && !zones.armyPosAt(victim, now).arrived) continue; // en marche sur ordre du joueur
      if (victim.target?.kind === 'army') continue; // déjà sur une armée
      if (victim.autoTarget?.kind === 'army') continue; // elle frappe déjà une armée à portée
      const vp = zones.armyPosAt(victim, now), fp = zones.armyPosAt(foe, now);
      if (zones.isGun(victim)) { // la tourelle riposte si l'attaquant est à sa portée, sans bouger
        if (zones.inRangeOf(Math.hypot(fp.x - vp.x, fp.z - vp.z), zones.armyRange(victim, game.economy[victim.owner]), game.radius)) victim.autoTarget = { kind: 'army', id: foe.id };
        continue;
      }
      this.#halt(victim, now);
      victim.target = { kind: 'army', id: foe.id };
      victim.autoTarget = null;
      victim.repathAt = 0;
      this.#chase.set(victim, { auto: true, leash: memo?.leash ?? [vp.x, vp.z], lastSeen: [fp.x, fp.z] });
      changed = true;
    }
    if (this.#avoidCollisions(game, now)) changed = true; // (étape 164 : pas de chevauchement en marche non plus)
    if (this.#unstack(game, now, engagedNow)) changed = true; // pas d'armées les unes sur les autres
    // Géant irradié : ses radiations font perdre 10 PV / s à toutes les armées ennemies dans sa zone (35 m), même en marche
    const irradiated = new Set();
    for (const troll of game.armies) {
      const type = zones.ARMY_TYPES[troll.kind];
      if (!type?.aura) continue;
      const p = pos.get(troll.id) ?? zones.armyPosAt(troll, now);
      for (const a of game.armies) { // (ses radiations ne touchent que les armées)
        if (zones.allied(game, a.owner, troll.owner)) continue;
        if (zones.radiationProof(a)) continue; // (étape 226 : ni les géants irradiés, ni les tourelles mécaniques)
        const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
        if (zones.inZone(Math.hypot(q.x - p.x, q.z - p.z), type.range, game.radius)) { hit({ kind: 'army', id: a.id }, type.aura * zones.armyDamageMult(troll) * dt, troll.owner); irradiated.add(a.id); }
      }
      // Séisme : 50 dégâts / s pendant 10 s à tous les bâtiments dans sa zone (et seulement aux bâtiments). Étape 445 : à TOUS —
      // ennemis, alliés et les siens ; toucher un allié par alliance est une trahison (l'alliance est rompue)
      if (troll.quakeUntil && now - dt * 1000 < troll.quakeUntil - 1) { // (le pas qui couvre la fin compte encore)
        const qd = zones.QUAKE_DPS * zones.armyDamageMult(troll) * dt;
        const touch = (victim) => { // (une alliance touchée : trahison)
          if (victim !== troll.owner && game.alliances?.[zones.pairKey(victim, troll.owner)]) this.#endAlliance(room, victim, troll.owner, 'betrayal', now, troll.owner);
        };
        for (const b of buildings) {
          // (étape 154 : tout bâtiment que sa zone TOUCHE — centre, tour, caserne, exploitation —, pas seulement ceux qui y sont à moitié)
          if (Math.hypot(b.x - p.x, b.z - p.z) >= type.range + b.r) continue;
          touch(b.owner);
          hit(b.t, qd, b.owner === troll.owner ? null : troll.owner); // (les siens : pas de butin pour lui)
        }
        for (const a of game.armies) { // (étape 226 : les tourelles mécaniques aussi — étape 445 : alliées comprises, pas les siennes)
          if (!zones.isGun(a) || a.owner === troll.owner) continue; // (étape 462 : la tourelle ancienne aussi)
          const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
          if (!zones.inZone(Math.hypot(q.x - p.x, q.z - p.z), type.range, game.radius)) continue;
          touch(a.owner);
          hit({ kind: 'army', id: a.id }, qd, troll.owner);
        }
      }
    }
    const irr = [...irradiated].sort((x, y) => x - y);
    if (JSON.stringify(irr) !== JSON.stringify(game.irradiated ?? [])) { game.irradiated = irr; changed = true; } // pour l'animation
    // Étape 221 : foudres radioactives — pendant 10 s, NUKE_DAMAGE en tout (réparti) à toutes les armées et à tous les
    // bâtiments ennemis dans un rayon de NUKE_RADIUS m
    for (const bolt of [...(game.nukes ?? [])]) {
      if (now < bolt.at) continue;
      const until = bolt.until ?? bolt.at + zones.BOLT_MS;
      const span = Math.max(0, Math.min(now, until) - Math.max(bolt.at, bolt.last ?? bolt.at)) / 1000; // (le temps de ce pas, dans la foudre)
      bolt.last = now;
      const dmg = (zones.NUKE_DAMAGE * span * 1000) / zones.BOLT_MS;
      if (dmg > 0) {
        for (const a of game.armies) {
          if (zones.allied(game, a.owner, bolt.owner)) continue; // (étape 227 : la foudre touche tout — géants et tourelles compris)
          const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
          if (zones.inZone(Math.hypot(q.x - bolt.x, q.z - bolt.z), zones.NUKE_RADIUS, game.radius)) hit({ kind: 'army', id: a.id }, dmg, bolt.owner);
        }
        for (const b of buildings) {
          if (zones.allied(game, b.owner, bolt.owner)) continue;
          const r = b.t.kind === 'tower' ? this.#towerR(game, (game.towers ?? []).find((q) => q.id === b.t.id) ?? {}) : b.t.kind === 'center' ? this.#centerR(game, b.t.id) : game.radius; // (étape 212)
          if (zones.inZone(Math.hypot(b.x - bolt.x, b.z - bolt.z), zones.NUKE_RADIUS, r)) hit(b.t, dmg, bolt.owner);
        }
        // (étape 471 : les mines enterrées sont à l'abri de la foudre radioactive)
      }
      if (now >= until) { game.nukes = game.nukes.filter((q) => q !== bolt); changed = true; }
    }
    // Étape 262 : météorites et tonnerre du chaos qui touchent le sol — leurs dégâts à tout ce qui est dans leur rayon (personne
    // ne les lance : ni butin, ni alliés épargnés) ; les météorites frappent aussi les bâtiments
    if ((game.impacts ?? []).length) {
      const keep = [];
      for (const imp of game.impacts) {
        if (imp.at > now) { keep.push(imp); continue; }
        for (const a of game.armies) {
          if (a.dark) continue; // (étape 272 : les armées obscures n'en souffrent pas)
          if (zones.heroPerk(game, a.owner, 'darkImmune')) continue; // (étape 480 : Akhenor — insensible aux dégâts de l'Obscurité)
          const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
          if (Math.hypot(q.x - imp.x, q.z - imp.z) > imp.r + zones.armyBodyRadius(a) * 0.5) continue;
          const heal = zones.heroPerk(game, a.owner, 'skyHeal') ?? (imp.kind === 'thunder' ? zones.heroPerk(game, a.owner, 'stormHeal') : null); // (étape 279 : Akhenor — ses armées soignées de la moitié des dégâts ; étape 474 : Childéric — le tonnerre les soigne entièrement)
          if (heal) {
            a.hp = Math.min(a.maxHp ?? a.hp, a.hp + imp.dmg * heal);
            if (!zones.ARMY_TYPES[a.kind]?.hp && !zones.isConvoy(a)) a.men = Math.min(zones.ARMY_MAX_MEN, Math.ceil(a.hp / zones.armyUnitHp(a)));
            continue;
          }
          hit({ kind: 'army', id: a.id }, imp.dmg, null);
        }
        if (zones.DARK_EVENTS[imp.kind]?.buildings) {
          for (const bd of buildings) {
            const r = bd.t.kind === 'tower' ? this.#towerR(game, (game.towers ?? []).find((q) => q.id === bd.t.id) ?? {}) : bd.t.kind === 'center' ? this.#centerR(game, bd.t.id) : game.radius;
            if (zones.heroPerk(game, bd.owner, 'skyHeal') || zones.heroPerk(game, bd.owner, 'darkImmune')) continue; // (étape 279 ; étape 480 : les bâtiments d'Akhenor épargnés)
            if (Math.hypot(bd.x - imp.x, bd.z - imp.z) <= imp.r + r * 0.6) hit(bd.t, imp.dmg, null);
          }
          // (étape 471 : les mines enterrées sont à l'abri des météorites et du tonnerre)
        }
        changed = true;
      }
      game.impacts = keep;
    }
    // Étape 236 : mines d'exploration qui ont fini de s'enterrer
    for (const a of [...game.armies]) if (a.kind === 'mine' && a.buryUntil && now >= a.buryUntil) { this.#finishBury(game, a, now); changed = true; }
    // Mines : une armée ennemie dans la zone d'une mine la fait exploser ; chaque armée ennemie dans la zone prend sa charge
    const blasts = [];
    for (const mine of game.mines ?? []) {
      if ((game.builds ?? []).some((b) => b.kind === 'mine' && b.ref === mine.id) || (mine.armAt && now < mine.armAt)) continue; // pas encore armée (étape 234 : ou tout juste enterrée)
      const inside = game.armies.filter((a) => {
        if (zones.allied(game, a.owner, mine.owner)) return false; // ne se déclenche pas pour son propriétaire (ni ses alliés)
        const q = pos.get(a.id) ?? zones.armyPosAt(a, now);
        return zones.inZone(Math.hypot(q.x - mine.x, q.z - mine.z), zones.MINE_RANGE, game.radius);
      });
      if (!inside.length) continue;
      for (const a of inside) hit({ kind: 'army', id: a.id }, zones.MINE_DAMAGE, mine.owner); // 500 dégâts à chacune
      blasts.push(mine);
    }
    if (blasts.length) {
      game.mines = game.mines.filter((m) => !blasts.includes(m));
      if (game.builds) game.builds = game.builds.filter((b) => !(b.kind === 'mine' && blasts.some((m) => m.id === b.ref)));
      for (const m of blasts) delete game.hp.mines?.[m.id];
      mineEvents.push(...blasts.map((m) => ({ kind: 'mine', x: m.x, z: m.z, owner: m.owner, charge: m.charge })));
      changed = true;
    }
    for (const army of game.armies) {
      const e = engagedNow.get(army.id) ?? null;
      if ((army.engaged ?? null) !== e) { army.engaged = e; changed = true; }
    }

    // Dégâts : appliqués par points entiers (le reste est gardé pour le pas suivant)
    const events = [...mineEvents];
    for (const [key, dmg] of damage) {
      const total = (game.acc[key] ?? 0) + dmg;
      const whole = Math.floor(total);
      game.acc[key] = total - whole;
      if (whole <= 0) continue;
      changed = true;
      const [kind, ref] = key.split(':');
      if (kind === 'army') {
        const a = game.armies.find((q) => q.id === Number(ref));
        if (!a) continue;
        a.hp = Math.max(0, a.hp - whole); // les soldats tombent un par un : 50 PV chacun (saboteurs : 10)
        if (!zones.ARMY_TYPES[a.kind]?.hp && !zones.isConvoy(a)) { // (étape 146 : un convoi d'ouvriers est une seule masse)
          a.men = Math.ceil(a.hp / zones.armyUnitHp(a));
          a.maxHp = Math.min(a.maxHp ?? Infinity, a.men * zones.armyUnitHp(a)); // (étape 145 : les PV max suivent le nombre de soldats restants)
        }
        if (a.hp === 0) {
          const p = zones.armyPosAt(a, now);
          game.armies = game.armies.filter((q) => q !== a); // l'emplacement se libère
          events.push({ kind: 'army', x: p.x, z: p.z, owner: a.owner, armyKind: a.kind ?? 'infantry', ...(a.dark && { dark: true }) }); // (étape 237 : sa sorte, pour le son ; étape 278 : obscure)
        }
      } else if (kind === 'exploit') {
        const index = Number(ref);
        if (game.hp.exploits[index] === undefined) continue;
        game.hp.exploits[index] = Math.max(0, game.hp.exploits[index] - whole);
        if (game.hp.exploits[index] === 0) {
          const type = game.resources[index]?.[0], o = game.exploited[index];
          const ev = this.#destroyExploit(game, index, now);
          if (darkNow) this.#pillage(game, by.get(key), zones.exploitHp(type) * (game.economy[o]?.hpMult ?? 1), ev, now); // (étape 279 : Thibalde)
          events.push(ev);
        }
      } else if (kind === 'relic') { // (étape 279 : un objet de la nuit brisé)
        const id = Number(ref), r = (game.relics ?? []).find((q) => q.id === id);
        if (!r) continue;
        r.hp = Math.max(0, r.hp - whole);
        if (r.hp === 0) {
          game.relics = game.relics.filter((q) => q !== r);
          delete game.acc[key];
          // (étape 282 : le coup fatal — la dernière unité qui l'a frappé, même de loin : c'est elle qui subit le sort, son joueur qui prend le butin)
          const last = lastBy.get(key) ?? null;
          const who = last?.owner ?? Object.entries(by.get(key) ?? {}).filter(([o]) => o && o !== 'null').sort((u, v) => v[1] - u[1])[0]?.[0] ?? null;
          for (const a of game.armies) if ((a.target?.kind === 'relic' && a.target.id === id) || (a.autoTarget?.kind === 'relic' && a.autoTarget.id === id)) { a.target = null; a.autoTarget = null; }
          const army = game.armies.find((a) => a.id === last?.army && a.owner === who) ?? null;
          events.push(this.#breakRelic(game, r, who, army, now));
        }
      } else if (kind === 'rock') { // (étape 201 : rocher du décor détruit : le passage se libère)
        const index = Number(ref);
        if (!(game.rocks?.[index] > 0)) continue;
        game.rocks[index] = Math.max(0, game.rocks[index] - whole);
        if (game.rocks[index] === 0) {
          delete game.rocks[index];
          delete game.acc[key];
          for (const a of game.armies) if (a.target?.kind === 'rock' && a.target.index === index) a.target = null;
          const k = ROCKS[index];
          // (étape 321 : il rapporte de l'or — étape 500 : du bois — au dernier qui l'a frappé, sinon à celui qui lui a fait le plus de dégâts)
          const to = lastBy.get(key)?.owner ?? Object.entries(by.get(key) ?? {}).filter(([o]) => o && o !== 'null').sort((u, v) => v[1] - u[1])[0]?.[0] ?? null;
          const eco = to && !game.eliminated.includes(to) ? game.economy[to] : null;
          let gift = null;
          if (eco) { const wood = zones.rockWood(); /* (étape 340 : 20 à 250, souvent peu) */ this.#settle(eco, now); eco.stock.wood = Math.round(((eco.stock.wood ?? 0) + wood) * 1000) / 1000; gift = { wood }; }
          if (k) events.push({ kind: 'rock', index, x: k.x, z: k.z, ...(gift && { to, gift }) });
        }
      } else if (kind === 'decor') { // (étape 281 : la statue ou des ruines brisées : des ressources, le passage se libère)
        const index = Number(ref);
        if (!(game.decor?.[index] > 0)) continue;
        game.decor[index] = Math.max(0, game.decor[index] - whole);
        if (game.decor[index] === 0) {
          delete game.decor[index];
          delete game.acc[key];
          for (const a of game.armies) if (a.target?.kind === 'decor' && a.target.index === index) a.target = null;
          const k = DECOR[index];
          if (k) events.push({ kind: 'decor', index, type: k.kind, x: k.x, z: k.z, ...this.#decorLoot(game, by.get(key), zones.NIGHT_DECOR[k.kind].crystal, now, lastBy.get(key)?.owner) }); // (étape 307 : des cristaux)
        }
      } else if (kind === 'boulder') { // (étape 196 : rocher détruit : la ressource se libère, exploitable)
        const index = Number(ref);
        if (!(game.boulders?.[index] > 0)) continue;
        game.boulders[index] = Math.max(0, game.boulders[index] - whole);
        if (game.boulders[index] === 0) {
          delete game.boulders[index];
          delete game.acc[key];
          const r = game.resources[index];
          for (const a of game.armies) if (a.target?.kind === 'boulder' && a.target.index === index) a.target = null;
          if (r) events.push({ kind: 'boulder', index, type: r[0], x: r[1], z: r[2] });
        }
      } else if (kind === 'mine') { // mine détruite : elle disparaît sans exploser
        const id = Number(ref);
        if (!(game.hp.mines?.[id] > 0)) continue;
        game.hp.mines[id] = Math.max(0, game.hp.mines[id] - whole);
        if (game.hp.mines[id] === 0) {
          const m = game.mines.find((q) => q.id === id);
          game.mines = game.mines.filter((q) => q.id !== id);
          delete game.hp.mines[id];
          for (const a of game.armies) if (a.target?.kind === 'mine' && a.target.id === id) a.target = null;
          if (m) events.push({ kind: 'mine_destroyed', x: m.x, z: m.z, owner: m.owner, ...(m.dark && { dark: true }) }); // (étape 641 : obscure — ses éclats violets)
        }
      } else if (kind === 'tower') {
        const id = Number(ref);
        if (!(game.hp.towers?.[id] > 0)) continue;
        game.hp.towers[id] = Math.max(0, game.hp.towers[id] - whole);
        if (game.hp.towers[id] === 0) {
          const tw = (game.towers ?? []).find((q) => q.id === id), oe = game.economy[tw?.owner];
          const max = tw ? (zones.isBarracks(tw) ? zones.barracksMaxHp(oe) : zones.towerMaxHp(oe)) : 0;
          const ev = this.#destroyTower(game, id);
          if (darkNow && max) this.#pillage(game, by.get(key), max, ev, now); // (étape 279 : Thibalde)
          events.push(ev);
        }
      } else if (kind === 'center') {
        if (!(game.hp.centers[ref] > 0)) continue;
        game.hp.centers[ref] = Math.max(0, game.hp.centers[ref] - whole);
        // Le centre enregistre les dégâts infligés par chaque joueur, pendant toute la partie (pour partager le butin)
        const log = (game.damageLog[ref] ??= {});
        const step = by.get(key) ?? {};
        const sum = Object.values(step).reduce((a, b) => a + b, 0) || 1;
        for (const [owner, d] of Object.entries(step)) log[owner] = (log[owner] ?? 0) + (whole * d) / sum;
        if (game.hp.centers[ref] === 0) events.push(...this.#centerFalls(game, ref, now)); // (étape 383 : éliminé seulement sans aucun bâtiment)
      }
    }
    events.push(...this.#fallenStep(game, now)); // (étape 383 : un joueur sans centre a perdu son dernier bâtiment : éliminé)

    if (events.length) this.#broadcastEvents(room, 'destroyed', events, now);
    if (changed || events.length) this.#announceEconomy(room, now);

    // Dernier survivant : victoire. La scène reste visible (plus aucune action) jusqu'à ce qu'un joueur clique « Terminer »,
    // ou au plus tard après closeDelayMs ; alors tout le monde revient au salon.
    if (events.some((e) => e.kind === 'center' || e.kind === 'eliminated')) this.#checkVictory(room, now);
  }

  /** Étape 205 : reste-t-il une seule équipe ? Alors elle gagne (après un centre détruit, ou un joueur parti). */
  #checkVictory(room, now) {
    const game = room.game;
    if (!game || game.over) return;

    const alive = Object.keys(game.zones).filter((id) => !game.eliminated.includes(id) && room.players.has(id));
    // Étape 180 : la dernière ÉQUIPE debout gagne (une équipe tombe quand tous ses joueurs sont éliminés)
    const teamOf = (id) => id; // (étape 454 : chacun pour soi — le même Dieu-roi ne fait pas une équipe)
    if (new Set(alive.map(teamOf)).size <= 1) {
      const winner = alive.length ? room.players.get(alive[0]) : null;
      const team = winner ? teamOf(winner.id) : null;
      const mates = winner ? Object.keys(game.zones).filter((id) => teamOf(id) === team && room.players.has(id)) : [];
      game.over = { winnerId: winner?.id ?? null, winnerName: mates.map((id) => room.players.get(id).name).join(' et ') || null,
        winnerIds: mates, winnerTeam: zones.TEAMS.includes(team) && mates.length > 1 ? team : null, /* (étape 285 : chacun pour soi — plus de victoire d'équipe) */ durationMs: Math.max(0, now - game.startAt), closeAt: now + this.closeDelayMs };
      for (const a of game.armies) { this.#halt(a, now); a.target = null; a.engaged = null; }
      room.broadcast({ type: 'game_over', ...game.over, serverTime: now });
      this.#announceEconomy(room, now);
      clearTimeout(room.winnerTimer);
      room.winnerTimer = setTimeout(() => { room.winnerTimer = null; if (room.game === game) this.closeGame(room, null); }, this.closeDelayMs);
      this.log('partie gagnée', room.code, game.over.winnerName);
    }
  }

  /** Fin de partie affichée : un joueur clique « Terminer » (ou le délai est écoulé) → tout le monde revient au salon. */
  closeGame(room, player) {
    const game = room.game;
    if (room.phase !== 'playing' || !game?.over) return fail('bad_phase');
    if (game.pillage) { this.#finish(room, { reason: 'defeat' }); return { ok: true }; } // (étape 660 : Le Grand Pillage — « Quitter la partie »)
    const winner = game.over.winnerId ? room.players.get(game.over.winnerId) : null;
    const info = winner ? { reason: 'victory', winner, now: game.startAt + game.over.durationMs } : { reason: 'host' };
    this.#finish(room, info);
    return { ok: true };
  }

  /** Exploitation détruite : la ressource redevient neutre et son propriétaire PERD les ouvriers qui y travaillaient. */
  #destroyExploit(game, index, now) {
    this.#unpillage(game, index, now); // (étape 320 : la production détournée revient d'abord à son propriétaire)
    const owner = game.exploited[index];
    const r = game.resources[index];
    const rule = zones.EXPLOIT[r[0]];
    const eco = game.economy[owner];
    const building = game.builds?.some((b) => b.kind === 'exploit' && b.ref === Number(index));
    if (building) game.builds = game.builds.filter((b) => !(b.kind === 'exploit' && b.ref === Number(index))); // chantier détruit : pas de production à retirer
    else if (eco && rule && !game.exhausted?.[index]) { // (étape 319 : épuisée, sa production était déjà retirée)
      this.#settle(eco, now);
      if (game.sabotaged?.[index]) delete game.sabotaged[index]; // (bloquée : sa production était déjà retirée)
      else eco.rates[rule.produces] = Math.max(0, eco.rates[rule.produces] - rule.rate);
    }
    delete game.exploited[index];
    delete game.hp.exploits[index];
    if (game.exhausted?.[index]) { // (étape 319 : une exploitation épuisée détruite — ses ouvriers étaient déjà partis ; la node vide disparaît)
      delete game.exhausted[index];
      game.resources[index] = null;
      if (game.reserves) game.reserves[index] = null;
      (game.depleted ??= []).push(index);
      return { kind: 'exploit', x: r[1], z: r[2], owner, lost: null };
    }
    return { kind: 'exploit', x: r[1], z: r[2], owner, lost: rule ? { workers: rule.workers } : null }; // ouvriers perdus
  }

  /**
   * Étape 279 : Thibalde, « le butin de la nuit » — le joueur qui a porté le plus de coups à un bâtiment détruit pendant
   * l'Obscurité, s'il a ce pouvoir, gagne NIGHT_PILLAGE de ses PV max en bois (ev.pillage ; étape 500 : avant, en or).
   */
  #pillage(game, step, max, ev, now) {
    const who = Object.entries(step ?? {}).filter(([o]) => o && o !== 'null').sort((u, v) => v[1] - u[1])[0]?.[0];
    if (!who || !zones.heroPerk(game, who, 'nightLoot') || !game.economy[who] || game.eliminated.includes(who)) return;
    const wood = Math.round(max * zones.NIGHT_PILLAGE);
    const w = game.economy[who];
    this.#settle(w, now);
    w.stock.wood = Math.round(((w.stock.wood ?? 0) + wood) * 1000) / 1000;
    ev.pillage = { to: who, wood };
  }

  /** Centre de commandement détruit : le joueur est éliminé, ses exploitations et ses armées disparaissent. */
  #eliminate(game, id, now) {
    const events = [];
    const z = game.zones[id];
    const fallen = !!game.fallen?.[id]; // (étape 383 : son centre était déjà tombé — ni explosion du centre, ni butin)
    events.push(fallen ? { kind: 'eliminated', x: z[0], z: z[1], owner: id } : { kind: 'center', x: z[0], z: z[1], owner: id });
    game.eliminated.push(id);
    for (const key of Object.keys(game.alliances ?? {})) if (key.split('|').includes(id)) delete game.alliances[key]; // (étape 285 : ses alliances tombent)
    if (game.allyRequests) game.allyRequests = game.allyRequests.filter((r) => r.from !== id && r.to !== id);
    for (const index of Object.keys(game.exploited).map(Number)) if (game.exploited[index] === id) events.push(this.#destroyExploit(game, index, now));
    for (const a of game.armies.filter((q) => q.owner === id)) {
      const p = zones.armyPosAt(a, now);
      events.push({ kind: 'army', x: p.x, z: p.z, owner: id, armyKind: a.kind ?? 'infantry' });
    }
    game.armies = game.armies.filter((q) => q.owner !== id);
    for (const t of (game.towers ?? []).filter((q) => q.owner === id)) events.push(this.#destroyTower(game, t.id)); // ses tours tombent aussi
    for (const e of events.slice(1)) e.cascade = true; // (étape 154 : tombés avec le centre — les navigateurs n'affichent les pertes que sur le centre)
    if (game.antinukes) delete game.antinukes[`center:${id}`];
    game.mines = (game.mines ?? []).filter((m) => m.owner !== id); // ses mines disparaissent
    const eco = game.economy[id];
    if (eco) { this.#settle(eco, now); for (const k of Object.keys(eco.rates)) eco.rates[k] = 0; }
    // Butin : les stocks du perdant (étape 500 : plus d'or) sont partagés entre ses attaquants, au prorata des dégâts infligés à son centre
    const log = Object.entries(game.damageLog[id] ?? {}).filter(([who, d]) => who !== id && d > 0 && game.economy[who] && !game.eliminated.includes(who));
    const total = log.reduce((a, [, d]) => a + d, 0);
    if (eco && total > 0 && !fallen) {
      log.sort((p, q) => q[1] - p[1]);
      events[0].loot = log.map(([who, d]) => {
        const share = d / total;
        const w = game.economy[who];
        this.#settle(w, now);
        // Étape 279 : Thibalde, « le butin de la nuit » — pendant l'Obscurité, sa part est multipliée (× 2)
        const mult = RoomManager.#isDark(game, now) ? zones.heroPerk(game, who, 'nightLoot', 1) : 1;
        const stock = {};
        for (const k of zones.STOCKS) {
          stock[k] = Math.round(eco.stock[k] * share * mult * 1000) / 1000;
          w.stock[k] = Math.round((w.stock[k] + stock[k]) * 1000) / 1000;
        }
        return { to: who, share: Math.round(share * 1000) / 10, stock, ...(mult > 1 && { night: mult }) };
      });
      events[0].lost = { stock: { ...eco.stock } }; // ce que le perdant avait accumulé (étape 500 : plus d'or)
      for (const k of zones.STOCKS) eco.stock[k] = 0;
    }
    this.log('joueur éliminé', id);
    return events;
  }

  /** Étape 383 : il reste au joueur au moins un bâtiment — une tour, une caserne (posées) ou une exploitation (bâtie ou en chantier) ? */
  static #hasBuildings(game, id) {
    return (game.towers ?? []).some((t) => t.owner === id && !t.awaiting)
      || (game.builds ?? []).some((b) => b.owner === id && b.kind === 'center') // (étape 448 : son centre en reconstruction)
      || Object.entries(game.exploited).some(([i, o]) => o === id && game.hp.exploits?.[i] !== undefined);
  }

  /**
   * Étape 383 : le centre de commandement de `id` est détruit. Il n'est éliminé que s'il ne lui reste aucun bâtiment ; sinon il
   * reste en jeu (game.fallen[id]) : plus de zone d'influence ni de vision du centre, plus d'amélioration ; ses attaquants
   * se partagent tout de même son or et ses stocks (le butin du centre). Il sera éliminé à la chute de son dernier bâtiment.
   */
  #centerFalls(game, id, now) {
    if (!RoomManager.#hasBuildings(game, id)) return this.#eliminate(game, id, now);
    const z = game.zones[id], eco = game.economy[id];
    const ev = { kind: 'center', x: z[0], z: z[1], owner: id, fallen: true };
    (game.fallen ??= {})[id] = true;
    if (eco) { // (étape 448 : le niveau du centre est remis à zéro — ses évolutions sont à racheter ; les autres améliorations restent)
      eco.ccLevel = 1;
      eco.upgrades = (eco.upgrades ?? []).filter((u) => !zones.CENTER_LEVEL_UP[u]);
    }
    if (game.antinukes) delete game.antinukes[`center:${id}`];
    if (game.repairs) delete game.repairs[`center:${id}`];
    game.builds = (game.builds ?? []).filter((b) => !(b.owner === id && b.kind === 'upgrade')); // (les améliorations en cours au centre : perdues)
    const log = Object.entries(game.damageLog[id] ?? {}).filter(([who, d]) => who !== id && d > 0 && game.economy[who] && !game.eliminated.includes(who));
    const total = log.reduce((a, [, d]) => a + d, 0);
    if (eco && total > 0) {
      this.#settle(eco, now);
      log.sort((p, q) => q[1] - p[1]);
      ev.loot = log.map(([who, d]) => {
        const share = d / total;
        const w = game.economy[who];
        this.#settle(w, now);
        const mult = RoomManager.#isDark(game, now) ? zones.heroPerk(game, who, 'nightLoot', 1) : 1;
        const stock = {};
        for (const k of zones.STOCKS) {
          stock[k] = Math.round(eco.stock[k] * share * mult * 1000) / 1000;
          w.stock[k] = Math.round((w.stock[k] + stock[k]) * 1000) / 1000;
        }
        return { to: who, share: Math.round(share * 1000) / 10, stock, ...(mult > 1 && { night: mult }) };
      });
      ev.lost = { stock: { ...eco.stock } };
      for (const k of zones.STOCKS) eco.stock[k] = 0;
    }
    this.log('centre détruit (le joueur reste en jeu)', id);
    return [ev];
  }

  /** Étape 383 : les joueurs sans centre qui n'ont plus aucun bâtiment sont éliminés (les événements de leur élimination). */
  #fallenStep(game, now) {
    const events = [];
    for (const id of Object.keys(game.fallen ?? {})) {
      if (game.eliminated.includes(id) || RoomManager.#hasBuildings(game, id)) continue;
      events.push(...this.#eliminate(game, id, now));
    }
    return events;
  }

  /** Achète une amélioration du centre de commandement (niveau 2, niveau 3, renforcer les exploitations…). */
  upgrade(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const id = msg.id;
    if (typeof id !== 'string' || !Object.hasOwn(zones.UPGRADES, id)) return fail('bad_message');
    if (!zones.upgradeOffered(eco, id)) return fail('not_available');
    if (game.fallen?.[player.id]) return fail('no_center'); // (étape 383 : le centre de commandement est détruit)
    if (zones.buildOf(game.builds, player.id, 'upgrade', id)) return fail('building'); // déjà en cours
    const u = zones.UPGRADES[id];
    this.#settle(eco, now);
    const { workers = 0, ...stock } = u.cost; // (étape 344 : des ouvriers aussi — consommés)
    if (eco.workers < workers) return fail('not_enough_workers');
    if (!RoomManager.#canPay(eco, stock)) return fail('not_enough_resources');
    eco.workers -= workers;
    RoomManager.#pay(eco, stock);
    const site = this.#startBuild(game, player.id, 'upgrade', id, `upgrade:${id}`, now); // payée tout de suite, appliquée à la fin
    void site; // (étape 525 : évolution — le centre gagne ses PV en plus d'UN COUP, à la fin : #applyUpgrade ; avant, au fil de l'évolution)
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    this.log('amélioration commencée', room.code, player.id, id);
    return { ok: true };
  }

  /** Fin d'une amélioration (temps de construction écoulé) : ses effets s'appliquent. */
  #applyUpgrade(room, player, id, now) {
    const game = room.game;
    const eco = game.economy[player.id];
    const u = zones.UPGRADES[id];
    if (!eco || !u) return;
    if (zones.CENTER_LEVEL_UP[id]) { // nouveau niveau : PV max du centre plus élevés (étape 525 : gagnés d'un coup, maintenant)
      const bBefore = zones.barracksMaxHp(eco), cBefore = zones.centerMaxHp(eco.ccLevel);
      eco.ccLevel = zones.CENTER_LEVEL_UP[id];
      // Étape 135 : ses casernes évoluent avec lui : elles gagnent la différence de PV max (les dégâts subis restent)
      const bGain = zones.barracksMaxHp(eco) - bBefore;
      for (const t of game.towers ?? []) {
        if (t.owner !== player.id || !zones.isBarracks(t) || !(game.hp.towers[t.id] > 0)) continue;
        const site = (game.builds ?? []).find((b) => b.kind === 'barracks' && b.ref === t.id);
        if (site) site.hpGain = (site.hpGain ?? 0) + bGain; // (en chantier : elle finira au nouveau maximum)
        else game.hp.towers[t.id] = Math.min(zones.barracksMaxHp(eco), game.hp.towers[t.id] + bGain);
      }
      const hp = game.hp.centers[player.id];
      if (hp > 0) game.hp.centers[player.id] = Math.min(zones.centerMaxHp(eco.ccLevel), Math.round(hp + zones.centerMaxHp(eco.ccLevel) - cBefore)); // (étape 525 : + la différence de PV max, d'un coup)
      // La zone d'influence du centre grandit (vite) jusqu'à n fois celle de départ au niveau n
      const radius = this.#settleZone(eco, now);
      const target = zones.centerZoneRadius(eco.ccLevel);
      eco.zone = { radius, at: now, from: radius, target: target > radius ? target : null, index: null }; // (elle ne rétrécit jamais)
    }
    if (u.once) eco.upgrades.push(id);
    if (u.speedMult) { // armées plus rapides : les actuelles (à partir de leur position) et les futures
      eco.armySpeedMult = Math.max(eco.armySpeedMult ?? 1, u.speedMult); // (marqueur : amélioration acquise)
      for (const a of game.armies) {
        if (a.owner !== player.id || !zones.ARMY_SPEED_BOOST[a.kind ?? 'infantry']) continue; // (étape 250 : le géant aussi ; pas les ouvriers)
        const p = zones.armyPosAt(a, now);
        a.x = Math.round(p.x * 100) / 100;
        a.z = Math.round(p.z * 100) / 100;
        a.path = a.path && !p.arrived ? a.path.slice(p.leg) : null;
        a.at = now;
        a.speed = zones.armySpeedOf(a.kind ?? 'infantry', eco.armySpeedMult) * (a.dark ? zones.DARK_ARMY.speed : 1) * (a.slowF ?? 1) * (a.fastF ?? 1) * (a.voidF ?? 1); // (étape 496 : ralentie dans la zone de Néoptis) // (étape 480 : Akhenor la nuit) // (étape 279 : ralentie par la garde de Thibalde) // (étape 272 : obscure, × 1,2) (étape 250 : × 2,5 / 1,75 / 1,25 selon le type)
      }
    }
    if (u.towerRangeMult) eco.towerRangeMult = (eco.towerRangeMult ?? 1) * u.towerRangeMult; // zone des tours (actuelles et futures)
    if (u.rangeMult) eco.archerRangeMult = (eco.archerRangeMult ?? 1) * u.rangeMult; // portée des tireurs (actuels et futurs)
    if (u.towerHpMult) { // tours d'influence : PV × 2 (actuelles et futures)
      eco.towerHpMult = (eco.towerHpMult ?? 1) * u.towerHpMult;
      for (const t of game.towers) if (t.owner === player.id && !zones.isBarracks(t) && game.hp.towers[t.id] !== undefined) game.hp.towers[t.id] *= u.towerHpMult; // (pas les casernes)
      for (const b of game.builds ?? []) if (b.owner === player.id && b.kind === 'tower' && b.hpGain) { b.hpGain *= u.towerHpMult; b.hpGiven = (b.hpGiven ?? 0) * u.towerHpMult; } // (chantiers en cours)
    }
    if (u.hpMult) { // PV × 2 : les exploitations actuelles (les futures naissent déjà renforcées) ; pas le centre
      eco.hpMult = (eco.hpMult ?? 1) * u.hpMult;
      for (const [index, owner] of Object.entries(game.exploited)) if (owner === player.id && game.hp.exploits[index] !== undefined) game.hp.exploits[index] *= u.hpMult;
      for (const b of game.builds ?? []) if (b.owner === player.id && b.kind === 'exploit' && b.hpGain) { b.hpGain *= u.hpMult; b.hpGiven = (b.hpGiven ?? 0) * u.hpMult; } // (chantiers en cours)
    }
    this.log('amélioration', room.code, player.id, id);
  }

  // ---------- Réparation ----------

  /** Un de MES bâtiments (ou armées) : { key, hp, max, kind, type?, level?, x, z } ou null. */
  #ownTarget(game, player, t, now) {
    const eco = game.economy[player.id];
    if (!t || typeof t !== 'object') return null;
    if (t.kind === 'center') {
      const z = game.zones[player.id];
      return z && game.hp.centers[player.id] > 0 ? { key: `center:${player.id}`, hp: game.hp.centers[player.id], max: zones.centerMaxHp(eco.ccLevel), kind: 'center', level: eco.ccLevel, x: z[0], z: z[1] } : null;
    }
    if (t.kind === 'exploit' && Number.isInteger(t.index)) {
      if (game.exploited[t.index] !== player.id) return null;
      const r = game.resources[t.index];
      return { key: `exploit:${t.index}`, hp: game.hp.exploits[t.index], max: zones.exploitHp(r[0]) * (eco.hpMult ?? 1), kind: 'exploit', type: r[0], x: r[1], z: r[2] };
    }
    if (t.kind === 'tower' && Number.isInteger(t.id)) {
      const tw = (game.towers ?? []).find((q) => q.id === t.id && q.owner === player.id);
      return tw ? { key: `tower:${tw.id}`, hp: game.hp.towers[tw.id], max: zones.towerMaxHp(eco, tw), kind: 'tower', x: tw.x, z: tw.z } : null;
    }
    if (t.kind === 'army' && Number.isInteger(t.id)) {
      const a = game.armies.find((q) => q.id === t.id && q.owner === player.id);
      if (!a) return null;
      const p = zones.armyPosAt(a, now);
      return { key: `army:${a.id}`, hp: a.hp, max: a.maxHp ?? a.hp, kind: 'army', x: p.x, z: p.z };
    }
    return null;
  }

  /** L'élément est-il dans la zone d'influence de son propriétaire (au moins à moitié) ? */
  #inOwnZone(game, owner, x, z, now) {
    return zones.inInfluence(this.#influenceOf(game, owner, now), x, z, game.radius);
  }

  /** Zones d'influence de tous les AUTRES joueurs encore en jeu ([{ x, z, R }]). */
  #enemyInfluence(game, owner, now) {
    return Object.keys(game.zones).filter((id) => !zones.allied(game, id, owner) && !game.eliminated.includes(id)).flatMap((id) => this.#influenceOf(game, id, now));
  }

  /** Zones d'influence d'un joueur : son centre de commandement et ses tours d'influence ([{ x, z, R }]). */
  #influenceOf(game, owner, now) {
    const c = game.zones[owner];
    const eco = game.economy[owner];
    if (!c || !eco) return [];
    return zones.influenceZones(owner, game.fallen?.[owner] ? null : c, zones.zoneRadiusAt(eco.zone, now), game.towers ?? [], eco, now); // (une tour replacée regrandit en 1 min ; étape 383 : centre tombé, plus de zone)
  }

  /**
   * Construire une tour d'influence (centre de niveau 3) en (x, z) : dans une zone d'influence du joueur (centre ou autre tour),
   * sur la terre, sans toucher les ressources, les centres ni les tours. 5 au plus par partie ; le prix double à chaque tour.
   */
  buildTower(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { x, z } = msg;
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    if ((eco.ccLevel ?? 1) < zones.TOWER_LEVEL) return fail('not_available');
    const cost = zones.towerCost(); // (étape 120 : prix fixe, pas de limite)
    if (!cost) return fail('tower_limit');
    const px = Math.round(x * 100) / 100, pz = Math.round(z * 100) / 100;
    const enemies = this.#enemyInfluence(game, player.id, now);
    // (étape 382 : la zone d'influence d'un autre joueur n'empêche plus de construire)
    const ok = zones.towerSpotOk(px, pz, this.#influenceOf(game, player.id, now), {
      ...this.#buildObstacles(game), // (étape 596 : la même liste que le client — zones.buildingObstacles)
      enemies,
    });
    if (!ok) return fail('bad_spot');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, cost)) return fail('not_enough_resources');
    if (eco.workers < zones.TOWER_WORKERS) return fail('not_enough_workers'); // (étape 146 : 15 ouvriers)
    const route = this.#convoyRoute(game, player.id, px, pz, zones.OBSTACLE_RADIUS.tower, zones.TOWER_WORKERS);
    if (!route) return fail('no_path');
    RoomManager.#pay(eco, cost);
    eco.workers -= zones.TOWER_WORKERS;
    // Étape 146 : la tour est réservée (sans zone ni PV) ; les ouvriers partent du centre ; le chantier commence à leur arrivée
    const tower = { id: game.nextTowerId++, owner: player.id, x: px, z: pz, awaiting: true };
    const convoy = this.#spawnConvoy(game, player.id, zones.TOWER_WORKERS, route, { tower: tower.id }, now);
    tower.buildUntil = convoy.arriveAt + this.#bms(game, 'tower', player.id, convoy.arriveAt); // (estimation ; recalée à l'arrivée des ouvriers)
    game.towers.push(tower);
    if (this.instantBuilds) { this.#buildStep(room, now); this.#buildStep(room, now); }
    this.#announceEconomy(room, now);
    this.log('tour d\'influence', room.code, player.id);
    return { ok: true, id: tower.id };
  }

  /**
   * Étape 448 : reconstruire son centre de commandement (niveau 0), après sa chute — 500 or, depuis une tour d'influence, n'importe
   * où sur la carte (hors des obstacles : centerSpotOk). Un chantier de BUILD_TIMES.center, sans convoi d'ouvriers ; fini, le
   * joueur retrouve un centre (niveau 0), sa zone d'influence et son menu.
   */
  rebuildCenter(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { x, z } = msg ?? {};
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    if (!game.fallen?.[player.id]) return fail('not_available');
    if ((game.builds ?? []).some((b) => b.owner === player.id && b.kind === 'center')) return fail('building');
    const px = Math.round(x * 100) / 100, pz = Math.round(z * 100) / 100;
    const ok = zones.centerSpotOk(px, pz, {
      ...this.#buildObstacles(game, { rebuild: true }), // (étape 596 : sans les centres tombés, avec ceux en chantier)
    });
    if (!ok) return fail('bad_spot');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, zones.CENTER_REBUILD_COST)) return fail('not_enough_resources'); // (étape 500 : 500 bois)
    RoomManager.#pay(eco, zones.CENTER_REBUILD_COST);
    const b = this.#startBuild(game, player.id, 'center', player.id, 'center', now);
    b.x = px; b.z = pz;
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    this.log('centre reconstruit (chantier)', room.code, player.id);
    return { ok: true };
  }

  /**
   * Construire une caserne (étape 133) : 5 au plus, dès le début (étape 135 : 100, 250, 500, 750 puis 1000 or). Elle se pose
   * comme une tour d'influence (dans sa zone, hors de celle des autres, loin des nodes, centres et autres bâtiments) ; 30 s
   * de chantier ; ses PV max et sa zone suivent le niveau du centre (750 PV et 15 m au niveau 0 … 2000 PV et 35 m au niveau 4).
   */
  buildBarracks(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { x, z } = msg;
    if (![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    const dark = !!msg.dark; // (étape 272 : une caserne obscure — à part : même nombre au plus, mêmes prix, + des cristaux)
    const owned = game.towers.filter((t) => t.owner === player.id && zones.isBarracks(t) && !!t.dark === dark).length;
    const cost = dark ? zones.darkBarracksCost(owned) : zones.barracksCost(owned); // étape 135 : 100, 250, 500, 750, 1000 or (étape 276 : obscure — une seule, 750 or et 5 cristaux)
    if (!cost) return fail('barracks_limit');
    const px = Math.round(x * 100) / 100, pz = Math.round(z * 100) / 100;
    const enemies = this.#enemyInfluence(game, player.id, now);
    const ok = zones.towerSpotOk(px, pz, this.#influenceOf(game, player.id, now), {
      ...this.#buildObstacles(game), // (étape 596 : la même liste que le client — zones.buildingObstacles)
      enemies,
    });
    if (!ok) return fail('bad_spot');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, cost)) return fail('not_enough_resources');
    const nW = zones.barracksWorkers(owned); // (étape 146 : 10 ouvriers ; étape 213 : 5 pour la première)
    if (eco.workers < nW) return fail('not_enough_workers');
    const route = this.#convoyRoute(game, player.id, px, pz, zones.OBSTACLE_RADIUS.tower, nW);
    if (!route) return fail('no_path');
    RoomManager.#pay(eco, cost);
    eco.workers -= nW;
    // Étape 146 : réservée (sans zone ni PV) ; les ouvriers partent du centre ; le chantier commence à leur arrivée
    const barracks = { id: game.nextTowerId++, owner: player.id, x: px, z: pz, type: 'barracks', awaiting: true, ...(dark && { dark: true }) };
    const convoy = this.#spawnConvoy(game, player.id, nW, route, { tower: barracks.id }, now);
    barracks.buildUntil = convoy.arriveAt + this.#bms(game, 'barracks', player.id, convoy.arriveAt); // (estimation ; recalée à l'arrivée des ouvriers)
    game.towers.push(barracks);
    if (this.instantBuilds) { this.#buildStep(room, now); this.#buildStep(room, now); }
    this.#announceEconomy(room, now);
    this.log(dark ? 'caserne obscure' : 'caserne', room.code, player.id);
    return { ok: true, id: barracks.id };
  }

  /**
   * Réparer (centre de niveau 2 ou plus) : un de ses bâtiments ou une de ses armées, DANS sa zone d'influence, une seule
   * réparation à la fois. 10 PV / s, payés au fur et à mesure (1 PV = 1 or) : sans or, la réparation s'arrête.
   */
  repair(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    if ((eco.ccLevel ?? 1) < 2) return fail('not_available');
    const game = room.game;
    const info = this.#ownTarget(game, player, msg.target, now);
    if (!info) return fail('bad_target');
    // Étape 145 : l'infanterie, les tireurs et les saboteurs ne se réparent plus (on recrute des soldats) ; la tourelle et le géant, si
    if (info.kind === 'army' && !zones.ARMY_TYPES[game.armies.find((a) => a.id === msg.target?.id)?.kind ?? 'infantry']?.hp) return fail('not_repairable');
    if (Object.values(game.repairs).some((r) => r.owner === player.id)) return fail('already_repairing');
    // (étape 134 : un bâtiment en chantier — ou le centre en évolution — gagne déjà ses PV : pas de réparation)
    const t = msg.target;
    if ((game.builds ?? []).some((b) => b.owner === player.id && (info.kind === 'exploit' ? b.kind === 'exploit' && b.ref === t.index
      : info.kind === 'tower' ? (b.kind === 'tower' || b.kind === 'barracks') && b.ref === t.id
        : info.kind === 'center' ? b.kind === 'upgrade' && zones.CENTER_LEVEL_UP[b.ref] : false))) return fail('building');
    if (info.kind !== 'center' && info.kind !== 'tower' && !this.#inOwnZone(game, player.id, info.x, info.z, now)) return fail('out_of_zone'); // une tour est dans sa propre zone
    const missing = Math.max(0, Math.ceil(info.max - info.hp));
    if (missing <= 0) return fail('intact');
    this.#settle(eco, now);
    if ((eco.stock.wood ?? 0) < zones.REPAIR_WOOD_PER_HP) return fail('not_enough_resources'); // (étape 500 : en bois)
    game.repairs[info.key] = { owner: player.id, left: missing, acc: 0 };
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Annuler SA réparation en cours (le bois déjà dépensé n'est pas rendu, le reste n'est pas pris). */
  cancelRepair(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const info = this.#ownTarget(game, player, msg.target, now);
    if (!info) return fail('bad_target');
    if (game.repairs[info.key]?.owner !== player.id) return fail('not_repairing');
    delete game.repairs[info.key];
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Un pas de réparation : 10 PV / s par réparation en cours. Renvoie true si quelque chose a changé. */
  #repairStep(room, dt, now) {
    const game = room.game;
    let changed = false;
    const stopped = [];
    for (const [key, rep] of Object.entries(game.repairs)) {
      const [kind, ref] = key.split(':');
      const player = { id: rep.owner };
      const info = this.#ownTarget(game, player, kind === 'exploit' ? { kind, index: Number(ref) } : { kind, id: kind === 'army' || kind === 'tower' ? Number(ref) : ref }, now);
      // Bâtiment détruit, ou armée sortie de la zone d'influence : la réparation s'arrête
      if (!info || (kind === 'army' && !this.#inOwnZone(game, rep.owner, info.x, info.z, now))) { delete game.repairs[key]; changed = true; continue; }
      rep.acc += zones.REPAIR_SPEED * dt;
      const whole = Math.floor(rep.acc);
      if (whole <= 0) continue;
      rep.acc -= whole;
      const eco = game.economy[rep.owner];
      this.#settle(eco, now); // (étape 500 : payée en bois — le stock à jour)
      const affordable = Math.floor((eco.stock.wood ?? 0) / zones.REPAIR_WOOD_PER_HP);
      const heal = Math.min(whole, rep.left, Math.max(0, Math.floor(info.max - info.hp)), affordable);
      rep.left -= heal;
      eco.stock.wood = Math.round(((eco.stock.wood ?? 0) - heal * zones.REPAIR_WOOD_PER_HP) * 1000) / 1000; // payé au fur et à mesure
      if (rep.left > 0 && info.hp + heal < info.max && eco.stock.wood < zones.REPAIR_WOOD_PER_HP) { // plus de bois : la réparation s'arrête
        delete game.repairs[key];
        stopped.push({ key, owner: rep.owner, reason: 'wood', x: info.x, z: info.z });
        changed = true;
      }
      if (heal > 0) {
        changed = true;
        if (kind === 'center') game.hp.centers[ref] += heal;
        else if (kind === 'exploit') game.hp.exploits[ref] += heal;
        else if (kind === 'tower') game.hp.towers[ref] += heal;
        else {
          const a = game.armies.find((q) => q.id === Number(ref));
          a.hp += heal;
          if (!zones.ARMY_TYPES[a.kind]?.hp) a.men = Math.ceil(a.hp / zones.armyUnitHp(a)); // les soldats « reviennent »
        }
      }
      if (game.repairs[key] && (rep.left <= 0 || info.hp + heal >= info.max)) { delete game.repairs[key]; changed = true; }
    }
    if (stopped.length) this.#broadcastEvents(room, 'repair_stopped', stopped, now); // « Tu n'as plus assez de bois » au-dessus de l'élément
    return changed;
  }

  /** Ajoute `qty` soldats à une de SES armées (prix d'un soldat selon le type : 50 or, saboteurs 50 or + 25 charbon). */
  recruit(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const { id, qty } = msg;
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 1e6) return fail('bad_message');
    const army = room.game.armies.find((a) => a.id === id);
    if (!army) return fail('bad_message');
    if (army.owner !== player.id) return fail('not_yours');
    const unit = zones.withCrystals(zones.recruitPrice(army.kind ?? 'infantry'), army.dark ? zones.DARK_ARMY.soldierCrystals : 0); // (étape 272 : + 1 cristal par soldat obscur)
    if (!unit) return fail('not_available'); // pas de recrues pour le géant ni la tourelle mécanique
    const queued = room.game.builds?.find((b) => b.kind === 'recruit' && b.ref === army.id); // soldats déjà en formation (ou prêts)
    const men = army.men + (queued?.count ?? 0);
    if (men + qty > zones.ARMY_MAX_MEN) return fail(men >= zones.ARMY_MAX_MEN ? 'army_full' : 'army_too_many'); // 100 soldats au plus
    // Étape 136 : les soldats sont formés dans les casernes (il en faut au moins une) ; on peut les demander de n'importe où
    if (!(room.game.towers ?? []).some((t) => t.owner === player.id && zones.isBarracks(t) && !!t.dark === !!army.dark)) return fail(army.dark ? 'no_dark_barracks' : 'no_barracks'); // (étape 272 : les soldats obscurs, dans une caserne obscure)
    // Étape 386 : une commande de soldats se passe à UNE caserne (train) — ici, la première finie de ce genre (les IA)
    const load = (t) => (room.game.builds ?? []).filter((b) => b.kind === 'train' && b.at === t.id && b.armyKind === (army.kind ?? 'infantry')).reduce((n, b) => n + b.count, 0);
    const bk = this.#readyBarracks(room.game, player.id, !!army.dark).filter((t) => !t.awaiting).sort((p, q) => load(p) - load(q))[0]; // (la moins chargée)
    if (!bk) return fail('barracks_building');
    return this.train(room, player, { barracks: bk.id, kind: army.kind ?? 'infantry', qty }, now);
  }

  /**
   * Étape 386 : commander `qty` soldats de type `kind` à la caserne `barracks` (la sienne, finie). Ils sont formés un par un
   * dans CETTE caserne (une file par type ; des types différents avancent ensemble), puis vont dans la réserve du joueur :
   * n'importe laquelle de ses armées de ce type les récupère dans la zone d'une caserne (100 soldats au plus par armée ; la
   * réserve, elle, n'a pas de limite). Caserne obscure : des soldats obscurs (+ des cristaux).
   */
  train(room, player, msg = {}, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { barracks, kind, qty } = msg;
    if (!Number.isInteger(barracks) || typeof kind !== 'string' || !Object.hasOwn(zones.ARMY_TYPES, kind) || !Number.isInteger(qty) || qty < 1 || qty > 1000) return fail('bad_message');
    const t = (game.towers ?? []).find((q) => q.id === barracks && q.owner === player.id && zones.isBarracks(q));
    if (!t) return fail('no_barracks');
    if (t.buildUntil || t.awaiting) return fail('barracks_building');
    if (!zones.armyTypeOffered(eco, kind)) return fail('not_available');
    const unit = zones.withCrystals(zones.recruitPrice(kind), t.dark ? zones.DARK_ARMY.soldierCrystals : 0);
    if (!zones.recruitPrice(kind) || !unit) return fail('not_available'); // (pas de soldats pour le géant, la tourelle, la mine, le messager)
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, unit, qty)) return fail('not_enough_resources');
    RoomManager.#pay(eco, unit, qty);
    const per = this.instantBuilds ? 0 : this.#bms(game, `soldier:${kind}`, player.id, now);
    let b = (game.builds ?? []).find((q) => q.kind === 'train' && q.at === t.id && q.armyKind === kind);
    if (b) { b.count += qty; b.total = (b.total ?? 0) + qty; }
    else {
      b = this.#startBuild(game, player.id, 'train', t.id, `soldier:${kind}`, now);
      Object.assign(b, { at: t.id, armyKind: kind, count: qty, total: qty, per, until: now + per, ...(t.dark && { dark: true }) });
    }
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Casernes finies d'un joueur (étape 136 : elles forment les soldats ensemble). */
  #readyBarracks(game, owner, dark = false) { // (étape 272 : les casernes obscures à part — elles forment les soldats obscurs)
    return (game.towers ?? []).filter((t) => t.owner === owner && zones.isBarracks(t) && !t.buildUntil && !!t.dark === !!dark);
  }

  /** L'armée est-elle dans la zone d'influence d'une de ses casernes finies ? */
  #inBarracksZone(game, army, now) {
    const p = zones.armyPosAt(army, now);
    const eco = game.economy[army.owner];
    return this.#readyBarracks(game, army.owner, army.dark).some((t) => Math.hypot(p.x - t.x, p.z - t.z) <= zones.towerRangeAt(t, eco, now));
  }

  /**
   * Heures affichées d'une commande de soldats (étape 136) : `from` début du soldat en cours, `per` temps par soldat avec le
   * nombre de casernes (`rate`), `until` fin de la commande ; `stalled` : aucune caserne finie (la production attend).
   */
  #recruitTimes(game, b, now) {
    const n = b.slots ?? 0; // (étape 342 : sa part des casernes)
    b.rate = n;
    b.stalled = n === 0 && b.count > 0;
    const per = n > 0 ? b.basePer / n : b.basePer;
    b.per = per;
    b.from = now - (n > 0 ? b.prog / n : 0);
    b.until = b.from + b.count * per;
  }

  /** Un soldat formé rejoint son armée (PV compris). */
  #addSoldiers(army, n) {
    const uh = zones.armyUnitHp(army); // (étape 272 : obscure, × 1,5)
    army.men += n;
    army.hp += n * uh; // chaque soldat apporte ses points de vie
    army.maxHp = (army.maxHp ?? 0) + n * uh; // PV max (pour la jauge)
  }

  /** Achète `qty` ouvriers (1 par défaut), 10 bois chacun (étape 500 : avant, en or). */
  buyWorker(room, player, msg = {}, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const qty = msg.qty ?? 1;
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return fail('bad_message');
    if (game.fallen?.[player.id]) return fail('no_center'); // (étape 501 : ils se forment au centre de commandement)
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, { wood: zones.WORKER_PRICE }, qty)) return fail('not_enough_resources');
    RoomManager.#pay(eco, { wood: zones.WORKER_PRICE }, qty);
    // Étape 501 : payés tout de suite, formés au centre un par un (comme les soldats à la caserne) ; prêts, ils attendent au centre
    const per = this.instantBuilds ? 0 : this.#bms(game, 'worker', player.id, now);
    let b = (game.builds ?? []).find((q) => q.kind === 'workers' && q.owner === player.id);
    if (b) { b.count += qty; b.total = (b.total ?? 0) + qty; }
    else {
      b = this.#startBuild(game, player.id, 'workers', player.id, 'worker', now);
      Object.assign(b, { count: qty, total: qty, per, until: now + per });
    }
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /**
   * Capacité « Sabotage » d'une armée de saboteurs (amélioration « Sabotage ») : toutes les exploitations ENNEMIES dans sa zone
   * de sabotage (sa zone d'influence + 20 m) sont bloquées pendant 30 s (plus de production). Gratuite, elle se recharge en 1 min 30 s.
   */
  sabotage(room, player, msg, now = Date.now()) {
    return fail('not_available'); // (étape 288 : plus de sabotage — les saboteurs sont devenus les pilleurs : « Piller »)
  }

  /**
   * Étape 381 : « DÉTOURNER » une exploitation (ex-pillage, étape 320). Une armée de pilleurs à portée d'une exploitation ennemie
   * qu'elle détourne (army.pillage, cible `exploit`) lance un minuteur de CAPTURE_MS : arrivé à zéro, l'exploitation est à son
   * joueur (#capture). Interrompu (pilleurs morts, partis, autre ordre), il s'arrête — et repartira de zéro. Un seul joueur à la
   * fois par exploitation (le premier arrivé). game.pillaged : indice -> { by, victim, army, since, until }.
   */
  #pillageStep(room, now) {
    const game = room.game;
    const want = new Map(); // indice -> armée
    for (const a of game.armies) {
      if (!a.pillage || a.target?.kind !== 'exploit' || !(a.pillage.at >= now - 700)) continue;
      const i = a.target.index, owner = game.exploited[i], res = game.resources[i];
      const ok = res && owner !== undefined && owner !== a.owner && game.hp.exploits?.[i] !== undefined && !game.exhausted?.[i] && !game.sabotaged?.[i]
        && !(game.builds ?? []).some((b) => b.kind === 'exploit' && b.ref === i) && !game.eliminated.includes(owner) && !game.eliminated.includes(a.owner)
        && !zones.allied(game, owner, a.owner);
      if (!ok) continue;
      const cur = game.pillaged?.[i];
      if (!want.has(i) || (cur && cur.army === a.id)) want.set(i, a); // (le premier arrivé garde la main)
    }
    let changed = false;
    // Étape 381 : le détournement interrompu (pilleurs morts, partis, autre ordre ; exploitation perdue) : le minuteur s'arrête
    for (const i of Object.keys(game.pillaged ?? {}).map(Number)) {
      const cur = game.pillaged[i], a = want.get(i);
      if (a && a.owner === cur.by && a.id === cur.army && game.exploited[i] === cur.victim) continue;
      this.#unpillage(game, i, now);
      for (const to of [cur.by, cur.victim]) RoomManager.#tell(room, to, { type: 'pillage', event: 'stop', by: cur.by, victim: cur.victim, index: i });
      changed = true;
    }
    for (const [i, a] of want) {
      if (game.pillaged?.[i]) continue;
      const victim = game.exploited[i], k = zones.EXPLOIT[game.resources[i][0]]?.produces;
      (game.pillaged ??= {})[i] = { by: a.owner, victim, army: a.id, since: now, until: now + zones.CAPTURE_MS };
      const [, x, z] = game.resources[i];
      RoomManager.#tell(room, victim, { type: 'pillage', event: 'start', by: a.owner, index: i, resource: k, armyId: a.id, x, z });
      RoomManager.#tell(room, a.owner, { type: 'pillage', event: 'begin', victim, index: i, resource: k, armyId: a.id, x, z });
      changed = true;
    }
    // Le minuteur arrivé à zéro : l'exploitation change de propriétaire
    for (const [k, cur] of Object.entries(game.pillaged ?? {})) if (now >= cur.until) { this.#capture(room, Number(k), cur, now); changed = true; }
    return changed;
  }

  /** Étape 381 : fin du détournement de l'exploitation `i` (le minuteur s'arrête ; rien d'autre à rendre). */
  #unpillage(game, i, now) {
    if (game.pillaged?.[i]) delete game.pillaged[i];
  }

  /**
   * Étape 381 : l'exploitation `i` détournée passe au joueur des pilleurs — sa production (eco.rates) passe de l'un à l'autre,
   * ses PV suivent le renforcement du nouveau propriétaire, ses réparations s'arrêtent ; les pilleurs s'arrêtent (elle est à eux).
   */
  #capture(room, i, cur, now) {
    const game = room.game, res = game.resources[i], rule = res && zones.EXPLOIT[res[0]];
    delete game.pillaged[i];
    const ep = game.economy[cur.by], ev = game.economy[cur.victim];
    if (!rule || !ep || game.exploited[i] !== cur.victim) return;
    const k = rule.produces;
    if (ev) { this.#settle(ev, now); ev.rates[k] = Math.max(0, (ev.rates[k] ?? 0) - rule.rate); }
    this.#settle(ep, now); ep.rates[k] = (ep.rates[k] ?? 0) + rule.rate;
    game.exploited[i] = cur.by;
    if (game.hp.exploits[i] !== undefined) game.hp.exploits[i] = Math.max(1, Math.round(game.hp.exploits[i] * (ep.hpMult ?? 1) / (ev?.hpMult ?? 1)));
    if (game.repairs?.[`exploit:${i}`]) delete game.repairs[`exploit:${i}`];
    for (const a of game.armies) {
      if (a.target?.kind !== 'exploit' || a.target.index !== i || a.owner !== cur.by) continue;
      a.target = null; a.autoTarget = null; delete a.pillage; this.#chase.delete(a);
    }
    const [, x, z] = res;
    for (const to of [cur.by, cur.victim]) RoomManager.#tell(room, to, { type: 'pillage', event: 'captured', by: cur.by, victim: cur.victim, index: i, resource: k, x, z });
  }

  /** Étape 288 : les pilleurs revenus dans leur zone d'influence encaissent leur butin. Renvoie true si quelque chose a changé. */
  #bankStep(room, now) {
    const game = room.game;
    let changed = false;
    const zoneOf = new Map();
    for (const a of game.armies) {
      if (!a.loot || !Object.keys(a.loot).length || (a.pillage && a.target)) continue;
      if (!zoneOf.has(a.owner)) zoneOf.set(a.owner, this.#influenceOf(game, a.owner, now));
      const p = zones.armyPosAt(a, now);
      if (!zones.inInfluence(zoneOf.get(a.owner), p.x, p.z, 0)) continue;
      const eco = game.economy[a.owner];
      if (!eco) continue;
      this.#settle(eco, now);
      const got = {};
      for (const [k, q] of Object.entries(a.loot)) {
        const n = Math.floor(q);
        if (n <= 0) continue;
        eco.stock[k] = Math.round(((eco.stock[k] ?? 0) + n) * 1000) / 1000;
        got[k] = n;
      }
      delete a.loot;
      if (Object.keys(got).length) RoomManager.#tell(room, a.owner, { type: 'pillage', event: 'bank', armyId: a.id, loot: got, x: p.x, z: p.z });
      changed = true;
    }
    return changed;
  }

  /** Fin des sabotages : la production reprend. Renvoie true si quelque chose a changé. */
  #sabotageStep(game, now) {
    let changed = false;
    for (const [index, sb] of Object.entries(game.sabotaged ?? {})) {
      if (now < sb.until) continue;
      delete game.sabotaged[index];
      changed = true;
      const owner = game.exploited[index];
      const r = game.resources[index];
      const rule = r && zones.EXPLOIT[r[0]];
      const eco = owner && game.economy[owner];
      if (!rule || !eco || owner !== sb.owner || game.eliminated.includes(owner)) continue;
      this.#settle(eco, now);
      eco.rates[rule.produces] += rule.rate;
    }
    return changed;
  }

  /** « Augmenter le niveau de la tourelle » (une de SES tourelles mécaniques) : 100 or, 50 charbon, 25 pétrole ; + 10 dégâts par boulet. */
  turretLevel(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const army = room.game.armies.find((a) => a.id === msg.id && a.owner === player.id && zones.isTurret(a));
    if (!army) return fail('bad_target');
    const queued = room.game.builds?.find((b) => b.kind === 'recruit' && b.ref === army.id); // niveaux déjà en cours (étape 109)
    if ((army.level ?? 1) + (queued?.count ?? 0) >= zones.TURRET_MAX_LEVEL) return fail('not_available'); // niveau 50 au plus
    const tp = zones.armyPosAt(army, now);
    if (!this.#inOwnZone(room.game, player.id, tp.x, tp.z, now)) return fail('army_out_of_zone'); // dans sa zone d'influence, comme les recrues
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, zones.TURRET_LEVEL_COST)) return fail('not_enough_resources');
    RoomManager.#pay(eco, zones.TURRET_LEVEL_COST);
    // Étape 109 : comme un soldat recruté, chaque niveau passe par le minuteur de l'armée (temps « soldier:turret »), qui s'allonge
    const per = this.instantBuilds ? 0 : this.#bms(room.game, 'soldier:turret', player.id, now);
    if (queued) { queued.count += 1; queued.until += per; }
    else Object.assign(this.#startBuild(room.game, player.id, 'recruit', army.id, 'soldier:turret', now), { count: 1, per, start: now, until: now + per });
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    return { ok: true, level: army.level };
  }

  /**
   * Construit une armée (5 au plus par joueur, de plus en plus chères). Elle apparaît dans la zone d'influence, hors des
   * nodes si possible (sinon par-dessus), sans toucher un centre de commandement ni une autre armée.
   */
  buildArmy(room, player, now = Date.now(), msg = {}) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const kind = msg.kind ?? 'infantry'; // type d'armée (un seul pour l'instant)
    if (typeof kind !== 'string' || !Object.hasOwn(zones.ARMY_TYPES, kind) || zones.ARMY_TYPES[kind].convoy) return fail('bad_message');
    if (!zones.armyTypeOffered(eco, kind)) return fail('not_available'); // tireurs : centre de niveau 3
    const game = room.game;
    // Étape 272 : construite dans une caserne obscure (msg.barracks, ou msg.dark) : une armée obscure — comptée à part
    const pickedB = msg.barracks !== undefined ? (game.towers ?? []).find((t) => t.id === msg.barracks && t.owner === player.id && zones.isBarracks(t)) : null;
    const dark = pickedB ? !!pickedB.dark : !!msg.dark;
    // Chaque type d'armée est indépendant : 3 armées de chaque type (armyMax), et ses propres paliers de prix
    const owned = game.armies.filter((a) => a.owner === player.id && (a.kind ?? 'infantry') === kind && !!a.dark === dark).length
      + (game.builds ?? []).filter((b) => b.owner === player.id && b.kind === 'army' && b.ref === kind && !!b.dark === dark).length // (en construction : comptées)
      + (kind === 'mine' ? (game.mines ?? []).filter((m) => m.owner === player.id && !!m.dark === dark).length : 0); // (étape 234 : les mines enterrées aussi)
    if (dark && owned >= zones.darkArmyMax(kind)) return fail(zones.darkArmyMax(kind) === 1 ? 'unique_limit' : 'army_limit'); // (étape 276 : une de chaque, mines : 5)
    const price = zones.withCrystals(zones.armyPrice(kind, owned), dark ? zones.darkArmyCrystals(kind) : 0); // (étape 272 : + des cristaux) — prix de la 1re à la 5e armée de ce type (saboteurs, troll : un seul à la fois)
    if (price === null) return fail(zones.armyMax(kind) === 1 ? 'unique_limit' : 'army_limit');
    this.#settle(eco, now);
    if (!RoomManager.#canPay(eco, price)) return fail('not_enough_resources');
    const centre = game.zones[player.id];
    if (!centre) return fail('bad_phase');
    if (zones.ARMY_TYPES[kind].center) { // (étape 285 : le messager — au centre de commandement, pas dans une caserne)
      if (dark) return fail('bad_message');
      if (!this.#armySpotFor(game, player.id, now)) return fail('no_room');
      RoomManager.#pay(eco, price);
      const end = Math.max(now, ...(game.builds ?? []).filter((b) => b.owner === player.id && b.kind === 'army' && b.at === undefined && !b.pool).map((b) => b.until));
      this.#startBuild(game, player.id, 'army', kind, `army:${kind}`, end);
      if (this.instantBuilds) this.#buildStep(room, now);
      this.#announceEconomy(room, now);
      this.log('messager commencé', room.code, player.id);
      return { ok: true };
    }
    // Étape 386 : CHAQUE caserne produit ce qu'on lui commande (plus de production partagée) : une file par type d'armée dans
    // chaque caserne (deux guerriers commandés à la même caserne : l'un après l'autre) ; des types différents avancent ensemble.
    // msg.barracks : la caserne choisie (sans : la première finie — les IA)
    const mineB = (game.towers ?? []).filter((t) => t.owner === player.id && zones.isBarracks(t) && !!t.dark === dark);
    if (msg.barracks !== undefined && !mineB.some((t) => t.id === msg.barracks)) return fail('no_barracks');
    const readyB = mineB.filter((t) => !t.buildUntil && !t.awaiting);
    const queueAt = (t) => (game.builds ?? []).filter((b) => b.owner === player.id && b.kind === 'army' && b.at === t.id && b.ref === kind).reduce((m, b) => Math.max(m, b.until), now);
    const want = msg.barracks !== undefined ? readyB.find((t) => t.id === msg.barracks) : [...readyB].sort((p, q) => queueAt(p) - queueAt(q))[0]; // (sans choix : la moins chargée)
    if (!want) return fail(mineB.length ? 'barracks_building' : 'no_barracks');
    if (!this.#armySpotFor(game, player.id, now, want.id)) return fail('no_room');
    RoomManager.#pay(eco, price);
    const after = Math.max(now, ...(game.builds ?? []).filter((b) => b.owner === player.id && b.kind === 'army' && b.at === want.id && b.ref === kind).map((b) => b.until)); // (la file de ce type, dans cette caserne)
    const built = this.#startBuild(game, player.id, 'army', kind, `army:${kind}`, after);
    built.at = want.id;
    if (dark) built.dark = true;
    if (this.instantBuilds) this.#buildStep(room, now);
    this.#announceEconomy(room, now);
    this.log('armée commencée', room.code, player.id, kind, dark ? '(obscure)' : '');
    return { ok: true };
  }

  /** Une place pour une nouvelle armée près du centre de commandement (ou autour de la caserne `at`), ou null. */
  #armySpotFor(game, owner, now, at = undefined, kind = 'infantry') {
    const eco = game.economy[owner];
    const b = at === undefined ? null : (game.towers ?? []).find((t) => t.id === at);
    const centre = b ? [b.x, b.z] : game.zones[owner];
    if (!centre || !eco || (at !== undefined && !b)) return null;
    // Étape 213 : autour d'une caserne, l'armée apparaît DANS sa zone d'influence (5 m autour de ses murs), là où elle reçoit ses
    // soldats — juste contre ses murs ; à défaut, un peu plus loin (jusqu'à BARRACKS_SPAWN de ses murs)
    const R = b ? zones.barracksRange(eco) : this.#settleZone(eco, now);
    const opts = {
      centers: Object.values(game.zones),
      armies: game.armies.map((a) => { const p = zones.armyPosAt(a, now); return [p.x, p.z]; }),
      nodes: [...game.resources.filter(Boolean).map(([, x, z]) => [x, z]), ...(game.towers ?? []).filter((t) => t !== b).map((t) => [t.x, t.z])], // ni sur une tour
      minD: b ? zones.barracksObstacle(zones.barracksLevel(eco)) + 0.5 : kind === 'messenger' ? zones.MESSENGER.spawnMin : null, // (étape 287 : le messager, hors du château même à son plus haut niveau)
    };
    const spot = zones.armySpot(centre, R, opts, game.radius);
    return spot || !b ? spot : zones.armySpot(centre, zones.barracksFootprint(zones.barracksLevel(eco)) + zones.BARRACKS_SPAWN, opts, game.radius);
  }

  /** Fin de la construction d'une armée : elle apparaît autour de sa caserne `at` (sans : près du centre) ; sinon, elle attend une place. */
  #spawnArmy(game, owner, kind, now, at = undefined, dark = false) {
    if (game.fallen?.[owner] && at === undefined && kind === 'messenger') return false; // (étape 383 : plus de centre, plus de messager)
    const eco = game.economy[owner];
    const spot = this.#armySpotFor(game, owner, now, at, kind);
    if (!eco || !spot) return false;
    const player = { id: owner };
    const type = zones.ARMY_TYPES[kind];
    // PV : troll 5000, tourelle mécanique 1500 (+ 1000 blindée) ; sinon 1 soldat (50 PV, saboteur 10)
    const dk = dark ? zones.DARK_ARMY : null; // (étape 272 : armée obscure — PV × 1,5, vitesse × 1,2)
    const hp = Math.round((kind === 'turret' ? zones.turretMaxHp(eco) : type.hp ?? zones.ARMY_MEN * zones.unitHp(kind)) * (dk?.hp ?? 1));
    const army = { id: game.nextArmyId++, owner: player.id, x: spot[0], z: spot[1], kind, men: type.hp ? 1 : zones.ARMY_MEN, hp, maxHp: hp, path: null, at: now,
      speed: zones.armySpeedOf(kind, eco.armySpeedMult ?? 1) * (dk?.speed ?? 1), ...(dark && { dark: true }) }; // troll : vitesse fixe ; saboteurs × 3 ; tourelle ÷ 2
    if (kind === 'turret') army.level = 1;
    game.armies.push(army);
    return true;
  }

  /** Commence une construction : { id, owner, kind, ref, from, until } (`start` : début, après la file d'attente des armées). */
  #startBuild(game, owner, kind, ref, key, start) {
    const b = { id: game.nextBuildId = (game.nextBuildId ?? 1) + 1, owner, kind, ref, from: start, until: start + (this.instantBuilds ? 0 : this.#bms(game, key, owner, start)) };
    (game.builds ??= []).push(b);
    return b;
  }

  /**
   * Étape 342 : la production partagée des casernes d'un joueur (obscures à part). Chaque caserne finie travaille sur une chose
   * à la fois ; les nouvelles armées passent d'abord (une caserne chacune), puis les commandes de soldats, dans l'ordre où elles ont
   * été faites (autant de casernes qu'il leur reste de soldats à former ; les casernes encore libres aident la première : 30
   * soldats et 3 casernes, 3 fois plus vite). Une caserne qui se libère passe à la commande suivante. Avance d'abord la production depuis le dernier pas (avec la répartition
   * d'alors), puis répartit à nouveau. Renvoie true si quelque chose a changé (à annoncer).
   */
  #poolStep(game, owner, dark, now) {
    const jobs = (game.builds ?? []).filter((b) => b.owner === owner && !!b.dark === !!dark && ((b.kind === 'army' && b.pool && !b.done) || (b.kind === 'recruit' && b.basePer !== undefined)))
      .sort((p, q) => (p.start ?? p.from) - (q.start ?? q.from) || p.id - q.id);
    if (!jobs.length) return false;
    let changed = false;
    for (const b of jobs) { // la production depuis le dernier pas
      if (b.kind === 'recruit') { if (this.#recruitStep(game, b, game.armies.find((a) => a.id === b.ref) ?? null, now)) changed = true; continue; }
      const dt = Math.max(0, now - (b.lastAt ?? now));
      b.lastAt = now;
      b.prog = (b.prog ?? 0) + dt * (b.slots ?? 0);
      if (b.prog >= b.basePer || !(b.basePer > 0)) {
        if (b.at === undefined) { const rb = this.#readyBarracks(game, owner, dark); b.at = (rb.find((t) => t.id === b.want) ?? rb[0])?.id; } // (elle sort autour d'une caserne)
        b.done = true; b.slots = 0; b.until = now; b.from = Math.min(b.from, now); delete b.stalled; changed = true; }
    }
    const ready = this.#readyBarracks(game, owner, dark).sort((p, q) => p.id - q.id);
    let free = ready.length;
    const busy = new Set();
    const live = jobs.filter((b) => !b.done && (b.kind === 'army' || b.count > 0)).sort((p, q) => (p.kind === 'army' ? 0 : 1) - (q.kind === 'army' ? 0 : 1)); // (les nouvelles armées d'abord, puis les soldats)
    for (const b of live) if (b.kind === 'army' && b.at !== undefined && ready.some((t) => t.id === b.at) && (b.slots ?? 0) > 0) busy.add(b.at); // (une armée commencée reste dans sa caserne)
    let wait = 0; // (estimation de l'attente des armées pas encore commencées)
    for (const b of live) {
      if (b.kind === 'army') {
        if (free > 0) {
          if (b.at === undefined || !ready.some((t) => t.id === b.at) || !((b.slots ?? 0) > 0)) {
            const pick = ready.find((t) => t.id === b.want && !busy.has(t.id)) ?? ready.find((t) => !busy.has(t.id));
            if (pick) { b.at = pick.id; busy.add(pick.id); }
          }
          b.slots = 1; free -= 1; delete b.stalled;
          b.from = now - b.prog; b.until = b.from + b.basePer;
          wait = Math.max(wait, 0);
        } else {
          b.slots = 0; b.stalled = true;
          if (b.at !== undefined && !ready.some((t) => t.id === b.at)) delete b.at;
          const run = live.filter((q) => q.kind === 'army' && (q.slots ?? 0) > 0).map((q) => q.until - now);
          wait = run.length ? Math.min(...run) : b.basePer;
          b.from = now + wait - b.prog; b.until = b.from + b.basePer;
        }
      } else {
        b.slots = Math.min(b.count, free, 1); free -= b.slots; // (étape 461 : une commande de soldats = UNE caserne — plusieurs casernes ne vont pas plus vite, elles produisent en parallèle)
        this.#recruitTimes(game, b, now);
      }
    }
    // Des casernes encore libres (moins de soldats à former que de casernes) : elles aident la première commande de soldats
    const extra = free > 0 ? live.find((b) => b.kind === 'recruit' && b.count > 0) : null;
    if (extra) { extra.slots += free; this.#recruitTimes(game, extra, now); }
    for (const b of live) { const sig = `${b.slots ?? 0}|${b.at}`; if (POOL_SEEN.get(b) !== sig) { POOL_SEEN.set(b, sig); changed = true; } } // (annoncé seulement si la répartition change)
    return changed;
  }

  /**
   * Étape 136 : formation des soldats d'une commande, par toutes les casernes finies (le temps écoulé compte autant de fois
   * qu'il y a de casernes). Les soldats prêts rejoignent l'armée si elle est dans la zone d'une caserne, sinon ils attendent.
   * Renvoie true si quelque chose a changé (à annoncer).
   */
  #recruitStep(game, b, army, now) {
    const n = b.slots ?? 0; // (étape 342 : les casernes que la production partagée lui donne)
    const dt = Math.max(0, now - (b.lastAt ?? now));
    b.lastAt = now;
    let produced = 0;
    if (b.count > 0 && n > 0) {
      if (!(b.basePer > 0)) produced = b.count;
      else { b.prog = (b.prog ?? 0) + dt * n; produced = Math.min(b.count, Math.floor(b.prog / b.basePer)); b.prog -= produced * b.basePer; }
      b.count -= produced;
      if (b.count === 0) b.prog = 0;
      b.ready = (b.ready ?? 0) + produced;
    }
    // Étape 137 : formés, ils rejoignent la réserve du joueur (par type d'armée), à récupérer dans la zone d'une caserne
    if (produced > 0) { const eco = game.economy[b.owner]; if (eco) { eco.ready ??= {}; const k = zones.readyKey(b.armyKind ?? army?.kind ?? 'infantry', b.dark); eco.ready[k] = (eco.ready[k] ?? 0) + produced; } b.ready = 0; }
    if (b.count <= 0) game.builds = game.builds.filter((q) => q !== b);
    return produced > 0;
  }

  /**
   * Étape 137 : les soldats prêts (réserve du joueur, par type) rejoignent n'importe laquelle de ses armées de ce type qui est
   * dans la zone d'une de ses casernes et qui n'est pas complète — d'abord celles qui les ont demandés. Renvoie true si
   * quelque chose a changé.
   */
  #deliverReady(game, now) {
    let changed = false;
    // Étape 398 : les soldats prêts d'une caserne (t.ready) ne rejoignent que les armées de ce type dans la zone de CETTE caserne
    for (const t of game.towers ?? []) {
      if (!t.ready || !zones.isBarracks(t)) continue;
      const eco = game.economy[t.owner];
      const R = zones.towerRangeAt(t, eco, now);
      for (const [kind, n0] of Object.entries(t.ready)) {
        let n = n0;
        if (n > 0) {
          const takers = game.armies.filter((a) => a.owner === t.owner && (a.kind ?? 'infantry') === kind && !!a.dark === !!t.dark && !zones.isTurret(a) && a.men < zones.ARMY_MAX_MEN
            && (() => { const p = zones.armyPosAt(a, now); return Math.hypot(p.x - t.x, p.z - t.z) <= R; })()).sort((p, q) => p.id - q.id);
          for (const a of takers) {
            if (n <= 0) break;
            const take = Math.min(n, zones.ARMY_MAX_MEN - a.men);
            if (take <= 0) continue;
            this.#addSoldiers(a, take);
            n -= take;
            changed = true;
          }
        }
        if (n > 0) t.ready[kind] = n; else delete t.ready[kind];
      }
      if (!Object.keys(t.ready).length) delete t.ready;
    }
    for (const [owner, eco] of Object.entries(game.economy)) {
      if (!eco.ready) continue;
      for (const [key, n0] of Object.entries(eco.ready)) {
        let n = n0;
        if (!(n > 0)) continue;
        const dark = key.endsWith('*'), kind = dark ? key.slice(0, -1) : key; // (étape 272 : les soldats obscurs, pour les armées obscures)
        const ordered = new Set((game.builds ?? []).filter((b) => b.kind === 'recruit' && b.owner === owner).map((b) => b.ref));
        const takers = game.armies.filter((a) => a.owner === owner && (a.kind ?? 'infantry') === kind && !!a.dark === dark && !zones.isTurret(a) && a.men < zones.ARMY_MAX_MEN && this.#inBarracksZone(game, a, now))
          .sort((p, q) => (ordered.has(q.id) ? 1 : 0) - (ordered.has(p.id) ? 1 : 0) || p.id - q.id);
        for (const a of takers) {
          if (n <= 0) break;
          const take = Math.min(n, zones.ARMY_MAX_MEN - a.men);
          if (take <= 0) continue;
          this.#addSoldiers(a, take);
          n -= take;
          changed = true;
        }
        eco.ready[key] = n;
        if (!n) delete eco.ready[key];
      }
    }
    return changed;
  }

  /**
   * Étape 144 : convois d'ouvriers. Arrivé devant sa ressource, un convoi disparaît et le chantier de l'exploitation commence
   * (10 % de ses PV, comme avant). Une ressource réservée dont le convoi a été détruit en route est libérée (ouvriers perdus).
   */
  #convoyStep(game, now) {
    let changed = false;
    for (const a of [...game.armies]) {
      if (!zones.isConvoy(a) || !zones.armyPosAt(a, now).arrived) continue;
      game.armies = game.armies.filter((q) => q !== a);
      changed = true;
      const eco = game.economy[a.owner];
      if (a.convoy?.home) { // (étape 265 : rentrés au centre — les ouvriers survivants reviennent)
        if (eco && !game.eliminated.includes(a.owner)) { this.#settle(eco, now); eco.workers += Math.max(0, Math.ceil((a.hp ?? 0) / zones.unitHp('workers'))); }
        continue;
      }
      if (a.convoy?.tower !== undefined) { // (étape 146 : une tour ou une caserne) — le chantier commence ; les ouvriers sont consommés
        const t = (game.towers ?? []).find((q) => q.id === a.convoy.tower && q.owner === a.owner && q.awaiting);
        if (!t || !eco || game.eliminated.includes(a.owner)) continue;
        const kind = zones.isBarracks(t) ? 'barracks' : 'tower';
        const site = this.#startBuild(game, a.owner, kind, t.id, kind, now);
        delete t.awaiting;
        t.buildUntil = site.until;
        game.hp.towers[t.id] = this.#siteHp(site, kind === 'barracks' ? zones.barracksMaxHp(eco) : zones.towerMaxHp(eco));
        this.#growHp(game, site, now);
        continue;
      }
      const index = a.convoy?.index;
      if (index === undefined || !eco || game.exploited[index] !== a.owner || game.eliminated.includes(a.owner)) continue;
      const type = game.resources[index]?.[0];
      const site = this.#startBuild(game, a.owner, 'exploit', index, `exploit:${type}`, now); // la production commence à la fin du chantier
      game.hp.exploits[index] = this.#siteHp(site, zones.exploitHp(type) * (eco.hpMult ?? 1)); // (étape 134 : ses PV montent pendant le chantier)
      this.#growHp(game, site, now); // (chantier instantané en test)
    }
    // Tours et casernes réservées dont le convoi a été détruit en route : annulées (étape 146)
    for (const t of [...(game.towers ?? [])]) {
      if (!t.awaiting || game.armies.some((q) => zones.isConvoy(q) && q.convoy?.tower === t.id)) continue;
      this.#destroyTower(game, t.id);
      changed = true;
    }
    // Réservations sans convoi ni chantier ni PV : le convoi a été détruit en route
    for (const [index, owner] of Object.entries(game.exploited)) {
      if (game.hp.exploits?.[index] !== undefined) continue;
      if (game.armies.some((q) => zones.isConvoy(q) && q.convoy?.index === Number(index) && q.owner === owner)) continue;
      delete game.exploited[index];
      changed = true;
    }
    return changed;
  }

  /** Étape 134 : PV de départ d'un chantier (10 %) ; le reste (`hpGain`) est gagné au fil de la construction. */
  #siteHp(b, max) {
    const start = Math.max(1, Math.round(max * zones.BUILD_HP_START));
    b.hpGain = max - start;
    return start;
  }

  /** PV gagnés par un chantier depuis la dernière fois (au prorata du temps écoulé) ; renvoie true si on doit l'annoncer. */
  #growHp(game, b, now) {
    if (!b.hpGain || now < b.from) return false;
    const p = b.until > b.from ? Math.min(1, (now - b.from) / (b.until - b.from)) : 1;
    const want = p >= 1 ? b.hpGain : Math.floor(b.hpGain * p);
    const add = want - (b.hpGiven ?? 0);
    if (add <= 0) return false;
    b.hpGiven = want;
    const map = b.kind === 'exploit' ? game.hp.exploits : b.kind === 'tower' || b.kind === 'barracks' ? game.hp.towers : b.kind === 'mine' ? game.hp.mines : b.kind === 'upgrade' ? game.hp.centers : null;
    const key = b.kind === 'upgrade' ? b.owner : b.ref;
    if (!map || !(map[key] > 0)) return false; // (détruit entre-temps)
    map[key] += add;
    // (annoncé au plus une fois par seconde : les PV montent en continu, inutile d'envoyer l'état à chaque pas)
    if (p >= 1 || now - (b.hpSent ?? 0) >= 1000) { b.hpSent = now; return true; }
    return false;
  }

  /** Constructions terminées (5 fois par seconde) : exploitation qui produit, tour avec sa zone, amélioration, armée. */
  /**
   * Étape 162 : casernes en marche. Leur position (x, z) est recalée sur le chemin une fois par seconde (assez pour les zones,
   * les obstacles et l'apparition des armées) ; les navigateurs la suivent en continu avec le chemin, comme une armée.
   */
  #walkBarracks(game, now) {
    let changed = false;
    for (const t of game.towers ?? []) {
      if (!t.path) continue;
      const p = zones.armyPosAt(t, now);
      if (p.arrived) {
        t.x = Math.round(p.x * 100) / 100; t.z = Math.round(p.z * 100) / 100;
        t.path = null; t.at = now;
        changed = true;
      } else if (now - t.at >= 1000) {
        t.path = t.path.slice(p.leg);
        t.x = Math.round(p.x * 100) / 100; t.z = Math.round(p.z * 100) / 100;
        t.at = now;
      }
    }
    return changed;
  }

  /** Une place libre pour une caserne en (x, z) : sur la terre, sans toucher ressources, centres ni autres bâtiments. */
  #barracksSpotFree(game, self, x, z) {
    if (!pathfind.isWalkable(x, z)) return false;
    if (this.#decorSolids(game).some(([kx, kz, kr]) => Math.hypot(kx - x, kz - z) < kr + pathfind.PATH_CLEAR)) return false; // (étape 201 ; étape 281 : statue, ruines)
    const R = this.#towerR(game, self); // (étape 212 : la caserne grandit avec le centre)
    if (game.resources.some((r) => r && Math.hypot(r[1] - x, r[2] - z) < zones.OBSTACLE_RADIUS.node + R)) return false;
    if (Object.entries(game.zones).some(([id, c]) => !game.eliminated.includes(id) && Math.hypot(c[0] - x, c[1] - z) < Math.max(zones.centerObstacle(this.#ccLevelOf(game, id)), zones.CENTER_RESERVE) + R + 0.5)) return false; // (étape 366 : la zone réservée)
    return !(game.towers ?? []).some((o) => o !== self && Math.hypot(o.x - x, o.z - z) < R + this.#towerR(game, o) + 1);
  }

  /** Étape 162 : déplacer une de ses casernes (centre au dernier niveau) vers (x, z) — n'importe où, à 1 m/s. */
  moveBarracks(room, player, msg, now = Date.now()) {
    const eco = this.#economyOf(room, player, now);
    if (!eco) return fail(room.game?.pause ? 'paused' : 'bad_phase');
    const game = room.game;
    const { id, x, z } = msg ?? {};
    if (!Number.isInteger(id) || ![x, z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1000)) return fail('bad_message');
    const t = (game.towers ?? []).find((q) => q.id === id);
    if (!t || !zones.isBarracks(t)) return fail('bad_target');
    if (t.owner !== player.id) return fail('not_yours');
    if (t.awaiting || t.buildUntil) return fail('building');
    if ((eco.ccLevel ?? 1) < zones.BARRACKS_MOVE_LEVEL) return fail('not_available');
    // Arrivée : le point demandé, ou la place libre la plus proche (anneaux autour)
    let dest = null;
    for (const r of [0, 3, 6, 9, 12, 16]) {
      const n = r ? Math.ceil((2 * Math.PI * r) / 3) : 1;
      const cands = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; cands.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
      dest = cands.find(([px, pz]) => this.#barracksSpotFree(game, t, px, pz));
      if (dest) break;
    }
    if (!dest) return fail('bad_spot');
    const p = zones.armyPosAt(t, now);
    t.x = Math.round(p.x * 100) / 100; t.z = Math.round(p.z * 100) / 100;
    const obstacles = this.#obstacles(game).filter((o) => Math.hypot(o[0] - t.x, o[1] - t.z) > 0.5); // (pas elle-même)
    const path = pathfind.findPath(t.x, t.z, dest[0], dest[1], obstacles, { noBridges: true }); // (étape 216 : pas sur les ponts — elle contourne les rivières)
    if (!path) return fail('no_path');
    t.path = path.map(([px, pz]) => [Math.round(px * 100) / 100, Math.round(pz * 100) / 100]);
    t.at = now;
    t.speed = zones.BARRACKS_SPEED;
    this.#announceEconomy(room, now);
    return { ok: true };
  }

  /** Étape 170 : ce qui reste dans la réserve de la ressource `i` à l'instant `now`. */
  #reserveLeft(game, i, now) {
    const r = game.reserves?.[i];
    return r ? r.left - (r.rate * Math.max(0, now - r.at)) / 1000 : 0;
  }

  /**
   * Étape 170 : réserves des ressources. Une exploitation qui produit vide la réserve de sa ressource (NODE_RESERVE unités) ;
   * vide, la ressource explose (une explosion propre à chaque ressource : du bois pour une forêt…) et disparaît de la carte —
   * sa place est libre. Les ouvriers qui y travaillaient rentrent au centre de commandement. Renvoie true si quelque chose a changé.
   */
  #reserveStep(room, now) {
    const game = room.game;
    if (!game.reserves) return false;
    let changed = false;
    const building = new Set((game.builds ?? []).filter((b) => b.kind === 'exploit').map((b) => b.ref));
    const dark = RoomManager.#isDark(game, now);
    const events = [];
    game.resources.forEach((res, i) => {
      const r = game.reserves[i];
      if (!res || !r || game.exhausted?.[i]) return; // (étape 319 : épuisée — déjà à l'arrêt)
      const owner = game.exploited[i], rule = zones.EXPLOIT[res[0]];
      // (elle produit : exploitation terminée — elle a ses PV, plus de chantier —, non sabotée, joueur encore en lice)
      const producing = owner !== undefined && rule && game.hp.exploits?.[i] !== undefined && !building.has(i) && !game.sabotaged?.[i] && !game.eliminated.includes(owner);
      const rate = producing ? rule.rate * (dark && res[0] !== 'crystal' ? zones.DARK_PRODUCTION : 1) : 0; // (étape 287 : deux fois moins vite pendant l'Obscurité — les cristaux : normalement)
      const left = this.#reserveLeft(game, i, now);
      if (rate !== r.rate) { r.left = Math.max(0, Math.round(left * 1000) / 1000); r.at = now; r.rate = rate; changed = true; }
      if (r.rate <= 0 || left > 0) return;
      this.#unpillage(game, i, now); // (étape 320 : un pillage en cours s'arrête d'abord)
      // Épuisée : la production s'arrête (ce qui a été compté en trop est retiré) ; étape 319 : l'exploitation RESTE, à l'arrêt
      // (plus d'explosion), et ses ouvriers rentrent à pied au centre de commandement — ils ne comptent qu'une fois arrivés
      const eco = game.economy[owner];
      if (eco) {
        this.#settle(eco, now);
        const k = rule.produces;
        eco.stock[k] = Math.max(0, Math.round((eco.stock[k] + left) * 1000) / 1000); // (left <= 0 : le surplus des derniers instants)
        eco.rates[k] = Math.max(0, eco.rates[k] - rule.rate);
      }
      if (game.sabotaged?.[i]) delete game.sabotaged[i];
      r.left = 0; r.rate = 0; r.at = now;
      (game.exhausted ??= {})[i] = true;
      if (eco && !game.eliminated.includes(owner)) this.#workersHome(game, owner, res[1], res[2], rule.workers, now);
      events.push({ kind: 'depleted', type: res[0], index: i, x: res[1], z: res[2], owner, workers: rule.workers });
      this.log('ressource épuisée', room.code, owner, res[0]);
      changed = true;
    });
    if (events.length) this.#broadcastEvents(room, 'depleted', events, now);
    return changed;
  }

  #buildStep(room, now) {
    const game = room.game;
    let changed = false;
    if (this.#walkBarracks(game, now)) changed = true; // (étape 162 : casernes en marche)
    for (const b of game.builds ?? []) if (b.hpGain && this.#growHp(game, b, now)) changed = true; // (étape 134 : les PV montent)
    { // (étape 342 : la production partagée des casernes, par joueur — les casernes obscures à part)
      const pairs = new Set((game.builds ?? []).filter((b) => (b.kind === 'army' && b.pool) || (b.kind === 'recruit' && b.basePer !== undefined)).map((b) => `${b.owner}|${b.dark ? 1 : 0}`));
      for (const k of pairs) { const [o, d] = k.split('|'); if (this.#poolStep(game, o, d === '1', now)) changed = true; }
    }
    for (const b of [...(game.builds ?? [])]) {
      if (b.kind === 'train') { // étape 386 : soldats d'une caserne, un par un — prêts, ils vont dans la réserve du joueur
        if (!(game.towers ?? []).some((t) => t.id === b.at) || game.eliminated.includes(b.owner)) { game.builds = game.builds.filter((q) => q !== b); changed = true; continue; } // (caserne détruite : la commande est perdue)
        let n = 0;
        if (!(b.per > 0)) n = b.count;
        else while (n < b.count && now >= b.until) { n++; b.from = b.until; b.per = this.#bms(game, `soldier:${b.armyKind}`, b.owner, b.from); b.until += b.per; } // (étape 462 : chaque soldat — la prospérité selon la phase)
        if (n > 0) { // (étape 398 : ils attendent dans CETTE caserne — t.ready —, pas dans une réserve commune)
          const bk = (game.towers ?? []).find((t) => t.id === b.at);
          if (bk) { bk.ready ??= {}; bk.ready[b.armyKind] = (bk.ready[b.armyKind] ?? 0) + n; }
          b.count -= n;
          changed = true;
        }
        if (b.count <= 0) game.builds = game.builds.filter((q) => q !== b);
        continue;
      }
      if (b.kind === 'workers') { // étape 501 : ouvriers formés au centre, un par un — prêts, ils attendent au centre (eco.workers)
        const eco = game.economy[b.owner];
        if (!eco || game.eliminated.includes(b.owner) || game.fallen?.[b.owner]) { game.builds = game.builds.filter((q) => q !== b); changed = true; continue; } // (centre détruit : la commande est perdue)
        let n = 0;
        if (!(b.per > 0)) n = b.count;
        else while (n < b.count && now >= b.until) { n++; b.from = b.until; b.per = this.#bms(game, 'worker', b.owner, b.from); b.until += b.per; }
        if (n > 0) { eco.workers += n; b.count -= n; changed = true; }
        if (b.count <= 0) game.builds = game.builds.filter((q) => q !== b);
        continue;
      }
      if (b.kind === 'recruit') { // soldats : un par un, toutes les `per` ms
        const army = game.armies.find((a) => a.id === b.ref);
        // Étape 142 : armée détruite -> sa commande de soldats continue (ils iront dans la réserve, pour les armées de ce type) ;
        // seuls les niveaux d'une tourelle détruite sont perdus
        if (b.basePer !== undefined && b.armyKind !== 'turret') continue; // (étape 342 : soldats — la production partagée, plus haut)
        if (!army) { game.builds = game.builds.filter((q) => q !== b); changed = true; continue; } // tourelle détruite : niveaux perdus
        const n = b.per > 0 ? Math.min(b.count, Math.max(0, Math.floor((now - b.from) / b.per))) : b.count;
        if (n > 0) { army.level = Math.min(zones.TURRET_MAX_LEVEL, (army.level ?? 1) + n); b.count -= n; b.from += n * b.per; changed = true; }
        if (b.count <= 0) game.builds = game.builds.filter((q) => q !== b);
        continue;
      }
      if (b.pool ? !b.done : now < b.until) continue; // (étape 342 : une armée de la production partagée : quand sa caserne l'a finie)
      const eco = game.economy[b.owner];
      if (!eco || game.eliminated.includes(b.owner)) { game.builds = game.builds.filter((q) => q !== b); continue; }
      if (b.pool && b.at !== undefined && !(game.towers ?? []).some((t) => t.id === b.at)) delete b.at; // (sa caserne détruite : elle sort près du centre)
      if (b.kind === 'army' && !b.pool && b.at !== undefined && !(game.towers ?? []).some((t) => t.id === b.at)) { game.builds = game.builds.filter((q) => q !== b); changed = true; continue; } // caserne détruite : perdue
      if (b.kind === 'army' && !this.#spawnArmy(game, b.owner, b.ref, now, b.at, b.dark)) continue; // pas de place : elle attend
      game.builds = game.builds.filter((q) => q !== b);
      changed = true;
      if (b.kind === 'exploit') {
        const rule = zones.EXPLOIT[game.resources[b.ref]?.[0]];
        if (rule && game.exploited[b.ref] === b.owner) { this.#settle(eco, now); eco.rates[rule.produces] += rule.rate; } // la production commence
      } else if (b.kind === 'tower' || b.kind === 'barracks') {
        const t = (game.towers ?? []).find((q) => q.id === b.ref);
        if (t) delete t.buildUntil;
      } else if (b.kind === 'upgrade') {
        this.#applyUpgrade(room, { id: b.owner }, b.ref, now);
      } else if (b.kind === 'antinuke') { // le bâtiment existe toujours ?
        const [k, id] = String(b.ref).split(':');
        if (k === 'center' ? game.zones[id] && !game.eliminated.includes(id) : (game.towers ?? []).some((t) => String(t.id) === id)) (game.antinukes ??= {})[b.ref] = 1;
      } else if (b.kind === 'center') { // (étape 448 : le centre reconstruit — niveau 0, sa zone de départ, tous ses PV)
        game.zones[b.owner] = [b.x, b.z];
        delete game.fallen?.[b.owner];
        eco.ccLevel = 1;
        game.hp.centers[b.owner] = zones.centerMaxHp(1);
        eco.zone = { radius: zones.ZONE_BASE_RADIUS, at: now, from: zones.ZONE_BASE_RADIUS, target: null, index: null };
        if (game.damageLog) delete game.damageLog[b.owner];
      } else if (b.kind === 'nuke') { // (étape 221 : la foudre radioactive est prête — étape 440 : celle de CE géant, s'il est encore là)
        const g = game.armies.find((a) => a.id === b.ref && a.kind === 'troll');
        if (g) g.bolt = true;
      }
    }
    if (this.#convoyStep(game, now)) changed = true; // (étape 144 : ouvriers arrivés à leur ressource, ou convois détruits)
    if (this.#deliverReady(game, now)) changed = true; // (étape 137 : soldats prêts récupérés dans la zone d'une caserne)
    if (this.#reserveStep(room, now)) changed = true; // (étape 170 : réserves des ressources ; une ressource épuisée explose)
    if (changed) this.#announceEconomy(room, now);
  }

  /** Fin des 3 s : la partie commence ; les centres de commandement apparaissent sur les points de départ. */
  #finishPlacement(room) {
    clearTimeout(room.placeTimer);
    room.placeTimer = null;
    const game = room.game;
    if (room.phase !== 'playing' || !game || game.placeFrom === undefined) return;
    // On ne garde que les joueurs encore présents
    for (const id of Object.keys(game.zones)) if (!room.players.has(id)) delete game.zones[id];
    for (const id of Object.keys(game.zones)) game.hp.centers[id] = zones.centerMaxHp(1); // points de vie des centres de commandement
    // Étape 121 : chacun commence avec une armée (infanterie d'un soldat), devant son centre
    if (zones.START_ARMY) { game.armies ??= []; for (const id of Object.keys(game.zones)) this.#spawnArmy(game, id, zones.START_ARMY, Date.now()); }
    if (this.messengers) { game.armies ??= []; for (const id of Object.keys(game.zones)) this.#spawnArmy(game, id, 'messenger', Date.now()); room.ecoDirty = true; } // (étape 285 : chacun commence avec son messager — envoyé tout de suite à chacun)
    // MODE TEST (étape 165, TEST_START dans reglages.js) : en plus des ressources abondantes, chaque joueur démarre avec son centre
    // de commandement au niveau maximum (sa zone et ses PV aussi) et une armée de chaque type devant lui (20 soldats)
    if (this.testPhase) { // (étape 267 : mode test — la partie commence directement dans cette phase)
      const k = zones.CYCLE_PHASES.findIndex((ph) => ph.id === this.testPhase);
      if (k >= 0) game.cycleFrom = game.startAt - zones.CYCLE_PHASES.slice(0, k).reduce((sum, ph) => sum + ph.ms, 0);
    }
    if (this.testStart && zones.TEST_MAX_START) { // (étape 367 : sinon, seulement les ressources — le centre au niveau 0)
      const now = Date.now();
      const top = Math.max(...Object.values(zones.CENTER_LEVEL_UP));
      for (const id of Object.keys(game.zones)) {
        const eco = game.economy[id];
        if (!eco) continue;
        eco.ccLevel = top;
        const R = zones.CENTER_ZONE_RADII[top];
        eco.zone = { radius: R, at: now, from: R, target: null, index: null };
        game.hp.centers[id] = zones.centerMaxHp(top);
        for (const kind of Object.keys(zones.ARMY_TYPES).filter((k) => !zones.ARMY_TYPES[k].convoy)) {
          if (!this.#spawnArmy(game, id, kind, now)) continue;
          const a = game.armies.at(-1);
          if (zones.recruitPrice(kind)) { a.men = 20; a.hp = a.maxHp = 20 * zones.unitHp(kind); }
        }
      }
      this.#announceEconomy(room, now);
    }
    for (const p of room.players.values()) {
      const v = fog.viewFor(game, p.id, Date.now());
      p.send({ type: 'zones_final', zones: v.zones, random: [], hp: v.hp, resources: game.resources, fog: v.fog });
    }
    this.log('placement terminé', room.code);
  }

  /** Termine la partie et ramène tout le monde au salon. */
  #finish(room, info) {
    clearTimeout(room.winnerTimer);
    room.winnerTimer = null;
    clearTimeout(room.placeTimer);
    room.placeTimer = null;
    clearTimeout(room.loadTimer); // (étape 182)
    room.loadTimer = null;
    const msg = { type: 'game_end', reason: info.reason };
    if (info.winner) {
      msg.winnerId = info.winner.id;
      msg.winnerName = room.game?.over?.winnerName ?? info.winner.name;
      if (room.game?.over?.winnerTeam) { msg.winnerTeam = room.game.over.winnerTeam; msg.winnerIds = room.game.over.winnerIds; } // (étape 180)
      msg.durationMs = Math.max(0, info.now - room.game.startAt);
    }
    room.phase = 'lobby';
    room.game = null;
    room.broadcast(msg);
    this.log('partie terminée', room.code, info.reason);
  }

  /** Le pas du moteur (appelé 20 fois par seconde) : combat, constructions, IA, brouillard, envois. */
  tick(now = Date.now()) {
    for (const room of this.rooms.values()) {
      if (room.phase === 'playing' && room.game?.pillage && !room.game.pause && !(room.game.loading && !room.game.loading.go)) for (const ev of pillage.step(room.game, now)) room.broadcast(ev); // (étape 665 : rien pendant le chargement) // (étape 659 : les mines)
      if (room.game?.pillage && room.game.dirty && now - (room.game.sentAt ?? 0) >= pillage.SEND_MS) { // (étape 653 : les tourelles, 10 fois par seconde au plus)
        room.game.dirty = false;
        room.game.sentAt = now;
        room.broadcast(pillage.armiesMessage(room.game, now));
      }
      if (room.phase === 'playing' && room.game?.hp && now - (room.game.lastCombat ?? 0) >= 200) this.combat(room, now); // combat : 5 pas par seconde
      if (room.phase === 'playing' && room.game?.hp && now - (room.game.lastFog ?? 0) >= 200) {
        room.game.lastFog = now;
        if (!this.cycle) room.game.noCycle = true;
        for (const e of Object.values(room.game.economy ?? {})) if (!ECO_GAME.has(e)) ECO_GAME.set(e, room.game); // (étape 262)
        if (!room.game.pause && !room.game.over && now >= room.game.startAt) { this.#buildStep(room, now); this.#darkStep(room, now); this.#allianceStep(room, now); } // constructions terminées ; étape 262 : l'Obscurité ; étape 285 : les alliances
        for (const bot of room.bots ?? []) bot.step(now); // les IA réfléchissent (chacune à son rythme)
        // les changements du pas : un seul envoi (étape 114) ; il vaut aussi pour le brouillard (étape 144 : la vue de chacun
        // vient d'être calculée et envoyée, inutile de la recalculer pour voir si elle a changé)
        if (room.ecoDirty) this.#flushEconomy(room, now);
        else this.#fogStep(room, now);
      }
      if (room.ecoDirty && room.game && !room.game.hp) this.#flushEconomy(room, now); // (avant la fin du placement)
    }
  }

  // ---------- Messages et utilitaires ----------

  welcome(room, player) {
    if (room.lastEco) delete room.lastEco[player.id]; // (reconnexion : le prochain état lui est envoyé en entier)
    const msg = {
      type: 'welcome',
      playerId: player.id,
      token: player.token,
      code: room.code,
      hostId: room.hostId,
      players: room.publicPlayers(),
      phase: room.phase,
      maxPlayers: room.def.maxPlayers,
      gameId: room.gameId,
      ...(room.def.colors && { colors: room.def.colors }), // (étape 743 : les couleurs que l'on peut choisir)
      ...(room.countdown && { countdown: { endsAt: room.countdown.endsAt, serverTime: Date.now() } }), // (étape 182 : compte à rebours en cours)
    };
    if (room.phase === 'playing' && room.game) {
      const now = Date.now();
      const { fog: _memory, damageLog: _log, acc: _acc, ...game } = room.game; // (la mémoire du brouillard et les comptes internes restent ici)
      const view = game.hp ? fog.viewFor(room.game, player.id, now) : null;
      if (view) { const { sig: _sig, ...v } = view; Object.assign(game, v, { explored: fog.exploredOf(room.game, player.id) }); }
      msg.game = { ...game, mines: room.game.hp ? this.#minesFor(room.game, player.id, now) : [], builds: view ? this.#buildsFor(room.game, player.id, view) : [], serverTime: now }; // ses mines (et celles qu'il détecte)
    }
    return msg;
  }

  /** Rend le pseudo unique dans le salon en ajoutant un suffixe (" 2", " 3"...). */
  #uniqueName(room, base, selfId) {
    const taken = new Set();
    for (const p of room.players.values()) {
      if (p.id !== selfId) taken.add(p.name.toLowerCase());
    }
    if (!taken.has(base.toLowerCase())) return base;

    for (let n = 2; ; n++) {
      const suffix = ' ' + n;
      const head = Array.from(base).slice(0, NAME_MAX - suffix.length).join('');
      const candidate = head + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  stats() {
    let players = 0;
    for (const room of this.rooms.values()) players += room.humans().length; // (sans les IA)
    return { rooms: this.rooms.size, players };
  }

  shutdown() {
    for (const room of this.rooms.values()) {
      clearTimeout(room.emptyTimer);
      clearTimeout(room.placeTimer);
      clearTimeout(room.winnerTimer);
      for (const p of room.players.values()) clearTimeout(p.graceTimer);
    }
    this.rooms.clear();
  }
}

export { RoomManager };
