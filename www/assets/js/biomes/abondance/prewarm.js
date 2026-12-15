// Étape 354 : TOUT PRÊT AU DÉPART — pendant l'écran de chargement, on prépare ce qui, sinon, se préparerait en pleine partie (et
// ferait une saccade la première fois) :
//  1. les textures (ombres cuites…) : on attend qu'elles soient toutes arrivées ;
//  2. les assets de TOUS les niveaux : centres de commandement 1 à 5, tours, casernes 0 à 4 (classiques et obscures), chaque
//     ressource et chaque exploitation (renforcée, épuisée, Obscurité), chaque type d'armée, les mines, les hologrammes de pose, les
//     explosions : créés une fois, hors de la vue (leurs géométries partagées restent en cache, réutilisées telles quelles ensuite) ;
//  3. les shaders : compilés par la carte graphique avant le départ (en parallèle quand le navigateur le permet), tout ce qui est
//     dans la scène compris (même ce qui est encore caché) ;
//  4. un premier rendu de tout, dans une petite image invisible : textures et géométries envoyées à la carte graphique (étape 594 :
//     la carte d'ombre comprise — les shaders d'ombre portée).
// Étape 594 : aussi les images de l'interface, décodées ; les éclairs d'électrocution et les objets de la nuit (game.js : warm()).
// Étape 595 : les variantes de shader (transparent, double face : survol, sélection, mort), le fantôme de chaque armée, les
// météorites, l'exploitation sélectionnée ; les éclats des tourelles et les corps des soldats, calculés d'avance.
// Étape 648 : mis à jour — les hologrammes des bâtiments commandés (tours, casernes, exploitations), la mine enterrée obscure, la
// mine enterrée qui vole en éclats, la salve des canonniers et le tir de la tourelle mobile (feu aux canons, petite explosion) ; et
// tout le préchauffage est enfoui à WARM_DEPTH sous le terrain (en plus d'être loin de la carte) : rien ne peut en dépasser.
// La progression (0 à 1) est donnée à l'écran de chargement au fil de ces étapes.
import * as THREE from 'three';
import { createCommandCenters } from './command-center.js';
import { createTowers } from './tower.js';
import { createResources, RESOURCE_TYPES } from './resources.js';
import { createArmies } from './army.js';
import { createMines } from './mines.js';
import { ARMY_TYPES } from './zones.js';
// (étape 493 : les effets des Dieux-rois — créés à la demande en partie : on en fait un exemplaire ici)
import { createShieldBubbles } from './shield-bubble.js';
import { createHealPlus } from './heal-plus.js';
import { createProsperityHalos } from './prosperity-halo.js';
import { createCraters } from './craters.js';
import { createFireFx } from './fire-fx.js';
// (étape 494 : ce qui n'apparaît qu'en cours de partie)
import { createConstructionSites } from './construction.js';
import { createArmyOrders } from './army-orders.js';
import { createCursedZones } from './cursed-zones.js';
import { createCoinFlow } from './coin-flow.js';
import { createShields } from './dark-shields.js';

// --- 1. Les textures en cours de chargement (toutes passent par le gestionnaire par défaut de three.js) ---
const pending = new Set();
const mgr = THREE.DefaultLoadingManager;
const itemStart = mgr.itemStart.bind(mgr), itemEnd = mgr.itemEnd.bind(mgr);
mgr.itemStart = (url) => { pending.add(url); itemStart(url); };
mgr.itemEnd = (url) => { pending.delete(url); itemEnd(url); };

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Attend la fin des téléchargements de textures (au plus `maxMs` : une image manquante ne bloque pas le départ) ; étape 594 : et
 * celle des images de l'interface (miniatures, portraits, fonds), téléchargées ET décodées (`images` : une promesse).
 */
async function texturesReady(onProgress, maxMs = 20000, images = null) {
  const t0 = performance.now(), total = Math.max(1, pending.size);
  let imagesDone = !images;
  images?.finally(() => { imagesDone = true; });
  while ((pending.size || !imagesDone) && performance.now() - t0 < maxMs) {
    onProgress(1 - pending.size / Math.max(total, pending.size));
    await sleep(50);
  }
  onProgress(1);
}

const WARM_DEPTH = -1000; // (étape 648 : m — le préchauffage, bien sous le terrain)

