// Le Grand Pillage (étape 652) — le deuxième jeu du Biome Abondance. Pour commencer : la carte générée (map-gen.js, la même
// graine que le serveur), dessinée avec les couches et les shaders de la Guerre des Dieux-Rois (île flottante, herbe, plateaux,
// lacs et rivières, cascades dans le vide) ; une caméra isométrique FIXE qui cadre toute l'île ; toujours le jour, sans musique ;
// et, pour chaque joueur, une armée de pilleurs qu'il dirige (clic gauche : la choisir ; clic droit : l'envoyer).
// L'interface autour (sortie, paramètres) vient du salon ; ici : plein écran, volume, la liste des joueurs.

import * as THREE from 'three';
import { generateMap, terrainOf } from '../../biomes/abondance/map-gen.js';
import { createIsland, GROUND_Y } from '../../biomes/abondance/island.js';
import { createOcean } from '../../biomes/abondance/ocean.js';
import { createFalls } from '../../biomes/abondance/falls.js';
import { noFog } from '../../biomes/abondance/fog-of-war.js';
import { createArmies, armyFootprint } from '../../biomes/abondance/army.js';
import { selRingGeometry, SEL_RING_SPIN } from '../../biomes/abondance/sel-ring.js';
import { createRosterPanel } from '../shared/roster-panel.js';
import { colorFor } from '../shared/palette.js';
import { createFullscreenButton } from '../guerre-des-dieux-rois/hud/fullscreen.js';
import { createVolumeControl } from '../guerre-des-dieux-rois/hud/volume.js';

const ELEVATION = Math.PI / 4; // la même vue que la Guerre : 45°, la carte alignée sur l'écran
const CAM_DISTANCE = 800;
const MARGIN = 14;             // m autour de l'île
const BOTTOM_EXTRA = 18;       // m de plus en bas : un peu de la roche qui pend sous l'île

function defaultRendererFactory(canvas) {
  return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
}

