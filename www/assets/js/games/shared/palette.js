// Couleur d'un joueur selon son point de départ (1 à 6) : stable pour toute la partie.
// (Abondance : jusqu'à 6 joueurs ; étape 385 : 12 couleurs au choix dans le salon — les 6 premières, puis 6 de plus)
export const PLAYER_COLORS = ['#ff5a5a', '#4da3ff', '#ffd84d', '#5cff9d', '#c27bff', '#ff9a3d',
  '#ff6ec7', '#35e0ee', '#b5f23d', '#7c7fff', '#c98d52', '#e4e7ef']; // rose, cyan, citron vert, indigo, bronze, argent
export const colorFor = (spawn) => PLAYER_COLORS[((spawn || 1) - 1) % PLAYER_COLORS.length];
