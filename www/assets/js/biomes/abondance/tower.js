// Tour d'influence et caserne (étape 212 : remodelées d'après les miniatures) — low poly, sans texture, aux tons du joueur
// (corps, pierre claire, sombre) avec de l'or et, au dernier niveau de la caserne, des lueurs vertes d'uranium.
//   Tour d'influence : une haute colonne cannelée sur une plate-forme ronde bordée de haies, avec des statues de hérauts ; au
//   sommet, une rotonde à six colonnes sous un dôme abrite une sphère armillaire d'or (ses anneaux tournent).
//   Caserne (elle suit le niveau du centre de commandement, 0 à 4, et grandit : BARRACKS_FOOTPRINT, de 2 à 4,4 m de rayon) :
//     0 : un petit temple carré à quatre colonnes, toit plat ; 1 : un temple rectangulaire à colonnade, de grands engrenages d'or
//     qui tournent sur son flanc ; 2 : un temple rond (tholos) à colonnade sous un dôme, des cheminées qui fument en son centre ;
//     3 : le temple rond sur des pattes d'araignée mécaniques, plantées dans de lourds piliers ; 4 : plus grand, des pattes
//     articulées (il marche), de très hautes cheminées et des lueurs vertes.
// Survol / clic : collider en boîte (l'emprise). Fantôme semi-transparent pour choisir où la poser.

import * as THREE from 'three';
import { setHighlighted } from './highlight.js';
import { meshHitDistance } from './pick-mesh.js';
import { makeRadar, disposeRadar } from './cannon.js';
import { TOWER_RADIUS, barracksFootprint, BUILDING_YAW } from './zones.js';
import { makeBlob } from './building-blobs.js';
import { domeOfNode } from './model-bounds.js'; // (étape 651 : la taille réelle de l'asset, pour le bouclier de Valérion)
import { glowMaterial } from './player-glow.js';
import { BARRACKS0, BARRACKS1, BARRACKS1_WHEELS, BARRACKS1_CHIMNEYS, BARRACKS2, BARRACKS2_CHIMNEYS, BARRACKS2_HEIGHT, BARRACKS3, BARRACKS3_GEAR, BARRACKS3_HEIGHT, BARRACKS4, BARRACKS4_GEAR, BARRACKS4_HEIGHT, BARRACKS4_LEG, BARRACKS4_CHIMNEYS } from './barracks-model.js';
import { PATTERN_HEAD, STEEL_SPEC, STEEL_SHINE, STEEL_DIFFUSE, STEEL_ENV } from './command-center.js';
import { TOWER_MODEL, TOWER_MODEL_HEIGHT, TOWER_MODEL_RADIUS } from './tower-model.js'; // (étape 358 : la tour d'influence, d'après tour-influence.glb)
import { TOWER_ARMOR } from './armor-models.js'; // (étape 366 : le blindage de la tour, d'après blindage-tour-influence.glb)
import { loadTexture, patchShader, bakedAoPick, samplers } from './shader-kit.js'; // (étape 598 : textures et shaders, outils communs)

/*
 * Étape 311 : la CASERNE par défaut (niveau 0) — l'asset importé caserne-00.glb (barracks-model.js) : tout le bâtiment en pierre
 * grise (motif de pierre du centre), les chevalets en bois, deux CIBLES de tir à l'arc (anneaux calculés dans le shader), les
 * bannières à la couleur du joueur ; les ombres cuites (caserne-ao.jpg, déjà à 50 %) sur l'ensemble.
 */
