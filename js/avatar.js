// WILDERNESS — le partenaire : silhouette de randonneur (veste de laine, chapeau de feutre, sac), marche/course,
// gestes visibles (abattage, ramassage, boire, nage), objet tenu, torche, nom au-dessus de la tête.
import * as THREE from 'three';
import { itemModel } from './items.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { lerp, clamp } from './noise.js';

export const COLORS = [0xa2492f, 0x2f5f8a, 0x5d7a35, 0x8a6a2f];

function limb(r0, r1, len, mat) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry((r0 + r1) / 2, len - (r0 + r1), 4, 10), mat);
  m.position.y = -len / 2; m.castShadow = true; g.add(m);
  return g;
}

export class Avatar {
  constructor(scene, name, color) {
    const jacket = new THREE.MeshStandardMaterial({ color: COLORS[color % COLORS.length], roughness: 0.95 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x3b3a33, roughness: 0.95 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc58f6f, roughness: 0.6 });
    const felt = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
    const boot = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.8 });
    const canvas = new THREE.MeshStandardMaterial({ color: 0x6b6450, roughness: 1 });
    this.root = new THREE.Group();
    const hips = new THREE.Group(); hips.position.y = 0.95; this.root.add(hips); this.hips = hips;
    const torso = new THREE.Group(); hips.add(torso); this.torso = torso;
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.36, 4, 12), jacket); chest.position.y = 0.3; chest.scale.set(1.05, 1, 0.75); chest.castShadow = true; torso.add(chest);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), canvas); pack.position.set(0, 0.34, 0.2); pack.castShadow = true; torso.add(pack);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 10), new THREE.MeshStandardMaterial({ color: 0x5a2a20, roughness: 1 })); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.6, 0.2); torso.add(roll);
    const neck = new THREE.Group(); neck.position.y = 0.62; torso.add(neck); this.neck = neck;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin); head.position.y = 0.14; head.scale.set(0.92, 1.08, 1); head.castShadow = true; neck.add(head);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 })); beard.position.set(0, 0.11, -0.02); neck.add(beard);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.015, 20), felt); brim.position.y = 0.23; neck.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, 0.12, 16), felt); crown.position.y = 0.29; neck.add(crown);
    this.arms = []; this.legs = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(0.24 * s, 0.52, 0); torso.add(sh);
      const up = limb(0.065, 0.055, 0.32, jacket); sh.add(up);
      const el = new THREE.Group(); el.position.y = -0.32; up.add(el);
      const lo = limb(0.05, 0.042, 0.28, jacket); el.add(lo);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skin); hand.position.y = -0.3; lo.add(hand);
      const grip = new THREE.Group(); grip.position.y = -0.31; lo.add(grip);
      this.arms.push({ sh, el, grip, s });
      const hp = new THREE.Group(); hp.position.set(0.1 * s, 0, 0); hips.add(hp);
      const th = limb(0.085, 0.07, 0.45, pants); hp.add(th);
      const kn = new THREE.Group(); kn.position.y = -0.45; th.add(kn);
      const sk = limb(0.065, 0.05, 0.44, pants); kn.add(sk);
      const ft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.24), boot); ft.position.set(0, -0.47, -0.05); kn.add(ft);
      this.legs.push({ hp, kn, s });
    }
    // nom flottant
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const cx = cv.getContext('2d'); cx.font = '600 30px Georgia, serif'; cx.textAlign = 'center';
    cx.shadowColor = 'rgba(0,0,0,0.8)'; cx.shadowBlur = 8; cx.fillStyle = '#f3ead8'; cx.fillText(String(name || 'Partenaire').slice(0, 18), 128, 42);
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, depthTest: false }));
    this.tag.scale.set(1.3, 0.33, 1); this.tag.position.y = 2.15; this.tag.renderOrder = 20; this.root.add(this.tag);
    this.root.traverse(o => { o.layers.mask = (1 << L_NEAR) | (1 << L_FAR); });
    scene.add(this.root); this.scene = scene;
    this.phase = 0; this.prev = null; this.speed = 0; this.held = null; this.heldId = null; this.gesture = 0; this.gT = 9; this.lastG = 0;
  }
  setHeld(id) {
    if (id === this.heldId) return;
    const g = this.arms[1].grip;
    if (this.held) g.remove(this.held);
    this.heldId = id; this.held = null;
    if (id) { const m = itemModel(id); m.rotation.set(-Math.PI / 2, 0, 0); m.traverse(o => { o.layers.mask = (1 << L_NEAR) | (1 << L_FAR); o.castShadow = true; }); g.add(m); this.held = m; }
  }
  update(dt, p, a, ground) {
    if (!p) return;
    const [x, y, z, yaw, pitch] = p;
    if (this.prev) { const d = Math.hypot(x - this.prev[0], z - this.prev[2]); this.speed = lerp(this.speed, d / Math.max(dt, 1e-3), 1 - Math.exp(-dt * 8)); }
    this.prev = p;
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
    const swim = a && a.sw, run = this.speed > 3.6;
    this.phase += dt * this.speed / (run ? 2.0 : 1.5) * Math.PI * 2 * 0.5;
    const amp = clamp(this.speed / 2.5, 0, 1.3);
    // jambes et bras opposés
    this.legs.forEach((L, i) => {
      const s = Math.sin(this.phase + i * Math.PI);
      L.hp.rotation.x = swim ? Math.sin(this.phase * 2 + i * Math.PI) * 0.3 : s * 0.55 * amp;
      L.kn.rotation.x = swim ? -0.3 : -Math.max(0, -Math.cos(this.phase + i * Math.PI)) * 0.9 * amp - 0.05;
    });
    this.hips.position.y = 0.95 + Math.abs(Math.cos(this.phase)) * 0.04 * amp - (a && a.cr ? 0.3 : 0);
    this.torso.rotation.x = swim ? -1.2 : run ? -0.18 : -0.04 * amp;
    this.torso.rotation.y = Math.sin(this.phase) * 0.08 * amp;
    this.neck.rotation.x = pitch * 0.6 + (swim ? 1.0 : 0);
    // gestes
    if (a && a.g !== undefined && a.g !== this.lastG) { this.lastG = a.g; this.gT = 0; this.gesture = a.gn || 'swing'; }
    this.gT += dt;
    this.arms.forEach((A, i) => {
      const s = Math.sin(this.phase + (i ? 0 : Math.PI));
      let sx = s * 0.5 * amp, ez = 0.25 + 0.2 * amp;
      if (swim) { sx = 1.6 + Math.sin(this.phase * 2) * 0.6; ez = 0.3; }
      if (i === 1 && this.heldId && !swim) { sx = 0.5 + s * 0.15 * amp; ez = 1.0; }
      if (this.gT < 0.9) {
        const k = this.gT / 0.9;
        if (this.gesture === 'swing' && i === 1) { sx = k < 0.4 ? lerp(0.5, 2.7, k / 0.4) : k < 0.55 ? lerp(2.7, 0.4, (k - 0.4) / 0.15) : lerp(0.4, 0.5, (k - 0.55) / 0.45); ez = 0.4; }
        if (this.gesture === 'pick') { sx = 1.1 * Math.sin(k * Math.PI); ez = 0.4; }
        if (this.gesture === 'drink') { sx = 1.4 * Math.sin(k * Math.PI); ez = 1.8 * Math.sin(k * Math.PI); }
      }
      A.sh.rotation.x = sx; A.sh.rotation.z = 0.08 * A.s; A.el.rotation.x = ez;
    });
    // assis à bord d'un engin : cuisses à l'horizontale, bras vers les commandes ; le corps suit le tangage et le roulis
    if (a && a.vh) {
      const vh = a.vh, driver = vh[1] === 0;
      this.root.rotation.set(driver ? vh[6] || 0 : 0, yaw, driver ? vh[7] || 0 : 0, 'YXZ');
      this.hips.position.y = 0.5;
      this.legs.forEach(L => { L.hp.rotation.x = 1.4; L.kn.rotation.x = -1.35; });
      this.torso.rotation.set(driver ? -0.12 : 0, 0, 0);
      this.arms.forEach(A => { A.sh.rotation.x = driver ? 1.05 : 0.35; A.sh.rotation.z = 0.12 * A.s; A.el.rotation.x = driver ? 0.55 : 1.2; });
      this.setHeld(null);
      this.tag.visible = true;
      return;
    } else this.root.rotation.set(0, yaw, 0);
    this.setHeld(a ? a.h : null);
    this.tag.visible = true;
  }
  dispose() { this.scene.remove(this.root); }
}
