// Étape 650 : l'AIGUILLAGE des messages des joueurs vers le moteur (RoomManager) — partagé : le serveur (server.js, une socket
// WebSocket par joueur) et la partie solo du navigateur (une socket simulée, www/assets/js/engine/local-net.js) l'utilisent tel quel.
// `ws` : la socket du joueur — send(texte), close(code, raison), readyState / OPEN ; `ws.ctx` : { room, player } une fois entré.

import { ERRORS } from './protocol.js';

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function sendError(ws, code) {
  send(ws, { type: 'error', code, message: ERRORS[code] ?? 'Erreur' });
}

/**
 * Un aiguilleur pour ce moteur. `log(...)` : le journal ; `stats()` : la réponse au message « stats » (page d'accueil) ;
 * `onEnter(ws)` : un joueur vient d'entrer dans un salon (le serveur arrête alors son minuteur d'attente).
 */
function createDispatcher(manager, { log = () => {}, stats = null, onEnter = () => {} } = {}) {
  /** Résultat d'un create_room / join_room. */
  function enter(ws, result) {
    if (!result.ok) return sendError(ws, result.code);
    ws.ctx = { room: result.room, player: result.player };
    onEnter(ws);
    result.player.send(manager.welcome(result.room, result.player));
  }

  return function dispatch(ws, msg) {
    const ctx = ws.ctx;

    if (msg.type === 'stats') { // (étape 458 : la page d'accueil — joueurs connectés (sans les IA), salons ouverts)
      if (stats) send(ws, { type: 'stats', ...stats() });
      return;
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
      case 'place':
        result = manager.placeZone(room, player, msg);
        break;
      case 'exploit':
        result = manager.exploit(room, player, msg);
        break;
      case 'stop_exploit':
        result = manager.stopExploit(room, player, msg);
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
      case 'drive': // (étape 653 : Le Grand Pillage — la tourelle pilotée)
        result = manager.pillageDrive(room, player, msg);
        break;
      case 'fire':
        result = manager.pillageFire(room, player, msg);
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
      case 'next_level': // (étape 671 : Tourelle shoot — l'hôte lance le niveau suivant)
        result = manager.pillageNext(room, player);
        break;
      case 'upgrade_stat': // (étape 669 : Tourelle shoot — une capacité passive, contre des roues crantées)
        result = manager.pillageUpgrade(room, player, msg);
        break;
      case 'give_gears': // (étape 778 : Tourelle shoot — donner des roues crantées à un autre joueur, entre deux niveaux)
        result = manager.pillageGive(room, player, msg);
        break;
      case 'use_power': // (étape 730 : Tourelle shoot — un bouclier, un éclair)
        result = manager.pillagePower(room, player, msg);
        break;
      case 'retry_game': // (étape 664 : Le Grand Pillage — « Réessayer »)
        result = manager.retryGame(room, player);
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
  };
}

export { createDispatcher, send, sendError };
