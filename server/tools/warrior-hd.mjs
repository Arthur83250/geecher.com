// Étape 793 : fabrique le GUERRIER DÉTAILLÉ (WARRIOR_HD) à partir du guerrier existant (WARRIOR, army-models.js), sans Blender :
//  - chaque face du modèle reçoit sa matière d'après sa place : sandales, jambières de bronze, cuisses nues, cuirasse, ceinture,
//    épaulières, bras et mains nus, brassards de cuir, cou ; le cimier en crin rouge ; le bouclier peint, la hampe en bois, le fer ;
//  - des pièces ajoutées : la jupe à lanières (ptéryges), la ceinture, une courte cape dans le dos, le bord et l'ombilic du
//    bouclier, son anneau peint, sa face arrière en cuir, le talon de la lance ;
//  - l'OMBRE CUITE (occlusion ambiante, lancer de rayons sur le modèle entier et le sol) et un léger dégradé de haut en bas.
// Chaque sommet porte tint = (r, g, b, brillance) : la couleur (linéaire, ombre comprise) et la part de reflet (1 : métal ; ~0 : peau,
// tissu, cuir). Le reste (positions, walk, uv de la tête, hip) suit le format de WARRIOR.
// Usage (dans server/) : node tools/warrior-hd.mjs  →  écrit www/assets/js/biomes/abondance/warrior-hd-model.js

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(here, '../../www/assets/js/biomes/abondance');
const { WARRIOR } = await import(pathToFileURL(path.join(DIR, 'army-models.js')).href);

// ---- couleurs (sRGB → linéaire) et matières ----
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const MAT = {
  bronze: { c: hex('#c08a44'), s: 1 },      // cuirasse
  bronzeHi: { c: hex('#d9a457'), s: 1 },    // bords, ombilic, fer, épaulières
  greave: { c: hex('#b07a38'), s: 1 },      // jambières
  helm: { c: hex('#c48d47'), s: 1 },
  skin: { c: hex('#d6a07a'), s: 0.12 },
  skinDark: { c: hex('#cf9872'), s: 0.12 },
  leather: { c: hex('#6e4527'), s: 0.25 },
  leatherDark: { c: hex('#4a2c18'), s: 0.2 },
  cloth: { c: hex('#a32c22'), s: 0.05 },
  clothDark: { c: hex('#7c1f18'), s: 0.05 },
  crest: { c: hex('#b8281e'), s: 0.05 },
  crestDark: { c: hex('#6e140f'), s: 0.05 },
  shield: { c: hex('#c0452c'), s: 0.15 },
  paint: { c: hex('#e0c48a'), s: 0.15 },
  wood: { c: hex('#7a5530'), s: 0.1 },
};

// ---- les parties : triangles (9 nombres), walk (3 par triangle), matière (par sommet) ----
const parts = { skin: [], flag: [], armor: [], helm: [] }; // [{ p: [[x,y,z]×3], w: [w×3], m: [mat×3], uv?: [[u,v]×3] }]
for (const k of Object.keys(parts)) {
  const a = WARRIOR[k], w = WARRIOR.walk[k], uv = WARRIOR.uv[k];
  for (let i = 0; i < a.length / 9; i++) {
    const p = [0, 1, 2].map((j) => [a[i * 9 + j * 3], a[i * 9 + j * 3 + 1], a[i * 9 + j * 3 + 2]]);
    parts[k].push({ p, w: [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]], uv: uv && [0, 1, 2].map((j) => [uv[i * 6 + j * 2], uv[i * 6 + j * 2 + 1]]) });
  }
}
const cen = (p) => [0, 1, 2].map((j) => (p[0][j] + p[1][j] + p[2][j]) / 3);
const SHIELD = { x: -0.303, y: 1.32, front: 0.401, back: 0.38, r: 0.342 };

