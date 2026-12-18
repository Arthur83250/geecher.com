// Page du salon : connexion, liste des joueurs en direct, pseudo, lancement, reconnexion.
// Tout texte venant du réseau est affiché avec textContent, jamais en HTML brut.

import { Net } from './net.js';
import { SoloNet } from './solo-net.js'; // (étape 650 : la partie solo, sans serveur)
import { installAudioUnlock, stopMusic } from './sound.js';
import { createSoundSettings } from './sound-settings.js'; // (étape 253 : réglages du son)
import { PLAYABLE_TEAMS as TEAMS } from './biomes/abondance/reglages.js'; /* (étape 487 : seulement les Dieux-rois jouables) */ // (étape 180 : les équipes, des Dieu-rois)
import { createLoadingScreen, portraitImage } from './games/guerre-des-dieux-rois/loading-screen.js'; // (étape 182 : écran de chargement)
import { DIEU_ROIS, DIEU_ROIS_LORE, DIEU_ROIS_PITCH } from './biomes/abondance/dieu-rois.js'; // (étape 192 : aperçu des équipes dans le salon)
import { GAME_LOADERS } from './games/registry.js';
import { colorFor, PLAYER_COLORS } from './games/shared/palette.js';

installAudioUnlock(); // (étape 175 : le premier clic dans le salon autorise le son du jeu)
{ const bar = document.querySelector('#game-view .game-actions'); if (bar) createSoundSettings(bar); } // (étape 253 : roue crantée, après « Quitter le salon »)

const byId = (id) => document.getElementById(id);

const salon = byId('salon');
const roomCode = salon.dataset.roomCode;
const gameId = salon.dataset.game;
const BASE = salon.dataset.base || `/${gameId}`; // (étape 650 : la page du jeu, /<biome>/<jeu>)
// Étape 650 : partie SOLO — le moteur tourne dans le navigateur (SoloNet) ; pas de salon sur le serveur, pas de lien à partager
const SOLO = salon.dataset.solo === '1';
// Étape 115 : la Guerre des Dieux-Rois se joue sur 6 places ; l'hôte peut mettre une IA dans une place libre
const SLOTTED = gameId === 'guerre-des-dieux-rois' || gameId === 'le-grand-pillage'; // salon à 6 places : couleurs, IA (étape 652 : aussi Le Grand Pillage)
const HEROES = gameId === 'guerre-des-dieux-rois'; // les Dieux-rois (équipes, portrait) : seulement la Guerre
const DEEP = gameId === 'le-grand-pillage'; // (étape 760 : Tourelle shoot — les couleurs assombries, comme en jeu)
const BOTS = gameId !== 'le-grand-pillage'; // (étape 655 : Le Grand Pillage — pas d'IA dans le salon : le jeu a ses niveaux)
// Étape 665 : l'écran de chargement de chaque jeu (la Guerre : celui par défaut)
const LOADING_OPTIONS = {
  'le-grand-pillage': { title: 'Tourelle shoot', subtitle: 'Tenez bon face aux vagues ennemies', background: '/assets/img/abondance/tourelle-shoot/chargement.jpg?v=1', portraits: false, versus: false, roster: false }, // (étape 729 : sans les joueurs)
};
const BOT_LABELS = { easy: 'IA facile', normal: 'IA normale', hard: 'IA difficile' };

const els = {
  status: byId('status'),
  message: byId('message'),
  joinPanel: byId('join-panel'),
  joinForm: byId('join-form'),
  joinName: byId('join-name'),
  joinButton: byId('join-button'),
  lobby: byId('lobby'),
  link: byId('share-link'),
  copy: byId('copy-link'),
  result: byId('result'),
  count: byId('player-count'),
  players: byId('players'),
  renameForm: byId('rename-form'),
  renameInput: byId('rename-input'),
  start: byId('start'),
  waiting: byId('waiting'),
  leave: byId('leave'),
  game: byId('game'),
  countdown: byId('countdown'),
  endGame: byId('end-game'),
  gameView: byId('game-view'),
  gameStage: byId('game-stage'),
  gameEnd: byId('game-end'),
  gameExit: byId('game-exit'),
  gameExitMenu: byId('game-exit-menu'),
  gameExitCancel: byId('game-exit-cancel'),
};

// ---------- Stockage (le token de reconnexion reste dans l'onglet) ----------

const TOKEN_KEY = 'geecher:room:' + roomCode;

const store = { // (en solo, rien à retenir : la partie meurt avec la page)
  getToken() { if (SOLO) return null; try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } },
  setToken(token) { if (SOLO) return; try { sessionStorage.setItem(TOKEN_KEY, token); } catch { /* indisponible */ } },
  clearToken() { if (SOLO) return; try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* indisponible */ } },
  getName() { try { return localStorage.getItem('geecher:name') ?? ''; } catch { return ''; } },
  setName(name) { try { localStorage.setItem('geecher:name', name); } catch { /* indisponible */ } },
};

// ---------- État ----------

const state = {
  me: null, // identifiant de mon joueur
  token: store.getToken(),
  hostId: null,
  phase: 'lobby',
  maxPlayers: 4,
  colors: null, // (étape 743 : les couleurs que l'on peut choisir dans ce jeu — indices de PLAYER_COLORS ; null : toutes)
  players: [],
  spawns: {}, // identifiant du joueur -> numéro de point de départ (1 à 4)
  exploited: {}, // indice de ressource -> joueur qui l'exploite
  armies: [], // [{ id, owner, x, z }]
  hp: null, // points de vie : { centers: { idJoueur: pv }, exploits: { indice: pv } }
  eliminated: [], // joueurs éliminés
  over: null, // fin de partie (Abondance) : { winnerId, winnerName, durationMs, closeAt }
  economy: {}, // identifiant du joueur -> { workers, wood, rate, at } (`at` : heure du serveur)
  offset: 0, // écart entre l'horloge du serveur et la mienne (ms)
  resources: [], // ressources de la carte : [[type, x, z], ...]
  placement: null, // placement sur la carte (jeux concernés) : { radius, zones, endLocal, durationMs }
  result: '', // résultat de la dernière partie, affiché dans le salon
};

let countdownTimer = null;
// Étape 182 : compte à rebours du salon (avant le lancement) et écran de chargement (entre le salon et la partie)
let lobbyCountdownEnd = null, lobbyCountdownTimer = null, lobbyCountdownEl = null;
let loadingScreen = null, loadingActive = false, loadingGo = false, loadedSent = false;
const loading = () => (loadingScreen ??= createLoadingScreen(LOADING_OPTIONS[gameId])); // (étape 665 : l'écran de chaque jeu)
let startAtLocal = 0; // heure de départ, convertie sur l'horloge de cet ordinateur
let gameHandle = null; // la scène 3D, une fois chargée
let gameToken = 0; // sert à ignorer un chargement devenu inutile (partie déjà terminée)
let view3d = false; // la vue 3D plein écran est affichée

// ---------- Affichage ----------

function setStatus(text) {
  els.status.textContent = text;
  els.status.hidden = text === '';
}

function setMessage(text) {
  els.message.textContent = text;
  els.message.hidden = text === '';
}

