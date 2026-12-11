// Rochers (étape 81) : décor infranchissable, low-poly, sans texture. Un amas de 3 à 5 blocs gris par rocher (ROCKS, terrain.js),
// tous fusionnés en un seul maillage. Les armées les contournent (pathfind.js) ; rien ne se construit dessus (zones.zoneFits).
import * as THREE from 'three';
import { ROCKS, mulberry32 } from './terrain.js';
import { GROUND_Y } from './island.js';
import { makeBlob } from './building-blobs.js';

const GREYS = [0x8b8a86, 0x7a7975, 0x9a9893, 0x6e6d6a];

/** Un bloc : icosaèdre déformé (facettes nettes), aplati, posé sur le sol. */
export function block(rng, x, z, r, h, color) {
  const g = new THREE.IcosahedronGeometry(1, 0); // (déjà non indexée : un sommet par facette)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // la même déformation pour les sommets confondus (sinon des trous entre les facettes)
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const k = 0.82 + 0.36 * Math.abs(Math.sin(vx * 12.9 + vy * 78.2 + vz * 37.7 + rng.salt));
    p.setXYZ(i, vx * k * r, Math.max(vy, -0.35) * k * h, vz * k * r);
  }
  g.rotateY(rng() * Math.PI * 2);
  g.translate(x, GROUND_Y + h * 0.3, z);
  const c = new THREE.Color(color), colors = new Float32Array(p.count * 3);
  for (let f = 0; f < p.count; f += 3) { // une nuance par facette
    const s = 0.88 + rng() * 0.2;
    for (let v = 0; v < 3; v++) colors.set([c.r * s, c.g * s, c.b * s], (f + v) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.userData.blob = { x, y: GROUND_Y + h * 0.3, z, r: (r + h) / 2, h }; // (étape 370 : pour l'occlusion ambiante — rockAO)
  return g;
}

/**
 * Étape 370 : l'OCCLUSION AMBIANTE des rochers (procéduraux : pas de texture d'ombres cuites), calculée une fois et portée par la
 * couleur des sommets — une ombre de contact au pied de chaque bloc (elle s'éclaircit en montant), et l'ombre que chaque bloc
 * projette sur ses voisins dans l'amas (occlusion d'une sphère : (r / d)² × cos de l'angle sous lequel on la voit).
 */
export function rockAO(parts, groundY = GROUND_Y) {
  for (const g of parts) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, b = g.userData.blob;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      const up = Math.min(1, Math.max(0, (y - groundY) / (0.75 * (b?.h ?? 1))));
      let ao = 0.68 + 0.32 * up * up * (3 - 2 * up); // le pied, contre le sol
      ao *= 0.9 + 0.1 * (ny * 0.5 + 0.5); // les faces tournées vers le sol, un peu plus sombres
      for (const o of parts) {
        const s = o !== g && o.userData.blob; if (!s) continue;
        const vx = s.x - x, vy = s.y - y, vz = s.z - z, d = Math.hypot(vx, vy, vz) || 1;
        const k = Math.max(0, (nx * vx + ny * vy + nz * vz) / d) * Math.min(1, (s.r * s.r) / (d * d));
        ao *= 1 - 0.5 * k; // l'ombre d'un bloc voisin
      }
      ao = Math.max(0.55, ao);
      c.setXYZ(i, c.getX(i) * ao, c.getY(i) * ao, c.getZ(i) * ao);
    }
    c.needsUpdate = true;
  }
  return parts;
}

/**
 * Étape 201 : les rochers se détruisent. Chaque rocher garde ses blocs (géométries), et le maillage fusionné est refait sans les
 * rochers détruits (setGone) ; pick() : le rocher sous un rayon (étape 621 : ses blocs eux-mêmes — une boîte ajustée, puis leurs triangles).
 */
