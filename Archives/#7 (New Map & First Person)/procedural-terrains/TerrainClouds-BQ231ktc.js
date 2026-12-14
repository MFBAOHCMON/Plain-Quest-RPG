import { v as validateParameters, e as effectQuality, r as resolveEffectHost, R as RevisionScope, C as CLOUD_QUALITY_DEFAULTS } from "./RevisionScope-CFtmQtGT.js";
import * as THREE from "three";
import { C as CLOUD_NOISE_GLSL, g as CLOUD_FIELD_GLSL, h as CLOUD_SLAB_GLSL, i as cloudShadowPreparationPass, r as renderTerrainCloudShadow, j as CLOUD_VOLUME_GLSL, W as WEATHER_CUBE_FRAGMENT, k as WEATHER_FLAT_FRAGMENT, N as NOISE_VOLUME_FRAGMENT, R as REALISTIC_CLOUD_FRAGMENT, l as REALISTIC_CLOUD_VERTEX, o as REALISTIC_MAX_STEPS, p as CLOUD_V2_MAX_STEPS, q as CLOUD_V2_FRAGMENT, s as CLOUD_V2_VERTEX } from "./FiniteTerrainConfiguration-DWSU78oQ.js";
import { r as resolveCloudQuality, f as cloudNoiseOffset, g as resolveCloudNoiseType, h as cloudFormationDepth, C as CLOUD_DEFAULT_PARAMS } from "./ProgramHealthGate-C9epuXyb.js";
import { c as compileMaterial } from "./CompileMaterial-BY-NRuKS.js";
import { w as withRendererState } from "./RendererState-BwgUc9ze.js";
const VERTEX$2 = (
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
const FRAGMENT$1 = (
  /* glsl */
  `
precision highp float;

${CLOUD_NOISE_GLSL}
${CLOUD_FIELD_GLSL}
${CLOUD_SLAB_GLSL}

varying vec3 vWorldPos;

uniform sampler2D tSceneDepth;
uniform vec2 uDepthResolution;
uniform mat4 uProjectionMatrixInverse;
uniform mat4 uViewMatrixInverse;
uniform float uDepthBias;
uniform float uUseDepth;

// Planar occupancy grid (XZ): a small map (built on the CPU from the coverage
// field, conservative + dilated) telling whether a column over the board holds
// any cloud. A cheap texture lookup lets the march skip the expensive density
// over empty columns and reject empty rays — the freed budget also cuts grain.
uniform sampler2D uCloudOccupancy;
uniform float uUseOccupancy;
uniform vec2 uOccCenter;   // board-center XZ
uniform float uOccExtent;  // half-size of the mapped square (= fade radius)

float occAt(vec3 P) {
  vec2 uv = (P.xz - uOccCenter) / (2.0 * max(uOccExtent, 1.0)) + 0.5;
  return textureLod(uCloudOccupancy, uv, 0.0).r;
}

vec3 reconstructWorldPosition(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjectionMatrixInverse * clip;
  view.xyz /= view.w;
  return (uViewMatrixInverse * vec4(view.xyz, 1.0)).xyz;
}

vec3 cl_resolveLighting(vec3 P, vec3 rd, float light, float cloudHeight) {
  vec3 legacyAmbient = uCloudShadowColor * uCloudShadowStrength;
  vec3 legacy = mix(legacyAmbient, uCloudColor, light)
    * (0.55 + 0.45 * uCloudScattering * light);

  float height01 = clamp(cloudHeight, 0.0, 1.0);
  float sunVisibility = cl_sunVisibility(P, height01);
  float shadowAmount = (1.0 - light) * uCloudShadowStrength;
  float shadowedSun = mix(1.0, light, uCloudShadowStrength);
  vec3 shadowTint = mix(vec3(1.0), uCloudShadowColor, shadowAmount);

  vec3 skyAmbient = mix(uCloudAmbientBottom, uCloudAmbientTop, height01);
  skyAmbient += uCloudGroundBounce * (1.0 - height01);

  float sunView = max(dot(rd, normalize(uCloudSunDir)), 0.0);
  float silverLining = pow(sunView, 12.0) * uCloudSilverLining * sunVisibility;
  float phase = 0.65 + 0.35 * uCloudScattering + silverLining;

  vec3 direct = uCloudDirectLight * sunVisibility * shadowedSun
    * uCloudSunResponse * phase;
  vec3 atmospheric = uCloudColor
    * (skyAmbient * uCloudAmbientResponse + direct)
    * shadowTint;

  return mix(legacy, atmospheric, clamp(uCloudAtmosphereInfluence, 0.0, 1.0));
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);

  // intersect the ray with the two horizontal slab planes
  float t0, t1;
  if (abs(rd.y) < 1e-5) {
    // near-horizontal ray: only inside the slab if the camera already is
    if (ro.y <= uCloudBottom || ro.y >= uCloudTop) discard;
    t0 = 0.0;
    t1 = uCloudFar;
  } else {
    float ta = (uCloudBottom - ro.y) / rd.y;
    float tb = (uCloudTop - ro.y) / rd.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), uCloudFar);
  }
  if (t1 <= t0) discard;

  // clamp the segment to the cloud disc (radius uCloudRadius around the board
  // center): beyond it the radial fade is zero, so this both skips wasted
  // marching AND keeps the step fine on grazing rays (much less stipple).
  // (disc or square, see cloudFootprintGLSL.js)
  if (!cloudFootprintClip(ro.xz - uCloudCenter.xz, rd.xz, t0, t1)) discard;
  if (t1 <= t0) discard;

  // Preserve the unclipped slab interval as the global sampling domain.
  // Terrain depth may shorten the visible part of the ray, but must not
  // redistribute samples per pixel: doing so makes the cloud field jump at
  // terrain triangle/chunk boundaries and creates geometric-looking holes.
  float slabStart = t0;
  float slabEnd = t1;

  vec2 depthUv = gl_FragCoord.xy / max(uDepthResolution, vec2(1.0));
  if (uUseDepth > 0.5 && depthUv.x >= 0.0 && depthUv.x <= 1.0 &&
      depthUv.y >= 0.0 && depthUv.y <= 1.0) {
    float sceneDepth = texture2D(tSceneDepth, depthUv).x;
    if (sceneDepth < 0.99999) {
      vec3 sceneHit = reconstructWorldPosition(depthUv, sceneDepth);
      float hitT = dot(sceneHit - ro, rd);
      if (hitT > 0.0 && hitT < t1) {
        t1 = hitT - uDepthBias;
        if (t1 <= t0) discard;
      }
    }
  }

  // distance LOD: fewer effective steps when far (uCloudStepScale<1); loop
  // bound stays CLOUD_STEPS (static for ANGLE), extra iterations no-op.
  // ADAPTIVE step spacing (see CloudVolumeShader): constant world-space sample
  // spacing whatever the view angle, so the grazing/side view no longer stretches
  // the samples into a hatch. Vertical crossings use few steps; long grazing rays
  // use the full budget, still fully covered (stepLen ≤ seg/CLOUD_STEPS).
  float slabSpan = max(uCloudTop - uCloudBottom, 1.0);
  float targetStep = slabSpan / float(CLOUD_STEPS) / clamp(uCloudStepScale, 0.05, 1.0);
  float segLen = slabEnd - slabStart;
  int effSteps = int(clamp(segLen / targetStep, 8.0, float(CLOUD_STEPS)) + 0.5);

  float transmittance = 1.0;
  vec3 scatter = vec3(0.0);

  // Integrate every interval exactly once, including the clipped last one.
  // Symmetric density taps avoid screen-space stripes and stipple.
  //
  // Occupancy still gates every expensive density evaluation, but it never
  // rejects or leaps over a whole ray. Sparse three-point rejection and coarse
  // strides can miss a thin occupied cell on oblique views, producing hard
  // holes aligned to the occupancy grid.
  for (int i = 0; i < CLOUD_STEPS + uLoopGuard; i++) {
    float sampleIndex = float(i);
    if (sampleIndex < float(effSteps) && transmittance > 0.01) {
      float ta = sampleIndex / float(effSteps);
      float tb = (sampleIndex + 1.0) / float(effSteps);
      float intervalStart = slabStart + segLen * ta;
      float stepLength = min(segLen * (tb - ta), max(t1 - intervalStart, 0.0));
      float t = intervalStart + stepLength * 0.5;
      if (t < t1 && stepLength > 0.0) {
        vec3 P = ro + rd * t;
        float occ = uUseOccupancy > 0.5 ? occAt(P) : 1.0;
        if (occ >= 0.5) {
          // Symmetric quadrature resolves the interval without screen-space
          // random offsets, which made dense side views look like stipple.
          vec3 offset = rd * (stepLength * 0.288675);
          vec2 sampleData = cloudSample(P - offset);
          float dens = 0.5 * (sampleData.x + cloudDensity(P + offset));
          if (dens > 0.001) {
            float light = uCloudSelfShadow > 0.5 ? cl_lightTransmittance(P) : 1.0;
            vec3 lit = cl_resolveLighting(P, rd, light, sampleData.y);
            float dT = exp(-dens * stepLength * uCloudExtinction);
            scatter += transmittance * (1.0 - dT) * lit;
            transmittance *= dT;
          }
        }
      }
    }
  }

  float alpha = 1.0 - transmittance;
  if (alpha < 0.004) discard;

  vec3 col = scatter / max(alpha, 1e-4);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, alpha);
}
`
);
function createCloudSlabMaterial(steps = 24, lightSteps = 6, octaves = 5, detailOctaves = 4, useErosion = true, lightMode = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCloudBottom: { value: 900 },
      uCloudTop: { value: 1520 },
      uCloudRadius: { value: 1500 },
      uCloudSquare: { value: 0 },
      uCloudFar: { value: 9e3 },
      uCloudCenter: { value: new THREE.Vector3() },
      uCloudCoverage: { value: 0.5 },
      uCloudSoftness: { value: 0.16 },
      uCloudScale: { value: 1 },
      uCloudDetailScale: { value: 3 },
      uCloudDetailStrength: { value: 0.35 },
      uCloudErosionScale: { value: 6 },
      uCloudErosionStrength: { value: 0.3 },
      uCloudExtinction: { value: 0.013 },
      uCloudLightAbsorption: { value: 3 },
      uCloudShadowStrength: { value: 0.6 },
      uCloudScattering: { value: 1 },
      uCloudColor: { value: new THREE.Color(1, 1, 1) },
      uCloudShadowColor: { value: new THREE.Color(0.42, 0.47, 0.6) },
      uCloudDirectLight: { value: new THREE.Color(1, 0.94, 0.82) },
      uCloudAmbientTop: { value: new THREE.Color(0.18, 0.23, 0.31) },
      uCloudAmbientBottom: { value: new THREE.Color(0.13, 0.16, 0.22) },
      uCloudGroundBounce: { value: new THREE.Color(0.05, 0.04, 0.03) },
      uCloudAtmosphereInfluence: { value: 1 },
      uCloudSunResponse: { value: 1 },
      uCloudAmbientResponse: { value: 1 },
      uCloudSilverLining: { value: 0.25 },
      uCloudWind: { value: new THREE.Vector3() },
      uCloudNoiseOffset: { value: new THREE.Vector3() },
      uCloudVariationOffset: { value: new THREE.Vector3() },
      uCloudNoiseType: { value: 0 },
      uCloudDomainOrigin: { value: new THREE.Vector3() },
      uCloudRotation: { value: 0 },
      uCloudTime: { value: 0 },
      uCloudSelfShadow: { value: 1 },
      uCloudSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
      uCloudStepScale: { value: 1 },
      uCloudEvolve: { value: 0.03 },
      tSceneDepth: { value: null },
      uDepthResolution: { value: new THREE.Vector2(1, 1) },
      uProjectionMatrixInverse: { value: new THREE.Matrix4() },
      uViewMatrixInverse: { value: new THREE.Matrix4() },
      uDepthBias: { value: 2 },
      uUseDepth: { value: 0 },
      uCloudOccupancy: { value: null },
      uUseOccupancy: { value: 0 },
      uOccCenter: { value: new THREE.Vector2() },
      uOccExtent: { value: 1500 }
    },
    defines: {
      CLOUD_STEPS: Math.max(8, Math.round(steps)),
      CLOUD_LIGHT_STEPS: Math.max(1, Math.round(lightSteps)),
      CLOUD_OCTAVES: Math.max(1, Math.round(octaves)),
      CLOUD_DETAIL_OCTAVES: Math.max(0, Math.round(detailOctaves)),
      CLOUD_USE_EROSION: useErosion ? 1 : 0,
      CLOUD_LIGHT_MODE: lightMode ? 1 : 0
    },
    vertexShader: VERTEX$2,
    fragmentShader: FRAGMENT$1,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // occlusion is handled by tSceneDepth per pixel
    // BackSide on a box that ENCLOSES the slab volume: the back faces always
    // project over the volume's screen footprint from inside, outside, above or
    // below (mirrors the planet shell's BackSide sphere). A flat plane left the
    // clouds clipped at grazing angles from below, where horizon-bound rays hit
    // the finite plane beyond its extent and produced no fragment.
    side: THREE.BackSide
  });
}
const fract = (x) => x - Math.floor(x);
function hash13(x, y, z) {
  let px = fract(x * 0.1031), py = fract(y * 0.1031), pz = fract(z * 0.1031);
  const s = px * (pz + 31.32) + py * (py + 31.32) + pz * (px + 31.32);
  px += s;
  py += s;
  pz += s;
  return fract((px + py) * pz);
}
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const n000 = hash13(ix, iy, iz);
  const n100 = hash13(ix + 1, iy, iz);
  const n010 = hash13(ix, iy + 1, iz);
  const n110 = hash13(ix + 1, iy + 1, iz);
  const n001 = hash13(ix, iy, iz + 1);
  const n101 = hash13(ix + 1, iy, iz + 1);
  const n011 = hash13(ix, iy + 1, iz + 1);
  const n111 = hash13(ix + 1, iy + 1, iz + 1);
  const mix2 = (a, b, t) => a + (b - a) * t;
  return mix2(
    mix2(mix2(n000, n100, ux), mix2(n010, n110, ux), uy),
    mix2(mix2(n001, n101, ux), mix2(n011, n111, ux), uy),
    uz
  );
}
function fbmBase(px, py, pz, octaves) {
  let amp = 0.5, sum = 0, norm = 0;
  let x = px, y = py, z = pz;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x, y, z);
    norm += amp;
    amp *= 0.5;
    const nx = -0.8 * y - 0.6 * z;
    const ny = 0.8 * x + 0.36 * y - 0.48 * z;
    const nz = 0.6 * x - 0.48 * y + 0.64 * z;
    x = nx * 2.02;
    y = ny * 2.02;
    z = nz * 2.02;
  }
  return sum / Math.max(norm, 1e-4);
}
const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / Math.max(e1 - e0, 1e-6)));
  return t * t * (3 - 2 * t);
};
function cloudCoverageAt(x, y, z, f) {
  const c = f.rotationCos ?? Math.cos(f.rotation);
  const s = f.rotationSin ?? Math.sin(f.rotation);
  const qx = c * x + s * z;
  const qy = y;
  const qz = -s * x + c * z;
  const dx = f.windX * f.time;
  const dy = f.windY * f.time + (f.evolve || 0) * f.time;
  const dz = f.windZ * f.time;
  let px = qx * f.scale + dx + (f.offsetX || 0);
  let py = qy * f.scale + dy + (f.offsetY || 0);
  let pz = qz * f.scale + dz + (f.offsetZ || 0);
  if (f.noiseType === 2) {
    px *= 0.55;
    py *= 1.7;
    pz *= 1.4;
  }
  let base = fbmBase(px, py, pz, f.octaves);
  if (f.noiseType === 2) {
    const fibers = vnoise(px * 0.65 + 19.7, py * 2.4 + 19.7, pz * 1.6 + 19.7);
    base += 0.04 - 0.08 * smoothstep(0.25, 0.75, fibers);
  } else if (f.noiseType === 1) {
    const billows = 0.67 - Math.abs(vnoise(px * 1.5 + 13.7, py * 1.5 + 13.7, pz * 1.5 + 13.7) - 0.5) * 1.4;
    base = base * 0.35 + billows * 0.65;
  }
  const n = base + (f.boost || 0);
  const threshold = 1 - f.coverage;
  return smoothstep(threshold, threshold + f.softness, n);
}
function octDecode(u, v, out) {
  let x = u, y = v;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const len = Math.hypot(x, y, z) || 1;
  out[0] = x / len;
  out[1] = y / len;
  out[2] = z / len;
}
function buildOccupancyOctahedral(out, size, inner, outer, field, dilate = 2, scratch = null) {
  field.rotationCos = Math.cos(field.rotation);
  field.rotationSin = Math.sin(field.rotation);
  const d = [0, 0, 0];
  const radii = [inner + (outer - inner) * 0.2, 0.5 * (inner + outer), outer - (outer - inner) * 0.2];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size * 2 - 1;
      const v = (j + 0.5) / size * 2 - 1;
      octDecode(u, v, d);
      let cov = 0;
      for (let r = 0; r < radii.length; r++) {
        const R = radii[r];
        cov = Math.max(cov, cloudCoverageAt(d[0] * R, d[1] * R, d[2] * R, field));
      }
      out[j * size + i] = cov > 3e-3 ? 255 : 0;
    }
  }
  return dilateMax(out, size, dilate, scratch);
}
function dilateMax(out, size, passes, scratch = null) {
  let src = out;
  let tmp = scratch && scratch.length === out.length ? scratch : new Uint8Array(size * size);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        let m = 0;
        for (let dj = -1; dj <= 1 && m < 255; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= size) continue;
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            if (ii < 0 || ii >= size) continue;
            if (src[jj * size + ii] > m) m = src[jj * size + ii];
          }
        }
        tmp[j * size + i] = m;
      }
    }
    const swap = src;
    src = tmp;
    tmp = swap;
  }
  if (src !== out) out.set(src);
  let occupied = 0;
  for (let i = 0; i < out.length; i++) occupied += out[i] > 0 ? 1 : 0;
  return occupied / Math.max(out.length, 1);
}
function buildOccupancyPlanar(out, size, cx, cz, extent, bottom, top, field, dilate = 2, scratch = null) {
  field.rotationCos = Math.cos(field.rotation);
  field.rotationSin = Math.sin(field.rotation);
  const ys = [bottom + (top - bottom) * 0.25, 0.5 * (bottom + top), top - (top - bottom) * 0.25];
  for (let j = 0; j < size; j++) {
    const z = cz + ((j + 0.5) / size * 2 - 1) * extent;
    for (let i = 0; i < size; i++) {
      const x = cx + ((i + 0.5) / size * 2 - 1) * extent;
      let cov = 0;
      for (let y = 0; y < ys.length; y++) {
        cov = Math.max(cov, cloudCoverageAt(x, ys[y], z, field));
      }
      out[j * size + i] = cov > 3e-3 ? 255 : 0;
    }
  }
  return dilateMax(out, size, dilate, scratch);
}
const CLOUD_LOWRES_LAYER = 2;
const COMPOSITE_FRAG = (
  /* glsl */
  `
precision highp float;
varying vec2 vUv;

uniform sampler2D tCloud;        // low-res clouds, PREMULTIPLIED (rgb = col*a)
uniform sampler2D tSceneDepth;   // full-res opaque scene depth (terrain)
uniform vec2  uLowTexel;         // 1 / lowResSize
uniform float uDepthSharpness;   // bilateral falloff on raw depth difference
uniform float uAlphaSharpness;   // preserve cloud/sky silhouettes
uniform float uUseDepth;         // 1 = depth-aware, 0 = plain bilinear
uniform float uSmooth;           // 1 = depth-aware tent filter (hides the march dither)

float depthWeight(vec2 uv, float dC) {
  if (uUseDepth < 0.5) return 1.0;
  float dd = abs(texture2D(tSceneDepth, uv).x - dC) * uDepthSharpness;
  return 1.0 / (1.0 + dd * dd);
}

// Depth-aware 2x2 bilateral upsample: weight each low-res neighbour by its
// bilinear footprint AND by how closely the scene depth at that neighbour
// matches the scene depth at this output pixel. At a terrain silhouette the
// neighbours on the "wrong" side (sky vs surface) are rejected, so the cloud
// edge stays crisp instead of bleeding across the ridge.
void main() {
  float dC = 1.0;
  if (uUseDepth > 0.5) {
    dC = texture2D(tSceneDepth, vUv).x;
  }

  if (uSmooth > 0.5) {
    // tent: centre + four bilinear taps 0.75 texel out on the diagonals (a
    // 3x3 footprint), each kept on this pixel's side of a depth edge
    vec2 o = uLowTexel * 0.75;
    vec4 sum = texture2D(tCloud, vUv) * 0.36;
    float ws = 0.36;
    for (int k = 0; k < 4; k++) {
      vec2 uv = vUv + o * vec2(k == 0 || k == 2 ? 1.0 : -1.0, k < 2 ? 1.0 : -1.0);
      float w = 0.16 * depthWeight(uv, dC);
      sum += texture2D(tCloud, uv) * w;
      ws += w;
    }
    gl_FragColor = sum / ws;
    return;
  }

  vec2 p = vUv / uLowTexel - 0.5;
  vec2 f = fract(p);
  vec2 base = (floor(p) + 0.5) * uLowTexel;

  vec2 guideUv = (floor(vUv / uLowTexel) + 0.5) * uLowTexel;
  float guideA = texture2D(tCloud, clamp(guideUv, vec2(0.0), vec2(1.0))).a;

  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 off = vec2(float(i), float(j)) * uLowTexel;
      vec2 uv = base + off;
      float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
      float dw = 1.0;
      if (uUseDepth > 0.5) {
        float dN = texture2D(tSceneDepth, uv).x;
        float dd = abs(dN - dC) * uDepthSharpness;
        dw = 1.0 / (1.0 + dd * dd);
      }
      vec4 cloud = texture2D(tCloud, uv);
      float ad = abs(cloud.a - guideA) * uAlphaSharpness;
      float aw = 1.0 / (1.0 + ad * ad);
      float w = bw * dw * aw + 1e-5;
      acc += cloud * w;
      wsum += w;
    }
  }
  gl_FragColor = acc / wsum;       // premultiplied; blended "over" by the material
}
`
);
const COMPOSITE_VERT = (
  /* glsl */
  `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
class CloudLowResPass {
  constructor() {
    this.scale = 0.5;
    this.depthAware = true;
    this.smooth = false;
    this.rt = null;
    this._size = new THREE.Vector2();
    this._prevClear = new THREE.Color();
    this._didRender = false;
    this._composite = new THREE.ShaderMaterial({
      uniforms: {
        tCloud: { value: null },
        tSceneDepth: { value: null },
        uLowTexel: { value: new THREE.Vector2(1, 1) },
        uDepthSharpness: { value: 1800 },
        uAlphaSharpness: { value: 10 },
        uUseDepth: { value: 1 },
        uSmooth: { value: 0 }
      },
      vertexShader: COMPOSITE_VERT,
      fragmentShader: COMPOSITE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      // premultiplied "over": dst = src.rgb + dst*(1 - src.a)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor
    });
    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._composite);
    this._quad.frustumCulled = false;
    this._quadScene = new THREE.Scene();
    this._quadScene.add(this._quad);
    this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  /** Put a cloud mesh on (or off) the dedicated low-res layer. */
  setMeshLayer(mesh, lowRes) {
    if (!mesh) return;
    mesh.layers.set(lowRes ? CLOUD_LOWRES_LAYER : 0);
  }
  _ensureRT(renderer, baseSize = null) {
    const ds = baseSize || renderer.getDrawingBufferSize(this._size);
    const w = Math.max(1, Math.round(ds.x * this.scale));
    const h = Math.max(1, Math.round(ds.y * this.scale));
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: false,
      stencilBuffer: false
    });
    this.rt.texture.minFilter = THREE.LinearFilter;
    this.rt.texture.magFilter = THREE.LinearFilter;
    this.rt.texture.generateMipmaps = false;
  }
  /**
   * Render ONLY the cloud layer of `scene` into the low-res target. The mesh
   * must already be on CLOUD_LOWRES_LAYER (see setMeshLayer) and visible.
   *
   * The cloud shader derives its depth-occlusion UV from gl_FragCoord /
   * uDepthResolution, so while we draw at low resolution that uniform must be
   * the LOW-RES size (the depth texture is sampled with normalized UVs, so the
   * full-res depth still lines up). renderDepthPrepass resets it to full res
   * every frame, so we only need to set it here.
   */
  renderCloud(renderer, scene, camera, mesh, baseSize = null) {
    this._ensureRT(renderer, baseSize);
    const depthRes = mesh?.material?.uniforms?.uDepthResolution;
    if (depthRes) depthRes.value.set(this.rt.width, this.rt.height);
    const savedMask = camera.layers.mask;
    const prevRT = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._prevClear);
    const prevBg = scene.background;
    try {
      camera.layers.set(CLOUD_LOWRES_LAYER);
      scene.background = null;
      renderer.autoClear = false;
      renderer.setRenderTarget(this.rt);
      renderer.setClearColor(0, 0);
      renderer.clear(true, false, false);
      renderer.render(scene, camera);
      this._didRender = true;
    } finally {
      renderer.setRenderTarget(prevRT);
      renderer.setClearColor(this._prevClear, prevAlpha);
      renderer.autoClear = prevAutoClear;
      camera.layers.mask = savedMask;
      scene.background = prevBg;
    }
  }
  /** Composite the low-res clouds over the CURRENT render target (no clear). */
  composite(renderer, sceneDepthTex) {
    if (!this._didRender || !this.rt) return;
    const u = this._composite.uniforms;
    u.tCloud.value = this.rt.texture;
    u.tSceneDepth.value = sceneDepthTex;
    u.uLowTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    u.uUseDepth.value = this.depthAware && sceneDepthTex ? 1 : 0;
    u.uSmooth.value = this.smooth ? 1 : 0;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.render(this._quadScene, this._quadCam);
    } finally {
      renderer.autoClear = prevAutoClear;
      this._didRender = false;
    }
  }
  dispose() {
    if (this.rt) {
      this.rt.dispose();
      this.rt = null;
    }
    this._quad.geometry.dispose();
    this._composite.dispose();
  }
}
const DEFAULT_TINT = [1, 0.98, 0.92];
const DEFAULT_SUN = [1, 0.94, 0.82];
const DEFAULT_SKY = [0.36, 0.46, 0.62];
const DEFAULT_BOUNCE = [0.2, 0.16, 0.11];
function clamp01(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}
function rgb(value, fallback) {
  if (Array.isArray(value)) {
    return [
      Number.isFinite(value[0]) ? value[0] : fallback[0],
      Number.isFinite(value[1]) ? value[1] : fallback[1],
      Number.isFinite(value[2]) ? value[2] : fallback[2]
    ];
  }
  return [...fallback];
}
function multiply(a, b, scale2 = 1) {
  return [
    a[0] * b[0] * scale2,
    a[1] * b[1] * scale2,
    a[2] * b[2] * scale2
  ];
}
function scale(a, amount) {
  return [a[0] * amount, a[1] * amount, a[2] * amount];
}
function mix(a, b, amount) {
  const t = clamp01(amount);
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}
function vectorArray(value, fallback = [0.4, 0.7, 0.5]) {
  if (Array.isArray(value)) return rgb(value, fallback);
  if (value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)) {
    return [value.x, value.y, value.z];
  }
  return [...fallback];
}
function resolveCloudLightingState({
  proceduralSkyActive = false,
  timeOfDay = null,
  params = {},
  sunDirection = null,
  terrainSunColor = DEFAULT_SUN,
  terrainSunIntensity = 1.25,
  terrainSkyAmbient = DEFAULT_SKY,
  terrainGroundBounce = DEFAULT_BOUNCE
} = {}) {
  const direction = vectorArray(sunDirection);
  if (proceduralSkyActive && timeOfDay) {
    const tint = rgb(params.visualsAtmosphereTint, DEFAULT_TINT);
    const brightness = Math.max(0, params.skyboxBrightness ?? 1) * Math.max(0, params.visualsSkyIntensity ?? 1.08);
    const ambientScale = Math.max(0, timeOfDay.ambientIntensity ?? 0.5) * brightness;
    const haze = clamp01(params.skyboxHaze ?? 0.55);
    const zenith = rgb(timeOfDay.zenith, DEFAULT_SKY);
    const horizon = rgb(timeOfDay.horizon, DEFAULT_SKY);
    const fog = rgb(timeOfDay.fogColor, horizon);
    const bottomSky = mix(horizon, fog, haze * 0.75);
    return {
      source: "procedural-sky",
      sunDirection: direction,
      directLightColor: scale(
        rgb(timeOfDay.sunColor, DEFAULT_SUN),
        Math.max(0, timeOfDay.lightIntensity ?? 1)
      ),
      ambientTopColor: multiply(zenith, tint, ambientScale),
      ambientBottomColor: multiply(bottomSky, tint, ambientScale),
      groundBounceColor: multiply(fog, tint, ambientScale * 0.18)
    };
  }
  const sky = rgb(terrainSkyAmbient, DEFAULT_SKY);
  return {
    source: "terrain-lighting",
    sunDirection: direction,
    directLightColor: scale(
      rgb(terrainSunColor, DEFAULT_SUN),
      Math.max(0, terrainSunIntensity ?? 1.25)
    ),
    // Match the scale used by the terrain shaders so manual Lighting changes
    // affect terrain and clouds in the same direction and approximate amount.
    ambientTopColor: scale(sky, 0.5),
    ambientBottomColor: scale(sky, 0.35),
    groundBounceColor: scale(rgb(terrainGroundBounce, DEFAULT_BOUNCE), 0.25)
  };
}
function setColor(uniform, value) {
  if (uniform?.value?.setRGB && value) uniform.value.setRGB(value[0], value[1], value[2]);
}
function applyCloudLightingState(uniforms, state) {
  if (!uniforms || !state) return;
  setColor(uniforms.uCloudDirectLight, state.directLightColor);
  setColor(uniforms.uCloudAmbientTop, state.ambientTopColor);
  setColor(uniforms.uCloudAmbientBottom, state.ambientBottomColor);
  setColor(uniforms.uCloudGroundBounce, state.groundBounceColor);
  if (uniforms.uCloudSunDir?.value?.set) {
    uniforms.uCloudSunDir.value.set(
      state.sunDirection[0],
      state.sunDirection[1],
      state.sunDirection[2]
    ).normalize();
  }
}
const VERTEX$1 = (
  /* glsl */
  `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
const buildOccupancyFragment = (planet) => (
  /* glsl */
  `
precision highp float;
#define CLOUD_OCTAVES 3
${CLOUD_NOISE_GLSL}

varying vec2 vUv;
uniform float uCloudCoverage;
uniform float uCloudSoftness;
uniform float uCloudScale;
uniform float uCloudDetailStrength;
uniform vec3 uCloudWind;
uniform float uCloudRotation;
uniform float uCloudTime;
uniform float uCloudEvolve;
uniform vec3 uCloudNoiseOffset;
uniform vec3 uCloudVariationOffset;
uniform vec3 uCloudDomainOrigin;
uniform vec2 uOccCenter;
uniform float uOccExtent;
uniform float uCloudBottom;
uniform float uCloudTop;
uniform float uCloudInner;
uniform float uCloudOuter;

vec3 occDomain(vec3 p) {
  float c = cos(uCloudRotation), s = sin(uCloudRotation);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

float occShape(vec3 p) {
  vec3 drift = uCloudWind * uCloudTime;
  vec3 q = occDomain(p - uCloudDomainOrigin) * uCloudScale
    + uCloudNoiseOffset
    + uCloudVariationOffset
    + drift
    + vec3(0.0, uCloudTime * uCloudEvolve, 0.0);
  q = cl_formationPoint(q);
  float base = cl_formationBase(q, cl_fbm_base(q));
  // A generous margin replaces the old CPU dilation/boost and deliberately
  // over-estimates occupancy so the visible raymarch never clips wisps.
  float threshold = 1.0 - uCloudCoverage
    - max(uCloudSoftness, 0.06)
    - uCloudDetailStrength * 0.5
    - 0.04;
  return step(threshold, base);
}

vec3 octDecode(vec2 f) {
  vec3 n = vec3(f.xy, 1.0 - abs(f.x) - abs(f.y));
  if (n.z < 0.0) {
    n.xy = (1.0 - abs(n.yx)) * sign(n.xy);
  }
  return normalize(n);
}

void main() {
  float occupied = 0.0;
  ${planet ? `
    vec3 dir = octDecode(vUv * 2.0 - 1.0);
    float span = uCloudOuter - uCloudInner;
    occupied = max(occupied, occShape(dir * (uCloudInner + span * 0.20)));
    occupied = max(occupied, occShape(dir * (uCloudInner + span * 0.50)));
    occupied = max(occupied, occShape(dir * (uCloudInner + span * 0.80)));
  ` : `
    vec2 xz = uOccCenter + (vUv * 2.0 - 1.0) * uOccExtent;
    float span = uCloudTop - uCloudBottom;
    occupied = max(occupied, occShape(vec3(xz.x, uCloudBottom + span * 0.25, xz.y)));
    occupied = max(occupied, occShape(vec3(xz.x, uCloudBottom + span * 0.50, xz.y)));
    occupied = max(occupied, occShape(vec3(xz.x, uCloudBottom + span * 0.75, xz.y)));
  `}
  gl_FragColor = vec4(occupied, 0.0, 0.0, 1.0);
}
`
);
const DILATE_FRAGMENT = (
  /* glsl */
  `
precision highp float;
varying vec2 vUv;
uniform sampler2D tInput;
uniform vec2 uTexel;
void main() {
  float occupied = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      occupied = max(
        occupied,
        texture2D(tInput, vUv + vec2(float(x), float(y)) * uTexel).r
      );
    }
  }
  gl_FragColor = vec4(occupied, 0.0, 0.0, 1.0);
}
`
);
class CloudOccupancyPass {
  constructor(renderer, uniforms, { size = 64, planet = false } = {}) {
    this.renderer = renderer;
    this.size = size;
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.targets = [0, 1].map((index) => {
      const target = new THREE.WebGLRenderTarget(size, size, {
        type: THREE.UnsignedByteType,
        format: THREE.RedFormat,
        internalFormat: "R8",
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false
      });
      target.texture.name = `CloudOccupancyGPU${planet ? "Planet" : "Studio"}${index}`;
      return target;
    });
    this.generateMaterial = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX$1,
      fragmentShader: buildOccupancyFragment(planet),
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });
    this.dilateMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uTexel: { value: new THREE.Vector2(1 / size, 1 / size) }
      },
      vertexShader: VERTEX$1,
      fragmentShader: DILATE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.generateMaterial);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  get texture() {
    return this.targets[0].texture;
  }
  setUniforms(uniforms) {
    this.generateMaterial.uniforms = uniforms;
  }
  render() {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevViewport = r.getViewport(new THREE.Vector4());
    const prevScissor = r.getScissor(new THREE.Vector4());
    const prevScissorTest = r.getScissorTest();
    try {
      r.setScissorTest(false);
      r.setViewport(0, 0, this.size, this.size);
      this.mesh.material = this.generateMaterial;
      r.setRenderTarget(this.targets[0]);
      r.render(this.scene, this.camera);
      for (let pass = 0; pass < 2; pass++) {
        const source = this.targets[pass % 2];
        const destination = this.targets[(pass + 1) % 2];
        this.dilateMaterial.uniforms.tInput.value = source.texture;
        this.mesh.material = this.dilateMaterial;
        r.setRenderTarget(destination);
        r.render(this.scene, this.camera);
      }
    } finally {
      r.setRenderTarget(prevTarget);
      r.setViewport(prevViewport);
      r.setScissor(prevScissor);
      r.setScissorTest(prevScissorTest);
      this.mesh.material = this.generateMaterial;
    }
  }
  dispose() {
    for (const target of this.targets) target.dispose();
    this.mesh.geometry.dispose();
    this.generateMaterial.dispose();
    this.dilateMaterial.dispose();
  }
}
const OCC_SIZE$1 = 64;
function scheduleFrames(fn, frames = 1) {
  const raf = globalThis.requestAnimationFrame;
  if (typeof raf !== "function") return setTimeout(fn, Math.max(1, frames) * 16);
  let remaining = Math.max(1, frames);
  const step = () => {
    remaining--;
    if (remaining <= 0) fn();
    else raf(step);
  };
  return raf(step);
}
class CloudSlabLayer {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts
   * @param {(mats: THREE.Material[]) => Promise<void>} [opts.compile] warmup hook
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this._compile = opts.compile || null;
    const initial = opts.initialConfig || {};
    this._steps = initial.steps ?? 12;
    this._lightSteps = initial.lightSteps ?? 6;
    this._octaves = initial.octaves ?? 5;
    this._detailOctaves = initial.detailOctaves ?? 4;
    this._useErosion = initial.useErosion !== false;
    this._lightMode = initial.lightMode ?? 1;
    this._stepLOD = false;
    this._adaptiveScaleMultiplier = 1;
    this._adaptiveStepScale = 1;
    this._baseRenderScale = 1;
    this._lowRes = false;
    this._lowResPass = new CloudLowResPass();
    this._enabled = false;
    this._inScene = true;
    this._inRange = true;
    this._ready = !this._compile;
    this._warming = false;
    this._maxDistance = Infinity;
    this._rotation = 0;
    this._wind = new THREE.Vector3();
    this._boardSize = 2048;
    this._depthTarget = null;
    this._depthTexture = null;
    this._depthSize = new THREE.Vector2();
    this._prevClearColor = new THREE.Color();
    this._compileToken = 0;
    this._pendingCompile = null;
    this._targetConfig = {
      steps: this._steps,
      lightSteps: this._lightSteps,
      octaves: this._octaves,
      detailOctaves: this._detailOctaves,
      useErosion: this._useErosion,
      lightMode: this._lightMode
    };
    this._occData = new Uint8Array(OCC_SIZE$1 * OCC_SIZE$1);
    this._occScratch = new Uint8Array(OCC_SIZE$1 * OCC_SIZE$1);
    this._occupancyRatio = 0;
    this._occupancyUseful = true;
    this._occTex = new THREE.DataTexture(this._occData, OCC_SIZE$1, OCC_SIZE$1, THREE.RedFormat, THREE.UnsignedByteType);
    this._occTex.minFilter = THREE.LinearFilter;
    this._occTex.magFilter = THREE.LinearFilter;
    this._occTex.wrapS = THREE.ClampToEdgeWrapping;
    this._occTex.wrapT = THREE.ClampToEdgeWrapping;
    this._occTex.generateMipmaps = false;
    this._occTex.needsUpdate = true;
    this._occBuiltAt = 0;
    this._occupancyPass = null;
    this._renderer = opts.renderer || null;
    this.material = this._createMaterial();
    if (opts.renderer && this._usesOccupancy) {
      this._occupancyPass = new CloudOccupancyPass(
        opts.renderer,
        this.material.uniforms,
        { size: OCC_SIZE$1, planet: false }
      );
    }
    this._applyOccupancyUniforms();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }
  get active() {
    return this._enabled && this._inScene && this._inRange && this._ready;
  }
  // Subclass hooks (the realistic renderer swaps the material and has no
  // occupancy grid).
  get _usesOccupancy() {
    return true;
  }
  _createMaterial() {
    return createCloudSlabMaterial(
      this._steps,
      this._lightSteps,
      this._octaves,
      this._detailOctaves,
      this._useErosion,
      this._lightMode
    );
  }
  preparationPasses(renderTarget = null) {
    const lowRes = this._lowResPass;
    return [
      cloudShadowPreparationPass(this),
      {
        material: lowRes._composite,
        source: lowRes._quad,
        camera: lowRes._quadCam,
        targetScene: lowRes._quadScene,
        renderTarget
      }
    ];
  }
  get ready() {
    return !this._enabled || this._ready && !this._warming && this._configMatches(this._targetConfig);
  }
  async waitUntilReady({ timeoutMs = 12e4, isCurrent = () => true } = {}) {
    const startedAt = performance.now();
    while (isCurrent()) {
      if (this.ready) return true;
      if (!this._warming && this._enabled && this._compile) this._compileCurrentMaterial();
      const pending = this._pendingCompile?.promise;
      if (pending) await Promise.race([
        pending.catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 32))
      ]);
      else await new Promise((resolve) => setTimeout(resolve, 32));
      if (performance.now() - startedAt > timeoutMs) {
        throw new Error("Final cloud shader did not become ready before the boot timeout");
      }
    }
    return false;
  }
  /** Show/hide the slab for the active world mode (studio only). */
  setInScene(on) {
    this._inScene = !!on;
    if (!this._inScene) this.mesh.visible = false;
  }
  /**
   * @param {object} params engine params (cloud* keys)
   * @param {number} maxHeight terrain height ceiling (unused — kept for API parity)
   * @param {number} boardSize world size of ONE cell (drives noise feature size)
   * @param {object} [perf] centralized performance settings
   * @param {object} [layout] coverage: { extent, radius?, center:{x,z} }.
   *   extent = world span the clouds must cover (union of cells); center =
   *   world-space middle of that span. Defaults to a single origin-centred cell.
   */
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._boardSize = boardSize || this._boardSize;
    const extent = layout.extent || this._boardSize;
    const cx = layout.center?.x ?? 0;
    const cz = layout.center?.z ?? 0;
    this._coverSize = extent;
    this._center = { x: cx, z: cz };
    const config = perf ? { ...params, ...perf } : params;
    const q = resolveCloudQuality(config);
    this._enabled = !!params.cloudsEnabled && !q.disabled;
    const maxDistMult = config.cloudMaxDistance ?? 6;
    this._maxDistance = maxDistMult * extent;
    const u = this.material.uniforms;
    const bottom = params.cloudAltitude ?? 240;
    const thickness = Math.max(20, params.cloudThickness ?? 620);
    const top = bottom + thickness;
    u.uCloudBottom.value = bottom;
    u.uCloudTop.value = top;
    const radius = Math.max(1, layout.radius ?? extent * 0.62);
    u.uCloudRadius.value = radius;
    u.uCloudSquare.value = layout.shape === "square" ? 1 : 0;
    u.uCloudFar.value = extent * 4;
    u.uCloudCenter.value.set(cx, 0, cz);
    u.uOccCenter.value.set(cx, cz);
    u.uOccExtent.value = radius;
    const horiz = radius * 2.1;
    const height = Math.max(1, (top - bottom) * 1.04);
    this.mesh.scale.set(horiz, height, horiz);
    this.mesh.position.set(cx, (bottom + top) * 0.5, cz);
    const fScale = 1 / Math.max(this._boardSize, 1);
    u.uCloudScale.value = (params.cloudScale ?? 2.2) * fScale;
    u.uCloudDetailScale.value = (params.cloudDetailScale ?? 7) * fScale;
    u.uCloudErosionScale.value = (params.cloudErosionScale ?? 15) * fScale;
    u.uCloudVariationOffset.value.fromArray(cloudNoiseOffset(params.cloudNoiseSeed));
    u.uCloudNoiseType.value = resolveCloudNoiseType(params);
    this._occBuiltAt = 0;
    u.uCloudDetailStrength.value = params.cloudDetailStrength ?? 0.35;
    u.uCloudErosionStrength.value = params.cloudErosionStrength ?? 0.3;
    u.uCloudCoverage.value = params.cloudCoverage ?? 0.5;
    u.uCloudSoftness.value = Math.max(0.01, params.cloudSoftness ?? 0.16);
    u.uCloudExtinction.value = (params.cloudDensity ?? 1) * 8 / cloudFormationDepth(thickness);
    u.uCloudLightAbsorption.value = params.cloudLightAbsorption ?? 3;
    u.uCloudShadowStrength.value = params.cloudShadowStrength ?? 0.6;
    u.uCloudScattering.value = params.cloudScatteringStrength ?? 1;
    u.uCloudAtmosphereInfluence.value = params.cloudAtmosphereInfluence ?? 1;
    u.uCloudSunResponse.value = params.cloudSunResponse ?? 1;
    u.uCloudAmbientResponse.value = params.cloudAmbientResponse ?? 1;
    u.uCloudSilverLining.value = params.cloudSilverLining ?? 0.25;
    u.uCloudSelfShadow.value = q.selfShadow ? 1 : 0;
    this._stepLOD = q.stepLOD;
    if (!this._stepLOD) u.uCloudStepScale.value = 1;
    this._baseRenderScale = config.cloudRenderScale ?? 1;
    this.setAdaptiveQuality(this._adaptiveScaleMultiplier, this._adaptiveStepScale);
    if (params.cloudColor) u.uCloudColor.value.setRGB(...params.cloudColor);
    if (params.cloudShadowColor) u.uCloudShadowColor.value.setRGB(...params.cloudShadowColor);
    const wa = (params.cloudWindDir ?? 45) * Math.PI / 180;
    const wspeed = (params.cloudWindSpeed ?? 1) * 0.045;
    this._wind.set(Math.cos(wa), 0, Math.sin(wa)).multiplyScalar(wspeed);
    u.uCloudWind.value.copy(this._wind);
    this._rotSpeed = (params.cloudRotationSpeed ?? 0.35) * 0.01;
    u.uCloudEvolve.value = (params.cloudEvolveSpeed ?? 1) * 0.03;
    const needsRebuild = q.steps !== this._steps || q.lightSteps !== this._lightSteps || q.octaves !== this._octaves || q.detailOctaves !== this._detailOctaves || q.useErosion !== this._useErosion || q.lightMode !== this._lightMode;
    if (needsRebuild) {
      this._targetConfig = {
        steps: q.steps,
        lightSteps: q.lightSteps,
        octaves: q.octaves,
        detailOctaves: q.detailOctaves,
        useErosion: q.useErosion,
        lightMode: q.lightMode
      };
      if (this._ready) {
        this._rebuildMaterial(q.steps, q.lightSteps, q.octaves, q.detailOctaves, q.useErosion, q.lightMode);
      }
    }
    if (this._enabled && !this._ready && !this._warming && this._compile) {
      this._compileCurrentMaterial();
    }
  }
  setLighting(lightingState) {
    applyCloudLightingState(this.material?.uniforms, lightingState);
  }
  setAdaptiveQuality(scaleMultiplier = 1, stepMultiplier = 1) {
    this._adaptiveScaleMultiplier = Math.max(0, Math.min(1, scaleMultiplier));
    this._adaptiveStepScale = Math.max(0.5, Math.min(1, stepMultiplier));
    const scale2 = Math.max(
      0.25,
      Math.min(1, this._baseRenderScale * this._adaptiveScaleMultiplier)
    );
    this._lowRes = scale2 < 0.999 && this._enabled;
    this._lowResPass.scale = scale2;
    this._lowResPass.setMeshLayer(this.mesh, this._lowRes);
  }
  get effectiveRenderScale() {
    return this._lowResPass?.scale ?? 1;
  }
  _configMatches(config) {
    return !!config && config.steps === this._steps && config.lightSteps === this._lightSteps && config.octaves === this._octaves && config.detailOctaves === this._detailOctaves && config.useErosion === this._useErosion && config.lightMode === this._lightMode;
  }
  _upgradeToTargetConfig() {
    const c = this._targetConfig;
    if (!this._ready || this._warming || this._configMatches(c)) return;
    scheduleFrames(() => {
      if (!this._ready || this._warming || this._configMatches(c)) return;
      this._rebuildMaterial(c.steps, c.lightSteps, c.octaves, c.detailOctaves, c.useErosion, c.lightMode);
    }, 1);
  }
  // Compile a material in the background without touching the _ready/_warming
  // gate (used for live rebuilds, where the OLD material stays visible until the
  // new program is ready). Returns a token to detect superseding rebuilds.
  _compileMaterial(material) {
    const token = ++this._compileToken;
    if (!this._compile) return { token, promise: Promise.resolve({ ready: true }) };
    let promise;
    try {
      promise = Promise.resolve(this._compile([material]));
    } catch (e) {
      promise = Promise.reject(e);
    }
    const done = promise.then((result) => {
      if (result?.ready === false || result?.aborted === true) {
        throw new Error("Cloud shader did not become ready");
      }
      return result;
    });
    this._pendingCompile = { material, promise: done };
    const clearPending = () => {
      if (this._pendingCompile?.promise === done) this._pendingCompile = null;
    };
    done.then(clearPending, clearPending);
    return { token, promise: done };
  }
  // Warm the CURRENT material and flip the _ready gate when done (first-enable
  // path — clouds stay hidden until the very first program is compiled so there
  // is no first-frame FXC hang).
  _compileCurrentMaterial() {
    if (!this._compile) {
      this._ready = true;
      this._warming = false;
      return Promise.resolve();
    }
    const material = this.material;
    this._ready = false;
    this._warming = true;
    const { token, promise } = this._compileMaterial(material);
    promise.then(() => {
      if (token === this._compileToken && this.material === material) {
        this._ready = true;
        this._warming = false;
        this._upgradeToTargetConfig();
      }
    }, () => {
      if (token === this._compileToken && this.material === material) {
        this._ready = false;
        this._warming = false;
      }
    });
    return promise;
  }
  _disposeWhenSafe(material, pending) {
    if (!material) return;
    if (pending) pending.then(() => material.dispose(), () => material.dispose());
    else material.dispose();
  }
  /** Point the current material at the occupancy texture (after create/rebuild). */
  _applyOccupancyUniforms() {
    const u = this.material.uniforms;
    if (this._occupancyPass) this._occupancyPass.setUniforms(u);
    if (u.uCloudOccupancy) {
      u.uCloudOccupancy.value = this._occupancyPass?.texture || this._occTex;
    }
  }
  /** Rebuild the planar occupancy grid from the current field params (cheap,
   *  throttled by the caller). */
  _rebuildOccupancy() {
    const u = this.material.uniforms;
    if (this._occupancyPass) {
      this._occupancyPass.render();
      this._occupancyRatio = null;
      this._occupancyUseful = true;
      u.uUseOccupancy.value = 1;
      return;
    }
    const w = u.uCloudWind.value;
    const occupancyRatio = buildOccupancyPlanar(
      this._occData,
      OCC_SIZE$1,
      u.uOccCenter.value.x,
      u.uOccCenter.value.y,
      u.uOccExtent.value,
      u.uCloudBottom.value,
      u.uCloudTop.value,
      {
        scale: u.uCloudScale.value,
        noiseType: u.uCloudNoiseType.value,
        offsetX: u.uCloudVariationOffset.value.x,
        offsetY: u.uCloudVariationOffset.value.y,
        offsetZ: u.uCloudVariationOffset.value.z,
        windX: w.x,
        windY: w.y,
        windZ: w.z,
        time: u.uCloudTime.value,
        rotation: u.uCloudRotation.value,
        coverage: u.uCloudCoverage.value,
        softness: u.uCloudSoftness.value,
        octaves: this._octaves,
        evolve: u.uCloudEvolve.value,
        // conservative upper-bound margin for the detail noise the GPU adds
        boost: (u.uCloudDetailStrength.value || 0) * 0.5 + 0.03
      },
      2,
      this._occScratch
    );
    this._occTex.needsUpdate = true;
    this._occupancyRatio = occupancyRatio;
    this._occupancyUseful = occupancyRatio > 0 && occupancyRatio < 0.78;
    u.uUseOccupancy.value = this._occupancyUseful ? 1 : 0;
  }
  getTerrainShadowState() {
    const u = this.material?.uniforms;
    if (!u) return null;
    return {
      center: u.uOccCenter.value,
      extent: u.uOccExtent.value,
      altitude: (u.uCloudBottom.value + u.uCloudTop.value) * 0.5,
      scale: u.uCloudScale.value,
      coverage: u.uCloudCoverage.value,
      softness: u.uCloudSoftness.value,
      wind: u.uCloudWind.value,
      time: u.uCloudTime.value,
      rotation: u.uCloudRotation.value,
      evolve: u.uCloudEvolve.value
    };
  }
  renderTerrainShadow(sun, tiles) {
    return renderTerrainCloudShadow(this, sun, false, tiles);
  }
  _rebuildMaterial(steps, lightSteps, octaves, detailOctaves, useErosion, lightMode = this._lightMode) {
    this._steps = steps;
    this._lightSteps = lightSteps;
    this._octaves = octaves;
    this._detailOctaves = detailOctaves;
    this._useErosion = useErosion;
    this._lightMode = lightMode;
    const previous = this.material;
    const pendingPrevious = this._pendingCompile?.material === previous ? this._pendingCompile.promise : null;
    const next = createCloudSlabMaterial(
      steps,
      lightSteps,
      octaves,
      detailOctaves,
      useErosion,
      lightMode
    );
    const copyLiveUniforms = () => {
      const a = previous.uniforms, b = next.uniforms;
      for (const k in b) {
        if (!(k in a)) continue;
        const av = a[k].value, bv = b[k].value;
        if (av && av.copy && bv && bv.copy) bv.copy(av);
        else b[k].value = a[k].value;
      }
    };
    copyLiveUniforms();
    if (!this._ready) {
      this.mesh.material = next;
      this.material = next;
      this.mesh.visible = false;
      this._disposeWhenSafe(previous, pendingPrevious);
      this._compileCurrentMaterial();
      return;
    }
    const { token, promise } = this._compileMaterial(next);
    promise.then(() => {
      if (token !== this._compileToken || this.material !== previous) {
        next.dispose();
        return;
      }
      copyLiveUniforms();
      this.mesh.material = next;
      this.material = next;
      this._applyOccupancyUniforms();
      this._disposeWhenSafe(previous, pendingPrevious);
    }, () => next.dispose());
  }
  update(dt, cameraPos, sunDir) {
    if (!this._enabled || !this._inScene || !this._ready) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    const c = this._center || { x: 0, z: 0 };
    const dist = Math.hypot(cameraPos.x - c.x, cameraPos.y, cameraPos.z - c.z);
    this._inRange = dist <= this._maxDistance;
    this.mesh.visible = this._inRange;
    if (!this._inRange) return;
    const u = this.material.uniforms;
    let distanceStepScale = 1;
    if (this._stepLOD && Number.isFinite(this._maxDistance)) {
      const near = this._coverSize || this._boardSize;
      const far = this._maxDistance;
      const f = far > near ? (dist - near) / (far - near) : 0;
      distanceStepScale = Math.max(0.4, Math.min(1, 1 - f * 0.6));
    }
    u.uCloudStepScale.value = distanceStepScale * this._adaptiveStepScale;
    u.uCloudTime.value += dt;
    this._rotation += dt * (this._rotSpeed || 0);
    u.uCloudRotation.value = this._rotation;
    this._syncDomainRebase();
    if (sunDir) u.uCloudSunDir.value.copy(sunDir);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const occupancyInterval = this._occupancyUseful ? 250 : 1e3;
    if (now - this._occBuiltAt > occupancyInterval) {
      this._occBuiltAt = now;
      this._rebuildOccupancy();
    }
  }
  // InfiniteCloudLayer overrides this to keep its camera-local sample domain
  // continuous while the bounded render volume recenters.
  _syncDomainRebase() {
  }
  /** Bind depth produced by the real scene render (no duplicate scene pass). */
  useSceneDepth(depthTexture, camera, baseSize = null) {
    const u = this.material.uniforms;
    if (!this.active || !depthTexture) {
      u.uUseDepth.value = 0;
      return false;
    }
    const size = baseSize || depthTexture.image || {};
    const width = size.x ?? size.width ?? 1;
    const height = size.y ?? size.height ?? 1;
    u.tSceneDepth.value = depthTexture;
    u.uDepthResolution.value.set(width, height);
    u.uProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    u.uViewMatrixInverse.value.copy(camera.matrixWorld);
    u.uUseDepth.value = 1;
    return true;
  }
  renderDepthPrepass(renderer, camera, baseSize = null) {
    if (!this.active) {
      this.material.uniforms.uUseDepth.value = 0;
      return false;
    }
    this._ensureDepthTarget(renderer, baseSize);
    const wasVisible = this.mesh.visible;
    const prevTarget = renderer.getRenderTarget();
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._prevClearColor);
    try {
      this.mesh.visible = false;
      renderer.setRenderTarget(this._depthTarget);
      renderer.setClearColor(0, 1);
      renderer.clear(true, true, true);
      renderer.render(this.scene, camera);
    } finally {
      this.mesh.visible = wasVisible;
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(this._prevClearColor, prevClearAlpha);
    }
    return this.useSceneDepth(this._depthTexture, camera, this._depthTarget);
  }
  /** True while low-res cloud mode is active (mesh lives on the offscreen layer
   *  and is composited rather than drawn inline). The engine uses this to know
   *  it must call compositeLowRes after the main render. */
  get usesLowRes() {
    return this._lowRes && this.active;
  }
  /** Render the clouds into the low-res target (call after renderDepthPrepass,
   *  before the main scene render). Returns true if it ran. */
  renderLowRes(renderer, camera, baseSize = null) {
    if (!this.usesLowRes) return false;
    this._lowResPass.renderCloud(renderer, this.scene, camera, this.mesh, baseSize);
    return true;
  }
  /** Composite the low-res clouds over the current target (call after the main
   *  scene render). */
  compositeLowRes(renderer, sceneDepthTexture = this._depthTexture) {
    if (!this.usesLowRes) return;
    this._lowResPass.composite(renderer, sceneDepthTexture);
  }
  _ensureDepthTarget(renderer, baseSize = null) {
    const size = baseSize || renderer.getDrawingBufferSize(this._depthSize);
    const w = Math.max(1, Math.round(size.x));
    const h = Math.max(1, Math.round(size.y));
    if (this._depthTarget && this._depthTarget.width === w && this._depthTarget.height === h) return;
    if (this._depthTarget) this._depthTarget.dispose();
    this._depthTexture = new THREE.DepthTexture(w, h);
    this._depthTexture.type = THREE.UnsignedIntType;
    this._depthTexture.format = THREE.DepthFormat;
    this._depthTarget = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: this._depthTexture,
      depthBuffer: true,
      stencilBuffer: false
    });
    this._depthTarget.texture.minFilter = THREE.NearestFilter;
    this._depthTarget.texture.magFilter = THREE.NearestFilter;
    this._depthTarget.texture.generateMipmaps = false;
  }
  dispose() {
    this._shadowPass?.dispose();
    if (this._depthTarget) {
      this._depthTarget.dispose();
      this._depthTarget = null;
      this._depthTexture = null;
    }
    if (this._occTex) {
      this._occTex.dispose();
      this._occTex = null;
    }
    if (this._occupancyPass) {
      this._occupancyPass.dispose();
      this._occupancyPass = null;
    }
    if (this._lowResPass) {
      this._lowResPass.dispose();
      this._lowResPass = null;
    }
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh = null;
    this.material = null;
  }
}
class InfiniteCloudLayer extends CloudSlabLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.mesh.name = "infinite-cloud-layer";
    this._chunkSize = Math.max(1, opts.chunkSize || 256);
    this._viewRadius = Math.max(1, opts.viewRadius || 8);
    this._logicalCenter = new THREE.Vector2();
    this._rebaseScratch = new THREE.Vector3();
  }
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._chunkSize = Math.max(1, layout.chunkSize || this._chunkSize);
    this._viewRadius = Math.max(1, layout.viewRadius || this._viewRadius);
    const viewDistance = this._chunkSize * (this._viewRadius + 1);
    const cloudRadius = viewDistance * 1.15;
    const extent = cloudRadius / 0.62;
    super.applyParams(params, maxHeight, boardSize, perf, {
      extent,
      center: { x: this._logicalCenter.x, z: this._logicalCenter.y }
    });
    this._maxDistance = Infinity;
    this.material.uniforms.uCloudFar.value = cloudRadius * 2.5;
    this._syncDomainRebase();
  }
  _recenter(cameraPos) {
    const x = Math.floor(cameraPos.x / this._chunkSize) * this._chunkSize;
    const z = Math.floor(cameraPos.z / this._chunkSize) * this._chunkSize;
    if (x === this._logicalCenter.x && z === this._logicalCenter.y) return false;
    this._logicalCenter.set(x, z);
    this._center = { x, z };
    const u = this.material.uniforms;
    u.uCloudCenter.value.set(x, 0, z);
    u.uOccCenter.value.set(x, z);
    this.mesh.position.x = x;
    this.mesh.position.z = z;
    this._occBuiltAt = 0;
    this._syncDomainRebase();
    return true;
  }
  _syncDomainRebase() {
    const u = this.material?.uniforms;
    if (!u?.uCloudDomainOrigin || !u?.uCloudNoiseOffset) return;
    const x = this._logicalCenter.x;
    const z = this._logicalCenter.y;
    const angle = u.uCloudRotation.value;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const scale2 = u.uCloudScale.value;
    u.uCloudDomainOrigin.value.set(x, 0, z);
    this._rebaseScratch.set(
      c * x + s * z,
      0,
      -s * x + c * z
    ).multiplyScalar(scale2);
    u.uCloudNoiseOffset.value.copy(this._rebaseScratch);
  }
  update(dt, cameraPos, sunDir) {
    this._recenter(cameraPos);
    super.update(dt, cameraPos, sunDir);
  }
}
const VERTEX = (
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
const FRAGMENT = (
  /* glsl */
  `
precision highp float;

${CLOUD_NOISE_GLSL}
${CLOUD_FIELD_GLSL}
${CLOUD_VOLUME_GLSL}

varying vec3 vWorldPos;

// scene-depth occlusion (terrain hides clouds behind it). Active only when a
// depth prepass has populated tSceneDepth (uUseDepth = 1); the analytic inner-
// sphere clamp above already handles the far hemisphere, this adds true relief
// occlusion so clouds no longer show through the surface up close.
uniform sampler2D tSceneDepth;
uniform vec2 uDepthResolution;
uniform mat4 uProjectionMatrixInverse;
uniform mat4 uViewMatrixInverse;
uniform float uDepthBias;
uniform float uUseDepth;

#if defined(CLOUD_CHUNK) && CLOUD_CHUNK > 0
// Per-chunk angular sector: 4 inward planes through the planet origin. The march
// is clipped to dot(N_k, P) >= 0 for every k, so each cube-face cell owns a
// DISJOINT slice of the shell. Back-to-front "over" compositing across the
// chunk meshes (Three sorts transparents by distance) reconstructs exactly the
// single continuous march — no double counting, same visual.
uniform vec3 uCellNormals[4];
#endif

vec3 reconstructWorldPosition(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjectionMatrixInverse * clip;
  view.xyz /= view.w;
  return (uViewMatrixInverse * vec4(view.xyz, 1.0)).xyz;
}

vec3 cl_resolveLighting(vec3 P, vec3 rd, float light, float cloudHeight) {
  vec3 legacyAmbient = uCloudShadowColor * uCloudShadowStrength;
  vec3 legacy = mix(legacyAmbient, uCloudColor, light)
    * (0.55 + 0.45 * uCloudScattering * light);

  float height01 = clamp(cloudHeight, 0.0, 1.0);
  float sunVisibility = cl_sunVisibility(P, height01);
  float shadowAmount = (1.0 - light) * uCloudShadowStrength;
  float shadowedSun = mix(1.0, light, uCloudShadowStrength);
  vec3 shadowTint = mix(vec3(1.0), uCloudShadowColor, shadowAmount);

  vec3 skyAmbient = mix(uCloudAmbientBottom, uCloudAmbientTop, height01);
  skyAmbient += uCloudGroundBounce * (1.0 - height01);

  float sunView = max(dot(rd, normalize(uCloudSunDir)), 0.0);
  float silverLining = pow(sunView, 12.0) * uCloudSilverLining * sunVisibility;
  float phase = 0.65 + 0.35 * uCloudScattering + silverLining;

  vec3 direct = uCloudDirectLight * sunVisibility * shadowedSun
    * uCloudSunResponse * phase;
  vec3 atmospheric = uCloudColor
    * (skyAmbient * uCloudAmbientResponse + direct)
    * shadowTint;

  return mix(legacy, atmospheric, clamp(uCloudAtmosphereInfluence, 0.0, 1.0));
}

// Directional occupancy grid: a small octahedral map (built on the CPU from the
// coverage field, conservative + dilated) telling whether a column/direction
// holds any cloud. A cheap texture lookup lets the march skip the expensive
// density (FBM + worley + self-shadow) over empty sky and reject empty rays
// outright — the freed step budget also concentrates inside real cloud, cutting
// grazing-angle grain.
uniform sampler2D uCloudOccupancy;
uniform float uUseOccupancy;

vec2 octEncode(vec3 n) {
  n /= (abs(n.x) + abs(n.y) + abs(n.z));
  vec2 p = n.xy;
  if (n.z < 0.0) p = (1.0 - abs(p.yx)) * sign(p);
  return p * 0.5 + 0.5;
}

float occAt(vec3 P) {
  return textureLod(uCloudOccupancy, octEncode(normalize(P)), 0.0).r;
}

void main() {
  // planet is centered at the world origin, so camera position IS the ray
  // origin in planet-local space.
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);

  vec2 outer = cl_raySphere(ro, rd, uCloudOuter);
  if (outer.y <= 0.0 || outer.x >= outer.y) discard;   // shell not ahead

  vec2 inner = cl_raySphere(ro, rd, uCloudInner);
  float tStart = max(outer.x, 0.0);
  float tEnd   = outer.y;

  // planet (inner sphere) occludes the far side of the shell
  if (inner.x > 0.0 && inner.x < tEnd) tEnd = inner.x;
  // camera below the shell (on / near the surface): start past the inner exit
  float ro2 = dot(ro, ro);
  if (ro2 < uCloudInner * uCloudInner && inner.y > tStart) tStart = inner.y;

  // Save the pure shell segment BEFORE depth/chunk modifications. The global
  // sampling lattice (stepLen + baseT) is derived from this so every chunk on
  // a ray shares the exact same sample positions — no seam lines.
  float shellStart = tStart;
  float shellEnd   = tEnd;

  // terrain depth occlusion: clamp the marched segment to the opaque scene hit
  if (uUseDepth > 0.5) {
    vec2 depthUv = gl_FragCoord.xy / max(uDepthResolution, vec2(1.0));
    if (depthUv.x >= 0.0 && depthUv.x <= 1.0 && depthUv.y >= 0.0 && depthUv.y <= 1.0) {
      float sceneDepth = texture2D(tSceneDepth, depthUv).x;
      if (sceneDepth < 0.99999) {
        vec3 sceneHit = reconstructWorldPosition(depthUv, sceneDepth);
        float hitT = dot(sceneHit - ro, rd);
        if (hitT > 0.0 && hitT < tEnd) tEnd = hitT - uDepthBias;
      }
    }
  }

  if (tEnd <= tStart) discard;

  // GLOBAL sampling lattice from the PURE shell segment (before depth clamp and
  // chunk clip). This guarantees the lattice is identical for all chunks on a
  // given ray, so back-to-front "over" compositing reconstructs a seamless
  // single march. The depth clamp and chunk clip only narrow the marched range
  // — the step positions themselves never change.
  // ADAPTIVE step spacing: aim for a roughly CONSTANT world-space sample
  // spacing (≈ one shell thickness split into CLOUD_STEPS) regardless of view
  // angle. A near-vertical ray crosses ~one thickness and uses few steps; a
  // grazing ray crosses a long chord and uses the full budget — so both sample
  // at the same fine spacing and the start-offset jitter never stretches into a
  // visible hatch. Long chords are still fully covered (effSteps caps at
  // CLOUD_STEPS, so stepLen never exceeds seg/CLOUD_STEPS — no hard cutoff).
  float shellSpan = max(uCloudOuter - uCloudInner, 1.0);
  float targetStep = shellSpan / float(CLOUD_STEPS) / clamp(uCloudStepScale, 0.05, 1.0);
  float seg = shellEnd - shellStart;
  int effSteps = int(clamp(seg / targetStep, 8.0, float(CLOUD_STEPS)) + 0.5);
  float stepLen = seg / float(effSteps);
  // Stable, ordered start-offset dither (see cl_ign). Spatial only — NO time
  // term — so the sampling lattice is frame-stable: residual banding stays put
  // as a soft gradient instead of crawling as grain when the camera moves.
  float dither = cl_ign(gl_FragCoord.xy);
  float baseT = shellStart + stepLen * dither;

#if defined(CLOUD_CHUNK) && CLOUD_CHUNK > 0
  // clip the marched range to this chunk's angular sector (4 origin planes),
  // keeping stepLen/baseT (the global lattice) unchanged. Add a small overlap
  // margin (chunkEps) to ensure no seams between adjacent chunks due to float precision.
  float chunkEps = 0.05 * stepLen;
  for (int k = 0; k < 4 + uLoopGuard; k++) {
    vec3 N = uCellNormals[k];
    float nro = dot(N, ro);
    float nrd = dot(N, rd);
    if (abs(nrd) < 1e-9) {
      if (nro < 0.0) discard;            // ray runs parallel to and outside the plane
    } else {
      float tp = -nro / nrd;
      if (nrd > 0.0) tStart = max(tStart, tp - chunkEps);
      else           tEnd   = min(tEnd, tp + chunkEps);
    }
  }
  if (tEnd <= tStart) discard;
#endif

  float transmittance = 1.0;
  vec3 scatter = vec3(0.0);

#if defined(CLOUD_CHUNK) && CLOUD_CHUNK > 0
  // chunk mode (experimental): uniform global lattice so adjacent chunks share
  // sample positions. Kept for the opt-in chunked path.
  float n0 = max(0.0, ceil((tStart - baseT) / stepLen));
  float t = baseT + n0 * stepLen;
  for (int i = 0; i < CLOUD_STEPS + uLoopGuard; i++) {
    if (t < tEnd && transmittance > 0.01) {
      vec3 P = ro + rd * t;
      vec2 sampleData = cloudSample(P);
      float dens = sampleData.x;
      if (dens > 0.001) {
        float light = uCloudSelfShadow > 0.5 ? cl_lightTransmittance(P) : 1.0;
        vec3 lit = cl_resolveLighting(P, rd, light, sampleData.y);
        float dT = exp(-dens * stepLen * uCloudExtinction);
        scatter += transmittance * (1.0 - dT) * lit;
        transmittance *= dT;
      }
    }
    t += stepLen;
  }
#else
  // single-shell mode (default): symmetric sampling over the COMPLETE shell
  // interval. The distribution is derived before terrain-depth clamping, so the
  // sampling phase stays stable and the shell never develops depth-edge seams.
  // Occupancy gates expensive density at every shaped sample. Do not reject a
  // complete ray from a few probes or skip an extra interval: on long oblique
  // rays either shortcut can jump over a thin occupied cell and punch a hard
  // hole into the cloud layer.
  for (int i = 0; i < CLOUD_STEPS + uLoopGuard; i++) {
    float sampleIndex = float(i);
    if (sampleIndex < float(effSteps) && transmittance > 0.01) {
      float ta = sampleIndex / float(effSteps);
      float tb = (sampleIndex + 1.0) / float(effSteps);
      float intervalStart = shellStart + seg * ta;
      float stepLength = min(seg * (tb - ta), max(tEnd - intervalStart, 0.0));
      float t = intervalStart + stepLength * 0.5;
      if (t < tEnd && stepLength > 0.0) {
        vec3 P = ro + rd * t;
        float occ = uUseOccupancy > 0.5 ? occAt(P) : 1.0;
        if (occ >= 0.5) {
          vec3 offset = rd * (stepLength * 0.288675);
          vec2 sampleData = cloudSample(P - offset);
          float dens = 0.5 * (sampleData.x + cloudDensity(P + offset));
          if (dens > 0.001) {
            float light = uCloudSelfShadow > 0.5 ? cl_lightTransmittance(P) : 1.0;
            vec3 lit = cl_resolveLighting(P, rd, light, sampleData.y);
            float dT = exp(-dens * stepLength * uCloudExtinction);
            scatter += transmittance * (1.0 - dT) * lit;
            transmittance *= dT;
          }
        }
      }
    }
  }
#endif

  float alpha = 1.0 - transmittance;
  if (alpha < 0.004) discard;

  vec3 col = scatter / max(alpha, 1e-4);   // un-premultiply for normal blending
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, alpha);
}
`
);
function createCloudMaterial(steps = 24, lightSteps = 6, octaves = 5, detailOctaves = 4, useErosion = true, lightMode = 0, chunk = false) {
  const uniforms = {
    uCloudInner: { value: 16240 },
    uCloudOuter: { value: 16860 },
    uCloudCoverage: { value: 0.5 },
    uCloudSoftness: { value: 0.16 },
    uCloudScale: { value: 1 },
    uCloudDetailScale: { value: 3 },
    uCloudDetailStrength: { value: 0.35 },
    uCloudErosionScale: { value: 6 },
    uCloudErosionStrength: { value: 0.3 },
    uCloudExtinction: { value: 0.013 },
    uCloudLightAbsorption: { value: 3 },
    uCloudShadowStrength: { value: 0.6 },
    uCloudScattering: { value: 1 },
    uCloudColor: { value: new THREE.Color(1, 1, 1) },
    uCloudShadowColor: { value: new THREE.Color(0.42, 0.47, 0.6) },
    uCloudDirectLight: { value: new THREE.Color(1, 0.94, 0.82) },
    uCloudAmbientTop: { value: new THREE.Color(0.18, 0.23, 0.31) },
    uCloudAmbientBottom: { value: new THREE.Color(0.13, 0.16, 0.22) },
    uCloudGroundBounce: { value: new THREE.Color(0.05, 0.04, 0.03) },
    uCloudAtmosphereInfluence: { value: 1 },
    uCloudSunResponse: { value: 1 },
    uCloudAmbientResponse: { value: 1 },
    uCloudSilverLining: { value: 0.25 },
    uCloudWind: { value: new THREE.Vector3() },
    uCloudNoiseOffset: { value: new THREE.Vector3() },
    uCloudVariationOffset: { value: new THREE.Vector3() },
    uCloudNoiseType: { value: 0 },
    uCloudDomainOrigin: { value: new THREE.Vector3() },
    uCloudRotation: { value: 0 },
    uCloudTime: { value: 0 },
    uCloudSelfShadow: { value: 1 },
    uCloudSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uCloudStepScale: { value: 1 },
    uCloudEvolve: { value: 0.03 },
    tSceneDepth: { value: null },
    uDepthResolution: { value: new THREE.Vector2(1, 1) },
    uProjectionMatrixInverse: { value: new THREE.Matrix4() },
    uViewMatrixInverse: { value: new THREE.Matrix4() },
    uDepthBias: { value: 2 },
    uUseDepth: { value: 0 },
    uCloudOccupancy: { value: null },
    uUseOccupancy: { value: 0 }
  };
  if (chunk) {
    uniforms.uCellNormals = { value: [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, -1, 0)
    ] };
  }
  return new THREE.ShaderMaterial({
    uniforms,
    defines: {
      CLOUD_STEPS: Math.max(8, Math.round(steps)),
      CLOUD_LIGHT_STEPS: Math.max(1, Math.round(lightSteps)),
      CLOUD_OCTAVES: Math.max(1, Math.round(octaves)),
      CLOUD_DETAIL_OCTAVES: Math.max(0, Math.round(detailOctaves)),
      CLOUD_USE_EROSION: useErosion ? 1 : 0,
      CLOUD_LIGHT_MODE: lightMode ? 1 : 0,
      CLOUD_CHUNK: chunk ? 1 : 0
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // far-side occlusion handled analytically + depth clamp
    side: THREE.BackSide
    // full-disc coverage from inside and outside
  });
}
const OCC_SIZE = 48;
const REFERENCE_PLANET_RADIUS$1 = 16e3;
class PlanetCloudLayer {
  /**
   * @param {THREE.Scene} scene
   * @param {object} opts
   * @param {number} opts.planetRadius
   * @param {(mats: THREE.Material[]) => Promise<void>} [opts.compile] background warmup hook
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.planetRadius = opts.planetRadius || 16e3;
    this._compile = opts.compile || null;
    this._steps = 24;
    this._lightSteps = 6;
    this._octaves = 5;
    this._detailOctaves = 4;
    this._useErosion = true;
    this._lightMode = 0;
    this._stepLOD = false;
    this._adaptiveScaleMultiplier = 1;
    this._adaptiveStepScale = 1;
    this._baseRenderScale = 1;
    this._lowRes = false;
    this._lowResPass = new CloudLowResPass();
    this._enabled = false;
    this._inRange = true;
    this._maxDistance = Infinity;
    this._rotation = 0;
    this._wind = new THREE.Vector3();
    this._lastParams = null;
    this._compileToken = 0;
    this._pendingCompile = null;
    this._depthTarget = null;
    this._depthTexture = null;
    this._depthSize = new THREE.Vector2();
    this._prevClearColor = new THREE.Color();
    this._occData = new Uint8Array(OCC_SIZE * OCC_SIZE);
    this._occScratch = new Uint8Array(OCC_SIZE * OCC_SIZE);
    this._occupancyRatio = 0;
    this._occupancyUseful = true;
    this._occTex = new THREE.DataTexture(this._occData, OCC_SIZE, OCC_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this._occTex.minFilter = THREE.LinearFilter;
    this._occTex.magFilter = THREE.LinearFilter;
    this._occTex.generateMipmaps = false;
    this._occTex.needsUpdate = true;
    this._occBuiltAt = 0;
    this._occupancyPass = null;
    this._renderer = opts.renderer || null;
    this.material = this._createMaterial();
    if (opts.renderer && this._usesOccupancy) {
      this._occupancyPass = new CloudOccupancyPass(
        opts.renderer,
        this.material.uniforms,
        { size: OCC_SIZE, planet: true }
      );
    }
    this._applyOccupancyUniforms();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }
  // Subclass hooks (the realistic renderer swaps the material and has no
  // occupancy grid).
  get _usesOccupancy() {
    return true;
  }
  _createMaterial() {
    return createCloudMaterial(this._steps, this._lightSteps, this._octaves, this._detailOctaves, this._useErosion, this._lightMode);
  }
  /** True when clouds are enabled, in range, and not in the 'off' fallback. */
  get active() {
    return this._enabled && this._inRange;
  }
  /**
   * Push the full cloud param set into the layer. Cheap and idempotent — call
   * it whenever a cloud param changes or the planet radius changes.
   * @param {object} params engine params (with cloud* keys)
   * @param {number} planetRadius
   * @param {object} [perf] centralized performance settings
   */
  applyParams(params, planetRadius, perf) {
    this.planetRadius = planetRadius || this.planetRadius;
    this._lastParams = params;
    const config = perf ? { ...params, ...perf } : params;
    const q = resolveCloudQuality(config);
    this._enabled = !!params.cloudsEnabled && !q.disabled;
    const maxDistMult = config.cloudMaxDistance ?? 6;
    this._maxDistance = maxDistMult * this.planetRadius;
    const u = this.material.uniforms;
    const r = this.planetRadius;
    const radiusScale = r / REFERENCE_PLANET_RADIUS$1;
    const inner = r + (params.cloudAltitude ?? 240) * radiusScale;
    const outer = inner + Math.max(20, (params.cloudThickness ?? 620) * radiusScale);
    u.uCloudInner.value = inner;
    u.uCloudOuter.value = outer;
    this.mesh.scale.setScalar(outer * 1.001);
    const fScale = 1 / r;
    u.uCloudScale.value = (params.cloudScale ?? 2.2) * fScale;
    u.uCloudDetailScale.value = (params.cloudDetailScale ?? 7) * fScale;
    u.uCloudErosionScale.value = (params.cloudErosionScale ?? 15) * fScale;
    u.uCloudVariationOffset.value.fromArray(cloudNoiseOffset(params.cloudNoiseSeed));
    u.uCloudNoiseType.value = resolveCloudNoiseType(params);
    this._occBuiltAt = 0;
    u.uCloudDetailStrength.value = params.cloudDetailStrength ?? 0.35;
    u.uCloudErosionStrength.value = params.cloudErosionStrength ?? 0.3;
    u.uCloudCoverage.value = params.cloudCoverage ?? 0.5;
    u.uCloudSoftness.value = Math.max(0.01, params.cloudSoftness ?? 0.16);
    const thickness = outer - inner;
    u.uCloudExtinction.value = (params.cloudDensity ?? 1) * 8 / cloudFormationDepth(thickness, radiusScale);
    u.uCloudLightAbsorption.value = params.cloudLightAbsorption ?? 3;
    u.uCloudShadowStrength.value = params.cloudShadowStrength ?? 0.6;
    u.uCloudScattering.value = params.cloudScatteringStrength ?? 1;
    u.uCloudAtmosphereInfluence.value = params.cloudAtmosphereInfluence ?? 1;
    u.uCloudSunResponse.value = params.cloudSunResponse ?? 1;
    u.uCloudAmbientResponse.value = params.cloudAmbientResponse ?? 1;
    u.uCloudSilverLining.value = params.cloudSilverLining ?? 0.25;
    u.uCloudSelfShadow.value = q.selfShadow ? 1 : 0;
    this._stepLOD = q.stepLOD;
    if (!this._stepLOD) u.uCloudStepScale.value = 1;
    this._baseRenderScale = config.cloudRenderScale ?? 1;
    this.setAdaptiveQuality(this._adaptiveScaleMultiplier, this._adaptiveStepScale);
    if (params.cloudColor) u.uCloudColor.value.setRGB(...params.cloudColor);
    if (params.cloudShadowColor) u.uCloudShadowColor.value.setRGB(...params.cloudShadowColor);
    const wa = (params.cloudWindDir ?? 45) * Math.PI / 180;
    const wspeed = (params.cloudWindSpeed ?? 1) * 0.045;
    this._wind.set(Math.cos(wa), 0, Math.sin(wa)).multiplyScalar(wspeed);
    u.uCloudWind.value.copy(this._wind);
    this._rotSpeed = (params.cloudRotationSpeed ?? 0.35) * 0.01;
    u.uCloudEvolve.value = (params.cloudEvolveSpeed ?? 1) * 0.03;
    if (q.steps !== this._steps || q.lightSteps !== this._lightSteps || q.octaves !== this._octaves || q.detailOctaves !== this._detailOctaves || q.useErosion !== this._useErosion || q.lightMode !== this._lightMode) {
      this._rebuildMaterial(q.steps, q.lightSteps, q.octaves, q.detailOctaves, q.useErosion, q.lightMode);
    }
  }
  setLighting(lightingState) {
    applyCloudLightingState(this.material?.uniforms, lightingState);
  }
  setAdaptiveQuality(scaleMultiplier = 1, stepMultiplier = 1) {
    this._adaptiveScaleMultiplier = Math.max(0, Math.min(1, scaleMultiplier));
    this._adaptiveStepScale = Math.max(0.5, Math.min(1, stepMultiplier));
    const scale2 = Math.max(
      0.25,
      Math.min(1, this._baseRenderScale * this._adaptiveScaleMultiplier)
    );
    this._lowRes = scale2 < 0.999 && this._enabled;
    this._lowResPass.scale = scale2;
    this._lowResPass.setMeshLayer(this.mesh, this._lowRes);
  }
  get effectiveRenderScale() {
    return this._lowResPass?.scale ?? 1;
  }
  _compileMaterial(material) {
    const token = ++this._compileToken;
    if (!this._compile) return { token, promise: Promise.resolve({ ready: true }) };
    let promise;
    try {
      promise = Promise.resolve(this._compile([material]));
    } catch (e) {
      promise = Promise.reject(e);
    }
    const done = promise.then((result) => {
      if (result?.ready === false || result?.aborted === true) {
        throw new Error("Planet cloud shader did not become ready");
      }
      return result;
    });
    this._pendingCompile = { material, promise: done };
    const clearPending = () => {
      if (this._pendingCompile?.promise === done) this._pendingCompile = null;
    };
    done.then(clearPending, clearPending);
    return { token, promise: done };
  }
  _compileCurrentMaterial() {
    return this._compileMaterial(this.material).promise;
  }
  warmup() {
    if (this._pendingCompile) return this._pendingCompile.promise;
    return this._compileCurrentMaterial();
  }
  _disposeWhenSafe(material, pending) {
    if (!material) return;
    if (pending) pending.then(() => material.dispose(), () => material.dispose());
    else material.dispose();
  }
  /** Point the current material at the occupancy texture (after create/rebuild). */
  _applyOccupancyUniforms() {
    const u = this.material.uniforms;
    if (this._occupancyPass) this._occupancyPass.setUniforms(u);
    if (u.uCloudOccupancy) {
      u.uCloudOccupancy.value = this._occupancyPass?.texture || this._occTex;
    }
  }
  /** Rebuild the directional occupancy grid from the current field params. Cheap
   *  (one FBM sample per texel of a 48² map) and throttled by the caller. */
  _rebuildOccupancy() {
    const u = this.material.uniforms;
    if (this._occupancyPass) {
      this._occupancyPass.render();
      this._occupancyRatio = null;
      this._occupancyUseful = true;
      u.uUseOccupancy.value = 1;
      return;
    }
    const inner = u.uCloudInner.value, outer = u.uCloudOuter.value;
    const w = u.uCloudWind.value;
    const occupancyRatio = buildOccupancyOctahedral(this._occData, OCC_SIZE, inner, outer, {
      scale: u.uCloudScale.value,
      noiseType: u.uCloudNoiseType.value,
      offsetX: u.uCloudVariationOffset.value.x,
      offsetY: u.uCloudVariationOffset.value.y,
      offsetZ: u.uCloudVariationOffset.value.z,
      windX: w.x,
      windY: w.y,
      windZ: w.z,
      time: u.uCloudTime.value,
      rotation: u.uCloudRotation.value,
      coverage: u.uCloudCoverage.value,
      softness: u.uCloudSoftness.value,
      octaves: this._octaves,
      evolve: u.uCloudEvolve.value,
      // conservative upper-bound margin for the detail noise the GPU adds
      boost: (u.uCloudDetailStrength.value || 0) * 0.5 + 0.03
    }, 2, this._occScratch);
    this._occTex.needsUpdate = true;
    this._occupancyRatio = occupancyRatio;
    this._occupancyUseful = occupancyRatio > 0 && occupancyRatio < 0.78;
    u.uUseOccupancy.value = this._occupancyUseful ? 1 : 0;
  }
  /** Swap the cloud material for a new step count (compile-time #define). */
  _rebuildMaterial(steps, lightSteps, octaves, detailOctaves, useErosion, lightMode = this._lightMode) {
    this._steps = steps;
    this._lightSteps = lightSteps;
    this._octaves = octaves;
    this._detailOctaves = detailOctaves;
    this._useErosion = useErosion;
    this._lightMode = lightMode;
    const previous = this.material;
    const pendingPrevious = this._pendingCompile?.material === previous ? this._pendingCompile.promise : null;
    const next = createCloudMaterial(steps, lightSteps, octaves, detailOctaves, useErosion, lightMode);
    const copyLiveUniforms = () => {
      const a = previous.uniforms, b = next.uniforms;
      for (const k in b) {
        if (!(k in a)) continue;
        const av = a[k].value, bv = b[k].value;
        if (av && av.copy && bv && bv.copy) bv.copy(av);
        else b[k].value = a[k].value;
      }
    };
    copyLiveUniforms();
    const { token, promise } = this._compileMaterial(next);
    promise.then(() => {
      if (token !== this._compileToken || this.material !== previous) {
        next.dispose();
        return;
      }
      copyLiveUniforms();
      this.mesh.material = next;
      this.material = next;
      this._applyOccupancyUniforms();
      this._disposeWhenSafe(previous, pendingPrevious);
    }, () => next.dispose());
  }
  /** Per-frame: advance animation, refresh sun + camera-distance culling. */
  update(dt, cameraPos, sunDir) {
    if (!this._enabled) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    const dist = cameraPos.length();
    this._inRange = dist <= this._maxDistance;
    this.mesh.visible = this._inRange;
    if (!this._inRange) return;
    const u = this.material.uniforms;
    let distanceStepScale = 1;
    if (this._stepLOD && Number.isFinite(this._maxDistance)) {
      const near = this.planetRadius;
      const far = this._maxDistance;
      const f = far > near ? (dist - near) / (far - near) : 0;
      distanceStepScale = Math.max(0.4, Math.min(1, 1 - f * 0.6));
    }
    u.uCloudStepScale.value = distanceStepScale * this._adaptiveStepScale;
    u.uCloudTime.value += dt;
    this._rotation += dt * (this._rotSpeed || 0);
    u.uCloudRotation.value = this._rotation;
    if (sunDir) u.uCloudSunDir.value.copy(sunDir);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const occupancyInterval = this._occupancyUseful ? 250 : 1e3;
    if (now - this._occBuiltAt > occupancyInterval) {
      this._occBuiltAt = now;
      this._rebuildOccupancy();
    }
  }
  /** Bind depth produced by the real scene render (no duplicate scene pass). */
  useSceneDepth(depthTexture, camera, baseSize = null) {
    const u = this.material.uniforms;
    if (!this.active || !depthTexture) {
      u.uUseDepth.value = 0;
      return false;
    }
    const size = baseSize || depthTexture.image || {};
    const width = size.x ?? size.width ?? 1;
    const height = size.y ?? size.height ?? 1;
    u.tSceneDepth.value = depthTexture;
    u.uDepthResolution.value.set(width, height);
    u.uProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    u.uViewMatrixInverse.value.copy(camera.matrixWorld);
    u.uUseDepth.value = 1;
    return true;
  }
  /** Render the opaque scene depth (clouds hidden) so the cloud march can clamp
   *  to the terrain — fixes clouds showing through the surface up close. Mirrors
   *  CloudSlabLayer.renderDepthPrepass. Call once per frame before the main render. */
  renderDepthPrepass(renderer, camera, baseSize = null) {
    if (!this.active) {
      this.material.uniforms.uUseDepth.value = 0;
      return false;
    }
    this._ensureDepthTarget(renderer, baseSize);
    const wasVisible = this.mesh.visible;
    const prevTarget = renderer.getRenderTarget();
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._prevClearColor);
    try {
      this.mesh.visible = false;
      renderer.setRenderTarget(this._depthTarget);
      renderer.setClearColor(0, 1);
      renderer.clear(true, true, true);
      renderer.render(this.scene, camera);
    } finally {
      this.mesh.visible = wasVisible;
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(this._prevClearColor, prevClearAlpha);
    }
    return this.useSceneDepth(this._depthTexture, camera, this._depthTarget);
  }
  /** True while low-res cloud mode is active (mesh drawn offscreen + composited). */
  get usesLowRes() {
    return this._lowRes && this.active && this._inRange;
  }
  /** March the clouds into the low-res target (after renderDepthPrepass, before
   *  the main scene render). */
  renderLowRes(renderer, camera, baseSize = null) {
    if (!this.usesLowRes) return false;
    this._lowResPass.renderCloud(renderer, this.scene, camera, this.mesh, baseSize);
    return true;
  }
  /** Composite the low-res clouds over the current target (after the main render). */
  compositeLowRes(renderer, sceneDepthTexture = this._depthTexture) {
    if (!this.usesLowRes) return;
    this._lowResPass.composite(renderer, sceneDepthTexture);
  }
  _ensureDepthTarget(renderer, baseSize = null) {
    const size = baseSize || renderer.getDrawingBufferSize(this._depthSize);
    const w = Math.max(1, Math.round(size.x));
    const h = Math.max(1, Math.round(size.y));
    if (this._depthTarget && this._depthTarget.width === w && this._depthTarget.height === h) return;
    if (this._depthTarget) this._depthTarget.dispose();
    this._depthTexture = new THREE.DepthTexture(w, h);
    this._depthTexture.type = THREE.UnsignedIntType;
    this._depthTexture.format = THREE.DepthFormat;
    this._depthTarget = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: this._depthTexture,
      depthBuffer: true,
      stencilBuffer: false
    });
    this._depthTarget.texture.minFilter = THREE.NearestFilter;
    this._depthTarget.texture.magFilter = THREE.NearestFilter;
    this._depthTarget.texture.generateMipmaps = false;
  }
  renderTerrainShadow(sun, tiles) {
    return renderTerrainCloudShadow(this, sun, true, tiles);
  }
  dispose() {
    this._shadowPass?.dispose();
    if (this._depthTarget) {
      this._depthTarget.dispose();
      this._depthTarget = null;
      this._depthTexture = null;
    }
    if (this._occTex) {
      this._occTex.dispose();
      this._occTex = null;
    }
    if (this._occupancyPass) {
      this._occupancyPass.dispose();
      this._occupancyPass = null;
    }
    if (this._lowResPass) {
      this._lowResPass.dispose();
      this._lowResPass = null;
    }
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh = null;
    this.material = null;
  }
}
const NOISE_SIZE = 64;
const WEATHER_STEP = 4e-3;
const WEATHER_SIZE = 512;
const WEATHER_TARGET = {
  type: THREE.UnsignedByteType,
  format: THREE.RGFormat,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  wrapS: THREE.ClampToEdgeWrapping,
  wrapT: THREE.ClampToEdgeWrapping,
  depthBuffer: false,
  stencilBuffer: false,
  generateMipmaps: false
};
const FULLSCREEN_VERTEX$1 = (
  /* glsl */
  `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
function screenMaterial(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX$1,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending
  });
}
class Blitter {
  constructor() {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
  }
  blit(renderer, material, target, layer = 0) {
    this.quad.material = material;
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.quad.geometry.dispose();
  }
}
function withBakeState$1(renderer, fn) {
  const prevTarget = renderer.getRenderTarget();
  const prevFace = renderer.getActiveCubeFace?.() ?? 0;
  const prevMip = renderer.getActiveMipmapLevel?.() ?? 0;
  const prevAutoClear = renderer.autoClear;
  const prevXr = renderer.xr?.enabled;
  try {
    renderer.autoClear = false;
    if (renderer.xr) renderer.xr.enabled = false;
    fn();
  } finally {
    renderer.setRenderTarget(prevTarget, prevFace, prevMip);
    renderer.autoClear = prevAutoClear;
    if (renderer.xr) renderer.xr.enabled = prevXr;
  }
}
const _shared$1 = /* @__PURE__ */ new WeakMap();
const _owners$1 = /* @__PURE__ */ new WeakMap();
function retainRealisticNoiseVolumes(renderer) {
  if (!renderer) return () => {
  };
  _owners$1.set(renderer, (_owners$1.get(renderer) || 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (_owners$1.get(renderer) || 1) - 1;
    if (count > 0) {
      _owners$1.set(renderer, count);
      return;
    }
    _owners$1.delete(renderer);
    const entry = _shared$1.get(renderer);
    if (entry) {
      entry.material.dispose();
      entry.noiseRT.dispose();
      entry.erosionRT.dispose();
      entry.blitter.dispose();
      _shared$1.delete(renderer);
    }
  };
}
function noiseEntry(renderer) {
  let entry = _shared$1.get(renderer);
  if (!entry) {
    const volume = (format) => {
      const rt = new THREE.WebGL3DRenderTarget(NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, { depthBuffer: false });
      const t = rt.texture;
      t.format = format;
      t.type = THREE.UnsignedByteType;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
      t.generateMipmaps = false;
      return rt;
    };
    entry = {
      noiseRT: volume(THREE.RGFormat),
      erosionRT: volume(THREE.RedFormat),
      baked: false,
      material: screenMaterial(NOISE_VOLUME_FRAGMENT, {
        uLayer: { value: 0 },
        uSize: { value: NOISE_SIZE }
      }),
      blitter: new Blitter()
    };
    _shared$1.set(renderer, entry);
  }
  return entry;
}
function realisticNoisePreparationPass(renderer) {
  const entry = noiseEntry(renderer);
  return {
    material: entry.material,
    source: entry.blitter.quad,
    camera: entry.blitter.camera,
    targetScene: entry.blitter.scene,
    renderTarget: entry.noiseRT
  };
}
function getRealisticNoiseVolumes(renderer) {
  const entry = noiseEntry(renderer);
  if (!entry.baked) {
    const mat = entry.material;
    withBakeState$1(renderer, () => {
      for (const rt of [entry.noiseRT, entry.erosionRT]) {
        for (let layer = 0; layer < NOISE_SIZE; layer++) {
          mat.uniforms.uLayer.value = layer;
          entry.blitter.blit(renderer, mat, rt, layer);
        }
      }
    });
    entry.baked = true;
  }
  return { noise: entry.noiseRT.texture, erosion: entry.erosionRT.texture, blitter: entry.blitter };
}
function seedOffset(seed = 0) {
  let s = Number(seed) >>> 0 || 1;
  const next = () => {
    s = s + 1831565813 >>> 0;
    let t = s;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return new THREE.Vector3(next() * 100 - 50, next() * 100 - 50, next() * 100 - 50);
}
class WeatherKeyframes {
  constructor(count) {
    this.count = count;
    this.dirty = true;
    this._a = 0;
    this._b = 0;
    this._c = 1;
    this._tA = 0;
    this._tB = 0;
    this._tC = 0;
    this._shown = 0;
    this._prev = 0;
  }
  start(wt) {
    this._b = this._a;
    this._tA = this._tB = wt;
    this._shown = this._prev = wt;
    this.dirty = false;
    this.queue();
  }
  queue() {
    this._c = [0, 1, 2].find((i) => i !== this._a && i !== this._b);
    this._tC = this._tB + WEATHER_STEP;
    this.pending = true;
  }
  advance(wt) {
    const dw = Math.max(0, wt - this._prev);
    this._prev = wt;
    const behind = wt - this._shown > dw;
    this._shown = Math.min(this._shown + dw * (behind ? 1.5 : 1), wt, this._tB);
    if (this._shown >= this._tB && !this.pending) {
      this._a = this._b;
      this._tA = this._tB;
      this._b = this._c;
      this._tB = this._tC;
      this.queue();
    }
    const span = this._tB - this._tA;
    return span > 0 ? THREE.MathUtils.clamp((this._shown - this._tA) / span, 0, 1) : 0;
  }
  get late() {
    return this._prev - this._tB > WEATHER_STEP * 0.5;
  }
}
class CubeWeatherField {
  constructor(size = WEATHER_SIZE) {
    this.size = size;
    this.targets = [0, 1, 2].map(() => new THREE.WebGLCubeRenderTarget(size, WEATHER_TARGET));
    this.keys = new WeatherKeyframes(3);
    this._face = 0;
    this._initFace = 0;
    this.material = screenMaterial(WEATHER_CUBE_FRAGMENT, {
      uSeedOffset: { value: new THREE.Vector3() },
      uWeatherTime: { value: 0 },
      uFaceSize: { value: size },
      uFace: { value: 0 },
      uCloudScale: { value: 3.2 },
      uLoopGuard: { value: 0 }
    });
    this.blend = 0;
  }
  /** Re-bake from scratch when the seed or system scale changes. */
  configure(scale2, seedVec) {
    const u = this.material.uniforms;
    if (u.uCloudScale.value === scale2 && u.uSeedOffset.value.equals(seedVec)) return;
    u.uCloudScale.value = scale2;
    u.uSeedOffset.value.copy(seedVec);
    this.keys.dirty = true;
    this._initFace = 0;
  }
  _bakeFace(renderer, blitter, idx, time, face) {
    const u = this.material.uniforms;
    u.uWeatherTime.value = time;
    u.uFace.value = face;
    blitter.blit(renderer, this.material, this.targets[idx], face);
  }
  update(renderer, blitter, wt) {
    const k = this.keys;
    withBakeState$1(renderer, () => {
      if (k.dirty) {
        for (; this._initFace < 6; this._initFace++) this._bakeFace(renderer, blitter, k._a, wt, this._initFace);
        this._initFace = 0;
        k.start(wt);
        this._face = 0;
      }
      if (k.pending) {
        do {
          this._bakeFace(renderer, blitter, k._c, k._tC, this._face);
        } while (++this._face < 6 && k.late);
        if (this._face >= 6) {
          this._face = 0;
          k.pending = false;
        }
      }
    });
    this.blend = k.advance(wt);
  }
  get current() {
    return this.targets[this.keys._a].texture;
  }
  get next() {
    return this.targets[this.keys._b].texture;
  }
  dispose() {
    for (const rt of this.targets) rt.dispose();
    this.material.dispose();
  }
}
class FlatWeatherField {
  constructor(size = WEATHER_SIZE) {
    this.size = size;
    this.targets = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(size, size, WEATHER_TARGET));
    this.keys = new WeatherKeyframes(3);
    this.center = new THREE.Vector2(Infinity, Infinity);
    this.half = 1;
    this.material = screenMaterial(WEATHER_FLAT_FRAGMENT, {
      uSeedOffset: { value: new THREE.Vector3() },
      uWeatherTime: { value: 0 },
      uFaceSize: { value: size },
      uWindowCenter: { value: new THREE.Vector2() },
      uWindowHalf: { value: 1 },
      uCloudScale: { value: 1e-3 },
      uLoopGuard: { value: 0 }
    });
    this.blend = 0;
  }
  configure(scale2, seedVec) {
    const u = this.material.uniforms;
    if (u.uCloudScale.value === scale2 && u.uSeedOffset.value.equals(seedVec)) return;
    u.uCloudScale.value = scale2;
    u.uSeedOffset.value.copy(seedVec);
    this.keys.dirty = true;
  }
  _bake(renderer, blitter, idx, time) {
    const u = this.material.uniforms;
    u.uWeatherTime.value = time;
    u.uWindowCenter.value.copy(this.center);
    u.uWindowHalf.value = this.half;
    blitter.blit(renderer, this.material, this.targets[idx]);
  }
  /**
   * @param {THREE.Vector2} want field-space point the window must cover
   * @param {number} half window half width (world units)
   */
  update(renderer, blitter, wt, want, half) {
    const k = this.keys;
    const moved = Math.abs(want.x - this.center.x) > this.half * 0.18 || Math.abs(want.y - this.center.y) > this.half * 0.18 || Math.abs(half - this.half) > this.half * 0.05;
    withBakeState$1(renderer, () => {
      if (moved) {
        this.center.copy(want);
        this.half = half;
        if (!k.dirty) {
          this._bake(renderer, blitter, k._a, k._tA);
          if (k._b !== k._a) this._bake(renderer, blitter, k._b, k._tB);
          k.pending = true;
        }
      }
      if (k.dirty) {
        this._bake(renderer, blitter, k._a, wt);
        k.start(wt);
      }
      if (k.pending) {
        this._bake(renderer, blitter, k._c, k._tC);
        k.pending = false;
      }
    });
    this.blend = k.advance(wt);
  }
  get current() {
    return this.targets[this.keys._a].texture;
  }
  get next() {
    return this.targets[this.keys._b].texture;
  }
  dispose() {
    for (const rt of this.targets) rt.dispose();
    this.material.dispose();
  }
}
const SUN_E = 6;
const SKY_GAIN = 1.2;
const REFERENCE_PLANET_RADIUS = 16e3;
const _v2 = new THREE.Vector2();
function param$1(params, key) {
  return params[key] ?? CLOUD_DEFAULT_PARAMS[key];
}
function applyFormationFrequencies(u, params, billow, cellSpan) {
  const systemFrequency = Math.max(0.1, param$1(params, "cloudSystemScale")) / CLOUD_DEFAULT_PARAMS.cloudSystemScale;
  const billowSize = Math.max(0.1, param$1(params, "cloudBillowSize"));
  u.uCloudShapeFreq.value = systemFrequency / (billow * 1.6 * billowSize);
  u.uCloudDetailFreq.value = u.uCloudShapeFreq.value * 4.1;
  u.uCloudCellFreq.value = 0.33 * systemFrequency / (cellSpan * billowSize);
}
function createRealisticCloudMaterial({ planet = false } = {}) {
  const uniforms = {
    uLoopGuard: { value: 0 },
    uCloudNoise: { value: null },
    uCloudErosion: { value: null },
    uWeatherMap: { value: null },
    uWeatherMapNext: { value: null },
    uWeatherBlend: { value: 0 },
    uCloudShapeFreq: { value: 1e-3 },
    uCloudDetailFreq: { value: 4e-3 },
    uCloudCellFreq: { value: 3e-4 },
    uCloudWind: { value: new THREE.Vector3() },
    uCloudVariationOffset: { value: new THREE.Vector3() },
    uCloudNoiseType: { value: 0 },
    uCloudCoverage: { value: 0.5 },
    uCloudSoftness: { value: 0.18 },
    uCloudDensity: { value: 0.8 },
    uCloudDetail: { value: 0.7 },
    uCloudTowering: { value: 0.55 },
    uCloudShear: { value: 0 },
    uCloudBottom: { value: 240 },
    uCloudTop: { value: 860 },
    uCloudSilver: { value: 1 },
    uCloudColor: { value: new THREE.Vector3(1, 1, 1) },
    uCloudSkyTint: { value: new THREE.Vector3(0.78, 0.84, 0.95) },
    uCloudSteps: { value: 64 },
    uExposure: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uSunLight: { value: new THREE.Vector3(SUN_E, SUN_E * 0.94, SUN_E * 0.82) },
    uSkyTop: { value: new THREE.Vector3(0.22, 0.28, 0.37) },
    uSkyBottom: { value: new THREE.Vector3(0.16, 0.19, 0.26) },
    tSceneDepth: { value: null },
    uDepthResolution: { value: new THREE.Vector2(1, 1) },
    uProjectionMatrixInverse: { value: new THREE.Matrix4() },
    uViewMatrixInverse: { value: new THREE.Matrix4() },
    uDepthBias: { value: 2 },
    uUseDepth: { value: 0 }
  };
  if (planet) {
    uniforms.uCloudRotCS = { value: new THREE.Vector2(1, 0) };
    uniforms.uGroundRadius = { value: REFERENCE_PLANET_RADIUS };
  } else {
    uniforms.uFieldShift = { value: new THREE.Vector2() };
    uniforms.uWeatherCenter = { value: new THREE.Vector2() };
    uniforms.uWeatherInvSpan = { value: 1e-3 };
    uniforms.uWeatherSize = { value: WEATHER_SIZE };
    uniforms.uShearDir = { value: new THREE.Vector2(1, 0) };
    uniforms.uCloudCenter = { value: new THREE.Vector2() };
    uniforms.uCloudRadius = { value: 1500 };
    uniforms.uCloudSquare = { value: 0 };
    uniforms.uCloudFar = { value: 9e3 };
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: planet ? { CLOUD_PLANET: 1 } : {},
    vertexShader: REALISTIC_CLOUD_VERTEX,
    fragmentShader: REALISTIC_CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // occlusion comes from tSceneDepth per pixel
    side: THREE.BackSide
    // the bounding mesh's far faces cover the volume
  });
  material.name = planet ? "clouds.realistic.planet" : "clouds.realistic.flat";
  return material;
}
function applyRealisticLighting(u, state) {
  if (!u || !state) return;
  const d = state.sunDirection;
  if (d) u.uSunDir.value.set(d[0], d[1], d[2]).normalize();
  const sun = state.directLightColor;
  if (sun) u.uSunLight.value.set(sun[0] * SUN_E, sun[1] * SUN_E, sun[2] * SUN_E);
  const top = state.ambientTopColor;
  const bottom = state.ambientBottomColor;
  if (top) u.uSkyTop.value.set(top[0] * SKY_GAIN, top[1] * SKY_GAIN, top[2] * SKY_GAIN);
  if (bottom) u.uSkyBottom.value.set(bottom[0] * SKY_GAIN, bottom[1] * SKY_GAIN, bottom[2] * SKY_GAIN);
}
function applySharedParams(u, params, config, q) {
  u.uCloudVariationOffset.value.fromArray(cloudNoiseOffset(params.cloudNoiseSeed));
  u.uCloudNoiseType.value = resolveCloudNoiseType(params);
  u.uCloudCoverage.value = param$1(params, "cloudCoverage");
  u.uCloudSoftness.value = Math.max(0.01, param$1(params, "cloudSoftness"));
  u.uCloudDensity.value = param$1(params, "cloudDensity");
  u.uCloudDetail.value = param$1(params, "cloudErosion");
  u.uCloudTowering.value = param$1(params, "cloudTowering");
  u.uCloudSilver.value = param$1(params, "cloudForwardScatter");
  u.uCloudColor.value.fromArray(param$1(params, "cloudColor"));
  u.uCloudSkyTint.value.fromArray(param$1(params, "cloudSkyTint"));
  u.uExposure.value = param$1(params, "cloudExposure");
  let steps = config.cloudRealisticSteps ?? 64;
  if (config.cloudFallback === "lite") steps = Math.min(steps, 32);
  return Math.max(12, Math.min(REALISTIC_MAX_STEPS, steps)) * (q.disabled ? 0 : 1);
}
function applyLayerDepth(u, steps, thickness, formationDepth) {
  const depthRatio = Math.max(1, thickness / Math.max(formationDepth, 1e-3));
  u.uCloudDensity.value *= depthRatio;
  return Math.min(REALISTIC_MAX_STEPS, steps * Math.min(depthRatio, 2));
}
class RealisticCloudSlabLayer extends CloudSlabLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.renderMode = "realistic";
    this._releaseNoiseVolumes = retainRealisticNoiseVolumes(opts.renderer);
    this._lowResPass.smooth = true;
    this._weather = new FlatWeatherField();
    this._fieldShift = new THREE.Vector2();
    this._windDir = new THREE.Vector2(1, 0);
    this._windSpeed = 0;
    this._noiseWind = new THREE.Vector3();
    this._noiseWindRate = new THREE.Vector3();
    this._weatherTime = 0;
    this._weatherRate = 0;
    this._weatherScale = 1e-3;
    this._seed = new THREE.Vector3();
    this._windowHalf = 1;
    this._baseSteps = 64;
  }
  preparationPasses(renderTarget = null) {
    const noise = realisticNoisePreparationPass(this._renderer);
    return [
      ...super.preparationPasses(renderTarget),
      noise,
      { ...noise, material: this._weather.material, renderTarget: this._weather.targets[0] }
    ];
  }
  // The camera pipeline keys its target on this. Asking for scene depth from
  // the moment the layer is enabled (not only once its program is linked)
  // keeps the target stable while a mode transition compiles the program.
  get wantsSceneDepth() {
    return this._enabled && this._inScene && this._inRange;
  }
  get _usesOccupancy() {
    return false;
  }
  _createMaterial() {
    return createRealisticCloudMaterial({ planet: false });
  }
  _applyOccupancyUniforms() {
  }
  _rebuildOccupancy() {
  }
  getTerrainShadowState() {
    return this._shadowPass?.state ?? null;
  }
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._boardSize = boardSize || this._boardSize;
    const extent = layout.extent || this._boardSize;
    const cx = layout.center?.x ?? 0;
    const cz = layout.center?.z ?? 0;
    this._coverSize = extent;
    this._center = { x: cx, z: cz };
    const config = perf ? { ...params, ...perf } : params;
    const q = resolveCloudQuality(config);
    this._enabled = !!params.cloudsEnabled && !q.disabled;
    this._maxDistance = (config.cloudMaxDistance ?? 6) * extent;
    const u = this.material.uniforms;
    const bottom = param$1(params, "cloudAltitude");
    const thickness = Math.max(20, param$1(params, "cloudThickness"));
    const top = bottom + thickness;
    u.uCloudBottom.value = bottom;
    u.uCloudTop.value = top;
    const radius = Math.max(1, layout.radius ?? extent * 0.62);
    u.uCloudRadius.value = radius;
    u.uCloudSquare.value = layout.shape === "square" ? 1 : 0;
    u.uCloudFar.value = extent * 4;
    u.uCloudCenter.value.set(cx, cz);
    const horiz = radius * 2.1;
    this.mesh.scale.set(horiz, Math.max(1, thickness * 1.04), horiz);
    this.mesh.position.set(cx, (bottom + top) * 0.5, cz);
    const board = Math.max(this._boardSize, 1);
    const formationDepth = cloudFormationDepth(thickness);
    const billow = Math.sqrt(formationDepth * board * 0.3);
    applyFormationFrequencies(u, params, billow, formationDepth * 3.2);
    u.uCloudShear.value = param$1(params, "cloudShear") * thickness * 2.2;
    this._baseSteps = applyLayerDepth(
      u,
      applySharedParams(u, params, config, q),
      thickness,
      formationDepth
    );
    const systemScale = param$1(params, "cloudSystemScale");
    const weatherFrequency = Math.max(1, systemScale / CLOUD_DEFAULT_PARAMS.cloudSystemScale);
    const minimumWeatherFrequency = 2 * systemScale / CLOUD_DEFAULT_PARAMS.cloudSystemScale;
    this._weatherScale = Math.max(
      systemScale * weatherFrequency * weatherFrequency / 34,
      minimumWeatherFrequency
    ) / board;
    this._seed.copy(seedOffset(params.seed ?? 0)).add(u.uCloudVariationOffset.value);
    this._windowHalf = radius * 1.3 + u.uCloudShear.value;
    const wa = param$1(params, "cloudWindDir") * Math.PI / 180;
    const windSpeed = param$1(params, "cloudWindSpeed");
    this._windDir.set(Math.cos(wa), Math.sin(wa));
    u.uShearDir.value.copy(this._windDir);
    this._windSpeed = windSpeed * board * 0.02;
    this._noiseWindRate.set(1, 0.3, -0.6).multiplyScalar(windSpeed * 4e-3);
    this._weatherRate = param$1(params, "cloudEvolveSpeed") * 21e-4;
    this._baseRenderScale = config.cloudRenderScale ?? 1;
    this.setAdaptiveQuality(this._adaptiveScaleMultiplier, this._adaptiveStepScale);
    if (this._enabled && !this._ready && !this._warming && this._compile) {
      this._compileCurrentMaterial();
    }
  }
  setLighting(lightingState) {
    applyRealisticLighting(this.material?.uniforms, lightingState);
  }
  update(dt, cameraPos, sunDir) {
    if (!this._enabled || !this._inScene || !this._ready || !this._renderer) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    const c = this._center || { x: 0, z: 0 };
    const dist = Math.hypot(cameraPos.x - c.x, cameraPos.y, cameraPos.z - c.z);
    this._inRange = dist <= this._maxDistance;
    this.mesh.visible = this._inRange;
    if (!this._inRange) return;
    const u = this.material.uniforms;
    const vols = getRealisticNoiseVolumes(this._renderer);
    u.uCloudNoise.value = vols.noise;
    u.uCloudErosion.value = vols.erosion;
    this._fieldShift.addScaledVector(this._windDir, dt * this._windSpeed);
    u.uFieldShift.value.copy(this._fieldShift);
    this._noiseWind.addScaledVector(this._noiseWindRate, dt);
    u.uCloudWind.value.copy(this._noiseWind);
    this._weatherTime += dt * this._weatherRate;
    _v2.set(c.x - this._fieldShift.x, c.z - this._fieldShift.y);
    this._weather.configure(this._weatherScale, this._seed);
    this._weather.update(this._renderer, vols.blitter, this._weatherTime, _v2, this._windowHalf);
    u.uWeatherMap.value = this._weather.current;
    u.uWeatherMapNext.value = this._weather.next;
    u.uWeatherBlend.value = this._weather.blend;
    u.uWeatherCenter.value.copy(this._weather.center);
    u.uWeatherInvSpan.value = 1 / (2 * this._weather.half);
    u.uCloudSteps.value = this._baseSteps * this._adaptiveStepScale;
    if (sunDir) u.uSunDir.value.copy(sunDir).normalize();
  }
  dispose() {
    this._releaseNoiseVolumes?.();
    this._weather?.dispose();
    this._weather = null;
    super.dispose();
  }
}
class RealisticInfiniteCloudLayer extends RealisticCloudSlabLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.mesh.name = "infinite-cloud-layer";
    this._chunkSize = Math.max(1, opts.chunkSize || 256);
    this._viewRadius = Math.max(1, opts.viewRadius || 8);
    this._logicalCenter = new THREE.Vector2();
  }
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._chunkSize = Math.max(1, layout.chunkSize || this._chunkSize);
    this._viewRadius = Math.max(1, layout.viewRadius || this._viewRadius);
    const cloudRadius = this._chunkSize * (this._viewRadius + 1) * 1.15;
    super.applyParams(params, maxHeight, boardSize, perf, {
      extent: cloudRadius / 0.62,
      center: { x: this._logicalCenter.x, z: this._logicalCenter.y }
    });
    this._maxDistance = Infinity;
    this.material.uniforms.uCloudFar.value = cloudRadius * 2.5;
  }
  _recenter(cameraPos) {
    const x = Math.floor(cameraPos.x / this._chunkSize) * this._chunkSize;
    const z = Math.floor(cameraPos.z / this._chunkSize) * this._chunkSize;
    if (x === this._logicalCenter.x && z === this._logicalCenter.y) return;
    this._logicalCenter.set(x, z);
    this._center = { x, z };
    this.material.uniforms.uCloudCenter.value.set(x, z);
    this.mesh.position.x = x;
    this.mesh.position.z = z;
  }
  update(dt, cameraPos, sunDir) {
    this._recenter(cameraPos);
    super.update(dt, cameraPos, sunDir);
  }
}
class RealisticPlanetCloudLayer extends PlanetCloudLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.renderMode = "realistic";
    this._releaseNoiseVolumes = retainRealisticNoiseVolumes(opts.renderer);
    this._lowResPass.smooth = true;
    this._weather = new CubeWeatherField();
    this._noiseWind = new THREE.Vector3();
    this._noiseWindRate = new THREE.Vector3();
    this._weatherTime = 0;
    this._weatherRate = 0;
    this._systemScale = 3.2;
    this._seed = new THREE.Vector3();
    this._baseSteps = 64;
  }
  get _usesOccupancy() {
    return false;
  }
  _createMaterial() {
    return createRealisticCloudMaterial({ planet: true });
  }
  _applyOccupancyUniforms() {
  }
  _rebuildOccupancy() {
  }
  applyParams(params, planetRadius, perf) {
    this.planetRadius = planetRadius || this.planetRadius;
    this._lastParams = params;
    const config = perf ? { ...params, ...perf } : params;
    const q = resolveCloudQuality(config);
    this._enabled = !!params.cloudsEnabled && !q.disabled;
    const R = this.planetRadius;
    this._maxDistance = (config.cloudMaxDistance ?? 6) * R;
    const u = this.material.uniforms;
    const radiusScale = R / REFERENCE_PLANET_RADIUS;
    const inner = R + param$1(params, "cloudAltitude") * radiusScale;
    const outer = inner + Math.max(20, param$1(params, "cloudThickness") * radiusScale);
    const thick = outer - inner;
    u.uCloudBottom.value = inner;
    u.uCloudTop.value = outer;
    u.uGroundRadius.value = R;
    this.mesh.scale.setScalar(outer * 1.001);
    const formationDepth = cloudFormationDepth(thick, radiusScale);
    const billow = Math.sqrt(formationDepth * R * 9e-3);
    applyFormationFrequencies(u, params, billow, formationDepth * 1.6);
    u.uCloudShear.value = param$1(params, "cloudShear") * (thick / R) * 2.2;
    this._baseSteps = applyLayerDepth(
      u,
      applySharedParams(u, params, config, q),
      thick,
      formationDepth
    );
    this._systemScale = param$1(params, "cloudSystemScale");
    this._seed.copy(seedOffset(params.seed ?? 0)).add(u.uCloudVariationOffset.value);
    this._rotSpeed = param$1(params, "cloudRotationSpeed") * 0.01;
    const windSpeed = param$1(params, "cloudWindSpeed");
    this._noiseWindRate.set(1, 0.3, -0.6).multiplyScalar(windSpeed * 4e-3);
    this._weatherRate = param$1(params, "cloudEvolveSpeed") * 21e-4;
    this._baseRenderScale = config.cloudRenderScale ?? 1;
    this.setAdaptiveQuality(this._adaptiveScaleMultiplier, this._adaptiveStepScale);
  }
  setLighting(lightingState) {
    applyRealisticLighting(this.material?.uniforms, lightingState);
  }
  update(dt, cameraPos, sunDir) {
    if (!this._enabled || !this._renderer) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    this._inRange = cameraPos.length() <= this._maxDistance;
    this.mesh.visible = this._inRange;
    if (!this._inRange) return;
    const u = this.material.uniforms;
    const vols = getRealisticNoiseVolumes(this._renderer);
    u.uCloudNoise.value = vols.noise;
    u.uCloudErosion.value = vols.erosion;
    this._rotation = (this._rotation + dt * (this._rotSpeed || 0)) % (Math.PI * 2);
    u.uCloudRotCS.value.set(Math.cos(this._rotation), Math.sin(this._rotation));
    this._noiseWind.addScaledVector(this._noiseWindRate, dt);
    u.uCloudWind.value.copy(this._noiseWind);
    this._weatherTime += dt * this._weatherRate;
    this._weather.configure(this._systemScale, this._seed);
    this._weather.update(this._renderer, vols.blitter, this._weatherTime);
    u.uWeatherMap.value = this._weather.current;
    u.uWeatherMapNext.value = this._weather.next;
    u.uWeatherBlend.value = this._weather.blend;
    u.uCloudSteps.value = this._baseSteps * this._adaptiveStepScale;
    if (sunDir) u.uSunDir.value.copy(sunDir).normalize();
  }
  dispose() {
    this._releaseNoiseVolumes?.();
    this._weather?.dispose();
    this._weather = null;
    super.dispose();
  }
}
const NOISE_VOLUME_V2_SIZE = 128;
const CLOUD_WEATHER_V2_SIZE = 512;
const FULLSCREEN_VERTEX = (
  /* glsl */
  `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
const NOISE_GEN_GLSL = (
  /* glsl */
  `
precision highp float;
uniform int uLoopGuard;

float nv2Sat(float x) { return clamp(x, 0.0, 1.0); }
float nv2Remap(float v, float a, float b, float c, float d) {
  return c + (v - a) / (b - a) * (d - c);
}

uvec3 nv2Pcg3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}

vec3 nv2Hash33(vec3 p) {
  return vec3(nv2Pcg3(uvec3(ivec3(p)))) * (1.0 / 4294967296.0);
}

float nv2Grad(vec3 i, vec3 f, vec3 o, float per) {
  return dot(nv2Hash33(mod(i + o, per) + per * 3.0) * 2.0 - 1.0, f - o);
}

float nv2Perlin(vec3 x, float per) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = mix(
    mix(nv2Grad(i, f, vec3(0.0, 0.0, 0.0), per), nv2Grad(i, f, vec3(1.0, 0.0, 0.0), per), u.x),
    mix(nv2Grad(i, f, vec3(0.0, 1.0, 0.0), per), nv2Grad(i, f, vec3(1.0, 1.0, 0.0), per), u.x),
    u.y);
  float b = mix(
    mix(nv2Grad(i, f, vec3(0.0, 0.0, 1.0), per), nv2Grad(i, f, vec3(1.0, 0.0, 1.0), per), u.x),
    mix(nv2Grad(i, f, vec3(0.0, 1.0, 1.0), per), nv2Grad(i, f, vec3(1.0, 1.0, 1.0), per), u.x),
    u.y);
  return mix(a, b, u.z);
}

float nv2Worley(vec3 x, float per) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  float md = 1e9;
  for (int a = -1; a <= 1 + uLoopGuard; a++)
  for (int b = -1; b <= 1 + uLoopGuard; b++)
  for (int c = -1; c <= 1 + uLoopGuard; c++) {
    vec3 o = vec3(float(a), float(b), float(c));
    vec3 h = nv2Hash33(mod(i + o + per, per) + per * 5.0);
    vec3 r = o + h - f;
    md = min(md, dot(r, r));
  }
  return nv2Sat(1.0 - sqrt(md));
}

float nv2PerlinFbm(vec3 p, float per, int octaves) {
  float amp = 1.0;
  float sum = 0.0;
  for (int i = 0; i < 6 + uLoopGuard; i++) {
    if (i >= octaves) break;
    sum += amp * nv2Perlin(p * per, per);
    per *= 2.0;
    amp *= 0.55;
  }
  return sum;
}

float nv2WorleyFbm(vec3 p, float per) {
  return nv2Worley(p * per, per) * 0.625
    + nv2Worley(p * per * 2.0, per * 2.0) * 0.25
    + nv2Worley(p * per * 4.0, per * 4.0) * 0.125;
}
`
);
const NOISE_VOLUME_V2_FRAGMENT = (
  /* glsl */
  `
${NOISE_GEN_GLSL}
uniform float uLayer;
uniform float uSize;

void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uSize;
  float perlin = nv2Sat(0.5 + 0.62 * nv2PerlinFbm(p, 4.0, 6));
  float w0 = nv2WorleyFbm(p, 4.0);
  float w1 = nv2WorleyFbm(p, 8.0);
  float w2 = nv2WorleyFbm(p, 16.0);
  // Perlin dilated by Worley: connected billowy bodies
  gl_FragColor = vec4(nv2Remap(perlin, 0.0, 1.0, w0, 1.0), w0, w1, w2);
}
`
);
const CLOUD_WEATHER_V2_FRAGMENT = (
  /* glsl */
  `
${NOISE_GEN_GLSL}
uniform float uSize;

void main() {
  vec3 p = vec3(gl_FragCoord.xy / uSize, 0.37);
  float perlin = nv2Sat(0.5 + 0.75 * nv2PerlinFbm(p, 3.0, 5));
  float cells = nv2Worley(p * 6.0, 6.0) * 0.50
    + nv2Worley(p * 13.0, 13.0) * 0.32
    + nv2Worley(p * 29.0, 29.0) * 0.18;
  float perlinB = nv2Sat(0.5 + 0.75 * nv2PerlinFbm(p + vec3(0.0, 0.0, 0.5), 5.0, 4));
  gl_FragColor = vec4(perlin, cells, perlinB, 1.0);
}
`
);
function bakeMaterial(fragmentShader, uniforms) {
  const material = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader,
    uniforms: { uLoopGuard: { value: 0 }, ...uniforms },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending
  });
  return material;
}
function withBakeState(renderer, fn) {
  const prevTarget = renderer.getRenderTarget();
  const prevFace = renderer.getActiveCubeFace?.() ?? 0;
  const prevMip = renderer.getActiveMipmapLevel?.() ?? 0;
  const prevAutoClear = renderer.autoClear;
  const prevXr = renderer.xr?.enabled;
  try {
    renderer.autoClear = false;
    if (renderer.xr) renderer.xr.enabled = false;
    fn();
  } finally {
    renderer.setRenderTarget(prevTarget, prevFace, prevMip);
    renderer.autoClear = prevAutoClear;
    if (renderer.xr) renderer.xr.enabled = prevXr;
  }
}
const _shared = /* @__PURE__ */ new WeakMap();
const _owners = /* @__PURE__ */ new WeakMap();
function entryFor(renderer) {
  let entry = _shared.get(renderer);
  if (entry) return entry;
  const volumeRT = new THREE.WebGL3DRenderTarget(
    NOISE_VOLUME_V2_SIZE,
    NOISE_VOLUME_V2_SIZE,
    NOISE_VOLUME_V2_SIZE,
    { depthBuffer: false }
  );
  const volume = volumeRT.texture;
  volume.name = "noise-volume-v2";
  volume.format = THREE.RGBAFormat;
  volume.type = THREE.UnsignedByteType;
  volume.minFilter = THREE.LinearMipmapLinearFilter;
  volume.magFilter = THREE.LinearFilter;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.generateMipmaps = false;
  const weatherRT = new THREE.WebGLRenderTarget(CLOUD_WEATHER_V2_SIZE, CLOUD_WEATHER_V2_SIZE, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true
  });
  weatherRT.texture.name = "cloud-weather-v2";
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  entry = {
    volumeRT,
    weatherRT,
    baked: false,
    volumeMaterial: bakeMaterial(NOISE_VOLUME_V2_FRAGMENT, {
      uLayer: { value: 0 },
      uSize: { value: NOISE_VOLUME_V2_SIZE }
    }),
    weatherMaterial: bakeMaterial(CLOUD_WEATHER_V2_FRAGMENT, {
      uSize: { value: CLOUD_WEATHER_V2_SIZE }
    }),
    quad,
    scene,
    camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  };
  _shared.set(renderer, entry);
  return entry;
}
function disposeEntry(entry) {
  entry.volumeRT.dispose();
  entry.weatherRT.dispose();
  entry.volumeMaterial.dispose();
  entry.weatherMaterial.dispose();
  entry.quad.geometry.dispose();
}
function retainNoiseVolumeV2(renderer) {
  if (!renderer) return () => {
  };
  _owners.set(renderer, (_owners.get(renderer) || 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (_owners.get(renderer) || 1) - 1;
    if (count > 0) {
      _owners.set(renderer, count);
      return;
    }
    _owners.delete(renderer);
    const entry = _shared.get(renderer);
    if (entry) {
      disposeEntry(entry);
      _shared.delete(renderer);
    }
  };
}
function noiseVolumeV2PreparationPasses(renderer) {
  if (!renderer) return [];
  const entry = entryFor(renderer);
  const base = { source: entry.quad, camera: entry.camera, targetScene: entry.scene };
  return [
    { ...base, material: entry.volumeMaterial, renderTarget: entry.volumeRT },
    { ...base, material: entry.weatherMaterial, renderTarget: entry.weatherRT }
  ];
}
function getNoiseVolumeV2(renderer) {
  const entry = entryFor(renderer);
  if (!entry.baked) {
    withBakeState(renderer, () => {
      const material = entry.volumeMaterial;
      const last = NOISE_VOLUME_V2_SIZE - 1;
      for (let layer = 0; layer <= last; layer++) {
        material.uniforms.uLayer.value = layer;
        entry.volumeRT.texture.generateMipmaps = layer === last;
        entry.quad.material = material;
        renderer.setRenderTarget(entry.volumeRT, layer);
        renderer.render(entry.scene, entry.camera);
      }
      entry.volumeRT.texture.generateMipmaps = false;
      entry.quad.material = entry.weatherMaterial;
      renderer.setRenderTarget(entry.weatherRT);
      renderer.render(entry.scene, entry.camera);
    });
    entry.baked = true;
  }
  return { volume: entry.volumeRT.texture, weather: entry.weatherRT.texture };
}
const REFERENCE_THICKNESS = 1350;
const REFERENCE_BOARD = 17333;
const REFERENCE_TILE = 2048;
const REFERENCE_COVERAGE = 0.68;
const REFERENCE_NOISE_TILE = 4300;
const REFERENCE_WEATHER_TILE = 26e3;
const REFERENCE_WARP = 1500;
const REFERENCE_OPTICAL_DEPTH = 0.036 * REFERENCE_THICKNESS;
const NOISE_TYPE_LOOK = [
  [1, 0.42, 0.78],
  // soft: the reference cumulus
  [0.8, 0.58, 0.7],
  // billowy: fuller bodies, taller domes
  [1.45, 0.3, 0.86]
  // wispy: thin, strongly eroded
];
function param(params, key) {
  return params[key] ?? CLOUD_DEFAULT_PARAMS[key];
}
function createCloudV2Material() {
  const uniforms = {
    uLoopGuard: { value: 0 },
    uNoiseV2: { value: null },
    uWeatherV2: { value: null },
    uCloudOffset: { value: new THREE.Vector3() },
    uCloudVariationOffset: { value: new THREE.Vector3() },
    uCloudWeatherFreq: { value: 1e-4 },
    uCloudNoiseFreq: { value: 1e-3 },
    uCloudWarp: { value: 0.05 },
    uCloudCoverage: { value: 0.5 },
    uCloudEdge: { value: 0.22 },
    uCloudDetail: { value: 1 },
    uCloudTopMin: { value: 0.42 },
    uCloudContrast: { value: 0.78 },
    uCloudShear: { value: 0 },
    uShearDir: { value: new THREE.Vector2(1, 0) },
    uCloudBottom: { value: 240 },
    uCloudTop: { value: 860 },
    uCloudRefDepth: { value: 620 },
    uCloudMinStep: { value: 25 },
    uCloudCenter: { value: new THREE.Vector2() },
    uCloudRadius: { value: 1500 },
    uCloudSquare: { value: 0 },
    uCloudFar: { value: 9e3 },
    uCloudSigma: { value: 0.05 },
    uCloudSteps: { value: 64 },
    uCloudJitter: { value: 0 },
    uCloudSilver: { value: 1 },
    uCloudColor: { value: new THREE.Vector3(1, 1, 1) },
    uCloudSkyTint: { value: new THREE.Vector3(0.78, 0.84, 0.95) },
    uExposure: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uSunLight: { value: new THREE.Vector3(6, 5.64, 4.92) },
    uSkyTop: { value: new THREE.Vector3(0.22, 0.28, 0.37) },
    uSkyBottom: { value: new THREE.Vector3(0.16, 0.19, 0.26) },
    tSceneDepth: { value: null },
    uDepthResolution: { value: new THREE.Vector2(1, 1) },
    uProjectionMatrixInverse: { value: new THREE.Matrix4() },
    uViewMatrixInverse: { value: new THREE.Matrix4() },
    uDepthBias: { value: 2 },
    uUseDepth: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CLOUD_V2_VERTEX,
    fragmentShader: CLOUD_V2_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // occlusion comes from tSceneDepth per pixel
    side: THREE.BackSide
    // the bounding box's far faces cover the volume
  });
  material.name = "clouds.realisticV2.flat";
  return material;
}
class CloudV2SlabLayer extends CloudSlabLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.renderMode = "realisticV2";
    this._releaseNoise = retainNoiseVolumeV2(opts.renderer);
    this._lowResPass.smooth = true;
    this._drift = new THREE.Vector3();
    this._driftRate = new THREE.Vector3();
    this._baseSteps = 64;
  }
  preparationPasses(renderTarget = null) {
    return [
      ...super.preparationPasses(renderTarget),
      ...noiseVolumeV2PreparationPasses(this._renderer)
    ];
  }
  // Ask for scene depth from the moment the layer is enabled (not only once
  // its program is linked): the camera pipeline keys its target on this, and
  // it must not flip while a mode transition compiles the program.
  get wantsSceneDepth() {
    return this._enabled && this._inScene && this._inRange;
  }
  get _usesOccupancy() {
    return false;
  }
  _createMaterial() {
    return createCloudV2Material();
  }
  _applyOccupancyUniforms() {
  }
  _rebuildOccupancy() {
  }
  getTerrainShadowState() {
    return this._shadowPass?.state ?? null;
  }
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._boardSize = boardSize || this._boardSize;
    const extent = layout.extent || this._boardSize;
    const cx = layout.center?.x ?? 0;
    const cz = layout.center?.z ?? 0;
    this._coverSize = extent;
    this._center = { x: cx, z: cz };
    const config = perf ? { ...params, ...perf } : params;
    const q = resolveCloudQuality(config);
    this._enabled = !!params.cloudsEnabled && !q.disabled;
    this._maxDistance = (config.cloudMaxDistance ?? 6) * extent;
    const u = this.material.uniforms;
    const bottom = param(params, "cloudAltitude");
    const thickness = Math.max(20, param(params, "cloudThickness"));
    const top = bottom + thickness;
    u.uCloudBottom.value = bottom;
    u.uCloudTop.value = top;
    const radius = Math.max(1, layout.radius ?? extent * 0.62);
    u.uCloudRadius.value = radius;
    u.uCloudSquare.value = layout.shape === "square" ? 1 : 0;
    u.uCloudFar.value = extent * 4;
    u.uCloudCenter.value.set(cx, cz);
    const horiz = radius * 2.1;
    this.mesh.scale.set(horiz, Math.max(1, thickness * 1.04), horiz);
    this.mesh.position.set(cx, (bottom + top) * 0.5, cz);
    const board = Math.max(this._boardSize, 1);
    const unit = board / REFERENCE_BOARD;
    const refDepth = CLOUD_DEFAULT_PARAMS.cloudThickness * board / REFERENCE_TILE;
    u.uCloudRefDepth.value = refDepth;
    const systemFrequency = Math.max(0.1, param(params, "cloudSystemScale")) / CLOUD_DEFAULT_PARAMS.cloudSystemScale;
    const billowSize = Math.max(0.1, param(params, "cloudBillowSize"));
    const weatherFreq = systemFrequency / (REFERENCE_WEATHER_TILE * unit);
    u.uCloudWeatherFreq.value = weatherFreq;
    u.uCloudNoiseFreq.value = systemFrequency / (REFERENCE_NOISE_TILE * unit * billowSize);
    u.uCloudWarp.value = REFERENCE_WARP * unit * billowSize / systemFrequency * weatherFreq;
    const look = NOISE_TYPE_LOOK[resolveCloudNoiseType(params)] ?? NOISE_TYPE_LOOK[0];
    const coverage = THREE.MathUtils.clamp(param(params, "cloudCoverage"), 0, 1);
    const defaultCoverage = CLOUD_DEFAULT_PARAMS.cloudCoverage;
    u.uCloudCoverage.value = coverage <= defaultCoverage ? coverage / defaultCoverage * REFERENCE_COVERAGE : REFERENCE_COVERAGE + (coverage - defaultCoverage) / (1 - defaultCoverage) * (1 - REFERENCE_COVERAGE);
    u.uCloudEdge.value = THREE.MathUtils.clamp(
      0.22 * param(params, "cloudSoftness") / CLOUD_DEFAULT_PARAMS.cloudSoftness,
      0.04,
      0.6
    );
    u.uCloudDetail.value = Math.min(
      1.9,
      look[0] * param(params, "cloudErosion") / CLOUD_DEFAULT_PARAMS.cloudErosion
    );
    u.uCloudTopMin.value = THREE.MathUtils.clamp(
      look[1] + (param(params, "cloudTowering") - CLOUD_DEFAULT_PARAMS.cloudTowering) * 0.8,
      0.15,
      0.98
    );
    u.uCloudContrast.value = look[2];
    const opticalDepthSpan = Math.min(thickness, refDepth);
    u.uCloudSigma.value = REFERENCE_OPTICAL_DEPTH / opticalDepthSpan * param(params, "cloudDensity");
    u.uCloudSilver.value = param(params, "cloudForwardScatter");
    u.uCloudColor.value.fromArray(param(params, "cloudColor"));
    u.uCloudSkyTint.value.fromArray(param(params, "cloudSkyTint"));
    u.uExposure.value = param(params, "cloudExposure");
    const seed = seedOffset(params.seed ?? 0);
    const variation = cloudNoiseOffset(params.cloudNoiseSeed);
    u.uCloudVariationOffset.value.set(
      (seed.x + variation[0]) * 0.0137,
      (seed.y + variation[1]) * 0.0171,
      (seed.z + variation[2]) * 0.0113
    );
    const wa = param(params, "cloudWindDir") * Math.PI / 180;
    const windSpeed = param(params, "cloudWindSpeed");
    u.uShearDir.value.set(Math.cos(wa), Math.sin(wa));
    u.uCloudShear.value = param(params, "cloudShear") * thickness * 1.2;
    this._driftRate.set(
      -Math.cos(wa) * 17.5 * unit * windSpeed,
      2.2 * unit * param(params, "cloudEvolveSpeed"),
      -Math.sin(wa) * 17.5 * unit * windSpeed
    );
    let steps = config.cloudRealisticSteps ?? 64;
    if (config.cloudFallback === "lite") steps = Math.min(steps, 32);
    steps = Math.max(12, Math.min(CLOUD_V2_MAX_STEPS, steps));
    u.uCloudMinStep.value = opticalDepthSpan / (steps * 0.383);
    const depthSteps = steps * THREE.MathUtils.clamp(thickness / refDepth, 1, 2);
    this._baseSteps = Math.min(CLOUD_V2_MAX_STEPS, depthSteps) * (q.disabled ? 0 : 1);
    this._baseRenderScale = config.cloudRenderScale ?? 1;
    this.setAdaptiveQuality(this._adaptiveScaleMultiplier, this._adaptiveStepScale);
    if (this._enabled && !this._ready && !this._warming && this._compile) {
      this._compileCurrentMaterial();
    }
  }
  setLighting(lightingState) {
    applyRealisticLighting(this.material?.uniforms, lightingState);
  }
  update(dt, cameraPos, sunDir) {
    if (!this._enabled || !this._inScene || !this._ready || !this._renderer) {
      if (this.mesh.visible) this.mesh.visible = false;
      return;
    }
    const c = this._center || { x: 0, z: 0 };
    const dist = Math.hypot(cameraPos.x - c.x, cameraPos.y, cameraPos.z - c.z);
    this._inRange = dist <= this._maxDistance;
    this.mesh.visible = this._inRange;
    if (!this._inRange) return;
    const u = this.material.uniforms;
    const noise = getNoiseVolumeV2(this._renderer);
    u.uNoiseV2.value = noise.volume;
    u.uWeatherV2.value = noise.weather;
    this._drift.addScaledVector(this._driftRate, dt);
    u.uCloudOffset.value.copy(this._drift);
    u.uCloudSteps.value = this._baseSteps * this._adaptiveStepScale;
    u.uCloudJitter.value = this._lowRes ? 1 : 0;
    if (sunDir) u.uSunDir.value.copy(sunDir).normalize();
  }
  dispose() {
    this._releaseNoise?.();
    super.dispose();
  }
}
class CloudV2InfiniteLayer extends CloudV2SlabLayer {
  constructor(scene, opts = {}) {
    super(scene, opts);
    this.mesh.name = "infinite-cloud-layer";
    this._chunkSize = Math.max(1, opts.chunkSize || 256);
    this._viewRadius = Math.max(1, opts.viewRadius || 8);
    this._logicalCenter = new THREE.Vector2();
  }
  applyParams(params, maxHeight, boardSize, perf, layout = {}) {
    this._chunkSize = Math.max(1, layout.chunkSize || this._chunkSize);
    this._viewRadius = Math.max(1, layout.viewRadius || this._viewRadius);
    const cloudRadius = this._chunkSize * (this._viewRadius + 1) * 1.15;
    super.applyParams(params, maxHeight, boardSize, perf, {
      extent: cloudRadius / 0.62,
      center: { x: this._logicalCenter.x, z: this._logicalCenter.y }
    });
    this._maxDistance = Infinity;
    this.material.uniforms.uCloudFar.value = cloudRadius * 2.5;
  }
  _recenter(cameraPos) {
    const x = Math.floor(cameraPos.x / this._chunkSize) * this._chunkSize;
    const z = Math.floor(cameraPos.z / this._chunkSize) * this._chunkSize;
    if (x === this._logicalCenter.x && z === this._logicalCenter.y) return;
    this._logicalCenter.set(x, z);
    this._center = { x, z };
    this.material.uniforms.uCloudCenter.value.set(x, z);
    this.mesh.position.x = x;
    this.mesh.position.z = z;
  }
  update(dt, cameraPos, sunDir) {
    this._recenter(cameraPos);
    super.update(dt, cameraPos, sunDir);
  }
}
const classes = {
  legacy: { finite: CloudSlabLayer, infinite: InfiniteCloudLayer, planet: PlanetCloudLayer },
  realistic: {
    finite: RealisticCloudSlabLayer,
    infinite: RealisticInfiniteCloudLayer,
    planet: RealisticPlanetCloudLayer
  },
  // Realistic V2 is a flat-world renderer; the sphere keeps the realistic shell.
  realisticV2: {
    finite: CloudV2SlabLayer,
    infinite: CloudV2InfiniteLayer,
    planet: RealisticPlanetCloudLayer
  }
};
class TerrainClouds {
  constructor({ terrain, renderer, world, mode = "legacy", parameters = {}, quality = {} } = {}) {
    validateParameters(parameters, CLOUD_DEFAULT_PARAMS);
    const resolvedQuality = effectQuality(quality, CLOUD_QUALITY_DEFAULTS);
    const host = resolveEffectHost({ terrain, renderer, world });
    terrain = host.terrain;
    this.terrain = terrain;
    this._ownsHost = host.ownsHost;
    this.object = new THREE.Group();
    this.object.name = "clouds";
    terrain.object.add(this.object);
    this.mode = mode;
    this.parameters = { ...CLOUD_DEFAULT_PARAMS, ...parameters, cloudsEnabled: parameters.cloudsEnabled ?? true };
    this.quality = resolvedQuality;
    this.layer = null;
    this.group = null;
    this.scope = new RevisionScope();
    this._detach = terrain.addLayer(this);
  }
  _apply(layer, parameters, quality = this.quality) {
    const t = this.terrain, c = t.configuration;
    if (t.mode === "planet") layer.applyParams(parameters, c.layout.radius, quality);
    else
      layer.applyParams(
        parameters,
        c.heightScale * 1.35,
        c.layout.chunkCount * c.layout.chunkSize,
        quality,
        { chunkSize: c.layout.chunkSize, viewRadius: c.layout.viewRadius, ...t._miniCloudLayout }
      );
    layer.setLighting(resolveCloudLightingState({ sunDirection: t._uniforms.uSunDir.value }));
  }
  configure(patch = {}, options = {}) {
    const mode = patch.mode ?? this.mode;
    const quality = effectQuality(patch.quality, this.quality);
    if (!classes[mode]) throw new TypeError("Invalid cloud mode");
    const parameters = { ...this.parameters, ...patch.parameters };
    validateParameters(patch.parameters ?? {}, CLOUD_DEFAULT_PARAMS);
    return this.scope.run(async (check) => {
      const t = this.terrain, group = new THREE.Group();
      group.visible = false;
      this.object.add(group);
      let layer;
      let published = false;
      try {
        layer = new classes[mode][t.mode](group, {
          renderer: t._renderer,
          planetRadius: t.configuration.layout.radius,
          chunkSize: t.configuration.layout.chunkSize,
          viewRadius: t.configuration.layout.viewRadius,
          compile: async (mats) => {
            for (const mat of mats)
              await compileMaterial(
                t._renderer,
                mat,
                t._viewCamera ?? new THREE.PerspectiveCamera(),
                { geometry: layer.mesh.geometry.clone() }
              );
          }
        });
        this._apply(layer, parameters, quality);
        if (layer._pendingCompile) await layer._pendingCompile.promise;
        else await layer.warmup?.();
        await Promise.resolve();
        check();
        if (layer._targetConfig && !layer._configMatches(layer._targetConfig)) {
          const q = layer._targetConfig;
          layer._rebuildMaterial(
            q.steps,
            q.lightSteps,
            q.octaves,
            q.detailOctaves,
            q.useErosion,
            q.lightMode
          );
          if (layer._pendingCompile) await layer._pendingCompile.promise;
          await Promise.resolve();
        }
        if (t.mode !== "planet" && parameters.cloudsEnabled !== false && quality.cloudFallback !== "off" && !layer._ready)
          throw new Error("Cloud shader preparation failed");
        check();
        t._assertAlive();
        this.layer?.dispose();
        this.group?.removeFromParent();
        this.layer = layer;
        this.group = group;
        this.mode = mode;
        this.parameters = parameters;
        this.quality = quality;
        group.visible = true;
        published = true;
      } finally {
        if (!published) {
          layer?.dispose();
          group.removeFromParent();
        }
      }
    }, options);
  }
  prepare(camera, options = {}) {
    if (this._ownsHost) this.terrain.frame(0, camera);
    return this.configure({}, options);
  }
  onTerrainChanged() {
    if (this.layer) this._apply(this.layer, this.parameters);
  }
  update(dt, { camera }) {
    if (this._ownsHost) camera = this.terrain.frame(dt, camera);
    if (!this.layer) return;
    withRendererState(
      this.terrain._renderer,
      () => this.layer.update(dt, camera.position, this.terrain._uniforms.uSunDir.value)
    );
  }
  beforeRender() {
    if (!this.layer) return;
    const t = this.terrain, u = t._uniforms;
    const shadow = this.parameters.cloudShadowsEnabled ? withRendererState(
      t._renderer,
      () => this.layer.renderTerrainShadow?.(u.uSunDir.value, null)
    ) : null;
    u.uTerrainCloudShadowEnabled.value = shadow ? 1 : 0;
    u.uTerrainCloudShadowStrength.value = Math.min(
      0.85,
      Math.max(0, this.parameters.cloudShadowOpacity ?? 0.45)
    );
    u.uTerrainCloudShadowTex.value = shadow?.texture ?? null;
    if (shadow) {
      u.uTerrainCloudShadowCenter.value.copy(shadow.center);
      u.uTerrainCloudShadowExtent.value = shadow.extent;
      u.uTerrainCloudShadowAltitude.value = shadow.altitude;
      u.uTerrainCloudShadowPlanet.value = shadow.planet ? 1 : 0;
    }
  }
  serialize() {
    return {
      type: "clouds",
      ...this._ownsHost ? { world: { ...this.terrain.world } } : {},
      mode: this.mode,
      parameters: structuredClone(this.parameters),
      quality: { ...this.quality }
    };
  }
  getDiagnostics() {
    return {
      mode: this.mode,
      active: !!this.layer?.active,
      lowResolution: !!this.layer?.usesLowRes,
      ready: !!this.layer && (this.terrain.mode === "planet" || !!this.layer._ready)
    };
  }
  dispose() {
    if (this.scope.disposed) return;
    this.scope.dispose();
    this._detach();
    this.layer?.dispose();
    this.group?.removeFromParent();
    this.terrain._uniforms.uTerrainCloudShadowEnabled.value = 0;
    this.layer = null;
    this.group = null;
    this.object.removeFromParent();
    if (this._ownsHost) this.terrain.dispose();
  }
}
async function createClouds(options) {
  const layer = new TerrainClouds(options);
  try {
    await layer.configure({}, { signal: options.signal });
    return layer;
  } catch (e) {
    layer.dispose();
    throw e;
  }
}
export {
  TerrainClouds as T,
  createClouds as c
};
//# sourceMappingURL=TerrainClouds-BQ231ktc.js.map
