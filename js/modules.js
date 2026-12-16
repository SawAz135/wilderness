// WILDERNESS — catalogue des constructions des établissements (âge des pionniers, la côte, les îles, la montagne).
// Chaque bâtisseur reçoit un Kit déjà placé (origine = sol au centre, +z = façade) et construit par étapes :
// 0 fondations · 1 murs et charpente · 2 toiture · 3 détails. Les parties animées (ailes, rotors, faisceaux) sont
// déclarées à part et animées par l'établissement.
import { Kit } from './kit.js';

export const C = {
  wood: [1, 0.9, 0.78], woodDark: [0.55, 0.43, 0.33], woodGrey: [0.8, 0.78, 0.74], woodRed: [0.72, 0.3, 0.22], woodBlue: [0.42, 0.55, 0.7],
  log: [1, 0.92, 0.82], stone: [1, 0.97, 0.92], stoneDark: [0.68, 0.66, 0.63], stoneWarm: [1, 0.9, 0.78],
  plaster: [0.98, 0.94, 0.86], white: [0.97, 0.97, 0.95], ochre: [1, 0.82, 0.6], terracotta: [1, 0.56, 0.4], slate: [0.45, 0.48, 0.54],
  shingle: [0.78, 0.62, 0.48], thatch: [1, 0.96, 0.86], brick: [1, 0.92, 0.88], concrete: [0.9, 0.89, 0.86], metal: [0.78, 0.8, 0.83],
  rust: [0.62, 0.38, 0.26], glass: [0.6, 0.7, 0.78], frame: [0.22, 0.19, 0.16], dark: [0.12, 0.11, 0.1], soil: [0.32, 0.24, 0.18],
  red: [0.75, 0.14, 0.1], green: [0.32, 0.5, 0.3], teal: [0.22, 0.5, 0.52], yellow: [0.95, 0.76, 0.22], salt: [1, 1, 1], water: [0.35, 0.55, 0.6],
  lampWarm: [1, 0.7, 0.35], lampCold: [0.8, 0.9, 1], neon: [0.3, 0.85, 1], beacon: [1, 0.1, 0.05], fire: [1, 0.45, 0.12],
};
const TAU = Math.PI * 2;
const pick = (R, a) => a[Math.floor(R() * a.length) % a.length];
const jit = (R, c, k = 0.08) => { const f = 1 - k + R() * k * 2; return [c[0] * f, c[1] * f, c[2] * f]; };

// ------------------------------------------------------------------ petits éléments
export function barrel(K, x, y, z, s = 1) {
  K.cyl('wood', x, y, z, 0.27 * s, 0.31 * s, 0.42 * s, 10, { col: C.woodDark, cap: false });
  K.cyl('wood', x, y + 0.42 * s, z, 0.31 * s, 0.27 * s, 0.42 * s, 10, { col: C.woodDark, capCol: [0.5, 0.38, 0.26] });
  for (const h of [0.12, 0.72]) K.cyl('metal', x, y + h * s, z, 0.3 * s, 0.3 * s, 0.05 * s, 10, { col: C.dark, cap: false });
}
export function crate(K, x, y, z, s = 0.7, ry = 0) {
  K.box('wood', x, y, z, s, s, s, { col: C.wood, ry, vert: true });
  K.push(x, y, z, ry);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.box('wood', a * s * 0.47, 0, b * s * 0.47, s * 0.08, s, s * 0.08, { col: C.woodDark });
  K.pop();
}
export function woodpile(K, x, y, z, L = 2, ry = 0) {
  K.push(x, y, z, ry);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) {
    const px = (i - (5 - r) / 2) * 0.24, py = 0.12 + r * 0.21;
    K.beam('log', px, py, -L / 2, px + 0.02, py, L / 2, 0.22, { seg: 6, col: C.log });
  }
  K.pop();
}
export function lamp(K, x, y, z, kind = 'oil', h = 2.6) {
  if (kind === 'oil') {
    K.beam('wood', x, y, z, x, y + h, z, 0.12, { col: C.woodDark });
    K.beam('wood', x, y + h - 0.1, z, x + 0.45, y + h - 0.1, z, 0.07, { col: C.woodDark });
    K.box('metal', x + 0.45, y + h - 0.62, z, 0.24, 0.36, 0.24, { col: C.dark });
    K.box('emit', x + 0.45, y + h - 0.58, z, 0.18, 0.28, 0.18, { col: C.lampWarm, glow: 1 });
    K.light(x + 0.45, y + h - 0.45, z, 'warm', 0.8);
  } else if (kind === 'street') {
    K.cyl('metal', x, y, z, 0.11, 0.07, h, 8, { col: [0.2, 0.22, 0.24] });
    K.beam('metal', x, y + h, z, x + 0.9, y + h + 0.25, z, 0.07, { seg: 6, col: [0.2, 0.22, 0.24] });
    K.box('metal', x + 0.9, y + h + 0.1, z, 0.5, 0.12, 0.26, { col: [0.25, 0.26, 0.28] });
    K.box('emit', x + 0.9, y + h + 0.06, z, 0.44, 0.05, 0.2, { col: C.lampCold, glow: 1.2 });
    K.light(x + 0.9, y + h, z, 'cold', 1.2);
  } else {                                     // borne lumineuse du futur
    K.cyl('metal', x, y, z, 0.09, 0.09, h, 10, { col: [0.86, 0.88, 0.9] });
    K.cyl('emit', x, y + h * 0.55, z, 0.1, 0.1, h * 0.4, 10, { col: C.neon, glow: 1.2 });
    K.light(x, y + h * 0.7, z, 'neon', 1);
  }
}
export function fence(K, pts, y = 0, h = 1.1, col = C.woodGrey) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.2));
    for (let k = 0; k <= n; k++) { const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t; if (k < n || i === pts.length - 2) K.beam('wood', px, y - 0.3, pz, px, y + h, pz, 0.12, { col }); }
    for (const hh of [h * 0.45, h * 0.88]) K.beam('wood', ax, y + hh, az, bx, y + hh, bz, 0.07, { col });
  }
}
export function railing(K, ax, az, bx, bz, y, h = 1, col = C.woodGrey, k = 'wood') {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.6));
  for (let i = 0; i <= n; i++) { const t = i / n; K.beam(k, ax + (bx - ax) * t, y, az + (bz - az) * t, ax + (bx - ax) * t, y + h, az + (bz - az) * t, 0.07, { col }); }
  K.beam(k, ax, y + h, az, bx, y + h, bz, 0.08, { col }); K.beam(k, ax, y + h * 0.5, az, bx, y + h * 0.5, bz, 0.05, { col });
}
export function tree(K, x, y, z, s = 1, R = Math.random) {
  K.beam('log', x, y - 0.2, z, x + (R() - 0.5) * 0.3, y + 2.6 * s, z + (R() - 0.5) * 0.3, 0.26 * s, { seg: 6, col: C.woodDark });
  const n = 3 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, r = (0.3 + R() * 0.6) * s, hh = (2.2 + R() * 1.6) * s;
    K.dome('leaf', x + Math.cos(a) * r, y + hh, z + Math.sin(a) * r, (1.1 + R() * 0.6) * s, 9, 5, { col: jit(R, [0.82, 0.95, 0.75], 0.15), sy: 0.85 });
    K.dome('leaf', x + Math.cos(a) * r, y + hh + 0.01, z + Math.sin(a) * r, (1.1 + R() * 0.6) * s, 9, 3, { col: jit(R, [0.6, 0.75, 0.55], 0.1), sy: -0.45 });
  }
}
// fenêtre sur une façade (repère courant : mur dans le plan z = 0, extérieur vers +z)
export function windowAt(K, x, y, w = 0.9, h = 1.15, o = {}) {
  const R = K.R, fc = o.frame || C.white, lit = o.lit ?? (R() < 0.6 ? 0.45 + R() * 0.8 : 0);
  K.box('glass', x, y, 0.02, w, h, 0.05, { col: o.glass || C.glass, glow: lit, top: false });
  const t = 0.08;
  K.box('wood', x, y - 0.06, 0.06, w + 0.28, 0.07, 0.2, { col: o.sill || C.stoneWarm });          // appui
  K.box('wood', x, y + h, 0.04, w + 0.16, t, 0.09, { col: fc });                                  // linteau
  for (const s of [-1, 1]) K.box('wood', x + s * (w / 2 + t / 2 - 0.02), y, 0.04, t, h, 0.09, { col: fc });
  if (!o.modern) { K.box('wood', x, y, 0.065, 0.045, h, 0.03, { col: fc }); K.box('wood', x, y + h * 0.55, 0.065, w, 0.045, 0.03, { col: fc }); }
  if (o.shutters) for (const s of [-1, 1]) {
    K.box('wood', x + s * (w / 2 + 0.3), y - 0.02, 0.05, w / 2 + 0.02, h + 0.06, 0.05, { col: o.shutters, vert: true });
    K.box('metal', x + s * (w / 2 + 0.3), y + h * 0.2, 0.085, w / 2 - 0.05, 0.035, 0.02, { col: C.dark });
    K.box('metal', x + s * (w / 2 + 0.3), y + h * 0.75, 0.085, w / 2 - 0.05, 0.035, 0.02, { col: C.dark });
  }
  if (o.box) { K.box('wood', x, y - 0.32, 0.18, w, 0.22, 0.25, { col: C.woodDark }); for (let i = 0; i < 4; i++) K.dome('leaf', x - w / 2 + 0.15 + i * (w - 0.3) / 3, y - 0.12, 0.2, 0.18, 6, 3, { col: pick(R, [[1, 0.5, 0.5], [0.95, 0.85, 0.5], [0.85, 0.7, 1], [0.7, 1, 0.6]]) }); }
}
export function doorAt(K, x, y, w = 1.05, h = 2.1, o = {}) {
  K.box('wood', x, y, 0.03, w, h, 0.07, { col: o.col || C.woodDark, vert: true });
  const fc = o.frame || C.frame;
  K.box('wood', x, y + h, 0.05, w + 0.24, 0.12, 0.12, { col: fc });
  for (const s of [-1, 1]) K.box('wood', x + s * (w / 2 + 0.06), y, 0.05, 0.12, h, 0.12, { col: fc });
  K.cyl('metal', x + w * 0.36, y + h * 0.47, 0.1, 0.035, 0.035, 0.05, 6, { col: C.dark });
  if (o.lamp !== false) { K.box('metal', x + w / 2 + 0.38, y + h - 0.15, 0.14, 0.2, 0.3, 0.2, { col: C.dark }); K.box('emit', x + w / 2 + 0.38, y + h - 0.11, 0.14, 0.15, 0.22, 0.15, { col: o.lampCol || C.lampWarm, glow: 1 }); K.light(x + w / 2 + 0.38, y + h, 0.2, 'warm', 0.6); }
}

