// Panneau « Armée » (étape 107) : en bas, à droite de « Améliorations », de la même hauteur. (La production en cours est
// passée dans le panneau « Production », à sa droite : étape 128.)
//   - une colonne par armée (5 visibles au plus, défilement horizontal au-delà) : nom, soldats, PV, dégâts,
//     portée, vitesse. Un clic sur une colonne sélectionne l'armée (double clic : la caméra va dessus).

import { ARMY_TYPES, ARMY_SPEED_BOOST, ARMY_MAX_MEN, UPGRADES, meleeDps, armyRange, turretDamage, TURRET_SHOT_S, isArcher, TURRET_MAX_LEVEL } from '../../biomes/abondance/zones.js';
import { panelHeader } from './panel-toggle.js';

const ICON = { infantry: '⚔️', saboteur: '🎒', archer: '🎯', turret: '💣', troll: '☢️', mine: '🕷️' };
// Améliorations qui concernent une armée (étape 129) : affichées dans un encadré sous ses stats, une fois achetées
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
function dpsOf(a) {
  const k = kindOf(a);
  if (k === 'turret') return turretDamage(a.level ?? 1) / TURRET_SHOT_S;
  if (ARMY_TYPES[k]?.noAttack) return ARMY_TYPES[k].aura ?? 0;
  if (isArcher(a)) return (a.men * ARMY_TYPES.archer.damage) / ARMY_TYPES.archer.cadence;
  return a.men * meleeDps(k);
}

export function createArmiesPanel({ parent, onSelect, onFocus }) {
  const el = document.createElement('section');
  el.className = 'dn-armies';
  el.hidden = true;
  const grid = document.createElement('div'); // une colonne par armée
  grid.className = 'dn-armies-grid';
  const empty = document.createElement('p');
  empty.className = 'dn-armies-empty';
  empty.textContent = 'Aucune armée. Construis une caserne (menu du centre de commandement), puis tes armées depuis son menu (clic droit).';
  el.append(panelHeader(el, 'Armée', [grid, empty], 'armies'), grid, empty);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu']) el.addEventListener(ev, (e) => e.stopPropagation());
  grid.addEventListener('wheel', (e) => { // molette : défilement horizontal des colonnes (et pas de zoom de la caméra)
    e.stopPropagation();
    if (grid.scrollWidth > grid.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { grid.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  parent.append(el);

  const cols = new Map(); // id d'armée -> { col, cells }
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function column(a) {
    const col = document.createElement('button');
    col.type = 'button';
    col.className = 'dn-army-col';
    const head = document.createElement('div');
    head.className = 'dn-army-head';
    const cells = { name: document.createElement('span') };
    cells.name.className = 'dn-army-name';
    head.append(cells.name);
    col.append(head);
    for (const [key, icon, label] of [['men', '👥', 'Soldats'], ['hp', '❤️', 'PV'], ['dps', '💥', 'Dégâts'], ['range', '🎯', 'Portée']]) {
      const line = document.createElement('div');
      line.className = 'dn-army-stat';
      line.title = label;
      const i = document.createElement('span');
      i.textContent = icon;
      const v = document.createElement('span');
      v.className = 'dn-army-val';
      line.append(i, v);
      col.append(line);
      cells[key] = v;
      cells[`${key}Line`] = line;
    }
    const hpBar = document.createElement('i');
    hpBar.className = 'dn-army-hpbar';
    cells.hpLine.append(hpBar);
    cells.hpBar = hpBar;
    const ups = document.createElement('div'); // améliorations de l'armée (étape 129)
    ups.className = 'dn-army-ups';
    col.append(ups);
    cells.ups = ups;
    col.addEventListener('click', () => onSelect?.(a.id));
    col.addEventListener('dblclick', () => onFocus?.(a.id));
    return { col, cells };
  }

  return {
    /**
     * list : mes armées [{ id, kind, men, hp, maxHp, level, speed }] ; builds : mes constructions (heures locales) ;
     * label(id) : « Guerriers 2 » ; eco : mon économie ; selected : Set des ids sélectionnés ; color : ma couleur.
     */
    update({ list, builds, label, eco, nowMs, selected, color }) {
      if (color) el.style.setProperty('--player', color);
      // ----- Colonnes -----
      const sorted = [...list].sort((p, q) => (kindOf(p) === kindOf(q) ? p.id - q.id : Object.keys(ICON).indexOf(kindOf(p)) - Object.keys(ICON).indexOf(kindOf(q))));
      const seen = new Set();
      sorted.forEach((a, k) => {
        seen.add(a.id);
        let c = cols.get(a.id);
        if (!c) { c = column(a); cols.set(a.id, c); }
        if (grid.children[k] !== c.col) grid.insertBefore(c.col, grid.children[k] ?? null);
        const kind = kindOf(a), type = ARMY_TYPES[kind] ?? {};
        const order = builds.find((b) => b.kind === 'recruit' && b.ref === a.id);
        const pending = order?.count ?? 0; // (en formation ; prêts, ils vont dans la réserve des casernes : étape 137)
        set(c.cells.name, `${ICON[kind] ?? '⚔️'} ${label(a.id)}`);
        const turret = kind === 'turret'; // tourelle : son niveau à la place des soldats (étape 109)
        c.cells.menLine.hidden = !turret && !type.recruit && kind !== 'infantry';
        set(c.cells.menLine.firstChild, turret ? '⬆️' : '👥');
        c.cells.menLine.title = turret ? 'Niveau' : 'Soldats';
        set(c.cells.men, turret ? `niv. ${a.level ?? 1}/${TURRET_MAX_LEVEL}${pending ? ` (+${pending})` : ''}` : `${a.men}/${ARMY_MAX_MEN}${pending ? ` (+${pending})` : ''}`);
        set(c.cells.hp, `${num(Math.max(0, a.hp ?? 0))} / ${num(Math.max(0, a.maxHp ?? a.hp ?? 0))}`); // (étape 154 : PV actuels / PV max)
        c.cells.hpBar.style.width = `${(Math.max(0, Math.min(1, (a.hp ?? 0) / Math.max(1, a.maxHp ?? a.hp ?? 1))) * 100).toFixed(0)}%`;
        set(c.cells.dps, type.noAttack ? `${num(dpsOf(a))}/s (zone)` : `${num(dpsOf(a), 1)}/s`);
        set(c.cells.range, `${num(armyRange(a, eco))} m`);
        const ups = ARMY_UPGRADES.filter((u) => u.for(kind) && (u.always || (eco?.upgrades ?? []).includes(u.id)));
        const sig = ups.map((u) => u.id).join();
        if (c.cells.ups.dataset.sig !== sig) {
          c.cells.ups.dataset.sig = sig;
          c.cells.ups.replaceChildren(...ups.map((u) => { const d = document.createElement('div'); d.textContent = typeof u.text === 'function' ? u.text(kind) : u.text; d.title = UPGRADES[u.id]?.desc ?? ''; return d; }));
        }
        c.cells.ups.hidden = ups.length === 0;
        c.col.classList.toggle('is-selected', !!selected?.has(a.id));
      });
      for (const [id, c] of cols) if (!seen.has(id)) { c.col.remove(); cols.delete(id); }
      grid.hidden = list.length === 0;
      empty.hidden = list.length > 0;
    },
    element: el,
    show(on) { el.hidden = !on; },
    dispose() { el.remove(); },
  };
}
