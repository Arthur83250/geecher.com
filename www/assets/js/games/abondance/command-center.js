// Centre de commandement (étape 212 : remodelé d'après les miniatures) : low poly, léger bevel, sans texture, aux tons du
// joueur (corps, pierre claire, toits sombres) avec de l'or et, au dernier niveau, des lueurs vertes d'uranium. Il grandit
// légèrement avec son niveau (étape 355 : emprise CENTER_FOOTPRINT, de 4 à 7,6 m — les assets à la même échelle que dans Blender) :
//   niveau 1 (affiché 0) : une tour carrée dans une muraille carrée crénelée ; au sommet, quatre colonnes portent un toit pointu ;
//   niveau 2 (1) : une grande tour ronde à colonnade et toit conique, dans une muraille octogonale à pilastres ;
//   niveau 3 (2) : un petit château sur un socle à escalier : une haute tour centrale, quatre tours d'angle, des engrenages d'or,
//                  des cheminées ;
//   niveau 4 (3) : un château plus grand sur un socle rond hérissé de pics, sept tours, un temple à fronton, des cheminées ;
//   niveau 5 (4) : une citadelle sur un immense socle à escaliers : bras mécaniques et pics géants tout autour, une grande tour
//                  centrale enlacée de fleurs géantes portant une sphère d'or dans un anneau articulé (qui tourne), des tours à
//                  dômes d'or et lueurs vertes, la statue d'or de Guerrion sur la place, des jardins.
// Les formes sont communes à tous les joueurs (construites une fois par niveau) ; seules les couleurs changent. Les pièces
// tournantes (engrenages, anneau) sont des objets à part, animés dans update().

import * as THREE from 'three';
import { meshHitDistance } from './pick-mesh.js';
import { setHighlighted } from './highlight.js';
import { disposeCannons, makeRadar, disposeRadar } from './cannon.js';
import { centerFootprint, BUILDING_YAW } from './zones.js'; // (étape 370 : plus de place pavée — la zone réservée, CENTER_RESERVE, reste sans visuel)
import { makeBlob } from './building-blobs.js';
import { fowPatch, FOW, FOW_PARS, fowGlsl } from './fog-of-war.js';
import { glowMaterial } from './player-glow.js';
import { CENTER_L1, CENTER_L1_HEIGHT, CENTER_L2, CENTER_L2_HEIGHT, CENTER_L3, CENTER_L3_HEIGHT, CENTER_L3_GEARS, CENTER_L4, CENTER_L4_HEIGHT, CENTER_L4_GEARS, CENTER_L5, CENTER_L5_HEIGHT, CENTER_L5_GEARS } from './center-models.js';

const BEVEL = 0.07;
const POP_S = 0.7;
const KEYS = ['wood', 'stone', 'roof', 'gold', 'glow', 'leaf', 'brick', 'slate', 'door', 'bronze', 'black', 'steel', 'pine', 'tile', 'uranium', 'grass', 'water']; // (étape 368 : uranium lumineux, pelouses, bassins — le niveau 5) (étape 353 : bronze brillant, noir — le niveau 3 ; étape 357 : acier brillant, sapins, tuiles rouges — le niveau 4)  // (wood : couleur du joueur ; gold, glow, leaf : fixes ; étape 289 : brick, slate, door — le niveau 1)
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

/** Boîte de taille sx × sy × sz aux arêtes légèrement biseautées, centrée sur l'origine. */
function bevelBox(sx, sy, sz, b = BEVEL) {
  b = Math.min(b, sx / 4, sy / 4, sz / 4);
  const shape = new THREE.Shape()
    .moveTo(-sx / 2, -sy / 2).lineTo(sx / 2, -sy / 2).lineTo(sx / 2, sy / 2).lineTo(-sx / 2, sy / 2).closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, sz - 2 * b), steps: 1, curveSegments: 1,
    bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelOffset: -b * 0.6, bevelSegments: 1,
  });
  geo.translate(0, 0, -(sz - 2 * b) / 2);
  return geo;
}

/** Assemble des formes (déjà placées) en une seule géométrie : un seul objet à dessiner par ton. */
function merge(parts) {
  const pos = [], nor = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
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

const at = (geo, x, y, z, ry = 0) => {
  if (ry) geo.rotateY(ry);
  return geo.translate(x, y, z);
};

/** Constructeur : des listes de formes par ton, et quelques aides d'architecture. */
function builder() {
  const P = Object.fromEntries(KEYS.map((k) => [k, []]));
  const spins = [];
  const B = {
    P, spins,
    box: (k, w, h, d, x, y, z, ry = 0) => P[k].push(at(bevelBox(w, h, d), x, y + h / 2, z, ry)),
    cyl: (k, rt, rb, h, x, y, z, seg = 12) => P[k].push(at(new THREE.CylinderGeometry(rt, rb, h, seg), x, y + h / 2, z)),
    cone: (k, r, h, x, y, z, seg = 12) => P[k].push(at(new THREE.ConeGeometry(r, h, seg), x, y + h / 2, z)),
    sphere: (k, r, x, y, z, sy = 1, ws = 12, hs = 8, half = false) => P[k].push(at(new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI).scale(1, sy, 1), x, y, z)),
    /** Colonne : base, fût, chapiteau (pierre claire). */
    column: (x, z, y0, h, r = 0.16) => {
      P.stone.push(at(bevelBox(r * 2.6, 0.12, r * 2.6, 0.03), x, y0 + 0.06, z));
      P.stone.push(at(new THREE.CylinderGeometry(r, r * 1.08, h - 0.24, 8), x, y0 + 0.12 + (h - 0.24) / 2, z));
      P.stone.push(at(bevelBox(r * 2.8, 0.12, r * 2.8, 0.03), x, y0 + h - 0.06, z));
    },
    /** Tour ronde : fût (couleur du joueur), bandeau, chemin de ronde à créneaux, toit conique (ou dôme d'or). */
    roundTower: (x, z, y0, R, H, { roof = 'cone', roofH = R * 1.6, crenels = true, colonnade = false } = {}) => {
      P.wood.push(at(new THREE.CylinderGeometry(R, R * 1.06, H, 14), x, y0 + H / 2, z));
      P.stone.push(at(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.22, 14), x, y0 + H * 0.55, z));
      P.stone.push(at(new THREE.CylinderGeometry(R * 1.16, R * 1.02, 0.35, 14), x, y0 + H + 0.17, z));
      if (crenels) for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; P.stone.push(at(bevelBox(R * 0.42, 0.34, 0.2, 0.03), x + Math.cos(a) * R * 1.08, y0 + H + 0.52, z + Math.sin(a) * R * 1.08, -a + Math.PI / 2)); }
      let top = y0 + H + 0.35;
      if (colonnade) { // une colonnade ouverte sous le toit
        const n = 10;
        for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; B.column(x + Math.cos(a) * R * 0.85, z + Math.sin(a) * R * 0.85, top, R * 0.55, R * 0.07); }
        P.roof.push(at(new THREE.CylinderGeometry(R * 0.95, R * 0.95, 0.12, 14), x, top + R * 0.55 + 0.06, z));
        top += R * 0.55 + 0.12;
      }
      if (roof === 'cone') P.roof.push(at(new THREE.ConeGeometry(R * 1.05, roofH, 14), x, top + roofH / 2, z));
      else if (roof === 'dome') P.gold.push(at(new THREE.SphereGeometry(R * 0.95, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), x, top, z));
      return top + (roof === 'cone' ? roofH : roof === 'dome' ? R : 0);
    },
    /** Engrenage d'or (tourne : objet à part), dans le plan vertical face à la caméra (axe z) ou de côté (axe x). */
    gear: (x, y, z, r, axis = 'z', speed = 0.6) => {
      const shape = new THREE.Shape();
      const n = Math.max(8, Math.round(r * 10));
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 0.5) / n) * Math.PI * 2, a2 = ((k + 1) / n) * Math.PI * 2;
        for (const [a, rr] of [[a0, r], [a0 + 0.05, r * 1.18], [a1 - 0.05, r * 1.18], [a1, r], [a2, r]]) { const px = Math.cos(a) * rr, py = Math.sin(a) * rr; if (!k && a === a0) shape.moveTo(px, py); else shape.lineTo(px, py); }
      }
      const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true); shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.07);
      if (axis === 'x') g.rotateY(Math.PI / 2);
      spins.push({ key: 'gold', geo: g, x, y, z, axis, speed });
    },
    /** Cheminée de pierre (sommet en top) : renvoie son sommet (la fumée en sort). */
    chimney: (x, z, y0, top, w = 0.6) => {
      P.stone.push(at(bevelBox(w, top - y0 - 0.2, w, 0.05), x, (top - 0.2 + y0) / 2, z));
      P.roof.push(at(bevelBox(w * 1.3, 0.22, w * 1.3, 0.05), x, top - 0.1, z));
      return { x, y: top, z };
    },
    /** Pic (cône) qui jaillit de (x, y, z) vers l'extérieur, incliné de `tilt`. */
    spike: (k, x, y, z, r, h, tilt = 0.5) => {
      const a = Math.atan2(z, x);
      const g = new THREE.ConeGeometry(r, h, 5).translate(0, h / 2, 0);
      g.rotateZ(-tilt); g.rotateY(-a);
      P[k].push(g.translate(x, y, z));
    },
    /** Escalier : n marches de (w × hStep), qui descendent vers +z depuis (x, yTop, z0). */
    stairs: (x, z0, yTop, w, n, run = 0.45, dir = 1, along = 'z') => {
      for (let i = 0; i < n; i++) {
        const h = yTop * (1 - i / n);
        if (along === 'z') P.stone.push(at(bevelBox(w, h, run, 0.03), x, h / 2, z0 + dir * (i + 0.5) * run));
        else P.stone.push(at(bevelBox(run, h, w, 0.03), z0 + dir * (i + 0.5) * run, h / 2, x));
      }
    },
  };
  return B;
}
const finish = (B, extra) => ({ ...Object.fromEntries(KEYS.map((k) => [k, merge(B.P[k])])), spins: B.spins, ...extra });

