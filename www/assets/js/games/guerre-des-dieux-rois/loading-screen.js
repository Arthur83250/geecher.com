// Écran de chargement de la Guerre des Dieux-Rois (étape 182) : entre le salon et la partie. Une image de fond, les joueurs de la partie
// avec le portrait du Dieu-roi de leur équipe (la moitié à gauche, l'autre à droite, alliés côte à côte), et une barre de
// chargement sur toute la largeur. La partie ne commence que quand tout le monde est prêt (le serveur décide du départ).
// Tout texte venant du réseau passe par textContent.

import { colorFor } from '../shared/palette.js';

const BACKGROUND = '/assets/img/abondance/chargement.jpg?v=2'; // (étape 412 : images inversées avec la couverture de l'accueil)
/** Portrait (carré) d'un Dieu-roi : /assets/img/abondance/rois/<nom sans accents, en minuscules>.jpg (ex. « Kleomène » -> kleomene.jpg). */
const plain = (team) => String(team).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const portraitOf = (team) => `/assets/img/abondance/rois/${plain(team).toLowerCase()}.jpg`;
/** Étape 187 : les noms de fichier essayés dans l'ordre (minuscules, puis Majuscule initiale, puis .png) : un fichier mal nommé s'affiche quand même. */
const portraitCandidates = (team, large) => {
  const p = plain(team), low = p.toLowerCase(), cap = low.charAt(0).toUpperCase() + low.slice(1);
  const files = [...new Set([`${low}.jpg`, `${cap}.jpg`, `${p}.jpg`, `${low}.jpeg`, `${low}.png`, `${cap}.png`])].map((f) => `/assets/img/abondance/rois/${f}`);
  return large ? [`/assets/img/abondance/rois/grand/${low}.jpg`, ...files] : files; // (étape 194 : grand format d'abord, sinon le normal)
};

/**
 * Étape 189 : une image du portrait d'un Dieu-roi (carrée), qui essaie les noms de fichier possibles ; sans image : `onMissing`.
 */
export function portraitImage(team, onMissing = () => {}, { large = false } = {}) {
  const img = document.createElement('img');
  img.alt = team ?? '';
  img.decoding = 'async';
  const key = `${team}|${large ? 1 : 0}`;
  const known = resolved.get(key); // (étape 494 : le fichier qui a marché — plus d'essais, plus d'attente)
  const tries = !team ? [] : known ? [known] : portraitCandidates(team, large);
  img.addEventListener('load', () => { if (tries.length) resolved.set(key, tries[0]); });
  img.addEventListener('error', () => { tries.shift(); if (tries.length) img.src = tries[0]; else { img.remove(); onMissing(); } });
  if (tries.length) img.src = tries[0]; else setTimeout(onMissing, 0);
  return img;
}
const resolved = new Map(); // (étape 494 : « équipe|grand » -> l'adresse du portrait trouvé)
const warm = []; // (les images préchargées, gardées : décodées et en cache)
/** Étape 494 : précharge (et décode) les portraits de ces Dieux-rois — petit format, et grand si `large`. */
export function preloadPortraits(teams, { large = false } = {}) {
  for (const team of teams ?? []) for (const lg of large ? [false, true] : [false]) {
    const img = portraitImage(team, () => {}, { large: lg });
    img.addEventListener('load', () => { img.decode?.().catch(() => {}); }, { once: true });
    warm.push(img);
  }
}

/**
 * Étape 665 : les options d'un autre jeu (Le Grand Pillage) — son titre, son sous-titre, son image de fond (`fallback` si elle
 * manque), et ses joueurs : sans portrait de Dieu-roi (`portraits` : false — l'initiale du joueur), sans « VS » (`versus`).
 */
