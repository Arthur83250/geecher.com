// Animation de la caméra à la première personne : balancement de la marche et de la course,
// inclinaison dans les virages latéraux, élargissement du champ de vision en courant,
// poussée au saut et amorti à l'atterrissage. Aucune dépendance à Three.js (calculs purs).
//
// Principe : tout bouge en douceur (amortissement exponentiel ou ressort), jamais d'un coup,
// et le balancement avance avec la DISTANCE parcourue : plus on va vite, plus les pas sont rapides.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Rapproche `current` de `target` en douceur, indépendamment du nombre d'images par seconde. */
export function damp(current, target, rate, dt) {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Ressort amorti (oscillation qui s'éteint), intégré en petits pas pour rester stable. */
class Spring {
  constructor(omega, zeta) {
    this.omega = omega;
    this.zeta = zeta;
    this.x = 0;
    this.v = 0;
  }

  kick(velocity) { this.v += velocity; }

  update(dt) {
    const sub = 1 / 240;
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(sub, left);
      this.v += (-this.omega * this.omega * this.x - 2 * this.zeta * this.omega * this.v) * h;
      this.x += this.v * h;
      left -= h;
    }
  }
}

export const RIG = {
  baseFov: 75,
  walkSpeed: 3.5,
  runSpeed: 6,
  bobMinSpeed: 0.4, // en dessous, plus de balancement
  vertical: [0.022, 0.048], // amplitude verticale (m) : marche, course
  lateral: [0.014, 0.03], // amplitude latérale (m)
  roll: [0.0035, 0.007], // roulis du balancement (rad)
  nod: [0.002, 0.005], // hochement de tête (rad)
  runEyeDrop: 0.03, // on s'abaisse un peu en courant (m)
  runLean: 0.012, // légère inclinaison vers l'avant (rad)
  runFovBoost: 6, // degrés de champ de vision en plus à pleine course
  strafeRoll: 0.0026, // rad par m/s de déplacement latéral
  jumpPush: 1.0, // m/s vers le bas au moment de l'impulsion
  landKick: 0.5, // m/s de compression par m/s d'impact
  landPitchKick: 0.12, // rad/s de piqué par m/s d'impact
  maxImpact: 14,
};

export class CameraRig {
  constructor() {
    this.phase = 0;
    this.bob = 0; // 0..1 : intensité du balancement
    this.run = 0; // 0..1 : de la marche à la course
    this.strafe = 0; // roulis dû au déplacement latéral
    this.air = 0; // inclinaison du regard en l'air
    this.bodySpring = new Spring(22, 0.45); // compression verticale
    this.pitchSpring = new Spring(18, 0.5); // piqué à l'atterrissage

    // Résultat, à appliquer à la caméra
    this.up = 0; // décalage vertical (m)
    this.right = 0; // décalage latéral (m), le long de la droite de la caméra
    this.roll = 0; // rad
    this.pitch = 0; // rad, s'ajoute à celui de la souris
    this.fov = RIG.baseFov;
  }

  /**
   * @param dt    durée de l'image (s)
   * @param state { speed (m/s horizontale réelle), grounded, vy, strafeVelocity (m/s, + = vers la droite),
   *                jumped (bool), landImpact (m/s, 0 si rien) }
   */
  update(dt, state) {
    if (dt <= 0) return this;
    const { speed, grounded, vy = 0, strafeVelocity = 0, jumped = false, landImpact = 0 } = state;

    // Intensités qui montent et descendent en douceur
    const walking = grounded && speed > RIG.bobMinSpeed ? 1 : 0;
    this.bob = damp(this.bob, walking, 8, dt);
    const runTarget = clamp((speed - RIG.walkSpeed) / (RIG.runSpeed - RIG.walkSpeed), 0, 1);
    this.run = damp(this.run, runTarget, 4, dt);

    // Le balancement avance avec la distance : fréquence des pas = vitesse / longueur de pas
    if (grounded && speed > 0.1) {
      const stepLength = 1.2 + 0.18 * speed;
      this.phase = (this.phase + TAU * (speed / stepLength) * dt) % (TAU * 2);
    }
    const sin = Math.sin(this.phase);
    const cos = Math.cos(this.phase);
    const sinHalf = Math.sin(this.phase / 2); // le balancement latéral se fait un pas sur deux
    const cosHalf = Math.cos(this.phase / 2);
    const r = this.run;

    // Impulsions : saut et atterrissage
    if (jumped) this.bodySpring.kick(-RIG.jumpPush);
    if (landImpact > 0) {
      const impact = Math.min(landImpact, RIG.maxImpact);
      this.bodySpring.kick(-impact * RIG.landKick);
      this.pitchSpring.kick(-impact * RIG.landPitchKick);
    }
    this.bodySpring.update(dt);
    this.pitchSpring.update(dt);

    // Inclinaisons lentes
    this.strafe = damp(this.strafe, -strafeVelocity * RIG.strafeRoll, 8, dt);
    this.air = damp(this.air, grounded ? 0 : clamp(vy * 0.004, -0.04, 0.03), 6, dt);

    this.up = this.bob * lerp(RIG.vertical[0], RIG.vertical[1], r) * sin - RIG.runEyeDrop * r + this.bodySpring.x;
    this.right = this.bob * lerp(RIG.lateral[0], RIG.lateral[1], r) * sinHalf;
    this.roll = this.bob * lerp(RIG.roll[0], RIG.roll[1], r) * cosHalf + this.strafe;
    this.pitch = this.bob * lerp(RIG.nod[0], RIG.nod[1], r) * cos - RIG.runLean * r + this.air + this.pitchSpring.x;
    this.fov = RIG.baseFov + RIG.runFovBoost * r;
    return this;
  }
}
