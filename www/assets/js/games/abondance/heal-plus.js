// Étape 449 : la RÉGÉNÉRATION de Valérion (« le Protecteur ») — pendant l'Abondance, au-dessus de ses bâtiments qui se
// régénèrent, de petits « + » verts apparaissent, s'envolent en ondulant et s'effacent (plusieurs à la fois sur chaque
// bâtiment). Des sprites (toujours face à la caméra), une seule texture partagée.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const RATE = 2.6;    // « + » par seconde et par bâtiment
const LIFE = 1.6;    // s
const RISE = 4.2;    // m

function plusTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.font = 'bold 56px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(8, 50, 14, 0.9)';
  g.strokeText('+', S / 2, S / 2 + 3);
  g.fillStyle = '#6dff7c';
  g.fillText('+', S / 2, S / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createHealPlus({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  group.name = 'heal-plus';
  scene.add(group);
  let tex = null, mat = null;
  const pool = []; // { sprite, life, x, z, y0, sway }
  const acc = new Map(); // clé du bâtiment -> fraction de « + » à émettre

  function spawn(s) {
    tex ??= plusTexture();
    mat ??= noFog(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    let p = pool.find((q) => q.life <= 0);
    if (!p) { p = { sprite: new THREE.Sprite(mat.clone()), life: 0 }; p.sprite.userData.noPick = true; group.add(p.sprite); pool.push(p); }
    const a = Math.random() * Math.PI * 2, d = Math.random() * s.r * 0.7;
    p.x = s.x + Math.cos(a) * d; p.z = s.z + Math.sin(a) * d;
    p.y0 = groundY + s.h * (0.55 + Math.random() * 0.4);
    p.sway = Math.random() * Math.PI * 2;
    p.life = LIFE;
    p.size = 0.9 + Math.random() * 0.6;
    p.sprite.visible = true;
  }

  return {
    /** list : [{ key, x, z, r, h }] — les bâtiments qui se régénèrent (visibles) ; dt : le pas (s). */
    update(list, dt) {
      const keys = new Set();
      for (const s of list) {
        keys.add(s.key);
        const n = (acc.get(s.key) ?? Math.random()) + RATE * dt;
        let k = Math.floor(n);
        acc.set(s.key, n - k);
        while (k-- > 0) spawn(s);
      }
      for (const k of acc.keys()) if (!keys.has(k)) acc.delete(k);
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) { p.sprite.visible = false; continue; }
        const u = 1 - p.life / LIFE;
        p.sprite.position.set(p.x + Math.sin(p.sway + u * 5) * 0.25, p.y0 + u * RISE, p.z);
        p.sprite.scale.setScalar(p.size * (0.7 + 0.5 * Math.min(1, u * 4)));
        p.sprite.material.opacity = Math.min(1, u * 6) * (1 - u) ** 0.8;
      }
    },
    dispose() { for (const p of pool) p.sprite.material.dispose(); mat?.dispose(); tex?.dispose(); scene.remove(group); },
  };
}
