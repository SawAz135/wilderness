// WILDERNESS — véhicules : barque à rames, voilier, bateau à moteur, hydroglisseur, quad.
// Chaque engin est modelé ici, pièce par pièce : coques lissées section par section (bandes de peinture exactes à la
// flottaison, bouchain vif des coques planantes, vaigrage intérieur, membrures, plat-bord), gréement et voiles qui se
// gonflent ou faseyent, avirons qui plongent et se mettent à plat, hors-bord qui pivote, hélice carénée, roues suspendues.
// Les bateaux flottent sur la houle réelle de l'océan (quatre points de mesure → pilonnement, tangage, roulis), s'échouent
// sur le sable, dérivent dans le courant de la Claire et laissent un sillage d'écume ; le quad a une suspension par roue,
// sent les pentes, décolle sur les bosses et cale dans l'eau profonde.
// Ils apparaissent quand le destin les donne (étiquettes barque, voilier, bateauMoteur, hydroglisseur, quad, ou l'âge
// industriel), amarrés aux pontons et aux quais, ou devant le foyer pour le quad. À deux : un pilote et un passager ;
// la pose du pilote voyage dans la présence réseau, le stationnement est partagé et sauvegardé.
import * as THREE from 'three';
import { Kit, kitMaterials, TILE } from './kit.js';
import { Avatar } from './avatar.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { SEA, BOUNDS } from './world.js';
import { U } from './shaders.js';
import { clamp, lerp, smooth } from './noise.js';
import { COLORS } from './avatar.js';

export const TYPES = ['barque', 'voilier', 'bateauMoteur', 'hydroglisseur', 'quad'];
const BOTH = (1 << L_NEAR) | (1 << L_FAR);
const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };

// ------------------------------------------------------------------ fiches techniques
// L longueur, B largeur, draft tirant d'eau (sous la flottaison), vmax (m/s), Fn poussée nominale (m/s²), grip
// résistance latérale (quille), cam3 : distance et hauteur de la vue extérieure
export const SPEC = {
  barque: { name: 'Barque', verb: 'Ramer', kind: 'boat', L: 4.3, B: 1.46, draft: 0.3, vmax: 3.1, Fn: 0.95, grip: 3.2, cam3: [6.5, 2.3], unit: 'kn', look0: -0.36 },
  voilier: { name: 'Voilier', verb: 'Prendre la barre', kind: 'boat', L: 7.4, B: 2.5, draft: 1.35, vmax: 4.8, Fn: 1.0, grip: 5.5, cam3: [13, 4.2], unit: 'kn', look0: -0.22 },
  bateauMoteur: { name: 'Bateau à moteur', verb: 'Piloter', kind: 'boat', L: 6.3, B: 2.35, draft: 0.55, vmax: 14, Fn: 3.4, grip: 3.4, cam3: [10, 3.4], unit: 'kn', look0: -0.27 },
  hydroglisseur: { name: 'Hydroglisseur', verb: 'Piloter', kind: 'boat', L: 5.4, B: 2.5, draft: 0.16, vmax: 19, Fn: 4.2, grip: 1.0, cam3: [10.5, 3.8], unit: 'kn', look0: -0.24 },
  quad: { name: 'Quad', verb: 'Piloter', kind: 'land', L: 2.1, B: 1.2, draft: 0, vmax: 12.5, Fn: 5.2, grip: 9, cam3: [5.6, 2.2], unit: 'kmh', look0: -0.26 },
};

// ------------------------------------------------------------------ petits outils de géométrie
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mirror = (G) => G.map(r => r.map(p => [-p[0], p[1], p[2]]));
function kitAt(seed = 7) { const K = new Kit(seed); K.at(0, 0, 0, 0); K.baseY = -100; return K; }   // pas d'occlusion de pied de mur
// normales lissées d'une grille (rangées i × colonnes j), différences centrées ; repli sur un voisin si la maille s'écrase
function gridNormals(G, flip) {
  const ni = G.length, nj = G[0].length, N = [];
  for (let i = 0; i < ni; i++) {
    N[i] = [];
    for (let j = 0; j < nj; j++) {
      const du = sub(G[Math.min(ni - 1, i + 1)][j], G[Math.max(0, i - 1)][j]);
      const dv = sub(G[i][Math.min(nj - 1, j + 1)], G[i][Math.max(0, j - 1)]);
      let n = cross(du, dv); if (flip) n = [-n[0], -n[1], -n[2]];
      const l = Math.hypot(n[0], n[1], n[2]);
      N[i][j] = l > 1e-7 ? [n[0] / l, n[1] / l, n[2] / l] : null;
    }
  }
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) if (!N[i][j]) {
    let f = null;
    for (let d = 1; d < Math.max(ni, nj) && !f; d++) f = (N[i][j + d] || N[i][j - d] || (N[i + d] && N[i + d][j]) || (N[i - d] && N[i - d][j])) || null;
    N[i][j] = f || [0, 1, 0];
  }
  return N;
}
// surface lisse à partir d'une grille ; UV en mètres cumulés (le bordage suit la longueur de la coque)
function surf(K, k, G, col, flip, o = {}) {
  const b = K.B(k), T = TILE[k] || 2, ni = G.length, nj = G[0].length, g = o.glow || 0, N = gridNormals(G, flip);
  const Uc = [], Vc = [];
  for (let i = 0; i < ni; i++) {
    Uc[i] = []; Vc[i] = [];
    for (let j = 0; j < nj; j++) { Uc[i][j] = i ? Uc[i - 1][j] + dist(G[i][j], G[i - 1][j]) : 0; Vc[i][j] = j ? Vc[i][j - 1] + dist(G[i][j], G[i][j - 1]) : 0; }
  }
  const C = typeof col === 'function' ? col : () => col;
  const ord = flip ? [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) for (const [a, c] of ord) {
    const p = G[i + a][j + c], n = N[i + a][j + c];
    K.vx(b, p[0], p[1], p[2], n[0], n[1], n[2], Uc[i + a][j + c] / T, Vc[i + a][j + c] / T, C(i + a, j + c), g);
  }
}
// triangle plat orienté vers « want » (normale imposée)
function tri(K, k, a, b, c, want, col) {
  const n = cross(sub(b, a), sub(c, a));
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) K.tri(k, a, c, b, { col }); else K.tri(k, a, b, c, { col });
}
function toGroup(K, M, o = {}) {
  const g = new THREE.Group();
  for (const key in K.stages[0]) {
    const b = K.stages[0][key]; if (!b.p.length) continue;
    const m = new THREE.Mesh(Kit.geometry(b), M[b.k]); m.castShadow = o.shadow !== false; m.receiveShadow = true; g.add(m);
  }
  return g;
}
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// ------------------------------------------------------------------ coques
// H : L, B, D (franc-bord au maître-couple), kd (creux de quille sous la flottaison), rise (relèvement d'étrave), tr (largeur
// du tableau, 0..1), shape 0 ronde · 1 en V à bouchain vif · 2 fond plat, sharp (finesse de l'étrave), stem/fore/aft (profil de quille)
function hullDef(H) {
  const hbAt = (s) => H.B / 2 * (s < 0.55 ? Math.pow(Math.sin(Math.min(1, s / 0.55) * Math.PI / 2), H.sharp ?? 0.7) : lerp(1, H.tr, Math.pow((s - 0.55) / 0.45, 1.6)));
  const sheerAt = (s) => H.D + H.rise * Math.pow(1 - s, 2.2) + 0.05 * s * s;
  const keelAt = (s) => lerp(H.stem ?? 0.12, -H.kd, smooth(0, H.fore ?? 0.3, s)) + H.kd * (H.aft ?? 0.25) * smooth(0.6, 1, s);
  const c = H.chine ?? 0.5, dr = H.dead ?? 0.28;
  const shp = (a) => {
    if (H.shape === 1) return a < c ? [a / c * 0.9, a / c * dr] : [0.9 + (a - c) / (1 - c) * 0.1, dr + (a - c) / (1 - c) * (1 - dr)];
    if (H.shape === 2) return a < 0.55 ? [a / 0.55 * 0.94, a / 0.55 * 0.03] : [0.94 + (a - 0.55) / 0.45 * 0.06, 0.03 + (a - 0.55) / 0.45 * 0.97];
    return [Math.pow(Math.sin(a * Math.PI / 2), 0.55), 1 - Math.cos(a * Math.PI / 2)];
  };
  const pt = (s, a) => { const hb = hbAt(s), sh = sheerAt(s), k = keelAt(s), [xa, ya] = shp(a); return [hb * xa, k + (sh - k) * ya, -H.L / 2 + s * H.L]; };
  const aAtY = (s, y) => {
    if (y === -Infinity || y <= keelAt(s)) return 0;
    if (y === Infinity || y >= sheerAt(s)) return 1;
    let lo = 0, hi = 1;
    for (let it = 0; it < 24; it++) { const m = (lo + hi) / 2; if (pt(s, m)[1] < y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const sAt = (i, NS) => Math.pow(i / NS, 1.18);      // postes resserrés vers l'étrave (là où la forme tourne)
  const chineA = H.shape === 1 ? c : H.shape === 2 ? 0.55 : null;
  // demi-largeur extérieure à la hauteur y au poste s
  const halfAt = (s, y) => pt(s, aAtY(s, y))[0];
  return { H, hbAt, sheerAt, keelAt, pt, aAtY, sAt, chineA, halfAt, NS: 22 };
}
// bordé extérieur en bandes de peinture (de la quille au plat-bord) ; coupure nette au bouchain
function hullSkin(K, D, bands) {
  const NS = D.NS;
  let y0 = -Infinity;
  for (const Bd of bands) {
    const y1 = Bd.to ?? Infinity;
    const ranges = [];
    for (let i = 0; i <= NS; i++) {
      const s = D.sAt(i, NS), a0 = D.aAtY(s, y0), a1 = D.aAtY(s, y1);
      if (D.chineA !== null) { const m = clamp(D.chineA, a0, a1); ranges.push([[a0, m], [m, a1]]); } else ranges.push([[a0, a1]]);
    }
    for (let part = 0; part < ranges[0].length; part++) {
      let span = 0; for (const r of ranges) span = Math.max(span, r[part][1] - r[part][0]);
      if (span < 1e-4) continue;
      const NJ = clamp(Math.round(span * 16), 2, 10), G = [];
      for (let i = 0; i <= NS; i++) { const s = D.sAt(i, NS), [a0, a1] = ranges[i][part], row = []; for (let j = 0; j <= NJ; j++) row.push(D.pt(s, lerp(a0, a1, j / NJ))); G.push(row); }
      surf(K, Bd.k, G, Bd.col, true); surf(K, Bd.k, mirror(G), Bd.col, false);
    }
    y0 = y1;
  }
}
// vaigrage (bordé intérieur, décalé de l'épaisseur) ; renvoie la grille tribord intérieure
function innerSkin(K, D, th, k, col, s0 = 0, s1 = 1) {
  const NS = D.NS, NJ = 10, G = [];
  for (let i = 0; i <= NS; i++) { const s = D.sAt(i, NS), row = []; for (let j = 0; j <= NJ; j++) row.push(D.pt(s, j / NJ)); G.push(row); }
  const N = gridNormals(G, true), In = G.map((r, i) => r.map((p, j) => [Math.max(0, p[0] - N[i][j][0] * th), p[1] - N[i][j][1] * th, p[2] - N[i][j][2] * th]));
  const keep = In.filter((r, i) => { const s = D.sAt(i, NS); return s >= s0 - 1e-6 && s <= s1 + 1e-6; });
  if (k) { surf(K, k, keep, col, false); surf(K, k, mirror(keep), col, true); }
  return { outer: G, inner: In };
}
// plat-bord : lisse posée sur le bordé, de l'extérieur à l'intérieur ; liston extérieur (bourrelet de défense)
function gunwale(K, Sk, k, col, w = 0.02, strakeCol = null) {
  const G = Sk.outer.map((r, i) => { const o = r[r.length - 1], n = Sk.inner[i][Sk.inner[i].length - 1]; return [[o[0] + w * 0.6, o[1] + 0.03, o[2]], [n[0] - w * 0.3, n[1] + 0.03, n[2]]]; });
  surf(K, k, G, col, true); surf(K, k, mirror(G), col, false);
  const lip = Sk.outer.map((r) => { const o = r[r.length - 1]; return [[o[0] + w * 0.6, o[1] + 0.03, o[2]], [o[0] + w * 0.6, o[1] - 0.02, o[2]]]; });
  surf(K, k, lip, col, false); surf(K, k, mirror(lip), col, true);
  if (strakeCol) for (const sgn of [1, -1]) for (let i = 1; i < Sk.outer.length - 1; i++) {
    const a = Sk.outer[i][Sk.outer[i].length - 2], b = Sk.outer[i + 1][Sk.outer[i + 1].length - 2];
    K.beam(k, sgn * (a[0] + 0.025), a[1], a[2], sgn * (b[0] + 0.025), b[1], b[2], 0.05, { col: strakeCol, seg: 6, caps: false });
  }
}
// tableau arrière (et sa face intérieure pour les coques ouvertes)
function transom(K, D, k, col, Sk = null, inCol = null) {
  const s = 1, NJ = 12, pts = []; for (let j = 0; j <= NJ; j++) pts.push(D.pt(s, j / NJ));
  const zc = pts[0][2], cy = (pts[0][1] + pts[NJ][1]) / 2, c = [0, cy, zc + 0.002];
  for (const sg of [1, -1]) for (let j = 0; j < NJ; j++) tri(K, k, c, [pts[j][0] * sg, pts[j][1], zc + 0.002], [pts[j + 1][0] * sg, pts[j + 1][1], zc + 0.002], [0, 0, 1], col);
  K.quad(k, [-pts[NJ][0], pts[NJ][1], zc], [pts[NJ][0], pts[NJ][1], zc], [pts[NJ][0], pts[NJ][1] + 0.03, zc + 0.002], [-pts[NJ][0], pts[NJ][1] + 0.03, zc + 0.002], { col });
  if (Sk && inCol) {
    const r = Sk.inner[Sk.inner.length - 1], z = r[0][2] - 0.004, ci = [0, (r[0][1] + r[r.length - 1][1]) / 2, z];
    for (const sg of [1, -1]) for (let j = 0; j < r.length - 1; j++) tri(K, k, ci, [r[j][0] * sg, r[j][1], z], [r[j + 1][0] * sg, r[j + 1][1], z], [0, 0, -1], inCol);
  }
}
// pont bombé entre les deux plats-bords, du poste s0 au poste s1
function deck(K, D, s0, s1, k, col, camber = 0.05, lift = 0.02, inset = 0) {
  const NS = 14, NJ = 8, G = [];
  for (let i = 0; i <= NS; i++) {
    const s = lerp(s0, s1, i / NS), hb = Math.max(0, D.hbAt(s) - inset), sh = D.sheerAt(s), z = -D.H.L / 2 + s * D.H.L, row = [];
    for (let j = 0; j <= NJ; j++) { const u = j / NJ * 2 - 1; row.push([u * hb, sh + lift + camber * (1 - u * u) * Math.min(1, hb / 0.6), z]); }
    G.push(row);
  }
  surf(K, k, G, col, false);
  return G;
}
// plancher plat suivant la forme de la coque à la hauteur y
function sole(K, D, y, s0, s1, th, k, col) {
  const NS = 14, G = [];
  for (let i = 0; i <= NS; i++) {
    const s = lerp(s0, s1, i / NS), w = Math.max(0.05, D.halfAt(s, y) - th - 0.01), z = -D.H.L / 2 + s * D.H.L;
    G.push([[w, y, z], [-w, y, z]]);
  }
  surf(K, k, G, col, true);
}
// masque d'eau : un couvercle invisible au ras du plat-bord qui empêche la mer d'apparaître à l'intérieur de la coque
function waterLid(D, Sk, drop = 0.03) {
  const pos = [], src = Sk ? Sk.inner : null;
  const NS = D.NS;
  const row = (i) => { if (src) { const p = src[i][src[i].length - 1]; return [Math.max(0, p[0] - 0.01), p[1] - drop, p[2]]; } const s = D.sAt(i, NS); return [Math.max(0, D.hbAt(s) - 0.02), D.sheerAt(s) - drop, -D.H.L / 2 + s * D.H.L]; };
  for (let i = 0; i < NS; i++) {
    const a = row(i), b = row(i + 1);
    pos.push(-a[0], a[1], a[2], a[0], a[1], a[2], b[0], b[1], b[2], -a[0], a[1], a[2], b[0], b[1], b[2], -b[0], b[1], b[2]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, LID_MAT); m.renderOrder = 5; m.layers.mask = BOTH; return m;
}
const LID_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
// membrures : couples régulièrement espacés contre le vaigrage
function frames(K, Sk, every, col) {
  for (let i = 2; i < Sk.inner.length - 1; i += every) {
    const r = Sk.inner[i];
    for (const sg of [1, -1]) for (let j = 0; j < r.length - 1; j += 2) {
      const a = r[j], b = r[Math.min(r.length - 1, j + 2)];
      K.beam('wood', sg * Math.max(0, a[0] - 0.02), a[1] + 0.015, a[2], sg * Math.max(0, b[0] - 0.02), b[1] + 0.015, b[2], 0.045, { col });
    }
  }
}

// ------------------------------------------------------------------ cordages et tiges tendus entre deux points (mis à jour à chaque image)
const _Y = new THREE.Vector3(0, 1, 0), _X = new THREE.Vector3(1, 0, 0), _rv = new THREE.Vector3();
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3(), _vd = new THREE.Vector3(), _ve = new THREE.Vector3(), _vf = new THREE.Vector3(), _vg = new THREE.Vector3(), _vh = new THREE.Vector3();
class Rope {
  constructor(parent, r, col, rough = 0.85, metal = 0) {
    const g = new THREE.CylinderGeometry(r, r, 1, 7, 1, true); g.translate(0, 0.5, 0);
    this.m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal }));
    this.m.layers.mask = BOTH; this.m.castShadow = true; parent.add(this.m);
  }
  set(a, b) { const d = _rv.subVectors(b, a), l = d.length(); this.m.position.copy(a); this.m.quaternion.setFromUnitVectors(_Y, d.multiplyScalar(1 / (l || 1))); this.m.scale.set(1, l || 1e-3, 1); }
}

// ------------------------------------------------------------------ voiles (maillage déformable)
class Sail {
  // luff(v) → point du guindant ; chord(v) → corde (vecteur du guindant vers la chute) ; NU × NV mailles
  constructor(M, luff, chord, NU = 7, NV = 11, col = [0.95, 0.94, 0.9]) {
    this.luff = luff; this.chord = chord; this.NU = NU; this.NV = NV;
    const n = (NU + 1) * (NV + 1);
    this.pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2), cl = new Float32Array(n * 3), glow = new Float32Array(n), idx = [];
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const i = v * (NU + 1) + u, L = luff(v / NV), C = chord(v / NV);
      uv[i * 2] = u / NU * Math.hypot(C[0], C[1], C[2]) / 3; uv[i * 2 + 1] = L[1] / 3;
      const batten = [0.22, 0.44, 0.66, 0.86].some(b => Math.abs(v / NV - b) < 0.5 / NV) && u > 0 ? 0.86 : 1;
      const k = (0.96 + 0.04 * Math.sin(u * 1.7 + v)) * batten;
      cl[i * 3] = col[0] * k; cl[i * 3 + 1] = col[1] * k; cl[i * 3 + 2] = col[2] * k;
      if (u < NU && v < NV) { const a = i, b = i + 1, c = i + NU + 1, d = i + NU + 2; idx.push(a, b, d, a, d, c); }
    }
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    g.setIndex(idx);
    this.geo = g; this.mesh = new THREE.Mesh(g, M.fabric); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.shape(0, 0, 0);
  }
  // depth : creux (signé : côté sous le vent), flap : faseyement 0..1, t : temps
  shape(depth, flap, t) {
    const { NU, NV } = this;
    for (let v = 0; v <= NV; v++) {
      const fv = v / NV, L = this.luff(fv), C = this.chord(fv), cl = Math.hypot(C[0], C[1], C[2]) || 1;
      const nx = C[2] / cl, nz = -C[0] / cl;                      // normale horizontale à la corde
      for (let u = 0; u <= NU; u++) {
        const fu = u / NU, i = (v * (NU + 1) + u) * 3;
        // creux maximal au tiers avant, plus marqué en bas ; la chute vrille et faseye la première
        const bil = depth * cl * 0.14 * Math.pow(Math.sin(Math.PI * Math.pow(fu, 0.75)), 1.1) * (0.65 + 0.35 * (1 - fv));
        const rip = flap * fu * (Math.sin(t * 17 + fu * 9 + fv * 6) * 0.09 + Math.sin(t * 29 + fu * 15) * 0.04) * cl * 0.35;
        const off = bil + rip;
        this.pos[i] = L[0] + C[0] * fu + nx * off; this.pos[i + 1] = L[1] + C[1] * fu; this.pos[i + 2] = L[2] + C[2] * fu + nz * off;
      }
    }
    this.aPos.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
  }
}