function render() {
  const joined = state.me !== null;
  { // Étape 385 : ma couleur donne le ton du salon (textes et encadrés dorés -> ma couleur)
    const me = state.players.find((p) => p.id === state.me);
    document.documentElement.style.setProperty('--me', me ? playerColor(me) : '#f3d27a');
  }
  const playing = state.phase === 'playing';
  const isHost = joined && state.me === state.hostId;

  salon.hidden = view3d; // la vue 3D prend tout l'écran
  els.gameView.hidden = !view3d;
  els.joinPanel.hidden = joined || els.joinPanel.dataset.visible !== 'true';
  els.lobby.hidden = !joined || playing;
  els.game.hidden = !joined || !playing; // repli sans 3D (WebGL indisponible)

  els.result.textContent = state.result;
  els.result.hidden = state.result === '';

  els.count.textContent = `(${state.players.length}/${state.maxPlayers})`;

  if (SLOTTED) { renderSlots(isHost); renderTeamPreview(false); /* (étape 457 : plus d'aperçu « Dieux-rois » à droite du salon) */ renderMePanel(HEROES && joined && !playing && !view3d); }
  else els.players.replaceChildren(
    ...state.players.map((p) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = p.name;
      li.append(name);

      const tags = [];
      if (p.id === state.me) tags.push('toi');
      if (p.id === state.hostId) tags.push('hôte');
      if (!p.connected) tags.push('hors ligne');
      for (const text of tags) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = text;
        li.append(tag);
      }
      if (!p.connected) li.classList.add('offline');
      return li;
    }),
  );

  syncRoster();

  els.start.hidden = !isHost;
  els.start.textContent = lobbyCountdownEnd !== null ? 'Annuler le lancement' : 'Lancer la partie'; // (étape 182)
  if (SLOTTED) { // au moins un adversaire (joueur ou IA)
    // (étape 285 : chacun pour soi — un Dieu-roi par joueur)
    const alone = (HEROES || !SOLO) && state.players.length < 2; // (étape 652 : le Grand Pillage se joue seul — en solo ; étape 665 : en multijoueur, au moins deux joueurs)
    els.start.disabled = alone && lobbyCountdownEnd === null; // (pendant le compte à rebours : annuler)
    els.start.title = !alone ? '' : HEROES ? 'Ajoute une IA dans une place libre, ou attends un autre joueur' : 'Attends qu’un autre joueur rejoigne la partie';
  }
  els.waiting.hidden = isHost;
  els.endGame.hidden = !isHost;

  const me =state.players.find((p) => p.id === state.me);
  if (me && document.activeElement !== els.renameInput) els.renameInput.value = me.name;
}

function showJoinPanel() {
  els.joinPanel.dataset.visible = 'true';
  els.joinButton.disabled = false;
  els.joinName.value = els.joinName.value || store.getName();
  render();
}

function hideJoinPanel() {
  els.joinPanel.dataset.visible = 'false';
}

/** Transmet le compte à rebours à la scène 3D (ou lui dit de démarrer s'il est terminé). */
function syncGame() {
  if (!gameHandle) return;
  const remaining = startAtLocal - Date.now();
  if (remaining > 0) gameHandle.setCountdown(Math.ceil(remaining / 1000));
  else gameHandle.begin();
}

/** Transmet à la scène le placement des joueurs (zones choisies, fin du délai). */
function syncEconomy() {
  gameHandle?.setEconomy?.({ exploited: state.exploited, economy: state.economy, armies: state.armies, towers: state.towers, mines: state.mines, nukes: state.nukes, irradiated: state.irradiated, antinukes: state.antinukes, sabotaged: state.sabotaged, captures: state.captures ?? {}, fallen: state.fallen ?? [], hp: state.hp, eliminated: state.eliminated, repairs: state.repairs, zones: state.zones, fog: state.fog, explored: state.explored, builds: state.builds, depleted: state.depleted, exhausted: state.exhausted ?? {}, reserves: state.reserves, boulders: state.boulders, rocks: state.rocks, decor: state.decor ?? null, cycleFrom: state.cycleFrom, darkEvent: state.darkEvent ?? null, relics: state.relics ?? [], alliances: state.alliances ?? {}, allyRequests: state.allyRequests ?? [], allyCooldowns: state.allyCooldowns ?? {}, shields: state.shields ?? {}, blazes: state.blazes ?? [], threat: !!state.threat, me: state.me, offset: state.offset }); // (étape 449 : les boucliers de Valérion)
}

function syncPlacement() {
  gameHandle?.setResources?.(state.resources);
  syncEconomy();
  const p = state.placement;
  if (p) gameHandle?.setPlacement?.({ ...p, me: state.me });
  if (state.over) gameHandle?.onEvent?.({ type: 'game_over', ...state.over }); // reconnexion pendant l'encadré final
  if (state.pause) gameHandle?.setPause?.({ ...state.pause, offset: state.offset }); // reconnexion pendant une pause
  gameHandle?.setDropped?.(state.dropped ?? [], state.offset); // (étape 259)
}

/** Donne à la scène 3D la liste des joueurs (pour la liste à droite et les capsules). */
function syncRoster() {
  gameHandle?.setPlayers({ players: state.players, me: state.me, hostId: state.hostId, spawns: state.spawns });
}

/**
 * Écart d'horloge avec le serveur (étape 144) : un message retardé par le réseau (ou par un serveur occupé) donnerait un écart
 * trop petit et ferait sauter les armées en marche. On garde le meilleur des derniers échantillons (le message arrivé le plus
 * vite), ce qui reste stable d'un message à l'autre.
 */
const offsetSamples = [];
function clockOffset(serverTime, reset = false) {
  if (reset) offsetSamples.length = 0;
  offsetSamples.push(serverTime - Date.now());
  if (offsetSamples.length > 40) offsetSamples.shift();
  return Math.max(...offsetSamples);
}

/** Étape 182 : le grand compte à rebours du salon (10 s), avec ses ondes ; à zéro, le chargement (étape 260 : sans « C'est parti ! »). */
function showLobbyCountdown(endLocal) {
  lobbyCountdownEnd = endLocal;
  if (!lobbyCountdownEl) {
    lobbyCountdownEl = document.createElement('div');
    lobbyCountdownEl.className = 'lobby-countdown';
    lobbyCountdownEl.innerHTML = '<div class="dn-countdown"><div class="dn-countdown-label">La partie commence dans</div><div class="dn-countdown-rings"><i></i><i></i><i></i></div><div class="dn-countdown-num"></div></div><button type="button" class="lobby-countdown-cancel">Annuler le lancement</button>';
    lobbyCountdownEl.querySelector('button').addEventListener('click', () => net.send('start_game')); // (l'hôte : relancer = annuler)
    document.body.append(lobbyCountdownEl);
  }
  lobbyCountdownEl.querySelector('button').hidden = state.hostId !== state.me;
  document.getElementById('lobby')?.setAttribute('inert', ''); // (étape 184 : le salon est figé : ni clic ni clavier, sauf « Annuler »)
  const box = lobbyCountdownEl.firstChild, num = box.querySelector('.dn-countdown-num'), rings = box.querySelector('.dn-countdown-rings');
  const label = box.querySelector('.dn-countdown-label');
  lobbyCountdownEl.hidden = false;
  box.classList.remove('is-go', 'is-gone', 'is-last');
  label.textContent = 'La partie commence dans';
  let shown = null;
  const beat = () => { for (const el of [num, rings]) { el.classList.remove('is-beat'); void el.offsetWidth; el.classList.add('is-beat'); } };
  clearInterval(lobbyCountdownTimer);
  const tick = () => {
    const left = lobbyCountdownEnd - Date.now();
    if (left > 0) {
      const sec = Math.ceil(left / 1000);
      if (sec !== shown) { shown = sec; num.textContent = String(sec); box.classList.toggle('is-last', sec <= 3); beat(); }
    } else if (shown !== 0) {
      shown = 0;
      num.textContent = '0'; // (étape 260 : plus de « C'est parti ! » — de 0, on passe directement à l'écran de chargement)
      beat();
    }
  };
  tick();
  lobbyCountdownTimer = setInterval(tick, 100);
  render();
}

