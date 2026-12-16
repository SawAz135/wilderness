// WILDERNESS — faune : hardes de cerfs (pâture, alerte, fuite au galop), lièvres (bonds), oiseaux en vol groupé,
// truites dans les eaux vives (pêche à l'épieu).
import * as THREE from 'three';
import { U } from './shaders.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { hash2, clamp, lerp, smooth, mulberry32 } from './noise.js';
import { LAKES, riverX } from './world.js';

const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

// ------------------------------------------------------------------ modèle de cervidé articulé
function deerModel(male, mats) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), mats.coat);
  torso.scale.set(0.62, 0.62, 1.25); torso.position.set(0, 1.05, 0); body.add(torso);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), mats.coat); rump.position.set(0, 1.08, 0.42); rump.scale.set(1, 1.05, 1); body.add(rump);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.33, 12, 10), mats.coat); chest.position.set(0, 1.07, -0.42); chest.scale.set(0.95, 1.1, 1); body.add(chest);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), mats.belly); belly.scale.set(0.62, 0.35, 1.05); belly.position.set(0, 0.88, 0); body.add(belly);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), mats.belly); tail.position.set(0, 1.2, 0.72); tail.rotation.x = 2.4; body.add(tail);
  // cou et tête
  const neck = new THREE.Group(); neck.position.set(0, 1.25, -0.55); body.add(neck);
  const nm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.62, 10), mats.coat); nm.position.set(0, 0.24, -0.1); nm.rotation.x = -0.45; neck.add(nm);
  const head = new THREE.Group(); head.position.set(0, 0.52, -0.25); neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), mats.coat); skull.scale.set(0.9, 0.95, 1.2); head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.26, 10), mats.coat); muzzle.rotation.x = -Math.PI / 2 + 0.25; muzzle.position.set(0, -0.05, -0.2); head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mats.dark); nose.position.set(0, -0.08, -0.33); head.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mats.eye); eye.position.set(0.1 * s, 0.03, -0.08); head.add(eye);
    const ear = new THREE.Group(); ear.position.set(0.09 * s, 0.1, 0.04); head.add(ear);
    const em = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mats.coat); em.scale.set(0.45, 1.3, 0.25); em.position.y = 0.08; ear.add(em);
    ear.rotation.z = -0.6 * s; head.userData['ear' + s] = ear;
    if (male) {
      const ant = new THREE.Group(); ant.position.set(0.06 * s, 0.13, 0.0); head.add(ant);
      const seg = (len, r, x0, y0, z0, rx, rz) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, len, 5), mats.antler); m.position.set(x0, y0 + len / 2, z0); m.rotation.set(rx, 0, rz); ant.add(m); };
      seg(0.5, 0.025, 0.05 * s, 0, 0, 0.3, -0.5 * s);
      seg(0.4, 0.02, 0.22 * s, 0.38, 0.12, 0.1, -0.15 * s);
      seg(0.22, 0.015, 0.12 * s, 0.2, -0.05, -0.9, -0.2 * s);
      seg(0.2, 0.014, 0.25 * s, 0.68, 0.17, 0.5, 0.3 * s);
    }
  }
  // pattes : cuisse + canon + sabot, articulées
  const legs = [];
  for (const [x, z, front] of [[-0.17, -0.45, 1], [0.17, -0.45, 1], [-0.17, 0.45, 0], [0.17, 0.45, 0]]) {
    const hip = new THREE.Group(); hip.position.set(x, 1.05, z); body.add(hip);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.5, 8), mats.coat); up.position.y = -0.25; hip.add(up);
    if (!front) { up.scale.set(1.45, 1, 1.6); }
    const knee = new THREE.Group(); knee.position.y = -0.5; hip.add(knee);
    const low = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.5, 6), mats.leg); low.position.y = -0.25; knee.add(low);
    const hoof = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 6), mats.dark); hoof.position.y = -0.5; hoof.rotation.x = Math.PI; knee.add(hoof);
    legs.push({ hip, knee, front });
  }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return { root, body, neck, head, legs, tail };
}

function hareModel(mats) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), mats.hare); b.scale.set(0.8, 0.85, 1.4); b.position.y = 0.2; body.add(b);
  const h = new THREE.Group(); h.position.set(0, 0.3, -0.2); body.add(h);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.hare); hm.scale.set(0.85, 0.9, 1.25); h.add(hm);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mats.hare); e.scale.set(0.45, 2.6, 0.25); e.position.set(0.03 * s, 0.12, 0.03); e.rotation.set(0.35, 0, -0.15 * s); h.add(e);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), mats.eye); eye.position.set(0.055 * s, 0.02, -0.03); h.add(eye);
  }
  const tl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), mats.belly); tl.position.set(0, 0.24, 0.2); body.add(tl);
  const hind = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mats.hare); hind.scale.set(0.7, 0.8, 1.6); hind.position.set(0, 0.09, 0.07); body.add(hind);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, head: h };
}

