// Sol autour du décor (étape 171) : sous les gros rochers, un sol rocheux ; autour des ruines et de la statue, un pavage
// ancien. Les deux se fondent dans l'herbe de façon organique, sans cercle net : un dégradé vers une terre battue, et des
// dalles de roche ou des pavés de plus en plus clairsemés vers l'extérieur, avec de l'herbe entre eux.
//  - Un masque (calculé une fois au chargement, sur toute la carte) donne en chaque point le poids de la roche (r), celui
//    du pavage (g) et l'orientation du pavage (b : celle de la ruine).
//  - Le shader du sol dessine la roche (une roche brute, organique — étape 174) et les pavés en coordonnées du monde.

import * as THREE from 'three';
import * as GUERRE from './terrain.js'; // (étape 652 : ou une carte générée)

const PX = 0.5; // m par pixel du masque

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  const a = hash2(x0, y0, seed), b = hash2(x0 + 1, y0, seed), c = hash2(x0, y0 + 1, seed), d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y, seed) => (vnoise(x, y, seed) * 0.55 + vnoise(x * 2.1, y * 2.1, seed + 7) * 0.3 + vnoise(x * 4.3, y * 4.3, seed + 13) * 0.15);
const sstep = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Le masque : { texture, min: [x, z], size: [w, h] }. */
export function createGroundMask(t = GUERRE) {
  const { ROCKS = [], STATUE = null, RUINS = [], landBounds } = t;
  const box = landBounds();
  const minX = box.minX - 4, minZ = box.minZ - 4;
  const nx = Math.ceil((box.maxX - box.minX + 8) / PX), nz = Math.ceil((box.maxZ - box.minZ + 8) / PX);
  const data = new Uint8Array(nx * nz * 4);
  /** Applique une tache autour de (x, z) : canal 0 (roche) ou 1 (pavage), rayon du cœur r, étendue du fondu `fade`. */
  const patch = (x, z, r, fade, ch, seed, angle = 0) => {
    const R = r + fade + 6;
    const i0 = Math.max(0, Math.floor((x - R - minX) / PX)), i1 = Math.min(nx - 1, Math.ceil((x + R - minX) / PX));
    const j0 = Math.max(0, Math.floor((z - R - minZ) / PX)), j1 = Math.min(nz - 1, Math.ceil((z + R - minZ) / PX));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const wx = minX + i * PX, wz = minZ + j * PX, d = Math.hypot(wx - x, wz - z);
        const o = (j * nx + i) * 4;
        if (ch === 1 && d < R) data[o + 2] = Math.round((((angle % Math.PI) + Math.PI) % Math.PI) / Math.PI * 255); // (orientation : sur toute l'étendue)
        // Bord organique : la distance est bousculée par un bruit (lobes, criques), et le fondu est irrégulier
        const n = fbm(wx / 6.5, wz / 6.5, seed) - 0.5, m = fbm(wx / 2.2, wz / 2.2, seed + 31) - 0.5;
        const dd = d + n * fade * 1.5 + m * 1.6;
        const w = 1 - sstep(r * 0.55, r + fade, dd);
        const v = Math.round(Math.max(0, Math.min(1, w)) * 255);
        if (v > data[o + ch]) data[o + ch] = v;
      }
    }
  };
  for (const k of ROCKS) if (!k.bridge) patch(k.x, k.z, k.r * 1.05, k.r * 0.9 + 3, 0, (k.seed ?? 1) * 3 + 1); /* (étape 340 : pas sur les ponts) */
  if (STATUE) patch(STATUE[0], STATUE[1], STATUE[2] + 1, 6, 1, 77, (STATUE[3] * Math.PI) / 180);
  for (const [x, z, r, seed, deg] of RUINS ?? []) patch(x, z, r + 0.5, 6, 1, seed + 5, (deg * Math.PI) / 180);
  for (let o = 3; o < data.length; o += 4) data[o] = 255;
  const texture = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, min: new THREE.Vector2(minX, minZ), size: new THREE.Vector2(nx * PX, nz * PX) };
}

/** GLSL : déclarations (uniforms et fonctions). */
export const GROUND_PARS = /* glsl */ `
uniform sampler2D uGroundMask;
uniform vec2 uGroundMin;
uniform vec2 uGroundSize;
float gpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gpNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gpHash(i), gpHash(i + vec2(1.0, 0.0)), u.x), mix(gpHash(i + vec2(0.0, 1.0)), gpHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float gpFbm(vec2 p) { return gpNoise(p) * 0.5 + gpNoise(p * 2.03 + 11.0) * 0.28 + gpNoise(p * 4.11 + 23.0) * 0.14 + gpNoise(p * 8.3 + 5.0) * 0.08; }
vec2 gpHash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// Cellules de Voronoï : x = distance au bord de la cellule, yz = identifiant de la cellule
vec3 gpVoronoi(vec2 p) {
  vec2 g = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), c = o + gpHash2(g + o) * 0.85;
    float d = dot(c - f, c - f);
    if (d < d1) { d2 = d1; d1 = d; id = g + o; } else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d2) - sqrt(d1), id);
}
`;

