// Son du site (étape 175) : un seul gestionnaire pour tous les jeux.
//  - Deux familles de sons, chacune sur sa propre voie : la MUSIQUE (en boucle, en fond) et les EFFETS (bruitages de jeu,
//    plus tard). Toutes deux passent par un volume général, que le bouton haut-parleur coupe ou rétablit.
//  - Les navigateurs interdisent de jouer du son avant que la personne ait cliqué (ou appuyé sur une touche) dans la page :
//    le son est « déverrouillé » au premier geste — dans le salon (créer / rejoindre une partie, « Lancer »…), donc avant
//    d'entrer en jeu. Une musique demandée avant ce geste (page rechargée en pleine partie) démarre au premier clic.
//  - Le volume général (étape 179 : réglé au curseur ; 0 = son coupé) est gardé le temps de l'onglet (une nouvelle visite
//    repart avec le son à fond).

const STORE_KEY = 'geecher.sound.volume';
const VOLUME = { music: 0.42, sfx: 0.8, voice: 1 }; // volumes de chaque voie (0 à 1) — étape 211 : la voix off du didacticiel
// Étape 253 : réglages du joueur par famille (roue crantée « Réglages du son ») : musique, voix (didacticiel, armées, alertes)
// et effets sonores, de 0 à 1, multipliés par le volume propre de chaque voie ; gardés d'une visite à l'autre.
const MIX_KEY = 'geecher.sound.mix.v4'; // (étape 260 : nouvelle clé — les nouveaux réglages par défaut s'appliquent à tous une fois ; étape 273 : v4)
const DEFAULT_MIX = { music: 1, voice: 1, sfx: 1 }; // (étape 273 : tout à 100 %, le volume général reste à part) // (étape 255 : voix à 80 % ; étape 260 : musique 80 %, voix 60 % ; étape 261 : voix 40 %)
const mix = readMix();
const mixListeners = new Set();
function readMix() {
  try { const o = JSON.parse(localStorage.getItem(MIX_KEY) ?? 'null'); const m = { ...DEFAULT_MIX }; for (const k of Object.keys(m)) if (Number.isFinite(o?.[k])) m[k] = Math.min(1, Math.max(0, o[k])); return m; } catch { return { ...DEFAULT_MIX }; }
}
const DEFAULT_VOLUME = 0.6; // (étape 235 : 60 % au lancement — 100 % était trop fort)
// Étape 254 : version des fichiers audio — ajoutée à leur adresse (?v=…) pour que le navigateur recharge un son remplacé sous
// le même nom (sinon il peut garder l'ancien en cache, même après Ctrl+F5). À augmenter à chaque livraison de nouveaux sons.
const AUDIO_VERSION = '278';
const bust = (url) => `${url}${url.includes('?') ? '&' : '?'}v=${AUDIO_VERSION}`;
const FADE_S = 1.2; // s : fondu d'entrée et de sortie de la musique

let ctx = null, master = null;
const bus = {};               // 'music' | 'sfx' -> GainNode
let volume = readVolume(); // volume général, 0 à 1 (0 : son coupé)
let lastVolume = volume > 0 ? volume : DEFAULT_VOLUME; // (pour rétablir le son après l'avoir coupé)
const listeners = new Set();
let wanted = null;            // musique demandée : { tracks, index }
let current = null;           // musique en cours : { el, gain, src }
const buffers = new Map();    // effets déjà chargés : url -> Promise<AudioBuffer>

function readVolume() { try { const v = parseFloat(sessionStorage.getItem(STORE_KEY)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME; } catch { return DEFAULT_VOLUME; } }
function writeVolume() { try { sessionStorage.setItem(STORE_KEY, String(volume)); } catch { /* (navigation privée) */ } }

/** Crée le contexte audio (au premier geste de la personne) et relance une musique en attente. */
export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    pauseGain = ctx.createGain(); // (étape 345 : le fondu de la pause, après le volume général)
    pauseGain.gain.value = audioPaused ? 0 : 1;
    master.connect(pauseGain).connect(ctx.destination);
    for (const k of Object.keys(VOLUME)) { bus[k] = ctx.createGain(); bus[k].gain.value = VOLUME[k] * mix[k]; bus[k].connect(master); }
    effectsGate = ctx.createGain(); // (étape 697 : les effets coupés en fondu — la fin de partie de Tourelle shoot)
    effectsGate.gain.value = effectsLevel;
    bus.sfx.disconnect(); bus.sfx.connect(effectsGate).connect(master);
    duckGain = ctx.createGain(); // (étape 689 : la musique baissée — entre les morceaux et la voie de la musique)
    duckGain.gain.value = duckLevel;
    duckGain.connect(bus.music);
  }
  if (audioPaused) return; // (étape 260 : partie en pause : le son attend la reprise)
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (wanted && !current) startTrack();
}

