// Le Grand Pillage (étape 662) : les BONUS au sol — l'icône de leur caractéristique (le boost : une flamme) en 3D, comme un
// hologramme : elle flotte, tourne sur elle-même, luit (un halo, un trait lumineux sur ses arêtes, des lignes de balayage) et
// laisse monter quelques particules. Elle surgit (de l'échelle 0 à 1) et, ramassée, grandit en s'effaçant.
// L'icône est la même que celle de la case du boost, à gauche de l'écran (BOOST_ICON : le tracé SVG, 24 × 24).
// Étape 672 : la croix de santé (rouge), même hologramme.

import * as THREE from 'three';
import { noFog } from '../../biomes/abondance/fog-of-war.js';

export const BOOST_COLOR = '#818cf8';
/** Le tracé de la flamme (SVG, 24 × 24) — la case du boost et le bonus 3D. */
export const BOOST_ICON = 'M12 2C13 6 18 8 18 13C18 16.3 15.3 19 12 19C8.7 19 6 16.3 6 13C6 10 8 8 9 6C9 8 10 9 11 9C11 6 11 4 12 2Z';
/** Étape 672 : la croix de santé (toute la vie de la tourelle). */
export const HEAL_COLOR = '#f43f5e';
/** Étape 730 : le mitraillage (trois balles), le bouclier, l'éclair — leurs couleurs et leurs tracés (SVG, 24 × 24). */
export const GATLING_COLOR = '#fb923c', SHIELD_COLOR = '#22d3ee', LIGHTNING_COLOR = '#facc15';
export const GATLING_ICON = 'M4 21V11Q4 6 6 3Q8 6 8 11V21Z M10 21V11Q10 6 12 3Q14 6 14 11V21Z M16 21V11Q16 6 18 3Q20 6 20 11V21Z';
export const SHIELD_ICON = 'M12 2L20 5V11C20 16 16.5 19.8 12 22C7.5 19.8 4 16 4 11V5Z';
export const LIGHTNING_ICON = 'M13 2L4 14H11L10 22L20 9H13Z';
const COLORS = { boost: BOOST_COLOR, heal: HEAL_COLOR, gatling: GATLING_COLOR, shield: SHIELD_COLOR, lightning: LIGHTNING_COLOR };

const HOVER_Y = 3.2;   // m : la hauteur de l'icône au-dessus du sol
const SIZE = 3.4;      // m : la hauteur de l'icône
const SPIN = 1.8;      // rad/s
const POP_S = 0.45, TAKE_S = 0.4;
const PARTICLES = 16;

/** La flamme en forme plate (le tracé SVG, retourné : y vers le haut), centrée, de hauteur SIZE. */
function flameShape() {
  const k = SIZE / 17, P = (x, y) => [(x - 12) * k, (10.5 - y) * k]; // (le tracé va de y = 2 à 19)
  const s = new THREE.Shape();
  s.moveTo(...P(12, 2));
  const c = (a, b, d) => s.bezierCurveTo(...P(...a), ...P(...b), ...P(...d));
  c([13, 6], [18, 8], [18, 13]);
  c([18, 16.3], [15.3, 19], [12, 19]);
  c([8.7, 19], [6, 16.3], [6, 13]);
  c([6, 10], [8, 8], [9, 6]);
  c([9, 8], [10, 9], [11, 9]);
  c([11, 6], [11, 4], [12, 2]);
  return s;
}

/** Étape 672 : la croix de santé, plate, aux coins arrondis, centrée, de hauteur SIZE × 0,85. */
function crossShape() {
  const h = (SIZE * 0.85) / 2, a = h * 0.36, r = a * 0.35; // (demi-hauteur, demi-largeur d'un bras, arrondi)
  const s = new THREE.Shape();
  const pts = [[a, h], [a, a], [h, a], [h, -a], [a, -a], [a, -h], [-a, -h], [-a, -a], [-h, -a], [-h, a], [-a, a], [-a, h]];
  const convex = (i) => i % 3 !== 1; // (les coins rentrants, à angle droit vif)
  s.moveTo(pts[0][0] - r, pts[0][1]);
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[(i + 1) % pts.length];
    const dx = Math.sign(nx - x), dy = Math.sign(ny - y);
    if (convex(i)) s.quadraticCurveTo(x, y, x + dx * r, y + dy * r); // (un coin rentrant : on y est déjà)
    const [mx, my] = convex((i + 1) % pts.length) ? [nx - dx * r, ny - dy * r] : [nx, ny];
    s.lineTo(mx, my);
  }
  return s;
}

