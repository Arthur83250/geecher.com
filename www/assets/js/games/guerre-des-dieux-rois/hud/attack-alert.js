// Étape 600 (sorti de game.js) : l'ALERTE D'ATTAQUE (étape 121) — le bord de l'écran rouge qui clignote et le bandeau en haut,
// 5 s au DÉBUT d'une attaque (rien depuis 20 s pour ce genre : base ou armée) ; la voix d'alerte (étape 228) ; un clic sur le
// bandeau y amène la caméra. Ce qui détecte l'attaque (les PV qui baissent) reste dans game.js.

const SHOW_MS = 5000;   // durée de l'alerte
const QUIET_MS = 20000; // sans nouveau coup pendant ce temps : la prochaine attaque est une nouvelle attaque

/**
 * `container` : où mettre le bord et le bandeau ; `focus(x, z)` : y amener la caméra ; `sound()` : le son de notification ;
 * `voice(kind)` : joue la voix d'alerte (« base » ou « armee ») et renvoie sa poignée ({ stop(s) }), ou null.
 */
export function createAttackAlert({ container, focus = () => {}, sound = () => {}, voice = () => null }) {
  const edge = document.createElement('div');
  edge.className = 'dn-attack-edge';
  edge.hidden = true;
  const banner = document.createElement('button');
  banner.type = 'button';
  banner.className = 'dn-attack-alert';
  banner.hidden = true;
  container.append(edge, banner);
  const last = { base: -Infinity, army: -Infinity };
  let timer = 0, at = null, playing = null;
  banner.addEventListener('click', () => { if (at) focus(at[0], at[1]); });
  for (const ev of ['pointerdown', 'pointerup', 'contextmenu']) banner.addEventListener(ev, (e) => e.stopPropagation());

  /** Un de mes éléments (kind : 'base' ou 'army') vient de perdre des PV en (x, z) : alerte si c'est le début d'une attaque. */
  function hit(kind, x, z) {
    const now = performance.now();
    const fresh = now - last[kind] > QUIET_MS;
    last[kind] = now;
    if (!fresh) return;
    at = [x, z];
    banner.textContent = kind === 'base' ? '⚠ Ta base est attaquée !' : '⚠ Une de tes armées est attaquée !';
    banner.hidden = false;
    edge.hidden = false;
    sound();
    playing?.stop(0.2);
    playing = voice(kind === 'base' ? 'base' : 'armee');
    edge.classList.remove('is-on'); void edge.offsetWidth; edge.classList.add('is-on'); // (relance l'animation)
    clearTimeout(timer);
    timer = setTimeout(() => { banner.hidden = true; edge.hidden = true; edge.classList.remove('is-on'); }, SHOW_MS);
  }
  return {
    hit,
    /** Étape 561 : commande « alert » — l'alerte « Ta base est attaquée ! » en (x, z), même si elle vient de passer. */
    test(x, z) { last.base = -Infinity; hit('base', x, z); },
    /** Coupe la voix (fin de partie). */
    stopVoice() { playing?.stop(0.2); },
    dispose() { clearTimeout(timer); playing?.stop(0.2); edge.remove(); banner.remove(); },
  };
}
