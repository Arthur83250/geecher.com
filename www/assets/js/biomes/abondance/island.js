// Les terres : un volume par masse de terre (dessus plat + bord biseauté + falaise qui plonge sous l'eau).
// Herbe : une couleur de base (aplat) à laquelle on applique des dégradés de teinte très doux, lus en
// coordonnées du monde. Le biseau (bevel) arrondit l'arête du terrain : il accroche la lumière et
// donne un côté "maquette" réaliste. Le terrain est surélevé par rapport à la mer.

import * as THREE from 'three';
import * as GUERRE from './terrain.js'; // la carte par défaut (étape 652 : ou une carte générée — map-gen.js terrainOf)
import { mulberry32 } from './terrain.js';
import { makeMacroTexture, MACRO_TILE, MACRO_GAIN } from './textures.js';
import { fowPatch } from './fog-of-war.js';
import { createGroundMask, GROUND_PARS, GROUND_APPLY } from './ground-patches.js';

export const GROUND_Y = 0;   // dessus du terrain (les éléments posés sur le sol sont à y = 0)
const WALL = 2.6;            // hauteur de la paroi (le niveau de la mer est à -1,1 m : le reste est sous l'eau)
const BEVEL = 0.4;           // taille du biseau, en mètres (0 pour le désactiver)
const BEVEL_STEPS = 2;       // 2 = arête légèrement facettée ; 3-4 = plus arrondie, un peu plus de triangles
const GRASS = new THREE.Color(0x6fae52);  // couleur de base de l'herbe
const CLIFF = new THREE.Color(0x7d6a48);  // paroi du terrain
/**
 * Étape 343 : la couleur de l'herbe, calculée par la carte graphique en coordonnées du monde (aucune image) : un dégradé de
 * plusieurs verts qui se fondent — vert franc, vert foncé, vert turquoise, vert tendre, quelques zones plus jaunes (sèches) —
 * à plusieurs échelles (de 150 m à 2 m), plus un grain très fin. `grassColor(xz)` renvoie la couleur (espace linéaire).
 */
export const GRASS_GLSL = `
float gH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gN(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gH(i), gH(i + vec2(1.0, 0.0)), u.x), mix(gH(i + vec2(0.0, 1.0)), gH(i + vec2(1.0, 1.0)), u.x), u.y); }
float gF(vec2 p) { return gN(p) * 0.5 + gN(p * 2.07 + 13.1) * 0.3 + gN(p * 4.3 + 7.7) * 0.2; }
vec3 grassColor(vec2 xz) {
  vec3 base = vec3(0.155, 0.42, 0.085);   // vert franc
  vec3 dark = vec3(0.05, 0.2, 0.04);      // vert foncé
  vec3 teal = vec3(0.05, 0.33, 0.2);      // vert turquoise
  vec3 tender = vec3(0.25, 0.55, 0.11);   // vert tendre (clair)
  vec3 dry = vec3(0.38, 0.47, 0.09);      // vert jaune (sec)
  float n1 = gF(xz / 75.0), n2 = gF(xz / 150.0 + 31.0), n3 = gF(xz / 48.0 + 77.0), n4 = gF(xz / 26.0 + 5.0);
  vec3 c = mix(base, dark, smoothstep(0.42, 0.78, n1) * 0.75);
  c = mix(c, teal, smoothstep(0.5, 0.78, n2) * 0.7);
  c = mix(c, tender, smoothstep(0.55, 0.8, n4) * 0.6);
  c = mix(c, dry, smoothstep(0.62, 0.85, n3) * 0.4);
  c *= 0.93 + 0.14 * gN(xz / 6.5);         // touffes
  c *= 0.96 + 0.08 * gN(xz / 1.7 + 3.3);   // grain fin
  return c;
}`;

/**
 * `t` : le terrain à dessiner (étape 652) — terrain.js (la carte de la Guerre) ou terrainOf(carte générée). Étape 791 : `grass`
 * (Tourelle shoot) — { texture, uniforms, glsl, apply } : la texture d'herbe du sol, animée par le vent (grass.js).
 */
