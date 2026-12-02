// Placement des joueurs : la carte devient cliquable (pas l'océan), chaque joueur choisit sa zone de départ
// pendant 20 s ; une barre en haut de l'écran se remplit de gauche à droite. La dernière zone choisie est retenue.
// Le serveur décide de tout (délai, zones des absents) ; ici on affiche et on envoie les clics.

import * as THREE from 'three';
import { isLand } from './terrain.js';
import { fitZone, ZONE_RADIUS } from './zones.js';
import { createCommandCenters } from './command-center.js';
import { colorFor } from '../shared/palette.js';

const MARK_Y = 0.07;      // au-dessus du sol (y = 0), pas de scintillement
const CLICK_PX = 6;       // au-delà, c'est un glissement de la caméra, pas un clic
const CLICK_MS = 600;
const POP_S = 0.35;
const FILL_LOCKED = 0.16; // une fois les zones verrouillées, le remplissage s'efface : on voit le centre de commandement
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

export function createPlacement({ scene, canvas, camera, container, groundY = 0, onPlace }) {
  const group = new THREE.Group();
  scene.add(group);
  const markers = new Map(); // id -> { node, age }
  const centers = createCommandCenters({ scene, groundY });
  const geoms = {
    fill: new THREE.CircleGeometry(1, 56),
    ring: new THREE.RingGeometry(0.8, 1, 72),
    dot: new THREE.CircleGeometry(0.14, 20),
  };
  const mats = []; // pour libérer la mémoire

  let obstacles = []; // ressources : [[x, z], ...] (une zone ne peut pas les recouvrir)
  let radius = ZONE_RADIUS;
  let me = null;
  let colorOf = () => colorFor(1);
  let endLocal = 0;
  let durationMs = 1;
  let active = false;     // placement en cours (la carte réagit aux clics)
  let chosen = false;     // j'ai déjà cliqué
  let lockedAt = 0;
  let locked = false;     // zones définitives reçues
  let randomForMe = false;

  // ----- Interface : barre + phrase -----
  const hud = document.createElement('div');
  hud.className = 'place-hud';
  hud.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'place-bar';
  const fill = document.createElement('i');
  bar.append(fill);
  const hint = document.createElement('p');
  hint.className = 'place-hint';
  hud.append(bar, hint);
  container.append(hud);

  function makeMarker(id, x, z, pop) {
    remove(id);
    const color = new THREE.Color(colorOf(id));
    const mine = id === me;
    const make = (geo, opacity, isFill = false) => {
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
      mats.push(m);
      const mesh = new THREE.Mesh(geo, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      if (isFill) fillMat = m;
      return mesh;
    };
    let fillMat = null;
    const node = new THREE.Group();
    node.add(make(geoms.fill, locked ? FILL_LOCKED : mine ? 0.5 : 0.4, true), make(geoms.ring, 1), make(geoms.dot, 1));
    node.position.set(x, groundY + MARK_Y, z);
    node.scale.setScalar(pop ? 0.001 : radius);
    group.add(node);
    markers.set(id, { node, fillMat, age: pop ? 0 : POP_S });
  }

  function remove(id) {
    const m = markers.get(id);
    if (!m) return;
    group.remove(m.node);
    markers.delete(id);
  }

  function setHint(text) {
    if (hint.textContent !== text) hint.textContent = text;
  }

  // ----- Clics sur la carte -----
  function groundPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY), hit) ? hit : null;
  }

  let down = null;
  const downIds = new Set();
  const onDown = (e) => {
    downIds.add(e.pointerId);
    down = downIds.size === 1 && (e.pointerType !== 'mouse' || e.button === 0)
      ? { x: e.clientX, y: e.clientY, t: performance.now() }
      : null; // deuxième doigt (zoom) ou autre bouton : pas un clic
  };
  const onUp = (e) => {
    downIds.delete(e.pointerId);
    const d = down;
    down = null;
    if (!d || !active || Date.now() >= endLocal) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_PX || performance.now() - d.t > CLICK_MS) return;

    const p = groundPoint(e);
    if (!p || !isLand(p.x, p.z)) return; // l'océan n'a aucune interaction
    // Replacée si elle touche le bord (jamais dans l'océan) ou si elle chevauche la zone d'un autre joueur
    const others = [...markers].filter(([id]) => id !== me).map(([, m]) => [m.node.position.x, m.node.position.z]).concat(obstacles);
    const zone = fitZone(p.x, p.z, radius, others);
    if (!zone) return;
    chosen = true;
    makeMarker(me, zone[0], zone[1], true);
    onPlace?.(zone[0], zone[1]);
  };
  const onCancel = (e) => { downIds.delete(e.pointerId); down = null; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);

  return {
    /** Démarre (ou met à jour, après une reconnexion) le placement. */
    configure({ radius: r, endLocal: end, durationMs: dur, me: myId, zones = {}, colorOf: colors }) {
      radius = r || ZONE_RADIUS;
      endLocal = end;
      durationMs = Math.max(1, dur);
      me = myId;
      colorOf = colors;
      const over = Date.now() >= endLocal;
      active = !over;
      for (const [id, z] of Object.entries(zones)) makeMarker(id, z[0], z[1], false);
      chosen = !!zones[me];
      hud.hidden = false;
      hud.classList.remove('is-done');
      locked = false;
      if (over) this.lock(zones, [], true); // reconnexion tardive : tout est déjà là, pas d'animation
    },

    setObstacles(list) { obstacles = list; },

    /** Le serveur annonce la zone d'un joueur (la mienne aussi : elle fait foi). */
    setZone(id, x, z) {
      const old = markers.get(id);
      const same = old && Math.abs(old.node.position.x - x) < 0.01 && Math.abs(old.node.position.z - z) < 0.01;
      if (!same) makeMarker(id, x, z, id !== me);
    },

    /** Fin du placement : les zones définitives sont affichées, plus de clic possible. */
    lock(zones, randomIds = [], restored = false) {
      active = false;
      lockedAt ||= performance.now();
      randomForMe = randomIds.includes(me);
      if (!zones) return; // fin du délai côté navigateur : on attend les zones définitives du serveur
      for (const id of [...markers.keys()]) if (!(id in zones)) remove(id);
      for (const [id, z] of Object.entries(zones)) this.setZone(id, z[0], z[1]);
      locked = true;
      for (const m of markers.values()) m.fillMat.opacity = FILL_LOCKED;
      // Zones verrouillées : le centre de commandement apparaît au centre de chaque zone
      for (const [id, m] of markers) centers.add(id, m.node.position.x, m.node.position.z, colorOf(id), !restored);
    },

    /** À appeler à chaque image. */
    update(dt) {
      centers.update(dt);
      for (const m of markers.values()) {
        if (m.age < POP_S) {
          m.age += dt;
          m.node.scale.setScalar(Math.max(0.001, radius * easeOutBack(Math.min(1, m.age / POP_S))));
        } else m.node.scale.setScalar(radius);
      }
      if (hud.hidden) return;

      if (active) {
        const left = Math.max(0, endLocal - Date.now());
        fill.style.transform = `scaleX(${Math.min(1, 1 - left / durationMs)})`;
        const s = Math.ceil(left / 1000);
        setHint(chosen ? `Zone choisie, tu peux encore la changer · ${s} s` : `Choisis ta zone de départ sur la carte · ${s} s`);
        if (left <= 0) active = false;
      } else {
        fill.style.transform = 'scaleX(1)';
        setHint(randomForMe ? 'Zones verrouillées · une zone t’a été attribuée au hasard' : 'Zones verrouillées');
        if (!lockedAt) lockedAt = performance.now();
        if (performance.now() - lockedAt > 2800) hud.classList.add('is-done');
        if (performance.now() - lockedAt > 3600) hud.hidden = true;
      }
    },

    isActive: () => active,

    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      centers.dispose();
      scene.remove(group);
      Object.values(geoms).forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      hud.remove();
    },
  };
}
