// Caméra isométrique (orthographique, sans perspective), carte alignée sur l'écran, déplacée à la souris :
//   - glisser (clic maintenu) : la carte suit le curseur, comme si on la tenait ("grab") ;
//   - molette : zoom, centré sur le curseur (c'est le "déplacement en profondeur" d'une vue isométrique) ;
//   - double-clic : retour à la vue d'ensemble ;
//   - tactile : un doigt pour glisser, deux doigts pour zoomer.
// Les mouvements sont amortis (la caméra rejoint sa cible en douceur) et bornés à la carte :
// plus on est dézoomé, moins on peut s'éloigner du centre.

import * as THREE from 'three';

const AZIMUTH = 0;                              // 0° : la carte est alignée sur l'écran (nord en haut, est à droite)
const ELEVATION = Math.PI / 4;                  // 45° d'inclinaison (30° = plus rasant, 60° = plus vu du dessus)
const SIN_E = Math.sin(ELEVATION);
const CAM_DISTANCE = 800;

export const ZOOM_MIN = 1;   // 1 = toute la carte à l'écran
export const ZOOM_MAX = 7;

const PAN_SMOOTH = 14;   // plus grand = plus nerveux (par seconde)
const ZOOM_SMOOTH = 9;
const EDGE_MARGIN = 25;  // mètres de mer qu'on peut dépasser au bord de la carte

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
    this.baseHalfH = 100;                  // demi-hauteur visible (en mètres à l'écran) quand zoom = 1
    this.aspect = 1;
    this.width = 1;
    this.height = 1;

    this.pointers = new Map();
    this.dragging = false;
    this.moving = true;

    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    this._bind();
    this._apply();
  }

  // ---------- Taille ----------

  resize(width, height) {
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
    this._clampGoal();
    this.moving = true;
    this._apply();
  }

  // ---------- Entrées ----------

  _bind() {
    const el = this.canvas;

    this._onDown = (e) => {
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      el.style.cursor = 'grabbing';
    };

    this._onMove = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const nx = e.clientX, ny = e.clientY;

      if (this.pointers.size === 1) {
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
        el.style.cursor = 'grab';
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      this._zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * lines * 0.0015));
    };

    this._onDouble = () => this.reset();
    this._onMenu = (e) => e.preventDefault();

    el.addEventListener('pointerdown', this._onDown);
    el.addEventListener('pointermove', this._onMove);
    el.addEventListener('pointerup', this._onUp);
    el.addEventListener('pointercancel', this._onUp);
    el.addEventListener('wheel', this._onWheel, { passive: false });
    el.addEventListener('dblclick', this._onDouble);
    el.addEventListener('contextmenu', this._onMenu);
  }

  /** Vue d'ensemble de la carte. */
  reset() {
    this.goal.copy(this.center);
    this.goalZoom = ZOOM_MIN;
    this.moving = true;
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
    const z1 = THREE.MathUtils.clamp(z0 * factor, ZOOM_MIN, ZOOM_MAX);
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
    const t = THREE.MathUtils.clamp((this.goalZoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN), 0, 1);
    const f = 0.12 + 0.88 * Math.sqrt(t);
    const lx = (this.halfX + EDGE_MARGIN) * f;
    const lz = (this.halfZ + EDGE_MARGIN) * f;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, this.center.x - lx, this.center.x + lx);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, this.center.z - lz, this.center.z + lz);
  }

  // ---------- Mise à jour ----------

  /** À appeler à chaque image avec le temps écoulé (secondes). Renvoie true si la vue a changé. */
  update(dt) {
    if (!this.moving) return false;
    const kp = 1 - Math.exp(-dt * PAN_SMOOTH);
    const kz = 1 - Math.exp(-dt * ZOOM_SMOOTH);
    this.target.lerp(this.goal, kp);
    this.zoom += (this.goalZoom - this.zoom) * kz;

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
    el.removeEventListener('wheel', this._onWheel);
    el.removeEventListener('dblclick', this._onDouble);
    el.removeEventListener('contextmenu', this._onMenu);
  }
}
