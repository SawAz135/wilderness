// WILDERNESS — l'âge industriel à portée de main.
// · Le hameau produit vraiment : chaque matin, l'atelier et la scierie débitent des planches, la forge bat le fer (la mine
//   l'abonde), la carrière extrait la pierre, les salines donnent le sel, le séchoir à plantes des remèdes, la cabane de
//   pêcheur du poisson, le jardin sauvage des baies, l'étal et le comptoir des marchandises (verre, fil, cuir). Tout est
//   posé devant le bâtiment, en tas qu'on ramasse (partagé en coopération, l'hôte fait foi).
// · On construit l'électricité soi-même : petite éolienne (le rotor s'oriente au vent réel et tourne avec lui), panneau
//   solaire (rendement selon le soleil et les nuages), lampes (vraie lumière la nuit), scie circulaire (un rondin → quatre
//   planches), borne de recharge (engins électriques). Câbles tendus entre les pièces ; le réseau du hameau (barrage,
//   éoliennes, moulin, champ solaire) alimente tout ce qui est près du foyer.
// · Les tours de guet et observatoires annoncent le temps ; l'affût du pisteur fait revenir le gibier ; le jardin sauvage
//   fait repousser la cueillette ; la carrière allège la pierre des constructions.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './noise.js';
import { L_NEAR, L_FAR } from './terrain.js';
import { ITEMS } from './items.js';

const DAY = 86400, TAU = Math.PI * 2;
export const LINK = 45;          // portée d'un câble (m)
const GRID_R = 420;              // le réseau du hameau dessert les abords du foyer
const CAP = 16;                  // un tas devant un bâtiment ne dépasse pas ce nombre par objet

// pièces électriques : rôle, point d'attache du câble (repère local), puissance consommée (kW)
export const ELEC = {
  eolienneP: { gen: 'wind', at: [0.42, 0.95, 0.0] },
  panneau: { gen: 'sun', at: [0.95, 0.55, 0.35] },
  lampe: { use: 0.06, at: [0.0, 2.62, 0.0] },
  scie: { use: 1.1, at: [-0.62, 0.72, 0.28] },
  borne: { use: 1.4, at: [0.0, 1.32, 0.12] },
};
const IS_GEN = (t) => ELEC[t] && ELEC[t].gen;

// production quotidienne d'un bâtiment achevé : [objet, nombre]
const PROD = {
  atelier: (g) => [['planche', g.settle.built('scierie') ? 2 : 3]],
  scierie: () => [['planche', 5]],
  forge: (g) => [['fer', g.settle.built('mine') ? 3 : 1]],
  carriere: () => [['pierre', 6]],
  mine: () => [['pierre', 3]],
  salines: () => [['sel', 3]],
  herbier: () => [['pansement', 2], ['mousse', 1]],
  jardin: () => [['baies', 4], ['champignon', 1]],
  cabanePecheur: (g) => [['poisson', g.destiny.has('filets') ? 3 : 2]],
  huttesIles: (g, d, m) => (m.key.length + d) % 3 ? [] : [['coco', 1]],
  etal: (g, d) => d % 2 ? [['verre', 1], ['fer', 1]] : [['cuir', 1], ['sel', 1], ['fil', 1]],
  comptoir: (g, d) => d % 2 ? [] : [['verre', 2], ['fil', 2], ['coco', 1]],
  usine: () => [['fer', 3], ['verre', 2], ['fil', 4]],
};
const PROD_NAME = { atelier: 'l’atelier', scierie: 'la scierie', forge: 'la forge', carriere: 'la carrière', mine: 'la mine', salines: 'les salines', herbier: 'le séchoir à plantes', jardin: 'le jardin sauvage', cabanePecheur: 'la cabane de pêcheur', huttesIles: 'les insulaires', etal: 'le marchand', comptoir: 'le comptoir', usine: 'l’usine' };
const FORECASTERS = ['tourGuet', 'observatoire', 'tourObservation', 'antenne'];