/**
 * Étape 260 : la partie est en pause — tout le son s'arrête (musique, effets, voix) et reprend où il en était à la reprise.
 */
let audioPaused = false, pauseGain = null, pauseTimer = null;
const PAUSE_FADE_S = 0.6; // (étape 345 : la pause fond le son en 0,6 s au lieu de le couper net ; la reprise le refait monter)
export function setAudioPaused(on) {
  on = !!on;
  if (on === audioPaused) return;
  audioPaused = on;
  clearTimeout(pauseTimer);
  const t = ctx?.currentTime ?? 0;
  if (pauseGain) { pauseGain.gain.cancelScheduledValues(t); pauseGain.gain.setValueAtTime(pauseGain.gain.value, t); }
  if (on) {
    if (pauseGain && ctx?.state === 'running') pauseGain.gain.linearRampToValueAtTime(0, t + PAUSE_FADE_S);
    // fondu fini : la musique s'arrête où elle en était, et tout le son est suspendu (il reprendra au même endroit)
    pauseTimer = setTimeout(() => {
      if (!audioPaused) return;
      try { current?.el.pause(); } catch { /* */ }
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    }, ctx?.state === 'running' ? PAUSE_FADE_S * 1000 + 50 : 0);
  } else {
    const up = () => { if (!pauseGain || audioPaused) return; const t2 = ctx.currentTime; pauseGain.gain.cancelScheduledValues(t2); pauseGain.gain.setValueAtTime(pauseGain.gain.value, t2); pauseGain.gain.linearRampToValueAtTime(1, t2 + PAUSE_FADE_S); };
    if (ctx && ctx.state === 'suspended') ctx.resume().then(up).catch(() => {}); else up();
    if (current) current.el.play().catch(() => {});
    else if (wanted && ctx) startTrack();
  }
}

