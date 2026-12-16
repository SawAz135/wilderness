// WILDERNESS — construction libre et modulaire : foyer, lit de branchages, appentis, plancher, murs, porte, toit.
// Aperçu fantôme (vert/rouge), aimantation aux pièces voisines, assemblage animé rondin par rondin,
// collisions, appuis praticables, abri contre la pluie.
import * as THREE from 'three';
import { barkTexture, woodEndTexture } from './tex.js';
import { L_NEAR } from './terrain.js';
import { clamp, lerp, mulberry32 } from './noise.js';
import * as G from './geo.js';
import { rockMaterial } from './shaders.js';
import { pieceModel, pieceFrame } from './industry.js';

export const PIECES = {
  foyer:    { name: 'Foyer de pierres', need: { pierre: 6 }, desc: 'Cercle de pierres pour un feu. S’alimente en branches et bûches.' },
  lit:      { name: 'Lit de branchages', need: { branche: 8, fibres: 4 }, desc: 'Couche isolée du sol. On y dort et on s’y réveille.' },
  appentis: { name: 'Appentis', need: { rondin: 2, branche: 10, cordelette: 2 }, desc: 'Abri rapide : faîtière sur deux fourches, toit de ramures.' },
  plancher: { name: 'Plancher de rondins', need: { rondin: 5 }, desc: 'Plateforme de 2,4 m sur lambourdes. Base d’une cabane.' },
  mur:      { name: 'Mur de rondins', need: { rondin: 6 }, desc: 'Rondins empilés, entailles aux angles. 2,4 m.' },
  porte:    { name: 'Mur avec porte', need: { rondin: 5 }, desc: 'Mur percé d’une ouverture.' },
  toit:     { name: 'Toit de ramures', need: { rondin: 3, branche: 8 }, desc: 'Chevrons et ramures. Protège de la pluie.' },
  cheminee: { name: 'Cheminée de pierres', need: { pierre: 24, argile: 6, rondin: 1 }, desc: 'Âtre maçonné à l’argile et conduit de fumée. Chauffe toute la cabane ; la fumée sort par le toit.' },
  claie:    { name: 'Claie de séchage', need: { branche: 7, cordelette: 2 }, desc: 'Deux chevalets et des perches. La viande en lanières y sèche ; au-dessus d’un feu, elle fume et se garde l’hiver.' },
  coffre:   { name: 'Coffre de bûches', need: { buche: 6, cordelette: 2 }, desc: 'Rangement partagé : ce qu’on y dépose reste à la cabane, pour toi et ton partenaire.' },
  collet:   { name: 'Collet', need: { cordelette: 1, branche: 2 }, desc: 'Nœud coulant tendu par une perche ployée, sur une coulée de lièvres en lisière. À relever chaque jour.' },
  potager:  { name: 'Potager', need: { rondin: 2, branche: 4, pierre: 4 }, desc: 'Terre retournée dans un cadre de rondins. On y repique orties, myrtilles et cèpes ; il faut arroser.' },
  // ---- électricité (âge industriel et au-delà)
  eolienneP: { name: 'Petite éolienne', elec: 1, need: { planche: 6, fer: 4, fil: 3 }, desc: 'Pylône de 6 m, rotor tripale qui se tourne face au vent. Jusqu’à 1,6 kW par grand vent, pour tout ce qui est relié à moins de 45 m.' },
  panneau:  { name: 'Panneau solaire', elec: 1, need: { verre: 3, fer: 2, fil: 2 }, desc: 'Module de cellules sous verre, incliné vers le soleil. 0,9 kW en plein soleil, rien la nuit.' },
  lampe:    { name: 'Lampe électrique', elec: 1, need: { fer: 1, verre: 1, fil: 2 }, desc: 'Réverbère à lanterne. S’allume seul à la tombée de la nuit, s’il y a du courant.' },
  scie:     { name: 'Scie circulaire', elec: 1, need: { fer: 3, planche: 3, fil: 2 }, desc: 'Banc de sciage électrique : un rondin devient quatre planches en trois secondes. Demande 0,8 kW.' },
  borne:    { name: 'Borne de recharge', elec: 1, need: { fer: 2, fil: 4 }, desc: 'Recharge les engins électriques garés à moins de 10 m. Demande 0,8 kW.' },
};
const W = 2.4;      // module de base
const LOG_R = 0.13;