export function createIsland(t = GUERRE, { grass = null } = {}) {
  const { landmasses, PLATEAUS, PLATEAU_HEIGHT } = t;
  const box = t.landBounds();
  const geometries = [];
  const group = new THREE.Group();
  group.name = 'island';

  const macro = makeMacroTexture();
  const macroUniform = { value: macro };
  /** Ajoute au shader standard la teinte "macro", lue en coordonnées du monde (donc sans couture). */
  const withMacro = (material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMacro = macroUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;\nuniform sampler2D uMacro;\n' + GRASS_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
  float grassW = 1.0 - clamp(length(vColor.rgb - vec3(${GRASS.r.toFixed(4)}, ${GRASS.g.toFixed(4)}, ${GRASS.b.toFixed(4)})) / ${Math.hypot(GRASS.r - CLIFF.r, GRASS.g - CLIFF.g, GRASS.b - CLIFF.b).toFixed(4)}, 0.0, 1.0); /* (étape 343 : le biseau garde le dégradé de l'herbe) */
  diffuseColor.rgb = mix(diffuseColor.rgb * texture2D(uMacro, vWorldXZ / ${MACRO_TILE.toFixed(1)}).rgb * ${MACRO_GAIN.toFixed(2)}, grassColor(vWorldXZ), grassW);`);
      fowPatch(shader); // brouillard de guerre
    };
    return material;
  };
  // Étape 171 : le dessus de l'île reçoit en plus le sol rocheux (sous les rochers) et le pavage (ruines, statue)
  const ground = createGroundMask(t);
  const topMaterial = new THREE.MeshLambertMaterial({ color: GRASS });
  topMaterial.onBeforeCompile = (shader) => { // (une fonction à part : un programme à part, pas celui des falaises)
    shader.uniforms.uMacro = macroUniform;
    shader.uniforms.uGroundMask = { value: ground.texture };
    shader.uniforms.uGroundMin = { value: ground.min };
    shader.uniforms.uGroundSize = { value: ground.size };
    if (grass) Object.assign(shader.uniforms, grass.uniforms, { uGrassTex: { value: grass.texture } }); // (étape 791)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;\nuniform sampler2D uMacro;\n' + GROUND_PARS + GRASS_GLSL + (grass ? `\nuniform sampler2D uGrassTex;\n${grass.glsl}` : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb = grassColor(vWorldXZ); /* (étape 343 : le dégradé de verts) */\n${grass ? grass.apply : ''}\n${GROUND_APPLY}`); // (étape 791 : l'herbe animée, avant le sol rocheux)
    fowPatch(shader); // brouillard de guerre
  };
  topMaterial.customProgramCacheKey = () => (grass ? 'island-top-ground-343-grass-791' : 'island-top-ground-343');
  const sideMaterial = withMacro(new THREE.MeshLambertMaterial({ vertexColors: true }));

  landmasses.forEach((mass, index) => {
    // La forme est dessinée en (x, -z) puis couchée (rotation de -90° autour de x), ce qui redonne z.
    const toVec = (ring) => ring.map(([x, z]) => new THREE.Vector2(x, -z));
    const shape = new THREE.Shape(toVec(mass.outer));
    for (const hole of mass.holes) shape.holes.push(new THREE.Path(toVec(hole)));

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: WALL,
      steps: 1,
      curveSegments: 1,
      bevelEnabled: BEVEL > 0,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelOffset: 0,
      bevelSegments: BEVEL_STEPS,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, GROUND_Y - (WALL + (BEVEL > 0 ? BEVEL : 0)), 0); // le dessus plat est à GROUND_Y
    geometry.deleteAttribute('uv');

    // Couleur par sommet sur les côtés : le biseau garde la couleur de l'herbe, la paroi devient terre
    const pos = geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = BEVEL > 0 ? THREE.MathUtils.clamp((GROUND_Y - pos.getY(i)) / BEVEL, 0, 1) : 1;
      c.copy(GRASS).lerp(CLIFF, THREE.MathUtils.smoothstep(t, 0.25, 1));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mesh = new THREE.Mesh(geometry, [topMaterial, sideMaterial]);
    mesh.name = 'land_' + index;
    group.add(mesh);
    geometries.push(geometry);
  });

  // Étape 172 : plateaux surélevés (inaccessibles) — dessus d'herbe, falaises de roche facettées et irrégulières, éboulis au pied
  const CLIFF_TOP = new THREE.Color(0x938571), CLIFF_LOW = new THREE.Color(0x6a604f), RUBBLE = ['#7d776d', '#918a7e', '#6a655d', '#a39b8c'].map((c) => new THREE.Color(c));
  const PB = 0.6; // biseau du rebord
  const hash3 = (x, y, z) => { const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return h - Math.floor(h); };
  const rubble = [];
  (PLATEAUS ?? []).forEach((poly, index) => {
    const H = PLATEAU_HEIGHT, depth = H + 0.3 - 2 * PB;
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, steps: 3, curveSegments: 1, bevelEnabled: true, bevelThickness: PB, bevelSize: PB * 0.8, bevelOffset: 0, bevelSegments: 2 });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, GROUND_Y + H - (depth + PB), 0); // dessus à H, pied sous le sol
    geometry.deleteAttribute('uv');
    const pos = geometry.attributes.position;
    const top = GROUND_Y + H, wallTop = top - PB - 0.02, base = GROUND_Y - 0.3 + PB + 0.02;
    // La falaise n'est pas un mur lisse : chaque sommet de la paroi est décalé un peu (le même décalage pour un même point)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y > wallTop || y < base) continue;
      const kx = Math.round(x * 50) / 50, ky = Math.round(y * 50) / 50, kz = Math.round(z * 50) / 50;
      pos.setXYZ(i, x + (hash3(kx, ky, kz) - 0.5) * 1.1, y + (hash3(kz, kx, ky) - 0.5) * 0.35, z + (hash3(ky, kz, kx) - 0.5) * 1.1);
    }
    geometry.computeVertexNormals();
    // Couleurs : le rebord garde l'herbe, puis la roche, plus sombre vers le pied ; une teinte par facette (low poly)
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let t = 0; t < pos.count; t += 3) {
      const shade = 0.86 + hash3(pos.getX(t), pos.getY(t + 1), pos.getZ(t + 2)) * 0.26;
      for (let v = t; v < t + 3; v++) {
        const y = pos.getY(v);
        const k = THREE.MathUtils.clamp((top - y) / PB, 0, 1); // 0 sur le dessus, 1 sous le rebord
        c.copy(CLIFF_TOP).lerp(CLIFF_LOW, THREE.MathUtils.clamp((top - PB - y) / (H - PB), 0, 1)).multiplyScalar(shade);
        c.lerp(GRASS, 1 - THREE.MathUtils.smoothstep(k, 0.2, 0.75));
        colors.set([c.r, c.g, c.b], v * 3);
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, [topMaterial, sideMaterial]);
    mesh.name = 'plateau_' + index;
    mesh.userData.castsShadow = true; // (son ombre tombe sur le sol — sun-shadows.js)
    group.add(mesh);
    geometries.push(geometry);
    // Éboulis : quelques blocs tombés au pied de la falaise
    const rng = mulberry32(5000 + index * 31);
    for (let i = 0; i < poly.length; i++) {
      if (rng() > 0.4) continue;
      const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
      const L = Math.hypot(bx - ax, bz - az) || 1;
      let nx = (bz - az) / L, nz = -(bx - ax) / L; // normale (vers l'extérieur ou l'intérieur selon le sens du contour)
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (inPoly(mx + nx * 0.5, mz + nz * 0.5, poly)) { nx = -nx; nz = -nz; }
      const out = 0.8 + rng() * 1.2, r = 0.35 + rng() * 0.75;
      const g = new THREE.IcosahedronGeometry(r, 0).scale(1, 0.65, 1).rotateY(rng() * 6).translate(mx + nx * out, GROUND_Y + r * 0.3, mz + nz * out).toNonIndexed();
      const col = RUBBLE[Math.floor(rng() * RUBBLE.length)];
      const cc = new Float32Array(g.attributes.position.count * 3);
      for (let v = 0; v < g.attributes.position.count; v++) cc.set([col.r, col.g, col.b], v * 3);
      g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      g.deleteAttribute('uv');
      rubble.push(g);
    }
  });
  if (rubble.length) {
    const total = rubble.reduce((s, g) => s + g.attributes.position.count, 0);
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'color']) {
      const arr = new Float32Array(total * 3);
      let o = 0;
      for (const g of rubble) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; g.dispose(); }
      merged.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    merged.computeVertexNormals();
    const rubbleMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new THREE.Mesh(merged, rubbleMat);
    mesh.name = 'plateau_rubble';
    mesh.userData.castsShadow = true;
    group.add(mesh);
    geometries.push(merged);
  }

  // Étape 178 : l'île flotte dans le vide — dessous, une masse de roche qui s'effile vers le bas (irrégulière, facettée)
  const under = new THREE.Group();
  under.name = 'island_under';
  const underMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  for (const mass of landmasses) {
    const g = undersideGeometry(mass.outer);
    geometries.push(g);
    under.add(new THREE.Mesh(g, underMat));
  }

  return {
    group,
    under,
    box,
    ground: { texture: ground.texture, min: ground.min, size: ground.size }, // (étape 792 : le masque du sol rocheux — l'herbe l'évite)
    dispose() {
      geometries.forEach((g) => g.dispose());
      topMaterial.dispose();
      underMat.dispose();
      sideMaterial.dispose();
      macro.dispose();
      ground.texture.dispose();
    },
  };
}

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Étape 178 : le dessous rocheux d'une île flottante. Le contour (rééchantillonné tous les ~3 m) descend par paliers :
 * d'abord une paroi presque verticale (visible depuis la caméra), puis la roche s'effile vers le centre jusqu'à une pointe.
 */