// ------------------------------------------------------------------ modèles
// chaque constructeur renvoie { root : groupe du corps, parts : pièces animées, eye : œil du pilote, eye2 : passager,
// grips : [main gauche, main droite] (objets 3D que les mains serrent), lid, wakeW : largeur du sillage }
function oarModel(M, side) {
  // aviron : poignée vers l'intérieur, pelle à l'extérieur ; pivot = dame de nage
  const K = kitAt(31 + side), inb = 0.6, out = 1.9, s = side;     // side : +1 tribord (pelle vers +x)
  K.beam('wood', -s * inb, 0, 0, s * out, 0, 0, 0.045, { seg: 7, col: [0.78, 0.62, 0.42] });
  K.beam('wood', -s * inb, 0, 0, -s * (inb - 0.22), 0, 0, 0.05, { seg: 7, col: [0.45, 0.33, 0.22] });       // poignée patinée
  K.box('metal', s * 0.0, -0.035, 0, 0.12, 0.07, 0.06, { col: [0.25, 0.24, 0.22] });                          // cuir / bague de nage
  K.push(s * (out - 0.28), 0, 0); K.box('wood', 0, -0.075, 0, 0.56, 0.15, 0.018, { col: [0.82, 0.66, 0.45] }); K.box('wood', s * 0.25, -0.075, 0, 0.06, 0.15, 0.02, { col: [0.2, 0.35, 0.36] }); K.pop();
  const g = new THREE.Group(), body = toGroup(K, M); g.add(body); g.rotation.order = 'YZX';
  const grip = new THREE.Object3D(); grip.position.set(-s * (inb - 0.1), 0, 0); g.add(grip);
  const tip = new THREE.Object3D(); tip.position.set(s * (out - 0.05), -0.08, 0); g.add(tip);
  return { g, grip, tip };
}
function buildBarque(M) {
  const H = { L: 4.3, B: 1.46, D: 0.4, kd: 0.28, rise: 0.22, tr: 0.48, shape: 0, sharp: 0.85, stem: 0.16, fore: 0.3, aft: 0.25 };
  const D = hullDef(H), K = kitAt(11), paint = [0.14, 0.33, 0.35], wood = [0.76, 0.58, 0.4];
  hullSkin(K, D, [{ to: 0.02, k: 'wood', col: [0.2, 0.15, 0.11] }, { to: 0.085, k: 'wood', col: [0.9, 0.88, 0.82] }, { k: 'wood', col: paint }]);
  const Sk = innerSkin(K, D, 0.03, 'wood', wood);
  gunwale(K, Sk, 'wood', [0.46, 0.33, 0.22], 0.02, [0.86, 0.83, 0.76]);
  transom(K, D, 'wood', paint, Sk, [0.7, 0.53, 0.37]);
  frames(K, Sk, 2, [0.6, 0.45, 0.3]);
  sole(K, D, -0.15, 0.14, 0.93, 0.03, 'wood', [0.6, 0.46, 0.32]);
  const zOf = (s) => -H.L / 2 + s * H.L;
  // bancs : avant, nage, arrière (banc en U)
  for (const [s, y] of [[0.3, 0.2], [0.56, 0.24]]) { const w = D.halfAt(s, y) - 0.03; K.box('wood', 0, y, zOf(s), w * 2, 0.045, 0.24, { col: [0.68, 0.52, 0.35] }); K.box('wood', 0, -0.14, zOf(s), 0.06, y + 0.14, 0.06, { col: [0.55, 0.4, 0.27] }); }
  { const s = 0.88, y = 0.22, w = D.halfAt(s, y) - 0.03; K.box('wood', 0, y, zOf(s), w * 2, 0.045, 0.34, { col: [0.68, 0.52, 0.35] }); for (const sg of [-1, 1]) K.box('wood', sg * (w - 0.12), y, zOf(0.75), 0.22, 0.045, 0.5, { col: [0.68, 0.52, 0.35] }); }
  // dames de nage, taquet, bout lové, écope, lanterne
  const sOar = 0.44, yG = D.sheerAt(sOar) + 0.03;
  for (const sg of [-1, 1]) { const x = sg * (D.hbAt(sOar) - 0.02); K.cyl('metal', x, yG, zOf(sOar), 0.016, 0.016, 0.09, 6, { col: [0.62, 0.5, 0.3] }); K.beam('metal', x - 0.03, yG + 0.09, zOf(sOar), x + 0.03, yG + 0.09, zOf(sOar), 0.015, { col: [0.62, 0.5, 0.3] }); }
  K.box('metal', 0, D.sheerAt(0.04) + 0.02, zOf(0.04), 0.05, 0.04, 0.14, { col: [0.55, 0.45, 0.3] });
  for (let r = 0; r < 4; r++) K.cyl('fabric', 0.02, -0.14 + r * 0.035, zOf(0.17), 0.17 - r * 0.02, 0.17 - r * 0.02, 0.03, 12, { col: [0.72, 0.62, 0.45] });
  K.cyl('metal', -0.32, -0.15, zOf(0.8), 0.1, 0.12, 0.16, 9, { col: [0.5, 0.42, 0.3] });
  K.cyl('metal', 0.36, 0.25, zOf(0.92), 0.06, 0.06, 0.16, 8, { col: [0.2, 0.2, 0.2] }); K.cyl('glass', 0.36, 0.28, zOf(0.92), 0.045, 0.045, 0.1, 8, { col: [1, 0.85, 0.6] });
  const root = toGroup(K, M);
  const oarL = oarModel(M, -1), oarR = oarModel(M, 1);
  for (const [o, sg] of [[oarL, -1], [oarR, 1]]) { at(o.g, sg * (D.hbAt(sOar) - 0.02), yG + 0.07, zOf(sOar)); root.add(o.g); }
  oarL.g.position.y += 0.012;     // les poignées se croisent sans se toucher
  const lid = waterLid(D, Sk); root.add(lid);
  return { D, root, parts: { oarL, oarR }, eye: [0, 1.02, zOf(0.53)], eye2: [0, 0.98, zOf(0.86)], seat: [0, 0.24, zOf(0.56)], seat2: [0, 0.22, zOf(0.88)], grips: [oarL.grip, oarR.grip], lid, wakeW: 0.7, bow: zOf(0), stern: zOf(1) };
}
function buildVoilier(M) {
  const H = { L: 7.4, B: 2.5, D: 0.82, kd: 0.42, rise: 0.36, tr: 0.7, shape: 0, sharp: 0.9, stem: 0.32, fore: 0.36, aft: 0.12 };
  const D = hullDef(H), K = kitAt(12), white = [0.93, 0.93, 0.9], teak = [0.66, 0.5, 0.32], navy = [0.07, 0.11, 0.24];
  hullSkin(K, D, [{ to: 0.0, k: 'plain', col: [0.52, 0.13, 0.1] }, { to: 0.1, k: 'paint', col: navy }, { to: D.H.D - 0.16, k: 'paint', col: white }, { to: D.H.D - 0.08, k: 'paint', col: [0.08, 0.32, 0.42] }, { k: 'paint', col: white }]);
  transom(K, D, 'paint', white);
  const zOf = (s) => -H.L / 2 + s * H.L;
  // pont en teck : plage avant pleine largeur, passavants le long du cockpit
  deck(K, D, 0, 0.62, 'wood', teak, 0.06);
  const cz0 = zOf(0.62), cz1 = zOf(0.985), cw = 0.72, fl = 0.36;
  for (const sg of [-1, 1]) {
    const G = []; for (let i = 0; i <= 10; i++) { const s = lerp(0.62, 1, i / 10), z = zOf(s), hb = D.hbAt(s), sh = D.sheerAt(s) + 0.02; G.push(sg > 0 ? [[hb, sh, z], [cw, sh + 0.02, z]] : [[-cw, sh + 0.02, z], [-hb, sh, z]]); }
    surf(K, 'wood', G, teak, true);
  }
  // cockpit (baignoire autovideuse) : fond, flancs intérieurs, hiloires, bancs, barre franche
  const shC = D.sheerAt(0.8);
  K.quad('plain', [-cw, fl, cz1], [cw, fl, cz1], [cw, fl, cz0], [-cw, fl, cz0], { col: [0.85, 0.85, 0.82] });
  K.quad('paint', [cw, fl, cz0], [cw, fl, cz1], [cw, shC + 0.04, cz1], [cw, shC + 0.04, cz0], { col: [0.88, 0.88, 0.85] });
  K.quad('paint', [-cw, fl, cz1], [-cw, fl, cz0], [-cw, shC + 0.04, cz0], [-cw, shC + 0.04, cz1], { col: [0.88, 0.88, 0.85] });
  K.quad('paint', [-cw, fl, cz0], [cw, fl, cz0], [cw, shC + 0.04, cz0], [-cw, shC + 0.04, cz0], { col: [0.88, 0.88, 0.85] });
  K.quad('paint', [cw, fl, cz1], [-cw, fl, cz1], [-cw, shC + 0.04, cz1], [cw, shC + 0.04, cz1], { col: [0.88, 0.88, 0.85] });
  for (const sg of [-1, 1]) { K.box('wood', sg * (cw - 0.2), 0.72, (cz0 + cz1) / 2 + 0.2, 0.4, 0.05, cz1 - cz0 - 0.9, { col: teak }); K.box('paint', sg * (cw - 0.2), fl, (cz0 + cz1) / 2 + 0.2, 0.4, 0.36, cz1 - cz0 - 0.9, { col: [0.86, 0.86, 0.83] }); K.box('wood', sg * (cw + 0.04), shC + 0.02, (cz0 + cz1) / 2, 0.06, 0.16, cz1 - cz0, { col: teak }); K.cyl('metal', sg * (cw + 0.04), shC + 0.18, cz0 + 0.5, 0.07, 0.06, 0.12, 12, { col: [0.7, 0.72, 0.74] }); }
  K.quad('wood', [-cw, D.sheerAt(1) + 0.03, zOf(1)], [cw, D.sheerAt(1) + 0.03, zOf(1)], [cw, D.sheerAt(1) + 0.03, cz1], [-cw, D.sheerAt(1) + 0.03, cz1], { col: teak });
  // rouf : cabine basse, hublots, mains courantes, descente
  const r0 = zOf(0.3), r1 = cz0, rw = 0.82, rh = 0.48, rb = D.sheerAt(0.45) + 0.04;
  K.box('paint', 0, rb, (r0 + r1) / 2, rw * 2, rh, r1 - r0, { col: white, topK: 'plain', topCol: [0.9, 0.9, 0.86] });
  for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) K.box('glass', sg * (rw + 0.003), rb + 0.2, r0 + 0.45 + i * 0.55, 0.01, 0.14, 0.3, { col: [0.25, 0.32, 0.38] });
  for (const sg of [-1, 1]) K.beam('wood', sg * (rw - 0.12), rb + rh + 0.06, r0 + 0.2, sg * (rw - 0.12), rb + rh + 0.06, r1 - 0.25, 0.04, { col: teak });
  K.box('wood', 0, rb + rh - 0.01, r1 - 0.38, 0.7, 0.06, 0.7, { col: teak });
  K.box('wood', 0, fl, cz0 + 0.003, 0.62, rb + rh - fl - 0.02, 0.02, { col: [0.55, 0.4, 0.26] });
  // mât, barres de flèche, haubans, étai, pataras, balcon, chandeliers, filières
  const zm = zOf(0.36), mTop = 10.6, mB = rb + rh;
  K.cyl('metal', 0, mB, zm, 0.075, 0.055, mTop - mB, 10, { col: [0.78, 0.79, 0.8] });
  K.beam('metal', -0.75, 5.8, zm, 0.75, 5.8, zm, 0.035, { seg: 6, col: [0.7, 0.71, 0.72] });
  const ms = D.sheerAt(0.4), hbm = D.hbAt(0.4) - 0.06;
  for (const sg of [-1, 1]) { K.beam('metal', 0, mTop - 0.3, zm, sg * 0.75, 5.8, zm, 0.012, { seg: 4, col: [0.6, 0.6, 0.62] }); K.beam('metal', sg * 0.75, 5.8, zm, sg * hbm, ms + 0.05, zm + 0.1, 0.012, { seg: 4, col: [0.6, 0.6, 0.62] }); K.beam('metal', 0, 5.6, zm, sg * hbm, ms + 0.05, zm + 0.9, 0.01, { seg: 4, col: [0.6, 0.6, 0.62] }); }
  const bowY = D.sheerAt(0) + 0.05, bowZ = zOf(0) + 0.1;
  K.beam('metal', 0, mTop - 0.9, zm, 0, bowY, bowZ, 0.012, { seg: 4, col: [0.6, 0.6, 0.62] });
  K.beam('metal', 0, mTop - 0.1, zm, 0, D.sheerAt(1) + 0.1, zOf(1) - 0.05, 0.012, { seg: 4, col: [0.6, 0.6, 0.62] });
  const rail = (pts) => { for (let i = 0; i < pts.length - 1; i++) K.beam('metal', ...pts[i], ...pts[i + 1], 0.025, { seg: 6, col: [0.78, 0.8, 0.82], caps: false }); };
  rail([[-0.45, D.sheerAt(0.1) + 0.62, zOf(0.1)], [-0.18, D.sheerAt(0.03) + 0.62, zOf(0.03)], [0.18, D.sheerAt(0.03) + 0.62, zOf(0.03)], [0.45, D.sheerAt(0.1) + 0.62, zOf(0.1)]]);
  for (const sg of [-1, 1]) {
    const st = [0.1, 0.32, 0.55, 0.78, 0.97].map(s => [sg * (D.hbAt(s) - 0.07), D.sheerAt(s), zOf(s)]);
    for (const p of st) K.beam('metal', p[0], p[1], p[2], p[0], p[1] + 0.62, p[2], 0.022, { seg: 6, col: [0.78, 0.8, 0.82] });
    for (const hgt of [0.62, 0.34]) for (let i = 0; i < st.length - 1; i++) K.beam('metal', st[i][0], st[i][1] + hgt, st[i][2], st[i + 1][0], st[i + 1][1] + hgt, st[i + 1][2], 0.007, { seg: 4, col: [0.55, 0.56, 0.58], caps: false });
  }
  // feux de navigation (bâbord rouge, tribord vert, poupe blanc)
  K.box('emit', -0.22, bowY + 0.05, zOf(0.03), 0.05, 0.05, 0.05, { col: [1, 0.1, 0.08], glow: 1 });
  K.box('emit', 0.22, bowY + 0.05, zOf(0.03), 0.05, 0.05, 0.05, { col: [0.1, 1, 0.3], glow: 1 });
  K.box('emit', 0, D.sheerAt(1) + 0.12, zOf(1) - 0.04, 0.05, 0.05, 0.05, { col: [1, 0.95, 0.85], glow: 1 });
  // quille à bulbe
  const ks = 0.44, kz = zOf(ks), ky = D.keelAt(ks) + 0.05;
  K.quad('paint', [0.06, ky, kz - 0.7], [0.06, ky, kz + 0.55], [0.05, -1.3, kz + 0.42], [0.05, -1.3, kz - 0.35], { col: [0.12, 0.12, 0.13] });
  K.quad('paint', [-0.06, ky, kz + 0.55], [-0.06, ky, kz - 0.7], [-0.05, -1.3, kz - 0.35], [-0.05, -1.3, kz + 0.42], { col: [0.12, 0.12, 0.13] });
  K.beam('paint', 0, -1.38, kz - 0.55, 0, -1.38, kz + 0.75, 0.22, { seg: 10, col: [0.1, 0.1, 0.11] });
  const root = toGroup(K, M);
  // safran + barre franche (animés)
  const rudder = new THREE.Group(); at(rudder, 0, D.sheerAt(1) - 0.05, zOf(0.985)); root.add(rudder);
  { const R = kitAt(13); R.quad('paint', [0.03, 0, 0.05], [0.03, 0, -0.35], [0.03, -1.35, -0.25], [0.03, -1.35, 0.12], { col: white }); R.quad('paint', [-0.03, 0, -0.35], [-0.03, 0, 0.05], [-0.03, -1.35, 0.12], [-0.03, -1.35, -0.25], { col: white });
    R.beam('wood', 0, 0.06, -0.1, 0, 0.18, -1.25, 0.06, { seg: 8, col: teak }); R.beam('metal', 0, 0.18, -1.25, 0.05, 0.28, -1.55, 0.025, { seg: 6, col: [0.15, 0.15, 0.15] });
    rudder.add(toGroup(R, M)); }
  const tiller = new THREE.Object3D(); tiller.position.set(0.05, 0.27, -1.5); tiller.rotation.set(0, 0, Math.PI / 2); rudder.add(tiller);
  // bôme et grand-voile
  const boomY = mB + 0.9, boomL = 3.4;
  const boom = new THREE.Group(); at(boom, 0, boomY, zm); root.add(boom);
  { const B = kitAt(14); B.beam('metal', 0, 0, 0.05, 0, 0, boomL, 0.09, { seg: 8, col: [0.75, 0.76, 0.78] }); B.box('metal', 0, -0.06, boomL - 0.05, 0.06, 0.08, 0.1, { col: [0.3, 0.3, 0.3] }); boom.add(toGroup(B, M)); }
  const main = new Sail(M, (v) => [0, v * (mTop - 0.5 - boomY), 0.08 * (1 - v)], (v) => [0, 0, (boomL - 0.15) * Math.pow(1 - v, 0.92) + 0.08]);
  boom.add(main.mesh);
  // barreur assis sur l'hiloire tribord : la main gauche tient la rallonge de barre, la droite le courant de l'écoute
  const tGrip = new THREE.Object3D(); root.add(tGrip);
  const sGrip = new THREE.Object3D(); root.add(sGrip);
  const ext = new Rope(root, 0.011, 0x1c1c1e, 0.5, 0.3);                       // rallonge (stick) en carbone
  const sheet1 = new Rope(root, 0.006, 0xd9d0b6), sheet1b = new Rope(root, 0.006, 0xd9d0b6), sheet2 = new Rope(root, 0.006, 0xd9d0b6), sheet3 = new Rope(root, 0.006, 0xd9d0b6);
  { const B = kitAt(18), bz = zm + boomL - 0.1; B.box('metal', 0, fl, bz - 0.04, 1.0, 0.05, 0.08, { col: [0.7, 0.71, 0.73] }); B.cyl('metal', 0, fl + 0.05, bz, 0.045, 0.04, 0.09, 10, { col: [0.2, 0.2, 0.22] }); B.cyl('plain', 0, fl + 0.14, bz, 0.035, 0.03, 0.05, 10, { col: [0.75, 0.2, 0.12] }); root.add(toGroup(B, M)); }
  // foc sur l'étai (axe incliné)
  const jib = new THREE.Group(); at(jib, 0, bowY + 0.1, bowZ + 0.15); root.add(jib);
  const stay = [0, mTop - 0.9 - (bowY + 0.1) - 0.5, zm - bowZ - 0.15];
  const jibS = new Sail(M, (v) => [stay[0] * v, stay[1] * v, stay[2] * v], (v) => { const l = 2.7 * Math.pow(1 - v, 0.95) + 0.05; return [0, -0.25 * (1 - v), l]; }, 6, 9);
  jib.add(jibS.mesh);
  const lid = waterLid(D, null, 0.05); root.add(lid);
  const hy = shC + 0.18, bz = zm + boomL - 0.1;
  return { D, root, parts: { rudder, boom, main, jib, jibS, tGrip, sGrip, ext, sheet1, sheet1b, sheet2, sheet3, boomY, boomZ: zm, boomL, block: new THREE.Vector3(0, fl + 0.16, bz), tRest: [0.4, hy + 0.5, zOf(0.797)], sRest: [0.84, hy + 0.46, zOf(0.797)] },
    eye: [0.68, hy + 0.8, zOf(0.855)], eye2: [-0.5, 1.52, zOf(0.7)], seat: [0.74, hy, zOf(0.875)], seat2: [-0.5, 0.74, zOf(0.7)], grips: [tGrip, sGrip], lid, wakeW: 1.1, bow: zOf(0), stern: zOf(1), mast: zm };
}
function wheelRim(K, x, y, z, r, k, col, w = 0.03, n = 18, axis = 'z', yaw = 0) {
  const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU; pts.push(axis === 'z' ? [x + Math.cos(a) * r, y + Math.sin(a) * r, z] : [x, y + Math.sin(a) * r, z + Math.cos(a) * r]); }
  for (let i = 0; i < n; i++) K.beam(k, ...pts[i], ...pts[i + 1], w, { seg: 6, col, caps: false });
}
function buildMoteur(M, era) {
  const H = { L: 6.3, B: 2.35, D: 0.78, kd: 0.42, rise: 0.3, tr: 0.92, shape: 1, chine: 0.5, dead: 0.32, sharp: 0.92, stem: 0.34, fore: 0.42, aft: 0.04 };
  const D = hullDef(H), K = kitAt(15), white = [0.94, 0.94, 0.92], blue = era >= 3 ? [0.05, 0.5, 0.62] : [0.07, 0.17, 0.36];
  hullSkin(K, D, [{ to: 0.0, k: 'plain', col: [0.42, 0.12, 0.1] }, { to: 0.09, k: 'paint', col: blue }, { to: D.H.D - 0.22, k: 'paint', col: white }, { to: D.H.D - 0.1, k: 'paint', col: blue }, { k: 'paint', col: white }]);
  const Sk = innerSkin(K, D, 0.035, 'paint', [0.9, 0.9, 0.87], 0.34, 1);
  transom(K, D, 'paint', white, Sk, [0.88, 0.88, 0.85]);
  const zOf = (s) => -H.L / 2 + s * H.L;
  gunwale(K, { outer: Sk.outer.slice(Math.round(0.33 * D.NS)), inner: Sk.inner.slice(Math.round(0.33 * D.NS)) }, 'paint', [0.86, 0.86, 0.84], 0.03, [0.2, 0.2, 0.22]);
  deck(K, D, 0, 0.36, 'paint', white, 0.08);
  K.quad('paint', [D.hbAt(0.36) - 0.04, D.sheerAt(0.36), zOf(0.36)], [-D.hbAt(0.36) + 0.04, D.sheerAt(0.36), zOf(0.36)], [-D.hbAt(0.36) + 0.04, 0.26, zOf(0.36)], [D.hbAt(0.36) - 0.04, 0.26, zOf(0.36)], { col: [0.88, 0.88, 0.85] });
  sole(K, D, 0.26, 0.36, 0.99, 0.035, 'plain', [0.8, 0.8, 0.77]);
  // console centrale, tableau de bord, pare-brise, volant, manette des gaz
  const cz = zOf(0.56);
  K.box('paint', 0, 0.26, cz, 0.78, 0.88, 0.62, { col: white });
  K.slab('paint', 0, 1.14, cz + 0.12, 0.74, 0.42, 0.04, -0.55, { col: [0.12, 0.12, 0.13] });
  for (const sg of [-1, 0, 1]) K.slab('glass', sg * 0.33, 1.2, cz - 0.24 + Math.abs(sg) * 0.05, sg ? 0.34 : 0.4, 0.48, 0.012, 0.9, { ry: -sg * 0.55, col: [0.55, 0.62, 0.66] });
  K.beam('metal', -0.52, 1.43, cz - 0.09, 0.52, 1.43, cz - 0.09, 0.022, { seg: 6, col: [0.8, 0.8, 0.82] });
  for (const sg of [-1, 1]) K.beam('metal', sg * 0.52, 1.43, cz - 0.09, sg * 0.5, 1.15, cz + 0.05, 0.02, { seg: 6, col: [0.8, 0.8, 0.82] });
  // siège pilote (leaning post), banquette arrière, rambarde de proue, taquets, feux
  const pz = zOf(0.72);
  K.box('paint', 0, 0.26, pz, 0.6, 0.5, 0.42, { col: white }); K.box('fabric', 0, 0.76, pz, 0.62, 0.16, 0.46, { col: [0.86, 0.82, 0.72] }); K.box('fabric', 0, 0.92, pz + 0.22, 0.62, 0.42, 0.1, { col: [0.86, 0.82, 0.72] });
  K.box('paint', 0, 0.26, zOf(0.93), 1.9, 0.36, 0.5, { col: white }); K.box('fabric', 0, 0.62, zOf(0.93), 1.9, 0.12, 0.5, { col: [0.86, 0.82, 0.72] }); K.box('fabric', 0, 0.74, zOf(0.97), 1.9, 0.34, 0.1, { col: [0.86, 0.82, 0.72] });
  for (const sg of [-1, 1]) { const st = [0.04, 0.14, 0.26, 0.36].map(s => [sg * (D.hbAt(s) - 0.08), D.sheerAt(s) + 0.05, zOf(s)]); for (const p of st) K.beam('metal', p[0], p[1], p[2], p[0], p[1] + 0.42, p[2], 0.025, { seg: 6, col: [0.82, 0.83, 0.85] }); for (let i = 0; i < st.length - 1; i++) K.beam('metal', st[i][0], st[i][1] + 0.42, st[i][2], st[i + 1][0], st[i + 1][1] + 0.42, st[i + 1][2], 0.03, { seg: 6, col: [0.82, 0.83, 0.85], caps: false }); }
  K.beam('metal', -0.05, D.sheerAt(0.04) + 0.47, zOf(0.04), 0.05, D.sheerAt(0.04) + 0.47, zOf(0.04), 0.03, { seg: 6, col: [0.82, 0.83, 0.85] });
  for (const sg of [-1, 1]) K.box('metal', sg * (D.hbAt(0.85) - 0.1), D.sheerAt(0.85) + 0.02, zOf(0.85), 0.05, 0.04, 0.2, { col: [0.8, 0.8, 0.82] });
  K.box('emit', -0.25, D.sheerAt(0.02) + 0.08, zOf(0.02), 0.05, 0.05, 0.06, { col: [1, 0.1, 0.08], glow: 1 }); K.box('emit', 0.25, D.sheerAt(0.02) + 0.08, zOf(0.02), 0.05, 0.05, 0.06, { col: [0.1, 1, 0.3], glow: 1 });
  K.cyl('metal', 0.9, D.sheerAt(1), zOf(0.99), 0.02, 0.02, 0.9, 6, { col: [0.8, 0.8, 0.82] }); K.cyl('emit', 0.9, D.sheerAt(1) + 0.9, zOf(0.99), 0.035, 0.035, 0.06, 8, { col: [1, 0.97, 0.9], glow: 1 });
  const root = toGroup(K, M);
  // volant (tourne avec la barre)
  // tableau de bord : compte-tours, loch, jauge, écran de carte ; aiguilles animées
  const dash = new THREE.Group(); at(dash, 0, 1.18, cz + 0.12); dash.rotation.x = 0.55; root.add(dash);
  const needles = [];
  { const G = kitAt(19), fc = era >= 3 ? [0.02, 0.05, 0.07] : [0.06, 0.06, 0.065];
    for (const [x, zz, r, kind] of [[-0.2, 0.06, 0.062, 'rpm'], [0.2, 0.06, 0.062, 'spd'], [-0.27, -0.1, 0.034, 'fuel'], [0.27, -0.1, 0.034, 'temp']]) {
      G.cyl('metal', x, 0, zz, r + 0.008, r + 0.006, 0.016, 18, { col: [0.78, 0.79, 0.8] });
      G.cyl('plain', x, 0.0165, zz, r, r, 0.002, 18, { col: fc });
      const n = kind === 'rpm' || kind === 'spd' ? 11 : 5;
      for (let i = 0; i < n; i++) { const a = -2.3 + i / (n - 1) * 4.6, red = kind === 'rpm' && i > 8; G.push(x, 0.019, zz, a); G.box('emit', 0, 0, -r * 0.8, 0.004, 0.002, r * 0.22, { col: red ? [1, 0.2, 0.1] : era >= 3 ? [0.4, 0.9, 1] : [1, 0.92, 0.75], glow: 0.55 }); G.pop(); }
      const nd = new THREE.Group(); at(nd, x, 0.022, zz); dash.add(nd);
      const NK = kitAt(20); NK.box('emit', 0, 0, -r * 0.4, 0.006, 0.003, r * 0.85, { col: [1, 0.35, 0.12], glow: 0.9 }); NK.cyl('metal', 0, 0, 0, 0.008, 0.008, 0.006, 8, { col: [0.2, 0.2, 0.2] });
      nd.add(toGroup(NK, M)); needles.push({ g: nd, kind });
    }
    // écran de carte (traceur), cerclé de noir
    G.box('plain', 0, 0, -0.06, 0.2, 0.02, 0.13, { col: [0.03, 0.03, 0.035] });
    G.box('emit', 0, 0.0205, -0.06, 0.18, 0.001, 0.11, { col: era >= 3 ? [0.15, 0.55, 0.75] : [0.12, 0.4, 0.55], glow: 0.45 });
    G.box('emit', 0.02, 0.0215, -0.05, 0.05, 0.001, 0.03, { col: [0.75, 0.68, 0.45], glow: 0.5 });
    G.box('emit', 0, 0.022, -0.06, 0.008, 0.001, 0.008, { col: [1, 0.3, 0.2], glow: 1 });
    // boutons et contacteur
    for (let i = 0; i < 4; i++) G.cyl('plain', -0.09 + i * 0.06, 0, 0.14, 0.012, 0.012, 0.012, 8, { col: [0.12, 0.12, 0.13] });
    G.cyl('metal', 0.33, 0, 0.12, 0.018, 0.018, 0.014, 10, { col: [0.7, 0.7, 0.72] });
    dash.add(toGroup(G, M)); }
  const wheel = new THREE.Group(); at(wheel, 0, 1.24, cz + 0.42); wheel.rotation.order = 'XYZ'; wheel.rotation.x = -0.55; root.add(wheel);
  const whl = new THREE.Group(); wheel.add(whl);
  { const W = kitAt(16); wheelRim(W, 0, 0, 0, 0.19, 'plain', [0.08, 0.08, 0.09], 0.032, 20); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Math.PI / 2; W.beam('metal', 0, 0, 0, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0, 0.02, { seg: 6, col: [0.75, 0.76, 0.78] }); } W.cyl('metal', 0, -0.03, 0, 0.04, 0.035, 0.06, 10, { col: [0.75, 0.76, 0.78], ry: 0 }); whl.add(toGroup(W, M)); }
  const gL = new THREE.Object3D(); gL.position.set(-0.18, 0.02, 0); whl.add(gL);
  const gR = new THREE.Object3D(); gR.position.set(0.18, 0.02, 0); whl.add(gR);
  const lever = new THREE.Group(); at(lever, 0.4, 1.1, cz + 0.48); root.add(lever);
  { const T = kitAt(17); T.box('metal', 0, -0.08, 0, 0.08, 0.1, 0.16, { col: [0.2, 0.2, 0.22] }); T.beam('metal', 0, 0, 0, 0, 0.24, 0, 0.025, { seg: 6, col: [0.75, 0.75, 0.78] }); T.cyl('plain', 0, 0.22, 0, 0.035, 0.035, 0.08, 8, { col: [0.08, 0.08, 0.08] }); lever.add(toGroup(T, M)); }
  const gT = new THREE.Object3D(); gT.position.set(0, 0.25, 0); gT.rotation.set(0, 0, Math.PI / 2); lever.add(gT);
  // moteur hors-bord (pivote avec la barre, hélice qui tourne)
  const motor = new THREE.Group(); at(motor, 0, D.sheerAt(1) - 0.08, zOf(1) + 0.18); root.add(motor);
  const prop = new THREE.Group();
  { const O = kitAt(18), cowl = era >= 3 ? [0.92, 0.93, 0.94] : [0.08, 0.08, 0.09];
    O.box('metal', 0, -0.06, -0.08, 0.22, 0.2, 0.14, { col: [0.25, 0.25, 0.27] });
    O.box('paint', 0, 0.0, 0.06, 0.46, 0.46, 0.56, { col: cowl }); O.box('paint', 0, 0.46, 0.06, 0.42, 0.1, 0.5, { col: cowl });
    O.box('paint', 0, 0.12, 0.06, 0.47, 0.05, 0.57, { col: era >= 3 ? [0.05, 0.6, 0.75] : [0.75, 0.12, 0.08] });
    O.box('metal', 0, -0.95, 0.04, 0.12, 0.95, 0.24, { col: [0.3, 0.3, 0.32] });
    O.box('metal', 0, -0.72, 0.02, 0.4, 0.025, 0.5, { col: [0.32, 0.32, 0.34] });
    O.beam('metal', 0, -0.98, -0.12, 0, -0.98, 0.32, 0.12, { seg: 10, col: [0.28, 0.28, 0.3] });
    motor.add(toGroup(O, M)); }
  at(prop, 0, -0.98, 0.38); motor.add(prop);
  { const P = kitAt(19); P.cyl('metal', 0, -0.06, 0, 0.05, 0.03, 0.12, 8, { col: [0.75, 0.72, 0.6] }); for (let i = 0; i < 3; i++) { P.push(0, 0, 0, i / 3 * TAU); P.slab('metal', 0.13, 0, 0, 0.2, 0.12, 0.012, 0.5, { col: [0.75, 0.72, 0.6] }); P.pop(); } const pg = toGroup(P, M); pg.rotation.x = Math.PI / 2; prop.add(pg); }
  const lid = waterLid(D, Sk, 0.04); root.add(lid);
  return { D, root, parts: { wheel: whl, lever, motor, prop, needles }, eye: [0, 1.66, zOf(0.69)], eye2: [0.55, 1.28, zOf(0.92)], seat: [0, 0.8, zOf(0.72)], seat2: [0.55, 0.62, zOf(0.93)], grips: [gL, gR], gripT: gT, lid, wakeW: 1.0, bow: zOf(0), stern: zOf(1) };
}
function buildHydro(M) {
  const H = { L: 5.4, B: 2.5, D: 0.52, kd: 0.14, rise: 0.3, tr: 1.0, shape: 2, sharp: 0.42, stem: 0.4, fore: 0.26, aft: 0 };
  const D = hullDef(H), K = kitAt(21), grey = [0.13, 0.14, 0.16], alu = [0.66, 0.68, 0.7], cyan = [0.15, 0.85, 1.0];
  hullSkin(K, D, [{ to: 0.08, k: 'metal', col: alu }, { to: D.H.D - 0.1, k: 'paint', col: grey }, { k: 'paint', col: [0.18, 0.19, 0.21] }]);
  transom(K, D, 'paint', grey);
  const zOf = (s) => -H.L / 2 + s * H.L;
  deck(K, D, 0, 1, 'plain', [0.22, 0.23, 0.25], 0.03, 0.01, 0);
  // liseré lumineux le long du plat-bord, phares avant
  for (const sg of [-1, 1]) for (let i = 2; i < 20; i++) { const s0 = i / 20, s1 = (i + 1) / 20; K.beam('emit', sg * (D.hbAt(s0) + 0.005), D.sheerAt(s0) - 0.06, zOf(s0), sg * (D.hbAt(s1) + 0.005), D.sheerAt(s1) - 0.06, zOf(s1), 0.025, { seg: 4, col: cyan, glow: 0.8 }); }
  for (const sg of [-1, 1]) K.box('emit', sg * 0.55, D.sheerAt(0.06) - 0.02, zOf(0.06), 0.32, 0.05, 0.05, { col: [0.95, 0.97, 1], glow: 1 });
  // banquette passager avant
  const dy = D.sheerAt(0.3) + 0.01;
  K.box('paint', 0, dy, zOf(0.3), 1.5, 0.3, 0.5, { col: [0.2, 0.21, 0.23] }); K.box('fabric', 0, dy + 0.3, zOf(0.3), 1.5, 0.1, 0.5, { col: [0.85, 0.86, 0.88] });
  // siège pilote surélevé sur son cadre
  const sz = zOf(0.6), sy = D.sheerAt(0.6);
  for (const sx of [-0.36, 0.36]) for (const ddz of [-0.3, 0.3]) K.beam('metal', sx, sy, sz + ddz, sx * 0.8, sy + 1.05, sz + ddz * 0.6, 0.05, { seg: 6, col: [0.7, 0.72, 0.75] });
  K.box('metal', 0, sy + 1.0, sz, 0.8, 0.06, 0.6, { col: [0.6, 0.62, 0.65] });
  K.box('fabric', 0, sy + 1.06, sz, 0.66, 0.14, 0.52, { col: [0.1, 0.1, 0.11] }); K.box('fabric', 0, sy + 1.2, sz + 0.27, 0.66, 0.6, 0.1, { col: [0.1, 0.1, 0.11] });
  K.box('metal', 0, sy + 0.45, sz - 0.55, 0.7, 0.04, 0.3, { col: [0.6, 0.62, 0.65] });
  // groupe propulseur et cage d'hélice
  const ez = zOf(0.8), cy = sy + 1.45, cz = zOf(0.93), cR = 1.25;
  K.box('metal', 0, sy, ez, 0.75, 0.7, 0.8, { col: [0.2, 0.21, 0.23] }); K.box('emit', 0, sy + 0.35, ez - 0.41, 0.5, 0.06, 0.02, { col: cyan, glow: 0.6 });
  K.cyl('metal', 0, sy + 0.7, ez + 0.2, 0.18, 0.12, 0.7, 10, { col: [0.3, 0.31, 0.33] });
  for (const off of [-0.1, 0.32]) wheelRim(K, 0, cy, cz + off, cR, 'metal', [0.72, 0.74, 0.77], 0.045, 24);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; K.beam('metal', Math.cos(a) * cR, cy + Math.sin(a) * cR, cz - 0.1, Math.cos(a) * cR, cy + Math.sin(a) * cR, cz + 0.32, 0.03, { seg: 4, col: [0.7, 0.72, 0.75] }); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; K.beam('metal', 0, cy, cz + 0.32, Math.cos(a) * cR, cy + Math.sin(a) * cR, cz + 0.32, 0.012, { seg: 4, col: [0.6, 0.62, 0.65] }); }
  for (const sx of [-0.9, 0.9]) K.beam('metal', sx, sy, cz - 0.3, sx * 0.7, cy - 0.95, cz - 0.1, 0.06, { seg: 6, col: [0.7, 0.72, 0.75] });
  const root = toGroup(K, M);
  const prop = new THREE.Group(); at(prop, 0, cy, cz + 0.05); root.add(prop);
  { const P = kitAt(22); P.cyl('paint', 0, -0.05, 0, 0.16, 0.05, 0.32, 12, { col: [0.85, 0.86, 0.88] }); for (let i = 0; i < 3; i++) { P.push(0, 0, 0, i / 3 * TAU); P.slab('paint', 0.62, 0.0, 0, 1.0, 0.2, 0.02, 0.32, { col: [0.1, 0.1, 0.11] }); P.pop(); } const pg = toGroup(P, M); pg.rotation.x = Math.PI / 2; prop.add(pg); }
  // disque de flou de l'hélice à haut régime
  const blur = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  blur.position.set(0, cy, cz + 0.05); root.add(blur);
  const rudders = [];
  for (const sx of [-0.45, 0.45]) { const r = new THREE.Group(); at(r, sx, cy - 0.6, cz + 0.55); const R = kitAt(23); R.box('metal', 0, 0, 0.15, 0.03, 1.2, 0.36, { col: [0.7, 0.72, 0.75] }); R.box('emit', 0, 1.18, 0.15, 0.035, 0.03, 0.36, { col: cyan, glow: 0.6 }); r.add(toGroup(R, M)); root.add(r); rudders.push(r); }
  // manche (gauche) et gaz (droite)
  const stick = new THREE.Group(); at(stick, -0.42, sy + 1.0, sz - 0.22); root.add(stick);
  { const T = kitAt(24); T.beam('metal', 0, 0, 0, 0, 0.7, -0.22, 0.03, { seg: 6, col: [0.6, 0.62, 0.65] }); T.cyl('plain', 0, 0.66, -0.21, 0.036, 0.036, 0.15, 8, { col: [0.08, 0.08, 0.08] }); T.cyl('metal', 0, -0.04, 0, 0.07, 0.06, 0.06, 10, { col: [0.2, 0.2, 0.22] }); stick.add(toGroup(T, M)); }
  const gS = new THREE.Object3D(); gS.position.set(0, 0.73, -0.21); gS.rotation.set(0, 0, Math.PI / 2); stick.add(gS);
  // console des gaz : colonne, pupitre lumineux
  { const C = kitAt(29); C.beam('metal', 0.42, sy + 0.9, sz - 0.1, 0.42, sy + 1.36, sz - 0.4, 0.035, { seg: 6, col: [0.6, 0.62, 0.65] }); C.box('plain', 0.42, sy + 1.33, sz - 0.42, 0.16, 0.05, 0.24, { col: [0.1, 0.1, 0.11] }); C.box('emit', 0.42, sy + 1.381, sz - 0.48, 0.1, 0.002, 0.07, { col: cyan, glow: 0.6 }); root.add(toGroup(C, M)); }
  const lever = new THREE.Group(); at(lever, 0.42, sy + 1.38, sz - 0.37); root.add(lever);
  { const T = kitAt(25); T.box('metal', 0, -0.04, 0, 0.08, 0.08, 0.2, { col: [0.2, 0.2, 0.22] }); T.beam('metal', 0, 0, 0, 0, 0.26, 0, 0.025, { seg: 6, col: [0.6, 0.62, 0.65] }); T.cyl('emit', 0, 0.24, 0, 0.035, 0.035, 0.06, 8, { col: cyan, glow: 0.5 }); lever.add(toGroup(T, M)); }
  const gT = new THREE.Object3D(); gT.position.set(0, 0.26, 0); gT.rotation.set(0, 0, Math.PI / 2); lever.add(gT);
  const lid = waterLid(D, null, 0.04); root.add(lid);
  return { D, root, parts: { prop, blur, rudders, stick, lever }, eye: [0, sy + 1.95, sz - 0.04], eye2: [0.35, dy + 1.05, zOf(0.3)], seat: [0, sy + 1.2, sz], seat2: [0.35, dy + 0.4, zOf(0.3)], grips: [gS, gT], lid, wakeW: 1.2, bow: zOf(0), stern: zOf(1) };
}
function buildQuad(M, era) {
  const K = kitAt(26), body = era >= 3 ? [0.9, 0.91, 0.92] : [0.3, 0.36, 0.18], dark = [0.1, 0.1, 0.11], frame = [0.22, 0.22, 0.24];
  const glow = era >= 3 ? [0.2, 0.9, 1] : [1, 0.95, 0.8];
  // châssis tubulaire
  for (const sx of [-0.28, 0.28]) { K.beam('metal', sx, 0.38, -0.75, sx, 0.38, 0.72, 0.05, { seg: 6, col: frame }); K.beam('metal', sx, 0.38, -0.55, sx, 0.68, -0.4, 0.045, { seg: 6, col: frame }); K.beam('metal', sx, 0.38, 0.5, sx, 0.66, 0.42, 0.045, { seg: 6, col: frame }); }
  for (const z of [-0.7, -0.1, 0.65]) K.beam('metal', -0.28, 0.38, z, 0.28, 0.38, z, 0.045, { seg: 6, col: frame });
  // carrosserie : garde-boue enveloppants, réservoir, selle, phare, feux
  const fender = (zc, sgn) => { const G = []; for (let i = 0; i <= 10; i++) { const t = lerp(-1.25, 1.35, i / 10) * sgn, row = []; for (const x of [0.62, 0.3, -0.3, -0.62]) row.push([x, 0.32 + Math.cos(t) * 0.42 + (Math.abs(x) > 0.5 ? -0.03 : 0.02), zc + Math.sin(t) * 0.42]); G.push(row); } return G; };
  for (const [zc, sg] of [[-0.62, 1], [0.62, -1]]) { const G = fender(zc, sg); surf(K, 'paint', G, body, sg > 0); surf(K, 'paint', G.map(r => r.map(p => [p[0], p[1] - 0.015, p[2]])), dark, sg < 0); }
  K.box('paint', 0, 0.62, -0.18, 0.5, 0.26, 0.5, { col: body });
  K.box('fabric', 0, 0.74, 0.3, 0.42, 0.14, 0.8, { col: [0.08, 0.08, 0.09] }); K.box('fabric', 0, 0.86, 0.3, 0.36, 0.04, 0.7, { col: [0.12, 0.12, 0.13] });
  K.box('paint', 0, 0.62, -0.88, 0.5, 0.2, 0.14, { col: body }); K.box('emit', 0, 0.68, -0.955, 0.32, 0.08, 0.02, { col: glow, glow: 1 });
  K.box('emit', 0, 0.72, 0.98, 0.2, 0.05, 0.02, { col: [1, 0.08, 0.05], glow: 0.7 });
  // porte-bagages avant et arrière
  for (const [z0, z1, y] of [[-1.05, -0.62, 0.86], [0.62, 1.02, 0.9]]) { for (const x of [-0.42, 0.42]) K.beam('metal', x, y, z0, x, y, z1, 0.025, { seg: 6, col: [0.15, 0.15, 0.16] }); for (let i = 0; i < 4; i++) { const z = lerp(z0, z1, i / 3); K.beam('metal', -0.42, y, z, 0.42, y, z, 0.022, { seg: 6, col: [0.15, 0.15, 0.16] }); } }
  K.box('wood', -0.18, 0.92, 0.82, 0.3, 0.22, 0.26, { col: [0.55, 0.42, 0.28] });
  // repose-pieds, échappement, crochet d'attelage
  for (const sx of [-0.42, 0.42]) K.box('metal', sx, 0.33, 0.05, 0.22, 0.03, 0.55, { col: [0.25, 0.25, 0.27] });
  K.beam('metal', 0.22, 0.5, -0.05, 0.3, 0.6, 0.95, 0.07, { seg: 8, col: [0.4, 0.38, 0.36] }); K.cyl('metal', 0.3, 0.62, 0.98, 0.05, 0.04, 0.06, 8, { col: [0.1, 0.1, 0.1] });
  K.cyl('metal', 0, 0.36, 1.06, 0.04, 0.04, 0.08, 8, { col: [0.2, 0.2, 0.2] });
  // moteur et transmission visibles sous la selle
  K.box('metal', 0, 0.32, 0.18, 0.34, 0.3, 0.42, { col: era >= 3 ? [0.25, 0.3, 0.35] : [0.32, 0.3, 0.28] });
  if (era < 3) for (let i = 0; i < 5; i++) K.box('metal', 0, 0.42 + i * 0.05, 0.02, 0.38, 0.015, 0.2, { col: [0.4, 0.38, 0.36] });
  else K.box('emit', 0, 0.52, 0.0, 0.36, 0.02, 0.06, { col: glow, glow: 0.6 });
  const root = toGroup(K, M);
  // guidon
  const bars = new THREE.Group(); at(bars, 0, 1.0, -0.46); root.add(bars);
  { const B = kitAt(27); B.beam('metal', 0, -0.25, 0.08, 0, 0.1, -0.02, 0.05, { seg: 6, col: frame }); B.beam('metal', -0.38, 0.14, 0.06, 0.38, 0.14, 0.06, 0.03, { seg: 8, col: [0.6, 0.6, 0.62] });
    for (const sx of [-1, 1]) { B.beam('rubber', sx * 0.3, 0.14, 0.06, sx * 0.42, 0.14, 0.06, 0.042, { seg: 8, col: [0.06, 0.06, 0.06] }); B.box('metal', sx * 0.25, 0.15, -0.04, 0.03, 0.02, 0.14, { col: [0.2, 0.2, 0.2] }); }
    B.box('plain', 0, 0.13, -0.02, 0.18, 0.06, 0.08, { col: [0.08, 0.08, 0.09] }); B.box('emit', 0, 0.165, -0.02, 0.12, 0.004, 0.05, { col: era >= 3 ? glow : [0.4, 1, 0.5], glow: 0.4 });
    bars.add(toGroup(B, M)); }
  const gL = new THREE.Object3D(); gL.position.set(-0.36, 0.14, 0.06); gL.rotation.set(0, 0, 0); bars.add(gL);
  const gR = new THREE.Object3D(); gR.position.set(0.36, 0.14, 0.06); bars.add(gR);
  // roues : pneus à crampons, jantes, moyeux ; pivot de direction à l'avant
  const wheels = [];
  for (const [x, z] of [[-0.55, -0.62], [0.55, -0.62], [-0.55, 0.62], [0.55, 0.62]]) {
    const W = kitAt(28), r = 0.32, w = 0.24;
    W.cyl('rubber', 0, -w / 2, 0, r, r, w, 20, { col: [0.07, 0.07, 0.075] });
    for (let i = 0; i < 16; i++) { W.push(0, 0, 0, i / 16 * TAU); W.box('rubber', r + 0.012, -w / 2 + 0.02, 0, 0.03, w - 0.04, 0.07, { col: [0.06, 0.06, 0.065], ry: (i % 2 ? 0.5 : -0.5) }); W.pop(); }
    W.cyl('metal', 0, -w / 2 - 0.004, 0, 0.18, 0.18, w + 0.008, 12, { col: era >= 3 ? [0.85, 0.86, 0.88] : [0.45, 0.45, 0.42] });
    W.cyl('metal', 0, w / 2, 0, 0.06, 0.05, 0.03, 8, { col: [0.2, 0.2, 0.2] });
    const steer = new THREE.Group(); at(steer, x, r, z); root.add(steer);
    const spin = new THREE.Group(); steer.add(spin);
    const tyre = toGroup(W, M); tyre.rotation.z = Math.PI / 2 * Math.sign(x); spin.add(tyre);
    wheels.push({ x, z, r, steer, spin, front: z < 0, y: r });
  }
  return { root, parts: { bars, wheels }, eye: [0, 1.54, 0.0], eye2: [0, 1.6, 0.72], seat: [0, 0.88, 0.26], seat2: [0, 0.9, 0.7], grips: [gL, gR], wakeW: 0, bow: -1, stern: 1 };
}