/**
 * Étape 289 : niveau 1 (affiché 0, le centre « par défaut ») d'après l'asset cdc-00.glb (center-models.js) : la maçonnerie en
 * briques, le toit en ardoises, la porte, et la bannière à la couleur du joueur (« wood »).
 */
function level1() { return assetLevel(CENTER_L1, CENTER_L1_HEIGHT, 1); }
/** Étape 326 : niveau 2 (affiché 1) d'après l'asset cdc-01.glb — mêmes matériaux, ses propres ombres cuites (cdc-01-ao.jpg). */
function level2() { return assetLevel(CENTER_L2, CENTER_L2_HEIGHT, 2); }
/**
 * Étape 353 : niveau 3 (affiché 2) d'après l'asset cdc-02.glb — mêmes matériaux, plus le bronze (brillant) et le noir ; ses roues
 * crantées tournent sans fin (CENTER_L3_GEARS : chacune autour de son axe, celles qui s'engrènent en sens contraire).
 */
function level3() {
  const L = assetLevel(CENTER_L3, CENTER_L3_HEIGHT, 3);
  L.spins = gearSpins(CENTER_L3_GEARS);
  return L;
}
/** Les roues crantées d'un asset (CENTER_L3_GEARS, CENTER_L4_GEARS) : chacune tourne sans fin autour de son axe. */
function gearSpins(list) {
  const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  return list.map((g) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.nor, 3));
    // (la roue tourne autour de son axe : sa géométrie est mise dans un repère où cet axe est x, et le repère tourné vers l'axe)
    q.setFromUnitVectors(new THREE.Vector3(...g.ax).normalize(), X);
    geo.applyQuaternion(q);
    return { key: 'bronze', geo, x: g.x, y: g.y, z: g.z, axis: 'x', speed: g.speed, quat: q.clone().invert() };
  });
}
/** Un niveau d'après un asset importé (center-models.js) ; `ao` : la texture d'ombres cuites (1 : cdc-00, 2 : cdc-01). */
function assetLevel(L, H, ao) {
  const geo = ([arr, nor, uv] = [], w = ao) => { // (étape 337 : w — 0 pour les bannières, sans ombres cuites)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr ?? [], 3));
    if (nor?.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); // (étape 291 : les normales du modèle — les biseaux adoucis)
    if (uv?.length) { const a = new Float32Array((uv.length / 2) * 3); for (let i = 0, j = 0; i < uv.length; i += 2, j += 3) { a[j] = uv[i]; a[j + 1] = uv[i + 1]; a[j + 2] = w; } g.setAttribute('aoUv', new THREE.BufferAttribute(a, 3)); } // (étape 294 : ombres cuites)
    else if (arr?.length) g.computeVertexNormals(); // (triangles non indexés : facettes nettes)
    return g;
  };
  const by = { wood: [L.flag, L.flagN, L.flagUV], brick: [L.brick, L.brickN, L.brickUV], slate: [L.slate, L.slateN, L.slateUV], door: [L.door, L.doorN, L.doorUV], bronze: [L.bronze, L.bronzeN, L.bronzeUV], black: [L.black, L.blackN, L.blackUV], steel: [L.steel, L.steelN, L.steelUV], pine: [L.pine, L.pineN, L.pineUV], tile: [L.tile, L.tileN, L.tileUV], uranium: [L.uranium, L.uraniumN, L.uraniumUV], grass: [L.grass, L.grassN, L.grassUV], water: [L.water, L.waterN] }; // (étape 357 : acier, sapins, tuiles ; étape 368 : uranium, pelouses, bassins) // (étape 353 : bronze, noir)
  let tx = 0, tz = 0, ty = -1; // (le radar : au sommet de l'asset)
  for (const k of ['brick', 'slate']) { const a = L[k] ?? []; for (let i = 0; i < a.length; i += 3) if (a[i + 1] > ty) { ty = a[i + 1]; tx = a[i]; tz = a[i + 2]; } }
  // (étape 337 : les bannières sans ombres cuites — trop petites dans la texture, leur ombre paraissait décalée)
  return { ...Object.fromEntries(KEYS.map((k) => [k, geo(by[k], k === 'wood' ? 0 : ao)])), spins: [], height: H, chimneys: [], radar: { x: tx, y: H - 0.3, z: tz } };
}