function hideLobbyCountdown() {
  clearInterval(lobbyCountdownTimer);
  lobbyCountdownTimer = null;
  lobbyCountdownEnd = null;
  if (lobbyCountdownEl) lobbyCountdownEl.hidden = true;
  document.getElementById('lobby')?.removeAttribute('inert');
}

/** Étape 182 : l'écran de chargement (jeux à places), au lancement ou après une reconnexion pendant le chargement. */
function showLoading(game) {
  if (!SLOTTED || !game?.loading) return;
  hideLobbyCountdown();
  loadingActive = true;
  loadingGo = false;
  loadedSent = false;
  loading().show({ players: state.players, me: state.me, spawns: game.spawns ?? state.spawns ?? {}, ready: game.loading.ready ?? [] });
  loading().setProgress(0.15);
}

function sendLoaded() {
  if (!loadingActive || loadedSent) return;
  loadedSent = true;
  loading().setProgress(1);
  // (deux images dessinées d'abord : la scène est vraiment prête)
  requestAnimationFrame(() => requestAnimationFrame(() => net.send('loaded')));
}

function hideLoading(fade = true) {
  loadingActive = false;
  loadingScreen?.hide(fade);
}

function startCountdown(game) {
  state.spawns = game.spawns ?? {};
  const offset = clockOffset(game.serverTime, true); // écart entre l'horloge du serveur et la mienne
  state.offset = offset;
  state.exploited = game.exploited ?? {};
  state.economy = game.economy ?? {};
  state.armies = game.armies ?? [];
  state.towers = game.towers ?? [];
  state.mines = game.mines ?? [];
  state.nukes = game.nukes ?? [];
  state.irradiated = game.irradiated ?? [];
  state.antinukes = game.antinukes ?? {};
  state.shields = game.shields ?? {}; // (étape 449)
  state.blazes = game.blazes ?? []; // (étape 489 : les brasiers de Kleomène)
  state.sabotaged = game.sabotaged ?? {};
  state.captures = game.captures ?? {}; // (étape 381 : les détournements en cours)
  state.fallen = game.fallen ?? []; // (étape 383 : les centres détruits de joueurs encore en jeu)
  state.boulders = game.boulders ?? null; // (étape 196)
  state.rocks = game.rocks ?? null; // (étape 201)
  state.decor = game.decor ?? null; // (étape 281 : la statue, les ruines)
  state.depleted = game.depleted ?? []; // (étape 170 : ressources épuisées, réserves entamées)
  state.exhausted = game.exhausted ?? {}; // (étape 335 : exploitations épuisées, à l'arrêt — elles n'étaient pas transmises au jeu)
  state.reserves = game.reserves && !Array.isArray(game.reserves) ? game.reserves : {};
  state.hp = game.hp ?? null;
  state.eliminated = game.eliminated ?? [];
  state.repairs = game.repairs ?? {};
  state.builds = game.builds ?? [];     // constructions en cours (étape 106)
  state.zones = game.zones ?? {};       // brouillard de guerre : les centres que je connais
  state.fog = !!game.fog;
  state.explored = game.explored ?? null; // reconnexion : ma carte déjà explorée
  state.pause = game.pause ?? null;
  state.dropped = Object.entries(game.dropped ?? {}).map(([id, d]) => ({ id, name: d.name, at: d.at, kickAt: d.at + 60000 })); // (étape 259 : joueurs déconnectés)
  state.over = game.over ? { ...game.over, serverTime: game.serverTime } : null;
  startAtLocal = game.startAt - offset;
  state.resources = game.resources ?? [];
  state.placement = game.placeFrom === undefined ? null : {
    radius: game.radius,
    zones: { ...(game.zones ?? {}) },
    endLocal: startAtLocal,
    durationMs: game.startAt - game.placeFrom,
  };
  clearInterval(countdownTimer);

  const tick = () => {
    const remaining = startAtLocal - Date.now();
    els.countdown.textContent = remaining > 0
      ? 'Départ dans ' + Math.ceil(remaining / 1000) + (state.placement ? ' s' : '…')
      : 'Partie en cours.';
    syncGame();
    if (remaining <= 0 && loadingActive && loadingGo) hideLoading(); // (étape 182 : la partie commence)
    if (remaining <= 0) clearInterval(countdownTimer);
  };
  tick();
  countdownTimer = setInterval(tick, 100);
}

function stopCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = null;
}

// Étape 325 : une erreur JavaScript pendant une partie est signalée au serveur (pour comprendre les écrans blancs ; 10 au plus)
let jsErrors = 0;
window.addEventListener('error', (e) => {
  if (!view3d || ++jsErrors > 10) return;
  try { net.send('client_log', { kind: 'js_error', detail: `${e.message} @ ${(e.filename ?? '').split('/').pop()}:${e.lineno}:${e.colno} | ${navigator.userAgent}` }); } catch { /* rien */ }
});

