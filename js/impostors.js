// WILDERNESS — imposteurs d'arbres. Au démarrage, chaque essence (modèle détaillé) est « photographiée » sous
// 4 hauteurs de vue (0°, 30°, 60°, 90°) et 1 à 2 variantes d'orientation, en couleur et en normales ; les feuillus
// et le mélèze ont aussi leur silhouette d'hiver nue. Au loin, chaque arbre devient un quad tourné vers la caméra
// qui fond les deux vues les plus proches et s'éclaire avec ses normales : des dizaines de milliers d'arbres en
// deux appels de dessin (passe proche et passe lointaine), sans perte de densité ni de relief.
import * as THREE from 'three';
import { U } from './shaders.js';
import { L_FAR, L_NEAR } from './terrain.js';

export const STRIDE = 8;          // x, y, z, s | sy, code, teinte, sous-ensemble
const GRID = 8;                   // atlas 8 x 8 cases
const NEL = 4;                    // hauteurs de vue
const VARIANTS = [2, 2, 2, 2, 1, 1, 1];
const BARE = [false, true, true, true, false, false, false];

// table des cases : base de chaque variante, base de la version nue
function cellTable(ns) {
  const base = [], bare = [];
  let k = 0;
  for (let s = 0; s < ns; s++) { const v = []; for (let i = 0; i < VARIANTS[s]; i++) { v.push(k); k += NEL; } base.push(v); }
  for (let s = 0; s < ns; s++) { if (BARE[s]) { bare.push(k); k += NEL; } else bare.push(-1); }
  if (k > GRID * GRID) throw new Error('atlas des imposteurs trop petit');
  return { base, bare };
}

