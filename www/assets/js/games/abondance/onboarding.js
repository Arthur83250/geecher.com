// Didacticiel (onboarding, étape 123). Des étapes courtes, chacune une fenêtre au milieu de l'écran (un message, « OK » et
// « Ignorer le didacticiel ») et, sur la carte, ce dont parle le message : une flèche verte qui monte et descend au-dessus de
// l'élément et un cercle vert en pointillés qui tourne autour.
//   - « OK » ferme la fenêtre : l'étape est faite, les suivantes s'afficheront le moment venu ;
//   - « Ignorer le didacticiel » : plus aucune étape jusqu'à la fin de la partie.
// Dans les deux cas, la flèche et le cercle s'effacent progressivement en 2 s. L'état ne vaut que pour la partie en cours :
// à chaque nouvelle partie, le didacticiel repart de zéro (étape 126).
//
// Étapes :
//   'cc'   : dès le début de la partie (étape 160) -> exploiter une forêt : clic droit dessus, « Exploiter » (plus besoin de
//            sélectionner le centre) ; un clic gauche sur une ressource montre sa production ; la flèche montre la forêt ;
//   'army' : la première fois qu'il sélectionne une armée (étape 124) -> déplacer / attaquer ; la flèche suit l'armée ;
//   'sell' : sa première exploitation est prête (étape 155 ; avant : 50 bois) -> vendre ses ressources ; « Commerce » mis en évidence ;
//   'barracksWalk' : centre au dernier niveau (étape 162) -> la caserne se déplace comme une armée ; la flèche la suit ;
//   'workers' : après « Commerce » (étape 155), dès qu'il a de quoi payer 5 ouvriers -> les acheter dans « Main-d'œuvre » ; la
//     fenêtre en haut à droite est mise en évidence.
// Une nouvelle étape qui arrive alors qu'une fenêtre est encore ouverte la remplace (l'ancienne compte comme faite).

import * as THREE from 'three';
import { createZoneRing } from './zone-ring.js';
import { playSfx, preloadSfx, playVoice, stopVoice, preloadVoices, pauseVoice, resumeVoice } from '../../sound.js';

/** Étape 190 : sons de l'interface du didacticiel (une fenêtre qui apparaît, un clic sur ses boutons). */
const SFX_NOTIF = new URL('../../../audio/abondance/ui/notification.mp3', import.meta.url).href;
const SFX_BUTTON = new URL('../../../audio/abondance/ui/bouton.mp3', import.meta.url).href;
import { noFog } from './fog-of-war.js';
import { getPref, setPref, onPrefChange } from '../../prefs.js'; // (étape 303 : « Didacticiel » dans les paramètres)

const FADE_MS = 2000;
const GREEN = '#46e36b';

// Étape 211 : les textes suivent mot pour mot la voix off (audio/abondance/voix/<homme|femme>/<étape>.mp3)
const STEPS = {
  cc: {
    title: 'Exploiter une forêt',
    text: 'Pour exploiter une forêt, fais un clic droit sur une forêt de ta zone d\'influence, puis choisis « Exploiter » : tes ouvriers partent la construire. Un clic gauche sur une ressource affiche ce qu\'elle produit.',
  },
  army: {
    title: 'Ton armée',
    text: 'Pour déplacer ton armée, sélectionne-la, puis fais un clic droit sur un endroit de la carte. Fais un clic droit sur un ennemi ou un bâtiment, puis choisis « Attaquer » pour cibler ton ennemi.',
  },
  sell: {
    title: 'Première exploitation : le commerce',
    text: 'Bravo ! Ta première exploitation est prête : elle produit des ressources. Vends-les dans le panneau « Commerce », en bas à gauche, pour obtenir de l\'or, ce qui te permettra ensuite d\'acheter des bâtiments, des armées et des ouvriers supplémentaires.',
  },
  barracksWalk: {
    title: 'Ta caserne se déplace comme une armée',
    text: 'Ton centre est au dernier niveau : tes casernes se déplacent sur leurs pattes d\'araignée. Sélectionne une caserne, puis fais un clic droit sur la carte : elle s\'y rendra, n\'importe où, même hors de ta zone d\'influence. Elle avance très lentement et continue de produire en marchant.',
  },
  boulder: { // (étape 201 : à la 1re sélection d'un rocher posé sur une ressource)
    title: 'Un rocher destructible',
    text: 'Ce rocher recouvre une ressource : tant qu\'il est là, cette ressource est inexploitable. Sélectionne une armée, fais un clic droit sur le rocher et choisis « Attaquer » : une fois détruit, la ressource apparaît et tu peux l\'exploiter.',
  },
  workers: {
    title: 'Acheter des ouvriers',
    text: 'Avec ton or, achète des ouvriers dans le panneau « Commerce », en bas à gauche. Il en faut pour chaque nouvelle exploitation, caserne ou tour d\'influence.',
  },
};
const VOICE_DIR = '/assets/audio/abondance/voix/';
const voiceUrl = (who, id) => `${VOICE_DIR}${who === 'femme' ? 'femme' : 'homme'}/${id}.mp3`;