/** Charge la scène 3D pendant le compte à rebours. En cas d'échec, on reste sur l'écran sans 3D. */
async function enterGame(game) {
  if (view3d) return; // déjà affichée (par exemple après une reconnexion)
  const token = ++gameToken;
  view3d = true;
  render();

  try {
    // Étape 325 : sans WebGL 2, la 3D ne peut pas s'afficher — on le dit clairement (et on le signale au serveur)
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) {
      net.send('client_log', { kind: 'no_webgl2', detail: navigator.userAgent });
      throw new Error("ton navigateur n'arrive pas à afficher la 3D (WebGL 2 indisponible). Active l'accélération matérielle dans les réglages de ton navigateur, mets-le à jour (ainsi que les pilotes de ta carte graphique), puis recharge la page.");
    }
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    const { createGame } = await GAME_LOADERS[gameId]();
    if (token !== gameToken) return; // la partie s'est terminée pendant le chargement
    if (loadingActive) loading().setProgress(0.45); // (étape 182 : le code du jeu est arrivé, la scène se construit)

    const spawn = game.spawns?.[state.me] ?? 1;
    const handle = await createGame({
      container: els.gameStage,
      spawn,
      game, // (étape 652 : l'état de départ — Le Grand Pillage y lit la graine de sa carte et les armées)
      onClientLog: (kind, detail) => net.send('client_log', { kind, detail }), // (étape 325 : diagnostic de l'affichage 3D)
      onPlace: (x, z) => net.send('place', { x, z }), // ma zone de départ (jeux avec placement)
      onExploit: (index) => net.send('exploit', { index }), // exploiter une ressource (clic droit)
      onStopExploit: (index) => net.send('stop_exploit', { index }),
      onBuyWorker: (qty = 1) => net.send('buy_worker', { qty }),
      onBuildArmy: (kind = 'infantry', barracks = undefined) => net.send('build_army', { kind, ...(barracks !== undefined && { barracks }) }), // type d'armée, dans une caserne (étape 133)
      onDrive: (x, z, aim, boost = false) => net.send('drive', { x, z, aim, ...(boost && { boost: true }) }), // (étape 653 : Le Grand Pillage — ma tourelle ; étape 662 : en boost)
      onNextLevel: () => net.send('next_level'), // (étape 671 : Tourelle shoot — l'hôte lance le niveau suivant)
      onGiveGears: (to, amount) => net.send('give_gears', { to, amount }), // (étape 778 : Tourelle shoot — un don de roues crantées, entre deux niveaux)
      onUpgradeStat: (stat) => net.send('upgrade_stat', { stat }), // (étape 669 : Tourelle shoot — une capacité passive, contre des roues crantées)
      onUsePower: (power) => net.send('use_power', { power }), // (étape 730 : Tourelle shoot — un bouclier, un éclair)
      onFire: (aim, dist, gatling) => net.send('fire', { aim, dist, ...(gatling && { gatling: true }) }), // (étape 756 : le mitraillage, un tir à part) // (étape 656 : droit devant les canons, sur le cercle de visée)
      onMoveArmy: (id, x, z, opts = {}) => net.send('move_army', { id, x, z, ...(opts.group && { group: true }) }), // (étape 161 : en groupe, les chemins convergent)
      onMoveBarracks: (id, x, z) => net.send('move_barracks', { id, x, z }), // (étape 162 : la caserne marche)
      onRecruit: (id, qty) => net.send('recruit', { id, qty }),
      onTrain: (barracks, kind, qty) => net.send('train', { barracks, kind, qty }), // (étape 386 : des soldats commandés à une caserne)
      onAttack: (id, target, at) => net.send('attack', { id, target, ...(at && { at }) }), // (étape 610 : at — l'endroit connu de la cible)
      onCloseGame: () => net.send('close_game'),
      onRetry: () => net.send('retry_game'), // (étape 664 : Le Grand Pillage — « Réessayer »)
      onUpgrade: (id) => net.send('upgrade', { id }),
      onRepair: (target) => net.send('repair', { target }),
      onCancelRepair: (target) => net.send('cancel_repair', { target }), // annuler la réparation en cours
      onBuildTower: (x, z) => net.send('build_tower', { x, z }), // poser une tour d'influence
      onRebuildCenter: (x, z) => net.send('rebuild_center', { x, z }),
      onHeroShield: (target) => net.send('hero_shield', { target }), // (étape 449 : le bouclier de Valérion)
      onHeroAncient: () => net.send('hero_ancient', {}), // (étape 462 : la tourelle ancienne d'Atlasien)
      onHeroInvis: (target) => net.send('hero_invis', { target }), // (étape 480 : l'invisibilité d'Akhenor)
      onHeroBlaze: (x, z) => net.send('hero_blaze', { x, z }), // (étape 489 : la déflagration de Kleomène)
      onHeroEye: () => net.send('hero_eye', {}), // (étape 496 : l'œil de la nuit de Néoptis)
      onHeroStorm: () => net.send('hero_storm', {}), // (étape 474 ; étape 476 : l'orage de Childéric, dans sa zone) // (étape 448 : reconstruire son centre de commandement)
      onBuildBarracks: (x, z, dark = false) => net.send('build_barracks', { x, z, ...(dark && { dark: true }) }), // poser une caserne (étape 133 ; étape 272 : obscure)
      onSabotage: (id) => net.send('sabotage', { id }),                  // capacité « Sabotage » des saboteurs
      onTurretLevel: (id) => net.send('turret_level', { id }),           // tourelle mécanique : un niveau de plus
      onPlaceMine: (x, z) => net.send('place_mine', { x, z }),           // mine explosive
      onQuake: (id) => net.send('quake', { id }),                        // séisme du géant irradié
      onAddAntinukes: (target, qty) => net.send('add_antinukes', { target, qty }), // missiles anti-nucléaires
      onLaunchNuke: (x, z, id) => net.send('launch_nuke', { x, z, id }), // (étape 440 : le géant qui la jette)         // foudre radioactive : la jeter (étape 221)
      onPrepareBolt: (id) => net.send('prepare_bolt', { id }),           // la préparer, depuis le géant irradié
      onBuryMine: (id) => net.send('bury_mine', { id }),                 // (étape 234 : enterrer une mine d'exploration)
      onUnburyMine: (id) => net.send('unbury_mine', { id }),             // (… et la déterrer)
      onChat: (text, scope) => net.send('chat', { text, scope }),
      onCheat: (text) => net.send('cheat', { text }), // (étape 376 : la console de développement — le serveur vérifie tout)
      onPillage: (id, index, at) => net.send('attack', { id, target: { kind: 'exploit', index }, pillage: true, ...(at && { at }) }), // (étape 288 : « Piller » — les pilleurs ; étape 320 : une exploitation ennemie)
      onAllyRequest: (to) => net.send('ally_request', { to }), // (étape 285 : proposer une alliance, par les messagers)
      onAllyAnswer: (from, accept) => net.send('ally_answer', { from, accept }), // (… et y répondre)
      onKickDropped: (playerId) => net.send('kick_dropped', { playerId }), // (étape 259 : exclure un joueur déconnecté)      // (étape 251 : messages entre joueurs)
      onPause: () => net.send('pause'),   // pause pour tout le monde
      onResume: () => net.send('resume'), // seulement l'hôte ou celui qui a mis la pause
    });
    if (token !== gameToken) { handle.dispose(); return; } // partie terminée pendant le chargement
    gameHandle = handle;
    syncRoster();
    syncPlacement();
    handle.onTurrets?.({ armies: state.armies }); // (étape 652 : un changement pendant le chargement de la scène)
    syncGame();
    // Étape 354 : tout prêt au départ — textures, assets de tous les niveaux, shaders (de 45 % à 98 % de la barre)
    try { await handle.prewarm?.((p) => { if (loadingActive) loading().setProgress(0.45 + 0.53 * p); }); } catch (e) { console.warn(e); }
    if (token !== gameToken) return; // (la partie s'est terminée pendant la préparation)
    sendLoaded(); // (étape 182 : je suis prêt)
  } catch (err) {
    if (token !== gameToken) return;
    console.error(err);
    try { net.send('client_log', { kind: 'start_failed', detail: `${err?.stack ?? err} | ${navigator.userAgent}` }); } catch { /* rien */ } // (étape 325)
    leaveGame();
    console.error(err?.stack ?? err); setMessage("Le jeu n'a pas pu démarrer : " + err.message);
    render();
  }
}

function leaveGame() {
  hideLoading(false); // (étape 182)
  gameToken++;
  try { gameHandle?.dispose(); } catch (err) { console.error(err); } // une erreur ici ne doit jamais bloquer le retour au salon
  gameHandle = null;
  stopMusic(); // (étape 233 : quoi qu'il arrive, plus de musique de partie au salon)
  view3d = false;
  try { document.exitPointerLock?.(); } catch { /* rien à libérer */ }
}

/** Étape 384 : la couleur d'un joueur — celle qu'il a choisie, sinon celle de sa place. */
const playerColor = (p) => colorFor((p.color ?? p.slot ?? 0) + 1, DEEP);
let colorMenu = null; // le petit choix de couleurs ouvert (un seul à la fois)
function closeColorMenu() { colorMenu?.remove(); colorMenu = null; }
document.addEventListener('pointerdown', (e) => { if (colorMenu && !colorMenu.contains(e.target) && !e.target.closest?.('.slot-dot')) closeColorMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeColorMenu(); });

/**
 * Étape 384 : la pastille de couleur d'un joueur dans le salon. La sienne (et celle des IA pour l'hôte) s'ouvre sur les 6
 * couleurs : celles déjà prises sont barrées.
 */
