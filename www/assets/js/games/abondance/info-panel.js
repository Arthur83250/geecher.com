// Panneau « Unité / bâtiment » (étape 198), en bas de l'écran entre « Armée » et « Production » : ce qui est sélectionné
// (un de mes éléments, un bâtiment adverse inspecté, une ressource libre, un rocher). De haut en bas : son nom, son image
// (fixe, carrée : unit-images.js — étape 201), ses PV et sa description.
// Remplace l'étiquette qui s'affichait sur la carte à la sélection. Tout texte passe par textContent.

import { panelHeader } from './panel-toggle.js';

import { unitImageOf } from './unit-images.js';
import { portraitImage } from './loading-screen.js'; // (étape 589 : le portrait du Dieu-roi ennemi sur la miniature)

export function createInfoPanel({ parent }) {
  const el = document.createElement('section');
  el.className = 'dn-info';
  el.setAttribute('aria-label', 'Unité / bâtiment');
  const body = document.createElement('div');
  body.className = 'dn-info-body';
  const view = document.createElement('div');
  view.className = 'dn-info-view';
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  view.append(img);
  // Étape 569 : une pastille en haut à gauche de la miniature (« Indestructible » : un monument hors Obscurité)
  const badge = document.createElement('span');
  badge.className = 'dn-info-badge';
  badge.hidden = true;
  view.append(badge);
  // Étape 628 : les niveaux en attente d'une tourelle — une pastille en haut à gauche de la miniature (comme les armées : « N en cours »)
  const queue = document.createElement('b');
  queue.className = 'dn-info-queue';
  queue.hidden = true;
  view.append(queue);
  // Étape 589 : un élément ENNEMI — le portrait de son Dieu-roi par-dessus la miniature, en haut à gauche (1/5 de l'image)
  const foe = document.createElement('span');
  foe.className = 'dn-info-foe';
  foe.hidden = true;
  view.append(foe);
  let foeTeam = null;
  // Étape 517 : en bas de la miniature, le niveau (tourelle) et son bouton « +1 »
  const lvBar = document.createElement('div');
  lvBar.className = 'dn-info-level';
  lvBar.hidden = true;
  const lvText = document.createElement('b');
  const lvBtn = document.createElement('button');
  lvBtn.type = 'button';
  lvBtn.className = 'dn-info-level-up';
  const lvLabel = document.createElement('span');
  lvBtn.append(lvLabel);
  // (étape 519 : plus de niveau affiché — il est déjà en jeu ; le bouton prend toute la largeur, la progression dessous)
  const lvTrack = document.createElement('div');
  lvTrack.className = 'dn-info-level-track';
  const lvFill = document.createElement('i');
  lvFill.className = 'dn-info-level-fill';
  lvTrack.append(lvFill);
  lvText.hidden = true;
  lvBar.append(lvText, lvBtn, lvTrack);
  view.append(lvBar);
  let lvClick = null;
  lvBtn.addEventListener('click', () => { if (!lvBtn.disabled) lvClick?.(); });
  const title = document.createElement('div');
  title.className = 'dn-info-title';
  const dot = document.createElement('i');
  const name = document.createElement('span');
  const stars = document.createElement('span'); // (étape 508 : le niveau en étoiles, plus petites — étape 509 : à droite du nom)
  stars.className = 'dn-info-stars';
  title.append(dot, name, stars);
  const owner = document.createElement('div');
  owner.className = 'dn-info-owner';
  // Étape 609 : des pastilles au-dessus de la jauge des PV (« 📡 Détecteur » d'un centre ou d'une tour protégés)
  const tags = document.createElement('div');
  tags.className = 'dn-info-tags';
  // Étape 510 : les PV — une jauge sans nombre ; étape 534 : HORIZONTALE, sous le nom et le joueur (elle se vide par la droite)
  const hpRow = document.createElement('div');
  hpRow.className = 'dn-info-hph';
  hpRow.title = 'Points de vie';
  const hpFill = document.createElement('i');
  hpRow.append(hpFill);
  // (étape 534 : la miniature sort de cette colonne — tout à gauche du panneau, sur toute sa hauteur)
  const lines = document.createElement('ul');
  lines.className = 'dn-info-lines';
  const note = document.createElement('p');
  note.className = 'dn-info-note';
  // Étape 200 : de haut en bas — le nom, l'image, les PV (et leur jauge), puis la description (rien n'est tronqué : le texte
  // revient à la ligne ; ce qui ne tient pas dans la hauteur du panneau défile)
  const desc = document.createElement('div');
  desc.className = 'dn-info-desc';
  // Étape 421 : la RÉSERVE d'une ressource — une jauge du vert au rouge, sans nombre
  const resRow = document.createElement('div');
  resRow.className = 'dn-info-hp dn-info-reserve';
  const resText = document.createElement('b');
  resText.textContent = 'Réserve';
  const resBar = document.createElement('div');
  resBar.className = 'dn-info-bar';
  const resFill = document.createElement('i');
  resBar.append(resFill);
  const resLeft = document.createElement('small'); // (étape 539 : le nombre de ressources disponibles, sous la jauge)
  resLeft.className = 'dn-info-reserve-left';
  resRow.append(resText, resBar, resLeft);
  resRow.hidden = true;
  desc.append(lines, resRow, note);
  // Étape 489 : des pastilles d'état sous les PV (ex. « 🔥 Brûlure »)
  const status = document.createElement('div');
  status.className = 'dn-info-status';
  // Étape 511 : la miniature descend jusqu'en bas du panneau. Étape 512 : les pastilles d'état et les statistiques passent dans
  // la colonne de droite (celle des actions), sous les actions
  const text = document.createElement('div');
  text.className = 'dn-info-text';
  text.append(status, desc);
  body.append(title, owner, tags, hpRow, text); // (étape 536 : les statistiques au milieu, sous la jauge des PV) // (étape 389 : le nom, le joueur, l'image, les PV — puis le reste) // (étape 204 : une seule colonne — nom, image 150 × 150, PV, puis le reste, qui défile)
  const empty = document.createElement('p');
  empty.className = 'dn-info-empty';
  empty.textContent = 'Clic gauche sur une unité, un bâtiment ou une ressource : ses informations s\'affichent ici.';
  // Étape 386 : le panneau s'étend à droite — les ACTIONS de l'élément sélectionné (panel-actions.js), à la place du menu du
  // clic droit sur mes éléments (casernes : leur production en cours ; tourelle : ses niveaux…)
  const col = document.createElement('div');
  col.className = 'dn-info-col';
  col.append(body, empty);
  const side = document.createElement('div');
  side.className = 'dn-info-side';
  const main = document.createElement('div');
  main.className = 'dn-info-main';
  // (étape 536 : les statistiques ne sont plus dans la colonne des actions)
  main.append(col, side);
  // Étape 534 : TROIS divisions — tout à gauche, la miniature (toute la hauteur du panneau) ; au milieu, le titre de la section,
  // le nom, le joueur et la jauge des PV ; à droite, les actions (inchangées)
  view.classList.add('dn-info-hero');
  el.append(view, panelHeader(el, 'Unité / bâtiment', [main], 'unit'), main);
  parent.append(el);

  let sig = '', statusSig = '', tagsSig = '';
  const setText = (node, v) => { if (node.textContent !== v) node.textContent = v; };
  return {
    element: el,
    actionsEl: side, // (étape 386 : la colonne des actions, à droite)
    /**
     * info : { title, image, owner, color, hp: { hp, max } | null, lines: [texte], note: { text, ok } | null } ou null (rien de
     * sélectionné) ; image : la sorte d'élément (UNIT_IMAGES).
     * (appelée à chaque image : seuls les changements touchent la page)
     */
    show(info) {
      body.hidden = !info;
      view.hidden = !info; // (étape 534)
      empty.hidden = !!info;
      if (!info) { sig = ''; statusSig = ''; tagsSig = ''; status.replaceChildren(); tags.replaceChildren(); side.classList.remove('has-text'); return; }
      setText(name, info.title);
      stars.hidden = !info.stars;
      setText(stars, info.stars ?? '');
      lvBar.hidden = !info.level?.up; // (étape 519 : seulement mes tourelles — le bouton « +1 niveau »)
      setText(queue, info.level?.queued ?? '');
      queue.hidden = !info.level?.queued;
      if (info.level?.up) {
        const up = info.level.up;
        {
          setText(lvLabel, up.label);
          lvBtn.disabled = !!up.disabled;
          if (lvBtn.title !== (up.title ?? '')) lvBtn.title = up.title ?? '';
          // (étape 524 : la barre garde TOUJOURS sa place — une classe, pas « hidden », que le thème masque complètement)
          const busy = Number.isFinite(up.progress);
          lvTrack.classList.toggle('is-idle', !busy);
          lvFill.style.width = busy ? `${(up.progress * 100).toFixed(1)}%` : '0%';
          lvClick = up.onClick ?? null;
        }
      }
      const src = unitImageOf(info.image);
      if ((info.foeTeam ?? null) !== foeTeam) {
        foeTeam = info.foeTeam ?? null;
        foe.replaceChildren(...(foeTeam ? [portraitImage(foeTeam, () => { foe.hidden = true; })] : []));
        foe.title = foeTeam ?? '';
      }
      foe.hidden = !foeTeam || !foe.firstChild;
      badge.hidden = !info.badge;
      if (badge.textContent !== (info.badge ?? '')) badge.textContent = info.badge ?? '';
      if (img.getAttribute('src') !== src) img.src = src;
      dot.style.display = info.color ? '' : 'none';
      if (info.color) dot.style.background = info.color;
      el.style.setProperty('--player', info.color ?? 'rgba(255, 255, 255, .5)');
      owner.hidden = !info.owner;
      setText(owner, info.owner ?? '');
      const tg = (info.tags ?? []).map((c) => `${c.text}|${c.title ?? ''}`).join('|'); // (étape 609)
      if (tg !== tagsSig) {
        tagsSig = tg;
        tags.replaceChildren(...(info.tags ?? []).map((c) => { const sp = document.createElement('span'); sp.className = 'dn-chip'; sp.textContent = c.text; sp.title = c.title ?? ''; return sp; }));
      }
      hpRow.hidden = !info.hp || info.hpBar === false; // (étape 520 : pas de jauge pour les armées qui se renforcent sans cesse)
      if (info.hp) {
        const k = Math.max(0, Math.min(1, info.hp.hp / (info.hp.max || 1)));
        hpFill.style.width = `${(k * 100).toFixed(1)}%`; // (étape 510 : plus de nombre de PV ; étape 534 : horizontale)
        hpFill.style.background = `hsl(${Math.round(k * 120)}, 75%, 48%)`;
      }
      const st = (info.status ?? []).map((c) => `${c.tone}|${c.text}`).join('\n');
      if (st !== statusSig) {
        statusSig = st;
        status.replaceChildren(...(info.status ?? []).map((c) => { const sp = document.createElement('span'); sp.className = `dn-info-chip is-${c.tone}`; sp.textContent = c.text; return sp; }));
      }
      const s = (info.lines ?? []).join('\n');
      if (s !== sig) {
        sig = s;
        lines.replaceChildren(...(info.lines ?? []).map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
      }
      resRow.hidden = !Number.isFinite(info.reserve);
      if (!resRow.hidden) {
        const k = Math.max(0, Math.min(1, info.reserve));
        resFill.style.width = `${(k * 100).toFixed(1)}%`;
        resFill.style.background = `hsl(${Math.round(k * 120)}, 75%, 48%)`;
        setText(resLeft, info.reserveText ?? '');
        resLeft.hidden = !info.reserveText;
      }
      note.hidden = !info.note;
      if (info.note) { setText(note, info.note.text); note.classList.toggle('is-ko', !info.note.ok); }
      { const has = !!(info.lines?.length || info.status?.length || info.note || Number.isFinite(info.reserve)); text.hidden = !has; } // (étape 512 : la colonne de droite s'affiche aussi pour les statistiques seules)
    },
  };
}
