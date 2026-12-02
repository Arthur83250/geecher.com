// Les ressources de la carte : forêt, gisement de charbon, de pétrole, d'uranium, cristaux multicolores.
// Éléments neutres (couleurs naturelles, pas celles des joueurs), low poly, sans texture : les couleurs sont
// portées par les sommets. Chaque ressource occupe un disque de la taille d'une zone de joueur (rayon 4 m).
// Toutes les ressources d'un même type sont dessinées en UN SEUL appel (InstancedMesh) : 5 types, 5 à 7 objets au total.

import * as THREE from 'three';
import { mulberry32 } from './terrain.js';
import { ZONE_RADIUS } from './zones.js';

const R = ZONE_RADIUS;
const Y_FLAT = 0.04; // disques posés sur le sol (au-dessus de y = 0, sans scintillement)
const PALETTE = ['#d046e6', '#5b5bff', '#1fc7b8', '#ffc928']; // les couleurs du site, comme les "Éclats"

export const RESOURCE_TYPES = ['forest', 'coal', 'oil', 'uranium', 'crystal'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Une forme low poly colorée (normales plates), déjà placée. `lift` : décalage avant rotation (pivot au pied). */
function part(geometry, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, lift = 0 } = {}) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  if (geo !== geometry) geometry.dispose();
  geo.deleteAttribute('uv');
  geo.translate(0, lift, 0);
  geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
  geo.computeVertexNormals(); // sommets non partagés : chaque face a sa normale (aspect facetté)
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const g of parts) {
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    col.push(...g.attributes.color.array);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** Disque posé au sol qui matérialise l'emprise de la ressource. */
const ground = (hex, radius = R - 0.3, sides = 12) => part(new THREE.CircleGeometry(radius, sides), hex, { rx: -Math.PI / 2, y: Y_FLAT });

/** Points répartis au hasard dans un disque, à distance minimale les uns des autres (tirage déterministe). */
function scatter(rng, count, radius, minDist) {
  const pts = [];
  for (let tries = 0; pts.length < count && tries < 400; tries++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * radius;
    const p = [Math.cos(a) * d, Math.sin(a) * d];
    if (pts.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= minDist)) pts.push(p);
  }
  return pts;
}

/** Cristal : prisme à 6 pans terminé en pointe, pivot au pied, incliné vers l'extérieur. */
function crystal(color, w, h, x, z, lean, rng) {
  const a = Math.atan2(z, x);
  const t = { x, z, rx: Math.sin(a) * lean, rz: -Math.cos(a) * lean, ry: rng() * 6 };
  return [
    part(new THREE.CylinderGeometry(w, w * 1.05, h * 0.62, 6), color, { ...t, lift: h * 0.31 }),
    part(new THREE.ConeGeometry(w, h * 0.38, 6), shade(color, 1.12), { ...t, lift: h * 0.62 + h * 0.19 }),
  ];
}

