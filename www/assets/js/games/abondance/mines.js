// Mines ENTERRÉES (étape 234) : une boule lumineuse à la couleur du joueur, à moitié dans le sol, qui clignote (comme les
// premières mines). Debout, la mine est une « mine d'exploration » — une armée (army.js : la petite araignée mécanique).
// Le serveur n'envoie à chacun que ses mines, et celles de ses adversaires que ses détecteurs révèlent (étape 98).
// Survol / clic : collider en boîte autour.

import * as THREE from 'three';
import { glowMaterial } from './player-glow.js';
import { setHighlighted } from './highlight.js';

const R = 0.8;
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();

export function createMines({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const geometry = new THREE.IcosahedronGeometry(R, 1);
  const capGeometry = new THREE.CylinderGeometry(0.14, 0.18, 0.22, 6); // détonateur
  const capMaterial = new THREE.MeshLambertMaterial({ color: '#2d2f33' });
  const items = new Map(); // id -> { node, material, x, z, phase }

  function remove(id) {
    const it = items.get(id);
    if (!it) return;
    group.remove(it.node);
    it.material.dispose();
    items.delete(id);
  }

  return {
    /** Mes mines (et celles détectées) : [{ id, owner, x, z, charge }] ; colorOf(idJoueur) donne la couleur. */
    set(list, colorOf) {
      const seen = new Set();
      for (const m of list) {
        seen.add(m.id);
        if (items.has(m.id)) { items.get(m.id).data = m; continue; }
        const material = glowMaterial(new THREE.MeshLambertMaterial({ color: colorOf(m.owner), flatShading: true })); // (étape 303 : émissive)
        const node = new THREE.Group();
        const ball = new THREE.Mesh(geometry, material);
        ball.position.y = R * 0.35; // (à moitié enterrée)
        const cap = new THREE.Mesh(capGeometry, capMaterial);
        cap.position.y = R * 1.4;
        node.add(ball, cap);
        node.position.set(m.x, groundY, m.z);
        group.add(node);
        items.set(m.id, { node, material, x: m.x, z: m.z, owner: m.owner, phase: Math.random() * 6, data: m });
      }
      for (const id of [...items.keys()]) if (!seen.has(id)) remove(id);
    },
    highlight(id, color = null) { for (const [k, it] of items) setHighlighted([it.material], k === id, color); },
    positionOf(id) { const it = items.get(id); return it ? { x: it.x, z: it.z } : null; },
    dataOf(id) { return items.get(id)?.data ?? null; },

    /** Mine sous un rayon : { id, owner, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      for (const [id, it] of items) {
        _box.min.set(it.x - 1.1, groundY, it.z - 1.1);
        _box.max.set(it.x + 1.1, groundY + 1.5, it.z + 1.1);
        if (!raycaster.ray.intersectBox(_box, _hit)) continue;
        const distance = raycaster.ray.origin.distanceTo(_hit);
        if (!best || distance < best.distance) best = { id, owner: it.owner, x: it.x, z: it.z, distance };
      }
      return best;
    },

    /** Clignotement (à chaque image) : la boule s'illumine, une fois par seconde. */
    update(seconds) {
      for (const it of items.values()) {
        const k = Math.pow(Math.max(0, Math.sin((seconds + it.phase) * Math.PI * 2 * 0.9)), 6);
        it.material.emissive.setRGB(0.15 + k * 0.85, k * 0.25, k * 0.1);
      }
    },

    dispose() {
      for (const id of [...items.keys()]) remove(id);
      scene.remove(group);
      geometry.dispose();
      capGeometry.dispose();
      capMaterial.dispose();
    },
  };
}