export function createLoadingScreen({ title: titleText = 'Guerre des Dieux-Rois', subtitle = 'Les Dieu-rois se disputent les Insulae', background = BACKGROUND, fallback = BACKGROUND, portraits = true, versus = true, roster = true } = {}) {
  const root = document.createElement('div');
  root.className = 'dn-loading';
  root.hidden = true;
  root.style.setProperty('--bg', `url('${background}')`);
  if (background !== fallback) { const probe = new Image(); probe.onerror = () => root.style.setProperty('--bg', `url('${fallback}')`); probe.src = background; }
  const title = document.createElement('div');
  title.className = 'dn-loading-title';
  const h = document.createElement('strong');
  h.textContent = titleText; // (étape 650 : le nom du jeu ; Abondance est son Biome)
  const sub = document.createElement('span');
  sub.textContent = subtitle;
  title.append(h, sub);
  const arena = document.createElement('div');
  arena.className = 'dn-loading-arena';
  if (!roster) arena.style.visibility = 'hidden'; // (étape 729 : roster false — ni le nom ni la photo des joueurs ; leur place reste, la barre en bas)
  // (étape 193 : une colonne par équipe, « VS » entre chaque équipe : 2, 3… jusqu'à 6 équipes)
  const foot = document.createElement('div');
  foot.className = 'dn-loading-foot';
  const bar = document.createElement('div');
  bar.className = 'dn-loading-bar';
  const fill = document.createElement('i');
  bar.append(fill);
  const status = document.createElement('div');
  status.className = 'dn-loading-status';
  foot.append(status, bar);
  root.append(title, arena, foot);
  document.body.append(root);

  let players = [], me = null, spawns = {}, ready = new Set(), mine = 0, go = false, sig = '';
  const cards = new Map(); // id -> { el, state }

  /** Étape 193 : le bloc d'une équipe : le portrait de son Dieu-roi, son nom, puis ses joueurs (alliés) avec leur état. */
  function teamBlock(team, members) {
    const el = document.createElement('div');
    el.className = 'dn-loading-team-block';
    el.style.setProperty('--team', colorFor(spawns[members[0].id] ?? 1));
    if (members.some((p) => p.id === me)) el.classList.add('is-mine');
    const pic = document.createElement('div');
    pic.className = 'dn-loading-portrait';
    if (portraits) pic.append(portraitImage(team, () => { pic.classList.add('is-missing'); pic.dataset.initial = (team ?? '?').slice(0, 1); }));
    else { pic.classList.add('is-missing'); pic.dataset.initial = (members[0]?.name ?? '?').slice(0, 1).toUpperCase(); } // (étape 665 : l'initiale du joueur)
    const name = document.createElement('div');
    name.className = 'dn-loading-team';
    name.textContent = team ?? '—';
    name.hidden = !portraits; // (étape 665 : sans Dieu-roi — le nom du joueur est dans sa ligne)
    const list = document.createElement('ul');
    list.className = 'dn-loading-members';
    for (const p of members) {
      const li = document.createElement('li');
      li.style.setProperty('--player', colorFor(spawns[p.id] ?? 1));
      const dot = document.createElement('i');
      const who = document.createElement('span');
      who.className = 'dn-loading-player';
      who.textContent = p.id === me ? `${p.name} (toi)` : p.name;
      const state = document.createElement('span');
      state.className = 'dn-loading-state';
      li.append(dot, who, state);
      list.append(li);
      cards.set(p.id, { el: li, state, block: el });
    }
    el.append(pic, name, list);
    return el;
  }

  function layout() {
    const s = `${me}|${players.map((p) => `${p.id}:${p.team}:${p.name}:${spawns[p.id]}`).join(',')}`;
    if (s === sig) return;
    sig = s;
    cards.clear();
    // Une colonne par équipe (dans l'ordre de leur première apparition), « VS » entre deux équipes
    const teams = players.map((p) => p.id); // (étape 454 : un bloc par joueur — le même Dieu-roi ne fait pas une équipe)
    root.style.setProperty('--teams', String(teams.length));
    const out = [];
    teams.forEach((team, i) => {
      if (i && versus) { const vs = document.createElement('div'); vs.className = 'dn-loading-vs'; vs.textContent = 'VS'; out.push(vs); }
      const mem = players.filter((p) => p.id === team);
      const b = teamBlock(mem[0]?.team ?? null, mem);
      b.style.animationDelay = `${i * 0.08}s`;
      out.push(b);
    });
    arena.replaceChildren(...out);
  }

  function refresh() {
    const total = Math.max(1, players.length);
    let n = 0;
    for (const p of players) {
      const c = cards.get(p.id);
      if (!c) continue;
      const ok = go || ready.has(p.id) || p.bot;
      if (ok) n++;
      c.el.classList.toggle('is-ready', ok);
      const txt = p.bot ? 'IA · prête' : ok ? 'Prêt' : p.connected === false ? 'Hors ligne' : 'Chargement…';
      if (c.state.textContent !== txt) c.state.textContent = txt;
    }
    for (const blk of new Set([...cards.values()].map((q) => q.block))) { // (une équipe est prête quand tous ses joueurs le sont)
      blk.classList.toggle('is-ready', [...cards.values()].filter((q) => q.block === blk).every((q) => q.el.classList.contains('is-ready')));
    }
    const meReady = ready.has(me);
    const value = go ? 1 : Math.min(0.98, (n + (meReady ? 0 : mine)) / total);
    fill.style.transform = `scaleX(${value})`;
    const txt = go ? 'Tout le monde est prêt · c’est parti !' : `Chargement de la partie · ${n} / ${players.length} prêt${n > 1 ? 's' : ''} · ${Math.round(value * 100)} %`;
    if (status.textContent !== txt) status.textContent = txt;
  }

  return {
    /** Affiche l'écran : joueurs [{ id, name, team, bot, connected }], moi, couleurs (spawns), prêts (ids). */
    show({ players: list, me: myId, spawns: sp = {}, ready: r = [] }) {
      players = list; me = myId; spawns = sp; ready = new Set(r); go = false; mine = 0;
      root.hidden = false;
      root.classList.remove('is-leaving');
      layout();
      refresh();
    },
    setPlayers(list, sp = spawns) { players = list; spawns = sp; if (!root.hidden) { layout(); refresh(); } },
    setReady(ids) { ready = new Set(ids); refresh(); },
    /** Mon propre chargement (0 à 1), en attendant d'être prêt. */
    setProgress(v) { mine = Math.max(mine, Math.min(1, v)); refresh(); },
    /** Tout le monde est prêt : la barre se remplit. */
    setGo() { go = true; refresh(); },
    /** La partie commence : l'écran s'efface. */
    hide(fade = true) {
      if (root.hidden) return;
      if (!fade) { root.hidden = true; return; }
      root.classList.add('is-leaving');
      setTimeout(() => { if (root.classList.contains('is-leaving')) { root.hidden = true; root.classList.remove('is-leaving'); } }, 700);
    },
    isShown: () => !root.hidden,
  };
}
