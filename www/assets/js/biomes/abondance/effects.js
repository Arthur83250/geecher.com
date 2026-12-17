// Effets de combat, low poly et légers : petites particules facettées (icosaèdres) dans un seul InstancedMesh.
//  - combat : des éclats gris jaillissent en continu autour de l'armée qui combat et de sa cible ;
//  - destruction : une explosion (éclats orange, jaunes et gris projetés, qui retombent).
// Tout est mis à jour sur le processeur, mais le nombre de particules est plafonné (MAX) : coût constant et faible.

import * as THREE from 'three';

const MAX = 1400;
const GRAVITY = 9;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _white = new THREE.Color('#ffffff'); // (étape 745 : les tons clairs des étincelles d'un éclair)
const GREYS = ['#9a9a9a', '#bdbdbd', '#7c7c7c', '#d6d6d6'];
const FIRE = ['#ff9a1f', '#ffcf3a', '#ff5a1a', '#6f6f6f', '#4a4a4a'];
const RAD = ['#8cff32', '#b6ff5e', '#5be01f', '#d9ff8a'];        // irradiation
const DUST = ['#8a6a46', '#a3825a', '#6e5236', '#b89a72'];       // séisme
const BALL = ['#2c2c2c', '#3d3d3d', '#1f1f1f'];             // boulets des tireurs
const SPARK = ['#7fe36a', '#b8f05a', '#ffe14d', '#d9ff8a'];      // réparation : étincelles vertes et jaunes
const SMOKE = ['#b5b5b5', '#c8c8c8', '#a6a6a6', '#d4d4d4'];      // fumée de la cheminée
// Étape 170 : explosion d'une ressource épuisée, propre à chaque ressource (pas de feu)
const DEPLETION = {
  forest: { chunks: ['#7a4f2a', '#8f5f33', '#a8743f', '#5f3c1f'], bits: ['#2f7d32', '#3f9a3c', '#27662a', '#cfa66b'], stretch: 3.4, up: 12, out: 10 },   // bûches, feuilles, sciure
  coal: { chunks: ['#1d1d1f', '#2b2b2e', '#3a3a3e', '#141416'], bits: ['#6b6b70', '#8a8a90', '#55555a'], stretch: 1, up: 11, out: 10 },                  // blocs de charbon, poussière
  oil: { chunks: ['#0b0b0d', '#18161a', '#241f1c'], bits: ['#2a2622', '#3b342e', '#4a423a'], stretch: 1.3, up: 19, out: 5 },                           // un geyser de pétrole noir
  uranium: { chunks: ['#4fd11f', '#8cff32', '#2f9e12'], bits: ['#d9ff8a', '#b6ff5e', '#f2ff9e'], stretch: 2.2, up: 13, out: 10 },                         // éclats verts qui luisent
  crystal: { chunks: ['#9a6cf6', '#b796ff', '#7a3fe0'], bits: ['#efe6ff', '#d2b8ff'], stretch: 2.4, up: 13, out: 10 }, // (étape 279 : violet, comme les cristaux luminescents)
  boulder: { chunks: ['#a19f99', '#8f8d88', '#b3b0a9', '#77756f'], bits: ['#d8d4cb', '#c2beb4', '#9c9890'], stretch: 1, up: 12, out: 11 }, // (étape 196 : éclats de rocher)
};