function undersideGeometry(ring) {
  const pts = [ring[0]];
  for (const p of ring) if (Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) >= 3) pts.push(p);
  const n = pts.length;
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x / n; cz += z / n; }
  const top = GROUND_Y - (WALL + BEVEL) + 0.1;
  // [hauteur, part vers le centre, irrégularité (m)]
  const LEVELS = [[top, 0, 0], [top - 5, 0.01, 0.9], [top - 11, 0.035, 1.6], [top - 19, 0.1, 2.6], [top - 30, 0.25, 3.5], [top - 42, 0.48, 4], [top - 54, 0.72, 4], [top - 64, 0.9, 3]];
  const hash = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
  const rings = LEVELS.map(([y, k, j], L) => pts.map(([x, z], i) => {
    const jx = (hash(i, L) - 0.5) * 2 * j, jz = (hash(i + 0.5, L + 7) - 0.5) * 2 * j, jy = L ? (hash(i, L + 13) - 0.5) * 1.6 : 0;
    return [x + (cx - x) * k + jx, y + jy, z + (cz - z) * k + jz];
  }));
  const bottom = [cx, top - 74, cz];
  const pos = [], col = [];
  const ROCK_TOP = new THREE.Color(0x6e5b43), ROCK_MID = new THREE.Color(0x5a534b), ROCK_LOW = new THREE.Color(0x3a3733);
  const c = new THREE.Color();
  const tri = (a, b, d, t, seed) => {
    pos.push(...a, ...b, ...d);
    if (t < 0.5) c.copy(ROCK_TOP).lerp(ROCK_MID, t * 2); else c.copy(ROCK_MID).lerp(ROCK_LOW, (t - 0.5) * 2);
    c.multiplyScalar(0.82 + hash(seed, t * 31) * 0.34);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  };
  for (let L = 0; L + 1 < rings.length; L++) {
    const A = rings[L], B = rings[L + 1], t = (L + 0.5) / rings.length;
    for (let i = 0; i < n; i++) {
      const i2 = (i + 1) % n;
      tri(A[i], B[i], A[i2], t, i * 3 + L);
      tri(A[i2], B[i], B[i2], t, i * 3 + L + 1);
    }
  }
  const last = rings[rings.length - 1];
  for (let i = 0; i < n; i++) tri(last[i], bottom, last[(i + 1) % n], 0.95, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
