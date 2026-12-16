// WILDERNESS — kit d'architecture procédurale.
// Toutes les constructions des établissements (cabanes, phares, usines, tours, éco-dômes…) sont assemblées ici
// à partir de primitives (boîtes, cylindres, toits, poutres, dômes) projetées en coordonnées du monde, avec des UV
// en mètres, une occlusion ambiante au pied des murs et un canal de lumière propre (fenêtres et lampes la nuit).
// Les matériaux partagent des textures dessinées au canevas, avec leurs cartes de relief dérivées.
import * as THREE from 'three';
import { U } from './shaders.js';
import { mulberry32 } from './noise.js';

export const LIT = { value: 0 };                                  // 0 le jour → 1 la nuit (fenêtres, réverbères)
export const GLOW_COL = { value: new THREE.Color(1.0, 0.6, 0.28) }; // lumière des fenêtres (lampe à huile → électricité)
export const DAYLUM = { value: 1 };                               // reflets du ciel sur le verre et le métal
// taille d'une répétition de texture (m)
export const TILE = { wood: 2, log: 1.6, stone: 2.2, roof: 2, thatch: 2, brick: 2, plain: 4, metal: 1.6, glass: 4, solar: 1.7, leaf: 2.5, road: 5, emit: 4, rail: 2, fabric: 3, sand: 4, paint: 4, rubber: 1 };

