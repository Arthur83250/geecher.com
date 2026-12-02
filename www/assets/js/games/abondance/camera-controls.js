// Caméra isométrique (orthographique, sans perspective), carte alignée sur l'écran, déplacée à la souris :
//   - clic molette maintenu : la carte suit le curseur, comme si on la tenait ("grab") (étape 87 : le clic gauche sert à
//     la sélection, le clic droit aux ordres) ;
//   - flèches du clavier, ZQSD (WASD en QWERTY), ou la souris au bord de l'écran : la carte défile ;
//   - molette : zoom, centré sur le curseur (c'est le "déplacement en profondeur" d'une vue isométrique) ;
//   - touche Origine : retour à la vue d'ensemble ;
//   - tactile : deux doigts pour glisser et zoomer (un doigt : sélection).
// Les mouvements sont amortis (la caméra rejoint sa cible en douceur) et bornés à la carte :
// plus on est dézoomé, moins on peut s'éloigner du centre.

import * as THREE from 'three';

const AZIMUTH = 0;                              // 0° : la carte est alignée sur l'écran (nord en haut, est à droite)
const ELEVATION = Math.PI / 4;                  // 45° d'inclinaison (30° = plus rasant, 60° = plus vu du dessus)
const SIN_E = Math.sin(ELEVATION);
const CAM_DISTANCE = 800;

export const ZOOM_MIN = 1;   // 1 = toute la carte à l'écran
export const ZOOM_MAX = 16;  // (étape 247 : on peut zoomer plus de deux fois plus près qu'avant — 7)
export const ZOOM_FREE_MAX = 60; // (étape 446 : « view on » — on peut zoomer encore bien plus près)
export const ZOOM_REF = 7;   // zoom « rapproché » de référence (limites de défilement, sons) : au-delà, rien ne change
/**
 * Étape 359 : pendant la partie, on ne dézoome plus jusqu'à la vue d'ensemble — au plus loin, on voit environ 136 m de large
 * (une zone d'influence de départ et ses alentours) : demi-largeur et demi-hauteur visibles au plus (m, à l'écran). La vue
 * d'ensemble reste possible pendant le placement (setZoomLimit).
 */
export const MAX_VIEW_HALF_W = 100;
export const MAX_VIEW_HALF_H = 60;

const PAN_SMOOTH = 14;   // plus grand = plus nerveux (par seconde)
const ZOOM_SMOOTH = 9;
const EDGE_MARGIN = 25;  // mètres de mer qu'on peut dépasser au bord de la carte
const KEY_SPEED = 900;   // pixels d'écran par seconde (clavier)
const EDGE_PX = 12;      // la souris à moins de 12 px du bord de l'écran : la carte défile
const EDGE_SPEED = 800;  // pixels d'écran par seconde (bord de l'écran)
const PAN_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }; // (KeyW/KeyA : Z/Q en AZERTY)

// Axes de l'écran posés sur le sol : droite de l'écran, et "haut de l'écran" (s'éloigne de la caméra)
const RIGHT = new THREE.Vector3(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));
const UP_GROUND = new THREE.Vector3(-Math.sin(AZIMUTH), 0, -Math.cos(AZIMUTH));
const TO_CAMERA = new THREE.Vector3(
  Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION),
);

export class IsoCameraControls {
  /**
   * @param canvas   élément qui reçoit la souris
   * @param box      rectangle de la carte { minX, maxX, minZ, maxZ } (mètres)
   */
  constructor({ canvas, box }) {
    this.canvas = canvas;
    this.box = box;
    this.center = new THREE.Vector3((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2);
    this.halfX = (box.maxX - box.minX) / 2;
    this.halfZ = (box.maxZ - box.minZ) / 2;

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, CAM_DISTANCE * 4);
    this.target = this.center.clone();     // point regardé (affiché)
    this.goal = this.center.clone();       // point regardé (voulu) : la caméra le rejoint en douceur
    this.zoom = ZOOM_MIN;
    this.goalZoom = ZOOM_MIN;
    this.limited = false;                  // (étape 359 : dézoom limité — pendant la partie)
    this.limitZoom = ZOOM_MIN;             // zoom minimal quand c'est limité (selon la taille de l'écran : resize)
    this.minZoom = ZOOM_MIN;               // zoom minimal actuel
    this.home = null;                      // [x, z] : où revient la touche Origine quand le dézoom est limité
    this.baseHalfH = 100;                  // demi-hauteur visible (en mètres à l'écran) quand zoom = 1
    this.aspect = 1;
    this.width = 1;
    this.height = 1;

    this.pointers = new Map();
    this.dragging = false;
    this.keys = new Set();   // touches de défilement enfoncées
    this.edge = null;        // position de la souris sur le canevas (défilement au bord), ou null
    this.moving = true;

    canvas.style.touchAction = 'none';
    this._bind();
    this._apply();
  }

