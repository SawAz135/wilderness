// WILDERNESS — constructeur de géométries procédurales (arbres en cartes de feuillage, troncs, rochers, herbe)
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

export class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.r = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, w, r, g, b, rnd = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); this.c.push(r, g, b); this.r.push(rnd);
    return this.p.length / 3 - 1;
  }
  t(a, b, c) { this.i.push(a, b, c); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aRand', new THREE.Float32BufferAttribute(this.r, 1));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  // tronc conique légèrement courbé (rings: [[y, r, ox, oz], ...])
  tube(rings, seg, col, uvScale = 1, rnd = 0) {
    const base = this.p.length / 3;
    let vacc = 0;
    for (let k = 0; k < rings.length; k++) {
      const [y, r, ox, oz] = rings[k];
      if (k > 0) vacc += Math.hypot(y - rings[k - 1][0], ox - rings[k - 1][2], oz - rings[k - 1][3]);
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a);
        const ao = 0.55 + 0.45 * Math.min(1, y / 3);
        this.v(ox + cx * r, y, oz + sz * r, cx, 0.15, sz, s / seg * 2 * uvScale, vacc / (2 * Math.PI * 0.35) * uvScale, col[0] * ao, col[1] * ao, col[2] * ao, rnd);
      }
    }
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) {
      const a = base + k * (seg + 1) + s, b = a + 1, c = a + seg + 1, d = c + 1;
      this.t(a, c, b); this.t(b, c, d);
    }
  }
  // branche entre deux points
  limb(a, b, r0, r1, seg, col) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length(); d.normalize();
    const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(d, up).normalize(), w = new THREE.Vector3().crossVectors(d, u);
    const base = this.p.length / 3;
    for (let k = 0; k <= 1; k++) {
      const c = k ? b : a, r = k ? r1 : r0;
      for (let s = 0; s <= seg; s++) {
        const ang = (s / seg) * Math.PI * 2, cx = Math.cos(ang), sy = Math.sin(ang);
        const nx = u.x * cx + w.x * sy, ny = u.y * cx + w.y * sy, nz = u.z * cx + w.z * sy;
        this.v(c.x + nx * r, c.y + ny * r, c.z + nz * r, nx, ny, nz, s / seg, k * len / 2, col[0], col[1], col[2], 0);
      }
    }
    for (let s = 0; s < seg; s++) { const a0 = base + s, b0 = a0 + 1, c0 = a0 + seg + 1, d0 = c0 + 1; this.t(a0, c0, b0); this.t(b0, c0, d0); }
  }
  // carte de feuillage : origine o, direction de la longueur L, côté W, cellule d'atlas cell, normale n
  card(o, L, W, cell, n, shade, rnd, anchorCenter = false) {
    const cu = (cell % 2) * 0.5, cv = cell < 2 ? 0.5 : 0; // atlas : rangée du haut = cellules 0,1
    const p0 = anchorCenter ? o.clone().sub(L.clone().multiplyScalar(0.5)) : o.clone();
    const a = p0.clone().sub(W.clone().multiplyScalar(0.5)), b = p0.clone().add(W.clone().multiplyScalar(0.5));
    const c = a.clone().add(L), d = b.clone().add(L);
    const s0 = shade[0], s1 = shade[1];
    const i0 = this.v(a.x, a.y, a.z, n.x, n.y, n.z, cu, cv, s0, s0, s0, rnd);
    const i1 = this.v(b.x, b.y, b.z, n.x, n.y, n.z, cu, cv + 0.5, s0, s0, s0, rnd);
    const i2 = this.v(c.x, c.y, c.z, n.x, n.y, n.z, cu + 0.5, cv, s1, s1, s1, rnd);
    const i3 = this.v(d.x, d.y, d.z, n.x, n.y, n.z, cu + 0.5, cv + 0.5, s1, s1, s1, rnd);
    this.t(i0, i2, i1); this.t(i1, i2, i3);
  }
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Conifère (épicéa / sapin) ou mélèze. Hauteur de référence 22 m.
// Houppier conique en étages serrés de branches arquées (départ horizontal, extrémité retombante chez l'épicéa,
// relevée chez le mélèze), rameaux pendants, cœur sombre et dense ; bas du fût élagué avec chicots de branches mortes.
export function conifer(lod, larch = false, seed = 1) {
  const R = mulberry32(seed + (larch ? 50 : 0) + lod * 7);
  const H = larch ? 21 : 23;
  const trunk = new GB(), leaves = new GB();
  const rings = [];
  const nr = lod ? 3 : 9;
  for (let k = 0; k <= nr; k++) { const t = k / nr; rings.push([t * H * 0.97 - 0.3, (larch ? 0.3 : 0.36) * Math.pow(1 - t, 1.1) + 0.03 + (k === 0 ? 0.1 : 0), Math.sin(t * 3) * 0.08, 0]); }
  trunk.tube(rings, lod ? 5 : 8, larch ? [0.75, 0.62, 0.55] : [0.82, 0.74, 0.68], 1);
  const cell = larch ? 2 : 0;
  const yStart = H * (larch ? 0.3 : 0.19), yTop = H - 1.0;
  const maxR = larch ? 3.7 : 4.5;
  // élagage naturel : chicots secs sous le houppier
  if (!lod) for (let i = 0; i < (larch ? 7 : 11); i++) {
    const y = 1.4 + R() * (yStart - 1.2), a = R() * Math.PI * 2, len = 0.4 + R() * 1.5 * (y / yStart);
    trunk.limb(V3(Math.cos(a) * 0.18, y, Math.sin(a) * 0.18), V3(Math.cos(a) * len, y - 0.15 - R() * 0.45, Math.sin(a) * len), 0.035, 0.008, 3, [0.4, 0.34, 0.29]);
  }
  const whorls = lod ? 10 : (larch ? 16 : 20);
  const per = lod ? 5 : (larch ? 6 : 7);
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1);
    const y = yStart + t * (yTop - yStart) + (R() - 0.5) * 0.25;
    // profil : cône, un peu ventru vers le bas chez l'épicéa
    const prof = larch ? Math.pow(1 - t, 0.9) : Math.pow(1 - t, 0.95) * (1 + 0.12 * Math.sin(t * 3.1));
    const len = (0.45 + maxR * prof) * (lod ? 1.15 : 1) * (0.88 + R() * 0.24);
    const off = R() * Math.PI * 2 + w * 0.7;
    const ao = 0.4 + 0.6 * Math.pow(t, 0.7);   // bas du houppier dans l'ombre des étages supérieurs
    for (let k = 0; k < per; k++) {
      const a = off + (k / per) * Math.PI * 2 + (R() - 0.5) * 0.45;
      const dir = V3(Math.cos(a), 0, Math.sin(a)), side = V3(-dir.z, 0, dir.x);
      const d1 = larch ? -0.05 : 0.03 - 0.1 * (1 - t), d2 = larch ? 0.12 + 0.1 * t : -0.36 - 0.26 * (1 - t);
      const L1 = V3(dir.x, d1, dir.z).normalize().multiplyScalar(len * 0.56);
      const tilt = (R() - 0.5) * 0.7;
      const W1 = side.clone().multiplyScalar(Math.cos(tilt)).add(V3(0, Math.sin(tilt), 0)).multiplyScalar(len * (lod ? 0.78 : 0.64));
      const n1 = V3(dir.x * 0.6, 0.8, dir.z * 0.6).normalize();
      const o1 = V3(dir.x * 0.12, y, dir.z * 0.12);
      leaves.card(o1, L1, W1, cell, n1, [ao * 0.55, ao * 0.86], R());
      const o2 = o1.clone().addScaledVector(L1, 0.8);
      const L2 = V3(dir.x, d2, dir.z).normalize().multiplyScalar(len * 0.6);
      leaves.card(o2, L2, W1.clone().multiplyScalar(0.86), cell, V3(dir.x * 0.75, 0.62, dir.z * 0.75).normalize(), [ao * 0.82, ao * (1.05 + R() * 0.15)], R());
      if (!lod && !larch && t < 0.8 && R() < 0.45) {
        // rameaux pendants sous la branche : la silhouette se remplit vue de côté
        const L3 = V3(dir.x * 0.45, -0.88, dir.z * 0.45).normalize().multiplyScalar(len * 0.5);
        leaves.card(o1.clone().addScaledVector(L1, 0.55), L3, side.clone().multiplyScalar(len * 0.5), cell, n1, [ao * 0.45, ao * 0.75], R());
      }
    }
  }
  // cœur du houppier : cartes verticales croisées, sombres ; on ne voit plus le ciel à travers l'arbre
  const coreN = lod ? 3 : 4, levels = lod ? 3 : 5;
  for (let lv = 0; lv < levels; lv++) {
    const t0 = lv / levels, t1 = (lv + 1) / levels;
    const y0 = yStart + t0 * (yTop - yStart), y1 = yStart + t1 * (yTop - yStart) + 0.8;
    const rr = maxR * (larch ? 0.42 : 0.55) * Math.pow(1 - (t0 + t1) / 2, 0.95) + 0.3;
    for (let k = 0; k < coreN; k++) {
      const a = k / coreN * Math.PI + lv * 0.4;
      leaves.card(V3(0, y0, 0), V3(0, y1 - y0, 0), V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rr * 2), cell, V3(-Math.sin(a), 0, Math.cos(a)), [0.3, 0.42], R());
    }
  }
  // flèche sommitale
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI / 2;
    leaves.card(V3(0, H - 2.6, 0), V3(0, 2.8, 0), V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(1.0), cell, V3(0, 1, 0), [0.9, 1.15], R());
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: larch ? 0.3 : 0.36 };
}