const MODEL_KEYS = ['castle', 'roof', 'wood', 'target', 'banner'];
const MODEL_KEYS1 = ['castle', 'wood', 'target', 'banner', 'bronze', 'black']; // (étape 334 : la caserne de niveau 1)
const MODEL_KEYS2 = ['castle', 'wood', 'target', 'banner', 'black']; // (étape 352 : la caserne de niveau 2)
const MODEL_KEYS3 = ['castle', 'banner', 'black', 'steel', 'bronze']; // (étape 357 : la caserne de niveau 3 ; sa roue d'acier tourne à part)
const MODEL_KEYS4 = ['castle', 'bronze', 'uranium', 'banner']; // (étape 371 : la caserne de niveau 4 ; sa roue et ses pattes à part — étape 523 : + banner, la couleur du joueur)
// Les ombres cuites des casernes et de la tour, dans l'ordre de aoUv.z (1 à 6) : caserne niv. 0, 1 (étape 334), 2 (étape 352),
// 3 (étape 357), la tour d'influence (étape 358 : 5), caserne niv. 4 (étape 371 : 6)
const AO_FILES = ['caserne-ao.jpg', 'caserne-01-ao.jpg', 'caserne-02-ao.jpg', 'caserne-03-ao.jpg', 'tour-ao.jpg', 'caserne-04-ao.jpg'];
const AO_NAMES = ['bakedAo', 'bakedAo1', 'bakedAo2', 'bakedAo3', 'bakedAo4', 'bakedAo5'];
const aoUniforms = () => Object.fromEntries(AO_NAMES.map((n, i) => [n, loadTexture(AO_FILES[i])]));
const TOWER_KEYS = ['castle', 'banner', 'pine', 'bronze']; // (étape 358)
// (étape 315 : le socle de caserne-00 est décalé de 0,29 m vers l'avant dans l'asset — recentré sur la position, comme la sélection ;
// étape 334 : caserne-01, plus profonde vers l'arrière, de 0,71 m)
const MODEL_DZ = -0.29, MODEL_DZ1 = 0.707;
/** Géométrie d'une pièce de l'asset ; `ao` : la texture des ombres cuites (1 : caserne-ao, 2 : caserne-01-ao, 3 : caserne-02-ao, 0 : aucune — les roues). */
function modelGeometry(d, dz = MODEL_DZ, ao = 1) {
  const g = new THREE.BufferGeometry(), pos = d.pos.slice();
  for (let i = 2; i < pos.length; i += 3) pos[i] += dz;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  const uv = new Float32Array((d.ao.length / 2) * 3);
  for (let i = 0, j = 0; i < d.ao.length; i += 2, j += 3) { uv[j] = d.ao[i]; uv[j + 1] = d.ao[i + 1]; uv[j + 2] = ao; }
  g.setAttribute('aoUv', new THREE.BufferAttribute(uv, 3));
  if (d.tgt) { const t = d.tgt.slice(); for (let i = 2; i < t.length; i += 4) t[i] += dz; g.setAttribute('tgt', new THREE.BufferAttribute(t, 4)); g.setAttribute('tAxis', new THREE.BufferAttribute(d.axis, 3)); }
  return g;
}
/** Un matériau de l'asset importé : motif (pierre, bois, cible) puis ombres cuites ; le brouillard de guerre. */
function modelMaterial(kind, color, dark = false) {
  // (étape 334 : le bronze — une couleur, avec un reflet brillant ; le noir — uni)
  const mat = kind === 'bronze' ? new THREE.MeshPhongMaterial({ color, specular: dark ? '#b48cff' : '#ffcf8a', shininess: 60 })
    : kind === 'steel' ? new THREE.MeshPhongMaterial({ color, specular: dark ? '#9a86c8' : new THREE.Color().setRGB(STEEL_SPEC, STEEL_SPEC, STEEL_SPEC * 1.08), shininess: STEEL_SHINE }) // (étape 357 : l'acier brillant, comme aux exploitations ; étape 358 : le même partout)
      : new THREE.MeshLambertMaterial({ color });
  const tone = { castle: 'brickTone(vLocalP, normalize(vLocalN))', roof: 'brickTone(vLocalP, normalize(vLocalN))', wood: 'woodTone(vLocalP, normalize(vLocalN))', target: 'targetTone()' }[kind];
  const tgt = kind === 'target', steel = kind === 'steel';
  mat.onBeforeCompile = (sh) => patchShader(sh, { // (étape 598 : shader-kit)
    uniforms: aoUniforms(),
    vertexHead: `attribute vec3 aoUv;\nvarying vec3 vAoUv;\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;${tgt ? '\nattribute vec4 tgt;\nattribute vec3 tAxis;\nvarying vec4 vTgt;\nvarying vec3 vAxis;' : ''}`,
    vertexMain: `vAoUv = aoUv;\nvLocalP = position;\nvLocalN = normal;${tgt ? '\nvTgt = tgt;\nvAxis = tAxis;' : ''}`,
    fragmentHead: `${PATTERN_HEAD}\n${samplers(AO_NAMES)}\nvarying vec3 vAoUv;${tgt ? `
varying vec4 vTgt;
varying vec3 vAxis;
vec3 targetTone() { // une cible de tir à l'arc : anneaux or, rouge, bleu, noir, blanc (du centre au bord), un filet sombre entre deux
  vec3 d = vLocalP - vTgt.xyz;
  vec3 a = normalize(vAxis);
  float r = length(d - dot(d, a) * a) / vTgt.w;
  float k = floor(r * 5.0), f = fract(r * 5.0);
  vec3 c = k < 1.0 ? vec3(1.0, 0.78, 0.18) : k < 2.0 ? vec3(0.86, 0.16, 0.12) : k < 3.0 ? vec3(0.14, 0.38, 0.86) : k < 4.0 ? vec3(0.08) : vec3(0.95);
  float line = smoothstep(0.0, 0.06, f) * smoothstep(0.0, 0.06, 1.0 - f);
  if (abs(dot(normalize(vLocalN), a)) < 0.5) return vec3(0.78, 0.62, 0.36); // (la tranche : de la paille tressée)
  return c * mix(0.45, 1.0, line);
}` : ''}`,
    // (étape 358 : l'acier — assombri, et le reflet de l'environnement, comme partout)
    color: `${steel ? `diffuseColor.rgb *= ${STEEL_DIFFUSE.toFixed(2)};\n` : ''}${tone ? `diffuseColor.rgb *= ${tone};\n` : ''}${bakedAoPick(AO_NAMES)}\ndiffuseColor.rgb *= mix(1.0, bkAo, min(vAoUv.z, 1.0));`,
    emissive: steel ? `totalEmissiveRadiance += steelEnv(normal, vViewPosition) * ${STEEL_ENV.toFixed(2)};` : '',
  });
  mat.customProgramCacheKey = () => `barracks0-${kind}-371`;
  return mat;
}
/** Les matériaux de l'asset pour une caserne (classique ou obscure) ; la bannière : le matériau `body` (la couleur du joueur). */
function modelMaterials(dark) {
  aoUniforms(); // (les ombres cuites, chargées dès la première caserne, pas au premier rendu)
  const uranium = modelMaterial('uranium', new THREE.Color().setRGB(0.1263, 0.8, 0.1275)); // (étape 371 : l'uranium, vert et légèrement lumineux)
  uranium.emissive.copy(uranium.color).multiplyScalar(0.55);
  return {
    castle: modelMaterial('castle', dark ? '#4a3d5c' : '#c8cacc'),
    roof: modelMaterial('roof', dark ? '#3a2f4a' : '#b4b6b8'),
    wood: modelMaterial('wood', dark ? '#3b2a4c' : '#7a4e2e'),
    target: modelMaterial('target', '#ffffff'),
    bronze: modelMaterial('bronze', dark ? '#6b4a8c' : '#b8743c', dark), // (étape 334)
    black: modelMaterial('black', '#121212'),
    uranium, // (étape 371)
    pine: modelMaterial('pine', new THREE.Color().setRGB(0.0625, 0.1695, 0.1426)), // (étape 358 : la haie de la tour — les sapins de la node forêt)
    steel: modelMaterial('steel', dark ? '#5a4e6e' : new THREE.Color().setRGB(0.444, 0.444, 0.444), dark), // (étape 357 : l'acier de la caserne de niveau 3)
  };
}

export const TOWER_HEIGHT = Math.round(TOWER_MODEL_HEIGHT * 10) / 10; // (étape 358 : l'asset importé)
const POP_S = 0.6;
const KEYS = ['body', 'stone', 'dark', 'gold', 'glow', 'leaf'];
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

