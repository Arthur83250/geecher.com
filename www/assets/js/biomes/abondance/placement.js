// Départ des joueurs : le serveur attribue à chacun l'un des 8 points de départ fixes de la carte. Pendant 3 s, chacun voit
// les points de départ (une barre en haut de l'écran se remplit), puis les centres de commandement apparaissent.
// (Le choix de la zone au clic est désactivé : FIXED_SPOTS.)

import * as THREE from 'three';
import { isLand } from './terrain.js';
import { fitZone, ZONE_RADIUS } from './zones.js';
import { createCommandCenters } from './command-center.js';
import { colorFor } from '../../games/shared/palette.js';

const MARK_Y = 0.07;      // au-dessus du sol (y = 0), pas de scintillement
const CLICK_PX = 6;       // au-delà, c'est un glissement de la caméra, pas un clic
const CLICK_MS = 600;
const POP_S = 0.35;
const FILL_LOCKED = 0.16; // une fois les zones verrouillées, le remplissage s'efface : on voit le centre de commandement
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

const LATE_MS = 250; // on ne clique plus dans le dernier quart de seconde
const FIXED_SPOTS = true; // points de départ imposés : plus de clic pour choisir sa zone

export function createPlacement({ scene, canvas, camera, container, groundY = 0, onPlace }) {
  const group = new THREE.Group();
  scene.add(group);
  const markers = new Map(); // id -> { node, age } : les disques de placement (détruits au verrouillage des zones)
  const spots = new Map();   // id -> [x, z] : centre de la zone de chaque joueur (reste après le verrouillage)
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
  let finalZones = false; // zones définitives reçues (brouillard : les centres découverts s'ajoutent ensuite)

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
    spots.set(id, [x, z]);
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
    if (FIXED_SPOTS || !d || !active || Date.now() >= endLocal - LATE_MS) return; // dernières millisecondes : le clic arriverait trop tard au serveur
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

    /** Centre de commandement détruit : il disparaît (et n'est plus survolable). */
    removeCenter(id) { centers.remove(id); },
    /** Étape 448 : le centre reconstruit d'un joueur réapparaît (à sa place connue). */
    restoreCenter(id) { const p = spots.get(id); if (!p) return; centers.remove(id); centers.add(id, p[0], p[1], colorOf(id), true); },
    /** Niveau du centre de commandement d'un joueur (change son asset). */
    setCenterLevel(id, level) { centers.setLevel(id, level); },
    /** Étape 651 : le dôme qui enveloppe le centre de ce joueur : { r, h } ou null. */
    centerDomeOf(id) { return centers.domeOf(id); },
    /** Centre de commandement sélectionné (mis en évidence), ou null. */
    highlightCenter(id, color = null) { centers.highlight(id, color); },
    /** Canon de la tourelle automatique sur le centre d'un joueur. */
    setCenterAntinuke(id, on, hex, t) { centers.setAntinuke(id, on, hex, t); },

    /** Centre (x, z) de la zone d'un joueur, ou null. */
    zoneOf(id) {
      return spots.get(id) ?? null;
    },

    /** Élément joueur sous un rayon : centre de commandement, sinon zone de départ (avant le verrouillage). */
    pick(raycaster) {
      const c = centers.pick(raycaster);
      if (c) return { id: c.id, kind: 'center', x: c.x, z: c.z, distance: c.distance };
      const hit = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY), new THREE.Vector3());
      if (!hit) return null;
      for (const [id, m] of markers) {
        if (Math.hypot(hit.x - m.node.position.x, hit.z - m.node.position.z) <= radius) {
          return { id, kind: 'zone', x: m.node.position.x, z: m.node.position.z, distance: raycaster.ray.origin.distanceTo(hit) };
        }
      }
      return null;
    },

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
      finalZones = true;
      // Les disques de placement sont détruits : ils ne gênent plus le survol des éléments 3D. Seuls restent les centres de commandement.
      for (const id of [...markers.keys()]) remove(id);
      spots.clear();
      for (const [id, z] of Object.entries(zones)) {
        spots.set(id, [z[0], z[1]]);
        centers.add(id, z[0], z[1], colorOf(id), !restored); // le centre de commandement apparaît au centre de chaque zone
      }
    },

    /**
     * Brouillard de guerre : les centres de commandement connus (le mien, et ceux des adversaires déjà découverts). Un centre
     * découvert apparaît (sans animation) ; un centre oublié (joueur éliminé) disparaît.
     */
    syncCenters(zones) {
      if (!zones || !finalZones) return;
      for (const [id, z] of Object.entries(zones)) {
        const had = spots.get(id);
        if (had && had[0] === z[0] && had[1] === z[1]) continue;
        if (had) centers.remove(id); // (étape 448 : un centre reconstruit ailleurs)
        spots.set(id, [z[0], z[1]]);
        centers.add(id, z[0], z[1], colorOf(id), !!had);
      }
      for (const id of [...spots.keys()]) if (!zones[id] && id !== me) { spots.delete(id); centers.remove(id); }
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
        setHint(FIXED_SPOTS ? `Voici ton point de départ · la partie commence dans ${s} s`
          : chosen ? `Zone choisie, tu peux encore la changer · ${s} s` : `Choisis ta zone de départ sur la carte · ${s} s`);
        if (left <= 0) active = false;
      } else {
        fill.style.transform = 'scaleX(1)';
        setHint(FIXED_SPOTS ? 'C’est parti !' : randomForMe ? 'Zones verrouillées · une zone t’a été attribuée au hasard' : 'Zones verrouillées');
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
