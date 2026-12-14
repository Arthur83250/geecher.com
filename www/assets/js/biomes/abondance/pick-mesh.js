// Sélection précise (étape 213) : après le test grossier en boîte, le rayon doit toucher un vrai maillage visible de l'asset
// (pas l'air autour) — ainsi un clic à côté d'un bâtiment ou d'une armée ne la sélectionne plus.
const _hits = [];

const shown = (o, root) => { for (let q = o; q; q = q.parent) { if (!q.visible) return false; if (q === root) return true; } return true; };

/** Distance du premier maillage visible de `root` touché par le rayon, ou Infinity. */
export function meshHitDistance(raycaster, root) {
  _hits.length = 0;
  raycaster.intersectObject(root, true, _hits);
  for (const h of _hits) if (h.object.isMesh && !h.object.userData.noPick && shown(h.object, root)) return h.distance;
  return Infinity;
}
