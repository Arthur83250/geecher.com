// Panneau « Améliorations » (étape 92) : permanent, en bas à gauche, à droite du panneau « Commerce » (même hauteur).
// Une colonne par niveau du centre de commandement (« Centre niv. 1 ⭐ » … « Centre niv. 4 ⭐⭐⭐⭐ ») : les améliorations que
// ce niveau débloque (l'amélioration du centre lui-même est dans son menu, au clic droit). Chaque amélioration est un bouton (son nom) ; au survol : son coût et sa
// description. États :
//   - pas encore débloquée (niveau du centre trop bas) : floutée, avec un cadenas ;
//   - débloquée mais pas achetable (pas assez de ressources, ou amélioration requise manquante) : grisée ;
//   - achetable : normale ; achetée : cochée.

import { UPGRADES, CENTER_LEVEL_UP, STOCK_NAMES, ccStars, buildMs } from '../../biomes/abondance/zones.js';
import { panelHeader } from './panel-toggle.js';
import { UPGRADE_ICONS } from './upgrade-icons.js'; // (étape 545 : un symbole par amélioration)

const LEVELS = [1, 2, 3, 4, 5];
const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 017.6 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
const costName = (k) => (k === 'workers' ? 'ouvriers' : STOCK_NAMES[k]); // (étape 344 : des ouvriers aussi ; étape 500 : plus d'or)
const fmtLeft = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');

/**
 * Les améliorations que débloque un niveau du centre (étape 94 : sans le passage au niveau suivant, qui est dans le menu du
 * centre de commandement ; les niveaux sans amélioration, comme le niveau 0, n'ont pas de colonne).
 */
const idsOf = (level) => Object.keys(UPGRADES).filter((id) => !CENTER_LEVEL_UP[id] && (UPGRADES[id].minLevel ?? 1) === level);