/** À appeler une fois au chargement de la page : le premier clic ou la première touche déverrouille le son. */
export function installAudioUnlock() {
  const once = () => { unlockAudio(); if (ctx && (ctx.state === 'running' || audioPaused)) for (const t of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(t, once, true); };
  for (const t of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(t, once, true);
}

export const isMuted = () => volume <= 0;
export const getVolume = () => volume;
/** Règle le volume général (0 à 1) : musique et effets ensemble ; 0 coupe tout le son. */
export function setVolume(value) {
  volume = Math.min(1, Math.max(0, Number(value) || 0));
  if (volume > 0) lastVolume = volume;
  writeVolume();
  if (master) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(volume, t + 0.08);
  }
  if (volume > 0) unlockAudio(); // (toucher au réglage est un geste : il déverrouille)
  for (const f of listeners) f(volume);
}
/** Coupe (true) ou rétablit (false) TOUT le son (le volume d'avant revient). */
export const setMuted = (value) => setVolume(value ? 0 : lastVolume);
export const toggleMuted = () => setMuted(volume > 0);
/** Prévenu à chaque changement du volume (0 à 1). Renvoie de quoi se désabonner. */
/** Étape 253 : réglages par famille — { music, voice, sfx } (0 à 1). */
export const getMix = () => ({ ...mix });
export const DEFAULT_SOUND_MIX = Object.freeze({ ...DEFAULT_MIX });
/** Règle une famille de sons ('music' | 'voice' | 'sfx'), de 0 à 1 (gardé pour les prochaines visites). */
export function setMix(kind, value) {
  if (!(kind in mix)) return;
  mix[kind] = Math.min(1, Math.max(0, Number(value) || 0));
  try { localStorage.setItem(MIX_KEY, JSON.stringify(mix)); } catch { /* (navigation privée) */ }
  const b = bus[kind];
  if (b && ctx) { const t = ctx.currentTime; b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(VOLUME[kind] * mix[kind], t + 0.08); }
  for (const f of mixListeners) f(getMix());
}
export function onMixChange(f) { mixListeners.add(f); return () => mixListeners.delete(f); }
export function onVolumeChange(f) { listeners.add(f); return () => listeners.delete(f); }
export const onMuteChange = (f) => onVolumeChange((v) => f(v <= 0));

/** Étape 495 : les musiques préchargées — adresse d'origine -> adresse en mémoire (blob:), une fois téléchargées. */
const musicReady = new Map(), musicLoading = new Set();
/** Étape 495 : télécharge ces musiques à l'avance (pendant l'écran de chargement) ; elles seront lues depuis la mémoire. */
export function preloadMusic(urls) {
  for (const u of (Array.isArray(urls) ? urls : [urls]).map(String)) {
    if (musicReady.has(u) || musicLoading.has(u)) continue;
    musicLoading.add(u);
    fetch(bust(u)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
      .then((b) => { musicReady.set(u, URL.createObjectURL(b)); })
      .catch(() => {}) // (absente : elle sera lue en continu, comme avant)
      .finally(() => musicLoading.delete(u));
  }
}

function startTrack() {
  if (!ctx || !wanted || !wanted.tracks.length) return;
  const url = wanted.tracks[wanted.index % wanted.tracks.length];
  const el = new Audio();
  el.src = musicReady.get(url) ?? bust(url); // (étape 495 : préchargée — en mémoire, elle part tout de suite)
  el.preload = 'auto';
  el.loop = wanted.tracks.length === 1; // un seul morceau : en boucle ; plusieurs : l'un après l'autre
  const src = ctx.createMediaElementSource(el);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(gain).connect(duckGain ?? bus.music);
  const me = { el, gain, src };
  current = me;
  el.addEventListener('ended', () => { if (current !== me || !wanted) return; release(me); current = null; wanted.index++; startTrack(); });
  el.addEventListener('error', () => { if (current === me) { release(me); current = null; } }, { once: true }); // fichier absent : silence, sans erreur
  el.play().then(() => {
    if (current !== me) { release(me); return; } // (étape 233 : arrêtée pendant qu'elle démarrait : elle ne repart pas)
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + (wanted?.fadeIn ?? FADE_S));
  }).catch(() => { if (current === me) { release(me); current = null; } }); // (pas encore autorisé : on réessaiera au prochain geste)
}

function release(m) {
  try { m.el.pause(); } catch { /* */ }
  m.el.removeAttribute('src');
  try { m.src.disconnect(); m.gain.disconnect(); } catch { /* */ }
}

/**
 * Joue une musique de fond (une URL ou une liste de morceaux), en boucle, avec un fondu d'entrée. `fade` : fondu de sortie de
 * la musique précédente (s) — étape 259 : plus long d'une phase du cycle à la suivante.
 */
export function playMusic(tracks, { fade = 0.4 } = {}) {
  const list = (Array.isArray(tracks) ? tracks : [tracks]).map(String);
  if (wanted && current && wanted.tracks.join('|') === list.join('|')) return; // (déjà en cours)
  stopMusic(fade);
  wanted = { tracks: list, index: 0, fadeIn: Math.max(FADE_S, fade) };
  if (ctx && ctx.state === 'running') startTrack();
  else unlockAudio(); // (sans geste encore : elle partira au premier clic)
}

/**
 * Étape 689 : baisse (ou remonte) la musique — `level` de 0 à 1 (1 : son volume normal), en `fade` s. Gardé d'un morceau à
 * l'autre ; à remettre à 1 en quittant le jeu.
 */
let duckGain = null, duckLevel = 1;
/** Étape 697 : tous les effets sonores (pas la musique) amenés à `level` (0 à 1) en `fade` s ; à remettre à 1 en quittant le jeu. */
let effectsGate = null, effectsLevel = 1;
export function fadeEffects(level = 1, fade = 1) {
  effectsLevel = Math.min(1, Math.max(0, level));
  if (!effectsGate || !ctx) return;
  const t = ctx.currentTime;
  effectsGate.gain.cancelScheduledValues(t);
  effectsGate.gain.setValueAtTime(effectsGate.gain.value, t);
  if (fade > 0) effectsGate.gain.linearRampToValueAtTime(effectsLevel, t + fade); else effectsGate.gain.setValueAtTime(effectsLevel, t);
}
export function duckMusic(level = 1, fade = 1.5) {
  duckLevel = Math.min(1, Math.max(0, level));
  if (!duckGain || !ctx) return;
  const t = ctx.currentTime;
  duckGain.gain.cancelScheduledValues(t);
  duckGain.gain.setValueAtTime(duckGain.gain.value, t);
  if (fade > 0) duckGain.gain.linearRampToValueAtTime(duckLevel, t + fade); else duckGain.gain.setValueAtTime(duckLevel, t);
}

/** Arrête la musique (fondu de sortie de `fade` s). */
export function stopMusic(fade = FADE_S) {
  wanted = null;
  const m = current;
  current = null;
  if (!m) return;
  if (!ctx) { release(m); return; }
  const t = ctx.currentTime;
  m.gain.gain.cancelScheduledValues(t);
  m.gain.gain.setValueAtTime(m.gain.gain.value, t);
  m.gain.gain.linearRampToValueAtTime(0, t + fade);
  setTimeout(() => release(m), fade * 1000 + 50);
}

function loadSfx(url) {
  if (!buffers.has(url)) buffers.set(url, fetch(bust(url)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => ctx.decodeAudioData(b)).catch(() => null));
  return buffers.get(url);
}
/** Étape 190 : charge d'avance des effets (le premier son part sans délai). Sans contexte audio encore : rien. */
export function preloadSfx(urls) { if (ctx) for (const u of urls) loadSfx(u); }

/**
 * Étape 342 : fenêtre réduite (onglet caché) — la partie continue (elle se joue sur le serveur), mais les bruitages et les voix
 * ne s'accumulent plus pour tous partir d'un coup au retour : coupés tant que la page est cachée, et encore 1,5 s après son
 * retour (le temps que le jeu rattrape ce qui s'est passé). La musique, elle, continue.
 */
let bgMuted = typeof document !== 'undefined' && document.hidden, bgTimer = null;
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  clearTimeout(bgTimer);
  if (document.hidden) bgMuted = true;
  else bgTimer = setTimeout(() => { bgMuted = false; }, 1500);
});

