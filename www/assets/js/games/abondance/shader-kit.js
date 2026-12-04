// Étape 598 : les OUTILS COMMUNS des matériaux — avant, recopiés dans chaque fichier (décor, casernes et tours, centres de
// commandement, exploitations, ordres des armées) :
//  - loadTexture : une image de /assets/img/abondance/, chargée une seule fois pour toute la page (ombres cuites, motifs) ;
//  - patchShader : le GLSL ajouté aux shaders de three.js (déclarations, sommets, couleur, émissif, éclairage), puis le
//    brouillard de guerre (un onBeforeCompile propre remplace celui de tous les matériaux : il faut le remettre) ;
//  - bakedAoPick : les OMBRES CUITES lues dans la bonne texture, quand un même matériau en a plusieurs (une par niveau du
//    bâtiment : l'attribut aoUv.z donne son numéro, 1 à n ; 0 : pas d'ombre cuite).

import * as THREE from 'three';
import { fowPatch } from './fog-of-war.js';

const DIR = '/assets/img/abondance/';
const textures = new Map();

/**
 * Une texture de /assets/img/abondance/<file> (« fx/cercle-marche.jpg »…), chargée une seule fois (même fichier, mêmes options :
 * la même texture). `srgb` : une couleur (sinon une donnée : ombres, relief) ; `flipY` : false pour les textures cuites des
 * assets glTF ; `repeat` : répétée ; `anisotropy` : netteté en biais.
 */
export function loadTexture(file, { srgb = false, flipY = false, repeat = false, anisotropy = 1 } = {}) {
  const key = `${file}|${srgb}|${flipY}|${repeat}|${anisotropy}`;
  let t = textures.get(key);
  if (!t) {
    t = new THREE.TextureLoader().load(DIR + file);
    t.flipY = flipY;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (anisotropy > 1) t.anisotropy = anisotropy;
    textures.set(key, t);
  }
  return t;
}

const after = (src, anchor, code) => (code ? src.replace(anchor, `${anchor}\n${code}`) : src);

/**
 * Ajoute du GLSL à un shader de three.js (dans un onBeforeCompile) :
 *  - `uniforms` : { nom: valeur } (chacun devient { value } ; un objet { value } déjà prêt — partagé entre matériaux — est gardé tel quel) ;
 *  - `vertexHead` / `fragmentHead` : déclarations (après #include <common>) ;
 *  - `vertexMain` : après #include <begin_vertex> ;
 *  - `color` : après #include <color_fragment> (diffuseColor) ; `emissive` : après #include <emissivemap_fragment>
 *    (totalEmissiveRadiance) ; `phong` : après #include <lights_phong_fragment> (material) ;
 *  - `fow` : remettre le brouillard de guerre (oui, par défaut).
 */
export function patchShader(sh, { uniforms = {}, vertexHead = '', vertexMain = '', fragmentHead = '', color = '', emissive = '', phong = '', fow = true } = {}) {
  for (const [k, v] of Object.entries(uniforms)) sh.uniforms[k] = v !== null && typeof v === 'object' && 'value' in v && !v.isTexture ? v : { value: v };
  sh.vertexShader = after(after(sh.vertexShader, '#include <common>', vertexHead), '#include <begin_vertex>', vertexMain);
  let f = after(sh.fragmentShader, '#include <common>', fragmentHead);
  f = after(f, '#include <emissivemap_fragment>', emissive);
  f = after(f, '#include <color_fragment>', color);
  f = after(f, '#include <lights_phong_fragment>', phong);
  sh.fragmentShader = f;
  if (fow) fowPatch(sh);
}

/**
 * GLSL : `float <out> = …;` — l'ombre cuite lue dans la texture n° vAoUv.z (`names[0]` pour 1, `names[1]` pour 2…). La varying
 * vAoUv (vec3) doit être déclarée.
 */
export function bakedAoPick(names, out = 'bkAo') {
  let expr = `texture2D(${names[0]}, vAoUv.xy).r`;
  for (let i = 1; i < names.length; i++) expr = `vAoUv.z > ${i + 0.5} ? texture2D(${names[i]}, vAoUv.xy).r : ${expr}`;
  return `float ${out} = ${expr};`;
}
/** Les déclarations des textures d'ombres cuites `names` (uniform sampler2D …;). */
export const samplers = (names) => names.map((n) => `uniform sampler2D ${n};`).join('\n');
