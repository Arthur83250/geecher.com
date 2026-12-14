// Étape 651 : la TAILLE RÉELLE d'un asset, mesurée sur ses sommets — pour poser dessus un dôme (le bouclier de Valérion) qui
// l'enveloppe ENTIÈREMENT : plus large et plus haut que lui, quel que soit l'asset (il a beaucoup changé depuis les premières
// tailles écrites à la main). Les aides qui ne font pas partie de l'asset sont ignorées : ombre au sol (userData.blob), jauge de
// vie, nuages, flaques… (userData.noBounds), et tout ce qui est caché.

import * as THREE from 'three';

const MAX_SAMPLES = 4000;  // sommets lus au plus par géométrie (les très grosses : un sur n)
const PAD_H = 1.3;         // le sommet du dôme : 30 % au-dessus du point le plus haut de l'asset
const PAD_R = 1.1;         // puis 10 % de largeur en plus, tout autour
const MARGIN = 0.35;       // et un peu d'air (m), même pour un tout petit asset

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _v = new THREE.Vector3();

/** Ajoute à `out` ([x, y, z, x, y, z…]) des sommets de `geometry`, transformés par `matrix`. */
export function samplePoints(geometry, matrix, out) {
  const pos = geometry?.attributes?.position;
  if (!pos) return out;
  const n = pos.count, stride = Math.max(1, Math.ceil(n / MAX_SAMPLES));
  for (let i = 0; i < n; i += stride) { _v.fromBufferAttribute(pos, i).applyMatrix4(matrix); out.push(_v.x, _v.y, _v.z); }
  return out;
}

/** Les sommets d'un asset (un groupe), dans son propre repère (sans sa position, sa rotation ni son échelle d'apparition). */
export function nodePoints(root, out = []) {
  root.updateWorldMatrix(true, true);
  _inv.copy(root.matrixWorld).invert();
  const walk = (o) => {
    if (o !== root && (!o.visible || o.userData.blob || o.userData.noBounds)) return;
    if (o.isMesh && !o.isSprite) {
      _m.multiplyMatrices(_inv, o.matrixWorld);
      if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, _mi); _mi.premultiply(_m); samplePoints(o.geometry, _mi, out); }
      else samplePoints(o.geometry, _m, out);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

/**
 * Le dôme (demi-ellipsoïde posé au sol, centré sur l'asset : rayon r, hauteur h) qui contient TOUS les points, avec de la marge :
 * h d'abord (PAD_H au-dessus du point le plus haut), puis le plus petit r tel que chaque point (ρ, y) vérifie (ρ/r)² + (y/h)² ≤ 1.
 * Renvoie { r, h } ou null (aucun point).
 */
export function fitDome(points) {
  if (!points.length) return null;
  let top = 0;
  for (let i = 1; i < points.length; i += 3) if (points[i] > top) top = points[i];
  const h = Math.max(1, top) * PAD_H + MARGIN;
  let r = 0;
  for (let i = 0; i < points.length; i += 3) {
    const y = Math.min(Math.max(points[i + 1], 0), h * 0.97), rho = Math.hypot(points[i], points[i + 2]);
    const need = rho / Math.sqrt(1 - (y / h) ** 2);
    if (need > r) r = need;
  }
  return { r: Math.max(1, r) * PAD_R + MARGIN, h };
}

/** Le dôme d'un asset (un groupe) : { r, h } ou null. */
export const domeOfNode = (root) => (root ? fitDome(nodePoints(root)) : null);
