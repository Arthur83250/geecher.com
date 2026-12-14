// Étape 449 : les BOUCLIERS de Livion posés sur le terrain (étape 602 : sortis de game.js) — les dômes (shield-bubble.js), et ce
// qui se passe d'une image à l'autre : un bouclier qui disparaît hors de l'Obscurité est brisé (il éclate, étape 453) ; les sons
// d'activation, de rupture et de l'Obscurité qui les éteint puis les rallume (étape 456).

import { createShieldBubbles } from '../../../biomes/abondance/shield-bubble.js';

/** play(url, x, z, volume) : un son à cet endroit ; sounds : { on, off, break } (leurs adresses). */
export function createLivionShields({ scene, play, sounds }) {
  const bubbles = createShieldBubbles({ scene });
  let prevShields = new Map(); // (clé -> propriétaire, à l'image précédente)
  let shownShields = new Map(), prevDark = null; // (les boucliers visibles à l'image précédente — pour les sons)
  return {
    /**
     * state : { clé: { owner, … } } (annoncés par le serveur) ; list : [{ key, x, z, r, h, color }] — ceux que je vois ;
     * dark : l'Obscurité ; t, dt (s).
     */
    update(state, list, dark, t, dt) {
      // (étape 455 : pas brisé s'il a seulement changé de cible-clé — la mine qui s'enterre ou se déterre : son propriétaire l'a toujours)
      const owners = new Set(Object.values(state).map((s) => s.owner));
      if (!dark) for (const [key, owner] of prevShields) if (!state[key] && !owners.has(owner)) {
        const s = shownShields.get(key);
        if (s) play(sounds.break, s.x, s.z, 1);
        bubbles.shatter(key);
      }
      // (activé : un nouveau bouclier (pas une mine qui change de clé) ; désactivé / revenu : l'Obscurité)
      const prevOwners = new Set(prevShields.values());
      if (prevDark !== null && dark !== prevDark) for (const s of (dark ? shownShields.values() : list)) play(dark ? sounds.off : sounds.on, s.x, s.z, 0.9);
      else if (prevDark !== null && !dark) for (const s of list) if (!prevShields.has(s.key) && !prevOwners.has(state[s.key]?.owner)) play(sounds.on, s.x, s.z, 0.9);
      prevDark = dark;
      if (!dark) shownShields = new Map(list.map((s) => [s.key, s]));
      prevShields = new Map(Object.entries(state).map(([k, s]) => [k, s.owner]));
      bubbles.sync(list, t, dt);
      bubbles.update(dt);
    },
    dispose() { bubbles.dispose(); },
  };
}
