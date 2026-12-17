// Décors fixes (étape 167), low poly, inspirés d'un jardin antique envahi par la nature :
//   - Guerrion, la statue du guerrier (STATUE) et les ruines antiques (RUINS) : assets importés, pierre moussue (étapes 314, 316) ;
//   - les arcs de triomphe (ARCHES) et les temples (TEMPLES) : assets importés (étapes 307, 312) ;
//   - des bouquets de champignons colorés (étape 612, asset champs.glb ; FLOWERS) — ils se traversent, contrairement aux autres.
// Tout est fusionné en trois maillages (couleurs par sommet, facettes nettes).

import * as THREE from 'three';
import { STATUE, RUINS, FLOWERS, DECOR, ARCHES, TEMPLES, mulberry32 } from './terrain.js';
import { ARCH } from './arch-model.js';
import { TEMPLE } from './temple-model.js';
import { guerrionArrays } from './guerrion-model.js';
import { ruinsArrays } from './ruins-model.js';
import { PATTERN_HEAD } from './command-center.js';
import { loadTexture, patchShader } from './shader-kit.js'; // (étape 598 : textures et shaders, outils communs)
import { makeBlob, blobParts } from './building-blobs.js'; // (étape 437 : ombres diffuses)

/**
 * Étape 307 : l'ARC DE TRIOMPHE — l'asset importé (arch-model.js) : les bas-reliefs (texture et carte de normales) et la pierre
 * grise lisse, deux groupes d'une même géométrie ; les ombres cuites (aoUv) sur les deux. Matériaux partagés par les six arcs.
 */
let archMats = null;
function archMaterials() {
  if (archMats) return archMats;
  const ao = loadTexture('arc-ao.jpg');
  const withAo = (mat, key) => {
    mat.onBeforeCompile = (sh) => patchShader(sh, {
      uniforms: { bakedAo: ao },
      vertexHead: 'attribute vec2 aoUv;\nvarying vec2 vAoUv;', vertexMain: 'vAoUv = aoUv;',
      fragmentHead: 'uniform sampler2D bakedAo;\nvarying vec2 vAoUv;', color: 'diffuseColor.rgb *= texture2D(bakedAo, vAoUv).r;',
    });
    mat.customProgramCacheKey = () => `arch-${key}`;
    return mat;
  };
  archMats = [
    withAo(new THREE.MeshLambertMaterial({ map: loadTexture('arc-ornements.jpg', { srgb: true }), normalMap: loadTexture('arc-ornements-normal.jpg') }), 'ornament'),
    withAo(new THREE.MeshLambertMaterial({ color: '#a7a8a8' }), 'castle'),
  ];
  return archMats;
}
/**
 * Étape 314 : GUERRION — la statue du guerrier, l'asset importé : de la pierre grise veinée, un peu de MOUSSE par endroits (sur les
 * faces tournées vers le ciel, par plaques, et au pied), ses ombres cuites. Étape 316 : les RUINES ANTIQUES (ruines.glb), même
 * matériau avec leurs propres ombres cuites. Un matériau par sorte, partagé.
 */
