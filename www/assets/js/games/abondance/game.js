// Abondance (ex-Damnation) : l'archipel du plan, au milieu de l'océan, vu en isométrique (caméra déplaçable).
// Les joueurs choisissent leur zone, puis exploitent les ressources (clic droit) avec leurs ouvriers.
// Le terrain expose `contains(x, z)` (terre ferme ?) et `rings` (contours) pour poser des éléments dessus plus tard.

import * as THREE from 'three';
import { createRosterPanel } from '../shared/roster-panel.js';
import { portraitImage, preloadPortraits } from './loading-screen.js'; // (étape 494 : + le préchargement des portraits)
import { prewarmScene } from './prewarm.js';
import { PLAYABLE_TEAMS } from './reglages.js'; // (étape 494) // (étape 354 : tout prêt au départ — textures, assets, shaders)
import { DIEU_ROIS, DIEU_REINES } from './dieu-rois.js';
import { createIsland, GROUND_Y } from './island.js';
import { playMusic, stopMusic, getVolume, setVolume, onVolumeChange, playSfx, preloadSfx, playSfxHandle, setAudioPaused, preloadMusic } from '../../sound.js';

/**
 * La musique de la partie (étapes 175-176) : les morceaux sont joués l'un après l'autre, en boucle
 * (1 -> 2 -> 1 -> 2…) — fichiers dans assets/audio/abondance/.
 */
// Étape 259 : la musique suit le cycle du temps — deux morceaux par phase, l'un tiré au hasard à chaque fois (Abondance, plus
// longue que ses morceaux : l'autre enchaîne ensuite) ; d'une phase à l'autre, un fondu
const PHASE_MUSIC = Object.fromEntries([['abondance', 2], ['crepuscule', 1], ['obscurite', 1]].map(([id, n]) => [id, [1, 2].slice(0, n).map((k) => new URL(`../../../audio/abondance/musique/${id}-${k}.mp3`, import.meta.url).href)]));
const phaseTracks = (id) => { const [a, b] = Math.random() < 0.5 ? PHASE_MUSIC[id] : [...PHASE_MUSIC[id]].reverse(); return id === 'abondance' ? [a, b] : [a]; }; // (étape 266 : crépuscule et obscurité, un seul morceau chacun)
const PHASE_FADE_S = 4; // s : fondu entre deux musiques de phase
import { createOcean } from './ocean.js';
import { createRocks } from './rocks.js';
import { createRivers } from './rivers.js';
import { createDecor } from './decor.js';
import { createCommerce } from './commerce.js';
import { createStartSpots } from './start-spots.js';
import { createConstructionSites } from './construction.js';
import { createUpgradesPanel } from './upgrades-panel.js';
import { createOnboarding } from './onboarding.js';
import { armyRank, damageOf, fmtDamage } from './army-stats.js'; // (étape 201 : le panneau « Armée » est supprimé : ses statistiques vont dans « Unité / bâtiment »)
import { preloadUnitImages, preloadImages } from './unit-images.js';
import { createProductionPanel } from './production-panel.js';
import { SVG as RES_SVG, ROWS as RES_ROWS } from './resource-bar.js';
import { MENU_ICONS } from './menu-icons.js';
import { getPref, onPrefChange } from '../../prefs.js'; // (étape 303 : paramètres d'affichage) // (étape 299 : l'iconographie du menu du centre et de l'alliance)
const RES_COLOR = Object.fromEntries(RES_ROWS.map((r) => [r.id, r.color]));
import { createFogOfWar, noFog, FOW } from './fog-of-war.js';
import { isWalkable } from './pathfind.js';
const _sv = new THREE.Vector3();
import { createShadow } from './shadow.js';
import { createFalls } from './falls.js';
import { WATER_OUTER, WATER_HOLES, smooth as smoothRing } from './terrain.js';
import { createSunShadows } from './sun-shadows.js';
import { isLand, allRings, ROCKS, DECOR, landBounds, bridgeAt, riverDistance, RIVER_HALF } from './terrain.js';
import { IsoCameraControls, ZOOM_MIN, ZOOM_REF } from './camera-controls.js';
import { createPerfHud } from './perf-hud.js'; // (étape 375 : les statistiques de performance, en direct)
import { createDevConsole } from './dev-console.js'; // (étape 376 : la console de développement — F4)
import { createPlacement } from './placement.js';
import { createResources, RESOURCE_INFO, EXPLOITED_NAME, NUCLEAR_SMOKE, SAWMILL_SMOKE, MINE_SMOKE, CRYSTAL_SMOKE } from './resources.js';
import { createBoulders } from './boulders.js';
import { createInfoPanel } from './info-panel.js'; // (étape 198 : panneau « Unité / bâtiment ») // (étape 196 : rochers destructibles sur des ressources)
import { createContextMenu } from './context-menu.js';
import { createResourceBar } from './resource-bar.js';
import { observeStars } from './stars.js'; // (étape 545 : les étoiles en SVG)
import { unitHp, turretMaxHp, ARMY_MEN, BUILD_TIMES } from './zones.js'; // (étape 544 : les PV d'une unité à produire)
import { EXPLOIT, STOCKS, WORKER_PRICE, ZONE_RADIUS, ZONE_BASE_RADIUS, inZone, zoneRadiusAt, ARMY_MAX, armyMax, recruitPrice, turretDamage, TURRET_LEVEL_COST, SABOTAGE_MS, SABOTAGE_COOLDOWN_MS, CAPTURE_MS, towerRangeAt, ARMY_RANGE, HP, exploitHp, UPGRADES, CENTER_LEVEL_UP, upgradeOffered, centerMaxHp, repairCost, REPAIR_SPEED, ARMY_TYPES, armyTypeOffered, armyRange, armyPrice, isArcher, TOWER_HP, TOWER_MAX, TOWER_LEVEL, towerCost, towerRange, influenceZones, inInfluence, towerSpotOk, MINE_MAX, MINE_RANGE, MINE_COST, MINE_DAMAGE, MINE_HP, hasMines, mineSpotOk, hasUpgrade, NUKE_COST, NUKE_RADIUS, NUKE_DAMAGE, BOLT_MS, QUAKE_COOLDOWN_MS, towerMaxHp, ANTINUKE_COST, canAttack, inEnemyZone, STOCK_NAMES, STOCK_PLURAL, REPAIR_WOOD_PER_HP, QUAKE_MS, QUAKE_DPS, TURRET_SHOT_S, TURRET_MAX_LEVEL, sabotageRange, SABOTAGE_EXTRA_RANGE, ARMY_MAX_MEN, visionCircles, ccStars, buildOf, buildMs, NUKE_DELAY_MS, isBarracks, isConvoy, armyPosAt, BARRACKS_MOVE_LEVEL, BARRACKS_SPEED, TURRET_SALVO, TURRET_SALVO_GAP_S, TOWER_WORKERS, BARRACKS_WORKERS, barracksWorkers, BARRACKS_MAX, BARRACKS_COSTS, barracksCost, barracksMaxHp, barracksRange, barracksLevel, NODE_RESERVE, BOULDER_HP, ROCK_HP, rockMaxHp, BARRACKS_RECT, centerFootprint, barracksFootprint, TOWER_RADIUS, CYCLE_PHASES, productiveMs, isDarkAt, DARK_EVENTS, NIGHT_RELICS, heroPerk, DARK_ARMY, armyTypeName, withCrystals, darkArmyMax, darkArmyCrystals, darkBarracksCost, NIGHT_DECOR, ROCK_WOOD, MESSENGER, isMessenger, PILLAGE, STOCK_PLURAL as STOCK_PLURAL_ALL, BUILDING_YAW, exploitSolid, centerSolid, barracksSolid, CENTER_RESERVE, BURY_MS, CENTER_REBUILD_COST, centerSpotOk, cyclePhaseAt, HERO_ACTIVE_LEVEL, REGEN_HIT_PAUSE_MS, ANCIENT } from './zones.js';
import { createMines } from './mines.js';
import { createTowers, TOWER_HEIGHT, BARRACKS_HEIGHTS, barracksSmoke } from './tower.js';
import { createZoneRing, setInfluenceShown } from './zone-ring.js';
import { createArmySelectPanel } from './army-select-panel.js';
import { createHatchZones } from './hatch-zones.js'; // (étape 590 : les zones non constructibles, à la pose)
import { CRYSTAL_SPOTS } from './zones.js'; // (étape 581 : le panneau « Armée »)
import { selRingGeometry, disposeSelRings, SEL_RING_SPIN } from './sel-ring.js'; // (étape 580 : l'arc de sélection)
import { createArmies, hasBanner, ARMY_HEIGHT } from './army.js';
import { createChat } from './chat.js';
import { createDayCycle } from './day-cycle.js';
import { createRelics } from './night-relics.js';
import { createCursedZones } from './cursed-zones.js';
import { createElectrocution } from './electrocution.js';
import { createShieldBubbles } from './shield-bubble.js'; // (étape 449 : le bouclier de Valérion)
import { createHealPlus } from './heal-plus.js'; // (étape 449 : la régénération de Valérion)
import { createProsperityHalos } from './prosperity-halo.js'; // (étape 462 : la prospérité d'Atlasien)
import { createCraters } from './craters.js'; // (étape 465 : les cratères de la tourelle ancienne)
import { createFireFx } from './fire-fx.js'; // (étape 489 : le feu de Kleomène — flammèches, brasier)
import { createShieldAura } from './shield-aura.js'; // (étape 443) // (étape 314) // (étape 281 : le décor maudit)

/** Étape 293 : un décalage local (x, z) d'un bâtiment, tourné comme lui (BUILDING_YAW) — les fumées de ses cheminées. */
const yawed = ({ x, z }) => [x * Math.cos(BUILDING_YAW) + z * Math.sin(BUILDING_YAW), -x * Math.sin(BUILDING_YAW) + z * Math.cos(BUILDING_YAW)];
import { createShields } from './dark-shields.js'; // (étape 279 : le bouclier de Néoptis) // (étape 279 : les objets de la nuit)
import { createSky } from './sky.js'; // (étape 262 : météorites, tonnerre du chaos) // (étape 258 : le cycle du temps) // (étape 251 : messages entre joueurs)
import { createArmyOrders } from './army-orders.js';
import { createEffects } from './effects.js';
import { createPanelActions } from './panel-actions.js'; // (étape 386 : les actions dans le panneau « Unité / bâtiment »)
import { createCoinFlow } from './coin-flow.js'; // (étape 383 : les pièces d'or du détournement)
import { createHoverLabels } from './hover-labels.js';
import { chimneyTops, centerHeight } from './command-center.js';
import { colorFor } from '../shared/palette.js';

function defaultRendererFactory(canvas) {
  return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' }); // (étape 178 : fond transparent : l'image de fond se voit)
}

/**
 * Étape 232 : sélection — le sceau fourni (un anneau de symboles mystiques) posé au sol autour de l'élément sélectionné, à la
 * couleur de son joueur, qui tourne lentement. (La texture est blanche, ses motifs en niveaux de gris : la couleur la teinte.)
 */
const GHOST_OK = '#3ddc6a'; // (étape 339) hologramme de construction : vert si on peut poser, rouge sinon (hors zone…)
function createSelectionDiscs(scene, groundY) {
  // Étape 580 : plus de sceau plein — un ARC fin qui tourne autour de chaque élément (sel-ring.js), à la couleur donnée
  const mat = noFog(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  const pool = [];
  const make = () => {
    const m = new THREE.Mesh(selRingGeometry(2), mat);
    m.renderOrder = 1;
    scene.add(m);
    pool.push(m);
  };
  return {
    /** list : [{ x, z, r }, ...] (vide : aucun arc) — r : le rayon à entourer (le contact de l'élément avec le sol). */
    show(list, color) {
      while (pool.length < list.length) make();
      mat.color.set(color);
      const spin = (performance.now() / 1000) * SEL_RING_SPIN;
      pool.forEach((m, i) => {
        const d = list[i];
        m.visible = !!d;
        if (!d) return;
        const g = selRingGeometry(d.r);
        if (m.geometry !== g) m.geometry = g;
        m.position.set(d.x, groundY + 0.15, d.z); // (étape 464 : un peu plus haut — visible sur les ponts)
        m.rotation.y = spin + i * 1.3;
      });
    },
    hide() { for (const m of pool) m.visible = false; },
    dispose() { for (const m of pool) scene.remove(m); mat.dispose(); },
  };
}

export async function createGame({ container, onPlace, onExploit, onStopExploit, onBuyWorker, onBuildArmy, onBuildBarracks, onMoveArmy, onMoveBarracks, onRecruit, onAttack, onCloseGame, onUpgrade, onRepair, onPause, onResume, onCancelRepair, onBuildTower, onRebuildCenter, onHeroShield, onHeroAncient, onHeroStorm, onHeroInvis, onHeroBlaze, onHeroEye, onPlaceMine, onQuake, onLaunchNuke, onPrepareBolt, onBuryMine, onUnburyMine, onAddAntinukes, onSabotage, onTurretLevel, onChat, onCheat, onTrain, onKickDropped, onAllyRequest, onAllyAnswer, onPillage, onClientLog, rendererFactory = defaultRendererFactory } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.style.cursor = 'default';

  const renderer = rendererFactory(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); // plafonné : la scène reste légère
  // Étape 325 : DIAGNOSTIC de l'affichage 3D — chez certains joueurs, la vue 3D devient blanche alors que la partie continue.
  // Un shader qui ne compile pas sur leur carte graphique, ou le contexte WebGL perdu (carte saturée, pilote réinitialisé) :
  // on le signale au serveur (journal, avec la carte graphique et le navigateur) et, contexte perdu, on prévient le joueur.
  let disposing = false, lostAt = 0;
  const gpuInfo = (() => {
    try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { return '?'; }
  })();
  const reportGl = (kind, detail = '') => { try { onClientLog?.(kind, `${detail} | GPU : ${gpuInfo} | ${navigator.userAgent}`); } catch { /* rien */ } };
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const txt = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].map((t) => (t ?? '').trim()).filter(Boolean).join(' / ');
    console.error('THREE.WebGLProgram : erreur de shader', txt);
    reportGl('shader', txt.slice(0, 700));
  };
  const lostNote = document.createElement('div');
  lostNote.className = 'gl-lost';
  lostNote.hidden = true;
  lostNote.style.cssText = 'position:absolute;inset:auto 50% 50% auto;transform:translate(50%,50%);z-index:50;max-width:min(420px,90vw);padding:18px 20px;border-radius:14px;background:rgba(12,14,24,.92);color:#eef;font:15px/1.45 system-ui,sans-serif;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.5)';
  lostNote.innerHTML = "<p style=\"margin:0 0 12px\">L'affichage 3D s'est interrompu (carte graphique saturée ou réinitialisée). La partie continue : reprise de l'affichage en cours…</p>";
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button'; reloadBtn.textContent = 'Recharger la page';
  reloadBtn.style.cssText = 'padding:8px 16px;border-radius:10px;border:0;background:#ffd25a;color:#222;font-weight:600;cursor:pointer';
  reloadBtn.addEventListener('click', () => location.reload());
  lostNote.append(reloadBtn); // (ajouté à la scène quand il sert : le conteneur est vidé plus bas)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // (le navigateur pourra le rendre : three.js reconstruit alors l'affichage)
    if (disposing) return;
    lostAt = performance.now();
    if (!lostNote.isConnected) container.append(lostNote);
    lostNote.hidden = false;
    reportGl('context_lost');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lostNote.hidden = true;
    reportGl('context_restored', `après ${Math.round(performance.now() - lostAt)} ms`);
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  const island = createIsland();
  const controls = new IsoCameraControls({ canvas, box: island.box });
  let zoomLimited = false; // (étape 359 : le dézoom est limité dès la fin du placement)
  const camera = controls.camera;
  // Étape 178 : plus d'océan autour de l'île : elle flotte dans le vide, sur une image de fond (CSS, .dn-void) ; l'eau ne
  // remplit que l'île (lacs et rivières), et les rivières se jettent dans le vide en cascades
  const ocean = createOcean({ outline: WATER_OUTER ? smoothRing(WATER_OUTER) : null, holes: (WATER_HOLES ?? []).map((h) => smoothRing(h)) }); // (étape 413 : pas d'eau dans le vide du milieu)
  renderer.setClearColor(0x000000, 0);
  container.classList.add('dn-void');
  const falls = createFalls();
  const shadow = createShadow();
const TURRET_SALVO_N = TURRET_SALVO; // obus par salve de la tourelle mécanique (étape 154 : réglage partagé avec le serveur, chacun fait sa part des dégâts à l'impact)
  const rocks = createRocks(); // décor infranchissable (étape 81)
  const relics = createRelics({ scene, groundY: GROUND_Y }); // (étape 279 : les objets de la nuit)
  let relicList = [];
  const shields = createShields({ scene });
  let shieldK = 0; // (étape 279 : le bouclier de Néoptis, en fondu)
  const cursed = createCursedZones({ scene, groundY: GROUND_Y }); // (étape 281 : sous le décor destructible, pendant l'Obscurité)
  let cursedK = 0;
  let fogSeenSet = false; // (étape 572)
  const rivers = createRivers(); // étape 167 : rivières et ponts en pierre
  const decor = createDecor();   // étape 167 : statue du spartiate, ruines romaines, fleurs
  const fow = createFogOfWar(); // brouillard de guerre (étape 82)
  const startSpots = createStartSpots({ scene, groundY: GROUND_Y }); // les 6 points de départ, toujours visibles (étape 104)
  const sites = createConstructionSites({ scene, groundY: GROUND_Y }); // chantiers (étape 106)
  let buildList = []; // constructions en cours : [{ id, owner, kind, ref, from, until }] (heures locales)
  /** Construction en cours (ou null) : { kind: 'exploit' | 'tower' | 'upgrade' | 'army', ref }, pour un joueur (moi par défaut). */
  const buildingOf = (kind, ref, owner = null) => buildList.find((b) => b.kind === kind && String(b.ref) === String(ref) && (owner === null || b.owner === owner)) ?? null;
  /** « 7 s » : temps restant d'une construction. */
  /** « 42 s », « 1:30 » : temps restant (étape 108 : les productions durent jusqu'à 5 min). */
  const fmtLeft = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const leftText = (b) => fmtLeft(b.until - clock());
  let lastFow = 0, lastExplored = null;
  scene.add(ocean.mesh, ocean.flames, island.group, island.under, falls.group, rocks.group, rivers.group, decor.group); // (étape 178 : plus d'ombre floue sur la mer)
  { const lb = landBounds(); ocean.bakeWaterMask(renderer, island.group, { minX: lb.minX - 12, maxX: lb.maxX + 12, minZ: lb.minZ - 12, maxZ: lb.maxZ + 12 }); } // (étape 270 : où est l'eau, pour le feu de l'Obscurité)

  // Lumières : ciel + soleil ; étape 159 : le soleil projette des ombres nettes (sun-shadows.js) sur le sol de l'île
  const hemi = new THREE.HemisphereLight(0xdff3ff, 0x4a6b3a, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-60, 110, 80);
  scene.add(sun);
  const sunShadows = createSunShadows({ renderer, scene, sun, camera, controls, ground: island.group, skip: [ocean.mesh, ocean.flames, shadow.mesh, island.under, falls.group] });
  // Étape 258 : le cycle du temps (Abondance, Crépuscule, Obscurité) — l'ambiance de la carte et le titre de chaque phase
  let cycleFromLocal = null; // début du cycle, sur l'horloge locale (annoncé par le serveur ; décalé par les pauses)
  let eclipseK = 0; // (étape 275 : l'éclipse, de 0 à 1 — elle arrive en 3 s et s'estompe en 12 s : vision et noir en fondu)
  const eclipseEase = () => eclipseK * eclipseK * (3 - 2 * eclipseK);
  let darkEventNow = null; // (étape 264 : l'événement de l'Obscurité en cours : 'meteor' | 'thunder' | 'eclipse' | 'crystal')
  const DARK_EVENT_TEXT = {
    meteor: 'Obscurité : pluie de météorites ! Elles frappent unités et bâtiments, partout sur la carte.',
    thunder: 'Obscurité : tonnerre du chaos ! Il frappe les unités, partout sur la carte.',
    eclipse: 'Obscurité : éclipse totale ! La vision de tous est divisée par deux, le reste de la carte est plongé dans le noir.',
    crystal: 'Obscurité : un gisement de cristaux luminescents émerge au centre de la carte, près de la statue de Guerrion. Il s\'exploite même dans l\'Obscurité !',
  };
  /** Étape 262 : l'Obscurité règne-t-elle (maintenant) ? */
  const isDark = (nowMs = clock()) => started && cycleFromLocal !== null && isDarkAt(cycleFromLocal, nowMs);


  function resize() {
    const width = Math.max(2, container.clientWidth || window.innerWidth);
    const height = Math.max(2, container.clientHeight || window.innerHeight);
    renderer.setSize(width, height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    controls.resize(width, height);
  }

  // ----- Interface (même organisation que le Labyrinthe) -----
  const shieldBtn = document.createElement('button'); // (étape 449 : le bouton du bouclier de Valérion — créé ici : le profil l'affiche dès sa première mise à jour)
  shieldBtn.type = 'button';
  shieldBtn.className = 'game-hero-btn';
  shieldBtn.innerHTML = '<i class="game-hero-btn-fill"></i><span class="game-hero-btn-label">Bouclier</span>';
  shieldBtn.title = 'Bouclier : il encaisse 3000 dégâts sur une de tes armées ou un de tes bâtiments, dans ta zone d\'influence. Détruit, il se recharge en 3 min.';
  shieldBtn.addEventListener('click', (e) => { e.stopPropagation(); if (shieldBtn.disabled) return; if (heroPerk({ teams: teamOfId }, myId, 'nightEye')) { onHeroEye?.(); playSfx(SFX_PLACE, { volume: 0.8 }); return; } /* (étape 496 : Néoptis) */ if (heroPerk({ teams: teamOfId }, myId, 'blaze')) { enterBlazeMode(); return; } /* (étape 489 : Kleomène) */ if (heroPerk({ teams: teamOfId }, myId, 'invisibility')) { enterInvisMode(); return; } /* (étape 480 : Akhenor) */ if (heroPerk({ teams: teamOfId }, myId, 'stormStrike')) { onHeroStorm?.(); return; } /* (étape 474 ; étape 476 : l'orage, sans visée) */ if (heroPerk({ teams: teamOfId }, myId, 'ancientTurret')) { onHeroAncient?.(); sayArmy('ancient', 1); } /* (étape 466 : sa voix à l'invocation) */ else enterShieldMode(); }); // (étape 462 : Atlasien — la tourelle ancienne)
  const rosterPanel = createRosterPanel({ portrait: portraitImage, describe: (team) => DIEU_ROIS[team] ?? null, passive: (team) => DIEU_ROIS[team]?.match(/Passif\s*:\s*([^\n]+)/)?.[1] ?? null, /* (étape 585) */ under: (p) => (p.id === myId && (heroPerk({ teams: teamOfId }, myId, 'shield') || heroPerk({ teams: teamOfId }, myId, 'ancientTurret') || heroPerk({ teams: teamOfId }, myId, 'stormStrike') || heroPerk({ teams: teamOfId }, myId, 'invisibility') || heroPerk({ teams: teamOfId }, myId, 'blaze') || heroPerk({ teams: teamOfId }, myId, 'nightEye')) ? shieldBtn : null), compact: true }); // (étape 496 : ou l'œil de Néoptis) // (étape 489 : ou la déflagration de Kleomène) // (étape 480 : ou l'invisibilité d'Akhenor) // (étape 474 : ou l'éclair de Childéric) // (étape 462 : ou la tourelle ancienne) // (étape 449 : le bouclier de Valérion, sous le portrait) // (étapes 189, 191 : mon portrait en haut, sa description au survol)
  const stopStars = observeStars(document.body); // (étape 545 : chaque ⭐ affiché devient une étoile SVG — même rendu sur tous les appareils)
  const side = document.createElement('div');
  side.className = 'game-side';
  const resourceBar = createResourceBar();
  // (étape 402 : le profil et la box des alliances, empilés à la MÊME largeur — celle du profil)
  const profileStack = document.createElement('div');
  profileStack.className = 'game-profile-stack';
  // (étape 527 : mon profil n'est plus ici : il est dans la barre du bas, à gauche)
  // Étape 410 : un clic sur mon profil centre la caméra sur mon centre de commandement (le zoom ne change pas)
  rosterPanel.element.addEventListener('click', (e) => {
    if (!e.target.closest?.('.game-me')) return;
    const c = placement.zoneOf(myId);
    if (c) controls.focus(c[0], c[1]);
  });
  side.append(profileStack); // (étape 215 : plus de panneau ouvriers en haut à droite : ils sont dans « Ressources »)
  // « Main-d'œuvre » (étape 149) : acheter des ouvriers avec du bois (étape 500 : plus d'or)
  // Étape 194 : le son d'un achat d'ouvriers (joué au clic, l'action étant déjà vérifiée par le panneau) — étape 500 : plus de vente
  const SFX_BUY = new URL('../../../audio/abondance/ui/achat.mp3', import.meta.url).href;

  const overlay = document.createElement('div');
  overlay.className = 'game-overlay';
  const title = document.createElement('p');
  title.className = 'game-overlay-title';
  title.textContent = 'Préparation…';
  overlay.append(title);

  container.replaceChildren(canvas, overlay, side);
  let musicPhase = 'abondance'; // (étape 380 : la phase dont la musique joue — l'Abondance dès l'entrée dans la partie)
  const dayCycle = createDayCycle({ container, canvas, hemi, sun, shadows: sunShadows, // (étape 258 : après la mise en place de la scène)
    // (étape 259 : la musique de la phase ; la 1re, dès l'entrée — étape 380 : dès que la phase change, quelle qu'elle soit, y compris
    // un retour à l'Abondance forcé par la console ; jamais deux fois de suite la même phase)
    onPhase: (index) => { const id = CYCLE_PHASES[index].id; if (id === musicPhase) return; musicPhase = id; playMusic(phaseTracks(id), { fade: PHASE_FADE_S }); },
    onAnnounce: (on) => { onboarding?.suspend?.(on); if (on) playSfx(SFX_PHASE); }, // (étape 259 : le didacticiel attend la fin de l'annonce ; étape 268 : le son de l'annonce)
    onNight: (k) => { ocean.setNight(k); falls.setNight(k); } }); // (étape 262 : l'eau devient violette pendant l'Obscurité)
  // Étape 502 : UNE barre en bas de l'écran (bord à bord, hauteur en dvh) : « Ressources », « Améliorations », « Unité / bâtiment »,
  // « Production » — des sections séparées par un trait, chacune avec son titre
  const bottomLeft = document.createElement('div');
  bottomLeft.className = 'dn-bottom-left';
  container.append(bottomLeft);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel', 'dblclick']) bottomLeft.addEventListener(ev, (e) => e.stopPropagation()); // (étape 502 : la barre couvre tout le bas — ses clics ne vont pas à la carte)
  bottomLeft.append(rosterPanel.element); // (étape 527 : mon profil — le portrait et le bouton de la capacité active — en premier, à gauche)
  const commerce = createCommerce({ parent: bottomLeft }); // (étape 500 : plus de vente — les stocks seulement)
  const upgradesPanel = createUpgradesPanel({ parent: bottomLeft, onUpgrade: (id) => onUpgrade?.(id) });
  // Étape 198 : « Unité / bâtiment » (entre « Armée » et « Production ») : la vue et les informations de ce qui est sélectionné
  const infoPanel = createInfoPanel({ parent: bottomLeft });
  infoPanel.element.hidden = true; // (comme les autres : visible au départ de la partie)
  const armySelPanel = createArmySelectPanel({ parent: bottomLeft }); // (étape 581 : « Armée » — les armées sélectionnées, à droite de « Unité / bâtiment »)
  const imagesReady = Promise.all([preloadUnitImages(), preloadImages(['/assets/img/abondance/fond-barre.jpg'])]); // (étape 594 : décodées ; le fond de la barre du bas) (étape 201 : les images fixes des unités et bâtiments, pendant l'écran de chargement)
  preloadMusic(Object.values(PHASE_MUSIC).flat()); // (étape 495 : les musiques des trois phases — prêtes dès le premier changement de phase)
  preloadPortraits(PLAYABLE_TEAMS, { large: true }); // (étape 494 : les portraits des Dieux-rois — le panneau des joueurs, les descriptions)
  // Étape 195 : TOUTES les notifications sonnent (bandeau du haut, « c'est prêt », attaque, bombe) ; plusieurs à la fois = un seul son
  const SFX_NOTIF = new URL('../../../audio/abondance/ui/notification.mp3', import.meta.url).href; // (étape 190)
  const SFX_PHASE = new URL('../../../audio/abondance/ui/annonce-phase.mp3', import.meta.url).href; // (étape 268 : une nouvelle phase est annoncée)
  let notifAt = 0;
  const notifSound = () => { const t = performance.now(); if (t - notifAt < 300) return; notifAt = t; playSfx(SFX_NOTIF, { volume: 0.6 }); };
  // Étape 222 : les sons de la foudre radioactive et du séisme (ils durent tant que l'effet dure), et les voix des armées
  const SFX_BOLT = new URL('../../../audio/abondance/effets/foudre-radioactive.mp3', import.meta.url).href;
  const SFX_ANTIBOLT = new URL('../../../audio/abondance/effets/anti-foudre.mp3', import.meta.url).href;
  // Étape 456 : le bouclier de Valérion — activé (ou revenu après l'Obscurité), désactivé (l'Obscurité), brisé
  const SFX_SHIELD_ON = new URL('../../../audio/abondance/effets/livion-bouclier-on.mp3', import.meta.url).href;
  const SFX_SHIELD_OFF = new URL('../../../audio/abondance/effets/livion-bouclier-off.mp3', import.meta.url).href;
  const SFX_SHIELD_BREAK = new URL('../../../audio/abondance/effets/livion-bouclier-break.mp3', import.meta.url).href; // (étape 444 : une foudre stoppée par une protection)
  const SFX_QUAKE = new URL('../../../audio/abondance/effets/seisme.mp3', import.meta.url).href;
  const ARMY_VOICES = {
    infantry: [1, 2, 3, 4, 5].map((k) => new URL(`../../../audio/abondance/voix/armees/guerriers/guerrier-${k}.mp3`, import.meta.url).href),
    archer: [1, 2, 3, 4, 5].map((k) => new URL(`../../../audio/abondance/voix/armees/canonniers/canonnier-${k}.mp3`, import.meta.url).href),
    saboteur: [1, 2, 3, 4, 5].map((k) => new URL(`../../../audio/abondance/voix/armees/saboteurs/saboteur-${k}.mp3`, import.meta.url).href), // (étape 231)
    troll: [1, 2, 3, 4, 5].map((k) => new URL(`../../../audio/abondance/voix/armees/geant/geant-${k}.mp3`, import.meta.url).href), // (étape 235 : le géant)
    turret: [1, 2, 3, 4].map((k) => new URL(`../../../audio/abondance/voix/armees/tourelle/tourelle-${k}.mp3`, import.meta.url).href), // (étape 235 ; étape 252 : 4 sons mécaniques)
    ancient: [0, 1, 2, 3].map((k) => new URL(`../../../audio/abondance/effets/tourelle-ancienne-0${k}.mp3`, import.meta.url).href), // (étape 466 : la tourelle ancienne — sélection, ordres)
    messenger: ['messager-a-delivrer', 'que-puis-je-faire'].map((n) => new URL(`../../../audio/abondance/voix/armees/messager/${n}.mp3`, import.meta.url).href), // (étape 310 : le messager — sélection, ordres)
  };
  // Étape 310 : le messager — « prêt » à sa sortie, « faisons alliance » quand il demande une alliance
  const MESSENGER_READY = new URL('../../../audio/abondance/voix/armees/messager/messager-pret.mp3', import.meta.url).href;
  const MESSENGER_ALLY = new URL('../../../audio/abondance/voix/armees/messager/faisons-alliance.mp3', import.meta.url).href;
  // Étape 278 : les voix des armées obscures (les unités mécaniques — tourelle, mine — gardent les leurs)
  const darkVoice = (dir, names) => names.map((n) => new URL(`../../../audio/abondance/voix/armees-obscures/${dir}/${n}.mp3`, import.meta.url).href);
  const ARMY_VOICES_DARK = {
    infantry: darkVoice('guerriers', ['en-avant-marche', 'en-avant', 'guerrier-pret', 'nous-sommes-pret', 'pour-la-gloire']),
    archer: darkVoice('canonniers', ['armez-pret-tirez', 'canonnier-pret', 'en-joue-pret-feu', 'fusil-charge', 'parrer-a-tirer']),
    saboteur: darkVoice('saboteurs', ['ce-sera-vite-fait', 'depechons-nous', 'on-doit-faire-vite', 'pret-harceler-ennemi', 'saboteur-pret']),
    troll: darkVoice('geant', ['monster-00', 'monster-01', 'monster-02', 'monster-03', 'monster-04']),
  };
  const SFX_GIANT_DEATH_DARK = new URL('../../../audio/abondance/effets/geant-mort-obscur.mp3', import.meta.url).href;
  const SFX_METEOR = new URL('../../../audio/abondance/effets/meteore-impact.mp3', import.meta.url).href;   // (étape 278 : une météorite qui touche le sol, près de la caméra)
  const SFX_THUNDER = new URL('../../../audio/abondance/effets/tonnerre-impact.mp3', import.meta.url).href;
  const SFX_BLAZE = new URL('../../../audio/abondance/effets/kleomene-deflegration.mp3', import.meta.url).href; // (étape 490 : le brasier de Kleomène, en boucle)
  const SFX_STORM = new URL('../../../audio/abondance/effets/thunder-childeric.mp3', import.meta.url).href; // (étape 475 : l'éclair de Childéric) // (étape 278 : le tonnerre du chaos qui frappe, près de la caméra)
  // Étape 223 : chantier qui commence, mine explosive, bâtiment détruit
  const SFX_BUILD = new URL('../../../audio/abondance/effets/construction.mp3', import.meta.url).href;
  const SFX_MINE = new URL('../../../audio/abondance/effets/mine-explosive.mp3', import.meta.url).href;
  const SFX_PLACE = new URL('../../../audio/abondance/effets/pose-batiment.mp3', import.meta.url).href; // (étape 231 : un bâtiment posé)
  const SFX_ROCK = new URL('../../../audio/abondance/effets/rocher-detruit.mp3', import.meta.url).href;   // (étape 231 : un rocher détruit)
  const SFX_TURRET_DOWN = new URL('../../../audio/abondance/effets/tourelle-destruction.mp3', import.meta.url).href; // (étape 237)
  const SFX_MINE_DOWN = new URL('../../../audio/abondance/effets/mine-destruction.mp3', import.meta.url).href;       // (étape 237)
  const SFX_RADIATION = new URL('../../../audio/abondance/effets/radioactivite-geant.mp3', import.meta.url).href;    // (étape 237)
  const SFX_BATTLE = new URL('../../../audio/abondance/effets/guerrier-attaque.mp3', import.meta.url).href;   // (étape 238 : les guerriers qui attaquent — remplace le son généré)
  const SFX_BATTLE_NEUTRAL = new URL('../../../audio/abondance/effets/guerrier-attaque-neutre.mp3', import.meta.url).href; // (étape 258 : les guerriers contre un bâtiment ou un rocher)
  const SFX_GIANT_DEATH = new URL('../../../audio/abondance/effets/geant-mort.mp3', import.meta.url).href; // (étape 258 : le géant s'effondre)
  const SFX_SAB_ATTACK = new URL('../../../audio/abondance/effets/saboteur-attaque.mp3', import.meta.url).href; // (étape 238 : les saboteurs qui attaquent)
  const SFX_MINE_BOOM = new URL('../../../audio/abondance/effets/mine-explosion.mp3', import.meta.url).href;   // (étape 236)
  const SFX_TURRET_SHOT = new URL('../../../audio/abondance/effets/tourelle-tir.mp3', import.meta.url).href;
  const SFX_ANCIENT_SHOT = new URL('../../../audio/abondance/effets/tourelle-ancienne-tir.mp3', import.meta.url).href; // (étape 466 : la tourelle ancienne)
  const SFX_ANCIENT_DOWN = new URL('../../../audio/abondance/effets/tourelle-ancienne-destruction.mp3', import.meta.url).href;   // (étape 235)
  const SFX_CANON_SHOT = new URL('../../../audio/abondance/effets/canonnier-tir.mp3', import.meta.url).href;   // (étape 252 : le tir des canonniers, en boucle tant qu'ils attaquent)
  const SFX_ARMY_DEATH = new URL('../../../audio/abondance/effets/armee-mort.mp3', import.meta.url).href;     // (étape 252 : une armée « vivante » anéantie)
  const SFX_DESTROY = [1].map((k) => new URL(`../../../audio/abondance/effets/destruction-${k}.mp3`, import.meta.url).href);
  preloadSfx([SFX_BUY, SFX_NOTIF, SFX_PHASE, SFX_BOLT, SFX_ANTIBOLT, SFX_SHIELD_ON, SFX_SHIELD_OFF, SFX_SHIELD_BREAK, SFX_QUAKE, SFX_BUILD, SFX_MINE, SFX_PLACE, SFX_ROCK, SFX_ANCIENT_SHOT, SFX_ANCIENT_DOWN, SFX_TURRET_SHOT, SFX_CANON_SHOT, SFX_MINE_BOOM, SFX_BATTLE, SFX_SAB_ATTACK, SFX_TURRET_DOWN, SFX_MINE_DOWN, SFX_RADIATION, SFX_ARMY_DEATH, SFX_BATTLE_NEUTRAL, SFX_GIANT_DEATH, SFX_GIANT_DEATH_DARK, SFX_METEOR, SFX_THUNDER, SFX_STORM, SFX_BLAZE, ...SFX_DESTROY, ...Object.values(ARMY_VOICES).flat(), ...Object.values(ARMY_VOICES_DARK).flat(), MESSENGER_READY, MESSENGER_ALLY]);
  /** Un son qui ne se superpose pas à lui-même : déjà en cours, on le laisse finir (rien de plus). */
  const onceSounds = {};
  /**
   * Étape 235 : un son LOCALISÉ dans la scène, en (x, z) — plus la caméra recule (dézoom), plus il est lointain ; zoomé sur
   * l'endroit, il est bien audible ; hors de l'écran, il s'efface ; à gauche ou à droite de l'écran, il vient de ce côté.
   * Renvoie { volume, pan } (volume : 0 à 1, à multiplier par celui du son).
   */
  const _snd = new THREE.Vector3();
  function spatial(x, z) {
    _snd.set(x, GROUND_Y, z).project(camera);
    const zoom01 = Math.max(0, Math.min(1, (camera.zoom - ZOOM_MIN) / (ZOOM_REF - ZOOM_MIN)));
    const near = 0.18 + 0.82 * Math.pow(zoom01, 0.6);                 // dézoomé : lointain ; zoomé : proche
    const off = Math.hypot(_snd.x, _snd.y);
    const edge = Math.max(0.05, Math.min(1, 1 - (off - 0.85) / 1.1)); // hors de l'écran : il s'efface
    return { volume: near * edge, pan: Math.max(-0.8, Math.min(0.8, _snd.x * 0.75)) };
  }
  const playAt = (url, x, z, volume = 0.85) => { const sp = spatial(x, z); playSfx(url, { volume: volume * sp.volume, pan: sp.pan }); };
  const playOnce = (url, volume = 0.8, at = null) => { // (at : [x, z] — un son localisé)
    if (onceSounds[url]?.playing()) return;
    const sp = at ? spatial(at[0], at[1]) : { volume: 1, pan: 0 };
    onceSounds[url] = playSfxHandle(url, { volume: volume * sp.volume, pan: sp.pan });
  };
  let destroyAt = -Infinity;
  const destroySound = (x, z) => { const t = performance.now(); if (t - destroyAt < 400) return; destroyAt = t; playAt(SFX_DESTROY[Math.floor(Math.random() * SFX_DESTROY.length)], x, z, 0.95); }; // (étape 235 : localisé)
  let armyVoice = null, armyVoiceAt = -Infinity, armyVoiceLast = null;
  /**
   * Une des 5 voix de l'armée (guerriers, canonniers), au hasard (jamais deux fois de suite la même) : `chance` (0 à 1) —
   * une fois sur deux pour les ordres. Une seule voix à la fois ; pas plus d'une toutes les 1,2 s.
   */
  function sayArmy(kind, chance = 1, dark = false) { // (étape 278 : dark — les voix obscures)
    const list = (dark && ARMY_VOICES_DARK[kind]) || ARMY_VOICES[kind];
    if (!list || Math.random() > chance) return;
    const t = performance.now();
    if (t - armyVoiceAt < 1200) return;
    armyVoiceAt = t;
    let url = list[Math.floor(Math.random() * list.length)];
    if (url === armyVoiceLast) url = list[(list.indexOf(url) + 1) % list.length];
    armyVoiceLast = url;
    armyVoice?.stop(0.15);
    armyVoice = playSfxHandle(url, { volume: 0.95, bus: 'voice' });
  }
  /** Étape 310 : une voix précise (le messager), comme sayArmy : une seule à la fois. */
  function sayUrl(url) { armyVoiceAt = performance.now(); armyVoiceLast = url; armyVoice?.stop(0.15); armyVoice = playSfxHandle(url, { volume: 0.95, bus: 'voice' }); }
  /** La voix d'une de mes armées (ou du groupe : celle des guerriers ou des canonniers qui s'y trouvent). */
  const sayArmies = (ids, chance = 1) => {
    const list = ids.map((id) => armyList.find((q) => q.id === id)).filter((a) => a && ARMY_VOICES[kindOf(a)]);
    if (list.length) { const a = list[Math.floor(Math.random() * list.length)]; sayArmy(kindOf(a), chance, !!a.dark); }
  };
  // « Production » (étape 128) : tout ce qui se construit, et une notification dès que quelque chose est prêt
  const productionPanel = createProductionPanel({
    onNote: () => notifSound(),
    onArmyReady: (kind, dark = false) => { if (kind === 'messenger') sayUrl(MESSENGER_READY); else sayArmy(kind, 1, dark); if (kind === 'mine') playOnce(SFX_MINE); }, // (étape 222 : en même temps que la notification ; étape 234 : la mine)
    onUpgradeDone: (id) => { if (id === 'buryFast') playOnce(SFX_MINE); }, // (étape 223 ; étape 550 : « Vitesse enfouissement mine » terminée)
    parent: bottomLeft,
    container,
    resourceType: (i) => resList[i]?.[0],
    exists: (b) => (b.kind === 'exploit' ? exploited[b.ref] === myId : b.kind === 'tower' || b.kind === 'barracks' ? towerList.some((t) => t.id === b.ref)
      : b.kind === 'mine' ? mineList.some((m) => m.id === b.ref) : true),
  });
  const syncPanelHeights = () => {
    // Étape 206 : chaque panneau du bas garde sa hauteur normale (plus d'alignement sur « Commerce ») : rien n'est rogné
    for (const u of [upgradesPanel.element, productionPanel.element, infoPanel.element]) { if (u.style.height) u.style.height = ''; if (u.style.maxHeight) u.style.maxHeight = ''; }
  };
  const panelObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(syncPanelHeights) : null;
  panelObserver?.observe(commerce.element);
  panelObserver?.observe(upgradesPanel.element);
  const resources = createResources({ scene, groundY: GROUND_Y });
  // Étape 196 : rochers sur certaines ressources (indice -> PV) ; une ressource sous un rocher n'est pas dessinée (le rocher la couvre)
  const boulders = createBoulders({ scene, groundY: GROUND_Y });
  let boulderHp = {};
  const leftIds = new Set(); // (étape 205 : joueurs partis en pleine partie)
  let rockHp = null; // (étape 201 : rochers du décor encore debout : indice -> PV ; null : pas encore connu, tous debout)
  const rockAlive = (i) => !!ROCKS[i] && (rockHp === null || rockHp[i] > 0);
  let decorHp = null; // (étape 281 : la statue et les ruines encore debout : indice dans DECOR -> PV ; null : pas encore connu)
  const decorAlive = (i) => !!DECOR[i] && (decorHp === null || decorHp[i] > 0);
  const decorMax = (i) => NIGHT_DECOR[DECOR[i]?.kind]?.hp ?? 1000;
  const decorName = (i) => NIGHT_DECOR[DECOR[i]?.kind]?.name ?? 'Décor';
  /** Étape 288 : un butin { wood, coal… } en texte : « 120 bois · 30 charbon » (vide : ''). */
  function lootLine(loot) {
    return Object.entries(loot ?? {}).filter(([, q]) => q >= 1).map(([k, q]) => `${Math.floor(q)} ${Math.floor(q) > 1 ? STOCK_PLURAL_ALL[k] : SELL_NAMES[k]}`).join(' · ');
  }
  const lootText = (n) => (n > 0 ? `${n} ${n > 1 ? 'cristaux luminescents' : 'cristal luminescent'}` : 'rien'); // (étape 307 : le butin d'un objet brisé — des cristaux luminescents)
  const decorKindLine = (i) => ({ statue: 'Monument neutre : la statue de Guerrion', arch: 'Monument neutre : un arc de triomphe', temple: 'Monument neutre : un temple', ruin: 'Monument neutre : des ruines antiques' })[DECOR[i]?.kind] ?? 'Objet neutre';
  const relicR = (id) => (NIGHT_RELICS.types[relics.dataOf(id)?.type]?.r ?? 1) * 0.8; // (étape 281 : rayon d'un objet de la nuit, au sol)
  const shownRes = () => resList.map((r, i) => (boulderHp[i] > 0 ? null : r));
  // Horloge de la partie : l'heure locale, FIGÉE pendant une pause (les stocks, les zones et les armées ne bougent plus)
  let pausedAtLocal = null;
  const clock = () => pausedAtLocal ?? Date.now();
  const armies = createArmies({ scene, groundY: GROUND_Y, container, camera, clock });
  armies.setHpBars(getPref('hpBars')); // (étape 303)
  setInfluenceShown(getPref('zones') !== false); // (étape 566 : « Montrer la zone d'influence »)
  const offHpPref = onPrefChange((k, v) => { if (k === 'hpBars') armies.setHpBars(v); if (k === 'zones') setInfluenceShown(v); });
  // brouillard : une armée ennemie hors de ma vision est cachée (étape 279 : sauf celles que le serveur me révèle — marquées
  // pour Séléna, dans la zone de Thibalde, la mienne prise par la folie)
  armies.setHidden((owner, x, z, a) => !isAlly(owner) && !fow.visibleAt(x, z) && !(a?.mad?.owner === myId || a?.guardBy === myId || (a?.marked && heroPerk({ teams: teamOfId }, myId, 'relicMark'))));
  const towers = createTowers({ scene, groundY: GROUND_Y }); // tours d'influence
  let towerList = []; // [{ id, owner, x, z }] — les tours SUR la carte (pas celles en cours de replacement)
  let sabotaged = {}; // indice d'exploitation -> fin du sabotage (horloge locale)
  let fallen = new Set(); // (étape 383) joueurs encore en jeu dont le centre de commandement est détruit
  let captures = {};  // (étape 381) indice d'exploitation en cours de détournement -> [joueur, début, fin] (horloge locale)
  let hoveredTower = null;
  const mines = createMines({ scene, groundY: GROUND_Y }); // mes mines explosives (le serveur n'envoie que les miennes)
  let mineList = [];
  let hoveredMine = null;
  const orders = createArmyOrders({ scene, groundY: GROUND_Y });
  const effects = createEffects({ scene, groundY: GROUND_Y });
  const coinFlow = createCoinFlow({ scene, groundY: GROUND_Y }); // (étape 383)
  let hpState = { centers: {}, exploits: {} }; // points de vie (annoncés par le serveur)
  let eliminated = new Set();
  let hoveredArmy = null;
  const volleySeen = new Map(); // id d'armée de canonniers -> heure de sa dernière salve dessinée
  let armyList = []; // [{ id, owner, x, z }]
  const spawnOf = {}; // identifiant du joueur -> numéro (donne sa couleur)
  const placement = createPlacement({
    scene, canvas, camera, container, groundY: GROUND_Y,
    onPlace: (x, z) => onPlace?.(x, z),
  });
  const nameOfId = {};
  const teamOfId = {}; // étape 180 : le Dieu-roi de chaque joueur (étape 285 : un par joueur — plus d'équipes)
  // Étape 285 : les alliances (par les messagers) — idAllié -> fin (heure locale) ; mes demandes d'alliance ; l'attente avant de se reproposer
  let allianceUntil = {}, allyReqs = [], allyCooldowns = {};
  /** Étape 180 : moi, ou un joueur de mon équipe ; étape 285 : ou un joueur avec qui j'ai une alliance en cours. */
  const isAlly = (id) => id === myId || (id != null && allianceUntil[id] !== undefined); // (étape 454 : le même Dieu-roi n'est plus une équipe)
  /** Étape 285 : une durée (ms) en m:ss. */
  function fmtClock(ms) { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Étape 285 : un allié par alliance (l'attaquer est possible : c'est une trahison, qui la rompt). */
  const isTreatyAlly = (id) => id != null && id !== myId && allianceUntil[id] !== undefined;
  /** Un adversaire (étape 285 : ou un allié par alliance — on peut le trahir). */
  const hostile = (id) => id != null && (!isAlly(id) || isTreatyAlly(id));
  const labels = createHoverLabels({
    canvas, camera, container, resources, placement, armies, towers, boulders, rocks, relics, groundY: GROUND_Y,
    visibleAt: (x, z) => fow.visibleAt(x, z), // (étape 571 : le brouillard de guerre cache tout — ni survol, ni sélection)
    relicOf: (id) => (relics.has(id) ? { ...relics.positionOf(id), name: NIGHT_RELICS.types[relics.dataOf(id)?.type]?.name ?? 'Objet de la nuit' } : null), // (étape 279)
    rockOf: (i) => (rockAlive(i) ? { x: ROCKS[i].x, z: ROCKS[i].z } : null),
    decor, decorOf: (i) => (decorAlive(i) ? { x: DECOR[i].x, z: DECOR[i].z, name: decorName(i) } : null), // (étape 281)
    onTowerHover: (id) => { hoveredTower = id; },
    isBarracksOf: (id) => { const t = towerList.find((q) => q.id === id); return isBarracks(t) ? (t.dark ? 'dark' : true) : false; }, // (étape 133 : les casernes sont rangées avec les tours ; étape 272 : 'dark' — obscure)
    barracksLevelOf: (id) => barracksLevel(ecoAll[towerList.find((q) => q.id === id)?.owner]), // (étape 135 : hauteur de l'étiquette selon l'asset)
    isArmySelected: (id) => selectedArmy === id || groupArmies.includes(id), // (étape 134 : armée sélectionnée, aucune étiquette)
    // Étape 147 : jauges de vie toujours affichées — mes bâtiments, et ceux des autres que je vois (pas dans le brouillard) ;
    // les armées à bannière ont déjà leur jauge dans la bannière
    // (étape 148 : hauteur de la jauge d'une armée sans bannière — convoi d'ouvriers : juste au-dessus des silhouettes ;
    // tourelle : au-dessus de sa pastille « Nv » ; troll : au-dessus de sa tête)
    armyBarOf: (id) => { const k = kindOf(armyList.find((a) => a.id === id)); return k === 'workers' ? { y: 2.6, lift: 0 } : k === 'turret' ? { y: 8, lift: 26 } : k === 'ancient' ? { y: 9, lift: 28 } : k === 'troll' ? { y: 12, lift: 0 } : k === 'messenger' ? { y: 4.9, lift: 0 } /* (étape 299 : juste au-dessus de sa bannière) */ : { y: ARMY_HEIGHT, lift: 0 }; },
    barsOf: () => {
      if (!getPref('hpBars')) return []; // (étape 303 : les jauges permanentes — décochées par défaut dans les paramètres)
      const seen = (owner, x, z) => owner === myId || fow.visibleAt(x, z);
      const out = [];
      for (const id of Object.keys(hpState.centers ?? {})) { const c = placement.zoneOf(id); if (c && hpState.centers[id] > 0 && seen(id, c[0], c[1])) out.push({ kind: 'center', id }); }
      for (const [i, o] of Object.entries(exploited)) { const r = resList[i]; if (r && hpState.exploits?.[i] !== undefined && seen(o, r[1], r[2])) out.push({ kind: 'exploit', index: Number(i) }); }
      for (const t of towerList) if (!t.awaiting && seen(t.owner, t.x, t.z)) out.push({ kind: 'tower', id: t.id, owner: t.owner });
      for (const m of mineList) if (seen(m.owner, m.x, m.z)) out.push({ kind: 'mine', id: m.id });
      for (const [i, v] of Object.entries(boulderHp)) { const r = resList[i]; if (r && v > 0 && v < BOULDER_HP && fow.visibleAt(r[1], r[2])) out.push({ kind: 'boulder', index: Number(i) }); } // (étape 196 : un rocher entamé)
      for (const [i, v] of Object.entries(rockHp ?? {})) { const k = ROCKS[i]; if (k && v > 0 && v < rockMaxHp(k) && fow.visibleAt(k.x, k.z)) out.push({ kind: 'rock', index: Number(i) }); } // (étape 201)
      for (const [i, v] of Object.entries(decorHp ?? {})) { const k = DECOR[i]; if (k && v > 0 && v < decorMax(i) && fow.visibleAt(k.x, k.z)) out.push({ kind: 'decor', index: Number(i) }); } // (étape 281)
      const now = clock();
      for (const a of armyList) {
        if (hasBanner(kindOf(a)) || a.hp === undefined) continue;
        const q = armies.positionOf(a.id, now);
        if (q && seen(a.owner, q.x, q.z)) out.push({ kind: 'army', id: a.id, owner: a.owner });
      }
      return out;
    },
    mines,
    mineLabelOf: (id) => { const m = mineList.find((q) => q.id === id); return `${m && m.owner !== myId ? `${nameOfId[m.owner] ?? 'Joueur'} — ` : ''}Mine explosive — ${MINE_DAMAGE} dégâts · ${MINE_RANGE} m`; },
    onMineHover: (id) => { hoveredMine = id; },
    nameOf: (id) => nameOfId[id] ?? 'Joueur',
    colorOf: (id) => colorFor(spawnOf[id]),
    ownerOf: (index) => (exploited[index] === myId || hpState.exploits?.[index] !== undefined ? exploited[index] ?? null : null), // (étape 151 : réservée par un autre, pas encore bâtie : ressource neutre)
    noteOf: (index) => joinNote(index),
    onCenterHover: (id) => { hoveredCenter = id; }, // la zone d'influence n'est visible qu'au survol du centre de commandement
    onArmyHover: (id) => { hoveredArmy = id; },     // idem pour la zone d'influence d'une armée (aussi quand elle est sélectionnée)
    hpOf: (kind, ref) => { // { hp, max } : points de vie actuels et maximum (pour la jauge)
      if (kind === 'center') { // (étape 538 : pendant son évolution, rien ne change — son maximum actuel ; le nouveau à la fin)
        if (hpState.centers[ref] === undefined) return null;
        const lvl = ecoAll[ref]?.ccLevel ?? 1;
        return { hp: hpState.centers[ref], max: Math.max(centerMaxHp(lvl), hpState.centers[ref]) };
      }
      if (kind === 'exploit') return hpState.exploits[ref] === undefined ? null : { hp: hpState.exploits[ref], max: exploitHp(resList[ref]?.[0]) * (ecoAll[exploited[ref]]?.hpMult ?? 1) };
      if (kind === 'tower') { const t = towerList.find((q) => q.id === ref); return hpState.towers?.[ref] === undefined ? null : { hp: hpState.towers[ref], max: towerMaxHp(ecoAll[t?.owner], t) }; }
      if (kind === 'mine') { const m = mineList.find((q) => q.id === ref); return m ? { hp: m.hp ?? MINE_HP, max: MINE_HP } : null; }
      if (kind === 'boulder') return boulderHp[ref] > 0 ? { hp: boulderHp[ref], max: BOULDER_HP } : null; // (étape 196)
      if (kind === 'rock') return rockAlive(ref) ? { hp: rockHp?.[ref] ?? rockMaxHp(ROCKS[ref]), max: rockMaxHp(ROCKS[ref]) } : null; // (étape 201)
      if (kind === 'decor') return decorAlive(ref) ? { hp: decorHp?.[ref] ?? decorMax(ref), max: decorMax(ref) } : null; // (étape 281)
      if (kind === 'relic') { const r = relics.dataOf(Number(ref)); return r ? { hp: r.hp, max: r.maxHp } : null; } // (étape 279)
      const a = armyList.find((q) => q.id === ref); // armée : PV par soldat (guerriers : 35)
      if (hasBanner(kindOf(a))) return null; // (étape 136 : sa jauge est peinte dans sa bannière)
      return a?.hp === undefined ? null : { hp: a.hp, max: a.maxHp ?? a.hp };
    },
    actionNoteOf: (kind, ref) => repairNote(kind, ref), // mode réparation : coût au survol
    tagOf: (kind, ref) => { // détecteurs de mines (étape 99) : anti-missile nucléaire installé, tourelle mécanique ; constructions (étape 106)
      const bd = kind === 'exploit' ? buildingOf('exploit', ref) : kind === 'tower' ? buildingOf('tower', ref) ?? buildingOf('barracks', ref)
        : kind === 'center' && ref === myId ? buildList.find((b) => b.owner === myId && b.kind === 'upgrade' && CENTER_LEVEL_UP[b.ref]) : null;
      if (bd) return `${bd.kind === 'upgrade' ? '⬆️ Évolution' : '🏗️ Construction'} · ${leftText(bd)}`; // (étape 134 : le centre « évolue »)
      // Étape 160 : une ressource sélectionnée (libre, ou mon exploitation) : ce qu'elle produit
      // (étape 421 : plus la ligne « Production : … » — la réserve est une jauge dans le panneau « Unité / bâtiment »)
      const det = kind === 'army' ? kindOf(armyList.find((q) => q.id === ref)) === 'turret' : (kind === 'center' || kind === 'tower') && antinukes[`${kind}:${ref}`] > 0;
      return null; // (étape 481 : la pastille « Détecteur » est dans le panneau de droite) void det;
    },
    resourceOf: (index) => resList[index] ?? null,
    centerHeightOf: (id) => centerHeight(ecoAll[id]?.ccLevel ?? 1),
    armyNameOf: (id) => { const a = armyList.find((q) => q.id === id); return armyTypeName(kindOf(a), a?.dark); }, // « Guerriers », « Canonniers » (étape 272 : « Guerriers obscurs »)
  });
  const ring = createZoneRing({ scene, groundY: GROUND_Y, influence: true }); // (étape 566 : masquable dans les paramètres)
  // didacticiel (étape 123) ; étape 211 : sa voix off est féminine si le Dieu-roi de mon équipe est une Dieu-reine
  const onboarding = createOnboarding({ container, scene, groundY: GROUND_Y, camera, canvas }); // (étape 563 : muet)
  const selDisc = createSelectionDiscs(scene, GROUND_Y); // disques de sélection (bâtiments et armées)
  const foeDisc = createSelectionDiscs(scene, GROUND_Y); // (étape 222 : l'élément adverse inspecté, à la couleur de son joueur)
  // Étape 308 : le sceau de sélection dépasse juste un peu de l'asset 3D — r = le rayon visible de l'asset × SEL_PAD
  const SEL_PAD = 1.12;
  const ASSET_R = { center: 4.7, exploit: 3.8, node: 3.8, boulder: 3.4, mine: 1.3, tower: TOWER_RADIUS + 0.2 }; // (rayons visibles, m ; centre ⭐ : le château fait ± 4 m ; étape 363 : la tour importée, sa plate-forme — TOWER_RADIUS)
  // Étape 315 : rayons des SOCLES des monuments (mesurés sur les modèles, m) — l'obstacle (k.r) est plus large que ce qu'on voit
  // (Guerrion : socle rond de 2,7 m ; arc : 9,7 × 4,6 m ; temple : 3,4 m de côté ; ruines : soubassement de 9,2 × 4,6 m).
  const DECOR_R = { statue: 2.75, arch: 4.85, temple: 2.1, ruin: 4.6 }; // (étape 316 : ruines.glb, 9 × 5,8 m)
  const armySelR = (id) => Math.max(1.4, (armies.radiusOf(id) || 3) * 0.95);
  function selRadius(o, owner = myId) {
    if (!o) return 3;
    if (o.kind === 'rock') return ROCKS[o.index].r * 0.9 * SEL_PAD;
    if (o.kind === 'decor') { const k = DECOR[o.index]; return (DECOR_R[k.kind] ?? k.r * 0.85) * SEL_PAD; } // (étape 315 : le socle visible, pas l'obstacle)
    if (o.kind === 'relic') return relicR(o.id) * SEL_PAD + 0.3;
    // (étape 365 : d'après le collider de l'asset — rond : son rayon + 0,2 m ; carré : 1,175 × sa demi-largeur, comme avant)
    if (o.kind === 'center') { const s = centerSolid(ecoAll[owner]?.ccLevel ?? 1); return (s.r !== undefined ? s.r + 0.2 : Math.max(s.hx, s.hz) * (ASSET_R.center / 4)) * SEL_PAD; }
    if (o.kind === 'tower') { const t = towerList.find((q) => q.id === o.id); if (t && isBarracks(t)) { const s = barracksSolid(barracksLevel(ecoAll[t.owner])); return (s.r !== undefined ? s.r + 0.2 : Math.hypot(s.hx, s.hz)) * SEL_PAD; } return ASSET_R.tower * SEL_PAD; } // (étape 342 : la caserne 1, rectangulaire — juste ses coins)
    return (ASSET_R[o.kind] ?? 3) * SEL_PAD;
  }
  const SELECT_RADIUS = { center: 5.4, exploit: 5, node: 5, boulder: 5.4, tower: 3.6, mine: 1.9, infantry: 4.8, archer: 4.8, saboteur: 4.8, turret: 4.2, troll: 6, messenger: 2.4 }; // m
  const rangeRing = createZoneRing({ scene, groundY: GROUND_Y, influence: true }); // zone d'influence d'une armée (survolée ou sélectionnée)
  const sabotageRing = createZoneRing({ scene, groundY: GROUND_Y, solid: true }); // zone de sabotage des saboteurs (trait continu)
  // Sélection (clic gauche sur un de MES éléments ; clic ailleurs : désélection). On n'interagit qu'avec l'élément sélectionné.
  let selectedArmy = null;  // id de mon armée sélectionnée
  let selectedOther = null; // { kind: 'center' } | { kind: 'exploit', index } | { kind: 'tower', id } : un de mes bâtiments ; { kind: 'node', index } : une ressource libre (étape 160)
  let groupArmies = [];     // plusieurs de mes armées sélectionnées ensemble (2 ou plus) : seulement déplacement et attaque
  const select = (sel) => {
    selectedArmy = sel?.kind === 'army' ? sel.id : null;
    selectedOther = sel && sel.kind !== 'army' ? sel : null;
    groupArmies = [];
    menu.hide();
    if (sel?.kind === 'army') { armyTutorial(sel.id); sayArmies([sel.id]); if (kindOf(armyList.find((q) => q.id === sel.id)) === 'mine') playOnce(SFX_MINE); } // (étape 222 : sa voix ; étape 234 : la mine, son son)
    // Étape 223 : un de mes bâtiments en chantier -> le son du chantier ; une de mes mines -> le sien
    if ((sel?.kind === 'tower' || sel?.kind === 'exploit') && buildList.some((b) => b.owner === myId && (sel.kind === 'tower' ? (b.kind === 'tower' || b.kind === 'barracks') && b.ref === sel.id : b.kind === 'exploit' && b.ref === sel.index))) playOnce(SFX_BUILD, 0.9, sel.kind === 'tower' ? (() => { const t = towerList.find((q) => q.id === sel.id); return t ? [t.x, t.z] : null; })() : resList[sel.index] ? [resList[sel.index][1], resList[sel.index][2]] : null); // (étape 235 : localisé)
    if (sel?.kind === 'mine') playOnce(SFX_MINE);
  };
  /** Didacticiel (étape 124) : la 1re sélection d'une armée -> déplacer / attaquer ; la flèche et le cercle suivent l'armée. */
  const armyTutorial = (id) => {
    if (!started || onboarding.isDone('army')) return;
    const p = armies.positionOf(id, clock());
    if (!p) return;
    const kind = kindOf(armyList.find((a) => a.id === id));
    onboarding.show('army', { x: p.x, z: p.z, radius: (SELECT_RADIUS[kind] ?? 4.6) + 3.5, height: kind === 'troll' ? 15 : 12, follow: () => armies.positionOf(id, clock()) });
  };
  /** Sélectionne des armées : une seule = comme un clic (avec son menu) ; plusieurs = un groupe (sans menu). */
  const selectArmies = (ids) => {
    const list = [...new Set(ids)];
    if (list.length <= 1) { select(list.length ? { kind: 'army', id: list[0] } : null); return; }
    select(null);
    groupArmies = list;
    armyTutorial(list[0]);
    sayArmies(list);
  };
  /** Mes armées sélectionnées (une seule, ou le groupe). */
  const selectedArmyIds = () => (selectedArmy !== null ? [selectedArmy] : groupArmies).filter((id) => !isConvoy(armyList.find((q) => q.id === id))); // (étape 575 : un convoi sélectionné ne reçoit pas d'ordre)
  let hoveredCenter = null;
  let inspected = null; // étape 142 : bâtiment adverse dont l'étiquette est affichée (clic gauche) — { kind: 'center', id } | { kind: 'tower', id, owner } | { kind: 'exploit', index } | { kind: 'mine', id }

  // ----- Ressources, économie du joueur et clic droit -----
  let myId = null;
  const ownerColor = (id) => colorFor(spawnOf[id]); // couleur du joueur qui exploite une ressource

  // ----- Étape 285 : la BOX DES ALLIANCES, à droite sous mon profil -----
  // Tout ce qui touche aux alliances y est, avec ses minuteurs : la rencontre de mon messager avec celui d'un autre joueur
  // (« Demander une alliance » — la box s'illumine, et les deux messagers brillent sur la carte), les demandes reçues
  // (« Accepter » / « Refuser »), les alliances en cours (le temps qu'il leur reste), l'attente avant de pouvoir se reproposer.
  const allyBox = document.createElement('section');
  allyBox.className = 'ally-box';
  allyBox.setAttribute('aria-label', 'Alliances');
  let allyBoxSig = '';
  /** Les autres joueurs dont le messager est à portée du mien (et leurs messagers), d'après les positions affichées. */
  function messengerContacts(nowC) {
    const out = new Map(); // idJoueur -> [id de mon messager, id du sien]
    const mine = armyList.find((a) => a.owner === myId && isMessenger(a));
    const mp = mine ? armies.positionOf(mine.id, nowC) : null;
    if (!mp) return out;
    for (const m of armyList) {
      if (!isMessenger(m) || m.owner === myId || eliminated.has(m.owner) || !armies.isShown(m.id)) continue;
      const p = armies.positionOf(m.id, nowC);
      if (p && Math.hypot(mp.x - p.x, mp.z - p.z) <= MESSENGER.range + 0.5) out.set(m.owner, [mine.id, m.id]);
    }
    return out;
  }
  function updateAllyBox() {
    const nowC = clock(), live = started && !over && !eliminated.has(myId);
    const contacts = live ? messengerContacts(nowC) : new Map();
    armies.setContact(new Set([...contacts.values()].flat())); // (les messagers en contact brillent)
    allyBox.hidden = !live;
    if (!live) return;
    const rows = []; // { key, cls, title, timer, actions }
    const who = (id) => nameOfId[id] ?? 'Joueur';
    for (const r of allyReqs) if (r.to === myId && r.until > nowC) rows.push({ cls: 'is-request', title: `${who(r.from)} te propose une alliance (${Math.round(MESSENGER.allianceMs / 60000)} min)`, owner: r.from, timer: fmtClock(r.until - nowC),
      actions: [{ label: '✔ Accepter', cls: 'is-yes', run: () => onAllyAnswer?.(r.from, true) }, { label: '✖ Refuser', cls: 'is-no', run: () => onAllyAnswer?.(r.from, false) }] });
    for (const [id] of contacts) {
      if (allianceUntil[id] !== undefined || allyReqs.some((r) => r.from === id && r.to === myId)) continue;
      const out = allyReqs.find((r) => r.from === myId && r.to === id && r.until > nowC);
      if (out) rows.push({ cls: 'is-contact', title: `Contact avec ${who(id)} · demande envoyée`, owner: id, timer: fmtClock(out.until - nowC), actions: [] });
      else if ((allyCooldowns[id] ?? 0) > nowC) rows.push({ cls: 'is-contact', title: `Contact avec ${who(id)} · nouvelle alliance possible dans`, owner: id, timer: fmtClock(allyCooldowns[id] - nowC), actions: [] });
      else rows.push({ cls: 'is-contact', icon: 'contact', title: `Contact avec ${who(id)}`, owner: id, timer: '', actions: [{ icon: 'alliance', label: 'Demander alliance', cls: 'is-ask', run: () => { sayUrl(MESSENGER_ALLY); onAllyRequest?.(id); } }] }); // (étape 310 : « Faisons alliance ! »)
    }
    for (const [id, until] of Object.entries(allianceUntil)) rows.push({ cls: 'is-ally', dot: true, title: who(id), hint: `Alliance avec ${who(id)} : encore ${fmtClock(until - nowC)}`, owner: id, timer: '', actions: [] }); // (étape 529 : le rond de sa couleur et son nom, seulement — le temps restant au survol)
    for (const [id, until] of Object.entries(allyCooldowns)) if (until > nowC && allianceUntil[id] === undefined && !contacts.has(id)) rows.push({ cls: 'is-wait', title: `⏳ ${who(id)} · nouvelle alliance dans`, owner: id, timer: fmtClock(until - nowC), actions: [] });
    for (const r of allyReqs) if (r.from === myId && r.until > nowC && !contacts.has(r.to)) rows.push({ cls: 'is-wait', title: `Demande envoyée à ${who(r.to)}`, owner: r.to, timer: fmtClock(r.until - nowC), actions: [] });
    const glow = rows.some((x) => x.cls === 'is-request' || (x.cls === 'is-contact' && x.actions.length));
    const hasMsg = armyList.some((a) => a.owner === myId && isMessenger(a)); // (étape 422 : la pastille « Messager 0/1 · 1/1 »)
    const sig = `${hasMsg}|${glow}|${rows.map((x) => `${x.cls}${x.title}${x.timer}${x.hint ?? ''}${x.actions.map((a) => a.label).join()}`).join('|')}`;
    if (sig === allyBoxSig) return;
    allyBoxSig = sig;
    allyBox.classList.toggle('is-lit', glow);
    const head = document.createElement('h3');
    head.className = 'ally-box-title';
    head.innerHTML = `<i class="ally-ico">${MENU_ICONS.alliance}</i>Alliances`; // (étape 299 : l'icône SVG remplace l'emoji)
    // Étape 529 : comment faire une alliance — au survol du logo et du titre (plus dans la box)
    const tip = document.createElement('span');
    tip.className = 'ally-box-tip';
    tip.textContent = `Envoie ton messager à ${MESSENGER.range} m du messager d'un autre joueur pour lui proposer une alliance.`;
    head.append(tip);
    // Étape 422 : « Messager 1/1 » (ou 0/1) — un clic centre la caméra sur mon messager (le zoom ne change pas)
    const msgBtn = document.createElement('button');
    msgBtn.type = 'button';
    msgBtn.className = `ally-msg${hasMsg ? '' : ' is-none'}`;
    msgBtn.textContent = `Messager ${hasMsg ? 1 : 0}/1`;
    msgBtn.title = hasMsg ? 'Centrer la caméra sur ton messager' : 'Tu n\'as pas de messager en jeu';
    msgBtn.disabled = !hasMsg;
    msgBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = armyList.find((a) => a.owner === myId && isMessenger(a));
      const p = m ? armies.positionOf(m.id, clock()) : null;
      if (p) controls.focus(p.x, p.z);
    });
    const kids = [head, msgBtn];
    // (étape 529 : plus de texte « Aucune alliance… » — l'explication est au survol du titre)
    for (const x of rows) {
      const row = document.createElement('div');
      row.className = `ally-row ${x.cls}`;
      row.style.setProperty('--player', ownerColor(x.owner));
      const line = document.createElement('div');
      line.className = 'ally-row-line';
      const t = document.createElement('span');
      t.className = 'ally-row-title';
      t.textContent = x.title;
      if (x.icon) { const i = document.createElement('i'); i.className = 'ally-ico'; i.innerHTML = MENU_ICONS[x.icon]; line.append(i); }
      if (x.dot) { const d = document.createElement('span'); d.className = 'ally-dot'; line.append(d); } // (étape 529)
      if (x.hint) row.title = x.hint;
      if (x.cls === 'is-ally') { // (étape 531 : un clic sur un allié — la caméra sur son centre de commandement ; le zoom ne change pas)
        row.classList.add('is-link');
        row.addEventListener('click', (e) => { e.stopPropagation(); const c = placement.zoneOf(x.owner); if (c) controls.focus(c[0], c[1]); });
      }
      line.append(t);
      if (x.timer) { const tm = document.createElement('span'); tm.className = 'ally-row-timer'; tm.textContent = x.timer; line.append(tm); }
      row.append(line);
      if (x.actions.length) {
        const acts = document.createElement('div');
        acts.className = 'ally-row-actions';
        for (const a of x.actions) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = `ally-btn ${a.cls ?? ''}`; b.textContent = a.label;
          if (a.icon) { const i = document.createElement('i'); i.className = 'ally-ico'; i.innerHTML = MENU_ICONS[a.icon]; b.prepend(i); }
          b.addEventListener('click', (e) => { e.stopPropagation(); a.run(); });
          acts.append(b);
        }
        row.append(acts);
      }
      kids.push(row);
    }
    allyBox.replaceChildren(...kids);
  }
  let resList = [];       // [[type, x, z], ...] (null : ressource épuisée, étape 170)
  const goneNodes = new Set(); // étape 170 : indices des ressources épuisées (elles ont explosé)
  let reserveOf = {};     // étape 170 : réserves entamées { indice: { left, at (heure locale), rate } }
  let exploited = {};     // indice de ressource -> joueur qui l'exploite
  let firstExploitReady = false; // (étape 500 : didacticiel — ma première exploitation est prête)
  let ecoAll = {};        // identifiant du joueur -> économie (ouvriers, stocks, productions, zone) ; `atLocal` : heure locale
  let eco = null;         // la mienne

  const toast = document.createElement('div');
  toast.className = 'dn-toast';
  toast.hidden = true;
  container.append(toast);
  // ----- Fin de partie : spectateur, « Vous avez perdu », encadré final -----
  let over = null; // { winnerId, winnerName, closeAtLocal } quand la partie est gagnée
  const canAct = () => started && !over && !eliminated.has(myId) && pausedAtLocal === null;
  const spectator = document.createElement('div');
  spectator.className = 'spectator-badge';
  spectator.textContent = 'Mode spectateur';
  spectator.hidden = true;
  const lost = document.createElement('div');
  lost.className = 'end-box end-box-lost';
  lost.textContent = 'VOUS AVEZ PERDU';
  lost.hidden = true;
  const final = document.createElement('div');
  final.className = 'end-box end-box-final';
  final.hidden = true;
  const finalText = document.createElement('p');
  const finalCount = document.createElement('small');
  const finalBtn = document.createElement('button');
  finalBtn.type = 'button';
  finalBtn.textContent = 'Terminer';
  finalBtn.addEventListener('click', () => { finalBtn.disabled = true; onCloseGame?.(); });
  final.append(finalText, finalCount, finalBtn);
  // En haut à gauche : badge spectateur, puis les joueurs de la partie (les éliminés barrés et grisés)
  const topLeft = document.createElement('div');
  topLeft.className = 'dn-topleft';
  // ----- Pause : un joueur la met pour tout le monde ; seuls l'hôte et ce joueur peuvent relancer -----
  let hostId = null;
  let pauseInfo = null;      // { by, byName } pendant une pause
  let resumePending = false; // « reprise » reçue : on attend l'économie recalée par le serveur avant de relancer l'horloge
  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'dn-pause-btn';
  pauseBtn.hidden = true;
  // Étape 229 : de vraies icônes SVG (plus d'emoji) pour la pause et la reprise
  const SVG_PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
  const SVG_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" fill="currentColor"/></svg>';
  const iconLabel = (el, svg, text) => { const span = document.createElement('span'); span.textContent = text; el.innerHTML = svg; el.append(span); };
  const pauseBox = document.createElement('div');
  pauseBox.className = 'dn-paused';
  pauseBox.hidden = true;
  const pauseTitle = document.createElement('strong');
  pauseTitle.textContent = 'Partie en pause';
  const pauseWho = document.createElement('small');
  const pauseResume = document.createElement('button');
  pauseResume.type = 'button';
  iconLabel(pauseResume, SVG_PLAY, 'Reprendre');
  pauseResume.classList.add('dn-icon-label');
  pauseBox.append(pauseTitle, pauseWho, pauseResume);
  const canResume = () => !!pauseInfo && !pauseInfo.system && !droppedList.length && (myId === hostId || myId === pauseInfo.by); // (étape 259 : pas tant qu'on attend un joueur déconnecté)
  // Étape 259 : joueurs déconnectés en pleine partie — la partie est en pause ; un compte à rebours d'1 min, puis « Exclure »
  let droppedList = []; // [{ id, name, kickAt (heure locale) }]
  const dropBox = document.createElement('div');
  dropBox.className = 'dn-dropped';
  dropBox.hidden = true;
  const dropTitle = document.createElement('strong');
  dropTitle.textContent = 'Joueur déconnecté';
  const dropList = document.createElement('div');
  dropList.className = 'dn-dropped-list';
  const dropNote = document.createElement('small');
  dropNote.textContent = 'La partie reprendra dès son retour. Au bout d\'1 min, vous pouvez l\'exclure et continuer sans lui.';
  dropBox.append(dropTitle, dropList, dropNote);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) dropBox.addEventListener(ev, (e) => e.stopPropagation());
  const dropRows = new Map(); // id -> { row, time, btn }
  function updateDropped() {
    const list = over ? [] : droppedList.filter((d) => d.id !== myId);
    dropBox.hidden = !list.length;
    if (!list.length) return;
    const t = list.length > 1 ? 'Joueurs déconnectés' : 'Joueur déconnecté';
    if (dropTitle.textContent !== t) dropTitle.textContent = t;
    for (const [id, r] of dropRows) if (!list.some((d) => d.id === id)) { r.row.remove(); dropRows.delete(id); }
    for (const d of list) {
      let r = dropRows.get(d.id);
      if (!r) {
        const row = document.createElement('div');
        row.className = 'dn-dropped-row';
        const name = document.createElement('span');
        name.className = 'dn-dropped-name';
        name.textContent = d.name ?? nameOfId[d.id] ?? 'Un joueur';
        const color = colorFor(spawnOf[d.id] ?? 1);
        name.style.color = color;
        const time = document.createElement('span');
        time.className = 'dn-dropped-time';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary dn-dropped-kick';
        btn.textContent = 'Exclure';
        btn.addEventListener('click', () => { if (!btn.disabled) { btn.disabled = true; onKickDropped?.(d.id); } });
        row.append(name, time, btn);
        dropList.append(row);
        r = { row, time, btn };
        dropRows.set(d.id, r);
      }
      const left = Math.max(0, Math.ceil((d.kickAt - Date.now()) / 1000));
      const txt = left > 0 ? `reconnexion en attente… ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'ne s\'est pas reconnecté';
      if (r.time.textContent !== txt) r.time.textContent = txt;
      const can = left <= 0 && (!!placement.zoneOf(myId) && !eliminated.has(myId) || myId === hostId);
      if (r.btn.dataset.can !== String(can)) { r.btn.dataset.can = String(can); r.btn.disabled = !can; }
      r.btn.title = can ? 'Exclure ce joueur : il compte comme parti, la partie reprend' : 'Possible au bout d\'1 min sans reconnexion';
    }
  }
  const unlock = () => setTimeout(() => { pauseResume.disabled = pauseBtn.disabled = false; }, 1500); // si le serveur refuse
  const askResume = () => { if (canResume()) { pauseResume.disabled = pauseBtn.disabled = true; onResume?.(); unlock(); } };
  pauseBtn.addEventListener('click', () => {
    if (pauseInfo) askResume();
    else { pauseBtn.disabled = true; onPause?.(); unlock(); }
  });
  pauseResume.addEventListener('click', askResume);
  /** Bouton et encadré de pause, à chaque image (n'écrit dans la page que si quelque chose change). */
  function updatePause() {
    const inGame = !!placement.zoneOf(myId) && !eliminated.has(myId);
    const show = started && !over && (inGame || myId === hostId) && (!pauseInfo || canResume());
    if (pauseBtn.hidden !== !show) pauseBtn.hidden = !show;
    const label = pauseInfo ? 'Reprendre' : 'Pause';
    if (pauseBtn.textContent !== label) iconLabel(pauseBtn, pauseInfo ? SVG_PLAY : SVG_PAUSE, label);
    pauseBtn.classList.toggle('is-paused', !!pauseInfo);
    infoPanel.element.classList.toggle('is-paused', pausedAtLocal !== null); // (étape 535 : en pause, les actions restent affichées, inactives)
    pauseBox.hidden = !pauseInfo || !!over || !!pauseInfo.system || droppedList.some((d) => d.id !== myId); // (étape 259 : l'encadré du joueur déconnecté à la place)
    updateDropped();
    if (pauseInfo) {
      const who = pauseInfo.by === myId ? 'toi' : pauseInfo.byName ?? nameOfId[pauseInfo.by] ?? 'un joueur';
      const host = nameOfId[hostId] ?? 'l\'hôte';
      const text = canResume()
        ? `Mise en pause par ${who}`
        : `Mise en pause par ${who} · seul ${pauseInfo.by === hostId ? who : `${host} (hôte) ou ${who}`} peut relancer`;
      if (pauseWho.textContent !== text) pauseWho.textContent = text;
      pauseResume.hidden = !canResume();
    }
  }
  // Étape 175 : bouton du son (haut-parleur), à droite de la pause. Étape 179 : un clic déplie vers la droite un curseur
  // de volume (musique et effets ensemble) ; à 0, le haut-parleur est barré
  const volumeBox = document.createElement('div');
  volumeBox.className = 'dn-volume';
  const volumeBtn = document.createElement('button');
  volumeBtn.type = 'button';
  volumeBtn.className = 'dn-volume-btn';
  volumeBtn.title = 'Volume';
  volumeBtn.setAttribute('aria-label', 'Volume');
  volumeBtn.setAttribute('aria-expanded', 'false');
  const volumeSlide = document.createElement('div');
  volumeSlide.className = 'dn-volume-slide';
  const volumeRange = document.createElement('input');
  volumeRange.type = 'range';
  volumeRange.min = '0';
  volumeRange.max = '100';
  volumeRange.step = '1';
  volumeRange.setAttribute('aria-label', 'Volume du son');
  volumeRange.tabIndex = -1;
  volumeSlide.append(volumeRange);
  volumeBox.append(volumeBtn, volumeSlide);
  const SPEAKER = '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/>';
  const wave = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;
  const ICONS = {
    off: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.5 9.5l5 5M20.5 9.5l-5 5')}</svg>`,
    low: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.2 9a4 4 0 0 1 0 6')}</svg>`,
    high: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${SPEAKER}${wave('M15.2 9a4 4 0 0 1 0 6M17.6 6.6a7.4 7.4 0 0 1 0 10.8')}</svg>`,
  };
  let volumeIcon = '';
  const showVolume = (v) => {
    const icon = v <= 0 ? 'off' : v < 0.5 ? 'low' : 'high';
    if (icon !== volumeIcon) { volumeIcon = icon; volumeBtn.innerHTML = ICONS[icon]; }
    volumeBtn.classList.toggle('is-muted', v <= 0);
    const pct = String(Math.round(v * 100));
    if (volumeRange.value !== pct) volumeRange.value = pct;
    volumeRange.style.setProperty('--fill', `${pct}%`);
    volumeRange.title = `Volume : ${pct} %`;
  };
  showVolume(getVolume());
  const offMute = onVolumeChange(showVolume);
  const openVolume = (open) => {
    volumeBox.classList.toggle('is-open', open);
    volumeBtn.setAttribute('aria-expanded', String(open));
    volumeRange.tabIndex = open ? 0 : -1;
  };
  volumeBtn.addEventListener('click', () => openVolume(!volumeBox.classList.contains('is-open')));
  volumeRange.addEventListener('input', () => setVolume(Number(volumeRange.value) / 100));
  const closeVolume = (e) => { if (volumeBox.classList.contains('is-open') && !volumeBox.contains(e.target)) openVolume(false); };
  document.addEventListener('pointerdown', closeVolume, true);
  const topRow = document.createElement('div');
  topRow.className = 'dn-topleft-row';
  topRow.append(pauseBtn, volumeBox);
  // Étape 530 : la porte de sortie et les paramètres (la rangée du salon, en haut à droite) rejoignent ces boutons, à gauche :
  // plein écran, pause, volume, sortie, paramètres — rendus à leur place à la fin de la partie
  const gameActions = document.querySelector('#game-view .game-actions');
  const gameActionsHome = gameActions?.parentElement ?? null;
  if (gameActions) { gameActions.classList.add('is-docked'); topRow.append(gameActions); }
  playMusic(phaseTracks('abondance')); // (en entrant dans la partie ; le son a été autorisé par un clic dans le salon ; étape 259 : la musique de la phase 1)
  topLeft.append(topRow, spectator); // (étape 108 : plus de liste des joueurs ici : elle est à droite, les éliminés barrés)
  const perfHud = createPerfHud({ parent: topLeft, renderer, scene }); // (étape 375 : sous les boutons ; F3 : masquer)
  const devConsole = createDevConsole({ parent: topLeft, onSend: (text) => onCheat?.(text) }); // (étape 376 : sous les statistiques ; F4)
  container.append(topLeft, lost, final, pauseBox, dropBox);
  profileStack.append(allyBox); // (étape 285 : la box des alliances, sous mon profil ; étape 402 : à sa largeur)
  // Liste des joueurs à droite (étape 108 : la seule ; un joueur qui a perdu y est barré)
  let rosterList = [], rosterSig = '';
  function updateRoster() {
    // (étape 285 : « allié · 4:12 » — une alliance en cours, et le temps qu'il lui reste)
    const list = rosterList.map((p) => ({ ...p, ally: false })); // (étape 421 : plus de pastille « allié » — les alliances sont dans la box des alliances)
    const sig = `${myId}|${hostId}|${[...eliminated].join()}|${list.map((p) => `${p.id}${p.name}${p.connected}${p.spawn}${p.bot}${p.team}${p.ally}`).join()}`;
    if (sig === rosterSig) return;
    rosterSig = sig;
    rosterPanel.update({ list, me: myId, hostId, out: eliminated });
  }
  let lostTimer = 0;

  function showEliminated() {
    select(null);
    spectator.hidden = false;
    lost.hidden = false;
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => { lost.classList.add('is-fading'); }, 6000); // le gros encadré s'efface, le badge reste
  }
  function showOver(o, offset) {
    over = { ...o, closeAtLocal: o.closeAt - offset };
    select(null);
    lost.hidden = true;
    final.hidden = false;
    const won = o.winnerId === myId || (o.winnerIds ?? []).includes(myId); // (étape 180 : la victoire d'une équipe)
    final.classList.toggle('is-winner', won);
    finalText.textContent = won ? (o.winnerTeam && (o.winnerIds ?? []).length > 1 ? `Bravo, l'équipe ${o.winnerTeam} a gagné la partie !` : 'Bravo, vous avez gagné la partie !')
      : o.winnerTeam ? `L'équipe ${o.winnerTeam} (${o.winnerName}) a gagné la partie.` : o.winnerName ? `${o.winnerName} a gagné la partie.` : 'Partie terminée.';
    if (eliminated.has(myId)) spectator.hidden = false;
  }
  function updateOver(nowMs) {
    if (!over) return;
    const left = Math.max(0, Math.ceil((over.closeAtLocal - nowMs) / 1000));
    const v = `Retour au salon dans ${left} s`;
    if (finalCount.textContent !== v) finalCount.textContent = v;
  }

  /** Le joueur a-t-il « Renforcé les exploitations » ? (une muraille entoure alors ses exploitations) */
  /** Exploitations renforcées : 0 rien, 1 muraille (« Renforcer »), 2 mur métallique (« Blindage des exploitations avancées »). */
  const isReinforced = (id) => (hasUpgrade(ecoAll[id], 'armor') ? 2 : (ecoAll[id]?.hpMult ?? 1) > 1 ? 1 : 0);
  const reinforcedSig = () => Object.keys(ecoAll).sort().map((id) => `${id}:${isReinforced(id)}`).join(',');
  let lastReinforced = '';

  /** Asset de chaque centre de commandement selon son niveau (aussi après une reconnexion : les centres arrivent après l'économie). */
  function applyLevels() {
    for (const [id, e] of Object.entries(ecoAll)) placement.setCenterLevel(id, e.ccLevel ?? 1);
  }

  // ----- Gains et pertes affichés au-dessus des assets (pour tous les joueurs), qui montent puis s'effacent -----
  const floatLayer = document.createElement('div');
  floatLayer.className = 'dn-floats';
  container.append(floatLayer);
  const floats = []; // { el, x, z, y, born }
  const FLOAT_MS = 3200;
  /** Collecte d'une nouvelle exploitation (étape 102) : emoji et nom de la ressource récoltée. */
  /** Étape 170 : ce qu'il reste dans la réserve d'une ressource (étape 319 : vide, l'exploitation s'arrête). */
  const reserveLeft = (index) => {
    const r = reserveOf[index];
    if (!r) return NODE_RESERVE;
    return Math.max(0, r.left - (r.rate * Math.max(0, clock() - r.at)) / 1000);
  };
  const COLLECT = { forest: { icon: '🪵', name: 'de bois' }, coal: { icon: '⛏️', name: 'de charbon' }, oil: { icon: '🛢️', name: 'de pétrole' }, uranium: { icon: '☢️', name: 'd\'uranium' }, crystal: { icon: '💎', name: 'de cristaux' } };
  let lastSites = '';
  /** Exploitations à dessiner comme telles (sans les chantiers : la ressource brute reste visible sous l'échafaudage). */
  // (étape 144 : ni celles vers lesquelles des ouvriers sont en route — la ressource reste brute jusqu'au chantier)
  const shownExploited = () => {
    const enRoute = new Set(armyList.filter((a) => isConvoy(a)).map((a) => a.convoy?.index));
    // (étape 151 : une ressource réservée dont les ouvriers sont en route n'est pas encore une exploitation — même quand leur
    // convoi est caché par le brouillard : pas de PV = pas encore bâtie ; avant, celles des IA semblaient bâties et indestructibles)
    return Object.fromEntries(Object.entries(exploited).filter(([i]) => !buildingOf('exploit', Number(i)) && !enRoute.has(Number(i)) && hpState.exploits?.[i] !== undefined));
  };
  /** lines = [{ text, color }] au-dessus du point (x, y, z). */
  function floatText(x, z, y, lines, small = false) {
    if (!lines.length || document.hidden) return; // (étape 342 : fenêtre réduite — pas de pile de textes au retour)
    const el = document.createElement('div');
    el.className = small ? 'dn-float is-small' : 'dn-float';
    for (const l of lines) {
      const s = document.createElement('span');
      if (l.html !== undefined) s.innerHTML = l.html; else s.textContent = l.text; // (étape 313 : html — des icônes de ressources, contenu fixe construit par le jeu)
      s.style.color = l.color;
      el.append(s);
    }
    floatLayer.append(el);
    floats.push({ el, x, z, y, born: performance.now() });
  }
  /** Étape 313 : le butin d'une seconde de pillage, au-dessus du centre pillé — « +3 [bois] +3 [charbon] … » (ou « −3 … » chez le pillé). */
  function pillageFloat(x, z, got, gain) {
    const html = Object.entries(got).map(([k, q]) => `<span class="dn-pill" style="--res:${RES_COLOR[k] ?? '#fff'}">${gain ? '+' : '−'}${Math.round(q)}<i class="dn-pill-ico">${RES_SVG[k] ?? ''}</i></span>`).join('');
    floatText(x, z, 5, [{ html, color: gain ? '#ffe27a' : '#ff9a8a' }], true); // (étape 320 : au-dessus d'une exploitation)
  }
  /**
   * Étape 260 : le butin d'un centre détruit — pour chaque joueur qui en reçoit une part, son nom (à sa couleur) puis une
   * petite case par ressource (« +250 uranium »), qui apparaissent l'une après l'autre et montent.
   */
  const LOOT_COLORS = { wood: '#d39a5e', coal: '#aab0b8', oil: '#6aaef0', uranium: '#8cff32', crystal: '#c9a2ff' };
  function lootFloat(x, z, y, loot) {
    const el = document.createElement('div');
    el.className = 'dn-float dn-loot';
    let k = 0;
    for (const l of loot) {
      const items = Object.entries(l.stock ?? {}).filter(([, v]) => v >= 1); // (étape 500 : plus d'or)
      if (!items.length) continue;
      const who = document.createElement('div');
      who.className = 'dn-loot-who';
      who.textContent = l.to === myId ? 'Ton butin' : `Butin de ${nameOfId[l.to] ?? '?'}`;
      who.style.color = colorFor(spawnOf[l.to] ?? 1);
      const row = document.createElement('div');
      row.className = 'dn-loot-row';
      for (const [res, v] of items) {
        const chip = document.createElement('span');
        chip.className = 'dn-loot-chip';
        chip.style.setProperty('--c', LOOT_COLORS[res] ?? '#fff');
        chip.style.animationDelay = `${(k++ * 0.12).toFixed(2)}s`;
        if (RES_SVG[res]) { const ic = document.createElement('i'); ic.innerHTML = RES_SVG[res]; chip.append(ic); }
        const t = document.createElement('b');
        t.textContent = `+${Math.floor(v).toLocaleString('fr-FR')} ${STOCK_LABEL[res] ?? res}`;
        chip.append(t);
        row.append(chip);
      }
      if (l.to === myId) el.append(row); else el.append(who, row); // (étape 473 : plus de « Ton butin » — seulement les ressources)
    }
    if (!el.childElementCount) return;
    floatLayer.append(el);
    floats.push({ el, x, z, y, born: performance.now(), ms: 5200, rise: 70 });
  }
  // (Étape 500 : plus de vente, donc plus de pièce d'or au-dessus du centre.)
  const _fp = new THREE.Vector3();
  function updateFloats(nowPerf) {
    const w = container.clientWidth, h = container.clientHeight;
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const t = (nowPerf - f.born) / (f.ms ?? FLOAT_MS);
      if (t >= 1) { f.el.remove(); floats.splice(i, 1); continue; }
      _fp.set(f.x, GROUND_Y + f.y, f.z).project(camera);
      const px = ((_fp.x + 1) / 2) * w, py = ((1 - _fp.y) / 2) * h - t * (f.rise ?? 40); // monte de 40 px
      f.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
      f.el.style.opacity = String(t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25);
    }
  }
  // Étape 137 : au-dessus de chacune de MES casernes, en permanence, les soldats prêts à récupérer (réserve, par type d'armée) :
  // l'icône du type et le nombre dans une pastille. Les armées de ce type les récupèrent dans la zone d'une caserne.
  const bkLayer = document.createElement('div');
  bkLayer.className = 'dn-bk-layer';
  container.append(bkLayer);
  const bkBars = new Map(); // id de caserne -> { el, sig }
  const ARMY_ICONS = { infantry: '⚔️', saboteur: '🎒', archer: '🎯', turret: '💣', troll: '☢️', mine: '🕷️' };
  function updateBarracksBars() {
    const mineB = started ? towerList.filter((t) => t.owner === myId && isBarracks(t) && !t.awaiting && !t.buildUntil && !buildingOf('barracks', t.id)) /* (étape 152 : finies seulement — pas celle dont les ouvriers sont en route) */ : [];
    const w = container.clientWidth, h = container.clientHeight;
    const seen = new Set();
    for (const t of mineB) {
      const own = Object.entries(t.ready ?? {}).filter(([, n]) => n > 0).map(([k, n]) => [t.dark ? `${k}*` : k, n]); // (étape 398 : les soldats prêts de CETTE caserne)
      const legacy = Object.entries(eco?.ready ?? {}).filter(([k, n]) => n > 0 && k.endsWith('*') === !!t.dark); // (étape 401 : l'ancienne réserve commune, si le serveur l'utilise encore)
      const ready = [...own]; for (const [k, n] of legacy) { const it = ready.find((r) => r[0] === k); if (it) it[1] += n; else ready.push([k, n]); }
      if (!ready.length) continue;
      const sig = ready.map(([k, n]) => `${k}${n}`).join();
      seen.add(t.id);
      let bar = bkBars.get(t.id);
      if (!bar) { bar = { el: document.createElement('div'), sig: '' }; bar.el.className = 'dn-bk-bar'; bkLayer.append(bar.el); bkBars.set(t.id, bar); }
      if (bar.sig !== sig) {
        bar.sig = sig;
        bar.el.replaceChildren(...ready.map(([k, n]) => {
          const chip = document.createElement('span');
          chip.className = 'dn-bk-chip';
          const dk = k.endsWith('*'), kind = dk ? k.slice(0, -1) : k;
          chip.title = `${n} ${armyTypeName(kind, dk)} prêts : une armée de ce type les récupère dans la zone de cette caserne`;
          if (dk) chip.classList.add('is-dark');
          const i = document.createElement('i'); i.textContent = ARMY_ICONS[kind] ?? '⚔️';
          const b = document.createElement('b'); b.textContent = String(n);
          chip.append(i, b);
          return chip;
        }));
      }
      _fp.set(t.x, GROUND_Y + (BARRACKS_HEIGHTS[barracksLevel(eco)] ?? 5), t.z).project(camera); // (le point d'ancrage de son étiquette)
      // (étape 140 : SOUS l'étiquette de la caserne — qui s'affiche au-dessus de ce point — pour ne jamais la chevaucher)
      bar.el.style.transform = `translate(${(((_fp.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - _fp.y) / 2) * h).toFixed(1)}px) translate(-50%, 2px)`;
    }
    // Étape 501 : au-dessus de MON centre, les ouvriers prêts (ils y attendent qu'une construction les demande)
    const cc = started && !fallen.has(myId) && !eliminated.has(myId) ? placement.zoneOf(myId) : null;
    const nW = eco?.workers ?? 0;
    if (cc && nW > 0) {
      seen.add('cc');
      let bar = bkBars.get('cc');
      if (!bar) { bar = { el: document.createElement('div'), sig: '' }; bar.el.className = 'dn-bk-bar'; bkLayer.append(bar.el); bkBars.set('cc', bar); }
      const sig = `w${nW}`;
      if (bar.sig !== sig) {
        bar.sig = sig;
        const chip = document.createElement('span');
        chip.className = 'dn-bk-chip';
        chip.title = `${nW} ouvrier${nW > 1 ? 's' : ''} prêt${nW > 1 ? 's' : ''} au centre : ils partent quand une construction les demande`;
        const i = document.createElement('i'); i.textContent = '👷';
        const b = document.createElement('b'); b.textContent = String(nW);
        chip.append(i, b);
        bar.el.replaceChildren(chip);
      }
      _fp.set(cc[0], GROUND_Y + centerHeight(eco?.ccLevel ?? 1), cc[1]).project(camera);
      bar.el.style.transform = `translate(${(((_fp.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - _fp.y) / 2) * h).toFixed(1)}px) translate(-50%, 2px)`;
    }
    for (const [id, bar] of bkBars) if (!seen.has(id)) { bar.el.remove(); bkBars.delete(id); }
  }
  const STOCK_LABEL = { wood: 'bois', coal: 'charbon', oil: 'pétrole', uranium: 'uranium', crystal: 'cristal' };
  const fmtLoot = (sign, stock) => {
    const parts = [];
    for (const [k, v] of Object.entries(stock ?? {})) if (v >= 1) parts.push(`${sign}${Math.floor(v)} ${STOCK_LABEL[k] ?? k}`);
    return parts.join('  ');
  };

  let toastTimer = 0;
  function notify(text, kind = null) {
    if (toast.hidden || toast.textContent !== text) notifSound(); // (étape 190 : la notification sonne)
    toast.textContent = text;
    toast.hidden = false;
    // (étape 153 : un refus important — zone ennemie — s'affiche en rouge, plus grand, avec une secousse)
    toast.classList.toggle('is-error', kind === 'error');
    if (kind === 'error') { toast.classList.remove('is-shake'); void toast.offsetWidth; toast.classList.add('is-shake'); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, kind === 'error' ? 4500 : 3500);
  }

  // ----- Étape 449 : LIVION, « le Protecteur » — le bouclier (bouton sous le portrait), les boucliers posés, la régénération -----
  let shieldState = {}; // clé de la cible (« army:3 », « center:id »…) -> { owner, hp, max } (annoncés par le serveur)
  let shieldMode = false;
  let prevShields = new Map(); // (clé -> propriétaire)
  const healFx = new Map(); // (étape 479 : armée de Childéric soignée par l'orage -> heure de fin des « + »)
  let shownShields = new Map(), prevDark = null; // (étape 456 : les boucliers visibles à l'image précédente — pour les sons) // (étape 453 : les boucliers de l'image précédente — pour voir ceux qui se brisent)
  const shieldBubbles = createShieldBubbles({ scene });
  const healPlus = createHealPlus({ scene, groundY: GROUND_Y });
  const halos = createProsperityHalos({ scene, groundY: GROUND_Y }); // (étape 462)
  const voidHalos = createProsperityHalos({ scene, groundY: GROUND_Y }); // (étape 496 : les unités ralenties par Néoptis — pourpre, vert, bleu)
  const craters = createCraters({ scene, groundY: GROUND_Y }); // (étape 465)
  const fireFx = createFireFx({ scene, groundY: GROUND_Y, ground: (x, z) => !!bridgeAt(x, z) || (isLand(x, z) && riverDistance(x, z) > RIVER_HALF) }); // (étape 489 : le feu de Kleomène ; étape 492 : seulement sur la carte — terre ferme et ponts)
  const BLAZE_FADE_OUT = 2.5; // (étape 490 : s — le fondu de sortie du son du brasier)
  let blazeList = []; // (étape 489 : les brasiers — [{ owner, x, z, r, from, until }], heures locales)
  const SHIELD_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><path d="M20 3 6 8.5v9.8c0 8.3 5.8 15 14 18.7 8.2-3.7 14-10.4 14-18.7V8.5z" fill="#4aa8ff" fill-opacity=".55" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/><path d="M20 9v22.5" stroke="#ffffff" stroke-width="2" stroke-opacity=".8"/><path d="M11 15h18" stroke="#ffffff" stroke-width="2" stroke-opacity=".8"/></svg>';
  const SHIELD_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(SHIELD_SVG)}") 20 20, crosshair`;
  const shieldRule = () => heroPerk({ teams: teamOfId }, myId, 'shield');
  const isAbundance = (nowMs = clock()) => !started || cycleFromLocal === null || cyclePhaseAt(nowMs - cycleFromLocal).phase.id === 'abondance';
  /** Pourquoi le bouclier ne peut pas être posé sur `m` (mon élément sous le curseur), ou null. */
  function shieldBlock(m) {
    if (isDark()) return 'pas pendant l\'Obscurité';
    if (!m) return 'vise une de tes armées ou un de tes bâtiments';
    const key = m.kind === 'army' ? `army:${m.id}` : m.kind === 'exploit' ? `exploit:${m.index}` : m.kind === 'tower' ? `tower:${m.id}` : m.kind === 'center' ? `center:${myId}` : null;
    const spot = key && shieldSpotOf(key);
    if (!spot) return 'vise une de tes armées ou un de tes bâtiments';
    if (!inInfluence(influenceOf(myId), spot.x, spot.z, ZONE_RADIUS)) return 'la cible doit être dans ta zone d\'influence';
    return null;
  }
  const heroLevelOk = () => !fallen.has(myId) && (eco?.ccLevel ?? 1) >= HERO_ACTIVE_LEVEL; // (étape 450 : centre niv. 3 au moins)
  // Étape 474 : l'ÉCLAIR de Childéric — le curseur prend la forme d'un éclair bleu ; clic gauche sur une unité ennemie visible
  let stormMode = false;
  const STORM_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 48 48"><path d="M29 2 L9 27 H22 L15 46 L40 18 H26 L33 2 Z" fill="#7fd6ff" stroke="#0b2a4a" stroke-width="2.5" stroke-linejoin="round"/></svg>')}") 14 42, crosshair`;
  function enterStormMode() {
    if (!heroLevelOk()) { productionPanel.note(`⛔ Éclair impossible : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}`); return; }
    if (!isAbundance()) { productionPanel.note('⛔ Éclair impossible : seulement pendant l\'Abondance'); return; }
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode(); exitNukeMode(); exitShieldMode(); exitPillageMode();
    stormMode = true;
    canvas.style.cursor = STORM_CURSOR;
  }
  function exitStormMode() { if (!stormMode) return; stormMode = false; canvas.style.cursor = 'default'; }
  // Étape 522 : DÉTOURNER (les pilleurs) — le bouton « Détourner », puis le curseur devient une pièce d'or : clic gauche sur une
  // exploitation ennemie (les pilleurs y vont et la détournent, comme avant) ; clic droit ou Échap : on annule
  let pillageMode = null; // les armées de pilleurs qui détourneront, ou null
  const PILLAGE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#f5c542" stroke="#7a5200" stroke-width="2.5"/><circle cx="20" cy="20" r="11" fill="none" stroke="#b8860b" stroke-width="2"/><path d="M20 12v16M16 15.5h6a2.8 2.8 0 0 1 0 5.5h-4a2.8 2.8 0 0 0 0 5.5h6" fill="none" stroke="#7a5200" stroke-width="2.2" stroke-linecap="round"/></svg>')}") 20 20, crosshair`;
  function enterPillageMode(ids) {
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode(); exitNukeMode(); exitShieldMode(); exitStormMode(); exitInvisMode(); exitBlazeMode();
    pillageMode = [...ids];
    canvas.style.cursor = PILLAGE_CURSOR;
  }
  function exitPillageMode() { if (!pillageMode) return; pillageMode = null; canvas.style.cursor = 'default'; }
  // Étape 480 : l'INVISIBILITÉ d'Akhenor — le curseur : un œil barré violet ; clic gauche sur une de ses unités, dans sa zone
  let invisMode = false;
  const INVIS_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><path d="M4 20c4-7 9.5-10.5 16-10.5S32 13 36 20c-4 7-9.5 10.5-16 10.5S8 27 4 20z" fill="#8a5cff" fill-opacity=".55" stroke="#fff" stroke-width="2.4"/><circle cx="20" cy="20" r="4.5" fill="#fff"/><path d="M7 33 33 7" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>')}") 20 20, crosshair`;
  function enterInvisMode() {
    if (!heroLevelOk()) { productionPanel.note(`⛔ Invisibilité impossible : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}`); return; }
    if (!isDark()) { productionPanel.note('⛔ Invisibilité impossible : seulement pendant l\'Obscurité'); return; }
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode(); exitNukeMode(); exitShieldMode(); exitPillageMode();
    invisMode = true;
    canvas.style.cursor = INVIS_CURSOR;
  }
  function exitInvisMode() { if (!invisMode) return; invisMode = false; canvas.style.cursor = 'default'; }
  // Étape 489 : la DÉFLAGRATION de Kleomène — le curseur : une flamme orange ; un cercle de 50 m de diamètre suit la souris
  // (orange là où je vois, rouge ailleurs) ; clic gauche : le brasier s'y allume
  let blazeMode = false, blazePointer = null;
  const blazeCursor = createZoneRing({ scene, groundY: GROUND_Y });
  const BLAZE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="44" viewBox="0 0 40 44"><path d="M20 2c2 7 10 11 10 22a10 10 0 0 1-20 0c0-6 3-9 5-12 0 4 2 6 4 6-2-6 0-11 1-16z" fill="#ff7a1a" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M20 22c1 3 5 5 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill="#ffe07a"/></svg>')}") 20 40, crosshair`;
  const blazeRule = () => heroPerk({ teams: teamOfId }, myId, 'blaze');
  function enterBlazeMode() {
    if (!heroLevelOk()) { productionPanel.note(`⛔ Déflagration impossible : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}`); return; }
    if (isDark()) { productionPanel.note('⛔ Déflagration impossible : pas pendant l\'Obscurité'); return; }
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode(); exitNukeMode(); exitShieldMode(); exitPillageMode();
    blazeMode = true;
    canvas.style.cursor = BLAZE_CURSOR;
  }
  function exitBlazeMode() { if (!blazeMode) return; blazeMode = false; blazePointer = null; blazeCursor.hide(); canvas.style.cursor = 'default'; }
  /** Étape 489 : le feu — les unités qui brûlent, les brasiers et ce qui brûle dedans ; la visée de la Déflagration. */
  function updateKleomene(dt) {
    const nowMs = clock(), dark = isDark(nowMs);
    const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
    if (blazeMode && (dark || !canAct())) exitBlazeMode();
    if (blazeMode && blazePointer) blazeCursor.show(blazePointer.x, blazePointer.z, blazeRule()?.radius ?? 25, fow.visibleAt(blazePointer.x, blazePointer.z) ? '#ff9a2e' : '#ff3b30', ppm);
    else blazeCursor.hide();
    blazeCursor.update(nowMs / 1000, dt);
    const units = [], buildings = [], fires = [];
    if (started && !dark) {
      for (const a of armyList) { // (une unité qui brûle : des flammèches naissent en elle)
        if (!(a.burnUntil > nowMs) || !armies.isShown(a.id)) continue;
        const s = shieldSpotOf(`army:${a.id}`);
        if (s && seenBy(s)) units.push({ key: `u:${a.id}`, x: s.x, z: s.z, r: s.r * 0.7, h: s.h * 0.8 });
      }
      for (const b of blazeList) {
        if (nowMs < b.from || nowMs >= b.until) continue;
        const k = Math.max(0, Math.min(1, (nowMs - b.from) / 1200, (b.until - nowMs) / 2500));
        const pts = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]];
        if (b.owner === myId || isAlly(b.owner) || pts.some(([u, v]) => fow.visibleAt(b.x + u * b.r, b.z + v * b.r))) fires.push({ key: `b:${b.id}`, x: b.x, z: b.z, r: b.r, k });
        // (les bâtiments ennemis de Kleomène dans le brasier : de grandes flammes)
        const foe = (o) => o !== undefined && o !== null && o !== b.owner && !(b.owner === myId && isAlly(o)) && !(o === myId && isAlly(b.owner));
        const keys = [...Object.keys(ecoAll).map((id) => `center:${id}`), ...towerList.filter((t) => !t.awaiting).map((t) => `tower:${t.id}`),
          ...Object.keys(exploited).filter((i) => hpState?.exploits?.[i] !== undefined).map((i) => `exploit:${i}`)];
        for (const key of keys) {
          const s = shieldSpotOf(key);
          if (s && foe(s.owner) && Math.hypot(s.x - b.x, s.z - b.z) <= b.r + s.r * 0.6 && seenBy(s)) buildings.push({ key: `k:${key}`, x: s.x, z: s.z, r: s.r * 0.75, h: s.h * 0.8 });
        }
      }
    }
    fireFx.update({ units, buildings, fires, seen: (x, z) => fow.visibleAt(x, z), ppm }, pausedAtLocal !== null ? 0 : dt);
  }
  /**
   * Étape 476 : l'ORAGE, pour tous ceux qui voient l'endroit — chaque éclair (msg.bolts : { x, z, at }, heures du serveur) : quelques
   * éclairs bleus (avec leur halo) juste avant, puis à l'impact trois gros éclairs, une onde électrique au sol, des arcs, le
   * tonnerre et un tremblement.
   */
  function stormStrike(msg) {
    const bolt = (x, z, wide) => {
      const ox = (Math.random() - 0.5) * 2.4, oz = (Math.random() - 0.5) * 2.4;
      strike(x + ox, z + oz, { color: '#2f7dff', width: wide, light: '#6ec8ff', deflect: true }); // (le halo)
      strike(x + ox, z + oz, { color: '#bfe8ff', width: wide * 0.4, light: '#6ec8ff', deflect: true }); // (le cœur)
    };
    const seen = (x, z) => !document.hidden && (isAlly(msg.owner) || fow.visibleAt(x, z));
    for (const b of msg.bolts ?? []) {
      const delay = Math.max(0, b.at - msg.serverTime);
      for (let k = 0; k < 3; k++) setTimeout(() => { if (seen(b.x, b.z)) bolt(b.x, b.z, 2.2 + Math.random() * 1.5); }, Math.max(0, delay - Math.random() * 450));
      setTimeout(() => {
        if (!seen(b.x, b.z)) return;
        for (let k = 0; k < 3; k++) bolt(b.x, b.z, 3.6);
        craters.add(b.x, b.z, 5.5, { electric: true });
        electro.zap(b.x, b.z, 3, 3, 900);
        playAt(SFX_STORM, b.x, b.z, 1); // (étape 475 : son propre son)
        const cam = controls.goal ?? null, far = cam ? Math.hypot(cam.x - b.x, cam.z - b.z) : 0;
        if (far < 110) shake = Math.max(shake, 0.4 * (1 - far / 110) + 0.08);
      }, delay);
    }
  }
  function enterShieldMode() {
    if (!heroLevelOk()) { productionPanel.note(`⛔ Bouclier impossible : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}`); return; }
    if (isDark()) { productionPanel.note('⛔ Bouclier impossible : pas pendant l\'Obscurité'); return; }
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode(); exitNukeMode();
    shieldMode = true;
    canvas.style.cursor = SHIELD_CURSOR;
  }
  function exitShieldMode() {
    if (!shieldMode) return;
    shieldMode = false;
    canvas.style.cursor = 'default';
  }
  /** La cible d'un bouclier (ou d'un bâtiment qui se régénère) : { x, z, r, h, owner } ou null. */
  function shieldSpotOf(key) {
    const i = key.indexOf(':'), kind = key.slice(0, i), ref = key.slice(i + 1);
    if (kind === 'army') {
      const a = armyList.find((q) => q.id === Number(ref)), p = a && armies.positionOf(a.id, clock());
      if (!p) return null;
      const r = armySelR(a.id) * 1.25;
      return { x: p.x, z: p.z, r, h: Math.max(r * 0.9, a.kind === 'troll' ? 10 : a.kind === 'turret' ? 4.5 : a.kind === 'ancient' ? 9 : 3.4), owner: a.owner };
    }
    if (kind === 'center') {
      const c = placement.zoneOf(ref);
      if (!c || fallen.has(ref) || eliminated.has(ref)) return null;
      const lv = ecoAll[ref]?.ccLevel ?? 1, r = centerFootprint(lv) * 1.3;
      return { x: c[0], z: c[1], r, h: Math.max(r * 0.9, centerHeight(lv) * 1.1), owner: ref };
    }
    if (kind === 'tower') {
      const t = towerList.find((q) => q.id === Number(ref));
      if (!t) return null;
      const bk = isBarracks(t), lv = barracksLevel(ecoAll[t.owner]);
      const r = bk ? barracksFootprint(lv) * 1.35 : TOWER_RADIUS * 1.2;
      return { x: t.x, z: t.z, r, h: Math.max(r * 0.9, bk ? (BARRACKS_HEIGHTS[lv] ?? 6) * 1.1 : TOWER_HEIGHT * 1.1), owner: t.owner };
    }
    if (kind === 'exploit') {
      const res = resList[Number(ref)], o = exploited[Number(ref)];
      return res && o !== undefined ? { x: res[1], z: res[2], r: 4.4, h: 5.5, owner: o } : null;
    }
    return null;
  }
  const seenBy = (s) => s && (s.owner === myId || isAlly(s.owner) || fow.visibleAt(s.x, s.z));
  const hpSeen = new Map(), hpDropAt = new Map(); // (étape 450 : clé -> derniers PV vus / heure de la dernière perte de PV)
  function noteHp(key, hp) { const p = hpSeen.get(key); if (p !== undefined && hp < p - 0.01) hpDropAt.set(key, clock()); hpSeen.set(key, hp); }
  function updateValerion(dt) {
    const nowMs = clock(), tSec = performance.now() / 1000;
    if (hpState) { // (étape 450 : les bâtiments qui perdent des PV — attaqués)
      for (const [id, hp] of Object.entries(hpState.centers ?? {})) noteHp(`center:${id}`, hp);
      for (const [id, hp] of Object.entries(hpState.towers ?? {})) noteHp(`tower:${id}`, hp);
      for (const [i, hp] of Object.entries(hpState.exploits ?? {})) noteHp(`exploit:${i}`, hp);
    }
    // Les boucliers posés (invisibles pendant l'Obscurité : ils ne protègent plus)
    const list = [];
    if (!isDark()) for (const [key, s] of Object.entries(shieldState)) {
      const spot = shieldSpotOf(key);
      if (seenBy(spot)) list.push({ key, ...spot, color: colorFor(spawnOf[s.owner]) });
    }
    // (étape 453 : un bouclier qui disparaît hors de l'Obscurité est brisé — il éclate en morceaux de verre)
    // (étape 455 : pas s'il a seulement changé de cible-clé — la mine qui s'enterre ou se déterre : son propriétaire l'a toujours)
    const owners = new Set(Object.values(shieldState).map((s) => s.owner));
    const darkNow = isDark();
    if (!darkNow) for (const [key, owner] of prevShields) if (!shieldState[key] && !owners.has(owner)) {
      const s = shownShields.get(key);
      if (s) playAt(SFX_SHIELD_BREAK, s.x, s.z, 1); // (étape 456 : brisé)
      shieldBubbles.shatter(key);
    }
    // (étape 456 : les sons — activé : un nouveau bouclier (pas une mine qui change de clé) ; désactivé / revenu : l'Obscurité)
    const prevOwners = new Set(prevShields.values());
    if (prevDark !== null && darkNow !== prevDark) for (const s of (darkNow ? shownShields.values() : list)) playAt(darkNow ? SFX_SHIELD_OFF : SFX_SHIELD_ON, s.x, s.z, 0.9);
    else if (prevDark !== null && !darkNow) for (const s of list) if (!prevShields.has(s.key) && !prevOwners.has(shieldState[s.key]?.owner)) playAt(SFX_SHIELD_ON, s.x, s.z, 0.9);
    prevDark = darkNow;
    if (!darkNow) shownShields = new Map(list.map((s) => [s.key, s]));
    prevShields = new Map(Object.entries(shieldState).map(([k, s]) => [k, s.owner]));
    shieldBubbles.sync(list, tSec, dt);
    shieldBubbles.update(dt);
    // La régénération : des « + » verts au-dessus des bâtiments de Valérion qui ne sont pas à leurs PV max, pendant l'Abondance
    const heal = [];
    if (started && isAbundance(nowMs) && pausedAtLocal === null && hpState) {
      const regen = (id) => heroPerk({ teams: teamOfId }, id, 'abundanceRegen', 0) > 0 && !eliminated.has(id);
      // (étape 488 : pas un bâtiment en construction)
      const site = new Set(buildList.map((b) => b.kind === 'exploit' ? `exploit:${b.ref}` : b.kind === 'tower' || b.kind === 'barracks' ? `tower:${b.ref}` : b.kind === 'center' ? `center:${b.owner}` : null));
      for (const id of Object.keys(ecoAll)) {
        if (!regen(id) || fallen.has(id) || site.has(`center:${id}`)) continue;
        const hp = hpState.centers?.[id], max = centerMaxHp(ecoAll[id]?.ccLevel ?? 1);
        if (hp > 0 && hp < max - 0.5) { const s = shieldSpotOf(`center:${id}`); if (seenBy(s)) heal.push({ key: `center:${id}`, ...s, h: centerHeight(ecoAll[id]?.ccLevel ?? 1) }); }
      }
      for (const t of towerList) {
        if (!regen(t.owner) || t.awaiting || t.buildUntil || site.has(`tower:${t.id}`)) continue;
        const hp = hpState.towers?.[t.id], max = towerMaxHp(ecoAll[t.owner], t);
        if (hp > 0 && hp < max - 0.5) { const s = shieldSpotOf(`tower:${t.id}`); if (seenBy(s)) heal.push({ key: `tower:${t.id}`, ...s, h: s.h / 1.1 }); }
      }
      for (const [i, o] of Object.entries(exploited)) {
        if (!regen(o) || site.has(`exploit:${i}`)) continue;
        const hp = hpState.exploits?.[i], type = resList[i]?.[0], max = type ? exploitHp(type) * (ecoAll[o]?.hpMult ?? 1) : 0;
        if (hp > 0 && hp < max - 0.5) { const s = shieldSpotOf(`exploit:${i}`); if (seenBy(s)) heal.push({ key: `exploit:${i}`, ...s, h: 4 }); }
      }
    }
    // (étape 462 : la prospérité d'Atlasien — un halo autour de ses casernes ; étape 470 : seulement elles — ses unités —, pendant
    // l'Abondance et le Crépuscule)
    const halo = [];
    if (started && !isDark(nowMs) && pausedAtLocal === null) {
      const prosper = (id) => heroPerk({ teams: teamOfId }, id, 'prosperity', 1) > 1 && !eliminated.has(id);
      const push = (key, x, z, r, h, owner) => { const s = { key, x, z, r, h, owner }; if (prosper(owner) && seenBy(s)) halo.push({ ...s, color: colorFor(spawnOf[owner]) }); };
      for (const t of towerList) if (isBarracks(t) && !t.awaiting) push(`tower:${t.id}`, t.x, t.z, barracksFootprint(barracksLevel(ecoAll[t.owner])) * 1.3, 2.4, t.owner);
    }
    halos.sync(halo, tSec, dt);
    // (étape 496 : Néoptis — les unités ennemies ralenties dans sa zone, pendant l'Obscurité : le même halo, en dégradé du néant)
    const slowed = [];
    if (started && pausedAtLocal === null) for (const a of armyList) {
      if (!(a.voidF < 1) || !armies.isShown(a.id)) continue;
      const s = shieldSpotOf(`army:${a.id}`);
      if (s && seenBy(s)) slowed.push({ key: `v${a.id}`, x: s.x, z: s.z, r: s.r * 0.95, h: Math.min(4, s.h * 0.8), gradient: true });
    }
    voidHalos.sync(slowed, tSec, dt);
    for (const [id, until] of healFx) { // (étape 479 : des « + » au-dessus des armées que l'orage soigne, même à toute leur vie)
      if (performance.now() > until) { healFx.delete(id); continue; }
      const s = shieldSpotOf(`army:${id}`);
      if (s && seenBy(s)) heal.push({ key: `heal:${id}`, ...s, h: s.h * 0.7 });
    }
    healPlus.update(heal.filter((s) => !(nowMs - (hpDropAt.get(s.key) ?? -Infinity) < REGEN_HIT_PAUSE_MS)), dt); // (étape 450 : attaqué, il ne se régénère pas)
    // Étape 496 : Néoptis — le bouton « Œil de la nuit » (pourpre) : à toute phase, centre niv. 3 ; ouvert 20 s (la barre se vide), recharge 2 min
    const eye = heroPerk({ teams: teamOfId }, myId, 'nightEye');
    if (eye) {
      const until = eco?.eyeUntilLocal ?? 0, open = until > nowMs, readyAt = eco?.eyeReadyLocal ?? 0, loading = !open && readyAt > nowMs, lowLevel = !heroLevelOk(), dark = isDark(nowMs); // (étape 498 : seulement pendant l'Obscurité)
      shieldBtn.classList.add('is-eye');
      shieldBtn.disabled = open || loading || lowLevel || !dark || !canAct();
      shieldBtn.classList.toggle('is-active', open);
      shieldBtn.classList.toggle('is-loading', loading);
      const k = open ? Math.max(0, Math.min(1, (until - nowMs) / eye.durationMs)) : loading ? Math.max(0, Math.min(1, 1 - (readyAt - nowMs) / (eye.cooldownMs - eye.durationMs))) : 0;
      shieldBtn.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
      const label = open ? 'Œil ouvert' : 'Œil de la nuit';
      if (shieldBtn.lastChild.textContent !== label) shieldBtn.lastChild.textContent = label;
      const tip = lowLevel ? `Œil de la nuit : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : open ? 'Œil de la nuit : toute la carte t\'est révélée.' : loading ? 'Œil de la nuit : en recharge.' : !dark ? 'Œil de la nuit : seulement pendant l\'Obscurité.'
        : `Œil de la nuit : toute la carte révélée pendant ${eye.durationMs / 1000} s, ennemis compris — sans qu'ils le sachent. Recharge : ${eye.cooldownMs / 60000} min.`;
      if (shieldBtn.title !== tip) shieldBtn.title = tip;
      return;
    }
    // Étape 489 : Kleomène — le bouton « Déflagration » (orange) : pendant l'Abondance et le Crépuscule, centre niv. 3, recharge 3 min
    const blaze = blazeRule();
    if (blaze) {
      const readyAt = eco?.blazeReadyLocal ?? 0, loading = readyAt > nowMs, dark = isDark(nowMs), lowLevel = !heroLevelOk();
      shieldBtn.classList.add('is-fire');
      shieldBtn.disabled = loading || dark || lowLevel || !canAct();
      shieldBtn.classList.toggle('is-loading', loading);
      const k = loading ? Math.max(0, Math.min(1, 1 - (readyAt - nowMs) / blaze.cooldownMs)) : 0;
      shieldBtn.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
      if (shieldBtn.lastChild.textContent !== 'Déflagration') shieldBtn.lastChild.textContent = 'Déflagration';
      const tip = lowLevel ? `Déflagration : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : loading ? 'Déflagration : en recharge.' : dark ? 'Déflagration : pas pendant l\'Obscurité.'
        : `Déflagration : une zone visible de ${blaze.radius * 2} m de diamètre s'embrase pendant ${blaze.durationMs / 1000} s — ${blaze.dps} PV/s aux bâtiments et aux unités ennemis. Recharge : 3 min.`;
      if (shieldBtn.title !== tip) shieldBtn.title = tip;
      return;
    }
    // Étape 480 : Akhenor — le bouton « Invisibilité » (violet) : pendant l'Obscurité, centre niv. 3, recharge 1 min
    const invis = heroPerk({ teams: teamOfId }, myId, 'invisibility');
    if (invis) {
      const readyAt = eco?.invisReadyLocal ?? 0, loading = readyAt > nowMs, dark = isDark(nowMs), lowLevel = !heroLevelOk();
      shieldBtn.classList.add('is-invis');
      shieldBtn.disabled = loading || !dark || lowLevel || !canAct();
      shieldBtn.classList.toggle('is-loading', loading);
      const k = loading ? Math.max(0, Math.min(1, 1 - (readyAt - nowMs) / invis.cooldownMs)) : 0;
      shieldBtn.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
      if (shieldBtn.lastChild.textContent !== 'Invisibilité') shieldBtn.lastChild.textContent = 'Invisibilité';
      const tip = lowLevel ? `Invisibilité : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : loading ? 'Invisibilité : en recharge.' : !dark ? 'Invisibilité : seulement pendant l\'Obscurité.'
        : 'Invisibilité : une de tes unités, dans ta zone d\'influence, disparaît aux yeux de l\'ennemi jusqu\'à la fin de l\'Obscurité (sauf ses détecteurs). Recharge : 1 min.';
      if (shieldBtn.title !== tip) shieldBtn.title = tip;
      return;
    }
    // Étape 474 ; étape 476 : Childéric — le bouton « Orage » (bleu électrique) : pendant l'Abondance, centre niv. 3 ; étape 477 : recharge 3 min
    const storm = heroPerk({ teams: teamOfId }, myId, 'stormStrike');
    if (storm) {
      const readyAt = eco?.stormReadyLocal ?? 0, loading = readyAt > nowMs, abundant = !isDark(nowMs), lowLevel = !heroLevelOk(); // (étape 478 : Abondance et Crépuscule)
      shieldBtn.classList.add('is-storm');
      shieldBtn.disabled = loading || !abundant || lowLevel || !canAct();
      shieldBtn.classList.toggle('is-loading', loading);
      const k = loading ? Math.max(0, Math.min(1, 1 - (readyAt - nowMs) / storm.cooldownMs)) : 0;
      shieldBtn.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
      if (shieldBtn.lastChild.textContent !== 'Orage') shieldBtn.lastChild.textContent = 'Orage';
      const tip = lowLevel ? `Orage : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : loading ? 'Orage : en recharge.' : !abundant ? 'Orage : pas pendant l\'Obscurité.'
        : `Orage : ${storm.bolts} éclairs tombent au hasard dans ta zone d'influence pendant ${storm.durationMs / 1000} s — ${storm.dmg} dégâts chacun aux unités ennemies. Recharge : 3 min.`;
      if (shieldBtn.title !== tip) shieldBtn.title = tip;
      return;
    }
    // Étape 462 : Atlasien — le bouton « Tourelle ancienne » (jaune) : pendant l'Abondance, une fois par Abondance, centre niv. 3
    if (heroPerk({ teams: teamOfId }, myId, 'ancientTurret')) {
      const loop = started && cycleFromLocal !== null ? cyclePhaseAt(nowMs - cycleFromLocal).loop : 0;
      const used = eco?.ancientLoop === loop, abundant = isAbundance(nowMs), lowLevel = !heroLevelOk();
      shieldBtn.classList.add('is-yellow');
      shieldBtn.disabled = used || !abundant || lowLevel || !canAct();
      shieldBtn.classList.toggle('is-active', false);
      const label = used ? 'Tourelle invoquée' : 'Tourelle ancienne';
      if (shieldBtn.lastChild.textContent !== label) shieldBtn.lastChild.textContent = label;
      shieldBtn.firstChild.style.width = '0%';
      const tip = lowLevel ? `Tourelle ancienne : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : used ? 'Tourelle ancienne : déjà invoquée pendant cette Abondance.' : !abundant ? 'Tourelle ancienne : seulement pendant l\'Abondance.' : 'Tourelle ancienne : elle apparaît à l\'entrée de ton centre de commandement (une fois par Abondance).';
      if (shieldBtn.title !== tip) shieldBtn.title = tip;
      return;
    }
    // Le bouton : grisé pendant l'Obscurité ; le bouclier actif ; la recharge qui se remplit
    if (!shieldRule()) return;
    const active = Object.values(shieldState).some((s) => s.owner === myId);
    const readyAt = eco?.shieldReadyLocal ?? 0, cd = shieldRule().cooldownMs;
    const loading = !active && readyAt > nowMs;
    const dark = isDark();
    const lowLevel = !heroLevelOk();
    shieldBtn.disabled = dark || active || loading || lowLevel || !canAct();
    const tip = lowLevel ? `Bouclier : il faut un centre de commandement niv. ${HERO_ACTIVE_LEVEL - 1}.` : 'Bouclier : il encaisse 3000 dégâts sur une de tes armées ou un de tes bâtiments, dans ta zone d\'influence. Détruit, il se recharge en 3 min.';
    if (shieldBtn.title !== tip) shieldBtn.title = tip;
    shieldBtn.classList.toggle('is-active', active && !dark);
    shieldBtn.classList.toggle('is-loading', loading);
    const fill = shieldBtn.firstChild;
    const k = loading ? Math.max(0, Math.min(1, 1 - (readyAt - nowMs) / cd)) : 0;
    fill.style.width = `${(k * 100).toFixed(1)}%`;
    const label = active && !dark ? 'Bouclier actif' : 'Bouclier';
    if (shieldBtn.lastChild.textContent !== label) shieldBtn.lastChild.textContent = label;
  }

  // ----- Réparation (centre de niveau 2 ou plus) : curseur marteau, clic gauche sur un de mes éléments -----
  let repairs = {};        // clé (« center:id », « exploit:index », « army:id ») -> réparation en cours (annoncée par le serveur)
  let repairMode = false;
  // Étape 396 : le curseur de réparation prend la forme de l'icône « Réparer » (engrenage et clé : blanc, liseré sombre)
  const HAMMER = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="-40 -40 1080 1080"><g fill="#ffffff" stroke="#1d1d1d" stroke-width="55" stroke-linejoin="round" paint-order="stroke"><path d="M601.5,718.67c-7.15,25.11-8.86,49.47-.27,76.34-27.57,16.16-56.63,27.57-88.67,37.15-21.18-40.77-61.97-65.6-106.62-66.02-45.25-.42-86.7,23.59-108.89,65.65-31.05-8.17-59.96-20.5-88.91-36.37,13.88-44.27,2.4-90.48-29.12-122.41-32.07-32.49-78.22-43.89-123.53-30.37-15.97-28.75-27.44-56.88-36.81-88.53,40.72-21.31,65.82-61.93,66.12-106.74.31-45.03-23.68-86.84-65.88-108.8,8.62-31.31,20.88-61.03,36.89-88.89,45.31,14.15,91.48,1.7,123.13-30.23,31.56-31.84,42.95-78.12,29.24-122.28,28.34-15.96,56.94-27.59,88.64-36.96,21.11,40.91,62.03,65.76,106.88,66.1s86.71-23.74,108.54-65.84c30.83,8.32,59.55,20.49,88.78,36.46-13.48,45.5-2.02,91.55,30.44,123.61,31.84,31.44,78.19,43,122.39,29.16,15.9,28.94,28.04,57.88,36.6,88.75-41.37,21.64-65.52,62.5-65.84,106.77-.33,45.12,23.53,86.85,65.93,108.57-6.56,23.3-14.54,44.43-26.23,68.84l-192.02-145.47c19-104.13-59.7-199.18-164.22-201.33-104.76-2.15-187.34,90.64-172.05,195.12,15.06,102.91,119.06,169.6,220.41,137.76l145.05,109.95Z"/><path d="M893.12,930.09c-48.06,19.46-102.11,8.71-140.15-24.29-38.58-33.47-54.21-84.81-44.11-135.01l-249.82-189.41c-49.05,18.26-102.26,9.28-140.84-24.14s-55.89-84.55-43.98-134.3l74.25,63.91c28.14,24.22,69.62,21.25,92.93-6.72s18.53-68.16-9.73-92.48l-73.15-62.95c49.95-18.77,102.38-8.3,140.13,24.24,38.33,33.05,54.95,84.56,44.18,135.13l250.15,189.64c48.48-18.28,101.09-9.62,139.93,23.36,37.86,32.15,56.56,83.87,45.01,135.05l-76.62-65.47c-28.2-24.1-69.4-17.9-91.25,9.08-23.36,28.84-17.42,67.89,10.64,92.04l72.42,62.32Z"/></g></svg>')}") 13 14, crosshair`;
  function enterRepair() {
    menu.hide();
    repairMode = true;
    canvas.style.cursor = HAMMER;
    // (étape 573 : plus de texte d'aide au-dessus du panneau du bas)
    labels.refresh();
  }
  // Curseur en croix sur un élément en cours de réparation : un clic annule la réparation
  const CANCEL = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M5 5 L19 19 M19 5 L5 19" stroke="#1d1d1d" stroke-width="5" stroke-linecap="round"/><path d="M5 5 L19 19 M19 5 L5 19" stroke="#ff5a4a" stroke-width="2.6" stroke-linecap="round"/></svg>')}") 12 12, not-allowed`;
  const repairKeyOf = (m) => (m.kind === 'center' ? `center:${myId}` : m.kind === 'exploit' ? `exploit:${m.index}` : `${m.kind}:${m.id}`);
  let lastPointer = null;
  function updateRepairCursor() {
    if (!repairMode) return;
    const m = lastPointer ? mineAt(labels.targetAt(lastPointer.x, lastPointer.y)) : null;
    const c = m && repairs[repairKeyOf(m)]?.owner === myId ? CANCEL : HAMMER;
    if (canvas.style.cursor !== c) canvas.style.cursor = c;
  }
  canvas.addEventListener('pointermove', (e) => { lastPointer = { x: e.clientX, y: e.clientY }; updateRepairCursor(); });
  canvas.addEventListener('pointerleave', () => { lastPointer = null; });
  function exitRepair() {
    if (!repairMode) return;
    repairMode = false;
    canvas.style.cursor = 'default';
    toast.hidden = true;
    labels.refresh();
  }
  /** Mon élément à réparer : { key, hp, max, kind, type, level, x, z } ou null (même calcul que le serveur). */
  function repairInfo(kind, ref, nowMs = clock()) {
    if (kind === 'center') {
      const c = ref === myId ? placement.zoneOf(myId) : null;
      const hp = hpState.centers[myId];
      return c && hp !== undefined ? { key: `center:${myId}`, hp, max: centerMaxHp(eco?.ccLevel ?? 1), kind, level: eco?.ccLevel ?? 1, x: c[0], z: c[1] } : null;
    }
    if (kind === 'exploit') {
      const r = resList[ref];
      if (!r || exploited[ref] !== myId || hpState.exploits[ref] === undefined) return null;
      return { key: `exploit:${ref}`, hp: hpState.exploits[ref], max: exploitHp(r[0]) * (eco?.hpMult ?? 1), kind, type: r[0], x: r[1], z: r[2] };
    }
    if (kind === 'tower') {
      const t = towerList.find((q) => q.id === ref && q.owner === myId);
      return t && hpState.towers?.[t.id] !== undefined ? { key: `tower:${t.id}`, hp: hpState.towers[t.id], max: towerMaxHp(eco, t), kind, x: t.x, z: t.z } : null;
    }
    const a = armyList.find((q) => q.id === ref && q.owner === myId);
    const p = a ? armies.positionOf(a.id, nowMs) : null;
    return a && p ? { key: `army:${a.id}`, hp: a.hp, max: a.maxHp ?? a.hp, kind: 'army', x: p.x, z: p.z } : null;
  }
  /** Zones d'influence d'un joueur : son centre (rayon actuel) et ses tours. */
  const influenceOf = (id, nowMs = clock(), exceptTower = null) => influenceZones(id, fallen.has(id) ? null : placement.zoneOf(id), /* (étape 383 : centre détruit, plus de zone) */ liveRadius(id, nowMs), exceptTower === null ? towerList : towerList.filter((t) => t.id !== exceptTower), ecoAll[id], nowMs); // (une tour replacée regrandit)
  const inMyZone = (x, z) => inInfluence(influenceOf(myId), x, z, ZONE_RADIUS); // centre OU tour d'influence
  /** Note au survol en mode réparation : { text, ok } ou null. */
  function repairNote(kind, ref) {
    if (!repairMode || !canAct()) return null;
    const info = repairInfo(kind, ref);
    if (!info) return null;
    if (kind === 'army' && hasBanner(kindOf(armyList.find((q) => q.id === ref)))) return { text: 'Non réparable : recrute des soldats', ok: false }; // (étape 145)
    if (repairs[info.key]) return { text: repairs[info.key].owner === myId ? 'Réparation en cours · clic : annuler' : 'Réparation en cours', ok: true };
    if (kind !== 'center' && kind !== 'tower' && !inMyZone(info.x, info.z)) return { text: 'Hors de ta zone d\'influence : non réparable', ok: false };
    const missing = Math.max(0, Math.ceil(info.max - info.hp));
    if (missing <= 0) return { text: 'Intact', ok: true };
    if (Object.values(repairs).some((r) => r.owner === myId)) return { text: 'Une réparation est déjà en cours (une seule à la fois)', ok: false };
    const cost = repairCost(info.kind, { missing }).wood; // (étape 500 : en bois)
    const wood = Math.floor(liveStock().wood ?? 0);
    if (wood < 1) return { text: `Réparer : ${cost} bois · tu n'as pas de bois`, ok: false };
    return { text: `Réparer : ${cost} bois · ${fmtDuration(missing / REPAIR_SPEED)}${wood < cost ? ` (tu as ${wood} bois : réparation partielle)` : ''}`, ok: true };
  }
  // Effets des réparations en cours (chez tout le monde) : étincelles et « +10 PV » qui montent chaque seconde
  const repairFloatAt = new Map();
  function updateRepairs(dt, nowPerf, nowMs) {
    for (const key of Object.keys(repairs)) {
      const p = targetPosition(key, nowMs);
      if (!p) continue;
      const kind = key.slice(0, key.indexOf(':'));
      effects.emitRepair(`r${key}`, p[0], p[1], dt, kind === 'center' ? 4.2 : 2.6, kind === 'center' ? 6 : 2.5, kind === 'center' ? 34 : 20);
      const last = repairFloatAt.get(key) ?? 0;
      if (nowPerf - last >= 1000) {
        repairFloatAt.set(key, nowPerf);
        floatText(p[0] + (Math.random() - 0.5), p[1], kind === 'center' ? 6 : 3.5, [{ text: `+${REPAIR_SPEED} PV`, color: '#9be37f' }], true);
      }
    }
    for (const key of repairFloatAt.keys()) if (!repairs[key]) repairFloatAt.delete(key);
    // Fumée des cheminées du centre (étape 212 : à partir du niveau affiché 2, une ou plusieurs cheminées)
    for (const [id, e] of Object.entries(ecoAll)) {
      if (eliminated.has(id)) continue;
      const c = placement.zoneOf(id);
      if (!c || (!isAlly(id) && !fow.visibleAt(c[0], c[1]))) continue;
      chimneyTops(e.ccLevel ?? 1).forEach((ch, k) => { const [ox, oz] = yawed(ch); effects.emitSmoke(`s${id}:${k}`, c[0] + ox, GROUND_Y + ch.y, c[1] + oz, dt); });
    }
    // Casernes : leurs cheminées fument (étape 212 : dès le niveau 1, une à trois selon le niveau ; finies, et visibles)
    for (const t of towerList) {
      if (!isBarracks(t) || t.awaiting || buildingOf('barracks', t.id)) continue;
      const p = towers.positionOf(t.id) ?? t;
      if (!isAlly(t.owner) && !fow.visibleAt(p.x, p.z)) continue;
      const bl = barracksLevel(ecoAll[t.owner]); // (étape 334 : la caserne de niveau 1 fume légèrement)
      barracksSmoke(bl).forEach((ch, k) => { const [ox, oz] = yawed(ch); effects.emitSmoke(`bk${t.id}:${k}`, p.x + ox, GROUND_Y + ch.y, p.z + oz, dt, bl === 1 ? 1.5 : bl === 2 || bl === 4 ? 0.5 : 6, bl === 1 ? 0.5 : bl === 2 || bl === 4 ? 0.55 : 1); }); // (étape 352 : niveau 2 — la fumée de la mine de charbon ; étape 371 : niveau 4 aussi)
    }
    // Centrales nucléaires : la fumée sort de la tour de refroidissement
    for (const [index, owner] of Object.entries(exploited)) {
      const r = resList[index];
      // (étape 156 : seulement une fois bâtie — pas pendant que les ouvriers sont en route, ni pendant le chantier)
      if (!owner || hpState.exploits?.[index] === undefined || buildingOf('exploit', Number(index)) || resources.isExhausted(index)) continue; // (étape 319 : épuisée, plus de fumée)
      // (étape 216 : la tour de la nouvelle centrale ; la cheminée de la scierie fume aussi)
      // (étape 230 : la scierie ne fume plus ; étape 357 : les deux tours de la centrale importée fument, modérément)
      if (r?.[0] === 'crystal' && fow.visibleAt(r[1], r[2])) CRYSTAL_SMOKE.forEach((c, k) => effects.emitSmoke(`c${index}:${k}`, r[1] + c.x, GROUND_Y + c.y, r[2] + c.z, dt, 0.5, 0.55)); // (étape 379 : les deux cheminées de la foreuse, comme la mine de charbon)
      if (r?.[0] === 'uranium' && fow.visibleAt(r[1], r[2])) NUCLEAR_SMOKE.forEach((c, k) => effects.emitSmoke(`n${index}:${k}`, r[1] + c.x, GROUND_Y + c.y, r[2] + c.z, dt, c.rate, c.scale));
      if (r?.[0] === 'coal' && fow.visibleAt(r[1], r[2])) MINE_SMOKE.forEach((c, k) => effects.emitSmoke(`m${index}:${k}`, r[1] + c.x, GROUND_Y + c.y, r[2] + c.z, dt, 0.5, 0.55)); // (étape 332 : les 3 cheminées de la mine ; étapes 333, 335 : plus petite, moins fréquente — une bouffée toutes les 2 s)
    }
  }

  const menu = createContextMenu({ container });
  // Étape 386 : les actions de MON élément sélectionné, dans le panneau « Unité / bâtiment » (à droite) — plus au clic droit
  const pmenu = createPanelActions({ parent: infoPanel.actionsEl });
  let panelBuild = null, panelKey = null, lastPanelRefresh = 0;
  let buildMenu = null; // fonction qui reconstruit le menu ouvert quand les quantités changent (menu de vente)
  const SELL_NAMES = STOCK_NAMES; // (noms dans reglages.js)

  /** Quantités actuelles (le stock monte tant qu'une ressource est exploitée). */
  // Étape 309 : la caserne obscure n'apparaît dans le menu du centre qu'une fois un premier cristal luminescent gagné (ou si j'en ai déjà une)
  let crystalSeen = false;
  const darkUnlocked = () => {
    if (!crystalSeen && ((liveStock().crystal ?? 0) >= 1 || towerList.some((t) => t.owner === myId && isBarracks(t) && t.dark))) crystalSeen = true;
    return crystalSeen;
  };
  function liveStock(nowMs = clock()) {
    const out = {};
    const ms = eco ? productiveMs(cycleFromLocal, eco.atLocal, nowMs) : 0; // (étape 262 : rien pendant l'Obscurité)
    const full = eco ? Math.max(0, nowMs - eco.atLocal) : 0; // (étape 264 : les cristaux luminescents, même dans l'Obscurité)
    for (const k of STOCKS) out[k] = eco ? eco.stock[k] + (eco.rates[k] * (k === 'crystal' ? full : ms)) / 1000 : 0;
    return out;
  }

  /** Rayon actuel de la zone d'influence d'un joueur (il grandit tant qu'il « rejoint » une ressource). */
  function liveRadius(id, nowMs = clock()) {
    const e = ecoAll[id];
    return e ? zoneRadiusAt(e.zone, nowMs) : ZONE_BASE_RADIUS;
  }

  /** Ma zone grandit-elle vers cette ressource ? Renvoie sa progression (0 à 100) ou null. */
  /** Une jonction est-elle en cours ? (le serveur ne remet `target` à null qu'à sa prochaine action : on regarde le rayon actuel) */
  const isJoining = (z, nowMs = clock()) => !!z && z.target !== null && z.target !== undefined && zoneRadiusAt(z, nowMs) < z.target - 1e-6;
  function joinProgress(index, nowMs = clock()) {
    const z = eco?.zone;
    if (!isJoining(z, nowMs) || z.index !== index) return null;
    const span = z.target - z.from;
    return span > 0 ? Math.max(0, Math.min(100, Math.round(((zoneRadiusAt(z, nowMs) - z.from) / span) * 100))) : 100;
  }
  const joinNote = (index) => {
    const pct = joinProgress(index);
    return pct === null ? null : `jonction ${pct} %`;
  };
  const fmtDuration = (sec) => (sec < 60 ? `${Math.max(1, Math.round(sec))} s` : `${Math.floor(sec / 60)} min ${String(Math.round(sec % 60)).padStart(2, '0')} s`);

  function resourceMenu(target) {
    const rule = EXPLOIT[target.type];
    const owner = exploited[target.index];
    const have = eco?.workers ?? 0;
    const title = owner && EXPLOITED_NAME[target.type] ? EXPLOITED_NAME[target.type] : RESOURCE_INFO[target.type].name;
    if (owner && owner === myId) { // ma propre ressource exploitée : les ouvriers y restent engagés (on ne peut plus l'arrêter)
      return { title, items: [{ label: 'Exploitation en cours', detail: rule ? `${rule.workers} ouvriers engagés` : '', disabled: true, reason: "Une exploitation ne s'arrête pas : ses ouvriers y restent jusqu'à sa destruction" }] };
    }

    const exploit = { label: 'Exploiter', disabled: true, onSelect: () => { onExploit?.(target.index); playSfx(SFX_PLACE, { volume: 0.8 }); } }; // (étape 231 : le son de la pose)

    // Une ressource n'est exploitable que si au moins la moitié de sa surface est dans la zone du centre de commandement
    const centre = placement.zoneOf(myId);
    const res = resList[target.index];
    const d = centre && res ? Math.hypot(res[1] - centre[0], res[2] - centre[1]) : Infinity;
    const R = liveRadius(myId);
    const inside = inZone(d, R, ZONE_RADIUS) || (!!res && inMyZone(res[1], res[2])); // zone du centre ou d'une tour d'influence

    if (owner) exploit.reason = `Déjà exploitée par ${nameOfId[owner] ?? 'un joueur'}`;
    if (inside) {
      if (owner) { /* déjà grisée */ } else if (!rule) exploit.reason = "Indisponible pour l'instant";
      else {
        // Coût : des ouvriers (rendus à l'arrêt) et éventuellement des ressources (dépensées), ex. mine : 20 ouvriers + 200 bois
        const stock = liveStock();
        const costs = Object.entries(rule.cost ?? {});
        exploit.detail = [`${rule.workers} ouvriers`, ...costs.map(([k, q]) => `${q} ${SELL_NAMES[k]}`)].join(' · ');
        const missing = [];
        if (have < rule.workers) missing.push(`${rule.workers} ouvriers (tu en as ${have} — forme-les au centre de commandement)`);
        for (const [k, q] of costs) if (stock[k] < q) missing.push(`${q} ${SELL_NAMES[k]} (tu en as ${Math.floor(stock[k])})`);
        exploit.disabled = missing.length > 0;
        exploit.reason = `Il faut ${missing.join(' et ')}`;
      }
    } else {
      if (!owner) exploit.reason = 'Hors de ta zone d\'influence : fais évoluer ton centre de commandement (sa zone grandit à chaque niveau) ou pose une tour d\'influence';
    }
    if (res?.[0] === 'crystal' && resources.isVanishing(target.index)) { // étape 265 : il s'enfonce, il va disparaître
      exploit.disabled = true; exploit.detail = '';
      exploit.reason = 'Le gisement s\'enfonce dans la terre : il disparaît à la fin de l\'Obscurité.';
    } else if (!owner && res?.[0] === 'crystal' && resources.isEmerging(target.index)) { // étape 264 : le gisement sort encore de terre
      exploit.disabled = true;
      exploit.reason = 'Le gisement de cristaux luminescents émerge encore : patiente quelques secondes.';
    }
    if (!owner && isDark() && res?.[0] !== 'crystal') { // étape 262 : l'Obscurité — plus aucune ressource libre ne s'exploite
      exploit.disabled = true; exploit.detail = '';
      exploit.reason = 'L\'Obscurité règne : la nature est morte. Plus aucune ressource ne peut être exploitée avant le retour de l\'Abondance.';
    }
    return { title, items: [exploit] };
  }

  const PLURAL = STOCK_PLURAL;
  const unitName = (k, n) => (n > 1 ? PLURAL[k] : SELL_NAMES[k]);
  // (Étape 500 : plus de vente des ressources.)

  /** Un prix ({ wood, coal, … } × `n`) : son texte (« 100 bois · 50 charbon ») et ce qui manque pour le payer. */
  function priceInfo(cost, n = 1) {
    const stock = liveStock();
    const parts = [], missing = [];
    for (const [k, q0] of Object.entries(cost ?? {})) {
      const q = q0 * n;
      const name = k === 'workers' ? (q > 1 ? 'ouvriers' : 'ouvrier') : q > 1 ? STOCK_PLURAL_ALL[k] : SELL_NAMES[k]; // (étape 272 : « 10 cristaux luminescents »)
      parts.push(`${q} ${name}`);
      const have = k === 'workers' ? eco?.workers ?? 0 : Math.floor(stock[k] ?? 0); // (étape 344 : des ouvriers aussi)
      if (have < q) missing.push(`${q} ${name} (tu en as ${have})`);
    }
    return { text: parts.join(' · '), missing, reason: `Il faut ${missing.join(' et ')}` };
  }
  /**
   * Étape 299 : un coût en icônes — « 750 [bois] | 5 [cristaux] | 10 [ouvriers] » (HTML pour le menu : contenu fixe et nombres).
   * `extra` : d'autres besoins, comme { workers: 10 }. Ce qui manque est en rouge.
   */
  function costHtml(cost, extra = {}) {
    const stock = liveStock();
    const parts = [];
    for (const [k, q] of Object.entries({ ...(cost ?? {}), ...extra })) {
      const have = k === 'workers' ? eco?.workers ?? 0 : Math.floor(stock[k] ?? 0);
      parts.push(`<span class="ctx-cost${have < q ? ' is-short' : ''}" style="--res:${RES_COLOR[k] ?? '#fff'}">${Math.round(q)}<i class="ctx-res">${RES_SVG[k] ?? ''}</i></span>`);
    }
    return parts.join('<span class="ctx-cost-sep">|</span>');
  }
  /** Combien de fois peut-on payer ce prix avec ce qu'on a ? */
  const affordable = (cost) => Math.min(...Object.entries(cost ?? {}).map(([k, q]) => Math.floor((k === 'workers' ? eco?.workers ?? 0 : liveStock()[k] ?? 0) / q)), 1e9);
  // ----- Anti-missiles nucléaires (radar sur le toit) -----
  let antinukes = {};   // « center:id » / « tower:id » -> missiles anti-nucléaires
  const antinukesOf = (key) => antinukes[key] ?? 0;
  /**
   * Étape 442 : la case « Protection anti-foudre » d'un de mes bâtiments (centre, tour d'influence) — un clic l'installe (son coût
   * est sous la case) ; pendant l'installation, la case se remplit ; installée, elle passe au vert, un éclair blanc et « Protection
   * active » dessous. Une seule à la fois par bâtiment, rachetable une fois utilisée (ou détruite).
   */
  const BOLT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2 5 13.5h6L9.5 22 19 9.8h-6.2z" fill="#fff"/></svg>';
  function shieldItem(target) {
    const key = target.kind === 'center' ? `center:${myId}` : `tower:${target.id}`;
    const hint = `Une foudre radioactive jetée sur ce bâtiment est rejetée, sans dégâts. Installation : ${fmtDuration(buildMs('antinuke') / 1000)}. Une fois utilisée, elle se rachète au même prix.`;
    if (antinukesOf(key) > 0) return { key: 'anti', label: 'Protection anti-foudre', done: true, icon: BOLT_SVG, image: null, detail: 'Protection active', hint, disabled: true, reason: 'Ce bâtiment est protégé (une protection à la fois)' };
    const bd = buildList.find((b) => b.kind === 'antinuke' && b.ref === key);
    if (bd) return { key: 'anti', label: 'Protection anti-foudre', detailHtml: costHtml(ANTINUKE_COST), progress: Math.max(0, Math.min(1, (clock() - bd.from) / Math.max(1, bd.until - bd.from))), time: leftText(bd), hint, disabled: true, reason: 'Installation en cours' };
    const pr = priceInfo(ANTINUKE_COST);
    return { key: 'anti', label: 'Protection anti-foudre', detailHtml: costHtml(ANTINUKE_COST), hint, disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => onAddAntinukes?.(target, 1) };
  }
  /** Sous-menu « Protection anti-foudre » d'un de mes bâtiments (étape 221) : UNE seule à la fois, rachetable si elle est utilisée ou détruite. (Étape 442 : plus utilisé — shieldItem.) */
  function antinukeMenu(target, back) {
    const key = target.kind === 'center' ? `center:${myId}` : `tower:${target.id}`;
    const cost = Object.entries(ANTINUKE_COST);
    const price = cost.map(([k, q]) => `${q} ${SELL_NAMES[k] ?? k}`).join(' · ');
    return () => {
      const has = antinukesOf(key) > 0;
      const bd = buildList.find((b) => b.kind === 'antinuke' && b.ref === key); // en cours d'installation (étape 108)
      if (bd && !has) return { title: 'Protection anti-foudre — installation', items: [
        { key: 'anti', label: 'Installation en cours', detail: leftText(bd), disabled: true, reason: 'La protection sera active à la fin de son installation' },
        { label: '‹ Retour', keepOpen: true, onSelect: back }] };
      const stock = liveStock();
      const missing = cost.filter(([k, q]) => (stock[k] ?? 0) < q);
      return {
        title: `Protection anti-foudre — ${has ? 'installée' : 'aucune'}`,
        items: [
          {
            key: 'anti', label: has ? 'Protection anti-foudre installée' : 'Installer la protection anti-foudre', detail: has ? '✓' : price, keepOpen: true,
            hint: `Une foudre radioactive jetée dans la zone d'influence de ce bâtiment se dissipe, sans dégâts (une bulle au-dessus du bâtiment montre qu'il est protégé). Installation : ${fmtDuration(buildMs('antinuke') / 1000)}. Une seule protection par bâtiment : une fois utilisée (ou détruite), elle peut être rachetée au même prix.`,
            disabled: has || missing.length > 0,
            reason: has ? 'Ce bâtiment a déjà sa protection (une seule à la fois)' : `Il faut ${price}`,
            onSelect: () => onAddAntinukes?.(target, 1),
          },
          { label: '‹ Retour', keepOpen: true, onSelect: back },
        ],
      };
    };
  }
  // Pastilles au-dessus des éléments : charge des mines, minuteurs (sabotage, tour replacée)
  const cannonLayer = document.createElement('div');
  cannonLayer.className = 'army-badges';
  container.append(cannonLayer);
  const cannonBadges = new Map(); // clé -> élément
  const _cb = new THREE.Vector3();
  let radarShown = new Set();      // bâtiments dont le radar anti-missile est affiché
  // Étape 442 : l'aura des protections anti-foudre — de légers arcs verts autour du bâtiment
  const aura = createElectrocution({ scene, camera, groundY: GROUND_Y, colors: ['#d9ffb0', '#9dff3c', '#ffffff', '#b6ff5a'], lightMax: 5 });
  const shieldAura = createShieldAura({ scene, camera, groundY: GROUND_Y }); // (étape 443 : le tourbillon d'éclairs, très discret)
  /** Le bâtiment d'une protection (« center:id » / « tower:id ») : { x, z, r, h, owner } ou null. */
  function shieldSpot(key) {
    const i = key.indexOf(':'), kind = key.slice(0, i), ref = key.slice(i + 1);
    if (kind === 'center') {
      const c = placement.zoneOf(ref);
      if (!c || eliminated.has(ref)) return null;
      const lv = ecoAll[ref]?.ccLevel ?? 1;
      return { x: c[0], z: c[1], r: centerFootprint(lv) * 0.95, h: centerHeight(lv) * 0.8, owner: ref };
    }
    const t = towerList.find((q) => q.id === Number(ref));
    return t ? { x: t.x, z: t.z, r: TOWER_RADIUS * 0.8, h: TOWER_HEIGHT * 0.85, owner: t.owner } : null;
  }
  function updateTurrets(nowPerf) {
    const w = container.clientWidth, h = container.clientHeight;
    const seen = new Set();
    // Anti-missile nucléaire : un radar 3D sur le toit du bâtiment équipé (visible par tous : ça dissuade)
    const radarNow = new Set();
    const tSec = nowPerf / 1000;
    const auraList = [];
    for (const [key, n] of Object.entries(antinukes)) {
      if (!(n > 0)) continue;
      const i = key.indexOf(':'), kind = key.slice(0, i), ref = key.slice(i + 1);
      // (étape 442 : plus d'icône ; étape 443 : de tout petits éclairs tournoient autour du bâtiment protégé — shield-aura.js)
      const spot = shieldSpot(key);
      if (!spot || (!isAlly(spot.owner) && !fow.visibleAt(spot.x, spot.z))) continue;
      auraList.push({ key, ...spot });
    }
    shieldAura.sync(auraList, tSec);
    for (const key of radarShown) {
      if (radarNow.has(key)) continue; // utilisé ou détruit : on retire le radar
      const i = key.indexOf(':'), kind = key.slice(0, i), ref = key.slice(i + 1);
      if (kind === 'center') placement.setCenterAntinuke(ref, false); else towers.setAntinuke(Number(ref), false);
    }
    radarShown = radarNow;
    // (Étape 98 : plus de pastille de charge sur les mines : 500 dégâts pour toutes)
    // Minuteurs : exploitations sabotées (panneau attention, de 30 s à 0) et tours replacées (leur zone regrandit en 1 min)
    const nowMs = clock();
    const timer = (key, x, y, z, left, total, warn, color, icon = null) => { // icon : emoji (texte fixe)
      seen.add(key);
      let el = cannonBadges.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = `dn-timer${warn ? ' is-warn' : ''}`;
        el.innerHTML = `${warn ? '<b>⚠</b>' : '<b class="dn-timer-icon"></b>'}<i><s></s></i><span></span>`;
        cannonLayer.append(el); cannonBadges.set(key, el);
      }
      const ic = el.querySelector('.dn-timer-icon');
      if (ic && ic.textContent !== (icon ?? '')) ic.textContent = icon ?? '';
      if (color) el.style.setProperty('--player', color);
      el.querySelector('s').style.width = `${(Math.max(0, Math.min(1, left / total)) * 100).toFixed(1)}%`;
      const txt = fmtLeft(left);
      const sp = el.querySelector('span');
      if (sp.textContent !== txt) sp.textContent = txt;
      _cb.set(x, GROUND_Y + y, z).project(camera);
      el.style.transform = `translate(${((_cb.x + 1) / 2) * w}px, ${((1 - _cb.y) / 2) * h}px) translate(-50%, -50%)`;
    };
    // Étape 381 : exploitations en cours de détournement — le minuteur (20 s → 0), à la couleur du joueur qui les détourne
    for (const [index, [by, since, until]] of Object.entries(captures)) {
      const r = resList[index];
      if (!r || exploited[index] === undefined) continue;
      timer(`cap:${index}`, r[1], (RESOURCE_INFO[r[0]]?.height ?? 3) + 2.2, r[2], Math.max(0, until - nowMs), Math.max(1, until - since), false, colorFor(spawnOf[by]), '🏴');
    }
    for (const [index, until] of Object.entries(sabotaged)) {
      const r = resList[index];
      if (!r || until <= nowMs || exploited[index] === undefined) continue;
      timer(`sab:${index}`, r[1], r[2] === undefined ? 0 : (RESOURCE_INFO[r[0]]?.height ?? 3) + 1.2, r[2], until - nowMs, SABOTAGE_MS, true, null);
    }
    // Étape 236 : mines d'exploration qui s'enterrent — un minuteur au-dessus d'elles (les miennes)
    for (const a of armyList) {
      if (a.owner !== myId || !a.buryUntil || nowMs >= a.buryUntil) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (p) timer(`bury:${a.id}`, p.x, 3.2, p.z, a.buryUntil - nowMs, Math.max(1, a.buryUntil - (a.buryFrom ?? a.buryUntil - 5000)), false, colorFor(spawnOf[myId]), '🕳️');
    }
    // Constructions (étape 106) : chantiers (exploitations, tours), amélioration du centre et armées (au-dessus du centre)
    for (const bd of buildList) {
      const col = colorFor(spawnOf[bd.owner]), total = Math.max(1, bd.until - bd.from), left = bd.until - nowMs;
      if (nowMs < bd.from) continue; // (armée en file d'attente)
      if (bd.kind === 'exploit') { const r = resList[bd.ref]; if (r) timer(`b:${bd.id}`, r[1], 6.2, r[2], left, total, false, col, '🏗️'); }
      else if (bd.kind === 'tower' || bd.kind === 'barracks') { const t = towerList.find((q) => q.id === bd.ref); if (t) timer(`b:${bd.id}`, t.x, bd.kind === 'barracks' ? 5.4 : 6.2, t.z, left, total, false, col, '🏗️'); }
      else if (bd.owner === myId && bd.kind === 'upgrade' && CENTER_LEVEL_UP[bd.ref]) { // (les armées : dans le panneau « Armée »)
        const c = placement.zoneOf(myId);
        if (c) timer(`b:${bd.kind}`, c[0], centerHeight(eco?.ccLevel ?? 1) + 2.5, c[1], left, total, false, col, '⬆️');
      } else if (bd.owner === myId && bd.kind === 'nuke') { // foudre radioactive en préparation (étape 221), au-dessus du géant
        const p = armies.positionOf(bd.ref, nowMs);
        if (p) timer('b:nuke', p.x, 14, p.z, left, total, false, col, '⚡');
      } else if (bd.owner === myId && bd.kind === 'antinuke') { // anti-missile en installation
        const [k, id] = String(bd.ref).split(':');
        const p = k === 'center' ? placement.zoneOf(myId) : (() => { const t = towerList.find((q) => String(q.id) === id); return t && [t.x, t.z]; })();
        if (p) timer(`b:${bd.id}`, p[0], (k === 'center' ? centerHeight(eco?.ccLevel ?? 1) : TOWER_HEIGHT) + (k === 'center' ? 4.5 : 3.2), p[1], left, total, false, col, '🛡️');
      } else if (bd.owner === myId && bd.kind === 'mine') { // mine pas encore armée
        const m = mineList.find((q) => q.id === bd.ref);
        if (m) timer(`b:${bd.id}`, m.x, 2.2, m.z, left, total, false, col, '💣');
      }
    }
    for (const [key, el] of cannonBadges) if (!seen.has(key)) { el.remove(); cannonBadges.delete(key); }
  }

  /**
   * Étape 544 : les statistiques d'une unité à produire (au survol de sa miniature) — ses PV et ses dégâts (rien s'il n'en fait pas).
   * one : un seul soldat (« +1 »).
   */
  function unitStats(kind, dark = false, one = false) {
    const type = ARMY_TYPES[kind] ?? {}, dk = dark ? DARK_ARMY : null;
    const men = type.hp ? 1 : one ? 1 : ARMY_MEN;
    const hp = Math.round((kind === 'turret' ? turretMaxHp(eco) : type.hp ?? men * unitHp(kind)) * (dk?.hp ?? 1));
    const dmg = damageOf({ kind, men, level: 1, ...(dark && { dark: true }) }, eco);
    return [`${hp} PV`, ...(dmg > 0 ? [`Dégâts : ${fmtDamage(dmg)}`] : [])];
  }
  /** Menu du centre de commandement — et, depuis l'étape 120, d'une tour d'influence (`tower` : { kind: 'tower', id }). */
  function centerMenu(x, y, tower = null) {
    const open = (build) => { panelBuild = build; pmenu.update(build()); };
    // (étape 501 : les ouvriers se forment de nouveau ici — une case « +1 ouvrier », comme « +1 guerrier » à la caserne)
    const main = () => {
      const owned = armyList.filter((a) => a.owner === myId).length;
      const level = eco?.ccLevel ?? 1;
      // Ordre (étape 93) : chaque ligne précédée de son pictogramme (étape 299 : SVG, menu-icons.js) ; l'amélioration du centre toujours en dernier
      // Étape 388 : en MINIATURES dans le panneau — l'image de ce qu'on construit (sinon le pictogramme), « n/max » en surimpression,
      // le coût en dessous ; le libellé et la description au survol
      const bl = barracksLevel(eco); // (étape 408 : la caserne du niveau actuel du centre)
      const TILE_IMG = { barracks: `barracks-${bl}`, darkBarracks: `barracks-dark-${bl}`, messenger: 'messenger', tower: 'tower', upgrade: `center-${Math.min(4, level)}`, workers: 'workers' };
      // Étape 409 : au survol, l'ESSENTIEL — la fonction principale et le nombre maximum (le reste, le joueur le découvre)
      const SHORT = {
        barracks: `Produit tes armées. ${BARRACKS_MAX} au plus.`,
        darkBarracks: `Produit des armées obscures, plus puissantes. ${DARK_ARMY.barracksMax} au plus.`,
        messenger: 'Permet de créer des alliances. 1 en jeu au plus.',
        tower: `Étend ta zone d'influence de ${towerRange(eco)} m. Sans limite.`,
        repair: `Répare tes bâtiments et tes armées dans ta zone : ${REPAIR_WOOD_PER_HP} bois par PV.`,
        upgrade: 'Fait évoluer ton centre au niveau suivant.',
        workers: `Forme 1 ouvrier (${fmtDuration(buildMs('worker') / 1000)}). Prêts, ils attendent au centre jusqu'à ce qu'une construction les demande.`,
        shield: 'Protège ce bâtiment de la foudre radioactive.',
      };
      // Étape 544 : au survol d'une miniature — son temps de production et ses statistiques (PV, dégâts)
      const TIME_KEY = { workers: 'worker', messenger: 'army:messenger', barracks: 'barracks', darkBarracks: 'barracks', tower: 'tower', shield: 'antinuke' };
      const STATS = {
        messenger: () => unitStats('messenger'),
        barracks: () => [`${barracksMaxHp(eco)} PV`], darkBarracks: () => [`${barracksMaxHp(eco)} PV`],
        tower: () => [`${towerMaxHp(eco)} PV`],
      };
      const ic = (icon, item) => {
        const n = /\((\d+\/\d+|\d+)\)/.exec(item.label ?? '')?.[1] ?? '';
        const tk = TIME_KEY[icon];
        return { ...item, icon: item.icon ?? MENU_ICONS[icon], image: TILE_IMG[icon], count: item.count || n, hint: SHORT[icon] ?? item.hint, // (étape 442 : une icône propre à l'état — l'éclair de la protection active)
          ...(tk && { tipTime: fmtLeft(buildMs(tk)) }), ...(STATS[icon] && { tipStats: STATS[icon]() }), ...(item.tipTime && { tipTime: item.tipTime }), ...(item.tipStats && { tipStats: item.tipStats }) };
      };
      // Étape 515 : en ONGLETS, une seule ligne de miniatures chacun — « Unités » (ouvrier, messager), « Bâtiments » (casernes,
      // tour d'influence, protection), « Évolution » (étape 526 : le centre) ; « Réparer » n'est pas un onglet : un bouton direct, à côté
      const U = (it) => ({ ...it, tab: 'units' }), B = (it) => ({ ...it, tab: 'buildings' });
      const items = [
        ...(fallen.has(myId) ? [] : [U(ic('workers', workersItem()))]), // étape 501 : les ouvriers se forment au centre
        U(ic('messenger', messengerItem())), // étape 285 : le messager
        B(ic('barracks', barracksItem())), // étape 133 : les armées se construisent dans les casernes
        ...(darkUnlocked() ? [B(ic('darkBarracks', barracksItem(true)))] : []), // étape 272 : la caserne obscure (étape 309 : seulement après un premier cristal luminescent)
      ];
      if (level >= TOWER_LEVEL) items.push(B(ic('tower', towerItem())));                     // tours d'influence
      // (étape 234 : plus de pose de mine depuis le centre : les mines d'exploration se construisent à la caserne)
      const here = tower ?? { kind: 'center' }; // (l'anti-missile : celui du bâtiment cliqué)
      if (hasUpgrade(eco, 'antinuke') && level >= 5) items.push(B(ic('shield', shieldItem(here)))); // (étape 442 : directe — son coût dessous, pas de sous-menu)
      if (antinukesOf(tower ? `tower:${tower.id}` : `center:${myId}`) > 0) items.unshift({ key: 'detector', chip: '📡 Détecteur', hint: 'Révèle les mines ennemies enterrées et les unités rendues invisibles dans sa zone.' }); // (étape 481 : protégé par l'anti-foudre — un détecteur)
      const up = fallen.has(myId) ? null : ccUpItem(level); // (étape 448 : pas d'évolution sans centre)
      if (up) items.push({ ...ic('upgrade', up), tab: 'evolution' });                        // (étape 526 : l'évolution du centre, son propre onglet — rien au niveau max)
      if (tower && fallen.has(myId)) items.unshift(B(rebuildItem())); // (étape 448 : reconstruire son centre, en premier)
      const tabs = [{ key: 'units', label: 'Unités' }, { key: 'buildings', label: 'Bâtiments' }];
      if (up) tabs.push({ key: 'evolution', label: 'Évolution' }); // (étape 526)
      if (level >= 2) tabs.push({ key: 'repair', icon: MENU_ICONS.repair, title: `Réparer : ${REPAIR_WOOD_PER_HP} bois = 1 PV`, onSelect: enterRepair }); // (un bouton, pas un onglet — étape 516 : au survol, seulement son prix)
      // (une tour d'influence : le même menu que le centre — étape 141 ; étape 388 : le nom est déjà à gauche, dans le panneau)
      return { title: '', items, layout: 'tiles', tabs, defaultTab: fallen.has(myId) && tower ? 'buildings' : 'units', oneRow: true };
    };
    /** Étape 501 : « +1 ouvrier » — formé au centre, un par un ; prêts, ils y attendent (la pastille au-dessus du centre). */
    const workersItem = () => {
      const order = buildList.find((b) => b.owner === myId && b.kind === 'workers') ?? null;
      const ready = eco?.workers ?? 0;
      const nowMs = clock();
      const cost = { wood: WORKER_PRICE };
      const pr = priceInfo(cost);
      return {
        key: 'workers', label: '+1 ouvrier', overlay: '+1',
        count: order ? `${order.count} en cours` : '', time: order ? leftText(order) : '', // (étape 538 : plus de « prêts N »)
        progress: order ? Math.max(0, Math.min(1, (nowMs - order.from) / Math.max(1, order.until - order.from))) : undefined,
        detailHtml: costHtml(cost),
        disabled: pr.missing.length > 0, reason: pr.reason, keepOpen: true,
        onSelect: () => { onBuyWorker?.(1); playSfx(SFX_BUY, { volume: 0.7 }); },
      };
    };
    /** Étape 448 : « Centre de commandement » — le reconstruire (niveau 0), n'importe où sur la carte, depuis une tour. */
    const rebuildItem = () => {
      const making = buildList.find((b) => b.owner === myId && b.kind === 'center');
      const hint = 'Reconstruit ton centre de commandement (niveau 0), où tu veux sur la carte.';
      const tipX = { tipTime: fmtLeft(buildMs('center')), tipStats: [`${centerMaxHp(1)} PV`] }; // (étape 544)
      if (making) return { ...tipX, key: 'rebuild', label: 'Centre de commandement', image: 'center-0', icon: MENU_ICONS.upgrade, detailHtml: costHtml(CENTER_REBUILD_COST), time: leftText(making), progress: Math.max(0, Math.min(1, (clock() - making.from) / Math.max(1, making.until - making.from))), hint, disabled: true, reason: 'Chantier en cours' };
      const pr = priceInfo(CENTER_REBUILD_COST);
      return { ...tipX, key: 'rebuild', label: 'Centre de commandement', image: 'center-0', icon: MENU_ICONS.upgrade, detailHtml: costHtml(CENTER_REBUILD_COST), hint, disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => enterTowerMode('center') };
    };
    /** Étape 285 : « Messager (n/1) » — un seul à la fois ; détruit, il se reconstruit ici (120 bois). */
    const messengerItem = () => {
      const at = ARMY_TYPES.messenger;
      const owned = armyList.filter((a) => a.owner === myId && isMessenger(a)).length;
      const making = buildList.find((b) => b.owner === myId && b.kind === 'army' && b.ref === 'messenger');
      const label = `Messager (${owned + (making ? 1 : 0)}/1)`;
      const hint = `${at.desc} Production : ${fmtDuration(buildMs('army:messenger') / 1000)}.`;
      if (making) return { key: 'messenger', label, detail: leftText(making), time: leftText(making), progress: Math.max(0, Math.min(1, (clock() - making.from) / Math.max(1, making.until - making.from))), hint, disabled: true, reason: 'Ton messager est en route : il apparaît près du centre' };
      if (owned) return { key: 'messenger', label, detail: 'en jeu', hint, disabled: true, reason: 'Un seul à la fois : il faut qu\'il soit détruit pour en reconstruire un' };
      const pr = priceInfo(at.cost);
      return { key: 'messenger', label, detailHtml: costHtml(at.cost), hint, disabled: pr.missing.length > 0, reason: pr.reason, keepOpen: true, onSelect: () => onBuildArmy?.('messenger') };
    };
    /** « Améliorer ⭐… » : le niveau suivant du centre (son coût, sa description au survol), ou null au niveau maximum. */
    const ccUpItem = (level) => {
      const id = Object.keys(CENTER_LEVEL_UP).find((k) => UPGRADES[k].fromLevel === level);
      if (!id) return null; // niveau maximum : pas de ligne
      const u = UPGRADES[id];
      const pending = buildingOf('upgrade', id, myId);
      const tipX = { tipTime: fmtLeft(buildMs(`upgrade:${id}`)), tipStats: [`${centerMaxHp(level + 1)} PV`] }; // (étape 544)
      if (pending) return { ...tipX, key: `up-${id}`, label: `Évolution ${ccStars(level + 1)} en cours`, detail: leftText(pending), time: leftText(pending), progress: Math.max(0, Math.min(1, (clock() - pending.from) / Math.max(1, pending.until - pending.from))), hint: u.desc, disabled: true, reason: 'Le centre garde ses fonctions actuelles jusqu\'à la fin' };
      const pr = priceInfo(u.cost);
      return { ...tipX, key: `up-${id}`, label: `Évoluer ${ccStars(level + 1)}`, detailHtml: costHtml(u.cost), hint: `${u.desc ?? ''} Production : ${fmtDuration(buildMs(`upgrade:${id}`) / 1000)}.`.trim(), disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => onUpgrade?.(id) };
    };
    /** « Poser une mine (n/10) » : on choisit ensuite où la poser (le curseur devient une zone pointillée qui tourne). */
    const mineItem = () => {
      const n = mineList.filter((m) => m.owner === myId).length;
      const label = `Poser une mine (${n}/${MINE_MAX})`;
      const hint = `Une mine invisible pour tes adversaires, n'importe où dans ta zone d'influence, sur un endroit libre. Une armée ennemie qui entre dans sa zone (${MINE_RANGE} m) la fait exploser : ${MINE_DAMAGE} dégâts à chaque armée ennemie dans la zone. ${MINE_HP} PV : les détecteurs adverses (protection anti-foudre, tourelle mécanique) peuvent la révéler et la détruire.`;
      if (n >= MINE_MAX) return { key: 'mine', label, detail: 'max atteint', hint, disabled: true, reason: `Tu as déjà ${MINE_MAX} mines posées` };
      const pr = priceInfo(MINE_COST); // 250 bois + 100 pétrole
      return { key: 'mine', label, detail: pr.text, hint, disabled: pr.missing.length > 0, reason: pr.reason, onSelect: enterMineMode };
    };
    /** « Construire une tour d'influence » : on choisit ensuite où la poser sur la carte (étape 120 : prix fixe, sans limite). */
    const towerItem = () => {
      const built = towerList.filter((t) => t.owner === myId && !isBarracks(t)).length; // (sans les casernes)
      const cost = towerCost(built);
      const label = `Construire tour d'influence${built ? ` (${built})` : ''}`; // (étape 299 : sans déterminant)
      const hint = `Une tour de ${towerMaxHp(eco)} PV avec sa propre zone d'influence (${towerRange(eco)} m) : tu peux y exploiter et réparer comme autour du centre, et elle a le même menu que lui. Elle se pose dans ta zone d'influence (centre ou autre tour), jamais dans celle d'un autre joueur, et ne se déplace plus une fois posée. Autant que tu veux, prix fixe. ${TOWER_WORKERS} ouvriers partent du centre en convoi : le chantier commence à leur arrivée (si le convoi est détruit, la tour est perdue).`;
      if (!cost) return { key: 'tower', label, detail: 'max atteint', hint, disabled: true, reason: 'Plus de tour possible' };
      const stock = liveStock();
      const missing = [];
      for (const [k, q] of Object.entries(cost)) {
        const have = Math.floor(stock[k] ?? 0);
        if (have < q) missing.push(`${q} ${SELL_NAMES[k]} (tu en as ${have})`);
      }
      // (étape 146 : + 15 ouvriers, qui partent du centre en convoi ; le chantier commence à leur arrivée)
      const w = eco?.workers ?? 0;
      if (w < TOWER_WORKERS) missing.push(`${TOWER_WORKERS} ouvriers (tu en as ${w} — forme-les au centre de commandement)`);
      return { key: 'tower', label, detailHtml: costHtml(cost, { workers: TOWER_WORKERS }), hint, disabled: missing.length > 0, reason: `Il faut ${missing.join(' et ')}`, onSelect: () => enterTowerMode() };
    };
    /** « Construire une caserne (n/5) » (étape 133) : on choisit ensuite où la poser, comme une tour d'influence. */
    const barracksItem = (dark = false) => { // (étape 272 : dark — la caserne obscure, comptée à part, + des cristaux)
      const n = towerList.filter((t) => t.owner === myId && isBarracks(t) && !!t.dark === dark).length;
      const label = dark ? `Construire caserne obscure (${n}/${DARK_ARMY.barracksMax})` : `Construire caserne (${n}/${BARRACKS_MAX})`; // (étape 299 : sans déterminant)
      if (dark) {
        const cost = darkBarracksCost(n); // (étape 276 : une seule, 750 bois et 5 cristaux)
        const hint = `La caserne obscure produit les mêmes armées que la caserne, en version obscure (autant que d'armées classiques : 2 de chaque type, 1 géant, 5 mines ; le même prix + des cristaux — 1 par armée, 10 pour la tourelle, 20 pour le géant —, + ${DARK_ARMY.soldierCrystals} par soldat) : PV × ${String(DARK_ARMY.hp).replace('.', ',')}, dégâts × ${String(DARK_ARMY.damage).replace('.', ',')}, vitesse × ${String(DARK_ARMY.speed).replace('.', ',')}, insensibles aux météorites et au tonnerre du chaos, et leur vision n'est pas réduite par l'éclipse. Elle se pose et évolue comme une caserne.`;
        if (!cost) return { key: 'barracks-dark', label, detail: 'max atteint', hint, disabled: true, reason: `Tu as déjà ${DARK_ARMY.barracksMax} casernes obscures` }; // (étape 374 : deux au plus)
        const pr = priceInfo(cost);
        const w = eco?.workers ?? 0, nW = barracksWorkers(n);
        if (w < nW) pr.missing.push(`${nW} ouvriers (tu en as ${w} — forme-les au centre de commandement)`);
        return { key: 'barracks-dark', label, detailHtml: costHtml(cost, { workers: nW }), hint, disabled: pr.missing.length > 0, reason: `Il faut ${pr.missing.join(' et ')}`, onSelect: () => enterTowerMode('darkBarracks') };
      }
      const hint = `Les armées se construisent dans les casernes et apparaissent autour d'elles. Une caserne suit l'évolution de ton centre de commandement : aujourd'hui ${barracksMaxHp(eco)} PV (ils grandissent à chaque évolution) et une zone d'influence de ${barracksRange(eco)} m. Elle se pose dans ta zone d'influence, jamais dans celle d'un autre joueur. Construction : ${fmtDuration(buildMs('barracks') / 1000)}. ${BARRACKS_MAX} au plus, de plus en plus chères (${BARRACKS_COSTS.join(', ')} bois). ${barracksWorkers(n)} ouvriers partent du centre en convoi : le chantier commence à leur arrivée (si le convoi est détruit, la caserne est perdue).`;
      const cost = barracksCost(n);
      if (!cost) return { key: 'barracks', label, detail: 'max atteint', hint, disabled: true, reason: `Tu as déjà ${BARRACKS_MAX} casernes` };
      const pr = priceInfo(cost);
      const w = eco?.workers ?? 0; // (étape 146 : + 10 ouvriers, en convoi depuis le centre)
      const nW = barracksWorkers(n);
      if (w < nW) pr.missing.push(`${nW} ouvriers (tu en as ${w} — forme-les au centre de commandement)`);
      return { key: 'barracks', label, detailHtml: costHtml(cost, { workers: nW }), hint, disabled: pr.missing.length > 0, reason: `Il faut ${pr.missing.join(' et ')}`, onSelect: () => enterTowerMode('barracks') };
    };
    panelBuild = main; // (étape 386 : dans le panneau « Unité / bâtiment », plus au clic droit)
    pmenu.show(main());
  }

  /**
   * Menu d'une de MES casernes (étape 133) : construire une armée (une ligne par type ; ceux que le niveau du centre ne
   * débloque pas encore sont grisés). Elle apparaît autour de la caserne ; une file d'attente par caserne.
   */
  /** Étape 162 : cette caserne peut-elle marcher ? (la mienne, finie, centre au dernier niveau) */
  const canWalk = (t) => !!t && t.owner === myId && !t.awaiting && !t.buildUntil && !buildingOf('barracks', t.id) && (eco?.ccLevel ?? 1) >= BARRACKS_MOVE_LEVEL;
  function barracksMenu(x, y, id) {
    const qtyOf = {}; // quantité de soldats choisie, par type
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const scaled = (cost, n) => Object.fromEntries(Object.entries(cost ?? {}).map(([k, q]) => [k, q * n]));
    const main = () => {
      const t = towerList.find((q) => q.id === id);
      if (!t) return { title: 'Caserne', items: [{ key: 'gone', label: 'Caserne détruite', disabled: true }] };
      const dark = !!t.dark; // (étape 272 : la caserne obscure — les armées obscures, + des cristaux)
      const BN = dark ? 'Caserne obscure' : 'Caserne';
      const nowMs = clock();
      const site = buildingOf('barracks', id, myId);
      if (site || t.awaiting) return { title: BN, items: [{ key: 'site', label: `${BN} en construction`, detail: site ? leftText(site) : 'ouvriers en route', progress: site ? clamp01((nowMs - site.from) / Math.max(1, site.until - site.from)) : undefined, disabled: true, reason: 'Elle produira à la fin du chantier' }] };
      const items = [];
      // Étape 397 : par type d'unité, sa miniature et deux boutons — « Nouvelle armée » et « +1 guerrier » (un par un) ; CETTE
      // caserne produit ce qu'on lui commande (une file par type ; des types différents avancent ensemble — étape 386)
      const ONE = { infantry: 'guerrier', archer: 'canonnier', saboteur: 'pilleur' };
      const sep = '<span class="ctx-cost-sep">|</span>';
      const lvNow = eco?.ccLevel ?? 1;
      const tabBusy = new Set();
      // Étape 404 : par type d'unité, DEUX miniatures — l'armée (clic : une nouvelle armée) et, s'il a des soldats, la même avec
      // « +1 » (un soldat de plus) ; chacune son coût en dessous. Rangées par ONGLET : le niveau du centre qui les débloque.
      // (étape 514 : sans les unités hors d'atteinte du centre — la tourelle ancienne, invoquée : minLevel 99 — sinon un onglet « 98 »)
      const buildable = (q) => !q.convoy && !q.center && (q.minLevel ?? 1) <= Math.max(...Object.values(CENTER_LEVEL_UP));
      for (const [kind, at] of Object.entries(ARMY_TYPES).filter(([, q]) => buildable(q))) {
        const lv = at.minLevel ?? 1, tab = String(lv);
        const name = armyTypeName(kind, dark);
        // (étape 409 : l'essentiel — sa fonction, le nombre maximum)
        const UNIT_SHORT = { infantry: 'Combat au corps à corps.', archer: 'Tire à distance.', saboteur: 'Très rapides ; détournent les exploitations ennemies.', turret: 'Canon lourd à longue portée.', troll: 'Ses radiations blessent les armées ennemies autour de lui.', mine: 'Éclaireur rapide ; peut s\'enterrer en mine explosive.' };
        const hint = `${UNIT_SHORT[kind] ?? ''}${dark ? ' Version obscure, plus puissante.' : ''} ${dark ? darkArmyMax(kind) : armyMax(kind)} au plus.`;
        const image = `${kind}${dark ? '-dark' : ''}`;
        const unit0 = recruitPrice(kind);
        if (!armyTypeOffered(eco, kind)) {
          const reason = `Il faut d'abord faire évoluer ton centre de commandement (${ccStars(lv)})`;
          items.push({ key: `army-${kind}`, tab, image, label: `${name} — nouvelle armée`, hint, detail: `centre ${ccStars(lv)}`, disabled: true, reason });
          if (unit0) items.push({ key: `one-${kind}`, tab, image, overlay: '+1', label: `+1 ${ONE[kind] ?? 'soldat'}`, hint, detail: '', disabled: true, reason });
          continue;
        }
        // L'armée (sa file dans cette caserne : la 1re avance, les suivantes attendent)
        const jobs = buildList.filter((b) => b.owner === myId && b.kind === 'army' && b.ref === kind && b.at === id).sort((p, q) => p.from - q.from);
        const cur = jobs.find((b) => nowMs >= b.from) ?? null;
        if (jobs.length) tabBusy.add(tab);
        const owned = armyList.filter((a) => a.owner === myId && kindOf(a) === kind && !!a.dark === dark).length + buildList.filter((b) => b.owner === myId && b.kind === 'army' && b.ref === kind && !!b.dark === dark).length
          + (kind === 'mine' ? mineList.filter((m) => m.owner === myId && !!m.dark === dark).length : 0);
        const max = dark ? darkArmyMax(kind) : armyMax(kind);
        const price = owned >= max ? null : withCrystals(armyPrice(kind, owned), dark ? darkArmyCrystals(kind) : 0);
        const army = { key: `army-${kind}`, tab, image, tipTime: fmtLeft(buildMs(`army:${kind}`)), tipStats: unitStats(kind, dark), label: `${name} — nouvelle armée`, count: `${owned}/${max}`, time: cur ? fmtLeft(cur.until - nowMs) : '',
          progress: cur ? clamp01((nowMs - cur.from) / Math.max(1, cur.until - cur.from)) : undefined,
          hint }; // (étape 409 : court)
        if (price === null) Object.assign(army, { detail: 'max atteint', disabled: true, reason: max === 1 ? 'Un seul à la fois : il faut qu\'il soit détruit pour en reconstruire un' : `Tu as déjà ${max} armées de ce type (en jeu ou en production)` });
        else { const pr = priceInfo(price); Object.assign(army, { detailHtml: costHtml(price), disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => onBuildArmy?.(kind, id) }); }
        items.push(army);
        // +1 soldat (un par un) : il attend dans cette caserne ; une armée de ce type le récupère dans sa zone
        if (!unit0) continue;
        const unit = withCrystals(unit0, dark ? DARK_ARMY.soldierCrystals : 0);
        const order = buildList.find((b) => b.owner === myId && b.kind === 'train' && b.at === id && b.armyKind === kind) ?? null;
        if (order) tabBusy.add(tab);
        const pr = priceInfo(unit);
        const reserve = t.ready?.[kind] ?? 0; // (étape 398 : les soldats prêts de CETTE caserne)
        items.push({
          key: `one-${kind}`, tab, image, overlay: '+1', label: `+1 ${ONE[kind] ?? 'soldat'}`,
          ...(BUILD_TIMES[`soldier:${kind}`] && { tipTime: fmtLeft(buildMs(`soldier:${kind}`)) }), tipStats: kind === 'turret' ? [] : unitStats(kind, dark, true), // (étape 544)
          count: order ? `${order.count} en cours` : '', time: order ? fmtLeft(order.until - nowMs) : '', // (étape 538 : plus de « prêts N »)
          progress: order ? clamp01((nowMs - order.from) / Math.max(1, order.until - order.from)) : undefined,
          detailHtml: costHtml(unit),
          hint: `Ajoute 1 ${ONE[kind] ?? 'soldat'} : une armée de ce type le récupère près de cette caserne (${ARMY_MAX_MEN} soldats au plus).`, // (étape 409 : court)
          disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => onTrain?.(id, kind, 1),
        });
      }
      const levels = [...new Set(Object.values(ARMY_TYPES).filter(buildable).map((q) => q.minLevel ?? 1))].sort((p, q) => p - q);
      const tabs = levels.map((l) => ({ key: String(l), label: String(l - 1), locked: l > lvNow, dot: tabBusy.has(String(l)), title: `Centre niv. ${l - 1}${tabBusy.has(String(l)) ? ' — production en cours' : ''}` }));
      const defaultTab = String(levels.filter((l) => l <= lvNow).pop() ?? levels[0]);
      return { title: '', items, layout: 'tiles', tabs, defaultTab };
    };
    panelBuild = main; // (étape 386 : dans le panneau « Unité / bâtiment », plus au clic droit)
    pmenu.show(main());
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const rayAt = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster;
  };

  /** Numéro d'une de MES armées (1, 2, ...), dans l'ordre de construction. */
  const kindOf = (a) => a?.kind ?? 'infantry';
  /** Numéro d'une de MES armées dans son type (Guerriers 1, 2… ; Canonniers 1, 2…), dans l'ordre de construction. */
  const armyNumber = (id) => {
    const me = armyList.find((a) => a.id === id);
    return armyList.filter((a) => a.owner === myId && kindOf(a) === kindOf(me) && !!a.dark === !!me?.dark).sort((p, q) => p.id - q.id).findIndex((a) => a.id === id) + 1;
  };
  /** Nom d'une de mes armées : « Guerriers 2 », « Canonniers 1 » (étape 272 : « Guerriers obscurs 1 »). */
  const armyLabel = (id) => { const a = armyList.find((q) => q.id === id); return `${armyTypeName(kindOf(a), a?.dark)} ${armyNumber(id)}`; };

  /** Menu d'une de MES armées : augmenter le nombre de soldats (sous-menu : quantité au « slider » et max). */
  function armyMenu(x, y, id) {
    const open = (build) => { panelBuild = build; pmenu.update(build()); };
    let qty = 1;
    let maxQty = 0; // soldats achetables, FIGÉ à l'ouverture du sous-menu
    const soldiers = (n) => `${n} soldat${n > 1 ? 's' : ''}`;
    const title = () => {
      const a = armyList.find((q) => q.id === id);
      return `${armyLabel(id)} — ${soldiers(a?.men ?? 0)}`;
    };
    // Étape 588 : plusieurs armées du même type sélectionnées — leurs capacités actives agissent sur toutes (sauf la foudre)
    const groupIds = () => { const k = kindOf(armyList.find((q) => q.id === id)); const g = groupArmies.length > 1 ? groupArmies : [id]; return g.filter((gid) => { const q = armyList.find((w) => w.id === gid); return q && q.owner === myId && kindOf(q) === k; }); };
    const isDarkArmy = () => !!armyList.find((q) => q.id === id)?.dark; // (étape 272 : une armée obscure — + 1 cristal par soldat, formés par les casernes obscures)
    const unitCost = () => withCrystals(recruitPrice(kindOf(armyList.find((q) => q.id === id))) ?? { wood: 50 }, isDarkArmy() ? DARK_ARMY.soldierCrystals : 0);
    const order = () => buildList.find((b) => b.kind === 'recruit' && b.ref === id) ?? null;
    const training = () => order()?.count ?? 0; // soldats en formation (étapes 107, 136 ; prêts, ils vont dans la réserve : étape 137)
    const hasBarracksNow = () => towerList.some((t) => t.owner === myId && isBarracks(t) && !!t.dark === isDarkArmy());
    const room = () => Math.max(0, ARMY_MAX_MEN - (armyList.find((q) => q.id === id)?.men ?? 0) - training()); // places libres (100 soldats au plus)
    const recruitMenu = () => {
      const cost = unitCost();
      const canBuy = Math.min(affordable(cost), room());
      const full = room() === 0;
      const away = !hasBarracksNow(); // étape 136 : formés dans les casernes (il en faut une) ; demandés de n'importe où
      const n = Math.max(1, Math.min(qty, Math.max(1, canBuy)));
      const nb = towerList.filter((t) => t.owner === myId && isBarracks(t) && !!t.dark === isDarkArmy() && !t.awaiting && !t.buildUntil && !buildingOf('barracks', t.id)) /* (étape 152 : finies seulement — pas celle dont les ouvriers sont en route) */.length;
      const why = isDarkArmy() ? 'Construis d\'abord une caserne obscure (menu du centre de commandement) : c\'est elle qui forme les soldats obscurs' : 'Construis d\'abord une caserne (menu du centre de commandement) : c\'est elle qui forme les soldats';
      const o = order();
      qty = n;
      const one = priceInfo(cost, n), all = priceInfo(cost, maxQty);
      return {
        title: title(),
        items: [
          {
            key: 'soldier', label: `Ajouter ${soldiers(n)}`, detail: one.text,
            stepper: { value: n, min: 1, max: Math.max(1, canBuy), onChange: (v) => { qty = v; pmenu.update(panelBuild()); } },
            hint: `Formés un par un par tes casernes : ${buildMs(`soldier:${kindOf(armyList.find((q) => q.id === id))}`) / 1000} s par soldat (étape 461 : toujours la même vitesse — plusieurs casernes produisent en parallèle${nb > 1 ? `, tu en as ${nb}` : ''}). Prêts, ils attendent dans la réserve des casernes : n'importe laquelle de tes armées de ce type les récupère dans la zone d'une caserne (si elle n'est pas complète).${o ? ` En cours : ${o.count} en formation.` : ''}`,
            disabled: full || away || one.missing.length > 0, reason: full ? `Armée complète : ${ARMY_MAX_MEN} soldats au plus` : away ? why : one.reason,
            onSelect: (v) => onRecruit?.(id, v),
          },
          {
            key: 'soldier-max', label: `Ajouter le maximum (${soldiers(maxQty)})`, detail: all.text, keepOpen: true,
            disabled: full || away || maxQty < 1 || all.missing.length > 0,
            reason: full ? `Armée complète : ${ARMY_MAX_MEN} soldats au plus` : away ? why : maxQty < 1 ? `Il fallait au moins ${priceInfo(cost).text} à l'ouverture du menu` : 'Plus assez de ressources',
            onSelect: () => onRecruit?.(id, maxQty),
          },
          { label: '‹ Retour', keepOpen: true, onSelect: () => open(main) },
        ],
      };
    };
    const openRecruit = () => { qty = 1; maxQty = Math.min(affordable(unitCost()), room()); open(recruitMenu); };
    /** Tourelle mécanique : son détecteur (étape 517 : son niveau et « +1 niveau » sont en bas de sa miniature — turretLevelOf). */
    const turretMain = () => ({ title: '', items: blocks([DETECTOR], []) });
    /** Étape 288 : le butin que portent des pilleurs (et ce qu'il faut en faire). */
    const lootItem = (a) => {
      const txt = lootLine(a?.loot);
      return txt ? { key: 'loot', label: `💰 Butin : ${txt}`, disabled: true, reason: 'Ramène-le dans ta zone d\'influence pour l\'encaisser (détruits en route, il est perdu)' }
        : { key: 'loot', button: true, label: '🏴 Détourner', disabled: true, reason: `Bouton « Détourner », puis clic sur une exploitation ennemie : si tes pilleurs restent ${CAPTURE_MS / 1000} s à portée, elle devient la tienne` };
    };
    /** « Sabotage » des saboteurs : prêt ou en recharge (temps restant). */
    const sabotageItem = (a) => {
      const nowMs = clock();
      const hint = `Toutes les exploitations ennemies dans la zone de sabotage (cercle rouge : la zone d'influence des saboteurs + ${SABOTAGE_EXTRA_RANGE} m) sont bloquées pendant ${SABOTAGE_MS / 1000} s. Gratuit ; rechargement : ${fmtDuration(SABOTAGE_COOLDOWN_MS / 1000)}.`;
      if (a?.sabotageReadyAt && nowMs < a.sabotageReadyAt) return { key: 'sabotage', label: 'Sabotage', detail: `recharge · ${fmtDuration((a.sabotageReadyAt - nowMs) / 1000)}`, hint, disabled: true, reason: 'Capacité en recharge' };
      return { key: 'sabotage', label: 'Sabotage', detail: 'prêt', hint, onSelect: () => onSabotage?.(id) };
    };
    const troll = () => !!ARMY_TYPES[kindOf(armyList.find((q) => q.id === id))]?.aura;
    // Étape 517 : le panneau de droite d'une unité, en BLOCS — « Capacités passives » (pastilles), « Capacités actives » (boutons) ;
    // ses statistiques sont tout en bas (info-panel.js). Un bloc vide n'a pas de titre.
    const blocks = (passive, active) => [
      ...(passive.length ? [{ key: 'h-passive', heading: true, label: 'Capacités passives' }, ...passive] : []),
      ...(active.length ? [{ key: 'h-active', heading: true, label: 'Capacités actives' }, ...active] : []),
    ];
    const DETECTOR = { key: 'detector', chip: '📡 Détecteur', hint: 'Révèle les mines ennemies enterrées et les unités rendues invisibles dans sa zone.' };
    const RADIATION = () => ({ key: 'radiation', chip: '☢️ Nuage radioactif', hint: `Ses radiations font perdre ${ARMY_TYPES.troll.aura} PV par seconde aux armées ennemies dans sa zone (${ARMY_TYPES.troll.range} m) — sauf les géants et les tourelles mécaniques.` });
    /**
     * Étape 221 : « Foudre radioactive » — la préparer (son coût ; un seul à la fois), puis, prête, la jeter dans la zone
     * d'influence du géant (on vise ensuite sur la carte).
     */
    const boltItem = () => {
      const hint = `${NUKE_DAMAGE} dégâts sur ${NUKE_RADIUS} m, dans la zone du géant.`; // (étape 443 : très court)
      const me = armyList.find((q) => q.id === id); // (étape 440 : la foudre est propre à chaque géant)
      const making = buildList.find((b) => b.owner === myId && b.kind === 'nuke' && b.ref === id);
      // (étape 431 : en préparation ou en train de frapper — une barre défile dans le bouton, plus de minuteur en haut de l'écran)
      const span = (from, until) => Math.max(0, Math.min(1, (clock() - from) / Math.max(1, until - from)));
      if (making) return { key: 'bolt', button: true, tone: 'bolt', sym: '⚡', label: 'Foudre radioactive', progress: span(making.from, making.until), hint, disabled: true, reason: 'Sa foudre est en préparation (une à la fois par géant)' };
      const striking = nukeList.find((n) => n.owner === myId && n.giant === id);
      if (striking) return { key: 'bolt', button: true, tone: 'bolt', sym: '⚡', label: 'Foudre radioactive', progress: span(striking.at, striking.until ?? striking.at + BOLT_MS), hint, disabled: true, reason: 'Sa foudre est en train de frapper (une à la fois par géant)' };
      if (me?.bolt) return { key: 'bolt', button: true, tone: 'bolt', sym: '⚡', label: 'Utiliser foudre', hint, onSelect: () => enterNukeMode(id) };
      const pr = priceInfo(NUKE_COST);
      return { key: 'bolt', button: true, tone: 'bolt', sym: '⚡', label: 'Foudre radioactive', detailHtml: costHtml(NUKE_COST), hint, disabled: pr.missing.length > 0, reason: pr.reason, onSelect: () => onPrepareBolt?.(id) };
    };
    /** « Séisme » (amélioration avancée) : prêt, en cours, ou en recharge (temps restant). */
    const quakeItem = () => {
      const nowMs = clock();
      const quakeReady = (q) => q && !(q.quakeUntil && nowMs < q.quakeUntil) && !(q.quakeReadyAt && nowMs < q.quakeReadyAt);
      const ids = groupIds(), ready = ids.filter((gid) => quakeReady(armyList.find((q) => q.id === gid)));
      const a = armyList.find((q) => q.id === (ready[0] ?? id)); // (étape 588 : un géant prêt du groupe, sinon le premier)
      const hint = `${QUAKE_DPS} dégâts/s à tous les bâtiments proches, les tiens compris, pendant ${QUAKE_MS / 1000} s.`; // (étape 443 : très court ; étape 445 : tous)
      if (a?.quakeUntil && nowMs < a.quakeUntil) return { key: 'quake', button: true, tone: 'quake', sym: '🌋', label: 'Séisme', progress: Math.max(0, Math.min(1, 1 - (a.quakeUntil - nowMs) / QUAKE_MS)), hint, disabled: true, reason: 'Le séisme est en cours' }; // (étape 431 : une barre défile dans le bouton)
      if (a?.quakeReadyAt && nowMs < a.quakeReadyAt) return { key: 'quake', button: true, tone: 'quake', sym: '🌋', label: 'Séisme', detail: `recharge · ${fmtDuration((a.quakeReadyAt - nowMs) / 1000)}`, hint, disabled: true, reason: 'Capacité en recharge' };
      return { key: 'quake', button: true, tone: 'quake', sym: '🌋', label: ready.length > 1 ? `Séisme ×${ready.length}` : 'Séisme', hint, onSelect: () => { for (const gid of ready) onQuake?.(gid); } }; // (étape 588 : tous les géants prêts du groupe)
    };
    const main = () => {
      const a = armyList.find((q) => q.id === id);
      if (kindOf(a) === 'turret') return turretMain(a);
      if (kindOf(a) === 'ancient') return { title: '', items: blocks([DETECTOR], []) }; // (étape 462 ; étape 481 : un détecteur)
      if (kindOf(a) === 'messenger') { // étape 285 : le messager — il se déplace ; ses rencontres font les alliances
        // (étape 419 : aucune action ici — les alliances se font dans la box des alliances : pas d'extension à droite)
        return { title: armyLabel(id), items: [] };
      }
      if (kindOf(a) === 'mine') { // étape 234 : la mine d'exploration — elle se déplace ; avec « Mine explosive », elle s'enterre
        const hint = `Invisible une fois enterrée, elle explose sur une armée ennemie : ${MINE_DAMAGE} dégâts.`; // (étape 447 : court)
        return { title: armyLabel(id), items: blocks([], [
          // (étape 438 : « Enterrer », couleur du séisme ; pendant l'enfouissement, une barre défile dans le bouton)
          a?.buryUntil && clock() < a.buryUntil ? { key: 'bury', button: true, tone: 'quake', label: 'Enterrer', progress: Math.max(0, Math.min(1, 1 - (a.buryUntil - clock()) / Math.max(1, a.buryUntil - (a.buryFrom ?? a.buryUntil - BURY_MS)))), /* (étape 550 : 5 s ou 1 s) */ hint, disabled: true, reason: 'Elle creuse (un ordre de marche l\'interrompt)' }
          : hasMines(eco) ? { key: 'bury', button: true, tone: 'quake', label: groupIds().length > 1 ? `Enterrer ×${groupIds().length}` : 'Enterrer', hint, onSelect: () => { for (const gid of groupIds()) { const q = armyList.find((w) => w.id === gid); if (q && !q.buryUntil) onBuryMine?.(gid); } } } // (étape 588 : toutes les mines sélectionnées)
            : { key: 'bury', button: true, tone: 'quake', label: 'Enterrer', hint, disabled: true, reason: 'Il faut d\'abord l\'amélioration « Mine explosive »' },
        ]) };
      }
      if (kindOf(a) === 'saboteur') return { title: title(), items: blocks([], [{ key: 'pillage', button: true, tone: 'pillage', sym: '🪙', label: 'Détourner', // (étape 522 : un bouton, comme le géant — puis on vise)
        hint: `Vise une exploitation ennemie : si tes pilleurs restent ${CAPTURE_MS / 1000} s à portée, elle devient la tienne. Clic droit : annuler.`, onSelect: () => enterPillageMode(groupIds()) }]) }; // (étape 588 : tous les pilleurs sélectionnés — le plus proche détourne)
      if (kindOf(a) === 'infantry' || kindOf(a) === 'archer') return { title: title(), items: [] }; // (étape 424 : guerriers, canonniers — étape 426 : pilleurs aussi — pas d'extension à droite ; « Détourner » : clic droit sur une exploitation)
      if (!troll()) {
        // Étape 386 : les soldats se commandent dans une caserne ; l'armée les récupère dans la zone d'une caserne
        const reserve = towerList.filter((q) => q.owner === myId && isBarracks(q) && !!q.dark === !!a?.dark).reduce((n, q) => n + (q.ready?.[kindOf(a)] ?? 0), 0); // (étape 398 : dans mes casernes)
        const items = [{ key: 'men', label: `${a?.men ?? 0} / ${ARMY_MAX_MEN} soldats`, detail: reserve ? `${reserve} en réserve` : 'réserve vide', disabled: true,
          hint: `Commande des soldats dans une caserne (sélectionne-la). Prêts, ils attendent dans CETTE caserne : l'armée les récupère quand elle passe dans sa zone (${ARMY_MAX_MEN} au plus).` }];
        if (kindOf(a) === 'saboteur') items.push(lootItem(a)); // (étape 288 : le butin des pilleurs)
        return { title: title(), items };
      }
      const items = []; // (étape 418 : ses capacités — des boutons ; étape 517 : ses radiations, une capacité passive)
      // (étape 430 : ses deux capacités sont toujours là — grisées tant que leur amélioration n'est pas faite)
      const locked = (id, key, label, sym) => ({ key, button: true, tone: key, sym, label, disabled: true, reason: `Il faut d'abord l'amélioration « ${UPGRADES[id]?.name ?? label} » (centre de commandement niv. ${(UPGRADES[id]?.minLevel ?? 5) - 1})` });
      items.push(hasUpgrade(eco, 'quake') && (eco?.ccLevel ?? 1) >= 5 ? quakeItem() : locked('quake', 'quake', 'Séisme', '🌋'));
      if (groupIds().length < 2) items.push(hasUpgrade(eco, 'nuke') && (eco?.ccLevel ?? 1) >= 5 ? boltItem() : locked('nuke', 'bolt', 'Foudre radioactive', '⚡')); // (étape 588 : la foudre — un seul géant sélectionné)
      return { title: armyLabel(id), items: blocks([RADIATION()], items) };
    };
    const shown = () => ({ ...main(), title: '' }); // (étape 433 : sans le nom de l'armée — il est déjà dans la colonne de gauche)
    panelBuild = shown; // (étape 386 : dans le panneau « Unité / bâtiment », plus au clic droit)
    pmenu.show(shown());
  }

  /** La cible sous le curseur appartient-elle à un adversaire ? Renvoie la cible d'attaque { kind, id | index } ou null. */
  function enemyTarget(hit) {
    if (!hit) return null;
    // (étape 180 : jamais un allié)
    if (hit.kind === 'center' && hostile(hit.id) && !eliminated.has(hit.id)) return { kind: 'center', id: hit.id }; // (étape 285 : un allié par alliance : on peut le trahir)
    if (hit.kind === 'army' && hostile(hit.owner)) return { kind: 'army', id: hit.id };
    if (hit.kind === 'tower' && hostile(hit.owner)) return { kind: 'tower', id: hit.id };
    if (hit.kind === 'mine' && !isAlly(hit.owner)) return { kind: 'mine', id: hit.id }; // mine ennemie détectée
    if (hit.kind === 'boulder' && boulderHp[hit.index] > 0) return { kind: 'boulder', index: hit.index }; // (étape 196 : rocher neutre)
    if (hit.kind === 'rock' && rockAlive(hit.index)) return { kind: 'rock', index: hit.index }; // (étape 201 : rocher du décor)
    if (hit.kind === 'decor' && decorAlive(hit.index)) return { kind: 'decor', index: hit.index }; // (étape 281 : la statue, des ruines)
    if (hit.kind === 'relic' && relics.has(hit.id)) return { kind: 'relic', id: hit.id }; // (étape 279 : un objet de la nuit)
    if (hit.kind === 'resource' && exploited[hit.index] !== undefined && hostile(exploited[hit.index]) && hpState.exploits?.[hit.index] !== undefined) return { kind: 'exploit', index: hit.index }; // (étape 160 : bâtie seulement)
    return null;
  }

  /**
   * Menu d'une cible adverse (étape 119 : le même partout, pour une armée, un groupe ou rien de sélectionné) : « Attaquer »
   * avec toutes les armées sélectionnées (le géant, qui n'attaque pas, y marche) ; grisé sans armée sélectionnée.
   */
  function attackMenu(hit, foe) {
    const who = foe.kind === 'boulder' || foe.kind === 'rock' || foe.kind === 'decor' || foe.kind === 'relic' ? '' : nameOfId[foe.kind === 'exploit' ? exploited[foe.index] : foe.kind === 'center' ? foe.id : hit.owner] ?? 'Joueur';
    const sel = selectedArmyIds().filter((id) => armyList.some((q) => q.id === id));
    const fighters = sel.filter((id) => canAttack(armyList.find((q) => q.id === id)));
    const walkers = sel.filter((id) => !fighters.includes(id));
    const go = () => {
      sayArmies(sel, 0.5); // (étape 222 : une fois sur deux)
      for (const id of fighters) onAttack?.(id, foe);
      const at = targetPosition(foe.index !== undefined ? `${foe.kind}:${foe.index}` : foe.kind === 'center' ? `center:${foe.id}` : `${foe.kind}:${foe.id}`, clock());
      if (at) for (const id of walkers) onMoveArmy?.(id, Math.round(at[0] * 100) / 100, Math.round(at[1] * 100) / 100, { group: true });
    };
    const attack = !sel.length
      ? { label: 'Attaquer', disabled: true, reason: 'Sélectionne d\'abord une ou plusieurs de tes armées (clic gauche, ou un cadre)' }
      : !fighters.length
        ? { label: 'Y aller', detail: sel.length > 1 ? `${sel.length} armées` : armyLabel(sel[0]), hint: 'Le géant irradié n\'attaque pas : il s\'approche (ses radiations touchent les armées ennemies autour de lui).', onSelect: go }
        : { label: 'Attaquer', detail: sel.length > 1 ? `${sel.length} armées` : armyLabel(sel[0]), onSelect: go };
    // Étape 285 : la cible est à un allié (alliance par les messagers) — l'attaquer est une trahison : l'alliance est rompue
    const foeOwner = foe.kind === 'exploit' ? exploited[foe.index] : foe.kind === 'center' ? foe.id : foe.kind === 'army' ? armyList.find((q) => q.id === foe.id)?.owner : foe.kind === 'tower' ? towerList.find((q) => q.id === foe.id)?.owner : null;
    if (isTreatyAlly(foeOwner) && !attack.disabled && fighters.length) Object.assign(attack, { label: '⚠️ Trahir : attaquer', hint: `${nameOfId[foeOwner] ?? 'Ce joueur'} est ton allié : l'attaquer rompt aussitôt votre alliance.` });
    if (foe.kind === 'exploit') { // (étape 320 : des pilleurs sélectionnés, sur une exploitation ennemie ; étape 381 : « Détourner » — en prendre le contrôle)
      const pillers = sel.filter((id) => kindOf(armyList.find((q) => q.id === id)) === 'saboteur');
      const items = [attack];
      if (false && sel.length) items.push(pillers.length // (étape 522 : « Détourner » n'est plus au clic droit — c'est le bouton des pilleurs, puis la visée)
        ? { label: `${isTreatyAlly(foeOwner) ? '⚠️ Trahir : détourner' : '🏴 Détourner'}`, detail: pillers.length > 1 ? `${pillers.length} armées de pilleurs` : armyLabel(pillers[0]),
          hint: `Tes pilleurs prennent le contrôle de cette exploitation : s'ils restent ${CAPTURE_MS / 1000} s à portée, elle devient la tienne (sa production avec). S'ils meurent ou s'en vont, le minuteur repart de zéro.${isTreatyAlly(foeOwner) ? ` ${who} est ton allié : détourner rompt aussitôt votre alliance.` : ''}`,
          onSelect: () => { sayArmies(pillers, 0.5); for (const id of pillers) onPillage?.(id, foe.index); } }
        : { label: '🏴 Détourner', disabled: true, reason: 'Seuls les pilleurs détournent : sélectionne une armée de pilleurs' });
      return { title: `${RESOURCE_INFO[hit.type].name} — ${who}`, items };
    }
    if (foe.kind === 'relic') { const r = relics.dataOf(foe.id); return { title: `${NIGHT_RELICS.types[r?.type]?.name ?? 'Objet de la nuit'} · ${Math.ceil(r?.hp ?? 0)} / ${r?.maxHp ?? 0} PV`, items: [attack, { label: `Brise-le : ${lootText(NIGHT_RELICS.types[r?.type]?.crystal)}`, disabled: true }] }; } // (étape 307 : des cristaux) // (étape 279 ; étape 283 : plus de sorts pour l'instant)
    if (foe.kind === 'rock') return { title: `Rocher · ${Math.ceil(rockHp?.[foe.index] ?? rockMaxHp(ROCKS[foe.index]))} / ${rockMaxHp(ROCKS[foe.index])} PV`, items: [attack] }; // (étape 321 : plus de phrase) // (étape 307 : à tout moment, sans butin)
    if (foe.kind === 'decor') { // (étape 281 : le décor maudit — seulement pendant l'Obscurité, contre des cristaux)
      const title = `${decorName(foe.index)} · ${Math.ceil(decorHp?.[foe.index] ?? decorMax(foe.index))} / ${decorMax(foe.index)} PV`;
      if (!isDark()) return { title, items: [{ label: attack.label, disabled: true, reason: 'Le décor ne se brise que pendant l\'Obscurité' }, { label: `Maudit pendant l'Obscurité : brise-le alors pour ${lootText(NIGHT_DECOR[DECOR[foe.index]?.kind]?.crystal)}`, disabled: true }] };
      return { title, items: [attack, { label: `Brise-le : ${lootText(NIGHT_DECOR[DECOR[foe.index]?.kind]?.crystal)}`, disabled: true, reason: 'Le passage se libère ; il réapparaîtra pendant l\'Abondance' }] };
    }
    if (foe.kind === 'boulder') return { title: `Rocher sur gisement · ${Math.ceil(boulderHp[foe.index] ?? 0)} / ${BOULDER_HP} PV`, items: [attack, { label: 'Détruis-le pour libérer la ressource', disabled: true }] };
    if (foe.kind === 'mine') return { title: `Mine explosive — ${nameOfId[mineList.find((m) => m.id === foe.id)?.owner] ?? 'Joueur'}`, items: [attack] };
    const towerName = isBarracks(towerList.find((t) => t.id === foe.id)) ? (towerList.find((t) => t.id === foe.id)?.dark ? 'Caserne obscure' : 'Caserne') : 'Tour d\'influence';
    const armyName = foe.kind === 'army' && isConvoy(armyList.find((q) => q.id === foe.id)) ? 'Ouvriers' : foe.kind === 'army' && isMessenger(armyList.find((q) => q.id === foe.id)) ? 'Messager' : 'Armée'; // (étape 144 ; étape 285 : le messager)
    return { title: `${foe.kind === 'center' ? 'Centre de commandement' : foe.kind === 'tower' ? towerName : armyName} — ${who}`, items: [attack] };
  }

  /** Le bâtiment adverse inspecté existe-t-il encore ? */
  const inspectedAlive = () => (inspected.kind === 'center' ? !!placement.zoneOf(inspected.id) && !eliminated.has(inspected.id)
    : inspected.kind === 'tower' ? towerList.some((t) => t.id === inspected.id)
      : inspected.kind === 'exploit' ? exploited[inspected.index] !== undefined && exploited[inspected.index] !== myId
        : inspected.kind === 'boulder' ? boulderHp[inspected.index] > 0
        : inspected.kind === 'army' ? armyList.some((q) => q.id === inspected.id && q.owner !== myId) && armies.isShown(inspected.id)
        : mineList.some((q) => q.id === inspected.id));

  /** Mon élément sous le curseur (sélectionnable) : { kind: 'army', id } | { kind: 'center' } | { kind: 'exploit', index } ou null. */
  function mineAt(hit) {
    if (!hit) return null;
    if (hit.kind === 'army' && hit.owner === myId) return { kind: 'army', id: hit.id }; // (étape 575 : un convoi d'ouvriers se sélectionne aussi — sans ordre possible)
    if (hit.kind === 'center' && hit.id === myId) return { kind: 'center' };
    if (hit.kind === 'tower' && hit.owner === myId) return { kind: 'tower', id: hit.id };
    if (hit.kind === 'mine' && hit.owner === myId) return { kind: 'mine', id: hit.id }; // (les mines ennemies détectées : des cibles)
    if (hit.kind === 'resource' && exploited[hit.index] === myId) return { kind: 'exploit', index: hit.index };
    return null;
  }
  const isSelected = (m) => !!m && (m.kind === 'army' ? selectedArmy === m.id || groupArmies.includes(m.id)
    : m.kind === 'center' ? selectedOther?.kind === 'center'
      : m.kind === 'tower' || m.kind === 'mine' ? selectedOther?.kind === m.kind && selectedOther.id === m.id
        : selectedOther?.kind === 'exploit' && selectedOther.index === m.index);

  // Clic droit : uniquement des actions de l'élément SÉLECTIONNÉ (le survol ne montre que le nom et la vie)
  const onContextMenu = (e) => {
    e.preventDefault();
    menu.hide();
    if (pillageMode) { exitPillageMode(); return; } // (étape 522 : clic droit — on ne détourne plus)
    if (blazeMode) { exitBlazeMode(); return; } // (étape 489)
    if (invisMode) { exitInvisMode(); return; } // (étape 480)
    if (stormMode) { exitStormMode(); return; } // (étape 474)
    if (shieldMode) { exitShieldMode(); return; } // (étape 449)
    if (repairMode) { exitRepair(); return; } // clic droit : on quitte le mode réparation
    if (towerMode) { exitTowerMode(); return; } // … ou la pose d'une tour
    if (mineMode) { exitMineMode(); return; }   // … ou la pose d'une mine
    if (nukeMode) { exitNukeMode(); return; }   // … ou la visée du missile nucléaire
    if (!canAct()) return; // éliminé (spectateur) ou partie terminée : plus d'action
    const hit = labels.targetAt(e.clientX, e.clientY);
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const show = (build) => { buildMenu = build; menu.show({ x, y, ...build(), onClose: () => { buildMenu = null; } }); };
    const mine = mineAt(hit);
    // Étape 119 : clic droit sur n'importe quelle cible adverse (armée, centre, tour, exploitation, mine détectée) : son menu,
    // avec « Attaquer » — le même que l'on ait une armée, un groupe ou rien de sélectionné
    const foe = enemyTarget(hit);
    if (foe) { // (étape 142 : pendant ce menu, aucune étiquette — ni nom, ni jauge)
      // Étape 531 : mes armées sélectionnées n'attaquent pas (géant, messager…) — plus de menu « Y aller » : elles y vont directement
      const selIds = selectedArmyIds().filter((id) => armyList.some((q) => q.id === id));
      if (selIds.length && !selIds.some((id) => canAttack(armyList.find((q) => q.id === id)))) {
        const go = attackMenu(hit, foe).items[0];
        if (go?.onSelect && !go.disabled) { go.onSelect(); return; }
      }
      // Étape 568 : un objet NEUTRE (rocher, rocher sur gisement, temple, ruines, objet de la nuit…) — plus de menu : mes armées
      // sélectionnées l'attaquent directement ; sans armée (ou attaque impossible, ex. le décor hors Obscurité), rien
      if (['boulder', 'rock', 'decor', 'relic'].includes(foe.kind)) {
        const go = attackMenu(hit, foe).items[0];
        if (selIds.length && go?.onSelect && !go.disabled) go.onSelect();
        return;
      }
      inspected = null;
      labels.setSuppressed(true);
      buildMenu = () => attackMenu(hit, foe);
      menu.show({ x, y, ...buildMenu(), onClose: () => { buildMenu = null; labels.setSuppressed(false); } });
      return;
    }

    if (groupArmies.length > 1) { // plusieurs armées : se déplacer (les cibles adverses ont leur menu, plus haut)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (mine) return; // sur un de mes éléments : rien
      if (p) { sayArmies(groupArmies, 0.5); formationMove(groupArmies, p.x, p.z); } // ailleurs : elles y vont toutes (même point d'arrivée ; elles se décalent à l'arrivée)
      return;
    }
    if (selectedArmy !== null) {
      if (isConvoy(armyList.find((q) => q.id === selectedArmy))) return; // (étape 575 : les ouvriers ne se commandent pas)
      if (mine && isSelected(mine)) return; // (étape 386 : ses actions sont dans le panneau « Unité / bâtiment »)
      if (mine) return;                                                     // sur un autre de mes éléments : rien
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (p) { sayArmies([selectedArmy], 0.5); onMoveArmy?.(selectedArmy, Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100); } // ailleurs : elle y marche
      return;
    }
    // Étape 160 : clic droit sur une ressource libre : « Exploiter », sans avoir à sélectionner le centre de commandement
    if (hit?.kind === 'resource' && exploited[hit.index] !== myId) { show(() => resourceMenu(hit)); return; }
    if (selectedOther?.kind === 'center') {
      if (mine?.kind === 'center') return; // (étape 386 : ses actions sont dans le panneau)
      return;
    }
    if (selectedOther?.kind === 'exploit') {
      // (étape 386 : l'exploitation — dans le panneau)
    }
    if (selectedOther?.kind === 'mine' && mine && isSelected(mine)) return; // (étape 386 : dans le panneau)
    if (selectedOther?.kind === 'tower' && isBarracks(towerList.find((t) => t.id === selectedOther.id))) { // étape 133 : la caserne et ses armées
      if (mine && isSelected(mine)) return; // (étape 386 : sa production est dans le panneau)
      // Étape 162 : centre au dernier niveau — clic droit ailleurs sur la carte : la caserne y marche (comme une armée)
      const bk = towerList.find((t) => t.id === selectedOther.id);
      if (!mine && canWalk(bk)) {
        const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
        if (p) onMoveBarracks?.(bk.id, Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100);
      }
      return;
    }
    if (selectedOther?.kind === 'tower') { // étape 121 : une tour fait tout comme le centre (son menu, exploiter dans sa zone)
      if (mine && isSelected(mine)) return; // (étape 386 : dans le panneau)
      return;
    }
  };
  canvas.addEventListener('contextmenu', onContextMenu);

  // Clic gauche : sur un de MES éléments, il est sélectionné ; ailleurs, on désélectionne. Clic gauche maintenu et glissé :
  // un cadre de sélection (étape 87). Maj : ajoute ou retire des armées à la sélection.
  let downAt = null;
  const boxEl = document.createElement('div');
  boxEl.className = 'dn-select-box';
  boxEl.hidden = true;
  container.append(boxEl);
  const BOX_PX = 6; // au-delà, ce n'est plus un clic mais un cadre
  const onDown = (e) => {
    const touchOne = e.pointerType !== 'mouse' && e.isPrimary; // tactile : un doigt = clic ou cadre
    downAt = e.button === 0 || touchOne ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, box: false } : null;
  };
  const onBoxMove = (e) => {
    const d = downAt;
    if (!d || e.pointerId !== d.id) return;
    if (!d.box && (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= BOX_PX || nukeMode || mineMode || towerMode || repairMode || shieldMode || stormMode || invisMode || blazeMode || pillageMode || !canAct())) return;
    if (controls.pointers.size > 1) { downAt = null; boxEl.hidden = true; return; } // deux doigts : la carte bouge
    if (!d.box) canvas.setPointerCapture?.(e.pointerId); // la souris peut sortir du canevas (ou de la fenêtre) sans tout bloquer
    d.box = true;
    const rect = container.getBoundingClientRect();
    const x0 = Math.min(d.x, e.clientX) - rect.left, y0 = Math.min(d.y, e.clientY) - rect.top;
    Object.assign(boxEl.style, { left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(e.clientX - d.x)}px`, height: `${Math.abs(e.clientY - d.y)}px` });
    boxEl.style.setProperty('--player', colorFor(spawnOf[myId]));
    boxEl.hidden = false;
  };
  /** Fin du cadre : mes armées dedans, sinon le bâtiment le plus proche du point de départ (priorité au plus nombreux). */
  function boxSelect(d, e) {
    const rect = canvas.getBoundingClientRect();
    const xa = Math.min(d.x, e.clientX), xb = Math.max(d.x, e.clientX), ya = Math.min(d.y, e.clientY), yb = Math.max(d.y, e.clientY);
    const screen = (x, y, z) => { _sv.set(x, y, z).project(camera); return [rect.left + ((_sv.x + 1) / 2) * rect.width, rect.top + ((1 - _sv.y) / 2) * rect.height]; };
    const inBox = ([sx, sy]) => sx >= xa && sx <= xb && sy >= ya && sy <= yb;
    const nowMs = clock();
    const army = armyList.filter((a) => a.owner === myId && !isConvoy(a) && armies.isShown(a.id)).filter((a) => { const p = armies.positionOf(a.id, nowMs); return p && inBox(screen(p.x, 1, p.z)); }).map((a) => a.id);
    const builds = [];
    const c = placement.zoneOf(myId);
    if (c && !eliminated.has(myId) && !fallen.has(myId)) builds.push({ sel: { kind: 'center' }, p: screen(c[0], 2, c[1]) });
    for (const [i, o] of Object.entries(exploited)) { const r = resList[i]; if (o === myId && r) builds.push({ sel: { kind: 'exploit', index: Number(i) }, p: screen(r[1], 1, r[2]) }); }
    for (const t of towerList) if (t.owner === myId) builds.push({ sel: { kind: 'tower', id: t.id }, p: screen(t.x, 2, t.z) });
    for (const m of mineList ?? []) if (m.owner === myId) builds.push({ sel: { kind: 'mine', id: m.id }, p: screen(m.x, 0.3, m.z) });
    const inside = builds.filter((b) => inBox(b.p));
    if (e.shiftKey) { // Maj : les armées du cadre s'ajoutent à celles déjà sélectionnées
      if (army.length) selectArmies([...selectedArmyIds(), ...army]);
      return;
    }
    if (!army.length && !inside.length) return; // (étape 505 : un cadre vide ne désélectionne plus rien)
    if (army.length >= inside.length) { selectArmies(army); return; } // à égalité : les armées
    inside.sort((p, q) => Math.hypot(p.p[0] - d.x, p.p[1] - d.y) - Math.hypot(q.p[0] - d.x, q.p[1] - d.y));
    select(inside[0].sel); // un seul bâtiment : le plus proche du point de départ du cadre
  }
  const onUp = (e) => {
    const d = downAt;
    downAt = null;
    if (!d || e.pointerId !== d.id) return;
    if (d.box) { boxEl.hidden = true; if (canAct()) boxSelect(d, e); return; }
    if (!canAct()) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > BOX_PX) return;
    if (nukeMode) { // foudre radioactive : la zone visée (étape 221 : dans la zone d'influence du géant)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (!p) return;
      if (!boltInRange(p.x, p.z)) { notify('Hors de portée : la foudre se jette dans la zone d\'influence de ton géant irradié.', 'error'); return; }
      onLaunchNuke?.(Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100, nukeGiant); exitNukeMode(); // (étape 440 : la foudre de CE géant)
      return;
    }
    if (mineMode) { // pose d'une mine : à l'endroit cliqué (le serveur vérifie)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (p && mineSpotValid(p.x, p.z)) { onPlaceMine?.(Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100); playSfx(SFX_PLACE, { volume: 0.8 }); exitMineMode(); }
      else notify('⛔ Impossible ici : la mine doit être dans ta zone d\'influence, sur un endroit libre (ni bâtiment, ni armée, ni ressource).', 'error');
      return;
    }
    if (pillageMode) { // (étape 522 : détourner — une exploitation ennemie)
      const ids = pillageMode.filter((id) => armyList.some((q) => q.id === id && q.owner === myId));
      const foe = enemyTarget(labels.targetAt(e.clientX, e.clientY));
      exitPillageMode();
      if (foe?.kind !== 'exploit') { productionPanel.note('⛔ Détourner : vise une exploitation ennemie'); return; }
      if (!ids.length) return;
      // Étape 588 : un seul pilleur détourne — le plus proche de l'exploitation (à égalité, à quelques mètres près : au hasard)
      const r = resList[foe.index], nowMs = clock();
      const dist = (id) => { const p = armies.positionOf(id, nowMs); return p && r ? Math.hypot(p.x - r[1], p.z - r[2]) : Infinity; };
      const best = Math.min(...ids.map(dist));
      const near = ids.filter((id) => dist(id) <= best + 3);
      const pick = near[Math.floor(Math.random() * near.length)] ?? ids[0];
      sayArmies([pick], 0.5);
      onPillage?.(pick, foe.index);
      return;
    }
    if (blazeMode) { // (étape 489 : la déflagration de Kleomène — sur une zone que je vois)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      exitBlazeMode();
      if (!p || !fow.visibleAt(p.x, p.z)) { productionPanel.note('⛔ Déflagration impossible : vise une zone visible'); return; }
      onHeroBlaze?.(Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100);
      playSfx(SFX_PLACE, { volume: 0.8 });
      return;
    }
    if (invisMode) { // (étape 480 : l'invisibilité d'Akhenor — une de mes unités, dans ma zone)
      const m = mineAt(labels.targetAt(e.clientX, e.clientY));
      exitInvisMode();
      const s = m?.kind === 'army' ? shieldSpotOf(`army:${m.id}`) : null;
      if (!s) { productionPanel.note('⛔ Invisibilité impossible : vise une de tes unités'); return; }
      if (!inInfluence(influenceOf(myId), s.x, s.z, ZONE_RADIUS)) { productionPanel.note('⛔ Invisibilité impossible : l\'unité doit être dans ta zone d\'influence'); return; }
      onHeroInvis?.(m.id);
      playSfx(SFX_PLACE, { volume: 0.8 });
      return;
    }
    if (stormMode) { // (étape 474 : l'éclair de Childéric — sur une unité ennemie visible)
      const hit = labels.targetAt(e.clientX, e.clientY);
      exitStormMode();
      const a = hit?.kind === 'army' ? armyList.find((q) => q.id === hit.id) : null;
      if (!a || isAlly(a.owner) || !armies.isShown(a.id)) { productionPanel.note('⛔ Éclair impossible : vise une unité ennemie visible'); return; }
      onHeroStorm?.(a.id);
      return;
    }
    if (shieldMode) { // (étape 449 : le bouclier de Valérion — sur une de mes armées ou un de mes bâtiments, dans ma zone)
      const m = mineAt(labels.targetAt(e.clientX, e.clientY));
      exitShieldMode();
      const why = shieldBlock(m);
      if (why) { productionPanel.note(`⛔ Bouclier impossible : ${why}`); return; }
      onHeroShield?.(m.kind === 'army' ? { kind: 'army', id: m.id } : m);
      playSfx(SFX_PLACE, { volume: 0.8 });
      return;
    }
    if (towerMode === 'center') { // (étape 448 : la pose du centre reconstruit)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (p && centerSpotValid(p.x, p.z)) {
        onRebuildCenter?.(Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100);
        playSfx(SFX_PLACE, { volume: 0.8 });
        exitTowerMode();
      } else notify('⛔ Impossible ici : le centre doit être sur la terre, loin de l\'eau, des rochers, du décor, des ressources et des autres bâtiments.', 'error');
      return;
    }
    if (towerMode) { // pose d'une tour : à l'endroit cliqué (le serveur vérifie)
      const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (p && towerSpotValid(p.x, p.z)) {
        const x = Math.round(p.x * 100) / 100, z = Math.round(p.z * 100) / 100;
        if (towerMode === 'barracks' || towerMode === 'darkBarracks') onBuildBarracks?.(x, z, towerMode === 'darkBarracks'); else onBuildTower?.(x, z); // (étape 272 : obscure)
        playSfx(SFX_PLACE, { volume: 0.8 }); // (étape 231)
        exitTowerMode();
      }
      else notify(`⛔ Impossible ici : ${towerMode === 'barracks' ? 'la caserne' : towerMode === 'darkBarracks' ? 'la caserne obscure' : 'la tour'} doit être dans ta zone d'influence, sur la terre, sans toucher un autre élément.`, 'error'); // (étape 158 : au centre de l'écran)
      return;
    }
    if (repairMode) { // mode réparation : un de mes éléments est réparé, ou sa réparation annulée
      const m = mineAt(labels.targetAt(e.clientX, e.clientY));
      if (!m) return;
      const target = m.kind === 'army' ? { kind: 'army', id: m.id } : m;
      if (repairs[repairKeyOf(m)]?.owner === myId) onCancelRepair?.(target); // en cours : clic = annuler (curseur en croix)
      else onRepair?.(target);
      exitRepair(); // (étape 445 : la cible choisie, on quitte le mode réparation — le curseur redevient normal)
      return;
    }
    const hit = labels.targetAt(e.clientX, e.clientY);
    const m = mineAt(hit);
    if (e.shiftKey && m?.kind === 'army') { // Maj + clic sur une de mes armées : ajoutée au groupe, ou retirée
      const cur = selectedArmyIds();
      selectArmies(cur.includes(m.id) ? cur.filter((id) => id !== m.id) : [...cur, m.id]);
      return;
    }
    if (e.shiftKey && !m) return; // Maj + clic dans le vide : on garde la sélection
    // Étape 160 : une ressource libre (ni à moi, ni bâtie par un autre) se sélectionne aussi : sa production s'affiche
    const node = !m && (hit?.kind === 'boulder' || hit?.kind === 'rock' || hit?.kind === 'decor') ? { kind: hit.kind, index: hit.index } // (étapes 198, 201 : les rochers se sélectionnent, comme une ressource ; étape 281 : la statue, les ruines)
      : !m && hit?.kind === 'relic' && relics.has(hit.id) ? { kind: 'relic', id: hit.id } // (étape 281 : les objets de la nuit aussi)
      : !m && hit?.kind === 'resource' && exploited[hit.index] !== myId && hpState.exploits?.[hit.index] === undefined ? { kind: 'node', index: hit.index } : null;
    const foe = !m && !['boulder', 'rock', 'decor', 'relic'].includes(hit?.kind) ? enemyTarget(hit) : null;
    if (!m && !node && !foe) return; // (étape 505 : un clic dans le vide ne désélectionne plus — ce qui est affiché le reste)
    select(m ?? node); // un de mes éléments (mines comprises) ou une ressource libre : sélectionné (la sélection passe de l'un à l'autre)
    // Étape 142 : clic gauche sur un bâtiment adverse : son étiquette complète (nom, PV…) s'affiche, sans le sélectionner
    if (node?.kind === 'boulder' && !onboarding.isOpen()) { const r = resList[node.index]; if (r) onboarding.show('boulder', { x: r[1], z: r[2], radius: 6, height: 4 }); } // (étape 201 : 1re fois)
    inspected = foe ? (foe.kind === 'tower' || foe.kind === 'army' ? { ...foe, owner: hit.owner } : foe) : null; // (étape 222 : une armée ennemie aussi)
  };
  /**
   * Plusieurs armées vers (x, z) — étape 161 : toutes vers le MÊME point (leurs chemins convergent, un seul rond d'arrivée) ;
   * le serveur décale celles qui se touchent une fois arrivées (elles ne se chevauchent jamais à l'arrêt).
   */
  function formationMove(ids, x, z) {
    for (const id of ids) onMoveArmy?.(id, Math.round(x * 100) / 100, Math.round(z * 100) / 100, { group: true });
  }
  const onKey = (e) => { if (e.key !== 'Escape') return; if (pillageMode) { exitPillageMode(); return; } if (blazeMode) { exitBlazeMode(); return; } if (invisMode) { exitInvisMode(); return; } if (stormMode) { exitStormMode(); return; } if (shieldMode) { exitShieldMode(); return; } if (nukeMode) exitNukeMode(); else if (mineMode) exitMineMode(); else if (towerMode) exitTowerMode(); else if (repairMode) exitRepair(); else select(null); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onBoxMove);
  canvas.addEventListener('pointerup', onUp);
  // Étape 401 : DOUBLE-CLIC sur une de mes armées — toutes mes armées de ce type (obscures à part) visibles à l'écran sont sélectionnées
  const _dbl = new THREE.Vector3();
  const onDblClick = (e) => {
    if (!canAct() || repairMode || towerMode || mineMode || nukeMode || shieldMode || stormMode || invisMode || blazeMode || pillageMode) return;
    const m = mineAt(labels.targetAt(e.clientX, e.clientY));
    if (m?.kind !== 'army') return;
    const a0 = armyList.find((q) => q.id === m.id);
    if (!a0) return;
    const nowMs = clock(), k0 = kindOf(a0);
    const ids = armyList.filter((q) => q.owner === myId && !isConvoy(q) && kindOf(q) === k0 && !!q.dark === !!a0.dark && armies.isShown(q.id)).filter((q) => {
      const p = armies.positionOf(q.id, nowMs);
      if (!p) return false;
      _dbl.set(p.x, GROUND_Y + 1, p.z).project(camera);
      return Math.abs(_dbl.x) <= 1 && Math.abs(_dbl.y) <= 1 && _dbl.z <= 1; // (dans le champ de la caméra)
    }).map((q) => q.id);
    if (!ids.includes(a0.id)) ids.unshift(a0.id);
    selectArmies(ids);
  };
  canvas.addEventListener('dblclick', onDblClick);
  // Le cadre est annulé si l'on quitte la page (autre onglet, autre fenêtre) ou si la souris est perdue
  const cancelBox = () => { if (downAt?.box) canvas.releasePointerCapture?.(downAt.id); downAt = null; boxEl.hidden = true; };
  const onHidden = () => { if (document.hidden) cancelBox(); };
  canvas.addEventListener('pointercancel', cancelBox);
  canvas.addEventListener('lostpointercapture', (e) => { if (downAt?.box && e.pointerId === downAt.id) { downAt = null; boxEl.hidden = true; } });
  window.addEventListener('blur', cancelBox);
  document.addEventListener('visibilitychange', onHidden);

  // ----- Plein écran (étape 229 : une simple icône, tout à gauche, avant la pause ; elle change en plein écran) -----
  const fsTarget = document.documentElement;
  const fsSupported = !!(fsTarget.requestFullscreen || fsTarget.webkitRequestFullscreen);
  const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const fsBtn = document.createElement('button');
  fsBtn.type = 'button';
  fsBtn.className = 'dn-volume-btn dn-fs-btn';
  fsBtn.hidden = !fsSupported; // (iPhone : pas de plein écran possible)
  let fsShown = null;
  const fsLabel = () => { // (aussi appelée à chaque image : l'événement « fullscreenchange » arrive parfois en retard)
    const on = !!fsElement();
    if (on === fsShown) return;
    fsShown = on;
    fsBtn.innerHTML = on
      ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    fsBtn.title = on ? 'Quitter le plein écran' : 'Plein écran';
    fsBtn.setAttribute('aria-label', fsBtn.title);
    fsBtn.classList.toggle('is-on', on);
  };
  fsBtn.addEventListener('click', () => {
    if (fsElement()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
    else (fsTarget.requestFullscreen ?? fsTarget.webkitRequestFullscreen)?.call(fsTarget)?.catch?.(() => notify('Le plein écran n\'est pas disponible ici.'));
  });
  fsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('fullscreenchange', fsLabel);
  document.addEventListener('webkitfullscreenchange', fsLabel);
  fsLabel();
  topRow.prepend(fsBtn); // (étape 229 : en haut à gauche, avant la pause et le son ; plus à droite)
  window.addEventListener('keydown', onKey);
  // Étape 251 : messages entre joueurs (Entrée : écrire ; Tab : aux alliés / à tous)
  const chat = createChat({ container, anchor: bottomLeft, onSend: (text, scope) => onChat?.(text, scope), colorOf: (id) => colorFor(spawnOf[id] ?? 1), isMe: (id) => id === myId });

  /** Position d'une cible de combat (clé « center:id », « exploit:index » ou « army:id »), ou null. */
  function targetPosition(key, nowMs) {
    const i = key.indexOf(':');
    const kind = key.slice(0, i), ref = key.slice(i + 1);
    if (kind === 'center') return placement.zoneOf(ref);
    if (kind === 'exploit' || kind === 'boulder') { const r = resList[Number(ref)]; return r ? [r[1], r[2]] : null; }
    if (kind === 'rock') { const k = ROCKS[Number(ref)]; return k ? [k.x, k.z] : null; }
    if (kind === 'decor') { const k = DECOR[Number(ref)]; return k ? [k.x, k.z] : null; } // (étape 281)
    if (kind === 'relic') { const q = relics.positionOf(Number(ref)); return q ? [q.x, q.z] : null; } // (étape 279)
    if (kind === 'army') { const p = armies.positionOf(Number(ref), nowMs); return p ? [p.x, p.z] : null; }
    if (kind === 'tower') { const t = towers.positionOf(Number(ref)); return t ? [t.x, t.z] : null; }
    if (kind === 'mine') { const m = mines.positionOf(Number(ref)); return m ? [m.x, m.z] : null; }
    return null;
  }

  // ----- Étape 198 : panneau « Unité / bâtiment » : informations et vue de l'élément sélectionné -----
  let panelTarget = null;
  const ownerOfTarget = (t) => (t.kind === 'center' ? t.id : t.kind === 'exploit' ? exploited[t.index] : t.kind === 'tower' ? towerList.find((q) => q.id === t.id)?.owner
    : t.kind === 'mine' ? mineList.find((q) => q.id === t.id)?.owner : t.kind === 'army' ? armyList.find((q) => q.id === t.id)?.owner : undefined);
  const whoText = (o) => (o === undefined || o === null ? null : `${nameOfId[o] ?? 'Joueur'}${o === myId ? ' (toi)' : isAlly(o) ? ' (allié)' : ''}`); // (étape 389 : sans le Dieu-roi)
  const EXPLOITED_IMAGE = { forest: 'forestCut', coal: 'coalMine', oil: 'oilPump', uranium: 'nuclearPlant', crystal: 'crystalDrill' }; // (étape 269 : la foreuse à cristaux)
  /** La sorte d'image (unit-images.js) d'un élément sélectionné. */
  function imageOf(t) {
    if (t.kind === 'army') { const a = armyList.find((q) => q.id === t.id); return isConvoy(a) ? 'workers' : kindOf(a) === 'ancient' ? 'ancient' : `${kindOf(a)}${a?.dark ? '-dark' : ''}`; } // (étape 462 : la tourelle ancienne — l'image de la tourelle, en attendant la sienne) // (étape 273 : obscure)
    if (t.kind === 'tower') { const tw = towerList.find((q) => q.id === t.id); return isBarracks(tw) ? `barracks-${tw.dark ? 'dark-' : ''}${barracksLevel(ecoAll[tw.owner])}` : 'tower'; } // (étape 212 : selon le niveau)
    if (t.kind === 'center') return `center-${Math.max(0, (ecoAll[t.id]?.ccLevel ?? 1) - 1)}`;
    if (t.kind === 'exploit') { const type = resList[t.index]?.[0]; return exploited[t.index] !== undefined ? EXPLOITED_IMAGE[type] ?? type : type; }
    if (t.kind === 'decor') return `decor-${DECOR[t.index]?.kind}`; // (étape 316 : les monuments neutres)
    if (t.kind === 'relic') return null; // (étape 281 : pas encore de miniature)
    return t.kind; // center, mine, boulder, rock
  }
  /** Étape 517 : le niveau d'une tourelle mécanique et, si elle est à moi, « +1 niveau » — affichés en bas de sa miniature. */
  function turretLevelOf(a) {
    const level = a.level ?? 1;
    const order = buildList.find((b) => b.kind === 'recruit' && b.ref === a.id) ?? null;
    const queued = order?.count ?? 0, next = level + queued;
    const out = { text: `Niv. ${level}${queued ? ` (+${queued})` : ''}`, up: null };
    if (a.owner !== myId || !canAct()) return out;
    const p = armies.positionOf(a.id, clock());
    const inZone = !!p && inMyZone(p.x, p.z);
    const pr = priceInfo(TURRET_LEVEL_COST);
    const progress = order && order.per > 0 ? Math.max(0, Math.min(1, (clock() - order.from) / order.per)) : null;
    // (étape 538 : le bouton — le niveau actuel et, s'il y en a, les niveaux en attente : « Niveau 3 - (15 en attente) »)
    const lvLabel = `Niveau ${level}${queued ? ` - (${queued} en attente)` : ''}`;
    if (next >= TURRET_MAX_LEVEL) out.up = { label: queued ? lvLabel : 'Niveau max', disabled: true, title: `Niveau ${TURRET_MAX_LEVEL} au plus`, progress };
    else out.up = { label: lvLabel, disabled: pr.missing.length > 0 || !inZone, progress,
      title: !inZone ? 'La tourelle doit être dans ta zone d\'influence (centre, tour ou caserne)' : pr.missing.length ? pr.reason : `+1 niveau : ${pr.text} (+${turretDamage(next + 1) - turretDamage(next)} dégâts par salve)`,
      onClick: () => onTurretLevel?.(a.id) };
    return out;
  }
  function panelInfo(t) {
    if (!t) return null;
    if (t.kind === 'group') { // (étape 201 : plusieurs armées : seulement la plus avancée — canonniers avant saboteurs avant guerriers…)
      const list = t.ids.map((id) => armyList.find((q) => q.id === id)).filter(Boolean);
      if (!list.length) return null;
      const top = list.reduce((b, a) => (armyRank(a) > armyRank(b) ? a : b), list[0]);
      const info = panelInfo({ kind: 'army', id: top.id, owner: top.owner });
      // (étape 582 : plus de « N armées sélectionnées » — elles sont dans le panneau « Armée »)
      return info;
    }
    const info = labels.infoOf(t);
    if (!info) return null;
    const o = ownerOfTarget(t);
    let stars = ''; // (étape 508 : le niveau du centre, en étoiles, sous le nom)
    let name = o !== undefined && nameOfId[o] ? info.title.replace(`${nameOfId[o]} — `, '') : info.title;
    if (t.kind === 'center') { const lv = ecoAll[t.id]?.ccLevel ?? 1; name = 'CDC'; stars = ccStars(lv); } // (étape 508 : le niveau seulement en étoiles — niv. 0 : aucune ; étape 509 : « CDC », les étoiles à droite) // (étape 389 : son niveau dans le nom ; étape 390 : + ses étoiles)
    const lines = [], status = []; // (étape 489 : status — des pastilles sous les PV)
    let hp = info.hp;
    if (t.kind === 'army') {
      const a = armyList.find((q) => q.id === t.id);
      if (a) {
        if (a.hp !== undefined) hp = { hp: a.hp, max: a.maxHp ?? a.hp };
        // Étape 518 : les statistiques d'une unité — ses PV actuels, puis ses dégâts (un simple nombre ; rien si elle n'en fait pas)
        if (hp) lines.push(`${Math.max(0, Math.ceil(hp.hp))} PV`); // (étape 525 : « 3000 PV », avec un espace)
        const dmg = isConvoy(a) ? 0 : damageOf(a, ecoAll[a.owner]);
        if (dmg > 0) lines.push(`Dégâts : ${fmtDamage(dmg)}`);
        if (a.burnUntil > clock()) status.push({ text: `🔥 Brûlure · ${Math.ceil((a.burnUntil - clock()) / 1000)} s`, tone: 'burn' }); // (étape 489 : Kleomène)
      }
    } else if (t.kind === 'center') { /* (étape 389 : le niveau est dans le nom ; rien d'autre sous les PV) */ }
    else if (t.kind === 'exploit' && o === undefined) lines.push('Ressource libre'); // (étape 421 ; étape 565 : plus de « Exploitée par … » — le joueur est dans le titre)
    // Étape 558 : un objet neutre — ses PV et ce qu'il rapporte (plus de description) ; le rocher sur gisement : ses PV seuls
    else if (t.kind === 'boulder' || t.kind === 'rock' || t.kind === 'decor' || t.kind === 'relic') {
      if (hp) lines.push(`${Math.max(0, Math.ceil(hp.hp))} PV`);
      if (t.kind === 'rock') lines.push(`Gains : ${ROCK_WOOD[0]} à ${ROCK_WOOD[1]} bois`);
      else if (t.kind === 'decor') lines.push(`Gains : ${lootText(NIGHT_DECOR[DECOR[t.index]?.kind]?.crystal)}`);
      else if (t.kind === 'relic') lines.push(`Gains : ${lootText(NIGHT_RELICS.types[relics.dataOf(t.id)?.type]?.crystal)}`);
    }
    const ak = t.kind === 'army' ? kindOf(armyList.find((q) => q.id === t.id)) : null;
    if (info.tag && t.kind !== 'center' && t.kind !== 'army' && !(t.kind === 'exploit' && buildingOf('exploit', t.index))) lines.push(...info.tag.split('\n')); // (étape 518 : une unité — seulement ses PV et ses dégâts)
    if (t.kind === 'mine') lines.splice(0, lines.length, `Dégâts : ${MINE_DAMAGE}`); // (étape 438 : la mine enterrée ; étape 518 : le nombre seul)
    if ((t.kind === 'center' || t.kind === 'tower' || t.kind === 'exploit') && hp) lines.unshift(`${Math.max(0, Math.ceil(hp.hp))} PV`); // (étape 537 : les bâtiments aussi — leurs PV, comme les unités)
    const neutral = t.kind === 'boulder' || t.kind === 'rock' || t.kind === 'decor' || t.kind === 'relic';
    const reserve = t.kind === 'exploit' && resList[t.index] ? (resources.isExhausted(t.index) ? 0 : Math.max(0, Math.min(1, reserveLeft(t.index) / NODE_RESERVE))) : null; // (étape 421 : la jauge de réserve)
    const reserveText = reserve === null ? null : `${Math.max(0, Math.floor(resources.isExhausted(t.index) ? 0 : reserveLeft(t.index))).toLocaleString('fr-FR')} disponibles`; // (étape 539 : le nombre, sous la jauge)
    const tl = t.kind === 'army' && ['turret'].includes(ak) ? turretLevelOf(armyList.find((q) => q.id === t.id)) : null; // (étape 517)
    const hpBar = !['infantry', 'saboteur', 'archer'].includes(ak); // (étape 520 : guerriers, pilleurs, canonniers — leurs PV changent sans cesse : pas de jauge)
    return { title: name, stars, level: tl, hpBar, image: imageOf(t), badge: t.kind === 'decor' && !isDark() ? 'Indestructible' : null, // (étape 569 : la pastille sur la miniature)
      foeTeam: o != null && o !== myId && !isAlly(o) && !neutral ? teamOfId[o] ?? null : null, // (étape 589 : le portrait du Dieu-roi ennemi)
      owner: neutral ? 'Neutre' : t.kind === 'exploit' ? null : whoText(o), color: info.color, hp, lines, status, reserve, reserveText, note: t.kind === 'center' || neutral ? null : info.note }; // (étape 441 : le rocher — sa phrase est dans les lignes, en blanc)
  }
  /** Cercle de sélection et ordres de marche de mes armées (à chaque image). */
  function updateArmyOverlays(seconds, dt, nowMs) {
    const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
    let sel = selectedArmy !== null ? armies.positionOf(selectedArmy, nowMs) : null;
    if (selectedOther?.kind === 'center') { const c = placement.zoneOf(myId); sel = c ? { x: c[0], z: c[1] } : null; }
    if (selectedOther?.kind === 'exploit') {
      const r = resList[selectedOther.index];
      if (exploited[selectedOther.index] !== myId) selectedOther = null; // exploitation détruite ou arrêtée
      else sel = r ? { x: r[1], z: r[2] } : null;
    }
    if (selectedOther?.kind === 'node') { // (étape 160 : ressource libre — devenue mon exploitation, elle reste sélectionnée comme telle)
      const i = selectedOther.index, r = resList[i];
      if (!r) selectedOther = null; // (étape 170 : épuisée)
      else if (exploited[i] === myId) selectedOther = { kind: 'exploit', index: i };
      else if (hpState.exploits?.[i] !== undefined) selectedOther = null; // bâtie par un autre joueur
      sel = r ? { x: r[1], z: r[2] } : null;
    }
    if (selectedOther?.kind === 'boulder') { // (étape 198 : détruit, la ressource libérée reste sélectionnée)
      const i = selectedOther.index, r = resList[i];
      if (!r) selectedOther = null;
      else if (!(boulderHp[i] > 0)) selectedOther = { kind: 'node', index: i };
      sel = r ? { x: r[1], z: r[2] } : null;
    }
    if (selectedOther?.kind === 'rock') { // (étape 201 : rocher du décor ; détruit : plus rien de sélectionné)
      const k = ROCKS[selectedOther.index];
      if (!rockAlive(selectedOther.index)) selectedOther = null;
      sel = selectedOther && k ? { x: k.x, z: k.z } : null;
    }
    if (selectedOther?.kind === 'decor') { // (étape 281 : la statue, des ruines ; brisées : plus rien de sélectionné)
      const k = DECOR[selectedOther.index];
      if (!decorAlive(selectedOther.index)) selectedOther = null;
      sel = selectedOther && k ? { x: k.x, z: k.z } : null;
    }
    if (selectedOther?.kind === 'relic') { // (étape 281 : un objet de la nuit ; brisé ou disparu : plus rien de sélectionné)
      sel = relics.has(selectedOther.id) ? relics.positionOf(selectedOther.id) : null;
      if (!sel) selectedOther = null;
    }
    if (selectedOther?.kind === 'tower') {
      sel = towers.positionOf(selectedOther.id);
      if (!sel) selectedOther = null; // tour détruite
    }
    if (selectedOther?.kind === 'mine') {
      sel = mines.positionOf(selectedOther.id);
      if (!sel) selectedOther = null; // mine explosée
    }
    // Élément sélectionné : couleurs vives, légèrement transparent, et son étiquette reste affichée
    const myColor = colorFor(spawnOf[myId]);
    const group = groupArmies.map((id) => ({ id, p: armies.positionOf(id, nowMs) })).filter((q) => q.p);
    // (étape 201 : plus de surbrillance ni de transparence de l'asset sélectionné : seulement le disque au sol)
    // Disque de sélection au sol, plein, à ma couleur (rien à voir avec la zone d'influence)
    const invisible = (id) => !!armyList.find((a) => a.id === id)?.invisible; // (étape 482 : une unité invisible — un cercle creux)
    // (étape 485 : une armée invisible n'a pas de cercle : ses bords s'illuminent à ma couleur — armies.setSelected)
    armies.setSelected(new Set([...group.map((q) => q.id), ...(selectedArmy !== null ? [selectedArmy] : [])]), myColor);
    const discs = group.filter((q) => !invisible(q.id)).map((q) => ({ x: q.p.x, z: q.p.z, r: armySelR(q.id) })); // (étape 213 : à la taille de l'armée ; étape 308 : juste autour)
    if (sel && !(selectedArmy !== null && invisible(selectedArmy))) discs.push({ x: sel.x, z: sel.z, r: selectedArmy !== null ? armySelR(selectedArmy) : selRadius(selectedOther, myId) }); // (étape 308 : juste autour de l'asset)
    selDisc.show(discs, myColor);
    if (inspected && !inspectedAlive()) inspected = null; // (détruit, ou plus à un adversaire)
    { // Étape 571 : un élément qui repasse sous le brouillard de guerre n'est plus inspecté ni sélectionné (ni PV, ni miniature)
      const fogged = (key) => { const p = targetPosition(key, nowMs); return !!p && !fow.visibleAt(p[0], p[1]); };
      if (inspected && fogged(`${inspected.kind}:${inspected.id ?? inspected.index}`)) inspected = null;
      const so = selectedOther;
      if (so && ['node', 'boulder', 'rock', 'decor', 'relic'].includes(so.kind) && fogged(`${so.kind === 'node' ? 'exploit' : so.kind}:${so.id ?? so.index}`)) select(null);
    }
    // Étape 222 : un élément adverse inspecté a lui aussi son disque, à la couleur de son joueur (on ne peut rien en faire)
    const foeDiscOf = (q) => {
      if (!q) return null;
      if (q.kind === 'army') { const p = armies.positionOf(q.id, nowMs); return p && { x: p.x, z: p.z, r: armySelR(q.id), owner: q.owner }; }
      if (q.kind === 'center') { const c = placement.zoneOf(q.id); return c && { x: c[0], z: c[1], r: selRadius({ kind: 'center' }, q.id), owner: q.id }; }
      if (q.kind === 'tower') { const t = towerList.find((w) => w.id === q.id), p = towers.positionOf(q.id); return t && p && { x: p.x, z: p.z, r: selRadius({ kind: 'tower', id: q.id }, t.owner), owner: t.owner }; }
      if (q.kind === 'exploit') { const r = resList[q.index]; return r && { x: r[1], z: r[2], r: selRadius({ kind: 'exploit' }), owner: exploited[q.index] }; }
      if (q.kind === 'mine') { const p = mines.positionOf(q.id), m = mineList.find((w) => w.id === q.id); return p && { x: p.x, z: p.z, r: selRadius({ kind: 'mine' }), owner: m?.owner }; }
      return null;
    };
    const fd = foeDiscOf(inspected);
    if (fd && !(inspected?.kind === 'army' && invisible(inspected.id))) foeDisc.show([fd], colorFor(spawnOf[fd.owner])); else foeDisc.hide(); // (étape 485 : pas de cercle sous une unité invisible)
    // Étape 198 : plus d'étiquette sur la carte pour ce qui est sélectionné : tout va dans le panneau « Unité / bâtiment »
    labels.setPinned(null);
    panelTarget = !sel ? (groupArmies.length > 1 ? { kind: 'group', ids: groupArmies } : inspected) : selectedArmy !== null ? { kind: 'army', id: selectedArmy, owner: myId }
      : selectedOther.kind === 'center' ? { kind: 'center', id: myId }
        : selectedOther.kind === 'tower' ? { kind: 'tower', id: selectedOther.id, owner: myId }
          : selectedOther.kind === 'mine' ? { kind: 'mine', id: selectedOther.id }
            : selectedOther.kind === 'boulder' || selectedOther.kind === 'rock' || selectedOther.kind === 'decor' ? { kind: selectedOther.kind, index: selectedOther.index }
              : selectedOther.kind === 'relic' ? { kind: 'relic', id: selectedOther.id } : { kind: 'exploit', index: selectedOther.index }; // (une ressource libre : sa production)
    if (panelTarget?.kind === 'group' && sel) panelTarget = null;
    // Étape 505 : rien de sélectionné (début de partie, Échap, élément disparu) : le panneau montre mon centre de commandement
    let shownInfo = panelInfo(panelTarget);
    if (!shownInfo && !fallen.has(myId) && !eliminated.has(myId) && placement.zoneOf(myId)) { panelTarget = { kind: 'center', id: myId }; shownInfo = panelInfo(panelTarget); }
    infoPanel.show(shownInfo);
    armySelPanel.update(selectedArmyIds().map((id) => armyList.find((q) => q.id === id)).filter((a) => a && armies.isShown(a.id)) // (étape 581 : une miniature par armée sélectionnée)
      .map((a) => ({ id: a.id, kind: kindOf(a), image: imageOf({ kind: 'army', id: a.id }), title: `${armyLabel(a.id)} · ${a.men ?? 1} ${(a.men ?? 1) > 1 ? 'unités' : 'unité'}` })));
    // Zone d'influence (ce que l'armée peut attaquer) : armée survolée, sinon l'armée sélectionnée
    const shownArmy = hoveredArmy ?? selectedArmy;
    const ra = shownArmy !== null ? armyList.find((a) => a.id === shownArmy) : null;
    const noRing = ra && ['infantry', 'saboteur', 'messenger'].includes(kindOf(ra)); // (étape 423 : guerriers, pilleurs, messager : pas de zone affichée)
    const rp = ra && !noRing && isAlly(ra.owner) ? armies.positionOf(ra.id, nowMs) : null; // (étape 574 : pas la zone d'une armée adverse)
    if (rp) rangeRing.show(rp.x, rp.z, armyRange(ra, ecoAll[ra.owner]), colorFor(spawnOf[ra.owner]), ppm); // canonniers : plus grande
    else rangeRing.hide();
    rangeRing.update(seconds, dt);
    // Saboteurs (avec l'amélioration « Sabotage ») : leur zone de sabotage, 20 m plus loin, en rouge et en trait continu
    sabotageRing.hide(); // (étape 288 : plus de sabotage)
    sabotageRing.update(seconds, dt);
    // Combat : éclats gris autour des armées qui combattent et de leur cible
    for (const a of armyList) {
      // Tourelle mécanique : sa tête reste verrouillée sur sa cible (étape 105), qu'elle attaque sur ordre ou toute seule
      { // (étape 225 : toutes les armées — elles se tournent face à ce qu'elles attaquent ; la tourelle, sa tête)
        const key = a.engaged ?? (a.target ? (a.target.index !== undefined ? `${a.target.kind}:${a.target.index}` : `${a.target.kind}:${a.target.id}`) : null);
        const q = key ? targetPosition(key, nowMs) : null;
        const gun = kindOf(a) === 'turret' || kindOf(a) === 'ancient'; // (étape 462)
        const p = q && !gun ? armies.positionOf(a.id, nowMs) : null;
        if (q && (gun || (p && (!a.path?.length || p.arrived || Math.hypot(q[0] - p.x, q[1] - p.z) < 25)))) armies.aimTurret(a.id, q[0], q[1]); // (en route vers une cible lointaine : face à sa marche)
      }
      if (!a.engaged || pausedAtLocal !== null || isArcher(a) || kindOf(a) === 'turret' || kindOf(a) === 'ancient') continue; // canonniers et tourelle : seulement leurs tirs
      const p = armies.positionOf(a.id, nowMs);
      const q = targetPosition(a.engaged, nowMs);
      if (p) effects.emitCombat(`a${a.id}`, p.x, p.z, dt);
      if (q) effects.emitCombat(`t${a.id}`, q[0], q[1], dt);
    }
    const list = [];
    // Étape 580 : le rayon de l'arc sous une cible attaquée — une armée : comme sa sélection ; un bâtiment : son emprise
    const targetRingR = (t) => (t.kind === 'army' ? armySelR(t.id) : ({ center: 6.2, tower: 4.4, exploit: 5, boulder: 5, mine: 2, rock: 4, decor: 5, relic: 2.5 }[t.kind] ?? 4.6) * 0.85);
    for (const a of armyList) { // (étape 580 : une armée arrivée qui attaque sa cible : l'arc reste sous la cible)
      if (a.owner !== myId || !a.target || isConvoy(a)) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (!p || (a.path?.length && !p.arrived) || a.paused?.path?.length) continue; // (en marche : plus bas)
      const key = a.target.index !== undefined ? `${a.target.kind}:${a.target.index}` : `${a.target.kind}:${a.target.id}`;
      const at = targetPosition(key, nowMs);
      if (at && fow.visibleAt(at[0], at[1])) list.push({ id: a.id, points: [[p.x, p.z], at], color: colorFor(spawnOf[myId]), target: at, r: targetRingR(a.target) }); // (pas sous le brouillard)
    }
    for (const a of armyList) {
      if (a.owner !== myId || !a.path?.length) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (p && a.paused?.path?.length) { list.push({ id: a.id, points: [[p.x, p.z], ...a.paused.path], color: colorFor(spawnOf[myId]) }); continue; } // (étape 165 : elle laisse passer une autre armée : son ordre reste affiché)
      if (!p || p.arrived) continue;
      if (isConvoy(a)) continue; // (étape 304 : un convoi d'ouvriers qui part construire : ni cercle ni pointillé)
      // Étape 161 : en attaque, le rond d'arrivée est SOUS la cible (bâtiment ou armée ennemie), à la taille de son emprise
      const key = a.target ? (a.target.index !== undefined ? `${a.target.kind}:${a.target.index}` : `${a.target.kind}:${a.target.id}`) : null;
      let at = key ? targetPosition(key, nowMs) : null;
      let r = a.target ? targetRingR(a.target) : null; // (étape 580 : l'arc de sélection, au contact de la cible avec le sol)
      // Étape 163 : convoi d'ouvriers — le rond est au centre exact du bâtiment à construire (exploitation, tour, caserne)
      if (isConvoy(a)) {
        const res = a.convoy?.index !== undefined ? resList[a.convoy.index] : null;
        const tw = a.convoy?.tower != null ? towerList.find((q) => q.id === a.convoy.tower) : null;
        at = res ? [res[1], res[2]] : tw ? [tw.x, tw.z] : null;
        r = res ? 5 : 4.4;
      }
      list.push({ id: a.id, points: [[p.x, p.z], ...a.path.slice(p.leg), ...(at ? [at] : [])], color: colorFor(spawnOf[myId]), ...(at && { target: at, r }) }); // (le pointillé va jusque sous la cible)
    }
    // Étape 361 : mes bâtiments commandés — ouvriers en route, puis chantier : le sceau de marche posé à leur emplacement, à leur taille
    for (const t of towerList) {
      if (t.owner !== myId || !(t.awaiting || buildingOf('tower', t.id) || buildingOf('barracks', t.id))) continue;
      list.push({ id: `site-t${t.id}`, points: [[t.x, t.z]], color: colorFor(spawnOf[myId]), site: true, r: isBarracks(t) ? barracksFootprint(barracksLevel(eco)) : TOWER_RADIUS });
    }
    for (const [index, owner] of Object.entries(exploited)) {
      const res = resList[index];
      if (owner !== myId || !res || !(hpState.exploits?.[index] === undefined || buildingOf('exploit', Number(index)))) continue;
      list.push({ id: `site-e${index}`, points: [[res[1], res[2]]], color: colorFor(spawnOf[myId]), site: true, r: exploitSolid(res[0]).r ?? 3.5 });
    }
    for (const t of towerList) { // (étape 162 : mes casernes en marche : leur chemin et leur point d'arrivée)
      if (t.owner !== myId || !t.path?.length || t.ax === undefined) continue;
      const p = armyPosAt({ x: t.ax, z: t.az, path: t.path, at: t.at, speed: t.speed ?? BARRACKS_SPEED }, nowMs);
      if (!p.arrived) list.push({ id: `bk${t.id}`, points: [[p.x, p.z], ...t.path.slice(p.leg)], color: colorFor(spawnOf[myId]) });
    }
    orders.update(list, seconds);
  }

  let lastMenuRefresh = 0;
  /** Étape 386 : quel élément à moi est sélectionné (ses actions vont dans le panneau), ou null. */
  function panelKeyNow() {
    // (étape 535 : la pause ne vide plus le panneau — ses actions y restent affichées, mais ne se cliquent pas : updatePause)
    if (!started || over || eliminated.has(myId)) return null;
    if (groupArmies.length > 1) { // (étape 588 : plusieurs armées du MÊME type — obscures comprises : leurs capacités, ensemble)
      const list = groupArmies.map((id) => armyList.find((a) => a.id === id && a.owner === myId && !isConvoy(a))).filter(Boolean);
      const k0 = list.length ? kindOf(list[0]) : null;
      return list.length > 1 && list.every((a) => kindOf(a) === k0) ? `army:${list[0].id}:g${list.map((a) => a.id).join('-')}` : null;
    }
    if (selectedArmy === null && !selectedOther && !inspected) return fallen.has(myId) ? null : 'center'; // (étape 505 : rien de sélectionné — le centre affiché, ses actions aussi)
    if (selectedArmy !== null) return armyList.some((a) => a.id === selectedArmy && a.owner === myId && !isConvoy(a)) ? `army:${selectedArmy}` : null;
    const o = selectedOther;
    if (o?.kind === 'center') return fallen.has(myId) ? null : 'center';
    if (o?.kind === 'tower') { const t = towerList.find((q) => q.id === o.id); return t && t.owner === myId ? `${isBarracks(t) ? 'barracks' : 'tower'}:${t.id}` : null; }
    if (o?.kind === 'exploit') return null; // (étape 565 : mon exploitation — en construction ou terminée — n'a pas d'actions à droite)
    if (o?.kind === 'mine') return mineList.some((m) => m.id === o.id && m.owner === myId) ? `mine:${o.id}` : null;
    return null;
  }
  function syncPanel(now) {
    const k = panelKeyNow();
    if (k !== panelKey) {
      panelKey = k; panelBuild = null;
      if (!k) { pmenu.hide(); return; }
      const [kind, ref] = k.split(':');
      if (kind === 'army') armyMenu(0, 0, Number(ref));
      else if (kind === 'center') centerMenu(0, 0);
      else if (kind === 'tower') centerMenu(0, 0, { kind: 'tower', id: Number(ref) });
      else if (kind === 'barracks') barracksMenu(0, 0, Number(ref));
      else if (kind === 'mine') mineMenu(0, 0, Number(ref));
      else if (kind === 'exploit') { const r = resList[Number(ref)]; if (r) { panelBuild = () => resourceMenu({ kind: 'resource', index: Number(ref), type: r[0] }); pmenu.show(panelBuild()); } }
      lastPanelRefresh = now;
      return;
    }
    if (panelBuild && pmenu.isOpen() && now - lastPanelRefresh > 200) { lastPanelRefresh = now; pmenu.update(panelBuild()); } // (les productions avancent en direct)
  }
  function updateZoneRing(seconds, dt) {
    // Zone d'influence d'un centre : au survol, et en permanence quand mon centre est sélectionné
    // Étape 260 : un de mes bâtiments à zone (centre, tour, caserne) sélectionné ou survolé : toujours la zone GÉNÉRALE de ma base
    // (le centre et toutes mes tours et casernes, un seul contour) — c'est elle qui compte
    const myTowerPicked = (selectedOther?.kind === 'tower' && towerList.some((t) => t.id === selectedOther.id && t.owner === myId))
      || (hoveredTower !== null && towerList.some((t) => t.id === hoveredTower && t.owner === myId));
    const myBase = selectedOther?.kind === 'center' || towerMode || myTowerPicked;
    // (étape 574 : on ne voit que sa zone d'influence et celles de ses alliés — plus celles des autres joueurs)
    const who = (hoveredCenter !== null && isAlly(hoveredCenter) ? hoveredCenter : null) ?? (myBase ? myId : null); // (pose d'une tour : où la mettre)
    const c = who ? placement.zoneOf(who) : null;
    if (c) {
      const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
      ring.show(c[0], c[1], liveRadius(who), colorFor(spawnOf[who]), ppm);
    } else ring.hide();
    ring.update(seconds, dt);
    updateHatch(dt); // (étape 590)
    // Zones des tours d'influence : la tour survolée ; toutes les miennes quand mon centre ou une de mes tours est sélectionné,
    // pendant la pose d'une tour et en mode réparation
    const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
    const mineAll = towerMode || repairMode || myBase || hoveredCenter === myId;
    const shown = towerList.filter((t) => (t.id === hoveredTower && isAlly(t.owner)) || (mineAll && t.owner === myId)); // (étape 574 : pas les tours adverses)
    while (towerRings.length < shown.length) towerRings.push(createZoneRing({ scene, groundY: GROUND_Y, influence: true }));
    // Étape 145 : un seul contour pour toute la zone d'un joueur (centre, tours, casernes) — l'intérieur des intersections est caché
    const circles = c ? [{ owner: who, x: c[0], z: c[1], r: liveRadius(who), ring }] : [];
    towerRings.forEach((r, i) => {
      const t = shown[i];
      if (t) {
        const R = Math.max(0.3, towerRangeAt(t, ecoAll[t.owner], clock()));
        r.show(t.x, t.z, R, colorFor(spawnOf[t.owner]), ppm); // (une tour replacée regrandit)
        circles.push({ owner: t.owner, x: t.x, z: t.z, r: R, ring: r });
      } else r.hide();
      r.update(seconds, dt);
    });
    for (const e of circles) e.ring.setOthers(circles.filter((o) => o !== e && o.owner === e.owner).map((o) => [o.x, o.z, o.r]));
    if (!c) ring.setOthers([]);
  }
  const towerRings = [];
  // Étape 590 : pendant la pose d'une tour ou d'une caserne — les zones NON CONSTRUCTIBLES de ma zone d'influence, hachurées à ma
  // couleur : la réserve de chaque centre (son évolution jusqu'au niveau 5), les ressources, les cristaux, les tours et casernes
  const hatch = createHatchZones({ scene, groundY: GROUND_Y });
  let hatchAt = -Infinity;
  function updateHatch(dt) {
    const on = towerMode && towerMode !== 'center';
    if (!on) hatch.hide();
    else if (performance.now() - hatchAt > 250) { // (4 fois par seconde : les tours et les centres bougent peu)
      hatchAt = performance.now();
      const mine = influenceOf(myId);
      const near = (x, z, r) => mine.some((q) => Math.hypot(x - q.x, z - q.z) <= q.R + r);
      const list = [];
      const add = (x, z, r) => { if (near(x, z, r)) list.push({ x, z, r: r + 0.3 }); };
      for (const id of Object.keys(nameOfId)) { if (eliminated.has(id)) continue; const c = placement.zoneOf(id); if (c) add(c[0], c[1], CENTER_RESERVE); }
      for (const r of resList) if (r) add(r[1], r[2], ZONE_RADIUS);
      for (const [x, z] of CRYSTAL_SPOTS) add(x, z, ZONE_RADIUS);
      for (const t of towerList) add(t.x, t.z, isBarracks(t) ? barracksFootprint(barracksLevel(ecoAll[t.owner])) : TOWER_RADIUS);
      hatch.show(list, colorFor(spawnOf[myId]));
    }
    hatch.update(dt);
  }

  // ----- Pose d'une tour d'influence : un fantôme suit le curseur (rouge si l'emplacement est impossible) -----
  let centerPointer = null; // (étape 448 : la pose d'un centre reconstruit — le point visé)
  let towerMode = false; // false | 'tower' | 'barracks' (étape 133 : les casernes se posent de la même façon)
  /** Même vérification que le serveur : dans ma zone d'influence, sur la terre, sans toucher ressources, centres et tours. */
  function towerSpotValid(x, z) {
    return towerSpotOk(x, z, influenceOf(myId), {
      nodes: resList.filter(Boolean).map(([, rx, rz]) => [rx, rz]),
      centers: Object.keys(nameOfId).filter((id) => !eliminated.has(id)).map((id) => { const c = placement.zoneOf(id); return c ? [c[0], c[1], CENTER_RESERVE] : null; } /* (étape 366 : la zone réservée du centre) */).filter(Boolean), // (étape 212 : leur taille)
      towers: towerList.map((t) => [t.x, t.z, isBarracks(t) ? barracksFootprint(barracksLevel(ecoAll[t.owner])) : TOWER_RADIUS]),
      enemies: enemyZones(),
    });
  }
  /** Zones d'influence des autres joueurs encore en jeu : on n'y pose pas de tour. */
  const enemyZones = () => Object.keys(nameOfId).filter((id) => !isAlly(id) && !eliminated.has(id) && placement.zoneOf(id)).flatMap((id) => influenceOf(id));
  /** Étape 153 : la zone ennemie sous ce point : { owner, x, z, R, all } (all : toutes les zones de ce joueur) ou null. */
  const enemyZoneAt = (x, z) => {
    for (const id of Object.keys(nameOfId)) {
      if (id === myId || eliminated.has(id) || !placement.zoneOf(id)) continue;
      const all = influenceOf(id);
      const q = all.find((c) => Math.hypot(x - c.x, z - c.z) <= c.R);
      if (q) return { owner: id, ...q, all };
    }
    return null;
  };
  // Étape 153 : en pose de bâtiment, au-dessus d'une zone ennemie : un avertissement rouge suit le curseur, et la zone
  // ennemie est entourée en rouge
  const cursorWarn = document.createElement('div');
  cursorWarn.className = 'dn-cursor-warn';
  cursorWarn.hidden = true;
  container.append(cursorWarn);
  const enemyRing = createZoneRing({ scene, groundY: GROUND_Y });
  let towerPointer = null; // { x, z } au sol, pendant la pose
  function updateEnemyWarn(e) {
    const p = towerMode ? rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3()) : null;
    const zone = null; // (étape 382 : on peut construire dans la zone d'un adversaire — plus d'avertissement ; avant : enemyZoneAt(p.x, p.z))
    void p;
    towerPointer = zone ? zone : null;
    cursorWarn.hidden = !zone;
    if (!zone) return;
    const t = `⛔ Zone d'influence de ${nameOfId[zone.owner] ?? 'ton adversaire'} : construction impossible`;
    if (cursorWarn.textContent !== t) cursorWarn.textContent = t;
    const r = container.getBoundingClientRect();
    cursorWarn.style.transform = `translate(${Math.round(e.clientX - r.left + 16)}px, ${Math.round(e.clientY - r.top + 18)}px)`;
  }
  /** Étape 448 : même vérification que le serveur — la place d'un centre reconstruit (n'importe où, hors des obstacles). */
  function centerSpotValid(x, z) {
    return centerSpotOk(x, z, {
      nodes: resList.filter(Boolean).map(([, rx, rz]) => [rx, rz]),
      centers: Object.keys(nameOfId).filter((id) => !eliminated.has(id) && !fallen.has(id)).map((id) => { const c = placement.zoneOf(id); return c ? [c[0], c[1], CENTER_RESERVE] : null; }).filter(Boolean),
      towers: towerList.map((t) => [t.x, t.z, isBarracks(t) ? barracksFootprint(barracksLevel(ecoAll[t.owner])) : TOWER_RADIUS]),
    });
  }
  const centerGhost = createZoneRing({ scene, groundY: GROUND_Y, solid: true }); // (étape 448 : la place du centre, en pose)
  function enterTowerMode(type = 'tower') {
    menu.hide();
    exitRepair(); exitMineMode(); exitNukeMode();
    towerMode = type;
    canvas.style.cursor = 'crosshair';
    if (type === 'center') { notify('Centre de commandement : clic gauche pour le poser, où tu veux sur la carte. Clic droit ou Échap pour annuler.'); return; }
    notify(type === 'darkBarracks' ? 'Caserne obscure : clic gauche pour la poser dans ta zone d\'influence. Clic droit ou Échap pour annuler.' : type === 'barracks' ? 'Caserne : clic gauche pour la poser dans ta zone d\'influence. Clic droit ou Échap pour annuler.'
      : 'Tour d\'influence : clic gauche pour la poser dans ta zone d\'influence (elle ne se déplace plus ensuite). Clic droit ou Échap pour annuler.');
  }
  /**
   * Étape 344 : les touffes de fleurs (décor sans collision) sous un bâtiment disparaissent — centres de commandement, tours,
   * casernes (la caserne de niveau 1 : son rectangle), dès que le bâtiment est posé (même si ses ouvriers sont encore en route).
   */
  function refreshFlowers() {
    const list = [];
    for (const id of Object.keys(nameOfId)) { const c = placement.zoneOf(id); if (c && !eliminated.has(id)) list.push({ x: c[0], z: c[1], r: CENTER_RESERVE }); } // (étape 366 : la place pavée)
    for (const t of towerList) {
      if (!isBarracks(t)) { list.push({ x: t.x, z: t.z, r: TOWER_RADIUS }); continue; }
      const bk = barracksLevel(ecoAll[t.owner]), R = BARRACKS_RECT[bk];
      list.push(R ? { x: t.x, z: t.z, hx: R.hx, hz: R.hz, yaw: BUILDING_YAW } : { x: t.x, z: t.z, r: barracksFootprint(bk) });
    }
    decor.clearFlowers(list);
  }
  /** Quitte le mode de pose d'une tour. */
  function exitTowerMode() {
    if (!towerMode) return;
    towerMode = false;
    cursorWarn.hidden = true; towerPointer = null; // (étape 153)
    towers.hideGhost();
    centerGhost.hide(); // (étape 448)
    hatch.cursor(null); // (étape 592)
    canvas.style.cursor = 'default';
    toast.hidden = true;
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!towerMode) return;
    const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
    if (towerMode === 'center') { centerPointer = p ? { x: p.x, z: p.z } : null; return; } // (étape 448 : le cercle suit le curseur — updateNukes)
    // (étape 592 : l'emprise finale du bâtiment — une caserne grandit avec le centre : son dernier niveau)
    hatch.cursor(p?.x, p?.z, (towerMode === 'barracks' || towerMode === 'darkBarracks' ? barracksFootprint(99) /* (borné au dernier niveau) */ : TOWER_RADIUS) + 0.15,
      p && towerSpotValid(p.x, p.z) ? GHOST_OK : '#ff3b30'); // (étape 593 : le vert de l'hologramme, rouge si impossible)
    if (p) towers.showGhost(p.x, p.z, GHOST_OK /* (étape 339 : vert pour tous, rouge si impossible) */, towerSpotValid(p.x, p.z), towerMode === 'barracks' || towerMode === 'darkBarracks' ? 'barracks' : null, barracksLevel(eco), towerMode === 'darkBarracks');
    updateEnemyWarn(e);
  });
  canvas.addEventListener('pointerleave', () => { cursorWarn.hidden = true; towerPointer = null; });

  // ----- Pose d'une mine : le curseur devient la zone de la mine (cercle pointillé qui tourne), rouge si c'est impossible -----
  let mineMode = false;
  const mineCursor = createZoneRing({ scene, groundY: GROUND_Y });
  const mineRing = createZoneRing({ scene, groundY: GROUND_Y }); // zone d'une de mes mines, au survol
  let minePointer = null;
  function mineSpotValid(x, z) {
    return mineSpotOk(x, z, influenceOf(myId), {
      nodes: resList.filter(Boolean).map(([, rx, rz]) => [rx, rz]),
      centers: Object.keys(nameOfId).filter((id) => !eliminated.has(id)).map((id) => { const c = placement.zoneOf(id); return c ? [c[0], c[1], CENTER_RESERVE] : null; } /* (étape 366 : la zone réservée du centre) */).filter(Boolean), // (étape 212 : leur taille)
      towers: towerList.map((t) => [t.x, t.z, isBarracks(t) ? barracksFootprint(barracksLevel(ecoAll[t.owner])) : TOWER_RADIUS]),
      armies: armyList.map((a) => { const p = armies.positionOf(a.id, clock()); return p ? [p.x, p.z] : [a.x, a.z]; }),
      mines: mineList.map((m) => [m.x, m.z]),
    });
  }
  function enterMineMode() {
    menu.hide();
    exitRepair();
    exitTowerMode();
    mineMode = true;
    canvas.style.cursor = 'none';
    notify('Mine explosive : clic gauche pour la poser dans ta zone d\'influence. Clic droit ou Échap pour annuler.');
  }
  function exitMineMode() {
    if (!mineMode) return;
    mineMode = false;
    minePointer = null;
    mineCursor.hide();
    canvas.style.cursor = 'default';
    toast.hidden = true;
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!mineMode) return;
    const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
    minePointer = p ? { x: p.x, z: p.z } : null;
  });
  canvas.addEventListener('pointerleave', () => { minePointer = null; });
  function updateMineRings(seconds, dt) {
    const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
    if (mineMode && minePointer) mineCursor.show(minePointer.x, minePointer.z, MINE_RANGE, mineSpotValid(minePointer.x, minePointer.z) ? GHOST_OK : '#ff3b30', ppm);
    else mineCursor.hide();
    mineCursor.update(seconds, dt);
    // (étape 153 : la zone ennemie survolée pendant la pose d'un bâtiment, en rouge — le contour de toutes ses zones)
    if (towerMode && towerPointer) { enemyRing.setOthers(towerPointer.all.filter((c) => c.x !== towerPointer.x || c.z !== towerPointer.z).map((c) => [c.x, c.z, c.R])); enemyRing.show(towerPointer.x, towerPointer.z, towerPointer.R, '#ff3b30', ppm); }
    else enemyRing.hide();
    enemyRing.update(seconds, dt);
    const shownMine = hoveredMine ?? (selectedOther?.kind === 'mine' ? selectedOther.id : null); // survolée, sinon sélectionnée
    const m = shownMine !== null ? mineList.find((q) => q.id === shownMine) : null;
    if (m) mineRing.show(m.x, m.z, MINE_RANGE, colorFor(spawnOf[m.owner]), ppm); else mineRing.hide();
    mineRing.update(seconds, dt);
  }

  /** Menu d'une de mes mines (étape 98 : plus de charge à augmenter) : ses dégâts et ses PV. */
  function mineMenu(x, y, id) {
    const main = () => {
      const m = mineList.find((q) => q.id === id);
      void m;
      return { title: '', items: [ // (étape 438 : seulement « Déterrer » — couleur du séisme ; étape 517 : une capacité active)
        { key: 'h-active', heading: true, label: 'Capacités actives' },
        { key: 'unbury', button: true, tone: 'quake', label: 'Déterrer', hint: 'Elle réapparaît (visible) et peut de nouveau se déplacer.', onSelect: () => { onUnburyMine?.(id); select(null); } }, // (étape 234)
      ] };
    };
    panelBuild = main; // (étape 386 : dans le panneau « Unité / bâtiment », plus au clic droit)
    pmenu.show(main());
  }

  // ----- Missile nucléaire : visée (le missile suit le curseur), puis alerte pour tous et impact au bout d'une minute -----
  let nukeMode = false;
  let nukeGiant = null; // (étape 221 : le géant qui jette la foudre)
  let nukeList = []; // [{ id, owner, x, z, at, until (heures locales : la foudre frappe de at à until) }]
  const nukeCursor = createZoneRing({ scene, groundY: GROUND_Y });
  const giantRange = createZoneRing({ scene, groundY: GROUND_Y, solid: true });
  const nukeVisuals = new Map(); // id -> { ring, next }
  let nukePointer = null;
  const giantPos = () => (nukeGiant === null ? null : armies.positionOf(nukeGiant, clock()));
  const boltInRange = (x, z) => { const g = giantPos(); return !!g && Math.hypot(x - g.x, z - g.z) <= ARMY_TYPES.troll.range; };
  // Étape 221 : les orages — des éclairs vert fluo très brefs qui s'abattent partout dans la zone (un ruban en zigzag tourné
  // vers la caméra), un flash de lumière verte, une explosion et de la poussière au point d'impact ; l'écran tremble
  const boltMat = new THREE.MeshBasicMaterial({ color: '#b6ff5a', transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const boltPool = [];
  const boltLight = new THREE.PointLight('#8cff32', 0, 80, 1.4);
  scene.add(boltLight);
  const _right = new THREE.Vector3();
  function strike(x, z, { color = '#b6ff5a', width = 1, light = '#8cff32', ground = true, top = 42, electric = false, bottom = 0, deflect = false } = {}) { // (étape 442 : bottom, deflect — l'éclair rejeté par une protection) // (étape 320 : electric — au sol, des arcs électriques plutôt qu'une explosion) // (étape 264 : ground false — un éclair de l'orage, sans impact) // (étape 262 : aussi le tonnerre du chaos, violet)
    if (document.hidden) return; // (étape 346 : page cachée — pas d'éclairs qui s'empilent pour le retour)
    let b = boltPool.find((q) => q.life <= 0);
    if (!b) { b = { mesh: new THREE.Mesh(new THREE.BufferGeometry(), boltMat.clone()), life: 0 }; b.mesh.frustumCulled = false; b.mesh.renderOrder = 6; scene.add(b.mesh); boltPool.push(b); }
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const pts = [], n = 9;
    let ox = 0, oz = 0;
    for (let k = 0; k <= n; k++) { // du ciel au sol, en zigzag
      const y = ground ? top - (top - bottom) * (k / n) : top - (top - 14) * (k / n); // (un éclair de l'orage s'arrête dans le ciel)
      if (k > 0 && k < n) { ox += (Math.random() - 0.5) * 4.5; oz += (Math.random() - 0.5) * 4.5; } else if (k === n) { ox = 0; oz = 0; }
      pts.push(new THREE.Vector3(x + ox, GROUND_Y + y, z + oz));
    }
    const pos = [];
    for (let k = 0; k < n; k++) {
      const w0 = (0.55 * (1 - k / n) + 0.25) * width, w1 = (0.55 * (1 - (k + 1) / n) + 0.25) * width;
      const a = pts[k], c = pts[k + 1];
      const a0 = a.clone().addScaledVector(_right, -w0), a1 = a.clone().addScaledVector(_right, w0);
      const c0 = c.clone().addScaledVector(_right, -w1), c1 = c.clone().addScaledVector(_right, w1);
      pos.push(...a0.toArray(), ...a1.toArray(), ...c1.toArray(), ...a0.toArray(), ...c1.toArray(), ...c0.toArray());
    }
    b.mesh.geometry.dispose();
    b.mesh.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    b.mesh.visible = true;
    b.mesh.material.color.set(color);
    b.life = 0.16 + Math.random() * 0.1;
    boltLight.color.set(color === '#b6ff5a' ? light : color);
    boltLight.position.set(x, GROUND_Y + 12, z);
    boltLight.intensity = ground ? 60 : 25;
    if (!ground || deflect) return;
    if (electric) { electro.zap(x, z, 1.4 + width, 1.6 + width, 1100); return; } // (étape 320 : le tonnerre du chaos qui tombe au sol)
    effects.explode(x, z, 0.55 + Math.random() * 0.35);
    effects.emitQuake(`bz${Math.random()}`, x, z, 3, 0.05, 300);
  }
  let shake = 0; // amplitude du tremblement de l'écran (m), qui retombe
  // Étape 264 : l'orage du tonnerre du chaos — des éclairs dans le ciel et des lueurs violettes sur tout l'écran (sans dégâts)
  let stormNext = 0;
  // Étape 265 : un gisement qui sort de terre ou s'y enfonce — le sol tremble autour (poussière), des mottes de terre jaillissent
  const stirs = []; // { index, x, z, from, until, burst }
  function groundStir(index, from, until) {
    const r = resList[index];
    if (!r) return;
    for (let k = stirs.length - 1; k >= 0; k--) if (stirs[k].index === index) stirs.splice(k, 1);
    stirs.push({ index, x: r[1], z: r[2], from, until, burst: 0 });
  }
  const stormFlash = document.createElement('div');
  stormFlash.className = 'dn-storm-flash';
  (container.querySelector('.dn-cycle-veil.is-dark') ?? canvas).after(stormFlash); // (par-dessus les voiles de l'ambiance)
  // Étape 262 : les événements de l'Obscurité (annoncés par le serveur) : météorites et tonnerre du chaos
  const impactSounds = {}; // (étape 278 : url -> heures des derniers impacts joués)
  // Étape 314 : l'électrocution — le tonnerre du chaos qui touche une armée (pas les obscures : elles n'en souffrent pas)
  const electro = createElectrocution({ scene, camera, groundY: GROUND_Y });
  function electrocute(ev) {
    const now = clock();
    for (const a of armyList) {
      if (a.dark || armies.isHidden?.(a.id)) continue;
      const p = armies.positionOf(a.id, now);
      if (!p) continue;
      const r = armies.radiusOf(a.id) || 2;
      if (Math.hypot(p.x - ev.x, p.z - ev.z) > (ev.r ?? 6) + r * 0.5) continue;
      if (heroPerk({ teams: teamOfId }, a.owner, 'stormHeal')) { armies.healGlow(a.id, 2500); healFx.set(a.id, performance.now() + 2500); continue; } // (étape 479 : Childéric — l'orage le soigne : vert, des « + »)
      electro.zap(p.x, p.z, r * 0.85, a.kind === 'troll' ? 9 : a.kind === 'turret' ? 4 : 2.8, 1600);
      armies.electrify(a.id, 1600);
    }
  }
  const sky = createSky({ scene, groundY: GROUND_Y, effects, strike, onImpact: (ev) => {
    if (ev.kind === 'thunder') electrocute(ev); // (étape 314)
    const cam = controls.goal ?? null, far = cam ? Math.hypot(cam.x - ev.x, cam.z - ev.z) : 0;
    if (ev.kind === 'meteor' && far < 90) shake = Math.max(shake, (0.08 + 0.3 * (ev.r / 15)) * (1 - far / 90));
    // Étape 278 : le son de l'impact, seulement près de la caméra (à l'écran) — pas plus de 3 à la fois par sorte
    if (far < 70 && true) {
      const url = ev.kind === 'meteor' ? SFX_METEOR : SFX_THUNDER, t = performance.now();
      impactSounds[url] = (impactSounds[url] ?? []).filter((s) => t - s < 1500);
      if (impactSounds[url].length < 3) { impactSounds[url].push(t); playAt(url, ev.x, ev.z, (ev.kind === 'meteor' ? 0.9 : 0.75) * (0.55 + 0.45 * Math.min(1, ev.r / 10)) * (1 - far / 110)); }
    }
  } });
  const _shakeSaved = new THREE.Vector3();
  // ----- Alerte d'attaque (étape 121) : bord de l'écran rouge qui clignote + bandeau en haut, 5 s au début d'une attaque -----
  const attackEdge = document.createElement('div');
  attackEdge.className = 'dn-attack-edge';
  attackEdge.hidden = true;
  const attackBanner = document.createElement('button');
  attackBanner.type = 'button';
  attackBanner.className = 'dn-attack-alert';
  attackBanner.hidden = true;
  container.append(attackEdge, attackBanner);
  const ATTACK_SHOW_MS = 5000;   // durée de l'alerte
  const ATTACK_QUIET_MS = 20000; // sans nouveau coup pendant ce temps : la prochaine attaque est une nouvelle attaque
  const attackState = { base: { last: -Infinity }, army: { last: -Infinity } };
  let attackTimer = 0, attackAt = null, alertVoice = null;
  attackBanner.addEventListener('click', () => { if (attackAt) controls.focus(attackAt[0], attackAt[1]); });
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu']) attackBanner.addEventListener(ev, (e) => e.stopPropagation());
  /** Un de mes éléments vient de perdre des PV : alerte si c'est le début d'une attaque (rien depuis 20 s pour ce genre). */
  function underAttack(kind, x, z) {
    const now = performance.now();
    const st = attackState[kind];
    const fresh = now - st.last > ATTACK_QUIET_MS;
    st.last = now;
    if (!fresh) return;
    attackAt = [x, z];
    attackBanner.textContent = kind === 'base' ? '⚠ Ta base est attaquée !' : '⚠ Une de tes armées est attaquée !';
    attackBanner.hidden = false;
    attackEdge.hidden = false;
    notifSound(); // (étape 195)
    // Étape 228 : la voix d'alerte — « Notre base est attaquée » / « Nous subissons une attaque », voix d'homme ou de femme
    // selon le Dieu-roi de mon équipe (comme le didacticiel)
    const who = DIEU_REINES.has(teamOfId[myId]) ? 'femme' : 'homme';
    alertVoice?.stop(0.2);
    alertVoice = playSfxHandle(new URL(`../../../audio/abondance/voix/${who}/alerte-${kind === 'base' ? 'base' : 'armee'}.mp3`, import.meta.url).href, { volume: 1, bus: 'voice' });
    attackEdge.classList.remove('is-on'); void attackEdge.offsetWidth; attackEdge.classList.add('is-on'); // (relance l'animation)
    clearTimeout(attackTimer);
    attackTimer = setTimeout(() => { attackBanner.hidden = true; attackEdge.hidden = true; attackEdge.classList.remove('is-on'); }, ATTACK_SHOW_MS);
  }
  /** Étape 561 : commande « alert » (console F4) — l'alerte « Ta base est attaquée ! », sur mon centre, même si l'alerte vient de passer. */
  function testAttackAlert() {
    attackState.base.last = -Infinity;
    const c = placement.zoneOf(myId) ?? [0, 0];
    underAttack('base', c[0], c[1]);
  }
  /** Compare les PV avant / après un état reçu : mes bâtiments (centre, exploitations, tours) et mes armées. */
  function detectAttacks(prevHp, prevArmies, nextExploited, threat = false) {
    if (!started || over || eliminated.has(myId) || !prevHp) return;
    const nh = hpState ?? {};
    const lower = (a, b) => a !== undefined && b !== undefined && b < a - 0.5;
    const c = placement.zoneOf(myId);
    if (c && lower(prevHp.centers?.[myId], nh.centers?.[myId])) return underAttack('base', c[0], c[1]);
    for (const [i, o] of Object.entries(nextExploited ?? {})) {
      if (o !== myId || !lower(prevHp.exploits?.[i], nh.exploits?.[i])) continue;
      const r = resList[i];
      if (r) { underAttack('base', r[1], r[2]); break; }
    }
    for (const t of towerList) if (t.owner === myId && lower(prevHp.towers?.[t.id], nh.towers?.[t.id])) { underAttack('base', t.x, t.z); break; }
    const before = new Map(prevArmies.filter((a) => a.owner === myId).map((a) => [a.id, a.hp]));
    const wasFighting = new Map(prevArmies.filter((a) => a.owner === myId).map((a) => [a.id, !!(a.target || a.engaged)]));
    for (const a of armyList) {
      if (a.owner !== myId || !lower(before.get(a.id), a.hp)) continue;
      if (!threat && wasFighting.get(a.id)) continue; // (elle attaquait déjà sur mon ordre : ce n'est pas une surprise)
      const p = armies.positionOf(a.id, clock());
      underAttack('army', p?.x ?? a.x, p?.z ?? a.z);
      break;
    }
  }

  let nukeAlerts = 0; // (étape 431 : foudres en cours — le son d'alerte à chaque nouvelle)
  const nukeBanner = document.createElement('div');
  nukeBanner.className = 'dn-nuke-alert';
  nukeBanner.hidden = true;
  container.append(nukeBanner);
  // Étape 431 : le curseur de la visée de la foudre — un éclair vert de 48 px, la pointe en bas (le point visé)
  const BOLT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M29 2 L9 27 H22 L15 46 L40 18 H26 L33 2 Z" fill="#9dff3c" stroke="#123b00" stroke-width="2.5" stroke-linejoin="round"/></svg>')}") 15 46, crosshair`;
  function enterNukeMode(giantId) {
    menu.hide(); exitRepair(); exitTowerMode(); exitMineMode();
    nukeMode = true;
    nukeGiant = giantId;
    canvas.style.cursor = BOLT_CURSOR; // (étape 431 : une grande foudre, bien visible)
    notify('Foudre radioactive : clic gauche sur la zone visée, dans la zone d\'influence de ton géant. Clic droit ou Échap pour annuler.');
  }
  function exitNukeMode() {
    if (!nukeMode) return;
    nukeMode = false;
    nukeGiant = null;
    nukePointer = null;
    nukeCursor.hide();
    giantRange.hide();
    canvas.style.cursor = 'default';
    toast.hidden = true;
  }
  canvas.addEventListener('pointermove', (e) => { // (étape 489 : la visée de la Déflagration)
    if (!blazeMode) return;
    const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
    blazePointer = p ? { x: p.x, z: p.z } : null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!nukeMode) return;
    const p = rayAt(e.clientX, e.clientY).ray.intersectPlane(groundPlane, new THREE.Vector3());
    nukePointer = p ? { x: p.x, z: p.z } : null;
  });
  function updateNukes(seconds, dt, nowMs) {
    const ppm = canvas.height / ((camera.top - camera.bottom) / camera.zoom);
    // Visée : la zone de la foudre suit le curseur (verte dans la zone d'influence du géant, rouge en dehors)
    const g = nukeMode ? giantPos() : null;
    if (nukeMode && !g) exitNukeMode(); // (le géant est tombé)
    if (g) giantRange.show(g.x, g.z, ARMY_TYPES.troll.range, '#8cff32', ppm); else giantRange.hide();
    giantRange.update(seconds, dt);
    if (towerMode === 'center' && centerPointer) centerGhost.show(centerPointer.x, centerPointer.z, CENTER_RESERVE, centerSpotValid(centerPointer.x, centerPointer.z) ? '#3ddc6a' : '#ff3b30', ppm); else centerGhost.hide(); // (étape 448)
    centerGhost.update(seconds, dt);
    if (nukeMode && nukePointer) nukeCursor.show(nukePointer.x, nukePointer.z, NUKE_RADIUS, boltInRange(nukePointer.x, nukePointer.z) ? '#b6ff5a' : '#ff3b30', ppm);
    else nukeCursor.hide();
    nukeCursor.update(seconds, dt);
    // Foudres en train de frapper : la zone en vert pour tout le monde ; des éclairs s'abattent au hasard dans toute la zone
    const seen = new Set();
    const paused = pausedAtLocal !== null;
    for (const n of nukeList) {
      seen.add(n.id);
      let v = nukeVisuals.get(n.id);
      if (!v) { v = { ring: createZoneRing({ scene, groundY: GROUND_Y }), next: 0 }; nukeVisuals.set(n.id, v); }
      v.ring.show(n.x, n.z, NUKE_RADIUS, '#8cff32', ppm);
      v.ring.update(seconds, dt);
      const live = nowMs >= n.at && nowMs < (n.until ?? n.at + BOLT_MS);
      if (!live || paused) continue;
      if (!isAlly(n.owner) && !fow.visibleAt(n.x, n.z)) continue; // (dans le brouillard : seulement l'alerte)
      v.next -= dt;
      while (v.next <= 0) { // 6 à 10 éclairs par seconde
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * NUKE_RADIUS * 0.95;
        strike(n.x + Math.cos(a) * d, n.z + Math.sin(a) * d);
        v.next += 0.1 + Math.random() * 0.07;
      }
      const cam = controls.goal ?? null;
      const far = cam ? Math.hypot(cam.x - n.x, cam.z - n.z) : 0;
      shake = Math.max(shake, far < 120 ? 0.55 * (1 - far / 120) + 0.12 : 0);
    }
    for (const [id, v] of nukeVisuals) if (!seen.has(id)) { v.ring.dispose(); nukeVisuals.delete(id); }
    for (const b of boltPool) { // les éclairs s'éteignent très vite
      if (b.life <= 0) continue;
      b.life -= dt;
      b.mesh.material.opacity = Math.max(0, Math.min(1, b.life / 0.12));
      if (b.life <= 0) b.mesh.visible = false;
    }
    boltLight.intensity = Math.max(0, boltLight.intensity - dt * 400);
    // Alerte tout en haut de l'écran, pour tous les joueurs
    // (étape 431 : plus de minuteur en haut de l'écran — la barre défile dans le bouton du géant ; le son d'alerte reste)
    const live = nukeList.filter((n) => nowMs < (n.until ?? n.at + BOLT_MS));
    if (live.length > nukeAlerts) notifSound(); // (étape 195 : une foudre commence)
    nukeAlerts = live.length;
    nukeBanner.hidden = true;
  }

  // ----- Radiations du géant et séisme : animations -----
  let irradiated = new Set(); // armées qui perdent des PV à cause d'un géant irradié
  /**
   * Étape 222 : les sons des effets du géant — le séisme et la foudre radioactive. Un son par effet visible, lancé quand
   * l'effet commence (rejoint en cours : au bon moment du son), éteint en fondu quand il finit (ou en pause, ou s'il disparaît
   * de ma vue). Plus loin de ma vue, plus faible.
   */
  const effectSounds = new Map(); // clé -> handle
  function updateEffectSounds(nowMs) {
    const want = new Map(); // clé -> { url, from, x, z }
    if (pausedAtLocal === null && started && !over) {
      for (const a of armyList) {
        if (!a.quakeUntil || nowMs >= a.quakeUntil) continue;
        const p = armies.positionOf(a.id, nowMs);
        if (p && (isAlly(a.owner) || fow.visibleAt(p.x, p.z))) want.set(`q${a.id}`, { url: SFX_QUAKE, from: a.quakeUntil - QUAKE_MS, x: p.x, z: p.z });
      }
      for (const n of nukeList) {
        if (nowMs < n.at || nowMs >= (n.until ?? n.at + BOLT_MS)) continue;
        if (isAlly(n.owner) || fow.visibleAt(n.x, n.z)) want.set(`n${n.id}`, { url: SFX_BOLT, from: n.at, x: n.x, z: n.z });
      }
    }
    // Étape 236 : bruits de mêlée (épées, armes qui s'entrechoquent) — en boucle, là où des guerriers ou des saboteurs se battent
    // au corps à corps (visibles), localisés et qui suivent la caméra ; les 3 combats les plus audibles seulement
    if (pausedAtLocal === null && started && !over) {
      const fights = [];
      for (const a of armyList) {
        const k = kindOf(a);
        if (!a.engaged || (k !== 'infantry' && k !== 'saboteur' && k !== 'archer')) continue; // (étape 252 : les canonniers aussi — leur tir en continu)
        const p = armies.positionOf(a.id, nowMs);
        if (!p || (!isAlly(a.owner) && !fow.visibleAt(p.x, p.z))) continue;
        const neutral = k === 'infantry' && !a.engaged.startsWith('army:'); // (étape 258 : contre un bâtiment ennemi ou un rocher — pas d'épées qui s'entrechoquent)
        fights.push({ key: `m${a.id}${neutral ? 'n' : ''}`, x: p.x, z: p.z, sp: spatial(p.x, p.z), url: k === 'saboteur' ? SFX_SAB_ATTACK : k === 'archer' ? SFX_CANON_SHOT : neutral ? SFX_BATTLE_NEUTRAL : SFX_BATTLE }); // (étape 238 : un son par sorte)
      }
      fights.sort((x, y) => y.sp.volume - x.sp.volume);
      for (const f of fights.slice(0, 3)) want.set(f.key, { url: f.url, loop: true, sp: f.sp, x: f.x, z: f.z });
      // Étape 237 : les armées touchées par les radiations d'un géant — le grésillement radioactif, en boucle, sur elles (les 3 plus audibles)
      const hot = [];
      for (const id of irradiated) {
        const a = armyList.find((q) => q.id === id);
        const p = a && armies.positionOf(id, nowMs);
        if (!p || (!isAlly(a.owner) && !fow.visibleAt(p.x, p.z))) continue;
        hot.push({ key: `r${id}`, x: p.x, z: p.z, sp: spatial(p.x, p.z) });
      }
      hot.sort((x, y) => y.sp.volume - x.sp.volume);
      for (const f of hot.slice(0, 3)) want.set(f.key, { url: SFX_RADIATION, loop: true, sp: f.sp, x: f.x, z: f.z, vol: 0.7 });
      // Étape 490 : la DÉFLAGRATION de Kleomène — son brasier crépite en boucle, là où il brûle (visible) ; fondu d'entrée à
      // l'allumage, fondu de sortie qui finit avec lui (on l'arrête un peu avant sa fin)
      if (!isDark(nowMs)) for (const b of blazeList) {
        if (nowMs < b.from || nowMs >= b.until - BLAZE_FADE_OUT * 1000) continue;
        const pts = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]];
        if (!(b.owner === myId || isAlly(b.owner) || pts.some(([u, v]) => fow.visibleAt(b.x + u * b.r, b.z + v * b.r)))) continue;
        want.set(`f${b.id}`, { url: SFX_BLAZE, loop: true, sp: spatial(b.x, b.z), x: b.x, z: b.z, vol: 0.85, fadeIn: 1.6 });
      }
    }
    for (const [k, h] of effectSounds) {
      if (!want.has(k)) { h.stop(k.startsWith('m') ? 0.8 : k.startsWith('r') ? 0.5 : k.startsWith('f') ? BLAZE_FADE_OUT : 1.4); effectSounds.delete(k); continue; } // (étape 490 : le brasier, un long fondu)
      const w = want.get(k);
      if (w.loop) h.setVolume?.((w.vol ?? 0.55) * w.sp.volume, w.sp.pan); // (la mêlée, les radiations : ils suivent la caméra)
    }
    for (const [k, w] of want) {
      if (effectSounds.has(k)) continue;
      const g = controls.goal;
      const d = g ? Math.hypot(g.x - w.x, g.z - w.z) : 0;
      if (w.loop) { effectSounds.set(k, playSfxHandle(w.url, { volume: (w.vol ?? 0.55) * w.sp.volume, pan: w.sp.pan, loop: true, fadeIn: w.fadeIn ?? 0.6 })); continue; } // (étape 238 : fondu d'entrée ; fondu de sortie à l'arrêt)
      effectSounds.set(k, playSfxHandle(w.url, { volume: Math.max(0.3, 1 - d / 260) * 0.9, offset: Math.max(0, (nowMs - w.from) / 1000) }));
    }
  }
  function updateRadiation(dt, nowMs) {
    armies.setIrradiated(irradiated);
    updateEffectSounds(nowMs);
    if (pausedAtLocal !== null) return;
    for (const id of irradiated) {
      const p = armies.positionOf(id, nowMs);
      if (p) effects.emitRadiation(`i${id}`, p.x, p.z, dt);
    }
    for (const a of armyList) { // séisme en cours : de la poussière jaillit autour du géant et des bâtiments ennemis touchés
      if (!a.quakeUntil || nowMs >= a.quakeUntil) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (!p) continue;
      effects.emitQuake(`q${a.id}`, p.x, p.z, ARMY_TYPES.troll.range, dt);
      if (isAlly(a.owner) || fow.visibleAt(p.x, p.z)) { // (étape 431 : un léger tremblement de la caméra, plus fort tout près)
        const cam = controls.goal ?? null, far = cam ? Math.hypot(cam.x - p.x, cam.z - p.z) : 0;
        if (far < 90) shake = Math.max(shake, 0.16 * (1 - far / 90) + 0.03);
      }
    }
    for (const a of armyList) { // étape 236 : une mine qui s'enterre — de la terre jaillit autour d'elle (elle creuse)
      if (!a.buryUntil || nowMs >= a.buryUntil || !armies.isShown(a.id)) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (p) effects.emitQuake(`bury${a.id}`, p.x, p.z, 2.4, dt, 70);
    }
    for (const a of armyList) { // saboteurs en marche : une légère fumée s'échappe de l'armée
      if (kindOf(a) !== 'saboteur' || !a.path?.length) continue;
      const p = armies.positionOf(a.id, nowMs);
      if (!p || p.arrived) continue;
      effects.emitSmoke(`sab${a.id}`, p.x + (Math.random() - 0.5) * 2.4, 0.5, p.z + (Math.random() - 0.5) * 2.4, dt, 7);
    }
  }


  /**
   * Étape 162 : casernes en marche (centre au dernier niveau) — leur position à cette image (le serveur la recale une fois
   * par seconde), et leurs pattes d'araignée qui bougent tant qu'elles avancent.
   */
  function walkBarracks(dt) {
    const nowMs = clock();
    for (const t of towerList) {
      if (!isBarracks(t)) continue;
      let walking = false;
      if (t.path?.length && t.ax !== undefined) {
        const p = armyPosAt({ x: t.ax, z: t.az, path: t.path, at: t.at, speed: t.speed ?? BARRACKS_SPEED }, nowMs);
        t.x = p.x; t.z = p.z;
        towers.setPosition(t.id, p.x, p.z);
        walking = !p.arrived && pausedAtLocal === null;
      }
      if (dt > 0) towers.setWalking(t.id, walking, dt);
    }
  }

  function refreshBar(nowMs) {
    if (!started || !eco) return;
    const stock = liveStock(nowMs);
    const shown = (k) => (eco.rates[k] > 0 || stock[k] > 0 ? Math.floor(stock[k]) : undefined); // la ligne apparaît dès la première production
    resourceBar.update({ workers: eco.workers }); // (les stocks sont dans le panneau « Ressources », en bas : étape 102)
    void shown;
    commerce.update(stock, eco.rates, canAct());
    // Didacticiel (étape 162) : centre au dernier niveau -> la caserne peut marcher (la flèche la suit)
    if (!onboarding.isDone('barracksWalk') && (eco.ccLevel ?? 1) >= BARRACKS_MOVE_LEVEL) {
      const bk = towerList.find((t) => canWalk(t));
      if (bk) onboarding.show('barracksWalk', { x: bk.x, z: bk.z, radius: 5.5, height: 8, follow: () => { const q = towers.positionOf(bk.id); return q ? { x: q.x, z: q.z } : null; } });
    }
    // Didacticiel (étape 160) : 1re étape dès le début — exploiter une forêt (clic droit dessus) ; la flèche montre la plus proche
    if (!onboarding.isDone('cc') && !Object.values(exploited).includes(myId)) {
      const c = placement.zoneOf(myId);
      const forest = c && resList.map((r, i) => ({ r, i })).filter(({ r, i }) => r && r[0] === 'forest' && exploited[i] === undefined)
        .sort((x, y) => ((inMyZone(y.r[1], y.r[2]) ? 1 : 0) - (inMyZone(x.r[1], x.r[2]) ? 1 : 0)) || (Math.hypot(x.r[1] - c[0], x.r[2] - c[1]) - Math.hypot(y.r[1] - c[0], y.r[2] - c[1])))[0];
      if (forest) onboarding.show('cc', { x: forest.r[1], z: forest.r[2], radius: 5.5, height: RESOURCE_INFO.forest?.height ?? 3 });
    }
    // Didacticiel (étape 155) : « Acheter des ouvriers », une fois sa première exploitation prête (étape 500 : plus de « Commerce »)
    // (dès qu'il peut payer 5 ouvriers en bois — étape 501 : la flèche montre le centre de commandement, où ils se forment)
    if (firstExploitReady && !onboarding.isDone('workers') && (stock.wood ?? 0) >= 5 * WORKER_PRICE) {
      const c = placement.zoneOf(myId);
      if (c && !fallen.has(myId)) onboarding.show('workers', { x: c[0], z: c[1], radius: centerFootprint(eco.ccLevel ?? 1), height: centerHeight(eco.ccLevel ?? 1) });
    }
    upgradesPanel.update(eco, { workers: eco.workers ?? 0, ...stock }, canAct(), buildList.filter((b) => b.owner === myId && b.kind === 'upgrade'), nowMs);
    productionPanel.update({ builds: buildList.filter((b) => b.owner === myId), armies: armyList.filter((a) => a.owner === myId && !isConvoy(a)), label: armyLabel, nowMs, color: colorFor(spawnOf[myId]), ready: eco?.ready ?? null,
      convoys: armyList.filter((a) => a.owner === myId && isConvoy(a)).map((a) => ({ id: a.id, from: a.at, until: a.arriveAt ?? a.at, type: a.convoy?.tower != null ? (isBarracks(towerList.find((t) => t.id === a.convoy.tower)) ? 'caserne' : 'tour') : resList[a.convoy?.index]?.[0] })) }); // (étape 144 : ouvriers en route)
    syncPanelHeights();
  }
  resize();
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  window.addEventListener('resize', resize);

  // ----- Boucle de rendu -----
  let started = false;
  let running = true;
  let raf = 0;
  const t0 = performance.now();
  let prev = t0;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - prev) / 1000); // plafonné : pas de saut après un onglet en veille
    prev = now;
    perfHud.begin(now); // (étape 375)
    // (étape 359 : la partie a commencé, le placement est fini — on ne dézoome plus jusqu'à la vue d'ensemble ; la vue se
    // resserre sur sa base)
    if (!zoomLimited && started && !placement.isActive()) { const c = placement.zoneOf(myId); controls.setZoomLimit(true, c?.[0] ?? null, c?.[1] ?? null); zoomLimited = true; }
    controls.update(dt);
    walkBarracks(dt);
    labels.update(controls.moving);
    placement.update(dt);
    towers.update(dt);
    updateTurrets(now);
    if (towerMode && !canAct()) exitTowerMode();
    if (mineMode && !canAct()) exitMineMode();
    mines.update(now / 1000);
    updateMineRings(now / 1000, dt);
    updateNukes(now / 1000, dt, clock());
    updateRadiation(dt, clock());
    onboarding.update(now / 1000, dt);
    if (nukeMode && !canAct()) exitNukeMode();
    if (fow.isEnabled() && now - lastFow > 100) { // ma vision, 10 fois par seconde
      lastFow = now;
      // (étape 180 : ma vision et celle de mes alliés)
      fow.update(Object.keys(nameOfId).filter((id) => isAlly(id) && (id === myId || !eliminated.has(id))).flatMap((id) => {
        const c = placement.zoneOf(id);
        return visionCircles({ zones: c && !fallen.has(id) ? { [id]: c } : {}, /* (étape 383) */ economy: ecoAll, towers: towerList, exploited, resources: resList, mines: mineList ?? [], armies: armyList, visionMult: 1 - (1 - DARK_EVENTS.eclipse.visionMult) * eclipseEase() }, id, clock()); // (étape 264 : Éclipse totale) // (étape 260 : + les mines enterrées)
      }));
    }
    armies.update(dt, clock(), container.clientWidth, container.clientHeight);
    updateAllyBox(); // (étape 285 : la box des alliances — rencontres, demandes, minuteurs)
    dayCycle.update(started && cycleFromLocal !== null ? clock() - cycleFromLocal : null); // (étape 258)
    resources.setDark(isDark()); // (étape 262 : l'Obscurité ; étape 317 : lueurs violettes autour des nodes libres)
    sky.update(clock()); // (étape 262 : météorites, tonnerre du chaos)
    electro.update(Math.max(0, Number.isFinite(dt) ? dt : 0)); // (étape 314 : les armées électrocutées)
    updateValerion(Math.max(0, Number.isFinite(dt) ? dt : 0)); // (étape 449 : Valérion — boucliers, régénération, bouton)
    updateKleomene(Math.max(0, Number.isFinite(dt) ? dt : 0)); // (étape 489 : Kleomène — le feu)
    craters.update(Math.max(0, Number.isFinite(dt) ? dt : 0)); // (étape 465)
    aura.update(Math.max(0, Number.isFinite(dt) ? dt : 0)); // (étape 442 : les protections anti-foudre crépitent)
    { // étape 264 : Éclipse totale — hors de la vue, tout devient noir (en fondu) ; tonnerre du chaos — l'orage gronde en permanence
      const dk = isDark();
      const want = dk && darkEventNow === 'eclipse' ? 1 : 0; // (étape 275 : fondu linéaire, adouci — plus lent au retour)
      const de = Math.max(0, Number.isFinite(dt) ? dt : 0);
      eclipseK = Math.min(1, Math.max(0, want > eclipseK ? eclipseK + de / 3 : eclipseK - de / 12));
      FOW.fowBlack.value = eclipseEase();
      // (étape 320 : pendant l'Éclipse totale aussi — des éclairs PUREMENT VISUELS : l'orage dans le ciel, et de temps en temps
      // un éclair qui touche le sol en crépitant, sans aucun dégât ; le vrai tonnerre du chaos, lui, est annoncé par le serveur)
      if (dk && (darkEventNow === 'thunder' || darkEventNow === 'eclipse') && pausedAtLocal === null) {
        stormNext -= dt;
        if (stormNext <= 0) {
          const ecl = darkEventNow === 'eclipse';
          stormNext = ecl ? 0.4 + Math.random() * 1.1 : 0.25 + Math.random() * 0.9;
          const c = controls.goal ?? { x: 0, z: 0 }, a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 110;
          const color = Math.random() < 0.5 ? '#9a5bff' : '#d79bff';
          if (ecl && Math.random() < 0.3) strike(c.x + Math.cos(a) * d * 0.6, c.z + Math.sin(a) * d * 0.6, { color, width: 0.6 + Math.random() * 0.4, electric: true });
          else strike(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, { color, width: 0.35 + Math.random() * 0.4, ground: false, top: 46 + Math.random() * 14 });
          stormFlash.style.opacity = String((ecl ? 0.03 : 0.06) + Math.random() * 0.12);
        }
      }
      for (let k = stirs.length - 1; k >= 0; k--) { // étape 265
        const st = stirs[k], t = Date.now();
        if (t >= st.until) { effects.rockBurst(st.x, st.z, 1.6); stirs.splice(k, 1); continue; }
        if (t < st.from) continue;
        effects.emitQuake(`stir${st.index}`, st.x, st.z, 4.5, dt, 45);
        if (t >= st.burst) { st.burst = t + 1800 + Math.random() * 1500; effects.rockBurst(st.x + (Math.random() - 0.5) * 3, st.z + (Math.random() - 0.5) * 3, 1.1); }
      }
      const fo = Number(stormFlash.style.opacity || 0);
      if (fo > 0) stormFlash.style.opacity = String(Math.max(0, fo - dt * 0.9));
    }
    updateArmyOverlays(now / 1000, dt, clock());
    if (pausedAtLocal === null) updateRepairs(dt, now, clock()); // en pause : plus d'étincelles ni de fumée
    updatePause();
    fsLabel();
    if (repairMode && !canAct()) exitRepair();
    for (const bd of buildList) { // poussière et étincelles sur les chantiers (et le centre qui s'améliore)
      if (pausedAtLocal !== null || clock() < bd.from) continue;
      if (bd.kind === 'exploit') { const r = resList[bd.ref]; if (r && fow.visibleAt(r[1], r[2])) effects.emitBuild(`b${bd.id}`, r[1], r[2], dt); }
      else if (bd.kind === 'tower' || bd.kind === 'barracks') { const t = towerList.find((q) => q.id === bd.ref); if (t && fow.visibleAt(t.x, t.z)) effects.emitBuild(`b${bd.id}`, t.x, t.z, dt, 2); }
    }
    effects.update(dt);
    { // Étape 383 : détournements en cours — des pièces d'or vont de l'exploitation aux pilleurs (visibles seulement)
      const flows = [], nowMs = clock();
      if (pausedAtLocal === null) for (const [index, [, , , armyId]] of Object.entries(captures)) {
        const r = resList[index], p = armyId !== undefined && armies.isShown(armyId) ? armies.positionOf(armyId, nowMs) : null;
        if (!r || !p || !fow.visibleAt(r[1], r[2])) continue;
        flows.push({ key: `cap:${index}`, x0: r[1], y0: (RESOURCE_INFO[r[0]]?.height ?? 3) * 0.6, z0: r[2], x1: p.x, z1: p.z });
      }
      coinFlow.update(dt, flows);
    }
    updateFloats(now);
    updateBarracksBars();
    updateOver(Date.now());
    updateRoster();
    if (!fogSeenSet) { fogSeenSet = true; const seenFn = (x, z) => fow.visibleAt(x, z); resources.setSeen(seenFn); decor.setSeen(seenFn); } // (étape 572 : sous le brouillard, pas d'effets)
    resources.update((now - t0) / 1000, camera, canvas.height);
    relics.update((now - t0) / 1000); // (étape 279)
    decor.setIndestructible(started && !isDark()); // (étape 569 : hors Obscurité, les monuments ne se brisent pas — la lueur violette)
    rocks.update(now); decor.update(now); // (étape 281 : le décor revenu émerge du sol — la terre remue autour)
    for (const i of rocks.emergingList()) { const k = ROCKS[i]; if (k && fow.visibleAt(k.x, k.z)) effects.emitQuake(`emr${i}`, k.x, k.z, k.r + 1, dt, 40); }
    for (const i of decor.emergingList()) { const k = DECOR[i]; if (k && fow.visibleAt(k.x, k.z)) effects.emitQuake(`emd${i}`, k.x, k.z, k.r + 1, dt, 40); }
    for (const i of decor.collapsingList()) { const k = DECOR[i]; if (k && fow.visibleAt(k.x, k.z)) effects.emitQuake(`col${i}`, k.x, k.z, k.r + 2, dt, 90); } // (étape 320 : la poussière de l'effondrement)
    { // étape 281 : le décor maudit — sa zone violette et ses crânes, pendant l'Obscurité
      cursedK += ((isDark() ? 1 : 0) - cursedK) * Math.min(1, dt * 1.2);
      const list = [];
      if (cursedK > 0.01) {
        // (étape 307 : les rochers ne sont plus maudits — neutres, destructibles à tout moment)
        // (étape 570 : plus de cercle de crânes autour des monuments — statue, arcs, temples, ruines)
        for (const q of relicList) if (relics.has(q.id) && fow.visibleAt(q.x, q.z)) list.push({ key: `o${q.id}`, x: q.x, z: q.z, r: relicR(q.id) }); // (étape 281 : les objets de la nuit aussi)
      }
      cursed.sync(list, cursedK, (now - t0) / 1000);
    }
    { // étape 279 : le bouclier de Néoptis — ses armées et ses bâtiments, pendant l'Obscurité
      shieldK += ((isDark() ? 1 : 0) - shieldK) * Math.min(1, dt * 1.5);
      const list = [];
      if (shieldK > 0.01) {
        const shielded = (o) => !!o && !eliminated.has(o) && !!heroPerk({ teams: teamOfId }, o, 'darkShield');
        for (const a of armyList) {
          if (!shielded(a.owner) || isConvoy(a) || !armies.isShown(a.id)) continue;
          const p = armies.positionOf(a.id, clock()); if (!p) continue;
          const r = (armies.radiusOf(a.id) || 3) + 0.8;
          list.push({ key: `a${a.id}`, x: p.x, z: p.z, r, h: Math.max(4.5, r * 0.9) });
        }
        for (const id of Object.keys(nameOfId)) {
          if (!shielded(id)) continue;
          const c = placement.zoneOf(id); if (!c || !seenBy({ owner: id, x: c[0], z: c[1] })) continue; // (étape 572 : pas sous le brouillard)
          const r = centerFootprint(ecoAll[id]?.ccLevel ?? 1) + 1.5;
          list.push({ key: `c${id}`, x: c[0], z: c[1], r, h: r * 0.95 });
        }
        for (const t of towerList) {
          if (!shielded(t.owner) || t.awaiting || !seenBy(t)) continue; // (étape 572)
          const r = (isBarracks(t) ? barracksFootprint(barracksLevel(ecoAll[t.owner])) : TOWER_RADIUS) + 1.2;
          list.push({ key: `t${t.id}`, x: t.x, z: t.z, r, h: r * 1.1 });
        }
        for (const [i, o] of Object.entries(exploited)) {
          const r = resList[i]; if (!r || !shielded(o) || !seenBy({ owner: o, x: r[1], z: r[2] })) continue; // (étape 572)
          list.push({ key: `e${i}`, x: r[1], z: r[2], r: 5, h: 5 });
        }
      }
      shields.sync(list, shieldK, (now - t0) / 1000);
    }
    boulders.update((now - t0) / 1000);
    refreshBar(clock());
    updateZoneRing(now / 1000, dt);
    if (menu.isOpen() && buildMenu && now - lastMenuRefresh > 500) { lastMenuRefresh = now; menu.update(buildMenu()); } // quantités et durées en direct
    syncPanel(now); // (étape 386 : les actions de l'élément sélectionné, dans le panneau)
    ocean.update((now - t0) / 1000);
    falls.update((now - t0) / 1000);
    { // (étape 165 : ombres recalculées à chaque image tant qu'une armée ou une caserne marche)
      const nowC = clock();
      const walking = armyList.some((a) => a.path?.length && !armyPosAt(a, nowC).arrived) || towerList.some((t) => t.path?.length)
        || rocks.emergingList().length > 0 || decor.emergingList().length > 0; // (étape 281 : le décor qui émerge)
      sunShadows.update(now, controls.moving, walking);
    }
    // Étape 221 : la foudre radioactive fait trembler l'écran
    const shaking = shake > 0.01 && pausedAtLocal === null;
    if (shaking) { _shakeSaved.copy(camera.position); camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; camera.position.z += (Math.random() - 0.5) * shake; }
    perfHud.beforeRender(); // (étape 375)
    renderer.render(scene, camera);
    perfHud.afterRender();
    if (shaking) camera.position.copy(_shakeSaved);
    shake = Math.max(0, shake - dt * 1.5);
  }
  raf = requestAnimationFrame(frame);

  return {
    /** Étape 354 : pendant l'écran de chargement — textures, assets de tous les niveaux, shaders, premier rendu ; `onProgress(p)`, p de 0 à 1. */
    async prewarm(onProgress) {
      try { aura.warm(); electro.warm(); relics.warm(); sky.warm(); } catch (e) { console.warn('prewarm : warm()', e); } // (étape 594 ; étape 595 : les météorites)
      const r = await prewarmScene({ renderer, scene, camera, groundY: GROUND_Y, effects, images: imagesReady, onProgress });
      onClientLog?.('prewarm', `${r.ms} ms (assets ${r.build}, textures ${r.textures}, shaders ${r.compile}, rendu ${r.render})`);
      return r;
    },
    terrain: { rings: allRings, contains: isLand, groundY: GROUND_Y },
    scene,
    camera,
    controls,

    /** Ressources de la carte : [[type, x, z], ...] (tirées par le serveur au lancement). */
    setResources(list) {
      resList = (list ?? []).map((r, i) => (r && !goneNodes.has(i) ? r : null)); // (étape 170 : sans les ressources épuisées)
      resources.set(shownRes(), exploited, ownerColor, isReinforced);
      boulders.set(resList, boulderHp);
      placement.setObstacles(resList.filter(Boolean).map(([, x, z]) => [x, z]));
    },
    /** Placement des joueurs : { radius, endLocal, durationMs, me, zones } (heure de fin sur l'horloge locale). */
    setPlacement(cfg) {
      overlay.hidden = true;
      placement.configure({ ...cfg, colorOf: (id) => colorFor(spawnOf[id]) });
      applyLevels();
    },
    /**
     * Économie : { exploited: {indice: joueur}, economy: { idJoueur: { workers, stock, rates, at, zone } }, me, offset }.
     * Les heures (`at`) sont celles du serveur : `offset` les ramène à l'horloge de cet ordinateur.
     */
    setEconomy({ exploited: next = {}, economy = {}, armies: nextArmies = [], towers: nextTowers = [], mines: nextMines = null, nukes: nextNukes = [], irradiated: nextIrr = [], antinukes: nextAnti = {}, sabotaged: nextSab = {}, captures: nextCaptures = {}, fallen: nextFallen = [], hp = null, eliminated: out = [], repairs: nextRepairs = null, zones: knownZones = null, fog: fogOn = false, explored = null, builds: nextBuilds = [], threat = false, depleted = [], exhausted: nextExhausted = {}, reserves: nextReserves = {}, boulders: nextBoulders = null, rocks: nextRocks = null, decor: nextDecor = null, cycleFrom = null, darkEvent = null, relics: nextRelics = null, alliances: nextAlliances = null, allyRequests: nextReqs = null, allyCooldowns: nextCools = null, shields: nextShields = {}, blazes: nextBlazes = [], me = myId, offset = 0 }) {
      shieldState = nextShields ?? {}; // (étape 449)
      blazeList = (nextBlazes ?? []).map((b) => ({ ...b, id: `${b.owner}:${b.from}`, from: b.from - offset, until: b.until - offset })); // (étape 489 : heures locales ; étape 492 : id — l'heure du SERVEUR, stable)
      if (nextRelics) { relicList = nextRelics; relics.set(relicList); } // (étape 279 : les objets de la nuit)
      if (nextAlliances) { // (étape 285 : mes alliances, mes demandes d'alliance — en heure locale)
        allianceUntil = Object.fromEntries(Object.entries(nextAlliances).map(([id, u]) => [id, u - offset]));
        allyReqs = (nextReqs ?? []).map((r) => ({ ...r, until: r.until - offset }));
        allyCooldowns = Object.fromEntries(Object.entries(nextCools ?? {}).map(([id, u]) => [id, u - offset]));
        updateRoster(); // (« allié » dans la liste des joueurs)
      }
      darkEventNow = darkEvent; // (étape 264 ; étape 560 : l'événement de l'Obscurité n'est plus annoncé)
      if (cycleFrom !== null) cycleFromLocal = cycleFrom - offset; // (étape 258 : le cycle du temps)
      const prevBuilds = buildList;
      // Étape 170 : réserves des ressources ; les ressources épuisées disparaissent (leur place est libre)
      reserveOf = Object.fromEntries(Object.entries(nextReserves ?? {}).map(([i, [left, at, rate]]) => [i, { left, at: at - offset, rate }]));
      resources.setExhausted(Object.keys(nextExhausted ?? {})); // (étape 319 : exploitations épuisées, à l'arrêt)
      let gone = false;
      for (const i of depleted ?? []) {
        if (goneNodes.has(i)) continue;
        goneNodes.add(i);
        if (resList[i]) { resList[i] = null; gone = true; }
        if ((selectedOther?.kind === 'node' || selectedOther?.kind === 'exploit') && selectedOther.index === i) select(null);
      }
      if (gone) placement.setObstacles(resList.filter(Boolean).map(([, x, z]) => [x, z]));
      // Étape 196 : rochers — un rocher détruit : la ressource réapparaît (exploitable)
      if (nextRocks) { // (étape 201 : un rocher du décor détruit disparaît)
        rockHp = { ...nextRocks };
        rocks.setGone(ROCKS.map((_, i) => i).filter((i) => !(rockHp[i] > 0)));
      }
      if (nextDecor) { // (étape 281 : la statue, les ruines — brisées, ou revenues : elles émergent du sol)
        decorHp = { ...nextDecor };
        decor.setGone(DECOR.map((_, i) => i).filter((i) => !(decorHp[i] > 0)));
      }
      if (nextBoulders) {
        const sigOf = (h) => Object.keys(h).filter((k) => h[k] > 0).sort().join(',');
        const freed = sigOf(nextBoulders) !== sigOf(boulderHp);
        boulderHp = { ...nextBoulders };
        boulders.set(resList, boulderHp);
        if (freed) { resources.set(shownRes(), shownExploited(), ownerColor, isReinforced); labels.refresh(); }
      }
      buildList = (nextBuilds ?? []).map((b) => ({ ...b, from: b.from - offset, until: b.until - offset, ...(b.start !== undefined ? { start: b.start - offset } : {}) })); // (heures locales)
      fow.setEnabled(fogOn); // brouillard de guerre (coupé : éliminé, partie finie)
      if (explored && explored !== lastExplored) { lastExplored = explored; fow.setExplored(explored); } // reconnexion
      placement.syncCenters(knownZones); // centres ennemis découverts
      const nowFallen = new Set(nextFallen ?? []);
      for (const id of nowFallen) { // (étape 383 : centre détruit, le joueur reste en jeu tant qu'il a un bâtiment)
        placement.removeCenter(id);
        fallen.add(id);
        // (étape 388 : pas de message — l'explosion du centre suffit)
      }
      for (const id of [...fallen]) if (!nowFallen.has(id)) { fallen.delete(id); if (!eliminated.has(id)) placement.restoreCenter(id); } // (étape 448 : reconstruit)
      startSpots.setOccupied(Object.entries(knownZones ?? {}).filter(([id]) => !out.includes(id)).map(([, c]) => c)); // (pas de repère sous un centre connu)
      const prevHp = hpState ? JSON.parse(JSON.stringify(hpState)) : null; // (pour l'alerte d'attaque)
      const prevArmies = armyList;
      if (hp) hpState = hp;
      if (nextRepairs) { repairs = nextRepairs; updateRepairCursor(); } // réparation commencée ou finie : le curseur change sous la souris
      if (resumePending) { resumePending = false; pausedAtLocal = null; } // reprise : l'horloge repart avec les heures recalées
      for (const id of out ?? []) {
        placement.removeCenter(id); // centre de commandement détruit (aussi après une reconnexion)
        if (eliminated.has(id)) continue;
        eliminated.add(id);
        if (id === (me ?? myId)) showEliminated();
        else notify(leftIds.has(id) ? `${nameOfId[id] ?? 'Un joueur'} a quitté la partie : ses bâtiments et ses armées sont détruits.` : `${nameOfId[id] ?? 'Un joueur'} est éliminé !`);
      }
      armyList = (nextArmies ?? []).map((a) => ({ ...a, at: (a.at ?? 0) - offset, // heures ramenées à l'horloge locale
        ...(a.arriveAt && { arriveAt: a.arriveAt - offset }), // (convoi d'ouvriers : heure d'arrivée, étape 144)
        ...(a.buryUntil && { buryUntil: a.buryUntil - offset, buryFrom: (a.buryFrom ?? a.buryUntil) - offset }), // (étape 236)
        ...(a.quakeUntil && { quakeUntil: a.quakeUntil - offset }), ...(a.quakeReadyAt && { quakeReadyAt: a.quakeReadyAt - offset }),
        ...(a.sabotageReadyAt && { sabotageReadyAt: a.sabotageReadyAt - offset }), ...(a.burnUntil && { burnUntil: a.burnUntil - offset }) })); // (étape 489 : la brûlure)
      sabotaged = Object.fromEntries(Object.entries(nextSab ?? {}).map(([i, sb]) => [i, sb.until - offset]));
      captures = Object.fromEntries(Object.entries(nextCaptures ?? {}).map(([i, [by, since, until, army]]) => [i, [by, since - offset, until - offset, army]])); // (étape 381 ; étape 383 : + l'armée)
      nukeList = (nextNukes ?? []).map((n) => ({ ...n, at: n.at - offset, ...(n.until && { until: n.until - offset }) }));
      irradiated = new Set(nextIrr ?? []);
      armies.set(armyList, ownerColor, started);
      // Étape 137 : des soldats ont rejoint une de mes armées -> « +N soldats » au-dessus d'elle, qui monte et s'efface
      if (prevArmies.length) {
        const before = new Map(prevArmies.map((a) => [a.id, a]));
        for (const a of armyList) {
          const p0 = before.get(a.id);
          if (!p0 || a.owner !== (me ?? myId) || kindOf(a) === 'turret' || isConvoy(a) || !(a.men > p0.men)) continue;
          const pos = armies.positionOf(a.id, clock()) ?? { x: a.x, z: a.z };
          const d = a.men - p0.men;
          floatText(pos.x, pos.z, ARMY_HEIGHT + 0.6, [{ text: `+${d} soldat${d > 1 ? 's' : ''}`, color: '#8ff08a' }]);
        }
      }
      if (nextMines) { mineList = nextMines; mines.set(mineList, ownerColor); }
      towerList = (nextTowers ?? []).map((t) => ({ ...t, ...(t.buildUntil && { buildUntil: t.buildUntil - offset }), ...(t.path && { at: t.at - offset, ax: t.x, az: t.z }) })); // (heures locales ; étape 162 : une caserne en marche garde son point de départ)
      walkBarracks(0); // (à sa place de maintenant, avant d'être redessinée)
      towers.set(towerList.filter((t) => !t.awaiting).map((t) => ({ ...t, // (étape 146 : une tour qui attend ses ouvriers n'existe pas encore sur la carte)
 // (caserne : l'asset du niveau de son centre, étape 135)
        ...(isBarracks(t) && { level: barracksLevel(economy[t.owner] ?? ecoAll[t.owner]) }), // (étape 340 : l'économie qui arrive — ecoAll n'est mis à jour que plus bas)
        building: !!(buildingOf('tower', t.id) || buildingOf('barracks', t.id)), // en chantier : caché sous l'échafaudage, mais survolable et attaquable (étape 140)
      })), ownerColor, started);
      for (const t of towerList) towers.setReinforced(t.id, !isBarracks(t) && (economy[t.owner]?.towerHpMult ?? ecoAll[t.owner]?.towerHpMult ?? 1) > 1); // socle plus gros (pas les casernes)
      antinukes = nextAnti ?? {};
      detectAttacks(prevHp, prevArmies, next, threat); // étape 121 : suis-je attaqué ? (étape 197 : la base toujours ; une armée : si elle ne se battait pas déjà, ou si l'adversaire a commencé)
      if (selectedOther?.kind === 'tower' && !towerList.some((t) => t.id === selectedOther.id)) selectedOther = null;
      // Salves des canonniers : des boulets lancés en cloche vers la cible, à chaque nouvelle salve annoncée par le serveur
      for (const a of armyList) {
        if (!a.volleyAt || volleySeen.get(a.id) === a.volleyAt) continue;
        volleySeen.set(a.id, a.volleyAt);
        if (a.volleyAt - offset < Date.now() - 1500 || (!a.engaged && !a.volleyTo)) continue; // ancienne salve (reconnexion) : rien à dessiner
        // (étape 154 : l'endroit visé est annoncé avec la salve — dessinée même si la cible disparaît ; les dégâts arrivent à l'impact)
        const p = armies.positionOf(a.id, clock()), q = a.volleyTo ?? targetPosition(a.engaged, clock());
        if (p && (kindOf(a) === 'turret' || kindOf(a) === 'ancient') && (isAlly(a.owner) || fow.visibleAt(p.x, p.z))) playAt(kindOf(a) === 'ancient' ? SFX_ANCIENT_SHOT : SFX_TURRET_SHOT, p.x, p.z, 1); // (étape 466 : son propre tir) // (étape 462 : la tourelle ancienne aussi)
        if (p && q && kindOf(a) === 'ancient') { // (étape 462 : plusieurs boulets regroupés, puis une grosse déflagration au point visé)
          // (étape 465 : un éclat brillant aux canons ; des boulets qui touchent en ANCIENT.fly s ; une boule de feu limitée à la zone
          // de dégâts ; un cratère qui s'efface vite ; un léger tremblement au tir)
          const muzzles = armies.turretShot(a.id, q[0], q[1]) ?? [[p.x, 7, p.z]];
          for (const m of muzzles) effects.muzzleFlash(m[0], m[1], m[2], q[0] - m[0], q[1] - m[2]);
          // (étape 469 : plus de boulets — l'impact suit le tir)
          if (!document.hidden) { effects.fireball(q[0], q[1], ANCIENT.radius); craters.add(q[0], q[1], ANCIENT.radius * 0.75); }
          const cam = controls.goal ?? null, far = cam ? Math.hypot(cam.x - p.x, cam.z - p.z) : 0;
          if (far < 90) shake = Math.max(shake, 0.14 * (1 - far / 90) + 0.03);
        } // (étape 235 : le tir, localisé ; étape 252 : les canonniers ont leur son en continu)
        else if (p && q && kindOf(a) === 'turret') { // tourelle mécanique : plusieurs gros obus d'affilée, une explosion à chaque impact
          const muzzles = armies.turretShot(a.id, q[0], q[1]) ?? [[p.x, 6.2, p.z]];
          const late = Math.max(0, (clock() - (a.volleyAt - offset)) / 1000); // (annoncée un peu après le départ : on rattrape)
          for (let k = 0; k < TURRET_SALVO_N; k++) {
            const m = muzzles[k % muzzles.length];
            effects.shell(m[0], m[1], m[2], q[0] + (Math.random() - 0.5) * 1.6, q[1] + (Math.random() - 0.5) * 1.6, Math.max(0, k * TURRET_SALVO_GAP_S - late), 0.5);
          }
        }
        else if (p && q) effects.lob(p.x, p.z, q[0], q[1], Math.max(3, Math.min(14, a.men ?? 1)));
      }
      if (selectedArmy !== null && !armyList.some((a) => a.id === selectedArmy)) selectedArmy = null;
      if (groupArmies.length && groupArmies.some((id) => !armyList.some((a) => a.id === id))) { // armées détruites : retirées du groupe
        const left = groupArmies.filter((id) => armyList.some((a) => a.id === id));
        if (left.length > 1) groupArmies = left; else selectArmies(left);
      }
      const changed = JSON.stringify(next) !== JSON.stringify(exploited);
      exploited = next;
      if (me) myId = me;
      ecoAll = {};
      for (const [id, e] of Object.entries(economy ?? {})) ecoAll[id] = { ...e, atLocal: e.at - offset, zone: { ...e.zone, at: e.zone.at - offset }, ...(e.shieldReadyAt && { shieldReadyLocal: e.shieldReadyAt - offset }), ...(e.stormReadyAt && { stormReadyLocal: e.stormReadyAt - offset }), ...(e.invisReadyAt && { invisReadyLocal: e.invisReadyAt - offset }), ...(e.blazeReadyAt && { blazeReadyLocal: e.blazeReadyAt - offset }), ...(e.eyeReadyAt && { eyeReadyLocal: e.eyeReadyAt - offset }), ...(e.eyeUntil && { eyeUntilLocal: e.eyeUntil - offset }) }; // (étape 489 ; étape 496 : l'œil de Néoptis) // (étape 449 ; étape 474 ; étape 480)
      eco = ecoAll[myId] ?? null;
      applyLevels();
      refreshFlowers(); // (étape 344 : un bâtiment posé sur des fleurs les fait disparaître)
      const sitesSig = buildList.filter((b) => b.kind === 'exploit' || b.kind === 'tower' || b.kind === 'barracks' || b.kind === 'center').map((b) => `${b.kind}${b.ref}`).join()
        + '|' + Object.keys(hpState.exploits ?? {}).join(); // (étape 151 : une exploitation qui reçoit ses PV — chantier commencé — se redessine)
      if (changed || gone || reinforcedSig() !== lastReinforced || sitesSig !== lastSites) { lastReinforced = reinforcedSig(); lastSites = sitesSig; resources.set(shownRes(), shownExploited(), ownerColor, isReinforced); labels.refresh(); }
      // Chantiers : exploitations et tours en première construction
      const ccUp = buildList.find((b) => b.owner === myId && b.kind === 'upgrade' && CENTER_LEVEL_UP[b.ref]); // mon centre s'améliore
      const myCenter = ccUp && placement.zoneOf(myId);
      sites.set(buildList.filter((b) => b.kind === 'exploit' || b.kind === 'tower' || b.kind === 'barracks').map((b) => {
        const p = b.kind === 'exploit' ? resList[b.ref] && [resList[b.ref][1], resList[b.ref][2]] : (() => { const t = towerList.find((q) => q.id === b.ref); return t && [t.x, t.z]; })();
        return p && { key: `${b.kind}:${b.ref}`, x: p[0], z: p[1], color: colorFor(spawnOf[b.owner]), scale: b.kind === 'tower' ? 0.75 : b.kind === 'barracks' ? 0.85 : 1 };
      }).filter(Boolean).concat(buildList.filter((b) => b.kind === 'center' && Number.isFinite(b.x)).map((b) => ({ key: `rebuild:${b.owner}`, x: b.x, z: b.z, color: colorFor(spawnOf[b.owner]), scale: 1.5 }))) // (étape 448 : un centre reconstruit, en chantier)
        .concat(myCenter ? [{ key: 'center:me', x: myCenter[0], z: myCenter[1], color: colorFor(spawnOf[myId]), ring: true, height: Math.min(7.5, centerHeight(eco?.ccLevel ?? 1) * 0.85) }] : []));
      // Étape 223 : un de mes chantiers commence (les ouvriers arrivés disparaissent dedans) -> le son du chantier
      if (started) {
        const had = new Set(prevBuilds.map((b) => b.id));
        const nb = buildList.find((b) => b.owner === myId && !had.has(b.id) && (b.kind === 'exploit' || b.kind === 'tower' || b.kind === 'barracks' || (b.kind === 'upgrade' && CENTER_LEVEL_UP[b.ref]))); // (étape 230 : et l'évolution du centre)
        if (nb) { // (étape 235 : localisé, au chantier)
          const at = nb.kind === 'exploit' ? (resList[nb.ref] ? [resList[nb.ref][1], resList[nb.ref][2]] : null) : nb.kind === 'upgrade' ? placement.zoneOf(myId) : (() => { const t = towerList.find((q) => q.id === nb.ref); return t ? [t.x, t.z] : null; })();
          playOnce(SFX_BUILD, 0.9, at);
        }
      }
      // Collecte : quand une de mes exploitations termine son chantier, « 🪵 Collecte de bois » au-dessus d'elle
      for (const b of prevBuilds) {
        if (b.kind !== 'exploit' || b.owner !== (me ?? myId) || buildList.some((q) => q.id === b.id) || next?.[b.ref] !== b.owner) continue;
        const r = resList[b.ref], c = r && COLLECT[r[0]];
        if (c) floatText(r[1], r[2], 5, [{ text: `${c.icon} Collecte ${c.name}`, color: '#8ff08a' }, { text: `+${EXPLOIT[r[0]]?.rate ?? 1} / s`, color: '#c9f7c4' }]);
      }
      // Didacticiel (étape 155) : ma première exploitation est prête -> l'étape « Acheter des ouvriers » peut venir (refreshBar)
      // (étape 144 : une ressource réservée par des ouvriers en route n'a pas encore de PV : ce n'est pas encore une exploitation)
      if (started && !firstExploitReady && Object.entries(exploited).some(([i, o]) => o === myId && hpState?.exploits?.[i] !== undefined && !buildList.some((q) => q.kind === 'exploit' && String(q.ref) === i))) firstExploitReady = true;
      if (menu.isOpen() && buildMenu) menu.update(buildMenu()); // le menu ouvert reflète les nouvelles quantités
      if (pmenu.isOpen() && panelBuild) pmenu.update(panelBuild()); // (étape 386 : le panneau aussi)
      refreshBar(clock());
    },
    notify,
    /**
     * Pause : { by, byName, at, offset } (heure du serveur et écart avec la mienne) ou null pour la reprise. À la reprise, l'horloge
     * ne repart qu'avec l'économie suivante, déjà recalée par le serveur (sinon tout sauterait de la durée de la pause).
     */
    setPause(p) {
      pauseResume.disabled = pauseBtn.disabled = false;
      if (p) {
        pauseInfo = { by: p.by, byName: p.byName, system: !!p.system };
        setAudioPaused(true); // (étape 260 : la musique et les sons s'arrêtent aussi)
        pausedAtLocal = p.at - (p.offset ?? 0);
        resumePending = false;
        menu.hide();
        exitRepair();
        downAt = null;
      } else if (pauseInfo) {
        pauseInfo = null;
        setAudioPaused(false);
        resumePending = true;
        setTimeout(() => { if (resumePending) { resumePending = false; pausedAtLocal = null; } }, 1500); // au cas où
      }
    },
    /** Étape 259 : les joueurs déconnectés : [{ id, name, at, kickAt }] (heures du serveur) ; offset : serveur - local. */
    setDropped(list, offset = 0) {
      droppedList = (list ?? []).map((d) => ({ ...d, kickAt: d.kickAt - offset }));
      for (const r of dropRows.values()) r.btn.dataset.can = ''; // (recalculé)
      updatePause();
    },
    setCountdown() {}, // le compte à rebours 3, 2, 1 est remplacé par le placement
    begin() {
      started = true;
      overlay.hidden = true;
      resourceBar.show(true);
      commerce.show(true);
      // (étape 502 : la barre du bas a sa propre hauteur, en dvh — plus mesurée sur « Ressources »)
      upgradesPanel.show(true);
      infoPanel.element.hidden = false;
      armySelPanel.element.hidden = false; // (étape 581)
      { const who = DIEU_REINES.has(teamOfId[myId]) ? 'femme' : 'homme'; preloadSfx(['base', 'armee'].map((k) => new URL(`../../../audio/abondance/voix/${who}/alerte-${k}.mp3`, import.meta.url).href)); } // (étape 228)
      productionPanel.show(false); // (étape 386 : plus de panneau « Production » — ses notifications « prêt » restent)
      refreshBar(clock());
      placement.lock(); // le serveur envoie ensuite les zones définitives (zones_final)
    },
    setPlayers({ players, me, hostId: host, spawns = {} }) {
      myId = me;
      hostId = host ?? hostId;
      for (const p of players) { spawnOf[p.id] = spawns[p.id] ?? 1; nameOfId[p.id] = p.name; }
      for (const p of players) teamOfId[p.id] = p.team ?? null; // (étape 180 : les équipes)
      rosterList = players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, bot: p.bot ?? null, spawn: spawns[p.id] ?? 1, team: p.team ?? null, ally: p.id !== me && isAlly(p.id) }));
      rosterSig = '';
      updateRoster();
      if (Object.keys(exploited).length > 0) resources.set(shownRes(), shownExploited(), ownerColor, isReinforced); // les couleurs des joueurs sont connues
      if (armyList.length > 0) { armies.set([], ownerColor); armies.set(armyList, ownerColor, false); }
    },
    setProgress() {},
    /** Étape 262 : événements de l'Obscurité annoncés par le serveur (météorites, tonnerre du chaos) ; offset : serveur - local. */
    onSky(events, offset = 0) { if (started) sky.add(events, offset, clock()); },
    /** Étape 264 : un gisement qui émerge (Cristaux luminescents) : il sort de terre jusqu'à emergeAt (heure du serveur). */
    setEmerging(index, emergeAt, offset = 0) { const until = emergeAt - offset; resources.setEmerging(index, until, until - DARK_EVENTS.crystal.emergeMs); groundStir(index, until - DARK_EVENTS.crystal.emergeMs, until);
    }, // (étape 560 : plus d'annonce — étape 267 : elle l'était à chaque Obscurité)
    /** Étape 265 : le gisement s'enfonce dans la terre jusqu'à goneAt (heure du serveur), puis disparaît. */
    setVanishing(index, goneAt, offset = 0) { const until = Math.max(Date.now() + 1000, goneAt - offset); resources.setVanishing(index, until); groundStir(index, Date.now(), until); },
    /** Étape 251 : un message d'un joueur (aux alliés ou à tous). */
    receiveChat(msg) { chat.receive(msg); },
    receiveCheat(msg) { if (typeof msg?.view === 'boolean') controls.setFreeView(msg.view); if (msg?.alert === true) testAttackAlert(); devConsole.receive(msg); }, // (étape 446 : « view on / off ») // (étape 376 : la réponse du serveur à une commande de la console)
    /** Étape 288 : le pillage — étape 320 : on pille ton exploitation ('start'), tes pilleurs pillent ('begin'), le butin de chaque seconde ('tick'). */
    onPillage(msg) {
      if (msg.event === 'tick') { if (msg.got && Number.isFinite(msg.x)) pillageFloat(msg.x, msg.z, msg.got, msg.victim !== myId); return; } // (étape 313 ; étape 320 : au-dessus de l'exploitation pillée)
      // Étape 381 : « Détourner » — le minuteur commence ('start' chez la victime, 'begin' chez le pilleur), s'arrête ('stop'), aboutit ('captured')
      const mineSide = msg.by === myId, who = nameOfId[mineSide ? msg.victim : msg.by] ?? 'Un joueur', what = STOCK_NAMES?.[msg.resource] ?? msg.resource ?? 'sa production';
      const secs = CAPTURE_MS / 1000;
      if (msg.event === 'start') { notifSound(); notify(`⚠️ Les pilleurs de ${who} détournent une de tes exploitations (${what}) : chasse-les avant ${secs} s ou elle sera à eux !`, 'error'); }
      else if (msg.event === 'begin') notify(`🏴 Tes pilleurs détournent une exploitation de ${who} : reste ${secs} s à portée pour en prendre le contrôle.`);
      else if (msg.event === 'stop') notify(mineSide ? 'Détournement interrompu : le minuteur repart de zéro.' : `Le détournement de ton exploitation par ${who} est interrompu.`);
      else if (msg.event === 'captured') {
        if (Number.isFinite(msg.x)) floatText(msg.x, msg.z, 5, [{ text: mineSide ? '🏴 Exploitation détournée !' : '🏴 Exploitation perdue', color: mineSide ? '#ffe27a' : '#ffb35c' }]);
        if (mineSide) notify(`🏴 L'exploitation de ${who} est à toi : tu récoltes ${what}.`);
        else { notifSound(); notify(`⚠️ ${who} a pris le contrôle d'une de tes exploitations (${what}).`, 'error'); }
      }
      else if (msg.event === 'bank') {
        const txt = lootLine(msg.loot);
        if (txt) { floatText(msg.x, msg.z, 4, [{ text: '💰 Butin encaissé', color: '#ffd27a' }, { text: `+${txt.replaceAll(' · ', ' · +')}`, color: '#ffe9b0' }]); notify(`💰 Butin encaissé : +${txt.replaceAll(' · ', ' · +')}`); }
      }
    },
    /** Étape 285 : une alliance proposée, envoyée, conclue, refusée, expirée ou finie (trahison, fin du temps). */
    onStormStrike(msg) { stormStrike(msg); }, // (étape 474 : l'éclair de Childéric)
    onAlliance(msg) {
      const other = msg.from === myId ? msg.to : msg.from, who = nameOfId[other] ?? 'Un joueur';
      const mins = Math.round(MESSENGER.allianceMs / 60000);
      if (msg.event === 'request') { notifSound(); notify(`🤝 ${who} te propose une alliance de ${mins} minutes : réponds dans la box des alliances, à droite.`); }
      else if (msg.event === 'sent') notify(`Demande d'alliance envoyée à ${who}.`);
      else if (msg.event === 'formed') { notifSound(); notify(`🤝 Alliance conclue avec ${who} pour ${mins} minutes : vision partagée, vos armées ne s'attaquent plus.`); }
      else if (msg.event === 'refused') notify(msg.from === myId ? `${who} a refusé ton alliance.` : `Tu as refusé l'alliance de ${who}.`);
      else if (msg.event === 'expired') notify(msg.from === myId ? `${who} n'a pas répondu à ta demande d'alliance.` : `La demande d'alliance de ${who} a expiré.`);
      else if (msg.event === 'ended') {
        if (msg.reason === 'betrayal') notify(msg.by === myId ? `Tu as rompu ton alliance avec ${who}.` : `⚠️ ${who} t'a trahi : il attaque — votre alliance est rompue.`, msg.by === myId ? null : 'error');
        else { notifSound(); notify(`L'alliance avec ${who} est terminée.`); }
      }
    },
    onEvent(msg) {
      if (msg.type === 'zone_set') placement.setZone(msg.playerId, msg.x, msg.z);
      else if (msg.type === 'zones_final') {
        placement.lock(msg.zones, msg.random);
        applyLevels();
        if (msg.hp) hpState = msg.hp;
        if (msg.resources) { this.setResources(msg.resources); labels.refresh(); } // + une forêt de départ par joueur
      }
      else if (msg.type === 'repair_stopped') { // plus assez de bois : message au-dessus de l'élément (seulement pour son propriétaire)
        for (const ev of msg.events ?? []) {
          if (ev.owner !== myId) continue;
          const kind = ev.key.slice(0, ev.key.indexOf(':'));
          const p = targetPosition(ev.key, clock()) ?? [ev.x, ev.z];
          floatText(p[0], p[1], kind === 'center' ? 6.5 : 3.5, [{ text: 'Tu n\'as plus assez de bois', color: '#ffb0a0' }]);
        }
      }
      else if (msg.type === 'game_over') showOver(msg, msg.serverTime - Date.now());
      else if (msg.type === 'depleted') { // étape 170 : une ressource épuisée explose (une explosion propre à chaque ressource)
        for (const ev of msg.events ?? []) { // (étape 319 : plus d'explosion — l'exploitation reste, à l'arrêt ; ses ouvriers rentrent à pied)
          if (ev.owner === myId) floatText(ev.x, ev.z, 4, [{ text: `${RESOURCE_INFO[ev.type]?.name ?? 'Ressource'} ${ev.type === 'forest' ? 'épuisée' : 'épuisé'}`, color: '#ffd27a' }, ...(ev.workers ? [{ text: `${ev.workers} ouvriers rentrent au centre`, color: '#8ff08a' }] : [])]);
        }
      }
      else if (msg.type === 'destroyed') { // explosions (bâtiments ou armées détruits)
        for (const ev of msg.events ?? []) {
          if ((ev.kind === 'center' || ev.kind === 'eliminated') && ev.left) leftIds.add(ev.owner); // (étape 205 : il a quitté la partie)
          if (ev.kind === 'eliminated') continue; // (étape 383 : éliminé après son centre — rien n'explose à sa place)
          if (ev.kind === 'relic') { // étape 279 : un objet de la nuit brisé — ses ressources, ou le sort qui s'en échappe
            effects.rockBurst(ev.x, ev.z, ev.type === 'stone' || ev.type === 'statue' ? 1.6 : 1.1);
            effects.depletion('crystal', ev.x, ev.z);
            playAt(SFX_ROCK, ev.x, ev.z, 0.9);
            relicList = relicList.filter((q) => q.id !== ev.id); relics.set(relicList);
            const name = NIGHT_RELICS.types[ev.type]?.name ?? 'Objet';
            if (ev.gift) {
              const got = Object.entries(ev.gift).filter(([, q]) => q > 0).map(([k, q]) => `+${q} ${q > 1 ? STOCK_PLURAL_ALL[k] : SELL_NAMES[k]}`).join(' · '); // (étape 280 : bois, charbon, pétrole, uranium, parfois des cristaux)
              floatText(ev.x, ev.z, 4, [{ text: `${name} brisé`, color: '#d9c6ff' }, ...(ev.to === myId && got ? [{ text: got, color: '#c9a2ff' }] : [])]);
            } else if (ev.spell === 'mark') {
              floatText(ev.x, ev.z, 4, [{ text: `${name} brisé`, color: '#d9c6ff' }, { text: 'Un esprit marque l\'armée !', color: '#b07cff' }]);
              if (ev.to === myId) { notifSound(); notify('Un esprit a marqué ton armée : Séléna la voit partout jusqu\'à la fin de l\'Obscurité.', 'error'); }
            } else if (ev.spell === 'madness') {
              floatText(ev.x, ev.z, 4, [{ text: `${name} brisé`, color: '#d9c6ff' }, { text: 'Un esprit rend l\'armée folle !', color: '#ff7ad9' }]);
              if (ev.by === myId) { notifSound(); notify('Séléna prend le contrôle d\'une armée ennemie folle pendant 20 s : commande-la !'); }
              else if (ev.to === myId) { notifSound(); notify(ev.by ? 'Un esprit a rendu ton armée folle : Séléna la contrôle pendant 20 s !' : 'Un esprit a rendu ton armée folle : elle n\'obéit plus pendant 20 s.', 'error'); }
            }
            continue;
          }
          if (ev.kind === 'rock' || ev.kind === 'decor') { // (étape 201 : un rocher du décor : un petit jet de pierres ; étape 281 : la statue, des ruines — et leurs ressources)
            if (ev.kind === 'decor') { // (étape 355 : un bâtiment du décor maudit tombe comme un bâtiment détruit — même explosion, même son, comme un centre de commandement)
              effects.explode(ev.x, ev.z, 0.7); // (étape 361 : moins large — les particules partent moins loin)
              destroySound(ev.x, ev.z);
            } else {
              effects.rockBurst(ev.x, ev.z, 1.2); // (étape 362 : la petite explosion d'une pierre sur une ressource — plus le gros jet de morceaux)
              playAt(SFX_ROCK, ev.x, ev.z, 0.95); // (étape 231 ; étape 235 : localisé)
            }
            const got = ev.to === myId && ev.gift ? Object.entries(ev.gift).filter(([, q]) => q > 0).map(([k, q]) => `+${q} ${q > 1 ? STOCK_PLURAL_ALL[k] : SELL_NAMES[k]}`).join(' · ') : '';
            const what = ev.kind === 'rock' ? 'Rocher brisé' : ev.type === 'statue' ? 'Statue de Guerrion brisée' : ev.type === 'arch' ? 'Arc de triomphe brisé' : ev.type === 'temple' ? 'Temple brisé' : 'Ruines brisées';
            floatText(ev.x, ev.z, 4, [{ text: what, color: '#e8e4da' }, ...(got ? [{ text: got, color: ev.gift?.wood ? '#d39a5e' : '#c9a2ff' }] : [])]); // (étape 321 : l'or d'un rocher ; étape 500 : du bois)
            continue;
          }
          if (ev.kind === 'boulder') { // (étape 196 : le rocher vole en éclats ; la ressource dessous est libérée)
            effects.rockBurst(ev.x, ev.z, 1.2); // (étape 201 : une petite explosion)
            playAt(SFX_ROCK, ev.x, ev.z, 0.95); // (étape 231 ; étape 235 : localisé)
            floatText(ev.x, ev.z, 4, [{ text: 'Rocher détruit', color: '#e8e4da' }, { text: `${RESOURCE_INFO[ev.type]?.name ?? 'Ressource'} libéré${ev.type === 'forest' ? 'e' : ''}`, color: '#8ff08a' }]);
            continue;
          }
          if (ev.kind === 'center' || ev.kind === 'tower' || ev.kind === 'exploit') destroySound(ev.x, ev.z); // (étape 223 : un des deux sons, au hasard ; étape 235 : localisé)
          if (ev.kind === 'army' && ['turret', 'ancient', 'troll', 'infantry', 'archer', 'saboteur'].includes(ev.armyKind ?? 'infantry')) { // étape 256 : la tourelle se disloque, le géant tombe à terre ; étape 257 : les soldats tombent
            armies.die(ev.armyKind ?? 'infantry', ev.x, ev.z, { onImpact: (ix, iz) => { // (le géant s'écrase : secousse et poussière)
              const cam = controls.goal ?? null, far = cam ? Math.hypot(cam.x - ix, cam.z - iz) : 0;
              if (far < 140) shake = Math.max(shake, 0.32 * (1 - far / 140) + 0.06);
              effects.rockBurst(ix, iz, 1.6);
            } });
          }
          if (ev.kind !== 'mine' && ev.kind !== 'nuke_intercepted' && !(ev.kind === 'army' && ev.armyKind === 'troll')) effects.explode(ev.x, ev.z, ev.kind === 'center' ? 1.8 : ev.kind === 'army' ? 0.8 : ev.kind === 'tower' ? 1.3 : ev.kind === 'mine_destroyed' ? 0.4 : 1);
          if (ev.kind === 'army' && ev.armyKind === 'turret') playAt(SFX_TURRET_DOWN, ev.x, ev.z, 1);
          if (ev.kind === 'army' && ev.armyKind === 'ancient') playAt(SFX_ANCIENT_DOWN, ev.x, ev.z, 1); // (étape 466 : sa propre destruction) // (étape 237 : une tourelle détruite)
          if (ev.kind === 'army' && ev.armyKind === 'troll') playAt(ev.dark ? SFX_GIANT_DEATH_DARK : SFX_GIANT_DEATH, ev.x, ev.z, 1); // (étape 278 : le géant obscur, le sien) // (étape 258 : le géant, son propre son)
          else if (ev.kind === 'army' && ['infantry', 'archer', 'saboteur'].includes(ev.armyKind ?? 'infantry')) playAt(SFX_ARMY_DEATH, ev.x, ev.z, 0.4); // (étape 252 : guerriers, canonniers, saboteurs, géant ; étape 255 : -8 dB)
          if ((ev.kind === 'army' && ev.armyKind === 'mine') || ev.kind === 'mine_destroyed') playAt(SFX_MINE_DOWN, ev.x, ev.z, 1); // (étape 237 : une mine détruite)
          if (ev.kind === 'mine') { effects.mineBlast(ev.x, ev.z); playAt(SFX_MINE_BOOM, ev.x, ev.z, 1); } // plus grosse, avec de la fumée (~2 s) ; étape 236 : son explosion, localisé
          if (ev.kind === 'nuke') effects.nukeBlast(ev.x, ev.z); // champignon atomique
          if (ev.kind === 'nuke_intercepted') { // (étape 442 : un éclair frappe le bâtiment protégé — sans dégâts — et se disperse en éclats)
            const s = ev.by ? shieldSpot(ev.by) : null, bx = s?.x ?? ev.x, bz = s?.z ?? ev.z, top = s ? s.h / 0.8 : 8;
            strike(bx, bz, { width: 1.3, bottom: top, deflect: true });
            setTimeout(() => {
              strike(bx, bz, { width: 0.8, bottom: top, deflect: true });
              effects.airBurst(bx, GROUND_Y + top, bz);
              aura.zap(bx, bz, (s?.r ?? 4) * 1.3, top * 1.1, 900);
            }, 90);
            playAt(SFX_ANTIBOLT, bx, bz, 1); // (étape 444 : son, plus de texte au-dessus du bâtiment)
          }
          if (ev.kind === 'mine') floatText(ev.x, ev.z, 3, [{ text: `Mine : ${MINE_DAMAGE} dégâts`, color: '#ffb36b' }]);
          if (ev.kind === 'mine_destroyed') floatText(ev.x, ev.z, 3, [{ text: 'Mine détruite', color: '#ffb36b' }]);
          // Gains et pertes, au-dessus de l'asset détruit, pour tout le monde
          // (étape 154 : un joueur éliminé — ses bâtiments tombent avec son centre : les pertes et le butin, seulement sur le centre)
          if (ev.cascade) continue;
          const lines = [];
          if (ev.kind === 'center') { // étape 260 : un joueur éliminé — pas ses pertes ; le butin de chacun, en cases par ressource
            const mineLoot = (ev.loot ?? []).filter((l) => l.to === myId); // (étape 261 : chacun ne voit que SON butin — rien s'il n'a pas participé)
            if (mineLoot.length) lootFloat(ev.x, ev.z, 7, mineLoot);
          } // (étape 452 : plus de pertes affichées — ouvriers, ressources — au-dessus d'un bâtiment détruit ; le butin reste)
          for (const l of ev.kind === 'center' ? [] : ev.loot ?? []) {
            const t = fmtLoot('+', l.stock);
            if (t) lines.push({ text: `${nameOfId[l.to] ?? '?'} : ${t}`, color: colorFor(spawnOf[l.to]) });
          }
          floatText(ev.x, ev.z, ev.kind === 'center' ? 7 : 4, lines);
          const mine = (ev.loot ?? []).find((l) => l.to === myId); // ma part du butin : au prorata de mes dégâts sur ce centre
          if (mine) {
            const parts = [];
            for (const [k, v] of Object.entries(mine.stock ?? {})) if (v >= 1) parts.push(`+${Math.floor(v)} ${SELL_NAMES[k]}`);
            if (parts.length) notify(`Butin de ${nameOfId[ev.owner] ?? 'ton adversaire'} (${mine.share} % des dégâts) : ${parts.join(', ')}`);
          }
        }
        labels.refresh();
      }
    },
    applySnapshot() {},

    dispose() {
      running = false;
      // (étape 233 : la musique et les sons s'arrêtent EN PREMIER — une erreur plus bas ne doit pas la laisser jouer)
      try { setAudioPaused(false); stopMusic(); offMute(); document.removeEventListener('pointerdown', closeVolume, true); } catch (err) { console.error(err); }
      try { for (const h of effectSounds.values()) h.stop(0.3); armyVoice?.stop(0.2); alertVoice?.stop(0.2); } catch (err) { console.error(err); }
      boulders.dispose();
      cancelAnimationFrame(raf);
      observer?.disconnect();
      controls.dispose();
      perfHud.dispose(); // (étape 375)
      devConsole.dispose(); // (étape 376)
      canvas.removeEventListener('contextmenu', onContextMenu);
      menu.dispose();
      clearTimeout(toastTimer);
      ring.dispose();
      selDisc.dispose();
      foeDisc.dispose();
      disposeSelRings(); // (étape 580)
      labels.dispose();
      placement.dispose();
      resources.dispose();
      armies.dispose();
      towers.dispose();
      mines.dispose();
      mineCursor.dispose();
      mineRing.dispose();
      towerRings.forEach((r) => r.dispose());
      orders.dispose();
      rangeRing.dispose();
      effects.dispose();
      coinFlow.dispose(); // (étape 383)
      pmenu.dispose(); // (étape 386)
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('dblclick', onDblClick); // (étape 401)
      canvas.removeEventListener('pointermove', onBoxMove);
      boxEl.remove();
      window.removeEventListener('blur', cancelBox);
      document.removeEventListener('visibilitychange', onHidden);
      document.removeEventListener('fullscreenchange', fsLabel);
      document.removeEventListener('webkitfullscreenchange', fsLabel);
      fsBtn.remove();
      stopStars(); // (étape 545)
      if (gameActions && gameActionsHome) { gameActions.classList.remove('is-docked'); gameActionsHome.append(gameActions); } // (étape 530)
      if (fsElement()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); // retour au salon : on quitte le plein écran
      window.removeEventListener('keydown', onKey);
      chat.dispose();
      dayCycle.dispose();
      sky.dispose();
      electro.dispose(); aura.dispose(); shieldAura.dispose(); shieldBubbles.dispose(); healPlus.dispose(); halos.dispose(); voidHalos.dispose(); craters.dispose(); fireFx.dispose(); blazeCursor.dispose?.(); // (étape 449 ; étape 462)
      window.removeEventListener('resize', resize);
      island.dispose();
      rocks.dispose(); relics.dispose(); shields.dispose(); // (étape 279)
      rivers.dispose();
      decor.dispose();
      cursed.dispose();
      startSpots.dispose();
      sites.dispose();
      onboarding.dispose();
      offHpPref();
      bkLayer.remove();
      commerce.dispose();
      rosterPanel.dispose?.(); // (étape 585 : la bulle du passif)
      armySelPanel.dispose(); // (étape 581)
      upgradesPanel.dispose();
      productionPanel.dispose();
      panelObserver?.disconnect();
      bottomLeft.remove();
      fow.dispose();
      shadow.dispose();
      falls.dispose();
      container.classList.remove('dn-void');
      sunShadows.dispose();
      ocean.dispose();
      disposing = true;
      lostNote.remove();
      renderer.dispose();
      renderer.forceContextLoss(); // (étape 325 : le contexte WebGL est rendu tout de suite — sinon ils s'accumulent d'une partie à l'autre)
      container.replaceChildren();
    },
  };
}
