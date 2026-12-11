// ============================================================================================================================
// RÉGLAGES D'ABONDANCE (ex-Damnation) — LE fichier à modifier pour équilibrer le jeu.
// Tous les coûts, les bâtiments, les armées, les améliorations, leurs noms et toutes les valeurs de jeu sont ici.
//
// ATTENTION : ce fichier existe en DEUX exemplaires strictement identiques, à garder pareils :
//   www/assets/js/games/abondance/reglages.js   (navigateur)
//   server/src/abondance/reglages.js            (serveur : c'est lui qui fait foi pendant la partie)
// Après une modification : envoyer les deux fichiers, redémarrer le serveur (sudo systemctl restart geecher-game), Ctrl+F5.
//
// Coûts : { wood: bois, coal: charbon, oil: pétrole, uranium: uranium } (étape 500 : plus d'or — tout ce qui coûtait de l'or coûte
// autant de bois en plus). Durées : en millisecondes (_MS) ou en
// secondes (_S, _SECONDS). Distances : en mètres. Les textes `desc` (affichés au survol) ne se mettent PAS à jour tout seuls :
// si tu changes un chiffre, pense à changer aussi la phrase qui l'annonce.
// ============================================================================================================================

// ---------- Salon ----------
/**
 * Étape 180 : les Dieux-rois de la Bible de Geecher. Étape 285 : plus d'équipes — chacun pour soi. Chaque joueur (ou IA)
 * choisit SON Dieu-roi dans le salon, un par joueur (deux joueurs ne peuvent pas avoir le même) ; le dernier joueur debout
 * gagne. Les alliances se font en cours de partie, par les messagers (MESSENGER), et ne durent qu'un temps.
 */
export const TEAMS = ['Valérion', 'Thibalde', 'Childéric', 'Akhenor', 'Kleomène', 'Néoptis', 'Atlasien', 'Séléna'];
/** Étape 487 : les Dieux-rois qu'on peut choisir (leurs capacités sont prêtes) ; les autres restent définis mais masqués du choix. */
export const PLAYABLE_TEAMS = ['Valérion', 'Atlasien', 'Childéric', 'Akhenor', 'Kleomène', 'Néoptis']; // (étape 489 : + Kleomène ; étape 496 : + Néoptis)
/**
 * Étape 258 : le personnage de chaque joueur — le Dieu-roi (ou la Dieu-reine) de son équipe. Chacun donnera des avantages
 * propres (`perks`, à remplir) : à lire avec zones.heroOf(game, idJoueur) / zones.heroPerk(game, idJoueur, clé, défaut).
 */
export const HEROES = {
  // Étape 449 : Valérion, « le Protecteur » — passif : ses bâtiments se régénèrent pendant l'Abondance (abundanceRegen PV/s) ;
  // actif : le BOUCLIER (shield) — sur une de ses armées ou un de ses bâtiments, dans sa zone d'influence : il encaisse `hp`
  // dégâts ; détruit, il se recharge en `cooldownMs` ; il disparaît pendant l'Obscurité (et ne protège pas).
  Valérion:  { name: 'Valérion',  title: 'le Protecteur', queen: false, perks: { abundanceRegen: 5, shield: { hp: 3000, cooldownMs: 180000 } } }, // (3 min)
  // (étape 454 : en attendant leurs propres capacités — à faire un par un —, les autres ont pour l'instant celles de Valérion)
  Thibalde:  { name: 'Thibalde',  queen: false, perks: { abundanceRegen: 5, shield: { hp: 3000, cooldownMs: 180000 } } },
  // Étape 474 : Childéric, « le fils de l'orage » — passif : le tonnerre du chaos (Obscurité) SOIGNE ses armées (de ce qu'il
  // leur aurait fait perdre, × stormHeal) ; actif (étape 476) : l'ORAGE, pendant l'Abondance et le Crépuscule (étapes 477-478 ; recharge `cooldownMs`) —
  // `bolts` éclairs s'abattent au hasard dans sa zone d'influence pendant `durationMs` ; chacun fait `dmg` dégâts aux unités
  // ennemies à `radius` m de lui.
  Childéric: { name: 'Childéric', title: "le fils de l'orage", queen: false, perks: { stormHeal: 1, stormStrike: { dmg: 750, bolts: 30, durationMs: 20000, radius: 5, cooldownMs: 180000 } } },
  // Étape 480 : Akhenor, « roi de l'ombre » — passif : insensible aux dégâts de l'Obscurité (météorites, tonnerre), ses unités vont
  // `darkSpeed` fois plus vite pendant l'Obscurité ; actif : l'INVISIBILITÉ — une de ses unités, dans sa zone d'influence, pendant
  // l'Obscurité (jusqu'à sa fin) : ses ennemis ne la voient plus, sauf dans la zone d'un détecteur ; recharge `cooldownMs`.
  Akhenor:   { name: 'Akhenor',   title: "le roi de l'ombre", queen: false, perks: { darkImmune: true, darkSpeed: 1.2, invisibility: { cooldownMs: 60000 } } },
  // Étape 489 : Kleomène, « l'Ardente » — passif : ses unités mettent le FEU aux unités ennemies qu'elles frappent (burnOnHit :
  // `dps` PV/s pendant `durationMs`, seulement pendant l'Abondance et le Crépuscule) ; actif : la DÉFLAGRATION — un brasier de
  // `radius` m, posé dans une zone qu'elle voit : `dps` PV/s pendant `durationMs` aux bâtiments et aux unités ennemis ; une unité
  // touchée qui en sort brûle encore. Pendant l'Abondance et le Crépuscule ; l'Obscurité l'éteint ; recharge `cooldownMs`.
  Kleomène:  { name: 'Kleomène',  title: "l'Ardente", queen: true, perks: { burnOnHit: { dps: 1, durationMs: 30000 }, blaze: { radius: 25, dps: 10, durationMs: 50000, cooldownMs: 180000 } } },
  // Étape 496 : Néoptis, « l'Œil du néant » — passif : pendant l'Obscurité, ses armées et ses bâtiments sont à l'abri de ses
  // dangers (darkImmune : météorites, tonnerre) et les unités ennemies dans sa zone d'influence vont `voidSlow` fois moins vite ;
  // actif : l'ŒIL DE LA NUIT — toute la carte révélée pendant `durationMs`, ennemis compris (à son insu : personne n'en est
  // averti) ; recharge `cooldownMs` ; seulement pendant l'Obscurité (étape 498).
  Néoptis:   { name: 'Néoptis',   title: "l'Œil du néant", queen: false, perks: { darkImmune: true, voidSlow: 0.5, nightEye: { durationMs: 20000, cooldownMs: 120000 } } },
  // Étape 462 : Atlasien, « le prospère » — passif : ses UNITÉS (nouvelles armées, soldats) se produisent `prosperity` fois plus
  // vite pendant l'Abondance et le Crépuscule (étape 470 : plus les bâtiments, plus pendant l'Obscurité) ; actif : la TOURELLE ANCIENNE (ANCIENT), invoquée à l'entrée de son centre, une fois par période d'Abondance.
  Atlasien:  { name: 'Atlasien',  title: 'le prospère', queen: false, perks: { prosperity: 1.25, ancientTurret: true } },
  Séléna:    { name: 'Séléna',    queen: true,  perks: { abundanceRegen: 5, shield: { hp: 3000, cooldownMs: 180000 } } },
};
/** Étape 450 : les capacités ACTIVES des Dieux-rois (ex. le bouclier de Valérion) demandent un centre de commandement de niveau 3
 *  au moins (affiché « niv. 3 » : ccLevel 4). */
export const HERO_ACTIVE_LEVEL = 4;
/** Étape 450 : un bâtiment frappé ne se régénère plus (Valérion) pendant ce temps (ms) après le dernier coup. */
export const REGEN_HIT_PAUSE_MS = 3000;
/**
 * Étape 281 : les avantages des dieux de l'ombre (étape 279) MIS DE CÔTÉ — à équilibrer entre les 8 Dieux-rois. Pour les
 * remettre : recopier chaque `perks` ci-dessous dans HEROES (tout le code qui les lit est resté en place).
 *   Thibalde : butin × 2, objets : toujours des ressources ; ennemis dans sa zone révélés et ralentis (× 0,6)
 *   Akhenor  : éclipse : vision × 1,2 ; météorites et tonnerre : ses armées soignées de la moitié des dégâts
 *   Néoptis  : un bouclier : dégâts reçus ÷ 2 (armées et bâtiments)
 *   Séléna   : elle voit les armées marquées ; elle contrôle 20 s une armée prise de folie
 */
