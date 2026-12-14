// Sélection d'un élément (centre de commandement, exploitation, tour, mine, armée) : tout l'asset prend la couleur du
// joueur, un peu lumineuse, en semi-transparent (étape 86). Un disque plein à sa couleur est dessiné au sol (game.js).

import * as THREE from 'three';

export const HIGHLIGHT_OPACITY = 0.55;
const _hsl = {};

/** Version « flashy » d'une couleur : saturée au maximum et éclaircie. */
export function flashy(color, out = new THREE.Color()) {
  out.copy(color).getHSL(_hsl);
  return out.setHSL(_hsl.h, 1, 0.5); // saturée au maximum, ni pâle ni sombre
}

/**
 * Met en évidence (ou rend normales) des matières MeshLambertMaterial ; leur couleur d'origine est gardée de côté.
 * `color` : la couleur du joueur (tout l'asset la prend) ; sans elle, ses propres couleurs en plus vif.
 */
export function setHighlighted(materials, on, color = null) {
  for (const m of materials) {
    if (on === !!m.userData.hl) continue;
    if (on) {
      m.userData.hl = { color: m.color.clone(), emissive: m.emissive.clone() };
      if (color) m.color.set(color); else flashy(m.color, m.color);
      m.emissive.copy(m.color).multiplyScalar(0.25); // un peu lumineuse : ressort même à l'ombre
      m.transparent = true;
      m.opacity = HIGHLIGHT_OPACITY;
    } else {
      m.color.copy(m.userData.hl.color);
      m.emissive.copy(m.userData.hl.emissive);
      m.transparent = false;
      m.opacity = 1;
      delete m.userData.hl;
    }
    m.needsUpdate = true;
  }
}