/** (Ancien niveau 1, procédural, jusqu'à l'étape 288 : une tour carrée dans une muraille carrée crénelée.) */
function level1Old() {
  const B = builder();
  const H = 0.5; // (muraille : demi-côté 3.6)
  const W = 3.6;
  for (const [x, z, w, d] of [[0, -W, 2 * W, 0.45], [-W, 0, 0.45, 2 * W], [W, 0, 0.45, 2 * W]]) B.box('stone', w, 1.25, d, x, 0, z);
  for (const sx of [-1, 1]) B.box('stone', W - 0.85, 1.25, 0.45, sx * (W + 0.85) / 2, 0, W); // façade, la porte au milieu
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box('stone', 0.85, 1.65, 0.85, sx * W, 0, sz * W); // tours d'angle
  for (let k = -3; k <= 3; k++) for (const [x, z, ry] of [[k, -W, 0], [-W, k, Math.PI / 2], [W, k, Math.PI / 2]]) if (Math.abs(k) < 3) B.box('stone', 0.4, 0.3, 0.45, x, 1.25, z, ry); // créneaux
  B.box('roof', 1.5, 1.1, 0.12, 0, 0, W + 0.12); // la porte (sombre)
  B.box('wood', 2.2, 0.35, 2.2, 0, 0, -0.6);    // la tour : socle, fût, plate-forme
  B.box('wood', 1.8, 3.4, 1.8, 0, 0.35, -0.6);
  B.box('stone', 2.2, 0.25, 2.2, 0, 3.75, -0.6);
  B.box('roof', 0.7, 1.1, 0.08, 0, 0.4, 0.31);   // porte de la tour
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.column(sx * 0.92, -0.6 + sz * 0.92, 4.0, 1.25, 0.13);
  B.box('stone', 2.3, 0.18, 2.3, 0, 5.25, -0.6);
  B.P.roof.push(at(new THREE.CylinderGeometry(0.12, 1.75, 1.5, 4, 1).rotateY(Math.PI / 4), 0, 5.43 + 0.75, -0.6)); // toit pointu
  B.box('wood', 0.55, 1.1, 0.05, 0, 1.9, 0.33); // bannière (couleur du joueur) sur la façade de la tour
  return finish(B, { height: 7.0, chimneys: [], radar: { x: 0, y: 6.95, z: -0.6 } });
}

/** (Ancien niveau 2, procédural, jusqu'à l'étape 325 : une grande tour ronde à colonnade et toit conique, dans une muraille octogonale.) */
function level2Old() {
  const B = builder();
  const R = 5.1, N = 8;
  const v = (k) => [Math.cos((k / N) * Math.PI * 2 + Math.PI / 8) * R, Math.sin((k / N) * Math.PI * 2 + Math.PI / 8) * R];
  for (let k = 0; k < N; k++) {
    const [x1, z1] = v(k), [x2, z2] = v(k + 1);
    const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, len = Math.hypot(x2 - x1, z2 - z1), ry = -Math.atan2(z2 - z1, x2 - x1);
    if (mz > R * 0.85) { // façade : la porte au milieu
      for (const s of [-1, 1]) B.box('stone', len * 0.34, 1.7, 0.5, mx + s * len * 0.33, 0, mz, ry);
      B.box('stone', len * 0.4, 0.4, 0.5, mx, 1.3, mz, ry); B.box('roof', len * 0.3, 1.3, 0.1, mx, 0, mz + 0.2, ry);
    } else {
      B.box('stone', len, 1.7, 0.5, mx, 0, mz, ry);
      B.box('roof', 0.55, 0.9, 0.12, mx * 1.05, 0.35, mz * 1.05, ry); // niche (sombre)
    }
    B.box('stone', len + 0.1, 0.2, 0.7, mx, 1.7, mz, ry); // corniche
    B.column(x1 * 1.03, z1 * 1.03, 0, 1.9, 0.2);           // pilastres
  }
  B.cyl('stone', 0.5, 0.6, 0.45, 1.9, 0, 1.9); B.cyl('wood', 0.2, 0.25, 0.7, 1.9, 0.45, 1.9); // fontaine de la cour
  const top = B.roundTower(0, -1.3, 0, 2.15, 4.6, { roof: 'cone', roofH: 1.6, colonnade: true, crenels: false });
  B.box('roof', 0.9, 1.4, 0.1, 0, 0, -1.3 + 2.1); // porte de la tour
  B.box('wood', 0.6, 1.3, 0.05, -0.9, 2.2, -1.3 + 1.98, 0.42); B.box('wood', 0.6, 1.3, 0.05, 0.9, 2.2, -1.3 + 1.98, -0.42); // bannières
  return finish(B, { height: top + 0.3, chimneys: [], radar: { x: 0, y: top - 1.4, z: -1.3 } });
}

/** (Ancien niveau 3, procédural, jusqu'à l'étape 352 : un petit château sur un socle à escalier, engrenages d'or.) */
function level3Old() {
  const B = builder();
  const hx = 6.0, hz = 5.2, ph = 1.3; // socle
  B.box('stone', hx * 2, ph, hz * 2, 0, 0, -0.6);
  B.box('stone', hx * 2 + 0.3, 0.18, hz * 2 + 0.3, 0, ph, -0.6);
  B.stairs(0, hz - 0.6, ph, 3.2, 5, 0.42);
  for (const s of [-1, 1]) B.box('stone', 0.35, ph + 0.5, 2.3, s * 1.8, 0, hz - 0.6 + 1.05); // rampes de l'escalier
  for (const s of [-1, 1]) B.sphere('wood', 0.5, s * 2.6, ph + 0.35, hz - 0.2, 0.45); // grandes fleurs de pierre de part et d'autre
  const y0 = ph + 0.18;
  // Murs à arcades entre les tours d'angle
  for (const [x, z, w, d] of [[0, -0.6 - 4.0, 9.2, 0.5], [-4.7, -0.6, 0.5, 7.4], [4.7, -0.6, 0.5, 7.4], [-2.9, -0.6 + 4.0, 3.2, 0.5], [2.9, -0.6 + 4.0, 3.2, 0.5]]) {
    B.box('wood', w, 2.3, d, x, y0, z);
    B.box('stone', w + 0.15, 0.2, d + 0.15, x, y0 + 2.3, z);
  }
  for (let k = -3; k <= 3; k++) B.box('roof', 0.55, 1.2, 0.1, k * 1.25, y0, -0.6 + 4.0 + 0.28); // arcades (sombres)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.roundTower(sx * 4.7, -0.6 + sz * 4.0, y0, 1.05, 3.6, { roofH: 1.8 });
  const top = B.roundTower(0, -1.4, y0, 1.6, 7.2, { roofH: 2.4 }); // la haute tour centrale
  B.box('wood', 0.7, 1.8, 0.05, 0, y0 + 3.2, -1.4 + 1.62); // bannière
  B.gear(1.75, y0 + 5.0, -1.4, 0.75, 'x', 0.5); B.gear(1.8, y0 + 3.8, -0.6, 0.45, 'x', -0.83); // engrenages d'or sur le flanc
  B.cyl('gold', 0.08, 0.08, 4.5, 1.72, y0 + 1.0, -2.2, 6); // tuyau
  const ch = [B.chimney(-2.4, -3.6, y0, y0 + 5.6), B.chimney(2.6, -3.6, y0, y0 + 5.0)];
  return finish(B, { height: top + 0.3, chimneys: ch, radar: { x: 0, y: top - 0.8, z: -1.4 } });
}

