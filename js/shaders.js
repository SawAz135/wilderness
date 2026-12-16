// WILDERNESS — fonctions GLSL partagées et uniformes globales
import * as THREE from 'three';

export const NOISE_GLSL = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm3(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.03+7.1)*0.3 + vnoise(p*4.11-3.7)*0.15; }
`;

export const U = {
  uTime: { value: 0 },
  uPostLin: { value: 0 }, uPostInvExp: { value: 1 },
  uIce: { value: 0 }, uIceSnow: { value: 0 },
  uSnowline: { value: 2300 },
  uGrassTint: { value: new THREE.Color(1, 1, 1) },
  uWet: { value: 0 },
  uCanopy: { value: new THREE.Color(0.10, 0.17, 0.09) },
  uCamPos: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSunI: { value: 1 },                                // intensité de la lumière directe (soleil ou lune)
  uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uMoonPhase: { value: 0.5 },
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uNight: { value: 0 },
  uCloud: { value: 0.3 },
  uCloudDark: { value: 0 },
  uFogColor: { value: new THREE.Color() },
  uFogDensity: { value: 0.00008 },
  uFogSun: { value: new THREE.Color() },             // lueur du soleil dans la brume (s'ajoute face au soleil)
  uFogH: { value: new THREE.Vector3(0, 140, 520) },  // brume de vallée : densité, épaisseur (m), altitude de référence
  // ombres des nuages (la texture, le décalage et la couverture sont ceux du ciel ; branchés par sky.js)
  uCloudTexF: { value: null }, uCloudOffF: { value: new THREE.Vector2() }, uCovF: { value: 0 }, uCloudMid: { value: 2400 }, uCSOn: { value: 0 },
  uWind: { value: 0.3 },
  uAmbient: { value: new THREE.Color() },
  uFlash: { value: 0 }, uFlashDir: { value: new THREE.Vector3(0, 0.3, 1) },   // éclair d'orage : intensité, direction
  // galeries creusées : masque de perçage du terrain (colonnes de 8 m autour du joueur) ; trous qui percent la surface (herbe)
  uHole: { value: null }, uHoleR: { value: new THREE.Vector4(0, 0, 1 / 1024, 0) },
  uCarve: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, -1e6)) }, uCarveN: { value: 0 },
  uRain: { value: 0 },
  uPx: { value: 600 },   // pixels par mètre à 1 m (dépend de la résolution et du champ)
  // mer : niveau (marée comprise) et carte grossière (profondeur, masque, lagons, récifs) partagée avec le terrain
  uSeaLvl: { value: 290 }, uSeaTex: { value: null }, uSeaRect: { value: new THREE.Vector4(0, 0, 1, 1) },
};

// Vent dans la végétation (injecté dans les matériaux Lambert instanciés)
export function addWind(mat, strength = 1, extraFrag) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
      #endif
        float hgt = max(position.y, 0.0);
        float ph = ip.x * 0.13 + ip.z * 0.17;
        float sway = (sin(uTime * 1.3 + ph) * 0.6 + sin(uTime * 2.7 + ph * 1.7) * 0.25 + sin(uTime * 0.45 + ph*0.3)*0.5) * uWind;
        float flutter = sin(uTime * 7.0 + position.x * 3.0 + position.z * 2.0 + ph) * 0.02 * uWind;
        transformed.x += (sway * ${(0.010 * strength).toFixed(4)} * hgt * hgt) + flutter * hgt * ${(0.3 * strength).toFixed(3)};
        transformed.z += (sway * ${(0.006 * strength).toFixed(4)} * hgt * hgt);
      `);
    if (extraFrag) extraFrag(sh);
  };
  return mat;
}

