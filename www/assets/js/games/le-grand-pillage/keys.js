// Le Grand Pillage (étape 657) : les touches d'action, modifiables dans les Paramètres (la roue crantée). Un clic sur une touche
// la met en attente ; la touche suivante du clavier la remplace (lettres, chiffres, flèches, espace : pas de caractère spécial ;
// Échap annule). Une touche déjà prise par une autre action lui est échangée. Gardées dans le navigateur (localStorage).
// Les touches sont repérées par leur POSITION (e.code : « KeyW » est le Z d'un clavier AZERTY) ; leur nom affiché est celui du
// clavier du joueur quand le navigateur le donne.

import { settingsSection } from '../../sound-settings.js';

const STORE = 'gp-keys';
export const ACTIONS = [
  { id: 'up', label: 'Avancer', code: 'KeyW' },
  { id: 'left', label: 'Aller à gauche', code: 'KeyA' },
  { id: 'down', label: 'Reculer', code: 'KeyS' },
  { id: 'right', label: 'Aller à droite', code: 'KeyD' },
  { id: 'aim', label: 'Viser plus près / plus loin (maintenir)', code: 'KeyF' },
  { id: 'boost', label: 'Boost (maintenir)', code: 'Space' }, // (étape 662)
  { id: 'shield', label: 'Bouclier', code: 'KeyE' }, // (étape 730 : les capacités actives ramassées)
  { id: 'lightning', label: 'Éclair', code: 'KeyR' },
];
// (non modifiables : la souris)
const FIXED = [
  ['Orienter la tourelle', 'Souris'],
  ['Tirer', 'Clic gauche'],
  ['Mitraillage', 'Clic gauche maintenu'], // (étape 730)
  ['Zoomer', 'Molette'],
];
/** Les touches acceptées : lettres, chiffres, flèches, espace. */
export const allowedCode = (code) => /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space)$/.test(code ?? '');
// Le nom d'une touche par défaut, si le navigateur ne donne pas la disposition du clavier (un clavier AZERTY : le site est français)
const AZERTY = { KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W', Semicolon: 'M' };
const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espace' };
let layout = null; // (la disposition du clavier, si le navigateur la donne : Chrome, Edge)
const layoutReady = navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; }).catch(() => {}) ?? Promise.resolve();

export function keyName(code) {
  if (ARROWS[code]) return ARROWS[code];
  if (/^Digit/.test(code)) return code.slice(5);
  const l = layout?.get(code);
  if (l && /^[a-z0-9]$/i.test(l)) return l.toUpperCase();
  return AZERTY[code] ?? code.replace(/^Key/, '');
}

/** Les touches du joueur : { up, left, down, right, aim } -> e.code. */
export function loadKeys() {
  const keys = Object.fromEntries(ACTIONS.map((a) => [a.id, a.code]));
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    for (const a of ACTIONS) if (allowedCode(saved[a.id])) keys[a.id] = saved[a.id];
  } catch { /* rien */ }
  const seen = new Set(); // (deux actions sur une même touche : on revient aux touches par défaut)
  for (const id of Object.keys(keys)) { if (seen.has(keys[id])) return Object.fromEntries(ACTIONS.map((a) => [a.id, a.code])); seen.add(keys[id]); }
  return keys;
}

/** Le bloc « Touches » des Paramètres. onChange(keys) à chaque changement. Rend { element, dispose }. */
export function createKeySettings(onChange) {
  let keys = loadKeys();
  let waiting = null; // l'action en attente d'une touche
  const element = document.createElement('div');
  element.style.cssText = 'display:flex;flex-direction:column;gap:.45rem';
  const buttons = {};
  const row = (label, btn) => {
    const r = document.createElement('div');
    r.className = 'snd-key-row';
    const name = document.createElement('span');
    name.textContent = label;
    r.append(name, btn);
    return r;
  };
  element.append(settingsSection('Touches'));
  const refresh = () => {
    for (const a of ACTIONS) {
      const b = buttons[a.id];
      b.textContent = waiting === a.id ? '…' : keyName(keys[a.id]);
      b.classList.toggle('is-waiting', waiting === a.id);
      b.title = waiting === a.id ? 'Appuie sur une lettre, un chiffre, une flèche ou Espace (Échap : annuler)' : 'Cliquer pour changer la touche';
    }
  };
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify(keys)); } catch { /* rien */ }
    onChange?.({ ...keys });
  };
  for (const a of ACTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'snd-key';
    b.addEventListener('click', () => { waiting = waiting === a.id ? null : a.id; refresh(); });
    b.addEventListener('blur', () => { if (waiting === a.id) { waiting = null; refresh(); } });
    b.addEventListener('keydown', (e) => {
      if (waiting !== a.id) return;
      e.preventDefault();
      e.stopPropagation(); // (Échap ne ferme pas les Paramètres : il annule)
      if (e.code === 'Escape') { waiting = null; refresh(); return; }
      if (!allowedCode(e.code) || e.ctrlKey || e.metaKey || e.altKey) return; // (une touche spéciale : on attend encore)
      const other = ACTIONS.find((o) => o.id !== a.id && keys[o.id] === e.code);
      if (other) keys[other.id] = keys[a.id]; // (échange)
      keys[a.id] = e.code;
      waiting = null;
      refresh();
      save();
    });
    buttons[a.id] = b;
    element.append(row(a.label, b));
  }
  for (const [label, what] of FIXED) {
    const b = document.createElement('span');
    b.className = 'snd-key is-fixed';
    b.textContent = what;
    element.append(row(label, b));
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'snd-settings-reset';
  reset.textContent = 'Touches par défaut';
  reset.addEventListener('click', () => {
    keys = Object.fromEntries(ACTIONS.map((a) => [a.id, a.code]));
    waiting = null;
    refresh();
    save();
  });
  element.append(reset);
  refresh();
  layoutReady.then(refresh);
  return { element, dispose() { waiting = null; } };
}
