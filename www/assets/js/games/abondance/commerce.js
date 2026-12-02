// Panneau « Commerce » (étapes 90-91) : permanent, en bas à gauche de l'écran. Vendre ses ressources contre de l'or, sans passer
// par le centre de commandement. Une COLONNE par ressource déjà produite, de haut en bas :
//   - la ressource (icône, nom), son stock et son prix ;
//   - un choix libre : − / + (Maj : par 10), la molette, ou le nombre tapé au clavier, et son bouton « Vendre » ;
//   - « Vendre 100 », « Vendre 500 » et « Vendre max ».
// 9999 au plus par vente (SELL_MAX, dans reglages.js) : un nombre plus grand redevient 9999.
// (Étape 206 : l'achat des ouvriers revient ici, à droite des ventes, d'une autre couleur : workforce.js, posé par le jeu.)

import { SVG, ROWS } from './resource-bar.js';
import { SELL, SELL_MAX, STOCK_NAMES, STOCK_PLURAL } from './zones.js';
import { panelHeader } from './panel-toggle.js';

const KINDS = ['wood', 'coal', 'oil', 'uranium', 'crystal']; // (étape 264 : + les cristaux luminescents)
const PRESETS = [100, 500]; // (« Vendre 1000 » retiré : panneau moins haut, étape 95)
const COLOR = Object.fromEntries(ROWS.map((r) => [r.id, r.color]));
const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');
const unit = (k, n) => (n > 1 ? STOCK_PLURAL[k] : STOCK_NAMES[k]);
const clampQty = (v) => Math.max(1, Math.min(SELL_MAX, Math.floor(Number(v) || 1)));

/** Un bouton de vente sur deux lignes : « Vendre 100 » et, dessous, l'or gagné. */
function saleButton(cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `dn-commerce-btn ${cls}`;
  const main = document.createElement('span');
  main.className = 'dn-commerce-btn-main';
  const sub = document.createElement('span');
  sub.className = 'dn-commerce-btn-sub';
  b.append(main, sub);
  return { b, set(text, gain) { if (main.textContent !== text) main.textContent = text; if (sub.textContent !== gain) sub.textContent = gain; } };
}