// Roche : triplanaire (fissures, strates fines, lichens, mousse au sommet) ; renvoie aussi un relief pour le placage de bosses
export const ROCK_GLSL = `
vec3 rockDetail(vec3 wp, vec3 wn, float near, float mossK, out float h){
  vec3 tw = abs(wn); tw = tw * tw * tw; tw /= (tw.x + tw.y + tw.z);
  float n1 = vnoise(wp.zy * 1.3) * tw.x + vnoise(wp.xz * 1.3 + 5.0) * tw.y + vnoise(wp.xy * 1.3 + 9.0) * tw.z;
  float n2 = vnoise(wp.zy * 4.7) * tw.x + vnoise(wp.xz * 4.7 + 5.0) * tw.y + vnoise(wp.xy * 4.7 + 9.0) * tw.z;
  float n3 = near > 0.01 ? (vnoise(wp.zy * 15.0) * tw.x + vnoise(wp.xz * 15.0 + 5.0) * tw.y + vnoise(wp.xy * 15.0 + 9.0) * tw.z) : 0.5;
  float crack = smoothstep(0.05, 0.0, abs(n1 - 0.5)) * smoothstep(0.35, 0.65, n2);
  vec3 c = vec3(0.40, 0.39, 0.37) * (0.72 + 0.4 * n1) * (0.86 + 0.28 * n2) * (0.9 + 0.2 * n3);
  c = mix(c, c * vec3(1.12, 1.0, 0.86), smoothstep(0.55, 0.8, vnoise(wp.xz * 0.35 + wp.y * 0.2)) * 0.5);
  c *= 1.0 - crack * 0.62 * (0.2 + 0.8 * mossK);
  float lich = smoothstep(0.7, 0.75, vnoise(wp.xz * 3.1 + wp.y * 2.3)) * (0.6 + 0.4 * n3) * (0.3 + 0.7 * mossK);
  c = mix(c, vec3(0.64, 0.63, 0.46), lich * 0.65);
  float lich2 = smoothstep(0.76, 0.8, vnoise(wp.zx * 5.7 - wp.y * 3.1 + 17.0)) * mossK;
  c = mix(c, vec3(0.56, 0.32, 0.09), lich2 * 0.55);
  // mousse en coussins : sur le dessus, par plaques irrégulières qui laissent le granite affleurer
  float mp = smoothstep(0.4, 0.62, vnoise(wp.xz * 1.6 + wp.y * 0.8) * 0.7 + n2 * 0.3);
  float moss = smoothstep(0.5, 0.95, wn.y + (vnoise(wp.xz * 0.9) - 0.5) * 0.9) * mp * mossK;
  vec3 mossC = mix(vec3(0.085, 0.14, 0.035), vec3(0.22, 0.26, 0.06), smoothstep(0.3, 0.8, vnoise(wp.xz * 4.1 + 3.0)));
  c = mix(c, mossC * (0.75 + 0.5 * n2) * (0.85 + 0.3 * n3), moss * 0.9);
  h = n1 * 0.09 + n2 * 0.04 + n3 * 0.014 * near - crack * 0.06 + moss * 0.02;
  // grain du granite (cristaux, paillettes de mica) : seulement quand il est plus gros qu'un pixel
  float gk = near * (1.0 - smoothstep(0.004, 0.011, length(fwidth(wp))));
  if (gk > 0.01) {
    float n4 = vnoise(wp.zy * 41.0) * tw.x + vnoise(wp.xz * 41.0 + 5.0) * tw.y + vnoise(wp.xy * 41.0 + 9.0) * tw.z;
    c *= mix(1.0, (0.84 + 0.32 * n4) * (1.0 - 0.3 * smoothstep(0.74, 0.8, n4)), gk * (1.0 - moss * 0.7));
    h += n4 * 0.005 * gk;
  }
  return c;
}`;
// Placage de bosses par dérivées écran (à insérer après normal_fragment_maps ; utilise vViewPosition et faceDirection)
export const BUMP_GLSL = (hExpr, k = '1.0') => `
  {
    float bh = ${hExpr};
    vec3 sp = -vViewPosition;
    vec2 dH = vec2(dFdx(bh), dFdy(bh)) * ${k};
    vec3 sx = dFdx(sp), sy = dFdy(sp);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }`;

