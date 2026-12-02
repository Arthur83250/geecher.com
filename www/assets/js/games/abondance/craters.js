// Étape 465 : les CRATÈRES — à l'impact d'une salve de la tourelle ancienne, une brûlure au sol (un disque sombre aux bords
// irréguliers, un liseré rougeoyant qui refroidit), qui s'efface en quelques secondes. Un disque par cratère, peint par shader.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const LIFE = 2.6; // s

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uAge;   // 0 (impact) .. 1 (effacé)
uniform float uSeed;
uniform float uElec;  // (étape 474 : 1 = l'impact de l'éclair de Childéric — bleu, une onde qui s'élargit)
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float a = atan(p.y, p.x), r = length(p);
  float edge = 0.78 + 0.16 * n(vec2(a * 2.2, 3.0)) + 0.06 * n(vec2(a * 7.0, 9.0)); // (bord irrégulier)
  if (r > edge) discard;
  float k = r / edge;
  float scorch = smoothstep(1.0, 0.35, k);                       // le noir, au centre
  float rim = smoothstep(0.55, 0.9, k) * smoothstep(1.0, 0.88, k); // le liseré
  float cracks = smoothstep(0.62, 0.7, n(p * 6.0 + 4.0)) * scorch;
  float heat = (1.0 - smoothstep(0.0, 0.35, uAge));               // il refroidit vite
  vec3 col = mix(vec3(0.05, 0.04, 0.035), vec3(0.16, 0.12, 0.09), k);
  vec3 hot = mix(vec3(1.0, 0.42, 0.08), vec3(0.45, 0.8, 1.0), uElec);
  col += hot * (rim * 0.9 + cracks * 0.8) * heat;
  float wave = uElec * smoothstep(0.08, 0.0, abs(k - min(1.0, uAge * 3.0))) * (1.0 - smoothstep(0.2, 0.4, uAge)); // (l'onde)
  float core = uElec * smoothstep(0.5, 0.0, k) * (1.0 - smoothstep(0.0, 0.25, uAge));                       // (le cœur, aveuglant)
  col += vec3(0.6, 0.85, 1.0) * (wave * 2.0 + core * 1.5);
  float al = max((0.85 * scorch + 0.35 * rim) * (1.0 - smoothstep(0.45, 1.0, uAge)), (wave + core) * 0.9);
  gl_FragColor = vec4(col, al);
}`;

export function createCraters({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'craters';
  scene.add(group);
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const list = []; // { mesh, mat, t }
  return {
    /** Un cratère en (x, z), de rayon r (m). */
    add(x, z, r, { electric = false } = {}) {
      if (document.hidden) return;
      const mat = noFog(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, uniforms: { uAge: { value: 0 }, uSeed: { value: Math.random() * 100 }, uElec: { value: electric ? 1 : 0 } } }));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, groundY + 0.12, z);
      mesh.scale.set(r, 1, r);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      mesh.renderOrder = 1;
      mesh.userData.noPick = true;
      group.add(mesh);
      list.push({ mesh, mat, t: 0 });
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        c.t += dt;
        c.mat.uniforms.uAge.value = Math.min(1, c.t / LIFE);
        if (c.t >= LIFE) { group.remove(c.mesh); c.mat.dispose(); list.splice(i, 1); }
      }
    },
    dispose() { for (const c of list) c.mat.dispose(); geo.dispose(); scene.remove(group); },
  };
}
