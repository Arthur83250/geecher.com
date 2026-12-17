// Étape 750 : sur quel support joue-t-on ? Une tablette (ou un téléphone) : l'écran tactile est le pointeur principal — pas de
// souris, pas de survol. Un ordinateur à écran tactile garde sa souris : il reste un ordinateur.

/** 'tablette' (écran tactile, sans souris) ou 'ordinateur'. `?support=tablette` dans l'adresse force le choix (pour tester). */
export function deviceKind() {
  const forced = new URLSearchParams(location.search).get('support');
  if (forced === 'tablette' || forced === 'ordinateur') return forced;
  const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const coarse = mq('(pointer: coarse)') || (!mq('(hover: hover)') && (navigator.maxTouchPoints ?? 0) > 0);
  return coarse ? 'tablette' : 'ordinateur';
}

/** Vrai sur une tablette (voir deviceKind). */
export const isTouchDevice = () => deviceKind() === 'tablette';
