// Étiquette au survol : un petit cadre au-dessus de l'élément pointé (ressource, centre de commandement, zone de départ).
// Pour un élément de joueur : « Nom du joueur — nom de l'élément », avec la couleur du joueur.
// Le survol se calcule au plus une fois par image, avec un rayon lancé depuis le curseur (aucun coût sans mouvement).

import * as THREE from 'three';
import { RESOURCE_INFO, EXPLOITED_NAME } from '../../biomes/abondance/resources.js';
import { COMMAND_CENTER_HEIGHT } from '../../biomes/abondance/command-center.js';
import { ARMY_HEIGHT } from '../../biomes/abondance/army.js';
import { TOWER_HEIGHT, BARRACKS_HEIGHTS } from '../../biomes/abondance/tower.js';
import { BOULDER_HEIGHT } from '../../biomes/abondance/boulders.js';

const ZONE_LABEL_HEIGHT = 0.6;


export function createHoverLabels({ canvas, camera, container, resources, placement, armies = null, towers = null, onTowerHover = null, mines = null, mineLabelOf = () => 'Mine explosive', onMineHover = null, nameOf, colorOf, ownerOf = () => null, noteOf = () => null, hpOf = () => null, actionNoteOf = () => null, tagOf = () => null, resourceOf = () => null, centerHeightOf = () => COMMAND_CENTER_HEIGHT, armyNameOf = () => 'Armée', isBarracksOf = () => false, barracksLevelOf = () => 0, isArmySelected = () => false, barsOf = () => [], armyBarOf = () => ({ y: ARMY_HEIGHT, lift: 0 }), boulders = null, rocks = null, rockOf = () => null, decor = null, decorOf = () => null, relics = null, relicOf = () => null, onCenterHover = null, onArmyHover = null, groundY = 0, visibleAt = () => true }) { // visibleAt(x, z) : hors du brouillard de guerre (étape 571)
  /** Un cadre d'étiquette : nom (pastille de couleur), bulle des PV, jauge, note d'action. */
  function makeTip(extraClass = '') {
    const tip = document.createElement('div');
    tip.className = 'hover-tip' + (extraClass ? ' ' + extraClass : '');
    tip.hidden = true;
    const row = document.createElement('div');
    row.className = 'hover-row';
    const dot = document.createElement('i');
    const text = document.createElement('span');
    row.append(dot, text);
    const tag = document.createElement('span'); // capacité spéciale sous le nom (« 📡 Détecteur »)
    tag.className = 'hover-tag';
    tag.hidden = true;
    const hp = document.createElement('b'); // points de vie, dans une bulle sous le nom
    hp.className = 'hover-hp';
    hp.hidden = true;
    const bar = document.createElement('div'); // jauge de vie : du vert (plein) au rouge (presque détruit)
    bar.className = 'hover-bar';
    bar.hidden = true;
    const barFill = document.createElement('i');
    bar.append(barFill);
    const note = document.createElement('small'); // note d'action (mode réparation : coût, « Intact »…)
    note.className = 'hover-note';
    note.hidden = true;
    tip.append(row, tag, hp, bar, note);
    container.append(tip);
    return { tip, dot, text, tag, hp, bar, barFill, note };
  }
  const hoverTip = makeTip();
  const decorAt = (index) => decorOf(index); // (étape 281 : { x, z, name } de la statue ou des ruines encore debout, ou null)
  const rockAt = (index) => rockOf(index); // (étape 201 : { x, z } d'un rocher du décor encore debout, ou null)
  const pinTip = makeTip('is-pinned'); // élément sélectionné : son étiquette reste affichée
  // Étape 147 : jauges de vie TOUJOURS affichées au-dessus des bâtiments (et sous les armées sans bannière) — une jauge
  // légère par élément, réutilisée d'une image à l'autre (seuls les styles qui changent sont réécrits)
  const always = new Map(); // clé -> { el, fill, tf, w, bg }
  function alwaysBar(key) {
    let b = always.get(key);
    if (b) return b;
    const el = document.createElement('div');
    el.className = 'hover-tip is-bar-only is-always';
    const bar = document.createElement('div');
    bar.className = 'hover-bar';
    const fill = document.createElement('i');
    bar.append(fill);
    el.append(bar);
    container.prepend(el); // (sous les autres étiquettes)
    b = { el, fill, tf: '', w: '', bg: '', shown: true };
    always.set(key, b);
    return b;
  }
  const alwaysKeys = new Set(); // éléments qui ont leur jauge permanente cette image
  // L'étiquette de l'élément sélectionné se DÉPLACE à la souris (clic maintenu, glisser) pour dégager ce qu'elle cache ;
  // le décalage est retenu pour chaque élément pendant la partie (double-clic : elle revient à sa place).
  // Un trait fin la relie alors à son élément.
  const leader = document.createElement('div');
  leader.className = 'hover-leader';
  leader.hidden = true;
  container.append(leader);
  const offsets = new Map(); // clé de l'élément -> { dx, dy } (px)
  let pinKey = null;
  let drag = null;           // { id, x, y, dx, dy } pendant le glisser
  pinTip.tip.title = 'Glisser pour déplacer · double-clic pour la remettre en place';
  pinTip.tip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !pinKey) return;
    e.preventDefault(); e.stopPropagation();
    const o = offsets.get(pinKey) ?? { dx: 0, dy: 0 };
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: o.dx, dy: o.dy, key: pinKey };
    pinTip.tip.setPointerCapture(e.pointerId);
    pinTip.tip.classList.add('is-dragging');
  });
  pinTip.tip.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    offsets.set(drag.key, { dx: drag.dx + e.clientX - drag.x, dy: drag.dy + e.clientY - drag.y });
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    pinTip.tip.classList.remove('is-dragging');
  };
  pinTip.tip.addEventListener('pointerup', endDrag);
  pinTip.tip.addEventListener('pointercancel', endDrag);
  pinTip.tip.addEventListener('dblclick', (e) => { e.stopPropagation(); if (pinKey) offsets.delete(pinKey); });
  pinTip.tip.addEventListener('contextmenu', (e) => e.preventDefault());
  pinTip.tip.addEventListener('pointerenter', () => { pointer = null; dirty = true; }); // pas d'étiquette de survol en dessous
  let suppressed = false;
  let pinned = null; // { kind: 'center', id } | { kind: 'exploit', index } | { kind: 'army', id }
  let lastArmy = null;
  let lastTower = null;
  let lastMine = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const point = new THREE.Vector3();
  let pointer = null; // { x, y } en pixels, null si le curseur n'est pas sur la scène
  let dirty = false;  // le curseur a bougé (ou la caméra) depuis le dernier calcul
  let current = null; // { key, x, y, z, label, color }
  let lastCenter = null;

  const onMove = (e) => {
    pointer = e.buttons === 0 ? { x: e.clientX, y: e.clientY } : null; // un bouton enfoncé : on déplace la carte, pas d'étiquette
    dirty = true;
  };
  const onLeave = () => { pointer = null; dirty = true; };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onLeave);

  // Étiquettes, par sorte d'élément (survol et sélection)
  const exploitCand = (index, x, z, type, d = 0) => {
    const owner = ownerOf(index);
    return {
      d, key: `r${index}`, x, z, y: RESOURCE_INFO[type].height,
      // (calculée à chaque image : la note « jonction 37 % » évolue pendant que le curseur reste là)
      getLabel: () => (ownerOf(index) ? `${EXPLOITED_NAME[type] ?? RESOURCE_INFO[type].name} — ${nameOf(ownerOf(index))}` : RESOURCE_INFO[type].name)
        + (noteOf(index) ? ` · ${noteOf(index)}` : ''),
      color: owner ? colorOf(owner) : null,
      getHp: () => (ownerOf(index) ? hpOf('exploit', index) : null), // une ressource neutre n'a pas de points de vie
      getNote: () => (ownerOf(index) ? actionNoteOf('exploit', index) : null),
      getTag: () => tagOf('exploit', index), // « 🏗️ Construction · 7 s » ; étape 160 : la production d'une ressource sélectionnée
      bld: () => true, // (étape 200 : au survol, seulement la jauge de vie — une ressource neutre n'en a pas : rien ; le reste est dans « Unité / bâtiment »)
    };
  };
  const centerCand = (id, x, z, d = 0) => ({
    d, key: `p${id}center`, x, z, y: centerHeightOf(id), /* selon le niveau du centre */ getLabel: () => `${nameOf(id)} — Centre de commandement`, color: colorOf(id), centerId: id,
    getHp: () => hpOf('center', id), getNote: () => actionNoteOf('center', id), getTag: () => tagOf('center', id), bld: () => true,
  });
  const towerCand = (id, owner, x, z, d = 0) => ({
    d, key: `t${id}`, x, z, y: isBarracksOf(id) ? BARRACKS_HEIGHTS[barracksLevelOf(id)] ?? BARRACKS_HEIGHTS[0] : TOWER_HEIGHT, getLabel: () => `${nameOf(owner)} — ${isBarracksOf(id) ? (isBarracksOf(id) === 'dark' ? 'Caserne obscure' : 'Caserne') : 'Tour d\'influence'}`, color: colorOf(owner), towerId: id,
    getHp: () => hpOf('tower', id), getNote: () => actionNoteOf('tower', id), getTag: () => tagOf('tower', id), bld: () => true,
  });
  const mineCand = (id, x, z, d = 0) => ({
    d, key: `m${id}`, x, z, y: 1.8, getLabel: () => mineLabelOf(id), color: null, mineId: id, getHp: () => hpOf('mine', id), bld: () => true,
  });
  // Étape 196 : un rocher (neutre) sur une ressource : son nom, ce qu'il cache, ses PV
  const boulderCand = (index, x, z, type, d = 0) => ({
    d, key: `b${index}`, x, z, y: BOULDER_HEIGHT, color: null,
    getLabel: () => 'Rocher sur gisement', // (étape 441 : sans dire la ressource)
    getHp: () => hpOf('boulder', index),
    getNote: () => null, // (étape 558 : plus de phrase — au survol, sa jauge seule, comme un bâtiment ennemi/allié)
    bld: () => true, // (étape 200 : au survol, seulement sa jauge de vie)
  });
  // Étape 201 : un rocher du décor (neutre, destructible)
  const decorCand = (index, x, z, d = 0) => ({ // (étape 281)
    d, key: `dc${index}`, x, z, y: decor?.topOf(index) - groundY + 0.6, color: null,
    getLabel: () => decorAt(index)?.name ?? 'Décor', getHp: () => hpOf('decor', index),
    getNote: () => null, bld: () => true, // (étape 558 : temple, ruines, statue… — au survol, la jauge seule, plus de bulle)
  });
  const rockCand = (index, x, z, d = 0) => ({
    d, key: `k${index}`, x, z, y: rocks?.topOf(index) - groundY + 0.6, color: null,
    getLabel: () => 'Rocher', getHp: () => hpOf('rock', index),
    getNote: () => null, // (étape 321 : plus de phrase au survol)
    bld: () => true,
  });
  // Étape 279 : un objet de la nuit (neutre, destructible)
  const relicCand = (id, x, z, d = 0) => ({
    d, key: `r${id}`, x, z, y: (relics?.topOf(id) ?? groundY + 2) - groundY + 0.6, color: null,
    getLabel: () => relicOf(id)?.name ?? 'Objet de la nuit', getHp: () => hpOf('relic', id),
    getNote: () => null, // (étape 558 : plus de phrase au survol)
    bld: () => true,
  });
  // Étape 134 : une armée n'a que sa jauge de vie au survol (ni nom ni nombre de PV), et rien quand elle est sélectionnée
  const armyCand = (id, owner, x, z, d = 0) => ({ // étiquette SOUS l'armée (la pastille des soldats est en haut)
    d, key: `a${id}`, x, z: z + 3, y: 0, below: true, barOnly: true, getLabel: () => `${nameOf(owner)} — ${armyNameOf(id)}`, color: colorOf(owner), armyId: id,
    getHp: () => hpOf('army', id), getNote: () => actionNoteOf('army', id), getTag: () => tagOf('army', id),
  });

  function find() {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((pointer.x - rect.left) / rect.width) * 2 - 1, -((pointer.y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);

    // Le plus proche de la caméra gagne (une tour devant une forêt, par exemple)
    const candidates = [];
    const r = resources.pick(raycaster);
    if (r) candidates.push(exploitCand(r.index, r.x, r.z, r.type, r.distance));
    const p = placement.pick(raycaster);
    if (p) {
      if (p.kind === 'center') candidates.push(centerCand(p.id, p.x, p.z, p.distance));
      else candidates.push({ d: p.distance, key: `p${p.id}zone`, x: p.x, z: p.z, y: ZONE_LABEL_HEIGHT, getLabel: () => `${nameOf(p.id)} — Zone de départ`, color: colorOf(p.id), centerId: null, getHp: () => null });
    }
    const army = armies?.pick(raycaster);
    if (army) candidates.push(armyCand(army.id, army.owner, army.x, army.z, army.distance));
    const tw = towers?.pick(raycaster);
    if (tw) candidates.push(towerCand(tw.id, tw.owner, tw.x, tw.z, tw.distance));
    const mn = mines?.pick(raycaster);
    if (mn) candidates.push(mineCand(mn.id, mn.x, mn.z, mn.distance - 0.5)); // petite : prioritaire sur ce qui l'entoure
    const bo = boulders?.pick(raycaster);
    if (bo) candidates.push(boulderCand(bo.index, bo.x, bo.z, bo.type, bo.distance));
    const rk = rocks?.pick(raycaster);
    if (rk) candidates.push(rockCand(rk.index, rk.x, rk.z, rk.distance));
    const dk = decor?.pick(raycaster);
    if (dk && decorAt(dk.index)) candidates.push(decorCand(dk.index, dk.x, dk.z, dk.distance));
    const rl = relics?.pick(raycaster);
    if (rl) candidates.push(relicCand(rl.id, rl.x, rl.z, rl.distance - 0.3)); // (étape 279)
    // Étape 571 : ce qui est sous le brouillard de guerre ne se survole pas (ni nom, ni PV) — il reste mystérieux
    const seen = candidates.filter((c) => visibleAt(c.x, c.below ? c.z - 3 : c.z));
    seen.sort((a, b) => a.d - b.d);
    return seen[0] ?? null;
  }

  /** Affiche une étiquette (cand : un élément de la liste ci-dessus) ou la cache (null). */
  function paint(t, cand, offset = null) {
    if (!cand) { t.tip.hidden = true; if (offset) leader.hidden = true; return; }
    point.set(cand.x, groundY + cand.y, cand.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    const px = ((point.x + 1) / 2) * rect.width;
    const py = ((1 - point.y) / 2) * rect.height;
    // Étape 142 : au survol, un bâtiment n'a que sa jauge de vie (son étiquette complète : au clic gauche, épinglée)
    const barOnly = !!cand.barOnly || (t === hoverTip && !!cand.bld?.());
    t.tip.classList.toggle('is-bar-only', barOnly);
    t.tip.firstChild.hidden = barOnly; // (la ligne du nom)
    const label = barOnly ? '' : cand.getLabel();
    if (t.text.textContent !== label) t.text.textContent = label;
    t.dot.style.display = cand.color ? '' : 'none';
    if (cand.color) t.dot.style.background = cand.color;
    const tagText = barOnly ? null : cand.getTag?.() ?? null; // « 📡 Détecteur » (anti-missile, tourelle mécanique) ou null
    t.tag.hidden = !tagText;
    if (tagText && t.tag.textContent !== tagText) t.tag.textContent = tagText;
    const life = cand.getHp?.() ?? null; // { hp, max } ou null
    t.hp.hidden = t.bar.hidden = !life || life.hp === null || life.hp === undefined;
    if (!t.hp.hidden && barOnly) t.hp.hidden = true; // (la jauge seule)
    if (barOnly && alwaysKeys.has(cand.key)) t.bar.hidden = true; // (étape 147 : sa jauge permanente est déjà là)
    if (!t.bar.hidden) {
      const v = `${Math.max(0, Math.ceil(life.hp))} / ${Math.ceil(life.max)} PV`;
      if (t.hp.textContent !== v) t.hp.textContent = v;
      t.hp.style.setProperty('--player', cand.color ?? '#888');
      const k = Math.max(0, Math.min(1, life.hp / (life.max || 1)));
      t.barFill.style.width = `${(k * 100).toFixed(1)}%`;
      t.barFill.style.background = `hsl(${Math.round(k * 120)}, 75%, 48%)`; // 120 = vert, 0 = rouge
    }
    const n = cand.getNote?.() ?? null; // { text, ok } ou null
    t.note.hidden = !n;
    if (n) {
      if (t.note.textContent !== n.text) t.note.textContent = n.text;
      t.note.classList.toggle('is-ko', !n.ok);
    }
    if (barOnly && t.bar.hidden && t.note.hidden) { t.tip.hidden = true; if (offset) leader.hidden = true; return; } // (étape 136 : la jauge est dans la bannière)
    t.tip.hidden = false;
    let dx = 0, dy = 0;
    if (offset) { // étiquette déplacée à la main : on la garde dans l'écran
      const w = t.tip.offsetWidth, h = t.tip.offsetHeight;
      const baseY = cand.below ? py + 14 : py - 10 - h; // haut de l'étiquette à sa place normale
      dx = Math.max(w / 2 + 4 - px, Math.min(rect.width - w / 2 - 4 - px, offset.dx));
      dy = Math.max(4 - baseY, Math.min(rect.height - h - 4 - baseY, offset.dy));
      // Trait fin de l'élément jusqu'au bord le plus proche de l'étiquette
      const ex = px + dx, top = baseY + dy;
      const ey = Math.abs(top + h - py) < Math.abs(top - py) ? top + h : top;
      const len = Math.hypot(ex - px, ey - py);
      leader.hidden = Math.hypot(dx, dy) < 14 || len < 8;
      if (!leader.hidden) {
        leader.style.width = `${len.toFixed(1)}px`;
        leader.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) rotate(${Math.atan2(ey - py, ex - px)}rad)`;
        if (cand.color) leader.style.setProperty('--player', cand.color);
      }
    }
    t.tip.style.transform = cand.below
      ? `translate(${Math.round(px + dx)}px, ${Math.round(py + dy)}px) translate(-50%, 0) translateY(14px)` // centrée sous l'asset
      : `translate(${Math.round(px + dx)}px, ${Math.round(py + dy)}px) translate(-50%, -100%) translateY(-10px)`;
  }

  /** Étape 147 : les jauges permanentes (barsOf : [{ kind: 'center', id } | { kind: 'exploit', index } | { kind: 'tower', id, owner } | { kind: 'mine', id } | { kind: 'army', id, owner }]). */
  function paintAlways(skipKey) {
    alwaysKeys.clear();
    const rect = canvas.getBoundingClientRect();
    for (const it of barsOf()) {
      let cand = null;
      if (it.kind === 'center') { const c = placement.zoneOf(it.id); if (c) cand = centerCand(it.id, c[0], c[1]); }
      else if (it.kind === 'exploit') { const r = resourceOf(it.index); if (r) cand = exploitCand(it.index, r[1], r[2], r[0]); }
      else if (it.kind === 'tower') { const q = towers?.positionOf(it.id); if (q) cand = towerCand(it.id, it.owner, q.x, q.z); }
      else if (it.kind === 'mine') { const q = mines?.positionOf(it.id); if (q) cand = mineCand(it.id, q.x, q.z); }
      else if (it.kind === 'boulder') { const r = resourceOf(it.index); if (r) cand = boulderCand(it.index, r[1], r[2], r[0]); }
      else if (it.kind === 'rock') { const q = rockAt(it.index); if (q) cand = rockCand(it.index, q.x, q.z); }
      else if (it.kind === 'decor') { const q = decorAt(it.index); if (q) cand = decorCand(it.index, q.x, q.z); }
      else if (it.kind === 'relic') { const q = relicOf(it.id); if (q) cand = relicCand(it.id, q.x, q.z); }
      else if (it.kind === 'army') { // (étape 148 : AU-DESSUS de l'armée, comme les bâtiments — tourelle : au-dessus de sa pastille)
        const q = armies?.positionOf(it.id);
        if (q) { const o = armyBarOf(it.id); cand = { ...armyCand(it.id, it.owner, q.x, q.z), z: q.z, y: o.y, below: false, lift: o.lift ?? 0 }; }
      }
      if (!cand || cand.key === skipKey) continue; // (l'élément sélectionné : sa jauge est dans son étiquette)
      const life = cand.getHp?.();
      if (!life || life.hp === null || life.hp === undefined) continue;
      point.set(cand.x, groundY + cand.y, cand.z).project(camera);
      if (point.z > 1 || point.x < -1.1 || point.x > 1.1 || point.y < -1.1 || point.y > 1.15) continue; // hors de l'écran
      alwaysKeys.add(cand.key);
      const b = alwaysBar(cand.key);
      const px = Math.round(((point.x + 1) / 2) * rect.width), py = Math.round(((1 - point.y) / 2) * rect.height);
      const tf = cand.below ? `translate(${px}px, ${py}px) translate(-50%, 0) translateY(14px)` : `translate(${px}px, ${py}px) translate(-50%, -100%) translateY(${-10 - (cand.lift ?? 0)}px)`;
      if (tf !== b.tf) { b.tf = tf; b.el.style.transform = tf; }
      const k = Math.max(0, Math.min(1, life.hp / (life.max || 1)));
      const w = `${(k * 100).toFixed(1)}%`, bg = `hsl(${Math.round(k * 120)}, 75%, 48%)`;
      if (w !== b.w) { b.w = w; b.fill.style.width = w; }
      if (bg !== b.bg) { b.bg = bg; b.fill.style.background = bg; }
    }
    for (const [key, b] of always) {
      const on = alwaysKeys.has(key);
      if (on !== b.shown) { b.shown = on; b.el.hidden = !on; }
    }
  }

  return {
    /** Élément sélectionné dont l'étiquette reste affichée : { kind: 'center', id } | { kind: 'exploit', index } | { kind: 'army', id, owner } ou null. */
    setPinned(target) { pinned = target; },
    /**
     * Étape 198 : les informations de l'élément sélectionné, pour le panneau « Unité / bâtiment » (plus d'étiquette sur la carte) :
     * { title, color, hp: { hp, max } | null, tag, note } ou null. target : { kind: 'center', id } | { kind: 'exploit' | 'boulder', index }
     * | { kind: 'tower', id, owner } | { kind: 'mine', id } | { kind: 'army', id, owner }.
     */
    infoOf(target) {
      if (!target) return null;
      let cand = null;
      if (target.kind === 'center') { const c = placement.zoneOf(target.id); if (c) cand = centerCand(target.id, c[0], c[1]); }
      else if (target.kind === 'exploit') { const r = resourceOf(target.index); if (r) cand = exploitCand(target.index, r[1], r[2], r[0]); }
      else if (target.kind === 'rock') { const q = rockAt(target.index); if (q) cand = rockCand(target.index, q.x, q.z); }
      else if (target.kind === 'decor') { const q = decorAt(target.index); if (q) cand = decorCand(target.index, q.x, q.z); }
      else if (target.kind === 'relic') { const q = relicOf(target.id); if (q) cand = relicCand(target.id, q.x, q.z); }
      else if (target.kind === 'boulder') { const r = resourceOf(target.index); if (r && boulders?.has(target.index)) cand = boulderCand(target.index, r[1], r[2], r[0]); }
      else if (target.kind === 'tower') { const q = towers?.positionOf(target.id); if (q) cand = towerCand(target.id, target.owner, q.x, q.z); }
      else if (target.kind === 'mine') { const q = mines?.positionOf(target.id); if (q) cand = mineCand(target.id, q.x, q.z); }
      else if (target.kind === 'army') { const q = armies?.positionOf(target.id); if (q) cand = armyCand(target.id, target.owner, q.x, q.z); }
      if (!cand) return null;
      const hp = cand.getHp?.() ?? null;
      return { key: cand.key, title: cand.getLabel(), color: cand.color, hp: hp && hp.hp !== null && hp.hp !== undefined ? hp : null, tag: cand.getTag?.() ?? null, note: cand.getNote?.() ?? null };
    },
    /** Étape 142 : pendant le menu d'attaque (clic droit sur une cible adverse), aucune étiquette de survol (pas même la jauge). */
    setSuppressed(on) { suppressed = !!on; dirty = true; },

    /** Ressource sous le curseur (pour le clic droit) : { type, index, x, z } ou null. */
    resourceAt(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return resources.pick(raycaster);
    },

    /**
     * Élément sous le curseur (pour le clic droit) : { kind: 'resource', type, index }, { kind: 'center', id } ou { kind: 'army', id, owner } ; null sinon.
     * fog : aussi sous le brouillard de guerre — les bâtiments et les objets dont on se souvient (étape 610 : on peut les viser ;
     * jamais une armée ni une mine).
     */
    targetAt(clientX, clientY, { fog = false } = {}) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      // Le plus proche de la caméra gagne : ressource, centre de commandement ou armée
      const list = [];
      const r = resources.pick(raycaster);
      if (r) list.push({ x: r.x, z: r.z, d: r.distance, t: { kind: 'resource', type: r.type, index: r.index } });
      const c = placement.pick(raycaster);
      if (c && c.kind === 'center') list.push({ x: c.x, z: c.z, d: c.distance, t: { kind: 'center', id: c.id } });
      const a = armies?.pick(raycaster);
      if (a) list.push({ x: a.x, z: a.z, d: a.distance, t: { kind: 'army', id: a.id, owner: a.owner } });
      const tw = towers?.pick(raycaster);
      if (tw) list.push({ x: tw.x, z: tw.z, d: tw.distance, t: { kind: 'tower', id: tw.id, owner: tw.owner } });
      const mn = mines?.pick(raycaster);
      if (mn) list.push({ x: mn.x, z: mn.z, d: mn.distance - 0.5, t: { kind: 'mine', id: mn.id, owner: mn.owner } });
      const bo = boulders?.pick(raycaster);
      if (bo) list.push({ x: bo.x, z: bo.z, d: bo.distance, t: { kind: 'boulder', type: bo.type, index: bo.index } }); // (étape 196)
      const rk = rocks?.pick(raycaster);
      if (rk) list.push({ x: rk.x, z: rk.z, d: rk.distance, t: { kind: 'rock', index: rk.index } }); // (étape 201)
      const dk = decor?.pick(raycaster);
      if (dk) list.push({ x: dk.x, z: dk.z, d: dk.distance, t: { kind: 'decor', index: dk.index } }); // (étape 281)
      const rl = relics?.pick(raycaster);
      if (rl) list.push({ x: rl.x, z: rl.z, d: rl.distance - 0.3, t: { kind: 'relic', id: rl.id } }); // (étape 279)
      list.sort((p, q) => p.d - q.d);
      const seen = list.filter((q) => visibleAt(q.x, q.z) || (fog && q.t.kind !== 'army' && q.t.kind !== 'mine')); // (étape 571 : sous le brouillard — ni sélection, ni menu ; étape 610 : sauf pour viser)
      return seen[0]?.t ?? null;
    },

    /** Force le recalcul au prochain affichage (par exemple quand une forêt vient d'être exploitée). */
    refresh() { dirty = true; },

    /** À appeler à chaque image : met à jour l'élément survolé, et suit la caméra quand elle bouge. */
    update(cameraMoved) {
      if (dirty || cameraMoved) {
        dirty = false;
        current = pointer ? find() : null;
      }
      const center = current?.centerId ?? null; // survol d'un centre de commandement : on affiche sa zone d'influence
      if (center !== lastCenter) { lastCenter = center; onCenterHover?.(center); }
      const armyId = current?.armyId ?? null; // survol d'une armée : on affiche sa zone d'influence
      if (armyId !== lastArmy) { lastArmy = armyId; onArmyHover?.(armyId); }
      const towerId = current?.towerId ?? null; // survol d'une tour : on affiche sa zone d'influence
      if (towerId !== lastTower) { lastTower = towerId; onTowerHover?.(towerId); }
      const mineId = current?.mineId ?? null; // survol d'une mine : on affiche sa zone
      if (mineId !== lastMine) { lastMine = mineId; onMineHover?.(mineId); }
      // Élément sélectionné : son étiquette suit l'élément (une armée qui marche) et reste affichée
      let pin = null;
      const pinnedKey = !pinned ? null : pinned.kind === 'center' ? `p${pinned.id}center` : pinned.kind === 'exploit' ? `r${pinned.index}`
        : pinned.kind === 'mine' ? `m${pinned.id}` : pinned.kind === 'tower' ? `t${pinned.id}` : pinned.kind === 'boulder' ? `b${pinned.index}` : null;
      paintAlways(pinnedKey);
      if (pinned) {
        if (pinned.kind === 'center') { const c = placement.zoneOf(pinned.id); if (c) pin = centerCand(pinned.id, c[0], c[1]); }
        else if (pinned.kind === 'exploit') { const res = resourceOf(pinned.index); if (res) pin = exploitCand(pinned.index, res[1], res[2], res[0]); }
        else if (pinned.kind === 'mine') { const q = mines?.positionOf(pinned.id); if (q) pin = mineCand(pinned.id, q.x, q.z); }
        else if (pinned.kind === 'tower') { const q = towers?.positionOf(pinned.id); if (q) pin = towerCand(pinned.id, pinned.owner, q.x, q.z); }
        else if (pinned.kind === 'boulder') { const res = resourceOf(pinned.index); if (res && boulders?.has(pinned.index)) pin = boulderCand(pinned.index, res[1], res[2], res[0]); }
        // (une armée sélectionnée : pas d'étiquette — étape 134)
      }
      pinKey = pin?.key ?? null;
      if (!pin && drag) drag = null;
      paint(pinTip, pin, pin ? (offsets.get(pin.key) ?? { dx: 0, dy: 0 }) : {});
      const hideHover = suppressed || (current?.armyId !== undefined && current?.armyId !== null && isArmySelected(current.armyId)); // armée sélectionnée (ou menu d'attaque) : rien
      paint(hoverTip, current && current.key !== pin?.key && !hideHover ? current : null); // pas deux fois la même étiquette
    },

    dispose() {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onLeave);
      hoverTip.tip.remove();
      pinTip.tip.remove();
      for (const b of always.values()) b.el.remove();
      always.clear();
      leader.remove();
    },
  };
}