// Feuillu (hêtre / chêne) ou bouleau. Couronne en coque de cartes à normales sphériques.
export function broadleaf(lod, birch = false, seed = 1) {
  const R = mulberry32(seed + (birch ? 300 : 200) + lod * 7);
  const trunk = new GB(), leaves = new GB();
  const H = birch ? 15 : 17, tr = birch ? 0.2 : 0.42;
  const crownC = V3(0, birch ? 10 : 11, 0), crownR = birch ? V3(2.8, 5.2, 2.8) : V3(6.2, 4.8, 6.2);
  const barkC = birch ? [1, 1, 1] : [0.94, 0.93, 0.9];
  const rings = [];
  const trunkTop = birch ? H * 0.92 : 7.5;
  const nr = lod ? 2 : 6;
  for (let k = 0; k <= nr; k++) { const t = k / nr; rings.push([-0.3 + t * trunkTop, tr * (1 - t * (birch ? 0.8 : 0.35)) + (k === 0 ? tr * 0.25 : 0), Math.sin(t * 2.4) * 0.25, Math.cos(t * 1.7) * 0.12 - 0.12]); }
  trunk.tube(rings, lod ? 5 : 9, barkC, birch ? 0.6 : 1);
  // couronne en plusieurs masses (lobes) : silhouette irrégulière, trouées où l'on voit les charpentières
  const nLobes = birch ? 6 : 8;
  const lobes = [], RL = mulberry32(seed * 7 + (birch ? 911 : 577));   // même silhouette pour les deux niveaux de détail
  for (let i = 0; i < nLobes; i++) {
    const a = (i / nLobes) * Math.PI * 2 + RL() * 0.9;
    const top = i === 0;
    const rad = top ? 0.1 : 0.5 + RL() * 0.42;
    const c = V3(Math.cos(a) * crownR.x * rad * 0.78, crownC.y + (top ? crownR.y * 0.42 : (RL() - 0.5) * crownR.y * 0.85), Math.sin(a) * crownR.z * rad * 0.78);
    const k = (top ? 0.62 : 0.4 + RL() * 0.22) * (lod ? 1.08 : 1);
    const r = V3(crownR.x * k * (0.9 + RL() * 0.25), crownR.y * k * (0.75 + RL() * 0.3), crownR.z * k * (0.9 + RL() * 0.25));
    lobes.push({ c, r, w: r.x * r.y * r.z });
  }
  const wsum = lobes.reduce((a, l) => a + l.w, 0);
  if (!lod) {
    // charpentières : du haut du fût vers chaque lobe, avec une ramification secondaire
    const top = V3(rings[nr][2] * 0.6, trunkTop * (birch ? 0.5 : 0.92), rings[nr][3]);
    lobes.forEach((L, i) => {
      const start = top.clone().add(V3(0, birch ? i * 0.9 : (R() - 0.5) * 0.8, 0));
      const end = L.c.clone().multiplyScalar(0.92).add(V3(0, -L.r.y * 0.2, 0));
      trunk.limb(start, end, tr * (birch ? 0.28 : 0.5) * (i === 0 ? 0.9 : 0.75), 0.05, 5, barkC);
      if (!birch) {
        const mid = start.clone().lerp(end, 0.55), a = Math.atan2(end.z, end.x) + (R() > 0.5 ? 0.8 : -0.8);
        trunk.limb(mid, mid.clone().add(V3(Math.cos(a) * 2.2, 1.4 + R() * 1.2, Math.sin(a) * 2.2)), 0.11, 0.03, 4, barkC);
      }
    });
  }
  const cards = lod ? (birch ? 24 : 40) : (birch ? 70 : 125);
  const cell = birch ? 3 : 1;
  for (let i = 0; i < cards; i++) {
    // tirage d'un lobe selon son volume, puis répartition en coque (plus dense vers l'extérieur)
    let pick = R() * wsum, L = lobes[0];
    for (const l of lobes) { pick -= l.w; if (pick <= 0) { L = l; break; } }
    let d; do { d = V3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.08);
    d.normalize();
    const rr = 0.5 + 0.5 * Math.sqrt(R());
    const pos = V3(L.c.x + d.x * L.r.x * rr, L.c.y + d.y * L.r.y * rr, L.c.z + d.z * L.r.z * rr);
    // normale : mélange du lobe et de la couronne entière (ombrage doux, volume lisible)
    const dc = pos.clone().sub(crownC); dc.y *= 0.8; dc.normalize();
    const n = d.clone().multiplyScalar(0.55).add(dc.multiplyScalar(0.45)).add(V3(0, 0.3, 0)).normalize();
    const t1 = V3(R() - 0.5, R() - 0.5, R() - 0.5).cross(d).normalize();
    const t2 = d.clone().cross(t1).normalize();
    const sz = (lod ? (birch ? 3.4 : 4.6) : (birch ? 2.0 : 2.9)) * (0.8 + R() * 0.45);
    // occlusion : le cœur et le dessous de la couronne sont sombres, la calotte éclairée
    const outer = Math.min(1, pos.clone().sub(crownC).length() / Math.max(crownR.x, crownR.y));
    const ao = (0.3 + 0.7 * (0.5 + 0.5 * n.y)) * (0.45 + 0.55 * outer) * (0.9 + R() * 0.2);
    leaves.card(pos, t1.multiplyScalar(sz), t2.multiplyScalar(sz), cell, n, [ao * 0.85, ao * 1.12], R(), true);
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: tr };
}

