'use strict';

// Serveur de jeu : WebSocket sur 127.0.0.1:3000, derrière le proxy Apache (/ws).
// Étape 3 : lobby complet (salons, joueurs, hôte, reconnexion, lancement).

const net = require('node:net');
const { WebSocketServer } = require('ws');
const { parseClientMessage } = require('./engine/protocol.js'); // (étape 650 : le moteur partagé — modules ES)
const { RoomManager } = require('./engine/rooms.js');
const { createDispatcher, sendError } = require('./engine/dispatch.js');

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
const { TEST_START, TEST_PHASE, TEST_DARK_EVENT } = require('./biomes/abondance/reglages.js'); // (étape 267 : + la phase de départ, l'événement de l'Obscurité)

const manager = new RoomManager({
  maxRooms: Number(process.env.MAX_ROOMS) || 50,
  graceMs: Number(process.env.GRACE_MS) || 15000,
  emptyTtlMs: Number(process.env.EMPTY_TTL_MS) || 60000,
  testStart: TEST_START,
  testPhase: TEST_PHASE,
  testDarkEvent: TEST_DARK_EVENT,
  messengers: require('./biomes/abondance/reglages.js').MESSENGER.start, // (étape 285 : chacun commence avec son messager)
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

const dispatch = createDispatcher(manager, { // (étape 650 : l'aiguillage des messages — engine/dispatch.js, partagé avec la partie solo)
  log,
  stats: () => { // (étape 458 : la page d'accueil — joueurs connectés (sans les IA), salons ouverts)
    // (salons ouverts : ceux où il reste au moins un humain — pas les salons vides en attente de suppression)
    let players = 0, rooms = 0;
    for (const room of manager.rooms.values()) {
      const humans = [...room.players.values()].filter((p) => !p.bot);
      players += humans.filter((p) => p.connected).length;
      if (humans.length > 0) rooms++;
    }
    return { players, rooms };
  },
  onEnter: (ws) => clearTimeout(ws.joinTimer),
});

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