export const DARK_GOD_PERKS = {
  Thibalde: { nightLoot: 2, relicSafe: true, nightGuard: 0.6 },
  Akhenor:  { eclipseVision: 1.2, skyHeal: 0.5 },
  Néoptis:  { darkShield: 0.5 },
  Séléna:   { relicMark: true, relicMadness: true },
};
/** Joueurs au plus dans un salon d'Abondance (la carte a 6 points de départ : ne pas dépasser 6). */
export const MAX_PLAYERS = 6;
/** Étape 385 : le nombre de couleurs au choix dans le salon (la palette : www/assets/js/games/shared/palette.js). */
export const PLAYER_COLOR_COUNT = 12;

// ---------- Joueurs IA (étape 115) ----------
/** Niveaux de l'IA (choisis par l'hôte dans les cases libres du salon) et leur nom affiché. */
export const BOT_LEVELS = { easy: 'IA facile', normal: 'IA normale', hard: 'IA difficile' };
/** Noms des joueurs IA, pris dans l'ordre (un nom déjà pris dans le salon est sauté). 16 caractères au plus. */
export const BOT_NAMES = ['Molière', 'Victor Hugo', 'Marie Curie', 'Napoléon', 'Jeanne d\'Arc', 'Jules Verne', 'Voltaire', 'Louis Pasteur',
  'Charlemagne', 'Claude Monet', 'Rabelais', 'Descartes', 'Gustave Eiffel', 'Alexandre Dumas', 'Lafayette', 'George Sand'];
/** MODE TEST : chaque joueur démarre avec cette quantité d'ouvriers et de chaque ressource (étape 165). null = partie
 *  normale (ex. 100000 pour tester). ⚠ À REMETTRE À null AVANT LA MISE EN LIGNE. */
export const TEST_START = null;
/** MODE TEST (étape 367) : avec TEST_START, le centre commence aussi au niveau maximum, avec une armée de chaque type (true) —
 *  false : au niveau 0, sans armée (seulement les ressources). */
export const TEST_MAX_START = false;
/** MODE TEST (étape 367) : TOUTES les constructions (bâtiments, armées, soldats, améliorations) durent ce temps (ms). null = les
 *  temps normaux (BUILD_TIMES). ⚠ À REMETTRE À null AVANT LA MISE EN LIGNE. */
export const TEST_BUILD_MS = null;
/** MODE TEST (étape 267) : la partie commence directement dans cette phase du cycle du temps — 'abondance', 'crepuscule' ou
 *  'obscurite' (sans la minute d'attente du début). null = partie normale. */
export const TEST_PHASE = null;
/** MODE TEST (étape 267) : l'événement de chaque Obscurité — 'meteor', 'thunder' ou 'eclipse'. null = tiré au hasard. */
export const TEST_DARK_EVENT = null;

// ---------- Temps de construction (étape 106) ----------
/** Temps de construction par défaut (ms) : bâtiments (exploitations, tours), armées et améliorations. */
export const BUILD_MS = 10000;
/**
 * Temps de production (ms), qui remplacent BUILD_MS (tableau d'équilibrage, étape 108). Clés :
 *   « upgrade:cc2 » … « upgrade:cc5 » : niveaux du centre ; « upgrade:<id> » : les améliorations ;
 *   « exploit:forest » (… coal, oil, uranium) ; « tower » : tour d'influence (chantier) ;
 *   « army:<type> » : une nouvelle armée (1 soldat) ; « soldier:<type> » : chaque soldat recruté ensuite (un minuteur par armée) ;
 *   « mine » : une mine posée n'est armée qu'au bout de ce temps ; « antinuke » : installation d'un anti-missile ;
 *   « nuke » : fabrication du missile (il part ensuite) ; « nukeFlight » : son vol (il tombe au bout de ce temps) ;
 */
const S = 1000, MIN = 60 * S;
/**
 * Étape 258 : le cycle du temps — trois grandes phases qui se succèdent en boucle pendant toute la partie (à partir du début
 * de la partie, pauses exclues). Pour l'instant visuelles ; plus tard, chacune aura ses conséquences.
 */
/** Étape 287 : pendant l'Obscurité, les exploitations produisent à ce rythme (× 0,5 : deux fois moins vite ; les cristaux : × 1). */
export const DARK_PRODUCTION = 0.5;
/** Étape 287 : l'événement de chaque Obscurité, dans cet ordre, en boucle : le tonnerre (les éclairs), puis les météorites, puis l'éclipse. */
export const DARK_EVENT_ORDER = ['thunder', 'meteor', 'eclipse'];
export const CYCLE_PHASES = [
  { id: 'abondance', name: 'Abondance', ms: 6 * MIN },   // (étape 259 : 6 min)
  { id: 'crepuscule', name: 'Crépuscule', ms: 3 * MIN },
  { id: 'obscurite', name: 'Obscurité', ms: 4 * MIN },   // (étape 259 : 4 min, la durée de ses musiques)
];
/**
 * Étape 262 : événements de l'Obscurité, pendant toute la phase, n'importe où sur la carte (étape 263 : UN seul par Obscurité,
 * tiré au hasard à son début). Rayon tiré entre rMin et rMax
 * (plus souvent petit), dégâts proportionnels au rayon (dmgMin pour le plus petit, dmgMax pour le plus gros), à tout ce
 * qui est dans le rayon — aux alliés comme aux ennemis.
 *   meteor  : météorites (unités ET bâtiments), perMin par minute ; fallMs : la chute (visible) avant l'impact ;
 *   thunder : tonnerre du chaos, violet (unités seulement) ; eclipse : la vision de tous ÷ 2 ;
 *   crystal (always) : étape 267, pas tiré au hasard — un gisement de cristaux luminescents émerge à CHAQUE Obscurité.
 */
export const DARK_EVENTS = {
  meteor: { name: 'Pluie de météorites', perMin: 50, rMin: 3, rMax: 15, dmgMin: 50, dmgMax: 700, fallMs: 1800, buildings: true }, // (étape 264 : 50 / min)
  thunder: { name: 'Tonnerre du chaos', perMin: 150, rMin: 3, rMax: 15, dmgMin: 50, dmgMax: 700, fallMs: 450, buildings: false }, // (étape 264 : 150 / min)
  eclipse: { name: 'Éclipse totale', visionMult: 0.5 }, // (étape 264) la vision de tous divisée par deux ; hors de la vue, tout est noir
  crystal: { name: 'Cristaux luminescents', spots: [[20, 0], [0, 20], [-20, 0], [0, -20]], emergeMs: 20 * S, always: true }, // (étape 267 : à chaque Obscurité) // (étape 318 : le gisement émerge à l'un des 4 emplacements autour de Guerrion — les anciens uraniums du centre —, tiré au hasard)
};

