// WILDERNESS — chasse : épieu lancé (vol balistique, orientation selon la vitesse, impact dans l'animal,
// dans un tronc ou planté dans le sol), récupération de l'épieu avec son usure.
import * as THREE from 'three';
import { itemModel, ITEMS } from './items.js';
import { L_NEAR } from './terrain.js';
import { clamp } from './noise.js';

const UP = new THREE.Vector3(0, 1, 0);
const HALF = 0.95;           // demi-longueur de l'épieu (modèle de 1,9 m)

export class Spears {
  constructor(game) { this.g = game; this.list = []; this._q = new THREE.Quaternion(); this._d = new THREE.Vector3(); }
  // l'épieu quitte la main : position à hauteur d'épaule droite, vitesse selon l'élan
  throw(dur, power = 1) {
    const g = this.g, P = g.player, dir = P.dir(new THREE.Vector3());
    const wrap = new THREE.Group(), m = itemModel('epieu');
    m.position.y = -HALF; wrap.add(m);
    wrap.traverse(o => { o.layers.set(L_NEAR); if (o.isMesh) o.castShadow = true; });
    const right = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const p = new THREE.Vector3(P.pos.x, P.eyeY - 0.12, P.pos.z).addScaledVector(right, 0.22).addScaledVector(dir, 0.5);
    const speed = 19 + power * 5;
    let v = dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, 1.4, 0));
    // geste instinctif : si une bête est sous le réticule, le bras corrige la hauteur pour la distance
    // (on vise la bête, pas le point de chute) ; la course de l'animal, elle, reste à anticiper
    const aim = this.aimTarget(p, dir);
    if (aim) {
      const dx = aim.x - p.x, dz = aim.z - p.z, d = Math.hypot(dx, dz), dy = aim.y - p.y, g = 9.81, v2 = speed * speed;
      const disc = v2 * v2 - g * (g * d * d + 2 * dy * v2);
      if (disc > 0) {
        const th = Math.atan((v2 - Math.sqrt(disc)) / (g * d)), c = Math.cos(th);
        v = new THREE.Vector3(dx / d * speed * c, speed * Math.sin(th), dz / d * speed * c);
      }
    }
    if (P.vel) v.add(new THREE.Vector3(P.vel.x, 0, P.vel.z));
    wrap.position.copy(p); g.scene.add(wrap);
    this.list.push({ wrap, p, v, dur, t: 0, spin: (Math.random() - 0.5) * 0.4 });
    g.audio.whoosh(0.15);
  }
  // bête la plus proche dans un cône étroit autour du regard (≤ 38 m)
  aimTarget(p, dir) {
    const F = this.g.fauna;
    let best = null, bd = 38;
    const cands = [];
    for (const D of F.deer) if (!D.dead) cands.push([D, 1.05 * D.M.root.scale.x, 0.07]);
    for (const H of F.hares) if (!H.dead) cands.push([H, 0.2, 0.05]);
    if (F.preds) for (const A of F.preds.list) if (!A.dead) cands.push([A, A.kind === 'wolf' ? 0.7 : 1.1 + A.rear * 0.8, 0.07]);
    for (const [A, yc, cone] of cands) {
      const y = A.M.root.position.y + yc;
      const ox = A.x - p.x, oy = y - p.y, oz = A.z - p.z, d = Math.hypot(ox, oy, oz);
      if (d > bd || d < 1.5) continue;
      const cos = (ox * dir.x + oy * dir.y + oz * dir.z) / d;
      // cône : plus large de près ; tolère la chute apparente au-dessus de la cible
      if (cos > Math.cos(cone + 0.9 / d)) { bd = d; best = { x: A.x, y, z: A.z }; }
    }
    return best;
  }
  update(dt) {
    const g = this.g, W = g.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const S = this.list[i];
      // sous-pas : à 25 m/s, un pas de 1/60 s fait 40 cm, plus que le rayon d'un lièvre
      const steps = Math.max(1, Math.ceil(dt * S.v.length() / 0.3));
      const h = dt / steps;
      let done = false;
      for (let k = 0; k < steps && !done; k++) {
        const dirN = this._d.copy(S.v).normalize();
        const tip0 = S.p.clone().addScaledVector(dirN, HALF);
        S.v.y -= 9.81 * h; S.v.multiplyScalar(1 - 0.02 * h);
        S.p.addScaledVector(S.v, h); S.t += h;
        const dir1 = S.v.clone().normalize(), tip1 = S.p.clone().addScaledVector(dir1, HALF);
        // animaux
        const hit = g.fauna.hitTest(tip0, tip1);
        if (hit) { this.hitAnimal(S, hit, dir1); this.list.splice(i, 1); done = true; break; }
        // troncs
        const tr = this.trunkHit(tip1);
        if (tr) { this.stick(S, tip1, dir1, 0.18); this.list.splice(i, 1); done = true; g.audio.chop(0.1, 0.6); g.fx.chips(tip1.x, tip1.y, tip1.z, -dir1.x, -dir1.z, 6); break; }
        // eau : freinée, éclaboussure, puis coule
        const wl = W.waterLevel(tip1.x, tip1.z), gh = W.height(tip1.x, tip1.z);
        if (!S.wet && wl > gh + 0.1 && tip1.y < wl) { S.wet = true; S.v.multiplyScalar(0.25); g.fx.splash(tip1.x, wl, tip1.z, 18, 0.8); g.audio.splash(0.6); }
        // sol
        if (tip1.y < gh + 0.02) { this.stick(S, tip1, dir1, S.wet ? 0.05 : 0.28 * clamp(S.v.length() / 20, 0.3, 1)); this.list.splice(i, 1); done = true; if (!S.wet) { g.fx.dust(tip1.x, gh + 0.05, tip1.z, 6, 0.25, [0.45, 0.38, 0.3], 0.6); g.audio.thud(0); } break; }
        if (S.t > 6) { this.stick(S, new THREE.Vector3(S.p.x, gh, S.p.z), UP, 0.3); this.list.splice(i, 1); done = true; break; }
      }
      if (!done) {
        this._q.setFromUnitVectors(UP, this._d.copy(S.v).normalize());
        S.wrap.position.copy(S.p); S.wrap.quaternion.copy(this._q);
      }
    }
  }
  trunkHit(p) {
    const veg = this.g.veg;
    for (const c of veg.nearChunks(p.x, p.z, 3)) for (const t of c.trees) {
      if (veg.removed.has(t.id)) continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d < t.r * 0.9 && p.y > t.y - 0.2 && p.y < t.y + 9) return t;
    }
    return null;
  }
  // planté : la pointe s'enfonce de « depth », l'épieu devient un objet au sol ramassable, partagé avec le partenaire
  stick(S, tip, dir, depth) {
    const g = this.g;
    g.scene.remove(S.wrap);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    const c = tip.clone().addScaledVector(dir, -HALF + depth);       // centre de la hampe
    g.dropItems([{ id: 'epieu', n: 1, dur: S.dur, q: [+q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4), +q.w.toFixed(4)] }], c.x, c.y, c.z);
  }
  // dans l'animal : l'épieu reste fiché dans le corps (on le récupère en dépeçant)
  hitAnimal(S, hit, dir) {
    const g = this.g, A = hit.A;
    const res = g.fauna.wound({ ...hit, from: { x: g.player.pos.x, z: g.player.pos.z } }, 1);
    g.audio.thud(0); g.fx.dust(hit.at[0], hit.at[1], hit.at[2], 10, 0.35, [0.35, 0.05, 0.03], 0.8);
    const root = A.M.root; root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const at = new THREE.Vector3(hit.at[0], hit.at[1], hit.at[2]).addScaledVector(dir, -HALF + 0.35);
    S.wrap.position.copy(at); S.wrap.quaternion.setFromUnitVectors(UP, dir);
    S.wrap.updateMatrix(); S.wrap.applyMatrix4(inv);
    root.add(S.wrap);
    A.spears = (A.spears || []).concat([{ dur: S.dur, mesh: S.wrap }]);
    if (hit.kind === 'hare') g.ui.toast('Touché ! Le lièvre ne bouge plus.');
    else if (res === 'dead') g.ui.toast('Touché à mort.');
    else if (res === 'wounded') { g.ui.toast('Touché ! Il fuit en saignant : suis la trace de sang.'); g.milestone('wound_deer', 'Mon épieu s’est fiché dans le flanc d’un cerf. Il a bondi dans les arbres, laissant derrière lui des gouttes rouges sur la mousse.'); }
    else if (res === 'hurt') g.ui.toast('Touché !');
    g.events && g.events.push({ t: 'hit', kind: hit.kind, res });
    return res;
  }
}