// matière de chaque face existante, d'après sa place
for (const t of parts.armor) {
  const [x, y, z] = cen(t.p), tag = t.w[0];
  let m;
  if (tag === 1 || tag === -1) m = y < 0.085 ? 'leatherDark' : y < 0.47 ? 'greave' : 'skinDark'; // sandales, jambières, cuisses
  else if (tag === 4) m = z > 0.24 ? 'skin' : y > 1.44 ? 'bronzeHi' : z > 0.13 ? 'leather' : 'skin'; // bras droit : main, épaulière, brassard, bras
  else if (x < -0.235) m = x < -0.47 ? 'skin' : y > 1.44 ? 'bronzeHi' : x < -0.39 ? 'leather' : 'skin'; // bras gauche (bouclier)
  else if (y > 1.5 && Math.abs(x) < 0.085) m = 'skin'; // le cou
  else if (y < 1.0) m = 'leather'; // le bas du buste, sous la ceinture
  else m = 'bronze';
  t.m = [m, m, m];
}
for (const t of parts.helm) {
  const crest = t.p.every((v) => Math.abs(v[0]) < 0.03); // (le cimier : une lame mince sur l'axe)
  t.m = t.p.map((v) => (crest ? (v[1] > 1.97 ? 'crest' : 'crestDark') : 'helm'));
}
for (const t of parts.skin) t.m = ['skin', 'skin', 'skin'];
for (const t of parts.flag) {
  if (t.w[0] === 3) { const tip = t.p.every((v) => v[1] > 1.84); t.m = t.p.map(() => (tip ? 'bronzeHi' : 'wood')); }
  else t.m = t.p.map((v) => (v[2] > (SHIELD.front + SHIELD.back) / 2 ? 'shield' : 'leather'));
}

