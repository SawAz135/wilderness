// WILDERNESS — géographie du territoire : relief, rivière Claire, lacs, marais, biomes.
// Monde jouable 20 x 20 km (x,z ∈ [-10 km, 10 km]). Nord = -Z, Est = +X.
import { Simplex, smooth, clamp, lerp, hash2 } from './noise.js';

export const HALF = 10000;
export const EXT = 16384;
export const LAKE_ILES = 301.2, LAKE_MIROIR = 1451.0, MARSH_LVL = 302.6;
const GRID = 640;

export function riverX(z) {
  return 520 * Math.sin(z * 0.00031 + 1.3) + 260 * Math.sin(z * 0.00107 + 0.4) + 70 * Math.sin(z * 0.0041 + 2.1);
}
export function floorZ(z) {
  if (z < -6600) return 1452 + (-6600 - z) * 0.33;
  if (z < -5250) return 1452;
  if (z < -4720) return lerp(1452, 1442, (z + 5250) / 530);
  if (z < -4690) return lerp(1442, 1372, smooth(-4720, -4690, z)); // Cascade du Voile
  if (z < -1500) return lerp(1372, 625, Math.pow((z + 4690) / 3190, 0.85));
  if (z < 4300) return lerp(625, 306, (z + 1500) / 5800);
  if (z < 5900) return lerp(306, 302.4, (z - 4300) / 1600);
  if (z < 9300) return 302.4;
  // sortie du lac des Îles : la Claire traverse la plaine côtière et rejoint la mer à l'estuaire
  if (z < 10670) return 290.6 + 11.1 * Math.pow(1 - smooth(9300, 10670, z), 0.8);
  return 290.6 - (z - 10670) * 0.008;
}
function valleyW(z) {
  if (z < -6600) return lerp(140, 700, smooth(-8600, -6600, z));
  if (z < -5200) return 900;
  if (z < -4650) return lerp(900, 90, smooth(-5200, -4650, z));
  if (z < -1500) return lerp(90, 650, smooth(-4600, -1500, z));
  if (z < 4300) return 650 + 350 * smooth(0, 4300, z);
  if (z < 5900) return lerp(1000, 2200, smooth(4300, 5900, z));
  return 3000;
}
function valleyS(z) { return z < -4600 ? 1100 : z < -1500 ? lerp(700, 1600, smooth(-4600, -1500, z)) : 1800; }
export function riverW(z) { return z < -4690 ? 7 : z < -1500 ? lerp(8, 13, smooth(-4690, -1500, z)) : z < 4300 ? 15 : 20; }
// Ruisseau des Fûts (affluent est)
export function tribZ(x) { return 150 + 350 * Math.sin(x * 0.0009 + 0.7) + 60 * Math.sin(x * 0.004); }
function boxMask(x, z, x0, x1, z0, z1, s) {
  return smooth(x0 - s, x0 + s, x) * (1 - smooth(x1 - s, x1 + s, x)) * smooth(z0 - s, z0 + s, z) * (1 - smooth(z1 - s, z1 + s, z));
}