function merge(parts) {
  const pos = [], nor = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.computeVertexNormals();
    pos.push(...flat.attributes.position.array);
    nor.push(...flat.attributes.normal.array);
    if (flat !== g) flat.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

/** Hauteur des étiquettes et du collider des casernes, par niveau ; sommets de leurs cheminées (la fumée en sort). */
export const BARRACKS_HEIGHTS = [3.4, 4.2, Math.round(BARRACKS2_HEIGHT * 10) / 10, Math.round(BARRACKS3_HEIGHT * 10) / 10, Math.round(BARRACKS4_HEIGHT * 10) / 10]; // (étape 371 : niveau 4) // (étape 311 : niveau 0, l'asset importé ; étape 334 : niveau 1 ; étape 352 : niveau 2 ; étape 357 : niveau 3)
export const BARRACKS_HEIGHT = BARRACKS_HEIGHTS[0];
const SMOKE = [[], BARRACKS1_CHIMNEYS.map((c) => ({ x: c.x, y: c.y, z: c.z + MODEL_DZ1 })), // (étape 334 : les 2 cheminées de caserne-01)
  BARRACKS2_CHIMNEYS, // (étape 352 : les 3 cheminées de caserne-02, à la place de celles de l'ancien modèle)
  [], // (étape 357 : la caserne de niveau 3 importée n'a pas de cheminée)
  BARRACKS4_CHIMNEYS]; // (étape 371 : les 4 cheminées de caserne-04)
/** Cheminées d'une caserne au niveau `level` : [{ x, y, z }] (par rapport à son centre). */
export const barracksSmoke = (level = 0) => SMOKE[Math.max(0, Math.min(4, level))];
export const BARRACKS_SMOKE_Y = 12.4; // (compatibilité)

function parts() {
  const P = Object.fromEntries(KEYS.map((k) => [k, []]));
  const spins = [];
  const H = {
    P, spins,
    box: (k, w, h, d, x, y, z, ry = 0) => P[k].push(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z)),
    cyl: (k, rt, rb, h, x, y, z, seg = 12, open = false) => P[k].push(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(x, y + h / 2, z)),
    column: (x, z, y0, h, r = 0.18) => {
      P.stone.push(new THREE.BoxGeometry(r * 2.6, 0.12, r * 2.6).translate(x, y0 + 0.06, z));
      P.stone.push(new THREE.CylinderGeometry(r, r * 1.1, h - 0.24, 8).translate(x, y0 + 0.12 + (h - 0.24) / 2, z));
      P.stone.push(new THREE.BoxGeometry(r * 2.8, 0.12, r * 2.8).translate(x, y0 + h - 0.06, z));
    },
    gableRoof: (L, W, h, y, k = 'body', z = 0) => { // toit à deux pans (prisme), le long de X
      const tri = new THREE.Shape().moveTo(-W / 2, 0).lineTo(W / 2, 0).lineTo(0, h).closePath();
      P[k].push(new THREE.ExtrudeGeometry(tri, { depth: L, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-L / 2, y, z));
    },
    chimney: (x, z, y0, top, r = 0.3) => {
      P.stone.push(new THREE.CylinderGeometry(r, r * 1.25, top - y0, 8).translate(x, (top + y0) / 2, z));
      P.body.push(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.3, 8).translate(x, y0 + (top - y0) * 0.7, z)); // bague
      P.dark.push(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.22, 8).translate(x, top - 0.11, z));          // bord noirci
    },
    gear: (x, y, z, r, speed) => { // engrenage d'or sur le flanc (axe x : il tourne face à la caméra de côté)
      const shape = new THREE.Shape();
      const n = Math.max(8, Math.round(r * 10));
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 0.5) / n) * Math.PI * 2, a2 = ((k + 1) / n) * Math.PI * 2;
        for (const [a, rr] of [[a0, r], [a0 + 0.05, r * 1.2], [a1 - 0.05, r * 1.2], [a1, r], [a2, r]]) { const px = Math.cos(a) * rr, py = Math.sin(a) * rr; if (!k && a === a0) shape.moveTo(px, py); else shape.lineTo(px, py); }
      }
      const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true); shape.holes.push(hole);
      spins.push({ key: 'gold', geo: new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.06).rotateY(Math.PI / 2), x, y, z, axis: 'x', speed });
    },
    /** Temple rond : marches, colonnade, cella, entablement, dôme (avec oculus) ; renvoie le haut du dôme. */
    tholos: (R, colH, y0, n = 14, domeK = 'stone', oculus = true) => {
      for (let k = 0; k < 3; k++) P.stone.push(new THREE.CylinderGeometry(R + 0.45 - k * 0.2, R + 0.5 - k * 0.2, 0.2, 18).translate(0, y0 + 0.1 + k * 0.2, 0));
      const top = y0 + 0.6;
      P.body.push(new THREE.CylinderGeometry(R * 0.72, R * 0.72, colH, 16).translate(0, top + colH / 2, 0)); // cella
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; H.column(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, top, colH, R * 0.065); }
      P.stone.push(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.35, 18).translate(0, top + colH + 0.17, 0));          // entablement
      P.body.push(new THREE.CylinderGeometry(R + 0.12, R + 0.12, 0.16, 18).translate(0, top + colH + 0.42, 0));         // frise (couleur du joueur)
      const dy = top + colH + 0.5;
      P[domeK].push(new THREE.SphereGeometry(R, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1).translate(0, dy, 0));
      if (oculus) P.dark.push(new THREE.CircleGeometry(R * 0.22, 12).rotateX(-Math.PI / 2).translate(0, dy + R * 0.62 - 0.03, 0));
      for (const a of [Math.PI / 2 - 0.35, Math.PI / 2 + 0.35]) P.body.push(new THREE.BoxGeometry(0.42, colH * 0.6, 0.05).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * (R * 0.93 + 0.05), top + colH * 0.55, Math.sin(a) * (R * 0.93 + 0.05))); // bannières
      return dy + R * 0.62;
    },
  };
  return H;
}