/** 2. Un exemplaire de chaque asset, dans un groupe à part (loin de la carte, et bien sous le terrain : WARM_DEPTH). */
function buildWarmContent(root, { groundY, camera, effects }) {
  const X = 4000, Z = 4000, col = () => '#c84040';
  // Centres de commandement, niveaux 1 à 5
  const centers = createCommandCenters({ scene: root, groundY });
  for (let l = 1; l <= 5; l++) centers.add(`warm${l}`, X + l * 40, Z, '#c84040', false, l);
  // Tours d'influence (normale, renforcée, avec radar) et casernes 0 à 4, classiques et obscures (+ les hologrammes de pose)
  const towers = createTowers({ scene: root, groundY });
  const tl = [{ id: 1, owner: 'w', x: X, z: Z + 60 }, { id: 2, owner: 'w', x: X + 20, z: Z + 60 }];
  for (let l = 0; l <= 4; l++) for (const dark of [false, true]) tl.push({ id: 10 + l * 2 + (dark ? 1 : 0), owner: 'w', type: 'barracks', level: l, dark, x: X + 40 + l * 25, z: Z + 60 + (dark ? 25 : 0) });
  towers.set(tl, col, false);
  towers.setReinforced(2, true);
  towers.setAntinuke(1, true, '#c84040');
  towers.showGhost(X, Z + 120, '#3ddc6a', true, null, 0);
  for (let l = 0; l <= 4; l++) towers.showGhost(X + 30 * l, Z + 140, '#ff3b30', false, 'barracks', l);
  towers.setSites([{ key: 't', x: X, z: Z + 160 }, ...[0, 1, 2, 3, 4].map((l) => ({ key: `b${l}`, type: 'barracks', level: l, x: X + 30 * l, z: Z + 180 }))], '#3ddc6a'); // (étape 642 : les hologrammes des bâtiments commandés)
  towers.update(1);
  // Ressources : chaque node, et chaque exploitation (renforcée), puis l'Obscurité (flammes, halos) et l'épuisement
  const res = createResources({ scene: root, groundY });
  const base = RESOURCE_TYPES.filter((t) => !['forestCut', 'coalMine', 'oilPump', 'nuclearPlant', 'crystalDrill'].includes(t));
  const list = [], exploited = {};
  base.forEach((t, i) => { list.push([t, X + i * 20, Z + 200]); list.push([t, X + i * 20, Z + 230]); exploited[list.length - 1] = 'w'; });
  res.set(list, exploited, col, (i) => exploited[i] !== undefined);
  res.setDark(true);
  res.update(1, camera, 800);
  res.setExhausted([1]);
  res.update(2, camera, 800);
  res.setSites(base.map((t, i) => ({ index: 900 + i, type: t, x: X + i * 20, z: Z + 250 })), '#3ddc6a'); // (étape 642 : les exploitations commandées)
  // Armées : chaque type, classique et obscure (et le convoi d'ouvriers, le messager)
  const armies = createArmies({ scene: root, groundY, container: null, camera, clock: () => 0 });
  const al = [];
  Object.keys(ARMY_TYPES).forEach((kind, i) => {
    for (const dark of [false, true]) al.push({ id: 9000 + i * 2 + (dark ? 1 : 0), owner: 'w', kind, dark, men: 40, hp: 100, maxHp: 100, x: X + i * 15, z: Z + 280 + (dark ? 15 : 0), path: null, at: 0, speed: 1.5, ...(kind === 'workers' && { convoy: { kind: 'build' } }) });
  });
  // (étape 493 : le fantôme d'Akhenor — son shader à part ; étape 595 : pour chaque sorte d'armée, classique et obscure)
  Object.keys(ARMY_TYPES).forEach((kind, i) => {
    for (const dark of [false, true]) al.push({ id: 9500 + i * 2 + (dark ? 1 : 0), owner: 'w', kind, dark, men: 40, hp: 100, maxHp: 100, x: X + i * 15, z: Z + 310 + (dark ? 8 : 0), path: null, at: 0, speed: 1.5, invisible: true, ...(kind === 'workers' && { convoy: { kind: 'build' } }) });
  });
  armies.set(al, col, false);
  armies.update(0.016, 0);
  armies.warmDeaths?.(); // (étape 595 : les éclats des tourelles et les corps des soldats, calculés d'avance)
  armies.burstMine?.(X, Z + 340, '#c84040', false); armies.burstMine?.(X + 10, Z + 340, '#c84040', true); // (étape 641 : la mine enterrée qui vole en éclats)
  res.highlight(1, '#c84040'); // (étape 595 : l'exploitation sélectionnée — sa copie vive et transparente)
  // Étape 493 : les effets des Dieux-rois (leurs propres exemplaires, dans le groupe de préchauffage — pas mis à jour ensuite,
  // ils restent là jusqu'à la compilation) : bouclier et ses éclats (Valérion), « + » de soin (Valérion, Childéric), halo de
  // prospérité (Atlasien), cratères (tourelle ancienne, orage), le feu — flammes, braises, brasier (Kleomène)
  try {
    const H = Z + 420;
    const bubbles = createShieldBubbles({ scene: root });
    bubbles.sync([{ key: 'w1', x: X, z: H, r: 4, h: 4, color: '#4aa8ff' }, { key: 'w2', x: X + 15, z: H, r: 4, h: 4, color: '#4aa8ff' }], 0, 0.016);
    bubbles.shatter('w2');
    bubbles.update(0.016);
    createHealPlus({ scene: root, groundY }).update([{ key: 'w', x: X + 30, z: H, r: 4, h: 4 }], 1);
    createProsperityHalos({ scene: root, groundY }).sync([{ key: 'w', x: X + 45, z: H, r: 5, h: 2.4, owner: 'w', color: '#c84040' }], 0, 0.016);
    const cr = createCraters({ scene: root, groundY });
    cr.add(X + 60, H, 5); cr.add(X + 75, H, 5, { electric: true });
    createFireFx({ scene: root, groundY }).update({ units: [{ key: 'u', x: X + 90, z: H, r: 2, h: 3 }], buildings: [{ key: 'b', x: X + 105, z: H, r: 5, h: 6 }],
      fires: [{ key: 'f', x: X + 140, z: H, r: 25, k: 1 }], ppm: 10 }, 1);
  } catch (e) { console.warn('prewarm : effets des Dieux-rois', e); }
  // Étape 494 : le reste de ce qui n'apparaît qu'en cours de partie — chantiers (et l'anneau du centre), ordres de marche et
  // d'attaque (sceau, pointillés, zone de chantier), zones maudites de l'Obscurité, pièces d'or du détournement, bouclier
  // obscur, éclairs (foudre radioactive, orage, tonnerre)
  try {
    const K = Z + 480;
    createConstructionSites({ scene: root, groundY }).set([{ key: 's', x: X, z: K, color: '#c84040', scale: 1 }, { key: 'c', x: X + 20, z: K, color: '#c84040', ring: true, height: 6 }]);
    createArmyOrders({ scene: root, groundY }).update([{ id: 1, points: [[X + 40, K], [X + 60, K + 10]], color: '#c84040', target: [X + 60, K + 10], r: 3 },
      { id: 2, points: [[X + 70, K]], color: '#c84040', site: true, r: 4 }], 0);
    createCursedZones({ scene: root, groundY }).sync([{ key: 'd', x: X + 90, z: K, r: 3 }], 1, 0);
    createCoinFlow({ scene: root, groundY }).update(0.1, [{ key: 'f', x0: X + 110, y0: 2, z0: K, x1: X + 120, z1: K }]);
    createShields({ scene: root }).sync([{ key: 'n', x: X + 140, z: K, r: 4, h: 4 }], 1, 0);
    // l'éclair : le même matériau que celui de game.js (strike), sur une bande quelconque
    const bolt = new THREE.Mesh(new THREE.PlaneGeometry(1, 10), new THREE.MeshBasicMaterial({ color: '#b6ff5a', transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    bolt.position.set(X + 160, groundY + 5, K);
    root.add(bolt);
    // (étape 594 : les marqueurs de la pose du centre au départ — placement.js : le même matériau)
    const mark = new THREE.Mesh(new THREE.CircleGeometry(2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#c84040', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
    mark.position.set(X + 180, groundY + 0.1, K);
    root.add(mark);
  } catch (e) { console.warn('prewarm : effets en partie', e); }
  // Mines explosives
  const mines = createMines({ scene: root, groundY });
  mines.set([{ id: 1, owner: 'w', x: X, z: Z + 330 }, { id: 2, owner: 'w', x: X + 10, z: Z + 330, dark: true }], col); // (étape 635 : enterrée, classique et obscure)
  mines.update(1);
  // Explosions et effets ponctuels (leurs matériaux se créent à la première fois)
  try {
    effects?.explode(X, Z + 360); effects?.mineBlast(X + 20, Z + 360); effects?.airBurst(X + 40, 10, Z + 360);
    effects?.rockBurst(X + 60, Z + 360); effects?.nukeBlast(X + 100, Z + 360); effects?.depletion('forest', X + 140, Z + 360);
    effects?.shell(X, 2, Z + 380, X + 30, Z + 380);
    effects?.volley([[X + 40, 1.5, Z + 380], [X + 41, 1.5, Z + 380]], X + 60, Z + 380); // (étape 622 : la salve des canonniers)
    effects?.muzzleFlash(X + 70, 4, Z + 380, 1, 0, 0.55); effects?.fireball(X + 90, Z + 380, 3, 0.4); // (étape 627 : le tir de la tourelle mobile)
  } catch { /* (un effet qui manque ne bloque pas le départ) */ }
}

/**
 * Prépare tout avant le départ. `scene` : la vraie scène (les lumières et réglages qui comptent pour les shaders sont les siens) ;
 * `onProgress(p)` : de 0 à 1.
 */
export async function prewarmScene({ renderer, scene, camera, groundY = 0, effects = null, images = null, build = buildWarmContent, onProgress = () => {} }) { // (étape 665 : build — le contenu d'un autre jeu : Le Grand Pillage)
  const t0 = performance.now();
  const root = new THREE.Group();
  root.name = 'prewarm';
  root.position.y = WARM_DEPTH;
  scene.add(root);
  try {
    build(root, { groundY, camera, effects, X: 4000, Z: 4000 });
  } catch (e) { console.warn('prewarm : contenu', e); }
  const tm = { build: Math.round(performance.now() - t0) };
  onProgress(0.15);
  await frame();
  // 1. les textures
  let t1 = performance.now();
  await texturesReady((p) => onProgress(0.15 + 0.35 * p), 20000, images);
  tm.textures = Math.round(performance.now() - t1); t1 = performance.now();
  // 3. les shaders — tout ce qui est dans la scène, même caché (rendu visible le temps de la compilation)
  const hidden = [], culled = [];
  scene.traverse((o) => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  try {
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch (e) { console.warn('prewarm : compilation', e); }
  // 3 bis (étape 595) : les VARIANTES — en partie, un même matériau change de shader quand il devient transparent (survol,
  // sélection, mort d'une armée qui s'efface), double face (les éclats d'une tourelle), ou perd ses couleurs de sommets (les
  // éclats de la tourelle ancienne). Chaque matériau éclairé du préchauffage passe par ces états, le temps d'une compilation,
  // puis revient tel quel : la carte graphique garde ces variantes prêtes (le préchauffage n'est jamais libéré).
  try {
    const lit = new Set();
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m && !m.transparent && (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial)) lit.add(m);
      }
    });
    const saved = [...lit].map((m) => [m, m.transparent, m.side, m.vertexColors]);
    const restore = () => { for (const [m, tr, side, vc] of saved) { m.transparent = tr; m.side = side; m.vertexColors = vc; m.needsUpdate = true; } };
    const variants = [
      (m) => { m.transparent = true; },
      (m) => { m.transparent = true; m.side = THREE.DoubleSide; },
      (m) => { m.transparent = true; m.side = THREE.DoubleSide; m.vertexColors = false; },
    ];
    for (const v of variants) {
      restore();
      for (const [m] of saved) v(m);
      if (renderer.compileAsync) await renderer.compileAsync(root, camera, scene);
      else renderer.compile(root, camera, scene);
    }
    restore();
  } catch (e) { console.warn('prewarm : variantes', e); }
  tm.compile = Math.round(performance.now() - t1); t1 = performance.now();
  onProgress(0.85);
  await frame();
  // 4. un rendu de tout (sans découpe à la vue) dans une petite image : textures et géométries envoyées à la carte graphique
  const rt = new THREE.WebGLRenderTarget(64, 64);
  // (étape 594 : avec les OMBRES PORTÉES — les shaders « profondeur » des bâtiments et unités qui projettent une ombre ne sont
  // pas compilés par compileAsync : on calcule la carte d'ombre une fois, avec tout, pendant ce rendu ; même règle que
  // sun-shadows.js pour savoir ce qui projette une ombre)
  const castable = (m) => !!m && !m.transparent && (m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial);
  const casters = [];
  if (renderer.shadowMap.enabled) {
    root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || o.castShadow) return;
      if ((Array.isArray(o.material) ? o.material : [o.material]).every(castable)) { o.castShadow = true; casters.push(o); }
    });
    renderer.shadowMap.needsUpdate = true;
  }
  try {
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
  } catch (e) { console.warn('prewarm : rendu', e); }
  finally { renderer.setRenderTarget(null); rt.dispose(); }
  tm.render = Math.round(performance.now() - t1);
  for (const o of casters) o.castShadow = false;
  if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true; // (la vraie carte d'ombre, sans le préchauffage)
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
  // Le contenu de préchauffage disparaît ; ses géométries partagées et ses programmes restent en cache (rien n'est libéré :
  // libérer ses matériaux ferait oublier à la carte graphique les shaders qu'on vient de préparer)
  scene.remove(root);
  onProgress(1);
  return { ms: Math.round(performance.now() - t0), ...tm };
}
