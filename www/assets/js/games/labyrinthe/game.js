// Scène 3D du jeu : rendu, lumières, niveau, caméra à la première personne, affichage tête haute.
// Étape 5 : physique Rapier (murs, sol, saut) et caméra animée. Un seul joueur (le tien) :
// les autres joueurs arrivent à l'étape 6.

import * as THREE from 'three';
import { buildLevel, MAZE_SEED } from './level.js';
import { createObjectives } from './objectives.js';
import { FirstPersonControls } from './controls.js';
import { loadRapier, createWorld, STEP } from './physics.js';
import { PlayerBody, EYE_HEIGHT } from './player.js';
import { CameraRig, RIG } from './camera-rig.js';
import { RemotePlayers } from './remote-players.js';
import { createRosterPanel } from '../shared/roster-panel.js';

const BACKGROUND = 0x05070d;
const MAX_STEPS_PER_FRAME = 5; // au-delà, on abandonne le retard plutôt que de s'enliser
const AMBIENT_INTENSITY = 0.9; // lumière d'ambiance (partout)
const LAMP_INTENSITY = 6; // lampe frontale qui suit la caméra : baisse cette valeur pour assombrir
const LAMP_DISTANCE = 20; // portée de la lampe (m)
const SEND_INTERVAL_MS = 50; // 20 envois de position par seconde
const SEND_IDLE_MS = 500; // à l'arrêt, un envoi toutes les 0,5 s suffit

/** Icône de clé (SVG tracé à la main, couleur de la clé du jeu). */
function makeKeyIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('class', 'game-key-icon');
  svg.setAttribute('aria-hidden', 'true');
  const ring = document.createElementNS(ns, 'circle');
  ring.setAttribute('cx', '11'); ring.setAttribute('cy', '11'); ring.setAttribute('r', '6');
  const shaft = document.createElementNS(ns, 'path');
  shaft.setAttribute('d', 'M15.5 15.5 L28 28 M22.5 22.5 L26 19 M25.5 26 L29 22.5');
  for (const part of [ring, shaft]) {
    part.setAttribute('fill', 'none'); part.setAttribute('stroke', 'currentColor');
    part.setAttribute('stroke-width', '3'); part.setAttribute('stroke-linecap', 'round');
    svg.append(part);
  }
  return svg;
}

/**
 * @param container        élément HTML qui accueillera le canvas et les textes
 * @param spawn            numéro du point de départ (1 à 4)
 * @param seed             graine du labyrinthe (donnée par le serveur : la même pour tous les joueurs)
 * @param rendererFactory  (tests uniquement) remplace la création du WebGLRenderer
 * @param rapierLoader     (tests uniquement) remplace le chargement de Rapier
 * @param onState          appelée ~20 fois par seconde avec { x, y, z, yaw } : ma position, à envoyer au serveur
 */
