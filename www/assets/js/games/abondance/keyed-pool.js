// Étape 599 : la BASE COMMUNE des effets tenus à jour par clé (halos de prospérité, boucliers, zones maudites, dômes obscurs…).
// Chaque image, le jeu donne la liste de ce qu'il faut montrer ([{ key, … }]) : les nouveaux sont créés, ceux qui restent mis à
// jour, ceux qui ne sont plus dans la liste disparaissent — tout de suite, ou après un fondu. Avant : ce cycle était réécrit
// dans chaque module.

/**
 * `create(data)` : l'objet d'un nouvel élément (ses maillages…) ; `update(obj, data, item)` : à chaque sync, pour ceux de la
 * liste ; `destroy(obj)` : il disparaît (retirer de la scène, libérer).
 * `fadeIn` / `fadeOut` (s) : la durée de son apparition et de sa disparition — item.k va de 0 à 1 (0 : aucun fondu, k = 1).
 * Un élément : { key, obj, data, k, alive } (alive : encore dans la liste ; sinon il s'efface).
 */
export function createKeyedPool({ create, update = () => {}, destroy = () => {}, fadeIn = 0, fadeOut = 0 }) {
  const items = new Map(); // clé -> élément
  const drop = (key, it) => { destroy(it.obj); items.delete(key); };
  return {
    /** list : [{ key, … }] — ce qu'il faut montrer ; dt (s) : le pas, pour les fondus. */
    sync(list, dt = 0) {
      const seen = new Set();
      for (const d of list) {
        seen.add(d.key);
        let it = items.get(d.key);
        if (!it) { it = { key: d.key, obj: create(d), data: d, k: fadeIn > 0 ? 0 : 1, alive: true }; items.set(d.key, it); }
        it.alive = true;
        it.data = d;
        it.k = fadeIn > 0 ? Math.min(1, it.k + dt / fadeIn) : 1;
        update(it.obj, d, it);
      }
      for (const [key, it] of items) {
        if (seen.has(key)) continue;
        it.alive = false;
        if (fadeOut > 0) { it.k = Math.max(0, it.k - dt / fadeOut); if (it.k > 0) continue; }
        drop(key, it);
      }
    },
    /** Pour chaque élément encore là (dans la liste, ou en train de s'effacer). */
    each(fn) { for (const it of items.values()) fn(it); },
    get: (key) => items.get(key) ?? null,
    /** Le fait disparaître tout de suite (sans fondu). */
    delete(key) { const it = items.get(key); if (it) drop(key, it); },
    clear() { for (const [key, it] of [...items]) drop(key, it); },
    get size() { return items.size; },
  };
}
