// Étape 449 : le BOUTON DU POUVOIR du Dieu-roi, sous mon portrait (étape 602 : sorti de game.js) — un seul pouvoir actif par
// Dieu-roi : l'Œil de la nuit (Néoptis), la Déflagration (Kleomène), l'Invisibilité (Akhenor), l'Orage (Childéric), la Tourelle
// ancienne (Atlasien) ou le Bouclier (Livion). La barre se remplit pendant la recharge (ou se vide, l'œil ouvert).

import { HERO_ACTIVE_LEVEL } from '../../../biomes/abondance/reglages.js';

/** Les pouvoirs, dans l'ordre où on les cherche (le premier que j'ai est le mien). */
export const HERO_POWERS = ['nightEye', 'blaze', 'invisibility', 'stormStrike', 'ancientTurret', 'shield'];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const needLevel = (name) => `${name} : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.`;

/**
 * perk(name) : ma règle de ce pouvoir (heroPerk), ou rien ; onClick(power, perk) : le bouton est cliqué (pas grisé).
 * update(s) — s : { nowMs, eco, dark, abundant (l'Abondance), lowLevel (centre trop bas), canAct, shieldActive (un de mes boucliers
 * est posé), loop (le tour du cycle — la tourelle, une fois par Abondance) }.
 */