/** Étape 259 : le cycle commence (la phase 1 est annoncée) 1 min après le début de la partie — le temps du didacticiel. */
export const CYCLE_DELAY_MS = 1 * MIN;
export const BUILD_TIMES = {
  // Centre de commandement (niveaux 1 à 4 ⭐ ; affichés « CDC n°1 » … « n°4 »)
  'upgrade:cc2': 30 * S, 'upgrade:cc3': 1 * MIN, 'upgrade:cc4': 1.5 * MIN, 'upgrade:cc5': 2 * MIN,
  // Exploitations
  'exploit:crystal': 20 * S, 'exploit:forest': 20 * S, 'exploit:coal': 50 * S, 'exploit:oil': 80 * S, 'exploit:uranium': 110 * S, // (équilibrage étape 157)
  // Armées (nouvelle armée) et soldats recrutés ensuite
  'army:infantry': 20 * S, 'soldier:infantry': 20 * S,
  'army:saboteur': 10 * S, 'soldier:saboteur': 10 * S,
  'army:archer': 25 * S, 'soldier:archer': 25 * S,
  'army:turret': 1 * MIN, 'soldier:turret': 25 * S, // (tourelle : chaque niveau en plus)
  'army:troll': 1.5 * MIN, 'army:mine': 30 * S, // (étape 234 : la mine d'exploration, à la caserne)
  'army:messenger': 15 * S, // (étape 285 : le messager, au centre de commandement)
  worker: 5 * S, // (étape 501 : chaque ouvrier formé au centre de commandement, un par un ; étape 567 : 5 s)
  // Améliorations
  'upgrade:reinforce': 1 * MIN, 'upgrade:armySpeed': 1.5 * MIN, 'upgrade:sabotage': 50 * S,
  'upgrade:archerRange': 2 * MIN, 'upgrade:towerRange': 3 * MIN, 'upgrade:towerArmor': 2 * MIN,
  'upgrade:buryFast': 1 * MIN, 'upgrade:armor': 2 * MIN, 'upgrade:turretRange': 5 * MIN,
  'upgrade:quake': 2 * MIN, 'upgrade:nuke': 5 * MIN, 'upgrade:antinuke': 1.5 * MIN,
  // Divers
  mine: 30 * S, nuke: 1.5 * MIN, nukeFlight: 30 * S, antinuke: 25 * S,
  // Tours d'influence et casernes (étape 133)
  tower: 1 * MIN, barracks: 35 * S,
  // Étape 448 : reconstruire son centre de commandement (niveau 0), après sa destruction
  center: 1 * MIN,
};
/** Étape 448 : prix d'un centre de commandement reconstruit (niveau 0), depuis une tour d'influence, après la chute du sien. */
export const CENTER_REBUILD_COST = { wood: 500 }; // (étape 500 : 500 or -> 500 bois)

// ---------- Partie ----------
// Étape 134 : un bâtiment en chantier (exploitation, tour, caserne, mine) commence à 10 % de ses PV et gagne le reste au
// fil de la construction ; il est destructible dès le début, et les dégâts subis ne sont pas rendus à la fin. Le centre de
// commandement, pendant son évolution, gagne de même la différence entre ses PV max actuels et ceux du niveau suivant.
export const BUILD_HP_START = 0.1;
export const PLACE_SECONDS = 3;   // départ sans écran de chargement (tests) ; étape 182 : en vrai, l'écran de chargement attend que tout le monde soit prêt
export const START_WORKERS = 5; // ouvriers de chaque joueur au début de la partie
export const START_WOOD = 50;         // bois de départ de chaque joueur (étape 121 : 50 or ; étape 500 : plus d'or -> 50 bois)
export const START_ARMY = null;  // armée offerte à chaque joueur au départ, devant son centre (null : aucune — étape 139 : il faut d'abord une caserne)

// ---------- Économie : exploitations, vente, ouvriers ----------
/** Exploiter une ressource : coût en ouvriers (engagés pour de bon) et en ressources, ressource produite et production par seconde. */
export const EXPLOIT = {
  forest: { workers: 5, cost: {}, produces: 'wood', rate: 1 },
  coal: { workers: 10, cost: { wood: 100 }, produces: 'coal', rate: 1 }, // mine de charbon : 10 ouvriers et 100 bois
  oil: { workers: 20, cost: { wood: 100, coal: 100 }, produces: 'oil', rate: 1 }, // extracteur de pétrole : 20 ouvriers, 100 bois, 100 charbon
  uranium: { workers: 50, cost: { coal: 200, oil: 150 }, produces: 'uranium', rate: 1 }, // centrale : 50 ouvriers, 200 charbon, 150 pétrole (étape 157)
  crystal: { workers: 25, cost: { wood: 950 }, produces: 'crystal', rate: 1 }, // (étape 264) cristaux luminescents : 25 ouvriers, 950 bois (étape 500 : 750 or + 200 bois)
};
/**
 * Réserve de chaque ressource de la carte (étape 170) : une fois NODE_RESERVE unités exploitées, elle est épuisée. Étape 319 :
 * plus d'explosion — l'exploitation reste sur la carte, à l'arrêt (plus de production ni d'animation) ; ses ouvriers rentrent
 * à pied au centre de commandement et ne comptent qu'une fois arrivés.
 */
export const NODE_RESERVE = 1500;
/**
 * Rochers (étape 196) : certaines ressources de départ sont recouvertes d'un rocher destructible (il clignote en blanc).
 * Tant qu'il est là, la ressource ne s'exploite pas ; une armée doit le détruire (BOULDER_HP points de vie) pour la libérer.
 * Pour chaque joueur, la même chose (équité) : type de ressource -> niveau de la zone du centre (couronne) où il se trouve.
 */
export const BOULDER_HP = 1000;
/** Étape 201 : les rochers du décor se détruisent aussi (ils ne libèrent rien : seulement le passage). */
export const ROCK_HP = 1000;
/** Étape 340 : les rochers qui bloquent les ponts (un par pont) : moins solides. */
export const BRIDGE_ROCK_HP = 500;
/**
 * Étape 321 : un rocher du décor (pas sur une node) détruit rapporte du bois (étape 500 : avant, de l'or) à celui qui l'a brisé —
 * tiré entre ces deux valeurs. Étape 340 : de 20 à 250, et plus souvent peu que beaucoup : min + (max - min) × u^ROCK_WOOD_SKEW
 * (u au hasard entre 0 et 1) — avec 2,5 : 85 en moyenne, la moitié des rochers en donnent moins de 60, à peine 1 sur 11 plus de 200.
 */
export const ROCK_WOOD = [20, 250];
export const ROCK_WOOD_SKEW = 2.5;
export const BOULDER_NODES = { coal: 2, oil: 3, uranium: 5 }; // (étape 439 : plus de rocher sur les forêts — pas réaliste)
// (Étape 500 : plus d'or, donc plus de vente des ressources au centre de commandement.)
// Étape 501 : les ouvriers se forment au centre de commandement, un par un (BUILD_TIMES.worker), comme les soldats à la caserne ;
// prêts, ils attendent au centre (eco.workers) jusqu'à ce qu'une construction les demande.
export const WORKER_PRICE = 10; // prix d'un ouvrier, en bois (étape 500 : avant, en or)

// ---------- Zone d'influence du centre de commandement ----------
export const EXPLOIT_SHARE = 0.5;                // part minimale de la ressource qui doit être dans la zone
/** Rayon de la zone d'influence du centre selon son niveau (m). */
export const CENTER_ZONE_RADII = { 1: 29, 2: 43, 3: 58, 4: 74, 5: 83 };
export const ZONE_BASE_RADIUS = CENTER_ZONE_RADII[1]; // zone de départ = celle du centre de niveau 1
/** Quand le centre monte de niveau, sa zone grandit à cette vitesse (mètres par seconde) jusqu'à son nouveau rayon. */
export const ZONE_GROWTH = { speed: 8 };

// ---------- Ressources de la carte ----------
/**
 * Ressources de CHAQUE joueur, par niveau de la zone de son centre (niveau n : entre la zone n - 1 et la zone n, voir
 * CENTER_ZONE_RADII). À chaque partie, elles sont tirées au hasard dans leur couronne, sans se superposer — et le même tirage
 * est appliqué aux 6 départs (tourné vers le centre de la carte) : tous les joueurs ont exactement les mêmes ressources.
 */
export const START_NODES = {
  1: { forest: 4 },                      // dans la zone de départ
  2: { coal: 3, forest: 2 },
  3: { oil: 2, forest: 3, coal: 2 },
  4: { oil: 3, forest: 3, coal: 3 },
  5: { uranium: 1, forest: 5 },
};
/** Ressources hors des zones des joueurs (fixes, symétriques), à aller chercher : générées par tools/build-layout.mjs. */
export const FREE_NODES = { forest: 24, coal: 12, oil: 6, uranium: 6 }; // (étape 318 : un uranium libre par territoire, plus au centre)

