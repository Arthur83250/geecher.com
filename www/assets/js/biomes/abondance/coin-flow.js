// Étape 383 : DÉTOURNEMENT — des pièces d'or circulent de l'exploitation détournée jusqu'à l'armée de pilleurs, pendant tout le
// minuteur. Petites pièces (disques dorés qui tournent sur elles-mêmes) qui suivent un arc de l'une à l'autre ; la cible
// bouge avec l'armée. Un seul InstancedMesh, plafonné (MAX) : coût constant et faible.

import * as THREE from 'three';

const MAX = 240;
const RATE = 7;        // pièces par seconde et par détournement
const FLIGHT = 1.1;    // s : durée du trajet d'une pièce
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function createCoinFlow({ scene, groundY = 0 }) {
  const geometry = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 14);
  geometry.rotateX(Math.PI / 2); // (à plat face à l'axe z : elle « roule » en tournant autour de y)
  const material = new THREE.MeshStandardMaterial({ color: 0xffc93a, emissive: 0x7a4a00, emissiveIntensity: 0.55, metalness: 0.85, roughness: 0.3 });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.name = 'coin-flow';
  scene.add(mesh);
  const coins = []; // { key, t, ox, oz, jx, jz, h, spin, rot }
  const acc = new Map(); // clé -> fraction de pièce à émettre

  return {
    /**
     * À chaque image : flows = [{ key, x0, y0, z0, x1, z1 }] — les détournements en cours (de l'exploitation à l'armée).
     * Une pièce dont le détournement s'arrête finit son trajet vers la dernière position connue.
     */
    update(dt, flows) {
      dt = Math.min(dt, 0.1);
      const byKey = new Map(flows.map((f) => [f.key, f]));
      if (!document.hidden) {
        for (const f of flows) {
          let n = (acc.get(f.key) ?? 0) + RATE * dt;
          while (n >= 1 && coins.length < MAX) {
            n -= 1;
            coins.push({ key: f.key, t: 0, last: f, jx: (Math.random() - 0.5) * 1.2, jz: (Math.random() - 0.5) * 1.2, h: 2.2 + Math.random() * 1.6, spin: 7 + Math.random() * 6, rot: Math.random() * 6 });
          }
          acc.set(f.key, n);
        }
        for (const k of [...acc.keys()]) if (!byKey.has(k)) acc.delete(k);
      }
      let n = 0;
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        c.t += dt / FLIGHT;
        if (c.t >= 1) { coins.splice(i, 1); continue; }
        const f = byKey.get(c.key) ?? c.last;
        c.last = f;
        c.rot += c.spin * dt;
        const t = c.t, e = t * t * (3 - 2 * t); // (départ et arrivée en douceur)
        const x = f.x0 + c.jx * (1 - t) + (f.x1 - f.x0) * e;
        const z = f.z0 + c.jz * (1 - t) + (f.z1 - f.z0) * e;
        const y = groundY + f.y0 * (1 - e) + 1.2 * e + c.h * 4 * t * (1 - t); // (un arc au-dessus du trajet)
        const sc = Math.min(1, t * 6) * Math.min(1, (1 - t) * 5); // (apparaît, puis disparaît à l'arrivée)
        _p.set(x, y, z);
        _q.setFromEuler(_e.set(0.25, c.rot, 0));
        _s.setScalar(Math.max(0.001, sc));
        mesh.setMatrixAt(n++, _m.compose(_p, _q, _s));
      }
      mesh.count = n;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
