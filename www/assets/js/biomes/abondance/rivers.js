// Rivières et ponts en pierre (étapes 167 et 169) : low poly.
// Étape 169 : une rivière est un bras de mer creusé dans le contour de l'île (map-data.js) : la même eau que l'océan, au même
// niveau, et des berges en biseau comme les côtes — island.js et ocean.js s'en chargent. Ici, il ne reste que les ponts
// (BRIDGES) : plats, des piles qui plongent dans l'eau, une arche à claveaux dessous.
// Étape 416 : la maçonnerie prend la pierre du centre de commandement (niveau 1 : brickTone, command-center.js) ; le dessus est
// l'herbe du jeu mêlée de vieux pavés à moitié effacés, peints par le shader sur une surface PLATE, au ras de l'herbe (les
// cercles de sélection restent visibles dessus).
// Les armées, les ouvriers et les casernes qui marchent passent dessus (pathfind.js) ; rien ne se construit dans l'eau ni
// sur un pont (zones.zoneFits).

import * as THREE from 'three';
import { BRIDGES, BRIDGE_LENGTH, BRIDGE_WIDTH, RIVER_HALF, bridgeLength, bridgeWidth, isVoidBridge } from './terrain.js';
import { GROUND_Y, GRASS_GLSL } from './island.js';
import { OCEAN_LEVEL } from './ocean.js';
import { PATTERN_HEAD } from './command-center.js';
import { fowPatch } from './fog-of-war.js';

const STONE_COLOR = '#c8cacc'; // (la pierre du centre de commandement, niveau 1 — tones().brick)
const SHADE = { body: 1.0, voussoir: 0.9, key: 0.78, border: 0.84 }; // (nuances de la même pierre, en couleur de sommet)
const DECK_Y = 0.012; // m : le dessus du pont — au ras de l'herbe (les cercles de sélection sont à 0,06 m)

/** Couleur (gris) unie sur une géométrie non indexée (sans uv). */
function tint(g, k) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new Float32Array(g.attributes.position.count * 3).fill(k);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  return g;
}

/**
 * Un pont, en repère local : x en travers de la rivière (d'une rive à l'autre), y vers le haut, z sur sa largeur.
 * Étape 170 : un pont PLAT, au ras du sol (les armées et les casernes qui le traversent restent posées dessus).
 * Rend { body : la maçonnerie, deck : le dessus (un simple plan, peint par deckMaterial) }.
 */
function bridgeGeometry(length = BRIDGE_LENGTH, width = BRIDGE_WIDTH, overVoid = false) {
  const L = length / 2, W = width / 2, TOP = DECK_Y - 0.03; // (la maçonnerie s'arrête juste sous le dessus)
  const BOT = OCEAN_LEVEL - GROUND_Y - 0.5;                               // les piles plongent sous l'eau
  const AR = RIVER_HALF - 0.8, AY = OCEAN_LEVEL - GROUND_Y, AH = 0.72;     // l'arche, sous le tablier
  const parts = [];
  const extrude = (shape, depth, z0, k) => parts.push(tint(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, z0), k));

  // Étape 413 : au-dessus du VIDE — un long tablier épais, soutenu par une suite d'arches en pierre (pas d'eau dessous)
  if (overVoid) {
    const deck = new THREE.Shape();
    const D = 1.6, n = Math.max(3, Math.round(length / 9)), span = (2 * L) / n;
    deck.moveTo(-L, TOP);
    deck.lineTo(L, TOP);
    deck.lineTo(L, -D - 2.2);
    for (let k = n - 1; k >= 0; k--) { // (sous le tablier : une arche par travée, des piles entre elles)
      const x1 = -L + (k + 1) * span, x0 = -L + k * span, c = (x0 + x1) / 2, hw = span / 2 - 0.55;
      deck.lineTo(c + hw, -D - 2.2);
      deck.absellipse(c, -D - 2.2, hw, 1.5, 0, Math.PI, false);
      deck.lineTo(x0, -D - 2.2);
    }
    deck.lineTo(-L, -D - 2.2);
    extrude(deck, 2 * W, -W, SHADE.body);
  } else {
    // Le corps : dessus plat, une arche dessous, les piles jusque dans l'eau
    const body = new THREE.Shape();
    body.moveTo(-L, BOT);
    body.lineTo(-L, TOP);
    body.lineTo(L, TOP);
    body.lineTo(L, BOT);
    body.lineTo(AR, BOT);
    body.absellipse(0, AY, AR, AH, 0, Math.PI, false);
    body.lineTo(-AR, BOT);
    body.lineTo(-L, BOT);
    extrude(body, 2 * W, -W, SHADE.body);
    // Les claveaux autour de l'arche, sur les deux faces
    const NV = 9;
    for (const side of [-1, 1]) {
      for (let k = 0; k < NV; k++) {
        const a = ((k + 0.5) / NV) * Math.PI;
        const ex = Math.cos(a) * (AR + 0.2), ey = AY + Math.sin(a) * (AH + 0.2);
        const g = new THREE.BoxGeometry(0.4, (Math.PI * (AR + AH) / 2 / NV) * 0.86, 0.12);
        g.rotateZ(Math.atan2(Math.sin(a) * AR, Math.cos(a) * AH)).translate(ex, ey, side * (W + 0.04));
        parts.push(tint(g, k === (NV - 1) / 2 ? SHADE.key : SHADE.voussoir));
      }
    }
  }
  // Deux bordures basses le long des bords (rien qui dépasse au-dessus des armées)
  for (const side of [-1, 1]) parts.push(tint(new THREE.BoxGeometry(2 * L, 0.22, 0.4).translate(0, DECK_Y + 0.11, side * (W - 0.2)), SHADE.border));

  // Le dessus : un plan, entre les bordures (étape 416 : herbe et pavés peints par le shader, rien en relief)
  const deck = new THREE.PlaneGeometry(2 * L, 2 * (W - 0.4)).rotateX(-Math.PI / 2).translate(0, DECK_Y, 0);
  return { body: mergeColored(parts), deck };
}