// ---------- Centre de commandement : points de vie et réparation ----------
/** PV maximum du centre de commandement selon son niveau (au changement de niveau, la PROPORTION de vie est gardée). */
export const CENTER_HP = { 1: 1000, 2: 1500, 3: 2000, 4: 3000, 5: 4000 }; // niveaux affichés 0 à 4 (équilibrage étape 111 : × 2 environ)
/** Points de vie des bâtiments. Une armée a SOLDIER_HP points de vie par soldat. */
export const HP = { center: 1000, forest: 100, coal: 200, oil: 300, uranium: 400, crystal: 250, default: 100 }; // (étape 264 : cristaux, très fragiles) // × 2 renforcées, × 4 blindées
export const REPAIR_SPEED = 10;   // PV rendus par seconde
export const REPAIR_WOOD_PER_HP = 1; // 1 PV = 1 bois, payé au fur et à mesure ; sans bois, la réparation s'arrête (étape 500 : avant, en or)

// ---------- Armées : nombre, prix, vitesse, combat ----------
export const ARMY_MAX = 2; // armées de chaque type par joueur, au plus (sauf `max` du type) — étape 132 : 3 (au lieu de 5) ; étape 277 : 2 (autant que d'armées obscures)
/** Prix de la 1re, 2e, … 5e armée de guerriers (en bois) : de plus en plus cher. */
export const ARMY_COSTS = [50, 200, 500, 500, 1000]; // (étape 157 : 50, 200, 500 — 3 armées au plus)
export const ARMY_MEN = 1;        // soldats d'une armée à sa construction
export const ARMY_SPEED = 1.7;      // mètres par seconde, vitesse constante (étape 157 : 1,5 → 1,7)
export const SOLDIER_PRICE = 50;  // prix d'un soldat supplémentaire, en bois (guerriers et canonniers ; voir recruitPrice)
export const SOLDIER_HP = 40;     // points de vie d'un soldat de guerriers (étape 157 : 40) (canonniers : 40, saboteurs : 15 — `unitHp` de leur type)
export const ARMY_MAX_MEN = 100; // soldats au plus dans une armée (guerriers, canonniers, saboteurs) : au-delà, plus de recrues
export const ARMY_SPACING = 6.5;  // m : (ancien écart fixe entre deux armées — étape 255 : remplacé par armySpacing(a, b), selon leur taille)
/** Étape 255 : formation des soldats (guerriers, canonniers, saboteurs) — un palier tous les `per` soldats ; `rows` : le nombre de
 *  bonshommes de chaque rang, du premier (devant) au dernier, centrés ; taille des bonshommes ; écart entre deux bonshommes (m) ;
 *  saboteurs : × sabK. Sert à l'asset ET à l'encombrement des armées.
 *  Étape 425 : un palier tous les 10 soldats — 4, 6, 8, 10, 12, 14, 16, 20, 22, 24 bonshommes. */
export const ARMY_FORMATION = {
  per: 10,
  rows: [[2, 2], [2, 4], [2, 4, 2], [4, 4, 2], [4, 4, 4], [4, 4, 4, 2], [4, 4, 4, 4], [4, 6, 6, 4], [6, 6, 6, 4], [6, 6, 6, 6]],
  scale: [1, 1, 1, 0.97, 0.95, 0.93, 0.92, 0.9, 0.88, 0.87], gap: 1.35, sabK: 0.82,
};
/** Étape 255 : encombrement (rayon, m) des armées sans formation ; marge laissée entre deux armées. */
export const ARMY_BODY = { troll: 4.4, turret: 2.6, ancient: 3.6, mine: 1.0, workers: 1.6, banner: 1.5 }; // (étape 462 : la tourelle ancienne)
export const ARMY_BODY_GAP = 0.4;
/** Obstacles contournés par les armées (étape 105) : distance minimale (m) entre le centre d'une armée et celui d'une ressource
 *  (exploitée ou non), d'un centre de commandement ou d'une tour d'influence. (À 6 m, les guerriers peut encore frapper un centre.) */
export const OBSTACLE_RADIUS = { node: 3.5, center: 6, tower: 5.1 }; // (ressources : 3,5 m, pour laisser passer entre deux ressources proches ; étape 355 : la tour, son collider + 1 m — voir SOLIDS)
/**
 * Étape 212 : le centre de commandement et la caserne grandissent avec le niveau du centre : rayon de leur emprise (m) par
 * niveau du centre (1 à 5). Étape 355 : le centre ne grandit plus que légèrement (les assets à la même échelle que dans
 * Blender — avant : 4, 5,5, 7,5, 9,5, 12 m).
 */
export const CENTER_FOOTPRINT = { 1: 3.5, 2: 4.3, 3: 5, 4: 6.7, 5: 7.7 }; // (étape 368 : les assets cdc-00 à cdc-04, aux échelles de Blender)
/**
 * Étape 366 : la ZONE RÉSERVÉE du centre (rayon, m) — dès le niveau 1, la place que prendra le centre à son plus haut niveau
 * (aujourd'hui cdc-04) : rien ne s'y construit (tours, casernes, mines) ; une place pavée la montre.
 */
export const CENTER_RESERVE = 9.7; // (étape 368 : cdc-04, le niveau 5 — 9,5 m jusqu'aux pointes de ses coins)
/**
 * Étape 355 : les COLLIDERS des bâtiments, ajustés aux assets 3D (mesurés sur les modèles du jeu, en m) — une boîte (hx, hz :
 * demi-largeur et demi-profondeur dans le repère de l'asset, tournée comme lui de BUILDING_YAW) ou un disque (r).
 * Les armées contournent centres, casernes et tours à OBSTACLE_MARGIN de leurs murs (les exploitations : au ras de leur socle,
 * pour laisser passer entre deux ressources proches) ; au corps à corps, elles frappent un bâtiment à MELEE_GAP de son bord
 * (le bord de leur formation). Les tireurs (canonniers, tourelle) gardent leur portée.
 */
export const SOLIDS = {
  center: { 1: { hx: 3.5, hz: 3.5 }, 2: { hx: 3.48, hz: 4.32 }, 3: { hx: 4.73, hz: 4.97 }, 4: { r: 6.73 }, 5: { hx: 7.74, hz: 7.74 } }, // (étape 368 : niveaux 1 à 3 réduits comme dans Blender ; 5 : cdc-04) // (étape 357 : le niveau 4, cdc-03)
  barracks: [{ hx: 1.68, hz: 2.03 }, { hx: 1.94, hz: 3.02 }, { r: 3.29 }, { r: 4.69 }, { r: 4.84 }], // (étape 371 : le niveau 4, caserne-04 — ses pattes) (par niveau de la caserne : 0 à 4 ; étape 357 : le niveau 3, caserne-03)
  tower: { r: 4.1 }, // (étape 358 : la tour importée, tour-influence.glb — sa plate-forme et sa haie)
  exploit: { forest: { r: 3.54 }, coal: { r: 3.39 }, oil: { r: 3.41 }, uranium: { r: 3.69 }, crystal: { r: 3.7 } }, // (étape 379 : la foreuse importée) // (par ressource exploitée ; étape 356 : la centrale importée)
  node: { uranium: { r: 3.33 }, crystal: { r: 3.39 } }, // (étape 379 : la node cristal importée) // (étape 356 : les nodes libres importées — les autres : OBSTACLE_RADIUS.node)
};
export const OBSTACLE_MARGIN = 1; // m
/**
 * Étape 429 : l'ENTRÉE des bâtiments d'où sortent (et où rentrent) les ouvriers — toujours sur la façade, au milieu (+z de l'asset,
 * tournée ensuite de BUILDING_YAW) : distance (m) du centre au seuil, relevée sur les assets. Centre de commandement, par niveau :
 * la porte (1, 2), le haut de l'escalier (3), la porte fortifiée (4), le bas de l'escalier (5) ; tour d'influence : le pied de la
 * tour, dans l'ouverture de la haie.
 */
