// Le Grand Pillage (étape 652) — le deuxième jeu du Biome Abondance. La carte générée (map-gen.js, la même graine que le
// serveur), dessinée avec les couches et les shaders de la Guerre des Dieux-Rois ; une caméra isométrique qui cadre toute l'île ;
// toujours le jour, sans musique.
// Étape 653 : chaque joueur pilote une TOURELLE MOBILE — Z Q S D (les touches à cette place sur un clavier QWERTY : W A S D)
// pour rouler (vers le haut, la gauche, le bas, la droite de l'écran), la souris pour viser, le clic gauche pour tirer.
// Étape 654 : une île deux fois plus petite (donc vue deux fois plus près), toute en herbe ; la molette zoome un peu (la caméra
// suit alors ma tourelle) ; le curseur est le point d'impact (dans la portée : le cercle autour de ma tourelle) ; la tourelle a
// de l'inertie (elle glisse jusqu'à l'arrêt) et sa tête tourne en douceur.
// Étape 655 : la souris ne fait qu'orienter la tête ; le tir part droit devant les canons, à portée (sans boulet : l'impact est
// immédiat), puis la tourelle recharge (une barre violette au-dessus d'elle) ; ses caractéristiques s'affichent à gauche.
// Étape 656 : la touche F (maintenue) rapproche puis éloigne le cercle de visée (en va-et-vient) dans la portée : le tir tombe
// dessus ; les caractéristiques ont des niveaux (1 à 50), montrés dans des cases colorées avec leur icône.
// Étape 657 : plus d'arc de sélection ni de cercle de portée (le cercle de visée, deux fois plus grand, suffit) ; plus d'aide en
// bas de l'écran : les touches sont dans les Paramètres (la roue crantée), où chacune se change d'un clic (keys.js).
// Étape 658 : le cercle de visée est l'arc de sélection (fin, non fermé, qui tourne) ; chaque joueur a sa ZONE DE DÉPART (un
// cercle fin à sa couleur, au bord de l'île), où sa tourelle apparaît ; au début d'un niveau, une barre traverse le haut de
// l'écran : le décompte, pendant lequel on ne peut ni rouler ni tirer.
// Étape 659 : le niveau s'annonce comme une phase de la Guerre (« Niveau 1 », avec son son) ; à la fin du décompte, les zones de
// départ s'effacent ; les MINES (l'araignée mécanique, aux yeux violets) courent sur l'île : un tir les détruit, elles explosent
// contre une tourelle ; ma jauge de vie au-dessus de ma tourelle ; deux caractéristiques de plus (PV, dégâts).
// Étape 660 : la FIN DE PARTIE (plus aucune tourelle debout) — « FIN DE PARTIE » pour tous, sur un voile sombre, et « Quitter la
// partie » (tout le monde revient au salon) ; à plusieurs, un joueur sans tourelle regarde les autres finir le niveau (spectateur).
// Étape 661 : les PV et les dégâts s'affichent tels quels (50, 10) — les autres caractéristiques, en niveaux ; pendant le
// décompte, les ennemis surgissent un par un (de l'échelle 0 à 1), chacun à son heure (spawnAt), jusqu'à la fin du décompte.
// Étape 712 : le décompte (5 s) ne montre rien ; les ennemis surgissent APRÈS, étalés sur 20 s, pendant que l'on joue déjà.
// Étape 662 : le BOOST — Espace (maintenu, ou un appui bref) : la tourelle va deux fois plus vite et sa réserve (la jauge de la
// case « Boost », à gauche) se vide ; des mines lâchent en mourant un bonus (pickups.js : l'icône en hologramme) qui la remplit.
// Ma tourelle bouge tout de suite, ici (mêmes règles que le serveur : engine/pillage.js), et le serveur vérifie sa position.
// L'interface autour (sortie, paramètres) vient du salon ; ici : plein écran, volume, la liste des joueurs.

import * as THREE from 'three';
import { terrainOf } from '../../biomes/abondance/map-gen.js';
import { GEARS_PER_KILL, BOSS_GEARS, MINE_BOSS, MINOTHOR, shellOn, TEST_LEVEL, BOOST_MULT, TURRET_STATS, DROP_CHANCE, GATLING, SHIELD, LIGHTNING, GIANT, separateTurret, pillageMap, levelRadius, stepTurret, turnHead, shotImpact, shotDistance, turretStats, boosted, BOOST_TAP_S, statValue, baseLevels, STAT_MAX_LEVEL, statMaxLevel, SEND_MS, START_ZONE_R, UPGRADE_COST, FOE_TURRET, GUNNER, startZones, UNIT_SCALE, SHADOW_OPACITY, METEOR, BOSS, LEVELS, mineRange } from '../../engine/pillage.js';
import { createIsland, GROUND_Y } from '../../biomes/abondance/island.js';
import { createOcean } from '../../biomes/abondance/ocean.js';
import { createFalls } from '../../biomes/abondance/falls.js';
import { noFog } from '../../biomes/abondance/fog-of-war.js';
import { createArmies } from '../../biomes/abondance/army.js';
import { createEffects } from '../../biomes/abondance/effects.js';
import { createSky } from '../../biomes/abondance/sky.js'; // (étape 736 : les météorites de la Guerre des Dieux-Rois)
import { loadKeys, createKeySettings, keyName } from './keys.js';
import { createPickups, BOOST_COLOR, BOOST_ICON, GATLING_COLOR, GATLING_ICON, SHIELD_COLOR, SHIELD_ICON, LIGHTNING_COLOR, LIGHTNING_ICON } from './pickups.js';
import { createShieldBubbles } from '../../biomes/abondance/shield-bubble.js'; // (étape 730 : le bouclier de Livion)
import { createShieldAura } from '../../biomes/abondance/shield-aura.js'; // (étape 730 : l'aura anti-foudre — les ennemis paralysés)
import { createBoostTrail } from './boost-trail.js';
import { rockPatches, createScenery } from './scenery.js'; // (étape 699 : le décor de l'île) // (étape 694 : la traînée de feu du boost)
import { SEL_RING_SPIN, SEL_RING_WIDTH } from '../../biomes/abondance/sel-ring.js';
import { setGameSettings } from '../../sound-settings.js';
import { createGrass, grassUniforms, makeGrassTexture, loadGrassQuality, grassSettings, GRASS_COUNTS, WIND_GLSL, GROUND_GRASS_GLSL } from './grass.js'; // (étape 791 : l'herbe animée)
import { createObstacles } from './obstacles.js'; // (étape 751 : les obstacles du niveau)
import { createJoystick, STICK_SIZE, STICK_DEAD } from './joystick.js'; // (étape 750 : la tablette — rouler au doigt ; étape 790 : et viser)
import { isTouchDevice } from '../../device.js';
import { colorFor } from '../shared/palette.js';
import { createFullscreenButton } from '../guerre-des-dieux-rois/hud/fullscreen.js';
import { createVolumeControl } from '../guerre-des-dieux-rois/hud/volume.js';
import { prewarmScene } from '../../biomes/abondance/prewarm.js'; // (étape 665 : l'écran de chargement prépare tout)
import { findPath, walkableAt } from '../../biomes/abondance/map-gen.js';
import { armyPosAt } from '../../biomes/abondance/zones.js';
import { createDevConsole } from '../guerre-des-dieux-rois/dev-console.js'; // (étape 664 : la console de développement — F4)
import { playSfx, playSfxHandle, preloadSfx, setAudioPaused, playMusic, preloadMusic, duckMusic, fadeEffects } from '../../sound.js';
import { createPauseUi } from '../guerre-des-dieux-rois/hud/pause.js'; // (étape 677 : la pause, comme dans la Guerre des Dieux-Rois)

const ELEVATION = Math.PI / 4; // la même vue que la Guerre : 45°, la carte alignée sur l'écran
const CAM_DISTANCE = 800;
const MARGIN = 8;              // m autour de l'île
const BOTTOM_EXTRA = 10;       // m de plus en bas : un peu de la roche qui pend sous l'île
const ZOOM_MIN = 0.85, ZOOM_MAX = 3.2; // la molette : un peu plus loin, bien plus près (1 = toute l'île à l'écran ; étape 794 : 1,6 → 3,2)
const ZOOM_STEP = 1.1;         // par cran de molette
const FOLLOW_ZOOM = 1.6;       // (étape 794 : à partir de ce zoom, la caméra est entièrement centrée sur ma tourelle)
// Étape 689 : la musique d'ambiance — les morceaux l'un après l'autre, en boucle (assets/audio/tourelle-shoot/musique/ : en
// ajouter un ici) ; baissée à MUSIC_DUCK entre deux niveaux (le niveau gagné, jusqu'au lancement du suivant)
const MUSIC = ['tourelle-shoot-001', 'tourelle-shoot-002'].map((f) => new URL(`../../../audio/tourelle-shoot/musique/${f}.mp3`, import.meta.url).href);
const MUSIC_DUCK = 0.3;
// Étape 744 : la musique du BOSS FINAL (le niveau du boss : LEVELS[].boss) — à la place des autres, en fondu, tant qu'on y est
const MUSIC_BOSS = new URL('../../../audio/tourelle-shoot/musique/anvil-heartbeat.mp3', import.meta.url).href;
const MUSIC_SWITCH_S = 1.5;
const levelName = (n) => (n === TEST_LEVEL ? 'Niveau test' : `Niveau ${n}`); // (étape 763 : le niveau test, le niveau 0)
/** Étape 775 : le numéro du boss d'un niveau (1 : la mine géante du niveau 10…), ou 0 — les niveaux à boss, dans l'ordre. */
const bossNumber = (n) => { const d = LEVELS[(n ?? 0) - 1]; return d && (d.boss || d.mineBoss) ? LEVELS.slice(0, n).filter((l) => l.boss || l.mineBoss).length : 0; };
/** Étape 785 : le nom du boss d'un niveau (« Minothor »…), ou '' — à l'annonce du niveau, dans sa jauge. */
const bossNameOf = (n) => { const d = LEVELS[(n ?? 0) - 1]; return d?.boss ? 'Géant obscur' : d?.mineBoss ? 'Minothor' : ''; };
const musicFor = (n) => (LEVELS[(n ?? 1) - 1]?.boss || LEVELS[(n ?? 1) - 1]?.mineBoss ? MUSIC_BOSS : MUSIC); // (étape 756 : la mine géante aussi)
// Étape 690 : l'apparition d'un ennemi pendant le décompte — un « pop » tiré au hasard parmi ceux-ci
const SFX_POPS = ['pop_00', 'pop_01', 'pop_02'].map((f) => new URL(`../../../audio/tourelle-shoot/effets/${f}.mp3`, import.meta.url).href);
// Étape 691 : le moteur de ma tourelle — en boucle tant qu'elle roule (une touche de déplacement tenue), un des deux sons tiré au
// hasard à chaque déplacement ; une touche relâchée : il s'éteint en fondu rapide (MOTOR_FADE_S)
const SFX_MOTORS = ['tourelle-mecanique', 'tourelle-mecanique-2'].map((f) => new URL(`../../../audio/tourelle-shoot/effets/${f}.mp3`, import.meta.url).href);
const MOTOR_FADE_S = 0.18;
// Étape 693 : le boost — en boucle tant qu'il agit (touche tenue, réserve non vide), puis le même fondu rapide
const SFX_BOOST = new URL('../../../audio/tourelle-shoot/effets/boost_00.mp3', import.meta.url).href;
// Étape 692 : le tir — un des deux sons, tiré au hasard à chaque tir (assets/audio/tourelle-shoot/effets/)
// Étape 696 : l'attaque des armées ennemies, comme dans la Guerre — en boucle tant qu'elles attaquent une tourelle (les
// FIGHT_MAX plus proches de ma tourelle), un son par sorte
const SFX_FIGHT = {
  infantry: new URL('../../../audio/abondance/effets/guerrier-attaque.mp3', import.meta.url).href,
  saboteur: new URL('../../../audio/abondance/effets/saboteur-attaque.mp3', import.meta.url).href,
  archer: new URL('../../../audio/abondance/effets/canonnier-tir.mp3', import.meta.url).href,
  troll: new URL('../../../audio/abondance/effets/seisme.mp3', import.meta.url).href, // (étape 723 : le séisme d'un géant)
};
const FIGHT_MAX = 3;
const SFX_BALL_BOOMS = ['destruction-1', 'destruction-2'].map((f) => new URL(`../../../audio/abondance/effets/${f}.mp3`, import.meta.url).href); // (étape 768 : l'impact d'un boulet de tourelle ennemie ; étape 769 : l'un des deux, au hasard)
const SFX_SHOTS = ['tourelle-mobile-tir', 'tourelle-ancienne-tir'].map((f) => new URL(`../../../audio/tourelle-shoot/effets/${f}.mp3`, import.meta.url).href);
const SFX_LEVEL = new URL('../../../audio/abondance/ui/annonce-phase.mp3', import.meta.url).href;          // (étape 659 : comme une phase de la Guerre)
const SFX_MINE_BOOM = new URL('../../../audio/abondance/effets/mine-explosion.mp3', import.meta.url).href;
const SFX_ROCK_DOWN = new URL('../../../audio/abondance/effets/rocher-detruit.mp3', import.meta.url).href; // (étape 751 : un obstacle détruit — le rocher…)
const SFX_RUBBLE = ['destruction-1', 'destruction-2'].map((f) => new URL(`../../../audio/abondance/effets/${f}.mp3`, import.meta.url).href); // (… un monument, une forêt)
const SFX_MINE_DOWN = new URL('../../../audio/abondance/effets/mine-destruction.mp3', import.meta.url).href;
const SFX_TURRET_DOWN = new URL('../../../audio/abondance/effets/tourelle-destruction.mp3', import.meta.url).href;
const SFX_PICKUP = new URL('../../../audio/abondance/effets/livion-bouclier-on.mp3', import.meta.url).href; // (étape 662 : un bonus ramassé)
// Étape 730 : le bouclier (les sons du bouclier de Livion), l'éclair (celui de la protection anti-foudre)
const SFX_SHIELD_ON = new URL('../../../audio/abondance/effets/livion-bouclier-on.mp3', import.meta.url).href;
const SFX_SHIELD_BREAK = new URL('../../../audio/abondance/effets/livion-bouclier-break.mp3', import.meta.url).href;
const SFX_ANTIBOLT = new URL('../../../audio/abondance/effets/anti-foudre.mp3', import.meta.url).href;
const SHIELD_R = 5, SHIELD_H = 9;
// Étape 731 : le mitraillage — son propre son, en boucle tant qu'il tire (clic maintenu, jauge non vide), avec un fondu à l'entrée
// et à la sortie ; ses tirs ne jouent plus le son d'un tir normal
// (étape 736 : l'impact d'une météorite ; étape 746 : tiré au hasard parmi les sons de la liste — un autre fichier, une ligne de plus —,
// et sa hauteur varie à chaque fois : METEOR_RATE)
const SFX_METEORS = ['meteore-impact'].map((f) => new URL(`../../../audio/abondance/effets/${f}.mp3`, import.meta.url).href);
const METEOR_RATE = [0.85, 1.15];
const SFX_BOLT = new URL('../../../audio/abondance/effets/foudre-radioactive.mp3', import.meta.url).href; // (étape 738 : la foudre radioactive du boss)
const SFX_GATLING = new URL('../../../audio/tourelle-shoot/effets/mitraillage.mp3', import.meta.url).href;
const GATLING_FADE_IN_S = 0.12, GATLING_FADE_OUT_S = 0.3; // m : le dôme autour de la tourelle
const SFX_STAT_UP = new URL('../../../audio/abondance/ui/notification.mp3', import.meta.url).href; // (étape 669 : une capacité augmentée)
const SFX_GEARS = new URL('../../../audio/abondance/ui/achat.mp3', import.meta.url).href;         // (… des roues crantées gagnées)
const SFX_GIANT_DOWN = new URL('../../../audio/abondance/effets/geant-mort.mp3', import.meta.url).href;            // (étape 742 : un géant détruit…)
const SFX_GIANT_DOWN_DARK = new URL('../../../audio/abondance/effets/geant-mort-obscur.mp3', import.meta.url).href; // (… un géant obscur, le boss)
const SFX_WARRIOR_DOWN = new URL('../../../audio/abondance/effets/armee-mort.mp3', import.meta.url).href;      // (… une armée de guerriers détruite)
const ENEMY_COLOR = '#b44dff'; // les yeux des mines ennemies
const ZONE_FADE_MS = 1500;     // (étape 659 : les zones de départ s'effacent après le décompte)

