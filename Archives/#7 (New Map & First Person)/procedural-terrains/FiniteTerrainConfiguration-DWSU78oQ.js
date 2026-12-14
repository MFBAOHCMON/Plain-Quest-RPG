import * as THREE from "three";
import { i as installSurfaceMaterialBackend, M as MINI_BEVEL_GLSL, P as PALETTE_UNIFORMS_GLSL, T as TERRAIN_COLOR_FUNCTIONS_GLSL, d as SURFACE_SAMPLE_GLSL, S as SURFACE_TEXTURE_UNIFORMS_GLSL, a as SURFACE_TEXTURE_FUNCTIONS_GLSL, n as normalizeTerrainSource } from "./TerrainSources-CbU_2sUT.js";
import { C as COMMON_UNIFORMS_GLSL, b as buildHeightGLSL, M as MANUAL_SURFACE_WEIGHTS_GLSL, f as fitNearBake, N as NOISE_GLSL, B as BIOME_GLSL, g as TERRAIN_HEIGHT_TEX_GLSL, c as NEAR_BAKE_BLOCK, h as CLIMATE_CACHE_BLOCK, i as TERRAIN_CLIMATE_CACHE_GLSL, j as INFINITE_CLIMATE_GLSL, e as IMPORTED_IMAGERY_ALBEDO_GLSL, I as INFINITE_FIELD_CACHE_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { a as DRY_CANYON_SURFACE_GLSL } from "./dryCanyon-BqOQWDus.js";
import { g as generateStackGLSL, d as defaultLegacyStack, M as MAX_LAYERS } from "./noiseStackCodegen-0ESotjGR.js";
import { a as SURFACE_TEXTURE_ROWS, b as SURFACE_TEXTURE_ROLE_COUNT } from "./SurfaceTextureRoles-tRGhAZXG.js";
import { D as DEFAULT_PARAMS, S as STYLE_DEFAULTS, M as MATERIAL_DEFAULTS, e as MATERIAL_FIELDS } from "./ProgramHealthGate-C9epuXyb.js";
const CLOUD_FOOTPRINT_GLSL = (
  /* glsl */
  `
uniform float uCloudSquare;

// footprint "distance" from the centre: Euclidean (disc) or Chebyshev (square)
float cloudFootprintDist(vec2 d) {
  return uCloudSquare > 0.5 ? max(abs(d.x), abs(d.y)) : length(d);
}

// clamp [t0,t1] to one axis slab |o + d t| <= R; false when the ray misses it
bool cloudFootprintAxis(float o, float d, float R, inout float t0, inout float t1) {
  if (abs(d) < 1e-8) return abs(o) <= R;
  float ta = (-R - o) / d;
  float tb = (R - o) / d;
  t0 = max(t0, min(ta, tb));
  t1 = min(t1, max(ta, tb));
  return true;
}

// Clamp the ray segment [t0,t1] to the footprint column (oc = ray origin XZ
// relative to the centre, dc = ray direction XZ). Returns false when the ray
// never crosses it. The caller still checks t1 <= t0.
bool cloudFootprintClip(vec2 oc, vec2 dc, inout float t0, inout float t1) {
  float R = uCloudRadius;
  if (uCloudSquare > 0.5) {
    if (!cloudFootprintAxis(oc.x, dc.x, R, t0, t1)) return false;
    return cloudFootprintAxis(oc.y, dc.y, R, t0, t1);
  }
  float A = dot(dc, dc);
  if (A <= 1e-8) return dot(oc, oc) <= R * R;
  float B = dot(oc, dc);
  float C = dot(oc, oc) - R * R;
  float disc = B * B - A * C;
  if (disc < 0.0) return false;
  float sq = sqrt(disc);
  t0 = max(t0, (-B - sq) / A);
  t1 = min(t1, (-B + sq) / A);
  return true;
}
`
);
const CLOUD_NOISE_GLSL = (
  /* glsl */
  `
#ifndef TERRAIN_LOOP_GUARD
#define TERRAIN_LOOP_GUARD
uniform int uLoopGuard;   // always 0: keeps the loops below as real loops
#endif

// --- 3D hash (Dave Hoskins) --------------------------------------------------
float cl_hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 cl_hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

// Stable spatial hash for the experimental chunk march (no temporal crawl).
float cl_ign(vec2 pix) {
  vec3 p = fract(vec3(pix.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

// --- quintic trilinear value noise -------------------------------------------
float cl_vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = cl_hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = cl_hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = cl_hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = cl_hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = cl_hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = cl_hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = cl_hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = cl_hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

// orthonormal rotation to decorrelate FBM octaves
const mat3 CL_ROT = mat3(
   0.00,  0.80,  0.60,
  -0.80,  0.36, -0.48,
  -0.60, -0.48,  0.64
);

// Base FBM value noise
float cl_fbm_base(vec3 p) {
  float amp = 0.5, sum = 0.0, norm = 0.0;
  #ifndef CLOUD_OCTAVES
  #define CLOUD_OCTAVES 5
  #endif
  for (int i = 0; i < CLOUD_OCTAVES + uLoopGuard; i++) {
    sum += amp * cl_vnoise(p);
    norm += amp;
    amp *= 0.5;
    p = CL_ROT * p * 2.02;
  }
  return sum / max(norm, 1e-4);
}

// Lighting probes do not affect the visible silhouette. Keep them deliberately
// smooth and cheap: three base octaves, no detail FBM, and no Worley erosion.
float cl_fbm_light(vec3 p) {
  float amp = 0.5, sum = 0.0, norm = 0.0;
  for (int i = 0; i < 3 + uLoopGuard; i++) {
    sum += amp * cl_vnoise(p);
    norm += amp;
    amp *= 0.5;
    p = CL_ROT * p * 2.02;
  }
  return sum / max(norm, 1e-4);
}

// Detail FBM value noise (compiled out if detail octaves is 0)
#if defined(CLOUD_DETAIL_OCTAVES) && CLOUD_DETAIL_OCTAVES > 0
float cl_fbm_detail(vec3 p) {
  float amp = 0.5, sum = 0.0, norm = 0.0;
  for (int i = 0; i < CLOUD_DETAIL_OCTAVES + uLoopGuard; i++) {
    sum += amp * cl_vnoise(p);
    norm += amp;
    amp *= 0.5;
    p = CL_ROT * p * 2.02;
  }
  return sum / max(norm, 1e-4);
}
#endif

// Worley / cellular noise (F1) over a fixed 3×3×3 neighbourhood — returns the
// distance to the nearest feature point. Used to erode wispy cloud edges.
float cl_worley(vec3 p) {
  vec3 id = floor(p);
  vec3 f = fract(p);
  float md = 1.0;
  for (int z = -1; z <= 1 + uLoopGuard; z++)
  for (int y = -1; y <= 1 + uLoopGuard; y++)
  for (int x = -1; x <= 1 + uLoopGuard; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = cl_hash33(id + g);
    vec3 r = g + o - f;
    md = min(md, dot(r, r));
  }
  return sqrt(md);
}

uniform float uCloudNoiseType; // 0 = soft, 1 = billowy, 2 = wispy

vec3 cl_formationPoint(vec3 p) {
  return uCloudNoiseType > 1.5 ? p * vec3(0.55, 1.7, 1.4) : p;
}

float cl_formationBase(vec3 p, float base) {
  float result = base;
  if (uCloudNoiseType > 1.5) {
    float fibers = cl_vnoise(p * vec3(0.65, 2.4, 1.6) + 19.7);
    // Keep coverage centred on the common field; wisps stay thin through
    // their vertical profile and opacity rather than losing the whole layer.
    result = base + 0.04 - 0.08 * smoothstep(0.25, 0.75, fibers);
  } else if (uCloudNoiseType > 0.5) {
    // One initialized return value avoids ANGLE/FXC's branch-return warning.
    float billows = 0.67 - abs(cl_vnoise(p * 1.5 + 13.7) - 0.5) * 1.4;
    result = mix(base, billows, 0.65);
  }
  return result;
}
`
);
const CLOUD_FIELD_GLSL = (
  /* glsl */
  `
uniform float uCloudCoverage;     // 0..1, higher = more cloud
uniform float uCloudSoftness;
uniform float uCloudScale;        // pre-scaled large-shape frequency
uniform float uCloudDetailScale;
uniform float uCloudDetailStrength;
uniform float uCloudErosionScale;
uniform float uCloudErosionStrength;
uniform float uCloudExtinction;   // optical-depth gain (folds in cloudDensity)
uniform float uCloudLightAbsorption;
uniform float uCloudShadowStrength;
uniform float uCloudScattering;
uniform vec3  uCloudColor;
uniform vec3  uCloudShadowColor;
uniform vec3  uCloudDirectLight;
uniform vec3  uCloudAmbientTop;
uniform vec3  uCloudAmbientBottom;
uniform vec3  uCloudGroundBounce;
uniform float uCloudAtmosphereInfluence;
uniform float uCloudSunResponse;
uniform float uCloudAmbientResponse;
uniform float uCloudSilverLining;
uniform vec3  uCloudWind;          // domain drift vector (already × speed)
uniform vec3  uCloudNoiseOffset;   // accumulated noise-space offset for rebasing
uniform vec3  uCloudVariationOffset;
uniform vec3  uCloudDomainOrigin;  // world-space origin subtracted before domain rotation
uniform float uCloudRotation;      // domain rotation angle (radians)
uniform float uCloudTime;
uniform float uCloudSelfShadow;    // 0/1 toggle
uniform vec3  uCloudSunDir;        // normalized, surface -> sun
uniform float uCloudStepScale;     // 0.4..1 — distance LOD on the primary march
uniform float uCloudEvolve;        // noise-space units/sec: scroll through the
                                   // field so clouds FORM / MORPH / DISSIPATE in
                                   // place instead of only translating (wind).

// rotate the sample domain slowly around the up (Y) axis (seamless — no UVs)
vec3 cl_domain(vec3 P) {
  float c = cos(uCloudRotation), s = sin(uCloudRotation);
  return vec3(c * P.x + s * P.z, P.y, -s * P.x + c * P.z);
}

// cloud coverage fraction in [0,1] from the 3D noise stack at a domain point
// (BEFORE altitude falloff — each shader applies its own).
float cloudShape(vec3 q) {
  vec3 drift = uCloudWind * uCloudTime;
  // Evolution: scroll the sample point along a 3rd noise axis over time. Because
  // the field is genuinely 3D, moving the sampled slice makes the 2D cloud
  // pattern continuously re-form and dissipate (NOT just slide like wind does).
  // The falloff in cloudDensity uses the REAL altitude, so this only morphs the
  // shape — it never moves the shell.
  float evoT = uCloudTime * uCloudEvolve;
  vec3 baseP = q * uCloudScale + uCloudNoiseOffset + uCloudVariationOffset
    + drift + vec3(0.0, evoT, 0.0);
  baseP = cl_formationPoint(baseP);
  // coverage: higher slider -> lower threshold -> more cloud
  float threshold = 1.0 - uCloudCoverage;
  float soft = max(uCloudSoftness, 0.06);
  float base = cl_formationBase(baseP, cl_fbm_base(baseP));

  // Soft base coverage from the LARGE-scale shape first. This is the smooth
  // volume; detail/erosion below are folded in only across the transition band
  // so raw high-frequency noise never maps straight to opacity (that direct
  // mapping was the source of the salt-and-pepper grain, and it compounded when
  // a ray crossed several cloud masses).
  float cov = smoothstep(threshold, threshold + soft, base);
  if (cov <= 0.0) return 0.0;

  // Edge mask: ~1 across the soft transition band, ~0 in solid cores and in
  // clear sky (cov*(1-cov) peaks at cov=0.5). Detail and erosion act ONLY here,
  // so cloud cores stay smooth, clear sky stays empty, and the wisps live on the
  // edges where they read as shape variation rather than visible pixels.
  float edge = 4.0 * cov * (1.0 - cov);

  // Smaller features churn faster than the large masses → "boiling" edges. The
  // detail/erosion octaves get their own, quicker evolution offset.
  float evoD = uCloudTime * uCloudEvolve * 2.5;
  float carve = 0.0;
  // carve only acts through edge, which is exactly 0 in solid cores
  // (cov == 1): skip the detail FBM and the 27-cell Worley there.
  if (edge > 0.0) {
  #if defined(CLOUD_DETAIL_OCTAVES) && CLOUD_DETAIL_OCTAVES > 0
  // centered (detail - 0.5): redistributes density instead of biasing brightness
  float detailRatio = uCloudDetailScale / max(uCloudScale, 1e-6);
  float detail = cl_fbm_detail(q * uCloudDetailScale
    + (uCloudNoiseOffset + uCloudVariationOffset) * detailRatio
    + drift * 1.7 + vec3(0.0, evoD, 0.0));
  carve += (detail - 0.5) * uCloudDetailStrength;
  #endif
  #if defined(CLOUD_USE_EROSION) && CLOUD_USE_EROSION > 0
  float erosionRatio = uCloudErosionScale / max(uCloudScale, 1e-6);
  float ero = cl_worley(q * uCloudErosionScale
    + (uCloudNoiseOffset + uCloudVariationOffset) * erosionRatio
    + vec3(0.0, evoD, 0.0));
  carve -= ero * uCloudErosionStrength;
  #endif
  }

  float dens = clamp(cov + carve * edge, 0.0, 1.0);
  // final soft ease so density ramps in gently — never a binary threshold
  return dens * dens * (3.0 - 2.0 * dens) * (uCloudNoiseType > 1.5 ? 0.62 : 1.0);
}

float cloudShapeForLight(vec3 q) {
  vec3 drift = uCloudWind * uCloudTime;
  float evoT = uCloudTime * uCloudEvolve;
  vec3 baseP = q * uCloudScale + uCloudNoiseOffset + uCloudVariationOffset
    + drift + vec3(0.0, evoT, 0.0);
  baseP = cl_formationPoint(baseP);
  float threshold = 1.0 - uCloudCoverage;
  float soft = max(uCloudSoftness, 0.08);
  float base = cl_formationBase(baseP, cl_fbm_light(baseP));
  float cov = smoothstep(threshold, threshold + soft, base);
  return cov * cov * (3.0 - 2.0 * cov) * (uCloudNoiseType > 1.5 ? 0.62 : 1.0);
}
`
);
const CLOUD_VOLUME_GLSL = (
  /* glsl */
  `
uniform float uCloudInner;        // inner shell radius (world units)
uniform float uCloudOuter;        // outer shell radius (world units)

// Cloud fraction + normalized layer height at a planet-local world position.
// Returning both avoids a second length(P) in the primary lighting loop.
vec2 cloudSample(vec3 P) {
  float r = length(P);
  float hf = (r - uCloudInner) / max(uCloudOuter - uCloudInner, 1e-3);
  if (hf <= 0.0 || hf >= 1.0) return vec2(0.0, clamp(hf, 0.0, 1.0));
  float fall = smoothstep(0.0, 0.18, hf) * (1.0 - smoothstep(0.78, 1.0, hf));
  if (uCloudNoiseType > 1.5) fall = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.30, 0.62, hf));
  return vec2(cloudShape(cl_domain(P)) * fall, hf);
}

float cloudDensity(vec3 P) {
  return cloudSample(P).x;
}

float cl_sunVisibility(vec3 P, float cloudHeight) {
  float r = mix(uCloudInner, uCloudOuter, clamp(cloudHeight, 0.0, 1.0));
  float localSun = dot(P, uCloudSunDir) / max(r, 1e-3);
  return smoothstep(-0.08, 0.05, localSun);
}

float cloudDensityForLight(vec3 P) {
  float r = length(P);
  float hf = (r - uCloudInner) / max(uCloudOuter - uCloudInner, 1e-3);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  float fall = smoothstep(0.0, 0.18, hf) * (1.0 - smoothstep(0.78, 1.0, hf));
  if (uCloudNoiseType > 1.5) fall = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.30, 0.62, hf));
  return cloudShapeForLight(cl_domain(P)) * fall;
}

// ray vs sphere centered at the origin; returns (tNear, tFar), tNear > tFar
// means no intersection. ro/rd in planet-local world space, rd normalized.
vec2 cl_raySphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(1.0, -1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

// soft secondary lighting toward the sun for self-shadowing
float cl_lightTransmittance(vec3 P) {
  float span = uCloudOuter - uCloudInner;
#if defined(CLOUD_LIGHT_MODE) && CLOUD_LIGHT_MODE == 1
  // cheap 2-tap analytic shadow: probe density toward the sun at two fixed
  // offsets and fold into a single Beer term (no secondary march loop). The
  // 0.65 span factor matches the marched path's effective optical depth so
  // cloud brightness stays consistent with the full-march mode.
  float d0 = cloudDensityForLight(P + uCloudSunDir * span * 0.12);
  float d1 = cloudDensityForLight(P + uCloudSunDir * span * 0.40);
  float dsum = d0 * 0.65 + d1 * 0.35;
  return exp(-dsum * span * 0.65 * uCloudExtinction * uCloudLightAbsorption);
#else
  float stepLen = span / float(CLOUD_LIGHT_STEPS) * 0.65;
  float dsum = 0.0;
  vec3 sp = P;
  for (int i = 0; i < CLOUD_LIGHT_STEPS + uLoopGuard; i++) {
    sp += uCloudSunDir * stepLen;
    dsum += cloudDensityForLight(sp);
  }
  return exp(-dsum * stepLen * uCloudExtinction * uCloudLightAbsorption);
#endif
}
`
);
const CLOUD_SLAB_GLSL = (
  /* glsl */
  `
uniform float uCloudBottom;       // slab bottom world Y
uniform float uCloudTop;          // slab top world Y
uniform float uCloudRadius;       // horizontal fade radius
uniform float uCloudFar;          // clamp marched distance (horizon bound)
uniform vec3  uCloudCenter;       // board center (xz used)
${CLOUD_FOOTPRINT_GLSL}

vec2 cloudSample(vec3 P) {
  float hf = (P.y - uCloudBottom) / max(uCloudTop - uCloudBottom, 1e-3);
  if (hf <= 0.0 || hf >= 1.0) return vec2(0.0, clamp(hf, 0.0, 1.0));
  float fall = smoothstep(0.0, 0.18, hf) * (1.0 - smoothstep(0.78, 1.0, hf));
  if (uCloudNoiseType > 1.5) fall = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.30, 0.62, hf));
  float rad = cloudFootprintDist(P.xz - uCloudCenter.xz);
  float edge = 1.0 - smoothstep(uCloudRadius * 0.65, uCloudRadius, rad);
  if (edge <= 0.0) return vec2(0.0, hf);
  return vec2(cloudShape(cl_domain(P - uCloudDomainOrigin)) * fall * edge, hf);
}
float cloudDensity(vec3 P) {
  return cloudSample(P).x;
}
float cl_sunVisibility(vec3 P, float cloudHeight) {
  return smoothstep(-0.08, 0.08, uCloudSunDir.y);
}
float cloudDensityForLight(vec3 P) {
  float hf = (P.y - uCloudBottom) / max(uCloudTop - uCloudBottom, 1e-3);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  float fall = smoothstep(0.0, 0.18, hf) * (1.0 - smoothstep(0.78, 1.0, hf));
  if (uCloudNoiseType > 1.5) fall = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.30, 0.62, hf));
  float rad = cloudFootprintDist(P.xz - uCloudCenter.xz);
  float edge = 1.0 - smoothstep(uCloudRadius * 0.65, uCloudRadius, rad);
  return cloudShapeForLight(cl_domain(P - uCloudDomainOrigin)) * fall * max(edge, 0.0);
}



float cl_lightTransmittance(vec3 P) {
  float span = uCloudTop - uCloudBottom;
#if defined(CLOUD_LIGHT_MODE) && CLOUD_LIGHT_MODE == 1
  // cheap 2-tap analytic shadow (see the spherical shader for rationale)
  float d0 = cloudDensityForLight(P + uCloudSunDir * span * 0.12);
  float d1 = cloudDensityForLight(P + uCloudSunDir * span * 0.40);
  float dsum = d0 * 0.65 + d1 * 0.35;
  return exp(-dsum * span * 0.65 * uCloudExtinction * uCloudLightAbsorption);
#else
  float stepLen = span / float(CLOUD_LIGHT_STEPS) * 0.65;
  float dsum = 0.0;
  vec3 sp = P;
  for (int i = 0; i < CLOUD_LIGHT_STEPS + uLoopGuard; i++) {
    sp += uCloudSunDir * stepLen;
    dsum += cloudDensityForLight(sp);
  }
  return exp(-dsum * stepLen * uCloudExtinction * uCloudLightAbsorption);
#endif
}
`
);
const REALISTIC_MAX_STEPS = 128;
const COMMON_GLSL = (
  /* glsl */
  `
#ifndef PI
#define PI 3.141592653589793
#endif

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

float remap(float v, float a, float b, float c, float d) {
  return c + (v - a) / max(b - a, 1e-5) * (d - c);
}

float phaseHG(float mu, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// ray / sphere at the origin: (tNear, tFar); tNear > tFar means miss.
// Factored radial difference keeps metre-scale clearance on large planets.
vec2 raySphere(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd);
  float eyeRadius = length(ro);
  float c = (eyeRadius - r) * (eyeRadius + r);
  float h = b * b - c;
  if (h < 0.0) return vec2(1e20, -1e20);
  h = sqrt(h);
  float q = -b - (b < 0.0 ? -h : h);
  float other = abs(q) > 1e-20 ? c / q : -b;
  return vec2(min(q, other), max(q, other));
}
`
);
const NOISE_VOLUME_FRAGMENT = (
  /* glsl */
  `
precision highp float;
uniform float uLayer;
uniform float uSize;

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float worleyTile(vec3 p, float F) {
  vec3 q = p * F;
  vec3 i = floor(q);
  vec3 f = fract(q);
  float d = 1.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = hash33(mod(i + g, F) + 13.7);
    vec3 r = g + o - f;
    d = min(d, dot(r, r));
  }
  return 1.0 - clamp(sqrt(d), 0.0, 1.0);
}

float gradTile(vec3 p, float F) {
  vec3 q = p * F;
  vec3 i = floor(q);
  vec3 f = fract(q);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(c) dot(hash33(mod(i + c, F)) * 2.0 - 1.0, f - c)
  float v000 = G(vec3(0.0, 0.0, 0.0)), v100 = G(vec3(1.0, 0.0, 0.0));
  float v010 = G(vec3(0.0, 1.0, 0.0)), v110 = G(vec3(1.0, 1.0, 0.0));
  float v001 = G(vec3(0.0, 0.0, 1.0)), v101 = G(vec3(1.0, 0.0, 1.0));
  float v011 = G(vec3(0.0, 1.0, 1.0)), v111 = G(vec3(1.0, 1.0, 1.0));
  #undef G
  return mix(mix(mix(v000, v100, u.x), mix(v010, v110, u.x), u.y),
             mix(mix(v001, v101, u.x), mix(v011, v111, u.x), u.y), u.z);
}

float worleyFbm(vec3 p, float F) {
  return worleyTile(p, F) * 0.625 + worleyTile(p, F * 2.0) * 0.25 + worleyTile(p, F * 4.0) * 0.125;
}

void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uSize;
  float perlin = gradTile(p, 4.0) + 0.5 * gradTile(p, 8.0) + 0.25 * gradTile(p, 16.0);
  perlin = clamp(0.5 + perlin * 0.75, 0.0, 1.0);
  float w1 = worleyFbm(p, 4.0);
  // Perlin dilated by Worley: billowy cells with connected bodies
  float pw = clamp((perlin - (w1 - 1.0)) / (2.0 - w1), 0.0, 1.0);
  float low = w1 * 0.625 + worleyFbm(p, 8.0) * 0.25 + worleyFbm(p, 16.0) * 0.125;
  gl_FragColor = vec4(low, pw, 0.0, 1.0);
}
`
);
const WEATHER_NOISE_GLSL = (
  /* glsl */
  `
precision highp float;
uniform vec3 uSeedOffset;
uniform float uWeatherTime;
uniform float uFaceSize;
uniform int uLoopGuard;

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx) * 2.0 - 1.0;
}

float gnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float va = dot(hash33(i), f);
  float vb = dot(hash33(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
  float vc = dot(hash33(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
  float vd = dot(hash33(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
  float ve = dot(hash33(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
  float vf = dot(hash33(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
  float vg = dot(hash33(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
  float vh = dot(hash33(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(va, vb, u.x), mix(vc, vd, u.x), u.y),
             mix(mix(ve, vf, u.x), mix(vg, vh, u.x), u.y), u.z);
}

const mat3 OCT_ROT = mat3( 0.00,  0.80,  0.60,
                          -0.80,  0.36, -0.48,
                          -0.60, -0.48,  0.64);

float fbmN(vec3 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6 + uLoopGuard; i++) {
    if (i >= oct) break;
    s += a * gnoise(p);
    n += a;
    a *= 0.52;
    p = OCT_ROT * p * 2.03;
  }
  return s / n;
}

// warped field + frontal bands; t = weather time, e = evolution axis
float weatherField(vec3 p, float t, vec3 e) {
  vec3 q = vec3(fbmN(p * 0.55 + e * t, 3),
                fbmN(p * 0.55 + vec3(5.2, 1.3, 0.0) - e * t, 3),
                fbmN(p * 0.55 + vec3(2.8, 7.7, 0.0) + e * (t * 0.7), 3));
  vec3 pw = p + q * 3.2;
  float f = fbmN(pw + e * (t * 0.3), 6);
  float fb = 1.0 - abs(fbmN(pw * 0.7 + vec3(19.1, 7.3, 3.9) - e * (t * 0.2), 5)) * 5.5;
  return 0.47 + f * 1.6 + max(fb, 0.0) * 0.2;
}
`
);
const WEATHER_CUBE_FRAGMENT = (
  /* glsl */
  `
${WEATHER_NOISE_GLSL}
uniform float uFace;
uniform float uCloudScale;

vec3 faceDir(float face, vec2 st) {
  if (face < 0.5) return vec3(1.0, -st.y, -st.x);
  if (face < 1.5) return vec3(-1.0, -st.y, st.x);
  if (face < 2.5) return vec3(st.x, 1.0, st.y);
  if (face < 3.5) return vec3(st.x, -1.0, -st.y);
  if (face < 4.5) return vec3(st.x, -st.y, 1.0);
  return vec3(-st.x, -st.y, -1.0);
}

void main() {
  vec2 st = gl_FragCoord.xy / uFaceSize * 2.0 - 1.0;
  vec3 d = normalize(faceDir(uFace, st));
  // systems are stretched east-west (zonal flow)
  vec3 p = d * uCloudScale * vec3(1.0, 1.7, 1.0) + uSeedOffset * 0.37;
  float v = weatherField(p, uWeatherTime, vec3(0.0, 0.0, 1.0));
  // Hadley / Ferrel circulation: cloudy ITCZ and storm tracks, clear highs
  float lat = asin(clamp(d.y, -1.0, 1.0));
  v += cos(lat * 6.0) * 0.05;
  // cloud type: tall convective cells (tropics) vs flat stratiform decks
  float type = clamp(0.45 + gnoise(p * 1.6 + 31.0) * 1.3 + (1.0 - abs(d.y)) * 0.25 - 0.12, 0.0, 1.0);
  gl_FragColor = vec4(clamp(v, 0.0, 1.0), type, 0.0, 1.0);
}
`
);
const WEATHER_FLAT_FRAGMENT = (
  /* glsl */
  `
${WEATHER_NOISE_GLSL}
uniform vec2 uWindowCenter;   // field-space centre of the baked window
uniform float uWindowHalf;    // half width (world units)
uniform float uCloudScale;    // weather frequency per world unit

void main() {
  vec2 st = gl_FragCoord.xy / uFaceSize * 2.0 - 1.0;
  vec2 F = uWindowCenter + st * uWindowHalf;
  vec3 p = vec3(F.x, 0.0, F.y) * uCloudScale + uSeedOffset * 0.37;
  // the field evolves through the axis normal to the plane
  float v = weatherField(p, uWeatherTime, vec3(0.0, 1.0, 0.0));
  float type = clamp(0.45 + gnoise(p * 1.6 + 31.0) * 1.3 + 0.01, 0.0, 1.0);
  gl_FragColor = vec4(clamp(v, 0.0, 1.0), type, 0.0, 1.0);
}
`
);
const REALISTIC_CLOUD_VERTEX = (
  /* glsl */
  `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
);
const REALISTIC_CLOUD_FIELD_GLSL = (
  /* glsl */
  `
precision highp float;
precision highp sampler3D;
${COMMON_GLSL}

varying vec3 vWorldPos;

uniform int uLoopGuard;
uniform highp sampler3D uCloudNoise;     // Worley fbm (r) + Perlin-Worley (g)
uniform highp sampler3D uCloudErosion;   // Worley fbm alone (detail taps)
uniform float uWeatherBlend;
uniform float uCloudShapeFreq;
uniform float uCloudDetailFreq;
uniform float uCloudCellFreq;
uniform vec3  uCloudWind;
uniform vec3  uCloudVariationOffset;
uniform float uCloudNoiseType; // 0 = soft, 1 = billowy, 2 = wispy
uniform float uCloudCoverage;
uniform float uCloudSoftness;
uniform float uCloudDensity;
uniform float uCloudDetail;
uniform float uCloudTowering;
uniform float uCloudShear;
uniform float uCloudBottom;
uniform float uCloudTop;
uniform float uCloudSilver;
uniform vec3  uCloudColor;      // sRGB albedo tint
uniform vec3  uCloudSkyTint;    // sRGB tint of the sky-lit (ambient) part
uniform float uCloudSteps;
uniform float uExposure;

uniform vec3 uSunDir;
uniform vec3 uSunLight;         // linear sun irradiance (HDR)
uniform vec3 uSkyTop;           // linear sky irradiance above / below the layer
uniform vec3 uSkyBottom;

uniform sampler2D tSceneDepth;
uniform vec2 uDepthResolution;
uniform mat4 uProjectionMatrixInverse;
uniform mat4 uViewMatrixInverse;
uniform float uDepthBias;
uniform float uUseDepth;

#ifdef CLOUD_PLANET
uniform samplerCube uWeatherMap;
uniform samplerCube uWeatherMapNext;
uniform vec2 uCloudRotCS;       // drift rotation around the pole (cos, sin)
uniform float uGroundRadius;    // sea level radius
#else
uniform sampler2D uWeatherMap;
uniform sampler2D uWeatherMapNext;
uniform vec2 uFieldShift;       // accumulated wind drift: field = world - shift
uniform vec2 uWeatherCenter;    // field-space centre of the baked window
uniform float uWeatherInvSpan;  // 1 / window width
uniform float uWeatherSize;     // weather map texels per side
uniform vec2 uShearDir;         // downwind direction (XZ)
uniform vec2 uCloudCenter;      // XZ centre of the cloud disc
uniform float uCloudRadius;
uniform float uCloudFar;
${CLOUD_FOOTPRINT_GLSL}
#endif

// 0..1 cloud cover from the weather field and the coverage slider
float cloudCover(vec4 w) {
  float cut = 1.0 - uCloudCoverage;
  float soft = max(uCloudSoftness, 0.01);
  return smoothstep(cut - soft * 0.15, cut + soft + 0.05, w.r);
}

// Vertical extent of the cloud types as fractions of the layer: x / y base
// ramp, z / w top ramp. Stratiform decks stay low and flat, cumulus are as
// tall as wide, cumulonimbus fill the layer; dense cores build higher than
// their fringes, which shapes domes.
vec4 cloudGradient(float type, float cov) {
  float tt = sat(type * (0.4 + 1.2 * uCloudTowering));
  float top = mix(0.3, 1.0, sat(tt * 0.75 + cov * 0.45));
  if (uCloudNoiseType > 1.5) top *= 0.6;
  else if (uCloudNoiseType > 0.5) top = mix(top, 1.0, 0.25);
  return vec4(0.0, 0.07, top * mix(0.3, 0.15, tt), top);
}

// per-cell tower heights (w.w = column noise)
vec4 cloudColumnGradient(vec4 w) {
  vec4 g = cloudGradient(w.y, w.x);
  float tt = sat(w.y * (0.4 + 1.2 * uCloudTowering));
  g.w = min(g.w * mix(1.0, mix(0.62, 1.18, w.w), 0.3 + 0.7 * tt), 1.0);
  g.z = min(g.z, g.w * 0.8);
  return g;
}

float cloudProfile(float hf, vec4 g) {
  return smoothstep(g.x, g.y, hf) * (1.0 - smoothstep(g.z, g.w, hf));
}

#ifdef CLOUD_PLANET
vec3 cloudRotate(vec3 d) {
  return vec3(d.x * uCloudRotCS.x - d.z * uCloudRotCS.y, d.y, d.x * uCloudRotCS.y + d.z * uCloudRotCS.x);
}

// Zonal wind shear: the upper part of a cloud is carried downstream, so
// towers lean. Trade-wind easterlies in the tropics, westerlies at mid
// latitudes.
vec3 shearOffset(vec3 d, float hf) {
  float lat = abs(d.y);
  float s = mix(-1.0, 1.0, smoothstep(0.42, 0.58, lat)) * (1.0 - smoothstep(0.85, 0.97, lat));
  return vec3(-d.z, 0.0, d.x) * (s * uCloudShear * hf);
}

vec4 weatherRotated(vec3 dr) {
  return mix(textureLod(uWeatherMap, dr, 0.0), textureLod(uWeatherMapNext, dr, 0.0), uWeatherBlend);
}

vec3 cloudUp(vec3 p) { return normalize(p); }

float heightFrac(vec3 p) {
  return (length(p) - uCloudBottom) / (uCloudTop - uCloudBottom);
}

// weather at p: x cover, y type, z unused, w column noise (-1 = not fetched)
vec4 cloudWeather(vec3 p, float hf) {
  vec3 d = normalize(p);
  vec4 w = weatherRotated(cloudRotate(d + shearOffset(d, hf)));
  return vec4(cloudCover(w), w.g, 0.0, -1.0);
}

vec4 cloudWeatherLight(vec3 p, float hf) {
  vec4 w = cloudWeather(p, hf);
  w.w = 0.5;
  return w;
}

// position of the billow noise (the billows ride a little of the shear)
vec3 billowPos(vec3 p, float hf) {
  float r = length(p);
  vec3 d = p / r;
  return cloudRotate(d + shearOffset(d, 0.3) * hf) * r;
}

// per-column tower height noise: sampled at the base radius so it is
// constant up a column
float columnNoise(vec3 p, float hf) {
  vec3 d = normalize(p);
  return textureLod(uCloudNoise, cloudRotate(d + shearOffset(d, hf)) * uCloudBottom * uCloudCellFreq + uCloudWind * 0.2 + uCloudVariationOffset, 0.0).r;
}

// direct sun reaching p: planet shadow with a soft penumbra and reddening
// toward the terminator (stands in for the transmittance LUT)
vec3 sunIrradiance(vec3 p) {
  float r = length(p);
  float mu = dot(p / r, uSunDir);
  float muH = -sqrt(max(1.0 - (uGroundRadius * uGroundRadius) / (r * r), 0.0));
  float lit = smoothstep(muH - 0.035, muH + 0.012, mu);
  float air = min(1.0 / max(mu - muH + 0.02, 0.02), 25.0);
  return uSunLight * lit * exp(-vec3(0.06, 0.14, 0.32) * air * 0.35);
}

vec3 skyIrradiance(vec3 p, float hf) {
  float mu = dot(normalize(p), uSunDir);
  float day = smoothstep(-0.22, 0.35, mu);
  return mix(uSkyBottom, uSkyTop, sat(hf)) * day + vec3(0.004, 0.005, 0.008) * 6.0;
}
#else
vec3 cloudUp(vec3 p) { return vec3(0.0, 1.0, 0.0); }

float heightFrac(vec3 p) {
  return (p.y - uCloudBottom) / (uCloudTop - uCloudBottom);
}

// Cubic B-spline reconstruction from four bilinear taps. Bilinear leaves a
// crease at every texel edge; the coverage threshold amplifies it, and since
// the cover is the same at every height each crease shows as a vertical
// streak on the cloud sides.
vec4 weatherBSpline(sampler2D tex, vec2 uv) {
  vec2 st = uv * uWeatherSize - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (-f3 + 3.0 * f2 - 3.0 * f + 1.0) / 6.0;
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = 1.0 - g0;
  vec2 h0 = (i - 0.5 + w1 / g0) / uWeatherSize;
  vec2 h1 = (i + 1.5 + w3 / g1) / uWeatherSize;
  return g0.y * (g0.x * textureLod(tex, h0, 0.0) + g1.x * textureLod(tex, vec2(h1.x, h0.y), 0.0))
       + g1.y * (g0.x * textureLod(tex, vec2(h0.x, h1.y), 0.0) + g1.x * textureLod(tex, h1, 0.0));
}

vec4 weatherAt2D(vec2 F) {
  vec2 uv = (F - uWeatherCenter) * uWeatherInvSpan + 0.5;
  return mix(weatherBSpline(uWeatherMap, uv), weatherBSpline(uWeatherMapNext, uv), uWeatherBlend);
}

// the clouds fade out toward the edge of the disc over the board
float edgeFade(vec3 p) {
  float d = cloudFootprintDist(p.xz - uCloudCenter) / max(uCloudRadius, 1.0);
  return 1.0 - smoothstep(0.72, 1.0, d);
}

// bilinear weather for the light march (a coarse lookup is enough there)
vec2 weatherWarp(vec3 p) {
  // A weather map is 2D. Warp it with a genuinely 3D field so the edges of
  // thick clouds round off at each height instead of forming vertical walls.
  vec2 n = textureLod(uCloudNoise, p * uCloudShapeFreq * 0.7
    + uCloudVariationOffset + uCloudWind * 0.35, 0.0).rg;
  return (n - vec2(0.65, 0.55)) * (0.35 / max(uCloudShapeFreq, 1e-6));
}

vec4 cloudWeatherLight(vec3 p, float hf) {
  vec2 F = p.xz - uFieldShift - uShearDir * (uCloudShear * hf);
  F += weatherWarp(p);
  vec2 uv = (F - uWeatherCenter) * uWeatherInvSpan + 0.5;
  vec4 w = mix(textureLod(uWeatherMap, uv, 0.0), textureLod(uWeatherMapNext, uv, 0.0), uWeatherBlend);
  return vec4(cloudCover(w) * edgeFade(p), w.g, 0.0, 0.5);
}

vec4 cloudWeather(vec3 p, float hf) {
  vec2 F = p.xz - uFieldShift;
  F += weatherWarp(p);
  vec4 w = weatherAt2D(F - uShearDir * (uCloudShear * hf));
  return vec4(cloudCover(w) * edgeFade(p), w.g, 0.0, -1.0);
}

vec3 billowPos(vec3 p, float hf) {
  vec2 F = p.xz - uFieldShift - uShearDir * (uCloudShear * 0.3 * hf);
  return vec3(F.x, p.y, F.y);
}

float columnNoise(vec3 p, float hf) {
  vec2 F = p.xz - uFieldShift - uShearDir * (uCloudShear * hf);
  return textureLod(uCloudNoise, vec3(F.x, uCloudBottom, F.y) * uCloudCellFreq + uCloudWind * 0.2 + uCloudVariationOffset, 0.0).r;
}

vec3 sunIrradiance(vec3 p) { return uSunLight; }

vec3 skyIrradiance(vec3 p, float hf) {
  return mix(uSkyBottom, uSkyTop, sat(hf)) + vec3(0.004, 0.005, 0.008) * 6.0;
}
#endif

#define TOP_JITTER 0.09

// Density at height fraction hf of column g / cover cov; pr = billow position.
float cloudShape(vec3 pr, float hf, vec4 g, float cov, float detail) {
  if (hf <= 0.0 || hf >= 1.0 || hf >= g.w + 1.1 * TOP_JITTER) return 0.0;
  vec3 noisePoint = pr * uCloudShapeFreq + uCloudWind * 0.35 + uCloudVariationOffset;
  if (uCloudNoiseType > 1.5) noisePoint *= vec3(0.55, 1.7, 1.4);
  else if (uCloudNoiseType > 0.5) noisePoint *= 0.75;
  vec2 n = textureLod(uCloudNoise, noisePoint, 0.0).rg;
  // The billows move the top ramp: per-column top heights alone have no
  // vertical structure, and seen from the side they read as vertical
  // streaks running down the whole body. The flat bases stay flat.
  float hTop = hf + (n.x - 0.55) * (2.0 * TOP_JITTER);
  float prof = smoothstep(g.x, max(g.y, 0.12), hf) * (1.0 - smoothstep(max(g.z, g.w * 0.4), g.w, hTop));
  if (prof <= 0.0) return 0.0;
  float base = sat(remap(n.y, mix(0.24, 0.38, n.x), 0.82, 0.0, 1.0));
  if (uCloudNoiseType > 1.5) base = pow(base, 1.35);
  else if (uCloudNoiseType > 0.5) base = mix(base, 0.35 + 0.65 * smoothstep(0.25, 0.75, n.x), 0.55);
  // profile BEFORE the coverage remap: each column gets its own top height
  // (cauliflower tops); coverage thresholds the billows so system fringes
  // break into cumulus fields and turn translucent
  float dens = sat(remap(base * prof, 1.0 - cov, 1.0, 0.0, 1.0)) * cov;
  if (uCloudNoiseType > 1.5) dens *= 0.62;
  if (detail <= 0.0 || dens <= 0.0) return dens;
  // erosion: wispy bottoms, billowy tops
  float hfb = textureLod(uCloudErosion, pr * uCloudDetailFreq + uCloudWind + uCloudVariationOffset, 0.0).r;
  float m = mix(hfb, 1.0 - hfb, sat(hf * 4.0));
  return sat(remap(dens, m * 0.8 * uCloudDetail * detail, 1.0, 0.0, 1.0));
}

float cloudDensityAt(vec3 p, float detail) {
  float hf = heightFrac(p);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  vec4 w = cloudWeather(p, hf);
  if (w.x <= 0.01) return 0.0;
  w.w = columnNoise(p, hf);
  return cloudShape(billowPos(p, hf), hf, cloudColumnGradient(w), w.x, detail);
}
`
);
const REALISTIC_CLOUD_FRAGMENT = (
  /* glsl */
  `
${REALISTIC_CLOUD_FIELD_GLSL}

vec3 reconstructWorldPosition(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjectionMatrixInverse * clip;
  view.xyz /= view.w;
  return (uViewMatrixInverse * vec4(view.xyz, 1.0)).xyz;
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);
  float thick = uCloudTop - uCloudBottom;

  // ---- the layer segment [t0, t1] along the ray
  float t0 = 0.0, t1 = -1.0;
#ifdef CLOUD_PLANET
  float camR = length(ro);
  vec2 tOut = raySphere(ro, rd, uCloudTop);
  vec2 tIn = raySphere(ro, rd, uCloudBottom);
  bool hitsIn = tIn.x < tIn.y && tIn.x > 0.0;
  if (tOut.x < tOut.y && tOut.y > 0.0) {
    if (camR > uCloudTop)          { t0 = tOut.x; t1 = hitsIn ? tIn.x : tOut.y; }
    else if (camR > uCloudBottom)  { t0 = 0.0;    t1 = hitsIn ? tIn.x : tOut.y; }
    else                           { t0 = tIn.y;  t1 = tOut.y; }
  }
  // the sea sphere occludes the layer even where nothing wrote depth
  vec2 tg = raySphere(ro, rd, uGroundRadius);
  if (tg.x < tg.y && tg.x > 0.0) t1 = min(t1, tg.x);
#else
  if (abs(rd.y) < 1e-5) {
    if (ro.y > uCloudBottom && ro.y < uCloudTop) { t0 = 0.0; t1 = uCloudFar; }
  } else {
    float ta = (uCloudBottom - ro.y) / rd.y;
    float tb = (uCloudTop - ro.y) / rd.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), uCloudFar);
  }
  // clamp to the cloud footprint (zero cover past it)
  if (!cloudFootprintClip(ro.xz - uCloudCenter, rd.xz, t0, t1)) discard;
