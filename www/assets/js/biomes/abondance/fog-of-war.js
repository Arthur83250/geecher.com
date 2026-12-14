// Brouillard de guerre (étape 82), côté navigateur : le dessin. Le serveur décide de ce que chacun reçoit (server/src/fog.js) ;
// ici, une texture couvre la carte (2 m par pixel) : rouge = vu maintenant, vert = déjà exploré. Tous les matériaux de la
// scène la lisent (en coordonnées du monde) : vu = couleurs normales ; déjà exploré = grisé ; jamais vu = grisé plus sombre.
import * as THREE from 'three';
import { fogGrid } from './zones.js';

const CELL = 2;    // m par pixel
const SOFT = 4;    // m : bord adouci de la vision
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;
/** Déclarations GLSL du brouillard (pour un ShaderMaterial : ajouter aussi FOW aux uniforms). */
export const FOW_PARS = 'uniform sampler2D fowMap;\nuniform vec4 fowBounds;\nuniform float fowBlack;\nvarying vec2 vFowXZ;\n'; // (étape 264 : fowBlack — Éclipse totale)
/** Grise la couleur `col` (vec3, modifiée) selon le brouillard en vFowXZ ; `weight` : force de l'effet (0 à 1). */
export const fowGlsl = (col, weight) => `{
    vec2 fowUv = (vFowXZ - fowBounds.xy) / fowBounds.zw;
    vec2 fowV = texture2D(fowMap, fowUv).rg;
    float fowL = dot(${col}, vec3(0.299, 0.587, 0.114));
    vec3 fowGrey = mix(${col}, vec3(fowL), mix(0.8, 0.5, fowV.g)) * mix(0.45, 0.74, fowV.g);
    ${col} = mix(${col}, mix(fowGrey, ${col}, fowV.r), ${weight});
    ${col} *= mix(1.0, smoothstep(0.0, 0.6, fowV.r), fowBlack * ${weight}); // (étape 264 : Éclipse totale — hors de la vue, tout est noir)
  }`;
export const FOW = { fowMap: { value: white }, fowBounds: { value: new THREE.Vector4(0, 0, 1, 1) }, fowBlack: { value: 0 } }; // (fowBlack : 0 à 1, Éclipse totale)

/**
 * Ajoute le brouillard à un shader standard (MeshBasic, Lambert, Standard, Points…). Appelé pour tous les matériaux (voir plus
 * bas) ; un matériau qui a déjà son propre onBeforeCompile l'appelle lui-même (island.js).
 */
export function fowPatch(shader) {
  if (!shader.vertexShader.includes('#include <begin_vertex>') || !shader.vertexShader.includes('#include <fog_vertex>') || !shader.fragmentShader.includes('#include <fog_fragment>')) return;
  if (shader.fragmentShader.includes('fowMap')) return;
  shader.uniforms.fowMap = FOW.fowMap;
  shader.uniforms.fowBounds = FOW.fowBounds;
  shader.uniforms.fowBlack = FOW.fowBlack;
  shader.vertexShader = 'varying vec2 vFowXZ;\n' + shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
  {
    vec4 fowP = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      fowP = instanceMatrix * fowP;
    #endif
    vFowXZ = (modelMatrix * fowP).xz;
  }`);
  shader.fragmentShader = FOW_PARS + shader.fragmentShader.replace('#include <fog_fragment>', fowGlsl('gl_FragColor.rgb', '1.0') + '\n  #include <fog_fragment>');
}
// Tous les matériaux sans onBeforeCompile propre reçoivent le brouillard (sans effet tant qu'il n'est pas activé : texture blanche)
// Un matériau marqué `userData.noFog` (ordres des armées : zone visée, parcours) reste au premier plan, sans brouillard.
THREE.Material.prototype.onBeforeCompile = function (shader) { if (!this.userData?.noFog) fowPatch(shader); };
THREE.Material.prototype.customProgramCacheKey = function () { return this.onBeforeCompile.toString() + (this.userData?.noFog ? '|nofog' : ''); };
/** Marque un matériau « sans brouillard » (à faire avant son premier rendu). */
export const noFog = (material) => { material.userData.noFog = true; return material; };

export function createFogOfWar() {
  const g = fogGrid(CELL);
  const { ox, oz, nx, nz } = g;
  const vis = new Float32Array(nx * nz);
  const explored = new Uint8Array(nx * nz);
  const data = new Uint8Array(nx * nz * 4);
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  let enabled = false;

  function upload() {
    for (let k = 0; k < nx * nz; k++) {
      data[k * 4] = enabled ? Math.round(vis[k] * 255) : 255;
      data[k * 4 + 1] = enabled ? explored[k] : 255;
      data[k * 4 + 3] = 255;
    }
    tex.needsUpdate = true;
  }

  return {
    /** Active ou coupe le brouillard (coupé : joueur éliminé, partie finie). */
    setEnabled(on) {
      if (on === enabled && FOW.fowMap.value === tex) return;
      enabled = !!on;
      FOW.fowMap.value = tex;
      FOW.fowBounds.value.set(ox, oz, nx * CELL, nz * CELL);
      upload();
    },
    isEnabled: () => enabled,
    /** Carte explorée envoyée par le serveur (reconnexion) : { ox, oz, nx, nz, cell, bits (base64, 1 bit par case) }. */
    setExplored(e) {
      if (!e?.bits) return;
      const bytes = Uint8Array.from(atob(e.bits), (c) => c.charCodeAt(0));
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const si = Math.floor((ox + (i + 0.5) * CELL - e.ox) / e.cell), sj = Math.floor((oz + (j + 0.5) * CELL - e.oz) / e.cell);
          if (si < 0 || sj < 0 || si >= e.nx || sj >= e.nz) continue;
          const k = sj * e.nx + si;
          if ((bytes[k >> 3] >> (k & 7)) & 1) explored[j * nx + i] = 255;
        }
      }
      upload();
    },
    /** Vision du joueur maintenant : [[x, z, rayon], ...] (zones.visionCircles). */
    update(circles) {
      if (!enabled) return;
      vis.fill(0);
      for (const [x, z, r] of circles) {
        const R = r + SOFT / 2;
        const i0 = Math.max(0, Math.floor((x - R - ox) / CELL)), i1 = Math.min(nx - 1, Math.ceil((x + R - ox) / CELL));
        const j0 = Math.max(0, Math.floor((z - R - oz) / CELL)), j1 = Math.min(nz - 1, Math.ceil((z + R - oz) / CELL));
        for (let j = j0; j <= j1; j++) {
          const dz = oz + (j + 0.5) * CELL - z;
          for (let i = i0; i <= i1; i++) {
            const dx = ox + (i + 0.5) * CELL - x;
            const v = Math.min(1, Math.max(0, (R - Math.sqrt(dx * dx + dz * dz)) / SOFT));
            const k = j * nx + i;
            if (v > vis[k]) vis[k] = v;
          }
        }
      }
      for (let k = 0; k < nx * nz; k++) { const e = Math.round(vis[k] * 255); if (e > explored[k]) explored[k] = e; }
      upload();
    },
    /** Le point (x, z) est-il vu maintenant ? (toujours, sans brouillard) */
    visibleAt(x, z) {
      if (!enabled) return true;
      const i = Math.floor((x - ox) / CELL), j = Math.floor((z - oz) / CELL);
      return i >= 0 && j >= 0 && i < nx && j < nz && vis[j * nx + i] > 0.3;
    },
    dispose() {
      FOW.fowMap.value = white;
      tex.dispose();
    },
  };
}