/** Un segment (pavé) de p à q, d'épaisseur t. */
function limb(p, q, t, arr) {
  const d = new THREE.Vector3().subVectors(q, p);
  const g = new THREE.BoxGeometry(t, d.length(), t).translate(0, d.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  arr.push(g.translate(p.x, p.y, p.z));
}
/**
 * Pattes robotiques d'araignée (étape 162 : à part, pour les animer quand la caserne marche) : UNE patte dans son repère
 * (hanche à l'origine, tournée vers +x : genou relevé, pied au sol) ; `at` dit où poser les n pattes. K : leur taille.
 */
function spiderLegs(R, hipY, n = 6, K = 1, glow = false) {
  const ls = [], ld = [], lg = [];
  const hip = new THREE.Vector3(0, 0, 0), knee = new THREE.Vector3(0.9 * K, 1.0 * K, 0), foot = new THREE.Vector3(1.5 * K, 0.05 - hipY, 0);
  limb(hip, knee, 0.34 * K, ls);
  limb(knee, foot, 0.26 * K, ls);
  ld.push(new THREE.SphereGeometry(0.24 * K, 6, 4), new THREE.SphereGeometry(0.21 * K, 6, 4).translate(knee.x, knee.y, knee.z));
  ld.push(new THREE.CylinderGeometry(0.2 * K, 0.3 * K, 0.14, 6).translate(foot.x, foot.y + 0.01, 0)); // pied
  if (glow) lg.push(new THREE.BoxGeometry(0.1, 0.1, 0.32 * K).translate(knee.x, knee.y + 0.18 * K, 0)); // lueur au genou
  const at = [];
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + Math.PI / n; at.push({ a, x: Math.cos(a) * (R - 0.1), y: hipY, z: Math.sin(a) * (R - 0.1), foot: [Math.cos(a) * (R - 0.1 + 1.5 * K), Math.sin(a) * (R - 0.1 + 1.5 * K)] }); }
  return { stone: merge(ls), dark: merge(ld), glow: merge(lg), at };
}

function barracksGeometries(level = 0) {
  if (level <= 0) { // (étape 311 : l'asset importé)
    const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins: [], legs: null, model: Object.fromEntries(MODEL_KEYS.map((k) => [k, modelGeometry(BARRACKS0[k])])) };
  }
  if (level === 1) { // (étape 334 : l'asset importé caserne-01 ; ses deux roues de bronze tournent, sans ombres cuites)
    const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    const spins = BARRACKS1_WHEELS.map((w, k) => ({ key: 'bronze', geo: modelGeometry(BARRACKS1[`wheel${k}`], 0, 0), x: w.x, y: w.y, z: w.z + MODEL_DZ1, axis: 'x', speed: -0.9 }));
    return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins, legs: null, model: Object.fromEntries(MODEL_KEYS1.map((k) => [k, modelGeometry(BARRACKS1[k], MODEL_DZ1, 2)])) };
  }
  if (level === 4) { // (étape 371 : l'asset importé caserne-04 — sa roue crantée tourne ; ses huit pattes (une patte, copiée) marchent)
    const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    const spins = [{ key: 'steel', geo: modelGeometry(BARRACKS4.gear, 0, 0), x: BARRACKS4_GEAR.x, y: BARRACKS4_GEAR.y, z: BARRACKS4_GEAR.z, axis: 'y', speed: 0.45 }];
    const P = BARRACKS4_LEG.pivot;
    const legs = { stone: modelGeometry(BARRACKS4.leg, 0, 6), dark: empty(), glow: modelGeometry(BARRACKS4.legGlow, 0, 6), key: 'steel', glowKey: 'uranium', at: BARRACKS4_LEG.angles.map((a) => ({ a, x: Math.cos(a) * P.x, y: P.y, z: Math.sin(a) * P.x })) };
    return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins, legs, model: Object.fromEntries(MODEL_KEYS4.map((k) => [k, modelGeometry(BARRACKS4[k], 0, 6)])) };
  }
  if (level === 3) { // (étape 357 : l'asset importé caserne-03, recentré ; sa grande roue crantée d'acier tourne sans fin autour de l'axe vertical)
    const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    const spins = [{ key: 'steel', geo: modelGeometry(BARRACKS3.gear, 0, 0), x: BARRACKS3_GEAR.x, y: BARRACKS3_GEAR.y, z: BARRACKS3_GEAR.z, axis: 'y', speed: 0.45 }];
    return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins, legs: null, model: Object.fromEntries(MODEL_KEYS3.map((k) => [k, modelGeometry(BARRACKS3[k], 0, 4)])) };
  }
  if (level === 2) { // (étape 352 : l'asset importé caserne-02, centré)
    const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins: [], legs: null, model: Object.fromEntries(MODEL_KEYS2.map((k) => [k, modelGeometry(BARRACKS2[k], 0, 3)])) };
  }
  const H = parts(), P = H.P;
  let legs = null;
  if (level <= 0) {
    // Petit temple carré à quatre colonnes, toit plat (un petit fronton en façade)
    for (let k = 0; k < 3; k++) H.box('stone', 3.4 - k * 0.3, 0.2, 3.4 - k * 0.3, 0, k * 0.2, 0);
    H.box('dark', 1.5, 2.0, 1.4, 0, 0.6, -0.2); // cella (ombre)
    for (const [x, z] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) H.column(x, z, 0.6, 2.1);
    H.box('body', 2.9, 0.35, 2.9, 0, 2.7, 0);
    H.box('stone', 3.0, 0.22, 3.0, 0, 3.05, 0);
    const tri = new THREE.Shape().moveTo(-1.45, 0).lineTo(1.45, 0).lineTo(0, 0.45).closePath();
    P.body.push(new THREE.ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false }).translate(0, 3.27, 1.38));
    H.box('body', 0.5, 1.1, 0.04, 0, 1.3, 0.52); // bannière à l'entrée
  } else if (level === 1) {
    // Temple rectangulaire à colonnade ; sur son flanc, de grands engrenages d'or qui tournent et des tuyaux
    for (let k = 0; k < 3; k++) H.box('stone', 5.6 - k * 0.3, 0.2, 4.0 - k * 0.3, 0, k * 0.2, 0);
    H.box('dark', 3.6, 2.3, 2.0, 0, 0.6, 0);
    for (const x of [-2.2, -1.1, 0, 1.1, 2.2]) for (const z of [-1.5, 1.5]) H.column(x, z, 0.6, 2.4);
    for (const z of [-0.5, 0.5]) for (const x of [-2.2, 2.2]) H.column(x, z, 0.6, 2.4);
    H.box('body', 5.1, 0.38, 3.6, 0, 3.0, 0);
    H.gableRoof(5.3, 3.8, 1.0, 3.38, 'body');
    for (const sx of [1, -1]) { H.gear(sx * 2.75, 1.9, -0.4, 1.0, 0.55 * sx); H.gear(sx * 2.8, 3.2, 0.9, 0.55, -1.0 * sx); }
    H.cyl('gold', 0.08, 0.08, 2.6, 2.7, 0.6, 1.4, 6); H.cyl('gold', 0.08, 0.08, 2.2, 2.6, 0.6, -1.3, 6);
    H.chimney(1.4, -1.0, 3.6, 4.9, 0.22);
    for (const x of [-0.55, 0.55]) H.box('body', 0.4, 1.3, 0.04, x, 1.3, 1.53);
  } else if (level === 2) {
    // Temple rond sous un dôme : au centre, des cheminées qui fument
    const top = H.tholos(2.9, 2.4, 0, 16, 'stone', true);
    H.chimney(-0.6, -0.2, top - 0.6, 6.9, 0.28); H.chimney(0.6, 0.2, top - 0.6, 7.3, 0.28);
    H.gear(0, top - 0.2, 0, 0.5, 0.6); // (le mécanisme qui dépasse de l'oculus)
  } else {
    // Niveaux 3 et 4 : le temple rond sur des pattes d'araignée mécaniques
    const big = level >= 4;
    const R = big ? 3.3 : 2.8, lift = big ? 2.6 : 2.0, K = big ? 1.9 : 1.5;
    P.dark.push(new THREE.CylinderGeometry(R * 0.85, R * 0.6, 0.9, 14).translate(0, lift - 0.2, 0)); // ventre mécanique
    H.gear(R * 0.62, lift - 0.25, 0, 0.55, 0.9); H.gear(-R * 0.62, lift - 0.25, 0, 0.55, -0.9);
    const top = H.tholos(R, big ? 2.4 : 2.0, lift, 12, big ? 'gold' : 'stone', false);
    legs = spiderLegs(R * 0.95, lift + 0.2, 6, K, big);
    if (!big) for (const p of legs.at) P.stone.push(new THREE.BoxGeometry(1.0, 1.1, 1.0).translate(p.foot[0], 0.55, p.foot[1])); // piliers d'ancrage (il ne marche pas encore)
    if (big) {
      for (const [x, z, t] of [[-1.0, -0.5, 11.2], [1.0, -0.5, 11.8], [0, 0.7, 12.4]]) H.chimney(x, z, top - 0.5, t, 0.4);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; P.glow.push(new THREE.BoxGeometry(0.35, 0.16, 0.08).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * R * 0.7, lift - 0.15, Math.sin(a) * R * 0.7)); } // évents verts
    } else H.chimney(0, 0, top - 0.5, 9.0, 0.36);
  }
  return { ...Object.fromEntries(KEYS.map((k) => [k, merge(P[k])])), spins: H.spins, legs };
}

