// Les ressources de la carte : forêt, gisement de charbon, de pétrole, d'uranium, cristaux luminescents.
// Éléments neutres (couleurs naturelles, pas celles des joueurs), low poly, sans texture : les couleurs sont
// portées par les sommets. Chaque ressource occupe un disque de la taille d'une zone de joueur (rayon 4 m).
// Toutes les ressources d'un même type sont dessinées en UN SEUL appel (InstancedMesh) : 5 types, 5 à 7 objets au total.

import * as THREE from 'three';
import { flashy, HIGHLIGHT_OPACITY } from './highlight.js';
import { mulberry32 } from './terrain.js';
import { ZONE_RADIUS } from './zones.js';
import { makeExploitBuilders, SAWMILL_SMOKE } from './exploit-assets.js';
import { blobParts } from './building-blobs.js'; // (étape 295 : ombre diffuse sous les exploitations)
import { FOREST } from './forest-model.js'; // (étape 298 : la node forêt, d'après foret.glb)
import { COAL } from './coal-model.js'; // (étape 330 : la node charbon, d'après charbon.glb)
import { MINE, MINE_PIVOT, MINE_CHIMNEYS } from './mine-model.js';
import { PUMP, PUMP_PIVOT, PUMP_ANGLE, PUMP_ROD_LIFT, PUMP_HEIGHT } from './pump-model.js'; // (étape 347 : l'exploitation de pétrole, d'après exploitation-petrole.glb) // (étape 331 : l'exploitation de charbon, d'après exploitation-charbon.glb)
import { FOW, FOW_PARS, fowGlsl } from './fog-of-war.js';
import { loadTexture, patchShader } from './shader-kit.js'; // (étape 598 : textures et shaders, outils communs)
import { URANIUM, URANIUM_HEIGHT } from './uranium-model.js'; // (étape 356 : la node uranium, d'après uranium.glb)
import { NUCLEAR, NUCLEAR_HEIGHT, NUCLEAR_WATER } from './nuclear-model.js'; // (étape 356 : la centrale, d'après exploitation-uranium.glb)
import { EXPLOIT_ARMOR } from './armor-models.js';
import { CRYSTAL_NODE, CRYSTAL_NODE_HEIGHT, CRYSTAL_DRILL, CRYSTAL_DRILL_HEIGHT, CRYSTAL_DRILL_GEAR, CRYSTAL_DRILL_GLOW, CRYSTAL_DRILL_CRYSTAL, CRYSTAL_DRILL_CHIMNEYS } from './crystal-model.js'; // (étape 379 : les cristaux luminescents importés) // (étape 366 : le blindage des exploitations, d'après blindage-exploitation.glb)
import { OIL, OIL_PUDDLE, OIL_PUDDLE_R, OIL_HEIGHT } from './oil-model.js'; // (étape 349 : la node pétrole, d'après petrole.glb)
import { PLAYER_GLOW } from './player-glow.js';
import { samplePoints, fitDome } from './model-bounds.js'; // (étape 651 : la taille réelle de l'asset, pour le bouclier de Valérion)
import { SAWMILL, SAWMILL_PIVOT } from './sawmill-model.js'; // (étape 305 : la scierie, d'après exploitation-foret.glb)
import { PATTERN_HEAD, STEEL_SPEC, STEEL_SHINE, STEEL_DIFFUSE, STEEL_ENV } from './command-center.js';
import { BUILDING_YAW } from './zones.js';
/** Étape 306 : la scierie montre ses bannières (sa face +x) à la caméra, tournée de 20° comme le centre ; la roue à gauche. */
const SAWMILL_YAW = -Math.PI / 2 + BUILDING_YAW;
const CRYSTAL_YAW = BUILDING_YAW; // (étape 379 : la foreuse montre ses bannières — sa face +z — à la caméra)
const PUMP_YAW = -Math.PI / 2 + BUILDING_YAW; // (étape 347 : le balancier — le long de z dans l'asset — vu de profil par la caméra)
/** Étape 379 : le sommet des deux cheminées de la foreuse à cristaux (m, par rapport à son centre ; tournée de CRYSTAL_YAW) — leur fumée. */
export const CRYSTAL_SMOKE = CRYSTAL_DRILL_CHIMNEYS.map(({ x, y, z }) => ({ x: x * Math.cos(CRYSTAL_YAW) + z * Math.sin(CRYSTAL_YAW), y, z: -x * Math.sin(CRYSTAL_YAW) + z * Math.cos(CRYSTAL_YAW) }));
/** Étape 366 : la centrale montre ses bannières (la couleur du joueur) à la caméra — elles regardent vers -120° dans l'asset. */
const NUCLEAR_YAW = BUILDING_YAW + (120 * Math.PI) / 180;
const MINE_YAW = BUILDING_YAW; // (étape 331 : l'entrée de la mine — le côté +z de l'asset — face à la caméra, le rocher derrière)
const _qy = new THREE.Quaternion(), _qz = new THREE.Quaternion(), _zAxis = new THREE.Vector3(0, 0, 1), _yAxis = new THREE.Vector3(0, 1, 0), _xAxis = new THREE.Vector3(1, 0, 0);

/** Étape 305 : une géométrie de la scierie (body / accent / wheel) avec ses attributs : couleur, motif (kind), ombres cuites (aoUv). */
function sawmillGeometry(part, M = SAWMILL) { // (étape 331 : aussi la mine de charbon — MINE)
  const d = M[part], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(d.kind, 1));
  g.setAttribute('aoUv', new THREE.BufferAttribute(d.ao, 3));
  return g;
}
/**
 * Étape 305 : le matériau de la scierie — couleur par sommet, motif selon `kind` (1 : pierre grise, 2 : tuiles orangées, 3 : bois ;
 * les motifs de command-center.js, en mètres dans le repère de l'asset), puis les ombres cuites (texture déjà à 50 %, poids par sommet).
 * Étape 355 : Phong, sans reflet sauf sur les métaux — 5 : l'acier (reflet froid), 6 : le bronze (le reflet du bronze du centre
 * de commandement, #ffcf8a, brillance 60). Étape 356 : 7 — l'uranium, légèrement lumineux (URANIUM_GLOW).
 */
function sawmillMaterial(file) { // (étape 598 : le nom du fichier des ombres cuites, dans /assets/img/abondance/)
  const tex = loadTexture(file);
  const mat = metalPhong();
  mat.onBeforeCompile = (sh) => sawmillMaterial.onBefore(sh, tex);
  mat.customProgramCacheKey = () => 'sawmill';
  mat.userData.tex = tex;
  return mat;
}
/** Étape 355 : le matériau des exploitations importées — Phong, sans reflet (les métaux ont le leur, dans le shader). */
function metalPhong() {
  return new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x000000, shininess: 30 });
}
/**
 * Étape 367 : les ORNEMENTS des deux cheminées de la centrale (motif 9) — une texture en relief (centrale-ornements.jpg : moulures,
 * pétales de lotus, rinceau de roses en spirale) enroulée autour de chaque cheminée : l'angle autour de son axe, la hauteur. Les
 * axes des cheminées dans l'asset (m) ; tours de texture autour, hauteur d'une tuile.
 */
const ORN = { big: { x: -0.326, z: 1.055, rep: 6, h: 1.4 }, small: { x: 1.769, z: -0.921, rep: 4, h: 1.0 } };
let ornTex = null;
const ornTexture = () => {
  if (!ornTex) {
    ornTex = loadTexture('centrale-ornements.jpg', { repeat: true, anisotropy: 4 });
  }
  return ornTex;
};
const ORN_GLSL = `
uniform sampler2D ornTex;
vec3 ornTone(vec3 p) {
  vec2 dA = p.xz - vec2(${ORN.big.x.toFixed(3)}, ${ORN.big.z.toFixed(3)}), dB = p.xz - vec2(${ORN.small.x.toFixed(3)}, ${ORN.small.z.toFixed(3)});
  bool big = dot(dA, dA) < dot(dB, dB);
  vec2 d = big ? dA : dB;
  float a = atan(d.y, d.x) / 6.28318;
  vec2 uv = vec2(a * (big ? ${ORN.big.rep.toFixed(1)} : ${ORN.small.rep.toFixed(1)}), -p.y / (big ? ${ORN.big.h.toFixed(2)} : ${ORN.small.h.toFixed(2)}));
  // (dérivées prises sur une coordonnée continue : pas de ligne là où l'angle repasse de 1 à 0)
  vec2 uv2 = vec2(fract(a + 0.5) * (big ? ${ORN.big.rep.toFixed(1)} : ${ORN.small.rep.toFixed(1)}), uv.y);
  vec2 gx = dFdx(uv), gy = dFdy(uv), gx2 = dFdx(uv2), gy2 = dFdy(uv2);
  if (dot(gx2, gx2) + dot(gy2, gy2) < dot(gx, gx) + dot(gy, gy)) { gx = gx2; gy = gy2; }
  return vec3(textureGrad(ornTex, uv, gx, gy).r / 0.75);
}`;
/** (étape 347 : le corps du shader de la scierie, réutilisé par le chevalet de pompage) */
sawmillMaterial.onBefore = (sh, tex) => {
  {
    patchShader(sh, { // (étape 598 : shader-kit)
      uniforms: { bakedAo: tex, ornTex: ornTexture() }, // (étape 367 : les ornements des cheminées de la centrale)
      vertexHead: 'attribute float kind;\nattribute vec3 aoUv;\nvarying float vKind;\nvarying vec3 vAoUv;\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;',
      vertexMain: 'vKind = kind;\nvAoUv = aoUv;\nvLocalP = position;\nvLocalN = normal;',
      fragmentHead: `${PATTERN_HEAD}\n${ORN_GLSL}\nuniform sampler2D bakedAo;\nvarying float vKind;\nvarying vec3 vAoUv;`,
      color: `vec3 nn = normalize(vLocalN);
vec3 tone = vKind < 0.5 ? vec3(1.0) : vKind < 1.5 ? brickTone(vLocalP, nn) : vKind < 2.5 ? tileTone(vLocalP, nn) : vKind < 3.5 ? woodTone(vLocalP, nn) : vKind > 8.5 ? ornTone(vLocalP) : vKind > 7.5 ? brickTone(vLocalP * 2.2, nn) : vec3(1.0); // (étape 366 : 8 — la pierre en petites briques, la centrale ; étape 367 : 9 — les ornements des cheminées)
diffuseColor.rgb *= tone * mix(1.0, texture2D(bakedAo, vAoUv.xy).r, vAoUv.z);
if (vKind > 4.5 && vKind < 5.5) diffuseColor.rgb *= ${STEEL_DIFFUSE.toFixed(2)}; // (étape 358 : l'acier, assombri sous son reflet)`,
      phong: `if (vKind > 5.5 && vKind < 6.5) { material.specularColor = vec3(1.0, 0.624, 0.254); material.specularShininess = 60.0; } // bronze (#ffcf8a)
else if (vKind > 4.5) { material.specularColor = vec3(${STEEL_SPEC.toFixed(2)}, ${STEEL_SPEC.toFixed(2)}, ${(STEEL_SPEC * 1.08).toFixed(2)}); material.specularShininess = ${STEEL_SHINE.toFixed(1)}; } // acier (étape 358 : plus marqué)`,
      emissive: `if (vKind > 6.5 && vKind < 7.5) totalEmissiveRadiance += diffuseColor.rgb * ${URANIUM_GLOW.toFixed(2)}; // (étape 356 : l'uranium, vert et légèrement lumineux)
else if (vKind > 4.5 && vKind < 5.5) totalEmissiveRadiance += steelEnv(normal, vViewPosition) * ${STEEL_ENV.toFixed(2)}; // (étape 358 : le reflet de l'acier)`,
    });
  }
};

/**
 * Étape 298 : la node FORÊT (libre) vient de l'asset foret.glb, avec ses couleurs et ses ombres cuites (une texture d'occlusion
 * ambiante, déjà à 50 %). Géométrie et matériau à part : le matériau multiplie la couleur par la texture (attribut aoUv).
 */
function forestGeometry(M = FOREST) { // (étape 330 : aussi la node charbon — COAL)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(M.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(M.col, 3));
  g.setAttribute('aoUv', new THREE.BufferAttribute(M.uv, 2));
  return g;
}
/**
 * Étape 751 (Tourelle shoot) : une node FORÊT seule (l'asset importé, ses ombres cuites), posée en (0, 0, 0). Matériau partagé ;
 * à libérer avec geometry.dispose().
 */