/** Niveau 4 (affiché 3) : un château plus grand sur un socle rond hérissé de pics : sept tours, un temple à fronton. */
/** Étape 357 : niveau 4 (affiché 3) d'après l'asset cdc-03.glb — pierre, ardoises, bronze et acier brillants, sapins, tuiles rouges (cdc-03-ao.jpg). */
function level4() {
  const L = assetLevel(CENTER_L4, CENTER_L4_HEIGHT, 4);
  L.spins = gearSpins(CENTER_L4_GEARS); // (étape 364 : ses roues crantées tournent, comme au niveau 3)
  return L;
}
/** (Ancien niveau 4, procédural, jusqu'à l'étape 356.) */
function level4Old() {
  const B = builder();
  const R = 8.6, ph = 1.6;
  B.cyl('stone', R, R + 0.3, ph, 0, 0, 0, 24);
  B.cyl('stone', R + 0.15, R + 0.15, 0.2, 0, ph, 0, 24);
  B.stairs(0, R - 0.4, ph, 3.4, 5, 0.42);
  for (let k = 0; k < 30; k++) { const a = (k / 30) * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.28) continue; B.spike('roof', Math.cos(a) * (R + 0.15), 0.3, Math.sin(a) * (R + 0.15), 0.22, 1.7, 0.7); } // pics
  const y0 = ph + 0.2;
  // Muraille ronde basse, puis le temple à fronton devant la grande tour
  for (let k = 0; k < 20; k++) { const a = ((k + 0.5) / 20) * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.3) continue; B.box('wood', 2.55, 1.6, 0.45, Math.cos(a) * (R - 0.9), y0, Math.sin(a) * (R - 0.9), -a + Math.PI / 2); }
  B.box('wood', 4.2, 2.2, 2.6, 0, y0, 2.4);
  for (let k = 0; k < 5; k++) B.column(-1.7 + k * 0.85, 3.85, y0, 2.2, 0.16);
  B.box('stone', 4.6, 0.3, 3.2, 0, y0 + 2.2, 2.6);
  const tri = new THREE.Shape().moveTo(-2.3, 0).lineTo(2.3, 0).lineTo(0, 1.0).closePath();
  B.P.roof.push(new THREE.ExtrudeGeometry(tri, { depth: 3.2, bevelEnabled: false }).translate(0, y0 + 2.5, 1.0));
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 - Math.PI / 2 + Math.PI / 6; if (Math.sin(a) > 0.9) continue; B.roundTower(Math.cos(a) * 5.6, Math.sin(a) * 5.6 - 0.6, y0, 1.15, 4.8, { roofH: 2.0 }); }
  const top = B.roundTower(0, -1.6, y0, 2.0, 8.6, { roofH: 2.8, colonnade: true });
  B.gear(2.15, y0 + 6.0, -1.6, 0.8, 'x', 0.5); B.gear(2.2, y0 + 4.7, -0.8, 0.5, 'x', -0.8); B.gear(-2.15, y0 + 5.2, -1.6, 0.6, 'x', 0.7);
  for (const s of [-1, 1]) B.sphere('wood', 0.6, s * 2.8, y0 + 0.4, 3.6, 0.45); // grandes fleurs de pierre
  const ch = [B.chimney(-3.0, -4.2, y0, y0 + 7.0), B.chimney(3.2, -4.0, y0, y0 + 6.4), B.chimney(0.4, -4.8, y0, y0 + 7.6)];
  return finish(B, { height: top + 0.3, chimneys: ch, radar: { x: 0, y: top - 1.0, z: -1.6 } });
}


/** Niveau 5 (affiché 4) : la citadelle. */
/**
 * Étape 368 : niveau 5 (affiché 4) d'après l'asset cdc-04.glb — pierre, bronze et acier brillants, uranium lumineux, pelouses,
 * bassins (le shader des lacs) ; ses rouages tournent (celui du sommet, autour de la sphère, sur l'axe vertical).
 */