/**
 * Étape 358 : la TOUR D'INFLUENCE d'après tour-influence.glb (tower-model.js) — pierre grise, haie de sapins, bronze brillant,
 * bannières à la couleur du joueur ; ses ombres cuites (tour-ao.jpg).
 */
function towerGeometries() {
  const empty = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  return { ...Object.fromEntries(KEYS.map((k) => [k, empty()])), spins: [], legs: null, model: Object.fromEntries(TOWER_KEYS.map((k) => [k, modelGeometry(TOWER_MODEL[k], 0, 5)])) };
}
/** (Ancienne tour d'influence, procédurale, jusqu'à l'étape 357 : colonne cannelée, rotonde et sphère armillaire d'or au sommet.) */
function towerGeometriesOld() {
  const H = parts(), P = H.P;
  H.cyl('stone', 2.0, 2.05, 0.2, 0, 0, 0, 20);                                         // plate-forme ronde
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.3) continue; H.box('leaf', 0.72, 0.42, 0.34, Math.cos(a) * 1.85, 0.2, Math.sin(a) * 1.85, -a + Math.PI / 2); } // haie
  H.cyl('stone', 0.95, 1.05, 0.55, 0, 0.2, 0, 14);                                      // socle
  H.cyl('body', 0.62, 0.7, 4.8, 0, 0.75, 0, 14);                                        // le fût
  for (const y of [1.6, 3.2, 4.8]) H.cyl('stone', 0.74, 0.74, 0.18, 0, 0.75 + y - 1.0, 0, 14); // bandeaux sculptés
  H.box('dark', 0.5, 0.9, 0.06, 0, 0.75, 0.68);                                          // porte
  H.box('body', 0.34, 1.3, 0.04, 0.42, 3.4, 0.55, -0.6);                                 // bannière
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; H.cyl('stone', 0.14, 0.16, 0.9, Math.cos(a) * 1.25, 0.2, Math.sin(a) * 1.25, 6); P.stone.push(new THREE.SphereGeometry(0.12, 6, 4).translate(Math.cos(a) * 1.25, 1.22, Math.sin(a) * 1.25)); } // hérauts
  const y0 = 5.55;
  H.cyl('stone', 0.95, 0.85, 0.2, 0, y0, 0, 14);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; H.column(Math.cos(a) * 0.72, Math.sin(a) * 0.72, y0 + 0.2, 1.1, 0.08); }
  H.cyl('stone', 0.95, 0.95, 0.16, 0, y0 + 1.3, 0, 14);
  P.body.push(new THREE.SphereGeometry(0.9, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, y0 + 1.46, 0)); // dôme
  H.cyl('gold', 0.05, 0.05, 0.5, 0, y0 + 2.3, 0, 6);
  P.gold.push(new THREE.SphereGeometry(0.18, 10, 8).translate(0, y0 + 0.78, 0));      // la lentille d'or
  H.spins.push({ key: 'gold', geo: new THREE.TorusGeometry(0.4, 0.035, 5, 18), x: 0, y: y0 + 0.78, z: 0, axis: 'y', speed: 0.8 });
  H.spins.push({ key: 'gold', geo: new THREE.TorusGeometry(0.32, 0.03, 5, 16).rotateX(Math.PI / 2), x: 0, y: y0 + 0.78, z: 0, axis: 'y', speed: -1.1 });
  return { ...Object.fromEntries(KEYS.map((k) => [k, merge(P[k])])), spins: H.spins, legs: null };
}

