// Étape 489 (étape 491 : refait) : le FEU de Kleomène (« l'Ardente ») — trois shaders :
//  1) les FLAMMES : posées sur ce qui brûle (unité, bâtiment, sol du brasier), elles restent à leur place tant que ça brûle
//     et ONDULENT (balancement, langues qui vacillent, hauteur qui pulse) ; elles s'allument et s'éteignent en fondu. Un seul
//     nuage de points (des emplacements réservés à chaque cible) ; la forme est dessinée par le shader ; mélange additif.
//     Dans le brasier, leur taille varie beaucoup d'une flamme à l'autre.
//  2) les BRAISES : de petites particules de feu qui s'échappent de ce qui brûle, montent en dérivant et s'éteignent.
//  3) le BRASIER au sol : un disque du rayon du brasier — une brûlure sombre (mélange normal, légère) et, par-dessus, des
//     langues de feu qui défilent (bruit fbm, mélange additif). Assez transparent pour voir les unités dedans.

import * as THREE from 'three';

const MAX_FLAMES = 1500;
const MAX_EMBERS = 2500;
const FADE_IN = 0.5, FADE_OUT = 0.7; // s

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
`;

// ----- 1) les flammes, ancrées -----
const FLAME_VS = `
  attribute float aSize;
  attribute float aSeed;
  attribute float aK;
  uniform float uTime;
  uniform float uPpm;
  varying float vSeed;
  varying float vK;
  void main() {
    vSeed = aSeed; vK = aK;
    if (aK <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    float pulse = 1.0 + 0.09 * sin(uTime * 8.7 + aSeed * 31.0) + 0.05 * sin(uTime * 13.1 + aSeed * 7.0);
    float s = aSize * pulse * (0.6 + 0.4 * aK);
    vec3 p = position;
    p.y += s * 0.42; // (le pied de la flamme sur son point d'ancrage)
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = max(1.0, s * uPpm);
  }
`;
const FLAME_FS = `
  uniform float uTime;
  varying float vSeed;
  varying float vK;
  ${NOISE}
  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    uv.y = -uv.y; // (vers le haut)
    float t = uTime + vSeed * 17.0;
    float h = clamp((uv.y + 0.92) / 1.84, 0.0, 1.0);
    // balancement : plus fort en haut ; deux fréquences
    float sway = (sin(t * 5.3 + h * 3.2) * 0.16 + sin(t * 9.7 + h * 5.0) * 0.06) * h * h;
    float top = 0.8 + 0.12 * sin(t * 6.1) + 0.06 * sin(t * 11.3);
    float w = 0.58 * pow(1.0 - h, 0.65) * (1.0 + 0.14 * sin(t * 8.0 + h * 7.0));
    float d = abs(uv.x - sway) / max(w, 0.001);
    float tongue = noise(vec2(uv.x * 3.0 + vSeed * 9.0, uv.y * 2.6 - t * 3.4));
    float body = (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(-1.0, -0.82, uv.y) * (1.0 - smoothstep(top - 0.35, top, uv.y + (tongue - 0.5) * 0.35));
    body *= 0.75 + 0.45 * tongue;
    if (body < 0.02) discard;
    float core = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(-0.65, 0.2, uv.y));
    vec3 col = mix(vec3(0.85, 0.14, 0.02), vec3(1.0, 0.5, 0.08), smoothstep(0.0, 0.7, body));
    col = mix(col, vec3(1.0, 0.92, 0.6), core);
    col = mix(col, vec3(0.75, 0.1, 0.02), smoothstep(0.35, 0.85, h) * 0.6); // (la pointe, plus rouge)
    float a = min(1.0, body) * vK;
    gl_FragColor = vec4(col, a);
  }
