// WILDERNESS — abris sous roche : au pied des parois, des surplombs de rocher creusés par le gel forment de vraies
// petites grottes peu profondes. Placés de façon déterministe (même monde pour les deux joueurs), construits à la
// demande autour du joueur, ils protègent de la pluie et du vent, et l'on peut y faire du feu ou y dormir.
import * as THREE from 'three';
import * as G from './geo.js';
import { L_NEAR } from './terrain.js';
import { hash2, clamp, mulberry32 } from './noise.js';
import { rockMaterial } from './shaders.js';

const CELL = 1400;

export class Shelters {
  constructor(game) {
    this.g = game; this.cells = new Map(); this.live = new Map();
    this.mat = rockMaterial({ tint: 'vec3(0.66, 0.64, 0.61)', moss: '0.45' });
    this.inner = rockMaterial({ tint: 'vec3(0.42, 0.40, 0.38)', moss: '0.05' });
  }
  // un abri au plus par cellule de 1,4 km : on sonde une grille de 12 × 12 points et l'on garde le meilleur pied de
  // versant — raide derrière (la paroi), assez plat devant (le seuil où l'on se tient), hors de l'eau
  cell(ci, cj) {
    const key = ci + ',' + cj;
    if (this.cells.has(key)) return this.cells.get(key);
    const W = this.g.world, seed = W.seed || 1, N = 12;
    let found = null, bs = -1e9;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      const x = (ci + (a + 0.15 + hash2(ci * 31 + a, cj * 17 + b, seed + 501) * 0.7) / N) * CELL;
      const z = (cj + (b + 0.15 + hash2(ci * 13 + a, cj * 29 + b, seed + 502) * 0.7) / N) * CELL;
      if (!W.inBounds(x, z)) continue;
      const h = W.height(x, z);
      if (h < 150 || h > 2300 || W.waterLevel(x, z) > h - 3) continue;
      // gradient : vers où monte le versant
      const e = 3, gx = (W.height(x + e, z) - W.height(x - e, z)) / (2 * e), gz = (W.height(x, z + e) - W.height(x, z - e)) / (2 * e);
      const gl = Math.hypot(gx, gz);
      if (gl < 0.18 || gl > 0.95) continue;
      const ux = gx / gl, uz = gz / gl;
      const behind = W.slope(x + ux * 7, z + uz * 7, 3), front = W.slope(x - ux * 4, z - uz * 4, 2.5);
      if (behind < 0.45 || front > 0.45 || behind - front < 0.15) continue;
      const sc = behind - front * 0.8;
      if (sc > bs) { bs = sc; found = { id: 'sh' + key, x, z, y: h, yaw: Math.atan2(ux, uz), seed: (ci * 73856093) ^ (cj * 19349663) }; }
    }
    this.cells.set(key, found);
    return found;
  }
  near(px, pz, r, budget = 99) {
    const out = [], c0 = Math.floor(px / CELL), c1 = Math.floor(pz / CELL);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const key = (c0 + i) + ',' + (c1 + j);
      if (!this.cells.has(key)) { if (budget-- <= 0) continue; }   // une cellule sondée par image au plus
      const s = this.cell(c0 + i, c1 + j); if (s && Math.hypot(s.x - px, s.z - pz) < r) out.push(s);
    }
    return out;
  }
  build(s) {
    const g = new THREE.Group(), R = mulberry32(Math.abs(s.seed) + 1), W = this.g.world;
    g.position.set(s.x, s.y, s.z); g.rotation.y = s.yaw;
    // dans le repère de l'abri : +z = vers l'intérieur de la montagne ; chaque bloc se pose sur le terrain réel
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    const ty = (lx, lz) => W.height(s.x + lx * c + lz * n, s.z - lx * n + lz * c) - s.y;
    // le sol monte vers le fond : le surplomb se cale au-dessus du point le plus haut de l'aire abritée
    let top = 0;
    for (const lz of [-0.6, 0.8, 2.0, 3.0]) for (const lx of [-2, 0, 2]) top = Math.max(top, ty(lx, lz));
    s.lift = top;
    const blocks = [];
    for (let i = 0; i <= 10; i++) {
      const a = -1.9 + i / 10 * 3.8;            // arc du fond
      const r = 3.2 + R() * 0.4, bx = Math.sin(a) * r, bz = Math.cos(a) * r * 0.85 + 0.4, by = Math.min(ty(bx, bz), top + 0.4);
      blocks.push([bx, by + 0.6 + R() * 0.3, bz, 1.1 + R() * 0.5, 1.2 + R() * 0.4, 1.0 + R() * 0.4]);
      blocks.push([Math.sin(a) * (r + 0.4), by + 1.9 + R() * 0.3, Math.cos(a) * (r + 0.4) * 0.85 + 0.5, 1.0 + R() * 0.4, 0.9 + R() * 0.3, 1.0 + R() * 0.3]);
      // troisième assise quand la pente oblige à monter le surplomb
      if (top + 3.0 - (by + 2.4) > 0.5) blocks.push([Math.sin(a) * (r + 0.5), (by + top + 3.0) / 2 + 1.2, Math.cos(a) * (r + 0.5) * 0.85 + 0.6, 1.0 + R() * 0.3, Math.max(0.8, top + 3.0 - by - 2.2), 1.0 + R() * 0.3]);
    }
    const wall = new THREE.Mesh(this.merge(blocks, R, 2), this.mat); g.add(wall);
    // le surplomb : une dalle épaisse et fracturée qui avance au-dessus de l'entrée
    const T = top;
    const slab = [[0, T + 3.1, 1.4, 4.4, 0.8, 3.0], [-1.6, T + 3.0, 0.6, 1.8, 0.6, 1.8], [1.7, T + 3.05, 0.7, 1.6, 0.7, 1.7], [0.3, T + 3.5, 2.8, 3.6, 0.9, 2.2], [0, T + 2.75, -0.4, 3.2, 0.35, 1.2]];
    g.add(new THREE.Mesh(this.merge(slab, R, 3), this.mat));
    // plafond noirci par les feux d'autrefois, éboulis devant l'entrée posés sur la pente
    const ceil = new THREE.Mesh(this.merge([[0, T + 2.55, 1.2, 3.4, 0.25, 2.4]], R, 2), this.inner); g.add(ceil);
    const scree = [];
    for (let i = 0; i < 9; i++) { const x = (R() - 0.5) * 7, z = -2.5 - R() * 3; scree.push([x, ty(x, z) + 0.1, z, 0.25 + R() * 0.4, 0.2 + R() * 0.25, 0.25 + R() * 0.4]); }
    g.add(new THREE.Mesh(this.merge(scree, R, 1), this.mat));
    g.traverse(o => { o.layers.set(L_NEAR); if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  merge(blocks, R, detail) {
    const pos = [], col = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const [x, y, z, sx, sy, sz] of blocks) {
      const geo = G.rock(60 + Math.floor(R() * 9), detail).toNonIndexed();
      e.set((R() - 0.5) * 0.4, R() * 6.28, (R() - 0.5) * 0.4); q.setFromEuler(e);
      m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz)); geo.applyMatrix4(m);
      pos.push(...geo.attributes.position.array); col.push(...geo.attributes.color.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.computeVertexNormals();
    return out;
  }
  update(px, pz) {
    const want = new Set();
    for (const s of this.near(px, pz, 800, 1)) {
      want.add(s.id);
      if (!this.live.has(s.id)) { const m = this.build(s); this.g.scene.add(m); this.live.set(s.id, { s, m }); }
    }
    for (const [id, L] of this.live) if (!want.has(id) && Math.hypot(L.s.x - px, L.s.z - pz) > 950) { this.g.scene.remove(L.m); L.m.traverse(o => o.geometry && o.geometry.dispose()); this.live.delete(id); }
  }
  // un abri occupe-t-il ce point ? (aucun arbre ne pousse sous le surplomb ni sur son seuil)
  covers(x, z, r = 7.5) {
    const seen = new Set();
    for (const [ox, oz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
      const ci = Math.floor((x + ox) / CELL), cj = Math.floor((z + oz) / CELL), k = ci + ',' + cj;
      if (seen.has(k)) continue; seen.add(k);
      const s = this.cell(ci, cj);
      if (s && Math.hypot(s.x + Math.sin(s.yaw) * 1.0 - x, s.z + Math.cos(s.yaw) * 1.0 - z) < r) return true;
    }
    return false;
  }
  local(s, x, z) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z; return [dx * c - dz * n, dx * n + dz * c]; }
  // sous le surplomb ?
  sheltered(x, y, z) {
    for (const { s } of this.live.values()) {
      if (Math.abs(s.x - x) > 6 || Math.abs(s.z - z) > 6) continue;
      const [lx, lz] = this.local(s, x, z);
      if (Math.abs(lx) < 2.6 && lz > -0.8 && lz < 3.4 && y < s.y + (s.lift || 0) + 2.7) return s;
    }
    return null;
  }
  // le fond de l'abri arrête le joueur (cercle de 3,1 m côté montagne)
  collide(p, rad) {
    for (const { s } of this.live.values()) {
      if (Math.abs(s.x - p.x) > 6 || Math.abs(s.z - p.z) > 6) continue;
      const [lx, lz] = this.local(s, p.x, p.z);
      const cz = 0.4, d = Math.hypot(lx, (lz - cz) / 0.85), R = 2.75 - rad;
      if (lz > cz - 0.2 && d > R && d < R + 1.4) {
        // paroi épaisse : on est repoussé du côté d'où l'on vient
        const k = (d < R + 0.7 ? R : R + 1.4) / d, nx = lx * k, nz = cz + (lz - cz) * k;
        const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
        p.x = s.x + nx * c + nz * n; p.z = s.z - nx * n + nz * c;
      }
    }
  }
}