// ------------------------------------------------------------------ matériaux et modèles des pièces
let _m = null;
function mats() {
  if (_m) return _m;
  const cells = document.createElement('canvas'); cells.width = 256; cells.height = 512;
  { const c = cells.getContext('2d'); c.fillStyle = '#0d1a2e'; c.fillRect(0, 0, 256, 512);
    for (let j = 0; j < 12; j++) for (let i = 0; i < 6; i++) {
      const x = 6 + i * 41.5, y = 6 + j * 42;
      const gr = c.createLinearGradient(x, y, x + 38, y + 38); gr.addColorStop(0, '#1d3a66'); gr.addColorStop(1, '#0f2244');
      c.fillStyle = gr; c.fillRect(x, y, 38, 38);
      c.strokeStyle = 'rgba(190,200,220,0.35)'; c.lineWidth = 1; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(x + k * 9.5, y); c.lineTo(x + k * 9.5, y + 38); c.stroke(); }
      c.fillStyle = 'rgba(210,215,225,0.5)'; c.fillRect(x, y + 18, 38, 1.5);
    } }
  const tex = new THREE.CanvasTexture(cells); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  _m = {
    steel: new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.38, metalness: 0.85 }),
    galva: new THREE.MeshStandardMaterial({ color: 0xa9adb0, roughness: 0.55, metalness: 0.7 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.6, metalness: 0.3 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe9eae6, roughness: 0.42, metalness: 0.05 }),
    blade: new THREE.MeshStandardMaterial({ color: 0xf1f0ea, roughness: 0.3, metalness: 0.05 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x9c9a94, roughness: 0.95 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ color: 0xb08a5e, roughness: 0.8 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb8733e, roughness: 0.35, metalness: 0.9 }),
    cells: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.35 }),
    sawBlade: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.22, metalness: 0.95, side: THREE.DoubleSide }),
    orange: new THREE.MeshStandardMaterial({ color: 0xd8621f, roughness: 0.5, metalness: 0.1 }),
  };
  return _m;
}
const cylY = (r0, r1, h, n = 10) => { const g = new THREE.CylinderGeometry(r1, r0, h, n); g.translate(0, h / 2, 0); return g; };
function strut(M, a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), l = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 6), M); m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
}

