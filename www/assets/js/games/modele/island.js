// Les terres : un volume par masse de terre (dessus plat + bord biseauté + falaise qui plonge sous l'eau).
// Herbe : une couleur de base (aplat) à laquelle on applique des dégradés de teinte très doux, lus en
// coordonnées du monde. Le biseau (bevel) arrondit l'arête du terrain : il accroche la lumière et
// donne un côté "maquette" réaliste. Le terrain est surélevé par rapport à la mer.

import * as THREE from 'three';
import { landmasses, landBounds } from './terrain.js';
import { makeMacroTexture, MACRO_TILE, MACRO_GAIN } from './textures.js';

export const GROUND_Y = 0;   // dessus du terrain (les éléments posés sur le sol sont à y = 0)
const WALL = 2.6;            // hauteur de la paroi (le niveau de la mer est à -1,1 m : le reste est sous l'eau)
const BEVEL = 0.4;           // taille du biseau, en mètres (0 pour le désactiver)
const BEVEL_STEPS = 2;       // 2 = arête légèrement facettée ; 3-4 = plus arrondie, un peu plus de triangles
const GRASS = new THREE.Color(0x6fae52);  // couleur de base de l'herbe
const CLIFF = new THREE.Color(0x7d6a48);  // paroi du terrain

export function createIsland() {
  const box = landBounds();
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
        .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;\nuniform sampler2D uMacro;')
        .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb *= texture2D(uMacro, vWorldXZ / ${MACRO_TILE.toFixed(1)}).rgb * ${MACRO_GAIN.toFixed(2)};`);
    };
    return material;
  };
  const topMaterial = withMacro(new THREE.MeshLambertMaterial({ color: GRASS }));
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

  return {
    group,
    box,
    dispose() {
      geometries.forEach((g) => g.dispose());
      topMaterial.dispose();
      sideMaterial.dispose();
      macro.dispose();
    },
  };
}