function colorControl(p, isHost) {
  const can = p.id === state.me || (isHost && p.bot);
  const dot = document.createElement(can ? 'button' : 'span');
  dot.className = 'slot-dot';
  dot.style.background = playerColor(p);
  if (!can) return dot;
  dot.type = 'button';
  dot.classList.add('is-editable');
  dot.title = 'Choisir la couleur';
  dot.setAttribute('aria-label', `Couleur de ${p.name}`);
  dot.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasMine = colorMenu?.dataset.for === p.id;
    closeColorMenu();
    if (wasMine) return;
    const menu = document.createElement('div');
    menu.className = 'slot-colors';
    menu.dataset.for = p.id;
    menu.setAttribute('role', 'listbox');
    const taken = new Set(state.players.filter((q) => q.id !== p.id).map((q) => q.color ?? q.slot));
    for (const i of state.colors ?? PLAYER_COLORS.map((_, k) => k)) { // (étape 385 : 12 couleurs ; étape 743 : celles du jeu)
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot-color';
      b.style.background = colorFor(i + 1, DEEP);
      if ((p.color ?? p.slot) === i) b.classList.add('is-current');
      if (taken.has(i)) { b.disabled = true; b.title = 'Déjà prise'; } else b.title = 'Choisir cette couleur';
      b.addEventListener('click', () => { closeColorMenu(); net.send('set_color', { playerId: p.id, color: i }); });
      menu.append(b);
    }
    const r = dot.getBoundingClientRect();
    menu.style.left = `${Math.round(r.left + window.scrollX - 6)}px`;
    menu.style.top = `${Math.round(r.bottom + window.scrollY + 8)}px`;
    document.body.append(menu);
    colorMenu = menu;
  });
  return dot;
}

/**
 * Étape 180 : le Dieu-roi d'un joueur (ou d'une IA) dans le salon : une liste de choix pour soi-même, et pour tout le monde si
 * on est l'hôte ; sinon son nom seulement. Étape 285 : chacun pour soi — un Dieu-roi par joueur (ceux déjà pris sont grisés).
 */
function teamControl(p, isHost) {
  const box = document.createElement('span');
  box.className = 'slot-team';
  if (isHost || p.id === state.me) {
    const select = document.createElement('select');
    select.className = 'slot-select slot-team-select';
    select.setAttribute('aria-label', `Dieu-roi de ${p.name}`);
    select.title = 'Dieu-roi'; // (étape 454 : plusieurs joueurs peuvent prendre le même)
    for (const team of TEAMS) {
      const o = document.createElement('option');
      o.value = team;
      o.textContent = `⚑ ${team}`;
      select.append(o);
    }
    select.value = p.team ?? TEAMS[0];
    select.addEventListener('change', () => net.send('set_team', { playerId: p.id, team: select.value }));
    box.append(select);
  } else {
    box.textContent = `⚑ ${p.team ?? '—'}`;
    box.title = 'Dieu-roi';
  }
  return box;
}

/**
 * Étape 192 : à droite du salon, l'aperçu des équipes choisies : pour chaque équipe, le portrait de son Dieu-roi, son nom,
 * une courte description et les joueurs qui l'ont prise (alliés). Mis à jour à chaque changement d'équipe.
 */
let previewEl = null, previewSig = '', salonLayout = null;
let meEl = null, meSig = ''; // (étape 194 : panneau « Toi »)
function ensureSalonLayout() {
  if (salonLayout) return salonLayout;
  salonLayout = document.createElement('div');
  salonLayout.className = 'salon-layout';
  salon.before(salonLayout);
  salonLayout.append(salon);
  return salonLayout;
}
function renderTeamPreview(show) {
  if (!previewEl) {
    const layout = ensureSalonLayout();
    previewEl = document.createElement('aside');
    previewEl.className = 'card team-preview';
    previewEl.setAttribute('aria-label', 'Aperçu des Dieux-rois');
    layout.append(previewEl);
  }
  previewEl.hidden = !show;
  if (!show) return;
  const teams = [...new Set(state.players.map((p) => p.team).filter(Boolean))];
  const sig = `${state.me}|${state.players.map((p) => `${p.id}:${p.team}:${p.name}:${p.slot}:${p.bot ?? ''}`).join(',')}`;
  if (sig === previewSig) return;
  previewSig = sig;
  const title = document.createElement('h2');
  title.textContent = 'Dieux-rois';
  const hint = document.createElement('p');
  hint.className = 'muted team-preview-hint';
  hint.textContent = state.players.length > 1 ? `${state.players.length} joueurs s'affrontent · chacun pour soi — les alliances se font en partie, par les messagers` : 'Il faut au moins 2 joueurs'; // (étape 454)
  const list = document.createElement('div');
  list.className = 'team-preview-list';
  for (const team of teams) {
    const members = state.players.filter((p) => p.team === team);
    const card = document.createElement('div');
    card.className = 'team-card';
    if (members.some((p) => p.id === state.me)) card.classList.add('is-mine');
    const pic = document.createElement('div');
    pic.className = 'team-card-portrait';
    pic.append(portraitImage(team, () => { pic.classList.add('is-missing'); pic.textContent = team.slice(0, 1); }));
    const body = document.createElement('div');
    body.className = 'team-card-body';
    const name = document.createElement('strong');
    name.textContent = team;
    const desc = document.createElement('p');
    desc.className = 'team-card-desc';
    desc.textContent = DIEU_ROIS[team] ?? '';
    const who = document.createElement('ul');
    who.className = 'team-card-members';
    for (const p of members) {
      const li = document.createElement('li');
      const dot = document.createElement('i');
      dot.style.background = playerColor(p);
      const n = document.createElement('span');
      n.textContent = p.id === state.me ? `${p.name} (toi)` : p.bot ? `${p.name} (IA)` : p.name;
      li.append(dot, n);
      who.append(li);
    }
    body.append(name, desc, who);
    card.append(pic, body);
    list.append(card);
  }
  previewEl.replaceChildren(title, hint, list);
}

/** Les 6 places du salon (Abondance) : un joueur, une IA ou « Libre » ; l'hôte choisit l'IA d'une place libre. */
function renderSlots(isHost) {
  const items = [];
  for (let slot = 0; slot < state.maxPlayers; slot++) {
    const p = state.players.find((q) => q.slot === slot);
    if (!p && SOLO && !BOTS) continue; // (étape 665 : Le Grand Pillage en solo — personne ne peut venir : pas de places libres)
    const li = document.createElement('li');
    li.className = 'slot';
    if (!p) li.classList.add('is-free');
    const dot = p ? colorControl(p, isHost) : document.createElement('span'); // (étape 384 : la couleur, à choisir)
    if (!p) dot.className = 'slot-dot is-free';
    const name = document.createElement('span');
    name.className = 'slot-name';
    name.textContent = p ? p.name : 'Libre';
    li.append(dot, name);
    if (p && !p.bot) {
      for (const text of [p.id === state.me ? 'toi' : '', p.id === state.hostId ? 'hôte' : '', p.connected ? '' : 'hors ligne']) {
        if (!text) continue;
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = text;
        li.append(tag);
      }
      if (!p.connected) li.classList.add('offline');
    } else if (isHost && BOTS) { // place libre ou IA : l'hôte choisit
      const select = document.createElement('select');
      select.className = 'slot-select';
      select.setAttribute('aria-label', `Place ${slot + 1}`);
      for (const [value, label] of [['open', 'Libre'], ...Object.entries(BOT_LABELS)]) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = label;
        select.append(o);
      }
      select.value = p?.bot ?? 'open';
      select.addEventListener('change', () => net.send('set_slot', { slot, value: select.value }));
      li.append(select);
    } else if (p?.bot) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = BOT_LABELS[p.bot] ?? 'IA';
      li.append(tag);
    }
    if (p && HEROES) li.append(teamControl(p, isHost)); // (étape 180 : l'équipe, à droite)
    items.push(li);
  }
  els.players.replaceChildren(...items);
}

// ---------- Messages du serveur ----------

function updatePlayer(id, changes) {
  const player = state.players.find((p) => p.id === id);
  if (player) Object.assign(player, changes);
}