export const DOORS = { center: { 1: 3.5, 2: 4.21, 3: 4.98, 4: 6.23, 5: 7.04 }, tower: 2.3 };
export const MELEE_GAP = 1;       // m
// Étape 293 : les bâtiments (centre de commandement, tours, casernes) sont tournés de 20° autour de leur axe, pour ne pas
// apparaître trop « droits » face à la caméra (affichage seulement : les emprises sont des cercles).
export const BUILDING_YAW = (20 * Math.PI) / 180;
export const BARRACKS_FOOTPRINT = [2, 2.8, 3.6, 4.7, 4.8]; // (étape 372 : le niveau 3 à sa taille de référence) // (étape 371 : le niveau 4, caserne-04) // (par niveau de la caserne : 0 à 4 ; étape 357 : le niveau 3, l'asset importé caserne-03)
export const ARMY_RANGE = 6;     // m : rayon de la zone d'influence d'une armée (ce qu'elle peut attaquer)
export const ATTACK_SHARE = 0.3; // part minimale de la cible (son emprise) qui doit être dans cette zone
/** Étape 119 : une armée qui a pris une cible toute seule (riposte, ennemi détecté) ne la suit pas à plus de CHASE_LEASH m de là où
 * elle était : au-delà, elle abandonne et y retourne (elle ne se laisse pas attirer à travers la carte). */
export const CHASE_LEASH = 45;
/**
 * Types d'armées (menu « Construire une armée »). Chaque type est indépendant : son nombre maximum (`max`, 5 par défaut,
 * EN MÊME TEMPS : une armée détruite libère sa place) et ses prix — `tiers` : prix de la 1re à la 5e armée, par ressource ;
 * `cost` : prix fixe. `recruit` : prix d'un soldat de plus (null : pas de recrues). `unitHp` : PV d'un soldat ; `hp` : PV fixes
 * de l'armée. `speedFactor` : vitesse par rapport à les guerriers (× ARMY_SPEED_BOOST avec « Augmentation vitesse des armées ») ; `speed` : vitesse fixe.
 * `damage` / `cadence` (étape 100) : dégâts d'un soldat par coup et secondes entre deux coups (guerriers, saboteurs : frappe
 * continue de damage / cadence par seconde ; canonniers : une salve toutes les `cadence` s).
 */
/**
 * Étape 272 : la CASERNE OBSCURE et ses ARMÉES OBSCURES. Une caserne obscure se pose comme une caserne (mêmes ouvriers que la
 * première) — étape 276 : une seule, `barracksCost`. Elle produit les mêmes armées, en version obscure (une de chaque type,
 * `armyMax` pour les exceptions) : même prix + `armyCrystals[type]` cristaux (1 par défaut), + `soldierCrystals` par soldat recruté ensuite (formés par les casernes obscures,
 * ils rejoignent les armées obscures). Une armée obscure : PV × hp, dégâts × damage, vitesse × speed ; insensible aux
 * météorites et au tonnerre du chaos ; sa vision n'est pas réduite par l'Éclipse totale. Mêmes modèles, couleurs noir-violet.
 */
/**
 * Étape 279 : les OBJETS DE LA NUIT — pendant l'Obscurité, `count` objets destructibles (neutres, visibles de tous, même dans le
 * brouillard) apparaissent sur l'île, loin des bases ; ils tombent en poussière à la fin de la phase. Le type change
 * l'apparence, la solidité (hp) et le butin (étape 287 : `gold` — de l'or, tiré entre ces deux valeurs). `r` : rayon de l'objet (m).
 * Sorts (étape 279 : la MARQUE — visible de Séléna jusqu'à la fin de l'Obscurité — ou la FOLIE, `madnessMs`) : étape 283,
 * MIS DE CÔTÉ — spellChance à 0 (à remettre : 0.4 — 60 % de ressources, 40 % de sorts ; le sort frappe l'unité qui a porté
 * le coup fatal, étape 282).
 */
export const NIGHT_RELICS = {
  count: 0, spellChance: 0, // (étape 317 : plus aucun objet de la nuit — ils n'apparaissent plus ; étape 283 : plus de sorts)
  madnessMs: 20 * S,
  // Étape 307 : le butin est en CRISTAUX LUMINESCENTS (`crystal` : le nombre exact) — plus d'or ; plus il en donne, plus il est solide
  types: {
    vase:   { name: 'Amphore', hp: 150, r: 1.0, crystal: 1 },
    urn:    { name: 'Urne funéraire', hp: 200, r: 1.1, crystal: 1 },
    stone:  { name: 'Rocher fendu', hp: 300, r: 2.0, crystal: 0 },           // (un rocher : rien)
    statue: { name: 'Statue d\'un ancien roi', hp: 3200, r: 1.6, crystal: 8 },
  },
};
/** Étape 287 : le butin d'un objet brisé (objets de la nuit et décor maudit) — DE L'OR SEULEMENT, tiré entre les deux valeurs `gold` de son type. */
/** Étape 279 : Thibalde, « le butin de la nuit » — un bâtiment ennemi détruit pendant l'Obscurité lui rapporte cette part de ses PV max en bois (étape 500 : avant, en or). */
export const NIGHT_PILLAGE = 0.25;
/**
 * Étape 281 : le DÉCOR MAUDIT — pendant l'Obscurité (et seulement elle), le décor neutre de la carte devient destructible : les
 * rochers (pas ceux posés sur les ressources), la statue du guerrier et les ruines antiques. Brisé, il rapporte des ressources
 * (étape 287 : de l'or, `gold` ; jamais de sort). Ce qui a été détruit réapparaît peu à peu pendant l'Abondance suivante : il émerge
 * du sol (emergeMs), à un moment tiré au hasard dans la phase (s'il y a une armée ou un bâtiment à sa place, il attend `retryMs`).
 * `near` (étape 283) : la part de son rayon qu'occupe vraiment l'asset — les armées s'en approchent jusqu'au bord.
 */
/*
 * Étape 307 : le butin est en CRISTAUX LUMINESCENTS (`crystal` : le nombre exact), plus d'or ; les PV suivent la récompense. Les
 * ROCHERS ne sont plus maudits : neutres et destructibles à tout moment, ils ne rapportent rien et, brisés, ne reviennent plus.
 * L'ARC DE TRIOMPHE (étape 307) : un monument destructible, comme la statue et les ruines (ARCHES, terrain.js).
 */
export const NIGHT_DECOR = {
  rock:   { name: 'Rocher', hp: 1000, near: 0.9, crystal: 0 },
  // Étape 316 : 1 statue, 2 arcs, 6 ruines, 10 temples — répartis pour que chaque départ ait accès à 7 cristaux (terrain.js)
  // (étape 361 : PV — statue 10 000, arc 5000, ruines 2500, temple 1000 ; avant : 2500, 1500, 500, 150)
  // (étape 382 : PV − 35 % — statue 6500, arc 3250, ruines 1625, temple 650)
  statue: { name: 'Statue de Guerrion', hp: 6500, near: 0.8, crystal: 10 },
  arch:   { name: 'Arc de triomphe', hp: 3250, near: 0.85, crystal: 5 },
  temple: { name: 'Temple', hp: 650, near: 0.85, crystal: 1 },             // (le plus petit monument)
  ruin:   { name: 'Ruines antiques', hp: 1625, near: 0.85, crystal: 2 },
  emergeMs: 6 * S, retryMs: 10 * S,
};

export const DARK_ARMY = { hp: 1.5, damage: 1.25, speed: 1.2, soldierCrystals: 1,
  // Étape 276 : UNE seule caserne obscure (750 bois, 5 cristaux ; étape 374 : DEUX au plus, comme les casernes) ; UNE armée obscure de chaque type (mines : 5) ; cristaux par armée
  barracksMax: 2, barracksCost: { wood: 750, crystal: 5 }, armyMax: { infantry: 1, saboteur: 1, archer: 1, turret: 1, troll: 1, mine: 3 } /* (étape 588 : 1 armée obscure de chaque type, 3 mines obscures ; étape 277 : autant que les classiques) */, armyCrystals: { turret: 10, troll: 20 },
  names: { infantry: 'Guerriers obscurs', saboteur: 'Pilleurs obscurs', archer: 'Canonniers obscurs', turret: 'Tourelle obscure', troll: 'Géant obscur', mine: 'Mine obscure' } };