  // ---------- Taille ----------

  resize(width, height) {
    if (!(width > 1 && height > 1)) return; // (étape 234 : canevas caché ou réduit — une taille nulle cassait la caméra pour de bon)
    this.width = width;
    this.height = height;
    this.aspect = width / height;

    // Place nécessaire pour que toute la carte entre à zoom = 1 (projection des 4 coins sur l'écran)
    let needW = 0, needH = 0;
    for (const x of [this.box.minX, this.box.maxX]) {
      for (const z of [this.box.minZ, this.box.maxZ]) {
        const dx = x - this.center.x, dz = z - this.center.z;
        needW = Math.max(needW, Math.abs(dx * RIGHT.x + dz * RIGHT.z));
        needH = Math.max(needH, Math.abs(dx * UP_GROUND.x + dz * UP_GROUND.z) * SIN_E);
      }
    }
    this.baseHalfH = Math.max(needH, needW / this.aspect) * 1.06;
    const c = this.camera;
    c.top = this.baseHalfH;
    c.bottom = -this.baseHalfH;
    c.right = this.baseHalfH * this.aspect;
    c.left = -c.right;
    this.limitZoom = Math.max(ZOOM_MIN, this.baseHalfH / MAX_VIEW_HALF_H, (this.baseHalfH * this.aspect) / MAX_VIEW_HALF_W); // (étape 359)
    this._applyLimit();
    this._clampGoal();
    this.moving = true;
    this._apply();
  }

  // ---------- Entrées ----------