const GUERRION_YAW = (20 * Math.PI) / 180;
const mossMats = {};
function mossMaterial(key, aoFile) {
  if (mossMats[key]) return mossMats[key];
  const ao = loadTexture(aoFile);
  const mat = new THREE.MeshLambertMaterial({ color: '#b9bab6' });
  mat.onBeforeCompile = (sh) => patchShader(sh, {
    uniforms: { bakedAo: ao },
    vertexHead: 'attribute vec2 aoUv;\nattribute vec3 localP;\nattribute vec3 localN;\nvarying vec2 vAoUv;\nvarying vec3 vLP;\nvarying vec3 vLN;',
    vertexMain: 'vAoUv = aoUv;\nvLP = localP;\nvLN = localN;',
    fragmentHead: `
uniform sampler2D bakedAo;
varying vec2 vAoUv;
varying vec3 vLP;
varying vec3 vLN;
float gHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float gNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x), mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x), mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float gFbm(vec3 p) { return gNoise(p) * 0.55 + gNoise(p * 2.1) * 0.3 + gNoise(p * 4.3) * 0.15; }`,
    color: `
vec3 n = normalize(vLN);
float v = gFbm(vLP * 0.9);
vec3 stone = vec3(0.86 + 0.22 * v) * (0.94 + 0.08 * gNoise(vLP * 7.0));
// la mousse : sur le dessus (n.y), par plaques (bruit), et un peu au pied
float up = smoothstep(0.25, 0.85, n.y);
float patches = smoothstep(0.52, 0.66, gFbm(vLP * 0.45 + 3.7));
float foot = smoothstep(1.4, 0.2, vLP.y) * smoothstep(0.45, 0.6, gFbm(vLP * 0.8 + 9.1));
float moss = clamp(max(up * patches, foot), 0.0, 1.0) * 0.9;
vec3 mossCol = mix(vec3(0.24, 0.36, 0.14), vec3(0.36, 0.48, 0.2), gNoise(vLP * 5.0));
diffuseColor.rgb = mix(diffuseColor.rgb * stone, mossCol, moss) * texture2D(bakedAo, vAoUv).r;`,
  });
  mat.customProgramCacheKey = () => `moss-${key}`;
  return (mossMats[key] = mat);
}
/** Un asset de pierre moussue (positions, normales, uv des ombres cuites) en (x, z), tourné de `yaw`. */
function mossMesh(d, key, aoFile, x, z, yaw) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor.slice(), 3));
  g.setAttribute('localP', new THREE.BufferAttribute(d.pos, 3)); // (motif et mousse dans le repère de l'asset)
  g.setAttribute('localN', new THREE.BufferAttribute(d.nor, 3));
  g.setAttribute('aoUv', new THREE.BufferAttribute(d.ao, 2));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, GROUND_Y, z));
  const mesh = new THREE.Mesh(g, mossMaterial(key, aoFile));
  mesh.name = key;
  return mesh;
}
let guerrionData = null, ruinsData = null;
const guerrionMesh = (x, z) => mossMesh(guerrionData ??= guerrionArrays(), 'guerrion', 'guerrion-ao.jpg', x, z, GUERRION_YAW);
const ruinsMesh = (x, z, deg) => mossMesh(ruinsData ??= ruinsArrays(), 'ruines', 'ruines-ao.jpg', x, z, THREE.MathUtils.degToRad(deg));
/** Étape 312 : le TEMPLE — pierre grise (le motif de pierre du centre de commandement), ombres cuites ; matériau partagé. */
let templeMat = null;
function templeMesh(x, z, yaw) {
  if (!templeMat) {
    const ao = loadTexture('temple-ao.jpg');
    templeMat = new THREE.MeshLambertMaterial({ color: '#c8cacc' });
    templeMat.onBeforeCompile = (sh) => patchShader(sh, {
      uniforms: { bakedAo: ao },
      vertexHead: 'attribute vec2 aoUv;\nvarying vec2 vAoUv;\nattribute vec3 localP;\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;\nattribute vec3 localN;',
      vertexMain: 'vAoUv = aoUv;\nvLocalP = localP;\nvLocalN = localN;',
      fragmentHead: `${PATTERN_HEAD}\nuniform sampler2D bakedAo;\nvarying vec2 vAoUv;`,
      color: 'diffuseColor.rgb *= brickTone(vLocalP, normalize(vLocalN)) * texture2D(bakedAo, vAoUv).r;',
    });
    templeMat.customProgramCacheKey = () => 'temple';
  }
  const parts = [TEMPLE.castle, TEMPLE.roof];
  const n = parts.reduce((s, p) => s + p.pos.length / 3, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ao = new Float32Array(n * 2);
  let o = 0;
  for (const p of parts) { pos.set(p.pos, o * 3); nor.set(p.nor, o * 3); ao.set(p.ao, o * 2); o += p.pos.length / 3; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('localP', new THREE.BufferAttribute(pos.slice(), 3)); // (le motif suit l'asset, pas le monde)
  g.setAttribute('localN', new THREE.BufferAttribute(nor.slice(), 3));
  g.setAttribute('aoUv', new THREE.BufferAttribute(ao, 2));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, GROUND_Y, z));
  const mesh = new THREE.Mesh(g, templeMat);
  mesh.name = 'temple';
  return mesh;
}
/**
 * Étape 751 (Tourelle shoot) : un monument seul, en (x, z), tourné de `yaw` — 'temple', 'ruins', 'arch' ou 'statue' (Guerrion, à
 * son orientation). Son propre maillage (le matériau est partagé) : à libérer avec geometry.dispose().
 */
