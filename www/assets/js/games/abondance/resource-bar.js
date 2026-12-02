// Barre des ressources du joueur, à droite de l'écran : ouvriers (dès le début), puis bois (dès la première forêt exploitée).
// D'autres lignes s'ajouteront avec les paliers suivants (charbon, pétrole, uranium, cristaux).

export const SVG = { // icônes des ressources (aussi pour le panneau « Commerce »)
  oil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.6 5 6 8.6 6 11.6a6 6 0 01-12 0c0-3 2.4-6.6 6-11.6z" fill="currentColor"/><path d="M9.2 14.5a2.9 2.9 0 002.8 2.8" fill="none" stroke="rgba(20,19,23,.5)" stroke-width="1.3" stroke-linecap="round"/></svg>',
  coal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15l3-6 5-2 5 3 3 6-4 4H8z" fill="currentColor"/><path d="M7 9l5 3 5-2M12 12v7" fill="none" stroke="rgba(20,19,23,.5)" stroke-width="1.2"/></svg>',
  workers: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.6" fill="currentColor"/><path d="M4.5 21c.4-4.6 3.5-7.2 7.5-7.2s7.1 2.6 7.5 7.2z" fill="currentColor"/></svg>',
  gold: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="currentColor"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="rgba(20,19,23,.5)" stroke-width="1.5"/><path d="M12 8.3v7.4M9.8 10.2h3.4a1.2 1.2 0 010 2.4H10.8a1.2 1.2 0 000 2.4h3.4" fill="none" stroke="rgba(20,19,23,.55)" stroke-width="1.3" stroke-linecap="round"/></svg>',
  wood: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="8" width="19" height="9.5" rx="4.7" fill="currentColor"/><circle cx="18" cy="12.75" r="3.1" fill="none" stroke="rgba(20,19,23,.55)" stroke-width="1.4"/><circle cx="18" cy="12.75" r="1" fill="rgba(20,19,23,.55)"/></svg>',
};

SVG.uranium = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="currentColor"/><path d="M12 12 8 5.2a8 8 0 018 0zM12 12l7.9-.1a8 8 0 01-4 6.9zM12 12l-3.9 6.8a8 8 0 01-4-6.9z" fill="rgba(20,19,23,.6)"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>';
SVG.crystal = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8 16.6 9 12 22.2 7.4 9z" fill="currentColor"/><path d="M5.2 8.6 7.6 13 6 19.4 2.6 12.6zM18.8 8.6 21.4 12.6 18 19.4 16.4 13z" fill="currentColor" opacity=".75"/><path d="M12 1.8V22.2M7.4 9h9.2" fill="none" stroke="rgba(20,19,23,.45)" stroke-width="1.1"/></svg>'; // (étape 264)

export const ROWS = [
  { id: 'workers', label: 'Ouvriers', color: '#ffd84d' },
  { id: 'gold', label: 'Or', color: '#ffc928' },
  { id: 'wood', label: 'Bois', color: '#d9a15a' },
  { id: 'coal', label: 'Charbon', color: '#a9adb8' },
  { id: 'oil', label: 'Pétrole', color: '#7c6cff' },
  { id: 'uranium', label: 'Uranium', color: '#8cff32' },
  { id: 'crystal', label: 'Cristaux', color: '#c9a2ff' }, // (étape 264 : cristaux luminescents — dans le panneau « Commerce »)
];

export function createResourceBar() {
  const element = document.createElement('div');
  element.className = 'res-bar';
  element.hidden = true;

  const rows = {};
  for (const r of ROWS) {
    const row = document.createElement('div');
    row.className = 'res-row';
    row.style.setProperty('--res', r.color);
    row.hidden = r.id !== 'workers' && r.id !== 'gold';
    const icon = document.createElement('span');
    icon.className = 'res-icon';
    icon.innerHTML = SVG[r.id]; // contenu fixe défini ici, jamais venu du réseau
    const label = document.createElement('span');
    label.className = 'res-label';
    label.textContent = r.label;
    const value = document.createElement('b');
    value.className = 'res-value';
    value.textContent = '0';
    row.append(icon, label, value);
    element.append(row);
    rows[r.id] = { row, value, last: null };
  }

  return {
    element,
    show(visible) { element.hidden = !visible; },
    /** La ligne d'une valeur (« workers », « gold ») : étape 149, le bouton « + » des ouvriers s'y ajoute. */
    rowOf(id) { return rows[id]?.row ?? null; },

    /** Met à jour les valeurs ; une ligne n'apparaît que si sa valeur est fournie. */
    update(values) {
      for (const r of ROWS) {
        const v = values[r.id];
        const entry = rows[r.id];
        if (v === undefined || v === null) continue;
        if (entry.row.hidden) {
          entry.row.hidden = false;
          entry.row.classList.add('is-new');
        }
        if (entry.last !== v) {
          entry.value.textContent = String(v);
          if (entry.last !== null) { // petit "bump" quand la valeur change
            entry.value.classList.remove('bump');
            void entry.value.offsetWidth;
            entry.value.classList.add('bump');
          }
          entry.last = v;
        }
      }
    },
  };
}