#endif
  if (t1 <= t0) discard;

  // The unclipped segment sets the sample lattice; the opaque scene only
  // shortens it (redistributing samples per pixel would make the field jump
  // at terrain silhouettes).
  float segLen = t1 - t0;
  float tEnd = t1;
  vec2 depthUv = gl_FragCoord.xy / max(uDepthResolution, vec2(1.0));
  if (uUseDepth > 0.5 && depthUv.x >= 0.0 && depthUv.x <= 1.0 && depthUv.y >= 0.0 && depthUv.y <= 1.0) {
    float sceneDepth = texture2D(tSceneDepth, depthUv).x;
    if (sceneDepth < 0.99999) {
      vec3 sceneHit = reconstructWorldPosition(depthUv, sceneDepth);
      float hitT = dot(sceneHit - ro, rd) - uDepthBias;
      tEnd = min(tEnd, hitT);
    }
  }
  if (tEnd <= t0) discard;

  // Use the requested quality budget. The old billow-based estimate fell to
  // 12–24 steps in thick clouds even at 96-step quality, leaving horizontal
  // contour bands at their bases. Integrate complete, disjoint intervals.
  float steps = clamp(uCloudSteps, 12.0, float(${REALISTIC_MAX_STEPS}));

  float T = 1.0;
  vec3 L = vec3(0.0);

  // extinction per world unit: a full-thickness dense column is ~OD 14
  float sigma = 14.0 / thick * uCloudDensity;
  float cosT = dot(rd, uSunDir);
  vec3 tint = srgbToLinear(uCloudColor);
  vec3 ambTint = srgbToLinear(uCloudSkyTint);
  // multiple-scattering octaves: forward lobe = silver linings, back lobe
  // keeps the sides lit; the phases only depend on the view / sun angle
  vec3 msPh = vec3(mix(phaseHG(cosT, 0.7), phaseHG(cosT, -0.25), 0.4) + phaseHG(cosT, 0.88) * 0.3 * uCloudSilver,
                   mix(phaseHG(cosT, 0.35), phaseHG(cosT, -0.125), 0.4) * 0.5,
                   mix(phaseHG(cosT, 0.175), phaseHG(cosT, -0.0625), 0.4) * 0.25);
  // powder darkening eases off looking toward the sun, where thin edges glow
  float powderView = 1.0 - 0.7 * sat(cosT);

  for (int i = 0; i < ${REALISTIC_MAX_STEPS} + uLoopGuard; i++) {
    float intervalStart = t0 + segLen * float(i) / steps;
    if (float(i) >= steps || T < 0.01 || intervalStart >= tEnd) break;
    float ds = segLen / steps;
    float dsi = min(ds, tEnd - intervalStart);
    float t = intervalStart + dsi * 0.5;
    vec3 p = ro + rd * t;
    float hf = heightFrac(p);
    if (hf > 0.0 && hf < 1.0) {
      // one weather lookup per sample, reused by the light march
      vec4 w = cloudWeather(p, hf);
      float dens = 0.0;
      vec4 g = vec4(0.0);
      if (w.x > 0.01) {
        // Use the same column at every height; conditionally changing its
        // height partway through the march created a visible horizontal shelf.
        w.w = columnNoise(p, hf);
        g = cloudColumnGradient(w);
        // erosion fades out where the step is longer than its cells: under-
        // sampled detail only adds aliasing (streaks on long grazing rays)
        float detailW = sat(2.0 - ds * uCloudDetailFreq * 4.0);
        // Two symmetric density taps, each with its own weather and profile.
        // Lighting stays at the interval centre, so surface brightness cannot
        // turn a pixel's random sampling phase into visible grain or stripes.
        vec3 offset = rd * (dsi * 0.288675);
        dens = 0.5 * (cloudDensityAt(p - offset, detailW) + cloudDensityAt(p + offset, detailW));
      }
      if (dens > 0.003) {
        // light march toward the sun (cone-ish growing steps)
        float odL = 0.0;
        float ls = thick * 0.06;
        vec3 lp = p;
        for (int j = 0; j < 5 + uLoopGuard; j++) {
          lp += uSunDir * ls;
          float hj = heightFrac(lp);
          // past the first step the sun ray has left this column: its own
          // cover and profile (reusing the sample's column, as on a thin
          // planet shell, lit thick slabs in vertical bands per column)
          if (hj > 0.0 && hj < 1.0) {
            vec4 wl = cloudWeatherLight(lp, hj);
            wl.w = columnNoise(lp, hj);
            if (wl.x > 0.01) odL += cloudShape(billowPos(lp, hj), hj, cloudColumnGradient(wl), wl.x, j < 2 ? 1.0 : 0.0) * ls;
          }
          ls *= 1.6;
        }
        odL *= sigma;

        float ms = dot(msPh, exp(-odL * vec3(1.0, 0.55, 0.3025)));
        float powder = 1.0 - exp(-dens * sigma * thick * 0.15);
        vec3 up = cloudUp(p);
        vec3 sunC = sunIrradiance(p);
        // less of the sky dome reaches deep under a tall top
        float skyVis = mix(0.4, 1.0, sat(hf / max(g.w, 0.05)));
        vec3 amb = skyIrradiance(p, hf) / PI * skyVis * ambTint;
        // light bounced off the sunlit ground below the bases
        vec3 bounce = sunC * (max(dot(up, uSunDir), 0.0) * 0.05 * (1.0 - hf));
        vec3 S = (sunC * ms * mix(1.0, mix(0.45, 1.0, powder), powderView) * 2.8 + amb * 1.1 + bounce) * tint;

        float Tr = exp(-dens * sigma * dsi);
        L += T * S * (1.0 - Tr);
        T *= Tr;
      }
    }
  }

  float alpha = 1.0 - T;
  if (alpha < 0.003) discard;
  // the layer is drawn over an already display-encoded frame: expose + ACES +
  // sRGB here (Procedural Planets does it once in its composite)
  vec3 col = aces(L / alpha * uExposure * 0.85);
  gl_FragColor = vec4(linearToSrgb(col), alpha);
}
`
);
const CLOUD_V2_MAX_STEPS = 128;
const CLOUD_V2_VERTEX = (
  /* glsl */
  `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
);
const CLOUD_V2_FIELD_GLSL = (
  /* glsl */
  `
precision highp float;
precision highp sampler3D;

uniform int uLoopGuard;
uniform highp sampler3D uNoiseV2;     // r Perlin-Worley, gba Worley fbm
uniform sampler2D uWeatherV2;         // r Perlin, g Worley cells, b Perlin
uniform vec3  uCloudOffset;           // wind drift (xz) + evolution (y), world units
uniform vec3  uCloudVariationOffset;  // seed: xy weather uv, xyz noise domain
uniform float uCloudWeatherFreq;      // weather tiles per world unit
uniform float uCloudNoiseFreq;        // shape-noise tiles per world unit
uniform float uCloudWarp;             // billow warp of the weather lookup (uv)
uniform float uCloudCoverage;
uniform float uCloudEdge;             // coverage ramp width
uniform float uCloudDetail;           // erosion strength
uniform float uCloudTopMin;           // lowest top height of a thin cloud (0..1)
uniform float uCloudContrast;         // base-shape remap (noise type)
uniform float uCloudShear;            // world units the layer top is carried
uniform vec2  uShearDir;
uniform float uCloudBottom;
uniform float uCloudTop;
uniform float uCloudRefDepth;         // natural depth of one cloud (world units)
uniform vec2  uCloudCenter;           // XZ centre of the cloud disc
uniform float uCloudRadius;
uniform float uCloudFar;
${CLOUD_FOOTPRINT_GLSL}

float cv2Sat(float x) { return clamp(x, 0.0, 1.0); }
float cv2Remap(float v, float a, float b, float c, float d) {
  return c + (v - a) / max(b - a, 1e-4) * (d - c);
}

// the clouds fade out toward the edge of the disc over the board
float cv2EdgeFade(vec2 xz) {
  float d = cloudFootprintDist(xz - uCloudCenter) / max(uCloudRadius, 1.0);
  return 1.0 - smoothstep(0.72, 1.0, d);
}

float cloudV2Density(vec3 p, float lod, bool detail) {
  float hf = (p.y - uCloudBottom) / (uCloudTop - uCloudBottom);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  // Height in natural cloud depths. A layer thinner than one depth squashes
  // the clouds into it (hf); a thicker one lets them keep growing (z).
  float z = (p.y - uCloudBottom) / uCloudRefDepth;
  float rise = max(hf, z);
  float fade = cv2EdgeFade(p.xz);
  if (fade <= 0.0) return 0.0;

  vec3 q = p + uCloudOffset;
  q.xz -= uShearDir * (uCloudShear * hf);
  vec2 wuv = q.xz * uCloudWeatherFreq + uCloudVariationOffset.xy;
  vec4 w = textureLod(uWeatherV2, wuv, 0.0);
  float th = mix(1.02, 0.40, uCloudCoverage);
  // empty sky: one 2D fetch and out
  if (w.g * 0.58 + w.r * 0.70 < th - 0.10) return 0.0;

  vec3 nq = q * uCloudNoiseFreq + uCloudVariationOffset;
  vec4 n = textureLod(uNoiseV2, nq, lod);
  // billow the footprint: warp the weather lookup with the shape noise
  w = textureLod(uWeatherV2, wuv + (n.gb - 0.55) * uCloudWarp, 0.0);
  float sig = w.g * 0.58 + w.r * 0.70 + (n.a - 0.5) * 0.10;
  // Above one natural depth only the stronger cores keep rising, and less and
  // less of them: a thicker layer grows tapering towers on the same clouds
  // instead of extruding every footprint into a pillar up to the ceiling.
  float over = max(z - 1.0, 0.0);
  sig -= 0.14 * over * over;
  float cov = smoothstep(th, th + uCloudEdge, sig) * fade;
  if (cov <= 0.002) return 0.0;

  // dense cores build higher than their fringes: domed tops, flat bases
  float topH = mix(uCloudTopMin, 1.0, cv2Sat(cov * 0.85 + (w.b - 0.5) * 0.9));
  float prof = smoothstep(0.0, 0.07, rise) * (1.0 - smoothstep(topH * 0.45, topH, hf));
  float lowF = n.g * 0.625 + n.b * 0.25 + n.a * 0.125;
  float base = cv2Sat(cv2Remap(n.r, (1.0 - lowF) * uCloudContrast, 1.0, 0.0, 1.0)) * prof;
  float d = cv2Remap(base, 1.0 - cov * 0.86, 1.0, 0.0, 1.0) * cov;
  if (d <= 0.0) return 0.0;

  if (detail) {
    // erosion: wispy bases, billowy tops
    vec3 hn = textureLod(
      uNoiseV2,
      nq * 5.658 + vec3(0.0, uCloudOffset.y * uCloudNoiseFreq * 8.6, 0.0),
      lod
    ).gba;
    float hfb = hn.r * 0.625 + hn.g * 0.25 + hn.b * 0.125;
    float m = mix(hfb, 1.0 - hfb, cv2Sat(rise * 5.0));
    d = cv2Remap(d, m * 0.50 * uCloudDetail, 1.0, 0.0, 1.0);
    if (d > 0.0 && d < 0.35) {
      // finest wisps only where the body thins out
      vec3 hn2 = textureLod(uNoiseV2, nq * 15.93, lod).gba;
      d = cv2Remap(
        d,
        (1.0 - (hn2.r * 0.6 + hn2.g * 0.4)) * 0.16 * uCloudDetail * (1.0 - d / 0.35),
        1.0, 0.0, 1.0
      );
    }
  }
  return cv2Sat(d * 2.6);
}
`
);
const CLOUD_V2_FRAGMENT = (
  /* glsl */
  `
${CLOUD_V2_FIELD_GLSL}

varying vec3 vWorldPos;

uniform float uCloudSigma;       // extinction per world unit at density 1
uniform float uCloudSteps;
uniform float uCloudMinStep;     // finest march step (world units)
uniform float uCloudJitter;      // 1 = dithered lattice (filtered low-res pass)
uniform float uCloudSilver;
uniform vec3  uCloudColor;       // sRGB albedo tint
uniform vec3  uCloudSkyTint;     // sRGB tint of the sky-lit part
uniform float uExposure;

uniform vec3 uSunDir;
uniform vec3 uSunLight;          // linear sun irradiance (HDR)
uniform vec3 uSkyTop;            // linear sky irradiance above / below the layer
uniform vec3 uSkyBottom;

uniform sampler2D tSceneDepth;
uniform vec2 uDepthResolution;
uniform mat4 uProjectionMatrixInverse;
uniform mat4 uViewMatrixInverse;
uniform float uDepthBias;
uniform float uUseDepth;

vec3 cv2SrgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

vec3 cv2LinearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 cv2Aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float cv2Phase(float mu, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5);
}

vec3 cv2WorldFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjectionMatrixInverse * clip;
  view.xyz /= view.w;
  return (uViewMatrixInverse * vec4(view.xyz, 1.0)).xyz;
}

// optical depth toward the sun: six growing steps, erosion on the first two
float cv2LightMarch(vec3 p, float ds) {
  float od = 0.0;
  for (int i = 0; i < 6 + uLoopGuard; i++) {
    p += uSunDir * ds;
    od += cloudV2Density(p, 1.0 + float(i) * 0.5, i < 2) * ds;
    ds *= 1.6;
  }
  return od;
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);
  float thick = uCloudTop - uCloudBottom;

  // ---- the layer segment [t0, t1] along the ray
  float t0 = 0.0;
  float t1 = -1.0;
  if (abs(rd.y) < 1e-5) {
    if (ro.y > uCloudBottom && ro.y < uCloudTop) { t0 = 0.0; t1 = uCloudFar; }
  } else {
    float ta = (uCloudBottom - ro.y) / rd.y;
    float tb = (uCloudTop - ro.y) / rd.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), uCloudFar);
  }
  // clamp to the cloud footprint (zero cover past it)
  if (!cloudFootprintClip(ro.xz - uCloudCenter, rd.xz, t0, t1)) discard;
  if (t1 <= t0) discard;

  // The unclipped segment sets the sample spacing; the opaque scene only
  // shortens the march (per-pixel respacing would make the field jump at
  // terrain silhouettes).
  float segLen = t1 - t0;
  float tEnd = t1;
  vec2 depthUv = gl_FragCoord.xy / max(uDepthResolution, vec2(1.0));
  if (uUseDepth > 0.5 && depthUv.x >= 0.0 && depthUv.x <= 1.0 && depthUv.y >= 0.0 && depthUv.y <= 1.0) {
    float sceneDepth = texture2D(tSceneDepth, depthUv).x;
    if (sceneDepth < 0.99999) {
      vec3 sceneHit = cv2WorldFromDepth(depthUv, sceneDepth);
      tEnd = min(tEnd, dot(sceneHit - ro, rd) - uDepthBias);
    }
  }
  if (tEnd <= t0) discard;

  float steps = clamp(uCloudSteps, 12.0, float(${CLOUD_V2_MAX_STEPS}));
  // Sample lattice, no dither. A ray that crosses the layer spends the whole
  // budget on equal slices of the crossing: every pixel then samples the same
  // heights, so the result is a stack of smooth slices instead of per-pixel
  // grain (nothing for an upscale or the eye to pick up as stripes). Long
  // grazing rays (camera in or near the layer) switch to steps that grow with
  // distance, fine near the eye and coarse toward the horizon.
  float dtSlice = segLen / steps;
  float dtMin = uCloudMinStep;
  float lodScale = uCloudNoiseFreq * 86.0;
  // The noise level never drops below the one a mid-distance view uses. The
  // field is shaped by thresholds, so its sharpest mip is a different (far
  // more eroded) cloud: without the floor a cloud thins out and vanishes as
  // the camera closes in and the steps shorten.
  float lodFloor = 2.1;

  float mu = dot(rd, uSunDir);
  float ph = mix(cv2Phase(mu, 0.72), cv2Phase(mu, -0.22), 0.38);
  // Silver Lining scales only the forward peak (1 = physical lobe)
  ph = min(ph, 1.2) + max(ph - 1.2, 0.0) * clamp(uCloudSilver, 0.0, 2.0);
  float phSoft = mix(ph, 1.0, 0.65);
  vec3 tint = cv2SrgbToLinear(uCloudColor);
  vec3 ambTint = cv2SrgbToLinear(uCloudSkyTint) * 1.35;
  vec3 sunCol = uSunLight * 0.55;
  float lightStep = min(thick, uCloudRefDepth) * 0.0281;

  float T = 1.0;
  vec3 L = vec3(0.0);
  float t = t0;
  // Low-res pass only: interleaved-gradient offset of the lattice. Any 3x3
  // pixel block holds nine well-spread offsets, which the tent upscale
  // averages into the equivalent of a much finer march. Rendered inline (no
  // filter) the lattice stays fixed and coherent instead.
  t += min(dtSlice, max(dtMin, t * 0.032)) * uCloudJitter
    * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  vec3 lit = vec3(0.0);
  for (int i = 0; i < ${CLOUD_V2_MAX_STEPS} + uLoopGuard; i++) {
    if (float(i) >= steps || t >= tEnd || T < 0.012) break;
    float stride = min(dtSlice, max(dtMin, t * 0.032));
    // integrate the part of this interval in front of the opaque scene
    float dt = min(stride, tEnd - t);
    vec3 p = ro + rd * (t + dt * 0.5);
    float lod = clamp(log2(max(stride * lodScale, lodFloor)), 0.0, 4.0);
    float dn = cloudV2Density(p, lod, true);
    if (dn > 0.0) {
      // The sun march is the expensive part. Once most of the pixel is
      // resolved the remaining samples weigh little: they reuse the last
      // lighting, dimmed as they sit deeper in the cloud.
      if (T > 0.22 || lit == vec3(0.0)) {
        float od = cv2LightMarch(p, lightStep) * uCloudSigma;
        // direct + two wider, deeper-reaching scattering orders
        float lum = exp(-od) * ph + 0.34 * exp(-od * 0.26) * phSoft + 0.11 * exp(-od * 0.06);
        float hf = (p.y - uCloudBottom) / thick;
        vec3 amb = mix(uSkyBottom, uSkyTop * 1.7, hf) * ambTint * exp(-dn * 0.6);
        lit = (sunCol * lum * 0.66 + amb) * tint;
      } else {
        lit *= 0.86;
      }
      float Tr = exp(-dn * uCloudSigma * dt);
      L += T * (1.0 - Tr) * lit;
      T *= Tr;
    }
    t += stride;
  }

  float alpha = 1.0 - T;
  if (alpha < 0.003) discard;
  // drawn over an already display-encoded frame: expose + ACES + sRGB here
  vec3 col = cv2Aces(L / alpha * uExposure * 0.54);
  gl_FragColor = vec4(cv2LinearToSrgb(col), alpha);
}
`
);
const TERRAIN_CLOUD_SHADOW_GLSL = (
  /* glsl */
  `
// Tile occupancy occupies R; cloud optical depth uses its otherwise unused G.
// Sharing the map keeps the terrain within the WebGL texture-unit budget.
#define uTerrainCloudShadowTex uTileOccupancy
uniform float uTerrainCloudShadowEnabled;
uniform float uTerrainCloudShadowStrength;
uniform vec2 uTerrainCloudShadowCenter;
uniform float uTerrainCloudShadowExtent;
uniform float uTerrainCloudShadowAltitude;
uniform float uTerrainCloudShadowPlanet;

vec2 cloudShadowOctUV(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 p = d.xy;
  if (d.z < 0.0) p = (1.0 - abs(p.yx)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), p));
  return p * 0.5 + 0.5;
}

float terrainCloudShadow(vec3 worldPos) {
  if (uTerrainCloudShadowEnabled < 0.5) return 0.0;
  vec2 uv;
  if (uTerrainCloudShadowPlanet > 0.5) {
    vec3 up = normalize(worldPos);
    if (dot(up, uSunDir) <= 0.01) return 0.0;
    float b = dot(worldPos, uSunDir);
    float r = uTerrainCloudShadowAltitude;
    float t = max(0.0, -b + sqrt(max(b * b - dot(worldPos, worldPos) + r * r, 0.0)));
    uv = cloudShadowOctUV(normalize(worldPos + uSunDir * t));
  } else {
    if (uSunDir.y <= 0.01 || worldPos.y >= uTerrainCloudShadowAltitude) return 0.0;
    float rise = uTerrainCloudShadowAltitude - worldPos.y;
    vec2 xz = worldPos.xz + uSunDir.xz * rise / max(uSunDir.y, 0.05);
    uv = (xz - uTerrainCloudShadowCenter) / (2.0 * uTerrainCloudShadowExtent) + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  }
  vec2 texel = 1.5 / vec2(textureSize(uTerrainCloudShadowTex, 0));
  float shadow = 0.25 * (
    texture2D(uTerrainCloudShadowTex, uv + texel).g
    + texture2D(uTerrainCloudShadowTex, uv - texel).g
    + texture2D(uTerrainCloudShadowTex, uv + texel * vec2(1.0, -1.0)).g
    + texture2D(uTerrainCloudShadowTex, uv + texel * vec2(-1.0, 1.0)).g);
  return shadow * uTerrainCloudShadowStrength;
}
`
);
const vertexShader = (
  /* glsl */
  `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
);
function fragment(realistic, planet, v2 = false) {
  return (
    /* glsl */
    `
precision highp float;
${v2 ? CLOUD_V2_FIELD_GLSL : realistic ? REALISTIC_CLOUD_FIELD_GLSL : `
#define CLOUD_OCTAVES 3
#define CLOUD_DETAIL_OCTAVES 0
#define CLOUD_USE_EROSION 0
#define CLOUD_LIGHT_STEPS 1
${CLOUD_NOISE_GLSL}
${CLOUD_FIELD_GLSL}
${planet ? CLOUD_VOLUME_GLSL : CLOUD_SLAB_GLSL}`}
varying vec2 vUv;
uniform vec2 uShadowCenter;
uniform float uShadowExtent;
uniform vec3 uShadowSun;
uniform float uShadowBottom;
uniform float uShadowTop;
uniform sampler2D uShadowTileOccupancy;

vec3 shadowOctDir(vec2 p) {
  vec3 d = vec3(p, 1.0 - abs(p.x) - abs(p.y));
  if (d.z < 0.0) d.xy = (1.0 - abs(d.yx)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), d.xy));
  return normalize(d);
}

