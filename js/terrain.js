// WILDERNESS — terrain en quadtree (niveaux de détail continus jusqu'à 16 km), jupes anti-fissures
import * as THREE from 'three';
import { ORE_GLSL } from './dig.js';
import { EXT } from './world.js';
import { NOISE_GLSL, ROCK_GLSL, BUMP_GLSL, VORONOI_GLSL } from './shaders.js';

export const L_FAR = 1, L_NEAR = 2;
// Partage de profondeur : passe proche [0.12, SPLIT_FAR], passe lointaine [SPLIT_NEAR, 42 km]
export const SPLIT = 1020, NEAR_FAR = 1040, FAR_NEAR = 1000;
// Un objet est dans la passe proche si sa distance radiale min < NEAR_REACH (bords d'écran larges)
export const NEAR_REACH = 1700;
const N = 32;
const MIN_SIZE = 64;

function buildIndex() {
  const idx = [];
  const row = N + 1;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const a = z * row + x, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const base = row * row;
  const edges = [];
  for (let i = 0; i < row; i++) edges.push(i);                       // nord
  for (let i = 0; i < row; i++) edges.push(i * row + N);             // est
  for (let i = 0; i < row; i++) edges.push(N * row + (N - i));       // sud
  for (let i = 0; i < row; i++) edges.push((N - i) * row);           // ouest
  for (let s = 0; s < 4; s++) for (let i = 0; i < N; i++) {
    const k = s * row + i;
    const a = edges[k], b = edges[k + 1], c = base + k, d = base + k + 1;
    idx.push(a, b, c, b, d, c);
  }
  return { idx: new THREE.Uint16BufferAttribute(idx, 1), edges };
}

