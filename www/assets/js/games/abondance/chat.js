// Étape 251 : messages entre joueurs. Entrée ouvre la boîte de saisie en bas de l'écran, juste au-dessus des panneaux ; à
// gauche, à qui on écrit : « Aux alliés » (par défaut) ou « À tous » (Tab pour changer). Entrée envoie, Échap ferme.
// Au-dessus, les derniers messages reçus : ils s'effacent après quelques secondes (tous visibles tant que la boîte est
// ouverte). Le serveur filtre les mots grossiers ; ici, tout est affiché en texte brut (jamais de HTML).

const MAX_LEN = 200;
const SHOW_MS = 12000;   // un message reste visible 12 s (boîte fermée)
const KEEP = 40;         // messages gardés dans l'historique

const SCOPES = { team: 'Aux alliés', all: 'À tous' };

/**
 * @param {object} o
 * @param {HTMLElement} o.container  la scène du jeu
 * @param {HTMLElement} o.anchor     les panneaux du bas : la boîte se pose juste au-dessus
 * @param {(text: string, scope: 'team'|'all') => void} o.onSend
 * @param {(id: string) => string} o.colorOf  couleur d'un joueur
 * @param {(id: string) => boolean} o.isMe
 */
export function createChat({ container, anchor, onSend, colorOf, isMe }) {
  const root = document.createElement('div');
  root.className = 'dn-chat';
  const log = document.createElement('div');
  log.className = 'dn-chat-log';
  const bar = document.createElement('div');
  bar.className = 'dn-chat-bar';
  bar.hidden = true;
  const scopeBtn = document.createElement('button');
  scopeBtn.type = 'button';
  scopeBtn.className = 'dn-chat-scope';
  scopeBtn.title = 'Tab : changer de destinataires';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'dn-chat-input';
  input.maxLength = MAX_LEN;
  input.autocomplete = 'off';
  input.spellcheck = true;
  input.placeholder = 'Écris ton message… (Entrée : envoyer, Tab : changer, Échap : fermer)';
  bar.append(scopeBtn, input);
  root.append(log, bar);
  container.append(root);

  let scope = 'team';
  let open = false;
  const setScope = (s) => {
    scope = s;
    scopeBtn.textContent = SCOPES[s];
    scopeBtn.classList.toggle('is-all', s === 'all');
  };
  setScope('team');

  // ----- Position : juste au-dessus des panneaux du bas (leur hauteur change : repliés, dépliés…) -----
  const place = () => {
    const c = container.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    const top = a.height > 0 ? a.top : c.bottom - 16;
    root.style.bottom = `${Math.max(16, c.bottom - top + 10)}px`;
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
  ro?.observe(anchor);
  ro?.observe(container);
  place();

  function show() {
    if (open) return;
    open = true;
    setScope('team'); // (chaque fois : aux alliés par défaut)
    place();
    root.classList.add('is-open');
    bar.hidden = false;
    input.focus();
    log.scrollTop = log.scrollHeight;
  }
  function hide() {
    if (!open) return;
    open = false;
    root.classList.remove('is-open');
    bar.hidden = true;
    input.blur();
    log.scrollTop = log.scrollHeight;
  }
  function send() {
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (text) onSend?.(text, scope);
    input.value = '';
    hide();
  }

  const typingIn = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
  const onKey = (e) => {
    if (open || e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || typingIn(e) || !root.isConnected) return;
    e.preventDefault(); // (pas de clic sur un bouton qui aurait le focus)
    show();
  };
  window.addEventListener('keydown', onKey);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // la carte, les raccourcis du jeu : rien pendant qu'on écrit
    if (e.key === 'Enter') { e.preventDefault(); send(); }
    else if (e.key === 'Escape') { e.preventDefault(); hide(); }
    else if (e.key === 'Tab') { e.preventDefault(); setScope(scope === 'team' ? 'all' : 'team'); }
  });
  input.addEventListener('keyup', (e) => e.stopPropagation());
  input.addEventListener('blur', () => { if (open) hide(); }); // (clic ailleurs : la boîte se ferme, le brouillon reste)
  scopeBtn.addEventListener('mousedown', (e) => e.preventDefault()); // (garde le focus dans la saisie)
  scopeBtn.addEventListener('click', () => { setScope(scope === 'team' ? 'all' : 'team'); input.focus(); });
  for (const el of [bar, log]) el.addEventListener('pointerdown', (e) => e.stopPropagation()); // (pas de sélection sur la carte)

  /** Un message reçu : { from, name, scope, text }. */
  function receive(msg) {
    const line = document.createElement('div');
    line.className = 'dn-chat-line';
    const tag = document.createElement('span');
    tag.className = `dn-chat-tag${msg.scope === 'all' ? ' is-all' : ''}`;
    tag.textContent = msg.scope === 'all' ? '[Tous]' : '[Alliés]';
    const who = document.createElement('span');
    who.className = 'dn-chat-name';
    who.textContent = `${msg.name ?? '?'}${isMe?.(msg.from) ? ' (toi)' : ''} :`;
    const color = colorOf?.(msg.from);
    if (color) who.style.color = color;
    const body = document.createElement('span');
    body.className = 'dn-chat-text';
    body.textContent = msg.text ?? '';
    line.append(tag, who, body);
    log.append(line);
    while (log.children.length > KEEP) log.firstChild.remove();
    setTimeout(() => line.classList.add('is-old'), SHOW_MS);
    log.scrollTop = log.scrollHeight;
  }

  return {
    receive,
    isOpen: () => open,
    dispose() {
      window.removeEventListener('keydown', onKey);
      ro?.disconnect();
      root.remove();
    },
  };
}