// ---- pièces ajoutées ----
function tri(part, a, b, c, out, walk, mats) { // out : direction « dehors » (la face y regarde ; sinon on la retourne)
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const m = Array.isArray(mats) ? mats : [mats, mats, mats];
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) parts[part].push({ p: [a, c, b], w: [walk, walk, walk], m: [m[0], m[2], m[1]] });
  else parts[part].push({ p: [a, b, c], w: [walk, walk, walk], m });
}
function quad(part, a, b, c, d, out, walk, mats) { // a b c d dans l'ordre du contour
  const m = Array.isArray(mats) ? mats : [mats, mats, mats, mats];
  tri(part, a, b, c, out, walk, [m[0], m[1], m[2]]);
  tri(part, a, c, d, out, walk, [m[0], m[2], m[3]]);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// La ceinture : un anneau de cuir autour de la taille (ellipse du buste).
const WAIST = { z: -0.017, rx: 0.198, rz: 0.142 };
const ell = (a, k, y) => [Math.cos(a) * WAIST.rx * k, y, WAIST.z + Math.sin(a) * WAIST.rz * k];
{
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, am = (a0 + a1) / 2;
    const out = [Math.cos(am), 0, Math.sin(am)];
    quad('armor', ell(a0, 1, 0.975), ell(a1, 1, 0.975), ell(a1, 1, 1.05), ell(a0, 1, 1.05), out, 0, 'leatherDark');
    quad('armor', ell(a0, 1, 1.05), ell(a1, 1, 1.05), ell(a1, 0.86, 1.05), ell(a0, 0.86, 1.05), [0, 1, 0], 0, 'leatherDark');
    if (i % 4 === 1) { // des clous de bronze sur la ceinture
      const s = 0.25, b0 = a0 + (a1 - a0) * s, b1 = a1 - (a1 - a0) * s;
      quad('armor', ell(b0, 1.04, 0.995), ell(b1, 1.04, 0.995), ell(b1, 1.04, 1.03), ell(b0, 1.04, 1.03), out, 0, 'bronzeHi');
    }
  }
}
// La jupe à lanières (ptéryges) : 14 lanières de cuir sous la ceinture, évasées, séparées d'un petit jour ; deux faces chacune.
{
  const N = 14, top = 0.99, bot = 0.69;
  for (let i = 0; i < N; i++) {
    const g = 0.06, a0 = ((i + g) / N) * Math.PI * 2, a1 = ((i + 1 - g) / N) * Math.PI * 2, am = (a0 + a1) / 2;
    const out = [Math.cos(am), 0, Math.sin(am)], inn = out.map((v) => -v);
    const mt = i % 2 ? 'leather' : 'cloth', mb = i % 2 ? 'leatherDark' : 'clothDark';
    const flare = 1.3, lift = Math.abs(Math.sin(am)) * 0.02; // (un peu plus courtes devant et derrière)
    const A = ell(a0, 1.0, top), B = ell(a1, 1.0, top), C = ell(a1, flare, bot + lift), D = ell(a0, flare, bot + lift);
    quad('armor', A, B, C, D, out, 0, [mt, mt, mb, mb]);
    const k = 0.985, Ai = ell(a0, k, top), Bi = ell(a1, k, top), Ci = ell(a1, flare * k, bot + lift), Di = ell(a0, flare * k, bot + lift);
    quad('armor', Ai, Bi, Ci, Di, inn, 0, 'leatherDark');
  }
}
// La cape : courte, accrochée aux épaules, tombe dans le dos en plis (deux faces : le dessus rouge, l'envers plus sombre).
{
  const C = 8, R = 5, y0 = 1.52, y1 = 0.88;
  const at = (i, j) => {
    const u = i / C, v = j / R, y = y0 + (y1 - y0) * v;
    const half = 0.15 + 0.12 * Math.sqrt(v), x = (u - 0.5) * 2 * half; // (resserrée aux épaules, évasée en bas)
    const fold = 0.03 * v * Math.cos(u * Math.PI * 6); // (les plis)
    const z = -0.12 - 0.12 * v + fold - 0.035 * (1 - (2 * (u - 0.5)) ** 2) * v;
    return [x, y, z];
  };
  for (let i = 0; i < C; i++) for (let j = 0; j < R; j++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const mt = 'cloth', mb = j + 1 === R ? 'clothDark' : 'cloth';
    quad('armor', a, b, c, d, [0, 0.15, -1], 0, [mt, mt, mb, mb]);
    const k = (p) => [p[0], p[1], p[2] + 0.006];
    quad('armor', k(a), k(b), k(c), k(d), [0, 0, 1], 0, 'clothDark');
  }
  // l'attache : une barrette de bronze sur chaque épaule
  for (const sx of [-1, 1]) {
    const x = sx * 0.15, y = 1.535, z = -0.1;
    quad('armor', [x - 0.035, y, z - 0.02], [x + 0.035, y, z - 0.02], [x + 0.035, y, z + 0.05], [x - 0.035, y, z + 0.05], [0, 1, 0], 0, 'bronzeHi');
  }
}
// Le bouclier : un bord de bronze relevé, l'ombilic (bosse centrale) et un anneau peint.
{
  const { x: cx, y: cy, front, back, r } = SHIELD;
  const P = (a, rr, z) => [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z];
  const N = 8, rOut = r * 1.04, rIn = r * 0.86, zTop = front + 0.018;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, am = (a0 + a1) / 2;
    const out = [Math.cos(am), Math.sin(am), 0];
    quad('flag', P(a0, rOut, back - 0.004), P(a1, rOut, back - 0.004), P(a1, rOut, zTop), P(a0, rOut, zTop), out, 5, 'bronzeHi');
    quad('flag', P(a0, rOut, zTop), P(a1, rOut, zTop), P(a1, rIn, zTop), P(a0, rIn, zTop), [0, 0, 1], 5, 'bronzeHi');
    quad('flag', P(a0, rIn, zTop), P(a1, rIn, zTop), P(a1, rIn, front), P(a0, rIn, front), out.map((v) => -v), 5, 'bronze');
    quad('flag', P(a0, rOut, back - 0.004), P(a1, rOut, back - 0.004), P(a1, rIn, back - 0.004), P(a0, rIn, back - 0.004), [0, 0, -1], 5, 'bronze');
    // l'anneau peint (posé sur la face)
    quad('flag', P(a0, r * 0.62, front + 0.002), P(a1, r * 0.62, front + 0.002), P(a1, r * 0.5, front + 0.002), P(a0, r * 0.5, front + 0.002), [0, 0, 1], 5, 'paint');
  }
  // l'ombilic : un dôme à 8 pans
  const rings = [[0.105, front], [0.085, front + 0.035], [0.05, front + 0.058]], apex = [cx, cy, front + 0.066];
  for (let i = 0; i < N; i++) {
    const a0 = ((i + 0.5) / N) * Math.PI * 2, a1 = ((i + 1.5) / N) * Math.PI * 2, am = (a0 + a1) / 2;
    for (let j = 0; j < rings.length - 1; j++) {
      const [r0, z0] = rings[j], [r1, z1] = rings[j + 1];
      quad('flag', P(a0, r0, z0), P(a1, r0, z0), P(a1, r1, z1), P(a0, r1, z1), [Math.cos(am), Math.sin(am), 0.6], 5, 'bronzeHi');
    }
    const [r2, z2] = rings[rings.length - 1];
    tri('flag', P(a0, r2, z2), P(a1, r2, z2), apex, [0, 0, 1], 5, 'bronzeHi');
  }
  // la poignée, derrière
  const g0 = [cx - 0.13, cy - 0.02, back - 0.004], g1 = [cx + 0.13, cy - 0.02, back - 0.004];
  quad('flag', g0, g1, [g1[0], g1[1] + 0.05, g1[2] - 0.035], [g0[0], g0[1] + 0.05, g0[2] - 0.035], [0, -0.3, -1], 5, 'leather');
}
// La lance : un talon de bronze (sauroter) au pied de la hampe, et une bague sous le fer.
{
  const sx = 0.308, sz = 0.349, h = 0.014;
  const ring = (y0, y1, rr, m) => {
    const N = 6;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, am = (a0 + a1) / 2;
      quad('flag', [sx + Math.cos(a0) * rr, y0, sz + Math.sin(a0) * rr], [sx + Math.cos(a1) * rr, y0, sz + Math.sin(a1) * rr],
        [sx + Math.cos(a1) * rr, y1, sz + Math.sin(a1) * rr], [sx + Math.cos(a0) * rr, y1, sz + Math.sin(a0) * rr], [Math.cos(am), 0, Math.sin(am)], 3, m);
    }
  };
  ring(0.05, 0.26, h + 0.006, 'bronzeHi');
  ring(1.8, 1.85, h + 0.008, 'bronzeHi');
  for (let i = 0; i < 6; i++) { // la pointe du talon
    const a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2, rr = h + 0.006, am = (a0 + a1) / 2;
    tri('flag', [sx + Math.cos(a0) * rr, 0.05, sz + Math.sin(a0) * rr], [sx + Math.cos(a1) * rr, 0.05, sz + Math.sin(a1) * rr], [sx, 0.0, sz], [Math.cos(am), -1, Math.sin(am)], 3, 'bronzeHi');
  }
}