// ------------------------------------------------------------------ maison paramétrique
// o : w d h fl wall(log|wood|stone|plaster|brick|timber) roof(gable|hip|flat|shed|none) roofK roofCol rh stilts
//     chimney porch shutters winW winH door('front'|'side'|false) modern balcony
export function house(K, o) {
  const R = K.R, w = o.w, d = o.d, H = o.h || 2.7, fl = o.fl || 1, depth = Math.max(0.3, o.depth || 0.5);
  const st = o.stilts || 0, y0 = st > 0 ? st : (o.plinth ?? 0.42), wallH = H * fl;
  const wk = o.wall || 'wood', wallK = wk === 'log' ? 'wood' : wk === 'timber' ? 'plain' : wk === 'plaster' ? 'plain' : wk;
  const wc = o.wallCol || (wk === 'stone' ? C.stone : wk === 'brick' ? C.brick : wk === 'plaster' || wk === 'timber' ? C.plaster : C.wood);
  // 0 — fondations : socle de pierre ou pilotis
  K.stage(0);
  if (st > 0) {
    const nx = Math.max(2, Math.round(w / 2.4) + 1), nz = Math.max(2, Math.round(d / 2.4) + 1);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = -w / 2 + 0.2 + (w - 0.4) * i / (nx - 1), pz = -d / 2 + 0.2 + (d - 0.4) * j / (nz - 1);
      if (o.staddle) { K.cyl('stone', px, -depth, pz, 0.2, 0.14, depth + st - 0.25, 8, { col: C.stoneDark }); K.cyl('stone', px, st - 0.3, pz, 0.38, 0.32, 0.14, 10, { col: C.stone }); }
      else K.cyl('log', px, -depth, pz, 0.15, 0.13, depth + st, 7, { col: C.log });
    }
    for (const s of [-1, 1]) K.box('wood', 0, st - 0.32, s * (d / 2 - 0.2), w + 0.2, 0.22, 0.22, { col: C.woodDark });
    K.box('wood', 0, st - 0.1, 0, w + 0.3, 0.12, d + 0.3, { col: C.woodDark, bottom: true });
    if (!o.noLadder) { const lz = d / 2 + 0.7; for (const s of [-0.3, 0.3]) K.beam('wood', s, -0.1, lz + 0.5, s, st, lz - 0.2, 0.08, { col: C.woodGrey }); for (let r = 1; r < st / 0.32; r++) { const t = r * 0.32 / st; K.beam('wood', -0.3, t * st - 0.1, lz + 0.5 - t * 0.7, 0.3, t * st - 0.1, lz + 0.5 - t * 0.7, 0.05, { col: C.woodGrey }); } }
  } else {
    K.box('stone', 0, -depth, 0, w + 0.34, depth + y0, d + 0.34, { col: C.stoneDark, topK: 'wood', topCol: C.woodDark });
  }
  K.floor(0, 0, w + 0.3, d + 0.3, y0);
  // 1 — murs
  K.stage(1);
  if (wk === 'log') {
    const n = Math.ceil(wallH / 0.29);
    K.box('wood', 0, y0, 0, w - 0.18, wallH, d - 0.18, { col: C.woodDark, top: false });
    for (let i = 0; i < n; i++) {
      const y = y0 + 0.14 + i * 0.29;
      for (const s of [-1, 1]) K.beam('log', -w / 2 - 0.32, y, s * d / 2, w / 2 + 0.32, y, s * d / 2, 0.3, { seg: 7, col: jit(R, C.log, 0.07) });
      if (y + 0.145 < y0 + wallH) for (const s of [-1, 1]) K.beam('log', s * w / 2, y + 0.145, -d / 2 - 0.32, s * w / 2, y + 0.145, d / 2 + 0.32, 0.3, { seg: 7, col: jit(R, C.log, 0.07) });
    }
  } else {
    for (let f = 0; f < fl; f++) {
      K.box(wallK, 0, y0 + f * H, 0, w, H, d, { col: wc, top: f === fl - 1 && o.roof === 'flat' ? true : false, topK: 'plain', topCol: C.concrete });
      if (f > 0) K.box(o.modern ? 'plain' : 'stone', 0, y0 + f * H - 0.08, 0, w + 0.12, 0.18, d + 0.12, { col: o.modern ? C.white : C.stoneWarm, top: false });
    }
    if (wk === 'stone' || wk === 'plaster') for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let y = 0; y < wallH; y += 0.42) {   // chaînes d'angle
      const big = (Math.round(y / 0.42) % 2) === 0;
      K.box('stone', sx * (w / 2 - (big ? 0.2 : 0.14)), y0 + y, sz * (d / 2 - (big ? 0.14 : 0.2)), big ? 0.46 : 0.32, 0.4, big ? 0.32 : 0.46, { col: C.stoneWarm });
    }
    if (wk === 'timber') {                                     // colombages
      for (let f = 0; f < fl; f++) for (const [L, fx, fz, ry] of [[w, 0, d / 2, 0], [w, 0, -d / 2, Math.PI], [d, w / 2, 0, Math.PI / 2], [d, -w / 2, 0, -Math.PI / 2]]) {
        K.push(fx, y0 + f * H, fz, ry);
        const n = Math.max(2, Math.round(L / 1.2));
        for (let i = 0; i <= n; i++) K.box('wood', -L / 2 + L * i / n, 0, 0.03, 0.16, H, 0.08, { col: C.woodDark });
        K.box('wood', 0, 0, 0.03, L, 0.16, 0.08, { col: C.woodDark }); K.box('wood', 0, H - 0.16, 0.03, L, 0.16, 0.08, { col: C.woodDark });
        for (let i = 0; i < n; i += 2) K.beam('wood', -L / 2 + L * i / n, 0.1, 0.07, -L / 2 + L * (i + 1) / n, H - 0.12, 0.07, 0.11, { col: C.woodDark });
        K.pop();
      }
    }
  }
  // ouvertures
  const off = wk === 'log' ? 0.16 : 0.005, winW = o.winW || (o.modern ? 1.6 : 0.9), winH = o.winH || (o.modern ? 1.9 : 1.15);
  const faces = [[w, 0, d / 2 + off, 0, 'front'], [w, 0, -d / 2 - off, Math.PI, 'back'], [d, w / 2 + off, 0, Math.PI / 2, 'right'], [d, -w / 2 - off, 0, -Math.PI / 2, 'left']];
  for (const [L, fx, fz, ry, name] of faces) {
    K.push(fx, y0, fz, ry);
    const n = Math.max(o.modern ? 2 : 1, Math.floor((L - 1.2) / (o.modern ? 2.1 : 2.5)));
    for (let f = 0; f < fl; f++) for (let i = 0; i < n; i++) {
      const x = -L / 2 + L * (i + 0.5) / n;
      if (f === 0 && name === 'front' && o.door !== false && Math.abs(x) < 1.2) continue;
      if (name !== 'front' && o.blind && o.blind.includes(name)) continue;
      windowAt(K, x, f * H + (o.modern ? 0.45 : 0.9), winW, winH, { shutters: o.shutters, modern: o.modern, frame: o.frame, box: o.flowers && f === 0 && R() < 0.5 });
    }
    if (name === 'front' && o.door !== false) doorAt(K, 0, 0, o.modern ? 1.4 : 1.05, 2.15, { col: o.doorCol, frame: o.frame || C.frame, lampCol: o.modern ? C.lampCold : C.lampWarm });
    K.pop();
  }
  if (o.balcony) for (let f = 1; f < fl; f++) {
    K.box('plain', 0, y0 + f * H - 0.12, d / 2 + 0.6, w * 0.6, 0.14, 1.2, { col: C.concrete });
    railing(K, -w * 0.3, d / 2 + 1.18, w * 0.3, d / 2 + 1.18, y0 + f * H, 1, [0.2, 0.2, 0.22], 'metal');
  }
  // 2 — toiture
  K.stage(2);
  const top = y0 + wallH, rh = o.rh ?? Math.min(w, d) * 0.42, rk = o.roofK || 'roof', rc = o.roofCol || C.shingle;
  const gableK = wk === 'log' || wk === 'wood' ? 'wood' : wallK;
  if (o.roof === 'flat') {
    K.box('plain', 0, top, 0, w + 0.2, 0.35, d + 0.2, { col: C.concrete, top: false });
    K.box('plain', 0, top + 0.05, 0, w - 0.3, 0.08, d - 0.3, { col: [0.5, 0.5, 0.5] });
    if (o.roofGarden) K.box('leaf', 0, top + 0.1, 0, w - 0.6, 0.2, d - 0.6, { col: [0.75, 0.95, 0.7] });
  } else if (o.roof === 'hip') K.hip(rk, 0, top, 0, Math.max(w, d), Math.min(w, d), rh, { col: rc, ry: w >= d ? 0 : Math.PI / 2, over: o.over ?? 0.5 });
  else if (o.roof === 'shed') K.slab(rk, 0, top, 0, w + 0.8, d + 0.8, 0.18, Math.atan2(rh * 0.6, d), { col: rc, under: 'wood', underCol: C.woodDark });
  else if (o.roof !== 'none') {
    if (w >= d) K.gable(rk, 0, top, 0, w, d, rh, { col: rc, wall: gableK, wallCol: wk === 'log' ? C.wood : wc, over: o.over ?? 0.5, ridgeCol: o.ridgeCol });
    else K.gable(rk, 0, top, 0, d, w, rh, { col: rc, wall: gableK, wallCol: wk === 'log' ? C.wood : wc, over: o.over ?? 0.5, ry: Math.PI / 2, ridgeCol: o.ridgeCol });
  }
  if (o.chimney) {
    const cx = (w / 2 - 0.75) * (o.chimney < 0 ? -1 : 1), cz = -d * 0.18, ch = (o.roof === 'flat' ? 1.2 : rh + 0.9);
    K.box(o.chimneyK || 'stone', cx, top - 0.4, cz, 0.72, ch + 0.4, 0.72, { col: o.chimneyK === 'brick' ? C.brick : C.stone });
    K.box('stone', cx, top + ch, cz, 0.88, 0.14, 0.88, { col: C.stoneDark });
    K.box('stone', cx, top + ch + 0.14, cz, 0.44, 0.22, 0.44, { col: C.dark });
    K.chimney(cx, top + ch + 0.4, cz);
  }
  // 3 — détails
  K.stage(3);
  if (o.porch && st === 0) {
    const pd = 1.9, pw = Math.min(w - 0.4, 4.6);
    K.box('wood', 0, -0.3, d / 2 + pd / 2 + 0.1, pw, y0 + 0.3, pd, { col: C.woodDark, vert: true });
    for (const s of [-1, 1]) { K.beam('log', s * (pw / 2 - 0.15), y0, d / 2 + pd - 0.05, s * (pw / 2 - 0.15), y0 + H - 0.05, d / 2 + pd - 0.05, 0.16, { seg: 7, col: C.log }); }
    K.slab(rk, 0, y0 + H - 0.2, d / 2 + pd / 2 + 0.2, pw + 0.5, pd + 0.5, 0.1, -0.28, { col: rc, under: 'wood', underCol: C.woodDark });
    railing(K, -pw / 2 + 0.15, d / 2 + pd - 0.05, -0.75, d / 2 + pd - 0.05, y0, 0.9);
    railing(K, 0.75, d / 2 + pd - 0.05, pw / 2 - 0.15, d / 2 + pd - 0.05, y0, 0.9);
    K.floor(0, d / 2 + pd / 2 + 0.1, pw, pd, y0);
    for (let i = 0; i < 2; i++) K.box('stone', 0, -0.3 + i * y0 / 2, d / 2 + pd + 0.25 + (1 - i) * 0.32, 1.3, y0 / 2 + 0.3, 0.34, { col: C.stone });
    if (o.bench !== false) { K.box('wood', -pw / 2 + 0.7, y0 + 0.42, d / 2 + 0.35, 1.2, 0.06, 0.36, { col: C.wood }); for (const s of [-1, 1]) K.box('wood', -pw / 2 + 0.7 + s * 0.5, y0, d / 2 + 0.35, 0.07, 0.42, 0.3, { col: C.woodDark }); }
  } else if (st === 0 && o.door !== false) for (let i = 0; i < 2; i++) K.box('stone', 0, -0.3 + i * y0 / 2, d / 2 + 0.3 + (1 - i) * 0.3, 1.4, y0 / 2 + 0.3, 0.32, { col: C.stone });
  if (o.woodpile) woodpile(K, -w / 2 - 0.55, 0, -d * 0.1, Math.min(d - 0.6, 2.6), Math.PI / 2 * 0);
  if (o.barrels) { barrel(K, w / 2 + 0.5, 0, d / 2 - 0.4); barrel(K, w / 2 + 0.55, 0, d / 2 - 1.1, 0.9); }
  if (o.gutter) { K.beam('metal', -w / 2 - 0.3, top + (o.roof === 'flat' ? 0.3 : -0.05), d / 2 + 0.5, w / 2 + 0.3, top - 0.05, d / 2 + 0.5, 0.1, { seg: 6, col: C.metal }); K.beam('metal', w / 2 + 0.3, 0, d / 2 + 0.5, w / 2 + 0.3, top - 0.05, d / 2 + 0.5, 0.08, { seg: 6, col: C.metal }); }
  K.collider(0, 0, w + 0.3, d + 0.3, -depth, top + rh);
  K.spot(1.6, d / 2 + (o.porch ? 2.6 : 1.4), 'door');
  return { top: top + rh, y0 };
}

