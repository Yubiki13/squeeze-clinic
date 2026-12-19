import * as THREE from 'three';

// Realistic skin: scanned albedo + normal map, procedural pores at close range,
// cheap subsurface "terminator glow", and (optionally) up to MAXP procedural
// pimples evaluated per-fragment in object space so they stay crisp at any zoom.
export const MAXP = 64;

const commonGLSL = /* glsl */`
uniform float uObjScale;
uniform float uTime;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uSSS;
uniform float uPoreStrength;
uniform float uPoreFreq;
uniform vec3 uTint;
uniform float uTintAmt;
varying vec3 vBase;
#ifdef SPEC_MAP
uniform sampler2D uSpecMap;
#endif

float sk_hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 sk_hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float sk_vnoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sk_hash13(i), sk_hash13(i + vec3(1,0,0)), f.x), mix(sk_hash13(i + vec3(0,1,0)), sk_hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sk_hash13(i + vec3(0,0,1)), sk_hash13(i + vec3(1,0,1)), f.x), mix(sk_hash13(i + vec3(0,1,1)), sk_hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float sk_worley(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); float md = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = sk_hash33(i + g);
    vec3 r = g + o - f; md = min(md, dot(r, r));
  }
  return sqrt(md);
}
// Bump from a scalar height field (view-space units) using screen derivatives.
vec3 sk_bump(vec3 pos, vec3 n, float H, float faceDir) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(H), dhy = dFdy(H);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1) * faceDir;
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - grad);
}
`;

const groomGLSL = /* glsl */`
uniform mat4 uFaceMat; // geometry-local -> face space (metres, origin at neck pivot)
void sk_groom(inout vec3 col, inout float roughMul, inout float H, out float sssMask) {
  vec3 fp = (uFaceMat * vec4(vBase, 1.0)).xyz;
  sssMask = 1.0;
  float phi = atan(fp.x, fp.z); float aphi = abs(phi);
  float n1 = sk_vnoise(fp * 260.0), n2 = sk_vnoise(fp * 900.0), n3 = sk_vnoise(fp * 2600.0);
  // ---- short buzz-cut hair
  float hairY = mix(0.188, 0.082, smoothstep(0.55, 2.3, aphi));
  float sideburn = smoothstep(1.15, 1.35, aphi) * (1.0 - smoothstep(1.62, 1.78, aphi));
  hairY = mix(hairY, 0.112, sideburn * 0.9);
  float ear = step(0.072, abs(fp.x)) * step(0.085, fp.y) * step(fp.y, 0.158) * step(-0.03, fp.z) * step(fp.z, 0.045);
  float edge = (n1 - 0.5) * 0.004 + (n2 - 0.5) * 0.004;
  float hair = smoothstep(hairY - 0.003, hairY + 0.007, fp.y + edge) * (1.0 - ear);
  float dots = smoothstep(0.3, 0.7, n3);
  vec3 hairCol = vec3(0.06, 0.045, 0.035);
  col = mix(col, mix(col * 0.5, hairCol, 0.85), hair * (0.82 + 0.14 * dots));
  roughMul *= mix(1.0, 1.35, hair);
  H += hair * (n3 - 0.5) * 0.0015;
  sssMask -= hair * 0.7;
  // ---- eyebrows
  for (int sgn = -1; sgn <= 1; sgn += 2) {
    float sx = float(sgn);
    float bx = (fp.x - sx * 0.031) * sx; // + outward
    float arc = 0.1495 + 0.004 * cos(bx * 60.0) - max(0.0, bx) * 0.12;
    float th = mix(0.0062, 0.0022, smoothstep(-0.018, 0.024, bx));
    float b = (1.0 - smoothstep(th * 0.6, th, abs(fp.y - arc))) * smoothstep(-0.026, -0.016, bx) * (1.0 - smoothstep(0.018, 0.027, bx)) * step(0.05, fp.z);
    float strands = sk_vnoise(vec3(fp.x * 700.0 + fp.y * 300.0, fp.y * 2200.0, 1.0));
    col = mix(col, vec3(0.06, 0.045, 0.035), b * (0.55 + 0.4 * strands));
    roughMul *= mix(1.0, 1.4, b);
    sssMask -= b * 0.5;
  }
  // ---- stubble / beard shadow (jaw, chin, upper lip)
  float beardTop = mix(0.086, 0.112, smoothstep(0.35, 1.2, aphi));
  float beard = smoothstep(beardTop + 0.004, beardTop - 0.01, fp.y) * smoothstep(0.012, 0.03, fp.y) * (1.0 - smoothstep(1.35, 1.55, aphi));
  float lipE = length(vec2(fp.x / 0.028, (fp.y - 0.069) / 0.0095));
  beard *= smoothstep(1.0, 1.35, lipE);
  float cheekCut = smoothstep(0.09, 0.075, fp.y + abs(fp.x) * 0.35); // cleaner cheeks above the jaw
  beard *= mix(1.0, cheekCut, smoothstep(0.02, 0.05, abs(fp.x)));
  float stub = smoothstep(0.45, 0.8, n3) * 0.7 + smoothstep(0.3, 0.7, n2) * 0.3;
  col = mix(col, col * vec3(0.78, 0.76, 0.8), beard * 0.5);
  col = mix(col, vec3(0.1, 0.08, 0.07), beard * stub * 0.32);
  // ---- lips
  float lips = 1.0 - smoothstep(0.75, 1.05, lipE);
  col = mix(col, col * vec3(1.08, 0.72, 0.7), lips * 0.85);
  roughMul *= mix(1.0, 0.7, lips);
}
`;