/** Étape 730 : un tracé SVG (M L H V Q C Z, en absolu) en formes plates — y vers le haut, de hauteur ~SIZE (centrées ensuite). */
function svgShapes(d, height = SIZE) {
  const k = height / 20, P = (x, y) => [(x - 12) * k, (12 - y) * k];
  const shapes = [], tok = d.match(/[MLHVQCZ]|-?\d*\.?\d+/g);
  let s = null, x = 0, y = 0, i = 0, cmd = '';
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[MLHVQCZ]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'M') { x = num(); y = num(); s = new THREE.Shape(); shapes.push(s); s.moveTo(...P(x, y)); cmd = 'L'; }
    else if (cmd === 'L') { x = num(); y = num(); s.lineTo(...P(x, y)); }
    else if (cmd === 'H') { x = num(); s.lineTo(...P(x, y)); }
    else if (cmd === 'V') { y = num(); s.lineTo(...P(x, y)); }
    else if (cmd === 'Q') { const a = [num(), num()]; x = num(); y = num(); s.quadraticCurveTo(...P(...a), ...P(x, y)); }
    else if (cmd === 'C') { const a = [num(), num()], b = [num(), num()]; x = num(); y = num(); s.bezierCurveTo(...P(...a), ...P(...b), ...P(x, y)); }
    else if (cmd === 'Z') { s.closePath(); cmd = ''; }
    else i++;
  }
  return shapes;
}

/** Une petite texture de halo (un dégradé radial blanc), partagée. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Le matériau holographique : plus lumineux sur les bords (Fresnel), traversé de lignes de balayage, qui scintille. */
function holoMaterial(hex) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(hex) }, uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        vY = w.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime; uniform float uFade;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float scan = 0.72 + 0.28 * sin(vY * 26.0 - uTime * 7.0);
        float flick = 0.92 + 0.08 * sin(uTime * 23.0) * sin(uTime * 7.3);
        float a = min(1.0, 0.55 + 0.6 * fres) * scan * flick * uFade;
        gl_FragColor = vec4(mix(uColor * 1.15, vec3(1.0), 0.05 + 0.4 * fres), a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending, // (étape 662 : en additif, l'herbe verte délavait sa couleur)
    side: THREE.DoubleSide,
  });
}

const easeOutBack = (t) => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