// hutte ronde (îles, campements, refuges de bergers)
export function roundHut(K, o) {
  const r = o.r || 2.4, H = o.h || 2, st = o.stilts || 0, depth = Math.max(0.3, o.depth || 0.4);
  K.stage(0);
  if (st) { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; K.cyl('log', Math.cos(a) * r * 0.8, -depth, Math.sin(a) * r * 0.8, 0.12, 0.11, st + depth, 6, { col: C.log }); } K.cyl('wood', 0, st - 0.12, 0, r + 0.5, r + 0.5, 0.12, 14, { col: C.woodDark }); K.floor(0, 0, r * 2, r * 2, st); }
  else K.cyl('stone', 0, -depth, 0, r + 0.25, r + 0.15, depth + 0.3, 14, { col: C.stoneDark });
  const y0 = st || 0.3;
  K.stage(1);
  K.cyl(o.wallK || 'wood', 0, y0, 0, r, r, H, 16, { col: o.wallCol || C.wood, cap: false });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; K.beam('log', Math.cos(a) * (r + 0.05), y0, Math.sin(a) * (r + 0.05), Math.cos(a) * (r + 0.05), y0 + H, Math.sin(a) * (r + 0.05), 0.12, { seg: 5, col: C.log }); }
  K.push(0, y0, r + 0.02, 0); doorAt(K, 0, 0, 0.9, 1.75, { lamp: false }); K.pop();
  K.push(Math.cos(0.9) * (r + 0.02), y0, Math.sin(0.9) * (r + 0.02), Math.PI / 2 - 0.9); windowAt(K, 0, 0.9, 0.6, 0.6, { frame: C.woodDark }); K.pop();
  K.stage(2);
  K.cyl(o.roofK || 'thatch', 0, y0 + H - 0.5, 0, r + 0.9, 0.05, o.rh || r * 1.15, 18, { col: o.roofCol || C.thatch });
  K.cyl(o.roofK || 'thatch', 0, y0 + H - 0.62, 0, r + 0.95, r + 0.9, 0.12, 18, { col: [0.7, 0.62, 0.5], cap: false });
  K.beam('wood', 0, y0 + H - 0.5 + (o.rh || r * 1.15) - 0.2, 0, 0, y0 + H + (o.rh || r * 1.15) + 0.2, 0, 0.1, { col: C.woodDark });
  K.collider(0, 0, r * 2, r * 2, -depth, y0 + H + 2);
  K.spot(0, r + 1.4, 'door');
}

