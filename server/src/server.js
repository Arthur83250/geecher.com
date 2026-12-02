'use strict';

// Serveur de jeu : WebSocket sur 127.0.0.1:3000, derrière le proxy Apache (/ws).
// Étape 3 : lobby complet (salons, joueurs, hôte, reconnexion, lancement).
// Étape 6 : relais des positions des joueurs pendant la partie (messages `state` / `snapshot`).

const net = require('node:net');
const { WebSocketServer } = require('ws');
const { ERRORS, parseClientMessage } = require('./protocol');
const { RoomManager } = require('./rooms');

// ---------- Configuration (les variables d'environnement servent aux tests) ----------

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;
const PATH = '/ws';

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || 'https://geecher.com,https://www.geecher.com')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const MAX_MESSAGE_BYTES = 1024;
const MAX_CONNECTIONS = 200;
const MAX_CONNECTIONS_PER_IP = 8;
const JOIN_TIMEOUT_MS = 10000; // temps laissé pour créer ou rejoindre un salon
const HEARTBEAT_MS = 25000;
const RATE_LIMIT_PER_SECOND = 30;
const RATE_STRIKES_BEFORE_CLOSE = 5;

const log = (...args) => console.log(...args);

// MODE TEST (réglé dans abondance/reglages.js : TEST_START) : chaque joueur démarre avec cette quantité de tout ; null = normal.
const { TEST_START, TEST_PHASE, TEST_DARK_EVENT } = require('./abondance/reglages.js'); // (étape 267 : + la phase de départ, l'événement de l'Obscurité)

const manager = new RoomManager({
  maxRooms: Number(process.env.MAX_ROOMS) || 50,
  graceMs: Number(process.env.GRACE_MS) || 15000,
  emptyTtlMs: Number(process.env.EMPTY_TTL_MS) || 60000,
  testStart: TEST_START,
  testPhase: TEST_PHASE,
  testDarkEvent: TEST_DARK_EVENT,
  messengers: require('./abondance/reglages.js').MESSENGER.start, // (étape 285 : chacun commence avec son messager)
  cycle: true, // (étape 262 : l'Obscurité arrête la production, météorites et tonnerre du chaos)
  startCountdownMs: process.env.START_COUNTDOWN_MS !== undefined ? Number(process.env.START_COUNTDOWN_MS) : 5000, // étape 188 : 5 s de compte à rebours dans le salon
  waitLoading: process.env.WAIT_LOADING !== '0', // étape 182 : écran de chargement, la partie part quand tout le monde est prêt
  loadMinMs: 10000, // étape 188 : l'écran de chargement dure au moins 10 s
  log,
});

// ---------- Serveur WebSocket ----------

const wss = new WebSocketServer({
  host: HOST,
  port: PORT,
  path: PATH,
  maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: (info, done) => {
    if (!ALLOWED_ORIGINS.has(info.origin)) return done(false, 403, 'Forbidden');
    if (wss.clients.size >= MAX_CONNECTIONS) return done(false, 503, 'Busy');
    done(true);
  },
});

const connectionsByIp = new Map();
let warnedNoForwardedFor = false;

