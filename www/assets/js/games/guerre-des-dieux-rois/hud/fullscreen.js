// Étape 600 (sorti de game.js) : le bouton PLEIN ÉCRAN (étape 229 : une simple icône, tout à gauche, avant la pause ; elle
// change en plein écran). Absent là où le plein écran n'existe pas (iPhone).

const ICON_EXIT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_ENTER = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** `notify(text)` : un message si le navigateur refuse. Renvoie { element, update(), dispose() }. */
export function createFullscreenButton({ notify = () => {} } = {}) {
  const target = document.documentElement;
  const supported = !!(target.requestFullscreen || target.webkitRequestFullscreen);
  const current = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dn-volume-btn dn-fs-btn';
  btn.hidden = !supported;
  let shown = null;
  /** L'icône et le titre selon l'état (aussi à chaque image : l'événement « fullscreenchange » arrive parfois en retard). */
  const update = () => {
    const on = !!current();
    if (on === shown) return;
    shown = on;
    btn.innerHTML = on ? ICON_EXIT : ICON_ENTER;
    btn.title = on ? 'Quitter le plein écran' : 'Plein écran';
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('is-on', on);
  };
  btn.addEventListener('click', () => {
    if (current()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
    else (target.requestFullscreen ?? target.webkitRequestFullscreen)?.call(target)?.catch?.(() => notify('Le plein écran n\'est pas disponible ici.'));
  });
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('fullscreenchange', update);
  document.addEventListener('webkitfullscreenchange', update);
  update();
  return {
    element: btn,
    update,
    dispose() {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
      btn.remove();
    },
  };
}
