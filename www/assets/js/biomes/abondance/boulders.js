// Rochers destructibles (étape 196) : certaines ressources de départ sont recouvertes d'un gros rocher (étape 201 : sans clignotement).
// Tant qu'il est là, la ressource ne s'exploite pas : une armée doit le détruire (BOULDER_HP points de vie). Un amas de blocs
// low-poly (comme les rochers du décor), un maillage par rocher ; il rapetisse un peu à mesure qu'il perd ses PV.
import * as THREE from 'three';
import { mulberry32 } from './terrain.js';
import { block, rockAO } from './rocks.js';
import { ZONE_RADIUS, BOULDER_HP } from './zones.js';
import { makeBlob } from './building-blobs.js';

const GREYS = [0xa19f99, 0x8f8d88, 0xb3b0a9, 0x86847f];
export const BOULDER_HEIGHT = 4.2; // m : hauteur de l'étiquette au-dessus du rocher
const R = ZONE_RADIUS * 1.05;      // il recouvre toute la ressource

function merge(parts) {
  const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(total * 3);
    let o = 0;
    for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  for (const g of parts) g.dispose();
  out.computeBoundingSphere();
  return out;
}

/** Un rocher centré en (0, 0) (posé sur groundY par sa position) : un gros bloc et quelques plus petits autour. */
function boulderGeometry(seed, groundY) {
  const rng = mulberry32(seed * 7919 + 101);
  rng.salt = seed;
  const parts = [block(rng, 0, 0, R * 0.82, 2.9 + rng() * 0.6, GREYS[seed % GREYS.length])];
  const n = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.8, s = R * (0.3 + rng() * 0.16), d = R - s * 0.9;
    parts.push(block(rng, Math.cos(a) * d, Math.sin(a) * d, s, s * (1 + rng() * 0.5), GREYS[(seed + i + 1) % GREYS.length]));
  }
  const g = merge(rockAO(parts)); // (étape 370 : leur occlusion ambiante)
  g.translate(0, -groundY, 0); // (block() pose sur le sol de l'île : la position du maillage s'en charge)
  return g;
}

/**
 * Étape 751 (Tourelle shoot) : un gros rocher seul, à l'échelle `scale` (0,5 : deux fois plus petit), posé en (0, groundY, 0) —
 * son ombre diffuse au sol comprise. Matériau partagé ; à libérer avec geometry.dispose().
 */
let soloMat = null;
export function boulderMesh(seed, groundY = 0, scale = 1) {
  const g = boulderGeometry(seed, groundY);
  g.scale(scale, scale, scale);
  const mesh = new THREE.Mesh(g, soloMat ??= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.position.y = groundY;
  mesh.add(makeBlob(R * 1.3 * scale));
  return mesh;
}

export function createBoulders({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'boulders';
  scene.add(group);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const items = new Map(); // indice de ressource -> { mesh, x, z }
  const _box = new THREE.Box3(), _hit = new THREE.Vector3();

  function remove(index) {
    const it = items.get(index);
    if (!it) return;
    group.remove(it.mesh);
    it.mesh.geometry.dispose();
    items.delete(index);
  }

  return {
    /** resources : [[type, x, z], ...] ; hp : { indice: PV } (les rochers encore debout). */
    set(resources, hp = {}) {
      for (const index of [...items.keys()]) if (!(hp[index] > 0) || !resources[index]) remove(index);
      for (const [k, v] of Object.entries(hp)) {
        const index = Number(k), r = resources[index];
        if (!r || !(v > 0)) continue;
        let it = items.get(index);
        if (!it) {
          const mesh = new THREE.Mesh(boulderGeometry(index, groundY), material);
          mesh.position.set(r[1], groundY, r[2]);
          mesh.rotation.y = mulberry32(index * 31 + 7)() * Math.PI * 2;
          mesh.userData.boulder = index;
          mesh.add(makeBlob(R * 1.3)); // (étape 439 : une ombre diffuse au sol — elle part avec le rocher)
          group.add(mesh);
          it = { mesh, x: r[1], z: r[2], type: r[0] };
          items.set(index, it);
        }
        // (étape 378 : il garde sa taille d'origine jusqu'à sa destruction — il ne rapetisse plus avec ses PV)
      }
    },
    has: (index) => items.has(index),
    /** À chaque image : le clignotement blanc. */
    update() {}, // (étape 201 : plus de clignotement, il gênait l'œil)
    /** Rocher sous un rayon : { index, type, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      for (const [index, it] of items) {
        _box.min.set(it.x - R, groundY, it.z - R);
        _box.max.set(it.x + R, groundY + 3.6, it.z + R);
        if (!raycaster.ray.intersectBox(_box, _hit)) continue;
        const distance = raycaster.ray.origin.distanceTo(_hit);
        if (!best || distance < best.distance) best = { index, type: it.type, x: it.x, z: it.z, distance };
      }
      return best;
    },
    positionOf(index) { const it = items.get(index); return it ? { x: it.x, z: it.z } : null; },
    dispose() {
      for (const index of [...items.keys()]) remove(index);
      scene.remove(group);
      material.dispose();
    },
  };
}
