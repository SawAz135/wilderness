// WILDERNESS — « Time to choose ».
// À chaque grand moment de la partie, le temps s'arrête : une onde fige le monde (pluie suspendue, bêtes immobiles,
// couleurs qui s'éteignent), la caméra sort de la tête du joueur et tourne autour de lui, les visions de chaque
// destin possible se matérialisent en hologrammes (le vrai bâtiment que le choix fera sortir de terre), puis le
// choix se fait sur des cartes. À deux, chacun vote ; en cas de désaccord, les destins se mêlent. La décision libère
// une vague de lumière, la vision se dissout vers le ciel, l'époque change parfois, et le temps file en accéléré
// pendant que les premiers chantiers sortent de terre. Puis la caméra revient dans les yeux du joueur.
import * as THREE from 'three';
import { L_NEAR } from './terrain.js';
import { PATHS, JALONS, ERAS, FUTURES } from './destiny.js';
import { Avatar } from './avatar.js';
import { clamp, lerp, smooth } from './noise.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);
const ROMAN = ['I', 'II', 'III', 'IV'];
const ease = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const rotY = (v, a) => V(v.x * Math.cos(a) + v.z * Math.sin(a), v.y, -v.x * Math.sin(a) + v.z * Math.cos(a));
const LEAN = { B: 'tu bâtis', M: 'la mer t’appelle', N: 'la forêt te parle', H: 'tu cherches les autres' };
const OUTRO = {
  B: ['Les pierres se souviendront de ce jour.', 'Ce que tes mains ont commencé, d’autres mains le continueront.'],
  M: ['La mer a entendu ta réponse.', 'Le sel entre dans ton histoire. Il n’en sortira plus.'],
  N: ['La forêt retient son souffle, puis respire avec toi.', 'Tu n’as pas voulu être le maître de ce pays. Seulement l’un de ses habitants.'],
  H: ['Quelque part, quelqu’un voit déjà ta lumière.', 'On survit seul. On ne vit qu’à plusieurs.'],
};
const ERA_SUB = ['', 'Des chemins, des toits, des puits : on ne survit plus, on s’installe.', 'Le fer, la roue, la force de l’eau et du vent. Le pays change de visage.', 'Ce qui n’était qu’un rêve se dresse devant toi.'];
const SVG = {
  B: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>',
  M: '<path d="M12 3v11"/><path d="M12 4.5 5 13h7"/><path d="M13.5 6.5 18 13h-4.5"/><path d="M2 17.5c2.5 0 2.5-1.6 5-1.6s2.5 1.6 5 1.6 2.5-1.6 5-1.6 2.5 1.6 5 1.6"/><path d="M4 21c2 0 2-1.2 4-1.2s2 1.2 4 1.2 2-1.2 4-1.2 2 1.2 4 1.2"/>',
  N: '<path d="M5 19.5C5 10 11.5 4 20 4c0 8.5-5.5 15.5-15 15.5z"/><path d="M5 19.5 14.5 10"/><path d="M9.5 15h4.5M12 12.5V9"/>',
  H: '<circle cx="8" cy="7.5" r="3"/><circle cx="16.5" cy="7.5" r="3"/><path d="M2.5 20.5c0-3.8 2.5-6.5 5.5-6.5s5.5 2.7 5.5 6.5"/><path d="M11 20.5c0-3.8 2.5-6.5 5.5-6.5s5 2.7 5 6.5"/>',
};

// ------------------------------------------------------------------ matériaux
// additif « au-delà de 1 » en alpha : le post-traitement garde ces pixels en couleur quand le monde se désature
const HOLO_BLEND = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
function holoMaterial(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color().setRGB(col[0], col[1], col[2]) }, uTime: { value: 0 }, uReveal: { value: 0 }, uH: { value: 5 }, uBoost: { value: 0 }, uAlpha: { value: 1 }, uGlitch: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, ...HOLO_BLEND,
    vertexShader: `attribute vec3 aBary; uniform float uTime, uGlitch, uH; varying vec3 vB, vN, vV; varying float vY;
      void main(){
        vB = aBary; vY = position.y / uH;
        vec3 p = position;
        float band = floor(vY * 22.0) + floor(uTime * 11.0);
        float gl = (fract(sin(band * 91.7) * 4375.5) - 0.5) * uGlitch * step(0.82, fract(sin(band * 12.3) * 783.1));
        p.x += gl * uH * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vV = -mv.xyz; vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uCol; uniform float uTime, uReveal, uBoost, uAlpha; varying vec3 vB, vN, vV; varying float vY;
      void main(){
        float front = uReveal * 1.12 - 0.04;
        if (vY > front) discard;
        vec3 d = fwidth(vB);
        vec3 a = smoothstep(vec3(0.0), d * 1.3, vB);
        float edge = 1.0 - min(min(a.x, a.y), a.z);
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float scan = 0.6 + 0.4 * sin(vY * 160.0 - uTime * 7.0);
        float sweep = exp(-pow((fract(vY * 0.7 - uTime * 0.32) - 0.5) * 10.0, 2.0));
        float rim = exp(-pow((vY - front) * 30.0, 2.0)) * step(uReveal, 0.999);
        float flick = 0.9 + 0.1 * sin(uTime * 41.0 + vY * 5.0) * sin(uTime * 13.0);
        float body = ((0.05 + fr * 0.42) * scan + sweep * 0.22) * flick;
        float i = (body + edge * 0.62 * flick) * (1.0 + uBoost * 0.45) + rim * 2.2;
        vec3 c = uCol * (body * 0.95 + edge * 0.85 * flick) * (1.0 + uBoost * 0.45) + uCol * rim * 1.3 + vec3(rim * 0.7 + edge * uBoost * 0.08);
        gl_FragColor = vec4(c * uAlpha, clamp(i, 0.35, 1.0) * uAlpha);
      }`,
  });
}
function baseMaterial(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color().setRGB(col[0], col[1], col[2]) }, uTime: { value: 0 }, uA: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, ...HOLO_BLEND,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uTime, uA; varying vec2 vU;
      void main(){
        vec2 p = vU * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
        float a = atan(p.y, p.x) / 6.28318 + 0.5;
        float rings = smoothstep(0.025, 0.0, abs(r - 0.97)) + smoothstep(0.018, 0.0, abs(r - 0.74)) * 0.7 + smoothstep(0.012, 0.0, abs(r - 0.46)) * 0.5;
        float ticks = step(0.82, fract(a * 60.0 + uTime * 0.2)) * smoothstep(0.82, 0.84, r) * smoothstep(0.93, 0.91, r);
        float arc = smoothstep(0.03, 0.0, abs(r - 0.6)) * step(0.55, fract(a * 3.0 - uTime * 0.25));
        float arc2 = smoothstep(0.02, 0.0, abs(r - 0.86)) * step(0.7, fract(a * 2.0 + uTime * 0.18));
        float fill = pow(1.0 - r, 1.5) * 0.35;
        float i = (rings + ticks * 0.9 + arc * 0.9 + arc2 * 0.8 + fill) * uA;
        gl_FragColor = vec4(uCol * i * 1.15, clamp(i, 0.0, 1.0));
      }`,
  });
}
function columnMaterial(col, kind = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color().setRGB(col[0], col[1], col[2]) }, uTime: { value: 0 }, uA: { value: 0 }, uKind: { value: kind } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, ...HOLO_BLEND,
    vertexShader: `varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uTime, uA, uKind; varying vec2 vU; varying vec3 vN, vV;
      void main(){
        float y = vU.y;
        float side = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float streak = 0.55 + 0.45 * sin(vU.x * 6.28318 * 23.0 + uTime * 1.7) * sin(vU.x * 6.28318 * 7.0 - uTime * 0.6);
        float i;
        if (uKind < 0.5) i = pow(1.0 - y, 2.2) * streak * (0.25 + side * 0.6);       // colonne de lumière sous une vision
        else { float band = exp(-pow((y - 0.22) * 9.0, 2.0)); i = (pow(1.0 - y, 3.0) * 0.6 + band * 1.3) * (0.65 + 0.35 * streak); }  // mur de l'onde
        i *= uA;
        gl_FragColor = vec4(uCol * i * (uKind < 0.5 ? 0.9 : 1.4), clamp(i, 0.0, 1.0));
      }`,
  });
}

// ------------------------------------------------------------------ poussières de lumière (indépendantes du temps figé)
class Motes {
  constructor(n = 700) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.s0 = new Float32Array(n); this.sw = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, ...HOLO_BLEND,
      vertexShader: `attribute float aSize, aA; attribute vec3 aCol; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.2), 1.0, 72.0); vC = aCol; vA = aA; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q); float a = smoothstep(0.5, 0.0, d); a *= a; float core = smoothstep(0.16, 0.0, d);
        gl_FragColor = vec4((vC * a * 2.2 + vec3(core) * 0.9) * vA, a * vA); }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.layers.set(L_NEAR); this.points.renderOrder = 6;
    this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, c, s, life, swirl = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = c[0]; this.col[i * 3 + 1] = c[1]; this.col[i * 3 + 2] = c[2];
    this.s0[i] = s; this.life[i] = life; this.max[i] = life; this.sw[i] = swirl;
  }
  update(dt) {
    const P = this.pos, Vl = this.vel;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = this.life[i] / this.max[i];
      const j = i * 3, sw = this.sw[i];
      if (sw) { const vx = Vl[j], vz = Vl[j + 2]; Vl[j] = vx - vz * sw * dt; Vl[j + 2] = vz + vx * sw * dt; }
      const dr = Math.exp(-dt * 0.6);
      Vl[j] *= dr; Vl[j + 2] *= dr; Vl[j + 1] = Vl[j + 1] * Math.exp(-dt * 0.3) + 0.25 * dt;
      P[j] += Vl[j] * dt; P[j + 1] += Vl[j + 1] * dt; P[j + 2] += Vl[j + 2] * dt;
      this.alpha[i] = Math.min(1, (1 - k) * 6) * Math.pow(k, 0.7) * (0.75 + 0.25 * Math.sin(this.life[i] * 23 + i));
      this.size[i] = this.s0[i] * (0.6 + 0.4 * k);
    }
    for (const n of ['position', 'aCol', 'aSize', 'aA']) this.geo.attributes[n].needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.geo.attributes.aA.needsUpdate = true; }
}

