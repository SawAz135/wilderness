// WILDERNESS — les établissements : le monde change selon les destins choisis.
// Le plan est une fonction pure de l'état du destin (tags datés, époques, lieux des jalons, foyer) : chez l'hôte comme
// chez l'invité, les mêmes bâtiments sortent de terre aux mêmes endroits. Chaque construction démarre à son heure, se
// défriche, s'échafaude et s'élève par étapes (fondations, murs, toiture, détails) dans la poussière et le bruit des
// maillets, puis rejoint le lot fusionné de son établissement (quelques appels de rendu par matériau).
// Routes drapées sur le relief, réverbères, lignes électriques, passerelles, faisceau du phare, ailes et rotors,
// fumées de cheminées, déversoir du barrage : tout est réel et interactif (collisions, planchers praticables, abri).
import * as THREE from 'three';
import { Kit, kitMaterials, LIT, GLOW_COL, DAYLUM } from './kit.js';
import * as M from './modules.js';
import * as F from './modfuture.js';
import { L_NEAR, L_FAR, NEAR_FAR, FAR_NEAR } from './terrain.js';
import { SEA, riverX, riverW, floorZ, ISLES, REEFS, coastZ, LAKES } from './world.js';
import { hashStr, clamp, smooth, lerp } from './noise.js';
import { U } from './shaders.js';
import { softSprite } from './tex.js';

const HOUR = 3600;
export const BUILD_T = 1.6 * HOUR, STAGGER = 0.45 * HOUR;
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ constructions composées
function port(K, o) {
  const r = F.quai(K, o);
  const L = o.len || 60;
  for (let i = 0; i < 3; i++) { K.push(-4.5, 2.2, 14 + i * 16, Math.PI / 2); K.stage(1); F.grue(K, o); K.pop(); }
  K.push(2.5, 2.2, L * 0.35, 0); K.stage(2); F.conteneurs(K, o); K.pop();
  K.push(8 + 7.5 + 1.5, 0, L * 0.55, 0); K.stage(3); F.navire(K, { ...o, big: true }); K.pop();
  return r;
}
function grandVoilier(K, o) {
  const r = M.ponton(K, o);
  const L = o.len || 40;
  K.push(1.5 + 5 + 1, 0, Math.max(8, L - 24), 0); K.stage(3); F.navire(K, { ...o, sail: true }); K.pop();
  return r;
}
function maisonFlottante(K, o) {
  K.stage(0); K.cyl('metal', 0, -0.5, 9, 0.4, 0.45, 0.9, 10, { col: M.C.yellow }); K.beam('metal', 0, 0.2, 9, 0, -o.seaDepth, 9, 0.04, { col: M.C.dark });
  K.anim.push({ type: 'float', pos: K.world(0, 0, 0), yaw: 0, build(P) { F.maisonFlottante(P, o); } });
}

// ------------------------------------------------------------------ catalogue : emprise, site, bâtisseur
// site : land (défaut, terrain ferme et assez plat) · pier (de la plage vers le large) · shore (bord de mer, face au
// large) · headland (promontoire) · sea (plan d'eau abrité) · dam (en travers de la rivière) · ridge (crête ventée)
export const SPEC = {
  cabane: { r: 6, b: M.cabane, name: 'cabane de rondins' },
  maisonPierre: { r: 7.5, b: M.maisonPierre, name: 'maison de pierre' },
  atelier: { r: 6.5, b: M.atelier, name: 'atelier' },
  puits: { r: 2.6, b: M.puits, name: 'puits', unique: 1 },
  potager: { r: 8, b: M.potager, name: 'potager' },
  grenier: { r: 4.4, b: M.grenier, name: 'grenier' },
  glaciere: { r: 5.4, b: M.glaciere, name: 'glacière', unique: 1 },
  forge: { r: 6, b: M.forge, name: 'forge', unique: 1 },
  carriere: { r: 7, b: M.carriere, slope: 0.7, name: 'carrière', unique: 1 },
  herbier: { r: 6, b: M.herbier, name: 'séchoir à plantes' },
  jardin: { r: 6.5, b: M.jardin, name: 'jardin sauvage', slope: 0.5 },
  affut: { r: 3, b: M.affut, slope: 0.7, name: 'affût', spread: 1 },
  brasier: { r: 4.5, b: M.brasier, site: 'ridgeNear', name: 'feu de signal', unique: 1, slope: 0.6 },
  tentes: { r: 7.5, b: M.tentes, name: 'campement' },
  tablee: { r: 6, b: M.tablee, name: 'grande tablée', unique: 1 },
  conseil: { r: 9.5, b: M.conseil, name: 'salle du conseil', unique: 1 },
  etal: { r: 5, b: M.etal, name: 'étals du marché' },
  moulin: { r: 5, b: M.moulin, name: 'moulin à vent', unique: 1 },
  observatoire: { r: 6, b: M.observatoire, name: 'observatoire', slope: 0.75, unique: 1 },
  tourGuet: { r: 3.4, b: M.tourGuet, name: 'tour de guet', slope: 0.6 },
  refuge: { r: 5, b: M.refuge, name: 'refuge', slope: 0.7 },
  antenne: { r: 6, b: M.antenne, name: 'antenne radio', slope: 0.8, unique: 1 },
  mine: { r: 6.5, b: M.mine, site: 'mine', name: 'mine', unique: 1 },
  bouees: { r: 40, b: M.bouees, site: 'sea', name: 'réserve marine', unique: 1, depth: [2, 30] },
  cairn: { r: 3, b: M.cairn, site: 'shore', name: 'cairn' },
  ponton: { r: 3, b: M.ponton, site: 'pier', name: 'ponton' },
  cabanePecheur: { r: 4.4, b: M.cabanePecheur, site: 'shore', name: 'cabane de pêcheur' },
  sechoir: { r: 7, b: M.sechoir, site: 'shore', name: 'séchoir à filets' },
  chantier: { r: 8, b: M.chantier, site: 'shore', name: 'chantier naval', unique: 1 },
  salines: { r: 12, b: M.salines, site: 'shore', name: 'salines', slope: 0.16, unique: 1 },
  phare: { r: 8, b: M.phare, site: 'headland', name: 'phare', unique: 1 },
  comptoir: { r: 7, b: M.comptoir, site: 'shore', name: 'comptoir' },
  huttesIles: { r: 4, b: M.huttesIles, name: 'hutte des insulaires' },
  scierie: { r: 8, b: F.scierie, name: 'scierie', unique: 1 },
  usine: { r: 13, b: F.usine, name: 'usine', unique: 1, slope: 0.22 },
  entrepot: { r: 8.5, b: F.entrepot, name: 'entrepôt' },
  barrage: { r: 30, b: F.barrage, site: 'dam', name: 'barrage', unique: 1 },
  eolienne: { r: 4, b: F.eolienne, site: 'ridge', name: 'éolienne', slope: 0.7 },
  champSolaire: { r: 12, b: F.champSolaire, name: 'champ solaire', slope: 0.25 },
  tour: { r: 13, b: F.tour, name: 'tour', slope: 0.3 },
  parc: { r: 10.5, b: F.parc, name: 'parc', unique: 1, slope: 0.22 },
  plateforme: { r: 10, b: F.plateforme, site: 'sea', name: 'plateforme flottante', depth: [1.4, 9] },
  ecodome: { r: 12, b: F.ecodome, name: 'éco-dôme', slope: 0.3 },
  place: { r: 14.5, b: F.place, name: 'grand-place', unique: 1, slope: 0.2 },
  halle: { r: 11, b: F.halle, name: 'halle du marché', unique: 1, slope: 0.22 },
  port: { r: 10, b: port, site: 'pier', name: 'port', unique: 1, len: [50, 90], deep: 6 },
  grandVoilier: { r: 3, b: grandVoilier, site: 'pier', name: 'grand navire', unique: 1, len: [40, 80], deep: 4.5 },
  tourVerte: { r: 7.5, b: F.tourVerte, name: 'tour végétale', slope: 0.35 },
  immeuble: { r: 9.5, b: F.immeuble, name: 'immeuble', slope: 0.3, grid: 1 },
  maisonFlottante: { r: 8, b: maisonFlottante, site: 'sea', name: 'maison flottante', depth: [1.6, 9] },
  pepiniere: { r: 14, b: F.pepiniere, site: 'sea', name: 'pépinière de corail', depth: [2, 8], unique: 1 },
  pavillon: { r: 7.5, b: F.pavillon, name: 'pavillon', slope: 0.45 },
  tourObservation: { r: 4, b: F.tourObservation, name: 'tour d’observation', slope: 0.6, unique: 1 },
};
// ce que fait apparaître chaque effet du destin : [type, établissement, nombre]
const PLAN = {
  hameau: [['cabane', 'home'], ['atelier', 'home'], ['puits', 'home'], ['cabane', 'home']],
  atelier: [],
  carriere: [['carriere', 'home'], ['maisonPierre', 'home']],
  ponton: [['ponton', 'coast'], ['cabanePecheur', 'coast']],
  filets: [['sechoir', 'coast']],
  herbier: [['herbier', 'home']],
  jardinSauvage: [['jardin', 'home']],
  pisteur: [['affut', 'home']],
  signal: [['brasier', 'home']],
  campement: [['tentes', 'home']],
  accueil: [['tablee', 'home'], ['cabane', 'home']],
  grenier: [['grenier', 'home']],
  glaciere: [['glaciere', 'home']],
  forge: [['forge', 'home']],
  comptoirIle: [['comptoir', 'island'], ['ponton', 'island']],
  refuge: [['refuge', 'home']],
  conseil: [['conseil', 'home']],
  chantier: [['chantier', 'coast']],
  phare: [['phare', 'coast']],
  reserveMarine: [['bouees', 'coast']],
  salines: [['salines', 'coast']],
  message: [['cairn', 'coast']],
  contemplation: [['cairn', 'coast']],
  tourGuet: [['tourGuet', 'island']],
  peupleIles: [['huttesIles', 'verte', 6]],
  exode: [['grandVoilier', 'coast']],
  refugeAltitude: [['refuge', 'summit']],
  barrage: [['barrage', 'dam']],
  antenne: [['antenne', 'summit']],
  mine: [['mine', 'mine']],
  observatoire: [['observatoire', 'summit']],
  ouvriers: [['cabane', 'home'], ['scierie', 'home']],
  equipage: [['cabanePecheur', 'coast']],
  commerce: [['etal', 'home']],
  metropole: [['tour', 'home', 6], ['parc', 'home']],
  citeFlottante: [['plateforme', 'lagoon', 7]],
  ecodomes: [['ecodome', 'home', 4]],
  solaire: [['champSolaire', 'home', 2]],
  federation: [['place', 'home'], ['halle', 'home'], ['maisonPierre', 'home', 2]],
  port: [['port', 'coast'], ['entrepot', 'coast', 2]],
  canopee: [['tourVerte', 'home', 5]],
  eolienne: [['eolienne', 'ridge', 4]],
  grandeCite: [['immeuble', 'home', 10], ['usine', 'home'], ['place', 'home']],
  nomadesRecifs: [['maisonFlottante', 'atoll', 6], ['pepiniere', 'atoll']],
  comptoirs: [['comptoir', 'verte'], ['comptoir', 'longue'], ['phare', 'coast']],
  sanctuaire: [['pavillon', 'home', 4], ['tourObservation', 'home'], ['champSolaire', 'home']],
  horizon: [['grandVoilier', 'coast']],
};
// ce que chaque époque ajoute au foyer, quels que soient les choix
const ERA_PLAN = {
  1: [['puits', 'home'], ['potager', 'home'], ['cabane', 'home']],
  2: [['entrepot', 'home'], ['moulin', 'home'], ['maisonPierre', 'home']],
  3: [['champSolaire', 'home']],
};
const CL_NAME = { home: 'le foyer', coast: 'la côte', island: 'les îles', verte: 'l’île Verte', longue: 'l’île Longue', summit: 'le sommet', dam: 'la Claire', mine: 'la montagne', ridge: 'les crêtes', lagoon: 'le lagon des Cayes', atoll: 'l’atoll de la Lune' };

