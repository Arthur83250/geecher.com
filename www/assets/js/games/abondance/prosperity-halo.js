// Étape 462 : la PROSPÉRITÉ d'Atlasien — pendant l'Abondance, un léger halo à la couleur du joueur tournoie autour de ses
// casernes et de ses bâtiments en construction (ils produisent plus vite) : une bande cylindrique translucide, des traînées
// lumineuses qui tournent, fondue en haut et en bas (visible sans gêner la vue). Elle apparaît et disparaît en fondu.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime;
uniform float uAlpha;
uniform float uGrad; // (étape 496 : 1 — le néant de Néoptis : un dégradé pourpre, vert, bleu qui tourne, au lieu d'une couleur)
void main() {
  float a = vUv.x * 6.2831853;
  float swirl = 0.5 + 0.5 * sin(a * 5.0 - uTime * 2.4 + vUv.y * 4.0);   // des traînées qui tournent en montant (étape 470 : plus serrées)
  float swirl2 = 0.5 + 0.5 * sin(a * 8.0 + uTime * 1.6 - vUv.y * 6.0);  // (et une seconde trame, en sens inverse)
  float streak = max(smoothstep(0.5, 1.0, swirl), 0.6 * smoothstep(0.7, 1.0, swirl2));
  float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y); // (fondu en bas et en haut)
  float al = (0.1 + 0.45 * streak) * fade * uAlpha; // (étape 470 : un peu plus visible)
  vec3 base = uColor;
  if (uGrad > 0.5) {
    float g = fract(vUv.x + vUv.y * 0.35 - uTime * 0.12) * 3.0;
    vec3 c0 = vec3(0.62, 0.16, 0.95), c1 = vec3(0.16, 0.9, 0.5), c2 = vec3(0.18, 0.45, 1.0);
    base = g < 1.0 ? mix(c0, c1, g) : g < 2.0 ? mix(c1, c2, g - 1.0) : mix(c2, c0, g - 2.0);
  }
  gl_FragColor = vec4(mix(base, vec3(1.0), streak * 0.35) * al, al);
}`;

export function createProsperityHalos({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'prosperity-halos';
  scene.add(group);
  const geo = new THREE.CylinderGeometry(1, 1, 1, 56, 1, true).translate(0, 0.5, 0);
  const items = new Map(); // clé -> { mesh, mat, k }

  return {
    /** list : [{ key, x, z, r, h, color }] ; t : le temps (s) ; dt : le pas (s). */
    sync(list, t, dt) {
      const seen = new Set();
      for (const s of list) {
        seen.add(s.key);
        let it = items.get(s.key);
        if (!it) {
          const mat = noFog(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            uniforms: { uColor: { value: new THREE.Color(s.color ?? '#ffffff') }, uTime: { value: 0 }, uAlpha: { value: 0 }, uGrad: { value: s.gradient ? 1 : 0 } } }));
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.noPick = true;
          mesh.renderOrder = 5;
          group.add(mesh);
          it = { mesh, mat, k: 0 };
          items.set(s.key, it);
        }
        it.k = Math.min(1, it.k + dt / 0.8);
        it.mesh.position.set(s.x, groundY + 0.2, s.z);
        it.mesh.scale.set(s.r, s.h, s.r);
        if (s.color) it.mat.uniforms.uColor.value.set(s.color);
      }
      for (const [key, it] of items) {
        if (!seen.has(key)) {
          it.k -= dt / 0.8;
          if (it.k <= 0) { group.remove(it.mesh); it.mat.dispose(); items.delete(key); continue; }
        }
        it.mat.uniforms.uTime.value = t;
        it.mat.uniforms.uAlpha.value = it.k;
      }
    },
    dispose() { for (const it of items.values()) it.mat.dispose(); geo.dispose(); scene.remove(group); },
  };
}