function handleMessage(msg) {
  switch (msg.type) {
    case 'welcome':
      state.me = msg.playerId;
      state.token = msg.token;
      store.setToken(msg.token);
      state.hostId = msg.hostId;
      state.players = msg.players;
      state.phase = msg.phase;
      state.maxPlayers = msg.maxPlayers;
      state.colors = Array.isArray(msg.colors) ? msg.colors : null;
      if (msg.phase === 'playing' && msg.game) {
        hideLobbyCountdown();
        startCountdown(msg.game);
        syncPlacement();
        if (msg.game.loading && !msg.game.loading.go && !view3d) showLoading(msg.game); // (étape 182 : reconnexion pendant le chargement)
        enterGame(msg.game);
      } else {
        stopCountdown();
        leaveGame();
        if (msg.countdown) showLobbyCountdown(msg.countdown.endsAt - clockOffset(msg.countdown.serverTime)); // (étape 182)
        else hideLobbyCountdown();
      }
      hideJoinPanel();
      setMessage('');
      setStatus('');
      break;

    case 'player_joined':
      if (!state.players.some((p) => p.id === msg.player.id)) state.players.push(msg.player);
      break;

    case 'player_updated': // (une IA change de niveau)
      updatePlayer(msg.player.id, msg.player);
      break;

    case 'player_left':
      state.players = state.players.filter((p) => p.id !== msg.playerId);
      break;

    case 'player_renamed':
      updatePlayer(msg.playerId, { name: msg.name });
      if (msg.playerId === state.me) els.renameInput.value = msg.name;
      break;

    case 'player_status':
      updatePlayer(msg.playerId, { connected: msg.connected });
      break;

    case 'host_changed':
      state.hostId = msg.hostId;
      break;

    case 'game_start':
      if (view3d) leaveGame(); // (étape 733 : Tourelle shoot — « Réessayer » : la partie d'avant fermée, tout est rechargé)
      state.phase = 'playing';
      state.result = '';
      setMessage('');
      hideLobbyCountdown();
      startCountdown(msg);
      showLoading(msg); // (étape 182 : écran de chargement)
      enterGame(msg);
      break;

    case 'start_countdown': // étape 182 : l'hôte a lancé : 10 s de compte à rebours dans le salon
      showLobbyCountdown(msg.endsAt - clockOffset(msg.serverTime));
      return;

    case 'start_cancelled':
      hideLobbyCountdown();
      setMessage(msg.reason === 'host' ? 'Lancement annulé par l’hôte.' : msg.reason === 'player_left' ? 'Lancement annulé : un joueur est parti.' : 'Lancement annulé.');
      break;

    case 'loading': // étape 182 : qui est prêt
      loadingScreen?.setReady(msg.ready ?? []);
      return;

    case 'game_go': { // étape 182 : tout le monde est prêt : départ commun
      const offset = clockOffset(msg.serverTime);
      startAtLocal = msg.startAt - offset;
      if (state.placement) { state.placement.endLocal = startAtLocal; state.placement.durationMs = Math.max(1, msg.startAt - msg.serverTime); }
      loadingGo = true;
      loadingScreen?.setGo();
      if (gameHandle && state.placement) gameHandle.setPlacement?.({ ...state.placement, me: state.me });
      clearInterval(countdownTimer);
      countdownTimer = setInterval(() => {
        const remaining = startAtLocal - Date.now();
        syncGame();
        if (remaining <= 0) { if (loadingActive) hideLoading(); clearInterval(countdownTimer); }
      }, 100);
      return;
    }

    case 'zone_set':
      if (state.placement) state.placement.zones[msg.playerId] = [msg.x, msg.z];
      gameHandle?.onEvent(msg);
      return;

    case 'zones_final':
      if (state.placement) state.placement.zones = msg.zones;
      state.zones = msg.zones;
      if (msg.hp) state.hp = msg.hp;
      if (msg.resources) state.resources = msg.resources; // forêts de départ ajoutées
      gameHandle?.onEvent(msg);
      return;

    case 'economy':
      state.offset = clockOffset(msg.serverTime);
      state.exploited = msg.exploited;
      state.economy = msg.economy;
      state.armies = msg.armies ?? [];
      state.towers = msg.towers ?? [];
      state.mines = msg.mines ?? [];
      state.nukes = msg.nukes ?? [];
      state.irradiated = msg.irradiated ?? [];
      state.antinukes = msg.antinukes ?? {};
      state.shields = msg.shields ?? {}; // (étape 449)
      state.blazes = msg.blazes ?? []; // (étape 489)
      state.sabotaged = msg.sabotaged ?? {};
      state.captures = msg.captures ?? {}; // (étape 381 : les détournements en cours — leur minuteur)
      state.fallen = msg.fallen ?? []; // (étape 383 : les centres détruits de joueurs encore en jeu)
      state.depleted = msg.depleted ?? [];
      state.exhausted = msg.exhausted ?? {}; // (étape 335)
      state.reserves = msg.reserves ?? {};
      state.boulders = msg.boulders ?? null; // (étape 196 : rochers sur des ressources)
      state.rocks = msg.rocks ?? null; // (étape 201 : rochers du décor)
      state.decor = msg.decor ?? null; // (étape 281 : la statue, les ruines)
      state.darkEvent = msg.darkEvent ?? null; // (étape 264 : l'événement de l'Obscurité en cours)
      state.relics = msg.relics ?? []; // (étape 279 : les objets de la nuit)
      state.alliances = msg.alliances ?? {}; // (étape 285 : mes alliances en cours, mes demandes d'alliance)
      state.allyRequests = msg.allyRequests ?? [];
      state.allyCooldowns = msg.allyCooldowns ?? {};
      state.cycleFrom = msg.cycleFrom ?? null; // (étape 258 : début du cycle du temps, heure du serveur)
      state.hp = msg.hp ?? state.hp;
      state.eliminated = msg.eliminated ?? [];
      state.repairs = msg.repairs ?? {};
      if (msg.zones) state.zones = msg.zones;
      state.fog = !!msg.fog;
      state.builds = msg.builds ?? [];
      state.threat = !!msg.threat; // (étape 197 : l'adversaire m'attaque — l'alerte d'attaque)
      syncEconomy();
      return;

    case 'paused': // un joueur a mis la partie en pause (pour tous)
      state.pause = { by: msg.by, byName: msg.byName, at: msg.at, system: !!msg.system };
      gameHandle?.setPause?.({ ...state.pause, offset: clockOffset(msg.serverTime) });
      return;

    case 'resource_spawn': // étape 264 : un gisement de cristaux luminescents émerge (Obscurité)
      if (Number.isInteger(msg.index) && Array.isArray(msg.resource)) {
        state.resources[msg.index] = msg.resource;
        gameHandle?.setEmerging?.(msg.index, msg.emergeAt, clockOffset(msg.serverTime));
        gameHandle?.setResources?.(state.resources);
      }
      return;

    case 'resource_vanish': // étape 265 : le gisement de cristaux s'enfonce (fin de l'Obscurité)
      if (Number.isInteger(msg.index)) gameHandle?.setVanishing?.(msg.index, msg.goneAt, clockOffset(msg.serverTime));
      return;

    case 'sky': // étape 262 : météorites et tonnerre du chaos (Obscurité)
      gameHandle?.onSky?.(msg.events ?? [], clockOffset(msg.serverTime));
      return;

    case 'dropped': // étape 259 : un joueur déconnecté en pleine partie (compte à rebours, exclusion possible)
      state.dropped = msg.players ?? [];
      gameHandle?.setDropped?.(state.dropped, clockOffset(msg.serverTime));
      return;

    case 'resumed':
      state.pause = null;
      gameHandle?.setPause?.(null);
      return;

    case 'chat': // étape 251 : un message d'un joueur
      gameHandle?.receiveChat?.(msg);
      return;

    case 'cheat_result': // étape 376 : la réponse à une commande de la console de développement (à moi seul)
      gameHandle?.receiveCheat?.(msg);
      return;

    case 'alliance': // étape 285 : une alliance proposée, conclue, refusée, finie
      gameHandle?.onAlliance?.(msg);
      return;

    case 'storm_strike': // étape 474 : l'éclair de Childéric (l'animation, pour tous)
      gameHandle?.onStormStrike?.(msg);
      return;

    case 'turrets': // étape 653 : Le Grand Pillage — les tourelles (positions, têtes ; un joueur parti)
      if (msg.armies) state.armies = msg.armies;
      gameHandle?.onTurrets?.(msg);
      return;

    case 'turret_shot': // … un tir
    case 'turret_fix':  // … ma position refusée par le serveur : la dernière valable
    case 'mine_boom':   // … étape 659 : une mine explose contre une tourelle
    case 'turret_down': // … une tourelle détruite
    case 'turret_dying': // … étape 697 : une tourelle à 0 PV — elle surchauffe avant d'exploser
    case 'pickup':      // … étape 662 : un bonus ramassé
    case 'warrior_hit': // … étape 663 : des guerriers frappent une tourelle
    case 'foe_shot':    // … étape 674 : une tourelle ennemie tire
    case 'foe_ball':    // … étape 764 : une tourelle ennemie tire un boulet
    case 'ball_boom':   // … étape 764 : il explose
    case 'quake_hit': // … étape 723 : le séisme d'un géant
    case 'gunner_shot': // … étape 685 : des canonniers tirent
    case 'level_clear': // … un niveau gagné
    case 'level_start': // … le suivant commence
    case 'game_retry':  // … étape 664 : « Réessayer » — la partie reprend au niveau 1
    case 'stat_up':     // … étape 669 : une capacité passive augmentée
    case 'gears_given': // … étape 778 : un don de roues crantées
    case 'boss_quake_warn': // … étape 781 : l'onde de choc de Minothor annoncée
    case 'boss_quake':  // … elle frappe
    case 'boss_shell':  // … sa carapace annoncée
    case 'power_used':  // … étape 730 : un bouclier, un éclair lancé
    case 'shield_hit':  // … étape 730 : un bouclier touché (brisé)
    case 'meteor_warn': // … étape 736 : une météorite annoncée (sa zone d'impact)
    case 'meteor_hit':  // … étape 736 : son impact
    case 'boss_bolt':   // … étape 738 : la foudre du boss annoncée
    case 'bolt_hit':    // … étape 738 : elle frappe
      gameHandle?.onEvent?.(msg);
      return;

    case 'pillage': // étape 288 : un pillage commence, du butin est encaissé
      gameHandle?.onPillage?.(msg);
      return;

    case 'repair_stopped': // réparation arrêtée faute de bois
      gameHandle?.onEvent(msg);
      return;

    case 'depleted': // étape 170 : une ressource épuisée explose
    case 'destroyed': // explosions
      gameHandle?.onEvent(msg);
      return;

    case 'game_over': // partie gagnée : encadré final (la scène reste visible)
      state.over = msg;
      gameHandle?.onEvent(msg);
      return;

    case 'game_end':
      state.phase = 'lobby';
      state.result = describeResult(msg);
      setMessage('');
      stopCountdown();
      leaveGame();
      break;

    case 'error':
      handleError(msg);
      return;

    default:
      return;
  }
  render();
}

