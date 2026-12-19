// Étape 791 : l'HERBE de l'île de Tourelle shoot (option C : le sol animé + des touffes en 3D, clairsemées).
//  - le SOL : une texture d'herbe générée ici (des brins dessinés dans un canevas, en niveaux de gris — elle module les verts de
//    l'île sans changer leur teinte), qui ondule sous le vent (des vagues de vent passent sur l'île) — island.js, option `grass` ;
//  - les TOUFFES : quelques milliers de petites touffes de brins (un seul InstancedMesh, des triangles pleins : ni transparence
//    ni texture), qui se balancent de droite à gauche dans la carte graphique, et se couchent au passage des tourelles.
// Le réglage « Herbe » des Paramètres : complète, légère (par défaut sur tablette) ou désactivée.
import * as THREE from 'three';
import { mulberry32 } from '../../biomes/abondance/terrain.js';
import { settingsSection } from '../../sound-settings.js';

/** Le nombre de touffes selon le réglage. */
export const GRASS_COUNTS = Object.freeze({ full: 24000, light: 10000, off: 0 }); // (étape 792 : plus dense — 11 000 et 4 500 avant)
const QUALITIES = ['full', 'light', 'off'];
const QUALITY_LABEL = { full: 'Complète', light: 'Légère', off: 'Désactivée' };
const STORE = 'gp-grass';
const PUSH_N = 8;           // tourelles qui couchent l'herbe (au plus)
const EDGE = 2.5;           // m : la marge au bord de l'île
const TUFT_H = [0.55, 0.85]; // m : la hauteur d'une touffe (la plus haute de ses brins)

export function loadGrassQuality(touch) {
  try { const q = localStorage.getItem(STORE); if (QUALITIES.includes(q)) return q; } catch { /* rien */ }
  return touch ? 'light' : 'full';
}

/** Le temps du vent (s) : partagé par le sol et les touffes. */
export const grassUniforms = () => ({ uGrassT: { value: 0 }, uGrassAnim: { value: 1 } });

