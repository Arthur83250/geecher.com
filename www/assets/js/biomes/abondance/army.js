// Armée : quelques petits bonshommes ultra simplifiés autour d'une grande bannière, de la taille d'une zone de node.
// Low poly, AUCUNE texture : tout est à la couleur du joueur (deux tons : bonshommes + drapeau, mât plus sombre).
// Formes communes à toutes les armées (construites une seule fois) ; seules les matières changent d'un joueur à l'autre.
// Survol / clic : collider en boîte carrée qui recouvre toute l'armée (pas la forme 3D).

import * as THREE from 'three';
import { glowMaterial, restoreGlow } from './player-glow.js';
import { meshHitDistance } from './pick-mesh.js';
import { WARRIOR, GUNNER, SABOTEUR, WORKER, MINE_MODEL, TURRET, TURRET_BALL_R, TURRET_HEAD_Y, TURRET_MUZZLES } from './army-models.js';
import { WARRIOR_HD } from './warrior-hd-model.js'; // (étape 793 : le guerrier détaillé)
import { addTint } from './army-tint.js';
import { TROLL_MODEL } from './troll-model.js'; // (étape 646 : le géant articulé)
import { setHighlighted } from './highlight.js';
import { loadTexture } from './shader-kit.js'; // (étape 611 : les textures de l'ouvrier)
import { ZONE_RADIUS, armyPosAt, ARMY_FORMATION, armySlots, BUILDING_YAW, squareSide, squareSlots, SQUARE_SCALE } from './zones.js';
import { makeBlob, blobParts } from './building-blobs.js';
import { domeOfNode, nodePoints } from './model-bounds.js'; // (étape 651 : la taille réelle de l'asset, pour le bouclier de Valérion)
let ghostBlobMat = null; // (étape 484 : l'ombre au sol, plus légère, d'une unité invisible)
// Étape 574 : l'ombre des armées, plus légère que celle des bâtiments (0,38)
const ARMY_BLOB_OPACITY = 0.2;
let armyBlobMat = null;
const armyBlobMaterial = () => (armyBlobMat ??= (() => { const m = blobParts().material.clone(); m.opacity = ARMY_BLOB_OPACITY; return m; })());
/**
 * Étape 485 (étape 486 : sur ses PROPRES matériaux — la marche des soldats continue) : le FANTÔME des unités invisibles
 * (Akhenor) — tout l'asset en violet translucide (opacité 0,5) ; sélectionnée, ses bords s'illuminent à la couleur du joueur
 * (effet de Fresnel : une surbrillance autour de l'asset). Le shader d'origine (la marche, le brouillard) est gardé : on l'enchaîne.
 */
const GHOST_COLOR = new THREE.Color('#8a5cff'), GHOST_EMI = new THREE.Color('#2c1468');
// Étape 595 : les éclats d'une tourelle détruite et les corps des soldats tombés — calculés une fois pour toutes (partagés entre
// toutes les parties de la page), et à l'avance pendant le chargement (warmDeaths) : la première mort ne les calcule plus en partie
const chunkCache = new WeakMap(); // géométrie -> ses éclats
const corpseGeo = new Map(); // modèle -> { skin, flag (, armor, helm) } (géométries partagées)
function ghostify(m) {
  if (m.userData.ghost0) return;
  const g = m.userData.ghost0 = { color: m.color?.clone(), emissive: m.emissive?.clone(), opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite,
    obc: m.onBeforeCompile, key: m.customProgramCacheKey, rim: { value: new THREE.Color() }, rimK: { value: 0 } };
  m.onBeforeCompile = function (sh, r) {
    g.obc?.call(this, sh, r);
    sh.uniforms.uGhostRim = g.rim; sh.uniforms.uGhostRimK = g.rimK;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGhostRim;\nuniform float uGhostRimK;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uGhostRimK > 0.0) { float gf = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2); totalEmissiveRadiance += uGhostRim * (0.35 + 2.4 * gf) * uGhostRimK; diffuseColor.a = max(diffuseColor.a, 0.5 + 0.45 * gf * uGhostRimK); }');
  };
  m.customProgramCacheKey = function () { return `${g.key?.call(this) ?? ''}|ghost`; };
  m.transparent = true; m.depthWrite = false; m.opacity = 0.5;
  m.needsUpdate = true;
}
function unghost(m) {
  const g = m.userData.ghost0;
  if (!g) return;
  if (g.color) m.color.copy(g.color);
  if (g.emissive) m.emissive.copy(g.emissive);
  Object.assign(m, { opacity: g.opacity, transparent: g.transparent, depthWrite: g.depthWrite, onBeforeCompile: g.obc, customProgramCacheKey: g.key });
  delete m.userData.ghost0;
  m.needsUpdate = true;
  restoreGlow(m);
}
import { ANCIENT_MODEL, ANCIENT_WHEELS, ANCIENT_MUZZLES } from './ancient-turret-model.js'; // (étape 462 : la tourelle ancienne d'Atlasien)

export const ARMY_HEIGHT = 9.5; // hauteur de la bannière (étiquette de survol)
// Étape 136 : la jauge de vie est peinte dans l'espace vide de la bannière (infanterie, tireurs, saboteurs), à plat face à
// la caméra, du vert (pleine) au rouge. Fond sombre + remplissage aligné à gauche.
const HP_BAR = { w: 2.4, h: 0.46, y: ARMY_HEIGHT - 0.55 - 0.1 - 3.9 / 2, z: 0.37 }; // (étape 137 : au milieu de la partie rectangulaire du tissu)
let hpBarGeo = null;
function hpBarGeometries() {
  hpBarGeo ??= {
    back: new THREE.PlaneGeometry(HP_BAR.w, HP_BAR.h),
    fill: new THREE.PlaneGeometry(HP_BAR.w - 0.14, HP_BAR.h - 0.14).translate((HP_BAR.w - 0.14) / 2, 0, 0.005),
  };
  return hpBarGeo;
}
const POP_S = 0.6;
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _qRoll = new THREE.Quaternion();
const _m4 = new THREE.Matrix4(), _m4b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

function merge(parts) {
  const pos = [], nor = [], walk = [], uv = [], tint = [];
  const withWalk = parts.some((g) => g.attributes.aWalk), withUv = parts.some((g) => g.attributes.uv); // (étape 611 : les UV — l'ouvrier texturé)
  const withTint = parts.some((g) => g.attributes.aTint); // (étape 793 : les couleurs par sommet du guerrier détaillé)
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.computeVertexNormals(); // faces plates : aspect facetté
    for (const v of flat.attributes.position.array) pos.push(v);
    for (const v of flat.attributes.normal.array) nor.push(v);
    if (withWalk) { const w = flat.attributes.aWalk?.array; const n = flat.attributes.position.count * 4; for (let i = 0; i < n; i++) walk.push(w ? w[i] : 0); }
    if (withUv) { const t = flat.attributes.uv?.array; const n = flat.attributes.position.count * 2; for (let i = 0; i < n; i++) uv.push(t ? t[i] : 0); }
    if (withTint) { const t = flat.attributes.aTint?.array; const n = flat.attributes.position.count * 4; for (let i = 0; i < n; i++) tint.push(t ? t[i] : 0); }
    if (flat !== g) flat.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (withWalk) out.setAttribute('aWalk', new THREE.Float32BufferAttribute(walk, 4)); // (étape 255 : la marche des soldats)
  if (withUv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (withTint) out.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 4));
  return out;
}

/**
 * Étape 255 : la marche des soldats (guerriers, canonniers, saboteurs) — dans le shader : chaque sommet porte aWalk = (hauteur
 * de la hanche, z de la hanche, jambe : -1 gauche / 1 droite / 2 le reste du corps / 0 immobile, décalage de pas du soldat). Les
 * jambes pivotent autour de la hanche, en alternance ; le corps monte et descend un peu à chaque pas. uGait : avancement du pas
 * (radians) ; uWalk : 0 à l'arrêt, 1 en marche (fondu entre les deux).
 */
const LEG_SWING = 0.5; // rad : amplitude des jambes
/**
 * Étape 623 : l'ATTAQUE AU CORPS À CORPS des guerriers (aWalk.z : 3 = la lance, 4 = le bras droit, 5 = le bouclier). Au combat
 * (uAtk : 0 → 1), la lance s'abaisse presque à l'horizontale, pointe en avant ; puis, en boucle, chacun à son rythme (aWalk.w) :
 * un petit recul, une estocade rapide (le bras et le bouclier poussent avec elle, le corps se penche dans le coup), le retour.
 */
