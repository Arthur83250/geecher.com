// Étape 443 : l'aura des PROTECTIONS ANTI-FOUDRE — autour d'un bâtiment protégé, au plus 5 tout petits éclairs verts tournoient en
// tourbillon, bien espacés (un par cinquième de tour, à des hauteurs différentes). Chacun ne s'allume que brièvement, une fois
// toutes les PERIOD secondes (décalés les uns des autres) : c'est très discret. Un seul maillage pour tous, redessiné à chaque image.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

// (BOLTS : éclairs par bâtiment, au plus — 5 ; PERIOD : chaque éclair s'allume une fois toutes les PERIOD s — 5 ; SHOW : le temps
// qu'il reste allumé — 0,32 s ; étape 730 : réglables, createShieldAura)
const SPIN = 0.9;      // rad/s : le tourbillon
const LEN = 1.1;       // m : la longueur d'un éclair
const SEG = 4;         // segments d'un éclair (zigzag)

// (étape 730 : Tourelle shoot — les ennemis paralysés par l'éclair : la même aura, plus dense — options bolts, period, show)
export function createShieldAura({ scene, camera, groundY = 0, bolts: BOLTS = 5, period: PERIOD = 5, show: SHOW = 0.32, color = '#b6ff5a', size = 1 }) { // (size : la taille des éclairs, × — étape 730)
  const mat = noFog(new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.userData.noPick = true;
  scene.add(mesh);
  const _right = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const seed = (s) => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); }; // (un hasard fixe par éclair)

  return {
    /** list : [{ key, x, z, r, h }] — les bâtiments protégés visibles ; t : le temps (s). */
    sync(list, t) {
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const pos = [];
      for (const s of list) {
        let ks = 0;
        for (const ch of String(s.key)) ks = (ks * 31 + ch.charCodeAt(0)) % 9973;
        for (let k = 0; k < BOLTS; k++) {
          const phase = (k / BOLTS) * PERIOD + seed(ks + k) * 0.6; // (décalés : jamais deux en même temps)
          const life = (t + phase) % PERIOD;
          if (life > SHOW) continue;
          const ang = t * SPIN + (k / BOLTS) * Math.PI * 2 + ks; // (bien espacés autour du bâtiment, ils tournent ensemble)
          const y = groundY + s.h * (0.25 + 0.15 * (k % 5)); // (étape 730 : plus de 5 éclairs — les hauteurs reprennent)
          const cx = Math.cos(ang), cz = Math.sin(ang), tx = -cz, tz = cx; // (l'éclair suit le tourbillon : tangent au cercle)
          let prev = null;
          for (let i = 0; i <= SEG; i++) {
            const u = i / SEG - 0.5, j = i === 0 || i === SEG ? 0 : 1;
            const wob = (seed(ks * 7 + k * 13 + i + Math.floor(t * 12)) - 0.5) * 0.35 * j; // (il grésille)
            _p.set(s.x + cx * s.r + tx * u * LEN * size + cx * wob * size, y + wob * 0.8 * size, s.z + cz * s.r + tz * u * LEN * size + cz * wob * size);
            if (prev) {
              const w = (0.035 * (1 - life / SHOW) + 0.012) * size;
              _a.copy(prev).addScaledVector(_right, -w); _b.copy(prev).addScaledVector(_right, w);
              _q.copy(_p).addScaledVector(_right, w);
              pos.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _q.x, _q.y, _q.z);
              _b.copy(_p).addScaledVector(_right, -w);
              pos.push(_a.x, _a.y, _a.z, _q.x, _q.y, _q.z, _b.x, _b.y, _b.z);
            }
            prev = (prev ?? new THREE.Vector3()).copy(_p);
          }
        }
      }
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      mesh.visible = pos.length > 0;
    },
    dispose() { scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); },
  };
}