/** Un effet sonore (bruitage) : joué une fois, sur la voie des effets. `volume` : 0 à 1. */
export function playSfx(url, { volume = 1, rate = 1, pan = 0 } = {}) {
  if (!ctx || ctx.state !== 'running' || volume <= 0.005 || bgMuted) return;
  loadSfx(url).then((buffer) => {
    if (!buffer || !ctx) return;
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = volume;
    s.connect(g);
    withPan(g, pan).connect(bus.sfx);
    s.start();
  });
}
/** Étape 235 : un panoramique gauche / droite (-1 à 1), pour les sons localisés dans la scène. */
function withPan(node, pan) {
  if (!pan || !ctx.createStereoPanner) return node;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  return node.connect(p);
}

/**
 * Étape 222 : un effet long qu'on arrête soi-même (la foudre radioactive, le séisme : le son dure tant que l'effet dure).
 * Renvoie { stop(fade) } : le son s'éteint en fondu. `bus` : 'sfx' (effets) ou 'voice' (voix des armées).
 */
export function playSfxHandle(url, { volume = 1, offset = 0, bus: busName = 'sfx', pan = 0, loop = false, fadeIn = 0 } = {}) {
  const h = { src: null, gain: null, panner: null, stopped: false, ended: false,
    /** Étape 236 : volume et panoramique changés en douceur (un son en boucle qui suit la caméra). */
    setVolume(v, pan2 = null) { if (!h.gain || h.stopped || !ctx) return; h.gain.gain.setTargetAtTime(Math.max(0, v), ctx.currentTime, 0.12); if (pan2 !== null && h.panner) h.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan2)), ctx.currentTime, 0.12); }, /** encore en train de jouer (ou de charger) ? */ playing() { return !h.stopped && !h.ended; }, stop(fade = 1.2) {
    h.stopped = true;
    if (!h.src || !ctx) return;
    const t = ctx.currentTime;
    h.gain.gain.cancelScheduledValues(t);
    h.gain.gain.setValueAtTime(h.gain.gain.value, t);
    h.gain.gain.linearRampToValueAtTime(0, t + fade);
    try { h.src.stop(t + fade + 0.05); } catch { /* déjà fini */ }
  } };
  if (!ctx || ctx.state !== 'running' || volume <= 0 || (bgMuted && !loop)) { h.ended = true; return h; }
  loadSfx(url).then((buffer) => {
    if (!buffer || !ctx || h.stopped) { h.ended = true; return; }
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = fadeIn > 0 ? 0 : volume;
    if (fadeIn > 0) g.gain.setTargetAtTime(volume, ctx.currentTime, fadeIn / 3); // (étape 238 : fondu d'entrée)
    s.loop = loop;
    s.connect(g);
    if (loop && ctx.createStereoPanner) { h.panner = ctx.createStereoPanner(); h.panner.pan.value = pan; g.connect(h.panner).connect(bus[busName] ?? bus.sfx); }
    else withPan(g, pan).connect(bus[busName] ?? bus.sfx);
    h.src = s; h.gain = g;
    s.onended = () => { h.ended = true; };
    s.start(0, Math.min(Math.max(0, offset), Math.max(0, buffer.duration - 0.1)));
  });
  return h;
}

