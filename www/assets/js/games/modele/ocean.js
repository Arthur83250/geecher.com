// Océan : un seul plan et un petit shader, sans texture : quelques sinus pour les vagues et des dégradés
// de bleu très lents (bleu profond, bleu nuit, turquoise) qui se fondent et glissent doucement.
// Rien ne dépend du rivage : l'eau est identique partout.

import * as THREE from 'three';

export const OCEAN_LEVEL = -1.1; // la mer est sous le terrain : le bord du terrain ressort en falaise

const VERT = `
varying vec2 vXZ;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vXZ = world.xz;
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

void main() {
  vec2 p = vXZ;

  // Relief des vagues : somme de trois sinus qui avancent dans des directions différentes
  float a = p.x * 0.21 + p.y * 0.13 + uTime * 0.55;
  float b = p.x * -0.12 + p.y * 0.27 - uTime * 0.42;
  float c = p.x * 0.34 - p.y * 0.19 + uTime * 0.8;
  vec2 slope = vec2(cos(a) * 0.21 - cos(b) * 0.12 + cos(c) * 0.34,
                    cos(a) * 0.13 + cos(b) * 0.27 - cos(c) * 0.19) * 0.16;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float light = dot(n, normalize(vec3(-0.4, 0.8, 0.45)));                       // éclairage doux
  float glint = pow(max(dot(n, normalize(vec3(-0.2, 0.9, 0.3))), 0.0), 140.0);  // reflets discrets

  // Dégradés de couleur : deux grandes ondulations lentes qui se croisent (échelle de 100 à 250 m)
  float g1 = sin(p.x * 0.0125 + sin(p.y * 0.009 + uTime * 0.02) * 1.6 + uTime * 0.015);
  float g2 = sin(p.y * 0.0160 - sin(p.x * 0.011 - uTime * 0.017) * 1.4 + 1.7);
  vec3 col = mix(uDeep, uNight, smoothstep(-0.4, 0.9, g1) * 0.7);
  col = mix(col, uTeal, smoothstep(0.1, 1.0, g2) * 0.42);

  col = col * (0.9 + 0.16 * light) + glint * 0.15;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createOcean({ size = 2400 } = {}) {
  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);

  const deep = new THREE.Color('#0c5f82');
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: deep },
      uNight: { value: new THREE.Color('#093f66') },
      uTeal: { value: new THREE.Color('#1b94a6') },
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = OCEAN_LEVEL;
  mesh.name = 'ocean';

  return {
    mesh,
    fogColor: deep, // sert de couleur de fond de la scène
    update(seconds) { material.uniforms.uTime.value = seconds; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
