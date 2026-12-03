// Panneau « Production » (étape 128) : en bas, à droite de « Armée ». La liste de tout ce que le joueur construit, la plus
// proche de la fin en haut : armées (et leur file d'attente au centre), soldats en formation (niveaux de la tourelle),
// exploitations, tours, mines, anti-missiles, missile, améliorations. Chaque ligne : icône, nom, temps restant, une barre qui
// se remplit (pour les soldats : celle du soldat en cours ; « soldat 2 sur 5 » en dessous).
// Dès que quelque chose est prêt, une notification apparaît en haut, au milieu de l'écran (« ✅ Infanterie 2 : +1 soldat »).

import { ARMY_TYPES, UPGRADES, CENTER_LEVEL_UP, RESOURCE_NAMES, ccDisplayLevel, ccStars, armyTypeName } from './zones.js';

const ccName = (id) => `Évolution du centre ${ccStars(CENTER_LEVEL_UP[id])}`; // « Évolution du centre ⭐⭐ » (étape 134 : le centre « évolue »)
import { panelHeader } from './panel-toggle.js';

const ARMY_ICON = { infantry: '⚔️', saboteur: '🎒', archer: '🎯', turret: '💣', troll: '☢️', mine: '🕷️', messenger: '🐎' }; // (étape 285 : le messager)
// Secteurs (étape 130) : améliorations en vert (celles du centre de commandement en jaune : étape 131), armées (et soldats) en rouge, constructions en bleu
const CAT = { upgrade: 'upgrade', army: 'army', recruit: 'army', workers: 'build', exploit: 'build', tower: 'build', barracks: 'build', mine: 'build', antinuke: 'build', nuke: 'build' };
const NOTE_MS = 4500; // durée d'une notification
const NOTE_MAX = 4;   // au plus 4 à la fois (les plus anciennes partent)
const kindOf = (a) => a?.kind ?? 'infantry';
const fmtLeft = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

/**
 * parent : la rangée du bas ; container : l'élément du jeu (pour les notifications) ; resourceType(index) : 'forest'… d'une ressource de la carte ; exists(build) : ce que la
 * construction a produit est bien là (une exploitation détruite pendant son chantier ne donne pas de notification).
 */
