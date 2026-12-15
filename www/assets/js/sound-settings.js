// Étape 253 : la roue crantée en haut à droite de la partie (après « Quitter le salon ») — les réglages du son par famille :
// musique, voix, effets sonores (le volume général reste sur le bouton haut-parleur, en haut à gauche).

import { getMix, setMix, onMixChange, DEFAULT_SOUND_MIX } from './sound.js';
import { getPref, setPref, onPrefChange } from './prefs.js';

// Étape 303 : les PARAMÈTRES — le son, et l'affichage (didacticiel, jauges de vie sur la carte). La fenêtre s'ouvre au premier plan,
// au centre de l'écran ; si le panneau « Partie en pause » est affiché, elle se place juste en dessous.
export const settingsSection = (text) => { const h = document.createElement('p'); h.className = 'snd-settings-section'; h.textContent = text; return h; };
const CHECKS = [
  { key: 'onboarding', label: 'Didacticiel', note: 'Les fenêtres d\'aide au fil de la partie' },
  { key: 'hpBars', label: 'Jauges de vie sur la carte', note: 'Au-dessus des bâtiments et des armées' },
  { key: 'zones', label: 'Montrer la zone d\'influence', note: 'Les cercles en pointillés autour du centre, des tours et des armées' }, // (étape 566)
];

// Étape 657 : un jeu peut remplacer la partie « Affichage » par ses propres réglages (le Grand Pillage : ses touches) —
// setGameSettings(élément), puis setGameSettings(null) en quittant la partie.
let current = null; // { display, custom } : le panneau ouvert dans la page
export function setGameSettings(el) {
  if (!current) return;
  current.custom.replaceChildren(...(el ? [el] : []));
  current.custom.style.display = el ? 'flex' : 'none';
  current.display.style.display = el ? 'none' : 'flex';
}

const ROWS = [
  { kind: 'music', label: 'Musique' },
  { kind: 'voice', label: 'Voix' },
  { kind: 'sfx', label: 'Effets sonores' },
];

const GEAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03Z"/></svg>';

/** Ajoute la roue crantée et son panneau à `parent` (la rangée de boutons en haut à droite de la partie). */
export function createSoundSettings(parent) {
  const box = document.createElement('div');
  box.className = 'snd-settings';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'secondary snd-settings-btn';
  btn.title = 'Paramètres';
  btn.setAttribute('aria-label', 'Paramètres');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = GEAR;
  const panel = document.createElement('div');
  panel.className = 'snd-settings-panel';
  panel.hidden = true;
  const title = document.createElement('p');
  title.className = 'snd-settings-title';
  title.textContent = 'Paramètres';
  const section = (text) => { const h = document.createElement('p'); h.className = 'snd-settings-section'; h.textContent = text; return h; };
  panel.append(title, section('Son'));

  const inputs = {};
  for (const { kind, label } of ROWS) {
    const row = document.createElement('label');
    row.className = 'snd-settings-row';
    const name = document.createElement('span');
    name.textContent = label;
    const value = document.createElement('span');
    value.className = 'snd-settings-value';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.step = '1';
    range.setAttribute('aria-label', label);
    range.addEventListener('input', () => setMix(kind, Number(range.value) / 100));
    row.append(name, range, value);
    panel.append(row);
    inputs[kind] = { range, value };
  }
  const note = document.createElement('p');
  note.className = 'snd-settings-note';
  note.textContent = 'Le volume général se règle avec le haut-parleur, en haut à gauche.';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'snd-settings-reset';
  reset.textContent = 'Valeurs par défaut';
  reset.addEventListener('click', () => { for (const [k, v] of Object.entries(DEFAULT_SOUND_MIX)) setMix(k, v); });
  const display = document.createElement('div');
  const custom = document.createElement('div');
  display.style.cssText = custom.style.cssText = 'display:flex;flex-direction:column;gap:.7rem';
  custom.style.display = 'none';
  panel.append(note, reset, display, custom);
  current = { display, custom };
  display.append(section('Affichage'));
  const checks = {};
  for (const { key, label, note: help } of CHECKS) {
    const row = document.createElement('label');
    row.className = 'snd-settings-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!getPref(key);
    cb.addEventListener('change', () => setPref(key, cb.checked));
    const txt = document.createElement('span');
    const strong = document.createElement('span');
    strong.textContent = label;
    const small = document.createElement('small');
    small.textContent = help;
    txt.append(strong, small);
    row.append(cb, txt);
    display.append(row);
    checks[key] = cb;
  }
  onPrefChange((k, v) => { if (checks[k]) checks[k].checked = !!v; }); // (ex. : « Ignorer le didacticiel » le décoche)

  const show = (mix) => {
    for (const [k, { range, value }] of Object.entries(inputs)) {
      const pct = Math.round((mix[k] ?? 0) * 100);
      range.value = String(pct);
      range.style.setProperty('--fill', `${pct}%`);
      value.textContent = `${pct} %`;
    }
  };
  show(getMix());
  onMixChange(show);

  // Au premier plan, au centre de l'écran (sous le panneau « Partie en pause » s'il est affiché) : la fenêtre est posée dans la vue
  // de la partie (pas dans la rangée de boutons) et replacée à chaque image tant qu'elle est ouverte.
  let raf = 0;
  const place = () => {
    const pause = document.querySelector('.dn-paused:not([hidden])');
    const r = pause?.getBoundingClientRect();
    if (r && r.height) { panel.style.top = `${Math.round(r.bottom + 12)}px`; panel.classList.add('is-below'); }
    else { panel.style.top = ''; panel.classList.remove('is-below'); }
    raf = requestAnimationFrame(place);
  };
  const setOpen = (on) => {
    panel.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    box.classList.toggle('is-open', on);
    cancelAnimationFrame(raf);
    if (on) place();
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(panel.hidden); });
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  panel.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { setOpen(false); btn.focus(); } }); // (les flèches règlent le curseur, pas la carte)
  document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target) && !panel.contains(e.target)) setOpen(false); });
  box.append(btn);
  parent.append(box);
  (parent.closest('.game-view') ?? document.body).append(panel); // (étape 303 : au centre de l'écran, par-dessus tout)
  return { close: () => setOpen(false) };
}
