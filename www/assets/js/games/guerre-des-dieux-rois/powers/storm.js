// Étape 476 : l'ORAGE de Childéric, pour tous ceux qui voient l'endroit (étape 602 : sorti de game.js) — chaque éclair
// (msg.bolts : { x, z, at }, heures du serveur) : quelques éclairs bleus (avec leur halo) juste avant, puis à l'impact trois gros
// éclairs, une onde électrique au sol, des arcs, le tonnerre et un tremblement.

/**
 * strike(x, z, opts) : un éclair du jeu ; craters, electro : les effets ; play(x, z) : le tonnerre à cet endroit ;
 * seen(owner, x, z) : l'endroit est-il visible pour moi ; camera() : { x, z } ou null ; shake(a) : un tremblement d'amplitude a.
 */
export function createStorm({ strike, craters, electro, play, seen, camera, shake }) {
  const bolt = (x, z, wide) => {
    const ox = (Math.random() - 0.5) * 2.4, oz = (Math.random() - 0.5) * 2.4;
    strike(x + ox, z + oz, { color: '#2f7dff', width: wide, light: '#6ec8ff', deflect: true }); // (le halo)
    strike(x + ox, z + oz, { color: '#bfe8ff', width: wide * 0.4, light: '#6ec8ff', deflect: true }); // (le cœur)
  };
  return function stormStrike(msg) {
    const visible = (x, z) => !document.hidden && seen(msg.owner, x, z);
    for (const b of msg.bolts ?? []) {
      const delay = Math.max(0, b.at - msg.serverTime);
      for (let k = 0; k < 3; k++) setTimeout(() => { if (visible(b.x, b.z)) bolt(b.x, b.z, 2.2 + Math.random() * 1.5); }, Math.max(0, delay - Math.random() * 450));
      setTimeout(() => {
        if (!visible(b.x, b.z)) return;
        for (let k = 0; k < 3; k++) bolt(b.x, b.z, 3.6);
        craters.add(b.x, b.z, 5.5, { electric: true });
        electro.zap(b.x, b.z, 3, 3, 900);
        play(b.x, b.z); // (étape 475 : son propre son)
        const cam = camera(), far = cam ? Math.hypot(cam.x - b.x, cam.z - b.z) : 0;
        if (far < 110) shake(0.4 * (1 - far / 110) + 0.08);
      }, delay);
    }
  };
}
