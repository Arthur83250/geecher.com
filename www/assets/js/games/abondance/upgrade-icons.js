// Étape 545 : un SYMBOLE par amélioration (SVG fixes, sans texte venant du réseau) — affiché dans son bouton, au-dessus de son nom.
// On commence par le niveau 1 du centre : « Renforcer les exploitations » (un bouclier), « Vitesse des armées » (une chaussure qui file).

const svg = (body) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${body}</svg>`;

export const UPGRADE_ICONS = {
  // un bouclier, une bande centrale
  reinforce: svg('<path d="M12 2.6l7.4 2.9v5.7c0 4.7-3.1 8.6-7.4 10.2-4.3-1.6-7.4-5.5-7.4-10.2V5.5z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 5.4v13.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M7.6 9.6h8.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'),
  // une chaussure, des traits de vitesse derrière elle
  armySpeed: svg('<path d="M9.2 7.2h3.4l.9 3.4 3.6 1.5c2 .8 3.4 2.2 3.6 4.1v1.6H8.5c-.9 0-1.6-.7-1.6-1.6V9.5c0-1.3 1-2.3 2.3-2.3z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M6.9 15.3h13.8" stroke="currentColor" stroke-width="1.4"/><path d="M11.4 10.6l1.4-.4M12 12.3l1.6-.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M1.5 9.5h3.6M.8 12.6h4.3M2 15.7h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
};