// ------------------------------------------------------------------ sillage d'écume (ruban élargi au fil du temps)
const WN = 44;
class Wake {
  constructor(scene, life = 9) {
    this.life = life; this.pts = []; this.t = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(WN * 3 * 3); this.uv = new Float32Array(WN * 3 * 2); this.al = new Float32Array(WN * 3);
    this.aP = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage); this.aA = new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage);
    this.aU = new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('uv', this.aU); g.setAttribute('aA', this.aA);
    const idx = []; for (let i = 0; i < WN - 1; i++) { const a = i * 3, b = (i + 1) * 3; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAmbient: U.uAmbient, uSunColor: U.uSunColor, uSunDir: U.uSunDir, uTime: U.uTime },
      transparent: true, depthWrite: false,
      vertexShader: `attribute float aA; varying float vA; varying vec2 vUv; varying vec3 vW;
        void main(){ vA = aA; vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uAmbient, uSunColor, uSunDir; uniform float uTime; varying float vA; varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float u = abs(vUv.x), age = vUv.y;
          vec2 p = vW.xz * 1.7 + vec2(uTime * 0.15, -uTime * 0.1);
          float foam = n(p) * 0.55 + n(p * 2.3 + 7.0) * 0.3 + n(p * 5.1 - 3.0) * 0.15;
          float arms = smoothstep(0.62, 0.9, u) * (1.0 - smoothstep(0.9, 1.0, u));            // les deux bras du sillage (Kelvin)
          float churn = pow(1.0 - u, 2.2) * (1.0 - smoothstep(0.0, 0.45, age));                // remous d'hélice derrière la poupe
          float a = (arms * 0.9 + churn * 1.2 + (1.0 - u) * 0.18) * smoothstep(0.25, 0.75, foam + churn * 0.4) * vA;
          if (a < 0.01) discard;
          vec3 light = uAmbient * 0.9 + uSunColor * max(uSunDir.y, 0.0) * 0.75 + 0.04;
          gl_FragColor = vec4(vec3(0.93, 0.96, 0.98) * light, clamp(a, 0.0, 0.85));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.layers.set(L_NEAR);
    this.mesh.visible = false; scene.add(this.mesh);
  }
  push(x, z, dx, dz, w, k, spread) { this.pts.unshift({ x, z, dx, dz, w, k, s: spread, t: this.t }); if (this.pts.length > WN) this.pts.length = WN; }
  update(dt, hAt) {
    this.t += dt;
    while (this.pts.length && this.t - this.pts[this.pts.length - 1].t > this.life) this.pts.pop();
    this.mesh.visible = this.pts.length > 1;
    if (!this.mesh.visible) return;
    for (let i = 0; i < WN; i++) {
      const P = this.pts[Math.min(i, this.pts.length - 1)], age = this.t - P.t, f = age / this.life, half = P.w + age * P.s;
      const rx = P.dz, rz = -P.dx;                // perpendiculaire au cap
      for (let k = 0; k < 3; k++) {
        const o = (k - 1) * half, x = P.x + rx * o, z = P.z + rz * o, j = i * 3 + k;
        this.pos[j * 3] = x; this.pos[j * 3 + 1] = hAt(x, z) + 0.05; this.pos[j * 3 + 2] = z;
        this.uv[j * 2] = k - 1; this.uv[j * 2 + 1] = f;
        this.al[j] = i < this.pts.length ? P.k * (1 - f) * Math.min(1, age * 3 + 0.3) : 0;
      }
    }
    this.aP.needsUpdate = this.aA.needsUpdate = this.aU.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ------------------------------------------------------------------ mains du pilote (première personne)
// avant-bras dans la manche, poing refermé sur la commande ; bras résolus en deux segments (épaule → coude → main)
class DriverArms {
  constructor(scene, world = false) {
    this.sleeve = new THREE.MeshStandardMaterial({ color: COLORS[0], roughness: 0.92 });
    this.skin = new THREE.MeshStandardMaterial({ color: 0xc58f6f, roughness: 0.6 });
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    const cap = (r) => { const g = new THREE.CapsuleGeometry(r, 1 - 2 * r, 4, 12); g.translate(0, 0.5, 0); return g; };
    this.arms = [-1, 1].map(s => {
      const up = new THREE.Mesh(cap(0.058), this.sleeve), fo = new THREE.Mesh(cap(0.046), this.sleeve);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), this.sleeve);
      const hand = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), this.skin); palm.scale.set(1.05, 0.8, 1.25); palm.position.set(0, 0, 0.035); hand.add(palm);
      const fist = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.019, 8, 14, Math.PI * 1.45), this.skin); fist.rotation.set(0, Math.PI / 2, -Math.PI * 0.2); fist.position.set(0, 0, 0); hand.add(fist);
      for (let i = 0; i < 4; i++) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 8, 6), this.skin); k.position.set(-0.035 + i * 0.023, 0.03, -0.012); hand.add(k); }
      const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.04, 4, 8), this.skin); th.position.set(s * 0.045, 0.02, 0.02); th.rotation.set(0.5, 0, s * 1.1); hand.add(th);
      // vue du siège : calque proche seul ; bras d'un corps vu de l'extérieur : les deux calques, avec ombre
      for (const m of [up, fo, cuff, ...hand.children]) { if (world) { m.layers.mask = (1 << L_NEAR) | (1 << L_FAR); m.castShadow = true; } else m.layers.set(L_NEAR); m.frustumCulled = false; }
      this.root.add(up, fo, cuff, hand);
      return { s, up, fo, cuff, hand };
    });
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._y = new THREE.Vector3(0, 1, 0);
  }
  style(color, gloves) { this.sleeve.color.setHex(COLORS[color % COLORS.length]); this.skin.color.setHex(gloves ? 0x3a2a1e : 0xc58f6f); }
  seg(m, a, b) { const d = this._c.subVectors(b, a), l = d.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(this._y, d.multiplyScalar(1 / (l || 1))); m.scale.set(1, l, 1); }
  // cam : caméra ; grips : [gauche, droite] (Object3D) ; free : main libre si null
  update(cam, grips) {
    this.root.visible = true;
    const R = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), Up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), F = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.arms.forEach((A, i) => {
      const g = grips[i];
      if (!g) { A.up.visible = A.fo.visible = A.cuff.visible = A.hand.visible = false; return; }
      A.up.visible = A.fo.visible = A.cuff.visible = A.hand.visible = true;
      const S = this._a.copy(cam.position).addScaledVector(R, A.s * 0.2).addScaledVector(Up, -0.3).addScaledVector(F, -0.06);
      const Hn = g.getWorldPosition(this._b);
      // deux segments de 0,31 et 0,29 m : coude vers le bas et l'extérieur
      const u = 0.31, f = 0.29, dv = new THREE.Vector3().subVectors(Hn, S); let d = dv.length();
      if (d > (u + f) * 0.995) { Hn.copy(S).addScaledVector(dv.normalize(), (u + f) * 0.995); d = (u + f) * 0.995; dv.subVectors(Hn, S); }
      const dir = dv.clone().normalize(), a = (u * u - f * f + d * d) / (2 * d), h = Math.sqrt(Math.max(0, u * u - a * a));
      const pole = new THREE.Vector3().copy(Up).multiplyScalar(-1).addScaledVector(R, A.s * 0.7); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const E = S.clone().addScaledVector(dir, a).addScaledVector(pole, h);
      this.seg(A.up, S, E); this.seg(A.fo, E, Hn);
      A.cuff.position.copy(Hn).lerp(E, 0.16); A.cuff.quaternion.copy(A.fo.quaternion);
      // la main prend l'orientation de la commande (axe de la prise = x local de l'objet), paume tournée vers le pilote
      g.getWorldQuaternion(this._q); A.hand.position.copy(Hn); A.hand.quaternion.copy(this._q);
      const toArm = E.clone().sub(Hn).normalize(), ax = new THREE.Vector3(1, 0, 0).applyQuaternion(this._q);
      const back = toArm.clone().addScaledVector(ax, -toArm.dot(ax)).normalize(), up2 = new THREE.Vector3().crossVectors(back, ax).normalize();
      const m = new THREE.Matrix4().makeBasis(ax, up2, back); A.hand.quaternion.setFromRotationMatrix(m);
    });
  }
  hide() { this.root.visible = false; }
}

// ------------------------------------------------------------------ un engin
class Vehicle {
  constructor(sys, type, x, z, yaw) {
    this.sys = sys; this.g = sys.g; this.type = type; this.S = SPEC[type];
    const era = this.g.destiny.era;
    this.era = era;
    const M = sys.M, b = type === 'barque' ? buildBarque(M) : type === 'voilier' ? buildVoilier(M) : type === 'bateauMoteur' ? buildMoteur(M, era) : type === 'hydroglisseur' ? buildHydro(M) : buildQuad(M, era);
    Object.assign(this, b);
    this.obj = new THREE.Group(); this.obj.add(this.root); this.obj.rotation.order = 'YXZ';
    this.obj.traverse(o => { if (o !== this.lid) o.layers.mask = BOTH; });
    sys.scene.add(this.obj);
    this.pos = new THREE.Vector3(x, 0, z); this.yaw = yaw; this.vx = 0; this.vz = 0; this.vf = 0; this.w = 0;
    this.heave = 0; this.hv = 0; this.pitch = 0; this.pv = 0; this.roll = 0; this.rv = 0;
    this.steer = 0; this.thr = 0; this.rpm = 0; this.spin = 0; this.charge = 1;
    this.driver = null; this.passenger = null; this.remote = null; this.rbuf = [];
    this.phL = 0; this.phR = Math.PI * 0.02; this.effL = 0; this.effR = 0; this.boomA = 0; this.boomV = 0; this.flap = 0; this.lastSide = 0;
    this.wake = this.S.kind === 'boat' ? new Wake(sys.scene, type === 'barque' ? 6 : 10) : null; this.wakeT = 0;
    this.sfx = null; this.fxT = 0; this.slamT = 0; this.scrapeT = 0;
    this.electric = type === 'hydroglisseur' || (era >= 3 && (type === 'bateauMoteur' || type === 'quad'));
    this.motorized = type === 'bateauMoteur' || type === 'hydroglisseur' || type === 'quad';
    if (this.S.kind === 'land') { this.wy = this.parts.wheels.map(() => 0); this.airV = 0; this.air = false; }
    this.settle(true);
  }
  fwd() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  right() { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; }
  // surface sous un point : la houle, ou le fond si la coque touche
  surfAt(x, z) {
    const W = this.g.world, wl = W.waterLevel(x, z), gh = W.height(x, z);
    const wave = wl === -Infinity ? -Infinity : (W.isSea(x, z) ? this.g.ocean.heightAt(x, z, U.uTime.value) : wl + Math.sin(U.uTime.value * 1.3 + x * 0.4 + z * 0.3) * 0.015);
    return { wave, ground: gh, y: Math.max(wave, gh + this.S.draft), touch: gh + this.S.draft > wave };
  }
  // pose immédiate sur l'eau ou le sol (création, stationnement)
  settle(hard) {
    if (this.S.kind === 'land') { this.landPose(0.016, hard); }
    else { const s = this.surfAt(this.pos.x, this.pos.z); this.pos.y = s.y; if (hard) { this.heave = 0; } }
    this.apply();
  }
  apply() {
    this.obj.position.set(this.pos.x, this.pos.y + this.heave, this.pos.z);
    this.obj.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
  // ---------------------------------------------------------------- flottaison (houle, échouage)
  float(dt, extraPitch = 0, extraRoll = 0, lift = 0) {
    const S = this.S, [fx, fz] = this.fwd(), [rx, rz] = this.right(), L = S.L * 0.4, B = S.B * 0.42, p = this.pos;
    const a = this.surfAt(p.x + fx * L, p.z + fz * L), b = this.surfAt(p.x - fx * L, p.z - fz * L);
    const c = this.surfAt(p.x - rx * B, p.z - rz * B), d = this.surfAt(p.x + rx * B, p.z + rz * B);
    const mean = (a.y + b.y + c.y + d.y) / 4;
    this.touch = (a.touch ? 1 : 0) + (b.touch ? 1 : 0) + (c.touch ? 1 : 0) + (d.touch ? 1 : 0);
    const tp = Math.atan2(a.y - b.y, 2 * L) + extraPitch, tr = Math.atan2(d.y - c.y, 2 * B) + extraRoll;
    // ressorts amortis : une coque lourde répond plus lentement
    const kH = S.L > 6 ? 18 : 30, kA = S.L > 6 ? 12 : 26, cH = S.L > 6 ? 5 : 7, cA = S.L > 6 ? 3.6 : 6;
    const ty = mean + lift - p.y;
    this.hv += (ty - this.heave) * kH * dt - this.hv * cH * dt; this.heave += this.hv * dt;
    this.pv += (tp - this.pitch) * kA * dt - this.pv * cA * dt; this.pitch += this.pv * dt;
    this.rv += (tr - this.roll) * kA * 0.8 * dt - this.rv * cA * 0.8 * dt; this.roll += this.rv * dt;
    this.pitch = clamp(this.pitch, -0.6, 0.6); this.roll = clamp(this.roll, -0.7, 0.7);
    return { bow: a, stern: b };
  }
  // ---------------------------------------------------------------- pilotage d'un bateau
  boatStep(dt, inp, me) {
    const S = this.S, g = this.g, p = this.pos, parked = !inp;          // amarré : voiles faseyantes, moteur coupé, ancré
    const marin = g.destiny.talent('marin') ? 1.15 : 1;
    let thrust = 0, wTarget = null, extraPitch = 0, extraRoll = 0, lift = 0;
    const steer = inp ? clamp(inp.moveX, -1, 1) : 0, thIn = inp ? clamp(-inp.moveZ, -1, 1) * (inp.sprint || Math.abs(inp.moveZ) > 0.9 ? 1 : 0.75) : 0;
    this.steer += (steer - this.steer) * (1 - Math.exp(-dt * 5));
    this.thr += (thIn - this.thr) * (1 - Math.exp(-dt * (this.type === 'voilier' ? 1.6 : 4)));
    const brake = inp && inp.jump;
    const drag = (v, F, vmax) => { const c1 = 0.08, c2 = Math.max(0.01, (F - c1 * vmax) / (vmax * vmax)); return c1 * v + c2 * v * Math.abs(v); };
    const vmax = S.vmax * marin * (this.electric && this.charge < 0.03 ? 0.35 : 1);
    const t = U.uTime.value;
    if (this.type === 'barque') {
      // nage face à l'avant (aviron poussé) : chaque aviron a sa cadence ; la différence fait tourner
      const eL = clamp(thIn + steer * 0.85, -1, 1), eR = clamp(thIn - steer * 0.85, -1, 1);
      this.effL += (eL - this.effL) * (1 - Math.exp(-dt * 6)); this.effR += (eR - this.effR) * (1 - Math.exp(-dt * 6));
      let FL = 0, FR = 0;
      for (const side of ['L', 'R']) {
        const e = side === 'L' ? this.effL : this.effR, key = 'ph' + side, ph0 = this[key];
        if (Math.abs(e) > 0.06) this[key] = (ph0 + dt * TAU * (0.62 + 0.28 * Math.abs(e)) * Math.sign(e) + TAU) % TAU;
        else { const tgt = Math.PI * 1.5, dph = wrap(tgt - ph0); this[key] = ph0 + dph * (1 - Math.exp(-dt * 3)); }
        const ph = this[key], drive = Math.sin(ph) > 0 ? Math.pow(Math.sin(ph), 1.3) : 0;
        const F = 1.75 * Math.abs(e) * drive * Math.sign(e); if (side === 'L') FL = F; else FR = F;
        // attaque : la pelle entre dans l'eau
        if (Math.abs(e) > 0.06 && Math.sign(Math.sin(ph0)) <= 0 && Math.sin(ph) > 0) this.sys.oarCatch(this, side, Math.abs(e), me);
      }
      thrust = (FL + FR) * 0.5;
      this.w += -(FL - FR) * 0.95 * dt; this.w *= Math.exp(-dt * 1.4);
      if (me) { g.body.drain(dt * (Math.abs(this.effL) + Math.abs(this.effR)) * 1.6); g.body.activity = Math.max(g.body.activity || 1, 1.7); if (g.body.stamina < 3) thrust *= 0.35; }
    } else if (this.type === 'voilier') {
      // vent réel (direction et force de la météo) : allure, rendement de la voile, gîte sous le vent
      const W = this.sys.wind, ws = W.s, wdx = W.x, wdz = W.z;          // wdx, wdz : vers où souffle le vent
      const [fx, fz] = this.fwd(), [rx, rz] = this.right();
      const fromX = -wdx, fromZ = -wdz, ang = Math.acos(clamp(fx * fromX + fz * fromZ, -1, 1));   // 0 : face au vent
      const lx = fromX * rx + fromZ * rz, side = lx >= 0 ? 1 : -1;                                // vent de tribord : +1
      const eff = smooth(0.55, 1.05, ang) * (1 - 0.36 * smooth(1.9, Math.PI, ang));
      const trim = parked ? 0 : this.thr >= 0 ? 0.3 + 0.7 * this.thr : 0;
      thrust = S.Fn * (0.35 + 1.15 * ws) * eff * trim * 1.2;
      this.allure = ang; this.windSide = side; this.eff = eff;
      if (this.thr < 0) thrust -= 0.4 * Math.sign(this.vf) * Math.min(1, Math.abs(this.vf));
      wTarget = -this.steer * 0.42 * clamp(Math.abs(this.vf) / 2.2, 0.1, 1) * (this.vf < -0.2 ? -1 : 1);
      extraRoll = side * (0.06 + 0.28 * (0.25 + ws) * eff * trim * Math.sin(ang));
      // bôme : bordée au près, choquée au portant ; au vent debout elle bat ; empannage = bascule brutale
      const luff = ang < 0.55 ? 1 - ang / 0.55 : 0, eased = this.thr < 0 ? 1 : 0;
      const bt = -side * (eased ? 1.35 : lerp(0.16, 1.3, smooth(0.7, Math.PI * 0.95, ang))) * (1 - luff * 0.85);
      if (this.lastSide && side !== this.lastSide && ang > 2.4 && Math.abs(this.vf) > 0.6) { this.boomV += -side * 3.5; this.sys.gybe(this, me); }
      this.lastSide = side;
      this.boomV += (bt - this.boomA) * 9 * dt - this.boomV * 3.2 * dt; this.boomA += this.boomV * dt;
      this.flap = parked ? 0.45 + 0.15 * Math.sin(t * 0.7) : Math.max(luff, eased * 0.9, 1 - smooth(0.05, 0.45, eff * trim * (0.25 + ws)));
    } else if (this.type === 'bateauMoteur') {
      const e = this.electric;
      this.rpm += ((parked ? 0 : Math.abs(this.thr) * 0.92 + 0.08) - this.rpm) * (1 - Math.exp(-dt * (e ? 6 : 2.6)));
      thrust = this.thr * S.Fn * (this.thr < 0 ? 0.45 : 1) * (this.electric && this.charge < 0.03 ? 0.35 : 1);
      wTarget = -this.steer * (0.85 * clamp(Math.abs(this.vf) / 4, 0.18, 1) * (this.vf < -0.3 ? -1 : 1) + 0.25 * Math.abs(this.thr));
      const pl = Math.abs(this.vf) / vmax, hump = Math.exp(-Math.pow((pl - 0.38) / 0.16, 2));
      extraPitch = 0.11 * hump + 0.025 * smooth(0.5, 1, pl); lift = 0.18 * smooth(0.35, 0.8, pl);
      extraRoll = clamp(this.w * this.vf * 0.02, -0.22, 0.22);
    } else if (this.type === 'hydroglisseur') {
      this.rpm += ((parked ? 0 : Math.max(0, this.thr) * 0.9 + 0.1) - this.rpm) * (1 - Math.exp(-dt * 4));
      thrust = Math.max(0, this.thr) * S.Fn * (this.charge < 0.03 ? 0.35 : 1);
      // le souffle de l'hélice frappe les gouvernes : on tourne même à l'arrêt
      wTarget = -this.steer * (0.3 + 1.05 * this.rpm) * (this.vf < -0.3 ? -1 : 1);
      const pl = Math.abs(this.vf) / vmax; extraPitch = 0.05 * Math.exp(-Math.pow((pl - 0.3) / 0.15, 2)); lift = 0.08 * smooth(0.25, 0.7, pl);
      extraRoll = clamp(this.w * this.vf * 0.012, -0.15, 0.15);
    }
    if (brake && this.type !== 'voilier') thrust -= Math.sign(this.vf) * Math.min(Math.abs(this.vf) * 3, 2.2);
    // vitesse : monde → axes du bateau ; poussée et traînée ; dérive amortie par la quille
    const [fx, fz] = this.fwd(), [rx, rz] = this.right();
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz;
    vf += (thrust - drag(vf, S.Fn, vmax)) * dt;
    vl *= Math.exp(-dt * S.grip * (this.touch ? 3 : 1));
    if (this.touch) vf *= Math.exp(-dt * (this.type === 'hydroglisseur' ? 0.9 : 2.5) * this.touch);
    if (wTarget !== null) this.w += (wTarget - this.w) * (1 - Math.exp(-dt * (this.type === 'voilier' ? 1.5 : 2.6)));
    if (this.touch >= 3 && this.type !== 'hydroglisseur') this.w *= Math.exp(-dt * 4);
    this.yaw = wrap(this.yaw + this.w * dt);
    const [fx2, fz2] = this.fwd(), [rx2, rz2] = this.right();
    this.vx = fx2 * vf + rx2 * vl; this.vz = fz2 * vf + rz2 * vl; this.vf = vf;
    // courant de la rivière
    const cur = parked ? null : g.player.currentAt(p.x, p.z);
    const cx = cur ? cur.x : 0, cz = cur ? cur.z : 0;
    // déplacement, avec refus d'avancer vers moins d'eau qu'il n'en faut (on peut toujours reculer vers le large)
    const nx = p.x + (this.vx + cx) * dt, nz = p.z + (this.vz + cz) * dt;
    const lead = vf >= 0 ? S.L * 0.45 : -S.L * 0.45;
    const cNow = this.clearance(p.x + fx2 * lead, p.z + fz2 * lead), cNew = this.clearance(nx + fx2 * lead, nz + fz2 * lead);
    const obstacle = this.obstacle(nx + fx2 * lead, nz + fz2 * lead) || this.obstacle(nx, nz);
    if ((cNew < -0.14 && cNew < cNow - 1e-4) || obstacle) {
      const hit = Math.abs(vf);
      this.vx *= -0.15; this.vz *= -0.15; this.vf *= -0.15;
      if (hit > 0.9) this.sys.bump(this, hit, obstacle ? 'thud' : 'scrape', me);
    } else { p.x = nx; p.z = nz; }
    const B = BOUNDS, m = 80; p.x = clamp(p.x, B.x0 + m, B.x1 - m); p.z = clamp(p.z, B.z0 + m, B.z1 - m);
    this.sys.separate(this);
    // flotter
    const f = this.float(dt, extraPitch, extraRoll, lift);
    const s = this.surfAt(p.x, p.z); p.y += (s.y - p.y) * Math.min(1, dt * 6);
    // tossage : la proue retombe dans une vague à grande vitesse
    this.slamT -= dt;
    if (Math.abs(vf) > 5 && this.pv < -0.9 && this.slamT < 0 && f.bow.wave > -Infinity) { this.slamT = 0.6; this.sys.slam(this, Math.min(1, Math.abs(this.pv) / 2) * Math.min(1, Math.abs(vf) / 12), me); }
    this.animate(dt, t);
    this.effects(dt, f);
  }
  // marge d'eau sous la quille à un point (négatif : la coque touche)
  clearance(x, z) {
    const W = this.g.world, wl = W.waterLevel(x, z), gh = W.height(x, z);
    if (this.type === 'hydroglisseur') { if (wl === -Infinity || wl < gh) { const sl = W.slope(x, z); return sl > 0.38 ? -1 : 0.05; } }
    if (wl === -Infinity) return -5;
    return wl - (gh + this.S.draft);
  }
  // ponton, quai, digue : on ne passe pas dessous
  obstacle(x, z) {
    const st = this.g.settle; if (!st) return false;
    const wy = SEA, top = st.supportAt(x, z, wy + 4);
    return top > -Infinity && top > this.pos.y - 0.8;
  }
  // ---------------------------------------------------------------- quad
  landPose(dt, hard) {
    const g = this.g, P = g.player, p = this.pos, [fx, fz] = this.fwd(), [rx, rz] = this.right();
    const hs = this.parts.wheels.map(Wh => { const x = p.x + rx * Wh.x - fx * Wh.z, z = p.z + rz * Wh.x - fz * Wh.z; return P.groundAt(x, z, p.y + 1.2); });
    const front = (hs[0] + hs[1]) / 2, rear = (hs[2] + hs[3]) / 2, left = (hs[0] + hs[2]) / 2, right = (hs[1] + hs[3]) / 2;
    const tp = Math.atan2(front - rear, 1.24), tr = Math.atan2(right - left, 1.1), ty = (front + rear) / 2;
    if (hard) { p.y = ty; this.pitch = tp; this.roll = tr; this.hv = 0; this.heave = 0; }
    return { hs, tp, tr, ty, slopeF: (front - rear) / 1.24 };
  }
  quadStep(dt, inp, me) {
    const S = this.S, g = this.g, W = g.world, p = this.pos;
    const steer = inp ? clamp(inp.moveX, -1, 1) : 0, thIn = inp ? clamp(-inp.moveZ, -1, 1) * (inp.sprint || Math.abs(inp.moveZ) > 0.9 ? 1 : 0.7) : 0;
    this.steer += (steer - this.steer) * (1 - Math.exp(-dt * 6));
    this.thr += (thIn - this.thr) * (1 - Math.exp(-dt * 5));
    const brake = inp && inp.jump;
    const pose = this.landPose(dt, false);
    // eau : le moteur cale au-delà de 60 cm
    const wl = W.waterLevel(p.x, p.z), depth = wl === -Infinity ? 0 : wl - pose.ty;
    const drown = depth > 0.6;
    const surf = g.player.surfaceAt(p.x, p.z, pose.ty, wl, W.slope(p.x, p.z));
    const grip = surf === 'glace' ? 1.2 : surf === 'neige' ? 3.5 : surf === 'eau' ? 2.5 : surf === 'roche' ? 7 : S.grip;
    this.surface = surf;
    this.rpm += ((drown ? 0.05 : Math.abs(this.thr) * 0.9 + 0.1) - this.rpm) * (1 - Math.exp(-dt * (this.electric ? 7 : 3.5)));
    const vmax = S.vmax * (this.electric && this.charge < 0.03 ? 0.35 : 1) * (surf === 'neige' ? 0.6 : surf === 'eau' ? 0.4 : 1);
    let a = 0;
    if (!this.air && !drown) {
      a = this.thr * S.Fn * (this.thr < 0 && this.vf > 0.5 ? 2.2 : this.thr < 0 ? 0.55 : 1);
      if (Math.abs(this.thr) > 0.05 && pose.slopeF * Math.sign(this.thr) > 0.9) { a *= 0.15; this.spinOut = 1; } else this.spinOut = 0;
      a -= 9.81 * Math.sin(Math.atan(pose.slopeF)) * 0.92;                                // la pente tire en arrière (ou pousse)
      a -= (0.25 * this.vf + 0.035 * this.vf * Math.abs(this.vf) * (6.5 / vmax));          // roulement et air
      if (brake) a -= Math.sign(this.vf) * Math.min(Math.abs(this.vf) * 4, 7);
    } else if (drown) a = -this.vf * 2.5 + (this.thr < -0.2 ? -1.1 : 0);
    const [fx, fz] = this.fwd(), [rx, rz] = this.right();
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz;
    vf += a * dt; if (Math.abs(vf) < 0.05 && Math.abs(this.thr) < 0.05) vf = 0;
    if (!this.air) vl *= Math.exp(-dt * grip * (brake ? 0.55 : 1));
    // direction (Ackermann simplifié) ; braquage réduit à haute vitesse
    const sa = this.steer * 0.55 * (1 - 0.55 * smooth(4, 12, Math.abs(vf)));
    if (!this.air) this.w = vf * Math.tan(sa) / 1.24 * -1; else this.w *= Math.exp(-dt * 0.5);
    this.yaw = wrap(this.yaw + this.w * dt);
    const [fx2, fz2] = this.fwd(), [rx2, rz2] = this.right();
    this.vx = fx2 * vf + rx2 * vl; this.vz = fz2 * vf + rz2 * vl; this.vf = vf;
    // déplacement et chocs (arbres, constructions, bâtiments, abris sous roche, autres engins)
    const ox = p.x, oz = p.z;
    p.x += this.vx * dt; p.z += this.vz * dt;
    const probe = new THREE.Vector3(p.x + fx2 * 0.7, pose.ty + 0.2, p.z + fz2 * 0.7), px0 = probe.x, pz0 = probe.z;
    g.veg.collide(probe, 0.55); g.build.collide(probe, 0.55); g.settle.collide(probe, 0.55); g.shelters.collide(probe, 0.55);
    const c = new THREE.Vector3(p.x, pose.ty + 0.2, p.z), cx0 = c.x, cz0 = c.z;
    g.veg.collide(c, 0.7); g.build.collide(c, 0.7); g.settle.collide(c, 0.7); g.shelters.collide(c, 0.7);
    const push = Math.hypot(probe.x - px0, probe.z - pz0) + Math.hypot(c.x - cx0, c.z - cz0);
    if (push > 0.01) {
      p.x += (probe.x - px0) + (c.x - cx0); p.z += (probe.z - pz0) + (c.z - cz0);
      if (Math.abs(vf) > 2.2) this.sys.bump(this, Math.abs(vf), 'crash', me);
      this.vx *= -0.25; this.vz *= -0.25; this.vf *= -0.25;
    }
    // eau profonde : on ne s'y engage pas plus loin
    // (un quad passe un gué d'une cinquantaine de centimètres ; au-delà, l'avant refuse d'avancer, et c'est à l'arrière de reculer)
    const dep = (x, z) => { const wl = W.waterLevel(x, z); return wl === -Infinity ? 0 : wl - Math.min(W.height(x, z), g.player.groundAt(x, z, wl + 2)); };
    const dir = Math.sign(vf) || 1, ax = fx2 * dir * 1.1, az = fz2 * dir * 1.1;
    const dn = Math.max(dep(p.x, p.z), dep(p.x + ax, p.z + az)), d0 = Math.max(dep(ox, oz), dep(ox + ax, oz + az));
    if (dn > 0.5 && dn > d0 + 1e-3) { p.x = ox; p.z = oz; this.vx *= -0.2; this.vz *= -0.2; this.vf *= -0.2; }
    const B = BOUNDS, m = 80; p.x = clamp(p.x, B.x0 + m, B.x1 - m); p.z = clamp(p.z, B.z0 + m, B.z1 - m);
    this.sys.separate(this);
    // suspension et vol : le châssis suit le sol, ou décolle quand le sol se dérobe
    const np = this.landPose(dt, false);
    const base = p.y + this.heave;
    if (!this.air && np.ty < base - 0.25 && Math.abs(vf) > 4) { this.air = true; this.airV = this.hv + Math.max(0, (base - np.ty) * 0) + 0.5; }
    if (this.air) {
      this.airV -= 9.81 * dt; this.heave += this.airV * dt;
      this.pitch += (np.tp * 0.3 - this.pitch) * dt * 0.8;
      if (p.y + this.heave <= np.ty) {
        const impact = -this.airV; this.air = false; this.heave = 0; p.y = np.ty; this.hv = -impact * 0.35; this.pv += -impact * 0.25;
        if (impact > 3) this.sys.land(this, impact, me);
      }
    } else {
      const ty = np.ty - p.y;
      p.y = np.ty; this.heave -= ty;                                 // garde la caisse continue, la suspension rattrape
      this.hv += (0 - this.heave) * 90 * dt - this.hv * 11 * dt; this.heave += this.hv * dt;
      this.pv += (np.tp - this.pitch) * 70 * dt - this.pv * 10 * dt; this.pitch += this.pv * dt;
      const lean = clamp(-this.w * vf * 0.012, -0.08, 0.08);
      this.rv += (np.tr + lean - this.roll) * 70 * dt - this.rv * 10 * dt; this.roll += this.rv * dt;
    }
    // les roues restent au contact du sol (débattement)
    const hs = np.hs;
    this.parts.wheels.forEach((Wh, i) => {
      const local = hs[i] - (p.y + this.heave) + Wh.z * Math.sin(this.pitch) - Wh.x * Math.sin(this.roll);
      const tgt = this.air ? -0.12 : clamp(local, -0.14, 0.12);
      this.wy[i] += (tgt - this.wy[i]) * (1 - Math.exp(-dt * 25));
    });
    this.drown = drown; this.depth = depth;
    this.animate(dt, U.uTime.value);
    this.effects(dt, null);
  }
  // ---------------------------------------------------------------- animation des pièces
  animate(dt, t) {
    const P = this.parts;
    if (this.type === 'barque') {
      for (const [o, ph, sg, e] of [[P.oarL, this.phL, -1, this.effL], [P.oarR, this.phR, 1, this.effR]]) {
        const drive = Math.sin(ph) > 0, sweep = 0.48 * Math.cos(ph) * (Math.abs(e) > 0.06 ? 1 : 0.4);
        const dip = drive ? 0.32 : 0.32 - 0.24 * Math.sin(ph - Math.PI) - 0.02;
        const feather = drive ? 0 : smooth(0, 0.35, Math.sin(ph - Math.PI)) * Math.PI / 2;
        o.g.rotation.y = sg * sweep; o.g.rotation.z = -sg * dip; o.g.rotation.x = sg * feather;
      }
    } else if (this.type === 'voilier') {
      P.boom.rotation.y = this.boomA; P.jib.rotation.y = this.boomA * 0.75;
      const th = this.steer * 0.35; P.rudder.rotation.y = th;
      if (this.near) {
        // rallonge de barre : articulée au bout de la barre franche, elle suit la main gauche du barreur
        const c = Math.cos(th), sn = Math.sin(th), R0 = P.rudder.position, A = _va, H = _vb, dv = _vc;
        A.set(R0.x + 0.05 * c - 1.55 * sn, R0.y + 0.28, R0.z - 0.05 * sn - 1.55 * c);
        H.set(P.tRest[0] - this.steer * 0.05, P.tRest[1], P.tRest[2]);
        dv.subVectors(H, A); const dl = dv.length() || 1; dv.multiplyScalar(1 / dl);
        P.tGrip.position.copy(A).addScaledVector(dv, Math.min(0.62, dl)); P.tGrip.quaternion.setFromUnitVectors(_X, dv);
        P.ext.set(A, _vd.copy(A).addScaledVector(dv, 0.78));
        // écoute : poulie en bout de bôme → palan sur le pont → courant dans la main droite (border = ramener la main)
        const bl = P.boomL - 0.08, B = _ve.set(Math.sin(this.boomA) * bl, P.boomY - 0.07, P.boomZ + Math.cos(this.boomA) * bl);
        P.sheet1.set(B, P.block); P.sheet1b.set(_vf.set(B.x + 0.03, B.y, B.z + 0.02), _vg.copy(P.block).add(_vh.set(0.03, 0, 0.02)));
        const tr = this.thr > 0 ? this.thr : 0, pull = Math.sin(t * 1.7) * 0.01 * tr;
        P.sGrip.position.set(P.sRest[0] - 0.03 * tr, P.sRest[1] + 0.05 * tr + pull, P.sRest[2] + 0.12 * tr);
        dv.subVectors(P.sGrip.position, P.block).normalize(); P.sGrip.quaternion.setFromUnitVectors(_X, dv);
        P.sheet2.set(P.block, P.sGrip.position);
        // le mou de l'écoute pend sous la main et se balance un peu
        P.sheet3.set(P.sGrip.position, _vd.set(P.sGrip.position.x - 0.12 + Math.sin(t * 1.3) * 0.03, P.block.y + 0.08, P.sGrip.position.z + 0.3 + Math.cos(t * 1.1) * 0.03));
      }
      const depth = (this.windSide || 1) * (1 - (this.flap || 0)) * (0.35 + 0.65 * Math.min(1, (this.eff || 0) * (0.4 + this.sys.wind.s)));
      if (this.near) { P.main.shape(-depth, this.flap || 0, t); P.jibS.shape(-depth * 0.9, Math.min(1, (this.flap || 0) * 1.2), t + 0.7); }
    } else if (this.type === 'bateauMoteur') {
      P.wheel.rotation.z = -this.steer * 2.4; P.lever.rotation.x = -this.thr * 0.6;
      if (this.near) for (const N of P.needles) {
        const v = N.kind === 'rpm' ? this.rpm : N.kind === 'spd' ? Math.abs(this.vf) / this.S.vmax : N.kind === 'fuel' ? (this.electric ? this.charge : 0.78) : 0.45 + 0.1 * this.rpm;
        N.cur = (N.cur ?? 0) + (clamp(v, 0, 1) - (N.cur ?? 0)) * (1 - Math.exp(-dt * 6));
        N.g.rotation.y = 2.3 - N.cur * 4.6 + (N.kind === 'rpm' && this.rpm > 0.05 ? Math.sin(t * 37) * 0.012 : 0);
      }
      P.motor.rotation.y = this.steer * 0.42;
      this.spin += dt * (this.thr >= 0 ? 1 : -1) * Math.min(this.rpm * 70, 28); P.prop.rotation.z = this.spin;
    } else if (this.type === 'hydroglisseur') {
      for (const r of P.rudders) r.rotation.y = this.steer * 0.55;
      P.stick.rotation.z = -this.steer * 0.35; P.lever.rotation.x = -Math.max(0, this.thr) * 0.7;
      this.spin += dt * Math.min(this.rpm * 55, 21); P.prop.rotation.z = this.spin;
      P.blur.material.opacity = smooth(0.35, 0.9, this.rpm) * 0.38;
    } else if (this.type === 'quad') {
      P.bars.rotation.y = -this.steer * 0.5;
      const sa = this.steer * 0.55 * (1 - 0.55 * smooth(4, 12, Math.abs(this.vf)));
      this.roll0 = (this.roll0 || 0) + dt * this.vf / 0.32 + (this.spinOut ? dt * 30 * Math.sign(this.thr) : 0);
      P.wheels.forEach((Wh, i) => { Wh.steer.position.y = Wh.y + this.wy[i]; Wh.steer.rotation.y = Wh.front ? -sa : 0; Wh.spin.rotation.x = -this.roll0; });
    }
  }
  // ---------------------------------------------------------------- éclaboussures, sillage, poussière
  effects(dt, f) {
    const g = this.g, fx = g.fx, p = this.pos, [fX, fZ] = this.fwd(), [rX, rZ] = this.right(), v = Math.abs(this.vf);
    if (!this.near) return;
    this.fxT -= dt;
    if (this.S.kind === 'boat') {
      const sx = p.x - fX * this.stern, sz = p.z - fZ * this.stern;
      if (this.wake) {
        this.wakeT -= dt;
        const inWater = !this.touch || this.touch < 3;
        if (v > 0.4 && inWater && this.wakeT < 0) { this.wakeT = 0.14; this.wake.push(sx, sz, fX, fZ, this.wakeW * 0.5, clamp(v / 6, 0.25, 1), 0.35 + v * 0.07); }
      }
      if (this.fxT < 0 && v > 1.2) {
        this.fxT = clamp(0.25 - v * 0.012, 0.04, 0.2);
        const wy = this.pos.y + this.heave + 0.02;
        // moustaches d'étrave
        const bx = p.x - fX * (this.bow - 0.6), bz = p.z - fZ * (this.bow - 0.6);
        for (const sg of [-1, 1]) for (let i = 0; i < Math.ceil(v / 4); i++) fx.emit(bx + rX * sg * 0.25, wy, bz + rZ * sg * 0.25, rX * sg * (0.8 + v * 0.18) + fX * v * 0.4, 0.6 + v * 0.1 + Math.random() * 0.6, rZ * sg * (0.8 + v * 0.18) + fZ * v * 0.4, { c: [0.85, 0.92, 0.97, 0.75], s: 0.03 + Math.random() * 0.04, k: 3, l: 0.7 + Math.random() * 0.4, d: 0.6 });
        // gerbe de poupe (hélice) et embruns portés par le vent
        if (this.motorized && v > 4) { for (let i = 0; i < 3; i++) fx.emit(sx - fX * 0.4 + (Math.random() - 0.5) * 0.4, wy + 0.1, sz - fZ * 0.4 + (Math.random() - 0.5) * 0.4, -fX * v * 0.25 + (Math.random() - 0.5), 1.2 + Math.random() * 2 * (v / 14), -fZ * v * 0.25 + (Math.random() - 0.5), { c: [0.9, 0.95, 0.98, 0.7], s: 0.04 + Math.random() * 0.05, k: 3, l: 0.9, d: 0.5 }); fx.dust(sx - fX, wy, sz - fZ, 1, 0.5 + v * 0.03, [0.9, 0.94, 0.97], 0.5); }
        if (this.type === 'hydroglisseur' && this.rpm > 0.4) fx.dust(sx - fX * 2.2, wy + 0.3, sz - fZ * 2.2, 2, 0.7, [0.88, 0.92, 0.95], 1.2);
      }
      if (this.touch && v > 0.8 && this.fxT < 0.05 && Math.random() < 0.3) fx.dust(p.x, this.pos.y - 0.1, p.z, 2, 0.5, [0.75, 0.68, 0.52], 1.2);
    } else {
      if (this.fxT < 0 && (v > 2 || this.spinOut) && !this.air) {
        this.fxT = clamp(0.2 - v * 0.012, 0.04, 0.2);
        const s = this.surface, col = s === 'neige' ? [0.95, 0.96, 0.98] : s === 'eau' ? [0.85, 0.9, 0.95] : s === 'gravier' || s === 'roche' ? [0.6, 0.58, 0.54] : s === 'foret' ? [0.42, 0.36, 0.26] : [0.62, 0.55, 0.42];
        for (const Wh of this.parts.wheels.slice(2)) {
          const x = p.x + rX * Wh.x - fX * Wh.z, z = p.z + rZ * Wh.x - fZ * Wh.z;
          if (s === 'eau') fx.splash(x, this.pos.y + 0.1, z, 4, 0.5 + v * 0.05);
          else fx.dust(x - fX * 0.3, this.pos.y + 0.1, z - fZ * 0.3, 1 + (this.spinOut ? 2 : 0), 0.45 + v * 0.03, col, 0.4);
        }
      }
    }
  }
  // ---------------------------------------------------------------- engin piloté par le partenaire : pose interpolée
  remoteStep(dt) {
    const b = this.rbuf; if (!b.length) return;
    const tNow = performance.now() - 120;
    let A = b[0], Bq = b[0];
    for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= tNow) { A = b[i - 1]; Bq = b[i]; break; }
    const last = b[b.length - 1];
    let x, y, z, yaw, pitch, roll;
    if (tNow >= last.t) {
      const age = Math.min(0.3, (tNow - last.t) / 1000), [fx, fz] = [-Math.sin(last.yaw), -Math.cos(last.yaw)];
      x = last.x + fx * last.v * age; z = last.z + fz * last.v * age; y = last.y; yaw = last.yaw; pitch = last.pitch; roll = last.roll;
    } else {
      const k = clamp((tNow - A.t) / Math.max(1, Bq.t - A.t), 0, 1);
      x = lerp(A.x, Bq.x, k); y = lerp(A.y, Bq.y, k); z = lerp(A.z, Bq.z, k); yaw = A.yaw + wrap(Bq.yaw - A.yaw) * k; pitch = lerp(A.pitch, Bq.pitch, k); roll = lerp(A.roll, Bq.roll, k);
    }
    const s = 1 - Math.exp(-dt * 14);
    this.pos.x += (x - this.pos.x) * s; this.pos.z += (z - this.pos.z) * s; this.pos.y += (y - this.pos.y - this.heave) * s;
    this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * s); this.pitch += (pitch - this.pitch) * s; this.roll += (roll - this.roll) * s;
    this.vf = last.v; this.steer += (last.st - this.steer) * s; this.thr += (last.th - this.thr) * s;
    if (this.type === 'voilier') { this.boomA += (last.aux - this.boomA) * s; this.flap = last.fl || 0; }
    else this.rpm += (last.aux - this.rpm) * s;
    const [fx, fz] = this.fwd(); this.vx = fx * this.vf; this.vz = fz * this.vf;
    if (this.type === 'barque') { const e = clamp(this.thr, -1, 1); this.effL = e + this.steer * 0.5; this.effR = e - this.steer * 0.5; if (Math.abs(e) > 0.06) { this.phL = (this.phL + dt * TAU * 0.75) % TAU; this.phR = (this.phR + dt * TAU * 0.75) % TAU; } }
    if (this.type === 'quad') { this.wy = this.wy.map(v => v * 0.9); }
    this.animate(dt, U.uTime.value);
    this.effects(dt, null);
  }
  pres() {
    const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
    return [TYPES.indexOf(this.type), 0, r2(this.pos.x), r2(this.pos.y + this.heave), r2(this.pos.z), r3(this.yaw), r3(this.pitch), r3(this.roll), r2(this.vf), r2(this.steer), r2(this.thr), r2(this.type === 'voilier' ? this.boomA : this.rpm), r2(this.flap || 0)];
  }
  dispose() { this.sys.scene.remove(this.obj); if (this.wake) this.wake.dispose(this.sys.scene); if (this.sfx) { this.sfx.stop(); this.sfx = null; } this.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
}

// ------------------------------------------------------------------ le garage du destin
export class Vehicles {
  constructor(game) {
    this.g = game; this.scene = game.scene;
    this.M = kitMaterials(game.renderer);
    this.list = new Map(); this.poses = {}; this.charge = {};
    this.syncT = 0; this.view = 'fp'; this.look = { yaw: 0, pitch: -0.05 }; this.idleLook = 0; this.lock = 0;
    this.wind = { x: 0, z: 1, s: 0.5 };
    this.arms = new DriverArms(this.scene);
    this.cam3 = new THREE.Vector3(); this.cam3v = false;
    this.ride = null; this.seat = 0; this.sailT = 0; this.reenter = null; this.helpShown = {};
    this.css(); this.el = document.getElementById('veh');
  }
  reset() { for (const V of this.list.values()) V.dispose(); this.list.clear(); this.poses = {}; this.charge = {}; this.leave(true); }
  // ---------------------------------------------------------------- ce que le destin a donné
  wanted() {
    const D = this.g.destiny, t = (k) => D.has(k), out = [];
    if (t('barque')) out.push('barque');
    if (t('voilier')) out.push('voilier');
    if (t('bateauMoteur') || (D.era >= 2 && (t('ponton') || t('port') || t('chantier') || t('comptoirIle')))) out.push('bateauMoteur');
    if (t('hydroglisseur')) out.push('hydroglisseur');
    if (t('quad') || (D.era >= 2 && 'BH'.includes(D.dominant()) && !t('ermite') && !t('solitude'))) out.push('quad');
    return out;
  }
  sync() {
    const want = this.wanted();
    const era = this.g.destiny.era;
    for (const V of [...this.list.values()]) if (V.era !== era && !V.driver && !V.passenger && (V.type === 'quad' || V.type === 'bateauMoteur')) {
      // une nouvelle époque : l'engin est modernisé (motorisation électrique, carrosserie) là où il est garé
      this.poses[V.type] = [V.pos.x, V.pos.z, V.yaw]; this.charge[V.type] = V.charge; V.dispose(); this.list.delete(V.type);
    }
    for (const type of want) {
      if (this.list.has(type)) continue;
      let P = this.poses[type];
      if (!P) { P = this.spawnPoint(type); if (!P) continue; this.poses[type] = P; this.arrived(type); }
      const V = new Vehicle(this, type, P[0], P[1], P[2]);
      if (this.charge[type] !== undefined) V.charge = this.charge[type];
      this.list.set(type, V);
    }
  }
  arrived(type) {
    const g = this.g, S = SPEC[type];
    if (!g.ui || g.mode === 'menu') return;
    if (g.ttc && g.ttc.active) { this.pendingToast = type; }
    const where = S.kind === 'boat' ? 'amarré à la côte' : 'devant le foyer';
    if (!(g.ttc && g.ttc.active)) g.ui.toast(S.name + ' : ' + where);
    const lines = {
      barque: 'Une barque m’attend au ponton : bordé peint, deux avirons, un banc de nage. La mer est à nous.',
      voilier: 'Un voilier est amarré : mât, grand-voile, foc. Avec le vent, les îles ne sont plus loin.',
      bateauMoteur: 'Un bateau à moteur au ponton. Le bruit du moteur va changer la côte, et nos journées.',
      hydroglisseur: 'L’hydroglisseur glisse au-dessus du lagon : une grande hélice, presque pas de tirant d’eau.',
      quad: 'Un quad devant le foyer. Les pistes de la vallée deviennent courtes.',
    };
    g.write(lines[type]);
  }
  // lieu d'apparition : le ponton ou le quai (le long, proue vers le large), sinon la côte ; le quad près du foyer
  spawnPoint(type) {
    const g = this.g, S = SPEC[type], st = g.settle, W = g.world, idx = TYPES.indexOf(type);
    if (S.kind === 'land') {
      const D = g.destiny, A = st.anchors ? st.anchors().home : null, h = D.home || A || g.spawn;
      let best = null, bestN = 99;
      for (let r = 7; r < 46; r += 2.5) for (let i = 0; i < 16; i++) {
        const a = i / 16 * TAU + r * 0.37, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, y = W.height(x, z);
        if (W.slope(x, z) > 0.22 || W.waterLevel(x, z) > y - 0.3 || st.blocked(x, z, 1.6) || g.build.supportAt(x, z, y + 3) > y + 0.2) continue;
        // ni arbre ni rocher sous le quad ni sur les cinq mètres devant lui (il repart vers l'extérieur)
        const yaw = Math.atan2(-(x - h.x), -(z - h.z)) + Math.PI, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        let nb = 0;
        for (let d = -1.4; d <= 5.2; d += 0.9) {
          const q = { x: x + fx * d, y: W.height(x + fx * d, z + fz * d), z: z + fz * d }, x0 = q.x, z0 = q.z;
          g.veg.collide(q, 0.9); g.build.collide(q, 0.9); st.collide(q, 0.9); if (g.shelters) g.shelters.collide(q, 0.9);
          if (Math.hypot(q.x - x0, q.z - z0) > 0.01 || W.slope(x0, z0) > 0.3) nb += d < 1.2 ? 10 : 1;   // sous le quad : rédhibitoire
        }
        if (nb === 0) return [x, z, yaw];
        if (nb < bestN) { bestN = nb; best = [x, z, yaw]; }
      }
      return bestN < 10 ? best : null;
    }
    const docks = st.docks();
    const pref = { barque: ['ponton'], voilier: ['ponton', 'quai', 'port'], bateauMoteur: ['quai', 'port', 'ponton'], hydroglisseur: ['plateforme', 'quai', 'ponton'] }[type] || [];
    docks.sort((a, b) => (pref.indexOf(a.type) + 1 || 9) - (pref.indexOf(b.type) + 1 || 9));
    const ok = (x, z) => this.depthOk(type, x, z) && !this.clash(x, z, S.L * 0.5 + 1.5);
    for (const d of docks) {
      const sea = [Math.sin(d.ry), Math.cos(d.ry)], rt = [Math.cos(d.ry), -Math.sin(d.ry)];
      for (let k = 0; k < 4; k++) for (let o = 0; o < 40; o += 2) {
        const off = S.B / 2 - 0.75 + k * 3.8, x = d.x + rt[0] * off + sea[0] * o, z = d.z + rt[1] * off + sea[1] * o;
        if (ok(x, z)) return [x, z, d.ry + Math.PI];
      }
    }
    // pas de ponton (prévu ou bâti) : au large de la côte
    const planned = [...st.mods.values()].some(m => m.cl !== 'preview' && ['ponton', 'quai', 'port', 'plateforme'].includes(m.type) && m.state !== 'done');
    if (planned) return null;
    const c = st.anchors().coast, sd = c.sea || [0, 1], side = [sd[1], -sd[0]];
    for (let o = 20; o < 400; o += 4) {
      const lat = (idx - 1.5) * 14, x = c.x + sd[0] * o + side[0] * lat, z = c.z + sd[1] * o + side[1] * lat;
      if (ok(x, z)) return [x, z, Math.atan2(-sd[0], -sd[1])];
    }
    return null;
  }
  depthOk(type, x, z) {
    const W = this.g.world, wl = W.waterLevel(x, z); if (wl === -Infinity) return false;
    return wl - W.height(x, z) > SPEC[type].draft + 0.45 && !this.obstacleAt(x, z);
  }
  obstacleAt(x, z) { const top = this.g.settle.supportAt(x, z, SEA + 4); return top > SEA - 0.8; }
  clash(x, z, r) { for (const V of this.list.values()) if (Math.hypot(V.pos.x - x, V.pos.z - z) < r + V.S.L * 0.5) return true; return false; }
  // deux coques ne se traversent pas
  separate(V) {
    for (const O of this.list.values()) {
      if (O === V) continue;
      const dx = V.pos.x - O.pos.x, dz = V.pos.z - O.pos.z, d = Math.hypot(dx, dz), r = (V.S.L + O.S.L) * 0.3;
      if (d < r && d > 1e-3) { const k = (r - d) / d; V.pos.x += dx * k; V.pos.z += dz * k; if (Math.abs(V.vf) > 1.5) this.bump(V, Math.abs(V.vf), 'thud', V.driver === 'me'); V.vx *= 0.5; V.vz *= 0.5; }
    }
  }
  // ---------------------------------------------------------------- cible : monter à bord
  target(eye, dir) {
    let best = null;
    const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3();
    for (const V of this.list.values()) {
      const dx = V.pos.x - eye.x, dz = V.pos.z - eye.z; if (dx * dx + dz * dz > 100) continue;
      V.obj.updateMatrixWorld(); inv.copy(V.obj.matrixWorld).invert();
      o.copy(eye).applyMatrix4(inv); d.copy(dir).transformDirection(inv);
      const hx = V.S.B / 2 + 0.25, hz = V.S.L / 2 + 0.25, y0 = -0.6, y1 = V.S.kind === 'land' ? 1.3 : 1.8;
      let t0 = 0, t1 = 3.4, hit = true;
      for (const [oa, da, lo, hi] of [[o.x, d.x, -hx, hx], [o.y, d.y, y0, y1], [o.z, d.z, -hz, hz]]) {
        if (Math.abs(da) < 1e-6) { if (oa < lo || oa > hi) { hit = false; break; } continue; }
        let a = (lo - oa) / da, b = (hi - oa) / da; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) { hit = false; break; }
      }
      // un nageur contre la coque peut toujours se hisser à bord
      const P = this.g.player, swimNear = P.swim && Math.abs(o.x) < hx + 0.9 && Math.abs(o.z) < hz + 0.9;
      if ((hit || swimNear) && (!best || t0 < best.t)) best = { V, t: hit ? t0 : 3 };
    }
    return best && best.V;
  }
  actions(V) {
    if (this.lock > 0) return null;
    if (V.driver && V.driver !== 'me') {
      if (V.passenger) return null;
      return { label: 'Monter à bord (passager)', run: () => this.enter(V, 1) };
    }
    return { label: V.S.verb + ' : ' + V.S.name.toLowerCase(), run: () => this.enter(V, 0) };
  }
  // ---------------------------------------------------------------- monter, descendre
  enter(V, seat) {
    const g = this.g;
    if (g.hands.busy && g.hands.busy()) return;
    this.ride = V; this.seat = seat; g.drive = V; this.lock = 0.5;
    if (seat === 0) { V.driver = 'me'; V.remote = null; V.rbuf.length = 0; } else V.passenger = 'me';
    this.look.yaw = 0; this.look.pitch = V.S.look0 ?? -0.05; this.idleLook = 0; this.cam3v = false;
    g.player.vel.set(0, 0, 0); g.player.swim = false; g.player.wade = 0;
    this.arms.style(g.color || 0, !!g.worn.mains);
    if (seat === 0) {
      this.sound(V, true);
      if (g.net.mode !== 'solo') g.net.emit(['vtake', V.type]);
    }
    g.audio.thud(0);
    const help = {
      barque: 'Avancer : les deux avirons poussent · Gauche / droite : un seul aviron · Saut : freiner',
      voilier: 'Avancer : border la voile · Reculer : choquer · Le vent décide : face à lui, la voile bat',
      bateauMoteur: 'Avancer / reculer : les gaz · Gauche / droite : la barre · Saut : couper et freiner',
      hydroglisseur: 'Avancer : l’hélice · Gauche / droite : les gouvernes (même à l’arrêt) · Glisse sur le sable',
      quad: 'Avancer / reculer : gaz et frein · Saut : frein · Attention aux pentes et à l’eau profonde',
    };
    if (seat === 0 && !this.helpShown[V.type]) { this.helpShown[V.type] = 1; g.ui.toast(help[V.type]); }
    if (seat === 0) g.milestone('veh_' + V.type, { barque: 'Premier coup d’aviron. La barque glisse, l’eau clapote contre le bordé.', voilier: 'La grand-voile se gonfle d’un coup. Le voilier se couche un peu, puis accélère.', bateauMoteur: 'Le moteur tousse, puis rugit. La côte défile.', hydroglisseur: 'La grande hélice hurle derrière moi : on glisse au ras de l’eau, sans la toucher.', quad: 'Le quad bondit sur la piste. La vallée se rapproche.' }[V.type]);
    this.el.classList.add('on'); this.hud(V, true);
  }
  leave(silent) {
    const V = this.ride, g = this.g; if (!V) return;
    this.ride = null; g.drive = null; this.lock = 0.5; this.arms.hide(); this.el.classList.remove('on'); if (this.meAv) { this.meAv.root.visible = false; if (this.meAv.ik) this.meAv.ik.hide(); }
    if (this.seat === 0) {
      V.driver = null; V.thr = 0; V.steer = 0;
      if (V.sfx) { V.sfx.stop(); V.sfx = null; }
      this.park(V);
    } else V.passenger = null;
    if (silent) return;
    // descendre : sur la terre ferme ou le ponton le plus proche, sinon à l'eau à côté de la coque
    const [fx, fz] = V.fwd(), [rx, rz] = V.right(), W = g.world, P = g.player;
    const cands = [];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const dd = a ? V.S.B / 2 + 0.8 : V.S.L / 2 + 0.8;
      const x = V.pos.x + rx * a * (V.S.B / 2 + 0.8) + fx * b * (V.S.L / 2 + 0.8), z = V.pos.z + rz * a * (V.S.B / 2 + 0.8) + fz * b * (V.S.L / 2 + 0.8);
      const gh = P.groundAt(x, z, V.pos.y + 2.5), wl = W.waterLevel(x, z);
      cands.push({ x, z, gh, dry: wl === -Infinity || gh > wl - 0.3, d: dd });
    }
    const dry = cands.filter(c => c.dry).sort((a, b) => a.d - b.d)[0];
    const c = dry || cands[0];
    P.place(c.x, dry ? c.gh : W.waterLevel(c.x, c.z) - 1.2, c.z, V.yaw + this.look.yaw);
    P.pitch = 0;
    if (!dry) g.audio.splash(1); else g.audio.thud(0);
  }
  park(V) {
    this.poses[V.type] = [Math.round(V.pos.x * 100) / 100, Math.round(V.pos.z * 100) / 100, Math.round(V.yaw * 1000) / 1000];
    this.charge[V.type] = V.charge;
    if (this.g.net.mode !== 'solo') this.g.net.emit(['vpark', V.type, ...this.poses[V.type], Math.round(V.charge * 1000) / 1000]);
  }
  // ---------------------------------------------------------------- chaque image (engin piloté par moi)
  // appelé à la place du déplacement à pied : simule l'engin, place le joueur sur son siège, pose la caméra
  control(dt, inp, cam) {
    const V = this.ride, g = this.g, P = g.player;
    if (!V) return;
    this.lock = Math.max(0, this.lock - dt);
    const vin = this.seat === 0 ? inp : null;
    if (this.seat === 0) {
      V.near = true;
      const n = dt > 0.026 ? 2 : 1;
      for (let i = 0; i < n; i++) { if (V.S.kind === 'boat') V.boatStep(dt / n, vin, true); else V.quadStep(dt / n, vin, true); }
      V.apply();
      this.drain(V, dt);
      this.sailT += dt; if (this.sailT > 20) { this.sailT = 0; if (V.S.kind === 'boat' && Math.abs(V.vf) > 0.8) g.destiny.act('sail'); else if (V.S.kind === 'land' && Math.abs(V.vf) > 2) g.destiny.act('explore', 0.5); }
    } else if (V.driver && V.driver !== 'me') { V.near = true; V.remoteStep(dt); V.apply(); V.stepped = true; }
    else { V.near = true; if (V.S.kind === 'boat') V.boatStep(dt, null, false); else V.quadStep(dt, null, false); V.apply(); }
    // regard libre autour du siège ; recentrage doux quand on ne touche plus à la vue
    this.look.yaw = clamp(this.look.yaw - inp.lookX, -2.6, 2.6); this.look.pitch = clamp(this.look.pitch - inp.lookY, -1.25, 1.25);
    if (Math.abs(inp.lookX) + Math.abs(inp.lookY) > 1e-4) this.idleLook = 0; else this.idleLook += dt;
    if (this.idleLook > 1.6 && Math.abs(V.vf) > 1.5) { const k = 1 - Math.exp(-dt * 1.2); this.look.yaw *= 1 - k; this.look.pitch += ((V.S.look0 ?? -0.05) - this.look.pitch) * k; }
    V.obj.updateMatrixWorld(true);
    const eyeL = this.seat === 0 ? V.eye : V.eye2, seatL = this.seat === 0 ? V.seat : V.seat2;
    const eyeV = new THREE.Vector3(...eyeL);
    if (V.type === 'barque' && this.seat === 0) { const sw = (Math.cos(V.phL) + Math.cos(V.phR)) / 2, lean = (1 - sw) / 2 * 0.17 * Math.min(1, (Math.abs(V.effL) + Math.abs(V.effR)) * 2); eyeV.z -= lean; eyeV.y -= lean * 0.35; }
    const eye = eyeV.applyMatrix4(V.root.matrixWorld);
    const seatW = new THREE.Vector3(...seatL).applyMatrix4(V.root.matrixWorld);
    // le corps du joueur suit le siège (faune, froid, carte, réseau)
    P.pos.set(seatW.x, seatW.y - 0.5, seatW.z); P.eyeY = eye.y; P.onGround = true; P.swim = false; P.wade = 0; P.climbing = false; P.speed = Math.abs(V.vf); P.sprinting = false;
    P.yaw = V.yaw + this.look.yaw; P.pitch = this.look.pitch;
    // vibrations : moteur, chocs ; la tête compense en partie le roulis et le tangage
    const t = U.uTime.value, vib = V.motorized ? V.rpm * (V.electric ? 0.0008 : 0.003) : 0;
    const sh = P.shake;
    if (this.view === 'fp') {
      cam.position.copy(eye);
      cam.position.y += Math.sin(t * 71) * vib + (sh ? Math.sin(t * 53) * sh * 0.02 : 0);
      cam.position.x += Math.sin(t * 63) * vib * 0.6;
      cam.rotation.set(this.look.pitch + V.pitch * 0.62 + (sh ? Math.sin(t * 41) * sh * 0.015 : 0), V.yaw + this.look.yaw, V.roll * 0.6, 'YXZ');
      if (this.seat === 0) this.arms.update(cam, this.gripsOf(V)); else this.arms.hide();
      if (this.meAv) { this.meAv.root.visible = false; if (this.meAv.ik) this.meAv.ik.hide(); }
    } else {
      // vue extérieure : caméra en poursuite, amortie, au-dessus de l'eau et du sol
      this.arms.hide();
      const [dist, hgt] = V.S.cam3, ya = V.yaw + this.look.yaw, pa = clamp(-this.look.pitch * 0.8 + 0.22, -0.1, 1.1);
      const tgt = new THREE.Vector3(V.pos.x, V.pos.y + V.heave + hgt * 0.35, V.pos.z);
      const want = new THREE.Vector3(tgt.x + Math.sin(ya) * Math.cos(pa) * dist, tgt.y + Math.sin(pa) * dist + hgt * 0.4, tgt.z + Math.cos(ya) * Math.cos(pa) * dist);
      const floor = Math.max(g.world.height(want.x, want.z), g.world.waterLevel(want.x, want.z)) + 0.8;
      if (want.y < floor) want.y = floor;
      if (!this.cam3v) { this.cam3.copy(want); this.cam3v = true; }
      this.cam3.lerp(want, 1 - Math.exp(-dt * 6));
      cam.position.copy(this.cam3); cam.lookAt(tgt);
      if (sh) cam.rotation.z += Math.sin(t * 41) * sh * 0.02;
      // son propre corps, assis à bord (le même que celui que voit le partenaire)
      if (!this.meAv || this.meAvC !== (g.color || 0)) { if (this.meAv) this.meAv.dispose(); this.meAv = new Avatar(this.scene, '', g.color || 0); this.meAvC = g.color || 0; }
      this.meAv.root.visible = true;
      this.meAv.update(dt, [P.pos.x, P.pos.y, P.pos.z, V.yaw, 0], { h: null, sw: 0, cr: 0, vh: this.pres() });
      this.poseBody(this.meAv, this.pres(), g.color || 0, !!g.worn.mains);
      if (this.meAv.tag) this.meAv.tag.visible = false;
    }
    P.shake *= Math.exp(-dt * 5);
    // focale : plus large à bord (le poste de pilotage reste dans le cadre), et s'ouvre avec la vitesse
    const vrel = clamp(Math.abs(V.vf) / V.S.vmax, 0, 1), fw = (this.view === 'fp' ? 8 : 3) + 9 * vrel * vrel;
    this.fovB = (this.fovB || 0) + (fw - (this.fovB || 0)) * (1 - Math.exp(-dt * 2.2));
    // son, cadran
    if (V.sfx) this.mix(V, 1, 0);
    this.hud(V);
    if (V.sfx || this.seat === 1) this.passengerSound(V);
  }
  // corps assis (soi en vue extérieure, le partenaire) : collé au siège de l'engin tel qu'il est simulé ici ;
  // aux commandes, ses bras tiennent les vraies poignées (avirons, barre, volant, guidon) par cinématique inverse
  poseBody(av, vh, color, gloves) {
    const V = vh ? this.list.get(TYPES[vh[0]]) : null, drv = !!V && vh[1] === 0;
    av.arms.forEach(A => { A.sh.visible = !drv; });
    if (!V) { if (av.ik) av.ik.hide(); return; }
    V.obj.updateMatrixWorld(true);
    const s = this._sw || (this._sw = new THREE.Vector3());
    s.set(...(drv ? V.seat : V.seat2)).applyMatrix4(V.root.matrixWorld);
    av.root.position.set(s.x, s.y - 0.5, s.z); av.root.quaternion.copy(V.obj.quaternion);
    if (!drv) { if (av.ik) av.ik.hide(); return; }
    if (!av.ik) { av.ik = new DriverArms(this.scene, true); av.ikStyle = ''; }
    const st = color + ':' + (gloves ? 1 : 0); if (av.ikStyle !== st) { av.ik.style(color, gloves); av.ikStyle = st; }
    // une « caméra » à la place des yeux du corps : les épaules s'en déduisent comme en vue du siège
    av.root.updateMatrixWorld(true);
    const pc = this._pc || (this._pc = new THREE.Object3D());
    av.torso.updateMatrixWorld(true);
    pc.position.set(0, 0.52, 0).applyMatrix4(av.torso.matrixWorld);
    pc.quaternion.copy(av.root.quaternion);
    pc.position.add(this._t1 = (this._t1 || new THREE.Vector3()).set(0, 0.3, -0.06).applyQuaternion(pc.quaternion));
    av.ik.update(pc, this.gripsOf(V));
  }
  dropBody(av) { if (av && av.ik) { this.scene.remove(av.ik.root); av.ik = null; } }
  gripsOf(V) {
    if (V.type === 'bateauMoteur') return Math.abs(V.thr) > 0.02 || V.vf < 1 ? [V.grips[0], V.gripT] : V.grips;
    if (V.type === 'hydroglisseur') return V.grips;
    return V.grips;
  }
  // actions pendant la conduite (bouton d'usage)
  rideActions(inp) {
    const V = this.ride, g = this.g; if (!V) return;
    const acts = [{ label: this.seat === 0 ? 'Descendre' : 'Descendre (passager)', run: () => this.leave() }];
    acts.push({ label: this.view === 'fp' ? 'Vue extérieure' : 'Vue du siège', minor: true, run: () => { this.view = this.view === 'fp' ? 'tp' : 'fp'; this.cam3v = false; } });
    if (this.seat === 0 && V.motorized) acts.push({ label: V.type === 'quad' ? 'Klaxon' : 'Corne de brume', minor: true, run: () => { this.horn(V, 0, 1); if (g.net.mode !== 'solo') g.net.emit(['vhorn', V.type]); } });
    g.ctxActions = acts; g.mainAction = null; g.target = { kind: 'named', name: V.S.name };
    g.ui.setContext(acts, null, g.target);
    if (inp.use && this.lock <= 0) acts[0].run();
    if (g.queuedCtx !== undefined) { const a = acts[g.queuedCtx]; g.queuedCtx = undefined; if (a) a.run(); }
  }
  // batterie des engins électriques : se vide aux gaz, se recharge au port quand il y a du courant (sinon le soleil)
  drain(V, dt) {
    if (!V.electric) return;
    V.charge = clamp(V.charge - Math.abs(V.thr) * dt * 0.0011, 0, 1);
    if (V.charge < 0.15 && !this.lowWarn) { this.lowWarn = 1; this.g.ui.toast('Batterie faible : rentre au port, ou laisse le soleil la recharger'); }
    if (V.charge > 0.3) this.lowWarn = 0;
  }
  recharge(dt) {
    const st = this.g.settle, power = st.power || 0;
    for (const V of this.list.values()) {
      if (!V.electric || V.driver) continue;
      let near = false; if (power > 0) for (const m of st.mods.values()) if (m.state === 'done' && Math.hypot((m.cx ?? m.x) - V.pos.x, (m.cz ?? m.z) - V.pos.z) < 90) { near = true; break; }
      V.charge = clamp(V.charge + dt * (near ? 0.004 : 0.0001), 0, 1); this.charge[V.type] = V.charge;
    }
  }
  // ---------------------------------------------------------------- chaque image : tous les engins
  update(dt) {
    const g = this.g;
    if (g.mode === 'menu') return;
    // le cadran s'efface pendant une cinématique
    const hudOn = !!(g.drive && g.mode !== 'ttc'); if (this.el && this.el.classList.contains('on') !== hudOn) this.el.classList.toggle('on', hudOn);
    this.syncT -= dt; if (this.syncT < 0) { this.syncT = 1.2; this.sync(); this.recharge(1.2); }
    this.lock = Math.max(0, this.lock - (this.ride ? 0 : dt));
    // vent réel : le même que celui des feux et des feuilles
    const S = g.envState ? g.envState.S : null, ws = S ? S.wind : 0.5;
    const a = g.time * 0.00002 + 1; this.wind.x = Math.sin(a); this.wind.z = Math.cos(a); this.wind.s = ws;
    const cam = g.app.camera.position;
    // engins pilotés par le partenaire : présence réseau
    const seen = new Set();
    for (const [label, Pe] of g.net.peers) {
      const vh = Pe.pres && Pe.pres.a && Pe.pres.a.vh; if (!vh) continue;
      const V = this.list.get(TYPES[vh[0]]); if (!V) continue;
      seen.add(V);
      if (vh[1] === 1) { V.passengerLabel = label; continue; }
      if (V.driver === 'me') { if (g.net.hosting) continue; this.leave(); this.g.ui.toast('Ton partenaire a pris la barre'); }
      V.driver = label; V.remote = label;
      if (Pe.pres !== V.lastPres) { V.lastPres = Pe.pres; V.rbuf.push({ t: performance.now(), x: vh[2], y: vh[3], z: vh[4], yaw: vh[5], pitch: vh[6], roll: vh[7], v: vh[8], st: vh[9], th: vh[10], aux: vh[11], fl: vh[12] }); if (V.rbuf.length > 8) V.rbuf.shift(); }
    }
    for (const V of this.list.values()) {
      if (V.remote && !seen.has(V)) { V.remote = null; V.driver = null; V.rbuf.length = 0; if (V.sfx) { V.sfx.stop(); V.sfx = null; } }
      const d = Math.hypot(V.pos.x - cam.x, V.pos.z - cam.z);
      V.near = d < 380;
      V.obj.visible = d < 2600;
      if (V === this.ride && this.seat === 0) { /* déjà simulé dans control() */ }
      else if (V.remote) { if (!V.stepped) { V.remoteStep(dt); V.apply(); } this.remoteSound(V, d); }
      else if (V.near && V.S.kind === 'boat') { V.boatStep(dt, null, false); V.apply(); }
      else if (V.near && V.S.kind === 'land' && (Math.abs(V.vf) > 0.05 || V.air)) { V.quadStep(dt, null, false); V.apply(); }
      V.stepped = false;
      if (V.wake && V.near) V.wake.update(dt, (x, z) => { const W = g.world; return W.isSea(x, z) ? g.ocean.heightAt(x, z, U.uTime.value) : W.waterLevel(x, z); });
    }
    if (!g.drive && this.fovB) { this.fovB *= Math.exp(-dt * 3.5); if (this.fovB < 0.03) this.fovB = 0; }
    if (Math.abs((this.fovB || 0) - (this.fovA || 0)) > 0.02 && g.app.setFovBoost) { g.app.setFovBoost(this.fovB || 0); this.fovA = this.fovB || 0; }
    if (this.pendingToast && !(g.ttc && g.ttc.active) && g.mode === 'play') { const S = SPEC[this.pendingToast]; g.ui.toast(S.name + ' : ' + (S.kind === 'boat' ? 'amarré à la côte' : 'devant le foyer')); this.pendingToast = null; }
    if (this.reenter && this.list.has(this.reenter)) { const V = this.list.get(this.reenter); this.reenter = null; if (!V.driver) this.enter(V, 0); }
  }
  // ---------------------------------------------------------------- un piéton bute contre une coque ou un quad
  collide(p, r) {
    for (const V of this.list.values()) {
      if (V === this.ride) continue;
      const dx = p.x - V.pos.x, dz = p.z - V.pos.z; if (dx * dx + dz * dz > 64) continue;
      const top = V.pos.y + V.heave + (V.S.kind === 'land' ? 1.0 : 0.9), bot = V.pos.y - (V.S.kind === 'land' ? 0 : V.S.draft + 0.3);
      if (p.y > top - 0.25 || p.y + 1.6 < bot) continue;
      const c = Math.cos(V.yaw), s = Math.sin(V.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c;
      const ex = V.S.B / 2 + r, ez = V.S.L / 2 + r;
      if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;
      let nx = lx, nz = lz;
      if (ex - Math.abs(lx) < ez - Math.abs(lz)) nx = Math.sign(lx || 1) * ex; else nz = Math.sign(lz || 1) * ez;
      p.x = V.pos.x + nx * c + nz * s; p.z = V.pos.z - nx * s + nz * c;
    }
  }
  // ---------------------------------------------------------------- présence réseau
  pres() {
    const V = this.ride; if (!V) return null;
    return this.seat === 0 ? V.pres() : [TYPES.indexOf(V.type), 1];
  }
  onNet(e) {
    const g = this.g;
    switch (e[0]) {
      case 'vpark': {
        const [, type, x, z, yaw, ch] = e; this.poses[type] = [x, z, yaw]; if (ch !== undefined) this.charge[type] = ch;
        const V = this.list.get(type); if (V && V.driver !== 'me') { V.pos.x = x; V.pos.z = z; V.yaw = yaw; V.vx = V.vz = V.vf = 0; V.thr = 0; V.driver = null; V.remote = null; V.rbuf.length = 0; if (ch !== undefined) V.charge = ch; V.settle(false); }
        return true;
      }
      case 'vtake': return true;
      case 'vhorn': { const V = this.list.get(e[1]); if (V) { const P = g.pan(V.pos.x, V.pos.z); this.horn(V, P.pan, P.vol); } return true; }
    }
    return false;
  }
  peerLeft(label) {
    for (const V of this.list.values()) if (V.driver === label) { V.driver = null; V.remote = null; V.rbuf.length = 0; this.park(V); if (V.sfx) { V.sfx.stop(); V.sfx = null; } }
  }
  save() {
    for (const V of this.list.values()) if (V.driver === 'me' || V.remote) this.poses[V.type] = [Math.round(V.pos.x * 100) / 100, Math.round(V.pos.z * 100) / 100, Math.round(V.yaw * 1000) / 1000];
    for (const V of this.list.values()) this.charge[V.type] = Math.round(V.charge * 1000) / 1000;
    return { poses: this.poses, charge: this.charge };
  }
  load(S) {
    if (this.ride) this.leave(true);
    for (const V of this.list.values()) V.dispose(); this.list.clear();
    this.poses = (S && S.poses) || {}; this.charge = (S && S.charge) || {}; this.syncT = 0;
  }
  // ---------------------------------------------------------------- sons
  sound(V, start) {
    const A = this.g.audio; if (!A.on || V.sfx) return;
    const kind = V.type === 'barque' ? 'row' : V.type === 'voilier' ? 'sail' : V.electric ? 'elec' : V.type === 'hydroglisseur' ? 'fan' : V.type === 'quad' ? 'quad' : 'out';
    V.sfx = A.vehicle(kind);
    if (start && V.motorized) A.engineStart(kind);
  }
  mix(V, vol, pan) {
    if (!V.sfx) return;
    const v = Math.abs(V.vf), boat = V.S.kind === 'boat';
    const hiss = boat ? clamp(v / (V.S.vmax * 0.8), 0, 1) * (V.touch >= 3 ? 0.2 : 1) : clamp(v / 10, 0, 1) * (V.air ? 0 : 1);
    const air = V.type === 'hydroglisseur' ? V.rpm : V.type === 'voilier' ? clamp(this.wind.s * 0.6 + (V.flap || 0) * 0.5, 0, 1) : clamp(v / 14, 0, 0.7);
    V.sfx.set({ rpm: V.rpm, load: clamp(Math.abs(V.thr) * 0.8 + (V.spinOut ? 0.3 : 0), 0, 1), hiss, air, flap: V.type === 'voilier' ? (V.flap || 0) * (0.3 + this.wind.s) : 0, vol, pan });
  }
  remoteSound(V, d) {
    const A = this.g.audio; if (!A.on) return;
    if (d > 260) { if (V.sfx) { V.sfx.stop(); V.sfx = null; } return; }
    if (!V.sfx) this.sound(V, false);
    const P = this.g.pan(V.pos.x, V.pos.z); this.mix(V, P.vol, P.pan);
  }
  passengerSound(V) { if (!V.sfx) this.sound(V, false); this.mix(V, 1, 0); }
  oarCatch(V, side, e, me) {
    const A = this.g.audio, fx = this.g.fx; if (!V.near) return;
    const o = side === 'L' ? V.parts.oarL : V.parts.oarR, tp = o.tip.getWorldPosition(new THREE.Vector3());
    fx.splash(tp.x, V.pos.y + 0.02, tp.z, 8 + Math.round(e * 8), 0.45 + e * 0.3);
    if (A.on) { const P = me ? { pan: side === 'L' ? -0.5 : 0.5, vol: 1 } : this.g.pan(tp.x, tp.z); if (P.vol > 0.03) A.oar(P.pan, P.vol * (0.6 + e * 0.4)); }
  }
  gybe(V, me) { const A = this.g.audio; if (A.on && V.near) { const P = me ? { pan: 0, vol: 1 } : this.g.pan(V.pos.x, V.pos.z); A.gybe(P.pan, P.vol); } if (me) this.g.player.shake = 0.5; }
  slam(V, k, me) {
    const fx = this.g.fx, [fX, fZ] = V.fwd(), [rX, rZ] = V.right(), bx = V.pos.x - fX * (V.bow - 0.8), bz = V.pos.z - fZ * (V.bow - 0.8);
    for (const sg of [-1, 1]) for (let i = 0; i < 10; i++) fx.emit(bx + rX * sg * 0.4, V.pos.y + 0.1, bz + rZ * sg * 0.4, rX * sg * (2 + Math.random() * 3) + fX * 2, 2 + Math.random() * 3 * k, rZ * sg * (2 + Math.random() * 3) + fZ * 2, { c: [0.9, 0.95, 0.98, 0.8], s: 0.04 + Math.random() * 0.05, k: 3, l: 1.1, d: 0.4 });
    fx.dust(bx, V.pos.y + 0.4, bz, 4, 0.9, [0.92, 0.95, 0.98], 1.2);
    const A = this.g.audio; if (A.on) { const P = me ? { pan: 0, vol: 1 } : this.g.pan(bx, bz); A.slap(P.pan, P.vol * (0.4 + k)); }
    if (me) this.g.player.shake = Math.max(this.g.player.shake, 0.6 * k + 0.2);
  }
  bump(V, v, kind, me) {
    const A = this.g.audio; if (A.on) { const P = me ? { pan: 0, vol: 1 } : this.g.pan(V.pos.x, V.pos.z); if (kind === 'scrape') A.hullScrape(P.pan, P.vol * clamp(v / 4, 0.3, 1)); else A.thud(P.pan); if (kind === 'crash' || v > 5) A.crash(Math.min(1, v / 10), P.pan); }
    if (me) this.g.player.shake = Math.max(this.g.player.shake, clamp(v / 6, 0.3, 1.2));
    if (kind === 'scrape') this.g.fx.dust(V.pos.x, V.pos.y, V.pos.z, 4, 0.6, [0.75, 0.68, 0.52], 1.5);
  }
  land(V, impact, me) {
    this.g.fx.dust(V.pos.x, V.pos.y + 0.1, V.pos.z, 8, 0.7, [0.62, 0.55, 0.42], 1.2);
    const A = this.g.audio; if (A.on) A.land(impact * 1.6);
    if (me) this.g.player.shake = Math.max(this.g.player.shake, clamp(impact / 6, 0.3, 1.2));
  }
  horn(V, pan, vol) { const A = this.g.audio; if (A.on) A.horn(V.type === 'quad' ? 'quad' : V.electric ? 'elec' : 'boat', pan, vol); }
  // ---------------------------------------------------------------- cadran
  hud(V, init) {
    if (!this.el) return;
    if (init) {
      this.el.innerHTML = `<div class="vh-n">${V.S.name}</div><div class="vh-row"><div class="vh-spd"><b>0</b><i>${V.S.unit === 'kn' ? 'nœuds' : 'km/h'}</i></div><div class="vh-aux"></div></div><div class="vh-bar"><span></span></div>`;
      this.hb = { spd: this.el.querySelector('.vh-spd b'), aux: this.el.querySelector('.vh-aux'), bar: this.el.querySelector('.vh-bar span'), barW: this.el.querySelector('.vh-bar') };
      this.hudT = 0;
    }
    this.hudT = (this.hudT || 0) - 1; if (this.hudT > 0 && !init) return; this.hudT = 6;
    const v = Math.abs(V.vf), H = this.hb;
    H.spd.textContent = V.S.unit === 'kn' ? (v * 1.944).toFixed(1) : Math.round(v * 3.6);
    let aux = '', bar = null, cls = '';
    if (V.type === 'voilier') {
      const a = V.allure || 0, name = a < 0.55 ? 'Face au vent' : a < 1.05 ? 'Près' : a < 1.75 ? 'Travers' : a < 2.45 ? 'Largue' : a < 2.85 ? 'Grand largue' : 'Vent arrière';
      const [fx, fz] = V.fwd(), [rx, rz] = V.right(), W = this.wind, rel = Math.atan2(W.x * rx + W.z * rz, W.x * fx + W.z * fz);
      aux = `<svg viewBox="-12 -12 24 24" style="transform:rotate(${(rel * 180 / Math.PI).toFixed(0)}deg)"><path d="M0-9L4 3L0 0L-4 3Z"/></svg><span>${name}</span>`;
      bar = clamp((V.eff || 0) * (0.25 + W.s) * Math.max(0, V.thr), 0, 1); cls = a < 0.55 ? 'warn' : '';
    } else if (V.type === 'barque') {
      const st = this.g.body.stamina; aux = `<span>${st < 15 ? 'Épuisé' : 'Cadence'}</span>`; bar = clamp(st / 100, 0, 1); cls = st < 15 ? 'warn' : '';
    } else {
      aux = `<span>${V.electric ? 'Batterie ' + Math.round(V.charge * 100) + ' %' : V.type === 'quad' && V.drown ? 'Calé · recule pour sortir' : 'Gaz ' + Math.round(Math.max(0, V.thr) * 100) + ' %'}</span>`;
      bar = V.electric ? V.charge : clamp(V.rpm, 0, 1); cls = (V.electric && V.charge < 0.15) || V.drown ? 'warn' : '';
    }
    if (H.auxHTML !== aux) { H.aux.innerHTML = aux; H.auxHTML = aux; }
    H.bar.style.transform = `scaleX(${(bar ?? 0).toFixed(3)})`;
    this.el.classList.toggle('warn', cls === 'warn');
  }
  css() {
    if (document.getElementById('veh')) return;
    const st = document.createElement('style');
    st.textContent = `#veh{position:fixed;left:50%;top:calc(58px + var(--sat,0px));transform:translate(-50%,-8px);z-index:11;pointer-events:none;opacity:0;transition:opacity .45s,transform .45s cubic-bezier(.2,.8,.2,1);
      min-width:150px;padding:8px 16px 10px;border-radius:18px;background:rgba(14,17,18,.42);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);color:#f1ead9;text-align:center;font-family:Georgia,serif;box-shadow:0 8px 30px rgba(0,0,0,.25)}
      #veh.on{opacity:1;transform:translate(-50%,0)}
      #veh .vh-n{font-size:10px;letter-spacing:.22em;text-transform:uppercase;opacity:.6;font-family:system-ui,sans-serif}
      #veh .vh-row{display:flex;align-items:center;justify-content:center;gap:14px;margin-top:2px}
      #veh .vh-spd b{font-size:26px;font-weight:400;font-variant-numeric:tabular-nums;letter-spacing:.02em}
      #veh .vh-spd i{font-style:normal;font-size:10px;opacity:.6;margin-left:4px;font-family:system-ui,sans-serif;letter-spacing:.1em}
      #veh .vh-aux{display:flex;align-items:center;gap:6px;font-size:12px;opacity:.85}
      #veh .vh-aux svg{width:18px;height:18px;fill:#9fd0ff;transition:transform .3s}
      #veh .vh-bar{height:2px;margin-top:6px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}
      #veh .vh-bar span{display:block;height:100%;background:linear-gradient(90deg,#e8a15a,#f3d9a8);transform-origin:left;transition:transform .2s}
      #veh.warn .vh-bar span{background:#e0603a}#veh.warn .vh-aux{color:#ffb08a}`;
    document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'veh'; document.body.appendChild(el);
  }
}
