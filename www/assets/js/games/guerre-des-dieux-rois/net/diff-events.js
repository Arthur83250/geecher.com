// Étape 604 : ce qui a CHANGÉ d'un état du serveur au suivant et mérite un effet (avant : mêlé à son application, dans
// game.js) — des soldats ont rejoint une armée, un chantier commence, une exploitation est prête, une salve part. Fonctions
// pures (sauf `seen`, la mémoire des salves déjà dessinées) : le jeu joue ensuite les textes, les sons et les obus.

import { isConvoy } from '../../../biomes/abondance/zones.js';

const kindOf = (a) => a?.kind ?? 'infantry';
const SITE_KINDS = new Set(['exploit', 'tower', 'barracks']);

/** Étape 137 : mes armées renforcées — [{ army, added }] (pas la tourelle, pas un convoi d'ouvriers). */
export function reinforcements(prevArmies, armies, me) {
  if (!prevArmies.length) return [];
  const before = new Map(prevArmies.map((a) => [a.id, a]));
  const out = [];
  for (const a of armies) {
    const p0 = before.get(a.id);
    if (!p0 || a.owner !== me || kindOf(a) === 'turret' || isConvoy(a) || !(a.men > p0.men)) continue;
    out.push({ army: a, added: a.men - p0.men });
  }
  return out;
}

/**
 * Étape 223 : un de mes chantiers commence (exploitation, tour, caserne, ou l'évolution du centre — étape 230) : le premier, ou
 * null. levelUp(ref) : cette amélioration est-elle une évolution du centre.
 */
export function siteStarted(prevBuilds, builds, me, levelUp) {
  const had = new Set(prevBuilds.map((b) => b.id));
  return builds.find((b) => b.owner === me && !had.has(b.id) && (SITE_KINDS.has(b.kind) || (b.kind === 'upgrade' && levelUp(b.ref)))) ?? null;
}

/** Mes exploitations dont le chantier vient de finir (elles sont à moi dans `exploited`) : leurs indices de ressource. */
export function collectsReady(prevBuilds, builds, exploited, me) {
  return prevBuilds.filter((b) => b.kind === 'exploit' && b.owner === me && !builds.some((q) => q.id === b.id) && exploited?.[b.ref] === b.owner).map((b) => b.ref);
}

/**
 * Les nouvelles salves annoncées (canonniers, tourelles) à dessiner : les armées. seen : Map id -> heure de la dernière salve vue
 * (mise à jour ici) ; une salve ancienne (reconnexion), ou sans cible, n'est pas dessinée. now : Date.now().
 */
export function newVolleys(armies, seen, offset, now) {
  const out = [];
  for (const a of armies) {
    if (!a.volleyAt || seen.get(a.id) === a.volleyAt) continue;
    seen.set(a.id, a.volleyAt);
    if (a.volleyAt - offset < now - 1500 || (!a.engaged && !a.volleyTo)) continue;
    out.push(a);
  }
  return out;
}
