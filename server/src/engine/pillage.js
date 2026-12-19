// Le Grand Pillage (étape 652) : les règles de la partie. Une carte générée (map-gen.js, à partir d'une graine tirée au
// lancement) et, pour chaque joueur, une TOURELLE MOBILE (étape 653) qu'il pilote au clavier (Z Q S D), dont il oriente la tête à
// la souris, et qui tire au clic gauche. Étape 655 : le tir part droit devant les canons (l'orientation de la tête), à portée, et
// la tourelle doit ensuite recharger (RELOAD_MS). Pas de phases (toujours le jour), pas d'économie, pas d'IA dans le salon (le jeu
// aura ses propres niveaux, avec leurs adversaires).
//
// Étape 654 : l'île est deux fois plus petite (rayon ~71 m), toute en herbe : ni lacs, ni rivières, ni plateaux. La tourelle a de
// l'INERTIE : elle accélère, et glisse encore un peu quand on lâche les touches ; sa tête tourne en douceur (un ressort amorti).
//
// La conduite : le navigateur du joueur déplace sa tourelle tout de suite (aucune attente) avec les règles ci-dessous
// (`stepTurret`, `turnHead`), et envoie sa position ~10 fois par seconde ; le serveur la VÉRIFIE (vitesse possible, terre ferme)
// avant de l'accepter et de la transmettre aux autres — sinon il renvoie au joueur la dernière position valable.
//
// Étape 656 : les caractéristiques de la tourelle ont des NIVEAUX (1 à STAT_MAX_LEVEL = 50 : la marge de progression des
// niveaux de jeu), chacun avec sa valeur réelle (TURRET_STATS : base au niveau 1, pas par niveau ; plafonnée au niveau 50). Le
// joueur règle aussi la DISTANCE du tir (touche F), entre SHOT_MIN et la portée : le tir tombe sur le cercle de visée.
//
// Étape 658 : la MISE EN PLACE d'un niveau. START_ZONE_COUNT (5) zones de départ, réparties régulièrement au bord de l'île : une
// par joueur (donc 5 joueurs au plus), à sa couleur ; sa tourelle y apparaît au début de chaque niveau, et aucun ennemi ne pourra
// y apparaître (inStartZone). Chaque niveau commence par un DÉCOMPTE (LEVEL_COUNTDOWN_MS) : on ne peut ni rouler ni tirer avant
// `levelAt` (le serveur refuse) ; c'est le moment où les ennemis seront placés.
//
// Étape 659 : le NIVEAU 1 — des MINES (l'araignée mécanique de la Guerre), placées au hasard pendant le décompte (hors des zones
// de départ), qui courent ensuite d'un point au hasard à l'autre (deux fois plus vite que la tourelle). Une mine qui touche une
// tourelle explose (MINE.damage) ; un tir abîme les mines dans son souffle (SHOT_BLAST) des dégâts de la tourelle. Deux nouvelles
// caractéristiques : les PV de la tourelle et ses dégâts. Une mine se déplace en ligne droite ({ x, z, path: [[x1, z1]], at,
// speed } : sa position se calcule à toute heure — le serveur n'envoie un trajet qu'à chaque changement de direction).
//
// Étape 660 : le collider des mines épouse leur contour (MINE.radius : l'araignée, pattes comprises) — un tir les touche si son
// souffle (SHOT_BLAST, autour de l'impact) atteint ce contour, et elles explosent quand ce contour touche la boule d'une tourelle
// (TURRET_R). Quand plus aucune tourelle n'est debout (seul : la mienne ; à plusieurs : toutes), c'est la FIN DE PARTIE pour
// tous (game.over, message `game_over`) ; tant qu'il en reste une, les autres continuent le niveau.
//
// Étape 661 : pendant le décompte, les ennemis apparaissent UN PAR UN (spawnAt : régulièrement répartis jusqu'à la fin du
// décompte) — le navigateur les fait surgir à cette heure-là.
//
// Étape 662 : le BOOST — une caractéristique de plus (sa réserve, en secondes). Tant que le joueur le tient (Espace, ou un
// appui bref : BOOST_TAP_S au moins), sa tourelle va BOOST_MULT fois plus vite et la réserve se vide ; elle est pleine au début
// de chaque niveau. Des ennemis portent un BONUS DE BOOST (étape 672 : DROP_CHANCE) qu'ils lâchent en mourant ; la tourelle qui passe
// dessus (PICKUP_R) remplit sa réserve. Le serveur tient la réserve (drive : msg.boost) pour vérifier la vitesse.
//
// Étape 663 : le NIVEAU 2 — 10 armées de GUERRIERS (10 soldats chacune, l'armée de la Guerre des Dieux-Rois, à sa vitesse avec
// l'amélioration « Augmentation vitesse des armées ») et 10 mines. Les guerriers suivent la tourelle la plus proche et la frappent
// au contact (WARRIOR) ; un tir abîme l'armée (ses PV : WARRIOR.hp par soldat — elle perd ses soldats un à un). Un niveau est
// gagné quand tous ses ennemis sont détruits : (étape 671 : quand l'hôte le décide — nextLevel) le suivant commence (les tourelles détruites
// reviennent, toutes repartent de leur zone de départ) ; après le dernier, la partie est gagnée (game.over, reason 'victory').
//
// Étape 683 : l'île GRANDIT au fil des niveaux (levelRadius — 30 m au niveau 1, étape 684 : +10 m par niveau) ; le niveau 1 : 5 armées de guerriers, qui
// ne suivent plus les tourelles — elles vont tout droit jusqu'au bord de l'île, puis repartent dans une direction au hasard.
//
// Étape 664 : une armée de guerriers a 1 PV par soldat (10 soldats : 10 PV) ; mines et armées classiques (pas obscures).
// « Réessayer » après la fin de partie (retry : niveau 1, caractéristiques de départ) ; la console F4 : « niveau N » (gotoLevel —
// les ennemis encore sur le terrain sont détruits, les tourelles replacées dans leur zone de départ).
// Ce fichier est partagé avec le navigateur (copie : www/assets/js/engine/pillage.js).

import { generateMap, walkableAt, onIsland, findPath } from '../biomes/abondance/map-gen.js';
import { armyPosAt, armySpeedOf, squareSide, squareSlots, SQUARE_SCALE } from '../biomes/abondance/zones.js';
import { randomInt } from './rand.js';

const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
/** La carte du Grand Pillage (étape 654) : une île de ~140 m, sans eau ni hauteurs. */
export const MAP_OPTIONS = Object.freeze({ radius: 75, water: false, plateaus: false, circle: true, organic: 0.1 }); // (étape 792 : plus un cercle parfait — un peu plus grande, ondulée, avec des avancées de terre) // (étape 667 : un cercle parfait ; étape 668 : de 110 m de diamètre)
/**
 * Les caractéristiques de la tourelle (étape 656), par niveau : valeur = base + pas × (niveau − 1), le niveau allant de 1 à
 * STAT_MAX_LEVEL (le plafond : au-delà, rien ne change). Au niveau 1 : des chiffres ronds.
 */
export const STAT_MAX_LEVEL = 150; // (étape 722 : 50 → 100 ; étape 732 : 150 — le tableau d'équilibrage)
// (étape 732 : le tableau d'équilibrage tourelle-shoot-equilibrag.xlsx — les valeurs au niveau 1 et les gains par niveau)
export const TURRET_STATS = Object.freeze({
  range:   Object.freeze({ base: 8,   step: 0.1,    unit: 'm' }),   // portée du tir : 8 m → 22,9 m au niveau 150
  reload:  Object.freeze({ base: 2,   step: -0.01,  unit: 's' }),   // temps de recharge : 2 s → 0,51 s
  speed:   Object.freeze({ base: 4,   step: 0.025,  unit: 'm/s' }), // vitesse de pointe : 4 m/s → 7,73 m/s
  hp:      Object.freeze({ base: 10,  step: 5,      unit: 'PV', max: 200 }), // points de vie : 10, +5 par niveau (étape 752 : le tableau) — au plus 200 (niveau 39)
  damage:  Object.freeze({ base: 10,  step: 1,      unit: 'PV', max: 150 }), // dégâts d'un tir (étape 753 : de nouveau améliorables) : 10 → 159 au niveau 150 — étape 755 : au plus 200 ; étape 765 : 150 (au niveau 141)
  boost:   Object.freeze({ base: 3,   step: 0.1,    unit: 's' }),   // réserve de boost (étape 662 : pas améliorable — 3 s)
});
export const STAT_KEYS = Object.freeze(Object.keys(TURRET_STATS));
/**
 * Étape 669 : les capacités PASSIVES — celles que le joueur augmente lui-même (+1 niveau pour UPGRADE_COST roues crantées, à
 * tout moment) ; le boost est une capacité ACTIVE (sa réserve ne s'augmente pas ici). Chaque ennemi détruit par un tir rapporte
 * GEARS_PER_KILL roues crantées au tireur. La tête tourne à HEAD_SPEED °/s (fixe : ce n'est plus une caractéristique).
 */
export const PASSIVE_STATS = Object.freeze(['range', 'reload', 'speed', 'hp', 'damage']); // (étape 678 : plus d'accélération ni de dégâts ; étape 753 : les dégâts reviennent)
/**
 * Étape 678 : les dégâts d'un tir de tourelle, FIXES (plus une caractéristique) — et tout ennemi a 10 PV (mine, tourelle ennemie,
 * armée de 10 soldats) : un tir le détruit. L'accélération n'est plus une caractéristique : elle fait partie de la vitesse (de
 * l'arrêt à la vitesse de pointe en STARTUP_S, quelle que soit cette vitesse).
 */
export const TURRET_DAMAGE = TURRET_STATS.damage.base; // (étape 753 : les dégâts au niveau 1 — une caractéristique de nouveau)
export const STARTUP_S = 1;
export const UPGRADE_COST = 10;
export const GEARS_PER_KILL = 5; // (étape 759 : partagées, à chaque joueur ; étape 761 : 5 roues par ennemi)
/**
 * Étape 719 : les roues crantées d'un ennemi détruit, par sorte. Étape 758 : tous les ennemis en rapportent autant, quels que
 * soient leurs PV ; un boss, BOSS_GEARS. Étape 759 : PARTAGÉES — chaque joueur les gagne, pas seulement le tireur ; étape 761 : 5 par ennemi
 * (à 1 comme à 5 joueurs, chacun gagne autant).
 */
export const GEARS = Object.freeze({ infantry: GEARS_PER_KILL, saboteur: GEARS_PER_KILL, archer: GEARS_PER_KILL, mine: GEARS_PER_KILL, turret: GEARS_PER_KILL, giant: GEARS_PER_KILL });
export const BOSS_GEARS = 50; // (étape 758 : un boss détruit — à chaque joueur)
export const GEARS_BASE_HP = 10; // (les PV d'une armée de base : 10 soldats d'1 PV)
export function gearsOf(e) {
  if (e?.boss || e?.giant) return BOSS_GEARS; // (étape 738 ; étape 756 : la mine géante ; étape 758 : à chaque joueur)
  if (e?.spawned) return 0; // (étape 756 : les mines pondues par la mine géante — rien)
  return GEARS[e?.kind === 'troll' ? 'giant' : e?.kind] ?? GEARS_PER_KILL; // (étape 758 : 10, quels que soient ses PV)
}
export const HEAD_SPEED = 360;
/** Un niveau valable (entier, entre 1 et le plafond). */
export const clampLevel = (lv) => Math.max(1, Math.min(STAT_MAX_LEVEL, Math.floor(Number.isFinite(lv) ? lv : 1)));
/** La valeur réelle d'une caractéristique à un niveau (plafonnée). */
export const statValue = (key, lv) => {
  const s = TURRET_STATS[key];
  const v = Math.round((s.base + s.step * (clampLevel(lv) - 1)) * 1000) / 1000;
  return Number.isFinite(s.max) ? Math.min(s.max, v) : v; // (étape 752 : un plafond — les PV, 200 au plus)
};
/** Étape 752 : le niveau le plus haut d'une caractéristique — STAT_MAX_LEVEL, ou plus tôt si sa valeur atteint son plafond (`max`). */
export const statMaxLevel = (key) => {
  const s = TURRET_STATS[key];
  if (!s || !Number.isFinite(s.max) || !(s.step > 0)) return STAT_MAX_LEVEL;
  return Math.min(STAT_MAX_LEVEL, 1 + Math.ceil((s.max - s.base) / s.step - 1e-9));
};
/** Les niveaux de départ (tout au niveau 1). */
export const baseLevels = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 1]));
/** Les valeurs utilisées par les règles, pour des niveaux donnés (absents : niveau 1). */
export function turretStats(levels = {}) {
  const v = (k) => statValue(k, levels?.[k] ?? 1);
  const speed = v('speed'), head = (HEAD_SPEED * Math.PI) / 180; // (étape 669 : la tête, fixe — deux fois plus vite qu'au niveau 1 d'avant)
  return {
    range: v('range'), reloadMs: Math.round(v('reload') * 1000), speed, accel: speed / STARTUP_S,
    glide: speed / GLIDE_TIME, headMax: head, headK: HEAD_STIFFNESS * Math.sqrt(head / Math.PI),
    hp: v('hp'), damage: v('damage'), boost: v('boost'), // (étape 753 : les dégâts, améliorables)
  };
}
export const GLIDE_TIME = 0.6;         // s : la glisse depuis la pleine vitesse quand on lâche les touches (le freinage s'y ajuste)
export const HEAD_STIFFNESS = 7;       // la tête : un ressort amorti (pulsation, rad/s) — elle rejoint la visée en ~0,6 s
export const SHOT_MIN = 4;             // m : le tir le plus court (hors du cercle de sélection de la tourelle)
export const START_ZONE_COUNT = 5;     // les zones de départ (et donc les joueurs, au plus)
export const START_ZONE_R = 6;         // m : le rayon d'une zone de départ
export const LEVEL_COUNTDOWN_MS = 5000; // ms : le décompte au début d'un niveau (ni conduite ni tir) — étape 690 : 10 s (5 avant) ; étape 712 : 5 s, et rien sur la carte
/** Étape 712 : après le décompte, les ennemis apparaissent un par un, étalés sur SPAWN_MS (quel que soit le niveau) ; chacun n'agit qu'à son heure. */
export const SPAWN_MS = 20000;
export const SHOT_BLAST = 1;           // m : le souffle d'un tir autour de l'impact (étape 660 : il doit atteindre le contour d'une mine)
export const TURRET_R = 2;             // m : la boule de la tourelle (army-models.js : TURRET_BALL_R 1,94)
/**
 * Étape 725 : la COLLISION entre les tourelles des joueurs — deux boules ne se chevauchent pas (TURRET_GAP : de centre à centre).
 * Chez soi, sa tourelle est repoussée et glisse le long de l'autre (separateTurret) ; le serveur ne refuse une position que si
 * elle s'enfonce de plus de TURRET_GAP_TOL dans une autre en s'en rapprochant (le retard du réseau : pas d'à-coups).
 */
export const TURRET_GAP = 2 * TURRET_R, TURRET_GAP_TOL = 1.5;
/**
 * Étape 659 : la mine — ses PV, ses dégâts (en touchant une tourelle), sa vitesse. Étape 660 : `radius`, son contour (le corps et
 * ses six pattes : ~1,96 m au modèle) ; `touch`, la distance (centre à centre) où elle touche une tourelle.
 */
