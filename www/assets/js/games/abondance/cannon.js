// Radar anti-missile nucléaire (sur le toit du centre de commandement et des tours d'influence) et petit canon low poly,
// gris métal. Formes et matières communes ; le radar tourne (rotation.y du groupe).

import * as THREE from 'three';

let shared = null;
function parts() {
  if (shared) return shared;
  shared = {
    base: new THREE.CylinderGeometry(0.55, 0.65, 0.35, 8).translate(0, 0.17, 0),
    body: new THREE.BoxGeometry(0.7, 0.45, 0.6).translate(0, 0.55, 0),
    barrel: new THREE.CylinderGeometry(0.14, 0.2, 1.4, 7).rotateZ(-Math.PI / 2 + 0.25).translate(0.65, 0.78, 0), // relevé, vers +x
    bracket: new THREE.BoxGeometry(0.75, 0.22, 0.7).translate(-0.4, 0.06, 0),                 // support contre le mur
    strut: new THREE.BoxGeometry(0.16, 0.7, 0.16).rotateZ(-0.75).translate(-0.45, -0.3, 0),   // jambe de force
    material: new THREE.MeshLambertMaterial({ color: '#3b3f45' }),
    accent: new THREE.MeshLambertMaterial({ color: '#5b6068' }),
  };
  return shared;
}

/**
 * Système anti-missile nucléaire : un radar (pied, parabole ouverte et inclinée) avec un petit missile dressé au creux
 * de la parabole. La pointe et les ailerons du missile sont à la couleur du joueur. La parabole tourne (rotation.y du groupe).
 */
let radarShared = null;
function radarParts() {
  if (radarShared) return radarShared;
  const dish = new THREE.SphereGeometry(0.78, 12, 5, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38); // calotte basse : une coupe
  radarShared = {
    foot: new THREE.CylinderGeometry(0.42, 0.55, 0.3, 8).translate(0, 0.15, 0),
    mast: new THREE.CylinderGeometry(0.1, 0.12, 0.55, 6).translate(0, 0.55, 0),
    dish: dish.translate(0, 0.78, 0),                                              // le fond de la coupe en 0
    rim: new THREE.TorusGeometry(0.72, 0.05, 4, 12).rotateX(Math.PI / 2).translate(0, 0.49, 0),
    body: new THREE.CylinderGeometry(0.15, 0.15, 1.0, 8).translate(0, 0.55, 0),
    tip: new THREE.ConeGeometry(0.15, 0.4, 8).translate(0, 1.25, 0),
    fins: (() => {
      const g = [];
      for (let k = 0; k < 3; k++) g.push(new THREE.BoxGeometry(0.05, 0.3, 0.24).translate(0, 0.2, 0.18).rotateY((k * Math.PI * 2) / 3));
      const pos = [];
      for (const f of g) { const n = f.toNonIndexed(); pos.push(...n.attributes.position.array); n.dispose(); f.dispose(); }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.computeVertexNormals();
      return out;
    })(),
    metal: new THREE.MeshLambertMaterial({ color: '#5b6068' }),
    dishMat: new THREE.MeshLambertMaterial({ color: '#c9ced4', side: THREE.DoubleSide }),
    white: new THREE.MeshLambertMaterial({ color: '#eef0f2' }),
  };
  return radarShared;
}

/**
 * Étape 221 : la « Protection anti-foudre » — plus de radar : une bulle flottant au-dessus du bâtiment : un rond vert fluo avec
 * un éclair blanc barré (étape 222). Dessinée une fois dans un canevas (pas
 * d'image à charger), toujours face à la caméra (sprite). `hex` : la couleur du joueur.
 */
const bubbleTextures = new Map();
function bubbleTexture(hex) {
  if (bubbleTextures.has(hex)) return bubbleTextures.get(hex);
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  // (étape 222 : un rond vert fluo, couleur uranium, et dedans un éclair blanc barré — c'est tout)
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 5, 0, Math.PI * 2);
  g.fillStyle = '#8cff32'; g.fill();
  g.lineWidth = 4; g.strokeStyle = '#3f8f12'; g.stroke(); // (rien d'autre : pas la couleur du joueur)
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(72, 18); g.lineTo(38, 70); g.lineTo(60, 70); g.lineTo(50, 110); g.lineTo(90, 52); g.lineTo(67, 52); g.lineTo(80, 18); g.closePath(); g.fill();
  g.lineCap = 'round';
  g.strokeStyle = '#3f8f12'; g.lineWidth = 17; // (un contour plus sombre : la barre se détache de l'éclair)
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 10;
  g.beginPath(); g.moveTo(30, 30); g.lineTo(98, 98); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  bubbleTextures.set(hex, tex);
  return tex;
}
/** La bulle anti-foudre (THREE.Group) ; garde le nom makeRadar pour les bâtiments qui l'appellent. */
export function makeRadar(hex = '#cc3333') {
  const g = new THREE.Group();
  const mat = new THREE.SpriteMaterial({ map: bubbleTexture(hex), depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.6, 2.6, 1);
  sprite.position.y = 1.9;
  sprite.renderOrder = 4;
  sprite.raycast = () => {}; // (ne gêne pas la sélection)
  g.add(sprite);
  g.userData.radar = true;
  g.userData.accent = mat;
  return g;
}
export function disposeRadar(g) { g?.userData.accent?.dispose(); }

/**
 * Un canon (THREE.Group) à poser sur un bâtiment. `wall` : accroché au flanc du bâtiment (un support le relie au mur, côté
 * -x local) ; le groupe se place alors tout contre le mur et tourne autour du bâtiment pour faire face à sa cible.
 */
export function makeCannon(wall = false) {
  const p = parts();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(p.base, p.accent), new THREE.Mesh(p.body, p.material), new THREE.Mesh(p.barrel, p.material));
  if (wall) g.add(new THREE.Mesh(p.bracket, p.accent), new THREE.Mesh(p.strut, p.accent));
  g.userData.cannon = true;
  return g;
}

/** Tourne le canon (posé au point `from` du monde) vers le point (x, z). */
export function aimCannon(g, fromX, fromZ, x, z) {
  g.rotation.y = -Math.atan2(z - fromZ, x - fromX);
}

export function disposeCannons() {
  if (radarShared) { for (const v of Object.values(radarShared)) v.dispose(); radarShared = null; }
  for (const t of bubbleTextures.values()) t.dispose();
  bubbleTextures.clear();
  if (!shared) return;
  for (const v of Object.values(shared)) v.dispose();
  shared = null;
}