void main() {
  float tile = texture2D(uShadowTileOccupancy, vUv).r;
  float span = uShadowTop - uShadowBottom;
  vec3 ro;
  float distance;
  ${planet ? `
  vec3 up = shadowOctDir(vUv * 2.0 - 1.0);
  ro = up * uShadowBottom;
  float mu = dot(up, uShadowSun);
  if (mu <= 0.01) { gl_FragColor = vec4(tile, 0.0, 0.0, 1.0); return; }
  float b = dot(ro, uShadowSun);
  distance = -b + sqrt(max(b*b - dot(ro, ro) + uShadowTop*uShadowTop, 0.0));
  ` : `
  vec2 xz = uShadowCenter + (vUv * 2.0 - 1.0) * uShadowExtent;
  ro = vec3(xz.x, uShadowBottom, xz.y);
  distance = span / max(uShadowSun.y, 0.05);
  `}
  float od = 0.0;
  for (int i = 0; i < 12 + uLoopGuard; i++) {
    vec3 p = ro + uShadowSun * (distance * (float(i) + 0.5) / 12.0);
    od += ${v2 ? "cloudV2Density(p, 1.0, false)" : realistic ? "cloudDensityAt(p, 0.0)" : "cloudDensity(p)"};
  }
${v2 ? (
      /* glsl */
      `
  // V2 columns are optically thick: let the shadow follow the mean density
  // along the sun ray instead of saturating on the full extinction.
  float shadow = 1.0 - exp(-od / 12.0 * 6.0);`
    ) : (
      /* glsl */
      `
  float sigma = ${realistic ? "14.0 * uCloudDensity / max(span, 1.0)" : "uCloudExtinction"};
  float shadow = 1.0 - exp(-od * distance / 12.0 * sigma);`
    )}
  gl_FragColor = vec4(tile, shadow, 0.0, 1.0);
}
`
  );
}
class CloudShadowPass {
  constructor({ realistic = false, planet = false, v2 = false } = {}) {
    v2 = v2 && !planet;
    this.planet = planet;
    const size = planet ? 384 : 320;
    this.target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false
    });
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: fragment(realistic, planet, v2),
      defines: planet && realistic ? { CLOUD_PLANET: 1 } : {},
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });
    this.material.name = `cloud-shadow.${v2 ? "realisticV2" : realistic ? "realistic" : "legacy"}.${planet ? "planet" : "flat"}`;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.camera = new THREE.Camera();
    this.state = { texture: this.target.texture, center: new THREE.Vector2(), extent: 1, altitude: 0, planet };
    this.uniforms = {
      uShadowCenter: { value: this.state.center },
      uShadowExtent: { value: 1 },
      uShadowSun: { value: new THREE.Vector3() },
      uShadowBottom: { value: 0 },
      uShadowTop: { value: 1 },
      uShadowTileOccupancy: { value: null }
    };
    this._emptyTiles = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    this._emptyTiles.needsUpdate = true;
  }
  render(renderer, cloudUniforms, sun, tiles) {
    if (!renderer || !sun || !this.planet && sun.y <= 0.01) return null;
    const u = this.uniforms;
    const bottom = (cloudUniforms.uCloudBottom || cloudUniforms.uCloudInner).value;
    const top = (cloudUniforms.uCloudTop || cloudUniforms.uCloudOuter).value;
    const center = cloudUniforms.uCloudCenter?.value;
    if (center) this.state.center.set(center.x, center.z ?? center.y);
    const radius = cloudUniforms.uCloudRadius?.value ?? 1;
    this.state.extent = radius + (top - bottom) * Math.min(8, Math.hypot(sun.x, sun.z) / Math.max(sun.y, 0.05));
    this.state.altitude = bottom;
    u.uShadowExtent.value = this.state.extent;
    u.uShadowBottom.value = bottom;
    u.uShadowTop.value = top;
    u.uShadowSun.value.copy(sun).normalize();
    u.uShadowTileOccupancy.value = tiles || this._emptyTiles;
    this.material.uniforms = { ...cloudUniforms, ...u };
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace?.() ?? 0;
    const mip = renderer.getActiveMipmapLevel?.() ?? 0;
    const xr = renderer.xr.enabled;
    const autoClear = renderer.autoClear;
    try {
      renderer.xr.enabled = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(this.target);
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.setRenderTarget(target, face, mip);
      renderer.xr.enabled = xr;
      renderer.autoClear = autoClear;
    }
    return this.state;
  }
  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
    this._emptyTiles.dispose();
  }
}
function createShadowPassFor(layer, planet) {
  return new CloudShadowPass({
    realistic: layer.renderMode === "realistic",
    v2: layer.renderMode === "realisticV2",
    planet
  });
}
function cloudShadowPreparationPass(layer, planet = false) {
  layer._shadowPass ?? (layer._shadowPass = createShadowPassFor(layer, planet));
  const pass = layer._shadowPass;
  pass.material.uniforms = { ...layer.material.uniforms, ...pass.uniforms };
  return {
    material: pass.material,
    source: pass.mesh,
    camera: pass.camera,
    targetScene: pass.scene,
    renderTarget: pass.target
  };
}
function renderTerrainCloudShadow(layer, sun, planet = false, tiles = null) {
  if (!layer._renderer || !layer.active) return null;
  if (layer.renderMode === "realistic" && !layer.material.uniforms.uCloudNoise.value) return null;
  if (layer.renderMode === "realisticV2" && !layer.material.uniforms.uNoiseV2.value) return null;
  layer._shadowPass ?? (layer._shadowPass = createShadowPassFor(layer, planet));
  return layer._shadowPass.render(layer._renderer, layer.material.uniforms, sun, tiles);
}
const MINI_CUT_GLSL = (
  /* glsl */
  `
uniform float uMiniCut;
uniform float uMiniHexagon;
uniform vec3  uMiniCutTopsoil;
uniform vec3  uMiniCutBandA;
uniform vec3  uMiniCutBandB;
uniform vec3  uMiniCutDeep;
uniform vec3  uMiniCutSediment;
uniform vec4  uMiniCutParams;   // bands, base Y, topsoil depth, relief height

float miniCutHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float miniCutNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = miniCutHash(i);
  float b = miniCutHash(i + vec2(1.0, 0.0));
  float c = miniCutHash(i + vec2(0.0, 1.0));
  float d = miniCutHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Linear colour of the cut at world position wp under a surface of height rimH.
vec3 miniCutAlbedo(vec3 wp, float rimH, float seaLevel) {
  bool xFace = abs(wp.x) > abs(wp.z);
  float along = xFace ? wp.z : wp.x;
  // round footprint (bevel = half-width): seamless noise around the wall
  bool roundWall = uMiniBevelRounded > 0.5 && uMiniTerrainBevel > uBoardHalf - 0.5;
  float baseY = uMiniCutParams.y;
  float reliefH = max(uMiniCutParams.w, 1.0);
  float t = clamp((wp.y - baseY) / (reliefH * 1.15), 0.0, 1.0);

  // gently undulating strata: low-frequency warp along the face
  float warp = (miniCutNoise(vec2(along * 0.010, 3.7)) - 0.5) * 0.9
             + sin(along * 0.0055 + 1.3) * 0.30;
  if (roundWall) {
    float lobes = max(1.0, floor(uBoardHalf * 0.0055 + 0.5));
    warp = (miniCutNoise(wp.xz * 0.010 + 3.7) - 0.5) * 0.9
         + sin(atan(wp.z, wp.x) * lobes + 1.3) * 0.30;
    along = atan(wp.z, wp.x) * uBoardHalf;
  }
  float band = fract(t * uMiniCutParams.x + warp * 0.22);
  float stripe = smoothstep(0.30, 0.46, band) - smoothstep(0.80, 0.97, band);
  vec3 col = mix(uMiniCutBandA, uMiniCutBandB, stripe);
  // thin darker seams between layers
  col *= 1.0 - 0.10 * (smoothstep(0.92, 1.0, band) + (1.0 - smoothstep(0.0, 0.08, band)));
  col = mix(uMiniCutDeep, col, smoothstep(0.02, 0.32, t));

  // topsoil under land, sandy sediment under water
  float below = rimH - wp.y;
  float submerged = 1.0 - smoothstep(seaLevel - 3.0, seaLevel + 1.5, rimH);
  vec3 top = mix(uMiniCutTopsoil, uMiniCutSediment, submerged);
  float topNoise = roundWall ? miniCutNoise(wp.xz * 0.03 + 9.1) : miniCutNoise(vec2(along * 0.03, 9.1));
  float topDepth = uMiniCutParams.z * (0.75 + 0.5 * topNoise);
  col = mix(col, top, 1.0 - smoothstep(topDepth * 0.55, topDepth, below));

  // fine grain so large faces never read as flat plastic
  col *= 0.93 + 0.12 * miniCutNoise(vec2(along * 0.22, wp.y * 0.30));
  return col;
}

