// WILDERNESS — mains en vue subjective.
// Peau continue « skinnée » (poignet, avant-bras, pouce et doigts à 3 phalanges, ongles), bras complet par
// cinématique inverse jusqu'à l'épaule, manches selon la tenue (laine, veste de cuir, pelisse, gants),
// poses chorégraphiées, couches procédurales (marche, course, saut, souffle, froid, inertie du regard),
// gestes d'attente, gestes de cueillette propres à chaque ressource et caméra couplée aux gestes.
import * as THREE from 'three';
import { itemModel } from './items.js';
import { clamp, lerp, smooth } from './noise.js';
import { softSprite } from './tex.js';
import { U, POST_LIN } from './shaders.js';

export const L_VIEW = 3;
const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Z_AX = V(0, 0, 1), X_AX = V(1, 0, 0);
const gauss = (x, w) => Math.exp(-(x / w) * (x / w));
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const ease = {
  lin: t => t,
  in: t => t * t * t,
  out: t => 1 - Math.pow(1 - t, 3),
  io: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  sine: t => 0.5 - 0.5 * Math.cos(t * Math.PI),
  back: t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  snap: t => 1 - Math.pow(1 - t, 5),
};

// Pose d'un bras : position du poignet (espace caméra), orientation de la main, fermeture des doigts (g),
// creusement en coupe (c), écartement des doigts (s)
class Pose {
  constructor(p, r, g = 0.2, c = 0, s = 1) { this.p = p; this.r = r; this.g = g; this.c = c; this.s = s; }
  clone() { return new Pose(this.p.clone(), this.r.clone(), this.g, this.c, this.s); }
  copy(a) { this.p.copy(a.p); this.r.copy(a.r); this.g = a.g; this.c = a.c; this.s = a.s; return this; }
  lerp(a, b, t) {
    this.p.lerpVectors(a.p, b.p, t);
    this.r.set(lerp(a.r.x, b.r.x, t), lerp(a.r.y, b.r.y, t), lerp(a.r.z, b.r.z, t));
    this.g = lerp(a.g, b.g, t); this.c = lerp(a.c, b.c, t); this.s = lerp(a.s, b.s, t);
    return this;
  }
}
const P = (x, y, z, rx, ry, rz, g, c = 0, s = 1) => new Pose(V(x, y, z), V(rx, ry, rz), g, c, s);
const M_ = (p) => new Pose(V(-p.p.x, p.p.y, p.p.z), V(p.r.x, -p.r.y, -p.r.z), p.g, p.c, p.s); // miroir droite → gauche

// Bibliothèque de poses (main droite R, main gauche L). Rotation YXZ : x = tangage (+ : doigts vers le haut),
// y = lacet (+ : doigts vers la gauche), z = roulis. Au repos la paume regarde vers le bas.
// Le cadre visible de la caméra des mains est d'environ ±0,22 en y à 40 cm : les poses de base y restent.
const R = {
  free:    P(0.17, -0.188, -0.372, 0.0, 0.38, -1.22, 0.3),
  run:     P(0.145, -0.175, -0.36, 0.5, 0.35, -1.3, 0.97),
  crouch:  P(0.148, -0.175, -0.41, 0.32, 0.4, -0.8, 0.45),
  rest:    P(0.18, -0.18, -0.4, 0.28, 0.35, -1.25, 0.95),
  axeRest: P(0.25, -0.2, -0.43, -0.62, 0.2, -1.4, 0.95),
  torch:   P(0.19, -0.165, -0.42, 0.15, 0.3, -1.4, 1),
  sprint:  P(0.21, -0.215, -0.36, 0.75, 0.45, -1.35, 0.95),
  hide:    P(0.32, -0.72, -0.25, 0.9, 0.2, -0.8, 0.6),
  low:     P(0.24, -0.33, -0.33, 0.6, 0.3, -0.9, 0.95),
  axe_up:  P(0.36, -0.2, -0.46, -0.05, 0.05, -1.45, 1),
  axe_hit: P(0.3, -0.25, -0.5, -0.55, 0.62, -1.02, 1),
  axe_rec: P(0.28, -0.29, -0.48, -0.66, 0.55, -1.15, 1),
  reach:   P(0.12, -0.42, -0.5, 1.1, 0.05, -0.2, 0.0),
  grab:    P(0.11, -0.44, -0.52, 1.15, 0.05, -0.25, 0.85),
  mouth:   P(0.04, -0.12, -0.2, 0.2, 0.5, -0.8, 0.85),
  cup:     P(0.036, -0.27, -0.38, 0.0, 0.15, 2.95, 0.25, 1),
  cupLow:  P(0.036, -0.5, -0.48, -0.4, 0.15, 2.95, 0.22, 1),
  cupUp:   P(0.032, -0.1, -0.19, 0.55, 0.15, 2.9, 0.3, 1),
  craftA:  P(0.09, -0.24, -0.34, 0.6, 0.3, -0.5, 0.8),
  craftB:  P(0.05, -0.22, -0.36, 0.5, 0.1, -0.7, 0.8),
  bowA:    P(0.22, -0.3, -0.36, 0.3, 0.15, -1.45, 0.95),
  nest:    P(0.042, -0.18, -0.27, 0.25, 0.25, 2.9, 0.35, 1),
  place:   P(0.042, -0.42, -0.5, -0.35, 0.2, 2.9, 0.3, 1),
  spear:   P(0.19, -0.17, -0.31, -0.35, 0.15, -1.3, 1),
  spearUp: P(0.2, 0.0, -0.08, -0.7, 0.1, -1.3, 1),
  spearHit: P(0.08, -0.45, -0.62, 0.9, 0.05, -1.4, 1),
  climbA:  P(0.2, 0.12, -0.42, -0.35, 0.1, -0.15, 0.9),
  climbB:  P(0.22, -0.18, -0.36, 0.3, 0.1, -0.1, 0.95),
  throwBack: P(0.3, 0.05, 0.03, 0.22, 1.5, 0.05, 1),
  throwPull: P(0.31, 0.07, 0.1, 0.3, 1.5, 0.02, 1),
  throwFwd: P(0.13, -0.06, -0.52, 0.0, 1.5, 0.1, 0.3),
  swimA:   P(0.12, -0.18, -0.52, 0.1, 0.2, 0.2, 0.1),
  swimB:   P(0.38, -0.3, -0.3, 0.3, -0.5, 0.5, 0.1),
  build:   P(0.18, -0.24, -0.42, 0.5, 0.3, -0.6, 0.4),
  // gestes d'attente et de froid
  flexOpen: P(0.17, -0.17, -0.4, 0.35, 0.3, -0.7, 0.0, 0, 1.8),
  fist:    P(0.17, -0.18, -0.4, 0.4, 0.32, -1.1, 1.0),
  palmUp:  P(0.11, -0.16, -0.35, 0.35, 0.45, 2.35, 0.22),
  backUp:  P(0.11, -0.15, -0.36, 0.25, 0.42, -0.95, 0.08, 0, 1.4),
  brushA:  P(-0.03, -0.15, -0.31, 0.1, 0.95, -0.25, 0.15),
  brushB:  P(-0.1, -0.21, -0.25, 0.0, 1.05, -0.2, 0.2),
  rubA:    P(0.028, -0.17, -0.33, 0.95, 0.12, -1.52, 0.18),
  rubB:    P(0.026, -0.15, -0.37, 0.85, 0.12, -1.52, 0.18),
  blowH:   P(0.032, -0.1, -0.235, 1.1, 0.32, -1.25, 0.5, 0.6),
  // torchis : plaquer la motte paumes à plat contre le mur, puis lisser
  pressA:  P(0.1, -0.1, -0.46, 1.25, 0.15, -0.15, 0.08, 0, 1.25),
  pressB:  P(0.095, -0.1, -0.53, 1.32, 0.12, -0.15, 0.03, 0, 1.3),
  smoothA: P(0.17, -0.065, -0.52, 1.2, 0.1, -0.35, 0.05, 0, 1.1),
  smoothB: P(0.02, -0.14, -0.52, 1.2, 0.22, 0.12, 0.05, 0, 1.1),
  // cueillette : petit objet au sol
  reachLow: P(0.1, -0.43, -0.5, -0.55, 0.18, -0.35, 0.08, 0, 1.4),
  pinch:   P(0.095, -0.47, -0.53, -0.7, 0.18, -0.4, 0.62),
  insp:    P(0.07, -0.19, -0.33, 0.5, 0.42, 2.15, 0.58),
  insp2:   P(0.06, -0.175, -0.32, 0.68, 0.18, 1.65, 0.62),
  stow:    P(0.34, -0.5, -0.06, 0.4, -0.3, -1.2, 0.8),
  // charge lourde à deux mains
  liftA:   P(0.15, -0.52, -0.5, 0.3, 0.42, -1.5, 0.7),
  liftB:   P(0.13, -0.27, -0.4, 0.45, 0.45, -1.5, 0.9),
  liftC:   P(0.12, -0.22, -0.38, 0.5, 0.45, -1.5, 0.92),
  dropS:   P(0.3, -0.55, -0.2, 0.6, 0.3, -1.4, 0.8),
  // cueillir sur une branche
  pluckReach: P(0.08, -0.04, -0.55, 0.2, 0.25, -1.3, 0.12, 0, 1.3),
  pluckGrab: P(0.085, -0.045, -0.57, 0.2, 0.25, -1.3, 0.82),
  pluckTwist: P(0.1, -0.09, -0.5, 0.1, 0.3, -0.35, 0.88),
  // arracher une plante
  pullA:   P(0.07, -0.5, -0.5, 0.7, 0.2, -1.45, 0.2),
  pullGrip: P(0.07, -0.51, -0.5, 0.7, 0.2, -1.45, 1.0),
  pullTug: P(0.075, -0.44, -0.46, 0.6, 0.2, -1.45, 1.0),
  pullOut: P(0.09, -0.27, -0.37, 0.4, 0.25, -1.4, 1.0),
  shakeA:  P(0.1, -0.21, -0.4, 0.25, 0.22, -1.3, 1.0),
  shakeB:  P(0.105, -0.27, -0.41, 0.05, 0.22, -1.3, 1.0),
  // ramasser à pleines mains (terre, sable, argile, neige, gravier)
  scoopA:  P(0.045, -0.5, -0.5, -0.35, 0.12, 3.0, 0.25, 1),
  scoopB:  P(0.042, -0.56, -0.58, -0.6, 0.12, 3.0, 0.3, 1),
  scoopUp: P(0.038, -0.3, -0.4, 0.05, 0.15, 2.95, 0.3, 1),
  scoopUp2: P(0.036, -0.27, -0.38, 0.12, 0.15, 2.95, 0.32, 1),
  pour:    P(0.17, -0.34, -0.32, 0.0, -0.2, 2.2, 0.3, 0.8),
  packA:   P(0.06, -0.24, -0.38, 0.6, 0.4, -1.4, 0.5, 0.4),
  packB:   P(0.036, -0.235, -0.37, 0.65, 0.35, -1.45, 0.62, 0.5),
  // couper au couteau
  cutReady: P(0.12, -0.2, -0.5, 0.1, 0.75, -1.35, 0.95),
  sawA:    P(0.06, -0.235, -0.52, 0.05, 0.85, -1.35, 0.95),
  sawB:    P(0.1, -0.245, -0.6, 0.0, 0.8, -1.35, 0.95),
  cutThrough: P(0.0, -0.28, -0.52, -0.1, 0.95, -1.3, 0.95),
  barkA:   P(0.05, -0.06, -0.55, -0.25, 0.5, -1.4, 0.95),
  barkB:   P(0.055, -0.3, -0.52, -0.5, 0.45, -1.4, 0.95),
  // attraper un animal vif (crabe)
  stalk:   P(0.1, -0.44, -0.45, -0.3, 0.2, -0.3, 0.05, 0, 1.6),
  pounce:  P(0.09, -0.58, -0.58, -0.8, 0.2, -0.35, 0.92),
};
const L = {
  free:    M_(R.free),
  run:     M_(R.run),
  crouch:  M_(R.crouch),
  hide:    P(-0.3, -0.72, -0.25, 0.9, -0.2, 0.8, 0.5),
  empty:   P(-0.2, -0.25, -0.42, 0.5, -0.25, 0.5, 0.35),
  axe_up:  P(-0.2, -0.42, -0.3, 0.7, -0.2, 0.6, 0.5),
  cup:     M_(R.cup), cupLow: M_(R.cupLow), cupUp: M_(R.cupUp),
  craftA:  P(-0.09, -0.26, -0.36, 0.6, -0.3, 0.6, 0.85),
  craftB:  P(-0.06, -0.24, -0.35, 0.5, -0.1, 0.8, 0.85),
  press:   P(-0.06, -0.38, -0.42, 1.2, -0.1, 0.2, 0.6),
  nest:    M_(R.nest), place: M_(R.place),
  spear:   P(-0.18, -0.25, -0.5, 0.4, -0.2, -1.2, 0.9),
  climbA:  M_(R.climbA), climbB: M_(R.climbB),
  aim:     P(-0.2, -0.16, -0.58, 0.2, -0.15, 0.5, 0.3),
  swimA:   M_(R.swimA), swimB: M_(R.swimB),
  reach:   M_(R.reach),
  flexOpen: M_(R.flexOpen), fist: M_(R.fist),
  brushArm: P(-0.12, -0.2, -0.36, 0.25, -0.55, 1.25, 0.35),
  rubA:    M_(R.rubB), rubB: M_(R.rubA),
  blowH:   M_(R.blowH),
  pressA:  M_(R.pressA), pressB: M_(R.pressB),
  brace:   P(-0.16, -0.46, -0.44, -0.2, -0.2, 0.45, 0.35),
  liftA:   M_(R.liftA), liftB: M_(R.liftB), liftC: M_(R.liftC),
  dropS:   P(0.05, -0.56, -0.26, 0.6, 0.1, 1.2, 0.8),
  branch:  P(-0.1, 0.0, -0.6, 0.3, -0.2, 1.3, 0.2, 0, 1.3),
  branchHold: P(-0.1, 0.0, -0.6, 0.3, -0.2, 1.3, 0.92),
  branchPull: P(-0.1, -0.035, -0.55, 0.25, -0.2, 1.3, 0.92),
  pullA:   P(-0.03, -0.5, -0.47, 0.7, -0.2, 1.45, 0.2),
  pullGrip: P(-0.03, -0.5, -0.47, 0.7, -0.2, 1.45, 1.0),
  pullTug: P(-0.025, -0.44, -0.44, 0.6, -0.2, 1.45, 1.0),
  pullOut: P(-0.02, -0.29, -0.36, 0.4, -0.25, 1.4, 1.0),
  scoopA:  M_(R.scoopA), scoopB: M_(R.scoopB), scoopUp: M_(R.scoopUp), scoopUp2: M_(R.scoopUp2),
  pour:    P(0.09, -0.33, -0.33, 0.0, 0.25, -2.4, 0.3, 0.8),
  packA:   M_(R.packA), packB: M_(R.packB),
  hold:    P(-0.07, -0.2, -0.56, 0.2, -0.1, 1.4, 0.95),
  holdPull: P(-0.1, -0.17, -0.5, 0.3, -0.15, 1.4, 0.95),
  holdUp:  P(-0.08, -0.17, -0.4, 0.5, -0.4, 1.9, 0.9),
  trunk:   P(-0.12, -0.08, -0.55, 0.6, -0.1, 0.2, 0.3, 0, 1.4),
};
L.rest = L.free;
// l'ancienne API (game.js) désigne les poses par « R_xxx » / « L_xxx »
export const POSE = {};
for (const k in R) POSE['R_' + k] = R[k];
for (const k in L) POSE['L_' + k] = L[k];
POSE.R_empty = R.free; POSE.L_empty = L.empty;

