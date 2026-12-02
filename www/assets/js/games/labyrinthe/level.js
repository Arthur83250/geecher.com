// Construit le niveau 3D à partir du labyrinthe généré.
// Convention de noms (la même que pour ton futur fichier Blender) : l'objet des murs s'appelle
// "maze_visual". Les collisions sont décrites par `collisionBoxes` (sol, plafond, murs fusionnés) ;
// avec Blender, elles viendront de l'objet "maze_collision".

import * as THREE from 'three';
import { generateLevel, levelPositions, mergeWallRects, cellToWorld, CELL, WALL_HEIGHT, MAZE_CELLS, WALL } from './maze.js';
import { makeWallTexture, makeFloorTexture } from './textures.js';

export { CELL, WALL_HEIGHT, MAZE_CELLS };
export const MAZE_SEED = 20261008; // graine par défaut (tests) : en partie, c'est le serveur qui tire la graine

/** Construit le niveau d'une graine : même graine = même labyrinthe, clé et porte, chez tous les joueurs. */
export function buildLevel({ seed = MAZE_SEED, maxAnisotropy = 1 } = {}) {
  const maze = generateLevel(seed);
  const positions = levelPositions(maze);
  const { grid, size } = maze;
  const extent = size * CELL;

  // Centre de la case (i) sur un axe : le labyrinthe est centré sur l'origine (0, 0)
  const toWorld = (i) => cellToWorld(size, i);

  const group = new THREE.Group();
  group.name = 'level';

  const wallTexture = makeWallTexture(maxAnisotropy);
  const floorTexture = makeFloorTexture(maxAnisotropy);
  if (floorTexture) floorTexture.repeat.set(size, size);

  // Murs : un seul objet "instancié" pour tous les blocs (un seul appel de dessin)
  let wallCount = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (grid[y][x] === WALL) wallCount++;
  }

  const wallGeometry = new THREE.BoxGeometry(CELL, WALL_HEIGHT, CELL);
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: wallTexture ? 0xffffff : 0x6f7c99,
    map: wallTexture,
    roughness: 0.92,
  });
  const walls = new THREE.InstancedMesh(wallGeometry, wallMaterial, wallCount);
  walls.name = 'maze_visual';

  const matrix = new THREE.Matrix4();
  let index = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x] !== WALL) continue;
      matrix.setPosition(toWorld(x), WALL_HEIGHT / 2, toWorld(y));
      walls.setMatrixAt(index++, matrix);
    }
  }
  walls.instanceMatrix.needsUpdate = true;
  group.add(walls);

  // Sol
  const floorGeometry = new THREE.PlaneGeometry(extent, extent);
  floorGeometry.rotateX(-Math.PI / 2);
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: floorTexture ? 0xffffff : 0x2b3347,
    map: floorTexture,
    roughness: 1,
  });
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.name = 'floor';
  group.add(floor);

  // Plafond (face visible vers le bas), pour que le labyrinthe soit fermé
  const ceilingGeometry = new THREE.PlaneGeometry(extent, extent);
  ceilingGeometry.rotateX(Math.PI / 2);
  const ceilingMaterial = new THREE.MeshStandardMaterial({ color: 0x151a28, roughness: 1 });
  const ceiling = new THREE.Mesh(ceilingGeometry, ceilingMaterial);
  ceiling.position.y = WALL_HEIGHT;
  ceiling.name = 'ceiling';
  group.add(ceiling);

  // Collisions : boîtes { kind, x, y, z (centre), hx, hy, hz (demi-dimensions) } en mètres
  const collisionBoxes = [];
  const margin = 2; // sol et plafond dépassent du labyrinthe : impossible d'en tomber
  collisionBoxes.push({ kind: 'floor', x: 0, y: -0.5, z: 0, hx: extent / 2 + margin, hy: 0.5, hz: extent / 2 + margin });
  collisionBoxes.push({ kind: 'ceiling', x: 0, y: WALL_HEIGHT + 0.5, z: 0, hx: extent / 2 + margin, hy: 0.5, hz: extent / 2 + margin });
  for (const r of mergeWallRects(grid)) {
    const minX = r.x0 * CELL - extent / 2;
    const maxX = r.x1 * CELL - extent / 2;
    const minZ = r.y0 * CELL - extent / 2;
    const maxZ = r.y1 * CELL - extent / 2;
    collisionBoxes.push({
      kind: 'wall',
      x: (minX + maxX) / 2, y: WALL_HEIGHT / 2, z: (minZ + maxZ) / 2,
      hx: (maxX - minX) / 2, hy: WALL_HEIGHT / 2, hz: (maxZ - minZ) / 2,
    });
  }

  // La porte : un panneau mince qui bouche l'ouverture du mur extérieur (retiré quand elle s'ouvre),
  // et une cale invisible derrière, pour qu'on ne puisse pas sortir de la zone une fois la porte ouverte.
  const door = positions.door;
  const alongX = Math.abs(door.normal.x) === 1; // la porte est dans un mur est/ouest
  collisionBoxes.push({
    id: 'door', kind: 'door',
    x: door.x, y: WALL_HEIGHT / 2, z: door.z,
    hx: alongX ? 0.2 : CELL / 2, hy: WALL_HEIGHT / 2, hz: alongX ? CELL / 2 : 0.2,
  });
  collisionBoxes.push({
    kind: 'exit_stop',
    x: door.x + door.normal.x * (CELL / 2 + 0.5), y: WALL_HEIGHT / 2, z: door.z + door.normal.z * (CELL / 2 + 0.5),
    hx: alongX ? 0.5 : CELL / 2 + 0.5, hy: WALL_HEIGHT, hz: alongX ? CELL / 2 + 0.5 : 0.5,
  });

  /** Point de départ n (1 à 4) : position au sol et direction du regard (vers le centre). */
  function spawnPoint(n) {
    const { x, z } = positions.spawns[(n - 1) % 4];
    return { x, z, yaw: Math.atan2(x, z) }; // regard orienté vers (0, 0)
  }

  function dispose() {
    for (const geometry of [wallGeometry, floorGeometry, ceilingGeometry]) geometry.dispose();
    for (const material of [wallMaterial, floorMaterial, ceilingMaterial]) material.dispose();
    wallTexture?.dispose();
    floorTexture?.dispose();
    walls.dispose();
  }

  return { group, maze, positions, key: positions.key, door, spawnPoint, wallCount, collisionBoxes, dispose };
}
