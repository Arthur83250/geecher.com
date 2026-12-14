// L'eau de l'île : un seul plan et un shader, sans image. Étape 343 : deux eaux — les RIVIÈRES, un courant (des filets d'eau
// étirés qui filent vers l'aval, plus vite au milieu du lit, de l'écume contre les berges) ; les LACS, une eau calme (lentes
// ondulations, reflets du ciel, turquoise peu profond près du bord, une fine ligne qui lèche la berge). water-info.js dit où.

import * as THREE from 'three';
import { FOW, FOW_PARS, fowGlsl } from './fog-of-war.js';
import { makeWaterInfo, SHORE_MAX } from './water-info.js';

export const OCEAN_LEVEL = -1.1; // la mer est sous le terrain : le bord du terrain ressort en falaise

const VERT = `
varying vec2 vXZ;
varying vec2 vFowXZ;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vXZ = world.xz;
  vFowXZ = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = `
precision highp float;
varying vec2 vXZ;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uNight;
uniform vec3 uTeal;
uniform sampler2D uInfo;   // (étape 343 : water-info.js — rivière, courant, distance au rivage)
uniform vec4 uInfoB;       // minX, minZ, largeur, profondeur (m)
${FOW_PARS}

float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.03 + 11.7) * 0.3 + vn(p * 4.1 + 3.1) * 0.15; }

// Le motif du courant : un bruit étiré dans le sens de l'eau (trois échantillons pris le long du courant, comme un filé), sans
// repère tourné (pas de couture quand le sens change d'un texel à l'autre)
float streaks(vec2 q, vec2 dir) {
  vec2 r = q * 0.8, d = dir * 0.8;
  float acc = 0.0;
  for (int k = 0; k < 6; k++) { float f = float(k); acc += 1.0 - abs(2.0 * fbm(r - d * f * 1.1) - 1.0); } // (des crêtes fines, étirées)
  return acc / 6.0;
}