export function createRocks(list = ROCKS) {
  const perRock = list.map((k) => {
    const rng = mulberry32(k.seed * 7919 + 13);
    rng.salt = k.seed;
    const color = GREYS[k.seed % GREYS.length];
    // le bloc principal occupe presque tout le rayon ; des plus petits autour, sans dépasser le rayon infranchissable
    const h = k.r * (0.6 + rng() * 0.3);
    const parts = [block(rng, k.x, k.z, k.r * 0.78, h, color)];
    const n = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, s = k.r * (0.25 + rng() * 0.2), d = k.r - s * 1.05;
      parts.push(block(rng, k.x + Math.cos(a) * d, k.z + Math.sin(a) * d, s, s * (0.8 + rng() * 0.5), GREYS[(k.seed + i + 1) % GREYS.length]));
    }
    return { parts: rockAO(parts), top: GROUND_Y + h * 1.2 }; // (étape 370 : leur occlusion ambiante)
  });
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  let mesh = null, merged = null;
  let gone = new Set(), known = false;
  const emerging = new Map(); // (étape 281 : indice -> { t0, mesh } : un rocher revenu émerge du sol, à part, puis rejoint le maillage)
  const mergeParts = (parts) => {
    // fusion à la main (pas de BufferGeometryUtils) : toutes les géométries sont non indexées, avec position, normal, color
    const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const arr = new Float32Array(total * 3);
      let o = 0;
      for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      geo.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    geo.computeBoundingSphere();
    return geo;
  };
  function build() {
    if (mesh) { group.remove(mesh); merged.dispose(); mesh = null; }
    const parts = perRock.flatMap((r, i) => (gone.has(i) || emerging.has(i) ? [] : r.parts));
    if (!parts.length) return;
    merged = mergeParts(parts);
    mesh = new THREE.Mesh(merged, material);
    mesh.name = 'rocks';
    group.add(mesh);
  }
  build();
  // Étape 437 : une ombre diffuse au sol sous chaque rocher (comme sous les bâtiments) — cachée quand il est détruit
  const blobs = list.map((k) => { const b = makeBlob(k.r * 1.3); b.position.set(k.x, GROUND_Y, k.z); group.add(b); return b; });
  const syncBlobs = () => blobs.forEach((b, i) => { b.visible = !gone.has(i); });
  const _hit = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  // Étape 621 : pour viser un rocher, sa boîte ajustée à ses blocs (un premier tri rapide), puis les triangles de ses blocs
  const bounds = perRock.map((r) => { const box = new THREE.Box3(); for (const g of r.parts) { g.computeBoundingBox(); box.union(g.boundingBox); } return box; });
  const hitRock = (ray, index) => {
    if (!ray.intersectsBox(bounds[index])) return null;
    let best = null;
    for (const g of perRock[index].parts) {
      const p = g.attributes.position;
      for (let v = 0; v + 2 < p.count; v += 3) {
        _a.fromBufferAttribute(p, v); _b.fromBufferAttribute(p, v + 1); _c.fromBufferAttribute(p, v + 2);
        if (!ray.intersectTriangle(_a, _b, _c, false, _hit)) continue;
        const d = ray.origin.distanceTo(_hit);
        if (best === null || d < best) best = d;
      }
    }
    return best;
  };
  return {
    group,
    get mesh() { return mesh; },
    /** Les rochers détruits (indices dans ROCKS) : le maillage est refait sans eux. */
    setGone(indices) {
      const next = new Set(indices);
      if (next.size === gone.size && [...next].every((i) => gone.has(i))) { known = true; return; }
      for (const i of gone) if (!next.has(i) && known && perRock[i] && !emerging.has(i)) { // (étape 281 : il revient : il émerge du sol)
        const m = new THREE.Mesh(mergeParts(perRock[i].parts), material);
        m.userData.rock = i;
        group.add(m);
        emerging.set(i, { t0: performance.now(), mesh: m });
      }
      for (const i of next) { const e = emerging.get(i); if (e) { group.remove(e.mesh); e.mesh.geometry.dispose(); emerging.delete(i); } }
      gone = next; known = true;
      syncBlobs();
      build();
    },
    /** Étape 281 : l'émergence des rochers revenus (6 s, en tremblant). */
    update(nowMs = performance.now()) {
      let done = false;
      for (const [i, e] of emerging) {
        const k = Math.min(1, (nowMs - e.t0) / 6000), ease = 1 - (1 - k) ** 3, h = perRock[i].top - GROUND_Y, shake = (1 - k) * 0.12;
        e.mesh.position.set(Math.sin(nowMs * 0.047) * shake, -h * (1 - ease), Math.cos(nowMs * 0.039) * shake);
        if (k >= 1) { group.remove(e.mesh); e.mesh.geometry.dispose(); emerging.delete(i); done = true; }
      }
      if (done) build();
    },
    isEmerging: (i) => emerging.has(i),
    emergingList: () => [...emerging.keys()],
    /** Rocher sous un rayon : { index, x, z, r, distance } ou null. */
    pick(raycaster) {
      let best = null;
      list.forEach((k, index) => {
        if (gone.has(index)) return;
        const distance = hitRock(raycaster.ray, index); // (étape 621 : strictement le rocher)
        if (distance === null) return;
        if (!best || distance < best.distance) best = { index, x: k.x, z: k.z, r: k.r, distance };
      });
      return best;
    },
    topOf: (index) => perRock[index]?.top ?? GROUND_Y + 4,
    dispose() { if (merged) merged.dispose(); for (const r of perRock) for (const g of r.parts) g.dispose(); material.dispose(); },
  };
}