const BUILDERS = {
  forest(rng) {
    const parts = [ground('#3f7a35')];
    for (const [x, z] of scatter(rng, 10, 3.0, 1.15)) {
      const h = 1.9 + rng() * 1.5, k = 0.8 + rng() * 0.4;
      const green = pick(rng, ['#2f7d3a', '#3c9448', '#27693a']);
      parts.push(
        part(new THREE.CylinderGeometry(0.12, 0.17, 0.7, 5), '#6b4a2b', { x, z, y: 0.35 }),
        part(new THREE.ConeGeometry(0.95 * k, h * 0.62, 6), green, { x, z, y: 0.55 + h * 0.31, ry: rng() * 6 }),
        part(new THREE.ConeGeometry(0.7 * k, h * 0.5, 6), shade(green, 1.12), { x, z, y: 0.55 + h * 0.62 + h * 0.2, ry: rng() * 6 }),
      );
    }
    return { parts };
  },

  coal(rng) {
    const parts = [ground('#45454e', R - 0.3, 10)];
    for (const [x, z] of scatter(rng, 9, 2.7, 1.1)) {
      const s = 0.55 + rng() * 0.65;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#1b1b1f', '#26262b', '#34343b', '#4a4d57']),
        { x, z, y: s * 0.4, sy: 0.75, rx: rng() * 3, ry: rng() * 6, rz: rng() * 3 }));
    }
    return { parts };
  },

  oil(rng) {
    const parts = [
      ground('#4a3a2c', R - 0.2, 12), // berge de terre brune
      part(new THREE.CircleGeometry(R - 1.0, 14), '#08080f', { rx: -Math.PI / 2, y: Y_FLAT + 0.03 }), // nappe noire
      part(new THREE.CircleGeometry(1.1, 8), '#1d1d28', { rx: -Math.PI / 2, x: -0.9, z: -0.6, y: Y_FLAT + 0.05 }), // reflets
      part(new THREE.CircleGeometry(0.7, 7), '#1d1d28', { rx: -Math.PI / 2, x: 1.2, z: 0.9, y: Y_FLAT + 0.05 }),
    ];
    for (let i = 0; i < 11; i++) { // pierres sombres tout autour
      const a = (i / 11) * Math.PI * 2 + rng() * 0.3, d = R - 0.7 + rng() * 0.3, s = 0.28 + rng() * 0.22;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#3b2f26', '#2a221c', '#554536']), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: s * 0.4, ry: rng() * 6 }));
    }
    for (const [x, z, s] of [[-0.5, 0.4, 0.55], [0.9, -0.5, 0.4]]) { // bulles de goudron
      parts.push(part(new THREE.SphereGeometry(s, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#14141b', { x, z, y: Y_FLAT + 0.05 }));
    }
    return { parts };
  },

  uranium(rng) {
    const parts = [ground('#3a4630')];
    for (const [x, z] of scatter(rng, 6, 2.9, 1.5)) {
      const s = 0.5 + rng() * 0.5;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#6a6c62', '#55574f', '#7c7e72']), { x, z, y: s * 0.35, sy: 0.7, ry: rng() * 6 }));
    }
    for (const [x, z] of scatter(rng, 7, 2.5, 0.8)) {
      parts.push(...crystal(pick(rng, ['#8cff32', '#b6ff5e', '#5be01f']), 0.2 + rng() * 0.13, 0.9 + rng() * 1.5, x, z, 0.15 + rng() * 0.3, rng));
    }
    return { parts, halo: '#7cff2a' };
  },

  crystal(rng) {
    const parts = [ground('#2a2434', R - 0.2, 12)];
    for (const [x, z] of scatter(rng, 5, 3.0, 1.3)) {
      const s = 0.45 + rng() * 0.4;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#1f1b28', '#2c2736', '#3a3347']), { x, z, y: s * 0.35, sy: 0.7, ry: rng() * 6 }));
    }
    parts.push(...crystal(PALETTE[0], 0.55, 4.6, 0, 0, 0.04, rng)); // le grand cristal central
    PALETTE.forEach((c, i) => {
      const a = (i / PALETTE.length) * Math.PI * 2 + 0.4;
      parts.push(...crystal(c, 0.38, 3.0 + rng() * 0.6, Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0.28, rng));
    });
    for (const [x, z] of scatter(rng, 7, 3.0, 0.9)) {
      if (Math.hypot(x, z) < 1.7) continue;
      parts.push(...crystal(pick(rng, PALETTE), 0.18 + rng() * 0.14, 0.9 + rng() * 1.3, x, z, 0.25 + rng() * 0.35, rng));
    }
    return { parts, halo: '#b25cff' };
  },
};

/** Lueur douce au sol : un disque dont l'opacité décroît du centre vers le bord (aucune texture). */
function haloGeometry(hex) {
  const geo = new THREE.CircleGeometry(R, 28);
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b, i === 0 ? 0.5 : 0], i * 4); // le sommet 0 est le centre
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 4));
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function createResources({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const haloMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const geometries = [];
  const built = new Map(); // type -> { geometry, halo }

  function geometryOf(type) {
    if (!built.has(type)) {
      const { parts, halo } = BUILDERS[type](mulberry32(1000 + RESOURCE_TYPES.indexOf(type) * 77));
      const geometry = merge(parts);
      geometries.push(geometry);
      let haloGeo = null;
      if (halo) { haloGeo = haloGeometry(halo); geometries.push(haloGeo); }
      built.set(type, { geometry, halo: haloGeo });
    }
    return built.get(type);
  }

  function clear() {
    for (const child of [...group.children]) { group.remove(child); child.dispose?.(); }
  }

  return {
    /** Pose les ressources : [[type, x, z], ...]. Remplace les précédentes. */
    set(list) {
      clear();
      const rng = mulberry32(4242);
      for (const type of RESOURCE_TYPES) {
        const items = list.filter((r) => r[0] === type);
        if (items.length === 0) continue;
        const { geometry, halo } = geometryOf(type);
        const mesh = new THREE.InstancedMesh(geometry, material, items.length);
        const glow = halo ? new THREE.InstancedMesh(halo, haloMaterial, items.length) : null;
        items.forEach(([, x, z], i) => {
          _m.compose(_p.set(x, groundY, z), _q.setFromEuler(_e.set(0, rng() * Math.PI * 2, 0)), _s.set(1, 1, 1));
          mesh.setMatrixAt(i, _m);
          if (glow) glow.setMatrixAt(i, _m.setPosition(x, groundY + 0.05, z));
        });
        mesh.frustumCulled = false; // l'enveloppe d'un InstancedMesh ne couvre pas ses instances
        group.add(mesh);
        if (glow) { glow.frustumCulled = false; glow.renderOrder = 1; group.add(glow); }
      }
    },

    dispose() {
      clear();
      scene.remove(group);
      geometries.forEach((g) => g.dispose());
      material.dispose();
      haloMaterial.dispose();
    },
  };
}
