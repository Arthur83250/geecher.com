// Statistiques d'une armée (étape 201 : reprises de l'ancien panneau « Armée », supprimé — elles s'affichent dans « Unité / bâtiment »).

import { ARMY_TYPES, ARMY_SPEED_BOOST, ARMY_MAX_MEN, meleeDps, armyRange, turretDamage, TURRET_SHOT_S, isArcher, TURRET_MAX_LEVEL, armyDamageMult, DARK_ARMY, MINE_DAMAGE, ANCIENT } from '../../biomes/abondance/zones.js';

const ICON = { infantry: '⚔️', saboteur: '🎒', archer: '🎯', turret: '💣', troll: '☢️', mine: '🕷️' };
// Améliorations qui concernent une armée (étape 129) : affichées une fois achetées
const ARMY_UPGRADES = [
  { id: 'armySpeed', text: (k) => `👟 Vitesse × ${String(ARMY_SPEED_BOOST[k]).replace('.', ',')}`, for: (k) => !!ARMY_SPEED_BOOST[k] }, // (étape 250 : selon le type)
  { id: 'archerRange', text: '🎯 Portée des canonniers', for: (k) => k === 'archer' },
  { id: 'turretRange', text: '🎯 Portée +10 m', for: (k) => k === 'turret' }, // (étape 468)
  { id: 'pillage', text: '🏴 Détourner', for: (k) => k === 'saboteur', always: true }, // (étape 288 : plus de sabotage)
  { id: 'quake', text: '🌋 Séisme', for: (k) => k === 'troll' },
];
const num = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('fr-FR');
const kindOf = (a) => a?.kind ?? 'infantry';

/** Dégâts par seconde d'une armée (ce que calcule le serveur, ramené à la seconde). */
export function dpsOf(a) {
  return dpsBase(a) * armyDamageMult(a); // (étape 272 : une armée obscure, × 1,25)
}
function dpsBase(a) {
  const k = kindOf(a);
  if (k === 'turret') return turretDamage(a.level ?? 1) / TURRET_SHOT_S;
  if (ARMY_TYPES[k]?.noAttack) return ARMY_TYPES[k].aura ?? 0;
  if (isArcher(a)) return (a.men * ARMY_TYPES.archer.damage) / ARMY_TYPES.archer.cadence;
  return a.men * meleeDps(k);
}

/**
 * Étape 518 : les dégâts d'une unité, un simple nombre (plus de « /s », ni de « (zone) ») — 0 : elle n'en fait pas (le messager).
 * Le géant : ceux de sa capacité passive (son nuage radioactif) ; la tourelle ancienne : une salve ; la mine : son explosion.
 */
export function damageOf(a, eco) {
  const k = kindOf(a);
  if (k === 'mine') return MINE_DAMAGE; // (étape 550 : explosive dès le départ)
  if (k === 'ancient') return ANCIENT.damage;
  return Math.round(dpsOf(a) * 10) / 10;
}
export const fmtDamage = (n) => num(n, 1);

/** Rang d'avancement d'une sorte d'armée (le niveau du centre qui la débloque) : la plus avancée d'une sélection s'affiche. */
export const armyRank = (a) => (ARMY_TYPES[kindOf(a)]?.minLevel ?? 1);

/**
 * Les lignes de statistiques d'une armée : soldats (ou niveau de la tourelle), dégâts, portée, améliorations.
 * pending : soldats en formation pour elle ; eco : l'économie de son propriétaire.
 */
export function armyLines(a, eco, pending = 0) {
  const k = kindOf(a), type = ARMY_TYPES[k] ?? {};
  const out = [];
  if (k === 'mine') { // (étape 234 : la mine d'exploration — repérage, et explosion une fois enterrée)
    // (étape 438 : rien sous ses PV — sauf, avec « Mine explosive », ses dégâts)
    out.push(`💥 Dégâts : ${MINE_DAMAGE} (explosion)`); // (étape 550 : dès le départ)
    return out;
  }
  if (k === 'ancient') return [`💥 Dégâts : ${ANCIENT.damage} par salve (zone de ${ANCIENT.radius} m)`]; // (étape 462 : la tourelle ancienne)
  if (k === 'turret') out.push(`⬆️ Niveau ${a.level ?? 1} / ${TURRET_MAX_LEVEL}${pending ? ` (+${pending})` : ''}`);
  else if (type.recruit || k === 'infantry') out.push(`👥 Soldats : ${a.men} / ${ARMY_MAX_MEN}${pending ? ` (+${pending})` : ''}`);
  out.push(`💥 Dégâts : ${type.noAttack ? `${num(dpsOf(a))}/s (zone)` : `${num(dpsOf(a), 1)}/s`}`);
  if (k === 'troll') return out; // (étape 432 : le géant — seulement ses dégâts sous ses PV)
  out.push(`🎯 Portée : ${num(armyRange(a, eco))} m`);
  for (const u of ARMY_UPGRADES) if (u.for(k) && (u.always || (eco?.upgrades ?? []).includes(u.id))) out.push(typeof u.text === 'function' ? u.text(k) : u.text);
  if (a?.dark) out.push(`🌑 Obscure : PV × ${String(DARK_ARMY.hp).replace('.', ',')}, dégâts × ${String(DARK_ARMY.damage).replace('.', ',')}, vitesse × ${String(DARK_ARMY.speed).replace('.', ',')}`, '🛡️ Insensible aux météorites et au tonnerre, voit à travers l\'éclipse'); // (étape 272)
  return out;
}

export const armyIcon = (a) => ICON[kindOf(a)] ?? '⚔️';
