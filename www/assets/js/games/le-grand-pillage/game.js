// Le Grand Pillage (étape 652) — le deuxième jeu du Biome Abondance. La carte générée (map-gen.js, la même graine que le
// serveur), dessinée avec les couches et les shaders de la Guerre des Dieux-Rois (île flottante, herbe, plateaux, lacs et
// rivières, cascades dans le vide) ; une caméra isométrique FIXE qui cadre toute l'île ; toujours le jour, sans musique.
// Étape 653 : chaque joueur pilote une TOURELLE MOBILE — Z Q S D (les touches à cette place sur un clavier QWERTY : W A S D)
// pour rouler (vers le haut, la gauche, le bas, la droite de l'écran), la souris pour tourner sa tête, le clic gauche pour tirer.
// Ma tourelle bouge tout de suite, ici (mêmes règles que le serveur : engine/pillage.js), et le serveur vérifie sa position.
// L'interface autour (sortie, paramètres) vient du salon ; ici : plein écran, volume, la liste des joueurs.

import * as THREE from 'three';
import { generateMap, terrainOf } from '../../biomes/abondance/map-gen.js';
import { stepTurret, shotImpact, SHOT_COOLDOWN_MS, SHOT_SPEED, SEND_MS } from '../../engine/pillage.js';
import { createIsland, GROUND_Y } from '../../biomes/abondance/island.js';
import { createOcean } from '../../biomes/abondance/ocean.js';
import { createFalls } from '../../biomes/abondance/falls.js';
import { noFog } from '../../biomes/abondance/fog-of-war.js';
import { createArmies } from '../../biomes/abondance/army.js';
import { createEffects } from '../../biomes/abondance/effects.js';
import { selRingGeometry, SEL_RING_SPIN } from '../../biomes/abondance/sel-ring.js';
import { createRosterPanel } from '../shared/roster-panel.js';
import { colorFor } from '../shared/palette.js';
import { createFullscreenButton } from '../guerre-des-dieux-rois/hud/fullscreen.js';
import { createVolumeControl } from '../guerre-des-dieux-rois/hud/volume.js';
import { playSfx, preloadSfx } from '../../sound.js';

const ELEVATION = Math.PI / 4; // la même vue que la Guerre : 45°, la carte alignée sur l'écran
const CAM_DISTANCE = 800;
const MARGIN = 14;             // m autour de l'île
const BOTTOM_EXTRA = 18;       // m de plus en bas : un peu de la roche qui pend sous l'île
const RING_R = 3.4;            // m : l'arc qui tourne au pied de MA tourelle
// Les touches (position physique : Z Q S D sur un clavier AZERTY = W A S D sur un QWERTY ; les flèches aussi) -> direction à l'écran
const KEYS = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const SFX_SHOT = new URL('../../../audio/abondance/effets/tourelle-tir.mp3', import.meta.url).href;

const r2 = (v) => Math.round(v * 100) / 100;
const angleTo = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)); // (l'angle `to`, ramené près de `from`)

function defaultRendererFactory(canvas) {
  return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
}

