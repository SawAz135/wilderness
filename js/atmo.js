// WILDERNESS — atmosphère : diffusion de Rayleigh et de Mie (modèle analytique de Preetham), évaluée à l'identique
// en GLSL (dôme du ciel) et en JS (couleurs d'horizon et de zénith qui pilotent la brume, la lumière ambiante, l'eau) ;
// texture de bruit des nuages pavable (Perlin-Worley) générée une fois au démarrage.
import * as THREE from 'three';

// ------------------------------------------------------------------ constantes physiques
const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const CUTOFF = 1.6110731556870734, STEEP = 1.5, EE = 1000.0;
export const SKY_POW = 1.6;          // ré-expansion du modèle (pensé pour l'affichage) vers des radiances linéaires saturées
export const ATMO = { turbidity: 3.0, rayleigh: 1.8, mie: 0.0048, mieG: 0.78 };

// paramètres dépendant du soleil (calculés une fois par image côté CPU)
export function atmoParams(sunDir, o = {}, A = ATMO) {
  const zc = Math.max(-1, Math.min(1, sunDir.y));
  o.sunE = EE * Math.max(0, 1 - Math.exp(-((CUTOFF - Math.acos(zc)) / STEEP)));
  o.sunfade = 1 - Math.max(0, Math.min(1, 1 - Math.exp(sunDir.y * 450000 / 450000)));
  const rc = A.rayleigh - (1 - o.sunfade);
  o.betaR = TOTAL_RAYLEIGH.map(v => v * rc);
  const c = 0.2 * A.turbidity * 10e-18;
  o.betaM = MIE_CONST.map(v => 0.434 * c * v * A.mie);
  return o;
}

// rayonnement du ciel clair dans une direction (sans le disque solaire), en espace linéaire de la scène
export function skyRadiance(dir, sunDir, P, out, A = ATMO) {
  const up = Math.max(0, dir.y);
  const za = Math.acos(up);
  const inv = 1 / (Math.cos(za) + 0.15 * Math.pow(93.885 - za * 180 / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const cosT = dir.x * sunDir.x + dir.y * sunDir.y + dir.z * sunDir.z;
  const rPh = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g = A.mieG, g2 = g * g, mPh = 0.07957747154594767 * (1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5);
  const k = Math.min(1, Math.max(0, Math.pow(1 - sunDir.y, 5)));
  const res = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const bR = P.betaR[i], bM = P.betaM[i];
    const Fex = Math.exp(-(bR * sR + bM * sM));
    const ratio = (bR * rPh + bM * mPh) / (bR + bM);
    let Lin = Math.pow(P.sunE * ratio * (1 - Fex), 1.5);
    Lin *= 1 + (Math.pow(P.sunE * ratio * Fex, 0.5) - 1) * k;
    const L0 = 0.1 * Fex;
    const tex = (Lin + L0) * 0.04 + [0, 0.0003, 0.00075][i];
    res[i] = Math.pow(tex, 1 / (1.2 + 1.2 * P.sunfade));
  }
  const n = P.norm === undefined ? 1 : P.norm;
  return out.setRGB(Math.pow(res[0], SKY_POW) * n, Math.pow(res[1], SKY_POW) * n, Math.pow(res[2], SKY_POW) * n);
}
// normalisation : la luminance du zénith suit une courbe douce (l'œil s'adapte), les couleurs gardent leur saturation
export function atmoNorm(sunDir, P) {
  P.norm = 1; const c = skyRadiance({ x: 0, y: 1, z: 0 }, sunDir, P, { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; } });
  const zl = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const e = sunDir.y, t = Math.min(1, Math.max(0, (e + 0.05) / 0.65)), sm = t * t * (3 - 2 * t);
  const f = Math.min(1, Math.max(0, (e + 0.1) / 0.1)), fs = f * f * (3 - 2 * f);   // sous l'horizon, le modèle s'éteint (le crépuscule prend le relais)
  P.norm = Math.min(3, (0.1 + 0.2 * sm) / Math.max(zl, 1e-4)) * fs;
  return P.norm;
}

// même modèle, en GLSL (les uniformes uBetaR, uBetaM, uSunE, uSunfade viennent d'atmoParams)
export const ATMO_GLSL = `
uniform vec3 uBetaR, uBetaM; uniform float uSunE, uSunfade, uMieG, uSkyNorm;
vec3 atmo(vec3 d, vec3 s){
  float up = max(d.y, 0.0);
  float za = acos(up);
  float inv = 1.0 / (cos(za) + 0.15 * pow(max(93.885 - za * 57.29578, 1e-3), -1.253));
  float sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  vec3 Fex = exp(-(uBetaR * sR + uBetaM * sM));
  float cosT = dot(d, s);
  float rPh = 0.05968310365946075 * (1.0 + pow(cosT * 0.5 + 0.5, 2.0));
  float g2 = uMieG * uMieG;
  float mPh = 0.07957747154594767 * (1.0 - g2) / pow(1.0 - 2.0 * uMieG * cosT + g2, 1.5);
  vec3 ratio = (uBetaR * rPh + uBetaM * mPh) / (uBetaR + uBetaM);
  vec3 Lin = pow(uSunE * ratio * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(uSunE * ratio * Fex, vec3(0.5)), clamp(pow(1.0 - s.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  vec3 tex = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  return pow(pow(tex, vec3(1.0 / (1.2 + 1.2 * uSunfade))), vec3(${SKY_POW.toFixed(2)})) * uSkyNorm;
}
// transmittance de l'atmosphère vers le soleil (couleur du disque, de la lumière directe sur les nuages)
vec3 atmoFex(vec3 d){
  float up = max(d.y, 0.0); float za = acos(up);
  float inv = 1.0 / (cos(za) + 0.15 * pow(max(93.885 - za * 57.29578, 1e-3), -1.253));
  return exp(-(uBetaR * 8.4e3 * inv + uBetaM * 1.25e3 * inv));
}`;