export function monumentMesh(kind, x, z, yaw = 0) {
  if (kind === 'temple') return templeMesh(x, z, yaw);
  if (kind === 'arch') return archMesh(x, z, yaw);
  if (kind === 'ruins') return ruinsMesh(x, z, THREE.MathUtils.radToDeg(yaw));
  return guerrionMesh(x, z);
}
/** Un arc de triomphe en (x, z), tourné de `yaw` : une géométrie (deux groupes : bas-reliefs, pierre), en coordonnées du monde. */
function archMesh(x, z, yaw) {
  const g = new THREE.BufferGeometry(), parts = [ARCH.ornament, ARCH.castle];
  const n = parts.reduce((s, p) => s + p.pos.length / 3, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), ao = new Float32Array(n * 2);
  let o = 0;
  parts.forEach((p, k) => {
    const c = p.pos.length / 3;
    pos.set(p.pos, o * 3); nor.set(p.nor, o * 3); if (p.uv.length) uv.set(p.uv, o * 2); ao.set(p.ao, o * 2);
    g.addGroup(o, c, k);
    o += c;
  });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aoUv', new THREE.BufferAttribute(ao, 2));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, GROUND_Y, z));
  const mesh = new THREE.Mesh(g, archMaterials());
  mesh.name = 'arc-de-triomphe';
  return mesh;
}
import { GROUND_Y } from './island.js';
import { mergeColored } from './rivers.js';

import { MUSHROOMS } from './mushroom-model.js';

/**
 * Étape 612 : un bouquet de CHAMPIGNONS (asset champs.glb : 5 champignons, ombres cuites) à la place des touffes de fleurs.
 * 4 déclinaisons (seed % 4), chacune sa taille et ses couleurs : tige verte, chapeau d'une couleur principale (2 des 5 champignons
 * d'une seconde couleur), dessous du chapeau plus clair, points clairs sur le chapeau ; un léger écart de teinte par champignon.
 */
