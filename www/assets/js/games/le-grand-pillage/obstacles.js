// Étape 751 : les OBSTACLES de Tourelle shoot — les monuments neutres de la Guerre des Dieux-Rois (gros rocher, deux fois plus
// petit ; temple ; ruines ; arc de triomphe ; statue de Guerrion ; forêt), posés par le serveur au début de chaque niveau
// (pillage.js : placeObstacles). Un maillage par obstacle ; un obstacle détruit disparaît dans une explosion de pierres.
import * as THREE from 'three';
import { GROUND_Y } from '../../biomes/abondance/island.js';
import { monumentMesh } from '../../biomes/abondance/decor.js';
import { boulderMesh } from '../../biomes/abondance/boulders.js';
import { forestMesh } from '../../biomes/abondance/resources.js';
import { makeBlob } from '../../biomes/abondance/building-blobs.js';

const ROCK_SCALE = 0.5; // (le gros rocher de la Guerre, réduit de moitié)

/** Le maillage d'un obstacle { id, kind, x, z, r, yaw }. */
function meshOf(o) {
  let mesh;
  if (o.kind === 'rock') { mesh = boulderMesh(o.id * 97 + 13, GROUND_Y, ROCK_SCALE); mesh.rotation.y = o.yaw ?? 0; }
  else if (o.kind === 'forest') { mesh = forestMesh(); mesh.position.y = GROUND_Y; mesh.rotation.y = o.yaw ?? 0; mesh.add(makeBlob(o.r * 1.25)); }
  else { mesh = monumentMesh(o.kind, 0, 0, o.yaw ?? 0); mesh.add(makeBlob(o.r * 1.3)); }
  mesh.position.x = o.x; mesh.position.z = o.z;
  mesh.name = `obstacle-${o.kind}`;
  return mesh;
}

/**
 * Crée les obstacles dans `scene`. Rend { set(list) — la liste du serveur (ceux qui n'y sont plus disparaissent, sans effet) ;
 * destroy(id) → l'obstacle détruit { x, z, r, kind } (son maillage retiré), ou null ; dispose() }.
 */
export function createObstacles(scene) {
  const group = new THREE.Group();
  group.name = 'obstacles';
  scene.add(group);
  const items = new Map(); // id -> { o, mesh }
  const key = (o) => `${o.id}:${o.kind}:${o.x}:${o.z}`; // (un nouveau niveau réutilise les mêmes id)
  const remove = (id) => {
    const it = items.get(id);
    if (!it) return null;
    group.remove(it.mesh);
    it.mesh.geometry.dispose(); // (son ombre : une géométrie partagée — gardée)
    items.delete(id);
    return it.o;
  };
  return {
    group,
    set(list = []) {
      const want = new Map(list.filter((o) => o.hp > 0).map((o) => [o.id, o]));
      for (const [id, it] of [...items]) if (!want.has(id) || it.k !== key(want.get(id))) remove(id);
      for (const [id, o] of want) {
        if (items.has(id)) continue;
        const mesh = meshOf(o);
        group.add(mesh);
        items.set(id, { o, k: key(o), mesh });
      }
    },
    destroy: (id) => remove(id),
    dispose() { for (const id of [...items.keys()]) remove(id); scene.remove(group); },
  };
}
