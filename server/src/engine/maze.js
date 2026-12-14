// Génération du niveau : labyrinthe aléatoire, point de départ, clé et porte de sortie.
// Aucune dépendance : la même graine donne exactement le même niveau chez tous les joueurs ET sur
// le serveur. ATTENTION : ce fichier existe en deux exemplaires strictement identiques,
//   www/assets/js/game/maze.js   (navigateur)   et   server/src/maze.mjs   (serveur).
// Si tu en modifies un, copie-le à l'autre endroit (un test vérifie qu'ils sont identiques).

export const CELL = 3; // largeur d'un couloir, en mètres
export const WALL_HEIGHT = 3;
export const MAZE_CELLS = 12; // 12 x 12 couloirs, soit 75 m de côté
export const MAZE_LOOPS = 14; // murs ouverts au hasard pour créer des boucles
export const WALL = 1;
export const DOOR = 2; // la porte de sortie remplace une case du mur extérieur

const KEY_TOP_SHARE = 0.15; // la clé est tirée parmi les 15 % de cases les plus éloignées des départs
const DOOR_TOP_SHARE = 0.3; // la porte, parmi les 30 % d'emplacements les plus éloignés de la clé
const DOOR_MIN_FROM_SPAWN = 5; // la porte n'est jamais à moins de 5 cases (à pied) d'un départ

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Génère un labyrinthe de `cells` x `cells` couloirs.
 * La grille fait (2 * cells + 1) cases de côté : grid[y][x] vaut 1 pour un mur, 0 pour un sol.
 * Algorithme : parcours en profondeur (un seul chemin entre deux points), puis quelques murs
 * sont ouverts au hasard pour créer des boucles.
 */
export function generateMaze({ cells = 10, seed = 1, loops = 12 } = {}) {
  const size = cells * 2 + 1;
  const grid = Array.from({ length: size }, () => new Uint8Array(size).fill(1));
  const rand = mulberry32(seed);

  grid[1][1] = 0;
  const stack = [[1, 1]];
  const steps = [[2, 0], [-2, 0], [0, 2], [0, -2]];

  while (stack.length > 0) {
    const [x, y] = stack[stack.length - 1];
    const options = steps.filter(([dx, dy]) => {
      const nx = x + dx;
      const ny = y + dy;
      return nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && grid[ny][nx] === 1;
    });

    if (options.length === 0) {
      stack.pop();
      continue;
    }

    const [dx, dy] = options[Math.floor(rand() * options.length)];
    grid[y + dy / 2][x + dx / 2] = 0;
    grid[y + dy][x + dx] = 0;
    stack.push([x + dx, y + dy]);
  }

  // Boucles : on ouvre des murs qui séparent deux couloirs (une seule coordonnée paire)
  let opened = 0;
  for (let tries = 0; opened < loops && tries < 2000; tries++) {
    const x = 1 + Math.floor(rand() * (size - 2));
    const y = 1 + Math.floor(rand() * (size - 2));
    if (grid[y][x] === 1 && (x % 2 === 0) !== (y % 2 === 0)) {
      grid[y][x] = 0;
      opened++;
    }
  }

  return { grid, size, cells };
}

/** Case de départ n (1 à 4) : les quatre coins du labyrinthe. */
export function spawnCell(maze, n) {
  const last = maze.size - 2;
  const corners = [[1, 1], [last, 1], [1, last], [last, last]];
  const [x, y] = corners[(n - 1) % 4] ?? corners[0];
  return { x, y };
}

/** Nombre de cases de sol accessibles depuis une case (sert aux tests). */
export function reachableCount(maze, start) {
  const { grid, size } = maze;
  const seen = new Set([start.y * size + start.x]);
  const queue = [start];

  while (queue.length > 0) {
    const { x, y } = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = ny * size + nx;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && grid[ny][nx] === 0 && !seen.has(key)) {
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return seen.size;
}

/**
 * Regroupe les cases de mur en un minimum de rectangles (pour les collisions).
 * Un mur fait de 200 petits blocs collés crée des "arêtes fantômes" entre les blocs et coûte cher ;
 * quelques grands rectangles sont plus précis et plus rapides.
 * Retourne des rectangles { x0, y0, x1, y1 } en cases, x1 et y1 exclus.
 */
export function mergeWallRects(grid) {
  const size = grid.length;
  const used = Array.from({ length: size }, () => new Uint8Array(size));
  const rects = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x] !== 1 || used[y][x]) continue;

      let x1 = x + 1; // on étend vers la droite…
      while (x1 < size && grid[y][x1] === 1 && !used[y][x1]) x1++;

      let y1 = y + 1; // …puis vers le bas tant que la ligne entière est un mur libre
      grow: while (y1 < size) {
        for (let i = x; i < x1; i++) if (grid[y1][i] !== 1 || used[y1][i]) break grow;
        y1++;
      }

      for (let j = y; j < y1; j++) for (let i = x; i < x1; i++) used[j][i] = 1;
      rects.push({ x0: x, y0: y, x1, y1 });
    }
  }
  return rects;
}

