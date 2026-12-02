// Connexion WebSocket vers le serveur de jeu (wss://geecher.com/ws), avec reconnexion automatique.
//
// Événements :
//   open          { reconnect }   connexion établie (reconnect = true si ce n'est pas la première)
//   message       msg             message JSON reçu du serveur ({ type, ... })
//   close         { code }        connexion fermée
//   reconnecting  { attempt }     nouvelle tentative programmée
//   gave_up       { code }        plus de tentatives (ou fermeture définitive)

const MAX_RETRIES = 8;

// 4000 : remplacée par un autre onglet · 4001 : délai pour rejoindre dépassé
// 1008 : trop de messages · 1013 : trop de connexions
const NO_RETRY_CODES = new Set([4000, 4001, 1008, 1013]);

export class Net {
  #handlers = new Map();
  #ws = null;
  #retries = 0;
  #closedByUser = false;
  #everOpened = false;

  constructor(path = '/ws') {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.url = `${proto}://${location.host}${path}`;
  }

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

  get isOpen() {
    return this.#ws !== null && this.#ws.readyState === WebSocket.OPEN;
  }

  connect() {
    this.#closedByUser = false;
    const ws = new WebSocket(this.url);
    this.#ws = ws;

    ws.addEventListener('open', () => {
      const reconnect = this.#everOpened;
      this.#everOpened = true;
      this.#retries = 0;
      this.#emit('open', { reconnect });
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg && typeof msg.type === 'string') this.#emit('message', msg);
    });

    ws.addEventListener('close', (event) => {
      if (this.#ws !== ws) return; // ancienne socket, déjà remplacée
      this.#emit('close', { code: event.code });

      if (this.#closedByUser) return;
      if (NO_RETRY_CODES.has(event.code) || this.#retries >= MAX_RETRIES) {
        this.#emit('gave_up', { code: event.code });
        return;
      }

      const delay = Math.min(1000 * (this.#retries + 1), 3000);
      this.#retries++;
      this.#emit('reconnecting', { attempt: this.#retries });
      setTimeout(() => {
        if (!this.#closedByUser && this.#ws === ws) this.connect();
      }, delay);
    });
  }

  /** Envoie { type, ...payload }. Renvoie false si la connexion n'est pas ouverte. */
  send(type, payload = {}) {
    if (!this.isOpen) return false;
    this.#ws.send(JSON.stringify({ ...payload, type }));
    return true;
  }

  close() {
    this.#closedByUser = true;
    if (this.#ws) this.#ws.close();
  }
}