export async function createGame({ container, game = {}, onMoveArmy, onClientLog, rendererFactory = defaultRendererFactory } = {}) {
  // ----- La carte -----
  const map = generateMap(game.seed ?? 1);
  const terrain = terrainOf(map);

  // ----- Rendu -----
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.style.cursor = 'default';
  const renderer = rendererFactory(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const txt = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].map((t) => (t ?? '').trim()).filter(Boolean).join(' / ');
    console.error('THREE.WebGLProgram : erreur de shader', txt);
    try { onClientLog?.('shader', txt.slice(0, 700)); } catch { /* rien */ }
  };
  container.replaceChildren(canvas);
  container.classList.add('dn-void'); // (l'île flotte dans le vide, devant l'image de fond)

  const scene = new THREE.Scene();
  const island = createIsland(terrain);
  const ocean = createOcean({ outline: terrain.smooth(map.WATER_OUTER), holes: (map.WATER_HOLES ?? []).map((h) => terrain.smooth(h)), terrain });
  const falls = createFalls(terrain);
  scene.add(ocean.mesh, island.group, island.under, falls.group);
  scene.add(new THREE.HemisphereLight(0xdff3ff, 0x4a6b3a, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-60, 110, 80);
  scene.add(sun);

  // ----- Caméra fixe : toute l'île à l'écran, quelle que soit la taille de la fenêtre -----
  const box = terrain.landBounds();
  const cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, CAM_DISTANCE * 4);
  camera.position.set(cx, Math.sin(ELEVATION) * CAM_DISTANCE, cz + Math.cos(ELEVATION) * CAM_DISTANCE);
  camera.lookAt(cx, 0, cz);
  function resize() {
    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);
    renderer.setSize(width, height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    const halfW = (box.maxX - box.minX) / 2 + MARGIN;
    let top = ((cz - box.minZ) * Math.sin(ELEVATION)) + MARGIN, bottom = ((box.maxZ - cz) * Math.sin(ELEVATION)) + MARGIN + BOTTOM_EXTRA;
    let half = halfW;
    const aspect = width / height;
    if (2 * halfW / (top + bottom) > aspect) { const add = (2 * halfW / aspect - (top + bottom)) / 2; top += add; bottom += add; } // (fenêtre haute : de l'air en haut et en bas)
    else half = ((top + bottom) * aspect) / 2; // (fenêtre large : de l'air sur les côtés)
    Object.assign(camera, { left: -half, right: half, top, bottom: -bottom });
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ----- Les joueurs -----
  let myId = null;
  const spawnOf = {};
  const colorOf = (id) => colorFor(spawnOf[id] ?? 1);
  const rosterPanel = createRosterPanel();
  const side = document.createElement('div');
  side.className = 'game-side';
  side.append(rosterPanel.element);

  // En haut à gauche : plein écran, volume, puis la sortie et les paramètres du salon (rendus à leur place à la fin)
  const topLeft = document.createElement('div');
  topLeft.className = 'dn-topleft';
  const topRow = document.createElement('div');
  topRow.className = 'dn-topleft-row';
  const fullscreen = createFullscreenButton();
  const volume = createVolumeControl();
  topRow.append(fullscreen.element, volume.element);
  const gameActions = document.querySelector('#game-view .game-actions');
  const gameActionsHome = gameActions?.parentElement ?? null;
  if (gameActions) { gameActions.classList.add('is-docked'); topRow.append(gameActions); }
  topLeft.append(topRow);
  const hint = document.createElement('div');
  hint.className = 'gp-hint';
  hint.textContent = 'Clic gauche : choisir ton armée · Clic droit : l\'envoyer';
  hint.style.cssText = 'position:absolute;left:50%;bottom:1rem;transform:translateX(-50%);z-index:12;padding:.35rem .8rem;border-radius:999px;background:rgba(10,12,24,.6);color:#eef;font-size:.85rem;pointer-events:none;white-space:nowrap';
  container.append(topLeft, side, hint);

  // ----- Les armées (heure du serveur : l'écart avec la mienne, le meilleur des derniers messages) -----
  const offsets = [];
  const syncClock = (serverTime) => {
    if (!Number.isFinite(serverTime)) return;
    offsets.push(serverTime - Date.now());
    if (offsets.length > 40) offsets.shift();
  };
  const clock = () => Date.now() + (offsets.length ? Math.max(...offsets) : 0);
  syncClock(game.serverTime);
  const armies = createArmies({ scene, groundY: GROUND_Y, container, camera, clock });
  let armyList = game.armies ?? [];
  armies.set(armyList, colorOf, false);

  // Sélection : un arc qui tourne au sol, à la couleur du joueur ; la destination : un anneau qui s'efface
  let selected = null;
  const ringMat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  const ring = new THREE.Mesh(selRingGeometry(4), ringMat);
  ring.renderOrder = 1;
  ring.visible = false;
  const markMat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  const mark = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.2, 40).rotateX(-Math.PI / 2), markMat);
  mark.renderOrder = 1;
  let markAt = -1e9;
  scene.add(ring, mark);
  const myArmy = () => armyList.find((a) => a.owner === myId) ?? null;
  const select = (id) => {
    selected = id;
    armies.setSelected(new Set(id !== null ? [id] : []), colorOf(myId));
  };

  // ----- Souris : clic gauche (choisir), clic droit (envoyer) -----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const aim = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  };
  const onDown = (e) => {
    aim(e);
    if (e.button === 0) {
      const hit = armies.pick(raycaster);
      select(hit && hit.owner === myId ? hit.id : null);
    } else if (e.button === 2) {
      const a = selected !== null ? armyList.find((q) => q.id === selected) : null;
      if (!a || a.owner !== myId) return;
      const p = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
      if (!p) return;
      onMoveArmy?.(a.id, Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100);
      mark.position.set(p.x, GROUND_Y + 0.12, p.z);
      markMat.color.set(colorOf(myId));
      markAt = performance.now();
    }
  };
  const onMove = (e) => {
    aim(e);
    const hit = armies.pick(raycaster);
    canvas.style.cursor = hit && hit.owner === myId ? 'pointer' : 'default';
  };
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('contextmenu', noMenu);

  // ----- Boucle d'affichage -----
  let raf = 0, last = performance.now();
  const t0 = last;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const s = (now - t0) / 1000;
    ocean.update(s);
    falls.update(s);
    armies.update(dt, clock(), container.clientWidth, container.clientHeight);
    fullscreen.update?.();
    const a = selected !== null ? armies.positionOf(selected) : null;
    ring.visible = !!a;
    if (a) {
      const sa = armyList.find((q) => q.id === selected);
      const g = selRingGeometry(armyFootprint(sa?.kind ?? 'saboteur', sa?.men ?? 10) + 1);
      if (ring.geometry !== g) ring.geometry = g;
      ringMat.color.set(colorOf(myId));
      ring.position.set(a.x, GROUND_Y + 0.15, a.z);
      ring.rotation.y = (now / 1000) * SEL_RING_SPIN;
    }
    const k = 1 - (now - markAt) / 900;
    markMat.opacity = Math.max(0, k) * 0.9;
    mark.visible = k > 0;
    mark.scale.setScalar(1 + (1 - Math.max(0, k)) * 0.6);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  let disposed = false;
  return {
    /** La liste des joueurs (à droite) et leurs couleurs. */
    setPlayers({ players, me, hostId, spawns = {} }) {
      const first = myId === null;
      myId = me;
      for (const p of players) spawnOf[p.id] = spawns[p.id] ?? 1;
      rosterPanel.update({ list: players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, bot: p.bot ?? null, spawn: spawns[p.id] ?? 1 })), me, hostId });
      armies.set([], colorOf); armies.set(armyList, colorOf, false); // (les couleurs sont connues)
      if (first) { const mine = myArmy(); if (mine) select(mine.id); } // (mon armée est choisie d'emblée)
    },
    /** Étape 652 : les armées ont changé (un ordre de marche, un joueur parti). */
    onRaiders(msg) {
      syncClock(msg.serverTime);
      armyList = msg.armies ?? [];
      armies.set(armyList, colorOf);
      if (selected !== null && !armyList.some((a) => a.id === selected)) select(null);
    },
    setCountdown() {},
    begin() {},
    onEvent() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('contextmenu', noMenu);
      if (gameActions && gameActionsHome) { gameActions.classList.remove('is-docked'); gameActionsHome.append(gameActions); }
      try { volume.dispose?.(); fullscreen.dispose?.(); rosterPanel.dispose?.(); armies.dispose(); } catch (err) { console.error(err); }
      island.dispose(); ocean.dispose(); falls.dispose();
      ringMat.dispose(); // (la forme de l'arc est partagée : sel-ring.js) mark.geometry.dispose(); markMat.dispose();
      renderer.dispose();
      container.classList.remove('dn-void');
      container.replaceChildren();
    },
  };
}
