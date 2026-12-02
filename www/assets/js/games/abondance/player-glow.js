// Étape 303 : la COULEUR DU JOUEUR reste lisible de jour comme de nuit. Les matériaux « player.color » (bannières, drapeaux,
// corps des tours, mines, touches des exploitations…) sont légèrement émissifs — ils brillent de leur propre couleur. L'intensité
// suit l'ambiance (day-cycle.js : setPlayerGlow) : à peine en plein jour, plus forte au crépuscule et dans l'Obscurité.

/** L'intensité courante, aussi en uniforme de shader (matériaux à couleur par instance : resources.js). */
export const PLAYER_GLOW = { value: 0.12 };
const mats = new Set();

/** Rend `mat` (MeshLambert / Standard) émissif de sa propre couleur ; l'intensité suit setPlayerGlow. */
export function glowMaterial(mat) {
  if (!mat?.emissive) return mat;
  mat.emissive.copy(mat.color);
  mat.emissiveIntensity = PLAYER_GLOW.value;
  mat.userData.playerGlow = true;
  mats.add(mat);
  mat.addEventListener('dispose', () => mats.delete(mat));
  return mat;
}

/** Remet l'émission d'un matériau enregistré (après un effet qui l'a changée). */
export const restoreGlow = (mat) => { if (mat?.userData.playerGlow) mat.emissive.copy(mat.color); };

export function setPlayerGlow(k) {
  if (Math.abs(k - PLAYER_GLOW.value) < 1e-4) return;
  PLAYER_GLOW.value = k;
  for (const m of mats) m.emissiveIntensity = k;
}

/**
 * L'intensité voulue pour une ambiance : la lumière du ciel et du soleil (hemi + sun), et le voile sombre posé sur la scène
 * (dark, 0 à 1) et le voile orangé (warm) qu'il faut compenser pour que la couleur reste lisible.
 */
export function glowFor(hemi, sunI, dark, warm = 0) {
  const dim = Math.max(0, 1 - (hemi + sunI) / 3.55); // (3.55 : le plein jour)
  return Math.min(1.2, 0.12 + dim * 0.9 + dark * 0.75 + warm * 0.25); // (warm : le voile orangé du crépuscule)
}
