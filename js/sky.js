// WILDERNESS — ciel, soleil, lune, étoiles, nuages, météo déterministe, pluie, températures
import * as THREE from 'three';
import { U, NOISE_GLSL, POST_LIN } from './shaders.js';
import { hash2, smooth, clamp, lerp } from './noise.js';
import { L_FAR, L_NEAR } from './terrain.js';
import { ATMO, ATMO_GLSL, atmoParams, atmoNorm, atmoFex, skyRadiance, cloudNoise } from './atmo.js';

export const DAY = 86400;
export const YEAR_DAYS = 48;
const LAT = 45.5 * Math.PI / 180;

const WX = [
  { name: 'Grand beau', cloud: 0.12, dark: 0.0, rain: 0, fog: 0, wind: 0.22 },
  { name: 'Nuageux', cloud: 0.58, dark: 0.15, rain: 0, fog: 0, wind: 0.45 },
  { name: 'Pluie', cloud: 0.86, dark: 0.55, rain: 0.6, fog: 0.15, wind: 0.55 },
  { name: 'Brouillard', cloud: 0.45, dark: 0.25, rain: 0, fog: 1, wind: 0.06 },
  { name: 'Forte pluie', cloud: 0.97, dark: 0.8, rain: 1, fog: 0.3, wind: 0.9 },
];
const SEASON_W = [
  [0.36, 0.28, 0.2, 0.1, 0.06], [0.5, 0.25, 0.1, 0.05, 0.1], [0.3, 0.3, 0.2, 0.15, 0.05], [0.3, 0.35, 0.15, 0.15, 0.05],
];
const SEG = 4 * 3600;

export function yearPos(t) { return ((t / DAY) % YEAR_DAYS) / YEAR_DAYS; }
export function seasonOf(t) { return Math.floor(yearPos(t) * 4) % 4; }
export const SEASONS = ['Printemps', 'Été', 'Automne', 'Hiver'];

