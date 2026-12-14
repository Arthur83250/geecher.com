// En-tête des sections de la barre du bas de l'écran (« Ressources », « Améliorations », « Unité / bâtiment », « Production ») : le titre.
// Étape 503 : plus de flèche pour plier ou déplier — la barre du bas ne se réduit plus (avant : étape 93, état gardé dans le navigateur).

/** Crée l'en-tête (le titre) de `panel`. (`body`, `key` : gardés pour les appels existants — plus utilisés.) */
export function panelHeader(panel, title, body, key) { // eslint-disable-line no-unused-vars
  const head = document.createElement('div');
  head.className = 'dn-panel-head';
  const h = document.createElement('h3');
  h.className = 'dn-panel-title';
  h.textContent = title;
  head.append(h);
  return head;
}
