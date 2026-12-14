// Étape 295 : une légère OMBRE DIFFUSE au sol sous chaque bâtiment (centre de commandement, tours, casernes, exploitations) —
// un disque à dégradé radial (sombre au centre, nul au bord), en transparence, posé juste au-dessus du sol. Il ne projette
// pas d'ombre (transparent), ne se sélectionne pas, et suit le bâtiment (enfant de son groupe).

import * as THREE from 'three';

const OPACITY = 0.38;   // noirceur au centre
const INNER = 0.5;      // jusqu'à 50 % du rayon : pleine ombre ; puis un fondu jusqu'au bord

let texture = null, material = null, geometry = null;

function blobTexture() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (let k = 0; k <= 10; k++) { // (un fondu doux : smoothstep entre INNER et le bord)
    const t = k / 10, d = INNER + (1 - INNER) * t, a = 1 - t * t * (3 - 2 * t);
    const v = Math.round(255 * a); // (alphaMap : la luminosité — canal vert — donne l'opacité)
    if (k === 0) grad.addColorStop(0, 'rgb(255,255,255)');
    grad.addColorStop(d, `rgb(${v},${v},${v})`);
  }
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Le matériau et la géométrie (un disque de rayon 1, à plat), partagés. */
export function blobParts() {
  if (!material) {
    texture = blobTexture();
    material = new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: texture, transparent: true, opacity: OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
  }
  return { material, geometry };
}

/** Une ombre de rayon r (m), à ajouter au groupe du bâtiment (posé au sol). */
export function makeBlob(r) {
  const { material: m, geometry: g } = blobParts();
  const mesh = new THREE.Mesh(g, m);
  mesh.scale.set(r, 1, r);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.userData.noPick = true;
  mesh.userData.blob = true;
  return mesh;
}