/** La texture du sol : des brins d'herbe en niveaux de gris autour du gris moyen (× 2 dans le shader : 1 en moyenne), raccordable. */
export function makeGrassTexture(seed = 7) {
  const N = 256, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgb(122,122,122)';
  g.fillRect(0, 0, N, N);
  const rng = mulberry32(seed * 7919 + 3);
  const blade = (x, y, h, lean, w, l) => {
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { // (les bords se raccordent)
      const bx = x + ox, by = y + oy;
      if (bx < -40 || bx > N + 40 || by < -40 || by > N + 40) continue;
      g.beginPath();
      g.moveTo(bx - w, by);
      g.quadraticCurveTo(bx + lean * h * 0.3, by - h * 0.6, bx + lean * h, by - h);
      g.quadraticCurveTo(bx + lean * h * 0.3 + w * 0.4, by - h * 0.55, bx + w, by);
      g.closePath();
      g.fillStyle = `rgb(${l},${Math.min(255, l + 4)},${Math.max(0, l - 6)})`;
      g.fill();
    }
  };
  for (let i = 0; i < 260; i++) { // (des ombres douces, en dessous)
    const x = rng() * N, y = rng() * N, r = 6 + rng() * 14, l = 92 + rng() * 22 | 0;
    g.fillStyle = `rgba(${l},${l},${l},0.35)`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 2600; i++) { // (les brins : des sombres d'abord, des clairs par-dessus)
    const k = i / 2600, l = (70 + k * 120 + (rng() - 0.5) * 40) | 0;
    blade(rng() * N, rng() * N, 7 + rng() * 15, (rng() - 0.5) * 0.7, 0.9 + rng() * 0.9, Math.max(40, Math.min(230, l)));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace; // (un multiplicateur : pas une couleur)
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** Le vent, en GLSL (partagé par le sol et les touffes) : son balancement (−1…1) et ses rafales (0…1) en un point du sol. */
export const WIND_GLSL = `
uniform float uGrassT;
uniform float uGrassAnim;
float grassSway(vec2 p) { float ph = p.x * 0.35 + p.y * 0.22; return (sin(uGrassT * 2.1 + ph) * 0.65 + sin(uGrassT * 3.7 + ph * 1.7) * 0.35) * uGrassAnim; }
float grassGust(vec2 p) { return smoothstep(0.55, 1.0, sin(dot(p, vec2(0.06, 0.035)) - uGrassT * 0.9) * 0.5 + 0.5) * uGrassAnim; }`;

/** Le sol animé : à mettre dans le shader du dessus de l'île, après le calcul de diffuseColor (vWorldXZ, uGrassTex). */
export const GROUND_GRASS_GLSL = `
  {
    vec2 gp = vWorldXZ / 3.2;
    gp.x += grassSway(vWorldXZ) * 0.018 + grassGust(vWorldXZ) * 0.03; /* (les brins dessinés ondulent) */
    vec3 det = texture2D(uGrassTex, gp).rgb * 2.0;
    diffuseColor.rgb *= mix(vec3(1.0), det, 0.5) * (1.0 + 0.09 * grassGust(vWorldXZ)); /* (une vague de vent : plus clair) */
  }`;

/** Une touffe : 5 brins (des triangles pleins, du sombre au pied au clair à la pointe), écartés en éventail. */
function tuftGeometry() {
  const pos = [], col = [], nor = [];
  const blades = [[0, 1, 0.0], [1.25, 0.82, 0.12], [2.5, 0.7, -0.1], [3.8, 0.9, 0.08], [5.1, 0.75, -0.06]];
  for (const [a, h, lean] of blades) {
    const dx = Math.cos(a), dz = Math.sin(a), r = 0.12, w = 0.07;
    const bx = dx * r, bz = dz * r, tx = dx * (r + 0.22) + lean, tz = dz * (r + 0.22);
    const px = -dz * w, pz = dx * w; // (la largeur du pied, en travers)
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    col.push(0.78, 0.78, 0.78, 0.85, 0.85, 0.85, 1.35, 1.38, 1.25);
    for (let i = 0; i < 3; i++) nor.push(0, 1, 0); // (éclairée comme le sol)
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}

// (les verts des touffes : ceux de l'île, un peu plus clairs — espace linéaire)
const TONES = [[0.19, 0.5, 0.1], [0.08, 0.3, 0.06], [0.08, 0.4, 0.24], [0.3, 0.62, 0.13], [0.42, 0.52, 0.11]].map(([r, g, b]) => new THREE.Color(r, g, b));

/**
 * Les touffes de l'île (rayon `radius` au plus ; étape 792 : `inside(x, z)` — sur la terre ferme, l'île n'étant plus un cercle),
 * hors des zones `avoid` ([x, z, r]…) et du sol rocheux (`ground` : le masque du sol de l'île — island.ground). Rend { mesh,
 * setAvoid(list), setCount(n), setPushers(list [{ x, z, r }]), dispose() } ; `uniforms` : grassUniforms() (le vent, partagé avec le sol).
 */
export function createGrass({ radius, groundY = 0, seed = 1, count = GRASS_COUNTS.full, uniforms, inside = null, ground = null }) {
  const MAX = GRASS_COUNTS.full;
  const geo = tuftGeometry();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const push = Array.from({ length: PUSH_N }, () => new THREE.Vector3(0, 0, 0));
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uPush: { value: push } });
    if (ground) Object.assign(shader.uniforms, { uGroundMask: { value: ground.texture }, uGroundMin: { value: ground.min }, uGroundSize: { value: ground.size } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_GLSL}\nuniform vec3 uPush[${PUSH_N}];${ground ? '\nuniform sampler2D uGroundMask;\nuniform vec2 uGroundMin;\nuniform vec2 uGroundSize;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
    float hk = clamp(position.y, 0.0, 1.0); hk *= hk;          /* (le pied ne bouge pas, la pointe le plus) */
    vec3 d = vec3(grassSway(ip) * 0.16 + grassGust(ip) * 0.22, 0.0, grassGust(ip) * 0.05) * hk;
    float down = 0.0;
    for (int i = 0; i < ${PUSH_N}; i++) {                       /* (une tourelle : l'herbe se couche autour d'elle) */
      vec3 q = uPush[i];
      if (q.z <= 0.0) continue;
      vec2 v = ip - q.xy; float l = length(v);
      float k = 1.0 - smoothstep(q.z * 0.55, q.z, l);
      if (k > 0.0 && l > 0.001) { d.xz += normalize(v) * k * 0.45 * hk; down = max(down, k); }
    }
    mat3 m = mat3(instanceMatrix);
    float s2 = dot(m[0], m[0]);
    transformed += transpose(m) * d / s2;                      /* (le vent est celui du monde, quelle que soit la touffe) */
    transformed.y *= 1.0 - 0.55 * down;
${ground ? `    vec3 mk = texture2D(uGroundMask, (ip - uGroundMin) / uGroundSize).rgb;  /* (étape 792 : pas sur le sol rocheux, ni sur le pavage) */
    if (max(mk.r, max(mk.g, mk.b)) > 0.003) transformed = vec3(0.0);` : ''}
  }`);
    shader.fragmentShader = shader.fragmentShader // (les deux faces d'un brin éclairées comme le sol — par le haut)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  mat.customProgramCacheKey = () => (ground ? 'gp-grass-792-mask' : 'gp-grass-792');
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.name = 'grass';
  let avoid = [], want = count;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  function place() {
    const rng = mulberry32((seed ?? 1) * 4241 + 91);
    let n = 0;
    const R = radius - EDGE;
    for (let tries = 0; n < want && tries < want * 6; tries++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * R, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const yaw = rng() * Math.PI * 2, h = TUFT_H[0] + rng() * (TUFT_H[1] - TUFT_H[0]), tone = rng(), shade = 0.85 + rng() * 0.3;
      if (avoid.some(([ax, az, ar]) => (x - ax) ** 2 + (z - az) ** 2 < ar * ar)) continue;
      if (inside && !inside(x, z)) continue; // (étape 792 : l'île organique)
      _q.setFromAxisAngle(_y, yaw);
      _s.setScalar(h);
      _m.compose(_p.set(x, groundY, z), _q, _s);
      mesh.setMatrixAt(n, _m);
      const i = Math.floor(tone * TONES.length);
      _c.copy(TONES[i]).lerp(TONES[(i + 1) % TONES.length], rng() * 0.5).multiplyScalar(shade);
      mesh.setColorAt(n, _c);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.visible = n > 0;
  }
  place();
  return {
    mesh,
    /** Les zones sans herbe ([x, z, r]…) : les zones de départ, les bâtiments neutres, les taches de roche. */
    setAvoid(list) { avoid = list ?? []; place(); },
    setCount(n) { want = Math.max(0, Math.min(MAX, n | 0)); place(); },
    /** Les tourelles qui couchent l'herbe : [{ x, z, r }…] (au plus PUSH_N). */
    setPushers(list) {
      for (let i = 0; i < PUSH_N; i++) { const p = list[i]; if (p) push[i].set(p.x, p.z, p.r); else push[i].set(0, 0, 0); }
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose?.(); },
  };
}

/** La ligne « Herbe » des Paramètres (un bouton qui passe d'un réglage à l'autre). */
export function grassSettings(quality, onChange) {
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;flex-direction:column;gap:.45rem;margin-top:.6rem';
  el.append(settingsSection('Affichage'));
  const row = document.createElement('div');
  row.className = 'snd-key-row';
  const name = document.createElement('span');
  name.textContent = 'Herbe';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'snd-key';
  b.title = 'Complète : le plus d’herbe ; légère : moins de touffes (tablettes) ; désactivée : le sol immobile, sans touffes';
  const paint = () => { b.textContent = QUALITY_LABEL[quality]; };
  b.addEventListener('click', () => {
    quality = QUALITIES[(QUALITIES.indexOf(quality) + 1) % QUALITIES.length];
    try { localStorage.setItem(STORE, quality); } catch { /* rien */ }
    paint();
    onChange?.(quality);
  });
  paint();
  row.append(name, b);
  el.append(row);
  return el;
}
