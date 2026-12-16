// WILDERNESS — prédateurs : meutes de loups (la nuit, surtout l'hiver) qui rôdent, encerclent, testent et mordent
// quand on tourne le dos ou qu'on saigne ; ours brun (hors hibernation) attiré par l'odeur de la viande,
// qui se dresse, fait une charge d'intimidation, et ne charge vraiment que si on le blesse ou qu'on fuit en courant.
// Le feu et la torche tiennent les deux à distance ; crier et faire face les fait reculer.
import * as THREE from 'three';
import { U } from './shaders.js';
import { L_NEAR } from './terrain.js';
import { clamp, lerp, smooth, mulberry32 } from './noise.js';
import { segSeg } from './fauna.js';
import { seasonOf, DAY } from './sky.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ------------------------------------------------------------------ modèles
function furTex(base, dark, n) {
  // pelage : mèches et dégradé dos sombre / ventre clair, peint dans un canvas puis répété
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, dark); gr.addColorStop(0.55, base); gr.addColorStop(1, base);
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const R = mulberry32(n);
  for (let i = 0; i < 900; i++) {
    const px = R() * 128, py = R() * 128, l = 3 + R() * 7, a = Math.PI / 2 + (R() - 0.5) * 0.6;
    x.strokeStyle = `rgba(${R() < 0.5 ? '255,250,240' : '20,14,10'},${0.05 + R() * 0.1})`; x.lineWidth = 0.6 + R();
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function wolfModel(M) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const S = (r, m, sx, sy, sz, x, y, z, p = body) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); p.add(o); return o; };
  S(0.3, M.wolf, 0.82, 0.95, 1.45, 0, 0.72, -0.02);            // tronc
  S(0.27, M.wolf, 0.95, 1.12, 1.0, 0, 0.74, -0.3);             // poitrail profond
  S(0.22, M.wolf, 0.95, 0.95, 1.1, 0, 0.72, 0.3);              // croupe
  S(0.2, M.wolfDark, 0.9, 0.45, 1.6, 0, 0.92, -0.05);          // selle sombre sur le dos
  S(0.2, M.wolfBelly, 0.85, 0.5, 1.5, 0, 0.58, -0.05);         // ventre clair
  const ruff = S(0.22, M.wolf, 1.1, 1.15, 0.8, 0, 0.82, -0.42); // collerette de poils
  ruff.rotation.x = 0.3;
  // cou et tête
  const neck = new THREE.Group(); neck.position.set(0, 0.86, -0.5); body.add(neck);
  const nm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.32, 10), M.wolf); nm.rotation.x = -0.9; nm.position.set(0, 0.04, -0.1); neck.add(nm);
  const head = new THREE.Group(); head.position.set(0, 0.1, -0.24); neck.add(head);
  S(0.12, M.wolf, 1.0, 0.9, 1.1, 0, 0, 0, head);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.075, 0.22, 10), M.wolfBelly); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -0.035, -0.16); head.add(snout);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.06, -0.06); head.add(jaw);
  const jm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.17, 8), M.wolfBelly); jm.rotation.x = -Math.PI / 2; jm.position.set(0, -0.01, -0.09); jaw.add(jm);
  const teeth = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.05, 0.15, 8, 1, true), M.teeth); teeth.rotation.x = -Math.PI / 2; teeth.position.set(0, -0.055, -0.17); teeth.scale.set(1, 1, 0.3); head.add(teeth);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), M.dark); nose.position.set(0, -0.02, -0.28); head.add(nose);
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), M.wolfEye); e.position.set(0.055 * s, 0.03, -0.1); head.add(e); eyes.push(e);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 6), M.wolfDark); ear.position.set(0.065 * s, 0.13, 0.02); ear.rotation.set(-0.15, 0, -0.25 * s); ear.scale.set(1, 1, 0.5); head.add(ear);
    head.userData['ear' + s] = ear;
  }
  // queue touffue en deux segments
  const tail = new THREE.Group(); tail.position.set(0, 0.84, 0.48); body.add(tail);
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.26, 8), M.wolf); t1.position.y = -0.13; tail.add(t1);
  const tail2 = new THREE.Group(); tail2.position.y = -0.24; tail.add(tail2);
  const t2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), M.wolfDark); t2.scale.set(0.9, 2.1, 0.9); t2.position.y = -0.13; tail2.add(t2);
  tail.rotation.x = 0.5;
  // pattes fines, coudes et jarrets
  const legs = [];
  for (const [x, z, front] of [[-0.11, -0.34, 1], [0.11, -0.34, 1], [-0.11, 0.33, 0], [0.11, 0.33, 0]]) {
    const hip = new THREE.Group(); hip.position.set(x, 0.66, z); body.add(hip);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(front ? 0.055 : 0.075, 0.04, 0.32, 8), M.wolf); up.position.y = -0.16; hip.add(up);
    const knee = new THREE.Group(); knee.position.y = -0.31; hip.add(knee);
    const low = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.3, 6), M.wolfBelly); low.position.y = -0.15; knee.add(low);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M.wolfDark); paw.scale.set(1, 0.6, 1.4); paw.position.set(0, -0.31, -0.02); knee.add(paw);
    legs.push({ hip, knee, front });
  }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, neck, head, jaw, legs, tail, tail2, eyes };
}