// ------------------------------------------------------------------ matériau du faisceau du phare et du déversoir
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uLit: LIT, uFog: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying float vT; varying vec3 vN, vV; void main(){ vT = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uLit, uFog; varying float vT; varying vec3 vN, vV;
      void main(){ float e = abs(dot(normalize(vN), normalize(vV))); float a = pow(1.0 - vT, 2.2) * smoothstep(0.0, 0.6, e) * uLit * (0.22 + uFog * 0.5);
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * a, a); }`,
  });
}
function spillMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uSun: U.uSunColor, uAmb: U.uAmbient }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uSun, uAmb; varying vec2 vU;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec2 p = vec2(vU.x * 14.0, vU.y * 6.0 - uTime * 3.2); float f = n(p) * 0.6 + n(p * 2.7 + 3.0) * 0.4;
        float foam = smoothstep(0.35, 0.8, f) + smoothstep(0.7, 1.0, 1.0 - vU.y) * 0.6;
        vec3 c = mix(vec3(0.25, 0.42, 0.45), vec3(0.95), clamp(foam, 0.0, 1.0)) * (uAmb * 0.9 + uSun * 0.6);
        gl_FragColor = vec4(c, 0.55 + foam * 0.4); }`,
  });
}

// ------------------------------------------------------------------ l'établissement
export class Settlement {
  constructor(game) {
    this.g = game; this.W = game.world; this.scene = game.scene;
    this.mats = kitMaterials(game.renderer);
    this.root = new THREE.Group(); this.root.name = 'settlement'; this.scene.add(this.root);
    this.placed = [];            // plan placé (ordre déterministe)
    this.mods = new Map();       // clé → module vivant
    this.clusters = new Map();   // établissement → { meshes, mods, cx, cz, r }
    this.parts = []; this.zones = []; this.rzones = []; this.colliders = []; this.floors = []; this.smoke = [];
    this.cgrid = new Map(); this.zgrid = new Map();
    this.power = 0; this.markersList = [];
    this.planDirty = true; this.layerT = 0; this.buildQ = 0;
    this.beamMat = beamMaterial(); this.spillMat = spillMaterial();
    this.glare = softSprite('glow');
    this.events = [];
    game.veg.clearAt = (x, z, r) => this.clearedAt(x, z, r);
    if (game.destiny) game.destiny.on((ev) => { if (ev === 'applied' || ev === 'era' || ev === 'loaded' || ev === 'synced') this.planDirty = true; });
  }
  reset() {
    for (const key of [...this.mods.keys()]) this.dropModule(key);
    for (const C of this.clusters.values()) for (const mesh of C.meshes) { this.root.remove(mesh); mesh.geometry.dispose(); }
    this.clusters.clear(); this.placed = []; this.parts = []; this.smoke = []; this.zones = []; this.rzones = []; this.zgrid.clear();
    this.colliders = []; this.floors = []; this.cgrid.clear(); this.power = 0; this.events = []; this.planDirty = true;
    for (const c of this.g.veg.chunks.values()) this.g.veg.markCleared(c);
    this.g.veg.dirty = true;
  }
  // ---------------------------------------------------------------- lecture du relief
  h(x, z) { return this.W.height(x, z); }
  dry(x, z) {
    const W = this.W, t0 = W.tide; W.tide = 0;
    const h = W.height(x, z), wl = W.waterLevel(x, z); W.tide = t0;
    return h > SEA + 1.2 && !(wl > h - 0.25);
  }
  seaDepth(x, z) { return SEA - this.W.height(x, z); }
  // ---------------------------------------------------------------- ancres des établissements
  anchors() {
    const D = this.g.destiny, A = {};
    const sp = D.spots || {};
    const first = D.home || sp.maison || sp.hiver || sp.rencontre || sp.an || sp.mer || sp.sommet || sp.ile || this.g.spawn;
    A.home = { x: first.x, z: first.z, r0: D.home ? (D.home.r || 8) + 3 : 6, step: 4.4 };
    // la côte : là où la mer a été vue ; sinon l'embouchure de la Claire
    let c = sp.mer;
    if (!c || !this.W.isSea(c.x, c.z + 400)) { const x = riverX(10600) + 260; c = { x, z: coastZ(x) - 40 }; }
    A.coast = this.coastPoint(c.x, c.z);
    const isl = sp.ile ? ISLES.reduce((b, I) => { const d = Math.hypot(I.x - sp.ile.x, I.z - sp.ile.z); return d < b.d ? { d, I } : b; }, { d: 1e9 }).I : ISLES[4];
    A.island = { x: isl.x, z: isl.z, r0: 0, step: 5, isle: isl.id };
    A.verte = { x: ISLES[0].x, z: ISLES[0].z, r0: 0, step: 5, isle: 'verte' };
    A.longue = { x: ISLES[4].x, z: ISLES[4].z, r0: 0, step: 5, isle: 'longue' };
    const sm = sp.sommet || { x: 800, z: -8700 };
    A.summit = { x: sm.x, z: sm.z, r0: 0, step: 7.5 };
    A.lagoon = { x: REEFS[0].x, z: REEFS[0].z, r0: 0, step: 9, reef: REEFS[0] };
    A.atoll = { x: REEFS[1].x, z: REEFS[1].z, r0: 0, step: 10, reef: REEFS[1] };
    A.dam = A.home; A.mine = A.home; A.ridge = A.home;
    return A;
  }
  // point de rivage le plus proche (de la terre vers le large)
  coastPoint(x, z) {
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU, dx = Math.sin(a), dz = Math.cos(a);
      for (let s = 0; s < 600; s += 6) {
        const px = x + dx * s, pz = z + dz * s;
        if (this.W.height(px, pz) < SEA - 0.2 && this.W.isSea(px, pz)) { if (!best || s < best.s) best = { s, dx, dz }; break; }
      }
    }
    if (!best) return { x, z, r0: 0, step: 4.4, sea: [0, 1] };
    // recule un peu dans les terres pour l'ancre des bâtiments du bord de mer
    return { x: x + best.dx * (best.s - 30), z: z + best.dz * (best.s - 30), r0: 0, step: 4.2, sea: [best.dx, best.dz] };
  }
  // ---------------------------------------------------------------- plan : liste ordonnée déterministe
  entries() {
    const D = this.g.destiny, out = [], used = new Set();
    const tags = Object.entries(D.tags).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    const push = (src, t0, list) => {
      let i = 0;
      for (const [type, cl, n = 1] of list) for (let k = 0; k < n; k++) {
        const S = SPEC[type]; if (!S) continue;
        const uk = type + '@' + cl;
        if (S.unique && used.has(uk)) continue;
        used.add(uk);
        out.push({ key: src + ':' + type + ':' + k, type, cl, t0: t0 + i * STAGGER }); i++;
      }
    };
    const events = [];
    for (const [tag, t] of tags) if (PLAN[tag]) events.push({ t, src: tag, list: PLAN[tag] });
    for (let e = 1; e <= D.era; e++) if (ERA_PLAN[e] && !(D.future === 'ermite' && e > 1)) events.push({ t: (D.eraAt && D.eraAt[e]) || 1, src: 'era' + e, list: ERA_PLAN[e] });
    events.sort((a, b) => a.t - b.t || (a.src < b.src ? -1 : 1));
    for (const E of events) push(E.src, E.t, E.list);
    return out;
  }
  replan() {
    this.planDirty = false;
    const E = this.entries(), A = this.anchors();
    let i = 0;
    while (i < E.length && i < this.placed.length && this.placed[i].key === E[i].key) i++;
    // ce qui suit la première divergence est replacé (en pratique : seulement les nouveautés)
    for (let k = i; k < this.placed.length; k++) this.dropModule(this.placed[k].key);
    this.placed.length = i;
    for (let k = i; k < E.length; k++) {
      const P = this.place(E[k], A);
      if (P) this.placed.push(P); else this.placed.push({ ...E[k], skip: true });
    }
    for (const P of this.placed) if (!P.skip && !this.mods.has(P.key)) this.mods.set(P.key, { ...P, state: 'wait', shown: -1 });
    this.rebuildRoads();
  }
  // ---------------------------------------------------------------- recherche d'un emplacement
  free(x, z, r, gap = 3) {
    for (const P of this.placed) if (!P.skip && Math.hypot(P.x - x, P.z - z) < P.r + r + gap) return false;
    const D = this.g.destiny;
    if (D.home && Math.hypot(D.home.x - x, D.home.z - z) < (D.home.r || 8) + r + 2) return false;
    return true;
  }
  ground(x, z, r) {
    let hi = -1e9, lo = 1e9;
    const pts = [[0, 0]]; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; pts.push([Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75]); }
    for (const [dx, dz] of pts) { const h = this.h(x + dx, z + dz); if (h > hi) hi = h; if (h < lo) lo = h; if (!this.dry(x + dx, z + dz)) return null; }
    return { hi, lo };
  }
  place(E, A) {
    const S = SPEC[E.type], site = S.site || 'land', R = this.rng(E.key);
    const base = { ...E, r: S.r };
    const anc = A[E.cl] || A.home;
    if (site === 'pier') return this.placePier(base, A.coast && (E.cl === 'coast' || !A[E.cl] || !A[E.cl].isle) ? A.coast : this.coastPoint(anc.x, anc.z), S);
    if (site === 'sea') return this.placeSea(base, E.cl === 'lagoon' || E.cl === 'atoll' ? anc : this.offshore(A.coast), S);
    if (site === 'dam') return this.placeDam(base, A.home);
    if (site === 'headland') return this.placeHead(base, E.cl === 'coast' ? A.coast : this.coastPoint(anc.x, anc.z));
    if (site === 'ridge' || site === 'ridgeNear') return this.placeRidge(base, A.home, site === 'ridgeNear' ? 450 : 1100, S);
    if (site === 'mine') return this.placeMine(base, A.home, A.summit);
    if (site === 'shore') return this.placeLand(base, E.cl === 'coast' ? A.coast : { ...this.coastPoint(anc.x, anc.z), isle: anc.isle }, S, R, true);
    return this.placeLand(base, anc, S, R, false);
  }
  rng(key) { let s = hashStr(key + ':' + (this.g.seed || 7319)); return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  placeLand(P, anc, S, R, shore) {
    const r = S.r, tol = S.slope ?? 0.32, a0 = R() * TAU, step = anc.step || 4.4;
    for (let k = 0; k < 700; k++) {
      const a = a0 + k * 2.39996, d = (anc.r0 || 0) + r + Math.sqrt(k) * step * (S.spread ? 1.6 : 1);
      const x = anc.x + Math.cos(a) * d, z = anc.z + Math.sin(a) * d;
      if (!this.W.inBounds(x, z) || !this.free(x, z, r)) continue;
      if (anc.isle && !this.onIsle(x, z, anc.isle)) continue;
      if (Math.abs(x - riverX(z)) < riverW(z) * 0.5 + r + 5 && z > -7400) continue;
      const G = this.ground(x, z, r); if (!G) continue;
      if (G.hi - G.lo > r * tol + 0.6) continue;
      let ry = Math.atan2(anc.x - x, anc.z - z);
      if (shore && anc.sea) {                                  // le bord de mer : face au large, pas trop loin de l'eau
        const sx = anc.sea[0], sz = anc.sea[1];
        let wet = false; for (let s = 10; s < 70; s += 6) if (this.h(x + sx * s, z + sz * s) < SEA) { wet = true; break; }
        if (!wet) continue;
        ry = Math.atan2(sx, sz);
      }
      if (S.grid) ry = Math.round(ry / (Math.PI / 2)) * (Math.PI / 2) + (this.gridRot || 0);
      return { ...P, x, z, y: G.hi + 0.04, ry, depth: G.hi - G.lo + 0.4 };
    }
    return null;
  }
  onIsle(x, z, id) {
    const I = ISLES.find(i => i.id === id); if (!I) return true;
    const dx = x - I.x, dz = z - I.z, c = Math.cos(I.rot), s = Math.sin(I.rot);
    const u = (dx * c + dz * s) / I.rx, v = (-dx * s + dz * c) / I.rz;
    return u * u + v * v < 1.1;
  }
  placePier(P, C, S) {
    const sx = C.sea ? C.sea[0] : 0, sz = C.sea ? C.sea[1] : 1;
    // on longe un peu la côte pour ne pas empiler les ouvrages
    const px = -sz, pz = sx;
    for (const off of [0, 40, -40, 80, -80, 120, -120, 170, -170, 220, -220]) {
      let x0 = C.x + px * off, z0 = C.z + pz * off, s0 = -1;
      for (let s = 0; s < 260; s += 2) { if (this.h(x0 + sx * s, z0 + sz * s) < SEA + 0.9) { s0 = s; break; } }
      if (s0 < 0) continue;
      const x = x0 + sx * s0, z = z0 + sz * s0;
      const need = S.deep || 2.6, lmin = S.len ? S.len[0] : 18, lmax = S.len ? S.len[1] : 70;
      let L = -1, dep = 0;
      for (let s = 6; s <= lmax; s += 3) { dep = this.seaDepth(x + sx * s, z + sz * s); if (dep >= need && s >= lmin) { L = s; break; } }
      if (L < 0) { L = lmax; dep = this.seaDepth(x + sx * L, z + sz * L); if (dep < 1.2) continue; }
      const mx = x + sx * L * 0.5, mz = z + sz * L * 0.5;
      if (!this.free(mx, mz, Math.max(P.r, L * 0.5), 2)) continue;
      return { ...P, x, z, y: SEA, ry: Math.atan2(sx, sz), len: L, seaDepth: Math.max(1, dep), r: Math.max(P.r, 6), cx: mx, cz: mz, cr: L * 0.5 + 12 };
    }
    return null;
  }
  offshore(C) { const sx = C.sea ? C.sea[0] : 0, sz = C.sea ? C.sea[1] : 1; return { x: C.x + sx * 260, z: C.z + sz * 260, r0: 0, step: 10 }; }
  placeSea(P, anc, S) {
    const R = this.rng(P.key), a0 = R() * TAU, [dmin, dmax] = S.depth || [1.5, 10];
    for (let k = 0; k < 500; k++) {
      const a = a0 + k * 2.39996, d = (anc.r0 || 0) + Math.sqrt(k) * (anc.step || 9);
      const x = anc.x + Math.cos(a) * d, z = anc.z + Math.sin(a) * d;
      if (!this.W.isSea(x, z) || !this.free(x, z, P.r, 4)) continue;
      const dep = this.seaDepth(x, z); if (dep < dmin || dep > dmax) continue;
      let ok = true; for (let i = 0; i < 6 && ok; i++) { const b = i / 6 * TAU, dd = this.seaDepth(x + Math.cos(b) * P.r, z + Math.sin(b) * P.r); if (dd < dmin * 0.7) ok = false; }
      if (!ok) continue;
      return { ...P, x, z, y: SEA, ry: R() * TAU, seaDepth: dep };
    }
    return null;
  }
  placeHead(P, C) {
    let best = null;
    for (let k = 0; k < 260; k++) {
      const a = k * 2.39996, d = Math.sqrt(k) * 36;
      const x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d;
      if (!this.free(x, z, P.r)) continue;
      const G = this.ground(x, z, P.r * 0.6); if (!G || G.hi - G.lo > 5) continue;
      let sea = 0; for (let i = 0; i < 12; i++) { const b = i / 12 * TAU; if (this.h(x + Math.cos(b) * 70, z + Math.sin(b) * 70) < SEA - 0.5) sea++; }
      if (sea < 3) continue;
      const score = G.hi + sea * 3 - d * 0.02;
      if (!best || score > best.score) best = { score, x, z, G, ry: Math.atan2(C.x - x, C.z - z) };
    }
    if (!best) return null;
    return { ...P, x: best.x, z: best.z, y: best.G.hi + 0.05, ry: best.ry, depth: best.G.hi - best.G.lo + 0.8 };
  }
  placeRidge(P, H, R0, S) {
    const cand = [];
    for (let k = 0; k < 340; k++) {
      const a = k * 2.39996, d = 60 + Math.sqrt(k / 340) * R0;
      const x = H.x + Math.cos(a) * d, z = H.z + Math.sin(a) * d;
      if (!this.W.inBounds(x, z)) continue;
      cand.push({ x, z, h: this.h(x, z) });
    }
    cand.sort((a, b) => b.h - a.h);
    for (const c of cand) {
      if (!this.free(c.x, c.z, P.r, P.type === 'eolienne' ? 60 : 4)) continue;
      const G = this.ground(c.x, c.z, P.r); if (!G || G.hi - G.lo > P.r * (S.slope || 0.6) + 0.8) continue;
      return { ...P, x: c.x, z: c.z, y: G.hi + 0.04, ry: Math.atan2(H.x - c.x, H.z - c.z), depth: G.hi - G.lo + 0.5 };
    }
    return null;
  }
  placeMine(P, H, Sm) {
    const dx = Sm.x - H.x, dz = Sm.z - H.z, L = Math.hypot(dx, dz) || 1, h0 = this.h(H.x, H.z);
    for (let s = 200; s < Math.min(L, 6000); s += 40) {
      for (const off of [0, 60, -60, 120, -120]) {
        const x = H.x + dx / L * s - dz / L * off, z = H.z + dz / L * s + dx / L * off;
        const h = this.h(x, z); if (h < h0 + 120) continue;
        const sl = this.W.slope(x, z, 4); if (sl < 0.35 || sl > 1.4 || !this.dry(x, z) || !this.free(x, z, P.r)) continue;
        const gx = this.h(x + 4, z) - this.h(x - 4, z), gz = this.h(x, z + 4) - this.h(x, z - 4);
        const ry = Math.atan2(-gx, -gz);                       // la galerie s'ouvre vers l'aval
        const G = this.ground(x, z, 3); if (!G) continue;
        return { ...P, x, z, y: G.lo + 0.2, ry, depth: 0.6 };
      }
    }
    return null;
  }
  placeDam(P, H) {
    for (let zz = H.z - 300; zz > Math.max(H.z - 2600, -7200); zz -= 80) {
      if (LAKES.some(L => Math.abs(zz - L.cz) < L.rz * 1.25 && Math.abs(riverX(zz) - L.cx) < L.rx * 1.25)) continue;
      if (zz > 4100 && zz < 6000) continue;
      const x = riverX(zz), tx = riverX(zz + 6) - riverX(zz - 6), tz = 12, tl = Math.hypot(tx, tz), fx = tx / tl, fz = tz / tl;
      const ax = fz, az = -fx, bed = floorZ(zz);
      let left = 0, right = 0;
      for (let s = riverW(zz) * 0.5; s < 90; s += 3) if (!left && this.h(x - ax * s, zz - az * s) > bed + 13) left = s;
      for (let s = riverW(zz) * 0.5; s < 90; s += 3) if (!right && this.h(x + ax * s, zz + az * s) > bed + 13) right = s;
      if (!left || !right) continue;
      const span = left + right + 8, cx = x + ax * (right - left) / 2, cz = zz + az * (right - left) / 2;
      if (!this.free(cx, cz, span / 2)) continue;
      return { ...P, x: cx, z: cz, y: bed - 0.8, ry: Math.atan2(fx, fz), span, H: 15, r: span / 2, depth: 2 };
    }
    return null;
  }
  // ---------------------------------------------------------------- défrichage
  zoneAdd(x, z, r, road) {
    const Z = { x, z, r };
    (road ? this.rzones : this.zones).push(Z);
    this.zoneGrid(Z);
  }
  zoneGrid(Z) {
    const { x, z, r } = Z;
    for (let cz = Math.floor((z - r) / 64); cz <= Math.floor((z + r) / 64); cz++) for (let cx = Math.floor((x - r) / 64); cx <= Math.floor((x + r) / 64); cx++) {
      const k = cx + ',' + cz; if (!this.zgrid.has(k)) this.zgrid.set(k, []); this.zgrid.get(k).push(Z);
    }
  }
  clearedAt(x, z, rr = 0) {
    const L = this.zgrid.get(Math.floor(x / 64) + ',' + Math.floor(z / 64)); if (!L) return false;
    for (const Z of L) { const d = Math.hypot(x - Z.x, z - Z.z); if (d < Z.r + rr * 0.5) return true; }
    return false;
  }
  // ---------------------------------------------------------------- un module : géométrie
  buildKit(m) {
    const K = new Kit(hashStr(m.key));
    K.at(m.x, m.y, m.z, m.ry);
    const S = SPEC[m.type];
    const res = S.b(K, { depth: m.depth || 0.5, seaDepth: m.seaDepth || 3, len: m.len, span: m.span, H: m.H, era: this.g.destiny.era }) || {};
    m.kit = K; m.power = res.power || 0;
    if (res.dock) m.dock = { x: res.dock.x, z: res.dock.z };
    // repère local (échafaudage, emprise)
    const inv = new THREE.Matrix4().makeRotationY(m.ry).setPosition(m.x, m.y, m.z).invert(), v = new THREE.Vector3();
    const lb = new THREE.Box3();
    for (const st of K.stages) for (const k in st) { const p = st[k].p; for (let i = 0; i < p.length; i += 9) lb.expandByPoint(v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(inv)); }
    m.lbox = lb; m.top = m.y + lb.max.y;
    return K;
  }
  stageMeshes(m) {
    const out = [];
    m.kit.stages.forEach((st, i) => {
      const g = new THREE.Group(); g.userData.stage = i;
      let y0 = Infinity;
      for (const k in st) {
        const b = st[k]; if (!b.p.length) continue;
        const mesh = new THREE.Mesh(Kit.geometry(b), this.mats[b.k]);
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
        for (let j = 1; j < b.p.length; j += 3) if (b.p[j] < y0) y0 = b.p[j];
      }
      g.userData.y0 = isFinite(y0) ? y0 : m.y;
      out.push(g);
    });
    return out;
  }
  scaffold(m) {
    const K = new Kit(7); K.at(m.x, m.y, m.z, m.ry);
    const b = m.lbox, x0 = b.min.x - 0.7, x1 = b.max.x + 0.7, z0 = b.min.z - 0.7, z1 = b.max.z + 0.7, H = Math.min(b.max.y + 0.4, 40);
    if (SPEC[m.type].site === 'pier' || SPEC[m.type].site === 'sea' || m.type === 'barrage' || H < 2) return null;
    const col = [0.82, 0.74, 0.6];
    const poles = []; for (let x = x0; x <= x1 + 0.01; x += Math.max(2, (x1 - x0) / Math.ceil((x1 - x0) / 2.6))) { poles.push([x, z0]); poles.push([x, z1]); }
    for (let z = z0 + 2.6; z < z1 - 0.5; z += 2.6) { poles.push([x0, z]); poles.push([x1, z]); }
    for (const [x, z] of poles) K.beam('log', x, -0.3, z, x, H, z, 0.1, { seg: 5, col });
    for (let y = 1.8; y < H; y += 2) { K.beam('log', x0, y, z0, x1, y, z0, 0.07, { seg: 5, col }); K.beam('log', x0, y, z1, x1, y, z1, 0.07, { seg: 5, col }); K.beam('log', x0, y, z0, x0, y, z1, 0.07, { seg: 5, col }); K.beam('log', x1, y, z0, x1, y, z1, 0.07, { seg: 5, col });
      K.box('wood', (x0 + x1) / 2, y, z1 + 0.35, x1 - x0, 0.05, 0.6, { col: [0.75, 0.68, 0.55] }); K.box('wood', (x0 + x1) / 2, y, z0 - 0.35, x1 - x0, 0.05, 0.6, { col: [0.75, 0.68, 0.55] }); }
    for (let i = 0; i < 4; i++) K.beam('log', x0 + (x1 - x0) * i / 4, 0, z1 + 0.05, x0 + (x1 - x0) * (i + 1) / 4, H, z1 + 0.05, 0.06, { seg: 5, col });
    const g = new THREE.Group();
    for (const k in K.stages[0]) { const bb = K.stages[0][k]; const mesh = new THREE.Mesh(Kit.geometry(bb), this.mats[bb.k]); mesh.castShadow = true; g.add(mesh); }
    return g;
  }
  dropModule(key) {
    const m = this.mods.get(key); if (!m) return;
    if (m.group) this.root.remove(m.group);
    for (const p of m.partObjs || []) this.root.remove(p.obj);
    this.parts = this.parts.filter(p => p.m !== m);
    if (m.state === 'done') { const C = this.clusters.get(m.cl); if (C) { C.mods = C.mods.filter(x => x !== m); C.dirty = true; } }
    this.mods.delete(key);
    this.rebuildPhysics();
  }
  // ---------------------------------------------------------------- lot fusionné d'un établissement
  rebuildCluster(name) {
    const C = this.clusters.get(name); if (!C) return;
    C.dirty = false;
    for (const mesh of C.meshes) { this.root.remove(mesh); mesh.geometry.dispose(); }
    C.meshes = [];
    const by = {};
    for (const m of C.mods) for (const st of m.kit.stages) for (const k in st) { (by[k] || (by[k] = [])).push(st[k]); }
    if (C.roads) for (const st of C.roads.stages) for (const k in st) (by[k] || (by[k] = [])).push(st[k]);
    for (const k in by) {
      const b = Kit.merge(by[k]); if (!b.p.length) continue;
      const mesh = new THREE.Mesh(Kit.geometry({ ...b }), this.mats[by[k][0].k]);
      mesh.castShadow = k !== 'road' && k !== 'road*'; mesh.receiveShadow = true;
      mesh.userData.detail = k.endsWith('*'); mesh.matrixAutoUpdate = false;
      this.root.add(mesh); C.meshes.push(mesh);
    }
    let x = 0, z = 0, n = 0; for (const m of C.mods) { x += m.cx ?? m.x; z += m.cz ?? m.z; n++; }
    if (n) { C.cx = x / n; C.cz = z / n; C.r = 30; for (const m of C.mods) C.r = Math.max(C.r, Math.hypot((m.cx ?? m.x) - C.cx, (m.cz ?? m.z) - C.cz) + (m.cr || m.r) + 20); }
    else if (C.roads) { C.cx = C.ax; C.cz = C.az; C.r = 200; }
    this.layerT = 0;
  }
  cluster(name) {
    if (!this.clusters.has(name)) this.clusters.set(name, { meshes: [], mods: [], dirty: true, cx: 0, cz: 0, r: 50 });
    return this.clusters.get(name);
  }
  // ---------------------------------------------------------------- routes, réverbères, lignes électriques, passerelles
  rebuildRoads() {
    const D = this.g.destiny, A = this.anchors(), era = D.era;
    this.floors = this.floors.filter(f => !f.link);
    this.rzones = []; this.zgrid.clear(); for (const Z of this.zones) this.zoneGrid(Z);
    const groups = {};
    for (const P of this.placed) if (!P.skip) (groups[P.cl] || (groups[P.cl] = [])).push(P);
    for (const [cl, list] of Object.entries(groups)) {
      const anc = A[cl] || A.home, land = list.filter(P => { const s = SPEC[P.type].site || 'land'; return s === 'land' || s === 'shore'; });
      if (cl === 'dam' || cl === 'mine' || cl === 'ridge') continue;
      const K = new Kit(hashStr('roads' + cl));
      K.at(0, 0, 0, 0); K.baseY = -1e6;
      const W = era >= 3 ? 4.2 : era >= 2 ? 3.4 : 2.4;
      const col = era >= 3 ? [1.25, 1.2, 1.1] : era >= 2 ? [0.95, 0.95, 0.95] : [0.85, 0.78, 0.7];
      const segs = [];
      for (const P of land) {
        if (Math.hypot(P.x - anc.x, P.z - anc.z) > 420) continue;
        const fx = P.x + Math.sin(P.ry) * (P.r + 1.5), fz = P.z + Math.cos(P.ry) * (P.r + 1.5);
        segs.push([fx, fz, anc.x, anc.z, P.key]);
      }
      let lampN = 0;
      for (const [ax, az, bx, bz, key] of segs) {
        const L = Math.hypot(bx - ax, bz - az); if (L < 4) continue;
        const n = Math.ceil(L / 2.5), dx = (bx - ax) / L, dz = (bz - az) / L, px = -dz, pz = dx;
        const R = this.rng(key + 'r');
        let prev = null, v = 0, wet = false;
        for (let i = 0; i <= n; i++) {
          const t = i / n, wob = Math.sin(t * Math.PI) * (R() - 0.5) * 0.6;
          const cx = ax + (bx - ax) * t + px * wob, cz = az + (bz - az) * t + pz * wob;
          const w = W * (0.5 + 0.5 * smooth(0, 0.08, t));
          const l = [cx - px * w / 2, cz - pz * w / 2], r = [cx + px * w / 2, cz + pz * w / 2];
          const yl = this.h(l[0], l[1]) + 0.07, yr = this.h(r[0], r[1]) + 0.07;
          if (!this.dry(cx, cz)) { wet = true; prev = null; continue; }
          const cur = [[l[0], yl, l[1]], [r[0], yr, r[1]]];
          if (prev) K.quad('road', prev[0], prev[1], cur[1], cur[0], { col, v0: v, rot: true });
          v += L / n / 5; prev = cur;
          if (i % 4 === 0) this.zoneAdd(cx, cz, w / 2 + 1.5, true);
          if (era >= 2 && i % 10 === 5 && !wet) { lampN++; M.lamp(K, cx + px * (w / 2 + 0.6), this.h(cx + px * (w / 2 + 0.6), cz + pz * (w / 2 + 0.6)), cz + pz * (w / 2 + 0.6), era >= 3 ? 'future' : 'street', era >= 3 ? 3.4 : 4.2); }
        }
      }
      // lignes électriques : des producteurs éloignés jusqu'au foyer (âge industriel et au-delà)
      if (cl === 'home' && era >= 2) for (const P of this.placed) if (!P.skip && (P.type === 'barrage' || P.type === 'eolienne' || P.type === 'moulin')) {
        const L = Math.hypot(P.x - anc.x, P.z - anc.z); if (L < 70) continue;
        const n = Math.max(2, Math.round(L / 48)); let last = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n, x = P.x + (anc.x - P.x) * t + 6, z = P.z + (anc.z - P.z) * t + 6, y = this.h(x, z);
          if (!this.dry(x, z)) { last = null; continue; }
          const top = y + (era >= 3 ? 11 : 8.5);
          if (era >= 3) { K.beam('metal', x, y - 0.4, z, x, top, z, 0.3, { seg: 6, col: [0.92, 0.92, 0.94] }); K.beam('metal', x - 1.3, top - 0.4, z, x + 1.3, top - 0.4, z, 0.14, { col: [0.92, 0.92, 0.94] }); }
          else { K.beam('log', x, y - 0.5, z, x, top, z, 0.24, { seg: 6, col: [0.6, 0.5, 0.4] }); K.beam('wood', x - 1.1, top - 0.4, z, x + 1.1, top - 0.4, z, 0.12, { col: [0.5, 0.42, 0.34] }); }
          this.zoneAdd(x, z, 2, true);
          const cur = [x, top - 0.35, z];
          if (last) for (const off of [-1, 0, 1]) {
            const ax = last[0] + off, az = last[2], bx = cur[0] + off, bz = cur[2], ay = last[1], by = cur[1], sag = Math.hypot(bx - ax, bz - az) * 0.03;
            let p0 = [ax, ay, az]; for (let k = 1; k <= 4; k++) { const u = k / 4, p1 = [ax + (bx - ax) * u, ay + (by - ay) * u - Math.sin(u * Math.PI) * sag, az + (bz - az) * u]; K.beam('metal', ...p0, ...p1, 0.035, { col: [0.12, 0.12, 0.13], caps: false }); p0 = p1; }
          }
          last = cur;
        }
      }
      // passerelles de la canopée entre tours voisines
      const tv = list.filter(P => P.type === 'tourVerte');
      for (let i = 0; i < tv.length; i++) for (let j = i + 1; j < tv.length; j++) {
        const a = tv[i], b = tv[j], L = Math.hypot(a.x - b.x, a.z - b.z); if (L > 110) continue;
        const y = Math.min(a.y, b.y) + 18, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, px = -dz * 1.2, pz = dx * 1.2;
        const x0 = a.x + dx * 6.5, z0 = a.z + dz * 6.5, x1 = b.x - dx * 6.5, z1 = b.z - dz * 6.5;
        K.quad('wood', [x0 - px, y, z0 - pz], [x0 + px, y, z0 + pz], [x1 + px, y, z1 + pz], [x1 - px, y, z1 - pz], { col: [0.86, 0.72, 0.56] });
        K.quad('wood', [x0 + px, y - 0.15, z0 + pz], [x0 - px, y - 0.15, z0 - pz], [x1 - px, y - 0.15, z1 - pz], [x1 + px, y - 0.15, z1 + pz], { col: [0.6, 0.5, 0.4] });
        for (const s of [-1, 1]) { K.beam('metal', x0 + px * s, y + 1.05, z0 + pz * s, x1 + px * s, y + 1.05, z1 + pz * s, 0.06, { seg: 6, col: [0.9, 0.9, 0.9] }); for (let k = 0; k <= Math.floor(L / 3); k++) { const u = k / Math.floor(L / 3); K.beam('metal', x0 + (x1 - x0) * u + px * s, y, z0 + (z1 - z0) * u + pz * s, x0 + (x1 - x0) * u + px * s, y + 1.05, z0 + (z1 - z0) * u + pz * s, 0.04, { col: [0.9, 0.9, 0.9] }); }
          K.beam('metal', a.x + px * s, a.y + 34, a.z + pz * s, (x0 + x1) / 2 + px * s, y + 1.05, (z0 + z1) / 2 + pz * s, 0.03, { col: [0.3, 0.3, 0.3] }); }
        for (let k = 0; k < Math.floor(L / 6); k++) { const u = (k + 0.5) / Math.floor(L / 6); K.box('emit', x0 + (x1 - x0) * u, y + 0.02, z0 + (z1 - z0) * u, 0.3, 0.03, 0.3, { col: [0.6, 1, 0.8], glow: 1 }); }
        this.floors.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: L / 2, hd: 1.2, rot: Math.atan2(-dz, dx), y, link: true });
      }
      const C = this.cluster(cl); C.roads = K; C.ax = anc.x; C.az = anc.z; C.dirty = true;
      void lampN;
    }
    for (const Z of this.rzones) this.g.veg.reclear(Z.x, Z.z, Z.r);
  }
  // ---------------------------------------------------------------- physique : collisions, planchers, abri
  rebuildPhysics() {
    this.colliders = []; this.cgrid.clear();
    const keepLinks = this.floors.filter(f => f.link); this.floors = keepLinks;
    for (const m of this.mods.values()) if (m.kit && (m.state === 'done' || (m.state === 'build' && m.shown >= 1))) {
      for (const c of m.kit.colliders) this.colliders.push(c);
      for (const f of m.kit.floors) this.floors.push(f);
    }
    for (const c of [...this.colliders, ...this.floors]) {
      const r = Math.hypot(c.hw, c.hd);
      for (let cz = Math.floor((c.z - r) / 32); cz <= Math.floor((c.z + r) / 32); cz++) for (let cx = Math.floor((c.x - r) / 32); cx <= Math.floor((c.x + r) / 32); cx++) {
        const k = cx + ',' + cz; if (!this.cgrid.has(k)) this.cgrid.set(k, []); this.cgrid.get(k).push(c);
      }
    }
  }
  near(x, z) { return this.cgrid.get(Math.floor(x / 32) + ',' + Math.floor(z / 32)) || []; }
  local(c, x, z) { const dx = x - c.x, dz = z - c.z, cs = Math.cos(c.rot), sn = Math.sin(c.rot); return [dx * cs - dz * sn, dx * sn + dz * cs]; }
  collide(p, rad) {
    for (const c of this.near(p.x, p.z)) {
      if (c.y0 === undefined) continue;
      if (p.y > c.y1 - 0.3 || p.y + 1.7 < c.y0) continue;
      const [lx, lz] = this.local(c, p.x, p.z), ex = c.hw + rad, ez = c.hd + rad;
      if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;
      // sortie par le côté le plus proche
      const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
      let nx = lx, nz = lz;
      if (px < pz) nx = Math.sign(lx || 1) * ex; else nz = Math.sign(lz || 1) * ez;
      const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
      p.x = c.x + nx * cs + nz * sn; p.z = c.z - nx * sn + nz * cs;
    }
  }
  supportAt(x, z, y) {
    let best = -Infinity;
    for (const c of this.near(x, z)) {
      const top = c.y !== undefined ? c.y : c.y1;
      if (top > y + 0.6 || top <= best) continue;
      const [lx, lz] = this.local(c, x, z);
      if (Math.abs(lx) <= c.hw && Math.abs(lz) <= c.hd) best = top;
    }
    return best;
  }
  sheltered(x, y, z) {
    for (const c of this.near(x, z)) { if (c.y0 === undefined || y < c.y0 || y > c.y1) continue; const [lx, lz] = this.local(c, x, z); if (Math.abs(lx) < c.hw + 0.8 && Math.abs(lz) < c.hd + 0.8) return true; }
    return false;
  }
  blocked(x, z, r) {
    for (const c of this.near(x, z)) { if (c.y0 === undefined) continue; const [lx, lz] = this.local(c, x, z); if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) return true; }
    return false;
  }
  // ---------------------------------------------------------------- parties animées
  makePart(m, A) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    g.position.copy(A.pos); g.rotation.y = m.ry + (A.yaw || 0);
    if (A.build) {
      const P = new Kit(hashStr(m.key + A.type)); P.at(0, 0, 0, 0); P.baseY = -1e6; A.build(P);
      for (const st of P.stages) for (const k in st) { const b = st[k]; if (!b.p.length) continue; const mesh = new THREE.Mesh(Kit.geometry(b), this.mats[b.k]); mesh.castShadow = true; mesh.receiveShadow = true; inner.add(mesh); }
    }
    if (A.type === 'beam') {
      const geo = new THREE.CylinderGeometry(0.4, 9, 190, 18, 1, true); geo.translate(0, 95, 0); geo.rotateZ(-Math.PI / 2);
      for (const s of [0, Math.PI]) { const b = new THREE.Mesh(geo, this.beamMat); b.rotation.y = s; b.renderOrder = 8; inner.add(b); }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glare, color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.setScalar(9); g.add(sp); A.sprite = sp;
    }
    if (A.type === 'spill') {
      const L = A.L, H = A.H, geo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12, y = H * (1 - t), z = 1.2 + t * 4.2 + Math.sin(t * Math.PI) * 0.6; for (const s of [-1, 1]) { pos.push(s * L / 2, y, z + 0.05); uv.push(s > 0 ? 1 : 0, t); } }
      for (let i = 0; i < 12; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.spillMat); mesh.renderOrder = 7; inner.add(mesh);
    }
    g.traverse(o => { o.layers.set(L_NEAR); o.layers.enable(L_FAR); });
    this.root.add(g);
    const part = { m, A, obj: g, inner, t: A.phase || 0 };
    (m.partObjs || (m.partObjs = [])).push(part);
    this.parts.push(part);
    return part;
  }
  // ---------------------------------------------------------------- boucle
  update(dt, cam, S) {
    const g = this.g, time = g.time;
    if (this.planDirty && g.destiny) this.replan();
    // lumières : la nuit, le brouillard et l'orage allument les fenêtres ; l'électricité les rend plus franches
    const night = clamp(S.night * 1.3 + S.cloud * S.rain * 0.4 + S.fog * 0.25, 0, 1);
    LIT.value += (night - LIT.value) * Math.min(1, dt * 0.8);
    const elec = this.power > 0 ? 1 : 0;
    GLOW_COL.value.setRGB(lerp(1.0, 1.0, elec), lerp(0.58, 0.82, elec), lerp(0.26, 0.6, elec));
    DAYLUM.value = clamp(S.day * 1.1, 0.12, 1);
    this.beamMat.uniforms.uFog.value = S.fog;
    // chantiers : démarrage, étapes, achèvement
    let budget = 2;
    for (const m of this.mods.values()) {
      if (m.state === 'done') continue;
      if (time < m.t0) continue;
      if (!m.kit) { if (budget-- <= 0) continue; this.buildKit(m); }
      const p = (time - m.t0) / BUILD_T;
      const nearCam = Math.hypot(cam.x - m.x, cam.z - m.z) < 420;
      if (m.state === 'wait') {
        m.state = 'build';
        // défrichage de l'emprise (les arbres tombent dans un nuage de poussière si on regarde)
        this.zoneAdd(m.cx ?? m.x, m.cz ?? m.z, (m.cr || m.r) + 2.5); g.veg.reclear(m.cx ?? m.x, m.cz ?? m.z, (m.cr || m.r) + 4);
        if (nearCam && p < 0.95) { g.fx.dust(m.x, m.y + 0.5, m.z, 24, 1.6, [0.6, 0.55, 0.45], m.r); g.fx.leaves(m.x, m.y + 3, m.z, 30, m.r, 0); }
        if (p < 1) {
          m.group = new THREE.Group(); m.stagesG = this.stageMeshes(m);
          for (const s of m.stagesG) { s.visible = false; m.group.add(s); }
          m.scaf = this.scaffold(m); if (m.scaf) m.group.add(m.scaf);
          m.group.traverse(o => { o.layers.set(L_NEAR); o.layers.enable(L_FAR); });
          this.root.add(m.group);
          this.events.push({ t: 'start', m });
        }
      }
      if (p >= 1) { this.finish(m, nearCam); continue; }
      const want = Math.min(m.stagesG.length - 1, Math.floor(p * m.stagesG.length));
      while (m.shown < want) {
        m.shown++;
        const s = m.stagesG[m.shown]; s.visible = true;
        if (nearCam) { s.userData.rise = 0; this.events.push({ t: 'stage', m, i: m.shown }); }
        if (m.shown === 1) this.rebuildPhysics();
      }
    }
    // animation des étapes qui s'élèvent (rebond, poussière au pied, coups de maillet)
    for (const m of this.mods.values()) if (m.state === 'build' && m.stagesG) {
      for (const s of m.stagesG) if (s.userData.rise !== undefined) {
        s.userData.rise += dt / 1.5;
        const t = Math.min(1, s.userData.rise), k = 1 + 2.2 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;   // easeOutBack
        const sc = Math.max(0.001, k), y0 = s.userData.y0;
        s.scale.set(1, sc, 1); s.position.y = y0 * (1 - sc);
        if (t >= 1) { delete s.userData.rise; s.scale.set(1, 1, 1); s.position.y = 0; }
      }
      if (m.scaf) m.scaf.visible = true;
      // ouvriers invisibles : copeaux et poussière de chantier
      if (Math.random() < dt * 2.5 && Math.hypot(cam.x - m.x, cam.z - m.z) < 120) {
        const a = Math.random() * TAU, r = m.r * 0.7, h = m.y + 0.5 + Math.random() * Math.max(1, (m.top - m.y) * 0.7);
        g.fx.chips(m.x + Math.cos(a) * r, h, m.z + Math.sin(a) * r, Math.cos(a), Math.sin(a), 5);
        if (Math.random() < 0.5) this.events.push({ t: 'knock', m, x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r });
      }
    }
    // établissements : lots à refaire, couches proche/lointain, détails
    for (const [name, C] of this.clusters) if (C.dirty) this.rebuildCluster(name);
    this.layerT -= dt;
    if (this.layerT <= 0) {
      this.layerT = 0.4;
      for (const C of this.clusters.values()) {
        const d = Math.hypot(cam.x - C.cx, cam.z - C.cz);
        const mask = (d - C.r < NEAR_FAR + 60 ? (1 << L_NEAR) : 0) | (d + C.r > FAR_NEAR - 40 ? (1 << L_FAR) : 0);
        for (const mesh of C.meshes) { mesh.layers.mask = mesh.userData.detail && d - C.r > 450 ? 0 : mask; }
      }
    }
    // parties animées
    for (const P of this.parts) {
      const A = P.A, o = P.obj, d = Math.hypot(cam.x - o.position.x, cam.z - o.position.z);
      if (d > 4000) { o.visible = false; continue; }
      o.visible = true;
      P.t += dt;
      if (A.type === 'rotorZ') P.inner.rotation.z -= dt * A.speed * (0.5 + S.wind * 1.2);
      else if (A.type === 'rotorY') P.inner.rotation.y += dt * A.speed * (0.4 + S.wind);
      else if (A.type === 'crane') P.inner.rotation.y = Math.sin(P.t * A.speed + (A.phase || 0)) * 1.4;
      else if (A.type === 'beam') { P.inner.rotation.y += dt * A.speed; P.inner.visible = LIT.value > 0.05; A.sprite.material.opacity = LIT.value * (0.6 + 0.4 * Math.max(0, Math.cos(P.inner.rotation.y * 2 - Math.atan2(cam.x - o.position.x, cam.z - o.position.z) * 2)) ** 8); A.sprite.visible = LIT.value > 0.05; }
      else if (A.type === 'float' && g.ocean && d < 900) {
        const x = o.position.x, z = o.position.z, tt = U.uTime.value;
        const h0 = g.ocean.heightAt(x, z, tt), hx = g.ocean.heightAt(x + 3, z, tt), hz = g.ocean.heightAt(x, z + 3, tt);
        o.position.y = h0 - 0.05; P.inner.rotation.x = (hz - h0) / 3 * 0.8; P.inner.rotation.z = -(hx - h0) / 3 * 0.8;
      }
      else if (A.type === 'fountain' && d < 90 && Math.random() < dt * 30) {
        const a = Math.random() * TAU, sp = 0.6 + Math.random() * 0.5;
        g.fx.emit(o.position.x, o.position.y + 0.2, o.position.z, Math.cos(a) * sp, 3.2 + Math.random(), Math.sin(a) * sp, { c: [0.8, 0.9, 1, 0.8], s: 0.05, k: 3, l: 1.2, d: 0.2 });
      }
      else if (A.type === 'spill' && d < 200 && Math.random() < dt * 14) {
        const x = o.position.x + (Math.random() - 0.5) * A.L, s = Math.sin(o.rotation.y), c = Math.cos(o.rotation.y);
        g.fx.emit(x * 1, o.position.y + 0.5, o.position.z, s * 1.5 + (Math.random() - 0.5), 1 + Math.random(), c * 1.5, { c: [0.9, 0.93, 0.95, 0.5], s: 1.2, k: 0, l: 3, d: 1.2, g: -0.3, gr: 1.2 });
      }
    }
    // fumées de cheminées et feux
    let n = 0;
    for (const s of this.smoke) {
      const d = Math.hypot(cam.x - s.x, cam.z - s.z); if (d > 260 || n > 14) continue; n++;
      if (Math.random() < dt * (s.fire ? 6 : 2.2)) {
        const W = S.wind || 0.3;
        g.fx.emit(s.x, s.y, s.z, (Math.random() - 0.5) * 0.3 + W * 0.8, 1 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3 + W * 0.4, { c: s.fire ? [0.4, 0.38, 0.36, 0.5] : [0.62, 0.62, 0.64, 0.4], s: 0.8 + Math.random() * 0.4, k: 0, l: 5 + Math.random() * 3, d: 0.25, g: -0.2, gr: 0.9 });
        if (s.fire && Math.random() < 0.5) g.fx.embers(s.x, s.y - 1.5, s.z, 2);
      }
    }
  }
  finish(m, nearCam) {
    if (!m.kit) this.buildKit(m);
    if (m.group) { this.root.remove(m.group); m.group = null; m.stagesG = null; m.scaf = null; }
    m.state = 'done'; m.shown = 99;
    const C = this.cluster(m.cl); C.mods.push(m); C.dirty = true;
    for (const A of m.kit.anim) this.makePart(m, A);
    for (const s of m.kit.smoke) this.smoke.push({ ...s, fire: m.type === 'brasier' || m.type === 'tentes' });
    this.rebuildPhysics();
    this.recount();
    if (nearCam) this.events.push({ t: 'done', m });
    else this.events.push({ t: 'doneFar', m });
  }
  recount() {
    let p = 0; for (const m of this.mods.values()) if (m.state === 'done') p += m.power || 0;
    this.power = p;
  }
  // ---------------------------------------------------------------- état lu par le jeu et l'interface
  built(type) { for (const m of this.mods.values()) if (m.type === type && m.state === 'done' && m.cl !== 'preview') return true; return false; }
  get done() { let n = 0; for (const m of this.mods.values()) if (m.state === 'done') n++; return n; }
  markers() {
    const out = [];
    for (const m of this.mods.values()) if (m.state !== 'wait') out.push({ x: m.cx ?? m.x, z: m.cz ?? m.z, type: m.type, name: SPEC[m.type].name, done: m.state === 'done' });
    return out;
  }
  docks() { const out = []; for (const m of this.mods.values()) if (m.dock && m.state === 'done') out.push({ ...m.dock, type: m.type, ry: m.ry }); return out; }
  spots(kind) { const out = []; for (const m of this.mods.values()) if (m.state === 'done') for (const s of m.kit.spots) if (!kind || s.kind === kind) out.push({ ...s, type: m.type, cl: m.cl }); return out; }
  describe(m) { return SPEC[m.type].name + (CL_NAME[m.cl] ? ' — ' + CL_NAME[m.cl] : ''); }
  // ---------------------------------------------------------------- visions du « Time to choose »
  // ce qu'un choix fera sortir de terre : le premier bâtiment de ses effets (ou un symbole de sa voie)
  holoType(tags, path) {
    for (const t of tags) { const L = PLAN[t]; if (L) return { type: L[0][0], n: Math.min(3, L[0][2] || 1), tag: t }; }
    const VEH = { voilier: 'grandVoilier', barque: 'ponton', hydroglisseur: 'plateforme', bateauMoteur: 'port', quad: 'atelier' };
    for (const t of tags) if (VEH[t]) return { type: VEH[t], n: 1, tag: t };
    return { type: { B: 'cabane', M: 'ponton', N: 'arbre', H: 'tentes' }[path] || 'cabane', n: 1, tag: null };
  }
  // la silhouette complète d'un bâtiment (toutes étapes fusionnées), centrée, posée sur y = 0, en triangles
  // indépendants avec coordonnées barycentriques (arêtes lumineuses de l'hologramme)
  holoGeometry(type, n = 1) {
    const K = new Kit(hashStr('holo:' + type));
    const R = this.rng('holo:' + type);
    const S = SPEC[type];
    const one = (x, z, ry) => {
      K.at(x, 0, z, ry);
      if (type === 'arbre' || !S) { for (let i = 0; i < 5; i++) M.tree(K, (R() - 0.5) * 7, 0, (R() - 0.5) * 7, 0.8 + R() * 0.5, R); return; }
      S.b(K, { depth: 0.5, seaDepth: 3, len: 26, span: 36, H: 11, era: Math.max(1, this.g.destiny.era) });
    };
    if (n <= 1) one(0, 0, 0.5);
    else { const sp = (S ? S.r : 6) * 2.1; for (let i = 0; i < n; i++) { const a = i / n * TAU + 0.4; one(Math.cos(a) * sp * 0.6, Math.sin(a) * sp * 0.6, a * 1.7); } }
    let cnt = 0; for (const st of K.stages) for (const k in st) cnt += st[k].p.length;
    const pos = new Float32Array(cnt), nor = new Float32Array(cnt), bar = new Float32Array(cnt);
    let o = 0;
    for (const st of K.stages) for (const k in st) { const b = st[k]; pos.set(b.p, o); nor.set(b.n, o); o += b.p.length; }
    for (let i = 0; i < cnt; i += 9) { bar[i] = 1; bar[i + 4] = 1; bar[i + 8] = 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aBary', new THREE.BufferAttribute(bar, 3));
    g.computeBoundingBox();
    const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    g.translate(-cx, -bb.min.y, -cz);
    g.computeBoundingBox(); g.computeBoundingSphere();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    return { geo: g, w: Math.max(s.x, s.z), h: s.y };
  }
  // aperçu : construit un module sur place, achevé (laboratoire visuel)
  preview(type, x, z, ry = 0, extra = {}) {
    const S = SPEC[type], G = this.ground(x, z, S.r) || { hi: this.h(x, z), lo: this.h(x, z) - 1 };
    const sea = S.site === 'sea' || S.site === 'pier';
    const m = { key: 'preview:' + type + ':' + Math.round(x) + ':' + Math.round(z), type, cl: 'preview', x, z, y: sea ? SEA : G.hi + 0.04, ry, depth: G.hi - G.lo + 0.4, r: S.r, t0: -1, state: 'wait', shown: -1, len: 40, seaDepth: 4, span: 60, H: 15, ...extra };
    this.mods.set(m.key, m); this.zoneAdd(x, z, m.r + 2); this.g.veg.reclear(x, z, m.r + 4);
    this.finish(m, false);
    return m;
  }
  // terminer immédiatement les chantiers déjà dans le passé (chargement d'une partie)
  settleAll() {
    if (this.planDirty) this.replan();
    for (const m of this.mods.values()) if (m.state !== 'done' && this.g.time >= m.t0 + BUILD_T) this.finish(m, false);
    this.events = this.events.filter(e => e.t !== 'doneFar');
  }
}