// Final display colour (manual gamma, matching the terrain output).
vec3 miniCutShade(vec3 wp, float rimH, float seaLevel, vec3 sunDir) {
  vec3 albedo = miniCutAlbedo(wp, rimH, seaLevel);
  vec3 n = abs(wp.x) > abs(wp.z) ? vec3(sign(wp.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(wp.z));
  if (uMiniTerrainBevel > 0.0 && min(abs(wp.x), abs(wp.z)) > uBoardHalf - uMiniTerrainBevel + 0.01) {
    n = normalize(vec3(sign(wp.x), 0.0, sign(wp.z)));
    if (uMiniBevelRounded > 0.5) {
      vec2 radial = sign(wp.xz) * max(abs(wp.xz) - (uBoardHalf - uMiniTerrainBevel), 0.0);
      n = normalize(vec3(radial.x, 0.0, radial.y));
    }
  }
  if (uMiniHexagon > 0.5) {
    vec2 q = abs(wp.xz);
    n = q.x > dot(q, vec2(0.5, 0.866025404))
      ? vec3(sign(wp.x), 0.0, 0.0)
      : vec3(sign(wp.x) * 0.5, 0.0, sign(wp.z) * 0.866025404);
  }
  float ndl = max(dot(n, normalize(sunDir)), 0.0);
  // soft ambient with a slight sky/ground split + key light
  float ambient = 0.46 + 0.08 * clamp((wp.y - uMiniCutParams.y) / max(uMiniCutParams.w, 1.0), 0.0, 1.0);
  vec3 lit = albedo * (uTerrainSkyAmb * ambient + uTerrainBounce * 0.25
    + uTerrainSunCol * uTerrainSunIntensity * 0.72 * ndl);
  return pow(max(lit, vec3(0.0)), vec3(1.0 / 2.2));
}
`
);
const srgbToLinear = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
function miniCutColor(rgb) {
  return rgb.map((c) => srgbToLinear(Math.max(0, Math.min(1, c))));
}
const TERRAIN_DETAIL_GLSL = (
  /* glsl */
  `
uniform float uTerrainDetailQuality;        // 0 off, 1 low, 2 medium, 3 high
uniform float uTerrainDetailScale;          // world-space noise frequency
uniform float uTerrainDetailStrength;       // albedo detail strength
uniform float uTerrainDetailNormalStrength; // procedural normal strength
uniform float uTerrainDetailNear;
uniform float uTerrainDetailFar;
uniform float uTerrainRockSlope;
uniform float uTerrainRockSharpness;
uniform float uTerrainTriplanar;
uniform float uTerrainShoreRange;
uniform float uTerrainShoreWetness;
uniform float uTerrainDetailOpacity;        // 0..1 master mix over the whole detail layer
uniform float uTerrainMicroDetail;          // 0..1 high-frequency close-up grain amount
uniform float uTerrainMacroVariation;       // 0..1 large-scale weathering / patch breakup
uniform float uTerrainDetailDebug;          // 0 off, 1 slope, 2 rock, 3 shore, 4 fade, 5 detail, 6 albedo, 7 normal
uniform float uVisualTerrainColorVariation;
uniform float uVisualTerrainHeightDetail;
uniform float uVisualWetShoreStrength;
uniform float uVisualRockDetail;
uniform float uVisualSoilDetail;
uniform float uVisualSandDetail;
uniform float uVisualWetSandRange;
uniform highp sampler2DArray uDetailPageArray;
uniform vec3 uDetailPageCoords[16];
uniform float uDetailPageBasis;
uniform float uDetailGlobalBlend;

vec2 detailPagePosition(vec3 p) {
  if (uDetailPageBasis > 1.5) return p.xy;
  if (uDetailPageBasis > 0.5) return p.yz;
  return p.xz;
}

float detailPageSlot(vec2 tile) {
  return mod(tile.x, 4.0) + mod(tile.y, 4.0) * 4.0;
}

float detailPageAvailable(vec3 p) {
  vec2 tile = floor(detailPagePosition(p) / 128.0);
  int slot = int(detailPageSlot(tile));
  vec3 page = uDetailPageCoords[slot];
  return (1.0 - step(0.1, length(page.xy - tile))) * page.z;
}

vec4 detailPageSample(vec3 p) {
  vec2 coord = detailPagePosition(p);
  vec2 tile = floor(coord / 128.0);
  int slot = int(detailPageSlot(tile));
  vec3 page = uDetailPageCoords[slot];
  if (length(page.xy - tile) > 0.1) return vec4(0.5);
  vec2 uv = fract(coord / 128.0);
  // Explicit LOD: the page array has no mips, and an implicit-derivative
  // fetch here would force the compiler to flatten the detail branches.
  return textureLod(uDetailPageArray, vec3(uv, float(slot)), 0.0);
}

float terrainDetailEnabled() {
  return step(0.5, uTerrainDetailQuality) * uDetailGlobalBlend;
}

float terrainDetailFadeAt(vec3 worldPos) {
  float d = length(cameraPosition - worldPos);
  float fade = 1.0 - smoothstep(uTerrainDetailNear, max(uTerrainDetailNear + 1.0, uTerrainDetailFar), d);
  // master opacity scales the whole layer — albedo strength and the normal pass
  // both gate on this fade, so one dial fades the entire detail contribution.
  return fade * terrainDetailEnabled() * detailPageAvailable(worldPos)
    * clamp(uTerrainDetailOpacity, 0.0, 1.0);
}

float terrainDetailQualityFactor() {
  return clamp(uTerrainDetailQuality / 3.0, 0.0, 1.0);
}

float terrainDetailNoise(vec3 worldPos, vec3 n, float scale) {
  return detailPageSample(worldPos).r;
}

// Relief height for the normal pass — the broad fine band plus an optional
// crisp micro band so close-up bumps gain high-frequency structure on top of
// the larger shape. Shared by both the flat-board and planet normal helpers so
// they read identical surface detail. Sampled 3x by the caller (center + 2
// neighbours) to derive the gradient.
float terrainDetailRelief(vec3 worldPos, vec3 n, float scale) {
  vec4 page = detailPageSample(worldPos);
  float fine = page.r;
  float micro = clamp(uTerrainMicroDetail, 0.0, 1.0);
  float heightDetail = clamp(uVisualTerrainHeightDetail, 0.0, 1.0);
  if (micro <= 0.001 && heightDetail <= 0.001) return fine;
  float coarse = page.g;
  float hi = page.b;
  return fine
    + (hi - 0.5) * micro * 0.55
    + (coarse - 0.5) * heightDetail * 0.42;
}

// Multi-octave detail sample: four decorrelated frequency bands reused across
// every biome path so albedo variation has both crisp grain and large organic
// patches without recomputing noise per material.
struct DetailSample {
  float fine;    // primary close grain
  float coarse;  // broad clumping
  float micro;   // high-frequency speckle / crisp detail
  float macro;   // very low frequency weathering patches
};

DetailSample terrainDetailSampleAt(vec3 worldPos, vec3 n, float scale) {
  vec4 page = detailPageSample(worldPos);
  DetailSample d;
  d.fine   = page.r;
  d.coarse = page.g;
  d.micro  = page.b;
  d.macro  = page.a;
  return d;
}

float terrainRockMask(float slope, float jitter) {
  float width = max(0.04, uTerrainRockSharpness);
  return smoothstep(uTerrainRockSlope - width, uTerrainRockSlope + width, slope + jitter * 0.06);
}

float terrainShoreMask(float hRel) {
  float shoreRange = max(uTerrainShoreRange + uVisualWetSandRange * 0.35, 0.01);
  return 1.0 - smoothstep(0.0, shoreRange, abs(hRel));
}

struct TerrainDetailResult {
  vec3 albedo;
  float detail;
  float fade;
  float rockMask;
  float shoreMask;
};

TerrainDetailResult applyTerrainDetailLayer(
  TerrainColorResult tc,
  Climate cl,
  BiomeWeights bw,
  vec3 worldPos,
  vec3 normalGeo,
  float hC,
  float hRel,
  float h01,
  float slope,
  float jitter
) {
  TerrainDetailResult outD;
  float fade = terrainDetailFadeAt(worldPos);
  if (fade <= 0.001) {
    outD.albedo = tc.albedo;
    outD.detail = 0.5;
    outD.fade = 0.0;
    outD.rockMask = tc.rockBlend;
    outD.shoreMask = terrainShoreMask(hRel);
    return outD;
  }
  float quality = terrainDetailQualityFactor();
  float scale = uTerrainDetailScale * mix(0.55, 1.25, quality);

  DetailSample ds = terrainDetailSampleAt(worldPos, normalGeo, scale);
  float fine = ds.fine;
  float coarse = ds.coarse;
  float micro = clamp(uTerrainMicroDetail, 0.0, 1.0);
  float macroAmt = clamp(uTerrainMacroVariation + uVisualTerrainColorVariation * 0.45, 0.0, 1.35);

  // close bands form the base grain; the micro band adds crisp speckle that
  // the Micro Detail slider dials up for sharper close-up texture.
  float grain = clamp(fine * 0.60 + coarse * 0.26 + ds.micro * (0.14 + 0.10 * micro), 0.0, 1.0);
  float signedGrain = grain * 2.0 - 1.0;
  float microSigned = ds.micro * 2.0 - 1.0;
  float macroSigned = ds.macro * 2.0 - 1.0;   // -1..1 large weathering patch field

  float rockMask = max(tc.rockBlend, terrainRockMask(slope, jitter));
  float shoreMask = terrainShoreMask(hRel);
  float desertGround = clamp(max(bw.desert, tc.sandBand > 0.0 ? 1.0 - smoothstep(tc.sandBand * 0.4, tc.sandBand, hRel) : 0.0), 0.0, 1.0);
  float wetGround = clamp(max(bw.wetland, shoreMask * 0.65), 0.0, 1.0);
  float vegGround = clamp((1.0 - desertGround) * (1.0 - bw.canyon) * (1.0 - tc.snow) * tc.flatness * smoothstep(0.20, 0.72, cl.moist), 0.0, 1.0);

  // desert wind ripples: anisotropic crests along a fixed wind axis, meandered
  // by the coarse/macro bands so they curve organically instead of striping.
  vec2 windDir = normalize(vec2(0.86, 0.51));
  float ripplePhase = dot(worldPos.xz, windDir) * scale * 7.5 + coarse * 6.5 + ds.macro * 3.0;
  float ripple = sin(ripplePhase) * 0.5 + 0.5;
  ripple *= ripple;                                   // sharpen crests
  float dunes = (ripple - 0.5) * desertGround * (1.0 - rockMask);

  // rock stratification + canyon banding driven by height with macro warble
  float strata = 0.5 + 0.5 * sin(h01 * 120.0 + coarse * 4.0 + macroSigned * 2.0);
  float canyonBands = 0.5 + 0.5 * sin(h01 * 210.0 + coarse * 5.0);

  // large-scale weathering: sign carries a faint hue drift, magnitude the value
  float weather = macroSigned * macroAmt;

  float sandDetail = 1.0 + clamp(uVisualSandDetail, 0.0, 1.0) * 0.45;
  float soilDetail = 1.0 + clamp(uVisualSoilDetail, 0.0, 1.0) * 0.40;
  float rockDetail = 1.0 + clamp(uVisualRockDetail, 0.0, 1.0) * 0.55;

  vec3 sandTint = mix(uColSand * 0.78, uColDune * 1.12, clamp((grain - 0.5) * sandDetail + 0.5, 0.0, 1.0));
  sandTint *= 1.0 + dunes * 0.22;                     // ripple crest/trough shading
  vec3 grassTint = mix(uColDryGrass * 0.82, uColForest * 0.92, clamp((grain - 0.5) * soilDetail + 0.5, 0.0, 1.0)) * mix(0.96, 1.08, coarse);
  grassTint = mix(grassTint, mix(uColDryGrass, uColGrass, grain),
    smoothstep(0.40, 0.70, ds.macro) * 0.35);         // dry vs. lush clumps
  vec3 mudTint = mix(uColSwamp * 0.62, uColSand * 0.55, clamp((grain - 0.5) * soilDetail + 0.5, 0.0, 1.0));
  vec3 rockTint = mix(uColRock * 0.68, uColRockHi * 1.10, clamp((grain - 0.5) * rockDetail + 0.5, 0.0, 1.0));
  rockTint = mix(rockTint, rockTint * mix(0.82, 1.12, strata), 0.55);  // strata banding
  vec3 canyonTint = mix(uColRedRock * 0.70, uColRedRock2 * 1.12, canyonBands);
  vec3 snowTint = mix(uColSnow * 0.84, vec3(0.90, 0.97, 1.0), grain);

  vec3 materialTint = mix(tc.albedo, grassTint, vegGround * 0.42);
  materialTint = mix(materialTint, sandTint, desertGround * (1.0 - rockMask) * 0.52);
  materialTint = mix(materialTint, mudTint, wetGround * (1.0 - rockMask) * 0.38);
  materialTint = mix(materialTint, mix(rockTint, canyonTint, bw.canyon), rockMask * 0.66);
  materialTint = mix(materialTint, snowTint, tc.snow * 0.42);

  // weathering breakup so each biome shows organic patches, not a flat wash
  materialTint *= 1.0 + weather * (0.16 + 0.10 * rockMask);
  materialTint *= vec3(1.0 + weather * 0.05, 1.0, 1.0 - weather * 0.04);

  float crack = (1.0 - smoothstep(0.0, 0.16, abs(microSigned))) * rockMask;
  float fleck = (ds.micro - 0.5) * 2.0;
  vec3 detailed = materialTint;
  detailed *= 1.0 + signedGrain * (0.055 + 0.085 * rockMask + 0.030 * vegGround);
  detailed *= 1.0 + microSigned * micro * (0.05 + 0.06 * rockMask);   // crisp close grain
  detailed *= 1.0 - crack * 0.22;
  detailed += fleck * 0.028 * (desertGround + vegGround * 0.5) * (1.0 - rockMask);
  float wetShore = clamp(uTerrainShoreWetness + uVisualWetShoreStrength * 0.55, 0.0, 1.4);
  detailed = mix(detailed, detailed * mix(0.68, 0.92, grain), shoreMask * wetShore);

  float strength = clamp(uTerrainDetailStrength, 0.0, 2.0) * fade;
  outD.albedo = mix(tc.albedo, max(detailed, vec3(0.0)), strength);
  outD.detail = grain;
  outD.fade = fade;
  outD.rockMask = rockMask;
  outD.shoreMask = shoreMask;
  return outD;
}
`
);
const SURFACE_V2_GLSL = (
  /* glsl */
  `
precision highp sampler3D;
uniform highp sampler3D uSurfV2Noise;   // r Perlin-Worley, gba Worley fbm
uniform float uSurfV2Amount;     // 0 = plain procedural, 1 = full V2 surface
uniform float uSurfV2Scale;      // feature size multiplier
uniform float uSurfV2Relief;     // surface relief (ledges, grain, ripples)
uniform float uSurfV2Strata;     // rock bedding contrast
uniform float uSurfV2Sandstone;  // 0 = biome rock, 1 = sandstone strata hues everywhere
uniform float uSurfV2Variation;  // per-material tone / hue variation
uniform float uSurfV2Breakup;    // bare earth breaking up the plant cover
uniform float uSurfV2Shore;      // mineral ring + wet edge at the waterline

struct SurfaceV2Result {
  vec3 albedo;
  vec3 normal;
};

// World units per reference metre at Scale 1. Sized for how these worlds are
// viewed (a 2048-unit tile seen from hundreds of units away): rock ledges a
// few units thick, ground patches a few hundred units across.
#define SV2_UNIT 1.2
// reference metres spanned by the terrain height range
#define SV2_HEIGHT_SPAN 760.0
// The sandstone column starts above the dark basement at the waterline and
// reaches the pale caprock at the top of the height range.
#define SV2_STRATA_BASE 100.0
#define SV2_STRATA_SPAN 520.0
#define SV2_LUMA vec3(0.299, 0.587, 0.114)

vec4 sv2Noise(vec3 p, float scale, float footprint) {
  float lod = log2(max(footprint * 128.0 / scale, 1.0));
  return textureLod(uSurfV2Noise, p / scale, lod);
}

// Sandstone strata by elevation (reference metres): red beds to pale caprock.
vec3 sv2Strata(float h) {
  vec3 c = vec3(0.088, 0.086, 0.092);
  c = mix(c, vec3(0.205, 0.082, 0.058), smoothstep(20.0, 40.0, h));
  c = mix(c, vec3(0.330, 0.135, 0.082), smoothstep(100.0, 112.0, h));
  c = mix(c, vec3(0.235, 0.098, 0.068), smoothstep(150.0, 158.0, h));
  c = mix(c, vec3(0.410, 0.190, 0.108), smoothstep(250.0, 262.0, h));
  c = mix(c, vec3(0.490, 0.275, 0.160), smoothstep(300.0, 307.0, h));
  c = mix(c, vec3(0.570, 0.385, 0.255), smoothstep(396.0, 404.0, h));
  c = mix(c, vec3(0.440, 0.220, 0.140), smoothstep(440.0, 450.0, h));
  c = mix(c, vec3(0.345, 0.360, 0.265), smoothstep(535.0, 546.0, h));
  c = mix(c, vec3(0.455, 0.440, 0.345), smoothstep(596.0, 606.0, h));
  return c;
}

SurfaceV2Result applySurfaceV2(
  vec3 baseAlbedo, vec3 n, vec3 wp, float dist,
  TerrainColorResult tc, Climate cl, BiomeWeights bw,
  float slope, float hRel, float h01, float concave
) {
  SurfaceV2Result result;
  float unit = SV2_UNIT * max(uSurfV2Scale, 0.05);
  vec3 q = wp / unit;                                   // reference metres
  float footprint = dist * uPixelWorldPerDist / unit;   // metres per pixel
  float variation = uSurfV2Variation;

  vec4 nL = sv2Noise(q, 1500.0, footprint);   // regional patches
  vec4 nM = sv2Noise(q, 230.0, footprint);    // hillside patches
  float c0 = sv2Noise(q, 14.0, footprint).g;  // cells: joints, clumps
  float d0 = sv2Noise(q, 3.3, footprint).r;   // grain

  // ------------------------------------------------------- material masks
  float tempEff = clamp(cl.temp - h01 * 0.55, 0.0, 1.0);   // altitude lapse

  // Rock: the palette slope gates with a noisy edge, plus what the palette
  // already paints as rock (steep faces, bare high ground).
  float rock = smoothstep(
    uRockSlopeLo * 0.52,
    uRockSlopeHi * 0.72,
    slope + (nM.r - 0.72) * 0.12
  );
  float highRock = smoothstep(0.30, 0.62, h01 + (nM.g - 0.45) * 0.08)
    * (1.0 - bw.desert * 0.7);
  rock = max(rock, max(tc.rockBlend, highRock * 0.85));

  // Snow: a broken snowline. Noise pushes the edge around so rock and scree
  // show through it instead of a smooth altitude gradient.
  float snow = smoothstep(
    0.30, 0.58,
    tc.snow + ((nM.g - 0.45) * 0.50 + (c0 - 0.45) * 0.18) * (1.0 - tc.snow)
  );

  // Sand: the beach band of the palette and the dune fields of the desert.
  float beach = (1.0 - smoothstep(tc.sandBand * 0.4, max(tc.sandBand, 0.3), hRel))
    * (1.0 - bw.wetland * 0.6);
  float dune = bw.desert * (1.0 - smoothstep(0.25, 0.50, slope));
  float sand = clamp(max(beach, dune), 0.0, 1.0) * (1.0 - rock);

  // Plant cover: wherever the biome colour is green-dominant.
  float plantCover = clamp(
    (baseAlbedo.g - max(baseAlbedo.r, baseAlbedo.b)) * 9.0, 0.0, 1.0
  ) * (1.0 - sand);

  // Scree: loose gravel where the slope steepens toward rock.
  float scree = smoothstep(
    uRockSlopeLo * 0.30,
    uRockSlopeLo * 0.55,
    slope + (c0 - 0.45) * 0.10
  ) * (1.0 - rock) * (1.0 - sand);

  // --------------------------------------------------------------- relief
  // Noise squashed vertically reads as thin ledges. Rock gets all three
  // scales; ground only the broad one, softened; sand and snow stay smooth.
  // The finer scales vanish with their mip level, so their taps are skipped
  // off rock and once a pixel covers several noise cells (coherent branches).
  vec3 q1 = q * vec3(1.0, 4.5, 1.0);
  float b0 = sv2Noise(q1, 70.0, footprint).r;
  vec3 g = (vec3(
    sv2Noise(q1 + vec3(1.3, 0.0, 0.0), 70.0, footprint).r,
    sv2Noise(q1 + vec3(0.0, 1.3, 0.0), 70.0, footprint).r,
    sv2Noise(q1 + vec3(0.0, 0.0, 1.3), 70.0, footprint).r
  ) - b0) * (4.0 + 7.0 * rock);
  float bareRock = rock * (1.0 - snow);
  if (bareRock > 0.02 && footprint < 2.0) {
    g += (vec3(
      sv2Noise(q + vec3(0.28, 0.0, 0.0), 14.0, footprint).g,
      sv2Noise(q + vec3(0.0, 0.28, 0.0), 14.0, footprint).g,
      sv2Noise(q + vec3(0.0, 0.0, 0.28), 14.0, footprint).g
    ) - c0) * (1.4 + 2.2 * rock);
    if (footprint < 0.5) {
      g += (vec3(
        sv2Noise(q + vec3(0.07, 0.0, 0.0), 3.3, footprint).r,
        sv2Noise(q + vec3(0.0, 0.07, 0.0), 3.3, footprint).r,
        sv2Noise(q + vec3(0.0, 0.0, 0.07), 3.3, footprint).r
      ) - d0) * (0.9 + 0.9 * rock);
    }
  }
  float softGround = mix(0.42, 0.08, max(snow, sand));
  g *= uSurfV2Relief * mix(softGround, 1.0, bareRock);

  // wind ripples on sand (analytic: no taps), only while they are resolved
  float rippleShade = 0.0;
  if (sand > 0.01) {
    vec2 wind = vec2(0.860, 0.510);
    float rippleK = mix(1.9, 0.55, dune);   // dunes carry longer ripples
    float rippleFade = 1.0 - smoothstep(0.30, 1.10, footprint * rippleK);
    if (rippleFade > 0.0) {
      float phase = dot(q.xz, wind) * rippleK + (nM.b - 0.45) * 9.0 + (c0 - 0.45) * 2.5;
      rippleShade = sin(phase) * rippleFade;
      g.xz += wind * (cos(phase) * 0.10 * rippleFade * sand * uSurfV2Relief);
    }
  }
  // bounded tilt: the relief shapes the light, it never flips a face
  g = clamp(g, vec3(-0.9), vec3(0.9));
  result.normal = normalize(n - (g - n * dot(g, n)));

  // ----------------------------------------------------------------- rock
  vec3 plainRock = applyPalettePost(mix(uColRock, uColRockHi, 0.55));
  vec3 rockColor = plainRock;
  if (bareRock > 0.002) {
    // which stone: the same climate that shaped the terrain decides
    float canyon = bw.canyon;
    float desert = bw.desert * (1.0 - canyon);
    float humid = smoothstep(0.55, 0.80, cl.moist) * smoothstep(0.40, 0.65, tempEff)
      * (1.0 - canyon) * (1.0 - desert);
    float alpine = clamp(
      max(bw.mountains * 0.5, 1.0 - smoothstep(0.22, 0.45, tempEff)), 0.0, 1.0
    ) * (1.0 - canyon) * (1.0 - desert) * (1.0 - humid);

    // thin beds along the true height axis (gently undulating) + stains
    float hFine = q.y + (nL.r - 0.72) * 14.0;
    float band = sv2Noise(vec3(hFine, 31.0, 57.0), 48.0, footprint).r * 0.55
      + sv2Noise(vec3(hFine, 7.0, 41.0), 19.0, footprint).g * 0.45;
    float streak = sv2Noise(q * vec3(1.0, 0.10, 1.0), 36.0, footprint).g;

    // Sedimentary rock is bedded, granite is blocky: bedding sets how much
    // of the tone comes from the beds versus the cell grain.
    float bedding = clamp(0.45 + canyon * 0.55 + desert * 0.35 - alpine * 0.30, 0.10, 1.0)
      * uSurfV2Strata;
    // (the cell grain only enters where the stone is not bedded: mixed into
    // bedded rock it chops every layer into dashes)
    float blocky = (1.0 - min(bedding, 1.0)) * (1.0 - min(bedding, 1.0));
    float tone = clamp(
      0.5 + (band - 0.60) * 1.25 * bedding
        + (nM.g - 0.45) * 0.40 * variation
        + (c0 - 0.45) * 0.55 * blocky,
      0.10, 1.0
    );
    vec3 stone = mix(uColRock, uColRockHi, tone);
    stone = mix(stone, mix(uColRock * 1.04, uColRockHi * 1.10, tone) * vec3(0.96, 0.99, 1.04), alpine);
    stone = mix(stone, mix(uColRock * 0.72, uColRockHi * 0.80, tone), humid);
    stone = mix(stone, mix(mix(uColRock, uColDune, 0.55), mix(uColRockHi, uColDune, 0.75), tone), desert);
    stone = mix(stone, mix(uColRedRock, uColRedRock2, tone), canyon * 0.85);
    rockColor = applyPalettePost(stone);

    // regional mineral drift, warm to cool
    float drift = (nL.b - 0.45) * variation;
    rockColor *= vec3(1.0 + drift * 0.10, 1.0 + drift * 0.03, 1.0 - drift * 0.08);

    // optional: sandstone strata hues on every rock, at the rock's own
    // brightness (the palette still decides how light the stone is)
    if (uSurfV2Sandstone > 0.001) {
      float hM = SV2_STRATA_BASE + max(wp.y - uSeaLevel, 0.0)
        / max(uHeightScale - uSeaLevel, 1.0) * SV2_STRATA_SPAN;
      vec3 strata = sv2Strata(hM + (nM.r - 0.72) * 22.0);
      rockColor = mix(
        rockColor,
        strata / max(dot(strata, SV2_LUMA), 1e-3) * dot(rockColor, SV2_LUMA),
        uSurfV2Sandstone
      );
    }

    // joints along the cell borders, vertical stains on steep faces, shade
    // under the ledges
    float joints = 1.0 - smoothstep(0.12, 0.30, c0);
    rockColor *= 1.0 - joints * 0.22 * (0.5 + alpine * 0.5 + humid * 0.3);
    rockColor *= mix(1.0, mix(0.84, 1.10, streak), smoothstep(0.25, 0.60, slope) * 0.8);
    rockColor *= mix(1.0, 0.66 + 0.48 * b0, min(uSurfV2Relief, 1.0));

    // moss on damp ledges, pale lichen on cold stone
    float damp = humid * 0.75
      + (1.0 - alpine) * (1.0 - desert) * (1.0 - canyon) * smoothstep(0.40, 0.75, cl.moist) * 0.35;
    float moss = damp * smoothstep(0.50, 0.80, nM.b + (1.0 - slope) * 0.35 + concave * 0.30);
    rockColor = mix(
      rockColor,
      applyPalettePost(mix(uColForest, uColGrass, 0.4)) * 0.8,
      moss * 0.55 * variation
    );
    rockColor *= mix(
      vec3(1.0), vec3(1.12, 1.14, 1.02),
      alpine * smoothstep(0.55, 0.80, nM.b) * 0.5 * variation
    );
  }

  // --------------------------------------------------------------- ground
  vec3 ground = baseAlbedo;
  float patchField = nL.g * 0.6 + nM.r * 0.4;   // mean ~0.56

  // plant cover swings between dry and lush
  float dryness = smoothstep(0.50, 0.75, patchField - (cl.moist - 0.5) * 0.35);
  float lushness = smoothstep(0.45, 0.80, nM.b + concave * 0.5 + (cl.moist - 0.5) * 0.4);
  vec3 lush = applyPalettePost(mix(uColForest, uColJungle, smoothstep(0.50, 0.80, tempEff)));
  ground = mix(ground, applyPalettePost(uColDryGrass), plantCover * dryness * 0.38 * variation);
  ground = mix(ground, lush * 0.92, plantCover * lushness * 0.32 * variation);

  // bare earth breaks the plant cover up; plants gather in the hollows
  vec3 earth = applyPalettePost(mix(uColDryGrass, uColRock, 0.42) * vec3(0.80, 0.70, 0.60));
  float vegetationField = nL.g * 0.62 + nM.b * 0.30
    + concave * 0.35 + (cl.moist - 0.5) * 0.20;
  float bare = (1.0 - smoothstep(0.27, 0.40, vegetationField)) * plantCover * uSurfV2Breakup;
  ground = mix(ground, earth, bare);

  // ground without plants (tundra, steppe, dry flats): tone patches
  ground *= 1.0 + (patchField - 0.56) * 0.30 * variation * (1.0 - plantCover) * (1.0 - sand);

  // sand: two palette tones, ripple shading
  vec3 sandTone = applyPalettePost(
    mix(uColSand, uColDune, clamp(0.5 + (nM.b - 0.45) * 1.6, 0.0, 1.0))
  );
  ground = mix(ground, mix(ground, sandTone, 0.6 * variation) * (1.0 + rippleShade * 0.05), sand);

  // scree between the ground and the rock
  vec3 screeColor = mix(earth, plainRock, 0.6) * (0.80 + 0.45 * d0);
  ground = mix(ground, screeColor, scree * 0.75 * (1.0 - snow));

  vec3 albedo = mix(ground, rockColor, rock);
  // hollows hold moisture and litter
  albedo *= mix(1.0, 0.84, concave * (1.0 - rock));
  // grain: coarse on rock and earth, fine on sand
  albedo *= mix(1.0, (0.86 + 0.28 * c0) * (0.80 + 0.34 * d0), mix(1.0, 0.55, sand));

  // ----------------------------------------------------------------- snow
  // smooth and bright, with wind-packed tone and blue shade in the hollows
  vec3 snowColor = applyPalettePost(uColSnow) * (0.965 + 0.05 * nM.r);
  snowColor = mix(
    snowColor,
    snowColor * vec3(0.84, 0.91, 1.0),
    clamp(concave * 0.55 + (0.72 - nM.r) * 0.25, 0.0, 0.5)
  );
  albedo = mix(albedo, snowColor, snow);

  // ---- shore: pale mineral ring just above the waterline, wet at the edge
  if (uSeaLevel > 0.5 && uSurfV2Shore > 0.001) {
    float seaM = hRel / max(uHeightScale, 1.0) * SV2_HEIGHT_SPAN;
    float ring = (1.0 - smoothstep(1.5, 6.0, seaM)) * smoothstep(0.0, 0.9, seaM);
    albedo = mix(albedo, vec3(0.56, 0.52, 0.47), ring * 0.20 * bareRock * uSurfV2Shore);
    albedo *= mix(1.0, mix(0.50, 1.0, smoothstep(0.1, 1.5, seaM)), uSurfV2Shore);
  }

  result.albedo = max(albedo, vec3(0.0));
  return result;
}
`
);
const PALETTE_KEYS = [
  "deep",
  "shallow",
  "sand",
  "dune",
  "dryGrass",
  "grass",
  "forest",
  "jungle",
  "swamp",
  "tundra",
  "redRock",
  "redRock2",
  "rock",
  "rockHi",
  "snow",
  "foam"
];
const EARTH_PALETTE = {
  deep: [0.012, 0.075, 0.14],
  shallow: [0.06, 0.29, 0.33],
  sand: [0.56, 0.47, 0.3],
  dune: [0.62, 0.49, 0.29],
  dryGrass: [0.38, 0.33, 0.15],
  grass: [0.13, 0.26, 0.085],
  forest: [0.052, 0.14, 0.055],
  jungle: [0.035, 0.125, 0.045],
  swamp: [0.09, 0.13, 0.07],
  tundra: [0.3, 0.29, 0.24],
  redRock: [0.42, 0.235, 0.14],
  redRock2: [0.56, 0.37, 0.21],
  rock: [0.26, 0.235, 0.215],
  rockHi: [0.38, 0.365, 0.355],
  snow: [0.87, 0.89, 0.93],
  foam: [0.82, 0.9, 0.94]
};
function clonePalette(src = EARTH_PALETTE) {
  const out = {};
  for (const k of PALETTE_KEYS) out[k] = [...src[k]];
  return out;
}
const UNIFORM_MAP = {
  deep: "uColDeep",
  shallow: "uColShallow",
  sand: "uColSand",
  dune: "uColDune",
  dryGrass: "uColDryGrass",
  grass: "uColGrass",
  forest: "uColForest",
  jungle: "uColJungle",
  swamp: "uColSwamp",
  tundra: "uColTundra",
  redRock: "uColRedRock",
  redRock2: "uColRedRock2",
  rock: "uColRock",
  rockHi: "uColRockHi",
  snow: "uColSnow",
  foam: "uColFoam"
};
function createPaletteUniforms() {
  const u = {
    uPaletteSaturation: { value: 1 },
    uPaletteContrast: { value: 1 },
    uPaletteTint: { value: new THREE.Vector3(1, 1, 1) },
    uTerrainSunCol: { value: new THREE.Vector3(1, 0.94, 0.82) },
    uTerrainSunIntensity: { value: 1.25 },
    uTerrainSkyAmb: { value: new THREE.Vector3(0.36, 0.46, 0.62) },
    uTerrainBounce: { value: new THREE.Vector3(0.2, 0.16, 0.11) }
  };
  for (const key of PALETTE_KEYS) {
    u[UNIFORM_MAP[key]] = { value: new THREE.Vector3(0, 0, 0) };
  }
  return u;
}
function applyPlanetStyleToUniforms(uniforms, planetStyle) {
  if (!uniforms || !planetStyle) return;
  const pal = planetStyle.palette;
  for (const key of PALETTE_KEYS) {
    const uni = UNIFORM_MAP[key];
    if (uniforms[uni] && pal[key]) {
      uniforms[uni].value.set(pal[key][0], pal[key][1], pal[key][2]);
    }
  }
  if (uniforms.uPaletteSaturation) uniforms.uPaletteSaturation.value = planetStyle.paletteSaturation ?? 1;
  if (uniforms.uPaletteContrast) uniforms.uPaletteContrast.value = planetStyle.paletteContrast ?? 1;
  if (uniforms.uPaletteTint && planetStyle.paletteTint) {
    uniforms.uPaletteTint.value.set(
      planetStyle.paletteTint[0],
      planetStyle.paletteTint[1],
      planetStyle.paletteTint[2]
    );
  }
  if (uniforms.uTerrainSunCol && planetStyle.sunColor) {
    uniforms.uTerrainSunCol.value.set(planetStyle.sunColor[0], planetStyle.sunColor[1], planetStyle.sunColor[2]);
  }
  if (uniforms.uTerrainSunIntensity) {
    uniforms.uTerrainSunIntensity.value = planetStyle.sunIntensity ?? 1.25;
  }
  if (uniforms.uTerrainSkyAmb && planetStyle.skyAmbient) {
    uniforms.uTerrainSkyAmb.value.set(planetStyle.skyAmbient[0], planetStyle.skyAmbient[1], planetStyle.skyAmbient[2]);
  }
  if (uniforms.uTerrainBounce && planetStyle.groundBounce) {
    uniforms.uTerrainBounce.value.set(
      planetStyle.groundBounce[0],
      planetStyle.groundBounce[1],
      planetStyle.groundBounce[2]
    );
  }
}
const DEFAULT_PLANET_STYLE = {
  planetPreset: "earth",
  palettePreset: "earth",
  noisePreset: "default",
  palette: clonePalette(),
  paletteSaturation: 1,
  paletteContrast: 1,
  paletteTint: [1, 1, 1],
  sunColor: [1, 0.94, 0.82],
  sunIntensity: 1.25,
  skyAmbient: [0.36, 0.46, 0.62],
  groundBounce: [0.2, 0.16, 0.11],
  fogTint: null,
  // null = use engine default
  skyTint: null,
  customEdits: false
};
const MANUAL_ACTIVE_COMMON_SAMPLERS = /* @__PURE__ */ new Set([
  // Manual surface weights reuse the two authoring mask units. Keeping a
  // second pair of samplers here is what pushed the hybrid shader over the
  // guaranteed WebGL2 fragment budget once the surface atlas was enabled.
  "uPaintBiomeTexture",
  "uPaintPropsTexture",
  "uManualHeightTexture",
  "uTileOccupancy",
  "uDestructionTexture"
]);
const MANUAL_COMMON_UNIFORMS_GLSL = COMMON_UNIFORMS_GLSL.replace(
  /^uniform sampler2D ([A-Za-z0-9_]+);.*$/gm,
  (line, name) => MANUAL_ACTIVE_COMMON_SAMPLERS.has(name) ? line : ""
);
const TERRAIN_COMMON_UNIFORMS_GLSL = COMMON_UNIFORMS_GLSL.replace(
  /^uniform sampler2D (uManualSurfaceTextureA|uManualSurfaceTextureB|uSplineAuxTexture);.*$/gm,
  ""
);
const INFINITE_FIELD_CACHE_STRICT_GLSL = INFINITE_FIELD_CACHE_GLSL.replace(
  "  return heightAt(xz);\n}",
  "  return 0.0;\n}"
);
const MANUAL_HEIGHT_GLSL = (
  /* glsl */
  `
${MANUAL_SURFACE_WEIGHTS_GLSL}

float manualHeightOffsetAt(vec2 xz) {
  if (uManualEnabled < 0.5) return 0.0;
  vec2 uv = (xz - uManualOrigin) / max(uManualSpan, vec2(1.0));
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  return textureLod(uManualHeightTexture, uv, 0.0).r;
}

// Manual Terrain owns its complete height and surface fields. These stubs keep
// shared analysis/debug code source-compatible without activating the standard
// paint, spline, import, erosion, Studio bake, or Infinite cache samplers.
float paintHeightOffsetAt(vec2 xz) { return 0.0; }
vec4 paintBiomeAt(vec2 xz) { return vec4(0.0); }
float splineHeightOffsetAt(vec2 xz) { return 0.0; }
vec4 splineMaskAt(vec2 xz) { return vec4(0.0); }

vec2 destructionSampleAt(vec2 xz) {
  if (uDestructionEnabled < 0.5) return vec2(0.0);
  vec2 uv = (xz - uDestructionOrigin) / max(uDestructionSpan, vec2(1.0));
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec2(0.0);
  return textureLod(uDestructionTexture, uv, 0.0).rg;
}
float destructionOffsetAt(vec2 xz) { return destructionSampleAt(xz).r; }
float destructionScorchAt(vec2 xz) { return destructionSampleAt(xz).g; }

float heightAtWithClimate(vec2 xz, Climate climate) {
  return manualHeightOffsetAt(xz) + destructionOffsetAt(xz);
}

float heightAt(vec2 xz) {
  return manualHeightOffsetAt(xz) + destructionOffsetAt(xz);
}

float moistureAt(vec2 xz) {
  return climateAt(xz * uFrequency + uSeedOffset).moist;
}

float stackHeight2D(vec2 xz, Climate climate) {
  return clamp(manualHeightOffsetAt(xz) / max(uHeightScale, 1e-3), 0.0, 1.0);
}
`
);
const MANUAL_TERRAIN_CACHE_GLSL = (
  /* glsl */
  `
float terrainCachedHeightAt(vec2 xz) {
  return manualHeightOffsetAt(xz);
}
`
);
const HYBRID_TILE_TERRAIN_CACHE_GLSL = (
  /* glsl */
  `
float terrainCachedHeightAt(vec2 xz) {
  return heightAt(xz);
}
`
);
const MANUAL_TERRAIN_CLIMATE_GLSL = (
  /* glsl */
  `
Climate terrainCachedClimateAt(vec2 xz) {
  return climateAt(xz * uFrequency + uSeedOffset);
}
`
);
const DEFAULT_TERRAIN_GRAPH_COLOR_GLSL = (
  /* glsl */
  `
vec3 applyTerrainGraphColor(vec3 fallback, vec2 xz, float h01, float slope, float detail, float moisture) {
  return fallback;
}
`
);
const TERRAIN_DETAIL_STUB_GLSL = (
  /* glsl */
  `
uniform float uTerrainDetailDebug;
uniform float uTerrainDetailNormalStrength;
uniform float uTerrainDetailScale;

struct TerrainDetailResult {
  vec3 albedo;
  float detail;
  float fade;
  float rockMask;
  float shoreMask;
};

float terrainDetailQualityFactor() { return 0.0; }
float terrainDetailEnabled() { return 0.0; }
float terrainDetailRelief(vec3 worldPos, vec3 n, float scale) { return 0.5; }

TerrainDetailResult applyTerrainDetailLayer(
  TerrainColorResult tc, Climate cl, BiomeWeights bw, vec3 worldPos,
  vec3 normalGeo, float hC, float hRel, float h01, float slope, float jitter
) {
  TerrainDetailResult result;
  result.albedo = tc.albedo;
  result.detail = 0.5;
  result.fade = 0.0;
  result.rockMask = tc.rockBlend;
  result.shoreMask = 0.0;
  return result;
}
`
);
const SURFACE_TEXTURE_STUB_GLSL = (
  /* glsl */
  `
uniform float uSurfReveal;
struct SurfaceTexResult {
  vec3 albedo;
  vec3 normal;
  float ao;
  float rough;
  float amount;
};

SurfaceTexResult applySurfaceMaterials(
  vec3 baseAlbedo, vec3 n, vec3 baseNormal, vec3 nGeo, vec3 wpos, float dist,
  TerrainColorResult tc, Climate cl, BiomeWeights bw, float slope, float hRel,
  float h01, float detail, float jitter
) {
  SurfaceTexResult result;
  result.albedo = baseAlbedo;
  result.normal = n;
  result.ao = 1.0;
  result.rough = 0.8;
  result.amount = 0.0;
  return result;
}
`
);
function resolveTerrainVariant(variant = "full") {
  if (variant === "manual-empty-base" || variant === "manual-base") {
    return { name: variant, detail: true, surface: false, manual: true, manualSurface: false };
  }
  if (variant === "manual-surface") {
    return { name: "manual-surface", detail: true, surface: true, manual: true, manualSurface: true };
  }
  if (variant === "hybrid-base") {
    return { name: "hybrid-base", detail: true, surface: false, manual: false, manualSurface: false, tileOnly: true };
  }
  if (variant === "manual-empty") {
    return { name: "manual-empty", detail: true, surface: false, manual: true, manualSurface: false };
  }
  if (variant === "manual") {
    return { name: "manual", detail: true, surface: true, manual: true, manualSurface: true };
  }
  if (variant === "hybrid-surface") {
    return { name: "hybrid-surface", detail: true, surface: true, manual: false, manualSurface: true, tileOnly: true };
  }
  if (variant === "hybrid") {
    return { name: "hybrid", detail: true, surface: true, manual: false, manualSurface: true, tileOnly: true };
  }
  if (variant === "v2") {
    return { name: "v2", detail: false, surface: false, manualSurface: false, proceduralV2: true };
  }
  if (variant === "base") return { name: "base", detail: true, surface: false, manualSurface: false };
  if (variant === "detail") return { name: "detail", detail: true, surface: false, manualSurface: false };
  if (variant === "surface") return { name: "surface", detail: true, surface: true, manualSurface: false };
  return { name: "full", detail: true, surface: true, manual: false, manualSurface: false };
}
function terrainShaderFamily(variant) {
  const families = {
    base: "base",
    detail: "base",
    v2: "v2",
    surface: "surface",
    full: "surface",
    "manual-empty-base": "manual-empty",
    "manual-base": "manual-empty",
    "manual-empty": "manual-empty",
    "manual-surface": "manual-surface",
    manual: "manual-surface",
    "hybrid-base": "hybrid-base",
    "hybrid-surface": "hybrid-surface",
    hybrid: "hybrid-surface"
  };
  return families[variant] ?? variant;
}
const resolveTerrainWorldMode = (worldMode) => worldMode === "infinite" || worldMode === "shared" ? worldMode : "studio";
const buildTerrainCacheGLSL = (features, worldMode) => {
  if (features.manual) return MANUAL_TERRAIN_CACHE_GLSL;
  if (features.tileOnly || worldMode === "studio") return HYBRID_TILE_TERRAIN_CACHE_GLSL;
  return worldMode === "infinite" ? INFINITE_FIELD_CACHE_STRICT_GLSL : INFINITE_FIELD_CACHE_GLSL;
};
const buildVertex = (heightGLSL, variant = "full", requestedWorldMode = "studio") => {
  const worldMode = resolveTerrainWorldMode(requestedWorldMode);
  const features = resolveTerrainVariant(variant);
  const manual = features.manual;
  const terrainCacheGLSL = buildTerrainCacheGLSL(features, worldMode);
  const commonUniformsGLSL = manual ? MANUAL_COMMON_UNIFORMS_GLSL : TERRAIN_COMMON_UNIFORMS_GLSL;
  const preview = variant === "preview";
  return (
    /* glsl */
    `
${commonUniformsGLSL}
${TERRAIN_CLOUD_SHADOW_GLSL}
${NOISE_GLSL}
${BIOME_GLSL}
${heightGLSL}
${terrainCacheGLSL}

${MINI_BEVEL_GLSL}
uniform float uSkirtDepth;
uniform float uPlinthBaseY;
uniform float uWallThickness;
${preview ? "uniform float uEps;" : ""}

attribute float aSkirt;
attribute float aLod;
attribute float aWall;   // 1 on the dedicated circular radial-wall mesh, else 0
attribute float aMorph;  // 1 on the shared per-LOD chunk grids (absent = 0)
uniform vec4 uLodGridSegments;   // quads per chunk side, LOD 0..3
#ifdef USE_INSTANCING
attribute float aMorphK; // Infinite World: per-chunk temporal geomorph factor
attribute vec4 aEdgeLod; // north/east/south/west shared edge shape (level + morph)

float infiniteGridSegments(float level) {
  return level < 0.5 ? uLodGridSegments.x : level < 1.5 ? uLodGridSegments.y
    : level < 2.5 ? uLodGridSegments.z : uLodGridSegments.w;
}

#endif

// CDLOD geomorphing. A vertex of LOD L slides its odd grid indices onto the
// even neighbours (= the LOD L+1 grid) as its distance goes from
// uLodMorphStart[L] to uLodMorphEnd[L]. The engine places that band strictly
// between the chunk switch distances (half a chunk diagonal inside each), so a
// chunk is already exactly the coarser shape when it swaps geometry and still
// exactly the finer shape when it swaps back: LOD changes never pop. The
// metric matches the CPU selection: horizontal distance + camera height.
uniform vec3 uLodMorphStart;
uniform vec3 uLodMorphEnd;


#ifdef USE_INSTANCING
// Corners stay at their analytic height. Along a shared border both chunks
// use exactly the same knots and temporal blend, even during LOD transitions.
float infiniteEdgeState(vec3 grid, out vec2 axis) {
  axis = vec2(0.0);
  float state = -1.0;
  if (uInfiniteMode > 0.5) {
    if (grid.z < 0.00001) { axis = vec2(1.0, 0.0); state = aEdgeLod.x; }
    else if (grid.x > 0.99999) { axis = vec2(0.0, 1.0); state = aEdgeLod.y; }
    else if (grid.z > 0.99999) { axis = vec2(1.0, 0.0); state = aEdgeLod.z; }
    else if (grid.x < 0.00001) { axis = vec2(0.0, 1.0); state = aEdgeLod.w; }
  }
  return state;
}

float infiniteEdgeCurve(vec2 origin, vec2 axis, float t, float segments) {
  float index = min(floor(t * segments), segments - 1.0);
  float a = index / segments;
  float b = (index + 1.0) / segments;
  return mix(terrainCachedHeightAt(origin + axis * (a * uChunkSize)),
    terrainCachedHeightAt(origin + axis * (b * uChunkSize)),
    clamp((t - a) * segments, 0.0, 1.0));
}

float infiniteStitchedHeight(vec2 xz, vec3 grid, float height) {
  vec2 axis;
  float state = infiniteEdgeState(grid, axis);
  float result = height;
  if (state >= 0.0) {
    float level = floor(state);
    float t = dot(grid.xz, axis);
    vec2 origin = xz - axis * (t * uChunkSize);
    float fine = infiniteEdgeCurve(origin, axis, t, infiniteGridSegments(level));
    float coarse = infiniteEdgeCurve(origin, axis, t, infiniteGridSegments(min(3.0, level + 1.0)));
    result = mix(fine, coarse, fract(state));
  }
  return result;
}
#endif

vec3 terrainMorphedGrid(vec3 grid) {
  #ifdef USE_INSTANCING
    vec2 edgeAxis;
    float edgeState = infiniteEdgeState(grid, edgeAxis);
    if (aMorph > 0.5 && edgeState >= 0.0) {
      // Collapse extra boundary vertices onto shared knots. This also handles
      // custom segment ladders that are not exact powers of two.
      float edgeSegments = infiniteGridSegments(floor(edgeState));
      float t = dot(grid.xz, edgeAxis);
      float snapped = floor(t * edgeSegments + 0.0001) / edgeSegments;
      grid.xz += edgeAxis * (snapped - t);
      return grid;
    }
  #endif
  if (aMorph < 0.5 || aLod > 2.5) return grid;
  float segments = aLod < 0.5 ? uLodGridSegments.x : aLod < 1.5 ? uLodGridSegments.y : uLodGridSegments.z;
  float coarser = aLod < 0.5 ? uLodGridSegments.y : aLod < 1.5 ? uLodGridSegments.z : uLodGridSegments.w;
  // only an exact 2:1 ladder collapses onto the next level's vertices
  if (abs(coarser * 2.0 - segments) > 0.5) return grid;
  #ifdef USE_INSTANCING
    // Infinite World chunks are instanced: their LOD changes are animated per
    // chunk by InfiniteWorld (temporal geomorph), settled chunks sit at 0.
    float morph = clamp(aMorphK, 0.0, 1.0);
    if (morph <= 0.0) return grid;
  #else
    vec4 base = modelMatrix * vec4(grid, 1.0);
    float viewDistance = length(vec3(base.x - cameraPosition.x, cameraPosition.y, base.z - cameraPosition.z));
    float morphStart = aLod < 0.5 ? uLodMorphStart.x : aLod < 1.5 ? uLodMorphStart.y : uLodMorphStart.z;
    float morphEnd = aLod < 0.5 ? uLodMorphEnd.x : aLod < 1.5 ? uLodMorphEnd.y : uLodMorphEnd.z;
    if (morphEnd <= morphStart) return grid;
    float morph = clamp((viewDistance - morphStart) / (morphEnd - morphStart), 0.0, 1.0);
  #endif
  vec2 index = floor(grid.xz * segments + 0.5);
  grid.xz -= mod(index, 2.0) / segments * morph;
  return grid;
}

varying vec3  vWorldPos;
varying float vLod;
varying float vSkirt;
varying float vWall;
varying float vWallMesh;
varying float vCutRimH;   // surface height above this column (Mini cut strata)
${preview ? "varying vec3 vTerrainPreviewNormal;" : ""}

void main() {
  vec3 terrainGrid = terrainMorphedGrid(position);
  vec4 localPosition = vec4(terrainGrid, 1.0);
  #ifdef USE_INSTANCING
    localPosition = instanceMatrix * localPosition;
  #endif
  vec4 wp = modelMatrix * localPosition;
  vec2 squareXZ = wp.xz;
  float bevelFolded = 0.0;
  if ((uMiniTerrainBevel > 0.0 || uMiniHexagon > 0.5) && uInfiniteMode < 0.5) {
    wp.xz = miniBevelPoint(wp.xz, uBoardHalf, uMiniTerrainBevel, uMiniBevelRounded);
    bevelFolded = step(0.01, distance(wp.xz, squareXZ));
  }
  float h = terrainCachedHeightAt(wp.xz);
  #ifdef USE_INSTANCING
    if (aMorph > 0.5 && uInfiniteMode > 0.5) h = infiniteStitchedHeight(wp.xz, terrainGrid, h);
  #endif
${preview ? (
      /* glsl */
      `
  // Smooth lighting for the lightweight Node preview. Two extra height
  // samples per vertex are much cheaper than evaluating the graph per pixel,
  // and interpolate cleanly across the visible terrain triangles.
  float normalEps = max(uEps, 0.001);
  float hNormalX = terrainCachedHeightAt(wp.xz + vec2(normalEps, 0.0));
  float hNormalZ = terrainCachedHeightAt(wp.xz + vec2(0.0, normalEps));
  vTerrainPreviewNormal = normalize(vec3(
    -(hNormalX - h) / normalEps,
    1.0,
    -(hNormalZ - h) / normalEps
  ));
`
    ) : ""}

  float skirt = aSkirt;
  float wall = 0.0;   // outer-perimeter skirt -> plinth wall
  if (uInfiniteMode < 0.5) {
    if (uUseTiles > 0.5) {
      if (uTileShape > 0.5) {
        if (aWall > 0.5) {
          // Dedicated radial wall: top follows the same single analytic
          // terrain sample; the base ring drops to the plinth.
          wall = aSkirt;
          skirt = 0.0;
        } else {
          // Retain both terrain-toned crack covers. Either neighbour can be
          // the finer LOD, so fixed-side ownership can expose a T-junction.
          skirt = aSkirt;
          wall = 0.0;
        }
      } else {
        // multi-cell square assembly: only skirts on a cell edge facing empty
        // space become the plinth wall; shared seams stay continuous terrain.
        vec3 tw = tileWall(squareXZ);
        float onOuter = step(0.5, tw.x);
        skirt = aSkirt;
        wall = aSkirt * onOuter;
        skirt *= 1.0 - onOuter;
        wp.xz += tw.yz * (wall * uWallThickness);
      }
    } else {
      float bx = abs(squareXZ.x);
      float bz = abs(squareXZ.y);
      float onOuter = step(uBoardHalf - 1.0, bx) + step(uBoardHalf - 1.0, bz);
      // outer-edge skirt verts become the plinth wall; interior skirts unchanged
      wall = skirt * step(0.5, onOuter);
      skirt *= 1.0 - step(0.5, onOuter);
      // flare the wall base outward (away from the board) so it sits OUTSIDE the
      // water plane edge — no z-fighting with the water, and it leans over any
      // terrain edge that dips below the waterline so the side never shows through.
      vec2 outDir = vec2(step(uBoardHalf - 1.0, bx) * sign(wp.x),
                         step(uBoardHalf - 1.0, bz) * sign(wp.z));
      wp.xz += outDir * (wall * uWallThickness);
    }
  }

  // Mini: an interior chunk skirt folded onto the cut outline would lie in the
  // section wall; keep it on the surface (degenerate) instead.
  skirt *= 1.0 - bevelFolded;

  // interior skirt drops by uSkirtDepth; the perimeter wall drops all the way to
  // the plinth base so the terrain's own edge masks the under-the-map view at
  // whatever LOD the border chunks are rendered at.
  wp.y = mix(h - skirt * uSkirtDepth, uPlinthBaseY, wall);

  vWorldPos = wp.xyz;
  vLod = aLod;
  vSkirt = max(skirt, wall);
  vWall = wall;
  vWallMesh = aWall;
  vCutRimH = h;

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
  );
};
const buildFragmentSource = (heightGLSL, graphColorGLSL = DEFAULT_TERRAIN_GRAPH_COLOR_GLSL, variant = "full", requestedWorldMode = "studio", surface = null) => {
  const worldMode = resolveTerrainWorldMode(requestedWorldMode);
  const features = resolveTerrainVariant(variant);
  const terrainCacheGLSL = buildTerrainCacheGLSL(features, worldMode);
  const commonUniformsGLSL = features.manual ? MANUAL_COMMON_UNIFORMS_GLSL : TERRAIN_COMMON_UNIFORMS_GLSL;
  const terrainHeightGLSL = features.manual || worldMode === "infinite" ? "" : `${TERRAIN_HEIGHT_TEX_GLSL}
${NEAR_BAKE_BLOCK}${worldMode === "studio" ? `
${CLIMATE_CACHE_BLOCK}` : ""}`;
  const climateCacheGLSL = features.manual ? MANUAL_TERRAIN_CLIMATE_GLSL : worldMode === "shared" && !features.tileOnly ? TERRAIN_CLIMATE_CACHE_GLSL : worldMode === "infinite" ? INFINITE_CLIMATE_GLSL : "";
  return (
    /* glsl */
    `
precision highp float;

${commonUniformsGLSL}
${TERRAIN_CLOUD_SHADOW_GLSL}
${features.manual ? "" : features.manualSurface && features.tileOnly ? (
      /* glsl */
      `
#ifdef SURFACE_ARRAYS
vec3 applyImportedImageryAlbedo(vec3 baseAlbedo, vec2 xz) { return baseAlbedo; }
#else
${IMPORTED_IMAGERY_ALBEDO_GLSL}
#endif
`
    ) : IMPORTED_IMAGERY_ALBEDO_GLSL}
${NOISE_GLSL}
${BIOME_GLSL}
${heightGLSL}
${terrainHeightGLSL}
${terrainCacheGLSL}
${climateCacheGLSL}
${PALETTE_UNIFORMS_GLSL}
${TERRAIN_COLOR_FUNCTIONS_GLSL}
${graphColorGLSL}
${surface?.procedural ? `${SURFACE_TEXTURE_STUB_GLSL}
uniform vec4 uProceduralSurfaceParams[128];
${SURFACE_SAMPLE_GLSL}
${surface.body.replaceAll("uSurfaceGraphParams", "uProceduralSurfaceParams")}` : features.surface ? SURFACE_TEXTURE_UNIFORMS_GLSL + SURFACE_TEXTURE_FUNCTIONS_GLSL : SURFACE_TEXTURE_STUB_GLSL}
${features.detail ? TERRAIN_DETAIL_GLSL : TERRAIN_DETAIL_STUB_GLSL}
${features.proceduralV2 ? SURFACE_V2_GLSL : ""}

uniform float uNormalStrength;
uniform float uAO;
uniform float uGrid;
uniform float uLodDebug;
uniform float uMergeDebug;   // 1 = tint merged-group / macro-proxy meshes
uniform float uColorMode;
uniform float uEps;
${worldMode === "studio" && !features.manual ? "uniform int uTerrainNormalSampleCount;" : ""}
uniform vec3  uPlinthColor;
${MINI_CUT_GLSL}
uniform float uAnalysisEnabled;
uniform float uAnalysisMode;
uniform float uAnalysisOpacity;
uniform float uAnalysisMin;
uniform float uAnalysisMax;
uniform float uAnalysisThresholdA;
uniform float uAnalysisThresholdB;
uniform float uAnalysisContourSpacing;
uniform float uAnalysisContourStrength;

// Underwater caustics — focused sunlight projected on submerged terrain,
// visible through the surface as well as when diving. World-XZ projection
// keeps them seamless across chunks (Tile + Infinite).
// Wave uniforms mirror the active water material so floor caustics drift with
// the surface ripples (refraction through the wavy water plane).
uniform float uCausticStrength;  // user strength (0 = off)
uniform float uCausticBlend;     // projected caustic activation 0..1
uniform float uCausticScale;     // user scale multiplier
uniform float uCausticSpeed;     // user speed multiplier
uniform vec3  uCausticColor;
uniform float uCausticDepthFade; // depth (world units) over which caustics fade
uniform float uCausticMinDepth;  // no caustics closer than this to the surface
uniform float uCausticMinDepthFalloff;
uniform float uCausticWaterAnim;
uniform float uCausticAnimSpeed;
uniform float uCausticWaveSpeed;
uniform float uCausticWaveScale;
uniform float uCausticWaveStrength;
uniform float uCausticLargeWaveStr;
uniform float uCausticSmallWaveStr;
uniform float uCausticRippleLegacy; // 1 = legacy water ripples, 0 = realistic
uniform vec2  uCausticWaveDir;

varying vec3  vWorldPos;
varying float vLod;
varying float vSkirt;
varying float vWall;
varying float vWallMesh;
varying float vCutRimH;

const vec3 LOD_COLORS[4] = vec3[4](
  vec3(0.90, 0.28, 0.30),
  vec3(0.96, 0.65, 0.14),
  vec3(0.96, 0.85, 0.04),
  vec3(0.23, 0.51, 0.96)
);

// Merge-debug colour ramp keyed off aLod (4..8 = quadtree fold tier). Small
// folds (2x2) read green, then yellow → orange → red → magenta as larger
// blocks fold, so the nested quadtree structure is legible.
vec3 mergeTierColor(float vlod) {
  float t = clamp(vlod - 4.0, 0.0, 4.0);
  if (t < 1.0)      return mix(vec3(0.18, 0.95, 0.45), vec3(0.95, 0.95, 0.15), t);
  else if (t < 2.0) return mix(vec3(0.95, 0.95, 0.15), vec3(0.98, 0.55, 0.10), t - 1.0);
  else if (t < 3.0) return mix(vec3(0.98, 0.55, 0.10), vec3(0.95, 0.20, 0.20), t - 2.0);
  else              return mix(vec3(0.95, 0.20, 0.20), vec3(0.95, 0.20, 0.95), t - 3.0);
}

// Moving Voronoi boundaries approximate the light focused between neighboring
// wave lenses. The distance between the two closest sites produces connected
// cells rather than isolated blobs or a repeating interference tile.
float causticCellEdges(vec2 uv, float t, float defocus) {
  vec2 cell = floor(uv);
  vec2 f = fract(uv);
  float nearest = 10.0;
  float second = 10.0;
  vec2 nearestDelta = vec2(0.0);
  vec2 secondDelta = vec2(1.0);
  for (int y = -1; y <= 1 + uLoopGuard; y++) {
    for (int x = -1; x <= 1 + uLoopGuard; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 id = cell + offset;
      vec2 phase = 6.28318 * vec2(
        hash12(id + vec2(17.3, 41.7)),
        hash12(id + vec2(83.1, 13.9))
      );
      vec2 site = offset + 0.5 + 0.30 * sin(phase + t * vec2(0.61, 0.79));
      vec2 delta = site - f;
      float d = dot(delta, delta);
      if (d < nearest) {
        second = nearest;
        secondDelta = nearestDelta;
        nearest = d;
        nearestDelta = delta;
      } else if (d < second) {
        second = d;
        secondDelta = delta;
      }
    }
  }
  // Distance to the bisector avoids broad white blobs when two sites approach.
  float edgeDistance = (second - nearest)
    / max(2.0 * length(secondDelta - nearestDelta), 0.001);
  float footprint = length(fwidth(uv)) * 0.45;
  float coreWidth = mix(0.014, 0.032, defocus);
  float haloWidth = mix(0.048, 0.080, defocus);
  float coreFilter = sqrt(coreWidth * coreWidth + footprint * footprint);
  float haloFilter = sqrt(haloWidth * haloWidth + footprint * footprint);
  float core = exp2(-2.0 * edgeDistance * edgeDistance / (coreFilter * coreFilter))
    * (0.014 / coreFilter);
  float halo = exp2(-2.0 * edgeDistance * edgeDistance / (haloFilter * haloFilter))
    * (0.048 / haloFilter);
  // Preserve light energy as lines become subpixel, then fade unresolved cells.
  // Widening a full-bright line with fwidth made distant water look milky.
  float resolved = 1.0 - smoothstep(0.16, 0.48, footprint);
  return (core * 0.82 + halo * 0.18) * resolved;
}

// Ripple height at the water surface — matches legacy or realistic water shaders.
float causticRippleLayer(vec2 p, float t, float scale, float speed) {
  vec2 drift = uCausticWaveDir * t * speed;
  float h = vnoise(p * scale + drift);
  h += 0.45 * vnoise(p * scale * 2.4 - drift * 1.3);
  return h;
}

float causticRippleHeight(vec2 rp, float t) {
  float legacyH = vnoise(rp + vec2(t * 0.6, t * 0.45));
  legacyH += 0.5 * uCausticSmallWaveStr * vnoise(rp * 2.7 - vec2(t * 0.8, t * 0.3));
  float realisticH =
      causticRippleLayer(rp, t, 1.0, uCausticWaveSpeed) * uCausticLargeWaveStr
    + causticRippleLayer(rp, t, 2.6, uCausticWaveSpeed * 1.3) * uCausticSmallWaveStr;
  return mix(realisticH, legacyH, step(0.5, uCausticRippleLegacy));
}

// Surface slope refracts sunlight — shift caustic sampling to follow the waves.
vec2 causticSurfaceRefraction(vec2 xz, float t) {
  vec2 rp = xz * 0.055 * uCausticWaveScale;
  float e = (uCausticRippleLegacy > 0.5)
    ? 1.6
    : (1.4 / max(uCausticWaveScale, 0.2));
  float r0 = causticRippleHeight(rp, t);
  float rX = causticRippleHeight(rp + vec2(e * 0.055, 0.0), t);
  float rZ = causticRippleHeight(rp + vec2(0.0, e * 0.055), t);
  return vec2(-(rX - r0), -(rZ - r0)) * uCausticWaveStrength;
}

// Bend the cell boundaries with broad surface waves, then overlay a weaker,
// smaller lens network. Both layers stay anchored in world space.
float causticPattern(vec2 xz, float t, vec2 refr, float depthSpread, float defocus) {
  // About eleven world units per cell at the default scale (formerly 33).
  float s = 0.09 / max(uCausticScale, 0.05);
  vec2 uv = (xz + refr * 2.8 * depthSpread) * s;
  vec2 warp = vec2(
    vnoise(uv * 0.78 + vec2(t * 0.035, 7.1)),
    vnoise(uv * 0.78 + vec2(4.3, 2.1 - t * 0.029))
  ) - 0.5;
  vec2 bent = uv + warp * 0.72;
  float broad = causticCellEdges(bent, t * 0.68, defocus);
  float fine = causticCellEdges(ROT2 * (bent * 1.57) + vec2(4.7, 1.3), t * 0.91, defocus);
  float lightVariation = vnoise(uv * 0.23 + vec2(13.2, 6.8));
  float filamentVariation = vnoise(bent * 2.1 + vec2(t * 0.08, -t * 0.05));
  float focus = smoothstep(0.20, 0.78, filamentVariation);
  float illumination = broad * (0.18 + 1.22 * focus) + fine * 0.16
    + broad * fine * 0.24;
  return clamp(illumination * (0.48 + 0.65 * lightVariation), 0.0, 1.0);
}

// Project caustics onto the submerged, upward-facing sea floor. World-XZ space
// → seamless across chunks (Tile + Infinite). Modulated by sun lighting and
// water depth so it genuinely sits in the environment, not on the lens.
vec3 applyTerrainCaustics(vec3 col, vec2 xz, float visibleHeight, vec3 nGeo, vec3 lightN) {
  float amt = uCausticStrength * uCausticBlend;
  if (amt < 0.001) return col;

  // Structural skirt and perimeter-wall geometry is not sea floor. Use the
  // visible faceted height because the analytic/baked height can be submerged
  // while a coarse rendered triangle is visibly above the water.
  if (vSkirt > 0.0001 || vWallMesh > 0.5) return col;
  float below = uSeaLevel - visibleHeight; // >0 only when the rendered surface is submerged
  if (below <= 0.0) return col;

  // shallow terrain near the shoreline catches the most light; deep fades out
  float depthFade = 1.0 - clamp(below / max(uCausticDepthFade, 1.0), 0.0, 1.0);
  depthFade *= depthFade;
  // upward-facing surfaces catch the light; vertical cliffs stay dark
  float upFace = clamp(nGeo.y * 1.1, 0.0, 1.0);
  upFace *= upFace;
  // sunlight drives the caustics — facets toward the sun are brightest, and the
  // whole effect dims when the sun is low (no light = no caustics)
  float sunFace = max(dot(lightN, uSunDir), 0.0);
  float sunUp = clamp(uSunDir.y * 2.0, 0.0, 1.0);
  float light = (0.35 + 0.65 * sunFace) * sunUp;

  float t = uTime * uCausticWaterAnim * uCausticAnimSpeed * uCausticSpeed;
  vec2 refr = causticSurfaceRefraction(xz, t);
  float depthSpread = 1.0 + below * 0.012;
  float defocus = smoothstep(4.0, max(uCausticDepthFade * 0.65, 5.0), below);
  float c = causticPattern(xz, t, refr, depthSpread, defocus);

  // Focused light reveals the floor's texture; a small scattered contribution
  // keeps dark rock readable without painting opaque white lines over it.
  float illumination = c * amt * depthFade * upFace * light;
  return col + (col * 1.65 + vec3(0.12)) * uCausticColor * illumination;
}

${features.manual ? "" : DRY_CANYON_SURFACE_GLSL}

vec3 applyTerrainDetailNormal2D(vec3 n, vec3 nGeo, vec3 worldPos, float fade, float rockMask, float shoreMask) {
  float strength = uTerrainDetailNormalStrength * fade * (0.45 + 0.55 * terrainDetailQualityFactor());
  if (strength <= 0.0001) return n;
  float scale = uTerrainDetailScale * mix(0.55, 1.25, terrainDetailQualityFactor());
  float e = max(0.45, 0.55 / max(scale, 0.0001));
  float c = terrainDetailRelief(worldPos, nGeo, scale);
  float dx = terrainDetailRelief(worldPos + vec3(e, 0.0, 0.0), nGeo, scale) - c;
  float dz = terrainDetailRelief(worldPos + vec3(0.0, 0.0, e), nGeo, scale) - c;
  float matStrength = strength * (0.55 + rockMask * 1.05 + shoreMask * 0.25);
  vec3 detailN = normalize(n + vec3(-dx * matStrength * 5.5, 0.0, -dz * matStrength * 5.5));
  return normalize(mix(n, detailN, terrainDetailEnabled()));
}

void main() {
  vec2 xz = vWorldPos.xz;

  // Circular assemblies still use square chunk meshes. Remove every chunk
  // fragment outside the disk so the original board cannot show through at zero
  // height. The radial wall (vWallMesh) sits ON the perimeter, so it is exempt.
  if (uInfiniteMode < 0.5 && uTileShape > 0.5 && vWallMesh < 0.5 && tileOccupiedAt(xz) < 0.5) discard;

  // Procedural terrain shading uses the same climate function as terrain
  // formation. Tile mode reads its four slow fields from the half-float,
  // generation-matched climate bake (exact at texel centres; the old 8-bit
  // cache quantized biome thresholds into visible colour steps) and keeps the
  // region jitter live; without the bake the exact live function runs.
${features.manual ? (
      /* glsl */
      `
  Climate cl = terrainCachedClimateAt(xz);
`
    ) : (
      /* glsl */
      `
${worldMode === "infinite" ? (
        /* glsl */
        `
  float infiniteFieldAvailable = 0.0;
  vec4 infiniteField = infiniteFieldSampleAt(xz, infiniteFieldAvailable);
  Climate cl = terrainInfiniteClimateAt(xz, infiniteField, infiniteFieldAvailable);
`
      ) : (
        /* glsl */
        `
#ifdef TERRAIN_CLIMATE_CACHE
  Climate cl = terrainStudioClimateAt(xz);
#else
  Climate cl = climateAt(xz * uFrequency + uSeedOffset);
#endif
`
      )}
`
    )}
  BiomeWeights bw = biomeWeightsAt(cl);
  vec4 paintedBiome = ${features.manual ? "vec4(0.0)" : "paintBiomeAt(xz)"};
  vec4 splineMask = ${features.manual ? "vec4(0.0)" : "splineMaskAt(xz)"};
  bw.desert = clamp(max(bw.desert, paintedBiome.r), 0.0, 1.0);
  bw.canyon = clamp(max(bw.canyon, max(paintedBiome.g, splineMask.r * (1.0 - splineMask.b))), 0.0, 1.0);
  bw.wetland = clamp(max(bw.wetland, max(paintedBiome.b, splineMask.r * splineMask.b)), 0.0, 1.0);
  bw.mountains = clamp(max(bw.mountains, paintedBiome.a), 0.0, 1.0);
${features.manual ? "" : (
      /* glsl */
      `
  if (uInfiniteMode < 0.5 && uImportBiomeMode > 1.5) {
    float b = importedMapValue(uImportBiomeTex, tileUvAt(xz));
    BiomeWeights importedBw;
    importedBw.desert = 1.0 - smoothstep(0.18, 0.32, b);
    importedBw.canyon = smoothstep(0.22, 0.42, b) * (1.0 - smoothstep(0.43, 0.58, b));
    importedBw.wetland = smoothstep(0.44, 0.60, b) * (1.0 - smoothstep(0.62, 0.78, b));
    importedBw.mountains = smoothstep(0.66, 0.86, b);
    if (uImportBiomeMode > 2.5) {
      bw.desert = mix(bw.desert, importedBw.desert, uImportBiomeBlend);
      bw.canyon = mix(bw.canyon, importedBw.canyon, uImportBiomeBlend);
      bw.wetland = mix(bw.wetland, importedBw.wetland, uImportBiomeBlend);
      bw.mountains = mix(bw.mountains, importedBw.mountains, uImportBiomeBlend);
    } else {
      bw = importedBw;
    }
  }
`
    )}

  float eps = uEps;
  float hC, hX, hZ;
  vec3 nGeo;
${features.manual ? (
      /* glsl */
      `
  hC = terrainCachedHeightAt(xz);
  hX = terrainCachedHeightAt(xz + vec2(eps, 0.0));
  hZ = terrainCachedHeightAt(xz + vec2(0.0, eps));
  nGeo = normalize(vec3(-(hX - hC) / eps, 1.0, -(hZ - hC) / eps));
`
    ) : worldMode === "infinite" ? (
      /* glsl */
      `
  // same field sample as the climate above (terrainCachedHeightAt, strict)
  if (infiniteFieldAvailable > 0.5) hC = infiniteField.r * uHeightScale;
  else hC = 0.0;
  // The same continuous field defines shading at every LOD. Switching to
  // triangle normals in the far ring exposed both its coarse grid and a seam.
  hX = terrainCachedHeightAt(xz + vec2(eps, 0.0));
  hZ = terrainCachedHeightAt(xz + vec2(0.0, eps));
  nGeo = normalize(vec3(-(hX - hC) / eps, 1.0, -(hZ - hC) / eps));
`
    ) : (
      /* glsl */
      `
  // Live/baked hybrid (see terrainBakeBlendWeight). Near the camera the exact
  // procedural field is evaluated per pixel; once a pixel spans about a bake
  // texel the packed bake (exact values at texel centres) replaces it. Both
  // are real branches: nothing in either path uses implicit derivatives.
  hC = 0.0;
  hX = 0.0;
  hZ = 0.0;
  nGeo = vec3(0.0, 1.0, 0.0);
  float viewDistanceForBake = length(cameraPosition - vWorldPos);
  float bakeWeight = terrainBakeWeight(viewDistanceForBake);
  // the near level serves what the board bake would magnify
  float nearWeight = 0.0;
#ifdef TERRAIN_NEAR_BAKE
  if (bakeWeight < 1.0 && uUseTerrainHeightTex > 0.5 && uInfiniteMode < 0.5) {
    nearWeight = terrainNearBakeBlendWeight(xz, viewDistanceForBake) * (1.0 - bakeWeight);
  }
#endif
  float bakedWeight = bakeWeight + nearWeight;
${worldMode === "studio" ? "" : (
        /* glsl */
        `
  vec3 faceNormal = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
`
      )}
  if (bakedWeight < 1.0) {
${worldMode === "studio" ? (
        /* glsl */
        `
    // Keep one copy of the procedural field in the driver program. Three
    // separate calls inline the entire noise/biome graph three times in ANGLE.
    // This uniform is always 3; only the outer sampling loop is dynamic, while
    // the noise octave loops retain their compiler-safe constant bounds.
    vec3 samples = vec3(0.0);
    for (int sampleIndex = 0; sampleIndex < uTerrainNormalSampleCount; sampleIndex++) {
      vec2 offset = sampleIndex == 1 ? vec2(eps, 0.0) : sampleIndex == 2 ? vec2(0.0, eps) : vec2(0.0);
      samples[sampleIndex] = terrainCachedHeightAt(xz + offset);
    }
    hC = samples.x; hX = samples.y; hZ = samples.z;
    nGeo = normalize(vec3(-(hX - hC) / eps, 1.0, -(hZ - hC) / eps));
`
      ) : (
        /* glsl */
        `
    hC = terrainCachedHeightAt(xz);
    float normalDistance = length(cameraPosition - vWorldPos);
    bool farInfiniteNormal = uInfiniteMode > 0.5
      && (vLod > 1.5 || normalDistance > max(uChunkSize * 7.0, 900.0));
    if (farInfiniteNormal) {
      hX = hC;
      hZ = hC;
      nGeo = faceNormal;
      if (nGeo.y < 0.0) nGeo = -nGeo;
    } else {
      hX = terrainCachedHeightAt(xz + vec2(eps, 0.0));
      hZ = terrainCachedHeightAt(xz + vec2(0.0, eps));
      nGeo = normalize(vec3(-(hX - hC) / eps, 1.0, -(hZ - hC) / eps));
    }
`
      )}
  }
  if (bakedWeight > 0.0) {
    vec4 bakeTexel;
#ifdef TERRAIN_NEAR_BAKE
    if (nearWeight > 0.0) {
      vec4 nearTexel = textureLod(uNearBakeTex, nearBakedUvAt(xz), 0.0);
      if (bakeWeight > 0.0) {
        vec4 boardTexel = textureLod(uTerrainHeightTex, bakedUvAt(xz), 0.0);
        bakeTexel = (boardTexel * bakeWeight + nearTexel * nearWeight) / bakedWeight;
      } else {
        bakeTexel = nearTexel;
      }
    } else {
      bakeTexel = textureLod(uTerrainHeightTex, bakedUvAt(xz), 0.0);
    }
#else
    bakeTexel = textureLod(uTerrainHeightTex, bakedUvAt(xz), 0.0);
#endif
    float liveCurvature = ((hX + hZ) * 0.5 - hC) / eps;
    float curvature = mix(liveCurvature, bakeTexel.b, bakedWeight);
    hC = mix(hC, bakeTexel.a * uHeightScale, bakedWeight);
    nGeo = normalize(mix(nGeo, bakedNormalFromTexel(bakeTexel), bakedWeight));
    // Neighbour heights only feed the curvature terms (concavity AO, ridge
    // accent, curvature analysis); rebuild them from the blended curvature.
    hX = hC + curvature * eps;
    hZ = hX;
  }
`
    )}

  if (uTileDebugView > 0.5) {
    vec2 heightRange = terrainHeightEncodingRange();
    float h01 = clamp((hC - heightRange.x) / heightRange.y, 0.0, 1.0);
    if (uTileDebugView < 1.5) {
      float n = stackHeight2D(xz, cl);
${features.manual ? "" : (
      /* glsl */
      `
      if (uInfiniteMode < 0.5 && uImportNoiseMode > 1.5) {
        float importedNoise = importedMapValue(uImportNoiseTex, tileUvAt(xz)) * uAmplitude;
        n = (uImportNoiseMode > 2.5) ? mix(n, importedNoise, uImportNoiseBlend) : importedNoise;
      }
`
    )}
      gl_FragColor = vec4(vec3(clamp(n, 0.0, 1.0)), 1.0);
    } else if (uTileDebugView < 2.5) {
      gl_FragColor = vec4(vec3(h01), 1.0);
    } else {
      vec3 dbg = terrainBiomeDebugColor(bw, h01);
      gl_FragColor = vec4(dbg, 1.0);
    }
    return;
  }

  if (uColorMode > 0.5) {
    // mode 3 packs the ACTUAL rendered (faceted) surface height — the
    // interpolated displaced vertex Y — so prop placement matches the visible
    // LOD mesh exactly, not the smooth analytic field that floats above crests.
    float hSrc = (uColorMode > 2.5) ? vWorldPos.y : hC;
    vec2 heightRange = terrainHeightEncodingRange();
    float h01 = clamp((hSrc - heightRange.x) / heightRange.y, 0.0, 1.0);
    if (uColorMode > 1.5) {
      // modes 2 & 3: 16-bit height packed into RG (collision / prop surface tile)
      float hi = floor(h01 * 255.0) / 255.0;
      float lo = fract(h01 * 255.0);
      gl_FragColor = vec4(hi, lo, 0.0, 1.0);
    } else {
      // mode 1: 8-bit grayscale (heightmap export)
      gl_FragColor = vec4(vec3(h01), 1.0);
    }
    return;
  }

  // perimeter plinth wall: flat plinth colour (with fog), no terrain shading.
  // Placed after the export/debug early-outs so heightmap/minimap stay clean.
  // vWall interpolates 0 (surface rim vertex) -> 1 (skirt vertex at the base),
  // so a small threshold colours the whole wall, leaving only a hairline of
  // terrain colour at the rim where it meets the surface (a natural transition).
  if (vWall > 0.02) {
    if (uMiniCut > 0.5) {
      gl_FragColor = vec4(miniCutShade(vWorldPos, vCutRimH, uSeaLevel, uSunDir), 1.0);
      return;
    }
    float wd = length(cameraPosition - vWorldPos);
    float wfog = 1.0 - exp(-uFogDensity * uFogDensity * wd * wd);
    vec3 wcol = mix(uPlinthColor, uFogColor, clamp(wfog, 0.0, 1.0));
    gl_FragColor = vec4(wcol, 1.0);
    return;
  }

  vec3 n = normalize(vec3(nGeo.x * uNormalStrength, 1.0, nGeo.z * uNormalStrength));
  vec3 surfaceBaseNormal = n;

  float slope = 1.0 - nGeo.y;
  // Wet/dry color classification follows the surface actually rasterized by
  // the active LOD mesh. Using the higher-resolution bake here colored visible
  // terrain blue when its interpolated triangle sat above the water plane.
  float hRel = vWorldPos.y - uSeaLevel;
  float h01 = hC / max(uHeightScale, 1e-3);

  if (uBiomeDebug > 0.5) {
    vec3 dbg = terrainBiomeDebugColor(bw, h01);
    float shade = 0.55 + 0.45 * max(dot(n, uSunDir), 0.0);
    gl_FragColor = vec4(pow(dbg * shade, vec3(1.0 / 2.2)), 1.0);
    return;
  }

  float jitter = (cl.region - 0.5) * 0.8 + (vnoise(xz * 0.045 + uSeedOffset) - 0.5) * 0.6;
  float detail = vnoise(xz * 0.35 + uSeedOffset.yx);

  TerrainColorResult tc = computeTerrainAlbedo(cl, bw, hC, hRel, h01, slope, detail, jitter, vnoise(xz * 0.9));
  ${features.manual ? "" : "applyDryCanyonSurface(tc, xz, hC, slope);"}
  tc.albedo = applyTerrainGraphColor(tc.albedo, xz, clamp(h01, 0.0, 1.0), slope, detail, cl.moist);
  TerrainDetailResult td = applyTerrainDetailLayer(tc, cl, bw, vWorldPos, nGeo, hC, hRel, h01, slope, jitter);
  n = applyTerrainDetailNormal2D(n, nGeo, vWorldPos, td.fade, td.rockMask, td.shoreMask);

  if (uTerrainDetailDebug > 0.5) {
    vec3 dbg = vec3(0.0);
    if (uTerrainDetailDebug < 1.5) {
      dbg = vec3(clamp(slope * 2.4, 0.0, 1.0));
    } else if (uTerrainDetailDebug < 2.5) {
      dbg = mix(vec3(0.08, 0.10, 0.12), vec3(0.70, 0.72, 0.68), td.rockMask);
    } else if (uTerrainDetailDebug < 3.5) {
      dbg = mix(vec3(0.04, 0.08, 0.10), vec3(0.82, 0.68, 0.40), td.shoreMask);
    } else if (uTerrainDetailDebug < 4.5) {
      dbg = vec3(td.fade);
    } else if (uTerrainDetailDebug < 5.5) {
      dbg = vec3(td.detail);
    } else if (uTerrainDetailDebug < 6.5) {
      dbg = td.albedo;
    } else {
      dbg = n * 0.5 + 0.5;
    }
    gl_FragColor = vec4(pow(max(dbg, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
    return;
  }

  // Surface textures: replace / tint the procedural biome colour with real
  // material textures (triplanar, blended by the same signals). No-op cost when
  // the mode is off or the camera is far (uSurfMode/uSurfAmount uniform branch).
  float dist = length(cameraPosition - vWorldPos);
  SurfaceTexResult surf = applySurfaceMaterials(
    td.albedo, n, surfaceBaseNormal, nGeo, vWorldPos, dist, tc, cl, bw, slope, hRel, h01, detail, jitter
  );
  surf.albedo = mix(td.albedo, surf.albedo, uSurfReveal);
  surf.normal = normalize(mix(n, surf.normal, uSurfReveal));
  surf.ao = mix(1.0, surf.ao, uSurfReveal);
  surf.rough = mix(0.8, surf.rough, uSurfReveal);
  surf.amount *= uSurfReveal;
${surface?.procedural ? (
      /* glsl */
      `
  SurfMaterialSample ground = evaluateSurfaceGraph(vWorldPos,nGeo,vec3(0.0,1.0,0.0),cl,bw,slope,h01);
  surf = SurfaceTexResult(ground.albedo,ground.normal,ground.ao,ground.rough,1.0);
`
    ) : ""}
  td.albedo = surf.albedo;
  n = surf.normal;
${features.proceduralV2 ? (
      /* glsl */
      `
  // Procedural V2 surface: strata rock, ledge relief and soil / vegetation
  // breakup over the biome colour. uSurfV2Amount 0 leaves the plain result.
  if (uSurfV2Amount > 0.001) {
    SurfaceV2Result v2 = applySurfaceV2(
      td.albedo, n, vWorldPos, dist, tc, cl, bw, slope, hRel, h01,
      clamp(((hX + hZ) * 0.5 - hC) / (eps * 0.9), 0.0, 1.0)
    );
    td.albedo = mix(td.albedo, v2.albedo, uSurfV2Amount);
    n = normalize(mix(n, v2.normal, uSurfV2Amount));
  }
`
    ) : ""}

${features.manual ? "" : (
      /* glsl */
      `
  // Geo-aligned OpenTopoMap (or file) imagery — same UV region as the real-world
  // height import. Applied after surface materials so the map reads as true albedo.
  td.albedo = applyImportedImageryAlbedo(td.albedo, xz);
`
    )}

  float destructionScorch = destructionScorchAt(xz);
  if (destructionScorch > 0.001) {
    vec3 charColor = vec3(0.055, 0.036, 0.025);
    td.albedo = mix(td.albedo, charColor, destructionScorch * 0.84);
    surf.rough = mix(surf.rough, 1.0, destructionScorch * 0.72);
  }

  float concave = clamp(((hX + hZ) * 0.5 - hC) / (eps * 0.9), 0.0, 1.0);
  float valley = 1.0 - smoothstep(0.0, uHeightScale * 0.55, hC);
  float ao = (1.0 - uAO * (concave * 0.45 + valley * 0.22)) * surf.ao;
  ao = applyRidgeAccent(ao, (hC - (hX + hZ) * 0.5) / (eps * 0.9));

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float proceduralSheen = 1.0 - clamp(surf.amount, 0.0, 1.0);
  vec3 col = terrainLighting(
    td.albedo, n, uSunDir, ao,
    tc.snow, tc.sandBand, hRel, tc.flatness, bw.wetland,
    proceduralSheen, viewDir
  );

  // Attenuate direct sun while preserving sky light and ground bounce.
  float sunShadow = terrainCloudShadow(vWorldPos);
${!features.manual && worldMode === "studio" ? (
      /* glsl */
      `
  if (${heightGLSL.includes("#define GRAPH_CANYON_RELIEF") ? "true" : "uDryCanyon > 0.5"} && uUseTerrainHeightTex > 0.5 && uSunDir.y > 0.0) {
    // Trace the height bake toward the sun. A widening edge softens distant
    // occluders while the bias avoids self-shadowing on the sampled slope.
    float shade = 0.0;
    float reach = max(uBakeSpan.x, uBakeSpan.y) * 0.003;
    for (int i = 0; i < 9; i++) {
      vec3 ray = vec3(xz.x, hC + 1.7, xz.y) + uSunDir * reach;
      vec2 uv = bakedUvAt(ray.xz);
      if (any(lessThan(uv, vec2(0))) || any(greaterThan(uv, vec2(1)))) break;
      float blocker = textureLod(uTerrainHeightTex, uv, 0.0).a * uHeightScale;
      shade = max(shade, smoothstep(0.0, 2.5 + reach * 0.035, blocker - ray.y));
      reach *= 1.71;
    }
    sunShadow = max(sunShadow, shade * 0.80);
  }
`
    ) : ""}
  col -= td.albedo * uTerrainSunCol * uTerrainSunIntensity
    * max(dot(n, uSunDir), 0.0) * ao * sunShadow;

  // sampled roughness -> subtle view-dependent sheen (smoother materials glint)
  if (uTerrainSpecular > 0.5 && surf.amount > 0.001) {
    float ssp = pow(max(dot(reflect(-uSunDir, n), viewDir), 0.0), 24.0);
    float gloss = 1.0 - clamp(surf.rough, 0.0, 1.0);
    col += ssp * gloss * gloss * surf.amount * 0.08 * max(uSunDir.y, 0.0);
  }

  // Caustics illuminate submerged terrain; dry fragments return immediately.
  col = applyTerrainCaustics(col, xz, vWorldPos.y, nGeo, n);

  // Analysis is a lightweight branch in the existing terrain pass. It reads
  // the final height function, so paint, erosion and spline edits agree.
  if (uAnalysisEnabled > 0.5) {
    vec3 analysis = vec3(0.0);
    float rangeT = clamp((hC - uAnalysisMin) / max(uAnalysisMax - uAnalysisMin, 0.001), 0.0, 1.0);
    if (uAnalysisMode < 1.5) {
      analysis = mix(vec3(0.05, 0.17, 0.42), vec3(0.92, 0.72, 0.24), rangeT);
      float contour = abs(fract(hC / max(uAnalysisContourSpacing, 1.0)) - .5);
      analysis = mix(analysis, vec3(0.04), (1.0 - smoothstep(.0, .055, contour)) * uAnalysisContourStrength);
    } else if (uAnalysisMode < 2.5) {
      float deg = acos(clamp(nGeo.y, -1.0, 1.0)) * 57.2958;
      analysis = deg < uAnalysisThresholdA ? mix(vec3(.07,.35,.16), vec3(.75,.78,.16), deg / max(uAnalysisThresholdA, 1.0)) : mix(vec3(.92,.58,.10), vec3(.70,.08,.08), clamp((deg-uAnalysisThresholdA)/max(uAnalysisThresholdB-uAnalysisThresholdA,1.0),0.,1.));
    } else if (uAnalysisMode < 3.5) analysis = nGeo * .5 + .5;
    else if (uAnalysisMode < 4.5) { float curv = clamp(((hX + hZ) * .5 - hC) / max(eps * 4.0, .001), -.5, .5); analysis = curv > 0. ? mix(vec3(.35), vec3(.95,.65,.18), curv*2.) : mix(vec3(.35), vec3(.12,.45,.95), -curv*2.); }
    else if (uAnalysisMode < 5.5) { float depth = max(uSeaLevel - hC, 0.0); analysis = mix(vec3(.08,.35,.55), vec3(.01,.02,.18), clamp(depth / max(uAnalysisMax, 1.0), 0., 1.)); }
    else if (uAnalysisMode < 6.5) analysis = terrainBiomeDebugColor(bw, h01);
    else { float p = abs(paintHeightOffsetAt(xz)); float sp = abs(splineHeightOffsetAt(xz)); analysis = vec3(clamp(p/20.,0.,1.), clamp(sp/20.,0.,1.), splineMaskAt(xz).r); }
    col = mix(col, analysis, uAnalysisOpacity);
  }

  if (uGrid > 0.001) {
    vec2 gw = fwidth(xz) + 1e-5;
    vec2 gp = abs(fract(xz / uChunkSize - 0.5) - 0.5) * uChunkSize / gw;
    float line = 1.0 - min(min(gp.x, gp.y), 1.0);
    float gridFade = 1.0 - smoothstep(60.0, 420.0, length(cameraPosition - vWorldPos) / 8.0);
    float gridMul = 1.0;
    if (uInfiniteMode < 0.5 && uUseTiles > 0.5) gridMul = 1.0 - tileInteriorSeam(xz);
    // Grid lines recolour over folded terrain so the chunk grid also shows
    // which chunks have merged, ramped by fold level (green = small fold →
    // magenta = whole board); default blue over live detailed chunks.
    vec3 gridCol = vLod > 3.5 ? mergeTierColor(vLod) : vec3(0.45, 0.80, 0.95);
    col = mix(col, gridCol, line * uGrid * 0.22 * (0.35 + 0.65 * gridFade) * gridMul);
  }

  if (uLodDebug > 0.5) {
    int li = int(clamp(vLod, 0.0, 3.0) + 0.5);
    col = mix(col, LOD_COLORS[li], 0.55);
  }

  // Merge debug: tint folded terrain by fold level (green = small 2x2 fold →
  // magenta = whole board). Detailed chunks stay untouched so folds stand out.
  if (uMergeDebug > 0.5 && vLod > 3.5) {
    col = mix(col, mergeTierColor(vLod), 0.55);
  }

  // Crack-cover skirts retain terrain colour in every production mode.
  // Dark flaps turn ordinary LOD covers into the long grid lines users saw.
  float skirtDarken = 0.0;
  col *= 1.0 - skirtDarken;

  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`
  );
};
const buildFragment = (...args) => fitNearBake(buildFragmentSource(...args));
let _surfFallbackTex = null;
function surfFallbackTexture() {
  if (!_surfFallbackTex) {
    _surfFallbackTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
    _surfFallbackTex.needsUpdate = true;
  }
  return _surfFallbackTex;
}
function createTerrainUniforms({ surfaceFallback = null } = {}) {
  const paletteUniforms = createPaletteUniforms();
  const defaults2 = {
    ...DEFAULT_PLANET_STYLE,
    palette: EARTH_PALETTE
  };
  applyPlanetStyleToUniforms(paletteUniforms, defaults2);
  return {
    uSeedOffset: { value: new THREE.Vector2(0, 0) },
    uFrequency: { value: 2e-3 },
    uDryCanyon: { value: 0 },
    uHeightScale: { value: 420 },
    uTerrainSpecular: { value: 1 },
    uSeaLevel: { value: 42 },
    uTerrainFormationSeaLevel: { value: 42 },
    uAmplitude: { value: 1 },
    uStackNormalize: { value: 0 },
    uStackOutMin: { value: 0 },
    uStackOutMax: { value: 1.35 },
    uTerrainSmoothing: { value: 0 },
    uTerrainDetailCut: { value: 0 },
    // 1 - params.terrainDetail (0 = full detail)
    uPersistence: { value: 0.5 },
    uLacunarity: { value: 2.05 },
    uRidge: { value: 0.65 },
    uWarp: { value: 0.9 },
    uFalloff: { value: 0.5 },
    uEdgeFalloffMode: { value: 0 },
    uInfiniteMode: { value: 0 },
    uBoardHalf: { value: 1024 },
    uChunkSize: { value: 128 },
    // Mini Terrain composition (uMiniShape 0 = off: every other mode/project).
    uMiniShape: { value: 0 },
    uMiniFrame: { value: new THREE.Vector4(0, 1, 0, 0) },
    uMiniGeometry: { value: new THREE.Vector4(0, 0, 0, 0) },
    uMiniHeights: { value: new THREE.Vector4(0, 0, 0, 0) },
    uMiniWobble: { value: new THREE.Vector4(0, 0, 0, 0) },
    uMiniDetail: { value: new THREE.Vector4(0, 0, 0, 0) },
    // Tile mode (multi-cell studio assembly). Defaults reproduce a single
    // origin-centred board (uUseTiles=0 -> legacy falloff/wall path).
    uTileOccupancy: { value: null },
    uTileGridOrigin: { value: new THREE.Vector2(-1024, -1024) },
    uTileGridDim: { value: new THREE.Vector2(1, 1) },
    uTileCellSize: { value: 2048 },
    uUseTiles: { value: 0 },
    uTileShape: { value: 0 },
    uTileDiskRadius: { value: 1024 },
    uMoistScale: { value: 1 },
    uMoistBias: { value: 0 },
    uBiomeScale: { value: 1 },
    uTempBias: { value: 0 },
    uBiomeDebug: { value: 0 },
    uSnowLine: { value: 0.7 },
    uNormalStrength: { value: 1.25 },
    uAO: { value: 0.75 },
    uAORidge: { value: 0 },
    uRockSlopeLo: { value: 0.42 },
    uRockSlopeHi: { value: 0.72 },
    uSnowSlopeMin: { value: 0.3 },
    uSnowSlopeMax: { value: 0.62 },
    uGrid: { value: 1 },
    uLodDebug: { value: 0 },
    uMergeDebug: { value: 0 },
    uColorMode: { value: 0 },
    uEps: { value: 0.6 },
    // Internal compiler control, not an adjustable quality/sample setting.
    uTerrainNormalSampleCount: { value: 3 },
    uSkirtDepth: { value: 40 },
    uPlinthBaseY: { value: -40 },
    uPlinthColor: { value: new THREE.Color(1315085) },
    // Mini Terrain section strata (uMiniCut 0 = legacy flat plinth colour).
    uMiniCut: { value: 0 },
    uMiniTerrainBevel: { value: 0 },
    uMiniHexagon: { value: 0 },
    uMiniBevelRounded: { value: 0 },
    uMiniCutTopsoil: { value: new THREE.Vector3(0.05, 0.03, 0.02) },
    uMiniCutBandA: { value: new THREE.Vector3(0.31, 0.23, 0.15) },
    uMiniCutBandB: { value: new THREE.Vector3(0.2, 0.14, 0.09) },
    uMiniCutDeep: { value: new THREE.Vector3(0.07, 0.06, 0.05) },
    uMiniCutSediment: { value: new THREE.Vector3(0.51, 0.4, 0.21) },
    uMiniCutParams: { value: new THREE.Vector4(8, -70, 12, 330) },
    uAnalysisEnabled: { value: 0 },
    uAnalysisMode: { value: 1 },
    uAnalysisOpacity: { value: 0.72 },
    uAnalysisMin: { value: 0 },
    uAnalysisMax: { value: 600 },
    uAnalysisThresholdA: { value: 35 },
    uAnalysisThresholdB: { value: 55 },
    uAnalysisContourSpacing: { value: 50 },
    uAnalysisContourStrength: { value: 0.35 },
    uWallThickness: { value: 12 },
    uTerrainCloudShadowTex: { value: null },
    uTerrainCloudShadowPlanet: { value: 0 },
    uTerrainCloudShadowEnabled: { value: 0 },
    uTerrainCloudShadowStrength: { value: 0.45 },
    uTerrainCloudShadowCenter: { value: new THREE.Vector2() },
    uTerrainCloudShadowExtent: { value: 1 },
    uTerrainCloudShadowAltitude: { value: 1e3 },
    // Realistic water mirrors the clouds through the same top-down cloud map
    // (0 = off / no map this frame, else the reflection strength).
    uWaterCloudReflection: { value: 0 },
    uCloudLayerSpan: { value: 600 },
    // Underwater caustics (shared by every terrain material — studio/infinite
    // declare + use them; the planet material harmlessly ignores them). Default
    // off; the engine enables uCausticBlend while water caustics are active.
    uCausticStrength: { value: 0 },
    uCausticBlend: { value: 0 },
    uCausticScale: { value: 1 },
    uCausticSpeed: { value: 1 },
    uCausticColor: { value: new THREE.Vector3(0.85, 0.95, 1) },
    uCausticDepthFade: { value: 70 },
    uCausticMinDepth: { value: 1 },
    uCausticMinDepthFalloff: { value: 1 },
    uCausticWaterAnim: { value: 1 },
    uCausticAnimSpeed: { value: 1 },
    uCausticWaveSpeed: { value: 1 },
    uCausticWaveScale: { value: 1 },
    uCausticWaveStrength: { value: 1.6 },
    uCausticLargeWaveStr: { value: 1 },
    uCausticSmallWaveStr: { value: 0.65 },
    uCausticRippleLegacy: { value: 1 },
    uCausticWaveDir: { value: new THREE.Vector2(1, 0) },
    uPlanetRadius: { value: 8e3 },
    uPlanetEps: { value: 15e-4 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uFogColor: { value: new THREE.Color(724500) },
    uFogDensity: { value: 45e-6 },
    uTime: { value: 0 },
    uPaintEnabled: { value: 0 },
    uPaintOpacity: { value: 1 },
    uPaintBoardSize: { value: 1024 },
    uPaintResolution: { value: 512 },
    uPaintBaseMult: { value: 1 },
    uPaintHeightTexture: { value: null },
    uPaintBiomeTexture: { value: null },
    uPaintPropsTexture: { value: null },
    uManualSurfaceMode: { value: 0 },
    uManualBaseGenerated: { value: 0 },
    uManualSurfaceOrigin: { value: new THREE.Vector2(-512, -512) },
    uManualSurfaceSpan: { value: new THREE.Vector2(1024, 1024) },
    uManualSurfaceTextureA: { value: null },
    uManualSurfaceTextureB: { value: null },
    uManualEnabled: { value: 0 },
    uManualOrigin: { value: new THREE.Vector2(-512, -512) },
    uManualSpan: { value: new THREE.Vector2(1024, 1024) },
    uManualHeightTexture: { value: null },
    uSplineEnabled: { value: 0 },
    uSplineResolution: { value: 512 },
    uSplineOrigin: { value: new THREE.Vector2(-1024, -1024) },
    uSplineSpan: { value: new THREE.Vector2(2048, 2048) },
    uSplineHeightTexture: { value: null },
    uSplineMaskTexture: { value: null },
    uSplineAuxTexture: { value: null },
    // Planet-mode baked height cubemap (shared by the planet terrain +
    // water shaders). When uUsePlanetHeightTex is 1, those shaders sample this
    // texture instead of re-evaluating the ~46-octave height field per pixel.
    // Ignored by the studio/infinite materials, which never declare them.
    uPlanetHeightTex: { value: null },
    uUsePlanetHeightTex: { value: 0 },
    uPlanetClimateTex: { value: null },
    // PlanetHeightBaker climate cube
    uUsePlanetClimateTex: { value: 0 },
    // Studio-mode packed height/normal texture (shared by the studio terrain +
    // water shaders). When uUseTerrainHeightTex is 1, those shaders sample this
    // 2D texture instead of re-evaluating the height field per pixel. The shared
    // Tile/Infinite program always declares it; uInfiniteMode keeps unbounded
    // terrain on the procedural path.
    uTerrainHeightTex: { value: null },
    uUseTerrainHeightTex: { value: 0 },
    // Procedural climate bake used only by Studio water tinting.
    // RGBA = temperature, moisture, continentalness, region.
    uTerrainBiomeTex: { value: null },
    uUseTerrainBiomeTex: { value: 0 },
    // Dedicated Studio water cache. During a rebuild the Engine disables these
    // bindings and hides Studio water; the matching final height + climate
    // textures are then published together.
    uWaterTerrainHeightTex: { value: null },
    // Water depth-test tolerance (WATER_DEPTH_PULL_GLSL), set per render.
    uWaterDepthPull: { value: 0 },
    uWaterTerrainBiomeTex: { value: null },
    uUseWaterTerrainBiomeTex: { value: 0 },
    uInfiniteFieldTex0: { value: null },
    uInfiniteFieldTex1: { value: null },
    uInfiniteFieldTex2: { value: null },
    uInfiniteFieldOrigin0: { value: new THREE.Vector2() },
    uInfiniteFieldOrigin1: { value: new THREE.Vector2() },
    uInfiniteFieldOrigin2: { value: new THREE.Vector2() },
    uInfiniteFieldSpan0: { value: new THREE.Vector2(1, 1) },
    uInfiniteFieldSpan1: { value: new THREE.Vector2(1, 1) },
    uInfiniteFieldSpan2: { value: new THREE.Vector2(1, 1) },
    uInfiniteFieldReady: { value: new THREE.Vector3() },
    uUseInfiniteFieldCache: { value: 0 },
    // Geomorph bands (see terrainMorphedGrid). Defaults disable morphing until
    // the active world publishes its LOD distances.
    uLodMorphStart: { value: new THREE.Vector3(1e9, 1e9, 1e9) },
    uLodMorphEnd: { value: new THREE.Vector3(1e9, 1e9, 1e9) },
    uLodGridSegments: { value: new THREE.Vector4(64, 32, 16, 8) },
    uBakeOrigin: { value: new THREE.Vector2(-1024, -1024) },
    uBakeSpan: { value: new THREE.Vector2(2048, 2048) },
    // Live/baked hybrid (terrainBakeBlendWeight). Texel size is published with
    // the bake; the pixel footprint is refreshed per frame from the camera.
    uBakeTexelWorld: { value: 1 },
    uPixelWorldPerDist: { value: 0 },
    // Measured (perf-harness bake-threshold sweep): the bilinear bake stays
    // within <0.4% SSIM of the live field down to ~0.3 texels per pixel, and
    // the live stack near the camera was ~60% of the close-view GPU time.
    uBakeBlend: { value: new THREE.Vector2(0.3, 0.5) },
    // Camera-centred fine bake level (NearHeightCache); off until published.
    uNearBakeTex: { value: null },
    uNearBakeOrigin: { value: new THREE.Vector2() },
    uNearBakeSpan: { value: new THREE.Vector2(1, 1) },
    uNearBakeTexelWorld: { value: 0.5 },
    uUseNearBake: { value: 0 },
    // Erosion height-offset field (signed world-unit delta over the bake region,
    // R channel). Added in heightAt() so mesh/normals/collision/props/export all
    // follow it. Disabled by default — a free no-op until an erosion bake runs.
    uErosionOffsetTex: { value: null },
    uErosionEnabled: { value: 0 },
    uDestructionTexture: { value: null },
    uDestructionEnabled: { value: 0 },
    uDestructionOrigin: { value: new THREE.Vector2() },
    uDestructionSpan: { value: new THREE.Vector2(1, 1) },
    // Noise Stack per-layer continuous params (shared by every height material).
    // Packed each param change by Engine from the live NoiseStack; the GLSL
    // arrays in COMMON_UNIFORMS_GLSL read these.
    uLayerStrength: { value: new Array(MAX_LAYERS).fill(0) },
    uLayerScale: { value: new Array(MAX_LAYERS).fill(1) },
    uLayerSeed: { value: new Array(MAX_LAYERS).fill(0) },
    uLayerParamsA: { value: Array.from({ length: MAX_LAYERS }, () => new THREE.Vector4()) },
    uLayerParamsB: { value: Array.from({ length: MAX_LAYERS }, () => new THREE.Vector4()) },
    uLayerMaskA: { value: Array.from({ length: MAX_LAYERS }, () => new THREE.Vector4()) },
    uLayerMaskB: { value: Array.from({ length: MAX_LAYERS }, () => new THREE.Vector4()) },
    uLayerMaskC: { value: Array.from({ length: MAX_LAYERS }, () => new THREE.Vector4()) },
    // Terrain graph color stream. Kept separate from height slots so rich
    // color grading never reduces the realtime landform budget.
    uGraphColorA: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uGraphColorB: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uGraphColorC: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uGraphColorD: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uGraphColorParams: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uNoiseDebug: { value: 0 },
    uTileDebugView: { value: 0 },
    uTerrainDetailQuality: { value: 3 },
    uDetailPageArray: { value: null },
    uDetailPageCoords: { value: Array.from({ length: 16 }, () => new THREE.Vector3(1e9, 1e9, 0)) },
    uDetailPageBasis: { value: 0 },
    uDetailGlobalBlend: { value: 0 },
    uTerrainDetailScale: { value: 0.16 },
    uTerrainDetailStrength: { value: 0.72 },
    uTerrainDetailNormalStrength: { value: 0.42 },
    uTerrainDetailNear: { value: 80 },
    uTerrainDetailFar: { value: 190 },
    uTerrainRockSlope: { value: 0.28 },
    uTerrainRockSharpness: { value: 0.14 },
    uTerrainTriplanar: { value: 1 },
    uTerrainShoreRange: { value: 18 },
    uTerrainShoreWetness: { value: 0.35 },
    uTerrainDetailOpacity: { value: 1 },
    uTerrainMicroDetail: { value: 0.6 },
    uTerrainMacroVariation: { value: 0.5 },
    uTerrainDetailDebug: { value: 0 },
    uVisualTerrainColorVariation: { value: 0.36 },
    uVisualTerrainHeightDetail: { value: 0.42 },
    uVisualWetShoreStrength: { value: 0.55 },
    uVisualRockDetail: { value: 0.45 },
    uVisualSoilDetail: { value: 0.35 },
    uVisualSandDetail: { value: 0.38 },
    uVisualFoamBreakup: { value: 0.45 },
    uVisualWetSandRange: { value: 18 },
    uVisualShallowWaterSoftness: { value: 0.38 },
    uImportNoiseTex: { value: null },
    uImportHeightTex: { value: null },
    uImportBiomeTex: { value: null },
    uImportImageryTex: { value: null },
    uImportNoiseMode: { value: 0 },
    uImportHeightMode: { value: 0 },
    uImportBiomeMode: { value: 0 },
    uImportImageryMode: { value: 0 },
    uImportNoiseBlend: { value: 1 },
    uImportHeightBlend: { value: 1 },
    uImportHeightStrength: { value: 1 },
    uImportHeightOffset: { value: 0 },
    uImportHeightMeters: { value: 0 },
    uImportElevationRange: { value: new THREE.Vector2(0, 1) },
    uImportBiomeBlend: { value: 1 },
    uImportImageryBlend: { value: 1 },
    // World rect the imported height map covers (originX, originZ, spanX, spanZ).
    // Kept in sync with the single origin cell by _syncImportedMapUniforms unless
    // a real-world import widens it to the tile-assembly union.
    uImportHeightRegion: { value: new THREE.Vector4(-1024, -1024, 2048, 2048) },
    // Surface textures (real material maps replacing / tinting the biome colour).
    // Atlas samplers stay null until the engine builds them; uSurfMode 0 keeps the
    // whole feature a no-op (procedural colours), so the shader is unchanged until
    // the user switches to texture mode.
    uSurfaceArrayMode: { value: 0 },
    uSurfaceGraphCode: { value: "" },
    uProceduralSurfaceParams: { value: new Float32Array(128 * 4) },
    uSurfacePaintArray: { value: new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1) },
    uSurfacePaintEnabled: { value: 0 },
    uSurfaceContributions: { value: 4 },
    uSurfacePaintRegion: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSurfacePaintOpacity: { value: new Array(32).fill(0) },
    uSurfacePaintMap: { value: Array.from({ length: 32 }, () => new THREE.Vector4(-1, -1, 0, 1)) },
    uSurfacePaintTint: { value: Array.from({ length: 32 }, () => new THREE.Vector3(1, 1, 1)) },
    uSurfaceGraphParams: { value: Array.from({ length: 128 }, () => new THREE.Vector4()) },
    uSurfaceRoleMap: { value: Array.from({ length: 13 }, () => new THREE.Vector4(0, -1, 0, 1)) },
    uSurfaceRoleTint: { value: Array.from({ length: 13 }, () => new THREE.Vector3(1, 1, 1)) },
    uSurfaceAssetSize: { value: new Array(64).fill(2) },
    uSurfDiffuse: { value: surfaceFallback ?? surfFallbackTexture() },
    uSurfProps: { value: surfaceFallback ?? surfFallbackTexture() },
    uSurfMode: { value: 0 },
    uSurfAmount: { value: 1 },
    uSurfReveal: { value: 0 },
    uSurfTint: { value: 0 },
    uSurfPaletteInfluence: { value: 0.6 },
    uSurfScale: { value: 1 },
    uSurfBreakup: { value: 0 },
    uSurfBlend: { value: 0 },
    uSurfTransition: { value: 0.5 },
    uSurfNormalAmt: { value: 1 },
    uSurfRoughAmt: { value: 1 },
    uSurfAOAmt: { value: 1 },
    uSurfTriplanar: { value: 1 },
    // Textures render at full strength across the board and near field, easing
    // to procedural colour only in the far distance (cuts cost + no-mip shimmer
    // for far infinite-world terrain). Studio board distances stay well inside.
    uSurfNear: { value: 200 },
    uSurfFar: { value: 12e3 },
    uSurfTile: { value: new Array(SURFACE_TEXTURE_ROLE_COUNT).fill(12) },
    uSurfRolePresent: { value: new Array(SURFACE_TEXTURE_ROLE_COUNT).fill(0) },
    uSurfPresent: { value: new Array(SURFACE_TEXTURE_ROWS).fill(0) },
    // Procedural V2 surface (only the 'v2' terrain variant declares these).
    // The noise volume is bound by the engine once baked; Amount 0 = off.
    uSurfV2Noise: { value: null },
    uSurfV2Amount: { value: 0 },
    uSurfV2Scale: { value: 1 },
    uSurfV2Relief: { value: 1 },
    uSurfV2Strata: { value: 1 },
    uSurfV2Sandstone: { value: 0 },
    uSurfV2Variation: { value: 1 },
    uSurfV2Breakup: { value: 1 },
    uSurfV2Shore: { value: 1 },
    ...paletteUniforms
  };
}
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
function createTerrainMaterial(uniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL, options = {}) {
  const variant = resolveTerrainVariant(options.variant).name;
  const worldMode = resolveTerrainWorldMode(options.worldMode);
  const h = resolveTerrainVariant(variant).manual ? MANUAL_HEIGHT_GLSL : buildHeightGLSL(stackGLSL.body2d);
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: {
      OCTAVES: octaves,
      ...terrainShaderFamily(variant) === "surface" ? { STANDARD_PBR_DETAIL: 1 } : {}
    },
    vertexShader: buildVertex(h, variant, worldMode),
    fragmentShader: buildFragment(
      h,
      stackGLSL.colorBody || DEFAULT_TERRAIN_GRAPH_COLOR_GLSL,
      variant,
      worldMode,
      stackGLSL.surface
    ),
    side: THREE.DoubleSide,
    extensions: { derivatives: true }
  });
  material.userData.terrainVariant = variant;
  material.userData.terrainWorldMode = worldMode;
  material.userData.heightProgramSig = stackGLSL.sig;
  return installSurfaceMaterialBackend(material);
}
function createInfiniteTerrainMaterial(uniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL, options = {}) {
  return createTerrainMaterial(uniforms, octaves, stackGLSL, {
    ...options,
    worldMode: options.worldMode ?? "infinite"
  });
}
const p = DEFAULT_PARAMS;
const defaults = {
  heightScale: p.heightScale,
  seaLevel: p.seaLevel,
  terrainFormationSeaLevel: p.terrainFormationSeaLevel,
  material: MATERIAL_DEFAULTS,
  style: STYLE_DEFAULTS,
  layout: { chunkCount: 8, chunkSize: p.chunkSize },
  source: {
    kind: "noise",
    seed: p.seed,
    octaves: p.octaves,
    scale: p.noiseScale,
    strength: p.noiseStrength,
    smoothing: p.terrainSmoothing,
    detail: p.terrainDetail,
    persistence: p.persistence,
    lacunarity: p.lacunarity,
    ridge: p.ridge,
    warp: p.warp,
    falloff: p.falloff,
    edgeFalloffMode: p.edgeFalloffMode
  },
  quality: {
    lodSegments: [64, 32, 16, 8],
    lodDistanceScale: 1,
    morphEnabled: true,
    mergeEnabled: true,
    cullingEnabled: true
  },
  lighting: { sunAzimuth: p.sunAzimuth, sunElevation: p.sunElevation, fogDensity: 0 },
  palette: EARTH_PALETTE
};
function freezeConfiguration(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeConfiguration);
    Object.freeze(value);
  }
  return value;
}
function record(value, allowed, path) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError(`${path} must be an object`);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(`Unsupported terrain option: ${path}.${key}`);
  }
}
function number(value, min, max, name, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || integer && !Number.isInteger(value)) {
    throw new RangeError(
      `${name} must be ${integer ? "an integer" : "a number"} in [${min}, ${max}]`
    );
  }
}
function normalizeConfiguration(patch = {}, base = defaults, world = {}) {
  const layoutDefaults = { ...defaults.layout, ...world.layoutDefaults };
  record(patch, Object.keys(defaults), "configuration");
  const next = { ...base, ...patch };
  for (const key of ["layout", "quality", "lighting", "palette", "material", "style"]) {
    if (patch[key] !== void 0)
      record(patch[key], Object.keys(key === "layout" ? layoutDefaults : defaults[key]), key);
    next[key] = { ...key === "layout" ? layoutDefaults : {}, ...base[key], ...patch[key] };
  }
  next.quality.lodSegments = [...next.quality.lodSegments];
  next.palette = Object.fromEntries(PALETTE_KEYS.map((key) => [key, [...next.palette[key]]]));
  if (patch.source !== void 0)
    record(
      patch.source,
      [
        ...Object.keys(defaults.source),
        "stack",
        "graph",
        "document",
        "resolution",
        "data",
        "width",
        "height"
      ],
      "source"
    );
  next.source = patch.source === void 0 && Object.isFrozen(base.source) ? base.source : normalizeTerrainSource(patch.source, base.source, defaults.source, world.mode);
  world.validateLayout?.(next.layout);
  for (const [key, value] of Object.entries(next.material)) {
    const [, fallback, min, max] = MATERIAL_FIELDS[key];
    if (typeof fallback === "boolean") {
      if (typeof value !== "boolean") throw new TypeError("material." + key + " must be boolean");
    } else number(value, min, max, "material." + key, key === "terrainDetailQuality");
  }
  for (const [key, value] of Object.entries(next.style)) {
    if (Array.isArray(STYLE_DEFAULTS[key])) {
      if (!Array.isArray(value) || value.length !== 3) throw new TypeError("style." + key + " requires three components");
      next.style[key] = [...value];
      value.forEach((v) => number(v, 0, 10, "style." + key));
    } else number(value, 0, 10, "style." + key);
  }
  number(next.terrainFormationSeaLevel, -1e5, 1e5, "terrainFormationSeaLevel");
  number(next.heightScale, 1, 1e5, "heightScale");
  number(next.seaLevel, -1e5, 1e5, "seaLevel");
  number(next.layout.chunkCount, 1, 32, "layout.chunkCount", true);
  number(next.layout.chunkSize, 1, 1e5, "layout.chunkSize");
  number(next.source.seed, -2147483648, 4294967295, "source.seed", true);
  number(next.source.octaves, 1, 12, "source.octaves", true);
  for (const [key, min, max] of [
    ["scale", 0.01, 1e3],
    ["strength", 0, 4],
    ["smoothing", 0, 1],
    ["detail", 0, 1],
    ["persistence", 0.01, 1],
    ["lacunarity", 1, 4],
    ["ridge", 0, 2],
    ["warp", 0, 4],
    ["falloff", 0, 1]
  ])
    number(next.source[key], min, max, `source.${key}`);
  if (!["island", "mountains"].includes(next.source.edgeFalloffMode))
    throw new TypeError("Invalid edgeFalloffMode");
  const segments = next.quality.lodSegments;
  if (segments.length !== 4) throw new TypeError("quality.lodSegments requires four resolutions");
  segments.forEach((v, i) => {
    number(v, 2, 256, "quality.lodSegments", true);
    if (v % 2 || i > 0 && segments[i - 1] !== v * 2) {
      throw new RangeError("LOD resolutions must be even and halve at each level");
    }
  });
  number(next.quality.lodDistanceScale, 0.1, 10, "quality.lodDistanceScale");
  for (const key of ["morphEnabled", "mergeEnabled", "cullingEnabled"]) {
    if (typeof next.quality[key] !== "boolean")
      throw new TypeError(`quality.${key} must be boolean`);
  }
  number(next.lighting.sunAzimuth, -360, 360, "lighting.sunAzimuth");
  number(next.lighting.sunElevation, -90, 90, "lighting.sunElevation");
  number(next.lighting.fogDensity, 0, 10, "lighting.fogDensity");
  for (const key of PALETTE_KEYS) {
    const color = next.palette[key];
    if (color.length !== 3) throw new TypeError(`palette.${key} must be a linear RGB triple`);
    color.forEach((v) => number(v, 0, 1, `palette.${key}`));
  }
  return freezeConfiguration(next);
}
function configurationParameters(c) {
  return {
    ...DEFAULT_PARAMS,
    ...c.layout,
    heightScale: c.heightScale,
    seaLevel: c.seaLevel,
    // This is a generation input; moving the live shoreline does not change it.
    terrainFormationSeaLevel: c.terrainFormationSeaLevel,
    ...c.material,
    seed: c.source.seed,
    octaves: c.source.octaves,
    noiseScale: c.source.scale,
    noiseStrength: c.source.strength,
    terrainSmoothing: c.source.smoothing,
    terrainDetail: c.source.detail,
    persistence: c.source.persistence,
    lacunarity: c.source.lacunarity,
    ridge: c.source.ridge,
    warp: c.source.warp,
    falloff: c.source.falloff,
    edgeFalloffMode: c.source.edgeFalloffMode,
    ...c.lighting
  };
}
export {
  CLOUD_NOISE_GLSL as C,
  NOISE_VOLUME_FRAGMENT as N,
  REALISTIC_CLOUD_FRAGMENT as R,
  TERRAIN_CLOUD_SHADOW_GLSL as T,
  WEATHER_CUBE_FRAGMENT as W,
  TERRAIN_DETAIL_GLSL as a,
  createTerrainUniforms as b,
  configurationParameters as c,
  createInfiniteTerrainMaterial as d,
  createTerrainMaterial as e,
  applyPlanetStyleToUniforms as f,
  CLOUD_FIELD_GLSL as g,
  CLOUD_SLAB_GLSL as h,
  cloudShadowPreparationPass as i,
  CLOUD_VOLUME_GLSL as j,
  WEATHER_FLAT_FRAGMENT as k,
  REALISTIC_CLOUD_VERTEX as l,
  miniCutColor as m,
  normalizeConfiguration as n,
  REALISTIC_MAX_STEPS as o,
  CLOUD_V2_MAX_STEPS as p,
  CLOUD_V2_FRAGMENT as q,
  renderTerrainCloudShadow as r,
  CLOUD_V2_VERTEX as s
};
//# sourceMappingURL=FiniteTerrainConfiguration-DWSU78oQ.js.map