function level5() {
  const L = assetLevel(CENTER_L5, CENTER_L5_HEIGHT, 5);
  L.spins = gearSpins(CENTER_L5_GEARS);
  return L;
}
/** (Ancien niveau 5, procédural, jusqu'à l'étape 367 : la citadelle.) */
function level5Old() {
  const B = builder();
  const hw = 10.4, ph = 2.0, cr = 2.8; // (étape 214 : socle à coins arrondis, à deux gradins, une tour à chaque coin ; plus de bras mécaniques)
  const slab = (half, r, h, y, k = 'stone') => { // dalle carrée aux coins arrondis
    const sh = new THREE.Shape(), e = half - r;
    sh.moveTo(-e, -half); sh.lineTo(e, -half); sh.absarc(e, -e, r, -Math.PI / 2, 0, false); sh.lineTo(half, e); sh.absarc(e, e, r, 0, Math.PI / 2, false);
    sh.lineTo(-e, half); sh.absarc(-e, e, r, Math.PI / 2, Math.PI, false); sh.lineTo(-half, -e); sh.absarc(-e, -e, r, Math.PI, Math.PI * 1.5, false);
    B.P[k].push(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2).translate(0, y, 0));
  };
  slab(hw + 0.5, cr + 0.5, 0.5, 0);                 // empattement
  slab(hw, cr, ph - 0.5, 0.5);                      // le podium
  slab(hw + 0.12, cr + 0.12, 0.18, ph * 0.62, 'wood'); // frise à la couleur du joueur
  slab(hw + 0.25, cr + 0.25, 0.22, ph);             // corniche
  for (let k = -3; k <= 3; k++) for (const [x, z, ry] of [[k * 2.2, -hw, 0], [hw, k * 2.2, Math.PI / 2], [-hw, k * 2.2, Math.PI / 2], [k * 2.2, hw, 0]]) { // pilastres
    if (z === hw && Math.abs(x) < 3) continue;
    B.box('stone', 0.6, ph - 0.5, 0.3, x, 0.5, z, ry);
  }
  B.stairs(0, hw, ph, 4.2, 6, 0.4);              // grand escalier de face
  B.stairs(1.5, hw, ph, 2.6, 6, 0.4, 1, 'x'); B.stairs(1.5, -hw, ph, 2.6, 6, 0.4, -1, 'x'); // escaliers de côté (droite, gauche)
  for (let k = 0; k < 32; k++) { // pics géants le long des côtés (pas aux coins : les tours y sont)
    const t = k / 32, side = Math.floor(t * 4), u = ((t * 4 - side) * 2 - 1) * 0.68;
    const [x, z] = [[u * hw, -hw], [hw, u * hw], [-u * hw, hw], [-hw, -u * hw]][side];
    if (side === 2 && Math.abs(x) < 3.2) continue;
    if ((side === 1 || side === 3) && Math.abs(z - 1.5) < 2) continue; // (les escaliers de côté)
    B.spike('roof', x * 1.06, 0.4, z * 1.06, 0.4, 3.2, 0.55);
  }
  // Étape 216 : une muraille crénelée tout autour du haut du socle, d'une tour d'angle à l'autre (ouverte aux escaliers)
  {
    const e = hw - cr, inset = hw - 0.45, wy = ph + 0.22, wh = 1.3, th = 0.5;
    const gaps = { front: [[-2.6, 2.6]], right: [[0, 3.0]], left: [[0, 3.0]], back: [] };
    for (const [side, horiz, c] of [['back', true, -inset], ['front', true, inset], ['left', false, -inset], ['right', false, inset]]) {
      const cuts = [-e, ...gaps[side].flat(), e]; // morceaux entre les ouvertures
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const u0 = cuts[k], u1 = cuts[k + 1], L = u1 - u0, m = (u0 + u1) / 2;
        if (L < 0.4) continue;
        const [x, z, w, d] = horiz ? [m, c, L, th] : [c, m, th, L];
        B.box('stone', w, wh, d, x, wy, z);
        B.box('wood', horiz ? w : th + 0.06, 0.16, horiz ? th + 0.06 : d, x, wy + wh * 0.55, z); // bandeau à la couleur du joueur
        const n = Math.max(1, Math.floor(L / 0.9));
        for (let q = 0; q < n; q++) { const u = u0 + (q + 0.5) * (L / n); B.box('stone', horiz ? 0.45 : th + 0.08, 0.38, horiz ? th + 0.08 : 0.45, horiz ? u : c, wy + wh, horiz ? c : u); } // créneaux
        for (const u of [u0, u1]) if (Math.abs(Math.abs(u) - e) > 0.1) B.box('stone', 0.75, wh + 0.5, 0.75, horiz ? u : c, wy, horiz ? c : u); // piliers aux ouvertures
      }
    }
  }
  // Une grosse tour à chaque coin arrondi, qui monte du sol : dôme d'or, lueurs vertes
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (hw - cr), z = sz * (hw - cr);
    B.cyl('stone', cr + 0.35, cr + 0.6, 0.7, x, 0, z, 16);
    const t = B.roundTower(x, z, 0.7, cr - 0.3, ph + 6.2, { roof: 'dome', crenels: true });
    for (const a of [Math.atan2(sz, sx) - 0.45, Math.atan2(sz, sx) + 0.45]) B.box('glow', 0.32, 0.9, 0.1, x + Math.cos(a) * (cr - 0.28), ph + 4.4, z + Math.sin(a) * (cr - 0.28), -a + Math.PI / 2);
    B.cone('gold', 0.14, 1.0, x, t - 0.05, z, 6);
  }
  const y0 = ph + 0.22;
  // La place de Guerrion (devant) : la statue d'or sur son piédestal
  B.cyl('stone', 2.6, 2.8, 0.14, 0, y0, 5.4, 20);
  B.box('stone', 1.2, 1.0, 1.2, 0, y0 + 0.14, 5.4);
  const sy = y0 + 1.14;
  B.cyl('gold', 0.2, 0.18, 0.9, -0.12, sy, 5.4, 8); B.cyl('gold', 0.2, 0.18, 0.9, 0.12, sy, 5.4, 8); // jambes
  B.cyl('gold', 0.42, 0.3, 0.9, 0, sy + 0.9, 5.4, 10); B.sphere('gold', 0.26, 0, sy + 2.05, 5.4); // torse, tête casquée
  B.cone('gold', 0.27, 0.35, 0, sy + 2.22, 5.4, 8); B.cyl('gold', 0.05, 0.05, 2.8, 0.5, sy + 0.4, 5.4, 6); B.cone('gold', 0.12, 0.45, 0.5, sy + 3.2, 5.4, 6); // casque, lance
  for (const s of [-1, 1]) B.box('gold', 0.5, 0.9, 0.5, s * 2.2, y0 + 0.14, 5.4); // statues des autres dieux (petites)
  // Jardins
  for (const [x, z] of [[-5.5, 4.5], [5.5, 4.5], [-6.5, -1], [6.5, -1]]) { B.cyl('leaf', 1.6, 1.7, 0.5, x, y0, z, 10); for (let k = 0; k < 4; k++) B.cone('leaf', 0.35, 1.6, x + Math.cos(k * 1.6) * 0.9, y0 + 0.5, z + Math.sin(k * 1.6) * 0.9, 6); }
  // Les tours à dômes d'or, des lueurs vertes à leurs fenêtres
  const ring = [[-7.6, 1.2], [7.6, 1.2], [-3.6, -7.8], [3.6, -7.8]]; // (étape 214 : celles des coins sont devenues les tours d'angle)
  for (const [x, z] of ring) {
    const t = B.roundTower(x, z, y0, 1.35, 6.4, { roof: 'dome', crenels: true });
    for (const a of [Math.PI / 2 - 0.5, Math.PI / 2 + 0.5]) B.box('glow', 0.28, 0.75, 0.1, x + Math.cos(a) * 1.36, y0 + 4.2, z + Math.sin(a) * 1.36, -a + Math.PI / 2);
    B.cone('gold', 0.12, 0.8, x, t - 0.05, z, 6);
  }
  // La grande tour centrale, enlacée de fleurs géantes de pierre ; au sommet, la sphère d'or dans son anneau articulé
  const TZ = -2.2;
  const top = B.roundTower(0, TZ, y0, 2.5, 11.5, { roof: 'none', crenels: true, colonnade: true });
  for (const [h, a] of [[2.2, 0.4], [4.6, 2.6], [6.8, 4.6], [9.0, 1.4], [3.4, 5.6]]) { // fleurs géantes (pétales = sphères aplaties)
    const fx = Math.cos(a) * 2.6, fz = TZ + Math.sin(a) * 2.6;
    for (let p = 0; p < 5; p++) { const pa = (p / 5) * Math.PI * 2; B.sphere('wood', 0.5, fx + Math.cos(pa) * 0.45, y0 + h, fz + Math.sin(pa) * 0.45, 0.35, 8, 5); }
    B.sphere('gold', 0.26, fx, y0 + h + 0.12, fz, 0.7, 8, 5);
  }
  for (const a of [Math.PI / 2 - 0.4, Math.PI / 2 + 0.4, Math.PI / 2]) B.box('glow', 0.32, 0.9, 0.1, Math.cos(a) * 2.52, y0 + 7.5, TZ + Math.sin(a) * 2.52, -a + Math.PI / 2);
  B.cyl('gold', 0.9, 1.3, 0.9, 0, top, TZ, 12);
  const SY = top + 0.9 + 2.0;
  B.sphere('gold', 2.0, 0, SY, TZ, 1, 16, 12);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; B.sphere('wood', 0.42, Math.cos(a) * 1.85, SY + 0.6, TZ + Math.sin(a) * 1.85, 0.45, 8, 5); } // motifs floraux sur la sphère
  const ringGeo = new THREE.TorusGeometry(2.9, 0.16, 6, 28);
  B.spins.push({ key: 'gold', geo: ringGeo.rotateX(Math.PI / 2 - 0.35), x: 0, y: SY, z: TZ, axis: 'y', speed: 0.35 }); // l'anneau articulé tourne
  B.gear(2.6, y0 + 9.8, TZ, 0.9, 'x', 0.45); B.gear(-2.6, y0 + 5.6, TZ, 0.7, 'x', -0.6);
  const ch = [B.chimney(-5.6, -6.0, y0, y0 + 8.2, 0.7), B.chimney(5.6, -6.0, y0, y0 + 7.6, 0.7)];
  return finish(B, { height: SY + 2.4, chimneys: ch, radar: { x: 0, y: SY + 1.9, z: TZ } });
}

/**
 * Étape 355 : le centre ne grandit plus que légèrement d'un niveau à l'autre (comme dans Blender : cdc-00, -01, -02, -03 à la
 * même échelle, × 4). Les niveaux 4 et 5, encore procéduraux (construits pour des emprises de 9,5 et 12 m), sont ramenés à
 * cette progression : demi-largeur 6,7 m (celle de cdc-03) et 7,6 m.
 */
function scaledLevel(L, k) {
  for (const key of KEYS) L[key].scale(k, k, k);
  for (const s of L.spins) { s.geo.scale(k, k, k); s.x *= k; s.y *= k; s.z *= k; }
  for (const c of L.chimneys) { c.x *= k; c.y *= k; c.z *= k; }
  L.radar = { x: L.radar.x * k, y: L.radar.y * k, z: L.radar.z * k };
  L.height *= k;
  return L;
}
const CENTER_PROC_SCALE = { 5: 6.7 / 12.8 }; // (étape 366 : 6,7 m, comme le niveau 4 — dans la zone réservée) // (demi-largeur voulue / demi-largeur du modèle procédural ; étape 357 : le niveau 4 est importé)
/**
 * Étape 368 : l'eau des BASSINS du niveau 5 — le shader de l'eau calme des lacs (ocean.js) : turquoise, de lentes ondulations, le
 * ciel qui s'y reflète, des éclats de soleil, de fins reflets qui serpentent. Un seul matériau pour tous les centres.
 */