const pimpleGLSL = /* glsl */`
#define MAXP ${MAXP}
uniform vec4 uP0[MAXP]; // xyz centre (object space), w = head radius
uniform vec4 uP1[MAXP]; // x type, y seed, z pressure, w popped
uniform vec4 uP2[MAXP]; // x halo radius, y inflammation, z blood, w hint
uniform int uPCount;
uniform float uHint;

void sk_pimples(inout vec3 col, inout float roughMul, inout float H, inout vec3 emis) {
  for (int i = 0; i < MAXP; i++) {
    if (i >= uPCount) break;
    vec4 a = uP0[i]; vec4 c = uP2[i];
    vec3 dv = vBase - a.xyz; float d2 = dot(dv, dv);
    float hr = c.x * (1.0 + uHint * c.w * 1.5);
    if (d2 > hr * hr) continue;
    vec4 b = uP1[i];
    float d = sqrt(d2); float r = a.w; float x = d / r;
    int type = int(b.x + 0.5); float pr = b.z; float pp = b.w;
    float seed = b.y;
    // angular irregularity so no pimple is a perfect circle
    vec3 t = normalize(dv + 1e-6);
    float wob = 1.0 + (type == 0 ? 0.12 : 0.22) * (sk_vnoise(t * 2.2 + seed * 17.0) - 0.5) * smoothstep(0.15, 0.6, x);
    float xw = x * wob;

    // inflamed halo (erythema)
    float hx2 = d * wob / c.x;
    float halo = exp(-hx2 * hx2 * 3.2) * (1.0 - smoothstep(0.75, 1.0, hx2));
    float infl = c.y * (1.0 + 0.6 * pr) * (1.0 - 0.35 * pp);
    vec3 redTint = type == 3 ? vec3(1.08, 0.48, 0.55) : vec3(1.22, 0.6, 0.55);
    col = mix(col, col * redTint, clamp(halo * infl, 0.0, 1.0));
    // stretched, shinier skin over the bump
    roughMul *= mix(1.0, 0.62, smoothstep(2.0, 0.0, x) * (0.35 + 0.65 * pr) * (1.0 - pp));

    if (type == 0) { // blackhead: oxidised sebum plug in a dilated pore
      float core = 1.0 - smoothstep(0.5, 1.0, xw);
      col = mix(col, vec3(0.05, 0.038, 0.03), core * (1.0 - pp) * 0.96);
      col *= 1.0 - 0.28 * smoothstep(1.7, 1.0, xw) * smoothstep(0.5, 1.05, xw) * (1.0 - pp * 0.5);
      H += (1.0 - pp) * core * 0.18 * r;
      float pit = 1.0 - smoothstep(0.0, 0.95, x);
      H -= pp * pit * 0.35 * r;
      col = mix(col, col * vec3(0.8, 0.52, 0.5), pp * pit);
      roughMul *= mix(1.0, 0.45, core * (1.0 - pp));
    } else {
      float headR = type == 3 ? 0.36 : (type == 4 ? 0.48 : 0.7);
      float hx = xw / headR;
      float head = 1.0 - smoothstep(0.35, 1.0, hx);
      float headVis = type == 3 ? 0.6 + 0.4 * pr : 1.0;
      float headAmt = head * (1.0 - pp) * headVis;
      // pus seen through thin stretched skin: dense yellow core, translucent edge
      vec3 pus = mix(vec3(0.78, 0.6, 0.26), vec3(0.9, 0.8, 0.52), smoothstep(0.0, 0.85, hx));
      pus = mix(pus, vec3(0.95, 0.9, 0.72), pr * 0.5);
      col = mix(col, pus, headAmt * (0.75 + 0.2 * pr));
      // inflamed ring hugging the head
      col = mix(col, col * vec3(1.12, 0.62, 0.55), (1.0 - pp) * smoothstep(2.2, 1.0, hx) * smoothstep(0.6, 1.05, hx) * 0.55);
      H += headAmt * (1.0 - min(hx * hx, 1.0)) * 0.1 * r;
      roughMul *= mix(1.0, 0.42, headAmt);
      // after popping: wet crater with torn rim and a little blood
      float crater = 1.0 - smoothstep(0.0, 0.92, xw);
      vec3 wound = mix(vec3(0.46, 0.1, 0.07), vec3(0.24, 0.015, 0.02), c.z);
      col = mix(col, wound, pp * crater * 0.92);
      col = mix(col, col * vec3(1.06, 1.0, 0.95), pp * smoothstep(0.7, 0.9, xw) * smoothstep(1.15, 0.9, xw) * (type == 3 ? 0.08 : 0.25));
      H -= pp * crater * 0.22 * r;
      float bead = (1.0 - smoothstep(0.0, 0.45, x)) * c.z * pp;
      col = mix(col, vec3(0.22, 0.01, 0.015), bead);
      H += bead * 0.3 * r;
      roughMul *= mix(1.0, 0.3, pp * crater);
    }
    // scan hint: pulsing ring
    if (c.w > 0.5 && uHint > 0.0) {
      float ring = smoothstep(0.25, 0.0, abs(d / hr - fract(uTime * 0.9)) );
      emis += vec3(1.0, 0.78, 0.3) * ring * uHint * 0.9 + vec3(1.0, 0.6, 0.25) * halo * uHint * 0.35;
    }
  }
}
`;