export class Fauna {
  constructor(scene, world, veg) {
    this.scene = scene; this.world = world; this.veg = veg;
    this.mats = {
      coat: new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 0.95 }),
      belly: new THREE.MeshStandardMaterial({ color: 0xd8c7ae, roughness: 1 }),
      leg: new THREE.MeshStandardMaterial({ color: 0x5e3f2a, roughness: 0.95 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.5 }),
      eye: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1 }),
      antler: new THREE.MeshStandardMaterial({ color: 0xcdbb9a, roughness: 0.8 }),
      hare: new THREE.MeshStandardMaterial({ color: 0x8d7a62, roughness: 1 }),
    };
    this.deer = []; this.hares = [];
    this.spawnT = 0;
    this.R = mulberry32(world.seed + 5);
    this.makeBirds(); this.makeFish(); this.makeBlood();
    this.events = [];
    this.wind = { x: 0, z: 0 };
  }
  // ------------------------------------------------------------------ apparition autour du joueur
  suitable(x, z, kind) {
    const w = this.world;
    if (!w.inBounds(x, z)) return false;
    const h = w.height(x, z), wl = w.waterLevel(x, z);
    if (h < wl + 0.5 || h > (kind === 'hare' ? 2300 : 2000)) return false;
    const sl = w.slope(x, z, 2);
    if (sl > 0.6) return false;
    const f = w.forest(x, z, h, sl);
    return kind === 'hare' ? f < 0.55 : (f < 0.5);
  }
  spawnDeer(px, pz, night) {
    for (let tries = 0; tries < 8; tries++) {
      const a = this.R() * TAU, d = 140 + this.R() * 220;
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (!this.suitable(x, z, 'deer')) continue;
      const n = 2 + Math.floor(this.R() * 4);
      const herd = { x, z, dir: this.R() * TAU };
      for (let i = 0; i < n; i++) {
        const male = i === 0 && this.R() < 0.6;
        const M = deerModel(male, this.mats);
        const s = male ? 1.08 : 0.9 + this.R() * 0.08;
        M.root.scale.setScalar(s);
        M.root.traverse(o => o.layers.set(L_NEAR));
        this.scene.add(M.root);
        this.deer.push({ M, herd, x: x + (this.R() - 0.5) * 14, z: z + (this.R() - 0.5) * 14, y: 0, yaw: herd.dir + (this.R() - 0.5), speed: 0, state: 'graze', t: this.R() * 5, gait: this.R(), alert: 0, headDown: 1, male, earT: 0 });
      }
      return true;
    }
    return false;
  }
  spawnHare(px, pz) {
    for (let tries = 0; tries < 6; tries++) {
      const a = this.R() * TAU, d = 40 + this.R() * 90;
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (!this.suitable(x, z, 'hare')) continue;
      const M = hareModel(this.mats);
      M.root.traverse(o => o.layers.set(L_NEAR));
      this.scene.add(M.root);
      this.hares.push({ M, x, z, y: 0, yaw: this.R() * TAU, state: 'idle', t: this.R() * 3, hop: 0, speed: 0 });
      return true;
    }
    return false;
  }
  // ------------------------------------------------------------------ simulation
  update(dt, players, env) {
    const P = players[0];
    this.spawnT -= dt;
    if (this.spawnT < 0) {
      this.spawnT = 3;
      // retrait des animaux trop loin
      for (let i = this.deer.length - 1; i >= 0; i--) { const D = this.deer[i]; if (Math.hypot(D.x - P.x, D.z - P.z) > (D.dead ? 1200 : 650)) { this.scene.remove(D.M.root); this.deer.splice(i, 1); } }
      for (let i = this.hares.length - 1; i >= 0; i--) { const H = this.hares[i]; if (Math.hypot(H.x - P.x, H.z - P.z) > (H.dead ? 600 : 220)) { this.scene.remove(H.M.root); this.hares.splice(i, 1); } }
      const liveDeer = this.deer.filter(D => !D.dead).length, liveHare = this.hares.filter(H => !H.dead).length;
      if (liveDeer < Math.round(9 * (this.bounty || 1)) && this.R() < 0.35) this.spawnDeer(P.x, P.z, env.night);
      if (liveHare < Math.round(4 * (this.bounty || 1)) && this.R() < 0.4) this.spawnHare(P.x, P.z);
    }
    if (env.windX !== undefined) { this.wind.x = env.windX; this.wind.z = env.windZ; }
    for (const D of this.deer) D.dead ? this.updDead(D, dt) : this.updDeer(D, dt, players, env);
    for (const H of this.hares) H.dead ? this.updDead(H, dt) : this.updHare(H, dt, players);
    this.updBirds(dt, P, env);
    this.updFish(dt, P, env);
  }
  threat(x, z, players) {
    // distance perçue : la course et le bruit portent plus loin, l'accroupi moins
    let best = { d: 1e9, p: null };
    for (const p of players) {
      if (!p) continue;
      const dx = x - p.x, dz = z - p.z, dd = Math.hypot(dx, dz);
      // vent du chasseur vers l'animal : l'odeur porte (jusqu'à ×1,8 la distance de détection)
      const wl = Math.hypot(this.wind.x, this.wind.z), down = wl > 0.05 && dd > 0.1 ? Math.max(0, (dx * this.wind.x + dz * this.wind.z) / (dd * wl)) : 0;
      const d = dd / (p.loud || 1) / (1 + down * Math.min(1, wl) * 0.8);
      if (d < best.d) best = { d, p };
    }
    return best;
  }
  updDeer(D, dt, players, env) {
    const w = this.world, M = D.M;
    const th = this.threat(D.x, D.z, players);
    D.t -= dt;
    if (D.wounded) {
      D.bleedT -= dt;
      if (D.bleedT < 0) { D.bleedT = 0.25 + this.R() * 0.35; this.drip(D.x + (this.R() - 0.5) * 0.4, D.z + (this.R() - 0.5) * 0.4, 1); }
      D.woundT -= dt;
      if (D.woundT < 0) { this.kill(D, 'deer'); return; }
    }
    if (D.state !== 'flee') {
      if (th.d < 28) { D.state = 'flee'; D.t = 8 + this.R() * 4; D.fleeFrom = th.p; this.events.push({ t: 'deerflee', x: D.x, z: D.z }); }
      else if (th.d < 60 && D.state !== 'alert') { D.state = 'alert'; D.t = 3 + this.R() * 4; D.look = th.p; }
    }
    let targetSpeed = 0, targetYaw = D.yaw;
    if (D.state === 'graze') {
      if (D.t < 0) { D.state = this.R() < 0.5 ? 'walk' : 'graze'; D.t = 3 + this.R() * 6; D.wanderYaw = D.yaw + (this.R() - 0.5) * 1.6; }
      D.headDown = lerp(D.headDown, 1, 1 - Math.exp(-dt * 2));
    } else if (D.state === 'walk') {
      targetSpeed = 0.7; targetYaw = D.wanderYaw;
      // cohésion de la harde
      const hx = D.herd.x - D.x, hz = D.herd.z - D.z;
      if (Math.hypot(hx, hz) > 18) targetYaw = Math.atan2(-hx, -hz);
      D.headDown = lerp(D.headDown, 0.2, 1 - Math.exp(-dt * 2));
      if (D.t < 0) { D.state = 'graze'; D.t = 4 + this.R() * 8; }
    } else if (D.state === 'alert') {
      D.headDown = lerp(D.headDown, -0.3, 1 - Math.exp(-dt * 4));
      if (D.look) targetYaw = Math.atan2(D.x - D.look.x, D.z - D.look.z);
      if (D.t < 0) { D.state = 'graze'; D.t = 5; }
      if (this.R() < dt * 0.8) D.earT = 0.4;
    } else if (D.state === 'flee') {
      const f = D.fleeFrom || th.p;
      const away = Math.atan2(D.x - f.x, D.z - f.z);
      targetYaw = away + Math.PI + Math.sin(D.t * 0.8 + D.gait * 6) * 0.35;
      targetSpeed = D.wounded ? lerp(5.5, 2.2, 1 - clamp(D.woundT / D.woundT0, 0, 1)) : 11.5;
      D.headDown = lerp(D.headDown, -0.15, 1 - Math.exp(-dt * 6));
      if (D.t < 0 && th.d > 80) { D.state = 'alert'; D.t = 4; D.herd.x = D.x; D.herd.z = D.z; }
    }
    // éviter l'eau et les pentes fortes
    const ax = D.x - Math.sin(targetYaw) * 6, az = D.z - Math.cos(targetYaw) * 6;
    if (!this.suitable(ax, az, 'deer') && D.state !== 'flee') { targetYaw += Math.PI * 0.7; targetSpeed *= 0.5; }
    D.yaw += angDiff(D.yaw, targetYaw) * (1 - Math.exp(-dt * (D.state === 'flee' ? 3 : 1.5)));
    D.speed = lerp(D.speed, targetSpeed, 1 - Math.exp(-dt * (targetSpeed > D.speed ? 2.5 : 3)));
    D.x -= Math.sin(D.yaw) * D.speed * dt; D.z -= Math.cos(D.yaw) * D.speed * dt;
    const h = w.height(D.x, D.z);
    // tangage selon la pente
    const hf = w.height(D.x - Math.sin(D.yaw) * 0.8, D.z - Math.cos(D.yaw) * 0.8), hb = w.height(D.x + Math.sin(D.yaw) * 0.8, D.z + Math.cos(D.yaw) * 0.8);
    const pitch = Math.atan2(hf - hb, 1.6);
    // allures : pas (cycle 1,1 s), galop bondissant
    const gallop = smooth(4, 8, D.speed);
    D.gait += dt * (D.speed < 0.05 ? 0 : (gallop > 0.5 ? 2.2 : 0.95 + D.speed * 0.35));
    const ph = D.gait * TAU;
    const bound = gallop * Math.max(0, Math.sin(ph)) * 0.35;
    M.root.position.set(D.x, h + bound, D.z);
    M.root.rotation.set(0, D.yaw, 0);
    M.body.rotation.x = -pitch + gallop * Math.sin(ph + 0.5) * 0.18;
    const walk = smooth(0.05, 0.5, D.speed) * (1 - gallop);
    M.legs.forEach((L, i) => {
      // pas latéral (diagonales) ou galop (paires avant/arrière)
      const off = gallop > 0.5 ? (L.front ? 0 : Math.PI) + (i % 2) * 0.35 : [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5][i];
      const s = Math.sin(ph + off);
      L.hip.rotation.x = s * (0.38 * walk + 0.85 * gallop);
      L.knee.rotation.x = (L.front ? -1 : 1) * Math.max(0, Math.cos(ph + off)) * (0.55 * walk + 1.1 * gallop);
    });
    // cou, tête, oreilles, queue
    M.neck.rotation.x = -D.headDown * 1.2 + Math.sin(U.uTime.value + D.gait) * 0.02;
    const grazeBob = D.state === 'graze' ? Math.max(0, Math.sin(U.uTime.value * 2.3 + D.gait * 9)) * 0.12 : 0;
    M.head.rotation.x = D.headDown * 0.45 - grazeBob;
    M.head.rotation.y = D.state === 'alert' ? Math.sin(U.uTime.value * 0.7 + D.gait) * 0.3 : 0;
    D.earT = Math.max(0, D.earT - dt);
    const flick = D.earT > 0 ? Math.sin(D.earT * 40) * 0.4 : 0;
    if (M.head.userData['ear-1']) { M.head.userData['ear-1'].rotation.x = flick - (D.state === 'alert' ? 0.5 : 0); M.head.userData['ear1'].rotation.x = -flick * 0.6 - (D.state === 'alert' ? 0.5 : 0); }
    M.tail.rotation.x = 2.4 + (D.state === 'flee' ? -0.9 : Math.sin(U.uTime.value * 5 + D.gait) * 0.08);
  }
  updHare(H, dt, players) {
    const w = this.world, M = H.M;
    const th = this.threat(H.x, H.z, players);
    H.t -= dt;
    if (th.d < 14 && H.state !== 'flee') { H.state = 'flee'; H.t = 5; H.from = th.p; }
    let spd = 0, ty = H.yaw;
    if (H.state === 'idle') { if (H.t < 0) { H.state = 'hop'; H.t = 1 + this.R() * 2; H.yaw += (this.R() - 0.5) * 2; } }
    else if (H.state === 'hop') { spd = 1.6; if (H.t < 0) { H.state = 'idle'; H.t = 2 + this.R() * 5; } }
    else if (H.state === 'flee') { spd = 9; ty = Math.atan2(H.x - H.from.x, H.z - H.from.z) + Math.PI + Math.sin(H.t * 3) * 0.6; if (H.t < 0) { H.state = 'idle'; H.t = 3; } }
    H.yaw += angDiff(H.yaw, ty) * (1 - Math.exp(-dt * 6));
    H.speed = lerp(H.speed, spd, 1 - Math.exp(-dt * 5));
    H.x -= Math.sin(H.yaw) * H.speed * dt; H.z -= Math.cos(H.yaw) * H.speed * dt;
    H.hop += dt * (H.speed > 0.1 ? 2.2 + H.speed * 0.3 : 0);
    const air = H.speed > 0.1 ? Math.abs(Math.sin(H.hop * Math.PI)) * (0.12 + H.speed * 0.03) : 0;
    M.root.position.set(H.x, w.height(H.x, H.z) + air, H.z);
    M.root.rotation.y = H.yaw;
    M.body.rotation.x = H.speed > 0.1 ? Math.cos(H.hop * Math.PI) * 0.25 : 0;
    M.head.rotation.x = H.state === 'idle' ? Math.sin(U.uTime.value * 9) * 0.03 : 0;
  }
  // ------------------------------------------------------------------ oiseaux : nuée instanciée, ailes battues dans le shader
  makeBirds() {
    const g = new THREE.BufferGeometry();
    const P = [0, 0, -0.18, 0, 0, 0.16, -0.5, 0, 0.02, 0, 0, -0.18, 0, 0, 0.16, 0.5, 0, 0.02, 0, 0.03, -0.18, 0, -0.03, 0.16, 0, 0, 0.3];
    const side = [0, 0, 1, 0, 0, 1, 0, 0, 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(side, 1));
    g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ color: 0x15130f, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aWing;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = float(gl_InstanceID) * 1.7;
          float flap = sin(uTime * 11.0 + ph) * 0.9 * step(0.5, fract(uTime * 0.13 + ph * 0.1) + 0.3);
          transformed.y += aWing * flap * abs(position.x) * 1.4;`);
    };
    this.birdN = 26;
    this.birds = new THREE.InstancedMesh(g, m, this.birdN);
    this.birds.frustumCulled = false; this.birds.layers.mask = (1 << L_NEAR) | (1 << L_FAR);
    this.scene.add(this.birds);
    this.flock = { x: 0, y: 0, z: 0, t: 0, b: [] };
    for (let i = 0; i < this.birdN; i++) this.flock.b.push({ p: new THREE.Vector3(), v: new THREE.Vector3(this.R() - 0.5, 0, this.R() - 0.5) });
    this.flockInit = false;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1.4, 1.4, 1.4);
  }
  updBirds(dt, P, env) {
    const F = this.flock;
    F.t += dt;
    if (!this.flockInit || Math.hypot(F.x - P.x, F.z - P.z) > 900) {
      this.flockInit = true;
      F.x = P.x + (this.R() - 0.5) * 400; F.z = P.z + (this.R() - 0.5) * 400;
      F.y = this.world.height(F.x, F.z) + 60;
      F.b.forEach(b => b.p.set(F.x + (this.R() - 0.5) * 30, F.y + (this.R() - 0.5) * 10, F.z + (this.R() - 0.5) * 30));
    }
    // le centre de la nuée dérive en grands cercles au-dessus des cimes
    const cx = F.x + Math.cos(F.t * 0.05) * 160, cz = F.z + Math.sin(F.t * 0.05) * 160;
    const cy = Math.max(F.y, this.world.height(cx, cz) + 55) + Math.sin(F.t * 0.2) * 12;
    const n = env.night > 0.6 ? 0 : this.birdN;
    let cxm = 0, cym = 0, czm = 0; F.b.forEach(b => { cxm += b.p.x; cym += b.p.y; czm += b.p.z; });
    cxm /= this.birdN; cym /= this.birdN; czm /= this.birdN;
    const up = new THREE.Vector3(0, 1, 0), fw = new THREE.Vector3();
    for (let i = 0; i < this.birdN; i++) {
      const b = F.b[i];
      const ax = (cx - b.p.x) * 0.02 + (cxm - b.p.x) * 0.05, ay = (cy - b.p.y) * 0.05, az = (cz - b.p.z) * 0.02 + (czm - b.p.z) * 0.05;
      b.v.x += ax * dt; b.v.y += ay * dt; b.v.z += az * dt;
      for (let j = 0; j < this.birdN; j += 3) { if (j === i) continue; const o = F.b[j]; const dx = b.p.x - o.p.x, dy = b.p.y - o.p.y, dz = b.p.z - o.p.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < 9) { b.v.x += dx * dt * 1.5; b.v.y += dy * dt; b.v.z += dz * dt * 1.5; } }
      const sp = b.v.length(), ts = 11;
      b.v.multiplyScalar(lerp(1, ts / Math.max(sp, 0.1), 1 - Math.exp(-dt)));
      b.p.addScaledVector(b.v, dt);
      fw.copy(b.v).normalize();
      this._m.lookAt(new THREE.Vector3(0, 0, 0), fw.clone().negate(), up);
      this._q.setFromRotationMatrix(this._m);
      this._m.compose(b.p, this._q, this._s);
      this.birds.setMatrixAt(i, this._m);
    }
    this.birds.count = n; this.birds.instanceMatrix.needsUpdate = true;
  }
  // ------------------------------------------------------------------ truites
  makeFish() {
    const g = new THREE.SphereGeometry(0.06, 8, 6); g.scale(0.55, 0.4, 3.2);
    const m = new THREE.MeshLambertMaterial({ color: 0x3a4034, transparent: true, opacity: 0.85 });
    this.fishN = 14;
    this.fishMesh = new THREE.InstancedMesh(g, m, this.fishN);
    this.fishMesh.frustumCulled = false; this.fishMesh.layers.set(L_NEAR); this.fishMesh.renderOrder = 1;
    this.scene.add(this.fishMesh);
    this.fish = [];
  }
  updFish(dt, P, env) {
    const w = this.world;
    // repeuplement autour du joueur, uniquement dans l'eau assez profonde
    for (let i = this.fish.length - 1; i >= 0; i--) { const f = this.fish[i]; if (Math.hypot(f.x - P.x, f.z - P.z) > 45 || f.caught) this.fish.splice(i, 1); }
    let tries = 4;
    while (this.fish.length < this.fishN && tries-- > 0) {
      const a = this.R() * TAU, d = 6 + this.R() * 30, x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
      const wl = w.waterLevel(x, z), h = w.height(x, z);
      if (wl - h > 0.5) this.fish.push({ x, z, y: h + (wl - h) * 0.5, yaw: this.R() * TAU, sp: 0, t: this.R() * 4, flee: 0, wl });
    }
    let k = 0;
    for (const f of this.fish) {
      f.t -= dt;
      const dp = Math.hypot(f.x - P.x, f.z - P.z);
      if (dp < (P.loud > 1.5 ? 6 : 2.5) && f.flee <= 0) { f.flee = 1.5; f.yaw = Math.atan2(f.x - P.x, f.z - P.z) + Math.PI; }
      f.flee -= dt;
      if (f.t < 0) { f.t = 1 + this.R() * 3; f.yaw += (this.R() - 0.5) * 2; f.tsp = this.R() < 0.4 ? 0 : 0.4 + this.R() * 0.6; }
      const sp = f.flee > 0 ? 3.5 : (f.tsp || 0);
      f.sp = lerp(f.sp, sp, 1 - Math.exp(-dt * 4));
      const nx = f.x - Math.sin(f.yaw) * f.sp * dt, nz = f.z - Math.cos(f.yaw) * f.sp * dt;
      const wl = w.waterLevel(nx, nz), h = w.height(nx, nz);
      if (wl - h > 0.35) { f.x = nx; f.z = nz; f.y = lerp(f.y, h + (wl - h) * 0.45, 0.1); f.wl = wl; } else f.yaw += Math.PI * 0.6;
      const wig = Math.sin(U.uTime.value * (6 + f.sp * 6) + f.t * 3) * (0.1 + f.sp * 0.1);
      this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw + wig);
      this._m.compose(new THREE.Vector3(f.x, f.y, f.z), this._q, new THREE.Vector3(1, 1, 1));
      this.fishMesh.setMatrixAt(k++, this._m);
    }
    this.fishMesh.count = k; this.fishMesh.instanceMatrix.needsUpdate = true;
  }
  // pêche : un poisson près du point frappé ?
  spearAt(x, z) {
    let best = null, bd = 0.75;
    for (const f of this.fish) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
    if (best && this.R() < 0.72) { best.caught = true; return true; }
    for (const f of this.fish) if (Math.hypot(f.x - x, f.z - z) < 4) { f.flee = 2; f.yaw = Math.atan2(f.x - x, f.z - z) + Math.PI; }
    return false;
  }
}

// ------------------------------------------------------------------ chasse : impacts, blessures, carcasses, sang
Fauna.prototype.makeBlood = function () {
  // éclaboussure : une goutte principale aux bords irréguliers, des gouttelettes projetées, un liseré plus sombre
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), R = mulberry32(17);
  const blob = (cx, cy, r, a) => { x.beginPath(); for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI * 2, k = r * (0.82 + R() * 0.3); i ? x.lineTo(cx + Math.cos(t) * k, cy + Math.sin(t) * k) : x.moveTo(cx + Math.cos(t) * k, cy + Math.sin(t) * k); } x.closePath(); x.fillStyle = `rgba(255,255,255,${a})`; x.fill(); };
  blob(64, 64, 34, 1);
  for (let i = 0; i < 16; i++) { const t = R() * 6.28, d = 30 + R() * 28; blob(64 + Math.cos(t) * d, 64 + Math.sin(t) * d, 2 + R() * 6, 0.9); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.PlaneGeometry(2.4, 2.4); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0x5a0a07, roughness: 0.22, metalness: 0.0, alphaMap: tex, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  this.bloodN = 240; this.bloodI = 0;
  this.blood = new THREE.InstancedMesh(g, m, this.bloodN); this.blood.count = 0;
  this.blood.layers.set(L_NEAR); this.blood.frustumCulled = false; this.blood.renderOrder = 2;
  this.scene.add(this.blood);
  this._bm = new THREE.Matrix4(); this._bq = new THREE.Quaternion(); this._bs = new THREE.Vector3(); this._bp = new THREE.Vector3();
};
// goutte (ou flaque) de sang au sol : une piste à suivre jusqu'à l'animal blessé
Fauna.prototype.drip = function (x, z, k = 1) {
  const y = this.world.height(x, z) + 0.025, r = (0.03 + this.R() * 0.05) * k;
  this._bq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.R() * 6.28);
  this._bm.compose(this._bp.set(x, y, z), this._bq, this._bs.set(r * (1 + this.R() * 0.6), 1, r));
  this.blood.setMatrixAt(this.bloodI, this._bm);
  this.bloodI = (this.bloodI + 1) % this.bloodN; this.blood.count = Math.min(this.bloodN, Math.max(this.blood.count, this.bloodI));
  this.blood.instanceMatrix.needsUpdate = true;
};
// segment a→b contre les corps (capsules) : premier animal touché
Fauna.prototype.hitTest = function (a, b, kinds) {
  let best = null, bt = 1e9;
  const test = (A, kind, len, rad, yc) => {
    const s = A.M.root.scale.x, c = Math.sin(A.yaw), co = Math.cos(A.yaw);
    const y = A.M.root.position.y + yc * s;
    const p0 = [A.x - c * len * s, y, A.z - co * len * s], p1 = [A.x + c * len * s, y, A.z + co * len * s];
    const r = segSeg(a, b, p0, p1);
    if (r.d < rad * s && r.t < bt) { bt = r.t; best = { A, kind, t: r.t, at: r.pa }; }
  };
  if (!kinds || kinds.includes('deer')) for (const D of this.deer) if (!D.dead) test(D, 'deer', 0.55, 0.42, 1.05);
  if (!kinds || kinds.includes('hare')) for (const H of this.hares) if (!H.dead) test(H, 'hare', 0.12, 0.2, 0.2);
  if (this.predHit) { const h = this.predHit(a, b, bt); if (h) best = h; }
  return best;
};
// blessure : un lièvre meurt sur le coup ; un cerf touché au corps s'enfuit en saignant puis s'effondre
Fauna.prototype.wound = function (h, power = 1) {
  const A = h.A;
  if (h.kind === 'hare') { this.kill(A, 'hare'); return 'dead'; }
  if (h.kind === 'deer') {
    for (let i = 0; i < 5; i++) this.drip(A.x + (this.R() - 0.5) * 0.8, A.z + (this.R() - 0.5) * 0.8, 1.4);
    if (A.wounded || power > 1.5) { this.kill(A, 'deer'); return 'dead'; }
    A.wounded = true; A.woundT0 = A.woundT = 7 + this.R() * 9; A.bleedT = 0;
    A.state = 'flee'; A.t = 30; A.fleeFrom = h.from || A.fleeFrom || { x: A.x + 10, z: A.z };
    this.events.push({ t: 'deerflee', x: A.x, z: A.z });
    // le reste de la harde détale aussi
    for (const D of this.deer) if (D !== A && !D.dead && D.herd === A.herd) { D.state = 'flee'; D.t = 8 + this.R() * 4; D.fleeFrom = A.fleeFrom; }
    return 'wounded';
  }
  if (this.predWound) return this.predWound(h, power);
  return null;
};
Fauna.prototype.kill = function (A, kind) {
  if (A.dead) return;
  A.dead = true; A.kind = kind; A.deadT = 0; A.speed = 0; A.side = this.R() < 0.5 ? -1 : 1;
  A.y0 = A.M.root.position.y;
  for (let i = 0; i < (kind === 'deer' ? 6 : 2); i++) this.drip(A.x + (this.R() - 0.5) * 0.6, A.z + (this.R() - 0.5) * 0.6, kind === 'deer' ? 2.2 : 1);
  this.events.push({ t: 'kill', kind, x: A.x, z: A.z });
};
// animal mort : les pattes cèdent, le corps bascule sur le flanc, un dernier soubresaut
Fauna.prototype.updDead = function (A, dt) {
  const M = A.M; A.deadT += dt;
  // effondrement : les antérieurs cèdent d'abord (genoux), puis le corps roule sur le flanc autour de la colonne
  const k = clamp((A.deadT - 0.15) / 1.0, 0, 1), e = k < 1 ? (k < 0.7 ? Math.pow(k / 0.7, 2) * 0.9 : 0.9 + 0.1 * Math.sin((k - 0.7) / 0.3 * Math.PI / 2)) : 1;
  const h = this.world.height(A.x, A.z), s = M.root.scale.x;
  const P = DEAD_POSE[A.kind] || DEAD_POSE.deer;
  const H = P.h * s, rest = P.rest * s;
  const th = A.side * e * P.roll;
  // position du centre du corps : de debout à couché, au même point du sol
  const ox = -Math.sin(th) * H, oy = Math.cos(th) * H;
  const cy = lerp((A.y0 !== undefined ? A.y0 : h) + H, h + rest, e);
  A.cy = cy;
  M.root.position.set(A.x - ox * Math.cos(A.yaw), cy - oy, A.z + ox * Math.sin(A.yaw));
  M.root.rotation.set(0, A.yaw, th);
  if (A.kind === 'bear') { A.rear = lerp(A.rear || 0, 0, 1 - Math.exp(-dt * 6)); M.body.rotation.x = A.rear * 1.18; } else M.body.rotation.x = 0;
  if (M.jaw) M.jaw.rotation.x = lerp(M.jaw.rotation.x, 0.22, 1 - Math.exp(-dt * 3));
  if (M.legs) {
    const kk = 1 - Math.exp(-dt * 6);
    M.legs.forEach((L, i) => {
      // pattes repliées en désordre, un antérieur tendu
      L.hip.rotation.x = lerp(L.hip.rotation.x, (L.front ? (i % 2 ? -0.9 : -0.2) : (i % 2 ? 0.9 : 0.35)), kk);
      L.knee.rotation.x = lerp(L.knee.rotation.x, L.front ? (i % 2 ? -1.1 : -0.2) : (i % 2 ? 1.0 : 0.3), kk);
    });
    // dernier soubresaut d'une patte arrière
    if (A.deadT > 1.4 && A.deadT < 2.3) M.legs[2].hip.rotation.x += Math.sin(A.deadT * 38) * 0.06 * (2.3 - A.deadT);
  }
  if (M.neck) M.neck.rotation.x = lerp(M.neck.rotation.x, P.neck, 1 - Math.exp(-dt * 3));
  if (M.head) M.head.rotation.x = lerp(M.head.rotation.x, 0.3, 1 - Math.exp(-dt * 3));
  if (M.tail && A.kind === 'wolf') M.tail.rotation.x = lerp(M.tail.rotation.x, 0.2, 1 - Math.exp(-dt * 3));
};
// hauteur du centre du corps debout (h), couché sur le flanc (rest), angle de roulis, port de tête
const DEAD_POSE = {
  deer: { h: 1.05, rest: 0.3, roll: 1.42, neck: -0.2 },
  wolf: { h: 0.72, rest: 0.2, roll: 1.45, neck: -0.1 },
  bear: { h: 1.0, rest: 0.48, roll: 1.3, neck: 0.1 },
  hare: { h: 0.2, rest: 0.08, roll: 1.5, neck: 0 },
};
// carcasse visée (à dépecer ou à ramasser)
Fauna.prototype.carcassTarget = function (eye, dir, reach = 2.8) {
  let best = null, bd = reach;
  for (const A of [...this.deer, ...this.hares, ...(this.preds ? this.preds.list : [])]) {
    if (!A.dead || A.deadT < 0.8) continue;
    const y = A.cy !== undefined ? A.cy : A.M.root.position.y + 0.3;
    const ox = A.x - eye.x, oy = y - eye.y, oz = A.z - eye.z, t = ox * dir.x + oy * dir.y + oz * dir.z;
    if (t < 0 || t > reach + 1) continue;
    const d = Math.hypot(eye.x + dir.x * t - A.x, eye.y + dir.y * t - y, eye.z + dir.z * t - A.z);
    if (d < (A.kind === 'hare' ? 0.45 : A.kind === 'wolf' ? 0.8 : A.kind === 'bear' ? 1.3 : 1.0) && t < bd) { bd = t; best = A; }
  }
  return best;
};
Fauna.prototype.removeCarcass = function (A) {
  this.scene.remove(A.M.root);
  const i = this.deer.indexOf(A); if (i >= 0) this.deer.splice(i, 1);
  const j = this.hares.indexOf(A); if (j >= 0) this.hares.splice(j, 1);
  if (this.preds) this.preds.remove(A);
};
// distance minimale entre deux segments (a0a1 en tableaux ou Vector3, b0b1 en tableaux)
function segSeg(a0, a1, b0, b1) {
  const ax = a0.x !== undefined ? a0.x : a0[0], ay = a0.y !== undefined ? a0.y : a0[1], az = a0.z !== undefined ? a0.z : a0[2];
  const ux = (a1.x !== undefined ? a1.x : a1[0]) - ax, uy = (a1.y !== undefined ? a1.y : a1[1]) - ay, uz = (a1.z !== undefined ? a1.z : a1[2]) - az;
  const vx = b1[0] - b0[0], vy = b1[1] - b0[1], vz = b1[2] - b0[2];
  const wx = ax - b0[0], wy = ay - b0[1], wz = az - b0[2];
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, D = a * c - b * b;
  let sc, tc;
  if (D < 1e-8) { sc = 0; tc = c > 1e-8 ? e / c : 0; } else { sc = (b * e - c * d) / D; tc = (a * e - b * d) / D; }
  sc = clamp(sc, 0, 1); tc = clamp(tc, 0, 1);
  // recalcul de sc pour tc borné
  if (c > 1e-8) { sc = clamp((b * tc - d) / Math.max(a, 1e-8), 0, 1); }
  const px = ax + ux * sc - (b0[0] + vx * tc), py = ay + uy * sc - (b0[1] + vy * tc), pz = az + uz * sc - (b0[2] + vz * tc);
  return { d: Math.hypot(px, py, pz), t: sc, pa: [ax + ux * sc, ay + uy * sc, az + uz * sc] };
}
export { segSeg };