/**
 * Étape 211 : une voix off (didacticiel). Une seule à la fois : une nouvelle voix fait s'éteindre la précédente en fondu
 * (même si elle n'avait pas fini) et démarre aussitôt. Sans son déverrouillé : rien.
 */
let voice = null; // { src, gain }
export function stopVoice(fade = 0.35) {
  const v = voice;
  voice = null;
  if (!v || !ctx || !v.gain) return;
  const t = ctx.currentTime;
  v.gain.gain.cancelScheduledValues(t);
  v.gain.gain.setValueAtTime(v.gain.gain.value, t);
  v.gain.gain.linearRampToValueAtTime(0, t + fade);
  try { v.src.stop(t + fade + 0.02); } catch { /* déjà arrêtée */ }
}
export function playVoice(url, { volume = 1, offset = 0 } = {}) {
  stopVoice();
  pausedVoice = null;
  if (!ctx || ctx.state !== 'running') return;
  const me = { url, volume };
  voice = me;
  loadSfx(url).then((buffer) => {
    if (!buffer || !ctx || voice !== me) return; // (une autre voix est déjà passée)
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = volume;
    s.connect(g).connect(bus.voice);
    me.src = s; me.gain = g;
    s.onended = () => { if (voice === me) voice = null; };
    me.startedAt = ctx.currentTime - offset; me.duration = buffer.duration;
    s.start(0, Math.min(offset, Math.max(0, buffer.duration - 0.05)));
  });
}
/** Étape 259 : met la voix en cours en pause (l'annonce d'une phase) ; resumeVoice() la reprend où elle en était. */
let pausedVoice = null;
export function pauseVoice() {
  const v = voice;
  if (!v || !ctx || v.startedAt === undefined) { pausedVoice = null; return; }
  const at = ctx.currentTime - v.startedAt;
  pausedVoice = at < (v.duration ?? 0) - 0.1 ? { url: v.url, volume: v.volume, offset: Math.max(0, at - 0.3) } : null; // (on reprend un peu avant)
  stopVoice(0.25);
}
export function resumeVoice() {
  const p = pausedVoice;
  pausedVoice = null;
  if (p) playVoice(p.url, { volume: p.volume, offset: p.offset });
}
/** Étape 211 : précharge des voix (sans contexte audio encore : rien). */
export const preloadVoices = (urls) => preloadSfx(urls);

/** État de la musique (pour les tests) : { unlocked, playing, time, muted }. */
export function musicState() {
  return { unlocked: !!ctx && ctx.state === 'running', playing: !!current && !current.el.paused, time: current ? current.el.currentTime : 0, track: current ? decodeURIComponent(current.el.src.split('?')[0].split('/').pop()) : null, muted: volume <= 0, volume };
}