// petite sphère facettée ajoutée à un GB (noix de coco, fruits)
function blob(gb, c, r, col, seg = 6) {
  const base = gb.p.length / 3;
  for (let i = 0; i <= seg; i++) {
    const th = i / seg * Math.PI;
    for (let j = 0; j <= seg; j++) {
      const ph = j / seg * Math.PI * 2, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      const k = 0.85 + 0.15 * ny;
      gb.v(c.x + nx * r, c.y + ny * r * 1.1, c.z + nz * r, nx, ny, nz, j / seg, i / seg, col[0] * k, col[1] * k, col[2] * k, 0);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) {
    const a = base + i * (seg + 1) + j, b = a + 1, c2 = a + seg + 1, d = c2 + 1;
    gb.t(a, b, c2); gb.t(b, d, c2);
  }
}

// Cocotier : stipe annelé et arqué, couronne de palmes en vraie géométrie (rachis + folioles pendantes en V),
// palmes sèches pendantes, régime de noix de coco. Hauteur de référence 14 m.
export function palm(lod, seed = 1) {
  const R = mulberry32(seed + 900 + lod * 7);
  const trunk = new GB(), leaves = new GB();
  const H = 13.5, bend = 1.6 + R() * 0.6, nr = lod ? 5 : 22;
  const rings = [];
  for (let k = 0; k <= nr; k++) {
    const t = k / nr;
    const r = 0.17 + 0.1 * Math.pow(1 - t, 3) + (k === 0 ? 0.06 : 0) - 0.03 * t;
    rings.push([t * H - 0.3, r * (k % 2 && !lod ? 0.96 : 1), bend * t * t, 0]);
  }
  trunk.tube(rings, lod ? 5 : 9, [0.72, 0.64, 0.52], 1.6);
  const top = V3(bend, H - 0.3, 0);
  // régime de noix sous la couronne
  if (!lod) for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + R(), rr = 0.32 + 0.08 * R();
    blob(trunk, V3(top.x + Math.cos(a) * rr, top.y - 0.55 - (i % 3) * 0.16, top.z + Math.sin(a) * rr), 0.13, i % 3 ? [0.45, 0.5, 0.2] : [0.55, 0.42, 0.22], 6);
  }
  const nf = lod ? 9 : 17, nl = lod ? 7 : 24;
  for (let f = 0; f < nf; f++) {
    const a = f * 2.39996 + R() * 0.3;
    const dead = !lod && f >= nf - 3;                     // vieilles palmes sèches qui pendent le long du stipe
    const el = dead ? -1.25 : 0.75 - (f / nf) * 1.25 + (R() - 0.5) * 0.25;
    const L = (dead ? 3.2 : 4.4 + R() * 1.2) * (lod ? 1.05 : 1);
    const dir = V3(Math.cos(a), 0, Math.sin(a)), side = V3(-dir.z, 0, dir.x);
    const droop = dead ? 0.15 : 0.55 + 0.25 * R();
    const P = (u) => V3(top.x + dir.x * Math.cos(el) * L * u, top.y + Math.sin(el) * L * u - droop * L * u * u, top.z + dir.z * Math.cos(el) * L * u);
    const green = dead ? [0.5, 0.38, 0.22] : [0.26 + 0.06 * R(), 0.42 + 0.08 * R(), 0.12];
    // rachis : fine nervure centrale
    if (!lod) for (let k = 0; k < 6; k++) trunk.limb(P(k / 6), P((k + 1) / 6), 0.035 * (1 - k / 7), 0.03 * (1 - (k + 1) / 7), 3, [0.55, 0.52, 0.3]);
    for (let i = 0; i < nl; i++) {
      const u = 0.1 + 0.9 * (i + 0.5) / nl, p0 = P(u), tg = P(Math.min(1, u + 0.02)).sub(P(Math.max(0, u - 0.02))).normalize();
      const ll = (0.25 + 0.95 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.7)) * (dead ? 0.6 : 1) * (lod ? 1.3 : 1);
      for (const sd of [-1, 1]) {
        const out = side.clone().multiplyScalar(sd * 0.8).add(V3(0, dead ? -0.9 : -0.55, 0)).add(tg.clone().multiplyScalar(0.45)).normalize();
        const tip = p0.clone().add(out.clone().multiplyScalar(ll));
        const wv = tg.clone().multiplyScalar(lod ? 0.09 : 0.055);
        const n = new THREE.Vector3().crossVectors(tg, out).normalize(); if (n.y < 0) n.negate();
        const sh = 0.7 + 0.3 * u, c0 = [green[0] * sh * 0.8, green[1] * sh * 0.8, green[2] * sh * 0.8];
        const tipC = dead ? green : [green[0] * 1.25 + 0.05, green[1] * 1.12, green[2]];
        const rn = R();
        const i0 = leaves.v(p0.x - wv.x, p0.y - wv.y, p0.z - wv.z, n.x, n.y, n.z, 0, 0, c0[0], c0[1], c0[2], rn);
        const i1 = leaves.v(p0.x + wv.x, p0.y + wv.y, p0.z + wv.z, n.x, n.y, n.z, 0, 0, c0[0], c0[1], c0[2], rn);
        const mid = p0.clone().lerp(tip, 0.55).add(wv.clone().multiplyScalar(0.6));
        const i2 = leaves.v(mid.x, mid.y, mid.z, n.x, n.y, n.z, 0, 0, (c0[0] + tipC[0]) / 2, (c0[1] + tipC[1]) / 2, (c0[2] + tipC[2]) / 2, rn);
        const i3 = leaves.v(tip.x, tip.y, tip.z, n.x, n.y, n.z, 0, 0, tipC[0], tipC[1], tipC[2], rn);
        leaves.t(i0, i1, i2); leaves.t(i0, i2, i3);
      }
    }
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: 0.22 };
}

