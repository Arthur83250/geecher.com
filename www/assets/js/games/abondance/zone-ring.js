// Cercle en pointillés qui tourne lentement autour d'un centre de commandement (sa zone d'influence), à la couleur du joueur.
// Un simple plan dessiné par un petit shader : aucun maillage par rayon, la taille des pointillés suit le zoom pour rester lisible.

import * as THREE from 'three';

const ROTATION = 0.22; // radians par seconde
const MAX_OTHERS = 24;  // étape 145 : cercles voisins dont l'intérieur efface le trait (contour de la zone globale)

// Étape 566 : « Montrer la zone d'influence » (paramètres) — décoché, les cercles marqués `influence` restent cachés
let influenceShown = true;
export function setInfluenceShown(v) { influenceShown = !!v; }

export function createZoneRing({ scene, groundY = 0, solid = false, influence = false }) { // solid : trait continu (pas de pointillés) ; influence : une zone d'influence
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#ffffff') },
      uR: { value: 12 },        // rayon du cercle (m)
      uSize: { value: 28 },     // côté du plan (m)
      uW: { value: 0.3 },       // épaisseur du trait (m)
      uN: { value: 24 },        // nombre de pointillés
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uC: { value: new THREE.Vector2() },                                                   // centre du cercle (m)
      uOthers: { value: Array.from({ length: MAX_OTHERS }, () => new THREE.Vector3()) },    // autres cercles [x, z, rayon]
      uCount: { value: 0 },
    },
    vertexShader: `
      uniform float uSize;
      varying vec2 vP;
      void main() {
        vP = position.xz * uSize;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * uSize, 0.0, position.z * uSize, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uR, uW, uN, uTime, uOpacity;
      uniform vec2 uC;
      uniform vec3 uOthers[${MAX_OTHERS}];
      uniform int uCount;
      varying vec2 vP;
      void main() {
        // (étape 145 : la partie du trait qui est À L'INTÉRIEUR d'un autre cercle de la même zone n'est pas dessinée : on ne
        // voit que le contour de la zone globale)
        vec2 w = uC + vP;
        for (int k = 0; k < ${MAX_OTHERS}; k++) {
          if (k >= uCount) break;
          if (distance(w, uOthers[k].xy) < uOthers[k].z - uW * 0.5) discard;
        }
        float d = length(vP);
        float edge = max(fwidth(d), 1e-4);
        float ring = 1.0 - smoothstep(uW * 0.5 - edge, uW * 0.5 + edge, abs(d - uR));
        float f = fract((atan(vP.y, vP.x) + uTime * ${ROTATION.toFixed(3)}) / 6.2831853 * uN);
        float dash = ${solid ? '1.0' : 'smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(0.56, 0.60, f))'};
        float glow = exp(-pow((d - uR) / (uW * 2.5), 2.0)) * 0.18;
        float a = (ring * dash + glow) * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  let target = 0; // opacité voulue (0 ou 1) : le cercle apparaît et disparaît en douceur
  let level = 0;  // opacité actuelle (avant le plafond)
  let cap = 1;    // plafond d'opacité (étape 123 : l'onboarding efface son cercle en 2 s)

  return {
    /** Affiche (ou met à jour) le cercle : centre (x, z), rayon (m), couleur CSS, mètres par pixel de l'écran (pour l'épaisseur). */
    show(x, z, radius, color, pixelsPerMetre) {
      const u = material.uniforms;
      u.uColor.value.set(color);
      u.uR.value = radius;
      u.uSize.value = 2 * (radius + 2);
      u.uW.value = Math.max(0.14, 1.2 / pixelsPerMetre); // (étape 232 : trait plus fin)
      u.uN.value = Math.max(10, Math.round((2 * Math.PI * radius) / Math.max(2.2, 15 / pixelsPerMetre)));
      mesh.position.set(x, groundY + 0.18, z); // (étape 464 : un peu plus haut — visible sur les ponts)
      u.uC.value.set(x, z);
      target = 1;
    },
    /** Étape 145 : les autres cercles de la même zone [[x, z, rayon], ...] — la partie du trait dans l'un d'eux est cachée. */
    setOthers(list = []) {
      const u = material.uniforms;
      const n = Math.min(MAX_OTHERS, list.length);
      for (let k = 0; k < n; k++) u.uOthers.value[k].set(list[k][0], list[k][1], list[k][2]);
      u.uCount.value = n;
    },
    hide() { target = 0; },
    /** Plafond d'opacité (0 à 1), pour un fondu piloté de l'extérieur. */
    setCap(v) { cap = Math.max(0, Math.min(1, v)); },
    update(seconds, dt) {
      const u = material.uniforms;
      u.uTime.value = seconds;
      const want = influence && !influenceShown ? 0 : target;
      level += (want - level) * (1 - Math.exp(-dt * 14));
      u.uOpacity.value = level * cap;
      mesh.visible = u.uOpacity.value > 0.01;
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
