// Fond spatial de geecher.com : une scène WebGL dessinée par un seul shader (aucune bibliothèque).
//  - nébuleuse volumétrique : on traverse un nuage de bruit 3D, ce qui donne de la profondeur ;
//  - orbes organiques : des sphères qui fusionnent comme du liquide, avec un halo lumineux ;
//  - étoiles sur trois plans, qui bougent à des vitesses différentes (parallaxe) avec la souris.
// Si WebGL est indisponible, le fond CSS de theme.css (halos animés) reste en place.
// La scène se met en pause quand l'onglet est caché ou quand une vue de jeu plein écran est ouverte,
// et adapte sa résolution pour rester fluide.

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uGain;

// Couleurs reprises de l'image « Eclats » : turquoise glacé, bleu électrique, magenta, or
const vec3 GREEN  = vec3(0.12, 0.78, 0.72);   // turquoise
const vec3 INDIGO = vec3(0.30, 0.30, 0.98);   // bleu électrique
const vec3 VIOLET = vec3(0.90, 0.26, 0.88);   // magenta
const vec3 YELLOW = vec3(1.00, 0.78, 0.16);   // or
const vec3 BASE   = vec3(0.078, 0.075, 0.090); // #141317

// Variation chromatique lente : chaque couleur monte et descend à son propre rythme (2 à 4 minutes par cycle),
// sur une plage réduite. Tantôt le jaune ressort, tantôt le magenta, tantôt le turquoise...
float gG, gI, gV, gY;   // intensité de chaque couleur (autour de 1)
float shiftH;           // déplace les frontières entre zones turquoise / bleu / magenta
float yLo;              // seuil d'apparition du jaune (plus bas = plus de jaune)

void mood() {
  gG = 1.0 + 0.40 * sin(uTime * 0.031 + 0.0);
  gI = 1.0 + 0.30 * sin(uTime * 0.026 + 2.1);
  gV = 1.0 + 0.40 * sin(uTime * 0.038 + 4.2);
  gY = 0.85 + 0.75 * (0.5 + 0.5 * sin(uTime * 0.023 + 1.0));
  shiftH = 0.07 * sin(uTime * 0.019 + 0.7);
  yLo = 0.66 - 0.26 * (0.5 + 0.5 * sin(uTime * 0.023 + 1.0));
}

float hash13(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s / 0.875;
}

// ----- orbes organiques (fusion douce de sphères) -----
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float orbs(vec3 p) {
  float t = uTime * 0.11;
  float d = 100.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec3 c = vec3(
      sin(t * (0.7 + 0.23 * fi) + fi * 2.1) * (5.4 + 0.5 * fi),
      cos(t * (0.5 + 0.19 * fi) + fi * 1.3) * (3.2 + 0.3 * fi),
      4.5 + fi * 1.7 + sin(t * 0.9 + fi) * 0.8);
    float r = 0.7 + 0.4 * fract(fi * 0.618) + 0.12 * sin(t * 3.0 + fi);
    d = smin(d, length(p - c) - r, 1.8);
  }
  // légère ondulation de la surface : aspect vivant
  d += 0.16 * sin(p.x * 1.7 + uTime * 0.25) * sin(p.y * 1.5 - uTime * 0.2) * sin(p.z * 1.9 + uTime * 0.15);
  return d;
}
vec3 orbNormal(vec3 p) {
  vec2 e = vec2(0.02, -0.02);
  return normalize(e.xyy * orbs(p + e.xyy) + e.yyx * orbs(p + e.yyx) +
                   e.yxy * orbs(p + e.yxy) + e.xxx * orbs(p + e.xxx));
}

// ----- étoiles : trois plans de profondeur -----
float stars(vec2 uv, float scale, float seed) {
  vec2 g = uv * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash21(id + seed);
  vec2 off = (vec2(hash21(id + seed + 1.7), hash21(id + seed + 3.1)) - 0.5) * 0.7;
  float d = length(f - off);
  float tw = 0.65 + 0.35 * sin(uTime * (0.6 + h * 1.6) + h * 40.0);
  return smoothstep(0.05 + 0.03 * h, 0.0, d) * step(0.93, h) * tw;
}

