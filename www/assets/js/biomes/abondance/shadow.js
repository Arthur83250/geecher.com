// Ombre portée du terrain sur l'eau : une image floue de la silhouette des terres, dessinée une seule fois,
// posée à plat juste au-dessus de la mer. Deux couches : une ombre large et douce, et une ombre serrée au pied
// de la falaise, pour bien détacher le terrain de l'océan. Aucun calcul pendant le jeu.

import * as THREE from 'three';
import * as GUERRE from './terrain.js'; // (étape 652 : ou une carte générée)
import { OCEAN_LEVEL } from './ocean.js';

const MARGIN = 40;       // mètres autour des terres (assez pour le flou)
const WIDTH_PX = 1024;
const OFFSET = [0.6, 1.6]; // décalage de l'ombre en mètres (x, z) : légèrement vers le bas de l'écran

export function createShadow(t = GUERRE) {
  const { allRings, landBounds } = t;
  const box = landBounds();
  const minX = box.minX - MARGIN, minZ = box.minZ - MARGIN;
  const W = box.maxX - box.minX + 2 * MARGIN;
  const H = box.maxZ - box.minZ + 2 * MARGIN;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX;
  canvas.height = Math.round((WIDTH_PX * H) / W);
  const ctx = canvas.getContext('2d');
  const pxPerM = canvas.width / W;

  /** Dessine l'ombre de la silhouette : la forme est tracée hors du cadre, seule son ombre entre dans l'image. */
  const layer = (blurMeters, alpha, grow) => {
    const far = canvas.width * 3; // décalage hors cadre
    ctx.save();
    ctx.shadowColor = `rgba(4, 22, 40, ${alpha})`;
    ctx.shadowBlur = blurMeters * pxPerM;
    ctx.shadowOffsetX = far + OFFSET[0] * pxPerM;
    ctx.shadowOffsetY = OFFSET[1] * pxPerM;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (const ring of allRings) {
      ring.forEach(([x, z], i) => {
        const px = (x - minX) * pxPerM - far, pz = (z - minZ) * pxPerM;
        if (i) ctx.lineTo(px, pz); else ctx.moveTo(px, pz);
      });
      ctx.closePath();
    }
    ctx.fill('evenodd');
    if (grow) { ctx.lineWidth = grow * pxPerM; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.stroke(); }
    ctx.restore();
  };
  layer(9, 0.42, 3);   // ombre large et douce
  layer(2.4, 0.5, 1);  // ombre serrée au pied de la falaise

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;

  const geometry = new THREE.PlaneGeometry(W, H);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(minX + W / 2, OCEAN_LEVEL + 0.03, minZ + H / 2);
  mesh.renderOrder = 1; // après l'océan
  mesh.name = 'island_shadow';

  return {
    mesh,
    dispose() { geometry.dispose(); material.dispose(); texture.dispose(); },
  };
}