// ------------------------------------------------------------------ matériaux
const SKIN = new THREE.Color(0xc29179), PALM = new THREE.Color(0xdcab98), KNUCK = new THREE.Color(0xb27a69);
const NAIL = new THREE.Color(0xd9b4a6), LUNULA = new THREE.Color(0xe8d2c8), NAILTIP = new THREE.Color(0xeee2d8);
const GLSL_NOISE = `
float hHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1,0,0)), f.x), mix(hHash(i + vec3(0,1,0)), hHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hHash(i + vec3(0,0,1)), hHash(i + vec3(1,0,1)), f.x), mix(hHash(i + vec3(0,1,1)), hHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 hBump(vec3 n, vec3 vp, float h, float k){ vec3 sx = dFdx(vp), sy = dFdy(vp); vec2 dh = vec2(dFdx(h), dFdy(h)) * k;
  vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g); }
`;
// peau : couleurs par sommet (paume, jointures, ongles), grain des pores en espace de repos (ne glisse pas quand
// les doigts plient), diffusion sous-cutanée en bordure
function skinMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vRestN; attribute vec3 aFk; varying vec3 vFk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vFk = aFk;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vRestN; varying vec3 vFk;' + GLSL_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // peau vivante : marbrures rosées, rougeur des phalanges et du bout des doigts, veines bleutées sur le dos de la main
        float mott = hNoise(vRest * 70.0) * 0.6 + hNoise(vRest * 190.0) * 0.4;
        diffuseColor.rgb *= 0.93 + 0.14 * mott;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.86, 0.84), smoothstep(0.55, 0.85, hNoise(vRest * 33.0 + 7.0)) * 0.5);
        float backH = smoothstep(0.2, 0.7, vRestN.y) * smoothstep(-0.095, -0.02, vRest.z) * smoothstep(0.03, -0.075, vRest.z);
        float vr = 1.0 - abs(hNoise(vRest * vec3(70.0, 30.0, 22.0)) * 2.0 - 1.0);
        float vein = smoothstep(0.9, 0.985, vr) * backH;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.86, 1.02), vein * 0.55);
        // plis des jointures sur le dos des doigts : trois ou quatre rides fines autour de chaque articulation
        float backF = smoothstep(0.05, 0.55, vFk.z), wr = 0.0;
        { float d = vFk.x; wr += exp(-d * d / 2.4e-5) * smoothstep(0.35, 1.0, 0.5 + 0.5 * sin(d * 1900.0 + 1.0)); }
        { float d = vFk.y; wr += exp(-d * d / 1.4e-5) * smoothstep(0.35, 1.0, 0.5 + 0.5 * sin(d * 2300.0 + 2.0)) * 0.8; }
        wr *= backF;
        diffuseColor.rgb *= 1.0 - 0.2 * wr;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float pore = hNoise(vRest * 520.0) * 0.55 + hNoise(vRest * 1500.0) * 0.45;
        // film gras : plus brillant sur les phalanges et le dos, plus mat dans les plis
        roughnessFactor = clamp(roughnessFactor + (pore - 0.5) * 0.1 - 0.06 * smoothstep(0.3, 0.9, vRestN.y), 0.28, 0.9);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = hBump(normal, -vViewPosition, pore - wr * 1.4 + vein * 0.35, 0.00012);`)
      .replace('#include <opaque_fragment>', `
        vec3 Vv = normalize(vViewPosition);
        float rim = pow(1.0 - abs(dot(Vv, normal)), 2.0);
        vec3 skinLit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        // diffusion sous-cutanée : bord rougi proportionnel à la lumière reçue (rien dans le noir)
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.32, 0.2) * rim * 0.3 * skinLit;
        #if NUM_DIR_LIGHTS > 0
          vec3 Ldir = directionalLights[0].direction; vec3 Lc = directionalLights[0].color;
          float ndl = dot(normal, Ldir);
          // la lumière « mord » dans l'ombre au terminateur, teintée de sang
          float wrapL = max(0.0, (ndl + 0.45) / 1.45) - max(0.0, ndl);
          outgoingLight += diffuseColor.rgb * vec3(0.85, 0.3, 0.2) * wrapL * Lc * 0.28;
          // doigts à contre-jour : la lumière traverse les chairs fines (lueur rouge-orangée)
          float thru = pow(max(0.0, dot(-Vv, Ldir)), 4.0) * (1.0 - abs(ndl)) ;
          outgoingLight += vec3(0.9, 0.32, 0.16) * diffuseColor.rgb * thru * Lc * 0.4;
        #endif
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'skin4';
  return m;
}
const CLOTH = {
  laine: { color: 0x47412f, rough: 0.97, bump: 0.0011, glsl: `
    vec2 kq = vec2(vCl.x * 54.0, vCl.y * 165.0);
    float kc = fract(kq.x), kr = fract(kq.y + abs(kc - 0.5) * 1.1);
    float st = smoothstep(0.0, 0.3, kr) * smoothstep(1.0, 0.55, kr) * smoothstep(0.0, 0.2, kc) * smoothstep(1.0, 0.8, kc);
    float fz = hNoise(vRest * 900.0);
    clothH = st * 0.8 + fz * 0.2;
    diffuseColor.rgb *= 0.6 + 0.48 * st + 0.08 * fz;` },
  veste: { color: 0x5b3a22, rough: 0.6, bump: 0.0006, glsl: `
    float gr = hNoise(vRest * 420.0) * 0.6 + hNoise(vRest * 1300.0) * 0.4;
    float seam = 1.0 - smoothstep(0.004, 0.008, abs(vCl.x - 0.22));
    float stitch = seam * step(0.45, fract(vCl.y * 110.0));
    float wr = hNoise(vec3(vCl.x * 9.0, vCl.y * 34.0, 0.0));
    clothH = gr * 0.5 + wr * 0.9 - seam * 0.6;
    diffuseColor.rgb *= 0.78 + 0.32 * gr + 0.12 * wr - seam * 0.25;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.44, 0.33), stitch * 0.85);` },
  pelisse: { color: 0x3b2a1b, rough: 1, bump: 0.0014, glsl: `
    float fs = hNoise(vec3(vCl.x * 150.0, vCl.y * 20.0, 0.0)) * 0.7 + hNoise(vRest * 650.0) * 0.3;
    clothH = fs;
    diffuseColor.rgb *= 0.5 + 0.75 * fs;` },
  gant: { color: 0x6e4b2f, rough: 0.68, bump: 0.0005, glsl: `
    float gr = hNoise(vRest * 520.0) * 0.6 + hNoise(vRest * 1500.0) * 0.4;
    clothH = gr; diffuseColor.rgb *= 0.8 + 0.32 * gr;` },
};
function clothMaterial(kind) {
  const C = CLOTH[kind];
  const m = new THREE.MeshStandardMaterial({ color: C.color, roughness: C.rough, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCl; varying vec2 vCl; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCl = aCl; vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCl; varying vec3 vRest;' + GLSL_NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat clothH = 0.0;\n' + C.glsl)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = hBump(normal, -vViewPosition, clothH, ${C.bump.toFixed(5)});`);
  };
  return m;
}

// ------------------------------------------------------------------ construction de géométrie
class GB {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.cl = []; this.fk = []; this.ix = []; this.v = new THREE.Vector3(); this.o = {}; }
  get count() { return this.p.length / 3; }
  push(o, M) {
    const v = this.v.set(o.x, o.y, o.z); if (M) v.applyMatrix4(M);
    this.p.push(v.x, v.y, v.z);
    if (o.col) this.c.push(o.col.r, o.col.g, o.col.b);
    if (o.b0 !== undefined) { this.si.push(o.b0, o.b1, 0, 0); this.sw.push(1 - o.w, o.w, 0, 0); }
    if (o.u !== undefined) this.cl.push(o.u, o.s);
    if (o.fk) { this.fk.push(o.fk[0], o.fk[1], o.fk[2]); o.fk = null; } else this.fk.push(9, 9, 0);
    return this.count - 1;
  }
  quad(a, b, c, d, dir) { if (dir < 0) this.ix.push(a, d, b, b, d, c); else this.ix.push(a, b, d, b, c, d); }
  // anneaux le long de l'axe z local (dir -1 : vers les doigts, +1 : vers le coude) ; pt(s, angle, o) remplit le sommet
  tube(M, ss, n, dir, pt, apex, seam) {
    const base = this.count, cols = seam ? n + 1 : n, o = this.o;
    for (const s of ss) for (let j = 0; j < cols; j++) { if (seam) { o.u = j / n; o.s = s; } pt(s, j / n * TAU, o); this.push(o, M); }
    const rows = ss.length, nx = (j) => seam ? j + 1 : (j + 1) % n;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n; j++) this.quad(base + i * cols + j, base + i * cols + nx(j), base + (i + 1) * cols + nx(j), base + (i + 1) * cols + j, dir);
    if (apex !== undefined) {
      if (seam) { o.u = 0.5; o.s = apex; }
      pt(apex, -1, o); const ap = this.push(o, M), last = base + (rows - 1) * cols;
      for (let j = 0; j < n; j++) { const a = last + j, b = last + nx(j); if (dir < 0) this.ix.push(a, ap, b); else this.ix.push(a, b, ap); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.si.length) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); }
    if (this.cl.length) g.setAttribute('aCl', new THREE.Float32BufferAttribute(this.cl, 2));
    if (this.fk.length === this.p.length) g.setAttribute('aFk', new THREE.Float32BufferAttribute(this.fk, 3));
    g.setIndex(this.ix); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

// proportions (mètres) : position de la jointure, longueur des 3 phalanges, rayon
// main d'adulte large : ~86 mm aux jointures, doigts de ~21 mm
const HW = 1.17, FR = 1.12;
const FING = [
  { x: -0.0272 * HW, z: -0.086, l: [0.044, 0.027, 0.021], r: 0.0094 * FR },
  { x: -0.0089 * HW, z: -0.089, l: [0.049, 0.031, 0.022], r: 0.0097 * FR },
  { x: 0.0102 * HW, z: -0.087, l: [0.046, 0.030, 0.022], r: 0.0092 * FR },
  { x: 0.0276 * HW, z: -0.0815, l: [0.036, 0.022, 0.020], r: 0.0082 * FR },
];
const THUMB = { p: [-0.021 * 1.15, -0.009, -0.01], l: [0.043, 0.032, 0.026], r: 0.011 * 1.1 };
// section de l'avant-bras (ellipse) le long de l'axe du coude
const armRx = (s) => 1.09 * 0.0262 + 0.0148 * smooth(0.01, 0.22, s) + 0.003 * smooth(0.25, 0.36, s) - (s < 0 ? 0.003 * smooth(0, -0.014, s) : 0);
const armRy = (s) => 0.0152 + 0.0185 * smooth(0.015, 0.24, s) - (s < 0 ? 0.002 * smooth(0, -0.014, s) : 0);
const armOy = (s) => lerp(-0.003, 0.0025, smooth(0, 0.3, s));
const FORE_LEN = 0.4;

function buildArm(side, mat) {
  const bones = [];
  const bone = (parent, x, y, z, rx = 0, ry = 0, rz = 0) => { const b = new THREE.Bone(); b.position.set(x, y, z); b.rotation.set(rx, ry, rz, 'YXZ'); if (parent) parent.add(b); bones.push(b); return b; };
  const hand = bone(null, 0, 0, 0);
  const fore = bone(hand, 0, 0, 0);
  const tRest = [-0.32, 0.34 * side, 0.95 * side];
  const t0 = bone(hand, THUMB.p[0] * side, THUMB.p[1], THUMB.p[2], ...tRest);
  const t1 = bone(t0, 0, 0, -THUMB.l[0]), t2 = bone(t1, 0, 0, -THUMB.l[1]);
  const fingers = FING.map(F => {
    const fan = -F.x * side * 1.15;
    const k = bone(hand, F.x * side, -0.001, F.z, 0, fan, 0);
    const j = bone(k, 0, 0, -F.l[0]), d = bone(j, 0, 0, -F.l[1]);
    return { k, j, d, fan };
  });
  hand.updateMatrixWorld(true);
  const G = new GB(), col = new THREE.Color();

  // --- paume : superellipsoïde déformée (dos voûté, éminences thénar/hypothénar, creux de la paume)
  {
    const sg = new THREE.SphereGeometry(1, 28, 20); sg.rotateZ(Math.PI / 2);
    const pp = sg.attributes.position, base = G.count, o = {};
    for (let i = 0; i < pp.count; i++) {
      // projection radiale de la sphère sur une « boîte arrondie » (|x|^n + |y|^n + |z|^n = 1) : lisse, sans arête
      let x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
      const n = 2.7, f = Math.pow(Math.pow(Math.abs(x), n) + Math.pow(Math.abs(y), n) + Math.pow(Math.abs(z), n), -1 / n);
      const sx = x * f, sy = y * f, sz = z * f;
      const t = (1 - sz) / 2, xs = sx * side;            // t : 0 poignet → 1 jointures ; xs < 0 côté pouce
      const hx = HW * lerp(0.03, 0.0395, smooth(0, 0.65, t)) * (1 + 0.24 * Math.pow(Math.max(0, -xs), 1.6) * gauss(t - 0.34, 0.24));
      const under = Math.max(0, -sy);
      let py = sy >= 0 ? sy * (0.0118 + 0.0034 * (1 - sx * sx)) : sy * 0.0138;
      // éminence thénar (base du pouce) et hypothénar, creux de la paume
      py -= under * (0.0095 * Math.exp(-((xs + 0.62) ** 2) / 0.18 - ((sz - 0.35) ** 2) / 0.3) + 0.0038 * Math.exp(-((xs - 0.72) ** 2) / 0.1 - ((sz - 0.1) ** 2) / 0.5));
      py += under * 0.0028 * Math.exp(-(xs * xs) / 0.2 - ((sz + 0.05) ** 2) / 0.25);
      // coussinets sous les jointures
      py -= under * 0.0022 * smooth(-0.55, -0.85, sz);
      o.x = sx * hx + 0.001 * side; o.y = py - 0.0035; o.z = -0.047 + sz * 0.046;
      col.copy(SKIN).lerp(PALM, smooth(0.15, -0.55, sy) * 0.9);
      if (sy > 0.3) col.lerp(KNUCK, smooth(-0.6, -0.95, sz) * 0.35 * sy);
      // plis de la paume (ligne de cœur, ligne de vie)
      if (sy < -0.4) { const cr = gauss(sz + 0.38 + 0.22 * xs, 0.045) + gauss(sz - 0.05 - 0.55 * (xs + 0.4), 0.05) * smooth(0.4, -0.1, xs); col.multiplyScalar(1 - 0.1 * Math.min(1, cr)); }
      o.col = col;
      let bf = 0, bd = 1e9; FING.forEach((F, f2) => { const d = Math.abs(o.x - F.x * side); if (d < bd) { bd = d; bf = f2; } });
      o.b0 = 0; o.b1 = 5 + bf * 3; o.w = smooth(-0.55, -1, sz) * 0.45;
      // le bord côté pouce suit un peu le métacarpien du pouce
      if (xs < -0.5 && sz > -0.4 && sy < 0.3) { o.b1 = 2; o.w = smooth(-0.5, -0.95, xs) * smooth(0.3, -0.4, sy) * 0.35; }
      G.push(o);
    }
    for (const k of sg.index.array) G.ix.push(base + k);
  }

  // --- doigts : un tube continu par doigt, 3 os, articulations renflées, pulpe, ongle
  FING.forEach((F, i) => {
    const M = fingers[i].k.matrixWorld, r = F.r, j1 = F.l[0], j2 = F.l[0] + F.l[1], Lf = j2 + F.l[2], capS = Lf - r * 0.95, B0 = 5 + 3 * i;
    const ss = [-0.026, -0.022, -0.014, -0.006, 0.0];
    for (const [a, b] of [[0, j1], [j1, j2]]) for (const f of [0.2, 0.42, 0.62, 0.82, 1]) ss.push(a + (b - a) * f);
    for (const f of [0.25, 0.5, 0.75, 1]) ss.push(j2 + (capS - j2) * f);
    for (const k of [1, 2, 3]) ss.push(capS + (Lf - capS) * Math.sin(k / 4 * Math.PI / 2));
    const prof = (s) => {
      let Rr = r * (1 - 0.16 * clamp(s / Lf, 0, 1));
      Rr *= 1 + 0.1 * gauss(s - 0.002, r * 1.1) + 0.06 * gauss(s - j1, r * 0.9) + 0.035 * gauss(s - j2, r * 0.8);
      if (s < 0) Rr *= (1 + 0.2 * smooth(0, -0.014, s)) * (0.25 + 0.75 * smooth(-0.027, -0.019, s));
      if (s > capS) { const u = Math.min(1, (s - capS) / (Lf - capS)); Rr *= Math.sqrt(Math.max(0, 1 - u * u)); }
      return Rr;
    };
    const pt = (s, a, o) => {
      const Rr = prof(s), ca = a < 0 ? 0 : Math.cos(a), sa = a < 0 ? 0 : Math.sin(a);
      const pad = s > j2 ? 0.12 * Math.sin(clamp((s - j2) / (Lf - j2), 0, 1) * Math.PI) : 0;
      o.x = ca * Rr * 1.07; o.y = sa * Rr * (sa > 0 ? 0.86 : 0.97 + pad) - (s < 0 ? 0.002 * smooth(0, -0.02, s) : 0); o.z = -s;
      if (s < 0.004) { o.b0 = 0; o.b1 = B0; o.w = smooth(-0.017, 0.004, s); }
      else if (s < (j1 + j2) / 2) { o.b0 = B0; o.b1 = B0 + 1; o.w = smooth(j1 - r * 0.95, j1 + r * 0.95, s); }
      else { o.b0 = B0 + 1; o.b1 = B0 + 2; o.w = smooth(j2 - r * 0.85, j2 + r * 0.85, s); }
      col.copy(SKIN);
      if (sa < 0) col.lerp(PALM, smooth(0, -0.7, sa) * 0.85);
      else col.lerp(KNUCK, (gauss(s - 0.002, r) * 0.55 + gauss(s - j1, r) * 0.45 + gauss(s - j2, r) * 0.3) * sa);
      if (sa < -0.2) { const cr = gauss(s - j1 - r * 0.2, r * 0.32) + gauss(s - j2 - r * 0.1, r * 0.32) + gauss(s + 0.004, r * 0.35); col.multiplyScalar(1 - 0.16 * Math.min(1, cr)); }
      o.col = col; o.fk = [s - j1, s - j2, sa];
    };
    G.tube(M, ss, 10, -1, pt, Lf);
    // ongle : coque légèrement bombée, lunule claire à la base, bord libre blanchi
    const sN0 = j2 + F.l[2] * 0.36, sN1 = Lf - r * 0.3, rows = 4, cols = 5, nb = G.count, o = {};
    for (let a = 0; a < rows; a++) {
      const s = lerp(sN0, sN1, a / (rows - 1)), Rr = prof(s);
      for (let b = 0; b < cols; b++) {
        const ang = lerp(0.3, 0.7, b / (cols - 1)) * Math.PI;
        o.x = Math.cos(ang) * Rr * 1.07 * 1.05; o.y = Math.sin(ang) * Rr * 0.86 * 1.1; o.z = -s;
        o.col = a === 0 ? LUNULA : a === rows - 1 ? NAILTIP : NAIL; o.b0 = B0 + 2; o.b1 = B0 + 2; o.w = 0;
        G.push(o, M);
      }
    }
    for (let a = 0; a < rows - 1; a++) for (let b = 0; b < cols - 1; b++) G.quad(nb + a * cols + b, nb + a * cols + b + 1, nb + (a + 1) * cols + b + 1, nb + (a + 1) * cols + b, -1);
  });

  // --- pouce : métacarpien épais (éminence thénar), 2 phalanges, ongle
  {
    const M = t0.matrixWorld, r = THUMB.r, j1 = THUMB.l[0], j2 = j1 + THUMB.l[1], Lt = j2 + THUMB.l[2], capS = Lt - r * 0.9;
    const ss = [-0.007, -0.004, 0.001, 0.008, 0.016, 0.024, 0.033];
    for (const f of [0, 0.25, 0.5, 0.75, 1]) ss.push(j1 + (j2 - j1) * f);
    for (const f of [0.3, 0.6, 1]) ss.push(j2 + (capS - j2) * f);
    for (const k of [1, 2, 3]) ss.push(capS + (Lt - capS) * Math.sin(k / 4 * Math.PI / 2));
    const prof = (s) => {
      let Rr = r * (1 - 0.1 * clamp(s / Lt, 0, 1)) * (1 + 0.18 * (1 - smooth(0.005, j1 * 0.8, s))) * (0.2 + 0.8 * smooth(-0.008, 0.004, s));
      Rr *= 1 + 0.07 * gauss(s - j1, r) + 0.04 * gauss(s - j2, r * 0.9);
      if (s > capS) { const u = Math.min(1, (s - capS) / (Lt - capS)); Rr *= Math.sqrt(Math.max(0, 1 - u * u)); }
      return Rr;
    };
    const pt = (s, a, o) => {
      const Rr = prof(s), ca = a < 0 ? 0 : Math.cos(a), sa = a < 0 ? 0 : Math.sin(a);
      o.x = ca * Rr * 1.05; o.y = sa * Rr * (sa > 0 ? 0.88 : 1.02); o.z = -s;
      if (s < j1 * 0.5) { o.b0 = 0; o.b1 = 2; o.w = smooth(-0.006, 0.02, s); }
      else if (s < (j1 + j2) / 2) { o.b0 = 2; o.b1 = 3; o.w = smooth(j1 - r, j1 + r, s); }
      else { o.b0 = 3; o.b1 = 4; o.w = smooth(j2 - r * 0.9, j2 + r * 0.9, s); }
      col.copy(SKIN);
      if (sa < 0) col.lerp(PALM, smooth(0, -0.7, sa) * 0.8); else col.lerp(KNUCK, (gauss(s - j1, r) * 0.4 + gauss(s - j2, r) * 0.3) * sa);
      o.col = col; if (s > j1 * 0.6) o.fk = [s - j1, s - j2, sa];
    };
    G.tube(M, ss, 10, -1, pt, Lt);
    const sN0 = j2 + THUMB.l[2] * 0.33, sN1 = Lt - r * 0.3, rows = 4, cols = 5, nb = G.count, o = {};
    for (let a = 0; a < rows; a++) {
      const s = lerp(sN0, sN1, a / (rows - 1)), Rr = prof(s);
      for (let b = 0; b < cols; b++) {
        const ang = lerp(0.28, 0.72, b / (cols - 1)) * Math.PI;
        o.x = Math.cos(ang) * Rr * 1.05 * 1.05; o.y = Math.sin(ang) * Rr * 0.88 * 1.1; o.z = -s;
        o.col = a === 0 ? LUNULA : a === rows - 1 ? NAILTIP : NAIL; o.b0 = 4; o.b1 = 4; o.w = 0;
        G.push(o, M);
      }
    }
    for (let a = 0; a < rows - 1; a++) for (let b = 0; b < cols - 1; b++) G.quad(nb + a * cols + b, nb + a * cols + b + 1, nb + (a + 1) * cols + b + 1, nb + (a + 1) * cols + b, -1);
  }

  // --- avant-bras : du poignet vers le coude (axe +z de l'os « fore »), muscle brachio-radial, tête de l'ulna
  {
    const ss = [-0.014, -0.004, 0.006, 0.018, 0.032, 0.05, 0.075, 0.1, 0.13, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, FORE_LEN];
    G.tube(null, ss, 18, 1, (s, a, o) => {
      const ca = Math.cos(a), sa = Math.sin(a), xs = ca * side;
      const bulge = 1 + 0.08 * smooth(0.12, 0.22, s) * Math.max(0, -xs) * Math.max(0, sa) + 0.12 * gauss(s - 0.014, 0.012) * Math.max(0, xs) * Math.max(0, sa);
      o.x = ca * armRx(s) * bulge; o.y = sa * armRy(s) * (sa > 0 ? 1 : 1.06) * bulge + armOy(s); o.z = s;
      o.b0 = 0; o.b1 = 1; o.w = smooth(-0.01, 0.028, s);
      col.copy(SKIN); if (sa < 0) col.lerp(PALM, (0.3 + 0.35 * (1 - smooth(0.0, 0.08, s))) * -sa); o.col = col;
    });
  }

  const geo = G.geometry();
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(hand);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  return { mesh, hand, fore, thumb: { k: t0, j: t1, d: t2, rest: tRest }, fingers };
}

// manche de la tenue : tube rigide accroché à l'os de l'avant-bras
function sleeveGeo(kind, side) {
  const G = new GB();
  const tuck = (s) => [armRx(s) * 0.96, armRy(s) * 0.96, armOy(s)];
  if (kind === 'laine') {
    const ss = [0.108, 0.111, 0.118, 0.128, 0.14, 0.151, 0.158, 0.17, 0.19, 0.215, 0.24, 0.265, 0.29, 0.31, 0.33];
    G.tube(null, ss, 28, 1, (s, a, o) => {
      const ca = Math.cos(a), sa = Math.sin(a), roll = gauss(s - 0.134, 0.017);
      const rib = 1 + 0.04 * Math.sin(a * 18) * roll;
      const fold = 1 + 0.03 * Math.sin(s * 140 + a * 2 + side) * smooth(0.16, 0.2, s);
      let rx = (0.046 + 0.009 * smooth(0.15, 0.33, s) + 0.009 * roll) * rib * fold, ry = (0.04 + 0.012 * smooth(0.15, 0.33, s) + 0.009 * roll) * rib * fold;
      let oy = 0.002; if (s < 0.112) { const [tx, ty, to] = tuck(s); rx = tx; ry = ty; oy = to; }
      o.x = ca * rx; o.y = sa * ry + oy; o.z = s;
    }, undefined, true);
  } else if (kind === 'veste') {
    const ss = [0.03, 0.034, 0.042, 0.055, 0.066, 0.08, 0.1, 0.125, 0.15, 0.18, 0.21, 0.24, 0.27, 0.3, 0.33];
    G.tube(null, ss, 26, 1, (s, a, o) => {
      const ca = Math.cos(a), sa = Math.sin(a), hem = gauss(s - 0.052, 0.012);
      const crease = 1 + 0.035 * Math.sin(s * 210 + Math.sin(a * 3) * 1.5) * smooth(0.06, 0.1, s) * (1 - smooth(0.16, 0.22, s));
      let rx = (0.041 + 0.016 * smooth(0.04, 0.33, s) + 0.004 * hem) * crease, ry = (0.035 + 0.019 * smooth(0.04, 0.33, s) + 0.004 * hem) * crease;
      let oy = 0.002; if (s < 0.035) { const [tx, ty, to] = tuck(s); rx = tx; ry = ty; oy = to; }
      o.x = ca * rx; o.y = sa * ry + oy; o.z = s;
    }, undefined, true);
  } else if (kind === 'pelisse') {
    const ss = [0.04, 0.044, 0.052, 0.065, 0.08, 0.1, 0.125, 0.15, 0.18, 0.21, 0.24, 0.27, 0.3, 0.33];
    G.tube(null, ss, 30, 1, (s, a, o) => {
      const ca = Math.cos(a), sa = Math.sin(a);
      const lump = 1 + 0.05 * Math.sin(a * 7 + s * 60 + side) * Math.sin(a * 3 - s * 40) + 0.03 * Math.sin(a * 13 + s * 90);
      let rx = (0.05 + 0.018 * smooth(0.05, 0.33, s)) * lump, ry = (0.045 + 0.02 * smooth(0.05, 0.33, s)) * lump;
      let oy = 0.003; if (s < 0.046) { const [tx, ty, to] = tuck(s); rx = tx; ry = ty; oy = to; }
      o.x = ca * rx; o.y = sa * ry + oy; o.z = s;
    }, undefined, true);
  } else if (kind === 'gant') {
    const ss = [-0.006, -0.002, 0.012, 0.03, 0.05, 0.066, 0.072];
    G.tube(null, ss, 22, 1, (s, a, o) => {
      const ca = Math.cos(a), sa = Math.sin(a), fl = smooth(0.0, 0.07, s);
      let rx = armRx(s) * (1.03 + 0.28 * fl), ry = armRy(s) * (1.05 + 0.38 * fl);
      if (s < -0.003) { rx = armRx(s) * 0.97; ry = armRy(s) * 0.97; }
      o.x = ca * rx; o.y = sa * ry + armOy(s); o.z = s;
    }, undefined, true);
  }
  return G.geometry();
}
// touffes de poils du revers de la pelisse
function furTufts(side) {
  const N = 200, pos = [], nor = [], colr = [], ix = [], dark = new THREE.Color(0x35261a), tip = new THREE.Color(0x7a5c3e);
  let seed = 7 + side * 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    const a = rnd() * TAU, s = 0.04 + rnd() * 0.03, ca = Math.cos(a), sa = Math.sin(a);
    const bx = ca * 0.05, by = sa * 0.045 + 0.003, len = 0.007 + rnd() * 0.009;
    const dx = ca * 0.45 + (rnd() - 0.5) * 0.4, dy = sa * 0.45 + (rnd() - 0.5) * 0.4, dz = -0.9 - rnd() * 0.3;
    const dl = Math.hypot(dx, dy, dz), w = 0.0035 + rnd() * 0.002, b = pos.length / 3;
    const tx = -sa, ty = ca; // tangente autour du revers
    pos.push(bx - tx * w, by - ty * w, s, bx + tx * w, by + ty * w, s, bx + ca * w * 0.8, by + sa * w * 0.8, s - w, bx + dx / dl * len, by + dy / dl * len, s + dz / dl * len);
    for (let k = 0; k < 4; k++) { nor.push(ca, sa, -0.2); const c = k === 3 ? tip : dark; colr.push(c.r, c.g, c.b); }
    ix.push(b, b + 1, b + 3, b + 1, b + 2, b + 3, b + 2, b, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(ix); return g;
}
// bras : cylindre unitaire (le long de +z) mis à l'échelle entre le coude et l'épaule
function upperGeo(kind) {
  const G = new GB(), r = kind === 'pelisse' ? 0.072 : kind === 'veste' ? 0.06 : 0.058;
  G.tube(null, [0, 0.08, 0.3, 0.6, 0.85, 1], 18, 1, (s, a, o) => {
    const bul = 1 + 0.12 * gauss(s - 0.05, 0.1) + (kind === 'pelisse' ? 0.04 * Math.sin(a * 7 + s * 9) : 0.02 * Math.sin(a * 3 + s * 12));
    o.x = Math.cos(a) * r * bul; o.y = Math.sin(a) * r * 0.92 * bul; o.z = s;
  }, undefined, true);
  return G.geometry();
}

// ------------------------------------------------------------------ mains
export class Hands {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.cam = new THREE.PerspectiveCamera(58, 1, 0.02, 10);
    this.cam.layers.set(L_VIEW);
    this.skinMat = skinMaterial();
    this.cloth = { laine: clothMaterial('laine'), veste: clothMaterial('veste'), pelisse: clothMaterial('pelisse'), gant: clothMaterial('gant') };
    this.tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    this.R = this.makeArm(1); this.L = this.makeArm(-1);
    this.curR = R.hide.clone(); this.curL = L.hide.clone();
    this.baseR = 'R_empty'; this.baseL = 'L_rest';
    this.action = null;
    this.held = null; this.heldId = null;
    this.lagX = 0; this.lagY = 0; this.lagVX = 0; this.lagVY = 0;
    this.walk = 0; this.run = 0; this.crouchK = 0; this.airK = 0; this.coldK = 0; this.landK = 0;
    this.idleT = 0; this.nextIdle = 5 + Math.random() * 5; this.warmT = 0;
    this.camPitch = 0; this.camDip = 0; this.camVP = 0; this.camVD = 0; this.camHold = null;
    this.xs = 1; this.t = 0; this.outfit = null; this.onFx = null;
    this._w = V(0, 0, 0); this._s = V(0, 0, 0); this._d = V(0, 0, 0); this._e = V(0, 0, 0); this._f = V(0, 0, 0); this._pl = V(0, 0, 0);
    this._q = new THREE.Quaternion(); this._qi = new THREE.Quaternion(); this._o = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
    this.tmpR = R.free.clone(); this.tmpL = L.free.clone(); this.tmpA = R.free.clone(); this.tmpB = R.free.clone();
    this.extra = new THREE.Group(); this.root.add(this.extra); // accessoires d'animation (planchette, nid, braise, poisson, motte…)
    this.makeProps();
    this.setOutfit({});
    this.root.traverse(o => { o.layers.set(L_VIEW); o.frustumCulled = false; });
    this.flame = null;
  }
  makeArm(side) {
    const A = buildArm(side, this.skinMat);
    const root = new THREE.Group(); root.rotation.order = 'YXZ'; root.add(A.mesh);
    const grip = new THREE.Group(); grip.position.set(0, -0.032, -0.075); A.hand.add(grip);
    const sleeve = new THREE.Group(); A.fore.add(sleeve);
    const upper = new THREE.Mesh(upperGeo('laine'), this.cloth.laine); upper.frustumCulled = false;
    this.root.add(root, upper);
    return { root, mesh: A.mesh, hand: A.hand, fore: A.fore, fingers: A.fingers, thumb: A.thumb, grip, sleeve, upper, side };
  }
  // tenue : manches (laine par défaut, veste, pelisse) et gants
  setOutfit(worn) {
    const body = worn.corps === 'pelisse' ? 'pelisse' : worn.corps === 'veste' ? 'veste' : 'laine', gloves = worn.mains === 'gants';
    const key = body + (gloves ? '+g' : '');
    if (key === this.outfit) return;
    this.outfit = key;
    for (const arm of [this.R, this.L]) {
      for (const c of [...arm.sleeve.children]) { arm.sleeve.remove(c); c.geometry.dispose(); }
      const add = (g, m) => { const o = new THREE.Mesh(g, m); o.layers.set(L_VIEW); o.frustumCulled = false; arm.sleeve.add(o); };
      add(sleeveGeo(body, arm.side), this.cloth[body]);
      if (body === 'pelisse') add(furTufts(arm.side), this.tuftMat);
      if (gloves) add(sleeveGeo('gant', arm.side), this.cloth.gant);
      arm.upper.geometry.dispose(); arm.upper.geometry = upperGeo(body); arm.upper.material = this.cloth[body];
      arm.mesh.material = gloves ? this.cloth.gant : this.skinMat;
    }
  }
  makeProps() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a7650, roughness: 0.9 });
    // planchette d'archet à feu, fuseau, nid d'amadou, braise
    this.board = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.018, 0.07), wood);
    this.board.position.set(-0.02, -0.46, -0.48); this.board.rotation.set(0.15, 0.1, 0);
    this.spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.8 }));
    this.spindle.position.set(0.04, -0.34, -0.47);
    this.nest = new THREE.Group();
    const fib = new THREE.MeshStandardMaterial({ color: 0x8b7d4a, roughness: 1 });
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.028 + Math.random() * 0.012, 0.0035, 4, 10, Math.PI * (1 + Math.random())), fib);
      s.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); this.nest.add(s);
    }
    this.emberMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ember = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), this.emberMat);
    this.nest.add(this.ember);
    this.glowSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite('glow'), color: 0xff7a2a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glowSpr.scale.setScalar(0.12); this.nest.add(this.glowSpr);
    // fumée locale de la friction
    const N = 40, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.smokeU = { uT: { value: 0 }, uAmt: { value: 0 }, uMap: { value: softSprite('smoke') }, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp };
    this.smoke = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.smokeU, transparent: true, depthWrite: false,
      vertexShader: `attribute float aSeed; uniform float uT, uAmt; varying float vA;
        void main(){ float t = fract(uT * 0.35 + aSeed); vec3 p = vec3(sin(aSeed*40.0 + uT)*0.02*t, t * 0.22, cos(aSeed*30.0)*0.02*t);
          vA = (1.0 - t) * smoothstep(0.0, 0.1, t) * uAmt * 0.55; vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (40.0 + t * 160.0) * (0.3 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying float vA; ${POST_LIN} void main(){ vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(postLin(vec3(0.78, 0.76, 0.72), 1.0), c.a * vA); }`,
    }));
    this.smoke.position.set(0.04, -0.45, -0.47);
    for (const o of [this.board, this.spindle, this.nest, this.smoke]) { o.visible = false; this.extra.add(o); }
    this.fishProp = itemModel('poisson'); this.fishProp.visible = false; this.extra.add(this.fishProp);
    // motte de matière ramassée à pleines mains (terre, sable, argile, neige, gravier, tourbe)
    {
      const sg = new THREE.SphereGeometry(0.05, 18, 10, 0, TAU, 0, Math.PI / 2), p = sg.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.18 * Math.sin(x * 140 + z * 90) * Math.sin(z * 120 - x * 60); p.setXYZ(i, x * n, y * 0.62 * n, z * n * 0.85); }
      sg.computeVertexNormals();
      this.moundMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 });
      this.mound = new THREE.Mesh(sg, this.moundMat); this.mound.visible = false; this.extra.add(this.mound);
    }
    // grains qui tombent des mains / mottes secouées / feuilles : particules en espace caméra
    {
      const N = 90; this.grainN = N; this.grainI = 0;
      this.gPos = new Float32Array(N * 3); this.gVel = new Float32Array(N * 3); this.gLife = new Float32Array(N); this.gCol = new Float32Array(N * 3); this.gSize = new Float32Array(N);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.gPos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aCol', new THREE.BufferAttribute(this.gCol, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aLife', new THREE.BufferAttribute(this.gLife, 1).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSize', new THREE.BufferAttribute(this.gSize, 1));
      this.grains = new THREE.Points(g, new THREE.ShaderMaterial({
        uniforms: { uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp, uPx: { value: 600 } }, transparent: true, depthWrite: false,
        vertexShader: `attribute vec3 aCol; attribute float aLife, aSize; uniform float uPx; varying vec3 vC; varying float vA;
          void main(){ vC = aCol; vA = clamp(aLife * 3.0, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aLife > 0.0 ? aSize * uPx / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec3 vC; varying float vA; ${POST_LIN} void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard;
            gl_FragColor = vec4(postLin(vC * (1.1 - r * 1.6), 1.0), vA); }`,
      }));
      this.grains.frustumCulled = false; this.extra.add(this.grains);
    }
    // buée du souffle dans les mains (par temps froid)
    {
      const N = 24; this.puffN = N; this.puffI = 0;
      this.pPos = new Float32Array(N * 3); this.pVel = new Float32Array(N * 3); this.pAge = new Float32Array(N).fill(9);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aAge', new THREE.BufferAttribute(this.pAge, 1).setUsage(THREE.DynamicDrawUsage));
      this.puffU = { uMap: { value: softSprite('smoke') }, uAmt: { value: 1 }, uPx: { value: 600 }, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp };
      this.puffs = new THREE.Points(g, new THREE.ShaderMaterial({
        uniforms: this.puffU, transparent: true, depthWrite: false,
        vertexShader: `attribute float aAge; uniform float uPx; varying float vA;
          void main(){ vA = aAge < 1.6 ? (1.0 - aAge / 1.6) * smoothstep(0.0, 0.15, aAge) : 0.0; vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = vA > 0.0 ? (0.05 + aAge * 0.09) * uPx / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform sampler2D uMap; uniform float uAmt; varying float vA; ${POST_LIN} void main(){ vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(postLin(vec3(0.9, 0.92, 0.95), 1.0), c.a * vA * uAmt * 0.6); }`,
      }));
      this.puffs.frustumCulled = false; this.extra.add(this.puffs);
    }
    this.prop = null; this.propMode = null;
  }
  // ------------------------------------------------------------------ objets tenus
  setHeld(id) {
    if (this.heldId === id) return;
    if (this.held) { this.R.grip.remove(this.held); this.held = null; }
    this.heldId = id;
    if (id) {
      const m = itemModel(id);
      const H = {
        hache: [0.1, 0, 0, 0, 0, Math.PI / 2], couteau: [0.0, 0, 0.0, 0, 0, Math.PI / 2], epieu: [0.75, 0, 0, 0, 0, Math.PI / 2],
        torche: [0.12, 0, 0, 0, 0, Math.PI / 2], archet: [0, 0, 0, 0, Math.PI / 2, 0],
        pic: [0.12, 0, 0, 0, 0, Math.PI / 2], pelle: [0.3, 0, 0, 0, 0, Math.PI / 2],
      }[id] || [0, 0, 0, 0, 0, 0];
      // l'axe du manche (Y de l'objet) traverse le poing, côté pouce
      m.position.set(H[0], H[1], H[2]); m.rotation.set(H[3], H[4], H[5]);
      if (!['hache', 'couteau', 'epieu', 'torche', 'archet', 'pic', 'pelle'].includes(id)) m.scale.setScalar(0.9);
      m.traverse(o => { o.layers.set(L_VIEW); o.frustumCulled = false; if (o.isMesh) o.renderOrder = 5; });
      this.R.grip.add(m); this.held = m;
      if (id === 'torche') this.flameHolder = m; else this.flameHolder = null;
    }
    this.baseR = id ? (id === 'torche' ? 'R_torch' : id === 'epieu' ? 'R_spear' : id === 'hache' || id === 'pic' || id === 'pelle' ? 'R_axeRest' : 'R_rest') : 'R_empty';
    this.baseL = id === 'epieu' ? 'L_spear' : 'L_rest';
    this.play('equip');
  }
  // objet ramassé visible dans la main pendant le geste (modèle réel, ramené à une taille tenable)
  showProp(id, mode) {
    this.hideProp();
    if (!id) return;
    let m;
    try { m = itemModel(id); } catch (e) { return; }
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(this._f), mx = Math.max(size.x, size.y, size.z) || 0.1;
    const lim = mode === 'both' ? 0.28 : 0.085;
    if (mx > lim) m.scale.multiplyScalar(lim / mx);
    m.traverse(o => { o.layers.set(L_VIEW); o.frustumCulled = false; if (o.isMesh) o.renderOrder = 5; });
    if (mode === 'both') { this.extra.add(m); } else { m.position.set(0, -0.004, -0.008); this.R.grip.add(m); }
    if (this.held) this.held.visible = false;
    this.prop = m; this.propMode = mode;
  }
  hideProp() {
    if (this.prop) { this.prop.parent && this.prop.parent.remove(this.prop); this.prop = null; this.propMode = null; }
    if (this.held && !(this.action && this.action.name === 'throw')) this.held.visible = true;
  }
  // ------------------------------------------------------------------ particules
  emitGrains(arm, n, col, spread = 1, up = 0) {
    const w = arm ? arm.root.position : this._e.copy(this.R.root.position).add(this.L.root.position).multiplyScalar(0.5);
    const c = new THREE.Color(col);
    for (let k = 0; k < n; k++) {
      const i = this.grainI = (this.grainI + 1) % this.grainN;
      this.gPos[i * 3] = w.x + (Math.random() - 0.5) * 0.05 * spread; this.gPos[i * 3 + 1] = w.y - 0.01 + (Math.random() - 0.5) * 0.02; this.gPos[i * 3 + 2] = w.z - 0.05 + (Math.random() - 0.5) * 0.05 * spread;
      this.gVel[i * 3] = (Math.random() - 0.5) * 0.25 * spread; this.gVel[i * 3 + 1] = up + Math.random() * 0.15 * spread - 0.05; this.gVel[i * 3 + 2] = (Math.random() - 0.5) * 0.25 * spread;
      const v = 0.8 + Math.random() * 0.4; this.gCol[i * 3] = c.r * v; this.gCol[i * 3 + 1] = c.g * v; this.gCol[i * 3 + 2] = c.b * v;
      this.gLife[i] = 0.5 + Math.random() * 0.6; this.gSize[i] = 0.003 + Math.random() * 0.005;
    }
    this.grains.geometry.attributes.aSize.needsUpdate = true;
  }
  puff(n = 6) {
    for (let k = 0; k < n; k++) {
      const i = this.puffI = (this.puffI + 1) % this.puffN;
      this.pPos[i * 3] = (Math.random() - 0.5) * 0.01; this.pPos[i * 3 + 1] = -0.07; this.pPos[i * 3 + 2] = -0.1;
      this.pVel[i * 3] = (Math.random() - 0.5) * 0.05; this.pVel[i * 3 + 1] = -0.04 + Math.random() * 0.03; this.pVel[i * 3 + 2] = -0.18 - Math.random() * 0.08;
      this.pAge[i] = -k * 0.04;
    }
  }
  updParticles(dt) {
    let live = false;
    for (let i = 0; i < this.grainN; i++) {
      if (this.gLife[i] <= 0) continue; live = true;
      this.gLife[i] -= dt; this.gVel[i * 3 + 1] -= 9.8 * dt * 0.6;
      this.gPos[i * 3] += this.gVel[i * 3] * dt; this.gPos[i * 3 + 1] += this.gVel[i * 3 + 1] * dt; this.gPos[i * 3 + 2] += this.gVel[i * 3 + 2] * dt;
    }
    if (live || this._gLive) { const a = this.grains.geometry.attributes; a.position.needsUpdate = a.aLife.needsUpdate = a.aCol.needsUpdate = true; }
    this._gLive = live;
    let pl = false;
    for (let i = 0; i < this.puffN; i++) {
      if (this.pAge[i] > 2) continue; pl = true;
      this.pAge[i] += dt; if (this.pAge[i] < 0) continue;
      const k = Math.exp(-dt * 1.6);
      this.pVel[i * 3] *= k; this.pVel[i * 3 + 1] = this.pVel[i * 3 + 1] * k + 0.02 * dt; this.pVel[i * 3 + 2] *= k;
      this.pPos[i * 3] += this.pVel[i * 3] * dt; this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt; this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
    }
    if (pl || this._pLive) { const a = this.puffs.geometry.attributes; a.position.needsUpdate = a.aAge.needsUpdate = true; }
    this._pLive = pl;
  }
  // ------------------------------------------------------------------ actions
  // Une action = suite de segments {d, R, L, e (courbe), ev (évènement en fin de segment), cam [tangage, abaissement]}
  play(name, opts = {}) {
    const A = this.actions(name, opts);
    if (!A) return false;
    if (this.action && this.action.lock && !opts.force) return false;
    if (this.action && this.action.props) this.action.props(false);
    if (this.action && this.action.gather) { this.hideProp(); this.mound.visible = false; }
    this.manual = false;
    this.action = { name, segs: A.segs, i: 0, t: 0, from: [this.curR.clone(), this.curL.clone()], lock: A.lock !== false, soft: !!A.soft, cam: A.cam || null,
      on: opts.on || (() => {}), opts, props: A.props, hold: !!A.hold, gather: A.gather || null };
    if (A.props) A.props(true);
    return true;
  }
  busy() { return !!(this.action && this.action.lock); }
  cancel() { if (this.action && this.action.props) this.action.props(false); if (this.action && this.action.gather) { this.hideProp(); this.mound.visible = false; } this.action = null; this.manual = false; }
  actions(name, o) {
    const S = (d, R, L, e = 'io', ev, cam) => ({ d, R, L, e, ev, cam });
    const b = this.baseR, bl = this.baseL;
    switch (name) {
      case 'equip': return { lock: false, segs: [S(0.12, 'R_hide', bl === 'L_spear' ? 'L_spear' : null, 'in'), S(0.38, b, bl, 'back')] };
      case 'swing': // abattage : armer, frapper, impact, reprise
        return { segs: [S(0.34, 'R_axe_up', 'L_axe_up', 'io', 'windup', [0.04, 0]), S(0.11, 'R_axe_hit', 'L_axe_up', 'in', 'impact', [-0.06, 0.03]), S(0.09, 'R_axe_rec', 'L_axe_up', 'out', null, [-0.05, 0.03]), S(0.36, b, bl, 'io')] };
      case 'punch':
        return { segs: [S(0.18, 'R_low', bl, 'io'), S(0.1, 'R_reach', bl, 'in', 'impact', [-0.2, 0.08]), S(0.3, b, bl, 'io')] };
      case 'pickup':
        return { segs: [S(0.24, 'R_reach', bl, 'io', null, [-0.3, 0.2]), S(0.12, 'R_grab', bl, 'out', 'grab', [-0.32, 0.22]), S(0.32, b, bl, 'io')] };
      case 'pickup2':
        return { segs: [S(0.3, 'R_reach', 'L_reach', 'io', null, [-0.32, 0.25]), S(0.14, 'R_grab', 'L_reach', 'out', 'grab', [-0.34, 0.26]), S(0.4, b, bl, 'io')] };
      case 'drink':
        return { segs: [S(0.3, 'R_cup', 'L_cup', 'io', null, [-0.2, 0.15]), S(0.35, 'R_cupLow', 'L_cupLow', 'io', null, [-0.5, 0.45]), S(0.25, 'R_cupLow', 'L_cupLow', 'lin', 'splash', [-0.52, 0.46]),
          S(0.45, 'R_cupUp', 'L_cupUp', 'io', 'gulp', [0.05, 0.1]), S(0.35, 'R_cupUp', 'L_cupUp', 'lin', null, [0.1, 0.05]), S(0.35, b, bl, 'io')] };
      case 'eat':
        return { segs: [S(0.32, 'R_mouth', bl, 'io'), S(0.14, 'R_mouth', bl, 'lin', 'bite'), S(0.25, 'R_craftA', bl, 'io', null, [-0.12, 0]), S(0.3, 'R_mouth', bl, 'io', 'bite'), S(0.35, b, bl, 'io')] };
      case 'craft': { // gestes d'artisanat répétés pendant la durée de la recette
        const n = Math.max(2, Math.round((o.time || 4) / 0.55)), cam = [-0.32, 0.25], segs = [S(0.3, 'R_craftA', 'L_craftA', 'io', null, cam)];
        for (let i = 0; i < n; i++) segs.push(S(0.275, i % 2 ? 'R_craftA' : 'R_craftB', i % 2 ? 'L_craftB' : 'L_craftA', 'io', i % 3 === 2 ? 'tick' : undefined, cam));
        segs.push(S(0.35, b, bl, 'io', 'done'));
        return { segs };
      }
      case 'firebow': // friction : boucle tant que le bouton est tenu (pilotée par game.js, caméra penchée sur la planchette)
        return { cam: [-0.55, 0.5], segs: [S(0.5, 'R_bowA', 'L_press', 'io', 'ready', [-0.55, 0.5])], props: (on) => { this.board.visible = this.spindle.visible = on; this.smoke.visible = on; } };
      case 'blow':
        return { hold: true, cam: [-0.18, 0.35], segs: [S(0.6, 'R_nest', 'L_nest', 'io', 'ready', [-0.18, 0.35])], props: (on) => { this.nest.visible = on; this.smoke.visible = on; } };
      case 'place':
        return { segs: [S(0.45, 'R_place', 'L_place', 'io', 'placed', [-0.45, 0.4]), S(0.45, b, bl, 'io')], props: (on) => { this.nest.visible = on; } };
      case 'spear':
        return { segs: [S(0.3, 'R_spearUp', 'L_spear', 'io', 'windup', [-0.1, 0]), S(0.1, 'R_spearHit', 'L_spear', 'in', 'impact', [-0.35, 0.1]), S(0.25, 'R_spearHit', 'L_spear', 'lin', 'check', [-0.35, 0.1]), S(0.4, b, bl, 'io')] };
      case 'throw': // armer loin derrière l'épaule, bras gauche tendu vers la cible, détente
        return { segs: [S(0.36, 'R_throwBack', 'L_aim', 'io', 'windup', [0.03, 0]), S(0.16, 'R_throwPull', 'L_aim', 'io', null, [0.04, 0]), S(0.07, 'R_throwFwd', 'L_aim', 'in', 'release', [-0.04, 0.02]), S(0.2, 'R_throwFwd', 'L_spear', 'out'), S(0.42, b, bl, 'io', 'done')] };
      case 'build':
        return { segs: [S(0.2, 'R_build', 'L_empty', 'io'), S(0.15, 'R_grab', 'L_reach', 'in', 'impact', [-0.25, 0.1]), S(0.3, b, bl, 'io')] };
      case 'split':
        return { segs: [S(0.32, 'R_axe_up', 'L_axe_up', 'io', null, [-0.1, 0.05]), S(0.1, 'R_axe_hit', 'L_axe_up', 'in', 'impact', [-0.3, 0.15]), S(0.3, b, bl, 'io')] };
      // --- gestes d'attente (interrompus dès qu'on bouge)
      case 'flex':
        return { lock: false, soft: true, segs: [S(0.35, 'R_flexOpen', 'L_flexOpen', 'sine'), S(0.3, 'R_fist', 'L_fist', 'io'), S(0.25, 'R_flexOpen', 'L_flexOpen', 'snap'), S(0.5, b, bl, 'sine')] };
      case 'look':
        return { lock: false, soft: true, segs: [S(0.55, 'R_palmUp', bl, 'sine', null, [-0.06, 0]), S(0.6, 'R_palmUp', bl, 'lin', null, [-0.06, 0]), S(0.5, 'R_backUp', bl, 'sine', null, [-0.04, 0]), S(0.4, 'R_backUp', bl, 'lin'), S(0.55, b, bl, 'sine')] };
      case 'brush': // épousseter la manche
        return { lock: false, soft: true, segs: [S(0.4, 'R_brushA', 'L_brushArm', 'sine', null, [-0.08, 0]), S(0.16, 'R_brushB', 'L_brushArm', 'io', 'brush'), S(0.14, 'R_brushA', 'L_brushArm', 'io'), S(0.16, 'R_brushB', 'L_brushArm', 'io', 'brush'), S(0.45, b, bl, 'sine')] };
      case 'warm': { // grand froid : se frotter les mains, puis souffler dedans
        const segs = [S(0.4, 'R_rubA', 'L_rubA', 'sine', null, [-0.1, 0.03])];
        for (let i = 0; i < 6; i++) segs.push(S(0.15, i % 2 ? 'R_rubA' : 'R_rubB', i % 2 ? 'L_rubA' : 'L_rubB', 'sine', i % 2 ? 'rub' : null, [-0.1, 0.03]));
        segs.push(S(0.35, 'R_blowH', 'L_blowH', 'io', 'puff', [0.02, 0]), S(0.6, 'R_blowH', 'L_blowH', 'lin', 'puff', [0.02, 0]), S(0.5, 'R_blowH', 'L_blowH', 'lin', null, [0.02, 0]), S(0.5, b, bl, 'sine'));
        return { lock: false, soft: true, segs };
      }
      case 'gather': return this.gather(o, S, b, bl);
    }
    return null;
  }
  // Gestes de cueillette : chaque famille de ressource a sa propre chorégraphie (phases d'approche, prise,
  // effort, inspection, rangement), ses accessoires et sa caméra.
  gather(o, S, b, bl) {
    const k = o.kind || 'small', id = o.id, mat = o.mat || 0x5a4330;
    const G = { kind: k, id, mat };
    switch (k) {
      case 'small': return { gather: G, segs: [
        S(0.3, 'R_reachLow', 'L_brace', 'io', null, [-0.6, 0.55]),
        S(0.13, 'R_pinch', 'L_brace', 'out', 'grab', [-0.62, 0.57]),
        S(0.34, 'R_insp', 'L_free', 'io', null, [-0.12, 0.1]),
        S(0.32, 'R_insp2', 'L_free', 'sine', null, [-0.1, 0.06]),
        S(0.26, 'R_stow', 'L_free', 'in', 'stow', [-0.02, 0]),
        S(0.32, b, bl, 'out')] };
      case 'two': return { gather: G, segs: [
        S(0.36, 'R_liftA', 'L_liftA', 'io', null, [-0.62, 0.6]),
        S(0.16, 'R_liftA', 'L_liftA', 'out', 'grab', [-0.64, 0.62]),
        S(0.42, 'R_liftB', 'L_liftB', 'in', 'heave', [-0.24, 0.18]),
        S(0.3, 'R_liftC', 'L_liftC', 'sine', null, [-0.18, 0.1]),
        S(0.34, 'R_dropS', 'L_dropS', 'in', 'stow', [-0.08, 0.06]),
        S(0.38, b, bl, 'out')] };
      case 'pluck': return { gather: G, segs: [
        S(0.3, 'R_pluckReach', 'L_branch', 'io', null, [0.06, 0]),
        S(0.12, 'R_pluckGrab', 'L_branchHold', 'out', null, [0.06, 0]),
        S(0.15, 'R_pluckTwist', 'L_branchPull', 'in', 'grab', [0.03, 0]),
        S(0.3, 'R_insp', 'L_free', 'io', 'snap', [-0.1, 0.04]),
        S(0.26, 'R_stow', 'L_free', 'in', 'stow', [0, 0]),
        S(0.32, b, bl, 'out')] };
      case 'pull': return { gather: G, segs: [
        S(0.32, 'R_pullA', 'L_pullA', 'io', null, [-0.6, 0.55]),
        S(0.12, 'R_pullGrip', 'L_pullGrip', 'out', null, [-0.6, 0.55]),
        S(0.2, 'R_pullTug', 'L_pullTug', 'in', 'tug', [-0.6, 0.55]),
        S(0.12, 'R_pullGrip', 'L_pullGrip', 'out', null, [-0.6, 0.54]),
        S(0.16, 'R_pullOut', 'L_pullOut', 'snap', 'grab', [-0.26, 0.2]),
        S(0.12, 'R_shakeA', 'L_free', 'io', 'shake', [-0.16, 0.1]),
        S(0.1, 'R_shakeB', 'L_free', 'io', 'shake', [-0.16, 0.1]),
        S(0.1, 'R_shakeA', 'L_free', 'io', null, [-0.14, 0.08]),
        S(0.26, 'R_stow', 'L_free', 'in', 'stow', [0, 0]),
        S(0.32, b, bl, 'out')] };
      case 'scoop': return { gather: G, segs: [
        S(0.34, 'R_scoopA', 'L_scoopA', 'io', null, [-0.68, 0.62]),
        S(0.2, 'R_scoopB', 'L_scoopB', 'in', 'dig', [-0.7, 0.64]),
        S(0.34, 'R_scoopUp', 'L_scoopUp', 'io', 'grab', [-0.28, 0.24]),
        S(0.24, 'R_scoopUp2', 'L_scoopUp2', 'sine', 'trickle', [-0.24, 0.2]),
        S(0.3, 'R_pour', 'L_pour', 'in', 'stow', [-0.12, 0.06]),
        S(0.34, b, bl, 'out')] };
      case 'pack': return { gather: G, segs: [ // neige : ramasser puis tasser entre les paumes
        S(0.32, 'R_scoopA', 'L_scoopA', 'io', null, [-0.68, 0.62]),
        S(0.18, 'R_scoopB', 'L_scoopB', 'in', 'dig', [-0.7, 0.64]),
        S(0.3, 'R_packA', 'L_packA', 'io', 'grab', [-0.22, 0.18]),
        S(0.14, 'R_packB', 'L_packB', 'in', 'pack', [-0.22, 0.18]),
        S(0.12, 'R_packA', 'L_packA', 'out', null, [-0.22, 0.18]),
        S(0.14, 'R_packB', 'L_packB', 'in', 'pack', [-0.22, 0.18]),
        S(0.3, 'R_stow', 'L_free', 'in', 'stow', [-0.05, 0]),
        S(0.32, b, bl, 'out')] };
      case 'cut': return { gather: G, segs: [
        S(0.3, 'R_cutReady', 'L_hold', 'io', null, [-0.1, 0.05]),
        S(0.14, 'R_sawA', 'L_hold', 'io', 'saw', [-0.12, 0.06]), S(0.14, 'R_sawB', 'L_hold', 'io', null, [-0.12, 0.06]),
        S(0.14, 'R_sawA', 'L_hold', 'io', 'saw', [-0.12, 0.06]), S(0.14, 'R_sawB', 'L_hold', 'io', null, [-0.12, 0.06]),
        S(0.12, 'R_cutThrough', 'L_holdPull', 'snap', 'grab', [-0.1, 0.05]),
        S(0.34, b, 'L_holdUp', 'io', null, [-0.06, 0.02]),
        S(0.3, b, bl, 'in', 'stow')] };
      case 'bark': return { gather: G, segs: [
        S(0.3, 'R_barkA', 'L_trunk', 'io', null, [0.02, 0]),
        S(0.22, 'R_barkB', 'L_trunk', 'in', 'saw', [-0.12, 0.04]), S(0.18, 'R_barkA', 'L_trunk', 'io', null, [0.02, 0]),
        S(0.22, 'R_barkB', 'L_trunk', 'in', 'saw', [-0.12, 0.04]),
        S(0.16, b, 'L_holdPull', 'snap', 'grab', [-0.05, 0]),
        S(0.34, b, 'L_holdUp', 'io', null, [-0.04, 0]),
        S(0.3, b, bl, 'in', 'stow')] };
      case 'daub': return { gather: G, segs: [ // torchis : prendre la motte, la plaquer, lisser à plat
        S(0.3, 'R_cup', 'L_cup', 'io', 'grab', [-0.12, 0.08]),
        S(0.2, 'R_pressA', 'L_pressA', 'in', null, [0.02, 0]),
        S(0.1, 'R_pressB', 'L_pressB', 'snap', 'slap', [0.03, -0.01]),
        S(0.2, 'R_smoothA', 'L_pressB', 'io', 'smear', [0.02, 0]),
        S(0.2, 'R_smoothB', 'L_pressB', 'io', 'smear', [0.02, 0]),
        S(0.18, 'R_smoothA', 'L_pressA', 'io', 'smear', [0.02, 0]),
        S(0.34, b, bl, 'out', 'stow')] };
      case 'catch': return { gather: G, segs: [
        S(0.45, 'R_stalk', 'L_brace', 'sine', null, [-0.62, 0.55]),
        S(0.09, 'R_pounce', 'L_brace', 'snap', 'grab', [-0.68, 0.6]),
        S(0.35, 'R_insp', 'L_free', 'io', 'wriggle', [-0.12, 0.08]),
        S(0.3, 'R_insp2', 'L_free', 'sine', 'wriggle', [-0.1, 0.06]),
        S(0.26, 'R_stow', 'L_free', 'in', 'stow', [0, 0]),
        S(0.32, b, bl, 'out')] };
    }
    return null;
  }
  // évènements internes (accessoires, particules) avant ceux transmis au jeu
  fx(ev, A) {
    const G = A.gather;
    if (G) {
      if (ev === 'grab') {
        if (G.kind === 'scoop' || G.kind === 'pack' || G.kind === 'daub') { this.moundMat.color.set(G.mat); this.mound.visible = true; this.mound.scale.set(1, G.kind === 'pack' ? 1.3 : 1, 1); }
        else if (G.id) this.showProp(G.id, G.kind === 'two' ? 'both' : 'grip');
        if (G.kind === 'pull') this.emitGrains(this.R, 14, G.mat, 1.2, 0.1);
      }
      if (ev === 'dig') this.emitGrains(null, 22, G.mat, 2.2, 0.55);
      if (ev === 'trickle') this.emitGrains(null, 12, G.mat, 0.8, -0.05);
      if (ev === 'shake') this.emitGrains(this.R, 10, G.mat, 1.4, 0.05);
      if (ev === 'pack') { this.emitGrains(null, 8, G.mat, 0.6, 0.15); this.mound.scale.multiplyScalar(0.88); }
      if (ev === 'saw') this.emitGrains(this.R, 6, G.kind === 'bark' ? 0x7a5a3a : 0xb59a6a, 0.6, 0.05);
      if (ev === 'snap') this.emitGrains(this.L, 6, G.id === 'branche' ? 0x6a5236 : 0x4f6b2a, 1, 0.25);
      if (ev === 'slap') { this.mound.visible = false; this.emitGrains(null, 16, G.mat, 1.6, 0.2); }
      if (ev === 'smear') this.emitGrains(this.R, 5, G.mat, 0.5, 0.05);
      if (ev === 'stow') { this.hideProp(); this.mound.visible = false; if (G.kind === 'scoop') this.emitGrains(null, 10, G.mat, 0.8, -0.1); }
    }
    if (ev === 'puff' && this.coldK > 0.05) this.puff(7);
    if (this.onFx) this.onFx(ev, A.name, G);
  }
  // gestes d'attente : choisis selon le contexte (froid, objet en main)
  fidget(ctx) {
    if (this.coldK > 0.35 && !this.heldId) return this.play('warm');
    const r = Math.random(), opts = this.heldId ? ['look', 'brush'] : ['flex', 'look', 'brush', 'flex'];
    this.play(opts[Math.floor(r * opts.length)]);
  }
  // ------------------------------------------------------------------ mise à jour
  update(dt, ctx) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    if (ctx.outfit) this.setOutfit(ctx.outfit);
    // états de locomotion lissés
    const still = ctx.swim || ctx.climb;
    const mv = still ? 0 : clamp(ctx.speed / 2.45, 0, 1.4);
    this.walk = damp(this.walk, ctx.sprint ? 0.2 : mv, 6, dt);
    this.run = damp(this.run, ctx.sprint && !still ? 1 : 0, 5, dt);
    this.crouchK = damp(this.crouchK, ctx.crouch ? 1 : 0, 7, dt);
    this.airK = damp(this.airK, ctx.air ? 1 : 0, ctx.air ? 5 : 12, dt);
    this.coldK = damp(this.coldK, ctx.cold || 0, 1.2, dt);
    this.puffU.uAmt.value = clamp(this.coldK * 1.5 + (ctx.breathFog || 0), 0, 1);
    // gestes d'attente : après quelques secondes immobile, mains vides ou outil en main
    const A0 = this.action;
    if (A0 && A0.soft && (mv > 0.25 || ctx.sprint || still || ctx.mode !== 'play')) this.cancel();
    const idle = mv < 0.12 && !this.action && !this.manual && !still && ctx.mode === 'play' && !this.camHold;
    this.idleT = idle ? this.idleT + dt : 0;
    if (this.idleT > this.nextIdle) { this.idleT = 0; this.nextIdle = (this.coldK > 0.35 ? 5 : 8) + Math.random() * 8; this.fidget(ctx); }

    const A = this.action;
    let camT = this.camHold || [0, 0];
    if (A) {
      const seg = A.segs[A.i];
      A.t += dt;
      const k = clamp(A.t / seg.d, 0, 1), e = ease[seg.e](k);
      const toR = POSE[seg.R] || this.baseTarget(true, ctx), toL = POSE[seg.L] || this.baseTarget(false, ctx);
      this.curR.lerp(A.from[0], toR, e); this.curL.lerp(A.from[1], toL, e);
      camT = seg.cam || A.cam || [0, 0];
      if (k >= 1) {
        if (seg.ev) { this.fx(seg.ev, A); A.on(seg.ev); }
        if (this.action === A) {
          if (A.i < A.segs.length - 1) { A.i++; A.t = 0; A.from = [this.curR.clone(), this.curL.clone()]; }
          else if (!A.hold) { if (A.props && !A.keepProps) A.props(false); if (A.gather) { this.hideProp(); this.mound.visible = false; } this.action = null; }
        }
      }
    } else if (this.manual) {
      // poses pilotées de l'extérieur (archet à feu)
    } else {
      const k = 1 - Math.exp(-dt * 9);
      let tR = this.baseTarget(true, ctx), tL = this.baseTarget(false, ctx);
      if (ctx.swim) {
        // brasse : cycle des deux mains
        const ph = (this.t * 0.8) % 1, s = 0.5 - 0.5 * Math.cos(ph * TAU);
        tR = this.tmpR.lerp(R.swimA, R.swimB, s); tL = this.tmpL.lerp(L.swimA, L.swimB, s);
      }
      if (ctx.mode === 'build') tR = R.build;
      if (ctx.climb) {
        // escalade : une main cherche la prise au-dessus pendant que l'autre tire, en alternance
        const ph = (ctx.climbT * 0.9) % 1, a = 0.5 - 0.5 * Math.cos(ph * TAU);
        tR = this.tmpR.lerp(R.climbA, R.climbB, a); tL = this.tmpL.lerp(L.climbB, L.climbA, a);
      }
      this.tmpA.copy(this.curR); this.curR.lerp(this.tmpA, tR, k);
      this.tmpA.copy(this.curL); this.curL.lerp(this.tmpA, tL, k);
    }
    // caméra couplée aux gestes (ressort amorti critique : regarder ses mains, s'accroupir pour ramasser)
    const w = 7.5;
    this.camVP += ((camT[0] - this.camPitch) * w * w - 2 * w * this.camVP) * dt; this.camPitch += this.camVP * dt;
    this.camVD += ((camT[1] - this.camDip) * w * w - 2 * w * this.camVD) * dt; this.camDip += this.camVD * dt;

    // couches procédurales
    const tx = clamp(ctx.lookX * 6, -0.08, 0.08), ty = clamp(ctx.lookY * 6, -0.06, 0.06);
    this.lagVX += ((tx - this.lagX) * 130 - this.lagVX * 17) * dt; this.lagX += this.lagVX * dt;
    this.lagVY += ((ty - this.lagY) * 130 - this.lagVY * 17) * dt; this.lagY += this.lagVY * dt;
    const ph = (ctx.phase || 0) * Math.PI, sw = Math.sin(ph), step = Math.abs(Math.cos(ph));
    const actK = A && !A.soft ? 0.25 : 1;
    const br = Math.sin(this.t * (1.7 + this.run * 1.6)) * (0.0035 + this.run * 0.004);
    const land = (ctx.land || 0);
    for (const arm of [this.R, this.L]) {
      const side = arm.side, q = side > 0 ? sw : -sw, o = this._o;
      const heldArm = side > 0 && this.heldId;
      const amp = actK * (heldArm ? 0.45 : 1), wk = this.walk * amp, rn = this.run * amp;
      o.x = -side * rn * 0.05 * Math.max(q, 0) + this.lagX * 0.6 + side * 0.03 * this.airK;
      // balancement asymétrique : le bras qui avance monte et s'éloigne, celui qui recule reste dans le cadre
      const qf = Math.max(q, 0), qb = Math.max(-q, 0);
      o.y = (qf * 0.016 - qb * 0.008) * wk + rn * (0.032 * qf - 0.018 * qb) - step * (0.01 * this.walk + 0.018 * this.run) * actK
        + br - land * 0.9 - this.lagY * 0.4 + 0.035 * this.airK * actK;
      o.z = -(qf * 0.038 - qb * 0.016) * wk - (qf * 0.065 - qb * 0.03) * rn;
      o.rx = q * (0.09 * wk + 0.2 * rn); o.ry = this.lagX * 2 - side * q * 0.08 * rn; o.rz = -side * 0.22 * this.airK * actK;
      // vie : chaque main dérive un peu, à son propre rythme (jamais figée, jamais synchronisée avec l'autre)
      { const t = this.t + (side > 0 ? 0 : 7.3), still = (1 - this.walk) * (1 - this.run) * actK;
        o.x += (Math.sin(t * 0.43) * 0.6 + Math.sin(t * 1.13 + 2) * 0.4) * 0.0028 * still;
        o.y += (Math.sin(t * 0.37 + 1) * 0.6 + Math.sin(t * 0.91) * 0.4) * 0.0032 * still;
        o.rx += Math.sin(t * 0.29 + side) * 0.025 * still; o.rz += Math.sin(t * 0.51 + 3) * 0.03 * still; o.ry += Math.sin(t * 0.33 + 5) * 0.02 * still; }
      if (this.coldK > 0.01) { const c = (Math.sin(this.t * 47 + side) * 0.6 + Math.sin(this.t * 31) * 0.4) * 0.0025 * this.coldK; o.x += c; o.y += c; }
      this.applyArm(arm, side > 0 ? this.curR : this.curL, o, land);
    }
    // accessoires animés
    if (this.spindle.visible) this.spindle.rotation.y += dt * (ctx.drill || 0) * 40;
    this.smokeU.uT.value = this.t;
    if (this.mound.visible) {
      // la motte repose dans le creux des deux mains jointes
      this.mound.position.copy(this.R.root.position).add(this.L.root.position).multiplyScalar(0.5);
      this.mound.position.y += 0.012; this.mound.position.z -= 0.055; this.mound.rotation.set(0, 0, 0);
    }
    if (this.prop && this.propMode === 'both') {
      this.prop.position.copy(this.R.root.position).add(this.L.root.position).multiplyScalar(0.5);
      this.prop.position.y -= 0.02; this.prop.position.z -= 0.07;
    }
    if (this.prop && A && A.gather && A.gather.kind === 'catch') this.prop.rotation.z = Math.sin(this.t * 30) * 0.25; // le crabe se débat
    this.updParticles(dt);
  }
  // pose cible hors action : mains libres, outil, course, accroupi
  baseTarget(right, ctx) {
    const t = right ? this.tmpR : this.tmpL;
    const base = right ? POSE[this.baseR] : POSE[this.baseL];
    if (right) {
      if (!this.heldId) { t.lerp(R.free, R.run, this.run); if (this.crouchK > 0.01) t.lerp(this.tmpB.copy(t), R.crouch, this.crouchK); }
      else if (this.run > 0.01 && this.heldId !== 'torche') t.lerp(base, R.sprint, this.run);
      else t.copy(base);
    } else {
      if (this.baseL === 'L_spear') t.copy(base);
      else { t.lerp(L.free, L.run, this.run); if (this.crouchK > 0.01) t.lerp(this.tmpB.copy(t), L.crouch, this.crouchK); }
    }
    return t;
  }
  applyArm(arm, pose, o, land) {
    const side = arm.side, xs = this.xs;
    const w = this._w.set((pose.p.x + o.x) * xs, pose.p.y + o.y, pose.p.z + o.z);
    arm.root.position.copy(w);
    arm.root.rotation.set(pose.r.x + o.rx, pose.r.y + o.ry, pose.r.z + o.rz, 'YXZ');
    arm.root.updateMatrix();
    // cinématique inverse à deux segments : épaule fixe, coude tiré vers le bas et l'extérieur
    const S = this._s.set(side * 0.2 * xs, -0.29, 0.1);
    const d = this._d.subVectors(w, S); let Ld = d.length(); d.divideScalar(Ld || 1);
    const a = 0.29, b = 0.265;
    if (Ld > a + b - 0.002) { const push = Math.min(Ld - (a + b) + 0.002, 0.2); S.addScaledVector(d, push); Ld -= push; } // l'épaule avance pour atteindre
    Ld = clamp(Ld, 0.08, a + b - 0.002);
    const cosA = (a * a + Ld * Ld - b * b) / (2 * a * Ld), along = a * cosA, h = Math.sqrt(Math.max(0, a * a - along * along));
    const pole = this._pl.set(side * 0.55, -1, 0.25); pole.addScaledVector(d, -pole.dot(d)).normalize();
    const E = this._e.copy(S).addScaledVector(d, along).addScaledVector(pole, h);
    const fd = this._f.subVectors(E, w).normalize().applyQuaternion(this._qi.copy(arm.root.quaternion).invert());
    arm.fore.quaternion.setFromUnitVectors(Z_AX, fd);
    // bras (de l'épaule au coude), dans le prolongement de la manche
    const ud = this._d.subVectors(S, E), ul = ud.length();
    arm.upper.position.copy(E).addScaledVector(ud, -0.03 / (ul || 1));
    arm.upper.quaternion.setFromUnitVectors(Z_AX, ud.divideScalar(ul || 1));
    arm.upper.scale.set(1, 1, ul + 0.05);
    // doigts : fermeture en cascade (l'auriculaire se ferme plus), coupe, écartement, micro-mouvements vivants
    const g = clamp(pose.g + this.coldK * 0.12 - land * 1.5, 0, 1.1), c = pose.c, sp = pose.s;
    arm.fingers.forEach((f, i) => {
      const live = (0.04 * Math.sin(this.t * 0.8 + i * 1.9 + side) + 0.025 * Math.sin(this.t * 2.3 + i * 4.1 + side * 2)) * (1 - g) + (this.coldK > 0.01 ? Math.sin(this.t * 41 + i * 2) * 0.02 * this.coldK : 0);
      // main détendue : la flexion part surtout de la jointure, l'index reste le plus droit, l'auriculaire le plus fermé ;
      // poing : les phalanges moyennes se replient à fond
      const cg = clamp(g * (0.86 + i * 0.11) + 0.06 * i * (1 - g), 0, 1.15) + live;
      const wM = lerp(1.5, 1.3, g), wP = lerp(1.15, 1.7, g), wD = lerp(0.55, 1.0, g);
      const spread = (1 - g) * (1 - c * 0.8) * 0.05 * (i - 1.5) * sp * side - (1 - g) * 0.03 * (i - 1.5) * side;
      f.k.rotation.set(-cg * wM + c * 0.22, f.fan + spread, (i - 1.5) * 0.04 * (1 - g) * side, 'YXZ');
      f.j.rotation.x = -cg * wP - c * 0.3;
      f.d.rotation.x = -cg * wD - c * 0.2 - 0.04;
    });
    const T = arm.thumb, tr = T.rest;
    T.k.rotation.set(tr[0] - g * 0.3 + c * 0.15, tr[1] - g * 0.45 * side + c * 0.1 * side, tr[2], 'YXZ');
    T.j.rotation.x = -g * 0.55 - 0.08;
    T.d.rotation.x = -g * 0.75 - 0.1 - c * 0.1;
  }
  // place les mains (repère du corps, sans le tangage ajouté par les gestes) et la caméra des mains (avec)
  attach(camera) {
    this.root.position.copy(camera.position);
    this._q.setFromAxisAngle(X_AX, -(this.camPitchApplied !== undefined ? this.camPitchApplied : this.camPitch));
    this.root.quaternion.copy(camera.quaternion).multiply(this._q);
    this.cam.position.copy(camera.position); this.cam.quaternion.copy(camera.quaternion); this.cam.updateMatrixWorld();
  }
  syncCamera(main, w, h) {
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    // écran étroit (portrait) : les mains se rapprochent du centre pour rester dans le cadre
    this.xs = clamp(Math.tan(THREE.MathUtils.degToRad(29)) * this.cam.aspect / 0.95, 0.45, 1);
    const px = h * (window.devicePixelRatio || 1) / (2 * Math.tan(THREE.MathUtils.degToRad(29)));
    this.grains.material.uniforms.uPx.value = px; this.puffU.uPx.value = px;
  }
}