export function createSkinMaterial({ map, normalMap, specMap, pimples = false, groom = false, normalScale = 1.0, extra = {}, shareUniformsWith = null }) {
  const mat = new THREE.MeshPhysicalMaterial({
    map, normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughness: 0.56,
    metalness: 0,
    sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.9, 0.62, 0.55),
    clearcoat: 0.06, clearcoatRoughness: 0.45,
    specularIntensity: 0.55,
    envMapIntensity: 0.55,
    ...extra,
  });
  const uniforms = {
    uObjScale: { value: 0.05 },
    uTime: { value: 0 },
    uKeyDir: { value: new THREE.Vector3(0, 0, 1) },
    uKeyColor: { value: new THREE.Color(1, 1, 1) },
    uSSS: { value: new THREE.Color(0.85, 0.22, 0.12) },
    uPoreStrength: { value: 1.0 },
    uPoreFreq: { value: 55.0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uTintAmt: { value: 0 },
    uSpecMap: { value: specMap || null },
    uP0: { value: Array.from({ length: MAXP }, () => new THREE.Vector4()) },
    uP1: { value: Array.from({ length: MAXP }, () => new THREE.Vector4()) },
    uP2: { value: Array.from({ length: MAXP }, () => new THREE.Vector4()) },
    uPCount: { value: 0 },
    uHint: { value: 0 },
    uFaceMat: { value: new THREE.Matrix4() },
  };
  if (shareUniformsWith) Object.assign(uniforms, shareUniformsWith.userData.uniforms);
  mat.userData.uniforms = uniforms;
  if (specMap) mat.defines = { ...(mat.defines || {}), SPEC_MAP: '' };
  if (pimples) mat.defines = { ...(mat.defines || {}), PIMPLES: '' };
  if (groom) mat.defines = { ...(mat.defines || {}), GROOM: '' };

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBase;\n#ifdef PIMPLES\nattribute vec3 basePos;\n#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef PIMPLES\nvBase = basePos;\n#else\nvBase = position;\n#endif`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${commonGLSL}\n#ifdef PIMPLES\n${pimpleGLSL}\n#endif\n#ifdef GROOM\n${groomGLSL}\n#endif\nfloat skSSS = 1.0;\nfloat skRoughMul = 1.0; float skH = 0.0; vec3 skEmis = vec3(0.0);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          // fine pores + mottling, fade out when they'd alias
          vec3 pp = vBase * uPoreFreq;
          float fw = length(fwidth(pp));
          float poreFade = (1.0 - smoothstep(0.35, 0.9, fw)) * uPoreStrength;
          float mott = sk_vnoise(pp * 0.11) * 0.6 + sk_vnoise(pp * 0.35) * 0.4;
          diffuseColor.rgb *= mix(0.94, 1.05, mott);
          if (poreFade > 0.001) {
            float w = sk_worley(pp);
            float dens = smoothstep(0.35, 0.75, sk_vnoise(pp * 0.16)) * 0.7 + 0.3;
            float pore = (1.0 - smoothstep(0.05, 0.22, w)) * dens;
            float grain = sk_vnoise(pp * 2.3) + sk_vnoise(pp * 5.1) * 0.5 - 0.75;
            // fine criss-cross skin lines (dermatoglyphs)
            float l1 = abs(sin(dot(vBase, vec3(0.8, 0.55, 0.2)) * uPoreFreq * 1.9 + sk_vnoise(pp * 0.7) * 3.0));
            float l2 = abs(sin(dot(vBase, vec3(-0.5, 0.75, 0.3)) * uPoreFreq * 1.6 + sk_vnoise(pp * 0.6 + 7.0) * 3.0));
            float lines = (smoothstep(0.12, 0.0, l1) + smoothstep(0.12, 0.0, l2)) * 0.5;
            skH += (-pore * 0.0008 + grain * 0.0004 - lines * 0.00035) * poreFade; // object units
            diffuseColor.rgb *= 1.0 - (pore * 0.08 + lines * 0.025) * poreFade;
            diffuseColor.rgb *= 1.0 + (sk_vnoise(pp * 0.35) - 0.5) * 0.08 * poreFade;
          }
          #ifdef PIMPLES
          sk_pimples(diffuseColor.rgb, skRoughMul, skH, skEmis);
          #endif
          #ifdef GROOM
          sk_groom(diffuseColor.rgb, skRoughMul, skH, skSSS);
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uTint, uTintAmt);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef SPEC_MAP
        roughnessFactor *= mix(1.18, 0.62, texture2D(uSpecMap, vMapUv).r);
        #endif
        roughnessFactor = clamp(roughnessFactor * skRoughMul, 0.08, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = sk_bump(-vViewPosition, normal, skH * 0.05, faceDirection); // skH is in head-scan units (1 mm = 0.02)`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += skEmis;`)
      .replace('#include <opaque_fragment>', `
        {
          float nl = dot(normal, normalize(uKeyDir));
          float wrap = max(0.0, (nl + 0.5) / 1.5) - max(0.0, nl);
          outgoingLight += uSSS * wrap * diffuseColor.rgb * uKeyColor * 0.9 * max(skSSS, 0.0);
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `skin-${pimples ? 1 : 0}-${specMap ? 1 : 0}-${groom ? 1 : 0}`;
  return mat;
}