export function createHeroButton({ perk, onClick }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'game-hero-btn';
  el.innerHTML = '<i class="game-hero-btn-fill"></i><span class="game-hero-btn-label">Bouclier</span>';
  el.title = 'Bouclier : il encaisse 3000 dégâts sur une de tes armées ou un de tes bâtiments, dans ta zone d\'influence. Détruit, il se recharge en 3 min.';
  const mine = () => { for (const p of HERO_POWERS) { const r = perk(p); if (r) return [p, r]; } return [null, null]; };
  el.addEventListener('click', (e) => { e.stopPropagation(); if (el.disabled) return; const [p, r] = mine(); if (p) onClick(p, r); });

  /** cls : sa couleur ; k : la barre (0..1) ; active / loading : undefined, l'état n'est pas touché. */
  function show({ cls, disabled, active, loading, k, label, tip }) {
    if (cls) el.classList.add(cls);
    el.disabled = disabled;
    if (active !== undefined) el.classList.toggle('is-active', active);
    if (loading !== undefined) el.classList.toggle('is-loading', loading);
    el.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
    if (el.lastChild.textContent !== label) el.lastChild.textContent = label;
    if (el.title !== tip) el.title = tip;
  }
  // (une recharge simple : la barre se remplit de readyAt - cooldown à readyAt)
  const recharge = (readyAt, nowMs, cooldownMs) => (readyAt > nowMs ? clamp01(1 - (readyAt - nowMs) / cooldownMs) : 0);

  const VIEWS = {
    // Étape 496 : Néoptis — « Œil de la nuit » (pourpre) : pendant l'Obscurité (étape 498) ; ouvert 20 s (la barre se vide), recharge 2 min
    nightEye(eye, { nowMs, eco, dark, lowLevel, canAct }) {
      const until = eco?.eyeUntilLocal ?? 0, open = until > nowMs, readyAt = eco?.eyeReadyLocal ?? 0, loading = !open && readyAt > nowMs;
      return { cls: 'is-eye', disabled: open || loading || lowLevel || !dark || !canAct, active: open, loading,
        k: open ? clamp01((until - nowMs) / eye.durationMs) : loading ? clamp01(1 - (readyAt - nowMs) / (eye.cooldownMs - eye.durationMs)) : 0,
        label: open ? 'Œil ouvert' : 'Œil de la nuit',
        tip: lowLevel ? needLevel('Œil de la nuit') : open ? 'Œil de la nuit : toute la carte t\'est révélée.' : loading ? 'Œil de la nuit : en recharge.' : !dark ? 'Œil de la nuit : seulement pendant l\'Obscurité.'
          : `Œil de la nuit : toute la carte révélée pendant ${eye.durationMs / 1000} s, ennemis compris — sans qu'ils le sachent. Recharge : ${eye.cooldownMs / 60000} min.` };
    },
    // Étape 489 : Kleomène — « Déflagration » (orange) : pendant l'Abondance et le Crépuscule, recharge 3 min
    blaze(blaze, { nowMs, eco, dark, lowLevel, canAct }) {
      const readyAt = eco?.blazeReadyLocal ?? 0, loading = readyAt > nowMs;
      return { cls: 'is-fire', disabled: loading || dark || lowLevel || !canAct, loading, k: recharge(readyAt, nowMs, blaze.cooldownMs), label: 'Déflagration',
        tip: lowLevel ? needLevel('Déflagration') : loading ? 'Déflagration : en recharge.' : dark ? 'Déflagration : pas pendant l\'Obscurité.'
          : `Déflagration : une zone visible de ${blaze.radius * 2} m de diamètre s'embrase pendant ${blaze.durationMs / 1000} s — ${blaze.dps} PV/s aux bâtiments et aux unités ennemis. Recharge : 3 min.` };
    },
    // Étape 480 : Akhenor — « Invisibilité » (violet) : pendant l'Obscurité, recharge 1 min
    invisibility(invis, { nowMs, eco, dark, lowLevel, canAct }) {
      const readyAt = eco?.invisReadyLocal ?? 0, loading = readyAt > nowMs;
      return { cls: 'is-invis', disabled: loading || !dark || lowLevel || !canAct, loading, k: recharge(readyAt, nowMs, invis.cooldownMs), label: 'Invisibilité',
        tip: lowLevel ? needLevel('Invisibilité') : loading ? 'Invisibilité : en recharge.' : !dark ? 'Invisibilité : seulement pendant l\'Obscurité.'
          : 'Invisibilité : une de tes unités, dans ta zone d\'influence, disparaît aux yeux de l\'ennemi jusqu\'à la fin de l\'Obscurité (sauf ses détecteurs). Recharge : 1 min.' };
    },
    // Étapes 474, 476 : Childéric — « Orage » (bleu électrique) : pendant l'Abondance et le Crépuscule (étape 478) ; recharge 3 min (étape 477)
    stormStrike(storm, { nowMs, eco, dark, lowLevel, canAct }) {
      const readyAt = eco?.stormReadyLocal ?? 0, loading = readyAt > nowMs;
      return { cls: 'is-storm', disabled: loading || dark || lowLevel || !canAct, loading, k: recharge(readyAt, nowMs, storm.cooldownMs), label: 'Orage',
        tip: lowLevel ? needLevel('Orage') : loading ? 'Orage : en recharge.' : dark ? 'Orage : pas pendant l\'Obscurité.'
          : `Orage : ${storm.bolts} éclairs tombent au hasard dans ta zone d'influence pendant ${storm.durationMs / 1000} s — ${storm.dmg} dégâts chacun aux unités ennemies. Recharge : 3 min.` };
    },
    // Étape 462 : Atlasien — « Tourelle ancienne » (jaune) : pendant l'Abondance, une fois par Abondance
    ancientTurret(_, { eco, abundant, lowLevel, canAct, loop }) {
      const used = eco?.ancientLoop === loop;
      return { cls: 'is-yellow', disabled: used || !abundant || lowLevel || !canAct, active: false, k: 0, label: used ? 'Tourelle invoquée' : 'Tourelle ancienne',
        tip: lowLevel ? needLevel('Tourelle ancienne') : used ? 'Tourelle ancienne : déjà invoquée pendant cette Abondance.' : !abundant ? 'Tourelle ancienne : seulement pendant l\'Abondance.' : 'Tourelle ancienne : elle apparaît à l\'entrée de ton centre de commandement (une fois par Abondance).' };
    },
    // Étape 449 : Livion — « Bouclier » : grisé pendant l'Obscurité ; le bouclier actif ; la recharge (3 min) qui se remplit
    shield(rule, { nowMs, eco, dark, lowLevel, canAct, shieldActive }) {
      const readyAt = eco?.shieldReadyLocal ?? 0, loading = !shieldActive && readyAt > nowMs;
      return { disabled: dark || shieldActive || loading || lowLevel || !canAct, active: shieldActive && !dark, loading,
        k: loading ? clamp01(1 - (readyAt - nowMs) / rule.cooldownMs) : 0, label: shieldActive && !dark ? 'Bouclier actif' : 'Bouclier',
        tip: lowLevel ? needLevel('Bouclier') : 'Bouclier : il encaisse 3000 dégâts sur une de tes armées ou un de tes bâtiments, dans ta zone d\'influence. Détruit, il se recharge en 3 min.' };
    },
  };

  return {
    element: el,
    /** Mon Dieu-roi a-t-il un pouvoir (le bouton est alors sous mon portrait) ? */
    has: () => !!mine()[0],
    update(s) { const [p, r] = mine(); if (p) show(VIEWS[p](r, s)); },
  };
}
