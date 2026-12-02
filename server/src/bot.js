'use strict';

// Joueur IA (étapes 115-117). Il joue comme un humain : il appelle les MÊMES actions que les messages des joueurs
// (exploiter, vendre, acheter des ouvriers, améliorer, construire, recruter, déplacer, attaquer, réparer, poser une tour…),
// donc toutes les règles du jeu s'appliquent à lui. Il ne triche pas : ce qu'il sait des adversaires vient du brouillard de
// guerre (fog.viewFor) : leurs centres découverts, les exploitations vues, les armées visibles.
//
// IA v2 (étape 117) : toutes les IA montent leur centre au niveau maximum (une tour d'influence va chercher l'uranium),
// lèvent des armées de tous les types, explorent avec des saboteurs, harcèlent et attaquent. Les niveaux se distinguent par
// leurs choix : ressources exploitées, part des ressources dépensée, améliorations, rythme du harcèlement, commandement.
// Étape 118 : mode survie et garde. Étape 120 : opérations militaires organisées — raids rapides (saboteurs et sabotage),
// grandes attaques regroupées (infanterie devant, tireurs derrière), en tenaille par deux côtés, tir concentré sur une seule
// armée ennemie (la plus dangereuse, ou une faible qu'on peut tuer vite), repli si la bataille tourne mal.

const zones = require('./abondance/zones.js');
const fog = require('./fog.js');

const S = 1000, MIN = 60 * S;

/**
 * Les niveaux.
 *   think / actions / idle : ms entre deux réflexions, actions au plus par réflexion, chance d'être distrait ;
 *   parallel : améliorations en production en même temps ;
 *   ccAfter : exploitations de plus que le niveau du centre avant de l'améliorer ;
 *   maxExploits : exploitations au plus (sans compter la centrale qui donne l'uranium du dernier niveau) ;
 *   expand : poser des tours d'influence vers les ressources libres de la carte (toutes) ;
 *   spend : part des ressources dépensée en armées, améliorations, armes (le reste dort en stock) ;
 *   armies / armyEvery : armées au plus, une de plus toutes les `armyEvery` ms de jeu ; men / menPerMin : soldats par armée ;
 *   turretMax : niveau des tourelles ; upgrades : améliorations achetées, dans l'ordre ;
 *   exploreAfter : délai entre l'accès aux saboteurs et le départ de l'éclaireur ;
 *   raidEvery : un raid sur une exploitation ennemie toutes les… ; assaultFrom / assaultEvery / assaultMen : grande attaque à partir
 *   de…, puis toutes les…, avec au moins tant de soldats ;
 *   retreatAt : une armée sous cette part de ses PV rentre à la base (0 : jamais) ; repairAt : réparer le centre sous… ;
 *   defend : marge (m) autour de sa zone dans laquelle un ennemi est attaqué ; mines : mines posées au plus ;
 *   (étape 120) maxTowers : tours d'influence au plus ; (étape 133) barracks : casernes voulues (une de plus toutes les 6 min) ; composition : armées voulues par type, dans l'ordre ;
 *   raidFrom : premier raid à partir de… ; raidTwo : un raid = saboteurs ET une armée rapide ; sandwich : attaque par deux côtés ;
 *   focus : cible d'une bataille ('nearest' la plus proche, 'weak' la plus faible, 'smart' une faible qu'on tue vite, sinon la
 *   plus dangereuse) ; edge : rapport de force voulu avant d'attaquer ; gather : temps max pour regrouper avant l'attaque.
 */
const LEVELS = {
  easy: {
    think: 3000, actions: 1, idle: 0.25, parallel: 1, ccAfter: 2, maxExploits: 10, expand: false, spend: 0.5,
    armies: 4, armyEvery: 4 * MIN, men: 25, menPerMin: 1.5, turretMax: 3,
    upgrades: ['reinforce', 'armySpeed', 'archerRange'],
    exploreAfter: 3 * MIN, raidEvery: 5 * MIN, assaultFrom: 22 * MIN, assaultEvery: 10 * MIN, assaultMen: 50,
    retreatAt: 0, repairAt: 0.3, defend: 0, mines: 0,
    maxTowers: 2, barracks: 1, raidFrom: 8 * MIN, raidTwo: false, sandwich: false, focus: 'nearest', edge: 1.5, gather: 150 * S,
    composition: [['infantry', 1], ['archer', 1], ['saboteur', 1], ['infantry', 2], ['turret', 1]],
  },
  normal: {
    think: 1500, actions: 2, idle: 0.05, parallel: 2, ccAfter: 2, maxExploits: 19, expand: false, spend: 0.75,
    armies: 6, armyEvery: 2.5 * MIN, men: 40, menPerMin: 3, turretMax: 10,
    upgrades: ['armySpeed', 'reinforce', 'archerRange', 'turretRange', 'armor', 'mines', 'towerArmor', 'antinuke'],
    exploreAfter: 1.5 * MIN, raidEvery: 1.5 * MIN, assaultFrom: 12 * MIN, assaultEvery: 5 * MIN, assaultMen: 70,
    retreatAt: 0.2, repairAt: 0.5, defend: 10, mines: 2,
    maxTowers: 4, barracks: 2, raidFrom: 3 * MIN, raidTwo: true, sandwich: true, focus: 'weak', edge: 1.3, gather: 120 * S,
    composition: [['infantry', 1], ['saboteur', 1], ['archer', 1], ['infantry', 2], ['archer', 2], ['turret', 1], ['troll', 1], ['infantry', 3], ['archer', 3], ['turret', 2]],
  },
  hard: {
    think: 700, actions: 3, idle: 0, parallel: 3, ccAfter: 1, maxExploits: Infinity, expand: true, spend: 1,
    armies: 12, armyEvery: 1.5 * MIN, men: 70, menPerMin: 6, turretMax: 25,
    upgrades: ['armySpeed', 'reinforce', 'archerRange', 'mines', 'towerRange', 'armor', 'turretRange', 'towerArmor', 'quake', 'nuke', 'antinuke'],
    exploreAfter: 0, raidEvery: 1 * MIN, assaultFrom: 10 * MIN, assaultEvery: 4 * MIN, assaultMen: 75,
    retreatAt: 0.3, repairAt: 0.7, defend: 20, mines: 5,
    maxTowers: 10, barracks: 3, raidFrom: 2 * MIN, raidTwo: true, sandwich: true, focus: 'smart', edge: 1.1, gather: 90 * S,
    composition: [['infantry', 1], ['saboteur', 1], ['archer', 1], ['infantry', 2], ['archer', 2], ['turret', 1], ['troll', 1], ['infantry', 3], ['archer', 3], ['turret', 2], ['saboteur', 2], ['turret', 3]], // (étape 132 : 3 armées au plus de chaque type)
  },
};
/** Ordre de préférence des ressources (les plus rentables d'abord, quand on peut se les payer). */
const RES_ORDER = { uranium: 0, oil: 1, coal: 2, forest: 3 };
const RESOURCE_OF = { forest: 'wood', coal: 'coal', oil: 'oil', uranium: 'uranium' };
const STOCKS = ['wood', 'coal', 'oil', 'uranium'];