// ------------------------------------------------------------------ textures (canevas) et reliefs dérivés
function cvs(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function grain(x, R, S, n, a0, a1, l0, l1) {
  for (let i = 0; i < n; i++) { x.fillStyle = `hsla(30,8%,${l0 + R() * (l1 - l0)}%,${a0 + R() * (a1 - a0)})`; x.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
}
const DRAW = {
  wood(x, S, R) {                    // bardage : 8 planches, veinage, nœuds, clous, joints sombres
    const n = 8, h = S / n;
    for (let i = 0; i < n; i++) {
      const l = 52 + R() * 16; x.fillStyle = hsl(32, 22, l); x.fillRect(0, i * h, S, h);
      for (let k = 0; k < 14; k++) { x.strokeStyle = hsl(28, 25, l - 10 - R() * 12, 0.35); x.lineWidth = 0.6 + R() * 1.2; x.beginPath(); const y0 = i * h + R() * h; x.moveTo(0, y0); for (let u = 0; u <= S; u += 16) x.lineTo(u, y0 + Math.sin(u * 0.03 + k) * 1.6 + (R() - 0.5)); x.stroke(); }
      if (R() < 0.5) { const kx = R() * S, ky = i * h + h / 2; x.fillStyle = hsl(25, 30, 26, 0.8); x.beginPath(); x.ellipse(kx, ky, 4 + R() * 3, 2.4, 0, 0, 7); x.fill(); }
      const cut = R() * S; x.fillStyle = hsl(25, 20, 18, 0.9); x.fillRect(cut, i * h, 2, h);
      x.fillStyle = 'rgba(30,25,20,0.8)'; for (const px of [cut - 6, cut + 8]) { x.fillRect(px, i * h + 5, 2, 2); x.fillRect(px, i * h + h - 7, 2, 2); }
      x.fillStyle = 'rgba(15,10,6,0.9)'; x.fillRect(0, i * h, S, 2.2);
      x.fillStyle = 'rgba(255,240,220,0.12)'; x.fillRect(0, i * h + 2.2, S, 1.2);
    }
  },
  log(x, S, R) {                     // écorce de rondin écorcé : fibres longitudinales, taches de résine
    x.fillStyle = hsl(30, 28, 44); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const y = R() * S; x.strokeStyle = hsl(28, 25, 28 + R() * 30, 0.5); x.lineWidth = 0.6 + R() * 2; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(S * 0.3, y + (R() - 0.5) * 4, S * 0.7, y + (R() - 0.5) * 4, S, y + (R() - 0.5) * 3); x.stroke(); }
    for (let i = 0; i < 14; i++) { x.fillStyle = hsl(24, 30, 22, 0.55); x.beginPath(); x.ellipse(R() * S, R() * S, 3 + R() * 8, 2 + R() * 3, 0, 0, 7); x.fill(); }
  },
  stone(x, S, R) {                   // moellons en assises irrégulières, joints de mortier
    x.fillStyle = hsl(40, 6, 72); x.fillRect(0, 0, S, S);
    let y = 0;
    while (y < S) {
      const h = 18 + R() * 16; let u = -R() * 30;
      while (u < S) {
        const w = 26 + R() * 44, l = 42 + R() * 24, hu = 25 + R() * 30;
        x.fillStyle = hsl(hu, 6 + R() * 8, l);
        x.beginPath(); const r = 4 + R() * 5;
        x.roundRect ? x.roundRect(u + 2, y + 2, w - 4, Math.min(h, S - y) - 4, r) : x.rect(u + 2, y + 2, w - 4, h - 4);
        x.fill();
        const g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0.22)'); x.fillStyle = g; x.fill();
        for (let k = 0; k < 18; k++) { x.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + R() * 0.08})`; x.fillRect(u + R() * w, y + R() * h, 2 + R() * 4, 1 + R() * 3); }
        u += w;
      }
      y += h;
    }
    grain(x, R, S, 900, 0.05, 0.18, 20, 80);
  },
  roof(x, S, R) {                    // tuiles en rangs décalés, bord inférieur ombré
    const rows = 10, rh = S / rows;
    for (let i = 0; i < rows; i++) {
      let u = (i % 2) * 12 - 12;
      while (u < S) {
        const w = 22 + R() * 4, l = 50 + R() * 18;
        const g = x.createLinearGradient(0, i * rh, 0, (i + 1) * rh); g.addColorStop(0, hsl(20, 12, l - 14)); g.addColorStop(0.75, hsl(20, 12, l)); g.addColorStop(1, hsl(20, 12, l - 26));
        x.fillStyle = g; x.fillRect(u, i * rh, w, rh);
        const gs = x.createLinearGradient(u, 0, u + w, 0); gs.addColorStop(0, 'rgba(0,0,0,0.25)'); gs.addColorStop(0.5, 'rgba(255,255,255,0.08)'); gs.addColorStop(1, 'rgba(0,0,0,0.3)');
        x.fillStyle = gs; x.fillRect(u, i * rh, w, rh);
        u += w;
      }
      x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(0, (i + 1) * rh - 2.5, S, 2.5);
    }
    grain(x, R, S, 500, 0.05, 0.14, 10, 70);
  },
  thatch(x, S, R) {                  // chaume : brins en couches
    x.fillStyle = hsl(42, 40, 40); x.fillRect(0, 0, S, S);
    for (let row = 0; row < 6; row++) for (let i = 0; i < 380; i++) {
      const u = R() * S, y0 = row * S / 6 + R() * 10, L = 20 + R() * 34;
      x.strokeStyle = hsl(38 + R() * 12, 35 + R() * 20, 30 + R() * 36, 0.8); x.lineWidth = 0.8 + R() * 1.4;
      x.beginPath(); x.moveTo(u, y0); x.lineTo(u + (R() - 0.5) * 6, y0 + L); x.stroke();
    }
    for (let row = 1; row <= 6; row++) { x.fillStyle = 'rgba(20,14,6,0.35)'; x.fillRect(0, row * S / 6 - 3, S, 3); }
  },
  brick(x, S, R) {                   // appareil en panneresse
    x.fillStyle = hsl(30, 8, 70); x.fillRect(0, 0, S, S);
    const rows = 28, rh = S / rows, bw = S / 8;
    for (let i = 0; i < rows; i++) for (let k = -1; k < 9; k++) {
      const u = k * bw + (i % 2) * bw / 2, l = 40 + R() * 16;
      x.fillStyle = hsl(10 + R() * 12, 30 + R() * 18, l); x.fillRect(u + 1.2, i * rh + 1.2, bw - 2.4, rh - 2.4);
      if (R() < 0.15) { x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(u + 1.2, i * rh + 1.2, bw - 2.4, rh - 2.4); }
    }
    grain(x, R, S, 700, 0.06, 0.16, 15, 75);
  },
  plain(x, S, R) {                   // enduit / béton : taches, coulures verticales
    x.fillStyle = hsl(40, 5, 74); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) { const g = x.createRadialGradient(R() * S, R() * S, 0, R() * S, R() * S, 20 + R() * 60); g.addColorStop(0, `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},0.06)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(40,36,30,0.07)'; x.fillRect(R() * S, R() * S, 1 + R() * 3, 20 + R() * 80); }
    grain(x, R, S, 1400, 0.04, 0.12, 20, 85);
  },
  metal(x, S, R) {                   // tôle ondulée
    for (let u = 0; u < S; u++) { const s = 0.5 + 0.5 * Math.sin(u / S * Math.PI * 2 * 12); x.fillStyle = hsl(210, 6, 46 + s * 30); x.fillRect(u, 0, 1, S); }
    for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(110,70,40,${0.04 + R() * 0.08})`; x.fillRect(R() * S, R() * S, 2 + R() * 6, 10 + R() * 60); }
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, S - 3, S, 3);
  },
  glass(x, S, R) { x.fillStyle = hsl(205, 20, 30); x.fillRect(0, 0, S, S); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,255,255,0.03)'; x.fillRect(R() * S, 0, 2 + R() * 10, S); } },
  solar(x, S, R) {                   // cellules bleu nuit, rubans argentés
    x.fillStyle = '#d8dde2'; x.fillRect(0, 0, S, S);
    const n = 6, c = (S - 8) / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      const g = x.createLinearGradient(0, 4 + k * c, 0, 4 + (k + 1) * c); g.addColorStop(0, '#1b2b55'); g.addColorStop(1, '#0f1a38');
      x.fillStyle = g; x.fillRect(5 + i * c, 5 + k * c, c - 2, c - 2);
      x.fillStyle = 'rgba(200,210,230,0.35)'; for (let b = 1; b < 4; b++) x.fillRect(5 + i * c + b * c / 4, 5 + k * c, 0.8, c - 2);
    }
  },
  leaf(x, S, R) {                    // feuillage dense (toits végétaux, murs vivants, haies)
    x.fillStyle = hsl(100, 30, 20); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1400; i++) {
      const u = R() * S, v = R() * S, a = R() * 6.28, l = 7 + R() * 9;
      x.fillStyle = hsl(82 + R() * 40, 30 + R() * 25, 18 + R() * 26, 0.9);
      x.beginPath(); x.ellipse(u, v, l, l * 0.45, a, 0, 7); x.fill();
    }
  },
  road(x, S, R) {                    // chemin de terre et gravier
    x.fillStyle = hsl(32, 18, 46); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { x.fillStyle = hsl(30 + R() * 20, 10 + R() * 14, 30 + R() * 45, 0.6); const r = 0.8 + R() * 2.6; x.beginPath(); x.arc(R() * S, R() * S, r, 0, 7); x.fill(); }
    for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(40,28,18,0.18)'; x.lineWidth = 8 + R() * 8; x.beginPath(); const u = S * (0.25 + (i % 2) * 0.5) + (R() - 0.5) * 12; x.moveTo(u, 0); x.lineTo(u + (R() - 0.5) * 10, S); x.stroke(); }
  },
  fabric(x, S, R) { x.fillStyle = hsl(40, 20, 80); x.fillRect(0, 0, S, S); for (let i = 0; i < S; i += 3) { x.fillStyle = 'rgba(0,0,0,0.04)'; x.fillRect(i, 0, 1, S); x.fillRect(0, i, S, 1); } grain(x, R, S, 600, 0.03, 0.1, 30, 90); },
  rail(x, S, R) { x.fillStyle = hsl(30, 10, 34); x.fillRect(0, 0, S, S); grain(x, R, S, 2000, 0.2, 0.5, 20, 60); for (let i = 0; i < 4; i++) { x.fillStyle = hsl(28, 30, 26); x.fillRect(0, i * S / 4 + 6, S, S / 4 - 26); } },
};
function heightToNormal(src, S, k) {
  const d = src.getContext('2d').getImageData(0, 0, S, S).data, c = cvs(S), x = c.getContext('2d'), out = x.createImageData(S, S);
  const h = (i, j) => { i = (i + S) % S; j = (j + S) % S; const o = (j * S + i) * 4; return (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) / 255; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const nx = (h(i - 1, j) - h(i + 1, j)) * k, ny = (h(i, j + 1) - h(i, j - 1)) * k, l = Math.hypot(nx, ny, 1), o = (j * S + i) * 4;
    out.data[o] = (nx / l * 0.5 + 0.5) * 255; out.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; out.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
  }
  x.putImageData(out, 0, 0); return c;
}

// ------------------------------------------------------------------ matériaux
// patch commun : canal de lumière (aGlow), reflets du ciel sur les surfaces lisses (verre, métal, panneaux)
function patch(m, o) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = LIT; sh.uniforms.uGlowCol = GLOW_COL; sh.uniforms.uDayLum = DAYLUM;
    sh.uniforms.uHorizon = U.uHorizon; sh.uniforms.uZenith = U.uZenith; sh.uniforms.uSunDirW = U.uSunDir;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit, uDayLum; uniform vec3 uGlowCol, uHorizon, uZenith, uSunDirW; varying float vGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += ${o.vcGlow ? 'vColor.rgb * 2.2' : 'uGlowCol * 2.4'} * vGlow * ${o.always ? 'max(uLit, 0.35)' : 'uLit'};`);
    if (o.refl) f = f.replace('#include <opaque_fragment>', `{
        vec3 vd = normalize(vViewPosition);
        vec3 rv = inverseTransformDirection(reflect(-vd, normal), viewMatrix);
        vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.7, rv.y));
        sky = mix(sky, uHorizon * 0.35 + vec3(0.02, 0.025, 0.02), smoothstep(0.02, -0.2, rv.y));
        float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 5.0);
        float glint = pow(max(dot(rv, normalize(uSunDirW)), 0.0), 600.0) * 18.0 * step(0.0, uSunDirW.y);
        outgoingLight = mix(outgoingLight, sky * uDayLum * 0.9, clamp(fr * ${o.refl.toFixed(2)} + ${(o.refl * 0.25).toFixed(2)}, 0.0, 1.0)) + glint * uDayLum * ${o.refl.toFixed(2)};
      }
      #include <opaque_fragment>`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'kit:' + (o.vcGlow ? 1 : 0) + (o.always ? 1 : 0) + (o.refl || 0);
}
let MATS = null;
export function kitMaterials(renderer) {
  if (MATS) return MATS;
  const aniso = Math.min(8, renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 4);
  const tex = (k, S = 256, nk = 3) => {
    const c = cvs(S), R = mulberry32(k.length * 977 + 13); DRAW[k](c.getContext('2d'), S, R);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace;
    const n = new THREE.CanvasTexture(heightToNormal(c, S, nk)); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = aniso;
    return [t, n];
  };
  const mk = (k, o = {}) => {
    const [map, nrm] = o.notex ? [null, null] : tex(o.t || k, o.S || 256, o.nk || 3);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, normalMap: nrm, normalScale: new THREE.Vector2(o.ns || 1, o.ns || 1), roughness: o.r ?? 0.9, metalness: o.m ?? 0, side: o.side || THREE.FrontSide, transparent: !!o.tr, opacity: o.op ?? 1, depthWrite: !o.tr });
    patch(m, o); m.name = 'kit_' + k; return m;
  };
  MATS = {
    wood: mk('wood', { r: 0.86 }), log: mk('log', { r: 0.9, ns: 1.4 }), stone: mk('stone', { r: 0.92, ns: 1.6, nk: 4 }),
    roof: mk('roof', { r: 0.78, ns: 1.5, nk: 4 }), thatch: mk('thatch', { r: 1, ns: 1.8, nk: 5 }), brick: mk('brick', { r: 0.9, ns: 1.2 }),
    plain: mk('plain', { r: 0.88, ns: 0.6 }), metal: mk('metal', { r: 0.42, m: 0.55, ns: 1.2, refl: 0.35 }),
    glass: mk('glass', { r: 0.08, m: 0.1, ns: 0.15, refl: 1 }), solar: mk('solar', { r: 0.15, m: 0.3, ns: 0.4, refl: 0.8 }),
    leaf: mk('leaf', { r: 0.95, ns: 2, nk: 5, side: THREE.DoubleSide }), road: mk('road', { r: 1, ns: 1.4 }),
    fabric: mk('fabric', { r: 0.95, ns: 0.5, side: THREE.DoubleSide }), rail: mk('rail', { r: 0.7, m: 0.2 }),
    emit: mk('emit', { notex: true, r: 0.6, vcGlow: true, always: true }),
    // laque des coques et carrosseries : brillante, reflète le ciel ; gomme des pneus et des poignées
    paint: mk('paint', { t: 'plain', r: 0.3, ns: 0.12, refl: 0.5 }), rubber: mk('rubber', { t: 'plain', r: 0.96, ns: 0.9 }),
  };
  MATS.road.polygonOffset = true; MATS.road.polygonOffsetFactor = -2; MATS.road.polygonOffsetUnits = -4;
  return MATS;
}

