// Étape 279 : les OBJETS DE LA NUIT — pendant l'Obscurité, des objets destructibles apparaissent sur l'île (le serveur les
// pose ; visibles de tous, même dans le brouillard) : un vase ancien, une urne funéraire, un rocher fendu, la statue d'un
// ancien roi. Low poly, une matière sombre et des fissures violettes qui luisent (sans éclairage : on les voit la nuit), une
// lueur au sol. Ils sortent de terre en un instant et retombent en poussière quand ils sont brisés ou à la fin de la nuit.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const VIOLET = '#b07cff';
const DEEP = '#7a3fe0';
const HEIGHT = { vase: 1.9, urn: 1.6, stone: 2.4, statue: 4.2 };

/** Une forme low poly (normales plates), placée. */
function part(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  g.computeVertexNormals();
  return g;
}
function merge(list) {
  const pos = [], nor = [];
  for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
const lathe = (pts, n = 9) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
/** Une fissure lumineuse : une fine bande en zigzag sur une surface (points [x, y, z]). */
function crack(points, w = 0.09) {
  const out = [];
  for (let k = 0; k < points.length - 1; k++) {
    const a = new THREE.Vector3(...points[k]), b = new THREE.Vector3(...points[k + 1]);
    const len = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(0.5);
    const g = new THREE.BoxGeometry(w, len, w);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate(mid.x, mid.y, mid.z);
    out.push(part(g));
  }
  return out;
}

/** Les géométries d'un type : { body, dark, glow } (corps, détails sombres, fissures lumineuses). */
function build(type) {
  const body = [], dark = [], glow = [];
  if (type === 'vase') { // une amphore ancienne, deux anses
    body.push(part(lathe([[0.05, 0], [0.35, 0.05], [0.62, 0.55], [0.66, 0.95], [0.48, 1.35], [0.22, 1.55], [0.2, 1.75], [0.3, 1.85], [0.05, 1.86]])));
    for (const s of [-1, 1]) dark.push(part(new THREE.TorusGeometry(0.22, 0.05, 4, 8, Math.PI), { x: s * 0.42, y: 1.45, rz: s * Math.PI / 2, sx: 1, sy: 1.2 }));
    dark.push(part(new THREE.CylinderGeometry(0.67, 0.67, 0.08, 9), { y: 0.95 })); // une frise
    glow.push(...crack([[0.6, 0.4, 0.15], [0.66, 0.75, 0.05], [0.6, 1.0, 0.2], [0.5, 1.3, 0.12]]), ...crack([[-0.55, 0.6, -0.3], [-0.62, 0.9, -0.18], [-0.45, 1.2, -0.3]]));
  } else if (type === 'urn') { // une urne funéraire trapue, son couvercle, un crâne gravé
    body.push(part(lathe([[0.05, 0], [0.45, 0.04], [0.7, 0.4], [0.72, 0.9], [0.55, 1.2], [0.05, 1.22]], 8)));
    dark.push(part(lathe([[0.05, 1.18], [0.6, 1.2], [0.55, 1.32], [0.18, 1.42], [0.1, 1.6], [0.02, 1.6]], 8)));
    dark.push(part(new THREE.IcosahedronGeometry(0.14, 0), { y: 1.63 }));
    glow.push(part(new THREE.CircleGeometry(0.1, 5), { x: -0.13, y: 0.82, z: 0.72 }), part(new THREE.CircleGeometry(0.1, 5), { x: 0.13, y: 0.82, z: 0.72 })); // les orbites
    glow.push(...crack([[0.68, 0.2, -0.1], [0.72, 0.55, -0.25], [0.66, 0.9, -0.12]]));
  } else if (type === 'stone') { // un gros rocher fendu de violet
    body.push(part(new THREE.IcosahedronGeometry(1.25, 0), { y: 0.9, sx: 1.35, sy: 1.0, sz: 1.1, ry: 0.4 }));
    dark.push(part(new THREE.IcosahedronGeometry(0.6, 0), { x: 1.3, y: 0.35, z: 0.4, ry: 1 }), part(new THREE.IcosahedronGeometry(0.45, 0), { x: -1.2, y: 0.25, z: -0.6 }));
    glow.push(...crack([[-0.9, 0.5, 1.05], [-0.4, 0.9, 1.15], [0.1, 1.3, 1.1], [0.6, 1.7, 0.7]], 0.09), ...crack([[0.9, 0.3, 0.9], [1.2, 0.9, 0.55], [1.45, 1.2, 0.0]], 0.08), ...crack([[-1.5, 0.8, 0.0], [-1.3, 1.4, -0.4]], 0.07));
  } else { // la statue d'un ancien roi : socle, toge, tête couronnée, un bras tendu
    dark.push(part(new THREE.BoxGeometry(1.5, 0.5, 1.5), { y: 0.25 }), part(new THREE.BoxGeometry(1.25, 0.2, 1.25), { y: 0.6 }));
    body.push(part(new THREE.CylinderGeometry(0.42, 0.62, 2.2, 7), { y: 1.8 }));
    body.push(part(new THREE.CylinderGeometry(0.5, 0.45, 0.5, 7), { y: 3.05 })); // épaules
    body.push(part(new THREE.IcosahedronGeometry(0.34, 0), { y: 3.55 })); // tête
    body.push(part(new THREE.CylinderGeometry(0.12, 0.1, 1.0, 5), { x: 0.65, y: 3.05, z: 0.25, rz: -1.1, rx: 0.4 })); // bras tendu
    for (let k = 0; k < 5; k++) dark.push(part(new THREE.ConeGeometry(0.07, 0.25, 4), { x: Math.cos((k / 5) * Math.PI * 2) * 0.28, y: 3.9, z: Math.sin((k / 5) * Math.PI * 2) * 0.28 })); // couronne
    glow.push(part(new THREE.CircleGeometry(0.06, 5), { x: -0.12, y: 3.6, z: 0.31 }), part(new THREE.CircleGeometry(0.06, 5), { x: 0.12, y: 3.6, z: 0.31 })); // les yeux
    glow.push(...crack([[0.25, 1.0, 0.5], [0.35, 1.6, 0.48], [0.2, 2.2, 0.47], [0.3, 2.8, 0.44]], 0.07), ...crack([[-0.4, 3.0, 0.3], [-0.2, 3.35, 0.32]], 0.05));
  }
  return { body: merge(body), dark: merge(dark), glow: merge(glow) };
}

const TONES = { vase: '#6b4a52', urn: '#4c4452', stone: '#3c3542', statue: '#7e7a86' };

export function createRelics({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const geos = {};
  const geoOf = (type) => (geos[type] ??= build(type));
  const mats = {};
  const matOf = (type) => (mats[type] ??= {
    body: new THREE.MeshLambertMaterial({ color: TONES[type] ?? '#555', flatShading: true, emissive: '#2a1440', emissiveIntensity: 0.7 }), // (une lueur sourde : lisible la nuit)
    dark: new THREE.MeshLambertMaterial({ color: '#2c2234', flatShading: true, emissive: '#160a24', emissiveIntensity: 0.6 }),
    glow: noFog(new THREE.MeshBasicMaterial({ color: VIOLET })), // (sans brouillard : on repère les objets de loin, même hors de sa vision)
  });
  const ringGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const ringMat = noFog(new THREE.MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  const items = new Map(); // id -> { node, data, born, dying }

  function add(r) {
    const g = geoOf(r.type), m = matOf(r.type);
    const node = new THREE.Group();
    const inner = new THREE.Group();
    for (const k of ['body', 'dark', 'glow']) inner.add(new THREE.Mesh(g[k], m[k]));
    inner.rotation.y = r.ry ?? 0;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.scale.setScalar(r.type === 'stone' ? 3.6 : r.type === 'statue' ? 3.0 : 2.4); // (une large lueur au sol : on les repère de loin)
    ring.position.y = 0.05;
    ring.userData.noPick = true;
    node.add(inner); // (étape 281 : plus de lueur ronde : la zone maudite — cercle violet et crânes — est dessinée par cursed-zones.js)
    node.position.set(r.x, groundY, r.z);
    node.scale.setScalar(0.01);
    group.add(node);
    items.set(r.id, { node, inner, data: r, born: performance.now(), dying: null });
  }

  return {
    group,
    /**
     * Étape 594 : préchargement — les formes et matériaux de CHAQUE sorte d'objet de la nuit, fabriqués dès le chargement, dans un
     * groupe caché (compilé avec le reste) : la première Obscurité ne les fabrique plus en pleine partie.
     */
    warm() {
      const hidden = new THREE.Group();
      hidden.visible = false;
      hidden.position.set(4000, groundY - 1000, 4600); // (étape 648 : loin de la carte et bien sous le terrain)
      for (const type of Object.keys(TONES)) {
        const g = geoOf(type), m = matOf(type);
        for (const k of ['body', 'dark', 'glow']) { const mesh = new THREE.Mesh(g[k], m[k]); mesh.userData.noPick = true; hidden.add(mesh); }
      }
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.userData.noPick = true;
      hidden.add(ring);
      scene.add(hidden);
    },
    /** Les objets de la nuit : [{ id, type, x, z, hp, maxHp, ry }]. Ceux qui ne sont plus dans la liste s'effondrent. */
    set(list) {
      const seen = new Set();
      for (const r of list ?? []) {
        seen.add(r.id);
        const it = items.get(r.id);
        if (it) { it.data = r; continue; }
        add(r);
      }
      for (const [id, it] of items) if (!seen.has(id) && !it.dying) it.dying = performance.now();
    },
    has: (id) => items.has(id) && !items.get(id).dying,
    dataOf: (id) => items.get(id)?.data ?? null,
    positionOf(id) { const it = items.get(id); return it ? { x: it.data.x, z: it.data.z } : null; },
    topOf(id) { const it = items.get(id); return groundY + (HEIGHT[it?.data.type] ?? 2) * 1.25; },
    /** Objet sous le curseur : { id, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      const box = new THREE.Box3(), hit = new THREE.Vector3();
      for (const [id, it] of items) {
        if (it.dying) continue;
        const r = it.data.type === 'stone' ? 2.5 : 1.5;
        box.min.set(it.data.x - r, groundY, it.data.z - r);
        box.max.set(it.data.x + r, groundY + (HEIGHT[it.data.type] ?? 2) * 1.25, it.data.z + r);
        if (!raycaster.ray.intersectBox(box, hit)) continue;
        const d = hit.distanceTo(raycaster.ray.origin);
        if (!best || d < best.distance) best = { id, x: it.data.x, z: it.data.z, distance: d };
      }
      return best;
    },
    /** À chaque image : l'objet sort de terre (0,5 s), sa lueur pulse ; brisé ou à l'aube, il s'enfonce en 0,6 s. */
    update(seconds) {
      const now = performance.now();
      ringMat.opacity = 0.3 + 0.1 * Math.sin(seconds * 2.3);
      for (const m of Object.values(mats)) m.glow.color.setHSL(0.74, 0.9, 0.68 + 0.06 * Math.sin(seconds * 3.1));
      for (const [id, it] of items) {
        if (it.dying) {
          const k = Math.min(1, (now - it.dying) / 600);
          it.node.scale.set(1.25 + k * 0.25, Math.max(0.01, 1.25 * (1 - k)), 1.25 + k * 0.25);
          if (k >= 1) { group.remove(it.node); items.delete(id); }
          continue;
        }
        const k = Math.min(1, (now - it.born) / 500);
        it.node.scale.setScalar(Math.max(0.01, k * k * (3 - 2 * k)) * 1.25);
        // (un objet entamé tremble un peu)
        const hurt = it.data.maxHp ? 1 - it.data.hp / it.data.maxHp : 0;
        it.inner.position.x = hurt > 0 ? Math.sin(seconds * 30 + id) * 0.03 * hurt : 0;
      }
    },
    dispose() {
      scene.remove(group);
      for (const g of Object.values(geos)) for (const x of Object.values(g)) x.dispose();
      for (const m of Object.values(mats)) for (const x of Object.values(m)) x.dispose();
      ringGeo.dispose(); ringMat.dispose();
    },
  };
}