void main() {
  vec2 p = vXZ;
  vec4 info = texture2D(uInfo, (p - uInfoB.xy) / uInfoB.zw);
  float river = smoothstep(0.05, 0.95, info.r);
  vec2 dir = info.gb * 2.0 - 1.0;
  float dl = length(dir);
  dir = dl > 0.05 ? dir / dl : vec2(1.0, 0.0);
  float shore = info.a * ${SHORE_MAX.toFixed(1)}; // m jusqu'à la berge
  float t = uTime;
  vec3 sunDir = normalize(vec3(-0.45, 0.8, 0.55));

  // ---------- Lac : eau calme — de lentes ondulations, des reflets, peu profonde (turquoise) près des berges ----------
  vec3 lake = vec3(0.0), rv = vec3(0.0);
  if (river < 0.999) { // (chaque eau n'est calculée que là où elle se voit)
  float a = p.x * 0.11 + p.y * 0.07 + t * 0.22;
  float b = p.x * -0.06 + p.y * 0.13 - t * 0.17;
  float c = fbm(p * 0.09 + vec2(t * 0.025, -t * 0.02));
  vec2 lslope = vec2(cos(a) * 0.11 - cos(b) * 0.06, cos(a) * 0.07 + cos(b) * 0.13) * 0.06 + (c - 0.5) * 0.03;
  vec3 ln = normalize(vec3(-lslope.x, 1.0, -lslope.y));
  float depthL = smoothstep(0.5, 11.0, shore);
  lake = mix(mix(uTeal, uDeep, 0.55), mix(uDeep, uNight, 0.75), depthL);
  lake *= 0.9 + 0.14 * dot(ln, sunDir);
  // un ciel clair qui se reflète doucement (plus fort sur les grandes ondes), et quelques éclats de soleil
  lake = mix(lake, mix(uTeal, vec3(0.8, 0.92, 1.0), 0.4), 0.04 + 0.1 * smoothstep(0.5, 0.85, c));
  lake += pow(max(dot(reflect(-sunDir, ln), vec3(0.0, 1.0, 0.0)), 0.0), 220.0) * 0.35;
  // de fins reflets qui serpentent lentement à la surface (les lignes de niveau d'un bruit qui dérive : l'eau qui miroite)
  float rr = vn(p * 0.42 + vec2(t * 0.06, t * -0.045)) + vn(p * 0.9 - vec2(t * 0.05, -t * 0.07)) * 0.5;
  float glow = smoothstep(0.0, 0.025, abs(fract(rr * 2.2) - 0.5) - 0.47);
  lake = mix(lake, vec3(0.8, 0.93, 1.0), glow * 0.13 * smoothstep(1.0, 4.0, shore));
  // berge : une fine ligne claire qui ondule doucement (l'eau qui lèche le bord)
  float lap = 0.55 + 0.45 * sin(t * 0.9 + fbm(p * 0.2) * 6.0);
  lake = mix(lake, vec3(0.86, 0.95, 0.96), (1.0 - smoothstep(0.15, 0.9 + lap * 0.5, shore)) * 0.55);
  }

  // ---------- Rivière : le courant — des filets qui filent vers l'aval (deux phases qui se relaient : pas de saut) ----------
  if (river > 0.001) {
  float cyc = t * 0.32;
  float ph0 = fract(cyc), ph1 = fract(cyc + 0.5);
  float w = abs(1.0 - 2.0 * ph0);                  // poids de la seconde phase
  float L = 5.5;                                   // m parcourus par cycle (≈ 1,8 m/s)
  float centre = smoothstep(0.0, 3.6, shore);      // plus vite au milieu du lit qu'au bord
  vec2 o0 = dir * ph0 * L * (0.55 + 0.45 * centre), o1 = dir * ph1 * L * (0.55 + 0.45 * centre);
  float s = mix(streaks(p - o0, dir), streaks(p - o1 + 17.3, dir), w);
  float fleck = mix(vn((p - o0) * 1.6), vn((p - o1) * 1.6 + 9.1), w);
  rv = mix(mix(uTeal, uDeep, 0.25), mix(uDeep, uNight, 0.3), smoothstep(0.3, 3.8, shore));
  float s2 = smoothstep(0.5, 0.92, s);
  rv *= 0.88 + 0.22 * s2;                                         // les filets d'eau, plus clairs, plus sombres
  rv = mix(rv, vec3(0.88, 0.97, 1.0), smoothstep(0.84, 0.96, s) * 0.3 * (0.4 + 0.6 * centre)); // les crêtes du courant
  rv = mix(rv, vec3(0.95, 1.0, 1.0), smoothstep(0.9, 0.97, fleck) * 0.25 * centre); // éclats d'écume
  rv = mix(rv, vec3(0.9, 0.98, 1.0), (1.0 - smoothstep(0.1, 1.1, shore)) * (0.45 + 0.25 * s)); // écume contre les berges
  }

  vec3 col = mix(lake, rv, river);
  // Brouillard de guerre : les lacs et la mer près des côtes (il s'estompe vers le large, où personne ne va)
  vec2 fowIn = (vFowXZ - fowBounds.xy) / fowBounds.zw;
  float fowW = smoothstep(0.0, 0.04, min(min(fowIn.x, 1.0 - fowIn.x), min(fowIn.y, 1.0 - fowIn.y)));
  ${fowGlsl('col', 'fowW')}
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// Étape 270 : pendant l'Obscurité, toute l'eau brûle d'un feu violet — purement visuel. Des « couches » empilées au-dessus de
// l'eau (même contour que l'eau), chacune un peu plus haute : un bruit qui file vers le haut y découpe des langues de feu, plus
// fines et plus sombres en montant ; vu de biais, l'empilement donne des flammes en volume. Additif, sans écrire la profondeur.
const FLAME_LAYERS = 12;
const FLAME_H = 3.0; // m : hauteur des plus hautes langues (l'eau est 1,1 m sous le terrain)
const FLAME_VERT = `
uniform float uH;
uniform float uTime;
varying vec2 vXZ;
varying vec2 vFowXZ;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  world.y += uH * ${FLAME_H.toFixed(2)};
  vXZ = world.xz;
  vFowXZ = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const FLAME_FRAG = `
precision highp float;
uniform float uH;
uniform float uTime;
uniform float uOn;
uniform sampler2D uMask;
uniform vec4 uMaskB;
varying vec2 vXZ;
${FOW_PARS}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n2(p); p = p * 2.07 + 13.7; a *= 0.5; } return s; }
void main() {
  float t = uTime;
  // les langues ondulent et se tordent en montant ; le motif « monte » (il glisse avec la hauteur et le temps)
  vec2 q = vXZ * 0.32 + vec2(sin(uH * 2.0 + t * 1.3 + vXZ.y * 0.3), cos(uH * 1.7 - t * 1.1 + vXZ.x * 0.3)) * uH * 0.22;
  float body = fbm(q + vec2(t * 0.15, -t * 0.45));
  float lick = fbm(q * 2.6 + vec2(t * 0.3, -t * 1.6) + 31.0);
  float d = body + lick * 0.3 - 0.6 - uH * 0.38;
  float f = smoothstep(0.0, 0.1, d);
  if (f < 0.01) discard;
  float core = smoothstep(0.06, 0.3, d) * (1.0 - uH * 0.6);
  vec3 col = mix(vec3(0.45, 0.06, 0.85), vec3(0.75, 0.3, 1.0), core);
  col = mix(col, vec3(0.92, 0.75, 1.0), smoothstep(0.18, 0.4, d) * (1.0 - uH) * 0.7);
  // seulement au-dessus de l'eau (masque vu du ciel : 1 = eau, 0 = terre), les langues s'amincissent vers les berges
  float water = texture2D(uMask, vec2((vXZ.x - uMaskB.x) / uMaskB.z, (uMaskB.y - vXZ.y) / uMaskB.w)).r;
  f *= smoothstep(0.35 + uH * 0.4, 0.95, water);
  if (f < 0.01) discard;
  float flick = 0.8 + 0.2 * sin(t * 13.0 + vXZ.x * 0.7 + vXZ.y * 0.5);
  float a = f * (1.0 - uH * 0.5) * flick * uOn * 0.17;
  // brouillard de guerre : un feu que je ne vois pas est plus faible (pendant une éclipse : noir)
  vec2 fowUv = (vFowXZ - fowBounds.xy) / fowBounds.zw;
  vec2 fowV = texture2D(fowMap, fowUv).rg;
  a *= mix(0.55, 1.0, fowV.r) * (1.0 - fowBlack * (1.0 - fowV.r));
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}`;

export function createOcean({ size = 2400, outline = null, holes = [], terrain = undefined } = {}) { // (étape 652 : terrain — une carte générée ; sinon celle de la Guerre)
  // Étape 178 : avec `outline` ([[x, z]...]), l'eau ne remplit que ce contour (l'île flotte dans le vide : seuls ses lacs et
  // ses rivières montrent de l'eau) ; sans, un grand plan carré (l'océan d'avant)
  let geometry;
  if (outline) {
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const h of holes ?? []) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z)))); // (étape 413 : le vide du milieu, sans eau)
    geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
  } else {
    geometry = new THREE.PlaneGeometry(size, size);
    geometry.rotateX(-Math.PI / 2);
  }

  const info = makeWaterInfo(512, terrain); // (étape 343 : où coulent les rivières, où dorment les lacs)
  const deep = new THREE.Color('#0c5f82');
  const DAY = { deep: new THREE.Color('#0c5f82'), night: new THREE.Color('#093f66'), teal: new THREE.Color('#1b94a6') };
  const NIGHT = { deep: new THREE.Color('#7a2cc4'), night: new THREE.Color('#4a148a'), teal: new THREE.Color('#d07cff') }; // (étape 262 : violet)
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: deep },
      uNight: { value: new THREE.Color('#093f66') },
      uTeal: { value: new THREE.Color('#1b94a6') },
      uInfo: { value: info.texture }, uInfoB: { value: info.bounds }, // (étape 343 : rivières et lacs)
      ...FOW, // brouillard de guerre (mêmes uniforms partagés)
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = OCEAN_LEVEL;
  mesh.name = 'ocean';

  // Étape 270 : le feu violet de l'Obscurité, au-dessus de l'eau
  const flames = new THREE.Group();
  flames.name = 'ocean-flames';
  flames.visible = false;
  const flameUniforms = { uTime: { value: 0 }, uOn: { value: 0 }, uMask: { value: null }, uMaskB: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const flameMats = [];
  let maskTarget = null;
  for (let k = 0; k < FLAME_LAYERS; k++) {
    const m = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, // (additif : la couleur est déjà multipliée)
      uniforms: { ...FOW, uH: { value: (k + 0.5) / FLAME_LAYERS }, uTime: flameUniforms.uTime, uOn: flameUniforms.uOn, uMask: flameUniforms.uMask, uMaskB: flameUniforms.uMaskB },
    });
    m.userData.noFog = true;
    flameMats.push(m);
    const layer = new THREE.Mesh(geometry, m);
    layer.position.y = OCEAN_LEVEL + 0.02;
    layer.renderOrder = 3 + k;
    layer.frustumCulled = false;
    layer.userData.noPick = true;
    flames.add(layer);
  }

  return {
    mesh,
    fogColor: deep, // sert de couleur de fond de la scène
    flames,
    /**
     * Étape 270 : où est l'eau — vue du ciel, une fois : l'île (`land`, son groupe) est dessinée d'en haut, chaque point selon sa
     * hauteur (sous 0,35 m de profondeur : de l'eau). Sans masque, pas de feu.
     */
    bakeWaterMask(renderer, land, bounds) {
      const w = bounds.maxX - bounds.minX, h = bounds.maxZ - bounds.minZ;
      const target = new THREE.WebGLRenderTarget(512, 512, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 400);
      cam.up.set(0, 0, -1);
      cam.position.set(bounds.minX + w / 2, 200, bounds.minZ + h / 2);
      cam.lookAt(bounds.minX + w / 2, 0, bounds.minZ + h / 2);
      cam.updateMatrixWorld(true);
      const mat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'varying float vY; void main() { float v = vY < -0.35 ? 1.0 : 0.0; gl_FragColor = vec4(v, v, v, 1.0); }',
      });
      mat.userData.noFog = true;
      const saved = [];
      land.updateMatrixWorld(true);
      land.traverse((o) => { if (o.isMesh) { saved.push([o, o.material]); o.material = mat; } });
      const prevTarget = renderer.getRenderTarget(), prevColor = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1); // (rien de dessiné : le vide autour de l'île — de l'eau)
      renderer.clear();
      renderer.render(land, cam);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevColor, prevAlpha);
      for (const [o, m] of saved) o.material = m;
      mat.dispose();
      flameUniforms.uMask.value = target.texture;
      flameUniforms.uMaskB.value.set(bounds.minX, bounds.maxZ, w, h);
      maskTarget = target;
    },
    update(seconds) { material.uniforms.uTime.value = seconds; flameUniforms.uTime.value = seconds; },
    /** Étape 262 : 0 = l'eau bleue, 1 = l'eau violette de l'Obscurité (en fondu). */
    setNight(k) {
      material.uniforms.uDeep.value.copy(DAY.deep).lerp(NIGHT.deep, k);
      material.uniforms.uNight.value.copy(DAY.night).lerp(NIGHT.night, k);
      material.uniforms.uTeal.value.copy(DAY.teal).lerp(NIGHT.teal, k);
      flameUniforms.uOn.value = Math.max(0, Math.min(1, (k - 0.3) / 0.7)); // (étape 270 : le feu s'allume quand l'eau est violette)
      flames.visible = flameUniforms.uOn.value > 0.01 && !!flameUniforms.uMask.value;
    },
    dispose() { geometry.dispose(); material.dispose(); info.texture.dispose(); for (const m of flameMats) m.dispose(); maskTarget?.dispose(); },
  };
}
