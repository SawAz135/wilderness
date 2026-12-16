// WILDERNESS — point d'entrée : rendu en trois passes (lointain / proche / mains), qualité adaptative,
// chargement, menu en plan cinématique, survol d'introduction, flux solo et à deux.
import * as THREE from 'three';
import { SAVE_KEY, GUEST_KEY, Game } from './game.js';
import { Cloud } from './cloud.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { L_FAR, L_NEAR, NEAR_FAR, FAR_NEAR } from './terrain.js';
import { PASS, REFL } from './water.js';
import { renderIcons } from './items.js';
import { Post } from './post.js';
import { TTC } from './ttc.js';
import { U } from './shaders.js';
import { newCode, CODE_ABC } from './net.js';
import { riverX } from './world.js';
import { clamp, lerp, smooth } from './noise.js';

const $ = (id) => document.getElementById(id);
const PREF_KEY = 'wilderness.prefs';

// ------------------------------------------------------------------ qualité
// Les capacités des instances sont fixes (allouées une fois) ; les préréglages ne jouent que sur les distances et densités.
const CAPS = { grassCap: 22000, treeLod0Cap: 2400, impCell: 256, impCapNear: 60000, impCapFar: 100000 };
const PRESETS = {
  basse:   { refl: 0,    terrainK: 1.1,  pr: 1.0,  shadows: false, shadowMap: 1024, treeR: 520,  lod0R: 60,  impR: 150, farR: 1500, grassR: 24, grassDens: 0.45, terrainBudget: 1, vegBudget: 1, shadowEvery: 0, cloudSteps: 12, cloudScale: 0.34 },
  moyenne: { refl: 0.4,  terrainK: 1.35, pr: 1.35, shadows: true,  shadowMap: 1536, treeR: 760,  lod0R: 95, impR: 200, farR: 1900, grassR: 34, grassDens: 0.7,  terrainBudget: 2, vegBudget: 2, shadowEvery: 3, cloudSteps: 20, cloudScale: 0.42 },
  haute:   { refl: 0.5,  terrainK: 1.7,  pr: 2.0,  shadows: true,  shadowMap: 2048, treeR: 1000, lod0R: 130, impR: 250, farR: 2300, grassR: 48, grassDens: 1.0,  terrainBudget: 3, vegBudget: 3, shadowEvery: 2, cloudSteps: 30, cloudScale: 0.5 },
};
let prefs = {}; try { prefs = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { prefs = {}; }
const savePrefs = (o) => { Object.assign(prefs, o); try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { } };
const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const autoBase = 'haute';   // partout la qualité maximale d'abord ; le gouverneur allège les effets, jamais la netteté sous un plancher
const params = new URLSearchParams(location.search);
let qualityName = params.get('q') || prefs.q || 'auto';
if (!['auto', 'basse', 'moyenne', 'haute'].includes(qualityName)) qualityName = 'auto';
let autoLevel = autoBase;
// téléphones et tablettes : mêmes effets qu'en « haute », mais budgets mémoire et définition adaptés au GPU mobile
// (un iPhone ferme l'onglet au-delà de quelques centaines de Mo de mémoire graphique)
const mobile = touch;
if (mobile) {
  Object.assign(PRESETS.haute, { pr: 2.0, cloudScale: 0.46, cloudSteps: 22, grassR: 42, shadowMap: 2048, treeR: 800, lod0R: 100, impR: 190, farR: 1900 });
  Object.assign(PRESETS.moyenne, { pr: 1.75, cloudScale: 0.4, cloudSteps: 16, treeR: 700, impR: 170, farR: 1600 });
  // imposteurs : atlas 1024² (8 Mo avec les mips) au lieu de 2048², tampons plus courts
  Object.assign(CAPS, { impCell: 128, impCapNear: 40000, impCapFar: 60000 });
  Object.assign(PRESETS.basse, { pr: 1.5, cloudScale: 0.34, cloudSteps: 10 });
}
const quality = Object.assign({}, CAPS, PRESETS[qualityName === 'auto' ? autoLevel : qualityName]);
let presetName = qualityName === 'auto' ? autoLevel : qualityName;

// ------------------------------------------------------------------ rendu
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: params.has('shot') });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.autoClear = false;
renderer.setClearColor(0x0d0f0e, 1);

const post = new Post(renderer);
post.mobile = mobile;
const postOff = params.get('post') === '0';
post.configure(postOff ? 'basse' : presetName); U.uPostLin.value = post.enabled ? 1 : 0;

const scene = new THREE.Scene();
scene.matrixWorldAutoUpdate = true;
const camera = new THREE.PerspectiveCamera(60, 1, 0.12, NEAR_FAR);     // porteur de la pose (joueur / cinématique)
camera.rotation.order = 'YXZ';
const camNear = new THREE.PerspectiveCamera(60, 1, 0.12, NEAR_FAR); camNear.layers.set(L_NEAR);
const camFar = new THREE.PerspectiveCamera(60, 1, FAR_NEAR, 42000); camFar.layers.set(L_FAR);

