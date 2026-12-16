// WILDERNESS — creuser pour de vrai : trous, puits, galeries, grottes.
// Là où l'on creuse, le sol devient volumique : champ de densité = terrain d'origine (hauteur − y) dont on retire les
// volumes excavés (capsules à paroi rugueuse, fondues entre elles). Ce champ est maillé en « surface nets » par tronçons
// de 8 m ; au-dessus des colonnes creusées, le terrain en hauteur est percé (masque) et le maillage volumique prend le
// relais, surface comprise. Chaque sommet porte sa profondeur sous la surface d'origine (strates : humus, terre à
// racines, argile, roche altérée, roche) et la part de ciel qu'il voit (le fond d'une galerie est noir, l'entrée éclairée).
// La marche, les murs et le plafond suivent le volume ; les arbres sapés basculent ; tout est partagé en coop et sauvegardé.
import * as THREE from 'three';
import { clamp, smooth, hash2 } from './noise.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { U } from './shaders.js';

const VS = 0.5, CN = 16, CS = VS * CN;          // voxel 0,5 m ; tronçon 16³ voxels = 8 m
const NS = CN + 3, NC = NS - 1;                 // échantillons et cellules par axe (une rangée de recouvrement de chaque côté)
const MASK_N = 128, MASK_SPAN = MASK_N * CS;    // masque de perçage : 1 024 m autour du joueur, une cellule par colonne
const MAX_CARVES = 5000, GRASS_N = 24, GRID = 4;
const EMPTY = [];

// arêtes du cube (sommets 0..7, bit 1 = x, 2 = y, 4 = z)
const EDGES = [];
for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) EDGES.push(q, q | b);
// directions de la visibilité du ciel : zénith et deux couronnes
const SKY = [[0, 1, 0, 1.6]];
for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, e = 0.95; SKY.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 1]); }
for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, e = 0.38; SKY.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.55]); }
const SKY_W = SKY.reduce((s, d) => s + d[3], 0);

// bruit de valeur 3D (rugosité des parois)
function h3(x, y, z) { return hash2(x, y * 7919 + z * 104729, 13); }
function vn3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
  const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), h = h3(ix + 1, iy + 1, iz + 1);
  const l0 = a + (b - a) * fx, l1 = c + (d - c) * fx, l2 = e + (f - e) * fx, l3 = g + (h - g) * fx;
  const m0 = l0 + (l1 - l0) * fy, m1 = l2 + (l3 - l2) * fy;
  return m0 + (m1 - m0) * fz;
}
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }

export class Excavation {
  constructor(g) {
    this.g = g; this.world = g.world;
    this.carves = []; this.grid = new Map();
    this.cols = new Map(); this.chunks = new Map(); this.queue = new Set();
    this.hc = new Map();
    this.mat = g.terrain.caveMat;
    this.maskData = new Uint8Array(MASK_N * MASK_N);
    this.maskTex = new THREE.DataTexture(this.maskData, MASK_N, MASK_N, THREE.RedFormat, THREE.UnsignedByteType);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.NearestFilter; this.maskTex.generateMipmaps = false; this.maskTex.needsUpdate = true;
    U.uHole.value = this.maskTex; U.uHoleR.value.set(0, 0, 1 / MASK_SPAN, 0);
    this.maskX = NaN; this.maskZ = NaN; this.maskDirty = true;
    this.caveK = 0; this.eyeT = 0; this.inCave = false;
    this._D = new Float32Array(NS * NS * NS); this._vid = new Int32Array(NC * NC * NC); this._c = new Float32Array(8);
    this._S = new Float32Array(6);
  }
  // ------------------------------------------------------------------ champ de densité (> 0 : plein)
  hg(ix, iz) {
    const k = ix * 131072 + iz;
    let h = this.hc.get(k);
    if (h === undefined) { h = this.world.height(ix * VS, iz * VS); this.hc.set(k, h); }
    return h;
  }
  H(x, z) {
    const fx = x / VS, fz = z / VS, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.hg(ix, iz), b = this.hg(ix + 1, iz), c = this.hg(ix, iz + 1), d = this.hg(ix + 1, iz + 1);
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }
  gkey(ix, iy, iz) { return ((ix + 8192) * 4096 + (iy + 1024)) * 16384 + (iz + 8192); }
  near(x, y, z) { return this.grid.get(this.gkey(Math.floor(x / GRID), Math.floor(y / GRID), Math.floor(z / GRID))) || EMPTY; }
  segD(c, x, y, z) {
    const px = x - c.ax, py = y - c.ay, pz = z - c.az;
    let t = c.l2 > 0 ? (px * c.dx + py * c.dy + pz * c.dz) / c.l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - c.dx * t, qy = py - c.dy * t, qz = pz - c.dz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - c.r;
  }
  carveD(list, x, y, z) {
    let e = 1e9;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], b = c.box;
      if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue;   // hors de portée : > 0,8 m de la paroi
      e = smin(e, this.segD(c, x, y, z), 0.35);
    }
    // paroi rugueuse : bosses de 10–20 cm, plus fines par-dessus (coups d'outil)
    if (e < 0.7) e += (vn3(x * 2.1, y * 2.1, z * 2.1) - 0.5) * 0.18 + (vn3(x * 5.7 + 7, y * 5.7, z * 5.7) - 0.5) * 0.06;
    return e;
  }
  dens(x, y, z) {
    let d = this.H(x, z) - y;
    if (d > -2.5) { const L = this.near(x, y, z); if (L.length) { const e = this.carveD(L, x, y, z); if (e < d) d = e; } }
    return d;
  }
  col(x, z) { return this.cols.get(Math.floor(x / CS) * 65536 + Math.floor(z / CS)); }
  // ------------------------------------------------------------------ creuser
  // capsule (a → b, rayon r) ; emit : partager avec le partenaire
  carve(ax, ay, az, bx, by, bz, r, emit = true) {
    const c = { ax, ay, az, bx, by, bz, r, dx: bx - ax, dy: by - ay, dz: bz - az };
    c.l2 = c.dx * c.dx + c.dy * c.dy + c.dz * c.dz;
    this.carves.push(c);
    if (this.carves.length > MAX_CARVES) this.carves.shift();
    const m = r + 0.8;
    const x0 = Math.min(ax, bx) - m, x1 = Math.max(ax, bx) + m, y0 = Math.min(ay, by) - m, y1 = Math.max(ay, by) + m, z0 = Math.min(az, bz) - m, z1 = Math.max(az, bz) + m;
    c.box = [x0, y0, z0, x1, y1, z1];
    for (let ix = Math.floor(x0 / GRID); ix <= Math.floor(x1 / GRID); ix++)
      for (let iy = Math.floor(y0 / GRID); iy <= Math.floor(y1 / GRID); iy++)
        for (let iz = Math.floor(z0 / GRID); iz <= Math.floor(z1 / GRID); iz++) {
          const k = this.gkey(ix, iy, iz); let L = this.grid.get(k); if (!L) this.grid.set(k, L = []); L.push(c);
        }
    // colonnes touchées : on les rend volumiques (le terrain en hauteur y sera percé quand leur maillage sera prêt)
    const mx = VS * 1.5;
    for (let cx = Math.floor((x0 - mx) / CS); cx <= Math.floor((x1 + mx) / CS); cx++)
      for (let cz = Math.floor((z0 - mx) / CS); cz <= Math.floor((z1 + mx) / CS); cz++) {
        const key = cx * 65536 + cz;
        let C = this.cols.get(key);
        if (!C) {
          let hmin = 1e9, hmax = -1e9;
          for (let i = -1; i <= CN + 1; i += 2) for (let k = -1; k <= CN + 1; k += 2) { const h = this.H(cx * CS + i * VS, cz * CS + k * VS); if (h < hmin) hmin = h; if (h > hmax) hmax = h; }
          C = { cx, cz, hmin, hmax, y0: Math.floor((hmin - 1.5) / CS), y1: Math.floor((hmax + 1.2) / CS), ready: false, pend: 0 };
          this.cols.set(key, C);
          for (let cy = C.y0; cy <= C.y1; cy++) this.dirty(cx, cy, cz, C);
        }
        const ny0 = Math.floor((y0 - 1) / CS);
        if (ny0 < C.y0) { for (let cy = ny0; cy < C.y0; cy++) this.dirty(cx, cy, cz, C); C.y0 = ny0; }
        for (let cy = Math.max(C.y0, Math.floor((y0 - mx) / CS)); cy <= Math.min(C.y1, Math.floor((y1 + mx) / CS)); cy++) this.dirty(cx, cy, cz, C);
      }
    // un arbre dont on sape le pied bascule (chez celui qui creuse : la chute est partagée)
    if (emit) this.undermine(c);
    if (this.g.veg) this.g.veg.dirty = true;
    if (emit) this.g.net.emit(['carve', ...[ax, ay, az, bx, by, bz].map(v => Math.round(v * 100) / 100), Math.round(r * 100) / 100]);
    return c;
  }
  dirty(cx, cy, cz, C) {
    const k = this.ckey(cx, cy, cz);
    if (!this.queue.has(k)) { this.queue.add(k); if (C && !C.ready) C.pend++; }
  }
  ckey(cx, cy, cz) { return ((cx + 4096) * 1024 + (cy + 512)) * 8192 + (cz + 4096); }
  undermine(c) {
    const g = this.g, veg = g.veg; if (!veg.treesNear) return;
    for (const t of veg.treesNear((c.ax + c.bx) / 2, (c.az + c.bz) / 2, c.r + 2.5)) {
      if (veg.removed.has(t.id) || veg.dyn.has(t.id)) continue;
      if (this.dens(t.x, t.y - 0.35, t.z) < 0 || this.dens(t.x, t.y + 0.2, t.z) < -0.05) {
        const a = Math.atan2(t.x - (c.ax + c.bx) / 2, t.z - (c.az + c.bz) / 2);
        g.fellTree(t, null, a);
        g.net.emit(['fell', t.id, +a.toFixed(3)]);
        g.ui.toast('Sapé à la base, l’arbre bascule !');
      }
    }
  }
  // ------------------------------------------------------------------ maillage d'un tronçon (surface nets)
  // générateur découpé en tranches : la boucle l'avance dans un budget de temps par image (jamais d'à-coup)
  *job(key) {
    const cz = key % 8192 - 4096, r1 = Math.floor(key / 8192), cy = r1 % 1024 - 512, cx = Math.floor(r1 / 1024) - 4096;
    const x0 = cx * CS - VS, y0 = cy * CS - VS, z0 = cz * CS - VS, x1 = x0 + NS * VS, y1 = y0 + NS * VS, z1 = z0 + NS * VS;
    // capsules qui peuvent toucher ce tronçon
    const set = new Set();
    for (let ix = Math.floor((x0 - 1) / GRID); ix <= Math.floor((x1 + 1) / GRID); ix++)
      for (let iy = Math.floor((y0 - 1) / GRID); iy <= Math.floor((y1 + 1) / GRID); iy++)
        for (let iz = Math.floor((z0 - 1) / GRID); iz <= Math.floor((z1 + 1) / GRID); iz++) { const L = this.grid.get(this.gkey(ix, iy, iz)); if (L) for (const c of L) if (c.box[3] >= x0 && c.box[0] <= x1 && c.box[4] >= y0 && c.box[1] <= y1 && c.box[5] >= z0 && c.box[2] <= z1) set.add(c); }
    const list = [...set];
    const D = this._D; let pos = 0, neg = 0;
    const colL = [];
    for (let k = 0; k < NS; k++) {
      for (let i = 0; i < NS; i++) {
        const x = x0 + i * VS, z = z0 + k * VS, h = this.H(x, z);
        // capsules dont l'emprise couvre cette verticale
        colL.length = 0;
        for (const c of list) if (x >= c.box[0] && x <= c.box[3] && z >= c.box[2] && z <= c.box[5]) colL.push(c);
        for (let j = 0; j < NS; j++) {
          const y = y0 + j * VS; let d = h - y;
          if (colL.length && d > -2.5) { const e = this.carveD(colL, x, y, z); if (e < d) d = e; }
          if (d === 0) d = 1e-4;
          D[(k * NS + j) * NS + i] = d;
          if (d > 0) pos++; else neg++;
        }
      }
      if (k & 1) yield;
    }
    if (!pos || !neg) { this.swap(key, null); return; }
    // sommets : un par cellule traversée, à la moyenne des points de passage sur ses arêtes
    const vid = this._vid, c = this._c, V = [];
    vid.fill(-1);
    for (let k = 0; k < NC; k++) for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
      let mask = 0;
      for (let q = 0; q < 8; q++) { const v = D[((k + (q >> 2 & 1)) * NS + (j + (q >> 1 & 1))) * NS + (i + (q & 1))]; c[q] = v; if (v > 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 24; e += 2) {
        const a = EDGES[e], b = EDGES[e + 1];
        if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
        const t = c[a] / (c[a] - c[b]);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2 & 1) + ((b >> 2 & 1) - (a >> 2 & 1)) * t; n++;
      }
      vid[(k * NC + j) * NC + i] = V.length / 3;
      V.push(x0 + (i + sx / n) * VS, y0 + (j + sy / n) * VS, z0 + (k + sz / n) * VS);
    }
    // faces : une par arête du réseau qui change de signe (arêtes possédées par ce tronçon seulement : pas de doublon)
    const I = [];
    const cell = (i, j, k) => vid[(k * NC + j) * NC + i];
    const quad = (a, b, cc, d, solidLow, ax) => {
      if (a < 0 || b < 0 || cc < 0 || d < 0) return;
      // orientation : la face regarde vers le vide
      const ux = V[b * 3] - V[a * 3], uy = V[b * 3 + 1] - V[a * 3 + 1], uz = V[b * 3 + 2] - V[a * 3 + 2];
      const vx = V[cc * 3] - V[a * 3], vy = V[cc * 3 + 1] - V[a * 3 + 1], vz = V[cc * 3 + 2] - V[a * 3 + 2];
      const nn = ax === 0 ? uy * vz - uz * vy : ax === 1 ? uz * vx - ux * vz : ux * vy - uy * vx;
      const flip = (nn > 0) !== solidLow;
      // diagonale la plus courte
      const d1 = (V[a * 3] - V[cc * 3]) ** 2 + (V[a * 3 + 1] - V[cc * 3 + 1]) ** 2 + (V[a * 3 + 2] - V[cc * 3 + 2]) ** 2;
      const d2 = (V[b * 3] - V[d * 3]) ** 2 + (V[b * 3 + 1] - V[d * 3 + 1]) ** 2 + (V[b * 3 + 2] - V[d * 3 + 2]) ** 2;
      if (d1 <= d2) { if (flip) I.push(a, cc, b, a, d, cc); else I.push(a, b, cc, a, cc, d); }
      else { if (flip) I.push(b, a, d, b, d, cc); else I.push(b, d, a, b, cc, d); }
    };
    for (let k = 1; k <= CN; k++) for (let j = 1; j <= CN; j++) for (let i = 1; i <= CN; i++) {
      const s = D[(k * NS + j) * NS + i] > 0;
      if ((D[(k * NS + j) * NS + i + 1] > 0) !== s) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s, 0);
      if ((D[(k * NS + j + 1) * NS + i] > 0) !== s) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), s, 1);
      if ((D[((k + 1) * NS + j) * NS + i] > 0) !== s) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), s, 2);
    }
    if (!I.length) { this.swap(key, null); return; }
    yield;
    // attributs : normale (gradient du champ), teinte et infos du terrain d'origine, profondeur, ciel visible
    const nv = V.length / 3, nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), info = new Float32Array(nv * 4), cav = new Float32Array(nv * 3);
    const S = this._S, W = this.world, e = 0.2, surf = new Map();
    const dl = (x, y, z) => { let d = this.H(x, z) - y; if (list.length && d > -2.5) { const q = this.carveD(list, x, y, z); if (q < d) d = q; } return d; };
    for (let v = 0; v < nv; v++) {
      const x = V[v * 3], y = V[v * 3 + 1], z = V[v * 3 + 2];
      let gx = dl(x + e, y, z) - dl(x - e, y, z), gy = dl(x, y + e, z) - dl(x, y - e, z), gz = dl(x, y, z + e) - dl(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      nor[v * 3] = -gx / gl; nor[v * 3 + 1] = -gy / gl; nor[v * 3 + 2] = -gz / gl;
      // teinte du sol d'origine : une par demi-mètre de colonne (sol, parois et voûte d'une galerie la partagent)
      const sk = Math.round(x * 2) * 65536 + Math.round(z * 2);
      let q = surf.get(sk);
      if (!q) {
        const h = this.H(x, z), sl = Math.hypot(this.H(x + 1, z) - this.H(x - 1, z), this.H(x, z + 1) - this.H(x, z - 1)) / 2;
        W.surface(x, z, h, sl, S);
        q = [S[0], S[1], S[2], S[3], S[4], sl, S[5] > 1.5 ? -(S[5] - 2) : S[5], h];
        surf.set(sk, q);
      }
      col[v * 3] = q[0]; col[v * 3 + 1] = q[1]; col[v * 3 + 2] = q[2];
      info[v * 4] = q[3]; info[v * 4 + 1] = q[4]; info[v * 4 + 2] = q[5]; info[v * 4 + 3] = q[6];
      const dep = Math.max(0, this.H(x, z) - y);
      let vis = 1;
      if (dep > 0.1) vis = this.skyVis(x + nor[v * 3] * 0.3, y + nor[v * 3 + 1] * 0.3, z + nor[v * 3 + 2] * 0.3);
      cav[v * 3] = dep; cav[v * 3 + 1] = Math.max(0.06, vis); cav[v * 3 + 2] = vis * vis * Math.min(1, vis * 1.6);
      if ((v & 47) === 47) yield;
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    G.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    G.setAttribute('color', new THREE.BufferAttribute(col, 3));
    G.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    G.setAttribute('aCave', new THREE.BufferAttribute(cav, 3));
    G.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
    G.computeBoundingBox(); G.computeBoundingSphere();
    this.swap(key, G);
  }
  // remplace le maillage d'un tronçon (l'ancien reste affiché jusqu'au dernier moment : pas de clignotement)
  swap(key, G) {
    const old = this.chunks.get(key);
    if (old) { old.mesh.parent && old.mesh.parent.remove(old.mesh); old.mesh.geometry.dispose(); this.chunks.delete(key); }
    if (!G) return;
    const mesh = new THREE.Mesh(G, this.mat);
    mesh.layers.mask = (1 << L_NEAR) | (1 << L_FAR);
    mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    this.g.scene.add(mesh);
    this.chunks.set(key, { mesh });
  }
  build(key) { const it = this.job(key); while (!it.next().done); }
  // part du ciel visible depuis ce point (rayons marchés dans le champ de densité)
  skyVis(x, y, z) {
    let s = 0;
    for (const [dx, dy, dz, w] of SKY) {
      let t = 0.35, hit = 0;
      for (let k = 0; k < 15; k++) { t += 0.55; if (this.dens(x + dx * t, y + dy * t, z + dz * t) > 0) { hit = 1 - Math.pow(t / 8.6, 2) * 0.35; break; } }
      s += w * (1 - hit);
    }
    return s / SKY_W;
  }
  // ------------------------------------------------------------------ requêtes physiques
  // sol sous (x, z) en partant de y (marche de 0,55 m) ; null : colonne intacte (on garde le terrain ordinaire)
  ground(x, z, y) {
    if (!this.col(x, z)) return null;
    // creuser ne fait que retirer : au-dessus du sol d'origine, tout est vide
    const top = y + 0.55, h0 = this.H(x, z);
    if (top < h0 && this.dens(x, top, z) > 0) return top;
    let hi = Math.min(top, h0 + 0.02), step = 0.18;
    for (let s = 0; s < 160; s++) {
      const lo = hi - step;
      if (this.dens(x, lo, z) > 0) {
        let a = lo, b = hi;
        for (let it = 0; it < 7; it++) { const m = (a + b) / 2; if (this.dens(x, m, z) > 0) a = m; else b = m; }
        return a;
      }
      hi = lo; if (s > 12) step = 0.45;
    }
    return this.H(x, z) - 80;
  }
  // sous la surface d'origine (dans un trou ou une galerie) : la pente et l'eau du terrain ordinaire ne s'appliquent plus
  under(x, z, y) { return !!this.col(x, z) && this.H(x, z) - y > 0.4; }
  // pente locale du sol creusé
  slope(x, z, y) {
    const e = 0.5, f = (v) => (v === null ? null : v > y + 0.45 ? y : v);   // une paroi n'est pas une pente
    const a = f(this.ground(x + e, z, y)), b = f(this.ground(x - e, z, y)), c = f(this.ground(x, z + e, y)), d = f(this.ground(x, z - e, y));
    if (a === null || b === null || c === null || d === null) return null;
    const hx = (a - b) / (2 * e), hz = (c - d) / (2 * e);
    return { hx, hz, slope: Math.hypot(hx, hz) };
  }
  // murs et plafond : on repousse le corps hors de la matière (gradient du champ), on se courbe sous une voûte basse ;
  // sous 1,15 m on ne passe plus (retour au pas précédent)
  ceilAt(x, y, z) { for (const hy of [1.0, 1.15, 1.35, 1.55, 1.75, 1.9]) if (this.dens(x, y + hy, z) > 0) return hy; return 9; }
  collide(p, r, P) {
    if (!this.col(p.x, p.z) && !this.col(p.x + r, p.z) && !this.col(p.x - r, p.z) && !this.col(p.x, p.z + r) && !this.col(p.x, p.z - r)) { if (P) P.lowCeil = 0; return; }
    const ceil = this.ceilAt(p.x, p.y, p.z);
    for (const hy of [0.45, 0.8, 1.15, 1.5, 1.8]) {
      if (hy > 0.6 && hy > ceil - 0.22) break;          // au-dessus : c'est la voûte, la tête se baisse
      for (let it = 0; it < 2; it++) {
        const y = p.y + hy, d = this.dens(p.x, y, p.z);
        if (d <= -r) break;
        const e = 0.12, gx = this.dens(p.x + e, y, p.z) - this.dens(p.x - e, y, p.z), gz = this.dens(p.x, y, p.z + e) - this.dens(p.x, y, p.z - e);
        const gl = Math.hypot(gx, gz); if (gl < 1e-5) break;
        const push = Math.min(0.35, d + r);
        p.x -= gx / gl * push; p.z -= gz / gl * push;
      }
    }
    if (!P) return;
    if (ceil < 1.15 && P.ox !== undefined && this.ceilAt(P.ox, p.y, P.oz) >= 1.15) { p.x = P.ox; p.z = P.oz; P.lowCeil = this.ceilAt(p.x, p.y, p.z); P.vel.x *= 0.3; P.vel.z *= 0.3; }
    else P.lowCeil = ceil < 1.95 ? ceil : 0;
    if (P.lowCeil && P.lowCeil < 1.75 && P.vel.y > 0) P.vel.y = 0;   // la tête cogne : pas de saut
  }
  // rayon du regard dans le volume : premier point plein (≤ 3,2 m)
  ray(eye, dir, far = 3.2) {
    let prev = 0;
    for (let t = 0.3; t <= far; t += 0.1) {
      if (this.dens(eye.x + dir.x * t, eye.y + dir.y * t, eye.z + dir.z * t) > 0) {
        let a = prev, b = t;
        for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (this.dens(eye.x + dir.x * m, eye.y + dir.y * m, eye.z + dir.z * m) > 0) b = m; else a = m; }
        const x = eye.x + dir.x * b, y = eye.y + dir.y * b, z = eye.z + dir.z * b;
        const e = 0.12, gx = this.dens(x + e, y, z) - this.dens(x - e, y, z), gy = this.dens(x, y + e, z) - this.dens(x, y - e, z), gz = this.dens(x, y, z + e) - this.dens(x, y, z - e);
        const gl = Math.hypot(gx, gy, gz) || 1;
        return { x, y, z, t: b, nx: -gx / gl, ny: -gy / gl, nz: -gz / gl, dep: this.H(x, z) - y };
      }
      prev = t;
    }
    return null;
  }
  // ------------------------------------------------------------------ boucle
  update(dt, cam) {
    // maillage : les tronçons les plus proches d'abord, découpés en tranches, dans un budget de temps par image
    if (this.queue.size || this.cur) {
      const t0 = performance.now(), budget = this.g.app && this.g.app.mobile ? 4 : 7;
      while (performance.now() - t0 < budget || budget < 0) {
        if (!this.cur) {
          if (!this.queue.size) break;
          let best = 0, bd = Infinity;
          for (const k of this.queue) {
            const z = k % 8192 - 4096, r1 = Math.floor(k / 8192), y = r1 % 1024 - 512, x = Math.floor(r1 / 1024) - 4096;
            const d = (x * CS + 4 - cam.x) ** 2 + (y * CS + 4 - cam.y) ** 2 * 2 + (z * CS + 4 - cam.z) ** 2;
            if (d < bd) { bd = d; best = k; }
          }
          this.queue.delete(best);
          this.cur = { key: best, it: this.job(best) };
        }
        if (this.cur.it.next().done) {
          const k = this.cur.key; this.cur = null;
          const z = k % 8192 - 4096, r1 = Math.floor(k / 8192), x = Math.floor(r1 / 1024) - 4096;
          const C = this.cols.get(x * 65536 + z);
          if (C && !C.ready && --C.pend <= 0) { C.ready = true; this.maskDirty = true; }
        }
      }
    }
    // masque de perçage centré sur le joueur
    const mx = Math.floor((cam.x - MASK_SPAN / 2) / 256) * 256, mz = Math.floor((cam.z - MASK_SPAN / 2) / 256) * 256;
    if (mx !== this.maskX || mz !== this.maskZ) { this.maskX = mx; this.maskZ = mz; this.maskDirty = true; }
    if (this.maskDirty) {
      this.maskDirty = false;
      const M = this.maskData; M.fill(0); let any = 0;
      for (const C of this.cols.values()) {
        if (!C.ready) continue;
        const i = Math.round((C.cx * CS - mx) / CS), k = Math.round((C.cz * CS - mz) / CS);
        if (i >= 0 && i < MASK_N && k >= 0 && k < MASK_N) { M[k * MASK_N + i] = 255; any = 1; }
      }
      this.maskTex.needsUpdate = true;
      U.uHoleR.value.set(mx, mz, 1 / MASK_SPAN, any);
      this.grassCarves(cam);
    }
    if (this.cols.size && ((this._gT = (this._gT || 0) + dt) > 2)) { this._gT = 0; this.grassCarves(cam); }
    // enfermement de la tête : part du ciel visible depuis les yeux (lumière, son, abri)
    this.eyeT -= dt;
    if (this.eyeT <= 0) {
      this.eyeT = 0.2;
      const C = this.col(cam.x, cam.z);
      this.inCave = !!C && this.H(cam.x, cam.z) - cam.y > -1.2;
      this.eyeVis = this.inCave ? this.skyVis(cam.x, cam.y, cam.z) : 1;
    }
    this.caveK += ((1 - (this.eyeVis ?? 1)) - this.caveK) * (1 - Math.exp(-dt * 2.5));
  }
  // l'herbe ne pousse pas au-dessus d'un trou : les capsules qui percent la surface près du joueur
  grassCarves(cam) {
    const arr = U.uCarve.value, near = [];
    for (const c of this.carves) {
      const x = (c.ax + c.bx) / 2, z = (c.az + c.bz) / 2, d = Math.hypot(x - cam.x, z - cam.z);
      if (d > 90) continue;
      const top = Math.max(c.ay, c.by) + c.r, h = this.H(x, z);
      if (top < h - 0.25) continue;
      near.push([d, x, z, c.r + Math.hypot(c.dx, c.dz) * 0.5 + 0.15, h]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < GRASS_N; i++) { const q = near[i]; if (q) arr[i].set(q[1], q[2], q[3], q[4]); else arr[i].set(0, 0, 0, -1e6); }
    U.uCarveN.value = Math.min(GRASS_N, near.length);
  }
  // ------------------------------------------------------------------ réseau et sauvegarde
  onNet(e) {
    if (e[0] !== 'carve') return false;
    const [, ax, ay, az, bx, by, bz, r] = e;
    this.carve(ax, ay, az, bx, by, bz, r, false);
    this.g.sfxAt && this.g.sfxAt(ax, az, () => this.g.audio.gather('dig', { kind: 'scoop', id: 'terre' }, 0, 0.8), ay);
    return true;
  }
  save() { return this.carves.map(c => [c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.r].map(v => Math.round(v * 100) / 100)); }
  load(S) {
    for (const ch of this.chunks.values()) { this.g.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); }
    this.carves = []; this.grid.clear(); this.cols.clear(); this.chunks.clear(); this.queue.clear(); this.cur = null; this.hc.clear(); this.maskDirty = true;
    if (Array.isArray(S)) for (const q of S) if (q && q.length === 7) this.carve(q[0], q[1], q[2], q[3], q[4], q[5], q[6], false);
  }
  // tout mailler d'un coup (chargement d'une partie, téléportation)
  flush(cam) {
    const b = this.queue.size;
    const bud = this.g.app && this.g.app.mobile; if (this.g.app) this.g.app.mobile = false;
    let n = 0; while ((this.queue.size || this.cur) && n++ < 100000) this.update(0, cam);
    if (this.g.app) this.g.app.mobile = bud;
    return b;
  }
}
export const DIG = { VS, CS };