const r2 = (v) => Math.round(v * 100) / 100;
const fr = (v, digits = 1) => Number(v.toFixed(digits)).toLocaleString('fr-FR'); // (11,3 — la virgule française)
const AIM_R = 2.2; // m : le rayon du cercle de visée
const BAR_Y = 9.8; // m : la hauteur de la barre de recharge, au-dessus de la tête de la tourelle
const AIM_SWEEP_S = 1.2; // s pour aller d'un bout à l'autre
const AIM_WIDTH = SEL_RING_WIDTH * 2, AIM_SPIN = SEL_RING_SPIN * 2; // (étape 659 : le trait deux fois plus épais, deux fois plus vite)
const AIM_DASHES = 16, AIM_DASH_FILL = 0.55; // (étape 708 : le cercle de visée ENTIER, en pointillé — 16 tirets, 55 % de trait)
/** Étape 708 : un cercle à plat (plan xz) en pointillé, de rayon extérieur r et de trait `width`. */
function dashedRingGeometry(r, width, dashes = AIM_DASHES, fill = AIM_DASH_FILL) {
  const pos = [], idx = [], seg = 6, step = (Math.PI * 2) / dashes, r0 = r - width, r1 = r;
  for (let d = 0; d < dashes; d++) {
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = d * step + (i / seg) * step * fill, c = Math.cos(a), sn = Math.sin(a);
      pos.push(c * r0, 0, -sn * r0, c * r1, 0, -sn * r1);
      if (i < seg) { const j = base + i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
// Étape 656 : les caractéristiques montrées (dans cet ordre) : leur nom, leurs couleurs (le dégradé), leur icône, la valeur réelle
const svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
/** Étape 706 : la roue crantée en 2D (10 dents), dorée — pour l'infobulle des boutons « +1 » ; étape 779 : aussi le rouage en haut à droite, qui tourne. */
const GEAR_SVG = (() => {
  const teeth = 10, step = (Math.PI * 2) / teeth, rOut = 11, rIn = 8.6, pts = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [t, r] of [[a, rIn], [a + step * 0.12, rOut], [a + step * 0.42, rOut], [a + step * 0.54, rIn], [a + step * 0.77, rIn]]) pts.push(`${(12 + Math.cos(t) * r).toFixed(2)},${(12 + Math.sin(t) * r).toFixed(2)}`);
  }
  return `<svg viewBox="0 0 24 24" width="18" height="18" style="display:block"><path fill-rule="evenodd" fill="#ffc63a" stroke="#8a5a14" stroke-width=".8" stroke-linejoin="round" d="M${pts.join('L')}Z M15.3,12a3.3,3.3 0 1,0 -6.6,0a3.3,3.3 0 1,0 6.6,0Z"/></svg>`;
})();
const STAT_UI = [
  { key: 'range', label: 'Portée', c1: '#ea580c', c2: '#fbbf24', icon: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>'), real: (v) => `${fr(v)} m` },
  { key: 'reload', label: 'Recharge', c1: '#6d28d9', c2: '#c084fc', icon: svg('<path d="M7 3h10M7 21h10"/><path d="M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>'), real: (v) => `${fr(v, 2)} s entre deux tirs` },
  { key: 'speed', label: 'Vitesse', c1: '#0e7490', c2: '#22d3ee', icon: svg('<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>'), real: (v) => `${fr(v, 2)} m/s` },
  // (étape 753 : les dégâts d'un tir, améliorables — en rouge ; la valeur telle quelle, comme les PV)
  { key: 'damage', raw: true, label: 'Dégâts', c1: '#991b1b', c2: '#ef4444', icon: svg('<path d="M12 2l2.2 5.6 5.8-2.4-2.4 5.8L22 12l-4.4 1.8 2.4 5.8-5.8-2.4L12 22l-2.2-4.8-5.8 2.4 2.4-5.8L2 12l4.4-1.8-2.4-5.8 5.8 2.4z"/>'), real: (v) => `${fr(v, 0)} PV par tir` },
  { key: 'boost', gauge: true, active: true, label: 'Boost', c1: '#4338ca', c2: BOOST_COLOR, icon: svg(`<path d="${BOOST_ICON}"/><path d="M8 22h8"/>`), real: (v) => `réserve de ${fr(v, 1)} s — vitesse × ${BOOST_MULT} (Espace, ou la case tenue)` }, // (étape 732 : × BOOST_MULT)
  // (étape 730 : les capacités actives ramassées — le mitraillage (une jauge), le bouclier et l'éclair (des charges, une touche))
  { key: 'gatling', gauge: true, active: true, power: true, label: 'Mitraillage', c1: '#9a3412', c2: GATLING_COLOR, icon: svg(`<path d="${GATLING_ICON}"/>`) },
  { key: 'shield', active: true, power: true, label: 'Bouclier', c1: '#155e75', c2: SHIELD_COLOR, icon: svg(`<path d="${SHIELD_ICON}"/>`) },
  { key: 'lightning', active: true, power: true, label: 'Éclair', c1: '#854d0e', c2: LIGHTNING_COLOR, icon: svg(`<path d="${LIGHTNING_ICON}"/>`) },
  { key: 'hp', raw: true, label: 'Points de vie', c1: '#15803d', c2: '#4ade80', /* (étape 756 : en vert) */ icon: svg('<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/>'), real: (v) => `${fr(v, 0)} PV` },
];

function defaultRendererFactory(canvas) {
  return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
}

export async function createGame({ container, game = {}, onDrive, onFire, onUpgradeStat, onGiveGears, onUsePower, onNextLevel, onCloseGame, onRetry, onCheat, onPause, onResume, onClientLog, rendererFactory = defaultRendererFactory } = {}) {
  // ----- La carte -----
  // (étape 683 : l'île grandit au fil des niveaux — la carte du niveau en cours, refaite quand son rayon change : setMapFor)
  let mapRadius = levelRadius(game.level ?? 1);
  let map = pillageMap(game.seed ?? 1, mapRadius);
  let terrain = terrainOf(map);
  // (étape 699 : le décor — des taches de sol rocheux, dessinées par le sol de l'île ; puis champignons et cailloux, plus bas)
  const decorOf = (m) => { const zones = startZones(m); return { zones, patches: rockPatches(game.seed ?? 1, mapRadius, zones, START_ZONE_R) }; };
  let decor = decorOf(map);
  terrain.ROCKS = decor.patches;

  // ----- Rendu -----
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.style.cursor = 'crosshair';
  canvas.tabIndex = 0; // (le clavier)
  const touchUi = isTouchDevice(); // (étape 750 : une tablette — le joystick, et pas de touches dans les libellés)
  canvas.style.touchAction = 'none'; // (étape 750 : au doigt, l'écran ne défile ni ne zoome — on vise, on tire)
  const renderer = rendererFactory(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const txt = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].map((t) => (t ?? '').trim()).filter(Boolean).join(' / ');
    console.error('THREE.WebGLProgram : erreur de shader', txt);
    try { onClientLog?.('shader', txt.slice(0, 700)); } catch { /* rien */ }
  };
  container.replaceChildren(canvas);
  container.classList.add('dn-void'); // (l'île flotte dans le vide, devant l'image de fond)

  const scene = new THREE.Scene();
  // Étape 791 : l'HERBE — le sol animé par le vent (island.js) et des touffes qui se balancent (grass.js) ; réglable (Paramètres)
  let grassQuality = loadGrassQuality(touchUi);
  const grassU = grassUniforms(), grassTex = makeGrassTexture(game.seed ?? 1);
  grassU.uGrassAnim.value = grassQuality === 'off' ? 0 : 1;
  const grassGround = { texture: grassTex, uniforms: grassU, glsl: WIND_GLSL, apply: GROUND_GRASS_GLSL };
  let island = createIsland(terrain, { grass: grassGround });
  const sceneryOf = () => createScenery({ seed: game.seed ?? 1, radius: mapRadius, starts: decor.zones, startR: START_ZONE_R, groundY: GROUND_Y, patches: decor.patches, blockers: map.obstacles ?? [] }); // (étape 794 : rien sous les bâtiments neutres)
  let scenery = sceneryOf();
  scene.add(scenery.group);
  const hasWater = (map.LAKES?.length ?? 0) + (map.RIVERS?.length ?? 0) > 0; // (étape 654 : l'île du Grand Pillage n'en a plus)
  const ocean = hasWater ? createOcean({ outline: terrain.smooth(map.WATER_OUTER), holes: (map.WATER_HOLES ?? []).map((h) => terrain.smooth(h)), terrain }) : null;
  const falls = hasWater ? createFalls(terrain) : null;
  scene.add(island.group, island.under);
  if (ocean) scene.add(ocean.mesh, falls.group);
  scene.add(new THREE.HemisphereLight(0xdff3ff, 0x4a6b3a, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-60, 110, 80);
  scene.add(sun);
  const effects = createEffects({ scene, groundY: GROUND_Y });
  const boostTrails = new Map(); // (étape 694 : id de la tourelle -> sa traînée de feu ; étape 695 : celles des autres aussi)
  const boostSeen = new Map(), otherBoostSfx = new Map(); // (étape 695 : id -> heure du dernier boost reçu ; le son de leur boost)
  const BOOST_SEEN_MS = 400;
  const fightSfx = new Map(); // (étape 696 : clé -> le son d'une armée qui attaque)
  const pickups = createPickups({ scene, groundY: GROUND_Y }); // (étape 662 : les bonus au sol)
  // Étape 751 : les OBSTACLES du niveau — montrés, et connus de la carte (ma conduite, mes tirs : comme le serveur)
  const obstacles = createObstacles(scene);
  let obstacleList = [];
  let grass = null; // (étape 791 : les touffes — créées plus bas, une fois l'île en place)
  const grassInside = (x, z) => { const k = 1 - 2.2 / Math.max(1, Math.hypot(x, z)); return walkableAt(map, x * k, z * k) && walkableAt(map, x / k, z / k); }; // (étape 792 : sur la terre ferme, à ~2 m du bord)
  /** Étape 791 : pas d'herbe dans les zones de départ, sous les bâtiments neutres, sur les taches de roche. */
  const grassAvoid = () => [...decor.zones.map(([x, z]) => [x, z, START_ZONE_R + 1.5]), ...obstacleList.map((o) => [o.x, o.z, (o.r ?? 3) + 0.6]), ...(decor.patches ?? []).map((q) => [q.x, q.z, q.r + 0.4])];
  const setObstacles = (list) => {
    const before = new Set(obstacleList.map((o) => o.id));
    obstacleList = list ?? []; map.obstacles = obstacleList; obstacles.set(obstacleList); grass?.setAvoid(grassAvoid());
    if (obstacleList.some((o) => !before.has(o.id))) { scene.remove(scenery.group); scenery.dispose(); scenery = sceneryOf(); scene.add(scenery.group); } // (étape 794 : de nouveaux bâtiments — le décor refait sans ce qu'ils recouvrent ; un bâtiment détruit laisse la place nette)
  };
  setObstacles(game.obstacles);
  grass = createGrass({ radius: mapRadius * 1.25, groundY: GROUND_Y, seed: game.seed ?? 1, count: 0, uniforms: grassU, inside: grassInside, ground: island.ground });
  grass.setAvoid(grassAvoid()); grass.setCount(GRASS_COUNTS[grassQuality]);
  scene.add(grass.mesh);
  pickups.set(game.pickups ?? []);
  preloadMusic([...MUSIC, MUSIC_BOSS]);
  duckMusic(1, 0);
  playMusic(musicFor(game.level)); // (étape 689 : dès l'entrée dans la partie ; étape 744 : celle du boss à son niveau)
  // (étape 730 : les boucliers — posés au niveau du sol ; les ennemis paralysés par l'éclair — l'aura anti-foudre, plus dense)
  const shieldRoot = new THREE.Group();
  shieldRoot.position.y = GROUND_Y;
  scene.add(shieldRoot);
  const shieldFx = createShieldBubbles({ scene: shieldRoot });
  preloadSfx([SFX_ROCK_DOWN, ...SFX_RUBBLE, SFX_BOLT, ...SFX_METEORS, SFX_GATLING, SFX_SHIELD_ON, SFX_SHIELD_BREAK, SFX_ANTIBOLT, SFX_BOOST, ...SFX_MOTORS, ...SFX_POPS, SFX_PICKUP, ...SFX_SHOTS, SFX_LEVEL, SFX_MINE_BOOM, SFX_MINE_DOWN, SFX_TURRET_DOWN, SFX_WARRIOR_DOWN, SFX_GIANT_DOWN, SFX_GIANT_DOWN_DARK, ...Object.values(SFX_FIGHT)]); // (étape 723 : les sons des attaques, le séisme compris)

  // ----- Caméra : toute l'île à l'écran (zoom 1) ; la molette zoome un peu, la caméra suit alors ma tourelle -----
  let box = terrain.landBounds();
  let cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, CAM_DISTANCE * 4);
  const stunAura = createShieldAura({ scene, camera, groundY: GROUND_Y, bolts: 9, period: 0.9, show: 0.3, size: 3 }); // (étape 730 : l'aura anti-foudre, plus dense)
  const fit = { half: 1, top: 1, bottom: 1 }; // le cadre de l'île entière (zoom 1), en m à l'écran autour de son centre
  let zoom = 1, zoomGoal = 1;
  const focus = new THREE.Vector2(cx, cz); // le point du sol au centre de l'écran
  function resize() {
    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);
    renderer.setSize(width, height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    const halfW = (box.maxX - box.minX) / 2 + MARGIN;
    let top = ((cz - box.minZ) * Math.sin(ELEVATION)) + MARGIN, bottom = ((box.maxZ - cz) * Math.sin(ELEVATION)) + MARGIN + BOTTOM_EXTRA;
    let half = halfW;
    const aspect = width / height;
    if (2 * halfW / (top + bottom) > aspect) { const add = (2 * halfW / aspect - (top + bottom)) / 2; top += add; bottom += add; } // (fenêtre haute : de l'air en haut et en bas)
    else half = ((top + bottom) * aspect) / 2; // (fenêtre large : de l'air sur les côtés)
    Object.assign(fit, { half, top, bottom });
    placeCamera();
  }
  /** Étape 683 : la carte du niveau `n` (l'île grandit) — l'île refaite, la caméra recadrée sur elle. */
  function setMapFor(n) {
    const radius = levelRadius(n);
    if (radius === mapRadius) return;
    mapRadius = radius;
    map = pillageMap(game.seed ?? 1, radius);
    map.obstacles = obstacleList; // (étape 751)
    terrain = terrainOf(map);
    decor = decorOf(map); terrain.ROCKS = decor.patches; // (étape 699)
    scene.remove(island.group, island.under, scenery.group);
    island.dispose(); scenery.dispose();
    island = createIsland(terrain, { grass: grassGround }); // (étape 791)
    scenery = sceneryOf();
    scene.add(island.group, island.under, scenery.group);
    if (grass) { scene.remove(grass.mesh); grass.dispose(); grass = createGrass({ radius: mapRadius * 1.25, groundY: GROUND_Y, seed: game.seed ?? 1, count: 0, uniforms: grassU, inside: grassInside, ground: island.ground }); grass.setAvoid(grassAvoid()); grass.setCount(GRASS_COUNTS[grassQuality]); scene.add(grass.mesh); } // (étape 791)
    box = terrain.landBounds();
    cx = (box.minX + box.maxX) / 2; cz = (box.minZ + box.maxZ) / 2;
    focus.set(cx, cz);
    resize();
  }
  /** La caméra au-dessus de `focus`, au zoom courant. */
  function placeCamera() {
    Object.assign(camera, { left: -fit.half / zoom, right: fit.half / zoom, top: fit.top / zoom, bottom: -fit.bottom / zoom });
    camera.updateProjectionMatrix();
    camera.position.set(focus.x, Math.sin(ELEVATION) * CAM_DISTANCE, focus.y + Math.cos(ELEVATION) * CAM_DISTANCE);
    camera.lookAt(focus.x, 0, focus.y);
    camera.updateMatrixWorld(true);
  }

  // ----- Les joueurs -----
  let myId = null;
  const spawnOf = {};
  const colorOf = (id) => (id === 'enemy' ? ENEMY_COLOR : colorFor(spawnOf[id] ?? 1, true)); // (étape 760 : les couleurs assombries — contraste sur l'herbe)
  // Étape 669 : en haut à droite, mes roues crantées (à la place de la liste des joueurs) — la roue dorée en 3D, et leur nombre
  const side = document.createElement('div');
  side.className = 'gp-gears';
  side.title = `Rouages — ${GEARS_PER_KILL} par ennemi détruit, pour celui qui l’a détruit (un boss : ${BOSS_GEARS} à chaque joueur) ; ${UPGRADE_COST} pour augmenter une capacité passive`; // (étape 719 ; étape 779 : « rouages »)
  side.style.cssText = 'position:absolute;top:.9rem;right:1rem;z-index:12;display:flex;align-items:center;gap:.1rem;color:#ffe7a6;pointer-events:none';
  // (étape 779 : le rouage en SVG plat, qui tourne sur lui-même — plus de petite scène 3D)
  const gearSlot = document.createElement('div');
  gearSlot.className = 'gp-gear-icon';
  gearSlot.innerHTML = GEAR_SVG;
  const gearCount = document.createElement('strong');
  gearCount.className = 'gp-gear-count';
  gearCount.style.cssText = 'font-size:1.15rem;font-weight:800;line-height:1;min-width:1.5ch;padding:.6rem 1.15rem;border-radius:999px;background:rgba(10,12,24,.62);border:1px solid rgba(255,214,120,.45);box-shadow:0 3px 12px rgba(0,0,0,.4);text-shadow:0 1px 3px rgba(0,0,0,.6);font-variant-numeric:tabular-nums';
  gearCount.textContent = '0';
  // Étape 722 : le niveau en cours, juste à droite des roues crantées
  const levelTag = document.createElement('strong');
  levelTag.style.cssText = gearCount.style.cssText + ';margin-left:.5rem;white-space:nowrap';
  levelTag.textContent = levelName(game.level ?? 1) + (bossNumber(game.level ?? 1) ? ` · Boss ${bossNumber(game.level ?? 1)}` : ''); // (étape 775)
  side.append(gearSlot, gearCount, levelTag);
  let gears = 0;

  // En haut à gauche : plein écran, volume, puis la sortie et les paramètres du salon (rendus à leur place à la fin)
  // Étape 706 : l'infobulle des boutons « +1 » / « +10 » — seulement le prix, et l'icône de la roue crantée (une infobulle du
  // navigateur ne montre pas d'image) ; celle de la case (title) se tait pendant ce temps
  const costTip = document.createElement('div');
  costTip.style.cssText = 'position:fixed;z-index:50;pointer-events:none;display:none;align-items:center;gap:.3rem;padding:.25rem .55rem;border-radius:8px;background:rgba(10,12,24,.88);border:1px solid rgba(255,214,120,.45);color:#fff;font-weight:800;font-size:.95rem;line-height:1;box-shadow:0 3px 12px rgba(0,0,0,.4);font-variant-numeric:tabular-nums;white-space:nowrap';
  container.append(costTip);
  let costTipFor = null;
  function showCostTip(btn, box) {
    costTipFor = btn;
    if (box.title) { box.dataset.tip = box.title; box.title = ''; }
    if (btn.dataset.max) costTip.textContent = 'Niveau maximum';
    else costTip.innerHTML = `<span>${UPGRADE_COST}</span>${GEAR_SVG}`;
    const r = btn.getBoundingClientRect();
    costTip.style.display = 'flex';
    costTip.style.left = `${r.right + 8}px`;
    costTip.style.top = `${r.top + r.height / 2 - costTip.offsetHeight / 2}px`;
  }
  function hideCostTip(box) {
    costTipFor = null;
    costTip.style.display = 'none';
    if (box && box.dataset.tip) { box.title = box.dataset.tip; delete box.dataset.tip; }
  }
  const topLeft = document.createElement('div');
  topLeft.className = 'dn-topleft';
  const topRow = document.createElement('div');
  topRow.className = 'dn-topleft-row';
  const fullscreen = createFullscreenButton();
  const volume = createVolumeControl();
  // Étape 677 : la PAUSE — un joueur la met pour tout le monde ; seuls l'hôte et ce joueur peuvent relancer (hud/pause.js)
  const playerNames = new Map();
  let pauseInfo = null, pausedAt = null, resumePending = false; // (pausedAt : l'heure du serveur, figée pendant la pause)
  const pauseUi = createPauseUi({
    onPause: () => onPause?.(), onResume: () => onResume?.(),
    nameOf: (id) => playerNames.get(id) ?? null, colorOf: (id) => colorOf(id),
  });
  topRow.append(fullscreen.element, pauseUi.button, volume.element);
  const gameActions = document.querySelector('#game-view .game-actions');
  const gameActionsHome = gameActions?.parentElement ?? null;
  if (gameActions) { gameActions.classList.add('is-docked'); topRow.append(gameActions); }
  // Étape 656 : les caractéristiques de ma tourelle, sous les boutons — une case par caractéristique (son icône, sa couleur, son
  // niveau de 1 à 50 ; la valeur réelle au survol)
  const stats = document.createElement('div');
  stats.className = 'gp-stats';
  stats.style.cssText = 'display:flex;flex-direction:column;gap:.4rem;width:15.5rem';
  // (étape 669 : deux parties — les capacités passives, que l'on augmente, puis les capacités actives : le boost, pour l'instant)
  const heading = (text) => {
    const h = document.createElement('div');
    h.textContent = text;
    h.style.cssText = 'margin:.35rem 0 0 .2rem;font-size:.68rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.82);text-shadow:0 1px 3px rgba(0,0,0,.7)';
    return h;
  };
  const passiveHead = heading('Capacités passives'), activeHead = heading('Capacités actives');
  stats.append(passiveHead);
  const ordered = [...STAT_UI.filter((u) => !u.active), ...STAT_UI.filter((u) => u.active)];
  const statBoxes = ordered.map((u) => {
    if (u === ordered.find((q) => q.active)) stats.append(activeHead);
    const box = document.createElement('div');
    box.className = `gp-stat gp-stat-${u.key}`;
    box.style.cssText = `display:flex;align-items:center;gap:.6rem;padding:.4rem .6rem .45rem .45rem;border-radius:12px;color:#fff;background:linear-gradient(100deg,${u.c1} 0%,${u.c2}cc 70%,${u.c2}66 100%);border:1px solid ${u.c2};box-shadow:0 3px 10px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.3);text-shadow:0 1px 2px rgba(0,0,0,.45)`;
    const icon = document.createElement('div');
    icon.innerHTML = u.icon;
    icon.style.cssText = `flex:none;display:grid;place-items:center;width:2.1rem;height:2.1rem;border-radius:50%;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.45)`;
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;min-width:0';
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:.5rem';
    const label = document.createElement('span');
    label.textContent = u.label;
    label.style.cssText = 'font-size:.78rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    const value = document.createElement('span');
    value.style.cssText = 'font-size:1.15rem;font-weight:800;line-height:1';
    top.append(label, value);
    const bar = document.createElement('div');
    bar.style.cssText = 'margin-top:.3rem;height:4px;border-radius:99px;background:rgba(0,0,0,.3);overflow:hidden';
    const fill = document.createElement('div');
    fill.style.cssText = 'height:100%;border-radius:99px;background:#fff;opacity:.9';
    bar.append(fill);
    body.append(top, bar);
    box.append(icon, body);
    let plus = null;
    if (!u.active) { // (étape 669 : « +1 », contre UPGRADE_COST roues crantées)
      plus = document.createElement('button');
      plus.type = 'button';
      plus.tabIndex = -1; // (jamais le focus : Espace, c'est le boost)
      plus.textContent = u.key === 'hp' ? `+${fr(TURRET_STATS.hp.step, 0)}` : '+1'; // (étape 732 : les PV — ce qu'un niveau en donne) // (étape 671 : sans le prix dessous — il est dans l'infobulle ; étape 688 : les PV, +10 d'un coup)
      plus.style.cssText = 'flex:none;pointer-events:auto;display:flex;align-items:center;justify-content:center;font-size:1rem;font-weight:800;line-height:1;width:2.6rem;height:2.4rem;padding:0;border-radius:9px;cursor:pointer;color:#fff;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.55);text-shadow:0 1px 2px rgba(0,0,0,.5);transition:transform .08s,background .15s,opacity .15s';
      plus.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
      plus.addEventListener('pointerenter', () => showCostTip(plus, box)); // (étape 706 : le prix seul, avec la roue crantée)
      plus.addEventListener('pointerleave', () => hideCostTip(box));
      plus.addEventListener('click', (e) => { e.preventDefault(); if (plus.dataset.off) return; plus.style.transform = 'scale(.9)'; setTimeout(() => { plus.style.transform = ''; }, 90); onUpgradeStat?.(u.key); });
      box.append(plus);
    }
    stats.append(box);
    return { u, box, label, value, fill, plus };
  });
  // Étape 750 : les capacités actives se déclenchent aussi en appuyant sur leur case (la tablette — et l'ordinateur) : le
  // bouclier, l'éclair d'un appui ; le boost tant que la case est tenue
  for (const { u, box } of statBoxes) {
    if (!u.active) continue; // (étape 756 : le mitraillage aussi — tenu, il tire)
    box.style.cursor = 'pointer'; box.style.pointerEvents = 'auto'; box.style.touchAction = 'none';
    box.style.userSelect = box.style.webkitUserSelect = 'none';
    const press = (on) => { box.style.transform = on ? 'scale(.96)' : ''; };
    box.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      press(true);
      if (u.key === 'boost') { boostPress = e.pointerId; tapUntil = performance.now() + BOOST_TAP_S * 1000; try { box.setPointerCapture?.(e.pointerId); } catch { /* (déjà relâché) */ } }
      else if (u.key === 'gatling') { gatPress = e.pointerId; try { box.setPointerCapture?.(e.pointerId); } catch { /* (déjà relâché) */ } } // (étape 756)
      else usePower(u.key);
    });
    const release = (e) => { press(false); if (u.key === 'boost' && boostPress === e.pointerId) boostPress = null; if (u.key === 'gatling' && gatPress === e.pointerId) gatPress = null; };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(ev, release);
    box.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  if (touchUi) { activeHead.style.display = 'none'; for (const { u, box } of statBoxes) if (u.active) box.style.display = 'none'; } // (étape 790 : sur tablette, les capacités actives sont des boutons ronds, à droite — touchPad)
  const boostFill = statBoxes.find((b) => b.u.gauge)?.fill ?? null; // (étape 662 : la jauge de la réserve de boost)
  if (boostFill) boostFill.style.transition = 'width .1s linear';
  let statsKey = '';
  /** Les niveaux de ma tourelle, dans les cases. */
  function showStats(levels) {
    const key = JSON.stringify(levels);
    if (key === statsKey) return;
    statsKey = key;
    for (const { u, box, value, fill } of statBoxes) {
      if (u.power) continue; // (étape 730 : les capacités ramassées — updatePowers)
      const lv = Math.max(1, Math.min(statMaxLevel(u.key), levels[u.key] ?? 1));
      shownLevels[u.key] = lv;
      value.textContent = u.gauge ? '' : u.raw ? fr(statValue(u.key, lv), 0) : String(lv); // (étape 661 : les PV et les dégâts, tels quels ; 663 : le boost, sa jauge seule)
      if (!u.gauge) fill.style.width = `${(lv / statMaxLevel(u.key)) * 100}%`; // (le boost : sa jauge montre la réserve)
      const tip = `${u.label} : niveau ${lv} sur ${statMaxLevel(u.key)} — ${u.real(statValue(u.key, lv))}`;
      if (box.dataset.tip) box.dataset.tip = tip; else box.title = tip; // (étape 706 : sous l'infobulle d'un « +1 », mise de côté)
    }
  }
  const shownLevels = {};
  /**
   * Étape 730 : les cases des capacités ramassées — le mitraillage : sa jauge ; le bouclier, l'éclair : leurs charges (×N), leur
   * touche, et leur jauge (le bouclier : ce qu'il peut encore absorber ; l'éclair : la paralysie qui reste). Grisées sans rien.
   */
  let gatling = 0, stunEnd = 0;
  const powers = { shield: 0, lightning: 0 };
  function updatePowers() {
    const t = myTurret();
    for (const b of statBoxes) {
      const { u } = b;
      if (!u.power) continue;
      let k = 0, val = '', label = u.label, tip = '', on = false;
      if (u.key === 'gatling') {
        k = gatling / GATLING.seconds; on = gatling > 0;
        tip = `Mitraillage : clic droit maintenu (ou la case tenue) — un tir toutes les ${fr(GATLING.intervalMs / 1000, 1)} s, sans attendre la recharge, tant que la jauge n'est pas vide (${GATLING.seconds} s de tir). Un bonus (1 ennemi sur ${Math.round(1 / DROP_CHANCE.gatling)}).`;
      } else {
        const n = powers[u.key] ?? 0, key = keyName(keys[u.key]);
        val = n ? `×${n}` : ''; label = touchUi ? u.label : `${u.label} (${key})`; // (étape 750 : sur tablette, on appuie sur la case)
        if (u.key === 'shield') {
          const left = t?.shield ?? 0;
          k = left / SHIELD.hp; on = n > 0 || left > 0;
          tip = `Bouclier (touche ${key}, ou appuie sur la case) : un dôme autour de la tourelle, qui absorbe ${SHIELD.hp} dégâts avant de se briser. ${n} charge${n > 1 ? 's' : ''}. Un bonus (1 ennemi sur ${Math.round(1 / DROP_CHANCE.shield)}). Perdu si la tourelle est détruite.`;
        } else {
          k = Math.max(0, stunEnd - clock()) / LIGHTNING.ms; on = n > 0 || k > 0;
          tip = `Éclair (touche ${key}, ou appuie sur la case) : tous les ennemis apparus sont paralysés ${LIGHTNING.ms / 1000} s. ${n} charge${n > 1 ? 's' : ''}. Un bonus (1 ennemi sur ${Math.round(1 / DROP_CHANCE.lightning)}). Perdu si la tourelle est détruite.`;
        }
      }
      const w = `${Math.max(0, Math.min(1, k)) * 100}%`;
      if (b.fill.style.width !== w) b.fill.style.width = w;
      if (b.value.textContent !== val) b.value.textContent = val;
      if (b.label.textContent !== label) b.label.textContent = label;
      if (b.box.title !== tip) b.box.title = tip;
      const op = on ? '1' : '.5';
      if (b.box.style.opacity !== op) b.box.style.opacity = op;
    }
  }
  /**
   * Étape 779 : des rouages REÇUS (un don) — le nombre monte jusqu'à `to`, en surbrillance le temps de la montée (gp-gear-count.is-gain).
   */
  let countRaf = 0;
  function countGearsUp(to) {
    cancelAnimationFrame(countRaf);
    const from = gears, t0 = performance.now(), ms = Math.min(1200, 350 + Math.abs(to - from) * 12);
    gearCount.classList.remove('is-gain'); void gearCount.offsetWidth; gearCount.classList.add('is-gain');
    gearSlot.classList.add('is-gain');
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3;
      paintGears(Math.round(from + (to - from) * e));
      if (k < 1) countRaf = requestAnimationFrame(tick);
      else { paintGears(to); setTimeout(() => { gearCount.classList.remove('is-gain'); gearSlot.classList.remove('is-gain'); }, 450); }
    };
    countRaf = requestAnimationFrame(tick);
  }
  /** Étape 669 : mes rouages (étape 779 : le nom de la ressource) — le compteur, et les boutons « +1 » (assez de roues, pas au plafond, partie en cours). */
  function showGears(n) { cancelAnimationFrame(countRaf); paintGears(n); } // (étape 779 : une autre nouvelle du serveur — la montée s'arrête là)
  function paintGears(n) {
    gears = Math.max(0, n | 0);
    gearCount.textContent = gears.toLocaleString('fr-FR');
    for (const { u, plus } of statBoxes) {
      if (!plus) continue;
      const max = (shownLevels[u.key] ?? 1) >= statMaxLevel(u.key); // (étape 752 : les PV — 200 au plus)
      const off = ended || max || gears < UPGRADE_COST; // (étape 706 : pas l’attribut disabled — le bouton garde son survol, pour l’infobulle)
      if (off) plus.dataset.off = '1'; else delete plus.dataset.off;
      plus.setAttribute('aria-disabled', off ? 'true' : 'false');
      plus.style.opacity = off ? '.45' : '1';
      plus.style.cursor = off ? 'default' : 'pointer';
      if (max) plus.dataset.max = '1'; else delete plus.dataset.max; // (étape 706 : l'infobulle maison — showCostTip)
      if (costTipFor === plus) showCostTip(plus, plus.parentElement);
    }
  }
  showStats(baseLevels());
  topLeft.append(topRow, stats);
  const devConsole = createDevConsole({ parent: topLeft, onSend: (text) => onCheat?.(text) }); // (étape 664 : sous les caractéristiques ; F4)
  // Étape 655 : la barre de recharge (violette), au-dessus de ma tourelle, après un tir
  const reload = document.createElement('div');
  reload.className = 'gp-reload';
  reload.style.cssText = 'position:absolute;left:0;top:0;z-index:11;width:54px;height:7px;margin:-3px 0 0 -27px;border-radius:99px;background:rgba(18,10,36,.75);border:1px solid rgba(255,255,255,.35);overflow:hidden;pointer-events:none;display:none';
  const reloadFill = document.createElement('div');
  reloadFill.style.cssText = 'height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#7c3aed,#c084fc);box-shadow:0 0 6px #a855f7';
  reload.append(reloadFill);
  container.append(reload);
  // Étape 658 : le décompte du niveau — une barre sur toute la largeur, en haut de l'écran
  const countdown = document.createElement('div');
  countdown.className = 'gp-countdown';
  countdown.style.cssText = 'position:absolute;left:0;right:0;top:0;z-index:13;pointer-events:none;display:none;text-align:center';
  const cdTrack = document.createElement('div');
  cdTrack.style.cssText = 'height:8px;background:rgba(10,12,24,.65);box-shadow:0 2px 8px rgba(0,0,0,.4)';
  const cdFill = document.createElement('div');
  cdFill.style.cssText = 'height:100%;width:0;background:linear-gradient(90deg,#f59e0b,#fde047);box-shadow:0 0 10px #fbbf24';
  cdTrack.append(cdFill);
  countdown.append(cdTrack); // (étape 663 : plus de titre dessous — le niveau s'annonce en grand au centre)
  container.append(countdown);
  // Étape 682 : le décompte EN GRAND au centre de l'écran — « Niveau N », puis les chiffres (5, 4, 3…) qui battent chaque
  // seconde, avec des ondes jaunes (les couleurs de la barre du décompte)
  const cdBig = document.createElement('div');
  cdBig.className = 'gp-cd';
  cdBig.hidden = true;
  const cdLevel = document.createElement('span');
  cdLevel.className = 'gp-cd-level';
  const cdDigit = document.createElement('strong');
  cdDigit.className = 'gp-cd-digit';
  const cdWaves = document.createElement('div');
  cdWaves.className = 'gp-cd-waves';
  const cdBoss = document.createElement('span'); // (étape 775 : un niveau à boss — « Boss n° 1 », en grand, au-dessus du niveau)
  cdBoss.className = 'gp-cd-boss';
  cdBig.append(cdWaves, cdBoss, cdLevel, cdDigit);
  container.append(cdBig);
  let cdShown = 0;
  function updateBigCountdown() {
    const now = clock(), left = level.at - now;
    const n = level.at && now >= level.from && left > 0 && !ended && cleared === null ? Math.ceil(left / 1000) : 0;
    if (n === cdShown) return;
    cdShown = n;
    cdBig.hidden = !n;
    if (!n) return;
    cdLevel.textContent = levelName(level.n) + (bossNameOf(level.n) ? ` · ${bossNameOf(level.n)}` : ''); // (étape 785 : « Niveau 10 · Minothor »)
    const boss = bossNumber(level.n);
    cdBoss.textContent = boss ? `Boss n° ${boss}` : '';
    cdBoss.hidden = !boss;
    cdBig.classList.toggle('is-boss', !!boss);
    cdDigit.textContent = String(n);
    cdDigit.classList.remove('is-beat');
    void cdDigit.offsetWidth; // (relance le battement)
    cdDigit.classList.add('is-beat');
    for (let i = 0; i < 2; i++) { // deux ondes, l'une après l'autre
      const w = document.createElement('i');
      w.style.animationDelay = `${i * 0.22}s`;
      w.addEventListener('animationend', () => w.remove());
      cdWaves.append(w);
    }
  }
  // Étape 659 : ma jauge de vie, au-dessus de ma tourelle (au-dessus de la barre de recharge)
  const hpBar = document.createElement('div');
  hpBar.className = 'gp-hp';
  hpBar.style.cssText = 'position:absolute;left:0;top:0;z-index:11;width:54px;height:7px;margin:-14px 0 0 -27px;border-radius:99px;background:rgba(18,10,20,.75);border:1px solid rgba(255,255,255,.35);overflow:hidden;pointer-events:none;display:none';
  const hpFill = document.createElement('div');
  hpFill.style.cssText = 'height:100%;width:100%;border-radius:99px;background:#22c55e';
  hpBar.append(hpFill);
  container.append(hpBar);
  // Étape 720 : la jauge de vie des tourelles mobiles ENNEMIES (au-dessus de chacune, comme la mienne) — étape 754 : de tous les ennemis
  const FOE_BAR_Y = 6.2; // m : au-dessus de leur tête
  const ARMY_BAR_Y = 4.2, GIANT_BAR_Y = 12, MINE_BAR_Y = 2.6; // (étape 723 : au-dessus d'une armée, d'un géant ; étape 754 : d'une mine)
  const foeBars = new Map(); // id -> { bar, fill }
  // Étape 777 : la jauge d'un BOSS (la mine géante, le géant obscur final) — pas au-dessus de lui, mais en grand en haut de l'écran,
  // pour tous : son nom, son numéro de boss, ses PV exacts et une barre (avec la traînée blanche des derniers dégâts)
  const bossUi = document.createElement('div');
  bossUi.className = 'gp-boss';
  bossUi.hidden = true;
  bossUi.innerHTML = '<div class="gp-boss-head"><span class="gp-boss-tag"></span><strong class="gp-boss-name"></strong><span class="gp-boss-hp"></span></div><div class="gp-boss-bar"><i class="gp-boss-lag"></i><i class="gp-boss-fill"></i></div>';
  container.append(bossUi);
  const bossTag = bossUi.querySelector('.gp-boss-tag'), bossName = bossUi.querySelector('.gp-boss-name'), bossHp = bossUi.querySelector('.gp-boss-hp');
  const bossFill = bossUi.querySelector('.gp-boss-fill'), bossLag = bossUi.querySelector('.gp-boss-lag');
  let bossShown = null; // { id, hp } : ce qui est affiché
  function updateBossUi(w) {
    bossUi.hidden = !w;
    bossUi.classList.toggle('is-shell', !!w && shellOn(w, clock())); // (étape 781 : la carapace — la barre dorée)
    bossUi.classList.toggle('is-rage', !!w && (w.hp ?? 0) <= MINOTHOR.rage.hp && !w.boss); // (… la rage — elle bat, rouge)
    if (!w) { bossShown = null; return; }
    const hp = Math.max(0, Math.round(w.hp ?? 0)), max = Math.max(1, w.maxHp ?? hp);
    if (bossShown?.id === w.id && bossShown.hp === hp) return;
    if (bossShown?.id !== w.id) {
      const n = bossNumber(level.n);
      bossTag.textContent = n ? `Boss n° ${n}` : 'Boss';
      bossName.textContent = w.boss ? 'Géant obscur' : 'Minothor'; // (étape 780 : la mine géante a un nom — étape 785 : bossNameOf, à l'annonce)
      bossLag.style.transition = 'none'; bossLag.style.width = `${(hp / max) * 100}%`; void bossLag.offsetWidth; bossLag.style.transition = '';
    } else if (hp < bossShown.hp) { bossUi.classList.remove('is-hit'); void bossUi.offsetWidth; bossUi.classList.add('is-hit'); } // (touché : la barre tressaute)
    bossShown = { id: w.id, hp };
    bossHp.textContent = `${hp} / ${max} PV`;
    bossFill.style.width = `${(hp / max) * 100}%`;
    bossLag.style.width = `${(hp / max) * 100}%`;
  }
  function updateFoeBars(now) {
    const seen = new Set();
    let boss = null;
    if (!ended && cleared === null) for (const w of mineList) {
      // (étape 754 : TOUS les ennemis ont leur jauge — armées de toutes tailles, mines comprises ; un simple curseur, sans texte)
      const army = w.kind === 'infantry' || w.kind === 'saboteur' || w.kind === 'archer', mine = w.kind === 'mine';
      if ((w.spawnAt ?? 0) > now) continue;
      if (w.boss || w.giant) { boss ??= w; continue; } // (étape 777 : un boss — sa jauge en haut de l'écran)
      seen.add(w.id);
      let b = foeBars.get(w.id);
      if (!b) {
        const bar = hpBar.cloneNode(false), fill = hpFill.cloneNode(false);
        const wpx = w.boss ? 140 : w.giant ? 100 : mine ? 30 : 44; // (étape 756 : la mine géante)
        bar.style.width = `${wpx}px`; bar.style.marginLeft = `${-wpx / 2}px`; bar.style.zIndex = '10'; // (étape 738 : le boss, une grande barre)
        if (w.boss) bar.style.height = '10px';
        bar.append(fill); container.append(bar);
        foeBars.set(w.id, (b = { bar, fill }));
      }
      const p = armyPosAt(w, now), k = Math.max(0, Math.min(1, (w.hp ?? 1) / Math.max(1, w.maxHp ?? w.hp ?? 1)));
      _foeBar.set(p.x, GROUND_Y + (w.kind === 'troll' ? GIANT_BAR_Y * (w.size ?? 1) : army ? ARMY_BAR_Y : mine ? MINE_BAR_Y * (w.size ?? 1) : FOE_BAR_Y), p.z).project(camera);
      b.bar.style.display = _foeBar.z < 1 ? 'block' : 'none';
      b.bar.style.transform = `translate(${((_foeBar.x + 1) / 2) * container.clientWidth}px, ${((1 - _foeBar.y) / 2) * container.clientHeight}px)`;
      b.fill.style.width = `${k * 100}%`;
      b.fill.style.background = `hsl(${k * 120}, 75%, 48%)`;
    }
    for (const [id, b] of foeBars) if (!seen.has(id)) { b.bar.remove(); foeBars.delete(id); }
    updateBossUi(boss);
  }
  const _foeBar = new THREE.Vector3();
  /**
   * Étape 749 : la jauge de vie des AUTRES joueurs — au-dessus de leur tourelle (comme la mienne), avec leur nom, dans leur
   * couleur. Pas pendant la surchauffe, ni niveau gagné, ni à la fin de partie.
   */
  const mateBars = new Map(); // id -> { bar, fill, tag }
  function updateMateBars() {
    const seen = new Set();
    if (!ended && cleared === null) for (const t of armyList) {
      if (t.owner === myId || t.kind !== 'turret' || dying.has(t.id)) continue;
      const s = shown.get(t.id);
      if (!s) continue;
      seen.add(t.id);
      let b = mateBars.get(t.id);
      if (!b) {
        const bar = hpBar.cloneNode(false), fill = hpFill.cloneNode(false), tag = document.createElement('div');
        bar.style.overflow = 'visible'; bar.style.zIndex = '10';
        const clip = document.createElement('div');
        clip.style.cssText = 'height:100%;border-radius:99px;overflow:hidden';
        clip.append(fill);
        tag.style.cssText = 'position:absolute;left:50%;bottom:100%;transform:translateX(-50%);margin-bottom:3px;padding:1px 7px;border-radius:99px;background:rgba(255,255,255,.88);box-shadow:0 1px 3px rgba(0,0,0,.35);font-size:.7rem;font-weight:700;line-height:1.35;white-space:nowrap'; // (étape 782 : une pastille claire, sans ombre sur le texte — les couleurs des joueurs sont foncées)
        bar.append(clip, tag); container.append(bar);
        mateBars.set(t.id, (b = { bar, fill, tag }));
      }
      const color = colorOf(t.owner);
      b.bar.style.borderColor = color;
      b.tag.style.color = color;
      b.tag.textContent = playerNames.get(t.owner) ?? '';
      const k = Math.max(0, Math.min(1, (t.hp ?? 1) / Math.max(1, t.maxHp ?? t.hp ?? 1)));
      _foeBar.set(s.x, GROUND_Y + BAR_Y, s.z).project(camera);
      b.bar.style.display = _foeBar.z < 1 ? 'block' : 'none';
      b.bar.style.transform = `translate(${((_foeBar.x + 1) / 2) * container.clientWidth}px, ${((1 - _foeBar.y) / 2) * container.clientHeight}px)`;
      b.fill.style.width = `${k * 100}%`;
      b.fill.style.background = `hsl(${k * 120}, 75%, 48%)`;
      b.bar.title = `${playerNames.get(t.owner) ?? ''} — ${t.hp ?? '?'} / ${t.maxHp ?? '?'} PV`;
    }
    for (const [id, b] of mateBars) if (!seen.has(id)) { b.bar.remove(); mateBars.delete(id); }
  }
  // Étape 659 : l'annonce d'un niveau, comme une phase de la Guerre (le même bandeau, le même son)
  const banner = document.createElement('div');
  banner.className = 'dn-cycle-banner';
  banner.hidden = true;
  const bannerName = document.createElement('strong');
  bannerName.className = 'dn-cycle-name';
  banner.append(bannerName);
  container.append(banner);
  let bannerTimer = 0;
  function announce(text, sound = true) {
    bannerName.textContent = text;
    banner.hidden = false;
    banner.classList.remove('is-on');
    void banner.offsetWidth; // (relance l'animation)
    banner.classList.add('is-on');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { banner.hidden = true; banner.classList.remove('is-on'); }, 5200);
    if (sound) playSfx(SFX_LEVEL);
  }
  // Étape 783 : les petites notifications en haut de l'écran (un joueur éliminé) — sous la barre d'un boss, s'il y en a une
  const notes = document.createElement('div');
  notes.className = 'gp-notes';
  container.append(notes);
  function notify(text, color = null) {
    notes.style.top = bossUi.hidden ? '' : `${bossUi.offsetTop + bossUi.offsetHeight + 10}px`;
    const note = document.createElement('div');
    note.className = 'gp-note';
    if (color) { const dot = document.createElement('span'); dot.className = 'gp-note-dot'; dot.style.background = color; note.append(dot); }
    note.append(text);
    notes.append(note);
    while (notes.children.length > 4) notes.firstChild.remove();
    setTimeout(() => { note.classList.add('is-out'); setTimeout(() => note.remove(), 400); }, 4000);
  }
  // Étape 660 : spectateur (ma tourelle détruite, les autres jouent encore), puis la fin de partie
  const spectator = document.createElement('div');
  spectator.className = 'spectator-badge';
  spectator.textContent = 'Mode spectateur';
  spectator.hidden = true;
  spectator.style.cssText = 'position:absolute;left:50%;bottom:1.2rem;transform:translateX(-50%);z-index:14';
  const over = document.createElement('div');
  over.className = 'gp-over';
  over.hidden = true;
  over.style.cssText = 'position:absolute;inset:0;z-index:40;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6rem;background:rgba(4,5,12,.74);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)';
  const overTitle = document.createElement('strong');
  overTitle.textContent = 'FIN DE PARTIE';
  overTitle.style.cssText = 'font-family:var(--font-title);font-weight:800;font-size:clamp(2.6rem,8vw,6rem);letter-spacing:.14em;color:#fff6e6;text-shadow:0 3px 22px rgba(0,0,0,.85)';
  const overSub = document.createElement('span');
  overSub.style.cssText = 'margin-top:-1rem;color:rgba(255,246,230,.8);font-size:1.05rem;letter-spacing:.04em';
  const overBtn = document.createElement('button');
  overBtn.type = 'button';
  overBtn.textContent = 'Quitter la partie';
  overBtn.style.cssText = 'font-size:1.05rem;padding:.7rem 1.6rem';
  overBtn.addEventListener('click', () => { overBtn.disabled = retryBtn.disabled = true; onCloseGame?.(); });
  // Étape 664 : « Réessayer » — la partie reprend au niveau 1, les caractéristiques de départ (pour tous)
  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.textContent = 'Réessayer';
  retryBtn.style.cssText = overBtn.style.cssText;
  retryBtn.addEventListener('click', () => { retryBtn.disabled = true; onRetry?.(); });
  const overBtns = document.createElement('div');
  overBtns.style.cssText = 'display:flex;gap:1rem;flex-wrap:wrap;justify-content:center';
  overBtns.append(retryBtn, overBtn);
  over.append(overTitle, overSub, overBtns);
  container.append(spectator, over);
  // Étape 671 : un niveau gagné — l'hôte lance le suivant (un bouton) ; les autres l'attendent
  const nextBox = document.createElement('div');
  nextBox.className = 'gp-next';
  nextBox.hidden = true;
  nextBox.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:15;display:flex;flex-direction:column;align-items:center;gap:1.1rem;text-align:center'; // (étape 682 : au centre de l'écran)
  // Étape 682 : au-dessus du bouton, « Niveau N terminé » ; en dessous, une invitation à répartir ses points
  const nextTitle = document.createElement('h1');
  nextTitle.className = 'gp-next-title';
  const nextHint = document.createElement('p');
  nextHint.className = 'gp-next-hint';
  nextHint.textContent = 'Utilisez vos points pour renforcer votre tourelle';
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.tabIndex = -1; // (jamais le focus : Espace, c'est le boost)
  nextBtn.style.cssText = 'font-size:1.1rem;padding:.75rem 1.8rem';
  nextBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
  nextBtn.addEventListener('click', () => { if (nextBtn.disabled) return; nextBtn.disabled = true; onNextLevel?.(); });
  const nextWait = document.createElement('span');
  nextWait.textContent = 'En attente de l’hôte pour le niveau suivant…';
  nextWait.style.cssText = 'padding:.45rem 1.1rem;border-radius:999px;background:rgba(10,12,24,.7);border:1px solid rgba(255,255,255,.18);color:#fff;font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.5)';
  // Étape 778 : DONNER des roues crantées aux autres joueurs présents — seulement ici, entre deux niveaux (la carte grisée) :
  // pour aider un joueur désavantagé. Une ligne par joueur : son nom (sa couleur), ses roues, et des dons de 5, 10 ou 50.
  const GIFTS = [5, 10, 50];
  const giftBox = document.createElement('div');
  giftBox.className = 'gp-gift';
  giftBox.hidden = true;
  const giftTitle = document.createElement('strong');
  giftTitle.className = 'gp-gift-title';
  giftTitle.textContent = 'Donner des rouages';
  const giftRows = document.createElement('div');
  giftRows.className = 'gp-gift-rows';
  giftBox.append(giftTitle, giftRows);
  const allGears = {}; // id -> ses roues crantées (les miennes : `gears`)
  let present = []; // (les autres joueurs encore là : [{ id, name }])
  let giftKey = '';
  function renderGifts() {
    const others = present.filter((p) => p.id !== myId);
    const on = cleared !== null && !ended && others.length > 0;
    giftBox.hidden = !on;
    if (!on) { giftKey = ''; return; }
    const key = JSON.stringify([gears, others.map((p) => [p.id, p.name, allGears[p.id] ?? 0])]);
    if (key === giftKey) return;
    giftKey = key;
    giftRows.replaceChildren(...others.map((p) => {
      const row = document.createElement('div');
      row.className = 'gp-gift-row';
      const name = document.createElement('span');
      name.className = 'gp-gift-name';
      const dot = document.createElement('i'); // (sa couleur : une pastille — le nom reste lisible, en blanc)
      dot.className = 'gp-gift-dot';
      dot.style.background = colorOf(p.id);
      name.append(dot, document.createTextNode(p.name ?? '?'));
      const has = document.createElement('span');
      has.className = 'gp-gift-has';
      has.textContent = `${(allGears[p.id] ?? 0).toLocaleString('fr-FR')} ${(allGears[p.id] ?? 0) > 1 ? 'rouages' : 'rouage'}`;
      row.append(name, has);
      for (const n of GIFTS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1; // (jamais le focus : Espace, c'est le boost)
        b.textContent = `+${n}`;
        b.title = `Donner ${n} rouages à ${p.name ?? '?'}`;
        b.disabled = gears < n;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
        b.addEventListener('click', () => { if (b.disabled || gears < n) return; b.disabled = true; onGiveGears?.(p.id, n); });
        row.append(b);
      }
      return row;
    }));
  }
  nextBox.append(nextTitle, nextBtn, nextWait, nextHint, giftBox);
  container.append(nextBox);
  // Étape 681 : la carte GRISÉE tant que le niveau suivant n'est pas lancé — un voile (backdrop-filter) entre la scène et
  // l'interface, percé à l'endroit de la roue crantée (dessinée dans le même canvas : elle garde sa couleur)
  const greyVeil = document.createElement('div');
  greyVeil.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity .5s ease;-webkit-backdrop-filter:grayscale(1) brightness(.8);backdrop-filter:grayscale(1) brightness(.8)';
  container.append(greyVeil);
  function updateVeil() {
    const on = cleared !== null && !ended;
    if (greyVeil.style.opacity !== (on ? '1' : '0')) greyVeil.style.opacity = on ? '1' : '0';
  } // (étape 779 : plus de trou pour le rouage — il n'est plus dessiné dans la scène, il est au-dessus du voile)
  let hostId = null, cleared = null; // (cleared : le numéro du niveau suivant, en attente de l'hôte)
  // Étape 753 : tous les ennemis vaincus — pendant l'attente avant la carte grisée, « Bravo » au centre de l'écran
  const bravo = document.createElement('div');
  bravo.className = 'gp-bravo';
  bravo.hidden = true;
  bravo.textContent = 'Bravo, vous avez vaincu tous les ennemis';
  container.append(bravo);
  function showBravo(on) {
    on = !!on && cleared === null && !ended;
    if (bravo.hidden === !on) return;
    bravo.hidden = !on;
    if (on) { bravo.style.animation = 'none'; void bravo.offsetWidth; bravo.style.animation = ''; } // (l'apparition rejouée)
  }
  function showNext(n) {
    const was = cleared;
    cleared = n;
    if (n !== null) showBravo(false); // (étape 753 : la carte grisée prend le relais)
    if (n !== null && was === null) { held.clear(); pickups.set([]); clearMeteors(); clearBolts(); clearBalls(); pushArmies(); } // (étape 680 : niveau gagné — tourelles et bonus disparaissent ; place à la répartition des points)
    const host = myId !== null && myId === hostId;
    nextBox.hidden = n === null || ended;
    nextBtn.hidden = !host; nextWait.hidden = host;
    nextBtn.textContent = 'Niveau suivant'; // (étape 682)
    if (n !== null) nextTitle.textContent = `Niveau ${n - 1} terminé`;
    nextBtn.disabled = false;
    renderGifts(); // (étape 778)
    duckMusic(n !== null && !ended ? MUSIC_DUCK : 1); // (étape 689 : la musique baisse tant que le niveau suivant n'est pas lancé)
  }
  let ended = false, endedAt = null; // (étape 697 : endedAt — l'heure de la fin de partie : la carte y reste figée)
  const dying = new Set(); // (étape 697 : les tourelles qui surchauffent — à 0 PV, elles explosent 2 s plus tard)
  const END_FADE_S = 1; // (étape 697 : à la fin de partie, les effets sonores s'éteignent en fondu)
  showGears(0);
  function showOver(o = {}) {
    if (ended) return;
    endedAt = clock(); // (étape 697 : la carte se fige — il ne reste que les assets et la musique)
    ended = true;
    showBravo(false); // (étape 753)
    fadeEffects(0, END_FADE_S);
    for (const h of [motor, boostSfx, gatlingSfx, ...otherBoostSfx.values(), ...fightSfx.values()]) h?.stop(END_FADE_S);
    motor = boostSfx = gatlingSfx = null; otherBoostSfx.clear(); fightSfx.clear();
    held.clear();
    spectator.hidden = true;
    clearTimeout(bannerTimer); banner.hidden = true; banner.classList.remove('is-on'); // (pas de « Tourelle détruite » sous la fin de partie)
    if (o.reason === 'victory') { overTitle.textContent = 'VICTOIRE'; overSub.textContent = 'Félicitations, brave guerrier, tu as vaincu !'; } // (étape 742) // (étape 663)
    else { overTitle.textContent = 'FIN DE PARTIE'; overSub.textContent = ''; } // (étape 664 : sans sous-titre)
    overSub.hidden = !overSub.textContent;
    over.hidden = false;
    overBtn.disabled = retryBtn.disabled = false;
    showGears(gears);
    nextBox.hidden = true;
    duckMusic(1); // (étape 689)
  }
  let level = { n: game.level ?? 1, from: game.levelFrom ?? 0, at: game.levelAt ?? 0 }; // (heures du serveur)
  /** Étape 663 : un nouveau niveau — annoncé ; ma tourelle (revenue à sa zone, ou de retour) repart de là, rechargée. */
  let levelTimer = 0;
  function newLevel(n, from, at) {
    level = { n, from, at };
    levelTag.textContent = levelName(n) + (bossNumber(n) ? ` · Boss ${bossNumber(n)}` : ''); // (étape 722 ; étape 775 : le boss)
    setMapFor(n); // (étape 683 : l'île de ce niveau)
    playMusic(musicFor(n), { fade: MUSIC_SWITCH_S }); // (étape 744 : le boss final a sa musique — rien ne change si c'est déjà la bonne)
    showNext(null); // (étape 671 : le niveau suivant est lancé)
    clearTimeout(levelTimer); // (étape 665 : annoncé à son début — après l'écran de chargement)
    const wait = from - clock();
    if (wait > 50) levelTimer = setTimeout(() => playSfx(SFX_LEVEL), wait); else playSfx(SFX_LEVEL); // (étape 682 : le niveau s'annonce par le décompte, au centre)
    shown.clear(); // (toutes les tourelles sont replacées à leur zone : setList les reprend là)
    clearMeteors(); clearBolts(); clearBalls(); // (étape 736 ; étape 738 ; étape 764)
    sent = null; lastShot = -Infinity;
    if (!ended) spectator.hidden = true;
  }
  container.append(topLeft, side, pauseUi.box);
  // Étape 657 : pas de sélection de texte ni de cadre de focus sur l'écran de jeu
  const prevSelect = container.style.userSelect;
  container.style.userSelect = container.style.webkitUserSelect = 'none';
  canvas.style.outline = 'none';
  // Les touches : dans les Paramètres (à la place de la partie « Affichage »)
  const held = new Set(); // (les touches tenues)
  let keys = loadKeys();
  const keySettings = createKeySettings((next) => { keys = next; held.clear(); });
  const settingsBox = document.createElement('div'); // (étape 791 : les touches, puis l'affichage — l'herbe)
  settingsBox.append(keySettings.element, grassSettings(grassQuality, (q) => { grassQuality = q; grassU.uGrassAnim.value = q === 'off' ? 0 : 1; grass?.setCount(GRASS_COUNTS[q]); }));
  setGameSettings(settingsBox);

  // ----- Les tourelles (heure du serveur : l'écart avec la mienne, le meilleur des derniers messages) -----
  const offsets = [];
  const syncClock = (serverTime) => {
    if (!Number.isFinite(serverTime)) return;
    offsets.push(serverTime - Date.now());
    if (offsets.length > 40) offsets.shift();
  };
  const clock = () => endedAt ?? pausedAt ?? Date.now() + (offsets.length ? Math.max(...offsets) : 0); // (étape 677 : figée pendant une pause)
  syncClock(game.serverTime);
  // Étape 740 : un géant frappe le sol — la caméra tremble (plus fort près de ma tourelle ; le boss final, bien plus fort)
  const SHAKE = { giant: 0.8, boss: 2.2, far: 110, min: 0.3, decay: 7 }; // (m ; m ; part gardée au loin ; 1/s)
  let shake = 0;
  const onSlam = (a, x, z) => {
    if (ended || cleared !== null || pausedAt !== null || document.hidden) return;
    const me = myTurret() && shown.get(myTurret().id), d = me ? Math.hypot(me.x - x, me.z - z) : 0;
    shake = Math.max(shake, (a.boss ? SHAKE.boss : SHAKE.giant) * Math.max(SHAKE.min, 1 - d / SHAKE.far));
  };
  const _shakeSaved = new THREE.Vector3(), _shakeRight = new THREE.Vector3(), _shakeUp = new THREE.Vector3();
  const armies = createArmies({ scene, groundY: GROUND_Y, container, camera, clock, badges: false, banners: false, square: true, unitScale: UNIT_SCALE, shadowOpacity: SHADOW_OPACITY, onSlam }); // (étape 701 : soldats × 2, ombres à 10 %) // (étape 664 : sans la grande bannière ; étape 670 : en carré)
  const enemiesOf = (m) => (m.mines ?? []).concat(m.warriors ?? []); // (étape 663 : les mines et les armées de guerriers)
  let armyList = [], mineList = enemiesOf(game); // les tourelles ; les ennemis (étape 659)
  // (étape 661 : une mine n'est montrée qu'à son heure — spawnAt — et surgit de rien)
  const visibleMines = () => { const now = clock(); return mineList.filter((m) => (m.spawnAt ?? 0) <= now); };
  let minesShown = 0;
  let popFrom = null; // (étape 712 : l'heure du dernier coup d'œil — un ennemi apparu depuis : son « pop »)
  // (étape 674 : la tourelle de chaque joueur a l'asset de la tourelle ancienne d'Atlasien — ses règles restent celles de la tourelle ;
  // la tourelle mécanique, la boule, est celle des tourelles ennemies)
  const ancientOf = new WeakMap();
  const asAncient = (a) => { let o = ancientOf.get(a); if (!o) { o = { ...a, kind: 'ancient' }; ancientOf.set(a, o); } return o; };
  const pushArmies = (animate = false) => {
    for (const m of mineList) m.popFull = true;
    const vis = visibleMines().map((w) => (w.kind === 'troll' && w.engaged ? { ...w, quakeUntil: Infinity } : w)); // (étape 723 : le géant frappe le sol)
    minesShown = vis.length;
    armies.set((cleared === null ? armyList : []).map(asAncient).concat(vis), colorOf, animate); // (étape 680 : niveau gagné — plus de tourelles sur la carte)
  };
  // id -> ce qui est affiché : { x, z, vx, vz, a, w } — la mienne : ma conduite ; les autres : en douceur vers le serveur
  const shown = new Map();
  const myTurret = () => armyList.find((a) => a.owner === myId) ?? null;
  let st = turretStats(); // (les valeurs de ma tourelle, selon ses niveaux)
  let boostSfx = null; // (étape 693 : le son du boost)
  let gatlingSfx = null; // (étape 731 : le son du mitraillage)
  let motor = null; // (étape 691 : le son du moteur de ma tourelle, tant qu'elle roule)
  let fuel = 0, fuelMax = 0, tapUntil = 0, boosting = false; // (étape 662 : ma réserve de boost, en s)
  let boostPress = null; // (étape 750 : le doigt — ou la souris — qui tient la case du boost)
  let aimDist = st.range, aimDir = -1; // le cercle de visée : sa distance, et le sens où F le fait aller (−1 : vers moi)

  /** Une nouvelle liste du serveur. La mienne garde la position de ma conduite (le serveur la suit, avec un peu de retard). */
  function setList(list) {
    armyList = list ?? [];
    for (const a of armyList) if (!shown.has(a.id)) shown.set(a.id, { x: a.x, z: a.z, vx: 0, vz: 0, a: a.aim ?? 0, w: 0 });
    for (const id of [...shown.keys()]) if (!armyList.some((a) => a.id === id)) shown.delete(id);
    pushArmies();
    const t = myTurret();
    if (t) {
      const levels = { ...baseLevels(), ...(t.stats ?? {}) };
      showStats(levels);
      showGears(gears);
      const next = turretStats(levels);
      st = next;
      if (t.boostMax !== undefined && (t.boostMax !== fuelMax || (t.boost ?? 0) > fuel + 0.5)) { fuelMax = t.boostMax; fuel = t.boost ?? fuelMax; } // (un niveau commence, ou la réserve remplie)
      if (t.gatling !== undefined) gatling = t.gatling; // (étape 730 : ce que le serveur a)
      if (t.powers) Object.assign(powers, t.powers);
      aimDist = shotDistance(aimDist, st.range);
    }
  }

  // Au pied de MA tourelle : l'arc qui tourne, le cercle de sa portée ; et le point d'impact (le curseur, dans la portée)
  const markMat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
  const markGeo = dashedRingGeometry(AIM_R, AIM_WIDTH);
  // Étape 721 : F maintenue — une GRADUATION au sol, de ma tourelle dans la direction du tir : un trait jusqu'à la portée, un
  // petit cran tous les mètres, un plus grand tous les 5 m, et une barre au bout (le plus loin où l'on peut viser)
  const rulerMat = noFog(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  const ruler = new THREE.Mesh(new THREE.BufferGeometry(), rulerMat);
  ruler.renderOrder = 1; ruler.visible = false; ruler.frustumCulled = false;
  scene.add(ruler);
  let rulerKey = '', rulerK = 0;
  function rulerGeometry(lo, hi) {
    const pos = [], idx = [];
    const quad = (x0, x1, z0, z1) => { const b = pos.length / 3; pos.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    quad(-0.07, 0.07, lo, hi); // (le trait)
    for (let m = Math.ceil(lo); m < hi - 0.3; m++) { const big = m % 5 === 0, h = big ? 0.8 : 0.38, w = big ? 0.1 : 0.06; quad(-h, h, m - w, m + w); }
    quad(-1.4, 1.4, hi - 0.15, hi + 0.15); // (la barre du bout : la portée)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }
  function updateRuler(me, dt) {
    const on = !!me && !ended && cleared === null && held.has(keys.aim);
    rulerK = Math.max(0, Math.min(1, rulerK + (on ? 1 : -1) * dt / 0.15)); // (un fondu rapide)
    ruler.visible = rulerK > 0 && !!me;
    if (!ruler.visible) return;
    const lo = shotDistance(0, st.range), hi = st.range, key = `${lo.toFixed(2)}|${hi.toFixed(2)}`;
    if (key !== rulerKey) { rulerKey = key; ruler.geometry.dispose(); ruler.geometry = rulerGeometry(lo, hi); }
    ruler.position.set(me.x, GROUND_Y + 0.11, me.z);
    ruler.rotation.y = me.a;
    rulerMat.opacity = 0.75 * rulerK;
  }
  const mark = new THREE.Mesh(markGeo, markMat); // (étape 658 : le même arc que la sélection ; étape 708 : un cercle entier, en pointillé, qui tourne)
  mark.renderOrder = 1;
  mark.visible = false;
  scene.add(mark);
  // Étape 658 : les zones de départ des joueurs présents (un cercle fin, à leur couleur)
  const zoneGeo = new THREE.RingGeometry(START_ZONE_R - 0.09, START_ZONE_R + 0.09, 128).rotateX(-Math.PI / 2);
  const zoneMeshes = new Map(); // id du joueur -> son cercle
  let starts = game.starts ?? [];
  function showStarts() {
    for (const [id, m] of zoneMeshes) if (!starts.some((z) => z.owner === id)) { scene.remove(m); m.material.dispose(); zoneMeshes.delete(id); }
    for (const z of starts) {
      let m = zoneMeshes.get(z.owner);
      if (!m) {
        m = new THREE.Mesh(zoneGeo, noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })));
        m.renderOrder = 1;
        zoneMeshes.set(z.owner, m);
        scene.add(m);
      }
      m.position.set(z.x, GROUND_Y + 0.08, z.z);
      m.material.color.set(colorOf(z.owner));
    }
  }
  showStarts();
  // Étape 676 : la zone d'influence de chaque tourelle ennemie (FOE_TURRET.range) — un cercle rouge discret au sol, qui la suit ;
  // plus vif quand une tourelle y est (elle tire)
  const FOE_ZONE_COLOR = '#ef4444';
  const foeZoneGeo = new THREE.RingGeometry(FOE_TURRET.range - 0.1, FOE_TURRET.range + 0.1, 96).rotateX(-Math.PI / 2);
  const foeFillGeo = new THREE.CircleGeometry(FOE_TURRET.range, 96).rotateX(-Math.PI / 2);
  const foeMat = (opacity) => noFog(new THREE.MeshBasicMaterial({ color: FOE_ZONE_COLOR, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  const foeLine = foeMat(0.45), foeLineHot = foeMat(0.85), foeFill = foeMat(0.05), foeFillHot = foeMat(0.1);
  // Étape 685 : celle des canonniers aussi (GUNNER.range), plus discrète encore
  const gunZoneGeo = new THREE.RingGeometry(GUNNER.range - 0.08, GUNNER.range + 0.08, 112).rotateX(-Math.PI / 2);
  const gunFillGeo = new THREE.CircleGeometry(GUNNER.range, 112).rotateX(-Math.PI / 2);
  const giantZoneGeo = new THREE.RingGeometry(GIANT.range - 0.12, GIANT.range + 0.12, 144).rotateX(-Math.PI / 2); // (étape 723)
  const giantFillGeo = new THREE.CircleGeometry(GIANT.range, 144).rotateX(-Math.PI / 2);
  const bossZoneGeo = new THREE.RingGeometry(BOSS.range - 0.16, BOSS.range + 0.16, 160).rotateX(-Math.PI / 2); // (étape 738 : la zone du boss)
  const bossFillGeo = new THREE.CircleGeometry(BOSS.range, 160).rotateX(-Math.PI / 2);
  const gunLine = foeMat(0.22), gunLineHot = foeMat(0.55), gunFill = foeMat(0.025), gunFillHot = foeMat(0.06);
  const foeZones = new Map(); // id de la tourelle ennemie (étape 685 : ou des canonniers) -> { node, line, fill }
  function updateFoeZones(now) {
    const seen = new Set();
    for (const w of mineList) {
      if ((w.kind !== 'turret' && w.kind !== 'archer' && w.kind !== 'mine' && w.kind !== 'troll') || (w.spawnAt ?? 0) > now) continue;
      if (w.kind === 'mine' && !w.dark) continue; // (étape 757 : une mine classique — et la mine géante — explose au contact : pas de zone)
      if (w.kind === 'turret') continue; // (étape 764 : plus de zone affichée pour les tourelles ennemies — leurs boulets s'esquivent)
      seen.add(w.id);
      const gun = w.kind === 'archer' || w.kind === 'mine'; // (étape 710 : les mines, la même zone que les canonniers)
      const giant = w.kind === 'troll'; // (étape 723 : la zone du géant, 22,5 m)
      let z = foeZones.get(w.id);
      if (!z) {
        const node = new THREE.Group(), line = new THREE.Mesh(w.boss ? bossZoneGeo : giant ? giantZoneGeo : gun ? gunZoneGeo : foeZoneGeo, gun ? gunLine : foeLine), fill = new THREE.Mesh(w.boss ? bossFillGeo : giant ? giantFillGeo : gun ? gunFillGeo : foeFillGeo, gun ? gunFill : foeFill);
        line.renderOrder = fill.renderOrder = 1;
        line.position.y = 0.1; fill.position.y = 0.09;
        node.add(fill, line);
        scene.add(node);
        foeZones.set(w.id, (z = { node, line, fill }));
      }
      const p = armyPosAt(w, now);
      z.node.visible = true;
      z.node.position.set(p.x, GROUND_Y, p.z);
      if (w.kind === 'mine') z.node.scale.setScalar(mineRange(w) / GUNNER.range); // (étape 757 : seules les mines obscures ont une zone) (étape 756 : la zone réelle d'une mine — 5 m, 10 m obscure ; la mine géante, la sienne)
      z.line.material = gun ? (w.engaged ? gunLineHot : gunLine) : w.engaged ? foeLineHot : foeLine;
      z.fill.material = gun ? (w.engaged ? gunFillHot : gunFill) : w.engaged ? foeFillHot : foeFill;
    }
    for (const [id, z] of foeZones) if (!seen.has(id)) { scene.remove(z.node); foeZones.delete(id); }
  }
  // Étape 714 : là où les ennemis vont apparaître — une petite zone rouge (un disque pâle et son bord), dès le début du niveau
  // (le décompte) et jusqu'à l'apparition de chacun : on évite d'y garer sa tourelle. Deux maillages instanciés (un seul appel de
  // dessin chacun, quel que soit le nombre d'ennemis).
  const SPAWN_MARK_R = 3, SPAWN_MARK_MAX = 256;
  const spawnFillGeo = new THREE.CircleGeometry(SPAWN_MARK_R, 40).rotateX(-Math.PI / 2);
  const spawnRingGeo = new THREE.RingGeometry(SPAWN_MARK_R - 0.12, SPAWN_MARK_R + 0.12, 48).rotateX(-Math.PI / 2);
  const spawnFillMat = foeMat(0.16), spawnRingMat = foeMat(0.7);
  const spawnFill = new THREE.InstancedMesh(spawnFillGeo, spawnFillMat, SPAWN_MARK_MAX), spawnRing = new THREE.InstancedMesh(spawnRingGeo, spawnRingMat, SPAWN_MARK_MAX);
  for (const im of [spawnFill, spawnRing]) { im.count = 0; im.renderOrder = 1; im.frustumCulled = false; scene.add(im); }
  spawnFill.position.y = GROUND_Y + 0.08; spawnRing.position.y = GROUND_Y + 0.09;
  const _spawnM = new THREE.Matrix4();
  function updateSpawnMarks(now) {
    let n = 0;
    if (!ended && cleared === null) for (const e of mineList) {
      if (n >= SPAWN_MARK_MAX || (e.spawnAt ?? 0) <= now) continue;
      _spawnM.makeTranslation(e.x, 0, e.z);
      spawnFill.setMatrixAt(n, _spawnM); spawnRing.setMatrixAt(n, _spawnM); n++;
    }
    spawnFill.count = spawnRing.count = n;
    if (n) {
      spawnFill.instanceMatrix.needsUpdate = spawnRing.instanceMatrix.needsUpdate = true;
      const k = 0.5 + 0.5 * Math.sin(performance.now() / 220); // (elles battent doucement)
      spawnFillMat.opacity = 0.1 + 0.1 * k; spawnRingMat.opacity = 0.45 + 0.4 * k;
    }
  }
  // Étape 736 : les MÉTÉORITES — leur zone d'impact annoncée (un cercle rouge en pointillé qui tourne, un disque qui se remplit
  // jusqu'à l'impact, et au centre le symbole de la météorite, un sprite qui tourne), puis la roche en feu qui tombe (sky.js).
  const METEOR_COLOR = '#ef4444';
  const meteorRingGeo = dashedRingGeometry(METEOR.radius, 0.42, 24, 0.55);
  const meteorFillGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const meteorRingMat = foeMat(0.85);
  meteorRingMat.color.set(METEOR_COLOR);
  /** Une zone d'impact (dans `root`) : { node } — étape 740 : seulement le cercle en pointillé (ni symbole, ni disque). */
  function meteorMark(root) {
    const node = new THREE.Group(), ring = new THREE.Mesh(meteorRingGeo, meteorRingMat);
    ring.position.y = 0.12;
    ring.renderOrder = 2;
    node.add(ring);
    node.traverse((o) => { o.frustumCulled = false; });
    root.add(node);
    return { node, ring };
  }
  // Étape 781 : MINOTHOR — l'onde de choc annoncée (un grand cercle rouge en pointillé autour de lui, un disque qui se remplit
  // jusqu'au coup), puis la poussière du séisme et son son ; la carapace (un dôme doré ; une lueur juste avant qu'elle se lève)
  const quakeRingGeo = dashedRingGeometry(MINOTHOR.quake.range, 0.7, 56, 0.55);
  const quakeFillGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
  const quakeRingMat = foeMat(0.9), quakeFillMat = foeMat(0.16);
  quakeRingMat.color.set(METEOR_COLOR); quakeFillMat.color.set(METEOR_COLOR);
  const quakeRing = new THREE.Mesh(quakeRingGeo, quakeRingMat), quakeFill = new THREE.Mesh(quakeFillGeo, quakeFillMat);
  quakeRing.position.y = 0.14; quakeFill.position.y = 0.1;
  quakeRing.renderOrder = quakeFill.renderOrder = 2;
  quakeRing.visible = quakeFill.visible = false;
  quakeRing.frustumCulled = quakeFill.frustumCulled = false;
  scene.add(quakeRing, quakeFill);
  let quakeWarn = null, shellWas = false, shellGlow = false; // ({ x, z, r, at, until } — étape 784 : le séisme dure jusqu'à until ; …)
  const SHELL_COLOR = '#fbbf24';
  function updateMinothor(now, dt) {
    const on = !ended && cleared === null;
    const boss = on ? mineList.find((w) => w.giant && (w.spawnAt ?? 0) <= now) : null;
    if (boss?.quakeHitAt) quakeWarn = { x: boss.x, z: boss.z, r: MINOTHOR.quake.range, at: boss.quakeHitAt, until: boss.quakeUntil ?? boss.quakeHitAt + MINOTHOR.quake.ms };
    const until = quakeWarn ? quakeWarn.until ?? quakeWarn.at + MINOTHOR.quake.ms : 0;
    const zoneOn = on && !!quakeWarn && now < until, shaking = zoneOn && now >= quakeWarn.at; // (étape 784 : l'annonce, puis le séisme — 5 s)
    if (quakeWarn && !zoneOn) quakeWarn = null;
    quakeRing.visible = quakeFill.visible = zoneOn;
    if (zoneOn) {
      const k = shaking ? 1 : Math.max(0, Math.min(1, 1 - (quakeWarn.at - now) / MINOTHOR.quake.warnMs)), pulse = 0.5 + 0.5 * Math.sin(performance.now() / (shaking ? 70 : 110));
      quakeRing.position.x = quakeFill.position.x = quakeWarn.x; quakeRing.position.z = quakeFill.position.z = quakeWarn.z;
      quakeRing.rotation.y += dt * (shaking ? 1.6 : 0.6);
      quakeFill.scale.setScalar(Math.max(0.01, quakeWarn.r * k));
      quakeRingMat.opacity = 0.55 + 0.4 * pulse; quakeFillMat.opacity = shaking ? 0.22 + 0.14 * pulse : 0.12 + 0.12 * pulse;
      if (shaking && !document.hidden) effects.emitQuake('mino-quake', quakeWarn.x, quakeWarn.z, quakeWarn.r, dt, 400);
    }
    // la carapace : une lueur dorée qui clignote juste avant, puis le dôme
    const sh = !!boss && shellOn(boss, now), soon = !!boss && !sh && now >= (boss.shellFrom ?? Infinity) - MINOTHOR.shell.warnMs && now < (boss.shellFrom ?? -Infinity);
    const glow = soon && Math.floor(performance.now() / 120) % 2 === 0;
    if (glow !== shellGlow) { shellGlow = glow; armies.highlight(glow && boss ? boss.id : null, SHELL_COLOR); } // (étape 784 : éteinte, plus rien en surbrillance — highlight(id, null) l'y laissait, semi-transparente)
    if (sh && !shellWas) playSfx(SFX_SHIELD_ON, { volume: 0.8 });
    shellWas = sh;
    return sh ? { key: `mino${boss.id}`, x: boss.x, z: boss.z, r: MINE_BOSS.radius * 1.25, h: MINE_BOSS.radius * 0.9, color: SHELL_COLOR } : null;
  }
  const meteors = new Map(); // id -> { m (du serveur), node, ring, fill }
  const sky = createSky({ scene, groundY: GROUND_Y, effects, strike: () => {}, onImpact: (ev) => {
    const me = myTurret() && shown.get(myTurret().id), d = me ? Math.hypot(me.x - ev.x, me.z - ev.z) : 0;
    playSfx(SFX_METEORS[Math.floor(Math.random() * SFX_METEORS.length)], { volume: 0.9 * Math.max(0.35, 1 - d / 120), rate: METEOR_RATE[0] + Math.random() * (METEOR_RATE[1] - METEOR_RATE[0]) });
  } });
  function addMeteor(m) {
    const known = meteors.get(m.id);
    if (known) { if (!known.falling) known.m = m; return; } // (une pause : ses heures décalées)
    if (!(m.at > clock() - 400)) return;
    const mk = meteorMark(scene);
    mk.node.position.set(m.x, GROUND_Y, m.z);
    meteors.set(m.id, { m, ...mk, falling: false });
  }
  function dropMeteor(id) {
    const o = meteors.get(id);
    if (!o) return;
    scene.remove(o.node);
    meteors.delete(id);
  }
  const clearMeteors = () => { for (const id of [...meteors.keys()]) dropMeteor(id); };
  function updateMeteors(now) {
    const on = !ended && cleared === null;
    const k = 0.5 + 0.5 * Math.sin(performance.now() / 160);
    meteorRingMat.opacity = 0.6 + 0.35 * k;
    for (const [id, o] of meteors) {
      if (now >= o.m.at) { dropMeteor(id); continue; } // (tombée : sky.js montre l'impact)
      o.node.visible = on;
      const fall = o.m.fallMs ?? METEOR.fallMs;
      if (!o.falling && on && now >= o.m.at - fall) { o.falling = true; sky.add([{ kind: 'meteor', x: o.m.x, z: o.m.z, r: o.m.r, at: o.m.at, fallMs: fall }], 0, now); } // (la roche en feu, ses dernières fallMs ms)
    }
    sky.update(now);
  }
  // Étape 738 : la FOUDRE RADIOACTIVE du boss — sa zone annoncée (comme une météorite : un cercle en pointillé qui tourne, un disque
  // qui se remplit, le symbole de l'éclair qui tourne, en vert radioactif) BOSS.bolt.warnMs avant ; puis, pendant BOSS.bolt.ms, la
  // zone pleine et des éclairs verts qui s'abattent au hasard dedans (6 à 10 par seconde), comme la foudre de la Guerre des Dieux-Rois.
  const BOLT_COLOR = '#8cff32';
  const boltRingGeo = dashedRingGeometry(BOSS.bolt.radius, 0.45, 28, 0.55);
  const boltEdgeGeo = new THREE.RingGeometry(BOSS.bolt.radius - 0.18, BOSS.bolt.radius + 0.18, 96).rotateX(-Math.PI / 2);
  const boltRingMat = foeMat(0.9), boltLiveMat = foeMat(0.22), boltEdgeMat = foeMat(0.9);
  for (const m of [boltRingMat, boltLiveMat, boltEdgeMat]) m.color.set(BOLT_COLOR);
  const boltZigMat = new THREE.MeshBasicMaterial({ color: '#b6ff5a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const zigPool = [];
  const boltLight = new THREE.PointLight(BOLT_COLOR, 0, 80, 1.4);
  scene.add(boltLight);
  const _right = new THREE.Vector3();
  /** Un éclair (un ruban en zigzag tourné vers la caméra) du ciel en (x, z), sa lumière, une petite explosion au sol. */
  function zap(root, x, z, groundY = GROUND_Y, fx = effects) {
    let b = zigPool.find((q) => q.life <= 0 && q.root === root);
    if (!b) { b = { root, mesh: new THREE.Mesh(new THREE.BufferGeometry(), boltZigMat.clone()), life: 0 }; b.mesh.frustumCulled = false; b.mesh.renderOrder = 6; root.add(b.mesh); zigPool.push(b); }
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const pts = [], n = 9, top = 42;
    let ox = 0, oz = 0;
    for (let k = 0; k <= n; k++) {
      if (k > 0 && k < n) { ox += (Math.random() - 0.5) * 4.5; oz += (Math.random() - 0.5) * 4.5; } else if (k === n) { ox = 0; oz = 0; }
      pts.push(new THREE.Vector3(x + ox, groundY + top * (1 - k / n), z + oz));
    }
    const pos = [];
    for (let k = 0; k < n; k++) {
      const w0 = 0.55 * (1 - k / n) + 0.25, w1 = 0.55 * (1 - (k + 1) / n) + 0.25, a = pts[k], c = pts[k + 1];
      const a0 = a.clone().addScaledVector(_right, -w0), a1 = a.clone().addScaledVector(_right, w0), c0 = c.clone().addScaledVector(_right, -w1), c1 = c.clone().addScaledVector(_right, w1);
      pos.push(...a0.toArray(), ...a1.toArray(), ...c1.toArray(), ...a0.toArray(), ...c1.toArray(), ...c0.toArray());
    }
    b.mesh.geometry.dispose();
    b.mesh.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    b.mesh.visible = true;
    b.life = 0.16 + Math.random() * 0.1;
    if (root === scene) { boltLight.position.set(x, GROUND_Y + 12, z); boltLight.intensity = 60; }
    fx.boltSparks?.(x, z, '#b6ff5a'); // (étape 745 : quelques étincelles vertes, tout près — plus l'explosion de feu)
  }
  /** Une zone de foudre (dans `root`) : l'alerte (étape 742 : seulement le cercle en pointillé) et la zone qui frappe (bord, disque). */
  function boltMark(root) {
    const node = new THREE.Group(), warn = new THREE.Group(), live = new THREE.Group();
    const ring = new THREE.Mesh(boltRingGeo, boltRingMat);
    ring.position.y = 0.12;
    const edge = new THREE.Mesh(boltEdgeGeo, boltEdgeMat), disc = new THREE.Mesh(meteorFillGeo, boltLiveMat);
    edge.position.y = 0.12; disc.position.y = 0.11; disc.scale.setScalar(BOSS.bolt.radius);
    for (const o of [ring, edge, disc]) o.renderOrder = 2;
    warn.add(ring); live.add(disc, edge);
    node.add(warn, live);
    node.traverse((o) => { o.frustumCulled = false; });
    root.add(node);
    return { node, warn, live, ring };
  }
  const bolts = new Map(); // id -> { b (du serveur), node, warn, live, fill, next, sfx }
  function addBolt(b) {
    const known = bolts.get(b.id);
    if (known) { known.b = b; return; } // (une pause : ses heures décalées)
    if (!(b.until > clock())) return;
    const mk = boltMark(scene);
    mk.node.position.set(b.x, GROUND_Y, b.z);
    bolts.set(b.id, { b, ...mk, next: 0, sfx: false });
  }
  function dropBolt(id) { const o = bolts.get(id); if (o) { scene.remove(o.node); bolts.delete(id); } }
  const clearBolts = () => { for (const id of [...bolts.keys()]) dropBolt(id); };
  // Étape 764 : les BOULETS DE CANON des tourelles ennemies — étape 766 : le tir de la tourelle mobile de la Guerre des Dieux-Rois
  // (le feu aux canons, la boule de feu à l'impact). Étape 768 : de chaque canon, une file de BALL_TRAIN petits boulets qui se
  // suivent ; ils partent pile des bouches (l'heure locale de la réception : pas d'avance prise par la latence), filent tout droit
  // à la vitesse du serveur et descendent jusqu'au SOL au bout de leur course — un tir qui touche une tourelle explose sur elle.
  // L'explosion (boule de feu, son) quand le premier boulet arrive au point annoncé par le serveur ; les suivants s'y éteignent.
  const BALL_TRAIN = 1, BALL_GAP = 0.75, BALL_R = 0.3; // (étape 769 : finalement un boulet par canon — deux par salve —, chacun sa traînée de fumée)
  const ballGeo = new THREE.SphereGeometry(BALL_R, 10, 8);
  const ballMat = new THREE.MeshLambertMaterial({ color: '#2c2c2c' });
  const balls = new Map(); // id -> { b (du serveur), t0 (heure locale du départ), lanes: [{ x, y, z, meshes }], end: { s, x, z, hit } | null }
  function addBall(b, muzzles = null) {
    const known = balls.get(b.id);
    if (known) { if (!known.t0) known.b = b; return; } // (une pause : son heure de départ décalée)
    const local = !!muzzles?.length;
    const starts = local ? muzzles : [[b.x, GROUND_Y + 4, b.z]]; // (une reconnexion : depuis la tourelle, à l'heure du serveur)
    const lanes = starts.map(([x, y, z]) => ({ x, y, z, meshes: Array.from({ length: BALL_TRAIN }, () => { const m = new THREE.Mesh(ballGeo, ballMat); m.visible = false; scene.add(m); return m; }) }));
    balls.set(b.id, { b, t0: local ? clock() : null, lanes, end: null });
  }
  function dropBall(id) { const o = balls.get(id); if (o) { for (const l of o.lanes) for (const m of l.meshes) scene.remove(m); balls.delete(id); } }
  const clearBalls = () => { for (const id of [...balls.keys()]) dropBall(id); };
  /** Le serveur annonce l'explosion (en x, z) : les boulets vont jusque-là, puis s'y éteignent. */
  function endBall(msg, hit) {
    const o = balls.get(msg.id);
    if (!o) { boomAt(msg.x, msg.z, hit); return; }
    o.end = { s: Math.hypot(msg.x - o.b.x, msg.z - o.b.z), x: msg.x, z: msg.z, hit, done: false };
  }
  function boomAt(x, z, hit) {
    if (!document.hidden) effects.fireball(x, z, 2.4, 0.3); // (l'impact du tir de la tourelle mobile de la Guerre)
    const me = myTurret() && shown.get(myTurret().id), d = me ? Math.hypot(me.x - x, me.z - z) : 0;
    playSfx(SFX_BALL_BOOMS[Math.floor(Math.random() * SFX_BALL_BOOMS.length)], { volume: hit ? 0.75 : 0.6 * Math.max(0.3, 1 - d / 80) });
  }
  function updateBalls(now, dt) {
    const on = !ended && cleared === null;
    for (const [id, o] of balls) {
      const { b } = o, run = Math.max(0, (b.speed * (now - (o.t0 ?? b.at))) / 1000);
      const stop = o.end?.s ?? b.range; // (le point d'explosion annoncé ; sinon le bord de la zone)
      const ex = b.x + b.dx * b.range, ez = b.z + b.dz * b.range; // (le bout de la zone, au sol)
      for (const l of o.lanes) l.meshes.forEach((m, k) => { // (de la bouche du canon au sol au bout de la zone, en ligne droite)
        const d = run - k * BALL_GAP;
        m.visible = on && d >= 0 && d <= stop;
        if (!m.visible) return;
        const f = d / b.range;
        m.position.set(l.x + (ex - l.x) * f, l.y + (GROUND_Y + BALL_R - l.y) * f, l.z + (ez - l.z) * f);
        const prev = m.userData.prev; // (étape 769 : sa traînée de fumée — sur le trajet depuis l'image précédente)
        if (on && !document.hidden && dt > 0) effects.emitTrail(`ball${id % 64}:${o.lanes.indexOf(l)}`, m.position.x, m.position.y, m.position.z, dt, 40, 0.42, prev); // (étape 770 : un peu moins de fumée — 40 bouffées par s au lieu de 60)
        m.userData.prev = [m.position.x, m.position.y, m.position.z];
      });
      if (o.end && !o.end.done && run >= stop) { o.end.done = true; boomAt(o.end.x, o.end.z, o.end.hit); } // (le premier arrive : l'impact)
      const last = run - (BALL_TRAIN - 1) * BALL_GAP;
      if (o.end ? last > stop : last > b.range + 8) dropBall(id); // (le dernier arrivé ; sans explosion annoncée : bien après le bout)
    }
  }


  function updateBolts(now, dt) {
    const on = !ended && cleared === null, still = pausedAt !== null || ended;
    const k = 0.5 + 0.5 * Math.sin(performance.now() / 160);
    boltRingMat.opacity = 0.6 + 0.35 * k;
    boltLiveMat.opacity = 0.16 + 0.1 * k;
    for (const [id, o] of bolts) {
      if (now >= o.b.until) { dropBolt(id); continue; }
      o.node.visible = on;
      const striking = now >= o.b.at;
      o.warn.visible = !striking; o.live.visible = striking;
      if (!striking) continue;
      if (!on || still || document.hidden) continue;
      if (!o.sfx) { o.sfx = true; const me = myTurret() && shown.get(myTurret().id), d = me ? Math.hypot(me.x - o.b.x, me.z - o.b.z) : 0; playSfx(SFX_BOLT, { volume: 0.95 * Math.max(0.35, 1 - d / 120) }); }
      o.next -= dt;
      while (o.next <= 0) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * o.b.r * 0.95; zap(scene, o.b.x + Math.cos(a) * d, o.b.z + Math.sin(a) * d); o.next += 0.1 + Math.random() * 0.07; }
    }
    for (const b of zigPool) { if (b.life <= 0) continue; b.life -= dt; b.mesh.material.opacity = Math.max(0, Math.min(1, b.life / 0.12)); if (b.life <= 0) b.mesh.visible = false; }
    boltLight.intensity = Math.max(0, boltLight.intensity - dt * 400);
  }
  const locked = () => clock() < level.at; // (le décompte : ni conduite ni tir)
  setList(game.armies);
  if (game.over) showOver(game.over); // (une reconnexion après la fin)
  else if (!game.loading || game.loading.go) playSfx(SFX_LEVEL); // (étape 659 : le niveau s'annonce au début du décompte ; étape 665 : après l'écran de chargement — onTurrets)

  // ----- Clavier : la conduite (held : les touches tenues, déclaré plus haut) -----
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
  const onKeyDown = (e) => {
    if (!Object.values(keys).includes(e.code) || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === keys.boost && !e.repeat) tapUntil = performance.now() + BOOST_TAP_S * 1000; // (un appui bref : un petit boost)
    if (!e.repeat && (e.code === keys.shield || e.code === keys.lightning)) usePower(e.code === keys.shield ? 'shield' : 'lightning'); // (étape 730)
    held.add(e.code);
    e.preventDefault();
  };
  const onKeyUp = (e) => { held.delete(e.code); if (Object.values(keys).includes(e.code) && !typing(e)) e.preventDefault(); }; // (Espace n'appuie pas sur un bouton)
  const onBlur = () => { held.clear(); mouseHeld = false; gatHeld = false; gatPress = null; firePress = null; }; // (étape 756 : le mitraillage aussi)
  /** Étape 730 : lancer un bouclier, un éclair (une charge ; le serveur l'annonce à tous : power_used). */
  function usePower(kind) {
    const t = cleared === null ? myTurret() : null;
    if (!t || ended || locked() || pausedAt !== null || dying.has(t.id) || !(powers[kind] > 0)) return;
    if (kind === 'shield' && t.shield > 0) return; // (un seul à la fois)
    onUsePower?.(kind);
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ----- Souris : la visée (le curseur = le point d'impact), le tir, le zoom -----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const mouse = { x: 0, y: 0, in: false }, aimPoint = new THREE.Vector3();
  let hasAim = false;
  // Étape 750 : au doigt, la visée est un point de l'île (là où l'on a touché) — gardé quand le doigt se lève
  let touchAim = false, touchId = null, touchShotAt = null;
  let padAim = null; // (étape 790 : l'angle voulu par le joystick de visée — gardé quand le doigt se lève)
  const updateAimPoint = () => { // (à chaque image : la caméra peut bouger sous un curseur immobile)
    if (touchAim) { hasAim = true; return; }
    if (!mouse.in) { hasAim = false; return; }
    const r = canvas.getBoundingClientRect();
    ndc.set(((mouse.x - r.left) / r.width) * 2 - 1, -((mouse.y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    hasAim = !!raycaster.ray.intersectPlane(groundPlane, aimPoint);
  };
  /** Étape 750 : le doigt sur l'île — la tête s'y tourne, le cercle de visée s'y place (dans la portée). */
  const aimTouch = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, aimPoint)) return;
    touchAim = true; mouse.in = false; padAim = null; // (étape 790 : le doigt sur l'île reprend la main sur le joystick de visée)
    const t = myTurret(), s = t && shown.get(t.id);
    if (s) aimDist = shotDistance(Math.hypot(aimPoint.x - s.x, aimPoint.z - s.z), st.range);
  };
  const onMove = (e) => {
    if (e.pointerType === 'touch') { if (e.pointerId === touchId) aimTouch(e); return; }
    touchAim = false; padAim = null;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true;
  };
  let lastShot = -Infinity; // (performance.now() de mon dernier tir)
  /** Un tir montré à l'écran : le feu aux deux canons et, aussitôt (étape 655 : sans boulet), l'explosion à l'impact. */
  function showShot(id, tx, tz, snap = false, volume = null) { // (étape 674 : snap — une tourelle ennemie se tourne d'un coup vers sa cible)
    const p = shown.get(id);
    const muzzles = armies.turretShot(id, tx, tz, snap) ?? (p ? [[p.x, 6, p.z]] : []);
    for (const m of muzzles) effects.muzzleFlash(m[0], m[1], m[2], tx - m[0], tz - m[2], 0.55);
    if (!document.hidden) effects.fireball(tx, tz, 2.4, 0.3);
    if (volume !== 0) playSfx(SFX_SHOTS[Math.floor(Math.random() * SFX_SHOTS.length)], { volume: volume ?? (id === myTurret()?.id ? 0.7 : 0.45) }); // (étape 731 : 0 — un tir du mitraillage, son propre son)
  }
  let mouseHeld = false; // (le clic gauche maintenu — étape 756 : le tir classique seul)
  let gatHeld = false, gatPress = null, lastGat = -Infinity; // (étape 756 : le MITRAILLAGE — le clic droit maintenu, ou sa case tenue)
  /**
   * Un tir, si possible. Étape 756 : deux tirs distincts — le tir classique (`gat` faux), la recharge finie ; le mitraillage
   * (`gat`), GATLING.intervalMs après le précédent quelle que soit la recharge, et la jauge se vide toujours d'autant.
   */
  function tryFire(gat = false) {
    const t = myTurret(), s = t && shown.get(t.id);
    if (!s || cleared !== null || ended || locked() || pausedAt !== null || dying.has(t.id)) return; // (étape 697 : elle surchauffe) // (le décompte, la pause)
    const now = performance.now();
    if (gat) {
      if (!(gatling > 0) || now - lastGat < GATLING.intervalMs) return;
      lastGat = now;
      gatling = Math.max(0, gatling - GATLING.intervalMs / 1000);
    } else if (now - lastShot < st.reloadMs) return; // (encore en recharge)
    lastShot = now; // (un tir de mitraillage relance aussi la recharge du tir classique, comme au serveur)
    const [tx, tz] = shotImpact(map, s.x, s.z, s.a, aimDist, st.range); // (droit devant les canons, sur le cercle de visée)
    showShot(t.id, tx, tz, false, gat ? 0 : null); // (étape 731 : en rafale — le son du mitraillage, en boucle) // (tout de suite, ici ; les autres le voient par le serveur)
    onFire?.(r2(s.a), r2(aimDist), gat);
  }
  const onDown = (e) => {
    canvas.focus({ preventScroll: true });
    if (e.pointerType === 'touch') { // (étape 750 : un doigt sur l'île — on vise là, et l'on tire dès que les canons y sont tournés)
      e.preventDefault();
      if (touchId !== null) return;
      touchId = e.pointerId;
      aimTouch(e);
      mouseHeld = true;
      touchShotAt = performance.now();
      return;
    }
    onMove(e);
    if (e.button === 2) { gatHeld = true; tryFire(true); return; } // (étape 756 : le clic droit — le mitraillage)
    if (e.button !== 0) return;
    mouseHeld = true;
    tryFire();
  };
  const onUp = (e) => {
    if (e.pointerType === 'touch') { if (e.pointerId === touchId) { touchId = null; mouseHeld = false; } return; } // (étape 750 : le doigt du joystick ne compte pas)
    if (e.button === 0) mouseHeld = false;
    if (e.button === 2) gatHeld = false; // (étape 756)
  };
  const onLeave = (e) => { if (e.pointerType !== 'touch') mouse.in = false; };
  const onWheel = (e) => {
    e.preventDefault();
    zoomGoal = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomGoal * (e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)));
  };
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp); // (étape 730 : relâché n'importe où)
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  window.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  // Étape 750 : sur tablette, le joystick (en bas à gauche) pour rouler
  const joystick = touchUi ? createJoystick(container) : null;
  // Étape 790 : sur tablette, à DROITE — le joystick de visée (en bas, symétrique de celui de gauche : la direction tourne la tête,
  // la poussée règle la distance du tir), le bouton de TIR juste à côté (tenu : il tire à chaque recharge), et les BONUS en boutons
  // ronds au-dessus (leur jauge remplit le bouton ; ×N : les charges)
  const aimStick = touchUi ? createJoystick(container, { side: 'right', tint: '#fca5a5' }) : null;
  const touchPad = touchUi ? createTouchPad() : null;
  let firePress = null;
  function createTouchPad() {
    const wrap = document.createElement('div');
    wrap.className = 'gp-pad';
    container.append(wrap);
    const fire = document.createElement('button');
    fire.type = 'button'; fire.tabIndex = -1;
    fire.className = 'gp-pad-fire';
    fire.style.right = `calc(1.4rem + ${STICK_SIZE + 18}px)`;
    fire.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/></svg>';
    const fireDown = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (firePress !== null) return;
      firePress = e.pointerId;
      try { fire.setPointerCapture?.(e.pointerId); } catch { /* (déjà relâché) */ }
      fire.classList.add('is-down');
      navigator.vibrate?.(12);
      tryFire();
    };
    const fireUp = (e) => { if (e.pointerId === firePress) { firePress = null; fire.classList.remove('is-down'); } };
    fire.addEventListener('pointerdown', fireDown);
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) fire.addEventListener(ev, fireUp);
    fire.addEventListener('contextmenu', (e) => e.preventDefault());
    wrap.append(fire);
    const col = document.createElement('div');
    col.className = 'gp-pad-bonus';
    col.style.right = `calc(1.4rem + ${(STICK_SIZE - 60) / 2}px)`;
    col.style.bottom = `calc(1.4rem + ${STICK_SIZE + 22}px)`;
    wrap.append(col);
    const btns = ['lightning', 'shield', 'gatling', 'boost'].map((key) => { // (de haut en bas : le boost au plus près du pouce)
      const u = STAT_UI.find((q) => q.key === key);
      const b = document.createElement('button');
      b.type = 'button'; b.tabIndex = -1;
      b.className = `gp-pad-btn gp-pad-${key}`;
      b.style.setProperty('--c', u.c2); b.style.setProperty('--c1', u.c1);
      b.setAttribute('aria-label', u.label);
      const face = document.createElement('span');
      face.className = 'gp-pad-face';
      face.innerHTML = u.icon;
      const badge = document.createElement('span');
      badge.className = 'gp-pad-badge';
      b.append(face, badge);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        b.classList.add('is-down');
        if (key === 'boost') { boostPress = e.pointerId; tapUntil = performance.now() + BOOST_TAP_S * 1000; try { b.setPointerCapture?.(e.pointerId); } catch { /* (déjà relâché) */ } }
        else if (key === 'gatling') { gatPress = e.pointerId; try { b.setPointerCapture?.(e.pointerId); } catch { /* (déjà relâché) */ } }
        else usePower(key);
        navigator.vibrate?.(10);
      });
      const up = (e) => { b.classList.remove('is-down'); if (key === 'boost' && boostPress === e.pointerId) boostPress = null; if (key === 'gatling' && gatPress === e.pointerId) gatPress = null; };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      col.append(b);
      return { key, b, badge, k: -1, on: null, avail: null, n: null };
    });
    const set = (o, k, on, avail, n) => {
      k = Math.round(Math.max(0, Math.min(1, k)) * 100) / 100;
      if (o.k !== k) { o.k = k; o.b.style.setProperty('--k', String(k)); }
      if (o.on !== on) { o.on = on; o.b.classList.toggle('is-on', on); }
      if (o.avail !== avail) { o.avail = avail; o.b.classList.toggle('is-off', !avail); }
      const txt = n > 0 ? `×${n}` : '';
      if (o.n !== txt) { o.n = txt; o.badge.textContent = txt; o.badge.hidden = !txt; }
    };
    return {
      /** À chaque image : les jauges (le boost : sa réserve ; le mitraillage : sa jauge ; le bouclier : ce qu'il absorbe encore ; l'éclair : la paralysie qui reste). */
      update(show) {
        wrap.style.display = show ? '' : 'none';
        if (!show) return;
        const t = myTurret();
        for (const o of btns) {
          if (o.key === 'boost') set(o, fuelMax ? fuel / fuelMax : 0, boosting, fuel > 0, 0);
          else if (o.key === 'gatling') set(o, gatling / GATLING.seconds, gatling > 0 && gatPress !== null, gatling > 0, 0);
          else if (o.key === 'shield') { const left = t?.shield ?? 0; set(o, left / SHIELD.hp, left > 0, (powers.shield ?? 0) > 0 && !(left > 0), powers.shield ?? 0); }
          else { const k = Math.max(0, stunEnd - clock()) / LIGHTNING.ms; set(o, k, k > 0, (powers.lightning ?? 0) > 0, powers.lightning ?? 0); }
        }
      },
      dispose() { wrap.remove(); },
    };
  }
  canvas.addEventListener('contextmenu', noMenu);

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ----- Boucle : conduite, envois, caméra, affichage -----
  let raf = 0, last = performance.now(), sentAt = 0, sent = null;
  const _bar = new THREE.Vector3();
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const s = now / 1000;
    ocean?.update(s);
    falls?.update(s);
    grassU.uGrassT.value = s; // (étape 791 : le vent)
    // Ma tourelle : je la conduis (avec son inertie), sa tête suit le curseur en douceur
    const t = cleared === null ? myTurret() : null, me = t && shown.get(t.id); // (étape 680 : niveau gagné — ni conduite, ni visée, ni jauges)
    const frozen = locked() || ended || pausedAt !== null || (!!t && dying.has(t.id)); // (étape 677 : en pause, ma tourelle ne bouge plus ; étape 697 : ni quand elle surchauffe)
    pauseUi.update({ started: true, over: ended, myId, hostId, inGame: starts.some((z) => z.owner === myId), pauseInfo, dropped: [] });
    let driving = false; // (étape 691 : le son du moteur)
    if (me) {
      let mx = 0, mz = 0;
      if (held.has(keys.up)) mz -= 1;
      if (held.has(keys.down)) mz += 1;
      if (held.has(keys.left)) mx -= 1;
      if (held.has(keys.right)) mx += 1;
      mx = Math.sign(mx); mz = Math.sign(mz);
      if (joystick && !mx && !mz) [mx, mz] = joystick.vector(); // (étape 750 : le joystick — dans toutes les directions)
      if (frozen) { mx = mz = 0; me.vx = me.vz = 0; }
      boosting = !frozen && fuel > 0 && (held.has(keys.boost) || boostPress !== null || now < tapUntil); // (étape 750 : ou la case tenue)
      if (boosting) fuel = Math.max(0, fuel - dt);
      const prev = { x: me.x, z: me.z };
      Object.assign(me, stepTurret(map, me, mx, mz, dt, boosting ? boosted(st) : st));
      // (étape 725 : les tourelles des autres joueurs — la mienne ne les traverse pas, elle glisse le long)
      const others = [];
      for (const a of armyList) if (a.id !== t.id) { const o = shown.get(a.id); if (o) others.push(o); }
      if (others.length) Object.assign(me, separateTurret(map, me, prev, others));
      driving = !!(mx || mz);
      // F maintenue : le cercle de visée va et vient entre le plus court et la portée
      if (held.has(keys.aim)) {
        const lo = shotDistance(0, st.range), hi = st.range;
        aimDist += aimDir * ((hi - lo) / AIM_SWEEP_S) * dt;
        if (aimDist <= lo) { aimDist = lo; aimDir = 1; } else if (aimDist >= hi) { aimDist = hi; aimDir = -1; }
      }
    }
    // La caméra : le zoom (en douceur) ; zoomée, elle se rapproche de ma tourelle (sans quitter l'île)
    zoom += (zoomGoal - zoom) * (1 - Math.exp(-dt * 10));
    const follow = me ? Math.max(0, Math.min(1, (zoom - 1) / (FOLLOW_ZOOM - 1))) : 0;
    const gx = me ? cx + (me.x - cx) * follow : cx, gz = me ? cz + (me.z - cz) * follow : cz;
    const k = 1 - Math.exp(-dt * 6);
    focus.x += (gx - focus.x) * k; focus.y += (gz - focus.y) * k;
    placeCamera();
    updateAimPoint();
    updateRuler(me, dt); // (étape 721)
    if (me && aimStick && !frozen) { // (étape 790 : le joystick de visée — la direction tourne la tête, la poussée règle la distance)
      const [ax, az] = aimStick.vector(), ak = Math.hypot(ax, az);
      if (ak > 0) {
        padAim = Math.atan2(ax, az); touchAim = false; touchShotAt = null;
        const lo = shotDistance(0, st.range), q = Math.max(0, Math.min(1, (ak - STICK_DEAD) / (1 - STICK_DEAD)));
        aimDist = lo + (st.range - lo) * q;
      }
    }
    if (me) {
      if (padAim !== null) Object.assign(me, turnHead(me, padAim, dt, st)); // (étape 790)
      else if (hasAim && Math.hypot(aimPoint.x - me.x, aimPoint.z - me.z) > 0.5) Object.assign(me, turnHead(me, Math.atan2(aimPoint.x - me.x, aimPoint.z - me.z), dt, st));
      else Object.assign(me, turnHead(me, me.a, dt, st));
      if (touchShotAt !== null) { // (étape 750 : le tir au doigt — dès que les canons regardent le point touché, au plus tard 0,4 s après)
        const want = Math.atan2(aimPoint.x - me.x, aimPoint.z - me.z), off = Math.abs(Math.atan2(Math.sin(want - me.a), Math.cos(want - me.a)));
        if (off < 0.06 || now - touchShotAt > 400) { touchShotAt = null; tryFire(); }
      }
      armies.drive(t.id, me.x, me.z, me.a, true);
      const changed = !sent || Math.abs(sent.x - me.x) > 0.01 || Math.abs(sent.z - me.z) > 0.01 || Math.abs(Math.atan2(Math.sin(sent.aim - me.a), Math.cos(sent.aim - me.a))) > 0.03;
      if (changed && !frozen && now - sentAt >= SEND_MS) { sentAt = now; sent = { x: r2(me.x), z: r2(me.z), aim: r2(me.a) }; onDrive?.(sent.x, sent.z, sent.aim, boosting); }
      const color = colorOf(myId);
      markMat.color.set(color);
      const [ix, iz] = shotImpact(map, me.x, me.z, me.a, aimDist, st.range); // (là où tomberait le tir : le cercle de visée)
      mark.visible = true;
      mark.position.set(ix, GROUND_Y + 0.12, iz);
      mark.rotation.y = s * AIM_SPIN;
      // Ma jauge de vie
      const hk = Math.max(0, Math.min(1, (t.hp ?? 1) / Math.max(1, t.maxHp ?? t.hp ?? 1)));
      _bar.set(me.x, GROUND_Y + BAR_Y, me.z).project(camera);
      hpBar.style.display = 'block';
      hpBar.style.transform = `translate(${((_bar.x + 1) / 2) * container.clientWidth}px, ${((1 - _bar.y) / 2) * container.clientHeight}px)`;
      hpFill.style.width = `${hk * 100}%`;
      hpFill.style.background = `hsl(${hk * 120}, 75%, 48%)`;
      hpBar.title = `${t.hp ?? '?'} / ${t.maxHp ?? '?'} PV`;
      // La barre de recharge : elle se remplit en temps de recharge, puis s'efface (un instant pleine : prête)
      const k = (now - lastShot) / st.reloadMs;
      if (k < 1.25) {
        _bar.set(me.x, GROUND_Y + BAR_Y, me.z).project(camera);
        reload.style.display = 'block';
        reload.style.transform = `translate(${((_bar.x + 1) / 2) * container.clientWidth}px, ${((1 - _bar.y) / 2) * container.clientHeight}px)`;
        reloadFill.style.width = `${Math.min(1, k) * 100}%`;
        reload.style.opacity = k < 1 ? '1' : String(Math.max(0, (1.25 - k) / 0.25));
      } else reload.style.display = 'none';
    } else { mark.visible = false; reload.style.display = hpBar.style.display = 'none'; touchShotAt = null; }
    joystick?.setVisible(!ended);
    aimStick?.setVisible(!ended); // (étape 790)
    if (grass && grassQuality !== 'off') { // (étape 791 : les tourelles couchent l'herbe autour d'elles)
      const list = [];
      for (const a of armyList) { if (list.length >= 8) break; const o = shown.get(a.id); if (o && !dying.has(a.id)) list.push({ x: o.x, z: o.z, r: 3.4 }); }
      grass.setPushers(list);
    }
    if (firePress !== null && me) tryFire(); // (étape 790 : le bouton de tir tenu — un tir à chaque recharge)
    touchPad?.update(!ended);
    // Étape 659 : à la fin du décompte, les zones de départ s'effacent
    const zk = level.at ? Math.max(0, Math.min(1, (clock() - level.at) / ZONE_FADE_MS)) : 0;
    for (const m of zoneMeshes.values()) { m.material.opacity = 0.9 * (1 - zk); m.visible = zk < 1; }
    // Le décompte du niveau : la barre se remplit, puis s'efface
    const left = level.at - clock(), span = Math.max(1, level.at - level.from);
    if (left > -1200 && level.at) {
      countdown.style.display = 'block';
      cdFill.style.width = `${Math.max(0, Math.min(1, 1 - left / span)) * 100}%`;
      countdown.style.opacity = left > 0 ? '1' : String(Math.max(0, 1 + left / 1200));
    } else countdown.style.display = 'none';
    // Les autres : en douceur vers leur position annoncée ; leur tête tourne comme la mienne
    const kp = 1 - Math.exp(-dt * 10);
    for (const a of armyList) {
      if (a.owner === myId) continue;
      const o = shown.get(a.id);
      if (!o) continue;
      if (Math.hypot(a.x - o.x, a.z - o.z) > 20) { o.x = a.x; o.z = a.z; } // (trop loin : d'un coup)
      else { o.x += (a.x - o.x) * kp; o.z += (a.z - o.z) * kp; }
      Object.assign(o, turnHead(o, a.aim ?? o.a, dt, turretStats(a.stats)));
      armies.drive(a.id, o.x, o.z, o.a, true);
    }
    if (driving && !motor) motor = playSfxHandle(SFX_MOTORS[Math.floor(Math.random() * SFX_MOTORS.length)], { loop: true, volume: 0.55, fadeIn: 0.06 }); // (étape 691)
    else if (!driving && motor) { motor.stop(MOTOR_FADE_S); motor = null; }
    const boostOn = !!me && boosting; // (étape 693)
    if (boostOn && !boostSfx) boostSfx = playSfxHandle(SFX_BOOST, { loop: true, volume: 0.6, fadeIn: 0.06 });
    else if (!boostOn && boostSfx) { boostSfx.stop(MOTOR_FADE_S); boostSfx = null; }
    // (étape 694 : le boost — du feu jaillit des pots d'échappement, et une traînée de feu les suit, à leur hauteur ; étape 695 :
    // aussi sur les tourelles des autres joueurs — leur dernier déplacement reçu, en boost, il y a moins de BOOST_SEEN_MS)
    const boostIds = new Set();
    if (boostOn && t) boostIds.add(t.id);
    if (cleared === null && !ended && pausedAt === null) for (const a of armyList) if (a.owner !== myId && performance.now() - (boostSeen.get(a.id) ?? -Infinity) < BOOST_SEEN_MS) boostIds.add(a.id);
    if (cleared === null && !ended && pausedAt === null) { const nowB = clock(); for (const w of mineList) if ((w.boostUntil ?? 0) > nowB && (w.spawnAt ?? 0) <= nowB) boostIds.add(w.id); } // (étape 772 : le boost de la tourelle ennemie obscure — étape 773 : de toutes les unités obscures)
    for (const id of boostIds) {
      const pipes = armies.boostPointsOf(id); // (étape 773 : les pots d'échappement d'une tourelle — le dos des autres unités)
      if (pipes && !document.hidden) pipes.forEach((q, k) => effects.emitExhaust(`exhaust${id}:${k}`, q[0], q[1], q[2], q[3], q[4], q[5], dt, pipes.length > 2 ? 45 : 90));
      let tr = boostTrails.get(id);
      if (!tr) boostTrails.set(id, (tr = createBoostTrail({ scene })));
      tr.update(pipes, now / 1000);
      if (id !== t?.id && !otherBoostSfx.has(id) && (otherBoostSfx.size < 4 || armyList.some((a) => a.id === id))) otherBoostSfx.set(id, playSfxHandle(SFX_BOOST, { loop: true, volume: 0.3, fadeIn: 0.06 })); // (étape 773 : au plus 4 à la fois — les obscurs boostent souvent ensemble)
    }
    for (const [id, tr] of boostTrails) if (!boostIds.has(id)) tr.update(null, now / 1000);
    for (const [id, h] of otherBoostSfx) if (!boostIds.has(id)) { h.stop(MOTOR_FADE_S); otherBoostSfx.delete(id); }
    if (ended) { mark.visible = false; hpBar.style.display = 'none'; reload.style.display = 'none'; } // (étape 697 : la fin de partie — plus que les assets)
    for (const id of dying) { const p = !ended && shown.get(id); if (p && !document.hidden) effects.emitSmoke(`heat${id}`, p.x, GROUND_Y + 7.5, p.z, dt, 10); } // (étape 697 : elle fume en surchauffant)
    // Étape 661 : les ennemis surgissent un par un (étape 712 : après le décompte, étalés sur 20 s — pendant que l'on joue)
    {
      const nowC = clock();
      const popped = !ended && popFrom !== null && mineList.some((m) => (m.spawnAt ?? 0) > popFrom && (m.spawnAt ?? 0) <= nowC);
      popFrom = nowC;
      if (popped) playSfx(SFX_POPS[Math.floor(Math.random() * SFX_POPS.length)], { volume: 0.6 }); // (étape 690 : un ennemi apparaît)
      if (popped || (mineList.some((m) => (m.spawnAt ?? 0) <= nowC) && visibleMines().length !== minesShown)) pushArmies(true);
    }
    updateSpawnMarks(clock()); // (étape 714)
    updateMeteors(clock()); // (étape 736)
    updateBolts(clock(), dt); // (étape 738)
    updateBalls(clock(), dt); // (étape 764 ; étape 769 : dt — la traînée de fumée)
    updateFoeBars(clock()); // (étape 720)
    updateMateBars(); // (étape 749 : la vie des autres joueurs)
    if (!ended) updateFoeZones(clock()); else for (const z of foeZones.values()) z.node.visible = false; // (étape 676 ; étape 697 : plus à la fin de partie)
    const fights = []; // (étape 696 : les armées qui attaquent — leur son)
    for (const w of mineList) { // (étape 672 : une armée qui frappe une tourelle lui fait face ; étape 674 : une tourelle ennemie la vise)
      if (!w.engaged || w.target == null) continue;
      const o = shown.get(w.target);
      if (o) armies.aimTurret(w.id, o.x, o.z);
      if (!SFX_FIGHT[w.kind] || pausedAt !== null || ended || (w.spawnAt ?? 0) > clock()) continue;
      const p = armyPosAt(w, clock());
      // (étape 696 : au corps à corps — guerriers, pilleurs —, des éclats gris autour de l'armée et de la tourelle frappée, comme
      // dans la Guerre ; les canonniers : seulement leurs salves)
      if (w.kind === 'troll') { if (!document.hidden) effects.emitQuake(`q${w.id}`, p.x, p.z, w.boss ? BOSS.range : GIANT.range, dt); } // (étape 723 : la poussière du séisme, dans toute sa zone)
      else if (w.kind !== 'archer' && !document.hidden) {
        effects.emitCombat(`a${w.id}`, p.x, p.z, dt, 40, 2.4);
        if (o) effects.emitCombat(`t${w.id}`, o.x, o.z, dt, 30, 2);
      }
      const me2 = myTurret() && shown.get(myTurret().id);
      fights.push({ key: `f${w.id}`, url: SFX_FIGHT[w.kind], d: me2 ? Math.hypot(me2.x - p.x, me2.z - p.z) : 0 });
    }
    fights.sort((x, y) => x.d - y.d);
    const wantFights = new Map(fights.slice(0, FIGHT_MAX).map((f) => [f.key, f]));
    for (const [k, h] of fightSfx) if (!wantFights.has(k)) { h.stop(0.8); fightSfx.delete(k); }
    for (const [k, f] of wantFights) if (!fightSfx.has(k)) fightSfx.set(k, playSfxHandle(f.url, { loop: true, volume: 0.5, fadeIn: 0.6 }));
    if (boostFill) boostFill.style.width = `${fuelMax ? (fuel / fuelMax) * 100 : 0}%`;
    // (étape 730 : le mitraillage — le clic droit maintenu (étape 756) ; les boucliers ; les ennemis paralysés ; les cases)
    const gatWant = gatHeld || gatPress !== null; // (étape 756 : le clic droit, ou la case tenue)
    if (gatWant && gatling > 0) tryFire(true);
    const gatOn = !!me && !frozen && gatWant && gatling > 0; // (étape 731 : le son du mitraillage, en fondu)
    if (gatOn && !gatlingSfx) gatlingSfx = playSfxHandle(SFX_GATLING, { loop: true, volume: 0.7, fadeIn: GATLING_FADE_IN_S });
    else if (!gatOn && gatlingSfx) { gatlingSfx.stop(GATLING_FADE_OUT_S); gatlingSfx = null; }
    const shieldList = [];
    if (cleared === null && !ended) for (const a of armyList) if (a.shield > 0 && !dying.has(a.id)) { const o = shown.get(a.id); if (o) shieldList.push({ key: `s${a.id}`, x: o.x, z: o.z, r: SHIELD_R, h: SHIELD_H, color: colorOf(a.owner) }); }
    { const dome = updateMinothor(clock(), dt); if (dome) shieldList.push(dome); } // (étape 781 : la carapace de Minothor)
    shieldFx.sync(shieldList, s, dt);
    shieldFx.update(dt);
    const stunList = [], nowS = clock();
    if (cleared === null && !ended) for (const w of mineList) {
      if (!((w.stunUntil ?? 0) > nowS) || (w.spawnAt ?? 0) > nowS) continue;
      const p = armyPosAt(w, nowS);
      const [r, h] = w.kind === 'mine' ? [2.2, 2.4] : w.kind === 'troll' ? [3.4 * (w.size ?? 1), 11 * (w.size ?? 1)] : w.kind === 'turret' ? [2.6, 6] : [(w.men ?? 10) > 10 ? 4.2 : 3.2, 3.4];
      stunList.push({ key: w.id, x: p.x, z: p.z, r, h });
    }
    stunAura.sync(stunList, s);
    updatePowers();
    pickups.update(dt);
    effects.update(dt);
    armies.update(dt, clock(), container.clientWidth, container.clientHeight);
    fullscreen.update?.();
    // (étape 740 : le tremblement — la caméra décalée au hasard dans le plan de l'écran le temps du rendu, puis remise en place)
    shake *= Math.exp(-dt * SHAKE.decay);
    const shaking = shake > 0.01 && pausedAt === null;
    if (shaking) {
      _shakeSaved.copy(camera.position);
      _shakeRight.set(1, 0, 0).applyQuaternion(camera.quaternion); _shakeUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(_shakeRight, (Math.random() * 2 - 1) * shake).addScaledVector(_shakeUp, (Math.random() * 2 - 1) * shake);
      camera.updateMatrixWorld(true);
    }
    renderer.render(scene, camera);
    if (shaking) { camera.position.copy(_shakeSaved); camera.updateMatrixWorld(true); }
    updateVeil(); // (étape 681)
    updateBigCountdown(); // (étape 682)
  };
  raf = requestAnimationFrame(frame);

  let disposed = false;
  return {
    /** La liste des joueurs (à droite) et leurs couleurs. */
    setPlayers({ players, me, hostId: host, spawns = {} }) {
      for (const p of players) if (p.name) playerNames.set(p.id, p.name); // (étape 677 : « Mise en pause par … »)
      present = players.filter((p) => p.connected !== false && !p.bot).map((p) => ({ id: p.id, name: p.name })); // (étape 778 : à qui donner)
      myId = me; hostId = host ?? null;
      if (cleared !== null) showNext(cleared); // (étape 671 : l'hôte a changé — le bouton passe à lui)
      for (const p of players) spawnOf[p.id] = spawns[p.id] ?? 1;
      armies.set([], colorOf); setList(armyList); // (les couleurs sont connues ; ma tourelle aussi : ses caractéristiques, sa réserve de boost)
      showStarts();
    },
    /** Étape 653 : les tourelles (positions, têtes) annoncées par le serveur. */
    onTurrets(msg) {
      if (resumePending) { resumePending = false; pausedAt = null; } // (étape 677 : la reprise — les heures recalées par le serveur arrivent)
      syncClock(msg.serverTime);
      if (msg.mines || msg.warriors) mineList = enemiesOf(msg);
      for (const a of msg.armies ?? []) if (a.boosting && a.owner !== myId) boostSeen.set(a.id, performance.now()); // (étape 695 : le boost des autres)
      for (const a of msg.armies ?? []) if (a.dyingAt != null && !dying.has(a.id)) { dying.add(a.id); armies.overheat(a.id, Math.max(1, 2000 - (clock() - a.dyingAt))); } // (étape 697 : une reconnexion)
      if (msg.pickups) pickups.set(msg.pickups);
      if (msg.obstacles) setObstacles(msg.obstacles); // (étape 751)
      if (msg.balls) { const ids = new Set(msg.balls.map((b) => b.id)); for (const [id, o] of [...balls]) if (!ids.has(id) && !o.t0 && !o.end) dropBall(id); /* (étape 768 : un tir vu partir finit sa course à l'écran) */ for (const b of msg.balls) addBall(b); } // (étape 764)
      if (msg.bolts) { const ids = new Set(msg.bolts.map((b) => b.id)); for (const id of [...bolts.keys()]) if (!ids.has(id)) dropBolt(id); for (const b of msg.bolts) addBolt(b); } // (étape 738)
      if (msg.meteors) { const ids = new Set(msg.meteors.map((m) => m.id)); for (const id of [...meteors.keys()]) if (!ids.has(id)) dropMeteor(id); for (const m of msg.meteors) addMeteor(m); } // (étape 736 : une reconnexion, une reprise)
      if (msg.gears && myId) gears = msg.gears[myId] ?? 0; // (étape 669 : montré par setList — et ci-dessous, ma tourelle détruite)
      if (msg.gears) { for (const k of Object.keys(allGears)) delete allGears[k]; Object.assign(allGears, msg.gears); } // (étape 778 : celles des autres)
      if (msg.cleared && cleared === null && !ended) showNext(level.n + 1); // (étape 671 : une reconnexion, niveau gagné)
      if ('clearing' in msg) showBravo(msg.clearing); // (étape 753)
      if (msg.levelAt && msg.levelAt !== level.at) newLevel(msg.level ?? level.n, msg.levelFrom ?? level.from, msg.levelAt); // (avant la liste : ma tourelle reprend sa place)
      setList(msg.armies);
      if (msg.gears) showGears(gears);
      renderGifts(); // (étape 778)
      if (msg.starts) { starts = msg.starts; showStarts(); }
    },
    /** Un tir (d'un autre joueur : le mien est déjà montré), ou ma position refusée par le serveur. */
    onEvent(msg) {
      if (msg?.type === 'turret_shot' && msg.owner !== myId) showShot(msg.id, msg.tx, msg.tz);
      if (msg?.type === 'turret_shot' && msg.hits?.length) { // (étape 659 : des mines touchées — détruites à 0 PV)
        syncClock(msg.serverTime);
        let gone = false, changed = false, mineDown = false, warriorDown = false, foeDown = false, giantDown = null; // (étape 742 : giantDown — 'dark' ou 'plain')
        for (const h of msg.hits) {
          if (h.obstacle) { // (étape 751 : un obstacle touché — à 0 PV, il disparaît dans une gerbe de pierres)
            if (h.hp > 0) { const o = obstacleList.find((q) => q.id === h.id); if (o) o.hp = h.hp; continue; }
            setObstacles(obstacleList.filter((q) => q.id !== h.id));
            const o = obstacles.destroy(h.id) ?? { kind: 'rock', x: h.x, z: h.z, r: 3 };
            effects.rockBurst(o.x, o.z, Math.max(0.6, o.r / 3));
            effects.fireball(o.x, o.z, o.r * 0.8, 0.4);
            playSfx(o.kind === 'rock' ? SFX_ROCK_DOWN : SFX_RUBBLE[Math.floor(Math.random() * SFX_RUBBLE.length)], { volume: 0.75 });
            continue;
          }
          const m = mineList.find((q) => q.id === h.id);
          if (!m) continue;
          if (h.shelled) { effects.muzzleFlash(h.x, GROUND_Y + 3, h.z, 0, 0, 0.7); playSfx(SFX_SHIELD_BREAK, { volume: 0.35, rate: 1.6 }); } // (étape 781 : le tir ricoche sur la carapace de Minothor)
          if (h.hp > 0) { // (étape 663 : une armée de guerriers perd des soldats — un nouvel objet, pour que sa formation change)
            if (h.men !== undefined && h.men !== m.men) { mineList = mineList.map((q) => (q === m ? { ...m, hp: h.hp, men: h.men } : q)); changed = true; } else m.hp = h.hp;
            continue;
          }
          armies.die(m.kind ?? 'mine', h.x, h.z, { id: h.id });
          mineList = mineList.filter((q) => q !== m);
          gone = true;
          if (m.kind === 'mine') mineDown = true; else if (m.kind === 'turret') foeDown = true; else if (m.kind === 'troll') giantDown = m.dark || giantDown === 'dark' ? 'dark' : 'plain'; else warriorDown = true;
        }
        if (gone || changed) pushArmies();
        if (mineDown) playSfx(SFX_MINE_DOWN, { volume: 0.7 });
        if (warriorDown && Math.random() < 0.5) playSfx(SFX_WARRIOR_DOWN, { volume: 0.7 }); // (étape 695 : une armée détruite — le son, une fois sur deux)
        if (giantDown) playSfx(giantDown === 'dark' ? SFX_GIANT_DOWN_DARK : SFX_GIANT_DOWN, { volume: 0.85 }); // (étape 742 : la mort d'un géant — à chaque fois)
        if (foeDown) playSfx(SFX_TURRET_DOWN, { volume: 0.7 }); // (étape 674 : une tourelle ennemie détruite)
      }
      if (msg?.type === 'turret_shot') for (const d of msg.drops ?? []) pickups.add(d);
      if (msg?.type === 'turret_shot' && msg.owner === myId && msg.gatling !== undefined) { gatling = Math.min(gatling, msg.gatling); const t = myTurret(); if (t) t.gatling = msg.gatling; } // (étape 730 : la jauge du serveur)
      if (msg?.type === 'power_used') { // (étape 730 : un bouclier, un éclair lancé)
        syncClock(msg.serverTime);
        const t = armyList.find((a) => a.id === msg.id);
        if (t) { t.powers = msg.powers; if (msg.power === 'shield') t.shield = msg.shield; }
        if (msg.owner === myId) Object.assign(powers, msg.powers);
        if (msg.power === 'shield') playSfx(SFX_SHIELD_ON, { volume: t?.owner === myId ? 0.85 : 0.5 });
        else {
          const ids = new Set(msg.ids ?? []);
          for (const m of mineList) if (ids.has(m.id)) { const p = armyPosAt(m, clock()); Object.assign(m, { x: p.x, z: p.z, path: [], at: clock(), stunUntil: msg.until, engaged: false }); }
          stunEnd = msg.until;
          pushArmies();
          playSfx(SFX_ANTIBOLT, { volume: 0.9 });
        }
      }
      if (msg?.type === 'shield_hit') { // (étape 730 : un bouclier touché — brisé à 0)
        const t = armyList.find((a) => a.id === msg.id);
        if (t) t.shield = msg.shield;
        if (msg.broke) { shieldFx.shatter(`s${msg.id}`); playSfx(SFX_SHIELD_BREAK, { volume: msg.owner === myId ? 0.9 : 0.55 }); }
      }
      if (msg?.type === 'turret_shot' && msg.gain && myId && (msg.allGears?.[myId] != null || msg.owner === myId)) { showGears(msg.allGears?.[myId] ?? msg.gears); playSfx(SFX_GEARS, { volume: 0.6 }); } // (étape 669 : des roues crantées gagnées ; étape 759 : partagées — chaque joueur)
      if (msg?.type === 'turret_shot' && msg.gain) { if (msg.allGears) Object.assign(allGears, msg.allGears); else allGears[msg.owner] = msg.gears; } // (étape 778 : les roues de chacun ; un boss — à tous)
      if (msg?.type === 'gears_given') { // (étape 778 : un don de roues crantées, entre deux niveaux)
        Object.assign(allGears, msg.gears ?? {});
        if (msg.to === myId) { countGearsUp(msg.gears[myId]); playSfx(SFX_GEARS, { volume: 0.6 }); } // (étape 779 : pas de texte — le nombre monte, en surbrillance)
        else if (myId && msg.gears?.[myId] != null) showGears(msg.gears[myId]);
        if (msg.from === myId) playSfx(SFX_GEARS, { volume: 0.45 });
        renderGifts();
      }
      if (msg?.type === 'stat_up') { // (étape 669 : une capacité passive augmentée)
        if (msg.owner != null && msg.gears != null) allGears[msg.owner] = msg.gears; // (étape 778)
        const t = armyList.find((a) => a.id === msg.id);
        if (t) { t.stats = { ...(t.stats ?? {}), [msg.stat]: msg.level }; t.hp = msg.hp; t.maxHp = msg.maxHp; }
        if (msg.owner === myId) { if (t) setList(armyList); else showStats({ ...baseLevels(), ...shownLevels, [msg.stat]: msg.level }); showGears(msg.gears); playSfx(SFX_STAT_UP, { volume: 0.6 }); }
        renderGifts(); // (étape 778 : ses roues ont changé) // (étape 747 : ma tourelle détruite — hors de la liste, ses cases suivent quand même)
      } // (étape 662 : un bonus tombe)
      if (msg?.type === 'pickup') { // un bonus ramassé
        pickups.collect(msg.id);
        if (msg.kind === 'heal') { const t = armyList.find((a) => a.id === msg.by); if (t && msg.hp !== undefined) t.hp = msg.hp; } // (étape 672 : la croix de santé — tous les PV)
        if (msg.owner === myId) { if (msg.kind === 'boost') fuel = msg.boost ?? fuelMax; playSfx(SFX_PICKUP, { volume: 0.75 }); }
        { const t = armyList.find((a) => a.id === msg.by); if (t) { if (msg.gatling !== undefined) t.gatling = msg.gatling; if (msg.powers) t.powers = msg.powers; } } // (étape 730 : le mitraillage, les charges)
        if (msg.owner === myId) { if (msg.gatling !== undefined) gatling = msg.gatling; if (msg.powers) Object.assign(powers, msg.powers); }
      }
      if (msg?.type === 'mine_boom') { // une mine explose contre une tourelle
        syncClock(msg.serverTime);
        if (!msg.giant) { mineList = mineList.filter((q) => q.id !== msg.id); armies.die('mine', msg.x, msg.z, { id: msg.id }); } // (étape 756 : la mine géante, elle, reste)
        const hits = msg.hits ?? [{ id: msg.target, hp: msg.hp }]; // (étape 710 : toutes les tourelles de sa zone)
        for (const h of hits) { const t = armyList.find((a) => a.id === h.id); if (t) t.hp = h.hp; }
        const mine = hits.some((h) => armyList.find((a) => a.id === h.id)?.owner === myId);
        pushArmies();
        if (msg.drop) pickups.add(msg.drop);
        effects.mineBlast(msg.x, msg.z, msg.r ?? 10); // (étape 710 : l'explosion de la Guerre des Dieux-Rois — la boule couvre sa zone)
        playSfx(SFX_MINE_BOOM, { volume: mine ? 0.85 : 0.5 });
      }
      if (msg?.type === 'boss_bolt') { syncClock(msg.serverTime); addBolt(msg); } // (étape 738 : la foudre du boss annoncée)
      if (msg?.type === 'bolt_hit') for (const h of msg.hits ?? []) { const t = armyList.find((a) => a.id === h.id); if (t) t.hp = h.hp; } // (… qui frappe)
      if (msg?.type === 'meteor_warn') { syncClock(msg.serverTime); addMeteor(msg); } // (étape 736 : une météorite annoncée — sa zone d'impact)
      if (msg?.type === 'boss_quake_warn') quakeWarn = { x: msg.x, z: msg.z, r: msg.r, at: msg.at, until: msg.until }; // (étape 781 : l'onde de choc de Minothor, annoncée ; étape 784 : le séisme jusqu'à until)
      if (msg?.type === 'boss_quake') { // (… elle frappe)
        for (const h of msg.hits ?? []) { const t = armyList.find((a) => a.id === h.id); if (t) t.hp = h.hp; }
        quakeWarn ??= { x: msg.x, z: msg.z, r: msg.r, at: msg.serverTime, until: msg.until };
        playSfx(SFX_FIGHT.troll, { volume: msg.tick > 1 ? 0.6 : 0.9 }); // (étape 784 : un coup par seconde pendant 5 s)
        if (!(msg.tick > 1)) playSfx(SFX_METEORS[0], { volume: 0.6, rate: 0.7 });
      }
      if (msg?.type === 'meteor_hit') { // (… son impact : les tourelles touchées)
        for (const h of msg.hits ?? []) { const t = armyList.find((a) => a.id === h.id); if (t) t.hp = h.hp; }
        dropMeteor(msg.id);
      }
      if (msg?.type === 'turret_dying') { // (étape 697 : à 0 PV — elle surchauffe, puis explose)
        dying.add(msg.id);
        armies.overheat(msg.id, msg.ms ?? 2000);
        const t = armyList.find((a) => a.id === msg.id);
        if (t) t.hp = 0;
        if (msg.owner === myId) held.clear();
      }
      if (msg?.type === 'turret_down') { // une tourelle détruite
        dying.delete(msg.id);
        armies.die('ancient', msg.x, msg.z, { id: msg.id }); // (étape 670 : celle-là — pas une alliée tout près ; étape 674 : la tourelle ancienne)
        armyList = armyList.filter((a) => a.id !== msg.id);
        shown.delete(msg.id);
        pushArmies();
        playSfx(SFX_TURRET_DOWN, { volume: 0.8 });
        notify(msg.owner === myId ? 'Vous avez été éliminé' : `${playerNames.get(msg.owner) ?? 'Un joueur'} a été éliminé`, colorOf(msg.owner)); // (étape 783 : en petit, en haut — plus de grand titre)
        if (msg.owner === myId) { if (!ended) spectator.hidden = false; gatling = 0; powers.shield = powers.lightning = 0; } // (étape 732 : ses bonus ramassés, perdus)
      }
      if (msg?.type === 'foe_ball') { // (étape 764 : une tourelle ennemie tire un boulet — tout droit, vers sa cible : à esquiver)
        syncClock(msg.serverTime);
        const tx = msg.x + msg.dx * msg.range, tz = msg.z + msg.dz * msg.range;
        const muzzles = armies.turretShot(msg.from, tx, tz, true) ?? []; // (étape 766 : comme à la Guerre — la tête se tourne, le feu aux canons)
        for (const m of muzzles) effects.muzzleFlash(m[0], m[1], m[2], tx - m[0], tz - m[2], 0.55);
        addBall(msg, muzzles); // (… et les boulets en sortent)
        const t = armyList.find((a) => a.id === msg.target);
        playSfx(SFX_SHOTS[0], { volume: t?.owner === myId ? 0.7 : 0.45 }); // (étape 767 : le son de la tourelle mobile)
      }
      if (msg?.type === 'ball_boom') { // (… il explose : sur la tourelle touchée, ou au bord de la zone)
        const t = msg.target != null ? armyList.find((a) => a.id === msg.target) : null;
        if (t) t.hp = msg.hp;
        endBall(msg, t != null); // (étape 768 : les boulets vont jusqu'au point d'explosion, puis l'impact et son son)
      }
      if (msg?.type === 'gunner_shot') { // (étape 685 : des canonniers tirent sur une tourelle dans leur zone — toujours touchée)
        const t = armyList.find((a) => a.id === msg.target);
        if (t) t.hp = msg.hp;
        const p = armies.positionOf(msg.id, clock());
        if (!document.hidden) { // (étape 687 : la salve de la Guerre, à peine visible de si haut — un éclair à chaque fusil et une petite explosion sur la cible)
          const muzzles = armies.gunnerShot(msg.id, msg.tx, msg.tz) ?? [[p?.x ?? msg.x, 1.5, p?.z ?? msg.z]];
          for (const [x, y, z] of muzzles) effects.muzzleFlash(x, y, z, msg.tx - x, msg.tz - z, 0.35);
          effects.volley(muzzles, msg.tx, msg.tz);
          effects.fireball(msg.tx, msg.tz, 1.8, 0.3);
        }
      }
      if (msg?.type === 'warrior_hit' || msg?.type === 'quake_hit') { // (étape 663 : des guerriers frappent une tourelle ; étape 723 : le séisme d'un géant)
        const t = armyList.find((a) => a.id === msg.target);
        if (t) t.hp = msg.hp;
      }
      if (msg?.type === 'level_clear') showNext(msg.next ?? msg.level + 1); // (étape 671 : l'hôte lance le suivant ; étape 681 : sans « Niveau N terminé »)
      if (msg?.type === 'level_start' || msg?.type === 'game_retry') dying.clear(); // (étape 697)
      if (msg?.type === 'level_start' || msg?.type === 'game_retry') { // (étape 664 : la console — « niveau N » —, ou « Réessayer » : les ennemis restants détruits)
        syncClock(msg.serverTime);
        if (msg.type === 'game_retry') { // (étape 671 : « Réessayer » — les ennemis disparaissent d'un coup, sans leur mort animée)
          ended = false; endedAt = null; over.hidden = true; held.clear(); showGears(0);
          fadeEffects(1, 0); // (étape 697)
          mineList = []; pickups.set([]); pushArmies();
        } else {
          for (const k of msg.killed ?? []) armies.die(k.kind, k.x, k.z, { id: k.id });
          if (msg.killed?.length) { mineList = []; pickups.set([]); pushArmies(); playSfx(SFX_MINE_DOWN, { volume: 0.6 }); }
        }
        if (msg.levelAt !== level.at) newLevel(msg.level, msg.levelFrom, msg.levelAt);
      }
      if (msg?.type === 'game_over') showOver(msg); // (étape 660)
      if (msg?.type === 'turret_fix') {
        const o = shown.get(msg.id);
        if (o) { Object.assign(o, { x: msg.x, z: msg.z, vx: 0, vz: 0 }); sent = null; }
      }
    },
    /**
     * Étape 665 : pendant l'écran de chargement — un exemplaire de tout ce qui apparaîtra en partie (la tourelle, la mine, les
     * armées de guerriers à chaque effectif, en marche et au combat, leurs morts, le bonus de boost, les tirs et explosions),
     * les shaders compilés, un premier rendu ; et les calculs des chemins (le moteur de la partie solo, dans cette page) lancés
     * une première fois. onProgress(0 à 1).
     */
    async prewarm(onProgress) {
      const t0 = performance.now();
      try { // (les chemins des guerriers : quelques recherches sur la vraie carte)
        const pts = [];
        for (let k = 0; pts.length < 12 && k < 400; k++) { const x = (Math.random() * 2 - 1) * 60, z = (Math.random() * 2 - 1) * 60; if (walkableAt(map, x, z)) pts.push([x, z]); }
        for (let i = 1; i < pts.length; i++) {
          const p = findPath(map, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
          if (p) armyPosAt({ x: pts[i - 1][0], z: pts[i - 1][1], path: p, at: 0, speed: 3 }, 1000);
        }
      } catch (e) { console.warn('prewarm : chemins', e); }
      const r = await prewarmScene({ renderer, scene, camera, groundY: GROUND_Y, effects, onProgress, build: (root, { groundY, camera: cam, effects: fx, X, Z }) => {
        const warm = createArmies({ scene: root, groundY, container: null, camera: cam, clock: () => 0, badges: false, banners: false, square: true, unitScale: UNIT_SCALE, shadowOpacity: SHADOW_OPACITY });
        const list = [
          { id: 1, owner: 'w', kind: 'turret', level: 1, hp: 50, maxHp: 50, x: X, z: Z, aim: 0, path: [], at: 0 },
          { id: 3, owner: 'w', kind: 'ancient', level: 1, hp: 50, maxHp: 50, x: X - 12, z: Z, aim: 0, path: [], at: 0 }, // (étape 674 : les tourelles des joueurs)
          { id: 2, owner: 'w', kind: 'mine', hp: 10, maxHp: 10, x: X + 12, z: Z, path: [[X + 40, Z]], at: 0, speed: 9 },
        ];
        [10, 9, 5, 1].forEach((men, i) => {
          list.push({ id: 10 + i, owner: 'w', kind: 'infantry', men, hp: men, maxHp: 10, x: X + 20 + i * 10, z: Z + 15, path: [[X + 20 + i * 10, Z + 60]], at: 0, speed: 3 });
          list.push({ id: 20 + i, owner: 'w', kind: 'infantry', men, hp: men, maxHp: 10, x: X + 20 + i * 10, z: Z + 30, path: [], at: 0, speed: 3, engaged: true });
          list.push({ id: 40 + i, owner: 'w', kind: 'archer', men, hp: men, maxHp: 10, x: X + 20 + i * 10, z: Z + 60, path: [[X + 20 + i * 10, Z + 100]], at: 0, speed: 3 }); // (étape 685 : les canonniers)
          list.push({ id: 30 + i, owner: 'w', kind: 'saboteur', men, hp: men, maxHp: 10, x: X + 20 + i * 10, z: Z + 45, path: [[X + 20 + i * 10, Z + 90]], at: 0, speed: 5 }); // (étape 684 : les pilleurs)
        });
        list.push({ id: 60, owner: 'w', kind: 'troll', hp: 200, maxHp: 200, x: X + 80, z: Z + 30, path: [[X + 80, Z + 90]], at: 0, speed: 3 }); // (étape 723 : le géant…)
        list.push({ id: 61, owner: 'w', kind: 'troll', hp: 200, maxHp: 200, x: X + 100, z: Z + 30, path: [], at: 0, speed: 3, quakeUntil: Infinity }); // (… et son séisme)
        list.push({ id: 63, owner: 'w', kind: 'troll', dark: true, boss: true, size: BOSS.size, hp: 1000, maxHp: 1000, x: X + 140, z: Z + 30, path: [], at: 0, speed: 3, quakeUntil: Infinity }); // (étape 738 : le boss)
        list.push({ id: 62, owner: 'w', kind: 'infantry', men: 20, hp: 50, maxHp: 50, unitHp: 2.5, x: X + 120, z: Z + 30, path: [], at: 0, speed: 3 });
        for (const a of list) a.popFull = true;
        warm.set(list, () => ENEMY_COLOR, true);
        warm.update(0.016, 100, 800, 600);
        warm.warmDeaths?.();
        warm.die('turret', X, Z); warm.die('ancient', X - 12, Z); warm.die('mine', X + 12, Z); warm.die('infantry', X + 20, Z + 30); warm.die('saboteur', X + 20, Z + 45); warm.die('archer', X + 20, Z + 60); // (leurs morts : éclats, corps)
        warm.update(0.016, 200, 800, 600);
        const pk = createPickups({ scene: root, groundY });
        pk.add({ id: 1, kind: 'boost', x: X, z: Z + 50 }); pk.add({ id: 2, kind: 'heal', x: X + 10, z: Z + 50 });
        pk.add({ id: 3, kind: 'gatling', x: X + 20, z: Z + 50 }); pk.add({ id: 4, kind: 'shield', x: X + 30, z: Z + 50 }); pk.add({ id: 5, kind: 'lightning', x: X + 40, z: Z + 50 }); // (étape 730)
        const sb = createShieldBubbles({ scene: root }); // (étape 730 : le bouclier, et ses éclats)
        sb.sync([{ key: 'w', x: X - 30, z: Z, r: SHIELD_R, h: SHIELD_H, color: '#38bdf8' }], 0, 0.6); sb.shatter('w'); sb.update(0.016);
        const sa = createShieldAura({ scene: root, camera: cam, groundY, bolts: 9, period: 0.9, show: 0.3, size: 3 }); // (… l'aura des ennemis paralysés)
        for (let k = 0; k < 6; k++) sa.sync([{ key: 1, x: X + 20, z: Z + 30, r: 3.2, h: 3.4 }], k * 0.1);
        pk.update(0.016); pk.collect(2); pk.update(0.016);
        fx?.muzzleFlash(X, 3, Z + 70, 1, 0, 0.55); fx?.fireball(X + 20, Z + 70, 2.4, 0.3); fx?.fireball(X + 40, Z + 70, 3.2, 0.45);
        // (étape 711 : ce qui n'arrivait qu'en partie — l'explosion d'une mine, la salve et le tir des canonniers, le tir de la
        // tourelle, la poussière du combat, le feu des pots d'échappement, la fumée de la surchauffe, la tourelle qui rougit, la
        // traînée de feu du boost)
        fx?.mineBlast(X + 60, Z + 70, 10);
        if (fx) { // (étape 736 : une météorite — sa zone d'impact, sa chute, son impact : éclats et terre brûlée)
          meteorMark(root).node.position.set(X + 60, groundY, Z + 20);
          const sk = createSky({ scene: root, groundY, effects: fx, strike: () => {} });
          sk.add([{ kind: 'meteor', x: X + 60, z: Z + 20, r: METEOR.radius, at: 1000, fallMs: 1800 }, { kind: 'meteor', x: X + 80, z: Z + 20, r: METEOR.radius, at: 400, fallMs: 1800 }], 0, 0);
          sk.update(0); sk.update(500);
          const bm = boltMark(root); bm.node.position.set(X + 100, groundY, Z + 20); // (étape 738 : la foudre du boss — l'alerte, la zone, les éclairs)
          const bm2 = boltMark(root); bm2.node.position.set(X + 120, groundY, Z + 20); bm2.warn.visible = false;
          for (let k = 0; k < 4; k++) zap(root, X + 120 + k, Z + 20, groundY, fx);
        }
        const gm = warm.gunnerShot(40, X + 20, Z + 100);
        fx?.volley(gm ?? [[X + 20, 1.5, Z + 60]], X + 20, Z + 100);
        fx?.fireball(X + 20, Z + 100, 1.8);
        warm.turretShot(1, X, Z + 20, false); warm.turretShot(3, X - 12, Z + 20, false);
        fx?.emitCombat?.('warm-a', X + 20, Z + 30, 0.1, 40, 2.4);
        fx?.emitQuake?.('warm-q', X + 100, Z + 30, GIANT.range, 0.1); // (étape 723)
        fx?.emitSmoke?.('warm-s', X - 12, 7.5, Z, 0.1, 10);
        const pipes = warm.exhaustsOf?.(3);
        for (const [k, q] of (pipes ?? []).entries()) fx?.emitExhaust?.(`warm-e${k}`, q[0], q[1], q[2], q[3], q[4], q[5], 0.1);
        warm.overheat(1, 2000); warm.overheat(3, 2000);
        warm.update(0.5, 300, 800, 600);
        const trail = createBoostTrail({ scene: root });
        for (let k = 0; k < 4; k++) trail.update([[X - 12 + k, 7, Z, 0, 0, -1], [X - 10 + k, 7, Z, 0, 0, -1]], k * 0.05);
        fx?.update?.(0.016);
      } });
      onClientLog?.('prewarm', `${Math.round(performance.now() - t0)} ms (assets ${r.build}, textures ${r.textures}, shaders ${r.compile}, rendu ${r.render})`);
    },
    /** Étape 664 : la réponse du serveur à une commande de la console. */
    receiveCheat(msg) { devConsole.receive(msg); },
    setCountdown() {},
    begin() {},
    /**
     * Étape 677 : la pause — { by, byName, at (heure du serveur), system } ou null (la reprise : l'horloge ne repart qu'avec la
     * situation suivante, déjà recalée par le serveur — sinon tout sauterait de la durée de la pause).
     */
    setPause(p) {
      pauseUi.enable();
      if (p) {
        pauseInfo = { by: p.by, byName: p.byName, system: !!p.system };
        pausedAt = Number.isFinite(p.at) ? p.at : clock();
        resumePending = false;
        held.clear();
        setAudioPaused(true);
      } else if (pauseInfo) {
        pauseInfo = null;
        setAudioPaused(false);
        resumePending = true;
        setTimeout(() => { if (resumePending) { resumePending = false; pausedAt = null; } }, 1500); // (au cas où)
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      setAudioPaused(false);
      motor?.stop(0); motor = null; // (étape 691)
      boostSfx?.stop(0); boostSfx = null; // (étape 693)
      gatlingSfx?.stop(0); gatlingSfx = null; // (étape 731)
      for (const h of otherBoostSfx.values()) h.stop(0); otherBoostSfx.clear(); // (étape 695)
      for (const h of fightSfx.values()) h.stop(0); fightSfx.clear(); // (étape 696)
      fadeEffects(1, 0); // (étape 697)
      duckMusic(1, 0); // (étape 689 : la musique des autres jeux, à son volume ; le salon l'arrête)
      cancelAnimationFrame(raf);
      clearTimeout(bannerTimer); clearTimeout(levelTimer);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointercancel', onUp);
      joystick?.dispose(); aimStick?.dispose(); touchPad?.dispose(); // (étape 790)
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', noMenu);
      if (gameActions && gameActionsHome) { gameActions.classList.remove('is-docked'); gameActionsHome.append(gameActions); }
      try { volume.dispose?.(); devConsole.dispose(); fullscreen.dispose?.(); markGeo.dispose(); ruler.geometry.dispose(); rulerMat.dispose(); armies.dispose(); effects.dispose(); obstacles.dispose(); grass?.dispose(); grassTex.dispose(); for (const tr of boostTrails.values()) tr.dispose(); pickups.dispose(); shieldFx.dispose(); stunAura.dispose(); sky.dispose(); boltRingGeo.dispose(); boltEdgeGeo.dispose(); for (const m of [boltRingMat, boltLiveMat, boltEdgeMat, boltZigMat]) m.dispose(); for (const b of zigPool) { b.mesh.geometry.dispose(); b.mesh.material.dispose(); } meteorRingGeo.dispose(); meteorFillGeo.dispose(); meteorRingMat.dispose(); } catch (err) { console.error(err); }
      island.dispose(); scenery.dispose(); ocean?.dispose(); falls?.dispose();
      markMat.dispose(); zoneGeo.dispose();
      spawnFillGeo.dispose(); spawnRingGeo.dispose(); spawnFillMat.dispose(); spawnRingMat.dispose(); spawnFill.dispose(); spawnRing.dispose(); // (étape 714)
      ballGeo.dispose(); ballMat.dispose(); // (étape 764)
      quakeRingGeo.dispose(); quakeFillGeo.dispose(); quakeRingMat.dispose(); quakeFillMat.dispose(); // (étape 781)
      foeZoneGeo.dispose(); foeFillGeo.dispose(); giantZoneGeo.dispose(); giantFillGeo.dispose(); bossZoneGeo.dispose(); bossFillGeo.dispose(); for (const m of [foeLine, foeLineHot, foeFill, foeFillHot]) m.dispose(); // (étape 676) // (la forme de l'arc est partagée : sel-ring.js)
      for (const m of zoneMeshes.values()) m.material.dispose();
      setGameSettings(null); keySettings.dispose();
      container.style.userSelect = container.style.webkitUserSelect = prevSelect;
      renderer.dispose();
      container.classList.remove('dn-void');
      container.replaceChildren();
    },
  };
}