/** Phrase affichée dans le salon à la fin d'une partie (texte brut, jamais du HTML). */
function describeResult(msg) {
  if (msg.reason === 'victory' && typeof msg.durationMs === 'number') { // Abondance : dernier survivant
    const total = Math.round(msg.durationMs / 1000);
    const time = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    if (msg.winnerTeam) { // (étape 180 : la victoire d'une équipe)
      const mine = (msg.winnerIds ?? []).includes(state.me);
      return mine ? `🏆 Victoire de ton équipe ${msg.winnerTeam} (${msg.winnerName}), dernière debout (${time}).` : `🏆 L'équipe ${msg.winnerTeam} (${msg.winnerName}) remporte la partie : dernière debout (${time}).`;
    }
    return msg.winnerId === state.me ? `🏆 Victoire ! Tu es le dernier survivant (${time}).` : `🏆 ${msg.winnerName} remporte la partie : dernier survivant (${time}).`;
  }
  return '';
}

const CANNOT_JOIN = new Set(['room_not_found', 'room_full', 'in_progress', 'bad_code']);

function handleError(msg) {
  setMessage(msg.message);
  gameHandle?.notify?.(msg.message); // en vue 3D, le message du salon n'est pas visible

  if (CANNOT_JOIN.has(msg.code)) {
    // Salon disparu, complet ou en partie (y compris après une reconnexion tardive) :
    // inutile de réessayer. On vide l'écran, le lien "Accueil" reste disponible.
    state.me = null;
    state.players = [];
    state.token = null;
    store.clearToken();
    stopCountdown();
    leaveGame();
    hideJoinPanel();
    setStatus('');
  } else if (state.me === null) {
    els.joinButton.disabled = false; // par exemple un pseudo invalide : on peut corriger
  }
  render();
}

// ---------- Connexion ----------

const net = SOLO ? new SoloNet() : new Net();

function sendJoin(extra = {}) {
  net.send('join_room', { code: roomCode, game: gameId, ...extra });
}

net.on('open', () => {
  setStatus('');
  if (SOLO) { // pas de salon à rejoindre : on crée la partie, dont on est l'hôte
    const name = store.getName();
    net.send('create_room', name ? { game: gameId, name } : { game: gameId });
    return;
  }
  if (state.token) {
    const name = store.getName();
    sendJoin({ token: state.token, ...(name ? { name } : {}) });
  } else if (state.me === null) {
    showJoinPanel();
  }
});

net.on('message', handleMessage);

net.on('close', () => { if (!SOLO) setStatus('Connexion perdue, reconnexion…'); });
net.on('reconnecting', ({ attempt }) => setStatus(`Connexion perdue, nouvelle tentative (${attempt})…`));
net.on('gave_up', ({ code }) => {
  setStatus('');
  setMessage(
    code === 4000
      ? 'Ce salon est ouvert dans un autre onglet.'
      : 'Connexion impossible. Recharge la page pour réessayer.',
  );
});

setStatus(SOLO ? 'Préparation de la partie…' : 'Connexion au serveur…');
setMessage('');
render();
net.connect();

// ---------- Actions de l'utilisateur ----------

if (!SOLO) els.link.value = location.origin + BASE + '/salon/' + roomCode;

els.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(els.link.value);
    els.copy.textContent = 'Copié';
  } catch {
    els.link.select(); // repli : sélection pour un copier-coller manuel
    els.copy.textContent = 'Sélectionné';
  }
  setTimeout(() => { els.copy.textContent = 'Copier'; }, 1500);
});

els.joinForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = els.joinName.value.trim();
  if (name) store.setName(name);
  els.joinButton.disabled = true;
  setMessage('');
  sendJoin(name ? { name } : {});
});

els.renameForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = els.renameInput.value.trim();
  if (!name) return;
  store.setName(name);
  setMessage('');
  net.send('set_name', { name });
});