/** Socle du renforcement des tours d'influence (étape 214). */
const PLINTH_H = 1.5;
let plinthGeo = null, armorGeo = null; // (étape 366 : armorGeo — le blindage importé ; plinthGeo : l'ancien socle, plus utilisé)
function reinforcedPlinth() {
  const H = parts(), P = H.P;
  H.cyl('stone', 2.5, 2.7, 0.8, 0, 0, 0, 20);                // gradin du bas
  H.cyl('dark', 2.52, 2.52, 0.12, 0, 0.8, 0, 20);              // joint
  H.cyl('stone', 2.15, 2.3, PLINTH_H - 0.92, 0, 0.92, 0, 20); // gradin du haut (la tour se pose dessus)
  H.cyl('body', 2.18, 2.18, 0.14, 0, PLINTH_H - 0.3, 0, 20);   // frise à la couleur du joueur
  for (let k = 0; k < 8; k++) {                                  // contreforts
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    H.box('stone', 0.5, PLINTH_H, 0.6, Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5, -a);
    H.box('dark', 0.56, 0.12, 0.66, Math.cos(a) * 2.5, PLINTH_H - 0.06, Math.sin(a) * 2.5, -a);
  }
  for (let k = 0; k < 4; k++) H.box('stone', 1.2, PLINTH_H - (k + 1) * (PLINTH_H / 5), 0.35, 0, 0, 2.6 + k * 0.3); // escalier, côté caméra
  const K = (TOWER_MODEL_RADIUS + 0.15) / 2.15; // (étape 358 : élargi sous la nouvelle tour, dont la plate-forme est plus large)
  return Object.fromEntries(KEYS.map((k) => [k, merge(P[k]).scale(K, 1, K)]));
}

let shared = null;
const sharedBarracks = new Map(); // niveau -> géométries
function sharedGeometries(type = null, level = 0) {
  if (type === 'barracks') { if (!sharedBarracks.has(level)) sharedBarracks.set(level, barracksGeometries(level)); return sharedBarracks.get(level); }
  return (shared ??= towerGeometries());
}

function tones(hex, dark = false) {
  const base = new THREE.Color(hex);
  const hsl = {};
  base.getHSL(hsl);
  if (dark) return { // (étape 272 : la caserne obscure — pierre noire violacée, bronze violet, lueurs violettes ; la couleur du joueur reste)
    body: base.clone(),
    stone: new THREE.Color('#3a2f4a'),
    dark: new THREE.Color('#17111f'),
    gold: new THREE.Color('#9a6cf6'),
    glow: new THREE.Color('#b47cff'),
    leaf: new THREE.Color('#3b2a4c'),
  };
  return {
    body: base.clone(),
    stone: new THREE.Color().setHSL(hsl.h, hsl.s * 0.55, Math.min(0.8, hsl.l + 0.18)),
    dark: new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l * 0.45),
    gold: new THREE.Color('#d8b04a'),
    glow: new THREE.Color('#7dff5a'),
    leaf: new THREE.Color('#4f7d3a'),
  };
}
const material = (k, c) => new THREE.MeshLambertMaterial({ color: c, ...(k === 'glow' ? { emissive: c, emissiveIntensity: 0.9 } : {}), ...(k === 'gold' ? { emissive: new THREE.Color('#5a3d0a'), emissiveIntensity: 0.25 } : {}) });
/** Emprise (rayon, m) d'une tour ou d'une caserne au niveau `level`. */
const footprintOf = (it) => (it.type === 'barracks' ? barracksFootprint(it.level ?? 0) : TOWER_RADIUS);