// ---------- Niveau complet : labyrinthe + clé + porte ----------

/** Distance à pied (en cases) depuis une case, vers toutes les cases de sol. -1 = inaccessible. */
export function walkDistances(maze, start) {
  const { grid, size } = maze;
  const dist = new Int32Array(size * size).fill(-1);
  dist[start.y * size + start.x] = 0;
  const queue = [start.y * size + start.x];
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head];
    const x = index % size;
    const y = (index - x) / size;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || grid[ny][nx] !== 0) continue;
      const next = ny * size + nx;
      if (dist[next] === -1) {
        dist[next] = dist[index] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/**
 * Niveau complet pour une graine.
 *  - spawns : les 4 coins (départ n = spawns[n - 1])
 *  - key    : { x, y } case de la clé
 *  - door   : { x, y } case de la porte (dans le mur extérieur), `inner` la case de sol devant elle,
 *             `normal` { x, z } direction vers l'extérieur du labyrinthe
 *
 * Règle de la clé : la case de sol qui maximise la distance à pied au départ le plus proche
 * (jamais à vol d'oiseau, donc elle est vraiment "loin" dans les couloirs), tirée au hasard parmi
 * les 15 % de cases les plus éloignées.
 * Règle de la porte : emplacement du mur extérieur dont la case de sol voisine est reliée au reste,
 * pas trop près d'un départ, tiré au hasard parmi les 30 % les plus éloignés de la clé.
 */
export function generateLevel(seed) {
  const maze = generateMaze({ cells: MAZE_CELLS, seed, loops: MAZE_LOOPS });
  const { grid, size } = maze;
  const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0); // flux aléatoire distinct de celui du labyrinthe
  const spawns = [1, 2, 3, 4].map((n) => spawnCell(maze, n));

  // Clé
  const fromSpawns = spawns.map((s) => walkDistances(maze, s));
  const spawnKeys = new Set(spawns.map((s) => s.y * size + s.x));
  const keyCandidates = [];
  for (let index = 0; index < size * size; index++) {
    const x = index % size;
    const y = (index - x) / size;
    if (grid[y][x] !== 0 || spawnKeys.has(index)) continue;
    keyCandidates.push({ x, y, index, d: Math.min(...fromSpawns.map((d) => d[index])) });
  }
  keyCandidates.sort((a, b) => b.d - a.d || a.index - b.index);
  const keyPool = keyCandidates.slice(0, Math.max(1, Math.ceil(keyCandidates.length * KEY_TOP_SHARE)));
  const keyPick = keyPool[Math.floor(rand() * keyPool.length)];
  const key = { x: keyPick.x, y: keyPick.y };

  // Porte
  const fromKey = walkDistances(maze, key);
  const doorCandidates = [];
  const last = size - 1;
  const sides = [];
  for (let i = 1; i < last; i++) {
    sides.push({ x: i, y: 0, nx: 0, ny: -1 }, { x: i, y: last, nx: 0, ny: 1 });
    sides.push({ x: 0, y: i, nx: -1, ny: 0 }, { x: last, y: i, nx: 1, ny: 0 });
  }
  for (const side of sides) {
    const inner = { x: side.x - side.nx, y: side.y - side.ny };
    if (grid[inner.y][inner.x] !== 0) continue;
    const innerIndex = inner.y * size + inner.x;
    if (fromSpawns.some((d) => d[innerIndex] < DOOR_MIN_FROM_SPAWN)) continue;
    doorCandidates.push({ ...side, inner, d: fromKey[innerIndex], index: side.y * size + side.x });
  }
  doorCandidates.sort((a, b) => b.d - a.d || a.index - b.index);
  const doorPool = doorCandidates.slice(0, Math.max(1, Math.ceil(doorCandidates.length * DOOR_TOP_SHARE)));
  const doorPick = doorPool[Math.floor(rand() * doorPool.length)];
  grid[doorPick.y][doorPick.x] = DOOR;

  return {
    seed,
    grid,
    size,
    cells: maze.cells,
    spawns,
    key,
    door: { x: doorPick.x, y: doorPick.y, inner: doorPick.inner, normal: { x: doorPick.nx, z: doorPick.ny } },
  };
}

/** Centre d'une case sur un axe, en mètres : le labyrinthe est centré sur l'origine (0, 0). */
export function cellToWorld(size, i) {
  return (i - size / 2 + 0.5) * CELL;
}

/** Positions utiles du niveau, en mètres : départs, clé et centre de la porte. */
export function levelPositions(level) {
  const at = (cell) => ({ x: cellToWorld(level.size, cell.x), z: cellToWorld(level.size, cell.y) });
  return {
    spawns: level.spawns.map(at),
    key: at(level.key),
    door: { ...at(level.door), normal: level.door.normal },
  };
}