const audio = new Audio();
if (typeof prefs.vol === 'number') audio.vol = prefs.vol;
const input = new Input(canvas, null);
Cloud.onLocked = () => { if (ui) ui.toast("Une partie enregistrée depuis un autre appareil a été trouvée en ligne : elle est conservée. Celle-ci reste sauvegardée sur cet appareil."); };
input.onNoLock = () => { if (ui) ui.toast("Souris : garde un bouton enfoncé et glisse pour regarder."); };
if (typeof prefs.sens === 'number') input.sens = prefs.sens;

const app = {
  scene, renderer, camera, quality, audio, input, showHands: true, inGame: false,
  qualityName, fps: 60, pixelRatio: 1,
  setQuality, prefs: savePrefs, fovBoost: 0, baseFov: 60,
  // focale élargie à bord d'un engin (vitesse, poste de pilotage visible) : s'ajoute à la focale de base
  setFovBoost: (d) => { app.fovBoost = d; if (ttc && ttc.active) return; const f = app.baseFov + d; for (const c of [camera, camNear, camFar]) { c.fov = f; c.updateProjectionMatrix(); } U.uPx.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(THREE.MathUtils.degToRad(f) / 2)); },
};
const game = new Game(app);
window.WILD = { app, game };   // accès console (débogage)

let prScale = 1;           // facteur adaptatif de résolution
function basePR() { return Math.min(window.devicePixelRatio || 1, quality.pr); }
// plancher de netteté : on ne descend jamais sous 1,5 pixel réel par point sur téléphone (écrans 3×), 1 sur ordinateur
function minPR() { return Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1); }
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  app.pixelRatio = Math.max(minPR(), basePR() * prScale);
  renderer.setPixelRatio(app.pixelRatio);
  renderer.setSize(w, h, false);
  const aspect = w / h;
  // champ horizontal ≈ 92° à l'horizontale (sensation de présence sur un écran de téléphone), borné en vertical
  const vf = clamp(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(46)) / aspect), THREE.MathUtils.degToRad(50), THREE.MathUtils.degToRad(74));
  app.baseFov = THREE.MathUtils.radToDeg(vf);
  const fv = app.baseFov + (app.fovBoost || 0);
  for (const c of [camera, camNear, camFar]) { c.fov = fv; c.aspect = aspect; c.updateProjectionMatrix(); }
  U.uPx.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(THREE.MathUtils.degToRad(fv) / 2));
  if (game.hands) game.hands.syncCamera(camera, w, h);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

