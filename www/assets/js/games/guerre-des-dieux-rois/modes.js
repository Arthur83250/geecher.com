// Étape 597 : les MODES DE VISÉE — réparation, pose d'une tour / caserne / centre, d'une mine, foudre radioactive, bouclier, éclair,
// détournement, invisibilité, déflagration… Un seul actif à la fois : en entrer un quitte tous les autres (avant : chaque mode
// appelait à la main la sortie de certains autres — un oubli en laissait deux actifs). Clic droit et Échap : `cancel()` quitte
// le mode actif.
//
// Chaque mode garde son propre état et sa propre sortie (son curseur, ses cercles, son toast) : le gestionnaire ne fait que les
// enchaîner.

/**
 * `canvas` : son curseur est changé à l'entrée d'un mode (`cursor`) ; `onEnter()` : appelé à chaque entrée (fermer le menu…).
 */
export function createModes({ canvas = null, onEnter = () => {} } = {}) {
  const list = new Map(); // nom -> { isActive, exit }
  const activeNames = () => [...list].filter(([, m]) => m.isActive()).map(([n]) => n);
  return {
    /** Déclare un mode : `isActive()` — est-il en cours ? `exit()` — le quitter (sans effet s'il ne l'est pas). */
    register(name, { isActive, exit }) { list.set(name, { isActive, exit }); },
    /** Entre dans le mode `name` : tous les autres sont quittés ; `cursor` : le curseur du canvas (facultatif). */
    enter(name, { cursor = null } = {}) {
      onEnter();
      for (const [n, m] of list) if (n !== name && m.isActive()) m.exit();
      if (cursor && canvas) canvas.style.cursor = cursor;
    },
    /** Quitte le mode actif (clic droit, Échap) ; rend true s'il y en avait un. */
    cancel() {
      const names = activeNames();
      for (const n of names) list.get(n).exit();
      return names.length > 0;
    },
    /** Le nom du mode actif, ou null. */
    active: () => activeNames()[0] ?? null,
  };
}