// Étape 710 : 50 dégâts ; elles POURSUIVENT la tourelle la plus proche (leur route recalculée toutes les `followMs` ms), à la moitié
// de la vitesse des pilleurs (speedMult × PILLAGER.speed) ; une tourelle dans leur zone (`range` : celle des canonniers) — elles
// explosent, toutes les tourelles de la zone touchées (étape 736 : seulement leur cible — un seul joueur touché à la fois).
// Étape 750 : la zone d'une mine classique réduite de moitié (`range` : 5 m) ; une mine obscure garde l'ancienne (`darkRange` : 10 m).
// Étape 757 : plus de zone pour une mine classique — elle explose au CONTACT d'une tourelle (`range` = `touch` : son contour contre la
// boule) ; une mine obscure garde sa zone (`darkRange`).
export const MINE = Object.freeze({ hp: 10, damage: 50, speedMult: 0.5, radius: 2, touch: 2 + TURRET_R, range: 2 + TURRET_R, darkRange: 10, followMs: 300 });
/** Étape 750 : la zone où la mine `m` explose (m). */
export const mineRange = (m) => (m?.dark ? MINE.darkRange : MINE.range);
/** Étape 660 : la distance (de l'impact au centre d'une mine) à laquelle un tir la touche. */
export const MINE_HIT = MINE.radius + SHOT_BLAST;
/** Les niveaux : leurs ennemis. */
// (étape 724 : les niveaux du tableau niveaux.xlsx ; étape 728 : le nouveau tableau ; étape 730 : jusqu'au niveau 14, le tableau ;
// les vagues de tourelles allégées (15 à 18) ; puis les géants (19 à 25) — les armées obscures viendront au niveau 26)
export const LEVELS = Object.freeze([
  Object.freeze({ n: 1, warriors: 30, men: 10 }), // (étape 752 : le tableau d'équilibrage)
  Object.freeze({ n: 2, warriors: 15, pillagers: 15, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 3, warriors: 15, gunners: 15, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 4, warriors: 10, pillagers: 10, gunners: 10, men: 10 }), // (étape 752 : le tableau d'équilibrage)
  Object.freeze({ n: 5, pillagers: 30, men: 10 }), // (étape 752 : le tableau d'équilibrage)
  Object.freeze({ n: 6, pillagers: 20, warriors50: 10, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 7, warriors50: 15, pillagers50: 15, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 8, warriors50: 15, gunners50: 15, mines: 5, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 9, warriors50: 10, pillagers50: 10, gunners50: 10, mines: 10, men: 10 }), // (étape 752 : le tableau d'équilibrage ; étape 780 : revu par Arthur)
  Object.freeze({ n: 10, bossMines: 15, mines: 15, mineBoss: 1, men: 10 }), // (étape 788 : 15 mines au hasard, puis 15 qui suivent, puis Minothor — dans cet ordre) // (étape 781 : Minothor seul — plus de mini-araignées au départ) // (étape 752 : le tableau d'équilibrage ; étape 756 : le boss Mine géante ; étape 758 : seul ; étape 765 : + 30 de ses mini-araignées)
  Object.freeze({ n: 11, warriors50: 10, mines: 10, men: 10 }), // (étape 752 : le tableau d'équilibrage)
  Object.freeze({ n: 12, pillagers50: 10, mines: 15, turrets: 5, men: 10 }),
  Object.freeze({ n: 13, mines: 30, men: 10 }),
  Object.freeze({ n: 14, gunners50: 10, mines: 10, turrets: 5, men: 10 }),
  Object.freeze({ n: 15, mines: 20, turrets: 8, men: 10 }), // (étape 730 : moins de tourelles qu'au tableau — 8 au lieu de 10)
  Object.freeze({ n: 16, warriors: 15, turrets: 10, men: 10 }), // (10 au lieu de 15)
  Object.freeze({ n: 17, mines: 10, turrets: 12, men: 10 }), // (12 au lieu de 20)
  Object.freeze({ n: 18, pillagers50: 10, turrets: 15, men: 10 }), // (15 au lieu de 30, et des pilleurs qui forcent à bouger)
  Object.freeze({ n: 19, warriors: 20, giants: 1, men: 10 }), // (le premier géant, une respiration)
  Object.freeze({ n: 20, pillagers50: 10, mines: 10, giants: 2, men: 10 }),
  Object.freeze({ n: 21, gunners50: 10, turrets: 8, giants: 1, men: 10 }),
  Object.freeze({ n: 22, mines: 20, giants: 3, men: 10 }),
  Object.freeze({ n: 23, gunners50: 10, turrets: 12, giants: 2, men: 10 }),
  Object.freeze({ n: 24, warriors50: 5, pillagers50: 5, gunners50: 5, mines: 5, turrets: 5, giants: 3, men: 10 }), // (la revue : tous les ennemis à la fois)
  Object.freeze({ n: 25, pillagers50: 10, mines: 5, turrets: 10, giants: 5, men: 10 }), // (5 géants)
  // (étape 736 : à partir du niveau 26, les MÉTÉORITES — `meteors` par période de METEOR.periodMs, une de plus à chaque niveau)
  Object.freeze({ n: 26, warriors50: 10, gunners50: 5, mines: 10, giants: 2, meteors: 1, men: 10 }),
  Object.freeze({ n: 27, pillagers50: 10, turrets: 8, giants: 2, meteors: 2, men: 10 }),
  Object.freeze({ n: 28, gunners50: 10, mines: 20, giants: 3, meteors: 3, men: 10 }),
  Object.freeze({ n: 29, warriors50: 5, pillagers50: 5, gunners50: 5, mines: 10, turrets: 8, giants: 3, meteors: 4, men: 10 }),
  Object.freeze({ n: 30, pillagers50: 10, mines: 10, turrets: 10, giants: 5, meteors: 5, men: 10 }),
  // (étape 737 : à partir du niveau 31, les ARMÉES OBSCURES — `darkWarriors`, `darkMines`… (DARK) —, d'abord quelques-unes parmi
  // les autres, puis de plus en plus, jusqu'au niveau 49 tout obscur ; toujours une météorite de plus par niveau ; le niveau 50,
  // le boss final, viendra plus tard)
  Object.freeze({ n: 31, warriors50: 10, pillagers50: 5, darkWarriors: 5, mines: 10, giants: 2, meteors: 6, men: 10 }),
  Object.freeze({ n: 32, gunners50: 10, turrets: 8, darkPillagers: 5, giants: 2, meteors: 7, men: 10 }),
  Object.freeze({ n: 33, pillagers50: 10, darkGunners: 5, mines: 15, giants: 3, meteors: 8, men: 10 }),
  Object.freeze({ n: 34, warriors50: 5, darkWarriors: 10, turrets: 8, giants: 3, meteors: 9, men: 10 }),
  Object.freeze({ n: 35, gunners50: 10, turrets: 5, darkMines: 10, giants: 3, meteors: 10, men: 10 }),
  Object.freeze({ n: 36, darkPillagers: 10, mines: 10, turrets: 10, giants: 3, meteors: 11, men: 10 }),
  Object.freeze({ n: 37, darkWarriors: 5, darkGunners: 10, mines: 10, giants: 4, meteors: 12, men: 10 }),
  Object.freeze({ n: 38, pillagers50: 10, turrets: 5, darkTurrets: 3, giants: 4, meteors: 13, men: 10 }),
  Object.freeze({ n: 39, gunners50: 5, darkWarriors50: 5, darkMines: 10, giants: 4, meteors: 14, men: 10 }),
  Object.freeze({ n: 40, darkWarriors: 10, mines: 10, turrets: 8, giants: 2, darkGiants: 1, meteors: 15, men: 10 }), // (le premier géant obscur)
  Object.freeze({ n: 41, darkPillagers50: 5, darkGunners: 10, turrets: 8, giants: 3, meteors: 16, men: 10 }),
  Object.freeze({ n: 42, darkMines: 15, darkTurrets: 5, giants: 3, darkGiants: 1, meteors: 17, men: 10 }),
  Object.freeze({ n: 43, pillagers50: 10, darkWarriors50: 5, darkGunners50: 5, giants: 3, darkGiants: 1, meteors: 18, men: 10 }),
  Object.freeze({ n: 44, gunners50: 10, darkMines: 10, darkTurrets: 8, darkGiants: 2, meteors: 19, men: 10 }),
  Object.freeze({ n: 45, darkWarriors50: 10, darkPillagers50: 5, turrets: 10, giants: 2, darkGiants: 2, meteors: 20, men: 10 }),
  Object.freeze({ n: 46, darkGunners50: 10, darkMines: 15, darkTurrets: 5, darkGiants: 2, meteors: 21, men: 10 }),
  Object.freeze({ n: 47, darkPillagers50: 10, mines: 10, darkTurrets: 10, giants: 2, darkGiants: 3, meteors: 22, men: 10 }),
  Object.freeze({ n: 48, darkWarriors50: 5, darkPillagers50: 5, darkGunners50: 5, darkMines: 10, darkTurrets: 8, darkGiants: 3, meteors: 23, men: 10 }),
  Object.freeze({ n: 49, darkPillagers50: 10, darkMines: 10, darkTurrets: 10, darkGiants: 5, meteors: 24, men: 10 }), // (le niveau 25, tout obscur)
  Object.freeze({ n: 50, boss: 1, meteors: 25, men: 10 }), // (étape 738 : le BOSS FINAL — BOSS ; et toujours les météorites)
]);
/**
 * Étape 737 : les ARMÉES OBSCURES (le noir-violet de la Guerre des Dieux-Rois) — n'importe quel ennemi (dans un niveau : la même clé
 * précédée de `dark` : darkWarriors, darkWarriors50, darkMines, darkTurrets, darkGiants…), avec `hp` fois ses PV, `damage` fois
 * ses dégâts et `speed` fois sa vitesse ; il rapporte autant de fois plus de roues crantées que de PV.
 */
export const DARK = Object.freeze({ hp: 2, damage: 2, speed: 1.5, boostEveryMs: 20000, boostMs: 3000 }); // (étape 772 : le boost de la tourelle obscure — étape 773 : de toutes les unités obscures, × BOOST_MULT pendant boostMs toutes les boostEveryMs)
/** Étape 737 : les dégâts d'un ennemi `e` (base : ceux de sa sorte) — doublés s'il est obscur. */
const dmgOf = (e, base) => (e?.dark ? base * DARK.damage : base);
/**
 * Étape 736 : les MÉTÉORITES (comme celles de la Guerre des Dieux-Rois) — `meteors` (le niveau) par `periodMs`, régulièrement
 * espacées (une toutes les periodMs / meteors ms, la première au bout de cet écart après le décompte). Chacune vise une tourelle
 * de joueur au hasard (là où elle est à l'annonce, à `spread` m près) ; sa zone d'impact (`radius` m) est annoncée `warnMs` ms
 * avant (le cercle rouge au sol), la roche tombe pendant les `fallMs` dernières. À l'impact, TOUTES les tourelles qui touchent la
 * zone perdent `damage` PV (comme le séisme : plusieurs joueurs à la fois) ; les ennemis ne sont pas touchés.
 */
// Étape 739 : seules `aimed` météorites par période (periodMs) et par tourelle en jeu visent une tourelle ; les autres tombent au
// hasard sur l'île (la terre ferme) — la pluie s'intensifie, sans s'acharner sur une seule tourelle.
export const METEOR = Object.freeze({ damage: 25, radius: 5, warnMs: 4000, fallMs: 1800, periodMs: 30000, spread: 3, aimed: 2 });
/** Étape 683 : l'île GRANDIT au fil des niveaux — étape 684 : 30 m de rayon au niveau 1, 10 m de plus à chaque niveau. */
export const RADIUS_BASE = MAP_OPTIONS.radius, RADIUS_STEP = 0; // (étape 687 : 5 m de plus par niveau ; étape 698 : finalement la même île à tous les niveaux — 150 m de diamètre)
export const levelRadius = (n) => RADIUS_BASE + RADIUS_STEP * (Math.max(1, Math.floor(n ?? 1)) - 1);
/**
 * Étape 674 : les TOURELLES MOBILES ENNEMIES (dans game.warriors, kind 'turret'). Étape 675 : 10 PV, 50 dégâts par tir ; elles
 * roulent au hasard sur la carte (comme les mines) et tirent sur la tourelle la plus proche dans leur zone d'influence (`range`
 * m ; toujours touchée), une fois par recharge (`reloadMs`) ; à la vitesse d'une tourelle au niveau 1.
 */
// Étape 717 : 50 PV ; aussi lente que la tourelle mécanique de la Guerre des Dieux-Rois, sans amélioration (armySpeedOf('turret')) ;
// elle POURSUIT la tourelle la plus proche (sa route recalculée toutes les `followMs` ms) jusqu'à l'avoir dans sa zone — 1,5 fois
// celle des canonniers (15 m) —, s'arrête et lui tire dessus (50 dégâts, une fois par recharge).
// Étape 764 : elle tire un BOULET DE CANON (toutes les `reloadMs` ms, sur la tourelle la plus proche dans sa zone) qui va tout droit, lentement
// (`ballSpeed` m/s), vers l'endroit où était sa cible — on peut l'esquiver ; il explose sur la première tourelle qu'il touche (`ballR` m :
// son rayon), sinon au bord de la zone (`range` m de son départ).
export const FOE_TURRET = Object.freeze({ hp: 50, damage: 50, range: 30 /* (étape 766 : doublée) */, reloadMs: 2000, speed: armySpeedOf('turret'), followMs: 400, ballSpeed: 8, ballR: 0.6, darkBall: 2, darkRange: 1.75, darkCut: 5 }); // (étape 771 : l'obscure — ses boulets 2 fois plus rapides, sa zone 1,75 fois plus grande) (étape 772 : sa zone, 5 m de moins — 47,5 m ; le boost de vitesse — étape 773 : celui de toutes les unités obscures, DARK)
/** Étape 771 : la zone d'une tourelle ennemie (m) et la vitesse de ses boulets (m/s) — l'obscure : × darkRange (étape 772 : moins darkCut m), × darkBall. */
export const foeRange = (f) => (f?.dark ? FOE_TURRET.range * FOE_TURRET.darkRange - FOE_TURRET.darkCut : FOE_TURRET.range);
export const foeBallSpeed = (f) => FOE_TURRET.ballSpeed * (f?.dark ? FOE_TURRET.darkBall : 1);
/** Étape 673 : les PV d'une tourelle détruite qui revient au début du niveau suivant (les autres gardent les leurs). */
export const RESPAWN_HP = 10;
/**
 * Étape 672 : ce que lâche un ennemi détruit — un seul tirage par ennemi (au début du niveau) : une croix de santé (`heal`, la
 * tourelle qui la ramasse retrouve tous ses PV) à 10 %, sinon un bonus de boost à 50 %, sinon rien.
 */
// Étape 730 : trois bonus de plus, des capacités ACTIVES — l'éclair (1 fois sur 100), le mitraillage (1 sur 50), le bouclier (1 sur
// 25) ; toujours un seul tirage par ennemi, donc un seul bonus au plus (dans cet ordre : les plus rares d'abord).
export const DROP_CHANCE = Object.freeze({ lightning: 0.01, gatling: 0.01, shield: 0.01, heal: 0.05, boost: 0.1 }); // (étape 732 : le tableau d'équilibrage — bien moins de bonus)
/**
 * Étape 730 : les capacités actives ramassées. Le MITRAILLAGE — une jauge (comme le boost, `seconds` pleine) : clic DROIT (étape 756)
 * maintenu, la tourelle tire toutes les `intervalMs` ms sans attendre sa recharge ; chaque tir avant la fin de la recharge vide
 * la jauge d'autant. Le BOUCLIER — un dôme autour de la tourelle, qui absorbe `hp` dégâts avant de se briser. L'ÉCLAIR — tous
 * les ennemis déjà apparus paralysés `ms` ms (ni marche, ni attaque, ni explosion). Bouclier et éclair : des charges (au plus
 * POWER_MAX chacun), lancées par leur touche (usePower).
 */
export const GATLING = Object.freeze({ seconds: 5, intervalMs: 500 }); // (étape 732 : un tir toutes les 0,5 s — 100 ms avant)
export const SHIELD = Object.freeze({ hp: 50 });
export const LIGHTNING = Object.freeze({ ms: 5000 });
export const POWERS = Object.freeze(['shield', 'lightning']);
export const POWER_MAX = 1; // (étape 732 : une seule charge de chaque — 9 avant)
/**
 * Étape 663 : les guerriers — PV par soldat (étape 664 : 1 — une armée de 10 soldats a 10 PV), dégâts d'un coup de l'armée (étape 679 : 25 ; toutes les `cadence` s, au contact), vitesse (celle
 * de la Guerre, avec l'amélioration de vitesse : 1,7 × 1,8 m/s) ; étape 683 : ils vont tout droit d'un bord de l'île à l'autre (line).
 */
/**
 * Étape 684 : les PILLEURS (kind 'saboteur', dans game.warriors) — eux suivent la tourelle la plus proche (leur chemin recalculé
 * toutes les `followMs` ms) et la frappent au contact comme les guerriers (25 toutes les 2 s) ; à la vitesse des pilleurs de la
 * Guerre des Dieux-Rois, sans amélioration (5,1 m/s) ; étape 685 : finalement à la même vitesse que les guerriers (1,7 × 1,8 m/s).
 * Étape 705 : ils ne suivent plus personne — tout droit comme les guerriers et les canonniers, mais deux fois plus vite.
 */
/**
 * Étape 685 : les CANONNIERS (kind 'archer', dans game.warriors) — ils vont tout droit comme les guerriers (même vitesse) ; une
 * tourelle dans leur zone d'influence (`range` m ; étape 686 : 5 m — 15 m avant, comme la Guerre ; étape 687 : 10 m) : ils s'arrêtent, lui font face et tirent
 * (`damage` toutes les `cadence` s, toujours touchée), puis reprennent leur direction quand elle en sort.
 */
export const GUNNER = Object.freeze({ range: 10, damage: 25, cadence: 2, followMs: 400 }); // (étape 726 : ils POURSUIVENT la tourelle la plus proche — leur route recalculée toutes les `followMs` ms)
/** Étape 724 : les armées à 50 PV — 20 soldats de 2,5 PV (la formation carrée de 3 × 3 : 9 bonshommes), mêmes dégâts que les autres. */
export const ARMY50 = Object.freeze({ hp: 50, men: 20 });
/**
 * Étape 723 : les GÉANTS (kind 'troll', le géant irradié de la Guerre, dans game.warriors) — leur zone d'influence fait 1,5 fois
 * celle des tourelles ennemies (22,5 m) ; ils vont tout droit, au hasard, comme les guerriers. Une tourelle de joueur dans leur
 * zone : ils s'arrêtent et déclenchent un SÉISME, tant qu'elle y reste — `dps` dégâts par seconde à toutes les tourelles de la
 * zone (par coups de `tickMs` ms) ; puis ils reprennent leur route. `hp` (pas encore décidé : 200), `radius` (le tir les touche).
 */
export const GIANT = Object.freeze({ range: 22.5, dps: 25, tickMs: 200, hp: 200, radius: 2.5, speed: armySpeedOf('infantry', 2), followMs: 500 }); // (étape 741 : followMs — un géant obscur poursuit les tourelles)
/**
 * Étape 738 : le BOSS FINAL (niveau 50) — un géant obscur `size` fois plus grand (`radius` : le tir le touche), `hp` PV, à la vitesse
 * d'un géant obscur ; il POURSUIT la tourelle la plus proche (sa route recalculée toutes les `followMs` ms). Des tourelles dans sa
 * zone (`range` m) : il s'arrête et son séisme les frappe toutes (`dps`, par coups de GIANT.tickMs). Et toutes les `bolt.everyMs` ms,
 * la FOUDRE RADIOACTIVE sur une tourelle HORS de sa zone (au hasard) : la zone (`bolt.radius` m, là où elle est) annoncée
 * `bolt.warnMs` ms avant, puis frappée pendant `bolt.ms` ms — `bolt.dps` à toutes les tourelles qui la touchent (par coups de
 * `bolt.tickMs`). Il rapporte `gears` roues crantées.
 */
export const BOSS = Object.freeze({
  hp: 1000, size: 4, radius: GIANT.radius * 4, range: 30, dps: 35, speed: GIANT.speed * DARK.speed, followMs: 500, gears: BOSS_GEARS,
  bolt: Object.freeze({ everyMs: 20000, radius: 12.5, warnMs: 2000, ms: 7000, dps: 50, tickMs: 200 }), // (étape 741 : 25 m de diamètre — 15 avant)
});
/**
 * Étape 756 : le boss du niveau 10, la MINE GÉANTE (dans game.mines, `giant: true`) — `radius` m de rayon (10 m de diamètre : le
 * modèle de la mine × `size`), `hp` PV. Elle POURSUIT la tourelle la plus proche (sa route recalculée toutes les `followMs` ms) ;
 * une tourelle dans sa zone (`range` m) : elle s'arrête et explose contre elle — `damage` PV, de nouveau toutes les `cadenceMs` ms
 * tant qu'elle y reste —, sans disparaître ni s'abîmer. Étape 781 : ses capacités — MINOTHOR. Elle rapporte `gears`.
 */
