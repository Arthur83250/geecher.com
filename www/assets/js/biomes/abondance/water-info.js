// Étape 343 : la carte de l'eau, calculée une fois au chargement (sans fichier image) et lue par le shader de l'eau (ocean.js).
// Une texture qui couvre l'île, un texel ≈ 1,25 m :
//   R : « rivière » (1 dans le lit d'une rivière, 0 dans un lac ; un fondu sur les derniers mètres) ;
//   G, B : le sens du courant (x, z entre -1 et 1, ramenés à 0..1) — les rivières coulent du centre de la carte vers les
//          cascades du bord (l'ordre des points de RIVERS) ;
//   A : la distance au rivage (0 au bord, 1 à SHORE_MAX m et plus) — l'eau peu profonde près des berges, l'écume.
import * as THREE from 'three';
import * as GUERRE from './terrain.js'; // (étape 652 : ou une carte générée)

export const SHORE_MAX = 14; // m

export function makeWaterInfo(size = 512, t = GUERRE) {
  const { allRings, landBounds, RIVERS, RIVER_HALF } = t;
  const lb = landBounds();
  const pad = 14;
  const minX = lb.minX - pad, minZ = lb.minZ - pad, W = lb.maxX - lb.minX + 2 * pad, H = lb.maxZ - lb.minZ + 2 * pad;
  const nx = size, nz = size, cx = W / nx, cz = H / nz;
  // 1) la terre, ligne par ligne (règle pair-impair : le contour et les lacs, des trous)
  const land = new Uint8Array(nx * nz);
  const edges = [];
  for (const ring of allRings) for (let i = 0; i < ring.length; i++) edges.push([ring[i], ring[(i + 1) % ring.length]]);
  for (let j = 0; j < nz; j++) {
    const z = minZ + (j + 0.5) * cz, xs = [];
    for (const [[xa, za], [xb, zb]] of edges) if ((za > z) !== (zb > z)) xs.push(xa + ((z - za) * (xb - xa)) / (zb - za));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - minX) / cx - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - minX) / cx - 0.5));
      for (let i = i0; i <= i1; i++) land[j * nx + i] = 1;
    }
  }
  // 2) distance au rivage (chanfrein, deux passes) pour l'eau
  const INF = 1e9, dist = new Float32Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) dist[k] = land[k] ? 0 : INF;
  const d2 = Math.hypot(cx, cz);
  const relax = (k, k2, d) => { if (dist[k2] + d < dist[k]) dist[k] = dist[k2] + d; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (i > 0) relax(k, k - 1, cx);
    if (j > 0) { relax(k, k - nx, cz); if (i > 0) relax(k, k - nx - 1, d2); if (i < nx - 1) relax(k, k - nx + 1, d2); }
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    if (i < nx - 1) relax(k, k + 1, cx);
    if (j < nz - 1) { relax(k, k + nx, cz); if (i < nx - 1) relax(k, k + nx + 1, d2); if (i > 0) relax(k, k + nx - 1, d2); }
  }
  // 3) les rivières : distance à leur ligne médiane, et le sens du courant (le segment le plus proche)
  const rd = new Float32Array(nx * nz).fill(INF), fx = new Float32Array(nx * nz), fz = new Float32Array(nx * nz);
  const reach = RIVER_HALF + 3;
  for (const line of RIVERS ?? []) {
    for (let s = 0; s + 1 < line.length; s++) {
      const [ax, az] = line[s], [bx, bz] = line[s + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2);
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - minX) / cx)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + reach - minX) / cx));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - minZ) / cz)), j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + reach - minZ) / cz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = minX + (i + 0.5) * cx, z = minZ + (j + 0.5) * cz;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z), k = j * nx + i;
        if (d < rd[k]) { rd[k] = d; fx[k] = dx / L; fz[k] = dz / L; }
      }
    }
  }
  // 4) la texture
  const data = new Uint8Array(nx * nz * 4);
  for (let k = 0; k < nx * nz; k++) {
    const river = 1 - Math.min(1, Math.max(0, (rd[k] - RIVER_HALF) / 2.5)); // (le lit, puis un fondu de 2,5 m — là où une rivière entre dans un lac)
    data[k * 4] = Math.round(river * 255);
    data[k * 4 + 1] = Math.round((fx[k] * 0.5 + 0.5) * 255);
    data[k * 4 + 2] = Math.round((fz[k] * 0.5 + 0.5) * 255);
    data[k * 4 + 3] = Math.round(Math.min(1, dist[k] / SHORE_MAX) * 255);
  }
  const texture = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return { texture, bounds: new THREE.Vector4(minX, minZ, W, H) };
}
