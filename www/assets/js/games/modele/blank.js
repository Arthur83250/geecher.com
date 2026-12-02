// "Modèle vierge" : même interface que le Labyrinthe (liste des joueurs à droite, compte à rebours,
// boutons du salon) mais sans 3D ni déplacement : une simple page blanche.

import { createRosterPanel } from '../shared/roster-panel.js';

export async function createGame({ container }) {
  const rosterPanel = createRosterPanel();
  const side = document.createElement('div');
  side.className = 'game-side';
  side.append(rosterPanel.element);

  const overlay = document.createElement('div');
  overlay.className = 'game-overlay';
  const title = document.createElement('p');
  title.className = 'game-overlay-title';
  const hint = document.createElement('p');
  hint.className = 'game-overlay-hint';
  overlay.append(title, hint);

  container.replaceChildren(overlay, side);

  let started = false;
  title.textContent = 'Préparation…';

  return {
    setCountdown(seconds) {
      if (started) return;
      title.textContent = `Départ dans ${seconds}…`;
    },
    begin() {
      started = true;
      title.textContent = '';
      hint.textContent = 'Partie en cours';
      overlay.classList.add('quiet');
    },
    setPlayers({ players, me, hostId, spawns = {} }) {
      const list = players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, spawn: spawns[p.id] ?? 1 }));
      rosterPanel.update({ list, me, hostId });
    },
    setProgress() {},
    onEvent() {},
    applySnapshot() {},
    dispose() { container.replaceChildren(); },
  };
}