/** GLSL : appliqué à diffuseColor.rgb (l'herbe), avec la position du monde `xz`. */
export const GROUND_APPLY = /* glsl */ `
{
  vec2 xz = vWorldXZ;
  vec3 mk = texture2D(uGroundMask, (xz - uGroundMin) / uGroundSize).rgb;
  vec3 dirt = vec3(0.40, 0.34, 0.24); // terre battue (le fondu vers l'herbe)
  // Roche (étape 174) : une masse de roche brute, sans structure — des teintes qui varient en nappes, des veines et des
  // fissures sinueuses, quelques graviers ; son bord est déchiqueté par le bruit et se perd dans une terre caillouteuse
  if (mk.r > 0.004) {
    float wr = mk.r;
    float big = gpFbm(xz * 0.22), mid = gpFbm(xz * 0.7 + 17.0), fine = gpFbm(xz * 2.6 + 41.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(dirt, vec3(0.37, 0.35, 0.31), 0.4), smoothstep(0.0, 0.7, wr) * 0.7);
    float edge = wr + (big - 0.5) * 0.55 + (fine - 0.5) * 0.18;           // bord irrégulier, avec des avancées et des îlots
    float rockAmt = smoothstep(0.42, 0.5, edge);
    vec3 rock = mix(vec3(0.34, 0.33, 0.30), vec3(0.56, 0.54, 0.50), smoothstep(0.25, 0.75, mid));
    rock = mix(rock, vec3(0.45, 0.41, 0.35), smoothstep(0.55, 0.8, big) * 0.5);  // nappes plus chaudes (oxydes)
    rock *= 0.9 + 0.2 * fine;
    float vein = 1.0 - abs(gpFbm(xz * 0.45 + 7.0) * 2.0 - 1.0);              // fissures sinueuses (bruit « en crête »)
    rock = mix(rock, vec3(0.22, 0.21, 0.19), smoothstep(0.93, 0.985, vein) * 0.75);
    float vein2 = 1.0 - abs(gpFbm(xz * 1.4 + 3.0) * 2.0 - 1.0);
    rock = mix(rock, vec3(0.27, 0.26, 0.24), smoothstep(0.955, 0.99, vein2) * 0.35);
    rock = mix(rock, vec3(0.33, 0.40, 0.25), smoothstep(0.62, 0.8, gpFbm(xz * 0.9 + 23.0)) * 0.35); // un peu de lichen
    diffuseColor.rgb = mix(diffuseColor.rgb, rock, rockAmt);
    // graviers épars autour de la roche
    vec2 gc = floor(xz * 2.2);
    float pebble = step(0.86, gpHash(gc)) * smoothstep(0.2, 0.42, edge) * (1.0 - rockAmt);
    vec2 gf = fract(xz * 2.2) - 0.5;
    pebble *= 1.0 - smoothstep(0.18, 0.3, length(gf));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.48, 0.44) * (0.85 + 0.3 * gpHash(gc + 5.0)), pebble);
  }
  // Pavage ancien : des pavés en quinconce (orientés comme la ruine), qui manquent de plus en plus vers l'herbe
  if (mk.g > 0.004) {
    float wp = mk.g;
    float a = mk.b * 3.14159265;
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * xz;
    q /= vec2(0.95, 0.7);
    float row = floor(q.y);
    q.x += mod(row, 2.0) * 0.5;
    vec2 id = floor(q), f = fract(q);
    float edge = min(min(f.x, 1.0 - f.x) * 0.95, min(f.y, 1.0 - f.y) * 0.7);
    float h = gpHash(id);
    diffuseColor.rgb = mix(diffuseColor.rgb, dirt, smoothstep(0.0, 0.8, wp) * 0.5);
    float present = step(h, wp * 1.5 - 0.28);
    vec3 pave = mix(vec3(0.55, 0.51, 0.44), vec3(0.74, 0.70, 0.61), gpHash(id + 1.3));
    pave *= 0.92 + 0.1 * gpHash(floor(q * 3.0));
    pave = mix(pave, vec3(0.35, 0.33, 0.29), 1.0 - smoothstep(0.02, 0.07, edge)); // joints
    diffuseColor.rgb = mix(diffuseColor.rgb, pave, present * smoothstep(0.04, 0.2, wp));
  }
}
`;