export class Terrain {
  constructor(world, scene, uniforms) {
    this.world = world; this.scene = scene;
    const { idx, edges } = buildIndex();
    this.index = idx; this.edges = edges;
    this.cache = new Map();
    this.shown = new Set();
    this.K = 2.0;
    this.tmp = new Float32Array(6);
    this.U = uniforms;
    this.mat = this.makeMat(false);
    // galeries creusées : même terrain (raccord invisible), plus strates du sol, ciel visible par sommet, recul de profondeur
    this.caveMat = this.makeMat(true);
  }
  makeMat(cave) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (cave) { mat.defines = { CAVE: '' }; mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 2; }
    const U = this.U;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: U.uTime, uSnowline: U.uSnowline, uPx: U.uPx, uGrassTint: U.uGrassTint, uWet: U.uWet, uCanopy: U.uCanopy, uCamPos: U.uCamPos,
        uSeaLvl: U.uSeaLvl, uSeaTex: U.uSeaTex, uSeaRect: U.uSeaRect, uSunDir: U.uSunDir, uSunColor: U.uSunColor, uHorizon: U.uHorizon, uZenith: U.uZenith, uCloud: U.uCloud, uWind: U.uWind, uHole: U.uHole, uHoleR: U.uHoleR });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aInfo;\nvarying vec4 vInfo;\nvarying vec3 vWP;\nvarying vec3 vWN;\n#ifdef CAVE\nattribute vec3 aCave; varying vec3 vCave;\n#endif')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvInfo = aInfo;\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);\n#ifdef CAVE\nvCave = aCave;\n#endif');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uSnowline; uniform float uPx; uniform vec3 uGrassTint; uniform float uWet; uniform vec3 uCanopy; uniform vec3 uCamPos;\nuniform float uSeaLvl, uCloud, uWind; uniform sampler2D uSeaTex; uniform vec4 uSeaRect; uniform vec3 uSunDir, uSunColor, uHorizon, uZenith;\nvarying vec4 vInfo; varying vec3 vWP; varying vec3 vWN;\nuniform sampler2D uHole; uniform vec4 uHoleR;\n#ifdef CAVE\nvarying vec3 vCave;\n' + ORE_GLSL + '\n#endif\n' + NOISE_GLSL + ROCK_GLSL + VORONOI_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
        #ifndef CAVE
        // colonne creusée : le maillage volumique prend le relais, on perce le terrain en hauteur
        if (uHoleR.w > 0.5) { vec2 huv = (vWP.xz - uHoleR.xy) * uHoleR.z; if (huv.x > 0.0 && huv.y > 0.0 && huv.x < 1.0 && huv.y < 1.0 && texture2D(uHole, huv).r > 0.5) discard; }
        #endif
        float gH = 0.0, gGloss = 0.0;
        {
          vec3 base = diffuseColor.rgb;
          vec2 p = vWP.xz;
          float dist = length(vWP - uCamPos);
          float grassy = vInfo.y, forest = vInfo.x, slope = vInfo.z;
          float nearW = 1.0 - smoothstep(30.0, 130.0, dist);
          // taille d'un pixel au sol (m) : un relief plus fin que ~3 pixels scintille en blocs, on l'efface à temps
          float mpp = dist / uPx;
          #define AAK(f) (1.0 - smoothstep(0.1, 0.3, (f) * mpp))
          float bumpFade = 1.0 - smoothstep(80.0, 260.0, dist);
          float m2 = vnoise(p * 0.11), m3 = vnoise(p * 0.013 + 4.0);
          vec3 col = base * (0.86 + 0.28 * m2) * (0.9 + 0.2 * m3);
          // falaises et dalles : strates visibles de loin, détail triplanaire de près
          float rockA = clamp(1.0 - grassy, 0.0, 1.0) * smoothstep(0.42, 0.75, slope + (m2 - 0.5) * 0.2);
          rockA = max(rockA, smoothstep(2300.0, 2500.0, vWP.y + m2 * 120.0) * (1.0 - smoothstep(0.1, 0.3, grassy)));
          if (rockA > 0.01) {
            float warp = vnoise(p * 0.011) * 60.0 + vnoise(p * 0.043) * 14.0 + vnoise(p * 0.17) * 3.0;
            float st1 = vnoise(vec2((vWP.y + warp) * 0.12, 0.5 + p.x * 0.0011 + p.y * 0.0007));
            float st2 = vnoise(vec2((vWP.y + warp) * 0.61, 3.5 + p.y * 0.0019 - p.x * 0.001));
            float patchy = smoothstep(0.3, 0.7, vnoise(p * 0.02 + 8.0));
            // géologie : massifs de granite chaud, bancs de calcaire clair, schistes bleutés (grandes plaques cohérentes)
            float geo = vnoise(p * 0.0009 + 2.3) * 0.7 + vnoise(p * 0.0045 + 7.7) * 0.3;
            vec3 rkB = mix(vec3(0.26, 0.268, 0.28), vec3(0.43, 0.39, 0.335), smoothstep(0.32, 0.62, geo));
            rkB = mix(rkB, vec3(0.52, 0.5, 0.46), smoothstep(0.7, 0.88, geo));
            vec3 rk = rkB * mix(1.0, (0.8 + 0.3 * st1) * (0.9 + 0.16 * st2), patchy * mix(0.85, 0.35, smoothstep(150.0, 900.0, dist)));
            // traînées de ruissellement, de lichens et couloirs : bruit étiré verticalement, projeté sur les deux plans
            // verticaux du monde (repère fixe, donc aucun tourbillon quand la pente change d'orientation)
            float wxp = abs(vWN.x) / (abs(vWN.x) + abs(vWN.z) + 1e-4);
            vec2 qa = vec2(vWP.z, vWP.y), qb = vec2(vWP.x, vWP.y);
            float streak = mix(vnoise(qb * vec2(0.09, 0.011)) * 0.6 + vnoise(qb * vec2(0.33, 0.04) + 7.0) * 0.4,
                               vnoise(qa * vec2(0.09, 0.011) + 3.0) * 0.6 + vnoise(qa * vec2(0.33, 0.04) + 9.0) * 0.4, wxp);
            float couloir = mix(vnoise(qb * vec2(0.028, 0.0035) + 1.7) * 0.65 + vnoise(qb * vec2(0.07, 0.009) + 5.1) * 0.35,
                                vnoise(qa * vec2(0.028, 0.0035) + 4.2) * 0.65 + vnoise(qa * vec2(0.07, 0.009) + 8.3) * 0.35, wxp);
            rk *= mix(0.8 + 0.4 * streak, 0.72 + 0.56 * couloir, smoothstep(120.0, 700.0, dist));
            rk = mix(rk, rk * vec3(1.1, 1.0, 0.86), smoothstep(0.55, 0.85, vnoise(p * 0.021)) * 0.3);
            float gully = smoothstep(0.58, 0.86, mix(vnoise(qb * vec2(0.03, 0.005) + 3.0), vnoise(qa * vec2(0.03, 0.005) + 6.0), wxp));
            rk *= 1.0 - gully * 0.32;
            // éboulis clairs au pied des parois, là où la pente faiblit
            float scree = (1.0 - smoothstep(0.55, 0.85, slope)) * smoothstep(0.35, 0.6, slope) * (1.0 - grassy);
            rk = mix(rk, vec3(0.42, 0.41, 0.39) * (0.85 + 0.3 * vnoise(p * 0.9)), scree * 0.7);
            if (nearW > 0.0) {
              float rh = 0.0;
              vec3 rd = rockDetail(vWP, normalize(vWN), nearW, 1.0, rh);
              rk = mix(rk, rd * (0.8 + 0.4 * st1), nearW * 0.85);
              gH += rh * nearW * rockA * 1.6;
            }
            gH += (st2 * 0.14 * AAK(0.61) + st1 * 0.22 * AAK(0.12)) * patchy * rockA * bumpFade;
            // relief de loin : couloirs, nervures et ravines sculptent la lumière rasante sur les grandes parois
            float farW = smoothstep(90.0, 380.0, dist);
            gH += (couloir * 6.0 * AAK(0.028) - gully * 5.0 * AAK(0.03) + streak * 1.1 * AAK(0.09) + st1 * 3.0 * patchy * AAK(0.12)) * rockA * farW;
            // vires : bandes d'herbe rase et de lichens accrochées aux strates, sur les replats des parois
            float ledge = smoothstep(0.58, 0.7, st1) * smoothstep(0.42, 0.7, normalize(vWN).y + (st2 - 0.5) * 0.3) * (1.0 - smoothstep(2150.0, 2400.0, vWP.y + m2 * 80.0));
            rk = mix(rk, vec3(0.17, 0.2, 0.085) * uGrassTint * (0.8 + 0.4 * m2), ledge * 0.8);
            // taches sombres d'humidité et vernis du désert sous les surplombs
            rk *= 1.0 - 0.22 * smoothstep(0.6, 0.85, streak) * (1.0 - ledge);
            col = mix(col, rk, rockA);
          }
          // berges et grèves : galets et graviers de rivière
          float sandA = clamp(vInfo.w, 0.0, 1.0) * (1.0 - rockA), coral = clamp(-vInfo.w, 0.0, 1.0);
          float bare = clamp((1.0 - grassy) * (1.0 - rockA), 0.0, 1.0) * (1.0 - sandA) * (1.0 - coral);
          if (bare > 0.02 && nearW > 0.0) {
            // sable et limon, gravier fin, galets moyens, gros galets : tailles et teintes de roches charriées variées
            vec3 sand = vec3(0.43, 0.40, 0.34) * (0.8 + 0.35 * vnoise(p * 3.0)) * (0.88 + 0.24 * vnoise(p * 23.0));
            vec3 g3 = pebble2(p * 11.0 + 3.7, 0.9);
            vec3 base = mix(sand, mix(vec3(0.33, 0.31, 0.28), vec3(0.56, 0.53, 0.48), g3.y) * (0.7 + 0.3 * g3.x), smoothstep(0.0, 0.2, g3.x) * 0.85);
            float big = smoothstep(0.32, 0.62, vnoise(p * 0.55));
            vec3 g2 = pebble2(p * 4.6 + 1.3, 0.35 + 0.4 * big);
            vec3 g1 = pebble2(p * 2.1, 0.12 + 0.5 * big);
            vec3 pb = g1.x > 0.0 ? g1 : g2;
            float t = pb.y;
            vec3 pc = t < 0.42 ? mix(vec3(0.45, 0.44, 0.41), vec3(0.6, 0.58, 0.54), fract(t * 7.0))
                    : t < 0.62 ? vec3(0.56, 0.47, 0.36)
                    : t < 0.78 ? vec3(0.40, 0.42, 0.43)
                    : t < 0.9 ? vec3(0.27, 0.26, 0.25) : vec3(0.74, 0.72, 0.68);
            pc *= (0.86 + 0.24 * vnoise(p * 37.0 + pb.z * 40.0)) * (0.72 + 0.28 * pb.x);
            float on = smoothstep(0.0, 0.14, pb.x);
            vec3 bc = mix(base * (1.0 - 0.18 * smoothstep(0.0, 0.3, g2.x + g1.x) * (1.0 - on)), pc, on);
            col = mix(col, bc, nearW * bare);
            gH += (pb.x * (g1.x > 0.0 ? 0.07 : 0.035) + g3.x * 0.008) * nearW * bare;
          }

          // ----- rivage marin : sable, estran mouillé, ressac, laisse de mer, fonds éclairés par les caustiques, coraux
          float seaM = 0.0;
          if (vWP.z > 7300.0 && vWP.y < uSeaLvl + 4.0) seaM = smoothstep(0.3, 0.7, texture2D(uSeaTex, (p - uSeaRect.xy) * uSeaRect.zw).g);
          float yS = vWP.y - uSeaLvl;                      // hauteur au-dessus de l'eau (marée comprise)
          if (sandA > 0.02 && nearW > 0.0) {
            // haut de plage : rides de vent asymétriques ; sous l'eau : rides de houle serrées parallèles au rivage
            float dryW = smoothstep(0.9, 1.6, vWP.y - 290.0);
            float rw = dot(p, vec2(0.83, 0.56)) * 8.5 + vnoise(p * 0.6) * 5.0 + vnoise(p * 2.3) * 1.2;
            float ripW = pow(sin(rw) * 0.5 + 0.5, 2.6) * smoothstep(0.2, 0.65, vnoise(p * 0.09 + 3.0));
            float rs = p.y * 26.0 + vnoise(p * 1.3) * 7.0;
            float ripS = (sin(rs) * 0.5 + 0.5) * smoothstep(-0.2, -0.6, yS) * (1.0 - smoothstep(-6.0, -12.0, yS));
            float near12 = 1.0 - smoothstep(6.0, 16.0, dist);
            // grains de minéraux sombres et clairs, débris de coquillages, petits galets roulés
            float gr = hash12(floor(p * 95.0));
            vec3 sc = col * (0.93 + 0.14 * vnoise(p * 9.0)) * (0.95 + 0.1 * vnoise(p * 0.7));
            sc *= mix(1.0, gr > 0.96 ? 0.55 : (gr < 0.05 ? 1.22 : 1.0), near12);
            vec3 sh = pebble2(p * 7.0 + 2.1, 0.035);
            float shell = smoothstep(0.0, 0.2, sh.x) * near12 * (0.4 + 0.6 * dryW);
            sc = mix(sc, mix(vec3(0.86, 0.80, 0.72), vec3(0.78, 0.55, 0.50), step(0.7, sh.y)) * (0.8 + 0.3 * sh.x), shell);
            sc *= 1.0 - ripW * 0.1 * dryW + ripW * 0.06 * dryW;
            // laisse de mer : algues sèches et brindilles sur la ligne des hautes eaux
            float wr = (1.0 - smoothstep(0.0, 0.28, abs(vWP.y - 290.92 - vnoise(p * 0.05) * 0.2))) * smoothstep(0.42, 0.62, vnoise(p * 0.31) * 0.7 + vnoise(p * 4.0) * 0.3) * seaM;
            sc = mix(sc, mix(vec3(0.10, 0.09, 0.05), vec3(0.20, 0.16, 0.09), vnoise(p * 11.0)), wr * 0.85);
            col = mix(col, sc, nearW * sandA);
            gH += (ripW * 0.025 * dryW + ripS * 0.012 + sh.x * 0.01 * shell + wr * 0.01) * nearW * sandA;
          }
          if (seaM > 0.01 && yS > -0.3 && yS < 1.8) {
            // estran : sable gorgé d'eau sous la ligne des hautes eaux, de plus en plus sec en remontant
            float wet = (1.0 - smoothstep(0.0, 290.95 - uSeaLvl + 0.12, yS)) * seaM;
            // nappe de ressac : monte vite, se retire lentement ; le front d'écume dentelé avance sur le sable
            float ph = uTime / 7.5 + vnoise(p * 0.018) * 1.7 + vnoise(p * 0.07) * 0.3;
            float cyc = fract(ph);
            float up = cyc < 0.28 ? smoothstep(0.0, 0.28, cyc) : 1.0 - smoothstep(0.28, 1.0, cyc);
            float runup = (0.12 + 0.18 * vnoise(vec2(floor(ph), 3.0)) ) * (0.6 + uWind * 0.8);
            float front = -0.04 + runup * up;
            float cov = (1.0 - smoothstep(front - 0.012, front + 0.004, yS)) * seaM;
            float lace = vnoise(p * 6.0 + vec2(0.0, uTime * 0.6)) * 0.6 + vnoise(p * 17.0) * 0.4;
            float edge = exp(-abs(yS - front) / 0.018) * smoothstep(0.3, 0.6, lace) * (cyc < 0.45 ? 1.0 : 0.45);
            float trail = cov * smoothstep(0.55, 0.8, lace) * smoothstep(0.3, 1.0, cyc) * 0.55;   // traînées d'écume qui se retirent
            wet = max(wet, cov);
            col *= mix(1.0, 0.55, wet * (1.0 - coral * 0.5));
            col = mix(col, col * vec3(0.78, 0.92, 0.95), cov * 0.6);
            vec3 foamC = vec3(0.92, 0.94, 0.95);
            col = mix(col, foamC, clamp(edge * 0.9 + trail, 0.0, 1.0) * seaM * (1.0 - smoothstep(60.0, 220.0, dist)));
            gGloss = max(wet * 0.55, cov * 0.95) * seaM;
            gH *= 1.0 - cov * 0.85;
          }
          if (seaM > 0.01 && yS < -0.05) {
            // fonds : caustiques du soleil, d'autant plus nettes que l'eau est peu profonde
            float dw = -yS;
            vec2 cp = p * 0.55;
            float c1 = voronoi2(cp + vec2(uTime * 0.11, uTime * 0.07)).x, c2 = voronoi2(cp * 1.37 - vec2(uTime * 0.09, -uTime * 0.12) + 7.0).x;
            float caus = pow(1.0 - smoothstep(0.0, 0.2, c1), 2.0) * 0.6 + pow(1.0 - smoothstep(0.0, 0.16, c2), 2.0) * 0.5;
            caus *= exp(-dw * 0.11) * smoothstep(0.05, 0.6, dw) * smoothstep(-0.05, 0.2, uSunDir.y) * (1.0 - uCloud * 0.8) * (1.0 - smoothstep(40.0, 160.0, dist)) * seaM;
            col *= 1.0 + caus * 1.6 * uSunColor;
          }
          if (coral > 0.02 && nearW > 0.0) {
            // massifs coralliens : colonies de teintes variées, sillons des coraux cerveaux, branches, sable entre les têtes
            vec3 vc = voronoi2(p * 0.9);
            float id = vc.z;
            vec3 cc = id < 0.2 ? vec3(0.55, 0.26, 0.24) : id < 0.4 ? vec3(0.50, 0.42, 0.18) : id < 0.55 ? vec3(0.34, 0.22, 0.40)
                    : id < 0.72 ? vec3(0.26, 0.34, 0.22) : id < 0.86 ? vec3(0.62, 0.56, 0.46) : vec3(0.18, 0.36, 0.38);
            float head = smoothstep(0.02, 0.22, vc.x);
            float groove = sin(vnoise(p * 3.0 + id * 9.0) * 22.0) * 0.5 + 0.5;
            float branch = smoothstep(0.55, 0.85, vnoise(p * 8.0 + id * 4.0));
            cc *= (0.75 + 0.35 * groove) * (0.85 + 0.3 * branch);
            vec3 between = vec3(0.70, 0.66, 0.56) * (0.85 + 0.2 * vnoise(p * 7.0));
            col = mix(col, mix(between, cc, head), coral * nearW);
            gH += (head * (0.18 + groove * 0.05) + branch * 0.04) * coral * nearW;
          }
          // prairie : touffes, plaques sèches, trèfle ; sous-bois : litière d'aiguilles et de feuilles, mousse
          if (nearW > 0.0 && grassy > 0.02) {
            float g1 = vnoise(p * 1.9), g2 = vnoise(p * 7.3 + 3.0), g3 = vnoise(p * vec2(37.0, 15.0) + g1 * 3.0);
            vec3 gc = col * (0.74 + 0.4 * g1) * (0.84 + 0.32 * g2) * (0.88 + 0.24 * g3);
            gc = mix(gc, gc * vec3(1.3, 1.12, 0.62), smoothstep(0.58, 0.85, vnoise(p * 0.42)) * 0.55);
            gc = mix(gc, gc * vec3(0.7, 0.85, 0.6), smoothstep(0.7, 0.8, vnoise(p * 3.1 + 11.0)) * 0.6);
            float lf = vnoise(p * 3.3 + 7.0), lf2 = vnoise(p * 14.0), lf3 = vnoise(p * vec2(41.0, 29.0));
            vec3 litter = mix(vec3(0.15, 0.085, 0.04), vec3(0.31, 0.19, 0.085), lf) * (0.62 + 0.62 * lf2) * (0.85 + 0.3 * lf3);
            litter = mix(litter, vec3(0.085, 0.13, 0.04) * (0.8 + 0.4 * lf2), smoothstep(0.52, 0.72, vnoise(p * 0.55 + 2.0)) * 0.8);
            float fo = smoothstep(0.32, 0.72, forest);
            gc = mix(gc, litter * uGrassTint.g, fo * 0.9);
            col = mix(col, gc, nearW * grassy);
            gH += (g1 * 0.035 + g2 * 0.015 + lf2 * 0.012 * fo + lf3 * 0.004) * nearW * grassy;
          }
          // herbe saisonnière
          col = mix(col, col * uGrassTint, grassy * (1.0 - smoothstep(0.35, 0.75, forest) * 0.7));
          // canopée vue de loin : houppiers éclairés, trouées sombres
          float fw = smoothstep(150.0, 480.0, dist);
          if (forest * fw > 0.005) {
            // houppiers individuels : la densité de forêt fixe la part de cimes ; lisières déchiquetées, bosquets isolés
            float cr = vnoise(p * 0.3), cr2 = vnoise(p * 0.07 + 5.0), cr3 = vnoise(p * 1.1);
            float clump = mix(cr, cr2, 0.45);
            float thr = 1.0 - forest * 1.05;
            float cov = smoothstep(thr - 0.07, thr + 0.07, clump);
            cov = mix(cov, smoothstep(0.15, 0.75, forest), smoothstep(500.0, 1800.0, dist));
            vec3 can = uCanopy * (0.5 + 0.8 * cr * cr + 0.2 * cr2) * (0.9 + 0.2 * cr3);
            col = mix(col, col * 0.72, smoothstep(thr - 0.2, thr, clump) * fw * (1.0 - cov));   // ombre portée des cimes au sol
            col = mix(col, can, cov * fw * 0.96);
            gH += (cr * 2.6 * AAK(0.3) + cr3 * 0.4 * AAK(1.1)) * cov * fw * (1.0 - smoothstep(500.0, 1600.0, dist));
          }
          // neige selon l'altitude, la pente et la saison
          float m1 = vnoise(p * 0.9) * 0.5 + vnoise(p * 3.7) * 0.5;
          // versants nord et creux à l'ombre : la neige y tient bien plus bas (névés d'été dans les couloirs)
          float hollow = smoothstep(0.55, 0.85, vnoise(p * 0.013 + 2.7)) * smoothstep(0.35, 0.8, slope);
          float sn = smoothstep(uSnowline - 70.0, uSnowline + 50.0, vWP.y + (vnoise(p * 0.004) - 0.5) * 260.0 + m1 * 20.0 - normalize(vWN).z * 170.0 + hollow * 220.0);
          sn *= 1.0 - smoothstep(0.85, 1.25, slope);
          // neige poudrée sur les parois raides : elle tient sur chaque replat et chaque vire, la roche nue entre deux
          float dusting = smoothstep(uSnowline + 40.0, uSnowline + 330.0, vWP.y + (vnoise(p * 0.01) - 0.5) * 200.0 - normalize(vWN).z * 90.0)
                        * smoothstep(0.3, 0.6, normalize(vWN).y + (vnoise(p * 0.35) - 0.5) * 0.3 + (vnoise(p * 1.7) - 0.5) * 0.12);
          sn = max(sn, dusting * 0.92);
          // manteau neigeux : congères larges, rides de vent (sastrugi), grain ; creux bleutés, scintillement des cristaux
          float drift = vnoise(p * 0.12) * 0.6 + vnoise(p * 0.37 + 3.1) * 0.4;
          float rip = sin(dot(p, vec2(0.83, 0.55)) * 5.5 + vnoise(p * 0.6) * 5.0) * 0.5 + 0.5;
          rip = rip * rip * smoothstep(0.25, 0.8, vnoise(p * 0.21 + 9.0));
          rip *= AAK(0.95); float grainK = AAK(17.0);   // pas de rides ni de grain plus fins que le pixel : sinon la neige lointaine fourmille
          float grain = mix(0.5, vnoise(p * 17.0), grainK);
          float snH = drift * 0.12 + rip * 0.018 + grain * 0.004 + m1 * 0.02;
          vec3 snowC = mix(vec3(0.74, 0.81, 0.93), vec3(0.95, 0.96, 0.98), smoothstep(0.2, 0.75, drift + rip * 0.15));
          snowC *= 0.95 + 0.05 * grain;
          float glint = step(0.9972, hash12(floor(p * 64.0) + floor(uCamPos.xz * 2.5))) * (1.0 - smoothstep(3.0, 22.0, dist));
          snowC += vec3(1.6, 1.65, 1.8) * glint;
          col = mix(col, snowC, sn);
          gH = mix(gH, snH * nearW, sn);
          col *= 1.0 - uWet * 0.38 * (1.0 - sn);
          #ifdef CAVE
          {
            // paroi creusée : horizons du sol selon la profondeur (humus, terre à racines, limon, argile, roche altérée,
            // roche saine), strates légèrement ondulées, cailloux, radicelles, traces d'outil, humidité qui suinte
            float dep = vCave.x, cv = smoothstep(0.1, 0.4, dep);
            if (cv > 0.0) {
              vec3 q = vWP;
              float n1 = vnoise(q.xz * 3.1 + q.y * 2.3), n2 = vnoise(vec2(q.x * 0.7 + q.z * 0.6, q.y * 1.9)), n3 = vnoise(q.xy * 6.0 + q.z * 4.0);
              float d2 = dep + (n2 - 0.5) * 0.55 + (vnoise(q.xz * 0.15) - 0.5) * 0.8;
              float soil = mix(2.6, 0.35, rockA);
              vec3 hum = vec3(0.075, 0.055, 0.035), terr = vec3(0.24, 0.165, 0.10), lim = vec3(0.36, 0.28, 0.17), arg = vec3(0.42, 0.37, 0.30);
              vec3 alt = vec3(0.40, 0.34, 0.26), rk = vec3(0.30, 0.29, 0.275);
              vec3 sc = mix(hum, terr, smoothstep(0.2, 0.55, d2));
              sc = mix(sc, lim, smoothstep(0.9, 1.5, d2));
              sc = mix(sc, arg, smoothstep(1.6, 2.3, d2) * (0.5 + 0.5 * vnoise(q.xz * 0.05 + 3.0)));
              sc = mix(sc, alt, smoothstep(soil, soil + 0.7, d2));
              sc = mix(sc, rk * (0.85 + 0.3 * n2), smoothstep(soil + 1.2, soil + 2.6, d2));
              // veine de minerai de fer : roche rouillée, taches ocre et sang-de-bœuf (même bruit que le piochage)
              float thr = 0.74 - 0.06 * smoothstep(800.0, 1800.0, vWP.y + dep);
              float vein = smoothstep(thr, thr + 0.035, oreN(q)) * smoothstep(soil + 0.6, soil + 1.6, d2);
              vec3 rust = mix(vec3(0.40, 0.17, 0.07), vec3(0.62, 0.33, 0.12), n3) * (0.7 + 0.5 * n1);
              sc = mix(sc, rust, vein * 0.85);
              float strata = vnoise(vec2(q.y * 3.3 + vnoise(q.xz * 0.4) * 1.5, (q.x + q.z) * 0.03));
              sc *= (0.86 + 0.28 * strata) * (0.82 + 0.36 * n1);
              // cailloux enrobés
              float peb = smoothstep(0.78, 0.86, vnoise(q.xz * 7.0 + q.y * 5.0));
              sc = mix(sc, vec3(0.45, 0.43, 0.40) * (0.7 + 0.5 * n3), peb * (1.0 - smoothstep(soil + 1.0, soil + 2.0, d2)) * 0.8);
              // radicelles près de la surface
              float root = (1.0 - smoothstep(0.0, 0.035, abs(vnoise(q.xz * 1.6 + q.y * 0.6) - 0.5))) * (1.0 - smoothstep(0.25, 1.3, dep));
              sc = mix(sc, vec3(0.36, 0.25, 0.15), root * 0.75);
              // humidité : la paroi profonde suinte, plus sombre et un peu luisante
              float wet = smoothstep(1.5, 4.0, dep) * smoothstep(0.45, 0.75, vnoise(vec2(q.x + q.z, q.y * 0.4) * 0.9));
              sc *= 1.0 - wet * 0.35;
              col = mix(col, sc, cv);
              sn *= 1.0 - cv;
              // coups de pic et de pelle : facettes, cailloux en relief, strates en saillie
              float tool = abs(fract(dot(q, vec3(1.7, 2.3, 1.3)) + vnoise(q.xz * 2.0) * 0.6) - 0.5);
              gH = mix(gH, n1 * 0.035 + n3 * 0.012 + peb * 0.03 + strata * 0.02 + tool * 0.015, cv);
              gGloss = max(gGloss, wet * 0.25 * cv);
            }
          }
          #endif
          diffuseColor.rgb = col;
        }`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP_GLSL('gH', '1.0'))
        // galerie : la lumière du ciel n'entre que par l'ouverture
        .replace('#include <lights_fragment_end>', '#if defined( CAVE ) && defined( RE_IndirectDiffuse )\nirradiance *= vCave.y;\n#endif\n#include <lights_fragment_end>')
        // sable mouillé : reflet du ciel en incidence rasante et scintillement du soleil (éclat émissif, hors éclairage diffus)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (gGloss > 0.01) {
          vec3 Vw = normalize(uCamPos - vWP), Nw = normalize(vWN);
          float fr = pow(1.0 - max(dot(Nw, Vw), 0.0), 5.0);
          vec3 Rw = reflect(-Vw, Nw);
          float sg = pow(max(dot(Rw, uSunDir), 0.0), 220.0) * smoothstep(-0.05, 0.15, uSunDir.y) * (1.0 - uCloud * 0.85);
          totalEmissiveRadiance += (mix(uHorizon, uZenith, 0.35) * (0.08 + fr * 0.75) + uSunColor * sg * 3.0) * gGloss;
        }`);
    };
    mat.customProgramCacheKey = () => 'terrain8' + (cave ? '_cave' : '');
    return mat;
  }
  key(level, ix, iz) { return level + ':' + ix + ':' + iz; }
  build(node) {
    const w = this.world, size = node.size, e = size / N, row = N + 1;
    const detail = size <= 2048;
    const H = new Float32Array((N + 3) * (N + 3));
    let k = 0;
    for (let z = -1; z <= N + 1; z++) for (let x = -1; x <= N + 1; x++) H[k++] = w.height(node.x0 + x * e, node.z0 + z * e, detail);
    const vcount = row * row + 4 * row;
    const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3), info = new Float32Array(vcount * 4);
    let minY = 1e9, maxY = -1e9;
    const S = this.tmp, W3 = N + 3;
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const i = z * row + x, hi = (z + 1) * W3 + (x + 1);
      const h = H[hi];
      const dx = (H[hi + 1] - H[hi - 1]) / (2 * e), dz = (H[hi + W3] - H[hi - W3]) / (2 * e);
      const sl = Math.sqrt(dx * dx + dz * dz);
      pos[i * 3] = x * e; pos[i * 3 + 1] = h; pos[i * 3 + 2] = z * e;
      const il = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      nor[i * 3] = -dx * il; nor[i * 3 + 1] = il; nor[i * 3 + 2] = -dz * il;
      w.surface(node.x0 + x * e, node.z0 + z * e, h, sl, S);
      col[i * 3] = S[0]; col[i * 3 + 1] = S[1]; col[i * 3 + 2] = S[2];
      info[i * 4] = S[3]; info[i * 4 + 1] = S[4]; info[i * 4 + 2] = sl; info[i * 4 + 3] = S[5] > 1.5 ? -(S[5] - 2) : S[5];
      if (h < minY) minY = h; if (h > maxY) maxY = h;
    }
    const skirt = e * 1.5 + 3, base = row * row;
    for (let s = 0; s < 4 * row; s++) {
      const src = this.edges[s], d = base + s;
      pos[d * 3] = pos[src * 3]; pos[d * 3 + 1] = pos[src * 3 + 1] - skirt; pos[d * 3 + 2] = pos[src * 3 + 2];
      for (let c = 0; c < 3; c++) { nor[d * 3 + c] = nor[src * 3 + c]; col[d * 3 + c] = col[src * 3 + c]; }
      for (let c = 0; c < 4; c++) info[d * 4 + c] = info[src * 4 + c];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    g.setIndex(this.index);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, minY - skirt, 0), new THREE.Vector3(size, maxY, size));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, this.mat);
    m.position.set(node.x0, 0, node.z0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.receiveShadow = size <= 256;
    m.frustumCulled = true;
    node.mesh = m; node.used = performance.now();
    this.scene.add(m);
    m.visible = false;
    return node;
  }
  select(cx, cz, out) {
    const rec = (level, ix, iz, size) => {
      const x0 = -EXT + ix * size, z0 = -EXT + iz * size;
      const dx = Math.max(x0 - cx, 0, cx - (x0 + size)), dz = Math.max(z0 - cz, 0, cz - (z0 + size));
      const d = Math.sqrt(dx * dx + dz * dz);
      if (size > MIN_SIZE && d < size * this.K) {
        const h = size / 2;
        rec(level + 1, ix * 2, iz * 2, h); rec(level + 1, ix * 2 + 1, iz * 2, h);
        rec(level + 1, ix * 2, iz * 2 + 1, h); rec(level + 1, ix * 2 + 1, iz * 2 + 1, h);
      } else out.push({ level, ix, iz, size, x0, z0, key: this.key(level, ix, iz) });
    };
    rec(0, 0, 0, 2 * EXT);
    return out;
  }
  update(cam, budget = 2) {
    const cx = cam.x, cz = cam.z;
    const desired = this.select(cx, cz, []);
    const want = new Set();
    let built = 0;
    // construire d'abord les tuiles manquantes les plus proches (relativement à leur taille)
    const missing = [];
    for (const d of desired) if (!this.cache.has(d.key)) {
      const dx = Math.max(d.x0 - cx, 0, cx - (d.x0 + d.size)), dz = Math.max(d.z0 - cz, 0, cz - (d.z0 + d.size));
      d.prio = Math.sqrt(dx * dx + dz * dz) / d.size; missing.push(d);
    }
    if (missing.length > budget) missing.sort((a, b) => a.prio - b.prio);
    for (let i = 0; i < missing.length && built < budget; i++) { const d = missing[i]; this.cache.set(d.key, this.build(d)); built++; }
    for (const d of desired) {
      const n = this.cache.get(d.key);
      if (n) { want.add(n); continue; }
      // repli 1 : un ancêtre déjà construit (plus grossier)
      let lv = d.level, ix = d.ix, iz = d.iz, found = null;
      while (lv > 0 && !found) { lv--; ix >>= 1; iz >>= 1; found = this.cache.get(this.key(lv, ix, iz)); }
      if (found) { want.add(found); continue; }
      // repli 2 : les descendants encore en cache (zone vue de plus près juste avant, ex. après un déplacement rapide)
      this.descend(d.level, d.ix, d.iz, 3, want);
    }
    const now = performance.now();
    for (const n of this.shown) if (!want.has(n)) n.mesh.visible = false;
    for (const n of want) {
      const m = n.mesh; m.visible = true; n.used = now;
      const dx = Math.max(n.x0 - cx, 0, cx - (n.x0 + n.size)), dz = Math.max(n.z0 - cz, 0, cz - (n.z0 + n.size));
      const dmin = Math.sqrt(dx * dx + dz * dz);
      const fx = Math.max(Math.abs(n.x0 - cx), Math.abs(n.x0 + n.size - cx)), fz = Math.max(Math.abs(n.z0 - cz), Math.abs(n.z0 + n.size - cz));
      const dmax = Math.sqrt(fx * fx + fz * fz);
      const dy = Math.max(Math.abs(n.mesh.geometry.boundingBox.max.y - cam.y), Math.abs(n.mesh.geometry.boundingBox.min.y - cam.y));
      m.layers.mask = (dmin < NEAR_REACH ? (1 << L_NEAR) : 0) | (dmax + dy > FAR_NEAR ? (1 << L_FAR) : 0);
      m.castShadow = false;
    }
    this.shown = want;
    if (this.cache.size > 520) {
      for (const [k, n] of this.cache) if (!want.has(n) && now - n.used > 20000) { this.scene.remove(n.mesh); n.mesh.geometry.dispose(); this.cache.delete(k); }
    }
    return built;
  }
  descend(level, ix, iz, depth, want) {
    for (let j = 0; j < 4; j++) {
      const cl = level + 1, cx = ix * 2 + (j & 1), cz = iz * 2 + (j >> 1), n = this.cache.get(this.key(cl, cx, cz));
      if (n) want.add(n); else if (depth > 1) this.descend(cl, cx, cz, depth - 1, want);
    }
  }
  pending(cam) {
    const desired = this.select(cam.x, cam.z, []);
    let p = 0; for (const d of desired) if (!this.cache.has(d.key)) p++;
    return p;
  }
}