let waterMat = null;
function ccWater() {
  waterMat ??= new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, ...FOW },
    vertexShader: `
      varying vec2 vXZ;
      varying vec2 vFowXZ;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vXZ = w.xz; vFowXZ = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vXZ;
      ${FOW_PARS}
      float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.03 + 11.7) * 0.3 + vn(p * 4.1 + 3.1) * 0.15; }
      void main() {
        vec2 p = vXZ * 3.0; // (les ondes du lac, plus serrées : les bassins sont petits)
        float t = uTime;
        vec3 teal = vec3(0.0103, 0.2961, 0.3801), deep = vec3(0.0060, 0.1144, 0.2232); // (#1b94a6, #0c5f82)
        vec3 sunDir = normalize(vec3(-0.45, 0.8, 0.55));
        float a = p.x * 0.11 + p.y * 0.07 + t * 0.22, b = p.x * -0.06 + p.y * 0.13 - t * 0.17;
        float c = fbm(p * 0.09 + vec2(t * 0.025, -t * 0.02));
        vec2 slope = vec2(cos(a) * 0.11 - cos(b) * 0.06, cos(a) * 0.07 + cos(b) * 0.13) * 0.06 + (c - 0.5) * 0.03;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 col = mix(teal, deep, 0.45);
        col *= 0.9 + 0.14 * dot(n, sunDir);
        col = mix(col, mix(teal, vec3(0.8, 0.92, 1.0), 0.4), 0.04 + 0.1 * smoothstep(0.5, 0.85, c)); // le ciel
        col += pow(max(dot(reflect(-sunDir, n), vec3(0.0, 1.0, 0.0)), 0.0), 220.0) * 0.35; // éclats de soleil
        float rr = vn(p * 0.42 + vec2(t * 0.06, t * -0.045)) + vn(p * 0.9 - vec2(t * 0.05, -t * 0.07)) * 0.5;
        col = mix(col, vec3(0.8, 0.93, 1.0), smoothstep(0.0, 0.025, abs(fract(rr * 2.2) - 0.5) - 0.47) * 0.13); // l'eau qui miroite
        ${fowGlsl('col', '1.0')}
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return waterMat;
}
const BUILD = { 1: level1, 2: level2, 3: level3, 4: level4, 5: level5 }; // (étape 368 : les cinq niveaux sont des assets importés)
const shared = {}; // niveau -> géométries
function sharedGeometries(level = 1) {
  const l = Math.max(1, Math.min(5, level));
  return (shared[l] ??= BUILD[l]());
}

/** Cheminées du centre selon son niveau (la fumée en sort) : [{ x, y, z }] ; chimneyTop : la première (ou null). */
export const chimneyTops = (level) => sharedGeometries(level).chimneys;
export const chimneyTop = (level) => chimneyTops(level)[0] ?? null;
/** Hauteur de l'asset du centre selon son niveau (collider et étiquette). */
export const centerHeight = (level = 1) => sharedGeometries(level).height;
/** (Étape 212 : plus de fumée de centrale nucléaire à la base du centre : null.) */
export const PLANT_SMOKE = null;
const radarSpot = (level) => sharedGeometries(level).radar;

function tones(hex) {
  const base = new THREE.Color(hex);
  const hsl = {};
  base.getHSL(hsl);
  return {
    wood: base.clone(),
    stone: new THREE.Color().setHSL(hsl.h, hsl.s * 0.55, Math.min(0.8, hsl.l + 0.18)),
    roof: new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l * 0.55),
    gold: new THREE.Color('#d8b04a'),
    glow: new THREE.Color('#7dff5a'),
    leaf: new THREE.Color('#4f7d3a'),
    brick: new THREE.Color('#c8cacc'), // (étape 290-291 : pierre gris clair, ardoise gris-bleu, porte en bois brun — d'après l'image de référence ; fixes)
    slate: new THREE.Color('#5d6878'),
    door: new THREE.Color('#7a4e2e'),
    bronze: new THREE.Color('#b8743c'), // (étape 353 : comme le bronze des casernes, brillant)
    black: new THREE.Color('#121212'),
    steel: new THREE.Color().setRGB(0.444, 0.444, 0.444), // (étape 357 : l'acier des exploitations)
    pine: new THREE.Color().setRGB(0.0625, 0.1695, 0.1426), // (les sapins de la node forêt)
    tile: new THREE.Color().setRGB(0.578, 0.136, 0.048), // (roof-pierre-rouge : les tuiles du toit de la scierie)
    uranium: new THREE.Color().setRGB(0.1263, 0.8, 0.1275), // (étape 368 : l'uranium, comme à la centrale)
    grass: new THREE.Color().setRGB(0.0689, 0.2066, 0.043), // (étape 368 : les pelouses)
    water: new THREE.Color('#1b94a6'), // (étape 368 : remplacé par ccWater — le shader des lacs)
  };
}

/**
 * Étape 289 : l'aspect BRIQUES (étape 290 : des blocs de pierre grise, joints sombres) et l'aspect ARDOISES, dessinés par le shader d'après la position du point dans l'asset (en mètres,
 * sans texture) : des rangées de briques décalées et leurs joints sur les murs (des pavés sur les dessus), des rangées
 * d'ardoises en écailles sur le toit. Chaque brique / ardoise a sa nuance.
 */
export const PATTERN_HEAD = `
varying vec3 vLocalP;
varying vec3 vLocalN;
float ccHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Étape 358 : le reflet de l'ACIER — l'environnement qui s'y mire : un ciel clair au-dessus, un sol sombre en dessous, et une ligne
// brillante à l'horizon (n : la normale, vue ; viewPos : vViewPosition). À ajouter en émissif (STEEL_ENV), sur un acier assombri.
vec3 steelEnv(vec3 n, vec3 viewPos) {
  vec3 r = reflect(-normalize(viewPos), normalize(n));
  float k = dot(r, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  vec3 env = mix(vec3(0.05, 0.05, 0.06), vec3(0.62, 0.7, 0.8), smoothstep(-0.25, 0.55, k));
  return env + vec3(0.9, 0.95, 1.0) * exp(-k * k * 60.0) * 0.35;
}
vec3 brickTone(vec3 p, vec3 n) {
  vec3 an = abs(n);
  vec2 uv = an.y > 0.75 ? p.xz : vec2(an.x > an.z ? p.z : p.x, p.y);
  vec2 size = an.y > 0.75 ? vec2(0.62, 0.62) : vec2(0.6, 0.32);
  vec2 q = uv / size;
  float row = floor(q.y);
  q.x += mod(row, 2.0) * 0.5 + (ccHash(vec2(row, 1.7)) - 0.5) * 0.3;
  vec2 cell = floor(q), f = fract(q);
  float mx = 0.04 / size.x, my = 0.04 / size.y;
  float jx = min(f.x, 1.0 - f.x) / mx, jy = min(f.y, 1.0 - f.y) / my;
  float mortar = 1.0 - smoothstep(0.6, 1.2, min(jx, jy));
  float h = ccHash(cell + row * 7.13);
  float grain = 0.94 + 0.06 * ccHash(floor(uv * 14.0));
  float bevel = 0.9 + 0.1 * smoothstep(0.0, 0.25, min(f.x, f.y)) - 0.06 * smoothstep(0.75, 1.0, max(f.x, f.y));
  vec3 stone = vec3(0.86 + 0.24 * h) * vec3(1.0, 1.0, 1.02 - 0.04 * h) * grain * bevel;
  return mix(stone, vec3(0.68, 0.68, 0.67), mortar);
}
vec3 woodTone(vec3 p, vec3 n) { // (étape 292 : la porte — des planches verticales veinées)
  vec3 an = abs(n);
  vec2 uv = an.y > 0.75 ? p.xz : vec2(an.x > an.z ? p.z : p.x, p.y);
  float w = 0.27;
  float k = floor(uv.x / w), fx = fract(uv.x / w);
  float h = ccHash(vec2(k, 3.1));
  float joint = smoothstep(0.0, 0.06, fx) * smoothstep(0.0, 0.06, 1.0 - fx);
  float y = uv.y * 1.3 + h * 7.0;
  float grain = sin((fx * 11.0 + sin(y * 2.3 + h * 6.0) * 1.4 + sin(y * 7.1) * 0.25) * 3.14159);
  float knot = 1.0 - 0.28 * smoothstep(0.09, 0.0, length(vec2((fx - 0.3 - 0.4 * h) * w, fract(uv.y * 0.6 + h) - 0.5)));
  float tone = (0.88 + 0.26 * h) * (0.9 + 0.1 * grain) * knot;
  return vec3(tone * 1.04, tone, tone * 0.94) * (0.55 + 0.45 * joint);
}
vec3 tileTone(vec3 p, vec3 n) { // (étape 305 : toit de tuiles canal — des rangées horizontales, des tuiles bombées en quinconce)
  float w = 0.3, h = 0.17;
  vec2 q = vec2((abs(n.x) > abs(n.z) ? p.z : p.x) / w, p.y / h); // (étape 366 : les rangées suivent le pan — un pan tourné vers ±x court le long de z)
  float row = floor(q.y);
  q.x += mod(row, 2.0) * 0.5;
  float fx = fract(q.x), fy = fract(q.y);
  float barrel = 0.8 + 0.28 * sin(fx * 3.14159);
  float lip = mix(0.68, 1.0, smoothstep(0.0, 0.3, fy));
  float k = ccHash(floor(q) + row * 3.1);
  return vec3(barrel * lip * (0.88 + 0.22 * k));
}
vec3 slateTone(vec3 p, vec3 n) {
  float ang = atan(p.z, p.x);
  float r = length(p.xz);
  vec2 uv = vec2(ang * max(r, 0.35), p.y);
  vec2 size = vec2(0.34, 0.2);
  vec2 q = uv / size;
  float row = floor(q.y);
  q.x += mod(row, 2.0) * 0.5;
  vec2 cell = floor(q), f = fract(q);
  float edge = smoothstep(0.0, 0.12, f.y) * (1.0 - 0.5 * smoothstep(0.86, 1.0, abs(f.x - 0.5) * 2.0));
  float scal = 1.0 - 0.25 * smoothstep(0.3, 0.5, length(vec2((f.x - 0.5) * 0.9, f.y - 0.05)) - 0.25);
  float h = ccHash(cell + row * 3.7);
  return vec3(0.78 + 0.35 * h) * (0.55 + 0.45 * edge) * scal;
}
`;
/**
 * Étape 294 : les OMBRES CUITES du niveau 1 — l'occlusion ambiante de cdc-00.glb, calculée hors du jeu (lancer de rayons) dans
 * une texture (cdc-00-ao.jpg). Les géométries du niveau 1 portent l'attribut aoUv (u, v, 1) ; les autres niveaux ne l'ont pas
 * (il vaut alors 0 : pas d'ombre cuite). Chargée une seule fois, à la première demande.
 */
const aoTex = {};
const aoTexture = (file = 'cdc-00-ao.jpg') => {
  if (!aoTex[file]) { const t = new THREE.TextureLoader().load(`/assets/img/abondance/${file}`); t.flipY = false; t.colorSpace = THREE.NoColorSpace; aoTex[file] = t; }
  return aoTex[file];
};
const AO_STRENGTH = 0.5; // (étape 295 : moitié moins visible)
function patterned(mat, kind) {
  const tone = ({ brick: 'brickTone', slate: 'slateTone', door: 'woodTone', tile: 'tileTone' })[kind]; // (étape 357 : les tuiles, comme le toit de la scierie)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.ccAo = { value: aoTexture() };
    sh.uniforms.ccAo2 = { value: aoTexture('cdc-01-ao.jpg') }; // (étape 326 : les ombres cuites du niveau 2 — aoUv.z = 2)
    sh.uniforms.ccAo3 = { value: aoTexture('cdc-02-ao.jpg') }; // (étape 353 : celles du niveau 3 — aoUv.z = 3)
    sh.uniforms.ccAo5 = { value: aoTexture('cdc-04-ao.jpg') }; // (étape 368 : celles du niveau 5 — aoUv.z = 5)
    sh.uniforms.ccAo4 = { value: aoTexture('cdc-03-ao.jpg') }; // (étape 357 : celles du niveau 4 — aoUv.z = 4)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;\nattribute vec3 aoUv;\nvarying vec3 vAoUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalP = position;\nvLocalN = normal;\nvAoUv = aoUv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PATTERN_HEAD}\nuniform sampler2D ccAo;\nuniform sampler2D ccAo2;\nuniform sampler2D ccAo3;\nuniform sampler2D ccAo4;\nuniform sampler2D ccAo5;\nvarying vec3 vAoUv;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${kind === 'steel' ? `\ntotalEmissiveRadiance += steelEnv(normal, vViewPosition) * ${STEEL_ENV.toFixed(2)};` : ''}`) // (étape 358 : le reflet de l'acier)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tone ? `diffuseColor.rgb *= ${tone}(vLocalP, normalize(vLocalN));\n` : ''}${kind === 'steel' ? `diffuseColor.rgb *= ${STEEL_DIFFUSE.toFixed(2)};\n` : ''}float ccAoV = vAoUv.z > 4.5 ? texture2D(ccAo5, vAoUv.xy).r : vAoUv.z > 3.5 ? texture2D(ccAo4, vAoUv.xy).r : vAoUv.z > 2.5 ? texture2D(ccAo3, vAoUv.xy).r : vAoUv.z > 1.5 ? texture2D(ccAo2, vAoUv.xy).r : texture2D(ccAo, vAoUv.xy).r;\ndiffuseColor.rgb *= mix(1.0, ccAoV, min(vAoUv.z, 1.0) * ${AO_STRENGTH.toFixed(2)});`);
    fowPatch(sh); // (étape 295 : le brouillard de guerre, que ce onBeforeCompile propre remplaçait)
  };
  mat.customProgramCacheKey = () => `cc-${kind}-368`;
  return mat;
}