/** Fusion de géométries non indexées (position, color) ; normales recalculées (facettes nettes). */
export function mergeColored(parts) {
  const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'color']) {
    const arr = new Float32Array(total * 3);
    let o = 0;
    for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  for (const g of parts) g.dispose();
  out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

/** Étape 416 : la maçonnerie — la pierre du centre de commandement (niveau 1), en coordonnées locales du pont. */
function stoneMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: STONE_COLOR, vertexColors: true, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalP = position;\nvLocalN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PATTERN_HEAD}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= brickTone(vLocalP, normalize(vLocalN));');
    fowPatch(sh);
  };
  mat.customProgramCacheKey = () => 'bridge-stone-416';
  return mat;
}

/**
 * Étape 416 : le dessus du pont — l'herbe du jeu (grassColor, en coordonnées du monde : elle se raccorde à celle des rives) mêlée
 * de vieux pavés à moitié recouverts : il en reste davantage au milieu, l'herbe pousse dans les joints et reprend tout aux
 * extrémités. `uHalf` : demi-longueur et demi-largeur du plan (pour estomper vers les bouts).
 */
function deckMaterial(halfLen, halfWid) {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1 }); // (étape 464 : moins tiré vers la caméra — les cercles au sol restent visibles)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHalf = { value: new THREE.Vector2(halfLen, halfWid) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocalP;\nvarying vec2 vWorldXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalP = position;\nvWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocalP;\nvarying vec2 vWorldXZ;\nuniform vec2 uHalf;\n${GRASS_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 grass = grassColor(vWorldXZ);
    vec2 q = vec2(vLocalP.x / 0.62, vLocalP.z / 0.72);          // pavés de 62 × 72 cm, en quinconce
    float row = floor(q.x);
    q.y += mod(row, 2.0) * 0.5;
    vec2 cell = floor(q), f = fract(q);
    float hc = gH(cell + row * 3.7);
    float joint = smoothstep(0.03, 0.11, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))); // (0 dans les joints)
    vec3 stone = mix(vec3(0.34, 0.33, 0.30), vec3(0.52, 0.5, 0.45), hc) * (0.9 + 0.1 * gN(vLocalP.xz * 7.0));
    float ends = smoothstep(uHalf.x, uHalf.x - 4.0, abs(vLocalP.x));            // (l'herbe reprend tout aux deux bouts)
    float mid = 1.0 - 0.45 * smoothstep(0.3, 1.0, abs(vLocalP.z) / uHalf.y);   // (plus de pavés au milieu, là où l'on marchait)
    float cover = gF(vWorldXZ / 2.6) * 0.75 + gN(vWorldXZ / 0.8) * 0.25;        // (les plaques d'herbe)
    float keep = smoothstep(0.62, 0.42, cover + (1.0 - mid) * 0.35) * step(0.12, hc) * ends; // (quelques pavés manquent)
    float worn = 0.55 + 0.25 * gN(vWorldXZ / 1.3);                              // (un peu effacés : l'herbe transparaît)
    diffuseColor.rgb = mix(grass, mix(grass, stone, worn), keep * joint);
  }`);
    fowPatch(sh);
  };
  mat.customProgramCacheKey = () => `bridge-deck-416-${halfLen}-${halfWid}`;
  return mat;
}

export function createRivers() {
  const group = new THREE.Group();
  group.name = 'rivers';
  if (!BRIDGES?.length) return { group, dispose() {} };
  const kinds = new Map(); // (étape 413 : une géométrie par longueur, largeur et sorte — les ponts du vide sont longs et larges)
  const stoneMat = stoneMaterial();
  const kindOf = (b) => {
    const len = bridgeLength(b), wid = bridgeWidth(b), v = isVoidBridge(b), key = `${len}|${wid}|${v ? 1 : 0}`;
    if (!kinds.has(key)) kinds.set(key, { ...bridgeGeometry(len, wid, v), deckMat: deckMaterial(len / 2, wid / 2 - 0.4) });
    return kinds.get(key);
  };
  for (const b of BRIDGES) {
    const [x, z, a] = b;
    const k = kindOf(b);
    const node = new THREE.Group();
    node.add(new THREE.Mesh(k.body, stoneMat), new THREE.Mesh(k.deck, k.deckMat));
    // le profil (x local) va en travers de la rivière : direction (-sin a, cos a)
    node.rotation.y = -Math.atan2(Math.cos(a), -Math.sin(a));
    node.position.set(x, GROUND_Y, z);
    group.add(node);
  }
  return { group, dispose() { for (const k of kinds.values()) { k.body.dispose(); k.deck.dispose(); k.deckMat.dispose(); } stoneMat.dispose(); } };
}
