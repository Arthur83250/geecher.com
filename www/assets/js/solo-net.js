// Étape 650 : la PARTIE SOLO, sans serveur — le moteur de partie (www/assets/js/engine/, copie exacte de celui du serveur) tourne
// dans le navigateur. SoloNet a la même interface que Net (net.js) : la page du salon ne voit pas la différence, ses messages
// passent par le même aiguillage (engine/dispatch.js) que sur le serveur, sur une socket simulée, en JSON comme sur le réseau.
//
// Événements : open, message, close (comme Net ; ni reconnexion ni abandon : il n'y a pas de réseau).

import { RoomManager } from './engine/rooms.js';
import { createDispatcher } from './engine/dispatch.js';
import { parseClientMessage } from './engine/protocol.js';
import { TEST_START, TEST_PHASE, TEST_DARK_EVENT, MESSENGER } from './biomes/abondance/reglages.js';

const TICK_MS = 50; // (comme le serveur : 20 pas par seconde)

export class SoloNet {
  #handlers = new Map();
  #manager = null;
  #dispatch = null;
  #ws = null;
  #timer = null;

  on(event, fn) {
    if (!this.#handlers.has(event)) this.#handlers.set(event, []);
    this.#handlers.get(event).push(fn);
    return this;
  }

  #emit(event, data) {
    for (const fn of this.#handlers.get(event) ?? []) {
      try { fn(data); } catch (err) { console.error(err); }
    }
  }

  get isOpen() { return this.#ws !== null; }

  connect() {
    if (this.#ws) return;
    // Les mêmes réglages que le serveur (server.js), sans attente inutile : pas de compte à rebours dans le salon
    this.#manager = new RoomManager({
      maxRooms: 1,
      graceMs: 60000,
      emptyTtlMs: 60000,
      testStart: TEST_START,
      testPhase: TEST_PHASE,
      testDarkEvent: TEST_DARK_EVENT,
      messengers: MESSENGER.start,
      cycle: true,
      startCountdownMs: 0,
      pillageCountdownMs: 5000, // (étape 734 : Tourelle shoot — le compte à rebours avant l'écran de chargement, même seul ; comme le serveur)
      waitLoading: true,
      solo: true, // (étape 665 : Le Grand Pillage se lance seul)
      loadMinMs: 6000, // (l'écran de chargement : le temps de lire, et de tout préparer)
      log: () => {},
    });
    this.#dispatch = createDispatcher(this.#manager);
    // La socket simulée du joueur : ce que le moteur lui envoie arrive au salon, à la prochaine micro-tâche (comme un message réseau)
    const ws = {
      OPEN: 1,
      readyState: 1,
      ctx: null,
      send: (text) => queueMicrotask(() => { if (this.#ws !== ws) return; let msg; try { msg = JSON.parse(text); } catch { return; } this.#emit('message', msg); }),
      close: () => {},
    };
    this.#ws = ws;
    this.#timer = setInterval(() => { try { this.#manager.tick(); } catch (err) { console.error(err); } }, TICK_MS);
    queueMicrotask(() => this.#emit('open', { reconnect: false }));
  }

  /** Envoie { type, ...payload } au moteur. Renvoie false si la partie est fermée. */
  send(type, payload = {}) {
    const ws = this.#ws;
    if (!ws) return false;
    const parsed = parseClientMessage(JSON.stringify({ ...payload, type }), false);
    if (!parsed.ok) return false;
    queueMicrotask(() => {
      if (this.#ws !== ws) return;
      try { this.#dispatch(ws, parsed.msg); } catch (err) { console.error(err); }
    });
    return true;
  }

  /** Ferme la partie : le moteur s'arrête et tout est libéré. */
  close() {
    if (!this.#ws) return;
    clearInterval(this.#timer);
    this.#timer = null;
    this.#ws = null;
    try { this.#manager.shutdown(); } catch { /* rien */ }
    this.#manager = null;
    this.#emit('close', { code: 1000 });
  }
}
