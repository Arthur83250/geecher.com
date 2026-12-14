// Étape 458 : en haut à droite (fixe) — sur l'accueil, la page d'un Biome, celle d'un jeu et le salon (pas en jeu : la vue 3D
// du salon, #game-view, le masque et les demandes s'arrêtent) — le nombre de joueurs en ligne et de salons ouverts, demandés au
// serveur de jeu (message « stats » sur le WebSocket /ws) toutes les REFRESH_MS. Une connexion courte à chaque fois : on demande,
// on reçoit, on ferme.

const REFRESH_MS = 20000;
const TIMEOUT_MS = 6000;

const PLAYER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4" fill="currentColor"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" fill="currentColor"/></svg>';
const SOFA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 11a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3z" fill="currentColor"/><path d="M5 17v2M19 17v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const box = document.createElement('aside');
box.className = 'site-stats';
box.setAttribute('aria-label', 'En ce moment sur geecher.com');
box.innerHTML = `<span class="site-stat" title="Joueurs en ligne"><i>${PLAYER_SVG}</i><b data-k="players">—</b><span class="sr-only"> joueurs en ligne</span></span>`
  + `<span class="site-stat" title="Salons ouverts"><i>${SOFA_SVG}</i><b data-k="rooms">—</b><span class="sr-only"> salons ouverts</span></span>`;
document.body.append(box);
const out = { players: box.querySelector('[data-k="players"]'), rooms: box.querySelector('[data-k="rooms"]') };

function show(stats) {
  for (const k of ['players', 'rooms']) {
    const v = Number.isFinite(stats?.[k]) ? String(stats[k]) : '—';
    if (out[k].textContent !== v) out[k].textContent = v;
  }
}

/** En jeu (la vue 3D du salon est affichée) : rien à montrer, rien à demander. */
const gameView = document.getElementById('game-view');
const inGame = () => !!gameView && !gameView.hidden;

function refresh() {
  if (inGame()) return;
  let ws;
  try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch { show(null); return; }
  const timer = setTimeout(() => { try { ws.close(); } catch { /* déjà fermée */ } }, TIMEOUT_MS);
  ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'stats' })));
  ws.addEventListener('message', (e) => {
    try { const m = JSON.parse(e.data); if (m?.type === 'stats') { show(m); clearTimeout(timer); ws.close(); } } catch { /* ignoré */ }
  });
  ws.addEventListener('error', () => show(null));
}

refresh();
setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
// Retour de la partie au salon : les chiffres sont remis à jour tout de suite
if (gameView) new MutationObserver(() => { if (!inGame()) refresh(); }).observe(gameView, { attributes: true, attributeFilter: ['hidden'] });