export function createUpgradesPanel({ parent, onUpgrade }) {
  const el = document.createElement('section');
  el.className = 'dn-upgrades';
  el.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'dn-upgrades-grid';
  // Étape 389 : un ONGLET par niveau du centre (0, 1, 2…) — une seule colonne affichée à la fois (gain de place)
  const tabs = document.createElement('div');
  tabs.className = 'dn-up-tabs';
  tabs.setAttribute('role', 'tablist');
  const cols = new Map(); // niveau -> { col, tab }
  let active = null, picked = false; // picked : le joueur a choisi un onglet (sinon : celui de son niveau actuel)
  const setTab = (level) => {
    active = level;
    for (const [l, c] of cols) { c.col.hidden = l !== level; c.tab.classList.toggle('is-active', l === level); c.tab.setAttribute('aria-selected', String(l === level)); }
  };
  const tip = document.createElement('div'); // bulle au survol : coût et description
  tip.className = 'dn-up-tip';
  tip.hidden = true;
  // (étape 553 : les onglets de nouveau SOUS le titre — étape 542 : ils étaient à côté)
  el.append(panelHeader(el, 'Améliorations', [tabs, grid], 'upgrades'), tabs, grid);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  parent.append(el, tip); // (la bulle hors du panneau : son flou d'arrière-plan gênerait sa position)

  const buttons = []; // { id, level, b, state }
  // Étape 507 : toutes les cases, de TOUS les onglets, ont la même hauteur — celle de la plus haute (les noms les plus longs :
  // l'onglet 3). Mesurée une fois le panneau affiché (toutes les colonnes montrées un instant), et de nouveau si la fenêtre change.
  let measured = false;
  const equalize = () => {
    if (el.hidden || !el.isConnected || !el.offsetWidth) return;
    const shown = [...cols.values()].map((c) => c.col.hidden);
    el.classList.add('is-measuring');
    for (const c of cols.values()) c.col.hidden = false;
    const h = Math.max(0, ...buttons.map((it) => it.b.offsetHeight));
    [...cols.values()].forEach((c, k) => { c.col.hidden = shown[k]; });
    el.classList.remove('is-measuring');
    if (h > 0) { el.style.setProperty('--up-h', `${h}px`); measured = true; }
  };
  addEventListener('resize', () => { measured = false; });
  let hovered = null;
  let last = { eco: null, have: null, canAct: false };

  for (const level of LEVELS.filter((l) => idsOf(l).length > 0)) {
    const col = document.createElement('div');
    col.className = 'dn-upgrades-col';
    const head = document.createElement('div');
    head.className = 'dn-upgrades-head';
    head.textContent = 'CDC'; // (étape 511 : « CDC » et ses étoiles sur la même ligne — niveau 0 : sans étoile)
    if (level > 1) { const st = document.createElement('span'); st.className = 'dn-up-stars'; st.textContent = ccStars(level); head.append(st); }
    void head; // (étape 556 : plus de « CDC ⭐⭐ » au-dessus des cases — le niveau est dans l'onglet ; les cases remontent)
    for (const id of idsOf(level)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dn-up-btn';
      const name = document.createElement('span');
      name.className = 'dn-up-name';
      name.textContent = CENTER_LEVEL_UP[id] ? ccStars(CENTER_LEVEL_UP[id]) : UPGRADES[id].name; // (étape 546 : des cases carrées — l'évolution du centre : ses étoiles seules ; le nom au survol)
      if (UPGRADE_ICONS[id]) { const ico = document.createElement('span'); ico.className = 'dn-up-ico'; ico.innerHTML = UPGRADE_ICONS[id]; b.append(ico); b.classList.add('has-ico'); } // (étape 545 : SVG fixe)
      const lock = document.createElement('span');
      lock.className = 'dn-up-lock';
      lock.innerHTML = LOCK_SVG; // contenu fixe défini ici
      b.append(name, lock);
      const item = { id, level, b, state: null };
      b.addEventListener('click', () => { if (item.state === 'ready' && last.canAct) onUpgrade?.(id); });
      b.addEventListener('pointerenter', () => { hovered = item; showTip(); });
      b.addEventListener('pointerleave', () => { if (hovered === item) { hovered = null; tip.hidden = true; } });
      buttons.push(item);
      col.append(b);
    }
    grid.append(col);
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'dn-up-tab';
    tab.setAttribute('role', 'tab');
    tab.textContent = String(level - 1);
    tab.title = `Centre niv. ${level - 1}`;
    tab.addEventListener('click', () => { picked = true; setTab(level); });
    tabs.append(tab);
    cols.set(level, { col, tab });
  }
  setTab([...cols.keys()][0]);

  /** État d'une amélioration pour ce joueur : 'locked' | 'bought' | 'missing' (grisée) | 'ready'. */
  function stateOf(id, eco, have) {
    const u = UPGRADES[id];
    const level = eco?.ccLevel ?? 1;
    if (CENTER_LEVEL_UP[id]) {
      if (level >= CENTER_LEVEL_UP[id]) return { state: 'bought' };
      if (level < u.fromLevel) return { state: 'locked', why: `Débloqué au niveau ${u.fromLevel - 1} du centre` };
    } else {
      if ((eco?.upgrades ?? []).includes(id)) return { state: 'bought' };
      if (level < (u.minLevel ?? 1)) return { state: 'locked', why: `Débloquée au niveau ${u.minLevel - 1} du centre` };
      if (u.requires && !(eco?.upgrades ?? []).includes(u.requires)) return { state: 'missing', why: `Il faut d'abord « ${UPGRADES[u.requires].name} »` };
    }
    const missing = Object.entries(u.cost).filter(([k, q]) => (have[k] ?? 0) < q).map(([k, q]) => `${fmt(q)} ${costName(k)} (tu en as ${fmt(have[k] ?? 0)})`);
    return missing.length ? { state: 'missing', why: `Il faut ${missing.join(' et ')}` } : { state: 'ready' };
  }

  function showTip() {
    if (!hovered) return;
    const u = UPGRADES[hovered.id];
    const s = stateOf(hovered.id, last.eco, last.have ?? {});
    tip.replaceChildren();
    const t = document.createElement('strong');
    t.textContent = CENTER_LEVEL_UP[hovered.id] ? `Centre de commandement niveau ${CENTER_LEVEL_UP[hovered.id] - 1} ${ccStars(CENTER_LEVEL_UP[hovered.id])}` : u.name;
    const cost = document.createElement('div');
    cost.className = 'dn-up-tip-cost';
    cost.textContent = Object.entries(u.cost).map(([k, q]) => `${fmt(q)} ${costName(k)}`).join(' · ') + ` · ⏱ ${fmtLeft(buildMs(`upgrade:${hovered.id}`))}`; // + temps de production (étape 108)
    const desc = document.createElement('p');
    desc.textContent = u.desc ?? '';
    tip.append(t, cost, desc);
    const bd = (last.pending ?? []).find((b) => b.ref === hovered.id);
    if (bd || s.state !== 'ready') {
      const why = document.createElement('div');
      why.className = 'dn-up-tip-why';
      why.textContent = bd ? `En cours · ${fmtLeft(bd.until - last.nowMs)}` : s.state === 'bought' ? 'Déjà achetée' : s.why;
      tip.append(why);
    }
    // Au-dessus du bouton, sans sortir de l'écran (position fixe : coordonnées de la fenêtre)
    const r = hovered.b.getBoundingClientRect();
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.bottom = `${innerHeight - r.top + 8}px`;
  }

  return {
    /** eco : mon économie ; have : { workers, wood, coal, … } (valeurs actuelles) ; canAct : je peux agir. */
    update(eco, have, canAct, pending = [], nowMs = Date.now()) { // pending : mes améliorations en construction (étape 106)
      last = { eco, have, canAct, pending, nowMs };
      el.classList.toggle('is-disabled', !canAct);
      { // (étape 389 : l'onglet de son niveau actuel, tant que le joueur n'en a pas choisi un ; un point sur ceux où une amélioration est achetable)
        const lv = eco?.ccLevel ?? 1;
        const mine = [...cols.keys()].filter((l) => l <= lv).pop() ?? [...cols.keys()][0];
        if (!picked && mine !== active) setTab(mine);
        for (const [l, c] of cols) {
          c.tab.classList.toggle('is-locked', l > lv);
          c.tab.classList.toggle('has-ready', canAct && idsOf(l).some((id) => stateOf(id, eco, have).state === 'ready' && !pending.some((b) => b.ref === id)));
        }
      }
      for (const it of buttons) {
        const bd = pending.find((b) => b.ref === it.id);
        if (bd) it.b.style.setProperty('--p', `${(Math.max(0, Math.min(1, (nowMs - bd.from) / Math.max(1, bd.until - bd.from))) * 100).toFixed(1)}%`); // remplissage
        const s = bd ? 'building' : stateOf(it.id, eco, have).state;
        if (s === it.state) continue;
        it.state = s;
        it.b.dataset.state = s;
        it.b.setAttribute('aria-disabled', String(s !== 'ready')); // (pas « disabled » : le survol doit rester possible)
      }
      if (hovered) showTip();
      if (!measured) equalize();
    },
    element: el,
    show(on) { el.hidden = !on; if (on) measured = false; },
    dispose() { el.remove(); tip.remove(); },
  };
}
