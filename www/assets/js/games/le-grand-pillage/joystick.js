// Étape 750 : le JOYSTICK tactile (tablette) — en bas à gauche de l'écran, pour rouler. Le doigt pousse la manette dans un
// cercle ; sa direction est celle de la tourelle (vers le haut de l'écran : vers le haut), au-delà d'une petite zone morte.
// Étape 790 : un second, en bas à DROITE (side: 'right') — l'orientation de la tête de la tourelle.

export const STICK_SIZE = 132, STICK_DEAD = 0.22;
const SIZE = STICK_SIZE, KNOB = 56, DEAD = STICK_DEAD;

/**
 * Crée le joystick dans `container` (`side` : 'left' — rouler —, ou 'right' — viser ; `tint` : la couleur de sa manette). Rend
 * { vector() → [x, z] (chacun de −1 à 1 ; [0, 0] au repos), held() (un doigt dessus), reset(), setVisible(on), dispose() }.
 */
export function createJoystick(container, { side = 'left', tint = null } = {}) {
  const base = document.createElement('div');
  base.className = `gp-joystick gp-joystick-${side}`;
  base.style.cssText = `position:absolute;${side === 'right' ? 'right' : 'left'}:1.4rem;bottom:1.4rem;z-index:14;width:${SIZE}px;height:${SIZE}px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.08) 0%,rgba(255,255,255,.16) 100%);border:2px solid rgba(255,255,255,.45);box-shadow:0 4px 16px rgba(0,0,0,.35);touch-action:none;user-select:none;-webkit-user-select:none`;
  const knob = document.createElement('div');
  knob.style.cssText = `position:absolute;left:50%;top:50%;width:${KNOB}px;height:${KNOB}px;margin:${-KNOB / 2}px 0 0 ${-KNOB / 2}px;border-radius:50%;background:${tint ? `radial-gradient(circle at 35% 30%,#fff,${tint})` : 'radial-gradient(circle at 35% 30%,rgba(255,255,255,.95),rgba(200,210,230,.75))'};box-shadow:0 2px 8px rgba(0,0,0,.45);pointer-events:none;transition:transform .12s ease-out`;
  base.append(knob);
  container.append(base);

  let id = null, vx = 0, vz = 0;
  const max = (SIZE - KNOB) / 2;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > max) { dx *= max / d; dy *= max / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = Math.min(1, d / max);
    [vx, vz] = k < DEAD ? [0, 0] : [dx / max, dy / max];
  };
  const reset = () => { id = null; vx = vz = 0; knob.style.transition = 'transform .12s ease-out'; knob.style.transform = ''; };
  const onDown = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (id !== null) return;
    id = e.pointerId;
    try { base.setPointerCapture?.(e.pointerId); } catch { /* (un pointeur déjà relâché) */ }
    knob.style.transition = 'none';
    move(e);
  };
  const onMove = (e) => { if (e.pointerId === id) { e.preventDefault(); move(e); } };
  const onUp = (e) => { if (e.pointerId === id) reset(); };
  base.addEventListener('pointerdown', onDown);
  base.addEventListener('pointermove', onMove);
  base.addEventListener('pointerup', onUp);
  base.addEventListener('pointercancel', onUp);
  base.addEventListener('lostpointercapture', onUp);
  base.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    vector: () => [vx, vz],
    held: () => id !== null,
    reset,
    setVisible(on) { base.style.display = on ? '' : 'none'; if (!on) reset(); },
    dispose() { base.remove(); },
  };
}
