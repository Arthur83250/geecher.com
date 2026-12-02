// Étape 376 : la CONSOLE DE DÉVELOPPEMENT — un petit encadré discret, en haut à gauche (sous les statistiques de performance).
// Touche F4 : l'ouvrir / la fermer (Échap : la fermer). On y tape des commandes, envoyées au serveur — c'est lui qui décide
// (réservées au maître du salon, après la phrase d'activation). Tout le texte est affiché en texte brut (textContent : aucune
// balise interprétée) ; la saisie est limitée en longueur ; les touches tapées ne déclenchent pas les raccourcis du jeu.

const MAX_LEN = 64;    // caractères par commande (le serveur coupe aussi)
const MAX_LINES = 40;  // lignes gardées dans l'historique affiché

export function createDevConsole({ parent, onSend }) {
  const box = document.createElement('div');
  box.className = 'dn-console';
  box.hidden = true;
  const log = document.createElement('div');
  log.className = 'dn-console-log';
  const form = document.createElement('form');
  form.className = 'dn-console-form';
  form.autocomplete = 'off';
  const prompt = document.createElement('span');
  prompt.className = 'dn-console-prompt';
  prompt.textContent = '>';
  const input = document.createElement('input');
  input.className = 'dn-console-input';
  input.type = 'text';
  input.maxLength = MAX_LEN;
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('aria-label', 'Commande');
  form.append(prompt, input);
  box.append(log, form);
  parent.append(box);

  const history = []; let hIndex = -1;
  /** Une ligne dans la console : `kind` = 'cmd' (ce que j'ai tapé), 'ok', 'err' ou 'info'. Toujours du texte brut. */
  function print(text, kind = 'info') {
    const line = document.createElement('div');
    line.className = `dn-console-line is-${kind}`;
    line.textContent = String(text ?? '').slice(0, 300);
    log.append(line);
    while (log.childElementCount > MAX_LINES) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  function open(on) {
    box.hidden = !on;
    if (on) { if (!log.childElementCount) print('Console. Tape une commande, Entrée pour l\'envoyer ; Échap pour fermer.'); setTimeout(() => input.focus(), 0); }
    else input.blur();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
    input.value = '';
    if (!text) return;
    print(text, 'cmd');
    history.unshift(text); history.length = Math.min(history.length, 20); hIndex = -1;
    onSend?.(text);
  });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // (ni la caméra, ni les raccourcis du jeu, ni Échap qui désélectionne)
    if (e.key === 'Escape' || e.code === 'F4') { e.preventDefault(); open(false); return; }
    if (e.key === 'ArrowUp' && history.length) { e.preventDefault(); hIndex = Math.min(history.length - 1, hIndex + 1); input.value = history[hIndex]; }
    if (e.key === 'ArrowDown') { e.preventDefault(); hIndex = Math.max(-1, hIndex - 1); input.value = hIndex >= 0 ? history[hIndex] : ''; }
  });
  for (const ev of ['keyup', 'keypress']) input.addEventListener(ev, (e) => e.stopPropagation());
  box.addEventListener('pointerdown', (e) => e.stopPropagation()); // (un clic dans la console ne sélectionne rien sur la carte)
  const onKey = (e) => { if (e.code === 'F4') { e.preventDefault(); open(box.hidden); } };
  window.addEventListener('keydown', onKey);

  return {
    print,
    /** La réponse du serveur à une commande : { ok, text }. */
    receive(msg) { print(msg?.text, msg?.ok ? 'ok' : 'err'); },
    dispose() { window.removeEventListener('keydown', onKey); box.remove(); },
  };
}
