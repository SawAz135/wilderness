// WILDERNESS — tout se récolte : creuser la terre, le sable, le gravier, la glaise, la tourbe ; ramasser la neige ;
// arracher l'herbe et la mousse ; prélever l'écorce de bouleau et la résine des résineux au couteau ; casser une
// branche morte à la main ; récupérer le charbon de bois des foyers éteints.
// Chaque récolte joue un geste propre (mains), laisse une trace persistante (trou de fouille, entaille sur le tronc),
// est sauvegardée et partagée avec le partenaire.
import * as THREE from 'three';
import { clamp, lerp, smooth, hash2 } from './noise.js';
import { riverW, MARSH_LVL } from './world.js';
import { L_NEAR } from './terrain.js';
import { U } from './shaders.js';
import { seasonOf } from './sky.js';
import { oreN, oreThr } from './dig.js';

// matières du sol : objet obtenu, geste, couleur (grains, motte, trou), texte d'action
export const MATS = {
  terre:   { item: 'terre',   kind: 'scoop', col: 0x4a3626, hole: 0x6a5038, label: 'Creuser la terre', n: 1 },
  sable:   { item: 'sable',   kind: 'scoop', col: 0xcdb98e, hole: 0xa8916a, label: 'Prendre du sable', n: 1 },
  gravier: { item: 'gravier', kind: 'scoop', col: 0x7d776c, hole: 0x5e594f, label: 'Ramasser du gravier', n: 1 },
  argile:  { item: 'argile',  kind: 'scoop', col: 0x7e7466, hole: 0x5f574b, label: 'Extraire de la glaise', n: 1 },
  tourbe:  { item: 'tourbe',  kind: 'scoop', col: 0x2e2418, hole: 0x33281b, label: 'Découper de la tourbe', n: 1 },
  neige:   { item: 'neige',   kind: 'pack',  col: 0xeef2f6, hole: 0xb9c6d6, label: 'Ramasser de la neige', n: 1 },
  herbe:   { item: 'herbe',   kind: 'pull',  col: 0x4a3626, hole: 0x5b4a32, label: 'Arracher de l’herbe', n: 2 },
  mousse:  { item: 'mousse',  kind: 'pull',  col: 0x3a2c1e, hole: 0x4d3f2a, label: 'Arracher de la mousse', n: 1 },
  roche:   { item: 'pierre',  kind: 'scoop', col: 0x77736c, hole: 0x55524c, label: 'Piocher la roche', n: 1, hard: true },
};
const MAT_IDS = Object.keys(MATS);
const FROZEN = new Set(['terre', 'argile', 'tourbe', 'gravier']);
const MAX_PITS = 240, MAX_SCARS = 120;
const DAUB_T = new Set(['mur', 'porte', 'appentis', 'toit']);
const LITTER_LIFE = 12 * 86400;
const DAY = 86400;

// ---------------------------------------------------------------- géométries
// Trou de fouille : un « décal » posé au ras du sol. Le creux n'est pas modelé sous le terrain (il serait caché
// par la profondeur) : il est suggéré par des normales de cuvette et un dégradé d'ombre vers le centre. Le rejet
// de terre autour, lui, est réellement en relief, avec des mottes irrégulières.
function pitGeometry() {
  const NA = 32, NR = 12, R0 = 0.24, R1 = 0.44, D = 0.17;
  const pos = [], nor = [], col = [], idx = [];
  const hv = (r, a) => {           // surface virtuelle (pour les normales)
    if (r < R0) return -D * (1 - (r / R0) ** 2);
    const u = (r - R0) / (R1 - R0);
    return 0.055 * Math.sin(Math.PI * Math.pow(u, 0.8)) * (1 + 0.45 * Math.sin(a * 5 + 1.3) * Math.sin(a * 3 - 0.4));
  };
  const hd = (r, a) => (r < R0 ? 0.006 : 0.006 + Math.max(0, hv(r, a)));   // hauteur affichée
  const ring = (i) => R1 * Math.pow(i / NR, 0.9);
  pos.push(0, hd(0, 0), 0); nor.push(0, 1, 0); col.push(0.32, 0.3, 0.29, 1);
  for (let i = 1; i <= NR; i++) {
    const r = ring(i);
    for (let j = 0; j < NA; j++) {
      const a = j / NA * Math.PI * 2;
      // bord irrégulier : le trou n'est pas un cercle parfait
      const rr = r * (1 + 0.07 * Math.sin(a * 3 + 0.7) + 0.05 * Math.sin(a * 7 - 1.1));
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const e = 0.01, g = (hv(r + e, a) - hv(r - e, a)) / (2 * e);
      const n = new THREE.Vector3(-g * Math.cos(a), 1, -g * Math.sin(a)).normalize();
      pos.push(x, hd(r, a), z); nor.push(n.x, n.y, n.z);
      // ombre au fond, terre fraîche plus sombre que le sol, bord externe fondu dans le terrain
      const t = r / R0;
      const shade = r < R0 ? lerp(0.5, 1.0, t * t) : lerp(1.22, 1.0, (r - R0) / (R1 - R0));
      const alpha = i === NR ? 0 : r > R0 ? 1 - smooth(0.62, 1, (r - R0) / (R1 - R0)) * 0.85 : 1;
      // grain : mottes, cailloux et racines suggérés par un bruit de valeur
      const gr = 0.82 + 0.18 * Math.sin(x * 61 + z * 17) * Math.sin(z * 53 - x * 23) + 0.12 * Math.sin(x * 143 + z * 151);
      col.push(shade * gr, shade * 0.98 * gr, shade * 0.95 * gr, alpha);
    }
  }
  for (let j = 0; j < NA; j++) idx.push(0, 1 + (j + 1) % NA, 1 + j);
  for (let i = 1; i < NR; i++) for (let j = 0; j < NA; j++) {
    const a = 1 + (i - 1) * NA + j, b = 1 + (i - 1) * NA + (j + 1) % NA, c = 1 + i * NA + j, d = 1 + i * NA + (j + 1) % NA;
    idx.push(a, b, c, b, d, c);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  G.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  G.setIndex(idx);
  return G;
}
// Mottes : quelques cailloux de terre jetés autour du trou (instanciés à part, ils projettent de l'ombre)
function clodGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.22 * Math.sin(x * 5.1 + z * 3.3) * Math.cos(y * 4.2 - x);
    p.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  g.computeVertexNormals();
  return g;
}
// Entaille sur le tronc : un pan de cylindre (écorce enlevée) avec un liseré sombre ; pour la résine, une coulure
function scarGeometry() {
  const NA = 10, NY = 8, A = 0.95, H = 0.34;
  const pos = [], nor = [], col = [], idx = [];
  for (let i = 0; i <= NY; i++) for (let j = 0; j <= NA; j++) {
    const v = i / NY, u = j / NA, a = (u - 0.5) * A;
    const w = Math.sin(Math.PI * v) ** 0.6;                  // forme en fuseau
    const aa = a * (0.35 + 0.65 * w);
    pos.push(Math.sin(aa), (v - 0.5) * H, Math.cos(aa)); nor.push(Math.sin(aa), 0, Math.cos(aa));
    const edge = Math.min(1, Math.abs(u - 0.5) * 2) ** 3;
    const s = lerp(1, 0.45, edge) * (0.9 + 0.1 * Math.sin(v * 37 + u * 11));
    col.push(s, s, s);
  }
  for (let i = 0; i < NY; i++) for (let j = 0; j < NA; j++) {
    const a = i * (NA + 1) + j, b = a + 1, c = a + NA + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  G.setIndex(idx);
  return G;
}

const lin = (v) => Math.pow(Math.max(0, v), 2.2);
// fusion de géométries non indexées/indexées ayant les mêmes attributs (position, normal, color)
function mergeGeos(list) {
  const geos = list.map(g => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + g.attributes.position.count) * 3);
    o += g.attributes.position.count;
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return G;
}

