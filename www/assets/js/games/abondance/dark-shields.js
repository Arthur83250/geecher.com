// Étape 279 : le BOUCLIER de Néoptis — pendant l'Obscurité, ses armées et ses bâtiments sont sous un dôme d'énergie (les
// dégâts reçus sont divisés par deux, côté serveur). Un dôme par élément : un liseré lumineux sur ses bords (effet de
// Fresnel), un fin maillage hexagonal qui défile et une onde qui monte, le tout en transparence additive.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const VERT = `
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform float uTime;
uniform float uOn;
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
float hexEdge(vec2 p) {
  p *= 9.0;
  vec2 r = vec2(1.0, 1.732);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  float d = max(q.x * 0.866 + q.y * 0.5, q.y);
  return smoothstep(0.42, 0.5, d);
}
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float lon = atan(vP.z, vP.x) / 6.2832 + 0.5, lat = vP.y;
  float hex = hexEdge(vec2(lon * 3.0 + uTime * 0.03, lat * 1.2));
  float wave = smoothstep(0.08, 0.0, abs(fract(lat * 0.9 - uTime * 0.35) - 0.5) - 0.42);
  float base = smoothstep(0.0, 0.08, vP.y); // (le bas du dôme s'efface au sol)
  float a = (fres * 0.5 + hex * fres * 0.25 + hex * 0.04 + wave * 0.08) * base * uOn;
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}`;

export function createShields({ scene }) {
  const group = new THREE.Group();
  scene.add(group);
  const geo = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const uniforms = { uTime: { value: 0 }, uOn: { value: 0 }, uColor: { value: new THREE.Color('#8fb4ff') } };
  const mat = noFog(new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  const pool = new Map(); // clé -> mesh
  return {
    /** Les dômes à montrer : [{ key, x, y, z, r, h }] (r : rayon au sol, h : hauteur) ; `on` : 0 à 1 (fondu). */
    sync(list, on, seconds) {
      uniforms.uTime.value = seconds;
      uniforms.uOn.value = on;
      group.visible = on > 0.01;
      const seen = new Set();
      if (group.visible) for (const s of list) {
        seen.add(s.key);
        let m = pool.get(s.key);
        if (!m) { m = new THREE.Mesh(geo, mat); m.renderOrder = 7; m.userData.noPick = true; m.frustumCulled = false; group.add(m); pool.set(s.key, m); }
        m.position.set(s.x, s.y ?? 0, s.z);
        m.scale.set(s.r, s.h, s.r);
      }
      for (const [k, m] of pool) if (!seen.has(k)) { group.remove(m); pool.delete(k); }
    },
    dispose() { scene.remove(group); geo.dispose(); mat.dispose(); },
  };
}