`;

// ----- 2) les braises -----
const EMBER_VS = `
  attribute float aBirth;
  attribute float aLife;
  attribute float aSeed;
  attribute float aSize;
  attribute float aRise;
  uniform float uTime;
  uniform float uPpm;
  varying float vAge;
  varying float vSeed;
  void main() {
    float age = (uTime - aBirth) / aLife;
    vAge = age; vSeed = aSeed;
    if (age < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    vec3 p = position;
    p.y += aRise * age;
    float drift = 0.9 * age;
    p.x += (sin(aSeed * 6.283 + uTime * 2.7) * 0.6 + (aSeed - 0.5) * 2.0) * drift;
    p.z += (cos(aSeed * 4.1 + uTime * 2.3) * 0.6 + (fract(aSeed * 7.3) - 0.5) * 2.0) * drift;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = max(2.0, aSize * uPpm * (1.0 - 0.5 * age));
  }
`;
const EMBER_FS = `
  uniform float uTime;
  varying float vAge;
  varying float vSeed;
  void main() {
    float r = length(gl_PointCoord * 2.0 - 1.0);
    float a = 1.0 - smoothstep(0.15, 1.0, r);
    if (a < 0.02) discard;
    float flick = 0.7 + 0.3 * sin(uTime * 23.0 + vSeed * 50.0);
    vec3 col = mix(vec3(1.0, 0.85, 0.45), vec3(1.0, 0.42, 0.06), smoothstep(0.0, 0.5, vAge));
    col = mix(col, vec3(0.7, 0.1, 0.02), smoothstep(0.5, 1.0, vAge));
    a *= flick * smoothstep(0.0, 0.06, vAge) * (1.0 - smoothstep(0.6, 1.0, vAge));
    gl_FragColor = vec4(col, a);
  }
`;

// ----- 3) le brasier au sol -----
const GROUND_VS = `
  uniform float uR;
  varying vec2 vP;
  varying vec2 vUv;
  varying float vD;
  void main() {
    vP = position.xy * uR;
    vUv = position.xy * 0.5 + 0.5;
    vD = length(position.xy);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FIRE_FS = `
  uniform float uTime;
  uniform float uK;
  uniform vec2 uSeed;
  uniform sampler2D uMask;
  varying vec2 vP;
  varying vec2 vUv;
  varying float vD;
  ${NOISE}
  void main() {
    float land = smoothstep(0.35, 0.65, texture2D(uMask, vUv).r); // (étape 492 : seulement sur la carte — pas dans le vide ni sur l'eau)
    if (land < 0.01) discard;
    vec2 p = vP * 0.16 + uSeed;
    float n = fbm(p + vec2(0.0, -uTime * 0.55));
    float n2 = fbm(p * 2.3 + vec2(uTime * 0.3, -uTime * 1.15));
    float f = n * 0.62 + n2 * 0.48;
    float flame = smoothstep(0.5, 0.86, f);
    float ember = smoothstep(0.32, 0.62, f) * 0.28;
    float edge = 1.0 - smoothstep(0.84, 1.0, vD);
    float rim = smoothstep(0.78, 0.95, vD) * (1.0 - smoothstep(0.95, 1.0, vD)) * (0.5 + 0.5 * n2);
    float pulse = 0.82 + 0.18 * sin(uTime * 7.0 + n * 12.0);
    vec3 col = mix(vec3(0.6, 0.08, 0.01), vec3(1.0, 0.45, 0.06), flame);
    col = mix(col, vec3(1.0, 0.86, 0.48), smoothstep(0.78, 0.96, f));
    float a = (flame * 0.62 + ember + rim * 0.55) * edge * pulse * uK * land;
    gl_FragColor = vec4(col, a);
  }
`;
const SCORCH_FS = `
  uniform float uK;
  uniform vec2 uSeed;
  uniform sampler2D uMask;
  varying vec2 vP;
  varying vec2 vUv;
  varying float vD;
  ${NOISE}
  void main() {
    float land = smoothstep(0.35, 0.65, texture2D(uMask, vUv).r);
    if (land < 0.01) discard;
    float n = fbm(vP * 0.12 + uSeed);
    float edge = 1.0 - smoothstep(0.7 + 0.25 * n, 1.0, vD);
    gl_FragColor = vec4(vec3(0.08, 0.03, 0.01), (0.2 + 0.14 * n) * edge * uK * land);
  }
`;

/** Un nuage de points : ses tableaux, ses attributs (mis à jour en bloc). */
function cloud(n, fields, vs, fs, order) {
  const geo = new THREE.BufferGeometry();
  const arr = {}, attrs = [];
  for (const [name, size, fill] of fields) {
    arr[name] = new Float32Array(n * size);
    if (fill !== undefined) arr[name].fill(fill);
    const at = new THREE.BufferAttribute(arr[name], size);
    at.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, at);
    attrs.push(at);
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uPpm: { value: 10 } }, vertexShader: vs, fragmentShader: fs,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = order;
  points.userData.noPick = true;
  return { geo, mat, points, arr, flush() { for (const at of attrs) at.needsUpdate = true; } };
}

const MASK = 96; // (étape 492 : la résolution du masque du terrain d'un brasier)

/** ground(x, z) : l'endroit fait-il partie de la carte (terre ferme, ponts) ? — le feu ne s'y montre que là (étape 492). */
export function createFireFx({ scene, groundY = 0, ground = () => true }) {
  const group = new THREE.Group();
  group.name = 'fire-fx';
  scene.add(group);
  let time = 0;

  // ----- les flammes ancrées : chaque cible réserve ses emplacements -----
  const F = cloud(MAX_FLAMES, [['position', 3], ['aSize', 1, 0], ['aSeed', 1], ['aK', 1, 0]], FLAME_VS, FLAME_FS, 7);
  group.add(F.points);
  const free = Array.from({ length: MAX_FLAMES }, (_, i) => MAX_FLAMES - 1 - i);
  const sets = new Map(); // clé -> { slots: [{ i, ox, oy, oz }], k, alive }
  /** Les flammes d'une cible — créées la première fois : n flammes (décalage, hauteur, taille tirés une fois pour toutes). */
  function flameSet(key, make) {
    let s = sets.get(key);
    if (s) return s;
    s = { slots: [], k: 0, alive: true };
    for (const f of make()) {
      const i = free.pop();
      if (i === undefined) break;
      F.arr.aSize[i] = f.size; F.arr.aSeed[i] = Math.random();
      s.slots.push({ i, ox: f.ox, oy: f.oy, oz: f.oz });
    }
    sets.set(key, s);
    return s;
  }
  function place(s, x, z, k, seen = null) {
    s.alive = true;
    for (const sl of s.slots) {
      const px = x + sl.ox, pz = z + sl.oz;
      F.arr.position[sl.i * 3] = px; F.arr.position[sl.i * 3 + 1] = groundY + sl.oy; F.arr.position[sl.i * 3 + 2] = pz;
      sl.kb = seen && !seen(px, pz) ? 0 : k;
      F.arr.aK[sl.i] = s.k * sl.kb;
    }
  }
  const ring = (r, k) => { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r * k; return [Math.cos(a) * d, Math.sin(a) * d]; };

  // ----- les braises -----
  const E = cloud(MAX_EMBERS, [['position', 3], ['aBirth', 1, -1e6], ['aLife', 1, 1], ['aSeed', 1], ['aSize', 1], ['aRise', 1]], EMBER_VS, EMBER_FS, 8);
  group.add(E.points);
  let head = 0, dirtyE = false;
  function ember(x, y, z, size, up, life) {
    const i = head; head = (head + 1) % MAX_EMBERS;
    E.arr.position[i * 3] = x; E.arr.position[i * 3 + 1] = y; E.arr.position[i * 3 + 2] = z;
    E.arr.aBirth[i] = time; E.arr.aLife[i] = life; E.arr.aSeed[i] = Math.random(); E.arr.aSize[i] = size; E.arr.aRise[i] = up;
    dirtyE = true;
  }
  const acc = new Map();
  function pour(key, rate, dt, fn) {
    const v = (acc.get(key) ?? Math.random()) + rate * dt;
    let k = Math.floor(v);
    acc.set(key, v - k);
    while (k-- > 0) fn();
  }

  // ----- le brasier au sol -----
  const flat = new THREE.CircleGeometry(1, 72); // (à plat dans x, y — le maillage est couché ; le shader lit position.xy)
  const blazes = new Map(); // clé -> { fire, scorch }
  function blazeMesh(key, f) {
    let b = blazes.get(key);
    if (b) return b;
    const s = new THREE.Vector2(Math.random() * 50, Math.random() * 50);
    // (étape 492 : le masque du terrain sous le brasier, calculé une fois — le disque couché : son y local est -z)
    const data = new Uint8Array(MASK * MASK * 4);
    for (let j = 0; j < MASK; j++) for (let i = 0; i < MASK; i++) {
      const x = f.x + ((i + 0.5) / MASK * 2 - 1) * f.r, z = f.z - ((j + 0.5) / MASK * 2 - 1) * f.r;
      const o = (j * MASK + i) * 4, v = ground(x, z) ? 255 : 0;
      data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
    }
    const mask = new THREE.DataTexture(data, MASK, MASK, THREE.RGBAFormat);
    mask.magFilter = mask.minFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    const uFire = { uTime: { value: 0 }, uK: { value: 0 }, uR: { value: 1 }, uSeed: { value: s }, uMask: { value: mask } };
    const uScorch = { uK: { value: 0 }, uR: { value: 1 }, uSeed: { value: s }, uMask: { value: mask } };
    const mk = (u, fs, blending, y, order) => {
      const m = new THREE.Mesh(flat, new THREE.ShaderMaterial({ uniforms: u, vertexShader: GROUND_VS, fragmentShader: fs, transparent: true, depthWrite: false, blending }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = groundY + y;
      m.renderOrder = order;
      m.userData.noPick = true;
      group.add(m);
      return m;
    };
    b = { scorch: mk(uScorch, SCORCH_FS, THREE.NormalBlending, 0.12, 4), fire: mk(uFire, FIRE_FS, THREE.AdditiveBlending, 0.16, 5), mask };
    blazes.set(key, b);
    return b;
  }
  function dropBlaze(key) {
    const b = blazes.get(key);
    if (!b) return;
    for (const m of [b.fire, b.scorch]) { group.remove(m); m.material.dispose(); }
    b.mask.dispose();
    blazes.delete(key);
  }

  return {
    /**
     * À chaque image. units : [{ key, x, z, r, h }] (unités qui brûlent, visibles) ; buildings : idem (bâtiments dans le
     * brasier) ; fires : [{ key, x, z, r, k }] (brasiers visibles ; k : 0..1, apparition / extinction) ; seen(x, z) : l'endroit
     * est-il visible (les flammes au sol) ; ppm : pixels par mètre.
     */
    update({ units = [], buildings = [], fires = [], seen = () => true, ppm = 10 }, dt) {
      time += dt;
      for (const m of [F.mat, E.mat]) { m.uniforms.uTime.value = time; m.uniforms.uPpm.value = ppm; }
      for (const s of sets.values()) s.alive = false;
      const keys = new Set();
      for (const u of units) { // (une unité : 2 à 3 flammes sur elle, des braises)
        keys.add(u.key);
        const s = flameSet(u.key, () => Array.from({ length: 2 + (u.r > 2.5 ? 1 : 0) + (Math.random() < 0.5 ? 1 : 0) }, () => {
          const [ox, oz] = ring(u.r, 0.55);
          return { ox, oz, oy: u.h * (0.15 + Math.random() * 0.45), size: (0.9 + Math.random() * 0.7) * Math.max(0.8, Math.min(1.6, u.r / 1.8)) };
        }));
        place(s, u.x, u.z, 1);
        pour(u.key, 4 + u.r * 1.5, dt, () => { const [ox, oz] = ring(u.r, 0.5); ember(u.x + ox, groundY + u.h * (0.3 + Math.random() * 0.5), u.z + oz, 0.14 + Math.random() * 0.14, 2 + u.h * 0.6 + Math.random() * 2, 0.9 + Math.random() * 0.9); });
      }
      for (const u of buildings) { // (un bâtiment : 4 à 7 grandes flammes, beaucoup de braises)
        keys.add(u.key);
        const s = flameSet(u.key, () => Array.from({ length: 4 + Math.floor(Math.random() * 4) }, () => {
          const [ox, oz] = ring(u.r, 0.65);
          return { ox, oz, oy: u.h * (0.2 + Math.random() * 0.65), size: 1.8 + Math.random() * 2.2 };
        }));
        place(s, u.x, u.z, 1);
        pour(u.key, 10 + u.r * 1.5, dt, () => { const [ox, oz] = ring(u.r, 0.6); ember(u.x + ox, groundY + u.h * (0.4 + Math.random() * 0.6), u.z + oz, 0.18 + Math.random() * 0.2, 3 + u.h * 0.5 + Math.random() * 3, 1.1 + Math.random() * 1.1); });
      }
      const live = new Set();
      for (const f of fires) { // (le brasier : le sol en feu, et des flammes partout — de tailles très variées)
        live.add(f.key);
        const b = blazeMesh(f.key, f);
        for (const m of [b.fire, b.scorch]) { m.position.x = f.x; m.position.z = f.z; m.scale.set(f.r, f.r, 1); m.material.uniforms.uK.value = f.k; m.material.uniforms.uR.value = f.r; }
        b.fire.material.uniforms.uTime.value = time;
        keys.add(f.key);
        const s = flameSet(f.key, () => Array.from({ length: Math.round(f.r * f.r * 0.085) }, () => {
          const [ox, oz] = ring(f.r, 0.95), v = Math.random();
          return { ox, oz, oy: 0.1, size: 0.7 + v * v * 4 }; // (beaucoup de petites, quelques très grandes)
        }).filter((q) => ground(f.x + q.ox, f.z + q.oz))); // (étape 492 : pas dans le vide ni sur l'eau)
        place(s, f.x, f.z, f.k, seen);
        pour(f.key, f.r * f.r * 0.03 * f.k, dt, () => {
          const [ox, oz] = ring(f.r, 0.95), x = f.x + ox, z = f.z + oz;
          if (seen(x, z) && ground(x, z)) ember(x, groundY + 0.3 + Math.random() * 1.5, z, 0.14 + Math.random() * 0.18, 2.5 + Math.random() * 3.5, 1 + Math.random() * 1.2);
        });
      }
      for (const k of [...blazes.keys()]) if (!live.has(k)) dropBlaze(k);
      for (const k of acc.keys()) if (!keys.has(k)) acc.delete(k);
      // fondus : les flammes vivantes s'allument, les autres s'éteignent puis rendent leurs emplacements
      for (const [key, s] of sets) {
        if (s.alive) { s.k = Math.min(1, s.k + dt / FADE_IN); continue; }
        s.k -= dt / FADE_OUT;
        if (s.k <= 0) { for (const sl of s.slots) { F.arr.aK[sl.i] = 0; free.push(sl.i); } sets.delete(key); continue; }
        for (const sl of s.slots) F.arr.aK[sl.i] = s.k * (sl.kb ?? 1); // (à leur dernière place)
      }
      F.flush();
      if (dirtyE) { E.flush(); dirtyE = false; }
    },
    dispose() {
      for (const k of [...blazes.keys()]) dropBlaze(k);
      for (const c of [F, E]) { c.geo.dispose(); c.mat.dispose(); }
      flat.dispose();
      scene.remove(group);
    },
  };
}
