// WILDERNESS — feux de camp : foyer de pierres, combustible, allumage progressif, flammes volumétriques,
// braises, étincelles, fumée portée par le vent, lumière vacillante, pluie, cuisson, torches.
import * as THREE from 'three';
import { U, NOISE_GLSL, rockMaterial, POST_LIN } from './shaders.js';
import { softSprite } from './tex.js';
import * as G from './geo.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { mulberry32, clamp, lerp } from './noise.js';
import { barkTexture, woodEndTexture } from './tex.js';

const FLAME_V = `
uniform float uTime; uniform float uPow; attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main(){ vUv = uv; vSeed = aSeed;
  vec3 p = position; p.y *= uPow * (0.85 + 0.15 * sin(uTime * 7.0 + aSeed * 9.0)); p.xz *= mix(0.6, 1.0, uPow);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const FLAME_F = `
uniform float uTime; uniform float uPow; varying vec2 vUv; varying float vSeed;
${NOISE_GLSL}
${POST_LIN}
void main(){
  vec2 uv = vUv; float t = uTime * 2.2 + vSeed * 10.0;
  float n = fbm3(vec2(uv.x * 3.0 + vSeed * 7.0, uv.y * 2.4 - t)) ;
  float n2 = vnoise(vec2(uv.x * 7.0 - vSeed, uv.y * 5.0 - t * 1.6));
  float w = (0.42 - abs(uv.x - 0.5)) * 2.4;
  float shape = w * (1.0 - uv.y) * 1.8 + (n - 0.5) * 0.9 + (n2 - 0.5) * 0.35 - uv.y * 0.55;
  float a = smoothstep(0.02, 0.38, shape);
  if (a < 0.01) discard;
  float core = smoothstep(0.35, 0.85, shape);
  vec3 col = mix(vec3(0.7, 0.14, 0.015), vec3(1.0, 0.48, 0.09), a);
  col = mix(col, vec3(1.0, 0.82, 0.45), core);
  col *= (0.32 + 0.3 * core) * mix(1.0, 0.5, smoothstep(0.45, 1.0, uv.y));
  gl_FragColor = vec4(postLin(col * a * uPow, 3.2), a);
}`;

export class Fires {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.list = new Map();
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 16, 1.6);
      l.layers.enableAll(); scene.add(l); this.lights.push(l);
    }
    this.flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPow: { value: 1 }, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp }, vertexShader: FLAME_V, fragmentShader: FLAME_F,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.smokeTex = softSprite('smoke'); this.glowTex = softSprite('glow');
    this.stoneGeo = [G.rock(31, 2), G.rock(32, 2), G.rock(33, 2)];
    this.stoneMat = rockMaterial({ tint: 'vec3(0.6, 0.58, 0.55)', moss: '0.12' });
    this.logMat = new THREE.MeshLambertMaterial({ map: barkTexture('oak'), color: 0x9a8a7a });
    this.charMat = new THREE.MeshLambertMaterial({ color: 0x1b1510 });
    this.endMat = new THREE.MeshLambertMaterial({ map: woodEndTexture() });
    // lit de cendres : matériau éclairé (gris de cendre et charbon le jour, rougeoiement des braises en émission)
    this.bedMat = () => {
      const uHeat = { value: 0 };
      const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = U.uTime; sh.uniforms.uHeat = uHeat;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime, uHeat; varying vec2 vP;\n' + NOISE_GLSL)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float n = vnoise(vP * 18.0) * 0.6 + vnoise(vP * 45.0) * 0.4;
            float r = length(vP) / 0.5;
            vec3 charC = vec3(0.035, 0.03, 0.026) * (0.7 + 0.6 * n);
            vec3 ashC = vec3(0.34, 0.33, 0.31) * (0.8 + 0.3 * vnoise(vP * 70.0));
            diffuseColor.rgb = mix(charC, ashC, smoothstep(0.5, 0.75, vnoise(vP * 9.0 + 3.0)) * (0.4 + 0.6 * r));
            float bed_n = vnoise(vP * 18.0 + uTime * 0.4) * 0.6 + vnoise(vP * 45.0 - uTime * 0.9) * 0.4;
            float hot = smoothstep(0.45, 0.9, bed_n) * (1.0 - r * 0.75) * uHeat;`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance += vec3(1.5, 0.38, 0.05) * hot * (0.75 + 0.45 * sin(uTime * 3.0 + bed_n * 20.0));`);
      };
      m.customProgramCacheKey = () => 'firebed';
      m.userData.uHeat = uHeat;
      return m;
    };
  }
  // ------------------------------------------------------------------ construction du foyer
  create(id, x, y, z, data = {}) {
    if (this.list.has(id)) return this.list.get(id);
    const R = mulberry32(id.length * 977 + Math.floor(x * 13) + Math.floor(z * 7));
    const grp = new THREE.Group(); grp.position.set(x, y, z);
    // cercle de pierres
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 + R() * 0.2;
      const s = new THREE.Mesh(this.stoneGeo[i % 3], this.stoneMat);
      const sc = 0.17 + R() * 0.07;
      s.scale.set(sc * 1.2, sc, sc); s.position.set(Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62); s.rotation.y = -a + R();
      s.castShadow = true; s.receiveShadow = true; grp.add(s);
    }
    // lit de cendres et braises
    const bed = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), this.bedMat());
    bed.receiveShadow = true; bed.rotation.x = -Math.PI / 2; bed.position.y = 0.03; grp.add(bed);
    // bois disposé en tipi (visible selon le combustible)
    const logs = new THREE.Group(); grp.add(logs);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + R() * 0.3;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.62, 6), [this.logMat, this.endMat, this.endMat]);
      l.position.set(Math.cos(a) * 0.14, 0.22, Math.sin(a) * 0.14);
      l.rotation.set(0, 0, 0); l.lookAt(new THREE.Vector3(0, 0.95, 0).add(grp.position)); l.rotateX(Math.PI / 2);
      l.castShadow = true; logs.add(l);
    }
    // flammes : trois plans croisés + langues secondaires
    const flames = new THREE.Group(); flames.position.y = 0.06; grp.add(flames);
    const fg = new THREE.PlaneGeometry(0.62, 1.05, 1, 1); fg.translate(0, 0.52, 0);
    const mkFlame = (sx, sy, ox, oz, ry, seed) => {
      const g = fg.clone(); g.setAttribute('aSeed', new THREE.Float32BufferAttribute([seed, seed, seed, seed], 1));
      const m = new THREE.Mesh(g, this.flameMat); m.scale.set(sx, sy, 1); m.position.set(ox, 0, oz); m.rotation.y = ry; m.renderOrder = 6; flames.add(m);
    };
    for (let i = 0; i < 3; i++) mkFlame(1, 1, 0, 0, i * Math.PI / 3, R());
    for (let i = 0; i < 5; i++) { const a = R() * 6.28; mkFlame(0.45, 0.55 + R() * 0.3, Math.cos(a) * 0.16, Math.sin(a) * 0.16, R() * 3, R() + 1); }
    // lueur au sol
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff7020, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    glow.scale.set(2.6, 2.0, 1); glow.position.y = 0.45; grp.add(glow);
    // étincelles et fumée
    const sparks = this.particles(70, 'spark'), smoke = this.particles(46, 'smoke');
    grp.add(sparks.pts); grp.add(smoke.pts);
    grp.traverse(o => o.layers.set(L_NEAR));
    this.scene.add(grp);
    const F = { id, x, y, z, grp, logs, flames, bed, glow, sparks, smoke, fuel: data.fuel || 0, lit: !!data.lit, pow: data.lit ? 1 : 0, ignite: 0, cook: null, smolder: 0, built: 0 };
    this.list.set(id, F);
    this.layout(F);
    return F;
  }
  particles(N, kind) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) seed[i] = i / N + Math.random() / N;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uni = { uTime: U.uTime, uPow: { value: 0 }, uWindV: { value: new THREE.Vector2() }, uMap: { value: kind === 'smoke' ? this.smokeTex : this.glowTex }, uAmbient: U.uAmbient, uPx: U.uPx, uPostLin: U.uPostLin, uPostInvExp: U.uPostInvExp };
    const spark = kind === 'spark';
    const m = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: spark ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float aSeed; uniform float uTime, uPow, uPx; uniform vec2 uWindV; varying float vA; varying float vT;
        void main(){
          float life = ${spark ? '1.6' : '7.0'};
          float t = fract(uTime / life + aSeed); vT = t;
          float h = fract(sin(aSeed * 91.7) * 4375.5);
          vec3 p;
          ${spark ? `p = vec3(sin(aSeed*50.0 + uTime*3.0)*0.12*t + (h-0.5)*0.3, t * (2.2 + h * 2.5), cos(aSeed*37.0 + uTime*2.0)*0.12*t);
                   p.xz += uWindV * t * t * 2.0;
                   vA = (1.0 - t) * step(0.35, h) * uPow * (0.6 + 0.4 * sin(uTime * 30.0 + aSeed * 100.0));` :
                  `p = vec3((h-0.5)*0.3, 0.6 + t * 7.5, (fract(h*7.0)-0.5)*0.3);
                   p.xz += uWindV * t * t * 9.0 + vec2(sin(t*6.0 + aSeed*9.0), cos(t*5.0 + aSeed*7.0)) * t * 0.6;
                   vA = smoothstep(0.0, 0.12, t) * (1.0 - t) * uPow * 0.42;`}
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = ${spark ? '(10.0 + 8.0*h) * (1.0 - t*0.6)' : '(160.0 + t * 900.0)'} * (uPx / 600.0 / -mv.z);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uAmbient; varying float vA; varying float vT;
        ${POST_LIN}
        void main(){ vec4 c = texture2D(uMap, gl_PointCoord);
          ${spark ? 'gl_FragColor = vec4(postLin(vec3(1.0, 0.55 + 0.3*(1.0-vT), 0.15) * 2.0 * c.a * vA, 3.0), c.a * vA);' :
                    'vec3 sc = mix(vec3(0.45,0.42,0.4), uAmbient * 0.9 + 0.05, 0.6); sc += vec3(0.5,0.22,0.05) * (1.0 - smoothstep(0.0, 0.25, vT)); gl_FragColor = vec4(postLin(sc, 1.0), c.a * vA);'}
        }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = spark ? 7 : 8;
    return { pts, uni };
  }
  layout(F) {
    // nombre de bûches visibles selon le combustible restant
    const n = clamp(Math.ceil(F.fuel / 25), 0, 7);
    F.logs.children.forEach((l, i) => {
      l.visible = i < n || (F.lit && i < 2);
      l.material = (F.lit && i < n) ? [this.charMat, this.endMat, this.endMat] : [this.logMat, this.endMat, this.endMat];
      const s = F.lit ? 0.85 : 1; l.scale.set(s, 1, s);
    });
  }
  remove(id) { const F = this.list.get(id); if (!F) return; this.scene.remove(F.grp); this.list.delete(id); }
  addFuel(F, mins) { F.fuel = Math.min(F.fuel + mins, 600); this.layout(F); }
  light(F) { if (F.fuel <= 0) return false; F.lit = true; F.ignite = 0.001; this.layout(F); return true; }
  // ------------------------------------------------------------------ simulation et rendu
  update(dt, gdt, cam, env) {
    const near = [];
    for (const F of this.list.values()) {
      const d = Math.hypot(F.x - cam.x, F.z - cam.z);
      if (F.lit) {
        const rainK = env.rain * (F.sheltered ? 0 : 1);
        F.fuel -= gdt / 60 * (1 + rainK * 0.8);
        F.char = Math.min(8, (F.char || 0) + gdt / 60 * 0.011);   // ~ un charbon de bois par bûche consumée
        if (F.fuel <= 0 || (rainK > 0.85 && F.fuel < 15 && F.pow > 0.9 && Math.random() < dt * 0.02)) { F.fuel = Math.max(0, F.fuel); F.lit = false; F.smolder = 1; this.layout(F); F.onOut && F.onOut(F); }
        if (F.ignite > 0) F.ignite = Math.min(1, F.ignite + dt / 5);
        const target = F.lit ? (F.ignite > 0 ? F.ignite : 1) * clamp(0.35 + F.fuel / 60, 0.35, 1.25) : 0;
        F.pow = lerp(F.pow, target, 1 - Math.exp(-dt * 2));
      } else {
        F.pow = lerp(F.pow, 0, 1 - Math.exp(-dt * 1.5));
        F.smolder = Math.max(0, F.smolder - gdt / 2400);
      }
      if (d > 220) { F.grp.visible = false; continue; }
      F.grp.visible = true;
      const flick = 0.82 + 0.1 * Math.sin(U.uTime.value * 11 + F.x) + 0.08 * Math.sin(U.uTime.value * 23.7 + F.z);
      F.flames.visible = F.pow > 0.02;
      F.flames.children.forEach(m => { m.scale.y = (m.userData.sy || (m.userData.sy = m.scale.y)) * F.pow * (0.9 + 0.1 * flick); });
      // orienter les plans de flammes vers la caméra (un seul axe) pour garder le volume
      F.flames.rotation.y = Math.atan2(cam.x - F.x, cam.z - F.z);
      this.flameMat.uniforms.uPow.value = 1;
      F.glow.material.opacity = F.pow * 0.55 * flick;
      F.bed.material.userData.uHeat.value = Math.max(F.pow, F.smolder * 0.6);
      F.sparks.uni.uPow.value = F.pow; F.smoke.uni.uPow.value = Math.max(F.pow, F.smolder * 0.5);
      F.sparks.uni.uWindV.value.set(env.windX, env.windZ); F.smoke.uni.uWindV.value.set(env.windX, env.windZ);
      if (F.pow > 0.02 || F.smolder > 0.05) near.push([d, F, flick]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 3; i++) {
      const L = this.lights[i], n = near[i];
      if (i === 2 && env.torch) continue; // la troisième lumière sert à la torche
      if (n) {
        const [, F, flick] = n;
        L.position.set(F.x, F.y + 0.7, F.z);
        L.intensity = (F.pow * 7 + F.smolder * 0.6) * flick * (1 + env.night * 1.5);
        L.distance = 10 + F.pow * 10;
      } else L.intensity = 0;
    }
    if (env.torch) {
      const L = this.lights[2];
      L.position.copy(env.torch);
      L.intensity = (3.2 + Math.sin(U.uTime.value * 13) * 0.4 + Math.sin(U.uTime.value * 29) * 0.3) * (1 + env.night);
      L.distance = 14;
    }
  }
  // chaleur reçue (°C ressentis en plus) à une position
  heatAt(x, z) {
    let h = 0;
    for (const F of this.list.values()) {
      if (F.pow < 0.05) continue;
      const d = Math.hypot(F.x - x, F.z - z);
      // une cheminée renvoie la chaleur dans toute la pièce (contrecœur de pierre)
      h += F.pow * (F.hearth ? 26 : 24) * clamp(1 - (d - 0.8) / (F.hearth ? 6.5 : 4.2), 0, 1);
    }
    return Math.min(h, 30);
  }
  nearest(x, z, r = 2.6) {
    let best = null, bd = r;
    for (const F of this.list.values()) { const d = Math.hypot(F.x - x, F.z - z); if (d < bd) { bd = d; best = F; } }
    return best;
  }
}
