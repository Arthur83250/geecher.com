// Étape 303 : les préférences d'affichage du joueur (dans ce navigateur) — réglées dans les paramètres (roue crantée).
//   onboarding : le didacticiel (étape 497 : false par défaut — à cocher dans les paramètres pour le suivre) ;
//   hpBars     : les jauges de vie au-dessus des éléments, sur la carte (false par défaut) ;
//   zones      : les cercles en pointillés des zones d'influence (étape 566 : true par défaut).

const KEY = 'geecher-prefs';
export const DEFAULT_PREFS = { onboarding: false, hpBars: false, zones: true }; // (étape 497 : le didacticiel désactivé par défaut)
let prefs = { ...DEFAULT_PREFS };
try { prefs = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* navigation privée */ }
const listeners = new Set();

export const getPref = (k) => prefs[k];
export function setPref(k, v) {
  if (prefs[k] === v) return;
  prefs = { ...prefs, [k]: v };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* navigation privée : la préférence vaut pour la session */ }
  for (const f of listeners) f(k, v, prefs);
}
/** f(clé, valeur, toutes) à chaque changement ; renvoie de quoi se désabonner. */
export function onPrefChange(f) { listeners.add(f); return () => listeners.delete(f); }