export function rockMaterial(opts = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSnowline: U.uSnowline, uCamPos: U.uCamPos, uWet: U.uWet });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRWP; varying vec3 vRWN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vRWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vRWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vRWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vRWN = normalize(mat3(modelMatrix) * objectNormal);
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnowline, uWet; uniform vec3 uCamPos; varying vec3 vRWP; varying vec3 vRWN;\n' + NOISE_GLSL + ROCK_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rH = 0.0;
        float rNear = 1.0 - smoothstep(25.0, 70.0, length(vRWP - uCamPos));
        vec3 rc = rockDetail(vRWP, normalize(vRWN), rNear, ${opts.moss ?? '1.0'}, rH);
        float rsn = smoothstep(uSnowline - 60.0, uSnowline + 40.0, vRWP.y) * smoothstep(0.2, 0.7, vRWN.y);
        rc = mix(rc, vec3(0.9, 0.93, 0.97), rsn);
        diffuseColor.rgb *= rc * ${opts.tint || "1.0"} * (1.0 - uWet * 0.35);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP_GLSL('rH', '1.0'));
  };
  m.customProgramCacheKey = () => 'rock3' + (opts.tint || '') + (opts.moss ?? '');
  return m;
}

// Cellules de Voronoï : x = distance au bord, y = teinte de la cellule, z = identifiant
export const VORONOI_GLSL = `
vec3 voronoi2(vec2 x){
  vec2 n = floor(x), f = fract(x);
  float md = 8.0, md2 = 8.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(hash12(n + g), hash12(n + g + 19.7));
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < md) { md2 = md; md = d; id = hash12(n + g + 3.1); } else if (d < md2) md2 = d;
  }
  return vec3(sqrt(md2) - sqrt(md), fract(id * 13.7), id);
}
// Galets : disques elliptiques orientés au hasard, posés dans une cellule sur deux environ.
// x = hauteur du dôme (0 hors galet), y = teinte, z = identifiant
vec3 pebble2(vec2 x, float dens){
  vec2 n = floor(x), f = fract(x);
  float hb = 0.0, tint = 0.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), c = n + g;
    float hs = hash12(c + 7.3);
    if (hs > dens) continue;
    vec2 r = g + 0.2 + 0.6 * vec2(hash12(c), hash12(c + 19.7)) - f;
    float a = hash12(c + 3.1) * 6.283; vec2 cs = vec2(cos(a), sin(a));
    vec2 q = vec2(dot(r, cs) / (1.0 + 0.6 * hash12(c + 8.8)), dot(r, vec2(-cs.y, cs.x)));
    float d = length(q) / (0.26 + 0.22 * hash12(c + 5.9));
    if (d < 1.0) { float h = sqrt(1.0 - d * d); if (h > hb) { hb = h; tint = hash12(c + 11.1); id = hs; } }
  }
  return vec3(hb, tint, id);
}
`;

// Sortie des shaders « bruts » (sans les blocs de sortie de three.js) : en rendu HDR avec post-traitement, convertir la
// couleur pensée en espace écran vers l'espace linéaire (k > 1 : émissif qui nourrit le bloom).
export const POST_LIN = `uniform float uPostLin, uPostInvExp;
vec3 postLin(vec3 c, float k){ return uPostLin > 0.5 ? pow(max(c, vec3(0.0)), vec3(2.2)) * k * uPostInvExp : c; }`;

