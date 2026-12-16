// WILDERNESS — eaux : lacs, marais, rivière Claire (rapides, Cascade du Voile), Ruisseau des Fûts, brume
import * as THREE from 'three';
import { U, NOISE_GLSL, POST_LIN, FOG_GLSL } from './shaders.js';
import { LAKES, MARSH_LVL, LAKE_ILES, riverX, floorZ, riverW, tribZ, coastDist } from './world.js';
import { L_FAR, L_NEAR } from './terrain.js';
import { smooth, clamp } from './noise.js';

export const PASS = { value: 1 }; // 1 = passe proche, 0 = passe lointaine
export const SPLIT_UNI = { value: 1020 };
// Reflet plan (caméra miroir rendue par main.js) : texture, activation, hauteur du plan, matrice de projection
export const REFL = { tex: { value: null }, on: { value: 0 }, h: { value: 0 }, mat: { value: new THREE.Matrix4() } };

const VERT = `
attribute vec2 aFlow; attribute float aFoam; attribute float aDepth; attribute float aEst; attribute float aEnd;
uniform float uSeaLvl;
varying vec3 vWP; varying vec2 vFlow; varying float vFoam; varying float vDepth; varying float vVZ; varying float vEnd;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // estuaire : la marée montante remonte la rivière (niveau = max(rivière, mer))
  float rise = max(uSeaLvl - wp.y, 0.0) * aEst;
  wp.y += rise;
  vWP = wp.xyz; vFlow = aFlow * (1.0 - smoothstep(0.0, 0.6, rise)); vFoam = aFoam; vDepth = aDepth + rise; vEnd = aEnd;
  vec4 mv = viewMatrix * wp; vVZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform float uTime, uNight, uCloud, uRain, uWind, uFogDensity, uPass, uSplit, uWet, uReflOn, uReflH;
uniform float uIce, uIceSnow;
uniform sampler2D uRefl; uniform mat4 uReflMat;
uniform vec3 uSunDir, uSunColor, uMoonDir, uZenith, uHorizon, uFogColor, uAmbient, uFogSun, uFogH;
varying vec3 vWP; varying vec2 vFlow; varying float vFoam; varying float vDepth; varying float vVZ; varying float vEnd;
${NOISE_GLSL}
${FOG_GLSL}
float hgt(vec2 p, vec2 flow){
  vec2 f = flow * uTime;
  float a = vnoise(p * 0.32 + f * 0.30 + vec2(uTime*0.05, uTime*0.031));
  float b = vnoise(p * 0.85 - f * 0.55 + vec2(-uTime*0.08, uTime*0.06));
  float c = vnoise(p * 2.3 + f * 1.2 + vec2(uTime*0.21, -uTime*0.17));
  return a * 0.55 + b * 0.3 + c * 0.15;
}
float ripples(vec2 p){
  vec2 c = floor(p); float r = 0.0;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 g = c + vec2(float(i),float(j));
    float h = hash12(g); vec2 o = vec2(h, hash12(g+7.3));
    float t = fract(uTime * (0.7 + h*0.6) + h * 13.0);
    float d = length(p - g - o);
    r += sin((d - t*1.1) * 30.0) * smoothstep(0.0, 0.08, t*1.1 - d + 0.08) * smoothstep(0.35, 0.0, d) * (1.0 - t);
  }
  return r;
}
void main(){
  if (uPass > 0.5) { if (vVZ > uSplit) discard; } else { if (vVZ <= uSplit) discard; }
  vec3 V = normalize(cameraPosition - vWP);
  float dist = length(cameraPosition - vWP);
  float spd = length(vFlow);
  float amp = (0.35 + 0.65 * uWind) * (1.0 + spd * 0.6) * (1.0 - smoothstep(150.0, 2500.0, dist) * 0.85);
  vec2 p = vWP.xz;
  float e = 0.09;
  float h0 = hgt(p, vFlow), hx = hgt(p + vec2(e,0.0), vFlow), hz = hgt(p + vec2(0.0,e), vFlow);
  vec3 N = normalize(vec3(-(hx - h0) / e * 0.22 * amp, 1.0, -(hz - h0) / e * 0.22 * amp));
  if (uRain > 0.02 && dist < 60.0) {
    float rp = ripples(p * 1.4) * uRain;
    float rpx = ripples((p + vec2(0.03,0.0)) * 1.4) * uRain;
    float rpz = ripples((p + vec2(0.0,0.03)) * 1.4) * uRain;
    N = normalize(N + vec3(-(rpx-rp)*0.9, 0.0, -(rpz-rp)*0.9));
  }
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  float ry = max(R.y, 0.0);
  vec3 sky = mix(uHorizon, uZenith, pow(ry, 0.5));
  // sans reflet calculé : les berges boisées et les versants occupent le bas du reflet
  vec3 bank = uHorizon * vec3(0.30, 0.37, 0.29) + uAmbient * vec3(0.02, 0.035, 0.015);
  sky = mix(sky, bank, smoothstep(0.32, 0.03, ry) * 0.8);
  // reflet plan réel (même hauteur d'eau que le plan miroir), déformé par les vagues
  float rw = uReflOn * (1.0 - smoothstep(0.6, 2.5, abs(vWP.y - uReflH)));
  if (rw > 0.001) {
    vec4 rp = uReflMat * vec4(vWP.x, uReflH, vWP.z, 1.0);
    vec2 ruv = rp.xy / rp.w + N.xz * (0.035 + 0.02 * spd) / (1.0 + dist * 0.004);
    vec3 rc = texture2D(uRefl, clamp(ruv, 0.002, 0.998)).rgb;
    sky = mix(sky, rc, rw);
  }
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);
  vec3 L = sunUp > 0.0 ? uSunDir : uMoonDir;
  float spec = pow(max(dot(R, uSunDir), 0.0), 380.0) * 26.0 + pow(max(dot(R, uSunDir), 0.0), 40.0) * 0.35;
  vec3 specC = uSunColor * spec * sunUp * (1.0 - uCloud * 0.85);
  float mspec = pow(max(dot(R, uMoonDir), 0.0), 300.0) * 3.0 * uNight * (1.0 - uCloud);
  specC += vec3(0.7, 0.78, 1.0) * mspec;
  // couleur de l'eau en profondeur (diffusion)
  float dth = clamp(vDepth, 0.0, 40.0);
  vec3 deep = vec3(0.012, 0.055, 0.065), shallow = vec3(0.10, 0.20, 0.17);
  vec3 body = mix(shallow, deep, smoothstep(0.3, 7.0, dth)) * (uAmbient * 0.9 + 0.1);
  body *= 1.0 - uWet * 0.15;
  float sss = pow(max(dot(V, -uSunDir) * 0.5 + 0.5, 0.0), 3.0) * 0.08 * sunUp;
  body += vec3(0.1, 0.24, 0.2) * sss * (1.0 - uNight);
  vec3 col = mix(body, sky, fres) + specC;
  // écume : rapides, cascade, berges
  float fn = fbm3(p * 1.7 - vFlow * uTime * 1.4) * 0.6 + vnoise(p * 6.0 - vFlow * uTime * 2.5) * 0.4;
  float shore = smoothstep(0.35, 0.0, dth) * 0.5;
  float foam = smoothstep(0.62 - vFoam * 0.55, 0.85 - vFoam * 0.4, fn + vFoam * 0.25) * clamp(vFoam + shore, 0.0, 1.0);
  vec3 foamC = vec3(0.86, 0.9, 0.92) * (uAmbient * 0.85 + uSunColor * max(uSunDir.y, 0.0) * 0.6 + 0.04);
  col = mix(col, foamC, foam * 0.92);
  float alpha = mix(mix(0.62, 0.92, smoothstep(0.2, 3.0, dth)), 1.0, fres);
  alpha = max(alpha, foam);
  alpha *= smoothstep(0.0, 0.08, dth + vFoam);
  alpha *= 1.0 - vEnd;                                   // l'embouchure se fond dans la mer
  // glace : les eaux dormantes (lacs, marais) gèlent ; les rivières vives, jamais
  float ice = uIce * (1.0 - smoothstep(0.03, 0.2, spd));
  if (ice > 0.002) {
    // fissures : bords de cellules de Voronoï, plus des fêlures fines
    vec2 q = p * 0.11; vec2 ci = floor(q); float f1 = 9.0, f2 = 9.0;
    for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) { vec2 g = ci + vec2(float(i),float(j)); vec2 o = vec2(hash12(g), hash12(g + 3.7)); float d = length(q - g - o); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
    float crack = 1.0 - smoothstep(0.0, 0.035, f2 - f1);
    crack += (1.0 - smoothstep(0.0, 0.02, abs(vnoise(p * 0.9) - 0.5))) * 0.4;
    float clear = smoothstep(0.3, 0.75, vnoise(p * 0.02 + 4.0));         // glace noire transparente / glace blanche bulleuse
    vec3 iceBody = mix(vec3(0.62, 0.74, 0.8), vec3(0.16, 0.25, 0.3), clear) * (uAmbient * 1.1 + uSunColor * max(uSunDir.y, 0.0) * 0.55 + 0.02);
    iceBody *= 1.0 - crack * 0.25 * (1.0 - smoothstep(30.0, 200.0, dist));
    float iceFres = 0.04 + 0.96 * pow(1.0 - max(V.y, 0.0), 5.0);
    vec3 iceCol = mix(iceBody, sky, iceFres * 0.5) + specC * (0.25 + clear * 0.5);
    float sn = smoothstep(0.42, 0.68, fbm3(p * 0.035) + uIceSnow * 0.35) * uIceSnow;   // neige soufflée en congères
    vec3 snowC = vec3(0.92, 0.94, 0.97) * (uAmbient * 1.2 + uSunColor * max(uSunDir.y, 0.0) * 0.75 + 0.03);
    iceCol = mix(iceCol, snowC, sn);
    col = mix(col, iceCol, ice);
    alpha = mix(alpha, 1.0, ice);
  }
  // brouillard exponentiel
  col = applyFog(col, vWP, cameraPosition, uFogDensity, uFogColor, uFogSun, uFogH, uSunDir);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Water {
  constructor(world, scene) {
    this.world = world;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uPass: PASS, uSplit: SPLIT_UNI, uRefl: REFL.tex, uReflOn: REFL.on, uReflH: REFL.h, uReflMat: REFL.mat },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.meshes = [];
    for (const L of LAKES) this.add(this.lake(L, L === LAKES[1] ? 40 : 22), scene);
    this.add(this.marsh(), scene);
    this.add(this.river(), scene);
    this.add(this.tributary(), scene);
    this.mist = this.makeMist(scene);
  }
  add(g, scene) {
    if (!g) return;
    const m = new THREE.Mesh(g, this.mat);
    m.layers.mask = (1 << L_NEAR) | (1 << L_FAR);
    m.renderOrder = 2; m.frustumCulled = true;
    scene.add(m); this.meshes.push(m);
  }
  grid(x0, z0, x1, z1, step, levelFn, keep) {
    const w = this.world;
    const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1;
    const H = new Float32Array(nx * nz), L = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      H[j * nx + i] = w.height(x, z, true); L[j * nx + i] = levelFn(x, z);
    }
    const pos = [], depth = [], idx = [], map = new Int32Array(nx * nz).fill(-1);
    const vid = (i, j) => {
      const k = j * nx + i;
      if (map[k] < 0) { map[k] = pos.length / 3; pos.push(x0 + i * step, L[k], z0 + j * step); depth.push(clamp(L[k] - H[k], -2, 40)); }
      return map[k];
    };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      const lo = Math.min(H[k] - L[k], H[k + 1] - L[k + 1], H[k + nx] - L[k + nx], H[k + nx + 1] - L[k + nx + 1]);
      if (lo > 0.4 || !keep(x0 + i * step, z0 + j * step)) continue;
      const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    const n = pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  lake(L, step) {
    return this.grid(L.cx - L.rx * 1.3, L.cz - L.rz * 1.3, L.cx + L.rx * 1.3, L.cz + L.rz * 1.3, step, () => L.level,
      (x, z) => { const ex = (x - L.cx) / L.rx, ez = (z - L.cz) / L.rz; return ex * ex + ez * ez < 1.6; });
  }
  marsh() {
    const cx = riverX(5100);
    return this.grid(cx - 1500, 4250, cx + 1500, 5900, 24, () => MARSH_LVL, (x, z) => Math.abs(x - riverX(z)) < 1450);
  }
  ribbon(samples) {
    // samples : [{x, z, y, w, tx, tz, flow, foam}]
    const pos = [], flow = [], foam = [], depth = [], est = [], end = [], idx = [];
    const LAT = [-1, -0.55, 0, 0.55, 1];
    for (let s = 0; s < samples.length; s++) {
      const S = samples[s];
      const nx = -S.tz, nz = S.tx;
      for (const l of LAT) {
        pos.push(S.x + nx * S.w * l, S.y, S.z + nz * S.w * l);
        flow.push(S.tx * S.flow, S.tz * S.flow);
        foam.push(S.foam * (1 - Math.abs(l) * 0.3));
        depth.push(1.5 * (1 - l * l) + 0.05);
        est.push(S.est || 0); end.push(S.end || 0);
      }
      if (s > 0 && !S.cut) {
        const a = (s - 1) * 5, b = s * 5;
        for (let k = 0; k < 4; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
    if (est.some(v => v > 0)) { g.setAttribute('aEst', new THREE.Float32BufferAttribute(est, 1)); g.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1)); }
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  river() {
    const w = this.world, S = [];
    let z = -7400, prevY = null;
    const inLake = (x, z) => LAKES.some(L => { const ex = (x - L.cx) / L.rx, ez = (z - L.cz) / L.rz; return ex * ex + ez * ez < 0.9; });
    // de la source à l'estuaire : traverse le marais et le lac des Îles, puis la plaine côtière jusqu'à la mer
    for (;;) {
      const step = (z > -4760 && z < -4660) ? 1.5 : (z < -1500 ? 5 : 9);
      const x = riverX(z), cd = coastDist(x, z);
      if (z > 9000 && cd > -110) break;
      let y = floorZ(z) - 0.55;
      if (z < 9300) {
        if (z > 4300) y = Math.max(y, MARSH_LVL - 0.02);
        if (z > 5880) y = Math.max(LAKE_ILES, y - smooth(5880, 6150, z) * (y - LAKE_ILES));
      } else y = Math.min(y, LAKE_ILES);
      const hc = w.height(x, z, true);
      y = Math.min(y, hc + 1.75);
      const dx = riverX(z + 1) - x, l = Math.hypot(dx, 1);
      const slope = prevY === null ? 0 : Math.max(0, (prevY - y) / step);
      const foam = clamp(slope * 2.2 - 0.05, 0, 1);
      const cut = inLake(x, z);
      S.push({ x, z, y, w: riverW(z) * 0.5 + 6.5, tx: dx / l, tz: 1 / l, flow: 0.35 + Math.min(slope * 6, 2.2), foam, cut: cut || (S.length && S[S.length - 1].skip),
        est: smooth(10000, 10300, z), end: z > 9000 ? smooth(-200, -110, cd) : 0 });
      S[S.length - 1].skip = cut;
      prevY = y; z += step;
    }
    this.cascade = { x: riverX(-4690), z: -4688, y: floorZ(-4690) - 0.5, top: floorZ(-4720) };
    return this.ribbon(S);
  }
  tributary() {
    const w = this.world, S = [];
    const tz0 = tribZ(0);
    let x = riverX(tz0) + 10, prevY = null;
    while (x < 6500) {
      const z = tribZ(x);
      const y = Math.min(w.tribLevel(x), w.height(x, z, true) + 1.0);
      const dz = tribZ(x + 1) - z, l = Math.hypot(1, dz);
      const slope = prevY === null ? 0 : Math.max(0, (prevY - y) / 8);
      S.push({ x, z, y, w: 4.5, tx: 1 / l, tz: dz / l, flow: -(0.3 + Math.min(slope * 6, 1.5)), foam: clamp(slope * 2.5, 0, 0.8) });
      prevY = y; x += 8;
    }
    return this.ribbon(S);
  }
  makeMist(scene) {
    const C = this.cascade, N = 140;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3), s = new Float32Array(N);
    for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - 0.5) * 16; p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = (Math.random() - 0.5) * 10; s[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uAmbient: U.uAmbient, uSunColor: U.uSunColor, uSunDir: U.uSunDir, uPx: U.uPx, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp },
      transparent: true, depthWrite: false,
      vertexShader: `attribute float aSeed; uniform float uTime, uPx; varying float vA;
        void main(){ float t = fract(uTime * 0.07 + aSeed);
          vec3 p = position; p.y = t * 34.0; p.x *= 0.6 + t * 1.6; p.z += t * 18.0 + sin(uTime*0.3 + aSeed*20.0)*3.0;
          vA = sin(t * 3.14159) * 0.16;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (90.0 + 260.0 * t) * (uPx / 2.0 / -mv.z);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uAmbient, uSunColor, uSunDir; varying float vA;
        ${POST_LIN}
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c,c); if (d > 0.25) discard;
          vec3 col = uAmbient * 0.9 + uSunColor * max(uSunDir.y, 0.0) * 0.5;
          gl_FragColor = vec4(postLin(col, 1.0), vA * smoothstep(0.25, 0.0, d)); }`,
    });
    const pts = new THREE.Points(g, m);
    pts.position.set(C.x, C.y - 1, C.z - 4);
    pts.layers.set(L_NEAR); pts.frustumCulled = false; pts.renderOrder = 3;
    scene.add(pts);
    return pts;
  }
  update(camPos) {
    const C = this.cascade;
    this.mist.visible = Math.hypot(camPos.x - C.x, camPos.z - C.z) < 900;
  }
}