const ATK_HAND = [1.38, 0.35];   // la main qui tient la lance (hauteur, avant) — repère du guerrier, échelle 1
const ATK_HIP = 0.823;           // la hanche du guerrier (WARRIOR.hip) : aWalk.x / ATK_HIP = l'échelle du bonhomme
function addWalk(material) {
  const u = { uGait: { value: 0 }, uWalk: { value: 0 }, uAtk: { value: 0 }, uAtkT: { value: 0 } };
  material.userData.walk = u;
  material.customProgramCacheKey = () => 'army-walk';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWalk;\nuniform float uGait;\nuniform float uWalk;\nuniform float uAtk;\nuniform float uAtkT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aWalk.z != 0.0 && uWalk > 0.0) {
          float ph = uGait + aWalk.w;
          if (aWalk.z < 1.5) {
            float a = sin(ph) * ${LEG_SWING.toFixed(2)} * aWalk.z * uWalk;
            float dy = transformed.y - aWalk.x, dz = transformed.z - aWalk.y;
            float c = cos(a), s = sin(a);
            transformed.y = aWalk.x + dy * c - dz * s;
            transformed.z = aWalk.y + dy * s + dz * c;
          }
          transformed.y += uWalk * 0.06 * abs(cos(ph));
        }
        if (aWalk.z != 0.0 && uAtk > 0.0) {
          float sc = aWalk.x / ${ATK_HIP.toFixed(3)};
          float p = fract(uAtkT * 1.15 + aWalk.w * 1.7);
          float back = smoothstep(0.0, 0.4, p), fwd = smoothstep(0.42, 0.55, p), ret = smoothstep(0.68, 1.0, p);
          float push = mix(-0.3 * back, 1.0, fwd) * (1.0 - ret) * uAtk; // (-0,3 : le recul ; 1 : l'estocade)
          if (aWalk.z > 2.5 && aWalk.z < 3.5) { // la lance : abaissée autour de la main, puis poussée le long de son axe
            float a = 1.42 * uAtk, c = cos(a), s = sin(a);
            float py = ${ATK_HAND[0].toFixed(2)} * sc, pz = aWalk.y + ${ATK_HAND[1].toFixed(2)} * sc;
            float dy = transformed.y - py, dz = transformed.z - pz;
            transformed.y = py + dy * c - dz * s;
            transformed.z = pz + dy * s + dz * c;
            float slide = (0.45 * uAtk + 0.55 * push) * sc; // (plus de lance devant la main, et l'estocade)
            transformed.y += c * slide; transformed.z += s * slide;
          } else if (aWalk.z > 3.5 && aWalk.z < 4.5) {
            transformed.z += 0.3 * push * sc * clamp((transformed.z - aWalk.y) / (${ATK_HAND[1].toFixed(2)} * sc), 0.0, 1.0); // le bras pousse (la main entièrement, l'épaule à peine)
          } else if (aWalk.z > 4.5) {
            transformed.z += 0.1 * push * sc; // le bouclier suit un peu
          }
          float lean = (0.05 * uAtk + 0.1 * push); // le corps se penche dans le coup (autour des pieds)
          float ly = transformed.y, lz = transformed.z - aWalk.y, lc = cos(lean), ls = sin(lean);
          transformed.y = ly * lc - lz * ls;
          transformed.z = aWalk.y + ly * ls + lz * lc;
        }`);
  };
}

let shared = null; // « type:palier » -> { men, flag, pole, gear }
/** Les parties qui marchent (aWalk) : la peau et la couleur du joueur ; étape 611 : tout l'ouvrier (armure, pioche, yeux aussi). */
const walkParts = (kind = 'infantry') => (kind === 'workers' ? ['skin', 'flag', 'men', 'gear', 'pole', 'helm'] : kind === 'infantry' || kind === 'archer' ? ['skin', 'flag', 'armor', 'helm'] : kind === 'saboteur' ? ['skin', 'flag', 'armor', 'pack'] : ['skin', 'flag']); // (étape 613 : + le casque ; étape 616 : le guerrier — tête, armure, casque ; étape 618 : le pilleur — tête, armure, sac ; étape 620 : le canonnier — tête, armure, casque)

// (Étape 268 : les ouvriers d'avant, faits à la main, sont remplacés par ouvrier.glb — WORKER, army-models.js)
// Étape 133 : l'asset grandit avec l'armée, un palier tous les 20 soldats (infanterie, tireurs, saboteurs). Bonshommes
// visibles par palier : [rang intérieur, rang extérieur] -> 3, 5, 8, 10, puis les 13 de l'asset complet (80 soldats et plus).
// Étape 240 : formation CARRÉE par palier de 20 soldats — 2×2, 4×4, 6×6, 8×8 puis 10×10 (4, 16, 36, 64, 100 bonshommes) ;
// les grands carrés sont un peu plus petits (TIER_SCALE), pour que l'armée ne déborde pas trop.
// Étape 425 : un palier tous les 10 soldats, de 4 à 24 bonshommes en rangs — ARMY_FORMATION.rows, partagé avec le serveur.
const TIER_SCALE = ARMY_FORMATION.scale; // (étape 255 : partagés avec le serveur — l'encombrement des armées)
const TIER_RINGS = ARMY_FORMATION.rows.map((rows) => [rows.reduce((s, n) => s + n, 0), 0]); // (compatibilité : le nombre de bonshommes de chaque palier)
/** L'armée a-t-elle une bannière (et donc sa jauge de vie dedans) ? (infanterie, tireurs, saboteurs) */
const BLOB_K = 1.35; // (étape 417 : l'ombre diffuse d'une armée — un peu plus large que sa formation)
export const hasBanner = (kind = 'infantry') => kind === 'infantry' || kind === 'archer' || kind === 'saboteur';
// Étape 670 : les paliers de la formation CARRÉE (createArmies({ square: true }) — Tourelle shoot) : SQ + côté du carré
const SQ = 100;
const tierScale = (t) => (t >= SQ ? SQUARE_SCALE[t - SQ - 1] : TIER_SCALE[t]);
const tierFor = (kind, men, square) => (square && tiered(kind) ? SQ + squareSide(men) : menTier(men));
export const menTier = (men = 0) => Math.max(0, Math.min(TIER_RINGS.length - 1, Math.floor(men / ARMY_FORMATION.per))); // (étape 425 : tous les 10 soldats)
const tiered = (kind) => kind === 'infantry' || kind === 'archer' || kind === 'saboteur';
/** Étape 268 : ceux qui marchent en formation (les soldats, et les ouvriers — sans bannière ni jauge). */
const walkers = (kind) => tiered(kind) || kind === 'workers';
/**
 * Étape 213 : rayon (m) réellement occupé par une armée — ses bonshommes (un ou deux rangs selon son effectif), la bannière —
 * pour le cercle de sélection et la boîte de sélection : une petite armée a un petit cercle.
 */
export function armyFootprint(kind = 'infantry', men = 0, square = false) { // (étape 670 : square — la formation carrée)
  if (kind === 'troll') return 5.25; // (étape 249 : géant ×1,25)
  if (kind === 'mine') return 2.2; // (étape 245 : deux fois plus petite ; étape 633 : deux fois plus grande)
  if (kind === 'messenger') return 1.6; // (étape 285 : le cavalier)
  if (kind === 'turret') return 2.6; // (étape 249)
  if (kind === 'ancient') return 3.6; // (étape 462 : la tourelle ancienne)
  const tier = walkers(kind) ? tierFor(kind, men, square) : TIER_RINGS.length - 1; // (étape 268 : les ouvriers aussi, selon leur nombre)
  const k = kind === 'saboteur' ? ARMY_FORMATION.sabK : 1;
  const pts = formationSlots(tier, k);
  return Math.max(1.6, ...pts.map(([x, z]) => Math.hypot(x, z))) + 0.6 * k * tierScale(tier); // (le soldat le plus éloigné du centre, et sa carrure)
}
/**
 * Étape 240 : places des soldats d'un palier — un carré de n × n (n pair : la bannière passe au milieu, entre deux colonnes et
 * deux rangs), centré sur l'armée, le premier rang devant (+z).
 */
/** Étape 622 : la bouche du fusil d'un canonnier (repère du modèle GUNNER) — le sommet de l'équipement le plus en avant. */
const GUNNER_MUZZLE = (() => {
  const f = GUNNER.flag; let m = [0, 1.5, 0.8];
  for (let i = 0; i < f.length; i += 3) if (f[i + 2] > m[2] || i === 0) m = [f[i], f[i + 1], f[i + 2]];
  return m;
})();
/**
 * Étape 793 : le guerrier DÉTAILLÉ (WARRIOR_HD : ~930 triangles, une matière par zone, l'ombre cuite) dans les petites formations ;
 * au-delà de HD_MAX soldats (les grands carrés de la Guerre des Dieux-rois), l'ancien guerrier, plus léger (~490 triangles).
 */
const HD_MAX = 36;
const infantryModel = (tier) => (formationSlots(tier).length <= HD_MAX ? WARRIOR_HD : WARRIOR);
const soldierModel = (kind, tier) => (kind === 'infantry' ? infantryModel(tier) : kind === 'archer' ? GUNNER : SABOTEUR);
function formationSlots(tier, k = 1) {
  if (tier >= SQ) return squareSlots(tier - SQ, k); // (étape 670 : le carré)
  return armySlots(tier, k); // (étape 414 : une grille colonnes × rangs, zones.js)
}
function sharedGeometries(kind = 'infantry', tier = TIER_RINGS.length - 1) {
  shared ??= {};
  const key = walkers(kind) ? `${kind}:${tier}` : kind;
  if (shared[key]) return shared[key];
  if (kind === 'ancient') return (shared[key] = {}); // (étape 462 : son propre asset — makeAncient)
  if (kind === 'troll') return (shared[key] = trollGeometries());
  if (kind === 'mine') return (shared[key] = mineGeometries());
  if (kind === 'messenger') return (shared[key] = messengerGeometries()); // (étape 285)
  const archer = kind === 'archer';
  const sab = kind === 'saboteur'; // saboteurs : des bonshommes plus petits, chacun avec un sac à dos
  // Bonshommes : un corps (tronc de cône) et une tête (icosaèdre), en deux rangs autour de la bannière.
  // Étape 112 — infanterie : chaque soldat a un casque et une épée ; tireurs : un sac à dos et un fusil (plus d'arcs).
  const infantry = kind === 'infantry';
  // Étape 220 : les soldats d'après les illustrations, très simplifiés. Tons : armure de bronze (« men »), tissu rouge à la
  // couleur du joueur (« flag » : jupe, cimier, écharpe), cuir sombre (« pole »), acier (« gear »), peau (« skin »).
  //   Guerrier : casque à cimier, cuirasse, jupe, bouclier rond et hache. Canonnier : même carrure, casque rond sans cimier, le
  //   bras-fusil tendu devant lui. Saboteur : petit et fin, écharpe rouge, sac à dos et bouteille de vapeur de bronze.
  const men = [], wear = [], bows = [], gear = [], skin = [], helm = [], armor = [], pack = [];
  // Étape 225 : en rangs alignés (4 de front, de l'avant vers l'arrière), tous tournés vers l'avant (+z) : l'armée entière se
  // tourne ensuite vers là où elle marche ou vers ce qu'elle attaque. La bannière reste au centre, entre deux colonnes.
  const tierNow = walkers(kind) ? tier : TIER_RINGS.length - 1;
  const workers = kind === 'workers'; // (étape 268 : l'ouvrier d'après ouvrier.glb, en formation comme les soldats, sans bannière)
  let slot = 0;
  const ring = () => {
    for (const [x, z] of formationSlots(tierNow, sab ? ARMY_FORMATION.sabK : 1)) {
      { // étape 241 : les modèles 3D fournis (army-models.js), un par soldat — ~350 triangles chacun, même dans les carrés de 100
        const into = { men, flag: wear, pole: bows, gear, skin, helm, armor, pack };
        const model = workers ? WORKER : infantry ? infantryModel(tierNow) : archer ? GUNNER : SABOTEUR, sc = tierScale(tierNow);
        const phase = (slot++ * 2.39996) % (Math.PI * 2) * 0.35; // (étape 255 : chacun son pas, à peu près au même rythme)
        for (const key of walkParts(kind)) { // (étape 611 : l'ouvrier — ses cinq parties ; étape 613 : six, avec le casque)
          const arr = model[key], side = model.walk[key], n = arr.length / 3, w = new Float32Array(n * 4);
          for (let i = 0; i < n; i++) { w[i * 4] = model.hip * sc; w[i * 4 + 1] = z; w[i * 4 + 2] = side[i] || 2; w[i * 4 + 3] = phase; }
          const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(arr.slice(), 3)).setAttribute('aWalk', new THREE.BufferAttribute(w, 4));
          if (model.uv?.[key]) g.setAttribute('uv', new THREE.BufferAttribute(model.uv[key], 2)); // (étape 611 : en mètres, pas mis à l'échelle — la texture suit le modèle)
          if (model.tint?.[key]) g.setAttribute('aTint', new THREE.BufferAttribute(model.tint[key], 4)); // (étape 793 : les couleurs par sommet)
          into[key].push(g.scale(sc, sc, sc).translate(x, 0, z)); // (ils regardent déjà vers +z)
        }
      }
    }
  };
  if (kind !== 'turret') { // (la tourelle mécanique : 4 obusiers autour de la bannière, à part)
    ring();
  }
  if (workers) return (shared[key] = { flag: merge(wear), skin: merge(skin), men: merge(men), gear: merge(gear), pole: merge(bows), helm: merge(helm) }); // (étape 268 : pas de bannière ; étape 611 : peau, couleur du joueur, armure, pioche, yeux ; étape 613 : casque)
  // Bannière (forme de l'étendard de référence) : une longue pièce de tissu suspendue à une barre horizontale, terminée
  // en pointe vers le bas, face à la caméra (plan XY). Mât vertical au centre de l'armée.
  const W = 3.0, H = 3.9, TIP = 1.4, TOP = ARMY_HEIGHT - 0.55;
  const cloth = new THREE.Shape()
    .moveTo(-W / 2, 0).lineTo(W / 2, 0).lineTo(W / 2, -H).lineTo(0, -H - TIP).lineTo(-W / 2, -H).closePath();
  const flagGeo = new THREE.ExtrudeGeometry(cloth, {
    depth: 0.1, steps: 1, curveSegments: 1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1,
  }).translate(0, TOP - 0.1, 0.2);
  const flag = [flagGeo];
  // Mât, barre de suspension avec ses deux pointes, pointe du mât et socle
  const bar = W + 0.9;
  const pole = [
    new THREE.CylinderGeometry(0.11, 0.14, ARMY_HEIGHT, 6).translate(0, ARMY_HEIGHT / 2, 0),
    new THREE.CylinderGeometry(0.08, 0.08, bar, 6).rotateZ(Math.PI / 2).translate(0, TOP, 0.25),
    new THREE.ConeGeometry(0.18, 0.5, 4).rotateZ(-Math.PI / 2).translate(bar / 2 + 0.2, TOP, 0.25),
    new THREE.ConeGeometry(0.18, 0.5, 4).rotateZ(Math.PI / 2).translate(-bar / 2 - 0.2, TOP, 0.25),
    new THREE.ConeGeometry(0.22, 0.6, 5).translate(0, ARMY_HEIGHT + 0.3, 0),
    new THREE.CylinderGeometry(0.22, 0.28, 0.2, 8).translate(0, 0.1, 0), // (étape 240 : socle réduit — de la place pour les soldats)
  ];
  const bannerFlag = merge(flag);
  bannerFlag.setAttribute('aWalk', new THREE.Float32BufferAttribute(new Float32Array(bannerFlag.attributes.position.count * 4), 4)); // (la bannière ne marche pas : même matériau que les soldats)
  shared[key] = { men: merge(men), flag: merge(wear), pole: merge(bows), gear: merge(gear), skin: merge(skin), ...(armor.length && { armor: merge(armor) }), ...(helm.length && { helm: merge(helm) }), ...(pack.length && { pack: merge(pack) }), bannerFlag, bannerPole: merge(pole) }; // (étape 616 : l'armure et le casque du guerrier) // (étape 225 : la bannière à part — elle ne tourne pas avec l'armée)
  return shared[key];
}

/**
 * Étape 234 : la mine d'exploration — une petite araignée mécanique, et ses huit pattes à part (pivot à la hanche) : elles
 * s'agitent quand elle court. Étape 245 : deux fois plus petite, le corps réduit à une sphère de bronze et deux petites sphères
 * pour les yeux. Étape 246 : la sphère à la couleur du joueur. Étape 632 : le nouveau modèle (mine.glb, MINE_MODEL) — un corps et
 * six pattes de bronze lisse (« men » : bronzeMaterial), les yeux à la couleur du joueur (« flag ») ; les pattes courent en deux
 * trépieds qui alternent.
 */
const MINE_SCALE = 2; // (étape 633 : deux fois plus grande)
let mineBodyShared = null;
/** Étape 635 : la mine ENTERRÉE (mines.js) — le corps de l'araignée sans ses pattes, posé au sol : { body, eyes } (partagées). */
export function mineBodyGeometries() {
  if (mineBodyShared) return mineBodyShared;
  const k = MINE_SCALE, body = geoOf(MINE_MODEL.body).scale(k, k, k), eyes = geoOf(MINE_MODEL.eyes).scale(k, k, k);
  body.computeBoundingBox();
  const dy = -body.boundingBox.min.y - 0.05; // (collée au sol, à peine enfoncée)
  body.translate(0, dy, 0); eyes.translate(0, dy, 0);
  return (mineBodyShared = { body, eyes });
}
function mineGeometries() { // (étape 632 : d'après mine.glb — le corps de bronze lisse, les yeux à la couleur du joueur, six pattes)
  const k = MINE_SCALE, sc = (g) => g.scale(k, k, k);
  const legs = MINE_MODEL.legs.map((l) => ({ hip: l.hip.map((v) => v * k), yaw: l.yaw, phase: l.phase, men: sc(geoOf(l.pos)) }));
  return { men: sc(geoOf(MINE_MODEL.body)), flag: sc(geoOf(MINE_MODEL.eyes)), legs };
}

/**
 * Étape 285 : le MESSAGER — un cavalier low-poly, face à +z. Le cheval est marron (« gear »), le cavalier a la teinte du corps
 * des soldats (« skin »), la selle, la crinière, la queue et la hampe sont en cuir sombre (« pole »), la bannière à la couleur
 * du joueur (« flag ») flotte derrière lui. Les quatre jambes du cheval sont à part (pivot à l'épaule et à la hanche) : il galope
 * quand il avance (sabots : « men »).
 * Étape 615 : le cavalier porte une ARMURE DE BRONZE (« armor » : buste, bras, jambes, casque, pointe de la hampe — étape 619 :
 * le bronze lisse commun, bronzeMaterial), un casque à cimier (à la couleur du joueur) ; « skin » n'est
 * plus que son visage. La bannière devient un étendard classique : une barre au sommet de la hampe, le tissu suspendu dessous,
 * terminé en queue d'aronde.
 */
const MSG_HIP_Y = 1.15;
function messengerGeometries() {
  const tilt = (g, ax, ang) => g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...ax), ang));
  // le cheval : un tonneau à six pans, le poitrail et la croupe, l'encolure, la tête, les oreilles
  const horse = [
    tilt(new THREE.CylinderGeometry(0.42, 0.4, 1.55, 6), [1, 0, 0], Math.PI / 2).translate(0, 1.42, 0),
    new THREE.IcosahedronGeometry(0.44, 0).translate(0, 1.45, 0.78),
    new THREE.IcosahedronGeometry(0.46, 0).translate(0, 1.43, -0.76),
    tilt(new THREE.CylinderGeometry(0.19, 0.3, 0.95, 5), [1, 0, 0], 0.62).translate(0, 1.92, 1.08),
    tilt(new THREE.BoxGeometry(0.28, 0.3, 0.68), [1, 0, 0], 0.55).translate(0, 2.3, 1.48),
    ...[-1, 1].map((sx) => new THREE.ConeGeometry(0.06, 0.2, 4).translate(sx * 0.09, 2.6, 1.3)),
  ];
  // le cuir sombre : la crinière, la queue, la selle, les rênes, la hampe de la bannière
  const tack = [
    tilt(new THREE.BoxGeometry(0.08, 0.16, 0.85), [1, 0, 0], 0.62).translate(0, 2.08, 1.0),
    tilt(new THREE.ConeGeometry(0.13, 0.85, 5), [1, 0, 0], -2.55).translate(0, 1.28, -1.28),
    new THREE.BoxGeometry(0.62, 0.12, 0.62).translate(0, 1.86, -0.05),
    ...[-1, 1].map((sx) => new THREE.BoxGeometry(0.03, 0.03, 0.8).translate(sx * 0.14, 2.2, 0.85)),
    new THREE.CylinderGeometry(0.035, 0.035, 2.9, 5).translate(-0.2, 3.12, -0.32), // (la hampe)
    new THREE.CylinderGeometry(0.025, 0.025, 1.0, 5).rotateX(Math.PI / 2).translate(-0.2, 4.4, -0.32 - 0.46), // (la barre de l'étendard, vers l'arrière)
  ];
  // le cavalier : le buste un peu penché en avant, la tête, les bras tendus vers les rênes, les jambes de part et d'autre
  const face = [new THREE.IcosahedronGeometry(0.17, 1).translate(0, 2.74, 0.04)]; // (étape 615 : seul le visage reste couleur de peau)
  const armor = [ // (étape 615 : le bronze — buste, épaulières, bras, jambes, casque, pointe de la hampe et embout de la barre)
    tilt(new THREE.BoxGeometry(0.44, 0.62, 0.28), [1, 0, 0], 0.15).translate(0, 2.25, -0.02),
    ...[-1, 1].map((sx) => new THREE.IcosahedronGeometry(0.12, 0).scale(1.1, 0.7, 1).translate(sx * 0.24, 2.52, -0.01)),
    ...[-1, 1].map((sx) => tilt(new THREE.BoxGeometry(0.1, 0.1, 0.5), [1, 0, 0], 0.5).translate(sx * 0.25, 2.25, 0.25)),
    ...[-1, 1].map((sx) => new THREE.BoxGeometry(0.15, 0.15, 0.5).translate(sx * 0.3, 1.95, 0.12)),
    ...[-1, 1].map((sx) => new THREE.BoxGeometry(0.13, 0.5, 0.13).translate(sx * 0.36, 1.66, 0.3)),
    new THREE.SphereGeometry(0.195, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 2.77, 0.03), // le casque (une calotte)
    new THREE.CylinderGeometry(0.215, 0.215, 0.045, 8).translate(0, 2.78, 0.03), // (son bord)
    new THREE.BoxGeometry(0.05, 0.13, 0.05).translate(0, 2.7, 0.21), // (le nasal)
    new THREE.ConeGeometry(0.06, 0.2, 4).translate(-0.2, 4.67, -0.32), // (la pointe de la hampe)
    new THREE.SphereGeometry(0.045, 5, 4).translate(-0.2, 4.4, -0.32 - 0.97), // (l'embout de la barre)
  ];
  // (étape 615) l'étendard : un tissu suspendu à la barre, derrière la hampe (visible des deux côtés), en queue d'aronde ; le cimier du casque
  const BW = 0.82, BH = 1.05, NOTCH = 0.3, TAIL = 0.22;
  const cloth = new THREE.Shape().moveTo(0, 0).lineTo(BW, 0).lineTo(BW, -BH - TAIL).lineTo(BW / 2, -BH - TAIL + NOTCH).lineTo(0, -BH - TAIL).closePath();
  const flag = new THREE.ExtrudeGeometry(cloth, { depth: 0.04, bevelEnabled: false, curveSegments: 1 })
    .translate(0, 0, -0.02).rotateY(Math.PI / 2).translate(-0.2, 4.36, -0.32 - 0.1); // (x de la forme -> -z : il pend vers l'arrière)
  const tip = new THREE.BoxGeometry(0.045, 0.1, 0.34).translate(0, 3.0, -0.02); // le cimier, d'avant en arrière
  // les jambes (pivot à l'épaule et à la hanche), et leurs sabots
  const legs = [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI * 0.6], [1, -1, Math.PI * 1.6]].map(([sx, sz, phase]) => ({
    hip: [sx * 0.24, MSG_HIP_Y, sz * 0.74],
    gear: merge([new THREE.CylinderGeometry(0.11, 0.075, 1.05, 5).translate(0, -0.55, 0)]),
    men: merge([new THREE.BoxGeometry(0.17, 0.12, 0.19).translate(0, -1.09, 0.02)]),
    phase,
  }));
  return { gear: merge(horse), pole: merge(tack), skin: merge(face), armor: merge(armor), flag: merge([flag, tip]), legs };
}

/**
 * Étape 646 : le GÉANT IRRADIÉ d'après son asset (troll-model.js) — un maillage articulé : chaque partie (peau, pagne, bronze, dents,
 * yeux) est une géométrie à facettes qui porte ses os (skinIndex / skinWeight) ; makeTrollRig en fait des SkinnedMesh sur un même
 * squelette. Déjà à l'échelle du jeu (TROLL_K compris).
 */
function trollGeometries() {
  const T = TROLL_MODEL, nv = T.nv;
  const bin = Uint8Array.from(atob(T.data), (c) => c.charCodeAt(0)).buffer;
  let o = 0;
  const take = (Type, n) => { const a = new Type(bin, o, n); o += n * Type.BYTES_PER_ELEMENT; return a; };
  const pos = Float32Array.from(take(Int16Array, nv * 3), (v) => v / T.q);
  const uv = Float32Array.from(take(Uint16Array, nv * 2), (v) => v / 65535);
  const tris = T.parts.map(([k, n]) => [k, take(Uint16Array, n)]);
  const bi = take(Uint8Array, nv * 2), bw = take(Uint8Array, nv);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) { si[i * 4] = bi[i * 2]; si[i * 4 + 1] = bi[i * 2 + 1]; sw[i * 4] = bw[i] / 255; sw[i * 4 + 1] = 1 - bw[i] / 255; }
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  base.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  base.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  base.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  const out = { skinned: true, bones: T.bones };
  for (const [k, idx] of tris) {
    const g = base.clone().setIndex(new THREE.BufferAttribute(idx, 1)).toNonIndexed(); // (faces plates : l'aspect facetté)
    g.computeVertexNormals();
    out[k] = g;
  }
  return out;
}
/** Le squelette du géant et ses parties articulées. bones : { nom: os } ; rest : la position de repos de chaque os. */
function makeTrollRig(geo, materials) {
  const root = new THREE.Group(), list = [], bones = {};
  geo.bones.forEach(([name, head, parent]) => {
    const b = new THREE.Bone();
    b.name = name;
    const ph = parent < 0 ? [0, 0, 0] : geo.bones[parent][1];
    b.position.set(head[0] - ph[0], head[1] - ph[1], head[2] - ph[2]);
    (parent < 0 ? root : list[parent]).add(b);
    list.push(b); bones[name] = b;
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  const meshes = {};
  for (const k of ['men', 'flag', 'gear', 'bone', 'pole']) {
    if (!geo[k] || !materials[k]) continue;
    const m = new THREE.SkinnedMesh(geo[k], materials[k]);
    m.frustumCulled = false; // (les bras levés sortent de la boîte de repos)
    m.bind(skeleton);
    root.add(m); meshes[k] = m;
  }
  return { root, bones, list, rest: list.map((b) => b.position.clone()), meshes };
}
/**
 * Étape 646 : les animations du géant — au repos il respire (le torse se soulève, la tête bouge un peu) ; il marche (les cuisses
 * se balancent, les genoux plient au retour, le bassin descend quand les jambes s'écartent, le torse se tord, les bras battent à
 * contretemps) ; pendant le SÉISME il lève les deux bras au-dessus de la tête puis frappe le sol, à genoux fléchis, en boucle.
 */
const TROLL_SLAM_S = 1.25; // (un coup au sol)
function poseTroll(it, dt, nowMs) {
  const R = it.rig, B = R.bones;
  const moving = !!it.data.path?.length && !armyPosAt(it.data, nowMs).arrived;
  it.walk += ((moving ? 1 : 0) - it.walk) * Math.min(1, dt * 5);
  if (moving) it.gait += dt * 3.2;
  const quaking = !!it.data.quakeUntil && nowMs < it.data.quakeUntil;
  it.quake = (it.quake ?? 0) + ((quaking ? 1 : 0) - (it.quake ?? 0)) * Math.min(1, dt * 4);
  it.idleT = (it.idleT ?? Math.random() * 10) + dt;
  R.list.forEach((b, i) => { b.rotation.set(0, 0, 0); b.position.copy(R.rest[i]); });
  const w = it.walk, s = Math.sin(it.gait), c = Math.cos(it.gait), t = it.idleT;
  const br = Math.sin(t * 1.6); // (la respiration)
  // repos
  B.torse.rotation.x = 0.035 * br;
  B.tete.rotation.x = -0.03 * br + 0.05 * Math.sin(t * 0.7);
  B.tete.rotation.y = 0.18 * Math.sin(t * 0.43) * (1 - w);
  B.epaule_g.rotation.z = -0.04 * br; B.epaule_d.rotation.z = 0.04 * br;
  B.avantbras_g.rotation.x = B.avantbras_d.rotation.x = -0.08 - 0.03 * br;
  // marche (rotation.x > 0 : le membre part en arrière)
  B.cuisse_g.rotation.x = 0.5 * s * w; B.cuisse_d.rotation.x = -0.5 * s * w;
  B.jambe_g.rotation.x = 0.75 * Math.max(0, -c) * w; B.jambe_d.rotation.x = 0.75 * Math.max(0, c) * w; // (le genou plie quand la jambe revient)
  B.bassin.position.y -= 0.42 * s * s * w; // (le pied d'appui reste au sol)
  B.bassin.rotation.z = 0.05 * s * w;
  B.torse.rotation.y = -0.12 * s * w;
  B.tete.rotation.y += 0.08 * s * w;
  B.epaule_g.rotation.x = -0.19 * s * w; B.epaule_d.rotation.x = 0.19 * s * w; // (étape 647 : amplitude réduite de moitié)
  B.avantbras_g.rotation.x -= 0.125 * w * Math.max(0, s); B.avantbras_d.rotation.x -= 0.125 * w * Math.max(0, -s);
  // séisme : bras levés (a = 1), puis le coup au sol (a = 0)
  const q = it.quake;
  if (q > 0.001) {
    const p = ((t / TROLL_SLAM_S) % 1 + 1) % 1;
    const sm = (x) => x * x * (3 - 2 * x);
    const a = p < 0.62 ? sm(p / 0.62) : p < 0.72 ? 1 - ((p - 0.62) / 0.1) ** 2 : 0;
    if (q > 0.5 && (it.slamP ?? 0) < 0.72 && p >= 0.72) it.slamHit = true; // (étape 740 : les poings touchent le sol — onSlam)
    it.slamP = p;
    const d = 1 - a;
    B.epaule_g.rotation.x += q * (-2.6 * a - 0.95 * d); B.epaule_d.rotation.x += q * (-2.6 * a - 0.95 * d);
    B.epaule_g.rotation.z += q * -0.3 * a; B.epaule_d.rotation.z += q * 0.3 * a;
    B.avantbras_g.rotation.x += q * (-0.6 * a - 0.15); B.avantbras_d.rotation.x += q * (-0.6 * a - 0.15);
    B.torse.rotation.x += q * (-0.25 * a + 0.45 * d);
    B.tete.rotation.x += q * (-0.2 * a + 0.15 * d);
    B.bassin.rotation.x += q * 0.15 * d;
    B.cuisse_g.rotation.x += q * -0.5 * d; B.cuisse_d.rotation.x += q * -0.5 * d;
    B.jambe_g.rotation.x += q * 0.8 * d; B.jambe_d.rotation.x += q * 0.8 * d;
    B.bassin.position.y -= q * 0.6 * d;
  }
}
const TROLL_K = 1.25;

// ---------- Tourelle mécanique (étape 245 : d'après tourelle.glb, à l'échelle du guerrier) ----------
// Étape 627 (nouveau tourelle.glb) : une sphère de bronze orné qui roule (étape 629 : plaques rivetées en relief, plus de fleurs), une roue crantée fixe de bronze lisse,
// puis la tête qui pivote : bronze orné, deux canons de bronze lisse et leurs bannières à la couleur du joueur.
// Matériaux : ball (la sphère : bronze orné en fuseaux), bronze (lisse : la tête — étape 631 : sans texture —, les canons, la roue), flag (joueur, double face).
// Étape 628 : l'ombre cuite par sommet (roue, tête) ; la sphère roule — son ombre (le sol dessous, la roue dessus) vient du shader.
const BALL_R = TURRET_BALL_R;
const TURRET_SCALE = 1.3; // (étape 249 : ~7,6 m de haut — 0,75 × l'étape 248)
let turretShared = null;
const geoOf = (arr) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(arr.slice(), 3)); g.computeVertexNormals(); return g; }; // (étape 637 : une COPIE — une mise à l'échelle ne touche plus le modèle partagé : la mine enterrée était agrandie deux fois)
function turretGeometries() {
  turretShared ??= Object.fromEntries(Object.entries(TURRET).filter(([part]) => part !== 'uv' && part !== 'ao').map(([part, o]) => [part, Object.fromEntries(Object.entries(o).map(([k, arr]) => {
    const g = geoOf(arr);
    if (k === 'orn' && part === 'ball') g.setAttribute('uv', new THREE.BufferAttribute(TURRET.uv[part], 2)); // (étape 627 : la texture ornée)
    const ao = TURRET.ao[part]?.[k]; // (étape 628 : l'ombre cuite, dans la couleur des sommets)
    if (ao) { const c = new Float32Array(ao.length * 3); for (let i = 0; i < ao.length; i++) c.fill(0.4 + 0.6 * ao[i], i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    return [k, g];
  }))]));
  return turretShared;
}
/** Étape 628 : l'ombre de la sphère qui roule — selon la hauteur dans le monde (pas cuite : elle tourne) : le sol dessous, la roue dessus. */
function turretBallMaterial(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBallH;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vBallH = ((modelMatrix * vec4(position, 1.0)).y - modelMatrix[3].y) / (length(modelMatrix[1].xyz) * ${BALL_R.toFixed(3)});`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBallH;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= (1.0 - 0.55 * smoothstep(-0.45, -1.0, vBallH)) * (1.0 - 0.45 * smoothstep(0.72, 0.98, vBallH));`);
  };
  m.customProgramCacheKey = () => 'turret-ball';
  return m;
}
const HEAD_Y = TURRET_HEAD_Y;            // hauteur du pivot de la tête
const MUZZLES = TURRET_MUZZLES;          // bouches des canons (repère de la tête)
/** Une tourelle mécanique : { root, ball, head, muzzles } (la sphère roule, la tête pivote). */
function makeTurret(materials) {
  const p = turretGeometries();
  const root = new THREE.Group();
  const ball = new THREE.Group();
  ball.position.y = BALL_R;
  ball.add(new THREE.Mesh(p.ball.orn, materials.ball));
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  head.rotation.y = 0.8; // au repos : de trois quarts (plus lisible)
  head.add(new THREE.Mesh(p.head.orn, materials.bronze), new THREE.Mesh(p.head.bronze, materials.bronze), new THREE.Mesh(p.head.flag, materials.flag));
  const muzzles = MUZZLES.map(([x, y, z]) => { const o = new THREE.Object3D(); o.position.set(x, y, z); head.add(o); return o; });
  root.add(ball, new THREE.Mesh(p.frame.bronze, materials.bronze), head);
  root.scale.setScalar(TURRET_SCALE);
  return { root, ball, head, muzzles };
}

/**
 * Étape 462 : la TOURELLE ANCIENNE d'Atlasien (ancient-turret-model.js) — un châssis (colonne, essieu, deux roues crantées qui
 * tournent en roulant) tourné vers là où elle va, et une tête mobile (dôme, cinq canons, bannières) qui vise sa cible. Les
 * ombres cuites (occlusion ambiante par sommet) sont dans la couleur des sommets. Même forme que makeTurret (root, head,
 * muzzles) : la visée, le tir et la mort en éclats de la tourelle mobile s'y appliquent.
 */
let ancientShared = null;
function ancientGeometries() {
  const geo = (o) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
    const c = new Float32Array(o.ao.length * 3);
    for (let i = 0; i < o.ao.length; i++) c.fill(0.42 + 0.58 * o.ao[i], i * 3, i * 3 + 3); // (l'ombre cuite)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  ancientShared ??= Object.fromEntries(Object.entries(ANCIENT_MODEL).map(([part, mats]) => [part, Object.fromEntries(Object.entries(mats).map(([m, o]) => [m, geo(o)]))]));
  return ancientShared;
}
/** Étape 694 : le bout des deux pots d'échappement de la tourelle ancienne (repère de la tête ; ils sortent vers −z). */
const ANCIENT_EXHAUSTS = [[-1.01, 7.36, -3.0], [1.01, 7.36, -3.0]];
function makeAncient(materials) {
  const p = ancientGeometries();
  const root = new THREE.Group();
  const chassis = new THREE.Group(); // (tourné vers là où elle va)
  chassis.add(new THREE.Mesh(p.base.bronze, materials.men));
  const wheels = [['wheelL', 0], ['wheelR', 1]].map(([k, i]) => {
    const w = new THREE.Group();
    w.position.set(ANCIENT_WHEELS[i][0], ANCIENT_WHEELS[i][1], ANCIENT_WHEELS[i][2]);
    w.add(new THREE.Mesh(p[k].bronze, materials.men));
    chassis.add(w);
    return w;
  });
  const head = new THREE.Group();
  head.add(new THREE.Mesh(p.head.bronze, materials.men));
  if (p.head.player) head.add(new THREE.Mesh(p.head.player, materials.flag));
  const muzzles = ANCIENT_MUZZLES.map(([x, y, z]) => { const o = new THREE.Object3D(); o.position.set(x, y, z); head.add(o); return o; });
  // (étape 694 : les deux pots d'échappement, à l'arrière de la tête — leur bout, et un point un peu plus loin pour leur direction)
  const exhausts = ANCIENT_EXHAUSTS.map(([x, y, z]) => [0, -0.6].map((dz) => { const o = new THREE.Object3D(); o.position.set(x, y, z + dz); head.add(o); return o; }));
  root.add(chassis, head);
  return { root, head, muzzles, exhausts, chassis, wheels, wheelR: ANCIENT_WHEELS[0][3], ancient: true };
}

/** Nuage de radiation qui tourne autour du géant : des petites bulles vertes, translucides et lumineuses. */
let cloudMat = null, cloudGeo = null;
let cloudDarkMat = null;
function makeCloud(dark = false) { // (étape 272 : le géant obscur, un nuage violet)
  cloudMat ??= new THREE.MeshLambertMaterial({ color: '#8cff32', emissive: '#3c8f12', transparent: true, opacity: 0.45, depthWrite: false, flatShading: true });
  cloudDarkMat ??= new THREE.MeshLambertMaterial({ color: '#a36cff', emissive: '#4a1f9a', transparent: true, opacity: 0.45, depthWrite: false, flatShading: true });
  cloudGeo ??= new THREE.IcosahedronGeometry(1, 0);
  const g = new THREE.Group();
  for (let k = 0; k < 22; k++) {
    const m = new THREE.Mesh(cloudGeo, dark ? cloudDarkMat : cloudMat);
    const a = (k / 22) * Math.PI * 2, r = 4.6 + (k % 3) * 0.7;
    m.position.set(Math.cos(a) * r, 1.6 + ((k * 7) % 11) * 0.65, Math.sin(a) * r);
    m.scale.setScalar(0.4 + ((k * 5) % 7) * 0.09);
    g.add(m);
  }
  return g;
}

/**
 * Étape 619 : le BRONZE des armées, en un seul endroit — lisse (sans texture), un peu brillant ; teinté de violet pour l'armée obscure.
 * Il habille l'armure et le casque des guerriers (étapes 616-617) et des canonniers (620), l'armure légère et le sac à dos des pilleurs
 * (618), l'armure du messager (615).
 */
const BRONZE = '#b8843f', BRONZE_DARK = '#5e4592';
const BRONZE_PARTS = { infantry: ['armor', 'helm'], archer: ['armor', 'helm'], saboteur: ['armor', 'pack'], messenger: ['armor'] };
export function bronzeMaterial(dark = false) { // (étape 635 : aussi pour les mines enterrées — mines.js)
  return new THREE.MeshPhongMaterial({ color: dark ? BRONZE_DARK : BRONZE, specular: dark ? '#6a4fa0' : '#ffcf8a', shininess: 60 });
}
/**
 * Étape 220 : couleurs naturelles (bronze, acier, cuir, peau) et des touches à la couleur du joueur (le tissu rouge des
 * illustrations, la bannière). Chaque sorte d'armée a ses tons : soldats (men : bronze, flag : joueur, pole : cuir, gear : acier,
 * skin : peau) ; géant (men : peau, flag : pagne du joueur, pole : lueurs vertes, gear : bronze) ; tourelle (men : bronze sombre,
 * flag : bronze, pole : acier, gear : joueur).
 */
/** Étape 272 : les couleurs d'une armée obscure — noir-violet (la couleur du joueur reste : « flag »). */
function darkTones(hex, kind) {
  const base = new THREE.Color(hex);
  if (kind === 'troll') return { men: new THREE.Color('#4a3a5c'), flag: base.clone(), pole: new THREE.Color('#b47cff'), gear: new THREE.Color('#5b3f8a'), bone: new THREE.Color('#9a8fb0') };
  if (kind === 'mine') return { men: new THREE.Color(BRONZE_DARK), flag: base.clone() }; // (étape 632 : le bronze teinté de violet)
  if (kind === 'turret') return { men: new THREE.Color('#3b2d4d'), flag: base.clone(), orn: new THREE.Color('#9c86c4'), bronze: new THREE.Color(BRONZE_DARK) }; // (étape 627 : bronze orné teinté de violet)
  return { men: new THREE.Color('#3b2d4d'), flag: base.clone(), pole: new THREE.Color('#1b1424'), gear: new THREE.Color('#7a5cc0'), skin: new THREE.Color('#4e3d63'), ...Object.fromEntries((BRONZE_PARTS[kind] ?? []).map((k) => [k, new THREE.Color(BRONZE_DARK)])) }; // (étape 619 : le bronze, teinté de violet) // (étape 616 : le bronze teinté de violet)
}
function tones(hex, kind = 'infantry', dark = false) {
  if (dark) return darkTones(hex, kind);
  const base = new THREE.Color(hex);
  if (kind === 'troll') return { men: new THREE.Color('#7d8a6c'), flag: base.clone(), pole: new THREE.Color('#8cff32'), gear: new THREE.Color('#a27a3c'), bone: new THREE.Color('#e8dfc4') }; // (étape 646 : bone — les dents)
  if (kind === 'mine') return { men: new THREE.Color(BRONZE), flag: base.clone() }; // (étape 632 : le bronze lisse, les yeux à la couleur du joueur)
  if (kind === 'turret') return { men: new THREE.Color('#b0843f'), flag: base.clone(), orn: new THREE.Color('#ffffff'), bronze: new THREE.Color(BRONZE) }; // (étape 245 : bronze, et la couleur du joueur ; étape 627 : bronze orné — texturé —, bronze lisse)
  if (kind === 'ancient') return { men: new THREE.Color('#b8743c'), flag: base.clone() }; // (étape 462 : le bronze des bâtiments, la couleur du joueur)
  if (kind === 'workers') return { men: new THREE.Color('#ffffff'), flag: base.clone(), pole: new THREE.Color('#141414'), gear: new THREE.Color('#8f979f'), skin: new THREE.Color('#ffffff'), helm: new THREE.Color('#ffffff') }; // (étape 611 : peau et armure texturées, pioche d'acier, yeux noirs ; étape 613 : le casque, texturé comme l'armure)
  if (kind === 'messenger') return { men: new THREE.Color('#2e2219'), flag: base.clone(), pole: new THREE.Color('#4a3422'), gear: new THREE.Color('#7a4a26'), skin: new THREE.Color('#dcaa82'), armor: new THREE.Color(BRONZE) }; // (étape 285 : cheval marron, bannière du joueur ; étape 615 : armure de bronze — étape 619 : lisse —, visage couleur de peau)
  return { men: new THREE.Color('#b0843f'), flag: base.clone(), pole: new THREE.Color('#4a3422'), gear: new THREE.Color('#b9c1cb'), skin: new THREE.Color('#dcaa82'), ...((kind === 'infantry' || kind === 'archer' || kind === 'saboteur') && { skin: new THREE.Color('#ffffff') }), ...Object.fromEntries((BRONZE_PARTS[kind] ?? []).map((k) => [k, new THREE.Color(BRONZE)])) }; // (étapes 617-618 : la tête texturée ; étape 619 : le bronze) // (étape 616 : l'armure et le casque du guerrier ; étape 617 : bronze lisse, la tête texturée — peau) (étape 243-244 : skin = le corps des soldats, faces « default.color » — beige couleur de peau)
}

export function createArmies({ scene, groundY = 0, container = null, camera = null, clock = Date.now, badges = true, banners = true, square = false, unitScale = 1, shadowOpacity = null, onSlam = null }) { // (étape 740 : onSlam(armée, x, z) — un géant frappe le sol) // (étape 670 : square — la formation carrée, n × n) // (étape 664 : banners — false : pas de grande bannière au milieu des armées, ni sa jauge de vie) // (étape 653 : badges — false : pas de pastille au-dessus des armées) // clock : heure de la partie (figée en pause)
  const group = new THREE.Group();
  scene.add(group);
  // (étape 701 : unitScale — les soldats (guerriers, canonniers, pilleurs) plus grands, formation comprise ; shadowOpacity — l'ombre
  // au sol de toutes les unités, à cette opacité : Tourelle shoot)
  const blobMat = () => (shadowOpacity == null ? armyBlobMaterial() : (ownBlobMat ??= (() => { const m = blobParts().material.clone(); m.opacity = shadowOpacity; return m; })()));
  let ownBlobMat = null;
  const scaleOf = (kind) => (walkers(kind) && kind !== 'workers' ? unitScale : 1);
  let hiddenFn = null; // brouillard de guerre
  let showHpBars = false; // (étape 303 : jauges de vie des bannières, selon les paramètres)
  // Étape 285 : les messagers « en contact » (deux messagers à portée l'un de l'autre) : un halo doré qui pulse, un anneau au sol
  let contact = new Set();
  const contactRingGeo = new THREE.RingGeometry(2.1, 2.5, 40).rotateX(-Math.PI / 2);
  const contactRingMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8, depthWrite: false });
  const _gold = new THREE.Color('#ffc861'), _black = new THREE.Color(0), _zap = new THREE.Color('#9fd8ff'), _heal = new THREE.Color('#3dff6a'), _heat = new THREE.Color('#ff2a08'), _ghost = new THREE.Color('#8a5cff'); // (étape 479 : _heal — soignée par l'orage ; étape 480 : _ghost — invisible) // (étape 314 : _zap — l'électrocution)
  const items = new Map(); // id d'armée -> { node, materials, age, owner, data, badge }
  let selectedIds = new Set(), selectedColor = null; // (étape 485 : pour la surbrillance des armées invisibles sélectionnées)
  // Étape 256 : morts animées — la tourelle se disloque (ses morceaux tombent puis s'effacent), le géant tombe à terre.
  // `die()` (l'événement « détruite » du serveur) marque l'armée ; quand elle quitte la liste, l'animation part. Si elle a déjà
  // quitté la liste (l'événement arrive après), on la retrouve parmi les « fantômes » gardés quelques secondes.
  const dying = [];
  const ghosts = new Map(); // id -> { it, until }
  function disposeItem(it) {
    Object.values(it.materials).forEach((m) => m.dispose());
    if (it.hpBar) { it.hpBar.backMat.dispose(); it.hpBar.fillMat.dispose(); }
  }
  function startDeath(it) {
    const opts = it.doomed === true ? {} : it.doomed ?? {};
    if (!it.node.visible) { disposeItem(it); return; } // (dans le brouillard : rien à montrer)
    if (it.hpBar) it.hpBar.back.visible = it.hpBar.fill.visible = false;
    if (it.cloud) it.cloud.visible = false;
    if (it.irr) it.irr.visible = false;
    if (it.blob) it.blob.visible = false; // (étape 417 : plus d'ombre sous les morts)
    for (const m of Object.values(it.materials)) unghost(m); // (étape 486 : plus de fantôme — ses vraies couleurs pour les éclats et les corps)
    it.node.scale.setScalar(1);
    group.add(it.node);
    it.node.updateMatrixWorld(true);
    for (const m of Object.values(it.materials)) { m.transparent = true; if (it.turret) m.side = THREE.DoubleSide; if (it.turret) m.vertexColors = false; /* (étape 462 : les éclats n'ont pas l'ombre cuite — étape 628 : la tourelle mobile non plus) */ m.needsUpdate = true; } // (éclats : on voit aussi l'intérieur)
    const d = { it, t: 0, opts, impact: false };
    if (it.turret) d.debris = shatter(it);
    else if (it.kind === 'mine') d.debris = shatterMine(it); // (étape 641 : la mine — son corps et ses pattes s'éparpillent)
    if (tiered(it.kind)) d.corpses = fallSoldiers(it);
    dying.push(d);
  }
  /**
   * Étape 257 : une armée de soldats anéantie — chacun tombe à terre, dans tous les sens et pas tous en même temps, en lâchant
   * son arme (bouclier, lance, fusil, sac, dague : les pièces à la couleur du joueur), qui tombe à côté de lui ; la bannière
   * bascule. Puis tout s'efface.
   */
  function corpseGeometries(model) {
    if (!corpseGeo.has(model)) {
      const mk = (k) => {
        const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(model[k], 3));
        if (model.uv?.[k]) g.setAttribute('uv', new THREE.BufferAttribute(model.uv[k], 2));
        if (model.tint?.[k]) g.setAttribute('aTint', new THREE.BufferAttribute(model.tint[k], 4)); // (étape 793 : le guerrier détaillé — ses couleurs)
        g.computeVertexNormals(); return g;
      };
      corpseGeo.set(model, { skin: mk('skin'), flag: mk('flag'), ...Object.fromEntries(['armor', 'helm', 'pack'].filter((k) => model[k]).map((k) => [k, mk(k)])) }); // (étape 616 : le guerrier — son armure et son casque)
    }
    return corpseGeo.get(model);
  }
  function fallSoldiers(it) {
    const kind = it.kind, tier = it.tier ?? 0, model = soldierModel(kind, tier); // (étape 793 : le même guerrier que vivant)
    const sc = tierScale(tier), geo = corpseGeometries(model);
    const troop = it.node.userData.troop;
    const root = new THREE.Group();
    root.position.copy(it.node.position);
    root.rotation.y = troop?.rotation.y ?? 0;
    if (troop) root.scale.copy(troop.scale); // (étape 701 : les corps, à la taille des soldats)
    const men = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const [x, z] of formationSlots(tier, kind === 'saboteur' ? ARMY_FORMATION.sabK : 1)) {
      const a = Math.random() * Math.PI * 2, b = a + (Math.random() - 0.5) * 2.2; // (l'arme tombe à peu près du même côté)
      const body = new THREE.Group(), weap = new THREE.Group();
      body.position.set(x, 0, z); weap.position.set(x, 0, z);
      const wm = new THREE.Mesh(geo.flag, it.materials.flag);
      wm.scale.setScalar(sc); weap.add(wm);
      for (const k of ['skin', 'armor', 'helm', 'pack']) if (geo[k] && it.materials[k]) { const bm = new THREE.Mesh(geo[k], it.materials[k]); bm.scale.setScalar(sc); body.add(bm); } // (étape 616 : avec l'armure et le casque)
      root.add(body, weap);
      const axis = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), waxis = new THREE.Vector3(Math.cos(b), 0, Math.sin(b));
      const delay = Math.random() * 0.6;
      men.push({ body, weap, x, z, axis, waxis, dir: up.clone().applyAxisAngle(waxis, Math.PI / 2).setY(0).normalize(),
        delay, dur: 0.42 + Math.random() * 0.3, wdelay: Math.max(0, delay - 0.15 - Math.random() * 0.15), wdur: 0.35 + Math.random() * 0.2 });
    }
    if (troop && troop !== it.node) troop.visible = false; // (les soldats « vivants » laissent la place)
    for (const k of walkParts(it.kind)) { const u = it.materials[k]?.userData.walk; if (u) { u.uWalk.value = 0; u.uAtk.value = 0; } } // (plus de marche ; étape 623 : ni d'attaque)
    group.add(root);
    const c = Math.random() * Math.PI * 2;
    return { root, men, bannerAxis: new THREE.Vector3(Math.cos(c), 0, Math.sin(c)), banner: [it.meshes.bannerFlag, it.meshes.bannerPole].filter(Boolean) };
  }
  /** La tourelle en morceaux : chaque pièce (sphère, couronne, caisse, canons, dôme) découpée en éclats qui volent et tombent. */
  function shatter(it) {
    const root = new THREE.Group();
    const center = it.node.position.clone();
    const parts = [];
    const meshes = [];
    it.turret.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) {
      const head = m.parent === it.turret.head;
      for (const c of chunksOf(m.geometry)) {
        const piece = new THREE.Mesh(c.geo, m.material);
        _m4.copy(m.matrixWorld).multiply(_m4b.makeTranslation(c.c.x, c.c.y, c.c.z));
        _m4.decompose(piece.position, piece.quaternion, piece.scale);
        const out = new THREE.Vector3(piece.position.x - center.x, 0, piece.position.z - center.z);
        if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        out.normalize().multiplyScalar(1.2 + Math.random() * 3.2);
        const v = new THREE.Vector3(out.x, (head ? 3.5 : 1.5) + Math.random() * 3.5, out.z);
        const w = new THREE.Vector3((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
        root.add(piece);
        parts.push({ piece, v, w, r: c.r * piece.scale.x * 0.55, rest: false });
      }
    }
    group.remove(it.node); // (l'asset entier disparaît : place aux morceaux)
    group.add(root);
    return { root, parts };
  }
  /**
   * Étape 641 : la mine d'exploration détruite se disloque comme la tourelle, mais en ses pièces : le corps (avec ses yeux) saute,
   * chaque patte part de son côté en tournoyant ; tout retombe, rebondit, puis s'efface (mêmes temps que la tourelle).
   */
  function shatterMine(it) {
    const root = new THREE.Group(), parts = [];
    const center = it.node.position.clone();
    const groups = [it.node.children.filter((o) => o.isMesh && o !== it.blob), ...(it.legs ?? []).map((g) => g.children.filter((o) => o.isMesh))];
    groups.forEach((meshes, gi) => {
      if (!meshes.length) return;
      const g0 = meshes[0].geometry; if (!g0.boundingSphere) g0.computeBoundingSphere();
      const c = g0.boundingSphere.center, holder = new THREE.Group();
      meshes[0].updateWorldMatrix(true, false);
      _m4.copy(meshes[0].matrixWorld).multiply(_m4b.makeTranslation(c.x, c.y, c.z));
      _m4.decompose(holder.position, holder.quaternion, holder.scale);
      for (const m of meshes) { const piece = new THREE.Mesh(m.geometry, m.material); piece.position.set(-c.x, -c.y, -c.z); holder.add(piece); }
      const out = new THREE.Vector3(holder.position.x - center.x, 0, holder.position.z - center.z);
      if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      const body = gi === 0;
      out.normalize().multiplyScalar(body ? 0.6 + Math.random() : 2.5 + Math.random() * 3);
      const v = new THREE.Vector3(out.x, (body ? 5 : 3.5) + Math.random() * 3, out.z);
      const w = new THREE.Vector3((Math.random() - 0.5) * (body ? 5 : 12), (Math.random() - 0.5) * 8, (Math.random() - 0.5) * (body ? 5 : 12));
      root.add(holder);
      parts.push({ piece: holder, v, w, r: g0.boundingSphere.radius * holder.scale.x * (body ? 0.8 : 0.25), rest: false });
    });
    group.remove(it.node);
    group.add(root);
    return { root, parts };
  }
  /** Une géométrie découpée en éclats (au plus 8 : un par octant autour de son centre), chacun centré sur son origine. */
  function chunksOf(geo) {
    if (chunkCache.has(geo)) return chunkCache.get(geo);
    const pos = geo.attributes.position.array, nTri = pos.length / 9;
    geo.computeBoundingBox();
    const mid = geo.boundingBox.getCenter(new THREE.Vector3());
    const bins = new Map();
    for (let t = 0; t < nTri; t++) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { cx += pos[t * 9 + k * 3]; cy += pos[t * 9 + k * 3 + 1]; cz += pos[t * 9 + k * 3 + 2]; }
      const key = (cx / 3 > mid.x ? 1 : 0) + (cy / 3 > mid.y ? 2 : 0) + (cz / 3 > mid.z ? 4 : 0);
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(t);
    }
    const out = [];
    for (const tris of bins.values()) {
      const arr = new Float32Array(tris.length * 9);
      tris.forEach((t, i) => arr.set(pos.subarray(t * 9, t * 9 + 9), i * 9));
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const uv = geo.attributes.uv?.array; // (étape 627 : les éclats gardent leur texture)
      if (uv) { const u = new Float32Array(tris.length * 6); tris.forEach((t, i) => u.set(uv.subarray(t * 6, t * 6 + 6), i * 6)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); }
      g.computeBoundingSphere();
      const c = g.boundingSphere.center.clone();
      g.translate(-c.x, -c.y, -c.z);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      out.push({ geo: g, c, r: g.boundingSphere.radius });
    }
    chunkCache.set(geo, out);
    return out;
  }
  const TURRET_DEATH = { fadeFrom: 2.2, fadeS: 1.4 };
  const SOLDIER_DEATH = { fadeFrom: 2.6, fadeS: 1.4 };
  const GIANT_DEATH = { fall: 1.15, fadeFrom: 2.9, fadeS: 1.5, tilt: Math.PI / 2 - 0.06 };
  function updateDying(dt) {
    for (let i = dying.length - 1; i >= 0; i--) {
      const d = dying[i], it = d.it;
      d.t += dt;
      let fade = 1, done = false;
      if (d.debris) { // tourelle : les éclats volent, retombent, rebondissent un peu puis s'immobilisent
        for (const p of d.debris.parts) {
          if (p.rest) continue;
          p.v.y -= 14 * dt;
          p.piece.position.addScaledVector(p.v, dt);
          _q.setFromEuler(_e.set(p.w.x * dt, p.w.y * dt, p.w.z * dt));
          p.piece.quaternion.premultiply(_q);
          const floor = groundY + Math.max(0.15, p.r);
          if (p.piece.position.y < floor) {
            p.piece.position.y = floor;
            p.v.y = -p.v.y * 0.28; p.v.x *= 0.55; p.v.z *= 0.55; p.w.multiplyScalar(0.5);
            if (Math.abs(p.v.y) < 0.6 && Math.hypot(p.v.x, p.v.z) < 0.4) p.rest = true;
          }
        }
        fade = 1 - Math.max(0, d.t - TURRET_DEATH.fadeFrom) / TURRET_DEATH.fadeS;
        done = d.t >= TURRET_DEATH.fadeFrom + TURRET_DEATH.fadeS;
      } else if (d.corpses) { // soldats : ils tombent un à un, lâchent leurs armes ; la bannière bascule
        const C = d.corpses, ease = (k) => k * k;
        for (const m of C.men) {
          const k = Math.min(1, Math.max(0, (d.t - m.delay) / m.dur));
          const bounce = k >= 1 ? 0.05 * Math.max(0, Math.sin(Math.min(1, (d.t - m.delay - m.dur) / 0.25) * Math.PI)) : 0;
          m.body.quaternion.setFromAxisAngle(m.axis, ease(k) * (Math.PI / 2 - 0.05) - bounce);
          m.body.position.y = -0.06 * k;
          const kw = Math.min(1, Math.max(0, (d.t - m.wdelay) / m.wdur));
          m.weap.quaternion.setFromAxisAngle(m.waxis, ease(kw) * (Math.PI / 2 - 0.04));
          m.weap.position.set(m.x + m.dir.x * 0.35 * kw, -0.03 * kw, m.z + m.dir.z * 0.35 * kw);
        }
        const kb = Math.min(1, Math.max(0, (d.t - 0.35) / 1.0));
        for (const b of C.banner) b.quaternion.setFromAxisAngle(C.bannerAxis, ease(kb) * (Math.PI / 2 - 0.08));
        fade = 1 - Math.max(0, d.t - SOLDIER_DEATH.fadeFrom) / SOLDIER_DEATH.fadeS;
        done = d.t >= SOLDIER_DEATH.fadeFrom + SOLDIER_DEATH.fadeS;
      } else { // géant : il bascule en avant, de plus en plus vite, s'écrase (secousse), puis s'efface
        const G = GIANT_DEATH, n = it.node;
        n.rotation.order = 'YXZ';
        const k = Math.min(1, d.t / G.fall);
        let tilt = k * k * G.tilt;
        if (d.t > G.fall) tilt = G.tilt - 0.07 * Math.max(0, Math.sin(Math.min(1, (d.t - G.fall) / 0.35) * Math.PI)); // (petit rebond)
        n.rotation.x = tilt;
        n.position.y = groundY - 0.35 * k * k;
        if (it.rig) { const B = it.rig.bones; B.epaule_g.rotation.set(-1.5 * k, 0, -0.25 * k); B.epaule_d.rotation.set(-1.5 * k, 0, 0.25 * k); B.tete.rotation.x = -0.5 * k; } // (étape 646 : il tend les bras en tombant, la tête relevée)
        if (!d.impact && d.t >= G.fall) {
          d.impact = true;
          const yaw = n.rotation.y, reach = 6.5 * TROLL_K;
          d.opts.onImpact?.(n.position.x + Math.sin(yaw) * reach, n.position.z + Math.cos(yaw) * reach);
        }
        fade = 1 - Math.max(0, d.t - G.fadeFrom) / G.fadeS;
        done = d.t >= G.fadeFrom + G.fadeS;
      }
      for (const m of Object.values(it.materials)) { m.opacity = Math.max(0, fade); m.depthWrite = fade > 0.6; }
      if (done) {
        if (d.debris) { group.remove(d.debris.root); } else group.remove(it.node);
        if (d.corpses) group.remove(d.corpses.root);
        disposeItem(it);
        dying.splice(i, 1);
      }
    }
    const now = performance.now();
    for (const [id, g] of ghosts) if (now > g.until) { disposeItem(g.it); ghosts.delete(id); }
  }
  const R = ZONE_RADIUS - 0.1;
  // Pastilles du nombre d'hommes, affichées EN PERMANENCE au-dessus de la bannière (couche HTML, une par armée)
  const layer = container && badges ? document.createElement('div') : null;
  if (layer) { layer.className = 'army-badges'; container.append(layer); }

  function add(army, hex, animate) {
    const tier = tierFor(army.kind ?? 'infantry', army.men, square);
    const geo = sharedGeometries(army.kind ?? 'infantry', tier);
    const meshes = {};
    const t = tones(hex, army.kind ?? 'infantry', !!army.dark); // (étape 272 : obscure — noir-violet)
    // Étape 273 : guerriers, canonniers, saboteurs — seule la BANNIÈRE est à la couleur du joueur ; leur équipement (bouclier,
    // armes, sacs) prend la couleur de l'armée : bronze (classique) ou violet sombre (obscure)
    if (tiered(army.kind ?? 'infantry')) { t.banner = t.flag.clone(); t.flag = new THREE.Color(army.dark ? '#5e4592' : '#a8783a'); }
    const materials = Object.fromEntries(Object.entries(t).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c })]));
    if (army.kind === 'workers') { // (étape 611 : l'ouvrier texturé — la peau, l'armure légère ; la pioche en métal gris, brillante)
      materials.skin.map = loadTexture('armees/ouvrier-peau.jpg', { srgb: true, repeat: true });
      materials.men.map = loadTexture('armees/ouvrier-armure.jpg', { srgb: true, repeat: true, anisotropy: 4 });
      materials.gear.dispose();
      materials.gear = new THREE.MeshPhongMaterial({ color: t.gear, specular: '#dfe6ee', shininess: 70 });
      materials.helm.map = materials.men.map; // (étape 613 : le casque, du même cuir que l'armure)
    }
    if (army.kind === 'turret') { // (étape 627 : le bronze orné de la tourelle — étape 629 : mécanique (plaques, bandes, rivets), brillant comme le bronze lisse)
      // (étape 628 : la sphère en fuseaux rivetés, la tête en frise — étape 629 : plaques extrudées, bandes rivetées, hublots, fentes ; l'ombre cuite, la bannière double face)
      const spec = army.dark ? '#6a4fa0' : '#ffcf8a';
      materials.orn.dispose();
      delete materials.orn; // (étape 631 : plus de texture sur la tête — le bronze lisse, comme les canons)
      materials.ball = turretBallMaterial(new THREE.MeshPhongMaterial({ color: t.orn, map: loadTexture('armees/tourelle-ornements.jpg', { srgb: true, repeat: true, anisotropy: 4 }), specular: spec, shininess: 60 }));
      materials.bronze.dispose();
      materials.bronze = bronzeMaterial(!!army.dark);
      materials.bronze.vertexColors = true;
      materials.flag.vertexColors = true;
      materials.flag.side = THREE.DoubleSide;
    }
    const bronze = BRONZE_PARTS[army.kind ?? 'infantry']; // (étape 619 : le bronze des armées, centralisé — toujours lisse)
    if (bronze) for (const k of bronze) { materials[k].dispose(); materials[k] = bronzeMaterial(!!army.dark); }
    if (!army.dark && ((army.kind ?? 'infantry') === 'infantry' || army.kind === 'archer' || army.kind === 'saboteur')) materials.skin.map = loadTexture('armees/ouvrier-peau.jpg', { srgb: true, repeat: true }); // (étapes 617-618 : la tête texturée — peau)
    if (walkers(army.kind ?? 'infantry')) for (const k of walkParts(army.kind)) if (materials[k]) addWalk(materials[k]); // (étape 255 : ils marchent — étape 268 : les ouvriers aussi)
    if ((army.kind ?? 'infantry') === 'infantry') for (const k of walkParts('infantry')) if (materials[k]) addTint(materials[k], !!army.dark); // (étape 793 : les couleurs du guerrier détaillé)
    if (army.kind === 'troll') { // (étape 646 : la texture cuite — détail et AO — sur la peau, le pagne, les dents et le bronze, brillant)
      const tex = loadTexture('armees/geant.jpg', { srgb: true, anisotropy: 4 });
      for (const k of ['men', 'flag', 'bone']) materials[k].map = tex;
      materials.gear.dispose();
      materials.gear = bronzeMaterial(!!army.dark);
      materials.gear.map = tex;
    }
    if (army.kind === 'troll') { materials.pole.emissive.set(army.dark ? '#7a3cf0' : '#4fbf1a'); materials.pole.emissiveIntensity = 0.9; } // (lueurs vertes ; obscur : violettes)
    if (army.dark) for (const k of ['men', 'gear', ...(army.kind === 'turret' ? ['ball', 'orn', 'bronze'] : [])]) if (materials[k]) { materials[k].emissive.set('#2a0f55'); materials[k].emissiveIntensity = 0.6; } // (étape 272 : une lueur violette sourde) (étape 628 : et la tourelle mobile)
    if (army.kind === 'mine') { materials.men.dispose(); materials.men = bronzeMaterial(!!army.dark); } // (étape 632 : le bronze lisse commun)
    if (army.kind === 'ancient') { // (étape 462 : le bronze des bâtiments, brillant — et l'ombre cuite dans la couleur des sommets)
      materials.men.dispose();
      materials.men = new THREE.MeshPhongMaterial({ color: t.men, specular: '#ffcf8a', shininess: 60, vertexColors: true });
      materials.flag.vertexColors = true;
    }
    glowMaterial(materials.banner ?? materials.flag); // (étape 303 : la couleur du joueur — bannière, ou ce qui la porte —, émissive)
    const node = new THREE.Group();
    let cloud = null, turret = null, rig = null;
    if (army.kind === 'turret') { // tourelle mécanique : son propre asset (pas de bannière)
      turret = makeTurret(materials);
      node.add(turret.root);
    } else if (army.kind === 'ancient') { // (étape 462 : la tourelle ancienne d'Atlasien)
      turret = makeAncient(materials);
      node.add(turret.root);
    } else {
      // (étape 225 : les soldats dans un groupe qui se tourne vers là où l'armée va ; la bannière reste face à la caméra)
      const troop = walkers(army.kind ?? 'infantry') ? new THREE.Group() : node;
      if (geo.skinned) { rig = makeTrollRig(geo, materials); troop.add(rig.root); Object.assign(meshes, rig.meshes); } // (étape 646 : le géant articulé)
      else for (const k of ['men', 'flag', 'pole', 'gear', 'skin', 'helm', 'armor', 'pack']) if (geo[k] && materials[k]) troop.add(meshes[k] = new THREE.Mesh(geo[k], materials[k]));
      if (geo.bannerFlag && banners) node.add(meshes.bannerFlag = new THREE.Mesh(geo.bannerFlag, materials.banner ?? materials.flag), meshes.bannerPole = new THREE.Mesh(geo.bannerPole, materials.pole));
      if (troop !== node) { node.add(troop); troop.scale.setScalar(scaleOf(army.kind ?? 'infantry')); } // (étape 701)
      node.userData.troop = troop;
    }
    if (geo.puddle) { const pud = new THREE.Mesh(geo.puddle, materials.pole); pud.userData.noBounds = true; node.add(pud); } // (les flaques restent au sol)
    const blob = makeBlob(BLOB_K * armyFootprint(army.kind ?? 'infantry', army.men, square) * scaleOf(army.kind ?? 'infantry')); // (étape 417 : ombre diffuse au sol, comme les bâtiments)
    blob.material = blobMat(); // (étape 574)
    node.add(blob);
    let hpBar = null;
    if (tiered(army.kind ?? 'infantry') && banners) { // jauge de vie dans la bannière
      const g = hpBarGeometries();
      const backMat = new THREE.MeshBasicMaterial({ color: '#1b1b1b', transparent: true, opacity: 0.75 });
      const fillMat = new THREE.MeshBasicMaterial({ color: '#4ccd5a' });
      const back = new THREE.Mesh(g.back, backMat);
      const fill = new THREE.Mesh(g.fill, fillMat);
      back.position.set(0, HP_BAR.y, HP_BAR.z);
      fill.position.set(-(HP_BAR.w - 0.14) / 2, HP_BAR.y, HP_BAR.z);
      back.userData.noBounds = fill.userData.noBounds = true; // (pas l'asset : la taille du bouclier l'ignore)
      node.add(back, fill);
      hpBar = { back, fill, backMat, fillMat, k: -1 };
      back.visible = fill.visible = showHpBars; // (étape 303 : selon les paramètres)
    }
    node.position.set(army.x, groundY, army.z);
    if (army.kind === 'troll') { cloud = makeCloud(!!army.dark); cloud.scale.setScalar(TROLL_K); cloud.traverse((o) => { o.userData.noPick = true; }); cloud.userData.noBounds = true; node.add(cloud); }
    let legs = null;
    if (geo.legs) { // le géant : ses jambes, qui se balancent quand il marche (étape 222)
      legs = geo.legs.map((l) => {
        const g = new THREE.Group();
        g.position.set(...l.hip);
        if (l.yaw !== undefined) { g.rotation.order = 'YZX'; g.rotation.y = g.userData.yaw = l.yaw; } // (étape 632 : la patte de l'araignée, tournée vers l'extérieur — vers +x dans son repère)
        g.add(new THREE.Mesh(l.men, materials.men));
        if (l.gear) g.add(new THREE.Mesh(l.gear, materials.gear));
        g.userData.phase = l.phase ?? 0;
        node.add(g);
        return g;
      });
    }
    // (étape 738 : army.size — une armée plus grande, tout son asset (le boss final de Tourelle shoot : le géant obscur × 4) ; dans
    // un groupe intérieur — node.scale reste à l'apparition et à la mort)
    if (army.size > 1) {
      const sized = new THREE.Group();
      sized.scale.setScalar(army.size);
      for (const c of [...node.children]) sized.add(c);
      node.add(sized);
    }
    // (étape 636 : une mine qui sort de terre — pas d'animation d'apparition, elle garde sa taille ; elle regarde comme les bâtiments)
    if (army.kind === 'mine' && army.unburied) animate = false;
    if (army.kind === 'mine') node.rotation.y = BUILDING_YAW;
    if (animate) node.scale.set(army.popFull ? 0.001 : 0.6, 0.001, army.popFull ? 0.001 : 0.6); // (étape 661 : popFull — de rien à sa taille, partout)
    group.add(node);
    let badge = null;
    if (layer && army.kind !== 'troll' && army.kind !== 'workers' && army.kind !== 'mine' && army.kind !== 'messenger' && army.kind !== 'ancient') { // (étape 462 : ni la tourelle ancienne) // (le géant et les ouvriers n'ont pas de pastille)
      badge = document.createElement('div');
      badge.className = 'army-badge';
      badge.style.setProperty('--player', hex);
      if (army.dark) badge.classList.add('is-dark'); // (étape 272)
      layer.append(badge);
    }
    items.set(army.id, { node, materials, age: animate ? 0 : POP_S, popFull: !!army.popFull, owner: army.owner, data: army, badge, men: null, kind: army.kind ?? 'infantry', dark: !!army.dark, cloud, turret, meshes, tier, hpBar, legs, rig, gait: 0, walk: 0, blob });
  }

  // Étape 144 : quand le serveur envoie une position un peu différente de celle prévue (latence, armée recalée), l'armée ne
  // saute pas : l'écart (it.cx, it.cz) est ajouté puis résorbé en ~150 ms. Au-delà de 8 m (vraie téléportation) : tout de suite.
  function place(it, nowMs) {
    const p = armyPosAt(it.data, nowMs);
    const tNow = performance.now();
    if (it.cx || it.cz) {
      const k = Math.exp(-Math.max(0, tNow - (it.lastT ?? tNow)) / 150);
      it.cx *= k; it.cz *= k;
      if (Math.abs(it.cx) < 0.005 && Math.abs(it.cz) < 0.005) it.cx = it.cz = 0;
    }
    it.lastT = tNow;
    const vx = p.x + (it.cx ?? 0), vz = p.z + (it.cz ?? 0);
    if (it.kind === 'troll' || it.kind === 'turret' || it.kind === 'ancient' || tiered(it.kind) || it.kind === 'workers' || it.kind === 'mine' || it.kind === 'messenger') { // ils se tournent vers là où ils vont (étape 225 : toutes les armées)
      const dx = vx - it.node.position.x, dz = vz - it.node.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3) it.heading = Math.atan2(dx, dz);
      if (it.turret?.ball && d > 1e-4 && d < 5) { // la sphère roule : rotation autour de l'axe horizontal perpendiculaire à la marche
        _axis.set(dz / d, 0, -dx / d);
        it.turret.ball.quaternion.premultiply(_qRoll.setFromAxisAngle(_axis, d / (BALL_R * TURRET_SCALE)));
      }
      if (it.turret?.wheels && d > 1e-4 && d < 5) for (const w of it.turret.wheels) w.rotation.x += d / it.turret.wheelR; // (étape 462 : les roues crantées tournent en roulant)
    }
    it.node.position.set(vx, groundY, vz);
    return p;
  }

  return {
    /**
     * Toutes les armées : [{ id, owner, x, z, men, path, at }] (`at` sur l'horloge LOCALE) ; colorOf(idJoueur) donne la couleur.
     * Les nouvelles apparaissent avec une petite animation ; une armée en marche avance toute seule à chaque image.
     */
    set(list, colorOf, animate = true) {
      const seen = new Set();
      for (const a of list) {
        seen.add(a.id);
        const old = items.get(a.id);
        if (old && ((old.kind ?? 'infantry') !== (a.kind ?? 'infantry') || old.dark !== !!a.dark || old.owner !== a.owner)) { /* (étape 279 : une armée qui change de maître — la folie de Séléna — reprend ses couleurs) */ group.remove(old.node); old.badge?.remove(); items.delete(a.id); } // type changé : nouvel asset
        if (!items.has(a.id)) add(a, colorOf(a.owner), animate);
        const it = items.get(a.id);
        if (it.data !== a) { // nouvel état du serveur : on garde l'écart entre l'ancienne et la nouvelle prévision (résorbé ensuite)
          const nowMs = clock();
          const p0 = armyPosAt(it.data, nowMs), p1 = armyPosAt(a, nowMs);
          const ex = (it.cx ?? 0) + p0.x - p1.x, ez = (it.cz ?? 0) + p0.z - p1.z;
          if (Math.hypot(ex, ez) < 8) { it.cx = ex; it.cz = ez; } else it.cx = it.cz = 0;
        }
        it.data = a;
        if (it.hpBar) { // jauge de vie de la bannière
          const k = Math.max(0, Math.min(1, (a.hp ?? 0) / Math.max(1, a.maxHp ?? a.hp ?? 1)));
          if (Math.abs(k - it.hpBar.k) > 0.002) {
            it.hpBar.k = k;
            it.hpBar.fill.scale.x = Math.max(0.001, k);
            it.hpBar.fillMat.color.setHSL((k * 120) / 360, 0.75, 0.48); // 120° = vert, 0° = rouge
          }
        }
        if (walkers(it.kind) && tierFor(it.kind, a.men, square) !== it.tier) { // l'armée a franchi un palier : plus (ou moins) de bonshommes
          it.tier = tierFor(it.kind, a.men, square);
          const geo = sharedGeometries(it.kind, it.tier);
          for (const [k, m] of Object.entries(it.meshes)) if (geo[k]) m.geometry = geo[k];
          const r = BLOB_K * armyFootprint(it.kind, a.men, square) * scaleOf(it.kind); it.blob?.scale.set(r, 1, r); // (étape 417 : l'ombre suit la formation)
        }
        const label = it.kind === 'turret' ? `Nv ${a.level ?? 1}` : String(a.men ?? ''); // tourelle : son niveau
        if (it.badge && it.men !== label) { it.men = label; it.badge.textContent = label; }
        if (it.badge) { // (étape 279 : marquée par un esprit (œil), prise de folie (spirale), révélée par la garde de Thibalde)
          it.badge.classList.toggle('is-marked', !!a.marked);
          it.badge.classList.toggle('is-mad', !!a.mad);
          it.badge.classList.toggle('is-guarded', a.guardBy !== undefined);
        }
        place(it, clock());
      }
      for (const [id, it] of items) {
        if (seen.has(id)) continue;
        group.remove(it.node);
        it.badge?.remove();
        items.delete(id);
        if (it.doomed) startDeath(it); // (étape 256 : détruite — sa mort animée)
        else if (it.kind === 'turret' || it.kind === 'ancient' || it.kind === 'troll' || it.kind === 'mine' || tiered(it.kind)) ghosts.set(id, { it, until: performance.now() + 2500 }); // (l'événement « détruite » peut arriver juste après)
        else disposeItem(it);
      }
    },

    /**
     * Étape 256 : une tourelle ou un géant détruit en (x, z) (événement du serveur) : sa mort animée (dislocation, chute).
     * opts.onImpact(x, z) : le géant touche le sol (secousse, poussière).
     */
    /** Étape 641 : une mine ENTERRÉE détruite en (x, z) — son corps (sans pattes) se disloque, comme la mine qui marche. */
    burstMine(x, z, hex, dark = false) {
      const g = mineBodyGeometries();
      const materials = { men: bronzeMaterial(dark), flag: glowMaterial(new THREE.MeshLambertMaterial({ color: hex })) };
      const node = new THREE.Group();
      node.position.set(x, groundY, z);
      node.rotation.y = BUILDING_YAW;
      node.add(new THREE.Mesh(g.body, materials.men), new THREE.Mesh(g.eyes, materials.flag));
      startDeath({ node, materials, kind: 'mine', legs: [], doomed: {} });
    },
    die(kind, x, z, opts = {}) {
      let best = null, bd = 8;
      for (const it of items.values()) {
        if (it.kind !== kind || it.doomed) continue;
        const d = Math.hypot(it.node.position.x - x, it.node.position.z - z);
        if (d < bd) { bd = d; best = it; }
      }
      if (opts.id !== undefined && items.get(opts.id)?.kind === kind && !items.get(opts.id).doomed) best = items.get(opts.id); // (étape 670 : celle-là — pas sa voisine)
      if (best) { best.doomed = opts; return; }
      for (const [id, g] of ghosts) {
        if (g.it.kind !== kind || Math.hypot(g.it.node.position.x - x, g.it.node.position.z - z) > 8) continue;
        ghosts.delete(id);
        g.it.doomed = opts;
        startDeath(g.it);
        return;
      }
    },

    /** Tourelle mécanique verrouillée sur une cible en (x, z) : sa tête la vise en continu (appelé à chaque image). */
    aimTurret(id, x, z) {
      const it = items.get(id);
      if (!it) return; // (étape 225 : toutes les armées se tournent vers leur cible — la tourelle, sa tête)
      it.aimHeading = Math.atan2(x - it.node.position.x, z - it.node.position.z);
      it.aimUntil = performance.now() + 400; // (relâchée peu après la fin du combat)
    },

    /**
     * Étape 622 : une salve de canonniers vers (x, z) — l'armée se tourne vers la cible ; renvoie la bouche du fusil de chaque tireur
     * (au plus `max`, répartis dans la formation) [[x, y, z], …] dans le monde, ou null.
     */
    gunnerShot(id, x, z, max = 16) {
      const it = items.get(id);
      const troop = it?.node.userData.troop;
      if (!it || it.kind !== 'archer' || !troop) return null;
      it.aimHeading = Math.atan2(x - it.node.position.x, z - it.node.position.z);
      it.aimUntil = performance.now() + 1500;
      troop.updateWorldMatrix(true, false);
      const tier = it.tier ?? 0, sc = tierScale(tier), slots = formationSlots(tier), step = Math.max(1, slots.length / max), out = [];
      for (let k = 0; k < slots.length && out.length < max; k += step) {
        const [sx, sz] = slots[Math.floor(k)];
        _v.set(sx + GUNNER_MUZZLE[0] * sc, GUNNER_MUZZLE[1] * sc, sz + GUNNER_MUZZLE[2] * sc).applyMatrix4(troop.matrixWorld);
        out.push([_v.x, _v.y, _v.z]);
      }
      return out;
    },

    /**
     * Tourelle mécanique qui tire vers (x, z) : sa tête se tourne aussitôt vers la cible (et y reste un moment). Renvoie la
     * position des bouches de ses deux canons [[x, y, z], [x, y, z]], ou null.
     */
    /**
     * Étape 653 : une tourelle PILOTÉE (Le Grand Pillage) — posée en (x, z) (sa sphère roule d'elle-même), sa tête tournée vers
     * `aim` (rad, comme `heading` : 0 = vers +z) ; `instant` : tout de suite (la mienne, à la souris), sinon en douceur.
     */
    drive(id, x, z, aim = null, instant = false) {
      const it = items.get(id);
      if (!it) return;
      if (it.data.x !== x || it.data.z !== z || it.data.path?.length) it.data = { ...it.data, x, z, path: [] };
      it.cx = it.cz = 0; // (pas de rattrapage : la position est déjà la bonne)
      place(it, clock());
      if (aim !== null && it.turret) {
        it.aimHeading = aim;
        it.aimUntil = Infinity;
        if (instant) it.turret.head.rotation.y = aim;
      }
    },

    turretShot(id, x, z, snap = true) { // (étape 654 : snap = false — la tête garde son orientation : une tourelle pilotée, dont la tête tourne en douceur)
      const it = items.get(id);
      if (!it?.turret) return null;
      if (snap) {
        it.aimHeading = Math.atan2(x - it.node.position.x, z - it.node.position.z);
        it.aimUntil = performance.now() + 2500;
        it.turret.head.rotation.y = it.aimHeading;
      }
      it.node.updateMatrixWorld(true);
      return it.turret.muzzles.map((m) => { m.getWorldPosition(_v); return [_v.x, _v.y, _v.z]; });
    },

    /**
     * Étape 694 : les pots d'échappement d'une tourelle ancienne, dans le monde — [[x, y, z, dx, dy, dz], …] (dx, dy, dz : la
     * direction où ils soufflent, unitaire), ou null.
     */
    exhaustsOf(id) {
      const it = items.get(id);
      if (!it?.turret?.exhausts || !it.node.visible) return null;
      it.node.updateMatrixWorld(true);
      return it.turret.exhausts.map(([a, b]) => {
        a.getWorldPosition(_v); const x = _v.x, y = _v.y, z = _v.z;
        b.getWorldPosition(_v); const dx = _v.x - x, dy = _v.y - y, dz = _v.z - z, l = Math.hypot(dx, dy, dz) || 1;
        return [x, y, z, dx / l, dy / l, dz / l];
      });
    },

    /**
     * Étape 773 : là où jaillit le feu du BOOST d'une armée — [[x, y, z, dx, dy, dz], …] comme exhaustsOf (vers l'arrière), ou null.
     * Une tourelle : ses pots d'échappement ; des soldats : le dos de chacun (au plus `max`, répartis dans la formation) ; une mine
     * ou un géant : le dos de son corps (selon sa taille).
     */
    boostPointsOf(id, max = 6) {
      const it = items.get(id);
      if (!it || it.doomed || !it.node.visible) return null;
      if (it.turret) return it.turret.exhausts ? this.exhaustsOf(id) : null;
      const troop = it.node.userData.troop ?? it.node;
      troop.updateWorldMatrix(true, false);
      const ry = troop.rotation.y + (troop === it.node ? 0 : it.node.rotation.y), bx = -Math.sin(ry), bz = -Math.cos(ry);
      if (troop !== it.node && walkers(it.kind)) {
        const tier = it.tier ?? 0, sc = tierScale(tier), slots = formationSlots(tier), step = Math.max(1, slots.length / max), out = [];
        for (let k = 0; k < slots.length && out.length < max; k += step) {
          const [sx, sz] = slots[Math.floor(k)];
          _v.set(sx, 1.15 * sc, sz - 0.3 * sc).applyMatrix4(troop.matrixWorld);
          out.push([_v.x, _v.y, _v.z, bx, 0.25, bz]);
        }
        return out;
      }
      if (!it.backBox) { // (sa taille, une fois : les sommets de son modèle, dans son repère — l'avant vers +z)
        const pts = nodePoints(it.node);
        let h = 0, minZ = 0, minX = 0, maxX = 0;
        for (let i = 0; i < pts.length; i += 3) { h = Math.max(h, pts[i + 1]); minZ = Math.min(minZ, pts[i + 2]); minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); }
        it.backBox = { h, back: Math.max(0.3, -minZ), w: maxX - minX };
      }
      const k = it.node.scale.y, { h, back, w } = it.backBox;
      const x = it.node.position.x + bx * back * 0.8 * k, z = it.node.position.z + bz * back * 0.8 * k, y = it.node.position.y + h * 0.55 * k;
      const s = w * 0.22 * k; // (deux jets, de part et d'autre du dos)
      return [[x + bz * s, y, z - bx * s, bx, 0.25, bz], [x - bz * s, y, z + bx * s, bx, 0.25, bz]];
    },

    /** Armées irradiées (par un géant ennemi) : un petit nuage vert tourne autour d'elles. `ids` : Set. */
    setIrradiated(ids) {
      for (const [id, it] of items) {
        const on = ids.has(id);
        if (on && !it.irr) { it.irr = makeCloud(); it.irr.scale.set(0.75, 0.6, 0.75); it.irr.userData.noBounds = true; it.node.add(it.irr); }
        if (!on && it.irr) { it.node.remove(it.irr); it.irr = null; }
      }
    },

    /** Étape 485 : les armées sélectionnées (Set d'ids) et ma couleur — une armée invisible sélectionnée s'illumine sur ses bords. */
    setSelected(ids, color) { selectedIds = ids ?? new Set(); selectedColor = color ?? null; },
    /** Armée sélectionnée (couleurs vives, légèrement transparente), ou null. */
    /** Armée(s) sélectionnée(s) : un id, un Set d'ids, ou null. */
    /** Étape 595 : préchargement — les éclats de chaque tourelle présente et les corps de chaque sorte de soldats, calculés d'avance. */
    warmDeaths() {
      for (const it of items.values()) it.turret?.root.traverse((o) => { if (o.isMesh) chunksOf(o.geometry); });
      for (const model of [WARRIOR, WARRIOR_HD, GUNNER, SABOTEUR]) corpseGeometries(model);
    },
    highlight(id, color = null) {
      const on = (k) => (id instanceof Set ? id.has(k) : k === id);
      for (const [k, it] of items) setHighlighted(Object.values(it.materials), on(k), color);
    },

    /** Position actuelle d'une armée : { x, z, arrived } ou null. */
    /** Brouillard de guerre : `fn(owner, x, z)` -> true si l'armée est cachée (une armée ennemie hors de ma vision). */
    setHidden(fn) { hiddenFn = fn; },
    isShown(id) { return items.get(id)?.node.visible ?? false; },
    /** Étape 213 : rayon du cercle de sélection d'une armée (sa taille réelle, selon son effectif). */
    /** Étape 651 : le dôme qui enveloppe cette armée (ses soldats, sa bannière, son asset) : { r, h } ou null. */
    domeOf(id) { const it = items.get(id); return it && !it.doomed ? domeOfNode(it.node) : null; },
    radiusOf(id) { const it = items.get(id); return it ? armyFootprint(it.kind, it.data.men, square) * scaleOf(it.kind) : 0; },

    positionOf(id, nowMs = clock()) {
      const it = items.get(id);
      return it ? armyPosAt(it.data, nowMs) : null;
    },

    /** Armée sous un rayon (collider en boîte) : { id, owner, x, z, distance } ou null. */
    pick(raycaster) {
      let best = null;
      for (const [id, it] of items) {
        if (!it.node.visible) continue; // cachée par le brouillard
        const { x, z } = it.node.position;
        // Deux boîtes grossières : les soldats (basse, toute l'emprise) et la bannière (haute mais fine), pour ne pas
        // masquer ce qui se trouve derrière une armée (un centre de commandement, par exemple)
        let distance = Infinity;
        if (tiered(it.kind)) {
          // Étape 213 : une boîte basse à la taille réelle de la formation (un ou deux rangs) et la bannière (haute, fine)
          const half = armyFootprint(it.kind, it.data.men) * 0.82; // (le carré inscrit dans son cercle, à peu près)
          _box.min.set(x - half, groundY, z - half);
          _box.max.set(x + half, groundY + 1.9, z + half);
          if (raycaster.ray.intersectBox(_box, _hit)) distance = raycaster.ray.origin.distanceTo(_hit);
          for (const m of [it.meshes.bannerFlag, it.meshes.bannerPole]) if (m) distance = Math.min(distance, meshHitDistance(raycaster, m)); // (la bannière)
        } else if (it.kind === 'workers') { // (étape 576 : les ouvriers — une boîte qui entoure tout le convoi, plus besoin de toucher un bonhomme)
          const half = armyFootprint('workers', it.data.men) * 1.1 + 0.8;
          _box.min.set(x - half, groundY, z - half);
          _box.max.set(x + half, groundY + 2.6, z + half);
          if (raycaster.ray.intersectBox(_box, _hit)) distance = raycaster.ray.origin.distanceTo(_hit) - 0.3;
        } else if (it.kind === 'messenger') { // (étape 285 : le cavalier — une boîte à sa taille, la bannière comprise)
          _box.min.set(x - 1.3, groundY, z - 1.3);
          _box.max.set(x + 1.3, groundY + 4.5, z + 1.3);
          if (raycaster.ray.intersectBox(_box, _hit)) distance = raycaster.ray.origin.distanceTo(_hit) - 0.3;
        } else if (it.kind === 'mine') {
          // Étape 257 : la mine d'exploration est toute petite — une boîte un peu plus large qu'elle suffit (avant : il fallait
          // toucher l'araignée elle-même, presque impossible à cibler), prioritaire sur ce qui l'entoure
          _box.min.set(x - 2.4, groundY, z - 2.4); // (étape 633 : à la taille de la mine, deux fois plus grande)
          _box.max.set(x + 2.4, groundY + 2.4, z + 2.4);
          if (raycaster.ray.intersectBox(_box, _hit)) distance = raycaster.ray.origin.distanceTo(_hit) - 0.5;
        } else {
          // Le géant, la tourelle, les ouvriers : le rayon doit toucher l'asset lui-même (pas le nuage du géant)
          const half = armyFootprint(it.kind) + 1;
          _box.min.set(x - half, groundY, z - half);
          _box.max.set(x + half, groundY + 12, z + half);
          if (raycaster.ray.intersectBox(_box, _hit)) distance = meshHitDistance(raycaster, it.node);
        }
        if (distance === Infinity) continue;
        if (!best || distance < best.distance) best = { id, owner: it.owner, x, z, distance };
      }
      return best;
    },

    /** À chaque image : marche des armées, petite animation d'apparition, position des pastilles (width / height : taille du canvas en px CSS). */
    /** Étape 285 : les messagers en contact (un Set d'ids d'armées) — ils brillent. */
    setContact(ids) { contact = ids ?? new Set(); },
    /** Étape 314 : une armée électrocutée (tonnerre du chaos) — ses matériaux crépitent de blanc bleuté pendant `ms`. */
    electrify(id, ms = 1500) { const it = items.get(id); if (it) it.electricUntil = performance.now() + ms; },
    /** Étape 479 : soignée par l'orage (Childéric) — l'armée luit en vert pendant `ms`. */
    /** Étape 697 : la SURCHAUFFE (Tourelle shoot) — elle rougit pendant `ms` avant d'exploser ; ms = 0 : finie (couleurs rendues). */
    overheat(id, ms = 2000) { const it = items.get(id); if (!it) return; if (ms > 0) { it.heatFrom = performance.now(); it.heatMs = ms; } else if (it.heatMs) { it.heatMs = 0; for (const m of Object.values(it.materials)) if (m.emissive) { m.emissive.copy(m.userData.emi0 ?? _black); delete m.userData.emi0; restoreGlow(m); } } },
    healGlow(id, ms = 2500) { const it = items.get(id); if (it) { it.healUntil = performance.now() + ms; it.healMs = ms; } },
    /** Étape 303 : les jauges de vie dans les bannières (paramètre « Jauges de vie sur la carte »). */
    setHpBars(on) { showHpBars = !!on; for (const it of items.values()) if (it.hpBar && !it.doomed) it.hpBar.back.visible = it.hpBar.fill.visible = showHpBars; },
    update(dt, nowMs = clock(), width = 0, height = 0) {
      const pulse = 0.17 + 0.12 * Math.sin(performance.now() / 180); // (doux : la bannière garde sa couleur)
      for (const [id, it] of items) {
        const on = contact.has(id);
        if (on && !it.contactRing) { it.contactRing = new THREE.Mesh(contactRingGeo, contactRingMat); it.contactRing.position.y = 0.06; it.contactRing.userData.noPick = true; it.contactRing.userData.noBounds = true; it.node.add(it.contactRing); }
        if (!on && it.contactRing) { it.node.remove(it.contactRing); it.contactRing = null; for (const m of Object.values(it.materials)) if (m.emissive) { m.emissive.copy(_black); restoreGlow(m); } }
        if (on) { for (const [k, m] of Object.entries(it.materials)) if (m.emissive && k !== 'flag' && !m.userData.playerGlow) m.emissive.copy(_gold).multiplyScalar(pulse); it.contactRing.scale.setScalar(1 + 0.08 * Math.sin(performance.now() / 180)); }
        // Étape 314 : électrocution — un scintillement irrégulier, blanc bleuté, plus fort au début
        { // (étape 480 : invisible — Akhenor — : un fantôme translucide, violet, qui ondule ; visible de lui, de ses alliés, ou détectée)
          const want = !!it.data.invisible && !it.doomed;
          if (want !== !!it.ghost) {
            it.ghost = want;
            if (it.blob) { // (étape 484 : son ombre au sol, plus légère)
              ghostBlobMat ??= (() => { const m = blobParts().material.clone(); m.opacity = 0.12; return m; })();
              it.blob.material = want ? ghostBlobMat : blobMat();
            }
            for (const m of Object.values(it.materials)) { if (want) ghostify(m); else unghost(m); }
          }
          if (want) { // (la teinte, à chaque image : d'autres effets — la lueur du joueur — la changeraient ; étape 485 : sélectionnée, ses bords à ma couleur)
            const sel = selectedIds.has(id) && selectedColor;
            for (const m of Object.values(it.materials)) {
              const g = m.userData.ghost0; if (!g) continue;
              if (m.color) m.color.copy(GHOST_COLOR);
              if (m.emissive) { m.emissive.copy(GHOST_EMI); m.emissiveIntensity = 1; }
              g.rimK.value = sel ? 1 : 0;
              if (sel) g.rim.value.set(selectedColor);
            }
          }
        }
        if (it.healUntil) { // (étape 479 : soignée par l'orage — une lueur verte qui s'éteint doucement)
          const left = it.healUntil - performance.now();
          if (left <= 0) { it.healUntil = 0; for (const m of Object.values(it.materials)) if (m.emissive) { m.emissive.copy(m.userData.emi0 ?? _black); delete m.userData.emi0; restoreGlow(m); } }
          else {
            for (const m of Object.values(it.materials)) if (m.emissive && !m.userData.emi0) m.userData.emi0 = m.emissive.clone();
            const k = Math.min(1, left / 900) * (0.75 + 0.15 * Math.sin(performance.now() / 90));
            for (const m of Object.values(it.materials)) if (m.emissive) m.emissive.copy(_heal).multiplyScalar(k);
          }
        }
        if (it.heatMs) { // (étape 697 : de plus en plus rouge, avec un léger tremblement de la lueur)
          for (const m of Object.values(it.materials)) if (m.emissive && !m.userData.emi0) m.userData.emi0 = m.emissive.clone();
          const k = Math.min(1, (performance.now() - it.heatFrom) / it.heatMs);
          const g = (0.35 + 1.15 * k) * (0.88 + 0.12 * Math.sin(performance.now() / (60 - 35 * k)));
          for (const m of Object.values(it.materials)) if (m.emissive) m.emissive.copy(_heat).multiplyScalar(g);
        }
        if (it.electricUntil) {
          const left = it.electricUntil - performance.now();
          if (left <= 0) { it.electricUntil = 0; for (const m of Object.values(it.materials)) if (m.emissive) { m.emissive.copy(m.userData.emi0 ?? _black); delete m.userData.emi0; restoreGlow(m); } }
          else {
            for (const m of Object.values(it.materials)) if (m.emissive && !m.userData.emi0) m.userData.emi0 = m.emissive.clone(); // (rendue à la fin)
            const k = (Math.random() < 0.45 ? 1 : 0.15) * Math.min(1, left / 600) * 1.4;
            for (const m of Object.values(it.materials)) if (m.emissive) m.emissive.copy(_zap).multiplyScalar(k);
          }
        }
      }
      for (const it of items.values()) {
        if (it.data.path?.length) place(it, nowMs);
        if (!it.turret) { // rotation douce vers sa cible (étape 225), sinon vers la direction de marche (par le plus court chemin)
          // (étape 636 : une mine qui s'enterre se tourne comme les bâtiments — l'orientation de la mine enterrée)
          const want = it.kind === 'mine' && it.data.buryUntil ? BUILDING_YAW : it.aimUntil > performance.now() ? it.aimHeading : it.heading;
          const o = it.node.userData.troop ?? it.node;
          if (want !== undefined) {
            const d = Math.atan2(Math.sin(want - o.rotation.y), Math.cos(want - o.rotation.y));
            o.rotation.y += d * Math.min(1, dt * (it.kind === 'troll' ? 3 : 5));
          }
        }
        if (it.turret?.chassis && it.heading !== undefined) { // (étape 462 : le châssis de la tourelle ancienne se tourne vers là où elle va)
          const c = it.turret.chassis, d = Math.atan2(Math.sin(it.heading - c.rotation.y), Math.cos(it.heading - c.rotation.y));
          c.rotation.y += d * Math.min(1, dt * 3);
        }
        if (it.turret) { // tourelle mécanique : la tête vise sa cible (après un tir), sinon regarde là où elle va
          const want = it.aimUntil > performance.now() ? it.aimHeading : it.heading;
          if (want !== undefined) {
            const h = it.turret.head;
            const d = Math.atan2(Math.sin(want - h.rotation.y), Math.cos(want - h.rotation.y));
            h.rotation.y += d * Math.min(1, dt * 6);
          }
        }
        if (walkers(it.kind)) { // étape 255 : les soldats marchent (étape 268 : les ouvriers aussi) — le pas suit la vitesse de l'armée
          const moving = !!it.data.path?.length && !armyPosAt(it.data, nowMs).arrived;
          it.walk += ((moving ? 1 : 0) - it.walk) * Math.min(1, dt * 6);
          if (it.walk > 0.01) it.gait += dt * Math.min(14, (2 * Math.PI * (it.data.speed ?? 1.7)) / 1.7);
          // (étape 623 : les guerriers au combat, à l'arrêt — l'estocade de leurs lances)
          const fight = it.kind === 'infantry' && !!it.data.engaged && !moving ? 1 : 0;
          it.atk = (it.atk ?? 0) + (fight - (it.atk ?? 0)) * Math.min(1, dt * 5);
          if (it.atk > 0.001) it.atkT = (it.atkT ?? Math.random() * 10) + dt; else it.atk = 0;
          for (const k of walkParts(it.kind)) { const u = it.materials[k]?.userData.walk; if (u) { u.uGait.value = it.gait; u.uWalk.value = it.walk; u.uAtk.value = it.atk; u.uAtkT.value = it.atkT ?? 0; } }
        }
        if (it.legs && it.kind === 'mine') { // étape 234 : l'araignée court — ses pattes s'agitent vite, en alternance (étape 632 : six pattes, deux trépieds)
          const moving = !!it.data.path?.length && !armyPosAt(it.data, nowMs).arrived;
          it.walk += ((moving ? 1 : 0) - it.walk) * Math.min(1, dt * 8);
          // (étape 765 : une araignée agrandie — la mine géante de Tourelle shoot, army.size — : des pas plus lents et un balancement
          // plus doux et plus faible, sinon, grossie, elle semble trembler)
          const big = (it.data.size ?? 1) > 1;
          if (moving) it.gait += dt * (big ? 6 : 16);
          it.legs.forEach((leg) => { const ph = it.gait + leg.userData.phase; leg.rotation.y = leg.userData.yaw + Math.sin(ph) * 0.32 * it.walk; leg.rotation.z = Math.max(0, Math.cos(ph)) * 0.38 * it.walk; }); // (en avant / en arrière ; levée pendant l'aller)
          // (étape 765 : la géante — une houle douce, sans à-coups ; étape 774 : elle ne marche plus — elle RESPIRE, même immobile)
          if (big) it.breath = (it.breath ?? Math.random() * 10) + dt;
          const bob = big ? (0.5 - 0.5 * Math.cos(it.breath * 3.5)) * 0.02 : Math.abs(Math.sin(it.gait * 2)) * 0.06 * it.walk;
          for (const m of Object.values(it.meshes)) m.position.y = bob * MINE_SCALE;
        } else if (it.legs && it.kind === 'messenger') { // étape 285 : le cheval galope — ses jambes battent, son corps monte et descend
          const moving = !!it.data.path?.length && !armyPosAt(it.data, nowMs).arrived;
          it.walk += ((moving ? 1 : 0) - it.walk) * Math.min(1, dt * 6);
          if (moving) it.gait += dt * 10;
          it.legs.forEach((leg) => { leg.rotation.x = Math.sin(it.gait + leg.userData.phase) * 0.65 * it.walk; });
          const bob = Math.abs(Math.sin(it.gait)) * 0.14 * it.walk;
          for (const m of Object.values(it.meshes)) m.position.y = bob;
          for (const leg of it.legs) leg.position.y = MSG_HIP_Y + bob;
        } else if (it.rig) { // étape 646 : le géant articulé — il respire, marche, frappe le sol pendant le séisme
          poseTroll(it, dt, nowMs);
          if (it.slamHit) { it.slamHit = false; onSlam?.(it.data, it.node.position.x, it.node.position.z); } // (étape 740)
        }
        if (it.cloud) { it.cloud.rotation.y += dt * 0.7; it.cloud.position.y = Math.sin(nowMs / 700) * 0.25; } // le nuage tourne
        if (it.irr) it.irr.rotation.y -= dt * 1.4; // nuage de l'irradiation (en sens inverse)
        const hide = !!hiddenFn?.(it.owner, it.node.position.x, it.node.position.z, it.data); // (étape 279 : + l'armée — marquée, révélée…)
        it.node.visible = !hide;
        if (it.badge) it.badge.style.display = hide ? 'none' : '';
        if (it.badge && camera && width > 0 && !hide) {
          _v.set(it.node.position.x, groundY + (it.turret ? 8.6 : ARMY_HEIGHT + 1.1), it.node.position.z).project(camera);
          it.badge.style.transform = `translate(${((_v.x + 1) / 2) * width}px, ${((1 - _v.y) / 2) * height}px) translate(-50%, -50%)`;
        }
        if (it.age >= POP_S) continue;
        it.age += dt;
        const e = easeOutBack(Math.min(1, it.age / POP_S));
        if (it.popFull) it.node.scale.setScalar(Math.max(0.001, e)); // (étape 661 : de l'échelle 0 à 1 — le Grand Pillage)
        else it.node.scale.set(0.6 + 0.4 * Math.min(1, e), Math.max(0.001, e), 0.6 + 0.4 * Math.min(1, e));
      }
      updateDying(dt); // (étape 256 : morts animées)
    },

    dispose() {
      for (const it of items.values()) Object.values(it.materials).forEach((m) => m.dispose());
      layer?.remove();
      items.clear();
      scene.remove(group);
      if (shared) { for (const k of Object.values(shared)) Object.values(k).forEach((g) => g.dispose()); shared = null; }
      cloudMat?.dispose(); cloudGeo?.dispose(); cloudMat = cloudGeo = null;
      if (turretShared) { Object.values(turretShared).forEach((g) => g.dispose()); turretShared = null; }
      if (ancientShared) { for (const o of Object.values(ancientShared)) for (const g of Object.values(o)) g.dispose(); ancientShared = null; } // (étape 462)
    },
  };
}