export const ARMY_TYPES = {
  infantry: { name: 'Guerriers', tiers: { wood: ARMY_COSTS }, recruit: { wood: 50 }, damage: 5, cadence: 2,
    desc: 'Armée de base, au corps à corps : 1 soldat (40 PV) à la construction, 5 dégâts par soldat toutes les 2 s. Recrute ensuite d\'autres soldats (50 bois chacun), jusqu\'à 100 par armée.' },
  saboteur: { name: 'Pilleurs', /* (étape 288 : les saboteurs s'appellent désormais les pilleurs) */ minLevel: 2, max: 2, /* (étape 277) */ tiers: { wood: [30, 100, 400], coal: [10, 50, 250] }, /* (étape 157 : prix progressif) */ recruit: { wood: 30, coal: 10 }, unitHp: 15, speedFactor: 3, damage: 3, cadence: 1.5,
    desc: '2 armées au plus : de petits soldats chargés d\'un sac à dos, 3 fois plus rapides que les guerriers. 15 PV chacun, 3 dégâts par soldat toutes les 1,5 s (au corps à corps). Ils DÉTOURNENT : bouton « Détourner », puis clic sur une exploitation ennemie — s\'ils restent 20 s à portée, elle devient la tienne (mort ou départ des pilleurs : le minuteur repart de zéro).' },
  archer: { name: 'Canonniers', minLevel: 3, tiers: { wood: [75, 250, 750], oil: [25, 100, 350] }, /* (étape 157 : plus de charbon) */ recruit: { wood: 40, oil: 15 }, unitHp: 40, /* (étape 142 : un canonnier = 40 bois + 15 pétrole ; étape 158 : 40 PV) */ damage: 5, cadence: 2,
    desc: 'Attaquent uniquement à distance, avec une grande zone d\'influence : une salve toutes les 2 s, 5 dégâts par canonnier (40 PV chacun). Comme les guerriers, ils attaquent tout seuls les armées et les bâtiments ennemis à leur portée. Attaqués au corps à corps, ils ne tirent plus mais se défendent au corps à corps (5 dégâts par canonnier toutes les 2 s).' },
  turret: { name: 'Tourelle mécanique', minLevel: 4, tiers: { wood: [500, 800, 1250], oil: [100, 250, 500] }, recruit: null, // (étape 157 : plus de charbon)
    hp: 1500, speedFactor: 0.7, range: 30, // (étape 230 : 2500 → 1500 PV)
    desc: 'Une tourelle à deux canons posée sur une sphère qui roule : plus lente que les guerriers (0,7 fois sa vitesse), 1500 PV. Elle ne tire qu\'à l\'arrêt : une salve toutes les 3 s, sur les armées comme sur les bâtiments, jusqu\'à 30 m. 30 dégâts par salve au niveau 1, + 15 par niveau, jusqu\'au niveau 30 (son menu : « Augmenter le niveau de la tourelle »). Détecteur : à sa portée, les mines ennemies cachées sont révélées. Mécanique, elle ne craint pas les radiations du géant, mais son séisme l\'ébranle (et la foudre radioactive la touche).' },
  // Étape 462 : la TOURELLE ANCIENNE d'Atlasien — invoquée (pas construite : minLevel hors d'atteinte), lente (0,85 × la tourelle
  // mobile), elle tire même en marche (ANCIENT) ; sa portée : 1,25 × celle de la tourelle mobile (amélioration comprise).
  ancient: { name: 'Tourelle ancienne', minLevel: 99, max: 99, recruit: null, hp: 2250, speedFactor: 0.7 * 0.85, range: 30 * 1.25,
    desc: 'La machine de guerre d\'Atlasien : 2250 PV, elle tire même en marche — une salve de boulets regroupés qui explose et touche toutes les armées ennemies autour du point visé.' },
  troll: { name: 'Géant irradié', minLevel: 5, max: 1, cost: { wood: 2000, uranium: 150 }, recruit: null, hp: 3000, speed: 2, range: 35, aura: 25, noAttack: true,
    desc: 'Un géant irradié de 3000 PV, rapide (vitesse d\'une armée améliorée). Il n\'attaque pas, mais ses radiations font perdre 25 PV par seconde à toutes les armées ennemies dans sa zone d\'influence (35 m) — sauf les géants irradiés et les tourelles mécaniques, insensibles à la radioactivité. Un seul à la fois : détruit, il peut être reconstruit.' },
  // Étape 234 : la mine d'exploration — une petite araignée mécanique, construite à la caserne (dès le centre ⭐⭐⭐), qui ne
  // fait que se déplacer (1,5 fois plus vite que les pilleurs) et voir (la moitié de la vision d'une armée). Avec l'amélioration
  // « Mine explosive », elle peut s'enterrer (invisible, elle explose au passage d'une armée ennemie) puis se déterrer.
  mine: { name: 'Mine d\'exploration', minLevel: 4, max: 5, /* (étape 277 : 5, comme les mines obscures) */ cost: { wood: 250, oil: 100 }, recruit: null, hp: 50, speedFactor: 4.5, range: 0, noAttack: true,
    desc: 'Une petite araignée mécanique de bronze, très mobile (1,5 fois plus rapide que les pilleurs), qui sert au repérage : elle voit à 15 m (la moitié d\'une armée). Elle n\'attaque pas ; 50 PV, destructible. Avec l\'amélioration « Mine explosive », sélectionne-la : « Enterrer la mine » (panneau Unité / bâtiment) — invisible pour tes adversaires, elle explose quand une armée ennemie entre dans sa zone (10 m : 500 dégâts à chaque armée ennemie) ; « Déterrer » la fait réapparaître. 10 mines au plus (enterrées comprises).' },
  // Étape 144 : convoi d'ouvriers — quand on exploite une ressource, les ouvriers partent du centre de commandement et
  // marchent jusqu'à elle ; le chantier ne commence qu'à leur arrivée. Pas de bannière, 25 PV par ouvrier ; ils n'attaquent
  // pas, ne se commandent pas, et sont destructibles en route (ouvriers perdus, ressource libérée). Pas une armée à construire.
  // Étape 285 : le MESSAGER — un homme à cheval, la bannière à la couleur de son joueur. Il se construit au centre de commandement
  // (`center`), un seul à la fois ; il ne fait que se déplacer (vitesse fixe : celle des pilleurs sans amélioration). Sa zone
  // d'influence (range) sert aux rencontres : deux messagers à portée l'un de l'autre peuvent proposer une alliance (MESSENGER).
  messenger: { name: 'Messager', center: true, max: 1, cost: { wood: 120 }, recruit: null, hp: 75, speed: ARMY_SPEED * 3, range: 5, noAttack: true,
    desc: 'Un cavalier qui porte ta bannière : il ne se bat pas (75 PV), mais il va aussi vite qu\'un pilleur. Quand il rencontre le messager d\'un autre joueur (à 5 m l\'un de l\'autre), vous pouvez vous proposer une alliance de 10 minutes : vision partagée, vos armées ne s\'attaquent plus. Un seul à la fois : détruit, il se reconstruit au centre de commandement.' },
  workers: { name: 'Ouvriers', convoy: true, recruit: null, unitHp: 25, speed: 3, range: 0, noAttack: true,
    desc: 'Des ouvriers en route vers une ressource à exploiter : le chantier commence à leur arrivée.' },
};

/**
 * Étape 285 : les ALLIANCES, par les messagers. Quand deux messagers de joueurs différents sont à `range` m l'un de l'autre,
 * chacun des deux joueurs peut « Demander une alliance » ; l'autre a `requestMs` pour accepter ou refuser. Une alliance dure
 * `allianceMs` : vision partagée, leurs armées ne s'attaquent plus d'elles-mêmes ; elle ne change rien à la victoire (le dernier
 * joueur debout gagne). Attaquer son allié la rompt aussitôt (une trahison). Rompue ou finie, les deux mêmes joueurs doivent
 * attendre `cooldownMs` avant de se reproposer une alliance. Chaque joueur commence la partie avec un messager (`start`).
 */
export const MESSENGER = { spawnMin: 16, range: 5, allianceMs: 10 * MIN, requestMs: 15 * S, cooldownMs: 30 * S, start: true }; // (étape 342 : 10 min, 30 s avant de se reproposer)