export const MINE_BOSS = Object.freeze({ hp: 1000 /* (étape 774 : 150 avant ; étape 788 : 500 avant) */, radius: 10, size: 5, /* (étape 762 : 20 m de diamètre ; étape 788 : plus aucun dégât au contact) */ speed: armySpeedOf('infantry', 2), followMs: 500, gears: BOSS_GEARS });
/**
 * Étape 781 : MINOTHOR, la mine géante — plus de phases selon ses PV : ses capacités. Étape 784 : UNE SEULE À LA FOIS, tirée AU
 * HASARD (la même peut revenir plusieurs fois d'affilée) — la première au bout de `firstMs`, puis `gapMs` ms après la fin de la
 * précédente :
 *  - la PONTE (`lay`) : `wander` mines qui vont au hasard (tout droit) et `chase` qui suivent les joueurs, posées autour d'elle (à
 *    `ring` m de son bord) — d'abord leur cercle rouge d'apparition pendant `warnMs` ms (comme au début d'un niveau) ;
 *  - l'ONDE DE CHOC (`quake`) : un cercle rouge au sol pendant `warnMs` ms, puis le séisme pendant `ms` ms — `damage` PV toutes les
 *    `tickMs` ms à toutes les tourelles à moins de `range` m de son centre ;
 *  - la CARAPACE (`shell`) : annoncée `warnMs` ms avant, puis pendant `ms` ms les tirs ricochent (aucun dégât) ; étape 788 : en même
 *    temps, une ponte — `wander` au hasard et `chase` qui suivent ;
 *  - le DÉPLACEMENT (`move`) : jamais deux fois de suite — elle file à `speed` m/s (sans attaquer) vers l'endroit le plus loin des
 *    joueurs (parmi `tries` essais, à `minRun`–`maxRun` m d'elle).
 * La RAGE (`rage`) : à `hp` PV ou moins, la pause entre deux capacités `speed` fois plus courte.
 * Étape 788 : plus aucun dégât au contact. Minothor tombé (`chain`) : toutes les mines encore en jeu explosent l'une après l'autre
 * (la première `delayMs` ms après, puis une toutes les `everyMs` ms, de la plus proche de lui à la plus loin) ; la dernière tombée,
 * le niveau est gagné.
 */
export const MINOTHOR = Object.freeze({
  firstMs: 3000, gapMs: 1500,
  lay: Object.freeze({ warnMs: 2000, wander: 3, chase: 2, ring: 4 }),
  quake: Object.freeze({ warnMs: 2000, ms: 5000, tickMs: 1000, range: 22, damage: 8 }),
  shell: Object.freeze({ warnMs: 1000, ms: 9000, wander: 2, chase: 3 }), // (étape 788 : il pond aussi pendant sa carapace)
  move: Object.freeze({ speed: 15, minRun: 20, maxRun: 70, tries: 60 }),
  rage: Object.freeze({ hp: 250, speed: 1.25 }),
  chain: Object.freeze({ delayMs: 600, everyMs: 150 }), // (étape 788 : Minothor tombé — ses mines explosent l'une après l'autre)
});
export const MINOTHOR_ACTS = Object.freeze(['lay', 'quake', 'shell', 'move']);
/**
 * Étape 786 : la DERNIÈRE UNITÉ — quand il ne reste qu'un seul ennemi (les boss non compris) depuis `ms` ms, s'il allait au hasard
 * (guerriers, pilleurs, géants, mines pondues par Minothor), il se met à POURSUIVRE la tourelle la plus proche (`hunt`, sa route
 * recalculée toutes les `followMs` ms) : plus besoin de la pourchasser à travers l'île.
 */
export const LONE = Object.freeze({ ms: 30000, followMs: 500 });
/** Étape 781 : Minothor a-t-il sa carapace à l'heure `now` (les tirs ricochent) ? */
export const shellOn = (m, now) => !!m?.giant && now >= (m.shellFrom ?? Infinity) && now < (m.shellUntil ?? -Infinity);
/** Étape 774 : la version publiée s'arrête là — après ce niveau, la VICTOIRE (les niveaux suivants restent de côté, pour plus tard). */
export const LAST_LEVEL = 10;
export const PILLAGER = Object.freeze({ speed: 4 * armySpeedOf('infantry', 2) }); // (étape 705 : deux fois la vitesse des guerriers — et plus de poursuite ; étape 707 : quatre fois)
export const WARRIOR = Object.freeze({ hp: 1, damage: 25, cadence: 2, speed: armySpeedOf('infantry', 2), edge: 1, minRun: 8 }); // (étape 683 : edge — la marge au bord ; minRun — le plus court trajet voulu) // (étape 679 : damage — 25 par coup, pour l'armée entière, comme une mine)
/** Le rayon (m) d'une armée de `men` soldats (sa formation : le soldat le plus éloigné du centre, et sa carrure — army.js). */
export function armyRadius(men) { // (étape 670 : la formation carrée — n × n bonshommes)
  const n = squareSide(men);
  return (Math.max(1.6, ...squareSlots(n).map(([x, z]) => Math.hypot(x, z))) + 0.6 * SQUARE_SCALE[n - 1]) * UNIT_SCALE; // (étape 701 : à la taille des soldats)
}
/** Étape 701 : les soldats ennemis (guerriers, pilleurs, canonniers) plus grands que dans la Guerre — formation comprise. */
export const UNIT_SCALE = 1.5; // (étape 703 : × 1,5 — × 2 avant)
/** Étape 701 : l'opacité de l'ombre au sol de toutes les unités (tourelles comprises). */
export const SHADOW_OPACITY = 0.1;
export const BOOST_MULT = 3;           // le boost : la vitesse (et l'accélération) × 3 (étape 732 : × 2 avant)
export const BOOST_TAP_S = 0.3;        // s : un appui bref donne au moins ce boost
export const PICKUP_R = 2.6;           // m : une tourelle ramasse un bonus à cette distance (centre à centre)
export const SEND_MS = 100;            // les positions sont transmises au plus 10 fois par seconde
// (Les valeurs au niveau 1.)
export const TURRET_SPEED = statValue('speed', 1);
export const TURRET_ACCEL = TURRET_SPEED / STARTUP_S;
export const HEAD_MAX_SPEED = (HEAD_SPEED * Math.PI) / 180;
export const SHOT_RANGE = statValue('range', 1);
export const RELOAD_MS = statValue('reload', 1) * 1000;
const BASE = turretStats();
const MAPS = new WeakMap(); // partie -> sa carte (gardée hors de l'état envoyé aux joueurs)

const round2 = (v) => Math.round(v * 100) / 100;
/** Le hasard d'une partie (mulberry32 sur game.rs : le même tirage pour la même graine — utile aux tests). */
const rand = (game) => {
  let t = (game.rs = (game.rs + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const pillageMap = (seed, radius = MAP_OPTIONS.radius) => generateMap(seed, { ...MAP_OPTIONS, radius }); // (étape 683 : le rayon du niveau)
const mapOf = (game) => {
  const radius = levelRadius(game.level ?? 1);
  let m = MAPS.get(game);
  if (!m || m.radius !== radius) { m = { radius, map: pillageMap(game.seed, radius) }; MAPS.set(game, m); }
  m.map.obstacles = game.obstacles ?? []; // (étape 751 : les obstacles du niveau — la carte les connaît, comme côté navigateur)
  return m.map;
};

/**
 * Étape 751 : les OBSTACLES — des monuments neutres de la Guerre des Dieux-Rois (gros rocher, réduit de moitié ; temple ; ruines ;
 * statue de Guerrion — une seule par niveau ; forêt — étape 753 : plus d'arc de triomphe), posés au début de chaque niveau (entre OBSTACLE.min et OBSTACLE.max, tirés au
 * hasard), avant les ennemis. Un disque de rayon `r` (m) : personne ne le traverse — les tourelles glissent autour, les armées qui
 * vont tout droit y rebondissent, celles qui poursuivent le contournent ; un tir qui tombe dessus l'abîme (étape 753 : le cercle de
 * visée les traverse, le tir passe par-dessus). OBSTACLE.hp PV : seuls les tirs des
 * joueurs les détruisent.
 */
export const OBSTACLE = Object.freeze({ hp: 10, min: 2, max: 10, gap: 6, startMargin: 10, edge: 8 }); // (étape 753 : de 2 à 10)
export const OBSTACLE_KINDS = Object.freeze({ rock: 2.1, temple: 3, ruins: 5.2, statue: 4, forest: 3.7 }); // (le rayon de chacun, m — étape 753 : plus d'arc de triomphe)
/** Étape 753 : combien d'obstacles d'une sorte un niveau peut avoir au plus (absente : autant qu'on veut) — une seule statue de Guerrion. */
export const OBSTACLE_LIMITS = Object.freeze({ statue: 1 });
/** L'obstacle (encore debout) qui touche le disque de rayon `pad` en (x, z), ou null. */
export const obstacleAt = (map, x, z, pad = 0) => {
  for (const o of map?.obstacles ?? []) if (o.hp > 0 && Math.hypot(x - o.x, z - o.z) < o.r + pad) return o;
  return null;
};
/** Étape 751 : la terre ferme, sans obstacle à moins de `pad` m. */
export const freeAt = (map, x, z, pad = 0) => walkableAt(map, x, z) && !obstacleAt(map, x, z, pad);

/**
 * Un pas de conduite (étape 654 : avec inertie). `s` = { x, z, vx, vz } ; (mx, mz) : la direction voulue à l'écran (mz < 0 =
 * vers le haut ; 0, 0 : aucune touche). La vitesse rejoint la vitesse voulue (accélération limitée ; sans touche, la tourelle
 * glisse jusqu'à l'arrêt) ; elle glisse le long du vide (si le pas est bloqué, chaque axe seul ; l'axe bloqué perd sa vitesse).
 * Rend le nouvel état { x, z, vx, vz }.
 */
export function stepTurret(map, s, mx, mz, dt, st = BASE) {
  const { speed: TOP, accel, glide } = st;
  let { x, z, vx = 0, vz = 0 } = s;
  dt = Math.min(Math.max(dt, 0), 0.25);
  if (!dt) return { x, z, vx, vz };
  const len = Math.hypot(mx, mz);
  const wx = len ? (mx / len) * TOP : 0, wz = len ? (mz / len) * TOP : 0;
  const dx = wx - vx, dz = wz - vz, dv = Math.hypot(dx, dz), lim = (len ? accel : glide) * dt;
  if (dv <= lim) { vx = wx; vz = wz; } else { vx += (dx / dv) * lim; vz += (dz / dv) * lim; }
  const sp = Math.hypot(vx, vz);
  if (sp > TOP) { // (étape 662 : au-dessus de la vitesse de pointe — après un boost — elle ralentit en douceur)
    const prev = Math.hypot(s.vx ?? 0, s.vz ?? 0), cap = Math.max(TOP, prev - glide * dt);
    if (sp > cap) { vx *= cap / sp; vz *= cap / sp; }
  }
  if (sp < 0.02 && !len) return { x, z, vx: 0, vz: 0 };
  const n = Math.max(1, Math.ceil((sp * dt) / 0.5));
  for (let k = 0; k < n; k++) {
    const sx = (vx * dt) / n, sz = (vz * dt) / n;
    if (freeAt(map, x + sx, z + sz, TURRET_R)) { x += sx; z += sz; } // (étape 751 : ni dans un obstacle — elle glisse le long)
    else if (sx && freeAt(map, x + sx, z, TURRET_R)) { x += sx; vz = 0; }
    else if (sz && freeAt(map, x, z + sz, TURRET_R)) { z += sz; vx = 0; }
    else { vx = vz = 0; break; }
  }
  return { x, z, vx, vz };
}

/**
 * La tête de la tourelle (étape 654) : `h` = { a, w } (angle, vitesse de rotation) rejoint l'angle `target` comme un ressort
 * amorti (sans dépasser), à la vitesse de la tête au plus (`st` : turretStats). Rend { a, w }.
 */
export function turnHead(h, target, dt, st = BASE) {
  const { headK: K, headMax } = st;
  let { a, w = 0 } = h;
  dt = Math.min(Math.max(dt, 0), 0.1);
  const err = wrap(target - a);
  w += (K * K * err - 2 * K * w) * dt;
  w = Math.max(-headMax, Math.min(headMax, w));
  a = wrap(a + w * dt);
  return { a, w };
}

/**
 * Le point d'impact d'un tir depuis (x, z) dans la direction `aim` (rad, 0 = vers +z : l'orientation de la tête), à `dist` m
 * (entre SHOT_MIN et la portée `range`), ou au bord du vide s'il est plus près.
 */
export function shotImpact(map, x, z, aim, dist = SHOT_RANGE, range = SHOT_RANGE) {
  const max = shotDistance(dist, range), ux = Math.sin(aim), uz = Math.cos(aim);
  let d = 0;
  while (d < max) {
    const nd = Math.min(max, d + 0.5);
    if (!onIsland(map, x + ux * nd, z + uz * nd)) break; // (étape 753 : le cercle de visée traverse les obstacles — il ne heurte rien)
    d = nd;
  }
  return [round2(x + ux * d), round2(z + uz * d)];
}

/** La distance d'un tir, ramenée entre SHOT_MIN et la portée. */
export const shotDistance = (dist, range = SHOT_RANGE) => Math.max(Math.min(SHOT_MIN, range), Math.min(range, Number.isFinite(dist) ? dist : range));

/**
 * Les START_ZONE_COUNT zones de départ d'une carte : sur des rayons régulièrement espacés depuis le centre (tournés selon la
 * graine), au bord de l'île, la zone entière sur la terre ferme. Rend [[x, z], …].
 */
export function startZones(map) {
  const out = [], a0 = ((map.seed % 997) / 997) * Math.PI * 2;
  const inside = (x, z, r) => { for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; if (!walkableAt(map, x + Math.sin(a) * r, z + Math.cos(a) * r)) return false; } return walkableAt(map, x, z); };
  for (let i = 0; i < START_ZONE_COUNT; i++) {
    const a = a0 + (i / START_ZONE_COUNT) * Math.PI * 2, ux = Math.sin(a), uz = Math.cos(a);
    let edge = 0;
    while (edge < 400 && onIsland(map, ux * (edge + 0.5), uz * (edge + 0.5))) edge += 0.5;
    let r = edge - START_ZONE_R - 3;
    while (r > 0 && !inside(ux * r, uz * r, START_ZONE_R + 1)) r -= 1;
    out.push([round2(ux * Math.max(0, r)), round2(uz * Math.max(0, r))]);
  }
  return out;
}

/**
 * Étape 700 : les ennemis n'apparaissent que dans un DISQUE au centre de l'île — l'anneau extérieur, qui contient les zones de
 * départ des 5 joueurs (présents ou non), en est exclu quoi qu'il arrive : son rayon, la zone de départ la plus proche du centre
 * moins son rayon et SPAWN_MARGIN m.
 */
export const SPAWN_MARGIN = 12; // (étape 751 : 6 → 12 — plus de marge entre les ennemis et les joueurs)
export const spawnRadius = (map) => Math.max(5, Math.min(...startZones(map).map(([x, z]) => Math.hypot(x, z))) - START_ZONE_R - SPAWN_MARGIN);
/** Ce point est-il dans une zone de départ (d'un joueur présent) ? Aucun ennemi ne doit y apparaître. */
export const inStartZone = (game, x, z, margin = 0) => (game.starts ?? []).some((s) => Math.hypot(x - s.x, z - s.z) <= START_ZONE_R + margin);

/** L'état de départ : la graine de la carte, et une tourelle par joueur, sur un point de départ (selon sa couleur ou sa place). */
export function newGame(players, now, seed = randomInt(2 ** 31)) {
  const map = pillageMap(seed, levelRadius(1));
  const zones = startZones(map);
  const spawns = {}, armies = [], starts = [];
  const used = new Set();
  players.slice(0, START_ZONE_COUNT).forEach((p, i) => {
    let k = (p.color ?? p.slot ?? i) % START_ZONE_COUNT;
    while (used.has(k)) k = (k + 1) % START_ZONE_COUNT;
    used.add(k);
    spawns[p.id] = p.color !== null && p.color !== undefined ? p.color + 1 : p.slot !== null && p.slot !== undefined ? p.slot + 1 : i + 1; // (la couleur du joueur)
    const [x, z] = zones[k];
    starts.push({ owner: p.id, x, z, k }); // (étape 683 : k — sa zone, replacée quand l'île grandit)
    const aim = Math.atan2(-x, -z); // (la tête tournée vers le centre de l'île)
    const stats = baseLevels(), hp = turretStats(stats).hp;
    armies.push({ id: i + 1, owner: p.id, kind: 'turret', level: 1, stats, hp, maxHp: hp, boost: 0, boostMax: 0, x, z, aim: round2(aim), path: [], at: now });
  });
  const game = { pillage: true, seed: map.seed, rs: (map.seed ^ 0x2545f491) | 0, spawns, startAt: now, armies, starts, mines: [], warriors: [], nextMineId: 1001, pickups: [], nextPickupId: 1, fallen: {}, gears: {} }; // (étape 669 : les roues crantées de chacun)
  startLevel(game, 1, now);
  return game;
}

/**
 * Étape 763 : les ennemis DEMANDÉS par `def` (les clés des niveaux : warriors, gunners50, darkMines, mineBoss…) — chacun son écart
 * (`gap`) et sa fabrique (`make([x, z])`, qui le pose dans game.mines / game.warriors) ; `at` : l'heure de départ de leur marche.
 * Pour startLevel (le niveau) et spawnTest (le niveau test).
 */
function enemyWants(game, map, def, at) {
  // (étape 709 : l'écart entre deux armées à l'apparition — qu'elles ne se chevauchent pas, 1 m entre elles ; plus 10 m : on peut
  // apparaître dans la zone d'un canonnier, et il reste de la place)
  const GAP = 2 * armyRadius(def.men ?? 10) + 1;
  // (étape 751 : les ennemis sont d'abord DEMANDÉS — leur écart, leur fabrique —, puis placés d'un coup : centrés sur l'île, en
  // anneaux symétriques — layout —, les plus grands au centre)
  const wants = [], all = [];
  const want = (gap, make) => wants.push({ gap, make });
  // (étape 737 : les obscurs — la clé `dark…` ; PV, vitesse × DARK, dégâts au moment du coup : dmgOf)
  const count = (key, dark) => def[dark ? `dark${key[0].toUpperCase()}${key.slice(1)}` : key] ?? 0;
  const darken = (e, dark) => { if (!dark) return e; e.dark = true; e.hp *= DARK.hp; e.maxHp *= DARK.hp; if (e.unitHp) e.unitHp *= DARK.hp; e.speed *= DARK.speed; return e; };
  for (const dark of [false, true]) for (let k = 0; k < count('mines', dark); k++) want(8, (p) => {
    const m = darken({ id: game.nextMineId++, kind: 'mine', owner: 'enemy', hp: MINE.hp, maxHp: MINE.hp, x: p[0], z: p[1], path: [], at: at, speed: PILLAGER.speed * MINE.speedMult }, dark); // (étape 710 : la moitié de la vitesse des pilleurs)
    const q = waypoint(game, map, m.x, m.z);
    if (q) m.path = [q];
    game.mines.push(m); all.push(m);
  });
  // (étape 663 : les guerriers ; 684 : les pilleurs ; 685 : les canonniers ; étape 723 : leurs variantes à 50 PV — `warriors50`… —,
  // autant de soldats, autant de dégâts, mais chaque soldat a 5 PV ; et les géants)
  const army = (kind, speed, unitHp, men = def.men ?? 10, dark = false) => want(Math.max(GAP, 2 * armyRadius(men) + 1), (p) => { // (étape 724 : une formation plus grande, plus de place)
    const hp = men * unitHp;
    const w = darken({ id: game.nextMineId++, kind, owner: 'enemy', men, hp, maxHp: hp, ...(unitHp !== WARRIOR.hp && { unitHp }), x: p[0], z: p[1], path: [], at: at, speed }, dark);
    game.warriors.push(w); all.push(w);
  });
  for (const [key, kind, speed] of [['warriors', 'infantry', WARRIOR.speed], ['pillagers', 'saboteur', PILLAGER.speed], ['gunners', 'archer', WARRIOR.speed]]) {
    for (const dark of [false, true]) {
      for (let k = 0; k < count(key, dark); k++) army(kind, speed, WARRIOR.hp, def.men ?? 10, dark);
      for (let k = 0; k < count(`${key}50`, dark); k++) army(kind, speed, ARMY50.hp / ARMY50.men, ARMY50.men, dark);
    } // (étape 723 : 50 PV ; étape 724 : 20 soldats — 9 en carré, 3 × 3)
  }
  for (const dark of [false, true]) for (let k = 0; k < count('giants', dark); k++) want(GAP + 4, (p) => { // (étape 723 : les géants)
    const w = darken({ id: game.nextMineId++, kind: 'troll', owner: 'enemy', hp: GIANT.hp, maxHp: GIANT.hp, x: p[0], z: p[1], path: [], at: at, speed: GIANT.speed }, dark);
    game.warriors.push(w); all.push(w);
  });
  for (let k = 0; k < (def.mineBoss ?? 0); k++) want(2 * MINE_BOSS.radius + GAP, (p) => { // (étape 756 : la mine géante)
    const m = { id: game.nextMineId++, kind: 'mine', giant: true, size: MINE_BOSS.size, owner: 'enemy', hp: MINE_BOSS.hp, maxHp: MINE_BOSS.hp, x: 0, z: 0, path: [], at: at, speed: MINE_BOSS.speed }; // (étape 774 : au centre de l'île — elle n'en bouge plus)
    game.mines.push(m); all.push(m);
  });
  for (let k = 0; k < (def.bossMines ?? 0); k++) want(8, (p) => { // (étape 765 : les mini-araignées de la mine géante, dès le début — comme celles qu'elle pond : tout droit, sans roues)
    const m = { id: game.nextMineId++, kind: 'mine', straight: true, spawned: true, owner: 'enemy', hp: MINE.hp, maxHp: MINE.hp, x: p[0], z: p[1], path: [], at, speed: PILLAGER.speed * MINE.speedMult };
    line(game, map, m, { x: m.x, z: m.z }, null, at);
    game.mines.push(m); all.push(m);
  });
  for (let k = 0; k < (def.boss ?? 0); k++) want(2 * BOSS.radius + GAP, (p) => { // (étape 738 : le boss final — un géant obscur, en grand)
    const w = { id: game.nextMineId++, kind: 'troll', boss: true, dark: true, size: BOSS.size, owner: 'enemy', hp: BOSS.hp, maxHp: BOSS.hp, x: p[0], z: p[1], path: [], at: at, speed: BOSS.speed };
    game.warriors.push(w); all.push(w);
  });
  for (const dark of [false, true]) for (let k = 0; k < count('turrets', dark); k++) want(GAP, (p) => { // (étape 674 : les tourelles mobiles ennemies)
    const f = darken({ id: game.nextMineId++, kind: 'turret', owner: 'enemy', hp: FOE_TURRET.hp, maxHp: FOE_TURRET.hp, x: p[0], z: p[1], path: [], at: at, speed: FOE_TURRET.speed }, dark); // (étape 717 : elle part à la poursuite à son apparition)
    game.warriors.push(f); all.push(f);
  });
  return { wants, all };
}

/**
 * Étape 659 : un niveau commence — le décompte, les tourelles replacées (étape 673 : avec les PV qu'elles avaient), et ses ennemis placés au hasard (sur la terre
 * ferme, hors des zones de départ, écartés les uns des autres) ; ils partent à la fin du décompte.
 */
export function startLevel(game, n, now, def = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, n - 1))]) { // (étape 685 : def — d'autres ennemis, pour les tests)
  Object.assign(game, { level: n, levelFrom: now, levelAt: now + LEVEL_COUNTDOWN_MS, mines: [], warriors: [], pickups: [], meteors: [], meteorRate: def.meteors ?? 0, meteorAims: [], bolts: [], balls: [] }); // (étape 738 : bolts — la foudre du boss) // (étape 736 : les météorites du niveau)
  game.meteorNext = game.meteorRate > 0 ? game.levelAt + Math.round(METEOR.periodMs / game.meteorRate) : null; // (l'heure du prochain impact)
  const map = mapOf(game); // (étape 683 : la carte de ce niveau — l'île grandit ; les zones de départ suivent son bord)
  const zones = startZones(map);
  for (const z of game.starts ?? []) if (Number.isInteger(z.k) && zones[z.k]) [z.x, z.z] = zones[z.k];
  delete game.cleared; delete game.clearAt; delete game.loneSince; delete game.chain; // (étape 671 : le niveau d'avant, gagné ; étape 748 : son attente)
  // (étape 663 : les tourelles détruites reviennent ; toutes repartent de leur zone de départ)
  // (étape 673 : les PV ne sont plus remis au maximum — chacune garde les siens ; une détruite revient avec RESPAWN_HP)
  for (const t of game.armies.filter((a) => a.dyingAt != null)) { delete t.dyingAt; game.armies = game.armies.filter((a) => a !== t); (game.fallen ??= {})[t.owner] = t; } // (étape 697 : elle surchauffait — détruite)
  for (const t of Object.values(game.fallen ?? {})) if (game.starts.some((z) => z.owner === t.owner)) { t.hp = RESPAWN_HP; game.armies.push(t); }
  game.fallen = {};
  for (const t of game.armies) {
    const st = turretStats(t.stats), z = game.starts.find((q) => q.owner === t.owner);
    t.maxHp = st.hp; t.hp = Math.max(0, Math.min(t.maxHp, t.hp ?? t.maxHp));
    t.boost = t.boostMax = st.boost; // (étape 662 : la réserve de boost pleine)
    if (z) Object.assign(t, { x: z.x, z: z.z, aim: round2(Math.atan2(-z.x, -z.z)), movedAt: now, drivenAt: now, shotAt: undefined });
  }
  // (étape 751 : D'ABORD les obstacles — entre OBSTACLE.min et OBSTACLE.max, de sortes tirées au hasard, sur l'île hors des zones
  // de départ ; puis les ennemis, autour)
  game.obstacles = placeObstacles(game, map, def);
  map.obstacles = game.obstacles;
  const R = spawnRadius(map), reserved = []; // (étape 700 : dans le disque intérieur — jamais dans l'anneau des zones de départ)
  const okAt = (x, z, g, margin) => walkableAt(map, x, z) && !obstacleAt(map, x, z, g / 2 + 1) && !inStartZone(game, x, z, margin) && Math.hypot(x, z) <= R;
  const spot = (gap) => { // (étape 683 : sur une petite île, de moins en moins exigeant si la place manque)
    for (const [g, margin] of [[gap, 6], [gap * 0.6, 3], [3, 1]]) {
      for (let tries = 0; tries < 2000; tries++) {
        const a = rand(game) * Math.PI * 2, d = Math.sqrt(rand(game)) * R, x = Math.sin(a) * d, z = Math.cos(a) * d;
        if (!okAt(x, z, g, margin)) continue;
        if ([...all, ...reserved].some((e) => Math.hypot(e.x - x, e.z - z) < g)) continue;
        return [round2(x), round2(z)];
      }
    }
    return null;
  };
  const { wants, all } = enemyWants(game, map, def, game.levelAt);
  // (étape 751 : les places — en anneaux autour du centre ; une place prise par le terrain ou un obstacle : au hasard, comme avant)
  const places = layout(wants.map((q) => q.gap), R, rand(game) * Math.PI * 2, okAt);
  reserved.push(...places.filter(Boolean).map(([x, z]) => ({ x, z })));
  wants.forEach((q, i) => { const p = places[i] ?? spot(q.gap); if (p) q.make(p); });
  for (const e of all) rollDrop(game, e); // (étape 672 : chaque ennemi, sa chance de lâcher un bonus — DROP_CHANCE ; étape 730 : un seul tirage, un seul bonus)
  const order = [...all]; // (étape 661 : l'heure où chacun apparaît, un par un jusqu'à la fin du décompte — dans un ordre mélangé)
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand(game) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  if (def.mineBoss) { const rank = (e) => (e.giant ? 2 : e.spawned ? 0 : 1); order.sort((a, b) => rank(a) - rank(b)); } // (étape 788 : le niveau de Minothor — les mines au hasard, puis celles qui suivent, puis lui)
  // (étape 712 : APRÈS le décompte — le premier à sa fin, le dernier SPAWN_MS plus tard ; chacun part de là à son heure)
  order.forEach((e, i) => { e.spawnAt = Math.round(game.levelAt + (order.length > 1 ? i / (order.length - 1) : 0) * SPAWN_MS); e.at = e.spawnAt; });
  for (const e of all) if (e.boss) e.boltAt = e.spawnAt + BOSS.bolt.everyMs; // (étape 738 : sa première foudre, bolt.everyMs après son apparition)
  game.dirty = true;
}