export function createCommerce({ parent, onSell }) {
  const el = document.createElement('section');
  el.className = 'dn-commerce';
  el.hidden = true;
  const empty = document.createElement('p');
  empty.className = 'dn-commerce-empty';
  empty.hidden = true; // (étape 210 : plus de texte quand il n'y a rien à vendre : seulement l'achat des ouvriers)
  const grid = document.createElement('div');
  grid.className = 'dn-commerce-grid';
  // Étape 206 : l'achat des ouvriers (étape 209 : tout à gauche, avant les ventes) (workforce.js, posé ici par le jeu) — d'une autre couleur
  const row = document.createElement('div');
  row.className = 'dn-commerce-row';
  const sell = document.createElement('div');
  sell.className = 'dn-commerce-sell';
  sell.append(empty, grid);
  const buy = document.createElement('div');
  buy.className = 'dn-commerce-buy';
  row.append(buy, sell); // (étape 209 : l'achat tout à gauche : il ne se décale plus quand de nouvelles ressources apparaissent)
  el.append(panelHeader(el, 'Commerce', [row], 'commerce'), row);
  // Les clics dans le panneau ne doivent pas atteindre la carte (sélection, cadre, ordres)
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  parent.append(el);

  let enabled = true;
  /**
   * Une colonne d'échange. spec : { id, title, color, presets, verb (« Vendre » / « Acheter »), price (texte), sub(n) (gain ou
   * coût de n), limit() (combien au plus), tooFew(n) (raison si n > limit), aria, act(n) }.
   */
  function makeColumn(spec) {
    const col = document.createElement('div');
    col.className = 'dn-commerce-col';
    col.style.setProperty('--res', spec.color);
    col.hidden = true;

    // Titre de la colonne : ce qu'on échange, ce qu'on en a, son prix
    const head = document.createElement('div');
    head.className = 'dn-commerce-head';
    const icon = document.createElement('span');
    icon.className = 'res-icon';
    icon.innerHTML = SVG[spec.id]; // contenu fixe défini dans resource-bar.js, jamais venu du réseau
    const name = document.createElement('span');
    name.className = 'dn-commerce-name';
    name.textContent = spec.title;
    head.append(icon, name);
    const have = document.createElement('div');
    have.className = 'dn-commerce-have';
    const price = document.createElement('div');
    price.className = 'dn-commerce-price';
    price.textContent = spec.price;

    // Choix libre
    const free = document.createElement('div');
    free.className = 'dn-commerce-free';
    const minus = document.createElement('button');
    minus.type = 'button'; minus.className = 'dn-commerce-step'; minus.textContent = '−'; minus.title = 'Moins (Maj : − 10)';
    const qty = document.createElement('input');
    qty.type = 'number'; qty.min = '1'; qty.max = String(SELL_MAX); qty.step = '1'; qty.value = '1'; qty.className = 'dn-commerce-qty';
    qty.setAttribute('aria-label', spec.aria);
    const plus = document.createElement('button');
    plus.type = 'button'; plus.className = 'dn-commerce-step'; plus.textContent = '+'; plus.title = 'Plus (Maj : + 10)';
    free.append(minus, qty, plus);
    const actFree = saleButton('is-free');

    const presets = spec.presets.map((n) => ({ n, ...saleButton('is-preset') }));
    const max = saleButton('is-max');
    col.append(head, have, price, free, actFree.b, ...presets.map((p) => p.b), max.b);
    grid.append(col);

    const value = () => clampQty(qty.value);
    const c = { col, have, shown: false };
    function refresh() {
      const lim = Math.max(0, Math.floor(spec.limit()));
      const n = value();
      actFree.set(`${spec.verb} ${fmt(n)}`, spec.sub(n));
      actFree.b.disabled = !enabled || n > lim;
      actFree.b.title = n > lim ? spec.tooFew(n) : '';
      for (const p of presets) {
        p.set(`${spec.verb} ${fmt(p.n)}`, spec.sub(p.n));
        p.b.disabled = !enabled || p.n > lim;
        p.b.title = p.n > lim ? spec.tooFew(p.n) : '';
      }
      const m = Math.min(SELL_MAX, lim);
      max.set(`${spec.verb} max`, m >= 1 ? `${fmt(m)} · ${spec.sub(m)}` : '—');
      max.b.disabled = !enabled || m < 1;
      max.b.title = m >= 1 ? spec.maxTitle(m) : spec.tooFew(1);
      minus.disabled = plus.disabled = qty.disabled = !enabled;
    }
    c.refresh = refresh;
    const set = (v) => { qty.value = String(clampQty(v)); refresh(); };
    minus.addEventListener('click', (e) => set(value() - (e.shiftKey ? 10 : 1)));
    plus.addEventListener('click', (e) => set(value() + (e.shiftKey ? 10 : 1)));
    qty.addEventListener('input', () => { if (Number(qty.value) > SELL_MAX) qty.value = String(SELL_MAX); refresh(); }); // 9999 au plus
    qty.addEventListener('change', () => set(qty.value));
    qty.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') actFree.b.click(); }); // (pas de défilement de la carte en tapant)
    free.addEventListener('wheel', (e) => { e.preventDefault(); set(value() + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1)); }, { passive: false });
    const act = (n) => { if (enabled && n >= 1 && n <= SELL_MAX && n <= Math.floor(spec.limit())) spec.act(n); };
    actFree.b.addEventListener('click', () => act(value()));
    for (const p of presets) p.b.addEventListener('click', () => act(p.n));
    max.b.addEventListener('click', () => act(Math.min(SELL_MAX, Math.floor(spec.limit()))));
    return c;
  }

  // Ressources : une colonne par ressource déjà produite
  const cols = {};
  for (const k of KINDS) {
    const c = makeColumn({
      id: k, title: k === 'crystal' ? 'Cristaux' : STOCK_PLURAL[k].replace(/^./, (ch) => ch.toUpperCase()), /* (étape 271 : « Cristaux », plus court) */ color: COLOR[k], presets: PRESETS, verb: 'Vendre',
      price: `${SELL[k]} or l’unité`, aria: `Quantité de ${STOCK_NAMES[k]} à vendre`,
      sub: (n) => `+${fmt(n * SELL[k])} or`,
      limit: () => c.stock,
      tooFew: () => { const have = Math.floor(c.stock); return `Tu n’as que ${fmt(have)} ${unit(k, have)}`; },
      maxTitle: (m) => `Vendre ${fmt(m)} ${unit(k, m)} (${fmt(SELL_MAX)} au plus d'un coup)`,
      act: (n) => onSell?.(k, n),
    });
    c.stock = 0;
    cols[k] = c;
  }

  return {
    /** stock : { wood, coal, … } (valeurs actuelles) ; rates : production (une colonne apparaît dès la 1re production). */
    update(stock, rates, canAct) {
      enabled = !!canAct;
      el.classList.toggle('is-disabled', !enabled);
      let any = false;
      for (const k of KINDS) {
        const c = cols[k];
        c.stock = stock?.[k] ?? 0;
        c.shown ||= c.stock >= 1 || (rates?.[k] ?? 0) > 0; // (reste affichée ensuite, même à 0)
        c.col.hidden = !c.shown;
        if (!c.shown) continue;
        any = true;
        const t = `${fmt(c.stock)} en stock`;
        if (c.have.textContent !== t) c.have.textContent = t;
        c.refresh();
      }
      empty.hidden = true;
      grid.hidden = !any;
    },
    element: el,
    /**
     * Étape 207 : la hauteur de référence des panneaux du bas — celle de « Commerce » avec UNE ressource à vendre (et l'achat des
     * ouvriers), mesurée en affichant un instant la première colonne ; tout revient comme avant (rien ne se voit).
     */
    measureReference() {
      const c = cols[KINDS[0]];
      const saved = { colHidden: c.col.hidden, empty: empty.hidden, grid: grid.hidden, collapsed: el.classList.contains('is-collapsed'), folded: row.classList.contains('dn-folded') };
      const haveText = c.have.textContent;
      if (!haveText) c.have.textContent = '0 en stock';
      c.refresh?.();
      c.col.hidden = false; empty.hidden = true; grid.hidden = false;
      el.classList.remove('is-collapsed'); row.classList.remove('dn-folded');
      el.style.height = ''; // (sa hauteur naturelle)
      const h = el.offsetHeight;
      c.have.textContent = haveText;
      c.col.hidden = saved.colHidden; empty.hidden = saved.empty; grid.hidden = saved.grid;
      el.classList.toggle('is-collapsed', saved.collapsed); row.classList.toggle('dn-folded', saved.folded);
      return h;
    },
    /** Étape 206 : la place de l'achat des ouvriers, à droite des ventes. */
    buySlot: buy,
    show(on) { el.hidden = !on; },
    dispose() { el.remove(); },
  };
}
