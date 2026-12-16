// WILDERNESS — forêts (4 essences, 3 niveaux de détail), rochers, herbe interactive, fougères,
// ressources à ramasser, abattage avec chute physique, souches et troncs couchés.
import * as THREE from 'three';
import { U, NOISE_GLSL, rockMaterial } from './shaders.js';
import { hash2, clamp, smooth, lerp, mulberry32 } from './noise.js';
import { L_FAR, L_NEAR } from './terrain.js';
import { SEA } from './world.js';
import * as G from './geo.js';
import { foliageAtlas, barkTexture, groundCoverAtlas } from './tex.js';
import { Impostors, STRIDE } from './impostors.js';
import { NEAR_FAR, FAR_NEAR } from './terrain.js';

export const CH = 128;
export const SPECIES = [
  { name: 'Sapin', hp: 9, wood: 'résineux' }, { name: 'Hêtre', hp: 12, wood: 'feuillu' },
  { name: 'Mélèze', hp: 9, wood: 'résineux' }, { name: 'Bouleau', hp: 6, wood: 'feuillu' },
  { name: 'Cocotier', hp: 6, wood: 'palmier' }, { name: 'Pin parasol', hp: 10, wood: 'résineux' },
  { name: 'Figuier', hp: 15, wood: 'feuillu' },
];
const NS = SPECIES.length;
const TSP = 4.7, TNG = Math.floor(CH / TSP);   // cellules d'arbres : 27 x 27 par carré de 128 m
export const PICK = {
  branche: { label: 'Branche', item: 'branche' }, pierre: { label: 'Pierre', item: 'pierre' },
  silex: { label: 'Silex', item: 'silex' }, fibres: { label: 'Orties', item: 'fibres' },
  baies: { label: 'Buisson de myrtilles', item: 'baies' }, champignon: { label: 'Cèpe', item: 'champignon' },
  amadou: { label: 'Amadouvier', item: 'amadou' }, argile: { label: 'Glaise', item: 'argile' },
  coquillage: { label: 'Coquillage', item: 'coquillage' }, boisFlotte: { label: 'Bois flotté', item: 'boisFlotte' },
  algues: { label: 'Algues', item: 'algues' }, coco: { label: 'Noix de coco', item: 'coco' }, crabe: { label: 'Crabe', item: 'crabe' },
  ail: { label: 'Ail des ours', item: 'ail' }, morille: { label: 'Morille', item: 'morille' },
};
const SPRING = new Set(['ail', 'morille']);   // ne sortent qu'au printemps
const PICK_TYPES = Object.keys(PICK);

function seasonalLeaf(mat, S, kind, fade = false) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uSnowline: U.uSnowline, uSunDir: U.uSunDir, uSunColor: U.uSunColor,
      uLeafAmt: S.uLeafAmt, uAutumn: S.uAutumn, uSpring: S.uSpring, uAmp: { value: S.amp }, uH: { value: S.h }, uCamPos: U.uCamPos, uTreeR: VEG_UNI.uTreeR, uImpFade: VEG_UNI.uImpFade });
    if (fade) { sh.vertexShader = '#define IMPFADE\n' + sh.vertexShader; sh.fragmentShader = '#define IMPFADE\n' + sh.fragmentShader; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uWind, uAmp, uH, uTreeR; uniform vec3 uCamPos; uniform vec2 uImpFade; attribute float aRand; varying float vRand; varying float vNy; varying vec3 vWP2; varying float vImpF;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
        #endif
        float ph = ip.x * 0.13 + ip.z * 0.17;
        transformed *= 1.0 - smoothstep(uTreeR * 0.86, uTreeR, length(ip.xz - uCamPos.xz));
        vImpF = smoothstep(uImpFade.x, uImpFade.y, length(ip.xz - uCamPos.xz));
        float hn = max(position.y, 0.0) / uH;
        float gust = 0.6 + 0.4 * sin(uTime * 0.23 + ip.x * 0.004);
        float sway = (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 1.9 + ph * 1.7) * 0.25 + sin(uTime * 0.31 + ph * 0.3) * 0.5) * uWind * gust;
        transformed.x += sway * uAmp * hn * hn; transformed.z += sway * uAmp * 0.6 * hn * hn;
        transformed += objectNormal * sin(uTime * (3.5 + aRand * 3.0) + aRand * 40.0 + ph) * uWind * 0.07 * hn;
        vRand = aRand; vNy = objectNormal.y;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vWP2 = (modelMatrix * ${'vec4(transformed, 1.0)'}).xyz;
        #ifdef USE_INSTANCING
          vWP2 = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLeafAmt, uAutumn, uSpring, uSnowline, uTime; uniform vec3 uSunDir, uSunColor;
        varying float vRand; varying float vNy; varying vec3 vWP2; varying float vImpF;`)
      .replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
        {
          // la découpe garde sa couverture dans les niveaux de mip : les houppiers ne se vident plus en s'éloignant
          vec2 dU = dFdx(vMapUv * 1024.0), dV = dFdy(vMapUv * 1024.0);
          diffuseColor.a *= 1.0 + min(max(0.0, 0.5 * log2(max(dot(dU, dU), dot(dV, dV)))), 4.0) * 0.22;
        }
        #endif
        diffuseColor.a = (diffuseColor.a - 0.42) / max(fwidth(diffuseColor.a), 0.0001) + 0.5;
        if (diffuseColor.a < 0.5 || vRand > uLeafAmt) discard;
        #ifdef IMPFADE
          if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vImpF) discard;
        #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float lum = dot(c, vec3(0.3, 0.59, 0.11));
          c = mix(c, c * vec3(1.18, 1.3, 0.75), uSpring);
          vec3 aut = mix(vec3(1.0, 0.42, 0.06), vec3(0.98, 0.74, 0.1), fract(vRand * 7.3));
          ${kind === 'larch' ? 'aut = vec3(0.95, 0.68, 0.16);' : kind === 'birch' ? 'aut = mix(vec3(1.0,0.8,0.15), vec3(0.9,0.62,0.1), fract(vRand*5.1));' : 'aut = mix(aut, vec3(0.62, 0.12, 0.05), step(0.78, fract(vRand * 3.1)));'}
          float ap = clamp(uAutumn * 1.6 - vRand * 0.6, 0.0, 1.0);
          c = mix(c, aut * lum * 2.7, ap);
          float sn = smoothstep(uSnowline - 90.0, uSnowline + 10.0, vWP2.y) * smoothstep(0.25, 0.8, vNy);
          c = mix(c, vec3(0.9, 0.93, 0.98), sn * 0.85);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif`)
      .replace('#include <opaque_fragment>', `
        {
          vec3 vd = normalize(vWP2 - cameraPosition);
          float tr = pow(max(dot(vd, uSunDir), 0.0), 5.0) * smoothstep(-0.05, 0.15, uSunDir.y);
          outgoingLight += diffuseColor.rgb * uSunColor * tr * 0.55;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'leaf2_' + kind + (fade ? '_f' : '');
  return mat;
}

function barkWind(mat, S, kind, fade = false) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uAmp: { value: S.amp }, uH: { value: S.h }, uSnowline: U.uSnowline, uCamPos: U.uCamPos, uTreeR: VEG_UNI.uTreeR, uImpFade: VEG_UNI.uImpFade });
    if (fade) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vImpF;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vImpF) discard;');
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uAmp, uH, uTreeR; uniform vec3 uCamPos; uniform vec2 uImpFade; varying float vImpF;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
        #endif
        float ph = ip.x * 0.13 + ip.z * 0.17;
        transformed *= 1.0 - smoothstep(uTreeR * 0.86, uTreeR, length(ip.xz - uCamPos.xz));
        vImpF = smoothstep(uImpFade.x, uImpFade.y, length(ip.xz - uCamPos.xz));
        float hn = max(position.y, 0.0) / uH;
        float gust = 0.6 + 0.4 * sin(uTime * 0.23 + ip.x * 0.004);
        float sway = (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 1.9 + ph * 1.7) * 0.25 + sin(uTime * 0.31 + ph * 0.3) * 0.5) * uWind * gust;
        transformed.x += sway * uAmp * hn * hn; transformed.z += sway * uAmp * 0.6 * hn * hn;`);
  };
  mat.customProgramCacheKey = () => 'bark2_' + kind + (fade ? '_f' : '');
  return mat;
}

// envoi partiel des tampons d'instances (seule la partie utilisée part vers le GPU)
function upload(m, n) {
  m.count = n; m.visible = n > 0;
  m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, Math.max(16, n * 16)); m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, Math.max(3, n * 3)); m.instanceColor.needsUpdate = true; }
}