// ------------------------------------------------------------------ texture de bruit des nuages (pavable)
// R : Perlin fbm (masses) · G : Worley inversé basse fréquence (bourgeonnement) · B : Worley haute fréquence (érosion) · A : Perlin fin
export function cloudNoise(N = 256) {
  const data = new Uint8Array(N * N * 4);
  const perm = new Uint16Array(512); { const p = [...Array(256).keys()]; let s = 1337; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  const grad = (h, x, y) => { const a = (h & 15) * 0.39269908; return Math.cos(a) * x + Math.sin(a) * y; };
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (x, y, P) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const X0 = ((xi % P) + P) % P, Y0 = ((yi % P) + P) % P, X1 = (X0 + 1) % P, Y1 = (Y0 + 1) % P;
    const h = (a, b) => perm[perm[a & 255] + (b & 255)];
    const u = fade(xf), v = fade(yf);
    const n00 = grad(h(X0, Y0), xf, yf), n10 = grad(h(X1, Y0), xf - 1, yf), n01 = grad(h(X0, Y1), xf, yf - 1), n11 = grad(h(X1, Y1), xf - 1, yf - 1);
    return (n00 + (n10 - n00) * u) + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v;
  };
  const fbm = (x, y, P, oct) => { let s = 0, a = 0.5, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += perlin(x * f, y * f, P * f) * a; n += a; a *= 0.5; f *= 2; } return s / n; };
  const cells = (C, seed) => { const pts = new Float32Array(C * C * 2); let s = seed; for (let i = 0; i < C * C * 2; i++) { s = (s * 48271) % 2147483647; pts[i] = s / 2147483647; } return pts; };
  const worley = (x, y, C, pts) => {
    const cx = Math.floor(x), cy = Math.floor(y); let md = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j, wx = ((gx % C) + C) % C, wy = ((gy % C) + C) % C, k = (wy * C + wx) * 2;
      const dx = gx + pts[k] - x, dy = gy + pts[k + 1] - y, d = dx * dx + dy * dy; if (d < md) md = d;
    }
    return Math.sqrt(md);
  };
  const W1 = cells(5, 911), W2 = cells(10, 4242), W3 = cells(20, 777);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    const pf = fbm(u * 4, v * 4, 4, 5) * 0.5 + 0.5;
    const w1 = 1 - Math.min(1, worley(u * 5, v * 5, 5, W1) * 1.25);
    const w2 = 1 - Math.min(1, worley(u * 10, v * 10, 10, W2) * 1.25);
    const w3 = 1 - Math.min(1, worley(u * 20, v * 20, 20, W3) * 1.25);
    // Perlin-Worley : les masses de Perlin creusées par les cellules de Worley (aspect de chou-fleur)
    const pw = Math.min(1, Math.max(0, pf + (w1 * 0.625 + w2 * 0.25 + w3 * 0.125 - 1) * 0.45 + 0.18));
    data[i] = pw * 255;
    data[i + 1] = (w1 * 0.6 + w2 * 0.4) * 255;
    data[i + 2] = (w2 * 0.55 + w3 * 0.45) * 255;
    data[i + 3] = (fbm(u * 16, v * 16, 16, 3) * 0.5 + 0.5) * 255;
  }
  // étirement de chaque canal sur toute la plage (1 % – 99 %) : la couverture nuageuse devient proportionnelle au réglage
  for (let k = 0; k < 4; k++) {
    const h = new Uint32Array(256); for (let i = k; i < data.length; i += 4) h[data[i]]++;
    let lo = 0, hi = 255, acc = 0; const n = N * N;
    for (let v = 0; v < 256; v++) { acc += h[v]; if (acc >= n * 0.01) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += h[v]; if (acc >= n * 0.01) { hi = v; break; } }
    const sc = 255 / Math.max(1, hi - lo);
    for (let i = k; i < data.length; i += 4) data[i] = Math.max(0, Math.min(255, (data[i] - lo) * sc));
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// transmittance de l'atmosphère vers une direction (couleur de la lumière du soleil)
export function atmoFex(dir, P, out) {
  const up = Math.max(0, dir.y), za = Math.acos(up);
  const inv = 1 / (Math.cos(za) + 0.15 * Math.pow(93.885 - za * 180 / Math.PI, -1.253));
  return out.setRGB(Math.exp(-(P.betaR[0] * 8.4e3 + P.betaM[0] * 1.25e3) * inv), Math.exp(-(P.betaR[1] * 8.4e3 + P.betaM[1] * 1.25e3) * inv), Math.exp(-(P.betaR[2] * 8.4e3 + P.betaM[2] * 1.25e3) * inv));
}