// (Avant l'étape 126, l'état était gardé dans le navigateur : on efface cette ancienne clé.)
try { localStorage.removeItem('dn-onboarding'); } catch { /* navigation privée */ }

/** Flèche verte (pointe vers le bas), en low poly : une tige et une pointe. */
function makeArrow(material) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.2, 6), material);
  shaft.position.y = 2.1;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.3, 6).rotateX(Math.PI), material);
  tip.position.y = 0.65;
  g.add(shaft, tip);
  return g;
}

/**
 * container : l'élément du jeu (la fenêtre s'y ajoute) ; scene, groundY : la scène 3D ; camera : pour l'épaisseur du cercle.
 */
export function createOnboarding({ container, scene, groundY = 0, camera, canvas, voiceOf = () => 'homme' }) { // voiceOf : 'homme' | 'femme' (le Dieu-roi de son équipe)
  let state = {}; // pour cette partie seulement : { skipped: true } | { done: { cc: true, … } }
  const isDone = (id) => !getPref('onboarding') || !!state.skipped || !!state.done?.[id]; // (étape 303 : décoché dans les paramètres = ignoré)

  // ----- La fenêtre -----
  const box = document.createElement('div');
  box.className = 'dn-onboard';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  const title = document.createElement('h3');
  title.className = 'dn-onboard-title';
  const text = document.createElement('p');
  text.className = 'dn-onboard-text';
  const row = document.createElement('div');
  row.className = 'dn-onboard-actions';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'secondary dn-onboard-skip';
  skip.textContent = 'Ignorer le didacticiel';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'dn-onboard-ok';
  ok.textContent = 'OK';
  row.append(skip, ok);
  box.append(title, text, row);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation());
  container.append(box);

  // ----- Ce qu'on montre sur la carte : flèche qui monte et descend, cercle vert en pointillés qui tourne -----
  const arrowMat = noFog(new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0, depthWrite: false }));
  const arrow = makeArrow(arrowMat);
  arrow.visible = false;
  arrow.renderOrder = 5;
  scene.add(arrow);
  const ring = createZoneRing({ scene, groundY });
  let spot = null;     // { x, z, radius, height, follow? } ; follow() -> { x, z } : un élément qui bouge (une armée)
  let fadeFrom = null; // début de l'effacement (performance.now())
  let current = null;  // étape affichée
  let suspended = false, pending = null; // (étape 259 : pause pendant l'annonce d'une phase ; étape demandée entre-temps)

  // La fenêtre se déplace à la souris (on l'attrape n'importe où, sauf sur ses boutons) ; elle reste dans l'écran et garde
  // sa place pour les étapes suivantes de la partie (étape 128). Par défaut : au milieu de l'écran.
  let pos = null; // centre de la fenêtre (px, dans le conteneur) ; null : au milieu
  const place = () => {
    if (!pos) { box.style.left = ''; box.style.top = ''; return; }
    const k = container.getBoundingClientRect(), w = box.offsetWidth / 2, h = box.offsetHeight / 2;
    pos.x = Math.min(Math.max(pos.x, w + 4), k.width - w - 4);
    pos.y = Math.min(Math.max(pos.y, h + 4), k.height - h - 4);
    box.style.left = `${pos.x}px`; box.style.top = `${pos.y}px`;
  };
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const k = container.getBoundingClientRect(), b = box.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - (b.left + b.width / 2), dy: e.clientY - (b.top + b.height / 2), k };
    box.setPointerCapture(e.pointerId);
    box.classList.add('is-dragging');
    e.preventDefault();
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    pos = { x: e.clientX - drag.dx - drag.k.left, y: e.clientY - drag.dy - drag.k.top };
    place();
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) { drag = null; box.classList.remove('is-dragging'); } };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  // Élément de l'interface mis en évidence pendant l'étape (étape 143 : le panneau « Commerce »)
  let focused = null;
  const setFocus = (el) => { focused?.classList.remove('dn-onboard-focus'); focused = el ?? null; focused?.classList.add('dn-onboard-focus'); };

  function close(skipAll) {
    if (!current) return;
    setFocus(null);
    state = skipAll ? { skipped: true } : { ...state, done: { ...(state.done ?? {}), [current]: true } };
    current = null;
    box.hidden = true;
    fadeFrom = performance.now(); // la flèche et le cercle s'effacent en 2 s
  }
  ok.addEventListener('click', () => { playSfx(SFX_BUTTON, { volume: 0.8 }); close(false); });
  skip.addEventListener('click', () => { playSfx(SFX_BUTTON, { volume: 0.8 }); stopVoice(); close(true); setPref('onboarding', false); }); // (didacticiel ignoré : la voix se tait ; étape 303 : décoché dans les paramètres)
  // Étape 303 : la case « Didacticiel » des paramètres — décochée, la fenêtre en cours se ferme ; recochée, les étapes reprennent
  const offPref = onPrefChange((k, v) => {
    if (k !== 'onboarding') return;
    if (!v && current) { stopVoice(); close(true); }
    if (v) state = { ...state, skipped: false };
  });
  preloadSfx([SFX_NOTIF, SFX_BUTTON]);
  let voicesLoaded = null;
  const preloadVoice = () => { const who = voiceOf(); if (voicesLoaded === who) return; voicesLoaded = who; preloadVoices(Object.keys(STEPS).map((id) => voiceUrl(who, id))); };

  return {
    /**
     * Montre l'étape `id` si elle n'a pas encore été faite (ni le didacticiel ignoré). `at` : { x, z, radius, height } de
     * l'élément à montrer sur la carte (ou null) ; avec `follow` (-> { x, z } ou null), la flèche et le cercle le suivent.
     * Renvoie true si l'étape s'affiche.
     */
    show(id, at, { highlight = null } = {}) {
      if (isDone(id) || current === id || !STEPS[id]) return false;
      if (suspended) { pending = [id, at, { highlight }]; return false; } // (étape 259 : après l'annonce de la phase)
      preloadVoice();
      if (current) state = { ...state, done: { ...(state.done ?? {}), [current]: true } }; // l'ancienne fenêtre est remplacée
      current = id;
      title.textContent = STEPS[id].title;
      text.textContent = STEPS[id].text;
      box.hidden = false;
      playSfx(SFX_NOTIF, { volume: 0.5 }); // (étape 190 : une nouvelle fenêtre du didacticiel)
      playVoice(voiceUrl(voiceOf(), id)); // (étape 211 : la voix off ; la précédente, si elle parlait encore, s'éteint en fondu)
      place();
      spot = at;
      fadeFrom = null;
      if (spot) { arrow.visible = true; arrowMat.opacity = 1; ring.setCap(1); }
      else { arrow.visible = false; ring.hide(); } // (rien à montrer sur la carte : on retire ceux d'une étape remplacée)
      setFocus(highlight);
      ok.focus({ preventScroll: true });
      return true;
    },
    isDone,
    /**
     * Étape 259 : en pause pendant l'annonce d'une phase (true) — la fenêtre se cache, la voix s'interrompt ; à la reprise
     * (false), elle revient et la voix reprend où elle en était (une étape demandée entre-temps s'affiche alors).
     */
    suspend(on) {
      if (on === suspended) return;
      suspended = on;
      if (on) { if (current) { box.hidden = true; pauseVoice(); } return; }
      if (current) { box.hidden = false; place(); resumeVoice(); }
      const p = pending;
      pending = null;
      if (p) this.show(...p);
    },
    /** À chaque image : la flèche monte et descend, le cercle tourne, l'effacement progresse. */
    update(seconds, dt) {
      if (spot) {
        const p = spot.follow?.();
        if (p) { spot.x = p.x; spot.z = p.z; }
        const fade = fadeFrom === null ? 1 : Math.max(0, 1 - (performance.now() - fadeFrom) / FADE_MS);
        arrow.position.set(spot.x, groundY + (spot.height ?? 3) + 0.8 + Math.abs(Math.sin(seconds * 3)) * 1.4, spot.z);
        arrow.rotation.y = seconds * 1.2;
        arrowMat.opacity = fade;
        const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
        ring.show(spot.x, spot.z, spot.radius ?? 5, GREEN, ppm);
        ring.setCap(fade);
        if (fade <= 0) { spot = null; arrow.visible = false; ring.hide(); }
      }
      ring.update(seconds, dt);
    },
    /** (Tests et réglages) : tout remettre à zéro. */
    /** Étape 211 : précharge les voix off (celles du Dieu-roi de son équipe). */
    preloadVoices: () => preloadVoice(),
    /** Étape 201 : une fenêtre est-elle ouverte ? */
    isOpen: () => !!current,
    reset() { state = {}; },
    dispose() {
      offPref();
      setFocus(null);
      box.remove();
      scene.remove(arrow);
      arrow.traverse((o) => o.geometry?.dispose());
      arrowMat.dispose();
      ring.dispose();
    },
  };
}