let soloForestMat = null;
export function forestMesh() {
  return new THREE.Mesh(forestGeometry(FOREST), soloForestMat ??= bakedMaterial('foret-ao.jpg'));
}
/** Étape 356 : intensité de la lueur de l'uranium (part de sa couleur ajoutée en émissif). */
const URANIUM_GLOW = 0.55;
function bakedMaterial(file, glow = false) { // (étape 356 : glow — l'attribut `glow` par sommet rend ces sommets légèrement lumineux ; étape 598 : le nom du fichier)
  const tex = loadTexture(file);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => patchShader(sh, {
    uniforms: { bakedAo: tex },
    vertexHead: `attribute vec2 aoUv;\nvarying vec2 vAoUv;${glow ? '\nattribute float glow;\nvarying float vGlow;' : ''}`,
    vertexMain: `vAoUv = aoUv;${glow ? '\nvGlow = glow;' : ''}`,
    fragmentHead: `uniform sampler2D bakedAo;\nvarying vec2 vAoUv;${glow ? '\nvarying float vGlow;' : ''}`,
    color: 'diffuseColor.rgb *= texture2D(bakedAo, vAoUv).r;',
    emissive: glow ? `totalEmissiveRadiance += diffuseColor.rgb * vGlow * ${URANIUM_GLOW.toFixed(2)};` : '',
  });
  mat.customProgramCacheKey = () => `baked-${file}${glow ? '-glow' : ''}`;
  mat.userData.tex = tex;
  return mat;
}
/**
 * Étape 349 : la FLAQUE DE PÉTROLE des nodes pétrole — le shader de l'eau calme des lacs (ocean.js), en noir : de lentes
 * ondulations, le ciel qui s'y reflète à peine, des éclats de soleil, de fins reflets qui serpentent (irisés, comme un film de
 * pétrole), une ligne brillante contre la berge. Et 3 bulles par flaque qui gonflent puis éclatent (un anneau s'élargit), chacune à
 * son rythme : tout est calculé dans le shader (chaque flaque a les siennes, d'après sa position).
 */
/**
 * Étape 356 : l'EAU DU CANAL de la centrale — le shader de l'eau calme des lacs (ocean.js) : turquoise près des berges, plus
 * profonde au milieu, de lentes ondulations, le ciel qui s'y reflète, des éclats de soleil, de fins reflets qui serpentent et une
 * ligne claire qui ondule contre chaque berge. Le canal est un anneau (NUCLEAR_WATER.rIn à rOut m du centre). Pendant
 * l'Obscurité (uDark), les couleurs violettes des lacs.
 */
/**
 * Étape 379 : la LUMIÈRE VIOLETTE de la foreuse à cristaux — un cône lumineux (additif, sans éclairage) qui monte du socle vers le
 * cristal flottant : vif en bas, il s'efface vers le haut et sur ses bords, et pulse doucement (chaque foreuse à son rythme).
 */
function crystalGlowMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying float vSeed;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        mat4 m = modelMatrix * instanceMatrix;
        vSeed = dot((m * vec4(0.0, 0.0, 0.0, 1.0)).xz, vec2(0.13, 0.07));
        vec4 w = m * vec4(position, 1.0);
        vN = normalize(mat3(m) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(vN, vV)), 0.8);
        float pulse = 0.75 + 0.25 * sin(uTime * 2.3 + vSeed * 6.0);
        float a = pow(1.0 - vUv.y, 1.6) * edge * pulse;
        gl_FragColor = vec4(vec3(0.72, 0.32, 1.0) * a * 1.3, a);
      }`,
  });
}
function poolWaterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uDark: { value: 0 }, ...FOW },
    vertexShader: `
      varying vec2 vXZ;
      varying vec2 vLocal;
      varying vec2 vFowXZ;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vXZ = w.xz; vFowXZ = w.xz; vLocal = position.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uDark;
      varying vec2 vXZ;
      varying vec2 vLocal;
      ${FOW_PARS}
      float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.03 + 11.7) * 0.3 + vn(p * 4.1 + 3.1) * 0.15; }
      void main() {
        vec2 p = vXZ * 3.0; // (les ondes du lac, plus serrées : le canal est étroit)
        float t = uTime;
        float r = length(vLocal);
        float shore = min(r - ${NUCLEAR_WATER.rIn.toFixed(3)}, ${NUCLEAR_WATER.rOut.toFixed(3)} - r) * 12.0; // (m jusqu'à la berge, à l'échelle des lacs)
        vec3 teal = mix(vec3(0.0103, 0.2961, 0.3801), vec3(0.6308, 0.1980, 1.0), uDark); // (#1b94a6 ; Obscurité : #d07cff)
        vec3 deep = mix(vec3(0.0060, 0.1144, 0.2232), vec3(0.1946, 0.0242, 0.5520), uDark); // (#0c5f82 ; #7a2cc4)
        vec3 night = mix(vec3(0.0030, 0.0497, 0.1334), vec3(0.0666, 0.0070, 0.2542), uDark); // (#093f66 ; #4a148a)
        vec3 sunDir = normalize(vec3(-0.45, 0.8, 0.55));
        float a = p.x * 0.11 + p.y * 0.07 + t * 0.22;
        float b = p.x * -0.06 + p.y * 0.13 - t * 0.17;
        float c = fbm(p * 0.09 + vec2(t * 0.025, -t * 0.02));
        vec2 slope = vec2(cos(a) * 0.11 - cos(b) * 0.06, cos(a) * 0.07 + cos(b) * 0.13) * 0.06 + (c - 0.5) * 0.03;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        float depthL = smoothstep(0.5, 3.0, shore);
        vec3 col = mix(mix(teal, deep, 0.55), mix(deep, night, 0.75), depthL);
        col *= 0.9 + 0.14 * dot(n, sunDir);
        col = mix(col, mix(teal, vec3(0.8, 0.92, 1.0), 0.4), 0.04 + 0.1 * smoothstep(0.5, 0.85, c)); // le ciel
        col += pow(max(dot(reflect(-sunDir, n), vec3(0.0, 1.0, 0.0)), 0.0), 220.0) * 0.35; // éclats de soleil
        float rr = vn(p * 0.42 + vec2(t * 0.06, t * -0.045)) + vn(p * 0.9 - vec2(t * 0.05, -t * 0.07)) * 0.5;
        float glow = smoothstep(0.0, 0.025, abs(fract(rr * 2.2) - 0.5) - 0.47);
        col = mix(col, vec3(0.8, 0.93, 1.0), glow * 0.13 * smoothstep(0.5, 2.0, shore)); // l'eau qui miroite
        float lap = 0.55 + 0.45 * sin(t * 0.9 + fbm(p * 0.2) * 6.0);
        col = mix(col, vec3(0.86, 0.95, 0.96), (1.0 - smoothstep(0.15, 0.6 + lap * 0.4, shore)) * 0.55); // la berge
        ${fowGlsl('col', '1.0')}
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
function oilPuddleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, ...FOW },
    vertexShader: `
      attribute vec2 aoUv;
      varying vec2 vXZ;
      varying vec2 vLocal;
      varying vec2 vSeed;
      varying vec2 vAoUv;
      varying vec2 vFowXZ;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vXZ = w.xz; vFowXZ = w.xz; vLocal = position.xz; vAoUv = aoUv;
        vSeed = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vXZ;
      varying vec2 vLocal;
      varying vec2 vSeed;
      varying vec2 vAoUv;
      ${FOW_PARS}
      float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.03 + 11.7) * 0.3 + vn(p * 4.1 + 3.1) * 0.15; }
      void main() {
        vec2 p = vXZ * 2.2; // (les ondes du lac, plus serrées : la flaque est petite)
        float t = uTime;
        float shore = (${OIL_PUDDLE_R.toFixed(3)} - length(vLocal)) * 2.2;
        vec3 sunDir = normalize(vec3(-0.45, 0.8, 0.55));
        // ----- l'eau calme du lac, en noir -----
        float a = p.x * 0.11 + p.y * 0.07 + t * 0.22;
        float b = p.x * -0.06 + p.y * 0.13 - t * 0.17;
        float c = fbm(p * 0.09 + vec2(t * 0.025, -t * 0.02));
        vec2 slope = vec2(cos(a) * 0.11 - cos(b) * 0.06, cos(a) * 0.07 + cos(b) * 0.13) * 0.06 + (c - 0.5) * 0.03;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 col = mix(vec3(0.02, 0.015, 0.011), vec3(0.004, 0.004, 0.006), smoothstep(0.2, 2.2, shore)); // (brunâtre au bord, noir au centre)
        col *= 0.9 + 0.14 * dot(n, sunDir);
        col = mix(col, vec3(0.3, 0.36, 0.45), 0.03 + 0.07 * smoothstep(0.5, 0.85, c)); // le ciel, à peine
        col += pow(max(dot(reflect(-sunDir, n), vec3(0.0, 1.0, 0.0)), 0.0), 220.0) * 0.5; // éclats de soleil
        float rr = vn(p * 0.2 + vec2(t * 0.06, t * -0.045)) + vn(p * 0.45 - vec2(t * 0.05, -t * 0.07)) * 0.5;
        float glow = smoothstep(0.0, 0.02, abs(fract(rr * 1.6) - 0.5) - 0.475);
        vec3 iris = 0.5 + 0.5 * cos(6.2832 * (rr * 1.3 + vec3(0.0, 0.33, 0.67))); // (le film irisé du pétrole)
        col = mix(col, mix(vec3(0.5, 0.55, 0.65), iris, 0.5), glow * 0.09 * smoothstep(0.5, 2.0, shore));
        float lap = 0.55 + 0.45 * sin(t * 0.9 + fbm(p * 0.2) * 6.0);
        col = mix(col, vec3(0.12, 0.1, 0.085), (1.0 - smoothstep(0.05, 0.35 + lap * 0.25, shore)) * 0.55); // la berge mouillée qui luit
        // ----- 3 bulles : elles gonflent, puis éclatent (un anneau qui s'élargit et s'efface) -----
        for (int k = 0; k < 3; k++) {
          float fk = float(k);
          float per = 3.4 + fk * 1.3;
          float tt = t / per + hsh(vSeed + fk * 7.3);
          float cyc = floor(tt), ph = fract(tt);
          vec2 ctr = (vec2(hsh(vSeed + vec2(cyc, fk)), hsh(vSeed + vec2(fk, cyc) + 3.1)) - 0.5) * ${(OIL_PUDDLE_R * 1.1).toFixed(2)};
          float rb = 0.22 + 0.18 * hsh(vSeed + vec2(cyc * 1.7, fk + 9.0));
          vec2 d = vLocal - ctr;
          float dl = length(d);
          if (ph < 0.72) { // le dôme gonfle
            float r = rb * pow(smoothstep(0.0, 0.72, ph), 0.6);
            if (dl < r && r > 0.01) {
              float h = sqrt(1.0 - (dl * dl) / (r * r));
              vec3 bn = normalize(vec3(d.x / r, h, d.y / r));
              vec3 bc = vec3(0.012, 0.011, 0.014) * (0.7 + 0.5 * max(dot(bn, sunDir), 0.0));
              bc += pow(max(dot(reflect(-sunDir, bn), normalize(vec3(0.0, 1.0, 0.6))), 0.0), 40.0) * 0.55; // son reflet
              bc += (0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67)))) * pow(1.0 - h, 3.0) * 0.12; // bord irisé
              col = mix(col, bc, smoothstep(r, r * 0.85, dl));
            }
          } else if (ph < 0.95) { // pop : un anneau qui s'élargit
            float q = (ph - 0.72) / 0.23;
            float rr2 = rb * (1.0 + q * 2.6);
            float ring = smoothstep(0.05, 0.0, abs(dl - rr2)) * (1.0 - q);
            col += vec3(0.16, 0.17, 0.2) * ring * 0.7;
          }
        }
        ${fowGlsl('col', '1.0')}
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
export { SAWMILL_SMOKE };
/**
 * Étape 357 : la FUMÉE de la centrale importée — ses deux tours fument, comme une centrale nucléaire (fumée modérée) : le sommet
 * de chaque tour (m, par rapport au centre de la ressource ; la centrale n'est pas tournée), débit (bouffées / s) et taille.
 */
export const NUCLEAR_SMOKE = [
  { x: -0.326, y: 4.11, z: 1.055, rate: 2.5, scale: 0.8 }, // la grande tour
  { x: 1.769, y: 2.43, z: -0.921, rate: 1.5, scale: 0.6 }, // la petite
].map((c) => { // (étape 366 : tournées avec la centrale — NUCLEAR_YAW)
  const k = Math.cos(BUILDING_YAW + (120 * Math.PI) / 180), s = Math.sin(BUILDING_YAW + (120 * Math.PI) / 180);
  return { ...c, x: c.x * k + c.z * s, z: -c.x * s + c.z * k };
});
/** Étape 332 : le haut des 3 cheminées de la mine de charbon, autour de son centre (déjà tournées comme la mine) — la fumée en sort. */
export const MINE_SMOKE = MINE_CHIMNEYS.map(({ x, y, z }) => ({ x: x * Math.cos(MINE_YAW) + z * Math.sin(MINE_YAW), y, z: -x * Math.sin(MINE_YAW) + z * Math.cos(MINE_YAW) }));

const R = ZONE_RADIUS;
const Y_FLAT = 0.04; // disques posés sur le sol (au-dessus de y = 0, sans scintillement)
const PARTICLES_DEFAULT = 22; // copeaux par forêt exploitée (étape 379 : par défaut — voir PARTICLE_COUNT)
const PARTICLE_COUNT = { crystalDrill: 64 }; // (étape 379 : la foreuse à cristaux, plus puissante)
const PALETTE = ['#ff4fd8', '#5b5bff', '#1fc7b8', '#ffc928']; // les couleurs du site, comme les "Éclats"

export const RESOURCE_TYPES = ['forest', 'forestCut', 'coal', 'coalMine', 'oil', 'oilPump', 'uranium', 'nuclearPlant', 'crystal', 'bones', 'crystalDrill']; // (étape 269 : crystalDrill — l'exploitation des cristaux luminescents, à la fin : les autres gardent leur tirage) // (étape 262 : bones — une ressource libre pendant l'Obscurité) // forestCut / coalMine / oilPump : exploitées
/** Asset d'une ressource EXPLOITÉE (il remplace celui de la node, à la couleur de l'exploitant). */
const EXPLOITED = { forest: 'forestCut', coal: 'coalMine', oil: 'oilPump', uranium: 'nuclearPlant', crystal: 'crystalDrill' };
const EXPLOITED_HEIGHT = { forestCut: 3.6, coalMine: 4.3, oilPump: PUMP_HEIGHT, nuclearPlant: NUCLEAR_HEIGHT, crystalDrill: CRYSTAL_DRILL_HEIGHT }; // (étape 379 : la foreuse importée) // hauteur du collider de survol (étape 356 : la centrale importée)
/** Nom affiché au survol d'une ressource exploitée. */
export { EXPLOITED_NAME } from './reglages.js'; // (les noms sont dans reglages.js)
import { RESOURCE_NAMES } from './reglages.js';
/** Hauteur du sommet de la cheminée d'une centrale nucléaire (la fumée en sort). */
export const NUCLEAR_TOP = NUCLEAR_SMOKE[0].y; // (étape 357 : le sommet de la grande tour)

/** Nom affiché au survol, et hauteur (m) à laquelle placer l'étiquette. */
export const RESOURCE_INFO = {
  forest: { name: RESOURCE_NAMES.forest, height: 4.4 },
  coal: { name: RESOURCE_NAMES.coal, height: 1.8 },
  oil: { name: RESOURCE_NAMES.oil, height: Math.max(1.2, OIL_HEIGHT) },
  uranium: { name: RESOURCE_NAMES.uranium, height: Math.max(1.8, URANIUM_HEIGHT) }, // (étape 356 : la node importée)
  crystal: { name: RESOURCE_NAMES.crystal, height: CRYSTAL_NODE_HEIGHT }, // (étape 379 : la node importée)
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _qj = new THREE.Quaternion(), _ej = new THREE.Euler(); // (étape 265 : un gisement qui tremble)
const _s = new THREE.Vector3();
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();

/** Une forme low poly colorée (normales plates), déjà placée. `lift` : décalage avant rotation (pivot au pied). */
function part(geometry, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, lift = 0 } = {}) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  if (geo !== geometry) geometry.dispose();
  geo.deleteAttribute('uv');
  geo.translate(0, lift, 0);
  geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
  geo.computeVertexNormals(); // sommets non partagés : chaque face a sa normale (aspect facetté)
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const g of parts) {
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    col.push(...g.attributes.color.array);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/**
 * Étape 214 : les exploitations gardent leurs couleurs naturelles (pierre, bois, acier, béton) ; seules quelques pièces —
 * marquées par accent() — prennent la couleur du joueur, pour la rappeler par touches.
 */
const accent = (geo) => { geo.userData.accent = true; return geo; };
/**
 * Étape 269 : une pièce LUMINEUSE (cristaux, lueurs, runes) — dessinée sans éclairage, elle brille même dans l'Obscurité. Ses
 * facettes gardent un relief : chaque face reçoit une teinte selon son orientation (une lumière « peinte »).
 */
const L_DIR = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
function lit(geo, flat = false) {
  geo.userData.lit = true;
  if (flat) return geo;
  const pos = geo.attributes.position, col = geo.attributes.color;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let f = 0; f < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f); b.fromBufferAttribute(pos, f + 1); c.fromBufferAttribute(pos, f + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const k = 0.62 + 0.5 * Math.max(0, n.dot(L_DIR)) + 0.08 * n.y;
    for (let v = f; v < f + 3; v++) col.setXYZ(v, Math.min(1, col.getX(v) * k), Math.min(1, col.getY(v) * k), Math.min(1, col.getZ(v) * k));
  }
  return geo;
}
/** Sépare les pièces : sol (non sélectionnable), corps (couleurs naturelles), touches (teintées à la couleur du joueur). */
function splitParts(parts) {
  const ground = [], body = [], acc = [], glow = [];
  for (const g of parts) (g.userData.lit ? glow : g.userData.ground ? ground : g.userData.accent ? acc : body).push(g);
  const out = { ground: ground.length ? merge(ground) : null, body: merge(body), accent: acc.length ? merge(acc) : null, lit: glow.length ? merge(glow) : null };
  if (out.accent) toneMap(out.accent);
  return out;
}
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** Disque posé au sol qui matérialise l'emprise de la ressource. */
const ground = (hex, radius = R - 0.3, sides = 12) => { const g = part(new THREE.CircleGeometry(radius, sides), hex, { rx: -Math.PI / 2, y: Y_FLAT }); g.userData.ground = true; return g; };

/** Points répartis au hasard dans un disque, à distance minimale les uns des autres (tirage déterministe). */
function scatter(rng, count, radius, minDist) {
  const pts = [];
  for (let tries = 0; pts.length < count && tries < 400; tries++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * radius;
    const p = [Math.cos(a) * d, Math.sin(a) * d];
    if (pts.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= minDist)) pts.push(p);
  }
  return pts;
}

/** Cristal : prisme à 6 pans terminé en pointe, pivot au pied, incliné vers l'extérieur. */
function crystal(color, w, h, x, z, lean, rng) {
  const a = Math.atan2(z, x);
  const t = { x, z, rx: Math.sin(a) * lean, rz: -Math.cos(a) * lean, ry: rng() * 6 };
  return [
    part(new THREE.CylinderGeometry(w, w * 1.05, h * 0.62, 6), color, { ...t, lift: h * 0.31 }),
    part(new THREE.ConeGeometry(w, h * 0.38, 6), shade(color, 1.12), { ...t, lift: h * 0.62 + h * 0.19 }),
  ];
}

const BUILDERS = {
  forest(rng, cut = false) {
    const parts = [ground(cut ? '#52763a' : '#3f7a35')];
    const pile = [-0.3, 0.5]; // emplacement de la pile de bois (forêt exploitée)
    let n = 0;
    for (const [x, z] of scatter(rng, 10, 3.0, 1.15)) {
      const h = 1.9 + rng() * 1.5, k = 0.8 + rng() * 0.4;
      const green = pick(rng, ['#2f7d3a', '#3c9448', '#27693a']);
      const ry1 = rng() * 6, ry2 = rng() * 6;
      n++;
      if (cut) {
        if (Math.hypot(x - pile[0], z - pile[1]) < 1.9) continue; // coupé pour faire place à la pile
        if (n % 2 === 0) { // souche : il ne reste que le tronc, sectionné
          parts.push(
            part(new THREE.CylinderGeometry(0.14, 0.19, 0.42, 6), '#6b4a2b', { x, z, y: 0.21 }),
            part(new THREE.CircleGeometry(0.14, 6), '#d2ae72', { x, z, y: 0.43, rx: -Math.PI / 2 }),
          );
          continue;
        }
      }
      parts.push(
        part(new THREE.CylinderGeometry(0.12, 0.17, 0.7, 5), '#6b4a2b', { x, z, y: 0.35 }),
        part(new THREE.ConeGeometry(0.95 * k, h * 0.62, 6), green, { x, z, y: 0.55 + h * 0.31, ry: ry1 }),
        part(new THREE.ConeGeometry(0.7 * k, h * 0.5, 6), shade(green, 1.12), { x, z, y: 0.55 + h * 0.62 + h * 0.2, ry: ry2 }),
      );
    }
    if (cut) {
      parts.push(part(new THREE.CircleGeometry(1.3, 9), '#a98557', { rx: -Math.PI / 2, x: pile[0], z: pile[1], y: Y_FLAT + 0.02 })); // sciure
      // pile de bûches : 3 + 2 + 1, avec les sections claires aux deux bouts
      const logs = [[-0.36, 0.17], [0, 0.17], [0.36, 0.17], [-0.18, 0.47], [0.18, 0.47], [0, 0.77]];
      for (const [lz, ly] of logs) {
        const base = { x: pile[0], z: pile[1] + lz, y: ly, ry: 0.25 };
        parts.push(accent(part(new THREE.CylinderGeometry(0.17, 0.17, 1.5, 6), '#c9c9c9', { ...base, rz: Math.PI / 2 }))); // (étape 214 : les bûches, à la couleur du joueur)
        for (const side of [-1, 1]) {
          const cap = part(new THREE.CircleGeometry(0.15, 6), '#d9b878', { rx: 0, ry: side * Math.PI / 2, x: side * 0.76, y: 0, z: 0 });
          cap.rotateY(0.25);
          cap.translate(pile[0] + 0, ly, pile[1] + lz);
          parts.push(cap);
        }
      }
    }
    return { parts };
  },

  coal(rng) {
    const parts = [ground('#45454e', R - 0.3, 10)];
    for (const [x, z] of scatter(rng, 9, 2.7, 1.1)) {
      const s = 0.55 + rng() * 0.65;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#1b1b1f', '#26262b', '#34343b', '#4a4d57']),
        { x, z, y: s * 0.4, sy: 0.75, rx: rng() * 3, ry: rng() * 6, rz: rng() * 3 }));
    }
    return { parts };
  },

  oil(rng) {
    const parts = [
      ground('#4a3a2c', R - 0.2, 12), // berge de terre brune
      part(new THREE.CircleGeometry(R - 1.0, 14), '#08080f', { rx: -Math.PI / 2, y: Y_FLAT + 0.03 }), // nappe noire
      part(new THREE.CircleGeometry(1.1, 8), '#1d1d28', { rx: -Math.PI / 2, x: -0.9, z: -0.6, y: Y_FLAT + 0.05 }), // reflets
      part(new THREE.CircleGeometry(0.7, 7), '#1d1d28', { rx: -Math.PI / 2, x: 1.2, z: 0.9, y: Y_FLAT + 0.05 }),
    ];
    for (let i = 0; i < 11; i++) { // pierres sombres tout autour
      const a = (i / 11) * Math.PI * 2 + rng() * 0.3, d = R - 0.7 + rng() * 0.3, s = 0.28 + rng() * 0.22;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#3b2f26', '#2a221c', '#554536']), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: s * 0.4, ry: rng() * 6 }));
    }
    for (const [x, z, s] of [[-0.5, 0.4, 0.55], [0.9, -0.5, 0.4]]) { // bulles de goudron
      parts.push(part(new THREE.SphereGeometry(s, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#14141b', { x, z, y: Y_FLAT + 0.05 }));
    }
    return { parts };
  },

  uranium(rng) {
    const parts = [ground('#7be83a')]; // sol vert vif, comme les cristaux : effet radioactif
    for (const [x, z] of scatter(rng, 6, 2.9, 1.5)) {
      const s = 0.5 + rng() * 0.5;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, ['#8fe85a', '#6fd63c', '#a6f26e']), { x, z, y: s * 0.35, sy: 0.7, ry: rng() * 6 }));
    }
    for (const [x, z] of scatter(rng, 7, 2.5, 0.8)) {
      parts.push(...crystal(pick(rng, ['#8cff32', '#b6ff5e', '#5be01f']), 0.2 + rng() * 0.13, 0.9 + rng() * 1.5, x, z, 0.15 + rng() * 0.3, rng));
    }
    return { parts, halo: '#8cff32', glow: 0.85 };
  },

  // (Étape 269 : les cristaux luminescents — CRYSTAL_BUILDERS, plus bas)
};

/**
 * Étape 262 : pendant l'Obscurité, chaque ressource libre devient un tas d'os — fémurs, côtes, crânes — sur une terre morte
 * violacée, avec une faible lueur violette.
 */
BUILDERS.bones = function bones(rng) {
  const BONE = ['#e8e0cc', '#d8ceb6', '#c9bd9f', '#efe8d6'];
  const parts = [ground('#2e2533', R - 0.3, 12)];
  const bone = (x, z, len, ry, tilt = 0) => { // un os long : la tige et ses deux têtes
    const c = pick(rng, BONE), y = 0.16;
    parts.push(part(new THREE.CylinderGeometry(0.07, 0.07, len, 5), c, { x, z, y, rz: Math.PI / 2, ry, rx: tilt }));
    for (const s of [-1, 1]) parts.push(part(new THREE.IcosahedronGeometry(0.13, 0), c, { x: x + Math.cos(ry) * s * len / 2, z: z - Math.sin(ry) * s * len / 2, y }));
  };
  const skull = (x, z, k, ry) => { // un crâne : la boîte crânienne, la mâchoire, deux orbites noires
    const c = pick(rng, BONE);
    parts.push(part(new THREE.IcosahedronGeometry(0.42 * k, 1), c, { x, z, y: 0.42 * k, sy: 0.92, ry }));
    parts.push(part(new THREE.BoxGeometry(0.42 * k, 0.2 * k, 0.32 * k), c, { x: x + Math.sin(ry) * 0.18 * k, z: z + Math.cos(ry) * 0.18 * k, y: 0.16 * k, ry }));
    for (const s of [-1, 1]) {
      const ex = Math.cos(ry) * s * 0.15 * k + Math.sin(ry) * 0.33 * k, ez = -Math.sin(ry) * s * 0.15 * k + Math.cos(ry) * 0.33 * k;
      parts.push(part(new THREE.IcosahedronGeometry(0.11 * k, 0), '#141018', { x: x + ex, z: z + ez, y: 0.46 * k }));
    }
  };
  // le tas central : des os entassés, un gros crâne au sommet
  for (let i = 0; i < 14; i++) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 1.4; bone(Math.cos(a) * d, Math.sin(a) * d, 0.9 + rng() * 0.7, rng() * 6, (rng() - 0.5) * 0.5); }
  parts.push(part(new THREE.IcosahedronGeometry(1.05, 0), '#3b3140', { y: 0.2, sy: 0.45 })); // la terre du tas
  skull(0, 0, 1.5, rng() * 6);
  for (const [x, z] of scatter(rng, 6, 2.9, 1.1)) { if (Math.hypot(x, z) < 1.3) continue; skull(x, z, 0.75 + rng() * 0.35, rng() * 6); }
  for (const [x, z] of scatter(rng, 9, 3.1, 0.7)) bone(x, z, 0.7 + rng() * 0.6, rng() * 6);
  for (let i = 0; i < 3; i++) { // une cage thoracique à demi enterrée
    const a = rng() * Math.PI * 2, d = 2.0 + rng() * 0.8, cx = Math.cos(a) * d, cz = Math.sin(a) * d, ry = rng() * 6;
    for (let k = 0; k < 4; k++) parts.push(part(new THREE.TorusGeometry(0.42, 0.045, 3, 8, Math.PI), pick(rng, BONE), { x: cx + Math.cos(ry) * (k - 1.5) * 0.18, z: cz - Math.sin(ry) * (k - 1.5) * 0.18, y: 0, ry: ry + Math.PI / 2 }));
  }
  return { parts, halo: '#9b4dff', glow: 0.35 };
};

/** Remplace les couleurs des sommets par des niveaux de clair (0,35 à 1) : la couleur du joueur les teinte ensuite par multiplication. */
function toneMap(geometry) {
  const col = geometry.attributes.color;
  const lum = new Float32Array(col.count);
  let max = 0;
  for (let i = 0; i < col.count; i++) {
    lum[i] = 0.299 * col.getX(i) + 0.587 * col.getY(i) + 0.114 * col.getZ(i);
    if (lum[i] > max) max = lum[i];
  }
  for (let i = 0; i < col.count; i++) {
    const v = 0.35 + 0.65 * (lum[i] / (max || 1));
    col.setXYZ(i, v, v, v);
  }
}

/** Lueur douce au sol : un disque dont l'opacité décroît du centre vers le bord (aucune texture). */
function haloGeometry(hex, glow = 0.5) {
  const geo = new THREE.CircleGeometry(R, 28);
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b, i === 0 ? glow : 0], i * 4); // le sommet 0 est le centre
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 4));
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Balancier du chevalet de pompage, centré sur son pivot (au sommet du chevalet) : il oscille autour de l'axe z. */
// Étape 216 : les exploitations recréées d'après les illustrations (exploit-assets.js)
Object.assign(BUILDERS, makeExploitBuilders({ part, accent, ground, pick }));

// ---------- Étape 269 : les cristaux luminescents, d'après les illustrations ----------
const CRY = { core: '#7a3fe0', body: '#a47cff', light: '#bf9eff', tip: '#efe6ff', crack: '#8f4dff', earth: '#2b2229', clod: ['#4a3a3c', '#3c2f31', '#55443f'], bone: ['#e2d9c3', '#d2c7ad'] };
/** Un cristal lumineux : prisme hexagonal, pointe courte, pivot au pied ; incliné de `lean` vers l'extérieur (direction (x, z)). */
function litCrystal(w, h, x, z, lean, ry, color = CRY.body, tipColor = CRY.tip, y = 0) {
  const a = Math.atan2(z, x) + (x === 0 && z === 0 ? 0.6 : 0);
  const t = { x, z, y, rx: Math.sin(a) * lean, rz: -Math.cos(a) * lean, ry };
  return [
    lit(part(new THREE.CylinderGeometry(w, w * 0.92, h * 0.8, 6), color, { ...t, lift: h * 0.4 })),
    lit(part(new THREE.ConeGeometry(w, Math.max(h * 0.2, w * 1.6), 6), tipColor, { ...t, lift: h * 0.8 + Math.max(h * 0.2, w * 1.6) / 2 })),
  ];
}
/** Une fissure lumineuse au sol : une ligne brisée de `n` segments, de r0 à r1, dans la direction a. */
function crack(rng, a, r0, r1, y, w = 0.09, n = 3) {
  const out = [];
  let px = Math.cos(a) * r0, pz = Math.sin(a) * r0;
  for (let k = 1; k <= n; k++) {
    const r = r0 + ((r1 - r0) * k) / n, b = a + (rng() - 0.5) * 0.35;
    const qx = Math.cos(b) * r, qz = Math.sin(b) * r, len = Math.hypot(qx - px, qz - pz);
    out.push(lit(part(new THREE.BoxGeometry(len, 0.02, w * (1 - k / (n + 1.5))), CRY.crack, { x: (px + qx) / 2, z: (pz + qz) / 2, y, ry: -Math.atan2(qz - pz, qx - px) }), true));
    px = qx; pz = qz;
  }
  return out;
}
const CRYSTAL_BUILDERS = {
  /** Le gisement : un tertre de terre sombre fendu, des mottes soulevées, une gerbe de cristaux violets qui luisent. */
  crystal(rng) {
    const parts = [ground(CRY.earth, R - 0.2, 14)];
    parts.push(part(new THREE.CylinderGeometry(1.9, 2.7, 0.45, 9), '#33282d', { y: 0.22 })); // le tertre
    for (let i = 0; i < 9; i++) { // mottes et plaques de terre soulevées, penchées vers l'extérieur
      const a = (i / 9) * Math.PI * 2 + rng() * 0.4, d = 1.75 + rng() * 0.7, s = 0.32 + rng() * 0.28;
      parts.push(part(new THREE.BoxGeometry(s * 1.6, s * 0.7, s), pick(rng, CRY.clod), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0.4 + s * 0.2, ry: -a, rz: 0.35 + rng() * 0.3 }));
    }
    for (let i = 0; i < 8; i++) { // cailloux épars
      const a = rng() * Math.PI * 2, d = 2.8 + rng() * 0.9, s = 0.18 + rng() * 0.2;
      parts.push(part(new THREE.IcosahedronGeometry(s, 0), pick(rng, CRY.clod), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: s * 0.4, ry: rng() * 6 }));
    }
    for (let i = 0; i < 3; i++) { // quelques os, dans la terre morte
      const a = rng() * Math.PI * 2, d = 3.0 + rng() * 0.6, c = pick(rng, CRY.bone);
      parts.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 5), c, { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0.07, rz: Math.PI / 2, ry: rng() * 6 }));
    }
    for (let i = 0; i < 11; i++) parts.push(...crack(rng, (i / 11) * Math.PI * 2 + rng() * 0.3, 2.3, 3.7 + rng() * 0.3, Y_FLAT + 0.03)); // fissures au sol
    for (let i = 0; i < 7; i++) parts.push(...crack(rng, (i / 7) * Math.PI * 2 + rng() * 0.4, 0.5, 1.9, 0.46, 0.08, 2)); // fissures sur le tertre
    parts.push(lit(part(new THREE.CircleGeometry(0.9, 9), CRY.core, { rx: -Math.PI / 2, y: 0.46 }), true)); // la lumière qui sort de terre
    parts.push(...litCrystal(0.62, 4.7, 0, 0, 0.06, 0.3, '#9a6cf6', CRY.tip, 0.2)); // le grand cristal
    parts.push(...litCrystal(0.36, 3.3, 0.12, 0.05, 0.0, 0.9, CRY.core, '#c7a8ff', 0.25)); // son cœur, plus sombre, qui dépasse d'un côté
    for (let i = 0; i < 7; i++) { // la couronne de cristaux moyens, penchés vers l'extérieur
      const a = (i / 7) * Math.PI * 2 + 0.25 + rng() * 0.3, d = 0.95 + rng() * 0.3;
      parts.push(...litCrystal(0.26 + rng() * 0.08, 2.4 + rng() * 1.4, Math.cos(a) * d, Math.sin(a) * d, 0.5 + rng() * 0.22, rng() * 6, pick(rng, [CRY.body, CRY.light, '#9370f0']), '#d8c6ff', 0.2));
    }
    for (let i = 0; i < 16; i++) { // les éclats, dans les fissures autour
      const a = rng() * Math.PI * 2, d = 1.1 + rng() * 1.0;
      parts.push(...litCrystal(0.08 + rng() * 0.08, 0.35 + rng() * 0.6, Math.cos(a) * d, Math.sin(a) * d, 0.6 + rng() * 0.4, rng() * 6, pick(rng, [CRY.light, CRY.tip, CRY.body]), CRY.tip, 0.4));
    }
    return { parts, halo: '#9a5bff', glow: 0.95 };
  },

  /**
   * L'exploitation : un podium de pierre à colonnes, ouvert devant (+z), coiffé d'une plate-forme de bronze rivetée ; au centre,
   * une foreuse de bronze (anneaux dentés empilés) plonge dans une faille lumineuse ; quatre bras de bronze recourbés tiennent,
   * au-dessus, le portail : un grand cristal hexagonal creusé d'un vortex, entouré de deux anneaux de lumière ; un rayon violet
   * monte de la foreuse au portail. Autour : des wagonnets de cristaux, des runes, une cheminée, des bannières (couleur du joueur).
   */
  crystalDrill(rng) {
    const STONE = '#a9a7ae', STONE_D = '#8c8a92', COL = '#c7c5cc', BRONZE = '#b0843f', BRONZE_D = '#8a6630', COPPER = '#c27a4a';
    const parts = [ground(CRY.earth, R - 0.1, 14)];
    const GAP = 0.5; // demi-ouverture devant (radians)
    // faille lumineuse au centre, et ses fissures
    parts.push(lit(part(new THREE.CircleGeometry(1.25, 10), '#5a28b8', { rx: -Math.PI / 2, y: Y_FLAT + 0.04 }), true));
    parts.push(lit(part(new THREE.CircleGeometry(0.7, 8), '#b48cff', { rx: -Math.PI / 2, y: Y_FLAT + 0.06 }), true));
    for (let i = 0; i < 7; i++) parts.push(...crack(rng, Math.PI / 2 + (i - 3) * 0.28, 1.1, 2.6 + rng() * 0.5, Y_FLAT + 0.05, 0.12));
    for (let i = 0; i < 6; i++) { const a = rng() * Math.PI * 2, d = 0.5 + rng() * 0.7; parts.push(...litCrystal(0.08, 0.3 + rng() * 0.3, Math.cos(a) * d, Math.sin(a) * d, 0.7, rng() * 6, CRY.light, CRY.tip, 0.02)); }
    // le podium : socle, mur en arc (ouvert devant), colonnes, frise et runes lumineuses
    const lathe = (pts, from, len) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 18, from, len);
    parts.push(part(lathe([[2.55, 0], [3.75, 0], [3.75, 0.28], [2.55, 0.28], [2.55, 0]], GAP, Math.PI * 2 - GAP * 2), STONE_D));
    parts.push(part(lathe([[2.55, 0.28], [3.3, 0.28], [3.3, 1.5], [2.55, 1.5], [2.55, 0.28]], GAP, Math.PI * 2 - GAP * 2), STONE));
    parts.push(part(lathe([[2.5, 1.5], [3.55, 1.5], [3.55, 1.8], [2.5, 1.8], [2.5, 1.5]], GAP, Math.PI * 2 - GAP * 2), STONE_D)); // la frise
    for (let i = 0; i < 12; i++) {
      const a = GAP + 0.18 + (i / 11) * (Math.PI * 2 - GAP * 2 - 0.36);
      const x = Math.sin(a) * 3.47, z = Math.cos(a) * 3.47;
      parts.push(part(new THREE.CylinderGeometry(0.16, 0.18, 1.22, 6), COL, { x, z, y: 0.28 + 0.61 }));
      if (i % 2 === 0) parts.push(lit(part(new THREE.BoxGeometry(0.16, 0.12, 0.04), '#c9a2ff', { x: Math.sin(a + 0.13) * 3.57, z: Math.cos(a + 0.13) * 3.57, y: 1.65, ry: a }), true)); // runes
    }
    // la plate-forme de bronze, rivetée, et deux joues de pierre de part et d'autre de l'ouverture
    parts.push(part(lathe([[1.15, 1.8], [3.45, 1.8], [3.45, 1.95], [1.15, 1.95], [1.15, 1.8]], GAP, Math.PI * 2 - GAP * 2), BRONZE));
    for (let i = 0; i < 16; i++) { const a = GAP + 0.1 + (i / 15) * (Math.PI * 2 - GAP * 2 - 0.2); parts.push(part(new THREE.BoxGeometry(0.08, 0.05, 0.08), BRONZE_D, { x: Math.sin(a) * 3.3, z: Math.cos(a) * 3.3, y: 1.98 })); }
    // la foreuse : des anneaux dentés empilés, de plus en plus fins vers le bas, et sa mèche dans la faille
    const rings = [[1.05, 2.3], [0.97, 2.02], [0.89, 1.74], [0.8, 1.46], [0.71, 1.18], [0.62, 0.9], [0.53, 0.62], [0.44, 0.36]];
    rings.forEach(([r, y], k) => {
      parts.push(part(new THREE.CylinderGeometry(r, r * 0.94, 0.26, 12), k % 2 ? BRONZE_D : BRONZE, { y }));
      for (let t = 0; t < 10; t++) { const a = (t / 10) * Math.PI * 2 + k * 0.3; parts.push(part(new THREE.BoxGeometry(0.16, 0.2, 0.16), BRONZE_D, { x: Math.cos(a) * r, z: Math.sin(a) * r, y, ry: -a })); }
    });
    parts.push(part(new THREE.ConeGeometry(0.45, 0.7, 8), '#6e5226', { y: 0.05, rx: Math.PI, lift: -0.15 })); // la mèche
    parts.push(part(new THREE.CylinderGeometry(0.85, 1.05, 0.22, 12), BRONZE_D, { y: 2.53 })); // le col
    parts.push(lit(part(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 12), '#dccbff', { y: 2.65 }), true)); // la lumière au sommet
    for (const [ang, h] of [[0.9, 2.15], [-1.1, 1.9]]) { // manomètres et tuyaux de cuivre
      const x = Math.cos(ang) * 1.05, z = Math.sin(ang) * 1.05;
      parts.push(part(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 10), BRONZE_D, { x, z, y: h, rx: Math.PI / 2, ry: -ang + Math.PI / 2 }));
      parts.push(part(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10), '#ece5d2', { x: x * 1.03, z: z * 1.03, y: h, rx: Math.PI / 2, ry: -ang + Math.PI / 2 }));
      parts.push(part(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 6), COPPER, { x: Math.cos(ang) * 1.75, z: Math.sin(ang) * 1.75, y: 2.07, rz: Math.PI / 2, ry: -ang }));
    }
    // quatre bras de bronze recourbés (des défenses), du bord de la plate-forme jusque sous le portail
    for (const a of [Math.PI * 0.27, Math.PI * 0.73, Math.PI * 1.27, Math.PI * 1.73]) {
      const pts = [[2.6, 1.95], [2.85, 3.0], [2.7, 4.0], [2.2, 4.8], [1.6, 5.25]];
      for (let k = 0; k < pts.length - 1; k++) {
        const [r0, y0] = pts[k], [r1, y1] = pts[k + 1], len = Math.hypot(r1 - r0, y1 - y0), w = 0.36 - k * 0.06;
        const tilt = Math.atan2(r1 - r0, y1 - y0);
        const g = part(new THREE.CylinderGeometry(w * 0.85, w, len, 6), k % 2 ? BRONZE_D : BRONZE, { lift: len / 2 });
        g.rotateZ(-tilt); g.rotateY(a - Math.PI / 2); g.translate(Math.sin(a) * r0, y0, Math.cos(a) * r0);
        parts.push(g);
      }
    }
    // le portail : un cristal hexagonal pointu aux deux bouts, creusé d'un vortex (devant et derrière), deux anneaux de lumière
    const PY = 7.0;
    parts.push(lit(part(new THREE.CylinderGeometry(1.05, 1.05, 2.0, 6), '#b796ff', { y: PY, ry: Math.PI / 6 })));
    parts.push(lit(part(new THREE.ConeGeometry(1.05, 1.2, 6), '#e3d6ff', { y: PY + 1.0, ry: Math.PI / 6, lift: 0.6 })));
    parts.push(lit(part(new THREE.ConeGeometry(1.05, 1.2, 6), '#a07ef5', { y: PY - 1.0, ry: Math.PI / 6, rx: Math.PI, lift: 0.6 })));
    for (const side of [1, -1]) {
      const z = side * 0.925, ry = side > 0 ? 0 : Math.PI;
      for (const [rw, rh, c, dz] of [[0.66, 1.25, '#2a1460', 0.004], [0.5, 0.92, '#5a2fc8', 0.008], [0.3, 0.55, '#a77cff', 0.012], [0.12, 0.2, '#f4eeff', 0.016]]) {
        parts.push(lit(part(new THREE.CircleGeometry(1, 14), c, { z: z + side * dz, y: PY, ry, sx: rw, sy: rh }), true));
      }
      for (let k = 0; k < 3; k++) { // les bras du vortex : de petites traînées claires
        const a = (k / 3) * Math.PI * 2 + (side > 0 ? 0.3 : 1.1);
        parts.push(lit(part(new THREE.BoxGeometry(0.42, 0.06, 0.01), '#d9c6ff', { x: Math.cos(a) * 0.26, y: PY + Math.sin(a) * 0.42, z: z + side * 0.02, rz: a + 1.2 }), true));
      }
    }
    for (const [rx, rz, r] of [[1.25, 0.2, 1.7], [1.9, -0.35, 1.5]]) parts.push(lit(part(new THREE.TorusGeometry(r, 0.035, 4, 36), '#d2b8ff', { y: PY, rx, rz }), true));
    parts.push(lit(part(new THREE.CylinderGeometry(0.14, 0.26, PY - 1.6 - 2.65, 8, 1, true), '#c4a6ff', { y: 2.65, lift: (PY - 1.6 - 2.65) / 2 }), true)); // le rayon qui monte vers le portail
    // la cheminée (au fond, à droite) et les bannières (couleur du joueur), sur le mur devant
    parts.push(part(new THREE.CylinderGeometry(0.17, 0.2, 1.3, 8), BRONZE_D, { x: 1.9, z: -2.0, y: 1.95 + 0.65 }));
    parts.push(part(new THREE.CylinderGeometry(0.26, 0.22, 0.16, 8), BRONZE, { x: 1.9, z: -2.0, y: 3.3 }));
    for (const a of [GAP + 0.45, -GAP - 0.45]) {
      parts.push(accent(part(new THREE.BoxGeometry(0.62, 1.15, 0.05), '#c9c9c9', { x: Math.sin(a) * 3.6, z: Math.cos(a) * 3.6, y: 0.85, ry: a })));
      parts.push(part(new THREE.BoxGeometry(0.74, 0.08, 0.08), '#d4b25e', { x: Math.sin(a) * 3.62, z: Math.cos(a) * 3.62, y: 1.45, ry: a }));
    }
    // deux wagonnets de cristaux, de part et d'autre de l'ouverture
    for (const [x, z, ry] of [[-2.35, 3.05, 0.5], [2.45, 2.95, -0.4]]) {
      parts.push(part(new THREE.BoxGeometry(0.85, 0.45, 0.6), '#6e4a2c', { x, z, y: 0.42, ry }));
      parts.push(part(new THREE.BoxGeometry(0.9, 0.06, 0.65), BRONZE_D, { x, z, y: 0.66, ry }));
      for (const [wx, wz] of [[-0.3, 0.3], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3]]) {
        const c = Math.cos(ry), s2 = Math.sin(ry);
        parts.push(part(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8), '#2e2a28', { x: x + wx * c + wz * s2, z: z - wx * s2 + wz * c, y: 0.13, rx: Math.PI / 2, ry }));
      }
      for (let k = 0; k < 4; k++) parts.push(...litCrystal(0.08, 0.32 + rng() * 0.2, x + (rng() - 0.5) * 0.5, z + (rng() - 0.5) * 0.3, 0.4, rng() * 6, CRY.light, CRY.tip, 0.62));
    }
    return { parts, halo: '#9a5bff', glow: 0.7 };
  },
};
Object.assign(BUILDERS, CRYSTAL_BUILDERS);

/**
 * Étape 347 : le matériau de ce qui bouge sur le chevalet de pompage — celui de la scierie, plus le mouvement dans le shader :
 * chaque instance a son angle (aAngle, de 0 à PUMP_ANGLE) ; link 1 : tourne autour de l'axe x passant par PUMP_PIVOT (le balancier,
 * le haut des bielles), 3 : monte avec le balancier (le haut de la tige de pompage), 0 : fixe.
 */
function pumpMovingMaterial(tex) {
  const mat = metalPhong(); // (étape 355 : l'acier brille)
  const base = sawmillMaterial.onBefore;
  mat.onBeforeCompile = (sh) => {
    base(sh, tex);
    const head = `attribute float link;\nattribute float aAngle;\nvec2 pumpRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }\n`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${head}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nif (link > 0.5 && link < 1.5) objectNormal.yz = pumpRot(objectNormal.yz, aAngle);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec2 pumpPiv = vec2(${PUMP_PIVOT.y.toFixed(4)}, ${PUMP_PIVOT.z.toFixed(4)});
if (link > 0.5 && link < 1.5) transformed.yz = pumpPiv + pumpRot(transformed.yz - pumpPiv, aAngle);
else if (link > 2.5) transformed.y += ${PUMP_ROD_LIFT.toFixed(4)} * aAngle / ${PUMP_ANGLE.toFixed(5)};`);
  };
  mat.customProgramCacheKey = () => 'pump-moving';
  return mat;
}
/** Muraille basse autour d'une exploitation renforcée (amélioration « Renforcer les exploitations »). */
function reinforceWallGeometry() {
  const stone = '#9a9a9a', top = '#c4c4c4';
  const parts = [];
  const n = 12, r = R - 0.15;
  for (let k = 0; k < n; k++) {
    if (k === 3) continue; // une ouverture côté caméra
    const a1 = (k / n) * Math.PI * 2, a2 = ((k + 1) / n) * Math.PI * 2;
    const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r, x2 = Math.cos(a2) * r, z2 = Math.sin(a2) * r;
    const len = Math.hypot(x2 - x1, z2 - z1);
    parts.push(part(new THREE.BoxGeometry(len, 0.75, 0.32), stone, { x: (x1 + x2) / 2, y: 0.38, z: (z1 + z2) / 2, ry: -Math.atan2(z2 - z1, x2 - x1) }));
    parts.push(part(new THREE.BoxGeometry(0.42, 1.05, 0.42), top, { x: x1, y: 0.52, z: z1 }));
    parts.push(part(new THREE.BoxGeometry(0.48, 0.16, 0.48), top, { x: x1, y: 1.09, z: z1 })); // (étape 336 : chapeaux en pierre, plus à la couleur du joueur)
  }
  return { body: merge(parts), accent: null }; // (étape 336 : tout en pierre grise — le matériau `wallMaterial`)
}

