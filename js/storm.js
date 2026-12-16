// WILDERNESS — orages : éclairs ramifiés (tracés par déplacement du point milieu, de la base des nuages jusqu'au sol),
// arcs internes aux nuages, flashs en plusieurs arcs en retour qui illuminent la voûte et le paysage, tonnerre qui
// arrive avec le retard du son (343 m/s) : claquement sec tout près, grondement roulant au loin.
import * as THREE from 'three';
import { U } from './shaders.js';
import { L_FAR, L_NEAR } from './terrain.js';

const MAXV = 1400;   // sommets du ruban (tronc + branches)

export class Storm {
  constructor(scene, world, audio) {
    this.world = world; this.audio = audio;
    this.next = 6; this.flash = 0; this.strokes = []; this.t = 0; this.bolt = null;
    this.dir = new THREE.Vector3(0, 0.3, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXV * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(MAXV), 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(MAXV * 3), 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uB: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute float aI; varying float vI; void main(){ vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // plasma blanc-violet saturé (au-delà de 1 : le bloom et l'exposition HDR font la lueur)
      fragmentShader: `uniform float uB; varying float vI; void main(){ gl_FragColor = vec4(vec3(5.5, 5.8, 9.0) * uB * vI, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
    this.mesh.layers.mask = (1 << L_FAR) | (1 << L_NEAR);
    scene.add(this.mesh);
    this._v = new THREE.Vector3();
  }

  // ------------------------------------------------------------------ tracé de l'éclair
  // segments : [x0,y0,z0, x1,y1,z1, intensité] ; le tronc se subdivise et se ramifie
  trace(top, bot, rnd) {
    const segs = [];
    const split = (a, b, off, inten, depth, branch) => {
      if (depth === 0) { segs.push([a, b, inten]); return; }
      const m = a.clone().add(b).multiplyScalar(0.5);
      const len = a.distanceTo(b);
      m.x += (rnd() - 0.5) * off * len; m.z += (rnd() - 0.5) * off * len; m.y += (rnd() - 0.5) * off * len * 0.25;
      split(a, m, off, inten, depth - 1, branch);
      split(m, b, off, inten, depth - 1, branch);
      // ramification : part vers le bas en s'éloignant, plus faible
      if (branch && depth >= 3 && rnd() < 0.32) {
        const d = b.clone().sub(m); d.x += (rnd() - 0.5) * len * 1.2; d.z += (rnd() - 0.5) * len * 1.2; d.y *= 0.4 + rnd() * 0.5;
        split(m, m.clone().add(d.multiplyScalar(0.6 + rnd() * 0.5)), off * 1.1, inten * 0.45, depth - 2, depth > 4);
      }
    };
    split(top, bot, 0.42, 1, 8, true);
    return segs;
  }
  // ruban tourné vers la caméra (largeur au moins ~1,5 pixel quelle que soit la distance)
  build(segs, cam) {
    const g = this.mesh.geometry, P = g.attributes.position.array, I = g.attributes.aI.array, X = g.index.array;
    let v = 0, k = 0;
    const dir = new THREE.Vector3(), side = new THREE.Vector3(), toC = new THREE.Vector3();
    for (const [a, b, inten] of segs) {
      if (v + 4 > MAXV) break;
      dir.subVectors(b, a); toC.subVectors(cam, a);
      side.crossVectors(dir, toC).normalize();
      const w = Math.max(1.2, toC.length() * 0.0016) * (0.5 + inten * 0.8);
      for (const [p, s] of [[a, -1], [a, 1], [b, -1], [b, 1]]) {
        P[v * 3] = p.x + side.x * w * s; P[v * 3 + 1] = p.y + side.y * w * s; P[v * 3 + 2] = p.z + side.z * w * s;
        I[v] = inten; v++;
      }
      X[k++] = v - 4; X[k++] = v - 2; X[k++] = v - 3; X[k++] = v - 3; X[k++] = v - 2; X[k++] = v - 1;
    }
    g.setDrawRange(0, k);
    g.attributes.position.needsUpdate = true; g.attributes.aI.needsUpdate = true; g.index.needsUpdate = true;
  }

  strike(camPos, cloudBase, intensity) {
    const rnd = Math.random;
    const a = rnd() * Math.PI * 2, d = 700 + Math.pow(rnd(), 0.7) * 6500;
    const x = camPos.x + Math.cos(a) * d, z = camPos.z + Math.sin(a) * d;
    const ground = this.world.height(x, z);
    const intra = rnd() < 0.38;   // éclair intranuageux : on ne voit que la lueur
    const base = Math.max(cloudBase, ground + 600);
    this.dir.set(x - camPos.x, base - camPos.y, z - camPos.z).normalize();
    if (!intra) {
      const top = new THREE.Vector3(x + (rnd() - 0.5) * 400, base + 150, z + (rnd() - 0.5) * 400);
      const bot = new THREE.Vector3(x, ground, z);
      this.build(this.trace(top, bot, rnd), camPos);
      this.mesh.visible = true;
    }
    // arcs en retour : 2 à 5 impulsions dans la demi-seconde
    const n = 2 + Math.floor(rnd() * 4);
    let t = 0; this.strokes = [];
    for (let i = 0; i < n; i++) { this.strokes.push({ t, k: (i === 0 ? 1 : 0.5 + rnd() * 0.5) * intensity * (intra ? 0.55 : 1) }); t += 0.04 + rnd() * 0.13; }
    this.t = 0; this.dist = d; this.intra = intra;
    // tonnerre : retard du son, claquement si proche
    if (this.audio && this.audio.on && this.audio.thunder) {
      const pan = Math.sin(a - this.yaw);
      const ty = Math.max(cloudBase, ground + 600) * 0.6 + ground * 0.4;
      setTimeout(() => this.audio.at(x, ty, z, () => this.audio.thunder(d, pan, intensity)), (d / 343) * 1000);
    }
  }

  update(dt, w, camPos, cam, cloudBase) {
    // force de l'orage : très forte pluie sous un ciel noir
    const k = smooth(0.62, 0.9, w.dark || 0) * smooth(0.55, 0.95, w.rain || 0);
    this.yaw = cam ? Math.atan2(-cam.matrixWorld.elements[8], -cam.matrixWorld.elements[10]) : 0;
    this.next -= dt;
    if (k > 0.05 && this.next <= 0) {
      this.strike(camPos, cloudBase, 0.7 + 0.3 * k);
      this.next = (5 + Math.random() * 20) / (0.4 + k);
    } else if (k <= 0.05) this.next = Math.max(this.next, 3);
    // profil lumineux : chaque impulsion monte en 5 ms et décroît en ~70 ms ; lueur résiduelle
    this.t += dt;
    let f = 0;
    for (const s of this.strokes) { const u = this.t - s.t; if (u >= 0) f += s.k * Math.exp(-u / 0.07); }
    this.flash = f;
    const near = 1 / (1 + (this.dist || 5000) / 2500);
    U.uFlash.value = f * (0.35 + 0.65 * near);
    U.uFlashDir.value.copy(this.dir);
    this.mat.uniforms.uB.value = Math.min(1.5, f);
    if (this.mesh.visible && f < 0.02 && this.t > 0.3) this.mesh.visible = false;
    return f;
  }
}
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