export class Sky {
  constructor(scene, seed) {
    this.seed = seed;
    this.state = { elev: 0, day: 1, night: 0, cloud: 0, rain: 0, fog: 0, wind: 0.3, wet: 0, temp: 12, wx: 0, wxName: '' };
    // uniformes propres au ciel (atmosphère, nuages)
    this.SU = {
      uBetaR: { value: new THREE.Vector3() }, uBetaM: { value: new THREE.Vector3() }, uSunE: { value: 0 }, uSunfade: { value: 1 }, uMieG: { value: ATMO.mieG }, uSkyNorm: { value: 1 },
      uTwi: { value: 0 }, uCloudTex: { value: cloudNoise(256) }, uCloudOff: { value: new THREE.Vector2(0, 0) }, uCov: { value: 0.3 },
      uCloudBase: { value: 1700 }, uCloudTop: { value: 3300 }, uCloudDens: { value: 0.012 }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() },
      uCloudGnd: { value: new THREE.Color() }, uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uCirrus: { value: 0.3 }, uSkyGrey: { value: new THREE.Color() }, uGreyK: { value: 0 },
      uCloudRT: { value: null }, uCVP: { value: new THREE.Matrix4() }, uCloudOn: { value: 0 }, uRainbow: { value: 0 },
    };
    this.initClouds();
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, U, this.SU), depthWrite: false, side: THREE.BackSide, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
      uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uSunColor, uCamPos; uniform float uNight, uCloud, uCloudDark, uTime, uMoonPhase, uRain;
      uniform float uTwi, uCov, uCloudBase, uCloudTop, uCloudDens, uCirrus, uGreyK; uniform vec2 uCloudOff; uniform sampler2D uCloudTex;
      uniform vec3 uCloudSun, uCloudAmb, uCloudGnd, uLightDir, uSkyGrey;
      uniform sampler2D uCloudRT; uniform mat4 uCVP; uniform float uCloudOn, uRainbow, uFlash; uniform vec3 uFlashDir;
      varying vec3 vDir;
      ${NOISE_GLSL}
      ${ATMO_GLSL}
      vec3 rotStars(vec3 d, float a){ vec3 ax = normalize(vec3(0.0, 0.7133, -0.7009)); float c = cos(a), s = sin(a);
        return d*c + cross(ax,d)*s + ax*dot(ax,d)*(1.0-c); }
      float hg(float c, float g){ float g2 = g*g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0*g*c, 1.5)); }
      float remap(float v, float a, float b){ return clamp((v - a) / max(b - a, 1e-4), 0.0, 1.0); }
      void main(){
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        float sd = dot(d, uSunDir);
        float sunUp = smoothstep(-0.05, 0.05, uSunDir.y);
        // ---- ciel clair : diffusion de Rayleigh et de Mie
        vec3 col = atmo(vec3(d.x, max(d.y, 0.001), d.z), uSunDir);
        // crépuscule : l'heure bleue, la ceinture de Vénus, la lueur orangée qui s'éteint sous l'horizon
        vec2 sh = normalize(uSunDir.xz + 1e-4), dh = normalize(d.xz + 1e-4);
        float toward = dot(sh, dh) * 0.5 + 0.5;
        vec3 twi = mix(vec3(0.018, 0.034, 0.085), vec3(0.042, 0.050, 0.10), 1.0 - up);
        twi += vec3(0.42, 0.16, 0.05) * pow(toward, 3.0) * exp(-up * 9.0);
        twi += vec3(0.10, 0.055, 0.09) * pow(1.0 - toward, 2.0) * exp(-pow((up - 0.12) / 0.09, 2.0)) ;
        col += twi * uTwi;
        // nuit : bleu profond, halo de la lune
        float mB = (1.0 - abs(uMoonPhase - 0.5) * 2.0) * smoothstep(-0.05, 0.2, uMoonDir.y);
        vec3 nightC = vec3(0.0018, 0.0032, 0.0075) + vec3(0.006, 0.010, 0.022) * (1.0 - up) * 0.6;
        nightC += vec3(0.010, 0.015, 0.028) * mB * (0.4 + 2.5 * pow(max(dot(d, uMoonDir), 0.0), 12.0));
        col = mix(col, nightC, uNight * (1.0 - uTwi * 0.5));
        // sous l'horizon (rarement visible : mer lointaine)
        if (d.y < 0.0) col *= mix(1.0, 0.55, smoothstep(0.0, -0.25, d.y));
        // ciel couvert : la voûte grise remplace le bleu
        col = mix(col, uSkyGrey * (0.85 + 0.25 * up), uGreyK);
        // ---- étoiles et Voie lactée
        if (uNight > 0.01) {
          vec3 sdir = rotStars(d, uTime * 0.0000727 * 24.0);
          // repère galactique : pôle gn, centre galactique gc (Sagittaire) ; longitude le long de la bande
          vec3 gn = normalize(vec3(0.35, 0.25, 0.9)), gc = normalize(cross(gn, vec3(0.0, 1.0, 0.0)));
          vec3 gb = cross(gn, gc);
          float lat = dot(sdir, gn), lon = atan(dot(sdir, gb), dot(sdir, gc));
          float core = exp(-lon * lon / 0.35);                       // bulbe central
          float wdt = 0.13 + 0.09 * core;
          float band = exp(-pow(lat / wdt, 2.0));
          // poussières : grande rift sombre au milieu de la bande, filaments fins
          float f1 = fbm3(vec2(lon * 6.0, lat * 22.0) + 3.0), f2 = fbm3(vec2(lon * 19.0, lat * 60.0) + 11.0);
          float rift = exp(-pow((lat + 0.012 * sin(lon * 3.0)) / (0.028 + 0.03 * core), 2.0)) * smoothstep(0.35, 0.7, f1) * (0.5 + 0.5 * core);
          float dust = clamp(rift * 0.85 + smoothstep(0.52, 0.8, f2) * 0.45 * band, 0.0, 0.92);
          float glow = band * (0.45 + 0.55 * fbm3(vec2(lon * 9.0, lat * 30.0) + 5.0)) * (0.55 + 1.6 * core);
          vec3 mwC = mix(vec3(0.045, 0.052, 0.075), vec3(0.085, 0.07, 0.055), core) * glow * (1.0 - dust);
          // étoiles : densité plus forte dans la bande, magnitudes en loi de puissance, couleurs de corps noir
          vec3 cell = floor(sdir * 640.0);
          float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
          float h2 = fract(h * 917.31 + 0.137);
          float dens = 0.9975 - 0.0035 * band * (1.0 - dust);
          vec3 cf = fract(sdir * 640.0) - 0.5;
          vec3 jit = vec3(fract(h * 53.1), fract(h * 71.7), fract(h * 97.3)) - 0.5;
          float pd = length(cf - jit * 0.6);
          float mag = pow(h2, 6.0);                                    // beaucoup de faibles, peu de brillantes
          float tw = 0.7 + 0.3 * sin(uTime * (2.0 + h * 6.0) + h * 90.0) * (0.3 + 0.7 * (1.0 - smoothstep(0.0, 0.35, d.y)));
          float star = step(dens, h) * (0.25 + 3.5 * mag) * tw * smoothstep(0.5, 0.15, pd);
          vec3 sc = mag > 0.5 ? mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.68), h * 3.0 - floor(h * 3.0)) : mix(vec3(1.0, 0.86, 0.7), vec3(0.78, 0.86, 1.0), fract(h * 331.0));
          // lueur nocturne (airglow) verdâtre au ras de l'horizon
          vec3 air = vec3(0.0025, 0.0055, 0.003) * exp(-up * 10.0);
          float clear = smoothstep(0.0, 0.12, d.y) * (1.0 - uCloud * 0.9) * (1.0 - mB * 0.55);
          col += (sc * star * 0.9 + mwC) * uNight * clear + air * uNight * (1.0 - uCloud * 0.7);
        }
        // ---- soleil : disque assombri au limbe, couleur filtrée par l'atmosphère
        float disk = smoothstep(0.99962, 0.99982, sd);
        vec3 sunC = atmoFex(uSunDir) * 46.0;
        col += sunC * disk * (0.55 + 0.45 * sqrt(max(0.0, (sd - 0.99962) / 0.00038))) * sunUp;
        // ---- lune avec sa phase
        float md = dot(d, uMoonDir);
        if (md > 0.99966) {
          vec3 r = normalize(cross(uMoonDir, vec3(0.0,1.0,0.0)));
          vec3 u2 = cross(r, uMoonDir);
          vec2 q = vec2(dot(d - uMoonDir*md, r), dot(d - uMoonDir*md, u2)) / 0.026;
          float rr = dot(q,q);
          if (rr < 1.0) {
            vec3 n = normalize(r*q.x + u2*q.y - uMoonDir*sqrt(1.0-rr));
            float lit = smoothstep(-0.05, 0.1, dot(n, uSunDir));
            float mare = 0.78 + 0.22 * vnoise(q*3.0+4.0) * (0.8 + 0.2 * vnoise(q * 11.0));
            // la part non éclairée laisse voir le ciel le jour ; la nuit, elle masque les étoiles
            float ma = smoothstep(1.0, 0.9, rr);
            col = mix(col, col * (1.0 - 0.9 * uNight), ma);
            col += vec3(0.95,0.94,0.88) * mare * lit * mix(0.35, 1.1, uNight) * ma;
          }
        }
        // ---- cirrus : voile fibreux très haut (annonce la pluie)
        if (d.y > 0.0 && uCirrus > 0.01) {
          vec2 cu = d.xz / (d.y + 0.06) * 0.6 + uCloudOff * 0.00004;
          vec2 ca = vec2(cu.x * 0.35 + cu.y * 0.12, cu.y * 1.4 - cu.x * 0.3);
          float ci = texture2D(uCloudTex, ca * 0.6).a * 0.6 + texture2D(uCloudTex, ca * 1.9 + 0.3).r * 0.4;
          ci = smoothstep(0.42, 0.85, ci) * uCirrus * smoothstep(0.0, 0.25, d.y);
          vec3 cc = uCloudSun * (0.06 + 0.5 * hg(sd, 0.7)) + uCloudAmb * 0.9;
          col = mix(col, cc, ci * 0.6);
        }
        // ---- cumulus en volume : calculés dans une passe à mi-résolution accumulée dans le temps (voir renderClouds)
        float cOp = uCloud * 0.8;
        if (uCloudOn > 0.5 && d.y > 0.0) {
          vec4 cp = uCVP * vec4(d, 0.0);
          if (cp.w > 0.0) {
            vec2 cuv = cp.xy / cp.w * 0.5 + 0.5;
            if (cuv.x >= 0.0 && cuv.x <= 1.0 && cuv.y >= 0.0 && cuv.y <= 1.0) { vec4 c = texture2D(uCloudRT, cuv); col = col * c.a + c.rgb; cOp = 1.0 - c.a; }
          }
        }
        // ---- éclair : la masse nuageuse s'illumine de l'intérieur autour du coup de foudre, et toute la voûte pâlit
        if (uFlash > 0.001) {
          float fa = max(dot(d, normalize(uFlashDir)), 0.0);
          float lit = (0.22 + 3.0 * pow(fa, 7.0) + 1.2 * pow(fa, 40.0)) * uFlash;
          col += vec3(0.52, 0.56, 0.88) * lit * (0.08 + 0.7 * cOp) * smoothstep(-0.1, 0.05, d.y);
        }
        // ---- arc-en-ciel : arc primaire (40,6°–42,4°, rouge à l'extérieur), secondaire inversé (50,4°–53,4°),
        // bande sombre d'Alexandre entre les deux, ciel plus clair à l'intérieur de l'arc ; il naît là où la pluie tombe encore
        if (uRainbow > 0.005 && d.y > -0.02) {
          float ang = degrees(acos(clamp(dot(d, -uSunDir), -1.0, 1.0)));
          float t1 = (ang - 40.4) / 2.2, t2 = (53.6 - ang) / 3.4;
          vec3 b1 = clamp(vec3(1.6 - abs(t1 * 4.0 - 3.5), 1.5 - abs(t1 * 4.0 - 2.2), 1.6 - abs(t1 * 4.0 - 0.7)), 0.0, 1.0) * smoothstep(0.0, 0.18, t1) * (1.0 - smoothstep(0.82, 1.0, t1));
          vec3 b2 = clamp(vec3(1.6 - abs(t2 * 4.0 - 3.5), 1.5 - abs(t2 * 4.0 - 2.2), 1.6 - abs(t2 * 4.0 - 0.7)), 0.0, 1.0) * smoothstep(0.0, 0.18, t2) * (1.0 - smoothstep(0.82, 1.0, t2));
          float az = atan(d.z, d.x);
          float curtain = smoothstep(0.25, 0.65, vnoise(vec2(az * 2.2, 3.0) + uTime * 0.002)) * smoothstep(-0.02, 0.05, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
          float lum = dot(uZenith + uHorizon, vec3(0.3, 0.59, 0.11)) * 0.5 + 0.02;
          float k = uRainbow * curtain;
          col *= 1.0 + (1.0 - smoothstep(36.0, 40.5, ang)) * 0.22 * k;
          col *= 1.0 - smoothstep(42.4, 43.6, ang) * (1.0 - smoothstep(49.2, 50.4, ang)) * 0.16 * k;
          col += (b1 * 1.05 + b2 * 0.38) * lum * 1.4 * k;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mat = mat;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(20000, 48, 24), mat);
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    this.dome.layers.set(L_FAR);
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 700;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.sun.layers.enableAll();
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd4ee, 0x3a3524, 0.8);
    this.hemi.layers.enableAll();
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xaabbcc, 0.00009);
    this.scene = scene;

    // Pluie : traits autour de la caméra
    const RN = 2600, pos = new Float32Array(RN * 2 * 3), end = new Float32Array(RN * 2);
    for (let i = 0; i < RN; i++) {
      const x = Math.random() * 44 - 22, y = Math.random() * 30, z = Math.random() * 44 - 22;
      for (let k = 0; k < 2; k++) { pos.set([x, y, z], (i * 2 + k) * 3); end[i * 2 + k] = k; }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uCamPos: U.uCamPos, uRain: U.uRain, uWind: U.uWind, uLight: { value: 1 }, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp },
      transparent: true, depthWrite: false,
      vertexShader: `attribute float aEnd; uniform float uTime, uRain, uWind; uniform vec3 uCamPos; varying float vA;
        void main(){ vec3 p = position; float sp = 9.0 + fract(p.x*13.7)*3.0;
          p.y = mod(p.y - uTime*sp, 30.0) - 12.0;
          p.x += uWind * 2.5 * (p.y);
          p.x = mod(p.x + 22.0 - uCamPos.x * 1.0, 44.0) - 22.0; p.z = mod(p.z + 22.0 - uCamPos.z, 44.0) - 22.0;
          vec3 w = vec3(p.x + uCamPos.x, p.y + uCamPos.y, p.z + uCamPos.z);
          w.y -= aEnd * 0.55; w.x -= aEnd * uWind * 0.25;
          vA = step(fract(position.z*7.31), uRain) * (0.25 + 0.2*aEnd);
          gl_Position = projectionMatrix * viewMatrix * vec4(w,1.0); }`,
      fragmentShader: `varying float vA; uniform float uLight; ${POST_LIN} void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(postLin(vec3(0.72,0.76,0.82)*uLight, 1.0), vA); }`,
    });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false; this.rain.layers.set(L_NEAR);
    scene.add(this.rain);
    this._c1 = new THREE.Color(); this._c2 = new THREE.Color();
  }
  // ------------------------------------------------------------------ cumulus volumétriques
  // Passe dédiée à mi-résolution : marche de rayon plus fine (16-30 pas), décalage de pas différent à chaque image,
  // puis accumulation temporelle reprojetée par direction (les nuages sont « à l'infini ») : plus de tranches ni de trame.
  initClouds() {
    this.cCam = new THREE.PerspectiveCamera(60, 1, 1, 10);
    this.cRT = [null, null]; this.cIdx = 0; this.cFrame = 0; this.cW = 0; this.cH = 0; this.cOK = false;
    this._cRot = new THREE.Matrix4(); this._cView = new THREE.Matrix4(); this._cPrev = new THREE.Matrix4(); this._cLast = new THREE.Vector3(1e9, 0, 0);
    const SU = this.SU;
    this.cMat = new THREE.ShaderMaterial({
      uniforms: {
        uCamPos: U.uCamPos, uTime: U.uTime, uCloudTex: SU.uCloudTex, uCloudOff: SU.uCloudOff, uCov: SU.uCov, uCloudBase: SU.uCloudBase, uCloudTop: SU.uCloudTop,
        uCloudDens: SU.uCloudDens, uCloudSun: SU.uCloudSun, uCloudAmb: SU.uCloudAmb, uCloudGnd: SU.uCloudGnd, uLightDir: SU.uLightDir,
        uProjInv: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        tHist: { value: null }, uHistOK: { value: 0 }, uBlend: { value: 0.12 }, uFrame: { value: 0 }, uCloudDelta: { value: new THREE.Vector2() }, uPrevCam: { value: new THREE.Vector3() },
      },
      defines: { CLOUD_STEPS: 20 }, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vNdc; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
      uniform vec3 uCamPos, uCloudSun, uCloudAmb, uCloudGnd, uLightDir; uniform float uTime, uCov, uCloudBase, uCloudTop, uCloudDens, uHistOK, uBlend, uFrame;
      uniform vec2 uCloudOff, uCloudDelta; uniform vec3 uPrevCam; uniform sampler2D uCloudTex, tHist; uniform mat4 uProjInv, uCamRot, uPrevVP;
      varying vec2 vNdc;
      float hg(float c, float g){ float g2 = g*g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0*g*c, 1.5)); }
      float remap(float v, float a, float b){ return clamp((v - a) / max(b - a, 1e-4), 0.0, 1.0); }
      // densité : masses Perlin-Worley, base plate de condensation, dômes qui montent avec la masse,
      // puis érosion fine à deux échelles (bas effiloché, sommets en choux-fleurs), cisaillée avec l'altitude pour un relief 3D
      float cloudD(vec3 p, bool fine){
        float hf = (p.y - uCloudBase) / (uCloudTop - uCloudBase);
        if (hf < 0.0 || hf > 1.0) return 0.0;
        vec2 uv = (p.xz + uCloudOff) * (1.0 / 6500.0);
        vec4 n = texture2D(uCloudTex, uv);
        vec4 w = texture2D(uCloudTex, uv * 0.17 + 0.37);
        float shape = n.r * 0.45 + n.g * 0.55;
        shape = clamp(shape * (0.62 + 0.76 * w.r), 0.0, 1.0);
        float dens0 = shape * smoothstep(0.0, 0.06, hf) - hf * hf * 0.6 - hf * 0.08;
        float d = remap(dens0, 1.0 - uCov, 1.0 - uCov + 0.085);
        if (fine && d > 0.0) {
          vec4 m = texture2D(uCloudTex, uv * 4.3 + vec2(uTime * 0.00025, p.y * 0.00009));
          vec4 m2 = texture2D(uCloudTex, uv * 15.7 + vec2(p.y * 0.0019, -p.y * 0.0013) + vec2(0.0, uTime * 0.0006));
          float er = m.b * 0.5 + m2.b * 0.3 + m2.a * 0.2;
          er = mix(1.0 - er, er, smoothstep(0.03, 0.35, hf));
          d = remap(d, er * 0.6 * (1.0 - hf * 0.25), 1.0);
        }
        return d;
      }
      void main(){
        vec4 v = uProjInv * vec4(vNdc, 1.0, 1.0);
        vec3 d = normalize(mat3(uCamRot) * (v.xyz / v.w));
        vec3 ro = uCamPos;
        vec3 L = vec3(0.0); float T = 1.0, fade = 0.0, wS = 0.0, tS = 0.0, tMid = -1.0;
        if (uCov > 0.02 && d.y > 0.002) {
          float tb = (uCloudBase - ro.y) / d.y, tt = (uCloudTop - ro.y) / d.y;
          float t0 = max(min(tb, tt), 0.0), t1 = max(tb, tt);
          if (t1 > 0.0 && t0 < 45000.0) {
            t1 = min(t1, t0 + 3600.0); tMid = (t0 + t1) * 0.5;
            float dt = (t1 - t0) / float(CLOUD_STEPS);
            // bruit de gradient entrelacé, décalé à chaque image : l'accumulation temporelle en fait un dégradé lisse
            float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
            float t = t0 + dt * jit;
            float cl = dot(d, uLightDir);
            float ph = mix(hg(cl, 0.62), hg(cl, -0.25), 0.3) * 12.566;
            for (int i = 0; i < CLOUD_STEPS; i++) {
              vec3 p = ro + d * t;
              float den = cloudD(p, true);
              if (den > 0.003) {
                float hf = clamp((p.y - uCloudBase) / (uCloudTop - uCloudBase), 0.0, 1.0);
                float l1 = cloudD(p + uLightDir * 120.0, false), l2 = cloudD(p + uLightDir * 420.0, false);
                float od = (l1 * 120.0 + l2 * 380.0) * uCloudDens * 0.5;
                float beer = max(exp(-od), exp(-od * 0.25) * 0.38);
                float powder = 1.0 - exp(-den * 3.0);
                vec3 Ls = uCloudSun * beer * ph * mix(0.4, 1.0, powder) + mix(uCloudGnd, uCloudAmb, smoothstep(0.0, 0.85, hf)) * mix(0.75, 1.0, beer);
                float Ts = exp(-den * uCloudDens * dt);
                float a = T * (1.0 - Ts); L += a * Ls; wS += a; tS += a * t;
                T *= Ts;
                if (T < 0.015) break;
              }
              t += dt;
            }
            fade = exp(-t0 * 0.000042) * smoothstep(-0.01, 0.04, d.y + (ro.y - uCloudBase) * 0.00002);
          }
        }
        vec4 cur = vec4(L * fade, 1.0 - (1.0 - T) * fade);
        if (uHistOK > 0.5) {
          // reprojection : le point du nuage (profondeur moyenne pondérée) a dérivé avec le vent, et la caméra a bougé
          vec3 pd = d;
          if (tMid > 0.0) { float tr = wS > 0.001 ? tS / wS : tMid; pd = normalize(ro + d * tr + vec3(uCloudDelta.x, 0.0, uCloudDelta.y) - uPrevCam); }
          vec4 pc = uPrevVP * vec4(pd, 0.0);
          if (pc.w > 0.0) {
            vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
            if (puv.x >= 0.0 && puv.x <= 1.0 && puv.y >= 0.0 && puv.y <= 1.0) cur = mix(texture2D(tHist, puv), cur, uBlend);
          }
        }
        gl_FragColor = cur;
      }`,
    });
    this.cScene = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cMat); q.frustumCulled = false; this.cScene.add(q);
    this.cOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // à appeler avant le rendu de l'image (et des reflets) : met à jour la texture des nuages vue depuis camFar
  renderClouds(renderer, cam, quality) {
    const SU = this.SU;
    if (SU.uCov.value <= 0.02 || !(quality && quality.cloudSteps > 0)) { SU.uCloudOn.value = 0; this.cOK = false; return; }
    const db = renderer.getDrawingBufferSize(this._cdb || (this._cdb = new THREE.Vector2()));
    const sc = quality.cloudScale || 0.5, M = 1.12;
    const w = Math.max(16, Math.round(db.x * sc * M)), h = Math.max(16, Math.round(db.y * sc * M));
    if (w !== this.cW || h !== this.cH) {
      for (const r of this.cRT) if (r) r.dispose();
      const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
      this.cRT = [new THREE.WebGLRenderTarget(w, h, opt), new THREE.WebGLRenderTarget(w, h, opt)];
      this.cW = w; this.cH = h; this.cOK = false;
    }
    const steps = quality.cloudSteps;
    if (this.cMat.defines.CLOUD_STEPS !== steps) { this.cMat.defines.CLOUD_STEPS = steps; this.cMat.needsUpdate = true; }
    // caméra des nuages : même orientation et même rapport que camFar, champ un peu plus large (marge pour les reflets et les rotations)
    const cc = this.cCam, fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * M);
    cc.fov = THREE.MathUtils.radToDeg(fov); cc.aspect = cam.aspect; cc.updateProjectionMatrix();
    this._cRot.extractRotation(cam.matrixWorld);
    this._cView.copy(this._cRot).transpose();
    const VP = SU.uCVP.value;
    const u = this.cMat.uniforms;
    u.uProjInv.value.copy(cc.projectionMatrixInverse); u.uCamRot.value.copy(this._cRot);
    // l'historique n'est valable que si la caméra n'a pas sauté (téléportation, sommeil, cinématique)
    const jump = this._cLast.distanceTo(cam.position) > 40;
    u.uHistOK.value = this.cOK && !jump ? 1 : 0;
    u.uPrevVP.value.copy(this._cPrev);
    const off = SU.uCloudOff.value, po = this._cOffPrev || (this._cOffPrev = off.clone());
    u.uCloudDelta.value.set(off.x - po.x, off.y - po.y); po.copy(off);
    u.uPrevCam.value.copy(jump ? cam.position : this._cLast);
    u.uBlend.value = quality.cloudBlend || 0.12;
    this.cFrame = (this.cFrame + 1) % 64; u.uFrame.value = this.cFrame;
    const src = this.cRT[this.cIdx], dst = this.cRT[1 - this.cIdx];
    u.tHist.value = src.texture;
    const prevT = renderer.getRenderTarget(), prevAC = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(dst); renderer.render(this.cScene, this.cOrtho);
    renderer.setRenderTarget(prevT); renderer.autoClear = prevAC;
    this.cIdx = 1 - this.cIdx;
    VP.multiplyMatrices(cc.projectionMatrix, this._cView);
    this._cPrev.copy(VP);
    this._cLast.copy(cam.position);
    SU.uCloudRT.value = dst.texture; SU.uCloudOn.value = 1; this.cOK = true;
  }
  wxSegment(k) {
    const t0 = k * SEG; const s = seasonOf(t0); const W = SEASON_W[s];
    let r = hash2(k, 77, this.seed), i = 0;
    for (; i < W.length - 1; i++) { if (r < W[i]) break; r -= W[i]; }
    const hour = (t0 % DAY) / 3600;
    if (i === 3 && !(hour >= 2 && hour <= 8)) i = 1;
    return i;
  }
  weatherAt(t) {
    const k = Math.floor(t / SEG), p = (t - k * SEG) / SEG;
    const a = WX[this.wxSegment(k)], b = WX[this.wxSegment(k + 1)];
    const m = smooth(0.55, 1.0, p);
    const o = {};
    for (const key of ['cloud', 'dark', 'rain', 'fog', 'wind']) o[key] = lerp(a[key], b[key], m);
    // voile de cirrus annonciateur
    if (b.rain > 0 && a.rain === 0) o.cloud = Math.max(o.cloud, 0.3 + 0.25 * p);
    o.wx = m < 0.5 ? this.wxSegment(k) : this.wxSegment(k + 1);
    o.next = this.wxSegment(k + 1);
    return o;
  }
  sunVec(t, out) {
    const yp = yearPos(t);
    const dec = 23.4 * Math.PI / 180 * Math.cos(2 * Math.PI * (yp - 0.29));
    const H = ((t % DAY) / DAY - 0.5) * 2 * Math.PI;
    const x = -Math.cos(dec) * Math.sin(H);
    const y = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H);
    const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(H);
    return out.set(x, y, -north).normalize();
  }
  moonVec(t, out) {
    const phase = ((t / DAY) % 8) / 8;
    const tm = t + phase * DAY;
    const H = ((tm % DAY) / DAY - 0.5) * 2 * Math.PI, dec = -0.2;
    const x = -Math.cos(dec) * Math.sin(H);
    const y = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H);
    const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(H);
    return { v: out.set(x, y, -north).normalize(), phase };
  }
  // Température de l'air dans la vallée (400 m) à l'instant t
  airTemp(t, w) {
    const yp = yearPos(t);
    const c = Math.cos(2 * Math.PI * (yp - 0.29)); // 1 en plein été, -1 en hiver
    const s = Math.sin(2 * Math.PI * (yp - 0.29));
    const tDay = 13.5 + 12.5 * c - 0.5 * s, tNight = 1.5 + 11.5 * c;
    const hour = (t % DAY) / 3600;
    const f = 0.5 + 0.5 * Math.sin(2 * Math.PI * (hour - 9) / 24);
    const amp = 1 - 0.5 * w.cloud;
    const mid = (tDay + tNight) / 2;
    return mid + ((tDay - tNight) / 2) * (2 * f - 1) * amp - 2.5 * w.rain;
  }
  update(dt, t, camPos, renderer, quality) {
    const S = this.state;
    const w = this.weatherAt(t);
    S.cloud = w.cloud; S.rain = w.rain; S.fog = w.fog; S.wind = w.wind; S.wx = w.wx; S.wxName = WX[w.wx].name; S.next = w.next;
    const sunV = this.sunVec(t, U.uSunDir.value);
    const { v: moonV, phase } = this.moonVec(t, U.uMoonDir.value);
    U.uMoonPhase.value = phase;
    const el = sunV.y; S.elev = el;
    const day = smooth(-0.06, 0.3, el), night = 1 - smooth(-0.18, 0.02, el);
    S.day = day; S.night = night;
    const cl = w.cloud, dk = w.dark, SU = this.SU;
    // ---- atmosphère
    const P = this._P || (this._P = {});
    atmoParams(sunV, P); atmoNorm(sunV, P);
    SU.uBetaR.value.set(P.betaR[0], P.betaR[1], P.betaR[2]); SU.uBetaM.value.set(P.betaM[0], P.betaM[1], P.betaM[2]);
    SU.uSunE.value = P.sunE; SU.uSunfade.value = P.sunfade; SU.uSkyNorm.value = P.norm;
    const twi = smooth(-0.21, -0.02, el) * (1 - smooth(0.0, 0.1, el));
    SU.uTwi.value = twi;
    const moonB = (1 - Math.abs(phase - 0.5) * 2) * smooth(0.0, 0.2, moonV.y);
    // ciel couvert : voûte grise, plus sombre sous la pluie
    const greyK = smooth(0.55, 0.97, cl) * 0.92;
    const gl = lerp(0.004, 0.6 - dk * 0.42, day) + twi * 0.05;
    SU.uGreyK.value = greyK; SU.uSkyGrey.value.setRGB(gl * 0.94, gl * 0.98, gl * 1.04);
    // couleurs du ciel côté CPU (même modèle) : zénith, horizon moyen, horizon face au soleil
    const sky = (x, y, z, o) => {
      const dir = { x, y: Math.max(y, 0.001), z };
      skyRadiance(dir, sunV, P, o);
      const up = Math.max(y, 0), sl = Math.hypot(sunV.x, sunV.z) || 1, dl = Math.hypot(x, z) || 1;
      const tw = ((sunV.x * x + sunV.z * z) / (sl * dl)) * 0.5 + 0.5;
      const tA = Math.pow(tw, 3) * Math.exp(-up * 9), tB = Math.pow(1 - tw, 2) * Math.exp(-Math.pow((up - 0.12) / 0.09, 2));
      o.r += (lerp(0.018, 0.042, 1 - up) + 0.42 * tA + 0.10 * tB) * twi;
      o.g += (lerp(0.034, 0.050, 1 - up) + 0.16 * tA + 0.055 * tB) * twi;
      o.b += (lerp(0.085, 0.10, 1 - up) + 0.05 * tA + 0.09 * tB) * twi;
      const nk = night * (1 - twi * 0.5);
      const nr = 0.0018 + 0.0036 * (1 - up) + 0.01 * moonB, ng = 0.0032 + 0.006 * (1 - up) + 0.015 * moonB, nb = 0.0075 + 0.0132 * (1 - up) + 0.028 * moonB;
      o.r = lerp(o.r, nr, nk); o.g = lerp(o.g, ng, nk); o.b = lerp(o.b, nb, nk);
      const gk = (0.85 + 0.25 * up);
      o.r = lerp(o.r, gl * 0.94 * gk, greyK); o.g = lerp(o.g, gl * 0.98 * gk, greyK); o.b = lerp(o.b, gl * 1.04 * gk, greyK);
      return o;
    };
    const Z = sky(0, 1, 0, this._c1);
    const H = this._c2.setRGB(0, 0, 0), tmp = this._c3 || (this._c3 = new THREE.Color());
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; sky(Math.cos(a), 0.06, Math.sin(a), tmp); H.r += tmp.r / 8; H.g += tmp.g / 8; H.b += tmp.b / 8; }
    const sl = Math.hypot(sunV.x, sunV.z) || 1;
    const Ht = sky(sunV.x / sl, 0.06, sunV.z / sl, this._c4 || (this._c4 = new THREE.Color()));
    // brouillard : l'horizon devient blanc laiteux
    const fogMix = w.fog;
    if (fogMix > 0) H.lerp(tmp.setRGB(1, 1, 1).multiplyScalar(lerp(0.03, 0.62, day)), fogMix * 0.75);
    U.uZenith.value.copy(Z); U.uHorizon.value.copy(H);
    U.uNight.value = night; U.uCloud.value = cl; U.uCloudDark.value = dk; U.uRain.value = w.rain; U.uWind.value = w.wind;
    // ---- lumière du soleil : filtrée par l'épaisseur d'air (blanche à midi, ambrée puis rouge au couchant)
    const fx = atmoFex({ x: sunV.x, y: Math.max(sunV.y, 0.0), z: sunV.z }, P, this._c5 || (this._c5 = new THREE.Color()));
    const fm = Math.max(fx.r, fx.g, fx.b, 1e-4);
    const sc = U.uSunColor.value;
    sc.setRGB(lerp(1.0, fx.r / fm, 0.8), lerp(0.97, fx.g / fm, 0.8), lerp(0.93, fx.b / fm, 0.8));
    if (el > -0.04) {
      this.sun.position.copy(sunV).multiplyScalar(300).add(camPos);
      this.sun.color.copy(sc);
      this.sun.intensity = 3.4 * smooth(-0.035, 0.13, el) * (1 - 0.78 * cl * (0.45 + 0.55 * dk)) * (1 - w.fog * 0.45);
    } else {
      this.sun.position.copy(moonV).multiplyScalar(300).add(camPos);
      this.sun.color.setRGB(0.52, 0.64, 1.0);
      this.sun.intensity = 0.75 * moonB * (1 - 0.8 * cl);
    }
    this.sun.target.position.copy(camPos);
    U.uSunI.value = el > -0.04 ? this.sun.intensity : 0;
    this.sun.castShadow = !!quality.shadows; // constant : basculer recompilerait tous les shaders au crépuscule
    // ---- lumière du ciel (hémisphère) : la voûte au-dessus, le rebond chaud du sol en dessous
    const amb = this.hemi.color;
    // à l'heure dorée la voûte bleue (et non l'horizon orangé) éclaire les faces à l'ombre : contre-jours froids et contrastés
    const gold = Math.exp(-Math.pow((el - 0.07) / 0.13, 2)) * (1 - cl * 0.7), wH = 0.4 - 0.22 * gold;
    amb.setRGB(Z.r * (1 - wH) + H.r * wH, Z.g * (1 - wH) + H.g * wH, Z.b * (1 - wH) + H.b * wH).multiplyScalar((1.25 + 0.9 * (1 - day) * (1 - night)) * (1 - 0.3 * gold));
    // nuit : clair de lune bleuté et lumière cendrée des étoiles (l'œil s'habitue : on distingue les formes)
    const nl = night * (0.45 + 0.55 * moonB) * (1 - 0.5 * cl);
    amb.r += 0.15 * nl + 0.03 * twi; amb.g += 0.21 * nl + 0.036 * twi; amb.b += 0.40 * nl + 0.06 * twi;
    const bounce = this.sun.intensity * (el > -0.04 ? 1 : 0) * 0.035;
    this.hemi.groundColor.setRGB(0.012 + bounce * 1.0 * sc.r, 0.011 + bounce * 0.88 * sc.g, 0.008 + bounce * 0.62 * sc.b);
    this.hemi.intensity = 1.0;
    U.uAmbient.value.copy(amb);
    // ---- nuages : couverture, altitude, densité, éclairage (le soleil couchant rosit encore les cumulus après avoir quitté le sol)
    SU.uCov.value = clamp(cl < 0.7 ? cl * 0.82 : lerp(0.574, 1, (cl - 0.7) / 0.3), 0, 1);
    // la base des cumulus se tient à ~1 km au-dessus du relief où l'on se trouve (plus bas sous la pluie)
    SU.uCloudBase.value = lerp(1850, 1250, smooth(0.3, 1, w.rain + dk * 0.5)) + Math.max(0, camPos.y - 650) * 0.85;
    SU.uCloudTop.value = SU.uCloudBase.value + lerp(900, 2400, cl);
    SU.uCloudDens.value = lerp(0.03, 0.05, dk);
    const elC = el + 0.05;
    if (elC > -0.02) {
      SU.uLightDir.value.copy(sunV);
      const cf = atmoFex({ x: sunV.x, y: Math.max(elC, 0.0), z: sunV.z }, P, tmp), cm = Math.max(cf.r, cf.g, cf.b, 1e-4);
      const k = 3.2 * smooth(-0.02, 0.1, elC) * (1 - 0.6 * dk);
      SU.uCloudSun.value.setRGB(lerp(1, cf.r / cm, 0.85) * k, lerp(0.97, cf.g / cm, 0.85) * k, lerp(0.92, cf.b / cm, 0.85) * k);
    } else {
      SU.uLightDir.value.copy(moonV);
      SU.uCloudSun.value.setRGB(0.05, 0.065, 0.1).multiplyScalar(moonB);
    }
    SU.uCloudAmb.value.setRGB(Z.r * 1.1 + H.r * 0.25, Z.g * 1.1 + H.g * 0.25, Z.b * 1.1 + H.b * 0.25).multiplyScalar(1 - dk * 0.45);
    SU.uCloudGnd.value.setRGB(H.r * 0.17 + 0.02 * day, H.g * 0.17 + 0.019 * day, H.b * 0.18 + 0.016 * day).multiplyScalar(1 - dk * 0.5).lerp(tmp.setRGB(gl * 0.62, gl * 0.64, gl * 0.68), greyK);
    SU.uCirrus.value = clamp(0.18 + (w.next !== undefined && WX[w.next].rain > 0 ? 0.45 : 0) + (cl > 0.3 && cl < 0.8 ? 0.2 : 0), 0, 0.8) * (1 - greyK);
    const now = performance.now() / 1000, rdt = Math.min(0.1, Math.max(0, now - (this._rt || now))); this._rt = now;
    const wa = t * 0.00002 + 1, wsp = (6 + 22 * w.wind) * rdt * Math.min(40, Math.max(1, dt / Math.max(rdt, 1e-4)) ** 0.5);
    SU.uCloudOff.value.x += Math.sin(wa) * wsp; SU.uCloudOff.value.y += Math.cos(wa) * wsp;
    // ombres des nuages au sol : mêmes masses que dans le ciel, coupées quand le ciel est uniformément couvert
    U.uCloudTexF.value = SU.uCloudTex.value; U.uCloudOffF.value.copy(SU.uCloudOff.value); U.uCovF.value = SU.uCov.value;
    U.uCloudMid.value = SU.uCloudBase.value + 350; U.uCSOn.value = (1 - smooth(0.72, 0.95, cl)) * smooth(0.02, 0.15, cl) * (el > -0.04 ? 1 : 0);
    // ---- brume : couleur de l'horizon, plus chaude face au soleil ; brume de vallée au petit matin
    const fogD = lerp(0.000085, 0.00028, w.rain) + w.fog * 0.0062 * (1 - smooth(1100, 1700, camPos.y));
    this.scene.fog.density = fogD; this.scene.fog.color.copy(H);
    U.uFogColor.value.copy(H); U.uFogDensity.value = fogD;
    U.uFogSun.value.setRGB(Math.max(0, Ht.r - H.r), Math.max(0, Ht.g - H.g), Math.max(0, Ht.b - H.b)).multiplyScalar(0.5 * (1 - w.fog * 0.5));
    const hour = (t % DAY) / 3600, morning = smooth(4.5, 6.5, hour) * (1 - smooth(8.0, 10.5, hour));
    U.uFogH.value.set(0.00002 + morning * 0.00035 * (1 - w.wind) + w.fog * 0.0006 + w.rain * 0.00012, 140, 520);
    renderer.toneMappingExposure = lerp(2.6, 1.0, day) * (1 + 0.25 * twi) * (1 - 0.12 * gold);
    this.rainMat.uniforms.uLight.value = lerp(0.15, 1, day);
    this.rain.visible = w.rain > 0.02;
    // humidité du sol
    const gh = dt / 3600;
    S.wet = clamp(S.wet + gh * (w.rain * 1.6 - (0.12 + 0.35 * day * (1 - cl))), 0, 1);
    // arc-en-ciel : pluie qui tombe ou vient de cesser, soleil bas (< 42°) et non voilé
    S.rainMem = Math.max(w.rain, (S.rainMem || 0) - gh * 1.6);
    SU.uRainbow.value = smooth(0.0, 0.06, el) * (1 - smooth(0.6, 0.73, el)) * clamp(S.rainMem * 3, 0, 1) * (1 - smooth(0.5, 0.85, cl)) * (1 - w.fog) * (1 - smooth(0.4, 0.9, w.rain) * 0.6);
    U.uWet.value = S.wet;
    // saison : neige, herbe, canopée
    const yp = yearPos(t);
    const snow = [[0, 1850], [0.2, 2000], [0.32, 2250], [0.45, 2450], [0.55, 2400], [0.68, 2050], [0.75, 900], [0.79, 320], [0.9, 150], [0.96, 650], [1, 1850]];   // sommets blancs au printemps, névés tout l'été   // plein hiver : toute la vallée sous la neige
    U.uSnowline.value = interp(snow, yp);
    const gt = [[0, [1.0, 1.1, 0.92]], [0.3, [0.95, 1.0, 0.82]], [0.5, [1.18, 1.04, 0.72]], [0.62, [1.38, 1.04, 0.6]], [0.75, [1.0, 0.88, 0.75]], [1, [1.0, 1.1, 0.92]]];
    const g3 = interp3(gt, yp); U.uGrassTint.value.setRGB(g3[0], g3[1], g3[2]);
    const cp = interp3([[0, [0.10, 0.18, 0.09]], [0.45, [0.10, 0.17, 0.08]], [0.6, [0.20, 0.15, 0.07]], [0.72, [0.16, 0.13, 0.08]], [0.8, [0.12, 0.13, 0.10]], [1, [0.10, 0.18, 0.09]]], yp);
    U.uCanopy.value.setRGB(cp[0], cp[1], cp[2]);
    S.temp = this.airTemp(t, w);
    S.yearPos = yp;
    this.dome.position.copy(camPos);
    return S;
  }
}
function interp(arr, x) {
  for (let i = 0; i < arr.length - 1; i++) if (x <= arr[i + 1][0]) { const t = (x - arr[i][0]) / (arr[i + 1][0] - arr[i][0]); return lerp(arr[i][1], arr[i + 1][1], t); }
  return arr[arr.length - 1][1];
}
function interp3(arr, x) {
  for (let i = 0; i < arr.length - 1; i++) if (x <= arr[i + 1][0]) { const t = (x - arr[i][0]) / (arr[i + 1][0] - arr[i][0]); return [0, 1, 2].map(k => lerp(arr[i][1][k], arr[i + 1][1][k], t)); }
  return arr[arr.length - 1][1];
}