export async function createGame({ container, spawn = 1, seed = MAZE_SEED, rendererFactory = null, rapierLoader = loadRapier, onState = null }) {
  // ----- Rendu -----
  let renderer;
  try {
    renderer = rendererFactory
      ? rendererFactory()
      : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    throw new Error('WebGL est indisponible sur ce navigateur ou cet appareil');
  }

  // ----- Moteur physique (après le rendu : si WebGL manque, l'échec est immédiat) -----
  let RAPIER;
  try {
    RAPIER = await rapierLoader();
  } catch (err) {
    renderer.dispose?.();
    throw new Error('Le moteur physique n\'a pas pu démarrer (' + (err?.message ?? err) + ')');
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'game-canvas';
  container.append(canvas);

  // ----- Scène, caméra, lumières -----
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.fog = new THREE.Fog(BACKGROUND, 6, 28); // le lointain s'enfonce dans le noir

  const camera = new THREE.PerspectiveCamera(RIG.baseFov, 1, 0.05, 80);
  scene.add(camera);

  scene.add(new THREE.AmbientLight(0xffffff, AMBIENT_INTENSITY));
  const lamp = new THREE.PointLight(0xfff1d6, LAMP_INTENSITY, LAMP_DISTANCE, 2); // lampe frontale qui suit la caméra
  camera.add(lamp);

  // ----- Niveau -----
  const maxAnisotropy = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() ?? 1);
  const level = buildLevel({ seed, maxAnisotropy });
  scene.add(level.group);

  // ----- Physique et visualisation des collisions (touche F3) -----
  const world = createWorld(RAPIER, level.collisionBoxes);
  const start = level.spawnPoint(spawn);
  const player = new PlayerBody(RAPIER, world, start.x, start.z);
  const rig = new CameraRig();
  const objectives = createObjectives(level);
  scene.add(objectives.group);
  const doorCollider = world.named.get('door');
  const remotes = new RemotePlayers(scene);

  const debugBoxes = level.collisionBoxes.filter((b) => b.kind !== 'floor' && b.kind !== 'ceiling');
  const debugGeometry = new THREE.BoxGeometry(1, 1, 1);
  const debugMaterial = new THREE.MeshBasicMaterial({ color: 0x7CFF4D, wireframe: true });
  const debugMesh = new THREE.InstancedMesh(debugGeometry, debugMaterial, debugBoxes.length);
  debugMesh.name = 'debug_colliders';
  debugMesh.frustumCulled = false;
  debugMesh.visible = false;
  const m4 = new THREE.Matrix4();
  debugBoxes.forEach((b, i) => {
    m4.makeScale(b.hx * 2, b.hy * 2, b.hz * 2).setPosition(b.x, b.y, b.z);
    debugMesh.setMatrixAt(i, m4);
  });
  scene.add(debugMesh);
  let debug = false;

  // ----- Textes à l'écran -----
  const overlay = document.createElement('div');
  overlay.className = 'game-overlay';
  const hud = document.createElement('div');
  hud.className = 'game-hud';
  const crosshair = document.createElement('div');
  crosshair.className = 'game-crosshair';
  const rosterPanel = createRosterPanel();
  const roster = rosterPanel.element;

  // Inventaire (à droite, sous la liste des joueurs) : la clé y apparaît quand l'équipe la trouve
  const inventory = document.createElement('div');
  inventory.className = 'game-inventory';
  inventory.hidden = true;
  inventory.append(makeKeyIcon());
  const inventoryLabel = document.createElement('span');
  inventoryLabel.textContent = 'Clé jaune';
  inventory.append(inventoryLabel);

  const side = document.createElement('div');
  side.className = 'game-side';
  side.append(roster, inventory);

  const objectiveText = document.createElement('div');
  objectiveText.className = 'game-objective';
  objectiveText.hidden = true;
  const toast = document.createElement('div');
  toast.className = 'game-toast';
  toast.hidden = true;
  container.append(overlay, hud, crosshair, side, objectiveText, toast);

  let begun = false;
  let countdown = null;
  let rosterSignature = '';

  function showOverlay(title, hint = '') {
    overlay.replaceChildren();
    const main = document.createElement('p');
    main.className = 'game-overlay-title';
    main.textContent = title;
    overlay.append(main);
    if (hint) {
      const sub = document.createElement('p');
      sub.className = 'game-overlay-hint';
      sub.textContent = hint;
      overlay.append(sub);
    }
    overlay.hidden = false;
  }

  function refreshOverlay() {
    if (!begun) {
      showOverlay(countdown === null ? 'Préparation…' : `Départ dans ${countdown}…`);
    } else if (!controls.locked) {
      showOverlay(
        'Clique pour jouer',
        'Z Q S D ou flèches : se déplacer · Maj : courir · Espace : sauter · souris : regarder · Échap : libérer la souris',
      );
    } else {
      overlay.hidden = true;
    }
    crosshair.hidden = !(begun && controls.locked);
    refreshObjective();
  }

  // ----- Objectif : trouver la clé, puis rejoindre la porte -----
  const progress = { keyBy: null, doorOpen: false };
  let roster_ = { list: [], me: null };
  let toastTimer = null;

  function refreshObjective() {
    objectiveText.hidden = !begun;
    objectiveText.textContent = progress.doorOpen
      ? 'La porte est ouverte : sors !'
      : progress.keyBy ? 'Rejoins la porte de sortie' : 'Trouve la clé jaune';
    objectiveText.classList.toggle('done', progress.doorOpen);
  }

  function showToast(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
  }

  const who = (id) => roster_.list.find((p) => p.id === id)?.name ?? 'Un joueur';

  /** Met à jour l'état du jeu. announce = vrai : événement en direct (animation + message). */
  function applyProgress(next, announce) {
    if (next.keyBy && !progress.keyBy) {
      progress.keyBy = next.keyBy;
      objectives.takeKey();
      inventory.hidden = false;
      if (announce) showToast(next.keyBy === roster_.me ? 'Tu as trouvé la clé !' : `${who(next.keyBy)} a trouvé la clé !`);
    }
    if (next.doorOpen && !progress.doorOpen) {
      progress.doorOpen = true;
      if (doorCollider) world.removeCollider(doorCollider, true); // on peut passer
      objectives.openDoor(announce);
      if (announce) showToast('La porte de sortie est déverrouillée !');
    }
    refreshObjective();
  }

  // ----- Contrôles -----
  const controls = new FirstPersonControls({
    domElement: canvas,
    onLockChange: () => refreshOverlay(),
  });
  controls.setLook(start.yaw);
  refreshOverlay();

  const onKeyDown = (event) => {
    if (event.code !== 'F3') return;
    event.preventDefault(); // F3 ouvre sinon la recherche du navigateur
    debug = !debug;
    debugMesh.visible = debug;
    hudDirty = true;
  };
  window.addEventListener('keydown', onKeyDown);

  // ----- Taille -----
  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  resize();
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(container);
  window.addEventListener('resize', resize);

  // ----- Boucle de rendu : physique à pas fixe (60 Hz), rendu interpolé -----
  let lastTime = null;
  let accumulator = 0;
  let frames = 0;
  let fpsSince = 0;
  let fps = 0;
  let hudDirty = true;
  const pos = { x: 0, y: 0, z: 0 };
  const render = { jumped: false, landImpact: 0 };

  function frame(time) {
    if (lastTime === null) fpsSince = time;
    const dt = lastTime === null ? 0 : Math.min(0.05, (time - lastTime) / 1000);
    lastTime = time;

    // Physique
    const input = controls.sampleInput();
    accumulator += dt;
    let steps = 0;
    render.jumped = false;
    render.landImpact = 0;
    while (accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
      const events = player.step(STEP, input);
      input.jump = false; // le saut n'est donné qu'au premier pas
      render.jumped ||= events.jumped;
      render.landImpact = Math.max(render.landImpact, events.landImpact);
      accumulator -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
    if (steps > 0) controls.clearJump();

    // Caméra
    player.renderPosition(accumulator / STEP, pos);
    const yaw = controls.yaw;
    const strafeVelocity = player.vel.x * Math.cos(yaw) - player.vel.z * Math.sin(yaw);
    rig.update(dt, {
      speed: player.speed,
      grounded: player.grounded,
      vy: player.vel.y,
      strafeVelocity,
      jumped: render.jumped,
      landImpact: render.landImpact,
    });
    camera.position.set(
      pos.x + Math.cos(yaw) * rig.right,
      pos.y + EYE_HEIGHT + rig.up,
      pos.z - Math.sin(yaw) * rig.right,
    );
    camera.rotation.set(controls.pitch + rig.pitch, yaw, rig.roll, 'YXZ');
    if (Math.abs(camera.fov - rig.fov) > 0.01) {
      camera.fov = rig.fov;
      camera.updateProjectionMatrix();
    }
    remotes.update(time);
    objectives.update(time / 1000, dt);
    renderer.render(scene, camera);

    frames++;
    if (time - fpsSince >= 500) {
      fps = Math.round((frames * 1000) / (time - fpsSince));
      frames = 0;
      fpsSince = time;
      hudDirty = true;
    }
    if (hudDirty) {
      hudDirty = false;
      let text = `${fps} FPS · x ${player.pos.x.toFixed(1)} · z ${player.pos.z.toFixed(1)}`;
      if (debug) {
        text += ` · ${player.grounded ? 'au sol' : 'en l\'air'} · v ${player.speed.toFixed(1)} m/s · vy ${player.vel.y.toFixed(1)}`;
        text += ` · graine ${seed} · clé ${progress.keyBy ? 'prise' : Math.hypot(player.pos.x - level.key.x, player.pos.z - level.key.z).toFixed(1) + ' m'}`;
      }
      hud.textContent = text;
    }
  }

  // Envoi de ma position : par minuteur et non dans la boucle de rendu, car le navigateur arrête
  // le rendu d'un onglet masqué alors que les autres joueurs doivent continuer à me voir.
  let lastSent = -Infinity;
  let sent = { x: 1e9, y: 0, z: 0, yaw: 0 };
  function sendState() {
    const now = performance.now();
    const p = player.pos;
    const yaw = controls.yaw;
    const moved = Math.abs(p.x - sent.x) + Math.abs(p.y - sent.y) + Math.abs(p.z - sent.z) + Math.abs(yaw - sent.yaw);
    if (moved < 0.005 && now - lastSent < SEND_IDLE_MS) return;
    sent = { x: p.x, y: p.y, z: p.z, yaw };
    lastSent = now;
    onState({ x: p.x, y: p.y, z: p.z, yaw });
  }
  const sendTimer = onState ? setInterval(sendState, SEND_INTERVAL_MS) : null;

  camera.position.set(start.x, EYE_HEIGHT, start.z);
  camera.rotation.set(0, start.yaw, 0, 'YXZ');
  renderer.setAnimationLoop(frame);

  // ----- API -----
  return {
    /** Affiche le compte à rebours (en secondes) : les déplacements sont bloqués. */
    setCountdown(seconds) {
      if (begun || seconds === countdown) return;
      countdown = seconds;
      refreshOverlay();
    },

    /** Autorise les déplacements (fin du compte à rebours). */
    begin() {
      if (begun) return;
      begun = true;
      controls.enabled = true;
      refreshOverlay();
    },

    /**
     * Liste des joueurs du salon (affichée à droite, et capsules des autres joueurs).
     * players : [{ id, name, connected }], spawns : { id: numéro de départ }.
     */
    setPlayers({ players, me, hostId, spawns = {} }) {
      const list = players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, spawn: spawns[p.id] ?? 1 }));
      const signature = JSON.stringify([list, me, hostId]);
      if (signature === rosterSignature) return;
      rosterSignature = signature;

      remotes.setRoster(list, me);
      roster_ = { list, me };
      rosterPanel.update({ list, me, hostId });
    },

    /** État de la partie à l'arrivée ou à la reconnexion : { keyBy, doorOpen }. Sans annonce. */
    setProgress(state = {}) {
      applyProgress({ keyBy: state.keyBy ?? null, doorOpen: !!state.doorOpen }, false);
    },

    /** Événement en direct du serveur : { type: 'key_taken' | 'door_open', playerId }. */
    onEvent(msg) {
      if (msg.type === 'key_taken') applyProgress({ keyBy: msg.playerId }, true);
      else if (msg.type === 'door_open') applyProgress({ keyBy: progress.keyBy, doorOpen: true }, true);
    },

    /** Positions des autres joueurs (message `snapshot` du serveur). */
    applySnapshot(msg, receivedAt = performance.now()) {
      remotes.applySnapshot(msg, receivedAt);
    },

    dispose() {
      renderer.setAnimationLoop(null);
      clearInterval(sendTimer);
      remotes.dispose();
      clearTimeout(toastTimer);
      objectives.dispose();
      side.remove();
      objectiveText.remove();
      toast.remove();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      controls.dispose();
      player.dispose();
      debugGeometry.dispose();
      debugMaterial.dispose();
      debugMesh.dispose();
      level.dispose();
      renderer.dispose();
      canvas.remove();
      overlay.remove();
      hud.remove();
      crosshair.remove();
    },
  };
}