// ------------------------------------------------------------------ la mer : Grande Baie entre deux caps, plages, dunes,
// estuaire, plateau continental, îles tropicales (courant chaud du sud), récifs et atoll
export const SEA = 290;                         // niveau moyen de la mer dans le repère du monde
export const BOUNDS = { x0: -10000, x1: 10000, z0: -10000, z1: 16500 };
// carré de la carte et du brouillard d'exploration : couvre tout le territoire, mer et îles comprises
export const MAP = { x0: -13250, z0: -10000, size: 26500 };
export const TIDE_AMP = 0.75, TIDE_PERIOD = 12.42 * 3600;
export function coastZ(x) {
  const ax = Math.abs(x);
  return 10950 + 320 * Math.sin(x * 0.00105 + 0.5) + 140 * Math.sin(x * 0.0034 + 1.7) + 55 * Math.sin(x * 0.0093 + 0.3)
    + 2700 * smooth(5600, 8300, ax) + 500 * smooth(9000, 13000, ax);
}
// distance signée au rivage continental (m) : positive en mer
export function coastDist(x, z) {
  const c = coastZ(x), s = (coastZ(x + 6) - coastZ(x - 6)) / 12;
  return (z - c) / Math.sqrt(1 + s * s);
}
// profondeur du plateau selon la distance au rivage : avant-côte en pente douce, plateau, talus
export function shelf(d) {
  return 0.6 + Math.min(d, 260) * 0.03 + Math.max(0, Math.min(d, 2400) - 260) * 0.011
    + Math.max(0, Math.min(d, 9000) - 2400) * 0.009 + Math.max(0, d - 9000) * 0.022;
}
export const ISLES = [
  { id: 'verte', name: 'Île Verte', x: -3600, z: 14250, rx: 1150, rz: 820, rot: 0.35, peak: 168, kind: 'haute' },
  { id: 'caye1', name: 'Les Cayes', x: 1250, z: 13650, rx: 175, rz: 118, rot: 0.8, peak: 3.4, kind: 'caye' },
  { id: 'caye2', name: 'Les Cayes', x: 1760, z: 13960, rx: 122, rz: 88, rot: 0.2, peak: 3.0, kind: 'caye' },
  { id: 'caye3', name: 'Les Cayes', x: 880, z: 14140, rx: 96, rz: 70, rot: 1.4, peak: 2.7, kind: 'caye' },
  { id: 'longue', name: 'Île Longue', x: 4700, z: 12700, rx: 1350, rz: 190, rot: -0.22, peak: 9, kind: 'dune' },
  { id: 'fous', name: 'Rocher des Fous', x: -6700, z: 12950, rx: 130, rz: 95, rot: 0.6, peak: 46, kind: 'rocher' },
];
export const REEFS = [
  { name: 'Les Cayes', x: 1300, z: 13900, rx: 900, rz: 620, rot: 0.5, w: 70, lagoon: 4.2 },
  { name: 'Atoll de la Lune', x: 5600, z: 15300, rx: 1050, rz: 860, rot: -0.3, w: 150, lagoon: 6.5, atoll: true },
];
// rayon normalisé dans une ellipse tournée
export function ell(I, x, z) {
  const dx = x - I.x, dz = z - I.z, c = Math.cos(I.rot), s = Math.sin(I.rot);
  const u = (dx * c + dz * s) / I.rx, v = (-dx * s + dz * c) / I.rz;
  return Math.sqrt(u * u + v * v);
}

export const LAKES = [
  { name: 'Lac Miroir', cx: riverX(-5900), cz: -5900, rx: 640, rz: 520, level: LAKE_MIROIR, depth: 26 },
  { name: 'Lac des Îles', cx: riverX(7650), cz: 7650, rx: 2700, rz: 1760, level: LAKE_ILES, depth: 34 },
];
const ISLANDS = [[-900, -300, 170, 22], [600, 450, 120, 14], [1400, -500, 200, 30], [-300, 800, 90, 9], [-1700, 400, 140, 18]];

export const PLACES = [
  { name: 'Cascade du Voile', x: riverX(-4705), z: -4705, r: 220 },
  { name: 'Lac Miroir', x: LAKES[0].cx, z: LAKES[0].cz, r: 700 },
  { name: 'Lac des Îles', x: LAKES[1].cx, z: LAKES[1].cz, r: 2600 },
  { name: 'Marais de l\'Aube', x: riverX(5000), z: 5000, r: 900 },
  { name: 'Plateau du Vent', x: -5600, z: -4000, r: 1800 },
  { name: 'Les Grands Fûts', x: 4500, z: -100, r: 1600 },
  { name: 'Collines Rousses', x: 3700, z: 3700, r: 1800 },
  { name: 'Le Cornu', x: 800, z: -8700, r: 1500 },
  { name: 'Vallée de la Claire', x: riverX(1200), z: 1200, r: 2200 },
  { name: 'Versants Noirs', x: -2600, z: -2400, r: 1600 },
  { name: 'Estuaire de la Claire', x: riverX(10750), z: 10750, r: 650 },
  { name: 'Dunes Blondes', x: 2700, z: 10650, r: 1500 },
  { name: 'Plage des Pins', x: -3300, z: 10500, r: 1400 },
  { name: 'Cap de l’Ouest', x: -8500, z: 12400, r: 1800 },
  { name: 'Cap de l’Est', x: 8500, z: 12400, r: 1800 },
  { name: 'Île Verte', x: -3600, z: 14250, r: 1500 },
  { name: 'Les Cayes', x: 1300, z: 13900, r: 1000 },
  { name: 'Île Longue', x: 4700, z: 12700, r: 1450 },
  { name: 'Rocher des Fous', x: -6700, z: 12950, r: 400 },
  { name: 'Atoll de la Lune', x: 5600, z: 15300, r: 1300 },
  { name: 'Grande Baie', x: 0, z: 12600, r: 5200 },
];

