// Étape 262 : les événements de l'Obscurité, côté affichage — annoncés par le serveur (message « sky ») dès leur départ :
//   - météorite : une roche en feu qui tombe du ciel en biais (traînée de flammes), puis l'impact ;
//   - tonnerre du chaos : des éclairs violets qui s'abattent (plus nombreux pour un gros tonnerre).
// Étape 268 : la météorite est une icosphère (low poly) de roche sombre, veinée de lave sur sa face avant ; ses flammes sont un
// shader (cœur blanc-jaune, bords rouges, langues de feu qui ondulent et filent vers l'arrière), avec un halo.
// À l'impact, l'icosphère se décompose : chacune de ses faces est projetée, tourne, retombe et refroidit. La marque au sol
// s'étend du centre jusqu'au bord de la zone touchée (une onde de feu), puis la terre brûlée refroidit et s'efface.
// Les dégâts sont calculés par le serveur ; ici, seulement ce qu'on voit.

import * as THREE from 'three';
import { noFog } from './fog-of-war.js';

const DIR = new THREE.Vector3(0.55, 1, 0.35).normalize(); // d'où viennent les météorites (le ciel, en biais)
const FALL_FROM = 120; // m : distance de départ, le long de DIR
const SHARDS_MS = 3200; // durée de vie des éclats de l'icosphère
const SCAR_MS = 25000;  // la terre brûlée s'efface en 25 s

