// Étape 604 : l'état envoyé par le serveur, ramené à l'HORLOGE LOCALE (avant : mêlé à son application, dans game.js). Les heures
// du serveur (arrivées, fins de chantier, recharges, brûlures…) moins `offset` (l'écart entre son horloge et la mienne) : toutes
// sont ici — une heure oubliée ne se verrait qu'avec un joueur dont l'horloge est décalée.
// Fonction pure : elle ne touche à rien, elle renvoie des copies.

const shift = (obj, offset) => Object.fromEntries(Object.entries(obj ?? {}).map(([id, u]) => [id, u - offset]));

/**
 * msg : le message d'économie du serveur ; offset (ms) : heure du serveur - heure locale.
 * Renvoie { blazes, alliances (ou null : inchangées), cycleFrom (ou null), reserves, builds, armies, sabotaged, captures, nukes,
 * towers, economy } — en heures locales. (null / absent : comme le message, voir game.js — setEconomy.)
 */
export function toLocal(msg, offset = 0) {
  const { blazes, alliances = null, allyRequests, allyCooldowns, cycleFrom = null, reserves, builds, armies, sabotaged, captures, nukes, towers, economy } = msg;
  return {
    // (étape 489 : les brasiers ; étape 492 : id — l'heure du SERVEUR, stable)
    blazes: (blazes ?? []).map((b) => ({ ...b, id: `${b.owner}:${b.from}`, from: b.from - offset, until: b.until - offset })),
    // (étape 285 : mes alliances, mes demandes d'alliance, les délais avant d'en redemander)
    alliances: alliances ? { until: shift(alliances, offset), requests: (allyRequests ?? []).map((r) => ({ ...r, until: r.until - offset })), cooldowns: shift(allyCooldowns, offset) } : null,
    cycleFrom: cycleFrom !== null ? cycleFrom - offset : null, // (étape 258 : le cycle du temps)
    // (étape 170 : les réserves des ressources — [restant, heure, débit])
    reserves: Object.fromEntries(Object.entries(reserves ?? {}).map(([i, [left, at, rate]]) => [i, { left, at: at - offset, rate }])),
    builds: (builds ?? []).map((b) => ({ ...b, from: b.from - offset, until: b.until - offset, ...(b.start !== undefined ? { start: b.start - offset } : {}) })),
    armies: (armies ?? []).map((a) => ({ ...a, at: (a.at ?? 0) - offset,
      ...(a.arriveAt && { arriveAt: a.arriveAt - offset }), // (convoi d'ouvriers : heure d'arrivée, étape 144)
      ...(a.buryUntil && { buryUntil: a.buryUntil - offset, buryFrom: (a.buryFrom ?? a.buryUntil) - offset }), // (étape 236)
      ...(a.quakeUntil && { quakeUntil: a.quakeUntil - offset }), ...(a.quakeReadyAt && { quakeReadyAt: a.quakeReadyAt - offset }),
      ...(a.sabotageReadyAt && { sabotageReadyAt: a.sabotageReadyAt - offset }), ...(a.burnUntil && { burnUntil: a.burnUntil - offset }) })), // (étape 489 : la brûlure)
    sabotaged: Object.fromEntries(Object.entries(sabotaged ?? {}).map(([i, sb]) => [i, sb.until - offset])),
    // (étape 381 ; étape 383 : + l'armée)
    captures: Object.fromEntries(Object.entries(captures ?? {}).map(([i, [by, since, until, army]]) => [i, [by, since - offset, until - offset, army]])),
    nukes: (nukes ?? []).map((n) => ({ ...n, at: n.at - offset, ...(n.until && { until: n.until - offset }) })),
    // (étape 162 : une caserne en marche garde son point de départ)
    towers: (towers ?? []).map((t) => ({ ...t, ...(t.buildUntil && { buildUntil: t.buildUntil - offset }), ...(t.path && { at: t.at - offset, ax: t.x, az: t.z }) })),
    // (étapes 449, 474, 480, 489, 496 : les recharges des pouvoirs des Dieux-rois ; l'œil de Néoptis)
    economy: Object.fromEntries(Object.entries(economy ?? {}).map(([id, e]) => [id, { ...e, atLocal: e.at - offset, zone: { ...e.zone, at: e.zone.at - offset },
      ...(e.shieldReadyAt && { shieldReadyLocal: e.shieldReadyAt - offset }), ...(e.stormReadyAt && { stormReadyLocal: e.stormReadyAt - offset }),
      ...(e.invisReadyAt && { invisReadyLocal: e.invisReadyAt - offset }), ...(e.blazeReadyAt && { blazeReadyLocal: e.blazeReadyAt - offset }),
      ...(e.eyeReadyAt && { eyeReadyLocal: e.eyeReadyAt - offset }), ...(e.eyeUntil && { eyeUntilLocal: e.eyeUntil - offset }) }])),
  };
}
