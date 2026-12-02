// Nouveau jeu (modèle) : l'archipel du plan, au milieu de l'océan, vu en isométrique (caméra déplaçable).
// Pas encore de joueur dans la scène : la liste des joueurs du salon est affichée à droite.
// Le terrain expose `contains(x, z)` (terre ferme ?) et `rings` (contours) pour poser des éléments dessus plus tard.

import * as THREE from 'three';
import { createRosterPanel } from '../shared/roster-panel.js';
import { createIsland, GROUND_Y } from './island.js';
import { createOcean } from './ocean.js';
import { createShadow } from './shadow.js';
import { isLand, allRings } from './terrain.js';
import { IsoCameraControls } from './camera-controls.js';
import { createPlacement } from './placement.js';
import { createResources } from './resources.js';
import { colorFor } from '../shared/palette.js';

function defaultRendererFactory(canvas) {
  return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
}

export async function createGame({ container, onPlace, rendererFactory = defaultRendererFactory } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.style.cursor = 'default';

  const renderer = rendererFactory(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); // plafonné : la scène reste légère
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  const island = createIsland();
  const controls = new IsoCameraControls({ canvas, box: island.box });
  const camera = controls.camera;
  const ocean = createOcean();
  scene.background = ocean.fogColor;
  const shadow = createShadow();
  scene.add(ocean.mesh, shadow.mesh, island.group);

  // Lumières : ciel + soleil, pas d'ombres pour l'instant (à activer quand il y aura des éléments)
  scene.add(new THREE.HemisphereLight(0xdff3ff, 0x4a6b3a, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-60, 110, 80);
  scene.add(sun);


  function resize() {
    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);
    renderer.setSize(width, height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    controls.resize(width, height);
  }

  // ----- Interface (même organisation que le Labyrinthe) -----
  const rosterPanel = createRosterPanel();
  const side = document.createElement('div');
  side.className = 'game-side';
  side.append(rosterPanel.element);

  const overlay = document.createElement('div');
  overlay.className = 'game-overlay';
  const title = document.createElement('p');
  title.className = 'game-overlay-title';
  title.textContent = 'Préparation…';
  overlay.append(title);

  container.replaceChildren(canvas, overlay, side);
  const resources = createResources({ scene, groundY: GROUND_Y });
  const spawnOf = {}; // identifiant du joueur -> numéro (donne sa couleur)
  const placement = createPlacement({
    scene, canvas, camera, container, groundY: GROUND_Y,
    onPlace: (x, z) => onPlace?.(x, z),
  });
  resize();
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  window.addEventListener('resize', resize);

  // ----- Boucle de rendu -----
  let started = false;
  let running = true;
  let raf = 0;
  const t0 = performance.now();
  let prev = t0;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - prev) / 1000); // plafonné : pas de saut après un onglet en veille
    prev = now;
    controls.update(dt);
    placement.update(dt);
    ocean.update((now - t0) / 1000);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    terrain: { rings: allRings, contains: isLand, groundY: GROUND_Y },
    scene,
    camera,
    controls,

    /** Ressources de la carte : [[type, x, z], ...] (tirées par le serveur au lancement). */
    setResources(list) {
      resources.set(list);
      placement.setObstacles(list.map(([, x, z]) => [x, z]));
    },
    /** Placement des joueurs : { radius, endLocal, durationMs, me, zones } (heure de fin sur l'horloge locale). */
    setPlacement(cfg) {
      overlay.hidden = true;
      placement.configure({ ...cfg, colorOf: (id) => colorFor(spawnOf[id]) });
    },
    setCountdown() {}, // le compte à rebours 3, 2, 1 est remplacé par le placement
    begin() {
      started = true;
      overlay.hidden = true;
      placement.lock(); // le serveur envoie ensuite les zones définitives (zones_final)
    },
    setPlayers({ players, me, hostId, spawns = {} }) {
      for (const p of players) spawnOf[p.id] = spawns[p.id] ?? 1;
      const list = players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, spawn: spawns[p.id] ?? 1 }));
      rosterPanel.update({ list, me, hostId });
    },
    setProgress() {},
    onEvent(msg) {
      if (msg.type === 'zone_set') placement.setZone(msg.playerId, msg.x, msg.z);
      else if (msg.type === 'zones_final') placement.lock(msg.zones, msg.random);
    },
    applySnapshot() {},

    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      controls.dispose();
      placement.dispose();
      resources.dispose();
      window.removeEventListener('resize', resize);
      island.dispose();
      shadow.dispose();
      ocean.dispose();
      renderer.dispose();
      container.replaceChildren();
    },
  };
}