/** Mur métallique (« Blindage des exploitations avancées ») : plus haut et plus épais, en plaques d'acier rivetées, avec des piliers. */
/** Étape 366 : le blindage des exploitations importé (blindage-exploitation.glb) — l'acier (motif 5) du matériau des exploitations. */
function exploitArmorGeometry() {
  const n = EXPLOIT_ARMOR.pos.length / 3, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(EXPLOIT_ARMOR.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(EXPLOIT_ARMOR.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.444), 3));
  g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(n).fill(5), 1));
  g.setAttribute('aoUv', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // (sans ombres cuites)
  return { body: g, accent: null };
}
/** (Ancien blindage, procédural, jusqu'à l'étape 365.) */
function armorWallGeometry() {
  const steel = '#8a96a3', dark = '#4f5862', plate = '#c3ccd6';
  const parts = [];
  const n = 14, r = R - 0.1;
  for (let k = 0; k < n; k++) {
    if (k === 3) continue; // une ouverture côté caméra
    const a1 = (k / n) * Math.PI * 2, a2 = ((k + 1) / n) * Math.PI * 2;
    const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r, x2 = Math.cos(a2) * r, z2 = Math.sin(a2) * r;
    const len = Math.hypot(x2 - x1, z2 - z1), ry = -Math.atan2(z2 - z1, x2 - x1);
    parts.push(part(new THREE.BoxGeometry(len, 1.5, 0.6), steel, { x: (x1 + x2) / 2, y: 0.75, z: (z1 + z2) / 2, ry }));
    parts.push(part(new THREE.BoxGeometry(len * 0.82, 0.62, 0.68), plate, { x: (x1 + x2) / 2, y: 0.8, z: (z1 + z2) / 2, ry })); // plaque d'acier
    parts.push(accent(part(new THREE.BoxGeometry(len + 0.1, 0.14, 0.74), plate, { x: (x1 + x2) / 2, y: 1.52, z: (z1 + z2) / 2, ry }))); // rail en haut (touche du joueur)
    parts.push(part(new THREE.CylinderGeometry(0.34, 0.38, 1.75, 6), dark, { x: x1, y: 0.88, z: z1 }));       // pilier
    parts.push(part(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 6), plate, { x: x1, y: 1.8, z: z1 }));       // chapeau
  }
  return splitParts(parts); // { body : acier, accent }
}

