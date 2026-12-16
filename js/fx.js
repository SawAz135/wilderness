// WILDERNESS — particules d'effets : copeaux, poussière, feuilles qui tombent, éclaboussures, braises.
// Un seul appel de rendu ; chaque particule a sa forme, sa couleur, sa gravité, sa traînée d'air et sa rotation.
import * as THREE from 'three';
import { L_NEAR } from './terrain.js';
import { U } from './shaders.js';

const N = 900;
export class FX {
  constructor(scene) {
    this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3);
    this.col = new Float32Array(N * 4); this.size = new Float32Array(N); this.kind = new Float32Array(N); this.rot = new Float32Array(N);
    this.life = new Float32Array(N); this.max = new Float32Array(N); this.drag = new Float32Array(N); this.grav = new Float32Array(N); this.grow = new Float32Array(N);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aS = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aK = new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage);
    this.aR = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('aCol', this.aC); g.setAttribute('aSize', this.aS); g.setAttribute('aKind', this.aK); g.setAttribute('aRot', this.aR);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAmbient: U.uAmbient, uSunColor: U.uSunColor, uSunDir: U.uSunDir, uPx: U.uPx },
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aCol; attribute float aSize, aKind, aRot; uniform float uPx; varying vec4 vC; varying float vK, vR;
        void main(){ vC = aCol; vK = aKind; vR = aRot; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPx / max(-mv.z, 0.05); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uAmbient, uSunColor, uSunDir; varying vec4 vC; varying float vK, vR;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float cs = cos(vR), sn = sin(vR); c = vec2(c.x*cs - c.y*sn, c.x*sn + c.y*cs);
          float a;
          if (vK < 0.5) a = smoothstep(0.5, 0.0, length(c)) * 0.9;                          // poussière, vapeur
          else if (vK < 1.5) a = step(abs(c.x), 0.42) * step(abs(c.y), 0.16);               // copeau
          else if (vK < 2.5) a = step(length(c * vec2(1.0, 2.2)), 0.45);                    // feuille
          else if (vK < 3.5) a = smoothstep(0.5, 0.15, length(c));                          // goutte
          else a = smoothstep(0.5, 0.0, length(c));                                         // braise (additive simulée)
          if (a < 0.02) discard;
          vec3 light = vK > 3.5 ? vec3(1.0) : uAmbient * 0.8 + uSunColor * max(uSunDir.y, 0.0) * 0.7 + 0.05;
          gl_FragColor = vec4(vC.rgb * light, vC.a * a);
          #include <colorspace_fragment>
        }`,
    });
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false; this.pts.layers.set(L_NEAR); this.pts.renderOrder = 9;
    scene.add(this.pts);
    for (let i = 0; i < N; i++) this.life[i] = 0;
  }
  emit(x, y, z, vx, vy, vz, o) {
    const i = this.next; this.next = (this.next + 1) % N;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.col.set(o.c, i * 4); this.size[i] = o.s; this.kind[i] = o.k; this.rot[i] = Math.random() * 6.28;
    this.life[i] = this.max[i] = o.l; this.drag[i] = o.d || 0.5; this.grav[i] = o.g === undefined ? 9.8 : o.g; this.grow[i] = o.gr || 0;
  }
  // ------------------------------------------------------------------ recettes d'effets
  chips(x, y, z, dx, dz, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, sp = 2 + Math.random() * 4;
      const t = 0.75 + Math.random() * 0.3;
      this.emit(x, y, z, -dx * sp * 0.8 + Math.cos(a) * 1.5, 1.5 + Math.random() * 3.5, -dz * sp * 0.8 + Math.sin(a) * 1.5,
        { c: [0.85 * t, 0.66 * t, 0.42 * t, 1], s: 0.035 + Math.random() * 0.04, k: 1, l: 1.6 + Math.random(), d: 0.4 });
    }
    this.dust(x, y, z, 3, 0.25, [0.7, 0.62, 0.5]);
  }
  dust(x, y, z, n = 10, s = 0.6, c = [0.62, 0.58, 0.5], spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = Math.random() * spread;
      this.emit(x + Math.cos(a) * r, y + Math.random() * 0.3, z + Math.sin(a) * r, Math.cos(a) * 1.2, 0.4 + Math.random() * 0.8, Math.sin(a) * 1.2,
        { c: [...c, 0.35], s: s * (0.6 + Math.random() * 0.8), k: 0, l: 1.5 + Math.random() * 1.5, d: 2.2, g: -0.15, gr: s * 0.9 });
    }
  }
  leaves(x, y, z, n = 30, r = 3, autumn = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, d = Math.random() * r;
      const col = autumn > Math.random() ? [0.9, 0.45 + Math.random() * 0.3, 0.1, 1] : [0.25 + Math.random() * 0.1, 0.4 + Math.random() * 0.15, 0.12, 1];
      this.emit(x + Math.cos(a) * d, y + Math.random() * r * 0.6, z + Math.sin(a) * d, Math.cos(a) * 1.5, 1 + Math.random() * 2, Math.sin(a) * 1.5,
        { c: col, s: 0.06 + Math.random() * 0.05, k: 2, l: 4 + Math.random() * 3, d: 3.2, g: 1.8 });
    }
  }
  splash(x, y, z, n = 24, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, sp = (0.5 + Math.random() * 2) * power;
      this.emit(x, y, z, Math.cos(a) * sp, (2 + Math.random() * 3) * power, Math.sin(a) * sp, { c: [0.8, 0.88, 0.95, 0.7], s: 0.025 + Math.random() * 0.03, k: 3, l: 0.9 + Math.random() * 0.5, d: 0.3 });
    }
    this.dust(x, y, z, 4, 0.4, [0.85, 0.9, 0.95], 0.4);
  }
  embers(x, y, z, n = 20) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, sp = Math.random() * 1.2;
      this.emit(x, y, z, Math.cos(a) * sp, 1 + Math.random() * 2.5, Math.sin(a) * sp, { c: [1.6, 0.6, 0.15, 1], s: 0.02 + Math.random() * 0.02, k: 4, l: 0.8 + Math.random() * 1.2, d: 0.8, g: -0.6 });
    }
  }
  update(dt, wind) {
    const wx = wind ? wind.x : 0, wz = wind ? wind.z : 0;
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { if (this.col[i * 4 + 3] !== 0) { this.col[i * 4 + 3] = 0; any = true; } continue; }
      any = true;
      this.life[i] -= dt;
      const k = i * 3, d = Math.exp(-this.drag[i] * dt);
      this.v[k] = (this.v[k] - wx) * d + wx; this.v[k + 2] = (this.v[k + 2] - wz) * d + wz; this.v[k + 1] = this.v[k + 1] * d - this.grav[i] * dt;
      if (this.kind[i] === 2) { this.v[k] += Math.sin(this.life[i] * 5 + i) * dt * 2; this.v[k + 2] += Math.cos(this.life[i] * 4 + i) * dt * 2; }
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      this.rot[i] += dt * (this.kind[i] === 1 ? 12 : this.kind[i] === 2 ? 3 : 0.3);
      this.size[i] += this.grow[i] * dt;
      const f = this.life[i] / this.max[i];
      const a0 = this.kind[i] === 0 ? 0.35 : this.kind[i] === 3 ? 0.7 : 1;
      this.col[i * 4 + 3] = a0 * Math.min(1, f * 3) * (this.life[i] > 0 ? 1 : 0);
    }
    if (any) { this.aP.needsUpdate = this.aC.needsUpdate = this.aS.needsUpdate = this.aR.needsUpdate = this.aK.needsUpdate = true; }
  }
}