const liveStock = (eco, now) => Object.fromEntries(zones.STOCKS.map((k) => [k, eco.stock[k] + (eco.rates[k] * Math.max(0, now - eco.at)) / 1000]));
const pos = (a, now) => zones.armyPosAt(a, now);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const kindOf = (a) => a?.kind ?? 'infantry';
/** L'armée est-elle encore en marche ? (son chemin reste enregistré une fois arrivée) */
const moving = (a, now) => { const end = a.path?.at?.(-1); if (!end) return false; const p = pos(a, now); return Math.hypot(end[0] - p.x, end[1] - p.z) > 0.5; };
/** Dégâts par seconde d'une armée (ce que calcule le serveur, ramené à la seconde). */
function dpsOf(a) {
  const k = kindOf(a), t = zones.ARMY_TYPES[k] ?? {};
  if (k === 'turret') return zones.turretDamage(a.level ?? 1) / zones.TURRET_SHOT_S;
  if (t.noAttack) return t.aura ?? 0;
  if (k === 'archer') return (a.men * zones.ARMY_TYPES.archer.damage) / zones.ARMY_TYPES.archer.cadence;
  return a.men * zones.meleeDps(k);
}
/** Force d'un groupe d'armées (Lanchester : dégâts × PV), à comparer entre deux camps. */
const powerOf = (list) => Math.sqrt(list.reduce((s, a) => s + dpsOf(a), 0) * list.reduce((s, a) => s + Math.max(0, a.hp ?? 0), 0));
const BACK = new Set(['archer', 'turret']); // en bataille : derrière (à distance)

class Bot {
  constructor(manager, room, player) {
    this.m = manager;
    this.room = room;
    this.p = player;
    this.next = 0;            // prochaine réflexion
    this.failed = new Map();  // indice de ressource -> heure jusqu'à laquelle on ne la retente pas
    this.towerFail = 0;       // dernière tentative ratée de tour (on attend un peu)
    this.barracksFail = 0;    // dernière tentative ratée de caserne (étape 133)
    this.lastRally = 0;
    this.sabAt = null;        // accès aux saboteurs (centre niveau 1 ⭐)
    this.scouting = false;    // une tournée d'exploration est en cours
    this.lastScout = 0;
    this.scouted = new Set(); // points de départ déjà visités par l'éclaireur
    this.lastRaid = 0;
    this.lastAssault = 0;
    this.lastMine = 0;
    this.survival = null; // mode survie (étape 118) : { armies, strength, exploits, until } à retrouver (ce qu'elle avait avant la perte)
    this.prevIds = null; this.prevOwned = 0;
    this.guardId = null; // l'armée qui reste toujours défendre la base
    this.raiding = new Set(); // armées en mission (éclaireur, raid, attaque) : pas regroupées à la base
    this.raid = null;         // raid en cours : { ids, target, until }
    this.op = null;           // grande attaque en cours : { owner, T, members: { id: [x, z] }, phase, t0, power0 }
    this.enemyPower = {};     // joueur -> { power, at } : la plus grosse force vue chez lui récemment
  }

  get level() { return LEVELS[this.p.bot] ?? LEVELS.normal; }

  /** Appelé à chaque pas du serveur : réfléchit si c'est l'heure. */
  step(now) {
    const game = this.room.game;
    if (!game?.hp || game.pause || game.over || now < game.startAt || game.eliminated.includes(this.p.id)) return;
    if (now < this.next) return;
    const L = this.level;
    this.next = now + L.think * (0.85 + Math.random() * 0.3); // (un peu d'irrégularité : on ne réfléchit pas tous en même temps)
    if (Math.random() < L.idle) return; // distrait
    try { this.think(now); } catch (e) { if (process.env.BOT_DEBUG) console.error(e); }
  }

  // ---------- Outils ----------

  /** Ce qu'on peut dépenser librement : une part (`spend`) du stock, moins la réserve de la progression. */
  avail(stock, reserve) {
    const L = this.level;
    const spend = this.survival ? 1 : L.spend; // (mode survie : tout pour se reconstruire)
    return Object.fromEntries(STOCKS.map((k) => [k, Math.max(0, stock[k] * spend - (reserve[k] ?? 0))]));
  }

  /** Or disponible : une part de l'or, plus ce que rapporterait la vente de ce qu'on peut dépenser. */
  goldAvail(eco, av) {
    return eco.gold * (this.survival ? 1 : this.level.spend) + STOCKS.reduce((s, k) => s + Math.floor(av[k]) * zones.SELL[k], 0);
  }

  /** Peut-on payer `cost` avec ce qu'on peut dépenser ? Si oui, vend ce qu'il faut pour l'or et renvoie true. */
  pay(cost, eco, stock, av, now) {
    const { gold = 0, ...res } = cost ?? {};
    for (const [k, q] of Object.entries(res)) if ((av[k] ?? 0) < q) return false;
    const spare = { ...av };
    for (const [k, q] of Object.entries(res)) spare[k] -= q;
    const goldOk = eco.gold * (this.survival ? 1 : this.level.spend) + STOCKS.reduce((s, k) => s + Math.floor(spare[k]) * zones.SELL[k], 0) - (this.holdGold ?? 0);
    if (goldOk < gold) return false;
    if (eco.gold < gold) this.sellFrom(gold - eco.gold, spare, stock, now);
    if (eco.gold < gold) return false;
    for (const [k, q] of Object.entries(res)) av[k] -= q; // (dépensé)
    return true;
  }

  /** Vend (bois d'abord) dans `spare` jusqu'à obtenir `gold` or de plus. */
  sellFrom(gold, spare, stock, now) {
    let left = gold;
    for (const k of STOCKS) {
      if (left <= 0) break;
      const qty = Math.min(Math.floor(spare[k] ?? 0), Math.ceil(left / zones.SELL[k]), zones.SELL_MAX);
      if (qty < 1) continue;
      if (this.m.sell(this.room, this.p, { resource: k, qty }, now).ok) { left -= qty * zones.SELL[k]; stock[k] -= qty; spare[k] -= qty; }
    }
    return left <= 0;
  }

  /** Paye `cost` avec tout le stock (progression : la tour qui va chercher l'uranium). */
  payFull(cost, eco, stock, now) {
    const { gold = 0, ...res } = cost ?? {};
    if (Object.entries(res).some(([k, q]) => stock[k] < q)) return false;
    const spare = Object.fromEntries(STOCKS.map((k) => [k, Math.max(0, stock[k] - (res[k] ?? 0))]));
    // (étape 133 : on ne vend rien si même tout vendre ne suffirait pas — sinon le stock part pour rien, à chaque réflexion)
    if (eco.gold + STOCKS.reduce((sum, k) => sum + Math.floor(spare[k]) * zones.SELL[k], 0) < gold) return false;
    if (eco.gold < gold) this.sellFrom(gold - eco.gold, spare, stock, now);
    return eco.gold >= gold;
  }

  // ---------- Réflexion ----------