function bearModel(M) {
  const root = new THREE.Group();
  // le corps pivote aux hanches : se dresser = basculer le corps vers l'arrière
  const body = new THREE.Group(); body.position.set(0, 0.82, 0.5); root.add(body);
  const S = (r, m, sx, sy, sz, x, y, z, p = body) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); p.add(o); return o; };
  S(0.5, M.bear, 1.15, 1.05, 1.55, 0, 0.2, -0.55);         // masse du tronc
  S(0.45, M.bear, 1.15, 1.05, 1.0, 0, 0.12, -0.05);        // arrière-train
  S(0.36, M.bearDark, 1.2, 0.9, 1.1, 0, 0.55, -0.85);      // bosse des épaules
  S(0.4, M.bear, 1.1, 1.1, 1.0, 0, 0.18, -1.0);            // avant-train
  const neck = new THREE.Group(); neck.position.set(0, 0.32, -1.25); body.add(neck);
  S(0.27, M.bear, 1.05, 1.0, 1.2, 0, 0, -0.08, neck);
  const head = new THREE.Group(); head.position.set(0, 0.02, -0.33); neck.add(head);
  S(0.22, M.bear, 1.05, 0.95, 1.0, 0, 0, 0, head);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.2, 10), M.bearMuzzle); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -0.06, -0.2); head.add(snout);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.12, -0.08); head.add(jaw);
  const jm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.16, 8), M.bearMuzzle); jm.rotation.x = -Math.PI / 2; jm.position.set(0, -0.02, -0.12); jaw.add(jm);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.dark); nose.scale.set(1.2, 0.8, 0.8); nose.position.set(0, -0.03, -0.31); head.add(nose);
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), M.wolfEye); e.position.set(0.1 * s, 0.05, -0.15); head.add(e); eyes.push(e);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), M.bearDark); ear.scale.set(1, 1, 0.5); ear.position.set(0.15 * s, 0.17, 0.02); head.add(ear);
  }
  const legs = [];
  // pattes avant sur le corps (elles se lèvent avec lui), pattes arrière sur la racine
  for (const [x, z, front] of [[-0.3, -1.0, 1], [0.3, -1.0, 1], [-0.3, 0.55, 0], [0.3, 0.55, 0]]) {
    const hip = new THREE.Group();
    if (front) { hip.position.set(x, 0.05, z + 0.5 - 0.5); body.add(hip); hip.position.z = -1.0; }
    else { hip.position.set(x, 0.82, 0.5); root.add(hip); }
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.48, 10), M.bear); up.position.y = -0.22; hip.add(up);
    const knee = new THREE.Group(); knee.position.y = -0.45; hip.add(knee);
    const low = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.36, 8), M.bearDark); low.position.y = -0.16; knee.add(low);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6), M.bearDark); paw.scale.set(1, 0.55, 1.35); paw.position.set(0, -0.36, -0.05); knee.add(paw);
    if (front) for (let c = -1; c <= 1; c++) { const cl = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.08, 4), M.teeth); cl.rotation.x = -Math.PI / 2 - 0.4; cl.position.set(c * 0.05, -0.38, -0.21); knee.add(cl); }
    legs.push({ hip, knee, front });
  }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, neck, head, jaw, legs, eyes };
}

