// Emplacements de départ (étape 104) : les 6 points de départ de la carte sont toujours visibles, pour tous les joueurs, même
// dans le brouillard de guerre — un cercle au sol avec un drapeau au centre. Le repère disparaît sous un centre de
// commandement connu (le sien, ou celui d'un adversaire découvert).
import * as THREE from 'three';
import { START_ANCHORS } from './zones.js';
import { noFog } from './fog-of-war.js';

const R = 10;     // m : rayon du cercle
const Y = 0.05;   // juste au-dessus du sol

/** Texture du symbole : un drapeau blanc (dessiné une fois, sur un canevas). */
function flagTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.fillRect(30, 8, 12, 108);                                 // mât
  g.beginPath(); g.moveTo(42, 10); g.lineTo(118, 36); g.lineTo(42, 64); g.closePath(); g.fill(); // fanion
  g.beginPath(); g.ellipse(36, 116, 26, 8, 0, 0, Math.PI * 2); g.fill(); // socle
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createStartSpots({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'start-spots';
  scene.add(group);
  const tex = flagTexture();
  const fillMat = noFog(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false }));
  const edgeMat = noFog(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
  const iconMat = noFog(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8, depthWrite: false }));
  const fillGeo = new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2);
  const edgeGeo = new THREE.RingGeometry(R - 0.45, R, 64).rotateX(-Math.PI / 2);
  const iconGeo = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const spots = START_ANCHORS.map(([x, z]) => {
    const g = new THREE.Group();
    const fill = new THREE.Mesh(fillGeo, fillMat), edge = new THREE.Mesh(edgeGeo, edgeMat), icon = new THREE.Mesh(iconGeo, iconMat);
    for (const m of [fill, edge, icon]) m.renderOrder = 1;
    icon.position.y = 0.01;
    g.add(fill, edge, icon);
    g.position.set(x, groundY + Y, z);
    group.add(g);
    return { x, z, g };
  });
  return {
    /** Centres de commandement connus ([[x, z], ...]) : pas de repère dessous. */
    setOccupied(list) {
      for (const s of spots) s.g.visible = !list.some((c) => Math.hypot(c[0] - s.x, c[1] - s.z) < 1);
    },
    dispose() {
      scene.remove(group);
      for (const o of [fillGeo, edgeGeo, iconGeo, fillMat, edgeMat, iconMat, tex]) o.dispose();
    },
  };
}