export function createEffects({ scene, groundY = 0 }) {
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshLambertMaterial({ flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); // créé d'emblée (shader prêt)
  mesh.count = 0;
  scene.add(mesh);
  const parts = []; // { x, y, z, vx, vy, vz, life, max, size, rot, spin, color }
  const emitAcc = new Map(); // clé -> fraction de particule à émettre
  const timers = []; // { t, fn } : tirs et impacts programmés (tourelle mécanique)
  let clockS = 0;
  const later = (delay, fn) => { if (!document.hidden) timers.push({ t: clockS + delay, fn }); };
  // Étape 638 : l'explosion d'une MINE — une boule de feu qui grossit (blanche au cœur, orange puis rouge au bord, sa surface
  // bouillonne), un flash de lumière blanche très bref (UNE lumière, toujours là : en ajouter recompilerait tous les shaders)
  const ballGeo = new THREE.IcosahedronGeometry(1, 3);
  const ballMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uFade: { value: 1 }, uHeat: { value: 1 } },
    vertexShader: `uniform float uT; varying float vF;
      void main() {
        float n = sin(position.x * 5.0 + uT * 9.0) * sin(position.y * 4.0 - uT * 7.0) * sin(position.z * 5.0 + uT * 8.0);
        vec3 p = position * (1.0 - 0.07 * (n + 1.0)); // (elle bouillonne VERS L'INTÉRIEUR : jamais plus grande que son rayon)
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 nv = normalize(normalMatrix * normal);
        vF = 1.0 - abs(nv.z);                       // (le bord de la boule, vu de la caméra orthographique)
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uFade, uHeat; varying float vF;
      void main() {
        float f = clamp(vF + (1.0 - uHeat) * 0.45, 0.0, 1.0);
        vec3 c = mix(vec3(1.0, 0.96, 0.75), vec3(1.0, 0.56, 0.12), smoothstep(0.0, 0.55, f));
        c = mix(c, vec3(0.82, 0.12, 0.04), smoothstep(0.5, 1.0, f));
        gl_FragColor = vec4(c, uFade * (1.0 - 0.5 * vF * vF));
      }`,
    transparent: true, depthWrite: false,
  });
  const balls = []; // { mesh, x, z, r, t, life }
  const flash = new THREE.PointLight('#ffffff', 0, 34, 1.6);
  scene.add(flash);
  let flashT = 1, flashMax = 0;
  /** Impact d'un obus : petite explosion (éclats de feu et de terre). */
  function impact(x, z, scale = 0.7) {
    for (let k = 0; k < 46; k++) {
      const a = Math.random() * Math.PI * 2, out = (1.5 + Math.random() * 6) * scale, fire = k < 30;
      spawn(x + Math.cos(a) * 0.4, groundY + 0.4 + Math.random() * 0.6, z + Math.sin(a) * 0.4, Math.cos(a) * out, 3 + Math.random() * 6, Math.sin(a) * out,
        0.45 + Math.random() * 0.55, (fire ? 0.22 + Math.random() * 0.3 : 0.14 + Math.random() * 0.16), fire ? FIRE[(Math.random() * 3) | 0] : DUST[(Math.random() * DUST.length) | 0]);
    }
  }

  function spawn(x, y, z, vx, vy, vz, life, size, color, g = GRAVITY, grow = 0) {
    if (parts.length >= MAX) parts.shift(); // plafond : les plus anciennes laissent la place
    const p = { x, y, z, vx, vy, vz, life, max: life, size, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 8, color, g, grow, sx: 1 };
    if (!document.hidden) parts.push(p); // (étape 342 : fenêtre réduite — rien ne s'accumule pour tout jaillir d'un coup au retour)
    return p;
  }
  /** Nombre de particules à émettre pour `key` pendant `dt` au rythme `rate` / s. */
  function due(key, rate, dt) {
    const n = (emitAcc.get(key) ?? 0) + rate * dt;
    const whole = Math.floor(n);
    emitAcc.set(key, n - whole);
    return whole;
  }

  return {
    /** Éclats gris qui jaillissent autour du point (x, z), `rate` par seconde (appelé à chaque image pendant un combat). */
    emitCombat(key, x, z, dt, rate = 40, radius = 3) {
      const n = (emitAcc.get(key) ?? 0) + rate * dt;
      const whole = Math.floor(n);
      emitAcc.set(key, n - whole);
      for (let k = 0; k < whole; k++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
        const out = 1.5 + Math.random() * 2.5;
        spawn(x + Math.cos(a) * d, groundY + 0.4 + Math.random() * 1.2, z + Math.sin(a) * d,
          Math.cos(a) * out, 3 + Math.random() * 3.5, Math.sin(a) * out,
          0.5 + Math.random() * 0.5, 0.17 + Math.random() * 0.2, GREYS[(Math.random() * GREYS.length) | 0]);
      }
    },

    /** Réparation : petites étincelles vertes et jaunes qui montent doucement autour du point (x, z). */
    emitRepair(key, x, z, dt, radius = 2.5, height = 2.5, rate = 22) {
      for (let k = due(key, rate, dt); k > 0; k--) {
        const a = Math.random() * Math.PI * 2, d = radius * (0.7 + Math.random() * 0.35); // autour de l'asset, pas dedans
        spawn(x + Math.cos(a) * d, groundY + 0.3 + Math.random() * height, z + Math.sin(a) * d,
          Math.cos(a) * 0.3, 1.2 + Math.random() * 1.3, Math.sin(a) * 0.3,
          0.8 + Math.random() * 0.6, 0.14 + Math.random() * 0.1, SPARK[(Math.random() * SPARK.length) | 0], 0.6);
      }
    },

    /** Chantier (étape 106) : poussière et petites étincelles qui jaillissent autour du point (x, z). */
    emitBuild(key, x, z, dt, radius = 2.6, rate = 14) {
      for (let k = due(key, rate, dt); k > 0; k--) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * radius, spark = Math.random() < 0.35;
        spawn(x + Math.cos(a) * d, groundY + 0.3 + Math.random() * 2.5, z + Math.sin(a) * d,
          Math.cos(a) * (0.6 + Math.random()), 2 + Math.random() * 3, Math.sin(a) * (0.6 + Math.random()),
          0.6 + Math.random() * 0.6, spark ? 0.09 + Math.random() * 0.08 : 0.16 + Math.random() * 0.14,
          spark ? FIRE[(Math.random() * 2) | 0] : DUST[(Math.random() * DUST.length) | 0]);
      }
    },

    /**
     * Étape 170 : une ressource épuisée explose — sans feu : la matière de la ressource jaillit et retombe (des bûches et des
     * feuilles pour une forêt, des blocs de charbon, un geyser de pétrole, des éclats d'uranium verts), puis un nuage de poussière.
     */
    depletion(type, x, z) {
      const d = DEPLETION[type] ?? DEPLETION.coal;
      const pick = (list) => list[(Math.random() * list.length) | 0];
      for (let k = 0; k < 70; k++) { // gros morceaux
        const a = Math.random() * Math.PI * 2, r = Math.random() * 2.2, out = d.out * (0.4 + Math.random() * 0.8);
        const p = spawn(x + Math.cos(a) * r, groundY + 0.5 + Math.random() * 2, z + Math.sin(a) * r, Math.cos(a) * out, d.up * (0.6 + Math.random() * 0.6), Math.sin(a) * out,
          1.8 + Math.random() * 1.2, 0.26 + Math.random() * 0.3, pick(d.chunks));
        p.sx = d.stretch * (0.7 + Math.random() * 0.6);
        p.spin *= 1.6;
      }
      for (let k = 0; k < 90; k++) { // petits éclats (feuilles, poussière, gouttes)
        const a = Math.random() * Math.PI * 2, out = d.out * (0.3 + Math.random() * 1.1);
        spawn(x + (Math.random() - 0.5) * 2, groundY + 0.5 + Math.random() * 2.5, z + (Math.random() - 0.5) * 2, Math.cos(a) * out, d.up * (0.4 + Math.random() * 0.8), Math.sin(a) * out,
          1.0 + Math.random() * 1.2, 0.08 + Math.random() * 0.12, pick(d.bits), GRAVITY * (type === 'forest' ? 0.35 : 1));
      }
      for (let k = 0; k < 22; k++) { // nuage de poussière (ou de vapeur sombre) qui se dissipe
        const a = Math.random() * Math.PI * 2, r = Math.random() * 3;
        spawn(x + Math.cos(a) * r, groundY + 0.4 + Math.random(), z + Math.sin(a) * r, Math.cos(a) * 1.2, 0.8 + Math.random() * 0.8, Math.sin(a) * 1.2,
          1.8 + Math.random() * 1.2, 0.45 + Math.random() * 0.35, type === 'oil' ? pick(['#2e2a27', '#3d3732', '#4b443d']) : type === 'uranium' ? pick(RAD) : pick(DUST), -0.1, 0.5);
      }
    },

    /** Étape 201 : un rocher détruit — un petit jet de pierres qui s'échappe et retombe, un peu de poussière. */
    rockBurst(x, z, scale = 1) {
      const d = DEPLETION.boulder;
      const pick = (list) => list[(Math.random() * list.length) | 0];
      for (let k = 0; k < 16; k++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 1.2 * scale, out = (2 + Math.random() * 3) * scale;
        const p = spawn(x + Math.cos(a) * r, groundY + 0.6 + Math.random(), z + Math.sin(a) * r, Math.cos(a) * out, 5 + Math.random() * 3, Math.sin(a) * out,
          0.9 + Math.random() * 0.5, (0.12 + Math.random() * 0.14) * scale, pick(d.chunks));
        p.spin *= 1.4;
      }
      for (let k = 0; k < 6; k++) {
        const a = Math.random() * Math.PI * 2;
        spawn(x + Math.cos(a) * scale, groundY + 0.4, z + Math.sin(a) * scale, Math.cos(a) * 0.6, 0.6 + Math.random() * 0.4, Math.sin(a) * 0.6,
          1.1 + Math.random() * 0.6, (0.3 + Math.random() * 0.2) * scale, pick(DUST), -0.1, 0.5);
      }
    },

    /** Fumée d'une cheminée en (x, y, z) : des volutes grises qui montent, grossissent et dérivent un peu. */
    emitSmoke(key, x, y, z, dt, rate = 5, scale = 1) { // (étape 333 : scale — des fumées plus petites, plus courtes)
      for (let k = due(key, rate, dt); k > 0; k--) {
        spawn(x + (Math.random() - 0.5) * 0.4 * scale, y, z + (Math.random() - 0.5) * 0.4 * scale,
          (0.25 + Math.random() * 0.25) * scale, (1.1 + Math.random() * 0.5) * scale, (-0.1 + (Math.random() - 0.5) * 0.3) * scale,
          (2.2 + Math.random() * 1.0) * (0.5 + scale / 2), (0.22 + Math.random() * 0.1) * scale, SMOKE[(Math.random() * SMOKE.length) | 0], -0.15, 0.35);
      }
    },

    /**
     * Étape 769 : la traînée de fumée d'un projectile rapide en (x, y, z) — de petites bouffées grises laissées derrière lui,
     * presque immobiles, qui grossissent et s'effacent vite (`rate` par s) : un effet de vitesse. `from` ([x, y, z]) : où il était à
     * l'image précédente — les bouffées s'égrènent sur tout le trajet (une traînée continue, même à peu d'images par seconde).
     */
    emitTrail(key, x, y, z, dt, rate = 60, size = 0.42, from = null) {
      const [fx, fy, fz] = from ?? [x, y, z];
      for (let k = due(key, rate, dt); k > 0; k--) {
        const t = Math.random();
        spawn(fx + (x - fx) * t + (Math.random() - 0.5) * 0.1, fy + (y - fy) * t + (Math.random() - 0.5) * 0.1, fz + (z - fz) * t + (Math.random() - 0.5) * 0.1,
          (Math.random() - 0.5) * 0.2, 0.1 + Math.random() * 0.2, (Math.random() - 0.5) * 0.2,
          0.6 + Math.random() * 0.35, size * (0.8 + Math.random() * 0.4), SMOKE[(Math.random() * SMOKE.length) | 0], -0.05, 0.7);
      }
    },

    /**
     * Salve de tireurs : `n` mini boulets de canon lancés en cloche, tous en même temps, de (x0, z0) vers (x1, z1).
     * Durée du vol : 1,1 s ; chaque boulet part d'un tireur et tombe un peu au hasard autour de la cible.
     */
    lob(x0, z0, x1, z1, n = 8, y0 = 1.3, spread = 1, size = 0.24) { // y0 : hauteur de départ, spread : dispersion, size : taille
      const T = 1.1;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, r0 = (1 + Math.random() * 1.8) * spread, r1 = Math.random() * (size > 0.3 ? 0.6 : 2.2);
        const sx = x0 + Math.cos(a) * r0, sz = z0 + Math.sin(a) * r0, sy = groundY + y0;
        const ex = x1 + (Math.random() - 0.5) * 2 * r1, ez = z1 + (Math.random() - 0.5) * 2 * r1, ey = groundY + 0.4;
        const t = T * (0.9 + Math.random() * 0.2);
        // vitesse initiale : arrive en (ex, ey, ez) au bout de t, sous la gravité
        spawn(sx, sy, sz, (ex - sx) / t, (ey - sy + 0.5 * GRAVITY * t * t) / t, (ez - sz) / t, t + 0.25, size, BALL[(Math.random() * BALL.length) | 0]);
      }
    },

    /**
     * Tir de la tourelle mécanique : un gros obus part de la bouche du canon (x0, y0, z0) après `delay` s, file vers (x1, z1) en
     * légère cloche (≈ 40 m/s) et explose à l'impact. Petite flamme à la bouche au départ.
     */
    shell(x0, y0, z0, x1, z1, delay = 0, size = 0.5, dur = null, noImpact = false) { // (étape 465 : dur — un vol imposé ; noImpact — sans petite explosion)
      later(delay, () => {
        const T = dur ?? Math.max(0.22, Math.hypot(x1 - x0, z1 - z0) / 40), ey = groundY + 0.7;
        spawn(x0, y0, z0, (x1 - x0) / T, (ey - y0 + 0.5 * GRAVITY * T * T) / T, (z1 - z0) / T, T, size, BALL[(Math.random() * BALL.length) | 0]);
        for (let k = 0; k < 7; k++) {
          spawn(x0, y0, z0, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.18 + Math.random() * 0.12, 0.18 + Math.random() * 0.14, FIRE[(Math.random() * 3) | 0], 0);
        }
        if (!noImpact) later(T, () => impact(x1, z1));
      });
    },

    /**
     * Étape 622 : la salve des canonniers — comme la tourelle ancienne, sans projectile : un petit feu jaillit de chaque bouche
     * (`muzzles` : [[x, y, z], …]) vers la cible, un peu de fumée reste sur les tireurs, et une légère explosion frappe la cible
     * (x1, z1) au même instant (les dégâts sont immédiats).
     */
    volley(muzzles, x1, z1) {
      for (const [x, y, z] of muzzles) {
        const dx = x1 - x, dz = z1 - z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
        spawn(x + ux * 0.15, y, z + uz * 0.15, 0, 0, 0, 0.08, 0.5, '#fff6d0', 0); // (l'éclat)
        for (let k = 0; k < 5; k++) {
          const sp = 3 + Math.random() * 4, side = (Math.random() - 0.5) * 1.2;
          spawn(x + ux * 0.2, y, z + uz * 0.2, ux * sp - uz * side, (Math.random() - 0.4) * 1.2, uz * sp + ux * side,
            0.08 + Math.random() * 0.08, 0.14 + Math.random() * 0.14, FIRE[(Math.random() * 3) | 0], 0);
        }
        for (let k = 0; k < 2; k++) { // (la fumée : elle monte doucement et grossit au-dessus des tireurs)
          spawn(x + ux * (0.2 + Math.random() * 0.4), y + Math.random() * 0.2, z + uz * (0.2 + Math.random() * 0.4), ux * 0.5 + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.5, uz * 0.5 + (Math.random() - 0.5) * 0.4,
            1.0 + Math.random() * 0.7, 0.2 + Math.random() * 0.15, SMOKE[(Math.random() * SMOKE.length) | 0], -0.15, 0.45);
        }
      }
      // (étape 643 : l'impact suit le tir de ~0,1 s — un éclat brillant aussitôt lisible, puis la légère explosion et sa fumée)
      later(0.1, () => {
        spawn(x1, groundY + 0.8, z1, 0, 0, 0, 0.09, 1.1, '#fff6d0', 0);
        for (let k = 0; k < 8; k++) { const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 5; spawn(x1, groundY + 0.7, z1, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, 0.12 + Math.random() * 0.1, 0.3 + Math.random() * 0.2, FIRE[(Math.random() * 3) | 0], 0); }
        impact(x1, z1, 0.5);
        for (let k = 0; k < 6; k++) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * 1.2;
          spawn(x1 + Math.cos(a) * d, groundY + 0.4, z1 + Math.sin(a) * d, Math.cos(a) * 0.4, 0.7 + Math.random() * 0.5, Math.sin(a) * 0.4,
            0.9 + Math.random() * 0.5, 0.3 + Math.random() * 0.2, SMOKE[(Math.random() * SMOKE.length) | 0], -0.1, 0.5);
        }
      });
    },

    /** Étape 465 : l'éclat brillant à la bouche d'un canon, au moment du tir (`dx, dz` : la direction du tir). */
    /**
     * Étape 694 : du feu qui jaillit d'un pot d'échappement en (x, y, z), soufflé vers (dx, dy, dz) (unitaire) — `rate` par s ;
     * un peu de fumée grise de temps en temps.
     */
    emitExhaust(key, x, y, z, dx, dy, dz, dt, rate = 90) {
      for (let n = due(key, rate, dt); n > 0; n--) {
        const sp = 3 + Math.random() * 3;
        const jx = (Math.random() - 0.5) * 1.4, jy = (Math.random() - 0.2) * 1.2, jz = (Math.random() - 0.5) * 1.4;
        spawn(x + (Math.random() - 0.5) * 0.25, y + (Math.random() - 0.5) * 0.25, z + (Math.random() - 0.5) * 0.25,
          dx * sp + jx, dy * sp + jy + 0.6, dz * sp + jz, 0.18 + Math.random() * 0.18, 0.4 + Math.random() * 0.3, FIRE[(Math.random() * 3) | 0], -1.5);
      }
      for (let n = due(`${key}:s`, rate * 0.04, dt); n > 0; n--) {
        spawn(x + dx * 0.6, y + 0.1, z + dz * 0.6, dx * 1.2 + (Math.random() - 0.5) * 0.5, 0.8 + Math.random() * 0.5, dz * 1.2 + (Math.random() - 0.5) * 0.5,
          0.5 + Math.random() * 0.3, 0.3 + Math.random() * 0.2, SMOKE[(Math.random() * SMOKE.length) | 0], -0.2, 0.9);
      }
    },

    muzzleFlash(x, y, z, dx = 0, dz = 0, k = 1) { // (étape 627 : k < 1 — un feu moins puissant, celui de la tourelle mobile)
      const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      spawn(x, y, z, 0, 0, 0, 0.12, 1.6 * k, '#fff6d0', 0);
      for (let n = 0; n < Math.round(14 * k); n++) {
        const s = (5 + Math.random() * 9) * k, sp = (Math.random() - 0.5) * 4 * k;
        spawn(x, y, z, ux * s + (Math.random() - 0.5) * 2 * k - uz * sp, (Math.random() - 0.3) * 2.5 * k, uz * s + (Math.random() - 0.5) * 2 * k + ux * sp,
          0.1 + Math.random() * 0.12, (0.35 + Math.random() * 0.4) * k, ['#fff2b0', '#ffcf3a', '#ff9a1f'][(Math.random() * 3) | 0], 0);
      }
      for (let n = 0; n < Math.round(6 * k); n++) spawn(x, y, z, ux * 2 * k + (Math.random() - 0.5), 0.6 + Math.random(), uz * 2 * k + (Math.random() - 0.5), 0.5 + Math.random() * 0.4, (0.45 + Math.random() * 0.3) * k, '#7a7a7a', -0.3, 0.6);
    },

    /** Étape 465 : une boule de feu qui ne déborde pas de `r` m (la zone de dégâts de la tourelle ancienne). */
    fireball(x, z, r = 6, k = 1) { // (étape 627 : k < 1 — moins de flammes et de fumée, l'explosion de la tourelle mobile)
      for (let n = 0; n < Math.round(110 * k); n++) {
        const a = Math.random() * Math.PI * 2, life = 0.35 + Math.random() * 0.45;
        const out = (r * (0.25 + Math.random() * 0.75)) / life * 0.85; // (au plus r, à la fin de sa vie)
        spawn(x + Math.cos(a) * 0.5, groundY + 0.5 + Math.random() * 1.2, z + Math.sin(a) * 0.5, Math.cos(a) * out, 2 + Math.random() * 6, Math.sin(a) * out,
          life, 0.45 + Math.random() * 0.55, FIRE[(Math.random() * 3) | 0], 4);
      }
      for (let n = 0; n < Math.round(30 * k); n++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * r * 0.7;
        spawn(x + Math.cos(a) * d, groundY + 0.4 + Math.random(), z + Math.sin(a) * d, Math.cos(a) * 0.6, 1 + Math.random() * 1.4, Math.sin(a) * 0.6,
          1.1 + Math.random() * 0.6, 0.5 + Math.random() * 0.4, ['#3e3e3e', '#5a5a5a', '#2c2c2c'][(Math.random() * 3) | 0], -0.1, 0.5);
      }
    },

    /** Fumée qui s'échappe tout autour d'un anneau (rayon `radius`) à la hauteur y, plus abondante (centre niveau 5). */
    emitSmokeRing(key, x, y, z, radius, dt, rate = 16, life = 2.8) {
      for (let k = due(key, rate, dt); k > 0; k--) {
        const a = Math.random() * Math.PI * 2, d = radius * (0.85 + Math.random() * 0.2);
        spawn(x + Math.cos(a) * d, y, z + Math.sin(a) * d, Math.cos(a) * 0.25, 1.15 + Math.random() * 0.35, Math.sin(a) * 0.25,
          life * (0.85 + Math.random() * 0.25), 0.35 + Math.random() * 0.2, SMOKE[(Math.random() * SMOKE.length) | 0], -0.05, 0.45);
      }
    },

    /** Irradiation : des particules vertes s'échappent de l'armée touchée et montent en tournoyant. */
    emitRadiation(key, x, z, dt, rate = 18) {
      for (let k = due(key, rate, dt); k > 0; k--) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 3.2;
        spawn(x + Math.cos(a) * d, groundY + 0.4 + Math.random() * 2, z + Math.sin(a) * d, -Math.sin(a) * 0.8, 1.2 + Math.random() * 1.2, Math.cos(a) * 0.8,
          0.9 + Math.random() * 0.6, 0.1 + Math.random() * 0.1, RAD[(Math.random() * RAD.length) | 0], 0.4);
      }
    },

    /** Séisme : de la poussière brune jaillit du sol, en anneaux autour du géant (rayon R). */
    emitQuake(key, x, z, R, dt, rate = 150) {
      for (let k = due(key, rate, dt); k > 0; k--) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * R;
        spawn(x + Math.cos(a) * d, groundY + 0.1, z + Math.sin(a) * d, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 1.5,
          0.6 + Math.random() * 0.5, 0.25 + Math.random() * 0.3, DUST[(Math.random() * DUST.length) | 0]);
      }
    },

    /** Impact d'un missile nucléaire : une énorme explosion, puis un champignon de fumée qui monte et s'étale (~4 s). */
    nukeBlast(x, z) {
      this.explode(x, z, 2.4);
      for (let k = 0; k < 90; k++) { // colonne
        const a = Math.random() * Math.PI * 2, d = Math.random() * 3;
        spawn(x + Math.cos(a) * d, groundY + Math.random() * 3, z + Math.sin(a) * d, Math.cos(a) * 0.4, 5 + Math.random() * 4, Math.sin(a) * 0.4,
          1.8 + Math.random() * 0.9, 0.4 + Math.random() * 0.3, FIRE[(Math.random() * FIRE.length) | 0], 0.9, 0.35);
      }
      for (let k = 0; k < 90; k++) { // chapeau du champignon
        const a = Math.random() * Math.PI * 2, out = 2 + Math.random() * 3.5;
        spawn(x + Math.cos(a) * 1.5, groundY + 9 + Math.random() * 2, z + Math.sin(a) * 1.5, Math.cos(a) * out, 0.4 + Math.random() * 0.6, Math.sin(a) * out,
          2.4 + Math.random() * 1.2, 0.45 + Math.random() * 0.35, ['#7a7a7a', '#9a9a9a', '#5c5c5c', '#ff9a1f'][(Math.random() * 4) | 0], -0.05, 0.6);
      }
      for (let k = 0; k < 80; k++) { // onde de choc au sol (jusqu'au bord de la zone, 50 m)
        const a = (k / 80) * Math.PI * 2;
        spawn(x + Math.cos(a) * 3, groundY + 0.3, z + Math.sin(a) * 3, Math.cos(a) * 28, 0.5, Math.sin(a) * 28, 1.6, 0.35, DUST[k % DUST.length], 0.3, 0.15);
      }
    },

    /** Missile intercepté en vol (anti-missile) : une petite explosion en l'air, des débris qui retombent. */
    airBurst(x, y, z) {
      for (let k = 0; k < 45; k++) {
        const a = Math.random() * Math.PI * 2, up = (Math.random() - 0.3) * 6, out = 2 + Math.random() * 5;
        spawn(x, groundY + y, z, Math.cos(a) * out, up, Math.sin(a) * out, 0.8 + Math.random() * 0.7, 0.15 + Math.random() * 0.2, FIRE[(Math.random() * FIRE.length) | 0]);
      }
    },

    /** Explosion d'une mine : plus grosse qu'une destruction, avec une fumée qui reste environ 2 s. */
    /**
     * Étape 638 : l'explosion d'une mine — une boule de feu qui grossit autour d'elle, des flammèches orange et rouges qui s'en
     * échappent, un flash blanc très bref et un peu de fumée qui monte du point d'impact. Étape 639 : la boule, centrée au sol,
     * couvre pile la zone d'influence de la mine (R : MINE_RANGE).
     */
    mineBlast(x, z, R = 10) {
      if (document.hidden) return;
      const scale = R / 4.6;
      let b = balls.find((q) => q.t >= q.life);
      if (!b) { const m = new THREE.Mesh(ballGeo, ballMat.clone()); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); b = { mesh: m }; balls.push(b); }
      Object.assign(b, { x, z, r: R, t: 0, life: 0.8 });
      b.mesh.visible = true;
      flash.position.set(x, groundY + 2.5, z); flashT = 0; flashMax = 90;
      for (let k = 0; k < 56; k++) { // les flammèches : de la surface de la boule, vers l'extérieur
        const a = Math.random() * Math.PI * 2, el = Math.random() * 1.2, ca = Math.cos(el), sp = (5 + Math.random() * 9) * scale * 0.5;
        const dx = Math.cos(a) * ca, dy = Math.sin(el), dz = Math.sin(a) * ca;
        spawn(x + dx * R * 0.3, groundY + 0.8 + dy * R * 0.3, z + dz * R * 0.3, dx * sp, dy * sp + 2, dz * sp,
          0.5 + Math.random() * 0.6, 0.16 + Math.random() * 0.26, ['#ff9a1f', '#ff5a1a', '#e2301a', '#ffb43a', '#c81e12'][(Math.random() * 5) | 0], 5);
      }
      later(0.25, () => { for (let k = 0; k < 24; k++) { // la fumée, du point d'impact : elle monte doucement et s'étale
        const a = Math.random() * Math.PI * 2, d = Math.random() * 1.2;
        spawn(x + Math.cos(a) * d, groundY + 0.4 + Math.random() * 0.8, z + Math.sin(a) * d, Math.cos(a) * 0.5, 1.2 + Math.random() * 1.4, Math.sin(a) * 0.5,
          1.8 + Math.random() * 1.0, 0.35 + Math.random() * 0.3, ['#4a4a4a', '#5e5e5e', '#3a3a3a', '#6e6e6e'][(Math.random() * 4) | 0], -0.15, 0.6);
      } });
    },

    /**
     * Étape 745 : l'impact d'un éclair en (x, z) — quelques étincelles (`n`), de la couleur de l'éclair (`color`, et des tons plus
     * clairs), qui jaillissent peu (elles retombent tout près) ; à la place de l'explosion de feu, trop chargée pour une pluie d'éclairs.
     */
    boltSparks(x, z, color = '#b6ff5a', n = 10) {
      const base = new THREE.Color(color), tones = [base.getHexString(), base.clone().lerp(_white, 0.45).getHexString(), base.clone().lerp(_white, 0.75).getHexString()].map((h) => `#${h}`);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, out = 0.6 + Math.random() * 1.8;
        spawn(x + Math.cos(a) * Math.random() * 0.4, groundY + 0.3 + Math.random() * 0.4, z + Math.sin(a) * Math.random() * 0.4,
          Math.cos(a) * out, 2 + Math.random() * 3, Math.sin(a) * out,
          0.35 + Math.random() * 0.35, 0.1 + Math.random() * 0.14, tones[(Math.random() * tones.length) | 0]);
      }
    },

    /** Explosion d'un bâtiment (ou d'une armée) détruit en (x, z). */
    explode(x, z, scale = 1) {
      const n = Math.round(90 * scale);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, up = 4 + Math.random() * 9;
        const out = (2 + Math.random() * 7) * scale;
        spawn(x + Math.cos(a) * Math.random() * 2, groundY + 0.6 + Math.random() * 2, z + Math.sin(a) * Math.random() * 2,
          Math.cos(a) * out, up, Math.sin(a) * out,
          0.8 + Math.random() * 1.0, (0.18 + Math.random() * 0.32) * Math.sqrt(scale), FIRE[(Math.random() * FIRE.length) | 0]);
      }
    },

    update(dt) {
      clockS += dt;
      for (const b of balls) { // (étape 638 : les boules de feu des mines)
        if (b.t >= b.life) continue;
        b.t += dt;
        const t = Math.min(1, b.t / b.life), g = 1 - Math.pow(1 - Math.min(1, t / 0.4), 3);
        b.mesh.position.set(b.x, groundY, b.z); // (centrée au sol : un dôme dont le bord, au sol, est la zone d'influence)
        b.mesh.scale.setScalar(Math.max(0.01, b.r * (0.15 + 0.85 * g)));
        const u = b.mesh.material.uniforms;
        u.uT.value = clockS; u.uHeat.value = 1 - t; u.uFade.value = t < 0.45 ? 1 : Math.max(0, 1 - (t - 0.45) / 0.55);
        if (b.t >= b.life) b.mesh.visible = false;
      }
      if (flashT < 1) { flashT += dt / 0.14; flash.intensity = flashMax * Math.max(0, 1 - flashT) ** 2; } else flash.intensity = 0; // (le flash : ~0,14 s)
      for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= clockS) { const { fn } = timers[i]; timers.splice(i, 1); fn(); }
      let w = 0;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) continue;
        p.vy -= p.g * dt;
        p.size += p.grow * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < groundY + 0.05) { p.y = groundY + 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } // rebond au sol
        p.rot += p.spin * dt;
        parts[w++] = p;
      }
      parts.length = w;
      for (let i = 0; i < w; i++) {
        const p = parts[i];
        const k = Math.min(1, p.life / (p.max * 0.4)); // rapetisse en fin de vie
        const sz = Math.max(0.001, p.size * k);
        _s.set(sz * p.sx, sz, sz); // (étape 170 : sx > 1 — une bûche, un éclat allongé)
        _m.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.rot, p.rot * 0.7, 0)), _s);
        mesh.setMatrixAt(i, _m);
        mesh.setColorAt(i, _c.set(p.color));
      }
      mesh.count = w;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    dispose() {
      for (const b of balls) { scene.remove(b.mesh); b.mesh.material.dispose(); }
      ballGeo.dispose(); ballMat.dispose(); scene.remove(flash);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      mesh.dispose?.();
    },
  };
}