function grassMat(kind, map) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: map || null, alphaTest: map ? 0.5 : 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCarve: U.uCarve, uCarveN: U.uCarveN, uTime: U.uTime, uWind: U.uWind, uCamPos: U.uCamPos, uGrassTint: U.uGrassTint, uSnowline: U.uSnowline, uPlayers: VEG_UNI.uPlayers, uRadius: VEG_UNI[kind === 'fern' ? 'uFernR' : 'uGrassR'], uFlower: VEG_UNI.uFlower, uWet: U.uWet });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uWind, uRadius, uSnowline, uFlower; uniform vec3 uCamPos; uniform vec4 uPlayers[2]; attribute float aRand; varying float vFl;
        uniform vec4 uCarve[24]; uniform int uCarveN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float d = length(ip.xz - uCamPos.xz);
        float fade = 1.0 - smoothstep(uRadius * 0.7, uRadius, d);
        fade *= 1.0 - smoothstep(uSnowline - 120.0, uSnowline - 40.0, ip.y);
        vFl = step(1.5, aRand);
        // pas d'herbe au-dessus d'un trou creusé
        for (int i = 0; i < 24; i++) { if (i >= uCarveN) break; vec4 cv = uCarve[i]; if (length(ip.xz - cv.xy) < cv.z + ${kind === 'fern' ? '0.85' : '0.12'} && abs(ip.y - cv.w) < 2.5) fade = 0.0; }
        transformed *= fade * mix(1.0, uFlower, vFl);
        float hn = max(position.y, 0.0);
        float ph = ip.x * 0.37 + ip.z * 0.29;
        float gust = 0.5 + 0.5 * sin(uTime * 0.6 - ip.x * 0.05 - ip.z * 0.03);
        float sway = (sin(uTime * 2.1 + ph) * 0.5 + sin(uTime * 3.7 + ph * 1.3) * 0.2 + gust * 0.8) * uWind;
        transformed.x += sway * ${kind === 'fern' ? '0.06' : '0.16'} * hn * hn * 4.0;
        transformed.z += sway * ${kind === 'fern' ? '0.04' : '0.09'} * hn * hn * 4.0;
        // les herbes se couchent sous les pas des joueurs
        for (int i = 0; i < 2; i++) {
          vec2 dp = ip.xz - uPlayers[i].xz;
          float pd = length(dp);
          float push = (1.0 - smoothstep(0.2, 1.3, pd)) * step(0.5, uPlayers[i].w);
          vec2 pdir = pd > 0.001 ? dp / pd : vec2(1.0, 0.0);
          transformed.xz += pdir * push * hn * 0.9;
          transformed.y -= push * hn * 0.45;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uGrassTint; uniform float uWet; varying float vFl;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(uGrassTint, vec3(1.0), vFl);
        diffuseColor.rgb *= 1.0 - uWet * 0.25;`)
      .replace('#include <map_fragment>', map ? '#include <map_fragment>\n if (vFl > 0.5) diffuseColor = vec4(1.0);' : '#include <map_fragment>')
      .replace('#include <alphatest_fragment>', map ? `diffuseColor.a = (diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 0.0001) + 0.5;
        if (diffuseColor.a < 0.5) discard;` : '#include <alphatest_fragment>')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif`)
      .replace('#include <opaque_fragment>', `
        {
          // contre-jour : la lumière traverse les brins (vert-jaune lumineux), surtout vers la pointe
          vec3 vd = normalize(vGWP - cameraPosition);
          float tr = pow(max(dot(vd, uSunDir), 0.0), 4.0) * smoothstep(-0.04, 0.12, uSunDir.y);
          outgoingLight += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * uSunColor * uSunI * tr * (0.18 + 0.5 * vGH);
        }
        #include <opaque_fragment>`);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGWP; varying float vGH;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vGWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vGWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        vGH = clamp(position.y * 1.6, 0.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGWP; varying float vGH; uniform vec3 uSunDir, uSunColor; uniform float uSunI;');
    Object.assign(sh.uniforms, { uSunDir: U.uSunDir, uSunColor: U.uSunColor, uSunI: U.uSunI });
  };
  m.customProgramCacheKey = () => 'grass2_' + kind + (map ? '_t' : '');
  return m;
}

export const VEG_UNI = {
  uPlayers: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uTreeR: { value: 1000 }, uImpFade: { value: new THREE.Vector2(1e5, 1e5 + 1) },
  uGrassR: { value: 42 }, uFernR: { value: 50 }, uFlower: { value: 1 },
};

