// Étape 600 (sorti de game.js) : les TEXTES FLOTTANTS — gains, pertes et événements affichés au-dessus des assets (pour tous les
// joueurs), qui montent puis s'effacent ; le butin d'un pillage (étape 313) et celui d'un centre détruit (étape 260).

import * as THREE from 'three';
import { SVG as RES_SVG, ROWS as RES_ROWS } from '../resource-bar.js';

const FLOAT_MS = 3200; // durée d'un texte
const RES_COLOR = Object.fromEntries(RES_ROWS.map((r) => [r.id, r.color]));
const LOOT_COLORS = { wood: '#d39a5e', coal: '#aab0b8', oil: '#6aaef0', uranium: '#8cff32', crystal: '#c9a2ff' };
/** Le nom de chaque ressource, dans les textes (« +250 uranium »). */
export const STOCK_LABEL = { wood: 'bois', coal: 'charbon', oil: 'pétrole', uranium: 'uranium', crystal: 'cristal' };

/**
 * `container` : la vue du jeu ; `camera` : pour placer les textes à l'écran ; `groundY` : le sol ; `isMe(id)`, `nameOf(id)`,
 * `colorOf(id)` : pour le butin (« Butin de … », à sa couleur).
 */
export function createFloats({ container, camera, groundY = 0, isMe = () => false, nameOf = () => '?', colorOf = () => '#fff' }) {
  const layer = document.createElement('div');
  layer.className = 'dn-floats';
  container.append(layer);
  const list = []; // { el, x, z, y, born, ms?, rise? }
  const _p = new THREE.Vector3();
  const push = (el, x, z, y, extra = {}) => { layer.append(el); list.push({ el, x, z, y, born: performance.now(), ...extra }); };

  /** lines = [{ text | html, color }] au-dessus du point (x, y, z) ; `small` : en petit. */
  function text(x, z, y, lines, small = false) {
    if (!lines.length || document.hidden) return; // (étape 342 : fenêtre réduite — pas de pile de textes au retour)
    const el = document.createElement('div');
    el.className = small ? 'dn-float is-small' : 'dn-float';
    for (const l of lines) {
      const s = document.createElement('span');
      if (l.html !== undefined) s.innerHTML = l.html; else s.textContent = l.text; // (étape 313 : html — des icônes de ressources, contenu fixe construit par le jeu)
      s.style.color = l.color;
      el.append(s);
    }
    push(el, x, z, y);
  }
  /** Étape 313 : le butin d'une seconde de pillage, au-dessus du centre pillé — « +3 [bois] +3 [charbon] … » (ou « −3 … » chez le pillé). */
  function pillage(x, z, got, gain) {
    const html = Object.entries(got).map(([k, q]) => `<span class="dn-pill" style="--res:${RES_COLOR[k] ?? '#fff'}">${gain ? '+' : '−'}${Math.round(q)}<i class="dn-pill-ico">${RES_SVG[k] ?? ''}</i></span>`).join('');
    text(x, z, 5, [{ html, color: gain ? '#ffe27a' : '#ff9a8a' }], true); // (étape 320 : au-dessus d'une exploitation)
  }
  /**
   * Étape 260 : le butin d'un centre détruit — pour chaque joueur qui en reçoit une part, son nom (à sa couleur) puis une
   * petite case par ressource (« +250 uranium »), qui apparaissent l'une après l'autre et montent.
   */
  function loot(x, z, y, shares) {
    const el = document.createElement('div');
    el.className = 'dn-float dn-loot';
    let k = 0;
    for (const l of shares) {
      const items = Object.entries(l.stock ?? {}).filter(([, v]) => v >= 1); // (étape 500 : plus d'or)
      if (!items.length) continue;
      const who = document.createElement('div');
      who.className = 'dn-loot-who';
      who.textContent = `Butin de ${nameOf(l.to) ?? '?'}`;
      who.style.color = colorOf(l.to);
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
      if (isMe(l.to)) el.append(row); else el.append(who, row); // (étape 473 : le mien — seulement les ressources)
    }
    if (!el.childElementCount) return;
    push(el, x, z, y, { ms: 5200, rise: 70 });
  }
  /** À chaque image : les textes montent (40 px, 70 pour le butin) et s'effacent sur leur dernier quart. */
  function update(nowPerf) {
    const w = container.clientWidth, h = container.clientHeight;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      const t = (nowPerf - f.born) / (f.ms ?? FLOAT_MS);
      if (t >= 1) { f.el.remove(); list.splice(i, 1); continue; }
      _p.set(f.x, groundY + f.y, f.z).project(camera);
      const px = ((_p.x + 1) / 2) * w, py = ((1 - _p.y) / 2) * h - t * (f.rise ?? 40);
      f.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
      f.el.style.opacity = String(t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25);
    }
  }
  return { text, pillage, loot, update, dispose() { layer.remove(); list.length = 0; } };
}