export class Harvest {
  constructor(game) {
    this.g = game; this.world = game.world;
    this.pits = [];        // { x, y, z, m, lv, rot, nx, nz }
    this.scars = [];       // { id, a, k: 'ecorce'|'resine'|'branche', t }
    this.last = new Map(); // arbre -> dernier prélèvement par type ('e'|'r'|'b')
    this.daub = new Set(); // pièces colmatées au torchis
    this.litter = new Map(); // lit -> date de la litière
    this._s = new Float32Array(6); this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    this._q2 = new THREE.Quaternion(); this._e = new THREE.Euler(); this._n = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0); this._sc = new THREE.Vector3(); this._c = new THREE.Color();
    this.rayT = 0; this.hit = null; this.meltT = 0; this.scarT = 0;
    // trous
    const pm = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.96, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.pitMesh = new THREE.InstancedMesh(pitGeometry(), pm, MAX_PITS);
    this.pitMesh.count = 0; this.pitMesh.frustumCulled = false; this.pitMesh.renderOrder = 2;
    this.pitMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PITS * 3), 3);
    this.pitMesh.receiveShadow = true; this.pitMesh.layers.set(L_NEAR);
    const cm = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
    this.clods = new THREE.InstancedMesh(clodGeometry(), cm, MAX_PITS * 8);
    this.clods.count = 0; this.clods.frustumCulled = false; this.clods.castShadow = true; this.clods.receiveShadow = true;
    this.clods.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PITS * 8 * 3), 3);
    this.clods.layers.set(L_NEAR);
    // entailles
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.scarMesh = new THREE.InstancedMesh(scarGeometry(), sm, MAX_SCARS);
    this.scarMesh.count = 0; this.scarMesh.frustumCulled = false; this.scarMesh.layers.set(L_NEAR);
    this.scarMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SCARS * 3), 3);
    game.scene.add(this.pitMesh, this.clods, this.scarMesh);
    // torchis et litière : matériaux à grain de terre / de paille
    this.mudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    this.strawMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    this.geoCache = new Map();
  }
  // ------------------------------------------------------------------ sol visé
  // rayon du regard vers le sol (2,6 m), avec recherche fine du point d'impact
  groundHit(eye, dir) {
    // sol, paroi ou voûte : le rayon suit le volume réel (terrain d'origine moins ce qui a été creusé)
    const D = this.g.dig;
    if (D) {
      const r = D.ray(eye, dir, 2.9);
      if (!r) return null;
      if (r.dep < 0.3 && dir.y > -0.22 && r.ny > 0.6) return null;   // sol plat au loin, regard horizontal : rien à creuser
      return r;
    }
    if (dir.y > -0.22) return null;
    const W = this.world;
    let prev = 0;
    for (let t = 0.5; t <= 2.7; t += 0.12) {
      const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t;
      if (y < W.height(x, z)) {
        let a = prev, b = t;
        for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (eye.y + dir.y * m < W.height(eye.x + dir.x * m, eye.z + dir.z * m)) b = m; else a = m; }
        const hx = eye.x + dir.x * b, hz = eye.z + dir.z * b;
        return { x: hx, y: W.height(hx, hz), z: hz, t: b };
      }
      prev = t;
    }
    return null;
  }
  // matière du sol en (x, z) : neige, sable, tourbe, gravier, glaise ou terre (null : roche nue, eau profonde)
  matAt(x, z, h) {
    const W = this.world, out = this._s;
    const wl = W.waterLevel(x, z), above = h - wl;
    if (above < -0.75) return null;
    const snl = U.uSnowline.value, cover = smooth(snl - 70, snl + 50, h);
    if (cover > 0.45 && above > 0.05 && !this.g.build.sheltered(x, h + 1, z)) return 'neige';
    const sl = W.slope(x, z, 1);
    W.surface(x, z, h, sl, out);
    if (out[5] >= 2 || out[5] > 0.45) return 'sable';       // plage, dune, débris de corail
    const d = W.distRiver(x, z), rw = riverW(z) * 0.5;
    if (z > 4300 && z < 5900 && d < 1400 && d > rw + 6 && h < MARSH_LVL + 3.5) return 'tourbe';
    if (z > -7400 && d < rw + 3) return 'gravier';
    if (z > -7400 && d < rw + 16 && above < 2.6) return hash2(Math.floor(x / 5), Math.floor(z / 5), 77) < 0.45 ? 'argile' : 'gravier';
    if (above < 1.6 && wl > -1e8) return 'argile';             // rives des lacs et ruisseaux : glaise
    if (out[4] < 0.35) return sl > 1.05 ? null : 'gravier';     // éboulis (paroi : rien)
    return 'terre';
  }
  // matière au point touché : en surface celle du sol ; en profondeur, les horizons (terre à racines, argile, cailloutis)
  matDeep(h) {
    const D = this.g.dig, h0 = D ? D.H(h.x, h.z) : h.y, dep = h.dep || 0;
    const m0 = this.matAt(h.x, h.z, h0);
    const deep = this.world.waterLevel(h.x, h.z) - h0 > 0.75;
    if (dep < 0.3) return m0 === null && !deep ? 'roche' : m0;   // paroi nue, éboulis rocheux : au pic
    if (deep) return null;
    if (m0 === 'sable' && dep < 3) return 'sable';
    if (m0 === 'tourbe' && dep < 1.6) return 'tourbe';
    if (m0 === 'gravier' && dep < 2) return 'gravier';
    const sl = this.world.slope(h.x, h.z, 1), soil = sl > 0.7 || h0 > 2300 ? 0.5 : 2.4;
    if (dep < soil) return dep > 1.5 && hash2(Math.floor(h.x / 3), Math.floor(h.z / 3), 41) < 0.5 ? 'argile' : 'terre';
    return dep < soil + 1.2 ? 'gravier' : 'roche';
  }
  // matière qu'on peut arracher à la main au même endroit (herbe des prés, mousse des sous-bois et des tourbières)
  pullAt(mat) {
    if (mat === 'tourbe') return 'mousse';
    if (mat !== 'terre') return null;
    const out = this._s;     // rempli par matAt
    if (out[3] > 0.45) return 'mousse';
    if (out[4] > 0.45) return 'herbe';
    return null;
  }
  frozen(mat) {
    if (!FROZEN.has(mat)) return false;
    const S = this.g.envState && this.g.envState.S;
    return seasonOf(this.g.time) === 3 && !!S && S.temp < -3;
  }
  // ------------------------------------------------------------------ actions contextuelles
  // appelée par Game.interact quand rien d'autre n'est visé ; ajoute creuser / arracher / couper
  groundActs(eye, dir, acts, held, dt) {
    this.rayT -= dt;
    if (this.rayT <= 0) {
      this.rayT = 0.12;
      const h = this.groundHit(eye, dir);
      if (h) { h.m = this.matDeep(h); h.pull = h.m && !(h.dep > 0.3) ? this.pullAt(h.m) : null; h.vein = h.m === 'roche' && h.dep > 1 && oreN(h.x, h.y, h.z) > oreThr(h.y + h.dep); }
      this.hit = h;
    }
    const h = this.hit; this.digAct = null; if (!h || !h.m) return null;
    const M = MATS[h.m], pic = this.g.inv.count('pic') > 0;
    const frozen = this.frozen(h.m) && !(h.dep > 1.2);
    if (M.hard && !pic) acts.push({ label: M.label + ' (il faut un pic)', dim: true, run: () => this.g.ui.toast('La roche ne se creuse pas à mains nues. Un pic en bois de cerf : andouiller, branche, cordelette.') });
    else if (frozen && !pic) acts.push({ label: M.label + ' (sol gelé)', dim: true, run: () => this.g.ui.toast('Le sol est gelé, dur comme la pierre. Attends le dégel, cherche la neige, ou attaque-le au pic.') });
    else { this.digAct = { label: frozen ? M.label + ' (au pic)' : M.label, run: () => this.dig(h, h.m) }; acts.push(this.digAct); }
    if (h.pull) {
      const P = MATS[h.pull];
      if (held === 'couteau' && h.pull === 'herbe') acts.push({ label: 'Couper de l’herbe', run: () => this.dig(h, 'herbe', true) });
      else acts.push({ label: P.label, run: () => this.dig(h, h.pull) });
    }
    return { kind: 'ground', name: h.m === 'roche' ? (h.vein ? 'Veine de minerai' : 'Roche') : h.m === 'neige' ? 'Neige' : h.m === 'sable' ? 'Sable' : h.m === 'gravier' ? 'Gravier' : h.m === 'argile' ? 'Glaise' : h.m === 'tourbe' ? 'Tourbière' : 'Terre' };
  }
  // arbres : écorce (bouleau) et résine (résineux) au couteau ; branche morte à la main
  treeActs(tg, held, acts) {
    const t = tg.t, sp = t.sp, now = this.g.time, L = this.last.get(t.id) || {};
    const okB = !L.b || now - L.b > DAY;
    if (okB && sp !== 4) acts.push({ label: 'Casser une branche morte', run: () => this.branch(t) });
    if (held === 'couteau') {
      if (sp === 3) {
        const ok = !L.e || now - L.e > 3 * DAY;
        return { label: ok ? 'Prélever de l’écorce' : 'Écorce déjà prélevée', dim: !ok, run: () => ok ? this.bark(t, 'ecorce') : this.g.ui.toast('Ce bouleau a déjà été écorcé. Laisse-le cicatriser.') };
      }
      if (sp === 0 || sp === 2 || sp === 5) {
        const ok = !L.r || now - L.r > 2 * DAY;
        return { label: ok ? 'Entailler pour la résine' : 'La résine n’a pas encore coulé', dim: !ok, run: () => ok ? this.bark(t, 'resine') : this.g.ui.toast('L’entaille suinte à peine. Reviens dans un jour ou deux.') };
      }
    }
    return null;
  }
  // foyer éteint : charbon de bois
  fireActs(F, acts) {
    const n = Math.floor(F.char || 0);
    if (F.lit || n < 1) return;
    if (F.smolder > 0.3) acts.push({ label: 'Charbon (braises trop chaudes)', dim: true, run: () => this.g.ui.toast('Les braises sont encore brûlantes. Attends qu’elles refroidissent.') });
    else acts.push({ label: 'Récupérer le charbon de bois', run: () => this.charcoal(F) });
  }
  // ------------------------------------------------------------------ gestes
  dig(h, mat, knife) {
    const g = this.g, M = MATS[mat];
    if (g.hands.busy()) return;
    // outils de terrassier : le pic pour la roche et le sol gelé, la pelle (ou le pic) pour le reste
    if (!knife && M.kind === 'scoop' && g.dig) {
      const needPic = M.hard || (this.frozen(mat) && !(h.dep > 1.2));
      let tool = g.held === 'pic' || (g.held === 'pelle' && !needPic) ? g.held : null;
      if (!tool && needPic && g.inv.count('pic')) tool = 'pic';
      if (!tool && !g.held && g.inv.count('pelle')) tool = 'pelle';
      if (!tool && !g.held && g.inv.count('pic')) tool = 'pic';
      if (tool) return this.digTool(h, mat, tool);
    }
    const n = knife ? 3 : M.n;
    const vol = !knife && M.kind === 'scoop' && !!g.dig;     // terre, sable, gravier, glaise, tourbe : on creuse vraiment le volume
    const full = !g.inv.canCarry(M.item, n);
    if (full && !vol) { g.ui.toast('Ton sac est trop lourd'); return; }
    const kind = knife ? 'cut' : M.kind;
    let pit = false;
    g.gesture('pick');
    g.hands.play('gather', { kind, id: M.item, mat: M.col, on: (ev) => {
      // le trou apparaît au moment où les mains entament le sol (l'herbe coupée au couteau n'en laisse pas)
      if ((ev === 'dig' || ev === 'tug') && !pit) { pit = true; if (vol) this.carveAt(h); else this.addPit(h.x, h.y, h.z, mat, true); this.dust(h, M); }
      if (ev !== 'grab') return;
      if (full) { g.ui.toast('Sac plein : les déblais restent au sol'); g.body.drain(2); return; }
      g.inv.add(M.item, n, g.time); g.ui.gain(M.item, n);
      if (vol && h.dep > 2.5 && Math.random() < 0.12 && g.inv.canCarry('pierre', 1)) { g.inv.add('pierre', 1, g.time); g.ui.gain('pierre', 1); }
      if (vol && h.dep > 2.5 && Math.random() < 0.05 && g.inv.canCarry('silex', 1)) { g.inv.add('silex', 1, g.time); g.ui.gain('silex', 1); }
      g.body.drain(mat === 'tourbe' || mat === 'argile' ? 3 : 1.5); g.body.activity = 2;
      this.milestoneFor(mat);
    } });
  }
  // coup de pic ou de pelle : armer, frapper (le volume part à l'impact), déblais, éclats, fatigue, usure
  digTool(h, mat, tool) {
    const g = this.g, M = MATS[mat];
    if (g.body.stamina < 5) { g.ui.toast('À bout de souffle'); return; }
    if (g.held !== tool) g.equip(tool, true);
    const sl = g.inv.tool(tool), fe = !!(sl && sl.fe);
    const r = tool === 'pelle' ? 0.52 : fe ? 0.5 : 0.42;
    g.gesture('swing');
    g.hands.play('swing', { on: (ev) => {
      if (ev !== 'impact') return;
      this.carveAt(h, r);
      const A = g.audio;
      if (M.hard) { A.chop(0, 0.55); A.knap(); g.fx.dust(h.x, h.y, h.z, 7, 0.3, [0.5, 0.49, 0.46], 0.5); g.player.shake = 0.3; }
      else { A.gather('dig', { kind: 'scoop', id: M.item }); this.dust(h, M); g.player.shake = 0.12; }
      g.body.drain(M.hard ? (fe ? 2.4 : 3.5) : 1.2); g.body.activity = 2.4;
      g.wear(tool, M.hard ? (fe ? 1 : 2) : 1);
      // ce que le coup détache
      const got = [];
      if (M.hard) {
        got.push('pierre');
        const vein = oreN(h.x, h.y, h.z) > oreThr(h.y + (h.dep || 0));
        if (vein && Math.random() < 0.55) got.push('minerai');
        else if (!vein && h.y > 1200 && Math.random() < 0.02) got.push('minerai');
        if (Math.random() < 0.08) got.push('silex');
      } else {
        got.push(M.item);
        if (h.dep > 2.5 && Math.random() < 0.12) got.push('pierre');
        if (h.dep > 2.5 && Math.random() < 0.05) got.push('silex');
      }
      let lost = false;
      for (const id of got) { if (g.inv.canCarry(id, 1)) { g.inv.add(id, 1, g.time); g.ui.gain(id, 1); } else lost = true; }
      if (lost) g.ui.toast('Sac plein : les déblais restent au sol');
      if (got.includes('minerai')) g.milestone('minerai', 'Une veine rouille dans la paroi, lourde comme du plomb. Du minerai de fer. Fondu au charbon, il donnera du métal.');
      if (M.hard) g.milestone('roche', 'Le pic mord la roche. Éclat après éclat, la montagne cède un peu.');
      this.milestoneFor(mat);
    } });
  }
  // creuser le volume : paroi en face (on avance en galerie, hauteur d'homme), sol ou voûte (on approfondit, on agrandit)
  carveAt(h, r = 0.42) {
    const g = this.g, P = g.player, d = P.dir(this._dv || (this._dv = new THREE.Vector3()));
    if (Math.abs(d.y) < 0.55 && Math.abs(h.ny ?? 1) < 0.75) {
      const l = Math.hypot(d.x, d.z) || 1, cx = h.x + d.x / l * 0.18, cz = h.z + d.z / l * 0.18, fy = P.pos.y;
      g.dig.carve(cx, fy + r - 0.05, cz, cx, fy + 2.05 - r, cz, r);
    } else {
      const nx = h.nx ?? 0, ny = h.ny ?? 1, nz = h.nz ?? 0;
      g.dig.carve(h.x - nx * 0.16, h.y - ny * 0.16, h.z - nz * 0.16, h.x - nx * 0.16, h.y - ny * 0.16, h.z - nz * 0.16, r);
    }
    if (h.dep > 1.2) g.milestone('galerie', 'J’ai creusé assez profond pour y tenir. La terre est fraîche, l’air sent la cave. Le monde d’en haut n’est plus qu’un rond de lumière.');
  }
  bark(t, kind) {
    const g = this.g;
    if (g.hands.busy()) return;
    const item = kind === 'ecorce' ? 'ecorce' : 'resine', n = kind === 'ecorce' ? 2 : 1;
    if (!g.inv.canCarry(item, n)) { g.ui.toast('Ton sac est trop lourd'); return; }
    const P = g.player, a = Math.atan2(P.pos.x - t.x, P.pos.z - t.z);
    g.gesture('pick');
    g.hands.play('gather', { kind: 'bark', id: item, mat: kind === 'ecorce' ? 0xe8e0cf : 0xc98a2a, on: (ev) => {
      if (ev !== 'grab') return;
      this.addScar(t.id, a, kind, g.time, true);
      g.inv.add(item, n, g.time); g.ui.gain(item, n); g.wear('couteau');
      if (kind === 'ecorce') g.milestone('ecorce', 'L’écorce de bouleau se détache en longues bandes blanches. Elle brûle même mouillée.');
      else g.milestone('resine', 'Une larme de résine dorée perle de l’entaille. Ça colle, et ça brûle longtemps.');
    } });
  }
  branch(t) {
    const g = this.g;
    if (g.hands.busy()) return;
    if (!g.inv.canCarry('branche', 1)) { g.ui.toast('Ton sac est trop lourd'); return; }
    const P = g.player, a = Math.atan2(P.pos.x - t.x, P.pos.z - t.z);
    g.gesture('pick');
    g.hands.play('gather', { kind: 'pluck', id: 'branche', mat: 0x5a4632, on: (ev) => {
      if (ev === 'snap' && t.sp !== 0 && t.sp !== 2 && Math.random() < 0.6) g.fx.leaves(t.x, P.eyeY + 0.8, t.z, 3, 1.2, g.veg.autumn || 0);
      if (ev !== 'grab') return;
      this.addScar(t.id, a, 'branche', g.time, true);
      g.inv.add('branche', 1, g.time); g.ui.gain('branche', 1);
    } });
  }
  charcoal(F) {
    const g = this.g;
    if (g.hands.busy()) return;
    const n = Math.min(3, Math.floor(F.char || 0));
    if (!g.inv.canCarry('charbon', n)) { g.ui.toast('Ton sac est trop lourd'); return; }
    g.gesture('pick');
    g.hands.play('gather', { kind: 'scoop', id: 'charbon', mat: 0x1d1b19, on: (ev) => {
      if (ev === 'dig') { g.fx.dust && g.fx.dust(F.x, F.y + 0.15, F.z, 6, 0.25); }
      if (ev !== 'grab') return;
      F.char = Math.max(0, (F.char || 0) - n);
      g.inv.add('charbon', n, g.time); g.ui.gain('charbon', n);
      g.net.emit(['char', F.id, Math.round(F.char * 100) / 100]);
      g.milestone('charbon', 'Dans les cendres froides, des morceaux de charbon de bois, légers et cassants.');
    } });
  }
  dust(h, M) {
    const c = new THREE.Color(M.kind === 'pull' ? 0x5a4630 : M.col), k = M.kind === 'pack' ? 1 : 0.85;
    const n = M.item === 'sable' || M.kind === 'pack' ? 9 : M.item === 'tourbe' || M.item === 'argile' ? 2 : 5;
    this.g.fx.dust(h.x, h.y + 0.04, h.z, n, M.kind === 'pack' ? 0.32 : 0.22, [c.r * k, c.g * k, c.b * k], 0.25);
  }
  milestoneFor(mat) {
    const g = this.g, txt = {
      terre: 'J’ai fouillé la terre à mains nues. Brune, grasse, pleine de racines.',
      sable: 'Du sable fin, tiède en surface et frais dessous. Il filtre l’eau et dégraisse l’argile.',
      gravier: 'Des graviers roulés par le courant, lisses comme des œufs.',
      argile: 'Sous la berge, une glaise grise et collante. De quoi monter des pots.',
      tourbe: 'J’ai découpé une brique de tourbe. Séchée, elle brûle lentement comme du charbon.',
      neige: 'J’ai tassé une boule de neige. Fondue au feu, elle donne une eau pure.',
      herbe: 'Une brassée d’herbe sèche : litière, torchis, nid pour la braise.',
      mousse: 'De la mousse spongieuse. Elle boit l’eau, et le sang.',
    }[mat];
    if (txt) g.milestone('mat_' + mat, txt);
  }
  // ------------------------------------------------------------------ habitat : torchis, litière, amendement
  pieceActs(S, acts) {
    const g = this.g;
    if (DAUB_T.has(S.type) && !this.daub.has(S.id)) {
      if (g.inv.count('torchis')) acts.push({ label: S.type === 'mur' || S.type === 'porte' ? 'Colmater au torchis' : 'Couvrir de torchis', run: () => this.daubPiece(S) });
      else if (acts.length < 2) acts.push({ label: 'Colmater (il faut du torchis)', dim: true, minor: true, run: () => g.ui.toast('Pétris 2 terres et 2 herbes en torchis pour colmater les jours') });
    }
    if (S.type === 'lit') {
      const t = this.litter.get(S.id), fresh = t !== undefined && g.time - t < LITTER_LIFE;
      if (!fresh && g.inv.count('litiere')) acts.push({ label: t !== undefined ? 'Changer la litière' : 'Garnir de litière', run: () => this.litterBed(S) });
    }
    if (S.type === 'potager') {
      const P = g.home.gardens.get(S.id);
      if (P && P.plots.some(p => p && !p.f && !p.dead) && g.inv.count('terre') && (g.inv.count('herbe') >= 2 || g.inv.count('mousse') >= 2))
        acts.push({ label: 'Amender (terre et herbe)', run: () => this.amend(S.id) });
    }
  }
  daubPiece(S) {
    const g = this.g;
    if (g.hands.busy() || !g.inv.count('torchis')) return;
    g.gesture('pick');
    g.hands.play('gather', { kind: 'daub', id: 'torchis', mat: 0x5a4532, on: (ev) => {
      if (ev !== 'stow') return;
      if (!g.inv.count('torchis') || !g.build.list.has(S.id)) return;
      g.inv.remove('torchis', 1);
      this.setDaub(S.id, true);
      g.milestone('torchis', 'Les jours entre les rondins sont bouchés au torchis. Le vent ne siffle plus dans la cabane.');
    } });
  }
  setDaub(id, emit) {
    this.daub.add(id); this.applyDaub(id);
    if (emit) this.g.net.emit(['daub', id]);
  }
  applyDaub(id) {
    const S = this.g.build.list.get(id); if (!S || !S.g || S.daubMesh) return;
    const m = new THREE.Mesh(this.daubGeo(S.type), this.mudMat);
    m.castShadow = false; m.receiveShadow = true; m.layers.set(L_NEAR);
    S.g.add(m); S.daubMesh = m;
  }
  // torchis : joints entre les rondins des murs ; couche de terre et de mottes sur les toits
  daubGeo(type) {
    if (this.geoCache.has(type)) return this.geoCache.get(type);
    const parts = [], LR = 0.13, W = 2.4;
    const lump = (geo, x, y, z, rx, ry, rz, seed) => {
      const p = geo.attributes.position, c = [];
      for (let i = 0; i < p.count; i++) {
        const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
        const n = Math.sin(X * 31 + seed) * Math.cos(Z * 27 - seed) * 0.5 + Math.sin(X * 83 + Y * 61 + Z * 47) * 0.5;
        const bulge = 1 + 0.35 * Math.sin(X * 7.3 + seed) * Math.sin(X * 2.9 - seed * 1.7);
        p.setXYZ(i, X, Y * bulge + n * 0.008, Z + n * 0.012);
        const k = 0.72 + 0.28 * (0.5 + 0.5 * n);
        c.push(lin(0.3 * k), lin(0.225 * k), lin(0.15 * k));     // couleurs de sommet : en espace linéaire
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      geo.computeVertexNormals();
      const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)); M.setPosition(x, y, z);
      geo.applyMatrix4(M); parts.push(geo);
    };
    if (type === 'mur' || type === 'porte') {
      for (let i = 0; i < 7; i++) {
        const y = LR + (i + 0.5) * 2 * LR * 0.98;
        if (type === 'porte' && i < 6) for (const x of [-0.82, 0.82]) lump(new THREE.BoxGeometry(0.76, LR * 0.5, LR * 1.6, 16, 2, 3), x, y, 0, 0, 0, 0, i + x);
        else lump(new THREE.BoxGeometry(W + 0.22, LR * 0.5, LR * 1.6, 48, 2, 3), 0, y, 0, 0, 0, 0, i);
      }
    } else if (type === 'appentis') lump(new THREE.BoxGeometry(2.66, 0.07, 2.55, 24, 1, 24), 0, 0.99 + Math.cos(0.758) * 0.1, 1.0 - Math.sin(0.758) * 0.1, 0.758, 0, 0, 3);
    else if (type === 'toit') lump(new THREE.BoxGeometry(2.66, 0.07, 2.85, 24, 1, 24), 0, 0.7 + Math.cos(0.42) * 0.1, Math.sin(0.42) * 0.1, -0.42, 0, 0, 5);
    const G = mergeGeos(parts);
    this.geoCache.set(type, G);
    return G;
  }
  litterBed(S) {
    const g = this.g;
    if (g.hands.busy() || !g.inv.count('litiere')) return;
    g.gesture('pick');
    g.hands.play('place', { on: (ev) => {
      if (ev !== 'placed' || !g.inv.count('litiere')) return;
      g.inv.remove('litiere', 1); g.audio.rustle();
      this.setLitter(S.id, g.time, true);
      g.milestone('litiere', 'Une litière d’herbe sèche et de mousse sur le lit de branchages. Elle sent le foin.');
    } });
  }
  setLitter(id, t, emit) {
    this.litter.set(id, t); this.applyLitter(id);
    if (emit) this.g.net.emit(['litter', id, Math.round(t)]);
  }
  applyLitter(id) {
    const S = this.g.build.list.get(id); if (!S || !S.g) return;
    const fresh = this.g.time - (this.litter.get(id) ?? -1e12) < LITTER_LIFE;
    if (S.litterMesh) { S.litterMesh.visible = fresh; return; }
    if (!fresh) return;
    if (!this.geoCache.has('litter')) {
      // matelas de paille : tiges croisées sur un fond de mousse, bords ébouriffés
      const parts = [], R = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
      for (let i = 0; i < 140; i++) {
        const geo = new THREE.PlaneGeometry(0.012, 0.45 + R(i) * 0.25, 1, 2), c = [], k = 0.8 + 0.25 * R(i + 9);
        const moss = i < 18;
        for (let j = 0; j < geo.attributes.position.count; j++) c.push(lin((moss ? 0.3 : 0.72) * k), lin((moss ? 0.4 : 0.64) * k), lin((moss ? 0.16 : 0.34) * k));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        if (moss) geo.scale(5, 0.5, 1);
        const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + (R(i + 3) - 0.5) * 0.25, 0, (R(i + 5) - 0.5) * 1.4));
        M.setPosition((R(i + 1) - 0.5) * 0.82, 0.24 + R(i + 2) * 0.05, (R(i + 4) - 0.5) * 1.75);
        geo.applyMatrix4(M); parts.push(geo);
      }
      const G = mergeGeos(parts); G.computeVertexNormals(); this.geoCache.set('litter', G);
    }
    const m = new THREE.Mesh(this.geoCache.get('litter'), this.strawMat);
    m.receiveShadow = true; m.layers.set(L_NEAR);
    S.g.add(m); S.litterMesh = m;
  }
  bedQ(bedId) { const t = this.litter.get(bedId); return t !== undefined && this.g.time - t < LITTER_LIFE ? 3 : 0; }
  // les murs et toits colmatés autour du joueur coupent le vent et gardent la chaleur
  shelterQ(x, z) {
    let q = 0;
    for (const id of this.daub) {
      const S = this.g.build.list.get(id); if (!S) continue;
      if (Math.abs(S.x - x) < 3.6 && Math.abs(S.z - z) < 3.6) q += S.type === 'toit' || S.type === 'appentis' ? 2 : 1.2;
    }
    return Math.min(6, q);
  }
  amend(id) {
    const g = this.g, H = g.home, P = H.gardens.get(id);
    if (!P || g.hands.busy()) return;
    g.gesture('pick');
    g.hands.play('gather', { kind: 'scoop', id: 'terre', mat: 0x3e2c1e, on: (ev) => {
      if (ev !== 'stow') return;
      const herb = g.inv.count('herbe') >= 2 ? 'herbe' : 'mousse';
      if (!g.inv.count('terre') || g.inv.count(herb) < 2) return;
      g.inv.remove('terre', 1); g.inv.remove(herb, 2);
      for (const p of P.plots) if (p && !p.dead) p.f = 1;
      H.emitGarden(id); H.layoutGarden(P);
      g.ui.toast('Terre retournée, herbe enfouie : les plants pousseront plus vite');
      g.milestone('amend', 'J’ai enfoui de l’herbe dans la terre du potager. Elle pourrira et nourrira les plants.');
    } });
  }
  // ------------------------------------------------------------------ traces
  addPit(x, y, z, m, emit) {
    // creuser près d'un trou existant l'élargit et l'approfondit au lieu d'en faire un autre
    const mi = MAT_IDS.indexOf(m);
    let P = null;
    for (const p of this.pits) if (Math.hypot(p.x - x, p.z - z) < 0.32) { P = p; break; }
    const pull = MATS[m].kind === 'pull';
    if (P && pull) { if (emit) this.g.net.emit(['dig', +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), m]); return; }   // on arrache autour d'un trou : rien à ajouter
    if (P) { if (MATS[MAT_IDS[P.m]].kind === 'pull') { P.m = mi; P.lv = 1; } else { P.lv = Math.min(3, P.lv + 1); P.m = mi; } }
    else {
      const W = this.world, e = 0.4;
      const nx = (W.height(x - e, z) - W.height(x + e, z)) / (2 * e), nz = (W.height(x, z - e) - W.height(x, z + e)) / (2 * e);
      P = { x, y, z, m: mi, lv: MATS[m].kind === 'pull' ? 0 : 1, rot: hash2(Math.floor(x * 7), Math.floor(z * 7), 5) * 6.283, nx, nz };
      this.pits.push(P);
      if (this.pits.length > MAX_PITS) this.pits.shift();
    }
    this.layoutPits();
    if (emit) this.g.net.emit(['dig', +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), m]);
  }
  layoutPits() {
    const M = this.pitMesh, C = this.clods, m = this._m, q = this._q, n = this._n, s = this._sc, c = this._c;
    let ci = 0;
    this.pits.forEach((p, i) => {
      n.set(p.nx, 1, p.nz).normalize(); q.setFromUnitVectors(this._up, n);
      const rq = new THREE.Quaternion().setFromAxisAngle(this._up, p.rot); q.multiply(rq);
      const mat = MATS[MAT_IDS[p.m]] || MATS.terre;
      const k = mat.kind === 'pull' ? 0.42 : 0.62 + 0.18 * p.lv;
      s.set(k, 1 + 0.25 * p.lv, k);
      m.compose(this._v.set(p.x, p.y, p.z), q, s); M.setMatrixAt(i, m);
      c.setHex(mat.hole); M.setColorAt(i, c);
      // mottes : rejet de déblai autour du trou (pas pour l'herbe ou la mousse arrachées)
      if (mat.kind !== 'pull') {
        const nc = 5 + p.lv * 2;
        for (let j = 0; j < nc && ci < MAX_PITS * 8; j++) {
          const big = j < 2 + p.lv;
          const a = p.rot + j * 2.39 + 0.6, r = (big ? 0.33 + 0.06 * Math.sin(j * 3.1) : 0.26 + 0.18 * ((j * 0.618) % 1)) * k;
          const lx = Math.cos(a) * r, lz = Math.sin(a) * r;
          const wx = p.x + lx, wz = p.z + lz, wy = p.y + (-p.nx * lx - p.nz * lz) + (big ? 0.025 : 0.012);
          const sz = (big ? 0.055 + 0.03 * ((j * 7 + i) % 3) / 2 : 0.018 + 0.012 * ((j * 5 + i) % 3) / 2) * (mat.kind === 'pack' ? 1.3 : 1);
          s.set(sz, sz * (0.8 + 0.4 * ((j * 3) % 2)), sz);
          this._e.set((j % 3 - 1) * 0.5, j * 1.7 + i, (j % 2 - 0.5) * 0.6);
          this._q2.setFromEuler(this._e).premultiply(q);
          m.compose(this._v.set(wx, wy, wz), this._q2, s); C.setMatrixAt(ci, m);
          c.setHex(mat.col).multiplyScalar(0.85 + 0.15 * (j % 2)); C.setColorAt(ci, c); ci++;
        }
      }
    });
    M.count = this.pits.length; C.count = ci;
    M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true;
    C.instanceMatrix.needsUpdate = true; C.instanceColor.needsUpdate = true;
  }
  addScar(id, a, k, t, emit) {
    const key = k === 'ecorce' ? 'e' : k === 'resine' ? 'r' : 'b';
    const L = this.last.get(id) || {}; L[key] = t; this.last.set(id, L);
    if (k !== 'branche') {
      this.scars.push({ id, a, k, t });
      if (this.scars.length > MAX_SCARS) this.scars.shift();
      this.layoutScars();
    }
    if (emit) this.g.net.emit(['scar', id, +a.toFixed(2), k, Math.round(t)]);
  }
  layoutScars() {
    const M = this.scarMesh, veg = this.g.veg, m = this._m, q = this._q, s = this._sc, c = this._c;
    let n = 0;
    for (const S of this.scars) {
      const t = veg.treeById(S.id);
      if (!t || veg.removed.has(t.id) || veg.dyn.get(t.id) && veg.dyn.get(t.id).state !== 'standing') continue;
      const y = t.y + 1.5 + (S.k === 'resine' ? 0.1 : 0);
      if (S.rr === undefined) S.rr = this.trunkRadius(t, S.a, y);
      const r = S.rr + 0.004;
      q.setFromAxisAngle(this._up, S.a);
      s.set(r, S.k === 'ecorce' ? 1.2 : 0.85, r);
      m.compose(this._v.set(t.x, y, t.z), q, s); M.setMatrixAt(n, m);
      c.setHex(S.k === 'ecorce' ? 0xb7784a : 0xcfae7a); M.setColorAt(n, c); n++;
    }
    M.count = n; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }
  // rayon réel du tronc à la hauteur de l'entaille : lancer de rayon sur la géométrie du tronc de cet arbre
  trunkRadius(t, a, y) {
    const veg = this.g.veg, G = veg.geo && veg.geo[t.sp] && veg.geo[t.sp][0];
    if (!G || !t.m) return t.r * 0.9;
    if (!this._tm) { this._tm = new THREE.Mesh(G.trunk, new THREE.MeshBasicMaterial()); this._tm.matrixAutoUpdate = false; this._rc = new THREE.Raycaster(); }
    this._tm.geometry = G.trunk; this._tm.matrixWorld.fromArray(t.m);
    const sa = Math.sin(a), ca = Math.cos(a);
    this._rc.set(new THREE.Vector3(t.x + sa * 3, y, t.z + ca * 3), new THREE.Vector3(-sa, 0, -ca)); this._rc.far = 3.2;
    const hit = this._rc.intersectObject(this._tm, false)[0];
    return hit ? Math.hypot(hit.point.x - t.x, hit.point.z - t.z) : t.r * 0.9;
  }
  // ------------------------------------------------------------------ boucle
  update(dt, ctx) {
    // la neige fond dans le sac au chaud
    this.meltT -= dt;
    if (this.meltT <= 0) {
      this.meltT = 6;
      const inv = this.g.inv, n = inv.count('neige');
      if (n && (ctx.air > 1.5 || ctx.fire > 3)) {
        const k = clamp((ctx.air - 1.5) / 12 + ctx.fire / 20, 0, 1);
        if (Math.random() < k * 0.5) {
          inv.remove('neige', 1);
          if (inv.count('pot')) { inv.remove('pot', 1); inv.add('potEau', 1, this.g.time); this.g.ui.toast('La neige a fondu dans le pot'); }
          else this.g.ui.toast('Une boule de neige a fondu dans ton sac');
        }
      }
    }
    // entailles : les arbres abattus perdent la leur
    this.scarT -= dt;
    if (this.scarT <= 0) { this.scarT = 4; if (this.scars.length) this.layoutScars(); }
  }
  // ------------------------------------------------------------------ réseau et sauvegarde
  onNet(e) {
    switch (e[0]) {
      case 'dig': { const [, x, y, z, m] = e; if (MATS[m]) { this.addPit(x, y, z, m, false); this.remoteSound('dig', m, x, z); } return true; }
      case 'scar': { const [, id, a, k, t] = e; this.addScar(id, a, k, t, false); this.remoteSound(k === 'branche' ? 'crack' : 'saw', null, null, null, id); return true; }
      case 'char': { const F = this.g.fires.list.get(e[1]); if (F) F.char = e[2]; return true; }
      case 'daub': this.setDaub(e[1], false); return true;
      case 'litter': this.setLitter(e[1], e[2], false); return true;
    }
    return false;
  }
  remoteSound(ev, m, x, z, treeId) {
    const A = this.g.audio; if (!A || !A.on || !A.gather) return;
    if (treeId) { const t = this.g.veg.treeById(treeId); if (t) { x = t.x; z = t.z; } }
    const p = x !== null && x !== undefined ? this.g.pan(x, z) : { pan: 0, vol: 0.5 };
    if (p.vol > 0.03) { const f = () => A.gather(ev, { kind: m ? MATS[m].kind : 'bark', id: m ? MATS[m].item : null }, p.pan, p.vol); if (x !== null && x !== undefined) this.g.sfxAt(x, z, f); else f(); }
  }
  save() {
    return {
      pits: this.pits.map(p => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), p.m, p.lv, +p.rot.toFixed(2), +p.nx.toFixed(3), +p.nz.toFixed(3)]),
      scars: this.scars.map(s => [s.id, +s.a.toFixed(2), s.k, Math.round(s.t)]),
      last: [...this.last].map(([id, L]) => [id, L.e ? Math.round(L.e) : 0, L.r ? Math.round(L.r) : 0, L.b ? Math.round(L.b) : 0]),
      daub: [...this.daub].filter(id => this.g.build.list.has(id)),
      litter: [...this.litter].filter(([id]) => this.g.build.list.has(id)).map(([id, t]) => [id, Math.round(t)]),
    };
  }
  load(S) {
    this.pits = []; this.scars = []; this.last.clear(); this.daub.clear(); this.litter.clear();
    if (S) {
      for (const id of S.daub || []) this.setDaub(id, false);
      for (const [id, t] of S.litter || []) this.setLitter(id, t, false);
      for (const [x, y, z, m, lv, rot, nx, nz] of S.pits || []) this.pits.push({ x, y, z, m, lv, rot, nx, nz });
      for (const [id, a, k, t] of S.scars || []) this.scars.push({ id, a, k, t });
      for (const [id, e, r, b] of S.last || []) this.last.set(id, { e: e || 0, r: r || 0, b: b || 0 });
    }
    this.layoutPits(); this.layoutScars();
  }
}