// ---------- Canonniers ----------
export const ARCHER_RANGE = 15;    // m : zone d'influence des canonniers (12 m + 25 %)
export const ARCHER_RANGE_UP = 24; // m : avec l'amélioration « Portée des canonniers » (inchangée)
export const ARCHER_VOLLEY_S = ARMY_TYPES.archer.cadence; // une salve toutes les 2 s : chaque canonnier inflige ARMY_TYPES.archer.damage

// ---------- Tourelle mécanique ----------
export const TURRET_SHOT_S = 3;                              // une salve toutes les 3 s (équilibrage étape 100), à l'arrêt seulement
// Étape 154 : les dégâts des tirs arrivent À L'IMPACT (pas au départ) — même timing que le dessin des navigateurs
export const ARCHER_FLIGHT_S = 0;       // vol d'une salve de canonniers (étape 622 : tir direct — elle touche aussitôt ; avant : 1,1 s de boulets en cloche)
export const TURRET_SALVO = 4;          // obus par salve de la tourelle mécanique (les dégâts sont partagés entre eux)
export const TURRET_SALVO_GAP_S = 0.13; // écart entre deux obus d'une salve
export const TURRET_SHELL_SPEED = 40;   // m/s (vol d'un obus : au moins 0,22 s)
/**
 * Étape 462 : la tourelle ancienne d'Atlasien — `damage` par salve (partagés entre `shells` boulets regroupés), une salve toutes
 * les `shotS` s (0,85 × la cadence de la tourelle mobile), même en marche ; l'explosion touche TOUTES les armées ennemies dans
 * un rayon de `radius` m autour du point visé (et la cible elle-même, bâtiment compris).
 */
export const ANCIENT = { damage: 150, radius: 6, shotS: 3 / 0.85, shells: 6, gap: 0.06, rangeMult: 1.25, fly: 0 }; // (étape 465 : fly — le délai entre le tir et l'impact ; étape 469 : 0 — l'impact tout de suite, sans boulet)
export const TURRET_DAMAGE = 30;                             // dégâts d'une salve au niveau 1 (équilibrage étape 111)
export const TURRET_DAMAGE_PER_LEVEL = 15;                   // + 15 par niveau
export const TURRET_LEVEL_COST = { wood: 50, oil: 50 }; // un niveau de plus (étape 157)
export const TURRET_MAX_LEVEL = 30;                          // niveau maximum d'une tourelle mécanique
export const TURRET_RANGE_UP = 10;                           // « Portée de la tourelle mécanique » : + 10 m (30 → 40 m ; étape 468 — avant + 18 m)

/**
 * Étape 288 : le PILLAGE (les pilleurs, ex-saboteurs). Étape 320 : clic droit sur une EXPLOITATION ennemie, « Piller » : tant
 * que l'armée est à portée, la production de l'exploitation va au pilleur et plus à son propriétaire (une exploitation n'a qu'un
 * pilleur à la fois ; plusieurs exploitations pillées s'additionnent). Plus de pillage des centres de commandement.
 * (`rate`, `kinds` : l'ancien pillage des centres, inutilisés.)
 */
export const PILLAGE = { rate: 3, kinds: ['wood', 'coal', 'oil', 'uranium', 'crystal'] };
/**
 * Étape 381 : « DÉTOURNER » remplace le pillage. Des pilleurs à portée d'une exploitation ennemie qu'ils détournent en prennent
 * le CONTRÔLE au bout de CAPTURE_MS sans interruption (un minuteur au-dessus d'elle) : elle devient la leur (sa production,
 * ses PV). S'ils meurent, partent ou changent d'ordre, le minuteur s'arrête et repart de zéro la fois suivante. Détourner
 * l'exploitation d'un allié rompt l'alliance dès l'ordre donné.
 */
export const CAPTURE_MS = 20 * S;

// ---------- (ancien) capacité « Sabotage » des saboteurs : retirée à l'étape 288 ----------
export const SABOTAGE_MS = 30000;            // les exploitations ennemies dans la zone des saboteurs sont bloquées 30 s
export const SABOTAGE_COOLDOWN_MS = 60000;   // la capacité se recharge en 1 min (gratuite)
export const SABOTAGE_EXTRA_RANGE = 20;      // zone du sabotage : 20 m de plus que la zone d'influence des saboteurs (trait rouge continu)

// ---------- Géant irradié : séisme ----------
export const QUAKE_DPS = 75;            // dégâts par seconde aux bâtiments ennemis dans la zone du géant
export const QUAKE_MS = 10000;          // pendant 10 s
export const QUAKE_COOLDOWN_MS = 75000; // utilisable toutes les 1 min 15 s (étape 157)

// ---------- Améliorations (centre de commandement) ----------
/**
 * Améliorations achetées au centre de commandement. `cost` : ressources des stocks (étape 500 : plus d'or).
 *   cc2 / cc3 : niveau du centre (change son asset) ; reinforce : tous les PV des bâtiments du joueur × 2 (hors armées),
 *   y compris ceux construits plus tard.
 */
/** Étape 250 : « Augmentation vitesse des armées » — le multiplicateur de vitesse de chaque type d'armée (les ouvriers : aucun). */
export const ARMY_SPEED_BOOST = { infantry: 1.8, archer: 1.8, saboteur: 1.8, turret: 1.5, ancient: 1.5, troll: 1.5, mine: 1.25 }; // (étape 468 : × 1,8 ; tourelles et géant × 1,5 ; mine inchangée)

export const UPGRADES = {
  // ----- Niveaux du centre de commandement -----
  cc2: { name: 'Centre de commandement ⭐', cost: { wood: 100 }, /* (étape 344 : 75 or et 5 ouvriers, consommés ; puis 80 or ; étape 357 : 100 bois) */ fromLevel: 1,
    desc: 'Centre de commandement niveau 1 ⭐ : 750 PV, zone d\'influence de 43 m.' },
  cc3: { name: 'Centre de commandement ⭐⭐', cost: { wood: 150, coal: 150 }, fromLevel: 2,
    desc: 'Centre de commandement niveau 2 ⭐⭐ : 1000 PV, zone d\'influence de 58 m.' },
  cc4: { name: 'Centre de commandement ⭐⭐⭐', cost: { coal: 200, oil: 200 }, fromLevel: 3,
    desc: 'Centre de commandement niveau 3 ⭐⭐⭐ : 3000 PV, zone d\'influence de 74 m.' },
  cc5: { name: 'Centre de commandement ⭐⭐⭐⭐', cost: { oil: 250, uranium: 250 }, fromLevel: 4,
    desc: 'Centre de commandement niveau 4 ⭐⭐⭐⭐ : 4000 PV, zone d\'influence de 83 m.' },
  // ----- Niveau 2 -----
  reinforce: { name: 'Renforcer les exploitations', cost: { wood: 300 }, minLevel: 2, once: true, hpMult: 2, // hors centre
    desc: 'Double les PV de tes exploitations.' },
  armySpeed: { name: 'Augmentation vitesse des armées', cost: { wood: 400, coal: 150 }, minLevel: 2, once: true, speedMult: 2, // (speedMult : simple marqueur — le gain dépend du type, ARMY_SPEED_BOOST)
    desc: 'Tes armées se déplacent plus vite : × 1,8 (tourelles et géant : × 1,5).' }, // (étape 468)
  // (étape 288 : plus d'amélioration « Sabotage » — les saboteurs sont devenus les PILLEURS, PILLAGE)
  // ----- Niveau 3 -----
  archerRange: { name: 'Portée des canonniers', cost: { wood: 150, coal: 150, oil: 50 }, minLevel: 3, once: true, rangeMult: 2,
    desc: 'Portée des canonniers : 15 m → 24 m.' },
  towerRange: { name: 'Portée des tours d\'influence × 1,5', cost: { wood: 1250, oil: 275 }, minLevel: 3, once: true, towerRangeMult: 1.5,
    desc: 'Zone des tours d\'influence : 40 m → 60 m.' },
  towerArmor: { name: 'Renforcement des tours d\'influence', cost: { wood: 1000 }, minLevel: 3, once: true, towerHpMult: 2,
    desc: 'Double les PV des tours d\'influence (1000 → 2000).' },
  // ----- Niveau 4 -----
  // (étape 550 : plus d'amélioration « Mine explosive » — les mines d'exploration s'enterrent et explosent dès le départ)
  buryFast: { name: 'Vitesse enfouissement mine', cost: { wood: 150, oil: 75 }, minLevel: 4, once: true, // (étape 550)
    desc: 'Tes mines s\'enterrent en 1 s (au lieu de 5 s).' },
  armor: { name: 'Blindage des exploitations avancées', cost: { wood: 1000 }, minLevel: 4, once: true, hpMult: 2, requires: 'reinforce',
    desc: 'Double encore les PV de tes exploitations (× 4 en tout).' },
  turretRange: { name: 'Portée de la tourelle mécanique', cost: { wood: 1250, oil: 250 }, minLevel: 4, once: true,
    desc: 'Portée des tourelles : + 10 m (tourelle mécanique : 30 m → 40 m).' }, // (étape 468)
  // ----- Niveau 5 -----
  quake: { name: 'Séisme du géant irradié', cost: { wood: 850, uranium: 75 }, minLevel: 5, once: true,
    desc: 'Le géant peut déclencher un séisme : 75 dégâts/s pendant 10 s à tous les bâtiments proches, les tiens compris.' }, // (étape 445)
  nuke: { name: 'Foudre radioactive', cost: { wood: 3000, uranium: 150 }, minLevel: 5, once: true,
    desc: 'Le géant peut jeter une foudre radioactive : 1000 dégâts sur 50 m.' },
  antinuke: { name: 'Protection anti-foudre', cost: { wood: 2500, uranium: 150 }, minLevel: 5, once: true,
    desc: 'Protège tes bâtiments contre la foudre radioactive.' },
};