/**
 * Étape 751 : les obstacles d'un niveau — `def.obstacles` (sinon entre OBSTACLE.min et OBSTACLE.max, au hasard), de sortes tirées au
 * hasard (OBSTACLE_KINDS), sur la terre ferme, à OBSTACLE.startMargin m au moins des 5 zones de départ, écartés de OBSTACLE.gap m.
 */
function placeObstacles(game, map, def) {
  const kinds = Object.keys(OBSTACLE_KINDS), zones = startZones(map), R = levelRadius(game.level ?? 1), out = [];
  const n = Number.isInteger(def?.obstacles) ? def.obstacles : OBSTACLE.min + Math.floor(rand(game) * (OBSTACLE.max - OBSTACLE.min + 1));
  const ground = (x, z, r) => { if (!walkableAt(map, x, z)) return false; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; if (!walkableAt(map, x + Math.sin(a) * r, z + Math.cos(a) * r)) return false; } return true; };
  // (étape 753 : le NOMBRE d'abord, puis les sortes, selon les règles — OBSTACLE_LIMITS : une seule statue de Guerrion ; une sorte
  // qui ne trouve pas de place laisse essayer les plus petites)
  const count = {}, allowed = () => kinds.filter((k) => (count[k] ?? 0) < (OBSTACLE_LIMITS[k] ?? Infinity));
  const place = (kind) => {
    const r = OBSTACLE_KINDS[kind];
    for (let t = 0; t < 400; t++) {
      const a = rand(game) * Math.PI * 2, d = Math.sqrt(rand(game)) * Math.max(1, R - OBSTACLE.edge - r), x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (!ground(x, z, r)) continue;
      if (zones.some(([zx, zz]) => Math.hypot(x - zx, z - zz) < START_ZONE_R + OBSTACLE.startMargin + r)) continue;
      if (def?.mineBoss && Math.hypot(x, z) < MINE_BOSS.radius + r + OBSTACLE.gap) continue; // (étape 774 : la place de la mine géante, au centre)
      if (out.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + OBSTACLE.gap)) continue;
      const yaw = kind === 'temple' || kind === 'statue' ? 0.3491 : rand(game) * Math.PI * 2; // (les monuments : de face, comme dans la Guerre)
      out.push({ id: out.length + 1, kind, x: round2(x), z: round2(z), r, yaw: round2(yaw), hp: OBSTACLE.hp, maxHp: OBSTACLE.hp });
      count[kind] = (count[kind] ?? 0) + 1;
      return true;
    }
    return false;
  };
  for (let i = 0; i < n; i++) {
    const ok = allowed();
    if (!ok.length) break;
    const kind = ok[Math.floor(rand(game) * ok.length)];
    if (place(kind)) continue;
    const smaller = ok.filter((k) => OBSTACLE_KINDS[k] < OBSTACLE_KINDS[kind]).sort((a, b) => OBSTACLE_KINDS[a] - OBSTACLE_KINDS[b]);
    if (!smaller.some(place)) break; // (plus de place sur l'île)
  }
  return out;
}

/**
 * Étape 751 : les places des ennemis, CENTRÉES et SYMÉTRIQUES — `gaps[i]` : l'écart voulu autour du i-ème. Les plus grands
 * d'abord : un au centre, puis des anneaux concentriques (rayon : la somme des demi-écarts), chacun garni régulièrement (un anneau
 * incomplet : ses ennemis à égale distance les uns des autres), tourné de `a0` ; on essaie plusieurs rotations pour éviter le vide
 * et les obstacles (okAt) ; une place impossible : l'ennemi passe à l'anneau suivant. Au-delà de `R` : null (placé au hasard).
 */
function layout(gaps, R, a0, okAt) {
  const order = gaps.map((_, i) => i).sort((a, b) => gaps[b] - gaps[a]);
  const out = gaps.map(() => null);
  let k = 0, r = 0, prev = 0;
  for (let ring = 0; k < order.length && ring < 40; ring++) {
    const g = gaps[order[k]], radius = ring === 0 ? 0 : r + (prev + g) / 2;
    if (radius > R) break;
    const n = Math.min(radius === 0 ? 1 : Math.max(1, Math.floor((2 * Math.PI * radius) / g)), order.length - k);
    let best = null;
    for (let t = 0; t < 12; t++) {
      const off = a0 + ring * 0.7 + (t / 12) * ((2 * Math.PI) / n);
      const pts = Array.from({ length: n }, (_, j) => { const a = off + (j / n) * Math.PI * 2; return [radius * Math.sin(a), radius * Math.cos(a)]; });
      const ok = pts.filter(([x, z]) => okAt(x, z, g, 6)).length;
      if (!best || ok > best.ok) best = { pts, ok };
      if (ok === n) break;
    }
    const ring_ = order.slice(k, k + n), missed = [];
    k += n;
    best.pts.forEach(([x, z], j) => { if (okAt(x, z, g, 6)) out[ring_[j]] = [round2(x), round2(z)]; else missed.push(ring_[j]); });
    order.splice(k, 0, ...missed);
    r = radius; prev = g;
  }
  return out;
}

/** Étape 663 : la tourelle `t` perd `dmg` PV — détruite à 0 (gardée pour le niveau suivant), peut-être la fin de partie. */
function hurt(game, t, dmg, events, now) {
  if (t.dyingAt != null) return; // (étape 697 : elle surchauffe déjà)
  if (t.shield > 0) { // (étape 730 : le bouclier absorbe d'abord — brisé à 0)
    const took = Math.min(t.shield, dmg);
    t.shield = round2(t.shield - took); dmg -= took;
    events.push({ type: 'shield_hit', id: t.id, owner: t.owner, shield: t.shield, broke: t.shield <= 0, serverTime: now });
    if (t.shield <= 0) delete t.shield;
    game.dirty = true;
    if (dmg <= 0) return;
  }
  if (game.god) return; // (étape 712 : la commande « god » — les tourelles des joueurs ne perdent plus de PV)
  t.hp = Math.max(0, t.hp - dmg);
  if (t.hp > 0) return;
  // (étape 697 : à 0 PV, elle SURCHAUFFE pendant DYING_MS — plus d'action, plus une cible — puis elle explose : destroy)
  t.dyingAt = now;
  t.boosting = false;
  events.push({ type: 'turret_dying', id: t.id, owner: t.owner, x: t.x, z: t.z, ms: DYING_MS, serverTime: now });
}
/** Étape 697 : la surchauffe d'une tourelle à 0 PV, avant qu'elle n'explose (ms) ; le jeu continue pendant ce temps. */
export const DYING_MS = 2000;
/** Étape 748 : le dernier ennemi détruit, le niveau se termine CLEAR_DELAY_MS ms plus tard — le temps des morts et des explosions. */
export const CLEAR_DELAY_MS = 4000;
/** Étape 697 : une tourelle encore en jeu (pas en train de surchauffer). */
const alive = (a) => a.dyingAt == null;
/** La tourelle `t` explose (sa surchauffe finie) : détruite, gardée pour le niveau suivant ; peut-être la fin de partie. */
function destroy(game, t, events, now) {
  delete t.dyingAt;
  delete t.gatling; delete t.powers; delete t.shield; // (étape 732 : détruite, elle perd ses bonus ramassés — seul le boost revient au niveau suivant)
  game.armies = game.armies.filter((a) => a !== t);
  (game.fallen ??= {})[t.owner] = t;
  events.push({ type: 'turret_down', id: t.id, owner: t.owner, x: t.x, z: t.z, serverTime: now });
  const over = checkOver(game, now);
  if (over) events.push(over);
}