// veines de minerai de fer : bruit de valeur 3D à hachage entier (le même, bit pour bit, que celui du shader des parois)
function h3u(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, -2048144777)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function oreN(x, y, z) {
  const px = x * 0.13, py = y * 0.2, pz = z * 0.13;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  let fx = px - ix, fy = py - iy, fz = pz - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = h3u(ix, iy, iz), b = h3u(ix + 1, iy, iz), c = h3u(ix, iy + 1, iz), d = h3u(ix + 1, iy + 1, iz);
  const e = h3u(ix, iy, iz + 1), f = h3u(ix + 1, iy, iz + 1), g = h3u(ix, iy + 1, iz + 1), k = h3u(ix + 1, iy + 1, iz + 1);
  const l0 = a + (b - a) * fx, l1 = c + (d - c) * fx, l2 = e + (f - e) * fx, l3 = g + (k - g) * fx;
  const m0 = l0 + (l1 - l0) * fy, m1 = l2 + (l3 - l2) * fy;
  return m0 + (m1 - m0) * fz;
}
// seuil : les veines affleurent plus souvent en montagne
export function oreThr(H) { return 0.74 - 0.06 * smooth(800, 1800, H); }
export const ORE_GLSL = `
  float h3u(ivec3 p) { uvec3 q = uvec3(p); uint h = q.x * 374761393u + q.y * 668265263u + q.z * 2246822519u; h = (h ^ (h >> 13u)) * 1274126177u; h ^= h >> 16u; return float(h) / 4294967296.0; }
  float oreN(vec3 w) {
    vec3 p = w * vec3(0.13, 0.2, 0.13); vec3 i = floor(p); vec3 f = p - i; f = f * f * (3.0 - 2.0 * f); ivec3 c = ivec3(i);
    float a = h3u(c), b = h3u(c + ivec3(1, 0, 0)), cc = h3u(c + ivec3(0, 1, 0)), d = h3u(c + ivec3(1, 1, 0));
    float e = h3u(c + ivec3(0, 0, 1)), ff = h3u(c + ivec3(1, 0, 1)), g = h3u(c + ivec3(0, 1, 1)), k = h3u(c + ivec3(1, 1, 1));
    return mix(mix(mix(a, b, f.x), mix(cc, d, f.x), f.y), mix(mix(e, ff, f.x), mix(g, k, f.x), f.y), f.z);
  }`;