// P(mesh, x, y, z, rx, ry, rz) : ajoute une pièce animée à l'assemblage ; g : groupe racine (pièces mobiles hors assemblage)
export function pieceModel(type, g, P) {
  const M = mats(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  // pièce déjà orientée (entretoise) : garde sa position et son orientation dans l'assemblage animé
  const Q = (m) => { const p = m.position.clone(), q = m.quaternion.clone(); P(m, p.x, p.y, p.z); m.quaternion.copy(q); return m; };
  switch (type) {
    case 'eolienneP': {
      // massif de béton, pylône tripode en treillis, nacelle orientable, rotor tripale, gouvernail
      P(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.32, 14), M.concrete), 0, 0.12, 0);
      const H = 6.4, legs = [0, 1, 2].map(i => { const a = i / 3 * TAU + 0.5; return [Math.cos(a), Math.sin(a)]; });
      for (const [c, s] of legs) Q(strut(M.galva, V(c * 0.62, 0.28, s * 0.62), V(c * 0.09, H, s * 0.09), 0.035));
      for (let k = 0; k < 5; k++) {
        const y0 = 0.3 + k * (H - 0.4) / 5, y1 = 0.3 + (k + 1) * (H - 0.4) / 5, w0 = lerp(0.62, 0.09, (y0 - 0.28) / (H - 0.28)), w1 = lerp(0.62, 0.09, (y1 - 0.28) / (H - 0.28));
        for (let i = 0; i < 3; i++) { const [c0, s0] = legs[i], [c1, s1] = legs[(i + 1) % 3]; Q(strut(M.galva, V(c0 * w0, y0, s0 * w0), V(c1 * w1, y1, s1 * w1), 0.014)); Q(strut(M.galva, V(c0 * w0, y0, s0 * w0), V(c1 * w0, y0, s1 * w0), 0.012)); }
      }
      // boîtier de raccordement et gaine
      P(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.14), M.white), 0.42, 0.95, 0);
      P(new THREE.Mesh(cylY(0.018, 0.018, H - 1.1, 6), M.dark), 0.12, 1.1, 0.05);
      const nac = new THREE.Group(); nac.position.set(0, H, 0); g.add(nac);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 6, 12), M.white); body.rotation.x = Math.PI / 2; nac.add(body);
      const boom = strut(M.galva, V(0, 0.02, 0.3), V(0, 0.08, 1.45), 0.022); nac.add(boom);
      const vane = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.55, 0.62), M.white); vane.position.set(0, 0.16, 1.55); nac.add(vane);
      const rotor = new THREE.Group(); rotor.position.set(0, 0, -0.45); nac.add(rotor);
      const hub = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 14), M.white); hub.rotation.x = -Math.PI / 2; hub.position.z = -0.1; rotor.add(hub);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Group(); b.rotation.z = i / 3 * TAU; rotor.add(b);
        // pale effilée et vrillée : quatre tronçons, corde et calage décroissants
        for (let s = 0; s < 4; s++) {
          const L = 0.42, y = 0.14 + s * L + L / 2, ch = lerp(0.16, 0.05, s / 3);
          const seg = new THREE.Mesh(new THREE.BoxGeometry(ch, L, 0.018), M.blade); seg.position.y = y; seg.rotation.y = lerp(0.42, 0.12, s / 3); b.add(seg);
        }
      }
      g.userData.nac = nac; g.userData.rotor = rotor;
      break;
    }
    case 'panneau': {
      // châssis galvanisé incliné, module de 72 cellules sous verre, cadre alu, boîte de jonction
      const tilt = 0.62, w = 1.9, d = 1.05;
      for (const [x, z, h] of [[-0.85, -0.4, 0.45], [0.85, -0.4, 0.45], [-0.85, 0.42, 1.1], [0.85, 0.42, 1.1]]) P(new THREE.Mesh(cylY(0.03, 0.03, h, 8), M.galva), x, 0, z);
      for (const x of [-0.85, 0.85]) Q(strut(M.galva, V(x, 0.45, -0.4), V(x, 1.1, 0.42), 0.022));
      for (const z of [-0.4, 0.42]) P(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.04), M.galva), 0, z < 0 ? 0.45 : 1.1, z);
      const panel = new THREE.Group(); panel.position.set(0, 0.8, 0.01); panel.rotation.x = -tilt;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, d), [M.galva, M.galva, M.cells, M.dark, M.galva, M.galva]); panel.add(glass);
      for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, d + 0.03), M.galva); f.position.set(sx * w / 2, 0, 0); panel.add(f); }
      for (const sz of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.05, 0.03), M.galva); f.position.set(0, 0, sz * d / 2); panel.add(f); }
      P(panel, 0, 0.8, 0.01, -tilt, 0, 0);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), M.dark), 0.95, 0.5, 0.35);
      break;
    }
    case 'lampe': {
      // réverbère : socle, fût, crosse, lanterne vitrée (s'allume la nuit s'il y a du courant)
      P(new THREE.Mesh(cylY(0.14, 0.11, 0.25, 12), M.dark), 0, 0, 0);
      P(new THREE.Mesh(cylY(0.05, 0.035, 2.5, 10), M.dark), 0, 0.25, 0);
      const arm = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.018, 6, 14, Math.PI / 2), M.dark); P(arm, 0.22, 2.68, 0, 0, 0, Math.PI / 2);
      P(new THREE.Mesh(cylY(0.13, 0.05, 0.12, 12), M.dark), 0.44, 2.64, 0);
      const glassM = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.82, emissive: new THREE.Color(0xffc98a), emissiveIntensity: 0 });
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.2, 12), glassM); P(bulb, 0.44, 2.52, 0);
      P(new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.1, 12), M.dark), 0.44, 2.79, 0);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.06), M.dark), 0, 1.05, 0.05);
      g.userData.glass = glassM; g.userData.lightAt = [0.44, 2.45, 0];
      break;
    }
    case 'scie': {
      // banc de sciage : plateau de planches, piètement d'acier, moteur, lame de 50 cm, carter, interrupteur, rondins
      for (const [x, z] of [[-0.62, -0.32], [0.62, -0.32], [-0.62, 0.32], [0.62, 0.32]]) P(new THREE.Mesh(cylY(0.025, 0.025, 0.82, 6), M.steel), x, 0, z);
      for (const z of [-0.32, 0.32]) P(new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.04, 0.04), M.steel), 0, 0.3, z);
      for (let i = 0; i < 5; i++) P(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.045, 0.15), M.wood), 0, 0.84, -0.3 + i * 0.15);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.26), M.orange), 0.0, 0.5, 0.0);
      P(new THREE.Mesh(cylY(0.09, 0.09, 0.3, 12), M.dark), 0.0, 0.48, 0.18, Math.PI / 2, 0, 0);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.42), M.orange), 0.0, 1.05, 0.0);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.06), M.dark), -0.55, 0.9, 0.36);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.03), new THREE.MeshStandardMaterial({ color: 0x18c040, emissive: 0x18c040, emissiveIntensity: 0.6 })), -0.55, 0.92, 0.395);
      const blade = new THREE.Group(); blade.position.set(0, 0.86, 0); g.add(blade);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.004, 36), M.sawBlade); disc.rotation.z = Math.PI / 2; blade.add(disc);
      for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.03, 0.02), M.steel); t.position.set(0, Math.sin(a) * 0.26, Math.cos(a) * 0.26); t.rotation.x = -a; blade.add(t); }
      const hubS = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), M.dark); hubS.rotation.z = Math.PI / 2; blade.add(hubS);
      g.userData.blade = blade;
      break;
    }
    case 'borne': {
      // borne de recharge : fût arrondi, écran, câble spiralé et prise
      P(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.3), M.concrete), 0, 0, 0);
      P(new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 1.0, 6, 14), M.white), 0, 0.72, 0);
      const scr = new THREE.MeshStandardMaterial({ color: 0x0b1c14, emissive: new THREE.Color(0x2ee07a), emissiveIntensity: 0.25, roughness: 0.2 });
      P(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.02), scr), 0, 1.1, -0.15);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), M.dark), 0, 1.38, -0.05);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 6, 18), M.rubber); P(coil, 0.16, 0.85, 0.0, 0, Math.PI / 2, 0);
      P(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), M.dark), 0.2, 0.62, 0.0);
      g.userData.screen = scr;
      break;
    }
  }
}
export function pieceFrame(type) {
  switch (type) {
    case 'eolienneP': return { cols: [{ x: 0, z: 0, hx: 0.55, hz: 0.55, y0: -0.3, y1: 6.5 }], top: null, cover: null, r: 0.9 };
    case 'panneau': return { cols: [{ x: 0, z: 0, hx: 0.98, hz: 0.55, y0: -0.3, y1: 1.2 }], top: null, cover: null, r: 1.1 };
    case 'lampe': return { cols: [{ x: 0, z: 0, hx: 0.12, hz: 0.12, y0: -0.3, y1: 2.8 }], top: null, cover: null, r: 0.35 };
    case 'scie': return { cols: [{ x: 0, z: 0, hx: 0.72, hz: 0.38, y0: -0.3, y1: 0.95 }], top: null, cover: null, r: 0.9 };
    case 'borne': return { cols: [{ x: 0, z: 0, hx: 0.2, hz: 0.18, y0: -0.3, y1: 1.45 }], top: null, cover: null, r: 0.4 };
  }
  return null;
}

