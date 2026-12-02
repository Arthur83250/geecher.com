// Centre de commandement : une tour en bois au milieu d'une muraille, de la taille de la zone du joueur.
// Low poly, léger bevel, AUCUNE texture : tout est à la couleur du joueur (trois tons de la même teinte :
// bois, pierre de la muraille, toit). Les formes sont communes à tous les joueurs (construites une seule fois),
// seules les matériaux changent : 3 objets par centre de commandement, aucune texture, quelques centaines de triangles.

import * as THREE from 'three';
import { ZONE_RADIUS } from './zones.js';

const BEVEL = 0.07;
const WALL_SIDES = 10;
const WALL_RADIUS = ZONE_RADIUS - 0.1;   // la muraille tient dans le disque de la zone
const POP_S = 0.7;
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

/** Boîte de taille sx × sy × sz aux arêtes légèrement biseautées, centrée sur l'origine. */
function bevelBox(sx, sy, sz, b = BEVEL) {
  const shape = new THREE.Shape()
    .moveTo(-sx / 2, -sy / 2).lineTo(sx / 2, -sy / 2).lineTo(sx / 2, sy / 2).lineTo(-sx / 2, sy / 2).closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: sz - 2 * b, steps: 1, curveSegments: 1,
    bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: 0, bevelSegments: 2,
  });
  geo.translate(0, 0, -(sz - 2 * b) / 2);
  return geo;
}

/** Assemble des formes (déjà placées) en une seule géométrie : un seul objet à dessiner par ton. */
function merge(parts) {
  const pos = [], nor = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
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

const at = (geo, x, y, z, ry = 0) => {
  if (ry) geo.rotateY(ry);
  return geo.translate(x, y, z);
};

let shared = null;
function sharedGeometries() {
  if (shared) return shared;

  // Bois : socle, fût, plate-forme, poteaux d'angle
  const wood = [
    at(bevelBox(2.3, 0.5, 2.3), 0, 0.25, 0),
    at(bevelBox(1.6, 2.6, 1.6), 0, 0.5 + 1.3, 0),
    at(bevelBox(2.5, 0.4, 2.5), 0, 3.1 + 0.2, 0),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wood.push(at(bevelBox(0.3, 1.0, 0.3, 0.05), sx * 1.05, 3.5 + 0.5, sz * 1.05));

  // Muraille : segments entre les sommets d'un décagone, un segment laissé ouvert côté caméra (la porte), et une tourelle à chaque sommet
  const stone = [];
  const vertex = (k) => [Math.cos((k * 2 * Math.PI) / WALL_SIDES) * WALL_RADIUS, Math.sin((k * 2 * Math.PI) / WALL_SIDES) * WALL_RADIUS];
  const GATE = 2; // segment centré sur +z (face à la caméra)
  for (let k = 0; k < WALL_SIDES; k++) {
    const [x1, z1] = vertex(k);
    const [x2, z2] = vertex(k + 1);
    stone.push(at(bevelBox(Math.hypot(x2 - x1, z2 - z1) - 0.3, 1.1, 0.5), (x1 + x2) / 2, 0.55, (z1 + z2) / 2, -Math.atan2(z2 - z1, x2 - x1)));
    stone.push(at(bevelBox(0.8, 1.7, 0.8), x1, 0.85, z1, 0));
  }
  stone.splice(GATE * 2, 1); // retire le segment de la porte (les tourelles restent)

  // Toit : pyramide tronquée à 4 pans, légèrement plus large que la plate-forme
  const roof = [at(new THREE.CylinderGeometry(0.16, 2.0, 1.5, 4, 1).rotateY(Math.PI / 4), 0, 4.5 + 0.75, 0)];

  shared = { wood: merge(wood), stone: merge(stone), roof: merge(roof) };
  return shared;
}

function tones(hex) {
  const base = new THREE.Color(hex);
  const hsl = {};
  base.getHSL(hsl);
  return {
    wood: base.clone(),
    stone: new THREE.Color().setHSL(hsl.h, hsl.s * 0.9, Math.min(0.82, hsl.l + 0.14)),
    roof: new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l * 0.62),
  };
}

export function createCommandCenters({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const items = new Map(); // id -> { node, materials, age }

  return {
    has: (id) => items.has(id),

    /** Pose le centre de commandement du joueur au centre de sa zone. */
    add(id, x, z, hex, animate = true) {
      if (items.has(id)) return;
      const geo = sharedGeometries();
      const t = tones(hex);
      const materials = Object.fromEntries(Object.entries(t).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c })]));
      const node = new THREE.Group();
      for (const k of ['wood', 'stone', 'roof']) node.add(new THREE.Mesh(geo[k], materials[k]));
      node.position.set(x, groundY, z);
      node.rotation.y = 0;
      if (animate) node.scale.set(0.6, 0.001, 0.6);
      group.add(node);
      items.set(id, { node, materials, age: animate ? 0 : POP_S });
    },

    update(dt) {
      for (const it of items.values()) {
        if (it.age >= POP_S) continue;
        it.age += dt;
        const k = Math.min(1, it.age / POP_S);
        const e = easeOutBack(k);
        it.node.scale.set(0.6 + 0.4 * Math.min(1, e), Math.max(0.001, e), 0.6 + 0.4 * Math.min(1, e));
      }
    },

    dispose() {
      scene.remove(group);
      for (const it of items.values()) Object.values(it.materials).forEach((m) => m.dispose());
      items.clear();
      if (shared) { Object.values(shared).forEach((g) => g.dispose()); shared = null; }
    },
  };
}
