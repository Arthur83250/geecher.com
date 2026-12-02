// Étape 449 : le BOUCLIER de Valérion (« le Protecteur ») — un dôme d'énergie haute technologie, à la couleur du joueur, posé sur
// sa cible (armée ou bâtiment) : un liseré lumineux sur les bords (effet de Fresnel), une trame hexagonale qui scintille, une
// bande de balayage qui monte. Il APPARAÎT de bas en haut (une ligne brillante monte et le révèle), et s'efface de haut en bas
// quand il disparaît (Obscurité, cible détruite, bouclier brisé). Un maillage par bouclier, un matériau partagé par couleur.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const REVEAL_S = 1.1;   // s : l'apparition, de bas en haut
const HIDE_S = 0.6;     // s : la disparition

const VERT = /* glsl */ `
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

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
uniform vec3 uColor;
uniform float uTime;
uniform float uReveal;   // 0..1 : la part visible, depuis le bas
uniform float uAlpha;
float hexEdge(vec2 p) {
  p *= vec2(1.0, 1.1547);
  vec2 a = mod(p, vec2(1.0, 1.732)) - vec2(0.5, 0.866);
  vec2 b = mod(p - vec2(0.5, 0.866), vec2(1.0, 1.732)) - vec2(0.5, 0.866);
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  float d = max(q.x * 0.866 + q.y * 0.5, q.y);
  return smoothstep(0.40, 0.47, d);
}
void main() {
  float h = clamp(vP.y, 0.0, 1.0);                 // hauteur dans le dôme (0 au sol, 1 au sommet)
  if (h > uReveal) discard;
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float ang = atan(vP.z, vP.x);
  vec2 uv = vec2(ang * 3.2, h * 9.0);
  float hex = hexEdge(uv * 1.6) * (0.55 + 0.45 * sin(uTime * 2.0 + ang * 3.0 + h * 8.0));
  float scan = smoothstep(0.06, 0.0, abs(fract(h - uTime * 0.35) - 0.5) - 0.44);
  float edge = smoothstep(0.08, 0.0, uReveal - h) * step(uReveal, 0.999); // (la ligne brillante qui monte)
  float a = (0.07 + fres * 0.75 + hex * 0.16 + scan * 0.12 + edge * 0.9) * uAlpha;
  vec3 col = mix(uColor, vec3(1.0), fres * 0.35 + edge * 0.6);
  gl_FragColor = vec4(col * a, a);
}`;

