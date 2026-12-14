// Brouillard de guerre (étape 82), côté serveur : chaque joueur ne reçoit que ce qu'il voit.
// - Ses propres éléments : toujours, en entier.
// - Les armées ennemies : seulement quand elles sont dans sa vision (zones.visionCircles).
// - Les bâtiments ennemis (centres, exploitations, tours) : tels qu'il les a vus la DERNIÈRE fois (mémoire par joueur), mis à
//   jour quand il les revoit ; un bâtiment détruit hors de sa vue ne disparaît que quand il revient voir l'endroit.
// - Missiles nucléaires et zones irradiées : pour tous. Joueur éliminé, partie finie (ou FOG = false) : il voit tout.
import * as zones from '../biomes/abondance/zones.js';

const MARGIN = 4; // m : un élément est vu dès que son bord (≈ 4 m) entre dans la vision
const grid = zones.fogGrid();
const PRIVATE = ['stock', 'rates', 'workers', 'eyeUntil', 'eyeReadyAt']; // l'économie des adversaires reste secrète (étape 496 : et l'œil de Néoptis — personne ne sait qu'il est épié)
/** Étape 496 : l'Œil de la nuit de Néoptis est-il ouvert pour `pid` (toute la carte, ennemis compris) ? */
const eyeOpen = (game, pid, now) => (game.economy?.[pid]?.eyeUntil ?? 0) > now;

const fogOff = (game, pid) => !zones.FOG || !!game.noFog || !!game.over || game.eliminated.includes(pid) || !game.zones[pid];

/** Étape 180 : le joueur et ses alliés encore en lice (même équipe). */
function allyIds(game, pid) {
  return Object.keys(game.zones ?? {}).filter((id) => zones.allied(game, id, pid) && (id === pid || !game.eliminated.includes(id)));
}

function memoryOf(game, pid) {
  game.fog ??= {};
  return (game.fog[pid] ??= { explored: new Uint8Array(grid.nx * grid.nz), centers: {}, exploits: {}, towers: {}, version: 0, sig: null });
}

/** Position (x, z) et propriétaire d'un bâtiment par sa clé ('center:id', 'exploit:i', 'tower:id', 'army:id'), ou null. */
function keyInfo(game, key, now) {
  const [kind, ref] = key.split(':');
  if (kind === 'center') { const c = game.zones[ref]; return c ? { x: c[0], z: c[1], owner: ref } : null; }
  if (kind === 'exploit') { const r = game.resources[Number(ref)]; return r ? { x: r[1], z: r[2], owner: game.exploited[ref] } : null; }
  if (kind === 'tower') { const t = (game.towers ?? []).find((q) => q.id === Number(ref)); return t ? { x: t.x, z: t.z, owner: t.owner } : null; }
  if (kind === 'army') { const a = game.armies.find((q) => q.id === Number(ref)); if (!a) return null; const p = zones.armyPosAt(a, now); return { x: p.x, z: p.z, owner: a.owner }; }
  return null;
}

// (étape 144 : comparaison légère, sans JSON — un niveau d'objets imbriqués suffit : { tower: {…}, hp, antinuke })
const same = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const x = a[k], y = b[k];
    if (x === y) continue;
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const kx = Object.keys(x);
      if (kx.length !== Object.keys(y).length || kx.some((q) => x[q] !== y[q])) return false;
    } else return false;
  }
  return true;
};

/**
 * Ce que le joueur `pid` sait de la partie maintenant (met aussi à jour sa mémoire et sa carte explorée) :
 * { zones, economy, armies, towers, exploited, hp, antinukes, sabotaged, repairs, fog, sig }.
 */
/**
 * Étape 170 : réserves entamées des ressources { indice: [restant, heure, débit par seconde] } (restant à l'heure donnée) —
 * celles qui sont libres ou à soi (pas celles des adversaires) ; et les ressources épuisées (pour tous : elles ont disparu).
 */
function reservesFor(game, pid, all) {
  const out = {};
  (game.reserves ?? []).forEach((r, i) => {
    if (!r || (r.left >= zones.NODE_RESERVE && !r.rate)) return;
    const o = game.exploited[i];
    if (all || o === undefined || o === pid) out[i] = [r.left, r.at, r.rate];
  });
  return out;
}

