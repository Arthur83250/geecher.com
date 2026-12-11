// Mines ENTERRÉES (étape 234) : une boule lumineuse à la couleur du joueur, à moitié dans le sol, qui clignote (comme les
// premières mines). Debout, la mine est une « mine d'exploration » — une armée (army.js : la petite araignée mécanique).
// Étape 635 : la mine enterrée est l'araignée elle-même, collée au sol, SANS ses pattes — son corps de bronze lisse (teinté de
// violet si elle est obscure) ; ses yeux, à la couleur du joueur, clignotent.
// Le serveur n'envoie à chacun que ses mines, et celles de ses adversaires que ses détecteurs révèlent (étape 98).
// Survol / clic : collider en boîte autour.

import * as THREE from 'three';
import { PLAYER_GLOW } from './player-glow.js';
import { setHighlighted } from './highlight.js';
import { mineBodyGeometries, bronzeMaterial } from './army.js';
import { BUILDING_YAW } from './zones.js';

const _box = new THREE.Box3();
const _hit = new THREE.Vector3();

export function createMines({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const items = new Map(); // id -> { node, material (les yeux), body (le bronze), x, z, phase }

  function remove(id) {
    const it = items.get(id);
    if (!it) return;
    group.remove(it.node);
    it.material.dispose();
    it.body.dispose();
    items.delete(id);
  }

  return {
    /** Mes mines (et celles détectées) : [{ id, owner, x, z, charge }] ; colorOf(idJoueur) donne la couleur. */
    set(list, colorOf) {
      const seen = new Set();
      for (const m of list) {
        seen.add(m.id);
        if (items.has(m.id)) { items.get(m.id).data = m; continue; }
        const g = mineBodyGeometries();
        const c = new THREE.Color(colorOf(m.owner));
        const material = new THREE.MeshLambertMaterial({ color: c, emissive: c }); // (les yeux : émissifs, ils clignotent — update)
        const body = bronzeMaterial(!!m.dark);
        const node = new THREE.Group();
        node.add(new THREE.Mesh(g.body, body), new THREE.Mesh(g.eyes, material));
        node.position.set(m.x, groundY, m.z);
        node.rotation.y = BUILDING_YAW; // (étape 636 : les yeux regardent comme les bâtiments)
        group.add(node);
        items.set(m.id, { node, material, body, x: m.x, z: m.z, owner: m.owner, phase: Math.random() * 6, data: m });
      }
      for (const id of [...items.keys()]) if (!seen.has(id)) remove(id);
    },
    highlight(id, color = null) { for (const [k, it] of items) setHighlighted([it.material, it.body], k === id, color); },
    positionOf(id) { const it = items.get(id); return it ? { x: it.x, z: it.z } : null; },
    dataOf(id) { return items.get(id)?.data ?? null; },

    /** Mine sous un rayon : { id, owner, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      for (const [id, it] of items) {
        _box.min.set(it.x - 1.3, groundY, it.z - 1.3); // (étape 635 : le corps de l'araignée, ~2 m de large)
        _box.max.set(it.x + 1.3, groundY + 1.4, it.z + 1.3);
        if (!raycaster.ray.intersectBox(_box, _hit)) continue;
        const distance = raycaster.ray.origin.distanceTo(_hit);
        if (!best || distance < best.distance) best = { id, owner: it.owner, x: it.x, z: it.z, distance };
      }
      return best;
    },

    /** Clignotement (à chaque image) : les yeux s'illuminent, à peu près une fois par seconde. */
    update(seconds) {
      for (const it of items.values()) {
        const k = Math.pow(Math.max(0, Math.sin((seconds + it.phase) * Math.PI * 2 * 0.9)), 6);
        if (!it.material.userData.hl) it.material.emissiveIntensity = PLAYER_GLOW.value * 0.5 + k * 1.6;
      }
    },

    dispose() {
      for (const id of [...items.keys()]) remove(id);
      scene.remove(group); // (les géométries sont partagées avec army.js)
    },
  };
}
