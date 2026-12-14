// Étape 375 : les STATISTIQUES DE PERFORMANCE, en direct, discrètes (comme dans Blender) — en haut à gauche, sous les boutons.
// Chaque image est mesurée ; l'affichage n'est rafraîchi que 2 fois par seconde (moyennes), pour ne rien coûter lui-même.
//   Images/s, Image (ms : le temps entre deux images), Logique (ms : le calcul du jeu, processeur), Rendu (ms : l'envoi de la scène
//   à la carte graphique, processeur), Appels de dessin, Triangles, Objets, Géométries, Textures, Shaders, Mémoire JS (Chrome).
// Touche F3 : afficher / masquer (retenu par le navigateur).

const REFRESH_MS = 500;
const KEY = 'geecher.perfHud2'; // (étape 384 : nouvelle clé — masquées par défaut pour tout le monde)

export function createPerfHud({ parent, renderer, scene }) {
  const box = document.createElement('div');
  box.className = 'dn-perf';
  box.title = 'Statistiques de performance · F3 : afficher / masquer';
  const rows = {};
  const row = (id, label) => {
    const r = document.createElement('div'); r.className = 'dn-perf-row';
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('span'); b.className = 'dn-perf-val'; b.textContent = '–';
    r.append(a, b); box.append(r); rows[id] = b;
  };
  const gap = () => { const g = document.createElement('div'); g.className = 'dn-perf-gap'; box.append(g); };
  row('fps', 'Images/s'); row('frame', 'Image'); row('logic', 'Logique'); row('render', 'Rendu');
  gap();
  row('calls', 'Appels de dessin'); row('tris', 'Triangles'); row('objects', 'Objets');
  gap();
  row('geos', 'Géométries'); row('tex', 'Textures'); row('progs', 'Shaders');
  if (performance.memory) row('mem', 'Mémoire JS');
  parent.append(box);

  let shown = false; // (étape 384 : masquées par défaut ; F3 pour les afficher)
  try { shown = localStorage.getItem(KEY) === '1'; } catch { /* (stockage indisponible : masqué) */ }
  box.hidden = !shown;
  const onKey = (e) => {
    if (e.code !== 'F3') return;
    e.preventDefault();
    shown = !shown; box.hidden = !shown;
    try { localStorage.setItem(KEY, shown ? '1' : '0'); } catch { /* (rien) */ }
  };
  window.addEventListener('keydown', onKey);

  // cumuls depuis le dernier rafraîchissement
  let n = 0, sumFrame = 0, sumLogic = 0, sumRender = 0, worst = 0, calls = 0, tris = 0, last = 0, t0 = 0, tRender = 0, lastShow = performance.now();
  const fmt = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(2)} M` : v >= 1e4 ? `${(v / 1e3).toFixed(1)} k` : String(Math.round(v)));
  const ms = (v) => `${v.toFixed(2)} ms`;
  return {
    /** Début d'une image (avant le calcul du jeu). */
    begin(now = performance.now()) {
      if (last) { const d = now - last; sumFrame += d; worst = Math.max(worst, d); }
      last = now; t0 = now;
    },
    /** Juste avant renderer.render. */
    beforeRender() { tRender = performance.now(); sumLogic += tRender - t0; },
    /** Juste après renderer.render. */
    afterRender() {
      const t = performance.now();
      sumRender += t - tRender;
      calls += renderer.info.render.calls; tris += renderer.info.render.triangles; n++;
      if (!shown || t - lastShow < REFRESH_MS || !n) return;
      const k = 1 / n, frame = sumFrame * k, fps = frame > 0 ? 1000 / frame : 0;
      rows.fps.textContent = fps.toFixed(0);
      rows.fps.className = `dn-perf-val${fps < 20 ? ' is-bad' : fps < 40 ? ' is-warn' : ''}`;
      rows.frame.textContent = `${ms(frame)} (max ${worst.toFixed(1)})`;
      rows.logic.textContent = ms(sumLogic * k);
      rows.render.textContent = ms(sumRender * k);
      rows.calls.textContent = fmt(calls * k);
      rows.tris.textContent = fmt(tris * k);
      let objects = 0; scene.traverseVisible(() => { objects++; });
      rows.objects.textContent = fmt(objects);
      rows.geos.textContent = fmt(renderer.info.memory.geometries);
      rows.tex.textContent = fmt(renderer.info.memory.textures);
      rows.progs.textContent = fmt(renderer.info.programs?.length ?? 0);
      if (rows.mem) rows.mem.textContent = `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} Mo`;
      n = 0; sumFrame = 0; sumLogic = 0; sumRender = 0; worst = 0; calls = 0; tris = 0; lastShow = t;
    },
    dispose() { window.removeEventListener('keydown', onKey); box.remove(); },
  };
}