// ------------------------------------------------------------------ simulation
export class Predators {
  constructor(game) {
    const g = this.g = game;
    this.F = g.fauna; this.F.preds = this; this.list = []; this.packs = [];
    this.R = mulberry32(g.world.seed + 77);
    const fw = furTex('#7d7468', '#4a4239', 3), fb = furTex('#5c3d26', '#3a2617', 4);
    this.M = {
      wolf: new THREE.MeshStandardMaterial({ map: fw, color: 0xffffff, roughness: 0.97 }),
      wolfDark: new THREE.MeshStandardMaterial({ color: 0x3d3731, roughness: 0.97 }),
      wolfBelly: new THREE.MeshStandardMaterial({ color: 0xb9ad99, roughness: 1 }),
      // tapetum lucidum : les yeux renvoient la lumière la nuit (émission dosée selon l'obscurité)
      wolfEye: new THREE.MeshStandardMaterial({ color: 0x1a1408, emissive: 0xffc860, emissiveIntensity: 0, roughness: 0.2 }),
      teeth: new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.4 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.45 }),
      bear: new THREE.MeshStandardMaterial({ map: fb, color: 0xffffff, roughness: 0.98 }),
      bearDark: new THREE.MeshStandardMaterial({ color: 0x2e1f14, roughness: 0.98 }),
      bearMuzzle: new THREE.MeshStandardMaterial({ color: 0x8a6a4c, roughness: 0.95 }),
    };
    this.spawnT = 4; this.howlT = 20; this.bearT = 60;
    this.scareT = 0;      // le joueur a crié en faisant face : la meute recule
    this.biteCD = 0;
    // hooks dans la faune : l'épieu et les coups touchent aussi les prédateurs
    this.F.predHit = (a, b, bt) => this.hitTest(a, b, bt);
    this.F.predWound = (h, p) => this.wound(h, p);
  }
  // ------------------------------------------------------------------ apparition
  winter() { return seasonOf(this.g.time) === 3; }
  // l'ours dort tout l'hiver et ne sort qu'au quatrième jour du printemps
  hibernating() { const s = seasonOf(this.g.time); return s === 3 || (s === 0 && Math.floor(this.g.time / DAY) % 12 < 3); }
  spawnPack(px, pz, n) {
    const F = this.F;
    for (let k = 0; k < 10; k++) {
      const a = this.R() * TAU, d = 150 + this.R() * 70, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (!F.suitable(x, z, 'deer')) continue;
      const pack = { members: [], mood: 'roam', courage: 0, phase: this.R() * TAU, radius: 30, leaveT: 0, lost: 0 };
      for (let i = 0; i < n; i++) {
        const M = wolfModel(this.M);
        const s = 0.92 + this.R() * 0.16; M.root.scale.setScalar(s);
        M.root.traverse(o => o.layers.set(L_NEAR)); this.g.scene.add(M.root);
        const W = { kind: 'wolf', M, pack, x: x + (this.R() - 0.5) * 8, z: z + (this.R() - 0.5) * 8, yaw: this.R() * TAU, speed: 0, gait: this.R(), hp: 2, state: 'roam', t: 0, slot: i / n, lunge: 0, snarl: 0, y: 0 };
        pack.members.push(W); this.list.push(W);
      }
      this.packs.push(pack);
      return pack;
    }
    return null;
  }
  spawnBear(px, pz, tx, tz) {
    const F = this.F;
    for (let k = 0; k < 10; k++) {
      const a = this.R() * TAU, d = 160 + this.R() * 80, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (!F.suitable(x, z, 'deer')) continue;
      const M = bearModel(this.M); M.root.traverse(o => o.layers.set(L_NEAR)); this.g.scene.add(M.root);
      const B = { kind: 'bear', M, x, z, yaw: this.R() * TAU, speed: 0, gait: 0, hp: 5, state: 'wander', t: 5, rear: 0, target: tx !== undefined ? { x: tx, z: tz } : null, bluffs: 0, y: 0, angry: 0 };
      this.list.push(B); return B;
    }
    return null;
  }
  // odeur de viande : crue dans le sac, posée au sol, ou séchant sur une claie
  meatScent() {
    const g = this.g, P = g.player.pos;
    let best = null, bd = 1e9;
    const raw = g.inv.count('viande') + g.inv.count('poisson') + g.inv.count('lievre');
    if (raw > 0) { best = { x: P.x, z: P.z, onPlayer: true, k: Math.min(1, raw / 6) }; bd = 0; }
    if (g.drops) for (const d of g.drops.values()) {
      if (!d.items.some(i => ['viande', 'viandeG', 'poisson', 'lievre', 'viandeS'].includes(i.id))) continue;
      const dd = Math.hypot(d.x - P.x, d.z - P.z); if (dd < 260 && dd < bd) { bd = dd; best = { x: d.x, z: d.z, drop: d, k: 1 }; }
    }
    if (g.racks) for (const r of g.racks()) { const dd = Math.hypot(r.x - P.x, r.z - P.z); if (r.meat > 0 && dd < 260 && dd < bd) { bd = dd; best = { x: r.x, z: r.z, rack: r, k: 1 }; } }
    if (g.lastKillAt && g.time - g.lastKillAt < 6 * 3600) { const dd = Math.hypot(g.lastKillX - P.x, g.lastKillZ - P.z); if (dd < bd) best = { x: g.lastKillX, z: g.lastKillZ, k: 0.6 }; }
    return best;
  }
  // feu ou torche autour d'un point : rayon que les bêtes n'osent pas franchir
  fireGuard(x, z) {
    const g = this.g;
    let r = 0, cx = 0, cz = 0;
    for (const F of g.fires.list.values()) if (F.lit && F.pow > 0.3) { const d = Math.hypot(F.x - x, F.z - z); if (d < 40) { const rr = 7 + F.pow * 6; if (rr - d > r) { r = rr - d; cx = F.x; cz = F.z; } } }
    return r > 0 ? { r, x: cx, z: cz } : null;
  }
  torch() { const g = this.g; return g.held === 'torche' && g.torchLit; }
  // ------------------------------------------------------------------ mise à jour
  update(dt, env) {
    const g = this.g, P = g.player, F = this.F;
    const px = P.pos.x, pz = P.pos.z;
    this.scareT = Math.max(0, this.scareT - dt); this.biteCD = Math.max(0, this.biteCD - dt);
    // yeux qui brillent dans le noir
    this.M.wolfEye.emissiveIntensity = env.night * 2.4;
    this.spawnT -= dt;
    if (this.spawnT < 0) {
      this.spawnT = 6;
      for (let i = this.list.length - 1; i >= 0; i--) { const A = this.list[i]; if (Math.hypot(A.x - px, A.z - pz) > (A.dead ? 1200 : 420)) this.remove(A); }
      const wolves = this.list.filter(A => A.kind === 'wolf' && !A.dead).length;
      const bears = this.list.filter(A => A.kind === 'bear' && !A.dead).length;
      const winter = this.winter();
      // meutes : la nuit, bien plus souvent l'hiver ou quand une carcasse saigne non loin
      const scent = this.meatScent();
      const pWolf = env.night > 0.6 ? (winter ? 0.08 : 0.025) + (scent ? 0.04 : 0) + (g.body.bleed > 0.05 ? 0.05 : 0) : 0;
      if (!wolves && !env.sheltered && this.R() < pWolf * (g.forcePred ? 100 : 1)) {
        const pk = this.spawnPack(px, pz, 3 + Math.floor(this.R() * 3));
        if (pk) { this.howlT = 0.5; g.onPredator && g.onPredator('pack'); }
      }
      // ours : rare, jamais en hibernation, surtout attiré par la viande
      if (!bears && !this.hibernating()) {
        const pb = (scent ? 0.035 * scent.k : 0.004) * (env.night > 0.5 ? 0.6 : 1);
        if (this.R() < pb * (g.forcePred ? 100 : 1)) { const B = this.spawnBear(px, pz, scent && scent.x, scent && scent.z); if (B) g.onPredator && g.onPredator('bear'); }
      }
    }
    // hurlements de la meute
    const pack = this.packs.find(p => p.members.some(m => !m.dead));
    this.howlT -= dt;
    if (pack && this.howlT < 0 && pack.mood !== 'attack') {
      this.howlT = 25 + this.R() * 40;
      // la meute hurle d'où elle est : un loup lance, un second répond un peu plus loin
      const live = pack.members.filter(m => !m.dead), L0 = live[0], L1 = live[1] || L0;
      this.snd(L0, () => g.audio.wolf()); if (this.R() < 0.6) setTimeout(() => this.snd(L1, () => g.audio.wolf()), 900 + this.R() * 1500);
    }
    if (!pack && env.night > 0.7 && this.howlT < 0) { this.howlT = 90 + this.R() * 120; if (this.R() < 0.4) { const a = this.R() * TAU, d = 900 + this.R() * 1500, P = g.player.pos; this.snd({ x: P.x + Math.cos(a) * d, z: P.z + Math.sin(a) * d, y: P.y + 60 }, () => g.audio.wolf()); } }
    // meutes
    for (const pk of this.packs) this.updPack(pk, dt, env);
    this.packs = this.packs.filter(pk => pk.members.some(m => !m.dead && this.list.includes(m)));
    for (const A of this.list) {
      if (A.dead) { F.updDead(A, dt); continue; }
      if (A.kind === 'wolf') this.updWolf(A, dt, env); else this.updBear(A, dt, env);
    }
  }
  updPack(pk, dt, env) {
    const g = this.g, P = g.player, live = pk.members.filter(m => !m.dead);
    if (!live.length) return;
    let cx = 0, cz = 0; for (const m of live) { cx += m.x; cz += m.z; } cx /= live.length; cz /= live.length;
    const d = Math.hypot(cx - P.pos.x, cz - P.pos.z);
    // courage : la faim de la meute contre ce qui l'effraie
    const partner = [...g.net.peers.values()].some(pe => pe.pres && pe.pres.p && Math.hypot(pe.pres.p[0] - P.pos.x, pe.pres.p[2] - P.pos.z) < 15);
    const guard = this.fireGuard(P.pos.x, P.pos.z);
    let c = 0.15 + env.night * 0.2 + (this.winter() ? 0.2 : 0) + (g.body.bleed > 0.05 ? 0.3 : 0) + (g.body.health < 45 ? 0.2 : 0)
      + (this.meatScent() && this.meatScent().onPlayer ? 0.15 : 0) + (live.length >= 4 ? 0.1 : 0)
      - (guard ? 1 : 0) - (this.torch() ? 0.7 : 0) - (partner ? 0.3 : 0) - (this.scareT > 0 ? 0.6 : 0) - pk.lost * 0.4 - (g.sleep && g.sleep.bed && g.build.sheltered(P.pos.x, P.pos.y + 1, P.pos.z) ? 0.6 : 0);
    pk.courage = lerp(pk.courage, c, 1 - Math.exp(-dt * 0.8));
    // le jour revenu, ou après deux pertes, la meute s'en va
    if (env.night < 0.25 || pk.lost >= 2) pk.mood = 'leave';
    else if (pk.mood === 'roam' && d < 55) pk.mood = 'stalk';
    else if (pk.mood === 'stalk' && pk.courage < -0.2) pk.mood = 'hold';
    else if (pk.mood === 'hold' && pk.courage > 0.1) pk.mood = 'stalk';
    if (pk.mood === 'stalk') {
      // le cercle se resserre quand le courage monte, s'élargit quand on crie ou qu'un feu brûle
      const target = guard ? 14 + guard.r : this.torch() ? 13 : lerp(26, 9, clamp(pk.courage, 0, 1));
      pk.radius = lerp(pk.radius, target, 1 - Math.exp(-dt * 0.25));
      pk.phase += dt * 0.09;
    } else if (pk.mood === 'hold') { pk.radius = lerp(pk.radius, 32, 1 - Math.exp(-dt * 0.5)); pk.phase += dt * 0.05; }
    pk.cx = cx; pk.cz = cz;
  }
  updWolf(W, dt, env) {
    const g = this.g, P = g.player, pk = W.pack, w = g.world;
    const px = P.pos.x, pz = P.pos.z;
    const dx = px - W.x, dz = pz - W.z, dist = Math.hypot(dx, dz);
    let tx = W.x, tz = W.z, spd = 0;
    W.snarl = Math.max(0, W.snarl - dt);
    W.t -= dt;
    if (W.state === 'lunge') {
      // course droite sur le joueur, mâchoire ouverte
      tx = px; tz = pz; spd = 11.5;
      W.snarl = 1;
      if (dist < 1.35) {
        W.state = 'retreat'; W.t = 3 + this.R() * 2; this.biteCD = 7 + this.R() * 6;
        // morsure, sauf si un coup d'épieu bien placé vient de l'arrêter
        g.hurt(10 + this.R() * 8, 0.22 + this.R() * 0.18, W, 'wolf');
      } else if (W.t < 0 || (this.torch() && dist < 4) || this.scareT > 0) { W.state = 'retreat'; W.t = 3; }
    } else if (W.state === 'retreat') {
      tx = W.x - dx; tz = W.z - dz; spd = 8;
      if (W.t < 0 || dist > 22) W.state = 'circle';
    } else if (pk.mood === 'leave') {
      tx = W.x - dx; tz = W.z - dz; spd = 6.5; W.state = 'leave';
      if (dist > 260) { this.remove(W); return; }
    } else if (pk.mood === 'roam') {
      // approche au trot, en file, depuis l'aval du vent si possible
      tx = px + Math.sin(W.slot * TAU) * 20; tz = pz + Math.cos(W.slot * TAU) * 20; spd = 3.6; W.state = 'roam';
    } else {
      W.state = 'circle';
      const a = pk.phase + W.slot * TAU + Math.sin(U.uTime.value * 0.3 + W.slot * 7) * 0.2;
      const R0 = pk.radius + Math.sin(U.uTime.value * 0.5 + W.slot * 11) * 2.5;
      let cx = px, cz = pz;
      const guard = this.fireGuard(px, pz);
      if (guard) { cx = guard.x; cz = guard.z; }
      tx = cx + Math.cos(a) * R0; tz = cz + Math.sin(a) * R0;
      const dd = Math.hypot(tx - W.x, tz - W.z);
      spd = dd > 6 ? 4.5 : dd > 1.5 ? 1.8 : 0;
      // attaque : un seul loup à la fois, de préférence dans le dos du joueur
      if (pk.mood === 'stalk' && this.biteCD <= 0 && dist < 16 && !guard && !this.torch() && !g.dead && !g.sleep) {
        const look = P.dir(new THREE.Vector3()), behind = -(look.x * -dx + look.z * -dz) / Math.max(dist, 0.1) > 0.2;
        const k = pk.courage + (behind ? 0.35 : 0) + (g.body.stamina < 20 ? 0.15 : 0);
        if (k > 0.72 && this.R() < dt * 0.9) { W.state = 'lunge'; W.t = 2.5; this.biteCD = 99; this.snd(W, () => g.audio.snarl(this.pan(W))); }
      }
      // grondement quand on s'approche trop
      if (dist < 7 && W.snarl <= 0 && this.R() < dt * 0.6) { W.snarl = 1.5; this.snd(W, () => g.audio.growl(this.pan(W), 0.7)); }
      // à l'arrêt, il ne quitte pas la proie des yeux
      if (spd === 0) W.yaw += angDiff(W.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-dt * 2.5));
    }
    this.move(W, tx, tz, spd, dt, W.state === 'lunge' ? 7 : 4);
    this.animWolf(W, dt);
  }
  updBear(B, dt, env) {
    const g = this.g, P = g.player;
    const px = P.pos.x, pz = P.pos.z, dx = px - B.x, dz = pz - B.z, dist = Math.hypot(dx, dz);
    let tx = B.x, tz = B.z, spd = 0, rear = 0;
    B.t -= dt; B.angry = Math.max(0, B.angry - dt * 0.02);
    const guard = this.fireGuard(B.x, B.z), torch = this.torch() && dist < 14;
    const facing = (() => { const l = P.dir(new THREE.Vector3()); return (l.x * -dx + l.z * -dz) / Math.max(dist, 0.1); })();
    if ((guard && B.state !== 'charge') || (torch && B.state !== 'charge')) { B.state = 'leave'; B.t = 30; }
    switch (B.state) {
      case 'wander': {
        if (B.t < 0) { B.t = 6 + this.R() * 8; B.wy = B.yaw + (this.R() - 0.5) * 2; }
        tx = B.x - Math.sin(B.wy || B.yaw) * 5; tz = B.z - Math.cos(B.wy || B.yaw) * 5; spd = 1.1;
        const sc = this.meatScent();
        if (sc && Math.hypot(sc.x - B.x, sc.z - B.z) < 280) { B.target = { x: sc.x, z: sc.z, s: sc }; B.state = 'scent'; }
        if (dist < 26) { B.state = 'notice'; B.t = 3.5; }
        break;
      }
      case 'scent': {
        const sc = this.meatScent();
        if (sc) B.target = { x: sc.x, z: sc.z, s: sc };
        tx = B.target.x; tz = B.target.z; spd = 1.9;
        const dt2 = Math.hypot(tx - B.x, tz - B.z);
        if (dist < 22 && (!sc || !sc.drop && !sc.rack || dist < 12)) { B.state = 'notice'; B.t = 3.5; }
        else if (dt2 < 2.2) { B.state = 'eat'; B.t = 10; B.eat = B.target.s; }
        if (!sc) { B.state = 'wander'; B.t = 4; }
        break;
      }
      case 'eat': {
        // fouille, déchire, mange ; puis repart
        B.head = 1;
        if (B.t < 0) { g.bearAte && g.bearAte(B.eat); B.state = 'leave'; B.t = 40; }
        if (dist < 9) { B.state = 'notice'; B.t = 2.5; }
        break;
      }
      case 'notice': {
        // se dresse, renifle, jauge l'intrus
        rear = 1; B.yaw += angDiff(B.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-dt * 3));
        if (B.t < 0) {
          if (B.angry > 0.5 || P.sprinting && dist < 20) { B.state = 'charge'; B.real = true; B.t = 8; this.snd(B, () => g.audio.roar(this.pan(B), 1)); }
          else if (dist < 10 && B.bluffs < 2) { B.state = 'charge'; B.real = false; B.t = 4; B.bluffs++; this.snd(B, () => g.audio.roar(this.pan(B), 0.8)); }
          else { B.state = dist < 18 ? 'stare' : 'leave'; B.t = 6; }
        }
        break;
      }
      case 'stare': {
        B.yaw += angDiff(B.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-dt * 2));
        if (this.R() < dt * 0.4) this.snd(B, () => g.audio.growl(this.pan(B), 1.2));
        if (P.sprinting && dist < 22) { B.state = 'charge'; B.real = true; B.t = 8; this.snd(B, () => g.audio.roar(this.pan(B), 1)); }
        else if (dist < 6) { B.state = 'charge'; B.real = B.bluffs >= 2; B.t = 4; B.bluffs++; this.snd(B, () => g.audio.roar(this.pan(B), 0.9)); }
        else if (B.t < 0) { B.state = 'leave'; B.t = 40; }
        break;
      }
      case 'charge': {
        tx = px; tz = pz; spd = 12;
        if (!B.real && dist < 3.5) { B.state = 'stare'; B.t = 5; spd = 0; B.halt = 0.6; }      // charge d'intimidation : s'arrête net
        else if (B.real && dist < 2.0) {
          g.hurt(26 + this.R() * 14, 0.45 + this.R() * 0.25, B, 'bear');
          B.state = 'leave'; B.t = 25; B.angry = 0;
        } else if (B.t < 0) { B.state = 'stare'; B.t = 4; }
        break;
      }
      case 'leave': {
        tx = B.x - dx; tz = B.z - dz; spd = guard || torch ? 4 : 2.2;
        if (dist > 300) { this.remove(B); return; }
        if (B.t < 0 && dist > 60) { B.state = 'wander'; B.t = 10; }
        break;
      }
    }
    if (B.halt) { B.halt = Math.max(0, B.halt - dt); spd = 0; }
    B.rear = lerp(B.rear, rear, 1 - Math.exp(-dt * 3.5));
    this.move(B, tx, tz, spd * (1 - B.rear), dt, B.state === 'charge' ? 3 : 1.6);
    this.animBear(B, dt);
  }
  move(A, tx, tz, spd, dt, turn) {
    const w = this.g.world;
    const ty = Math.atan2(-(tx - A.x), -(tz - A.z));
    if (spd > 0.05) A.yaw += angDiff(A.yaw, ty) * (1 - Math.exp(-dt * turn));
    A.speed = lerp(A.speed, spd, 1 - Math.exp(-dt * (spd > A.speed ? 2.2 : 3.5)));
    let nx = A.x - Math.sin(A.yaw) * A.speed * dt, nz = A.z - Math.cos(A.yaw) * A.speed * dt;
    // l'eau profonde et les falaises les arrêtent
    if (w.waterLevel(nx, nz) > w.height(nx, nz) + 0.6 || w.slope(nx, nz, 2) > 0.9) { nx = A.x; nz = A.z; A.speed *= 0.5; }
    // pas à travers les murs : contre les pièces construites
    if (this.g.build && this.g.build.blocked && this.g.build.blocked(nx, nz, A.kind === 'bear' ? 0.8 : 0.4)) { nx = A.x; nz = A.z; A.speed *= 0.3; }
    A.x = nx; A.z = nz;
  }
  snd(A, fn) { const g = this.g; if (g.audio.on) g.audio.at(A.x, (A.y ?? g.world.height(A.x, A.z)) + 0.9, A.z, fn); }
  pan(A) { const P = this.g.player, dx = A.x - P.pos.x, dz = A.z - P.pos.z; return clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / Math.max(4, Math.hypot(dx, dz)), -1, 1); }
  animWolf(W, dt) {
    const w = this.g.world, M = W.M;
    const h = w.height(W.x, W.z);
    const hf = w.height(W.x - Math.sin(W.yaw) * 0.5, W.z - Math.cos(W.yaw) * 0.5), hb = w.height(W.x + Math.sin(W.yaw) * 0.5, W.z + Math.cos(W.yaw) * 0.5);
    const pitch = Math.atan2(hf - hb, 1.0);
    const gallop = smooth(5, 8.5, W.speed);
    W.gait += dt * (W.speed < 0.05 ? 0 : gallop > 0.5 ? 2.6 : 1.1 + W.speed * 0.32);
    const ph = W.gait * TAU, bound = gallop * Math.max(0, Math.sin(ph)) * 0.18;
    // posture : tête basse en traque, oreilles plaquées et babines retroussées quand il gronde
    const stalk = W.state === 'circle' ? 1 : 0;
    W.low = lerp(W.low || 0, stalk * 0.12 + W.snarl * 0.05, 1 - Math.exp(-dt * 3));
    M.root.position.set(W.x, h + bound - W.low, W.z); M.root.rotation.set(0, W.yaw, 0);
    W.y = M.root.position.y;
    M.body.rotation.x = -pitch + gallop * Math.sin(ph + 0.6) * 0.14;
    const walk = smooth(0.05, 0.6, W.speed) * (1 - gallop);
    M.legs.forEach((L, i) => {
      const off = gallop > 0.5 ? (L.front ? 0 : Math.PI * 0.9) + (i % 2) * 0.3 : [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5][i];
      const s = Math.sin(ph + off);
      L.hip.rotation.x = s * (0.45 * walk + 0.95 * gallop);
      L.knee.rotation.x = (L.front ? -1 : 1) * Math.max(0, Math.cos(ph + off)) * (0.6 * walk + 1.1 * gallop);
    });
    const t = U.uTime.value;
    M.neck.rotation.x = 0.25 + stalk * 0.35 - gallop * 0.15 + Math.sin(t * 1.3 + W.slot * 9) * 0.03;
    M.head.rotation.x = -stalk * 0.2;
    M.jaw.rotation.x = W.state === 'lunge' ? 0.55 : W.snarl > 0 ? 0.18 + Math.sin(t * 30) * 0.04 : (W.speed > 3 ? 0.15 + Math.sin(ph * 2) * 0.05 : 0.02);   // halètement
    const back = W.snarl > 0 || W.state === 'lunge' ? 0.9 : 0;
    M.head.userData['ear-1'].rotation.x = -0.15 + back; M.head.userData['ear1'].rotation.x = -0.15 + back;
    M.tail.rotation.x = 0.35 + (W.state === 'lunge' ? 0.9 : stalk * 0.15) + Math.sin(t * 2 + W.slot) * 0.05;
    M.tail2.rotation.x = -0.25 + Math.sin(ph) * 0.12 * (W.speed > 1 ? 1 : 0.2);
  }
  animBear(B, dt) {
    const w = this.g.world, M = B.M;
    const h = w.height(B.x, B.z);
    const hf = w.height(B.x - Math.sin(B.yaw) * 1.0, B.z - Math.cos(B.yaw) * 1.0), hb = w.height(B.x + Math.sin(B.yaw) * 1.0, B.z + Math.cos(B.yaw) * 1.0);
    const pitch = Math.atan2(hf - hb, 2.0);
    const gallop = smooth(4, 8, B.speed);
    B.gait += dt * (B.speed < 0.05 ? 0 : gallop > 0.5 ? 1.9 : 0.6 + B.speed * 0.3);
    const ph = B.gait * TAU;
    // dandinement : les épaules roulent à chaque pas
    M.root.position.set(B.x, h + gallop * Math.max(0, Math.sin(ph)) * 0.15, B.z); M.root.rotation.set(0, B.yaw, Math.sin(ph) * 0.04 * smooth(0.1, 1, B.speed) * (1 - gallop));
    B.y = M.root.position.y;
    M.body.rotation.x = -pitch + B.rear * 1.18 + gallop * Math.sin(ph + 0.4) * 0.12;
    const walk = smooth(0.05, 0.6, B.speed) * (1 - gallop);
    M.legs.forEach((L, i) => {
      const off = gallop > 0.5 ? (L.front ? 0 : Math.PI) + (i % 2) * 0.4 : [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5][i];
      const s = Math.sin(ph + off);
      if (L.front) {
        // dressé : pattes avant pendantes devant le poitrail, griffes vers le bas
        L.hip.rotation.x = lerp(s * (0.35 * walk + 0.8 * gallop), -1.25 + Math.sin(U.uTime.value * 1.5 + i) * 0.08, B.rear);
        L.knee.rotation.x = lerp(-Math.max(0, Math.cos(ph + off)) * (0.5 * walk + 0.9 * gallop), -0.6, B.rear);
      } else {
        L.hip.rotation.x = s * (0.35 * walk + 0.8 * gallop) * (1 - B.rear);
        L.knee.rotation.x = Math.max(0, Math.cos(ph + off)) * (0.45 * walk + 0.9 * gallop) * (1 - B.rear);
      }
    });
    const t = U.uTime.value;
    M.neck.rotation.x = -B.rear * 1.0 + (B.state === 'eat' ? 0.7 + Math.sin(t * 3) * 0.15 : 0.1) + Math.sin(t * 0.8) * 0.03;
    M.head.rotation.y = B.state === 'notice' ? Math.sin(t * 1.6) * 0.35 : 0;   // renifle de gauche à droite
    M.head.rotation.x = B.state === 'notice' ? -0.3 + Math.sin(t * 7) * 0.04 : 0;
    M.jaw.rotation.x = B.state === 'charge' || (B.state === 'stare' && Math.sin(t * 0.9) > 0.7) ? 0.5 : B.state === 'eat' ? 0.25 + Math.sin(t * 6) * 0.2 : 0.03;
  }
  // ------------------------------------------------------------------ coups et blessures
  hitTest(a, b, bt) {
    let best = null;
    for (const A of this.list) {
      if (A.dead) continue;
      const s = A.M.root.scale.x, c = Math.sin(A.yaw), co = Math.cos(A.yaw);
      let p0, p1, rad;
      if (A.kind === 'wolf') { const y = A.y + 0.72 * s, L = 0.42 * s; p0 = [A.x - c * L, y, A.z - co * L]; p1 = [A.x + c * L, y, A.z + co * L]; rad = 0.27 * s; }
      else {
        // ours : la capsule suit la bascule du corps quand il se dresse
        const hipX = A.x - c * -0.5, hipZ = A.z - co * -0.5, y0 = A.y + 0.82;
        const ang = A.rear * 1.18, L = 1.5;
        p0 = [hipX, y0 + 0.2, hipZ];
        p1 = [hipX - c * Math.cos(ang) * L, y0 + 0.2 + Math.sin(ang) * L, hipZ - co * Math.cos(ang) * L];
        rad = 0.62;
      }
      const r = segSeg(a, b, p0, p1);
      if (r.d < rad && r.t < bt) { bt = r.t; best = { A, kind: A.kind, t: r.t, at: r.pa }; }
    }
    return best;
  }
  wound(h, power) {
    const A = h.A, g = this.g;
    A.hp -= power;
    for (let i = 0; i < 4; i++) this.F.drip(A.x + (this.R() - 0.5) * 0.7, A.z + (this.R() - 0.5) * 0.7, 1.2);
    if (A.kind === 'wolf') {
      if (A.hp <= 0) { this.F.kill(A, 'wolf'); A.pack.lost++; this.snd(A, () => g.audio.yelp(this.pan(A))); return 'dead'; }
      A.state = 'retreat'; A.t = 6; A.pack.lost += 0.5; this.biteCD = Math.max(this.biteCD, 8);
      this.snd(A, () => g.audio.yelp(this.pan(A)));
      return 'hurt';
    }
    if (A.hp <= 0) { this.F.kill(A, 'bear'); return 'dead'; }
    // un ours blessé : charge pour de vrai, puis fuit s'il est très touché
    if (A.hp <= 2) { A.state = 'leave'; A.t = 60; }
    else { A.state = 'charge'; A.real = true; A.t = 8; A.angry = 1; this.snd(A, () => g.audio.roar(this.pan(A), 1.1)); }
    return 'hurt';
  }
  // le joueur crie en faisant face : les loups reculent, l'ours dressé hésite puis s'en va (souvent)
  shout() {
    const g = this.g, P = g.player;
    this.scareT = 12;
    for (const A of this.list) {
      if (A.dead) continue;
      const d = Math.hypot(A.x - P.pos.x, A.z - P.pos.z);
      if (A.kind === 'wolf' && d < 30) { A.state = 'retreat'; A.t = 2 + this.R() * 2; A.pack.courage -= 0.35; }
      if (A.kind === 'bear' && d < 35 && A.state !== 'charge') { if (A.angry < 0.5 && this.R() < 0.75) { A.state = 'leave'; A.t = 40; } else { A.state = 'stare'; A.t = 4; } }
    }
  }
  near(r = 30) { const P = this.g.player.pos; return this.list.some(A => !A.dead && Math.hypot(A.x - P.x, A.z - P.z) < r); }
  remove(A) {
    this.g.scene.remove(A.M.root);
    const i = this.list.indexOf(A); if (i >= 0) this.list.splice(i, 1);
    if (A.pack) { const j = A.pack.members.indexOf(A); if (j >= 0) A.pack.members.splice(j, 1); }
  }
}