// ------------------------------------------------------------------ une vision
class Holo {
  constructor(T, opt, k, pos, info) {
    const P = PATHS[opt.path] || PATHS.B;
    this.opt = opt; this.k = k; this.col = P.glow; this.pos = pos;
    this.g = new THREE.Group(); this.g.position.copy(pos);
    const s = clamp(Math.min(6.6 / Math.max(info.w, 0.1), 6.2 / Math.max(info.h, 0.1)), 0.12, 2.4);
    this.s = s; this.h = info.h * s; this.w = info.w * s;
    this.mat = holoMaterial(P.glow); this.mat.uniforms.uH.value = info.h;
    this.mesh = new THREE.Mesh(info.geo, this.mat); this.mesh.scale.setScalar(s); this.mesh.position.y = 0.35; this.mesh.renderOrder = 5;
    this.spin = this.mesh.rotation.y = (k % 2 ? -0.5 : 0.5) + Math.PI * 0.15;
    const rb = Math.max(2.4, this.w * 0.62);
    this.rb = rb;
    this.baseM = baseMaterial(P.glow);
    this.base = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.baseM); this.base.rotation.x = -Math.PI / 2; this.base.scale.setScalar(rb); this.base.position.y = 0.06; this.base.renderOrder = 4;
    this.colM = columnMaterial(P.glow, 0);
    this.col3 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), this.colM); this.col3.scale.set(rb * 0.92, this.h + 3, rb * 0.92); this.col3.position.y = (this.h + 3) / 2; this.col3.renderOrder = 4;
    this.g.add(this.base, this.col3, this.mesh);
    this.g.traverse(o => { o.layers.set(L_NEAR); o.frustumCulled = false; });
    this.reveal = 0; this.revealT = 0; this.on = false; this.alpha = 1; this.alphaT = 1; this.boost = 0; this.boostT = 0; this.glitch = 0; this.scale = 1; this.scaleT = 1; this.lift = 0;
    this.emitAcc = 0; this.posAttr = info.geo.attributes.position;
    T.root.add(this.g);
  }
  update(dt, t, T) {
    const a = 1 - Math.exp(-dt * 5);
    this.reveal = lerp(this.reveal, this.revealT, 1 - Math.exp(-dt * (this.revealT > this.reveal ? 1.9 : 4)));
    this.alpha = lerp(this.alpha, this.alphaT, a);
    this.boost = lerp(this.boost, this.boostT, a);
    this.glitch = Math.max(0, this.glitch - dt * 1.6);
    this.scale = lerp(this.scale, this.scaleT, 1 - Math.exp(-dt * 3.5));
    this.spin += dt * (0.12 + this.boost * 0.25);
    this.mesh.rotation.y = this.spin;
    this.mesh.scale.setScalar(this.s * this.scale);
    this.mesh.position.y = 0.35 + Math.sin(t * 1.3 + this.k) * 0.12 + this.lift;
    const U1 = this.mat.uniforms;
    U1.uTime.value = t; U1.uReveal.value = this.reveal; U1.uBoost.value = this.boost; U1.uAlpha.value = this.alpha; U1.uGlitch.value = this.glitch + (this.reveal < 0.98 && this.reveal > 0.02 ? 0.35 : 0);
    this.baseM.uniforms.uTime.value = t; this.baseM.uniforms.uA.value = Math.min(1, this.reveal * 3) * this.alpha * (1 + this.boost * 0.6);
    this.colM.uniforms.uTime.value = t; this.colM.uniforms.uA.value = Math.min(1, this.reveal * 2) * this.alpha * (0.8 + this.boost);
    this.base.rotation.z += dt * 0.08;
    // poussières qui montent de la plateforme
    if (this.reveal > 0.05 && this.alpha > 0.1) {
      this.emitAcc += dt * (9 + this.boost * 20) * this.alpha;
      while (this.emitAcc > 1) {
        this.emitAcc--;
        const ang = Math.random() * Math.PI * 2, r = this.rb * (0.3 + Math.random() * 0.7);
        T.motes.emit(this.pos.x + Math.cos(ang) * r, this.pos.y + 0.1, this.pos.z + Math.sin(ang) * r, -Math.sin(ang) * 0.4, 0.5 + Math.random() * 1.2, Math.cos(ang) * 0.4, this.col, 0.07 + Math.random() * 0.09, 2 + Math.random() * 2, 0.6);
      }
    }
  }
  // un point au hasard sur la surface de la vision (dissolution vers le ciel)
  surface(out) {
    const n = this.posAttr.count, i = Math.floor(Math.random() * n);
    out.set(this.posAttr.getX(i), this.posAttr.getY(i), this.posAttr.getZ(i));
    out.multiplyScalar(this.s * this.scale).applyAxisAngle(UP, this.spin);
    out.y += this.mesh.position.y; return out.add(this.pos);
  }
  dispose() { this.g.parent && this.g.parent.remove(this.g); this.mesh.geometry.dispose(); this.base.geometry.dispose(); this.col3.geometry.dispose(); this.mat.dispose(); this.baseM.dispose(); this.colM.dispose(); }
}