  think(now) {
    const game = this.room.game, pid = this.p.id, L = this.level;
    const eco = game.economy[pid];
    const C = game.zones[pid];
    if (!eco || !C) return;
    this.budget = L.actions;
    this.holdGold = 0; // or mis de côté pour la prochaine amélioration (étape 120)
    const did = (r) => { if (r?.ok) this.budget--; return !!r?.ok; };
    const lvl = eco.ccLevel ?? 1;
    if (lvl >= 2 && this.sabAt === null) this.sabAt = now;

    const view = fog.viewFor(game, pid, now); // (ce qu'il voit : pas de triche)
    const influence = zones.influenceZones(pid, C, zones.zoneRadiusAt(eco.zone, now), game.towers ?? [], eco, now);
    const inMine = (x, z) => zones.inInfluence(influence, x, z, game.radius);
    const mine = game.armies.filter((a) => a.owner === pid && !zones.isConvoy(a) && !zones.isMessenger(a)); // (étape 144 : sans les convois d'ouvriers ; étape 285 : ni le messager)
    const stock = liveStock(eco, now);
    const builds = game.builds ?? [];
    const building = (kind, ref) => builds.some((b) => b.owner === pid && b.kind === kind && (ref === undefined || b.ref === ref));
    const enemyCenters = Object.entries(view.zones ?? {}).filter(([id]) => !zones.allied(game, id, pid) && !game.eliminated.includes(id)); // (étape 180 : pas les alliés)

    // 1. Défense : un ennemi dans sa zone (ou tout près) -> ses armées l'attaquent
    const threats = view.armies.filter((a) => !zones.allied(game, a.owner, pid) && !zones.isConvoy(a) && !zones.isMessenger(a) && (() => {
      const q = pos(a, now);
      return zones.inInfluence(influence.map((z) => ({ ...z, R: z.R + L.defend })), q.x, q.z, game.radius);
    })());
    if (threats.length) { // tous sur la même armée ennemie (tir concentré, étape 120)
      const defenders = mine.filter((q) => zones.canAttack(q) && !this.raiding.has(q.id));
      const focus = this.pickFocus(threats, defenders, C, now);
      let ordered = false;
      for (const a of defenders) {
        if (a.target?.kind === 'army' && a.target.id === focus.id) continue;
        if (this.m.attack(this.room, this.p, { id: a.id, target: { kind: 'army', id: focus.id } }, now).ok) ordered = true;
      }
      if (ordered) this.budget--; // (un ordre de groupe = une action)
    }
    // Réparer le centre abîmé
    const hpC = game.hp.centers[pid], maxC = zones.centerMaxHp(lvl);
    if (this.budget > 0 && hpC !== undefined && hpC < maxC * L.repairAt && lvl >= 2 && eco.gold > 50) {
      did(this.m.repair(this.room, this.p, { target: { kind: 'center' } }, now));
    }
    // Commandement : une armée très blessée rentre se refaire (recrues) à la base
    if (L.retreatAt > 0) {
      for (const a of mine) {
        if (!a.maxHp || a.hp > a.maxHp * L.retreatAt || kindOf(a) === 'troll') continue;
        const p = pos(a, now);
        if (dist([p.x, p.z], C) < 25) continue;
        if (this.m.moveArmy(this.room, this.p, { id: a.id, x: C[0] + (Math.random() - 0.5) * 20, z: C[1] + (Math.random() - 0.5) * 20 }, now).ok) this.raiding.delete(a.id);
      }
    }

    // 2. Économie (progression : elle passe avant le reste et n'est pas soumise à la part `spend`)
    const owned = Object.entries(game.exploited).filter(([, o]) => o === pid).map(([i]) => Number(i));

    // Mode survie (étape 118) : une armée détruite, ou une exploitation perdue -> elle se reconstruit en priorité, en dépensant
    // TOUT (pas seulement sa part habituelle), sans améliorations ni grande attaque, jusqu'à retrouver ses armées et ses bâtiments
    const strength = mine.reduce((s, a) => s + (kindOf(a) === 'troll' ? 30 : kindOf(a) === 'turret' ? 10 + (a.level ?? 1) : a.men), 0);
    const ids = new Set(mine.map((a) => a.id));
    // (une armée perdue en raid est un risque prévu : elle ne déclenche pas la survie)
    const lostArmy = !!this.prevIds && [...this.prevIds].some((id) => !ids.has(id) && !this.prevRaid?.includes(id));
    this.prevRaid = this.raid ? [...this.raid.ids] : [];
    const lostExploit = owned.length < this.prevOwned;
    if (!this.survival && (lostArmy || lostExploit) && now - game.startAt > 2 * MIN) {
      // But : retrouver ce qu'elle avait juste avant la perte (pas son record), en 5 min au plus
      this.survival = { armies: Math.max(1, this.prevIds.size), strength: this.prevStrength ?? 0, exploits: this.prevOwned, until: now + 5 * MIN };
    }
    this.prevIds = ids; this.prevOwned = owned.length; this.prevStrength = strength;
    if (this.survival && ((mine.length >= this.survival.armies && strength >= this.survival.strength * 0.7 && owned.length >= this.survival.exploits - 1) || now > this.survival.until)) this.survival = null;
    if (this.survival) this.budget++; // (elle se dépêche)
    // Une armée reste toujours à la maison pour défendre : la tourelle s'il y en a une, sinon la plus petite armée solide
    // (au moins 10 soldats, infanterie ou tireurs) — les meilleures partent au combat ; à défaut, la plus forte
    const solid = mine.filter((a) => ['infantry', 'archer'].includes(kindOf(a)));
    const guard = mine.find((a) => kindOf(a) === 'turret' && !this.raiding.has(a.id))
      ?? solid.filter((a) => a.men >= 10).sort((x, y) => x.men - y.men)[0] ?? solid.sort((x, y) => y.men - x.men)[0];
    this.guardId = guard?.id ?? null;
    const cand = game.resources.map((r, i) => ({ r, i })).filter(({ r }) => r) // (étape 170 : sans les ressources épuisées)
      .filter(({ r, i }) => game.exploited[i] === undefined && !(game.boulders?.[i] > 0) && zones.EXPLOIT[r[0]] && (this.failed.get(i) ?? 0) < now && inMine(r[1], r[2])) // (étape 196 : pas sous un rocher)
      .sort((x, y) => (RES_ORDER[x.r[0]] - RES_ORDER[y.r[0]]) || (dist([x.r[1], x.r[2]], C) - dist([y.r[1], y.r[2]], C)));
    const producible = (k) => stock[k] > 0 || eco.rates[k] > 0;
    const needUranium = lvl >= 4 && !(eco.rates.uranium > 0); // le dernier niveau du centre demande de l'uranium
    // Le plafond d'exploitations ne bloque jamais la progression : une ressource que demande le prochain niveau du centre,
    // qu'on n'a pas et qu'on ne produit pas, s'exploite quand même
    const ccNext = Object.keys(zones.CENTER_LEVEL_UP).find((k) => zones.UPGRADES[k].fromLevel === lvl);
    const missing = new Set(Object.entries(ccNext ? zones.UPGRADES[ccNext].cost : {}).filter(([k, q]) => k !== 'gold' && stock[k] < q && !(eco.rates[k] > 0)).map(([k]) => k));
    // (étape 146 : au-delà de 12 exploitations, l'expansion attend que les armées suivent — 1,5 soldat par exploitation)
    const soldiers = mine.filter((a) => !zones.isConvoy(a)).reduce((n, a) => n + a.men, 0);
    const allowed = ({ r }) => (owned.length < L.maxExploits && (owned.length < 12 || soldiers >= owned.length * 1.5)) || missing.has(RESOURCE_OF[r[0]]);
    const nextEx = cand.filter(allowed).find(({ r }) => Object.keys(zones.EXPLOIT[r[0]].cost ?? {}).every(producible));
    const ccId = Object.keys(zones.CENTER_LEVEL_UP).find((k) => zones.UPGRADES[k].fromLevel === lvl);
    // (étape 344 : le niveau du centre peut demander des ouvriers — achetés au besoin : comptés en or)
    const ccRaw = ccId && !building('upgrade', ccId) ? zones.UPGRADES[ccId].cost : null, ccWorkers = ccRaw?.workers ?? 0;
    let ccCost = ccRaw ? (({ workers = 0, ...r }) => ({ ...r, gold: (r.gold ?? 0) + Math.max(0, workers - eco.workers) * zones.WORKER_PRICE }))(ccRaw) : null;
    const canGet = (k) => producible(k) || cand.some(({ r }) => RESOURCE_OF[r[0]] === k);
    const ccReachable = ccCost && Object.entries(ccCost).every(([k]) => k === 'gold' || canGet(k));
    const reserve = { wood: 0, coal: 0, oil: 0, uranium: 0 };
    if (ccCost && ccReachable) for (const [k, q] of Object.entries(ccCost)) { if (k !== 'gold') reserve[k] += q; else reserve.wood += Math.max(0, q - eco.gold) / zones.SELL.wood; } // (étape 344 : son or — du bois gardé pour le vendre)
    if (nextEx) {
      const rule = zones.EXPLOIT[nextEx.r[0]];
      for (const [k, q] of Object.entries(rule.cost ?? {})) reserve[k] += q;
      reserve.wood += Math.max(0, rule.workers - eco.workers) * zones.WORKER_PRICE / zones.SELL.wood;
    }
    if (!ccReachable) ccCost = null;

    // Améliorer le centre dès que possible (après quelques exploitations)
    if (this.budget > 0 && ccCost && owned.length >= Math.min(L.maxExploits, L.ccAfter + lvl)) {
      if (this.payFull(ccCost, eco, stock, now)) { // (étape 344 : il vend au besoin de quoi payer son or)
        if (eco.workers < ccWorkers) this.m.buyWorker(this.room, this.p, { qty: ccWorkers - eco.workers }, now);
        did(this.m.upgrade(this.room, this.p, { id: ccId }, now));
      }
    }
    // Exploiter
    if (this.budget > 0) {
      for (const { r, i } of cand.filter(allowed)) {
        const rule = zones.EXPLOIT[r[0]];
        const cost = rule.cost ?? {};
        if (Object.entries(cost).some(([k, q]) => stock[k] < q)) continue;
        const needWorkers = Math.max(0, rule.workers - eco.workers);
        const goldNeed = needWorkers * zones.WORKER_PRICE;
        const spare = Object.fromEntries(STOCKS.map((k) => [k, Math.max(0, stock[k] - (cost[k] ?? 0))]));
        if (eco.gold + STOCKS.reduce((s, k) => s + Math.floor(spare[k]) * zones.SELL[k], 0) < goldNeed) continue;
        if (eco.gold < goldNeed) this.sellFrom(goldNeed - eco.gold, spare, stock, now);
        if (needWorkers > 0 && !this.m.buyWorker(this.room, this.p, { qty: needWorkers }, now).ok) break;
        const res = this.m.exploit(this.room, this.p, { index: i }, now);
        if (res.ok) { this.budget--; break; }
        if (process.env.BOT_DEBUG) console.log('exploit refusé', this.p.bot, r[0], res.code);
        this.failed.set(i, now + 30 * S);
      }
    }
    // Étape 196 : un rocher sur une ressource de sa zone : sa plus grosse armée libre va le casser (une seule à la fois)
    if (this.budget > 0 && !mine.some((a) => a.target?.kind === 'boulder')) {
      const rock = Object.keys(game.boulders ?? {}).map(Number).filter((i) => game.resources[i] && inMine(game.resources[i][1], game.resources[i][2]))
        .sort((x, y) => dist([game.resources[x][1], game.resources[x][2]], C) - dist([game.resources[y][1], game.resources[y][2]], C))[0];
      const a = rock === undefined ? null : mine.filter((q) => zones.canAttack(q) && !q.target && !q.autoTarget && !this.raiding.has(q.id) && !moving(q, now)).sort((x, y) => y.men - x.men)[0]; // (la garde aussi : le rocher est chez elle)
      if (a && this.m.attack(this.room, this.p, { id: a.id, target: { kind: 'boulder', index: rock } }, now).ok) this.budget--;
    }
    // Tour d'influence vers l'uranium (dernier niveau du centre), ou (difficile) vers les ressources libres de la carte
    if (this.budget > 0 && lvl >= zones.TOWER_LEVEL && now - this.towerFail > 20 * S && !building('tower')) {
      const enemyNear = (x, z) => enemyCenters.some(([, c]) => dist(c, [x, z]) < zones.CENTER_ZONE_RADII[5] + 15);
      const targets = game.resources.map((r, i) => ({ r, i })).filter(({ r }) => r)
        .filter(({ r, i }) => game.exploited[i] === undefined && zones.EXPLOIT[r[0]] && !inMine(r[1], r[2]) && !enemyNear(r[1], r[2]))
        .filter(({ r }) => (needUranium && r[0] === 'uranium' && !cand.some((c) => c.r[0] === 'uranium')) || (L.expand && lvl >= 4))
        // (atteignable d'une tour posée dans sa zone actuelle : les tours avancent de proche en proche)
        .filter(({ r }) => influence.some((z) => Math.hypot(r[1] - z.x, r[2] - z.z) - z.R < zones.towerRange(eco) - 8))
        .sort((x, y) => (RES_ORDER[x.r[0]] - RES_ORDER[y.r[0]]) || (dist([x.r[1], x.r[2]], C) - dist([y.r[1], y.r[2]], C)));
      const cost = zones.towerCost();
      const myTowers = (game.towers ?? []).filter((t) => t.owner === pid && !zones.isBarracks(t)).length; // (les casernes à part)
      const progression = targets.length && needUranium && targets[0].r[0] === 'uranium';
      // (étape 146 : une tour coûte aussi 15 ouvriers — l'expansion, au plus une tour toutes les 3 min, laisse de quoi
      // remplir les armées ; la tour vers l'uranium de la progression passe toujours)
      const paced = progression || now - (this.lastExpand ?? -Infinity) > 3 * MIN;
      if (targets.length && cost && paced && (myTowers < L.maxTowers || progression)) {
        const missingW = Math.max(0, zones.TOWER_WORKERS - eco.workers); // (étape 146 : 15 ouvriers, achetés avant)
        const full = { ...cost, gold: (cost.gold ?? 0) + missingW * zones.WORKER_PRICE };
        const ok = progression ? this.payFull(full, eco, stock, now) : this.pay(full, eco, stock, this.avail(stock, reserve), now);
        if (ok && missingW > 0) this.m.buyWorker(this.room, this.p, { qty: missingW }, now);
        if (ok) {
          const spot = this.towerSpot(targets.slice(0, 3), influence, eco, game);
          if (spot && this.m.buildTower(this.room, this.p, { x: spot[0], z: spot[1] }, now).ok) { this.budget--; this.lastExpand = now; }
          else this.towerFail = now;
        }
      }
    }

    // 3. Dépenses libres (part `spend` du stock, après la réserve de la progression)
    const av = this.avail(stock, reserve);
    // Améliorations
    const minutes = Math.max(0, now - game.startAt) / MIN;
    const wantArmies = Math.max(Math.min(L.armies, 1 + Math.floor((now - game.startAt) / L.armyEvery)), this.survival?.armies ?? 0);
    const upgrading = builds.filter((b) => b.owner === pid && b.kind === 'upgrade' && !zones.CENTER_LEVEL_UP[b.ref]).length;
    // (en survie : pas d'améliorations tant que le nombre d'armées n'est pas retrouvé)
    if (this.budget > 0 && upgrading < L.parallel && !(this.survival && mine.length < this.survival.armies)) {
      const id = L.upgrades.find((u) => !(eco.upgrades ?? []).includes(u) && zones.upgradeOffered(eco, u) && !building('upgrade', u));
      if (id && this.pay(zones.UPGRADES[id].cost, eco, stock, av, now)) did(this.m.upgrade(this.room, this.p, { id }, now));
      else if (id && mine.length >= 3 && !this.survival && soldiers >= mine.length * 8) { // (étape 146 : et des armées déjà remplies) // assez d'armées (3) : on met son prix de côté (les armées attendront)
        const { gold = 0, ...res } = zones.UPGRADES[id].cost;
        for (const [k, q] of Object.entries(res)) av[k] = Math.max(0, av[k] - q);
        this.holdGold = gold;
      }
    }
    // Casernes (étape 133) : les armées s'y construisent. Payées sur la part libre (sans aucune armée : la première passe
    // avant tout, payée sur tout le stock) ; une de plus toutes les 6 min, jusqu'à `barracks`.
    const myBarracks = (game.towers ?? []).filter((t) => t.owner === pid && zones.isBarracks(t));
    const extra = this.survival ? 1 : 0; // (mode survie : une caserne de plus, pour reconstruire deux armées à la fois)
    const wantBarracks = Math.min(L.barracks + extra, zones.BARRACKS_MAX, 1 + Math.floor(minutes / 6) + extra);
    // (la première attend 3 exploitations : l'armée de départ suffit jusque-là ; sans aucune armée, tout de suite)
    if (this.budget > 0 && myBarracks.length < wantBarracks && now - this.barracksFail > 15 * S && (owned.length >= 3 || mine.length === 0 || myBarracks.length > 0)) {
      const first = myBarracks.length === 0;
      // (la première : prioritaire, payée sur tout le stock, dès le centre niveau 1 ⭐ — ou tout de suite sans aucune armée)
      // (payée avec l'or et le bois seulement : on ne vend pas le charbon, le pétrole ni l'uranium des armées pour elle)
      // (étape 135 : prix progressif ; étape 146 : + les ouvriers qui manquent, achetés avant)
      const missingW = Math.max(0, zones.barracksWorkers(myBarracks.length) - eco.workers);
      const need = (zones.barracksCost(myBarracks.length)?.gold ?? Infinity) + missingW * zones.WORKER_PRICE;
      const wood = { wood: Math.floor(first && (mine.length === 0 || lvl >= 2) ? stock.wood : av.wood ?? 0) };
      if (eco.gold + wood.wood * zones.SELL.wood >= need && (eco.gold >= need || this.sellFrom(need - eco.gold, wood, stock, now)) && eco.gold >= need) {
        const spot = this.barracksSpot(influence, game, C);
        if (spot && missingW > 0) this.m.buyWorker(this.room, this.p, { qty: missingW }, now);
        if (spot && this.m.buildBarracks(this.room, this.p, { x: spot[0], z: spot[1] }, now).ok) this.budget--;
        else this.barracksFail = now;
      }
    }
    const barracksReady = myBarracks.some((t) => !t.buildUntil);
    // Armées : une de plus de temps en temps, selon la composition (tous les types, débloqués par le centre), dans la caserne
    // dont la file est la plus courte
    const queued = builds.filter((b) => b.owner === pid && b.kind === 'army');
    const training = (id) => builds.find((b) => b.kind === 'recruit' && b.ref === id)?.count ?? 0;
    const countOf = (k) => mine.filter((a) => kindOf(a) === k).length + queued.filter((b) => b.ref === k).length;
    // La garde (étape 118) : toujours au moins une armée d'au moins 10 soldats à la maison, payée sur TOUT le stock
    // (comme la progression), avant toute autre dépense
    if (this.budget > 0 && mine.length + queued.length === 0 && barracksReady) {
      if (this.payFull(zones.armyPrice('infantry', 0), eco, stock, now)) did(this.m.buildArmy(this.room, this.p, now, { kind: 'infantry' }));
    } else if (this.budget > 0 && guard && guard.men + training(guard.id) < 10 && zones.recruitPrice(guard.kind)) {
      const qty = 10 - guard.men - training(guard.id);
      const unit = zones.recruitPrice(guard.kind);
      if (this.payFull(Object.fromEntries(Object.entries(unit).map(([k, q]) => [k, q * qty])), eco, stock, now)) did(this.m.recruit(this.room, this.p, { id: guard.id, qty }, now));
    }
    if (this.budget > 0 && barracksReady && mine.length + queued.length < wantArmies) {
      const open = L.composition.filter(([k, n]) => countOf(k) < n && zones.armyTypeOffered(eco, k) && zones.armyPrice(k, countOf(k)));
      // (mode survie : la première qu'on peut payer tout de suite, plutôt que d'attendre la suivante du plan)
      const canPay = ([k]) => Object.entries(zones.armyPrice(k, countOf(k))).every(([r, q]) => (r === 'gold' ? this.goldAvail(eco, av) : av[r] ?? 0) >= q);
      const next = (this.survival && open.find(canPay)) || open[0];
      if (next) {
        const [kind] = next;
        const price = zones.armyPrice(kind, countOf(kind));
        if (this.pay(price, eco, stock, av, now)) did(this.m.buildArmy(this.room, this.p, now, { kind }));
        else { // (étape 142 : pas encore de quoi la payer -> ses ressources sont mises de côté : les recrues attendront)
          const { gold = 0, ...res } = price;
          for (const [k, q] of Object.entries(res)) av[k] = Math.max(0, (av[k] ?? 0) - q);
          this.holdGold = (this.holdGold ?? 0) + gold;
        }
      }
    }
    // Recrues (dans sa zone) et niveaux des tourelles
    const wantMen = Math.min(L.men, Math.floor(4 + minutes * L.menPerMin));
    const home = mine.filter((a) => { const q = pos(a, now); return inMine(q.x, q.z); });
    // Étape 146 : des soldats prêts attendent dans la réserve (par type) -> une armée libre de ce type va les chercher à la caserne
    // la plus proche ; et on ne recrute pas pour ce type tant que la réserve n'est pas vide
    const pool = (k) => eco.ready?.[k ?? 'infantry'] ?? 0;
    const readyBks = (game.towers ?? []).filter((t) => t.owner === pid && zones.isBarracks(t) && !t.buildUntil && !t.awaiting);
    if (readyBks.length) {
      this.collectAt ??= new Map();
      for (const k of Object.keys(eco.ready ?? {})) {
        if (!(pool(k) > 0)) continue;
        const inBk = (a) => { const q = pos(a, now); return readyBks.some((b) => dist([b.x, b.z], [q.x, q.z]) <= zones.barracksRange(eco) - 0.5); };
        const cand = mine.filter((a) => kindOf(a) === k && a.men < zones.ARMY_MAX_MEN && !a.target && !a.autoTarget && !this.raiding.has(a.id) && !moving(a, now));
        if (cand.some(inBk)) continue; // (une armée y est déjà : elle les récupère)
        const a = cand.filter((q) => now - (this.collectAt.get(q.id) ?? 0) > 15 * S).sort((x, y) => x.men - y.men)[0];
        if (!a) continue;
        const q = pos(a, now);
        const b = readyBks.sort((x, y) => dist([x.x, x.z], [q.x, q.z]) - dist([y.x, y.z], [q.x, q.z]))[0];
        const ang = Math.atan2(q.z - b.z, q.x - b.x);
        this.collectAt.set(a.id, now);
        this.m.moveArmy(this.room, this.p, { id: a.id, x: b.x + Math.cos(ang) * (zones.barracksRange(eco) - 1.5), z: b.z + Math.sin(ang) * (zones.barracksRange(eco) - 1.5) }, now);
      }
    }
    if (this.budget > 0) {
      const a = home.filter((q) => zones.recruitPrice(q.kind) && !(pool(kindOf(q)) > 0)).map((q) => ({ q, men: q.men + training(q.id) })).filter((x) => x.men < wantMen).sort((x, y) => x.men - y.men)[0];
      if (a) {
        const unit = zones.recruitPrice(a.q.kind);
        let qty = Math.min(wantMen - a.men, zones.ARMY_MAX_MEN - a.men, 20);
        for (const [k, q] of Object.entries(unit)) qty = Math.min(qty, Math.floor((k === 'gold' ? this.goldAvail(eco, av) - (this.holdGold ?? 0) : av[k]) / q));
        if (qty > 0 && this.pay(Object.fromEntries(Object.entries(unit).map(([k, q]) => [k, q * qty])), eco, stock, av, now)) did(this.m.recruit(this.room, this.p, { id: a.q.id, qty }, now));
      }
    }
    if (this.budget > 0) {
      const t = home.filter((q) => kindOf(q) === 'turret' && (q.level ?? 1) + training(q.id) < Math.min(L.turretMax, zones.TURRET_MAX_LEVEL)).sort((x, y) => (x.level ?? 1) - (y.level ?? 1))[0];
      if (t && this.pay(zones.TURRET_LEVEL_COST, eco, stock, av, now)) did(this.m.turretLevel(this.room, this.p, { id: t.id }, now));
    }
    // Armes : anti-missile sur le centre, mines devant la base, missile sur le centre ennemi le plus faible
    if (this.budget > 0 && zones.hasUpgrade(eco, 'antinuke') && !(game.antinukes?.[`center:${pid}`] > 0) && !building('antinuke')) {
      if (this.pay(zones.ANTINUKE_COST, eco, stock, av, now)) did(this.m.addAntinukes(this.room, this.p, { target: { kind: 'center' } }, now));
    }
    if (this.budget > 0 && L.mines > 0 && zones.hasMines(eco) && now - this.lastMine > 20 * S && (game.mines ?? []).filter((q) => q.owner === pid).length < L.mines) {
      this.lastMine = now;
      const toward = enemyCenters.length ? enemyCenters.map(([, c]) => c).sort((x, y) => dist(x, C) - dist(y, C))[0] : [0, 0];
      const ang = Math.atan2(toward[1] - C[1], toward[0] - C[0]) + (Math.random() - 0.5) * 1.2;
      const d = zones.zoneRadiusAt(eco.zone, now) * (0.55 + Math.random() * 0.35);
      if (this.pay(zones.MINE_COST, eco, stock, av, now)) did(this.m.placeMine(this.room, this.p, { x: C[0] + Math.cos(ang) * d, z: C[1] + Math.sin(ang) * d }, now));
    }
    // (étape 221 : la foudre radioactive se prépare depuis le géant irradié ; il la jette ensuite près d'un bâtiment ennemi)
    // (étape 440 : chaque géant a sa propre foudre)
    const giant = mine.find((q) => kindOf(q) === 'troll' && !q.bolt && !(game.nukes ?? []).some((n) => n.giant === q.id) && !(game.builds ?? []).some((b) => b.kind === 'nuke' && b.ref === q.id));
    if (this.budget > 0 && giant && zones.hasUpgrade(eco, 'nuke')) {
      if (this.pay(zones.NUKE_COST, eco, stock, av, now)) did(this.m.prepareBolt(this.room, this.p, { id: giant.id }, now));
    }

    // 4. Exploration, harcèlement, attaque
    this.watch(now, view, enemyCenters);
    this.explore(now, view, mine, C);
    this.raidTick(now, game, view, mine, C, eco);
    this.opTick(now, game, view, mine, C, enemyCenters);
    // Capacités : sabotage près des exploitations ennemies, séisme du géant près des bâtiments ennemis
    const enemyExploits = Object.entries(view.exploited ?? {}).filter(([i, o]) => !zones.allied(game, o, pid) && game.resources[i]).map(([i]) => [game.resources[i][1], game.resources[i][2]]);
    for (const a of mine) {
      const p = pos(a, now);
      // (étape 288 : plus de sabotage) — des pilleurs chargés de butin, sans ordre : ils le ramènent au centre
      if (kindOf(a) === 'saboteur' && a.loot && Object.keys(a.loot).length && !a.target && (!a.path || zones.armyPosAt(a, now).arrived)) this.m.moveArmy(this.room, this.p, { id: a.id, x: C[0] + 16, z: C[1] }, now);
      if (kindOf(a) === 'troll' && zones.hasUpgrade(eco, 'quake') && !(a.quakeReadyAt > now)
        && [...enemyCenters.map(([, c]) => c), ...enemyExploits].some((q) => dist(q, [p.x, p.z]) < zones.ARMY_TYPES.troll.range)) this.m.quake(this.room, this.p, { id: a.id }, now);
      if (kindOf(a) === 'troll' && a.bolt) { // la foudre prête (étape 440 : la sienne) : sur le bâtiment ennemi le plus proche à sa portée
        const q = [...enemyCenters.map(([, c]) => c), ...enemyExploits].filter((t) => dist(t, [p.x, p.z]) < zones.ARMY_TYPES.troll.range).sort((x, y) => dist(x, [p.x, p.z]) - dist(y, [p.x, p.z]))[0];
        if (q) this.m.launchNuke(this.room, this.p, { id: a.id, x: q[0], z: q[1] }, now);
      }
    }

    // 5. Armées sans ordre : regroupées autour des casernes (sinon devant le centre, vers le milieu de la carte), toutes les 20 s au plus
    if (!threats.length && now - this.lastRally > 20 * S) {
      this.lastRally = now;
      const dir = Math.atan2(-C[1], -C[0]);
      // (étape 146 : autour de ses casernes finies s'il en a — dans leur zone, les armées récupèrent les soldats prêts)
      const bks = (game.towers ?? []).filter((t) => t.owner === pid && zones.isBarracks(t) && !t.buildUntil && !t.awaiting);
      let k = 0;
      for (const a of mine) {
        if (moving(a, now) || a.target || a.autoTarget || this.raiding.has(a.id)) continue; // (en mission : pas ramenée)
        let spot;
        if (bks.length) {
          const b = bks[k % bks.length], j = Math.floor(k / bks.length);
          const r = j < 6 ? 8 : 12.5, ang = dir + (j % 6) * (Math.PI / 3) + (j >= 6 ? Math.PI / 6 : 0);
          spot = [b.x + Math.cos(ang) * r, b.z + Math.sin(ang) * r];
        } else {
          const ang = dir + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4;
          spot = [C[0] + Math.cos(ang) * 18, C[1] + Math.sin(ang) * 18];
        }
        k++;
        if (Math.hypot(a.x - spot[0], a.z - spot[1]) > 10) this.m.moveArmy(this.room, this.p, { id: a.id, x: spot[0], z: spot[1] }, now);
      }
    }
  }

