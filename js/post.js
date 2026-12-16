// WILDERNESS — post-traitement : rendu HDR (demi-flottants, MSAA), bloom en chaîne de mips (filtre dual),
// rayons crépusculaires en espace écran (masque de ciel lumineux autour du soleil + flou radial),
// tonalité ACES, étalonnage selon l'heure (heure dorée chaude, nuit bleutée), retour sensoriel du corps
// (froid : désaturation bleutée ; blessure : vignette sombre et pulsation), vignettage optique, grain de film
// (qui sert aussi de tramage contre les bandes dans les dégradés du ciel).
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const LUM = `float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`;

// seuil doux (genou) du bloom
const PREFILTER = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr, uKnee;
varying vec2 vUv; ${LUM}
vec3 tap(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main(){
  // 13 échantillons (filtre de Jimenez) : moins de scintillement des petits points brillants
  vec3 a = tap(vec2(-2.,-2.)), b = tap(vec2(0.,-2.)), c = tap(vec2(2.,-2.));
  vec3 d = tap(vec2(-1.,-1.)), e = tap(vec2(1.,-1.));
  vec3 f = tap(vec2(-2.,0.)), g = tap(vec2(0.,0.)), h = tap(vec2(2.,0.));
  vec3 i = tap(vec2(-1.,1.)), j = tap(vec2(1.,1.));
  vec3 k = tap(vec2(-2.,2.)), l = tap(vec2(0.,2.)), m = tap(vec2(2.,2.));
  vec3 col = (d+e+i+j) * 0.125 + (a+b+f+g) * 0.03125 + (b+c+g+h) * 0.03125 + (f+g+k+l) * 0.03125 + (g+h+l+m) * 0.03125;
  col = min(col, vec3(60.0));
  float br = max(col.r, max(col.g, col.b));
  float rq = clamp(br - uThr + uKnee, 0.0, 2.0 * uKnee); rq = rq * rq / (4.0 * uKnee + 1e-4);
  float w = max(rq, br - uThr) / max(br, 1e-4);
  gl_FragColor = vec4(col * w, 1.0);
}`;

const DOWN = `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += texture2D(tSrc, vUv + vec2(-1.,-1.) * uTexel).rgb;
  s += texture2D(tSrc, vUv + vec2( 1.,-1.) * uTexel).rgb;
  s += texture2D(tSrc, vUv + vec2(-1., 1.) * uTexel).rgb;
  s += texture2D(tSrc, vUv + vec2( 1., 1.) * uTexel).rgb;
  gl_FragColor = vec4(s / 8.0, 1.0);
}`;

const UP = `
uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; uniform float uScatter; varying vec2 vUv;
void main(){
  vec2 t = uTexel;
  vec3 s = texture2D(tSrc, vUv + vec2(-2., 0.) * t).rgb + texture2D(tSrc, vUv + vec2(2., 0.) * t).rgb
         + texture2D(tSrc, vUv + vec2(0., -2.) * t).rgb + texture2D(tSrc, vUv + vec2(0., 2.) * t).rgb
         + (texture2D(tSrc, vUv + vec2(-1., -1.) * t).rgb + texture2D(tSrc, vUv + vec2(1., -1.) * t).rgb
         +  texture2D(tSrc, vUv + vec2(-1., 1.) * t).rgb + texture2D(tSrc, vUv + vec2(1., 1.) * t).rgb) * 2.0;
  gl_FragColor = vec4(s / 12.0 * uScatter + texture2D(tAdd, vUv).rgb, 1.0);
}`;

// masque des rayons : ciel lumineux près du soleil (les silhouettes des arbres y découpent des ombres)
const RAYMASK = `
uniform sampler2D tSrc; uniform vec2 uSun, uAspect; uniform float uThr; varying vec2 vUv; ${LUM}
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb;
  float l = lum(c);
  vec2 d = (vUv - uSun) * uAspect;
  float near = exp(-dot(d, d) * 3.2);
  float m = smoothstep(uThr, uThr * 2.2, l) * near;
  gl_FragColor = vec4(vec3(m), 1.0);
}`;

const RAYBLUR = `
uniform sampler2D tSrc; uniform vec2 uSun; uniform float uDecay, uDensity; varying vec2 vUv;
#define N RAY_N
void main(){
  vec2 dt = (vUv - uSun) * (uDensity / float(N));
  vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0); float tot = 0.0;
  // départ décalé (tramage) : évite les marches d'escalier entre échantillons
  float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  uv -= dt * j;
  for (int i = 0; i < N; i++) { acc += texture2D(tSrc, uv).rgb * w; tot += w; w *= uDecay; uv -= dt; }
  gl_FragColor = vec4(acc / tot, 1.0);
}`;

const COMPOSITE = `
uniform sampler2D tColor, tBloom, tRays;
uniform float uExposure, uBloom, uRays, uTime, uSat, uVig, uGrain, uPulse, uHasBloom, uHasRays, uContrast;
uniform vec3 uSunCol, uLift, uGain, uTint;
uniform float uTTC, uAb, uFlash, uRingR; uniform vec3 uTTCCol, uRip;
uniform sampler2D tMask; uniform vec2 uSunUV; uniform float uFlare;
float uTTCRing(){ return uRingR; }
uniform vec2 uRes;
varying vec2 vUv; ${LUM}
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6); c = RRTAndODTFit(c); c = OUT * c; return clamp(c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  // « Time to choose » : onde de choc du temps qui s'arrête (réfraction en anneau), franges chromatiques
  vec2 uv = vUv;
  vec2 qa = (vUv - uRip.xy) * vec2(uRes.x / uRes.y, 1.0);
  float ra = length(qa);
  if (uRip.z > 0.001) { float w = exp(-pow((ra - uTTCRing()) * 9.0, 2.0)) * uRip.z; uv -= qa / max(ra, 1e-3) * w * 0.03 * vec2(uRes.y / uRes.x, 1.0); }
  vec4 src = texture2D(tColor, uv);
  vec3 c = src.rgb;
  float holoMask = clamp(src.a - 1.0, 0.0, 1.0);   // ce qui brille en additif (hologrammes, feu) écrit au-delà de 1 en alpha
  if (uAb > 0.0005) { vec2 o = (uv - 0.5) * uAb; c.r = texture2D(tColor, uv + o).r; c.b = texture2D(tColor, uv - o).b; }
  if (uHasBloom > 0.5) c += texture2D(tBloom, uv).rgb * uBloom;
  if (uHasRays > 0.5) c += texture2D(tRays, uv).rgb * uSunCol * uRays;
  // optique : reflets internes de l'objectif (fantômes colorés sur l'axe soleil-centre), halo, traînée anamorphique ;
  // l'intensité suit la part visible du disque (masque des rayons : rien quand le soleil passe derrière un arbre)
  if (uFlare > 0.001) {
    float vis = texture2D(tMask, uSunUV).r;
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    vec2 toC = vec2(0.5) - uSunUV;
    vec3 fl = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      vec2 gp = uSunUV + toC * (0.42 + k * 0.38);
      float r = 0.018 + 0.03 * fract(k * 0.618 + 0.2);
      float dd = length((uv - gp) * asp);
      float disc = smoothstep(r, r * 0.55, dd) * (0.55 + 0.45 * smoothstep(r * 0.4, r, dd));
      vec3 tint = i == 0 ? vec3(0.35, 0.6, 1.0) : i == 1 ? vec3(1.0, 0.55, 0.25) : i == 2 ? vec3(0.45, 1.0, 0.6) : i == 3 ? vec3(0.8, 0.45, 1.0) : vec3(1.0, 0.85, 0.5);
      fl += disc * tint * (0.22 / (1.0 + k * 0.6));
    }
    vec2 ds = (uv - uSunUV) * asp;
    float hr = length(ds);
    fl += vec3(1.0, 0.75, 0.55) * exp(-pow((hr - 0.32) * 16.0, 2.0)) * 0.06;            // halo
    fl += vec3(0.9, 0.95, 1.0) * exp(-abs(ds.y) * 140.0) * exp(-abs(ds.x) * 3.2) * 0.5;  // traînée anamorphique
    fl += vec3(1.0, 0.9, 0.75) * exp(-hr * 9.0) * 0.35;                                  // éblouissement
    c += fl * uSunCol * uFlare * vis;
  }
  c *= uTint;
  // monde figé : désaturé, teinté, mais les hologrammes (très lumineux) gardent leur couleur
  if (uTTC > 0.001) {
    float mx = max(c.r, max(c.g, c.b));
    float keep = max(smoothstep(0.85, 2.4, mx), holoMask);
    vec3 g = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * uTTCCol;
    c = mix(c, mix(g, c, keep), uTTC);
  }
  c += uFlash;
  c = toSRGB(aces(c * uExposure));
  // étalonnage en espace d'affichage : courbe en S douce (ombres préservées), ombres teintées (lift),
  // hautes lumières teintées (gain), saturation
  vec3 s = c * c * (3.0 - 2.0 * c);
  c = mix(c, s, clamp(uContrast - 1.0, 0.0, 1.0));
  c = c * uGain + uLift * (1.0 - c);
  float l = lum(c);
  c = mix(vec3(l), c, uSat);
  // vignettage optique doux + vignette d'état (blessure, épuisement) qui bat
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float r2 = dot(q, q);
  float vig = 1.0 - smoothstep(0.25, 1.1, r2) * 0.22;
  vig *= 1.0 - smoothstep(0.08, 0.9, r2) * uVig * (0.75 + 0.25 * uPulse);
  c *= vig;
  // grain de film + tramage (±1,5 niveau)
  // bruit à gradient entrelacé (stable sur tous les GPU, sans motif) décalé à chaque image
  vec2 px = gl_FragCoord.xy + floor(fract(uTime * vec2(7.31, 3.7)) * 64.0);
  float g = fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))) + fract(52.9829189 * fract(dot(px + 17.0, vec2(0.00583715, 0.06711056)))) - 1.0;
  c += g * (uGrain + 1.5 / 255.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const gl2 = renderer.capabilities.isWebGL2;
    this.ok = gl2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
    this.enabled = false; this.level = 'basse';
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g, null); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mk = (fs, uniforms, defines) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false });
    this.mPre = mk(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 1.6 }, uKnee: { value: 0.8 } });
    this.mDown = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mUp = mk(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uScatter: { value: 0.75 } });
    this.mMask = mk(RAYMASK, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: new THREE.Vector2(1, 1) }, uThr: { value: 1.2 } });
    this.mBlurHi = mk(RAYBLUR, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uDecay: { value: 0.955 }, uDensity: { value: 0.85 } }, { RAY_N: 36 });
    this.mBlurLo = mk(RAYBLUR, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uDecay: { value: 0.93 }, uDensity: { value: 0.85 } }, { RAY_N: 20 });
    this.mComp = mk(COMPOSITE, {
      tColor: { value: null }, tBloom: { value: null }, tRays: { value: null },
      uExposure: { value: 1 }, uBloom: { value: 0.06 }, uRays: { value: 0 }, uTime: { value: 0 }, uSat: { value: 1 }, uVig: { value: 0 }, uGrain: { value: 0.012 },
      uPulse: { value: 0 }, uHasBloom: { value: 1 }, uHasRays: { value: 1 }, uContrast: { value: 1.04 },
      uSunCol: { value: new THREE.Color(1, 0.9, 0.75) }, uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) }, uTint: { value: new THREE.Color(1, 1, 1) },
      uTTC: { value: 0 }, uAb: { value: 0 }, uFlash: { value: 0 }, uRingR: { value: 0 }, uTTCCol: { value: new THREE.Color(1, 1, 1) }, uRip: { value: new THREE.Vector3(0.5, 0.5, 0) },
      uRes: { value: new THREE.Vector2(1, 1) },
      tMask: { value: null }, uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uFlare: { value: 0 },
    });
    this.rt = null; this.bloom = []; this.up = []; this.rayA = null; this.rayB = null;
    this.w = 0; this.h = 0; this.levels = 0; this.samples = 0;
    this.sunUV = new THREE.Vector2(); this._v = new THREE.Vector3();
    this.grade = { lift: new THREE.Color(), gain: new THREE.Color(1, 1, 1), tint: new THREE.Color(1, 1, 1), sat: 1, vig: 0, contrast: 1.04 };
  }
  // niveau : 'haute' (bloom 6 mips, rayons 36 éch.), 'moyenne' (bloom 5 mips, rayons 20 éch.), 'basse' (aucun : rendu direct)
  configure(level) {
    this.level = level;
    this.enabled = this.ok && level !== 'basse';
    if (!this.enabled) this.dispose();
    else { this.w = this.h = 0; }
  }
  dispose() {
    for (const t of [this.rt, ...this.bloom, ...this.up, this.rayA, this.rayB]) if (t) t.dispose();
    this.rt = null; this.bloom = []; this.up = []; this.rayA = this.rayB = null; this.w = this.h = 0;
  }
  ensure() {
    const s = this.r.getDrawingBufferSize(this._db || (this._db = new THREE.Vector2()));
    const w = Math.max(2, s.x | 0), h = Math.max(2, s.y | 0);
    const levels = this.level === 'haute' ? 6 : 5, samples = this.forceSamples !== undefined ? this.forceSamples : 4;   // MSAA 4× partout (quasi gratuit sur les GPU mobiles à tuiles)
    if (w === this.w && h === this.h && levels === this.levels && samples === this.samples && this.rt) return;
    this.dispose();
    this.w = w; this.h = h; this.levels = levels; this.samples = samples;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true, samples });
    let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < levels; i++) {
      this.bloom.push(new THREE.WebGLRenderTarget(Math.max(1, bw), Math.max(1, bh), opt));
      if (i < levels - 1) this.up.push(new THREE.WebGLRenderTarget(Math.max(1, bw), Math.max(1, bh), opt));
      bw >>= 1; bh >>= 1;
    }
    const rw = Math.max(1, w >> 2), rh = Math.max(1, h >> 2);
    this.rayA = new THREE.WebGLRenderTarget(rw, rh, opt); this.rayB = new THREE.WebGLRenderTarget(rw, rh, opt);
  }
  // début d'image : la scène se rend dans la cible HDR
  begin() {
    if (!this.enabled) { this.r.setRenderTarget(null); return; }
    this.ensure();
    this.r.setRenderTarget(this.rt);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  // env : { camera, sunDir (vers le soleil), sunCol, sunVis, day, night, golden, exposure, cold, hurt, time }
  end(env) {
    if (!this.enabled) return;
    const r = this.r, src = this.rt.texture;
    const prevAC = r.autoClear; r.autoClear = true;
    // --- bloom : seuil, descente, remontée
    const hi = this.level === 'haute';
    this.mPre.uniforms.tSrc.value = src; this.mPre.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.mPre.uniforms.uThr.value = env.night > 0.5 ? 0.9 : 1.5;
    this.pass(this.mPre, this.bloom[0]);
    for (let i = 1; i < this.levels; i++) {
      this.mDown.uniforms.tSrc.value = this.bloom[i - 1].texture; this.mDown.uniforms.uTexel.value.set(1 / this.bloom[i - 1].width, 1 / this.bloom[i - 1].height);
      this.pass(this.mDown, this.bloom[i]);
    }
    let cur = this.bloom[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) {
      this.mUp.uniforms.tSrc.value = cur.texture; this.mUp.uniforms.tAdd.value = this.bloom[i].texture;
      this.mUp.uniforms.uTexel.value.set(1 / cur.width, 1 / cur.height);
      this.pass(this.mUp, this.up[i]); cur = this.up[i];
    }
    // --- rayons : uniquement si le soleil est devant (ou juste hors champ) et assez haut
    const C = this.mComp.uniforms;
    let rays = 0;
    const cam = env.camera, v = this._v.copy(env.sunDir).multiplyScalar(1000).add(cam.position).project(cam);
    const fwd = this._f || (this._f = new THREE.Vector3()); cam.getWorldDirection(fwd);
    const facing = fwd.dot(env.sunDir);
    if (facing > 0.05 && env.sunVis > 0.02) {
      this.sunUV.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      const off = Math.max(0, Math.max(Math.abs(v.x), Math.abs(v.y)) - 1);
      rays = env.sunVis * Math.max(0, 1 - off * 1.2) * Math.min(1, (facing - 0.05) * 3);
    }
    if (rays > 0.01) {
      const M = this.mMask.uniforms; M.tSrc.value = src;
      M.uSun.value.copy(this.sunUV); M.uAspect.value.set(this.w / this.h, 1); M.uThr.value = env.golden > 0.3 ? 0.9 : 1.6;
      this.pass(this.mMask, this.rayA);
      const B = hi ? this.mBlurHi : this.mBlurLo;
      B.uniforms.tSrc.value = this.rayA.texture; B.uniforms.uSun.value.copy(this.sunUV);
      this.pass(B, this.rayB);
    }
    // --- composition finale vers l'écran
    C.tColor.value = src; C.tBloom.value = cur.texture; C.tRays.value = this.rayB.texture;
    C.uHasRays.value = rays > 0.01 ? 1 : 0;
    C.tMask.value = this.rayA.texture; C.uSunUV.value.copy(this.sunUV);
    C.uFlare.value = rays > 0.01 && !env.ttc ? rays * (hi ? 1 : 0.8) * (1 - env.night) : 0;
    C.uRays.value = rays * (0.2 + env.golden * 0.18) * (hi ? 1 : 0.85);
    C.uSunCol.value.copy(env.sunCol);
    C.uBloom.value = lerp(0.045, 0.085, env.night) + env.golden * 0.02;
    C.uExposure.value = env.exposure;
    C.uTime.value = env.time;
    C.uRes.value.set(this.w, this.h);
    // étalonnage selon l'heure : heure dorée chaude, nuit froide (vision scotopique désaturée), plein jour neutre
    const G = this.grade;
    const dd = env.day * (1 - env.golden);
    G.lift.setRGB(0.004 * env.night + 0.012 * env.golden, 0.010 * env.night + 0.004 * env.golden + 0.006 * dd, 0.026 * env.night + 0.012 * dd);
    G.gain.setRGB(1 + 0.06 * env.golden + 0.025 * dd, 1 + 0.012 * env.golden + 0.008 * dd, 1 - 0.06 * env.golden - 0.03 * env.night - 0.02 * dd);
    let sat = 1.05 - 0.3 * env.night;
    // le corps : froid → bleuté et terne ; blessé → désaturé, vignette sombre qui bat au rythme du cœur
    sat -= env.cold * 0.35 + env.hurt * 0.45;
    G.tint.setRGB(1 - env.cold * 0.08, 1 - env.cold * 0.02, 1 + env.cold * 0.06);
    C.uSat.value = clamp(sat, 0.2, 1.2);
    C.uVig.value = clamp(env.hurt * 0.85 + env.tired * 0.35, 0, 0.95);
    C.uPulse.value = env.hurt > 0.05 ? Math.pow(Math.max(0, Math.sin(env.time * (5 + env.hurt * 3))), 6) : 0;
    C.uLift.value.copy(G.lift); C.uGain.value.copy(G.gain); C.uTint.value.copy(G.tint);
    C.uContrast.value = 1.12 + env.golden * 0.08 - env.night * 0.08;
    C.uGrain.value = hi ? 0.010 + env.night * 0.012 : 0.008 + env.night * 0.008;
    const T = env.ttc;
    if (T) { C.uTTC.value = T.desat; C.uTTCCol.value.copy(T.tint); C.uAb.value = T.ab; C.uFlash.value = T.flash; C.uRingR.value = T.ringR; C.uRip.value.set(T.ringX, T.ringY, T.ring); C.uVig.value = Math.max(C.uVig.value, T.vig); C.uGrain.value += T.desat * 0.012; }
    else { C.uTTC.value = 0; C.uAb.value = 0; C.uFlash.value = 0; C.uRip.value.z = 0; }
    this.pass(this.mComp, null);
    r.autoClear = prevAC;
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