// Pin parasol : fût nu et penché qui se divise en charpentières, couronne plate en ombrelle. Hauteur 15 m.
export function stonepine(lod, seed = 1) {
  const R = mulberry32(seed + 1200 + lod * 7);
  const trunk = new GB(), leaves = new GB();
  const H = 15, lean = 0.9 + R() * 0.8, fork = 8.2;
  const rings = [], nr = lod ? 3 : 8, barkC = [0.9, 0.66, 0.56];
  for (let k = 0; k <= nr; k++) { const t = k / nr; rings.push([-0.3 + t * fork, 0.34 * (1 - 0.35 * t) + (k === 0 ? 0.1 : 0), lean * t * t + Math.sin(t * 4) * 0.12, 0]); }
  trunk.tube(rings, lod ? 5 : 8, barkC, 1);
  const top = V3(lean, fork - 0.3, 0), crownC = V3(lean * 1.3, 12.8, 0), crownR = V3(6.2, 1.9, 6.2);
  const nb = lod ? 3 : 5;
  for (let i = 0; i < nb; i++) {
    const a = i / nb * Math.PI * 2 + R() * 0.5;
    const e = V3(crownC.x + Math.cos(a) * crownR.x * 0.55, crownC.y - 0.6 - R() * 0.6, Math.sin(a) * crownR.z * 0.55);
    const mid = top.clone().lerp(e, 0.5).add(V3(0, 0.8, 0));
    trunk.limb(top, mid, 0.2, 0.14, 5, barkC); trunk.limb(mid, e, 0.14, 0.05, 4, barkC);
  }
  const cards = lod ? 16 : 90;
  for (let i = 0; i < cards; i++) {
    let d; do { d = V3(R() * 2 - 1, R() * 1.4 - 0.4, R() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.1);
    d.normalize();
    const rr = 0.6 + 0.4 * Math.sqrt(R());
    const pos = V3(crownC.x + d.x * crownR.x * rr, crownC.y + d.y * crownR.y * rr, crownC.z + d.z * crownR.z * rr);
    const n = d.clone().add(V3(0, 0.8, 0)).normalize();
    const t1 = V3(R() - 0.5, 0.15 * (R() - 0.5), R() - 0.5).normalize(), t2 = n.clone().cross(t1).normalize();
    const sz = (lod ? 5.2 : 3.0) * (0.8 + R() * 0.4);
    const ao = 0.45 + 0.55 * (0.5 + 0.5 * d.y);
    leaves.card(pos, t1.multiplyScalar(sz), t2.multiplyScalar(sz * 0.8), 0, n, [ao * 0.85, ao * 1.08], R(), true);
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: 0.34 };
}

// Figuier tropical : tronc épais à contreforts, racines aériennes tombant des branches, vaste couronne. 18 m.
export function fig(lod, seed = 1) {
  const R = mulberry32(seed + 1500 + lod * 7);
  const trunk = new GB(), leaves = new GB();
  const H = 18, tr = 0.7, top = 6.5, barkC = [0.86, 0.84, 0.78];
  const rings = [], nr = lod ? 2 : 6;
  for (let k = 0; k <= nr; k++) { const t = k / nr; rings.push([-0.3 + t * top, tr * (1 - 0.3 * t) + (k === 0 ? 0.25 : 0), Math.sin(t * 2) * 0.2, 0]); }
  trunk.tube(rings, lod ? 6 : 10, barkC, 1.2);
  // contreforts : lames rayonnantes au pied
  const nbt = lod ? 4 : 7;
  for (let i = 0; i < nbt; i++) {
    const a = i / nbt * Math.PI * 2 + R() * 0.4, L = 1.6 + R() * 0.9;
    trunk.limb(V3(Math.cos(a) * L, -0.25, Math.sin(a) * L), V3(Math.cos(a) * tr * 0.5, 2.4 + R(), Math.sin(a) * tr * 0.5), 0.12, 0.3, 5, barkC);
  }
  const crownC = V3(0, 12.5, 0), crownR = V3(8.5, 4.2, 8.5);
  const nl = lod ? 4 : 7;
  for (let i = 0; i < nl; i++) {
    const a = i / nl * Math.PI * 2 + R() * 0.5;
    const s0 = V3(0, top - 0.6 + R() * 0.8, 0), e = V3(Math.cos(a) * crownR.x * 0.7, crownC.y - 1 + R() * 2, Math.sin(a) * crownR.z * 0.7);
    trunk.limb(s0, e, 0.34, 0.08, lod ? 4 : 6, barkC);
    // racines aériennes : de la charpentière jusqu'au sol
    if (!lod) for (let k = 0; k < 2; k++) {
      const u = 0.45 + 0.3 * k + R() * 0.1, p = s0.clone().lerp(e, u);
      trunk.limb(p, V3(p.x + (R() - 0.5) * 0.3, -0.3, p.z + (R() - 0.5) * 0.3), 0.035, 0.07, 4, [0.78, 0.74, 0.66]);
    }
  }
  const cards = lod ? 18 : 120;
  for (let i = 0; i < cards; i++) {
    let d; do { d = V3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.08);
    d.normalize();
    const rr = 0.55 + 0.45 * Math.sqrt(R());
    const pos = V3(crownC.x + d.x * crownR.x * rr, crownC.y + d.y * crownR.y * rr, crownC.z + d.z * crownR.z * rr);
    const n = d.clone().add(V3(0, 0.35, 0)).normalize();
    const t1 = V3(R() - 0.5, R() - 0.5, R() - 0.5).cross(d).normalize(), t2 = d.clone().cross(t1).normalize();
    const sz = (lod ? 5.6 : 3.6) * (0.8 + R() * 0.4);
    const ao = 0.35 + 0.6 * (0.5 + 0.5 * d.y) * (0.6 + 0.4 * rr);
    leaves.card(pos, t1.multiplyScalar(sz), t2.multiplyScalar(sz), 1, n, [ao * 0.8, ao * 0.98], R(), true);
  }
  return { trunk: trunk.build(), leaves: leaves.build(), height: H, radius: tr };
}

// Rocher : icosaèdre déformé, couleurs de lichen et de mousse sur le dessus
export function rock(seed, detail = 3) {
  // bloc rocheux : sphère déformée puis tranchée par des plans de clivage (faces planes, arêtes émoussées),
  // sommets fusionnés pour des normales lisses ; la même graine donne la même forme à tout niveau de détail
  const R = mulberry32(seed);
  const src = new THREE.IcosahedronGeometry(1, detail).attributes.position;
  const key = new Map(), P = [], idx = [];
  for (let i = 0; i < src.count; i++) {
    const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
    const k = Math.round(x * 1e4) + ',' + Math.round(y * 1e4) + ',' + Math.round(z * 1e4);
    let id = key.get(k);
    if (id === undefined) { id = P.length / 3; key.set(k, id); P.push(x, y, z); }
    idx.push(id);
  }
  const sx = 0.8 + R() * 0.6, sy = 0.5 + R() * 0.35, sz = 0.8 + R() * 0.5;
  const fr = [R() * 10, R() * 10, R() * 10, R() * 10];
  const planes = [];
  for (let k = 0; k < 8; k++) {
    let a = R() * Math.PI * 2, e = Math.asin(R() * 1.6 - 0.6);
    planes.push([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a), 0.62 + R() * 0.28]);
  }
  const n = P.length / 3, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const d = 1 + 0.13 * Math.sin(x * 2.3 + fr[0]) * Math.sin(y * 2.1 + fr[1]) * Math.sin(z * 1.9 + fr[3]) + 0.07 * Math.sin(z * 4.3 + fr[2] + x * 2.1) + 0.025 * Math.sin(x * 9.7 + y * 8.3 + z * 7.1);
    x *= d; y *= d; z *= d;
    for (const [px, py, pz, pd] of planes) {
      const s = x * px + y * py + z * pz - pd;
      if (s > 0) { const k = s * 0.88; x -= px * k; y -= py * k; z -= pz * k; }
    }
    x *= sx; y *= sy; z *= sz;
    if (y < -0.12) y = -0.12 + (y + 0.12) * 0.25;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    const ao = 0.5 + 0.5 * Math.min(1, Math.max(0, (y + 0.15) / (sy * 0.9)));
    col[i * 3] = ao; col[i * 3 + 1] = ao; col[i * 3 + 2] = ao;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Touffe d'herbe : lames courbées, couleur de la base sombre à la pointe claire ; fleurs optionnelles
export function grassTuft(seed, flowers = false) {
  // trois cartes croisées texturées (atlas couvert-au-sol, moitié gauche), pliées en deux segments pour le vent
  const R = mulberry32(seed);
  const gb = new GB();
  const cards = 4, rot0 = R() * Math.PI;
  for (let c = 0; c < cards; c++) {
    const a = rot0 + c * Math.PI / cards + (R() - 0.5) * 0.35;
    const dx = Math.cos(a), dz = Math.sin(a), nx = -dz, nz = dx;
    const w = 0.3 + R() * 0.12, h = 0.36 + R() * 0.3, lean = (R() - 0.5) * 0.24;
    const ox = (R() - 0.5) * 0.14, oz = (R() - 0.5) * 0.14;
    const u0 = 0.055 + (R() - 0.5) * 0.04, u1 = u0 + 0.39;
    const nl = Math.hypot(nx * 0.35, 1, nz * 0.35), n = [nx * 0.35 / nl, 1 / nl, nz * 0.35 / nl];
    const seg = 2, base = gb.p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, y = h * t, off = lean * t * t, l = 0.38 + 0.62 * t;
      gb.v(ox - dx * w + nx * off, y, oz - dz * w + nz * off, n[0], n[1], n[2], u0, t, l, l, l, R() * 0.9);
      gb.v(ox + dx * w + nx * off, y, oz + dz * w + nz * off, n[0], n[1], n[2], u1, t, l, l, l, R() * 0.9);
    }
    for (let k = 0; k < seg; k++) { const a0 = base + k * 2; gb.t(a0, a0 + 1, a0 + 2); gb.t(a0 + 1, a0 + 3, a0 + 2); }
  }
  if (flowers) {
    // fleurs des prés : corolle à cinq pétales + coeur, tige fine (UV sur le carré blanc de l'atlas)
    const cols = [[1.5, 1.5, 1.4], [1.6, 1.3, 0.25], [0.8, 0.5, 1.35], [1.5, 0.35, 0.3], [1.2, 1.25, 1.35]];
    const FU = 0.985, FV = 0.975;
    for (let f = 0; f < 3; f++) {
      const c = cols[(R() * cols.length) | 0];
      const x = (R() - 0.5) * 0.34, z = (R() - 0.5) * 0.34, y = 0.4 + R() * 0.3, s = 0.028 + R() * 0.018;
      const base = gb.p.length / 3;
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * Math.PI * 2, rr = s * (k % 2 ? 0.55 : 1.0);
        gb.v(x + Math.cos(a) * rr, y + (k % 2 ? 0.004 : -0.004), z + Math.sin(a) * rr, 0, 1, 0, FU, FV, c[0], c[1], c[2], 2);
      }
      gb.v(x, y + 0.008, z, 0, 1, 0, FU, FV, c[0] * 1.1, c[1] * 0.95, c[2] * 0.4, 2);
      for (let k = 0; k < 10; k++) gb.t(base + 10, base + (k + 1) % 10, base + k);
      const tb = gb.p.length / 3;
      gb.v(x - 0.004, 0, z, 0, 1, 0, FU, FV, 0.16, 0.26, 0.08, 0); gb.v(x + 0.004, 0, z, 0, 1, 0, FU, FV, 0.16, 0.26, 0.08, 0);
      gb.v(x - 0.003, y, z, 0, 1, 0, FU, FV, 0.3, 0.42, 0.14, 0); gb.v(x + 0.003, y, z, 0, 1, 0, FU, FV, 0.3, 0.42, 0.14, 0);
      gb.t(tb, tb + 1, tb + 2); gb.t(tb + 1, tb + 3, tb + 2);
    }
  }
  return gb.build();
}