  /** Où poser une caserne (étape 133) : dans sa zone, près de son centre, plutôt du côté du milieu de la carte. */
  barracksSpot(influence, game, C) {
    const others = {
      nodes: game.resources.filter(Boolean).map(([, x, z]) => [x, z]),
      centers: Object.entries(game.zones).filter(([id]) => !game.eliminated.includes(id)).map(([, c]) => c),
      towers: (game.towers ?? []).map((t) => [t.x, t.z]),
    };
    const base = Math.atan2(-C[1], -C[0]); // vers le milieu de la carte
    // (étape 151 : pas collée au centre — ses ouvriers marchent jusqu'à elle, on doit pouvoir les intercepter)
    for (const d of [20, 23, 26, 17, 29, 14, 32, 11, 34]) {
      for (let k = 0; k < 16; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const x = C[0] + Math.cos(a) * d, z = C[1] + Math.sin(a) * d;
        if (zones.towerSpotOk(x, z, influence, others)) return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
      }
    }
    return null;
  }

  /**
   * Où poser une tour d'influence pour atteindre une de ces ressources : dans sa zone (centre ou tours), au plus près de la
   * ressource, assez près pour qu'elle soit dans la zone de la tour (quand elle sera finie), sur un endroit libre.
   */
  towerSpot(targets, influence, eco, game) {
    const range = zones.towerRange(eco);
    const others = {
      nodes: game.resources.filter(Boolean).map(([, x, z]) => [x, z]),
      centers: Object.entries(game.zones).filter(([id]) => !game.eliminated.includes(id)).map(([, c]) => c),
      towers: (game.towers ?? []).map((t) => [t.x, t.z]),
    };
    for (const { r } of targets) {
      const node = [r[1], r[2]];
      let best = null, bestD = Infinity;
      for (const z of influence) {
        const base = Math.atan2(node[1] - z.z, node[0] - z.x);
        for (let d = z.R - 2; d > 6; d -= 3) {
          for (const off of [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4]) {
            const x = z.x + Math.cos(base + off) * d, zz = z.z + Math.sin(base + off) * d;
            const dn = dist([x, zz], node);
            if (dn > range - 6 || dn >= bestD) continue;
            if (zones.towerSpotOk(x, zz, influence, others)) { best = [x, zz]; bestD = dn; }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Exploration : un saboteur visite les points de départ des adversaires pour les découvrir. */
  explore(now, view, mine, C) {
    const L = this.level, game = this.room.game;
    // Éclaireur : les saboteurs (rapides) ; sans eux, l'IA normale ou difficile envoie une autre armée libre (étape 120)
    const early = L.raidTwo && now - game.startAt > L.raidFrom + MIN;
    if ((this.sabAt === null || now - this.sabAt < L.exploreAfter) && !early) return;
    const known = Object.values(view.zones ?? {});
    const others = known.filter((c) => dist(c, C) > 30);
    const every = { easy: 4 * MIN, normal: 2 * MIN, hard: 1 * MIN }[this.p.bot] ?? 2 * MIN;
    if (others.length && !this.scouting && now - (this.lastScout ?? 0) < every) return;
    const scout = mine.find((a) => kindOf(a) === 'saboteur' && !this.raid?.ids.includes(a.id) && !this.op?.members[a.id])
      ?? (early ? this.free(mine, now).filter((a) => kindOf(a) === 'infantry').sort((x, y) => x.men - y.men)[0] : null);
    if (!scout || moving(scout, now) || scout.target || scout.autoTarget) return;
    // Un ennemi connu : l'éclaireur repasse autour de sa base (55 m du centre, côté au hasard) pour voir ses exploitations
    if (others.length) {
      if (this.scouting) { this.scouting = false; this.lastScout = now; this.raiding.delete(scout.id); return; } // (tour fini)
      const c = others[Math.floor(Math.random() * others.length)];
      const ang = Math.atan2(C[1] - c[1], C[0] - c[0]) + (Math.random() - 0.5) * 2.2;
      if (this.m.moveArmy(this.room, this.p, { id: scout.id, x: c[0] + Math.cos(ang) * 55, z: c[1] + Math.sin(ang) * 55 }, now).ok) { this.raiding.add(scout.id); this.scouting = true; }
      return;
    }
    const p = pos(scout, now);
    for (const s of zones.START_ANCHORS) if (dist(s, [p.x, p.z]) < 25) this.scouted.add(s.join());
    const next = zones.START_ANCHORS
      .filter((s) => dist(s, C) > 30 && !this.scouted.has(s.join()) && !known.some((c) => dist(c, s) < 30))
      .sort((x, y) => dist(x, [p.x, p.z]) - dist(y, [p.x, p.z]))[0];
    if (!next) { this.raiding.delete(scout.id); this.scouting = false; this.lastScout = now; this.scouted.clear(); return; } // (personne trouvé : on recommence plus tard)
    this.scouting = true;
    const ang = Math.atan2(p.z - next[1], p.x - next[0]); // assez près pour voir le centre (vision : 30 m), sans entrer dedans
    if (this.m.moveArmy(this.room, this.p, { id: scout.id, x: next[0] + Math.cos(ang) * 18, z: next[1] + Math.sin(ang) * 18 }, now).ok) this.raiding.add(scout.id);
  }

  /**
   * La cible d'une bataille parmi des armées ennemies (étape 120), selon le niveau : la plus proche (facile), la plus faible
   * (normale), ou (difficile) une qu'on peut tuer en moins de 10 s, sinon la plus dangereuse (la plus de dégâts par seconde).
   */
  pickFocus(enemies, ours, at, now) {
    const L = this.level;
    const d = (e) => { const q = pos(e, now); return Math.hypot(q.x - at[0], q.z - at[1]); };
    if (L.focus === 'nearest') return [...enemies].sort((x, y) => d(x) - d(y))[0];
    if (L.focus === 'weak') return [...enemies].sort((x, y) => (x.hp - y.hp) || (d(x) - d(y)))[0];
    const dps = ours.reduce((s, a) => s + dpsOf(a), 0);
    const killable = enemies.filter((e) => e.hp < dps * 10).sort((x, y) => x.hp - y.hp);
    return killable[0] ?? [...enemies].sort((x, y) => dpsOf(y) - dpsOf(x))[0];
  }

  /** Ce qu'on a vu des armées de chaque adversaire (la plus grosse force vue près de chez lui, oubliée après 5 min). */
  watch(now, view, enemyCenters) {
    for (const [id, c] of enemyCenters) {
      const near = view.armies.filter((a) => a.owner === id && !zones.isConvoy(a) && (() => { const q = pos(a, now); return Math.hypot(q.x - c[0], q.z - c[1]) < 110; })());
      if (!near.length) continue;
      const power = powerOf(near);
      const prev = this.enemyPower[id];
      if (!prev || now - prev.at > 5 * MIN || power >= prev.power) this.enemyPower[id] = { power, at: now };
    }
  }

  /** Les armées libres pour une mission : ni la garde, ni déjà en mission, ni en marche/au combat. */
  free(mine, now) {
    return mine.filter((a) => zones.canAttack(a) && a.id !== this.guardId && !this.raiding.has(a.id) && !a.target && !moving(a, now));
  }

  /** Renvoie des armées à la base et les libère de leur mission. */
  sendHome(ids, C, now) {
    let k = 0;
    for (const id of ids) {
      this.raiding.delete(id);
      const a = this.room.game.armies.find((q) => q.id === id);
      if (!a) continue;
      const ang = Math.atan2(-C[1], -C[0]) + (k++ - 1) * 0.35;
      this.m.moveArmy(this.room, this.p, { id, x: C[0] + Math.cos(ang) * 18, z: C[1] + Math.sin(ang) * 18 }, now);
    }
  }

  /**
   * Raids (étape 120) : une petite troupe rapide (les saboteurs, et pour les IA normale et difficile une armée d'infanterie)
   * va frapper une exploitation ennemie connue (sinon une tour d'influence), de préférence sans armée ennemie en vue autour ; le sabotage se déclenche tout
   * seul en arrivant (si l'amélioration est achetée). Fini (cible détruite, troupe perdue, ou 3 min) : retour à la base.
   */
  raidTick(now, game, view, mine, C, eco) {
    const L = this.level, pid = this.p.id;
    if (this.raid) {
      const r = this.raid;
      r.ids = r.ids.filter((id) => mine.some((a) => a.id === id) && this.raiding.has(id));
      const alive = r.target.kind === 'exploit' ? view.exploited?.[r.target.index] !== undefined && !zones.allied(this.room.game, view.exploited[r.target.index], pid)
        : (view.towers ?? []).some((q) => q.id === r.target.id);
      if (!r.ids.length || !alive || now > r.until) { this.sendHome(r.ids, C, now); this.raid = null; this.lastRaid = now; return; }
      for (const id of r.ids) { // (une armée détournée par une riposte reprend le raid ensuite)
        const a = mine.find((q) => q.id === id);
        if (a && !a.target && !moving(a, now)) this.m.attack(this.room, this.p, { id, target: r.target }, now);
      }
      return;
    }
    if (now - game.startAt < L.raidFrom || now - this.lastRaid < L.raidEvery) return; // (la survie n'arrête pas les raids)
    const enemyArmies = view.armies.filter((a) => !zones.allied(this.room.game, a.owner, pid)).map((a) => { const q = pos(a, now); return [q.x, q.z]; });
    const targets = [ // exploitations ennemies connues, sinon ses tours d'influence
      ...Object.entries(view.exploited ?? {}).filter(([i, o]) => !zones.allied(this.room.game, o, pid) && game.resources[i]).map(([i]) => ({ t: { kind: 'exploit', index: Number(i) }, at: [game.resources[i][1], game.resources[i][2]] })),
      ...(view.towers ?? []).filter((q) => !zones.allied(this.room.game, q.owner, pid)).map((q) => ({ t: { kind: 'tower', id: q.id }, at: [q.x, q.z], tower: true })),
    ].map((x) => ({ ...x, guarded: enemyArmies.some((q) => dist(q, x.at) < 35) }))
      .sort((x, y) => ((x.tower ?? false) - (y.tower ?? false)) || (x.guarded - y.guarded) || (dist(x.at, C) - dist(y.at, C)));
    if (!targets.length) return;
    const free = this.free(mine, now);
    const sab = free.find((a) => kindOf(a) === 'saboteur' && a.men >= 3);
    const fast = free.filter((a) => kindOf(a) === 'infantry' && a.men >= 6).sort((x, y) => x.men - y.men)[0]; // (la plus petite : les grosses armées gardées pour les attaques)
    const squad = L.raidTwo ? [sab, fast].filter(Boolean) : [sab ?? fast].filter(Boolean);
    if (!squad.length) return;
    const t = targets[Math.floor(Math.random() * Math.min(2, targets.length))];
    for (const a of squad) if (this.m.attack(this.room, this.p, { id: a.id, target: t.t }, now).ok) this.raiding.add(a.id);
    this.raid = { ids: squad.map((a) => a.id), target: t.t, until: now + 3 * MIN };
    if (process.env.BOT_LOG) console.log('RAID', this.p.bot, Math.round((now - game.startAt) / 1000), squad.map((a) => kindOf(a)[0] + a.men).join(' '));
    void eco;
  }

  /**
   * Grande attaque (étape 120) : les armées se regroupent d'abord à un point d'attente hors de la zone ennemie (infanterie et
   * troll devant, tireurs et tourelles 10 m derrière) — en deux groupes par deux côtés pour une tenaille —, puis frappent
   * ensemble : toutes sur la même armée ennemie, puis sur les bâtiments. Repli si la force tombe sous la moitié face à plus fort.
   */
  opTick(now, game, view, mine, C, enemyCenters) {
    const L = this.level, pid = this.p.id;
    const op = this.op;
    if (op) {
      // (une armée détruite, ou repliée parce que trop blessée, quitte l'attaque)
      for (const id of Object.keys(op.members)) if (!mine.some((a) => a.id === Number(id)) || !this.raiding.has(Number(id))) delete op.members[id];
      const members = mine.filter((a) => op.members[a.id]);
      const T = view.zones?.[op.owner];
      if (!members.length || !T || game.eliminated.includes(op.owner)) { this.sendHome(members.map((a) => a.id), C, now); this.op = null; this.lastAssault = now; return; }
      const enemies = view.armies.filter((a) => !zones.allied(this.room.game, a.owner, pid) && !zones.isConvoy(a) && !zones.isMessenger(a) && (() => {
        const q = pos(a, now);
        return Math.hypot(q.x - T[0], q.z - T[1]) < 90 || members.some((m) => { const p = pos(m, now); return Math.hypot(q.x - p.x, q.z - p.z) < 35; });
      })());
      if (op.phase === 'gather') {
        const ready = members.every((a) => !moving(a, now));
        if (ready || now - op.t0 > L.gather) { op.phase = 'strike'; op.power0 = powerOf(members); }
        return;
      }
      // Repli : la bataille tourne mal
      const power = powerOf(members);
      if (power < op.power0 * 0.5 && powerOf(enemies) > power) { this.sendHome(members.map((a) => a.id), C, now); this.op = null; this.lastAssault = now; return; }
      const centroid = members.reduce((s, a) => { const p = pos(a, now); return [s[0] + p.x / members.length, s[1] + p.z / members.length]; }, [0, 0]);
      let target = null;
      if (enemies.length) target = { kind: 'army', id: this.pickFocus(enemies, members, centroid, now).id };
      else { // plus d'armée : le bâtiment ennemi le plus proche du groupe (tour, exploitation), sinon le centre
        const blds = [
          ...(view.towers ?? []).filter((t) => t.owner === op.owner).map((t) => ({ t: { kind: 'tower', id: t.id }, at: [t.x, t.z] })),
          ...Object.entries(view.exploited ?? {}).filter(([i, o]) => o === op.owner && game.resources[i]).map(([i]) => ({ t: { kind: 'exploit', index: Number(i) }, at: [game.resources[i][1], game.resources[i][2]] })),
        ].filter((b) => dist(b.at, centroid) < 45).sort((x, y) => dist(x.at, centroid) - dist(y.at, centroid));
        target = blds[0]?.t ?? { kind: 'center', id: op.owner };
      }
      const same = (a, b) => a && b && a.kind === b.kind && a.id === b.id && a.index === b.index;
      const tp = target.kind === 'army' ? (() => { const e = enemies.find((q) => q.id === target.id); const q = pos(e, now); return [q.x, q.z]; })() : T;
      for (const a of members) {
        if (kindOf(a) === 'troll') { // le géant n'attaque pas : il marche au milieu de la bataille (radiations, séisme)
          const p = pos(a, now);
          if (!moving(a, now) && Math.hypot(p.x - tp[0], p.z - tp[1]) > 15) this.m.moveArmy(this.room, this.p, { id: a.id, x: tp[0], z: tp[1] }, now);
        } else if (!same(a.target, target)) this.m.attack(this.room, this.p, { id: a.id, target }, now);
      }
      return;
    }
    // Lancer une attaque ?
    if (this.survival || now - game.startAt < L.assaultFrom || now - this.lastAssault < L.assaultEvery || !enemyCenters.length) return;
    const force = this.free(mine, now).filter((a) => kindOf(a) !== 'saboteur').concat(mine.filter((a) => kindOf(a) === 'troll' && !this.raiding.has(a.id)));
    const men = force.reduce((s, a) => s + (kindOf(a) === 'troll' ? 30 : kindOf(a) === 'turret' ? 15 : a.men), 0);
    if (force.length < 2 || men < L.assaultMen) return;
    // L'adversaire le plus faible connu (PV du centre), à condition d'être nettement plus fort que ce qu'on a vu chez lui
    const pick = enemyCenters.map(([id, c]) => ({ id, c, hp: view.hp?.centers?.[id] ?? Infinity, seen: this.enemyPower[id] && now - this.enemyPower[id].at < 5 * MIN ? this.enemyPower[id].power : 0 }))
      .filter((e) => powerOf(force) >= e.seen * L.edge)
      .sort((x, y) => (x.hp - y.hp) || (dist(x.c, C) - dist(y.c, C)))[0];
    if (!pick) { this.lastAssault = now - L.assaultEvery / 2; return; } // trop fort pour l'instant : on réessaiera
    const T = pick.c;
    const out = Math.atan2(C[1] - T[1], C[0] - T[0]); // du centre ennemi vers chez nous
    const groups = L.sandwich && force.length >= 4 ? [out + 0.8, out - 0.8] : [out];
    const members = {};
    force.sort((x, y) => kindOf(x).localeCompare(kindOf(y))).forEach((a, k) => {
      const ang = groups[k % groups.length];
      const stage = [T[0] + Math.cos(ang) * 100, T[1] + Math.sin(ang) * 100]; // (hors de sa zone : 83 m au plus)
      const back = BACK.has(kindOf(a)) ? 10 : 0; // tireurs et tourelles : derrière
      const side = ((Math.floor(k / groups.length) % 3) - 1) * 8; // de front, côte à côte
      const x = stage[0] + Math.cos(ang) * back + Math.cos(ang + Math.PI / 2) * side;
      const z = stage[1] + Math.sin(ang) * back + Math.sin(ang + Math.PI / 2) * side;
      if (this.m.moveArmy(this.room, this.p, { id: a.id, x, z }, now).ok) { members[a.id] = [x, z]; this.raiding.add(a.id); }
    });
    if (Object.keys(members).length) this.op = { owner: pick.id, members, phase: 'gather', t0: now, power0: 0 };
    if (process.env.BOT_LOG) console.log('ASSAUT', this.p.bot, Math.round((now - game.startAt) / 1000), groups.length > 1 ? 'tenaille' : 'un groupe', force.map((a) => kindOf(a)[0] + a.men).join(' '));
    this.lastAssault = now;
  }
}

module.exports = { Bot, LEVELS };
