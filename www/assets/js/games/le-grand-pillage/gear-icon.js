// Étape 669 : la ROUE CRANTÉE de Tourelle shoot (la ressource) — une petite roue dorée en 3D, qui tourne lentement, dessinée
// par le moteur de rendu du jeu dans un coin de l'écran (là où est posé `slot`, un élément de la page) : pas de seconde scène
// WebGL. pulse() : un petit rebond (des roues gagnées).
import * as THREE from 'three';

/** Le contour d'une roue crantée : `teeth` dents, rayon extérieur 1, et son trou au centre. */
function gearShape(teeth = 10, rOut = 1, rIn = 0.78, hole = 0.3) {
  const s = new THREE.Shape(), step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[a, rIn], [a + step * 0.12, rOut], [a + step * 0.42, rOut], [a + step * 0.54, rIn]];
    for (const [k, [t, r]] of pts.entries()) {
      const x = Math.cos(t) * r, y = Math.sin(t) * r;
      if (i === 0 && k === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.absarc(0, 0, rIn, a + step * 0.54, a + step, false);
  }
  const h = new THREE.Path();
  h.absarc(0, 0, hole, 0, Math.PI * 2, true);
  s.holes.push(h);
  return s;
}

export function createGearIcon({ renderer, slot }) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6dc, 0x8a5a14, 2));
  const key = new THREE.DirectionalLight(0xffffff, 3.2);
  key.position.set(2, 3, 4);
  scene.add(key);
  const geo = new THREE.ExtrudeGeometry(gearShape(), { depth: 0.32, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 }).center();
  const mat = new THREE.MeshPhongMaterial({ color: '#ffc63a', specular: '#fff6d0', shininess: 70, emissive: '#4a3205' });
  const gear = new THREE.Mesh(geo, mat);
  scene.add(gear);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0, 4.2);
  let t = 0, bump = 0;
  const v = new THREE.Vector4(), sc = new THREE.Vector4();

  return {
    pulse() { bump = 1; },
    /** Après le rendu de la scène : la roue, dans le rectangle de `slot` (en pixels CSS, relatif au canvas). */
    render(dt, canvas) {
      if (!slot.isConnected) return;
      const r = slot.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      t += dt; bump = Math.max(0, bump - dt * 3);
      gear.rotation.set(0.35, Math.sin(t * 0.8) * 0.5, -t * 0.9);
      gear.scale.setScalar(1 + 0.3 * Math.sin(bump * Math.PI));
      const x = r.left - c.left, y = c.bottom - r.bottom;
      renderer.getViewport(v); renderer.getScissor(sc);
      const auto = renderer.autoClear, scissor = renderer.getScissorTest();
      renderer.autoClear = false;
      renderer.setScissorTest(true);
      renderer.setViewport(x, y, r.width, r.height);
      renderer.setScissor(x, y, r.width, r.height);
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.setViewport(v); renderer.setScissor(sc);
      renderer.setScissorTest(scissor);
      renderer.autoClear = auto;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