// Fougère : frondes arquées texturées (atlas couvert-au-sol, moitié droite)
export function fern(seed) {
  const R = mulberry32(seed);
  const gb = new GB();
  const fr = 9;
  for (let f = 0; f < fr; f++) {
    const a = (f / fr) * Math.PI * 2 + R() * 0.5;
    const dx = Math.cos(a), dz = Math.sin(a);
    const L = 0.7 + R() * 0.5, W = L * 0.44, rise = 0.5 + R() * 0.25, roll = (R() - 0.5) * 0.5;
    // axe latéral légèrement incliné (les frondes ne sont jamais parfaitement à plat)
    const sx = -dz * Math.cos(roll), sy = Math.sin(roll), sz = dx * Math.cos(roll);
    const seg = 6, base = gb.p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const hz = L * t * 0.92, y = 0.03 + L * (rise * Math.sin(t * 2.0) - 0.45 * t * t);
      const cx = dx * hz, cz = dz * hz;
      const l = 0.45 + 0.55 * Math.min(1, t * 1.6);
      const ww = W * 0.5;
      gb.v(cx - sx * ww, y - sy * ww, cz - sz * ww, 0, 1, 0, 0.5, t, l, l, l, R() * 0.9);
      gb.v(cx + sx * ww, y + sy * ww, cz + sz * ww, 0, 1, 0, 0.995, t, l, l, l, R() * 0.9);
    }
    for (let k = 0; k < seg; k++) { const a0 = base + k * 2; gb.t(a0, a0 + 1, a0 + 2); gb.t(a0 + 1, a0 + 3, a0 + 2); }
  }
  return gb.build();
}