// ------------------------------------------------------------------ le système
export class Industry {
  constructor(game) {
    this.g = game;
    this.pieces = new Map();                  // id → { S, type, out, avail, lit, on, spin, sawT }
    this.lamps = {};                          // id → allumée (choix du joueur), partagé
    this.prod = {};                           // clé du bâtiment → id du tas de production
    this.lastDay = null; this.lastHalf = null; this.alerted = {};
    this.lights = [];
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffd6a0, 0, 18, 1.7); l.layers.enableAll(); game.scene.add(l); this.lights.push(l); }
    this.cables = new THREE.Group(); game.scene.add(this.cables); this.cablesDirty = true;
    this.cableMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
    this.calcT = 0; this.sawSfx = null;
  }
  reset() { for (const P of this.pieces.values()) void P; this.pieces.clear(); this.lamps = {}; this.prod = {}; this.lastDay = null; this.lastHalf = null; this.alerted = {}; this.cablesDirty = true; }
  // ---------------------------------------------------------------- déblocage par le destin
  unlocked(type) {
    const D = this.g.destiny, elec = D.era >= 2 || D.has('barrage') || D.has('eolienne') || D.has('solaire');
    if (type === 'panneau') return D.era >= 3 || D.has('solaire') ? null : 'Débloqué au futur, ou avec un champ solaire';
    if (ELEC[type]) return elec ? null : 'Débloqué à l’âge industriel, ou avec un barrage ou des éoliennes';
    return null;
  }
  reqOk(req) {
    if (!req) return true;
    const st = this.g.settle; if (req === 'forge') return st.built('forge') || st.built('usine');
    return st.built(req);
  }
  reqName(req) { return { forge: 'Il faut une forge au hameau' }[req] || 'Il faut : ' + req; }
  // ---------------------------------------------------------------- pièces posées / retirées
  attach(S) {
    if (!ELEC[S.type]) return;
    this.pieces.set(S.id, { S, type: S.type, out: 0, avail: 0, lit: 0, spin: 0, sawT: 0, src: null });
    if (S.type === 'lampe' && this.lamps[S.id] === undefined) this.lamps[S.id] = true;
    this.cablesDirty = true;
  }
  detach(id) { if (this.pieces.delete(id)) { delete this.lamps[id]; this.cablesDirty = true; } }
  attachPoint(S) {
    const a = ELEC[S.type].at, c = Math.cos(S.rot), s = Math.sin(S.rot);
    return new THREE.Vector3(S.x + a[0] * c + a[2] * s, S.y + a[1], S.z - a[0] * s + a[2] * c);
  }
  inGrid(S) {
    const st = this.g.settle; if (!(st.power > 0)) return false;
    const h = st.anchors ? st.anchors().home : null; return !!h && Math.hypot(S.x - h.x, S.z - h.z) < GRID_R;
  }
  // ---------------------------------------------------------------- calcul du réseau (deux fois par seconde)
  compute(env) {
    const W = this.g.veh ? this.g.veh.wind : { s: env.wind || 0.4 };
    const sun = clamp(env.day * (1 - 0.75 * env.cloud) * (1 - 0.6 * env.rain), 0, 1);
    const gens = [], users = [];
    for (const P of this.pieces.values()) {
      if (IS_GEN(P.type)) { P.out = P.type === 'eolienneP' ? 1.6 * Math.pow(clamp((W.s - 0.08) / 0.72, 0, 1), 1.4) : 0.9 * sun; gens.push(P); }
      else users.push(P);
    }
    // chaque générateur partage sa production entre les pièces qu'il dessert
    const links = new Map();
    for (const U of users) {
      U.src = null; let best = LINK;
      for (const G of gens) { const d = Math.hypot(G.S.x - U.S.x, G.S.z - U.S.z); if (d < LINK) { (links.get(G) || links.set(G, []).get(G)).push(U); if (d < best) { best = d; U.src = G; } } }
    }
    // les lampes (quelques dizaines de watts) sont servies d'abord ; le reste de la production est partagé entre les machines
    const got = new Map(users.map(U => [U, 0]));
    for (const [G, L] of links) {
      let left = G.out;
      const lamps = L.filter(U => U.type === 'lampe' && this.lamps[U.S.id] !== false), rest = L.filter(U => U.type !== 'lampe');
      lamps.forEach((U, i) => { const a = Math.min(ELEC.lampe.use, left / (lamps.length - i)); got.set(U, got.get(U) + a); left -= a; });
      if (rest.length) for (const U of rest) got.set(U, got.get(U) + left / rest.length);
    }
    for (const U of users) { U.grid = this.inGrid(U.S); U.avail = U.grid ? 99 : got.get(U); }
    // lampes : la nuit, allumées, s'il y a du courant
    const dark = clamp(env.night * 1.4 + env.cloud * env.rain * 0.5 + env.fog * 0.3, 0, 1);
    for (const U of users) if (U.type === 'lampe') U.lit = this.lamps[U.S.id] !== false && dark > 0.25 && U.avail >= 0.05 ? 1 : 0;
  }
  // ---------------------------------------------------------------- câbles : chaînette entre la pièce et sa source, posée au sol si elle traîne
  rebuildCables() {
    this.cablesDirty = false;
    for (const m of [...this.cables.children]) { m.geometry.dispose(); this.cables.remove(m); }
    const W = this.g.world, users = [...this.pieces.values()].filter(P => !IS_GEN(P.type)), gens = [...this.pieces.values()].filter(P => IS_GEN(P.type));
    for (const U of users) {
      let G = null, bd = LINK; for (const g2 of gens) { const d = Math.hypot(g2.S.x - U.S.x, g2.S.z - U.S.z); if (d < bd) { bd = d; G = g2; } }
      if (!G) continue;
      const A = this.attachPoint(U.S), B = this.attachPoint(G.S), L = A.distanceTo(B), sag = Math.min(0.06 * L, 1.6), pts = [];
      const n = Math.max(8, Math.ceil(L / 1.2));
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = new THREE.Vector3().lerpVectors(A, B, t); p.y -= 4 * sag * t * (1 - t);
        const gy = W.height(p.x, p.z) + 0.03; if (p.y < gy) p.y = gy; pts.push(p);
      }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.012, 5, false);
      const m = new THREE.Mesh(geo, this.cableMat); m.castShadow = true; m.layers.set(L_NEAR); this.cables.add(m);
    }
  }
  // ---------------------------------------------------------------- chaque image
  update(dt, env) {
    const g = this.g;
    if (g.mode === 'menu') return;
    if (this.cablesDirty) this.rebuildCables();
    this.calcT -= dt; if (this.calcT < 0) { this.calcT = 0.5; this.compute(env); this.assignLights(); this.perks(); }
    const W = g.veh ? g.veh.wind : { x: 0, z: 1, s: 0.4 }, t = performance.now() / 1000;
    for (const P of this.pieces.values()) {
      const u = P.S.g.userData;
      if (P.type === 'eolienneP' && u.rotor) {
        // la nacelle se met face au vent (avec retard), le rotor tourne selon la force du vent
        const want = Math.atan2(-W.x, -W.z) - P.S.rot, cur = u.nac.rotation.y;
        let d = ((want - cur + Math.PI) % TAU + TAU) % TAU - Math.PI; u.nac.rotation.y = cur + d * (1 - Math.exp(-dt * 0.6)) + Math.sin(t * 0.7 + P.S.x) * 0.002;
        const w = 0.4 + 9 * clamp((W.s - 0.05) / 0.8, 0, 1); P.spin = lerp(P.spin, w, 1 - Math.exp(-dt * 0.5)); u.rotor.rotation.z += P.spin * dt;
      } else if (P.type === 'lampe' && u.glass) {
        const k = P.lit ? 1 : 0; P.glow = lerp(P.glow || 0, k, 1 - Math.exp(-dt * (k ? 3 : 6)));
        u.glass.emissiveIntensity = P.glow * 2.6;
      } else if (P.type === 'scie' && u.blade) {
        P.sawT = Math.max(0, P.sawT - dt); const want = P.sawT > 0 ? 60 : 0; P.spin = lerp(P.spin, want, 1 - Math.exp(-dt * (want ? 2.2 : 0.8)));
        u.blade.rotation.x -= P.spin * dt;
        if (P.sawT > 0 && Math.random() < dt * 30) { const S = P.S; g.fx.dust(S.x + (Math.random() - 0.5) * 0.3, S.y + 0.9, S.z + (Math.random() - 0.5) * 0.3, 3, 0.4, [0.86, 0.72, 0.5], 0.25); }
      } else if (P.type === 'borne' && u.screen) {
        const on = P.avail >= 0.8, charging = on && P.charging;
        u.screen.emissive.setHex(charging ? 0x37a6ff : on ? 0x2ee07a : 0xff7a30); u.screen.emissiveIntensity = charging ? 0.6 + 0.3 * Math.sin(t * 4) : on ? 0.4 : 0.15;
      }
    }
    // son de la scie (le plus proche qui tourne)
    let saw = null, sd = 40; for (const P of this.pieces.values()) if (P.type === 'scie' && P.spin > 2) { const d = Math.hypot(P.S.x - g.player.pos.x, P.S.z - g.player.pos.z); if (d < sd) { sd = d; saw = P; } }
    if (saw) {
      if (!this.sawSfx && g.audio.vehicle) this.sawSfx = g.audio.vehicle('elec');
      const pn = g.pan(saw.S.x, saw.S.z);
      if (this.sawSfx) this.sawSfx.set({ rpm: clamp(saw.spin / 60, 0, 1) * 1.4, load: saw.sawT > 0 ? 1 : 0.2, hiss: 0, air: 0, flap: 0, vol: pn.vol * 0.9, pan: pn.pan });
    } else if (this.sawSfx) { this.sawSfx.stop(); this.sawSfx = null; }
    // bornes : recharge des engins électriques garés à côté
    if (g.veh) for (const P of this.pieces.values()) if (P.type === 'borne') {
      P.charging = false;
      if (P.avail < 0.8) continue;
      for (const V of g.veh.list.values()) if (V.electric && !V.driver && V.charge < 1 && Math.hypot(V.pos.x - P.S.x, V.pos.z - P.S.z) < 10) { V.charge = Math.min(1, V.charge + dt * 0.009); g.veh.charge[V.type] = V.charge; P.charging = true; }
    }
    this.economy();
    this.forecast();
  }
  assignLights() {
    const cam = this.g.app.camera.position, lit = [];
    for (const P of this.pieces.values()) if (P.type === 'lampe' && P.lit) lit.push([P, Math.hypot(P.S.x - cam.x, P.S.z - cam.z)]);
    lit.sort((a, b) => a[1] - b[1]);
    this.lights.forEach((L, i) => {
      const e = lit[i];
      if (!e || e[1] > 120) { L.intensity = 0; return; }
      const S = e[0].S, a = S.g.userData.lightAt, c = Math.cos(S.rot), s = Math.sin(S.rot);
      L.position.set(S.x + a[0] * c + a[2] * s, S.y + a[1], S.z - a[0] * s + a[2] * c); L.intensity = 7.5;
    });
  }
  // ---------------------------------------------------------------- effets permanents des bâtiments et du destin
  perks() {
    const g = this.g, D = g.destiny, st = g.settle;
    if (g.fauna) g.fauna.bounty = D.has('pisteur') || st.built('affut') ? 1.6 : 1;
    if (g.veg) g.veg.regrow = D.has('jardinSauvage') || st.built('jardin') ? 2.2 : 1;
  }
  // ---------------------------------------------------------------- actions sur les pièces
  acts(S, acts) {
    const P = this.pieces.get(S.id); if (!P) return false;
    const kw = (v) => v >= 99 ? 'réseau du hameau' : v.toFixed(v < 1 ? 2 : 1).replace('.', ',') + ' kW';
    switch (S.type) {
      case 'eolienneP': case 'panneau':
        acts.push({ label: (S.type === 'eolienneP' ? 'Éolienne' : 'Panneau') + ' : ' + kw(P.out), dim: true, run: () => this.g.ui.toast(P.out > 0.05 ? 'Produit ' + kw(P.out) + ' pour les pièces reliées à moins de ' + LINK + ' m.' : S.type === 'eolienneP' ? 'Pas assez de vent pour faire tourner l’alternateur.' : 'Pas assez de soleil.') });
        return true;
      case 'lampe': {
        const on = this.lamps[S.id] !== false;
        acts.push({ label: on ? 'Éteindre la lampe' : 'Allumer la lampe', run: () => { this.lamps[S.id] = !on; this.g.audio.click(); this.g.net.emit(['pw', 'lamp', S.id, on ? 0 : 1]); this.calcT = 0; } });
        if (P.avail < 0.05) acts.push({ label: 'Pas de courant', dim: true, minor: true, run: () => this.g.ui.toast('Relie-la à une éolienne ou un panneau à moins de ' + LINK + ' m, ou au réseau du hameau.') });
        return true;
      }
      case 'scie': {
        const ok = P.avail >= 0.8, n = this.g.inv.count('rondin');
        if (!ok) acts.push({ label: 'Scie : pas assez de courant (' + kw(P.avail) + ')', dim: true, run: () => this.g.ui.toast('Il faut au moins 0,8 kW : une éolienne par bon vent, un panneau au soleil, ou le réseau du hameau.') });
        else if (!n) acts.push({ label: 'Scie : il faut un rondin', dim: true, run: () => this.g.ui.toast('Abats et tronçonne un arbre : un rondin donne quatre planches.') });
        else acts.push({ label: 'Scier un rondin en planches', run: () => this.saw(S.id) });
        return true;
      }
      case 'borne': {
        const on = P.avail >= 0.8;
        acts.push({ label: on ? (P.charging ? 'Borne : recharge en cours' : 'Borne : prête') : 'Borne : pas de courant', dim: true, run: () => this.g.ui.toast(on ? 'Gare un engin électrique à moins de 10 m : il se recharge.' : 'La borne demande 0,8 kW.') });
        return true;
      }
    }
    return false;
  }
  saw(id) {
    const g = this.g, P = this.pieces.get(id); if (!P || g.hands.busy() || !g.inv.count('rondin')) return;
    g.inv.remove('rondin', 1);
    P.sawT = 3.2; g.net.emit(['pw', 'saw', id]);
    g.hands.play('craft', { time: 3.2, force: true, on: (ev) => { if (ev === 'tick') g.audio.chop(0, 0.35); } });
    setTimeout(() => { g.give('planche', 4); g.audio.notify(); g.destiny.act('craft'); g.milestone('scie', 'La lame hurle, la sciure vole : un rondin devient quatre planches en un instant.'); }, 3200);
  }
  onNet(e) {
    if (e[0] !== 'pw') return false;
    if (e[1] === 'lamp') { this.lamps[e[2]] = !!e[3]; this.calcT = 0; }
    else if (e[1] === 'saw') { const P = this.pieces.get(e[2]); if (P) P.sawT = 3.2; }
    return true;
  }
  // ---------------------------------------------------------------- production quotidienne (l'hôte, ou le joueur seul)
  economy() {
    const g = this.g; if (g.net.mode !== 'solo' && !g.net.hosting) return;
    const k = Math.floor((g.time - 6 * 3600) / DAY);
    if (this.lastDay === null) { this.lastDay = k; return; }
    if (k <= this.lastDay) return;
    const from = Math.max(this.lastDay + 1, k - 2), got = [];
    for (let d = from; d <= k; d++) got.push(...this.produce(d));
    this.lastDay = k;
    if (got.length) {
      const sum = {}; for (const [who, id, n] of got) { const key = who + '|' + id; sum[key] = (sum[key] || 0) + n; }
      const parts = Object.entries(sum).map(([key, n]) => { const [who, id] = key.split('|'); return n + ' × ' + (ITEMS[id] ? ITEMS[id].name.toLowerCase() : id) + ' (' + PROD_NAME[who] + ')'; });
      g.write('Ce matin au hameau : ' + parts.join(', ') + '. Les tas attendent devant les bâtiments.');
      g.ui.toast('Le hameau a produit : ' + parts.slice(0, 3).join(', ') + (parts.length > 3 ? '…' : ''));
    }
  }
  produce(d) {
    const g = this.g, out = [];
    for (const m of g.settle.mods.values()) {
      if (m.state !== 'done' || m.cl === 'preview' || !PROD[m.type]) continue;
      const items = PROD[m.type](g, d, m).filter(([, n]) => n > 0); if (!items.length) continue;
      this.deposit(m, items);
      for (const [id, n] of items) out.push([m.type, id, n]);
    }
    return out;
  }
  deposit(m, items) {
    const g = this.g, prev = this.prod[m.key] && g.drops.get(this.prod[m.key]);
    if (prev) {
      const merged = prev.items.map(it => ({ ...it }));
      for (const [id, n] of items) { const e = merged.find(it => it.id === id); if (e) e.n = Math.min(CAP, e.n + n); else merged.push({ id, n: Math.min(CAP, n) }); }
      const { x, y, z } = prev; g.removeDrop(prev.id); g.addDrop(prev.id, merged, x, y, z); g.net.emit(['undrop', prev.id, merged]);
      return;
    }
    const p = this.frontOf(m); if (!p) return;
    const id = 'p' + Math.abs(hash(m.key)).toString(36) + (g.time | 0).toString(36);
    const list = items.map(([id2, n]) => ({ id: id2, n }));
    g.addDrop(id, list, p.x, p.y, p.z); g.net.emit(['drop', id, list, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]);
    this.prod[m.key] = id;
  }
  // devant la porte : côté foyer d'abord, sinon le premier côté au sec
  frontOf(m) {
    const W = this.g.world, st = this.g.settle, r = (m.r || 5) * 0.78 + 0.8;
    for (let i = 0; i < 8; i++) {
      const a = (m.ry || 0) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 4;
      const q = { x: m.x + Math.sin(a) * r, y: 0, z: m.z + Math.cos(a) * r };
      q.y = W.height(q.x, q.z);
      if (W.waterLevel(q.x, q.z) > q.y - 0.15) continue;
      st.collide(q, 0.6);
      const sup = st.supportAt(q.x, q.z, q.y + 2.5); q.y = Math.max(W.height(q.x, q.z), sup > -Infinity ? sup : -Infinity) + 0.02;
      return q;
    }
    return null;
  }
  // ---------------------------------------------------------------- prévisions : tour de guet, observatoire, antenne
  forecast() {
    const g = this.g, st = g.settle, who = FORECASTERS.find(t => st.built(t)); if (!who || !g.sky || !g.sky.weatherAt) return;
    const SEG = 4 * 3600, half = Math.floor((g.time - 6 * 3600) / (DAY / 2));
    if (this.lastHalf === null) this.lastHalf = half - 1;
    const name = { tourGuet: 'Tour de guet', observatoire: 'Observatoire', tourObservation: 'Tour d’observation', antenne: 'Radio' }[who];
    if (half > this.lastHalf && g.mode === 'play') {
      this.lastHalf = half;
      const seg = [], H = (t) => { const h = Math.floor((t % DAY) / 3600); return h < 5 ? 'cette nuit' : h < 11 ? 'le matin' : h < 17 ? 'l’après-midi' : h < 22 ? 'le soir' : 'cette nuit'; };
      let last = '';
      for (let i = 1; i <= 4; i++) { const t = g.time + i * SEG * 0.75, w = g.sky.weatherAt(t), nm = WXN[w.wx] || ''; if (nm !== last) { seg.push(H(t) + ' : ' + nm.toLowerCase()); last = nm; } }
      const txt = name + ' — ' + seg.join(' · ');
      g.ui.toast(txt); g.write('Prévisions. ' + txt + '.');
    }
    // alerte : forte pluie et vent dans les trois heures
    const k = Math.floor((g.time + 3 * 3600) / SEG), w = g.sky.weatherAt(k * SEG + 1);
    if (w.wx === 4 && !this.alerted[k] && g.sky.weatherAt(g.time).wx !== 4) {
      this.alerted[k] = 1; g.audio.notify();
      g.ui.toast(name + ' : forte pluie et coups de vent d’ici trois heures. Mets la viande et le bois à l’abri.');
      g.write(name + ' : alerte — forte pluie annoncée d’ici trois heures.');
    }
  }
  // ---------------------------------------------------------------- sauvegarde (partagée)
  save() { return { lamps: this.lamps, prod: this.prod, day: this.lastDay, half: this.lastHalf }; }
  load(S) {
    this.lamps = (S && S.lamps) || {}; this.prod = (S && S.prod) || {};
    this.lastDay = S && S.day !== undefined ? S.day : null; this.lastHalf = S && S.half !== undefined ? S.half : null;
    for (const P of this.pieces.values()) if (P.type === 'lampe' && this.lamps[P.S.id] === undefined) this.lamps[P.S.id] = true;
    this.cablesDirty = true;
  }
}
const WXN = ['Grand beau', 'Nuageux', 'Pluie', 'Brouillard', 'Forte pluie'];
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
void smooth; void L_FAR;