// ------------------------------------------------------------------ âge des pionniers : le foyer
export function cabane(K, o) {
  const R = K.R;
  house(K, { w: 6 + R() * 1.4, d: 5 + R() * 0.8, h: 2.55, wall: 'log', roofK: 'roof', roofCol: jit(R, C.shingle), chimney: 1, porch: R() < 0.7, woodpile: true, barrels: R() < 0.5, shutters: pick(R, [C.woodRed, C.green, C.woodBlue, null]), depth: o.depth, flowers: true });
}
export function maisonPierre(K, o) {
  const R = K.R;
  house(K, { w: 8 + R() * 2, d: 6 + R(), h: 2.75, fl: R() < 0.6 ? 2 : 1, wall: R() < 0.3 ? 'timber' : 'stone', roofK: 'roof', roofCol: jit(R, R() < 0.5 ? C.terracotta : C.slate), chimney: R() < 0.5 ? 1 : -1, shutters: pick(R, [C.woodBlue, C.green, C.woodRed, [0.55, 0.62, 0.55]]), depth: o.depth, flowers: true, gutter: true });
  K.stage(3); fence(K, [[-5, 4], [-5, 8], [5, 8], [5, 4]], 0, 0.9);
}
export function atelier(K, o) {
  const R = K.R, w = 7, d = 5, depth = Math.max(0.3, o.depth || 0.4);
  K.stage(0); K.box('stone', 0, -depth, 0, w + 0.4, depth + 0.15, d + 0.4, { col: C.stoneDark, topK: 'road', topCol: [0.8, 0.75, 0.65] });
  K.stage(1);
  for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) K.beam('log', x, 0.15, z, x, 3.1, z, 0.24, { seg: 7, col: C.log });
  for (const z of [-d / 2, d / 2]) K.beam('log', -w / 2 - 0.3, 3.1, z, w / 2 + 0.3, 3.1, z, 0.24, { seg: 7, col: C.log });
  K.box('wood', 0, 0.15, -d / 2, w, 2.95, 0.12, { col: C.wood, vert: true });
  K.box('wood', -w / 2, 0.15, 0, 0.12, 2.95, d, { col: C.wood, vert: true });
  for (const s of [-1, 1]) K.beam('wood', s * w / 2, 2.2, d / 2, s * (w / 2 - 0.9), 3.05, d / 2, 0.12, { col: C.woodDark });
  K.stage(2); K.gable('roof', 0, 3.1, 0, w, d, 1.7, { col: jit(R, C.shingle), wall: 'wood', wallCol: C.wood });
  K.stage(3);
  K.box('wood', 0.5, 0.15, -d / 2 + 0.6, 3.2, 0.12, 0.8, { col: C.wood }); for (const sx of [-1.4, 2.4]) K.box('wood', sx, 0.15, -d / 2 + 0.6, 0.12, 0.8, 0.7, { col: C.woodDark });
  for (let i = 0; i < 5; i++) K.box('metal', -0.6 + i * 0.5, 1.4, -d / 2 + 0.08, 0.06, 0.5, 0.04, { col: C.dark });
  K.box('wood', 2.2, 0.15, 1, 1.2, 0.55, 0.35, { col: C.woodDark }); K.beam('log', 1.6, 0.85, 1, 2.8, 0.85, 1, 0.3, { seg: 7, col: C.log });   // chevalet + bille
  K.cyl('stone', -2.2, 0.15, 1.3, 0.45, 0.45, 0.14, 14, { col: C.stone, ry: 0 }); K.box('wood', -2.2, 0.15, 1.3, 0.12, 0.6, 0.12, { col: C.woodDark });
  woodpile(K, w / 2 + 0.8, 0, 0, 3, Math.PI / 2 * 0);
  crate(K, -w / 2 + 0.6, 0.15, d / 2 - 0.6, 0.6); crate(K, -w / 2 + 0.6, 0.75, d / 2 - 0.6, 0.5, 0.4);
  lamp(K, w / 2 + 0.5, 0, d / 2 + 0.6, 'oil');
  K.collider(0, -d / 2 + 0.1, w, 0.4, 0, 3); K.collider(-w / 2 + 0.1, 0, 0.4, d, 0, 3);
  K.spot(0, 1.2, 'work');
}
export function puits(K, o) {
  K.stage(0); K.cyl('stone', 0, -0.4, 0, 1.05, 1.0, 1.25, 16, { col: C.stone, cap: false }); K.cyl('stone', 0, -0.4, 0, 0.8, 0.8, 1.26, 16, { col: C.dark, cap: false });
  K.cyl('stone', 0, 0.82, 0, 1.1, 1.1, 0.06, 16, { col: C.stoneDark, capCol: C.dark });
  K.stage(1); for (const s of [-1, 1]) K.beam('log', s * 0.95, 0.5, 0, s * 0.95, 2.6, 0, 0.16, { seg: 6, col: C.log });
  K.beam('log', -1.15, 1.8, 0, 1.15, 1.8, 0, 0.14, { seg: 8, col: C.log }); K.beam('wood', 1.15, 1.8, 0, 1.45, 1.8, 0.3, 0.06, { col: C.dark });
  K.stage(2); K.gable('roof', 0, 2.55, 0, 2.3, 1.4, 0.7, { col: C.shingle, over: 0.2 });
  K.stage(3); K.cyl('wood', 0.2, 1.1, 0, 0.18, 0.2, 0.3, 8, { col: C.woodDark }); K.beam('wood', 0.2, 1.4, 0, 0.2, 1.8, 0, 0.02, { col: C.dark }); barrel(K, 1.5, 0, 0.6, 0.8);
  K.collider(0, 0, 2.1, 2.1, 0, 1); K.spot(1.6, 0, 'well');
}
export function potager(K, o) {
  const R = K.R;
  K.stage(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = -4.2 + i * 2.8, z = -1.6 + j * 3.2;
    K.box('wood', x, -0.1, z, 2.2, 0.42, 2.6, { col: C.woodDark, topK: 'road', topCol: C.soil });
    const crop = (i + j) % 4;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const px = x - 0.75 + c * 0.5, pz = z - 0.9 + r * 0.6;
      if (crop === 0) K.dome('leaf', px, 0.3, pz, 0.24, 7, 3, { col: [0.65, 0.95, 0.55] });
      else if (crop === 1) K.cyl('leaf', px, 0.3, pz, 0.12, 0.02, 0.6, 5, { col: [0.6, 0.9, 0.5] });
      else if (crop === 2) K.dome('leaf', px, 0.3, pz, 0.18, 6, 3, { col: [0.45, 0.75, 0.4], sy: 1.3 });
      else { K.beam('wood', px, 0.3, pz, px, 1.4, pz, 0.03, { col: C.woodGrey }); K.dome('leaf', px, 0.55, pz, 0.15, 5, 3, { col: [0.5, 0.85, 0.45], sy: 4 }); if (R() < 0.5) K.dome('emit', px + 0.08, 0.9, pz, 0.05, 5, 3, { col: [0.5, 0.05, 0.02], glow: 0 }); }
    }
  }
  K.stage(1); fence(K, [[-6, -3.4], [6, -3.4], [6, 3.4], [1, 3.4]], 0, 1); fence(K, [[-1, 3.4], [-6, 3.4], [-6, -3.4]], 0, 1);
  K.stage(3);                                                  // épouvantail
  K.beam('wood', 6.8, 0, 0, 6.8, 2, 0, 0.1, { col: C.woodDark }); K.beam('wood', 6.8, 1.5, -0.7, 6.8, 1.5, 0.7, 0.07, { col: C.woodDark });
  K.box('fabric', 6.8, 1.0, 0, 0.3, 0.6, 0.55, { col: [0.6, 0.35, 0.25] }); K.dome('fabric', 6.8, 1.75, 0, 0.18, 8, 4, { col: [0.9, 0.85, 0.6], sy: 1.4 }); K.cyl('thatch', 6.8, 1.95, 0, 0.35, 0.12, 0.2, 10, { col: C.thatch });
  K.spot(0, 4.3, 'garden');
}
export function grenier(K, o) {
  house(K, { w: 4.6, d: 3.6, h: 2.3, wall: 'wood', wallCol: jit(K.R, C.woodGrey), stilts: 1.1, staddle: true, roofK: 'thatch', roofCol: C.thatch, rh: 2, depth: o.depth, door: 'front', noLadder: false, blind: ['left', 'right', 'back'] });
}
export function glaciere(K, o) {
  const depth = Math.max(0.3, o.depth || 0.3);
  K.stage(0); K.cyl('stone', 0, -depth, 0, 3.6, 3.5, depth + 0.4, 18, { col: C.stoneDark });
  K.stage(1); K.dome('stone', 0, 0.3, 0, 3.4, 18, 7, { col: C.stone, sy: 0.72 });
  K.stage(2); K.dome('leaf', 0, 0.35, 0, 3.5, 18, 6, { col: [0.85, 0.95, 0.75], sy: 0.7, lat1: 1.1 });
  K.box('stone', 0, 0, 3.3, 2.0, 2.3, 1.6, { col: C.stone }); K.gable('stone', 0, 2.3, 3.35, 2.4, 1.8, 0.6, { col: C.stoneDark, ry: Math.PI / 2, over: 0.15 });
  K.push(0, 0, 4.12, 0); doorAt(K, 0, 0.05, 0.95, 1.9, { col: [0.35, 0.3, 0.25] }); K.pop();
  K.stage(3); K.box('stone', 0, -0.1, 4.6, 1.6, 0.18, 0.8, { col: C.stone });
  K.collider(0, 0, 7, 7, -1, 3); K.collider(0, 3.3, 2.1, 1.7, 0, 2.6);
}
export function forge(K, o) {
  const depth = Math.max(0.3, o.depth || 0.4), w = 6.5, d = 5;
  K.stage(0); K.box('stone', 0, -depth, 0, w + 0.4, depth + 0.25, d + 0.4, { col: C.stoneDark, topK: 'road', topCol: [0.4, 0.36, 0.32] });
  K.stage(1);
  K.box('stone', 0, 0.25, -d / 2 + 0.3, w, 2.8, 0.6, { col: C.stone }); K.box('stone', -w / 2 + 0.3, 0.25, 0, 0.6, 2.8, d, { col: C.stone }); K.box('stone', w / 2 - 0.3, 0.25, -0.9, 0.6, 2.8, d - 1.8, { col: C.stone });
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) K.beam('log', x, 0.25, d / 2 - 0.2, x, 3.05, d / 2 - 0.2, 0.26, { seg: 7, col: C.log });
  K.beam('log', -w / 2, 3.05, d / 2 - 0.2, w / 2, 3.05, d / 2 - 0.2, 0.26, { seg: 7, col: C.log });
  // foyer de forge et sa hotte
  K.box('stone', -1.4, 0.25, -d / 2 + 1.1, 2, 0.9, 1.4, { col: C.stoneDark });
  K.box('emit', -1.4, 1.15, -d / 2 + 1.1, 1.2, 0.08, 0.8, { col: C.fire, glow: 1.6 });
  K.box('brick', -1.4, 2.0, -d / 2 + 1.0, 2.2, 1.2, 1.6, { col: C.brick });
  K.light(-1.4, 1.4, -d / 2 + 1.1, 'forge', 1.5);
  K.stage(2);
  K.gable('roof', 0, 3.05, 0, w + 0.2, d + 0.2, 1.8, { col: C.slate, wall: 'stone', wallCol: C.stone });
  K.box('brick', -1.4, 3.2, -d / 2 + 1.0, 1.1, 2.9, 1.1, { col: C.brick }); K.box('stone', -1.4, 6.1, -d / 2 + 1.0, 1.3, 0.16, 1.3, { col: C.stoneDark });
  K.chimney(-1.4, 6.4, -d / 2 + 1.0);
  K.stage(3);
  K.cyl('log', 1, 0.25, 0.4, 0.38, 0.34, 0.55, 10, { col: C.log }); K.box('metal', 1, 0.8, 0.4, 0.75, 0.24, 0.26, { col: [0.22, 0.22, 0.24] }); K.cyl('metal', 1.42, 0.86, 0.4, 0.12, 0.02, 0.36, 8, { col: [0.22, 0.22, 0.24], ry: 0 });
  barrel(K, 2.2, 0.25, 0.9, 0.9); K.cyl('glass', 2.2, 1.0, 0.9, 0.24, 0.24, 0.02, 10, { col: [0.2, 0.25, 0.3] });
  K.box('wood', 0.2, 0.25, -d / 2 + 0.8, 0.9, 0.5, 0.7, { col: C.woodDark }); K.box('fabric', 0.2, 0.75, -d / 2 + 0.8, 0.8, 0.25, 0.6, { col: [0.4, 0.28, 0.2] });
  for (let i = 0; i < 6; i++) K.box('metal', -2.8 + i * 0.22, 1.2, -d / 2 + 0.62, 0.04, 0.6, 0.03, { col: C.dark });
  woodpile(K, w / 2 + 0.7, 0, -0.5, 2.6);
  K.collider(0, -d / 2 + 0.3, w, 0.7, 0, 3); K.collider(-w / 2 + 0.3, 0, 0.7, d, 0, 3);
  K.spot(1.6, 1.6, 'forge');
}
export function carriere(K, o) {
  const R = K.R;
  K.stage(0);
  for (let i = 0; i < 9; i++) { const x = (i % 3) * 2.2 - 2.2, z = Math.floor(i / 3) * 1.6 - 1.6; K.box('stone', x + (R() - 0.5) * 0.3, -0.1, z, 1.8, 0.8, 1.2, { col: jit(R, C.stone, 0.06), ry: (R() - 0.5) * 0.1 }); if (R() < 0.6) K.box('stone', x, 0.7, z, 1.6, 0.7, 1.1, { col: jit(R, C.stone, 0.06), ry: (R() - 0.5) * 0.2 }); }
  K.stage(1);                                                   // chèvre de levage
  for (const a of [0, 2.1, 4.2]) K.beam('log', 4.5 + Math.cos(a) * 2, -0.2, Math.sin(a) * 2, 4.5, 6.2, 0, 0.2, { seg: 7, col: C.log });
  K.beam('wood', 4.5, 6.2, 0, 4.5, 3.2, 0, 0.03, { col: C.dark }); K.box('stone', 4.5, 2.2, 0, 1.2, 0.8, 0.8, { col: C.stone }); K.cyl('wood', 4.5, 6.1, 0, 0.25, 0.25, 0.12, 10, { col: C.woodDark });
  K.stage(3); for (let i = 0; i < 4; i++) K.box('stone', -5 + R(), -0.1, 2 + R() * 2, 0.4 + R() * 0.4, 0.3 + R() * 0.3, 0.4 + R() * 0.4, { col: C.stoneDark, ry: R() * 3 });
  K.box('wood', -4, 0, -2.5, 1.2, 0.5, 0.7, { col: C.woodDark }); K.cyl('wood', -4.3, 0, -3, 0.3, 0.3, 0.1, 10, { col: C.woodDark });
  K.collider(0, 0, 7, 5, 0, 1.6); K.spot(2.5, 3, 'work');
}
export function herbier(K, o) {
  const R = K.R;
  K.stage(0); for (let i = 0; i < 3; i++) { K.box('wood', -3 + i * 3, -0.1, -2, 2.2, 0.35, 1.6, { col: C.woodDark, topK: 'road', topCol: C.soil }); for (let k = 0; k < 9; k++) K.dome('leaf', -3.8 + i * 3 + (k % 3) * 0.75, 0.25, -2.5 + Math.floor(k / 3) * 0.5, 0.28, 7, 3, { col: pick(R, [[0.6, 0.85, 0.55], [0.75, 0.6, 0.95], [0.95, 0.9, 0.5], [0.55, 0.75, 0.5]]) }); }
  K.stage(1); for (const x of [-3.5, 3.5]) for (const z of [0.8, 2.6]) K.beam('wood', x, -0.2, z, x, 2.3, z, 0.12, { col: C.woodGrey });
  for (const z of [0.8, 2.6]) K.beam('wood', -3.6, 2.2, z, 3.6, 2.2, z, 0.08, { col: C.woodGrey });
  for (let i = 0; i < 8; i++) K.beam('wood', -3.2 + i * 0.9, 2.2, 0.8, -3.2 + i * 0.9, 2.2, 2.6, 0.04, { col: C.woodGrey });
  K.stage(3); for (let i = 0; i < 22; i++) { const x = -3.2 + (i % 8) * 0.9 + (R() - 0.5) * 0.2, z = 1 + Math.floor(i / 8) * 0.7; K.cyl('thatch', x, 1.5, z, 0.03, 0.16, 0.65, 6, { col: pick(R, [[0.6, 0.75, 0.4], [0.75, 0.55, 0.7], [0.85, 0.7, 0.35]]) }); }
  K.box('wood', 0, 0, 4, 1.6, 0.45, 0.4, { col: C.wood }); K.spot(0, 3.5, 'garden');
}
export function jardin(K, o) {
  const R = K.R;
  K.stage(0); for (let i = 0; i < 60; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 5.5; K.dome('leaf', Math.cos(a) * r, 0, Math.sin(a) * r, 0.25 + R() * 0.3, 7, 3, { col: pick(R, [[0.6, 0.9, 0.5], [1, 0.75, 0.85], [0.95, 0.9, 0.45], [0.75, 0.7, 1], [1, 1, 1]]) }); }
  K.stage(1); for (let i = 0; i < 4; i++) { const x = -2 + i * 1.3; K.box('wood', x, 0, 4.2, 0.6, 0.12, 0.6, { col: C.woodDark }); for (let k = 0; k < 3; k++) K.box('wood', x, 0.12 + k * 0.2, 4.2, 0.55, 0.19, 0.55, { col: [0.95, 0.85, 0.6] }); K.box('wood', x, 0.72, 4.2, 0.62, 0.06, 0.62, { col: C.woodDark }); }
  K.stage(3); for (let i = 0; i < 9; i++) K.cyl('stone', -4 + i, -0.05, -1 + Math.sin(i) * 0.6, 0.35, 0.35, 0.1, 9, { col: C.stone });
  K.spot(0, 0, 'garden');
}
export function affut(K, o) {
  K.stage(0); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam('log', x * 1.2, -0.5, z * 1.2, x * 0.9, 4.2, z * 0.9, 0.18, { seg: 6, col: C.log });
  K.stage(1); K.box('wood', 0, 3.8, 0, 2.3, 0.12, 2.3, { col: C.wood }); railing(K, -1.1, 1.1, 1.1, 1.1, 3.9, 0.9); railing(K, -1.1, -1.1, 1.1, -1.1, 3.9, 0.9); railing(K, -1.1, -1.1, -1.1, 1.1, 3.9, 0.9);
  K.box('leaf', 0, 3.95, 1.12, 2.2, 0.85, 0.08, { col: [0.55, 0.7, 0.45] });
  K.stage(2); K.slab('thatch', 0, 5.6, 0, 2.9, 2.9, 0.12, 0.2, { col: C.thatch });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam('wood', x * 0.95, 4, z * 0.95, x * 0.95, 5.6 + z * 0.2, z * 0.95, 0.08, { col: C.woodGrey });
  K.stage(3); for (let r = 0; r < 12; r++) K.beam('wood', 1.25, r * 0.33, -0.3, 1.25, r * 0.33, 0.3, 0.05, { col: C.woodGrey }); for (const s of [-0.3, 0.3]) K.beam('wood', 1.3, -0.2, s, 1.2, 4, s, 0.07, { col: C.woodGrey });
  K.collider(0, 0, 2.6, 2.6, 0, 0.6);
}
export function brasier(K, o) {
  const R = K.R;
  K.stage(0); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; K.box('stone', Math.cos(a) * 2.6, -0.2, Math.sin(a) * 2.6, 0.7, 0.5, 0.5, { col: C.stoneDark, ry: -a }); }
  K.stage(1); for (let i = 0; i < 26; i++) { const a = R() * TAU, r = 0.6 + R() * 1.4; K.beam('log', Math.cos(a) * r * 1.4, 0, Math.sin(a) * r * 1.4, Math.cos(a) * 0.2, 3.5 + R() * 1.2, Math.sin(a) * 0.2, 0.2, { seg: 6, col: jit(R, [0.5, 0.42, 0.35]) }); }
  K.stage(2); K.cyl('emit', 0, 0.2, 0, 1.3, 0.2, 2.4, 10, { col: C.fire, glow: 1.8, cap: false });
  K.light(0, 2.5, 0, 'fire', 3); K.chimney(0, 4.5, 0);
  K.stage(3); K.beam('wood', 3.6, 0, 0, 3.6, 7, 0, 0.14, { col: C.woodDark }); K.box('fabric', 4.3, 5.6, 0, 1.4, 1, 0.04, { col: C.red });
  K.collider(0, 0, 3.6, 3.6, 0, 3);
}
export function tentes(K, o) {
  const R = K.R;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + 0.4, x = Math.cos(a) * 4.2, z = Math.sin(a) * 4.2, ry = -a + Math.PI / 2;
    K.stage(i === 0 ? 0 : 1); K.push(x, 0, z, ry);
    const c = pick(R, [[0.85, 0.75, 0.55], [0.6, 0.65, 0.5], [0.8, 0.5, 0.35]]);
    K.beam('wood', -1.3, 0, 0, -1.3, 1.9, 0, 0.07, { col: C.woodDark }); K.beam('wood', 1.3, 0, 0, 1.3, 1.9, 0, 0.07, { col: C.woodDark }); K.beam('wood', -1.4, 1.9, 0, 1.4, 1.9, 0, 0.06, { col: C.woodDark });
    for (const s of [-1, 1]) K.quad('fabric', [-1.4, 0, s * 1.3], [1.4, 0, s * 1.3], [1.4, 1.9, 0], [-1.4, 1.9, 0], { col: c });
    K.tri('fabric', [-1.4, 0, -1.3], [-1.4, 0, 1.3], [-1.4, 1.9, 0], { col: c });
    for (const s of [-1, 1]) K.beam('wood', 1.4, 1.9, 0, 2.6, 0, s * 0.6, 0.02, { col: C.woodGrey });
    K.collider(0, 0, 2.8, 2.6, 0, 1.9);
    K.pop();
  }
  K.stage(2); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; K.box('stone', Math.cos(a) * 0.6, -0.1, Math.sin(a) * 0.6, 0.28, 0.22, 0.22, { col: C.stoneDark, ry: -a }); }
  K.cyl('emit', 0, 0, 0, 0.3, 0.05, 0.5, 8, { col: C.fire, glow: 1.4, cap: false }); K.light(0, 0.5, 0, 'fire', 1.2); K.chimney(0, 0.8, 0);
  K.stage(3); crate(K, 1.8, 0, -1.5, 0.6); crate(K, 2.3, 0, -1.2, 0.5, 0.7); barrel(K, -1.8, 0, 1.6);
  K.beam('wood', -4, 0, -3, -4, 1.9, -3, 0.08, { col: C.woodDark }); K.beam('wood', 1, 0, -5.5, 1, 1.9, -5.5, 0.08, { col: C.woodDark }); K.beam('wood', -4, 1.8, -3, 1, 1.8, -5.5, 0.015, { col: C.dark });
  for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5; K.box('fabric', -4 + 5 * t, 1.2, -3 - 2.5 * t, 0.5, 0.6, 0.02, { col: pick(R, [[0.9, 0.9, 0.85], [0.6, 0.7, 0.85], [0.85, 0.6, 0.5]]), ry: 0.46 }); }
  K.spot(0, 1.6, 'fire');
}
export function tablee(K, o) {
  K.stage(0); K.box('stone', 0, -0.2, 0, 9, 0.25, 4, { col: C.stone, topK: 'road', topCol: [0.85, 0.8, 0.7] });
  K.stage(1); for (const x of [-4, 0, 4]) for (const z of [-1.8, 1.8]) K.beam('log', x, 0, z, x, 2.8, z, 0.18, { seg: 7, col: C.log });
  for (const z of [-1.8, 1.8]) K.beam('log', -4.3, 2.8, z, 4.3, 2.8, z, 0.16, { seg: 7, col: C.log });
  for (let i = 0; i < 9; i++) K.beam('wood', -4 + i, 2.85, -1.9, -4 + i, 2.85, 1.9, 0.08, { col: C.woodGrey });
  K.stage(2); for (let i = 0; i < 18; i++) K.dome('leaf', -4 + (i % 9), 2.95, i < 9 ? -1.4 : 1.4, 0.55, 7, 3, { col: [0.7, 0.9, 0.55] });
  K.stage(3); K.box('wood', 0, 0.75, 0, 6.5, 0.08, 1, { col: C.wood }); for (const x of [-2.8, 0, 2.8]) K.box('wood', x, 0.05, 0, 0.12, 0.7, 0.8, { col: C.woodDark });
  for (const s of [-1, 1]) { K.box('wood', 0, 0.45, s * 0.85, 6.5, 0.07, 0.32, { col: C.wood }); for (const x of [-2.8, 0, 2.8]) K.box('wood', x, 0.05, s * 0.85, 0.1, 0.4, 0.28, { col: C.woodDark }); }
  for (let i = 0; i < 8; i++) { const x = -3.5 + i; K.beam('wood', x, 2.6, 0, x, 2.35, 0, 0.01, { col: C.dark }); K.dome('emit', x, 2.2, 0, 0.1, 6, 3, { col: C.lampWarm, glow: 1.3, sy: 1.6 }); }
  K.light(0, 2.2, 0, 'warm', 1.5); K.spot(0, 2.6, 'table');
}
export function conseil(K, o) {
  const R = K.R;
  house(K, { w: 14, d: 7.5, h: 3.4, wall: 'log', roofK: 'thatch', roofCol: C.thatch, rh: 4.2, chimney: 1, depth: o.depth, over: 0.9, door: 'front', winW: 0.7, winH: 0.9 });
  K.stage(3); for (const s of [-1, 1]) { K.beam('wood', s * 3, 0, 5, s * 3, 5.5, 5, 0.22, { seg: 8, col: C.woodDark }); K.box('fabric', s * 3 + 0.5 * s, 3.4, 5, 0.9, 2, 0.04, { col: s > 0 ? [0.25, 0.4, 0.65] : [0.7, 0.2, 0.15] }); }
  for (let i = 0; i < 5; i++) K.dome('stone', -2 + i, -0.1, 6.5, 0.35, 8, 3, { col: C.stone });
}
export function etal(K, o) {
  const R = K.R;
  for (let i = 0; i < 2; i++) {
    K.stage(i); K.push(i * 4 - 2, 0, 0, 0);
    for (const x of [-1.4, 1.4]) for (const z of [-0.9, 0.9]) K.beam('wood', x, 0, z, x, z > 0 ? 2.2 : 2.6, z, 0.1, { col: C.woodDark });
    K.box('wood', 0, 0.8, 0.3, 2.9, 0.1, 1.1, { col: C.wood }); K.box('wood', 0, 0, 0.8, 2.8, 0.8, 0.06, { col: C.woodDark, vert: true });
    const stripe = pick(R, [[0.8, 0.2, 0.15], [0.2, 0.45, 0.7], [0.85, 0.65, 0.15], [0.3, 0.55, 0.3]]);
    for (let k = 0; k < 6; k++) K.slab('fabric', -1.25 + k * 0.5, 2.25, 0, 0.5, 2.2, 0.02, -0.2, { col: k % 2 ? stripe : [0.95, 0.92, 0.85] });
    for (let k = 0; k < 5; k++) K.dome(pick(R, ['leaf', 'fabric', 'stone']), -1.1 + k * 0.55, 0.9, 0.3, 0.2, 7, 3, { col: pick(R, [[1, 0.6, 0.3], [0.8, 0.2, 0.2], [0.9, 0.85, 0.4], [0.5, 0.8, 0.4]]) });
    crate(K, 1.6, 0, -0.6, 0.5); K.pop();
  }
  K.spot(0, 2, 'trade');
}
export function moulin(K, o) {
  const depth = Math.max(0.3, o.depth || 0.4);
  K.stage(0); K.cyl('stone', 0, -depth, 0, 3.4, 3.3, depth + 0.4, 16, { col: C.stoneDark });
  K.stage(1); K.cyl('stone', 0, 0.4, 0, 3.0, 2.2, 9, 16, { col: C.plaster, cap: false });
  for (let i = 0; i < 3; i++) { const a = 0.8 + i * 2.1, r = 2.9 - i * 0.25; K.push(Math.cos(a) * r, 0.4 + 1.5 + i * 2.6, Math.sin(a) * r, Math.PI / 2 - a); windowAt(K, 0, 0, 0.6, 0.9, { frame: C.woodDark }); K.pop(); }
  K.push(0, 0.4, 3.02, 0); doorAt(K, 0, 0, 1.1, 2.2, {}); K.pop();
  K.box('wood', 0, 3.4, 2.4, 4.2, 0.15, 1.4, { col: C.woodDark }); railing(K, -2, 3.05, 2, 3.05, 3.55, 0.9);
  K.stage(2); K.dome('roof', 0, 9.3, 0, 2.5, 14, 5, { col: C.shingle, sy: 1.1 }); K.box('wood', 0, 10.5, 0, 0.3, 0.5, 4.2, { col: C.woodDark });
  K.beam('wood', 0, 9.5, -2.2, 0, 3.8, -6.5, 0.18, { col: C.woodDark });                      // queue d'orientation
  K.anim.push({ type: 'rotorZ', pos: K.world(0, 10.1, 2.65), yaw: 0, speed: 0.6, build(P) {
    P.cyl('wood', 0, -0.25, 0, 0.35, 0.3, 0.5, 10, { col: C.woodDark, ry: 0 });
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; P.push(0, 0, 0, 0); P.beam('wood', 0, 0, 0.15, Math.cos(a) * 7.5, Math.sin(a) * 7.5, 0.15, 0.22, { col: C.woodDark });
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (let k = 1; k <= 9; k++) { const r = 1.2 + k * 0.7; P.beam('wood', ca * r, sa * r, 0.15, ca * r + px * 1.4, sa * r + py * 1.4, 0.15, 0.05, { col: C.woodGrey }); }
      P.beam('wood', ca * 1.4 + px * 1.4, sa * 1.4 + py * 1.4, 0.15, ca * 7.5 + px * 1.4, sa * 7.5 + py * 1.4, 0.15, 0.07, { col: C.woodGrey });
      P.quad('fabric', [ca * 1.6, sa * 1.6, 0.12], [ca * 7.3, sa * 7.3, 0.12], [ca * 7.3 + px * 1.3, sa * 7.3 + py * 1.3, 0.12], [ca * 1.6 + px * 1.3, sa * 1.6 + py * 1.3, 0.12], { col: [0.92, 0.88, 0.8] });
      P.quad('fabric', [ca * 1.6 + px * 1.3, sa * 1.6 + py * 1.3, 0.11], [ca * 7.3 + px * 1.3, sa * 7.3 + py * 1.3, 0.11], [ca * 7.3, sa * 7.3, 0.11], [ca * 1.6, sa * 1.6, 0.11], { col: [0.8, 0.76, 0.7] });
      P.pop(); }
  } });
  K.collider(0, 0, 6, 6, 0, 10); K.spot(0, 4.5, 'mill');
  return { power: 2 };
}
export function observatoire(K, o) {
  const depth = Math.max(0.3, o.depth || 0.5);
  K.stage(0); K.cyl('stone', 0, -depth, 0, 4.6, 4.5, depth + 0.3, 18, { col: C.stoneDark });
  K.stage(1); K.cyl('stone', 0, 0.3, 0, 3.8, 3.8, 4.2, 18, { col: C.stone, cap: false }); K.push(0, 0.3, 3.82, 0); doorAt(K, 0, 0, 1.1, 2.2, {}); K.pop();
  K.cyl('stone', 0, 4.5, 0, 4.1, 4.1, 0.25, 18, { col: C.stoneWarm });
  K.stage(2); K.dome('metal', 0, 4.7, 0, 3.7, 20, 8, { col: [0.92, 0.93, 0.95] });
  K.box('metal', 0, 6.2, 1.2, 0.9, 2.2, 3.3, { col: [0.2, 0.22, 0.25], ry: 0 });
  K.beam('metal', 0, 6.1, 0, 0, 8.3, 2.6, 0.5, { seg: 10, col: [0.85, 0.85, 0.82] });
  K.stage(3); K.collider(0, 0, 8, 8, 0, 8); K.spot(0, 5, 'sky');
}
export function tourGuet(K, o) {
  K.stage(0); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam('log', x * 1.8, -0.6, z * 1.8, x * 1.2, 9.5, z * 1.2, 0.24, { seg: 7, col: C.log });
  K.stage(1); for (const y of [2.5, 5.5]) { const s = 1.8 - (y / 9.5) * 0.6; for (const [a, b] of [[[-s, -s], [s, s]], [[s, -s], [-s, s]]]) { K.beam('wood', a[0], y, a[1], b[0], y + 2.6, a[1], 0.1, { col: C.woodGrey }); K.beam('wood', a[0], y, b[1], a[0], y + 2.6, a[1], 0.1, { col: C.woodGrey }); } }
  K.box('wood', 0, 9.2, 0, 3.4, 0.16, 3.4, { col: C.wood }); for (const [a, b, c, d] of [[-1.6, 1.6, 1.6, 1.6], [-1.6, -1.6, 1.6, -1.6], [-1.6, -1.6, -1.6, 1.6], [1.6, -1.6, 1.6, 1.6]]) railing(K, a, b, c, d, 9.35, 1);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam('wood', x * 1.55, 9.35, z * 1.55, x * 1.55, 11.6, z * 1.55, 0.12, { col: C.woodGrey });
  K.stage(2); K.hip('roof', 0, 11.6, 0, 3.6, 3.6, 1.6, { col: C.shingle, over: 0.4 });
  K.stage(3); for (let r = 0; r < 28; r++) K.beam('wood', 2.15 - r * 0.012, r * 0.33, -0.3, 2.15 - r * 0.012, r * 0.33, 0.3, 0.05, { col: C.woodGrey }); for (const s of [-0.3, 0.3]) K.beam('wood', 2.25, -0.2, s, 1.8, 9.3, s, 0.08, { col: C.woodGrey });
  K.box('metal', 0, 10.2, 1.5, 0.3, 0.35, 0.3, { col: C.dark }); K.box('emit', 0, 10.24, 1.5, 0.22, 0.27, 0.22, { col: C.lampWarm, glow: 1.2 }); K.light(0, 10.4, 1.5, 'warm', 1.5);
  K.collider(0, 0, 3.2, 3.2, 0, 0.8); K.spot(2.6, 0, 'watch');
}
export function refuge(K, o) {
  house(K, { w: 6, d: 4.6, h: 2.3, wall: 'stone', wallCol: C.stoneWarm, roofK: 'roof', roofCol: C.slate, rh: 1.6, chimney: 1, depth: o.depth, shutters: C.woodRed, over: 0.3, winW: 0.7, winH: 0.8, woodpile: true });
}
export function antenne(K, o) {
  const H = 42, depth = Math.max(0.3, o.depth || 0.3);
  K.stage(0); K.box('plain', 0, -depth, 0, 5, depth + 0.4, 5, { col: C.concrete });
  K.stage(1);
  const leg = (h) => 2.1 * (1 - h / H * 0.85);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, b = (i + 1) / 3 * TAU; K.beam('metal', Math.cos(a) * leg(0), 0.4, Math.sin(a) * leg(0), Math.cos(a) * leg(H), H, Math.sin(a) * leg(H), 0.16, { seg: 6, col: [0.85, 0.85, 0.86] });
    for (let h = 0.4; h < H - 2; h += 2.6) { const h2 = h + 2.6; K.beam('metal', Math.cos(a) * leg(h), h, Math.sin(a) * leg(h), Math.cos(b) * leg(h2), h2, Math.sin(b) * leg(h2), 0.06, { seg: 4, col: (Math.floor(h / 6) % 2) ? [0.85, 0.2, 0.15] : [0.92, 0.92, 0.92] }); K.beam('metal', Math.cos(a) * leg(h), h, Math.sin(a) * leg(h), Math.cos(b) * leg(h), h, Math.sin(b) * leg(h), 0.06, { seg: 4, col: [0.8, 0.8, 0.8] }); } }
  K.stage(2); for (const h of [14, 27]) for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; K.box('metal', Math.cos(a) * 0.9, h, Math.sin(a) * 0.9, 0.7, 1.3, 0.25, { col: [0.9, 0.9, 0.9], ry: -a }); }
  K.cyl('metal', 0, H, 0, 0.08, 0.04, 6, 6, { col: [0.8, 0.8, 0.8] });
  for (const h of [H + 5.8, 28, 14]) { K.dome('emit', 0, h, 0, 0.18, 6, 3, { col: C.beacon, glow: 1.6 }); K.light(0, h, 0, 'beacon', 1); }
  K.stage(3); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 1; K.beam('metal', 0, 30, 0, Math.cos(a) * 18, -0.5, Math.sin(a) * 18, 0.03, { seg: 4, col: [0.3, 0.3, 0.32] }); K.box('plain', Math.cos(a) * 18, -0.4, Math.sin(a) * 18, 0.8, 0.6, 0.8, { col: C.concrete }); }
  K.box('metal', 4.5, 0, 0, 3, 2.6, 2.2, { col: [0.75, 0.78, 0.74] }); K.push(4.5, 0, 1.1, 0); doorAt(K, 0, 0, 0.9, 2, { lampCol: C.lampCold }); K.pop();
  K.collider(0, 0, 5, 5, 0, H); K.collider(4.5, 0, 3, 2.2, 0, 2.6);
  return { power: 0 };
}
export function mine(K, o) {
  const R = K.R, depth = Math.max(0.4, o.depth || 0.6);
  K.stage(0); K.box('stone', 0, -depth, -2, 7, depth + 3.4, 3.6, { col: C.stoneDark });
  K.dome('road', 6, -0.5, 4, 3.6, 12, 4, { col: [0.55, 0.52, 0.5], sy: 0.6 });
  K.stage(1);
  K.box('plain', 0, 0, -0.15, 2.6, 2.8, 0.3, { col: C.dark, top: false });
  for (const s of [-1, 1]) K.beam('log', s * 1.5, 0, 0.1, s * 1.4, 3.1, 0.1, 0.32, { seg: 7, col: C.log });
  K.beam('log', -2, 3.1, 0.1, 2, 3.1, 0.1, 0.34, { seg: 7, col: C.log });
  for (const s of [-1, 1]) K.beam('wood', s * 1.5, 0, 0.5, s * 2.6, 3, -0.2, 0.15, { col: C.woodGrey });
  K.stage(2); K.slab('wood', 0, 3.3, 0.5, 4.4, 1.6, 0.12, -0.3, { col: C.woodGrey });
  K.stage(3);
  for (const s of [-0.45, 0.45]) K.beam('rail', s, 0.05, 0, s, 0.05, 9, 0.08, { col: [0.5, 0.48, 0.46] });
  for (let i = 0; i < 12; i++) K.box('wood', 0, -0.02, 0.4 + i * 0.75, 1.3, 0.08, 0.2, { col: C.woodDark });
  K.box('metal', 0, 0.2, 5, 1.1, 0.75, 1.6, { col: C.rust }); for (const s of [-0.45, 0.45]) for (const z of [4.5, 5.5]) K.cyl('metal', s * 1.15, 0.2, z, 0.18, 0.18, 0.06, 8, { col: C.dark });
  K.dome('stone', 0, 0.95, 5, 0.5, 8, 3, { col: [0.55, 0.42, 0.36] });
  lamp(K, 2.2, 0, 1.2, 'oil'); crate(K, -2.4, 0, 1.4, 0.7); crate(K, -2.5, 0.7, 1.2, 0.55, 0.5);
  K.collider(0, -2, 7, 3.6, 0, 3.6); K.spot(1.5, 2.5, 'work');
}
export function bouees(K, o) {
  const R = K.R;
  for (let i = 0; i < 9; i++) {
    K.stage(i < 4 ? 0 : 1);
    const x = (i - 4) * 9, z = Math.sin(i * 1.3) * 3;
    K.cyl('metal', x, -0.4, z, 0.35, 0.42, 0.7, 10, { col: i % 2 ? C.red : C.yellow }); K.cyl('metal', x, 0.3, z, 0.08, 0.05, 1, 6, { col: C.dark });
    K.dome('emit', x, 1.3, z, 0.1, 6, 3, { col: i % 2 ? C.beacon : C.lampWarm, glow: 1.2 });
  }
  K.light(0, 1.3, 0, 'beacon', 1);
}
export function cairn(K, o) {
  const R = K.R;
  K.stage(0); for (let i = 0; i < 9; i++) K.box('stone', (R() - 0.5) * 0.4, i * 0.24, (R() - 0.5) * 0.4, 0.7 - i * 0.06, 0.26, 0.6 - i * 0.05, { col: jit(R, C.stone), ry: R() * 3 });
  K.stage(1); K.box('wood', 2, 0, 0.5, 1.7, 0.45, 0.42, { col: C.woodGrey }); K.box('wood', 2, 0.45, 0.65, 1.7, 0.4, 0.06, { col: C.woodGrey });
  K.stage(3); K.cyl('glass', 0.25, 2.2, 0, 0.06, 0.04, 0.3, 8, { col: [0.4, 0.6, 0.45] });
}
// ------------------------------------------------------------------ la côte
export function ponton(K, o) {
  const L = o.len || 40, R = K.R;
  // le repère : +z vers le large, y = niveau du tablier
  const deck = 1.3;
  for (let s = 0; s * 3 <= L; s++) {
    K.stage(Math.min(3, Math.floor(s * 3 / L * 3)));
    const z = s * 3;
    for (const x of [-1.25, 1.25]) K.cyl('log', x, -o.seaDepth - 4, z, 0.18, 0.16, o.seaDepth + 4 + deck + 0.1, 7, { col: [0.45, 0.4, 0.34] });
    K.box('wood', 0, deck - 0.3, z, 2.8, 0.2, 0.22, { col: C.woodDark });
    for (let k = 0; k < 10; k++) K.box('wood', 0, deck - 0.1, z - 1.35 + k * 0.3, 2.9, 0.1, 0.26, { col: jit(R, C.woodGrey, 0.1) });
    if (s % 3 === 1) K.cyl('log', 1.35, deck, z, 0.12, 0.1, 0.5, 7, { col: C.woodDark });
  }
  K.floor(0, L / 2, 2.9, L + 3, deck);
  K.stage(3);
  for (const x of [-1.5, 1.5]) { K.beam('wood', x, deck - 0.1, L + 1.4, x, deck + 1.2, L + 1.4, 0.14, { col: C.woodDark }); }
  lamp(K, -1.5, deck, L + 1.2, 'oil'); lamp(K, -1.5, deck, L * 0.5, 'oil');
  for (let r = 0; r < 6; r++) K.beam('metal', 1.45, deck - 0.3 - r * 0.35, L + 1.4, 1.45, deck - 0.3 - r * 0.35, L + 0.9, 0.04, { seg: 6, col: C.metal });
  barrel(K, -0.9, deck, 2.5, 0.85); crate(K, 0.8, deck, 3, 0.6);
  K.spot(0, L - 1, 'dock'); K.spot(0, 2, 'pier');
  return { dock: K.world(2.8, 0, L - 3) };
}
export function cabanePecheur(K, o) {
  house(K, { w: 4.8, d: 4, h: 2.4, wall: 'wood', wallCol: jit(K.R, C.woodBlue, 0.12), stilts: 0.9, roofK: 'roof', roofCol: C.slate, rh: 1.6, depth: o.depth, shutters: C.white, frame: C.white });
  K.stage(3);
  for (let i = 0; i < 3; i++) K.box('fabric', -2.6, 1.6 + i * 0.1, -1 + i * 0.7, 0.05, 1.4, 0.6, { col: [0.35, 0.4, 0.38] });
  for (let i = 0; i < 3; i++) K.cyl('wood', 3.1, 0, -1 + i * 0.8, 0.3, 0.3, 0.45, 8, { col: C.woodDark });
}
export function sechoir(K, o) {
  const R = K.R;
  K.stage(0); for (let i = 0; i < 5; i++) K.beam('wood', -6 + i * 3, -0.3, 0, -6 + i * 3, 2.6, 0, 0.14, { col: C.woodGrey });
  K.stage(1); K.beam('wood', -6, 2.5, 0, 6, 2.5, 0, 0.08, { col: C.woodGrey });
  for (let i = 0; i < 4; i++) K.quad('fabric', [-6 + i * 3, 0.4, 0.02], [-3 + i * 3, 0.4, 0.02], [-3 + i * 3, 2.5, 0], [-6 + i * 3, 2.5, 0], { col: jit(R, [0.32, 0.38, 0.36]) });
  K.stage(3); for (let i = 0; i < 2; i++) for (let k = 0; k < 10; k++) K.box('fabric', -5 + k * 1.1, 1.5 + i * 0.5, 2.5, 0.12, 0.4, 0.05, { col: [0.75, 0.72, 0.65] });
  for (const x of [-5.5, 5.5]) K.beam('wood', x, 0, 2.5, x, 2.2, 2.5, 0.1, { col: C.woodGrey }); K.beam('wood', -5.5, 2.05, 2.5, 5.5, 2.05, 2.5, 0.05, { col: C.woodGrey });
  K.spot(0, 1.5, 'work');
}
export function chantier(K, o) {
  const R = K.R;
  K.stage(0);                                                  // cale de lancement vers le large (+z)
  for (const s of [-1, 1]) K.beam('wood', s * 1.6, 0.4, -6, s * 1.6, -1.6, 10, 0.3, { col: C.woodDark });
  for (let i = 0; i < 9; i++) { const z = -6 + i * 2, y = 0.4 - i * 0.25; K.box('wood', 0, y - 0.15, z, 4, 0.18, 0.3, { col: C.woodDark }); }
  K.stage(1);                                                  // coque en membrures
  const hull = (t) => Math.sin(Math.PI * t) ** 0.6;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, z = -4 + t * 11, hw = 2 * hull(Math.min(1, t * 1.15)) + 0.1, y0 = 1.2 - t * 0.6;
    for (const s of [-1, 1]) { K.beam('wood', 0, y0, z, s * hw * 0.8, y0 + 0.6, z, 0.12, { col: C.wood }); K.beam('wood', s * hw * 0.8, y0 + 0.6, z, s * hw, y0 + 2.2, z, 0.12, { col: C.wood }); }
  }
  K.beam('log', 0, 1.2, -4.6, 0, 0.6, 7.6, 0.3, { seg: 7, col: C.wood }); K.beam('log', 0, 0.6, 7.6, 0, 3.6, 8.2, 0.28, { seg: 7, col: C.wood });
  K.stage(2);
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([s * (2 * hull(Math.min(1, t * 1.15)) + 0.1) * (0.8 + 0.2 * k / 3), 1.2 - t * 0.6 + 0.6 + k * 0.5, -4 + t * 11]); } for (let i = 0; i < pts.length - 1; i++) K.beam('wood', ...pts[i], ...pts[i + 1], 0.14, { col: jit(R, C.wood, 0.05) }); }
  K.stage(3); woodpile(K, -5, 0, 0, 4); woodpile(K, -5, 0, 3, 4); crate(K, 4.5, 0, -2, 0.7); barrel(K, 4.4, 0, -0.8);
  for (const z of [-3, 2, 6]) for (const s of [-1, 1]) K.beam('wood', s * 3.2, -0.5, z, s * 2.3, 2.5, z, 0.1, { col: C.woodGrey });
  K.collider(0, 1.5, 4.5, 12, 0, 3); K.spot(3.2, 1, 'work');
}
export function salines(K, o) {
  const R = K.R;
  K.stage(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const x = -6 + i * 4, z = -4 + j * 4;
    for (const s of [-1, 1]) { K.box('plain', x, -0.2, z + s * 1.8, 4, 0.35, 0.3, { col: [0.62, 0.52, 0.42] }); K.box('plain', x + s * 1.85, -0.2, z, 0.3, 0.35, 3.6, { col: [0.62, 0.52, 0.42] }); }
    const salt = (i + j) % 3;
    K.box(salt ? 'glass' : 'plain', x, -0.2, z, 3.5, salt ? 0.2 : 0.22, 3.4, { col: salt ? [0.55, 0.72, 0.78] : [0.97, 0.97, 0.95] });
  }
  K.stage(2); for (let i = 0; i < 4; i++) K.cyl('plain', 9 + (i % 2) * 1.6, -0.1, -3 + i * 2, 0.9, 0.05, 1.1, 12, { col: C.salt });
  K.stage(3); K.box('wood', 9.5, 0, 4, 1.2, 0.45, 0.6, { col: C.woodDark }); K.beam('wood', 9.5, 0.3, 4.3, 9.5, 0.6, 5.4, 0.06, { col: C.woodGrey }); K.cyl('wood', 9.5, 0, 3.4, 0.25, 0.25, 0.08, 8, { col: C.woodDark });
  K.beam('wood', -8.5, 0, 5, -7, 1.5, 6.5, 0.05, { col: C.woodGrey }); K.box('wood', -7, 1.45, 6.5, 0.7, 0.06, 0.1, { col: C.woodGrey, ry: 0.78 });
  K.spot(0, 7, 'work');
}
export function phare(K, o) {
  const depth = Math.max(0.5, o.depth || 0.8), H = 21;
  K.stage(0); K.cyl('stone', 0, -depth, 0, 3.6, 3.4, depth + 1.2, 18, { col: C.stoneDark });
  K.stage(1);
  const bands = 6;
  for (let i = 0; i < bands; i++) { const y0 = 1.2 + i * (H / bands), r0 = 2.7 - i * 0.18, r1 = 2.7 - (i + 1) * 0.18; K.cyl('plain', 0, y0, 0, r0, r1, H / bands, 18, { col: i % 2 ? C.red : C.white, cap: false }); }
  for (let i = 0; i < 4; i++) { const a = 1.2 + i * 1.7, y = 4 + i * 4.2, r = 2.62 - (y / H) * 1.05; K.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.PI / 2 - a); windowAt(K, 0, 0, 0.5, 0.8, { frame: C.dark, lit: 0.8 }); K.pop(); }
  K.push(0, 1.2, 2.72, 0); doorAt(K, 0, 0, 1, 2.1, { col: C.green }); K.pop();
  K.stage(2);
  K.cyl('stone', 0, H + 1.2, 0, 2.2, 2.2, 0.3, 18, { col: C.stoneDark });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; K.beam('metal', Math.cos(a) * 2.1, H + 1.5, Math.sin(a) * 2.1, Math.cos(a) * 2.1, H + 2.5, Math.sin(a) * 2.1, 0.05, { seg: 4, col: C.dark }); }
  K.cyl('metal', 0, H + 2.45, 0, 2.15, 2.15, 0.06, 18, { col: C.dark, cap: false });
  K.cyl('metal', 0, H + 1.5, 0, 1.3, 1.3, 0.6, 12, { col: C.red, cap: false });
  K.cyl('glass', 0, H + 2.1, 0, 1.25, 1.25, 1.8, 12, { col: [0.75, 0.85, 0.9], glow: 0.2, cap: false });
  K.cyl('emit', 0, H + 2.4, 0, 0.4, 0.4, 1.1, 10, { col: [1, 0.9, 0.7], glow: 2.2 });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; K.beam('metal', Math.cos(a) * 1.27, H + 2.1, Math.sin(a) * 1.27, Math.cos(a) * 1.27, H + 3.9, Math.sin(a) * 1.27, 0.05, { seg: 4, col: C.dark }); }
  K.dome('metal', 0, H + 3.9, 0, 1.45, 14, 5, { col: C.red, sy: 0.7 }); K.cyl('metal', 0, H + 4.9, 0, 0.12, 0.05, 0.8, 6, { col: C.dark });
  K.anim.push({ type: 'beam', pos: K.world(0, H + 2.95, 0), yaw: 0, speed: 0.5 });
  K.light(0, H + 2.9, 0, 'phare', 4);
  K.stage(3);
  K.push(6.5, 0, -1, -0.3); house(K, { w: 6, d: 4.4, h: 2.5, wall: 'plaster', wallCol: C.white, roofK: 'roof', roofCol: C.slate, rh: 1.6, chimney: 1, depth: o.depth, shutters: C.green, plinth: 0.3 }); K.pop();
  K.collider(0, 0, 5.4, 5.4, 0, H + 5);
  return { beacon: true };
}
export function comptoir(K, o) {
  const R = K.R;
  house(K, { w: 9, d: 6, h: 3.2, wall: 'wood', wallCol: jit(R, C.woodGrey), stilts: 1.6, roofK: 'metal', roofCol: C.rust, rh: 2, depth: o.depth, shutters: C.teal, door: 'front', noLadder: true, winW: 1.2 });
  K.stage(3);
  K.box('wood', 0, 1.48, 4.7, 9.4, 0.12, 3.2, { col: C.woodGrey }); K.floor(0, 4.7, 9.4, 3.2, 1.6);
  for (const x of [-4.4, 4.4]) for (const z of [3.4, 6.2]) K.cyl('log', x, -1.5, z, 0.13, 0.12, 3.1, 6, { col: C.log });
  railing(K, -4.6, 6.3, -1, 6.3, 1.6, 1); railing(K, 1, 6.3, 4.6, 6.3, 1.6, 1);
  for (let i = 0; i < 3; i++) { K.box('wood', 0, 1.6 - (i + 1) * 0.4, 6.6 + i * 0.4, 1.6, 0.08, 0.38, { col: C.woodGrey }); }
  for (let i = 0; i < 4; i++) crate(K, -3.6 + i * 0.75, 1.6, 4, 0.6, R()); barrel(K, 3.4, 1.6, 4.2); barrel(K, 3.9, 1.6, 3.6, 0.9);
  K.beam('wood', 4.4, 1.6, 6.2, 4.4, 8.5, 6.2, 0.12, { col: C.woodGrey }); K.box('fabric', 5.2, 7.4, 6.2, 1.6, 1, 0.04, { col: [0.2, 0.45, 0.75] });
  lamp(K, -4.3, 1.6, 6, 'oil');
  K.spot(0, 5, 'trade');
}
export function huttesIles(K, o) { roundHut(K, { r: 2.2 + K.R() * 0.6, h: 1.9, stilts: 1.2, depth: o.depth, roofK: 'thatch', wallK: 'wood', wallCol: [0.85, 0.75, 0.55] }); }