/** Étape 662 : les valeurs des règles pendant un boost (vitesse et accélération × BOOST_MULT). */
export const boosted = (st) => ({ ...st, speed: st.speed * BOOST_MULT, accel: st.accel * BOOST_MULT, glide: (st.speed * BOOST_MULT) / GLIDE_TIME });

/** Étape 662 : une mine meurt en (x, z) : son bonus, s'il en porte un, tombe là (rendu, ou null). */
/** Étape 788 : la chance d'un ennemi de lâcher un bonus (DROP_CHANCE ; un seul tirage, un seul bonus) — à sa création. */
function rollDrop(game, e) {
  const r = rand(game);
  let acc = 0;
  for (const [kind, chance] of Object.entries(DROP_CHANCE)) { acc += chance; if (r < acc) { e.drop = kind; break; } }
}
function dropOf(game, m, x, z) {
  if (!m.drop) return null;
  const d = { id: game.nextPickupId++, kind: m.drop, x: round2(x), z: round2(z) };
  game.pickups.push(d);
  return d;
}

/** Étape 662 : la tourelle `t` ramasse les bonus à sa portée — rend les événements. */
function collect(game, t, now) {
  const events = [];
  for (const d of [...(game.pickups ?? [])]) {
    if (Math.hypot(d.x - t.x, d.z - t.z) > PICKUP_R) continue;
    game.pickups = game.pickups.filter((q) => q !== d);
    if (d.kind === 'boost') t.boost = t.boostMax;
    if (d.kind === 'heal') t.hp = t.maxHp; // (étape 672 : la croix de santé)
    if (d.kind === 'gatling') t.gatling = GATLING.seconds; // (étape 730 : la jauge du mitraillage, pleine)
    if (POWERS.includes(d.kind)) t.powers = { ...t.powers, [d.kind]: Math.min(POWER_MAX, (t.powers?.[d.kind] ?? 0) + 1) }; // (… une charge de bouclier, d'éclair)
    events.push({ type: 'pickup', id: d.id, kind: d.kind, by: t.id, owner: t.owner, boost: round2(t.boost), hp: t.hp, gatling: round2(t.gatling ?? 0), powers: { ...t.powers }, serverTime: now });
    game.dirty = true;
  }
  return events;
}

/** Où est une mine à l'heure `now` (en ligne droite vers path[0], partie à `at`) : { x, z, arrived, end } (end : l'heure d'arrivée). */
export function minePos(m, now) {
  const q = m.path?.[0];
  if (!q) return { x: m.x, z: m.z, arrived: true, end: m.at };
  const len = Math.hypot(q[0] - m.x, q[1] - m.z), end = m.at + (len / m.speed) * 1000;
  if (now >= end || len < 1e-6) return { x: q[0], z: q[1], arrived: true, end };
  const k = Math.max(0, now - m.at) / (end - m.at);
  return { x: m.x + (q[0] - m.x) * k, z: m.z + (q[1] - m.z) * k, arrived: false, end };
}

/** Le prochain point d'une mine : au hasard, à 10–35 m, le trajet entier sur la terre ferme et hors des zones de départ. */
function waypoint(game, map, x, z) {
  for (let k = 0; k < 40; k++) {
    const a = rand(game) * Math.PI * 2, d = 10 + rand(game) * 25;
    const qx = x + Math.sin(a) * d, qz = z + Math.cos(a) * d;
    let ok = true;
    const n = Math.ceil(d * 20); // (étape 704 : tous les 5 cm — tous les mètres, le trajet pouvait couper un coin de rive)
    for (let s = 1; s <= n && ok; s++) {
      const px = x + (qx - x) * (s / n), pz = z + (qz - z) * (s / n);
      if (!freeAt(map, px, pz, MINE.radius) || inStartZone(game, px, pz, 2)) ok = false; // (étape 751 : pas à travers un obstacle)
    }
    if (ok) return [round2(qx), round2(qz)];
  }
  return null;
}

/**
 * Le pas des ennemis (appelé par le serveur 20 fois par seconde) : les mines arrivées repartent ailleurs ; une mine qui touche
 * une tourelle explose. Rend les événements à envoyer à tous.
 */
export function step(game, now) {
  const events = [];
  if (game.over) return events;
  for (const t of game.armies.filter((a) => a.dyingAt != null && now - a.dyingAt >= DYING_MS)) destroy(game, t, events, now); // (étape 697)
  if (game.over) return events;
  // (étape 663 : un niveau gagné ; étape 671 : on attend que l'hôte lance le suivant — nextLevel ; les bonus restent à ramasser)
  if (game.cleared) return events; // (étape 680 : plus rien sur la carte — le joueur répartit ses points)
  if (now < (game.levelAt ?? 0)) return events;
  const map = mapOf(game);
  if (game.chain) chainStep(game, events, now); // (étape 788 : Minothor tombé — ses mines explosent l'une après l'autre)
  loneStep(game, now); // (étape 786 : la dernière unité poursuit les joueurs)
  for (const m of game.chain ? [] : [...game.mines]) {
    if (game.over) break;
    if ((m.spawnAt ?? 0) > now) continue; // (étape 712 : pas encore apparue)
    if ((m.stunUntil ?? 0) > now) continue; // (étape 730 : paralysée par l'éclair)
    let p = minePos(m, now);
    if (m.dark) darkBoost(game, m, p, now, minePos); // (étape 773 : le boost des unités obscures)
    if (m.giant) { mineBossStep(game, map, m, p, events, now); continue; } // (étape 756)
    // (étape 710 : la tourelle la plus proche — dans sa zone : elle explose ; sinon elle la poursuit)
    let t = null, best = Infinity;
    for (const a of game.armies) { if (!alive(a)) continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < best) { best = d; t = a; } }
    if (t && best <= mineRange(m)) { // (étape 750 : obscure 10 m — étape 757 : classique, au contact)
      game.mines = game.mines.filter((o) => o !== m);
      const drop = dropOf(game, m, p.x, p.z);
      const hit = [t]; // (étape 736 : un seul joueur touché à la fois — sa cible ; seuls le séisme et les météorites en frappent plusieurs)
      const boom = { type: 'mine_boom', id: m.id, x: round2(p.x), z: round2(p.z), r: mineRange(m), target: t.id, serverTime: now };
      events.push(boom);
      for (const a of hit) hurt(game, a, dmgOf(m, MINE.damage), events, now); // (étape 737 : obscure, × 2)
      Object.assign(boom, { hp: t.hp, hits: hit.map((a) => ({ id: a.id, hp: a.hp })), ...(drop && { drop }) }); // (étape 730 : les PV après les coups — le bouclier, le mode dieu)
      game.dirty = true;
      continue;
    }
    if (m.straight && m.hunt && t) { if (p.arrived || !m.path?.length || now - (m.followAt ?? -Infinity) >= LONE.followMs) follow(game, map, m, p, t, now); continue; } // (étape 786 : la dernière — elle poursuit)
    if (m.straight) { if (p.arrived || !m.path?.length) line(game, map, m, p, null, now); continue; } // (étape 756 : pondue par la mine géante — tout droit, comme les guerriers)
    if (t) {
      if (now - (m.followAt ?? -Infinity) >= MINE.followMs || p.arrived) follow(game, map, m, p, t, now);
      continue;
    }
    for (let guard = 0; p.arrived && guard < 4; guard++) { // (arrivée : elle repart de là, à l'heure où elle y est arrivée)
      const at = m.path?.length ? Math.min(now, p.end) : now;
      Object.assign(m, { x: round2(p.x), z: round2(p.z), at, path: [] });
      const q = waypoint(game, map, m.x, m.z);
      if (q) m.path = [q];
      game.dirty = true;
      if (!q) break;
      p = minePos(m, now);
    }
  }
  for (const w of game.warriors ?? []) { // (étape 663 : les guerriers frappent la tourelle qu'ils touchent ; étape 683 : ils vont tout droit, d'un bord de l'île à l'autre)
    if (game.over) break;
    if ((w.spawnAt ?? 0) > now) continue; // (étape 712 : pas encore apparu)
    if ((w.stunUntil ?? 0) > now) continue; // (étape 730 : paralysé par l'éclair)
    const p = armyPosAt(w, now);
    if (w.dark) darkBoost(game, w, p, now, armyPosAt); // (étape 772 : le boost de la tourelle obscure — étape 773 : de toutes les unités obscures)
    let t = null, best = Infinity;
    for (const a of game.armies) { if (!alive(a)) continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < best) { best = d; t = a; } } // (étape 697 : pas une tourelle qui surchauffe)
    if (w.kind === 'turret') { foeStep(game, map, w, p, t, best, events, now); continue; } // (étape 674 : une tourelle ennemie)
    if (!t) { if (w.path?.length) { Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: false }); game.dirty = true; } continue; }
    if (w.boss) { bossStep(game, map, w, p, t, events, now); continue; } // (étape 738)
    if (w.kind === 'troll') { giantStep(game, map, w, p, events, now, t); continue; } // (étape 723 ; étape 741 : t — un géant obscur la poursuit)
    if (w.kind === 'archer' && best <= GUNNER.range) { // (étape 685 : une tourelle dans la zone d'un canonnier — il s'arrête et tire)
      if (w.path?.length || !w.engaged || w.target !== t.id) { Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: true, target: t.id }); game.dirty = true; }
      if (now - (w.hitAt ?? -Infinity) >= GUNNER.cadence * 1000) {
        w.hitAt = now;
        const dmg = dmgOf(w, GUNNER.damage);
        const ev = { type: 'gunner_shot', id: w.id, target: t.id, x: round2(p.x), z: round2(p.z), tx: t.x, tz: t.z, dmg, serverTime: now };
        events.push(ev); hurt(game, t, dmg, events, now); ev.hp = t.hp; // (étape 730 : ses PV après le coup)
      }
      continue;
    }
    if (w.kind === 'archer') { // (étape 726 : hors de portée — le canonnier poursuit la tourelle la plus proche)
      if (w.engaged || !w.path?.length || p.arrived || now - (w.followAt ?? -Infinity) >= GUNNER.followMs) { w.engaged = false; follow(game, map, w, p, t, now); }
      continue;
    }
    const contact = armyRadius(w.men) + TURRET_R;
    if (best <= contact + 0.3) {
      if (w.path?.length || !w.engaged || w.target !== t.id) { Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: true, target: t.id }); game.dirty = true; } // (étape 672 : la tourelle frappée — l'armée lui fait face)
      if (now - (w.hitAt ?? -Infinity) >= WARRIOR.cadence * 1000) {
        w.hitAt = now;
        const dmg = dmgOf(w, WARRIOR.damage); // (étape 679 : 25, quel que soit le nombre de soldats)
        const ev = { type: 'warrior_hit', id: w.id, target: t.id, dmg, serverTime: now };
        events.push(ev); hurt(game, t, dmg, events, now); ev.hp = t.hp; // (étape 730)
      }
      continue;
    }
    // (étape 683 : plus de poursuite — tout droit jusqu'au bord, puis une nouvelle direction au hasard ; après un combat, il reprend
    // sa direction)
    if (w.hunt) { // (étape 786 : la dernière unité — elle poursuit la tourelle la plus proche)
      if (w.engaged || w.stunned || !w.path?.length || p.arrived || now - (w.followAt ?? -Infinity) >= LONE.followMs) { w.engaged = false; delete w.stunned; follow(game, map, w, p, t, now); }
      continue;
    }
    if (w.engaged || !w.path?.length || p.arrived) {
      const keep = (w.engaged || w.stunned) && Number.isFinite(w.dir); // (arrêtée pour combattre — étape 730 : ou paralysée — : elle reprend sa direction)
      line(game, map, w, p, keep ? w.dir : null, now);
    }
  }
  if (!game.over) meteorStep(game, map, events, now); // (étape 736)
  if (!game.over) boltStep(game, events, now); // (étape 738)
  if (!game.over) ballStep(game, events, now); // (étape 764 : les boulets des tourelles ennemies)
  if (!game.over) for (const t of game.armies) if (alive(t)) events.push(...collect(game, t, now)); // (étape 662 : un bonus tombé sous une tourelle)
  // (étape 663 : plus aucun ennemi : le niveau est gagné)
  if (!game.over && game.level !== TEST_LEVEL && !game.mines.length && !(game.warriors ?? []).length && game.clearAt == null) { // (étape 763 : le niveau test ne se gagne jamais) // (étape 748 : le dernier ennemi tombé — on laisse finir les morts et les explosions)
    game.clearAt = now + CLEAR_DELAY_MS;
    game.meteors = []; game.meteorNext = null; game.bolts = []; game.balls = []; // (plus rien ne tombe pendant l'attente ; étape 764 : ni boulet)
    game.dirty = true;
  }
  if (!game.over && game.clearAt != null && now >= game.clearAt) {
    delete game.clearAt;
    if (game.level < Math.min(LEVELS.length, LAST_LEVEL)) { // (étape 774 : la victoire après le niveau LAST_LEVEL)
      game.cleared = true; // (étape 671 : l'hôte lance le suivant)
      game.meteors = []; game.meteorNext = null; game.bolts = []; // (étape 736 : plus de météorites ; étape 738 : ni de foudre)
      game.pickups = []; // (étape 680 : les bonus restants disparaissent ; les tourelles aussi, à l'écran — on ne conduit ni ne tire plus)
      events.push({ type: 'level_clear', level: game.level, next: game.level + 1, serverTime: now });
    } else {
      game.over = { reason: 'victory', level: game.level, durationMs: Math.max(0, now - (game.startAt ?? now)) };
      events.push({ type: 'game_over', ...game.over, serverTime: now });
    }
    game.dirty = true;
  }
  return events;
}

/**
 * Étape 736 : les météorites — annoncées METEOR.warnMs avant leur impact ('meteor_warn' : la zone, l'heure de l'impact), puis
 * l'impact ('meteor_hit') : toutes les tourelles qui touchent la zone perdent METEOR.damage PV.
 */