/**
 * Étape 358 : l'ACIER, partout le même (centre, casernes, exploitations) — un reflet spéculaire marqué (STEEL_SPEC, STEEL_SHINE),
 * une couleur propre assombrie (STEEL_DIFFUSE) et l'environnement qui s'y mire (steelEnv × STEEL_ENV, en émissif).
 */
export const STEEL_SPEC = 0.85, STEEL_SHINE = 45, STEEL_DIFFUSE = 0.6, STEEL_ENV = 0.45;
/** Hauteur (m) de la tour : pour placer l'étiquette de survol. */
export const COMMAND_CENTER_HEIGHT = 7.0;

export function createCommandCenters({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const items = new Map(); // id -> { node, materials, age, level, spin }
  let clock = 0;
  aoTexture(); aoTexture('cdc-01-ao.jpg'); aoTexture('cdc-02-ao.jpg'); aoTexture('cdc-03-ao.jpg'); aoTexture('cdc-04-ao.jpg'); // (étape 368 : le niveau 5) (étape 357 : le niveau 4 ; étape 326 ; étape 353 : le niveau 3 : chargées dès la création, pas au premier rendu — sinon le premier rendu est noir)

  /** Les objets d'un niveau : un par ton, puis les pièces tournantes (dans un groupe à part). */
  function build(it, level) {
    const geo = sharedGeometries(level);
    for (const m of [...it.node.children]) if (m !== it.radar) it.node.remove(m);
    for (const k of KEYS) it.node.add(new THREE.Mesh(geo[k], it.materials[k]));
    it.node.add(makeBlob(centerFootprint(level) * 1.45)); // (étape 295 : ombre diffuse au sol)
    it.spin = new THREE.Group();
    for (const s of geo.spins) {
      const m = new THREE.Mesh(s.geo, it.materials[s.key]);
      m.position.set(s.x, s.y, s.z);
      m.userData.spin = s;
      if (s.quat) { // (étape 353 : une roue à l'axe incliné — dans un repère tourné vers son axe, elle tourne autour de x)
        const holder = new THREE.Group();
        holder.position.copy(m.position); holder.quaternion.copy(s.quat); m.position.set(0, 0, 0);
        holder.add(m); holder.userData.spin = { ...s, target: m };
        it.spin.add(holder);
      } else it.spin.add(m);
    }
    it.node.add(it.spin);
    it.level = level;
  }

  return {
    has: (id) => items.has(id),

    /** Retire le centre de commandement d'un joueur (détruit). */
    remove(id) {
      const it = items.get(id);
      if (!it) return;
      group.remove(it.node);
      Object.values(it.materials).forEach((m) => { if (m !== waterMat) m.dispose(); }); // (l'eau est commune)
      disposeRadar(it.radar);
      items.delete(id);
    },

    /** Pose le centre de commandement du joueur au centre de sa zone. */
    add(id, x, z, hex, animate = true, level = 1) {
      if (items.has(id)) return;
      const materials = Object.fromEntries(Object.entries(tones(hex)).map(([k, c]) => [k, k === 'bronze' ? new THREE.MeshPhongMaterial({ color: c, specular: '#ffcf8a', shininess: 60 }) /* (étape 353 : le bronze brillant, comme aux casernes) */ : k === 'steel' ? new THREE.MeshPhongMaterial({ color: c, specular: new THREE.Color().setRGB(STEEL_SPEC, STEEL_SPEC, STEEL_SPEC * 1.08), shininess: STEEL_SHINE }) /* (étape 357 : l'acier, comme aux exploitations) */ : new THREE.MeshLambertMaterial({ color: c, ...(k === 'glow' ? { emissive: c, emissiveIntensity: 0.9 } : {}), ...(k === 'gold' ? { emissive: new THREE.Color('#5a3d0a'), emissiveIntensity: 0.25 } : {}), ...(k === 'wood' ? { side: THREE.DoubleSide } : {}) })]));
      for (const [k, m] of Object.entries(materials)) if (k !== 'water') patterned(m, k);
      materials.uranium.emissive.copy(materials.uranium.color).multiplyScalar(0.55); // (étape 368 : légèrement lumineux, comme à la centrale)
      materials.water.dispose(); materials.water = ccWater(); // (étape 368 : les bassins — le shader des lacs, commun à tous les centres)
      glowMaterial(materials.wood); // (étape 303 : la couleur du joueur, émissive) // (étape 289 : briques, ardoises ; 292 : bois de la porte ; 294 : ombres cuites partout)
      const node = new THREE.Group();
      node.position.set(x, groundY, z);
      node.rotation.y = BUILDING_YAW; // (étape 293 : de trois quarts face à la caméra)
      node.userData.id = id;
      const it = { node, materials, age: animate ? 0 : POP_S, level };
      build(it, level);
      if (animate) node.scale.set(0.6, 0.001, 0.6);
      group.add(node);
      items.set(id, it);
    },

    /** Change l'asset du centre (niveaux 1 à 5), avec la même petite animation d'apparition. */
    setLevel(id, level) {
      const it = items.get(id);
      if (!it || it.level === level) return;
      build(it, level);
      it.radarLevel = null;
      it.age = 0;
    },

    /** Centre sélectionné (couleurs vives, légèrement transparent), ou null. */
    highlight(id, color = null) {
      for (const [k, it] of items) setHighlighted(Object.values(it.materials), k === id, color);
    },

    /** Radar anti-missile nucléaire sur le toit (on = true), à la couleur `hex` ; `t` (s) fait tourner la parabole. */
    setAntinuke(id, on, hex, t = 0) {
      const it = items.get(id);
      if (!it) return;
      if (on && !it.radar) { it.radar = makeRadar(hex); it.radar.scale.setScalar(1.6); it.node.add(it.radar); it.radarLevel = null; }
      if (!on && it.radar) { it.node.remove(it.radar); disposeRadar(it.radar); it.radar = null; }
      if (!it.radar) return;
      if (it.radarLevel !== it.level) { const c = radarSpot(it.level); it.radar.position.set(c.x, c.y, c.z); it.radarLevel = it.level; }
      it.radar.rotation.y = t * 0.9;
    },

    /** Centre de commandement sous un rayon : { id, x, z, distance } ou null. */
    pick(raycaster) {
      // Le collider est une boîte carrée qui recouvre toute l'emprise (étape 212 : elle grandit avec le niveau)
      let best = null;
      for (const it of items.values()) {
        const { x, z } = it.node.position;
        const R = centerFootprint(it.level) * 1.3; // (étape 293 : l'asset est tourné — ses coins dépassent l'emprise)
        _box.min.set(x - R, groundY, z - R);
        _box.max.set(x + R, groundY + centerHeight(it.level), z + R);
        if (!raycaster.ray.intersectBox(_box, _hit)) continue;
        const distance = it.node.visible ? meshHitDistance(raycaster, it.node) : raycaster.ray.origin.distanceTo(_hit); // (étape 213 : l'asset lui-même)
        if (distance === Infinity) continue;
        if (!best || distance < best.distance) best = { id: it.node.userData.id, x, z, distance };
      }
      return best;
    },

    update(dt) {
      clock += dt;
      if (waterMat) waterMat.uniforms.uTime.value = clock; // (étape 368 : les bassins du niveau 5)
      for (const it of items.values()) {
        for (const m of it.spin?.children ?? []) { const s = m.userData.spin; (s.target ?? m).rotation[s.axis] = clock * s.speed; } // engrenages, anneau (étape 353 : ou la roue dans son repère)
        if (it.age >= POP_S) continue;
        it.age += dt;
        const k = Math.min(1, it.age / POP_S);
        const e = easeOutBack(k);
        it.node.scale.set(0.6 + 0.4 * Math.min(1, e), Math.max(0.001, e), 0.6 + 0.4 * Math.min(1, e));
      }
    },

    dispose() {
      scene.remove(group);
      for (const it of items.values()) Object.values(it.materials).forEach((m) => { if (m !== waterMat) m.dispose(); });
      waterMat?.dispose(); waterMat = null;
      items.clear();
      for (const lv of Object.keys(shared)) { for (const k of KEYS) shared[lv][k].dispose(); for (const sp of shared[lv].spins) sp.geo.dispose(); delete shared[lv]; }
      disposeCannons();
    },
  };
}