function setQuality(name) {
  qualityName = app.qualityName = name; savePrefs({ q: name });
  const base = name === 'auto' ? autoLevel : name;
  applyPreset(base);
}
function applyPreset(base) {
  const hadShadows = quality.shadows;
  Object.assign(quality, PRESETS[base], CAPS);
  presetName = base; post.configure(postOff ? 'basse' : base); U.uPostLin.value = post.enabled ? 1 : 0;
  prScale = 1; resize();
  if (game.sky) {
    const sh = game.sky.sun.shadow;
    if (sh.mapSize.x !== quality.shadowMap) { sh.mapSize.set(quality.shadowMap, quality.shadowMap); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    game.sky.sun.castShadow = quality.shadows;
    if (hadShadows !== quality.shadows) renderer.shadowMap.needsUpdate = true;
  }
  if (game.veg) game.veg.dirty = true;
  if (game.terrain) game.terrain.K = quality.terrainK;
}

// ------------------------------------------------------------------ ombres : cadrage devant le regard, recalage au texel
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _c = new THREE.Vector3(), _f = new THREE.Vector3(), _zero = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const lastShadow = new THREE.Vector3(1e9, 0, 0), lastSunDir = new THREE.Vector3();
let shadowFrame = 0;
const _vd = new THREE.Vector3();
function updateView() {
  // cône de vue horizontal pour la végétation (champ horizontal + marge pour les rotations rapides)
  camera.getWorldDirection(_vd);
  const l = Math.hypot(_vd.x, _vd.z);
  const v = game.veg;
  if (l < 0.2) { v.viewCos = -2; return; }
  v.viewDir.set(_vd.x / l, _vd.z / l);
  const hh = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
  v.viewCos = Math.cos(Math.min(Math.PI, hh + 0.6));
}
function updateShadows() {
  const sky = game.sky, sun = sky.sun;
  if (!quality.shadows) return;
  _z.copy(sun.position).sub(sun.target.position).normalize();     // direction vers la lumière (posée par le ciel)
  _m.lookAt(_z, _zero, _up); _m.extractBasis(_x, _y, _z);
  camera.getWorldDirection(_f); _f.y = 0; if (_f.lengthSq() < 1e-4) _f.set(0, 0, -1); _f.normalize();
  _c.copy(camera.position).addScaledVector(_f, 30);
  const half = sun.shadow.camera.right, texel = (2 * half) / sun.shadow.mapSize.x;
  const cx = Math.round(_c.dot(_x) / texel) * texel, cy = Math.round(_c.dot(_y) / texel) * texel, cz = _c.dot(_z);
  _c.set(0, 0, 0).addScaledVector(_x, cx).addScaledVector(_y, cy).addScaledVector(_z, cz);
  sun.target.position.copy(_c); sun.position.copy(_c).addScaledVector(_z, 320);
  sun.target.updateMatrixWorld();
  shadowFrame++;
  const sunMoved = 1 - lastSunDir.dot(_z) > 2e-5;
  if (shadowFrame >= quality.shadowEvery || _c.distanceToSquared(lastShadow) > 36 || sunMoved) {
    renderer.shadowMap.needsUpdate = true; shadowFrame = 0; lastShadow.copy(_c); lastSunDir.copy(_z);
  }
}

// ------------------------------------------------------------------ reflet plan de l'eau (caméra miroir, plan de coupe oblique)
const reflCam = new THREE.PerspectiveCamera(60, 1, 0.3, 30000);
reflCam.layers.mask = (1 << L_NEAR) | (1 << L_FAR);
const _rf = new THREE.Vector3(), _ru = new THREE.Vector3(), _rt = new THREE.Vector3(), _rn = new THREE.Vector3(0, 1, 0), _rp = new THREE.Vector3();
const _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q4 = new THREE.Vector4(), _db = new THREE.Vector2();
let reflRT = null, waterH = null, waterT = 0;
const halfFloatOK = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
function reflSize() {
  renderer.getDrawingBufferSize(_db);
  return [Math.max(64, Math.round(_db.x * quality.refl)), Math.max(32, Math.round(_db.y * quality.refl))];
}
function findWater() {
  // hauteur de l'eau la plus proche dans le champ de vision (centre et bords)
  const W = game.world, c = camera.position;
  camera.getWorldDirection(_rf);
  const fl = Math.hypot(_rf.x, _rf.z) || 1, fx = _rf.x / fl, fz = _rf.z / fl;
  let best = null, bd = 1e9;
  for (const ang of [0, -0.55, 0.55]) {
    const ca = Math.cos(ang), sa = Math.sin(ang), dx = fx * ca - fz * sa, dz = fx * sa + fz * ca;
    for (const d of [0, 4, 10, 20, 40, 80, 160, 320, 640, 1100]) {
      if (d >= bd) break;
      const x = c.x + dx * d, z = c.z + dz * d;
      const wl = W.waterLevel(x, z);
      if (wl === null || wl === undefined || wl < W.height(x, z) - 0.05 || c.y < wl + 0.05) continue;
      bd = d; best = wl; break;
    }
  }
  return best;
}
const REFL_HIDE = [];
function reflHideList() {
  if (REFL_HIDE.length) return REFL_HIDE;
  const g = game, v = g.veg;
  REFL_HIDE.push(...g.water.meshes, g.water.mist, g.ocean && g.ocean.mesh, g.ocean && g.ocean.meshMul, ...v.grass, v.fernInst, v.berryInst, ...Object.values(v.pickInst), ...v.rockInst, v.stumpInst, g.fx.pts, g.sky.rain, g.hands.root);
  if (g.fauna.fishMesh) REFL_HIDE.push(g.fauna.fishMesh);
  return REFL_HIDE.filter(Boolean);
}
function renderReflection(dt) {
  waterT -= dt;
  if (waterT <= 0) { waterT = 0.2; waterH = quality.refl ? findWater() : null; }
  if (!quality.refl || waterH === null) { REFL.on.value = 0; return; }
  const [w, h] = reflSize();
  if (!reflRT) {
    reflRT = new THREE.WebGLRenderTarget(w, h, { type: halfFloatOK ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false });
    reflRT.texture.generateMipmaps = false; reflRT.texture.minFilter = THREE.LinearFilter;
  } else if (reflRT.width !== w || reflRT.height !== h) reflRT.setSize(w, h);
  const H = waterH;
  reflCam.fov = camera.fov; reflCam.aspect = camera.aspect; reflCam.near = 0.3; reflCam.far = 30000; reflCam.updateProjectionMatrix();
  reflCam.position.set(camera.position.x, 2 * H - camera.position.y, camera.position.z);
  _rf.set(0, 0, -1).applyQuaternion(camera.quaternion); _rf.y = -_rf.y;
  _ru.set(0, 1, 0).applyQuaternion(camera.quaternion); _ru.y = -_ru.y;
  reflCam.up.copy(_ru); reflCam.lookAt(_rt.copy(reflCam.position).add(_rf)); reflCam.updateMatrixWorld();
  REFL.mat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
  // plan de coupe oblique : rien sous la surface de l'eau n'apparaît dans le reflet
  _plane.setFromNormalAndCoplanarPoint(_rn, _rp.set(0, H, 0)); _plane.applyMatrix4(reflCam.matrixWorldInverse);
  _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
  const e = reflCam.projectionMatrix.elements;
  _q4.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  _clip.multiplyScalar(2 / _clip.dot(_q4));
  e[2] = _clip.x; e[6] = _clip.y; e[10] = _clip.z + 1 - 0.003; e[14] = _clip.w;
  reflCam.projectionMatrixInverse.copy(reflCam.projectionMatrix).invert();
  const hide = reflHideList();
  for (const o of hide) { o.userData._rv = o.visible; o.visible = false; }
  renderer.setRenderTarget(reflRT); renderer.clear(true, true, false);
  renderer.render(scene, reflCam);
  renderer.setRenderTarget(null);
  for (const o of hide) o.visible = o.userData._rv;
  REFL.on.value = 1; REFL.h.value = H; REFL.tex.value = reflRT.texture;
}

// ------------------------------------------------------------------ état transmis au post-traitement
const _sd = new THREE.Vector3(), _sc = new THREE.Color();
const PENV = { camera, sunDir: _sd, sunCol: _sc, sunVis: 0, day: 1, night: 0, golden: 0, exposure: 1, cold: 0, hurt: 0, tired: 0, time: 0, ttc: null };
function postEnv() {
  const g = game, S = g.sky && g.sky.state;
  PENV.exposure = renderer.toneMappingExposure; PENV.time = performance.now() / 1000;   // le grain vit même quand le temps est figé
  PENV.ttc = ttc && ttc.active ? ttc.fx : null;
  if (!S) return PENV;
  _sd.copy(U.uSunDir.value).normalize();
  const el = S.elev || 0;
  PENV.day = S.day; PENV.night = S.night;
  PENV.golden = Math.exp(-Math.pow((el - 0.07) / 0.13, 2)) * (1 - S.cloud * 0.7);
  PENV.sunVis = smooth(-0.03, 0.06, el) * (1 - S.cloud * 0.8) * (1 - S.rain) * (1 - S.fog * 0.75);
  _sc.copy(U.uSunColor.value);
  const B = g.body, inGame = state === 'play' && B;
  PENV.cold = inGame ? clamp((36.3 - B.temp) / 1.6, 0, 1) : 0;
  PENV.hurt = inGame ? clamp((42 - B.health) / 36, 0, 1) + (B.bleed ? 0.25 : 0) : 0;
  PENV.tired = inGame ? clamp((14 - B.energy) / 14, 0, 1) : 0;
  return PENV;
}
// ------------------------------------------------------------------ rendu des trois passes
function renderFrame(dt = 0.016) {
  for (const c of [camNear, camFar]) { c.position.copy(camera.position); c.quaternion.copy(camera.quaternion); c.updateMatrixWorld(); }
  const H = game.hands;
  H.attach(camera);
  const info = renderer.info; info.autoReset = false; info.reset();
  if (game.sky) game.sky.renderClouds(renderer, camFar, quality);
  renderReflection(dt);
  const rt = info.render.triangles, rcl = info.render.calls;
  U.uPostInvExp.value = 1 / renderer.toneMappingExposure;
  post.begin();
  renderer.clear(true, true, false);
  PASS.value = 0; renderer.render(scene, camFar);
  const fcl = info.render.calls;
  renderer.clearDepth();
  PASS.value = 1; renderer.render(scene, camNear);
  const ncl = info.render.calls;
  if (H.root.visible) {
    // sous terre, les mains ne reçoivent plus le soleil ni le ciel (seulement la torche, le feu)
    const ck = game.caveK || 0, sk = game.sky; let si, hi;
    if (ck > 0.01 && sk) { si = sk.sun.intensity; hi = sk.hemi.intensity; sk.sun.intensity *= 1 - ck * 0.92; sk.hemi.intensity *= 1 - ck * 0.88; }
    renderer.clearDepth(); renderer.render(scene, H.cam);
    if (si !== undefined) { sk.sun.intensity = si; sk.hemi.intensity = hi; }
  }
  if (post.enabled) post.end(postEnv());
  app.stats = { calls: info.render.calls, tris: info.render.triangles, reflTris: rt, refl: REFL.on.value, callsRefl: rcl, callsFar: fcl - rcl, callsNear: ncl - fcl };
}

// ------------------------------------------------------------------ chargement
function progress(p, label) {
  $('loadB').style.width = (clamp(p, 0, 1) * 100).toFixed(1) + '%';
  if (label) $('loadS').textContent = label;
}
let state = 'loading';
let ui = null, ttc = null;

async function boot() {
  try {
    await game.init(progress);
    const sh = game.sky.sun.shadow;
    game.terrain.K = quality.terrainK;
    sh.camera.layers.set(L_NEAR);                    // les ombres portées viennent des objets proches
    sh.mapSize.set(quality.shadowMap, quality.shadowMap);
    game.sky.sun.castShadow = quality.shadows;
    resize();
    ui = new UI(game, app);
    game.ui = ui;
    // « Time to choose » : la cinématique pilote la caméra et la focale pendant qu'elle joue
    ttc = new TTC({ game, camera, scene, audio, input, renderer, post,
      setFov: (f) => { for (const c of [camera, camNear, camFar]) { c.fov = f; c.updateProjectionMatrix(); } },
      resetFov: () => resize() });
    game.ttc = ttc; app.ttc = ttc;
    ttc.narrate = (o) => game.people.narrate(o);    // voix intérieure générée, si Claude a déjà été accepté
    progress(0.72, 'Croquis du matériel');
    await new Promise(r => setTimeout(r, 0));
    ui.icons = renderIcons(renderer);
    ui.heldChanged();
    const s = game.spawn;
    await game.warm(s.x, s.z, progress, 0.74, 0.97);
    // compilation anticipée des shaders (évite les à-coups au premier regard)
    progress(0.98, 'Lumière');
    menuCam(0);
    game.update(0.016, EMPTY);
    game.hands.root.visible = true;
    try {
      if (renderer.compileAsync) { await renderer.compileAsync(scene, camNear); await renderer.compileAsync(scene, camFar); await renderer.compileAsync(scene, game.hands.cam); }
      else { renderer.compile(scene, camNear); renderer.compile(scene, camFar); }
    } catch (e) { console.warn('précompilation', e); }
    game.hands.root.visible = false;
    renderer.shadowMap.needsUpdate = true;
    progress(1, '');
    showMenu();
  } catch (e) {
    console.error(e);
    $('loadS').textContent = 'Erreur au chargement : ' + (e && e.message ? e.message : e);
  }
}

// ------------------------------------------------------------------ plans de caméra
const EMPTY = { moveX: 0, moveZ: 0, lookX: 0, lookY: 0, jump: false, sprint: false, crouch: false, action: false, actionDown: false, actionUp: false, use: false };
let menuT = 0;
const _look = new THREE.Vector3();
function menuCam(dt) {
  // lent travelling latéral au-dessus de la Claire, vers l'amont, à l'aube
  menuT += dt;
  const W = game.world, s = game.spawn;
  const z0 = s.z - 40;
  const a = Math.sin(menuT * 0.035) * 0.55 + 0.35;
  const tx = riverX(z0 - 120), tz = z0 - 120;
  const ty = Math.max(W.height(tx, tz), W.waterLevel(tx, tz)) + 6;
  const R = 70 + Math.sin(menuT * 0.05) * 8;
  let x = tx + Math.sin(a) * R, z = tz + Math.cos(a) * R;
  let y = Math.max(W.height(x, z) + 9, ty + 16 + Math.sin(menuT * 0.07) * 3);
  camera.position.set(x, y, z);
  _look.set(tx - Math.sin(a) * 300, ty + 30, tz - Math.cos(a) * 300 - 200);
  camera.up.set(0, 1, 0);
  camera.lookAt(_look);
  camera.rotateZ(Math.sin(menuT * 0.11) * 0.008);
}

class Shot {
  // trajectoire Catmull-Rom (position + point visé), temps remappé, dégagement au-dessus du relief
  constructor(pos, look, dur, opts = {}) {
    this.pc = new THREE.CatmullRomCurve3(pos, false, 'centripetal');
    this.lc = new THREE.CatmullRomCurve3(look, false, 'centripetal');
    this.dur = dur; this.t = 0; this.o = opts; this.prevYaw = null; this.roll = 0;
    this._p = new THREE.Vector3(); this._l = new THREE.Vector3();
  }
  ease(t) {
    const a = t * t * (3 - 2 * t), b = 1 - Math.pow(1 - t, 3);
    return lerp(a, b, t);
  }
  update(dt, W) {
    this.t = Math.min(this.dur, this.t + dt);
    const k = this.t / this.dur, u = this.ease(k);
    const p = this.pc.getPointAt(u, this._p), l = this.lc.getPointAt(u, this._l);
    // garde au sol, relâchée à l'arrivée
    const clear = lerp(this.o.clear || 10, 0, smooth(0.78, 0.97, k));
    const gh = Math.max(W.height(p.x, p.z), W.waterLevel(p.x, p.z));
    const gh2 = Math.max(W.height(p.x + (l.x - p.x) * 0.05, p.z + (l.z - p.z) * 0.05), gh);
    if (p.y < gh2 + clear) p.y = gh2 + clear;
    camera.position.copy(p);
    camera.up.set(0, 1, 0);
    camera.lookAt(l);
    // inclinaison dans les virages (inertie de l'appareil)
    const yaw = Math.atan2(l.x - p.x, l.z - p.z);
    if (this.prevYaw !== null && dt > 0) {
      let dy = yaw - this.prevYaw; dy = ((dy + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.roll = lerp(this.roll, clamp(-dy / dt * 0.25, -0.12, 0.12), 1 - Math.exp(-dt * 2));
    }
    this.prevYaw = yaw;
    camera.rotateZ(this.roll * (1 - smooth(0.85, 1, k)));
    // très léger flottement « caméra portée » en fin de plan
    const hand = smooth(0.55, 0.9, k) * (1 - smooth(0.96, 1, k));
    const tt = performance.now() / 1000;
    camera.rotateX(Math.sin(tt * 1.3) * 0.004 * hand); camera.rotateY(Math.sin(tt * 0.9 + 1) * 0.005 * hand);
    return k >= 1;
  }
}

function introShot(full) {
  const P = game.player, W = game.world;
  const s = new THREE.Vector3(P.pos.x, P.eyeY, P.pos.z);
  const yaw = P.yaw;
  const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const at = (fw, rt, up) => s.clone().addScaledVector(f, fw).addScaledVector(r, rt).add(new THREE.Vector3(0, up, 0));
  const end = at(0, 0, 0), endLook = at(40, 0, -0.6);
  if (full) {
    return new Shot(
      [at(-640, -200, 360), at(-360, -80, 170), at(-140, 18, 46), at(-26, 4, 6), end],
      [at(1100, 60, 260), at(620, 20, 90), at(180, 4, 8), at(52, 0, 0.4), endLook],
      17, { clear: 14 });
  }
  return new Shot([at(-34, -10, 26), at(-12, -3, 7), end], [at(30, 0, -6), at(40, 0, -2), endLook], 5.5, { clear: 4 });
}

// ------------------------------------------------------------------ menu
// Sauvegarde en ligne : on la récupère pendant le chargement ; si elle est plus récente que la copie locale, elle la remplace.
Cloud.init().then((ok) => {
  if (!ok) return;
  const a = Cloud.adopt('save', SAVE_KEY), b = Cloud.adopt('guest', GUEST_KEY);
  if ((a || b || Cloud.get('save')) && state === 'menu') refreshCont();
});
function refreshCont() {
  const has = game.hasSave();
  $('mCont').classList.toggle('hide', !has);
  if (has) { const d = game.saveInfo(); $('mContI').textContent = d ? d.text : ''; }
}
function showMenu() {
  state = 'menu';
  game.mode = 'intro';   // le monde vit (nuages, oiseaux, cerfs) derrière le menu
  $('load').style.opacity = 0; setTimeout(() => $('load').classList.add('hide'), 1300);
  $('menu').classList.remove('hide'); $('menu').style.opacity = 1;
  refreshCont();
  $('mName').value = prefs.name || '';
  renderQualOpts();
}
function renderQualOpts() {
  $('mQual').innerHTML = ['auto', 'basse', 'moyenne', 'haute'].map(k => `<button class="opt ${qualityName === k ? 'on' : ''}" data-q="${k}">${k === 'auto' ? 'qualité auto' : k}</button>`).join('');
  $('mQual').querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { setQuality(b.dataset.q); renderQualOpts(); }));
}
function hideMenu() { $('menu').style.opacity = 0; setTimeout(() => $('menu').classList.add('hide'), 1000); }
function gesture() { audio.start(); if (audio.ctx && audio.ctx.state === 'suspended') { const r = audio.ctx.resume(); if (r && r.catch) r.catch(() => {}); } }

$('mNew').addEventListener('click', () => {
  gesture();
  if (game.hasSave()) { $('mMain').classList.add('hide'); $('mNewP').classList.remove('hide'); return; }
  game.newGame(prefs.name || 'Toi', 0);
  startIntro(true);
});
$('mNewYes').addEventListener('click', () => { gesture(); $('mNewP').classList.add('hide'); $('mMain').classList.remove('hide'); game.newGame(prefs.name || 'Toi', 0); startIntro(true); });
$('mNewNo').addEventListener('click', () => { $('mNewP').classList.add('hide'); $('mMain').classList.remove('hide'); });
$('mCont').addEventListener('click', () => {
  gesture();
  if (!game.load()) { game.newGame(prefs.name || 'Toi', 0); startIntro(true); return; }
  startIntro(false);
});
$('mCoop').addEventListener('click', () => { gesture(); $('mMain').classList.add('hide'); $('mCoopP').classList.remove('hide'); $('mCoopMsg').textContent = ''; });
$('mBack').addEventListener('click', () => { $('mCoopP').classList.add('hide'); $('mMain').classList.remove('hide'); });
$('mCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().split('').filter(c => CODE_ABC.includes(c)).join('').slice(0, 4); });
const myName = () => { const n = $('mName').value.trim().slice(0, 18) || 'Toi'; savePrefs({ name: n }); return n; };

$('mHost').addEventListener('click', async () => {
  gesture();
  const name = myName(), code = newCode();
  $('mCoopP').classList.add('hide'); $('mHostP').classList.remove('hide');
  $('mCodeBig').textContent = code; $('mHostNote').textContent = 'Ouverture de la partie…'; $('mHostGo').disabled = true;
  try {
    const mode = await game.net.start(code, true);
    $('mHostNote').textContent = mode === 'room'
      ? 'Partie ouverte. Ton partenaire ouvre ce même jeu sur son téléphone, choisit « Jouer à deux » et tape ce code. Tu peux entrer dans le monde sans l’attendre.'
      : 'Connexion directe prête. Ton partenaire ouvre ce même jeu et tape ce code. Tu peux entrer dans le monde sans l’attendre.';
    $('mHostGo').disabled = false;
  } catch (e) {
    $('mHostNote').textContent = e.message + ' Tu peux jouer seul en attendant.';
    $('mHostGo').disabled = false;
  }
  $('mHostGo').onclick = () => {
    if (game.hasSave() && game.load()) { game.name = name; game.color = 0; startIntro(false); }
    else { game.newGame(name, 0); startIntro(true); }
  };
});
$('mJoin').addEventListener('click', async () => {
  gesture();
  const code = $('mCode').value.trim().toUpperCase();
  if (code.length !== 4) { $('mCoopMsg').textContent = 'Le code fait quatre caractères.'; return; }
  const name = myName();
  $('mCoopMsg').textContent = 'Connexion à la partie ' + code + '…';
  $('mJoin').disabled = true;
  try { await game.net.start(code, false); }
  catch (e) { $('mCoopMsg').textContent = e.message; $('mJoin').disabled = false; return; }
  game.newGame(name, 1);
  const me = game.guestMe();
  if (me) { game.applyMe(me); game.name = name; game.color = 1; }
  startIntro(false);
  // si l'hôte ne répond pas, on le dit clairement
  setTimeout(() => { if (game.net.waitingHost && ui) ui.toast('Personne n’héberge encore la partie ' + code + '. Tu peux explorer en attendant.'); }, 12000);
});

// ------------------------------------------------------------------ introduction
let shot = null, introFull = false, titleTimer = [];
function startIntro(full) {
  hideMenu();
  state = 'intro'; introFull = full;
  shot = introShot(full);
  $('bars').classList.add('on');
  $('skip').classList.remove('hide');
  document.body.classList.add('playing');
  titleTimer.forEach(clearTimeout); titleTimer = [];
  const d = game.dateLabel();
  const place = game.world.placeName(game.player.pos.x, game.player.pos.z) || 'Vallée de la Claire';
  $('titleA').textContent = full ? 'WILDERNESS' : place.toUpperCase();
  $('titleB').textContent = full ? `${place} — ${d.text}, ${d.clock}` : `${d.text}, ${d.clock}`;
  titleTimer.push(setTimeout(() => $('title').classList.add('on'), full ? 1800 : 300));
  titleTimer.push(setTimeout(() => $('title').classList.remove('on'), full ? 9800 : 3600));
  audio.notify && full && setTimeout(() => audio.notify(), 1800);
}
function endIntro() {
  if (state !== 'intro') return;
  titleTimer.forEach(clearTimeout); titleTimer = [];
  $('title').classList.remove('on'); $('bars').classList.remove('on'); $('skip').classList.add('hide');
  // le joueur reprend exactement le regard final du plan
  const P = game.player, dir = camera.getWorldDirection(new THREE.Vector3());
  P.yaw = Math.atan2(-dir.x, -dir.z); P.pitch = Math.asin(clamp(dir.y, -1, 1));
  state = 'play'; game.mode = 'play'; app.inGame = true;
  input.enabled = true;
  $('hud').classList.add('on');
  ui.heldChanged();
  game.hands.play('equip', { force: true });
  if (!game.flags.tuto) {
    game.flags.tuto = 1;
    setTimeout(() => ui.toast(touch ? 'Pouce gauche : marcher. Pouce droit : regarder.' : 'ZQSD / WASD pour marcher, souris pour regarder (clic pour capturer).'), 1200);
    setTimeout(() => ui.toast('Regarde une branche au sol et appuie sur l’action.'), 5200);
    setTimeout(() => ui.toast('Le carnet (en haut à droite) : sac, fabrication, carte.'), 9800);
  }
}
$('skip').addEventListener('click', () => { if (shot) shot.t = shot.dur; });
window.addEventListener('keydown', (e) => { if (state === 'intro' && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { if (shot) shot.t = shot.dur; } });

// ------------------------------------------------------------------ boucle
let last = performance.now(), fpsAcc = 0, fpsN = 0, lowT = 0, highT = 0;
// gouverneur : quel que soit le préréglage, la définition s'ajuste pour tenir 60 images/s ; en « auto » on descend
// aussi de préréglage ; sur téléphone, si même la plus basse définition ne tient pas, l'image se cale sur 30 i/s
// (une cadence régulière vaut mieux qu'une cadence qui hésite)
let capT = 0, probeT = 0;
function adapt(dt) {
  app.fps = lerp(app.fps, 1 / Math.max(dt, 1e-3), 0.05);
  if (state !== 'play') return;
  if (app.cap30) {
    // sonde : toutes les 25 s on retente 60 i/s
    probeT += dt; if (probeT > 25) { probeT = 0; app.cap30 = false; capT = -4; }
    return;
  }
  if (qualityName !== 'auto') {
    if (app.fps < 50) { lowT += dt; highT = 0; } else if (app.fps > 57.5) { highT += dt; lowT = 0; } else { lowT = Math.max(0, lowT - dt); highT = Math.max(0, highT - dt); }
    if (lowT > 1.5) { lowT = 0; if (prScale > 0.63 && basePR() * prScale > minPR() + 0.01) { prScale = Math.max(0.62, prScale - 0.07); resize(); } else prScale = Math.min(prScale, 0.62); }
    else if (highT > 5) { highT = 0; if (prScale < 1) { prScale = Math.min(1, prScale + 0.05); resize(); } }
    if (mobile && prScale <= 0.63 && app.fps < 40) { capT += dt; if (capT > 4) { capT = 0; app.cap30 = true; probeT = 0; } } else capT = Math.max(capT - dt, capT < 0 ? capT : 0);
    if (capT < 0) { capT += dt; if (capT > -0.01 && app.fps < 45) { app.cap30 = true; probeT = 0; capT = 0; } }
    return;
  }
  if (app.fps < 47) { lowT += dt; highT = 0; } else if (app.fps > 57) { highT += dt; lowT = 0; } else { lowT = Math.max(0, lowT - dt); highT = Math.max(0, highT - dt); }
  if (lowT > 2.5) {
    lowT = 0;
    if (prScale > 0.66 && basePR() * prScale > minPR() + 0.01) { prScale = Math.max(0.65, prScale - 0.08); resize(); }
    else if (autoLevel === 'haute') { autoLevel = 'moyenne'; applyPreset(autoLevel); }
    else if (autoLevel === 'moyenne') { autoLevel = 'basse'; applyPreset(autoLevel); }
  } else if (highT > 6) {
    highT = 0;
    if (prScale < 1) { prScale = Math.min(1, prScale + 0.05); resize(); }
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (app.cap30 && now - last < 1000 / 30 - 3) return;
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  if (state === 'loading') return;
  adapt(dt);
  input.poll();
  const inp = state === 'play' && input.enabled ? input.consume() : (input.consume(), EMPTY);
  if (state === 'menu') menuCam(dt);
  if (state === 'intro') {
    const budgetT = quality.terrainBudget, budgetV = quality.vegBudget;
    quality.terrainBudget = budgetT * 2; quality.vegBudget = budgetV * 2;
    if (shot.update(dt, game.world)) { quality.terrainBudget = budgetT; quality.vegBudget = budgetV; endIntro(); }
    else { updateView(); game.update(dt, EMPTY); quality.terrainBudget = budgetT; quality.vegBudget = budgetV; updateShadows(); renderFrame(dt); return; }
  }
  if (state === 'play' && ttc && ttc.active) {
    // la cinématique place la caméra, puis le monde (ralenti, figé ou accéléré) avance
    ttc.update(dt);
    updateView(); game.update(dt, EMPTY); updateShadows(); renderFrame(dt);
    return;
  }
  updateView();
  game.update(dt, inp);
  updateShadows();
  if (ui && state === 'play') ui.hudUpdate(dt);
  renderFrame(dt);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ cycle de vie de la page
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'play') game.save(true); if (audio.ctx) audio.ctx.suspend(); }
  else if (audio.ctx && state !== 'loading') { const r = audio.ctx.resume(); if (r && r.catch) r.catch(() => {}); }
});
window.addEventListener('pagehide', () => { if (state === 'play') game.save(true); });
// perte du contexte graphique (mémoire réclamée par iOS) : sauvegarde, attente de la restauration, budgets réduits ;
// sans restauration en 5 s, la page se recharge d'elle-même sur la sauvegarde
let lostT = 0;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (state === 'play') game.save(true);
  $('load').classList.remove('hide'); $('load').style.opacity = 1;
  $('loadS').textContent = 'Le téléphone récupère sa mémoire graphique… ta partie est sauvegardée.';
  clearTimeout(lostT); lostT = setTimeout(() => location.reload(), 5000);
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(lostT);
  post.forceSamples = 0; post.dispose(); post.w = post.h = 0;
  if (game.sky) { game.sky.cW = game.sky.cH = 0; game.sky.cOK = false; }
  prScale = Math.min(prScale, 0.85); resize();
  renderer.shadowMap.needsUpdate = true;
  $('load').classList.add('hide');
});
document.addEventListener('touchstart', () => { if (audio.ctx && audio.ctx.state === 'suspended') { const r = audio.ctx.resume(); if (r && r.catch) r.catch(() => {}); } }, { passive: true });
document.addEventListener('gesturestart', (e) => e.preventDefault());

boot();
