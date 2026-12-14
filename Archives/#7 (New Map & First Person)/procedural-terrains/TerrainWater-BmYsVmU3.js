import { v as validateParameters, e as effectQuality, r as resolveEffectHost, R as RevisionScope, W as WATER_QUALITY_DEFAULTS } from "./RevisionScope-CFtmQtGT.js";
import * as THREE from "three";
import { b as buildWaterHeightShaderParts, W as WATER_TERRAIN_CACHE_GLSL, c as createInfiniteWaterMaterial, a as createWaterMaterial, r as rebuildWaterShaderSource } from "./WaterMaterial-BGoeimCG.js";
import { f as fitNearBake, C as COMMON_UNIFORMS_GLSL, d as WATER_TILE_MASK_GLSL, W as WATER_DEPTH_PULL_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { P as PALETTE_UNIFORMS_GLSL } from "./TerrainSources-CbU_2sUT.js";
import { g as generateStackGLSL, d as defaultLegacyStack } from "./noiseStackCodegen-0ESotjGR.js";
import { W as WATER_OPTICS_GLSL, g as WATER_GEOMETRY_WAVES_GLSL, h as WATER_WAVES_GLSL, i as WATER_GERSTNER_REFERENCE_GAIN, f as createMiniWaterSurfaceMaterial, e as applyMiniWaterLook, d as miniWaterColors, r as resolveMiniReflections } from "./MiniWaterMaterial-ZrWRUh0N.js";
import { W as WATER_LIGHTING_UNIFORMS_GLSL, c as createWaterLightingUniforms, a as applyWaterLightingUniforms } from "./waterLightingGLSL-DJ1lX0Cy.js";
import { W as WATER_DEFAULT_PARAMS, i as isRealisticWaterMode, j as isWaterActive, k as resolveEffectiveWaterMode, m as migrateWaterParams, a as WATER_MODES, l as resolveUnderwaterMode } from "./ProgramHealthGate-C9epuXyb.js";
import { a as createPlanetWaterMaterial } from "./PlanetMaterial-BniJLcnd.js";
import { a as canvasPngBytes, c as createExportCanvas } from "./ExportEncoding-DOxfYfK8.js";
import { c as compileMaterial } from "./CompileMaterial-BY-NRuKS.js";
const PROCEDURAL_SKY_UNIFORMS_GLSL = (
  /* glsl */
  `
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSkySunColor;
uniform vec3 uSkyFogColor;
uniform vec3 uSkySunDir;
uniform float uSkyLightIntensity;
uniform float uSkyBrightness;
uniform float uSkyHaze;
uniform float uSkyStars;
uniform float uSkyHdrIntensity;
uniform float uSkySunGlow;
uniform float uSkyHorizonGlow;
uniform vec3 uSkyAtmosphereTint;
`
);
const PROCEDURAL_SKY_EVALUATION_GLSL = (
  /* glsl */
  `
vec3 evaluateProceduralSkyLinear(
  vec3 direction,
  float sunDiscStrength,
  float starStrength
) {
  vec3 dir = normalize(direction);
  float y = dir.y;

  float horizonBlend = 1.0 - pow(max(y, 0.0), 0.45);
  vec3 skyCol = mix(uSkyZenith, uSkyHorizon, horizonBlend) * uSkyAtmosphereTint;

  float hazeBand = exp(-abs(y) * 8.0);
  skyCol = mix(skyCol, uSkyFogColor, hazeBand * uSkyHaze);
  if (y < 0.0) {
    float belowBlend = clamp(-y * 5.0, 0.0, 1.0);
    skyCol = mix(skyCol, uSkyFogColor, belowBlend);
  }

  float sunDot = max(dot(dir, normalize(uSkySunDir)), 0.0);
  float sunDisc = smoothstep(0.9994, 0.9998, sunDot);
  float sunGlow = pow(sunDot, 256.0) * 0.8;
  float sunHalo = pow(sunDot, 32.0) * 0.25;
  float sunScatter = pow(sunDot, 8.0) * 0.08;
  vec3 sunCol = uSkySunColor * uSkyLightIntensity;
  skyCol += sunCol * (
    sunDisc * 3.0 * sunDiscStrength
    + sunGlow * mix(0.35, 1.0, sunDiscStrength)
    + sunHalo * uSkySunGlow
  ) * uSkySunGlow;

  float scatterMask = exp(-abs(y) * 3.0);
  skyCol += uSkySunColor * sunScatter * scatterMask * uSkyLightIntensity;

  float horizonWarmth = pow(sunDot, 4.0) * hazeBand * 0.3;
  skyCol += uSkySunColor * horizonWarmth * uSkyLightIntensity * (1.0 + uSkyHorizonGlow);
  skyCol += uSkyHorizon * hazeBand * uSkyHorizonGlow * 0.35;

  float nightFactor = (1.0 - smoothstep(-0.1, 0.15, uSkySunDir.y))
    * uSkyStars * starStrength;
  if (nightFactor > 0.01 && y > 0.0) {
    vec3 starGrid = floor(dir * 300.0);
    vec3 p = fract(starGrid * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    float starHash = fract((p.x + p.y) * p.z);
    float star = step(0.998, starHash) * pow(max(y, 0.0), 0.3);
    float twinkle = 0.7 + 0.3 * sin(starHash * 6283.0 + starGrid.x * 0.5);
    skyCol += vec3(0.8, 0.85, 1.0) * star * twinkle * nightFactor * 0.6;
  }

  return max(skyCol * uSkyBrightness * uSkyHdrIntensity, vec3(0.0));
}
`
);
function createProceduralSkyUniforms() {
  return {
    uSkyZenith: { value: new THREE.Color(0.18, 0.35, 0.72) },
    uSkyHorizon: { value: new THREE.Color(0.5, 0.62, 0.78) },
    uSkySunColor: { value: new THREE.Color(1, 0.98, 0.92) },
    uSkyFogColor: { value: new THREE.Color(0.55, 0.62, 0.75) },
    uSkySunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uSkyLightIntensity: { value: 1 },
    uSkyBrightness: { value: 1 },
    uSkyHaze: { value: 0.55 },
    uSkyStars: { value: 1 },
    uSkyHdrIntensity: { value: 1.08 },
    uSkySunGlow: { value: 1 },
    uSkyHorizonGlow: { value: 0.35 },
    uSkyAtmosphereTint: { value: new THREE.Color(1, 0.98, 0.92) }
  };
}
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
const VERTEX$1 = (
  /* glsl */
  `
uniform float uTime;
uniform float uWaterAnim;
uniform float uWaterTier;
uniform float uWaveComplexity;
uniform float uWaveSpeed;
uniform float uWaveScale;
uniform float uWaveStrength;
uniform float uSmallWaveStr;
uniform float uLargeWaveStr;
uniform vec2 uWaveDir;
uniform float uAnimSpeed;
uniform vec2 uGeometryFocus;
uniform float uGeometryDisplacementEnabled;
${WATER_DEPTH_PULL_GLSL}

varying vec3 vWorldPos;

${WATER_GEOMETRY_WAVES_GLSL}

float waterConcentratedGridAxis(float coordinate, float focus) {
  float u = coordinate + 0.5;
  float densityPower = 1.72;
  if (u < 0.5) {
    float sideT = u * 2.0;
    return focus - (focus + 0.5)
      * pow(max(1.0 - sideT, 0.0), densityPower);
  }
  float sideT = (u - 0.5) * 2.0;
  return focus + (0.5 - focus)
    * pow(max(sideT, 0.0), densityPower);
}

void main() {
  float geometryEnabled = uGeometryDisplacementEnabled
    * step(2.5, uWaterTier);
  vec3 localPosition = position;
  if (geometryEnabled > 0.5) {
    localPosition.x = waterConcentratedGridAxis(
      position.x,
      clamp(uGeometryFocus.x, -0.42, 0.42)
    );
    localPosition.z = waterConcentratedGridAxis(
      position.z,
      clamp(uGeometryFocus.y, -0.42, 0.42)
    );
  }

  vec4 wp = modelMatrix * vec4(localPosition, 1.0);
  if (geometryEnabled > 0.5) {
    float crest;
    float t = uTime * uWaterAnim * uAnimSpeed;
    vec3 displacement = waterCinematicDisplacement(wp.xz, t, crest);
    float distanceFade = 1.0 - smoothstep(
      900.0,
      2200.0,
      length(cameraPosition.xz - wp.xz)
    );
    wp.xyz += displacement * distanceFade;
  }
  vWorldPos = wp.xyz;
  gl_Position = waterClipPosition(wp);
}
`
);
const buildFragmentSource = (stackGLSL, infinite = false) => {
  const { dependencies, terrainHeightFunction } = buildWaterHeightShaderParts(stackGLSL, infinite);
  const biomeClimateFunction = infinite ? (
    /* glsl */
    `
vec4 waterBiomeClimateAt(vec2 xz) {
  float available = 0.0;
  vec4 field = infiniteFieldSampleAt(xz, available);
  vec4 result = vec4(0.0);
  if (available > 0.5) {
    float region = fbm3((xz * uFrequency + uSeedOffset) * 0.700 + vec2(631.4, 199.2));
    result = vec4(field.g, field.b, field.a, region);
  } else {
    Climate climate = climateAt(xz * uFrequency + uSeedOffset);
    result = vec4(climate.temp, climate.moist, climate.cont, climate.region);
  }
  return result;
}

float waterBiomeClimateAvailable() {
  return 1.0;
}
`
  ) : (
    /* glsl */
    `
vec4 waterBiomeClimateAt(vec2 xz) {
  vec4 result = vec4(0.0);
  if (uUseWaterTerrainBiomeTex > 0.5) {
    // the bake holds temp, moist, cont, erosion; region jitter is evaluated live
    vec4 baked = textureLod(uWaterTerrainBiomeTex, waterBakedUvAt(xz), 0.0);
    float region = fbm3((xz * uFrequency + uSeedOffset) * 0.700 + vec2(631.4, 199.2));
    result = vec4(baked.r, baked.g, baked.b, region);
  } else {
    Climate climate = climateAt(xz * uFrequency + uSeedOffset);
    result = vec4(climate.temp, climate.moist, climate.cont, climate.region);
  }
  return result;
}

float waterBiomeClimateAvailable() {
  return 1.0;
}
`
  );
  return (
    /* glsl */
    `
precision highp float;

${COMMON_UNIFORMS_GLSL}
${WATER_TILE_MASK_GLSL}
${dependencies}
${WATER_TERRAIN_CACHE_GLSL}
${PALETTE_UNIFORMS_GLSL}
${terrainHeightFunction}
${PROCEDURAL_SKY_UNIFORMS_GLSL}
${WATER_LIGHTING_UNIFORMS_GLSL}

uniform float uWaterAnim;
uniform float uWaterFadeStart;
uniform float uWaterFadeEnd;

uniform float uWaterQuality;
uniform float uWaterDetail;
uniform float uWaterReflection;
uniform float uWaveComplexity;
uniform float uRoughness;
uniform float uReflectionQuality;
uniform float uMicroWaveDetail;
uniform float uSkyReflectionEnabled;
uniform float uBiomeColorEnabled;
uniform float uBiomeColorStrength;
uniform float uWaterNaturalColor;

// realistic water controls
uniform float uWaterTier;          // 1=realistic, 2=volumetric, 3=cinematic
uniform float uWaterOpacity;
uniform float uFresnelStrength;
uniform float uRefractionStrength;
uniform float uSpecularStrength;
uniform float uDepthColorStr;
uniform float uDepthOpacityStr;
uniform float uMaxVisibleDepth;
uniform float uDepthFalloff;
uniform float uShallowDist;
uniform float uDeepDist;
uniform float uAbsorptionStr;
uniform float uWaveSpeed;
uniform float uWaveScale;
uniform float uWaveStrength;
uniform float uSmallWaveStr;
uniform float uLargeWaveStr;
uniform float uNormalIntensity;
uniform vec2  uWaveDir;
uniform float uAnimSpeed;
uniform float uFoamEnabled;
uniform float uFoamStrength;
uniform float uFoamWidth;
uniform float uFoamSoftness;
uniform float uFoamAnimSpeed;
uniform float uSlopeFoam;
uniform float uCliffFoam;
uniform float uCausticsStr;
uniform float uCausticMinDepth;
uniform float uCausticMinDepthFalloff;
uniform float uRefractionQual;
uniform float uFoamQual;
uniform float uCausticsQual;
uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform vec2 uSceneTexelSize;
uniform vec2 uSceneViewportInv;
uniform float uSceneNear;
uniform float uSceneFar;
uniform float uSceneRefractionEnabled;
uniform sampler2D uPlanarReflection;
uniform mat4 uPlanarReflectionMatrix;
uniform vec2 uPlanarReflectionTexelSize;
uniform float uPlanarReflectionEnabled;
uniform vec2 uGeometryFocus;
uniform float uGeometryDisplacementEnabled;
uniform float uDebugMode;          // see WaterDebugViews / setWaterDebugMode
uniform float uVisualFoamBreakup;
uniform float uVisualWetSandRange;
uniform float uVisualShallowWaterSoftness;
uniform int uWaterTraceSteps;      // reflection height-field march, 0 = off
uniform mat4 projectionMatrix;
// Cloud reflections: the top-down cloud map that also casts the terrain cloud
// shadows (G channel of the tile-occupancy unit, so no extra sampler).
uniform float uWaterCloudReflection;       // 0 = off / no map, else strength
uniform float uCloudLayerSpan;             // cloud layer thickness
uniform vec2  uTerrainCloudShadowCenter;
uniform float uTerrainCloudShadowExtent;
uniform float uTerrainCloudShadowAltitude; // cloud layer base

varying vec3 vWorldPos;

${PROCEDURAL_SKY_EVALUATION_GLSL}
${WATER_OPTICS_GLSL}
${WATER_GEOMETRY_WAVES_GLSL}
${WATER_WAVES_GLSL}
${biomeClimateFunction}

float terrainHeightAt(vec2 xz) {
  return waterTerrainHeightAt(xz);
}

vec4 waterPaintedBiomeAt(vec2 xz) {
  if (uPaintEnabled < 0.5) return vec4(0.0);
  vec2 uv = xz / max(uPaintBoardSize, 1.0) + vec2(0.5);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
    return vec4(0.0);
  }
  return textureLod(uPaintBiomeTexture, uv, 0.0) * uPaintOpacity;
}

// Broad biome weights for the water above each point. The climate fields and
// filtered Studio bake keep transitions gradual across biome borders.
// x = desert, y = tropical, z = wetland, w = alpine; canyon comes from paint.
vec4 waterBiomeWeights(vec2 xz, out float canyon, out float strength) {
  vec4 climate = waterBiomeClimateAt(xz);
  float borderJitter = (climate.a - 0.5) * 0.16;
  float hot = smoothstep(0.52, 0.76, climate.r + borderJitter);
  float cold = 1.0 - smoothstep(0.12, 0.34, climate.r + borderJitter);
  float dry = 1.0 - smoothstep(0.28, 0.56, climate.g - borderJitter);
  float wet = smoothstep(0.54, 0.80, climate.g + borderJitter);
  float coastal = 1.0 - smoothstep(0.30, 0.58, climate.b);
  float inland = smoothstep(0.42, 0.72, climate.b);

  vec4 painted = waterPaintedBiomeAt(xz);
  vec4 weights = vec4(
    max(hot * dry, painted.r),
    hot * wet,
    max(wet * coastal * (1.0 - hot * 0.35), painted.b),
    max(cold * inland, painted.a)
  );
  canyon = painted.g;

  float paintedAvailable = max(max(painted.r, painted.g), max(painted.b, painted.a));
  float available = max(waterBiomeClimateAvailable(), paintedAvailable);
  strength = uBiomeColorEnabled * clamp(available, 0.0, 1.0);
  return weights;
}

// Relative tint for the palette colours, so custom palettes and water presets
// remain authoritative when Natural Water Color is lowered.
vec3 waterBiomeColorMultiplier(vec4 weights, float canyon, float strength) {
  vec3 tint = vec3(1.0);
  tint = mix(tint, vec3(0.88, 1.07, 1.12), weights.x * 0.70);
  tint = mix(tint, vec3(0.76, 1.12, 1.01), weights.y * 0.78);
  tint = mix(tint, vec3(0.72, 0.99, 0.76), weights.z * 0.82);
  tint = mix(tint, vec3(0.82, 0.94, 1.11), weights.w * 0.72);
  tint = mix(tint, vec3(0.94, 1.03, 0.92), canyon * 0.55);
  return mix(
    vec3(1.0),
    tint,
    clamp(strength * uBiomeColorStrength, 0.0, 1.5)
  );
}

// Physically plausible clear-water colours (linear). Shallow is sunlit sand
// seen through a few metres of water; deep is the open-water body. Each biome
// swaps in its own water: lagoon turquoise, clear desert aqua, murky wetland,
// milky glacial melt and silty canyon rivers.
void waterNaturalColors(
  vec4 weights,
  float canyon,
  float strength,
  out vec3 natShallow,
  out vec3 natDeep
) {
  // Lake/coastal water: green penetrates about as far as blue, so sand
  // reads turquoise; open water is a deep teal rather than electric blue.
  natShallow = vec3(0.020, 0.400, 0.380);
  natDeep = vec3(0.006, 0.070, 0.100);
  float amount = clamp(strength * uBiomeColorStrength / 0.55, 0.0, 1.0);
  vec4 w = weights * amount;
  float c = canyon * amount;
  natShallow = mix(natShallow, vec3(0.010, 0.520, 0.500), w.y);
  natDeep = mix(natDeep, vec3(0.004, 0.100, 0.150), w.y);
  natShallow = mix(natShallow, vec3(0.030, 0.430, 0.540), w.x);
  natDeep = mix(natDeep, vec3(0.006, 0.072, 0.135), w.x);
  natShallow = mix(natShallow, vec3(0.085, 0.150, 0.055), w.z);
  natDeep = mix(natDeep, vec3(0.018, 0.042, 0.022), w.z);
  natShallow = mix(natShallow, vec3(0.110, 0.330, 0.380), w.w);
  natDeep = mix(natDeep, vec3(0.040, 0.150, 0.180), w.w);
  natShallow = mix(natShallow, vec3(0.120, 0.210, 0.150), c);
  natDeep = mix(natDeep, vec3(0.026, 0.062, 0.058), c);
}

// Cheap cross-kernel smoothing for depth tint. Reuses center sample when provided.
// The taps run in a loop with a uniform bound (always 4) so the compiled
// program keeps ONE inlined height lookup instead of one per tap.
uniform int uWaterHeightTaps;

float smoothedFloorHeight(vec2 xz, float centerH) {
  float e = mix(8.0, 16.0, clamp(uVisualShallowWaterSoftness, 0.0, 1.0));
  float sum = centerH;
  for (int tap = 0; tap < uWaterHeightTaps; tap++) {
    vec2 offset = tap == 0 ? vec2(e, 0.0)
      : tap == 1 ? vec2(-e, 0.0)
      : tap == 2 ? vec2(0.0, e)
      : vec2(0.0, -e);
    sum += waterTerrainKernelHeightAt(xz + offset);
  }
  return sum * 0.2;
}

float slopeFromCenter(vec2 xz, float centerH) {
  float e = 4.0;
  vec2 heights = vec2(centerH);
  for (int tap = 0; tap < uWaterHeightTaps / 2; tap++) {
    heights[tap] = waterTerrainKernelHeightAt(xz + (tap == 0 ? vec2(e, 0.0) : vec2(0.0, e)));
  }
  return length(heights - vec2(centerH)) / e;
}

// Sine-free hash (stable at large world coordinates).
float waterGlintHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Cloud cover along the sun ray that starts at baseXZ on the cloud-layer base
// (what the cloud map stores per texel). Fades out at the map border.
float waterCloudCoverAt(vec2 baseXZ) {
  vec2 uv = (baseXZ - uTerrainCloudShadowCenter)
    / (2.0 * max(uTerrainCloudShadowExtent, 1.0)) + 0.5;
  vec2 border = min(uv, 1.0 - uv);
  float inside = min(border.x, border.y);
  if (inside <= 0.0) return 0.0;
  return textureLod(uTileOccupancy, uv, 0.0).g * smoothstep(0.0, 0.05, inside);
}

// Clouds mirrored on the water: where the reflected ray meets the cloud layer
// it reads the cloud map (shifted back down the sun ray the map was
// integrated along). rgb = cloud radiance, a = cover. Seen from below a cloud
// shows its base: bright thin edges, greyer where the column is thick.
vec4 waterCloudReflection(vec3 origin, vec3 dir, float blur) {
  if (uWaterCloudReflection < 0.001 || dir.y < 0.02 || uSunDir.y <= 0.01) return vec4(0.0);
  float lift = uCloudLayerSpan * 0.4;
  float travel = (uTerrainCloudShadowAltitude + lift - origin.y) / dir.y;
  if (travel <= 0.0) return vec4(0.0);
  vec2 baseXZ = origin.xz + dir.xz * travel
    - uSunDir.xz * (lift / max(uSunDir.y, 0.05));
  // rough water reads a wider footprint of the sky
  vec2 spread = vec2(uTerrainCloudShadowExtent * mix(0.008, 0.034, blur), 0.0);
  float cover = 0.25 * (
    waterCloudCoverAt(baseXZ + spread.xy)
    + waterCloudCoverAt(baseXZ - spread.xy)
    + waterCloudCoverAt(baseXZ + spread.yx)
    + waterCloudCoverAt(baseXZ - spread.yx)
  );
  if (cover <= 0.004) return vec4(0.0);
  vec3 cloudLight = uTerrainSunCol * uTerrainSunIntensity * 0.60
    + uTerrainSkyAmb * 0.60;
  vec3 radiance = cloudLight * mix(1.15, 0.78, cover);
  // wide ramp: waves stretch the cloud edge, a hard one would read as a contour
  float alpha = smoothstep(0.0, 0.75, cover) * 0.94
    * clamp(uWaterCloudReflection, 0.0, 1.5);
  return vec4(radiance, clamp(alpha, 0.0, 1.0));
}

// How much of the sun a cloud hides at this point of the surface.
float waterCloudSunCover(vec3 origin) {
  if (uWaterCloudReflection < 0.001 || uSunDir.y <= 0.01) return 0.0;
  float rise = uTerrainCloudShadowAltitude - origin.y;
  if (rise <= 0.0) return 0.0;
  return waterCloudCoverAt(origin.xz + uSunDir.xz * (rise / max(uSunDir.y, 0.05)))
    * clamp(uWaterCloudReflection, 0.0, 1.0);
}

// Cellular foam lace: distance to the nearest of a jittered grid of slowly
// orbiting sites, 0 at a site and ~1 along the cell borders. Thresholding it
// near 1 leaves thin connected filaments; lower thresholds fill the cells.
float waterFoamCells(vec2 p, float time) {
  vec2 cell = floor(p);
  vec2 local = fract(p);
  float nearest = 8.0;
  for (int y = -1; y <= 1 + uLoopGuard; y++) {
    for (int x = -1; x <= 1 + uLoopGuard; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 id = cell + offset;
      vec2 phase = 6.2831853 * vec2(
        waterGlintHash(id),
        waterGlintHash(id + vec2(37.1, 91.7))
      );
      vec2 delta = offset + 0.5 + 0.36 * sin(phase + time) - local;
      nearest = min(nearest, dot(delta, delta));
    }
  }
  return clamp(sqrt(nearest) * 1.35, 0.0, 1.0);
}

float waterLinearSceneDepth(float rawDepth) {
  float z = rawDepth * 2.0 - 1.0;
  return (2.0 * uSceneNear * uSceneFar)
    / max(uSceneFar + uSceneNear - z * (uSceneFar - uSceneNear), 0.0001);
}


float waterReflectionTraceAvailable() {
#ifdef INFINITE_MODE
  return 0.0;
#else
  // Only the published bake makes the march cheap enough to run per pixel.
  return uUseWaterTerrainBiomeTex;
#endif
}

// March a mirrored ray through the baked terrain height field. Each step
// advances by a fraction of the ray's height above the terrain, so it races
// across open air and slows near banks and ridges instead of skipping thin
// features; a short bisection then pins the hit. Returns 1 on a hit.
float waterTraceTerrain(
  vec3 origin,
  vec3 dir,
  float jitter,
  out vec3 hitPos,
  out float traveled
) {
  hitPos = origin;
  traveled = 0.0;
  float rise = max(dir.y, 0.002);
  float tEnd = (uHeightScale * 1.05 - origin.y) / rise;
  // Leave the march where the ray exits the baked area.
  vec2 bakeMin = uBakeOrigin;
  vec2 bakeMax = uBakeOrigin + uBakeSpan;
  vec2 safeDir = vec2(
    abs(dir.x) < 1e-5 ? 1e-5 : dir.x,
    abs(dir.z) < 1e-5 ? 1e-5 : dir.z
  );
  vec2 exitT = max(
    (bakeMin - origin.xz) / safeDir,
    (bakeMax - origin.xz) / safeDir
  );
  tEnd = min(tEnd, min(exitT.x, exitT.y));
  if (tEnd <= 0.0) return 0.0;
  float prevT = 0.0;
  float tCur = 0.4 + jitter * 0.6;
  for (int i = 0; i < uWaterTraceSteps; i++) {
    vec3 pos = origin + dir * tCur;
    float gap = pos.y - waterBakedHeightAt(pos.xz);
    if (gap < 0.0) {
      float lo = prevT;
      float hi = tCur;
      for (int r = 0; r < 5; r++) {
        float mid = 0.5 * (lo + hi);
        vec3 midPos = origin + dir * mid;
        if (midPos.y < waterBakedHeightAt(midPos.xz)) hi = mid;
        else lo = mid;
      }
      traveled = hi;
      hitPos = origin + dir * hi;
      return 1.0;
    }
    prevT = tCur;
    tCur += max(gap * 0.55, 0.5 + tCur * 0.012);
    if (tCur > tEnd) return 0.0;
  }
  return 0.0;
}

// Lit palette estimate for reflected terrain the scene capture cannot see
// (off screen, or Realistic tier without a capture). Height bands follow the
// terrain shader loosely; distance hazes it into the fog like the real thing.
vec3 waterReflectedTerrainEstimate(vec3 hitPos, float pathLength) {
  float h01 = clamp(hitPos.y / max(uHeightScale, 1.0), 0.0, 1.0);
  vec3 albedo = mix(uColGrass, uColForest, 0.55);
  albedo = mix(albedo, uColDryGrass, smoothstep(0.22, 0.45, h01) * 0.6);
  albedo = mix(albedo, uColRock, smoothstep(0.35, 0.70, h01));
  albedo = mix(
    albedo,
    uColSnow,
    smoothstep(uSnowLine - 0.04, uSnowLine + 0.10, h01)
  );
  albedo *= uPaletteTint;
  vec3 light = uTerrainSunCol * uTerrainSunIntensity * 0.45
    + uTerrainSkyAmb * 0.5
    + uTerrainBounce * 0.2;
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * pathLength * pathLength);
  return mix(albedo * light, uFogColor, clamp(fogF, 0.0, 1.0));
}

void main() {
  vec2 xz = vWorldPos.xz;

#ifndef INFINITE_MODE
  if (waterTileOccupiedAt(xz) < 0.5) discard;
#endif

  float floorH = terrainHeightAt(xz);
  // Mean sea level and the exact terrain field are the single shoreline
  // authority. Geometry waves are visual displacement only and cannot turn a
  // dry mountain into water or detach the foam band from the coast.
  float depth = uSeaLevel - floorH;
  if (depth <= 0.02) discard;

  // Smoothed bathymetry for depth tint — 4 extra samples max (not 20+).
  float visualDepth = depth;
  if (uDepthColorStr > 0.05 || uDepthOpacityStr > 0.05) {
    visualDepth = uSeaLevel - smoothedFloorHeight(xz, floorH);
  }
  visualDepth = max(visualDepth, 0.0);

  float camDist = length(cameraPosition - vWorldPos);
  float farWater = smoothstep(700.0, 2400.0, camDist);
  // The wave spectrum now resolves chop down to sub-unit scale, so the
  // Roughness setting only needs to cover the unresolved micro-facets. A low
  // base keeps the sun highlight broken into sharp glints on every wavelet.
  float roughness = clamp(uRoughness * 0.5 + farWater * 0.08, 0.03, 1.0);
  float t = uTime * uWaterAnim * uAnimSpeed;
  // The sea state dies down where the water shoals and in sheltered, shallow
  // basins: lakes, coves and river mouths stay calm while open deep water
  // carries the full wind sea.
  float shoaling = smoothstep(0.5, max(uShallowDist * 1.75, 2.0), visualDepth);
  float openWater = smoothstep(
    uShallowDist,
    max(uDeepDist, uShallowDist + 1.0),
    visualDepth
  );
  waterWaveShelter = mix(0.30, 1.0, shoaling) * mix(0.32, 1.0, openWater);
  vec3 n = waterDirectionalNormal(xz, t, camDist, roughness);
  // Waves too small for this pixel were filtered out of n; their slope
  // variance widens the sun lobe and reflection blur instead. The variance
  // already carries the sea state, so only the normal gain scales it.
  roughness = waterFilteredRoughness(roughness, uNormalIntensity);
  float seaGain = ${WATER_GERSTNER_REFERENCE_GAIN.toFixed(2)} * uWaveStrength * uWaveComplexity;
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  if (dot(n, viewDir) < 0.0) n = -n;

  // Water colours. Deep is the colour of the water itself — what an
  // infinitely deep column scatters back. Shallow is the hue light keeps
  // after travelling through it, which sets the spectral absorption. Shallow
  // is never painted onto the surface: shallow water shows the floor through
  // a tinted column, deep water converges to the body colour.
  float shoreSoft = clamp(uVisualShallowWaterSoftness, 0.0, 1.0);
  vec3 shallowColor = mix(
    vec3(dot(uColShallow, vec3(0.299, 0.587, 0.114))),
    uColShallow,
    uPaletteSaturation
  ) * uPaletteTint;
  vec3 deepColor = mix(
    vec3(dot(uColDeep, vec3(0.299, 0.587, 0.114))),
    uColDeep,
    uPaletteSaturation
  ) * uPaletteTint;
  float biomeCanyon;
  float biomeStrength;
  vec4 biomeWeights = waterBiomeWeights(xz, biomeCanyon, biomeStrength);
  vec3 biomeColorMultiplier = waterBiomeColorMultiplier(
    biomeWeights,
    biomeCanyon,
    biomeStrength
  );
  shallowColor *= biomeColorMultiplier;
  deepColor *= mix(vec3(1.0), biomeColorMultiplier, 0.68);
  vec3 naturalShallow;
  vec3 naturalDeep;
  waterNaturalColors(
    biomeWeights,
    biomeCanyon,
    biomeStrength,
    naturalShallow,
    naturalDeep
  );
  float naturalColor = clamp(uWaterNaturalColor, 0.0, 1.0);
  shallowColor = mix(shallowColor, naturalShallow, naturalColor);
  deepColor = mix(deepColor, naturalDeep, naturalColor);
  // Water-leaving reflectance of real water is a few percent; the palette
  // deep colour is authored brighter so it reads as a swatch.
  vec3 bodyAlbedo = deepColor * 0.45;

  // Light path through the column: down along the refracted sun ray, back
  // up along the refracted view ray. Snell's law caps both slants, so
  // grazing views get denser without the old 1/cos blow-up.
  vec3 skySunDir = normalize(uSkySunDir);
  float viewMu = waterRefractedCosine(clamp(abs(viewDir.y), 0.0, 1.0));
  float sunMu = waterRefractedCosine(clamp(skySunDir.y, 0.08, 1.0));
  float opticalDepth = visualDepth
    * (1.0 / max(viewMu, 0.2) + 1.0 / max(sunMu, 0.2))
    * max(uDepthColorStr, 0.1);
  vec3 absorptionRGB = waterAbsorptionCoefficients(
    shallowColor,
    uDeepDist * (1.0 + shoreSoft * 0.3),
    uAbsorptionStr,
    uWaterOpacity,
    uDepthOpacityStr
  );
  vec3 transmittance = waterBeerLambert(absorptionRGB, opticalDepth);
  // Water Clarity keeps its meaning: higher values let more floor through.
  float transmissionExponent = pow(
    0.45 / max(uRefractionStrength, 0.05),
    0.18
  );
  transmittance = pow(
    transmittance,
    vec3(clamp(transmissionExponent, 0.72, 1.45))
  );

  // Schlick Fresnel follows the animated wave normal.
  float fres = waterSchlickFresnel(n, viewDir, uFresnelStrength);

  // Screen-space refraction for Volumetric/Cinematic modes. The water-free
  // capture is decoded back to linear space before optical composition.
  float sceneCaptureEnabled = uSceneRefractionEnabled
    * step(1.5, uWaterTier);
  // Once no channel reaches the floor, the explicit composite and the plain
  // blend agree; skip the capture there.
  float visibleFloor = smoothstep(
    0.0005,
    0.004,
    max(max(transmittance.r, transmittance.g), transmittance.b)
  );
  float sceneRefractionWeight = sceneCaptureEnabled * visibleFloor;
  // Derive capture UVs from the rasterized pixel. Interpolating clip
  // coordinates across the water plane's two triangles can differ by a few
  // ulps on their shared diagonal, which becomes a visible refraction cut.
  vec2 screenUv = gl_FragCoord.xy * uSceneViewportInv;
  vec2 refractedUv = screenUv;
  vec3 refractedSceneLinear = vec3(0.0);
  if (sceneCaptureEnabled > 0.5) {
    float refractionDetail = clamp(uRefractionQual, 0.0, 1.5) / 1.5;
    // Deeper water bends the floor further; the contact line stays put.
    float distortionScale = mix(0.018, 0.065, refractionDetail)
      * uRefractionStrength
      * (1.0 - fres)
      * smoothstep(0.0, 3.0, visualDepth);
    vec2 uvMargin = uSceneTexelSize * 1.5;
    vec2 distortedUv = clamp(
      screenUv + n.xz * distortionScale,
      uvMargin,
      vec2(1.0) - uvMargin
    );

    // Reject samples that cross a terrain/prop silhouette. Sampling the
    // undistorted pixel instead prevents cliffs from smearing across the sea.
    float centerDepth = waterLinearSceneDepth(
      textureLod(uSceneDepth, screenUv, 0.0).r
    );
    float distortedDepth = waterLinearSceneDepth(
      textureLod(uSceneDepth, distortedUv, 0.0).r
    );
    float rejectStart = max(
      1.5,
      min(centerDepth, distortedDepth) * 0.035
    );
    float silhouetteReject = smoothstep(
      rejectStart,
      rejectStart * 3.0,
      abs(distortedDepth - centerDepth)
    );
    refractedUv = mix(distortedUv, screenUv, silhouetteReject);
    vec3 encodedScene = textureLod(uSceneColor, refractedUv, 0.0).rgb;
    refractedSceneLinear = pow(
      max(encodedScene, vec3(0.0)),
      vec3(2.2)
    );
  }

  // Evaluate the same live procedural sky as the sky dome. Rough water blends
  // toward a broad reflection direction; distant water trends toward horizon
  // radiance and suppresses micro detail through waterDirectionalNormal().
  vec3 reflectedDirection = reflect(-viewDir, n);
  float reflectionDetail = clamp(uReflectionQuality, 0.0, 1.0);
  float reflectionBlur = clamp(
    roughness * roughness + (1.0 - reflectionDetail) * 0.32,
    0.0,
    1.0
  );
  vec3 broadDirection = normalize(vec3(
    reflectedDirection.x * 0.42,
    max(reflectedDirection.y, 0.08),
    reflectedDirection.z * 0.42
  ));
  vec3 reflectedSkySharp = evaluateProceduralSkyLinear(
    reflectedDirection,
    mix(1.0, 0.12, reflectionBlur),
    mix(0.35, 0.0, reflectionBlur)
  );
  vec3 reflectedSkyBroad = evaluateProceduralSkyLinear(broadDirection, 0.0, 0.0);
  vec3 reflectedSky = mix(
    reflectedSkySharp,
    reflectedSkyBroad,
    reflectionBlur * 0.82
  );
  if (farWater > 0.001) {
    vec3 horizonDirection = normalize(vec3(
      reflectedDirection.x,
      0.06,
      reflectedDirection.z
    ));
    reflectedSky = mix(
      reflectedSky,
      evaluateProceduralSkyLinear(horizonDirection, 0.0, 0.0),
      farWater * 0.42
    );
  }
  // Facets tilted so their mirror ray points below the horizon see the next
  // wave, not the pale below-horizon fog. Darken toward the water body so
  // grazing views keep their colour instead of turning into white stripes.
  float reflectionHorizon = smoothstep(-0.12, 0.05, reflectedDirection.y);
  reflectedSky = mix(
    reflectedSky * mix(vec3(0.55), deepColor * 1.6 + 0.2, 0.5),
    reflectedSky,
    reflectionHorizon
  );
  vec3 fallbackReflection = mix(
    uSkyFogColor,
    vec3(0.12, 0.24, 0.38),
    clamp(reflectedDirection.y, 0.0, 1.0)
  );
  float liveSkyAmount = uSkyReflectionEnabled
    * mix(0.35, 1.0, reflectionDetail);
  reflectedSky = mix(fallbackReflection, reflectedSky, liveSkyAmount);

  // Clouds mirrored on the water (terrain reflections still go in front).
  vec4 cloudMirror = waterCloudReflection(vWorldPos, reflectedDirection, reflectionBlur);
  reflectedSky = mix(reflectedSky, cloudMirror.rgb, cloudMirror.a);

  // Planar reflection quality gate for Cinematic (terrain, props, clouds).
  float planarReflectionWeight = uPlanarReflectionEnabled
    * step(2.5, uWaterTier);
  float planarQuality = clamp(
    (uReflectionQuality - 1.0) * 2.0,
    0.0,
    1.0
  );

  // Terrain reflections: march the mirrored ray through the baked height
  // field. Hits take their colour from the water-free scene capture where it
  // is on screen (Volumetric/Cinematic) and from a lit palette estimate
  // elsewhere, so mountains and shore banks mirror into the water on every
  // tier instead of the lake reflecting only sky.
  float terrainReflection = 0.0;
  vec3 terrainReflectionColor = vec3(0.0);
  if (
    uWaterTraceSteps > 0
    && planarReflectionWeight * planarQuality < 0.99
    && waterReflectionTraceAvailable() > 0.5
  ) {
    float traceJitter = fract(52.9829189 * fract(dot(
      gl_FragCoord.xy,
      vec2(0.06711056, 0.00583715)
    )));
    vec3 traceHit;
    float traveled;
    // Mirror the terrain about a calmed normal. Steep wave facets far from
    // land would otherwise scatter an island into isolated blobs; real water
    // draws a coherent, vertically smeared image beneath it.
    vec3 traceDirection = reflect(
      -viewDir,
      normalize(vec3(n.x * 0.3, n.y, n.z * 0.3))
    );
    terrainReflection = waterTraceTerrain(
      vec3(vWorldPos.x, max(vWorldPos.y, uSeaLevel), vWorldPos.z),
      traceDirection,
      traceJitter,
      traceHit,
      traveled
    );
    if (terrainReflection > 0.0) {
      terrainReflectionColor = waterReflectedTerrainEstimate(
        traceHit,
        camDist + traveled
      );
      if (sceneCaptureEnabled > 0.5) {
        vec4 hitClip = projectionMatrix * (viewMatrix * vec4(traceHit, 1.0));
        if (hitClip.w > 0.0) {
          vec2 hitUv = hitClip.xy / hitClip.w * 0.5 + 0.5;
          vec2 edge = min(hitUv, vec2(1.0) - hitUv);
          float onScreen = smoothstep(0.0, 0.06, min(edge.x, edge.y));
          if (onScreen > 0.0) {
            vec2 blurStep = uSceneTexelSize
              * mix(0.75, 5.0, reflectionBlur);
            vec3 hitScene = textureLod(uSceneColor, hitUv, 0.0).rgb * 0.36;
            hitScene += textureLod(uSceneColor, hitUv + vec2(blurStep.x, 0.0), 0.0).rgb * 0.16;
            hitScene += textureLod(uSceneColor, hitUv - vec2(blurStep.x, 0.0), 0.0).rgb * 0.16;
            hitScene += textureLod(uSceneColor, hitUv + vec2(0.0, blurStep.y), 0.0).rgb * 0.16;
            hitScene += textureLod(uSceneColor, hitUv - vec2(0.0, blurStep.y), 0.0).rgb * 0.16;
            terrainReflectionColor = mix(
              terrainReflectionColor,
              pow(max(hitScene, vec3(0.0)), vec3(2.2)),
              onScreen
            );
          }
        }
      }
    }
  }
  reflectedSky = mix(reflectedSky, terrainReflectionColor, terrainReflection);

  // Cinematic planar reflection captures terrain, props, clouds, and the live
  // sky from a sea-level mirrored camera. Roughness broadens the four-tap
  // sample, while invalid projected coordinates retain analytical sky.
  vec3 reflectedSurface = reflectedSky;
  if (planarReflectionWeight > 0.5) {
    vec4 planarProjected = uPlanarReflectionMatrix * vec4(vWorldPos, 1.0);
    vec2 planarUv = planarProjected.xy
      / max(planarProjected.w, 0.0001)
      * 0.5 + 0.5;
    float planarValid = step(0.0001, planarProjected.w)
      * step(0.0, planarUv.x)
      * step(planarUv.x, 1.0)
      * step(0.0, planarUv.y)
      * step(planarUv.y, 1.0);
    float planarDistortion = mix(0.012, 0.045, reflectionDetail)
      * (1.0 - roughness * 0.45);
    vec2 planarMargin = uPlanarReflectionTexelSize * 4.0;
    planarUv = clamp(
      planarUv + n.xz * planarDistortion,
      planarMargin,
      vec2(1.0) - planarMargin
    );
    vec2 blurOffset = uPlanarReflectionTexelSize
      * mix(1.0, 8.0, roughness * roughness);
    vec3 planarEncoded = textureLod(uPlanarReflection, planarUv, 0.0).rgb * 0.40;
    planarEncoded += textureLod(
      uPlanarReflection,
      planarUv + vec2(blurOffset.x, 0.0),
      0.0
    ).rgb * 0.15;
    planarEncoded += textureLod(
      uPlanarReflection,
      planarUv - vec2(blurOffset.x, 0.0),
      0.0
    ).rgb * 0.15;
    planarEncoded += textureLod(
      uPlanarReflection,
      planarUv + vec2(0.0, blurOffset.y),
      0.0
    ).rgb * 0.15;
    planarEncoded += textureLod(
      uPlanarReflection,
      planarUv - vec2(0.0, blurOffset.y),
      0.0
    ).rgb * 0.15;
    vec3 planarLinear = pow(max(planarEncoded, vec3(0.0)), vec3(2.2));
    float planarBlend = planarReflectionWeight
      * planarValid
      * planarQuality
      * (1.0 - roughness * 0.38);
    reflectedSurface = mix(reflectedSky, planarLinear, planarBlend);
  }

  float reflectionScale = clamp(uWaterReflection, 0.0, 1.5);
  vec3 reflectionTerm = reflectedSurface * fres * reflectionScale;

  // Roughness-aware GGX sunlight uses the current sky sun color/intensity.
  float sunSpecular = waterGgxSunSpecular(n, viewDir, skySunDir, roughness);
  // Sun glitter: on real water individual micro-facets flash the sun, so the
  // highlight is a scatter of sharp glints rather than one smooth blob. A
  // sparse animated mask with mean ~1 redistributes a wider lobe into glints
  // and fades back to the smooth lobe where glints would be sub-pixel.
  // Glints are pinpoint sparkles: each cell holds at most one small, sharp
  // facet at a random spot that twinkles on and off. Two cell sizes cover
  // close-ups and the usual editor distance; each fades before it aliases.
  float glintFootprint = length(fwidth(xz));
  float fineGlints = waterBandFilter(6.0, glintFootprint);
  float coarseGlints = waterBandFilter(1.1, glintFootprint)
    * (1.0 - fineGlints);
  float glitterVisible = fineGlints + coarseGlints;
  if (glitterVisible > 0.001) {
    float cellSize = mix(2.2, 0.45, fineGlints);
    // Glints ride the wave slopes instead of sliding over them.
    vec2 glintUv = (xz + n.xz * cellSize * 3.0) / cellSize;
    vec2 glintCell = floor(glintUv);
    vec2 glintLocal = fract(glintUv);
    float glintSeed = waterGlintHash(glintCell);
    float glintSeedB = waterGlintHash(glintCell + vec2(17.3, 41.9));
    vec2 glintCenter = 0.25 + 0.5 * vec2(glintSeed, glintSeedB);
    float twinkle = fract(glintSeed * 7.13 + t * (0.6 + glintSeedB * 0.9));
    float alive = step(0.35, glintSeedB)
      * smoothstep(0.0, 0.12, twinkle)
      * (1.0 - smoothstep(0.3, 0.55, twinkle));
    float glitterMask = alive
      * (1.0 - smoothstep(0.06, 0.16, length(glintLocal - glintCenter)));
    float wideLobe = waterGgxSunSpecular(
      n,
      viewDir,
      skySunDir,
      max(roughness, 0.3)
    );
    sunSpecular = mix(
      sunSpecular,
      sunSpecular * 0.45 + wideLobe * glitterMask * 40.0,
      glitterVisible * clamp(uSpecularStrength, 0.0, 1.0)
    );
  }
  // Mirrored terrain blocks the sun's reflection too, and so does a cloud
  // between the sun and this patch of water.
  sunSpecular = min(sunSpecular, 24.0) * (1.0 - terrainReflection)
    * (1.0 - waterCloudSunCover(vWorldPos));
  vec3 sunSpecularTerm = waterResolveSunLight(
    uSkySunColor * uSkyLightIntensity
  )
    * sunSpecular
    * uSpecularStrength
    * reflectionScale;

  // The water body is lit by the light falling on the flat surface, not by
  // the wave normal: Lambert shading of ripples is what made the old surface
  // read as painted plastic. Waves show through reflection and glints.
  float diff = max(uSunDir.y, 0.0);
  vec3 waterLight = waterResolveLighting(
    vec3(0.0, 1.0, 0.0),
    vec3(0.0, 1.0, 0.0),
    diff,
    vec3(0.62 + 0.38 * diff)
  );
  // Forward subsurface scattering: sunlight transmitted through thin, steep
  // wave faces toward the viewer gives backlit slopes their turquoise glow.
  vec3 sunLightColor = waterResolveSunLight(
    uSkySunColor * uSkyLightIntensity
  );
  float sunBehind = clamp(dot(-viewDir, skySunDir) * 0.5 + 0.5, 0.0, 1.0);
  float waveThin = clamp((1.0 - n.y) * 14.0, 0.0, 1.0);
  float sssAmount = (sunBehind * sunBehind * sunBehind * (0.35 + waveThin)
      + waveThin * 0.18)
    * (1.0 - abs(viewDir.y) * 0.6)
    * smoothstep(-0.05, 0.25, skySunDir.y);
  float scatterPeak = max(max(shallowColor.r, shallowColor.g), shallowColor.b);
  vec3 scatterHue = shallowColor / max(scatterPeak, 0.0001);
  vec3 subsurface = scatterHue * max(bodyAlbedo, shallowColor * 0.1)
    * sunLightColor * sssAmount * 0.6;
  // Wave-shaped body colour: troughs keep the deep body colour, steep lit
  // faces and crests lift toward the shallow hue, and backlit crests glow
  // where sunlight crosses the thin water. Calm, sheltered water stays even.
  float backlit = clamp(
    0.5 - 0.5 * dot(
      normalize(viewDir.xz + vec2(1e-4)),
      normalize(skySunDir.xz + vec2(1e-4))
    ),
    0.0,
    1.0
  );
  backlit *= backlit;
  // (eased out with distance: far water keeps one even body colour instead
  // of printing the swell as a regular pattern)
  float faceTint = clamp(
    waterWaveCrest * 0.85 + (1.0 - n.y) * 2.6 - 0.18,
    0.0,
    1.0
  ) * mix(0.35, 1.0, waterWaveShelter) * (1.0 - farWater * 0.75);
  vec3 waveAlbedo = mix(
    bodyAlbedo,
    shallowColor * 0.46,
    faceTint * (0.55 + 0.45 * backlit)
  );
  waveAlbedo += shallowColor * 0.75
    * (waterWaveCrest * waterWaveCrest * waterWaveCrest)
    * backlit * 0.6 * waterWaveShelter;
  vec3 scatteringColor = waveAlbedo * waterLight + subsurface;
  vec3 inScatter = scatteringColor * (vec3(1.0) - transmittance);

  // Realistic mode keeps the transparent single-pass approximation: the
  // blend can only dim the floor uniformly, so the least-transmitted channel
  // goes through the blend and the chromatic remainder is rebuilt from the
  // palette sand. Shallow floors then pick up the water hue.
  float volumeAlpha = waterVolumeOpacity(transmittance);
  float neutralPass = min(min(transmittance.r, transmittance.g), transmittance.b);
  float chromaSplit = 1.0 - sceneCaptureEnabled;
  volumeAlpha = mix(volumeAlpha, 1.0 - neutralPass, chromaSplit);
  vec3 chromaTransmission = max(transmittance - vec3(neutralPass), vec3(0.0))
    * chromaSplit;

  vec3 bodyPremultiplied = (
      inScatter
      + uColSand * 0.8 * waterLight * chromaTransmission
    )
    * (1.0 - fres);
  vec3 premultipliedColor = bodyPremultiplied + reflectionTerm + sunSpecularTerm;
  float reflectionAlpha = clamp(fres * reflectionScale, 0.0, 0.98);
  float alpha = 1.0 - (1.0 - volumeAlpha) * (1.0 - reflectionAlpha);
  // Submerged ground is wet, so it is darker than the dry capture.
  vec3 sceneTransmittance = transmittance * 0.82;
  vec3 refractedVolume = refractedSceneLinear * sceneTransmittance
    + inScatter;
  vec3 sceneComposite = refractedVolume * (1.0 - fres)
    + reflectionTerm
    + sunSpecularTerm;
  premultipliedColor = mix(
    premultipliedColor,
    sceneComposite,
    sceneRefractionWeight
  );
  alpha = mix(alpha, 1.0, sceneRefractionWeight);

  // Foam. Three sources share one cellular lace pattern:
  //   whitecaps  where the Gerstner fold pinches the surface on breaking
  //              crests, plus drifting patches left by earlier breakers
  //   shoreline  a wash band that breathes with the swell (user width /
  //              softness), solid at the waterline
  //   slope / cliff foam along steep banks (very shallow water only)
  float shoreDist = depth;
  float breakup = clamp(uVisualFoamBreakup, 0.0, 1.0);
  float foam = 0.0;
  float whitecap = 0.0;
  if (uFoamEnabled > 0.5 && uFoamQual > 0.1) {
    vec2 foamWind = normalize(uWaveDir);
    float foamTime = t * uFoamAnimSpeed;
    // Drifting sea-state patches. Three octaves on differently rotated
    // lattices: a single axis-aligned value noise thresholds into visible
    // squares when seen from far above.
    vec2 driftP = xz - foamWind * foamTime * 2.4;
    float foamDrift = vnoise(waterRotateDirection(driftP, 0.52) * 0.019) * 0.45
      + vnoise(waterRotateDirection(driftP, 1.91) * 0.0437 + vec2(4.7, 1.9)) * 0.33
      + vnoise(waterRotateDirection(driftP, 3.37) * 0.0071 + vec2(-8.3, 2.6)) * 0.22;
    float foamPatch = mix(1.0, smoothstep(0.18, 0.82, foamDrift), breakup);

    if (uFoamQual > 0.75) {
      float pinch = 1.0 - smoothstep(0.30, 0.82, waterWaveFold);
      float crestLift = smoothstep(0.70, 1.0, waterWaveCrest) * 0.30;
      whitecap = (pinch + crestLift) * waterWaveShelter
        + 0.50 * min(seaGain, 1.5) * waterWaveShelter
          * smoothstep(0.55, 0.85, foamDrift);
    }

    float wash = sin(foamTime * 0.9 + foamDrift * 9.0);
    float shoreFoam = 1.0 - smoothstep(
      uFoamSoftness,
      uFoamWidth + uFoamSoftness + uVisualWetSandRange * 0.05,
      shoreDist + uFoamWidth * (0.11 * wash + foamDrift * mix(0.35, 1.05, breakup))
    );
    float edgeSolid = 1.0 - smoothstep(
      uFoamSoftness,
      uFoamSoftness + 0.9,
      shoreDist
    );

    float nearShore = 1.0 - smoothstep(0.0, 10.0 + uVisualWetSandRange * 0.35, shoreDist);
    float bankFoam = 0.0;
    if (nearShore > 0.01 && (uSlopeFoam > 0.01 || uCliffFoam > 0.01)) {
      float slope = slopeFromCenter(xz, floorH);
      bankFoam = (smoothstep(0.35, 1.1, slope) * uSlopeFoam * 0.2
        + smoothstep(0.85, 1.8, slope) * uCliffFoam * 0.15) * nearShore;
    }

    float laced = clamp(whitecap, 0.0, 1.0);
    float shoreLaced = shoreFoam * foamPatch;
    if (laced + shoreLaced > 0.02) {
      // Lace cells ride the wave slopes and stretch along the wind. The
      // pattern fades to its mean before the cells drop below a pixel.
      float laceFrequency = 0.9 * max(uWaveScale, 0.2);
      vec2 laceUv = xz + n.xz * 0.6;
      laceUv = vec2(
        dot(laceUv, foamWind) * 0.42,
        dot(laceUv, vec2(-foamWind.y, foamWind.x))
      ) * laceFrequency;
      float laceVisible = 1.0 - smoothstep(0.16, 0.60, glintFootprint * laceFrequency);
      float lace = 0.6;
      if (laceVisible > 0.001) {
        lace = waterFoamCells(laceUv - vec2(foamTime * 0.05, 0.0), foamTime * 0.9) * 0.58
          + waterFoamCells(laceUv * 2.55 + vec2(7.3, 2.1), foamTime * 1.4) * 0.54;
      }
      // Thin filaments where the sea barely breaks, filled cells on a full
      // breaker. The wide ramp keeps the lace soft-edged and translucent.
      float laceThreshold = mix(0.98, 0.50, laced);
      float whitecapFoam = mix(
        clamp(whitecap - 0.30, 0.0, 1.0) * 0.16,
        smoothstep(laceThreshold - 0.10, laceThreshold + 0.18, lace)
          * mix(0.55, 0.92, laced),
        laceVisible
      );
      float shoreLace = mix(0.62, smoothstep(0.42, 0.78, lace), laceVisible);
      foam = whitecapFoam + shoreLaced * mix(shoreLace, 1.0, edgeSolid);
    }
    foam = clamp((foam + bankFoam) * uFoamStrength, 0.0, 1.0);
  }
  // Keep the authored foam hue, but let its brightness and tint follow the
  // active atmosphere. uWaterFoamLighting retains a readable unlit component
  // at night instead of leaving a pure-white emissive-looking shoreline.
  vec3 litFoamColor = waterResolveFoamColor(uColFoam, waterLight);
  premultipliedColor = mix(premultipliedColor, litFoamColor, foam);
  alpha = mix(alpha, 1.0, foam);

  vec3 refractionTerm = mix(
    transmittance,
    refractedSceneLinear * sceneTransmittance,
    sceneRefractionWeight
  ) * (1.0 - fres);

  // The refracted scene already contains caustics on the terrain. Keep this
  // inexpensive fallback only where that scene sample is unavailable.
  if (uCausticsQual > 0.05 && uWaterTier > 1.5 && sceneCaptureEnabled < 0.5) {
    float shallowMask = 1.0 - smoothstep(uShallowDist * 0.5, uDeepDist, visualDepth);
    float c1 = vnoise(xz * 0.09 + vec2(t * 0.9, -t * 0.7));
    float c2 = vnoise(xz * 0.14 - vec2(t * 0.6, t * 0.5));
    float caust = pow(max(c1 * c2, 0.0), 2.2) * shallowMask;
    premultipliedColor += vec3(0.9, 0.95, 1.0)
      * caust * uCausticsStr * uCausticsQual * 0.28 * alpha;
  }

  // Soft contact line: the last few decimetres fade into the real floor
  // instead of ending in a hard reflective rim.
  float contactFade = smoothstep(0.02, 0.7, depth);
  premultipliedColor *= contactFade;
  alpha *= contactFade;

  float edgeFade = 1.0 - smoothstep(uWaterFadeStart, uWaterFadeEnd, camDist);
  premultipliedColor *= edgeFade;
  alpha *= edgeFade;
  if (alpha < 0.01) discard;

  // debug views
  if (uDebugMode > 0.5) {
    if (uDebugMode < 1.5) {
      float dv = clamp(depth / max(uMaxVisibleDepth, 1.0), 0.0, 1.0);
      gl_FragColor = vec4(vec3(1.0 - dv, dv * 0.5, dv), 1.0);
      return;
    }
    if (uDebugMode < 2.5) {
      float sv = 1.0 - smoothstep(0.5, uFoamWidth + 2.0, depth);
      gl_FragColor = vec4(vec3(sv), 1.0);
      return;
    }
    if (uDebugMode < 3.5) {
      gl_FragColor = vec4(vec3(foam), 1.0);
      return;
    }
    if (uDebugMode < 4.5) {
      gl_FragColor = vec4(0.1, 0.45, 0.95, 1.0);
      return;
    }
    if (uDebugMode < 5.5) {
      gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
      return;
    }
    if (uDebugMode < 6.5) {
      float od = 1.0 - exp(-opticalDepth / max(uMaxVisibleDepth, 1.0));
      gl_FragColor = vec4(vec3(od), 1.0);
      return;
    }
    if (uDebugMode < 7.5) {
      gl_FragColor = vec4(transmittance, 1.0);
      return;
    }
    if (uDebugMode < 8.5) {
      gl_FragColor = vec4(vec3(fres), 1.0);
      return;
    }
    if (uDebugMode < 9.5) {
      gl_FragColor = vec4(min(reflectedSurface, vec3(1.0)), 1.0);
      return;
    }
    if (uDebugMode < 10.5) {
      gl_FragColor = vec4(clamp(refractionTerm, 0.0, 1.0), 1.0);
      return;
    }
    if (uDebugMode < 11.5) {
      gl_FragColor = vec4(vec3(alpha), 1.0);
      return;
    }
    gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0);
    return;
  }

  vec3 straightColor = premultipliedColor / max(alpha, 0.001);
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
  fogF *= mix(0.82, 0.68, farWater);
  straightColor = mix(straightColor, uFogColor, clamp(fogF, 0.0, 1.0));
  straightColor = pow(max(straightColor, vec3(0.0)), vec3(1.0 / 2.2));
  gl_FragColor = vec4(straightColor * alpha, alpha);
}
`
  );
};
const buildFragment = (stackGLSL, infinite = false) => fitNearBake(buildFragmentSource(stackGLSL, infinite));
function realisticUniforms(sharedUniforms, environmentUniforms) {
  const skyUniforms = environmentUniforms ?? createProceduralSkyUniforms();
  return {
    ...sharedUniforms,
    ...skyUniforms,
    uWaterHeightTaps: { value: 4 },
    uWaterTraceSteps: { value: 0 },
    uWaterQuality: { value: 2 },
    uWaterDetail: { value: 1 },
    uWaterReflection: { value: 1 },
    uWaveComplexity: { value: 1 },
    uRoughness: { value: 0.35 },
    uReflectionQuality: { value: 1 },
    uMicroWaveDetail: { value: 1 },
    uSkyReflectionEnabled: { value: 1 },
    uBiomeColorEnabled: { value: 1 },
    uBiomeColorStrength: { value: 0.55 },
    uWaterNaturalColor: { value: 0.7 },
    ...createWaterLightingUniforms(),
    uWaterAnim: { value: 1 },
    uWaterFadeStart: { value: 99999 },
    uWaterFadeEnd: { value: 1e5 },
    uWaterTier: { value: 1 },
    uWaterOpacity: { value: 0.72 },
    uFresnelStrength: { value: 1 },
    uRefractionStrength: { value: 0.45 },
    uSpecularStrength: { value: 1 },
    uDepthColorStr: { value: 1 },
    uDepthOpacityStr: { value: 1 },
    uMaxVisibleDepth: { value: 120 },
    uDepthFalloff: { value: 1 },
    uShallowDist: { value: 8 },
    uDeepDist: { value: 55 },
    uAbsorptionStr: { value: 1 },
    uWaveSpeed: { value: 1 },
    uWaveScale: { value: 1 },
    uWaveStrength: { value: 1 },
    uSmallWaveStr: { value: 0.65 },
    uLargeWaveStr: { value: 1 },
    uNormalIntensity: { value: 1 },
    uWaveDir: { value: new THREE.Vector2(1, 0) },
    uAnimSpeed: { value: 1 },
    uFoamEnabled: { value: 1 },
    uFoamStrength: { value: 0.75 },
    uFoamWidth: { value: 3.2 },
    uFoamSoftness: { value: 0.6 },
    uFoamAnimSpeed: { value: 1 },
    uSlopeFoam: { value: 0.5 },
    uCliffFoam: { value: 0.65 },
    uCausticsStr: { value: 0.4 },
    uCausticMinDepth: { value: 1 },
    uCausticMinDepthFalloff: { value: 1 },
    uRefractionQual: { value: 0.6 },
    uFoamQual: { value: 1 },
    uCausticsQual: { value: 0.5 },
    uSceneColor: { value: null },
    uSceneDepth: { value: null },
    uSceneTexelSize: { value: new THREE.Vector2(1, 1) },
    uSceneViewportInv: { value: new THREE.Vector2(1, 1) },
    uSceneNear: { value: 1 },
    uSceneFar: { value: 5e4 },
    uSceneRefractionEnabled: { value: 0 },
    uPlanarReflection: { value: null },
    uPlanarReflectionMatrix: { value: new THREE.Matrix4() },
    uPlanarReflectionTexelSize: { value: new THREE.Vector2(1, 1) },
    uPlanarReflectionEnabled: { value: 0 },
    uGeometryFocus: { value: new THREE.Vector2(0, 0) },
    uGeometryDisplacementEnabled: { value: 0 },
    uDebugMode: { value: 0 }
  };
}
function createRealisticWaterMaterial(sharedUniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL, environmentUniforms = null) {
  const mat = new THREE.ShaderMaterial({
    uniforms: realisticUniforms(sharedUniforms, environmentUniforms),
    defines: { OCTAVES: octaves },
    vertexShader: VERTEX$1,
    fragmentShader: buildFragment(stackGLSL, false),
    transparent: true,
    premultipliedAlpha: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true
  });
  return mat;
}
function createInfiniteRealisticWaterMaterial(sharedUniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL, environmentUniforms = null) {
  const mat = new THREE.ShaderMaterial({
    uniforms: realisticUniforms(sharedUniforms, environmentUniforms),
    defines: { OCTAVES: octaves, INFINITE_MODE: 1 },
    vertexShader: VERTEX$1,
    fragmentShader: buildFragment(stackGLSL, true),
    transparent: true,
    premultipliedAlpha: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true
  });
  mat.uniforms.uWaterFadeStart.value = 2e3;
  mat.uniforms.uWaterFadeEnd.value = 2500;
  return mat;
}
function rebuildRealisticWaterShaderSource(mat, stackGLSL) {
  const infinite = Object.hasOwn(mat.defines ?? {}, "INFINITE_MODE");
  mat.fragmentShader = buildFragment(stackGLSL, infinite);
  mat.needsUpdate = true;
}
function applyRealisticWaterUniforms(mat, params, mode) {
  if (!mat?.uniforms) return;
  const u = mat.uniforms;
  const tier = mode === "cinematic" ? 3 : mode === "volumetric" ? 2 : 1;
  const dirRad = (params.waterWaveDirection ?? 0) * Math.PI / 180;
  u.uWaterTier.value = tier;
  u.uWaterOpacity.value = params.waterOpacity ?? 0.72;
  u.uRoughness.value = params.waterRoughness ?? 0.35;
  u.uReflectionQuality.value = params.waterReflectionQuality ?? 1;
  u.uMicroWaveDetail.value = params.waterNormalResolution ?? 1;
  u.uSkyReflectionEnabled.value = params.skyboxEnabled !== false ? 1 : 0;
  u.uBiomeColorEnabled.value = params.waterBiomeColorEnabled !== false ? 1 : 0;
  u.uBiomeColorStrength.value = params.waterBiomeColorStrength ?? 0.55;
  u.uWaterNaturalColor.value = params.waterNaturalColor ?? 0.7;
  u.uFresnelStrength.value = params.waterFresnelStrength ?? 1;
  u.uRefractionStrength.value = params.waterRefractionStrength ?? 0.45;
  u.uSpecularStrength.value = params.waterSpecularStrength ?? 1;
  u.uDepthColorStr.value = params.waterDepthColorStrength ?? 1;
  u.uDepthOpacityStr.value = params.waterDepthOpacityStrength ?? 1;
  u.uMaxVisibleDepth.value = params.waterMaxVisibleDepth ?? 120;
  u.uDepthFalloff.value = params.waterDepthFalloff ?? 1;
  u.uShallowDist.value = params.waterShallowDistance ?? 8;
  u.uDeepDist.value = params.waterDeepDistance ?? 55;
  u.uAbsorptionStr.value = params.waterAbsorptionStrength ?? 1;
  u.uWaveSpeed.value = params.waterWaveSpeed ?? 1;
  u.uWaveScale.value = params.waterWaveScale ?? 1;
  u.uWaveStrength.value = params.waterWaveStrength ?? 1;
  u.uSmallWaveStr.value = params.waterSmallWaveStrength ?? 0.65;
  u.uLargeWaveStr.value = params.waterLargeWaveStrength ?? 1;
  u.uNormalIntensity.value = params.waterNormalIntensity ?? 1;
  u.uWaveDir.value.set(Math.cos(dirRad), Math.sin(dirRad));
  u.uAnimSpeed.value = params.waterAnimSpeed ?? 1;
  u.uFoamEnabled.value = params.waterFoamEnabled !== false ? 1 : 0;
  u.uFoamStrength.value = params.waterFoamStrength ?? 0.75;
  u.uFoamWidth.value = params.waterFoamWidth ?? 3.2;
  u.uFoamSoftness.value = params.waterFoamSoftness ?? 0.6;
  u.uFoamAnimSpeed.value = params.waterFoamAnimSpeed ?? 1;
  u.uSlopeFoam.value = params.waterSlopeFoam ?? 0.5;
  u.uCliffFoam.value = params.waterCliffFoam ?? 0.65;
  u.uCausticsStr.value = params.waterUnderwaterCaustics ?? 0.4;
  u.uCausticMinDepth.value = params.waterUnderwaterCausticMinDepth ?? 1;
  u.uCausticMinDepthFalloff.value = params.waterUnderwaterCausticMinDepthFalloff ?? 1;
  u.uRefractionQual.value = (params.waterRefractionQuality ?? 0.6) * (tier >= 2 ? 1 : 0.5);
  u.uFoamQual.value = params.waterFoamQuality ?? 1;
  u.uCausticsQual.value = (params.waterCausticsQuality ?? 0.5) * (tier >= 2 ? 1 : 0.25);
  u.uGeometryDisplacementEnabled.value = tier >= 3 ? 1 : 0;
  u.uWaterTraceSteps.value = waterReflectionTraceSteps(tier, params.waterReflectionQuality ?? 1);
}
function waterReflectionTraceSteps(tier, reflectionQuality = 1) {
  const base = tier >= 3 ? 40 : tier >= 2 ? 32 : 20;
  const quality = Math.min(Math.max(Number(reflectionQuality) || 0, 0), 1.5);
  if (quality < 0.15) return 0;
  return Math.round(base * Math.min(Math.max(quality, 0.5), 1.25));
}
function setWaterDebugMode(mat, debugView) {
  if (!mat?.uniforms?.uDebugMode) return;
  const map = {
    off: 0,
    depth: 1,
    shoreline: 2,
    foam: 3,
    mask: 4,
    normal: 5,
    opticalDepth: 6,
    transmittance: 7,
    fresnel: 8,
    reflection: 9,
    refraction: 10,
    opacity: 11
  };
  mat.uniforms.uDebugMode.value = map[debugView] ?? 0;
}
const WATER_PRESETS = {
  legacy: {
    label: "Legacy Low",
    patch: {
      waterMode: "legacy",
      waterQualityPreset: "legacy",
      waterFoamEnabled: true,
      waterFoamStrength: 0.75
    }
  },
  balanced: {
    label: "Balanced Realistic",
    patch: {
      waterMode: "realistic",
      waterQualityPreset: "balanced",
      waterOpacity: 0.72,
      waterRoughness: 0.3,
      waterRefractionStrength: 0.45,
      waterSpecularStrength: 1,
      waterDepthColorStrength: 1,
      waterDepthOpacityStrength: 1,
      waterAbsorptionStrength: 0.95,
      waterWaveScale: 1,
      waterWaveStrength: 1,
      waterSmallWaveStrength: 0.65,
      waterLargeWaveStrength: 1,
      waterNormalIntensity: 1,
      waterNormalResolution: 1,
      waterFoamEnabled: true,
      waterFoamStrength: 0.7,
      waterFresnelStrength: 1,
      waterReflectionQuality: 1,
      waterUnderwaterEnabled: true,
      waterCausticsQuality: 0.3
    }
  },
  tropical: {
    label: "Clear Tropical",
    patch: {
      waterMode: "realistic",
      waterQualityPreset: "tropical",
      waterOpacity: 0.48,
      waterRoughness: 0.2,
      waterSpecularStrength: 1.1,
      waterDepthColorStrength: 0.85,
      waterDepthOpacityStrength: 0.7,
      waterMaxVisibleDepth: 90,
      waterShallowDistance: 12,
      waterDeepDistance: 45,
      waterAbsorptionStrength: 0.6,
      waterWaveStrength: 0.72,
      waterSmallWaveStrength: 0.5,
      waterLargeWaveStrength: 0.72,
      waterNormalIntensity: 0.8,
      waterNormalResolution: 0.9,
      waterFoamStrength: 0.55,
      waterFresnelStrength: 1.1,
      waterRefractionStrength: 0.55,
      waterReflectionQuality: 1
    }
  },
  cartoon: {
    label: "Cartoon Water",
    patch: {
      waterMode: "legacy",
      waterQualityPreset: "cartoon",
      waterOpacity: 0.78,
      waterRoughness: 0.18,
      waterFresnelStrength: 1.35,
      waterRefractionStrength: 0.25,
      waterSpecularStrength: 0.85,
      waterDepthColorStrength: 0.65,
      waterDepthOpacityStrength: 0.55,
      waterMaxVisibleDepth: 80,
      waterShallowDistance: 14,
      waterDeepDistance: 38,
      waterAbsorptionStrength: 0.55,
      waterWaveSpeed: 0.55,
      waterWaveScale: 1.65,
      waterWaveStrength: 0.34,
      waterSmallWaveStrength: 0.18,
      waterLargeWaveStrength: 0.28,
      waterNormalIntensity: 0.45,
      waterFoamEnabled: true,
      waterFoamStrength: 1.15,
      waterFoamWidth: 5.6,
      waterFoamSoftness: 0.35,
      waterFoamAnimSpeed: 0.55,
      waterSlopeFoam: 0.15,
      waterCliffFoam: 0.18,
      waterUnderwaterMode: "lite",
      waterUnderwaterFogDensity: 0.75,
      waterUnderwaterVisibility: 1.25,
      waterUnderwaterDistortion: 0.25,
      waterUnderwaterCaustics: 0.25,
      waterReflectionQuality: 0.35,
      waterRefractionQuality: 0.25,
      waterFoamQuality: 0.8,
      waterCausticsQuality: 0.2,
      waterNormalResolution: 0.5,
      waterRenderScale: 0.75
    }
  },
  ocean: {
    label: "Deep Ocean",
    patch: {
      waterMode: "realistic",
      waterQualityPreset: "ocean",
      waterOpacity: 0.88,
      waterRoughness: 0.22,
      waterRefractionStrength: 0.35,
      waterSpecularStrength: 1.15,
      waterDepthColorStrength: 1.25,
      waterDepthOpacityStrength: 1.15,
      waterMaxVisibleDepth: 160,
      waterShallowDistance: 6,
      waterDeepDistance: 80,
      waterAbsorptionStrength: 1.35,
      waterWaveStrength: 1.2,
      waterLargeWaveStrength: 1.25,
      waterSmallWaveStrength: 0.72,
      waterNormalIntensity: 1.05,
      waterNormalResolution: 1.1,
      waterFoamStrength: 0.65,
      waterFresnelStrength: 0.9,
      waterReflectionQuality: 1.1
    }
  },
  lake: {
    label: "Mountain Lake",
    patch: {
      waterMode: "realistic",
      waterQualityPreset: "lake",
      waterOpacity: 0.66,
      waterRoughness: 0.44,
      waterRefractionStrength: 0.5,
      waterSpecularStrength: 0.8,
      waterDepthColorStrength: 0.95,
      waterDepthOpacityStrength: 0.9,
      waterMaxVisibleDepth: 70,
      waterShallowDistance: 10,
      waterDeepDistance: 40,
      waterAbsorptionStrength: 0.9,
      waterWaveScale: 0.9,
      waterWaveStrength: 0.45,
      waterSmallWaveStrength: 0.35,
      waterLargeWaveStrength: 0.5,
      waterNormalIntensity: 0.72,
      waterNormalResolution: 0.8,
      waterFoamStrength: 0.4,
      waterFoamWidth: 2.4,
      waterReflectionQuality: 0.95
    }
  },
  swamp: {
    label: "Swamp Water",
    patch: {
      waterMode: "realistic",
      waterQualityPreset: "swamp",
      waterRoughness: 0.58,
      waterRefractionStrength: 0.2,
      waterSpecularStrength: 0.55,
      waterDepthColorStrength: 1.1,
      waterDepthOpacityStrength: 1.25,
      waterMaxVisibleDepth: 35,
      waterAbsorptionStrength: 1.5,
      waterOpacity: 0.94,
      waterWaveStrength: 0.28,
      waterSmallWaveStrength: 0.2,
      waterLargeWaveStrength: 0.35,
      waterNormalIntensity: 0.55,
      waterNormalResolution: 0.55,
      waterFoamStrength: 0.35,
      waterReflectionQuality: 0.65,
      waterUnderwaterFogDensity: 1.4,
      waterUnderwaterVisibility: 0.55
    }
  },
  alien: {
    label: "Alien Water",
    patch: {
      waterMode: "volumetric",
      waterQualityPreset: "alien",
      waterDepthColorStrength: 1.3,
      waterFresnelStrength: 1.4,
      waterRefractionStrength: 0.7,
      waterFoamStrength: 0.5,
      waterUnderwaterCaustics: 0.8,
      waterCausticsQuality: 0.85
    }
  },
  volumetric: {
    label: "High Volumetric",
    patch: {
      waterMode: "volumetric",
      waterQualityPreset: "volumetric",
      waterOpacity: 0.8,
      waterRoughness: 0.24,
      waterRefractionStrength: 0.58,
      waterSpecularStrength: 1.1,
      waterDepthColorStrength: 1.15,
      waterDepthOpacityStrength: 1.1,
      waterAbsorptionStrength: 1.2,
      waterFoamStrength: 0.85,
      waterFoamQuality: 1.2,
      waterRefractionQuality: 0.75,
      waterRenderScale: 1,
      waterCausticsQuality: 0.65,
      waterUnderwaterCaustics: 0.55,
      waterNormalIntensity: 1.15,
      waterNormalResolution: 1.15,
      waterReflectionQuality: 1
    }
  },
  cinematic: {
    label: "Cinematic Screenshot",
    patch: {
      waterMode: "cinematic",
      waterQualityPreset: "cinematic",
      waterOpacity: 0.82,
      waterRoughness: 0.18,
      waterRefractionStrength: 0.62,
      waterSpecularStrength: 1.25,
      waterDepthColorStrength: 1.2,
      waterFoamStrength: 1,
      waterFoamQuality: 1.5,
      waterReflectionQuality: 1.4,
      waterRefractionQuality: 1,
      waterRenderScale: 2,
      waterUpdateFrequency: 1,
      waterCausticsQuality: 1,
      waterNormalIntensity: 1.25,
      waterNormalResolution: 1.35,
      waterLargeWaveStrength: 1.15,
      waterUnderwaterCaustics: 0.7
    }
  }
};
function applyWaterPreset(params, presetKey) {
  const preset = WATER_PRESETS[presetKey];
  if (!preset) return params;
  return {
    ...params,
    waterEnabled: preset.patch.waterMode !== "off",
    ...preset.patch,
    waterQualityPreset: presetKey
  };
}
function resetWaterSettings(params) {
  const next = { ...params };
  for (const key of Object.keys(WATER_DEFAULT_PARAMS)) {
    next[key] = WATER_DEFAULT_PARAMS[key];
  }
  return next;
}
function createWaterMaterialForMode({
  mode,
  sharedUniforms,
  environmentUniforms,
  octaves,
  stackGLSL,
  infinite = false,
  planet = false
}) {
  if (planet) {
    return createPlanetWaterMaterial(sharedUniforms, octaves, stackGLSL);
  }
  if (isRealisticWaterMode(mode)) {
    return infinite ? createInfiniteRealisticWaterMaterial(
      sharedUniforms,
      octaves,
      stackGLSL,
      environmentUniforms
    ) : createRealisticWaterMaterial(
      sharedUniforms,
      octaves,
      stackGLSL,
      environmentUniforms
    );
  }
  return infinite ? createInfiniteWaterMaterial(sharedUniforms, octaves, stackGLSL) : createWaterMaterial(sharedUniforms, octaves, stackGLSL);
}
function applyWaterMaterialSettings(mat, params, mode, debugView = "off") {
  if (!mat?.uniforms) return;
  if (mat.uniforms.uWaterAnim) {
    mat.uniforms.uWaterAnim.value = params.waterAnim ? 1 : 0;
  }
  applyWaterLightingUniforms(mat.uniforms, params);
  if (mat.uniforms.uFoamWidth) {
    mat.uniforms.uFoamWidth.value = params.waterFoamWidth ?? 3.2;
  }
  if (isRealisticWaterMode(mode) && mat.uniforms.uWaterTier) {
    applyRealisticWaterUniforms(mat, params, mode);
    setWaterDebugMode(mat, debugView);
  }
}
function applyWaterDebugToMaterials(materials, debugView) {
  for (const mat of materials) {
    if (mat?.uniforms?.uDebugMode) setWaterDebugMode(mat, debugView);
  }
}
function generateWaterMasks({
  sampleHeight,
  seaLevel,
  size,
  resolution,
  origin = { x: 0, z: 0 }
}) {
  const res = Math.max(8, Math.min(2048, resolution | 0));
  const waterMask = new Float32Array(res * res);
  const depthMap = new Float32Array(res * res);
  const shorelineMask = new Float32Array(res * res);
  const foamMask = new Float32Array(res * res);
  const underwaterMask = new Float32Array(res * res);
  let maxDepth = 1e-3;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const u = i / (res - 1);
      const v = j / (res - 1);
      const x = origin.x + (u - 0.5) * size;
      const z = origin.z + (v - 0.5) * size;
      const h = sampleHeight(x, z);
      const depth = seaLevel - h;
      const idx = j * res + i;
      if (depth > 0.02) {
        waterMask[idx] = 1;
        depthMap[idx] = depth;
        maxDepth = Math.max(maxDepth, depth);
        underwaterMask[idx] = depth > 0.5 ? 1 : 0;
      }
    }
  }
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const idx = j * res + i;
      if (waterMask[idx] < 0.5) continue;
      const depth = depthMap[idx];
      const dL = i > 0 ? depthMap[idx - 1] : depth;
      const dR = i < res - 1 ? depthMap[idx + 1] : depth;
      const dU = j > 0 ? depthMap[idx - res] : depth;
      const dD = j < res - 1 ? depthMap[idx + res] : depth;
      const grad = Math.max(
        Math.abs(depth - dL),
        Math.abs(depth - dR),
        Math.abs(depth - dU),
        Math.abs(depth - dD)
      );
      const shore = smoothstep(8, 0.5, depth) * (0.5 + grad * 0.15);
      shorelineMask[idx] = shore;
      foamMask[idx] = smoothstep(4, 0.8, depth) * (0.6 + grad * 0.2);
    }
  }
  for (let i = 0; i < depthMap.length; i++) {
    if (waterMask[i] > 0.5) depthMap[i] /= maxDepth;
  }
  return {
    resolution: res,
    size,
    origin,
    seaLevel,
    maxDepth,
    waterMask,
    depthMap,
    shorelineMask,
    foamMask,
    underwaterMask
  };
}
function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
function maskToCanvas(mask, resolution, { colorize = false, dom = false } = {}) {
  const data = new Uint8ClampedArray(resolution * resolution * 4);
  for (let i = 0; i < mask.length; i++) {
    const v = Math.max(0, Math.min(1, mask[i]));
    const p = i * 4;
    if (colorize) {
      data[p] = Math.round((1 - v) * 255);
      data[p + 1] = Math.round(v * 128);
      data[p + 2] = Math.round(v * 255);
    } else {
      const b = Math.round(v * 255);
      data[p] = data[p + 1] = data[p + 2] = b;
    }
    data[p + 3] = 255;
  }
  const canvas = dom && typeof document !== "undefined" ? document.createElement("canvas") : createExportCanvas();
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(resolution, resolution);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return canvas;
}
async function maskToPngBytes(mask, resolution, opts) {
  return canvasPngBytes(maskToCanvas(mask, resolution, opts));
}
async function buildWaterMaskFiles({
  sampleHeight,
  seaLevel,
  size,
  resolution = 512,
  origin,
  options = {}
}) {
  if (!isWaterActive(options.waterMode ?? "legacy", seaLevel)) return {};
  const wantMask = !!options.exportWaterMask;
  const wantDepth = !!options.exportDepthMap;
  const wantShore = !!options.exportShorelineMask;
  const wantFoam = !!options.exportFoamMask;
  if (!wantMask && !wantDepth && !wantShore && !wantFoam) return {};
  const masks = generateWaterMasks({ sampleHeight, seaLevel, size, resolution, origin });
  const prefix = options.filenamePrefix ?? "water";
  const files = {};
  if (wantMask) files[`water/${prefix}-water-mask.png`] = await maskToPngBytes(masks.waterMask, masks.resolution);
  if (wantDepth) files[`water/${prefix}-depth-map.png`] = await maskToPngBytes(masks.depthMap, masks.resolution, { colorize: true });
  if (wantShore) files[`water/${prefix}-shoreline-mask.png`] = await maskToPngBytes(masks.shorelineMask, masks.resolution);
  if (wantFoam) files[`water/${prefix}-foam-mask.png`] = await maskToPngBytes(masks.foamMask, masks.resolution);
  return files;
}
function buildWaterMetadata(params) {
  return {
    waterMode: params.waterMode,
    seaLevel: params.seaLevel,
    waterEnabled: params.waterEnabled,
    preset: params.waterQualityPreset
  };
}
const BASE_REFRACTION_SCALE = 0.5;
function isSceneRefractionMode(mode) {
  return mode === "volumetric" || mode === "cinematic";
}
function resolveWaterSurfacePassSize({
  width,
  height,
  renderScale = 1
} = {}) {
  const scale = BASE_REFRACTION_SCALE * THREE.MathUtils.clamp(Number(renderScale) || 1, 0.25, 2);
  return {
    width: Math.max(1, Math.round((Number(width) || 1) * scale)),
    height: Math.max(1, Math.round((Number(height) || 1) * scale)),
    scale
  };
}
function setMaterialCapture(material, {
  color = null,
  depth = null,
  width = 1,
  height = 1,
  viewportWidth = width,
  viewportHeight = height,
  near = 1,
  far = 5e4,
  enabled = false
} = {}) {
  const uniforms = material?.uniforms;
  if (!uniforms?.uSceneRefractionEnabled) return;
  if (uniforms.uSceneColor) uniforms.uSceneColor.value = color;
  if (uniforms.uSceneDepth) uniforms.uSceneDepth.value = depth;
  if (uniforms.uSceneTexelSize) {
    uniforms.uSceneTexelSize.value.set(
      1 / Math.max(width, 1),
      1 / Math.max(height, 1)
    );
  }
  if (uniforms.uSceneViewportInv) {
    uniforms.uSceneViewportInv.value.set(
      1 / Math.max(viewportWidth, 1),
      1 / Math.max(viewportHeight, 1)
    );
  }
  if (uniforms.uSceneNear) uniforms.uSceneNear.value = near;
  if (uniforms.uSceneFar) uniforms.uSceneFar.value = far;
  uniforms.uSceneRefractionEnabled.value = enabled && color && depth ? 1 : 0;
}
class WaterSurfacePass {
  constructor() {
    this._target = null;
    this._active = false;
    this._captureMs = 0;
    this._captureCount = 0;
    this._sharedSource = null;
    this._disposed = false;
  }
  get target() {
    return this._target;
  }
  shouldCapture(params, mode, worldMode) {
    return !this._disposed && worldMode !== "planet" && params?.waterEnabled !== false && (params?.waterHideAtZero === false || (params?.seaLevel ?? 0) > 0.5) && (params?.waterRefractionQuality ?? 0.6) > 0.01 && isSceneRefractionMode(mode);
  }
  disable(materials = []) {
    this._active = false;
    for (const material of materials) setMaterialCapture(material);
  }
  deactivate(materials = []) {
    this.disable(materials);
    this._target?.dispose();
    this._target = null;
    this._sharedSource = null;
    this._captureMs = 0;
  }
  capture(renderer, scene, camera, {
    params,
    mode,
    worldMode,
    sceneSize,
    hiddenObjects = [],
    materials = [],
    sourceTarget = null
  } = {}) {
    if (!this.shouldCapture(params, mode, worldMode)) {
      this.deactivate(materials);
      return false;
    }
    let viewportWidth = sceneSize?.x ?? sceneSize?.width;
    let viewportHeight = sceneSize?.y ?? sceneSize?.height;
    if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) {
      const fallbackSize = renderer.getDrawingBufferSize?.(new THREE.Vector2());
      viewportWidth = fallbackSize?.x ?? sourceTarget?.width ?? 1;
      viewportHeight = fallbackSize?.y ?? sourceTarget?.height ?? 1;
    }
    if (sourceTarget?.texture && sourceTarget?.depthTexture) {
      this._target?.dispose();
      this._target = null;
      this._sharedSource = sourceTarget;
      this._active = true;
      this._captureMs = 0;
      for (const material of materials) {
        setMaterialCapture(material, {
          color: sourceTarget.texture,
          depth: sourceTarget.depthTexture,
          width: sourceTarget.width,
          height: sourceTarget.height,
          viewportWidth,
          viewportHeight,
          near: camera.near,
          far: camera.far,
          enabled: true
        });
      }
      return true;
    }
    this._sharedSource = null;
    const size = resolveWaterSurfacePassSize({
      width: viewportWidth,
      height: viewportHeight,
      renderScale: params?.waterRenderScale ?? 1
    });
    this._ensureTarget(size.width, size.height);
    this.disable(materials);
    const visibility = hiddenObjects.filter(Boolean).map((object) => [object, object.visible]);
    const previousTarget = renderer.getRenderTarget?.() ?? null;
    const started = globalThis.performance?.now?.() ?? Date.now();
    try {
      for (const [object] of visibility) object.visible = false;
      renderer.setRenderTarget(this._target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      for (const [object, visible] of visibility) object.visible = visible;
    }
    const ended = globalThis.performance?.now?.() ?? Date.now();
    this._captureMs = Math.max(0, ended - started);
    this._captureCount += 1;
    this._active = true;
    for (const material of materials) {
      setMaterialCapture(material, {
        color: this._target.texture,
        depth: this._target.depthTexture,
        width: this._target.width,
        height: this._target.height,
        viewportWidth,
        viewportHeight,
        near: camera.near,
        far: camera.far,
        enabled: true
      });
    }
    return true;
  }
  diagnostics() {
    if (!this._target && !this._sharedSource) {
      return {
        active: false,
        allocated: false,
        resolution: null,
        memoryBytes: 0,
        additionalSceneRenders: 0,
        captureMs: 0,
        captures: this._captureCount
      };
    }
    const source = this._target || this._sharedSource;
    return {
      active: this._active,
      allocated: true,
      shared: !!this._sharedSource,
      resolution: { width: source.width, height: source.height },
      // RGBA8 scene color + unsigned-int depth.
      memoryBytes: this._sharedSource ? 0 : source.width * source.height * 8,
      additionalSceneRenders: this._sharedSource ? 0 : this._active ? 1 : 0,
      captureMs: this._captureMs,
      captures: this._captureCount
    };
  }
  _ensureTarget(width, height) {
    if (this._target?.width === width && this._target?.height === height) return;
    this._target?.dispose();
    const depthTexture = new THREE.DepthTexture(width, height);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    depthTexture.generateMipmaps = false;
    depthTexture.name = "WaterOpaqueDepth";
    this._target = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture
    });
    this._target.texture.minFilter = THREE.LinearFilter;
    this._target.texture.magFilter = THREE.LinearFilter;
    this._target.texture.generateMipmaps = false;
    this._target.texture.name = "WaterOpaqueColor";
    this._target.samples = 0;
  }
  dispose() {
    this._disposed = true;
    this._active = false;
    this._target?.dispose();
    this._target = null;
    this._sharedSource = null;
  }
}
const STYLIZED_WATER_MODE = "stylized";
class StylizedWaterLayer {
  constructor(engine) {
    this.engine = engine;
    this.material = null;
    this._entry = null;
    this._compileGeneration = 0;
    this._compilingVersion = -1;
    this._compilingWorldMode = null;
    this._readyVersion = -1;
    this.pending = false;
    this.failed = false;
  }
  /** Create the material (and its capture registration) on first use. */
  ensure(waterSystem) {
    if (this.material) return this.material;
    const eng = this.engine;
    this.material = createMiniWaterSurfaceMaterial(eng.uniforms, {
      name: "StylizedWaterSurface",
      sky: eng.proceduralSky?.uniforms ?? null
    });
    this.material.uniforms.uMiniHalf.value = 1e7;
    this._entry = {
      material: this.material,
      applySettings: (params) => this.applySettings(params)
    };
    waterSystem.addAuxiliaryWater(this._entry);
    return this.material;
  }
  get ready() {
    return !!this.material && this._readyVersion === this.material.version;
  }
  prepare(waterSystem, worldMode) {
    const material = this.material;
    if (!material || this.ready || (this.pending || this.failed) && this._compilingVersion === material.version && this._compilingWorldMode === worldMode) return;
    const engine = this.engine;
    const version = material.version;
    const generation = ++this._compileGeneration;
    this._compilingVersion = version;
    this._compilingWorldMode = worldMode;
    this.pending = true;
    this.failed = false;
    const isCurrent = () => this.material === material && generation === this._compileGeneration && material.version === version && engine.worldMode === worldMode && waterSystem.getEffectiveMode() === STYLIZED_WATER_MODE && !waterSystem._disposed;
    engine.compileWaterMaterialsAsync([material], () => {
      if (!isCurrent()) return;
      this._readyVersion = version;
      this.pending = false;
      engine._needsRender = true;
    }, { isCurrent }).then((ready) => {
      if (!isCurrent() || ready) return;
      this.pending = false;
      this.failed = true;
      engine._needsRender = true;
      engine.cb?.onToast?.("Water could not be prepared. Legacy water remains active.");
    });
  }
  cancelPreparation() {
    this._compileGeneration++;
    this.pending = false;
    this.failed = false;
  }
  applySettings(params = this.engine.params) {
    if (!this.material) return;
    const heightScale = Math.max(1, params.heightScale ?? 560);
    applyMiniWaterLook(this.material, {
      colors: miniWaterColors("procedural"),
      params,
      depthRange: Math.max(30, Math.min(heightScale * 0.18, (params.waterDeepDistance ?? 55) * 2))
    });
    const u = this.material.uniforms;
    u.uMiniWaveScale.value = Math.max(0.1, params.waterWaveScale ?? 1);
    u.uMiniReflect.value = 0.6 * Math.max(0, params.waterFresnelStrength ?? 1) * resolveMiniReflections(params).strength;
  }
  /** Per frame: animation clock and depth source. */
  update(worldMode) {
    if (!this.material) return;
    const eng = this.engine;
    const p = eng.params;
    const anim = p.waterAnim ? (eng.uniforms.uTime?.value ?? 0) * (p.waterAnimSpeed ?? 1) * (p.waterWaveSpeed ?? 1) : 0;
    applyMiniWaterLook(this.material, { animTime: anim, lightTex: null });
    const u = this.material.uniforms;
    u.uMiniBakeDepth.value = worldMode === "studio" ? 1 : 0;
    const fade = worldMode === "infinite" ? eng.infiniteWorld?.waterMaterial?.uniforms : null;
    u.uWaterFadeStart.value = fade?.uWaterFadeStart?.value ?? 99999;
    u.uWaterFadeEnd.value = fade?.uWaterFadeEnd?.value ?? 1e5;
  }
  get compileMaterials() {
    return this.material ? [this.material] : [];
  }
  dispose(waterSystem) {
    this.cancelPreparation();
    this._readyVersion = -1;
    if (this._entry) waterSystem?.removeAuxiliaryWater(this._entry);
    this._entry = null;
    this.material?.dispose();
    this.material = null;
  }
}
const WATER_PLANE_NORMAL = new THREE.Vector3(0, 1, 0);
function isPlanarReflectionMode(mode) {
  return mode === "cinematic";
}
function resolveWaterPlanarReflectionSize({
  width,
  height,
  reflectionQuality = 1,
  renderScale = 1
} = {}) {
  const quality = THREE.MathUtils.clamp(
    ((Number(reflectionQuality) || 1) - 1) / 0.5,
    0,
    1
  );
  const qualityScale = THREE.MathUtils.lerp(0.5, 1, quality);
  const renderScaleMultiplier = THREE.MathUtils.clamp(
    Number(renderScale) || 1,
    0.5,
    2
  ) * 0.5;
  const scale = THREE.MathUtils.clamp(
    qualityScale * renderScaleMultiplier,
    0.25,
    1
  );
  return {
    width: Math.max(1, Math.round((Number(width) || 1) * scale)),
    height: Math.max(1, Math.round((Number(height) || 1) * scale)),
    scale
  };
}
function resolvePlanarReflectionCadence(value) {
  const requested = Math.round(Number(value) || 1);
  if (requested >= 4) return 4;
  if (requested >= 2) return 2;
  return 1;
}
function setMaterialPlanarReflection(material, {
  color = null,
  matrix = null,
  width = 1,
  height = 1,
  enabled = false
} = {}) {
  const uniforms = material?.uniforms;
  if (!uniforms?.uPlanarReflectionEnabled) return;
  if (uniforms.uPlanarReflection) {
    uniforms.uPlanarReflection.value = color;
  }
  if (uniforms.uPlanarReflectionMatrix && matrix) {
    uniforms.uPlanarReflectionMatrix.value.copy(matrix);
  }
  if (uniforms.uPlanarReflectionTexelSize) {
    uniforms.uPlanarReflectionTexelSize.value.set(
      1 / Math.max(width, 1),
      1 / Math.max(height, 1)
    );
  }
  uniforms.uPlanarReflectionEnabled.value = enabled && color ? 1 : 0;
}
function updatePlanarReflectionCamera(sourceCamera, reflectionCamera, seaLevel, clipBias = 3e-3) {
  sourceCamera.updateMatrixWorld(true);
  reflectionCamera.copy(sourceCamera);
  const cameraWorldPosition = sourceCamera.getWorldPosition(new THREE.Vector3());
  const rotationMatrix = new THREE.Matrix4().extractRotation(sourceCamera.matrixWorld);
  const reflectorPosition = new THREE.Vector3(0, seaLevel, 0);
  const view = reflectorPosition.clone().sub(cameraWorldPosition).reflect(WATER_PLANE_NORMAL).negate().add(reflectorPosition);
  const lookAtPosition = new THREE.Vector3(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
  const target = reflectorPosition.clone().sub(lookAtPosition).reflect(WATER_PLANE_NORMAL).negate().add(reflectorPosition);
  const up = new THREE.Vector3(0, 1, 0).applyMatrix4(rotationMatrix).reflect(WATER_PLANE_NORMAL);
  reflectionCamera.position.copy(view);
  reflectionCamera.up.copy(up);
  reflectionCamera.lookAt(target);
  reflectionCamera.updateMatrixWorld(true);
  reflectionCamera.projectionMatrix.copy(sourceCamera.projectionMatrix);
  const reflectorPlane = new THREE.Plane(
    WATER_PLANE_NORMAL.clone(),
    -seaLevel
  );
  reflectorPlane.applyMatrix4(reflectionCamera.matrixWorldInverse);
  const clipPlane = new THREE.Vector4(
    reflectorPlane.normal.x,
    reflectorPlane.normal.y,
    reflectorPlane.normal.z,
    reflectorPlane.constant
  );
  const projection = reflectionCamera.projectionMatrix;
  const elements = projection.elements;
  const q = new THREE.Vector4(
    (Math.sign(clipPlane.x) + elements[8]) / elements[0],
    (Math.sign(clipPlane.y) + elements[9]) / elements[5],
    -1,
    (1 + elements[10]) / elements[14]
  );
  clipPlane.multiplyScalar(2 / clipPlane.dot(q));
  elements[2] = clipPlane.x;
  elements[6] = clipPlane.y;
  elements[10] = clipPlane.z + 1 - clipBias;
  elements[14] = clipPlane.w;
  reflectionCamera.projectionMatrixInverse.copy(projection).invert();
  return reflectionCamera;
}
class WaterPlanarReflectionPass {
  constructor() {
    this._target = null;
    this._camera = null;
    this._textureMatrix = new THREE.Matrix4();
    this._cameraPosition = new THREE.Vector3();
    this._active = false;
    this._updatedThisFrame = false;
    this._captureMs = 0;
    this._captureCount = 0;
    this._frame = 0;
    this._cadence = 1;
    this._lastSeaLevel = null;
    this._lastRevision = null;
    this._disposed = false;
  }
  get target() {
    return this._target;
  }
  get reflectionCamera() {
    return this._camera;
  }
  shouldCapture(params, mode, worldMode, camera, enabled = true) {
    const seaLevel = params?.seaLevel ?? 0;
    const cameraY = camera?.getWorldPosition ? camera.getWorldPosition(this._cameraPosition).y : camera?.position?.y;
    return enabled && !this._disposed && worldMode === "studio" && params?.waterEnabled !== false && (params?.waterHideAtZero === false || seaLevel > 0.5) && cameraY > seaLevel + 0.05 && (params?.waterReflectionQuality ?? 1) > 1 && isPlanarReflectionMode(mode);
  }
  disable(materials = []) {
    this._active = false;
    this._updatedThisFrame = false;
    for (const material of materials) setMaterialPlanarReflection(material);
  }
  deactivate(materials = []) {
    this.disable(materials);
    this._target?.dispose();
    this._target = null;
    this._camera = null;
    this._captureMs = 0;
    this._lastSeaLevel = null;
    this._lastRevision = null;
  }
  capture(renderer, scene, camera, {
    params,
    mode,
    worldMode,
    sceneSize,
    hiddenObjects = [],
    materials = [],
    enabled = true,
    revision = null
  } = {}) {
    if (!this.shouldCapture(params, mode, worldMode, camera, enabled)) {
      this.deactivate(materials);
      return false;
    }
    const fallbackSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    const sourceWidth = sceneSize?.x ?? sceneSize?.width ?? fallbackSize.x;
    const sourceHeight = sceneSize?.y ?? sceneSize?.height ?? fallbackSize.y;
    const size = resolveWaterPlanarReflectionSize({
      width: sourceWidth,
      height: sourceHeight,
      reflectionQuality: params?.waterReflectionQuality ?? 1,
      renderScale: params?.waterRenderScale ?? 1
    });
    const targetChanged = this._ensureTarget(size.width, size.height);
    this._ensureCamera(camera);
    this._cadence = resolvePlanarReflectionCadence(
      params?.waterUpdateFrequency ?? 1
    );
    this._frame += 1;
    const seaLevel = params?.seaLevel ?? 0;
    const planeChanged = this._lastSeaLevel !== seaLevel;
    const revisionChanged = revision == null || revision !== this._lastRevision;
    const due = targetChanged || planeChanged || this._captureCount === 0 || revisionChanged && (this._frame - 1) % this._cadence === 0;
    if (!due) {
      this._active = true;
      this._updatedThisFrame = false;
      this._bind(materials);
      return true;
    }
    updatePlanarReflectionCamera(camera, this._camera, seaLevel);
    this._textureMatrix.multiplyMatrices(
      this._camera.projectionMatrix,
      this._camera.matrixWorldInverse
    );
    this.disable(materials);
    const visibility = hiddenObjects.filter(Boolean).map((object) => [object, object.visible]);
    const previousTarget = renderer.getRenderTarget?.() ?? null;
    const previousXrEnabled = renderer.xr?.enabled;
    const previousShadowAutoUpdate = renderer.shadowMap?.autoUpdate;
    const started = globalThis.performance?.now?.() ?? Date.now();
    try {
      for (const [object] of visibility) object.visible = false;
      if (renderer.xr) renderer.xr.enabled = false;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this._target);
      renderer.render(scene, this._camera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      if (renderer.xr && previousXrEnabled !== void 0) {
        renderer.xr.enabled = previousXrEnabled;
      }
      if (renderer.shadowMap && previousShadowAutoUpdate !== void 0) {
        renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
      }
      for (const [object, visible] of visibility) object.visible = visible;
    }
    const ended = globalThis.performance?.now?.() ?? Date.now();
    this._captureMs = Math.max(0, ended - started);
    this._captureCount += 1;
    this._lastSeaLevel = seaLevel;
    this._lastRevision = revision;
    this._active = true;
    this._updatedThisFrame = true;
    this._bind(materials);
    return true;
  }
  diagnostics() {
    if (!this._target) {
      return {
        active: false,
        allocated: false,
        resolution: null,
        memoryBytes: 0,
        additionalSceneRenders: 0,
        captureMs: 0,
        captures: this._captureCount,
        cadence: this._cadence,
        updatedThisFrame: false
      };
    }
    return {
      active: this._active,
      allocated: true,
      resolution: {
        width: this._target.width,
        height: this._target.height
      },
      memoryBytes: this._target.width * this._target.height * 4,
      additionalSceneRenders: this._updatedThisFrame ? 1 : 0,
      captureMs: this._captureMs,
      captures: this._captureCount,
      cadence: this._cadence,
      updatedThisFrame: this._updatedThisFrame
    };
  }
  _bind(materials) {
    for (const material of materials) {
      setMaterialPlanarReflection(material, {
        color: this._target?.texture ?? null,
        matrix: this._textureMatrix,
        width: this._target?.width ?? 1,
        height: this._target?.height ?? 1,
        enabled: this._active
      });
    }
  }
  _ensureCamera(sourceCamera) {
    if (this._camera?.type === sourceCamera.type) return;
    this._camera = sourceCamera.clone();
  }
  _ensureTarget(width, height) {
    if (this._target?.width === width && this._target?.height === height) {
      return false;
    }
    this._target?.dispose();
    this._target = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: true,
      stencilBuffer: false
    });
    this._target.texture.minFilter = THREE.LinearFilter;
    this._target.texture.magFilter = THREE.LinearFilter;
    this._target.texture.generateMipmaps = false;
    this._target.texture.name = "WaterPlanarReflection";
    this._target.samples = 0;
    return true;
  }
  dispose() {
    this._disposed = true;
    this._active = false;
    this._updatedThisFrame = false;
    this._target?.dispose();
    this._target = null;
    this._camera = null;
  }
}
const CINEMATIC_WATER_SEGMENTS = Object.freeze({
  low: 96,
  medium: 144,
  high: 192
});
function resolveCinematicWaterSegments(waterQuality = 2) {
  const quality = Math.round(Number(waterQuality) || 0);
  if (quality >= 2) return CINEMATIC_WATER_SEGMENTS.high;
  if (quality >= 1) return CINEMATIC_WATER_SEGMENTS.medium;
  return CINEMATIC_WATER_SEGMENTS.low;
}
function shouldUseCinematicWaterGeometry(mode, worldMode, fpsDowngraded = false) {
  return mode === "cinematic" && worldMode === "studio" && !fpsDowngraded;
}
function createCinematicWaterGeometry(segments) {
  const resolved = Math.max(2, Math.round(Number(segments) || 2));
  const geometry = new THREE.PlaneGeometry(1, 1, resolved, resolved);
  geometry.rotateX(-Math.PI / 2);
  geometry.name = "CinematicWaterGrid";
  geometry.userData.cinematicWater = true;
  geometry.userData.segments = resolved;
  return geometry;
}
function getWaterGeometryDiagnostics(geometry) {
  if (!geometry) {
    return {
      mode: "none",
      segments: 0,
      vertices: 0,
      triangles: 0,
      memoryBytes: 0
    };
  }
  const position = geometry.getAttribute?.("position");
  const vertices = position?.count ?? 0;
  const indexCount = geometry.index?.count ?? 0;
  const triangles = indexCount ? Math.floor(indexCount / 3) : Math.floor(vertices / 3);
  let memoryBytes = geometry.index?.array?.byteLength ?? 0;
  for (const attribute of Object.values(geometry.attributes ?? {})) {
    memoryBytes += attribute?.array?.byteLength ?? 0;
  }
  return {
    mode: geometry.userData?.cinematicWater ? "camera-density-grid" : "single-quad",
    segments: geometry.userData?.segments ?? 1,
    vertices,
    triangles,
    memoryBytes
  };
}
class WaterSystem {
  constructor(engine) {
    this.engine = engine;
    this._effectiveMode = "legacy";
    this._usingRealistic = false;
    this._boundsHelper = null;
    this._fpsDowngraded = false;
    this._fpsBelowSince = 0;
    this._fpsAboveSince = 0;
    this._lastFpsTierChangeAt = -Infinity;
    this._disposed = false;
    this._waterCompileGen = 0;
    this._waterCompilePending = false;
    this._waterCompileRetryTimer = null;
    this._waterCompileRetryCount = 0;
    this._waterCompileFailed = false;
    this._surfacePass = new WaterSurfacePass();
    this._planarReflectionPass = new WaterPlanarReflectionPass();
    this._baseStudioGeometry = engine.water?.geometry ?? null;
    this._cinematicGeometry = null;
    this._cinematicSegments = 0;
    this._geometryFocusAnchored = false;
    this._surfaceSubmitStarted = 0;
    this._surfaceSubmitMs = 0;
    this._surfaceSubmitAvgMs = 0;
    this._timedMeshes = /* @__PURE__ */ new Map();
    this._bindSurfaceTiming(engine.water);
    this._studioOverride = null;
    this._stylized = new StylizedWaterLayer(engine);
    this._stylizedActive = false;
    this._installStudioOverride(engine.water);
    this._realisticStudio = null;
    this._realisticInfinite = null;
    this._realisticInfiniteHeightSig = null;
    this._realisticInfiniteHeightProgram = null;
    this._legacyInfiniteFallback = null;
    this._realisticAttached = false;
    this._auxiliary = /* @__PURE__ */ new Set();
  }
  /**
   * @param {{ mesh: THREE.Object3D, material?: THREE.Material,
   *           applySettings?: (params, mode) => void }} entry
   */
  addAuxiliaryWater(entry) {
    if (!entry?.mesh && !entry?.material) return;
    this._auxiliary.add(entry);
    entry.applySettings?.(this.engine.params, this._effectiveMode);
  }
  removeAuxiliaryWater(entry) {
    if (!entry) return;
    this._auxiliary.delete(entry);
    if (entry.material) this._surfacePass.disable([entry.material]);
  }
  auxiliaryWaterMeshes() {
    return [...this._auxiliary].map((entry) => entry.mesh).filter(Boolean);
  }
  _auxiliaryWaterMaterials() {
    return [...this._auxiliary].map((entry) => entry.material).filter(Boolean);
  }
  /** Call once after engine scene + water meshes exist. */
  init() {
    this.prepareInitialMaterials(this.engine.params, this.engine.worldMode);
    this.activateInitialMaterials(this.engine.params, this.engine.worldMode);
  }
  /**
   * Create only the material needed by the current effective mode. Boot calls
   * this before compiling so a saved realistic preset never pays to compile
   * the legacy shader first merely as a temporary fallback.
   */
  prepareInitialMaterials(params = this.engine.params, worldMode = this.engine.worldMode) {
    const eng = this.engine;
    const octaves = Math.round(eng.params.octaves);
    this._effectiveMode = resolveEffectiveWaterMode(params, worldMode);
    this._usingRealistic = isRealisticWaterMode(this._effectiveMode);
    this._syncStylized(worldMode);
    if (this._usingRealistic) {
      if (worldMode === "infinite") {
        this._ensureRealisticInfinite(octaves);
        return [this._realisticInfinite];
      }
      this._ensureRealisticStudio(octaves);
      return [this._realisticStudio];
    }
    if (worldMode === "infinite") {
      this._ensureLegacyInfiniteMaterial(octaves);
      return [eng._infiniteWaterMat];
    }
    if (worldMode === "planet") return [eng.planetWaterMat].filter(Boolean);
    return [eng.waterMaterial];
  }
  /** Attach a material only after its program has reported genuinely ready. */
  activateInitialMaterials(params = this.engine.params, worldMode = this.engine.worldMode) {
    const eng = this.engine;
    const p = params ?? eng.params;
    const debug = p.waterDebugView ?? "off";
    this._waterCompilePending = false;
    this._waterCompileGen++;
    this._waterCompileRetryCount = 0;
    this._waterCompileFailed = false;
    if (this._usingRealistic) {
      this._attachRealisticMaterials(p, debug);
    } else {
      if (eng.water && eng.waterMaterial) eng.water.material = eng.waterMaterial;
      if (eng.infiniteWorld?.waterPlane && eng._infiniteWaterMat) {
        eng.infiniteWorld.waterPlane.material = eng._infiniteWaterMat;
        eng.infiniteWorld.waterMaterial = eng._infiniteWaterMat;
      }
      applyWaterMaterialSettings(eng.waterMaterial, p, "legacy", "off");
      applyWaterMaterialSettings(eng._infiniteWaterMat, p, "legacy", "off");
      applyWaterMaterialSettings(eng.planetWaterMat, p, "legacy", "off");
    }
    this._syncStudioGeometry(p, worldMode);
    this._applyVisibility(p, worldMode);
    this._applyUniforms(p);
    this._applyDebug(p);
    this._updateBoundsHelper(p);
    this.applyPerf(eng.perf);
  }
  migrateParams(params) {
    return migrateWaterParams(params);
  }
  applyPreset(presetKey) {
    return applyWaterPreset(this.engine.params, presetKey);
  }
  resetSettings() {
    return resetWaterSettings(this.engine.params);
  }
  getEffectiveMode() {
    return this._effectiveMode;
  }
  isEnabled() {
    return isWaterActive(this._effectiveMode, this.engine.params.seaLevel, this.engine.params.waterHideAtZero);
  }
  /**
   * Mode that decides the water-free scene capture. A studio override (Mini
   * diorama water) composites over that capture whatever the managed tier, so
   * Legacy / Realistic still capture while it is installed; without an
   * override this is exactly the effective mode.
   */
  _captureMode() {
    const mode = this._effectiveMode;
    const presented = this._stylizedActive || !!this._studioOverride && this.engine.worldMode === "studio";
    if (!presented) return mode;
    return isSceneRefractionMode(mode) ? mode : "volumetric";
  }
  /** Stylized mode on/off for the current world + infinite plane override. */
  _syncStylized(worldMode = this.engine.worldMode) {
    const active = this._effectiveMode === STYLIZED_WATER_MODE && worldMode !== "planet";
    if (active) {
      this._stylized.ensure(this);
      this._stylized.applySettings(this.engine.params);
      this._stylized.update(worldMode);
      this._stylized.prepare(this, worldMode);
    } else if (this._stylized.pending || this._stylized.failed) {
      this._stylized.cancelPreparation();
      this.engine.cb?.onStatus?.("Ready", false);
    }
    if (active !== this._stylizedActive) this.engine._needsRender = true;
    this._stylizedActive = active;
    this._installInfiniteOverride(this.engine.infiniteWorld?.waterPlane);
  }
  /** Material shown on the studio mesh / Infinite plane by the stylized mode. */
  _stylizedMaterial() {
    return this._stylizedActive && this._stylized.ready ? this._stylized.material : null;
  }
  get stylizedMaterial() {
    return this._stylized.material;
  }
  needsSceneRefraction() {
    return this._surfacePass.shouldCapture(
      this.engine.params,
      this._captureMode(),
      this.engine.worldMode
    );
  }
  /** Main settings sync — call from _applyUniforms and mode changes. */
  sync(params, worldMode) {
    if (worldMode !== "infinite") this._disposeLegacyInfiniteFallback();
    const prevMode = this._effectiveMode;
    const prevRealistic = this._usingRealistic;
    this._effectiveMode = resolveEffectiveWaterMode(params, worldMode);
    this._usingRealistic = isRealisticWaterMode(this._effectiveMode);
    this._syncStylized(worldMode);
    this._syncStudioGeometry(params, worldMode);
    if (prevMode !== this._effectiveMode || prevRealistic !== this._usingRealistic) {
      this._waterCompileRetryCount = 0;
      this._waterCompileFailed = false;
      if (!this._usingRealistic && prevRealistic) this._disposeRealistic();
      this._swapMaterials(params, worldMode);
      if (!this._waterCompilePending) {
        this._applyVisibility(params, worldMode);
        this._applyUniforms(params);
        this._applyDebug(params);
        this._updateBoundsHelper(params);
        this.applyPerf(this.engine.perf);
      }
      return;
    }
    this._applyVisibility(params, worldMode);
    this._applyUniforms(params);
    this._applyDebug(params);
    this._updateBoundsHelper(params);
    this.applyPerf(this.engine.perf);
  }
  applyPerf(perf) {
    const mats = /* @__PURE__ */ new Set([...this._allActiveMaterials(), ...this._auxiliaryWaterMaterials()]);
    for (const mat of mats) {
      if (!mat?.uniforms) continue;
      if (mat.uniforms.uWaterQuality) mat.uniforms.uWaterQuality.value = perf.waterQuality;
      if (mat.uniforms.uWaterDetail) mat.uniforms.uWaterDetail.value = perf.waterDetail;
      if (mat.uniforms.uWaterReflection) {
        mat.uniforms.uWaterReflection.value = perf.waterReflection;
      }
      if (mat.uniforms.uWaveComplexity) mat.uniforms.uWaveComplexity.value = perf.waterWaves;
    }
    this._syncStudioGeometry(this.engine.params, this.engine.worldMode);
    this._maybeFpsDowngrade(perf);
  }
  /** Per-frame update — FPS downgrade + bounds helper. */
  update(fps, now = performance.now()) {
    this._maybeFpsDowngrade(this.engine.perf, fps, now);
    if (this._stylizedActive) {
      this._installInfiniteOverride(this.engine.infiniteWorld?.waterPlane);
      this._stylized.update(this.engine.worldMode);
    }
  }
  /**
   * Capture the water-free scene and bind it to Volumetric/Cinematic water.
   * Allocation remains lazy; Realistic, Legacy, Off, and Planet modes only
   * execute the cheap uniform-disable path.
   */
  captureSceneRefraction(renderer, scene, camera, sceneSize, sourceTarget = null) {
    const eng = this.engine;
    const materials = [
      this._realisticStudio,
      this._realisticInfinite,
      ...this._auxiliaryWaterMaterials()
    ].filter(Boolean);
    return this._surfacePass.capture(renderer, scene, camera, {
      params: eng.params,
      mode: this._captureMode(),
      worldMode: eng.worldMode,
      sceneSize,
      hiddenObjects: [
        eng.water,
        eng.infiniteWorld?.waterPlane,
        eng.planetWater,
        this._boundsHelper,
        ...this.auxiliaryWaterMeshes()
      ],
      materials,
      sourceTarget
    });
  }
  getRefractionDiagnostics() {
    return this._surfacePass.diagnostics();
  }
  /**
   * Capture the mirrored above-water scene for Cinematic mode. Infinite World
   * never reaches this path while its automatic quality safeguard is enabled.
   */
  capturePlanarReflection(renderer, scene, camera, sceneSize, revision = null) {
    const eng = this.engine;
    const materials = [
      this._realisticStudio,
      this._realisticInfinite
    ].filter(Boolean);
    return this._planarReflectionPass.capture(renderer, scene, camera, {
      params: eng.params,
      mode: this._effectiveMode,
      worldMode: eng.worldMode,
      sceneSize,
      hiddenObjects: [
        eng.water,
        eng.infiniteWorld?.waterPlane,
        eng.planetWater,
        this._boundsHelper,
        ...this.auxiliaryWaterMeshes()
      ],
      materials,
      enabled: !this._fpsDowngraded,
      revision
    });
  }
  getPlanarReflectionDiagnostics() {
    return this._planarReflectionPass.diagnostics();
  }
  getSurfaceDiagnostics() {
    return {
      ...getWaterGeometryDiagnostics(this.engine.water?.geometry),
      displaced: !!(this._cinematicGeometry && this.engine.water?.geometry === this._cinematicGeometry && !this._fpsDowngraded),
      cameraFocused: !!this._cinematicGeometry,
      focusAnchored: this._geometryFocusAnchored,
      surfaceSubmitMs: this._surfaceSubmitMs,
      surfaceSubmitAvgMs: this._surfaceSubmitAvgMs,
      surfaceGpuMs: null,
      gpuTimingScope: "whole-frame-only"
    };
  }
  getPerformanceDiagnostics() {
    const refraction = this.getRefractionDiagnostics();
    const reflection = this.getPlanarReflectionDiagnostics();
    const surface = this.getSurfaceDiagnostics();
    return {
      surface,
      refraction,
      reflection,
      renderTargetMemoryBytes: (refraction.memoryBytes || 0) + (reflection.memoryBytes || 0),
      additionalSceneRenders: (refraction.additionalSceneRenders || 0) + (reflection.additionalSceneRenders || 0)
    };
  }
  onStackRebuilt(stackGLSL, octaves) {
    var _a;
    const eng = this.engine;
    if (this._realisticStudio) {
      rebuildRealisticWaterShaderSource(this._realisticStudio, stackGLSL);
      (_a = this._realisticStudio).defines || (_a.defines = {});
      this._realisticStudio.defines.OCTAVES = octaves;
      this._realisticStudio.needsUpdate = true;
    }
    const infiniteStack = eng._stackGLSL ?? stackGLSL;
    const infiniteOctaves = Math.round(eng.params?.octaves ?? octaves);
    if (this._realisticInfinite) {
      this._syncRealisticInfiniteHeightSource(infiniteStack, infiniteOctaves);
    }
    const legacyInfiniteMaterials = /* @__PURE__ */ new Set([
      this._legacyInfiniteFallback,
      eng._infiniteWaterMat
    ]);
    for (const material of legacyInfiniteMaterials) {
      if (!material || material === this._realisticStudio || material === this._realisticInfinite) continue;
      rebuildWaterShaderSource(material, infiniteStack);
      material.defines.OCTAVES = infiniteOctaves;
      material.needsUpdate = true;
    }
    if (eng.planetWaterMat) ;
  }
  /**
   * Build a disposable Infinite-water clone matching the currently requested
   * renderer. Engine uses it to warm the exact realistic program before the
   * live source swap; legacy water is warmed directly by Engine.
   */
  createInfiniteStackWarmMaterial(stackGLSL, octaves) {
    if (!this._usingRealistic || !this._realisticInfinite) return null;
    return createWaterMaterialForMode({
      mode: this._effectiveMode,
      sharedUniforms: this.engine.uniforms,
      environmentUniforms: this.engine.proceduralSky?.uniforms,
      octaves,
      stackGLSL,
      infinite: true
    });
  }
  /** Build a disposable Studio-water clone for an atomic terrain transition. */
  createStudioStackWarmMaterial(stackGLSL, octaves) {
    return createWaterMaterialForMode({
      mode: this._effectiveMode,
      sharedUniforms: this.engine.uniforms,
      environmentUniforms: this.engine.proceduralSky?.uniforms,
      octaves,
      stackGLSL,
      infinite: false
    });
  }
  /**
   * Render the studio water mesh with `material` instead of the material this
   * system manages (null restores it). Every internal assignment keeps
   * targeting the managed material, so leaving the override is exact.
   */
  setStudioOverride(material) {
    this._studioOverride = material || null;
    this.engine._needsRender = true;
  }
  get studioOverride() {
    return this._studioOverride;
  }
  _installStudioOverride(mesh) {
    if (!mesh || Object.getOwnPropertyDescriptor(mesh, "material")?.get) return;
    let managed = mesh.material;
    const system = this;
    Object.defineProperty(mesh, "material", {
      configurable: true,
      enumerable: true,
      get() {
        return system._studioOverride ?? system._stylizedMaterial() ?? managed;
      },
      set(value) {
        managed = value;
      }
    });
  }
  /** Same accessor for the Infinite World water plane (created per session). */
  _installInfiniteOverride(mesh) {
    if (!mesh || Object.getOwnPropertyDescriptor(mesh, "material")?.get) return;
    let managed = mesh.material;
    const system = this;
    Object.defineProperty(mesh, "material", {
      configurable: true,
      enumerable: true,
      get() {
        return system._stylizedMaterial() ?? managed;
      },
      set(value) {
        managed = value;
      }
    });
  }
  /** Materials for shader warmup / compile lists. */
  getCompileMaterials() {
    const mats = [];
    if (this._studioOverride) mats.push(this._studioOverride);
    if (this._stylizedActive) mats.push(...this._stylized.compileMaterials);
    if (this.engine.waterMaterial) mats.push(this.engine.waterMaterial);
    if (this.engine._infiniteWaterMat) mats.push(this.engine._infiniteWaterMat);
    if (this.engine.planetWaterMat) mats.push(this.engine.planetWaterMat);
    if (this._realisticStudio) mats.push(this._realisticStudio);
    if (this._realisticInfinite) mats.push(this._realisticInfinite);
    return mats;
  }
  getStudioMaterial() {
    return this._activeStudioMaterial();
  }
  getInfiniteMaterial() {
    return this._activeInfiniteMaterial();
  }
  /** Material most recently prepared for a mode, whether attached or not. */
  getRequestedMaterial(worldMode = this.engine.worldMode) {
    if (worldMode === "planet") return this.engine.planetWaterMat;
    if (this._usingRealistic) {
      return worldMode === "infinite" ? this._realisticInfinite : this._realisticStudio;
    }
    return worldMode === "infinite" ? this.engine._infiniteWaterMat : this.engine.waterMaterial;
  }
  /** Replace infinite water material reference when entering infinite mode. */
  createInfiniteMaterial() {
    const eng = this.engine;
    const oct = Math.round(eng.params.octaves);
    const mode = resolveEffectiveWaterMode(eng.params, "infinite");
    if (isRealisticWaterMode(mode)) {
      this._ensureRealisticInfinite(oct);
      return this._realisticInfinite;
    }
    return createWaterMaterialForMode({
      mode: "legacy",
      sharedUniforms: eng.uniforms,
      octaves: oct,
      stackGLSL: eng._stackGLSL,
      infinite: true
    });
  }
  /**
   * Build the requested water masks (and optional metadata) as a
   * { filename: Uint8Array } map for inclusion in the export zip. Lazily
   * creates the minimap sampler so masks work even before the minimap renders.
   */
  async exportMasks(options) {
    const eng = this.engine;
    const sampleHeight = (x, z) => {
      if (eng.heightSampler?.cpu) return eng.heightSampler.cpu.heightAt(x, z);
      return eng._getMinimapSampler().heightAt(x, z);
    };
    const size = Number(options.maskSize) || eng.boardSize || eng.params.chunkSize * eng.params.chunkCount;
    const origin = options.maskOrigin ?? { x: 0, z: 0 };
    const files = await buildWaterMaskFiles({
      sampleHeight,
      seaLevel: eng.params.seaLevel,
      size,
      origin,
      resolution: parseInt(options.maskRes ?? "512", 10),
      options: { ...options, waterMode: this._effectiveMode }
    });
    if (options.exportWaterMetadata) {
      files["water/water_metadata.json"] = new TextEncoder().encode(
        JSON.stringify(buildWaterMetadata(eng.params), null, 2)
      );
    }
    return files;
  }
  dispose() {
    this._disposed = true;
    if (this._waterCompileRetryTimer) {
      clearTimeout(this._waterCompileRetryTimer);
      this._waterCompileRetryTimer = null;
    }
    this._waterCompileGen++;
    this._waterCompilePending = false;
    this._surfacePass.dispose();
    this._planarReflectionPass.dispose();
    this._disposeCinematicGeometry();
    this._restoreSurfaceTiming();
    this._disposeRealistic();
    this._disposeLegacyInfiniteFallback();
    this._stylizedActive = false;
    this._stylized.dispose(this);
    if (this._boundsHelper) {
      this.engine.scene.remove(this._boundsHelper);
      this._boundsHelper.geometry?.dispose();
      this._boundsHelper.material?.dispose();
      this._boundsHelper = null;
    }
  }
  // ---- internal ----
  _syncFromParams() {
    this.sync(this.engine.params, this.engine.worldMode);
  }
  _swapMaterials(params, worldMode) {
    const eng = this.engine;
    const wasPending = this._waterCompilePending;
    if (this._waterCompileRetryTimer) {
      clearTimeout(this._waterCompileRetryTimer);
      this._waterCompileRetryTimer = null;
    }
    const oct = Math.round(eng.params.octaves);
    const p = params ?? eng.params;
    const debug = p.waterDebugView ?? "off";
    const wm = worldMode ?? eng.worldMode;
    if (this._usingRealistic) {
      this._ensureRealisticStudio(oct);
      if (wm === "infinite") this._ensureRealisticInfinite(oct);
      const mats = [this._realisticStudio];
      if (this._realisticInfinite) mats.push(this._realisticInfinite);
      this._waterCompileGen++;
      const gen = this._waterCompileGen;
      const materialVersions = mats.map((material) => material?.version ?? 0);
      const isCurrent = () => !this._disposed && gen === this._waterCompileGen && eng.worldMode === wm && mats.every((material, index) => (material?.version ?? 0) === materialVersions[index]);
      this._waterCompilePending = true;
      if (eng.water && eng.waterMaterial) {
        eng.water.material = eng.waterMaterial;
        applyWaterMaterialSettings(eng.waterMaterial, p, "legacy", debug);
        applyWaterDebugToMaterials([eng.waterMaterial], debug);
      }
      if (wm === "infinite") {
        this._ensureLegacyInfiniteMaterial(oct);
        if (eng.infiniteWorld?.waterPlane && eng._infiniteWaterMat) {
          eng.infiniteWorld.waterPlane.material = eng._infiniteWaterMat;
          eng.infiniteWorld.waterMaterial = eng._infiniteWaterMat;
          applyWaterMaterialSettings(eng._infiniteWaterMat, p, "legacy", debug);
          applyWaterDebugToMaterials([eng._infiniteWaterMat], debug);
        }
      }
      this._applyVisibility(p, wm);
      this._updateBoundsHelper(p);
      this._realisticAttached = false;
      const compileJob = eng.compileWaterMaterialsAsync(mats, () => {
        if (this._disposed || gen !== this._waterCompileGen) return;
        const currentParams = eng.params;
        const currentWorldMode = eng.worldMode;
        const currentMode = resolveEffectiveWaterMode(
          currentParams,
          currentWorldMode
        );
        const materialSourceIsCurrent = mats.every(
          (material, index) => (material?.version ?? 0) === materialVersions[index]
        );
        if (!materialSourceIsCurrent || currentMode !== this._effectiveMode || currentWorldMode !== wm || !isRealisticWaterMode(currentMode)) {
          this._waterCompilePending = false;
          if (!materialSourceIsCurrent && currentMode === this._effectiveMode && isRealisticWaterMode(currentMode)) {
            this._swapMaterials(currentParams, currentWorldMode);
          } else {
            this.sync(currentParams, currentWorldMode);
          }
          return;
        }
        const currentDebug = currentParams.waterDebugView ?? "off";
        this._waterCompilePending = false;
        this._waterCompileRetryCount = 0;
        this._waterCompileFailed = false;
        this._attachRealisticMaterials(currentParams, currentDebug);
        this._applyVisibility(currentParams, currentWorldMode);
        this._applyUniforms(currentParams);
        this._applyDebug(currentParams);
        this._updateBoundsHelper(currentParams);
        this.applyPerf(eng.perf);
        eng._needsRender = true;
      }, { isCurrent });
      Promise.resolve(compileJob).then((ready) => {
        if (this._disposed || gen !== this._waterCompileGen || ready !== false) return;
        if (!isCurrent()) {
          this._waterCompilePending = false;
          this._swapMaterials(eng.params, eng.worldMode);
          return;
        }
        this._waterCompilePending = false;
        this._realisticAttached = false;
        const currentParams = eng.params;
        const currentWorldMode = eng.worldMode;
        const currentDebug = currentParams.waterDebugView ?? "off";
        if (eng.water && eng.waterMaterial) {
          eng.water.material = eng.waterMaterial;
          applyWaterMaterialSettings(
            eng.waterMaterial,
            currentParams,
            "legacy",
            currentDebug
          );
        }
        if (currentWorldMode === "infinite") {
          this._ensureLegacyInfiniteMaterial(Math.round(currentParams.octaves));
          if (eng.infiniteWorld?.waterPlane && eng._infiniteWaterMat) {
            eng.infiniteWorld.waterPlane.material = eng._infiniteWaterMat;
            eng.infiniteWorld.waterMaterial = eng._infiniteWaterMat;
            applyWaterMaterialSettings(
              eng._infiniteWaterMat,
              currentParams,
              "legacy",
              currentDebug
            );
          }
        }
        this._applyVisibility(currentParams, currentWorldMode);
        this._waterCompileRetryCount++;
        if (this._waterCompileRetryCount >= 3) {
          this._waterCompileFailed = true;
          eng.cb?.onToast?.("Water could not be prepared. Legacy water remains active.");
          eng.cb?.onStatus?.("Water could not be prepared. Legacy water remains active.", false);
          eng._needsRender = true;
          return;
        }
        if (!this._waterCompileRetryTimer && isRealisticWaterMode(resolveEffectiveWaterMode(
          currentParams,
          currentWorldMode
        ))) {
          const delay = Math.min(
            15e3,
            3e3 * 2 ** Math.min(this._waterCompileRetryCount - 1, 2)
          );
          this._waterCompileRetryTimer = setTimeout(() => {
            this._waterCompileRetryTimer = null;
            if (this._disposed) return;
            this._swapMaterials(eng.params, eng.worldMode);
          }, delay);
        }
      });
      return;
    }
    this._waterCompilePending = false;
    this._waterCompileRetryCount = 0;
    this._waterCompileFailed = false;
    this._realisticAttached = false;
    this._waterCompileGen++;
    if (wasPending) eng.cb?.onStatus?.("Ready", false);
    this._ensureLegacyInfiniteMaterial(oct);
    if (eng.water && eng.waterMaterial) eng.water.material = eng.waterMaterial;
    if (eng.infiniteWorld?.waterPlane && eng._infiniteWaterMat) {
      eng.infiniteWorld.waterPlane.material = eng._infiniteWaterMat;
      eng.infiniteWorld.waterMaterial = eng._infiniteWaterMat;
    }
    applyWaterMaterialSettings(eng.waterMaterial, p, "legacy", "off");
    applyWaterMaterialSettings(eng._infiniteWaterMat, p, "legacy", "off");
    applyWaterMaterialSettings(eng.planetWaterMat, p, "legacy", "off");
  }
  _attachRealisticMaterials(p, debug) {
    const eng = this.engine;
    if (eng.water) eng.water.material = this._realisticStudio;
    if (eng.infiniteWorld?.waterPlane && this._realisticInfinite) {
      eng.infiniteWorld.waterPlane.material = this._realisticInfinite;
      eng.infiniteWorld.waterMaterial = this._realisticInfinite;
    }
    eng._infiniteWaterMat = this._realisticInfinite ?? eng._infiniteWaterMat;
    this._disposeLegacyInfiniteFallback();
    this._realisticAttached = true;
    applyWaterMaterialSettings(this._realisticStudio, p, this._effectiveMode, debug);
    if (this._realisticInfinite) {
      applyWaterMaterialSettings(this._realisticInfinite, p, this._effectiveMode, debug);
    }
  }
  /** Recreate or reattach the owned legacy Infinite transition fallback. */
  _ensureLegacyInfiniteMaterial(octaves) {
    const eng = this.engine;
    const current = eng._infiniteWaterMat;
    if (current && !this.ownsMaterial(current)) return current;
    if (this._legacyInfiniteFallback) {
      eng._infiniteWaterMat = this._legacyInfiniteFallback;
      return this._legacyInfiniteFallback;
    }
    this._legacyInfiniteFallback = createWaterMaterialForMode({
      mode: "legacy",
      sharedUniforms: eng.uniforms,
      octaves,
      stackGLSL: eng._stackGLSL,
      infinite: true
    });
    eng._infiniteWaterMat = this._legacyInfiniteFallback;
    return this._legacyInfiniteFallback;
  }
  _disposeLegacyInfiniteFallback() {
    const fallback = this._legacyInfiniteFallback;
    if (!fallback) return;
    const eng = this.engine;
    if (eng.infiniteWorld?.waterPlane?.material === fallback) {
      eng.infiniteWorld.waterPlane.material = null;
    }
    if (eng.infiniteWorld?.waterMaterial === fallback) {
      eng.infiniteWorld.waterMaterial = null;
    }
    if (eng._infiniteWaterMat === fallback) eng._infiniteWaterMat = null;
    fallback.dispose();
    this._legacyInfiniteFallback = null;
  }
  _ensureRealisticStudio(octaves) {
    if (this._realisticStudio) return;
    const eng = this.engine;
    this._realisticStudio = createWaterMaterialForMode({
      mode: this._effectiveMode,
      sharedUniforms: eng.uniforms,
      environmentUniforms: eng.proceduralSky?.uniforms,
      octaves,
      stackGLSL: eng._stackGLSL,
      infinite: false
    });
  }
  _ensureRealisticInfinite(octaves) {
    const eng = this.engine;
    if (this._realisticInfinite) {
      this._syncRealisticInfiniteHeightSource(eng._stackGLSL, octaves);
      return;
    }
    this._realisticInfinite = createWaterMaterialForMode({
      mode: this._effectiveMode,
      sharedUniforms: eng.uniforms,
      environmentUniforms: eng.proceduralSky?.uniforms,
      octaves,
      stackGLSL: eng._stackGLSL,
      infinite: true
    });
    this._realisticInfiniteHeightSig = eng._stackGLSL?.heightSig || eng._stackGLSL?.sig || null;
    this._realisticInfiniteHeightProgram = eng._stackGLSL ?? null;
  }
  _syncRealisticInfiniteHeightSource(stackGLSL, octaves) {
    const material = this._realisticInfinite;
    if (!material) return false;
    const sourceSig = stackGLSL?.heightSig || stackGLSL?.sig || null;
    const sourceMatches = sourceSig != null ? this._realisticInfiniteHeightSig === sourceSig : this._realisticInfiniteHeightProgram === stackGLSL;
    if (sourceMatches && material.defines?.OCTAVES === octaves) return false;
    rebuildRealisticWaterShaderSource(material, stackGLSL);
    material.defines || (material.defines = {});
    material.defines.OCTAVES = octaves;
    material.needsUpdate = true;
    this._realisticInfiniteHeightSig = sourceSig;
    this._realisticInfiniteHeightProgram = stackGLSL ?? null;
    return true;
  }
  _disposeRealistic() {
    const eng = this.engine;
    if (eng.water?.material === this._realisticStudio && eng.waterMaterial) {
      eng.water.material = eng.waterMaterial;
    }
    if (eng.infiniteWorld?.waterPlane?.material === this._realisticInfinite) {
      eng.infiniteWorld.waterPlane.material = null;
      eng.infiniteWorld.waterMaterial = null;
    }
    if (eng._infiniteWaterMat === this._realisticInfinite) {
      eng._infiniteWaterMat = null;
    }
    for (const mat of [this._realisticStudio, this._realisticInfinite]) {
      mat?.dispose();
    }
    this._realisticStudio = null;
    this._realisticInfinite = null;
    this._realisticInfiniteHeightSig = null;
    this._realisticInfiniteHeightProgram = null;
    this._realisticAttached = false;
  }
  _activeStudioMaterial() {
    return this._usingRealistic && this._realisticAttached ? this._realisticStudio : this.engine.waterMaterial;
  }
  _activeInfiniteMaterial() {
    return this._usingRealistic && this._realisticAttached ? this._realisticInfinite : this.engine._infiniteWaterMat;
  }
  _allActiveMaterials() {
    const mats = [];
    const studio = this._activeStudioMaterial();
    const inf = this._activeInfiniteMaterial();
    if (studio) mats.push(studio);
    if (inf && inf !== studio) mats.push(inf);
    if (this.engine.planetWaterMat) mats.push(this.engine.planetWaterMat);
    return mats;
  }
  _applyVisibility(params, worldMode) {
    const eng = this.engine;
    const active = isWaterActive(this._effectiveMode, params.seaLevel, params.waterHideAtZero) && !eng._waterDeferred;
    const sea = params.seaLevel;
    if (eng.water) {
      eng.water.position.y = sea;
      eng.water.visible = active && worldMode === "studio";
    }
    if (eng.infiniteWorld?.waterPlane) {
      this._bindSurfaceTiming(eng.infiniteWorld.waterPlane);
      eng.infiniteWorld.waterPlane.position.y = sea;
      eng.infiniteWorld.waterPlane.visible = active;
      eng.infiniteWorld.updateSettings?.({ seaLevel: sea });
      eng.infiniteWorld.waterPlane.visible = active;
    }
    if (eng.planetWater) {
      eng.planetWater.visible = active && worldMode === "planet";
      eng._updatePlanetWater?.();
    }
  }
  _applyUniforms(params) {
    const debug = params.waterDebugView ?? "off";
    for (const mat of this._allActiveMaterials()) {
      applyWaterMaterialSettings(mat, params, this._effectiveMode, debug);
    }
    if (!isSceneRefractionMode(this._captureMode())) {
      this._surfacePass.deactivate([
        this._realisticStudio,
        this._realisticInfinite,
        ...this._auxiliaryWaterMaterials()
      ].filter(Boolean));
    }
    for (const entry of this._auxiliary) entry.applySettings?.(params, this._effectiveMode);
    if (!isPlanarReflectionMode(this._effectiveMode)) {
      this._planarReflectionPass.deactivate([
        this._realisticStudio,
        this._realisticInfinite
      ].filter(Boolean));
    }
    this._applyGeometryUniforms();
  }
  ownsMaterial(mat) {
    return mat === this._realisticStudio || mat === this._realisticInfinite || mat === this._legacyInfiniteFallback;
  }
  getTransitionState() {
    if (this._stylizedActive) {
      return {
        requestedMode: this._effectiveMode,
        renderedMode: this._stylized.ready ? this._effectiveMode : "legacy",
        pending: this._stylized.pending,
        failed: this._stylized.failed
      };
    }
    return {
      requestedMode: this._effectiveMode,
      renderedMode: this._usingRealistic && !this._realisticAttached ? "legacy" : this._effectiveMode,
      pending: this._waterCompilePending,
      failed: this._waterCompileFailed
    };
  }
  isMaterialTransitionPending() {
    return this._stylizedActive ? this._stylized.pending : this._waterCompilePending;
  }
  isRequestedMaterialReady() {
    if (this._stylizedActive) return this._stylized.ready || this._stylized.failed;
    return !this._usingRealistic || this._realisticAttached || this._waterCompileFailed;
  }
  _applyDebug(params) {
    applyWaterDebugToMaterials(this._allActiveMaterials(), params.waterDebugView ?? "off");
  }
  _updateBoundsHelper(params) {
    const eng = this.engine;
    const show = !!params.waterShowMeshBounds && this.isEnabled();
    if (!show) {
      if (this._boundsHelper) this._boundsHelper.visible = false;
      return;
    }
    if (!this._boundsHelper && eng.water) {
      this._boundsHelper = new THREE.BoxHelper(eng.water, 4500223);
      this._boundsHelper.renderOrder = 99;
      eng.scene.add(this._boundsHelper);
    }
    if (this._boundsHelper) {
      this._boundsHelper.visible = true;
      const target = eng.worldMode === "infinite" ? eng.infiniteWorld?.waterPlane : eng.worldMode === "planet" ? eng.planetWater : eng.water;
      if (target) this._boundsHelper.setFromObject(target);
    }
  }
  _maybeFpsDowngrade(perf, fps = this.engine._fps, now = performance.now()) {
    const threshold = this.engine.params.waterDisableExpensiveBelowFps ?? 42;
    const restoreThreshold = Math.max(
      threshold + 8,
      this.engine.params.waterRestoreExpensiveAboveFps ?? threshold + 12
    );
    const downgradeDelay = Math.max(0, this.engine.params.waterDowngradeDelayMs ?? 2500);
    const restoreDelay = Math.max(0, this.engine.params.waterRestoreDelayMs ?? 5e3);
    const cooldown = Math.max(0, this.engine.params.waterQualityCooldownMs ?? 8e3);
    const safeguardEnabled = !!this.engine.params.waterLegacyOnLowFps && isRealisticWaterMode(this._effectiveMode);
    if (!safeguardEnabled || fps <= 0) {
      this._fpsBelowSince = 0;
      this._fpsAboveSince = 0;
      if (this._fpsDowngraded && !safeguardEnabled) this._restoreFpsQuality(now);
      return;
    }
    if (fps < threshold) {
      if (!this._fpsBelowSince) this._fpsBelowSince = now;
      this._fpsAboveSince = 0;
    } else if (fps > restoreThreshold) {
      if (!this._fpsAboveSince) this._fpsAboveSince = now;
      this._fpsBelowSince = 0;
    } else {
      this._fpsBelowSince = 0;
      this._fpsAboveSince = 0;
    }
    const cooldownElapsed = now - this._lastFpsTierChangeAt >= cooldown;
    const shouldDowngrade = !this._fpsDowngraded && this._fpsBelowSince > 0 && now - this._fpsBelowSince >= downgradeDelay && cooldownElapsed;
    const shouldRestore = this._fpsDowngraded && this._fpsAboveSince > 0 && now - this._fpsAboveSince >= restoreDelay && cooldownElapsed;
    if (shouldDowngrade) {
      this._fpsDowngraded = true;
      this._lastFpsTierChangeAt = now;
      this._fpsBelowSince = 0;
      this._syncStudioGeometry(this.engine.params, this.engine.worldMode);
      this._planarReflectionPass.deactivate(
        [this._realisticStudio, this._realisticInfinite].filter(Boolean)
      );
      for (const mat of this._allActiveMaterials()) {
        if (mat.uniforms.uWaterTier) mat.uniforms.uWaterTier.value = 1;
        if (mat.uniforms.uCausticsQual) mat.uniforms.uCausticsQual.value *= 0.25;
        if (mat.uniforms.uRefractionQual) mat.uniforms.uRefractionQual.value *= 0.25;
      }
    } else if (shouldRestore) this._restoreFpsQuality(now);
  }
  _restoreFpsQuality(now = performance.now()) {
    this._fpsDowngraded = false;
    this._lastFpsTierChangeAt = now;
    this._fpsBelowSince = 0;
    this._fpsAboveSince = 0;
    this._syncStudioGeometry(this.engine.params, this.engine.worldMode);
    this._applyUniforms(this.engine.params);
  }
  _syncStudioGeometry(params, worldMode) {
    const water = this.engine.water;
    if (!water || !this._baseStudioGeometry) return;
    const useCinematic = shouldUseCinematicWaterGeometry(
      this._effectiveMode,
      worldMode,
      this._fpsDowngraded
    );
    if (!useCinematic) {
      this._disposeCinematicGeometry();
      this._applyGeometryUniforms();
      return;
    }
    const segments = resolveCinematicWaterSegments(
      this.engine.perf?.waterQuality ?? 2
    );
    if (!this._cinematicGeometry || this._cinematicSegments !== segments) {
      const previous = this._cinematicGeometry;
      this._cinematicGeometry = createCinematicWaterGeometry(segments);
      this._cinematicSegments = segments;
      this._geometryFocusAnchored = false;
      water.geometry = this._cinematicGeometry;
      previous?.dispose();
    } else if (water.geometry !== this._cinematicGeometry) {
      water.geometry = this._cinematicGeometry;
    }
    if (!this._geometryFocusAnchored) {
      this._updateGeometryFocus(this.engine.camera);
    }
    this._applyGeometryUniforms();
  }
  _disposeCinematicGeometry() {
    const water = this.engine.water;
    if (water && water.geometry === this._cinematicGeometry) {
      water.geometry = this._baseStudioGeometry;
    }
    this._cinematicGeometry?.dispose();
    this._cinematicGeometry = null;
    this._cinematicSegments = 0;
    this._geometryFocusAnchored = false;
  }
  _applyGeometryUniforms() {
    const enabled = this._cinematicGeometry && this.engine.water?.geometry === this._cinematicGeometry && this.engine.worldMode === "studio" && this._effectiveMode === "cinematic" && !this._fpsDowngraded;
    for (const material of [
      this._realisticStudio,
      this._realisticInfinite
    ]) {
      if (material?.uniforms?.uGeometryDisplacementEnabled) {
        material.uniforms.uGeometryDisplacementEnabled.value = material === this._realisticStudio && enabled ? 1 : 0;
      }
    }
  }
  _updateGeometryFocus(camera) {
    const water = this.engine.water;
    const uniform = this._realisticStudio?.uniforms?.uGeometryFocus;
    if (!water || !camera || !uniform || !this._cinematicGeometry) return;
    const sx = Math.max(Math.abs(water.scale.x), 1);
    const sz = Math.max(Math.abs(water.scale.z), 1);
    uniform.value.set(
      THREE.MathUtils.clamp((camera.position.x - water.position.x) / sx, -0.42, 0.42),
      THREE.MathUtils.clamp((camera.position.z - water.position.z) / sz, -0.42, 0.42)
    );
    this._geometryFocusAnchored = true;
  }
  _bindSurfaceTiming(mesh) {
    if (!mesh || this._timedMeshes.has(mesh)) return;
    const originalBefore = mesh.onBeforeRender;
    const originalAfter = mesh.onAfterRender;
    mesh.onBeforeRender = (...args) => {
      originalBefore?.apply(mesh, args);
      if (this.engine.params?.waterShowPerfCost) {
        this._surfaceSubmitStarted = globalThis.performance?.now?.() ?? Date.now();
      }
    };
    mesh.onAfterRender = (...args) => {
      originalAfter?.apply(mesh, args);
      if (!this._surfaceSubmitStarted) return;
      const ended = globalThis.performance?.now?.() ?? Date.now();
      this._surfaceSubmitMs = Math.max(0, ended - this._surfaceSubmitStarted);
      this._surfaceSubmitAvgMs = this._surfaceSubmitAvgMs ? THREE.MathUtils.lerp(
        this._surfaceSubmitAvgMs,
        this._surfaceSubmitMs,
        0.15
      ) : this._surfaceSubmitMs;
      this._surfaceSubmitStarted = 0;
    };
    this._timedMeshes.set(mesh, { originalBefore, originalAfter });
  }
  _restoreSurfaceTiming() {
    for (const [mesh, callbacks] of this._timedMeshes) {
      mesh.onBeforeRender = callbacks.originalBefore;
      mesh.onAfterRender = callbacks.originalAfter;
    }
    this._timedMeshes.clear();
  }
}
class UnderwaterController {
  constructor() {
    this.enabled = true;
    this.blendBand = 0.8;
    this.transitionSpeed = 1;
    this.isUnderwater = false;
    this.underwaterDepth = 0;
    this.waterSurfaceDistance = 0;
    this.underwaterBlend = 0;
    this.waterMode = "off";
    this.quality = "off";
    this.requestedQuality = "auto";
    this.fellBackToLite = false;
    this.causticsEnabled = false;
    this.particlesEnabled = false;
    this.lightShaftsEnabled = false;
    this.depthTextureAvailable = true;
  }
  /** Effects only run while we are at/below the surface and not Off. */
  get active() {
    return this.underwaterBlend > 2e-3 && this.quality !== "off";
  }
  get highActive() {
    return this.active && this.quality === "high";
  }
  /**
   * Advance the underwater state. Call once per frame, before render.
   *
   * @param {number} dt   frame delta seconds
   * @param {Object} ctx
   *   worldMode            'studio' | 'infinite' | 'planet'
   *   cameraPos            THREE.Vector3 (world)
   *   seaLevel             current sea level
   *   waterActive          whether water is on at all
   *   waterMode            effective water renderer mode
   *   quality              resolved underwater quality ('off'|'lite'|'high')
   *   requestedQuality     raw setting ('off'|'lite'|'high'|'auto')
   *   fellBack             High requested but Lite forced
   *   planetRadius         planet radius (planet mode only)
   *   blendBand            transition band width (world units)
   *   transitionSpeed      transition speed multiplier
   *   causticsEnabled / particlesEnabled / lightShaftsEnabled
   *   volume               optional bounded water volume (Mini Terrain):
   *                        { minX, maxX, minZ, maxZ, floorY }. When present the
   *                        camera is submerged only INSIDE the footprint and
   *                        above its floor — a camera outside looking at the
   *                        cut faces is never treated as underwater.
   */
  update(dt, ctx) {
    const {
      worldMode,
      cameraPos,
      seaLevel,
      waterActive,
      waterMode = "off",
      quality = "off",
      requestedQuality = "auto",
      fellBack = false,
      planetRadius = 0,
      blendBand,
      transitionSpeed,
      causticsEnabled = false,
      particlesEnabled = false,
      lightShaftsEnabled = false,
      volume = null
    } = ctx;
    if (blendBand != null) this.blendBand = Math.max(0.2, blendBand);
    if (transitionSpeed != null) this.transitionSpeed = Math.max(0.1, transitionSpeed);
    this.waterMode = waterMode;
    this.quality = quality;
    this.requestedQuality = requestedQuality;
    this.fellBack = fellBack;
    this.fellBackToLite = fellBack;
    this.causticsEnabled = causticsEnabled;
    this.particlesEnabled = particlesEnabled;
    this.lightShaftsEnabled = lightShaftsEnabled;
    let submerge = -1e9;
    if (this.enabled && waterActive && cameraPos) {
      if (worldMode === "planet") {
        const oceanRadius = (planetRadius || 0) + (seaLevel || 0);
        const camRadius = Math.hypot(cameraPos.x, cameraPos.y, cameraPos.z);
        submerge = oceanRadius - camRadius;
      } else if (Number.isFinite(seaLevel)) {
        submerge = seaLevel - cameraPos.y;
        if (volume && submerge > -1e8) {
          let inside = Math.min(
            cameraPos.x - volume.minX,
            volume.maxX - cameraPos.x,
            cameraPos.z - volume.minZ,
            volume.maxZ - cameraPos.z,
            cameraPos.y - (volume.floorY ?? -Infinity)
          );
          if (volume.hexagon) {
            const x = Math.abs(cameraPos.x - (volume.minX + volume.maxX) * 0.5);
            const z = Math.abs(cameraPos.z - (volume.minZ + volume.maxZ) * 0.5);
            const a = (volume.maxX - volume.minX) * Math.sqrt(3) / 4;
            inside = Math.min(inside, a - Math.max(x, x * 0.5 + z * Math.sqrt(3) / 2));
          } else if (volume.bevel > 0) {
            const cx = (volume.minX + volume.maxX) * 0.5;
            const cz = (volume.minZ + volume.maxZ) * 0.5;
            const span = (volume.maxX - volume.minX + volume.maxZ - volume.minZ) * 0.5;
            const cornerX = Math.max(Math.abs(cameraPos.x - cx) - (volume.maxX - volume.minX) * 0.5 + volume.bevel, 0);
            const cornerZ = Math.max(Math.abs(cameraPos.z - cz) - (volume.maxZ - volume.minZ) * 0.5 + volume.bevel, 0);
            const cornerDistance = volume.rounded ? volume.bevel - Math.hypot(cornerX, cornerZ) : (span - volume.bevel - Math.abs(cameraPos.x - cx) - Math.abs(cameraPos.z - cz)) * Math.SQRT1_2;
            inside = Math.min(inside, cornerDistance);
          }
          submerge = Math.min(submerge, inside);
        }
      }
    }
    this.underwaterDepth = Math.max(submerge, 0);
    this.waterSurfaceDistance = Math.abs(submerge);
    let target = 0;
    if (this.quality !== "off" && submerge > -1e8) {
      const band = this.blendBand;
      target = clamp((submerge + band * 0.5) / band, 0, 1);
    }
    const k = 1 - Math.exp(-dt * 9 * this.transitionSpeed);
    this.underwaterBlend += (target - this.underwaterBlend) * k;
    if (this.underwaterBlend < 2e-3 && target === 0) this.underwaterBlend = 0;
    this.isUnderwater = submerge > 0;
    return this;
  }
  /** Read-only snapshot for the performance overlay. */
  snapshot() {
    return {
      active: this.active,
      isUnderwater: this.isUnderwater,
      mode: this.quality,
      requestedMode: this.requestedQuality,
      fellBackToLite: this.fellBackToLite,
      blend: this.underwaterBlend,
      depth: this.underwaterDepth,
      surfaceDistance: this.waterSurfaceDistance,
      waterMode: this.waterMode,
      causticsEnabled: this.causticsEnabled && this.quality !== "off",
      particlesEnabled: this.particlesEnabled && this.quality === "high",
      lightShaftsEnabled: this.lightShaftsEnabled && this.quality === "high",
      depthTextureAvailable: this.depthTextureAvailable
    };
  }
}
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
const VERTEX = (
  /* glsl */
  `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
const FRAGMENT = (
  /* glsl */
  `
precision highp float;

#include <packing>

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float uStrength;       // 0 = dry, 1 = fully submerged
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform vec3  uWaterShallow;   // palette shallow water color (tinted)
uniform vec3  uWaterDeep;      // palette deep water color (tinted)
uniform float uSubmergeDepth;  // how far below the surface the camera is
uniform float uVisibility;     // underwater visibility distance (world units)
uniform float uIntensity;      // user master intensity
uniform float uDistortion;     // user distortion strength
uniform float uHighMode;       // 0 = Lite, 1 = High
uniform float uCausticStr;     // screen-space caustic shimmer strength
uniform float uParticles;      // suspended particle density (High only)
uniform float uLightShafts;    // sun light-shaft strength (High only)
uniform vec2  uSunScreen;      // sun position in screen UV
uniform float uSunVisible;     // 1 if the sun is in front of the camera
uniform float uAspect;         // viewport aspect (w/h)
uniform float uDepthValid;     // 1 if the depth texture is usable

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// value noise (cheap, self-contained — the post pass has no NOISE include)
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// animated caustic cells (two layers, different scale/speed → not a static tile)
float caustic(vec2 p, float t) {
  float a = vn(p + vec2(t * 0.7, t * 0.5));
  float b = vn(p * 1.7 - vec2(t * 0.45, t * 0.62));
  float c = 1.0 - clamp((abs(a - 0.5) + abs(b - 0.5)) * 2.3, 0.0, 1.0);
  return pow(c, 2.5);
}

float viewDistance(vec2 uv) {
  if (uDepthValid < 0.5) return uFar * 0.5;
  float fragZ = texture2D(tDepth, uv).x;
  float viewZ = perspectiveDepthToViewZ(fragZ, uNear, uFar);
  return min(-viewZ, uFar);
}

void main() {
  float s = uStrength * uIntensity;
  bool high = uHighMode > 0.5;

  // screen-space distortion (scaled by user setting; gentler in Lite)
  vec2 uv = vUv;
  float wob = s * 0.0035 * (0.4 + uDistortion);
  if (high) {
    // higher-frequency, sun-modulated wobble for the realistic renderer
    uv.x += (sin(vUv.y * 30.0 + uTime * 1.9) + sin(vUv.y * 11.0 - uTime * 1.1)) * wob * 0.6;
    uv.y += (cos(vUv.x * 26.0 - uTime * 1.4) + cos(vUv.x * 9.0 + uTime * 0.8)) * wob * 0.55;
  } else {
    uv.x += sin(vUv.y * 28.0 + uTime * 1.7) * wob;
    uv.y += cos(vUv.x * 23.0 - uTime * 1.3) * wob * 0.7;
  }
  uv = clamp(uv, vec2(0.001), vec2(0.999));

  vec3 col = texture2D(tDiffuse, uv).rgb;

  float dist = viewDistance(uv);
  float murk = clamp(uSubmergeDepth / 45.0, 0.0, 1.0);
  vec3 waterCol = mix(uWaterShallow, uWaterDeep, 0.35 + 0.65 * murk);
  // Palette water colors can be highly saturated because the surface also
  // contains reflection and transmission. Underwater fog fills the whole
  // screen, so retain less chroma here and bias away from an electric-blue
  // result while preserving custom/alien palette identity.
  float waterLuma = dot(waterCol, vec3(0.299, 0.587, 0.114));
  waterCol = mix(
    vec3(waterLuma),
    waterCol,
    high ? 0.52 : 0.66
  );
  waterCol.g *= 1.03;
  waterCol.b *= high ? 0.78 : 0.86;
  waterCol = clamp(waterCol, vec3(0.0), vec3(1.0));

  // depth-aware fog (denser deeper). High mode shifts color with depth more
  // aggressively (physically-inspired absorption: red goes first).
  float densBase = high ? (1.4 + murk * 1.8) : (1.6 + murk * 1.4);
  float density = densBase / max(uVisibility, 10.0);
  float fogF = clamp(1.0 - exp(-density * density * dist * dist), 0.0, 1.0);

  vec3 uw = col * (0.85 - 0.25 * murk);
  uw = mix(
    uw,
    uw * (vec3(0.65) + waterCol * 1.25),
    high ? 0.30 : 0.26
  );

  if (high) {
    // Wavelength-dependent absorption, kept moderate so physical warm-channel
    // loss does not turn the entire view into saturated blue.
    vec3 absorb = vec3(0.32, 0.17, 0.10) * (0.6 + 0.9 * murk);
    uw *= exp(-absorb * dist / max(uVisibility, 10.0));
  }

  // desaturation + reduced contrast (soft underwater light)
  float luma = dot(uw, vec3(0.299, 0.587, 0.114));
  uw = mix(uw, vec3(luma), high ? 0.12 : 0.18);
  uw = mix(vec3(0.5 * (uWaterShallow + uWaterDeep) * 0.4 + 0.18), uw, 0.88);

  // NOTE: caustics are projected on the actual sea floor in the terrain shader
  // (world-space, lighting-driven) — NOT faked as a screen overlay here, which
  // read as noise stuck to the lens. The post pass only does water optics.

  // ---- sun light shafts (High only) ----
  if (high && uLightShafts > 0.001 && uSunVisible > 0.5) {
    vec2 d = vUv - uSunScreen;
    d.x *= uAspect;
    float shaft = 0.0;
    float ang = atan(d.y, d.x);
    float r = length(d);
    // streaky radial glow that breaks up with animated noise
    float streak = vn(vec2(ang * 5.0, r * 6.0 - uTime * 0.6));
    shaft = (1.0 - smoothstep(0.0, 1.1, r)) * (0.4 + 0.6 * streak);
    shaft *= smoothstep(0.0, 0.25, vUv.y);   // fade toward the seabed
    uw += vec3(1.0, 0.97, 0.85) * shaft * uLightShafts * 0.5;
  }

  // ---- suspended particles (High only, opt-in, kept sparse + subtle) ----
  if (high && uParticles > 0.001) {
    vec2 pp = vec2(vUv.x * uAspect, vUv.y) * 70.0;
    pp.y += uTime * 0.4;                 // slow upward drift
    pp += vec2(sin(uTime * 0.3 + vUv.y * 10.0) * 0.5, 0.0);
    float cell = hash21(floor(pp));
    float spec = smoothstep(0.993, 1.0, cell);   // far fewer specks
    uw += vec3(0.8, 0.9, 1.0) * spec * uParticles * 0.35;
  }

  // ---- brighter surface when looking up (suggest the surface from below) ----
  if (high) {
    float upLook = smoothstep(0.55, 1.0, vUv.y);
    float shimmer = vn(vec2(vUv.x * 10.0 + uTime * 0.7, uTime * 0.4));
    uw += waterCol * upLook * (0.05 + 0.05 * shimmer) * (1.0 - murk * 0.6);
  }

  // fog last so the horizon fully closes into the water color
  uw = mix(uw, waterCol, fogF);

  // vignette
  float vig = 1.0 - smoothstep(0.45, 1.25, length(vUv - 0.5) * 1.6);
  uw *= mix(high ? 0.72 : 0.78, 1.0, vig);

  gl_FragColor = vec4(mix(col, uw, s), 1.0);
}
`
);
class UnderwaterEffect {
  constructor() {
    this.enabled = true;
    this.intensity = 1;
    this.visibility = 140;
    this.blendBand = 0.8;
    this.strength = 0;
    this.highMode = false;
    this._depthSupported = true;
    this._rt = null;
    this._quadScene = new THREE.Scene();
    this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uStrength: { value: 0 },
        uTime: { value: 0 },
        uNear: { value: 0.5 },
        uFar: { value: 8e4 },
        uWaterShallow: { value: new THREE.Vector3(0.1, 0.3, 0.4) },
        uWaterDeep: { value: new THREE.Vector3(0.02, 0.08, 0.15) },
        uSubmergeDepth: { value: 0 },
        uVisibility: { value: 140 },
        uIntensity: { value: 1 },
        uDistortion: { value: 0.5 },
        uHighMode: { value: 0 },
        uCausticStr: { value: 0.4 },
        uParticles: { value: 0 },
        uLightShafts: { value: 0 },
        uSunScreen: { value: new THREE.Vector2(0.5, 0.8) },
        uSunVisible: { value: 0 },
        uAspect: { value: 1.7 },
        uDepthValid: { value: 1 }
      },
      depthTest: false,
      depthWrite: false
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([
      -1,
      -1,
      0,
      3,
      -1,
      0,
      -1,
      3,
      0
    ]), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([
      0,
      0,
      2,
      0,
      0,
      2
    ]), 2));
    this._quadScene.add(new THREE.Mesh(geo, this._material));
  }
  get active() {
    return this.strength > 2e-3;
  }
  get sceneDepthTexture() {
    return this.active ? this._rt?.depthTexture || null : null;
  }
  /**
   * Sync the pass from the centralized controller + live palette. Call once per
   * frame before render(). Detection/smoothing live in the controller — this
   * just mirrors its resolved state into the shader uniforms.
   *
   * @param {UnderwaterController} controller
   * @param {number} time            shared shader time
   * @param {Object} sharedUniforms  live terrain/water uniforms (palette)
   * @param {Object} [opts]          { distortion, caustics, particles,
   *                                   lightShafts, sunScreen{x,y}, sunVisible }
   */
  update(controller, time, sharedUniforms, opts = {}) {
    this.strength = controller.active ? Math.min(controller.underwaterBlend, 1) : 0;
    this.highMode = controller.quality === "high";
    if (!this.active) return;
    const u = this._material.uniforms;
    u.uStrength.value = this.strength;
    u.uTime.value = time;
    u.uSubmergeDepth.value = controller.underwaterDepth;
    u.uVisibility.value = this.visibility;
    u.uIntensity.value = this.intensity;
    u.uHighMode.value = this.highMode ? 1 : 0;
    u.uDistortion.value = opts.distortion ?? 0.5;
    u.uCausticStr.value = controller.causticsEnabled ? opts.caustics ?? 0.4 : 0;
    u.uParticles.value = this.highMode && controller.particlesEnabled ? opts.particles ?? 0.5 : 0;
    u.uLightShafts.value = this.highMode && controller.lightShaftsEnabled ? opts.lightShafts ?? 0.5 : 0;
    if (opts.sunScreen) u.uSunScreen.value.set(opts.sunScreen.x, opts.sunScreen.y);
    u.uSunVisible.value = opts.sunVisible ? 1 : 0;
    const tint = sharedUniforms.uPaletteTint.value;
    const sh = sharedUniforms.uColShallow.value;
    const dp = sharedUniforms.uColDeep.value;
    u.uWaterShallow.value.set(sh.x * tint.x, sh.y * tint.y, sh.z * tint.z);
    u.uWaterDeep.value.set(dp.x * tint.x, dp.y * tint.y, dp.z * tint.z);
  }
  /**
   * Render the scene — directly when dry, through the underwater pass when
   * submerged. Drop-in replacement for renderer.render(scene, camera).
   * outputTarget lets Tile-mode visual postprocessing chain after underwater.
   */
  render(renderer, scene, camera, outputTarget = null) {
    if (!this.active) {
      renderer.setRenderTarget(outputTarget);
      renderer.render(scene, camera);
      if (outputTarget) renderer.setRenderTarget(null);
      return;
    }
    const size = outputTarget ? new THREE.Vector2(outputTarget.width, outputTarget.height) : renderer.getDrawingBufferSize(new THREE.Vector2());
    this._ensureTarget(renderer, size.x, size.y);
    const u = this._material.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uAspect.value = size.x / Math.max(size.y, 1);
    u.uDepthValid.value = this._depthSupported ? 1 : 0;
    renderer.setRenderTarget(this._rt);
    renderer.render(scene, camera);
    u.tDiffuse.value = this._rt.texture;
    u.tDepth.value = this._rt.depthTexture;
    renderer.setRenderTarget(outputTarget);
    renderer.render(this._quadScene, this._quadCam);
    if (outputTarget) renderer.setRenderTarget(null);
  }
  /**
   * Composite an already-rendered scene target. This is the render-graph path:
   * the shared scene color/depth is reused instead of rendering the world a
   * second time solely for the underwater effect.
   */
  compositeFromTarget(renderer, camera, sourceTarget) {
    if (!this.active || !sourceTarget?.texture) return sourceTarget;
    const size = new THREE.Vector2(sourceTarget.width, sourceTarget.height);
    this._ensureTarget(renderer, size.x, size.y);
    const u = this._material.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uAspect.value = size.x / Math.max(size.y, 1);
    u.uDepthValid.value = sourceTarget.depthTexture ? 1 : 0;
    u.tDiffuse.value = sourceTarget.texture;
    u.tDepth.value = sourceTarget.depthTexture;
    renderer.setRenderTarget(this._rt);
    renderer.render(this._quadScene, this._quadCam);
    renderer.setRenderTarget(null);
    return this._rt;
  }
  _ensureTarget(renderer, width, height) {
    const size = width && height ? new THREE.Vector2(width, height) : renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, Math.round(size.x));
    const h = Math.max(1, Math.round(size.y));
    if (this._rt && this._rt.width === w && this._rt.height === h) return;
    if (this._rt) this._rt.dispose();
    let depthTexture = null;
    try {
      depthTexture = new THREE.DepthTexture(w, h);
      depthTexture.type = THREE.UnsignedIntType;
      depthTexture.format = THREE.DepthFormat;
      this._depthSupported = true;
    } catch (e) {
      depthTexture = null;
      this._depthSupported = false;
      console.warn("Underwater: depth texture unavailable, using simplified fog", e);
    }
    this._rt = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: depthTexture || void 0,
      depthBuffer: true,
      stencilBuffer: false
    });
  }
  dispose() {
    if (this._rt) {
      this._rt.dispose();
      this._rt = null;
    }
    this._material.dispose();
    this._quadScene.children.forEach((m) => m.geometry?.dispose());
  }
}
class TerrainWater {
  constructor({ terrain, renderer, world, mode = "legacy", parameters = {}, quality = {} } = {}) {
    validateParameters(parameters, WATER_DEFAULT_PARAMS, { seaLevel: 0, waterAnim: true });
    const resolvedQuality = effectQuality(quality, WATER_QUALITY_DEFAULTS);
    const host = resolveEffectHost({ terrain, renderer, world });
    terrain = host.terrain;
    this.terrain = terrain;
    this._ownsHost = host.ownsHost;
    this.object = new THREE.Group();
    this.object.name = "water";
    terrain.object.add(this.object);
    this.mode = mode;
    this.parameters = {
      ...WATER_DEFAULT_PARAMS,
      ...this._ownsHost ? { waterHideAtZero: false, waterAutoDowngradeInfinite: false } : {},
      ...parameters,
      waterMode: mode,
      waterEnabled: mode !== "off" && parameters.waterEnabled !== false
    };
    this.quality = resolvedQuality;
    this.scope = new RevisionScope();
    this.context = null;
    this.system = null;
    this.controller = new UnderwaterController();
    this.underwater = new UnderwaterEffect();
    this._detach = terrain.addLayer(this);
  }
  _createContext(params, quality = this.quality) {
    const t = this.terrain, u = t._uniforms, wm = t.mode === "finite" ? "studio" : t.mode;
    const group = new THREE.Group();
    group.name = "terrain-water";
    group.visible = false;
    this.object.add(group);
    const base = createWaterMaterialForMode({
      mode: "legacy",
      sharedUniforms: u,
      octaves: t.configuration.source.octaves,
      stackGLSL: t._stackGLSL,
      planet: wm === "planet",
      infinite: wm === "infinite"
    });
    const geometry = wm === "planet" ? new THREE.SphereGeometry(1, 64, 48) : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, base);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    group.add(mesh);
    const layer = this;
    const context = {
      group,
      mesh,
      base,
      geometry,
      scene: group,
      uniforms: u,
      perf: quality,
      worldMode: wm,
      params,
      camera: t._viewCamera ?? new THREE.PerspectiveCamera(),
      _fps: 60,
      _needsRender: false,
      _waterDeferred: true,
      _stackGLSL: t._stackGLSL,
      boardSize: t.configuration.layout.chunkCount * t.configuration.layout.chunkSize,
      heightSampler: { heightAt: (x, z) => t.sampleHeight(x, z) ?? 0 },
      _getMinimapSampler: () => ({ heightAt: (x, z) => t.sampleHeight(x, z) ?? 0 }),
      water: wm === "studio" ? mesh : null,
      waterMaterial: wm === "studio" ? base : null,
      planetWater: wm === "planet" ? mesh : null,
      planetWaterMat: wm === "planet" ? base : null,
      _infiniteWaterMat: wm === "infinite" ? base : null,
      infiniteWorld: wm === "infinite" ? {
        waterPlane: mesh,
        waterMaterial: base,
        updateSettings: ({ seaLevel }) => {
          if (seaLevel !== void 0) mesh.position.y = seaLevel;
        }
      } : null,
      compileWaterMaterialsAsync: async (mats, done) => {
        for (const m of mats) await compileMaterial(t._renderer, m, context.camera);
        if (layer.scope.disposed) return false;
        done?.();
        return true;
      },
      _updatePlanetWater: () => mesh.scale.setScalar(t.configuration.layout.radius + params.seaLevel)
    };
    const size = wm === "infinite" ? t.configuration.layout.chunkSize * (t.configuration.layout.viewRadius * 2 + 2) : context.boardSize;
    if (wm === "planet") context._updatePlanetWater();
    else mesh.scale.set(size, 1, size);
    return context;
  }
  async configure(patch = {}, options = {}) {
    const mode = patch.mode ?? this.mode;
    const quality = effectQuality(patch.quality, this.quality);
    if (!WATER_MODES.some((m) => m.value === mode)) throw new TypeError("Invalid water mode");
    const parameters = {
      ...this.parameters,
      ...patch.parameters,
      waterMode: mode,
      waterEnabled: mode !== "off" && (patch.parameters?.waterEnabled ?? (patch.mode !== void 0 ? true : this.parameters.waterEnabled))
    };
    validateParameters(patch.parameters ?? {}, WATER_DEFAULT_PARAMS, {
      seaLevel: 0,
      waterAnim: true
    });
    return this.scope.run(async (check) => {
      const context = this._createContext({
        ...this.terrain._params,
        ...parameters,
        seaLevel: parameters.seaLevel ?? this.terrain.configuration.seaLevel
      }, quality);
      const system = new WaterSystem(context);
      let published = false;
      try {
        const mats = system.prepareInitialMaterials(context.params, context.worldMode);
        for (const m of /* @__PURE__ */ new Set([...mats, ...system.getCompileMaterials()]))
          await compileMaterial(this.terrain._renderer, m, context.camera, {
            geometry: context.geometry.clone()
          });
        check();
        this.terrain._assertAlive();
        context._waterDeferred = false;
        system.activateInitialMaterials(context.params, context.worldMode);
        this._disposeActive();
        this.context = context;
        this.system = system;
        this.mode = mode;
        this.parameters = parameters;
        this.quality = quality;
        context.group.visible = true;
        published = true;
      } finally {
        if (!published) {
          system.dispose();
          context.group.removeFromParent();
          context.geometry.dispose();
          context.base.dispose();
        }
      }
    }, options);
  }
  prepare(camera, options = {}) {
    if (this._ownsHost) this.terrain.frame(0, camera);
    if (this.context) this.context.camera = camera;
    return this.configure({}, options);
  }
  onTerrainChanged({ signal, sourceChanged, programChanged } = {}) {
    if (!this.context || programChanged || sourceChanged) return this.configure({}, { signal });
    this.context.params = {
      ...this.terrain._params,
      ...this.parameters,
      seaLevel: this.parameters.seaLevel ?? this.terrain.configuration.seaLevel
    };
    this.system.sync(this.context.params, this.context.worldMode);
  }
  update(dt, { camera }) {
    if (this._ownsHost) camera = this.terrain.frame(dt, camera);
    if (!this.system) return;
    const c = this.context, t = this.terrain;
    c.camera = camera;
    if (t.mode === "infinite") {
      c.mesh.position.x = camera.position.x;
      c.mesh.position.z = camera.position.z;
    }
    this.system.update(dt > 0 ? 1 / dt : 60);
    const waterMode = this.system.getEffectiveMode();
    const quality = resolveUnderwaterMode(c.params, waterMode, true);
    this.controller.update(dt, {
      worldMode: c.worldMode,
      cameraPos: camera.position,
      seaLevel: c.params.seaLevel,
      planetRadius: t.configuration.layout.radius,
      waterActive: this.system.isEnabled(),
      waterMode,
      quality,
      requestedQuality: c.params.waterUnderwaterMode,
      blendBand: Math.max(0.3, c.params.waterSurfaceTransition ?? 0.8),
      causticsEnabled: c.params.waterUnderwaterCausticsEnabled !== false,
      particlesEnabled: !!c.params.waterUnderwaterParticles,
      lightShaftsEnabled: !!c.params.waterUnderwaterLightShafts,
      volume: t._miniVolume ?? null
    });
    this.underwater.enabled = c.params.waterUnderwaterEnabled !== false;
    this.underwater.intensity = c.params.waterUnderwaterFogDensity ?? 1;
    this.underwater.visibility = 140 / Math.max(0.25, c.params.waterUnderwaterVisibility ?? 1);
    const causticsOn = this.system.isEnabled() && this.controller.causticsEnabled && quality !== "off";
    const u = t._uniforms;
    u.uCausticStrength.value = causticsOn && !t.mini && waterMode !== "stylized" ? c.params.waterUnderwaterCaustics : 0;
    u.uCausticBlend.value = causticsOn ? 1 : 0;
    u.uCausticScale.value = c.params.waterUnderwaterCausticScale;
    u.uCausticSpeed.value = c.params.waterUnderwaterCausticSpeed;
    u.uCausticMinDepth.value = c.params.waterUnderwaterCausticMinDepth;
    u.uCausticMinDepthFalloff.value = c.params.waterUnderwaterCausticMinDepthFalloff;
    const sun = t._uniforms.uSunDir.value.clone().multiplyScalar(1e4).add(camera.position).project(camera);
    this.underwater.update(this.controller, t._uniforms.uTime.value, t._uniforms, {
      distortion: c.params.waterUnderwaterDistortion,
      caustics: c.params.waterUnderwaterCaustics,
      particles: 0.6,
      lightShafts: 0.7,
      sunScreen: { x: sun.x * 0.5 + 0.5, y: sun.y * 0.5 + 0.5 },
      sunVisible: sun.z < 1 && t._uniforms.uSunDir.value.y > 0
    });
  }
  serialize() {
    return {
      type: "water",
      ...this._ownsHost ? { world: { ...this.terrain.world } } : {},
      mode: this.mode,
      parameters: structuredClone(this.parameters),
      quality: { ...this.quality }
    };
  }
  getDiagnostics() {
    return {
      requestedMode: this.mode,
      effectiveMode: this.system?.getEffectiveMode() ?? "off",
      underwater: {
        active: this.controller.active,
        quality: this.controller.quality,
        blend: this.controller.underwaterBlend
      },
      ...this.system?.getPerformanceDiagnostics()
    };
  }
  _disposeActive() {
    if (!this.context) return;
    this.system?.dispose();
    this.context.group.removeFromParent();
    this.context.geometry.dispose();
    this.context.base.dispose();
    this.context = null;
    this.system = null;
  }
  dispose() {
    if (this.scope.disposed) return;
    this.scope.dispose();
    this._detach();
    this._disposeActive();
    this.underwater.dispose();
    this.object.removeFromParent();
    if (this._ownsHost) this.terrain.dispose();
  }
}
async function createWater(options) {
  const layer = new TerrainWater(options);
  try {
    await layer.configure({}, { signal: options.signal });
    return layer;
  } catch (e) {
    layer.dispose();
    throw e;
  }
}
export {
  TerrainWater as T,
  createWater as c
};
//# sourceMappingURL=TerrainWater-BmYsVmU3.js.map
