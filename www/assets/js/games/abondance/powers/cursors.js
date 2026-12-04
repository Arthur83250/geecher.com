// Étape 602 : les CURSEURS des pouvoirs des Dieux-rois (avant, dans game.js) — chacun : une image SVG et son point actif.

const svgCursor = (svg, x, y) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, crosshair`;

/** Étape 449 : le bouclier de Livion (Valérion) — un écu bleu. */
export const SHIELD_CURSOR = svgCursor('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><path d="M20 3 6 8.5v9.8c0 8.3 5.8 15 14 18.7 8.2-3.7 14-10.4 14-18.7V8.5z" fill="#4aa8ff" fill-opacity=".55" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/><path d="M20 9v22.5" stroke="#ffffff" stroke-width="2" stroke-opacity=".8"/><path d="M11 15h18" stroke="#ffffff" stroke-width="2" stroke-opacity=".8"/></svg>', 20, 20);
/** Étape 474 : l'éclair de Childéric — un éclair bleu. */
export const STORM_CURSOR = svgCursor('<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 48 48"><path d="M29 2 L9 27 H22 L15 46 L40 18 H26 L33 2 Z" fill="#7fd6ff" stroke="#0b2a4a" stroke-width="2.5" stroke-linejoin="round"/></svg>', 14, 42);
/** Étape 522 : détourner une exploitation (les pilleurs) — une pièce d'or. */
export const PILLAGE_CURSOR = svgCursor('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#f5c542" stroke="#7a5200" stroke-width="2.5"/><circle cx="20" cy="20" r="11" fill="none" stroke="#b8860b" stroke-width="2"/><path d="M20 12v16M16 15.5h6a2.8 2.8 0 0 1 0 5.5h-4a2.8 2.8 0 0 0 0 5.5h6" fill="none" stroke="#7a5200" stroke-width="2.2" stroke-linecap="round"/></svg>', 20, 20);
/** Étape 480 : l'invisibilité d'Akhenor — un œil barré violet. */
export const INVIS_CURSOR = svgCursor('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><path d="M4 20c4-7 9.5-10.5 16-10.5S32 13 36 20c-4 7-9.5 10.5-16 10.5S8 27 4 20z" fill="#8a5cff" fill-opacity=".55" stroke="#fff" stroke-width="2.4"/><circle cx="20" cy="20" r="4.5" fill="#fff"/><path d="M7 33 33 7" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>', 20, 20);
/** Étape 489 : la déflagration de Kleomène — une flamme orange. */
export const BLAZE_CURSOR = svgCursor('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="44" viewBox="0 0 40 44"><path d="M20 2c2 7 10 11 10 22a10 10 0 0 1-20 0c0-6 3-9 5-12 0 4 2 6 4 6-2-6 0-11 1-16z" fill="#ff7a1a" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M20 22c1 3 5 5 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill="#ffe07a"/></svg>', 20, 40);