els.start.addEventListener('click', () => net.send('start_game'));
// Étape 197 : terminer ou quitter demande d'abord une confirmation (sauf une partie déjà finie : « Terminer » revient au salon)
const confirmEnd = async () => {
  if (state.over || await confirmDialog({ title: 'Terminer la partie ?', text: 'Es-tu sûr de vouloir terminer la partie ? Elle s\'arrête pour tout le monde et chacun revient au salon.', ok: 'Terminer la partie' })) net.send('end_game');
};
els.endGame.addEventListener('click', confirmEnd);
// Étape 530 : la porte de sortie — un menu au centre avec UN seul choix, « Terminer la partie » ;
// Échap, « Annuler » ou un clic à côté le referment ; le choix le referme puis demande la confirmation
const setExitMenu = (open) => {
  els.gameExitMenu.hidden = !open;
  els.gameExit.setAttribute('aria-expanded', String(open));
  if (open) els.gameEnd.focus();
};
els.gameExit.addEventListener('click', (e) => { e.stopPropagation(); setExitMenu(els.gameExitMenu.hidden); });
els.gameExitCancel.addEventListener('click', () => setExitMenu(false));
els.gameExitMenu.addEventListener('click', (e) => { if (e.target === els.gameExitMenu) setExitMenu(false); });
for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) els.gameExitMenu.addEventListener(ev, (e) => e.stopPropagation());
els.gameExitMenu.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { setExitMenu(false); els.gameExit.focus(); } });
els.gameEnd.addEventListener('click', () => setExitMenu(false));

function leaveRoom() {
  net.send('leave');
  store.clearToken();
  leaveGame();
  net.close();
  location.assign(BASE); // (étape 650 : retour à la page du jeu)
}

const LEAVE_ROOM = SOLO
  ? { title: 'Quitter la partie ?', text: 'Es-tu sûr de vouloir quitter la partie solo ?', ok: 'Quitter' }
  : { title: 'Quitter le salon ?', text: 'Es-tu sûr de vouloir quitter le salon ?', ok: 'Quitter le salon' };
els.leave.addEventListener('click', async () => {
  if (await confirmDialog(LEAVE_ROOM)) leaveRoom();
});
// « Terminer la partie » : l'hôte (et le joueur solo) l'arrête pour tout le monde — retour au salon ; un autre joueur, lui,
// la termine pour lui seul : il abandonne (ses biens sont détruits) et revient à la page du jeu
els.gameEnd.addEventListener('click', async () => {
  if (state.hostId === state.me) { confirmEnd(); return; }
  if (state.over || await confirmDialog({ title: 'Terminer la partie ?', text: 'Es-tu sûr de vouloir terminer la partie ? Tu abandonnes : tes bâtiments et tes armées disparaissent, et la partie continue sans toi.', ok: 'Terminer la partie' })) leaveRoom();
});

/**
 * Étape 197 : fenêtre de confirmation (au-dessus de tout, partie comprise). Renvoie une promesse : true si l'on confirme.
 * Échap ou un clic à côté : annuler ; Entrée : confirmer.
 */
let confirmOpen = null;
function confirmDialog({ title, text, ok = 'Confirmer', cancel = 'Annuler' }) {
  confirmOpen?.(false);
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'confirm-backdrop';
    const box = document.createElement('div');
    box.className = 'card confirm-box';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const h = document.createElement('h2');
    h.textContent = title;
    h.id = 'confirm-title';
    box.setAttribute('aria-labelledby', h.id);
    const p = document.createElement('p');
    p.textContent = text;
    const row = document.createElement('div');
    row.className = 'confirm-actions';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'secondary';
    no.textContent = cancel;
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'confirm-danger';
    yes.textContent = ok;
    row.append(no, yes);
    box.append(h, p, row);
    back.append(box);
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); } };
    function done(v) { confirmOpen = null; window.removeEventListener('keydown', onKey, true); back.remove(); resolve(v); }
    confirmOpen = done;
    no.addEventListener('click', () => done(false));
    yes.addEventListener('click', () => done(true));
    back.addEventListener('pointerdown', (e) => { if (e.target === back) done(false); });
    for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation());
    window.addEventListener('keydown', onKey, true);
    document.body.append(back);
    no.focus();
  });
}

/**
 * Étape 194 : à gauche du salon, le panneau « Toi » : le portrait en grand du Dieu-roi de son équipe et sa fiche (surnom,
 * accroche, traits, histoire), pour prendre le temps de découvrir le lore. Un clic sur le portrait l'agrandit en plein écran.
 */
function renderMePanel(show) {
  if (!meEl) {
    const layout = ensureSalonLayout();
    meEl = document.createElement('aside');
    meEl.className = 'card me-panel';
    meEl.setAttribute('aria-label', 'Ton Dieu-roi');
    layout.prepend(meEl);
  }
  meEl.hidden = !show;
  if (!show) return;
  const me = state.players.find((p) => p.id === state.me);
  const team = me?.team ?? null;
  const sig = `${team}|${me?.name ?? ''}`;
  if (sig === meSig) return;
  meSig = sig;
  const lore = team ? DIEU_ROIS_LORE[team] : null;
  const kicker = document.createElement('p');
  kicker.className = 'me-panel-kicker';
  kicker.textContent = 'Toi';
  const pic = document.createElement('button');
  pic.type = 'button';
  pic.className = 'me-panel-portrait';
  pic.title = 'Agrandir le portrait';
  if (team) {
    pic.append(portraitImage(team, () => { pic.classList.add('is-missing'); pic.textContent = team.slice(0, 1); pic.disabled = true; }, { large: true }));
    pic.addEventListener('click', () => openPortraitZoom(team));
  } else pic.disabled = true;
  const head = document.createElement('div');
  head.className = 'me-panel-head';
  const name = document.createElement('h2');
  name.textContent = team ?? 'Sans équipe';
  head.append(name);
  const pitch = team ? DIEU_ROIS_PITCH[team] : null; // (étape 459 : son surnom et sa présentation)
  if (pitch?.surname) { const sn = document.createElement('p'); sn.className = 'me-panel-surname'; sn.textContent = pitch.surname; head.append(sn); }
  const parts = [kicker, pic, head];
  // Étape 322 : seulement le portrait, le nom et le premier paragraphe (plus de surnom, de traits ni d'histoire) — la place
  // pour les statistiques et les pouvoirs du Dieu-roi, en dessous (à venir)
  if (pitch?.text) {
    const lead = document.createElement('p');
    lead.className = 'me-panel-lead';
    lead.textContent = pitch.text.replace(/\s*(Passif|Actif)\s*:\s*/g, '\n$1 : '); // (étape 460 : « Passif » et « Actif » à la ligne — pour tous les Dieux-rois)
    lead.classList.add('is-pitch');
    parts.push(lead);
  } else if (lore) {
    const lead = document.createElement('p');
    lead.className = 'me-panel-lead';
    lead.textContent = lore.lead;
    parts.push(lead);
  } else if (team && DIEU_ROIS[team]) {
    const lead = document.createElement('p');
    lead.className = 'me-panel-lead';
    lead.textContent = DIEU_ROIS[team];
    parts.push(lead);
  }
  meEl.replaceChildren(...parts);
}

/** Le portrait en plein écran (clic ou Échap pour fermer). */
function openPortraitZoom(team) {
  const box = document.createElement('div');
  box.className = 'portrait-zoom';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', `Portrait de ${team}`);
  const img = portraitImage(team, () => close(), { large: true });
  const cap = document.createElement('p');
  cap.textContent = team; // (étape 322 : le nom seul)
  box.append(img, cap);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() { box.remove(); window.removeEventListener('keydown', onKey, true); }
  box.addEventListener('click', close);
  window.addEventListener('keydown', onKey, true);
  document.body.append(box);
}
