// Monde physique Rapier : charge le moteur et construit les collisions du niveau.
// Rapier est hébergé sur ton serveur (assets/js/lib/rapier/), le WebAssembly est intégré au fichier.

export const STEP = 1 / 60; // pas de simulation fixe : même comportement quelle que soit la puissance du PC

let rapierPromise = null;

/** Charge et initialise Rapier une seule fois. */
export function loadRapier() {
  rapierPromise ??= (async () => {
    const mod = await import('@dimforge/rapier3d-compat');
    const RAPIER = mod.default?.init ? mod.default : mod;
    await RAPIER.init();
    return RAPIER;
  })().catch((err) => {
    rapierPromise = null; // permet de réessayer à la partie suivante
    throw err;
  });
  return rapierPromise;
}

/** Crée le monde et y ajoute les boîtes de collision du niveau (immobiles). */
export function createWorld(RAPIER, boxes) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 }); // la gravité est gérée par le joueur lui-même
  world.timestep = STEP;
  world.named = new Map(); // les boîtes qui portent un `id` (la porte) peuvent être retirées plus tard
  for (const b of boxes) {
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z));
    if (b.id) world.named.set(b.id, collider);
  }
  world.step(); // construit les structures de recherche (nécessaire avant les premières requêtes)
  return world;
}
