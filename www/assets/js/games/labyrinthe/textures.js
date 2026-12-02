// Textures générées par code (aucun fichier image à héberger pour l'instant).
// Si le dessin n'est pas possible (pas de canvas), on renvoie null et le matériau garde sa couleur unie.

import * as THREE from 'three';

function canvasTexture(pixels, maxAnisotropy, draw) {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  draw(ctx, pixels);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

/** Mur en briques, une répétition par face de mur. */
export function makeWallTexture(maxAnisotropy = 1) {
  return canvasTexture(256, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#6f7c99';
    ctx.fillRect(0, 0, s, s);

    const rows = 6;
    const bricksPerRow = 3;
    const h = s / rows;
    const w = s / bricksPerRow;

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : w / 2;
      for (let b = -1; b <= bricksPerRow; b++) {
        const shade = 100 + Math.floor(Math.random() * 40);
        ctx.fillStyle = `rgb(${shade - 14}, ${shade}, ${shade + 28})`;
        ctx.fillRect(b * w + offset + 2, r * h + 2, w - 4, h - 4);
      }
    }

    // Grain
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.random() * 0.12})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });
}

/** Sol en dalles : la texture couvre 2 x 2 dalles, répétée une fois par case du labyrinthe. */
export function makeFloorTexture(maxAnisotropy = 1) {
  return canvasTexture(256, maxAnisotropy, (ctx, s) => {
    const tile = s / 2;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#2b3347' : '#262d3f';
        ctx.fillRect(x * tile, y * tile, tile, tile);
      }
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, s, s);
    ctx.beginPath();
    ctx.moveTo(tile, 0); ctx.lineTo(tile, s);
    ctx.moveTo(0, tile); ctx.lineTo(s, tile);
    ctx.stroke();

    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.random() * 0.04})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });
}
