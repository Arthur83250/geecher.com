// Étape 601 (sorti de game.js) : le bouton du SON (étape 175 : un haut-parleur, à droite de la pause). Étape 179 : un clic
// déplie vers la droite un curseur de volume (musique et effets ensemble) ; à 0, le haut-parleur est barré. Un clic ailleurs
// le replie.

import { getVolume, setVolume, onVolumeChange } from '../../../sound.js';

const SPEAKER = '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/>';
const wave = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;
const ICONS = {
  off: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.5 9.5l5 5M20.5 9.5l-5 5')}</svg>`,
  low: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.2 9a4 4 0 0 1 0 6')}</svg>`,
  high: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.2 9a4 4 0 0 1 0 6M17.6 6.6a7.4 7.4 0 0 1 0 10.8')}</svg>`,
};

/** Renvoie { element, dispose() }. */
export function createVolumeControl() {
  const box = document.createElement('div');
  box.className = 'dn-volume';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dn-volume-btn';
  btn.title = 'Volume';
  btn.setAttribute('aria-label', 'Volume');
  btn.setAttribute('aria-expanded', 'false');
  const slide = document.createElement('div');
  slide.className = 'dn-volume-slide';
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.step = '1';
  range.setAttribute('aria-label', 'Volume du son');
  range.tabIndex = -1;
  slide.append(range);
  box.append(btn, slide);
  let icon = '';
  const show = (v) => {
    const next = v <= 0 ? 'off' : v < 0.5 ? 'low' : 'high';
    if (next !== icon) { icon = next; btn.innerHTML = ICONS[next]; }
    btn.classList.toggle('is-muted', v <= 0);
    const pct = String(Math.round(v * 100));
    if (range.value !== pct) range.value = pct;
    range.style.setProperty('--fill', `${pct}%`);
    range.title = `Volume : ${pct} %`;
  };
  show(getVolume());
  const offChange = onVolumeChange(show);
  const open = (on) => {
    box.classList.toggle('is-open', on);
    btn.setAttribute('aria-expanded', String(on));
    range.tabIndex = on ? 0 : -1;
  };
  btn.addEventListener('click', () => open(!box.classList.contains('is-open')));
  range.addEventListener('input', () => setVolume(Number(range.value) / 100));
  const closeOutside = (e) => { if (box.classList.contains('is-open') && !box.contains(e.target)) open(false); };
  document.addEventListener('pointerdown', closeOutside, true);
  return {
    element: box,
    dispose() { offChange(); document.removeEventListener('pointerdown', closeOutside, true); box.remove(); },
  };
}