  _bind() {
    const el = this.canvas;

    this._onDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 1) return; // souris : seulement le clic molette
      if (e.pointerType === 'mouse') e.preventDefault();       // (pas de défilement automatique du navigateur)
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' });
      this.dragging = true;
    };
    this._onMouseDown = (e) => { if (e.button === 1) e.preventDefault(); };

    this._onMove = (e) => {
      if (e.pointerType === 'mouse') { const r = el.getBoundingClientRect(); this.edge = { x: e.clientX - r.left, y: e.clientY - r.top }; }
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      // (étape 234 : le bouton molette a été relâché sans que la page le voie — hors de la fenêtre, menu, alt-tab : on lâche)
      if (e.pointerType === 'mouse' && !(e.buttons & 4)) { this._onUp(e); return; }
      const nx = e.clientX, ny = e.clientY;

      if (this.pointers.size === 1 && !p.touch) { // clic molette (un seul doigt : c'est la sélection, pas le défilement)
        this._pan(nx - p.x, ny - p.y);
      } else if (this.pointers.size === 2) {
        // Deux doigts : le milieu déplace la carte, l'écartement zoome
        const [a, b] = [...this.pointers.values()];
        const other = a === p ? b : a;
        const before = Math.hypot(p.x - other.x, p.y - other.y);
        const after = Math.hypot(nx - other.x, ny - other.y);
        this._pan((nx - p.x) / 2, (ny - p.y) / 2);
        if (before > 0) this._zoomAt((nx + other.x) / 2, (ny + other.y) / 2, after / before);
      }
      p.x = nx;
      p.y = ny;
    };

    this._onUp = (e) => {
      this.pointers.delete(e.pointerId);
      el.releasePointerCapture?.(e.pointerId);
      if (this.pointers.size === 0) {
        this.dragging = false;
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      this._zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * lines * 0.0015));
    };

    this._onMenu = (e) => e.preventDefault();
    this._onLeave = () => { this.edge = null; };
    const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
    this._onKeyDown = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Home') { this.reset(); return; }
      if (!PAN_KEYS[e.code] || !el.isConnected) return;
      this.keys.add(e.code);
      this.moving = true;
      if (e.code.startsWith('Arrow')) e.preventDefault(); // (pas de défilement de la page)
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => { this.keys.clear(); this.edge = null; this.pointers.clear(); this.dragging = false; };

    el.addEventListener('pointerdown', this._onDown);
    el.addEventListener('pointermove', this._onMove);
    el.addEventListener('pointerup', this._onUp);
    el.addEventListener('pointercancel', this._onUp);
    el.addEventListener('lostpointercapture', this._onUp); // (étape 234)
    el.addEventListener('wheel', this._onWheel, { passive: false });
    el.addEventListener('contextmenu', this._onMenu);
    el.addEventListener('mousedown', this._onMouseDown);
    el.addEventListener('pointerleave', this._onLeave);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /** Défilement au clavier et au bord de l'écran (à chaque image). */
  _scroll(dt) {
    let dx = 0, dy = 0;
    for (const k of this.keys) { const v = PAN_KEYS[k]; if (v) { dx += v[0] * KEY_SPEED; dy += v[1] * KEY_SPEED; } }
    const e = this.edge;
    if (e && document.hasFocus() && this.pointers.size === 0) {
      if (e.x < EDGE_PX) dx -= EDGE_SPEED; else if (e.x > this.width - EDGE_PX) dx += EDGE_SPEED;
      if (e.y < EDGE_PX) dy -= EDGE_SPEED; else if (e.y > this.height - EDGE_PX) dy += EDGE_SPEED;
    }
    if (dx || dy) this._pan(-dx * dt, -dy * dt); // la carte défile dans le sens de la flèche (la vue avance)
  }

  /** Vue d'ensemble de la carte. */
  /** Centrer la vue sur un point du sol (étape 107 : double clic sur une armée du panneau « Armée »). */
  focus(x, z) {
    this.goal.set(x, this.goal.y, z);
    this._clampGoal();
    this.moving = true;
  }

  reset() {
    if (this.limited && this.home) this.goal.set(this.home[0], this.goal.y, this.home[1]); // (étape 359 : retour à sa base)
    else this.goal.copy(this.center);
    this.goalZoom = this.minZoom;
    this._clampGoal();
    this.moving = true;
  }

  /**
   * Étape 359 : limite (ou non) le dézoom — au plus loin, MAX_VIEW_HALF_W × MAX_VIEW_HALF_H m visibles. En l'activant, si la
   * vue est plus large, elle se resserre sur `x, z` (la base du joueur).
   */
  setZoomLimit(on, x = null, z = null) {
    this.limited = !!on;
    if (x !== null && z !== null) this.home = [x, z];
    const wasWide = this.goalZoom < this.limitZoom;
    this._applyLimit();
    if (on && wasWide && this.home) { this.goal.set(this.home[0], this.goal.y, this.home[1]); this._clampGoal(); }
    this.moving = true;
  }
  /** Étape 446 : la vue libre (console « view on ») — on recule jusqu'à toute la carte, on zoome très près, on va partout. */
  setFreeView(on) {
    this.free = !!on;
    this._applyLimit();
    if (!this.free && this.goalZoom > ZOOM_MAX) this.goalZoom = ZOOM_MAX;
    this._clampGoal();
    this.moving = true;
  }
  _applyLimit() {
    this.minZoom = this.limited && !this.free ? this.limitZoom : ZOOM_MIN;
    if (this.goalZoom < this.minZoom) { this.goalZoom = this.minZoom; this.moving = true; }
  }


  /** Glisser de (dx, dy) pixels : le point saisi suit le curseur. */
  _pan(dxPx, dyPx) {
    const perPx = (2 * this.baseHalfH) / this.goalZoom / this.height; // mètres d'écran par pixel
    this.goal.addScaledVector(RIGHT, -dxPx * perPx);
    this.goal.addScaledVector(UP_GROUND, (dyPx * perPx) / SIN_E);
    this._clampGoal();
    this.moving = true;
  }

  /** Zoom d'un facteur `factor`, en gardant fixe le point du sol sous le curseur (clientX, clientY). */
  _zoomAt(clientX, clientY, factor) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const hw = this.baseHalfH * this.aspect, hh = this.baseHalfH;

    const z0 = this.goalZoom;
    const z1 = THREE.MathUtils.clamp(z0 * factor, this.minZoom, this.free ? ZOOM_FREE_MAX : ZOOM_MAX); // (étape 359 : dézoom limité pendant la partie)
    if (z1 === z0) return;

    // point du sol sous le curseur avant le zoom ...
    const under = this.goal.clone()
      .addScaledVector(RIGHT, (nx * hw) / z0)
      .addScaledVector(UP_GROUND, (ny * hh) / z0 / SIN_E);
    // ... et position de la caméra qui le laisse sous le curseur après le zoom
    this.goal.copy(under)
      .addScaledVector(RIGHT, -(nx * hw) / z1)
      .addScaledVector(UP_GROUND, -(ny * hh) / z1 / SIN_E);
    this.goalZoom = z1;
    this._clampGoal();
    this.moving = true;
  }

  /** Limite le point regardé : très restreint en vue d'ensemble, jusqu'aux bords quand on est zoomé. */
  _clampGoal() {
    // (étape 234 : une valeur invalide — NaN, infini — bloquait la caméra jusqu'au rechargement : on repart de la vue d'ensemble)
    if (!Number.isFinite(this.goalZoom)) this.goalZoom = this.minZoom;
    if (!Number.isFinite(this.goal.x) || !Number.isFinite(this.goal.z)) this.goal.copy(this.center);
    const t = THREE.MathUtils.clamp((this.goalZoom - ZOOM_MIN) / (ZOOM_REF - ZOOM_MIN), 0, 1);
    const f = this.free ? 1 : 0.12 + 0.88 * Math.sqrt(t); // (étape 446 : vue libre — partout)
    const lx = (this.halfX + EDGE_MARGIN) * f;
    const lz = (this.halfZ + EDGE_MARGIN) * f;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, this.center.x - lx, this.center.x + lx);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, this.center.z - lz, this.center.z + lz);
  }

  // ---------- Mise à jour ----------

  /** À appeler à chaque image avec le temps écoulé (secondes). Renvoie true si la vue a changé. */
  update(dt) {
    this._scroll(Math.min(dt, 0.1));
    if (!this.moving) return false;
    const kp = 1 - Math.exp(-dt * PAN_SMOOTH);
    const kz = 1 - Math.exp(-dt * ZOOM_SMOOTH);
    this._clampGoal();
    this.target.lerp(this.goal, kp);
    this.zoom += (this.goalZoom - this.zoom) * kz;
    if (!Number.isFinite(this.target.x) || !Number.isFinite(this.target.z) || !Number.isFinite(this.zoom)) { this.target.copy(this.goal); this.zoom = this.goalZoom; } // (étape 234)

    const done = this.target.distanceToSquared(this.goal) < 1e-4 && Math.abs(this.goalZoom - this.zoom) < 1e-4;
    if (done) {
      this.target.copy(this.goal);
      this.zoom = this.goalZoom;
      this.moving = false;
    }
    this._apply();
    return true;
  }

  _apply() {
    const c = this.camera;
    c.zoom = this.zoom;
    c.position.copy(this.target).addScaledVector(TO_CAMERA, CAM_DISTANCE);
    c.lookAt(this.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  dispose() {
    const el = this.canvas;
    el.removeEventListener('pointerdown', this._onDown);
    el.removeEventListener('pointermove', this._onMove);
    el.removeEventListener('pointerup', this._onUp);
    el.removeEventListener('pointercancel', this._onUp);
    el.removeEventListener('lostpointercapture', this._onUp);
    el.removeEventListener('wheel', this._onWheel);
    el.removeEventListener('contextmenu', this._onMenu);
    el.removeEventListener('mousedown', this._onMouseDown);
    el.removeEventListener('pointerleave', this._onLeave);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