// ------------------------------------------------------------------ la cinématique
export class TTC {
  constructor(o) {
    Object.assign(this, o);       // game, camera, scene, audio, input, renderer, setFov, post
    this.active = false;
    this.fx = { desat: 0, tint: new THREE.Color(1, 1, 1), ab: 0, flash: 0, ring: 0, ringR: 0, ringX: 0.5, ringY: 0.5, vig: 0 };
    this.root = new THREE.Group(); this.root.name = 'ttc'; this.root.visible = false; this.scene.add(this.root);
    this.motes = new Motes(700); this.root.add(this.motes.points);
    this.waves = [];
    for (let i = 0; i < 2; i++) {
      const m = columnMaterial([1, 1, 1], 1);
      const w = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true), m);
      w.layers.set(L_NEAR); w.frustumCulled = false; w.renderOrder = 3; w.visible = false;
      this.root.add(w); this.waves.push({ mesh: w, m, age: -1, speed: 100, life: 3, x: 0, y: 0, z: 0 });
    }
    this.holos = [];
    this.narrate = null;          // async ({ phase, j, … }) → texte : branché par les personnages (IA), facultatif
    this.camP = V(); this.camV = V(); this.lookP = V(); this.lookV = V();
    this.tp = V(); this.tl = V(); this._v = V(); this._w = V();
    this.roll = 0; this.fov = 60;
    this.css(); this.dom();
  }

  // ================================================================== ouverture
  // l'hôte (ou le joueur seul) ouvre ; l'invité ouvre sur message de l'hôte, avec les mêmes options
  open(j, ids, remote = false) {
    if (this.active) return false;
    const g = this.game, D = g.destiny;
    ids = (ids && ids.length ? ids : D.optionsFor(j));
    const opts = ids.map(id => D.option(id)).filter(Boolean);
    if (!opts.length) { D.pending = D.pending.filter(x => x !== j); return false; }
    this.j = j; this.ids = opts.map(o => o.id); this.opts = opts; this.remote = remote;
    this.active = true; this.t = 0; this.result = null; this.eraFrom = D.era; this.futureFrom = D.future;
    this.votes = { me: null, peer: null }; this.focus = -1; this.peerName = null; this.typing = null; this.typed = false; this.flashed = false;
    this.coop = g.net.mode !== 'solo' && g.net.peers.size > 0;
    this.deadline = this.coop ? 45 : 0;
    if (g.mode === 'build') g.exitBuild();
    if (g.ui.bookOpen) g.ui.close();
    g.mode = 'ttc'; g.slowmo = 1; g.warp = 0;
    this.slowT = 1; this.slowK = 3;
    this.input.enabled = false;
    if (document.pointerLockElement) document.exitPointerLock && document.exitPointerLock();
    document.getElementById('hud') && document.getElementById('hud').classList.remove('on');
    // repères : l'œil, le regard, les pieds (milieu des deux joueurs s'ils sont proches)
    const P = g.player;
    this.eye = V(P.pos.x, P.eyeY, P.pos.z); this.yaw = P.yaw; this.pitch = P.pitch;
    this.f = V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); this.r = V(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    this.C = V(P.pos.x, P.pos.y, P.pos.z);
    for (const [, Pe] of g.net.peers) { const p = Pe.pres && Pe.pres.p; if (p && Math.hypot(p[0] - P.pos.x, p[2] - P.pos.z) < 30) { this.C.set((p[0] + P.pos.x) / 2, (p[1] + P.pos.y) / 2, (p[2] + P.pos.z) / 2); } this.peerName = Pe.pres && Pe.pres.nm ? String(Pe.pres.nm).slice(0, 16) : 'ton partenaire'; }
    this.baseFov = this.camera.fov; this.fov = this.baseFov;
    this.camP.copy(this.eye); this.camV.set(0, 0, 0);
    this.lookP.copy(this.eye).add(this.lookDir()); this.lookV.set(0, 0, 0);
    // le corps du joueur, vu de l'extérieur
    this.me = new Avatar(this.scene, g.name || '', g.color || 0); this.me.root.visible = false;
    this.root.visible = true; this.motes.clear();
    this.buildHolos();
    // narration : écrite, ou générée si un narrateur est branché (sinon repli immédiat)
    const st = D.story();
    const lean = Object.entries(D.aff).sort((a, b) => b[1] - a[1])[0];
    this.introText = (lean[1] > 6 ? 'Jusqu’ici, ' + LEAN[lean[0]] + '. ' : '') + JALONS[j].q;
    this.aiIntro = null;
    if (this.narrate) Promise.resolve(this.narrate({ phase: 'intro', j, jalon: JALONS[j].title, era: st.era, history: st.history, options: opts.map(o => o.title) })).then(t => { if (t && this.active) this.aiIntro = String(t).slice(0, 260); }).catch(() => {});
    // son
    this.audio.ttcFreeze && this.audio.ttcFreeze();
    this.pad = this.audio.pad ? this.audio.pad([73.42, 110, 146.83, 220.0], 0.085, 3.5, 420) : null;
    this.beats = [0.75, 1.75, 2.9];
    // interface
    this.ui.root.className = 'on';
    this.ui.title.innerHTML = [...'TIME TO CHOOSE'].map((c, i) => c === ' ' ? '<i class="sp"></i>' : '<span style="--i:' + i + '">' + c + '</span>').join('');
    this.ui.jalon.textContent = JALONS[j].title;
    this.ui.narr.textContent = ''; this.ui.narr.classList.remove('on');
    this.ui.cards.innerHTML = ''; this.ui.cards.className = 'tt-cards';
    this.ui.res.className = 'tt-res'; this.ui.era.className = 'tt-era'; this.ui.cap.className = 'tt-cap'; this.ui.clock.className = 'tt-clock';
    this.ui.timer.className = 'tt-timer'; this.ui.wait.className = 'tt-wait';
    this.setPhase('freeze');
    if (!remote && this.coop && g.net.hosting) g.net.emit(['ttc', j, this.ids, Math.round(g.time)]);
    return true;
  }
  lookDir() { const cp = Math.cos(this.pitch); return V(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).multiplyScalar(10); }
  ground(x, z) { const W = this.game.world; return Math.max(W.height(x, z), W.waterLevel(x, z)); }
  // les visions en arc devant le joueur, de gauche à droite comme les cartes
  buildHolos() {
    for (const H of this.holos) H.dispose();
    this.holos = [];
    const S = this.game.settle, n = this.opts.length, R = n <= 2 ? 10 : 12.5;
    const spread = n <= 1 ? 0 : n === 2 ? 0.48 : n === 3 ? 0.8 : 1.05;
    this.opts.forEach((o, k) => {
      const a = n <= 1 ? 0 : lerp(-spread, spread, k / (n - 1));
      const d = this.f.clone().multiplyScalar(Math.cos(a)).addScaledVector(this.r, Math.sin(a));
      const x = this.C.x + d.x * R, z = this.C.z + d.z * R;
      let gy = this.ground(x, z);
      for (let i = 0; i < 6; i++) { const b = i / 6 * Math.PI * 2; gy = Math.max(gy, this.ground(x + Math.cos(b) * 2.2, z + Math.sin(b) * 2.2)); }
      const ht = S.holoType(o.tags, o.path);
      let info;
      try { info = S.holoGeometry(ht.type, ht.n); } catch (e) { info = S.holoGeometry('cabane', 1); }
      this.holos.push(new Holo(this, o, k, V(x, gy + 0.05, z), info));
    });
  }

  // ================================================================== phases
  setPhase(p) {
    this.phase = p; this.pt = 0;
    const u = this.ui;
    u.skip.classList.toggle('on', p === 'title' || p === 'vision' || p === 'lapse' || p === 'era');
    if (p === 'freeze') {
      this.slowT = 0.025; this.slowK = 2.6;
      this.wave(this.C, [0.75, 0.9, 1.0], 140, 2.6);
      this.fx.flash = 0.55; this.fx.ring = 1; this.fx.ringR = 0; this.fx.ringX = 0.5; this.fx.ringY = 0.5; this.fx.ab = 0.016;
      const E = this.eye, f = this.f, r = this.r, C = this.C;
      const end = C.clone().addScaledVector(f, -5.4).addScaledVector(r, 0.9).addScaledVector(UP, 2.7);
      this.curveP = new THREE.CatmullRomCurve3([E.clone(), E.clone().addScaledVector(f, -1.1).addScaledVector(UP, 0.25), E.clone().addScaledVector(f, -3.3).addScaledVector(r, 1.1).addScaledVector(UP, 0.95), end], false, 'centripetal');
      this.curveL = new THREE.CatmullRomCurve3([E.clone().add(this.lookDir()), E.clone().addScaledVector(f, 6), C.clone().addScaledVector(f, 2.5).addScaledVector(UP, 1.3), C.clone().addScaledVector(f, 5).addScaledVector(UP, 1.2)], false, 'centripetal');
    }
    if (p === 'title') { this.typeStart = 0.7; }
    if (p === 'vision') { this.vk = 0; this.caption(0); u.head.classList.add('dock'); u.narr.classList.remove('on'); }
    if (p === 'decide') u.head.classList.add('gone');
    if (p === 'choose') {
      u.cap.classList.remove('on'); u.head.classList.add('dock'); u.narr.classList.add('dock'); u.bars.classList.add('open');
      this.cards();
      if (this.coop) { u.timer.classList.add('on'); this.tleft = this.deadline; this.lastTick = 99; }
    }
    if (p === 'era') {
      const D = this.game.destiny, e = D.era;
      u.res.classList.remove('on'); u.narr.classList.remove('on');
      const F = D.future && D.future !== this.futureFrom ? FUTURES[D.future] : null;
      u.eraK.textContent = F ? (e === 3 ? 'Le futur' : 'Ton avenir') : 'Une nouvelle époque';
      u.eraT.textContent = F ? F.name : ERAS[e];
      u.eraS.textContent = F ? F.sub : ERA_SUB[e];
      u.era.classList.add('on');
      this.audio.eraRise && this.audio.eraRise();
      if (this.pad) { this.pad.glide([65.41, 98, 130.81, 196, 261.63], 3); this.pad.open(2600, 3); }
    }
    if (p === 'lapse') this.startLapse();
    if (p === 'return') {
      u.res.classList.remove('on'); u.era.classList.remove('on'); u.narr.classList.remove('on'); u.clock.classList.remove('on'); u.head.classList.add('gone'); u.bars.classList.remove('open', 'in');
      const E = this.eye, f = this.f, C = this.C;
      const p0 = this.camP.clone(), l0 = this.lookP.clone();
      const mid = p0.clone().lerp(C.clone().addScaledVector(f, -4).addScaledVector(UP, 3), 0.6);
      mid.y = Math.max(mid.y, this.ground(mid.x, mid.z) + 2.5);
      this.curveP = new THREE.CatmullRomCurve3([p0, mid, E.clone().addScaledVector(f, -1.6).addScaledVector(UP, 0.45), E.clone()], false, 'centripetal');
      this.curveL = new THREE.CatmullRomCurve3([l0, C.clone().addScaledVector(UP, 1.4).addScaledVector(f, 2), E.clone().addScaledVector(f, 4), E.clone().add(this.lookDir())], false, 'centripetal');
      this.slowT = 1; this.slowK = 1.4; this.game.warp = 0;
      this.audio.ttcResume && this.audio.ttcResume();
      if (this.pad) this.pad.stop(2.6), this.pad = null;
    }
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt; this.pt += dt;
    const g = this.game;
    g.slowmo = lerp(g.slowmo, this.slowT, 1 - Math.exp(-dt * this.slowK));
    if (Math.abs(g.slowmo - this.slowT) < 0.002) g.slowmo = this.slowT;
    const ph = this['ph_' + this.phase]; if (ph) ph.call(this, dt, this.pt);
    if (!this.active) return;
    for (const H of this.holos) H.update(dt, this.t, this);
    this.motes.update(dt);
    const sc = this.renderer.getDrawingBufferSize(this._db || (this._db = new THREE.Vector2()));
    this.motes.mat.uniforms.uScale.value = sc.y / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    this.updWaves(dt); this.updType(dt); this.updAvatar(dt); this.updFx(dt);
    this.applyCam(dt);
  }

  // --- 1. rupture : le temps s'arrête, la caméra sort de la tête
  ph_freeze(dt, t) {
    const fx = this.fx;
    fx.desat = lerp(0, 0.86, smooth(0.05, 1.3, t)); fx.vig = 0.35 * smooth(0, 1, t); fx.ab = Math.max(0.003, fx.ab - dt * 0.012);
    fx.ringR = easeOut(t / 1.3) * 1.7; fx.ring = Math.max(0, 1 - t / 1.3);
    fx.tint.setRGB(lerp(1, 0.9, smooth(0, 1, t)), lerp(1, 0.97, smooth(0, 1, t)), lerp(1, 1.12, smooth(0, 1, t)));
    for (let i = 0; i < this.beats.length; i++) if (this.beats[i] !== null && t > this.beats[i]) { this.beats[i] = null; this.audio.heartbeat && this.audio.heartbeat(1 - i * 0.25); }
    if (t > 0.5 && !this.ui.bars.classList.contains('in')) this.ui.bars.classList.add('in');
    if (t > 1.3 && !this.ui.head.classList.contains('on')) { this.ui.head.className = 'tt-head on'; }
    // l'appareil : immobile dans l'œil (FOV qui se resserre), puis recul hors du corps (FOV qui s'ouvre)
    this.fovT = t < 0.5 ? this.baseFov - 7 * smooth(0, 0.35, t) : lerp(this.baseFov - 7, this.baseFov + 4, ease((t - 0.5) / 1.9));
    if (t < 0.5) { this.direct(this.eye, this._v.copy(this.eye).add(this.lookDir())); }
    else { const u = ease((t - 0.5) / 1.9); this.direct(this.curveP.getPointAt(u, this._w), this.curveL.getPointAt(u, this._v)); }
    if (t >= 2.4) this.setPhase('title');
  }
  // --- 2. titre, narration, les visions apparaissent
  ph_title(dt, t) {
    const C = this.C, f = this.f, s = clamp(t / 5, 0, 1), e = ease(s);
    const d = rotY(f.clone().negate(), e * 0.95);
    this.target(this._v.copy(C).addScaledVector(d, 5.6 + 3.2 * e).addScaledVector(UP, 2.7 + 2.4 * e), this._w.copy(C).addScaledVector(f, 5 + e * 2).addScaledVector(UP, 1.2 + e * 1.3), 3.2);
    this.fovT = this.baseFov + 4 - e * 3;
    this.holos.forEach((H, k) => { if (!H.on && t > 0.6 + k * 0.5) { H.on = true; H.revealT = 1; H.glitch = 1; this.audio.holoOn && this.audio.holoOn(clamp((k / Math.max(1, this.holos.length - 1)) * 2 - 1, -0.8, 0.8) * 0.7, k); this.burst(H, 40); } });
    if (t > this.typeStart && !this.typing && !this.typed) { this.ui.narr.classList.add('on'); this.type(this.ui.narr, this.aiIntro || this.introText, 36); }
    if (t > 5 && this.typed && this.typeDone > 1.2) this.setPhase('vision');
    if (t > 9) this.setPhase('vision');
  }
  // --- 3. visions : la caméra passe d'une vision à l'autre
  ph_vision(dt, t) {
    const H = this.holos[this.vk], C = this.C;
    if (!H) { this.setPhase('choose'); return; }
    const s = clamp(t / 2.5, 0, 1);
    const out = this._w.copy(H.pos).sub(C); out.y = 0; out.normalize();
    const d = rotY(out, (this.vk % 2 ? -1 : 1) * (0.75 - 0.35 * s)), dist = Math.max(7, Math.max(H.h, H.w) * 1.25) - s * 0.9;
    this.target(this._v.copy(H.pos).addScaledVector(d, dist).addScaledVector(UP, 1.6 + H.h * 0.3), V().copy(H.pos).lerp(C, 0.12).addScaledVector(UP, H.h * 0.42 + 0.3), 2.6);
    this.fovT = this.baseFov;
    this.holos.forEach((h, k) => { h.boostT = k === this.vk ? 0.8 : 0; });
    if (t > 2.5) { this.vk++; if (this.vk >= this.holos.length) this.setPhase('choose'); else { this.pt = 0; this.caption(this.vk); } }
  }
  // --- 4. le choix
  ph_choose(dt, t) {
    const C = this.C, f = this.f, r = this.r;
    const k = this.focus;
    if (k >= 0 && this.holos[k]) {
      const H = this.holos[k];
      const p = this._v.copy(C).addScaledVector(f, -3.2).addScaledVector(UP, 3.4).add(this._w.copy(H.pos).sub(C).multiplyScalar(0.38));
      this.target(p, V().copy(H.pos).addScaledVector(UP, -1.2 + H.h * 0.25), 2.2);
      this.holos.forEach((h, i) => { h.boostT = i === k ? 1 : 0; h.alphaT = i === k ? 1 : 0.4; });
    } else {
      const p = this._v.copy(C).addScaledVector(f, -8.5).addScaledVector(UP, 5.4).addScaledVector(r, Math.sin(t * 0.15) * 1.6);
      this.target(p, V().copy(C).addScaledVector(f, 11).addScaledVector(UP, -1.8), 1.8);
      this.holos.forEach(h => { h.boostT = 0.15; h.alphaT = 1; });
    }
    this.fovT = this.baseFov;
    // compte à rebours (à deux)
    if (this.coop && !this.result) {
      this.tleft -= dt;
      const sec = Math.ceil(Math.max(0, this.tleft));
      if (sec !== this.lastTick) { this.lastTick = sec; this.ui.timerN.textContent = sec; if (sec <= 10 && sec > 0) this.audio.ttcTick && this.audio.ttcTick(sec <= 5); }
      this.ui.timerC.style.strokeDashoffset = (1 - Math.max(0, this.tleft) / this.deadline) * 138.2;
      this.ui.timer.classList.toggle('urgent', this.tleft < 10);
      const g = this.game;
      if (g.net.hosting && (this.tleft <= 0 || (this.votes.me && (this.votes.peer || g.net.peers.size === 0)))) this.resolveHost();
    }
  }
  // --- 5. la décision
  ph_decide(dt, t) {
    const R = this.result, Hs = R.holos;
    const c = V(); for (const H of Hs) c.add(H.pos); c.multiplyScalar(1 / Hs.length);
    const hh = Math.max(...Hs.map(H => H.h)), ww = Math.max(...Hs.map(H => H.w)) * (Hs.length > 1 ? 2 : 1);
    const out = this._w.copy(c).sub(this.C); out.y = 0; if (out.lengthSq() < 1e-3) out.copy(this.f); out.normalize();
    const d = rotY(out, 0.45 + t * 0.07);
    const dist = Math.max(7.5, Math.max(hh, ww) * 1.35) - Math.min(t, 2) * 0.6;
    this.target(this._v.copy(c).addScaledVector(d, dist).addScaledVector(UP, 1.8 + hh * 0.3 + t * 0.6), V().copy(c).addScaledVector(UP, hh * 0.45 + t * 0.4), 2.2);
    this.fovT = this.baseFov + Math.min(t, 1.5) * 2;
    const fx = this.fx;
    if (!R.waved && t > 0.22) {
      R.waved = true;
      this.wave(c, PATHS[R.opts[0].path].glow, 170, 3.2);
      fx.ring = 0.8; fx.ringR = 0; const sp = c.clone().addScaledVector(UP, hh * 0.4).project(this.camera); fx.ringX = sp.x * 0.5 + 0.5; fx.ringY = sp.y * 0.5 + 0.5;
    }
    if (R.waved) { fx.ringR += dt * 1.3; fx.ring = Math.max(0, fx.ring - dt * 0.6); }
    fx.desat = lerp(fx.desat, 0.5, 1 - Math.exp(-dt * 1.2));
    const gl = PATHS[R.opts[0].path].glow;
    fx.tint.setRGB(lerp(fx.tint.r, 0.9 + gl[0] * 0.15, dt), lerp(fx.tint.g, 0.9 + gl[1] * 0.15, dt), lerp(fx.tint.b, 0.9 + gl[2] * 0.15, dt));
    // la vision s'élève et se dissout en lumière
    if (t > 1.1) {
      for (const H of Hs) {
        H.lift += dt * (0.3 + (t - 1.1) * 0.8);
        H.alphaT = clamp(1 - (t - 1.1) / 1.9, 0, 1); H.revealT = 1;
        const n = Math.round(dt * 220 * H.alpha);
        for (let i = 0; i < n; i++) { const p = H.surface(this._v); this.motes.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 1.2, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 1.2, H.col, 0.06 + Math.random() * 0.1, 1.6 + Math.random() * 1.8, (Math.random() - 0.5) * 2); }
      }
    }
    if (t > 1.0 && !this.typing && !this.typed) { this.ui.narr.className = 'tt-narr on low'; this.type(this.ui.narr, this.outroText(), 34); }
    if (t > 5.2 && this.typed && this.typeDone > 1.4) this.afterDecide();
    if (t > 10) this.afterDecide();
  }
  afterDecide() {
    const D = this.game.destiny;
    if (D.era > this.eraFrom || (D.future && D.future !== this.futureFrom)) this.setPhase('era');
    else if (this.lapseTarget()) this.setPhase('lapse');
    else this.setPhase('return');
  }
  // --- 6. une nouvelle époque
  ph_era(dt, t) {
    const C = this.C, f = this.f;
    this.target(this._v.copy(C).addScaledVector(f, -14).addScaledVector(UP, 26 + t * 2.5), V().copy(C).addScaledVector(f, 240).addScaledVector(UP, 18), 1.3);
    this.fovT = this.baseFov + 6;
    if (t > 0.4) { this.slowT = 1; this.slowK = 0.8; }
    this.fx.desat = lerp(this.fx.desat, 0, 1 - Math.exp(-dt * 0.9));
    this.fx.tint.setRGB(lerp(this.fx.tint.r, 1.04, dt), lerp(this.fx.tint.g, 1.0, dt), lerp(this.fx.tint.b, 0.96, dt));
    if (t > 5.4) { if (this.lapseTarget()) this.setPhase('lapse'); else this.setPhase('return'); }
  }
  // --- 7. le temps file : les chantiers sortent de terre
  lapseTarget() {
    const S = this.game.settle; if (!S) return null;
    if (S.planDirty) S.replan();
    const now = this.game.time;
    let x = 0, z = 0, n = 0;
    for (const m of S.mods.values()) if (m.state !== 'done' && m.t0 !== undefined && m.t0 < now + 3 * 3600 && m.cl !== 'preview') { x += m.x; z += m.z; n++; if (n > 8) break; }
    if (!n) return null;
    return { x: x / n, z: z / n };
  }
  startLapse() {
    const T = this.lapseTarget() || { x: this.C.x, z: this.C.z };
    this.lt = T; this.slowT = 1; this.slowK = 1.5;
    const d = Math.hypot(T.x - this.C.x, T.z - this.C.z);
    this.ltFar = d > 900;
    this.ui.clock.classList.add('on'); this.ui.res.classList.remove('on'); this.ui.narr.classList.remove('on'); this.ui.era.classList.remove('on');
    this.audio.ttcResume && this.audio.ttcResume();
  }
  ph_lapse(dt, t) {
    const g = this.game, T = this.lt, C = this.C;
    const ty = this.ground(T.x, T.z);
    if (this.ltFar) this.target(this._v.copy(C).addScaledVector(UP, 70), V(T.x, ty + 10, T.z), 1.2);
    else {
      const away = V(C.x - T.x, 0, C.z - T.z); if (away.lengthSq() < 1) away.copy(this.f).negate(); away.normalize();
      const sw = rotY(away, 0.5 - t * 0.09);
      this.target(V(T.x, ty, T.z).addScaledVector(sw, 42).addScaledVector(UP, 26), V(T.x, ty + 3, T.z), 1.25);
    }
    this.fovT = this.baseFov + 2;
    g.warp = 1500 * smooth(0, 1.2, t) * (1 - smooth(5.6, 6.6, t));
    this.fx.desat = lerp(this.fx.desat, 0, 1 - Math.exp(-dt * 1.5));
    this.fx.tint.lerp(WHITE, 1 - Math.exp(-dt));
    const L = g.dateLabel ? g.dateLabel() : null; if (L) this.ui.clockT.textContent = L.clock;
    if (t > 6.6) this.setPhase('return');
  }
  // --- 8. retour dans les yeux
  ph_return(dt, t) {
    const u = ease(t / 2.4);
    this.direct(this.curveP.getPointAt(u, this._w), this.curveL.getPointAt(u, this._v));
    this.fovT = this.baseFov;
    this.fx.desat = lerp(this.fx.desat, 0, 1 - Math.exp(-dt * 3)); this.fx.vig = lerp(this.fx.vig, 0, 1 - Math.exp(-dt * 3)); this.fx.ab = lerp(this.fx.ab, 0, 1 - Math.exp(-dt * 3));
    this.fx.tint.lerp(WHITE, 1 - Math.exp(-dt * 3));
    for (const H of this.holos) { H.alphaT = 0; H.revealT = 0; }
    if (t > 2.15 && !this.flashed) { this.flashed = true; this.fx.flash = 0.18; }
    if (t >= 2.4) this.close();
  }

  // ================================================================== vote et décision
  vote(id) {
    if (this.phase !== 'choose' || this.votes.me || this.result) return;
    const g = this.game;
    this.votes.me = id;
    this.audio.ttcHover && this.audio.ttcHover(0);
    this.refreshVotes();
    if (!this.coop) { this.resolveHost(); return; }
    g.net.emit(['tvote', this.j, id]);
    this.ui.wait.textContent = this.votes.peer ? '' : 'En attente du choix de ' + (this.peerName || 'ton partenaire') + '…';
    this.ui.wait.classList.toggle('on', !this.votes.peer);
  }
  resolveHost() {
    if (this.result) return;
    const g = this.game, D = g.destiny;
    const votes = [this.votes.me, this.votes.peer].filter(Boolean);
    if (!votes.length) votes.push(this.ids[0]);
    const res = D.resolve(this.j, votes);
    if (!res) return;
    D._nt = 0;
    if (this.coop) g.net.emit(['tres', this.j, res.opts, res.mixed ? 1 : 0]);
    this.decide(res.opts, res.mixed);
  }
  decide(ids, mixed) {
    const D = this.game.destiny;
    const opts = ids.map(id => D.option(id)).filter(Boolean);
    if (!opts.length) { this.setPhase('return'); return; }
    const holos = opts.map(o => this.holos.find(H => H.opt.id === o.id)).filter(Boolean);
    this.result = { opts, mixed, holos: holos.length ? holos : [this.holos[0]] };
    this.typed = false; this.typing = null;
    this.ui.timer.classList.remove('on'); this.ui.wait.classList.remove('on');
    // cartes : la ou les élues s'envolent, les autres tombent
    [...this.ui.cards.children].forEach(el => { el.classList.remove('on'); el.classList.add(ids.includes(el.dataset.id) ? 'chosen' : 'gone'); });
    this.ui.cards.classList.remove('has-on');
    for (const H of this.holos) {
      if (this.result.holos.includes(H)) { H.boostT = 1.3; H.scaleT = 1.3; H.glitch = 1.2; H.alphaT = 1; }
      else { H.revealT = 0; H.alphaT = 0.0; this.burst(H, 70); }
    }
    this.fx.flash = 0.42; this.fx.ab = 0.02;
    this.audio.ttcChoose && this.audio.ttcChoose(opts[0].path);
    if (this.pad) { const r = { B: 130.81, M: 146.83, N: 174.61, H: 196 }[opts[0].path] || 130.81; this.pad.glide([r / 2, r * 0.75, r, r * 1.25, r * 1.5], 1.5); this.pad.open(1800, 2); this.pad.level(0.11, 1); }
    // le texte du résultat
    const u = this.ui;
    u.resK.textContent = mixed ? 'Destins mêlés' : 'Ton destin';
    u.resT.innerHTML = opts.map(o => '<span style="--c:' + (PATHS[o.path] || PATHS.B).col + '">' + esc(o.title) + '</span>').join('<em>+</em>');
    u.resS.textContent = opts.map(o => o.gives).join(' · ');
    setTimeout(() => this.active && u.res.classList.add('on'), 380);
    u.narr.classList.remove('on');
    // le narrateur peut commenter (IA) ; repli écrit
    this.aiOutro = null;
    if (this.narrate) Promise.resolve(this.narrate({ phase: 'outro', j: this.j, chosen: opts.map(o => o.title), mixed })).then(t => { if (t && this.active) this.aiOutro = String(t).slice(0, 220); }).catch(() => {});
    this.setPhase('decide');
  }
  outroText() {
    const R = this.result;
    if (this.aiOutro) return this.aiOutro;
    if (R.mixed) return 'Deux voix, deux chemins. Le destin les tresse ensemble : chacun avance, un peu moins vite.';
    const L = OUTRO[R.opts[0].path] || OUTRO.B;
    return L[(this.j.length + (this.game.seed || 0)) % L.length];
  }
  onNet(e, P) {
    const [t] = e, g = this.game;
    if (t === 'ttc') {
      if (g.net.hosting || g.destiny.done[e[1]]) return true;
      if (Math.abs((e[3] || g.time) - g.time) > 900) return true;          // vieux message rejoué à la connexion
      if (g.mode === 'menu' || g.mode === 'intro' || g.dead) return true;
      if (this.active) return true;
      this.open(e[1], e[2], true);
      if (P && P.pres && P.pres.nm) this.peerName = String(P.pres.nm).slice(0, 16);
      return true;
    }
    if (t === 'tvote') {
      if (!this.active || e[1] !== this.j) return true;
      this.votes.peer = e[2];
      if (P && P.pres && P.pres.nm) this.peerName = String(P.pres.nm).slice(0, 16);
      this.refreshVotes();
      if (this.votes.me) this.ui.wait.classList.remove('on');
      this.audio.notify && this.audio.notify();
      return true;
    }
    if (t === 'tres') {
      if (!this.active || e[1] !== this.j || this.result) return true;
      this.decide(e[2], !!e[3]);
      return true;
    }
    return false;
  }
  // le partenaire est parti en plein vote : l'hôte tranche avec ce qu'il a
  peerLeft() { if (this.active && this.phase === 'choose' && this.game.net.hosting && this.game.net.peers.size === 0 && this.votes.me) this.resolveHost(); }

  // ================================================================== fermeture
  close() {
    const g = this.game;
    this.active = false; this.phase = null;
    g.mode = 'play'; g.slowmo = 1; g.warp = 0;
    this.input.enabled = true;
    document.getElementById('hud') && document.getElementById('hud').classList.add('on');
    if (this.me) { this.me.dispose(); this.me = null; }
    for (const H of this.holos) H.dispose();
    this.holos = []; this.motes.clear(); this.root.visible = false;
    for (const W of this.waves) { W.age = -1; W.mesh.visible = false; }
    this.fx.desat = 0; this.fx.ab = 0; this.fx.flash = 0; this.fx.ring = 0; this.fx.vig = 0; this.fx.tint.setRGB(1, 1, 1);
    if (this.resetFov) this.resetFov(); else this.setFov(this.baseFov);
    if (this.pad) { this.pad.stop(1.5); this.pad = null; }
    if (this.canvasFilter) { this.renderer.domElement.style.filter = ''; this.canvasFilter = null; }
    this.ui.root.className = ''; this.ui.head.className = 'tt-head'; this.ui.narr.className = 'tt-narr'; this.ui.bars.className = 'tt-bars';
    this.flashed = false; this.typing = null; this.typed = false;
    g.hands.play && g.hands.play('equip', { force: true });
    if (this.result) {
      const R = this.result;
      g.write((R.mixed ? 'Nos chemins se sont mêlés : ' : 'J’ai choisi : ') + R.opts.map(o => o.title.toLowerCase()).join(' et ') + '. Rien ne sera plus comme avant.');
      g.ui.toast('Débloqué : ' + R.opts.map(o => o.gives).join(' · '));
      if (g.destiny.era > this.eraFrom) setTimeout(() => g.ui.toast('Nouvelle époque : ' + ERAS[g.destiny.era]), 2600);
    }
    this.result = null;
    if (g.onTTCClosed) g.onTTCClosed();
  }

  // ================================================================== caméra
  direct(p, l) {
    // pose imposée : les ressorts suivent (sans à-coup au passage suivant)
    const dt = Math.max(1 / 240, this._dt || 1 / 60);
    this.camV.copy(p).sub(this.camP).divideScalar(dt); this.lookV.copy(l).sub(this.lookP).divideScalar(dt);
    this.camP.copy(p); this.lookP.copy(l); this.springOff = true;
  }
  target(p, l, w) { this.tp.copy(p); this.tl.copy(l); this.w = w; this.springOff = false; }
  applyCam(dt) {
    this._dt = dt;
    if (!this.springOff) {
      spring(this.camP, this.camV, this.tp, this.w, dt);
      spring(this.lookP, this.lookV, this.tl, this.w * 1.15, dt);
    }
    // garde au sol (le relief, l'eau)
    const gy = this.ground(this.camP.x, this.camP.z) + (this.phase === 'freeze' || this.phase === 'return' ? 0.25 : 1.2);
    if (this.camP.y < gy) { this.camP.y = gy; if (this.camV.y < 0) this.camV.y = 0; }
    // l'appareil ne traverse pas les murs : au-dessus des constructions qu'il survolerait
    if (this.phase !== 'freeze' && this.phase !== 'return') {
      const g = this.game, x = this.camP.x, z = this.camP.z;
      let top = -Infinity;
      if (g.build.blocked(x, z, 0.5)) top = this.ground(x, z) + 3.9;
      for (const c of g.settle.near(x, z)) { if (c.y1 === undefined) continue; const [lx, lz] = g.settle.local(c, x, z); if (Math.abs(lx) < c.hw + 0.6 && Math.abs(lz) < c.hd + 0.6) top = Math.max(top, c.y1 + 0.8); }
      if (this.camP.y < top) { this.camP.y = lerp(this.camP.y, top, 1 - Math.exp(-dt * 10)); if (this.camV.y < 0) this.camV.y = 0; }
    }
    const cam = this.camera;
    cam.position.copy(this.camP);
    cam.up.set(0, 1, 0);
    // caméra portée : très léger flottement, plus marqué en plan large
    const hand = this.phase === 'freeze' && this.pt < 0.5 ? 0.02 : this.phase === 'return' ? 0.004 * (1 - this.pt / 2.4) : 0.012;
    const tt = this.t;
    this._v.copy(this.lookP);
    this._v.x += Math.sin(tt * 0.9) * hand * 6 + Math.sin(tt * 2.3) * hand * 2; this._v.y += Math.sin(tt * 1.3 + 1) * hand * 4;
    cam.lookAt(this._v);
    // roulis dans les virages (inertie de l'appareil)
    const fwd = this._w.copy(this.lookP).sub(this.camP).setY(0).normalize();
    const lat = this.camV.x * fwd.z - this.camV.z * fwd.x;
    this.roll = lerp(this.roll, clamp(lat * 0.012, -0.09, 0.09), 1 - Math.exp(-dt * 2.5));
    if (this.phase !== 'freeze' || this.pt > 0.5) cam.rotateZ(this.roll * (this.phase === 'return' ? 1 - ease(this.pt / 2.2) : 1));
    if (this.phase === 'freeze' && this.pt < 0.5) cam.rotateZ(Math.sin(this.pt * 40) * 0.004 * (1 - this.pt / 0.5));
    // focale
    const ft = this.fovT || this.baseFov;
    this.fov = lerp(this.fov, ft, 1 - Math.exp(-dt * 4));
    if (Math.abs(this.fov - cam.fov) > 0.01) this.setFov(this.fov);
    cam.updateMatrixWorld();
  }

  // ================================================================== effets
  wave(c, col, speed, life) {
    const W = this.waves.find(w => w.age < 0) || this.waves[0];
    W.age = 0; W.speed = speed; W.life = life; W.x = c.x; W.z = c.z; W.y = c.y;
    W.m.uniforms.uCol.value.setRGB(col[0], col[1], col[2]);
    W.mesh.visible = true;
  }
  updWaves(dt) {
    for (const W of this.waves) {
      if (W.age < 0) continue;
      W.age += dt;
      const k = W.age / W.life;
      if (k >= 1) { W.age = -1; W.mesh.visible = false; continue; }
      const R = 1 + W.speed * W.age * (1 - k * 0.25), H = 70;
      W.mesh.scale.set(R, H, R); W.mesh.position.set(W.x, W.y - 22 + H / 2, W.z);
      W.m.uniforms.uA.value = Math.pow(1 - k, 1.6) * Math.min(1, W.age * 6);
      W.m.uniforms.uTime.value = this.t;
    }
  }
  burst(H, n) {
    for (let i = 0; i < n; i++) {
      const p = H.surface(this._v);
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 3;
      this.motes.emit(p.x, p.y, p.z, Math.cos(a) * s, Math.random() * 2.5, Math.sin(a) * s, H.col, 0.06 + Math.random() * 0.08, 1 + Math.random() * 1.2, 0);
    }
  }
  updFx(dt) {
    const fx = this.fx;
    fx.flash = Math.max(0, fx.flash - dt * 1.6);
    if (this.phase !== 'freeze') fx.ab = lerp(fx.ab, this.phase === 'return' ? 0 : 0.003, 1 - Math.exp(-dt * 2));
    // repli sans post-traitement : filtre CSS sur la toile, mis à jour par paliers
    if (!this.post || !this.post.enabled) {
      const s = Math.round((1 - fx.desat * 0.8) * 20) / 20, b = Math.round((1 + fx.flash * 0.8) * 20) / 20;
      const f = s < 0.99 || b > 1.01 ? 'saturate(' + s + ') brightness(' + b + ')' : '';
      if (f !== (this.canvasFilter || '')) { this.renderer.domElement.style.filter = f; this.canvasFilter = f; }
    }
    this.ui.flash.style.opacity = this.post && this.post.enabled ? 0 : fx.flash * 0.7;
  }
  updAvatar(dt) {
    if (!this.me) return;
    const P = this.game.player, d = this.camera.position.distanceTo(this.eye);
    this.me.root.visible = d > 0.55;
    this.me.update(1 / 60, [P.pos.x, P.pos.y, P.pos.z, P.yaw, P.pitch], { h: this.game.held || null, sw: 0, cr: 0, vh: this.game.veh ? this.game.veh.pres() : null });
    if (this.me.tag) this.me.tag.visible = false;
  }

  // ================================================================== interface
  caption(k) {
    const o = this.opts[k], c = this.ui.cap; if (!o) return;
    const P = PATHS[o.path] || PATHS.B;
    c.style.setProperty('--c', P.col);
    this.ui.capN.textContent = ROMAN[k] + ' · ' + (o.paths ? o.paths.split('').map(x => PATHS[x].name).join(' + ') : P.name);
    this.ui.capT.textContent = o.title; this.ui.capS.textContent = o.sub;
    c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
  }
  cards() {
    const u = this.ui, n = this.opts.length;
    u.cards.style.setProperty('--n', n); u.cards.style.setProperty('--mid', (n - 1) / 2);
    u.cards.innerHTML = this.opts.map((o, k) => {
      const P = PATHS[o.path] || PATHS.B, names = o.paths ? o.paths.split('').map(x => PATHS[x].name).join(' + ') : P.name;
      const gives = String(o.gives || '').split(/,| · |:/).map(s => s.trim()).filter(Boolean).slice(0, 4);
      const affs = Object.entries(o.a || {}).filter(([, v]) => v).map(([kk, v]) => '<span class="af" style="--c:' + PATHS[kk].col + '">' + (v > 0 ? '+' : '') + v + ' ' + esc(PATHS[kk].name) + '</span>').join('');
      return '<div class="tt-card" data-id="' + o.id + '" data-k="' + k + '" style="--c:' + P.col + ';--i:' + k + '"><div class="tt-cin">' +
        '<div class="tt-top"><span class="em"><svg viewBox="0 0 24 24">' + SVG[o.path] + '</svg></span><span class="pn">' + esc(names) + '</span><span class="num">' + ROMAN[k] + '</span></div>' +
        '<div class="ti">' + esc(o.title) + '</div><div class="su">' + esc(o.sub) + '</div>' +
        '<div class="ul"><div class="lb">Débloque</div><ul>' + gives.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul></div>' +
        '<div class="fxs">' + (o.p > 0 ? '<span class="ep">Fait avancer l’époque</span>' : '') + affs + '</div>' +
        '<button class="go">Choisir ce destin</button><div class="votes"></div><div class="shine"></div></div></div>';
    }).join('');
    [...u.cards.children].forEach((el) => {
      const k = +el.dataset.k;
      el.addEventListener('click', (ev) => {
        if (this.result || this.votes.me) return;
        if (ev.target.closest('.go')) { ev.stopPropagation(); this.vote(el.dataset.id); return; }
        this.setFocus(this.focus === k ? -1 : k);
      });
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--tx', (x * 14).toFixed(2) + 'deg'); el.style.setProperty('--ty', (-y * 12).toFixed(2) + 'deg');
        el.style.setProperty('--mx', ((x + 0.5) * 100).toFixed(1) + '%'); el.style.setProperty('--my', ((y + 0.5) * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', () => { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
    });
    this.refreshVotes();
  }
  setFocus(k) {
    this.focus = k;
    const u = this.ui;
    [...u.cards.children].forEach((el, i) => el.classList.toggle('on', i === k));
    u.cards.classList.toggle('has-on', k >= 0);
    if (k >= 0) { this.audio.ttcHover && this.audio.ttcHover(clamp((k / Math.max(1, this.opts.length - 1)) * 2 - 1, -1, 1) * 0.6); const H = this.holos[k]; if (H) H.glitch = 0.6; }
  }
  refreshVotes() {
    const name = this.game.name || 'Toi';
    [...this.ui.cards.children].forEach(el => {
      const id = el.dataset.id, v = el.querySelector('.votes'); if (!v) return;
      let h = '';
      if (this.votes.me === id) h += '<span class="vt me">' + esc(name.slice(0, 14)) + '</span>';
      if (this.votes.peer === id) h += '<span class="vt peer">' + esc(this.peerName || 'Partenaire') + '</span>';
      v.innerHTML = h;
      el.classList.toggle('voted', this.votes.me === id);
    });
    this.ui.cards.classList.toggle('locked', !!this.votes.me);
  }
  type(el, text, cps) { el.textContent = ''; this.typing = { el, text, i: 0, acc: 0, cps }; this.typed = false; this.typeDone = 0; }
  updType(dt) {
    const T = this.typing;
    if (!T) { if (this.typed) this.typeDone += dt; return; }
    T.acc += dt * T.cps;
    let add = '';
    while (T.acc >= 1 && T.i < T.text.length) { const ch = T.text[T.i++]; add += ch; T.acc -= 1 + ((ch === '.' || ch === '?' || ch === '!') ? T.cps * 0.28 : (ch === ',' || ch === ':') ? T.cps * 0.12 : 0); if (T.i % 3 === 0) this.audio.ttcType && this.audio.ttcType(); }
    if (add) T.el.textContent += add;
    if (T.i >= T.text.length) { this.typing = null; this.typed = true; this.typeDone = 0; }
  }
  skip() {
    if (this.phase === 'title' || this.phase === 'vision') { for (const H of this.holos) { H.on = true; H.revealT = 1; } if (this.typing) { this.typing.el.textContent = this.typing.text; this.typing = null; this.typed = true; } this.setPhase('choose'); }
    else if (this.phase === 'era') { if (this.lapseTarget()) this.setPhase('lapse'); else this.setPhase('return'); }
    else if (this.phase === 'lapse') { this.game.time += Math.max(0, 6.6 - this.pt) * 1500 * 0.6; this.setPhase('return'); }
  }
  dom() {
    const root = document.createElement('div'); root.id = 'ttc';
    root.innerHTML = `
      <div class="tt-bars"><i></i><i></i></div>
      <div class="tt-head"><div class="tt-title"></div><div class="tt-line"></div><div class="tt-sub">L’heure du choix</div><div class="tt-jalon"></div></div>
      <div class="tt-narr"></div>
      <div class="tt-cap"><div class="n"></div><div class="t"></div><div class="s"></div></div>
      <div class="tt-cards"></div>
      <div class="tt-timer"><svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="22" class="bg"/><circle cx="25" cy="25" r="22" class="fg"/></svg><span></span></div>
      <div class="tt-wait"></div>
      <div class="tt-res"><div class="k"></div><div class="t"></div><div class="s"></div></div>
      <div class="tt-era"><div class="k"></div><div class="t"></div><div class="s"></div><div class="sweep"></div></div>
      <div class="tt-clock"><div class="k">Le temps passe</div><div class="t"></div></div>
      <div class="tt-flash"></div>
      <button class="tt-skip">Passer ›</button>`;
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    this.ui = {
      root, bars: q('.tt-bars'), head: q('.tt-head'), title: q('.tt-title'), jalon: q('.tt-jalon'), narr: q('.tt-narr'),
      cap: q('.tt-cap'), capN: q('.tt-cap .n'), capT: q('.tt-cap .t'), capS: q('.tt-cap .s'), cards: q('.tt-cards'),
      timer: q('.tt-timer'), timerC: q('.tt-timer .fg'), timerN: q('.tt-timer span'), wait: q('.tt-wait'),
      res: q('.tt-res'), resK: q('.tt-res .k'), resT: q('.tt-res .t'), resS: q('.tt-res .s'),
      era: q('.tt-era'), eraK: q('.tt-era .k'), eraT: q('.tt-era .t'), eraS: q('.tt-era .s'),
      clock: q('.tt-clock'), clockT: q('.tt-clock .t'), flash: q('.tt-flash'), skip: q('.tt-skip'),
    };
    this.ui.skip.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });
    // les touches ne traversent pas vers le jeu pendant la cinématique
    for (const ev of ['touchstart', 'touchmove', 'pointerdown', 'wheel']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (this.phase === 'choose' && !this.votes.me) {
        const n = this.opts.length;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.setFocus(this.focus < 0 ? 0 : (this.focus + 1) % n);
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') this.setFocus(this.focus < 0 ? n - 1 : (this.focus + n - 1) % n);
        if (/^Digit[1-4]$/.test(e.code)) { const k = +e.code.slice(5) - 1; if (k < n) this.setFocus(k); }
        if ((e.code === 'Enter' || e.code === 'Space') && this.focus >= 0) this.vote(this.opts[this.focus].id);
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') this.skip();
    });
  }
  css() {
    const st = document.createElement('style');
    st.textContent = `
@property --a{syntax:'<angle>';inherits:false;initial-value:0deg}
#ttc{position:fixed;inset:0;z-index:40;pointer-events:none;display:none;font-family:var(--sans);color:#f4ecda;-webkit-user-select:none;user-select:none}
#ttc.on{display:block}
#ttc .tt-bars i{position:absolute;left:0;right:0;height:8.5vh;background:#000;transition:transform 1.3s cubic-bezier(.7,0,.2,1)}
#ttc .tt-bars i:first-child{top:0;transform:translateY(-100%)} #ttc .tt-bars i:last-child{bottom:0;transform:translateY(100%)}
#ttc .tt-bars.in i{transform:none} #ttc .tt-bars.in.open i:first-child{transform:translateY(-62%)} #ttc .tt-bars.in.open i:last-child{transform:translateY(100%)}
#ttc .tt-head{position:absolute;left:50%;top:27%;transform:translate(-50%,-50%);text-align:center;opacity:0;transition:top 1.1s cubic-bezier(.2,.9,.2,1),transform 1.1s cubic-bezier(.2,.9,.2,1),opacity .8s;width:100%}
#ttc .tt-head.on{opacity:1} #ttc .tt-head.dock{top:calc(8px + var(--sat));transform:translate(-50%,0) scale(.46);transform-origin:50% 0} #ttc .tt-head.gone{opacity:0}
#ttc .tt-title{font-family:var(--serif);font-size:clamp(30px,7.2vw,92px);letter-spacing:.32em;padding-left:.32em;white-space:nowrap;filter:drop-shadow(0 0 22px rgba(255,226,180,.55)) drop-shadow(0 4px 30px rgba(0,0,0,.65))}
#ttc .tt-title span{display:inline-block;opacity:0;background:linear-gradient(100deg,#fff 0%,#ffe7bd 30%,#fff 50%,#e9d6b0 70%,#fff 100%);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent}
#ttc .tt-head.on .tt-title span{animation:ttL 1.5s cubic-bezier(.16,1,.3,1) both,ttSheen 5s linear infinite;animation-delay:calc(var(--i)*55ms),calc(var(--i)*55ms + 1.4s)}
#ttc .tt-title i.sp{display:inline-block;width:.45em}
@keyframes ttL{0%{opacity:0;filter:blur(16px);transform:translateY(.35em) scale(1.7) rotateX(70deg)}60%{opacity:1}100%{opacity:1;filter:blur(0);transform:none}}
@keyframes ttSheen{to{background-position:-300% 0}}
#ttc .tt-line{height:1px;margin:clamp(6px,1.4vh,14px) auto 0;width:min(60vw,640px);background:linear-gradient(90deg,transparent,rgba(255,236,200,.95),transparent);transform:scaleX(0);transition:transform 1.4s cubic-bezier(.2,.9,.2,1) .7s;box-shadow:0 0 12px rgba(255,220,170,.8)}
#ttc .tt-head.on .tt-line{transform:scaleX(1)}
#ttc .tt-sub{font-size:clamp(10px,1.3vw,13px);letter-spacing:.5em;padding-left:.5em;text-transform:uppercase;color:rgba(255,240,215,.7);margin-top:clamp(6px,1.2vh,12px);opacity:0;transition:opacity 1.2s 1.1s}
#ttc .tt-jalon{font-family:var(--serif);font-style:italic;font-size:clamp(15px,2.3vw,24px);margin-top:4px;opacity:0;transform:translateY(8px);transition:all 1.2s cubic-bezier(.2,.9,.2,1) 1.4s;text-shadow:0 2px 16px rgba(0,0,0,.8)}
#ttc .tt-head.on .tt-sub,#ttc .tt-head.on .tt-jalon{opacity:1;transform:none}
#ttc .tt-head.dock .tt-sub{opacity:0}
#ttc .tt-narr{position:absolute;left:50%;top:60%;transform:translate(-50%,10px);width:min(82vw,760px);text-align:center;font-family:var(--serif);font-style:italic;font-size:clamp(15px,2.15vw,23px);line-height:1.45;text-shadow:0 2px 18px rgba(0,0,0,.9),0 0 2px rgba(0,0,0,.6);opacity:0;transition:opacity .8s,transform .8s,top 1s cubic-bezier(.2,.9,.2,1)}
#ttc .tt-narr.on{opacity:1;transform:translate(-50%,0)} #ttc .tt-narr.dock{opacity:0}
#ttc .tt-narr.low{top:72%}
#ttc .tt-narr::after{content:'';display:inline-block;width:.55em;height:2px;margin-left:3px;background:currentColor;vertical-align:.1em;animation:ttBlink .9s steps(2) infinite}
@keyframes ttBlink{50%{opacity:0}}
#ttc .tt-cap{position:absolute;left:calc(26px + var(--sal));bottom:calc(10vh + 14px);max-width:min(54vw,520px);padding-left:16px;border-left:2px solid var(--c);opacity:0;transform:translateX(-24px);transition:opacity .5s,transform .7s cubic-bezier(.2,.9,.2,1)}
#ttc .tt-cap.on{opacity:1;transform:none}
#ttc .tt-cap::before{content:'';position:absolute;left:-2px;top:0;bottom:0;width:2px;background:var(--c);box-shadow:0 0 14px var(--c)}
#ttc .tt-cap .n{font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:var(--c);filter:brightness(1.3)}
#ttc .tt-cap .t{font-family:var(--serif);font-size:clamp(20px,3.2vw,34px);margin:2px 0 4px;text-shadow:0 2px 16px rgba(0,0,0,.8)}
#ttc .tt-cap .s{font-family:var(--serif);font-style:italic;font-size:clamp(12px,1.6vw,16px);color:rgba(244,236,218,.85);text-shadow:0 2px 12px rgba(0,0,0,.9)}
#ttc .tt-cards{position:absolute;left:0;right:0;bottom:calc(10px + var(--sab));display:flex;justify-content:center;align-items:flex-end;gap:clamp(8px,1.5vw,18px);perspective:1200px;padding:0 calc(14px + var(--sar)) 0 calc(14px + var(--sal))}
#ttc .tt-card{pointer-events:auto;position:relative;width:min(23vw,250px);height:min(58vh,370px);transform-style:preserve-3d;--ry:calc((var(--i) - var(--mid)) * -6deg);transform:rotateY(var(--ry));transition:transform .7s cubic-bezier(.2,.9,.2,1),opacity .5s,filter .5s;animation:ttIn 1.15s cubic-bezier(.16,1.15,.3,1) both;animation-delay:calc(var(--i) * .12s + .15s);cursor:pointer;-webkit-tap-highlight-color:transparent}
@keyframes ttIn{0%{opacity:0;transform:translateY(70vh) rotateX(65deg) rotateY(var(--ry)) scale(.7)}100%{opacity:1;transform:rotateY(var(--ry))}}
#ttc .tt-cin{position:absolute;inset:0;border-radius:14px;padding:clamp(10px,1.6vw,16px);display:flex;flex-direction:column;gap:clamp(4px,.9vh,8px);overflow:hidden;background:linear-gradient(165deg,rgba(38,34,28,.86),rgba(12,12,14,.92) 70%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),0 24px 60px rgba(0,0,0,.55),0 0 46px -14px var(--c);transform:rotateX(var(--ty,0deg)) rotateY(var(--tx,0deg));transition:transform .25s ease-out,box-shadow .5s}
#ttc .tt-cin::before{content:'';position:absolute;inset:0;border-radius:inherit;padding:1.2px;background:conic-gradient(from var(--a),transparent 0 58%,var(--c) 72%,#fff 78%,var(--c) 84%,transparent 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:ttSpin 4.5s linear infinite;opacity:.85;pointer-events:none}
#ttc .tt-cin::after{content:'';position:absolute;inset:0;border-radius:inherit;background:radial-gradient(circle at var(--mx,50%) var(--my,0%),color-mix(in srgb,var(--c) 26%,transparent),transparent 60%);pointer-events:none;opacity:.9}
@keyframes ttSpin{to{--a:360deg}}
#ttc .tt-top{display:flex;align-items:center;gap:8px;position:relative;z-index:1}
#ttc .em{width:clamp(26px,3.4vw,36px);height:clamp(26px,3.4vw,36px);border-radius:50%;display:grid;place-items:center;color:var(--c);background:radial-gradient(circle,color-mix(in srgb,var(--c) 35%,transparent),transparent 70%);box-shadow:0 0 0 1px color-mix(in srgb,var(--c) 60%,transparent),0 0 18px -2px var(--c)}
#ttc .em svg{width:62%;height:62%;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 4px var(--c))}
#ttc .pn{font-size:clamp(8px,1vw,10px);letter-spacing:.22em;text-transform:uppercase;color:var(--c);filter:brightness(1.35)}
#ttc .num{margin-left:auto;font-family:var(--serif);font-size:clamp(13px,1.6vw,17px);color:rgba(244,236,218,.45)}
#ttc .ti{font-family:var(--serif);font-size:clamp(15px,2.1vw,22px);line-height:1.15;position:relative;z-index:1}
#ttc .su{font-family:var(--serif);font-style:italic;font-size:clamp(10.5px,1.25vw,13px);line-height:1.35;color:rgba(244,236,218,.78);position:relative;z-index:1}
#ttc .ul{margin-top:auto;position:relative;z-index:1}
#ttc .lb{font-size:clamp(8px,.95vw,10px);letter-spacing:.25em;text-transform:uppercase;color:rgba(244,236,218,.5);margin-bottom:3px}
#ttc ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
#ttc li{font-size:clamp(10px,1.2vw,12.5px);padding-left:12px;position:relative;line-height:1.3}
#ttc li::before{content:'';position:absolute;left:0;top:.5em;width:5px;height:5px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--c)}
#ttc .fxs{display:flex;flex-wrap:wrap;gap:4px;position:relative;z-index:1}
#ttc .fxs span{font-size:clamp(8px,.95vw,10px);letter-spacing:.06em;padding:2px 6px;border-radius:20px;border:1px solid rgba(255,255,255,.14);color:rgba(244,236,218,.75)}
#ttc .fxs .af{border-color:color-mix(in srgb,var(--c) 55%,transparent);color:var(--c);filter:brightness(1.3)}
#ttc .fxs .ep{border-color:rgba(255,226,170,.45);color:#ffe2aa}
#ttc .go{position:relative;z-index:2;max-height:0;opacity:0;overflow:hidden;margin:0;padding:0 10px;border:0;border-radius:10px;font:inherit;font-size:clamp(11px,1.35vw,14px);letter-spacing:.12em;text-transform:uppercase;color:#14110c;background:linear-gradient(180deg,#fff,color-mix(in srgb,var(--c) 70%,#fff));box-shadow:0 0 24px -4px var(--c);transition:max-height .45s cubic-bezier(.2,.9,.2,1),opacity .35s,padding .45s;pointer-events:auto;cursor:pointer}
#ttc .tt-card.on .go{max-height:60px;opacity:1;padding:clamp(8px,1.3vh,12px) 10px}
#ttc .tt-cards.locked .go{opacity:0;max-height:0;padding:0 10px}
#ttc .shine{position:absolute;inset:0;background:linear-gradient(115deg,transparent 38%,rgba(255,255,255,.14) 50%,transparent 62%);transform:translateX(-130%);animation:ttShine 4.2s ease-in-out infinite;animation-delay:calc(var(--i)*.45s + 1.5s);pointer-events:none}
@keyframes ttShine{0%,55%{transform:translateX(-130%)}85%,100%{transform:translateX(130%)}}
#ttc .tt-card.on{transform:translateY(-2.5vh) scale(1.06);z-index:3}
#ttc .tt-card.on .tt-cin{box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 30px 70px rgba(0,0,0,.6),0 0 70px -6px var(--c)}
#ttc .tt-cards.has-on .tt-card:not(.on){opacity:.5;filter:saturate(.45) brightness(.8);transform:rotateY(var(--ry)) translateZ(-70px) scale(.93)}
#ttc .votes{position:absolute;top:-1px;right:12px;display:flex;gap:4px;z-index:3}
#ttc .vt{font-size:9px;letter-spacing:.12em;text-transform:uppercase;padding:3px 7px 4px;border-radius:0 0 7px 7px;background:var(--c);color:#14110c;box-shadow:0 0 14px var(--c);animation:ttDrop .5s cubic-bezier(.2,1.3,.3,1)}
#ttc .vt.peer{background:#f4ecda}
@keyframes ttDrop{from{transform:translateY(-100%)}}
#ttc .tt-card.chosen{animation:ttChosen 1.9s cubic-bezier(.3,.7,.2,1) forwards;z-index:4}
@keyframes ttChosen{0%{transform:translateY(-2.5vh) scale(1.06)}22%{transform:translateY(-5vh) scale(1.16);filter:brightness(1.9) drop-shadow(0 0 40px var(--c))}100%{transform:translateY(-75vh) scale(.55);opacity:0;filter:brightness(2.4) blur(6px)}}
#ttc .tt-card.gone{animation:ttGone .9s cubic-bezier(.5,0,.8,.4) forwards}
@keyframes ttGone{to{transform:translateY(55vh) rotateX(-55deg) rotateY(var(--ry)) scale(.8);opacity:0;filter:blur(4px)}}
#ttc .tt-timer{position:absolute;right:calc(18px + var(--sar));top:calc(12px + var(--sat));width:52px;height:52px;opacity:0;transition:opacity .6s}
#ttc .tt-timer.on{opacity:1}
#ttc .tt-timer svg{width:100%;height:100%;transform:rotate(-90deg)}
#ttc .tt-timer circle{fill:none;stroke-width:2.5}
#ttc .tt-timer .bg{stroke:rgba(255,255,255,.14)} #ttc .tt-timer .fg{stroke:#ffe2aa;stroke-dasharray:138.2;stroke-dashoffset:0;stroke-linecap:round;filter:drop-shadow(0 0 4px #ffcf80)}
#ttc .tt-timer span{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--serif);font-size:18px}
#ttc .tt-timer.urgent .fg{stroke:#ff8a6a} #ttc .tt-timer.urgent span{color:#ffb39f;animation:ttPulse 1s infinite}
@keyframes ttPulse{50%{transform:scale(1.18)}}
#ttc .tt-wait{position:absolute;left:50%;top:calc(17% + var(--sat));transform:translateX(-50%);font-family:var(--serif);font-style:italic;font-size:clamp(13px,1.7vw,17px);opacity:0;transition:opacity .5s;text-shadow:0 2px 12px rgba(0,0,0,.9)}
#ttc .tt-wait.on{opacity:.9;animation:ttBreathe 2.2s ease-in-out infinite}
@keyframes ttBreathe{50%{opacity:.45}}
#ttc .tt-res{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%) scale(.96);text-align:center;width:92vw;opacity:0;transition:opacity 1s,transform 1.4s cubic-bezier(.2,.9,.2,1)}
#ttc .tt-res.on{opacity:1;transform:translate(-50%,-50%)}
#ttc .tt-res .k{font-size:clamp(10px,1.3vw,13px);letter-spacing:.5em;padding-left:.5em;text-transform:uppercase;color:rgba(255,236,205,.75)}
#ttc .tt-res .t{font-family:var(--serif);font-size:clamp(26px,5.2vw,64px);margin:6px 0;letter-spacing:.04em}
#ttc .tt-res .t span{color:#fff;text-shadow:0 0 26px var(--c),0 0 60px var(--c),0 3px 20px rgba(0,0,0,.6)}
#ttc .tt-res .t em{font-style:normal;margin:0 .4em;color:rgba(255,255,255,.6)}
#ttc .tt-res .s{font-size:clamp(11px,1.4vw,14px);letter-spacing:.08em;color:rgba(244,236,218,.85);text-shadow:0 2px 10px rgba(0,0,0,.9)}
#ttc .tt-era{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);text-align:center;width:94vw;opacity:0;transition:opacity 1.2s;overflow:hidden;padding:20px 0}
#ttc .tt-era.on{opacity:1}
#ttc .tt-era .k{font-size:clamp(10px,1.3vw,13px);letter-spacing:.6em;padding-left:.6em;text-transform:uppercase;color:#ffe2aa}
#ttc .tt-era .t{font-family:var(--serif);font-size:clamp(34px,8.5vw,104px);letter-spacing:.22em;padding-left:.22em;text-transform:uppercase;color:#fff;text-shadow:0 0 30px rgba(255,220,160,.8),0 0 90px rgba(255,190,110,.5);animation:none}
#ttc .tt-era.on .t{animation:ttEra 2.4s cubic-bezier(.16,1,.3,1) both}
@keyframes ttEra{0%{letter-spacing:.9em;filter:blur(18px);opacity:0}100%{letter-spacing:.22em;filter:blur(0);opacity:1}}
#ttc .tt-era .s{font-family:var(--serif);font-style:italic;font-size:clamp(14px,1.9vw,20px);margin-top:6px;color:rgba(255,246,230,.9);text-shadow:0 2px 14px rgba(0,0,0,.9);opacity:0;transition:opacity 1.5s 1.2s}
#ttc .tt-era.on .s{opacity:1}
#ttc .tt-era .sweep{position:absolute;inset:0;background:linear-gradient(100deg,transparent 40%,rgba(255,240,210,.35) 50%,transparent 60%);transform:translateX(-120%)}
#ttc .tt-era.on .sweep{animation:ttSweep 2.6s ease-in-out .5s}
@keyframes ttSweep{to{transform:translateX(120%)}}
#ttc .tt-clock{position:absolute;right:calc(26px + var(--sar));bottom:calc(10vh + 18px);text-align:right;opacity:0;transition:opacity .8s}
#ttc .tt-clock.on{opacity:1}
#ttc .tt-clock .k{font-size:11px;letter-spacing:.4em;text-transform:uppercase;color:rgba(255,236,205,.7)}
#ttc .tt-clock .t{font-family:var(--serif);font-size:clamp(26px,4vw,44px);font-variant-numeric:tabular-nums;text-shadow:0 0 18px rgba(255,220,170,.6)}
#ttc .tt-flash{position:absolute;inset:0;background:radial-gradient(circle,#fff 0%,rgba(255,250,240,.85) 60%,rgba(255,240,220,.6));opacity:0;pointer-events:none}
#ttc .tt-skip{position:absolute;right:calc(18px + var(--sar));bottom:calc(9vh + 12px);font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:rgba(255,255,255,.75);padding:12px;border:0;background:none;font-family:inherit;opacity:0;transition:opacity .5s;pointer-events:none}
#ttc .tt-skip.on{opacity:1;pointer-events:auto}
@media (orientation:portrait){
  #ttc .tt-cards{flex-wrap:wrap;gap:8px;bottom:calc(8px + var(--sab))}
  #ttc .tt-card{width:calc(50vw - 20px);height:min(31vh,300px);--ry:0deg}
  #ttc .tt-head{top:20%} #ttc .tt-narr{top:46%} #ttc .tt-cap{max-width:80vw}
  #ttc .tt-title{font-size:clamp(22px,8vw,60px);letter-spacing:.2em;padding-left:.2em}
}
@media (max-height:430px){ #ttc .su{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden} #ttc .tt-card{height:62vh} }
@media (prefers-reduced-motion:reduce){ #ttc .shine,#ttc .tt-cin::before{animation:none} }`;
    document.head.appendChild(st);
  }
}

// ressort critique (solution exacte : pas d'oscillation, aucune instabilité quel que soit le pas)
function spring(x, v, t, w, dt) {
  const e = Math.exp(-w * dt);
  for (const c of ['x', 'y', 'z']) {
    const d = x[c] - t[c], a = v[c] + w * d;
    x[c] = t[c] + (d + a * dt) * e;
    v[c] = (v[c] - a * w * dt) * e;
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
