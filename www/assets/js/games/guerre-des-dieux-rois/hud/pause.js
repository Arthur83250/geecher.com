// Étape 601 (sorti de game.js) : l'INTERFACE DE LA PAUSE — un joueur la met pour tout le monde ; seuls l'hôte et ce joueur
// peuvent relancer. Le bouton (étape 229 : icônes SVG), l'encadré « Partie en pause », et (étape 259) l'encadré des joueurs
// déconnectés : un compte à rebours d'1 min, puis « Exclure ». L'horloge de la pause (l'heure figée, la reprise) reste dans
// game.js : ce module ne fait qu'afficher l'état qu'on lui donne.

const SVG_PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
const SVG_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" fill="currentColor"/></svg>';
const iconLabel = (el, svg, text) => { const span = document.createElement('span'); span.textContent = text; el.innerHTML = svg; el.append(span); };

/**
 * `onPause()`, `onResume()`, `onKick(id)` : les demandes au serveur ; `nameOf(id)`, `colorOf(id)` : les joueurs.
 * Renvoie { button, box, dropBox, update(state), enable(), refreshKicks() } — state : { started, over, myId, hostId, inGame, pauseInfo, dropped }
 * (inGame : je joue encore ; pauseInfo : { by, byName, system } ou null ; dropped : [{ id, name, kickAt (heure locale) }]).
 */
export function createPauseUi({ onPause = () => {}, onResume = () => {}, onKick = () => {}, nameOf = () => null, colorOf = () => '#fff' } = {}) {
  let st = { started: false, over: null, myId: null, hostId: null, inGame: false, pauseInfo: null, dropped: [] };
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dn-pause-btn';
  button.hidden = true;
  const box = document.createElement('div');
  box.className = 'dn-paused';
  box.hidden = true;
  const title = document.createElement('strong');
  title.textContent = 'Partie en pause';
  const who = document.createElement('small');
  const resume = document.createElement('button');
  resume.type = 'button';
  iconLabel(resume, SVG_PLAY, 'Reprendre');
  resume.classList.add('dn-icon-label');
  box.append(title, who, resume);
  // (étape 259 : pas de reprise tant qu'on attend un joueur déconnecté)
  const canResume = () => !!st.pauseInfo && !st.pauseInfo.system && !st.dropped.length && (st.myId === st.hostId || st.myId === st.pauseInfo.by);

  const dropBox = document.createElement('div');
  dropBox.className = 'dn-dropped';
  dropBox.hidden = true;
  const dropTitle = document.createElement('strong');
  dropTitle.textContent = 'Joueur déconnecté';
  const dropList = document.createElement('div');
  dropList.className = 'dn-dropped-list';
  const dropNote = document.createElement('small');
  dropNote.textContent = 'La partie reprendra dès son retour. Au bout d\'1 min, vous pouvez l\'exclure et continuer sans lui.';
  dropBox.append(dropTitle, dropList, dropNote);
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu', 'wheel']) dropBox.addEventListener(ev, (e) => e.stopPropagation());
  const dropRows = new Map(); // id -> { row, time, btn }
  function updateDropped() {
    const list = st.over ? [] : st.dropped.filter((d) => d.id !== st.myId);
    dropBox.hidden = !list.length;
    if (!list.length) return;
    const t = list.length > 1 ? 'Joueurs déconnectés' : 'Joueur déconnecté';
    if (dropTitle.textContent !== t) dropTitle.textContent = t;
    for (const [id, r] of dropRows) if (!list.some((d) => d.id === id)) { r.row.remove(); dropRows.delete(id); }
    for (const d of list) {
      let r = dropRows.get(d.id);
      if (!r) {
        const row = document.createElement('div');
        row.className = 'dn-dropped-row';
        const name = document.createElement('span');
        name.className = 'dn-dropped-name';
        name.textContent = d.name ?? nameOf(d.id) ?? 'Un joueur';
        name.style.color = colorOf(d.id);
        const time = document.createElement('span');
        time.className = 'dn-dropped-time';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary dn-dropped-kick';
        btn.textContent = 'Exclure';
        btn.addEventListener('click', () => { if (!btn.disabled) { btn.disabled = true; onKick(d.id); } });
        row.append(name, time, btn);
        dropList.append(row);
        r = { row, time, btn };
        dropRows.set(d.id, r);
      }
      const left = Math.max(0, Math.ceil((d.kickAt - Date.now()) / 1000));
      const txt = left > 0 ? `reconnexion en attente… ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'ne s\'est pas reconnecté';
      if (r.time.textContent !== txt) r.time.textContent = txt;
      const can = left <= 0 && (st.inGame || st.myId === st.hostId);
      if (r.btn.dataset.can !== String(can)) { r.btn.dataset.can = String(can); r.btn.disabled = !can; }
      r.btn.title = can ? 'Exclure ce joueur : il compte comme parti, la partie reprend' : 'Possible au bout d\'1 min sans reconnexion';
    }
  }
  const enable = () => { resume.disabled = button.disabled = false; };
  const unlock = () => setTimeout(enable, 1500); // (si le serveur refuse)
  const askResume = () => { if (canResume()) { resume.disabled = button.disabled = true; onResume(); unlock(); } };
  button.addEventListener('click', () => {
    if (st.pauseInfo) askResume();
    else { button.disabled = true; onPause(); unlock(); }
  });
  resume.addEventListener('click', askResume);

  return {
    button, box, dropBox,
    /** Le bouton et les encadrés, d'après l'état (à chaque image : n'écrit dans la page que si quelque chose change). */
    update(state) {
      st = state;
      const { pauseInfo, over, myId, hostId } = st;
      const show = st.started && !over && (st.inGame || myId === hostId) && (!pauseInfo || canResume());
      if (button.hidden !== !show) button.hidden = !show;
      const label = pauseInfo ? 'Reprendre' : 'Pause';
      if (button.textContent !== label) iconLabel(button, pauseInfo ? SVG_PLAY : SVG_PAUSE, label);
      button.classList.toggle('is-paused', !!pauseInfo);
      box.hidden = !pauseInfo || !!over || !!pauseInfo.system || st.dropped.some((d) => d.id !== myId); // (étape 259 : l'encadré du joueur déconnecté à la place)
      updateDropped();
      if (pauseInfo) {
        const w = pauseInfo.by === myId ? 'toi' : pauseInfo.byName ?? nameOf(pauseInfo.by) ?? 'un joueur';
        const host = nameOf(hostId) ?? 'l\'hôte';
        const text = canResume()
          ? `Mise en pause par ${w}`
          : `Mise en pause par ${w} · seul ${pauseInfo.by === hostId ? w : `${host} (hôte) ou ${w}`} peut relancer`;
        if (who.textContent !== text) who.textContent = text;
        resume.hidden = !canResume();
      }
    },
    /** La réponse du serveur est arrivée : les boutons redeviennent cliquables. */
    enable,
    /** Une nouvelle liste de joueurs déconnectés : les boutons « Exclure » seront recalculés. */
    refreshKicks() { for (const r of dropRows.values()) r.btn.dataset.can = ''; },
  };
}