export class Builder {
  constructor(scene, world, veg, leafMat) {
    this.scene = scene; this.world = world; this.veg = veg;
    this.list = new Map();
    this.bark = new THREE.MeshLambertMaterial({ map: barkTexture('pine'), color: 0xc8b8a4 });
    this.end = new THREE.MeshLambertMaterial({ map: woodEndTexture() });
    this.leafMat = leafMat;
    this.stoneMat = rockMaterial({ tint: 'vec3(0.72, 0.7, 0.67)', moss: '0.25' });
    this.ghostOk = new THREE.MeshBasicMaterial({ color: 0x9fe6a0, transparent: true, opacity: 0.35, depthWrite: false });
    this.ghostBad = new THREE.MeshBasicMaterial({ color: 0xff7a6a, transparent: true, opacity: 0.35, depthWrite: false });
    this.ghost = null; this.ghostType = null; this.rot = 0;
    this.anims = [];
    this.onWood = false;
    this.logGeo = new Map();
    this.plankMat = new THREE.MeshStandardMaterial({ map: woodEndTexture(), color: 0xb08a64, roughness: 0.88 });
    this.soilMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 });
    this.cordMat = new THREE.MeshStandardMaterial({ color: 0x8c7a56, roughness: 1 });
    this.clayMat = new THREE.MeshStandardMaterial({ color: 0x8e6e52, roughness: 1 });
    this.sootMat = new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 1 });
  }
  // maçonnerie : des dizaines de blocs fusionnés en une seule géométrie par assise (un seul appel de rendu)
  masonry(blocks, seed) {
    const R = mulberry32(seed), pos = [], col = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const [x, y, z, sx, sy, sz] of blocks) {
      const g = G.rock(41 + Math.floor(R() * 6), 1).toNonIndexed();
      e.set((R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.3); q.setFromEuler(e);
      m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz));
      g.applyMatrix4(m);
      pos.push(...g.attributes.position.array); col.push(...g.attributes.color.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.computeVertexNormals();
    return out;
  }
  log(len, r = LOG_R) {
    const k = len.toFixed(2) + ':' + r.toFixed(3);
    if (!this.logGeo.has(k)) this.logGeo.set(k, new THREE.CylinderGeometry(r, r * 1.04, len, 9, 1));
    return new THREE.Mesh(this.logGeo.get(k), [this.bark, this.end, this.end]);
  }
  // ------------------------------------------------------------------ géométrie des pièces (parties animées séparément)
  model(type, seed = 1) {
    const g = new THREE.Group(), parts = [];
    const R = mulberry32(seed);
    const P = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); parts.push(m); return m; };
    const boughs = (w, d, y0, slope, n, sx = 0) => {
      const gb = new G.GB();
      for (let i = 0; i < n; i++) {
        const u = R(), v = R();
        const p = new THREE.Vector3(sx + (u - 0.5) * w, y0 + v * slope, (v - 0.5) * d);
        const L = new THREE.Vector3(0.9 + R() * 0.4, 0, (R() - 0.5) * 0.6);
        const Wd = new THREE.Vector3(0, 0, 0.6).applyAxisAngle(new THREE.Vector3(1, 0, 0), (R() - 0.5) * 0.8);
        gb.card(p, L, Wd, 0, new THREE.Vector3(0, 1, 0), [0.6, 0.95], 0.1, true);
      }
      const m = new THREE.Mesh(gb.build(), this.leafMat); return m;
    };
    switch (type) {
      case 'foyer': {
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2;
          const s = new THREE.Mesh(G.rock(31 + (i % 3), 1), this.stoneMat); const sc = 0.2;
          s.scale.set(sc * 1.2, sc, sc); P(s, Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62, 0, -a, 0);
        }
        break;
      }
      case 'lit': {
        P(this.log(2.0, 0.07), -0.45, 0.07, 0, Math.PI / 2, 0, 0);
        P(this.log(2.0, 0.07), 0.45, 0.07, 0, Math.PI / 2, 0, 0);
        P(this.log(0.98, 0.06), 0, 0.06, -0.97, 0, 0, Math.PI / 2);
        P(this.log(0.98, 0.06), 0, 0.06, 0.97, 0, 0, Math.PI / 2);
        for (let k = 0; k < 3; k++) P(boughs(1.8, 0.85, 0.12 + k * 0.05, 0.02, 16), 0, 0, 0, 0, Math.PI / 2, 0);
        break;
      }
      case 'appentis': {
        // deux fourches, faîtière, perches de toit, ramures
        for (const sx of [-1.2, 1.2]) {
          P(this.log(1.85, 0.06), sx, 0.92, 0, 0, 0, sx * 0.05);
          P(this.log(0.4, 0.04), sx + 0.08 * Math.sign(sx), 1.82, 0, 0, 0, -Math.sign(sx) * 0.6);
        }
        P(this.log(2.8, 0.08), 0, 1.8, 0, 0, 0, Math.PI / 2);
        // perches : de la faîtière (y 1,8 ; z 0) jusqu'au sol (z 1,9)
        for (let i = 0; i < 6; i++) { const x = -1.2 + i * 0.48; P(this.log(2.8, 0.045), x, 0.9, 0.95, -0.814, 0, 0); }
        P(boughs(2.7, 2.6, 0, 0, 46), 0, 0.99, 1.0, 0.758, 0, 0);
        break;
      }
      case 'plancher': {
        for (const z of [-0.95, 0.95]) P(this.log(W + 0.2, 0.12), 0, 0.12, z, 0, 0, Math.PI / 2);
        for (let i = 0; i < 9; i++) { const x = -W / 2 + 0.135 + i * 0.266; P(this.log(W, 0.133), x, 0.36, 0, Math.PI / 2, 0, 0); }
        for (const [x, z] of [[-1.1, -0.95], [1.1, -0.95], [-1.1, 0.95], [1.1, 0.95]]) P(this.log(1.2, 0.1), x, -0.48, z);
        break;
      }
      case 'mur': case 'porte': {
        const n = 8;
        for (let i = 0; i < n; i++) {
          const y = LOG_R + i * 2 * LOG_R * 0.98;
          if (type === 'porte' && i < 7) {
            P(this.log(0.78, LOG_R), -0.82, y, 0, 0, 0, Math.PI / 2);
            P(this.log(0.78, LOG_R), 0.82, y, 0, 0, 0, Math.PI / 2);
          } else P(this.log(W + 0.3, LOG_R), 0, y, 0, 0, 0, Math.PI / 2);
        }
        if (type === 'porte') for (const x of [-0.45, 0.45]) P(this.log(1.85, 0.06), x, 0.92, 0.12);
        break;
      }
      case 'claie': {
        // deux chevalets en X (perches liées), perche haute dans la fourche, perche basse liée aux pieds
        for (const sx of [-1.05, 1.05]) {
          P(this.log(2.0, 0.035), sx, 0.92, -0.25, 0.27, 0, 0);
          P(this.log(2.0, 0.035), sx, 0.92, 0.25, -0.27, 0, 0);
          const tie = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10), this.cordMat); P(tie, sx, 1.85, 0, Math.PI / 2, 0, 0);
          const tie2 = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 5, 10), this.cordMat); P(tie2, sx, 1.26, 0.17, 0, Math.PI / 2, 0);
        }
        P(this.log(2.4, 0.03), 0, 1.68, 0, 0, 0, Math.PI / 2);
        P(this.log(2.4, 0.028), 0, 1.27, 0.17, 0, 0, Math.PI / 2);
        break;
      }
      case 'coffre': {
        // caisse de planches fendues, coins renforcés de rondins, couvercle à charnières de cordelette
        const B = (w, h, d, x, y, z) => P(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.plankMat), x, y, z);
        B(1.0, 0.05, 0.6, 0, 0.05, 0);
        for (const z of [-0.275, 0.275]) for (let i = 0; i < 3; i++) B(1.0, 0.145, 0.045, 0, 0.13 + i * 0.15, z);
        for (const x of [-0.48, 0.48]) for (let i = 0; i < 3; i++) B(0.045, 0.145, 0.52, x, 0.13 + i * 0.15, 0);
        for (const [x, z] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]]) P(this.log(0.5, 0.035), x, 0.27, z);
        const lid = new THREE.Group(); lid.position.set(0, 0.53, 0.3); g.add(lid); parts.push(lid);
        for (let i = 0; i < 4; i++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.045, 0.16), this.plankMat); pl.position.set(0, 0.022, -0.075 - i * 0.155); pl.castShadow = true; pl.receiveShadow = true; lid.add(pl); }
        for (const x of [-0.35, 0.35]) { const bat = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.6), this.plankMat); bat.position.set(x, 0.06, -0.31); lid.add(bat); }
        g.userData.lid = lid;
        break;
      }
      case 'collet': {
        // piquet, perche ployée en arc, ficelle, nœud coulant à hauteur de lièvre
        P(this.log(0.38, 0.02), 0.18, 0.12, 0);
        const N = 7, pts = [];
        for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector3(-0.7 + t * 0.95, Math.sin(t * Math.PI * 0.82) * 0.95, 0)); }
        for (let i = 0; i < N; i++) {
          const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
          const m = this.log(len + 0.02, 0.018 - i * 0.0015); m.position.copy(a).add(b).multiplyScalar(0.5);
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; g.add(m); parts.push(m);
        }
        const tip = pts[N];
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, tip.y - 0.2, 4), this.cordMat); P(cord, tip.x, (tip.y + 0.2) / 2, 0);
        const noose = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.004, 4, 16), this.cordMat); P(noose, tip.x, 0.14, 0, 0, Math.PI / 2, 0);
        g.userData.noose = noose;
        break;
      }
      case 'potager': {
        for (const z of [-0.65, 0.65]) P(this.log(2.6, 0.09), 0, 0.09, z, 0, 0, Math.PI / 2);
        for (const x of [-1.25, 1.25]) P(this.log(1.2, 0.085), x, 0.09, 0, Math.PI / 2, 0, 0);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 1.15), this.soilMat); P(soil, 0, 0.08, 0);
        for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.09), this.soilMat); P(f, 0, 0.17, -0.44 + i * 0.22, 0, 0, 0); f.scale.y = 1 + (i % 2) * 0.4; }
        for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(G.rock(31 + i, 1), this.stoneMat); st.scale.setScalar(0.13); P(st, -1.15 + i * 0.75, 0.05, 0.82, 0, i, 0); }
        break;
      }
      case 'cheminee': {
        // âtre (sole), jambages, contrecœur noirci, linteau de bois, hotte qui se resserre, conduit jusqu'au-dessus du toit
        const C = 0.21, blocks = { base: [], walls: [], hood: [], stack: [] };
        const course = (arr, y, x0, x1, z, hz) => { for (let x = x0; x <= x1 + 1e-3; x += 0.3) arr.push([x, y, z, 0.17 + Math.random() * 0.03, C * 0.55, hz]); };
        for (let z = -0.25; z <= 0.45; z += 0.3) course(blocks.base, 0.12, -0.75, 0.75, z, 0.17);
        course(blocks.base, 0.34, -0.75, 0.75, 0.45, 0.17); course(blocks.base, 0.34, -0.75, 0.75, -0.25, 0.15);
        for (let y = 0.55; y < 1.4; y += C) {
          course(blocks.walls, y, -0.75, 0.75, 0.5, 0.15);                            // contrecœur
          for (const x of [-0.68, 0.68]) for (let z = -0.15; z <= 0.36; z += 0.25) blocks.walls.push([x, y, z, 0.15, C * 0.55, 0.15]);
        }
        let w = 0.75;
        for (let y = 1.5, i = 0; y < 2.1; y += C, i++) { w = 0.75 - i * 0.14; course(blocks.hood, y, -w, w, 0.42, 0.14); course(blocks.hood, y, -w, w, -0.1 + i * 0.12, 0.13); for (const x of [-w, w]) blocks.hood.push([x, y, 0.16 + i * 0.06, 0.15, C * 0.55, 0.2]); }
        for (let y = 2.15; y < 3.35; y += C) { for (const [x, z] of [[-0.26, 0.2], [0.26, 0.2], [-0.26, 0.5], [0.26, 0.5], [0, 0.2], [0, 0.5]]) blocks.stack.push([x, y, z, 0.15, C * 0.55, 0.13]); }
        let k = 0;
        for (const part of ['base', 'walls', 'hood', 'stack']) { const m = new THREE.Mesh(this.masonry(blocks[part], 900 + k++), this.stoneMat); m.receiveShadow = true; P(m, 0, 0, 0); }
        // joints d'argile, suie sur le contrecœur, linteau
        const clay = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.06), this.clayMat); P(clay, 0, 0.95, 0.58);
        const soot = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.95), this.sootMat); P(soot, 0, 0.92, 0.39);
        P(this.log(1.7, 0.09), 0, 1.42, -0.15, 0, 0, Math.PI / 2);
        break;
      }
      case 'toit': {
        const sl = 0.42;
        // chevrons en pente douce, faîtière portée par deux poteaux
        for (let i = 0; i < 5; i++) { const x = -1.2 + i * 0.6; P(this.log(2.9, 0.07), x, 0.6, 0, Math.PI / 2 - sl, 0, 0); }
        P(this.log(W + 0.4, 0.09), 0, 1.2, 1.25, 0, 0, Math.PI / 2);
        for (const x of [-1.2, 1.2]) P(this.log(1.15, 0.08), x, 0.55, 1.25);
        P(boughs(2.7, 2.9, 0, 0, 56), 0, 0.7, 0, -sl, 0, 0);
        break;
      }
      default: pieceModel(type, g, P);
    }
    return { g, parts };
  }
  // ------------------------------------------------------------------ cadre local : collisions, appuis, couverture
  frame(type) {
    switch (type) {
      case 'foyer': return { cols: [], top: null, cover: null, r: 0.8 };
      case 'lit': return { cols: [], top: { hx: 0.5, hz: 1.0, y: 0.2 }, cover: null, r: 1.1 };
      case 'appentis': return { cols: [{ x: -1.2, z: 0, hx: 0.08, hz: 0.08, y0: 0, y1: 1.9 }, { x: 1.2, z: 0, hx: 0.08, hz: 0.08, y0: 0, y1: 1.9 }], top: null, cover: { hx: 1.4, hz: 1.2, z: 0.9, y: 1.8 }, r: 1.6 };
      case 'plancher': return { cols: [], top: { hx: W / 2, hz: W / 2, y: 0.49 }, cover: null, r: 1.7 };
      case 'mur': return { cols: [{ x: 0, z: 0, hx: W / 2 + 0.1, hz: LOG_R + 0.02, y0: -0.3, y1: 2.1 }], top: null, cover: null, r: 1.4 };
      case 'porte': return { cols: [{ x: -0.82, z: 0, hx: 0.42, hz: LOG_R + 0.02, y0: -0.3, y1: 2.1 }, { x: 0.82, z: 0, hx: 0.42, hz: LOG_R + 0.02, y0: -0.3, y1: 2.1 }, { x: 0, z: 0, hx: W / 2, hz: LOG_R, y0: 1.85, y1: 2.1 }], top: null, cover: null, r: 1.4 };
      case 'toit': return { cols: [], top: null, cover: { hx: 1.4, hz: 1.45, z: 0, y: 1.2 }, r: 1.8 };
      case 'cheminee': return { cols: [{ x: 0, z: 0.42, hx: 0.85, hz: 0.18, y0: -0.3, y1: 3.4 }, { x: -0.7, z: 0.05, hx: 0.12, hz: 0.25, y0: -0.3, y1: 1.5 }, { x: 0.7, z: 0.05, hx: 0.12, hz: 0.25, y0: -0.3, y1: 1.5 }], top: null, cover: null, r: 0.9 };
      case 'claie': return { cols: [], top: null, cover: null, r: 1.2 };
      case 'coffre': return { cols: [{ x: 0, z: 0, hx: 0.52, hz: 0.32, y0: -0.3, y1: 0.6 }], top: { hx: 0.5, hz: 0.3, y: 0.58 }, cover: null, r: 0.7 };
      case 'collet': return { cols: [], top: null, cover: null, r: 0.6 };
      case 'potager': return { cols: [], top: null, cover: null, r: 1.3 };
      default: return pieceFrame(type) || { cols: [], top: null, cover: null, r: 0.8 };
    }
  }
  // ------------------------------------------------------------------ placement et aimantation
  snap(type, x, z, yRay, rot) {
    const groundY = this.world.height(x, z);
    let best = null, bd = 1.6;
    for (const S of this.list.values()) {
      const d = Math.hypot(S.x - x, S.z - z);
      if (d > 4) continue;
      const c = Math.cos(S.rot), s = Math.sin(S.rot);
      const toW = (lx, lz) => [S.x + lx * c + lz * s, S.z - lx * s + lz * c];
      const cands = [];
      if (S.type === 'plancher') {
        const top = S.y + 0.49;
        if (type === 'plancher') for (const [lx, lz] of [[W, 0], [-W, 0], [0, W], [0, -W]]) { const [wx, wz] = toW(lx, lz); cands.push([wx, S.y, wz, S.rot]); }
        if (type === 'mur' || type === 'porte') for (const [lx, lz, r] of [[0, -W / 2 + LOG_R, 0], [0, W / 2 - LOG_R, 0], [-W / 2 + LOG_R, 0, Math.PI / 2], [W / 2 - LOG_R, 0, Math.PI / 2]]) { const [wx, wz] = toW(lx, lz); cands.push([wx, top, wz, S.rot + r]); }
        if (type === 'toit') { cands.push([S.x, top + 2.1, S.z, S.rot], [S.x, top + 2.1, S.z, S.rot + Math.PI]); }
        if (type === 'lit' || type === 'foyer' || type === 'coffre') { const [wx, wz] = toW(0.5, 0); cands.push([wx, top, wz, S.rot]); if (type === 'coffre') for (const [lx, lz] of [[0, -0.75], [0, 0.75]]) { const [cx2, cz2] = toW(lx, lz); cands.push([cx2, top, cz2, S.rot]); } }
        if (type === 'cheminee') for (const [ox, oz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          // dos de la cheminée contre le mur du bord, ouverture vers l'intérieur
          const [wx, wz] = toW(ox * (W / 2 - 0.72), oz * (W / 2 - 0.72));
          const dx = ox * c + oz * s, dz = -ox * s + oz * c;
          cands.push([wx, top - 0.12, wz, Math.atan2(dx, dz)]);
        }
      }
      if ((S.type === 'mur' || S.type === 'porte') && (type === 'mur' || type === 'porte')) {
        for (const [lx, lz, r] of [[W, 0, 0], [-W, 0, 0], [W / 2 - LOG_R, W / 2 - LOG_R, Math.PI / 2], [-W / 2 + LOG_R, W / 2 - LOG_R, Math.PI / 2], [W / 2 - LOG_R, -W / 2 + LOG_R, Math.PI / 2], [-W / 2 + LOG_R, -W / 2 + LOG_R, Math.PI / 2]]) {
          const [wx, wz] = toW(lx, lz); cands.push([wx, S.y, wz, S.rot + r]);
        }
      }
      if ((S.type === 'mur' || S.type === 'porte') && type === 'toit') {
        for (const lz of [1.2, -1.2]) { const [wx, wz] = toW(0, lz); cands.push([wx, S.y + 2.1, wz, S.rot + (lz > 0 ? 0 : Math.PI)]); }
      }
      for (const cd of cands) {
        const dd = Math.hypot(cd[0] - x, cd[2] - z);
        if (dd < bd) { bd = dd; best = { x: cd[0], y: cd[1], z: cd[2], rot: cd[3], snapped: true }; }
      }
    }
    if (best) return best;
    // pose libre sur le terrain
    let y = groundY;
    if (type === 'plancher') {
      const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => this.world.height(x + a * 1.1, z + b * 1.1));
      y = Math.max(...hs) - 0.2;
    } else if (type === 'mur' || type === 'porte') {
      const c = Math.cos(rot), s = Math.sin(rot);
      y = Math.min(this.world.height(x + c * 1.1, z - s * 1.1), this.world.height(x - c * 1.1, z + s * 1.1)) - 0.08;
    } else if (type === 'toit') y = groundY + 2.2;
    return { x, y, z, rot, snapped: false };
  }
  valid(type, p) {
    const w = this.world;
    if (type !== 'toit' && !p.snapped) {
      const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => w.height(p.x + a, p.z + b));
      if (Math.max(...hs) - Math.min(...hs) > (type === 'plancher' ? 1.3 : 0.9)) return 'Terrain trop pentu';
      if (w.waterLevel(p.x, p.z) > Math.min(...hs) - 0.1) return 'Trop près de l’eau';
    }
    // arbres dans l'emprise
    const fr = this.frame(type);
    for (const c of this.veg.nearChunks(p.x, p.z, 4)) for (const t of c.trees) {
      if (this.veg.removed.has(t.id)) continue;
      if (Math.hypot(t.x - p.x, t.z - p.z) < fr.r * 0.85 + t.r) return 'Un arbre gêne';
    }
    for (const S of this.list.values()) {
      if (S.type === type && Math.hypot(S.x - p.x, S.z - p.z) < 0.5 && Math.abs(S.y - p.y) < 0.5) return 'Déjà construit ici';
      if ((type === 'foyer') && S.type !== 'plancher' && Math.hypot(S.x - p.x, S.z - p.z) < 1.4) return 'Trop près d’une construction';
      if (type === 'cheminee' && S.type === 'cheminee' && Math.hypot(S.x - p.x, S.z - p.z) < 2) return 'Déjà une cheminée ici';
    }
    return null;
  }
  showGhost(type, eye, dir) {
    if (this.ghostType !== type) {
      this.hideGhost();
      const { g } = this.model(type, 3);
      g.traverse(o => { if (o.isMesh) { o.material = this.ghostOk; o.castShadow = false; o.receiveShadow = false; } o.layers.set(L_NEAR); });
      this.ghost = g; this.ghostType = type; this.scene.add(g);
    }
    // point visé au sol (marche le long du rayon)
    let hit = null;
    for (let t = 1.2; t < 7; t += 0.15) {
      const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t;
      if (y < this.world.height(x, z) + 0.05) { hit = { x, z, y }; break; }
    }
    if (!hit) { const t = 4.5; hit = { x: eye.x + dir.x * t, z: eye.z + dir.z * t }; }
    const p = this.snap(type, hit.x, hit.z, hit.y, this.rot);
    const why = this.valid(type, p);
    this.ghost.position.set(p.x, p.y, p.z); this.ghost.rotation.y = p.rot;
    const m = why ? this.ghostBad : this.ghostOk;
    m.opacity = 0.28 + 0.1 * Math.sin(performance.now() * 0.006);
    this.ghost.traverse(o => { if (o.isMesh) o.material = m; });
    this.ghostPos = p; this.ghostWhy = why;
    return { p, why };
  }
  hideGhost() { if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; this.ghostType = null; } }
  // ------------------------------------------------------------------ pose (locale ou distante)
  place(id, type, x, y, z, rot, animate = true) {
    if (this.list.has(id)) return this.list.get(id);
    const seed = Math.abs(Math.floor(x * 31 + z * 17)) + 1;
    const { g, parts } = this.model(type, seed);
    g.position.set(x, y, z); g.rotation.y = rot;
    g.traverse(o => o.layers.set(L_NEAR));
    this.scene.add(g);
    const S = { id, type, x, y, z, rot, g, frame: this.frame(type) };
    this.list.set(id, S);
    if (animate) {
      // assemblage : chaque élément tombe en place l'un après l'autre, léger rebond, poussière
      parts.forEach((m, i) => {
        const to = m.position.clone(), tr = m.rotation.clone();
        m.userData.to = to; m.userData.tr = tr;
        m.position.y += 1.6 + i * 0.05; m.rotation.x += (Math.random() - 0.5) * 0.6; m.rotation.z += (Math.random() - 0.5) * 0.4;
        m.visible = false;
        this.anims.push({ m, t: -i * 0.09, d: 0.42, from: m.position.clone(), fromR: m.rotation.clone(), S, last: i === parts.length - 1 });
      });
    }
    return S;
  }
  remove(id) { const S = this.list.get(id); if (!S) return; this.scene.remove(S.g); this.list.delete(id); }
  update(dt, onThud) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const A = this.anims[i]; A.t += dt;
      if (A.t < 0) continue;
      A.m.visible = true;
      const k = clamp(A.t / A.d, 0, 1);
      // chute accélérée puis petit rebond amorti
      const e = k < 0.75 ? Math.pow(k / 0.75, 2) : 1 - Math.sin((k - 0.75) / 0.25 * Math.PI) * 0.08;
      A.m.position.lerpVectors(A.from, A.m.userData.to, e);
      A.m.rotation.set(lerp(A.fromR.x, A.m.userData.tr.x, Math.min(1, k * 1.3)), lerp(A.fromR.y, A.m.userData.tr.y, k), lerp(A.fromR.z, A.m.userData.tr.z, Math.min(1, k * 1.3)));
      if (k >= 0.75 && !A.th) { A.th = true; onThud && onThud(A.S, A.m, A.last); }
      if (k >= 1) { A.m.position.copy(A.m.userData.to); A.m.rotation.copy(A.m.userData.tr); this.anims.splice(i, 1); }
    }
  }
  // ------------------------------------------------------------------ physique
  local(S, x, z) { const c = Math.cos(S.rot), s = Math.sin(S.rot), dx = x - S.x, dz = z - S.z; return [dx * c - dz * s, dx * s + dz * c]; }
  collide(p, rad) {
    for (const S of this.list.values()) {
      if (Math.abs(S.x - p.x) > 4 || Math.abs(S.z - p.z) > 4) continue;
      for (const C of S.frame.cols) {
        if (p.y + 1.6 < S.y + C.y0 || p.y > S.y + C.y1 - 0.3) continue;
        let [lx, lz] = this.local(S, p.x, p.z); lx -= C.x; lz -= C.z;
        const ox = C.hx + rad - Math.abs(lx), oz = C.hz + rad - Math.abs(lz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) lx += Math.sign(lx) * ox; else lz += Math.sign(lz) * oz;
          lx += C.x; lz += C.z;
          const c = Math.cos(S.rot), s = Math.sin(S.rot);
          p.x = S.x + lx * c + lz * s; p.z = S.z - lx * s + lz * c;
        }
      }
    }
  }
  // un animal (cercle de rayon r au sol) bute-t-il contre un mur ou une porte fermée ?
  blocked(x, z, r) {
    for (const S of this.list.values()) {
      if (Math.abs(S.x - x) > 4 || Math.abs(S.z - z) > 4) continue;
      for (const C of S.frame.cols) {
        let [lx, lz] = this.local(S, x, z); lx -= C.x; lz -= C.z;
        if (Math.abs(lx) < C.hx + r && Math.abs(lz) < C.hz + r) return true;
      }
    }
    return false;
  }
  supportAt(x, z, y) {
    let best = -Infinity; this.onWood = false;
    for (const S of this.list.values()) {
      const T = S.frame.top; if (!T) continue;
      if (Math.abs(S.x - x) > 3 || Math.abs(S.z - z) > 3) continue;
      const [lx, lz] = this.local(S, x, z);
      if (Math.abs(lx) < T.hx && Math.abs(lz) < T.hz) {
        const top = S.y + T.y;
        if (top < y + 0.6 && top > best) { best = top; this.onWood = true; }
      }
    }
    return best;
  }
  sheltered(x, y, z) {
    for (const S of this.list.values()) {
      const C = S.frame.cover; if (!C) continue;
      if (Math.abs(S.x - x) > 4 || Math.abs(S.z - z) > 4) continue;
      const [lx, lz] = this.local(S, x, z);
      if (Math.abs(lx) < C.hx && Math.abs(lz - C.z) < C.hz && y < S.y + C.y + 0.5) return true;
    }
    return this.extraShelter ? !!this.extraShelter(x, y, z) : false;
  }
  target(eye, dir, reach = 3) {
    let best = null, bd = reach;
    for (const S of this.list.values()) {
      const ox = S.x - eye.x, oz = S.z - eye.z, oy = S.y + 0.5 - eye.y;
      const t = ox * dir.x + oy * dir.y + oz * dir.z;
      if (t < 0 || t > reach + 1.5) continue;
      const px = eye.x + dir.x * t - S.x, pz = eye.z + dir.z * t - S.z;
      const d = Math.hypot(px, pz);
      if (d < S.frame.r * 0.8 && t < bd) { bd = t; best = S; }
    }
    return best;
  }
  bedNear(x, z) { for (const S of this.list.values()) if (S.type === 'lit' && Math.hypot(S.x - x, S.z - z) < 1.6) return S; return null; }
}