export function createTowers({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const items = new Map(); // id -> { node, materials, age, owner, x, z }

  // Fantôme : la tour à poser, semi-transparente (couleur du joueur, ou rouge si l'emplacement est impossible)
  const ghostMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false });
  const ghost = new THREE.Group();
  ghost.visible = false;
  ghost.rotation.y = BUILDING_YAW;
  scene.add(ghost);
  const siteMat = new THREE.MeshLambertMaterial({ color: '#3ddc6a', transparent: true, opacity: 0.5, depthWrite: false }); // (étape 642 : les hologrammes des bâtiments commandés)
  const sites = new Map(); // clé -> groupe

  /** Les pattes d'araignée d'une caserne (niveaux 3 et 4) : un groupe par patte, pivot à la hanche (pour la marche). */
  function makeLegs(geo, materials) {
    if (!geo.legs) return null;
    const g = new THREE.Group();
    for (const p of geo.legs.at) {
      const leg = new THREE.Group();
      leg.add(new THREE.Mesh(geo.legs.stone, materials[geo.legs.key ?? 'stone'] ?? materials.stone)); // (étape 371 : la patte importée, en acier)
      if (geo.legs.dark.attributes.position.count) leg.add(new THREE.Mesh(geo.legs.dark, materials.dark));
      if (geo.legs.glow.attributes.position.count) leg.add(new THREE.Mesh(geo.legs.glow, materials[geo.legs.glowKey ?? 'glow'] ?? materials.glow)); // (étape 373 : la lueur d'uranium du pied suit la patte)
      leg.position.set(p.x, p.y, p.z);
      leg.rotation.y = -p.a;
      leg.userData.base = { a: -p.a, y: p.y };
      g.add(leg);
    }
    return g;
  }
  /** La coque (tout sauf les pattes) : un maillage par matériau, plus les pièces qui tournent (engrenages, anneaux). */
  function makeShell(geo, materials) {
    const shell = new THREE.Group();
    for (const k of KEYS) if (geo[k].attributes.position.count) shell.add(new THREE.Mesh(geo[k], materials[k]));
    if (geo.model) for (const k of Object.keys(geo.model)) shell.add(new THREE.Mesh(geo.model[k], k === 'banner' ? materials.body : materials[k] ?? materials.stone)); // (étape 311)
    shell.userData.spins = geo.spins.map((sp) => {
      const m = new THREE.Mesh(sp.geo, materials[sp.key] ?? materials.stone /* (étape 339 : l’hologramme) */);
      m.position.set(sp.x, sp.y, sp.z);
      shell.add(m);
      return { m, axis: sp.axis, speed: sp.speed };
    });
    return shell;
  }
  function build(it, geo) {
    if (it.shell) it.node.remove(it.shell);
    if (it.legs) it.node.remove(it.legs);
    it.shell = makeShell(geo, it.materials);
    it.legs = makeLegs(geo, it.materials);
    it.node.add(it.shell);
    if (it.legs) it.node.add(it.legs);
    if (it.blob) it.node.remove(it.blob);
    it.blob = makeBlob(footprintOf(it) * 1.4); // (étape 295 : ombre diffuse au sol)
    it.node.add(it.blob);
  }
  function add(t, hex, animate) {
    const geo = sharedGeometries(t.type, t.level ?? 0);
    const materials = Object.fromEntries(Object.entries(tones(hex, !!t.dark)).map(([k, c]) => [k, material(k, c)]));
    glowMaterial(materials.body); // (étape 303 : la couleur du joueur, émissive)
    if (t.dark) { materials.gold.emissive.set('#4a1f9a'); materials.gold.emissiveIntensity = 0.5; } // (étape 272 : le bronze violet luit un peu)
    materials.stone.side = THREE.DoubleSide;
    Object.assign(materials, modelMaterials(!!t.dark)); // (étape 311 : l'asset du niveau 0 ; étape 358 : la tour d'influence aussi)
    const node = new THREE.Group();
    node.position.set(t.x, groundY, t.z);
    node.rotation.y = BUILDING_YAW; // (étape 293 : de trois quarts face à la caméra)
    if (animate) node.scale.set(0.6, 0.001, 0.6);
    group.add(node);
    const it = { node, materials, age: animate ? 0 : POP_S, owner: t.owner, x: t.x, z: t.z, type: t.type ?? null, level: t.level ?? 0, legs: null, shell: null, gait: 0 };
    build(it, geo);
    items.set(t.id, it);
  }
  function remove(id) {
    const it = items.get(id);
    if (!it) return;
    group.remove(it.node);
    Object.values(it.materials).forEach((m) => m.dispose());
    disposeRadar(it.radar);
    items.delete(id);
  }
  let clock = 0;

  return {
    /** Toutes les tours : [{ id, owner, x, z }] ; colorOf(idJoueur) donne la couleur. */
    set(list, colorOf, animate = true) {
      const seen = new Set();
      for (const t of list) {
        seen.add(t.id);
        const it = items.get(t.id);
        if (it && it.type === 'barracks' && (it.x !== t.x || it.z !== t.z)) { it.x = t.x; it.z = t.z; it.node.position.set(t.x, groundY, t.z); } // (étape 162 : une caserne marche)
        else if (it && (it.x !== t.x || it.z !== t.z)) remove(t.id); // replacée ailleurs : elle réapparaît à sa nouvelle place
        else if (it && it.type === 'barracks' && it.level !== (t.level ?? 0)) { // caserne : le centre a évolué -> son nouvel asset
          it.level = t.level ?? 0;
          build(it, sharedGeometries('barracks', it.level));
          it.age = POP_S * 0.35; // (petit rebond)
        }
        if (!items.has(t.id)) add(t, colorOf(t.owner), animate);
        // Étape 140 : en chantier (`building`), l'asset est caché (l'échafaudage le remplace) mais reste survolable et
        // attaquable (ses PV montent pendant la construction) ; fini, il apparaît avec son petit rebond
        const cur = items.get(t.id), vis = !t.building;
        if (cur && cur.node.visible !== vis) { cur.node.visible = vis; if (vis) cur.age = 0; }
      }
      for (const id of [...items.keys()]) if (!seen.has(id)) remove(id);
    },
    /**
     * « Renforcement des tours d'influence » (étape 214 : adapté à la nouvelle tour) : un grand socle rond à deux gradins, contreforts
     * et escalier, sur lequel la tour (avec sa plate-forme et sa haie) est relevée — plus haute, plus imposante.
     */
    setReinforced(id, on) {
      const it = items.get(id);
      if (!it || !!it.plinth === on) return;
      if (on) { // (étape 366 : le blindage d'acier importé, autour de la tour — elle n'est plus surélevée)
        armorGeo ??= modelGeometry({ ...TOWER_ARMOR, ao: new Float32Array((TOWER_ARMOR.pos.length / 3) * 2) }, 0, 0);
        it.plinth = new THREE.Mesh(armorGeo, it.materials.steel);
        it.node.add(it.plinth);
        it.lift = 0;
      } else { it.node.remove(it.plinth); it.plinth = null; it.lift = 0; }
      it.shell.position.y = it.lift;
      if (it.radar) it.radar.position.y = TOWER_HEIGHT + 0.1 + it.lift;
    },

    /** Radar anti-missile nucléaire au centre du sommet de la tour (on = true), à la couleur `hex` ; `t` (s) fait tourner la parabole. */
    setAntinuke(id, on, hex, t = 0) {
      const it = items.get(id);
      if (!it) return;
      if (on && !it.radar) { it.radar = makeRadar(hex); it.radar.scale.setScalar(1.2); it.radar.position.set(0, it.type === 'barracks' ? (BARRACKS_HEIGHTS[it.level] ?? 4) + 0.2 : TOWER_HEIGHT + 0.1 + (it.lift ?? 0), 0); it.node.add(it.radar); }
      if (!on && it.radar) { it.node.remove(it.radar); disposeRadar(it.radar); it.radar = null; }
      if (it.radar) it.radar.rotation.y = t * 0.9;
    },
    positionOf(id) { const it = items.get(id); return it ? { x: it.x, z: it.z } : null; },
    /** Étape 651 : le dôme qui enveloppe cette tour ou cette caserne (pattes, plinthe, radar compris) : { r, h } ou null. */
    domeOf(id) { return domeOfNode(items.get(id)?.node); },
    /** Étape 162 : une caserne qui marche — sa position à cette image, et l'animation de ses pattes (`walking`, vers `dir` rad). */
    setPosition(id, x, z) { const it = items.get(id); if (!it) return; it.x = x; it.z = z; it.node.position.set(x, groundY, z); },
    setWalking(id, walking, dt) {
      const it = items.get(id);
      if (!it?.legs) return;
      if (walking) it.gait += dt * 3.2; // (étape 372 : des pas plus lents — avant 5,5 ; un gros insecte qui avance lentement)
      const w = walking ? 1 : 0;
      it.walkBlend = (it.walkBlend ?? 0) + (w - (it.walkBlend ?? 0)) * Math.min(1, dt * 6);
      const b = it.walkBlend;
      it.legs.children.forEach((leg, k) => {
        const ph = it.gait + (k % 2) * Math.PI; // marche en trépied : une patte sur deux en même temps
        leg.rotation.y = leg.userData.base.a + Math.sin(ph) * 0.16 * b;      // la patte balaie vers l'avant puis l'arrière (étape 372 : moins d'angle — avant 0,32)
        leg.rotation.z = Math.max(0, Math.sin(ph)) * 0.11 * b;               // et se lève pendant qu'elle avance (avant 0,22)
      });
      // Le bâtiment se balance un peu à chaque pas
      const bob = Math.abs(Math.sin(it.gait)) * 0.07 * b; // (étape 372 : plus doux)
      it.shell.position.y = bob;
      it.legs.position.y = bob;
    },
    /** Tour sélectionnée (couleurs vives, légèrement transparente), ou null. */
    highlight(id, color = null) { for (const [k, it] of items) setHighlighted(Object.values(it.materials), k === id, color); },

    /** Tour sous un rayon : { id, owner, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      for (const [id, it] of items) {
        const r = footprintOf(it) * 1.3; // (étape 293 : l'asset est tourné)
        _box.min.set(it.x - r, groundY, it.z - r);
        _box.max.set(it.x + r, groundY + (it.type === 'barracks' ? BARRACKS_HEIGHTS[it.level] ?? BARRACKS_HEIGHT : TOWER_HEIGHT + (it.lift ?? 0)), it.z + r);
        if (!raycaster.ray.intersectBox(_box, _hit)) continue;
        // (étape 213 : il faut toucher l'asset lui-même ; en chantier — asset caché — la boîte suffit)
        const distance = it.node.visible ? meshHitDistance(raycaster, it.node) : raycaster.ray.origin.distanceTo(_hit);
        if (distance === Infinity) continue;
        if (!best || distance < best.distance) best = { id, owner: it.owner, x: it.x, z: it.z, distance };
      }
      return best;
    },

    /** Fantôme de la tour (ou de la caserne : type 'barracks') à poser en (x, z) ; `ok` : emplacement possible. hideGhost() le cache. */
    showGhost(x, z, hex, ok, type = null, level = 0) {
      if (ghost.userData.type !== type || ghost.userData.level !== level) { ghost.clear(); ghost.userData.type = type; ghost.userData.level = level; }
      if (ghost.children.length === 0) { const geo = sharedGeometries(type, level); const all = Object.fromEntries(KEYS.map((k) => [k, ghostMat])); ghost.add(makeShell(geo, all)); const lg = makeLegs(geo, all); if (lg) ghost.add(lg); }
      ghost.position.set(x, groundY, z);
      ghostMat.color.set(ok ? hex : '#ff3b30');
      ghost.visible = true;
    },
    hideGhost() { ghost.visible = false; },
    /**
     * Étape 642 : les hologrammes des bâtiments COMMANDÉS (ouvriers en route : la construction n'a pas commencé) — restés là où
     * ils ont été posés : list = [{ key, x, z, type, level }] ; ceux qui n'y sont plus disparaissent.
     */
    setSites(list, hex) {
      siteMat.color.set(hex);
      const keep = new Set();
      for (const s of list) {
        keep.add(s.key);
        let g = sites.get(s.key);
        if (g && (g.userData.type !== s.type || g.userData.level !== s.level)) { scene.remove(g); sites.delete(s.key); g = null; }
        if (!g) {
          g = new THREE.Group();
          g.rotation.y = BUILDING_YAW;
          g.userData = { type: s.type, level: s.level };
          const geo = sharedGeometries(s.type, s.level), all = Object.fromEntries(KEYS.map((k) => [k, siteMat]));
          g.add(makeShell(geo, all)); const lg = makeLegs(geo, all); if (lg) g.add(lg);
          g.traverse((o) => { o.userData.noPick = true; });
          scene.add(g); sites.set(s.key, g);
        }
        g.position.set(s.x, groundY, s.z);
      }
      for (const [k, g] of sites) if (!keep.has(k)) { scene.remove(g); sites.delete(k); }
    },

    update(dt) {
      clock += dt;
      for (const it of items.values()) {
        if (it.node.visible) for (const sp of it.shell.userData.spins) sp.m.rotation[sp.axis] = clock * sp.speed;
        if (it.age >= POP_S) continue;
        it.age += dt;
        const e = easeOutBack(Math.min(1, it.age / POP_S));
        it.node.scale.set(0.6 + 0.4 * Math.min(1, e), Math.max(0.001, e), 0.6 + 0.4 * Math.min(1, e));
      }
    },

    dispose() {
      for (const id of [...items.keys()]) remove(id);
      scene.remove(group, ghost);
      for (const g of sites.values()) scene.remove(g);
      sites.clear(); siteMat.dispose();
      ghostMat.dispose();
      const free = (g) => { for (const k of KEYS) g[k].dispose(); if (g.model) for (const k of Object.keys(g.model)) g.model[k].dispose(); g.spins.forEach((sp) => sp.geo.dispose()); if (g.legs) { g.legs.stone.dispose(); g.legs.dark.dispose(); g.legs.glow.dispose(); } };
      if (shared) { free(shared); shared = null; }
      for (const g of sharedBarracks.values()) free(g);
      sharedBarracks.clear();
      if (plinthGeo) { for (const k of KEYS) plinthGeo[k].dispose(); plinthGeo = null; }
      if (armorGeo) { armorGeo.dispose(); armorGeo = null; }
    },
  };
}