/** IP du visiteur, transmise par Apache. Null si l'en-tête est absent ou invalide. */
function clientIp(req) {
  const header = req.headers['x-forwarded-for'];
  if (typeof header !== 'string') return null;
  const first = header.split(',')[0].trim();
  return net.isIP(first) ? first : null;
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function sendError(ws, code) {
  send(ws, { type: 'error', code, message: ERRORS[code] ?? 'Erreur' });
}

/** Limite le nombre de messages par seconde. Renvoie true si le message peut être traité. */
function allowMessage(ws) {
  const rate = ws.rate;
  const now = Date.now();

  if (now - rate.windowStart >= 1000) {
    if (rate.count <= RATE_LIMIT_PER_SECOND) rate.strikes = 0; // la fenêtre précédente était correcte
    rate.windowStart = now;
    rate.count = 0;
  }

  rate.count++;
  if (rate.count <= RATE_LIMIT_PER_SECOND) return true;

  if (rate.count === RATE_LIMIT_PER_SECOND + 1) {
    rate.strikes++;
    sendError(ws, 'rate_limited');
    if (rate.strikes >= RATE_STRIKES_BEFORE_CLOSE) ws.close(1008, 'rate limit');
  }
  return false;
}

/** Résultat d'un create_room / join_room. */
function enter(ws, result) {
  if (!result.ok) return sendError(ws, result.code);

  ws.ctx = { room: result.room, player: result.player };
  clearTimeout(ws.joinTimer);
  result.player.send(manager.welcome(result.room, result.player));
}

function dispatch(ws, msg) {
  const ctx = ws.ctx;

  if (msg.type === 'stats') { // (étape 458 : la page d'accueil — joueurs connectés (sans les IA), salons ouverts)
    let players = 0;
    for (const room of manager.rooms.values()) for (const p of room.players.values()) if (!p.bot && p.connected) players++;
    return send(ws, { type: 'stats', players, rooms: manager.rooms.size });
  }

  if (msg.type === 'create_room') {
    if (ctx) return sendError(ws, 'already_in_room');
    return enter(ws, manager.createRoom(ws, msg.name, msg.game));
  }

  if (msg.type === 'join_room') {
    if (ctx) return sendError(ws, 'already_in_room');
    return enter(ws, manager.joinRoom(ws, msg.code, msg.name, msg.token, msg.game));
  }

  if (!ctx) return sendError(ws, 'not_in_room');
  const { room, player } = ctx;

  let result;
  switch (msg.type) {
    case 'set_name':
      result = manager.setName(room, player, msg.name);
      break;
    case 'start_game':
      result = manager.startGame(room, player);
      break;
    case 'set_slot':
      result = manager.setSlot(room, player, msg);
      break;
    case 'set_team':
      result = manager.setTeam(room, player, msg);
      break;
    case 'train': // étape 386 : commander des soldats à une caserne
      result = manager.train(room, player, msg);
      break;
    case 'set_color': // étape 384 : la couleur, choisie dans le salon
      result = manager.setColor(room, player, msg);
      break;
    case 'loaded':
      result = manager.loaded(room, player);
      break;
    case 'end_game':
      result = manager.endGame(room, player);
      break;
    case 'state':
      manager.setState(room, player, msg); // refus silencieux : pas d'erreur renvoyée
      return;
    case 'place':
      result = manager.placeZone(room, player, msg);
      break;
    case 'exploit':
      result = manager.exploit(room, player, msg);
      break;
    case 'stop_exploit':
      result = manager.stopExploit(room, player, msg);
      break;
    case 'sell':
      result = manager.sell(room, player, msg);
      break;
    case 'sabotage':
      result = manager.sabotage(room, player, msg);
      break;
    case 'turret_level':
      result = manager.turretLevel(room, player, msg);
      break;
    case 'buy_worker':
      result = manager.buyWorker(room, player, msg);
      break;
    case 'move_army':
      result = manager.moveArmy(room, player, msg);
      break;
    case 'move_barracks': // (étape 162)
      result = manager.moveBarracks(room, player, msg);
      break;
    case 'repair':
      result = manager.repair(room, player, msg);
      break;
    case 'add_antinukes':
      result = manager.addAntinukes(room, player, msg);
      break;
    case 'quake':
      result = manager.quake(room, player, msg);
      break;
    case 'launch_nuke':
      result = manager.launchNuke(room, player, msg);
      break;
    case 'prepare_bolt': // (étape 221 : depuis le géant irradié)
      result = manager.prepareBolt(room, player, msg);
      break;
    case 'bury_mine': // (étape 234)
      result = manager.buryMine(room, player, msg);
      break;
    case 'unbury_mine':
      result = manager.unburyMine(room, player, msg);
      break;
    case 'place_mine':
      result = manager.placeMine(room, player, msg);
      break;
    case 'build_tower':
      result = manager.buildTower(room, player, msg);
      break;
    case 'rebuild_center': // (étape 448)
      result = manager.rebuildCenter(room, player, msg);
      break;
    case 'hero_shield': // (étape 449 : le bouclier de Valérion)
      result = manager.heroShield(room, player, msg);
      break;
    case 'hero_ancient': // (étape 462 : la tourelle ancienne d'Atlasien)
      result = manager.heroAncient(room, player);
      break;
    case 'hero_storm': // (étape 474 : l'éclair de Childéric)
      result = manager.heroStorm(room, player, msg);
      break;
    case 'hero_invis': // (étape 480 : l'invisibilité d'Akhenor)
      result = manager.heroInvis(room, player, msg);
      break;
    case 'hero_blaze': // (étape 489 : la déflagration de Kleomène)
      result = manager.heroBlaze(room, player, msg);
      break;
    case 'hero_eye': // (étape 496 : l'œil de la nuit de Néoptis)
      result = manager.heroEye(room, player);
      break;
    case 'build_barracks':
      result = manager.buildBarracks(room, player, msg);
      break;
    case 'cancel_repair':
      result = manager.cancelRepair(room, player, msg);
      break;
    case 'pause':
      result = manager.pause(room, player);
      break;
    case 'resume':
      result = manager.resume(room, player);
      break;
    case 'upgrade':
      result = manager.upgrade(room, player, msg);
      break;
    case 'close_game':
      result = manager.closeGame(room, player);
      break;
    case 'attack':
      result = manager.attack(room, player, msg);
      break;
    case 'recruit':
      result = manager.recruit(room, player, msg);
      break;
    case 'build_army':
      result = manager.buildArmy(room, player, Date.now(), msg);
      break;
    case 'ally_request': // (étape 285)
      result = manager.allyRequest(room, player, msg);
      break;
    case 'ally_answer':
      result = manager.allyAnswer(room, player, msg);
      break;
    case 'kick_dropped': // (étape 259)
      result = manager.kickDropped(room, player, msg);
      break;
    case 'client_log': { // (étape 325 : diagnostic de l'affichage 3D d'un joueur — journal du serveur, 20 par connexion au plus)
      ws.clientLogs = (ws.clientLogs ?? 0) + 1;
      if (ws.clientLogs <= 20) log('client', room.code, JSON.stringify(String(player.name ?? player.id).slice(0, 40)), String(msg.kind ?? '?').slice(0, 30), String(msg.detail ?? '').slice(0, 900));
      return;
    }
    case 'chat': // (étape 251)
      result = manager.chat(room, player, msg);
      break;
    case 'cheat': // (étape 376 : la console de développement — touche F4)
      result = manager.cheat(room, player, msg);
      break;
    case 'leave':
      ws.ctx = null; // on détache la socket avant, pour ne pas lancer la période de grâce
      manager.leave(room, player);
      ws.close(1000, 'leave');
      return;
    default:
      return sendError(ws, 'bad_message');
  }

  if (!result.ok && !result.silent) sendError(ws, result.code); // `silent` : refus normal, inutile d'afficher un message
}

wss.on('connection', (ws, req) => {
  const ip = clientIp(req);
  if (ip) {
    const count = (connectionsByIp.get(ip) ?? 0) + 1;
    if (count > MAX_CONNECTIONS_PER_IP) {
      ws.close(1013, 'too many connections');
      return;
    }
    connectionsByIp.set(ip, count);
  } else if (!warnedNoForwardedFor) {
    warnedNoForwardedFor = true;
    log('Attention : pas d\'en-tête X-Forwarded-For, la limite par IP est désactivée');
  }

  ws.ctx = null;
  ws.isAlive = true;
  ws.rate = { windowStart: Date.now(), count: 0, strikes: 0 };
  ws.joinTimer = setTimeout(() => {
    if (!ws.ctx) ws.close(4001, 'join timeout');
  }, JOIN_TIMEOUT_MS);

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data, isBinary) => {
    if (!allowMessage(ws)) return;

    const parsed = parseClientMessage(data, isBinary);
    if (!parsed.ok) return sendError(ws, 'bad_message');

    try {
      dispatch(ws, parsed.msg);
    } catch (err) {
      console.error('Erreur de traitement :', err);
      sendError(ws, 'bad_message');
    }
  });

  ws.on('close', () => {
    clearTimeout(ws.joinTimer);

    if (ip) {
      const left = (connectionsByIp.get(ip) ?? 1) - 1;
      if (left <= 0) connectionsByIp.delete(ip);
      else connectionsByIp.set(ip, left);
    }

    if (ws.ctx) {
      const { room, player } = ws.ctx;
      ws.ctx = null;
      manager.handleDisconnect(room, player, ws);
    }
  });

  ws.on('error', (err) => console.error('Erreur socket :', err.message));
});

// Coupe les connexions mortes et empêche Apache de fermer les sockets inactives
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

const tickTimer = setInterval(() => manager.tick(), 50); // 20 envois de positions par seconde

const statsTimer = setInterval(() => {
  log('stats', JSON.stringify({ ...manager.stats(), connexions: wss.clients.size }));
}, 5 * 60 * 1000);

wss.on('listening', () => {
  log(`Serveur de jeu en écoute sur ws://${HOST}:${PORT}${PATH}`);
});

function shutdown(signal) {
  log(`Arrêt demandé (${signal})`);
  clearInterval(heartbeat);
  clearInterval(statsTimer);
  clearInterval(tickTimer);
  manager.shutdown();
  for (const ws of wss.clients) ws.close(1001, 'server restart');
  wss.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
