// Ordres de marche des armées du joueur : à destination, un sceau posé au sol (étape 232 : un pour la marche, un autre pour
// l'attaque — des cercles de symboles mystiques qui tournent) ; entre l'armée et sa
// destination, l'itinéraire en pointillés (il contourne l'océan, et raccourcit à mesure que l'armée avance). Couleur du joueur, aucun maillage lourd :
// un plan par chemin, dessiné par un petit shader (les pointillés défilent doucement vers la destination).

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';
import { selRingGeometry, SEL_RING_SPIN } from './sel-ring.js'; // (étape 580)

const Y = 0.2; // juste au-dessus du sol (étape 464 : un peu plus haut — visible sur les ponts)
const SHOW_PATH = false; // étape 246 : l'itinéraire en pointillés est masqué (seul le sceau de destination reste)
// Étape 580 : plus de sceau de marche ni d'attaque. Une marche : une petite gerbe de traits légers qui jaillissent du point visé,
// à la couleur du joueur (une seule pour un groupe d'armées) ; une attaque : l'arc de sélection (sel-ring.js) sous la cible.
const BURST_S = 0.55;      // s : durée de la gerbe
const BURST_N = 12;        // traits
const BURST_R0 = 0.5, BURST_R1 = 2.6; // m : rayon de départ et d'arrivée des traits
const BURST_MERGE = 2.5;   // m : une gerbe déjà partie à moins de cette distance (il y a moins de 0,3 s) : pas d'autre
function burstGeometry() {
  const pos = [];
  for (let k = 0; k < BURST_N; k++) {
    const a = (k / BURST_N) * Math.PI * 2 + (k % 2 ? 0.12 : -0.08), l = k % 3 === 0 ? 0.55 : 0.4; // (des longueurs un peu variées)
    pos.push(Math.cos(a) * (1 - l), 0, Math.sin(a) * (1 - l), Math.cos(a), 0, Math.sin(a));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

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
  const burstGeo = burstGeometry();
  const bursts = []; // { mesh, mat, t0 } (étape 580)
  function spawnBurst(x, z, color, t) {
    if (bursts.some((b) => t - b.t0 < 0.3 && Math.hypot(b.x - x, b.z - z) < BURST_MERGE)) return; // (un groupe : une seule gerbe)
    const mat = noFog(new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false }));
    const mesh = new THREE.LineSegments(burstGeo, mat);
    mesh.position.set(x, groundY + Y + 0.05, z);
    mesh.renderOrder = 20;
    mesh.frustumCulled = false;
    group.add(mesh);
    bursts.push({ mesh, mat, t0: t, x, z });
  }

  function make(color) {
    const markerMat = noFog(new THREE.MeshBasicMaterial({ color, alphaMap: moveTex, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })); // au sol, sous les armées ; sans brouillard
    const marker = new THREE.Mesh(cross, markerMat);
    marker.renderOrder = 20;
    group.add(marker);
    const ringMat = noFog(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })); // (étape 580 : l'arc sous la cible)
    const ring = new THREE.Mesh(selRingGeometry(2), ringMat);
    ring.renderOrder = 20;
    group.add(ring);
    return { marker, markerMat, ring, ringMat, color, paths: [], end: null }; // paths : un plan par tronçon de l'itinéraire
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
    group.remove(o.marker, o.ring);
    o.markerMat.dispose(); o.ringMat.dispose();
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
      for (const { id, points, color, target = null, r = null, site = false } of list) { // (étape 361 : site — l'emplacement d'un bâtiment commandé)
        seen.add(id);
        if (!orders.has(id)) orders.set(id, make(color));
        const o = orders.get(id);
        const end = points[points.length - 1];
        // Étape 580 : un chantier garde son sceau ; une attaque : l'arc sous la cible ; une marche : une gerbe au point visé
        o.marker.visible = !!site;
        o.ring.visible = !site && !!target;
        if (site) {
          o.marker.position.set(end[0], groundY + Y + 0.01, end[1]);
          if (o.markerMat.alphaMap !== moveTex) { o.markerMat.alphaMap = moveTex; o.markerMat.needsUpdate = true; }
          const sc = r ? r * 0.85 : 1.8;
          o.marker.scale.set(sc, 1, sc);
          o.marker.rotation.y = seconds * 0.35;
        } else if (target) {
          const g = selRingGeometry(r ?? 3);
          if (o.ring.geometry !== g) o.ring.geometry = g;
          o.ring.position.set(target[0], groundY + Y + 0.02, target[1]);
          o.ring.rotation.y = seconds * SEL_RING_SPIN;
          o.end = null;
        } else if (!o.end || Math.hypot(o.end[0] - end[0], o.end[1] - end[1]) > 0.5) { // (un nouvel ordre de marche)
          if (o.end !== null || o.fresh !== false) spawnBurst(end[0], end[1], color, seconds);
          o.end = [end[0], end[1]];
        }
        o.fresh = false;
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
      for (let i = bursts.length - 1; i >= 0; i--) { // (étape 580 : les traits jaillissent et s'effacent)
        const b = bursts[i], k = (seconds - b.t0) / BURST_S;
        if (k >= 1 || k < 0) { group.remove(b.mesh); b.mat.dispose(); bursts.splice(i, 1); continue; }
        const e = 1 - (1 - k) ** 3;
        b.mesh.scale.setScalar(BURST_R0 + (BURST_R1 - BURST_R0) * e);
        b.mat.opacity = 1 - k * k;
      }
    },
    dispose() {
      for (const id of [...orders.keys()]) remove(id);
      cross.dispose();
      for (const b of bursts) { group.remove(b.mesh); b.mat.dispose(); }
      bursts.length = 0;
      burstGeo.dispose();
      strip.dispose();
      scene.remove(group);
    },
  };
}
