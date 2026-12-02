// Ombres portées du soleil (étape 159) : des ombres nettes (« hard shadows », THREE.BasicShadowMap : pas de filtrage, le
// moins coûteux) sous chaque asset 3D — bâtiments, armées, arbres, rochers, exploitations, chantiers, mines.
// Pour rester léger :
//   - une seule carte d'ombre, qui ne couvre que ce que la caméra montre (elle suit la caméra et s'agrandit avec le zoom) ;
//   - elle est recalculée à chaque image quand quelque chose bouge (armées, casernes, caméra) — sinon les ombres « sautent »
//     derrière les assets qui avancent —, et seulement 10 fois par seconde quand tout est immobile ;
//   - seul le sol de l'île reçoit les ombres (les assets en projettent, sans en recevoir) ;
//   - les objets transparents (fantômes, halos, nuages, zones) et les effets n'en projettent pas.
// Les nouveaux assets (une armée construite, un bâtiment posé…) sont repérés tout seuls, une fois par seconde.

import * as THREE from 'three';

const MAP_SIZE = 2048;    // px : taille de la carte d'ombre
const MARGIN = 18;        // m autour de la zone visible (les ombres des objets juste hors de l'écran y entrent)
const REFRESH_MS = 100;   // sans rien qui bouge : recalcul toutes les 100 ms (étape 165 : à chaque image dès que quelque chose bouge)
const TAG_MS = 1000;      // nouveaux objets repérés une fois par seconde

/** Étape 417 : ombres portées désactivées pour l'instant (mémoire de la carte d'ombre, rendu en plus à chaque image) — les
 *  bâtiments et les armées gardent leur ombre diffuse au sol (building-blobs.js). true pour les remettre. */
export const SUN_SHADOWS = false;

const castable = (m) => !!m && !m.transparent && (m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial);

/** sun : la DirectionalLight ; ground : le groupe qui reçoit les ombres (l'île) ; skip : groupes sans ombre (océan…). */
export function createSunShadows({ renderer, scene, sun, camera, controls, ground, skip = [] }) {
  if (!SUN_SHADOWS) { // (étape 417 : sans carte d'ombre — le soleil garde sa direction, qui suit le cycle du temps : l'éclairage)
    renderer.shadowMap.enabled = false;
    sun.castShadow = false;
    if (!sun.target.parent) scene.add(sun.target);
    const dist = sun.position.distanceTo(sun.target.position) || 220;
    return {
      update() {},
      setDirection(x, y, z) {
        sun.position.set(x, y, z).setLength(dist).add(sun.target.position);
        sun.updateMatrixWorld();
      },
      dispose() {},
    };
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  sun.shadow.mapSize.set(MAP_SIZE, MAP_SIZE);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.intensity = 0.8; // (un peu moins noires : la lumière du ciel éclaire encore l'ombre)
  const cam = sun.shadow.camera;
  cam.near = 1;
  cam.far = 500;
  if (!sun.target.parent) scene.add(sun.target);
  const offset = sun.position.clone(); // direction du soleil (la lumière vient de là)
  const dist = 220;
  offset.setLength(dist);

  ground.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = !!o.userData.castsShadow; o.userData.shadowTagged = true; } }); // (étape 172 : les plateaux projettent leur ombre)
  const skipped = new Set();
  for (const g of skip) g?.traverse?.((o) => skipped.add(o));

  let lastTag = -Infinity, lastRefresh = -Infinity, radius = 0;
  const lastTarget = new THREE.Vector3(Infinity, 0, 0);
  const dir = new THREE.Vector3(), v = new THREE.Vector3();
  // Étape 165 : repère FIXE de la lumière (orientation seule, indépendante de la position) : on y cale le centre de la carte
  // d'ombre sur sa grille de pixels — sinon chaque petit déplacement de la caméra décale les ombres d'un pixel (« sautent »)
  const lightBasis = new THREE.Matrix4().lookAt(offset, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
  const lightBasisInv = lightBasis.clone().transpose();
  const _o = new THREE.Vector3();

  function tag() {
    scene.traverse((o) => {
      if (o.userData.shadowTagged || skipped.has(o) || !(o.isMesh || o.isInstancedMesh)) return;
      o.userData.shadowTagged = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.castShadow = mats.every(castable);
      o.receiveShadow = false;
    });
  }

  /** Taille de la zone visible au sol (caméra orthographique inclinée) : rayon d'un cercle qui la contient. */
  function visibleRadius() {
    const w = (camera.right - camera.left) / camera.zoom;
    const h = (camera.top - camera.bottom) / camera.zoom;
    camera.getWorldDirection(dir);
    const el = Math.max(0.3, Math.asin(Math.min(1, -dir.y))); // élévation de la caméra
    return Math.hypot(w, h / Math.sin(el)) / 2 + MARGIN;
  }

  return {
    /** À chaque image, avant le rendu. */
    update(nowMs, cameraMoved = false, moving = false) {
      if (nowMs - lastTag > TAG_MS) { lastTag = nowMs; tag(); }
      const target = controls.target;
      const r = visibleRadius();
      // (rayon par paliers de 10 % : la carte d'ombre ne change pas d'échelle à chaque petit zoom)
      const stepR = Math.pow(1.1, Math.ceil(Math.log(r) / Math.log(1.1)));
      if (stepR !== radius) {
        radius = stepR;
        lastTarget.set(Infinity, 0, 0); // (nouvelle grille : on recale le centre)
        cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
        cam.updateProjectionMatrix();
        cameraMoved = true;
      }
      if (target.distanceToSquared(lastTarget) > 1e-6) {
        // Centre calé sur la grille des pixels de la carte d'ombre (vue du soleil) : pas de scintillement en déplaçant la caméra
        const texel = (2 * radius) / MAP_SIZE;
        v.copy(target).applyMatrix4(lightBasisInv); // (dans le repère de la lumière)
        v.x = Math.round(v.x / texel) * texel; v.y = Math.round(v.y / texel) * texel;
        v.applyMatrix4(lightBasis);
        sun.target.position.copy(v); sun.position.copy(v).add(offset);
        sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
        lastTarget.copy(target);
        cameraMoved = true;
      }
      if (cameraMoved || moving || nowMs - lastRefresh >= REFRESH_MS) { lastRefresh = nowMs; renderer.shadowMap.needsUpdate = true; }
    },
    /** Étape 258 : nouvelle direction du soleil (d'où vient la lumière : x, y, z) — le cycle du temps : soleil bas au crépuscule. */
    setDirection(x, y, z) {
      _o.set(x, y, z).setLength(dist);
      if (_o.distanceToSquared(offset) < 1e-4) return;
      offset.copy(_o);
      lightBasis.lookAt(offset, _o.set(0, 0, 0), new THREE.Vector3(0, 1, 0));
      lightBasisInv.copy(lightBasis).transpose();
      lastTarget.set(Infinity, 0, 0); // (recalé à la prochaine image)
    },
    dispose() { sun.castShadow = false; renderer.shadowMap.enabled = false; sun.shadow.map?.dispose(); },
  };
}