const BAKE_VS = `
  attribute float aRand;
  varying vec2 vUv; varying vec3 vC; varying vec3 vN; varying float vR;
  void main() {
    vUv = uv; vC = color; vR = aRand; vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const BAKE_FS = `
  uniform sampler2D map; uniform float uHasMap, uLeaf, uMode, uTexW;
  varying vec2 vUv; varying vec3 vC; varying vec3 vN; varying float vR;
  void main() {
    vec4 t = vec4(1.0);
    if (uHasMap > 0.5) t = texture2D(map, vUv);
    if (uLeaf > 0.5 && uHasMap > 0.5) {
      // même règle de couverture que les feuillages au loin : la découpe ne s'érode pas dans les niveaux de mip
      vec2 dx = dFdx(vUv * uTexW), dy = dFdy(vUv * uTexW);
      float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
      if (t.a * (1.0 + mip * 0.22) < 0.42) discard;
    }
    // comme sur les arbres détaillés : les cartes gardent leur normale « de houppier » des deux côtés
    vec3 n = normalize(vN);
    // couleur stockée en racine carrée (8 bits sans bandes dans les ombres), normales en [0,1], alpha des normales :
    // 0 écorce, 0.5..1 feuillage (avec l'aléa de la carte pour la chute des feuilles et l'automne)
    if (uMode < 0.5) gl_FragColor = vec4(sqrt(clamp(t.rgb * vC, 0.0, 1.0)), 1.0);
    else gl_FragColor = vec4(n * 0.5 + 0.5, uLeaf > 0.5 ? 0.5 + 0.5 * vR : 0.0);
  }`;

export class Impostors {
  // species : [{ trunk, leaves, barkMap, leafMap, leafCol:[r,g,b] }] (modèles détaillés), SU : uniformes de saison par essence
  constructor(renderer, scene, species, SU, opts) {
    this.renderer = renderer; this.scene = scene; this.SU = SU; this.ns = species.length;
    this.cell = opts.cell || 256;
    this.T = cellTable(this.ns);
    this.info = species.map(() => new THREE.Vector4());
    this.bake(species);
    this.uni = {
      uImpA: { value: this.rtA.texture }, uImpN: { value: this.rtN.texture }, uImpSize: { value: this.cell * GRID },
      uImpInfo: { value: this.info },
      uCellB: { value: species.map((_, s) => new THREE.Vector4(this.T.base[s][0], this.T.base[s][VARIANTS[s] - 1], this.T.bare[s], 0)) },
      uImpR: { value: new THREE.Vector4(200, 240, 800, 980) },     // fondu d'apparition (proche), fondu du sous-ensemble (lointain)
      uImpFar: { value: new THREE.Vector4(2000, 2300, 1400, 1600) }, // fin de la forêt d'imposteurs ; second palier d'éclaircie
      uSubK: { value: 1.32 },
      uLA: { value: new Float32Array(this.ns).fill(1) }, uImpSun: { value: new THREE.Color(2, 2, 2) }, uImpSky: { value: new THREE.Color(0.6, 0.7, 0.8) }, uImpGnd: { value: new THREE.Color(0.1, 0.1, 0.08) }, uAU: { value: new Float32Array(this.ns) }, uSPR: { value: new Float32Array(this.ns) },
    };
    this.mat = this.material();
    this.near = this.makeMesh(L_NEAR, opts.capNear || 60000);
    this.far = this.makeMesh(L_FAR, opts.capFar || 80000);
  }

  // ------------------------------------------------------------------ prise de vue des essences
  bake(species) {
    const r = this.renderer, C = this.cell, S = C * GRID;
    const mk = (type) => {
      const rt = new THREE.WebGLRenderTarget(S, S, { type, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      rt.texture.colorSpace = THREE.NoColorSpace; rt.texture.generateMipmaps = true;
      return rt;
    };
    this.rtA = mk(THREE.UnsignedByteType); this.rtN = mk(THREE.UnsignedByteType);
    const bakeMat = (map, leaf, mode, side) => new THREE.ShaderMaterial({
      vertexShader: BAKE_VS, fragmentShader: BAKE_FS, vertexColors: true, side,
      uniforms: { map: { value: map || null }, uHasMap: { value: map ? 1 : 0 }, uLeaf: { value: leaf ? 1 : 0 }, uMode: { value: mode }, uTexW: { value: map && map.image ? map.image.width : 1024 } },
    });
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const prev = { rt: r.getRenderTarget(), auto: r.autoClear, cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha() };
    r.autoClear = false;
    const f = new THREE.Vector3(), rr = new THREE.Vector3(), u = new THREE.Vector3(), m = new THREE.Matrix4();
    species.forEach((sp, s) => {
      // sphère englobante autour de l'axe du tronc : la même case convient à toutes les hauteurs de vue
      sp.trunk.computeBoundingBox(); sp.leaves.computeBoundingBox();
      const bb = sp.trunk.boundingBox.clone().union(sp.leaves.boundingBox);
      const cy = (bb.min.y + bb.max.y) / 2;
      let rad = 0;
      for (const g of [sp.trunk, sp.leaves]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) rad = Math.max(rad, Math.hypot(p.getX(i), p.getY(i) - cy, p.getZ(i))); }
      rad *= 1.03;
      this.info[s].set(cy, rad, 0, 0);
      const mats = [0, 1].map(mode => ({ t: bakeMat(sp.barkMap, false, mode, THREE.FrontSide), l: bakeMat(sp.leafMap, true, mode, THREE.DoubleSide) }));
      const tm = new THREE.Mesh(sp.trunk, mats[0].t), lm = new THREE.Mesh(sp.leaves, mats[0].l);
      scene.add(tm, lm);
      const shots = [];
      for (let v = 0; v < VARIANTS[s]; v++) for (let e = 0; e < NEL; e++) shots.push({ cell: this.T.base[s][v] + e, az: v * Math.PI / 2, el: e * Math.PI / 6, bare: false });
      if (BARE[s]) for (let e = 0; e < NEL; e++) shots.push({ cell: this.T.bare[s] + e, az: 0, el: e * Math.PI / 6, bare: true });
      for (const sh of shots) {
        const ce = Math.cos(sh.el), se = Math.sin(sh.el);
        f.set(ce * Math.sin(sh.az), se, ce * Math.cos(sh.az));
        rr.set(Math.cos(sh.az), 0, -Math.sin(sh.az)); u.crossVectors(f, rr);
        m.makeBasis(rr, u, f);
        cam.quaternion.setFromRotationMatrix(m);
        cam.position.set(0, cy, 0).addScaledVector(f, rad * 2.2);
        cam.left = -rad; cam.right = rad; cam.top = rad; cam.bottom = -rad; cam.near = rad * 0.5; cam.far = rad * 4;
        cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        lm.visible = !sh.bare;
        const x = (sh.cell % GRID) * C, y = Math.floor(sh.cell / GRID) * C;
        for (const mode of [0, 1]) {
          const rt = mode ? this.rtN : this.rtA;
          tm.material = mats[mode].t; lm.material = mats[mode].l;
          rt.viewport.set(x, y, C, C); rt.scissor.set(x, y, C, C); rt.scissorTest = true;
          r.setRenderTarget(rt);
          // fond de la teinte du feuillage : les niveaux de mip ne bavent pas en noir autour des silhouettes
          if (mode) r.setClearColor(new THREE.Color(0.5, 0.5, 1.0), 0);
          else { const c = sp.leafCol; r.setClearColor(new THREE.Color(Math.sqrt(c[0]), Math.sqrt(c[1]), Math.sqrt(c[2])), 0); }
          r.clear(true, true, false);
          r.render(scene, cam);
        }
      }
      scene.remove(tm, lm);
      for (const M of mats) { M.t.dispose(); M.l.dispose(); }
    });
    for (const rt of [this.rtA, this.rtN]) { rt.scissorTest = false; rt.viewport.set(0, 0, S, S); rt.scissor.set(0, 0, S, S); }
    r.setRenderTarget(prev.rt); r.autoClear = prev.auto; r.setClearColor(prev.cc, prev.ca);
  }

  // ------------------------------------------------------------------ matériau : Lambert de three (mêmes lumières, ombres de nuages, brume)
  material() {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: true });
    const ns = this.ns, uni = this.uni;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni, { uSnowline: U.uSnowline, uSunDir: U.uSunDir, uSunColor: U.uSunColor });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 iA; attribute vec4 iB;
          uniform vec4 uImpInfo[${ns}]; uniform vec4 uCellB[${ns}]; uniform vec4 uImpR; uniform vec4 uImpFar; uniform float uSubK;
          varying vec4 vUvAB; varying vec4 vUvBare; varying float vElT; varying vec3 vBR; varying vec3 vBU; varying vec3 vBF;
          varying float vFadeIn; varying float vTint; varying float vSp; varying float vSeed; varying float vWY;
          vec2 impCell(float c, vec2 q) { return (vec2(mod(c, ${GRID}.0), floor(c / ${GRID}.0 + 0.001)) + q) / ${GRID}.0; }`)
        .replace('#include <begin_vertex>', `
          float code = iB.y; float spf = floor(code / 4.0 + 0.01); float vm = code - spf * 4.0;
          float variant = floor(vm / 2.0 + 0.01); float mir = vm - variant * 2.0;
          int si = int(spf + 0.5);
          vec4 info = uImpInfo[si]; vec4 cb = uCellB[si];
          float dxz = length(iA.xz - cameraPosition.xz);
          // au-delà du rayon des forêts complètes, seul un arbre sur quatre reste, un peu plus grand ; plus loin un sur huit ;
          // puis fin du massif (le relief de canopée du terrain prend le relais)
          float g = smoothstep(uImpR.z, uImpR.w, dxz), g2 = smoothstep(uImpFar.z, uImpFar.w, dxz);
          float k = mix(1.0, iB.w > 0.5 ? uSubK : 0.0, g) * mix(1.0, iB.w > 1.5 ? 1.22 : 0.0, g2) * (1.0 - smoothstep(uImpFar.x, uImpFar.y, dxz));
          float sxz = iA.w * k, sy = iB.x * k;
          vec3 base = iA.xyz - vec3(0.0, smoothstep(900.0, 2400.0, dxz) * 1.5, 0.0);
          vec3 C = base + vec3(0.0, info.x * sy, 0.0);
          vec3 toC = cameraPosition - C; float dist = max(length(toC), 1.0); vec3 f = toC / dist;
          vec3 r = vec3(f.z, 0.0, -f.x); float rl = length(r); r = rl > 1e-4 ? r / rl : vec3(1.0, 0.0, 0.0);
          vec3 u = cross(f, r);
          // le quad est avancé vers la caméra (et réduit d'autant) : il ne s'enfonce pas dans la pente devant l'arbre
          float push = info.y * sy * 0.45, ps = (dist - push) / dist;
          vec3 transformed = C + f * push + (r * position.x * info.y * sxz + u * position.y * info.y * sy) * ps;
          float e = clamp(asin(clamp(f.y, -1.0, 1.0)) / 0.5235988, 0.0, 2.999);
          float e0 = floor(e); vElT = e - e0;
          vec2 q = position.xy * 0.5 + 0.5; if (mir > 0.5) q.x = 1.0 - q.x;
          float cA = (variant > 0.5 ? cb.y : cb.x) + e0;
          vUvAB = vec4(impCell(cA, q), impCell(cA + 1.0, q));
          vUvBare = cb.z >= 0.0 ? vec4(impCell(cb.z + e0, q), impCell(cb.z + e0 + 1.0, q)) : vUvAB;
          vBR = r * (mir > 0.5 ? -1.0 : 1.0); vBU = u; vBF = f;
          vFadeIn = smoothstep(uImpR.x, uImpR.y, dxz);
          vTint = iB.z; vSp = spf; vSeed = fract(iA.x * 0.1373 + iA.z * 0.3117); vWY = transformed.y;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uImpA, uImpN; uniform float uImpSize; uniform float uLA[${ns}], uAU[${ns}], uSPR[${ns}];
          uniform float uSnowline; uniform vec3 uSunDir, uSunColor; uniform vec3 uImpSun, uImpSky, uImpGnd;
          varying vec4 vUvAB; varying vec4 vUvBare; varying float vElT; varying vec3 vBR; varying vec3 vBU; varying vec3 vBF;
          varying float vFadeIn; varying float vTint; varying float vSp; varying float vSeed; varying float vWY;
          float impLeaf = 0.0; vec3 impN = vec3(0.0, 0.0, 1.0);`)
        .replace('#include <map_fragment>', `
          int si = int(vSp + 0.5);
          vec4 A = mix(texture2D(uImpA, vUvAB.xy), texture2D(uImpA, vUvAB.zw), vElT);
          vec4 Nn = mix(texture2D(uImpN, vUvAB.xy), texture2D(uImpN, vUvAB.zw), vElT);
          float leafAmt = uLA[si];
          // le fond de l'atlas est effacé en (0,0,0,0) (couleur de fond prémultipliée par son alpha nul) : chaque niveau de mip
          // moyenne donc la couleur avec du noir au prorata de la couverture. On divise par la couverture pour la retrouver.
          float ia = 1.0 / max(A.a, 0.02); A.rgb = min(A.rgb * ia, vec3(1.0)); Nn.rgb = min(Nn.rgb * ia, vec3(1.0));
          float lf = Nn.a * ia;   // drapeau feuillage ramené à la couverture
          float isLeaf = step(0.25, lf), rnd = clamp(lf * 2.0 - 1.0, 0.0, 1.0);
          // chute des feuilles : là où la feuille tombe, on voit la ramure nue photographiée en hiver
          if (leafAmt < 0.999 && (isLeaf < 0.5 ? leafAmt < 0.6 : fract(rnd * 3.7 + vSeed) > leafAmt)) {
            vec4 Ab = mix(texture2D(uImpA, vUvBare.xy), texture2D(uImpA, vUvBare.zw), vElT);
            vec4 Nb = mix(texture2D(uImpN, vUvBare.xy), texture2D(uImpN, vUvBare.zw), vElT);
            float ib = 1.0 / max(Ab.a, 0.02); Ab.rgb = min(Ab.rgb * ib, vec3(1.0)); Nb.rgb = min(Nb.rgb * ib, vec3(1.0));
            float keep = isLeaf > 0.5 ? 0.0 : smoothstep(0.35, 0.6, leafAmt);
            A = mix(Ab, A, keep); Nn = mix(Nb, Nn, keep); isLeaf *= keep;
          }
          // couverture : de près, silhouette nette (alpha affûté, érosion des mips compensée) ; de très loin, l'arbre ne fait
          // que quelques pixels et sa couverture moyenne passe par l'alpha-to-coverage (MSAA) : ni carré plein, ni disparition
          vec2 dU = dFdx(vUvAB.xy * uImpSize), dV = dFdy(vUvAB.xy * uImpSize);
          float mip = max(0.0, 0.5 * log2(max(dot(dU, dU), dot(dV, dV))));
          float ab = A.a * (1.0 + min(mip, 3.0) * 0.2);
          float al = clamp((ab - 0.5) / max(fwidth(ab), 1e-4) + 0.5, 0.0, 1.0);
          al = mix(al, clamp(A.a * 1.3, 0.0, 1.0), smoothstep(3.0, 5.5, mip));
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (al < 0.03 || ign >= vFadeIn) discard;
          // l'atlas garde l'albedo brut des cartes de feuillage ; vu de loin, un houppier diffuse la lumière entre ses feuilles
          // (diffusion multiple) : sa réflectance apparente est plus forte que celle d'une feuille seule
          vec3 col = A.rgb * A.rgb * 1.5;
          impN = normalize(vBR * (Nn.x * 2.0 - 1.0) + vBU * (Nn.y * 2.0 - 1.0) + vBF * (Nn.z * 2.0 - 1.0));
          impLeaf = isLeaf;
          if (isLeaf > 0.5) {
            float lum = dot(col, vec3(0.3, 0.59, 0.11));
            col = mix(col, col * vec3(1.18, 1.3, 0.75), uSPR[si]);
            vec3 aut = mix(vec3(1.0, 0.42, 0.06), vec3(0.98, 0.74, 0.1), fract(rnd * 7.3 + vSeed));
            if (si == 2) aut = vec3(0.95, 0.68, 0.16);
            if (si == 3) aut = mix(vec3(1.0, 0.8, 0.15), vec3(0.9, 0.62, 0.1), fract(rnd * 5.1));
            col = mix(col, aut * lum * 2.7, clamp(uAU[si] * 1.6 - rnd * 0.6, 0.0, 1.0));
            col *= vTint;
          } else col *= 0.85 + 0.15 * vTint;
          float sn = smoothstep(uSnowline - 90.0, uSnowline + 10.0, vWY) * smoothstep(0.25, 0.8, impN.y);
          col = mix(col, vec3(0.9, 0.93, 0.98), sn * 0.85);
          diffuseColor.rgb = col; diffuseColor.a = al;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize((viewMatrix * vec4(impN, 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', `
          {
            // éclairage calculé ici (soleil + ciel + sol, mêmes valeurs que les lumières de la scène, Lambert de three)
            vec3 L = normalize(uSunDir);
            vec3 irr = uImpSun * max(dot(impN, L), 0.0) + mix(uImpGnd, uImpSky, 0.5 + 0.5 * impN.y);
            outgoingLight = diffuseColor.rgb * irr * RECIPROCAL_PI + diffuseColor.rgb * uImpSky * 0.12 * impLeaf;
            vec3 vd = -vBF;
            float tr = pow(max(dot(vd, L), 0.0), 5.0) * smoothstep(-0.05, 0.15, L.y);
            outgoingLight += diffuseColor.rgb * uImpSun * tr * 0.18 * impLeaf;
          }
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'impostor5_' + ns;
    return mat;
  }

  makeMesh(layer, cap) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = new THREE.Mesh(g, this.mat);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.layers.mask = 1 << layer;
    m.matrixAutoUpdate = false; m.visible = false;
    this.scene.add(m);
    return { mesh: m, geo: g, buf, arr: buf.array, cap, n: 0 };
  }

  // ajoute un bloc d'instances déjà empaquetées (STRIDE flottants chacune)
  push(T, src, n) {
    const room = Math.min(n, T.cap - T.n); if (room <= 0) return;
    T.arr.set(room === n ? src.subarray(0, n * STRIDE) : src.subarray(0, room * STRIDE), T.n * STRIDE);
    T.n += room;
  }
  pushOne(T, src, i) {
    if (T.n >= T.cap) return;
    const o = T.n * STRIDE, a = i * STRIDE, A = T.arr;
    for (let k = 0; k < STRIDE; k++) A[o + k] = src[a + k];
    T.n++;
  }
  flush(T) {
    T.geo.instanceCount = T.n; T.mesh.visible = T.n > 0;
    T.buf.clearUpdateRanges(); T.buf.addUpdateRange(0, Math.max(STRIDE, T.n * STRIDE)); T.buf.needsUpdate = true;
  }
  // saisons : mêmes réglages que les arbres détaillés
  sync() {
    const u = this.uni, Lt = this.lights;
    if (Lt) {
      u.uImpSun.value.copy(Lt.sun.color).multiplyScalar(Lt.sun.visible === false ? 0 : Lt.sun.intensity);
      u.uImpSky.value.copy(Lt.hemi.color).multiplyScalar(Lt.hemi.intensity);
      u.uImpGnd.value.copy(Lt.hemi.groundColor).multiplyScalar(Lt.hemi.intensity);
    }
    for (let s = 0; s < this.ns; s++) { u.uLA.value[s] = this.SU[s].uLeafAmt.value; u.uAU.value[s] = this.SU[s].uAutumn.value; u.uSPR.value[s] = this.SU[s].uSpring.value; }
  }
}