export function createPickups({ scene, groundY = 0 }) {
  const group = new THREE.Group();
  scene.add(group);
  const extrude = (shape) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2, curveSegments: 14 });
    geo.center();
    return { geo, edges: new THREE.EdgesGeometry(geo, 35) };
  };
  const shapes = { boost: extrude(flameShape()), heal: extrude(crossShape()), gatling: extrude(svgShapes(GATLING_ICON)), shield: extrude(svgShapes(SHIELD_ICON, SIZE * 0.85)), lightning: extrude(svgShapes(LIGHTNING_ICON)) }; // (étape 672 : la forme de chaque bonus ; étape 730 : les capacités actives)
  const ringGeo = new THREE.RingGeometry(1.5, 1.75, 48).rotateX(-Math.PI / 2);
  const glow = glowTexture();
  const items = new Map(); // id -> { node, holo, lineMat, haloMat, ringMat, ptsMat, pts, speeds, age, taking }
  let time = 0;

  function add(d) {
    if (items.has(d.id)) return;
    const hex = COLORS[d.kind] ?? BOOST_COLOR;
    const node = new THREE.Group();
    node.position.set(d.x, groundY, d.z);
    const icon = new THREE.Group();
    icon.position.y = HOVER_Y;
    const holo = holoMaterial(hex);
    const { geo, edges } = shapes[d.kind] ?? shapes.boost;
    const mesh = new THREE.Mesh(geo, holo);
    mesh.renderOrder = 3;
    const lineMat = noFog(new THREE.LineBasicMaterial({ color: new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.3), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    const lines = new THREE.LineSegments(edges, lineMat);
    lines.renderOrder = 3;
    icon.add(mesh, lines);
    const haloMat = noFog(new THREE.SpriteMaterial({ map: glow, color: hex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(SIZE * 2.2);
    halo.position.y = HOVER_Y;
    halo.renderOrder = 2;
    const ringMat = noFog(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.09;
    ring.renderOrder = 2;
    // les particules : elles montent autour de l'icône et renaissent en bas
    const pos = new Float32Array(PARTICLES * 3), speeds = new Float32Array(PARTICLES);
    for (let i = 0; i < PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.9;
      pos.set([Math.sin(a) * r, Math.random() * (HOVER_Y + 1.6), Math.cos(a) * r], i * 3);
      speeds[i] = 0.6 + Math.random() * 1.1;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const ptsMat = noFog(new THREE.PointsMaterial({ map: glow, color: hex, size: 0.32, sizeAttenuation: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pts = new THREE.Points(pg, ptsMat);
    pts.renderOrder = 2;
    node.add(icon, halo, ring, pts);
    node.scale.setScalar(0.001);
    group.add(node);
    items.set(d.id, { node, icon, holo, lineMat, haloMat, ringMat, ptsMat, pts, speeds, age: 0, taking: -1, phase: Math.random() * 6 });
  }

  function drop(id) {
    const it = items.get(id);
    if (!it) return;
    group.remove(it.node);
    it.holo.dispose(); it.lineMat.dispose(); it.haloMat.dispose(); it.ringMat.dispose(); it.ptsMat.dispose(); it.pts.geometry.dispose();
    items.delete(id);
  }

  return {
    /** Tous les bonus au sol : [{ id, kind, x, z }] (ceux qui manquent disparaissent). */
    set(list = []) {
      const seen = new Set(list.map((d) => d.id));
      for (const d of list) add(d);
      for (const [id, it] of items) if (!seen.has(id) && it.taking < 0) drop(id);
    },
    add,
    /** Ramassé : il grandit en s'effaçant. */
    collect(id) { const it = items.get(id); if (it && it.taking < 0) it.taking = 0; },
    update(dt) {
      time += dt;
      for (const [id, it] of items) {
        it.age += dt;
        let s = easeOutBack(Math.min(1, it.age / POP_S)), fade = 1;
        if (it.taking >= 0) {
          it.taking += dt;
          const k = Math.min(1, it.taking / TAKE_S);
          s = 1 + k * 0.8; fade = 1 - k;
          if (k >= 1) { drop(id); continue; }
        }
        it.node.scale.setScalar(Math.max(0.001, s));
        it.icon.rotation.y += SPIN * dt;
        it.icon.position.y = HOVER_Y + Math.sin(time * 2.2 + it.phase) * 0.22;
        it.holo.uniforms.uTime.value = time + it.phase;
        it.holo.uniforms.uFade.value = fade;
        it.lineMat.opacity = 0.9 * fade;
        it.haloMat.opacity = (0.32 + 0.12 * Math.sin(time * 3 + it.phase)) * fade;
        it.ringMat.opacity = (0.4 + 0.25 * Math.sin(time * 4 + it.phase)) * fade;
        it.ptsMat.opacity = 0.85 * fade;
        const p = it.pts.geometry.attributes.position;
        for (let i = 0; i < PARTICLES; i++) {
          let y = p.getY(i) + it.speeds[i] * dt;
          if (y > HOVER_Y + 1.8) y = 0.1;
          p.setY(i, y);
        }
        p.needsUpdate = true;
      }
    },
    dispose() {
      for (const id of [...items.keys()]) drop(id);
      scene.remove(group);
      for (const g of Object.values(shapes)) { g.geo.dispose(); g.edges.dispose(); }
      ringGeo.dispose(); glow.dispose();
    },
  };
}
