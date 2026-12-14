// Étape 601 (sorti de game.js) : la FIN DE PARTIE à l'écran — le badge « Mode spectateur », le grand « VOUS AVEZ PERDU »
// (il s'efface au bout de 6 s, le badge reste), et l'encadré final (gagné ou perdu, le compte à rebours du retour au salon,
// « Terminer »). L'état de la partie (terminée ou non) reste dans game.js.

/** `onClose()` : « Terminer ». Renvoie { spectator, lost, final, eliminated(), over(o, won, spectating), tick(closeAtLocal, nowMs) }. */
export function createEndScreens({ onClose = () => {} } = {}) {
  const spectator = document.createElement('div');
  spectator.className = 'spectator-badge';
  spectator.textContent = 'Mode spectateur';
  spectator.hidden = true;
  const lost = document.createElement('div');
  lost.className = 'end-box end-box-lost';
  lost.textContent = 'VOUS AVEZ PERDU';
  lost.hidden = true;
  const final = document.createElement('div');
  final.className = 'end-box end-box-final';
  final.hidden = true;
  const text = document.createElement('p');
  const count = document.createElement('small');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Terminer';
  btn.addEventListener('click', () => { btn.disabled = true; onClose(); });
  final.append(text, count, btn);
  let lostTimer = 0;
  return {
    spectator, lost, final,
    /** Je viens d'être éliminé : le badge spectateur, et le grand encadré qui s'efface au bout de 6 s. */
    eliminated() {
      spectator.hidden = false;
      lost.hidden = false;
      clearTimeout(lostTimer);
      lostTimer = setTimeout(() => { lost.classList.add('is-fading'); }, 6000);
    },
    /** La partie est finie : o — { winnerName, winnerTeam, winnerIds } ; won : j'ai gagné ; spectating : j'étais éliminé. */
    over(o, won, spectating) {
      lost.hidden = true;
      final.hidden = false;
      final.classList.toggle('is-winner', won);
      text.textContent = won ? (o.winnerTeam && (o.winnerIds ?? []).length > 1 ? `Bravo, l'équipe ${o.winnerTeam} a gagné la partie !` : 'Bravo, vous avez gagné la partie !')
        : o.winnerTeam ? `L'équipe ${o.winnerTeam} (${o.winnerName}) a gagné la partie.` : o.winnerName ? `${o.winnerName} a gagné la partie.` : 'Partie terminée.';
      if (spectating) spectator.hidden = false;
    },
    /** Le compte à rebours du retour au salon. */
    tick(closeAtLocal, nowMs) {
      const left = Math.max(0, Math.ceil((closeAtLocal - nowMs) / 1000));
      const v = `Retour au salon dans ${left} s`;
      if (count.textContent !== v) count.textContent = v;
    },
    dispose() { clearTimeout(lostTimer); spectator.remove(); lost.remove(); final.remove(); },
  };
}