export function createShieldBubbles({ scene }) {
  const group = new THREE.Group();
  group.name = 'shield-bubbles';
  scene.add(group);
  // une demi-sphère de rayon 1, du sol (y = 0) au sommet (y = 1) : étirée ensuite à la taille de la cible
  const geo = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const items = new Map(); // clé -> { mesh, mat, reveal, gone, last: { x, z, r, h, color } }
  // Étape 453 : le bouclier BRISÉ — il éclate en morceaux de verre d'énergie (des triangles plats, à sa couleur) qui partent
  // vers l'extérieur en tournoyant, retombent et s'effacent ; un éclair blanc au moment de la rupture.
  const SHARDS = 70, SHARD_LIFE = 1.4;
  const shardGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.5, 0, -0.38, -0.3, 0, 0.42, -0.22, 0], 3));
  const bursts = []; // { group, shards: [{ mesh, v, w }], t, flash }

  function makeMat(hex) {
    return noFog(new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(hex) }, uTime: { value: 0 }, uReveal: { value: 0 }, uAlpha: { value: 1 } },
    }));
  }

  function shatter(key) {
    const it = items.get(key);
    if (!it?.last) return;
    const { x, z, r, h, color } = it.last;
    group.remove(it.mesh); it.mat.dispose(); items.delete(key);
    const g = new THREE.Group();
    const c = new THREE.Color(color);
    const shards = [];
    for (let k = 0; k < SHARDS; k++) {
      const a = Math.random() * Math.PI * 2, el = Math.acos(Math.random()); // (un point du dôme)
      const nx = Math.cos(a) * Math.sin(el), ny = Math.cos(el), nz = Math.sin(a) * Math.sin(el);
      const mat = noFog(new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color('#ffffff'), Math.random() * 0.5), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const m = new THREE.Mesh(shardGeo, mat);
      m.position.set(x + nx * r, ny * h, z + nz * r);
      m.scale.setScalar((0.35 + Math.random() * 0.6) * Math.max(1, r / 4));
      m.rotation.set(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
      m.userData.noPick = true;
      const sp = 4 + Math.random() * 7;
      shards.push({ mesh: m, v: new THREE.Vector3(nx * sp, ny * sp * 0.7 + 2 + Math.random() * 3, nz * sp), w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12) });
      g.add(m);
    }
    const flash = new THREE.Mesh(geo, noFog(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    flash.position.set(x, 0, z); flash.scale.set(r, h, r);
    g.add(flash);
    group.add(g);
    bursts.push({ group: g, shards, t: 0, flash });
  }

  return {
    /** Étape 453 : le bouclier de cette cible se brise (éclats de verre). */
    shatter,
    /**
     * list : [{ key, x, z, r, h, color }] — les boucliers à montrer (leur cible visible) ; t : le temps (s) ; dt : le pas (s).
     * Ceux qui ne sont plus dans la liste s'effacent de haut en bas, puis disparaissent.
     */
    sync(list, t, dt) {
      const seen = new Set();
      for (const s of list) {
        seen.add(s.key);
        let it = items.get(s.key);
        if (!it) {
          const mat = makeMat(s.color);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.renderOrder = 8;
          mesh.userData.noPick = true;
          mesh.frustumCulled = false;
          group.add(mesh);
          it = { mesh, mat, reveal: 0 };
          items.set(s.key, it);
        }
        it.gone = false;
        it.reveal = Math.min(1, it.reveal + dt / REVEAL_S);
        it.mesh.position.set(s.x, 0, s.z);
        it.mesh.scale.set(s.r, s.h, s.r);
        it.last = { x: s.x, z: s.z, r: s.r, h: s.h, color: s.color };
        it.mat.uniforms.uColor.value.set(s.color);
      }
      for (const [key, it] of items) {
        if (!seen.has(key)) {
          it.gone = true;
          it.reveal = Math.max(0, it.reveal - dt / HIDE_S);
          if (it.reveal <= 0) { group.remove(it.mesh); it.mat.dispose(); items.delete(key); continue; }
        }
        const e = 1 - (1 - it.reveal) ** 2; // (en douceur)
        it.mat.uniforms.uReveal.value = e;
        it.mat.uniforms.uTime.value = t;
        it.mat.uniforms.uAlpha.value = it.gone ? 0.4 + 0.6 * it.reveal : 1;
      }
    },
    /** Étape 453 : les éclats en vol (à chaque image). */
    update(dt) {
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.t += dt;
        const k = b.t / SHARD_LIFE;
        b.flash.material.opacity = Math.max(0, 0.7 * (1 - b.t / 0.25));
        b.flash.scale.multiplyScalar(1 + dt * 1.5);
        for (const s of b.shards) {
          s.v.y -= 14 * dt; // (ils retombent)
          s.mesh.position.addScaledVector(s.v, dt);
          if (s.mesh.position.y < 0.05) { s.mesh.position.y = 0.05; s.v.multiplyScalar(0.4); s.v.y = Math.abs(s.v.y) * 0.3; }
          s.mesh.rotation.x += s.w.x * dt; s.mesh.rotation.y += s.w.y * dt; s.mesh.rotation.z += s.w.z * dt;
          s.mesh.material.opacity = 0.85 * Math.max(0, 1 - k) ** 1.4;
        }
        if (k >= 1) {
          for (const s of b.shards) s.mesh.material.dispose();
          b.flash.material.dispose();
          group.remove(b.group);
          bursts.splice(i, 1);
        }
      }
    },
    dispose() { for (const it of items.values()) it.mat.dispose(); for (const b of bursts) { for (const s of b.shards) s.mesh.material.dispose(); b.flash.material.dispose(); } shardGeo.dispose(); geo.dispose(); scene.remove(group); },
  };
}