// Bruit (GLSL) : valeur 2D / 3D et fbm
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
`;

// Roche (en vol et en éclats) : facettes plates (normale par dérivées), roche sombre éclairée du ciel, veines de lave plus
// vives sur la face qui fend l'air, liseré incandescent ; uHeat : 1 = brûlante, 0 = refroidie.
const ROCK_FRAG = `
uniform float uHeat;
uniform float uTime;
uniform float uFade;
uniform vec3 uFront;
varying vec3 vW;
varying vec3 vO;
${NOISE}
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  float light = 0.35 + 0.65 * max(0.0, dot(n, normalize(vec3(-0.4, 0.9, 0.3))));
  float tone = 0.75 + 0.5 * h31(floor(vO * 3.0));
  vec3 rock = vec3(0.16, 0.12, 0.1) * tone * light;
  float front = smoothstep(-0.2, 0.9, dot(n, uFront));
  float vein = n3(vO * 2.6 + uTime * 0.15);
  float crack = 1.0 - smoothstep(0.0, 0.09, abs(vein - 0.5));
  float pulse = 0.85 + 0.15 * sin(uTime * 9.0 + vO.x * 4.0);
  float heat = uHeat * clamp(crack * (0.55 + 0.45 * front) + front * 0.35, 0.0, 1.0) * pulse;
  vec3 lava = mix(vec3(0.85, 0.12, 0.02), vec3(1.0, 0.75, 0.25), smoothstep(0.4, 1.0, heat));
  vec3 col = mix(rock, lava * 1.6, heat);
  gl_FragColor = vec4(col, uFade);
  #include <colorspace_fragment>
}`;

const ROCK_VERT = `
varying vec3 vW;
varying vec3 vO;
void main() {
  vO = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Éclats : chaque face de l'icosphère (aC : son centre, aV : sa vitesse de départ, aR : axe et vitesse de rotation) part du point
// d'impact, tourne, retombe sous la gravité et s'arrête au sol ; elle rapetisse à la fin.
const SHARD_VERT = `
attribute vec3 aC;
attribute vec3 aV;
attribute vec4 aR;
uniform float uT;
uniform float uLife;
uniform float uScale;
uniform float uGround;
uniform vec3 uO;
varying vec3 vW;
varying vec3 vO;
vec3 rot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  vO = position;
  vec3 c0 = uO + aC * uScale;
  float h = max(0.0, c0.y - (uGround + 0.15));
  float tl = (aV.y + sqrt(aV.y * aV.y + 36.0 * h)) / 18.0; // (l'instant où l'éclat touche le sol : il s'y arrête)
  float t = min(uT, tl);
  vec3 c = c0 + aV * t + vec3(0.0, -9.0 * t * t, 0.0);
  c.y = max(c.y, uGround + 0.15);
  float shrink = 1.0 - smoothstep(0.65, 1.0, uT / uLife);
  vec3 p = rot((position - aC) * uScale * 1.35, normalize(aR.xyz), aR.w * t); // (un peu plus gros : on les voit voler)
  vec4 w = vec4(c + p * shrink, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Flammes : un cône ouvert (y = 0 contre la roche, y = 1 au bout de la traînée) — cœur clair là où on le voit de face, bords
// rouges, langues de feu (fbm qui file vers l'arrière), le cône ondule ; tout s'efface vers le bout.
const FLAME_VERT = `
uniform float uTime;
varying float vY;
varying float vA;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 p = position;
  vY = p.y;
  vA = atan(p.x, p.z);
  float wob = 1.0 + 0.18 * sin(uTime * 23.0 + p.y * 9.0 + vA * 3.0) * p.y + 0.1 * sin(uTime * 37.0 + vA * 5.0);
  p.xz *= wob;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FLAME_FRAG = `
uniform float uTime;
uniform float uSeed;
varying float vY;
varying float vA;
varying vec3 vN;
varying vec3 vV;
${NOISE}
void main() {
  float facing = abs(dot(vN, vV));
  float n = fbm2(vec2(vA * 1.6 + uSeed, vY * 5.0 - uTime * 7.0));
  float m = fbm2(vec2(vA * 3.1 - uSeed, vY * 9.0 - uTime * 11.0));
  float body = pow(facing, 1.4) * pow(1.0 - vY, 1.3);
  float f = clamp(body * 1.5 + (n - 0.5) * (0.5 + vY) + (m - 0.5) * 0.35, 0.0, 1.0);
  f *= 1.0 - smoothstep(0.55, 1.0, vY);
  if (f < 0.02) discard;
  vec3 col = mix(vec3(0.55, 0.05, 0.02), vec3(1.0, 0.38, 0.05), smoothstep(0.05, 0.45, f));
  col = mix(col, vec3(1.0, 0.86, 0.5), smoothstep(0.55, 0.95, f));
  col = mix(col, vec3(1.0, 0.98, 0.9), smoothstep(0.85, 1.0, f) * (1.0 - vY));
  gl_FragColor = vec4(col * (0.45 + 0.5 * f), f * (0.35 + 0.65 * smoothstep(0.0, 0.25, vY)));
  #include <colorspace_fragment>
}`;

// Marque de l'impact (disque au sol, vUv) : une onde de feu part du centre et s'étend jusqu'au bord (uProg 0 → 1) ; derrière
// elle, la terre brûlée, avec des braises qui refroidissent (uAge, s) ; tout s'efface en SCAR_MS.
const SCAR_FRAG = `
uniform float uProg;
uniform float uAge;
uniform float uFade;
uniform float uSeed;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 q = vUv - 0.5;
  float d = length(q) * 2.0;
  float a = atan(q.y, q.x);
  float wob = 0.06 * (fbm2(vec2(a * 2.5 + uSeed, uSeed)) - 0.5);
  float front = uProg * (1.0 + wob);
  float inside = 1.0 - smoothstep(front - 0.04, front, d);
  float edge = 1.0 - smoothstep(0.82, 1.0, d);
  float ring = exp(-pow((d - front) / (0.05 + 0.05 * uProg), 2.0)) * step(d, 1.02) * (1.0 - smoothstep(0.85, 1.0, uProg) * smoothstep(0.0, 0.8, uAge));
  float grain = fbm2(q * 14.0 + uSeed);
  float core = 1.0 - smoothstep(0.0, 0.55, d);
  float ember = inside * smoothstep(0.45, 0.8, grain + core * 0.35) * exp(-uAge * 0.6) * (0.6 + 0.4 * sin(uAge * 6.0 + grain * 20.0));
  float scorch = inside * edge * (0.55 + 0.35 * core) * (0.75 + 0.5 * grain);
  vec3 col = vec3(0.035, 0.022, 0.016);
  col = mix(col, mix(vec3(0.9, 0.2, 0.03), vec3(1.0, 0.7, 0.25), core), clamp(ember * 1.4, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.62, 0.2), clamp(ring, 0.0, 1.0));
  float alpha = clamp(max(scorch * 0.85, max(ring, ember)), 0.0, 1.0) * uFade;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;
const SCAR_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,240,200,1)');
  grd.addColorStop(0.25, 'rgba(255,170,60,0.85)');
  grd.addColorStop(0.6, 'rgba(255,80,10,0.25)');
  grd.addColorStop(1, 'rgba(255,40,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {number} o.groundY
 * @param {object} o.effects       effects.js (explode, rockBurst)
 * @param {(x, z, opts) => void} o.strike   un éclair (game.js), opts : { color, width }
 * @param {(ev) => void} [o.onImpact]       un impact (son, secousse)
 */
/**
 * Étape 346 : fenêtre réduite ou autre onglet — l'affichage s'arrête, mais les météorites et le tonnerre annoncés continuent
 * d'arriver ; au retour, ceux dont l'heure est passée depuis plus de STALE_MS ms ne sont pas rejoués (ni effets ni sons).
 */
const STALE_MS = 1500;
export function createSky({ scene, groundY = 0, effects, strike, onImpact = null }) {
  const group = new THREE.Group();
  scene.add(group);
  // L'icosphère (comme celle de Blender : un icosaèdre subdivisé une fois, 80 faces)
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const shardGeo = (() => { // la même, chaque face avec son centre, sa vitesse et sa rotation (pour les éclats)
    const g = rockGeo.clone(), pos = g.attributes.position, n = pos.count;
    const aC = new Float32Array(n * 3), aV = new Float32Array(n * 3), aR = new Float32Array(n * 4);
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let f = 0; f < n; f += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(pos, f + k));
      c.divideScalar(3);
      const out = c.clone().normalize(), sp = 3 + Math.random() * 6;
      const vel = [out.x * sp, Math.abs(out.y) * sp * 0.6 + 4 + Math.random() * 6, out.z * sp];
      const ax = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), w = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 8);
      for (let k = 0; k < 3; k++) {
        aC.set([c.x, c.y, c.z], (f + k) * 3);
        aV.set(vel, (f + k) * 3);
        aR.set([ax.x, ax.y, ax.z, w], (f + k) * 4);
      }
    }
    g.setAttribute('aC', new THREE.BufferAttribute(aC, 3));
    g.setAttribute('aV', new THREE.BufferAttribute(aV, 3));
    g.setAttribute('aR', new THREE.BufferAttribute(aR, 4));
    return g;
  })();
  const front = DIR.clone().negate(); // la face qui fend l'air (vers le bas, en biais)
  const rockMat = noFog(new THREE.ShaderMaterial({
    vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG,
    uniforms: { uHeat: { value: 1 }, uTime: { value: 0 }, uFade: { value: 1 }, uFront: { value: front } },
  }));
  const shardBase = noFog(new THREE.ShaderMaterial({
    vertexShader: SHARD_VERT, fragmentShader: ROCK_FRAG, transparent: true, side: THREE.DoubleSide,
    uniforms: { uHeat: { value: 1 }, uTime: { value: 0 }, uFade: { value: 1 }, uFront: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 }, uLife: { value: SHARDS_MS / 1000 }, uScale: { value: 1 }, uGround: { value: groundY }, uO: { value: new THREE.Vector3() } },
  }));
  // Les flammes : un cône ouvert, large contre la roche (y = 0), en pointe au bout (y = 1)
  const flameGeo = new THREE.CylinderGeometry(0.08, 1, 1, 18, 14, true).translate(0, 0.5, 0);
  const flameBase = noFog(new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSeed: { value: 0 } },
  }));
  const glowMat = noFog(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  const scarGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  const scarBase = noFog(new THREE.ShaderMaterial({
    vertexShader: SCAR_VERT, fragmentShader: SCAR_FRAG, transparent: true, depthWrite: false,
    uniforms: { uProg: { value: 0 }, uAge: { value: 0 }, uFade: { value: 1 }, uSeed: { value: 0 } },
  }));
  const falling = []; // { ev, node, rock, trail, at (local), from }
  const shards = [];  // { mesh, born }
  const scars = [];   // { mesh, born, grow }
  const thunders = []; // { ev, at, done }
  const _up = new THREE.Vector3(0, 1, 0);
  let lastNow = null;

  function add(events, offset = 0, nowMs = Date.now()) {
    for (const ev of events ?? []) {
      const at = ev.at - offset;
      if (at < nowMs - 400) continue; // (déjà tombé : reconnexion)
      if (ev.kind === 'thunder') { thunders.push({ ev, at, done: false }); continue; }
      const s = Math.max(0.45, ev.r * 0.13); // taille de la roche
      const node = new THREE.Group();
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.scale.setScalar(s);
      rock.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const flameMat = flameBase.clone();
      flameMat.uniforms.uSeed.value = Math.random() * 50;
      const trail = new THREE.Mesh(flameGeo, flameMat);
      trail.scale.set(s * 1.15, s * 11, s * 1.15);
      trail.quaternion.setFromUnitVectors(_up, DIR); // la traînée, vers d'où elle vient
      trail.position.copy(DIR).multiplyScalar(s * 0.55); // (elle part de l'arrière de la roche : l'icosphère reste visible)
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(s * 4.2);
      glow.position.copy(DIR).multiplyScalar(s * 1.2); // (le halo derrière la roche)
      node.add(trail, rock, glow);
      node.traverse((o) => { o.userData.noPick = true; });
      group.add(node);
      falling.push({ ev, node, rock, trail, s, at, from: at - (ev.fallMs ?? 1800) });
    }
  }

  function impact(f, nowMs) {
    const ev = f.ev, k = ev.r / 15;
    effects.explode(ev.x, ev.z, 0.5 + k * 1.3);
    effects.rockBurst(ev.x, ev.z, 0.5 + k * 1.1);
    // L'icosphère se décompose : ses faces volent en éclats
    const mat = shardBase.clone();
    mat.uniforms.uScale.value = f.s;
    mat.uniforms.uO.value.set(ev.x, groundY + f.s * 0.6, ev.z);
    mat.uniforms.uGround.value = groundY;
    const mesh = new THREE.Mesh(shardGeo, mat);
    mesh.frustumCulled = false;
    mesh.userData.noPick = true;
    group.add(mesh);
    shards.push({ mesh, born: nowMs });
    // La marque au sol : une onde de feu du centre jusqu'au bord de la zone touchée, puis la terre brûlée
    const sm = scarBase.clone();
    sm.uniforms.uSeed.value = Math.random() * 40;
    const scar = new THREE.Mesh(scarGeo, sm);
    scar.position.set(ev.x, groundY + 0.07, ev.z);
    scar.scale.setScalar(ev.r);
    scar.renderOrder = 2;
    scar.userData.noPick = true;
    group.add(scar);
    scars.push({ mesh: scar, born: nowMs, grow: 260 + ev.r * 45 });
    onImpact?.(ev);
  }

  return {
    /**
     * Étape 595 : préchargement — une météorite complète (roche, traînée de flammes, halo, éclats, marque au sol), cachée, gardée
     * dans le groupe : ses shaders sont compilés au chargement, et restent prêts (jamais libérés) pour la première chute en partie.
     */
    warm() {
      const node = new THREE.Group();
      node.visible = false;
      node.position.set(4000, groundY - 1000, 4700); // (étape 648 : loin de la carte et bien sous le terrain)
      const shard = new THREE.Mesh(shardGeo, shardBase), scar = new THREE.Mesh(scarGeo, scarBase);
      node.add(new THREE.Mesh(rockGeo, rockMat), new THREE.Mesh(flameGeo, flameBase), new THREE.Sprite(glowMat), shard, scar);
      node.traverse((o) => { o.userData.noPick = true; o.frustumCulled = false; });
      group.add(node);
    },
    /** Événements annoncés par le serveur ; offset : écart serveur - local. */
    add,
    /** À chaque image (horloge de jeu locale : figée en pause). */
    update(nowMs) {
      const dt = lastNow === null ? 0 : Math.max(0, Math.min(0.1, (nowMs - lastNow) / 1000));
      lastNow = nowMs;
      const tSec = (nowMs % 1e7) / 1000;
      rockMat.uniforms.uTime.value = tSec;
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i];
        const t = (nowMs - f.from) / Math.max(1, f.at - f.from);
        if (t >= 1) { group.remove(f.node); f.trail.material.dispose(); falling.splice(i, 1); if (nowMs - f.at < STALE_MS) impact(f, nowMs); continue; } // (étape 346 : tombée pendant que la page était cachée : rien)
        const d = FALL_FROM * (1 - Math.max(0, t));
        f.node.position.set(f.ev.x + DIR.x * d, groundY + DIR.y * d + 0.5, f.ev.z + DIR.z * d);
        f.node.visible = t >= 0;
        f.rock.rotation.x += dt * 2.4; f.rock.rotation.z += dt * 1.5;
        f.trail.material.uniforms.uTime.value = tSec;
        f.trail.rotateY(dt * 1.5); // (les flammes tournent un peu autour de leur axe)
      }
      for (let i = shards.length - 1; i >= 0; i--) {
        const sh = shards[i], age = (nowMs - sh.born) / 1000, u = sh.mesh.material.uniforms;
        if (age * 1000 >= SHARDS_MS) { group.remove(sh.mesh); sh.mesh.material.dispose(); shards.splice(i, 1); continue; }
        u.uT.value = age;
        u.uTime.value = tSec;
        u.uHeat.value = Math.exp(-age * 1.1); // (les éclats refroidissent)
      }
      for (const th of thunders) {
        if (th.done || nowMs < th.at) continue;
        th.done = true;
        if (nowMs - th.at > STALE_MS) continue; // (étape 346 : frappé pendant que la page était cachée — on ne rejoue pas tout d'un coup au retour)
        const n = 1 + Math.round(th.ev.r / 6); // (un gros tonnerre : plusieurs éclairs)
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2, d = k === 0 ? 0 : Math.random() * th.ev.r * 0.7;
          setTimeout(() => strike(th.ev.x + Math.cos(a) * d, th.ev.z + Math.sin(a) * d, { color: '#c46bff', width: 0.8 + th.ev.r / 12, electric: true }), k * 70); // (étape 320 : au sol aussi, l'électrocution)
        }
        onImpact?.(th.ev);
      }
      for (let i = thunders.length - 1; i >= 0; i--) if (thunders[i].done) thunders.splice(i, 1);
      for (let i = scars.length - 1; i >= 0; i--) {
        const c = scars[i], ms = nowMs - c.born, u = c.mesh.material.uniforms;
        if (ms >= SCAR_MS) { group.remove(c.mesh); c.mesh.material.dispose(); scars.splice(i, 1); continue; }
        const p = Math.min(1, ms / c.grow);
        u.uProg.value = 1 - (1 - p) * (1 - p); // (l'onde ralentit en arrivant au bord)
        u.uAge.value = ms / 1000;
        u.uFade.value = 1 - Math.max(0, (ms - SCAR_MS * 0.6) / (SCAR_MS * 0.4));
      }
    },
    dispose() {
      scene.remove(group);
      for (const f of falling) f.trail.material.dispose();
      for (const s of shards) s.mesh.material.dispose();
      for (const c of scars) c.mesh.material.dispose();
      rockGeo.dispose(); shardGeo.dispose(); flameGeo.dispose(); scarGeo.dispose();
      rockMat.dispose(); shardBase.dispose(); flameBase.dispose(); scarBase.dispose(); glowMat.map?.dispose(); glowMat.dispose();
    },
  };
}