void main() {
  mood();
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 ro = vec3(uMouse * 1.4, -6.0);          // la caméra suit la souris : les plans proches bougent plus
  vec3 rd = normalize(vec3(uv, 1.5));
  float dither = hash21(gl_FragCoord.xy + fract(uTime) * 7.0);

  // 1. Nébuleuse : 18 tranches traversées d'avant en arrière (peu de bruit par tranche : le fond reste léger)
  vec3 neb = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float t = 3.0 + (float(i) + dither) * 0.72;
    vec3 p = ro + rd * t;
    vec3 q = p * 0.26;
    q.xy += 0.8 * vec2(noise(q * 1.3 + uTime * 0.012), noise(q * 1.3 + 5.2 - uTime * 0.010)) - 0.4; // torsion organique
    float n = fbm(q + vec3(0.0, 0.0, uTime * 0.02));
    float ridge = pow(1.0 - abs(2.0 * n - 1.0), 4.0);                          // filaments
    float body = smoothstep(0.42, 0.70, noise(q * 0.5 + 9.0));                 // grands vides noirs
    float dens = ridge * body;
    float h = noise(q * 0.6 + 3.0);
    vec3 c = mix(GREEN * gG, INDIGO * gI, smoothstep(0.38 + shiftH, 0.46 + shiftH, h));                    // zones franches : pas de gris au milieu
    c = mix(c, VIOLET * gV, smoothstep(0.52 + shiftH, 0.60 + shiftH, h));
    c = mix(c, YELLOW * gY, smoothstep(yLo, yLo + 0.16, noise(q * 0.4 + 17.0)));
    neb += c * dens * exp(-t * 0.06) * 0.3;
  }

  // 2. Orbes : sphère tracing + halo accumulé le long du rayon
  vec3 orb = vec3(0.0);
  float glow = 0.0;
  float t = 0.5;
  bool hit = false;
  vec3 hp = vec3(0.0);
  float dmin = 100.0;
  for (int i = 0; i < 40; i++) {
    vec3 p = ro + rd * t;
    float d = orbs(p);
    dmin = min(dmin, d);
    glow += exp(-max(d, 0.0) * 1.3) * 0.014;
    if (d < 0.01) { hit = true; hp = p; break; }
    t += d * 0.9;
    if (t > 22.0) break;
  }
  float hue = 0.0;
  if (hit) {
    vec3 n = orbNormal(hp);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 1.7);
    hue = sin(hp.x * 0.35 + hp.y * 0.25 + uTime * 0.04) * 0.5 + 0.5;
    vec3 rim = mix(mix(GREEN * gG, INDIGO * gI, smoothstep(0.0, 0.45, hue)), VIOLET * gV, smoothstep(0.5, 0.95, hue));
    rim = mix(rim, YELLOW * gY, smoothstep(0.85, 1.0, sin(hp.y * 0.6 - uTime * 0.05) * 0.5 + 0.5) * 0.6);
    float depthFade = exp(-(t - 4.0) * 0.07);
    float core = fbm(hp * 0.6 + uTime * 0.03);
    orb = (rim * fres * 0.5 + rim * core * 0.14 + 0.02 * n.y) * depthFade;
  }
  if (!hit) orb = mix(INDIGO, VIOLET, 0.5 + 0.5 * sin(uv.x * 2.0 + uTime * 0.05)) * exp(-max(dmin, 0.0) * 14.0) * 0.1;
  float gh = 0.5 + 0.5 * sin(uv.x * 2.0 + uv.y * 1.3 + uTime * 0.05);
  vec3 halo = mix(mix(INDIGO, VIOLET, gh), GREEN, 0.25) * glow * 0.55;

  // 3. Étoiles (plus c'est loin, moins ça bouge)
  float st = 0.0;
  st += stars(uv + uMouse * 0.010, 22.0, 1.0) * 0.55;
  st += stars(uv + uMouse * 0.030, 13.0, 7.0) * 0.8;
  st += stars(uv + uMouse * 0.060, 7.0, 13.0) * 1.0;

  vec3 col = neb + halo + orb;
  col = 1.0 - exp(-col * 1.3);                   // compression douce : pas de zones brûlées
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 2.0); // couleurs plus saturées
  col = BASE + col * uGain * 0.62 + vec3(st) * 0.4 * (0.6 + uGain);
  col *= 1.0 - 0.7 * smoothstep(0.3, 1.1, length(uv * vec2(0.85, 1.0))); // vignette
  gl_FragColor = vec4(col, 1.0);
}
`;

function start() {
  const host = document.querySelector('.bg-space');
  if (!host) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'bg-space-canvas';
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'default' });
  if (!gl) return;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch (err) {
    console.warn('Fond WebGL indisponible, repli CSS :', err.message);
    return;
  }

  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // un grand triangle
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, 'uRes');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uMouse = gl.getUniformLocation(program, 'uMouse');
  const uGain = gl.getUniformLocation(program, 'uGain');

  host.append(canvas);
  host.classList.add('gl');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const home = document.body.classList.contains('home');
  const gain = home ? 1.0 : 0.6; // plus sobre hors de l'accueil

  let scale = 0.5; // résolution de rendu (le flou du résultat est voulu : c'est un fond)
  function resize() {
    canvas.width = Math.max(2, Math.round(innerWidth * scale));
    canvas.height = Math.max(2, Math.round(innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, canvas.width, canvas.height);
  }
  resize();
  addEventListener('resize', resize);

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / innerWidth - 0.5) * 2;
    mouse.ty = -(e.clientY / innerHeight - 0.5) * 2;
  }, { passive: true });

  const offset = Number(new URLSearchParams(location.search).get('fond')) || 14; // ?fond=120 : voir le fond à t = 120 s
  const startedAt = performance.now();
  let last = 0;
  let slow = 0;
  let frames = 0;
  let raf = 0;

  function draw(now) {
    const seconds = reduced ? offset : (now - startedAt) / 1000 + offset;
    mouse.x += (mouse.tx - mouse.x) * 0.04;
    mouse.y += (mouse.ty - mouse.y) * 0.04;
    gl.uniform1f(uTime, seconds);
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.uniform1f(uGain, gain);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let lastDraw = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - lastDraw < 30) return; // 30 images par seconde suffisent pour un fond lent : moitié moins de GPU
    lastDraw = now;
    // En partie 3D plein écran, on ne dessine rien (le fond serait invisible et coûterait du GPU)
    if (document.querySelector('.game-view:not([hidden])')) return;

    // Résolution adaptative : si l'ordinateur peine, on réduit (jusqu'à 0,3)
    if (last) {
      slow += now - last > 45 ? 1 : -1;
      slow = Math.max(0, slow);
      if (++frames % 60 === 0 && slow > 25 && scale > 0.31) { scale = Math.max(0.3, scale - 0.1); resize(); slow = 0; }
    }
    last = now;
    draw(now);
  }

  if (reduced) {
    draw(performance.now()); // une seule image fixe
  } else {
    raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!document.hidden) raf = requestAnimationFrame(loop);
    });
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    host.classList.remove('gl'); // retour au fond CSS
    canvas.remove();
  });
}

start();
