// WILDERNESS — l'océan.
// Une surface en anneaux centrée sur la caméra (serrée près du joueur, de plus en plus large jusqu'à l'horizon) :
//  · houle de Gerstner venue du large (sud) : déplacement réel près du joueur, normales analytiques par pixel au loin,
//    amortie sur les hauts-fonds et dans les lagons, plus forte par vent fort ;
//  · marée (niveau moyen ± 0,75 m sur 12 h 25) ;
//  · couleur selon la profondeur : turquoise sur sable blanc des lagons tropicaux, vert des eaux tempérées, bleu nuit
//    au large ; transparence des hauts-fonds, diffusion sous-marine dans les crêtes à contre-jour ;
//  · écume : crêtes par vent fort, rouleaux sur la crête des récifs et autour de l'île haute, ressac au rivage ;
//  · reflet du ciel, du décor (miroir partagé avec les lacs), du soleil et de la lune.
// Deux cartes de la mer : une grossière (64 m) calculée au chargement pour toute la mer, une fine (8 m) autour du joueur,
// recalculée par tranches quand il se déplace (aucun à-coup).
import * as THREE from 'three';
import { SEA, REEFS, ISLES, ell, coastDist } from './world.js';
import { U, NOISE_GLSL } from './shaders.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { PASS, SPLIT_UNI, REFL } from './water.js';
import { clamp, smooth } from './noise.js';

// carte grossière : profondeur codée sqrt((d + 2) / 66) → -2..64 m ; G mer ; B calme des lagons ; A crête des récifs
const RECT = { x0: -16400, z0: 7300, x1: 16400, z1: 17540 };
const TW = 512, TH = 160;
// carte fine : 192 × 192 texels de 8 m (1,5 km), profondeur sqrt((d + 2) / 26) → -2..24 m
const NN = 192, NE = 8, NSPAN = NN * NE;

// les quatre houles : direction (x, z), longueur d'onde, amplitude, raideur — partagées par le GPU et le CPU
const WAVES = [
  [0.18, -1.0, 64.0, 0.55, 0.55],
  [-0.35, -1.0, 33.0, 0.28, 0.6],
  [0.6, -0.8, 17.0, 0.12, 0.7],
  [-0.8, -0.55, 9.0, 0.05, 0.75],
].map(([dx, dz, L, A, Q]) => { const l = Math.hypot(dx, dz); return { dx: dx / l, dz: dz / l, L, A, Q, k: 2 * Math.PI / L, c: Math.sqrt(9.81 / (2 * Math.PI / L)) }; });
const wGLSL = (w) => `vec2(${w.dx.toFixed(5)}, ${w.dz.toFixed(5)}), ${w.L.toFixed(1)}`;
const f1 = (v) => v.toFixed(3);

const COMMON = `
uniform float uTime, uWind, uSeaLvl, uSwell, uNearOn; uniform sampler2D uSeaTex, uNearTex; uniform vec4 uSeaRect, uNearRect;
// profondeur (m, à la marée moyenne ; négative à terre) et attributs de la mer au point p
vec4 seaAt(vec2 p, out float depth){
  vec2 uv = (p - uSeaRect.xy) * uSeaRect.zw;
  vec4 s;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) s = vec4(1.0, p.y > 12000.0 ? 1.0 : 0.0, 0.0, 0.0);
  else s = texture2D(uSeaTex, uv);
  depth = s.r * s.r * 66.0 - 2.0;
  vec2 nv = (p - uNearRect.xy) * uNearRect.zw;
  if (uNearOn > 0.5 && nv.x > 0.0 && nv.y > 0.0 && nv.x < 1.0 && nv.y < 1.0) {
    float e = smoothstep(0.0, 0.06, min(min(nv.x, 1.0 - nv.x), min(nv.y, 1.0 - nv.y)));
    vec4 n = texture2D(uNearTex, nv);
    float nd = n.r * n.r * 26.0 - 2.0;
    if (nd < 23.5) depth = mix(depth, nd, e);
    s.g = mix(s.g, n.g, e);
  }
  return s;
}
// amortissement de la houle : hauts-fonds (le fond freine la vague), lagons abrités, mer formée par le vent
float swellFade(float depth, float calm){ return smoothstep(0.2, 7.0, depth) * (1.0 - calm * 0.85) * uSwell; }
`;