export function createResources({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Étape 303 : les touches à la couleur du joueur (couleur par instance) brillent un peu de leur couleur — lisibles la nuit
  const accentMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  accentMaterial.onBeforeCompile = (sh) => patchShader(sh, { // (étape 598 : shader-kit)
    uniforms: { playerGlow: PLAYER_GLOW }, fragmentHead: 'uniform float playerGlow;', emissive: 'totalEmissiveRadiance += vColor.rgb * playerGlow;',
  });
  accentMaterial.customProgramCacheKey = () => 'res-accent-glow';
  // Étape 336 : la muraille des exploitations renforcées — la pierre grise du centre de commandement (motif de briques), sans couleur de joueur
  const wallMaterial = new THREE.MeshLambertMaterial({ color: '#c8cacc' });
  wallMaterial.onBeforeCompile = (sh) => patchShader(sh, { // (étape 598 : shader-kit)
    vertexHead: 'varying vec3 vLocalP;\nvarying vec3 vLocalN;', vertexMain: 'vLocalP = position;\nvLocalN = normal;',
    fragmentHead: PATTERN_HEAD, color: 'diffuseColor.rgb *= brickTone(vLocalP, normalize(vLocalN));',
  });
  wallMaterial.customProgramCacheKey = () => 'res-wall-brick';
  const sawMaterial = sawmillMaterial('scierie-ao.jpg'); // (étape 305)
  const mineMaterial = sawmillMaterial('mine-charbon-ao.jpg');
  const pumpMaterial = sawmillMaterial('petrole-ao.jpg'); // (étape 347)
  const pumpMoveMaterial = pumpMovingMaterial(pumpMaterial.userData.tex); // (étape 331 : même matériau, ses ombres cuites)
  const nuclearMaterial = sawmillMaterial('centrale-ao.jpg'), poolWater = poolWaterMaterial(); // (étape 356 : la centrale importée, l'eau de son canal)
  const crystalNodeMaterial = bakedMaterial('cristal-ao.jpg', true); // (étape 379 : la node cristal importée, ses cristaux lumineux)
  const drillMaterial = sawmillMaterial('foreuse-ao.jpg'); // (étape 379 : la foreuse importée)
  const drillGlow = crystalGlowMaterial(); // (étape 379 : sa lumière violette — à la place de l'objet « glow » de l'asset)
  const uraniumMaterial = bakedMaterial('uranium-ao.jpg', true); // (étape 356 : la node uranium importée, l'uranium lumineux)
  const forestMaterial = bakedMaterial('foret-ao.jpg'); // (étape 298)
  const coalMaterial = bakedMaterial('charbon-ao.jpg'); // (étape 330)
  const oilMaterial = bakedMaterial('petrole-node-ao.jpg'), oilPuddle = oilPuddleMaterial(); // (étape 349)
  const litMaterial = new THREE.MeshBasicMaterial({ vertexColors: true }); // (étape 269 : cristaux et lueurs — ils brillent dans la nuit)
  const haloMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const geometries = [];
  // Copeaux : tout est calculé par la carte graphique (aucune mise à jour côté processeur). Chaque point monte lentement,
  // dérive un peu, puis s'efface ; les phases sont décalées pour un flux continu et très léger.
  // (étape 379 : o — rayon de départ r, hauteur de départ y0, montée rise, taille, éclat additif ; par défaut, comme avant)
  const particleMaterialOf = (c1, c2, o = {}) => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    ...(o.additive ? { blending: THREE.AdditiveBlending } : {}),
    uniforms: { uTime: { value: 0 }, uPpm: { value: 6 }, uC1: { value: new THREE.Color(...c1) }, uC2: { value: new THREE.Color(...c2) }, uR: { value: o.r ?? 3.0 }, uY0: { value: o.y0 ?? 0.7 }, uRise: { value: o.rise ?? 2.4 }, uSize: { value: o.size ?? 1.0 } },
    vertexShader: `
      attribute vec4 aRand;
      attribute float aOn; // (étape 572 : 0 — sous le brouillard de guerre : la particule n'est pas dessinée)
      uniform float uTime;
      uniform float uPpm, uR, uY0, uRise, uSize;
      varying float vAlpha;
      varying float vTone;
      void main() {
        float t = fract(uTime * (0.16 + aRand.z * 0.12) + aRand.w);
        float a = aRand.x * 6.2831;
        float r = sqrt(aRand.y) * uR;
        vec3 p = position + vec3(cos(a) * r + sin(t * 6.0 + aRand.w * 20.0) * 0.25,
                                 uY0 + t * uRise * (1.0 + aRand.z * 0.54),
                                 sin(a) * r + cos(t * 5.0 + aRand.z * 20.0) * 0.25);
        vAlpha = sin(3.14159 * t) * 0.8;
        vTone = aRand.z;
        gl_PointSize = aOn < 0.5 ? 0.0 : max(2.0, (0.16 + aRand.x * 0.14) * uPpm * uSize);
        gl_Position = aOn < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uC1, uC2;
      varying float vAlpha;
      varying float vTone;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(mix(uC1, uC2, vTone), vAlpha * smoothstep(0.5, 0.25, d));
      }`,
  });  // Copeaux de bois (forêts exploitées) et poussière grise (mines de charbon)
  const particleMaterials = {
    forestCut: particleMaterialOf([0.50, 0.32, 0.16], [0.78, 0.56, 0.30]),
    coalMine: particleMaterialOf([0.35, 0.35, 0.38], [0.70, 0.70, 0.72]),
    oilPump: particleMaterialOf([0.05, 0.05, 0.07], [0.25, 0.22, 0.20]), // gouttes et fumée sombres
    crystal: particleMaterialOf([0.62, 0.42, 1.0], [0.92, 0.86, 1.0]), // (étape 269 : des étincelles de lumière qui montent des cristaux)
    // (étape 379 : la foreuse — plus dense, plus vive : des étincelles qui montent autour du cristal flottant)
    crystalDrill: particleMaterialOf([0.66, 0.3, 1.0], [0.95, 0.75, 1.0], { r: CRYSTAL_DRILL_CRYSTAL.r * 1.8, y0: CRYSTAL_DRILL_CRYSTAL.y0 + 0.4, rise: 5.2, size: 1.35, additive: true }),
  };
  const DARK_PARTICLES = new Set(['crystal', 'crystalDrill']); // (ceux-là vivent dans l'Obscurité)

  const built = new Map(); // type -> { geometry, halo }
  let drillGears = null, drillGearGeo = null; // (étape 379 : la roue crantée des foreuses à cristaux)
  let beamGeo = null, wallGeo = null, armorGeo = null, beams = null, wheels = null, wheelGeo = null, mineWheels = null, mineWheelGeo = null; // (étape 332 : les roues des mines) // balanciers des extracteurs (animés), muraille des exploitations renforcées
  const pickable = []; // [{ mesh, type, items: [[type, x, z]...] }]

  function geometryOf(type) {
    if (type === 'oil' && !built.has(type)) { // (étape 349 : la node pétrole importée — sa flaque à part, avec le shader de l'eau)
      const g = forestGeometry(OIL), puddle = forestGeometry({ ...OIL_PUDDLE, col: new Float32Array(OIL_PUDDLE.pos.length).fill(1) });
      geometries.push(g, puddle);
      built.set(type, { geometry: g, ground: puddle, accent: null, lit: null, halo: null });
    }
    if (type === 'crystal' && !built.has(type)) { // (étape 379 : la node importée — ses cristaux légèrement lumineux, attribut glow)
      const g = forestGeometry(CRYSTAL_NODE);
      g.setAttribute('glow', new THREE.BufferAttribute(CRYSTAL_NODE.glow, 1));
      geometries.push(g);
      built.set(type, { geometry: g, ground: null, accent: null, lit: null, halo: null });
    }
    if (type === 'crystalDrill' && !built.has(type)) { // (étape 379 : la foreuse importée — sa lumière à part : un cône lumineux, un halo au sol)
      const body = sawmillGeometry('body', CRYSTAL_DRILL), accent = sawmillGeometry('accent', CRYSTAL_DRILL);
      const G = CRYSTAL_DRILL_GLOW, cone = new THREE.CylinderGeometry(G.r1, G.r0, G.y1 - G.y0, 28, 1, true).translate(0, (G.y0 + G.y1) / 2, 0);
      const halo = haloGeometry('#b05cff', 0.8);
      geometries.push(body, accent, cone, halo);
      built.set(type, { geometry: body, ground: cone, accent, lit: null, halo });
    }
    if (type === 'uranium' && !built.has(type)) { // (étape 356 : la node uranium importée — l'uranium légèrement lumineux, attribut glow)
      const g = forestGeometry(URANIUM);
      g.setAttribute('glow', new THREE.BufferAttribute(URANIUM.glow, 1));
      geometries.push(g);
      built.set(type, { geometry: g, ground: null, accent: null, lit: null, halo: null });
    }
    if (type === 'nuclearPlant' && !built.has(type)) { // (étape 356 : la centrale importée — son canal à part, avec le shader des lacs)
      const body = sawmillGeometry('body', NUCLEAR), accent = sawmillGeometry('accent', NUCLEAR), water = new THREE.BufferGeometry();
      body.setAttribute('kind', new THREE.BufferAttribute(NUCLEAR.body.kind.map((k) => (k === 1 ? 8 : k)), 1)); // (étape 366 : sa pierre en petites briques — l'impression de grandeur)
      water.setAttribute('position', new THREE.BufferAttribute(NUCLEAR.water.pos, 3));
      water.setAttribute('normal', new THREE.BufferAttribute(NUCLEAR.water.nor, 3));
      geometries.push(body, accent, water);
      built.set(type, { geometry: body, ground: water, accent, lit: null, halo: null });
    }
    if ((type === 'forest' || type === 'coal') && !built.has(type)) { // (étape 298 : l'asset importé ; étape 330 : le charbon aussi)
      const g = forestGeometry(type === 'coal' ? COAL : FOREST);
      geometries.push(g);
      built.set(type, { geometry: g, ground: null, accent: null, lit: null, halo: null });
    }
    if (type === 'oilPump' && !built.has(type)) { // (étape 347 : le chevalet de pompage importé — ce qui bouge à part : `beams`)
      const body = sawmillGeometry('body', PUMP), accent = sawmillGeometry('accent', PUMP); // (étape 350 : sa bannière, à la couleur du joueur)
      geometries.push(body, accent);
      built.set(type, { geometry: body, ground: null, accent, lit: null, halo: null });
    }
    if (type === 'coalMine' && !built.has(type)) { // (étape 331 : la mine de charbon importée)
      const body = sawmillGeometry('body', MINE), accent = sawmillGeometry('accent', MINE);
      geometries.push(body, accent);
      built.set(type, { geometry: body, ground: null, accent, lit: null, halo: null });
    }
    if (type === 'forestCut' && !built.has(type)) { // (étape 305 : la scierie importée — la roue tourne à part : `wheels`)
      const body = sawmillGeometry('body'), accent = sawmillGeometry('accent');
      geometries.push(body, accent);
      built.set(type, { geometry: body, ground: null, accent, lit: null, halo: null });
    }
    if (!built.has(type)) {
      const seedType = type === 'forestCut' ? 'forest' : type; // la forêt exploitée garde l'emplacement de ses arbres
      const { parts, halo, glow } = (BUILDERS[type] ?? BUILDERS[seedType])(mulberry32(1000 + RESOURCE_TYPES.indexOf(seedType) * 77), type === 'forestCut'); // (étape 216 : la scierie a son propre asset)
      // (étape 214 : exploitée — couleurs naturelles, des touches à la couleur du joueur ; le sol à part : on ne le sélectionne pas)
      const litParts = parts.filter((g) => g.userData.lit); // (étape 269 : les pièces lumineuses, sans éclairage)
      const sp = type in EXPLOITED_HEIGHT ? splitParts(parts) : { body: merge(parts.filter((g) => !g.userData.lit)), ground: null, accent: null, lit: litParts.length ? merge(litParts) : null };
      for (const g of [sp.body, sp.ground, sp.accent, sp.lit]) if (g) geometries.push(g);
      let haloGeo = null;
      if (halo) { haloGeo = haloGeometry(halo, glow); geometries.push(haloGeo); }
      built.set(type, { geometry: sp.body, ground: sp.ground, accent: sp.accent, lit: sp.lit, halo: haloGeo });
    }
    return built.get(type);
  }

  // Exploitation sélectionnée : son instance est cachée et remplacée par une copie vive et légèrement transparente
  let hlIndex = null, hlColor = null, hlMesh = null;
  const hlMaterial = new THREE.MeshLambertMaterial({ transparent: true, opacity: HIGHLIGHT_OPACITY }); // tout à la couleur du joueur
  /** Matrice d'une ressource (dans _m) : sa position et sa rotation (déterminée par son indice). */
  const siteMat = new THREE.MeshLambertMaterial({ color: '#3ddc6a', transparent: true, opacity: 0.5, depthWrite: false }); // (étape 642)
  const siteMeshes = new Map(); // indice de la ressource -> hologramme
  function placeMatrix(key, x, z, index) {
    const angle = key === 'forestCut' ? SAWMILL_YAW : key === 'coalMine' ? MINE_YAW : key === 'oilPump' ? PUMP_YAW : key === 'nuclearPlant' ? NUCLEAR_YAW : key === 'crystalDrill' ? CRYSTAL_YAW : key in EXPLOITED_HEIGHT ? 0 : mulberry32(index * 7919 + 13)() * Math.PI * 2; // la mine montre son entrée à la caméra
    return _m.compose(_p.set(x, groundY, z), _q.setFromEuler(_e.set(0, angle, 0)), _s.set(1, 1, 1));
  }
  /** L'instance d'une ressource qui n'est plus sélectionnée réapparaît. */
  function restore(index) {
    for (const { mesh, items, key } of pickable) {
      const i = items.findIndex((it) => it.index === index);
      if (i < 0 || !mesh) continue;
      mesh.setMatrixAt(i, placeMatrix(key, items[i].x, items[i].z, index));
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }
  }
  function applyHighlight() {
    if (hlMesh) { group.remove(hlMesh); hlMesh = null; }
    if (hlIndex === null) return;
    for (const { mesh, items, key } of pickable) {
      const i = items.findIndex((it) => it.index === hlIndex);
      if (i < 0 || !mesh) continue;
      placeMatrix(key, items[i].x, items[i].z, hlIndex);
      hlMesh = new THREE.Mesh(mesh.geometry, hlMaterial);
      _m.decompose(hlMesh.position, hlMesh.quaternion, hlMesh.scale);
      mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); // l'instance d'origine disparaît
      mesh.instanceMatrix.needsUpdate = true;
      hlMaterial.color.set(hlColor ?? '#ffffff');
      hlMaterial.emissive.copy(hlMaterial.color).multiplyScalar(0.25);
      group.add(hlMesh);
      return;
    }
  }

  // Étape 262 : Obscurité — une lueur magique violette qui flamboie ; étape 317 : autour de chaque node LIBRE (gelée : elle ne s'exploite
  // plus), et plus autour des exploitations ; les nodes gardent leur asset (plus de tas d'os)
  let dark = false, lastArgs = null;
  // Étape 572 : sous le brouillard de guerre, ni flammes, ni particules, ni roues qui tournent (économie) — seenFn(x, z)
  let seenFn = null, seenAt = -Infinity, seenSig = '';
  const unseen = new Set(); // indices des ressources sous le brouillard
  const isSeen = (index) => !unseen.has(index);
  let pumpPhase = 0, pumpLast = null; // (étape 380 : la phase du balancier des pompes, accumulée — elle ralentit pendant l'Obscurité)
  let exhausted = new Set(); // (étape 319 : exploitations dont la node est épuisée — à l'arrêt : plus d'animation)
  const emerging = new Map(); // (étape 264) indice -> { from, until, out } (heures locales) : le gisement remonte à la surface (out : étape 265, il s'enfonce)
  const flameMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `
      uniform float uTime, uFade;
      varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float a = vUv.x * 24.0, y = vUv.y;
        float f = n(vec2(a, y * 3.0 - uTime * 2.2)) * 0.65 + n(vec2(a * 2.3, y * 6.0 - uTime * 3.4)) * 0.35;
        float flame = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.4) * smoothstep(y * 0.9, y * 0.9 + 0.35, f);
        vec3 col = mix(vec3(0.55, 0.15, 1.0), vec3(1.0, 0.45, 0.95), f);
        gl_FragColor = vec4(col * flame * 1.6, flame * 0.9 * uFade);
      }`,
  });
  const flameGeo = new THREE.CylinderGeometry(R - 0.2, R + 0.3, 2.6, 40, 1, true).translate(0, 1.3, 0);
  const flameGlow = new THREE.MeshBasicMaterial({ color: '#9b4dff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const flameDisc = new THREE.CircleGeometry(R + 0.4, 32).rotateX(-Math.PI / 2);
  const flames = new THREE.Group();
  scene.add(flames);
  function placeFlames() { // (étape 317 : une instance par node libre — deux maillages en tout, quel que soit leur nombre)
    for (const c of [...flames.children]) { flames.remove(c); c.dispose?.(); }
    if (!dark || !lastArgs) return;
    const [list, exploited] = lastArgs;
    const at = [];
    list.forEach((entry, index) => {
      if (!entry || exploited[index] !== undefined || entry[0] === 'crystal' || !isSeen(index)) return; // (étape 572 : pas sous le brouillard) (étape 317 : sur les nodes libres, qui ne s'exploitent plus — plus sur les exploitations ; les cristaux restent exploitables)
      at.push([entry[1], entry[2]]);
    });
    if (!at.length) return;
    const ring = new THREE.InstancedMesh(flameGeo, flameMaterial, at.length), disc = new THREE.InstancedMesh(flameDisc, flameGlow, at.length);
    at.forEach(([x, z], i) => {
      ring.setMatrixAt(i, _m.makeTranslation(x, groundY, z));
      disc.setMatrixAt(i, _m.makeTranslation(x, groundY + 0.06, z));
    });
    ring.renderOrder = 3;
    for (const m of [ring, disc]) { m.userData.noPick = true; m.frustumCulled = false; }
    flames.add(ring, disc);
  }

  function clear() {
    for (const child of [...group.children]) { group.remove(child); child.dispose?.(); if (child.isPoints) child.geometry.dispose(); }
    pickable.length = 0;
    beams = null;
    wheels = null;
    mineWheels = null;
    drillGears = null; // (étape 379)
  }

  return {
    /**
     * Pose les ressources : list = [[type, x, z], ...] ; exploited = { indice: idJoueur } (forêts exploitées, à la couleur du joueur `colorOf(id)`).
     * Remplace les précédentes. Chaque ressource garde sa rotation (déterminée par son indice).
     */
    set(list, exploited = {}, colorOf = () => '#ffffff', reinforced = () => false) {
      lastArgs = [list, exploited, colorOf, reinforced];
      clear();
      const groups = new Map(); // type dessiné -> [{ type, x, z, index }]
      list.forEach((entry, index) => {
        if (!entry) return; // (étape 170 : ressource épuisée)
        const [type, x, z] = entry;
        const key = exploited[index] !== undefined && EXPLOITED[type] ? EXPLOITED[type] : type; // l'asset de la node est remplacé par son exploitation (étape 317 : plus de tas d'os pendant l'Obscurité)
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ type, x, z, index, height: EXPLOITED_HEIGHT[key] ?? RESOURCE_INFO[type].height });
      });

      for (const key of RESOURCE_TYPES) {
        const items = groups.get(key);
        if (!items) continue;
        const { geometry, halo, ground: groundGeo, accent: accentGeo, lit: litGeo } = geometryOf(key);
        const mesh = new THREE.InstancedMesh(geometry, key === 'forest' ? forestMaterial : key === 'coal' ? coalMaterial : key === 'oil' ? oilMaterial : key === 'forestCut' ? sawMaterial : key === 'coalMine' ? mineMaterial : key === 'oilPump' ? pumpMaterial : key === 'uranium' ? uraniumMaterial : key === 'nuclearPlant' ? nuclearMaterial : key === 'crystal' ? crystalNodeMaterial : key === 'crystalDrill' ? drillMaterial : material, items.length);
        const extra = [groundGeo, accentGeo, litGeo].map((g, k) => (g ? new THREE.InstancedMesh(g, k === 2 ? litMaterial : k === 1 ? accentMaterial : key === 'oil' ? oilPuddle : key === 'nuclearPlant' ? poolWater : key === 'crystalDrill' ? drillGlow : material, items.length) : null)); // (étape 303 : touches émissives)
        const glow = halo ? new THREE.InstancedMesh(halo, haloMaterial, items.length) : null;
        const tint = new THREE.Color();
        items.forEach(({ x, z, index }, i) => {
          if (extra[1]) extra[1].setColorAt(i, tint.set(colorOf(exploited[index]))); // ses touches prennent la couleur de son exploitant
          mesh.setMatrixAt(i, placeMatrix(key, x, z, index));
          for (const e of extra) e?.setMatrixAt(i, _m);
          if (glow) glow.setMatrixAt(i, _m.setPosition(x, groundY + 0.05, z));
        });
        mesh.frustumCulled = false; // l'enveloppe d'un InstancedMesh ne couvre pas ses instances
        group.add(mesh);
        for (const e of extra) if (e) { e.frustumCulled = false; group.add(e); }
        pickable.push({ mesh, items, key, accent: extra[1], extras: extra.filter(Boolean) });
        if (glow) { glow.frustumCulled = false; glow.renderOrder = 1; group.add(glow); }
      }

      // Étape 295 : une ombre diffuse au sol sous chaque exploitation (rayon : l'emprise de son asset)
      const shaded = [];
      for (const [key, items] of groups) {
        if (!items.some((it) => exploited[it.index] !== undefined)) continue;
        const geo = geometryOf(key).geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox, r = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z) * 1.3;
        for (const it of items) if (exploited[it.index] !== undefined) shaded.push([it.x, it.z, r]);
      }
      if (shaded.length) {
        const { material: bm, geometry: bg } = blobParts();
        const blobs = new THREE.InstancedMesh(bg, bm, shaded.length);
        shaded.forEach(([x, z, r], i) => blobs.setMatrixAt(i, _m.compose(_p.set(x, groundY, z), _q.identity(), _s.set(r, 1, r))));
        blobs.frustumCulled = false; blobs.renderOrder = 1; blobs.userData.noPick = true;
        group.add(blobs);
      }

      // Étape 305 : la roue à aubes des scieries, son axe et la scie (animés dans update : rotation continue)
      const mills = groups.get('forestCut') ?? [];
      if (mills.length > 0) {
        if (!wheelGeo) { wheelGeo = sawmillGeometry('wheel'); geometries.push(wheelGeo); }
        wheels = new THREE.InstancedMesh(wheelGeo, sawMaterial, mills.length);
        wheels.userData.items = mills;
        wheels.frustumCulled = false;
        group.add(wheels);
      }

      // Étape 379 : la roue crantée de la foreuse à cristaux, autour du cristal (animée dans update)
      const drills = groups.get('crystalDrill') ?? [];
      if (drills.length > 0) {
        drillGearGeo ??= sawmillGeometry('gear', CRYSTAL_DRILL);
        drillGears = new THREE.InstancedMesh(drillGearGeo, drillMaterial, drills.length);
        drillGears.userData.items = drills;
        drillGears.frustumCulled = false;
        group.add(drillGears);
      }

      // Étape 332 : la roue en bois en haut du chevalement des mines de charbon (animée dans update)
      const mines = groups.get('coalMine') ?? [];
      if (mines.length > 0) {
        if (!mineWheelGeo) { mineWheelGeo = sawmillGeometry('wheel', MINE); geometries.push(mineWheelGeo); }
        mineWheels = new THREE.InstancedMesh(mineWheelGeo, mineMaterial, mines.length);
        mineWheels.userData.items = mines;
        mineWheels.frustumCulled = false;
        group.add(mineWheels);
      }

      // Balanciers des extracteurs de pétrole (animés dans update)
      const pumps = groups.get('oilPump') ?? [];
      if (pumps.length > 0) {
        if (!beamGeo) { beamGeo = sawmillGeometry('moving', PUMP); beamGeo.setAttribute('link', new THREE.BufferAttribute(PUMP.moving.link, 1)); geometries.push(beamGeo); } // (étape 347)
        if (beamGeo.getAttribute('aAngle')?.count !== pumps.length) beamGeo.setAttribute('aAngle', new THREE.InstancedBufferAttribute(new Float32Array(pumps.length), 1)); // (étape 380 : réutilisé tant que le nombre de pompes ne change pas)
        beams = new THREE.InstancedMesh(beamGeo, pumpMoveMaterial, pumps.length);
        beams.userData.items = pumps;
        pumps.forEach(({ x, z, index }, i) => beams.setMatrixAt(i, placeMatrix('oilPump', x, z, index)));
        beams.frustumCulled = false; group.add(beams);
      }
      // Muraille autour des exploitations des joueurs qui ont « Renforcé les exploitations »
      // (reinforced(o) : 0 rien, 1 muraille, 2 mur métallique du « Blindage des exploitations avancées »)
      for (const lvl of [1, 2]) {
        const walled = [];
        list.forEach((entry, index) => { if (!entry) return; const [, x, z] = entry; const o = exploited[index]; if (o !== undefined && Number(reinforced(o)) === lvl) walled.push({ x, z, o }); });
        if (walled.length === 0) continue;
        const geo = lvl === 2 ? (armorGeo ??= exploitArmorGeometry()) : (wallGeo ??= reinforceWallGeometry());
        const walls = new THREE.InstancedMesh(geo.body, lvl === 1 ? wallMaterial : pumpMaterial, walled.length); // (étape 336 : la muraille en pierre grise ; étape 366 : le blindage, l'acier brillant des exploitations)
        const tops = geo.accent ? new THREE.InstancedMesh(geo.accent, accentMaterial, walled.length) : null; // (étape 214 : touches à la couleur du joueur — plus sur la muraille, étape 336)
        walled.forEach(({ x, z, o }, i) => {
          _m.compose(_p.set(x, groundY, z), _q.identity(), _s.set(1, 1, 1));
          walls.setMatrixAt(i, _m);
          if (tops) { tops.setMatrixAt(i, _m); tops.setColorAt(i, new THREE.Color(colorOf(o))); }
        });
        for (const w of [walls, tops]) if (w) { w.frustumCulled = false; group.add(w); }
      }

      applyHighlight();
      // Copeaux de bois (forêts) et poussière grise (mines) qui s'échappent des ressources exploitées
      for (const [key, mat] of Object.entries(particleMaterials)) {
        const list = (groups.get(key) ?? []).filter((it) => !exhausted.has(it.index)); // (étape 319 : pas sur une exploitation épuisée)
        if (list.length === 0) continue; // (étape 262 : rien pendant l'Obscurité — étape 287 : elles y produisent encore, deux fois moins vite)
        const geo = new THREE.BufferGeometry();
        const PARTICLES = PARTICLE_COUNT[key] ?? PARTICLES_DEFAULT; // (étape 379 : plus pour la foreuse à cristaux)
        const base = new Float32Array(list.length * PARTICLES * 3);
        const rand = new Float32Array(list.length * PARTICLES * 4);
        const prng = mulberry32(99);
        list.forEach(({ x, z }, k) => {
          for (let j = 0; j < PARTICLES; j++) {
            const o = (k * PARTICLES + j);
            base.set([x, groundY, z], o * 3);
            rand.set([prng(), prng(), prng(), prng()], o * 4);
          }
        });
        geo.setAttribute('position', new THREE.BufferAttribute(base, 3)); // (sert de point de départ au shader)
        geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
        geo.setAttribute('aOn', new THREE.BufferAttribute(new Float32Array(list.length * PARTICLES).fill(1), 1)); // (étape 572)
        const points = new THREE.Points(geo, mat);
        points.userData.fogItems = list; points.userData.perItem = PARTICLES;
        points.frustumCulled = false;
        points.renderOrder = 3;
        group.add(points);
      }
      placeFlames(); // (étape 262)
      seenSig = null; // (étape 572 : les nouvelles particules — le brouillard réappliqué à la prochaine image)
    },

    /** Exploitation sélectionnée (indice de ressource et couleur du joueur), ou null. */
    /** Étape 642 : les hologrammes des exploitations COMMANDÉES (ouvriers en route) : list = [{ index, type, x, z }]. */
    setSites(list, hex) {
      siteMat.color.set(hex);
      const keep = new Set();
      for (const s of list) {
        const key = EXPLOITED[s.type];
        if (!key) continue;
        keep.add(s.index);
        if (siteMeshes.has(s.index)) continue;
        const m = new THREE.Mesh(geometryOf(key).geometry, siteMat);
        m.matrixAutoUpdate = false;
        m.matrix.copy(placeMatrix(key, s.x, s.z, s.index));
        m.userData.noPick = true;
        scene.add(m); siteMeshes.set(s.index, m);
      }
      for (const [i, m] of siteMeshes) if (!keep.has(i)) { scene.remove(m); siteMeshes.delete(i); }
    },
    highlight(index, color = null) {
      if (index === hlIndex && color === hlColor) return;
      // L'instance cachée auparavant revient : on reconstruit simplement les matrices via un nouveau set() au besoin
      if (hlIndex !== null && hlIndex !== index) restore(hlIndex);
      hlIndex = index; hlColor = color;
      applyHighlight();
    },

    /**
     * Étape 262 : l'Obscurité commence (true) ou finit (false) — étape 317 : les nodes libres s'entourent d'une lueur violette
     * (elles ne s'exploitent plus), sans changer d'asset.
     */
    setDark(on) {
      on = !!on;
      if (on === dark) return;
      dark = on;
      if (lastArgs) this.set(...lastArgs);
    },
    isDark: () => dark,
    /** Étape 319 : les exploitations épuisées (indices) — elles restent sur la carte, à l'arrêt. */
    setExhausted(indices) {
      const next = new Set((indices ?? []).map(Number));
      if (next.size === exhausted.size && [...next].every((i) => exhausted.has(i))) return;
      exhausted = next;
      if (lastArgs) this.set(...lastArgs);
    },
    isExhausted: (index) => exhausted.has(Number(index)),
    /** Étape 264 : la ressource `index` sort de terre jusqu'à `until` (heure locale, Date.now()). */
    setEmerging(index, until, from = Date.now()) { if (until > Date.now()) emerging.set(index, { from, until, out: false }); },
    isEmerging: (index) => !emerging.get(index)?.out && (emerging.get(index)?.until ?? 0) > Date.now(),
    /** Étape 265 : la ressource `index` s'enfonce dans la terre jusqu'à `until` (puis reste cachée jusqu'à sa disparition). */
    setVanishing(index, until, from = Date.now()) { emerging.set(index, { from, until, out: true }); },
    isVanishing: (index) => !!emerging.get(index)?.out,
    /** Pour animer les copeaux : temps (s), caméra, hauteur du canevas en pixels. À appeler à chaque image. */
    update(seconds, camera, heightPx) {
      if (seenFn && seconds - seenAt > 0.3 && lastArgs) { // (étape 572 : ce qui est sous le brouillard, recalculé 3 fois par seconde)
        seenAt = seconds;
        unseen.clear();
        lastArgs[0].forEach((entry, index) => { if (entry && !seenFn(entry[1], entry[2])) unseen.add(index); });
        const sig = [...unseen].join(',');
        if (sig !== seenSig) {
          seenSig = sig;
          placeFlames();
          for (const c of group.children) {
            const it = c.userData.fogItems; if (!it) continue;
            const on = c.geometry.getAttribute('aOn'), per = c.userData.perItem;
            it.forEach(({ index }, k) => on.array.fill(isSeen(index) ? 1 : 0, k * per, (k + 1) * per));
            on.needsUpdate = true;
          }
        }
      }
      for (const [index, e] of emerging) { // (étape 264-265 : le gisement remonte à la surface — ou s'y enfonce —, en tremblant)
        const t = Math.min(1, Math.max(0, (Date.now() - e.from) / Math.max(1, e.until - e.from)));
        const k = e.out ? 1 - t : t; // (1 : sorti de terre)
        let found = false;
        for (const { mesh, items, key, extras = [] } of pickable) {
          const i = items.findIndex((it) => it.index === index);
          if (i < 0) continue;
          found = true;
          placeMatrix(key, items[i].x, items[i].z, index);
          if (k < 1) {
            _m.decompose(_p, _q, _s);
            const h = (items[i].height ?? 5) * 1.15 + 0.4, up = k * k * (3 - 2 * k), j = t < 1 ? 0.09 : 0;
            _p.y -= h * (1 - up); // (sous la surface : le sol le cache)
            _p.x += Math.sin(seconds * 41) * j; _p.z += Math.cos(seconds * 37) * j;
            _q.multiply(_qj.setFromEuler(_ej.set(Math.sin(seconds * 23) * j * 0.4, 0, Math.cos(seconds * 19) * j * 0.4)));
            _m.compose(_p, _q, _s);
          }
          mesh.setMatrixAt(i, _m);
          mesh.instanceMatrix.needsUpdate = true;
          for (const x of extras) { x.setMatrixAt(i, _m); x.instanceMatrix.needsUpdate = true; } // (étape 269 : ses cristaux lumineux aussi)
        }
        if ((!e.out && t >= 1) || !found) emerging.delete(index); // (enfoncé : il reste caché jusqu'à sa disparition)
      }
      const want = dark ? 1 : 0, fu = flameMaterial.uniforms.uFade; // (les flammes apparaissent et s'éteignent en douceur)
      fu.value += (want - fu.value) * 0.05;
      flameMaterial.uniforms.uTime.value = seconds;
      oilPuddle.uniforms.uTime.value = seconds; // (étape 349 : la flaque de pétrole et ses bulles)
      poolWater.uniforms.uTime.value = seconds; poolWater.uniforms.uDark.value = fu.value; // (étape 356 : l'eau du canal de la centrale ; violette pendant l'Obscurité)
      flameGlow.opacity = fu.value * (0.16 + 0.06 * Math.sin(seconds * 5.3) + 0.04 * Math.sin(seconds * 8.1));
      flames.visible = fu.value > 0.01;
      if (wheels) { // (étape 305 : la roue de la scierie tourne en continu, chacune avec son décalage)
        wheels.userData.items.forEach(({ x, z, index }, i) => {
          if (!isSeen(index)) return; // (étape 572 : sous le brouillard, elle ne tourne pas)
          _q.multiplyQuaternions(_qy.setFromAxisAngle(_yAxis, SAWMILL_YAW), _qz.setFromAxisAngle(_zAxis, -((exhausted.has(index) ? 0 : seconds) * 1.1 + index * 0.7))); // (étape 319 : épuisée, la roue s'arrête) // (étape 306 : l'orientation de la scierie, puis la rotation de la roue)
          wheels.setMatrixAt(i, _m.compose(_p.set(x, groundY + SAWMILL_PIVOT.y, z), _q, _s.set(1, 1, 1)));
        });
        wheels.instanceMatrix.needsUpdate = true;
      }
      if (drillGears) { // (étape 379 : la roue crantée de la foreuse tourne autour de l'axe vertical ; épuisée, elle s'arrête)
        drillGears.userData.items.forEach(({ x, z, index }, i) => {
          if (!isSeen(index)) return; // (étape 572)
          _q.setFromAxisAngle(_yAxis, CRYSTAL_YAW + (exhausted.has(index) ? 0 : seconds) * 0.5 + index * 0.7);
          drillGears.setMatrixAt(i, _m.compose(_p.set(x + CRYSTAL_DRILL_GEAR.x, groundY + CRYSTAL_DRILL_GEAR.y, z + CRYSTAL_DRILL_GEAR.z), _q, _s.set(1, 1, 1)));
        });
        drillGears.instanceMatrix.needsUpdate = true;
      }
      drillGlow.uniforms.uTime.value = seconds; // (étape 379 : la lumière violette pulse)
      if (mineWheels) { // (étape 332 : la roue du chevalement tourne — autour de son axe, le long de x dans l'asset ; épuisée, elle s'arrête)
        const px = MINE_PIVOT.x * Math.cos(MINE_YAW) + MINE_PIVOT.z * Math.sin(MINE_YAW), pz = -MINE_PIVOT.x * Math.sin(MINE_YAW) + MINE_PIVOT.z * Math.cos(MINE_YAW);
        mineWheels.userData.items.forEach(({ x, z, index }, i) => {
          if (!isSeen(index)) return; // (étape 572)
          _q.multiplyQuaternions(_qy.setFromAxisAngle(_yAxis, MINE_YAW), _qz.setFromAxisAngle(_xAxis, (exhausted.has(index) ? 0 : seconds) * 1.6 + index * 0.9));
          mineWheels.setMatrixAt(i, _m.compose(_p.set(x + px, groundY + MINE_PIVOT.y, z + pz), _q, _s.set(1, 1, 1)));
        });
        mineWheels.instanceMatrix.needsUpdate = true;
      }
      if (beams) { // le balancier oscille entre ses deux positions (étape 262 : immobile pendant l'Obscurité ; étape 319 : épuisé), chacun avec son décalage
        const ang = beams.geometry.getAttribute('aAngle');
        // (étape 380 : il ne s'arrête plus pendant l'Obscurité — l'exploitation y produit encore, étape 287 — il y ralentit de moitié, sans à-coup)
        pumpPhase += (dark ? 0.5 : 1) * Math.min(0.1, Math.max(0, seconds - (pumpLast ?? seconds))) * 1.6; pumpLast = seconds;
        beams.userData.items.forEach(({ index }, i) => { if (!isSeen(index)) return; ang.array[i] = exhausted.has(index) ? 0 : PUMP_ANGLE * (0.5 - 0.5 * Math.cos(pumpPhase + index * 1.3)); });
        ang.needsUpdate = true;
      }
      const ppm = heightPx / ((camera.top - camera.bottom) / camera.zoom); // pixels par mètre
      for (const m of Object.values(particleMaterials)) { m.uniforms.uTime.value = seconds; m.uniforms.uPpm.value = ppm; }
    },

    /** Étape 572 : fn(x, z) -> vu (hors du brouillard de guerre) ; sinon ni flammes, ni particules, ni animation. */
    setSeen(fn) { seenFn = fn; seenAt = -Infinity; seenSig = null; },
    /**
     * Étape 651 : le dôme qui enveloppe la ressource (ou l'exploitation) d'indice `index` — son asset réel (corps, touches de
     * couleur, parties lumineuses), au moins jusqu'à sa hauteur déclarée : { r, h } ou null.
     */
    domeOf(index) {
      for (const p of pickable) {
        const i = p.items.findIndex((it) => it.index === index);
        if (i < 0) continue;
        const it = p.items[i], g = geometryOf(p.key), pts = [];
        const m = placeMatrix(p.key, 0, 0, index).clone().setPosition(0, 0, 0);
        for (const geo of [g.geometry, g.accent, g.lit]) if (geo) samplePoints(geo, m, pts);
        pts.push(0, it.height ?? 0, 0);
        return fitDome(pts);
      }
      return null;
    },
    /** Ressource sous un rayon (THREE.Raycaster) : { type, index, x, z, distance } ou null. */
    pick(raycaster) {
      // Ressource libre : une boîte qui recouvre son emprise. Étape 214 : exploitation — il faut toucher l'asset lui-même
      // (pas le sol ni l'air autour), comme les bâtiments
      let best = null;
      for (const { items, mesh, key, accent: acc } of pickable) {
        const exploitedKey = key in EXPLOITED_HEIGHT;
        let hits = null;
        for (const [i, it] of items.entries()) {
          _box.min.set(it.x - R, groundY, it.z - R);
          _box.max.set(it.x + R, groundY + (it.height ?? RESOURCE_INFO[it.type].height), it.z + R);
          if (!raycaster.ray.intersectBox(_box, _hit)) continue;
          let distance = raycaster.ray.origin.distanceTo(_hit);
          if (exploitedKey) {
            hits ??= [mesh, acc, ...(key === 'oilPump' && beams ? [beams] : [])].filter(Boolean).flatMap((m) => raycaster.intersectObject(m, false));
            const h = hits.filter((q) => q.instanceId === (q.object.userData.items ? q.object.userData.items.indexOf(it) : i));
            if (!h.length) continue;
            distance = Math.min(...h.map((q) => q.distance));
          }
          if (!best || distance < best.distance) best = { type: it.type, index: it.index, x: it.x, z: it.z, distance };
        }
      }
      return best;
    },

    dispose() {
      clear();
      scene.remove(group);
      geometries.forEach((g) => g.dispose());
      for (const g of [wallGeo, armorGeo]) { g?.body.dispose(); g?.accent?.dispose(); }
      material.dispose(); litMaterial.dispose(); forestMaterial.dispose(); forestMaterial.userData.tex.dispose(); coalMaterial.dispose(); coalMaterial.userData.tex.dispose(); oilMaterial.dispose(); oilMaterial.userData.tex.dispose(); oilPuddle.dispose(); accentMaterial.dispose(); wallMaterial.dispose(); sawMaterial.dispose(); sawMaterial.userData.tex.dispose(); mineMaterial.dispose(); mineMaterial.userData.tex.dispose(); pumpMaterial.dispose(); pumpMaterial.userData.tex.dispose(); pumpMoveMaterial.dispose();
      haloMaterial.dispose();
      hlMaterial.dispose();
      Object.values(particleMaterials).forEach((m) => m.dispose());
    },
  };
}
