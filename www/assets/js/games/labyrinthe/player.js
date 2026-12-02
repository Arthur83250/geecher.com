// Joueur physique : capsule pilotée par le contrôleur de personnage de Rapier.
// Déplacement horizontal avec accélération, gravité, saut (avec "temps de grâce" au bord
// et saut mémorisé juste avant l'atterrissage), glissement le long des murs.

import { STEP } from './physics.js';

export const WALK_SPEED = 3.5; // mètres par seconde
export const RUN_SPEED = 6;
export const EYE_HEIGHT = 1.6;
export const CAPSULE_RADIUS = 0.4;
export const CAPSULE_HEIGHT = 1.8;

export const GROUND_ACCEL = 28; // m/s² quand on appuie sur une touche
export const GROUND_DECEL = 36; // m/s² quand on relâche
export const AIR_ACCEL = 5; // peu de contrôle en l'air
export const JUMP_SPEED = 5.4; // saut d'environ 0,8 m, 0,6 s en l'air
export const GRAVITY = 18;
export const MAX_FALL = 30;
export const COYOTE_TIME = 0.1; // on peut encore sauter 0,1 s après avoir quitté le bord
export const JUMP_BUFFER = 0.12; // un saut demandé 0,12 s trop tôt est pris en compte à l'atterrissage
const LAND_MIN_IMPACT = 2;

/**
 * Direction souhaitée (vecteur de longueur 1, ou nul) dans le plan horizontal.
 * forward et strafe valent -1, 0 ou 1. Le regard à yaw = 0 pointe vers -z.
 */
export function moveWish(yaw, forward, strafe) {
  const length = Math.hypot(forward, strafe);
  if (length === 0) return { x: 0, z: 0 };
  const f = forward / length; // les diagonales ne vont pas plus vite
  const s = strafe / length;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return { x: -f * sin + s * cos, z: -f * cos - s * sin };
}

export class PlayerBody {
  /** (x, z) : position au sol de départ. */
  constructor(RAPIER, world, x, z) {
    this.world = world;
    this.halfCylinder = (CAPSULE_HEIGHT - 2 * CAPSULE_RADIUS) / 2;
    this.centerOffset = CAPSULE_HEIGHT / 2; // le corps est centré, la position suivie est celle des pieds

    this.pos = { x, y: 0.02, z }; // pieds
    this.prev = { ...this.pos };
    this.vel = { x: 0, y: 0, z: 0 };
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.speed = 0; // vitesse horizontale réelle

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, this.pos.y + this.centerOffset, z),
    );
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(this.halfCylinder, CAPSULE_RADIUS), this.body);

    this.controller = world.createCharacterController(0.01);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setSlideEnabled(true);
    this.controller.enableSnapToGround(0.15); // reste collé au sol sans le "pousser" (évite les saccades)
    world.step();
  }

  /**
   * Avance d'un pas de simulation.
   * input : { yaw, forward, strafe, run, jump } (jump = vrai pour UN seul pas à chaque appui).
   * Retourne les événements du pas : { jumped, landImpact } (landImpact > 0 si atterrissage notable).
   */
  step(dt, input) {
    const events = { jumped: false, landImpact: 0 };
    this.prev.x = this.pos.x; this.prev.y = this.pos.y; this.prev.z = this.pos.z;
    const v = this.vel;

    // --- Vitesse horizontale : on tend vers la vitesse voulue avec une accélération limitée
    const wish = moveWish(input.yaw, input.forward, input.strafe);
    const wants = wish.x !== 0 || wish.z !== 0;
    const top = input.run ? RUN_SPEED : WALK_SPEED;
    const accel = this.grounded ? (wants ? GROUND_ACCEL : GROUND_DECEL) : (wants ? AIR_ACCEL : 0);
    const dx = wish.x * top - v.x;
    const dz = wish.z * top - v.z;
    const gap = Math.hypot(dx, dz);
    if (gap > 0) {
      const k = Math.min(gap, accel * dt) / gap;
      v.x += dx * k;
      v.z += dz * k;
    }

    // --- Saut
    this.jumpBuffer = input.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    let jumping = false;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      v.y = JUMP_SPEED;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.grounded = false;
      jumping = true;
      events.jumped = true;
    }

    // --- Gravité
    if (this.grounded && !jumping) v.y = 0;
    else v.y = Math.max(-MAX_FALL, v.y - GRAVITY * dt);

    // --- Déplacement avec collisions
    const desired = { x: v.x * dt, y: v.y * dt, z: v.z * dt };
    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();
    const grounded = this.controller.computedGrounded();

    // Mur : la vitesse devient celle, réelle, de la glissade (on ne "pousse" pas dans le mur)
    const wanted = Math.hypot(desired.x, desired.z);
    if (wanted > 1e-6 && Math.hypot(m.x, m.z) < wanted * 0.9) {
      v.x = m.x / dt;
      v.z = m.z / dt;
    }
    // Plafond : on perd l'élan vers le haut
    if (v.y > 0 && m.y < desired.y * 0.5) v.y = 0;

    // Atterrissage
    if (!this.grounded && grounded && -desired.y / dt > LAND_MIN_IMPACT) events.landImpact = -desired.y / dt;
    if (grounded && v.y < 0) v.y = 0;
    this.grounded = grounded;

    this.pos.x += m.x;
    this.pos.y += m.y;
    this.pos.z += m.z;
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + this.centerOffset, z: this.pos.z });
    this.world.step();

    this.speed = Math.hypot(v.x, v.z);
    return events;
  }

  /** Position des pieds entre l'avant-dernier et le dernier pas (alpha de 0 à 1), pour un rendu fluide. */
  renderPosition(alpha, out = { x: 0, y: 0, z: 0 }) {
    out.x = this.prev.x + (this.pos.x - this.prev.x) * alpha;
    out.y = this.prev.y + (this.pos.y - this.prev.y) * alpha;
    out.z = this.prev.z + (this.pos.z - this.prev.z) * alpha;
    return out;
  }

  dispose() {
    this.controller.free?.();
    this.world.free?.();
  }
}

export { STEP };