const VERT = `
${COMMON}
varying vec3 vWP; varying float vVZ; varying vec2 vP0;
void gw(vec2 d, float L, float A, float Q, vec2 p0, float f0, inout vec3 P){
  float k = 6.2831853 / L, c = sqrt(9.81 / k), f = k * (dot(d, p0) - c * uTime);
  float a = A * f0;
  P.xz += Q * a * d * cos(f); P.y += a * sin(f);
}
void main(){
  vec3 p = position + vec3(cameraPosition.x, 0.0, cameraPosition.z);
  float r = length(position.xz);
  vec3 P = vec3(p.x, 0.0, p.z);
  if (r < 270.0) {
    float depth; vec4 s = seaAt(p.xz, depth);
    float sw = swellFade(depth, s.b);
    // déplacement réel seulement là où les anneaux sont assez serrés pour la longueur d'onde (pas de crénelage)
    gw(${wGLSL(WAVES[0])}, ${f1(WAVES[0].A)}, ${f1(WAVES[0].Q)}, p.xz, sw * (1.0 - smoothstep(150.0, 260.0, r)), P);
    gw(${wGLSL(WAVES[1])}, ${f1(WAVES[1].A)}, ${f1(WAVES[1].Q)}, p.xz, sw * (1.0 - smoothstep(80.0, 130.0, r)), P);
    gw(${wGLSL(WAVES[2])}, ${f1(WAVES[2].A)} + 0.1 * uWind, ${f1(WAVES[2].Q)}, p.xz, (0.35 + 0.65 * sw) * (1.0 - smoothstep(40.0, 66.0, r)), P);
    gw(${wGLSL(WAVES[3])}, ${f1(WAVES[3].A)} + 0.07 * uWind, ${f1(WAVES[3].Q)}, p.xz, (0.4 + 0.6 * sw) * (1.0 - smoothstep(20.0, 34.0, r)), P);
  }
  P.y += uSeaLvl;
  vWP = P; vP0 = p.xz;
  vec4 mv = viewMatrix * vec4(P, 1.0); vVZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
${COMMON}
uniform float uNight, uCloud, uRain, uFogDensity, uPass, uSplit, uWet, uReflOn, uReflH;
uniform sampler2D uRefl; uniform mat4 uReflMat;
uniform vec3 uSunDir, uSunColor, uMoonDir, uZenith, uHorizon, uFogColor, uAmbient, uFogSun, uFogH;
varying vec3 vWP; varying float vVZ; varying vec2 vP0;
${NOISE_GLSL}
// normale analytique d'une houle de Gerstner (dérivées), et indice de crête
void gn(vec2 d, float L, float A, float Q, vec2 p0, float f0, inout vec3 N, inout float crest){
  float k = 6.2831853 / L, c = sqrt(9.81 / k), f = k * (dot(d, p0) - c * uTime);
  float wa = k * A * f0, s = sin(f), co = cos(f);
  N.xz -= d * wa * co; N.y -= Q * wa * s; crest += A * f0 * s * 2.0;
}
float hgt(vec2 p){
  float a = vnoise(p * 0.21 + vec2(uTime * 0.05, -uTime * 0.09));
  float b = vnoise(p * 0.63 + vec2(-uTime * 0.11, -uTime * 0.07));
  float c = vnoise(p * 1.9 + vec2(uTime * 0.25, -uTime * 0.2));
  return a * 0.5 + b * 0.32 + c * 0.18;
}
void main(){
  if (uPass > 0.5) { if (vVZ > uSplit) discard; } else { if (vVZ <= uSplit) discard; }
  float depth; vec4 sea = seaAt(vP0, depth);
  if (sea.g < 0.5) discard;                      // terres intérieures : pas de mer
  float tide = uSeaLvl - ${SEA.toFixed(1)};
  float D = depth + tide;                        // profondeur réelle sous la surface, marée comprise
  if (D < -0.3) discard;                         // estran découvert à marée basse
  vec3 V = normalize(cameraPosition - vWP);
  float dist = length(cameraPosition - vWP);
  vec2 p = vWP.xz;
  float sw = swellFade(max(depth, 0.0), sea.b);
  // houle par pixel : chaque onde s'efface quand sa longueur d'onde passe sous l'empreinte d'un pixel
  vec3 N = vec3(0.0, 1.0, 0.0); float crest = 0.0;
  gn(${wGLSL(WAVES[0])}, ${f1(WAVES[0].A)}, ${f1(WAVES[0].Q)}, vP0, sw * (1.0 - smoothstep(6000.0, 12000.0, dist)), N, crest);
  gn(${wGLSL(WAVES[1])}, ${f1(WAVES[1].A)}, ${f1(WAVES[1].Q)}, vP0, sw * (1.0 - smoothstep(3000.0, 6000.0, dist)), N, crest);
  gn(${wGLSL(WAVES[2])}, ${f1(WAVES[2].A)} + 0.1 * uWind, ${f1(WAVES[2].Q)}, vP0, (0.35 + 0.65 * sw) * (1.0 - smoothstep(1500.0, 3000.0, dist)), N, crest);
  gn(${wGLSL(WAVES[3])}, ${f1(WAVES[3].A)} + 0.07 * uWind, ${f1(WAVES[3].Q)}, vP0, (0.4 + 0.6 * sw) * (1.0 - smoothstep(800.0, 1600.0, dist)), N, crest);
  // trains secondaires (normales seules) : directions et longueurs variées, amplitude modulée par groupes de vagues,
  // pour casser toute régularité vue de haut
  float grpA = 0.45 + 1.1 * vnoise(vP0 * 0.0035 + vec2(uTime * 0.004, 0.0));
  float grpB = 0.45 + 1.1 * vnoise(vP0 * 0.0027 + vec2(3.1, uTime * 0.003));
  gn(vec2(0.5, -0.866), 47.0, 0.2 * grpA, 0.5, vP0, sw * (1.0 - smoothstep(4000.0, 9000.0, dist)), N, crest);
  gn(vec2(-0.707, -0.707), 23.0, 0.11 * grpB, 0.6, vP0, (0.3 + 0.7 * sw) * (1.0 - smoothstep(2000.0, 4500.0, dist)), N, crest);
  gn(vec2(0.95, -0.31), 12.5, 0.06 * grpA, 0.6, vP0, (0.4 + 0.6 * sw) * (1.0 - smoothstep(1000.0, 2200.0, dist)), N, crest);
  gn(vec2(-0.2, -0.98), 6.3, 0.03 * grpB + 0.02 * uWind, 0.7, vP0, (0.5 + 0.5 * sw) * (1.0 - smoothstep(400.0, 1000.0, dist)), N, crest);
  // clapot de vent (micro-relief), effacé au loin
  float amp = (0.25 + 0.75 * uWind) * (1.0 - smoothstep(60.0, 900.0, dist)) * (1.0 - sea.b * 0.5);
  if (amp > 0.01) {
    float e = 0.12, h0 = hgt(p), hx = hgt(p + vec2(e, 0.0)), hz = hgt(p + vec2(0.0, e));
    N.xz -= vec2(hx - h0, hz - h0) / e * 0.35 * amp;
  }
  N = normalize(N);
  bool under = !gl_FrontFacing;
  if (under) N = -N;
  float NV = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
  vec3 R = reflect(-V, N);
  float ry = max(R.y, 0.0);
  vec3 sky = mix(uHorizon, uZenith, pow(ry, 0.5));
  // reflet plan réel (même plan miroir que les lacs), déformé par la houle
  float rw = uReflOn * (1.0 - smoothstep(0.4, 1.6, abs(uSeaLvl - uReflH))) * (1.0 - smoothstep(900.0, 1600.0, dist));
  if (rw > 0.001 && !under) {
    vec4 rp = uReflMat * vec4(vWP.x, uReflH, vWP.z, 1.0);
    vec2 ruv = rp.xy / rp.w + N.xz * 0.06 / (1.0 + dist * 0.003);
    sky = mix(sky, texture2D(uRefl, clamp(ruv, 0.002, 0.998)).rgb, rw);
  }
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);
  float sd = max(dot(R, uSunDir), 0.0);
  float rough = 1.0 + smoothstep(300.0, 4000.0, dist) * 3.0;      // au loin, la pastille du soleil s'étale en traînée
  float spec = pow(sd, 700.0 / rough) * 30.0 / rough + pow(sd, 60.0) * 0.4;
  vec3 specC = uSunColor * spec * sunUp * (1.0 - uCloud * 0.85) * (1.0 - uRain * 0.6);
  specC += vec3(0.7, 0.78, 1.0) * pow(max(dot(R, uMoonDir), 0.0), 300.0) * 3.0 * uNight * (1.0 - uCloud);
  // absorption par l'eau, canal par canal (le rouge disparaît en premier) : le sable blanc vu à travers 1 à 3 m d'eau
  // devient turquoise aux tropiques, vert d'eau sur la côte tempérée ; le large ne laisse rien passer
  float trop = smoothstep(11800.0, 13200.0, vWP.z);
  float Dc = max(D, 0.0);
  vec3 sigma = mix(vec3(0.42, 0.13, 0.21), vec3(0.40, 0.055, 0.075), trop) * (1.0 + uRain * 0.8);
  float path = Dc * (1.0 + 1.0 / max(abs(V.y), 0.12));
  vec3 T = exp(-sigma * path);
  vec3 scat = mix(vec3(0.010, 0.050, 0.052), vec3(0.004, 0.050, 0.105), trop);
  scat *= uAmbient * 1.4 + 0.06 + uSunColor * max(uSunDir.y, 0.0) * 0.5;
  scat *= 1.0 - uWet * 0.15;
  // lumière qui traverse les crêtes à contre-jour
  float sss = pow(max(dot(V, -uSunDir) * 0.5 + 0.5, 0.0), 4.0) * smoothstep(0.0, 0.5, crest) * sunUp;
  scat += mix(vec3(0.04, 0.2, 0.17), vec3(0.06, 0.4, 0.34), trop) * sss * 0.3 * (1.0 - uNight) * (1.0 - smoothstep(400.0, 2500.0, dist));
  // écume
  float t = uTime;
  float fn = vnoise(p * 0.9 + vec2(t * 0.3, -t * 0.6)) * 0.6 + vnoise(p * 3.7 - vec2(0.0, t * 1.2)) * 0.4;
  float lace = vnoise(p * 7.0 + vec2(t * 0.4, t * 0.2));
  float crestF = smoothstep(0.4, 0.8, crest * (0.25 + uWind * 1.0)) * smoothstep(0.45, 0.78, fn) * (1.0 - smoothstep(250.0, 1200.0, dist));
  // rouleaux sur la crête des récifs : trains successifs qui s'écrasent
  float roll = sin(dot(vP0, vec2(0.18, -0.98)) * 0.098 + t * 1.25 + vnoise(p * 0.03) * 4.0) * 0.5 + 0.5;
  float reef = sea.a * smoothstep(0.25, 0.75, roll * 0.7 + fn * 0.5) * (0.5 + 0.5 * uSwell);
  // ressac : bandes d'écume qui arrivent sur la plage, au rythme des vagues
  float band = sin(D * 4.5 - t * 1.15 + vnoise(p * 0.06) * 6.0) * 0.5 + 0.5;
  float shore = (1.0 - smoothstep(0.1, 1.3, D)) * smoothstep(0.45, 0.85, band * 0.55 + fn * 0.35 + lace * 0.3) * (1.0 - sea.b * 0.6);
  shore += (1.0 - smoothstep(0.0, 0.18, D)) * smoothstep(0.35, 0.7, lace) * 0.8;   // liseré au contact du sable
  float foam = clamp(crestF + reef + shore, 0.0, 1.0) * 0.92;
  vec3 foamC = vec3(0.92, 0.95, 0.96) * (uAmbient * 0.85 + uSunColor * max(uSunDir.y, 0.0) * 0.62 + 0.04);
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  // composition en deux passes : (1) le décor sous l'eau est multiplié par la transmission, (2) on ajoute la lumière
  // diffusée par l'eau, le reflet, l'éclat du soleil, l'écume et le brouillard
  vec3 mulF = T * (1.0 - fres) * (1.0 - foam) * (1.0 - fogF);
  vec3 addC = ((1.0 - fres) * (1.0 - T) * scat + fres * sky + specC) * (1.0 - foam) + foamC * foam;
  vec3 fdv = normalize(vWP - cameraPosition);
  addC = addC * (1.0 - fogF) + (uFogColor + uFogSun * (pow(max(dot(fdv, uSunDir), 0.0), 9.0) + 0.35 * pow(max(dot(fdv, uSunDir), 0.0), 3.0))) * fogF;
  if (under) {
    // vu de dessous : la fenêtre de Snell (le ciel dans un cône), au-delà la réflexion totale de l'eau
    float win = smoothstep(0.62, 0.7, NV);
    mulF = vec3(0.05);
    addC = mix(scat * 2.2 + vec3(0.01, 0.05, 0.06) * uAmbient, mix(uHorizon, uZenith, 0.5) * 0.9 + specC * 0.3, win) * 0.95;
  }
#ifdef OCEAN_MUL
  gl_FragColor = vec4(mulF, 1.0);
  #include <colorspace_fragment>
#else
  gl_FragColor = vec4(addC, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

// anneaux concentriques : serrés près de la caméra (~0,1 m), 7 % plus larges à chaque anneau, puis un dernier à 40 km
function ringGeometry(NA = 128, G = 1.07, R0 = 1.6, RMAX = 22000) {
  const radii = [];
  for (let i = 1; ; i++) { const r = R0 * (Math.pow(G, i) - 1); radii.push(Math.min(r, RMAX)); if (r >= RMAX) break; }
  radii.push(40000);
  const pos = [0, 0, 0], idx = [];
  for (const r of radii) for (let j = 0; j < NA; j++) { const a = j / NA * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let j = 0; j < NA; j++) idx.push(0, 1 + (j + 1) % NA, 1 + j);
  for (let i = 1; i < radii.length; i++) for (let j = 0; j < NA; j++) {
    const a = 1 + (i - 1) * NA + j, b = 1 + (i - 1) * NA + (j + 1) % NA, c = 1 + i * NA + j, d = 1 + i * NA + (j + 1) % NA;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}

export class Ocean {
  constructor(world, scene) {
    this.world = world;
    this.tex = this.bakeSea(world);
    this.near = [0, 1].map(() => {
      const t = new THREE.DataTexture(new Uint8Array(NN * NN * 4), NN, NN, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
    });
    this.front = 0; this.job = null; this.nearCx = null; this.nearCz = null;
    // la carte grossière sert aussi au terrain (rivage mouillé, ressac) : uniformes partagés
    U.uSeaTex.value = this.tex;
    U.uSeaRect.value.set(RECT.x0, RECT.z0, 1 / (RECT.x1 - RECT.x0), 1 / (RECT.z1 - RECT.z0));
    this.uni = {
      uSwell: { value: 1 }, uNearOn: { value: 0 },
      uNearTex: { value: this.near[0] }, uNearRect: { value: new THREE.Vector4(0, 0, 1 / NSPAN, 1 / NSPAN) },
    };
    const uniforms = { ...U, ...this.uni, uPass: PASS, uSplit: SPLIT_UNI, uRefl: REFL.tex, uReflOn: REFL.on, uReflH: REFL.h, uReflMat: REFL.mat };
    // passe 1 : transmission (le fond est multiplié couleur par couleur) ; passe 2 : lumière ajoutée
    this.matMul = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: { OCEAN_MUL: 1 }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    });
    this.mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    const geo = ringGeometry();
    this.meshMul = new THREE.Mesh(geo, this.matMul);
    this.mesh = new THREE.Mesh(geo, this.mat);
    for (const [m, o] of [[this.meshMul, 1], [this.mesh, 2]]) {
      m.layers.mask = (1 << L_NEAR) | (1 << L_FAR);
      m.frustumCulled = false; m.renderOrder = o; m.name = 'ocean';
      scene.add(m);
    }
    this.swell = 1; this.tide = 0;
  }
  // carte grossière de toute la mer (calculée une fois au chargement)
  bakeSea(W) {
    const data = new Uint8Array(TW * TH * 4);
    const sx = (RECT.x1 - RECT.x0) / TW, sz = (RECT.z1 - RECT.z0) / TH;
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const x = RECT.x0 + (i + 0.5) * sx, z = RECT.z0 + (j + 0.5) * sz;
      const k = (j * TW + i) * 4;
      const sea = W.isSea(x, z);
      const d = clamp(SEA - W.height(x, z, false), -2, 64);
      const [calm, crest] = sea ? this.reefAt(x, z) : [0, 0];
      data[k] = Math.round(Math.sqrt((d + 2) / 66) * 255); data[k + 1] = sea ? 255 : 0;
      data[k + 2] = Math.round(calm * 255); data[k + 3] = Math.round(crest * 255);
    }
    const t = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }
  // calme des lagons (à l'intérieur des récifs) et crête des récifs où la houle se brise
  reefAt(x, z) {
    let calm = 0, crest = 0;
    for (const R of REEFS) {
      const e = ell(R, x, z), Rm = (R.rx + R.rz) / 2, rr = (e - 1) * Rm;
      if (rr < 0) calm = Math.max(calm, smooth(-R.w * 0.6, -R.w * 2, rr));
      crest = Math.max(crest, 1 - smooth(R.w * 0.2, R.w * 0.8, Math.abs(rr + R.w * 0.15)));
    }
    for (const I of ISLES) if (I.kind === 'haute') { const e = ell(I, x, z); if (e > 1 && e < 1.32) crest = Math.max(crest, 1 - smooth(0.03, 0.1, Math.abs(e - 1.18))); }
    return [calm, crest];
  }
  // carte fine autour du joueur, calculée par tranches de lignes (≈ 2 ms par image au plus)
  stepNear(cam) {
    const cx = Math.round(cam.x / 256) * 256, cz = Math.round(cam.z / 256) * 256;
    if (!this.job) {
      if (cx === this.nearCx && cz === this.nearCz) return;
      this.job = { cx, cz, x0: cx - NSPAN / 2, z0: cz - NSPAN / 2, row: 0, buf: this.near[1 - this.front].image.data };
    }
    const J = this.job, W = this.world, t0 = performance.now();
    while (J.row < NN && performance.now() - t0 < 2) {
      for (let r = 0; r < 8 && J.row < NN; r++, J.row++) {
        const z = J.z0 + (J.row + 0.5) * NE;
        for (let i = 0; i < NN; i++) {
          const x = J.x0 + (i + 0.5) * NE, k = (J.row * NN + i) * 4;
          const d = clamp(SEA - W.height(x, z, true), -2, 24);
          const sea = z > 8000 && coastDist(x, z) > -230;
          J.buf[k] = Math.round(Math.sqrt((d + 2) / 26) * 255); J.buf[k + 1] = sea ? 255 : 0; J.buf[k + 2] = 0; J.buf[k + 3] = 0;
        }
      }
    }
    if (J.row >= NN) {
      this.front = 1 - this.front;
      const T = this.near[this.front];
      T.needsUpdate = true;
      this.uni.uNearTex.value = T;
      this.uni.uNearRect.value.set(J.x0, J.z0, 1 / NSPAN, 1 / NSPAN);
      this.uni.uNearOn.value = 1;
      this.nearCx = J.cx; this.nearCz = J.cz; this.nearBuf = J.buf; this.nearX0 = J.x0; this.nearZ0 = J.z0;
      this.job = null;
    }
  }
  // profondeur à la marée moyenne (CPU, pour le nageur ou les objets qui flottent)
  depthAt(x, z) {
    if (this.nearBuf) {
      const u = (x - this.nearX0) / NE - 0.5, v = (z - this.nearZ0) / NE - 0.5;
      if (u >= 0 && v >= 0 && u < NN - 1 && v < NN - 1) {
        const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, B = this.nearBuf;
        const s = (a, b) => { const r = B[((j + b) * NN + i + a) * 4] / 255; return r * r * 26 - 2; };
        return (s(0, 0) * (1 - fu) + s(1, 0) * fu) * (1 - fv) + (s(0, 1) * (1 - fu) + s(1, 1) * fu) * fv;
      }
    }
    return SEA - this.world.height(x, z, false);
  }
  // hauteur de la surface (houle comprise) en un point : même formule que le GPU, sans le glissement horizontal des
  // particules d'eau (suffisant pour faire tanguer un nageur ou un objet qui flotte)
  heightAt(x, z, time) {
    const depth = this.depthAt(x, z);
    let calm = 0;
    for (const R of REEFS) { const e = ell(R, x, z), rr = (e - 1) * (R.rx + R.rz) / 2; if (rr < 0) calm = Math.max(calm, smooth(-R.w * 0.6, -R.w * 2, rr)); }
    const sw = smooth(0.2, 7, depth) * (1 - calm * 0.85) * this.swell, wind = U.uWind.value;
    let y = SEA + this.tide;
    for (let i = 0; i < 4; i++) {
      const w = WAVES[i];
      const f0 = i === 0 || i === 1 ? sw : i === 2 ? 0.35 + 0.65 * sw : 0.4 + 0.6 * sw;
      const A = w.A + (i === 2 ? 0.1 * wind : i === 3 ? 0.07 * wind : 0);
      y += A * f0 * Math.sin(w.k * (w.dx * x + w.dz * z - w.c * time));
    }
    return y;
  }
  // chaque image : marée, houle selon le vent, carte fine ; la mer n'est dessinée que si elle peut se voir
  update(cam, tide, wind) {
    this.tide = tide;
    this.swell = 0.55 + 0.9 * wind;
    U.uSeaLvl.value = SEA + tide;
    this.uni.uSwell.value = this.swell;
    const toSea = 10300 - cam.z, h = cam.y - SEA;
    this.mesh.visible = this.meshMul.visible = toSea < 3500 || h > toSea * 0.04;
    if (cam.z > 7600) this.stepNear(cam);
  }
}
