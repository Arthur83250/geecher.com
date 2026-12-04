// Liste des joueurs affichée à droite de l'écran (commune à tous les jeux).
// Tout texte venant du réseau passe par textContent, jamais par du HTML brut.

import { colorFor } from './palette.js';

/**
 * Crée la liste (<ul>) ; `update({ list, me, hostId, out })` la redessine (`out` : ids des joueurs éliminés, leur nom est barré),
 * `element` est à insérer dans la page.
 */
export function createRosterPanel({ portrait = null, describe = null, under = null, compact = false, passive = null } = {}) { // (étape 585 : passive(team) — le texte du passif du Dieu-roi, ou null) // (étape 449 : under(p) — un élément sous le portrait, ex. le bouton du bouclier de Valérion)
  // (étape 527 : compact — seulement MON portrait et, collé en bas de l'image, le bouton de la capacité active ; ni nom, ni équipe,
  // ni « hôte », ni les autres joueurs)
  const element = document.createElement('ul');
  element.className = compact ? 'game-players is-compact' : 'game-players';
  element.setAttribute('aria-label', compact ? 'Mon profil' : 'Joueurs');
  // (étape 585 : la bulle du passif — hors de la barre du bas, qui coupe ce qui dépasse : position fixe, au-dessus de la pastille)
  const passiveTip = document.createElement('div');
  passiveTip.className = 'game-passive-tip';
  passiveTip.hidden = true;
  if (compact) document.body.append(passiveTip);

  /** Étape 189 : ma carte, en haut (jeux à équipes) : le portrait de mon équipe, mon pseudo, mon équipe, hôte ou non. */
  function meCard(p, hostId, out) {
    const li = document.createElement('li');
    li.className = 'game-me';
    if (out?.has?.(p.id)) li.classList.add('is-out');
    li.style.setProperty('--me', colorFor(p.spawn));
    const pic = document.createElement('div');
    pic.className = 'game-me-portrait';
    pic.append(portrait(p.team, () => { pic.classList.add('is-missing'); pic.textContent = (p.team ?? '?').slice(0, 1); }));
    const info = document.createElement('div');
    info.className = 'game-me-info';
    const name = document.createElement('span');
    name.className = 'game-me-name';
    name.textContent = p.name;
    const team = document.createElement('span');
    team.className = 'game-me-team';
    team.textContent = `⚑ ${p.team}`;
    // (étape 213 : l'équipe, puis dessous le pseudo — et « hôte » sur sa ligne)
    const line = document.createElement('div');
    line.className = 'game-me-line';
    line.append(name);
    if (p.id === hostId) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'hôte';
      line.append(tag);
    }
    info.append(team, line);
    const text = describe?.(p.team);
    if (text) { // étape 191 : au survol du portrait, une courte description du Dieu-roi
      pic.classList.add('has-tip');
      pic.tabIndex = 0;
      const tip = document.createElement('div');
      tip.className = 'game-me-tip';
      const h = document.createElement('strong');
      h.textContent = p.team;
      const body = document.createElement('p');
      body.textContent = text;
      tip.append(h, body);
      pic.append(tip);
    }
    const extra = under?.(p);
    if (compact) {
      li.append(pic);
      if (extra) { extra.classList.add('game-me-overlay'); li.append(extra); }
      const pv = passive?.(p.team);
      if (pv) { // (étape 585 : la pastille « Passif », en haut à droite du portrait ; au survol, le passif du Dieu-roi)
        const badge = document.createElement('span');
        badge.className = 'game-me-passive';
        badge.textContent = 'Passif';
        badge.tabIndex = 0;
        const show = () => {
          passiveTip.replaceChildren(Object.assign(document.createElement('strong'), { textContent: `Passif — ${p.team}` }), Object.assign(document.createElement('p'), { textContent: pv }));
          passiveTip.hidden = false;
          const r = badge.getBoundingClientRect(), w = passiveTip.offsetWidth;
          passiveTip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
          passiveTip.style.bottom = `${innerHeight - r.top + 8}px`;
        };
        const hide = () => { passiveTip.hidden = true; };
        badge.addEventListener('pointerenter', show);
        badge.addEventListener('pointerleave', hide);
        badge.addEventListener('focus', show);
        badge.addEventListener('blur', hide);
        li.append(badge);
      }
      return li;
    } // (étape 527)
    if (extra) { const side = document.createElement('div'); side.className = 'game-me-side'; side.append(pic, extra); li.append(side, info); }
    else li.append(pic, info);
    return li;
  }

  function update({ list, me, hostId, out = null }) {
    const mine = portrait ? list.find((p) => p.id === me && p.team) : null;
    if (compact) { element.hidden = !mine; element.replaceChildren(...(mine ? [meCard(mine, hostId, out)] : [])); return; } // (étape 527)
    element.replaceChildren(
      ...(mine ? [meCard(mine, hostId, out)] : []),
      ...list.filter((p) => p !== mine).map((p) => {
        const li = document.createElement('li');
        if (!p.connected) li.classList.add('offline');
        if (out?.has?.(p.id)) { li.classList.add('is-out'); li.title = `${p.name} a perdu`; }
        const dot = document.createElement('span');
        dot.className = 'game-player-dot';
        dot.style.background = colorFor(p.spawn);
        const name = document.createElement('span');
        name.className = 'game-player-name';
        name.textContent = p.name;
        li.append(dot, name);
        for (const text of [p.team ? `⚑ ${p.team}` : '', p.ally ? (typeof p.ally === 'string' ? p.ally : 'allié') : '', p.id === me ? 'toi' : '', p.id === hostId ? 'hôte' : '', p.bot ? 'IA' : '', p.connected ? '' : 'hors ligne']) { // (étape 180 : l'équipe)
          if (!text) continue;
          const tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = text;
          li.append(tag);
        }
        return li;
      }),
    );
  }

  return { element, update: (...args) => { passiveTip.hidden = true; update(...args); }, dispose() { passiveTip.remove(); } }; // (étape 585)
}