// Buisson à baies : boule de cartes de feuillage + baies
export function bush(seed) {
  const R = mulberry32(seed);
  const gb = new GB();
  for (let i = 0; i < 26; i++) {
    let d; do { d = V3(R() * 2 - 1, R(), R() * 2 - 1); } while (d.lengthSq() > 1 || d.lengthSq() < 0.1);
    d.normalize();
    const pos = V3(d.x * 0.7, 0.45 + d.y * 0.55, d.z * 0.7);
    const t1 = V3(R() - 0.5, R() - 0.5, R() - 0.5).cross(d).normalize(), t2 = d.clone().cross(t1).normalize();
    const ao = 0.55 + 0.45 * d.y;
    gb.card(pos, t1.multiplyScalar(0.95), t2.multiplyScalar(0.95), 1, d.clone().add(V3(0, 0.3, 0)).normalize(), [ao * 0.85, ao * 1.05], R(), true);
  }
  return gb.build();
}
export function berries(seed) {
  const R = mulberry32(seed + 1);
  const gb = new GB();
  for (let i = 0; i < 30; i++) {
    let d; do { d = V3(R() * 2 - 1, R(), R() * 2 - 1); } while (d.lengthSq() > 1);
    d.normalize();
    const cx = d.x * 0.72, cy = 0.45 + d.y * 0.58, cz = d.z * 0.72, s = 0.035;
    const base = gb.p.length / 3;
    const c = R() < 0.5 ? [0.55, 0.03, 0.08] : [0.2, 0.1, 0.45];
    const pts = [[0, s, 0], [s, 0, 0], [0, 0, s], [-s, 0, 0], [0, 0, -s], [0, -s, 0]];
    for (const q of pts) { const l = Math.hypot(...q); gb.v(cx + q[0], cy + q[1], cz + q[2], q[0] / l, q[1] / l, q[2] / l, 0, 0, c[0], c[1], c[2], 0); }
    const F = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]];
    for (const f of F) gb.t(base + f[0], base + f[1], base + f[2]);
  }
  return gb.build();
}

