// Chantiers (étape 106) : une exploitation ou une tour d'influence en construction (première construction) est un chantier
// low poly à la couleur du joueur — une dalle, un échafaudage de poutres, quelques caisses et une petite grue — pendant que
// des particules de poussière et des étincelles jaillissent (effects.emitBuild, appelé par game.js). Le centre de commandement
// qui s'améliore (étape 107) : un échafaudage octogonal tout autour, du même diamètre, sans particules.
import * as THREE from 'three';

function merge(parts) {
  const pos = [], nor = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.computeVertexNormals();
    pos.push(...flat.attributes.position.array);
    nor.push(...flat.attributes.normal.array);
    if (flat !== g) flat.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

let shared = null;
function geometries() {
  if (shared) return shared;
  const slab = [new THREE.BoxGeometry(5.6, 0.25, 5.6).translate(0, 0.12, 0)];
  const beams = [];
  for (const [x, z] of [[-2.3, -2.3], [2.3, -2.3], [2.3, 2.3], [-2.3, 2.3]]) beams.push(new THREE.BoxGeometry(0.22, 3.4, 0.22).translate(x, 1.95, z)); // poteaux
  for (const y of [1.5, 3.2]) { // deux étages de traverses
    beams.push(new THREE.BoxGeometry(4.8, 0.18, 0.18).translate(0, y, -2.3), new THREE.BoxGeometry(4.8, 0.18, 0.18).translate(0, y, 2.3));
    beams.push(new THREE.BoxGeometry(0.18, 0.18, 4.8).translate(-2.3, y, 0), new THREE.BoxGeometry(0.18, 0.18, 4.8).translate(2.3, y, 0));
  }
  beams.push(new THREE.BoxGeometry(0.16, 0.16, 3.4).rotateX(0.62).translate(-2.3, 1.95, 0)); // contreventements
  beams.push(new THREE.BoxGeometry(0.16, 0.16, 3.4).rotateX(-0.62).translate(2.3, 1.95, 0));
  const crates = [
    new THREE.BoxGeometry(0.9, 0.9, 0.9).translate(-1.1, 0.7, 0.9),
    new THREE.BoxGeometry(0.7, 0.7, 0.7).rotateY(0.5).translate(0.8, 0.6, -0.9),
    new THREE.BoxGeometry(1.4, 0.35, 0.5).translate(0.6, 0.42, 1.2), // planches
  ];
  const crane = [ // petite grue : un mât, une flèche, un câble
    new THREE.BoxGeometry(0.28, 5.2, 0.28).translate(2.9, 2.6, -2.9),
    new THREE.BoxGeometry(3.6, 0.22, 0.22).translate(1.4, 5.1, -2.9),
    new THREE.BoxGeometry(0.06, 1.8, 0.06).translate(-0.2, 4.1, -2.9),
    new THREE.BoxGeometry(0.5, 0.35, 0.5).translate(-0.2, 3.1, -2.9),
  ];
  shared = { slab: merge(slab), beams: merge(beams), crates: merge(crates), crane: merge(crane), ...ringGeometries() };
  return shared;
}

/**
 * Échafaudage AUTOUR du centre de commandement qui s'améliore (étape 107) : un octogone de poteaux et de traverses, du même
 * diamètre que le centre (rayon RING_R), sur une hauteur de 1 (mise à l'échelle verticale selon la taille du centre).
 */
export const RING_R = 4.3;
function ringGeometries() {
  const N = 8, beams = [], deck = [];
  const pt = (k) => { const a = (k / N) * Math.PI * 2 + Math.PI / N; return [Math.cos(a) * RING_R, Math.sin(a) * RING_R]; };
  const between = (p, q, y, h, w) => { // poutre horizontale de p à q, à la hauteur y
    const dx = q[0] - p[0], dz = q[1] - p[1];
    return new THREE.BoxGeometry(Math.hypot(dx, dz) + w, h, w).rotateY(-Math.atan2(dz, dx)).translate((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2);
  };
  for (let k = 0; k < N; k++) {
    const p = pt(k), q = pt(k + 1);
    beams.push(new THREE.BoxGeometry(0.2, 1, 0.2).translate(p[0], 0.5, p[1])); // poteau (hauteur 1, mis à l'échelle)
    for (const y of [0.34, 0.67, 0.99]) beams.push(between(p, q, y, 0.028, 0.14)); // trois étages de traverses
    if (k % 2 === 0) { // contreventement en X sur une face sur deux
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      for (const s of [1, -1]) beams.push(new THREE.BoxGeometry(len * 1.05, 0.024, 0.1).rotateZ(s * Math.atan2(0.33, len)).rotateY(-Math.atan2(dz, dx)).translate((p[0] + q[0]) / 2, 0.5, (p[1] + q[1]) / 2));
    }
    deck.push(between(p, q, 0.355, 0.02, 0.5).translate(0, 0, 0)); // planches des passerelles (deux étages)
    deck.push(between(p, q, 0.685, 0.02, 0.5));
  }
  return { ringBeams: merge(beams), ringDeck: merge(deck) };
}

function tones(hex) {
  const c = new THREE.Color(hex), hsl = {};
  c.getHSL(hsl);
  return {
    slab: new THREE.Color().setHSL(hsl.h, hsl.s * 0.25, 0.42),
    beams: new THREE.Color().setHSL(hsl.h, hsl.s * 0.85, Math.min(0.75, hsl.l + 0.05)),
    crates: new THREE.Color('#a77a48'),
    crane: new THREE.Color().setHSL(hsl.h, hsl.s * 0.6, hsl.l * 0.5),
  };
}

export function createConstructionSites({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'construction';
  scene.add(group);
  const items = new Map(); // clé -> { node, materials }
  return {
    /** list : [{ key, x, z, color, scale, ring, height }] : les chantiers à afficher (ring : échafaudage autour du centre, de hauteur `height`). */
    set(list) {
      const seen = new Set();
      for (const s of list) {
        seen.add(s.key);
        const had = items.get(s.key);
        if (had && had.sig === `${s.height}`) continue;
        if (had) { group.remove(had.node); Object.values(had.materials).forEach((m) => m.dispose()); items.delete(s.key); } // (le centre a grandi)
        const g = geometries(), t = tones(s.color);
        const materials = Object.fromEntries(Object.entries(t).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c, flatShading: true })]));
        const node = new THREE.Group();
        if (s.ring) {
          const ring = new THREE.Group();
          ring.add(new THREE.Mesh(g.ringBeams, materials.beams), new THREE.Mesh(g.ringDeck, materials.crates));
          ring.scale.set(1, s.height ?? 6, 1);
          const crane = new THREE.Mesh(g.crane, materials.crane); // la petite grue, plantée contre l'échafaudage
          crane.scale.setScalar((s.height ?? 6) / 4.2);
          crane.position.set(RING_R * 0.15, 0, RING_R * 0.15);
          node.add(ring, crane);
        } else for (const k of ['slab', 'beams', 'crates', 'crane']) node.add(new THREE.Mesh(g[k], materials[k]));
        node.position.set(s.x, groundY, s.z);
        if (!s.ring) node.scale.setScalar(s.scale ?? 1);
        node.rotation.y = ((s.x * 13 + s.z * 7) % 6.28);
        group.add(node);
        items.set(s.key, { node, materials, sig: `${s.height}`, born: performance.now() });
      }
      for (const [k, it] of items) {
        if (seen.has(k)) continue;
        group.remove(it.node);
        Object.values(it.materials).forEach((m) => m.dispose());
        items.delete(k);
      }
    },
    dispose() {
      for (const it of items.values()) Object.values(it.materials).forEach((m) => m.dispose());
      items.clear();
      scene.remove(group);
      if (shared) { Object.values(shared).forEach((g) => g.dispose()); shared = null; }
    },
  };
}