const C = (hex) => new THREE.Color(hex);
const CREAM = C('#f1e6c8');
const MUSH_KINDS = [
  { scale: 0.75, stem: C('#5aa640'), cap: C('#d8322b'), alt: C('#f0a030'), dot: C('#f6f1e4') }, // petits : rouges (et orangés)
  { scale: 0.9, stem: C('#62ad3c'), cap: C('#e9792a'), alt: C('#f2c23a'), dot: C('#fff3cf') }, // orange (et jaunes)
  { scale: 1.05, stem: C('#4f9e44'), cap: C('#8a4fd0'), alt: C('#d0509a'), dot: C('#efe4ff') }, // violets (et roses)
  { scale: 1.25, stem: C('#56a84a'), cap: C('#2f8fd6'), alt: C('#36b6a8'), dot: C('#ffffff') }, // grands : bleus (et turquoise)
];
// Étape 614 : sous chaque champignon, une légère ombre diffuse (le disque des bâtiments) — son pied (x, z) et le rayon de son chapeau
const MUSH_FOOT = (() => {
  const { pos, part, mush } = MUSHROOMS, acc = Array.from({ length: 5 }, () => ({ x: 0, z: 0, n: 0, r: 0 }));
  for (let t = 0; t < part.length; t++) if (part[t] === 0) for (let v = 0; v < 3; v++) { const a = acc[mush[t]], o = (t * 3 + v) * 3; a.x += pos[o]; a.z += pos[o + 2]; a.n++; }
  for (const a of acc) { a.x /= a.n; a.z /= a.n; }
  for (let t = 0; t < part.length; t++) if (part[t] === 1) for (let v = 0; v < 3; v++) { const a = acc[mush[t]], o = (t * 3 + v) * 3; a.r = Math.max(a.r, Math.hypot(pos[o] - a.x, pos[o + 2] - a.z)); }
  return acc;
})();
const MUSH_SHADOW_K = 1.15; // (le rayon de l'ombre : un peu plus large que le chapeau)
function mushroomParts(x, z, seed) {
  const rng = mulberry32(seed * 131 + 7), kind = MUSH_KINDS[seed % 4];
  const alt = new Set(); while (alt.size < 2) alt.add(Math.floor(rng() * 5)); // (les 2 champignons de la seconde couleur)
  const shade = Array.from({ length: 5 }, () => 0.92 + rng() * 0.16);
  const yaw = rng() * Math.PI * 2, s = kind.scale * (0.92 + rng() * 0.16);
  const { pos, part, mush, ao } = MUSHROOMS, n = pos.length / 3, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let v = 0; v < n; v++) {
    const t = Math.floor(v / 3), m = mush[t], cap = alt.has(m) ? kind.alt : kind.cap;
    const p = part[t];
    if (p === 0) c.copy(kind.stem); else if (p === 1) c.copy(cap); else if (p === 2) c.copy(cap).lerp(CREAM, 0.55); else c.copy(kind.dot);
    const k = (0.4 + 0.6 * ao[v] / 255) * (p === 3 ? 1 : shade[m]);
    col[v * 3] = c.r * k; col[v * 3 + 1] = c.g * k; col[v * 3 + 2] = c.b * k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.scale(s, s, s).rotateY(yaw).translate(x, GROUND_Y, z);
  const cy = Math.cos(yaw), sy = Math.sin(yaw); // (comme rotateY)
  const shadows = MUSH_FOOT.map((f) => [x + (f.x * cy + f.z * sy) * s, z + (-f.x * sy + f.z * cy) * s, f.r * s * MUSH_SHADOW_K]);
  return { parts: [g], shadows };
}

/**
 * Étape 281 : chaque monument est un maillage à part (DECOR, terrain.js : 0 = la statue, puis les ruines, les arcs, les temples) : ils se
 * brisent pendant l'Obscurité (setGone) et, revenus pendant l'Abondance, émergent du sol en tremblant (EMERGE_S).
 */
const EMERGE_S = 6;
/**
 * Étape 320 : l'EFFONDREMENT d'un monument brisé — sa géométrie est découpée en blocs (une grille de COLLAPSE_CELL m sur le
 * centre de chaque triangle) ; chaque bloc bascule et tombe (vers l'extérieur, plus fort en haut qu'en bas), roule au sol, puis
 * tout s'enfonce dans la poussière. Les positions d'origine sont rendues ensuite (il pourra réémerger pendant l'Abondance).
 */