// ---- l'ombre cuite : rayons depuis chaque sommet, contre tout le modèle et le sol ----
const all = Object.values(parts).flat();
const T = all.map((t) => t.p);
function hit(o, d, maxD) {
  let best = maxD;
  if (d[1] < 0) { const s = -o[1] / d[1]; if (s > 0 && s < best) best = s; } // le sol (y = 0)
  for (const [a, b, c] of T) {
    const e1 = sub(b, a), e2 = sub(c, a);
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det, s = sub(o, a);
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv; if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv; if (v < 0 || u + v > 1) continue;
    const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
    if (tt > 1e-4 && tt < best) best = tt;
  }
  return best;
}
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const RAYS = 48, MAXD = 0.5;
const dirs = Array.from({ length: RAYS }, (_, i) => { // demi-sphère, distribution en cosinus (Fibonacci)
  const u = (i + 0.5) / RAYS, phi = i * 2.39996323, r = Math.sqrt(u);
  return [Math.cos(phi) * r, Math.sqrt(1 - u), Math.sin(phi) * r];
});
function frame(n) {
  const a = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; const l = Math.hypot(...t);
  const tt = t.map((v) => v / l), b = [n[1] * tt[2] - n[2] * tt[1], n[2] * tt[0] - n[0] * tt[2], n[0] * tt[1] - n[1] * tt[0]];
  return [tt, n, b];
}
for (const t of all) {
  const [a, b, c] = t.p, u = sub(b, a), v = sub(c, a);
  const n0 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n0) || 1, n = n0.map((x) => x / l);
  const [tx, ny, bz] = frame(n), rot = rnd() * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
  const cc = cen(t.p);
  t.ao = t.p.map((p) => {
    const o = [0, 1, 2].map((j) => p[j] * 0.8 + cc[j] * 0.2 + n[j] * 0.003); // (un peu vers le centre de la face : pas les arêtes)
    let occ = 0;
    for (const d0 of dirs) {
      const dx = d0[0] * cr - d0[2] * sr, dz = d0[0] * sr + d0[2] * cr;
      const d = [0, 1, 2].map((j) => tx[j] * dx + ny[j] * d0[1] + bz[j] * dz);
      const s = hit(o, d, MAXD);
      if (s < MAXD) occ += 1 - s / MAXD;
    }
    return occ / RAYS;
  });
}