// Petits objets ramassables
export function stick() {
  const gb = new GB();
  gb.limb(V3(-0.55, 0.03, 0), V3(0.55, 0.05, 0.04), 0.025, 0.017, 5, [0.36, 0.26, 0.17]);
  gb.limb(V3(0.1, 0.04, 0.01), V3(0.32, 0.07, 0.16), 0.012, 0.006, 4, [0.36, 0.26, 0.17]);
  return gb.build();
}
// ---- ressources du littoral
// coque striée : éventail de côtes rayonnantes, nacre claire
export function shell() {
  const gb = new GB(), n = 9, m = 6;
  for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) {
    const r = i / m * 0.05, a = (j / n - 0.5) * 2.4, rib = 0.004 * Math.cos(j * Math.PI * 1.0) * (i / m);
    const y = 0.022 * Math.sin(Math.PI * 0.5 * (1 - i / m)) * (1 - Math.pow(Math.abs(j / n - 0.5) * 2, 2)) + rib;
    const k = 0.75 + 0.25 * (j % 2);
    gb.v(Math.sin(a) * r, y, -Math.cos(a) * r * 0.9 + 0.02, 0, 1, 0, j / n, i / m, 0.86 * k, 0.78 * k, 0.68 * k, 0);
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1; gb.t(a, b, c); gb.t(b, d, c); }
  const g = gb.build(); g.computeVertexNormals(); return g;
}
// bois flotté : branche blanchie, polie par la mer, tordue, avec un moignon de racine
export function driftwood() {
  const gb = new GB(), C = [0.72, 0.68, 0.6];
  gb.limb(V3(-0.75, 0.05, -0.05), V3(-0.1, 0.07, 0.04), 0.06, 0.05, 6, C);
  gb.limb(V3(-0.1, 0.07, 0.04), V3(0.7, 0.06, -0.06), 0.05, 0.03, 6, C);
  gb.limb(V3(0.25, 0.06, 0.0), V3(0.5, 0.09, 0.28), 0.022, 0.01, 4, C);
  gb.limb(V3(-0.75, 0.05, -0.05), V3(-0.95, 0.12, 0.12), 0.05, 0.015, 4, C);
  return gb.build();
}
// laisse d'algues : rubans plats, bruns-verts, enchevêtrés sur le sable
export function seaweed() {
  const gb = new GB(), R = mulberry32(77);
  for (let k = 0; k < 7; k++) {
    let x = (R() - 0.5) * 0.3, z = (R() - 0.5) * 0.3, a = R() * 6.28;
    const w = 0.025 + R() * 0.02, base = gb.p.length / 3, col = R() < 0.5 ? [0.22, 0.24, 0.1] : [0.3, 0.24, 0.1];
    for (let i = 0; i <= 8; i++) {
      a += (R() - 0.5) * 0.8;
      const nx = -Math.sin(a), nz = Math.cos(a), y = 0.012 + 0.008 * Math.sin(i * 1.7 + k);
      gb.v(x + nx * w, y, z + nz * w, 0, 1, 0, 0, i / 8, col[0], col[1], col[2], 0);
      gb.v(x - nx * w, y, z - nz * w, 0, 1, 0, 1, i / 8, col[0] * 0.8, col[1] * 0.8, col[2] * 0.8, 0);
      x += Math.cos(a) * 0.07; z += Math.sin(a) * 0.07;
    }
    for (let i = 0; i < 8; i++) { const a0 = base + i * 2; gb.t(a0, a0 + 2, a0 + 1); gb.t(a0 + 1, a0 + 2, a0 + 3); }
  }
  return gb.build();
}
// noix de coco tombée : coque fibreuse, trois pores
export function coconut() {
  const gb = new GB();
  blob(gb, V3(0, 0.1, 0), 0.1, [0.42, 0.3, 0.17], 8);
  blob(gb, V3(0.02, 0.19, 0.03), 0.015, [0.2, 0.14, 0.08], 4);
  return gb.build();
}
// crabe : carapace, pinces, pattes articulées
export function crab() {
  const gb = new GB(), C = [0.62, 0.28, 0.16];
  blob(gb, V3(0, 0.035, 0), 0.045, C, 7);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) { const z = -0.02 + i * 0.022; gb.limb(V3(sx * 0.035, 0.03, z), V3(sx * 0.075, 0.045, z + 0.01), 0.006, 0.005, 3, C); gb.limb(V3(sx * 0.075, 0.045, z + 0.01), V3(sx * 0.1, 0.0, z + 0.02), 0.005, 0.003, 3, C); }
    gb.limb(V3(sx * 0.03, 0.035, -0.035), V3(sx * 0.055, 0.045, -0.075), 0.008, 0.008, 3, C);
    blob(gb, V3(sx * 0.06, 0.045, -0.085), 0.016, [0.7, 0.32, 0.18], 5);
  }
  for (const sx of [-1, 1]) blob(gb, V3(sx * 0.015, 0.07, -0.035), 0.006, [0.05, 0.05, 0.05], 3);
  return gb.build();
}
export function pebble(seed, dark = false) {
  const g = rock(seed, 1);
  g.scale(0.09, 0.09, 0.09);
  const c = g.attributes.color;
  for (let i = 0; i < c.count; i++) {
    if (dark) c.setXYZ(i, 0.12 + 0.05 * (i % 3), 0.12, 0.14);
    else c.setXYZ(i, 0.5, 0.49, 0.46);
  }
  return g;
}
// motte de glaise : galette humide, grise-ocre, luisante
export function clay() {
  const g = rock(57, 1);
  g.scale(0.2, 0.06, 0.16);
  const c = g.attributes.color, P = g.attributes.position;
  for (let i = 0; i < c.count; i++) { const k = 0.92 + 0.08 * Math.sin(P.getX(i) * 40 + P.getZ(i) * 31); c.setXYZ(i, 0.5 * k, 0.43 * k, 0.37 * k); }
  return g;
}
export function mushroom() {
  const gb = new GB();
  gb.limb(V3(0, 0, 0), V3(0, 0.07, 0), 0.012, 0.01, 6, [0.85, 0.82, 0.72]);
  const base = gb.p.length / 3, seg = 10, r = 0.045;
  gb.v(0, 0.1, 0, 0, 1, 0, 0, 0, 0.55, 0.32, 0.16, 0);
  for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2; gb.v(Math.cos(a) * r, 0.065, Math.sin(a) * r, Math.cos(a), 0.5, Math.sin(a), 0, 0, 0.45, 0.26, 0.12, 0); }
  for (let s = 0; s < seg; s++) gb.t(base, base + s + 2, base + s + 1);
  return gb.build();
}
export function fibrePlant(seed) {
  // ortie / herbe haute fibreuse, plus grande et plus foncée que l'herbe
  const g = grassTuft(seed + 900);
  g.scale(1.25, 2.2, 1.25);
  const c = g.attributes.color;
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.7, c.getY(i) * 0.85, c.getZ(i) * 0.55);
  return g;
}
export function bracket() {
  // amadouvier : champignon en console sur un bouleau
  const gb = new GB();
  const seg = 9, base = gb.p.length / 3;
  gb.v(0, 0, 0, 0, 1, 0, 0, 0, 0.45, 0.38, 0.3, 0);
  for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI - Math.PI / 2; gb.v(Math.cos(a) * 0.11, 0.0, Math.sin(a) * 0.14, Math.cos(a), 0.6, Math.sin(a), 0, 0, 0.36, 0.3, 0.24, 0); }
  for (let s = 0; s < seg; s++) gb.t(base, base + s + 2, base + s + 1);
  const b2 = gb.p.length / 3;
  gb.v(0, -0.05, 0, 0, -1, 0, 0, 0, 0.6, 0.55, 0.45, 0);
  for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI - Math.PI / 2; gb.v(Math.cos(a) * 0.11, 0.0, Math.sin(a) * 0.14, Math.cos(a), -0.6, Math.sin(a), 0, 0, 0.55, 0.5, 0.4, 0); }
  for (let s = 0; s < seg; s++) gb.t(b2, b2 + s + 1, b2 + s + 2);
  return gb.build();
}

