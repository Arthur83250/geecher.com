// Cascades (étape 178) : l'île flotte dans le vide ; à la sortie de chaque rivière (FALLS, map-data.js), l'eau passe le bord
// et tombe en un rideau qui s'élargit, se déchire en filets et s'estompe en tombant, jusqu'à disparaître dans le vide.
// Deux couches par cascade : le rideau d'eau, et une bruine plus large et plus légère autour. Tout est animé par la carte
// graphique (un petit shader), sans calcul pendant le jeu.

import * as THREE from 'three';
import * as GUERRE from './terrain.js'; // (étape 652 : ou une carte générée)
import { smooth } from './terrain.js';
import { OCEAN_LEVEL } from './ocean.js';

const DROP = 46;   // m : hauteur de la chute visible (elle s'efface avant)
const ROWS = 28, COLS = 8;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSpeed;
uniform float uAlpha;
uniform float uFreq;
uniform float uNight; // (étape 262 : 1 = l'eau violette de l'Obscurité)
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y); }
void main() {
  float u = vUv.x, v = vUv.y;                       // u : en travers ; v : 0 au bord, 1 en bas
  float t = uTime * uSpeed;
  float s1 = n(vec2(u * uFreq, v * 5.0 - t));
  float s2 = n(vec2(u * uFreq * 2.3 + 7.0, v * 9.0 - t * 1.7));
  float streak = s1 * 0.6 + s2 * 0.4;                // filets d'eau qui descendent
  float edges = smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.82, u);
  float fade = 1.0 - smoothstep(0.12, 0.95, v);      // s'estompe en tombant
  float tear = smoothstep(0.15 + v * 0.55, 0.6 + v * 0.3, streak); // le rideau se déchire vers le bas
  float a = uAlpha * edges * fade * mix(0.85, tear, smoothstep(0.0, 0.35, v)) * smoothstep(0.0, 0.035, v); // (pas de trait au ras de l'eau)
  vec3 deep = mix(vec3(0.36, 0.66, 0.86), vec3(0.58, 0.32, 0.86), uNight), foam = mix(vec3(0.93, 0.97, 1.0), vec3(0.95, 0.85, 1.0), uNight);
  vec3 col = mix(deep, foam, clamp(streak * 0.9 + (1.0 - smoothstep(0.0, 0.08, v)) * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

/**
 * Étape 415 : la lèvre d'une cascade — là où les deux rives de la rivière coupent le bord de l'eau (tel qu'il est dessiné :
 * WATER_OUTER / WATER_HOLES lissés). Le bord n'est pas toujours perpendiculaire au courant : le rideau suit ce bord, pas le
 * courant, sinon il part en biais. Rend { x, z (milieu), a (direction de chute, perpendiculaire à la lèvre), half }.
 */
const EDGE_RINGS = new WeakMap(); // terrain -> bords de l'eau lissés
function lip(x, z, a, t) {
  const { RIVER_HALF } = t;
  if (!EDGE_RINGS.has(t)) EDGE_RINGS.set(t, [t.WATER_OUTER, ...(t.WATER_HOLES ?? [])].filter(Boolean).map((r) => smooth(r)));
  const edgeRings = EDGE_RINGS.get(t);
  const dx = Math.cos(a), dz = Math.sin(a), nx = -dz, nz = dx;
  const hit = (ox, oz) => { // (le point du bord le plus proche le long du courant, à 12 m au plus)
    let best = null;
    for (const R of edgeRings) for (let i = 0; i < R.length; i++) {
      const [ax, az] = R[i], [bx, bz] = R[(i + 1) % R.length], ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - ox) * ez - (az - oz) * ex) / den, s = ((ax - ox) * dz - (az - oz) * dx) / den;
      if (s >= 0 && s <= 1 && Math.abs(t) <= 12 && (!best || Math.abs(t) < Math.abs(best.t))) best = { t, x: ox + t * dx, z: oz + t * dz };
    }
    return best;
  };
  const L = hit(x + nx * RIVER_HALF, z + nz * RIVER_HALF), R = hit(x - nx * RIVER_HALF, z - nz * RIVER_HALF);
  if (!L || !R) return { x, z, a, half: RIVER_HALF };
  const lx = L.x - R.x, lz = L.z - R.z, len = Math.hypot(lx, lz);
  let fa = Math.atan2(lx / len, -lz / len); // (perpendiculaire à la lèvre…)
  if (Math.cos(fa - a) < 0) fa += Math.PI; // (…du côté où va l'eau)
  return { x: (L.x + R.x) / 2, z: (L.z + R.z) / 2, a: fa, half: len / 2 };
}

/** Le rideau d'une cascade, en repère du monde : du bord (x, z) dans la direction `a` (rad), `half` m de demi-largeur. */
function curtain(x, z, a, half, spread, push) {
  const dx = Math.cos(a), dz = Math.sin(a), nx = -dz, nz = dx;
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= ROWS; r++) {
    const v = r / ROWS;
    const drop = v * v * DROP * 0.6 + v * DROP * 0.4;   // accélère en tombant
    const out = -0.4 + push * Math.sqrt(v) + v * 2.5;   // (part au bord, puis s'en écarte)
    const w = half + spread * v;
    for (let c = 0; c <= COLS; c++) {
      const u = c / COLS, side = (u - 0.5) * 2 * w;
      pos.push(x + dx * out + nx * side, OCEAN_LEVEL - 0.05 - drop, z + dz * out + nz * side);
      uv.push(u, v);
    }
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * (COLS + 1) + c;
    idx.push(i, i + COLS + 1, i + 1, i + 1, i + COLS + 1, i + COLS + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function createFalls(t = GUERRE) {
  const group = new THREE.Group();
  group.name = 'falls';
  const material = (alpha, speed, freq) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uSpeed: { value: speed }, uAlpha: { value: alpha }, uFreq: { value: freq }, uNight: { value: 0 } },
  });
  const water = material(0.92, 1.5, 9), spray = material(0.32, 2.3, 5);
  const geometries = [];
  for (const [fx, fz, fa] of t.FALLS ?? []) {
    const { x, z, a, half } = lip(fx, fz, fa, t); // (étape 415 : calée sur le bord de l'eau)
    const g1 = curtain(x, z, a, half + 0.3, 3, 3.2), g2 = curtain(x, z, a, half + 1.6, 7, 5);
    geometries.push(g1, g2);
    const m1 = new THREE.Mesh(g1, water), m2 = new THREE.Mesh(g2, spray);
    m1.renderOrder = 2; m2.renderOrder = 3;
    group.add(m1, m2);
  }
  return {
    group,
    update(seconds) { water.uniforms.uTime.value = seconds; spray.uniforms.uTime.value = seconds; },
    /** Étape 262 : 0 = l'eau bleue, 1 = l'eau violette de l'Obscurité. */
    setNight(k) { water.uniforms.uNight.value = k; spray.uniforms.uNight.value = k; },
    dispose() { geometries.forEach((g) => g.dispose()); water.dispose(); spray.dispose(); },
  };
}