const COLLAPSE_S = 3.2, COLLAPSE_CELL = 1.6;
function prepareCollapse(mesh, cx, cz) {
  mesh.frustumCulled = false; // (les blocs sortent de son enveloppe)
  const pos = mesh.geometry.attributes.position, n = pos.count, P0 = pos.array.slice();
  let low = Infinity, high = -Infinity;
  for (let v = 0; v < n; v++) { const y = P0[v * 3 + 1]; if (y < low) low = y; if (y > high) high = y; }
  const h = Math.max(0.5, high - low), cell = Math.max(COLLAPSE_CELL, h / 5);
  const chunks = new Map(), tri = new Int32Array(Math.floor(n / 3));
  for (let f = 0; f < tri.length; f++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { const o = (f * 3 + k) * 3; x += P0[o]; y += P0[o + 1]; z += P0[o + 2]; }
    const key = `${Math.floor(x / 3 / cell)},${Math.floor(y / 3 / cell)},${Math.floor(z / 3 / cell)}`;
    let c = chunks.get(key);
    if (!c) { c = { id: chunks.size, x: 0, y: 0, z: 0, n: 0 }; chunks.set(key, c); }
    c.x += x / 3; c.y += y / 3; c.z += z / 3; c.n++;
    tri[f] = c.id;
  }
  const list = [...chunks.values()].map((c) => {
    c.x /= c.n; c.y /= c.n; c.z /= c.n;
    const up = Math.min(1, Math.max(0, (c.y - low) / h)); // (0 au pied, 1 au sommet)
    let dx = c.x - cx, dz = c.z - cz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const base = up < 0.18 ? 0 : 1; // (le socle reste en place : il se fend et s'enfonce à la fin)
    const a = Math.random() * Math.PI * 2, out = (0.3 + Math.random() * 1.3) * up * base;
    return { ...c, up, vx: dx * out + Math.cos(a) * 0.25 * base, vz: dz * out + Math.sin(a) * 0.25 * base, vy: Math.random() * 0.5 * up * base,
      delay: (1 - up) * 0.3 + Math.random() * 0.45, axis: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).normalize(), spin: (0.4 + Math.random() * 1.4) * up * base };
  });
  return { P0, tri, list, low, h };
}
const _cq = new THREE.Quaternion(), _cv = new THREE.Vector3();
function stepCollapse(mesh, c, t) {
  const pos = mesh.geometry.attributes.position, A = pos.array, sink = Math.max(0, (t - COLLAPSE_S * 0.65) / (COLLAPSE_S * 0.35)) ** 2 * (c.h * 0.4 + 1.5);
  const moves = c.list.map((k) => {
    const tt = Math.max(0, t - k.delay);
    let y = k.y + k.vy * tt - 4.9 * tt * tt, x = k.x + k.vx * tt, z = k.z + k.vz * tt, ang = k.spin * tt;
    const floor = c.low + 0.25;
    if (y < floor) { y = floor; ang = Math.min(ang, k.spin * 0.9); } // (au sol : il ne tombe plus plus bas)
    return { dx: x - k.x, dy: y - k.y - sink, dz: z - k.z, q: _cq.setFromAxisAngle(k.axis, ang).clone() };
  });
  for (let f = 0; f < c.tri.length; f++) {
    const k = c.list[c.tri[f]], m = moves[c.tri[f]];
    for (let v = 0; v < 3; v++) {
      const o = (f * 3 + v) * 3;
      _cv.set(c.P0[o] - k.x, c.P0[o + 1] - k.y, c.P0[o + 2] - k.z).applyQuaternion(m.q);
      A[o] = k.x + _cv.x + m.dx; A[o + 1] = k.y + _cv.y + m.dy; A[o + 2] = k.z + _cv.z + m.dz;
    }
  }
  pos.needsUpdate = true;
}
export function createDecor() {
  const group = new THREE.Group();
  group.name = 'decor';
  const meshes = [];
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const add = (parts, name) => {
    if (!parts.length) return null;
    const geo = mergeColored(parts);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    group.add(mesh);
    meshes.push(geo);
    return mesh;
  };
  const items = []; // indice DECOR -> { mesh, top }
  if (STATUE) { const m = guerrionMesh(STATUE[0], STATUE[1]); group.add(m); meshes.push(m.geometry); items.push(m); } // (étape 314 : Guerrion, l'asset importé — l'ancienne statue : statueParts)
  for (const [x, z, , , deg] of RUINS ?? []) { const m = ruinsMesh(x, z, deg); group.add(m); meshes.push(m.geometry); items.push(m); } // (étape 316 : l'asset importé)
  for (const [x, z, , yaw] of ARCHES) { const m = archMesh(x, z, yaw); group.add(m); meshes.push(m.geometry); items.push(m); } // (étape 307 : les arcs de triomphe, après les ruines — comme DECOR)
  for (const [x, z, , yaw] of TEMPLES) { const m = templeMesh(x, z, yaw); group.add(m); meshes.push(m.geometry); items.push(m); } // (étape 312 : puis les temples)
  // Étape 437 : une ombre diffuse au sol sous chaque monument neutre (Guerrion, ruines, arcs, temples) — cachée quand il est brisé
  const blobs = DECOR.map((k, i) => { if (!items[i]) return null; const b = makeBlob(k.r * 1.3); b.position.set(k.x, GROUND_Y, k.z); group.add(b); return b; });
  const info = items.map((mesh) => { mesh.geometry.computeBoundingBox(); return { mesh, top: mesh.geometry.boundingBox.max.y, low: mesh.geometry.boundingBox.min.y }; });
  // Étape 569 : pendant l'Abondance et le Crépuscule, les monuments (qui ne se brisent que pendant l'Obscurité) sont INDESTRUCTIBLES :
  // la même lueur magique violette qui flamboie que sur les ressources gelées pendant l'Obscurité (resources.js), à leur pied
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `
      uniform float uTime, uFade;
      varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float a = vUv.x * 24.0, y = vUv.y;
        float f = n(vec2(a, y * 3.0 - uTime * 2.2)) * 0.65 + n(vec2(a * 2.3, y * 6.0 - uTime * 3.4)) * 0.35;
        float flame = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.4) * smoothstep(y * 0.9, y * 0.9 + 0.35, f);
        vec3 col = mix(vec3(0.55, 0.15, 1.0), vec3(1.0, 0.45, 0.95), f);
        gl_FragColor = vec4(col * flame * 1.6, flame * 0.9 * uFade);
      }`,
  });
  const flameGlow = new THREE.MeshBasicMaterial({ color: '#9b4dff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const flameGeo = new THREE.CylinderGeometry(1, 1.06, 1, 48, 1, true).translate(0, 0.5, 0); // (mis à l'échelle de chaque monument)
  const flameDisc = new THREE.CircleGeometry(1.08, 40).rotateX(-Math.PI / 2);
  const flameIdx = DECOR.map((_, i) => i).filter((i) => items[i]);
  const flameRing = new THREE.InstancedMesh(flameGeo, flameMat, Math.max(1, flameIdx.length));
  const flameBase = new THREE.InstancedMesh(flameDisc, flameGlow, Math.max(1, flameIdx.length));
  flameRing.count = flameBase.count = flameIdx.length;
  flameRing.renderOrder = 3;
  for (const m of [flameRing, flameBase]) { m.userData.noPick = true; m.frustumCulled = false; m.visible = false; group.add(m); }
  const _fm = new THREE.Matrix4(), _fs = new THREE.Vector3(), _fp = new THREE.Vector3(), _fq = new THREE.Quaternion();
  let shielded = false, flameFade = 0;
  let seenFn = null, seenAt = -Infinity, seenSig = ''; // (étape 572 : sous le brouillard de guerre, pas de flammes)
  const placeMonumentFlames = () => { // (un monument brisé, ou qui émerge encore du sol : pas de flammes)
    flameIdx.forEach((i, k) => {
      const d = DECOR[i], off = gone.has(i) || emerging.has(i) || (seenFn && !seenFn(d.x, d.z));
      const r = d.r * 0.95, hgt = 2.6 + d.r * 0.25;
      _fm.compose(_fp.set(d.x, GROUND_Y, d.z), _fq, off ? _fs.set(0, 0, 0) : _fs.set(r, hgt, r));
      flameRing.setMatrixAt(k, _fm);
      _fm.compose(_fp.set(d.x, GROUND_Y + 0.06, d.z), _fq, off ? _fs.set(0, 0, 0) : _fs.set(r, 1, r));
      flameBase.setMatrixAt(k, _fm);
    });
    flameRing.instanceMatrix.needsUpdate = flameBase.instanceMatrix.needsUpdate = true;
  };
  // Étape 344 : les touffes (étape 612 : bouquets de champignons) se traversent ; un bâtiment posé dessus les fait disparaître (clearFlowers)
  const FLOWER_R = 2.3; // m : le rayon d'un bouquet (le plus grand : 1,7 m × 1,3)
  const flowerList = (FLOWERS ?? []).map(([x, z, seed]) => ({ x, z, ...mushroomParts(x, z, seed) }));
  const blob = blobParts(), shadowMesh = new THREE.InstancedMesh(blob.geometry, blob.material, Math.max(1, flowerList.length * 5)); // (étape 614 : leurs ombres, en un seul maillage)
  Object.assign(shadowMesh, { name: 'mushroom-shadows', renderOrder: 1, castShadow: false, frustumCulled: false });
  shadowMesh.userData.noPick = true; shadowMesh.userData.blob = true;
  group.add(shadowMesh);
  const _sm = new THREE.Matrix4();
  let flowerMesh = null, flowersHidden = new Set();
  const buildFlowers = () => {
    if (flowerMesh) { group.remove(flowerMesh); flowerMesh.geometry.dispose(); flowerMesh = null; }
    const parts = flowerList.flatMap((f, i) => (flowersHidden.has(i) ? [] : f.parts));
    let n = 0; // (étape 614 : les ombres des bouquets visibles)
    flowerList.forEach((f, i) => { if (!flowersHidden.has(i)) for (const [sx, sz, r] of f.shadows) shadowMesh.setMatrixAt(n++, _sm.makeScale(r, 1, r).setPosition(sx, GROUND_Y, sz)); });
    shadowMesh.count = n; shadowMesh.instanceMatrix.needsUpdate = true;
    if (!parts.length) return;
    flowerMesh = new THREE.Mesh(mergeColored(parts), mat);
    flowerMesh.name = 'flowers';
    group.add(flowerMesh);
  };
  buildFlowers();
  let gone = new Set(), known = false;
  const emerging = new Map(); // indice -> heure de début (ms)
  const collapsing = new Map(); // (étape 320) indice -> { t0, data }
  let flamesDirty = false;
  placeMonumentFlames(); // (étape 569 : à leur place dès le départ)
  const _box = new THREE.Box3(), _hit = new THREE.Vector3();
  function endCollapse(i, c) { // (sa forme d'origine, pour quand il réémergera)
    const pos = info[i].mesh.geometry.attributes.position;
    pos.array.set(c.data.P0); pos.needsUpdate = true;
    collapsing.delete(i);
  }
  return {
    group,
    /** Les éléments brisés (indices dans DECOR) ; ceux qui reviennent émergent du sol (sauf au premier état reçu). */
    setGone(indices) {
      const next = new Set(indices);
      for (const i of gone) if (!next.has(i) && known && info[i]) emerging.set(i, performance.now());
      for (const i of next) emerging.delete(i);
      // (étape 320 : il s'effondrait — étape 355 : il disparaît d'un coup, dans l'explosion d'un bâtiment détruit, comme un
      // centre de commandement ; l'effondrement, prepareCollapse / stepCollapse, n'est plus utilisé)
      for (const [i, c] of collapsing) if (!next.has(i)) { endCollapse(i, c); } // (revenu avant la fin : on rend sa forme)
      gone = next; known = true;
      info.forEach((it, i) => { it.mesh.visible = !gone.has(i) || collapsing.has(i); if (!emerging.has(i)) it.mesh.position.set(0, 0, 0); });
      blobs.forEach((b, i) => { if (b) b.visible = !gone.has(i); }); // (étape 437)
      placeMonumentFlames(); // (étape 569)
    },
    update(nowMs = performance.now()) {
      for (const [i, c] of collapsing) { // (étape 320 : l'effondrement)
        const t = (performance.now() - c.t0) / 1000;
        if (t >= COLLAPSE_S) { endCollapse(i, c); info[i].mesh.visible = !gone.has(i); continue; }
        stepCollapse(info[i].mesh, c.data, t);
      }
      for (const [i, t0] of emerging) {
        const it = info[i], k = Math.min(1, (nowMs - t0) / (EMERGE_S * 1000));
        const e = 1 - (1 - k) ** 3, h = it.top - it.low;
        const shake = (1 - k) * 0.12;
        it.mesh.position.set(Math.sin(nowMs * 0.047) * shake, -h * (1 - e), Math.cos(nowMs * 0.039) * shake);
        if (k >= 1) { it.mesh.position.set(0, 0, 0); emerging.delete(i); }
      }
      // Étape 569 : la lueur des monuments indestructibles — apparaît et s'éteint en douceur
      if (seenFn && nowMs - seenAt > 300) { // (étape 572 : 3 fois par seconde — ses flammes seulement s'il est vu)
        seenAt = nowMs;
        const sig = flameIdx.map((i) => (seenFn(DECOR[i].x, DECOR[i].z) ? 1 : 0)).join('');
        if (sig !== seenSig) { seenSig = sig; flamesDirty = true; }
      }
      if (emerging.size || flamesDirty) { placeMonumentFlames(); flamesDirty = emerging.size > 0; } // (un monument qui émerge : ses flammes à la fin)
      flameFade += ((shielded ? 1 : 0) - flameFade) * 0.05;
      flameMat.uniforms.uFade.value = flameFade;
      flameMat.uniforms.uTime.value = nowMs / 1000;
      flameGlow.opacity = flameFade * (0.16 + 0.06 * Math.sin(nowMs * 0.0053) + 0.04 * Math.sin(nowMs * 0.0081));
      flameRing.visible = flameBase.visible = flameFade > 0.01;
    },
    /** Étape 569 : true pendant l'Abondance et le Crépuscule — les monuments sont indestructibles (la lueur violette à leur pied). */
    setIndestructible(on) { shielded = !!on; },
    /** Étape 572 : fn(x, z) -> vu (hors du brouillard de guerre). */
    setSeen(fn) { seenFn = fn; seenAt = -Infinity; },
    isEmerging: (i) => emerging.has(i),
    collapsingList: () => [...collapsing.keys()],
    emergingList: () => [...emerging.keys()],
    /** L'élément sous un rayon : { index, x, z, r, distance } ou null. */
    pick(raycaster) {
      let best = null;
      DECOR.forEach((k, index) => {
        if (gone.has(index) || !info[index]) return;
        _box.min.set(k.x - k.r, GROUND_Y, k.z - k.r);
        _box.max.set(k.x + k.r, info[index].top, k.z + k.r);
        if (!raycaster.ray.intersectBox(_box, _hit)) return;
        const distance = raycaster.ray.origin.distanceTo(_hit);
        if (!best || distance < best.distance) best = { index, x: k.x, z: k.z, r: k.r, distance };
      });
      return best;
    },
    topOf: (index) => info[index]?.top ?? GROUND_Y + 4,
    /**
     * Étape 344 : les bâtiments posés sur la carte — [{ x, z, r }] (disques) ou [{ x, z, hx, hz, yaw }] (rectangles) : les touffes
     * de champignons qu'ils touchent disparaissent (le maillage n'est refait que si la liste change).
     */
    clearFlowers(blockers) {
      const next = new Set();
      flowerList.forEach((f, i) => {
        for (const b of blockers) {
          if (b.hx !== undefined) { // (rectangle tourné de yaw : la touffe dans le repère du bâtiment)
            const dx = f.x - b.x, dz = f.z - b.z, c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
            const lx = dx * c - dz * s, lz = dx * s + dz * c;
            const ex = Math.max(0, Math.abs(lx) - b.hx), ez = Math.max(0, Math.abs(lz) - b.hz);
            if (Math.hypot(ex, ez) < FLOWER_R) { next.add(i); break; }
          } else if (Math.hypot(f.x - b.x, f.z - b.z) < b.r + FLOWER_R) { next.add(i); break; }
        }
      });
      if (next.size === flowersHidden.size && [...next].every((i) => flowersHidden.has(i))) return;
      flowersHidden = next;
      buildFlowers();
    },
    dispose() { flameGeo.dispose(); flameDisc.dispose(); flameMat.dispose(); flameGlow.dispose(); for (const geo of meshes) geo.dispose(); flowerMesh?.geometry.dispose(); shadowMesh.dispose(); for (const f of flowerList) for (const g of f.parts) g.dispose(); mat.dispose(); },
  };
}