// ---- écriture ----
const r3 = (x) => Math.round(x * 1000) / 1000;
const out = {};
for (const [k, list] of Object.entries(parts)) {
  const pos = [], walk = [], tint = [], uv = [];
  for (const t of list) for (let j = 0; j < 3; j++) {
    const p = t.p[j]; pos.push(...p.map(r3)); walk.push(t.w[j]);
    const m = MAT[t.m[j]], ao = 1 - Math.min(0.8, t.ao[j] * 1.6);
    const grad = 0.82 + 0.18 * Math.min(1, p[1] / 1.6); // (un peu plus sombre vers les pieds)
    tint.push(...m.c.map((c) => r3(c * ao * grad)), r3(m.s * (0.35 + 0.65 * ao)));
    if (t.uv) uv.push(...t.uv[j]); else if (k === 'skin') uv.push(0, 0);
  }
  out[k] = { pos, walk, tint, uv, n: list.length };
}
const f32 = (a) => `new Float32Array([${a.join(',')}])`;
const i8 = (a) => `new Int8Array([${a.join(',')}])`;
const tris = Object.values(out).reduce((s, o) => s + o.n, 0);
const src = `// Étape 793 : le GUERRIER DÉTAILLÉ — fabriqué par server/tools/warrior-hd.mjs à partir de WARRIOR (army-models.js), sans Blender :
// une matière par zone (sandales, jambières, cuisses, jupe à lanières, ceinture, cuirasse, épaulières, bras, brassards, mains, cou,
// casque, cimier, bouclier peint à bord de bronze et ombilic, hampe, fer, talon), une courte cape, l'ombre cuite et un léger
// dégradé. ${tris} triangles (WARRIOR : ${WARRIOR.skin.length / 9 + WARRIOR.flag.length / 9 + WARRIOR.armor.length / 9 + WARRIOR.helm.length / 9}). Même format que WARRIOR, plus tint (par sommet :
// couleur linéaire ombre comprise, et la part de reflet — 1 : métal ; ~0 : peau, tissu, cuir). Ne pas modifier à la main.
export const WARRIOR_HD = {
${Object.entries(out).map(([k, o]) => `  ${k}: ${f32(o.pos)},`).join('\n')}
  uv: { skin: ${f32(out.skin.uv)} },
  walk: { ${Object.entries(out).map(([k, o]) => `${k}: ${i8(o.walk)}`).join(', ')} },
  tint: { ${Object.entries(out).map(([k, o]) => `${k}: ${f32(o.tint)}`).join(', ')} },
  hip: ${WARRIOR.hip},
};
`;
writeFileSync(path.join(DIR, 'warrior-hd-model.js'), src);
console.log('WARRIOR_HD', tris, 'triangles ;', Object.entries(out).map(([k, o]) => `${k} ${o.n}`).join(', '), ';', (src.length / 1024).toFixed(0), 'Ko');