// ---------- Tours d'influence ----------
export const TOWER_MAX = Infinity;   // étape 120 : autant de tours qu'on veut (on ne peut plus les replacer)
export const TOWER_HP = 1000;
export const TOWER_RANGE = 40;       // m : rayon de sa zone d'influence (× 1,5 avec « Portée des tours d'influence » : 60 m)
export const TOWER_LEVEL = 3;        // centre de commandement niveau 3 requis
/** Prix d'une tour d'influence (étape 120 : fixe). */
export const TOWER_COST = { wood: 500 }; // (étape 157 : 250 or + 250 bois ; étape 500 : 500 bois)
export const TOWER_WORKERS = 10;    // étape 146 (étape 157 : 10) : ouvriers envoyés (en convoi) pour la construire — perdus (consommés) à l'arrivée

// ---------- Casernes (étapes 133 et 135) ----------
// Les armées se construisent dans une caserne (plus au centre de commandement) et apparaissent autour d'elle. Elle se pose
// comme une tour d'influence (dans sa zone, hors de celle des autres) et a sa propre zone d'influence.
// Étape 135 : une caserne suit l'évolution du centre de commandement de son joueur (niveaux 0 à 4) : son asset, ses PV max
// et sa zone grandissent avec lui. Prix progressif (en bois).
export const BARRACKS_COSTS = [60, 250];      // bois (étape 500 : avant, en or), selon le nombre de casernes déjà construites (étape 213 : la 1re 80 or ; étape 344 : 50 or ; puis 60 or ; étape 374 : deux casernes au plus — avant 5 : 500, 750, 1000 or ensuite)
export const BARRACKS_MAX = BARRACKS_COSTS.length;            // casernes par joueur, au plus (étape 374 : 2, en mode test comme en partie normale)
export const BARRACKS_HP_LEVELS = [750, 1000, 1250, 1500, 2000]; // PV max, selon le niveau du centre (0 à 4)
export const BARRACKS_RANGE_LEVELS = [5, 5, 5, 5, 5];   // m : rayon de sa zone d'influence, selon le niveau du centre (étape 213 : 15 → 5 m)
export const BARRACKS_WORKERS_LIST = [5, 10, 10, 10, 10]; /* (étape 344 : 2 pour la première ; puis 5) */ // ouvriers envoyés (en convoi) pour la construire, selon le nombre déjà construites (étape 213 : la 1re 5)
export const BARRACKS_WORKERS = 10;           // (étape 146 ; les suivantes)
export const BARRACKS_SPAWN = 16;           // m : les nouvelles armées apparaissent à cette distance au plus de la caserne
// Étape 162 : au dernier niveau du centre (⭐⭐⭐⭐), la caserne marche sur ses pattes d'araignée : elle se déplace comme une
// armée, n'importe où (même hors de toute zone d'influence), très lentement, et continue de produire en marchant.
export const BARRACKS_MOVE_LEVEL = 5;  // niveau du centre requis (5 = ⭐⭐⭐⭐)
export const BARRACKS_SPEED = 0.5;     // m/s (étape 166 : 1 → 0,5)

// ---------- Mines explosives ----------
export const MINE_MAX = 10;         // mines par joueur en même temps (prix constant)
export const MINE_RANGE = 10;       // m : zone d'influence (de déclenchement et d'explosion)
export const MINE_COST = { wood: 250, oil: 100 };
export const MINE_DAMAGE = 500;     // dégâts infligés à chaque armée ennemie dans sa zone quand elle explose (étape 98)
export const BURY_FAST_MS = 1000; // étape 550 : avec « Vitesse enfouissement mine »
export const BURY_MS = 5000;      // étape 236 : temps pour enterrer une mine d'exploration (elle creuse, encore visible)
export const MINE_HP = 50;          // PV d'une mine : elle peut être détruite une fois détectée

// ---------- Missile nucléaire et anti-missile ----------
export const NUKE_COST = { wood: 1500, uranium: 300 };
export const NUKE_DELAY_MS = BUILD_TIMES.nukeFlight; // il tombe 30 secondes après le lancement (temps « nuke »)
export const NUKE_RADIUS = 50;          // m
export const BOLT_MS = 10 * S;          // étape 221 : la foudre radioactive frappe pendant 10 s (NUKE_DAMAGE en tout, réparti)
export const NUKE_DAMAGE = 1000;        // à chaque armée et chaque bâtiment dans la zone (étape 221 : en tout, sur les 10 s de la foudre)
export const ANTINUKE_COST = { wood: 1250, uranium: 150 }; // un seul par bâtiment, rachetable une fois utilisé ou détruit

// ---------- Brouillard de guerre (étape 82) ----------
export const FOG = true;               // false : pas de brouillard (tout le monde voit tout)
export const VISION_EXPLOIT = 15;      // m : une exploitation voit autour d'elle (étape 157 : 15 m) — pas de zone d'influence
export const VISION_ARMY = 30;         // m : champ de vision de les guerriers, des canonniers et des saboteurs (étape 110), sans rapport avec
export const VISION_MINE_BURIED = 9;   // m : (étape 260) une mine enterrée voit encore autour d'elle — moins que debout (15 m)
                                       // leur zone d'influence (portée d'attaque) ; tourelle et troll : leur portée
export const VISION_TOWER_MIN = 15;    // m : une tour d'influence voit au moins à 15 m (même pendant qu'elle regrandit)
export const FOG_CELL = 4;             // m : taille d'une case de la carte « déjà explorée » (côté serveur)

// ---------- Noms affichés ----------
/** Noms des ressources de la carte (étiquettes au survol). */
export const RESOURCE_NAMES = { forest: 'Forêt', coal: 'Gisement de charbon', oil: 'Gisement de pétrole', uranium: "Gisement d'uranium", crystal: 'Cristaux luminescents' };
/** Noms des exploitations (une ressource exploitée). */
export const EXPLOITED_NAME = { forest: 'Scierie', coal: 'Mine de charbon', oil: 'Extracteur de pétrole', uranium: 'Centrale nucléaire', crystal: 'Foreuse à cristaux' }; // (étape 269 : + la foreuse à cristaux)
/** Noms des stocks (au singulier, puis au pluriel). */
export const STOCK_NAMES = { wood: 'bois', coal: 'charbon', oil: 'pétrole', uranium: 'uranium', crystal: 'cristal luminescent' };
export const STOCK_PLURAL = { wood: 'bois', coal: 'charbon', oil: 'pétrole', uranium: 'uranium', crystal: 'cristaux luminescents' };