function meteorStep(game, map, events, now) {
  game.meteors ??= [];
  for (const m of [...game.meteors]) {
    if (now < m.at) continue;
    game.meteors = game.meteors.filter((q) => q !== m);
    const hit = game.armies.filter((a) => alive(a) && Math.hypot(a.x - m.x, a.z - m.z) <= m.r + TURRET_R);
    const ev = { type: 'meteor_hit', id: m.id, x: m.x, z: m.z, r: m.r, serverTime: now };
    events.push(ev);
    for (const a of hit) hurt(game, a, METEOR.damage, events, now);
    ev.hits = hit.map((a) => ({ id: a.id, hp: a.hp }));
    game.dirty = true;
  }
  const rate = game.meteorRate ?? 0;
  if (!(rate > 0) || !Number.isFinite(game.meteorNext)) return;
  const gap = Math.round(METEOR.periodMs / rate);
  for (let guard = 0; now >= game.meteorNext - METEOR.warnMs && guard < 20; guard++) {
    const at = game.meteorNext;
    game.meteorNext += gap;
    const targets = game.armies.filter(alive);
    game.meteorAims = (game.meteorAims ?? []).filter((q) => q > at - METEOR.periodMs); // (étape 739 : les visées de la dernière période)
    const aim = targets.length && game.meteorAims.length < METEOR.aimed * targets.length;
    let x, z;
    if (aim) {
      game.meteorAims.push(at);
      const t = targets[Math.floor(rand(game) * targets.length)];
      const a = rand(game) * Math.PI * 2, d = Math.sqrt(rand(game)) * METEOR.spread;
      [x, z] = [t.x + Math.sin(a) * d, t.z + Math.cos(a) * d];
      if (!walkableAt(map, x, z)) [x, z] = [t.x, t.z];
    } else { // (étape 739 : au hasard, sur la terre ferme de toute l'île)
      const R = levelRadius(game.level);
      for (let k = 0; k < 40; k++) {
        const a = rand(game) * Math.PI * 2, d = Math.sqrt(rand(game)) * R;
        [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
        if (walkableAt(map, x, z)) break;
        [x, z] = [0, 0];
      }
    }
    const m = { id: (game.nextMeteorId = (game.nextMeteorId ?? 0) + 1), x: round2(x), z: round2(z), r: METEOR.radius, at, warnAt: now, fallMs: METEOR.fallMs };
    game.meteors.push(m);
    events.push({ type: 'meteor_warn', ...m, serverTime: now });
    game.dirty = true;
  }
}

/**
 * Étape 710 : la mine `m` (en p) part vers la tourelle `t` — en ligne droite si la terre le permet, sinon vers le premier coin
 * d'un chemin (findPath) ; la route est recalculée toutes les MINE.followMs ms (elle la suit).
 */
function follow(game, map, m, p, t, now) {
  m.followAt = now;
  let goal = [t.x, t.z];
  const n = Math.ceil(Math.hypot(t.x - p.x, t.z - p.z) * 10);
  for (let k = 1; k <= n; k++) {
    if (walkableAt(map, p.x + ((t.x - p.x) * k) / n, p.z + ((t.z - p.z) * k) / n)) continue;
    const path = findPath(map, p.x, p.z, t.x, t.z) ?? [];
    goal = path.find(([x, z]) => Math.hypot(x - p.x, z - p.z) > 1.5) ?? path.at(-1) ?? [p.x, p.z];
    break;
  }
  goal = detour(map, p, goal, bodyRadius(m)); // (étape 751 : un obstacle sur la route — il le contourne)
  Object.assign(m, { x: round2(p.x), z: round2(p.z), at: now, path: [[round2(goal[0]), round2(goal[1])]] });
  game.dirty = true;
}

/**
 * Étape 786 : un seul ennemi en jeu (apparu ; les boss — Minothor, le géant obscur — non compris) depuis LONE.ms ms : il poursuit
 * les joueurs (`hunt`). Les autres (mines classiques, canonniers, tourelles ennemies, géants obscurs) poursuivent déjà.
 */
function loneStep(game, now) {
  const foes = [...game.mines.filter((m) => !m.giant), ...(game.warriors ?? []).filter((w) => !w.boss)];
  const one = foes.length === 1 && (foes[0].spawnAt ?? 0) <= now ? foes[0] : null;
  if (!one) { delete game.loneSince; return; }
  game.loneSince ??= now;
  if (!one.hunt && now - game.loneSince >= LONE.ms) { one.hunt = true; game.dirty = true; }
}

/**
 * Étape 756 : le pas de la mine géante `m` (en p) — étape 781 : Minothor, ses capacités (MINOTHOR). Elle ne bouge que pour se
 * déplacer (étape 784). Étape 788 : plus aucun dégât au contact.
 */
function mineBossStep(game, map, m, p, events, now) {
  // (étape 784 : une capacité à la fois, tirée au hasard — la ponte, l'onde de choc, la carapace, le déplacement)
  const M = MINOTHOR;
  m.nextAt ??= now + M.firstMs;
  if (m.act === 'quake' && m.quakeHitAt != null) { // (le séisme : un coup toutes les tickMs ms, de quakeHitAt à quakeUntil)
    while ((m.quakeTicks ?? 0) < M.quake.ms / M.quake.tickMs && now >= m.quakeHitAt + (m.quakeTicks ?? 0) * M.quake.tickMs) {
      const k = m.quakeTicks = (m.quakeTicks ?? 0) + 1;
      const hit = game.armies.filter((a) => alive(a) && Math.hypot(a.x - m.x, a.z - m.z) <= M.quake.range + TURRET_R);
      const ev = { type: 'boss_quake', id: m.id, x: m.x, z: m.z, r: M.quake.range, dmg: M.quake.damage, tick: k, until: m.quakeUntil, serverTime: now };
      events.push(ev);
      for (const a of hit) hurt(game, a, M.quake.damage, events, now);
      ev.hits = hit.map((a) => ({ id: a.id, hp: a.hp }));
      game.dirty = true;
      if (game.over) return;
    }
  }
  if (m.act && now >= m.actUntil) { // (la capacité finie : une pause, puis la suivante)
    if (m.act === 'move') { Object.assign(m, { x: round2(p.x), z: round2(p.z), at: now, path: [] }); p = { x: m.x, z: m.z }; }
    if (m.act === 'quake') { m.quakeHitAt = m.quakeUntil = null; m.quakeTicks = 0; }
    m.last = m.act; m.act = null;
    m.nextAt = now + M.gapMs / (m.hp <= M.rage.hp ? M.rage.speed : 1); // (la rage : plus vite)
    game.dirty = true;
  }
  if (!m.act && now >= m.nextAt) {
    const acts = MINOTHOR_ACTS.filter((a) => !(a === 'move' && m.last === 'move'));
    let act = acts[Math.floor(rand(game) * acts.length)], spot = null;
    if (act === 'move' && !(spot = minothorSpot(game, map, m))) act = 'lay'; // (nulle part où aller : elle pond)
    m.act = act;
    if (act === 'lay') m.actUntil = layMines(game, map, m, M.lay.wander, M.lay.chase, events, now); // (leurs cercles d'apparition tout de suite, les mines au bout de warnMs)
    else if (act === 'quake') { // (annoncée, puis le séisme)
      m.quakeHitAt = now + M.quake.warnMs; m.quakeUntil = m.quakeHitAt + M.quake.ms; m.quakeTicks = 0;
      m.actUntil = m.quakeUntil;
      events.push({ type: 'boss_quake_warn', id: m.id, x: m.x, z: m.z, r: M.quake.range, at: m.quakeHitAt, until: m.quakeUntil, serverTime: now });
    } else if (act === 'shell') { // (annoncée, puis active)
      m.shellFrom = now + M.shell.warnMs; m.shellUntil = m.shellFrom + M.shell.ms;
      m.actUntil = m.shellUntil;
      events.push({ type: 'boss_shell', id: m.id, from: m.shellFrom, until: m.shellUntil, serverTime: now });
      layMines(game, map, m, M.shell.wander, M.shell.chase, events, now); // (étape 788 : et il pond)
    } else { // (le déplacement : vite, loin des joueurs)
      Object.assign(m, { x: round2(p.x), z: round2(p.z), at: now, path: [spot], speed: M.move.speed });
      m.actUntil = now + (Math.hypot(spot[0] - m.x, spot[1] - m.z) / M.move.speed) * 1000;
    }
    game.dirty = true;
  }
  if (m.engaged) { m.engaged = false; game.dirty = true; } // (étape 788 : plus aucun dégât au contact)
}

/**
 * Étape 788 : une ponte de Minothor `m` — `wander` mines qui vont au hasard (tout droit) et `chase` qui suivent, en alternance autour
 * de lui (à MINOTHOR.lay.ring m de son bord, sur la terre ferme) : leurs cercles d'apparition tout de suite, les mines au bout de
 * MINOTHOR.lay.warnMs ms ; chacune sa chance de lâcher un bonus, comme les autres ennemis. Rend l'heure de leur apparition.
 */
function layMines(game, map, m, wander, chase, events, now) {
  const L = MINOTHOR.lay, order = [];
  for (let w = wander, c = chase; w > 0 || c > 0;) { if (w-- > 0) order.push(true); if (c-- > 0) order.push(false); }
  const n = order.length, a0 = rand(game) * Math.PI * 2, d = MINE_BOSS.radius + L.ring, at = now + L.warnMs;
  for (let k = 0; k < n; k++) {
    let x = 0, z = 0; // (sur la terre ferme : sinon un peu plus loin autour de lui)
    for (let r = 0; r < 12; r++) {
      const a = a0 + ((k + r * 0.37) / n) * Math.PI * 2;
      x = round2(m.x + Math.sin(a) * d); z = round2(m.z + Math.cos(a) * d);
      if (freeAt(map, x, z, MINE.radius)) break;
    }
    const c = { id: game.nextMineId++, kind: 'mine', ...(order[k] && { straight: true }), spawned: true, owner: 'enemy', hp: MINE.hp, maxHp: MINE.hp, x, z, path: [], at, speed: PILLAGER.speed * MINE.speedMult, spawnAt: at };
    if (c.straight) line(game, map, c, { x: c.x, z: c.z }, null, at); // (au hasard, tout droit ; les autres suivront la tourelle la plus proche)
    rollDrop(game, c);
    game.mines.push(c);
    events.push({ type: 'mine_laid', id: c.id, by: m.id, x: c.x, z: c.z, at, ...(!c.straight && { chase: true }), serverTime: now });
  }
  game.dirty = true;
  return at;
}

/**
 * Étape 788 : Minothor tombé — les mines explosent l'une après l'autre (MINOTHOR.chain), la plus proche de lui d'abord ('mine_boom'
 * sans cible : personne n'est touché, aucun bonus). Celles qui n'étaient pas encore apparues disparaissent tout de suite.
 */
function chainStep(game, events, now) {
  const C = game.chain;
  if (!C.started) {
    C.started = true;
    const before = game.mines.length;
    game.mines = game.mines.filter((q) => (q.spawnAt ?? 0) <= now);
    if (game.mines.length !== before) game.dirty = true;
  }
  while (game.mines.length && now >= C.nextAt) {
    let best = null, bestD = Infinity;
    for (const q of game.mines) { const p = minePos(q, now), d = Math.hypot(p.x - C.x, p.z - C.z); if (d < bestD) { best = { q, p }; bestD = d; } }
    game.mines = game.mines.filter((o) => o !== best.q);
    events.push({ type: 'mine_boom', id: best.q.id, x: round2(best.p.x), z: round2(best.p.z), r: mineRange(best.q), chain: true, hits: [], serverTime: now });
    C.nextAt += MINOTHOR.chain.everyMs;
    game.dirty = true;
  }
  if (!game.mines.length) delete game.chain;
}

/**
 * Étape 784 : où Minothor se déplace — parmi MINOTHOR.move.tries points de l'île (à minRun–maxRun m de lui, assez de place pour
 * lui, le trajet sur la terre ferme), le plus loin de la tourelle la plus proche. [x, z] ou null.
 */
function minothorSpot(game, map, m) {
  const M = MINOTHOR.move, R = levelRadius(game.level ?? 1), r = MINE_BOSS.radius, live = game.armies.filter(alive);
  const fits = (x, z) => {
    if (!walkableAt(map, x, z) || obstacleAt(map, x, z, r)) return false;
    for (let k = 0; k < 8; k++) if (!walkableAt(map, x + Math.sin((k * Math.PI) / 4) * r, z + Math.cos((k * Math.PI) / 4) * r)) return false;
    return true;
  };
  let best = null;
  for (let k = 0; k < M.tries; k++) {
    const a = rand(game) * Math.PI * 2, d = Math.sqrt(rand(game)) * R, x = round2(Math.sin(a) * d), z = round2(Math.cos(a) * d);
    const run = Math.hypot(x - m.x, z - m.z);
    if (run < M.minRun || run > M.maxRun || !fits(x, z)) continue;
    let ok = true;
    for (let s = 1, n = Math.ceil(run); s < n && ok; s++) ok = walkableAt(map, m.x + ((x - m.x) * s) / n, m.z + ((z - m.z) * s) / n);
    if (!ok) continue;
    const score = live.length ? Math.min(...live.map((t) => Math.hypot(t.x - x, t.z - z))) : run;
    if (!best || score > best.score) best = { x, z, score };
  }
  return best && [best.x, best.z];
}

/** Étape 751 : le rayon d'un ennemi (son contact avec un obstacle). */
const bodyRadius = (e) => (e.kind === 'mine' ? (e.giant ? MINE_BOSS.radius : MINE.radius) : e.kind === 'turret' ? TURRET_R : e.kind === 'troll' ? (e.boss ? BOSS.radius : GIANT.radius) : armyRadius(e.men ?? 10) * 0.6);
/**
 * Étape 751 : la route de p vers `goal` coupe un obstacle (le premier sur la route, au rayon `pad` près) : un point sur le côté
 * de l'obstacle (celui où l'on est déjà), pour le contourner ; sinon `goal`.
 */
function detour(map, p, goal, pad) {
  const dx = goal[0] - p.x, dz = goal[1] - p.z, L = Math.hypot(dx, dz);
  if (L < 1e-3) return goal;
  const ux = dx / L, uz = dz / L;
  let hit = null, first = Infinity;
  for (const o of map.obstacles ?? []) {
    if (!(o.hp > 0)) continue;
    const t = (o.x - p.x) * ux + (o.z - p.z) * uz;
    if (t < 0 || t > L + o.r + pad) continue;
    const k = Math.min(L, t), d = Math.hypot(o.x - (p.x + ux * k), o.z - (p.z + uz * k));
    if (d < o.r + pad && t < first) { first = t; hit = o; }
  }
  if (!hit) return goal;
  const nx = -uz, nz = ux, side = (hit.x - p.x) * nx + (hit.z - p.z) * nz > 0 ? -1 : 1, R = hit.r + pad + 1.5;
  for (const sd of [side, -side]) {
    const gx = hit.x + nx * sd * R, gz = hit.z + nz * sd * R;
    if (freeAt(map, gx, gz, pad)) return [gx, gz];
  }
  return goal;
}

/**
 * Étape 683 : l'armée `w` (en p) part TOUT DROIT dans la direction `dir` (rad, 0 = vers +z ; null : au hasard) jusqu'au bord de
 * l'île (son contour à WARRIOR.edge m du vide). Une direction trop courte (déjà au bord) : on en tire une autre.
 */
function line(game, map, w, p, dir, now) {
  const edge = (w.kind === 'troll' ? GIANT.radius : w.kind === 'mine' ? bodyRadius(w) : armyRadius(w.men) * 0.5) + WARRIOR.edge; // (étape 723 : le géant ; étape 756 : une mine pondue par la mine géante)
  const pad = bodyRadius(w); // (étape 751 : son contact avec un obstacle)
  if (dir === null && Number.isFinite(w.bounce)) dir = w.bounce; // (étape 751 : il vient de heurter un obstacle — il rebondit)
  delete w.bounce;
  let best = null;
  for (let k = 0; k < 24; k++) {
    const a = k === 0 && dir !== null ? dir : rand(game) * Math.PI * 2, ux = Math.sin(a), uz = Math.cos(a);
    let d = 0;
    while (d < 400 && walkableAt(map, p.x + ux * (d + 0.1 + edge), p.z + uz * (d + 0.1 + edge)) && !obstacleAt(map, p.x + ux * (d + 0.1), p.z + uz * (d + 0.1), pad)) d += 0.1; // (étape 709 : tous les 10 cm — tous les 50 cm, la route pouvait couper un coin de rive ; étape 751 : jusqu'à un obstacle)
    if (!best || d > best.d) best = { a, d, ux, uz };
    if (d >= WARRIOR.minRun || (k === 0 && dir !== null && d > 0.5)) break; // (sa direction reprise : tant qu'il reste de la route)
  }
  const path = best && best.d > 0.5 ? [[round2(p.x + best.ux * best.d), round2(p.z + best.uz * best.d)]] : [];
  Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path, dir: best ? round2(best.a) : w.dir, engaged: false });
  if (best) { // (étape 751 : la route finit contre un obstacle — à l'arrivée, il repartira dans la direction réfléchie)
    const ex = p.x + best.ux * (best.d + 0.1), ez = p.z + best.uz * (best.d + 0.1), o = obstacleAt(map, ex, ez, pad);
    if (o) {
      let nx = ex - o.x, nz = ez - o.z; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const dot = best.ux * nx + best.uz * nz, rx = best.ux - 2 * dot * nx, rz = best.uz - 2 * dot * nz;
      w.bounce = round2(Math.atan2(rx, rz));
    }
  }
  delete w.stunned; // (étape 730)
  game.dirty = true;
}

/**
 * Étape 723 : le pas d'un géant `w` (en p) — des tourelles de joueurs dans sa zone (GIANT.range) : il s'arrête, et son séisme les
 * frappe toutes (GIANT.dps, par coups de GIANT.tickMs : 'quake_hit') ; personne : il reprend sa route tout droit (line).
 */
function giantStep(game, map, w, p, events, now, t = null) {
  const inZone = game.armies.filter((a) => alive(a) && Math.hypot(a.x - p.x, a.z - p.z) <= GIANT.range);
  if (inZone.length) {
    if (!w.engaged || w.path?.length) { Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: true, target: inZone[0].id }); w.hitAt = now; game.dirty = true; }
    const ticks = Math.floor((now - (w.hitAt ?? now)) / GIANT.tickMs);
    if (ticks > 0) {
      w.hitAt += ticks * GIANT.tickMs;
      const dmg = Math.round(dmgOf(w, GIANT.dps) * GIANT.tickMs / 1000) * ticks;
      for (const t of inZone) {
        const ev = { type: 'quake_hit', id: w.id, target: t.id, dmg, serverTime: now };
        events.push(ev); hurt(game, t, dmg, events, now); ev.hp = t.hp; // (étape 730)
      }
    }
    return;
  }
  if ((w.dark || w.hunt) && t) { // (étape 741 : un géant obscur POURSUIT la tourelle la plus proche, comme le boss ; étape 786 : le dernier ennemi aussi)
    if (w.engaged) { w.engaged = false; w.target = null; game.dirty = true; }
    delete w.stunned;
    if (!w.path?.length || p.arrived || now - (w.followAt ?? -Infinity) >= GIANT.followMs) follow(game, map, w, p, t, now);
    return;
  }
  if (w.engaged || !w.path?.length || p.arrived) {
    const keep = (w.engaged || w.stunned) && Number.isFinite(w.dir); // (étape 730 : paralysé — il reprend sa direction)
    line(game, map, w, p, keep ? w.dir : null, now);
  }
}

/**
 * Étape 738 : le pas du BOSS `w` (en p ; `t` : la tourelle la plus proche) — des tourelles dans sa zone : il s'arrête et son séisme
 * les frappe toutes ('quake_hit') ; sinon il poursuit `t`. Sa foudre radioactive, quand elle est prête, sur une tourelle hors de sa
 * zone ('boss_bolt' : la zone, l'heure où elle frappe, jusqu'à quand) — aucune : il attend qu'il y en ait une.
 */
function bossStep(game, map, w, p, t, events, now) {
  const dist = (a) => Math.hypot(a.x - p.x, a.z - p.z);
  const inZone = game.armies.filter((a) => alive(a) && dist(a) <= BOSS.range);
  if (inZone.length) {
    if (!w.engaged || w.path?.length) { Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: true, target: inZone[0].id }); w.hitAt = now; game.dirty = true; }
    const ticks = Math.floor((now - (w.hitAt ?? now)) / GIANT.tickMs);
    if (ticks > 0) {
      w.hitAt += ticks * GIANT.tickMs;
      const dmg = Math.round(BOSS.dps * GIANT.tickMs / 1000) * ticks;
      for (const a of inZone) {
        const ev = { type: 'quake_hit', id: w.id, target: a.id, dmg, serverTime: now };
        events.push(ev); hurt(game, a, dmg, events, now); ev.hp = a.hp;
      }
    }
  } else {
    if (w.engaged) { w.engaged = false; w.target = null; game.dirty = true; }
    if (!w.path?.length || p.arrived || now - (w.followAt ?? -Infinity) >= BOSS.followMs) follow(game, map, w, p, t, now);
  }
  if (now < (w.boltAt ?? Infinity)) return;
  const far = game.armies.filter((a) => alive(a) && dist(a) > BOSS.range);
  if (!far.length) return;
  const a = far[Math.floor(rand(game) * far.length)], B = BOSS.bolt;
  w.boltAt = now + B.everyMs;
  const at = now + B.warnMs;
  const bolt = { id: (game.nextBoltId = (game.nextBoltId ?? 0) + 1), x: round2(a.x), z: round2(a.z), r: B.radius, warnAt: now, at, until: at + B.ms, hitAt: at };
  (game.bolts ??= []).push(bolt);
  events.push({ type: 'boss_bolt', by: w.id, ...bolt, serverTime: now });
  game.dirty = true;
}
/** Étape 738 : la foudre radioactive qui frappe — BOSS.bolt.dps aux tourelles qui touchent sa zone ('bolt_hit'), jusqu'à `until`. */
function boltStep(game, events, now) {
  const B = BOSS.bolt;
  for (const b of [...(game.bolts ?? [])]) {
    const end = Math.min(now, b.until);
    const ticks = Math.floor((end - b.hitAt) / B.tickMs);
    if (ticks > 0) {
      b.hitAt += ticks * B.tickMs;
      const dmg = Math.round(B.dps * B.tickMs / 1000) * ticks;
      const hit = game.armies.filter((a) => alive(a) && Math.hypot(a.x - b.x, a.z - b.z) <= b.r + TURRET_R);
      if (hit.length) {
        const ev = { type: 'bolt_hit', id: b.id, dmg, serverTime: now };
        events.push(ev);
        for (const a of hit) hurt(game, a, dmg, events, now);
        ev.hits = hit.map((a) => ({ id: a.id, hp: a.hp }));
      }
    }
    if (now >= b.until) { game.bolts = game.bolts.filter((q) => q !== b); game.dirty = true; }
  }
}