export class Vegetation {
  constructor(world, scene, renderer, quality) {
    this.world = world; this.scene = scene; this.q = quality;
    this.chunks = new Map();
    // abattus / en chute : toute modification invalide les copies en bloc des imposteurs (version) et l'anneau lointain
    const self = this;
    class VSet extends Set { add(v) { self.ver++; self.farInval(v); return super.add(v); } delete(v) { self.ver++; return super.delete(v); } clear() { self.ver++; if (self.far) self.far.clear(); return super.clear(); } }
    class VMap extends Map { set(k, v) { if (!this.has(k)) { self.ver++; self.farInval(k); } return super.set(k, v); } delete(k) { self.ver++; return super.delete(k); } }
    this.ver = 1;
    this.removed = new VSet();   // arbres abattus
    this.taken = new Map();     // ressources ramassées : id -> temps de jeu
    this.dyn = new VMap();      // arbres en cours d'abattage / tombés : id -> état
    this.damage = new Map();    // id -> coups reçus
    this.lastBuild = new THREE.Vector3(1e9, 0, 1e9);
    // cône de vue (main.js) : au-delà de 60 m, seuls les arbres et rochers dans le champ élargi sont envoyés au GPU
    this.viewDir = new THREE.Vector2(0, -1); this.viewCos = -2; this.lastDir = new THREE.Vector2(0, -1);
    this.dirty = true;
    this.gameTime = 0;
    const atlas = foliageAtlas(renderer);
    const bark = { fir: barkTexture('pine'), oak: barkTexture('oak'), birch: barkTexture('birch') };
    // 0 sapin, 1 hêtre, 2 mélèze, 3 bouleau ; littoral et îles : 4 cocotier, 5 pin parasol, 6 figuier
    const kinds = ['fir', 'oak', 'larch', 'birch', 'palm', 'pine', 'fig'];
    this.SU = kinds.map((k, i) => ({
      uLeafAmt: { value: 1 }, uAutumn: { value: 0 }, uSpring: { value: 0 },
      amp: [0.4, 0.45, 0.4, 0.6, 0.85, 0.3, 0.38][i], h: [23, 17, 21, 15, 14, 15, 18][i],
    }));
    this.geo = [];
    for (let s = 0; s < NS; s++) {
      const mk = (lod) => s === 0 ? G.conifer(lod, false, 11) : s === 2 ? G.conifer(lod, true, 13) : s === 4 ? G.palm(lod, 23) : s === 5 ? G.stonepine(lod, 29) : s === 6 ? G.fig(lod, 31) : G.broadleaf(lod, s === 3, 17);
      this.geo.push([mk(0), mk(1)]);
    }
    this.barkMat = kinds.map((k, i) => barkWind(new THREE.MeshLambertMaterial({ map: i === 3 ? bark.birch : i === 1 || i === 4 || i === 6 ? bark.oak : bark.fir, vertexColors: true }), this.SU[i], k));
    // les palmes du cocotier sont modelées (folioles en géométrie) : pas d'atlas ni de découpe alpha
    const leafBase = (i) => i === 4 ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
      : new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
    this.leafMat = kinds.map((k, i) => seasonalLeaf(leafBase(i), this.SU[i], k));
    // modèles simplifiés : s'effacent en fondu tramé là où les imposteurs prennent le relais
    this.barkMatF = kinds.map((k, i) => barkWind(new THREE.MeshLambertMaterial({ map: this.barkMat[i].map, vertexColors: true }), this.SU[i], k, true));
    this.leafMatF = kinds.map((k, i) => seasonalLeaf(leafBase(i), this.SU[i], k, true));
    // seaux : 0 = détail (proche), 1 = simplifié (moyen) ; au-delà, imposteurs
    this.cap = [quality.treeLod0Cap, 9000];
    this.inst = [];
    for (let s = 0; s < NS; s++) {
      const row = [];
      for (let b = 0; b < 2; b++) {
        const g = this.geo[s][b];
        const cap = s >= 4 ? Math.min(this.cap[b], 4000) : this.cap[b];
        const tm = new THREE.InstancedMesh(g.trunk, b ? this.barkMatF[s] : this.barkMat[s], cap);
        const lm = new THREE.InstancedMesh(g.leaves, b ? this.leafMatF[s] : this.leafMat[s], cap);
        tm.userData.cap = lm.userData.cap = cap;
        for (const m of [tm, lm]) {
          m.count = 0; m.frustumCulled = false;
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.layers.mask = 1 << L_NEAR;
          m.castShadow = b === 0; m.receiveShadow = b === 0;
          m.setColorAt(0, new THREE.Color(1, 1, 1));
          scene.add(m);
        }
        row.push({ tm, lm });
      }
      this.inst.push(row);
    }
    // imposteurs : chaque essence photographiée à partir de son modèle détaillé
    const LEAFC = [[0.05, 0.085, 0.04], [0.08, 0.13, 0.045], [0.09, 0.14, 0.05], [0.11, 0.16, 0.055], [0.09, 0.14, 0.05], [0.055, 0.09, 0.04], [0.06, 0.11, 0.045]];
    this.imp = new Impostors(renderer, scene, this.geo.map((g, s) => ({ trunk: g[0].trunk, leaves: g[0].leaves, barkMap: this.barkMat[s].map, leafMap: this.leafMat[s].map || null, leafCol: LEAFC[s] })),
      this.SU, { cell: quality.impCell || 256, capNear: quality.impCapNear || 60000, capFar: quality.impCapFar || 80000 });
    this.far = new Map();          // anneau lointain : un arbre sur quatre, données d'imposteurs seulement
    this.farNeed = []; this.lastFarNeed = new THREE.Vector3(1e9, 0, 1e9); this.lastFarBuild = new THREE.Vector3(1e9, 0, 1e9);
    this.farDirty = false; this.lastFarT = 0;
    // rochers
    // rochers : géométrie fine près du joueur, allégée au-delà (même forme, même graine)
    this.rockGeo = [G.rock(3, 3), G.rock(8, 3), G.rock(21, 3), G.rock(3, 1), G.rock(8, 1), G.rock(21, 1)];
    this.rockMat = rockMaterial();
    this.rockInst = this.rockGeo.map((g, i) => {
      const m = new THREE.InstancedMesh(g, this.rockMat, 2500);
      m.count = 0; m.frustumCulled = false; m.castShadow = i < 3; m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.layers.mask = 1 << L_NEAR;
      scene.add(m); return m;
    });
    // souches
    const sg = new G.GB();
    sg.tube([[-0.3, 1, 0, 0], [0.45, 0.95, 0, 0]], 9, [0.5, 0.4, 0.32], 0.5);
    const cap = sg.p.length / 3, segs = 9;
    sg.v(0, 0.47, 0, 0, 1, 0, 0.5, 0.5, 0.95, 0.78, 0.55);
    for (let i = 0; i <= segs; i++) { const a = i / segs * Math.PI * 2; sg.v(Math.cos(a) * 0.95, 0.45, Math.sin(a) * 0.95, 0, 1, 0, 0.5, 0.5, 0.85, 0.66, 0.45); }
    for (let i = 0; i < segs; i++) sg.t(cap, cap + i + 2, cap + i + 1);
    this.stumpInst = new THREE.InstancedMesh(sg.build(), new THREE.MeshLambertMaterial({ map: bark.fir, vertexColors: true }), 600);
    this.stumpInst.count = 0; this.stumpInst.frustumCulled = false; this.stumpInst.castShadow = true; this.stumpInst.receiveShadow = true;
    this.stumpInst.layers.set(L_NEAR); scene.add(this.stumpInst);
    // ressources
    const pmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const pgeo = {
      branche: G.stick(), pierre: G.pebble(5), silex: G.pebble(9, true), fibres: G.fibrePlant(3),
      baies: G.bush(4), champignon: G.mushroom(), amadou: G.bracket(), argile: G.clay(),
      coquillage: G.shell(), boisFlotte: G.driftwood(), algues: G.seaweed(), coco: G.coconut(), crabe: G.crab(),
      ail: G.ramsons(5), morille: G.morel(2),
    };
    this.berryGeo = G.berries(4);
    this.coverTex = groundCoverAtlas(renderer);
    this.pickInst = {};
    for (const t of PICK_TYPES) {
      const mat = t === 'baies' ? seasonalLeaf(new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }), { uLeafAmt: { value: 1 }, uAutumn: this.SU[1].uAutumn, uSpring: this.SU[1].uSpring, amp: 0.05, h: 1 }, 'bush')
        : t === 'fibres' ? grassMat('fibre', this.coverTex) : pmat;
      // pierres et silex : même matière minérale que les rochers (grain, fissures, lichens), à leur échelle
      const mm = t === 'ail' ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
        : t === 'pierre' ? rockMaterial({ moss: '0.35', tint: '2.2' }) : t === 'silex' ? rockMaterial({ moss: '0.0', tint: '1.6' }) : mat;
      const m = new THREE.InstancedMesh(pgeo[t], mm, t === 'ail' || t === 'pierre' ? 1400 : 700);
      m.count = 0; m.frustumCulled = false; m.castShadow = t === 'baies'; m.receiveShadow = true; m.layers.set(L_NEAR);
      scene.add(m); this.pickInst[t] = m;
    }
    this.berryInst = new THREE.InstancedMesh(this.berryGeo, pmat, 700);
    this.berryInst.count = 0; this.berryInst.frustumCulled = false; this.berryInst.layers.set(L_NEAR); scene.add(this.berryInst);
    // herbe et fougères
    this.grassGeo = [G.grassTuft(1), G.grassTuft(2), G.grassTuft(3, true)];
    this.grassMat = grassMat('grass', this.coverTex);
    this.grass = this.grassGeo.map(g => {
      const m = new THREE.InstancedMesh(g, this.grassMat, quality.grassCap);
      m.count = 0; m.frustumCulled = false; m.layers.set(L_NEAR); m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m;
    });
    this.fernMat = grassMat('fern', this.coverTex);
    this.fernInst = new THREE.InstancedMesh(G.fern(5), this.fernMat, 2500);
    this.fernInst.count = 0; this.fernInst.frustumCulled = false; this.fernInst.layers.set(L_NEAR); this.fernInst.receiveShadow = true;
    scene.add(this.fernInst);
    this.grassCells = new Map();
    this.lastGrass = new THREE.Vector3(1e9, 0, 1e9);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._e = new THREE.Euler();
    this.falling = [];
  }

  // ------------------------------------------------------------------ génération d'un carré de 128 m
  // Placement des arbres d'un carré : une cellule de 4,7 m porte au plus un arbre ; la densité suit la forêt du monde
  // et un bruit de bosquets (clairières, massifs serrés). `far` : seulement une cellule sur quatre (anneau lointain).
  treeCells(cx, cz, far, cb) {
    const w = this.world, x0 = cx * CH, z0 = cz * CH, seed = w.seed, n = w.sx;
    for (let gz = 0; gz < TNG; gz++) for (let gx = 0; gx < TNG; gx++) {
      const sub = (gx & 1) === 0 && (gz & 1) === 0;
      if (far && !sub) continue;
      const kx = cx * 64 + gx, kz = cz * 64 + gz;
      const hC = hash2(kx, kz, seed + 2);
      const x = x0 + (gx + 0.1 + hash2(kx, kz, seed) * 0.8) * TSP, z = z0 + (gz + 0.1 + hash2(kx, kz, seed + 1) * 0.8) * TSP;
      // rejet précoce sans relief : la plupart des cellules vides ne coûtent qu'un bruit
      if ((far || hC >= 0.012) && hC >= w.forestBound(x, z) * 1.02) continue;
      if (!w.inBounds(x, z)) continue;
      const h = w.height(x, z);
      const sl = Math.hypot(w.height(x + 2, z) - h, w.height(x, z + 2) - h) / 2;
      const f = w.forest(x, z, h, sl);
      const clump = clamp(0.7 + 0.55 * n.n2(x / 46 + 3.1, z / 46 - 7.7), 0.25, 1.1);
      const lone = !far && f < 0.08 && hC < 0.012 && sl < 0.5 && h > w.waterLevel(x, z) + 1 && h < 1900;
      if (!(hC < f * 0.92 * clump || lone)) continue;
      if (this.exclude && this.exclude(x, z)) continue;
      cb(x, z, h, gx, gz, kx, kz, sub && !lone, lone);
    }
  }
  // données d'imposteur d'un arbre (STRIDE flottants)
  packImp(arr, o, x, y, z, sc, sy, spc, kx, kz, tint, sub) {
    const hD = hash2(kx, kz, this.world.seed + 5);
    arr[o] = x; arr[o + 1] = y; arr[o + 2] = z; arr[o + 3] = sc;
    arr[o + 4] = sy; arr[o + 5] = spc * 4 + (hD < 0.5 ? 2 : 0) + (((hD * 7.31) % 1) < 0.5 ? 1 : 0); arr[o + 6] = tint; arr[o + 7] = sub ? (hash2(kx, kz, this.world.seed + 6) < 0.5 ? 2 : 1) : 0;
  }
  treeShape(gx, gz, cx, cz, h, lone) {
    const r = hash2(gx, gz, cx * 7 + cz * 13 + 4);
    // âges mêlés : jeunes tiges, arbres faits, quelques vétérans
    const sc = (0.5 + 0.72 * Math.pow(r, 0.85)) * (h > 1700 ? 0.75 : 1) * (lone ? 1.1 : 1);
    return [sc, sc * (0.92 + 0.16 * hash2(gx, gz, 77))];
  }
  gen(cx, cz) {
    const w = this.world, x0 = cx * CH, z0 = cz * CH;
    const trees = [], rocks = [], picks = [];
    const seed = w.seed;
    const m = this._m, q = this._q, v = this._v, s = this._s;
    const imp = [];
    this.treeCells(cx, cz, false, (x, z, h, gx, gz, kx, kz, sub, lone) => {
      const hA = hash2(kx, kz, seed), hB = hash2(kx, kz, seed + 1), hC = hash2(kx, kz, seed + 2);
      const spc = w.species(x, z, h, hash2(kx, kz, seed + 3));
      const [sc, sy] = this.treeShape(gx, gz, cx, cz, h, lone);
      const rot = hA * Math.PI * 2;
      const lean = (hB - 0.5) * 0.06;
      this._e.set(lean, rot, (hC - 0.5) * 0.05);
      q.setFromEuler(this._e);
      v.set(x, h - 0.25, z); s.set(sc, sy, sc);
      m.compose(v, q, s);
      const tint = 0.82 + 0.3 * hash2(gx, gz, cx + 991);
      const id = `u${cx}_${cz}_${gx}_${gz}`;
      const c3 = [tint * (0.95 + 0.1 * hA), tint, tint * (0.9 + 0.15 * hB)];
      trees.push({ id, x, y: h - 0.25, z, sp: spc, s: sc, sy, rot, m: m.toArray(new Float32Array(16)), c: c3, r: this.geo[spc][0].radius * sc * 1.05, hp: Math.round(SPECIES[spc].hp * (0.6 + sc * 0.6)), sub });
      imp.push([x, h - 0.25, z, sc, sy, spc, kx, kz, tint, sub]);
      // noix de coco tombées au pied des cocotiers
      if (spc === 4 && hB < 0.6) for (let k = 0; k < 1 + (hC < 0.4 ? 1 : 0); k++) {
        const a = hA * 9 + k * 2.1, rr = 1.2 + hC * 1.6, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        picks.push({ id: `p${cx}_${cz}_${picks.length}`, type: 'coco', x: px, y: w.height(px, pz) - 0.02, z: pz, rot: a, s: 0.9 + 0.2 * hB });
      }
      // amadouvier sur certains bouleaux
      if (spc === 3 && hB < 0.35) {
        const a = hC * Math.PI * 2;
        picks.push({ id: `p${cx}_${cz}_${picks.length}`, type: 'amadou', x: x + Math.cos(a) * 0.2 * sc, y: h + 1.2 + hA, z: z + Math.sin(a) * 0.2 * sc, rot: -a, s: 1 });
      }
    });
    const impArr = new Float32Array(imp.length * STRIDE);
    imp.forEach((t, i) => this.packImp(impArr, i * STRIDE, t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], t[9]));
    // rochers, pierres, silex, branches, orties, baies, champignons
    const rsp = 11, rn = Math.floor(CH / rsp);
    for (let gz = 0; gz < rn; gz++) for (let gx = 0; gx < rn; gx++) {
      const k = cx * 1000 + gx, l = cz * 1000 + gz;
      const a = hash2(k, l, seed + 11), b = hash2(k, l, seed + 12), c = hash2(k, l, seed + 13), d = hash2(k, l, seed + 14);
      const x = x0 + (gx + a) * rsp, z = z0 + (gz + b) * rsp;
      if (!w.inBounds(x, z)) continue;
      const h = w.height(x, z);
      const sl = Math.hypot(w.height(x + 2, z) - h, w.height(x, z + 2) - h) / 2;
      const wl = w.waterLevel(x, z), dr = w.distRiver(x, z);
      const f = w.forest(x, z, h, sl);
      const alp = smooth(1700, 2300, h);
      // champs de blocs : moraines et éboulis (bruit lent), rives des lacs et torrents, sous-bois moussus
      const field = smooth(0.3, 0.62, w.sx.n2(x / 240 + 31.7, z / 240 - 12.3) * 0.75 + w.sx.n2(x / 70, z / 70) * 0.25);
      const shore = wl > -1e5 && h - wl < 3.5 && h - wl > -0.6 && !w.isSea(x, z) ? 0.35 : 0;
      const rp = 0.09 + 0.4 * smooth(0.45, 1.0, sl) + 0.25 * alp + (dr < 40 ? 0.3 : 0) + f * 0.12 + field * 0.45 + shore;
      const addRock = (rx, rz, sc, ra, rb, rd, rg) => {
        if (rocks.length >= 90) return;
        const rh = w.height(rx, rz);
        this._e.set((ra - 0.5) * 0.5, rd * 20, (rb - 0.5) * 0.4); q.setFromEuler(this._e);
        v.set(rx, rh - sc * 0.18, rz); s.set(sc, sc * (0.85 + 0.3 * rb), sc); m.compose(v, q, s);
        rocks.push({ id: `r${cx}_${cz}_${rocks.length}`, x: rx, y: rh, z: rz, r: sc * 0.95, s: sc, g: rg, m: m.toArray(new Float32Array(16)) });
      };
      if (c < rp) {
        const big = d < 0.06 + field * 0.08 ? 2.2 + d * 30 : 0.4 + Math.pow(d, 2) * 2.6 + field * 0.6;
        const sc = big * (0.8 + 0.4 * a);
        addRock(x, z, sc, a, b, d, (c * 31 | 0) % 3);
        // un gros bloc ne tombe jamais seul : éclats et blocs satellites à son pied
        if (sc > 1.1) {
          const nS = 2 + Math.floor(hash2(k, l, seed + 21) * 4);
          for (let j = 0; j < nS; j++) {
            const ja = j * 2.39 + a * 6.28, jr = sc * (0.95 + 0.7 * hash2(k + j, l, seed + 22));
            const ss = sc * (0.18 + 0.32 * hash2(k, l + j, seed + 23));
            addRock(x + Math.cos(ja) * jr, z + Math.sin(ja) * jr, ss, hash2(j, k, seed + 24), hash2(j, l, seed + 25), hash2(k, j, seed + 26), (j + (c * 31 | 0)) % 3);
          }
        }
      }
      const above = h - wl;
      const pk = (type, px, pz, py) => picks.push({ id: `p${cx}_${cz}_${picks.length}`, type, x: px, y: py, z: pz, rot: a * 6.28 + picks.length * 1.7, s: (0.8 + d * 0.5) * (type === 'pierre' ? 1.25 + 0.4 * hash2(picks.length, k, l) : 1) });
      const ox = x + (c - 0.5) * 6, oz = z + (d - 0.5) * 6, oh = w.height(ox, oz);
      if (above > 0.3) {
        if (f > 0.3 && d < 0.45) pk('branche', ox, oz, oh + 0.02);
        if (f > 0.25 && d > 0.55 && d < 0.7) { const ox2 = x - (c - 0.5) * 5, oz2 = z + (a - 0.5) * 5; pk('branche', ox2, oz2, w.height(ox2, oz2) + 0.02); }
        if ((dr < 30 || sl > 0.5) && a < 0.45) pk('pierre', ox, oz, oh + 0.03);
        // pierres éparses partout (prairie, lisière, sous-bois), plus nombreuses dans les champs de blocs
        else if (d > 0.55 - field * 0.3 && f < 0.92) pk('pierre', x + (a - 0.5) * 4, z - (c - 0.5) * 4, w.height(x + (a - 0.5) * 4, z - (c - 0.5) * 4) + 0.03);
        if (b < 0.32 + field * 0.3 && sl < 0.8) { const px = x - (b - 0.5) * 7, pz = z + (d - 0.5) * 7; pk('pierre', px, pz, w.height(px, pz) + 0.03); }
        if (dr < 26 && a > 0.88) pk('silex', ox + 1, oz, w.height(ox + 1, oz) + 0.03);
        if (sl > 0.6 && b > 0.93) pk('silex', ox, oz, oh + 0.03);
        if (f < 0.35 && h < 1700 && sl < 0.6 && b < 0.2) pk('fibres', x, z, h - 0.05);
        if (f > 0.12 && f < 0.75 && h < 1500 && sl < 0.6 && b > 0.86) pk('baies', x - 2, z + 1, w.height(x - 2, z + 1) - 0.05);
        if (f > 0.5 && c > 0.94) pk('champignon', ox, oz, oh - 0.01);
        // ail des ours : en tapis dans les sous-bois frais, près de l'eau ; morilles en lisière (printemps seulement)
        if (f > 0.42 && h < 1300 && sl < 0.5 && (dr < 160 || above < 6) && a > 0.62 && a < 0.8) {
          const nA = 5 + Math.floor(c * 7);
          for (let j = 0; j < nA; j++) { const ja = j * 2.4 + d * 6, jr = 0.5 + Math.sqrt(j) * 0.75, px = x + Math.cos(ja) * jr, pz = z + Math.sin(ja) * jr; pk('ail', px, pz, w.height(px, pz) - 0.01); }
        }
        if (f > 0.18 && f < 0.6 && h < 1400 && sl < 0.55 && b > 0.5 && b < 0.56) pk('morille', ox - 1, oz + 1, w.height(ox - 1, oz + 1) - 0.005);
        // laisse de mer : coquillages, algues, bois flotté, crabes sur l'estran
        if (z > 7600 && sl < 0.35) {
          const sa = h - SEA;
          if (sa > -0.2 && sa < 1.7 && w.isSea(x + 40, z + 40) + w.isSea(x - 40, z + 40) + w.isSea(x, z + 60) + w.isSea(x, z - 60) + w.isSea(x + 60, z) + w.isSea(x - 60, z) > 0) {
            const trop = w.tropic(x, z);
            if (a < 0.4) pk('coquillage', ox, oz, w.height(ox, oz) - 0.005);
            if (b > 0.78 && sa < 0.9) pk('algues', x + 1.5, z - 1, w.height(x + 1.5, z - 1) - 0.005);
            if (c > 0.82 && sa > 0.35) pk('boisFlotte', x - 1, z + 2, w.height(x - 1, z + 2) + 0.01);
            if (d > 0.9 - 0.12 * trop) pk('crabe', x + 2, z + 1.5, w.height(x + 2, z + 1.5));
          }
        }
        if (dr < 10 && above < 1.4 && sl < 0.4 && c > 0.72) { const cx2 = x + (a - 0.5) * 3, cz2 = z + (b - 0.5) * 3; if (w.waterLevel(cx2, cz2) < w.height(cx2, cz2) - 0.05) pk('argile', cx2, cz2, w.height(cx2, cz2) - 0.02); }
      }
    }
    const ch = { cx, cz, trees, rocks, picks, used: 0, imp: impArr, ver: 0, skip: false };
    this.markCleared(ch);
    return ch;
  }
  // anneau lointain : arbres du sous-ensemble seulement, sans identité ni ressource (on ne fait que les voir)
  genFar(cx, cz) {
    const w = this.world, seed = w.seed, out = [];
    this.treeCells(cx, cz, true, (x, z, h, gx, gz, kx, kz) => {
      if (this.clearAt && this.clearAt(x, z, 2)) return;
      const id = `u${cx}_${cz}_${gx}_${gz}`;
      if (this.removed.has(id) || this.dyn.has(id)) return;
      const spc = w.species(x, z, h, hash2(kx, kz, seed + 3));
      const [sc, sy] = this.treeShape(gx, gz, cx, cz, h, false);
      out.push(x, h - 0.25, z, sc, sy, spc, kx, kz, 0.82 + 0.3 * hash2(gx, gz, cx + 991));
    });
    const n = out.length / 9, arr = new Float32Array(n * STRIDE);
    // arbres du second palier (un sur huit) en tête : au-delà de farR2, on n'en copie que le début
    let a = 0, b = n - 1;
    for (let i = 0; i < n; i++) {
      const o = i * 9, lv2 = hash2(out[o + 6], out[o + 7], seed + 6) < 0.5;
      this.packImp(arr, (lv2 ? a++ : b--) * STRIDE, out[o], out[o + 1], out[o + 2], out[o + 3], out[o + 4], out[o + 5], out[o + 6], out[o + 7], out[o + 8], true);
    }
    return { cx, cz, imp: arr, n, n2: a, used: 0 };
  }

  chunkKey(cx, cz) { return cx * 100000 + cz; }
  // terrains défrichés (établissements, routes) : arbres, rochers et cueillettes y disparaissent sans souche
  markCleared(c) {
    const f = this.clearAt; if (!f) return;
    let any = false;
    for (const t of c.trees) { t.cl = f(t.x, t.z, t.r + 1.5); if (t.cl) any = true; }
    c.anyCl = any; c.ver = 0;
    for (const r of c.rocks) r.cl = f(r.x, r.z, r.r);
    for (const p of c.picks) p.cl = f(p.x, p.z, 0.5);
  }
  reclear(x, z, r) {
    for (const c of this.nearChunks(x, z, r + 4)) this.markCleared(c);
    // l'anneau lointain sera refait autour du terrain défriché
    const c0x = Math.floor((x - r - 4) / CH), c1x = Math.floor((x + r + 4) / CH), c0z = Math.floor((z - r - 4) / CH), c1z = Math.floor((z + r + 4) / CH);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) if (this.far && this.far.delete(this.chunkKey(cx, cz))) this.farDirty = true;
    this.dirty = true;
  }
  farInval(id) {
    const m = /^u(-?\d+)_(-?\d+)_/.exec(id);
    if (m && this.far && this.far.delete(this.chunkKey(+m[1], +m[2]))) this.farDirty = true;
  }
  // un carré contient-il un arbre à ne pas copier tel quel (défriché, abattu, en chute) ?
  chunkSkip(c) {
    if (!this.removed.size && !this.dyn.size) return !!c.anyCl;
    if (c.ver === this.ver) return c.skip;
    let sk = !!c.anyCl;
    if (!sk) for (const t of c.trees) if (this.removed.has(t.id) || this.dyn.has(t.id)) { sk = true; break; }
    c.ver = this.ver; c.skip = sk; return sk;
  }
  chunkAt(x, z) { return this.chunks.get(this.chunkKey(Math.floor(x / CH), Math.floor(z / CH))); }
  ensureChunk(cx, cz) {
    const k = this.chunkKey(cx, cz);
    let c = this.chunks.get(k);
    if (!c) { c = this.gen(cx, cz); this.chunks.set(k, c); this.dirty = true; }
    return c;
  }
  // chunks nécessaires, triés par distance ; génère au plus `budget` carrés complets par image,
  // et l'anneau lointain dans un budget de temps (farMs)
  update(cam, dt, budget = 2, farMs) {
    const R = this.q.treeR, rc = Math.ceil(R / CH);
    VEG_UNI.uTreeR.value = R;
    const ccx = Math.floor(cam.x / CH), ccz = Math.floor(cam.z / CH);
    const need = [];
    for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      const ddx = Math.max(cx * CH - cam.x, 0, cam.x - (cx + 1) * CH), ddz = Math.max(cz * CH - cam.z, 0, cam.z - (cz + 1) * CH);
      const d = Math.hypot(ddx, ddz);
      if (d < R) need.push([d, cx, cz]);
    }
    need.sort((a, b) => a[0] - b[0]);
    let built = 0;
    const now = performance.now();
    for (const [, cx, cz] of need) {
      const k = this.chunkKey(cx, cz);
      let c = this.chunks.get(k);
      if (!c) { if (built >= budget) continue; c = this.gen(cx, cz); this.chunks.set(k, c); built++; this.dirty = true; }
      c.used = now;
    }
    if (this.chunks.size > need.length + 60) for (const [k, c] of this.chunks) if (now - c.used > 15000) this.chunks.delete(k);
    this.active = need;
    this.updateFar(cam, farMs === undefined ? 1.2 * (this.q.vegBudget || 1) : farMs);
    const moved = this.lastBuild.distanceToSquared(cam) > 144 || (this.viewCos > -1 && this.viewDir.dot(this.lastDir) < 0.96);
    const doFar = (this.farDirty && now - this.lastFarT > 350) || this.lastFarBuild.distanceToSquared(cam) > 1600;
    if (this.dirty || moved || doFar) this.rebuild(cam, doFar || this.dirty);
    this.imp.sync();
    this.updateGrass(cam);
    this.animate(dt, cam);
    return built;
  }
  // anneau lointain (au-delà des forêts complètes) : liste des carrés à jour tous les 16 m, génération au plus proche d'abord
  updateFar(cam, ms) {
    const R = this.q.treeR, FR = this.q.farR || 0;
    if (FR <= R) { this.farNeed = []; return; }
    if (this.lastFarNeed.distanceToSquared(cam) > 256) {
      this.lastFarNeed.copy(cam);
      const rc = Math.ceil(FR / CH), ccx = Math.floor(cam.x / CH), ccz = Math.floor(cam.z / CH), need = [];
      for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        const ddx = Math.max(cx * CH - cam.x, 0, cam.x - (cx + 1) * CH), ddz = Math.max(cz * CH - cam.z, 0, cam.z - (cz + 1) * CH);
        const d = Math.hypot(ddx, ddz);
        if (d >= R && d < FR && this.world.inBounds((cx + 0.5) * CH, (cz + 0.5) * CH) || (d >= R && d < FR && Math.abs((cx + 0.5) * CH) < 10100 && Math.abs((cz + 0.5) * CH) < 10100)) need.push([d, cx, cz]);
      }
      need.sort((a, b) => a[0] - b[0]);
      this.farNeed = need; this.farDirty = true;
      const now = performance.now();
      for (const [, cx, cz] of need) { const c = this.far.get(this.chunkKey(cx, cz)); if (c) c.used = now; }
      if (this.far.size > need.length + 300) for (const [k, c] of this.far) if (now - c.used > 20000) this.far.delete(k);
    }
    const t0 = performance.now();
    for (const [, cx, cz] of this.farNeed) {
      const k = this.chunkKey(cx, cz);
      if (this.far.has(k)) continue;
      if (performance.now() - t0 > ms) break;
      const c = this.genFar(cx, cz); c.used = t0;
      this.far.set(k, c); this.farDirty = true;
    }
  }

  rebuild(cam, doFar = true) {
    this.dirty = false; this.lastBuild.copy(cam); this.lastDir.copy(this.viewDir);
    const vd = this.viewDir, vc = this.viewCos;
    const inView = (x, z, d) => d < 60 || vc <= -1 || ((x - cam.x) * vd.x + (z - cam.z) * vd.y) >= vc * d;
    // carré entier dans le cône de vue élargi (rayon du carré compris)
    const vAng = vc <= -1 ? 9 : Math.acos(Math.max(-1, Math.min(1, vc)));
    const chunkInView = (cx, cz, d) => {
      if (vc <= -1 || d < 130) return true;
      const x = (cx + 0.5) * CH - cam.x, z = (cz + 0.5) * CH - cam.z;
      const a = Math.acos(Math.max(-1, Math.min(1, (x * vd.x + z * vd.y) / d)));
      return a - Math.asin(Math.min(1, 92 / d)) <= vAng;
    };
    const cnt = Array.from({ length: NS }, () => [0, 0]);
    const q = this.q, L0 = q.lod0R, IR = q.impR || 240, R = q.treeR, FR = q.farR || R, FR2 = Math.max(R + 300, FR * 0.68);
    const BAND = 16, I0 = IR - BAND, I1 = IR + BAND;
    // proche : jusqu'au bout de la passe proche (+ marge) ; lointain : dès la fin de la passe proche (− marge)
    const NCUT = NEAR_FAR + 60, FCUT = FAR_NEAR - 60;
    VEG_UNI.uImpFade.value.set(I0, I1);
    const IU = this.imp.uni;
    IU.uImpR.value.set(I0, I1, R * 0.8, R * 0.97);
    IU.uImpFar.value.set(FR * 0.86, FR, FR2 * 0.85, FR2);
    const IMP = this.imp, TN = IMP.near, TF = IMP.far;
    TN.n = 0; if (doFar) { TF.n = 0; this.farDirty = false; this.lastFarT = performance.now(); this.lastFarBuild.copy(cam); }
    let rc = [0, 0, 0, 0, 0, 0], sc = 0;
    const pc = {}; for (const t of PICK_TYPES) pc[t] = 0;
    let bc = 0;
    const cam2 = (x, z) => Math.hypot(x - cam.x, z - cam.z);
    const tmpC = new THREE.Color();
    const span = (cx, cz) => {
      const ddx = Math.max(cx * CH - cam.x, 0, cam.x - (cx + 1) * CH), ddz = Math.max(cz * CH - cam.z, 0, cam.z - (cz + 1) * CH);
      const fx = Math.max(Math.abs(cx * CH - cam.x), Math.abs((cx + 1) * CH - cam.x)), fz = Math.max(Math.abs(cz * CH - cam.z), Math.abs((cz + 1) * CH - cam.z));
      return [Math.hypot(ddx, ddz), Math.hypot(fx, fz)];
    };
    for (const [, cx, cz] of this.active || []) {
      const c = this.chunks.get(this.chunkKey(cx, cz));
      if (!c) continue;
      const [dmin, dmax] = span(cx, cz);
      const dch = Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z);
      const nT = c.trees.length;
      if (dmin >= I1 && !this.chunkSkip(c)) {
        // tout le carré est en imposteurs : copie en bloc
        if (dmin < NCUT && chunkInView(cx, cz, dch)) IMP.push(TN, c.imp, nT);
        if (doFar && dmax > FCUT) IMP.push(TF, c.imp, nT);
      } else for (let i = 0; i < nT; i++) {
        const t = c.trees[i];
        if (t.cl) continue;
        if (this.removed.has(t.id)) {
          if (sc < 600 && cam2(t.x, t.z) < 300) {
            this._m.fromArray(t.m); this._m.decompose(this._v, this._q, this._s);
            this._s.set(t.s * this.geo[t.sp][0].radius, 1, t.s * this.geo[t.sp][0].radius);
            this._m.compose(this._v, this._q, this._s);
            this.stumpInst.setMatrixAt(sc++, this._m);
          }
          continue;
        }
        if (this.dyn.has(t.id)) continue;
        const d = cam2(t.x, t.z);
        if (d >= I0) {
          if (d < NCUT && inView(t.x, t.z, d)) IMP.pushOne(TN, c.imp, i);
          if (doFar && d > FCUT) IMP.pushOne(TF, c.imp, i);
          if (d >= I1) continue;
        }
        const b = d < L0 ? 0 : 1;
        if (b > 0 && !inView(t.x, t.z, d)) continue;
        const k = cnt[t.sp][b];
        const I = this.inst[t.sp][b];
        if (k >= I.tm.userData.cap) continue;
        I.tm.instanceMatrix.array.set(t.m, k * 16); I.lm.instanceMatrix.array.set(t.m, k * 16);
        tmpC.setRGB(t.c[0], t.c[1], t.c[2]);
        I.lm.setColorAt(k, tmpC); I.tm.setColorAt(k, tmpC.setRGB(0.85 + t.c[0] * 0.15, 0.85 + t.c[1] * 0.15, 0.85 + t.c[2] * 0.15));
        cnt[t.sp][b] = k + 1;
      }
      const l0 = Math.min(130, this.q.lod0R || 130), near = dch < l0 * 2.5, lodR = dch < l0 ? 0 : 3;   // rochers : géométrie fine au plus près, petits blocs omis au loin
      if (near) for (const r of c.rocks) {
        if (r.cl) continue;
        if (lodR && r.s < 0.7 && dch > l0 * 1.4) continue;
        const g = r.g + lodR; if (rc[g] >= 2500) continue;
        if (lodR && !inView(r.m[12], r.m[14], cam2(r.m[12], r.m[14]))) continue;
        this.rockInst[g].instanceMatrix.array.set(r.m, rc[g] * 16); rc[g]++;
      } else for (const r of c.rocks) {
        if (r.s < 2 || r.cl) continue;
        const g = r.g + 3; if (rc[g] >= 2500) continue;
        if (!inView(r.m[12], r.m[14], cam2(r.m[12], r.m[14]))) continue;
        this.rockInst[g].instanceMatrix.array.set(r.m, rc[g] * 16); rc[g]++;
      }
      if (dch < 260) for (const p of c.picks) {
        if (p.cl || cam2(p.x, p.z) > 110) continue;
        const tk = this.taken.get(p.id);
        const isBush = p.type === 'baies';
        if (tk !== undefined && !isBush && this.gameTime - tk < 3 * 86400 / (this.regrow || 1)) continue;
        if (SPRING.has(p.type) && !this.springOn()) continue;
        if (this.holeAt && this.holeAt(p.x, p.y, p.z)) continue;   // creusé dessous : parti avec la terre
        if (pc[p.type] >= this.pickInst[p.type].instanceMatrix.count) continue;
        this._e.set(0, p.rot, 0); this._q.setFromEuler(this._e);
        this._v.set(p.x, p.y, p.z); this._s.setScalar(p.s);
        this._m.compose(this._v, this._q, this._s);
        this.pickInst[p.type].setMatrixAt(pc[p.type]++, this._m);
        if (isBush && this.berriesOn(p) && bc < 700) this.berryInst.setMatrixAt(bc++, this._m);
      }
    }
    // anneau lointain : un arbre sur quatre, copié en bloc (la passe proche reçoit ce qui est en deçà de sa portée)
    if (FR > R) for (const [, cx, cz] of this.farNeed) {
      const c = this.far.get(this.chunkKey(cx, cz));
      if (!c || !c.n) continue;
      const [dmin, dmax] = span(cx, cz);
      const nn = dmin > FR2 ? c.n2 : c.n;
      if (dmin < NCUT && chunkInView(cx, cz, Math.hypot((cx + 0.5) * CH - cam.x, (cz + 0.5) * CH - cam.z))) IMP.push(TN, c.imp, nn);
      if (doFar && dmax > FCUT) IMP.push(TF, c.imp, nn);
    }
    IMP.flush(TN); if (doFar) IMP.flush(TF);
    for (let s = 0; s < NS; s++) for (let b = 0; b < 2; b++) {
      const I = this.inst[s][b];
      for (const m of [I.tm, I.lm]) upload(m, cnt[s][b]);
    }
    this.rockInst.forEach((m, i) => upload(m, rc[i]));
    this.stumpInst.count = sc; this.stumpInst.instanceMatrix.needsUpdate = true;
    for (const t of PICK_TYPES) { this.pickInst[t].count = pc[t]; this.pickInst[t].instanceMatrix.needsUpdate = true; }
    this.berryInst.count = bc; this.berryInst.instanceMatrix.needsUpdate = true;
    const mesh = cnt.flat().reduce((a, b) => a + b, 0);
    this.stats = { trees: mesh + TN.n + (doFar ? TF.n : (this.stats ? this.stats.far : 0)), mesh, near: TN.n, far: doFar ? TF.n : (this.stats ? this.stats.far : 0), rocks: rc.reduce((a, b) => a + b, 0) };
  }
  // printemps et tout début d'été (l'ail des ours fane en juin, les morilles disparaissent)
  springOn() { const yp = ((this.gameTime / 86400) % 48) / 48; return yp < 0.29; }
  berriesOn(p) {
    const yp = ((this.gameTime / 86400) % 48) / 48;
    if (yp < 0.3 || yp > 0.7) return false;
    const tk = this.taken.get(p.id);
    return tk === undefined || this.gameTime - tk > 3 * 86400 / (this.regrow || 1);
  }

  // ------------------------------------------------------------------ herbe et fougères (cellules de 4 m autour du joueur)
  cellGrass(ix, iz) {
    const w = this.world, out = { g: [[], [], []], f: [] }, seed = w.seed;
    const CS = 4;
    const x0 = ix * CS, z0 = iz * CS;
    const hc = w.height(x0 + 2, z0 + 2);
    const sl = Math.hypot(w.height(x0 + 4, z0 + 2) - hc, w.height(x0 + 2, z0 + 4) - hc) / 2;
    const f = w.forest(x0 + 2, z0 + 2, hc, sl);
    const wl = w.waterLevel(x0 + 2, z0 + 2);
    if (hc < wl + 0.25 || sl > 1.1) return out;
    const rock = smooth(0.6, 0.95, sl) + smooth(2100, 2500, hc);
    let dens = clamp((1 - f * 0.85) * (1 - rock) * this.q.grassDens, 0, 1.2);
    // même carte que le sol : pas d'herbe sur les grèves, le gravier, les dalles ; sur les plages, quelques oyats
    const S = this._sf || (this._sf = new Float32Array(6));
    w.surface(x0 + 2, z0 + 2, hc, sl, S);
    dens *= smooth(0.42, 0.88, S[4]);
    if (z0 > 7500) { const sand = S[5] >= 2 ? 1 : S[5]; dens *= 1 - smooth(0.25, 0.9, sand) * 0.96; }
    const n = Math.round(dens * 56);   // jusqu'à ~3,5 touffes par m² en prairie : un tapis continu
    const m = this._m, q = this._q, v = this._v, s = this._s;
    for (let i = 0; i < n; i++) {
      const a = hash2(ix * 31 + i, iz, seed + 21), b = hash2(ix, iz * 31 + i, seed + 22), c = hash2(ix + i, iz - i, seed + 23);
      const x = x0 + a * CS, z = z0 + b * CS, y = w.height(x, z);
      if (y < wl + 0.2) continue;
      this._e.set(0, c * 6.28, 0); q.setFromEuler(this._e);
      const sc = 0.7 + c * 0.75 + (f > 0.4 ? -0.2 : 0.15);
      v.set(x, y - 0.03, z); s.set(sc, sc * (0.8 + a * 0.5), sc); m.compose(v, q, s);
      const kind = c < 0.07 && hc < 1600 ? 2 : (c < 0.55 ? 0 : 1);
      out.g[kind].push(m.toArray(new Float32Array(16)));
    }
    if (f > 0.35 && hc < 1800) {
      const nf = Math.round(f * 2.2);
      for (let i = 0; i < nf; i++) {
        const a = hash2(ix * 17 + i, iz, seed + 31), b = hash2(ix, iz * 17 + i, seed + 32);
        const x = x0 + a * CS, z = z0 + b * CS, y = w.height(x, z);
        this._e.set(0, a * 9, 0); q.setFromEuler(this._e);
        const sc = 0.7 + b * 0.8; v.set(x, y - 0.05, z); s.set(sc, sc, sc); m.compose(v, q, s);
        out.f.push(m.toArray(new Float32Array(16)));
      }
    }
    return out;
  }
  updateGrass(cam) {
    if (this.lastGrass.distanceToSquared(cam) < 9) return;
    this.lastGrass.copy(cam);
    const R = this.q.grassR, CS = 4, rc = Math.ceil(R / CS);
    VEG_UNI.uGrassR.value = R; VEG_UNI.uFernR.value = R * 1.2;
    const cix = Math.floor(cam.x / CS), ciz = Math.floor(cam.z / CS);
    const counts = [0, 0, 0]; let fc = 0;
    const cap = this.q.grassCap;
    let made = 0;
    for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
      if (dx * dx + dz * dz > rc * rc) continue;
      const k = (cix + dx) * 100003 + (ciz + dz);
      let cell = this.grassCells.get(k);
      if (!cell) { cell = this.cellGrass(cix + dx, ciz + dz); this.grassCells.set(k, cell); made++; }
      cell.u = 1;
      for (let g = 0; g < 3; g++) for (const mm of cell.g[g]) { if (counts[g] < cap) this.grass[g].instanceMatrix.array.set(mm, counts[g]++ * 16); }
      for (const mm of cell.f) if (fc < 2500) this.fernInst.instanceMatrix.array.set(mm, fc++ * 16);
    }
    this.grass.forEach((m, i) => upload(m, counts[i]));
    upload(this.fernInst, fc);
    if (this.grassCells.size > 3500) this.grassCells.clear();
  }

  // ------------------------------------------------------------------ saisons
  setSeason(yp) {
    const sp = smooth(0.0, 0.06, yp) * (1 - smooth(0.12, 0.25, yp));
    const aut = smooth(0.5, 0.64, yp) * (1 - smooth(0.78, 0.82, yp));
    const leaf = yp < 0.75 ? lerp(0.35, 1, smooth(0.0, 0.08, yp)) * (1 - 0.95 * smooth(0.64, 0.75, yp)) : lerp(0.05, 0.35, smooth(0.95, 1.0, yp));
    for (const i of [1, 3]) { this.SU[i].uLeafAmt.value = leaf; this.SU[i].uAutumn.value = aut; this.SU[i].uSpring.value = sp; }
    const larchLeaf = yp < 0.76 ? 1 - 0.95 * smooth(0.68, 0.76, yp) : lerp(0.05, 1, smooth(0.94, 1.0, yp));
    this.SU[2].uLeafAmt.value = Math.max(0.05, larchLeaf); this.SU[2].uAutumn.value = smooth(0.55, 0.68, yp); this.SU[2].uSpring.value = sp;
    this.SU[0].uSpring.value = sp * 0.3;
    VEG_UNI.uFlower.value = smooth(0.02, 0.1, yp) * (1 - smooth(0.45, 0.55, yp));
    this.leafAmt = leaf; this.autumn = aut;
  }

  // ------------------------------------------------------------------ requêtes
  nearChunks(x, z, r) {
    const out = [];
    for (let cz = Math.floor((z - r) / CH); cz <= Math.floor((z + r) / CH); cz++)
      for (let cx = Math.floor((x - r) / CH); cx <= Math.floor((x + r) / CH); cx++) {
        const c = this.chunks.get(this.chunkKey(cx, cz)); if (c) out.push(c);
      }
    return out;
  }
  // arbres debout autour d'un point (pour saper un pied en creusant)
  treesNear(x, z, r) {
    const out = [];
    for (const c of this.nearChunks(x, z, r + 2)) for (const t of c.trees) {
      if (t.cl || this.removed.has(t.id)) continue;
      if (Math.hypot(t.x - x, t.z - z) < r + t.r) out.push(t);
    }
    return out;
  }
  // Repousse le joueur hors des troncs et des rochers
  collide(p, rad) {
    for (const c of this.nearChunks(p.x, p.z, 8)) {
      for (const t of c.trees) {
        if (t.cl || this.removed.has(t.id)) continue;
        const dx = p.x - t.x, dz = p.z - t.z, rr = t.r + rad;
        if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        const d = Math.hypot(dx, dz);
        if (d < rr && d > 1e-4 && p.y < t.y + 30 && p.y > t.y - 1.7) { p.x = t.x + dx / d * rr; p.z = t.z + dz / d * rr; }   // sous terre (galerie), on passe sous les racines
      }
      for (const r of c.rocks) {
        if (r.cl) continue;
        const dx = p.x - r.x, dz = p.z - r.z, rr = r.r * 0.85 + rad;
        if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        const top = r.y + r.s * 0.45;
        if (p.y > top - 0.35 || p.y < r.y - r.s * 0.6 - 1.7) continue; // on peut monter dessus ; une galerie passe dessous
        const d = Math.hypot(dx, dz);
        if (d < rr && d > 1e-4) { p.x = r.x + dx / d * rr; p.z = r.z + dz / d * rr; }
      }
    }
    for (const [, D] of this.dyn) if (D.state === 'down' && D.logPts) {
      // tronc couché : capsule
      const a = D.logPts[0], b = D.logPts[1];
      const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz;
      let t = ((p.x - a.x) * abx + (p.z - a.z) * abz) / L2; t = clamp(t, 0, 1);
      const qx = a.x + abx * t, qz = a.z + abz * t, qy = lerp(a.y, b.y, t);
      const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz), rr = D.r + rad;
      if (d < rr && p.y < qy + D.r * 0.9 && d > 1e-4) { p.x = qx + dx / d * rr; p.z = qz + dz / d * rr; }
    }
  }
  // Hauteur d'appui supplémentaire (dessus des rochers)
  supportAt(x, z, y) {
    let best = -Infinity;
    for (const c of this.nearChunks(x, z, 6)) for (const r of c.rocks) {
      if (r.cl) continue;
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < r.r * 0.7) {
        const top = r.y - r.s * 0.18 + r.s * 0.62 * Math.sqrt(Math.max(0, 1 - (d / (r.r * 0.8)) ** 2));
        if (top < y + 0.6 && top > best) best = top;
      }
    }
    return best;
  }
  // Cible regardée : arbre, ressource, tronc couché
  target(eye, dir, reach = 2.8) {
    let best = null, bd = reach;
    const ray = (px, py, pz, rad) => {
      const ox = px - eye.x, oy = py - eye.y, oz = pz - eye.z;
      const t = ox * dir.x + oy * dir.y + oz * dir.z;
      if (t < 0 || t > reach + rad) return Infinity;
      const cx = eye.x + dir.x * t - px, cy = eye.y + dir.y * t - py, cz = eye.z + dir.z * t - pz;
      return Math.hypot(cx, cy, cz) < rad ? t : Infinity;
    };
    for (const c of this.nearChunks(eye.x, eye.z, reach + 2)) {
      for (const t of c.trees) {
        if (t.cl || this.removed.has(t.id)) continue;
        const D = this.dyn.get(t.id); if (D && D.state !== 'standing') continue;
        // distance horizontale rayon/axe du tronc
        const ox = t.x - eye.x, oz = t.z - eye.z;
        const hl = Math.hypot(dir.x, dir.z) || 1e-6;
        const tt = (ox * dir.x + oz * dir.z) / (hl * hl);
        if (tt < 0) continue;
        const px = eye.x + dir.x * tt - t.x, pz = eye.z + dir.z * tt - t.z;
        const dist = Math.hypot(px, pz), hy = eye.y + dir.y * tt;
        const d3 = Math.hypot(dir.x * tt, dir.y * tt, dir.z * tt) - t.r;
        if (dist < t.r + 0.35 && hy > t.y && hy < t.y + 4 && d3 < bd) { bd = d3; best = { kind: 'tree', t, c }; }
      }
      for (const p of c.picks) {
        if (p.cl) continue;
        const tk = this.taken.get(p.id);
        if (p.type === 'baies') { if (!this.berriesOn(p)) continue; }
        else if (tk !== undefined && this.gameTime - tk < 3 * 86400 / (this.regrow || 1)) continue;
        if (SPRING.has(p.type) && !this.springOn()) continue;
        if (this.holeAt && this.holeAt(p.x, p.y, p.z)) continue;
        const rad = p.type === 'baies' ? 0.9 : p.type === 'fibres' ? 0.55 : 0.4;
        const d = ray(p.x, p.y + (p.type === 'baies' ? 0.5 : p.type === 'fibres' ? 0.4 : 0.05), p.z, rad);
        if (d < bd) { bd = d; best = { kind: 'pick', p }; }
      }
    }
    for (const [, D] of this.dyn) if (D.state === 'down' && D.logPts) {
      const a = D.logPts[0], b = D.logPts[1];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, px = lerp(a.x, b.x, t), py = lerp(a.y, b.y, t) + D.r * 0.5, pz = lerp(a.z, b.z, t);
        const d = ray(px, py, pz, D.r + 0.5);
        if (d < bd) { bd = d; best = { kind: 'log', D, at: { x: px, y: py, z: pz } }; }
      }
    }
    return best;
  }
  // Rocher regardé : rayon contre un ellipsoïde (bloc écrasé, posé un peu enterré)
  rockTarget(eye, dir, reach = 2.7) {
    let best = null, bd = reach;
    for (const c of this.nearChunks(eye.x, eye.z, reach + 6)) for (const r of c.rocks) {
      if (r.cl || r.s < 0.45) continue;
      const rx = r.s * 0.88, ry = r.s * 0.55, cy = r.y - r.s * 0.12;
      const ox = (eye.x - r.x) / rx, oy = (eye.y - cy) / ry, oz = (eye.z - r.z) / rx;
      const dx = dir.x / rx, dy = dir.y / ry, dz = dir.z / rx;
      const A = dx * dx + dy * dy + dz * dz, B = ox * dx + oy * dy + oz * dz, C = ox * ox + oy * oy + oz * oz - 1;
      if (C < 0) continue;
      const D = B * B - A * C; if (D < 0) continue;
      const t = (-B - Math.sqrt(D)) / A;
      if (t > 0 && t < bd) { bd = t; best = { r, t, at: { x: eye.x + dir.x * t, y: eye.y + dir.y * t, z: eye.z + dir.z * t } }; }
    }
    return best;
  }
  // pierres détachées au pied d'un rocher (elles « reviennent » : gel, ruissellement, éboulis)
  rockMax(r) { return Math.min(4, 1 + Math.floor(r.s * 1.5)); }
  rockFree(r) {
    const n = this.rockMax(r), out = [];
    for (let k = 0; k < n; k++) { const tk = this.taken.get(r.id + '_' + k); if (tk === undefined || this.gameTime - tk >= 3 * 86400 / (this.regrow || 1)) out.push(r.id + '_' + k); }
    return out;
  }
  treeById(id) {
    const m = /^u(-?\d+)_(-?\d+)_(\d+)_(\d+)$/.exec(id); if (!m) return null;
    const c = this.ensureChunk(+m[1], +m[2]);
    if (!c.byId) { c.byId = new Map(); for (const t of c.trees) c.byId.set(t.id, t); }
    return c.byId.get(id) || null;
  }
  pickById(id) {
    const m = /^p(-?\d+)_(-?\d+)_(\d+)$/.exec(id); if (!m) return null;
    const c = this.ensureChunk(+m[1], +m[2]); return c.picks[+m[3]];
  }
  take(id, time) { this.taken.set(id, time); this.dirty = true; }

  // ------------------------------------------------------------------ abattage
  makeDyn(t) {
    let D = this.dyn.get(t.id);
    if (D) return D;
    const g = this.geo[t.sp][0];
    const grp = new THREE.Group();
    const tm = new THREE.Mesh(g.trunk, this.barkMat[t.sp]), lm = new THREE.Mesh(g.leaves, this.leafMat[t.sp]);
    tm.castShadow = lm.castShadow = true; tm.receiveShadow = lm.receiveShadow = true;
    grp.add(tm, lm);
    const pivot = new THREE.Group();
    pivot.position.set(t.x, t.y, t.z);
    grp.rotation.y = t.rot; grp.scale.set(t.s, t.sy, t.s);
    pivot.add(grp);
    pivot.traverse(o => o.layers.set(L_NEAR));
    this.scene.add(pivot);
    D = { id: t.id, t, pivot, grp, leaves: lm, state: 'standing', shake: 0, ang: 0, vel: 0, dir: 0, r: g.radius * t.s * 0.85, len: g.height * t.sy, chops: 0, bounce: 0 };
    this.dyn.set(t.id, D); this.dirty = true;
    return D;
  }
  hit(t, fromX, fromZ, power = 1) {
    const D = this.makeDyn(t);
    D.shake = 1;
    const dmg = (this.damage.get(t.id) || 0) + power;
    this.damage.set(t.id, dmg);
    D.dmg = dmg;
    return dmg >= t.hp;
  }
  fell(t, fromX, fromZ, onImpact) {
    const D = this.makeDyn(t);
    D.state = 'falling'; D.ang = 0.015; D.vel = 0.04;
    D.pivot.position.y = t.y + 0.45; D.grp.position.y = -0.45; // pivot au trait d'abattage, au-dessus de la souche
    D.dir = Math.atan2(t.x - fromX, t.z - fromZ) + (hash2(t.x | 0, t.z | 0, 5) - 0.5) * 0.5;
    D.onImpact = onImpact;
    // angle d'arrêt selon la pente dans la direction de chute
    const dx = Math.sin(D.dir), dz = Math.cos(D.dir);
    const L = D.len * 0.6, hEnd = this.world.height(t.x + dx * L, t.z + dz * L);
    D.stopAng = Math.PI / 2 + Math.atan2(t.y + 0.4 - hEnd, L) - 0.04 - (t.sp === 1 ? 0.1 : t.sp === 3 ? 0.05 : 0.02);
    this.removed.add(t.id);
    this.dirty = true;
    return D;
  }
  // Pose un tronc couché (synchronisation ou chargement)
  placeFallen(t, dir, chops = 0) {
    const D = this.makeDyn(t);
    D.dir = dir; D.state = 'down'; D.chops = chops;
    D.pivot.position.y = t.y + 0.45; D.grp.position.y = -0.45;
    const dx = Math.sin(dir), dz = Math.cos(dir), L = D.len * 0.6, hEnd = this.world.height(t.x + dx * L, t.z + dz * L);
    D.ang = Math.PI / 2 + Math.atan2(t.y + 0.4 - hEnd, L) - 0.04;
    this.removed.add(t.id);
    this.applyDyn(D); this.settle(D);
    this.dirty = true;
  }
  applyDyn(D) {
    const ax = new THREE.Vector3(Math.cos(D.dir), 0, -Math.sin(D.dir));
    D.pivot.quaternion.setFromAxisAngle(ax, D.ang);
  }
  settle(D) {
    const dx = Math.sin(D.dir), dz = Math.cos(D.dir), t = D.t;
    const L = D.len * 0.85;
    D.logPts = [{ x: t.x + dx * 0.5, y: t.y + 0.3, z: t.z + dz * 0.5 }, { x: t.x + dx * L, y: this.world.height(t.x + dx * L, t.z + dz * L), z: t.z + dz * L }];
    // le feuillage se tasse au sol
    D.leaves.scale.set(1, 0.75, 1);
  }
  removeDyn(id) {
    const D = this.dyn.get(id); if (!D) return;
    this.scene.remove(D.pivot); this.dyn.delete(id); this.dirty = true;
  }
  animate(dt, cam) {
    for (const [id, D] of this.dyn) {
      if (D.state === 'standing') {
        if (D.shake > 0) {
          D.shake = Math.max(0, D.shake - dt * 1.6);
          const s = D.shake, ph = performance.now() * 0.018;
          D.grp.rotation.x = Math.sin(ph) * 0.012 * s; D.grp.rotation.z = Math.cos(ph * 1.3) * 0.01 * s;
        }
        if (D.shake === 0 && Math.hypot(D.t.x - cam.x, D.t.z - cam.z) > 60) { this.removeDyn(id); }
      } else if (D.state === 'falling') {
        // pendule inversé : la chute accélère, craquement, puis impact et rebond amorti
        const g = 9.81, L = D.len * 0.55;
        const acc = (1.5 * g / L) * Math.sin(Math.max(D.ang, 0.02));
        D.vel += acc * dt; D.ang += D.vel * dt;
        if (D.ang >= D.stopAng) {
          D.ang = D.stopAng;
          if (D.bounce === 0 && D.onImpact) D.onImpact(D, Math.abs(D.vel));
          D.bounce++;
          D.vel = -Math.abs(D.vel) * (D.bounce === 1 ? 0.18 : 0.08);
          if (D.bounce > 2 || Math.abs(D.vel) < 0.05) { D.state = 'down'; this.settle(D); }
        }
        this.applyDyn(D);
      }
    }
  }
}