// ail des ours : rosette de 2 à 4 grandes feuilles lancéolées arquées, hampe portant une ombelle d'étoiles blanches
export function ramsons(seed) {
  const R = mulberry32(seed * 7 + 3), gb = new GB();
  const leaf = (a, L, W, lift, col) => {
    const ca = Math.cos(a), sa = Math.sin(a), N = 8, base = gb.p.length / 3;
    for (let k = 0; k <= N; k++) {
      const t = k / N, w = W * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.002;
      const d = L * t, y = lift * Math.sin(Math.PI * t * 0.85) + 0.004, dy = lift * Math.PI * 0.85 * Math.cos(Math.PI * t * 0.85) / L;
      // nervure médiane creusée : les bords remontent un peu
      const nx = -ca * dy, nz = -sa * dy, nl = Math.hypot(nx, 1, nz);
      const sh = 0.75 + 0.25 * t;
      for (const s of [-1, 0, 1]) {
        const px = ca * d - sa * w * s, pz = sa * d + ca * w * s, py = y + Math.abs(s) * w * 0.25;
        gb.v(px, py, pz, nx / nl, 1 / nl, nz / nl, t, (s + 1) / 2, col[0] * sh * (s ? 1 : 0.85), col[1] * sh * (s ? 1 : 0.9), col[2] * sh, R());
      }
    }
    for (let k = 0; k < N; k++) for (let s = 0; s < 2; s++) {
      const a0 = base + k * 3 + s, b0 = a0 + 1, c0 = a0 + 3, d0 = c0 + 1;
      gb.t(a0, c0, b0); gb.t(b0, c0, d0); gb.t(a0, b0, c0); gb.t(b0, d0, c0);   // deux faces
    }
  };
  const n = 2 + Math.floor(R() * 3), a0 = R() * 6.28;
  for (let i = 0; i < n; i++) leaf(a0 + i * 6.28 / n + (R() - 0.5) * 0.6, 0.2 + R() * 0.07, 0.03 + R() * 0.012, 0.1 + R() * 0.05, [0.16, 0.36 + R() * 0.06, 0.1]);
  // hampe et ombelle
  const hx = (R() - 0.5) * 0.03, hz = (R() - 0.5) * 0.03, H = 0.22 + R() * 0.06;
  for (const [ox, oz] of [[0.003, 0], [-0.003, 0]]) {
    const b = gb.p.length / 3;
    gb.v(ox, 0, oz, 0, 0, 1, 0, 0, 0.2, 0.36, 0.14); gb.v(-ox, 0, -oz + 0.003, 0, 0, 1, 1, 0, 0.2, 0.36, 0.14);
    gb.v(hx + ox, H, hz + oz, 0, 0, 1, 0, 1, 0.3, 0.45, 0.2); gb.v(hx - ox, H, hz - oz + 0.003, 0, 0, 1, 1, 1, 0.3, 0.45, 0.2);
    gb.t(b, b + 2, b + 1); gb.t(b + 1, b + 2, b + 3); gb.t(b, b + 1, b + 2); gb.t(b + 1, b + 3, b + 2);
  }
  for (let f = 0; f < 11; f++) {
    const fa = f * 2.4, fr = 0.012 + 0.022 * Math.sqrt(f / 11), fx = hx + Math.cos(fa) * fr, fz = hz + Math.sin(fa) * fr, fy = H + 0.012 - fr * 0.4;
    const c = gb.p.length / 3, s = 0.007;
    gb.v(fx, fy + 0.002, fz, 0, 1, 0, 0.5, 0.5, 0.95, 0.96, 0.9);
    for (let p = 0; p < 6; p++) { const pa = p / 6 * 6.28 + f; gb.v(fx + Math.cos(pa) * s * (p % 2 ? 0.45 : 1), fy, fz + Math.sin(pa) * s * (p % 2 ? 0.45 : 1), 0, 1, 0, 0, 0, 0.92, 0.93, 0.88); }
    for (let p = 0; p < 6; p++) { gb.t(c, c + 1 + (p + 1) % 6, c + 1 + p); gb.t(c, c + 1 + p, c + 1 + (p + 1) % 6); }
  }
  return gb.build();
}
// morille : pied blanc creux, chapeau conique alvéolé (crêtes claires, alvéoles sombres)
export function morel(seed = 1) {
  const R = mulberry32(seed * 13 + 5), gb = new GB();
  gb.tube([[0, 0.016, 0, 0], [0.025, 0.013, 0, 0], [0.045, 0.014, 0, 0]], 8, [0.86, 0.8, 0.66]);
  const NR = 9, NS = 12, base = gb.p.length / 3, H = 0.07 + R() * 0.02;
  for (let k = 0; k <= NR; k++) {
    const t = k / NR, y = 0.04 + t * H, r = 0.024 * Math.pow(1 - t, 0.85) * (1 + 0.25 * Math.sin(t * 3.1)) + 0.002;
    for (let s = 0; s <= NS; s++) {
      const a = s / NS * 6.28, pit = Math.abs(Math.sin(a * 3 + k * 1.3)) * Math.abs(Math.sin(t * 9 + s * 0.7));
      const rr = r * (1 - 0.18 * pit), dk = 1 - 0.55 * pit;
      gb.v(Math.cos(a) * rr, y, Math.sin(a) * rr, Math.cos(a), 0.45, Math.sin(a), s / NS, t, 0.42 * dk, 0.33 * dk, 0.22 * dk);
    }
  }
  for (let k = 0; k < NR; k++) for (let s = 0; s < NS; s++) { const a = base + k * (NS + 1) + s, b = a + 1, c = a + NS + 1, d = c + 1; gb.t(a, c, b); gb.t(b, c, d); }
  return gb.build();
}
