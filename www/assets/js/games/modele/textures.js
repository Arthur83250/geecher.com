// Texture procédurale (dessinée par le code au chargement : aucun fichier image à télécharger).
// Elle est "tuilable" : on la répète à l'infini sur le sol, sans couture visible,
// et rien n'y dépend des bords du terrain.

import * as THREE from 'three';

// ---------- Bruit périodique (se raccorde à lui-même, donc sans couture) ----------

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

function vnoise(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = smooth(x - x0), fy = smooth(y - y0);
  const xa = ((x0 % period) + period) % period, xb = (xa + 1) % period;
  const ya = ((y0 % period) + period) % period, yb = (ya + 1) % period;
  const a = hash2(xa, ya, seed), b = hash2(xb, ya, seed);
  const c = hash2(xa, yb, seed), d = hash2(xb, yb, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Bruit fractal périodique : u et v entre 0 et 1, `period` cellules sur la première octave. */
function fbm(u, v, period, octaves, seed) {
  let sum = 0, amp = 0.5, total = 0, p = period;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * p, v * p, p, seed + o * 17);
    total += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / total;
}

function finish(texture, anisotropy) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

// ---------- Herbe : dégradés de teinte (une tuile = MACRO_TILE mètres) ----------
// Multiplie la couleur de l'herbe : des zones plus claires, plus sombres, plus jaunes ou plus vertes,
// qui se fondent doucement l'une dans l'autre (aucune texture fine, aucun motif).

export const MACRO_TILE = 240;
export const MACRO_GAIN = 1.5; // le shader multiplie la valeur lue par ce nombre (la texture stocke 0..1)

export function makeMacroTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const a = fbm(u, v, 3, 5, 101) * 0.6 + fbm(u, v, 11, 3, 131) * 0.4;
      const b = fbm(u, v, 4, 4, 211) * 0.65 + fbm(u, v, 14, 3, 251) * 0.35;
      const bright = 0.7 + a * 0.7;          // clair / sombre
      const warm = (b - 0.5) * 1.1;            // vers le jaune (sec) ou vers le vert (riche)
      const i = (y * size + x) * 4;
      data[i] = Math.min(1, (bright + warm * 0.9) / MACRO_GAIN) * 255;
      data[i + 1] = Math.min(1, (bright + warm * 0.1) / MACRO_GAIN) * 255;
      data[i + 2] = Math.min(1, (bright - warm * 0.9) / MACRO_GAIN) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  return finish(texture, 1);
}
