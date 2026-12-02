// Les objets du jeu dans la scène 3D : la clé jaune et la porte de sortie.
// Pas de lumière ponctuelle (elle traverserait les murs et trahirait leur emplacement) :
// la clé brille par elle-même (matière lumineuse + halo), et les murs la cachent normalement.

import * as THREE from 'three';
import { CELL, WALL_HEIGHT } from './maze.js';

const KEY_COLOR = 0xffc800;
const DOOR_OPEN_SECONDS = 1.4;

/** Halo doux autour de la clé (sprite). Null si le canvas 2D n'est pas disponible. */
function makeHalo() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  canvas.width = canvas.height = 64;
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 220, 90, 0.9)');
  gradient.addColorStop(0.35, 'rgba(255, 190, 40, 0.35)');
  gradient.addColorStop(1, 'rgba(255, 170, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.8, 1.8, 1);
  return sprite;
}

/** La clé : un anneau, une tige et deux dents, en or lumineux. */
function makeKey() {
  const group = new THREE.Group();
  group.name = 'key';
  const material = new THREE.MeshStandardMaterial({
    color: KEY_COLOR, emissive: KEY_COLOR, emissiveIntensity: 0.85, metalness: 0.6, roughness: 0.35,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 10, 24), material);
  ring.position.y = 0.34;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), material);
  shaft.position.y = -0.02;
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.07), material);
  tooth1.position.set(0.1, -0.2, 0);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.07), material);
  tooth2.position.set(0.07, -0.07, 0);
  group.add(ring, shaft, tooth1, tooth2);
  group.scale.setScalar(1.35);

  const halo = makeHalo();
  if (halo) group.add(halo);

  group.userData.dispose = () => {
    for (const mesh of [ring, shaft, tooth1, tooth2]) mesh.geometry.dispose();
    material.dispose();
    if (halo) { halo.material.map?.dispose(); halo.material.dispose(); }
  };
  return group;
}

/**
 * La porte : cadre doré + panneau d'acier. Fermée, un voyant rouge brille ;
 * ouverte, le voyant passe au vert et le panneau remonte dans le plafond.
 * Le local +z de la porte pointe vers l'EXTÉRIEUR du labyrinthe.
 */
function makeDoor(door) {
  const group = new THREE.Group();
  group.name = 'exit_door';
  group.position.set(door.x, 0, door.z);
  group.rotation.y = Math.atan2(door.normal.x, door.normal.z);

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9a400, emissive: 0x4a3400, metalness: 0.5, roughness: 0.45,
  });
  const slabMaterial = new THREE.MeshStandardMaterial({ color: 0x2b303b, metalness: 0.7, roughness: 0.5 });
  const lightMaterial = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2a1a, emissiveIntensity: 1.6 });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xd8ecff, fog: false });

  const geometries = [];
  const mesh = (geometry, material, x, y, z) => {
    geometries.push(geometry);
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  const half = CELL / 2;
  mesh(new THREE.BoxGeometry(0.2, WALL_HEIGHT, 0.7), frameMaterial, -(half - 0.1), WALL_HEIGHT / 2, 0); // montants
  mesh(new THREE.BoxGeometry(0.2, WALL_HEIGHT, 0.7), frameMaterial, half - 0.1, WALL_HEIGHT / 2, 0);
  mesh(new THREE.BoxGeometry(CELL, 0.2, 0.7), frameMaterial, 0, WALL_HEIGHT - 0.1, 0); // linteau

  const slab = new THREE.Group();
  slab.position.y = 0;
  group.add(slab);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(CELL - 0.4, WALL_HEIGHT - 0.2, 0.4), slabMaterial);
  panel.position.y = (WALL_HEIGHT - 0.2) / 2;
  geometries.push(panel.geometry);
  slab.add(panel);
  // Voyant : une bande lumineuse sur chaque face du panneau
  for (const z of [0.21, -0.21]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(CELL - 1, 0.12, 0.03), lightMaterial);
    strip.position.set(0, 1.45, z);
    geometries.push(strip.geometry);
    slab.add(strip);
  }

  // Derrière la porte : la lumière du jour (visible seulement quand le panneau est levé)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CELL - 0.4, WALL_HEIGHT - 0.2), glowMaterial);
  glow.rotation.y = Math.PI; // face visible depuis l'intérieur
  glow.position.set(0, (WALL_HEIGHT - 0.2) / 2, half - 0.05);
  geometries.push(glow.geometry);
  group.add(glow);

  return {
    group,
    slab,
    lightMaterial,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of [frameMaterial, slabMaterial, lightMaterial, glowMaterial]) m.dispose();
    },
  };
}

export function createObjectives(level) {
  const group = new THREE.Group();
  group.name = 'objectives';

  const key = makeKey();
  const keyBaseY = 1.05;
  key.position.set(level.key.x, keyBaseY, level.key.z);
  group.add(key);
  let keyTaken = false;

  const door = makeDoor(level.door);
  group.add(door.group);
  let doorOpen = false;
  let openProgress = 0; // 0 fermée, 1 ouverte

  return {
    group,
    get keyTaken() { return keyTaken; },
    get doorOpen() { return doorOpen; },
    /** Position de la porte, pour les tests. */
    doorSlab: door.slab,

    takeKey() {
      if (keyTaken) return;
      keyTaken = true;
      group.remove(key);
      key.userData.dispose();
    },

    /** animate = faux : la porte est directement ouverte (reconnexion en cours de partie). */
    openDoor(animate = true) {
      if (doorOpen) return;
      doorOpen = true;
      door.lightMaterial.emissive.setHex(0x1aff6a);
      if (!animate) openProgress = 1;
    },

    /** time : secondes écoulées, dt : durée de l'image. */
    update(time, dt) {
      if (!keyTaken) {
        key.rotation.y = time * 1.6;
        key.position.y = keyBaseY + Math.sin(time * 2) * 0.09;
      }
      if (doorOpen && openProgress < 1) openProgress = Math.min(1, openProgress + dt / DOOR_OPEN_SECONDS);
      const eased = openProgress * openProgress * (3 - 2 * openProgress);
      door.slab.position.y = eased * (WALL_HEIGHT + 0.1);
    },

    dispose() {
      if (!keyTaken) key.userData.dispose();
      door.dispose();
    },
  };
}