/**
 * Étape 772 : le boost d'une unité obscure (étape 773 : toutes, pas seulement la tourelle) — toutes les DARK.boostEveryMs (la
 * première fois, autant après son apparition), elle va BOOST_MULT fois plus vite pendant DARK.boostMs (`boostUntil`, montré aux
 * joueurs : le feu et la traînée du boost, comme une tourelle de joueur). Sa position repart de là où elle est, à sa nouvelle
 * vitesse (`p` mis à jour, par `posAt` — minePos ou armyPosAt).
 */
function darkBoost(game, f, p, now, posAt) {
  f.baseSpeed ??= f.speed;
  f.boostAt ??= Math.max(f.spawnAt ?? 0, f.at ?? now) + DARK.boostEveryMs;
  let speed = null;
  if (f.boostUntil != null && now >= f.boostUntil) { f.boostUntil = null; speed = f.baseSpeed; }
  if (now >= f.boostAt) { f.boostAt = now + DARK.boostEveryMs; f.boostUntil = now + DARK.boostMs; speed = f.baseSpeed * BOOST_MULT; }
  if (speed === null) return;
  Object.assign(f, { x: round2(p.x), z: round2(p.z), at: now, speed });
  Object.assign(p, posAt(f, now));
  game.dirty = true;
}

/**
 * Étape 674 : le pas d'une tourelle ennemie `f` (en p) — étape 675 : elle roule au hasard (arrivée : elle repart ailleurs) ; la
 * tourelle la plus proche `t` (à `best` m), si elle est dans sa zone d'influence, elle la vise et lui tire dessus ('foe_shot').
 */
function foeStep(game, map, f, p, t, best, events, now) {
  const inRange = !!t && best <= foeRange(f); // (étape 771 : l'obscure, plus loin)
  if (inRange && f.path?.length) { Object.assign(f, { x: round2(p.x), z: round2(p.z), at: now, path: [] }); game.dirty = true; } // (étape 717 : à portée — elle s'arrête)
  else if (t && !inRange && (now - (f.followAt ?? -Infinity) >= FOE_TURRET.followMs || p.arrived)) follow(game, map, f, p, t, now); // (… sinon elle la poursuit)
  else if (!t && p.arrived) { // (plus personne : au hasard)
    Object.assign(f, { x: round2(p.x), z: round2(p.z), at: now, path: [] });
    const q = waypoint(game, map, f.x, f.z);
    if (q) f.path = [q];
    game.dirty = true;
  }
  if (!!f.engaged !== inRange || (inRange && f.target !== t.id)) { f.engaged = inRange; f.target = inRange ? t.id : null; game.dirty = true; } // (la tête vise sa cible)
  if (!inRange || now - (f.shotAt ?? -Infinity) < FOE_TURRET.reloadMs) return;
  f.shotAt = now;
  // (étape 764 : un boulet, tout droit vers sa cible — plus de coup toujours au but)
  const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz) || 1;
  const b = { id: game.nextMineId++, from: f.id, x: round2(p.x), z: round2(p.z), dx: Math.round((dx / d) * 1e4) / 1e4, dz: Math.round((dz / d) * 1e4) / 1e4, at: now, speed: foeBallSpeed(f), range: foeRange(f), dmg: dmgOf(f, FOE_TURRET.damage) }; // (étape 771 : l’obscure, ses boulets plus rapides et plus loin)
  (game.balls ??= []).push(b);
  events.push({ type: 'foe_ball', ...b, target: t.id, aim: round2(Math.atan2(dx, dz)), serverTime: now });
  game.dirty = true;
}

/** Étape 764 : la position d'un boulet `b` à `now` (il s'arrête au bord de la zone : `range` m de son départ). */
export const ballPosAt = (b, now) => {
  const s = Math.max(0, Math.min(b.range, (b.speed * (now - b.at)) / 1000));
  return { x: b.x + b.dx * s, z: b.z + b.dz * s, s };
};

/**
 * Étape 764 : les boulets avancent — le premier qui touche une tourelle (sur le trajet depuis le pas précédent) explose sur elle
 * ('ball_boom' : target, hp) ; arrivé au bord de la zone sans rien toucher, il explose là ('ball_boom' sans cible).
 */
function ballStep(game, events, now) {
  for (const b of [...(game.balls ?? [])]) {
    const s0 = b.done ?? 0, { s } = ballPosAt(b, now);
    let hit = null, hitS = Infinity;
    for (const t of game.armies) {
      if (!alive(t)) continue;
      const along = (t.x - b.x) * b.dx + (t.z - b.z) * b.dz, k = Math.max(s0, Math.min(s, along)); // (le point du trajet le plus proche)
      if (Math.hypot(b.x + b.dx * k - t.x, b.z + b.dz * k - t.z) <= TURRET_R + FOE_TURRET.ballR && k < hitS) { hit = t; hitS = k; }
    }
    if (!hit && s < b.range) { b.done = s; continue; }
    const at = hit ? hitS : b.range;
    const ev = { type: 'ball_boom', id: b.id, from: b.from, x: round2(b.x + b.dx * at), z: round2(b.z + b.dz * at), serverTime: now };
    events.push(ev);
    if (hit) { ev.target = hit.id; hurt(game, hit, b.dmg, events, now); ev.hp = hit.hp; }
    game.balls = game.balls.filter((q) => q !== b);
    game.dirty = true;
  }
}

/**
 * Étape 725 : la position `s` ({ x, z, vx, vz, … }) de ma tourelle, sortie des autres tourelles (`others` : [{ x, z }]) — poussée
 * au bord de chacune, sa vitesse vers elle retirée (elle glisse le long) ; si la poussée la mettait hors de l'île : `prev`, arrêtée.
 */
export function separateTurret(map, s, prev, others) {
  const out = { ...s };
  for (let pass = 0; pass < 2; pass++) for (const o of others) {
    let dx = out.x - o.x, dz = out.z - o.z, d = Math.hypot(dx, dz);
    if (d >= TURRET_GAP) continue;
    if (d < 1e-3) { dx = (prev?.x ?? out.x + 1) - o.x || 1; dz = (prev?.z ?? out.z) - o.z; d = Math.hypot(dx, dz) || 1; }
    const nx = dx / d, nz = dz / d;
    out.x = o.x + nx * TURRET_GAP; out.z = o.z + nz * TURRET_GAP;
    const vn = (out.vx ?? 0) * nx + (out.vz ?? 0) * nz;
    if (vn < 0) { out.vx -= vn * nx; out.vz -= vn * nz; }
  }
  if (map && !freeAt(map, out.x, out.z, TURRET_R)) return { ...s, x: prev?.x ?? s.x, z: prev?.z ?? s.z, vx: 0, vz: 0 };
  return out;
}

/** Ma tourelle a bougé (ou tourné la tête) : msg = { x, z, aim }. Refusé (avec la bonne position) si c'est impossible. */
export function drive(game, playerId, msg, now) {
  const { x, z, aim } = msg ?? {};
  if (![x, z, aim].every((v) => typeof v === 'number' && Number.isFinite(v)) || Math.abs(x) > 1000 || Math.abs(z) > 1000) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t || game.over || game.cleared || t.dyingAt != null) return fail('bad_phase', { silent: true }); // (étape 697 : elle surchauffe) // (étape 680 : niveau gagné — plus de tourelle sur la carte)
  if (now < (game.levelAt ?? 0) && (t.x !== x || t.z !== z)) return fail('countdown', { silent: true, fix: { id: t.id, x: t.x, z: t.z } }); // (le décompte : pas encore)
  // (étape 662 : le boost — la réserve se vide du temps écoulé depuis le message précédent ; la vitesse permise double, et le
  // reste un instant après, le temps que la tourelle ralentisse)
  const since = Math.min(500, Math.max(0, now - (t.drivenAt ?? now))) / 1000;
  t.drivenAt = now;
  if (msg.boost === true && t.boost > 0) { t.boost = Math.max(0, t.boost - since); t.boostedAt = now; }
  t.boosting = msg.boost === true && t.boost > 0; // (étape 695 : montré aux autres — le feu et la traînée du boost)
  const mult = now - (t.boostedAt ?? -Infinity) < 1500 ? BOOST_MULT : 1;
  const reach = turretStats(t.stats).speed * mult * Math.max(0, now - (t.movedAt ?? t.at)) / 1000 * 1.5 + 2; // (de la marge : le réseau groupe parfois deux messages)
  if (Math.hypot(x - t.x, z - t.z) > reach || !walkableAt(mapOf(game), x, z) || obstacleAt(mapOf(game), x, z, TURRET_R - 1)) return fail('bad_position', { silent: true, fix: { id: t.id, x: t.x, z: t.z } });
  // (étape 725 : pas à travers une autre tourelle — refusé seulement si elle s'y enfonce trop, en s'en rapprochant)
  for (const o of game.armies) {
    if (o === t) continue;
    const dNew = Math.hypot(x - o.x, z - o.z);
    if (dNew < TURRET_GAP - TURRET_GAP_TOL && dNew < Math.hypot(t.x - o.x, t.z - o.z) - 0.01) return fail('bad_position', { silent: true, fix: { id: t.id, x: t.x, z: t.z } });
  }
  if (t.x !== x || t.z !== z) t.movedAt = now;
  t.x = round2(x);
  t.z = round2(z);
  t.aim = round2(aim);
  game.dirty = true;
  return { ok: true, events: collect(game, t, now) };
}

/**
 * Ma tourelle tire droit devant ses canons (msg.aim : l'orientation de sa tête), à msg.dist m (étape 656 : le cercle de visée,
 * ramené entre SHOT_MIN et sa portée ; absent : à portée) : le tir (pour tous), ou un refus (encore en recharge).
 */
export function fire(game, playerId, msg, now) {
  const aim = msg?.aim;
  if (typeof aim !== 'number' || !Number.isFinite(aim)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t || game.over || game.cleared || t.dyingAt != null) return fail('bad_phase', { silent: true }); // (étape 697 : elle surchauffe) // (étape 680)
  if (now < (game.levelAt ?? 0)) return fail('countdown', { silent: true });
  const st = turretStats(t.stats);
  // (étape 756 : deux tirs distincts — le tir classique (msg.gatling absent), selon la recharge ; le MITRAILLAGE (msg.gatling,
  // clic droit), un tir toutes les GATLING.intervalMs ms quelle que soit la recharge, qui vide TOUJOURS la jauge d'autant. Avant,
  // un rechargement plus court que l'intervalle ne vidait jamais la jauge : un mitraillage sans fin)
  if (msg.gatling === true) {
    if (!(t.gatling > 0)) return fail('no_gatling', { silent: true });
    if (now - (t.gatlingAt ?? -Infinity) < GATLING.intervalMs * 0.8) return fail('reloading', { silent: true }); // (un peu de marge pour le réseau)
    t.gatling = round2(Math.max(0, t.gatling - GATLING.intervalMs / 1000));
    t.gatlingAt = now;
  } else if (now - (t.shotAt ?? -Infinity) < st.reloadMs * 0.9) return fail('reloading', { silent: true });
  t.shotAt = now; // (un tir de mitraillage relance aussi la recharge du tir classique : pas les deux à la fois)
  t.aim = round2(aim);
  const map = mapOf(game);
  const [tx, tz] = shotImpact(map, t.x, t.z, aim, typeof msg.dist === 'number' ? msg.dist : st.range, st.range);
  const hits = [], drops = []; // (étape 659 : les mines dans le souffle ; étape 662 : les bonus qu'elles lâchent)
  // (étape 751 : un OBSTACLE sous l'impact — c'est lui qui est touché ; détruit à 0 PV. Étape 753 : le tir passe par-dessus les
  // autres — seul compte le point visé)
  const ob = obstacleAt(map, tx, tz, 0.6);
  if (ob) {
    ob.hp = Math.max(0, ob.hp - st.damage);
    hits.push({ id: ob.id, obstacle: true, x: ob.x, z: ob.z, hp: ob.hp });
    if (ob.hp <= 0) { game.obstacles = (game.obstacles ?? []).filter((o) => o !== ob); map.obstacles = game.obstacles; }
    game.dirty = true;
    return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: round2(aim), tx, tz, hits, drops, gatling: round2(t.gatling ?? 0), serverTime: now } };
  }
  // (étape 670 : UNE seule unité touchée — parmi celles que le souffle atteint, la plus proche de l'impact)
  let best = null, bestD = Infinity;
  for (const m of game.mines ?? []) {
    if ((m.spawnAt ?? 0) > now) continue;
    const p = minePos(m, now), d = Math.hypot(p.x - tx, p.z - tz);
    if (d <= (m.giant ? MINE_BOSS.radius + SHOT_BLAST : MINE_HIT) && d < bestD) { best = { e: m, p, mine: true }; bestD = d; } // (étape 756 : la mine géante, plus grosse)
  }
  for (const w of game.warriors ?? []) {
    if ((w.spawnAt ?? 0) > now) continue;
    const p = armyPosAt(w, now), d = Math.hypot(p.x - tx, p.z - tz);
    if (d <= (w.kind === 'turret' ? TURRET_R : w.kind === 'troll' ? (w.boss ? BOSS.radius : GIANT.radius) : armyRadius(w.men)) + SHOT_BLAST && d < bestD) { best = { e: w, p, mine: false }; bestD = d; } // (étape 674 : une tourelle ennemie, sa boule)
  }
  if (best?.mine) {
    const { e: m, p } = best;
    const shelled = shellOn(m, now); // (étape 781 : la carapace de Minothor — le tir ricoche)
    if (!shelled) m.hp = Math.max(0, m.hp - st.damage);
    hits.push({ id: m.id, x: round2(p.x), z: round2(p.z), hp: m.hp, ...(shelled && { shelled: true }) });
    if (m.hp <= 0) {
      game.mines = game.mines.filter((o) => o !== m); const d = dropOf(game, m, p.x, p.z); if (d) drops.push(d);
      if (m.giant && game.mines.length) game.chain = { x: p.x, z: p.z, nextAt: now + MINOTHOR.chain.delayMs }; // (étape 788 : ses mines explosent à leur tour)
    }
  } else if (best) { // (étape 663 : une armée de guerriers perd des PV, donc des soldats)
    const { e: w, p } = best;
    w.hp = Math.max(0, w.hp - st.damage);
    if (w.kind === 'turret' || w.kind === 'troll') hits.push({ id: w.id, x: round2(p.x), z: round2(p.z), hp: w.hp }); // (étape 674 : une tourelle ennemie ; étape 723 : un géant)
    else {
      // (étape 723 : les armées de 50 PV ; étape 727 : leur formation ne change que deux fois — 9 soldats (3 × 3) tant qu'il leur
      // reste plus de la moitié de leurs PV, puis 4 (2 × 2) jusqu'à leur destruction)
      w.men = w.unitHp ? (w.hp > w.maxHp / 2 ? ARMY50.men : ARMY50.men / 2) : Math.ceil(w.hp / (WARRIOR.hp * (w.dark ? DARK.hp : 1))); // (étape 737 : un soldat obscur, DARK.hp PV)
      hits.push({ id: w.id, x: round2(p.x), z: round2(p.z), hp: w.hp, men: w.men });
    }
    if (w.hp <= 0) { game.warriors = game.warriors.filter((o) => o !== w); const d = dropOf(game, w, p.x, p.z); if (d) drops.push(d); }
  }
  const gain = best && best.e.hp <= 0 ? gearsOf(best.e) : 0; // (étape 669 : les roues crantées gagnées ; étape 719 : selon l'ennemi)
  game.gears ??= {}; // (étape 758 : un boss — des roues pour chaque joueur ; étape 778 : un autre ennemi — pour le tireur seul, plus de partage)
  const shared = gain > 0 && (best.e.boss || best.e.giant);
  if (shared) for (const id of new Set([...Object.keys(game.gears), ...game.armies.map((a) => a.owner), ...Object.keys(game.fallen ?? {}), playerId])) game.gears[id] = (game.gears[id] ?? 0) + gain; // (étape 789 : aussi un joueur dont la tourelle est détruite — chaque joueur)
  else if (gain) game.gears[playerId] = (game.gears[playerId] ?? 0) + gain;
  game.dirty = true;
  return { ok: true, shot: { type: 'turret_shot', id: t.id, owner: playerId, x: t.x, z: t.z, aim: round2(aim), tx, tz, hits, drops, gatling: round2(t.gatling ?? 0), ...(gain && { gain, gears: game.gears[playerId], ...(shared && { allGears: { ...game.gears } }) }), serverTime: now } };
}

/**
 * Étape 730 : lancer une capacité active ramassée (msg = { power : 'shield' | 'lightning' }) — une charge de moins. Le bouclier :
 * SHIELD.hp dégâts absorbés (pas un second tant qu'il tient) ; l'éclair : tous les ennemis apparus paralysés LIGHTNING.ms ms, là où
 * ils sont. Rend { ok, event } ({ type: 'power_used', … } pour tous).
 */
