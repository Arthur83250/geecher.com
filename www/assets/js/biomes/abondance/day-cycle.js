// Étape 258 : le cycle du temps (zones.cyclePhaseAt) — l'ambiance de la carte suit les trois phases, en boucle :
//   1. Abondance  : la carte telle quelle, en plein jour ;
//   2. Crépuscule : coucher de soleil — lumière très orangée, soleil bas (ombres longues, décalées) ;
//   3. Obscurité  : la nuit — lumière froide et faible, la carte sombre.
// Le passage d'une ambiance à l'autre se fait en douceur, au début de chaque phase. À chaque nouvelle phase, son numéro et son
// nom s'affichent en grand au centre de l'écran, puis s'estompent.

import * as THREE from 'three';
import { cyclePhaseAt, CYCLE_PHASES } from './zones.js';
import { setPlayerGlow, glowFor } from './player-glow.js';

const BLEND_MS = 25000; // durée du fondu d'une ambiance à la suivante (au début de chaque phase)

// Lumière du ciel (haut, bas, intensité), du soleil (couleur, intensité, direction d'où il éclaire), force des ombres,
// et deux voiles par-dessus la scène (ils teintent aussi la mer et le fond) : un voile chaud (« lumière douce » : il dore sans
// assombrir) et un voile sombre (« produit » : il assombrit), chacun avec son opacité
const MOODS = {
  abondance: { sky: '#dff3ff', ground: '#4a6b3a', hemi: 1.35, sun: '#fff1d6', sunI: 2.2, dir: [-60, 110, 80], shadow: 0.8, warm: 0, dark: 0, night: 0 },
  crepuscule: { sky: '#ffc493', ground: '#7d5a3e', hemi: 1.25, sun: '#ffa868', sunI: 2.7, dir: [-150, 42, 40], shadow: 0.85, warm: 0.6, dark: 0.04, night: 0 }, // (étape 420 : moins orangé, plus blanc)
  obscurite: { sky: '#4c64a3', ground: '#1f2338', hemi: 0.82, sun: '#b3c4ff', sunI: 1.1, dir: [70, 120, -50], shadow: 0.55, warm: 0, dark: 0.3, night: 1 }, // (étape 420 : un peu plus claire) // (night : l'eau devient violette — étape 262)
};

const _a = new THREE.Color(), _b = new THREE.Color();
const ease = (k) => k * k * (3 - 2 * k);
const mixColor = (out, c1, c2, k) => out.copy(_a.set(c1)).lerp(_b.set(c2), k);

/**
 * @param {object} o
 * @param {HTMLElement} o.container la scène (le voile se pose juste au-dessus du canevas, sous l'interface)
 * @param {HTMLCanvasElement} o.canvas
 * @param {THREE.HemisphereLight} o.hemi
 * @param {THREE.DirectionalLight} o.sun
 * @param {{ setDirection(x, y, z): void }} o.shadows
 * @param {(index: number, loop: number) => void} [o.onPhase]  étape 259 : on entre dans une phase (sa musique) — aussi avant
 *   le début du cycle (la phase 1, pas encore annoncée), et à une reconnexion
 * @param {(on: boolean) => void} [o.onAnnounce]  étape 259 : le titre d'une phase s'affiche (true) / a disparu (false)
 */
export function createDayCycle({ container, canvas, hemi, sun, shadows, onPhase = null, onAnnounce = null, onNight = null }) { // onNight(0..1) : étape 262, l'eau violette
  const warmVeil = document.createElement('div');
  warmVeil.className = 'dn-cycle-veil is-warm';
  const darkVeil = document.createElement('div');
  darkVeil.className = 'dn-cycle-veil is-dark';
  canvas.after(warmVeil, darkVeil);
  const banner = document.createElement('div');
  banner.className = 'dn-cycle-banner';
  banner.hidden = true;
  const num = document.createElement('span');
  num.className = 'dn-cycle-num';
  const name = document.createElement('strong');
  name.className = 'dn-cycle-name';
  banner.append(num, name);
  container.append(banner);

  let lastKey = null, hideTimer = null, phaseKey = null;
  let lastSig = '';

  function announce(index) {
    num.textContent = `Phase ${index + 1}`;
    name.textContent = CYCLE_PHASES[index].name;
    banner.dataset.phase = CYCLE_PHASES[index].id;
    banner.hidden = false;
    banner.classList.remove('is-on');
    void banner.offsetWidth; // (relance l'animation)
    banner.classList.add('is-on');
    clearTimeout(hideTimer);
    onAnnounce?.(true);
    hideTimer = setTimeout(() => { banner.hidden = true; banner.classList.remove('is-on'); onAnnounce?.(false); }, 5200);
  }

  /** Applique l'ambiance du moment. `elapsedMs` : temps de jeu depuis le début du cycle (null : pas encore commencé). */
  function apply(elapsedMs) {
    const c = cyclePhaseAt(elapsedMs ?? 0);
    const now = MOODS[c.phase.id];
    const prev = MOODS[CYCLE_PHASES[(c.index + CYCLE_PHASES.length - 1) % CYCLE_PHASES.length].id];
    const first = c.loop === 0 && c.index === 0; // (début de partie : déjà en plein jour)
    const k = first ? 1 : ease(Math.min(1, c.into / BLEND_MS));
    const sig = `${c.index}:${k.toFixed(3)}`;
    if (sig === lastSig) return c;
    lastSig = sig;
    mixColor(hemi.color, prev.sky, now.sky, k);
    mixColor(hemi.groundColor, prev.ground, now.ground, k);
    hemi.intensity = prev.hemi + (now.hemi - prev.hemi) * k;
    mixColor(sun.color, prev.sun, now.sun, k);
    sun.intensity = prev.sunI + (now.sunI - prev.sunI) * k;
    sun.shadow.intensity = prev.shadow + (now.shadow - prev.shadow) * k;
    shadows?.setDirection(...prev.dir.map((v, i) => v + (now.dir[i] - v) * k));
    warmVeil.style.opacity = String(prev.warm + (now.warm - prev.warm) * k);
    darkVeil.style.opacity = String(prev.dark + (now.dark - prev.dark) * k);
    onNight?.(prev.night + (now.night - prev.night) * k);
    setPlayerGlow(glowFor(hemi.intensity, sun.intensity, prev.dark + (now.dark - prev.dark) * k, prev.warm + (now.warm - prev.warm) * k)); // (étape 303 : la couleur du joueur reste lisible)
    return c;
  }

  return {
    /**
     * À chaque image. `elapsedMs` : temps de jeu depuis le début du cycle (pauses exclues), ou null avant le début de la partie.
     * Le titre de la phase s'affiche quand on y entre (pas à une reconnexion en pleine phase).
     */
    update(elapsedMs) {
      const c = apply(elapsedMs);
      const pk = `${c.loop}:${c.index}`;
      if (pk !== phaseKey) { phaseKey = pk; onPhase?.(c.index, c.loop); } // (avant le cycle : la phase 1, déjà)
      if (elapsedMs === null || elapsedMs < 0) return;
      const key = `${c.loop}:${c.index}`;
      if (key !== lastKey) {
        if (lastKey !== null || c.into < 8000) announce(c.index);
        lastKey = key;
      }
    },
    /** La phase en cours (pour plus tard : ses conséquences sur le jeu). */
    phaseAt: (elapsedMs) => cyclePhaseAt(elapsedMs),
    dispose() { if (!banner.hidden) onAnnounce?.(false); clearTimeout(hideTimer); warmVeil.remove(); darkVeil.remove(); banner.remove(); },
  };
}