/** Étape 285 : ses alliances en cours ({ idAllié: fin }), ses demandes d'alliance (reçues et envoyées) et les attentes avant de se reproposer. */
function alliancesFor(game, pid) {
  const alliances = {}, cooldowns = {};
  for (const al of Object.values(game.alliances ?? {})) if (al.a === pid || al.b === pid) alliances[al.a === pid ? al.b : al.a] = al.until;
  for (const [key, until] of Object.entries(game.allyCooldown ?? {})) { const [a, b] = key.split('|'); if (a === pid || b === pid) cooldowns[a === pid ? b : a] = until; }
  const allyRequests = (game.allyRequests ?? []).filter((r) => r.from === pid || r.to === pid).map(({ from, to, until }) => ({ from, to, until }));
  return { alliances, allyRequests, allyCooldowns: cooldowns };
}

/** Étape 381 : les exploitations en cours de détournement { indice: [par, début, fin, armée] } — le minuteur, visible de tous. */
function capturesFor(game) {
  const out = {};
  for (const [i, c] of Object.entries(game.pillaged ?? {})) out[i] = [c.by, c.since, c.until, c.army]; // (étape 383 : + l'armée — les pièces d'or vont jusqu'à elle)
  return out;
}

function viewFor(game, pid, now) {
  const base = { shields: game.shields ?? {}, // (étape 449 : les boucliers de Valérion — visibles de tous, sur leur cible)
    blazes: (game.blazes ?? []).map(({ owner, x, z, r, from, until }) => ({ owner, x, z, r, from, until })), // (étape 489 : les brasiers de Kleomène — le navigateur n'en montre que la part visible)
    nukes: (game.nukes ?? []).map(({ last, ...n }) => n), // (étape 221 : sans l'heure du dernier pas de dégâts)
    irradiated: game.irradiated ?? [], eliminated: game.eliminated, depleted: game.depleted ?? [], exhausted: game.exhausted ?? {}, boulders: game.boulders ?? {}, rocks: game.rocks ?? {}, decor: game.decor ?? {}, reserves: reservesFor(game, pid, fogOff(game, pid)), relics: game.relics ?? [], captures: capturesFor(game), fallen: Object.keys(game.fallen ?? {}).filter((id) => !game.eliminated.includes(id)), ...alliancesFor(game, pid) }; // (étape 279 : les objets de la nuit, visibles de tous ; étape 285 : ses alliances)
  if (fogOff(game, pid)) {
    return { ...base, fog: false, zones: game.zones, economy: game.economy, armies: game.armies, towers: game.towers ?? [], exploited: game.exploited,
      hp: game.hp, antinukes: game.antinukes ?? {}, sabotaged: game.sabotaged ?? {}, repairs: game.repairs ?? {}, sig: 'all' };
  }
  const mem = memoryOf(game, pid);
  // Étape 180 : on voit ce que voient ses alliés (même équipe) : leurs cercles de vision s'ajoutent aux siens
  const fixed = [], moving = [];
  for (const id of allyIds(game, pid)) {
    const c = zones.visionCircles(game, id, now);
    // (les cercles des armées sont en dernier dans la liste de chacun)
    const nA = game.armies.reduce((n, a) => n + (a.owner === id ? 1 : 0), 0);
    fixed.push(...c.slice(0, c.length - nA));
    moving.push(...c.slice(c.length - nA));
  }
  const circles = [...fixed, ...moving];
  // Carte explorée (étape 144) : les cercles fixes (centre, tours, exploitations) ne sont marqués que s'ils ont changé ;
  // ceux des armées à chaque fois
  const fixedSig = fixed.map((c) => `${c[0]},${c[1]},${Math.round(c[2])}`).join(';');
  if (mem.fixedSig !== fixedSig) { mem.fixedSig = fixedSig; zones.markExplored(mem.explored, grid, fixed); }
  if (moving.length) zones.markExplored(mem.explored, grid, moving);
  const eye = eyeOpen(game, pid, now); // (étape 496 : l'œil de Néoptis — il voit tout ; sa mémoire de la carte se met à jour)
  const sees = (x, z, m = MARGIN) => eye || zones.seenBy(circles, x, z, m);
  const hp = game.hp ?? { centers: {}, exploits: {}, towers: {} };
  const anti = game.antinukes ?? {};
  const remember = (table, key, value) => { if (!same(table[key], value)) { table[key] = value; mem.version++; } };
  const forget = (table, key) => { if (key in table) { delete table[key]; mem.version++; } };

  // Mémoire : ce qui est vu est mis à jour ; ce qui a disparu là où il regarde est oublié ; les joueurs éliminés sont oubliés
  for (const [id, c] of Object.entries(game.zones)) {
    if (id === pid) continue;
    if (game.eliminated.includes(id) || game.fallen?.[id]) { forget(mem.centers, id); continue; } // (étape 448 : un centre tombé est oublié — reconstruit ailleurs, il faudra le revoir)
    if (!sees(c[0], c[1], 6)) continue;
    const e = game.economy[id];
    const r = e?.zone ? Math.round(zones.zoneRadiusAt(e.zone, now) * 1000) / 1000 : zones.ZONE_BASE_RADIUS;
    remember(mem.centers, id, { x: c[0], z: c[1], ccLevel: e?.ccLevel ?? 1, radius: r, hp: hp.centers?.[id], antinuke: anti[`center:${id}`] });
  }
  for (const id of Object.keys(mem.centers)) if (!game.zones[id] || game.eliminated.includes(id)) forget(mem.centers, id);
  for (const [index, owner] of Object.entries(game.exploited)) {
    if (owner === pid) continue;
    const r = game.resources[index];
    if (!r || !sees(r[1], r[2])) continue;
    // (étape 151 : une ressource seulement réservée — ouvriers en route, pas de PV — n'est pas encore une exploitation visible)
    if (hp.exploits?.[index] === undefined) forget(mem.exploits, index);
    else remember(mem.exploits, index, { owner, hp: hp.exploits[index] });
  }
  for (const [index, m] of Object.entries(mem.exploits)) {
    const r = game.resources[index];
    const gone = game.exploited[index] !== m.owner;
    if (game.eliminated.includes(m.owner) || (gone && (!r || sees(r[1], r[2])))) forget(mem.exploits, index);
  }
  for (const t of game.towers ?? []) {
    if (t.owner === pid || t.awaiting || !sees(t.x, t.z)) continue; // (étape 146 : une tour encore sans chantier — ouvriers en route — reste invisible)
    remember(mem.towers, t.id, { tower: { ...t }, hp: hp.towers?.[t.id], antinuke: anti[`tower:${t.id}`] });
  }
  for (const [id, m] of Object.entries(mem.towers)) {
    const live = (game.towers ?? []).find((q) => q.id === Number(id));
    if (game.eliminated.includes(m.tower.owner)) { forget(mem.towers, id); continue; }
    if (!live && sees(m.tower.x, m.tower.z)) forget(mem.towers, id); // détruite (ou déplacée) : on le voit en revenant
    else if (live && (live.x !== m.tower.x || live.z !== m.tower.z) && sees(m.tower.x, m.tower.z)) forget(mem.towers, id);
  }

  // Ce qu'on envoie
  const zonesOut = { [pid]: game.zones[pid] };
  for (const [id, c] of Object.entries(mem.centers)) zonesOut[id] = [c.x, c.z];
  const economy = {};
  for (const [id, e] of Object.entries(game.economy)) {
    if (id === pid) { economy[id] = e; continue; }
    const pub = Object.fromEntries(Object.entries(e).filter(([k]) => !PRIVATE.includes(k)));
    const c = mem.centers[id];
    pub.ccLevel = c?.ccLevel ?? 1; // le niveau et la zone de son centre : tels qu'on les a vus
    const r = c?.radius ?? zones.ZONE_BASE_RADIUS;
    pub.zone = { radius: r, at: 0, from: r, target: null, index: null }; // (zone figée : son heure ne sert à rien)
    pub.at = 0; // étape 114 : pas les heures internes d'un adversaire (elles changeraient l'état envoyé sans rien montrer de neuf)
    economy[id] = pub;
  }
  // Étape 279 : aussi les armées marquées (pour Séléna), celles que la garde de Thibalde révèle, et la sienne prise par la folie
  const markSeer = !!zones.heroPerk(game, pid, 'relicMark');
  const armies = game.armies.filter((a) => {
    if (a.owner === pid || a.mad?.owner === pid || a.guardBy === pid || (a.marked && markSeer)) return true;
    if (!eye && zones.hiddenFrom(game, a, pid, now)) return false; // (étape 480 : invisible — Akhenor —, sauf détectée ; étape 496 : l'œil de Néoptis les voit)
    const p = zones.armyPosAt(a, now); return sees(p.x, p.z);
  });
  const exploited = {};
  const hpOut = { centers: {}, exploits: {}, towers: {} };
  if (hp.centers?.[pid] !== undefined) hpOut.centers[pid] = hp.centers[pid];
  for (const [id, c] of Object.entries(mem.centers)) if (c.hp !== undefined) hpOut.centers[id] = c.hp;
  for (const [index, owner] of Object.entries(game.exploited)) if (owner === pid) { exploited[index] = owner; hpOut.exploits[index] = hp.exploits?.[index]; }
  for (const [index, m] of Object.entries(mem.exploits)) { exploited[index] = m.owner; hpOut.exploits[index] = m.hp; }
  const towers = (game.towers ?? []).filter((t) => t.owner === pid);
  for (const t of towers) hpOut.towers[t.id] = hp.towers?.[t.id];
  for (const m of Object.values(mem.towers)) { towers.push(m.tower); hpOut.towers[m.tower.id] = m.hp; }
  const antinukes = {};
  for (const [key, n] of Object.entries(anti)) if (keyInfo(game, key, now)?.owner === pid) antinukes[key] = n;
  for (const [id, c] of Object.entries(mem.centers)) if (c.antinuke) antinukes[`center:${id}`] = c.antinuke;
  for (const m of Object.values(mem.towers)) if (m.antinuke) antinukes[`tower:${m.tower.id}`] = m.antinuke;
  const sabotaged = {};
  for (const [index, sb] of Object.entries(game.sabotaged ?? {})) {
    const r = game.resources[index];
    if (sb.owner === pid || sb.by === pid || (r && sees(r[1], r[2]))) sabotaged[index] = sb;
  }
  const repairs = {};
  for (const [key, rep] of Object.entries(game.repairs ?? {})) {
    const info = rep.owner === pid ? null : keyInfo(game, key, now);
    if (rep.owner === pid || (info && sees(info.x, info.z))) repairs[key] = rep;
  }
  const sig = `${mem.version}|${armies.filter((a) => a.owner !== pid).map((a) => a.id).join(',')}|${Object.keys(sabotaged).join(',')}|${Object.keys(repairs).join(',')}`;
  return { ...base, fog: !eye, zones: zonesOut, economy, armies, towers, exploited, hp: hpOut, antinukes, sabotaged, repairs, sig: eye ? `eye|${sig}` : sig }; // (étape 496 : l'œil ouvert — pas de brouillard chez lui)
}

/** Les explosions et pertes que `pid` peut voir : les siennes, son butin, celles dans sa vision, les missiles nucléaires. */
function eventsFor(game, pid, events, now) {
  if (fogOff(game, pid)) return events;
  const circles = allyIds(game, pid).flatMap((id) => zones.visionCircles(game, id, now));
  return events.filter((ev) => zones.allied(game, ev.owner, pid) || (ev.loot ?? []).some((l) => l.to === pid) || ev.kind === 'nuke' || ev.kind === 'nuke_intercepted'
    || (Number.isFinite(ev.x) && zones.seenBy(circles, ev.x, ev.z, MARGIN + 4)));
}

/** Carte explorée du joueur, en base64 (1 bit par case, ligne par ligne) : pour une reconnexion. */
function exploredOf(game, pid) {
  const bits = game.fog?.[pid]?.explored;
  if (!bits) return null;
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  for (let k = 0; k < bits.length; k++) if (bits[k]) bytes[k >> 3] |= 1 << (k & 7);
  let bin = ''; // (étape 650 : sans Buffer — aussi dans le navigateur)
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return { ...grid, bits: btoa(bin) };
}

export { viewFor, eventsFor, exploredOf, fogOff, grid };
