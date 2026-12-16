// WILDERNESS — la maison et ce qu'on y fait vivre : claie de séchage (la viande sèche au vent et fume au-dessus
// d'un feu), coffre partagé, porte qui s'ouvre et se ferme, collets relevés chaque jour, potager, cheminée.
// Chaque objet a un état synchronisé entre les deux joueurs (évènements réseau) et sauvegardé avec le monde.
import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from './noise.js';
import { itemModel, ITEMS } from './items.js';
import { L_NEAR } from './terrain.js';
import { seasonOf } from './sky.js';

// teinte multipliée sur la texture de viande : crue, séchée-fumée (brun profond, vernissé), avariée (verdâtre)
const MEAT_RAW = new THREE.Color(0xffffff), MEAT_DRY = new THREE.Color(0x6a4636), MEAT_ROT = new THREE.Color(0x7d8a58);
const RACK_MAX = 12, CHEST_MAX = 24;
const PLANTS = { baies: { name: 'myrtilles', days: 4, yield: 4 }, fibres: { name: 'orties', days: 2, yield: 4 }, champignon: { name: 'cèpes', days: 3, yield: 3 } };

export class Home {
  constructor(game) {
    this.g = game;
    this.racks = new Map(); this.chests = new Map(); this.doors = new Map(); this.snares = new Map(); this.gardens = new Map();
    this.stripGeo = stripGeometry(); this.meatTex = meatTexture();
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.R = mulberry32(991);
    // ortie de potager : tiges et paires de feuilles dentelées (vue de près, l'herbe du monde ne suffit pas)
    this.nettleGeo = nettleGeometry(); this.nettleMats = [new THREE.MeshStandardMaterial({ color: 0x4d6b2c, roughness: 0.85 }), new THREE.MeshStandardMaterial({ map: nettleLeafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 })];
    this.liveTint = new THREE.Color(1, 1, 1); this.deadTint = new THREE.Color(0.55, 0.42, 0.28);   // gel : feuilles roussies
  }
  // ------------------------------------------------------------------ cycle de vie des pièces
  attach(S) {
    const id = S.id;
    if (S.type === 'claie' && !this.racks.has(id)) this.racks.set(id, { S, strips: [], meshes: [] });
    if (S.type === 'coffre' && !this.chests.has(id)) this.chests.set(id, { S, items: [], lid: 0, open: 0 });
    if (S.type === 'porte' && !this.doors.has(id)) {
      const D = { S, open: false, a: 0 };
      // battant : planches de bûches fendues, gonds côté gauche ; il bloque le passage quand il est fermé
      const leaf = new THREE.Group(); leaf.position.set(-0.42, 0, 0.0); S.g.add(leaf);
      const plank = new THREE.MeshStandardMaterial({ color: 0x7b5a3c, roughness: 0.9 });
      for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.165, 1.78, 0.05), plank); p.position.set(0.09 + i * 0.168, 0.92, 0); p.rotation.z = (this.R() - 0.5) * 0.01; p.castShadow = true; p.receiveShadow = true; leaf.add(p); }
      for (const y of [0.35, 1.5]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.04), plank); b.position.set(0.42, y, 0.045); b.castShadow = true; leaf.add(b); }
      const diag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.3, 0.035), plank); diag.position.set(0.42, 0.92, 0.05); diag.rotation.z = 0.62; leaf.add(diag);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 12), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 })); handle.position.set(0.74, 1.0, 0.08); leaf.add(handle);
      leaf.traverse(o => o.layers.set(L_NEAR));
      D.leaf = leaf;
      D.col = { x: 0, z: 0, hx: 0.42, hz: 0.07, y0: -0.3, y1: 1.85, door: true };
      S.frame.cols.push(D.col);
      this.doors.set(id, D);
    }
    if (S.type === 'collet' && !this.snares.has(id)) this.snares.set(id, { S, caught: 0, set: true, check: this.g.time });
    if (S.type === 'potager' && !this.gardens.has(id)) this.gardens.set(id, { S, plots: [null, null, null, null], meshes: [] });
    if (S.type === 'cheminee') {
      // la cheminée est un vrai feu : les flammes dans l'âtre, la fumée sort en haut du conduit
      const c = Math.cos(S.rot), s = Math.sin(S.rot), hx = S.x + s * 0.1, hz = S.z + c * 0.1;
      const F = this.g.fires.create(id, hx, S.y + 0.42, hz, {});
      F.hearth = true;
      F.grp.children.forEach((o, i) => { if (i < 10) o.visible = false; });   // pas de cercle de pierres dans l'âtre
      F.smoke.pts.position.set(s * 0.2, 2.95, c * 0.2);   // en haut du conduit
    }
  }
  detach(id) {
    const R = this.racks.get(id); if (R) { for (const m of R.meshes) R.S.g.remove(m); this.racks.delete(id); }
    const P = this.gardens.get(id); if (P) for (const m of P.meshes) { this.g.scene.remove(m); m.dispose(); }
    this.chests.delete(id); this.doors.delete(id); this.snares.delete(id); this.gardens.delete(id);
  }
  // ------------------------------------------------------------------ claie
  hang(id) {
    const R = this.racks.get(id), g = this.g; if (!R) return;
    let n = 0;
    for (const k of ['viande', 'poisson']) while (R.strips.length < RACK_MAX && g.inv.count(k)) { g.inv.remove(k, 1); R.strips.push({ k, p: 0, rot: 0 }); n++; }
    if (!n) { g.ui.toast(R.strips.length >= RACK_MAX ? 'La claie est pleine' : 'Rien à suspendre'); return; }
    g.hands.play('pickup2'); g.audio.rustle();
    g.ui.toast(n + ' lanière' + (n > 1 ? 's' : '') + ' suspendue' + (n > 1 ? 's' : '') + (g.nearFire(4) ? ' — au-dessus du feu, elles vont fumer' : ' — elles sècheront au vent'));
    g.milestone('rack', 'J’ai découpé la viande en fines lanières et je les ai pendues à la claie. Avec la fumée, elles tiendront l’hiver.');
    this.layoutRack(R); this.emitRack(id);
  }
  unhang(id) {
    const R = this.racks.get(id), g = this.g; if (!R) return;
    const keep = [];
    let got = 0;
    for (const st of R.strips) {
      if (st.rot >= 1) { got++; continue; }   // gâtée : jetée
      const out = st.p >= 1 ? (st.k === 'poisson' ? 'viandeS' : 'viandeS') : st.k;
      if (g.inv.canCarry(out, 1)) { g.inv.add(out, 1, g.time); g.ui.gain(out, 1); got++; } else keep.push(st);
    }
    R.strips = keep;
    if (got) { g.hands.play('pickup2'); g.audio.rustle(); }
    this.layoutRack(R); this.emitRack(id);
  }
  emitRack(id) { const R = this.racks.get(id); this.g.net.emit(['rack', id, R.strips.map(s => [s.k === 'poisson' ? 1 : 0, +s.p.toFixed(3), +s.rot.toFixed(3)])]); }
  setRack(id, arr) { const R = this.racks.get(id); if (!R) return; R.strips = arr.map(([k, p, rot]) => ({ k: k ? 'poisson' : 'viande', p, rot })); this.layoutRack(R); }
  layoutRack(R) {
    for (const m of R.meshes) { R.S.g.remove(m); m.material.dispose(); }
    R.meshes = [];
    R.strips.forEach((st, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.meatTex, roughness: 0.5, side: THREE.DoubleSide });
      const m = new THREE.Mesh(this.stripGeo, mat);
      const row = i % 2, col = Math.floor(i / 2);
      m.position.set(-0.8 + col * 0.29 + row * 0.12, row ? 1.25 : 1.66, row ? 0.17 : 0);
      m.rotation.y = (this.R() - 0.5) * 0.6;
      m.castShadow = true; m.layers.set(L_NEAR);
      m.userData.ph = this.R() * 6.28;
      R.S.g.add(m); R.meshes.push(m);
    });
    this.paintRack(R);
  }
  paintRack(R) {
    R.strips.forEach((st, i) => {
      const m = R.meshes[i]; if (!m) return;
      const c = m.material.color.copy(MEAT_RAW).lerp(MEAT_DRY, clamp(st.p, 0, 1));
      if (st.rot > 0.3) c.lerp(MEAT_ROT, clamp((st.rot - 0.3) / 0.7, 0, 1));
      m.material.roughness = lerp(0.35, 0.85, st.p);
      const sh = lerp(1, 0.72, st.p); m.scale.set(sh, lerp(1, 0.86, st.p), sh);   // la viande se rétracte en séchant
    });
  }
  racksList() { return [...this.racks.values()].map(R => ({ id: R.S.id, x: R.S.x, z: R.S.z, meat: R.strips.length, R })); }
  raid(r) {
    const R = r.R || this.racks.get(r.id); if (!R) return;
    R.strips = []; this.layoutRack(R); this.emitRack(R.S.id);
    R.S.g.rotation.z = 0.12; // la claie a été bousculée
    this.g.write('L’ours a dévasté la claie. Toute la viande a disparu ; il reste des traces de griffes sur les perches.');
  }
  // ------------------------------------------------------------------ coffre
  emitChest(id) { const C = this.chests.get(id); this.g.net.emit(['chest', id, C.items]); }
  setChest(id, items) { const C = this.chests.get(id); if (C) C.items = items; if (this.g.ui.chestId === id) this.g.ui.render(); }
  put(id, slot, n) {
    const C = this.chests.get(id), g = this.g; if (!C) return;
    const it = ITEMS[slot.id];
    if (!C.items.find(e => e.id === slot.id && !it.tool) && C.items.length >= CHEST_MAX) { g.ui.toast('Le coffre est plein'); return; }
    n = Math.min(n, slot.n);
    if (it.tool) { g.inv.removeSlot(slot); C.items.push({ id: slot.id, n: 1, dur: slot.dur }); if (g.held === slot.id && !g.inv.count(slot.id)) g.equip(null); }
    else {
      g.inv.remove(slot.id, n);
      const e = C.items.find(e => e.id === slot.id); if (e) e.n += n; else C.items.push({ id: slot.id, n, t: slot.t });
    }
    g.audio.rustle(); this.emitChest(id);
  }
  take(id, i, n) {
    const C = this.chests.get(id), g = this.g; if (!C) return;
    const e = C.items[i]; if (!e) return;
    let k = 0;
    while (k < Math.min(n, e.n) && g.inv.canCarry(e.id, 1)) {
      g.inv.add(e.id, 1, e.t !== undefined ? e.t : g.time);
      if (e.dur !== undefined) { const sl = g.inv.slots[g.inv.slots.length - 1]; if (sl.id === e.id) sl.dur = e.dur; }
      k++;
    }
    if (!k) { g.ui.toast('Ton sac est trop lourd'); return; }
    e.n -= k; if (e.n <= 0) C.items.splice(i, 1);
    g.audio.rustle(); this.emitChest(id);
  }
  // ------------------------------------------------------------------ porte
  toggleDoor(id, v) {
    const D = this.doors.get(id); if (!D) return;
    D.open = v === undefined ? !D.open : !!v;
    if (v === undefined) { this.g.net.emit(['door', id, D.open ? 1 : 0]); this.g.audio.creak(0); }
  }
  // ------------------------------------------------------------------ collets
  snareAt(S) { return this.snares.get(S.id); }
  checkSnare(id) {
    const N = this.snares.get(id), g = this.g; if (!N) return;
    if (N.caught === 1) {
      if (!g.inv.canCarry('lievre', 1)) { g.ui.toast('Ton sac est trop lourd'); return; }
      g.give('lievre', 1); g.hands.play('pickup'); g.audio.rustle();
      g.milestone('snare', 'Un lièvre dans le collet, au petit matin. Le piège a travaillé pendant que je dormais.');
    } else if (N.caught === 2) g.ui.toast('Le lièvre a été mangé par un renard. Relève tes collets plus souvent.');
    N.caught = 0; N.set = true; N.check = g.time;
    g.net.emit(['snare', id, 0]); this.layoutSnare(N);
  }
  layoutSnare(N) {
    if (N.hare) { N.S.g.remove(N.hare); N.hare = null; }
    if (N.caught === 1) { const h = itemModel('lievre'); h.position.set(0.25, 0.08, 0.1); h.rotation.set(0, 1.2, 1.3); h.traverse(o => o.layers.set(L_NEAR)); N.S.g.add(h); N.hare = h; }
    const noose = N.S.g.userData.noose; if (noose) noose.scale.setScalar(N.caught ? 0.4 : 1);
  }
  // ------------------------------------------------------------------ potager
  plant(id, item) {
    const P = this.gardens.get(id), g = this.g; if (!P) return;
    const i = P.plots.findIndex(p => !p); if (i < 0) { g.ui.toast('Le potager est plein'); return; }
    if (seasonOf(g.time) === 3) { g.ui.toast('La terre est gelée : rien ne poussera avant le printemps'); return; }
    g.inv.remove(item, 1);
    P.plots[i] = { k: item, t0: g.time, w: 0.6, grow: 0 };
    g.hands.play('pickup2'); g.audio.rustle();
    g.milestone('garden', 'J’ai repiqué quelques plants sauvages dans la terre retournée. Il faudra arroser.');
    this.emitGarden(id); this.layoutGarden(P);
  }
  water(id) {
    const P = this.gardens.get(id), g = this.g; if (!P || !g.inv.count('potEau')) return;
    g.inv.remove('potEau', 1); g.inv.add('pot', 1, g.time);
    for (const p of P.plots) if (p) p.w = 1;
    g.audio.splash(0.5); g.hands.play('pickup');
    this.emitGarden(id);
  }
  harvest(id) {
    const P = this.gardens.get(id), g = this.g; if (!P) return;
    let n = 0;
    P.plots.forEach((p, i) => { if (p && p.grow >= 1) { g.give(p.k, PLANTS[p.k].yield + (p.f ? 1 : 0)); n++; P.plots[i] = { k: p.k, t0: g.time, w: p.w * 0.5, grow: 0.35 }; } });
    if (n) { g.hands.play('pickup2'); g.audio.rustle(); this.emitGarden(id); this.layoutGarden(P); }
  }
  emitGarden(id) { const P = this.gardens.get(id); this.g.net.emit(['garden', id, P.plots]); }
  setGarden(id, plots) { const P = this.gardens.get(id); if (!P) return; P.plots = plots; this.layoutGarden(P); }
  layoutGarden(P) {
    // les mêmes buissons de myrtilles, orties et cèpes que dans la nature (géométries et matériaux partagés) ;
    // leurs shaders lisent la position monde dans la matrice d'instance : on les pose donc dans la scène, en monde
    const veg = this.g.veg, scene = this.g.scene;
    for (const m of P.meshes) { scene.remove(m); m.dispose(); }
    P.meshes = [];
    if (!veg || !veg.pickInst) return;
    P.S.g.updateMatrixWorld(true);
    const W = P.S.g.matrixWorld, R = mulberry32(P.S.id.length * 977 + 13);
    const per = { baies: [], fibres: [], champignon: [], berries: [] }, dead = new Set();
    const put = (arr, lx, ly, lz, sc, yaw, isDead) => {
      this._q.setFromAxisAngle(this._v.set(0, 1, 0), yaw);
      this._m.compose(this._v.set(lx, ly, lz), this._q, this._s.set(sc, sc * (isDead ? 0.55 : 1), sc));
      arr.push(this._m2.multiplyMatrices(W, this._m).clone()); if (isDead) dead.add(arr.length - 1 + ':' + (arr === per.baies ? 'b' : arr === per.fibres ? 'f' : 'c'));
    };
    P.plots.forEach((p, i) => {
      if (!p) return;
      const cx = -0.6 + (i % 2) * 1.2, cz = -0.3 + Math.floor(i / 2) * 0.6, k = clamp(p.grow, 0.12, 1), y = 0.2;
      if (p.k === 'baies') { put(per.baies, cx, y, cz, 0.55 * k, R() * 6.28, p.dead); if (!p.dead && p.grow >= 1) put(per.berries, cx, y, cz, 0.55, R() * 6.28, false); }
      else if (p.k === 'fibres') for (let j = 0; j < 2; j++) put(per.fibres, cx + (j - 0.5) * 0.2, y, cz + (R() - 0.5) * 0.12, k * (0.85 + R() * 0.3), R() * 6.28, p.dead);
      else for (let j = 0; j < 4; j++) { const a = j * 1.6 + R(); put(per.champignon, cx + Math.cos(a) * 0.12, y, cz + Math.sin(a) * 0.1, 0.9 * k * (0.7 + R() * 0.5), R() * 6.28, p.dead); }
    });
    const mk = (arr, geo, mat, tag, shadow) => {
      if (!arr.length) return;
      const m = new THREE.InstancedMesh(geo, mat, arr.length);
      arr.forEach((mx, j) => { m.setMatrixAt(j, mx); if (tag) m.setColorAt(j, dead.has(j + ':' + tag) ? this.deadTint : this.liveTint); });
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.layers.set(L_NEAR);
      scene.add(m); P.meshes.push(m);
    };
    mk(per.baies, veg.pickInst.baies.geometry, veg.pickInst.baies.material, 'b', true);
    mk(per.fibres, this.nettleGeo, this.nettleMats, 'f', true);
    mk(per.champignon, veg.pickInst.champignon.geometry, veg.pickInst.champignon.material, 'c', true);
    mk(per.berries, veg.berryGeo, veg.berryInst.material, null, false);
  }
  // ------------------------------------------------------------------ simulation (temps de jeu)
  update(dt, gdt, env) {
    const g = this.g;
    // claies : séchage au vent et au soleil, fumage au-dessus d'un feu, pluie qui ralentit et fait pourrir
    for (const R of this.racks.values()) {
      if (!R.strips.length) continue;
      const S = R.S, sheltered = g.build.sheltered(S.x, S.y + 1.2, S.z);
      let smoke = 0;
      for (const F of g.fires.list.values()) if (F.lit && F.pow > 0.2) { const d = Math.hypot(F.x - S.x, F.z - S.z); if (d < 3.2) smoke = Math.max(smoke, F.pow * (1 - d / 3.2)); }
      const wet = env.rain * (sheltered ? 0.1 : 1);
      // ~2 jours au vent sec, ~10 h dans la fumée ; la pluie arrête tout
      const rate = (1 / (2 * 86400)) * (0.6 + env.sun * 0.6 + env.wind * 0.4) * (1 - wet * 0.9) + smoke * (1 / (10 * 3600));
      let changed = false;
      for (const st of R.strips) {
        if (st.p < 1) { st.p = Math.min(1, st.p + rate * gdt); if (st.p >= 1) changed = true; }
        // la fumée et le séchage protègent ; une lanière humide et crue pourrit en un jour et demi
        if (st.p < 1) st.rot = Math.min(1, st.rot + gdt * (1 - st.p) * (1 + wet) * (1 - smoke * 0.8) / (1.5 * 86400));
      }
      // balancement au vent
      const t = performance.now() / 1000;
      R.meshes.forEach((m) => { m.rotation.x = Math.sin(t * 1.7 + m.userData.ph) * 0.08 * (0.3 + env.wind); m.rotation.z = Math.sin(t * 1.3 + m.userData.ph * 2) * 0.05 * (0.3 + env.wind); });
      R.paintT = (R.paintT || 0) + dt;
      if (R.paintT > 1 || changed) { R.paintT = 0; this.paintRack(R); }
    }
    // portes : le battant pivote sur ses gonds, rebond amorti, la collision suit
    for (const D of this.doors.values()) {
      const target = D.open ? -1.75 : 0;
      D.v = (D.v || 0) + ((target - D.a) * 40 - (D.v || 0) * 9) * Math.min(dt, 0.05);
      D.a += D.v * Math.min(dt, 0.05);
      D.leaf.rotation.y = D.a;
      D.col.hz = D.open ? -1 : 0.07; // ouverte : plus de collision
      D.col.hx = D.open ? -1 : 0.42;
    }
    // coffres : couvercle animé quand on regarde dedans
    for (const C of this.chests.values()) {
      const lid = C.S.g.userData.lid; if (!lid) continue;
      C.open = lerp(C.open, g.ui.chestId === C.S.id ? 1 : 0, 1 - Math.exp(-dt * 6));
      lid.rotation.x = -C.open * 1.6;
    }
    // collets : un lièvre de temps en temps là où ils passent (lisières, prairies), plus la nuit
    this.snareT = (this.snareT || 0) + gdt;
    if (this.snareT > 1800) {
      const hours = this.snareT / 3600; this.snareT = 0;
      for (const N of this.snares.values()) {
        if (N.caught === 1 && g.time - N.caughtAt > 30 * 3600) { N.caught = 2; this.layoutSnare(N); continue; }
        if (N.caught || !this.isHost()) continue;
        const f = g.world.forest(N.S.x, N.S.z, N.S.y, 0.1);
        const edge = 1 - Math.abs(f - 0.4) * 1.6;                 // la lisière est leur chemin
        const p = 0.045 * clamp(edge, 0.15, 1) * (env.night > 0.5 ? 1.6 : 0.7) * hours;
        if (this.R() < p) { N.caught = 1; N.caughtAt = g.time; g.net.emit(['snare', N.S.id, 1, Math.round(g.time)]); this.layoutSnare(N); }
      }
    }
    // potager : croissance quand il fait doux et que la terre est humide ; le gel tue
    for (const P of this.gardens.values()) {
      let changed = false;
      const winter = seasonOf(g.time) === 3;
      for (const p of P.plots) {
        if (!p || p.dead) continue;
        if (winter || env.air < -2) { p.dead = true; changed = true; continue; }
        p.w = clamp(p.w + (env.rain * (g.build.sheltered(P.S.x, P.S.y + 1, P.S.z) ? 0 : 1) * 3 - 0.5) * gdt / 86400, 0, 1);
        const before = p.grow;
        const k = smooth01(env.air, 4, 16) * (p.w > 0.15 ? 1 : 0.1) * (p.f ? 1.7 : 1);   // terre amendée : pousse plus vite
        p.grow = Math.min(1, p.grow + gdt * k / (PLANTS[p.k].days * 86400));
        if (Math.floor(before * 8) !== Math.floor(p.grow * 8)) changed = true;
      }
      if (changed) this.layoutGarden(P);
    }
  }
  isHost() { const n = this.g.net; return n.mode === 'solo' || n.hosting || !n.peers.size; }
  // ------------------------------------------------------------------ réseau et sauvegarde
  onNet(e) {
    switch (e[0]) {
      case 'rack': this.setRack(e[1], e[2]); return true;
      case 'chest': this.setChest(e[1], e[2]); return true;
      case 'door': this.toggleDoor(e[1], e[2]); this.g.audio.creak(0); return true;
      case 'snare': { const N = this.snares.get(e[1]); if (N) { N.caught = e[2]; if (e[3]) N.caughtAt = e[3]; this.layoutSnare(N); } return true; }
      case 'garden': this.setGarden(e[1], e[2]); return true;
    }
    return false;
  }
  save() {
    return {
      racks: [...this.racks.values()].filter(R => R.strips.length).map(R => [R.S.id, R.strips.map(s => [s.k === 'poisson' ? 1 : 0, +s.p.toFixed(3), +s.rot.toFixed(3)])]),
      chests: [...this.chests.values()].filter(C => C.items.length).map(C => [C.S.id, C.items]),
      doors: [...this.doors.values()].filter(D => D.open).map(D => D.S.id),
      snares: [...this.snares.values()].filter(N => N.caught).map(N => [N.S.id, N.caught, Math.round(N.caughtAt || 0)]),
      gardens: [...this.gardens.values()].filter(P => P.plots.some(Boolean)).map(P => [P.S.id, P.plots]),
    };
  }
  load(H) {
    if (!H) return;
    for (const [id, a] of H.racks || []) this.setRack(id, a);
    for (const [id, items] of H.chests || []) this.setChest(id, items);
    for (const id of H.doors || []) { const D = this.doors.get(id); if (D) { D.open = true; D.a = -1.75; } }
    for (const [id, c, t] of H.snares || []) { const N = this.snares.get(id); if (N) { N.caught = c; N.caughtAt = t; this.layoutSnare(N); } }
    for (const [id, plots] of H.gardens || []) this.setGarden(id, plots);
  }
}
// lanière de viande : ruban épais, plus large en haut, légèrement vrillé et cintré par son propre poids
function stripGeometry() {
  const g = new THREE.BoxGeometry(0.085, 0.42, 0.014, 1, 8, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = 0.5 - y / 0.4;            // 0 en haut, 1 en bas
    const w = 1 - t * 0.3, tw = t * 0.45;              // s'affine et se vrille un peu vers le bas
    const x = p.getX(i) * w, z = p.getZ(i);
    p.setXYZ(i, x * Math.cos(tw) - z * Math.sin(tw), y + (t > 0.97 ? Math.sin(x * 70) * 0.01 : 0), x * Math.sin(tw) + z * Math.cos(tw) + Math.sin(t * Math.PI) * 0.014);
  }
  g.translate(0, -0.2, 0); g.computeVertexNormals();
  return g;
}
// texture de muscle : fibres longitudinales, persillé de gras, bords plus sombres
function meatTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d'), R = mulberry32(4242);
  const gr = x.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, '#5a1712'); gr.addColorStop(0.25, '#8a2a20'); gr.addColorStop(0.5, '#9a3226'); gr.addColorStop(0.75, '#86281f'); gr.addColorStop(1, '#52140f');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 90; i++) {                       // fibres
    const px = R() * 64, l = 30 + R() * 120, py = R() * 256;
    x.strokeStyle = R() < 0.5 ? 'rgba(40,6,4,0.35)' : 'rgba(170,70,55,0.3)'; x.lineWidth = 0.6 + R();
    x.beginPath(); x.moveTo(px, py); x.bezierCurveTo(px + (R() - 0.5) * 6, py + l * 0.3, px + (R() - 0.5) * 6, py + l * 0.6, px + (R() - 0.5) * 4, py + l); x.stroke();
  }
  for (let i = 0; i < 14; i++) {                       // gras persillé
    const px = R() * 64, py = R() * 256;
    x.fillStyle = `rgba(236,214,190,${0.35 + R() * 0.4})`;
    x.beginPath(); x.ellipse(px, py, 1 + R() * 3, 4 + R() * 14, (R() - 0.5) * 0.4, 0, 6.29); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// ortie : 3 tiges, 5 nœuds de 2 feuilles opposées, chaque paire tournée d'un quart de tour (feuilles décussées)
function nettleGeometry() {
  const R = mulberry32(77), stems = [], leaves = [];
  const add = (arr, geo, m) => { geo.applyMatrix4(m); arr.push(geo.toNonIndexed()); };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  for (let k = 0; k < 3; k++) {
    const bx = (R() - 0.5) * 0.12, bz = (R() - 0.5) * 0.12, h = 0.42 + R() * 0.2, lean = (R() - 0.5) * 0.15;
    const st = new THREE.CylinderGeometry(0.0045, 0.0075, h, 5); st.translate(0, h / 2, 0);
    m.compose(v.set(bx, 0, bz), q.setFromEuler(e.set(lean, 0, lean * 0.7)), sc.set(1, 1, 1)); add(stems, st, m);
    const ph = R() * 3;
    for (let n = 0; n < 5; n++) {
      const t = (n + 1) / 5.6, y = 0.08 + t * (h - 0.08), s = 1 - t * 0.5;
      for (const side of [-1, 1]) {
        const lf = new THREE.PlaneGeometry(0.075 * s, 0.12 * s, 1, 3); lf.translate(0, 0.06 * s, 0);
        // la feuille se courbe vers le bas en s'éloignant de la tige
        const lp = lf.attributes.position; for (let i = 0; i < lp.count; i++) { const yy = lp.getY(i); lp.setZ(i, lp.getZ(i) - yy * yy * 6 * s); }
        const a = ph + n * Math.PI / 2 + (side > 0 ? 0 : Math.PI);
        m.compose(v.set(bx + Math.sin(lean) * y, y, bz + Math.sin(lean * 0.7) * y), q.setFromEuler(e.set(-1.0 - R() * 0.25, a, 0, 'YXZ')), sc.set(1, 1, 1)); add(leaves, lf, m);
      }
    }
  }
  const out = new THREE.BufferGeometry(), pos = [], nor = [], uv = [];
  let nStem = 0;
  for (const [arr, isLeaf] of [[stems, false], [leaves, true]]) for (const g of arr) {
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    if (!isLeaf) nStem += g.attributes.position.count;
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeVertexNormals();
  out.addGroup(0, nStem, 0); out.addGroup(nStem, pos.length / 3 - nStem, 1);
  return out;
}
// feuille d'ortie : ovale pointu, bord en dents de scie, nervure médiane et nervures latérales
function nettleLeafTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 96;
  const x = c.getContext('2d');
  x.beginPath();
  const pts = 22;
  for (let i = 0; i <= pts; i++) {                     // bord droit, de la base à la pointe
    const t = i / pts, w = Math.sin(Math.PI * Math.pow(t, 0.75)) * 27 * (1 - t * 0.25), tooth = i % 2 ? 3.5 * (1 - t) : 0;
    x.lineTo(32 + w + tooth, 92 - t * 88);
  }
  for (let i = pts; i >= 0; i--) {
    const t = i / pts, w = Math.sin(Math.PI * Math.pow(t, 0.75)) * 27 * (1 - t * 0.25), tooth = i % 2 ? 3.5 * (1 - t) : 0;
    x.lineTo(32 - w - tooth, 92 - t * 88);
  }
  x.closePath();
  const gr = x.createLinearGradient(0, 96, 0, 0); gr.addColorStop(0, '#3e6326'); gr.addColorStop(1, '#53802f');
  x.fillStyle = gr; x.fill();
  x.save(); x.clip();
  x.strokeStyle = 'rgba(160,200,110,0.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(32, 94); x.lineTo(32, 6); x.stroke();
  x.lineWidth = 0.9; x.strokeStyle = 'rgba(150,190,100,0.4)';
  for (let i = 0; i < 7; i++) { const y = 84 - i * 11; for (const sd of [-1, 1]) { x.beginPath(); x.moveTo(32, y); x.quadraticCurveTo(32 + sd * 10, y - 6, 32 + sd * 22, y - 14); x.stroke(); } }
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${20 + Math.random() * 30},${50 + Math.random() * 40},15,0.18)`; x.fillRect(Math.random() * 64, Math.random() * 96, 1.5, 1.5); }
  x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function smooth01(v, a, b) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export { PLANTS };
