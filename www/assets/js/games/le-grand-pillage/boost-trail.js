// Étape 694 : la TRAÎNÉE DE FEU du boost — un ruban lumineux qui suit chaque pot d'échappement de la tourelle (à leur hauteur,
// pas au sol) tant que le boost agit, et s'efface en TRAIL_S s : plus fin et plus sombre vers sa queue.
import * as THREE from 'three';

const TRAIL_S = 0.45;   // s : la durée de vie d'un point du ruban
const WIDTH = 0.7;      // m : sa largeur au départ (au pot d'échappement)
const MAX_POINTS = 90;  // points gardés par ruban
const HEAD = new THREE.Color('#ffd25a'), TAIL = new THREE.Color('#ff3c0a');

export function createBoostTrail({ scene }) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const ribbons = []; // un par pot d'échappement : { points: [{ x, y, z, t }], mesh, pos, col }
  const ribbon = () => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX_POINTS * 2 * 3), col = new Float32Array(MAX_POINTS * 2 * 4), idx = [];
    for (let i = 0; i < MAX_POINTS - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return { points: [], mesh, pos, col };
  };
  const _c = new THREE.Color();
  return {
    /**
     * À chaque image : `pipes` — les pots d'échappement [[x, y, z, …], …] (null : pas de boost, le ruban ne fait que s'effacer) ;
     * `now` en s.
     */
    update(pipes, now) {
      if (pipes) while (ribbons.length < pipes.length) ribbons.push(ribbon());
      ribbons.forEach((r, k) => {
        const p = pipes?.[k];
        if (p) {
          const last = r.points[r.points.length - 1];
          if (!last || Math.hypot(p[0] - last.x, p[2] - last.z) > 0.08 || now - last.t > 0.05) r.points.push({ x: p[0], y: p[1], z: p[2], t: now });
          else Object.assign(last, { x: p[0], y: p[1], z: p[2] });
        }
        while (r.points.length && (now - r.points[0].t > TRAIL_S || r.points.length > MAX_POINTS)) r.points.shift();
        const pts = r.points, n = pts.length;
        if (n < 2) { r.mesh.geometry.setDrawRange(0, 0); return; }
        for (let i = 0; i < n; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
          let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          const age = Math.min(1, (now - pts[i].t) / TRAIL_S), f = (1 - age) * (i / (n - 1)) ** 0.35; // (fin vers la queue)
          const w = WIDTH * 0.5 * (0.25 + 0.75 * f);
          const o = i * 6;
          r.pos[o] = pts[i].x - tz * w; r.pos[o + 1] = pts[i].y; r.pos[o + 2] = pts[i].z + tx * w;
          r.pos[o + 3] = pts[i].x + tz * w; r.pos[o + 4] = pts[i].y; r.pos[o + 5] = pts[i].z - tx * w;
          _c.copy(TAIL).lerp(HEAD, f); // (orange vers la queue, jaune au pot ; transparent en s'effaçant)
          const c = i * 8, al = Math.min(1, f * 1.2);
          r.col[c] = r.col[c + 4] = _c.r; r.col[c + 1] = r.col[c + 5] = _c.g; r.col[c + 2] = r.col[c + 6] = _c.b; r.col[c + 3] = r.col[c + 7] = al;
        }
        const g = r.mesh.geometry;
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
        g.setDrawRange(0, (n - 1) * 6);
      });
    },
    dispose() {
      for (const r of ribbons) { scene.remove(r.mesh); r.mesh.geometry.dispose(); }
      material.dispose();
    },
  };
}
