// Étape 314 : l'ÉLECTROCUTION — quand le tonnerre du chaos frappe une armée, des arcs électriques crépitent autour d'elle
// (des zigzags blanc bleuté et violets, redessinés plusieurs fois par seconde, qui sautent entre le sol et le haut des soldats),
// quelques étincelles, et une lueur qui clignote. L'armée elle-même scintille (army.js : electrify).

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const ARCS = 7;              // arcs par armée
const SEG = 11;               // segments par arc
const REDRAW = 0.055;        // s entre deux tracés (le crépitement)

export function createElectrocution({ scene, camera, groundY = 0, colors = null, lightMax = 18 }) { // (étape 442 : colors, lightMax — l'aura des protections anti-foudre)
  const group = new THREE.Group();
  group.name = 'electrocution';
  scene.add(group);
  const mat = noFog(new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const zaps = []; // { x, z, r, h, t, life, mesh, next }
  // une seule lumière, toujours là (ajouter ou retirer des lumières recompilerait tous les shaders) : sur la dernière armée frappée
  const light = new THREE.PointLight('#9fd8ff', 0, 14, 2);
  group.add(light);
  const _right = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Color();
  const COLORS = colors ?? ['#e6f4ff', '#9fd8ff', '#c48bff', '#ffffff'];

  function redraw(z) {
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const pos = [], col = [];
    for (let k = 0; k < ARCS; k++) {
      // un arc : d'un point au sol (ou bas) à un point en haut, autour de l'armée, en zigzag
      const a0 = Math.random() * Math.PI * 2, a1 = a0 + (Math.random() - 0.5) * 2.2;
      const r0 = z.r * (0.3 + Math.random() * 0.8), r1 = z.r * (0.2 + Math.random() * 0.7);
      _a.set(z.x + Math.cos(a0) * r0, groundY + Math.random() * z.h * 0.3, z.z + Math.sin(a0) * r0);
      _b.set(z.x + Math.cos(a1) * r1, groundY + z.h * (0.6 + Math.random() * 0.5), z.z + Math.sin(a1) * r1);
      _c.set(COLORS[Math.floor(Math.random() * COLORS.length)]);
      const w = 0.018 + Math.random() * 0.025, pts = [];
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, j = i === 0 || i === SEG ? 0 : 1;
        pts.push(new THREE.Vector3().lerpVectors(_a, _b, t).add(new THREE.Vector3((Math.random() - 0.5) * 0.7 * j, (Math.random() - 0.5) * 0.35 * j, (Math.random() - 0.5) * 0.7 * j)));
      }
      for (const [ww, kk] of [[w * 5, 0.22], [w, 1]]) { // (un halo large et pâle, puis le cœur fin et brillant)
        for (let i = 0; i < SEG; i++) {
          const p = pts[i], q = pts[i + 1];
          const p0 = p.clone().addScaledVector(_right, -ww), p1 = p.clone().addScaledVector(_right, ww);
          const q0 = q.clone().addScaledVector(_right, -ww), q1 = q.clone().addScaledVector(_right, ww);
          pos.push(...p0.toArray(), ...p1.toArray(), ...q1.toArray(), ...p0.toArray(), ...q1.toArray(), ...q0.toArray());
          for (let v = 0; v < 6; v++) col.push(_c.r * kk, _c.g * kk, _c.b * kk);
        }
      }
    }
    z.mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    z.mesh.geometry = g;
  }

  return {
    /**
     * Étape 594 : préchargement — un éclair invisible (un triangle, couleurs par sommet) reste dans le groupe, caché : son shader
     * est compilé avec le reste pendant l'écran de chargement, et le premier vrai éclair ne fait plus de saccade.
     */
    warm() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
      const m = new THREE.Mesh(g, mat);
      m.position.y = -1000; // (étape 648 : bien sous le terrain — jamais visible, même si le décor au-dessus disparaît)
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 7;
      m.userData.noPick = true;
      group.add(m);
    },
    /** Une armée frappée en (x, z) : rayon r, hauteur h (m), pendant `ms`. */
    zap(x, z, r = 2, h = 2.5, ms = 1500) {
      if (document.hidden) return; // (étape 346 : page cachée — rien ne s'accumule pour le retour)
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      mesh.userData.noPick = true;
      light.position.set(x, groundY + h * 0.7, z);
      group.add(mesh);
      zaps.push({ x, z, r: Math.max(0.8, r), h: Math.max(1.5, h), t: 0, life: ms / 1000, mesh, next: 0 });
    },
    update(dt) {
      for (let i = zaps.length - 1; i >= 0; i--) {
        const z = zaps[i];
        z.t += dt;
        if (z.t >= z.life) { group.remove(z.mesh); z.mesh.geometry.dispose(); zaps.splice(i, 1); continue; }
        z.next -= dt;
        const fade = 1 - z.t / z.life;
        if (z.next <= 0) { z.next = REDRAW; redraw(z); z.mesh.visible = Math.random() < 0.85; } // (parfois rien : ça crépite)
        if (i === zaps.length - 1) light.intensity = (Math.random() < 0.5 ? lightMax : lightMax * 0.22) * fade;
      }
      if (!zaps.length) light.intensity = 0;
    },
    dispose() { for (const z of zaps) z.mesh.geometry.dispose(); light.dispose(); scene.remove(group); mat.dispose(); },
  };
}
