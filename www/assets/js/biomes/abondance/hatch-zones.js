// Étape 590 : les zones NON CONSTRUCTIBLES, montrées pendant la pose d'un bâtiment (tour, caserne) — des disques hachurés à la
// couleur du joueur : la zone réservée de chaque centre de commandement (son évolution jusqu'au niveau 5), les ressources, les
// emplacements des cristaux, les tours et casernes. Un seul maillage instancié ; les hachures sont dessinées par un petit
// shader, en coordonnées du monde (elles ne grandissent pas avec le disque).

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const MAX = 256;

export function createHatchZones({ scene, groundY = 0 }) {
  const geo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const mat = noFog(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color('#ffffff') }, uOpacity: { value: 0 } },
    vertexShader: `
      varying vec2 vW;
      varying float vR;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = w.xz;
        vR = length(position.xz); // (0 au centre, 1 au bord)
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vW;
      varying float vR;
      void main() {
        float stripe = step(0.5, fract((vW.x + vW.y) / 1.1)); // (des hachures en diagonale, tous les 1,1 m)
        float edge = smoothstep(0.93, 0.97, vR);               // (le bord, plein)
        float a = max(stripe * 0.32, edge * 0.75) * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  }));
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.count = 0;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  mesh.userData.noPick = true;
  scene.add(mesh);
  // Étape 592 : l'emprise FINALE du bâtiment en cours de pose (une caserne : son dernier niveau), sous le curseur
  // (étape 593 : sa propre couleur — le vert de l'hologramme, rouge si la pose est impossible ; même opacité)
  const curMat = mat.clone();
  curMat.uniforms.uOpacity = mat.uniforms.uOpacity;
  curMat.uniforms.uColor = { value: new THREE.Color('#3ddc6a') };
  const cur = new THREE.InstancedMesh(geo, curMat, 1);
  cur.count = 0;
  cur.renderOrder = 2;
  cur.frustumCulled = false;
  cur.userData.noPick = true;
  scene.add(cur);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  let target = 0, level = 0;
  return {
    /** list : [{ x, z, r }] — les disques non constructibles ; color : la couleur du joueur. */
    show(list, color) {
      const n = Math.min(MAX, list.length);
      for (let i = 0; i < n; i++) {
        const d = list[i];
        mesh.setMatrixAt(i, _m.compose(_p.set(d.x, groundY + 0.12, d.z), _q, _s.set(d.r, 1, d.r)));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mat.uniforms.uColor.value.set(color);
      target = 1;
    },
    hide() { target = 0; },
    /** Étape 592 : le disque du bâtiment à poser, en (x, z), de rayon r, à la couleur color — null : aucun. */
    cursor(x, z, r, color) {
      if (x == null) { cur.count = 0; return; }
      if (color) curMat.uniforms.uColor.value.set(color);
      cur.setMatrixAt(0, _m.compose(_p.set(x, groundY + 0.13, z), _q, _s.set(r, 1, r)));
      cur.instanceMatrix.needsUpdate = true;
      cur.count = 1;
    },
    update(dt) { // (apparaît et disparaît en douceur)
      level += (target - level) * (1 - Math.exp(-(dt || 0) * 12));
      mat.uniforms.uOpacity.value = level;
      mesh.visible = level > 0.01 && mesh.count > 0;
      cur.visible = level > 0.01 && cur.count > 0;
    },
    dispose() { scene.remove(mesh); scene.remove(cur); geo.dispose(); mat.dispose(); curMat.dispose(); },
  };
}