// ------------------------------------------------------------------ assemblage
const _v = new THREE.Vector3(), _n = new THREE.Vector3();
export class Kit {
  constructor(seed = 1) {
    this.R = mulberry32(seed);
    this.stages = [{}]; this.st = 0; this.detail = false;
    this.m = new THREE.Matrix4(); this.stack = [];
    this.baseY = 0; this.col = [1, 1, 1]; this.glow = 0;
    this.lights = []; this.smoke = []; this.anim = []; this.colliders = []; this.floors = []; this.spots = [];
    this.bbox = new THREE.Box3();
  }
  stage(i) { this.st = i; while (this.stages.length <= i) this.stages.push({}); return this; }
  B(k) { const S = this.stages[this.st], key = k + (this.detail ? '*' : ''); return S[key] || (S[key] = { k, detail: this.detail, p: [], n: [], u: [], c: [], g: [] }); }
  at(x, y, z, ry = 0) { this.m.makeRotationY(ry).setPosition(x, y, z); this.stack.length = 0; this.baseY = y; return this; }
  push(x, y, z, ry = 0) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); return this; }
  pop() { this.m.copy(this.stack.pop()); return this; }
  // point local → monde
  world(x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.m); }
  // un sommet (le repère courant s'applique ; occlusion ambiante au ras du sol)
  vx(b, x, y, z, nx, ny, nz, u, v, c, g) {
    _v.set(x, y, z).applyMatrix4(this.m); _n.set(nx, ny, nz).transformDirection(this.m);
    b.p.push(_v.x, _v.y, _v.z); b.n.push(_n.x, _n.y, _n.z); b.u.push(u, v);
    const h = _v.y - this.baseY, ao = h < 2.4 ? 0.58 + 0.42 * Math.min(1, Math.max(0, h / 2.4)) ** 0.7 : 1;
    b.c.push(c[0] * ao, c[1] * ao, c[2] * ao); b.g.push(g);
    this.bbox.expandByPoint(_v);
  }
  // quadrilatère p0 p1 p2 p3 (sens trigonométrique vu de face) ; UV en mètres
  quad(k, p0, p1, p2, p3, o = {}) {
    const b = this.B(k), T = TILE[k] || 2, c = o.col || this.col, g = o.glow ?? this.glow;
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ax, ay, az) / T, h = Math.hypot(bx, by, bz) / T, u0 = o.u0 || 0, v0 = o.v0 || 0;
    const uv = o.rot ? [[u0, v0], [u0, v0 + w], [u0 + h, v0 + w], [u0 + h, v0]] : [[u0, v0], [u0 + w, v0], [u0 + w, v0 + h], [u0, v0 + h]];
    const P = [p0, p1, p2, p3];
    for (const i of [0, 1, 2, 0, 2, 3]) this.vx(b, P[i][0], P[i][1], P[i][2], nx, ny, nz, uv[i][0], uv[i][1], c, g);
  }
  tri(k, p0, p1, p2, o = {}) {
    const b = this.B(k), T = TILE[k] || 2, c = o.col || this.col, g = o.glow ?? this.glow;
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // UV planaires dans le plan du triangle
    const ex = [ax, ay, az], el = Math.hypot(ax, ay, az) || 1; ex[0] /= el; ex[1] /= el; ex[2] /= el;
    const ey = [ny * ex[2] - nz * ex[1], nz * ex[0] - nx * ex[2], nx * ex[1] - ny * ex[0]];
    for (const P of [p0, p1, p2]) {
      const dx = P[0] - p0[0], dy = P[1] - p0[1], dz = P[2] - p0[2];
      this.vx(b, P[0], P[1], P[2], nx, ny, nz, (dx * ex[0] + dy * ex[1] + dz * ex[2]) / T, (dx * ey[0] + dy * ey[1] + dz * ey[2]) / T, c, g);
    }
  }
  // boîte : centre (x, z), base y, dimensions ; o.ry : rotation propre ; o.top/o.bottom ; o.vert : UV tournées
  box(k, x, y, z, sx, sy, sz, o = {}) {
    this.push(x, y, z, o.ry || 0);
    const hx = sx / 2, hz = sz / 2, c = o.col || this.col, q = { col: c, glow: o.glow, rot: o.vert };
    const P = (a, b, d) => [a, b, d];
    this.quad(k, P(-hx, 0, hz), P(hx, 0, hz), P(hx, sy, hz), P(-hx, sy, hz), q);
    this.quad(k, P(hx, 0, -hz), P(-hx, 0, -hz), P(-hx, sy, -hz), P(hx, sy, -hz), q);
    this.quad(k, P(hx, 0, hz), P(hx, 0, -hz), P(hx, sy, -hz), P(hx, sy, hz), q);
    this.quad(k, P(-hx, 0, -hz), P(-hx, 0, hz), P(-hx, sy, hz), P(-hx, sy, -hz), q);
    if (o.top !== false) this.quad(o.topK || k, P(-hx, sy, hz), P(hx, sy, hz), P(hx, sy, -hz), P(-hx, sy, -hz), { col: o.topCol || c, glow: o.glow });
    if (o.bottom) this.quad(k, P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz), { col: c, glow: o.glow });
    this.pop();
  }
  // cylindre / tronc de cône (base y) ; o.cap ; o.seg ; o.a0/a1 : secteur
  cyl(k, x, y, z, r0, r1, h, seg = 10, o = {}) {
    const b = this.B(k), T = TILE[k] || 2, c = o.col || this.col, g = o.glow ?? this.glow;
    this.push(x, y, z, o.ry || 0);
    const a0 = o.a0 || 0, a1 = o.a1 ?? Math.PI * 2, sl = (r0 - r1) / Math.max(h, 1e-3), circ = (a1 - a0) * Math.max(r0, r1);
    for (let i = 0; i < seg; i++) {
      const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg;
      const P = (t, r, yy) => [Math.cos(t) * r, yy, Math.sin(t) * r], N = (t) => { const l = Math.hypot(1, sl); return [Math.cos(t) / l, sl / l, Math.sin(t) / l]; };
      const q = [[P(t0, r0, 0), N(t0), i / seg, 0], [P(t1, r0, 0), N(t1), (i + 1) / seg, 0], [P(t1, r1, h), N(t1), (i + 1) / seg, 1], [P(t0, r1, h), N(t0), i / seg, 1]];
      for (const j of [0, 2, 1, 0, 3, 2]) { const [p, n, u, v] = q[j]; this.vx(b, p[0], p[1], p[2], n[0], n[1], n[2], u * circ / T, v * h / T, c, g); }
      if (o.cap !== false && r1 > 0.001) { const pa = P(t0, r1, h), pb = P(t1, r1, h); for (const p of [[0, h, 0], pb, pa]) this.vx(b, p[0], p[1], p[2], 0, 1, 0, p[0] / T, p[2] / T, o.capCol || c, g); }
      if (o.bottom) { const pa = P(t0, r0, 0), pb = P(t1, r0, 0); for (const p of [[0, 0, 0], pa, pb]) this.vx(b, p[0], p[1], p[2], 0, -1, 0, p[0] / T, p[2] / T, c, g); }
    }
    this.pop();
  }
  // poutre entre deux points (section carrée, ou ronde si o.seg)
  beam(k, ax, ay, az, bx, by, bz, w, o = {}) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 1e-4) return;
    const d = new THREE.Vector3(dx / L, dy / L, dz / L);
    const up = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(d, up).normalize(), v = new THREE.Vector3().crossVectors(u, d);
    const seg = o.seg || 4, r = w / 2, b = this.B(k), T = TILE[k] || 2, c = o.col || this.col, g = o.glow ?? this.glow;
    const ring = (cx, cy, cz, i) => { const t = (i / seg) * Math.PI * 2 + (seg === 4 ? Math.PI / 4 : 0); const ca = Math.cos(t), sa = Math.sin(t); return [cx + (u.x * ca + v.x * sa) * r * (seg === 4 ? Math.SQRT2 : 1), cy + (u.y * ca + v.y * sa) * r * (seg === 4 ? Math.SQRT2 : 1), cz + (u.z * ca + v.z * sa) * r * (seg === 4 ? Math.SQRT2 : 1), u.x * ca + v.x * sa, u.y * ca + v.y * sa, u.z * ca + v.z * sa]; };
    for (let i = 0; i < seg; i++) {
      const A0 = ring(ax, ay, az, i), A1 = ring(ax, ay, az, i + 1), B0 = ring(bx, by, bz, i), B1 = ring(bx, by, bz, i + 1);
      const flat = seg === 4, fn = flat ? [(A0[3] + A1[3]) / 2, (A0[4] + A1[4]) / 2, (A0[5] + A1[5]) / 2] : null;
      const Q = [[A0, 0, 0], [A1, 1, 0], [B1, 1, 1], [B0, 0, 1]];
      for (const j of [0, 2, 1, 0, 3, 2]) { const [p, uu, vv] = Q[j]; const n = fn || [p[3], p[4], p[5]]; this.vx(b, p[0], p[1], p[2], n[0], n[1], n[2], uu * w * 2 / T, vv * L / T, c, g); }
    }
    if (o.caps !== false && seg > 4) for (const [E, s] of [[[ax, ay, az], -1], [[bx, by, bz], 1]]) {
      // bout de rondin : disque (bois de bout plus clair)
      const cc = o.capCol || [c[0] * 1.25, c[1] * 1.2, c[2] * 1.1];
      for (let i = 0; i < seg; i++) {
        const p0 = ring(E[0], E[1], E[2], i), p1 = ring(E[0], E[1], E[2], i + 1);
        const tri = s > 0 ? [E, p1, p0] : [E, p0, p1];
        for (const p of tri) this.vx(b, p[0], p[1], p[2], d.x * s, d.y * s, d.z * s, (p[0] - E[0] + p[2] - E[2]) / T, (p[1] - E[1]) / T, cc, g);
      }
    }
    if (o.caps !== false && seg === 4) for (const [E, s] of [[[ax, ay, az], -1], [[bx, by, bz], 1]]) {
      const R4 = [0, 1, 2, 3].map(i => ring(E[0], E[1], E[2], i));
      const idx = s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const j of idx) { const p = R4[j]; this.vx(b, p[0], p[1], p[2], d.x * s, d.y * s, d.z * s, (j & 1) * w / T, (j >> 1) * w / T, c, g); }
    }
  }
  // toit à deux pans : faîtage selon x local, largeur w (x) × profondeur d (z), hauteur h, débord, épaisseur
  gable(k, x, y, z, w, d, h, o = {}) {
    const ov = o.over ?? 0.45, th = o.th ?? 0.16, ry = o.ry || 0, c = o.col || this.col;
    this.push(x, y, z, ry);
    const W = w / 2 + ov, D = d / 2 + ov, sl = h / (d / 2), Hd = -ov * sl;     // le débord descend sous la sablière
    for (const s of [1, -1]) {
      const a = [-W, Hd, s * D], b = [W, Hd, s * D], cc = [W, h, 0], dd = [-W, h, 0];
      if (s > 0) this.quad(k, a, b, cc, dd, { col: c }); else this.quad(k, b, a, dd, cc, { col: c });
      // sous-face et rive
      const a2 = [a[0], a[1] - th, a[2]], b2 = [b[0], b[1] - th, b[2]], c2 = [cc[0], cc[1] - th, 0], d2 = [dd[0], dd[1] - th, 0];
      if (s > 0) { this.quad(o.under || 'wood', b2, a2, d2, c2, { col: o.underCol || [0.55, 0.45, 0.36] }); this.quad(o.edge || k, a2, b2, b, a, { col: c }); }
      else { this.quad(o.under || 'wood', a2, b2, c2, d2, { col: o.underCol || [0.55, 0.45, 0.36] }); this.quad(o.edge || k, b2, a2, a, b, { col: c }); }
      for (const ex of [-W, W]) { const e1 = [ex, Hd, s * D], e2 = [ex, h, 0], e3 = [ex, h - th, 0], e4 = [ex, Hd - th, s * D]; (ex > 0) === (s > 0) ? this.quad(o.edge || 'wood', e1, e4, e3, e2, { col: o.edgeCol || c }) : this.quad(o.edge || 'wood', e4, e1, e2, e3, { col: o.edgeCol || c }); }
    }
    if (o.ridge !== false) this.beam(o.ridgeK || k, -W, h + 0.02, 0, W, h + 0.02, 0, 0.2, { col: o.ridgeCol || c });
    // pignons (murs triangulaires)
    if (o.wall) for (const ex of [-w / 2, w / 2]) {
      const p0 = [ex, 0, -d / 2], p1 = [ex, 0, d / 2], p2 = [ex, h - 0.05, 0];
      ex > 0 ? this.tri(o.wall, p1, p0, p2, { col: o.wallCol }) : this.tri(o.wall, p0, p1, p2, { col: o.wallCol });
    }
    this.pop();
  }
  // toit en croupe / pyramide (si w = d) ; o.cone : toit conique (seg)
  hip(k, x, y, z, w, d, h, o = {}) {
    const ov = o.over ?? 0.45, c = o.col || this.col;
    this.push(x, y, z, o.ry || 0);
    const W = w / 2 + ov, D = d / 2 + ov, rl = Math.max(0, (W - D)), drop = -ov * h / Math.min(w, d) * 2;
    const A = [-W, drop, D], B = [W, drop, D], C = [W, drop, -D], Dd = [-W, drop, -D], R1 = [-rl, h, 0], R2 = [rl, h, 0];
    this.quad(k, A, B, R2, R1, { col: c }); this.quad(k, C, Dd, R1, R2, { col: c });
    this.tri(k, B, C, R2, { col: c }); this.tri(k, Dd, A, R1, { col: c });
    const th = 0.15, U2 = (p) => [p[0], p[1] - th, p[2]];
    this.quad(o.under || 'wood', U2(B), U2(A), U2(Dd), U2(C), { col: [0.5, 0.42, 0.34] });
    for (const [p, q] of [[A, B], [B, C], [C, Dd], [Dd, A]]) this.quad(k, U2(p), U2(q), q, p, { col: c });
    if (rl > 0.01 && o.ridge !== false) this.beam(k, -rl, h + 0.02, 0, rl, h + 0.02, 0, 0.18, { col: c });
    this.pop();
  }
  // dôme : demi-sphère (ou calotte jusqu'à la latitude lat1), base y
  dome(k, x, y, z, r, seg = 16, rings = 8, o = {}) {
    const b = this.B(k), T = TILE[k] || 2, c = o.col || this.col, g = o.glow ?? this.glow, lat1 = o.lat1 ?? Math.PI / 2, sy = o.sy || 1;
    this.push(x, y, z, o.ry || 0);
    const P = (i, j) => { const t = (i / seg) * Math.PI * 2, f = (j / rings) * lat1; return [Math.cos(t) * Math.cos(f) * r, Math.sin(f) * r * sy, Math.sin(t) * Math.cos(f) * r, Math.cos(t) * Math.cos(f), Math.sin(f) / sy, Math.sin(t) * Math.cos(f)]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const Q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
      const flat = o.facets, fn = flat ? [(Q[0][3] + Q[1][3] + Q[2][3] + Q[3][3]) / 4, (Q[0][4] + Q[1][4] + Q[2][4] + Q[3][4]) / 4, (Q[0][5] + Q[1][5] + Q[2][5] + Q[3][5]) / 4] : null;
      for (const q of [0, 2, 1, 0, 3, 2]) { const p = Q[q], n = fn || [p[3], p[4], p[5]]; this.vx(b, p[0], p[1], p[2], n[0], n[1], n[2], (i + (q === 1 || q === 2 ? 1 : 0)) / seg * Math.PI * 2 * r / T, (j + (q >= 2 ? 1 : 0)) / rings * lat1 * r / T, c, g); }
    }
    this.pop();
  }
  // plaque inclinée (panneau solaire, auvent) : centre, largeur, profondeur, inclinaison
  slab(k, x, y, z, w, d, th, tilt, o = {}) {
    this.push(x, y, z, o.ry || 0);
    const cs = Math.cos(tilt), sn = Math.sin(tilt), hw = w / 2, hd = d / 2;
    const P = (a, zz, yy) => [a, yy + zz * sn, zz * cs];
    const c = o.col || this.col;
    this.quad(k, P(-hw, hd, th), P(hw, hd, th), P(hw, -hd, th), P(-hw, -hd, th), { col: c, glow: o.glow });
    this.quad(o.under || k, P(-hw, -hd, 0), P(hw, -hd, 0), P(hw, hd, 0), P(-hw, hd, 0), { col: o.underCol || c });
    this.quad(o.under || k, P(-hw, hd, 0), P(hw, hd, 0), P(hw, hd, th), P(-hw, hd, th), { col: o.underCol || c });
    this.quad(o.under || k, P(hw, -hd, 0), P(-hw, -hd, 0), P(-hw, -hd, th), P(hw, -hd, th), { col: o.underCol || c });
    this.pop();
  }
  // éléments vivants enregistrés en coordonnées du monde
  light(x, y, z, kind = 'lamp', s = 1) { const p = this.world(x, y, z); this.lights.push({ x: p.x, y: p.y, z: p.z, kind, s }); }
  chimney(x, y, z) { const p = this.world(x, y, z); this.smoke.push({ x: p.x, y: p.y, z: p.z }); }
  collider(x, z, w, d, y0, y1, ry = 0) {       // rectangle orienté (repère courant)
    const p = this.world(x, 0, z), e = this.m.elements, yaw = Math.atan2(e[8], e[0]);
    this.colliders.push({ x: p.x, z: p.z, hw: w / 2, hd: d / 2, rot: yaw + ry, y0: this.baseY + y0, y1: this.baseY + y1 });
  }
  floor(x, z, w, d, y, ry = 0) {              // surface praticable (planchers, pontons, quais)
    const p = this.world(x, y, z), e = this.m.elements, yaw = Math.atan2(e[8], e[0]);
    this.floors.push({ x: p.x, z: p.z, hw: w / 2, hd: d / 2, rot: yaw + ry, y: p.y });
  }
  spot(x, z, kind) { const p = this.world(x, 0, z); this.spots.push({ x: p.x, z: p.z, kind }); }
  // ------------------------------------------------------------------ géométries finales
  static geometry(b) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(b.g, 1));
    g.computeBoundingSphere();
    return g;
  }
  // fusionne des tampons de même matériau (plusieurs étapes, plusieurs modules)
  static merge(list) {
    const out = { p: [], n: [], u: [], c: [], g: [] };
    for (const b of list) for (const k of ['p', 'n', 'u', 'c', 'g']) { const a = b[k], o = out[k]; for (let i = 0; i < a.length; i++) o.push(a[i]); }
    return out;
  }
}
