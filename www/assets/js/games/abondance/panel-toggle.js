// En-tête des panneaux du bas de l'écran (« Commerce », « Améliorations ») : le titre, et à droite une flèche pour plier ou
// déplier le panneau (étape 93), afin de libérer de la place pour le jeu. L'état est gardé dans le navigateur.

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, v) { try { localStorage.setItem(key, v); } catch { /* navigation privée : tant pis */ } },
};
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Crée l'en-tête (titre + flèche) de `panel` ; `body` : ce qui disparaît quand le panneau est plié. */
export function panelHeader(panel, title, body, key) {
  const head = document.createElement('div');
  head.className = 'dn-panel-head';
  const h = document.createElement('h3');
  h.className = 'dn-panel-title';
  h.textContent = title;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dn-panel-toggle';
  btn.innerHTML = CHEVRON; // icône fixe définie ici
  head.append(h, btn);
  const apply = (collapsed) => {
    panel.classList.toggle('is-collapsed', collapsed);
    for (const b of [].concat(body)) b.classList.toggle('dn-folded', collapsed);
    btn.title = collapsed ? `Déplier « ${title} »` : `Plier « ${title} »`;
    btn.setAttribute('aria-expanded', String(!collapsed));
  };
  apply(store.get(`dn-panel-${key}`) === '1');
  btn.addEventListener('click', () => {
    const collapsed = !panel.classList.contains('is-collapsed');
    apply(collapsed);
    store.set(`dn-panel-${key}`, collapsed ? '1' : '0');
  });
  return head;
}