export function createProductionPanel({ onArmyReady, onUpgradeDone, parent, container, resourceType, exists = () => true, onNote}) {
  const el = document.createElement('section');
  el.className = 'dn-production';
  el.hidden = true;
  const list = document.createElement('div');
  list.className = 'dn-pp-list';
  const empty = document.createElement('p');
  empty.className = 'dn-pp-empty';
  empty.textContent = 'Rien en cours de production.';
  const notes = document.createElement('div'); // notifications « c'est prêt », en haut au milieu de l'écran
  notes.className = 'dn-pp-notes';
  notes.setAttribute('aria-live', 'polite');
  el.append(panelHeader(el, 'Production', [list, empty], 'production'), list, empty);
  (container ?? parent).append(notes);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu']) el.addEventListener(ev, (e) => e.stopPropagation());
  list.addEventListener('wheel', (e) => e.stopPropagation());
  parent.append(el);

  const rows = new Map(); // clé -> { row, txt, time, detail, fill }
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  let prev = null; // constructions de la mise à jour précédente : id -> { b, label }
  let prevArmyIds = null;
  let prevMen = null;   // id d'armée -> soldats (étape 137)
  let prevReady = null; // réserve des casernes, par type

  function makeRow() {
    const row = document.createElement('div');
    row.className = 'dn-pp-row';
    const line = document.createElement('div');
    line.className = 'dn-pp-line';
    const txt = document.createElement('span');
    txt.className = 'dn-pp-txt';
    const badge = document.createElement('span'); // nombre en attente (soldats), encadré jaune
    badge.className = 'dn-pp-badge';
    const time = document.createElement('span');
    time.className = 'dn-pp-time';
    line.append(txt, badge, time);
    const detail = document.createElement('div');
    detail.className = 'dn-pp-detail';
    const bar = document.createElement('div');
    bar.className = 'dn-pp-bar';
    const fill = document.createElement('i');
    bar.append(fill);
    row.append(line, detail, bar);
    return { row, txt, badge, time, detail, fill };
  }

  function note(text) {
    onNote?.(text); // (étape 195 : la notification sonne)
    const n = document.createElement('div');
    n.className = 'dn-pp-note';
    n.textContent = text;
    notes.append(n);
    while (notes.children.length > NOTE_MAX) notes.firstChild.remove();
    setTimeout(() => { n.classList.add('is-leaving'); setTimeout(() => n.remove(), 400); }, NOTE_MS);
  }

  /** Ce qu'affiche une construction : { icon, text, detail?, start, until, waiting?, progress? }. */
  function describe(b, { armies, label, nowMs }) {
    switch (b.kind) {
      case 'army': return { icon: ARMY_ICON[b.ref] ?? '⚔️', text: armyTypeName(b.ref, b.dark), /* (étape 272 : obscure) */ start: b.from, until: b.until,
        waiting: nowMs < b.from, detail: nowMs < b.from ? `${b.ref === 'messenger' ? 'au centre' : 'nouvelle armée'} · ${b.stalled ? 'attend une caserne libre, ~' : 'démarre dans '}${fmtLeft(b.from - nowMs)}` /* (étape 342 : production partagée) */ : b.ref === 'messenger' ? 'au centre de commandement' : 'nouvelle armée' };
      case 'recruit': {
        const a = armies.find((q) => q.id === b.ref);
        const turret = kindOf(a) === 'turret';
        const per = b.per > 0 ? b.per : Math.max(1, b.until - (b.start ?? b.from));
        const name = a ? label(a.id) : `${armyTypeName(b.armyKind, b.dark)} (armée détruite : vers la réserve)`; // (étape 142 : la production continue)
        // Étape 129 : le temps et la barre sont ceux du soldat en cours (un par un) ; l'encadré jaune : combien en attente
        if (turret) return { icon: ARMY_ICON.turret, text: name, badge: `+${b.count} niv.`, badgeTitle: `${b.count} niveau${b.count > 1 ? 'x' : ''} en attente`, start: b.from, until: b.from + per };
        // Étape 136 : formés par les casernes (× leur nombre) ; prêts, ils vont dans la réserve des casernes (étape 137)
        const notes = [];
        if (b.stalled) notes.push('en attente d\'une caserne libre'); // (étape 342 : les casernes sont toutes occupées — ou aucune n\'est finie)
        else if ((b.rate ?? 1) > 1 && b.count) notes.push(`× ${b.rate} (${b.rate} casernes)`);
        return {
          icon: ARMY_ICON[a ? kindOf(a) : b.armyKind] ?? '⚔️', text: name, badge: b.count ? String(b.count) : '', badgeTitle: `${plural(b.count, 'soldat')} en formation`,
          detail: notes.join(' · '), start: b.from, until: b.count ? b.from + per : b.from, waitText: b.stalled ? 'en pause' : null,
          frozen: b.stalled,
        };
      }
      case 'workers': { // (étape 501 : ouvriers formés au centre, un par un — l'encadré : combien en attente)
        const per = b.per > 0 ? b.per : Math.max(1, b.until - b.from);
        return { icon: '👷', text: 'Ouvriers · au centre', badge: b.count ? String(b.count) : '', badgeTitle: `${plural(b.count, 'ouvrier')} en formation`, start: b.from, until: b.from + per };
      }
      case 'exploit': return { icon: '⛏️', text: `Exploitation · ${RESOURCE_NAMES[resourceType(b.ref)] ?? 'ressource'}`, start: b.from, until: b.until };
      case 'tower': return { icon: '📡', text: 'Tour d\'influence', start: b.from, until: b.until };
      case 'barracks': return { icon: '🛖', text: 'Caserne', start: b.from, until: b.until }; // (étape 133)
      case 'mine': return { icon: '💥', text: 'Mine explosive', start: b.from, until: b.until };
      case 'antinuke': return { icon: '🛡️', text: `Protection anti-foudre${String(b.ref).startsWith('tower') ? ' (tour)' : ' (centre)'}`, start: b.from, until: b.until };
      case 'nuke': return { icon: '⚡', text: 'Foudre radioactive', start: b.from, until: b.until };
      case 'upgrade': return { icon: CENTER_LEVEL_UP[b.ref] ? '🏰' : '⬆️', text: CENTER_LEVEL_UP[b.ref] ? ccName(b.ref) : UPGRADES[b.ref]?.name ?? 'Amélioration', start: b.from, until: b.until };
      default: return { icon: '🔨', text: 'Construction', start: b.from, until: b.until };
    }
  }

  /** Ce qui vient d'être terminé (comparaison avec la mise à jour précédente) -> notifications. */
  function detectDone(builds, armies, label, ready) {
    const now = new Map(builds.map((b) => [b.id, b]));
    const armyIds = new Set(armies.map((a) => a.id));
    if (prev) {
      const fresh = armies.filter((a) => !prevArmyIds.has(a.id)); // armées apparues (pour nommer la nouvelle)
      for (const [id, { b }] of prev) {
        const cur = now.get(id);
        if (b.kind === 'recruit') {
          const a = armies.find((q) => q.id === b.ref);
          if (!a) continue; // armée détruite : formation perdue, rien à annoncer
          // (étape 145 : plus de notification par soldat ni par niveau de tourelle — seulement pour une nouvelle armée)
          continue; // (étape 137 : annoncés plus bas — arrivées dans les armées, et réserve des casernes)
        }
        if (cur) continue;           // toujours en cours
        if (!exists(b)) continue;    // détruit ou annulé pendant le chantier
        if (b.kind === 'army') {
          const k = fresh.findIndex((a) => kindOf(a) === b.ref && !!a.dark === !!b.dark);
          const a = k >= 0 ? fresh.splice(k, 1)[0] : null;
          note(b.ref === 'messenger' ? '✅ Ton messager est prêt, près du centre' : `✅ Nouvelle armée : ${a ? label(a.id) : armyTypeName(b.ref, b.dark)}`); // (étape 285)
          onArmyReady?.(b.ref, !!b.dark); // (étape 222 : la voix de l'armée ; étape 278 : obscure)
        } else if (b.kind === 'workers') note('✅ Ouvriers prêts au centre de commandement'); // (étape 501 : toute la commande)
        else if (b.kind === 'exploit') note(`✅ Exploitation prête : ${RESOURCE_NAMES[resourceType(b.ref)] ?? 'ressource'}`);
        else if (b.kind === 'tower') note('✅ Tour d\'influence prête');
        else if (b.kind === 'barracks') note('✅ Caserne prête : tu peux y construire des armées');
        else if (b.kind === 'mine') note('✅ Mine explosive prête');
        else if (b.kind === 'antinuke') note('✅ Protection anti-foudre installée');
        else if (b.kind === 'nuke') note('⚡ Foudre radioactive prête : sélectionne ton géant pour la jeter');
        else if (b.kind === 'upgrade') { onUpgradeDone?.(b.ref); } // (étape 223)
        if (b.kind === 'upgrade') note(CENTER_LEVEL_UP[b.ref] ? `✅ Évolution terminée : centre de commandement ${ccStars(CENTER_LEVEL_UP[b.ref])}` : `✅ Amélioration terminée : ${UPGRADES[b.ref]?.name ?? ''}`);
      }
    }
    // Étape 137 : soldats arrivés dans une armée, et soldats prêts qui attendent dans la réserve des casernes
    // (étape 145 : plus de notification pour les soldats — l'animation « +N soldats » au-dessus de l'armée suffit)
    prevMen = new Map(armies.map((a) => [a.id, a.men]));
    prevReady = { ...(ready ?? {}) };
    prev = new Map(builds.map((b) => [b.id, { b: { ...b } }]));
    prevArmyIds = armyIds;
  }

  return {
    note, // (étape 449 : une notification en haut de l'écran, avec son — ex. « bouclier impossible »)
    /** builds : MES constructions (heures locales) ; armies : mes armées ; label(id) : « Infanterie 2 ». */
    update({ builds, armies, label, nowMs, color, ready = null, convoys = [] }) {
      if (color) el.style.setProperty('--player', color);
      detectDone(builds, armies, label, ready);
      const armyQueue = builds.filter((b) => b.kind === 'army').sort((p, q) => p.from - q.from);
      const items = builds.filter((b) => b.kind !== 'army').map((b) => ({ key: `b${b.kind === 'recruit' ? `r${b.ref}` : b.id}`, cat: b.kind === 'upgrade' && CENTER_LEVEL_UP[b.ref] ? 'center' : CAT[b.kind] ?? 'build', ...describe(b, { armies, label, nowMs }) }))
        .concat(armyQueue.map((b) => ({ key: `b${b.id}`, cat: 'army', ...describe(b, { armies, label, nowMs }) })))
        // (étape 144 : ouvriers en route vers une ressource — le chantier commence à leur arrivée)
        .concat(convoys.map((c) => ({ key: `c${c.id}`, cat: 'build', icon: '👷', text: `Ouvriers en route · ${c.type === 'caserne' ? 'Caserne' : c.type === 'tour' ? 'Tour d\'influence' : RESOURCE_NAMES[c.type] ?? 'ressource'}`, detail: 'le chantier commence à leur arrivée', start: c.from, until: c.until })))
        .sort((p, q) => (p.waiting ? 1 : 0) - (q.waiting ? 1 : 0) || p.until - q.until);
      const seen = new Set();
      items.forEach((it, k) => {
        seen.add(it.key);
        let r = rows.get(it.key);
        if (!r) { r = makeRow(); rows.set(it.key, r); }
        if (list.children[k] !== r.row) list.insertBefore(r.row, list.children[k] ?? null);
        const left = Math.max(0, it.until - nowMs), total = Math.max(1, it.until - it.start);
        const p = it.waiting || it.frozen ? 0 : it.waitText ? 1 : Math.min(1, Math.max(0, 1 - left / total));
        set(r.txt, `${it.icon} ${it.text}`);
        set(r.badge, it.badge ?? '');
        r.badge.hidden = !it.badge;
        r.badge.title = it.badgeTitle ?? '';
        r.txt.title = it.text;
        set(r.time, it.waitText ?? (it.waiting ? 'en attente' : fmtLeft(left)));
        set(r.detail, it.detail ?? '');
        r.detail.hidden = !it.detail;
        r.row.classList.toggle('is-waiting', !!it.waiting);
        r.row.dataset.cat = it.cat; // couleur du secteur (étape 130)
        r.fill.style.width = `${(p * 100).toFixed(1)}%`;
      });
      for (const [k, r] of rows) if (!seen.has(k)) { r.row.remove(); rows.delete(k); }
      list.hidden = items.length === 0;
      empty.hidden = items.length > 0;
    },
    element: el,
    show(on) { el.hidden = !on; },
    dispose() { el.remove(); notes.remove(); },
  };
}
