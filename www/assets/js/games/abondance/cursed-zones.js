// Étape 281 : le DÉCOR MAUDIT — pendant l'Obscurité, sous chaque élément du décor qui peut être brisé (rochers, statue,
// ruines), une zone violette au sol, comme celle des objets de la nuit, et une couronne de petits crânes qui tourne
// lentement autour de lui (le symbole de la mort). Un shader sur un simple disque, en transparence additive.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// p : repère local du crâne (y : vers le haut de l'écran), taille ~1. Renvoie [0, 1].
const FRAG = `
uniform float uTime;
uniform float uOn;
uniform float uInner;
uniform float uSeed;
varying vec2 vUv;
const float PI = 3.14159265;
float circle(vec2 p, vec2 c, float r) { return length(p - c) - r; }
float box(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float skull(vec2 p) {
  float head = min(circle(p, vec2(0.0, 0.12), 0.5), box(p, vec2(0.0, -0.3), vec2(0.27, 0.2)));
  float eyes = min(circle(p, vec2(-0.2, 0.05), 0.15), circle(p, vec2(0.2, 0.05), 0.15));
  float nose = box(p, vec2(0.0, -0.17), vec2(0.045, 0.07));
  float teeth = box(vec2(abs(fract(p.x * 6.0 + 0.5) - 0.5) / 6.0, p.y), vec2(0.0, -0.4), vec2(0.012, 0.09));
  float d = max(head, -min(min(eyes, nose), teeth));
  return smoothstep(0.03, -0.01, d);
}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float d = length(q);
  if (d > 1.0) discard;
  float a = atan(q.y, q.x);
  // la zone : une lueur violette, plus forte sur le bord, qui respire
  float pulse = 0.85 + 0.15 * sin(uTime * 2.1 + uSeed);
  float fill = 0.16 * smoothstep(1.0, 0.55, d) * smoothstep(uInner * 0.7, uInner, d);
  float rim = exp(-pow((d - 0.95) / 0.035, 2.0)) * 0.55 * pulse;
  // la couronne de crânes, entre l'élément et le bord, qui tourne lentement
  float mid = (uInner + 0.95) * 0.5, size = (0.95 - uInner) * 0.46;
  float n = max(5.0, floor(2.0 * PI * mid / (size * 3.2)));
  float sector = 2.0 * PI / n;
  float ra = a - uTime * 0.12 - uSeed;
  float k = floor(ra / sector + 0.5);
  float ang = (k * sector) + uTime * 0.12 + uSeed; // (le centre du crâne le plus proche ; il reste debout, face à la caméra)
  vec2 sp = (q - vec2(cos(ang), sin(ang)) * mid) / size;
  float sk = skull(sp) * step(length(sp), 1.3);
  float flick = 0.75 + 0.25 * sin(uTime * 3.3 + k * 2.1 + uSeed);
  vec3 violet = vec3(0.5, 0.14, 0.85);
  vec3 col = violet * (fill + rim) * pulse + vec3(0.82, 0.62, 1.0) * sk * flick * 0.9;
  float alpha = clamp(fill + rim + sk * 0.9, 0.0, 1.0) * uOn;
  gl_FragColor = vec4(col * uOn, alpha);
  #include <colorspace_fragment>
}`;

export function createCursedZones({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'cursed-zones';
  scene.add(group);
  const geo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const time = { value: 0 }, on = { value: 0 };
  const pool = new Map(); // clé -> mesh
  return {
    /** list : [{ key, x, z, r (rayon de l'élément) }] ; `k` : 0 à 1 (fondu avec l'Obscurité). */
    sync(list, k, seconds) {
      time.value = seconds; on.value = k;
      group.visible = k > 0.01;
      const seen = new Set();
      if (group.visible) for (const it of list) {
        seen.add(it.key);
        let m = pool.get(it.key);
        const R = it.r * 1.12 + 0.8; // (étape 282 : le cercle dépasse à peine de l'élément ; la couronne de crânes court sous son bord)
        if (!m) {
          const mat = noFog(new THREE.ShaderMaterial({
            vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
            uniforms: { uTime: time, uOn: on, uInner: { value: (it.r * 0.78) / R }, uSeed: { value: (Math.abs(it.x * 12.9 + it.z * 78.2) % 6.28) } },
          }));
          m = new THREE.Mesh(geo, mat);
          m.renderOrder = 2; m.frustumCulled = false; m.userData.noPick = true;
          group.add(m); pool.set(it.key, m);
        }
        m.position.set(it.x, groundY + 0.16, it.z); // (étape 464)
        m.scale.setScalar(R);
      }
      for (const [key, m] of pool) if (!seen.has(key)) { group.remove(m); m.material.dispose(); pool.delete(key); }
    },
    dispose() { scene.remove(group); geo.dispose(); for (const m of pool.values()) m.material.dispose(); },
  };
}
