// WILDERNESS — constructions de l'âge industriel et des futurs (métropole, cité des flots, arche verte, port-monde,
// canopée, grande cité, nomades des récifs, sanctuaire, au-delà de l'horizon).
import { C, house, windowAt, doorAt, lamp, railing, crate, barrel, tree, fence, woodpile } from './modules.js';

const TAU = Math.PI * 2;
const pick = (R, a) => a[Math.floor(R() * a.length) % a.length];
const jit = (R, c, k = 0.08) => { const f = 1 - k + R() * k * 2; return [c[0] * f, c[1] * f, c[2] * f]; };

// ------------------------------------------------------------------ âge industriel
export function scierie(K, o) {
  const R = K.R;
  house(K, { w: 12, d: 7, h: 4, wall: 'wood', wallCol: jit(R, C.woodRed, 0.1), roofK: 'metal', roofCol: C.rust, rh: 2.6, depth: o.depth, door: 'front', winW: 1.4, winH: 1.4, frame: C.white, gutter: true });
  K.stage(3);
  K.box('wood', 0, 0, 6, 8, 0.6, 1.6, { col: C.woodDark });
  K.cyl('metal', 0, 0.6, 6, 0.9, 0.9, 0.04, 24, { col: [0.75, 0.76, 0.78], ry: 0 });
  for (let i = 0; i < 3; i++) woodpile(K, -7.5, 0, -2 + i * 2.2, 5);
  for (let i = 0; i < 6; i++) K.box('wood', 7.5, i * 0.12, 0, 4, 0.1, 1.2, { col: C.wood, ry: 0.02 * i });
  lamp(K, 6.5, 0, 5, 'street');
  return { power: -1 };
}
export function usine(K, o) {
  const R = K.R, w = 20, d = 12, H = 6, depth = Math.max(0.3, o.depth || 0.5);
  K.stage(0); K.box('plain', 0, -depth, 0, w + 0.6, depth + 0.4, d + 0.6, { col: C.concrete });
  K.stage(1); K.box('brick', 0, 0.4, 0, w, H, d, { col: C.brick, top: false });
  for (const [L, fx, fz, ry, n] of [[w, 0, d / 2, 0, 6], [w, 0, -d / 2, Math.PI, 6], [d, w / 2, 0, Math.PI / 2, 3], [d, -w / 2, 0, -Math.PI / 2, 3]]) {
    K.push(fx, 0.4, fz, ry);
    for (let i = 0; i < n; i++) { const x = -L / 2 + L * (i + 0.5) / n; if (ry === 0 && i === Math.floor(n / 2)) continue; windowAt(K, x, 1.2, 2, 3.6, { frame: [0.25, 0.3, 0.32], modern: false, lit: R() < 0.8 ? 1 : 0 }); K.box('brick', x, 4.9, 0.06, 2.6, 0.3, 0.12, { col: [0.8, 0.6, 0.5] }); }
    if (ry === 0) { K.box('metal', 0, 0, 0.05, 3.6, 4, 0.1, { col: C.teal, vert: true }); K.box('emit', 0, 4.3, 0.12, 3, 0.4, 0.06, { col: C.lampCold, glow: 0.6 }); }
    K.pop();
  }
  K.stage(2);                                                  // toit en sheds vitrés
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + 2 + i * 4;
    K.quad('metal', [x - 2, H + 0.4, -d / 2], [x - 2, H + 0.4, d / 2], [x + 1.6, H + 2.6, d / 2], [x + 1.6, H + 2.6, -d / 2], { col: C.metal });
    K.quad('glass', [x + 1.6, H + 0.4, -d / 2], [x + 1.6, H + 2.6, -d / 2], [x + 1.6, H + 2.6, d / 2], [x + 1.6, H + 0.4, d / 2], { col: C.glass, glow: 0.4 });
    K.tri('brick', [x - 2, H + 0.4, d / 2], [x + 1.6, H + 0.4, d / 2], [x + 1.6, H + 2.6, d / 2], { col: C.brick });
    K.tri('brick', [x + 1.6, H + 0.4, -d / 2], [x - 2, H + 0.4, -d / 2], [x + 1.6, H + 2.6, -d / 2], { col: C.brick });
  }
  K.box('plain', 0, H + 0.3, 0, w + 0.3, 0.12, d + 0.3, { col: C.concrete, top: false });
  K.cyl('brick', w / 2 + 2.5, 0, -d / 2 + 2, 1.5, 0.9, 24, 14, { col: C.brick }); K.cyl('brick', w / 2 + 2.5, 22.5, -d / 2 + 2, 1.1, 1.1, 0.6, 14, { col: [0.55, 0.4, 0.35] });
  K.chimney(w / 2 + 2.5, 24.5, -d / 2 + 2);
  K.stage(3); for (let i = 0; i < 3; i++) K.cyl('metal', -w / 2 - 2.2, 0, -4 + i * 3.2, 1.2, 1.2, 4.5, 14, { col: [0.85, 0.86, 0.84] });
  for (let i = 0; i < 6; i++) crate(K, 4 + (i % 3) * 0.9, 0.4, d / 2 + 1.5 + Math.floor(i / 3) * 0.9, 0.8);
  lamp(K, -6, 0, d / 2 + 2.5, 'street'); lamp(K, 6, 0, d / 2 + 2.5, 'street');
  K.collider(0, 0, w, d, 0, H + 2.6); K.collider(w / 2 + 2.5, -d / 2 + 2, 3, 3, 0, 24);
  K.spot(0, d / 2 + 3, 'work');
  return { power: -2 };
}
export function entrepot(K, o) {
  const R = K.R;
  house(K, { w: 14, d: 9, h: 5.5, wall: 'metal', wallCol: pick(R, [[0.72, 0.75, 0.78], [0.55, 0.62, 0.58], [0.75, 0.6, 0.5]]), roofK: 'metal', roofCol: C.metal, rh: 1.8, depth: o.depth, door: 'front', winW: 1.5, winH: 0.7, blind: ['left', 'right'], gutter: true });
  K.stage(3); K.box('metal', 3.5, 0.42, 4.52, 3.8, 4.2, 0.08, { col: C.yellow, vert: true }); K.box('plain', 3.5, -0.2, 5.4, 4, 0.62, 1.8, { col: C.concrete });
  for (let i = 0; i < 4; i++) crate(K, -5 + i * 1, 0, 6, 0.9, R() * 0.3);
}
export function barrage(K, o) {
  // repère : x le long de la crête, +z vers l'aval ; base y = fond de la rivière
  const L = o.span || 60, H = o.H || 16, R = K.R;
  K.stage(0); K.box('plain', 0, -3, 0, L + 10, 3.4, 14, { col: C.concrete });
  K.stage(1);
  const n = Math.ceil(L / 5);
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + 0.5) * L / n;
    K.quad('plain', [x - L / n / 2, 0, 5], [x + L / n / 2, 0, 5], [x + L / n / 2, H, 1.2], [x - L / n / 2, H, 1.2], { col: jit(R, C.concrete, 0.04) });
    K.quad('plain', [x + L / n / 2, 0, -3], [x - L / n / 2, 0, -3], [x - L / n / 2, H, -1.2], [x + L / n / 2, H, -1.2], { col: jit(R, C.concrete, 0.04) });
    K.box('plain', x, 0, 4.6, 0.5, H * 0.92, 0.6, { col: [0.82, 0.81, 0.78] });
  }
  K.quad('plain', [L / 2, 0, 5], [L / 2, 0, -3], [L / 2, H, -1.2], [L / 2, H, 1.2], { col: C.concrete });
  K.quad('plain', [-L / 2, 0, -3], [-L / 2, 0, 5], [-L / 2, H, 1.2], [-L / 2, H, -1.2], { col: C.concrete });
  K.box('plain', 0, H, 0, L + 2, 0.6, 3.2, { col: [0.86, 0.85, 0.82] });
  railing(K, -L / 2, 1.5, L / 2, 1.5, H + 0.6, 1.05, [0.2, 0.3, 0.35], 'metal'); railing(K, -L / 2, -1.5, L / 2, -1.5, H + 0.6, 1.05, [0.2, 0.3, 0.35], 'metal');
  K.floor(0, 0, L + 2, 3, H + 0.6);
  for (let i = 0; i < 5; i++) lamp(K, -L / 2 + 4 + i * (L - 8) / 4, H + 0.6, -1.4, 'street', 3.2);
  K.stage(2);                                                  // déversoir et usine électrique au pied
  K.box('plain', 0, 0, 9, 14, 6, 7, { col: [0.85, 0.83, 0.8] }); K.box('plain', 0, 6, 9, 14.4, 0.4, 7.4, { col: C.concrete });
  K.push(0, 0, 12.52, 0); for (let i = 0; i < 4; i++) windowAt(K, -5.2 + i * 3.5, 1.5, 2, 3.4, { modern: true, frame: [0.25, 0.3, 0.32], lit: 1 }); K.pop();
  K.box('emit', 0, 5.2, 12.55, 6, 0.5, 0.05, { col: C.neon, glow: 0.8 });
  K.stage(3); for (let i = 0; i < 3; i++) K.box('metal', -4 + i * 4, 6.4, 9, 1.6, 2, 1.6, { col: [0.7, 0.72, 0.74] });
  K.anim.push({ type: 'spill', pos: K.world(0, 0, 0), yaw: 0, L: Math.min(L * 0.4, 18), H });
  K.collider(0, 0, L + 2, 8, -3, H + 0.6); K.collider(0, 9, 14, 7, 0, 6.4);
  K.spot(0, 13.5, 'work');
  return { power: 12 };
}
export function eolienne(K, o) {
  const H = 38, depth = Math.max(0.4, o.depth || 0.5);
  K.stage(0); K.cyl('plain', 0, -depth, 0, 3, 3, depth + 0.4, 16, { col: C.concrete });
  K.stage(1); K.cyl('plain', 0, 0.4, 0, 1.25, 0.65, H, 16, { col: C.white, cap: false });
  K.box('plain', 0, 0.4, 1.2, 1, 2.1, 0.12, { col: [0.6, 0.62, 0.65] });
  K.stage(2); K.push(0, H + 0.4, 0, 0); K.box('plain', 0, 0, -0.8, 1.5, 1.6, 4.4, { col: C.white }); K.dome('plain', 0, 0.8, -3, 0.8, 10, 4, { col: C.white, sy: 1, ry: 0 }); K.pop();
  K.dome('emit', 0, H + 2.1, -1.5, 0.12, 6, 3, { col: C.beacon, glow: 1.6 }); K.light(0, H + 2.1, -1.5, 'beacon', 1);
  K.anim.push({ type: 'rotorZ', pos: K.world(0, H + 1.2, 1.55), yaw: 0, speed: 1.6, phase: K.R() * TAU, build(P) {
    P.dome('plain', 0, 0, 0, 0.75, 12, 5, { col: C.white, sy: 1.6, ry: 0 });
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU + Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      const chord = (t) => 1.1 * (1 - t) ** 0.8 + 0.18;
      for (let k = 0; k < 8; k++) {
        const t0 = k / 8, t1 = (k + 1) / 8, r0 = 0.6 + t0 * 16, r1 = 0.6 + t1 * 16, c0 = chord(t0), c1 = chord(t1);
        P.quad('plain', [ca * r0 - px * c0 * 0.3, sa * r0 - py * c0 * 0.3, 0.05], [ca * r1 - px * c1 * 0.3, sa * r1 - py * c1 * 0.3, 0.05], [ca * r1 + px * c1 * 0.7, sa * r1 + py * c1 * 0.7, 0.2], [ca * r0 + px * c0 * 0.7, sa * r0 + py * c0 * 0.7, 0.2], { col: C.white });
        P.quad('plain', [ca * r0 + px * c0 * 0.7, sa * r0 + py * c0 * 0.7, 0.18], [ca * r1 + px * c1 * 0.7, sa * r1 + py * c1 * 0.7, 0.18], [ca * r1 - px * c1 * 0.3, sa * r1 - py * c1 * 0.3, 0.03], [ca * r0 - px * c0 * 0.3, sa * r0 - py * c0 * 0.3, 0.03], { col: [0.85, 0.86, 0.88] });
      }
    }
  } });
  K.collider(0, 0, 2.6, 2.6, 0, H);
  return { power: 6 };
}
export function champSolaire(K, o) {
  const R = K.R;
  for (let r = 0; r < 4; r++) {
    K.stage(Math.min(3, r));
    for (let i = 0; i < 6; i++) {
      const x = -9 + i * 3.6, z = -6 + r * 4;
      for (const s of [-1, 1]) K.beam('metal', x + s * 1.2, -0.3, z, x + s * 1.2, 1.1, z, 0.08, { col: [0.7, 0.72, 0.75] });
      K.slab('solar', x, 1.05, z, 3.4, 2, 0.06, 0.55, { col: [1, 1, 1], under: 'metal', underCol: [0.7, 0.72, 0.75] });
    }
  }
  K.stage(3); K.box('metal', 12, 0, 0, 2.4, 2.2, 1.6, { col: [0.85, 0.86, 0.84] }); K.box('emit', 12, 1.8, 0.82, 0.6, 0.15, 0.04, { col: [0.3, 1, 0.5], glow: 1 });
  return { power: 5 };
}
// ------------------------------------------------------------------ la métropole des vallées
export function tour(K, o) {
  const R = K.R, fl = 8 + Math.floor(R() * 9), H = 3.6, w = 14 + R() * 4, d = 12 + R() * 3, depth = Math.max(0.4, o.depth || 0.5);
  K.stage(0); K.box('plain', 0, -depth, 0, w + 6, depth + 0.5, d + 6, { col: [0.82, 0.8, 0.76], topK: 'road', topCol: [0.92, 0.9, 0.85] });
  let cw = w, cd = d, y = 0.5;
  for (let f = 0; f < fl; f++) {
    K.stage(f < fl / 2 ? 1 : 2);
    if (f > 0 && f % 5 === 0) {                               // retrait : terrasse plantée
      K.box('leaf', 0, y, 0, cw + 0.2, 0.5, cd + 0.2, { col: [0.75, 0.95, 0.7] });
      for (let k = 0; k < 6; k++) K.dome('leaf', (R() - 0.5) * cw, y + 0.5, (R() > 0.5 ? 1 : -1) * (cd / 2 - 0.6), 0.9 + R() * 0.6, 8, 4, { col: jit(R, [0.7, 0.9, 0.62], 0.12) });
      cw -= 3; cd -= 2.4;
    }
    K.box('glass', 0, y, 0, cw - 0.4, H, cd - 0.4, { col: jit(R, [0.55, 0.68, 0.76], 0.04), glow: R() < 0.7 ? 0.5 + R() * 0.6 : 0.05, top: false });
    K.box('plain', 0, y + H - 0.35, 0, cw, 0.35, cd, { col: [0.95, 0.94, 0.9] });
    for (const [L, fx, fz, ry] of [[cw, 0, cd / 2, 0], [cw, 0, -cd / 2, Math.PI], [cd, cw / 2, 0, Math.PI / 2], [cd, -cw / 2, 0, -Math.PI / 2]]) {
      K.push(fx, y, fz, ry); const n = Math.floor(L / 1.4);
      for (let i = 0; i <= n; i++) K.box('wood', -L / 2 + L * i / n, 0, 0.1, 0.16, H - 0.35, 0.36, { col: [0.86, 0.68, 0.48] });
      if (f % 3 === 1) for (let i = 0; i < 3; i++) K.box('leaf', -L / 2 + L * (i + 0.5) / 3, -0.1, 0.55, L / 4, 0.35, 0.5, { col: [0.7, 0.92, 0.6] });
      K.pop();
    }
    y += H;
  }
  K.stage(3);
  K.box('plain', 0, y, 0, cw, 0.6, cd, { col: [0.9, 0.9, 0.88] });
  for (let i = 0; i < 4; i++) tree(K, (R() - 0.5) * (cw - 4), y + 0.6, (R() - 0.5) * (cd - 4), 0.7, R);
  K.slab('solar', -cw / 4, y + 1.2, cd / 4, cw / 2 - 1, cd / 2 - 1, 0.08, 0.3, { col: [1, 1, 1], under: 'metal' });
  K.cyl('metal', cw / 4, y + 0.6, -cd / 4, 0.12, 0.06, 7, 6, { col: C.metal }); K.dome('emit', cw / 4, y + 7.6, -cd / 4, 0.2, 6, 3, { col: C.beacon, glow: 1.6 });
  K.light(cw / 4, y + 7.6, -cd / 4, 'beacon', 1.2);
  K.push(0, 0.5, d / 2 - 0.15, 0); K.box('emit', 0, 3.9, 0.1, w * 0.5, 0.45, 0.06, { col: C.neon, glow: 1 }); doorAt(K, 0, 0, 3, 2.8, { col: [0.3, 0.38, 0.42], lamp: false }); K.pop();
  for (let i = 0; i < 6; i++) lamp(K, -w / 2 - 2 + i * (w + 4) / 5, 0.5, d / 2 + 2.4, 'future', 3.4);
  K.collider(0, 0, w, d, 0, y);
  K.spot(0, d / 2 + 3.5, 'plaza');
  return { power: -2 };
}
export function parc(K, o) {
  const R = K.R;
  K.stage(0); K.cyl('road', 0, -0.25, 0, 10, 10, 0.3, 24, { col: [0.95, 0.9, 0.8] });
  K.cyl('stone', 0, 0.05, 0, 2.6, 2.6, 0.55, 18, { col: C.stoneWarm }); K.cyl('glass', 0, 0.3, 0, 2.35, 2.35, 0.3, 18, { col: [0.35, 0.6, 0.7] });
  K.cyl('stone', 0, 0.6, 0, 0.35, 0.25, 1.6, 10, { col: C.stoneWarm }); K.cyl('stone', 0, 2.1, 0, 1, 0.3, 0.25, 12, { col: C.stoneWarm });
  K.anim.push({ type: 'fountain', pos: K.world(0, 2.4, 0), yaw: 0 });
  K.stage(1); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.3; tree(K, Math.cos(a) * 7.5, 0, Math.sin(a) * 7.5, 1 + R() * 0.4, R); }
  K.stage(3); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; K.push(Math.cos(a) * 5, 0.05, Math.sin(a) * 5, -a + Math.PI / 2); K.box('wood', 0, 0.42, 0, 1.8, 0.07, 0.45, { col: C.wood }); K.box('wood', 0, 0.48, -0.22, 1.8, 0.45, 0.06, { col: C.wood }); for (const s of [-1, 1]) K.box('metal', s * 0.75, 0, 0, 0.06, 0.42, 0.4, { col: C.dark }); K.pop(); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.78; lamp(K, Math.cos(a) * 8.8, 0, Math.sin(a) * 8.8, o.era >= 3 ? 'future' : 'street', 3.2); }
  K.spot(4, 4, 'plaza');
}
// ------------------------------------------------------------------ la cité des flots
export function plateforme(K, o) {
  // y = niveau moyen de la mer ; plateforme hexagonale sur flotteurs, maison-dôme, auvent solaire
  const R = K.R, r = 9, deck = 1.6;
  K.stage(0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; K.cyl('metal', Math.cos(a) * r * 0.8, -1.5, Math.sin(a) * r * 0.8, 1.2, 1.2, 2.6, 12, { col: [0.88, 0.88, 0.86] }); K.cyl('metal', Math.cos(a) * r * 0.8, -1.5 - o.seaDepth, Math.sin(a) * r * 0.8, 0.12, 0.12, o.seaDepth, 6, { col: [0.3, 0.32, 0.34] }); }
  K.cyl('metal', 0, -1.5, 0, 2, 2, 2.6, 14, { col: [0.88, 0.88, 0.86] });
  K.cyl('wood', 0, deck - 0.3, 0, r, r, 0.3, 6, { col: [0.86, 0.72, 0.56], bottom: true, ry: Math.PI / 6 });
  K.floor(0, 0, r * 1.6, r * 1.6, deck);
  K.stage(1);
  K.dome('glass', 0, deck, 0, 5, 16, 6, { col: [0.65, 0.8, 0.85], glow: R() < 0.8 ? 0.7 : 0.1, facets: true });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; for (let j = 0; j < 6; j++) { const f0 = j / 6 * Math.PI / 2, f1 = (j + 1) / 6 * Math.PI / 2; K.beam('metal', Math.cos(a) * Math.cos(f0) * 5.02, deck + Math.sin(f0) * 5.02, Math.sin(a) * Math.cos(f0) * 5.02, Math.cos(a) * Math.cos(f1) * 5.02, deck + Math.sin(f1) * 5.02, Math.sin(a) * Math.cos(f1) * 5.02, 0.08, { col: C.white }); } }
  for (let j = 1; j < 5; j++) { const f = j / 6 * Math.PI / 2, rr = Math.cos(f) * 5.03, y = deck + Math.sin(f) * 5.03; for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU; K.beam('metal', Math.cos(a0) * rr, y, Math.sin(a0) * rr, Math.cos(a1) * rr, y, Math.sin(a1) * rr, 0.06, { col: C.white }); } }
  K.stage(2);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; K.slab('solar', Math.cos(a) * 7, deck + 2.8, Math.sin(a) * 7, 3.2, 2, 0.06, 0.25, { ry: -a + Math.PI / 2, col: [1, 1, 1], under: 'metal', underCol: C.white }); K.beam('metal', Math.cos(a) * 7, deck, Math.sin(a) * 7, Math.cos(a) * 7, deck + 2.8, Math.sin(a) * 7, 0.12, { col: C.white }); }
  K.stage(3);
  for (let i = 0; i < 6; i++) { const a0 = i / 6 * TAU + Math.PI / 6, a1 = (i + 1) / 6 * TAU + Math.PI / 6; if (i === 1) continue; railing(K, Math.cos(a0) * r * 0.98, Math.sin(a0) * r * 0.98, Math.cos(a1) * r * 0.98, Math.sin(a1) * r * 0.98, deck, 1, C.white, 'metal'); }
  for (let i = 0; i < 4; i++) K.dome('leaf', -3 + i * 2, deck, -7, 0.7, 8, 4, { col: [0.7, 0.95, 0.65] });
  lamp(K, 7, deck, 0, 'future', 2.6); lamp(K, -7, deck, 1, 'future', 2.6);
  K.collider(0, 0, 9, 9, deck, deck + 5);
  K.spot(4, 5, 'deck');
}
// ------------------------------------------------------------------ l'arche verte
export function ecodome(K, o) {
  const R = K.R, r = 9 + R() * 3, depth = Math.max(0.3, o.depth || 0.4);
  K.stage(0); K.cyl('plain', 0, -depth, 0, r + 0.6, r + 0.6, depth + 0.6, 24, { col: C.concrete });
  K.box('leaf', 0, 0.6, 0, r * 1.3, 0.1, r * 1.3, { col: [0.65, 0.85, 0.55] });
  K.stage(1); for (let i = 0; i < 6; i++) { const a = R() * TAU, rr = Math.sqrt(R()) * r * 0.6; tree(K, Math.cos(a) * rr, 0.6, Math.sin(a) * rr, 1.2 + R() * 0.8, R); }
  K.stage(2);
  K.dome('glass', 0, 0.6, 0, r, 18, 7, { col: [0.75, 0.88, 0.9], glow: 0.25, facets: true });
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; for (let j = 0; j < 7; j++) { const f0 = j / 7 * Math.PI / 2, f1 = (j + 1) / 7 * Math.PI / 2, a2 = a + ((j % 2) ? 0.5 : -0.5) * TAU / 18; K.beam('metal', Math.cos(a) * Math.cos(f0) * r * 1.005, 0.6 + Math.sin(f0) * r, Math.sin(a) * Math.cos(f0) * r * 1.005, Math.cos(a2) * Math.cos(f1) * r * 1.005, 0.6 + Math.sin(f1) * r, Math.sin(a2) * Math.cos(f1) * r * 1.005, 0.1, { col: C.white }); } }
  K.stage(3); K.box('glass', 0, 0.6, r - 0.2, 3, 2.8, 3, { col: [0.7, 0.85, 0.9], glow: 0.3 }); K.box('plain', 0, 3.4, r - 0.2, 3.3, 0.2, 3.3, { col: C.white });
  K.push(0, 0.6, r + 1.32, 0); doorAt(K, 0, 0, 1.6, 2.3, { col: [0.4, 0.5, 0.55], lampCol: C.neon }); K.pop();
  K.collider(0, 0, r * 1.5, r * 1.5, 0, r);
  K.spot(0, r + 3, 'garden');
  return { power: 0 };
}
// ------------------------------------------------------------------ la fédération
export function place(K, o) {
  const R = K.R;
  K.stage(0); K.cyl('road', 0, -0.3, 0, 14, 14, 0.35, 28, { col: [0.98, 0.92, 0.82] }); K.cyl('stone', 0, 0.05, 0, 14.2, 14.2, 0.12, 28, { col: C.stone, cap: false });
  K.stage(1);                                                   // kiosque à musique
  K.cyl('stone', 0, 0.05, 0, 4, 4, 0.7, 8, { col: C.stoneWarm });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; K.beam('metal', Math.cos(a) * 3.6, 0.75, Math.sin(a) * 3.6, Math.cos(a) * 3.6, 4.2, Math.sin(a) * 3.6, 0.14, { seg: 8, col: [0.25, 0.4, 0.35] }); railing(K, Math.cos(a) * 3.7, Math.sin(a) * 3.7, Math.cos(a + TAU / 8) * 3.7, Math.sin(a + TAU / 8) * 3.7, 0.75, 0.9, [0.25, 0.4, 0.35], 'metal'); }
  K.stage(2); K.cyl('metal', 0, 4.2, 0, 4.4, 0.2, 2.4, 8, { col: [0.3, 0.5, 0.42] }); K.dome('metal', 0, 6.5, 0, 0.3, 8, 4, { col: C.yellow });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; K.dome('emit', Math.cos(a) * 4.1, 4.1, Math.sin(a) * 4.1, 0.09, 6, 3, { col: C.lampWarm, glow: 1.4 }); }
  K.light(0, 4, 0, 'warm', 2);
  K.stage(3);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.26, x = Math.cos(a) * 10.5, z = Math.sin(a) * 10.5; K.beam('metal', x, 0, z, x, 8, z, 0.1, { seg: 6, col: C.white }); K.box('fabric', x + 0.7, 6.2, z, 1.4, 1.6, 0.03, { col: pick(R, [[0.2, 0.45, 0.75], [0.85, 0.3, 0.2], [0.3, 0.6, 0.35], [0.95, 0.75, 0.2]]), ry: -a }); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.78; tree(K, Math.cos(a) * 12, 0, Math.sin(a) * 12, 0.9, R); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; lamp(K, Math.cos(a) * 13, 0, Math.sin(a) * 13, o.era >= 3 ? 'future' : 'street', 3.4); }
  K.collider(0, 0, 8, 8, 0, 0.7);
  K.spot(6, 0, 'plaza'); K.spot(-6, 2, 'plaza'); K.spot(0, -7, 'plaza');
}
export function halle(K, o) {
  const R = K.R, w = 18, d = 10, depth = Math.max(0.3, o.depth || 0.4);
  K.stage(0); K.box('stone', 0, -depth, 0, w + 1, depth + 0.3, d + 1, { col: C.stoneDark, topK: 'road', topCol: [0.9, 0.85, 0.75] });
  K.stage(1); for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) { const x = -w / 2 + i * w / 6; K.beam('metal', x, 0.3, s * d / 2, x, 5, s * d / 2, 0.22, { seg: 8, col: [0.22, 0.38, 0.34] }); K.beam('metal', x, 5, s * d / 2, x, 7.6, 0, 0.14, { seg: 6, col: [0.22, 0.38, 0.34] }); }
  K.stage(2); K.gable('glass', 0, 5, 0, w + 0.6, d, 2.6, { col: [0.7, 0.82, 0.86], over: 0.8, under: 'metal', underCol: [0.22, 0.38, 0.34], ridgeK: 'metal', ridgeCol: [0.22, 0.38, 0.34], edge: 'metal', edgeCol: [0.22, 0.38, 0.34] });
  K.stage(3); for (let i = 0; i < 5; i++) { K.push(-w / 2 + 2.5 + i * 3.3, 0.3, 0, 0); K.box('wood', 0, 0, 0, 2.6, 0.9, 1.2, { col: jit(R, C.wood) }); for (let k = 0; k < 4; k++) K.dome(pick(R, ['leaf', 'fabric']), -0.9 + k * 0.6, 0.9, 0, 0.25, 7, 3, { col: pick(R, [[1, 0.6, 0.3], [0.8, 0.2, 0.2], [0.9, 0.85, 0.4], [0.5, 0.8, 0.4], [0.6, 0.4, 0.8]]) }); K.pop(); }
  for (let i = 0; i < 6; i++) { K.dome('emit', -w / 2 + 1.5 + i * 3, 4.6, 0, 0.25, 8, 3, { col: C.lampWarm, glow: 1.2, sy: -1 }); }
  K.light(0, 4.5, 0, 'warm', 2);
  K.collider(0, 0, 0.1, 0.1, 0, 0.1);
  K.spot(0, 2, 'trade'); K.spot(-5, -2, 'trade');
}
// ------------------------------------------------------------------ port-monde
export function quai(K, o) {
  // repère : +z vers le large ; quai de béton jusqu'à la profondeur, bollards, lampadaires
  const L = o.len || 60, Wd = 16, top = 2.2;
  K.stage(0); K.box('plain', 0, -o.seaDepth - 2, L / 2 - 4, Wd, o.seaDepth + 2 + top, L + 8, { col: C.concrete, topK: 'road', topCol: [0.7, 0.68, 0.64] });
  K.floor(0, L / 2 - 4, Wd, L + 8, top);
  K.stage(1); for (let i = 0; i < Math.floor(L / 8); i++) for (const s of [-1, 1]) { K.cyl('metal', s * (Wd / 2 - 0.5), top, 2 + i * 8, 0.25, 0.3, 0.6, 10, { col: [0.2, 0.2, 0.22] }); K.cyl('plain', s * (Wd / 2 + 0.05), top - 2.5, 4 + i * 8, 0.45, 0.45, 2, 10, { col: [0.15, 0.15, 0.15] }); }
  K.stage(3); for (let i = 0; i < Math.floor(L / 14); i++) lamp(K, -Wd / 2 + 1, top, 4 + i * 14, o.era >= 3 ? 'future' : 'street', 6);
  K.box('emit', 0, top, L + 0.05, Wd, 0.1, 0.1, { col: C.yellow, glow: 0.5 });
  K.spot(0, 6, 'dock');
  return { dock: K.world(Wd / 2 + 5, 0, L * 0.6) };
}
export function grue(K, o) {
  const R = K.R, H = 26;
  K.stage(0); for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) K.beam('metal', x, 0, z, x * 0.4, H * 0.55, z * 0.4, 0.5, { col: [0.9, 0.55, 0.12] });
  for (const y of [4, 9, 14]) { const s = 3 - (y / (H * 0.55)) * 1.8; for (const [a, b] of [[[-s, -s], [s, -s]], [[s, -s], [s, s]], [[s, s], [-s, s]], [[-s, s], [-s, -s]]]) K.beam('metal', a[0], y, a[1], b[0], y, b[1], 0.2, { col: [0.9, 0.55, 0.12] }); }
  K.stage(1); K.box('metal', 0, H * 0.55, 0, 3, 2.5, 3, { col: [0.9, 0.55, 0.12] });
  K.anim.push({ type: 'crane', pos: K.world(0, H * 0.55 + 2.5, 0), yaw: R() * TAU, speed: 0.12, phase: R() * 10, build(P) {
    P.box('metal', 0, 0, 0, 2.6, 2.6, 3, { col: [0.92, 0.58, 0.14] }); P.box('glass', 1.35, 0.8, 1, 0.1, 1.4, 1.2, { col: C.glass, glow: 0.6 });
    for (const s of [-1, 1]) { P.beam('metal', s * 0.8, 2, -8, s * 0.8, 2, 30, 0.3, { col: [0.92, 0.58, 0.14] }); P.beam('metal', 0, 4.4, -8, s * 0.8, 2, 30, 0.12, { col: [0.92, 0.58, 0.14] }); }
    for (let z = -8; z < 30; z += 3) P.beam('metal', -0.8, 2, z, 0.8, 2, z + 3, 0.1, { col: [0.92, 0.58, 0.14] });
    P.beam('metal', 0, 2.6, 0, 0, 7, 0, 0.5, { col: [0.92, 0.58, 0.14] }); P.box('plain', 0, 1, -9, 2.4, 2.4, 3, { col: C.concrete });
    P.box('metal', 0, 1.1, 22, 1.4, 0.8, 1.6, { col: C.dark }); P.beam('metal', 0, 1.1, 22, 0, -14, 22, 0.04, { col: C.dark }); P.box('metal', 0, -15.4, 22, 2.6, 1.4, 6, { col: pick(R, [[0.7, 0.15, 0.1], [0.15, 0.35, 0.65], [0.2, 0.55, 0.3]]) });
    P.dome('emit', 0, 7.2, 0, 0.18, 6, 3, { col: C.beacon, glow: 1.6 });
  } });
  K.collider(0, 0, 6.5, 6.5, 0, H);
}
export function conteneurs(K, o) {
  const R = K.R, cols = [[0.75, 0.18, 0.12], [0.16, 0.36, 0.62], [0.2, 0.55, 0.32], [0.85, 0.62, 0.12], [0.6, 0.62, 0.64], [0.45, 0.25, 0.5]];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const h = 1 + Math.floor(R() * 4); K.stage(Math.min(3, j + (h > 2 ? 1 : 0)));
    for (let k = 0; k < h; k++) { const c = pick(R, cols); K.box('metal', -6 + i * 3, k * 2.6, -4 + j * 6.4, 2.44, 2.59, 6.06, { col: c, vert: true }); K.box('metal', -6 + i * 3, k * 2.6 + 0.3, -4 + j * 6.4 + 3.05, 2.2, 2, 0.04, { col: [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7] }); }
    K.collider(-6 + i * 3, -4 + j * 6.4, 2.5, 6.1, 0, h * 2.6);
  }
}
// navire (cargo moderne ou grand voilier) : coque procédurale ; flotte (repère : y = mer)
export function navire(K, o) {
  const R = K.R, L = o.big ? 92 : 56, B = o.big ? 15 : 10, D = o.big ? 9 : 6.5, cargo = !o.sail;
  const hullCol = o.sail ? [0.12, 0.14, 0.16] : pick(R, [[0.55, 0.12, 0.1], [0.12, 0.22, 0.4], [0.15, 0.3, 0.25]]);
  const half = (t) => { const bow = Math.min(1, (1 - t) / 0.28), stern = Math.min(1, t / 0.08 + 0.55); return B / 2 * Math.min(Math.sqrt(Math.max(0, bow)), stern); };
  const N = 22, sec = [];
  for (let i = 0; i <= N; i++) { const t = i / N, z = -L / 2 + t * L, hw = half(t); sec.push({ z, hw, keel: -D * 0.55 * Math.min(1, Math.sqrt(Math.max(0.05, (1 - t) / 0.2))), sheer: D * 0.45 + (t > 0.8 ? (t - 0.8) * 8 : 0) }); }
  K.stage(0);
  for (let i = 0; i < N; i++) {
    const a = sec[i], b = sec[i + 1];
    for (const s of [-1, 1]) {
      const P = (S, lvl) => lvl === 0 ? [0, S.keel, S.z] : lvl === 1 ? [s * S.hw * 0.86, S.keel * 0.3, S.z] : lvl === 2 ? [s * S.hw, 0.6, S.z] : [s * S.hw, S.sheer, S.z];
      for (let l = 0; l < 3; l++) {
        const col = l < 2 ? [0.45, 0.12, 0.1] : hullCol;      // œuvres vives antifouling, œuvres mortes peintes
        if (s < 0) K.quad('metal', P(a, l), P(b, l), P(b, l + 1), P(a, l + 1), { col });
        else K.quad('metal', P(b, l), P(a, l), P(a, l + 1), P(b, l + 1), { col });
      }
    }
    K.quad('wood', [a.hw, a.sheer, a.z], [-a.hw, a.sheer, a.z], [-b.hw, b.sheer, b.z], [b.hw, b.sheer, b.z], { col: cargo ? [0.55, 0.32, 0.28] : C.wood });
  }
  K.quad('metal', [-sec[0].hw, sec[0].sheer, sec[0].z], [sec[0].hw, sec[0].sheer, sec[0].z], [sec[0].hw, sec[0].keel * 0.3, sec[0].z], [-sec[0].hw, sec[0].keel * 0.3, sec[0].z], { col: hullCol });
  K.floor(0, 0, B * 0.8, L * 0.8, D * 0.45);
  K.stage(1);
  if (cargo) {
    K.box('metal', 0, D * 0.45, -L / 2 + 9, B * 0.8, 9, 8, { col: C.white }); K.box('metal', 0, D * 0.45 + 9, -L / 2 + 9, B * 0.95, 2.2, 5, { col: C.white });
    K.push(0, D * 0.45, -L / 2 + 13.02, 0); for (let f = 0; f < 3; f++) for (let i = 0; i < 4; i++) windowAt(K, -B * 0.3 + i * B * 0.2, 1 + f * 2.8, 0.9, 0.9, { modern: true, frame: C.white, lit: 0.9 }); K.pop();
    K.box('glass', 0, D * 0.45 + 9.6, -L / 2 + 11.55, B * 0.9, 1.2, 0.08, { col: C.glass, glow: 0.8 });
    K.cyl('metal', 0, D * 0.45 + 11, -L / 2 + 6, 1.4, 1.2, 5, 12, { col: hullCol }); K.chimney(0, D * 0.45 + 16.5, -L / 2 + 6);
    const cc = [[0.75, 0.18, 0.12], [0.16, 0.36, 0.62], [0.2, 0.55, 0.32], [0.85, 0.62, 0.12], [0.6, 0.62, 0.64]];
    for (let z = -L / 2 + 16; z < L / 2 - 14; z += 6.4) for (let x = -1; x <= 1; x++) { const h = 1 + Math.floor(R() * 3); for (let k = 0; k < h; k++) K.box('metal', x * 2.6, D * 0.45 + k * 2.6, z, 2.44, 2.59, 6.06, { col: pick(R, cc), vert: true }); }
  } else {
    // grand voilier : trois mâts, vergues, voiles
    K.box('wood', 0, D * 0.45, -L / 2 + 6, B * 0.6, 2.4, 7, { col: C.wood }); K.push(0, D * 0.45, -L / 2 + 9.52, 0); windowAt(K, -1.2, 0.8, 0.7, 0.7, { lit: 1 }); windowAt(K, 1.2, 0.8, 0.7, 0.7, { lit: 1 }); K.pop();
    for (const [z, h] of [[-L * 0.22, 30], [0, 36], [L * 0.22, 30]]) {
      K.cyl('log', 0, D * 0.45, z, 0.4, 0.22, h, 8, { col: C.wood });
      for (let k = 0; k < 4; k++) { const y = D * 0.45 + 8 + k * (h - 10) / 4, w = (B * 1.6) * (1 - k * 0.16); K.beam('log', -w / 2, y, z, w / 2, y, z, 0.25, { seg: 6, col: C.woodDark }); K.quad('fabric', [-w / 2 + 0.3, y - (h - 10) / 4 + 0.6, z + 0.4], [w / 2 - 0.3, y - (h - 10) / 4 + 0.6, z + 0.4], [w / 2, y, z + 0.15], [-w / 2, y, z + 0.15], { col: [0.96, 0.94, 0.88] }); K.quad('fabric', [w / 2 - 0.3, y - (h - 10) / 4 + 0.6, z + 0.38], [-w / 2 + 0.3, y - (h - 10) / 4 + 0.6, z + 0.38], [-w / 2, y, z + 0.13], [w / 2, y, z + 0.13], { col: [0.85, 0.83, 0.78] }); }
    }
    K.beam('log', 0, D * 0.45 + 2, L / 2 - 2, 0, D * 0.45 + 8, L / 2 + 14, 0.3, { seg: 7, col: C.wood });
    for (const s of [-1, 1]) for (const z of [-L * 0.22, 0, L * 0.22]) K.beam('wood', s * B / 2, D * 0.45, z - 3, 0, D * 0.45 + 30, z, 0.03, { col: C.dark });
  }
  K.stage(3); for (const z of [L * 0.3, -L * 0.3]) for (const s of [-1, 1]) K.dome('emit', s * B * 0.45, D * 0.5, z, 0.2, 6, 3, { col: s > 0 ? [0.2, 1, 0.3] : C.beacon, glow: 1.4 });
  K.light(0, D, 0, 'warm', 2);
  K.collider(0, 0, B, L * 0.9, -D, D * 0.45 + 10);
}
// ------------------------------------------------------------------ la canopée
export function tourVerte(K, o) {
  const R = K.R, H = 28 + R() * 14, r = 5 + R(), depth = Math.max(0.3, o.depth || 0.5);
  K.stage(0); K.cyl('plain', 0, -depth, 0, r + 1, r + 1, depth + 0.4, 18, { col: C.concrete });
  K.stage(1); K.cyl('glass', 0, 0.4, 0, r - 0.6, r - 1, H, 18, { col: [0.6, 0.72, 0.68], glow: 0.55, cap: false });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; K.beam('log', Math.cos(a) * r, 0.4, Math.sin(a) * r, Math.cos(a) * (r - 0.4), H + 0.4, Math.sin(a) * (r - 0.4), 0.4, { seg: 7, col: [0.9, 0.75, 0.55] }); }
  K.stage(2); for (let y = 3.5; y < H; y += 3.6) {
    const rr = r - (y / H) * 0.4 + 0.2, a0 = y * 0.35;
    K.cyl('wood', 0, y, 0, rr + 1.4, rr + 1.4, 0.3, 18, { col: [0.86, 0.72, 0.56], a0, a1: a0 + 3.6, cap: false });
    K.cyl('leaf', 0, y + 0.3, 0, rr + 1.3, rr + 1.1, 0.9, 18, { col: jit(R, [0.68, 0.92, 0.58], 0.1), a0, a1: a0 + 3.6 });
  }
  K.stage(3); K.cyl('leaf', 0, H + 0.4, 0, r - 0.4, r - 0.6, 0.8, 18, { col: [0.7, 0.95, 0.62] });
  for (let i = 0; i < 3; i++) tree(K, (R() - 0.5) * r, H + 1.2, (R() - 0.5) * r, 0.8, R);
  K.anim.push({ type: 'rotorY', pos: K.world(0, H + 6, 0), yaw: 0, speed: 1.2, build(P) {
    P.cyl('metal', 0, -5, 0, 0.12, 0.12, 5, 6, { col: C.white });
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; P.cyl('plain', Math.cos(a) * 1.2, -1.6, Math.sin(a) * 1.2, 0.18, 0.18, 3.2, 6, { col: C.white }); P.beam('metal', 0, 0, 0, Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2, 0.08, { col: C.white }); }
  } });
  K.push(0, 0.4, r - 0.55, 0); doorAt(K, 0, 0, 2.2, 2.6, { col: [0.35, 0.42, 0.4], lampCol: C.neon }); K.pop();
  K.collider(0, 0, r * 1.8, r * 1.8, 0, H);
  K.spot(0, r + 2, 'plaza');
  return { power: 1, top: H };
}
// ------------------------------------------------------------------ la grande cité
export function immeuble(K, o) {
  const R = K.R, fl = 3 + Math.floor(R() * 4), w = 10 + R() * 6, d = 9 + R() * 3;
  const r = house(K, { w, d, h: 3.1, fl, wall: pick(R, ['brick', 'plaster', 'plaster', 'stone']), wallCol: pick(R, [C.plaster, C.ochre, [0.95, 0.85, 0.78], [0.85, 0.9, 0.95], C.brick]), roof: R() < 0.6 ? 'flat' : 'hip', roofK: 'roof', roofCol: C.slate, rh: 2.4, depth: o.depth, balcony: R() < 0.7, shutters: R() < 0.5 ? pick(R, [C.green, C.woodBlue, C.white]) : null, plinth: 0.25, chimney: R() < 0.4 ? 1 : 0, chimneyK: 'brick', roofGarden: R() < 0.4, winW: 1.1, winH: 1.5 });
  K.stage(3);
  for (let i = 0; i < 2; i++) K.slab('fabric', -w / 4 + i * w / 2, 2.55, d / 2 + 0.7, w / 2 - 1, 1.4, 0.03, -0.3, { col: pick(R, [[0.75, 0.2, 0.15], [0.2, 0.42, 0.6], [0.2, 0.5, 0.3], [0.9, 0.7, 0.2]]) });
  lamp(K, w / 2 + 0.8, 0, d / 2 + 2.2, o.era >= 3 ? 'future' : 'street', 4);
  void r;
}
// ------------------------------------------------------------------ les nomades des récifs
export function maisonFlottante(K, o) {
  const R = K.R, L = 12, B = 5.4;
  K.stage(0);
  for (const s of [-1, 1]) K.beam('metal', s * 1.9, -0.3, -L / 2, s * 1.9, -0.3, L / 2, 1.3, { seg: 10, col: [0.92, 0.92, 0.9] });
  K.box('wood', 0, 0.3, 0, B, 0.25, L, { col: [0.86, 0.72, 0.56], bottom: true });
  K.floor(0, 0, B, L, 0.55);
  K.stage(1); K.box('wood', 0, 0.55, -1, B - 0.8, 2.6, 6.5, { col: pick(R, [[0.95, 0.92, 0.85], [0.7, 0.85, 0.9], [0.95, 0.85, 0.7]]), vert: true });
  K.push(0, 0.55, 2.26, 0); windowAt(K, -1.2, 0.8, 1.4, 1.4, { modern: true, frame: C.white }); doorAt(K, 1, 0, 0.9, 2.1, { lampCol: C.neon }); K.pop();
  for (const s of [-1, 1]) { K.push(s * (B / 2 - 0.4), 0.55, -1, s * Math.PI / 2); windowAt(K, -1.5, 0.9, 1.6, 1, { modern: true, frame: C.white }); windowAt(K, 1.5, 0.9, 1.6, 1, { modern: true, frame: C.white }); K.pop(); }
  K.stage(2); K.slab('solar', 0, 3.25, -1, B - 0.2, 7.2, 0.08, 0.08, { col: [1, 1, 1], under: 'wood', underCol: C.white });
  K.stage(3); railing(K, -B / 2 + 0.1, L / 2 - 0.1, B / 2 - 0.1, L / 2 - 0.1, 0.55, 0.9, C.white, 'metal'); for (let i = 0; i < 3; i++) K.dome('leaf', -1.5 + i * 1.5, 0.55, L / 2 - 1.2, 0.45, 7, 3, { col: [0.7, 0.95, 0.6] });
  K.box('fabric', 0, 0.55, 4, 2, 0.4, 1, { col: [0.95, 0.6, 0.3] });
  K.collider(0, -1, B - 0.8, 6.5, 0.5, 3.4);
}
export function pepiniere(K, o) {
  const R = K.R;
  for (let i = 0; i < 6; i++) { K.stage(Math.min(3, Math.floor(i / 2))); const x = -12 + i * 5; K.cyl('metal', x, -0.3, 0, 0.3, 0.35, 0.5, 8, { col: [0.95, 0.5, 0.15] }); K.beam('metal', x, -0.2, 0, x, -o.seaDepth, 0, 0.03, { col: C.dark }); for (let k = 0; k < 4; k++) K.dome('leaf', x + (R() - 0.5), -o.seaDepth + 0.6 + k * 0.4, (R() - 0.5), 0.3, 6, 3, { col: pick(R, [[1, 0.5, 0.6], [1, 0.8, 0.4], [0.6, 0.5, 1]]) }); }
  K.beam('metal', -12, 0, 0, 13, 0, 0, 0.03, { col: [0.9, 0.9, 0.85] });
}
// ------------------------------------------------------------------ le sanctuaire
export function pavillon(K, o) {
  const R = K.R, w = 9, d = 7, depth = Math.max(0.3, o.depth || 0.4), st = 1.2;
  K.stage(0); for (let i = 0; i < 4; i++) for (const z of [-d / 2 + 0.3, d / 2 - 0.3]) K.cyl('log', -w / 2 + 0.3 + i * (w - 0.6) / 3, -depth, z, 0.2, 0.18, st + depth, 8, { col: [0.85, 0.72, 0.55] });
  K.box('wood', 0, st - 0.2, 0, w + 2.4, 0.2, d + 1.6, { col: [0.86, 0.72, 0.56] }); K.floor(0, 0, w + 2.4, d + 1.6, st);
  K.stage(1); K.box('glass', 0, st, 0, w - 0.6, 2.8, d - 0.6, { col: [0.6, 0.72, 0.7], glow: R() < 0.8 ? 0.8 : 0.2, top: false });
  for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) K.beam('log', -w / 2 + 0.3 + i * (w - 0.6) / 6, st, s * (d / 2 - 0.3), -w / 2 + 0.3 + i * (w - 0.6) / 6, st + 2.9, s * (d / 2 - 0.3), 0.18, { seg: 7, col: [0.88, 0.74, 0.56] });
  K.stage(2); K.slab('leaf', 0, st + 2.9, 0, w + 1.6, d + 1.4, 0.4, 0.12, { col: [0.8, 0.98, 0.7], under: 'wood', underCol: [0.85, 0.7, 0.52] });
  for (let i = 0; i < 6; i++) K.dome('leaf', (R() - 0.5) * w, st + 3.4 + 0.1, (R() - 0.5) * d * 0.8, 0.5 + R() * 0.4, 7, 3, { col: pick(R, [[0.75, 0.95, 0.6], [1, 0.9, 0.6], [0.95, 0.75, 0.95]]) });
  K.stage(3); railing(K, -w / 2 - 1.1, d / 2 + 0.7, w / 2 + 1.1, d / 2 + 0.7, st, 0.95, [0.85, 0.7, 0.52]);
  for (let i = 0; i < 3; i++) K.box('wood', 0, st - 0.2 - (i + 1) * 0.35, d / 2 + 1 + i * 0.35, 1.6, 0.1, 0.36, { col: [0.86, 0.72, 0.56] });
  lamp(K, w / 2 + 1, st, d / 2 + 0.4, 'future', 1.4);
  K.collider(0, 0, w - 0.4, d - 0.4, st, st + 3);
  K.spot(2, d / 2 + 2, 'deck');
}
export function tourObservation(K, o) {
  const R = K.R, H = 18;
  K.stage(0); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; K.beam('log', Math.cos(a) * 3, -0.4, Math.sin(a) * 3, Math.cos(a) * 1.8, H, Math.sin(a) * 1.8, 0.3, { seg: 7, col: [0.85, 0.7, 0.52] }); }
  K.stage(1); for (let k = 0; k < 40; k++) { const t = k / 40, a = t * TAU * 2.5, y = t * (H - 1), rr = 3 - t * 1.2 + 0.9; K.slab('wood', Math.cos(a) * rr, y, Math.sin(a) * rr, 1.4, 0.7, 0.08, 0, { ry: -a, col: [0.86, 0.72, 0.56] }); }
  K.stage(2); K.cyl('wood', 0, H, 0, 3.4, 3.4, 0.25, 12, { col: [0.86, 0.72, 0.56] });
  for (let i = 0; i < 12; i++) { const a0 = i / 12 * TAU, a1 = (i + 1) / 12 * TAU; railing(K, Math.cos(a0) * 3.3, Math.sin(a0) * 3.3, Math.cos(a1) * 3.3, Math.sin(a1) * 3.3, H + 0.25, 1.05, [0.85, 0.7, 0.52]); }
  K.stage(3); K.cyl('leaf', 0, H + 3.6, 0, 3.8, 0.3, 1.8, 12, { col: [0.8, 0.98, 0.7] }); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; K.beam('log', Math.cos(a) * 3.2, H + 0.25, Math.sin(a) * 3.2, Math.cos(a) * 3.2, H + 3.6, Math.sin(a) * 3.2, 0.16, { seg: 6, col: [0.85, 0.7, 0.52] }); }
  K.collider(0, 0, 4, 4, 0, H);
}
export function gare(K, o) {
  const R = K.R, L = 24;
  K.stage(0); K.box('plain', 0, -0.4, 0, 5, 1.3, L, { col: C.concrete, topK: 'road', topCol: [0.85, 0.83, 0.8] });
  K.floor(0, 0, 5, L, 0.9);
  K.stage(1); for (let i = 0; i < 5; i++) K.beam('metal', -1.8, 0.9, -L / 2 + 2 + i * (L - 4) / 4, -1.8, 4.2, -L / 2 + 2 + i * (L - 4) / 4, 0.18, { seg: 8, col: C.white });
  K.stage(2); K.slab('glass', 0.2, 4.2, 0, 6.4, L, 0.1, 0, { col: [0.7, 0.85, 0.9], under: 'metal', underCol: C.white, ry: 0 });
  K.box('emit', -1.8, 3.6, 0, 0.1, 0.5, 6, { col: C.neon, glow: 1.4 });
  K.stage(3); for (let i = 0; i < 3; i++) { K.box('wood', -1, 0.9, -6 + i * 6, 0.45, 0.45, 1.8, { col: [0.86, 0.72, 0.56] }); lamp(K, 1.8, 0.9, -8 + i * 8, 'future', 3); }
  K.collider(0, 0, 5, L, -0.4, 0.9);
  K.spot(0, 0, 'plaza');
}
export const _unused = { fence, crate, barrel };
