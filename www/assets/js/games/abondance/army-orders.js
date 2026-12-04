// Ordres de marche des armées du joueur : à destination, un sceau posé au sol (étape 232 : un pour la marche, un autre pour
// l'attaque — des cercles de symboles mystiques qui tournent) ; entre l'armée et sa
// destination, l'itinéraire en pointillés (il contourne l'océan, et raccourcit à mesure que l'armée avance). Couleur du joueur, aucun maillage lourd :
// un plan par chemin, dessiné par un petit shader (les pointillés défilent doucement vers la destination).

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const Y = 0.2; // juste au-dessus du sol (étape 464 : un peu plus haut — visible sur les ponts)
const SHOW_PATH = false; // étape 246 : l'itinéraire en pointillés est masqué (seul le sceau de destination reste)

const pathMaterial = (color) => new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  // (test de profondeur : au sol, sous les armées, les arbres et les bâtiments ; étape 125)
  uniforms: { uColor: { value: new THREE.Color(color) }, uLen: { value: 1 }, uTime: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uLen, uTime;
    varying vec2 vUv;
    void main() {
      float f = fract(vUv.x * uLen / 2.2 - uTime * 0.8); // un pointillé tous les 2,2 m
      float dash = step(f, 0.55);
      float side = 1.0 - smoothstep(0.35, 0.5, abs(vUv.y - 0.5));
      float a = dash * side * 0.9;
      if (a < 0.01) discard;
      gl_FragColor = vec4(uColor, a);
      #include <colorspace_fragment>
    }`,
});

/** Croix dans un cercle (à plat), de rayon r. */
function crossGeometry(r) {
  const parts = [];
  const ring = new THREE.RingGeometry(r - 0.35, r, 32).rotateX(-Math.PI / 2);
  parts.push(ring);
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    parts.push(new THREE.PlaneGeometry(r * 1.5, 0.4).rotateX(-Math.PI / 2).rotateY(a));
  }
  const pos = [];
  for (const g of parts) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}

// (étape 307 : textures en JPEG 512 × 512 au plus — le sceau est un masque en niveaux de gris : alphaMap, teinté par `color`)
const loadTex = (name) => { const t = new THREE.TextureLoader().load(new URL(`../../../img/abondance/fx/${name}`, import.meta.url).href); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
let moveTex = null, attackTex = null;

export function createArmyOrders({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const cross = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); // (étape 232 : le plan du sceau)
  moveTex ??= loadTex('cercle-marche.jpg');
  attackTex ??= loadTex('cercle-attaque.jpg');
  const strip = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0); // de x = 0 à x = 1 (la longueur)
  const orders = new Map(); // id d'armée -> { marker, path, materials }

  function make(color) {
    const markerMat = noFog(new THREE.MeshBasicMaterial({ color, alphaMap: moveTex, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })); // au sol, sous les armées ; sans brouillard
    const marker = new THREE.Mesh(cross, markerMat);
    marker.renderOrder = 20;
    group.add(marker);
    return { marker, markerMat, color, paths: [] }; // paths : un plan par tronçon de l'itinéraire
  }

  function segment(o, k) {
    while (o.paths.length <= k) {
      const mat = pathMaterial(o.color);
      const mesh = new THREE.Mesh(strip, mat);
      mesh.renderOrder = 20;
      mesh.frustumCulled = false;
      group.add(mesh);
      o.paths.push({ mesh, mat });
    }
    return o.paths[k];
  }

  function remove(id) {
    const o = orders.get(id);
    if (!o) return;
    group.remove(o.marker);
    o.markerMat.dispose();
    for (const p of o.paths) { group.remove(p.mesh); p.mat.dispose(); }
    orders.delete(id);
  }

  return {
    /**
     * À chaque image : list = [{ id, points: [[x, z], ...], color, target?, r? }] (target : [x, z] de la cible attaquée, r : son emprise) (les armées du joueur en marche ; points : position
     * actuelle puis points de passage restants jusqu'à l'arrivée). Les ordres absents de la liste disparaissent.
     */
    update(list, seconds) {
      const seen = new Set();
      const shown = []; // (étape 577 : les sceaux déjà affichés — des armées qui convergent au même endroit n'en ont qu'un)
      for (const { id, points, color, target = null, r = null, site = false } of list) { // (étape 361 : site — l'emplacement d'un bâtiment commandé)
        seen.add(id);
        if (!orders.has(id)) orders.set(id, make(color));
        const o = orders.get(id);
        const end = points[points.length - 1];
        // (étape 161 : attaque — le rond est sous la cible elle-même, à la taille de son emprise ; sinon au point d'arrivée)
        const m = target ?? end;
        o.marker.position.set(m[0], groundY + Y + 0.01, m[1]);
        // (étape 232 : sceau de marche, ou sceau d'attaque sous la cible, à la taille de son emprise ; ils tournent en sens inverses)
        const tex = target ? attackTex : moveTex;
        if (o.markerMat.alphaMap !== tex) { o.markerMat.alphaMap = tex; o.markerMat.needsUpdate = true; }
        const sc = site && r ? r * 0.85 : (target && r ? r * 0.85 : 1.8) * 2; // (étape 577 : le sceau de cible et de marche ×2) // (étape 308 : le sceau dépasse juste un peu de la cible ; au sol, un sceau de marche plus petit ; étape 361 : un chantier, à sa taille)
        // (étape 579 : un groupe d'armées = un seul sceau — un sceau qui chevaucherait un sceau déjà affiché (centres à moins d'un
        // diamètre) est caché ; une armée envoyée juste à côté du cercle des autres a donc le sien)
        const dup = !site && shown.some((q) => q.target === !!target && Math.hypot(q.x - m[0], q.z - m[1]) < Math.max(q.sc, sc) * 2);
        o.marker.visible = !dup;
        if (!dup && !site) shown.push({ x: m[0], z: m[1], target: !!target, sc });
        o.marker.scale.set(sc, 1, sc);
        o.marker.rotation.y = target ? -seconds * 0.6 : seconds * 0.35;
        for (let k = 0; k < o.paths.length || k < points.length - 1; k++) {
          const seg = segment(o, k);
          if (k >= points.length - 1) { seg.mesh.visible = false; continue; }
          const [ax, az] = points[k], [bx, bz] = points[k + 1];
          const len = Math.hypot(bx - ax, bz - az);
          seg.mesh.visible = SHOW_PATH && len > 0.05;
          seg.mesh.position.set(ax, groundY + Y, az);
          seg.mesh.rotation.y = -Math.atan2(bz - az, bx - ax);
          seg.mesh.scale.set(Math.max(0.01, len), 1, 0.55);
          seg.mat.uniforms.uLen.value = len;
          seg.mat.uniforms.uTime.value = seconds;
        }
      }
      for (const id of [...orders.keys()]) if (!seen.has(id)) remove(id);
    },
    dispose() {
      for (const id of [...orders.keys()]) remove(id);
      cross.dispose();
      strip.dispose();
      scene.remove(group);
    },
  };
}