export async function createGame({ container, game = {}, onDrive, onFire, onClientLog, rendererFactory = defaultRendererFactory } = {}) {
  // ----- La carte -----
  const map = generateMap(game.seed ?? 1);
  const terrain = terrainOf(map);

  // ----- Rendu -----
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.style.cursor = 'crosshair';
  canvas.tabIndex = 0; // (le clavier)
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
  const effects = createEffects({ scene, groundY: GROUND_Y });
  preloadSfx([SFX_SHOT]);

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
    mouseDirty = true;
  }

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
  hint.textContent = 'Z Q S D : rouler · Souris : viser · Clic gauche : tirer';
  hint.style.cssText = 'position:absolute;left:50%;bottom:1rem;transform:translateX(-50%);z-index:12;padding:.35rem .8rem;border-radius:999px;background:rgba(10,12,24,.6);color:#eef;font-size:.85rem;pointer-events:none;white-space:nowrap';
  container.append(topLeft, side, hint);

  // ----- Les tourelles (heure du serveur : l'écart avec la mienne, le meilleur des derniers messages) -----
  const offsets = [];
  const syncClock = (serverTime) => {
    if (!Number.isFinite(serverTime)) return;
    offsets.push(serverTime - Date.now());
    if (offsets.length > 40) offsets.shift();
  };
  const clock = () => Date.now() + (offsets.length ? Math.max(...offsets) : 0);
  syncClock(game.serverTime);
  const armies = createArmies({ scene, groundY: GROUND_Y, container, camera, clock, badges: false });
  let armyList = [];
  const shown = new Map(); // id -> { x, z, aim } : ce qui est affiché (la mienne : ma conduite ; les autres : en douceur vers le serveur)
  const mine = () => armyList.find((a) => a.owner === myId) ?? null;

  /** Une nouvelle liste du serveur. La mienne garde la position de ma conduite (le serveur la suit, avec un peu de retard). */
  function setList(list) {
    armyList = list ?? [];
    for (const a of armyList) if (!shown.has(a.id)) shown.set(a.id, { x: a.x, z: a.z, aim: a.aim ?? 0 });
    for (const id of [...shown.keys()]) if (!armyList.some((a) => a.id === id)) shown.delete(id);
    armies.set(armyList, colorOf, false);
  }
  setList(game.armies);

  // L'arc au pied de MA tourelle, et le point où tomberait mon tir
  const ringMat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  const ring = new THREE.Mesh(selRingGeometry(RING_R), ringMat);
  ring.renderOrder = 1;
  ring.visible = false;
  const markMat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  const mark = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 32).rotateX(-Math.PI / 2), markMat);
  mark.renderOrder = 1;
  mark.visible = false;
  scene.add(ring, mark);

  // ----- Clavier : la conduite -----
  const held = new Set();
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
  const onKeyDown = (e) => {
    if (!KEYS[e.code] || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    held.add(e.code);
    e.preventDefault();
  };
  const onKeyUp = (e) => { held.delete(e.code); };
  const onBlur = () => held.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ----- Souris : la visée, le tir -----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const mouse = { x: 0, y: 0, in: false }, aimPoint = new THREE.Vector3();
  let mouseDirty = false, hasAim = false;
  const updateAimPoint = () => {
    if (!mouse.in) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((mouse.x - r.left) / r.width) * 2 - 1, -((mouse.y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    hasAim = !!raycaster.ray.intersectPlane(groundPlane, aimPoint);
  };
  const onMove = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true; mouseDirty = true; };
  let lastShot = 0;
  /** Un tir montré à l'écran : le feu aux deux canons, deux obus, l'explosion à l'impact. */
  const timers = new Set();
  function showShot(id, tx, tz) {
    const p = shown.get(id);
    const muzzles = armies.turretShot(id, tx, tz) ?? (p ? [[p.x, 6, p.z]] : []);
    let flight = 0;
    for (const m of muzzles) {
      effects.muzzleFlash(m[0], m[1], m[2], tx - m[0], tz - m[2], 0.55);
      flight = Math.max(0.12, Math.hypot(tx - m[0], tz - m[2]) / SHOT_SPEED);
      effects.shell(m[0], m[1], m[2], tx, tz, 0, 0.42, flight, true);
    }
    const t = setTimeout(() => { timers.delete(t); if (!document.hidden) effects.fireball(tx, tz, 2.4, 0.3); }, flight * 1000);
    timers.add(t);
    const me = p && id === mine()?.id;
    playSfx(SFX_SHOT, { volume: me ? 0.7 : 0.45 });
  }
  const onDown = (e) => {
    canvas.focus({ preventScroll: true });
    onMove(e);
    if (e.button !== 0) return;
    const t = mine(), s = t && shown.get(t.id);
    if (!s || performance.now() - lastShot < SHOT_COOLDOWN_MS) return;
    lastShot = performance.now();
    const [tx, tz] = shotImpact(map, s.x, s.z, s.aim);
    showShot(t.id, tx, tz); // (tout de suite, ici ; les autres le voient par le serveur)
    onFire?.(r2(s.aim));
  };
  const onLeave = () => { mouse.in = false; };
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('contextmenu', noMenu);

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ----- Boucle : conduite, envois, affichage -----
  let raf = 0, last = performance.now(), sentAt = 0, sent = null;
  const t0 = last;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const s = (now - t0) / 1000;
    ocean.update(s);
    falls.update(s);
    if (mouseDirty) { mouseDirty = false; updateAimPoint(); }
    // Ma tourelle : je la conduis
    const t = mine(), me = t && shown.get(t.id);
    if (me) {
      let mx = 0, mz = 0;
      for (const k of held) { mx += KEYS[k][0]; mz += KEYS[k][1]; }
      [me.x, me.z] = stepTurret(map, me.x, me.z, Math.sign(mx), Math.sign(mz), dt);
      if (hasAim && mouse.in && Math.hypot(aimPoint.x - me.x, aimPoint.z - me.z) > 0.5) me.aim = Math.atan2(aimPoint.x - me.x, aimPoint.z - me.z);
      armies.drive(t.id, me.x, me.z, me.aim, true);
      const changed = !sent || Math.abs(sent.x - me.x) > 0.01 || Math.abs(sent.z - me.z) > 0.01 || Math.abs(Math.atan2(Math.sin(sent.aim - me.aim), Math.cos(sent.aim - me.aim))) > 0.03;
      if (changed && now - sentAt >= SEND_MS) { sentAt = now; sent = { x: r2(me.x), z: r2(me.z), aim: r2(me.aim) }; onDrive?.(sent.x, sent.z, sent.aim); }
      ring.visible = true;
      ringMat.color.set(colorOf(myId));
      ring.position.set(me.x, GROUND_Y + 0.15, me.z);
      ring.rotation.y = (now / 1000) * SEL_RING_SPIN;
      const [ix, iz] = shotImpact(map, me.x, me.z, me.aim);
      mark.visible = mouse.in;
      mark.position.set(ix, GROUND_Y + 0.12, iz);
      markMat.color.set(colorOf(myId));
    } else { ring.visible = false; mark.visible = false; }
    // Les autres : en douceur vers leur position annoncée
    const k = 1 - Math.exp(-dt * 12);
    for (const a of armyList) {
      if (a.owner === myId) continue;
      const o = shown.get(a.id);
      if (!o) continue;
      if (Math.hypot(a.x - o.x, a.z - o.z) > 20) { o.x = a.x; o.z = a.z; } // (trop loin : d'un coup)
      else { o.x += (a.x - o.x) * k; o.z += (a.z - o.z) * k; }
      o.aim = angleTo(o.aim, a.aim ?? o.aim);
      armies.drive(a.id, o.x, o.z, o.aim, false);
    }
    effects.update(dt);
    armies.update(dt, clock(), container.clientWidth, container.clientHeight);
    fullscreen.update?.();
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  let disposed = false;
  return {
    /** La liste des joueurs (à droite) et leurs couleurs. */
    setPlayers({ players, me, hostId, spawns = {} }) {
      myId = me;
      for (const p of players) spawnOf[p.id] = spawns[p.id] ?? 1;
      rosterPanel.update({ list: players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, bot: p.bot ?? null, spawn: spawns[p.id] ?? 1 })), me, hostId });
      armies.set([], colorOf); armies.set(armyList, colorOf, false); // (les couleurs sont connues)
    },
    /** Étape 653 : les tourelles (positions, têtes) annoncées par le serveur. */
    onTurrets(msg) {
      syncClock(msg.serverTime);
      setList(msg.armies);
    },
    /** Un tir (d'un autre joueur : le mien est déjà montré), ou ma position refusée par le serveur. */
    onEvent(msg) {
      if (msg?.type === 'turret_shot' && msg.owner !== myId) showShot(msg.id, msg.tx, msg.tz);
      if (msg?.type === 'turret_fix') {
        const o = shown.get(msg.id);
        if (o) { o.x = msg.x; o.z = msg.z; sent = null; }
      }
    },
    setCountdown() {},
    begin() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const t of timers) clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('contextmenu', noMenu);
      if (gameActions && gameActionsHome) { gameActions.classList.remove('is-docked'); gameActionsHome.append(gameActions); }
      try { volume.dispose?.(); fullscreen.dispose?.(); rosterPanel.dispose?.(); armies.dispose(); effects.dispose(); } catch (err) { console.error(err); }
      island.dispose(); ocean.dispose(); falls.dispose();
      ringMat.dispose(); mark.geometry.dispose(); markMat.dispose(); // (la forme de l'arc est partagée : sel-ring.js)
      renderer.dispose();
      container.classList.remove('dn-void');
      container.replaceChildren();
    },
  };
}
