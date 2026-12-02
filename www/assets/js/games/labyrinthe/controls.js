// Entrées du joueur : souris (pointer lock) + clavier. Ce fichier ne déplace rien :
// il fournit le regard (yaw, pitch) et, à chaque image, les touches enfoncées (sampleInput).
// Les touches sont lues par POSITION physique (event.code) : W A S D sur un clavier QWERTY
// sont exactement les touches Z Q S D d'un clavier AZERTY. Les flèches marchent aussi.

export const MOUSE_SENSITIVITY = 0.0022; // radians par pixel
export const MAX_PITCH = Math.PI / 2 - 0.02;

const MAX_MOUSE_STEP = 250; // ignore les sauts aberrants de la souris

const FORWARD = ['KeyW', 'ArrowUp'];
const BACKWARD = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const RUN = ['ShiftLeft', 'ShiftRight'];
const CAPTURED = new Set([...FORWARD, ...BACKWARD, ...LEFT, ...RIGHT, ...RUN, 'Space']);

export class FirstPersonControls {
  /**
   * @param domElement   élément sur lequel on clique pour capturer la souris
   * @param onLockChange appelée avec true/false quand la souris est capturée/libérée
   */
  constructor({ domElement, onLockChange = () => {} }) {
    this.domElement = domElement;
    this.onLockChange = onLockChange;

    this.yaw = 0;
    this.pitch = 0;

    this.enabled = false; // les déplacements sont bloqués pendant le compte à rebours
    this.locked = false;
    this.keys = new Set();
    this.jumpQueued = false; // un appui sur Espace attend d'être pris en compte

    this._onClick = () => {
      if (!this.enabled || this.locked) return;
      try {
        const result = this.domElement.requestPointerLock();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch { /* refusé par le navigateur : l'utilisateur recliquera */ }
    };

    this._onLockChange = () => {
      const locked = document.pointerLockElement === this.domElement;
      if (locked === this.locked) return;
      this.locked = locked;
      if (!locked) { this.keys.clear(); this.jumpQueued = false; }
      this.onLockChange(locked);
    };

    this._onMouseMove = (event) => {
      if (!this.locked) return;
      const dx = Math.max(-MAX_MOUSE_STEP, Math.min(MAX_MOUSE_STEP, event.movementX || 0));
      const dy = Math.max(-MAX_MOUSE_STEP, Math.min(MAX_MOUSE_STEP, event.movementY || 0));
      this.yaw -= dx * MOUSE_SENSITIVITY;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - dy * MOUSE_SENSITIVITY));
    };

    this._onKeyDown = (event) => {
      if (!this.locked || !CAPTURED.has(event.code)) return;
      event.preventDefault(); // évite que les flèches ou espace fassent défiler la page
      if (event.code === 'Space' && !event.repeat && this.enabled) this.jumpQueued = true; // un appui = un saut
      this.keys.add(event.code);
    };

    this._onKeyUp = (event) => this.keys.delete(event.code);
    this._onBlur = () => { this.keys.clear(); this.jumpQueued = false; };

    domElement.addEventListener('click', this._onClick);
    document.addEventListener('pointerlockchange', this._onLockChange);
    document.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  setLook(yaw, pitch = 0) {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  /** Touches enfoncées à cet instant. `jump` reste vrai jusqu'à clearJump() (appelé quand un pas physique l'a lu). */
  sampleInput() {
    const active = this.enabled && this.locked;
    const any = (codes) => codes.some((code) => this.keys.has(code));
    return {
      yaw: this.yaw,
      forward: active ? (any(FORWARD) ? 1 : 0) - (any(BACKWARD) ? 1 : 0) : 0,
      strafe: active ? (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0) : 0,
      run: active && any(RUN),
      jump: active && this.jumpQueued,
    };
  }

  clearJump() { this.jumpQueued = false; }

  dispose() {
    this.domElement.removeEventListener('click', this._onClick);
    document.removeEventListener('pointerlockchange', this._onLockChange);
    document.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    if (document.pointerLockElement === this.domElement) document.exitPointerLock();
    this.keys.clear();
  }
}