export function usePower(game, playerId, msg, now) {
  const power = msg?.power;
  if (!POWERS.includes(power)) return fail('bad_message');
  const t = game.armies.find((a) => a.owner === playerId);
  if (!t || game.over || game.cleared || t.dyingAt != null) return fail('bad_phase', { silent: true });
  if (now < (game.levelAt ?? 0)) return fail('countdown', { silent: true });
  if (!((t.powers?.[power] ?? 0) > 0)) return fail('no_power', { silent: true });
  if (power === 'shield' && t.shield > 0) return fail('shield_active', { silent: true });
  t.powers = { ...t.powers, [power]: t.powers[power] - 1 };
  const event = { type: 'power_used', power, id: t.id, owner: playerId, powers: { ...t.powers }, serverTime: now };
  if (power === 'shield') { t.shield = SHIELD.hp; event.shield = t.shield; }
  else {
    const until = now + LIGHTNING.ms, ids = [];
    for (const m of game.mines ?? []) {
      if ((m.spawnAt ?? 0) > now) continue; // (pas encore apparue : épargnée)
      const p = minePos(m, now);
      Object.assign(m, { x: round2(p.x), z: round2(p.z), at: now, path: [], stunUntil: until });
      ids.push(m.id);
    }
    for (const w of game.warriors ?? []) {
      if ((w.spawnAt ?? 0) > now) continue;
      const p = armyPosAt(w, now);
      Object.assign(w, { x: round2(p.x), z: round2(p.z), at: now, path: [], engaged: false, target: null, stunUntil: until, stunned: true });
      ids.push(w.id);
    }
    Object.assign(event, { until, ids });
  }
  game.dirty = true;
  return { ok: true, event };
}

/**
 * Étape 778 : DONNER des roues crantées à un autre joueur (msg = { to, amount }) — seulement entre deux niveaux (game.cleared : la
 * carte grisée), au plus ce que l'on a, à un joueur de la partie (`present` : les joueurs encore là — sinon tous ceux de la partie).
 * Rend { ok, event } (pour tous : { type: 'gears_given', from, to, amount, gears: { [from], [to] } }).
 */
export function giveGears(game, playerId, msg, present = null) {
  const to = msg?.to, amount = msg?.amount;
  if (typeof to !== 'string' || !Number.isInteger(amount) || amount < 1) return fail('bad_message');
  if (game.over || !game.cleared) return fail('bad_phase');
  const inGame = (id) => game.armies.some((a) => a.owner === id) || !!game.fallen?.[id] || id in (game.gears ?? {});
  if (to === playerId || !inGame(to) || (present && !present.includes(to))) return fail('bad_target');
  game.gears ??= {};
  const have = game.gears[playerId] ?? 0;
  if (amount > have) return fail('not_enough_gears');
  game.gears[playerId] = have - amount;
  game.gears[to] = (game.gears[to] ?? 0) + amount;
  game.dirty = true;
  return { ok: true, event: { type: 'gears_given', from: playerId, to, amount, gears: { [playerId]: game.gears[playerId], [to]: game.gears[to] } } };
}

/**
 * Étape 669 : augmenter une capacité passive de ma tourelle (msg = { stat }) — UPGRADE_COST roues crantées, un niveau de plus
 * (jusqu'au plafond), à tout moment (même ma tourelle détruite : elle reviendra ainsi). Des PV en plus : la tourelle les gagne
 * aussitôt. Rend { ok, event } (l'événement pour tous : { type: 'stat_up', … }).
 */
export function upgradeStat(game, playerId, msg) {
  const stat = msg?.stat;
  if (!PASSIVE_STATS.includes(stat)) return fail('bad_message');
  if (game.over) return fail('bad_phase');
  const t = game.armies.find((a) => a.owner === playerId) ?? game.fallen?.[playerId];
  if (!t || t.dyingAt != null) return fail('bad_phase'); // (étape 697 : pendant sa surchauffe, plus d'action)
  const have = game.gears?.[playerId] ?? 0, lv = t.stats?.[stat] ?? 1;
  if (have < UPGRADE_COST) return fail('not_enough_gears');
  if (lv >= statMaxLevel(stat)) return fail('max_level'); // (étape 752 : les PV — plus rien au-delà de 200)
  t.stats = { ...baseLevels(), ...t.stats, [stat]: lv + 1 };
  game.gears[playerId] = have - UPGRADE_COST;
  if (stat === 'hp') { const hp = turretStats(t.stats).hp, d = hp - t.maxHp; t.maxHp = hp; if (t.hp > 0) t.hp += d; }
  game.dirty = true;
  return { ok: true, event: { type: 'stat_up', id: t.id, owner: playerId, stat, level: lv + 1, gears: game.gears[playerId], hp: t.hp, maxHp: t.maxHp } };
}

/**
 * Étape 716 : la commande « god » — toutes les caractéristiques de la tourelle du joueur au maximum (STAT_MAX_LEVEL), ses PV et
 * sa réserve de boost pleins. Rend la tourelle, ou null.
 */
export function maxStats(game, playerId) {
  const t = game.armies.find((a) => a.owner === playerId) ?? game.fallen?.[playerId];
  if (!t) return null;
  t.stats = Object.fromEntries(STAT_KEYS.map((k) => [k, statMaxLevel(k)])); // (étape 752 : chacune à son plafond)
  const st = turretStats(t.stats);
  t.maxHp = st.hp;
  if (t.dyingAt == null) t.hp = st.hp;
  t.boost = t.boostMax = st.boost;
  game.dirty = true;
  return t;
}

/**
 * Étape 660 : plus aucune tourelle debout → la FIN DE PARTIE (une fois) : rend le message pour tous, sinon null. Les mines
 * s'arrêtent d'exploser ; plus de conduite ni de tir.
 */
export function checkOver(game, now) {
  if (game.over || game.cleared || game.clearAt != null || game.armies.some((a) => a.kind === 'turret')) return null; // (étape 748 : le niveau est gagné, il attend la fin des animations) // (étape 697 : niveau gagné — elle reviendra au suivant)
  game.over = { reason: 'defeat', level: game.level, durationMs: Math.max(0, now - (game.startAt ?? now)) };
  return { type: 'game_over', ...game.over, serverTime: now };
}

/**
 * Étape 671 : l'hôte lance le niveau suivant (après un niveau gagné) — rend { ok, event } (le début du niveau, pour tous).
 */
export function nextLevel(game, now) {
  if (game.over || !game.cleared) return fail('bad_phase');
  startLevel(game, game.level + 1, now);
  return { ok: true, event: { type: 'level_start', level: game.level, levelFrom: game.levelFrom, levelAt: game.levelAt, serverTime: now } };
}

/**
 * Étape 665 : l'écran de chargement est fini — la partie (le décompte du niveau, l'apparition des ennemis, leur départ) commence
 * à `from` : toutes ses heures sont décalées d'autant.
 */
export function delayStart(game, from) {
  const d = Math.round(from - (game.levelFrom ?? from));
  if (!(d > 0)) return;
  shiftTimes(game, d);
  game.startAt = from;
}

/**
 * Étape 677 : toutes les heures de la partie décalées de `d` ms (la fin d'une PAUSE : rien n'a bougé pendant ce temps — le
 * décompte, les ennemis en marche, leurs recharges, les tourelles).
 */
export function shiftTimes(game, d) {
  if (!(d > 0)) return;
  if (Number.isFinite(game.startAt)) game.startAt += d;
  if (Number.isFinite(game.levelFrom)) game.levelFrom += d;
  if (Number.isFinite(game.levelAt)) game.levelAt += d;
  if (Number.isFinite(game.meteorNext)) game.meteorNext += d; // (étape 736)
  if (Number.isFinite(game.clearAt)) game.clearAt += d; // (étape 748)
  if (Number.isFinite(game.loneSince)) game.loneSince += d; // (étape 786)
  if (game.chain) game.chain.nextAt += d; // (étape 788)
  for (const m of game.meteors ?? []) { m.at += d; m.warnAt += d; }
  if (game.meteorAims) game.meteorAims = game.meteorAims.map((q) => q + d); // (étape 739)
  for (const b of game.bolts ?? []) for (const k of ['warnAt', 'at', 'until', 'hitAt']) b[k] += d; // (étape 738)
  for (const b of game.balls ?? []) b.at += d; // (étape 764)
  for (const e of [...(game.mines ?? []), ...(game.warriors ?? [])]) for (const k of ['at', 'spawnAt', 'shotAt', 'hitAt', 'followAt', 'stunUntil', 'boltAt', 'boostAt', 'boostUntil', 'nextAt', 'actUntil', 'quakeHitAt', 'quakeUntil', 'shellFrom', 'shellUntil']) if (Number.isFinite(e[k])) e[k] += d;
  for (const t of [...game.armies, ...Object.values(game.fallen ?? {})]) for (const k of ['at', 'movedAt', 'drivenAt', 'shotAt', 'boostedAt', 'dyingAt']) if (Number.isFinite(t[k])) t[k] += d;
  game.dirty = true;
}

/**
 * Étape 664 : aller au niveau `n` (la console : « niveau n ») — les ennemis encore sur le terrain sont détruits, les tourelles
 * replacées dans leur zone de départ (les détruites reviennent), puis le décompte. Rend l'événement pour tous :
 * { type: 'level_start', level, levelFrom, levelAt, killed: [{ kind, x, z }] } (les ennemis détruits, pour leur animation).
 */
export function gotoLevel(game, n, now, def) { // (étape 685 : def — d'autres ennemis, pour les tests)
  const test = n === TEST_LEVEL; // (étape 763 : le niveau test — vide, sans fin)
  const killed = [];
  for (const m of game.mines ?? []) if ((m.spawnAt ?? 0) <= now) { const p = now < (game.levelAt ?? 0) ? m : minePos(m, now); killed.push({ id: m.id, kind: 'mine', x: round2(p.x), z: round2(p.z) }); }
  for (const w of game.warriors ?? []) if ((w.spawnAt ?? 0) <= now) { const p = armyPosAt(w, now); killed.push({ id: w.id, kind: w.kind, x: round2(p.x), z: round2(p.z) }); }
  startLevel(game, test ? TEST_LEVEL : Math.max(1, Math.min(LEVELS.length, Math.floor(n))), now, ...(def ? [def] : test ? [TEST_DEF] : []));
  return { type: 'level_start', level: game.level, levelFrom: game.levelFrom, levelAt: game.levelAt, killed, serverTime: now };
}

/**
 * Étape 787 : la console — « next » : le joueur `playerId` gagne les rouages de tous les ennemis encore en jeu (ceux qu'il aurait
 * récoltés en les tuant ; un boss : à chaque joueur, comme d'habitude), puis le niveau suivant commence. Rend { ok, event, gain }
 * (event : celui de gotoLevel) — refusé au niveau test et au dernier niveau.
 */
export function skipLevel(game, playerId, now) {
  if (game.over) return fail('bad_phase');
  if (game.level === TEST_LEVEL) return fail('test_level');
  if (game.level >= Math.min(LEVELS.length, LAST_LEVEL)) return fail('last_level');
  game.gears ??= {};
  let gain = 0;
  for (const e of [...(game.mines ?? []), ...(game.warriors ?? [])]) {
    const g = gearsOf(e);
    if (!g) continue;
    if (e.boss || e.giant) for (const id of new Set([...Object.keys(game.gears), ...game.armies.map((a) => a.owner), ...Object.keys(game.fallen ?? {}), playerId])) game.gears[id] = (game.gears[id] ?? 0) + g;
    else game.gears[playerId] = (game.gears[playerId] ?? 0) + g;
    gain += g;
  }
  return { ok: true, gain, event: gotoLevel(game, game.level + 1, now) };
}

/**
 * Étape 763 : le NIVEAU TEST (la console : « niveau test ») — le niveau 0 : vide (ni ennemis ni obstacles), jamais gagné. On y fait
 * apparaître un ennemi à la fois au centre de l'île (« spawn <clé> », les clés des niveaux : SPAWN_KEYS), pour le tester seul.
 */
export const TEST_LEVEL = 0;
const TEST_DEF = Object.freeze({ n: TEST_LEVEL, men: 10, obstacles: 0 });
export const SPAWN_KEYS = Object.freeze(['warriors', 'pillagers', 'gunners', 'warriors50', 'pillagers50', 'gunners50', 'mines', 'turrets', 'giants',
  'darkWarriors', 'darkPillagers', 'darkGunners', 'darkWarriors50', 'darkPillagers50', 'darkGunners50', 'darkMines', 'darkTurrets', 'darkGiants', 'mineBoss', 'bossMines', 'boss']); // (étape 765 : bossMines — une mini-araignée du boss)
/** Un ennemi `key` (une des SPAWN_KEYS, la casse ignorée) apparaît au centre de l'île, aussitôt — seulement dans le niveau test. */
export function spawnTest(game, key, now) {
  if (game.level !== TEST_LEVEL) return fail('not_test_level');
  if (game.over) return fail('bad_phase');
  const k = SPAWN_KEYS.find((q) => q.toLowerCase() === String(key ?? '').toLowerCase());
  if (!k) return fail('bad_key');
  const { wants, all } = enemyWants(game, mapOf(game), { men: 10, [k]: 1 }, now);
  for (const q of wants) q.make([0, 0]);
  for (const e of all) {
    e.spawnAt = e.at = now;
    const r = rand(game); let acc = 0; // (sa chance de lâcher un bonus, comme dans un niveau)
    for (const [kind, chance] of Object.entries(DROP_CHANCE)) { acc += chance; if (r < acc) { e.drop = kind; break; } }
    if (e.boss) e.boltAt = now + BOSS.bolt.everyMs;
  }
  game.dirty = true;
  return { ok: true, key: k, spawned: all.map((e) => e.id) };
}

/**
 * Étape 664 : RÉESSAYER (après la fin de partie) — la partie reprend au niveau 1, toutes les tourelles de retour, leurs
 * caractéristiques remises à leurs valeurs de départ. Rend l'événement pour tous : { type: 'game_retry', …level_start }.
 */
export function retry(game, now) {
  for (const t of game.armies) delete t.dyingAt; // (étape 697)
  for (const t of Object.values(game.fallen ?? {})) if (game.starts.some((z) => z.owner === t.owner)) game.armies.push(t);
  game.fallen = {};
  for (const t of game.armies) { t.stats = baseLevels(); t.level = 1; t.hp = t.maxHp = turretStats(t.stats).hp; delete t.gatling; delete t.powers; delete t.shield; } // (étape 730 : plus de capacités ramassées) // (étape 673 : tous les PV — une nouvelle partie)
  game.gears = {}; // (étape 669 : plus de roues crantées)
  delete game.over;
  game.startAt = now;
  return { ...gotoLevel(game, 1, now), type: 'game_retry' };
}

/** Un joueur quitte la partie : sa tourelle disparaît. */
export function removePlayer(game, playerId) {
  game.armies = game.armies.filter((a) => a.owner !== playerId);
  if (game.fallen) delete game.fallen[playerId];
  game.starts = (game.starts ?? []).filter((s) => s.owner !== playerId); // (sa zone de départ disparaît)
}

/** Le message envoyé à tous : les tourelles (positions, têtes). */
export const armiesMessage = (game, now) => ({
  type: 'turrets',
  armies: game.armies.map(({ id, owner, kind, level, stats, hp, maxHp, boost, boostMax, x, z, aim, boosting, dyingAt, gatling, powers, shield }) => ({ id, owner, kind, level, stats, hp, maxHp, boost: round2(boost ?? 0), boostMax, x, z, aim, boosting: !!boosting, dyingAt: dyingAt ?? null, gatling: round2(gatling ?? 0), powers: { shield: powers?.shield ?? 0, lightning: powers?.lightning ?? 0 }, shield: shield ?? 0, path: [], at: now })), // (étape 730 : le mitraillage, les charges, le bouclier) // (étape 697 : dyingAt — elle surchauffe) // (étape 695 : boosting — son dernier déplacement, en boost)
  pickups: game.pickups ?? [], // (étape 662)
  obstacles: (game.obstacles ?? []).map(({ id, kind, x, z, r, yaw, hp, maxHp }) => ({ id, kind, x, z, r, yaw, hp, maxHp })), // (étape 751)
  gears: game.gears ?? {}, // (étape 669 : les roues crantées de chacun)
  mines: (game.mines ?? []).map(({ id, kind, owner, hp, maxHp, x, z, path, at, speed, spawnAt, stunUntil, dark, giant, size, engaged, boostUntil, quakeHitAt, quakeUntil, shellFrom, shellUntil, act }) => ({ id, kind, owner, hp, maxHp, x, z, path, at, speed, spawnAt, stunUntil: stunUntil ?? 0, ...(dark && { dark: true }), ...(boostUntil != null && { boostUntil }) /* (étape 773) */, ...(giant && { giant: true, size, engaged: !!engaged, quakeHitAt: quakeHitAt ?? null, quakeUntil: quakeUntil ?? null, act: act ?? null, shellFrom: shellFrom ?? null, shellUntil: shellUntil ?? null }) /* (étape 756 ; étape 781 : l'onde de choc annoncée, la carapace) */ })), // (étape 737 : obscure) // (étape 730 : stunUntil — paralysée) // (étape 659)
  warriors: (game.warriors ?? []).map(({ id, kind, owner, men, hp, maxHp, x, z, path, at, speed, spawnAt, engaged, target, stunUntil, dark, boss, size, boostUntil }) => ({ id, kind, owner, men, hp, maxHp, x, z, path, at, speed, spawnAt, engaged: !!engaged, target: engaged ? target : null, stunUntil: stunUntil ?? 0, ...(dark && { dark: true }), ...(boostUntil != null && { boostUntil }) /* (étape 772) */, ...(boss && { boss: true, size }) })), // (étape 738 : le boss) // (étape 663)
  balls: (game.balls ?? []).map(({ id, from, x, z, dx, dz, at, speed, range }) => ({ id, from, x, z, dx, dz, at, speed, range })), // (étape 764 : les boulets en vol)
  bolts: (game.bolts ?? []).map(({ id, x, z, r, warnAt, at, until }) => ({ id, x, z, r, warnAt, at, until })), // (étape 738 : la foudre du boss)
  meteors: game.meteors ?? [], // (étape 736 : les météorites annoncées, pas encore tombées)
  starts: game.starts ?? [], cleared: !!game.cleared, clearing: game.clearAt != null, /* (étape 753 : tous les ennemis vaincus — « Bravo ») */ /* (étape 671 : niveau gagné — en attente de l'hôte) */ level: game.level, levelFrom: game.levelFrom, levelAt: game.levelAt, serverTime: now,
});
