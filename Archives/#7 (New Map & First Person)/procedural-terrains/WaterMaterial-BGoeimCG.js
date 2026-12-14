import * as THREE from "three";
import { N as NOISE_GLSL, B as BIOME_GLSL, I as INFINITE_FIELD_CACHE_GLSL, b as buildHeightGLSL, c as NEAR_BAKE_BLOCK, W as WATER_DEPTH_PULL_GLSL, f as fitNearBake, C as COMMON_UNIFORMS_GLSL, d as WATER_TILE_MASK_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { P as PALETTE_UNIFORMS_GLSL } from "./TerrainSources-CbU_2sUT.js";
import { g as generateStackGLSL, d as defaultLegacyStack } from "./noiseStackCodegen-0ESotjGR.js";
import { c as createWaterLightingUniforms, W as WATER_LIGHTING_UNIFORMS_GLSL } from "./waterLightingGLSL-DJ1lX0Cy.js";
const WATER_TERRAIN_CACHE_GLSL = (
  /* glsl */
  `
uniform sampler2D uWaterTerrainHeightTex;
uniform sampler2D uWaterTerrainBiomeTex;
uniform float uUseWaterTerrainBiomeTex;

vec2 waterBakedUvAt(vec2 xz) {
  return (xz - uBakeOrigin) / max(uBakeSpan, vec2(1.0));
}

float waterBakedHeightAt(vec2 xz) {
  return textureLod(uWaterTerrainHeightTex, waterBakedUvAt(xz), 0.0).a * uHeightScale;
}
`
);
function buildWaterHeightShaderParts(stackGLSL, infinite) {
  if (infinite) {
    return {
      dependencies: `${NOISE_GLSL}
${BIOME_GLSL}
${buildHeightGLSL(stackGLSL.body2d)}
${INFINITE_FIELD_CACHE_GLSL}`,
      terrainHeightFunction: (
        /* glsl */
        `
float waterTerrainHeightAt(vec2 xz) {
  return terrainCachedHeightAt(xz);
}

float waterTerrainKernelHeightAt(vec2 xz) {
  return terrainCachedHeightAt(xz);
}
`
      )
    };
  }
  return {
    dependencies: `${NOISE_GLSL}
${BIOME_GLSL}
${buildHeightGLSL(stackGLSL.body2d)}
${NEAR_BAKE_BLOCK}`,
    terrainHeightFunction: (
      /* glsl */
      `
float waterTerrainHeightAt(vec2 xz) {
  // Shoreline authority: the exact procedural field near the camera, the
  // generation-matched bake once a pixel spans about one bake texel (same
  // live/baked hybrid as the terrain fragment). Real branches only, and a
  // single procedural call site keeps one inlined copy of the height graph.
  float bakeWeight = 0.0;
  float nearWeight = 0.0;
  if (uUseWaterTerrainBiomeTex > 0.5) {
    float viewDistance = length(cameraPosition - vec3(xz.x, uSeaLevel, xz.y));
    bakeWeight = terrainBakeBlendWeight(viewDistance);
#ifdef TERRAIN_NEAR_BAKE
    if (bakeWeight < 1.0) nearWeight = terrainNearBakeBlendWeight(xz, viewDistance) * (1.0 - bakeWeight);
#endif
  }
  float bakedWeight = bakeWeight + nearWeight;
  float h = 0.0;
  if (bakedWeight < 1.0) h = heightAt(xz);
  if (bakedWeight > 0.0) {
    float hBaked = 0.0;
#ifdef TERRAIN_NEAR_BAKE
    if (nearWeight > 0.0) {
      float hNear = textureLod(uNearBakeTex, nearBakedUvAt(xz), 0.0).a * uHeightScale;
      if (bakeWeight > 0.0) {
        hBaked = (waterBakedHeightAt(xz) * bakeWeight + hNear * nearWeight) / bakedWeight;
      } else {
        hBaked = hNear;
      }
    } else {
      hBaked = waterBakedHeightAt(xz);
    }
#else
    hBaked = waterBakedHeightAt(xz);
#endif
    h = mix(h, hBaked, bakedWeight);
  }
  return h;
}

// Low-pass taps (depth-tint smoothing, shore slope) average over 4-16 world
// units, far wider than a bake texel, so they use the bake whenever it is
// published and fall back to the live field otherwise.
float waterTerrainKernelHeightAt(vec2 xz) {
  float height = 0.0;
  if (uUseWaterTerrainBiomeTex > 0.5) height = waterBakedHeightAt(xz);
  else height = heightAt(xz);
  return height;
}
`
    )
  };
}
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
const VERTEX = (
  /* glsl */
  `
${WATER_DEPTH_PULL_GLSL}
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = waterClipPosition(wp);
}
`
);
const buildFragmentSource = (stackGLSL, infinite = false) => {
  const { dependencies, terrainHeightFunction } = buildWaterHeightShaderParts(stackGLSL, infinite);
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
${WATER_LIGHTING_UNIFORMS_GLSL}

uniform float uWaterAnim;
uniform float uWaterFadeStart;   // distance from camera where fade begins
uniform float uWaterFadeEnd;     // distance from camera where water is fully transparent

// Quality controls — all uniforms so quality sliders never recompile the
// shader. Defaults (quality 2, factors 1.0) reproduce the original visuals.
uniform float uWaterQuality;     // 0 = low, 1 = medium, 2 = high
uniform float uWaterDetail;      // secondary ripple octave amount
uniform float uWaterReflection;  // sun glints + sky fresnel strength
uniform float uWaveComplexity;   // ripple normal strength
uniform float uFoamWidth;        // visible shoreline distance
uniform float uVisualFoamBreakup;
uniform float uVisualShallowWaterSoftness;

varying vec3 vWorldPos;

// Scrolling value-noise ripple height; the fine second octave is skipped
// entirely on low quality (coherent uniform branch — real GPU savings).
float rippleAt(vec2 p, float t) {
  float h = vnoise(p + vec2(t * 0.6, t * 0.45));
  if (uWaterQuality > 0.5) {
    h += 0.5 * uWaterDetail * vnoise(p * 2.7 - vec2(t * 0.8, t * 0.3));
  }
  return h;
}

void main() {
  vec2 xz = vWorldPos.xz;

#ifndef INFINITE_MODE
  // tile assembly: the water plane spans the union bbox but only occupied cells
  // should render water (prevents blue over empty/ghost cells at shallow angles).
  if (waterTileOccupiedAt(xz) < 0.5) discard;
#endif

  // Restore the stable 1.0.0-b coastline authority: the same exact height field
  // drives both the water wet mask and its foam/depth shading. Clamping this
  // value made every point on the plane wet and detached foam from the relief.
  float floorH = waterTerrainHeightAt(xz);
  float depth = uSeaLevel - floorH;
  if (depth <= 0.02) discard;

  // animated ripple normal from two scrolling value-noise fields
  float t = uTime * uWaterAnim;
  float e = 1.6;
  vec2 rp = xz * 0.055;
  float r0 = rippleAt(rp, t);
  float rX = rippleAt(rp + vec2(e * 0.055, 0.0), t);
  float rZ = rippleAt(rp + vec2(0.0, e * 0.055), t);
  float nStr = 1.6 * uWaveComplexity;
  vec3 n = normalize(vec3(-(rX - r0) * nStr, 1.0, -(rZ - r0) * nStr));

  float shoreSoft = clamp(uVisualShallowWaterSoftness, 0.0, 1.0);
  float dGrade = clamp(depth / mix(55.0, 74.0, shoreSoft), 0.0, 1.0);
  vec3 col = mix(uColShallow, uColDeep, dGrade);
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, uPaletteSaturation);
  col *= uPaletteTint;

  // Atmospheric lighting: keep the historical scalar as the compatibility
  // branch, then resolve the active sky/sun colors through the shared terrain
  // uniforms. This makes Legacy water follow time of day and skybox tint while
  // Water Sky Influence = 0 still reproduces the previous independent look.
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float diff = max(dot(n, uSunDir), 0.0);
  vec3 legacyLight = vec3(0.55 + 0.65 * diff);
  vec3 resolvedLight = waterResolveLighting(
    n,
    vec3(0.0, 1.0, 0.0),
    diff,
    legacyLight
  );
  col *= resolvedLight;
  float spec = pow(max(dot(reflect(-uSunDir, n), viewDir), 0.0), 90.0);
  vec3 resolvedSunLight = waterResolveSunLight(vec3(1.0, 0.95, 0.85));
  col += resolvedSunLight * spec * 0.55 * uWaterReflection;

  // Fresnel reflects the active ambient sky color instead of a fixed blue.
  float fres = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
  vec3 resolvedSkyLight = waterResolveSkyLight(vec3(0.30, 0.42, 0.55));
  col += resolvedSkyLight * fres * 0.25 * uWaterReflection;

  // shore foam: thin animated band where the water gets shallow.
  // Low quality skips the animated noise and keeps a plain depth band.
  float foamNoise = 0.0;
  if (uWaterQuality > 0.5) {
    foamNoise = vnoise(xz * 0.22 + vec2(t * 1.4, -t * 1.1));
  }
  float breakup = clamp(uVisualFoamBreakup, 0.0, 1.0);
  float foamPatch = mix(1.0, smoothstep(0.2, 0.82, vnoise(xz * 0.055 + vec2(t * 0.35, -t * 0.28))), breakup);
  float shoreDistance = max(uFoamWidth, 0.5);
  float shoreInner = min(0.6, shoreDistance * 0.5);
  float foam = (1.0 - smoothstep(
    shoreInner,
    shoreDistance + shoreSoft * 1.8,
    depth + foamNoise * mix(2.4, 4.6, breakup)
  )) * foamPatch;
  vec3 litFoamColor = waterResolveFoamColor(uColFoam, resolvedLight);
  col = mix(col, litFoamColor, foam * 0.75);

  float alpha = clamp(0.50 + dGrade * 0.42 + fres * 0.15 + foam * 0.3, 0.0, 0.94);

  // distance-based edge fade: smoothly fade water to transparent near the
  // terrain render distance so water never extends beyond loaded terrain
  float camDist = length(cameraPosition.xz - vWorldPos.xz);
  float edgeFade = 1.0 - smoothstep(uWaterFadeStart, uWaterFadeEnd, camDist);
  alpha *= edgeFade;
  if (alpha < 0.01) discard;

  // fog + gamma (matches terrain material)
  float dist = length(cameraPosition - vWorldPos);
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
  col = pow(col, vec3(1.0 / 2.2));

  gl_FragColor = vec4(col, alpha);
}
`
  );
};
const buildFragment = (stackGLSL, infinite = false) => fitNearBake(buildFragmentSource(stackGLSL, infinite));
function waterQualityUniforms() {
  return {
    uWaterQuality: { value: 2 },
    uWaterDetail: { value: 1 },
    uWaterReflection: { value: 1 },
    uWaveComplexity: { value: 1 },
    uFoamWidth: { value: 3.2 },
    ...createWaterLightingUniforms()
  };
}
function createWaterMaterial(sharedUniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL) {
  const uniforms = {
    ...sharedUniforms,
    // share uniform OBJECTS with terrain
    ...waterQualityUniforms(),
    uWaterAnim: { value: 1 },
    uWaterFadeStart: { value: 99999 },
    // studio mode: no fade
    uWaterFadeEnd: { value: 1e5 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines: { OCTAVES: octaves },
    vertexShader: VERTEX,
    fragmentShader: buildFragment(stackGLSL, false),
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true
  });
  return mat;
}
function rebuildWaterShaderSource(mat, stackGLSL) {
  const infinite = Object.hasOwn(mat.defines ?? {}, "INFINITE_MODE");
  mat.fragmentShader = buildFragment(stackGLSL, infinite);
  mat.needsUpdate = true;
}
function createInfiniteWaterMaterial(sharedUniforms, octaves = 7, stackGLSL = DEFAULT_STACK_GLSL) {
  const uniforms = {
    ...sharedUniforms,
    ...waterQualityUniforms(),
    uWaterAnim: { value: 1 },
    uWaterFadeStart: { value: 2e3 },
    // will be set by InfiniteWorld
    uWaterFadeEnd: { value: 2500 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines: { OCTAVES: octaves, INFINITE_MODE: 1 },
    vertexShader: VERTEX,
    fragmentShader: buildFragment(stackGLSL, true),
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true
  });
  return mat;
}
export {
  WATER_TERRAIN_CACHE_GLSL as W,
  createWaterMaterial as a,
  buildWaterHeightShaderParts as b,
  createInfiniteWaterMaterial as c,
  rebuildWaterShaderSource as r
};
//# sourceMappingURL=WaterMaterial-BGoeimCG.js.map