// ------------------------------------------------------------------ brume physique pour tous les matériaux de three.js :
// perspective aérienne (exponentielle carrée), lueur du soleil face à lui, brume de vallée exponentielle en altitude
// (intégrée le long du rayon : les creux se noient au petit matin, les crêtes émergent)
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWDir;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWDir = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWDir;
  uniform vec3 uFogSun, uFogH, uSunDirFog;
  uniform sampler2D uCloudTexF; uniform vec2 uCloudOffF; uniform float uCovF, uCloudMid, uCSOn;
  // ombre portée des cumulus : la couche nuageuse projetée le long du soleil sur le point éclairé
  float cloudShadow(){
    if (uCSOn < 0.01 || uSunDirFog.y < 0.02) return 1.0;
    vec3 wp = cameraPosition + vFogWDir;
    vec2 p = wp.xz + uSunDirFog.xz / max(uSunDirFog.y, 0.12) * (uCloudMid - wp.y);
    vec2 uv = (p + uCloudOffF) * (1.0 / 6500.0);
    vec4 n = texture2D(uCloudTexF, uv), w = texture2D(uCloudTexF, uv * 0.17 + 0.37);
    float shape = clamp((n.r * 0.45 + n.g * 0.55) * (0.62 + 0.76 * w.r), 0.0, 1.0);
    float d = clamp((shape - 0.14 - (1.0 - uCovF)) / 0.15, 0.0, 1.0);
    return 1.0 - smoothstep(0.0, 0.6, d) * 0.8 * uCSOn;
  }
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogDist = length(vFogWDir);
  vec3 fogDir = vFogWDir / max(fogDist, 1e-3);
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDist * fogDist );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  if (uFogH.x > 0.0) {
    float fky = max(fogDir.y * fogDist / uFogH.y, -60.0);
    float fhk = abs(fky) > 0.001 ? (1.0 - exp(-fky)) / fky : 1.0;
    float fHgt = uFogH.x * exp(clamp(-(cameraPosition.y - uFogH.z) / uFogH.y, -60.0, 20.0)) * fogDist * fhk;
    fogFactor = 1.0 - (1.0 - fogFactor) * exp(-min(fHgt, 30.0));
  }
  float fsd = max(dot(fogDir, uSunDirFog), 0.0);
  vec3 fogC = fogColor + uFogSun * (pow(fsd, 9.0) + 0.35 * pow(fsd, 3.0));
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
#endif`;
// les matériaux standard reçoivent les uniformes de brume partagés (au clonage de leurs uniformes, juste avant la compilation)
{
  const clone0 = THREE.UniformsUtils.clone;
  THREE.UniformsUtils.clone = function (u) {
    const c = clone0(u);
    if (c.fogColor) { c.uFogSun = U.uFogSun; c.uFogH = U.uFogH; c.uSunDirFog = U.uSunDir; c.uCloudTexF = U.uCloudTexF; c.uCloudOffF = U.uCloudOffF; c.uCovF = U.uCovF; c.uCloudMid = U.uCloudMid; c.uCSOn = U.uCSOn; }
    return c;
  };
  // le soleil passe à travers les nuages : la lumière directe est atténuée sous leur ombre
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\t#ifdef USE_FOG\n\t\tdirectLight.color *= cloudShadow();\n\t\t#endif\n\t\t#ifdef CAVE\n\t\tdirectLight.color *= vCave.z;\n\t\t#endif');
}
// même brume pour les shaders bruts (eau, mer) : renvoie la couleur finale
export const FOG_GLSL = `
vec3 applyFog(vec3 col, vec3 wp, vec3 camP, float dens, vec3 fogCol, vec3 fogSun, vec3 fogH, vec3 sunDir){
  vec3 v = wp - camP; float dist = length(v); vec3 dir = v / max(dist, 1e-3);
  float f = 1.0 - exp(-dens * dens * dist * dist);
  if (fogH.x > 0.0) {
    float ky = max(dir.y * dist / fogH.y, -60.0);
    float hk = abs(ky) > 0.001 ? (1.0 - exp(-ky)) / ky : 1.0;
    float fh = fogH.x * exp(clamp(-(camP.y - fogH.z) / fogH.y, -60.0, 20.0)) * dist * hk;
    f = 1.0 - (1.0 - f) * exp(-min(fh, 30.0));
  }
  float sd = max(dot(dir, sunDir), 0.0);
  return mix(col, fogCol + fogSun * (pow(sd, 9.0) + 0.35 * pow(sd, 3.0)), f);
}`;