export class World {
  constructor(seed) {
    this.seed = seed;
    this.sx = new Simplex(1234567);          // géographie fixe : même territoire à chaque partie
    this.sd = new Simplex(seed ^ 0x5bd1e995); // détail propre à la partie
    this.grid = new Float32Array(GRID * GRID);
    this.season = 0; // 0 printemps 1 été 2 automne 3 hiver (continu)
    this.tide = 0;   // marée (m) autour du niveau moyen, mise à jour par la partie
  }
  bake(onProgress) {
    const step = (2 * EXT) / (GRID - 1);
    let i = 0;
    for (let gz = 0; gz < GRID; gz++) {
      const z = -EXT + gz * step;
      for (let gx = 0; gx < GRID; gx++) this.grid[i++] = this.mountain(-EXT + gx * step, z);
      if (onProgress && (gz & 31) === 0) onProgress(gz / GRID);
    }
  }
  async bakeAsync(onProgress) {
    const step = (2 * EXT) / (GRID - 1);
    let i = 0;
    for (let gz = 0; gz < GRID; gz++) {
      const z = -EXT + gz * step;
      for (let gx = 0; gx < GRID; gx++) this.grid[i++] = this.mountain(-EXT + gx * step, z);
      if ((gz & 15) === 15) { onProgress && onProgress(gz / GRID); await new Promise(r => setTimeout(r, 0)); }
    }
  }
  mountain(x, z) {
    const n = this.sx;
    const r = n.ridged(x / 5200 + 11.3, z / 5200 - 7.1, 6);
    const b = n.fbm(x / 2300 - 3.1, z / 2300 + 5.4, 4);
    // base régionale : le pays monte vers le nord
    const B = 420 + 1050 * smooth(6000, -6500, z);
    let h = B + 200 + 1350 * r + 260 * b;
    h += 1500 * smooth(7400, 11000, Math.abs(x));
    h += 700 * smooth(-7000, -10500, z);
    const dc = Math.hypot(x - 800, z + 8700);
    h += 1350 * Math.exp(-(dc * dc) / (2 * 1300 * 1300));
    const pm = boxMask(x, z, -7600, -3600, -6200, -1800, 700);
    if (pm > 0) h = lerp(h, 1400 + 110 * n.fbm(x / 900, z / 900, 3) + 70 * r, pm);
    const cm = boxMask(x, z, 1200, 6200, 1800, 5600, 900);
    if (cm > 0) h = lerp(h, 430 + 320 * (0.5 + 0.5 * n.fbm(x / 1400 + 3, z / 1400, 4)), cm);
    const gm = boxMask(x, z, 2200, 6800, -1900, 1700, 900);
    if (gm > 0) h = lerp(h, 980 + 380 * (0.5 + 0.5 * n.fbm(x / 1600 - 2, z / 1600 + 1, 4)), gm);
    return h;
  }
  macro(x, z) {
    const step = (2 * EXT) / (GRID - 1);
    let fx = (x + EXT) / step, fz = (z + EXT) / step;
    fx = clamp(fx, 0, GRID - 1.001); fz = clamp(fz, 0, GRID - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz;
    const g = this.grid, o = iz * GRID + ix;
    const a = g[o], b = g[o + 1], c = g[o + GRID], d = g[o + GRID + 1];
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
  }
  // Hauteur exacte du sol. detail=false pour les noeuds lointains.
  height(x, z, detail = true) {
    const rx = riverX(z), d = Math.abs(x - rx);
    const F0 = floorZ(z);
    const W = valleyW(z), S = valleyS(z);
    const V = 1 - smooth(W, W + S, d);
    let M = this.macro(x, z);
    const nearRiver = smooth(18, 70, d);
    let F = F0 + (detail ? this.sx.fbm(x / 420, z / 420, 3) * 3.2 * nearRiver : 0);
    // Marais de l'Aube : fond irrégulier autour du niveau de l'eau
    const mm = (z > 4200 && z < 5900) ? smooth(4200, 4600, z) * (1 - smooth(5700, 5900, z)) * (1 - smooth(1100, 1500, d)) : 0;
    if (mm > 0 && detail) F = lerp(F, F0 + 0.1 + this.sx.n2(x / 85, z / 85) * 1.6 + this.sx.n2(x / 27, z / 27) * 0.45, mm * nearRiver);
    if (M < F + 25) M = F + 25;
    let h = M + (F - M) * V;
    // Affluent : Ruisseau des Fûts
    if (x > rx + 40 && x < 6900) {
      const tz = tribZ(x), dt = Math.abs(z - tz);
      if (dt < 900) {
        const tf = lerp(floorZ(tz) + 1.5, 1050, smooth(rx, 6600, x));
        const vt = (1 - smooth(50, 650, dt)) * (1 - smooth(6500, 6900, x));
        if (tf < h) h = lerp(h, tf + (detail ? this.sx.fbm(x / 300, z / 300, 2) * 2 * smooth(12, 50, dt) : 0), vt);
        h -= 1.3 * (1 - smooth(2.5, 7, dt)) * (1 - smooth(6400, 6700, x));
      }
    }
    // Lit de la rivière
    const rw = riverW(z) * 0.5;
    if (z > -7500) h -= 2.0 * (1 - smooth(rw - 1, rw + 5, d));
    // Lacs
    for (let i = 0; i < 2; i++) {
      const L = LAKES[i];
      const ex = (x - L.cx) / L.rx, ez = (z - L.cz) / L.rz;
      let e = Math.sqrt(ex * ex + ez * ez);
      if (e < 1.25) {
        e *= 1 + 0.09 * this.sx.n2(x / 400 + i * 7, z / 400);
        const bottom = L.level - 0.6 - L.depth * smooth(0.95, 0.35, e);
        h = lerp(bottom, h, smooth(0.9, 1.02, e));
        if (i === 1) {
          for (const [ix, iz, ir, ih] of ISLANDS) {
            const di = Math.hypot(x - (L.cx + ix), z - (L.cz + iz));
            if (di < ir * 1.4) {
              const p = L.level - 2 + (ih + 2) * smooth(ir * 1.25, ir * 0.15, di) + (detail ? this.sx.fbm(x / 60, z / 60, 2) * 2.5 : 0);
              if (p > h) h = p;
            }
          }
        }
      }
    }
    let calm = 0;
    if (z > 7600) { const c = this.coastal(x, z, h, detail); h = c.h; calm = c.calm; }
    if (detail) {
      const rough = (1.6 + 9 * smooth(900, 2300, h) * (1 - V * 0.8)) * (1 - calm);
      h += this.sd.fbm(x / 160, z / 160, 3) * rough * nearRiver + this.sd.n2(x / 33, z / 33) * 0.45 * nearRiver * (1 - calm * 0.8);
    }
    return h;
  }
  // Littoral : les collines s'abaissent vers la mer (falaises aux caps), côte basse en estran, haut de plage et cordon
  // dunaire, fonds en pente douce puis plateau ; îles et récifs posés sur le plateau. calm : part lissée (sable, fonds).
  coastal(x, z, h, detail) {
    const d = coastDist(x, z), n = this.sx;
    let out = h, calm = 0;
    if (d > -3300) {
      const capeK = smooth(5200, 7800, Math.abs(x));
      // on écrase le relief au-dessus de la plaine (le fond de vallée et le lit de la Claire restent intacts)
      const base = Math.max(SEA + 0.4, floorZ(z) - 0.6), above = h - base;
      let land = above > 0 ? base + above * lerp(1, lerp(0.08, 0.38, capeK), smooth(-3300, -20, d)) : h;
      const low = 1 - smooth(16, 48, land - SEA);
      // fond marin : pied de falaise plus profond et rocheux
      let sea = SEA - shelf(Math.max(d, 0)) - (1 - low) * 2.6 * smooth(-10, 40, d);
      if (detail && d > -10) sea += (n.n2(x / 70, z / 55) * 1.1 + n.n2(x / 9, z / 15) * 0.18) * smooth(0, 90, d) + n.n2(x / 210 + 4, z / 170) * 3.5 * smooth(300, 1500, d);
      if (d >= 6) { out = sea; calm = 1; }
      else {
        const cliff = lerp(land, sea, smooth(-26, 6, d));
        let lowH = land;
        if (low > 0 && d > -560) {
          let p;
          if (d > -42) p = lerp(-0.6, 1.4, -d / 42);
          else if (d > -115) p = 1.4 + 0.9 * smooth(-42, -115, d);
          else p = 2.3;
          const dr = Math.abs(x - riverX(z));
          // cordon dunaire : crêtes parallèles au rivage, échancrées par l'estuaire
          const dn = smooth(-112, -165, d) * (1 - smooth(-330, -420, d)) * smooth(80, 280, dr);
          if (dn > 0) {
            const c1 = 0.5 + 0.5 * n.n2(x / 150 + 3, z / 95);
            const ridge = Math.pow(Math.max(0, Math.sin((-d - 112) / 250 * Math.PI)), 1.3);
            p += dn * ridge * (3 + 10 * c1) + (detail ? dn * (n.n2(x / 38, z / 31) * 1.4 + n.n2(x / 13, z / 11) * 0.35) : 0);
          }
          const k = smooth(-560, -430, d);
          lowH = lerp(land, Math.max(SEA + p, d < -200 ? Math.min(land, SEA + p + 1.5) : SEA + p), k);
          // le chenal de la Claire traverse la plage jusqu'à la mer
          const rw = riverW(z) * 0.5, chan = 1 - smooth(rw + 2, rw + 16, dr);
          if (chan > 0) lowH = lerp(lowH, Math.min(lowH, land, floorZ(z) - 0.55 - 1.4 * (1 - smooth(rw - 1, rw + 4, dr))), chan);
          calm = k * low * smooth(-430, -60, d);
        }
        out = lerp(cliff, lowH, low);
        if (d > -60) calm = Math.max(calm, low);
      }
    }
    // îles
    for (const I of ISLES) {
      const e0 = ell(I, x, z);
      if (e0 > 2.2) continue;
      const e = e0 * (1 + 0.1 * n.n2(x / 260 + I.x * 0.001, z / 260)) + (detail ? n.n2(x / 60, z / 60) * 0.025 : 0);
      let ih;
      if (I.kind === 'haute') {
        const core = Math.pow(clamp(1 - e / 0.9, 0, 1), 1.2);
        const rg = 0.62 + 0.55 * n.ridged(x / 520 + 5, z / 520 - 2, 4);
        ih = SEA + 1.8 + (I.peak - 1.8) * core * rg + (detail ? n.n2(x / 45, z / 45) * 1.6 * core : 0);
        // anses de sable ou pointes rocheuses selon le bruit
        const cove = smooth(0.1, 0.5, n.n2(x / 330 + 9, z / 330));
        if (e > 0.74) {
          const beach = SEA + lerp(1.8, -0.6, smooth(0.86, 1.0, e));
          ih = lerp(ih, Math.min(ih, beach + (1 - cove) * 9 * smooth(1.0, 0.8, e)), smooth(0.74, 0.86, e));
        }
        if (e > 1.0) ih = e < 1.2 ? SEA - 0.6 - 0.9 * smooth(1.0, 1.06, e) + (detail ? n.n2(x / 7, z / 7) * 0.35 + n.n2(x / 23, z / 19) * 0.3 : 0)
          : SEA - 1.5 - 28 * smooth(1.2, 1.8, e);
      } else if (I.kind === 'rocher') {
        ih = e < 1 ? SEA + I.peak * Math.pow(clamp(1 - e, 0, 1), 0.55) * (0.75 + 0.4 * n.ridged(x / 60, z / 60, 3)) : SEA - 4 - 30 * smooth(1.0, 1.6, e);
      } else {
        // caye de sable corallien et île de dunes
        const dune = I.kind === 'dune' ? (0.5 + 0.5 * n.n2(x / 120, z / 70)) * smooth(0.95, 0.45, e) * 5 : (0.5 + 0.5 * n.n2(x / 40, z / 40)) * 0.9 * smooth(0.9, 0.5, e);
        ih = e < 1 ? SEA + lerp(-0.6, I.peak - (I.kind === 'dune' ? 4 : 0.9), smooth(1.0, 0.62, e)) + dune : SEA - 0.6 - 3.6 * smooth(1.0, 1.3, e) - (I.kind === 'dune' ? 6 * smooth(1.3, 2.0, e) : 0);
      }
      if (ih > out) { out = ih; calm = Math.max(calm, e > 0.7 || I.kind !== 'haute' ? 1 : 0.3); }
    }
    // récifs-barrières, lagons, atoll et ses îlots
    for (const R of REEFS) {
      const e0 = ell(R, x, z);
      if (e0 > 1.5) continue;
      const Rm = (R.rx + R.rz) / 2, e = e0 * (1 + 0.05 * n.n2(x / 300, z / 300 + 7));
      const r = (e - 1) * Rm;
      let rh;
      if (r < -R.w) rh = SEA - R.lagoon + (detail ? n.n2(x / 45, z / 45) * 0.8 + n.n2(x / 11, z / 13) * 0.15 : 0) + 2.6 * smooth(-R.w - 160, -R.w, r);
      else if (r < R.w) rh = SEA - 0.85 + (detail ? n.n2(x / 9, z / 9) * 0.45 + n.n2(x / 3, z / 3.5) * 0.12 : 0);
      else rh = SEA - 0.9 - 32 * smooth(R.w, R.w + 220, r);
      if (R.atoll && Math.abs(r) < R.w * 0.8) {
        const motu = smooth(0.25, 0.55, n.n2(x / 380 + 2, z / 380 - 3));
        if (motu > 0) rh = Math.max(rh, SEA - 0.6 + 3.2 * motu * smooth(R.w * 0.8, R.w * 0.2, Math.abs(r)));
      }
      if (rh > out) { out = rh; calm = 1; }
    }
    return { h: out, calm };
  }
  // part de climat tropical (îles, lagons) et de littoral doux (côte continentale)
  tropic(x, z) {
    if (z < 11800) return 0;
    let t = 0;
    for (const I of ISLES) { const e = ell(I, x, z); if (e < 2.4) t = Math.max(t, 1 - smooth(1.3, 2.4, e)); }
    for (const R of REEFS) { const e = ell(R, x, z); if (e < 1.6) t = Math.max(t, 1 - smooth(1.15, 1.6, e)); }
    return t;
  }
  littoral(x, z) { return z < 7600 ? 0 : 1 - smooth(-2600, -700, coastDist(x, z)); }
  // écart de température dû à la mer (°C) : douceur littorale, chaleur des îles ; plus marqué en hiver
  climate(x, z, winter) {
    const t = this.tropic(x, z), l = this.littoral(x, z);
    return l * lerp(1.5, 4.5, winter) + t * lerp(5, 12, winter);
  }
  // mer ouverte reliée au large (et non une cuvette sèche sous le niveau marin)
  isSea(x, z) { return z > 8000 && coastDist(x, z) > -230; }
  slope(x, z, e = 1.5) {
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    return Math.sqrt(hx * hx + hz * hz) / (2 * e);
  }
  // Niveau de l'eau à (x,z) ou -Infinity
  waterLevel(x, z) {
    for (const L of LAKES) {
      const ex = (x - L.cx) / L.rx, ez = (z - L.cz) / L.rz;
      if (ex * ex + ez * ez < 1.35) return L.level;
    }
    const d = Math.abs(x - riverX(z));
    if (z > 4300 && z < 5800 && d < 1500) return Math.max(MARSH_LVL, d < riverW(z) * 0.5 + 6 ? floorZ(z) - 0.55 : MARSH_LVL);
    if (z > -7400 && d < riverW(z) * 0.5 + 6) { const rl = floorZ(z) - 0.55; return z > 10300 ? Math.max(rl, SEA + this.tide) : rl; }   // estuaire : la marée remonte la Claire
    if (x > riverX(z) + 20 && x < 6600) {
      const dt = Math.abs(z - tribZ(x));
      if (dt < 6) return Math.min(this.tribLevel(x), this.height(x, tribZ(x)) + 1.0);
    }
    if (this.isSea(x, z)) return SEA + this.tide;
    return -Infinity;
  }
  tribLevel(x) { const tz = tribZ(x); return lerp(floorZ(tz) + 1.5, 1050, smooth(riverX(tz), 6600, x)) - 0.3; }
  distRiver(x, z) { return Math.abs(x - riverX(z)); }
  // Densité forestière 0..1
  // borne haute bon marché de forest() (sans relief) : permet d'écarter tôt les cellules sans arbre
  forestBound(x, z) {
    if (z > 7600 || boxMask(x, z, 2400, 6600, -1700, 1500, 600) > 0.3) return 1;
    return smooth(-0.38, 0.22, this.sx.fbm(x / 650, z / 650, 3) + 0.12);
  }
  forest(x, z, h, sl) {
    const n = this.sx;
    let f = smooth(-0.38, 0.22, n.fbm(x / 650, z / 650, 3) + 0.12);
    const tl = 1950 + 140 * n.n2(x / 1500, z / 1500);
    f *= 1 - smooth(tl - 260, tl, h);
    f *= 1 - smooth(0.85, 1.25, sl);
    const d = this.distRiver(x, z), V = 1 - smooth(valleyW(z), valleyW(z) + valleyS(z) * 0.5, d);
    f *= lerp(1, 0.25 + 0.75 * smooth(0.05, 0.45, n.fbm(x / 300 + 9, z / 300 - 4, 2)), V * 0.85);
    f *= smooth(10, 26, d);
    const wl = this.waterLevel(x, z);
    if (h < wl + 0.6) return 0;
    if (z > 4300 && z < 5900 && d < 1400) f *= 0.22;
    if (boxMask(x, z, -7600, -3600, -6200, -1800, 500) > 0.5) f *= 0.18;
    if (boxMask(x, z, 2400, 6600, -1700, 1500, 600) > 0.3) f = Math.max(f, 0.75 * (1 - smooth(0.9, 1.3, sl)));
    if (z > 7600) {
      // littoral : plages nues, pins clairsemés sur les dunes, pinède sur les collines côtières
      const cd = coastDist(x, z);
      if (cd > -3000) {
        const sand = smooth(-60, -140, cd);
        f = lerp(f, 0.32 * (0.5 + 0.5 * n.n2(x / 240, z / 240)), smooth(-1400, -500, cd)) * sand;
      }
      const t = this.tropic(x, z);
      if (t > 0) {
        // îles : forêt tropicale dense sur l'Île Verte, cocoteraies sur les cayes et les îlots de l'atoll
        const above = h - SEA;
        const isl = above > 0.9 ? 1 : 0;
        const dense = this.isleKind(x, z) === 'haute' ? 0.9 * smooth(2.5, 9, above) + 0.38 * (1 - smooth(2.5, 9, above)) : this.isleKind(x, z) === 'rocher' ? 0 : 0.45 * smooth(1.2, 2.4, above);
        f = lerp(f, dense * isl * (0.75 + 0.25 * n.n2(x / 90, z / 90)), t);
      }
    }
    return clamp(f, 0, 1);
  }
  isleKind(x, z) {
    let best = null, be = 1.35;
    for (const I of ISLES) { const e = ell(I, x, z); if (e < be) { be = e; best = I.kind; } }
    if (!best) for (const R of REEFS) { if (R.atoll && ell(R, x, z) < 1.25) return 'caye'; }
    return best;
  }
  // Essence dominante : 0 sapin, 1 feuillu, 2 mélèze, 3 bouleau
  species(x, z, h, r) {
    // 4 cocotier, 5 pin parasol, 6 figuier tropical
    if (z > 7600) {
      const t = this.tropic(x, z);
      if (t > 0.5) { const above = h - SEA; return this.isleKind(x, z) === 'haute' && above > 7 ? (r < 0.18 ? 4 : 6) : (r < 0.93 ? 4 : 6); }
      const cd = coastDist(x, z);
      if (cd > -1800 && h < SEA + 320 && r < 0.82 * smooth(-1800, -700, cd)) return 5;
    }
    const n = this.sx.n2(x / 380 + 40, z / 380);
    if (h > 1550) return r < 0.7 ? 2 : 0;
    if (h > 980) return r < 0.12 + 0.1 * n ? 1 : (r < 0.3 ? 2 : 0);
    if (h > 760) return r < 0.45 + 0.25 * n ? 0 : (r < 0.9 ? 1 : 3);
    const d = this.distRiver(x, z);
    if (d < 120 && r < 0.4) return 3;
    return r < 0.22 + 0.2 * n ? 0 : (r < 0.88 ? 1 : 3);
  }
  // Couleur de base + attributs pour le shader du terrain
  surface(x, z, h, sl, out) {
    const n = this.sd.n2(x / 55, z / 55), n2 = this.sx.n2(x / 700, z / 700);
    const wl = this.waterLevel(x, z);
    let r, g, b, grassy = 1;
    const above = h - wl;
    // herbe
    r = 0.205 + 0.045 * n2 + 0.025 * n; g = 0.285 + 0.035 * n; b = 0.09 + 0.02 * n2;
    if (h > 1700) { const t = smooth(1700, 2000, h); r = lerp(r, 0.29 + 0.03 * n, t); g = lerp(g, 0.30, t); b = lerp(b, 0.16, t); }
    const fo = this.forest(x, z, h, sl);
    if (fo > 0.35) { const t = smooth(0.35, 0.8, fo); r = lerp(r, 0.2, t); g = lerp(g, 0.155, t); b = lerp(b, 0.075, t); }
    // rochers
    const rockT = smooth(0.62, 0.95, sl + 0.12 * n) + smooth(2150, 2600, h) * 0.8;
    if (rockT > 0) { const t = clamp(rockT, 0, 1); const v = 0.40 + 0.06 * n; r = lerp(r, v, t); g = lerp(g, v - 0.005, t); b = lerp(b, v + 0.015, t); grassy *= 1 - t; }
    // grèves, plages, berges
    if (above < 2.2 && above > -30) { const t = smooth(2.2, 0.4, above); r = lerp(r, 0.52 + 0.04 * n, t); g = lerp(g, 0.49 + 0.03 * n, t); b = lerp(b, 0.42, t); grassy *= 1 - t; }
    const d = this.distRiver(x, z);
    if (z > 4300 && z < 5900 && d < 1400 && above < 1.2) { r = lerp(r, 0.30, 0.6); g = lerp(g, 0.31, 0.6); b = lerp(b, 0.17, 0.6); }
    let sand = 0, coral = 0;
    if (z > 7600) {
      const cd = coastDist(x, z), t = this.tropic(x, z), sa = h - SEA;
      // plages et dunes : sable blond sur le continent, sable corallien presque blanc aux îles
      let sd = smooth(-150, -60, cd) * (1 - smooth(14, 30, sa)) + smooth(-420, -150, cd) * (1 - smooth(10, 22, sa)) * smooth(0.8, 0.3, fo) * 0.85;
      if (t > 0) sd = Math.max(sd, t * (1 - smooth(3.5, 10, sa)) * (this.isleKind(x, z) === 'rocher' ? 0 : 1));
      if (cd > 0) sd = Math.max(sd, (t > 0.3 ? 1 : 0.85) * (1 - smooth(-6, -22, sa)) * (1 - smooth(1.2, 3.5, sa)));   // fonds sableux et estran, pas les rochers émergés
      sd = clamp(sd * (1 - smooth(0.7, 1.0, sl)), 0, 1);
      if (sd > 0) {
        const sc = t > 0.3 ? [0.86 + 0.04 * n, 0.83 + 0.04 * n, 0.74 + 0.03 * n2] : [0.70 + 0.04 * n, 0.63 + 0.04 * n, 0.50 + 0.03 * n2];
        r = lerp(r, sc[0], sd); g = lerp(g, sc[1], sd); b = lerp(b, sc[2], sd); grassy *= 1 - sd * (cd < -150 && cd > -420 ? 0.55 : 1);
        sand = sd;
      }
      // herbiers sous l'eau, récifs coralliens
      if (sa < -1.5) {
        const sg = smooth(0.15, 0.55, this.sx.n2(x / 85, z / 85)) * (1 - smooth(-14, -24, sa)) * smooth(-1.5, -3.5, sa);
        r = lerp(r, 0.16, sg * 0.7); g = lerp(g, 0.24, sg * 0.7); b = lerp(b, 0.12, sg * 0.7); sand *= 1 - sg * 0.7;
      }
      for (const R of REEFS) { const e = ell(R, x, z), Rm = (R.rx + R.rz) / 2, rr = Math.abs(e - 1) * Rm; if (rr < R.w * 1.3 && sa < 0.2) coral = Math.max(coral, 1 - smooth(R.w * 0.7, R.w * 1.3, rr)); }
      for (const I of ISLES) if (I.kind === 'haute') { const e = ell(I, x, z); if (e > 0.98 && e < 1.26 && sa < 0) coral = Math.max(coral, 1 - smooth(1.18, 1.26, e)); }
      if (coral > 0) { r = lerp(r, 0.55 + 0.1 * n, coral * 0.7); g = lerp(g, 0.45, coral * 0.7); b = lerp(b, 0.40 + 0.08 * n2, coral * 0.7); grassy *= 1 - coral; }
    }
    out[0] = r; out[1] = g; out[2] = b; out[3] = fo; out[4] = grassy; out[5] = coral > 0.4 ? 2 + coral : sand;
    return out;
  }
  placeName(x, z) {
    let best = null, bd = 1e9;
    for (const p of PLACES) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (d < 1 && d < bd) { bd = d; best = p.name; } }
    return best;
  }
  inBounds(x, z) { return x > BOUNDS.x0 + 50 && x < BOUNDS.x1 - 50 && z > BOUNDS.z0 + 50 && z < BOUNDS.z1 - 50; }
  // Point de départ : rive de la Claire, dans la vallée
  spawn() {
    const z = 1400, x = riverX(z) + 28;
    return { x, z, y: this.height(x, z) };
  }
}
