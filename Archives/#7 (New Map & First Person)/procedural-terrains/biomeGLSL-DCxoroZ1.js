import { a as NOISE_STACK_MASKS2D_GLSL } from "./noiseStackCodegen-0ESotjGR.js";
import { D as DRY_CANYON_HEIGHT_GLSL } from "./dryCanyon-BqOQWDus.js";
const TERRAIN_DETAIL_GLSL = (
  /* glsl */
  `
#ifndef TERRAIN_DETAIL_FN
#define TERRAIN_DETAIL_FN
uniform float uTerrainDetailCut;
float octaveKeep(float i, float n) {
  return clamp(n - i - uTerrainDetailCut * (n - 1.0), 0.0, 1.0);
}
float creaseAbs(float x) {
  float s = uTerrainDetailCut * uTerrainDetailCut * 0.04;
  return s > 0.0 ? sqrt(x * x + s) - sqrt(s) : abs(x);
}
#endif
`
);
const NOISE_STACK_PRIMS2D_GLSL = (
  /* glsl */
  `
${TERRAIN_DETAIL_GLSL}
// value noise plus analytic derivatives. The .x channel intentionally matches
// vnoise(p): same hash corners, same quintic interpolant, same mix order.
vec3 vnoised2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  float top = mix(a, b, u.x);
  float bot = mix(c, d, u.x);
  float value = mix(top, bot, u.y);
  vec2 deriv = vec2(
    mix(b - a, d - c, u.y) * du.x,
    (bot - top) * du.y
  );
  return vec3(value, deriv);
}

// value noise with selectable interpolation (0 linear, 1 smooth, 2 quintic)
float valueNoise2(vec2 p, int mode) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = mode == 0 ? f
         : mode == 1 ? f * f * (3.0 - 2.0 * f)
         : f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// blocky white noise, optionally smoothed toward value noise
float whiteNoise2(vec2 p, float smoothAmt) {
  float blocky = hash12(floor(p) + 0.5);
  return mix(blocky, vnoise(p), clamp(smoothAmt, 0.0, 1.0));
}

// Voronoi / cellular. dmode: 0 euclidean, 1 manhattan, 2 chebyshev.
// omode: 0 cell value, 1 dist-to-center(F1), 2 dist-to-edge(F2-F1), 3 edge lines.
float voronoi2(vec2 p, float jitter, int dmode, int omode) {
  vec2 ip = floor(p), fp = fract(p);
  float f1 = 8.0, f2 = 8.0;
  float cellRnd = 0.0;
  for (int y = -1; y <= 1 + uLoopGuard; y++) {
    for (int x = -1; x <= 1 + uLoopGuard; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash12(ip + g), hash12(ip + g + vec2(41.3, 13.7)));
      vec2 r = g + o * jitter - fp;
      float d = dmode == 0 ? dot(r, r)
              : dmode == 1 ? abs(r.x) + abs(r.y)
              : max(abs(r.x), abs(r.y));
      if (d < f1) { f2 = f1; f1 = d; cellRnd = hash12(ip + g + vec2(7.1, 91.7)); }
      else if (d < f2) { f2 = d; }
    }
  }
  float d1 = dmode == 0 ? sqrt(f1) : f1;
  float d2 = dmode == 0 ? sqrt(f2) : f2;
  if (omode == 0) return clamp(cellRnd, 0.0, 1.0);
  if (omode == 1) return clamp(d1, 0.0, 1.0);
  if (omode == 2) return clamp(d2 - d1, 0.0, 1.0);
  return clamp(1.0 - (d2 - d1) * 3.0, 0.0, 1.0);
}

// Impact craters: depressed bowl + raised rim, distributed one-per-cell, gated
// by density. Returns a signed value (~ -depth .. +rim), centered near 0.
float crater2(vec2 p, float density, float depth, float rim, float rimWidth) {
  vec2 ip = floor(p), fp = fract(p);
  float best = 8.0, rnd = 0.0, rad = 0.0;
  for (int y = -1; y <= 1 + uLoopGuard; y++) {
    for (int x = -1; x <= 1 + uLoopGuard; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash12(ip + g), hash12(ip + g + vec2(23.7, 5.9)));
      float d = length(g + o - fp);
      if (d < best) { best = d; rnd = hash12(ip + g + vec2(61.1, 7.3)); }
    }
  }
  if (rnd > density) return 0.0;
  float radius = mix(0.18, 0.46, hash12(ip + vec2(rnd * 17.0)));
  float t = best / max(radius, 0.02);
  float bowl = -depth * (1.0 - smoothstep(0.0, 1.0, t));
  float rimv = rim * exp(-pow((t - 1.0) / max(rimWidth, 0.02), 2.0));
  return bowl + rimv;
}

// Wind-shaped dunes: ridges perpendicular to wind direction + fine ripples.
float dune2(vec2 p, float windDir, float sharp, float rippleScale, float rippleStr) {
  vec2 dir = vec2(cos(windDir), sin(windDir));
  float across = dot(p, vec2(-dir.y, dir.x));
  float along = dot(p, dir);
  float warp = (vnoise(p * 0.5) - 0.5) * 2.0;
  float dunes = 1.0 - abs(sin(across + warp));
  dunes = pow(clamp(dunes, 0.0, 1.0), max(sharp, 0.1));
  float ripples = (vnoise(vec2(across * rippleScale, along * 0.3)) - 0.5) * rippleStr;
  return clamp(dunes + ripples, 0.0, 1.0);
}

// Flow / river channels: gaussian valley along a meandering direction.
// Returns the channel mask 0..1 (1 inside the channel) — pair with subtract/carve.
float flow2(vec2 p, float flowDir, float width, float meander, float meanderScale) {
  vec2 dir = vec2(cos(flowDir), sin(flowDir));
  float across = dot(p, vec2(-dir.y, dir.x));
  float along = dot(p, dir);
  across += (vnoise(vec2(along * meanderScale, 13.1)) - 0.5) * meander;
  return clamp(exp(-pow(across / max(width, 0.02), 2.0)), 0.0, 1.0);
}
`
);
const NOISE_STACK_PRIMS3D_GLSL = (
  /* glsl */
  `
${TERRAIN_DETAIL_GLSL}
vec4 vnoised3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  float x00 = mix(n000, n100, u.x);
  float x10 = mix(n010, n110, u.x);
  float x01 = mix(n001, n101, u.x);
  float x11 = mix(n011, n111, u.x);
  float y0 = mix(x00, x10, u.y);
  float y1 = mix(x01, x11, u.y);
  float value = mix(y0, y1, u.z);
  vec3 deriv = vec3(
    mix(mix(n100 - n000, n110 - n010, u.y), mix(n101 - n001, n111 - n011, u.y), u.z) * du.x,
    mix(x10 - x00, x11 - x01, u.z) * du.y,
    (y1 - y0) * du.z
  );
  return vec4(value, deriv);
}

float valueNoise3(vec3 p, int mode) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = mode == 0 ? f
         : mode == 1 ? f * f * (3.0 - 2.0 * f)
         : f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}

float whiteNoise3(vec3 p, float smoothAmt) {
  float blocky = hash13(floor(p) + 0.5);
  return mix(blocky, vnoise3(p), clamp(smoothAmt, 0.0, 1.0));
}

float voronoi3(vec3 p, float jitter, int dmode, int omode) {
  vec3 ip = floor(p), fp = fract(p);
  float f1 = 8.0, f2 = 8.0, cellRnd = 0.0;
  for (int z = -1; z <= 1 + uLoopGuard; z++) {
    for (int y = -1; y <= 1 + uLoopGuard; y++) {
      for (int x = -1; x <= 1 + uLoopGuard; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = vec3(hash13(ip + g), hash13(ip + g + vec3(41.3, 13.7, 7.1)),
                      hash13(ip + g + vec3(9.2, 57.1, 33.3)));
        vec3 r = g + o * jitter - fp;
        float d = dmode == 0 ? dot(r, r)
                : dmode == 1 ? abs(r.x) + abs(r.y) + abs(r.z)
                : max(max(abs(r.x), abs(r.y)), abs(r.z));
        if (d < f1) { f2 = f1; f1 = d; cellRnd = hash13(ip + g + vec3(7.1, 91.7, 3.3)); }
        else if (d < f2) { f2 = d; }
      }
    }
  }
  float d1 = dmode == 0 ? sqrt(f1) : f1;
  float d2 = dmode == 0 ? sqrt(f2) : f2;
  if (omode == 0) return clamp(cellRnd, 0.0, 1.0);
  if (omode == 1) return clamp(d1, 0.0, 1.0);
  if (omode == 2) return clamp(d2 - d1, 0.0, 1.0);
  return clamp(1.0 - (d2 - d1) * 3.0, 0.0, 1.0);
}

float crater3(vec3 p, float density, float depth, float rim, float rimWidth) {
  vec3 ip = floor(p), fp = fract(p);
  float best = 8.0, rnd = 0.0;
  for (int z = -1; z <= 1 + uLoopGuard; z++) {
    for (int y = -1; y <= 1 + uLoopGuard; y++) {
      for (int x = -1; x <= 1 + uLoopGuard; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = vec3(hash13(ip + g), hash13(ip + g + vec3(23.7, 5.9, 11.1)),
                      hash13(ip + g + vec3(3.1, 47.7, 91.2)));
        float d = length(g + o - fp);
        if (d < best) { best = d; rnd = hash13(ip + g + vec3(61.1, 7.3, 19.9)); }
      }
    }
  }
  if (rnd > density) return 0.0;
  float radius = mix(0.18, 0.46, hash13(ip + vec3(rnd * 17.0)));
  float t = best / max(radius, 0.02);
  float bowl = -depth * (1.0 - smoothstep(0.0, 1.0, t));
  float rimv = rim * exp(-pow((t - 1.0) / max(rimWidth, 0.02), 2.0));
  return bowl + rimv;
}

// 3D dunes/flow operate in the noise domain directly (seamless on the sphere).
float dune3(vec3 p, float windDir, float sharp, float rippleScale, float rippleStr) {
  vec3 dir = normalize(vec3(cos(windDir), 0.3, sin(windDir)));
  float across = dot(p, normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + 1e-4));
  float warp = (vnoise3(p * 0.5) - 0.5) * 2.0;
  float dunes = pow(clamp(1.0 - abs(sin(across + warp)), 0.0, 1.0), max(sharp, 0.1));
  float ripples = (vnoise3(p * rippleScale) - 0.5) * rippleStr;
  return clamp(dunes + ripples, 0.0, 1.0);
}

float flow3(vec3 p, float flowDir, float width, float meander, float meanderScale) {
  vec3 dir = normalize(vec3(cos(flowDir), 0.2, sin(flowDir)));
  vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + 1e-4);
  float across = dot(p, side) + (vnoise3(p * meanderScale) - 0.5) * meander;
  return clamp(exp(-pow(across / max(width, 0.02), 2.0)), 0.0, 1.0);
}
`
);
const MINI_COMPOSITION_UNIFORMS_GLSL = (
  /* glsl */
  `
uniform float uMiniShape;
uniform vec4  uMiniFrame;     // front dir (x,z), centre (x,z) in footprint units
uniform vec4  uMiniGeometry;  // recipe radii / widths / angles
uniform vec4  uMiniHeights;   // land, depth, beach, peak (h01)
uniform vec4  uMiniWobble;    // harmonic phases (xyz), amplitude (w)
uniform vec4  uMiniDetail;    // detail land, detail sea, terrace steps, terrace strength
`
);
const MINI_COMPOSITION_GLSL = (
  /* glsl */
  `
// Local frame: x = lateral, y = toward the front (opening / initial camera).
vec2 miniLocal(vec2 xz) {
  vec2 p = xz / max(uBoardHalf, 1.0) - uMiniFrame.zw;
  vec2 f = uMiniFrame.xy;
  return vec2(p.x * f.y - p.y * f.x, p.x * f.x + p.y * f.y);
}

float miniWobble(float a) {
  return 1.0 + uMiniWobble.w * (0.55 * sin(a + uMiniWobble.x)
    + 0.30 * sin(2.0 * a + uMiniWobble.y)
    + 0.15 * sin(3.0 * a + uMiniWobble.z));
}

float miniTerrace(float h, float steps) {
  float t = h * steps;
  float s = smoothstep(0.18, 0.82, fract(t));
  return (floor(t) + s) / steps;
}

// Cove: sheltered bowl inside a horseshoe of cliffs that opens toward the front.
// jag (from the detail stack) roughens every boundary so cliffs never read as
// lathe-turned cylinders.
float miniCove(vec2 q, float sea, float jag) {
  float r = length(q);
  float a = atan(q.x, q.y);
  float R = uMiniGeometry.x * miniWobble(a) + jag;
  float T = uMiniGeometry.y;
  float cw = uMiniGeometry.w;
  float bowl = 1.0 - smoothstep(R - cw, R + cw, r);
  float ring = 1.0 - smoothstep(R + T - cw * 2.0, R + T + cw * 2.0, r);
  float back = 1.0 - smoothstep(-0.35, 0.25, q.y);
  float land = max(ring, back);
  float open = 1.0 - smoothstep(uMiniGeometry.z - 0.10, uMiniGeometry.z + 0.10, abs(a));
  open *= smoothstep(-0.05, 0.25, q.y);
  land *= (1.0 - open) * (1.0 - bowl);

  float floorH = sea - uMiniHeights.y * (0.55 + 0.45 * smoothstep(-0.2, 1.1, q.y));
  float bowlH = mix(sea + uMiniHeights.z, sea - uMiniHeights.y * 0.6,
                    smoothstep(-R * 0.9, R * 0.75, q.y));
  // arms taper toward the opening so the horseshoe reads, highest at the back
  float taper = mix(1.0, 0.58, smoothstep(-0.1, 0.9, q.y));
  float landH = sea + uMiniHeights.x * (0.86 + 0.14 * (1.0 - smoothstep(-1.0, 0.0, q.y))) * taper
              + uMiniHeights.w * (1.0 - smoothstep(-1.1, -0.2, q.y)) * (0.6 + 0.4 * abs(q.x));
  float wet = mix(floorH, bowlH, bowl);
  return mix(wet, landH, land);
}

// Islet: one readable land mass with a beach ring, a shallow shelf and a
// secondary summit behind the focal side.
float miniIslet(vec2 q, float sea, float jag) {
  float r = length(q);
  float a = atan(q.x, q.y);
  float R = uMiniGeometry.x * miniWobble(a) + jag;
  float s = R - r;
  float cw = uMiniGeometry.w;
  // convex dome: steep wooded flanks, rounded summit (not a cone)
  float inner = smoothstep(0.0, R * 0.8, s);
  float dome = 1.0 - (1.0 - inner) * (1.0 - inner);
  float hLand = sea + uMiniHeights.z + uMiniHeights.x * dome;
  float hSea = sea - 0.02 - uMiniHeights.y * smoothstep(0.0, uMiniGeometry.y * 0.6, -s);
  float h = mix(hSea, hLand, smoothstep(-cw, cw, s));
  vec2 c2 = vec2(-0.45, -0.89) * (uMiniGeometry.z * R);
  vec2 d2 = q - c2;
  h += uMiniHeights.w * exp(-dot(d2, d2) / max(R * R * 0.10, 1e-4)) * smoothstep(0.0, cw * 2.0, s);
  return h;
}

// Mountain lake: a basin below the water line, framed by a range that rises
// toward the back and the sides.
float miniLake(vec2 q, float sea, float jag) {
  float r = length(q);
  float a = atan(q.x, q.y);
  float R = uMiniGeometry.x * miniWobble(a) + jag;
  float s = R - r;
  float cw = uMiniGeometry.w;
  float basin = smoothstep(-cw, cw, s);
  float hLake = sea - 0.015 - uMiniHeights.y * smoothstep(0.0, R * 0.7, s);
  float rise = smoothstep(0.0, uMiniGeometry.y, -s);
  float range = (1.0 - smoothstep(-uMiniGeometry.z, -0.05, q.y)) * (0.55 + 0.45 * smoothstep(0.2, 0.9, abs(q.x)))
              + 0.35 * smoothstep(0.55, 1.0, abs(q.x));
  float front = mix(1.0, 0.3, smoothstep(0.15, 0.95, q.y));
  float hLand = sea + uMiniHeights.z + (uMiniHeights.x * front + uMiniHeights.w * range) * rise;
  return mix(hLand, hLake, basin);
}

// Compose the Mini macro shape with the finalized stack height (h01).
float miniCompose(vec2 xz, float stackH01) {
  float sea = uTerrainFormationSeaLevel / max(uHeightScale, 1.0);
  vec2 q = miniLocal(xz);
  float jag = (stackH01 - 0.25) * 0.5;
  float m;
  if (uMiniShape < 1.5) m = miniCove(q, sea, jag);
  else if (uMiniShape < 2.5) m = miniIslet(q, sea, jag);
  else m = miniLake(q, sea, jag);
  // the stack is the detail layer: calm under water, livelier on land
  float H = max(uMiniHeights.x, 1e-4);
  float landMask = smoothstep(sea, sea + 0.12 * H, m);
  m += (stackH01 - 0.25) * mix(uMiniDetail.y, uMiniDetail.x, landMask);
  if (uMiniDetail.w > 0.0 && uMiniDetail.z > 0.5) {
    float cliff = smoothstep(sea + 0.08 * H, sea + 0.3 * H, m);
    m = mix(m, miniTerrace(m, uMiniDetail.z), uMiniDetail.w * cliff);
  }
  return max(m, 0.0);
}
`
);
const f = Math.fround;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function smoothstep(e0, e1, x) {
  const t = clamp(f(f(x - e0) / f(e1 - e0)), 0, 1);
  return f(f(t * t) * f(3 - f(2 * t)));
}
const mix = (a, b, t) => f(a + f(f(b - a) * t));
const fract = (v) => f(v - Math.floor(v));
function vec4Of(uniform) {
  const v = uniform?.value;
  if (!v) return [0, 0, 0, 0];
  if (Array.isArray(v)) return v;
  return [v.x ?? 0, v.y ?? 0, v.z ?? 0, v.w ?? 0];
}
function readMini(u) {
  return {
    shape: Number(u.uMiniShape?.value ?? 0),
    frame: vec4Of(u.uMiniFrame),
    geometry: vec4Of(u.uMiniGeometry),
    heights: vec4Of(u.uMiniHeights),
    wobble: vec4Of(u.uMiniWobble),
    detail: vec4Of(u.uMiniDetail)
  };
}
function wobble(M, a) {
  const [p1, p2, p3, amp] = M.wobble;
  return f(1 + f(amp * f(f(0.55 * Math.sin(a + p1)) + f(0.3 * Math.sin(2 * a + p2)) + f(0.15 * Math.sin(3 * a + p3)))));
}
function terraceMini(h, steps) {
  const t = f(h * steps);
  const s = smoothstep(0.18, 0.82, fract(t));
  return f(f(Math.floor(t) + s) / steps);
}
function cove(M, qx, qy, sea, jag) {
  const r = f(Math.hypot(qx, qy));
  const a = Math.atan2(qx, qy);
  const [g0, g1, g2, cw] = M.geometry;
  const [hl, hd, hb, hp] = M.heights;
  const R = f(f(g0 * wobble(M, a)) + jag);
  const T = g1;
  const bowl = f(1 - smoothstep(R - cw, R + cw, r));
  const ring = f(1 - smoothstep(R + T - cw * 2, R + T + cw * 2, r));
  const back = smoothstep(0.25, -0.35, qy);
  let land = Math.max(ring, back);
  let open = f(1 - smoothstep(g2 - 0.1, g2 + 0.1, Math.abs(a)));
  open = f(open * smoothstep(-0.05, 0.25, qy));
  land = f(f(land * f(1 - open)) * f(1 - bowl));
  const floorH = f(sea - f(hd * f(0.55 + f(0.45 * smoothstep(-0.2, 1.1, qy)))));
  const bowlH = mix(f(sea + hb), f(sea - f(hd * 0.6)), smoothstep(f(-R * 0.9), f(R * 0.75), qy));
  const taper = mix(1, 0.58, smoothstep(-0.1, 0.9, qy));
  const landH = f(f(sea + f(f(hl * f(0.86 + f(0.14 * smoothstep(0, -1, qy)))) * taper)) + f(f(hp * smoothstep(-0.2, -1.1, qy)) * f(0.6 + f(0.4 * Math.abs(qx)))));
  const wet = mix(floorH, bowlH, bowl);
  return mix(wet, landH, land);
}
function islet(M, qx, qy, sea, jag) {
  const r = f(Math.hypot(qx, qy));
  const a = Math.atan2(qx, qy);
  const [g0, g1, g2, cw] = M.geometry;
  const [hl, hd, hb, hp] = M.heights;
  const R = f(f(g0 * wobble(M, a)) + jag);
  const s = f(R - r);
  const inner = smoothstep(0, f(R * 0.8), s);
  const dome = f(1 - f(f(1 - inner) * f(1 - inner)));
  const hLand = f(f(sea + hb) + f(hl * dome));
  const hSea = f(f(sea - 0.02) - f(hd * smoothstep(0, f(g1 * 0.6), -s)));
  let h = mix(hSea, hLand, smoothstep(-cw, cw, s));
  const c2x = f(-0.45 * f(g2 * R));
  const c2y = f(-0.89 * f(g2 * R));
  const dx = f(qx - c2x);
  const dy = f(qy - c2y);
  const d2 = f(f(dx * dx) + f(dy * dy));
  h = f(h + f(f(hp * f(Math.exp(-d2 / Math.max(f(f(R * R) * 0.1), 1e-4)))) * smoothstep(0, f(cw * 2), s)));
  return h;
}
function lake(M, qx, qy, sea, jag) {
  const r = f(Math.hypot(qx, qy));
  const a = Math.atan2(qx, qy);
  const [g0, g1, g2, cw] = M.geometry;
  const [hl, hd, hb, hp] = M.heights;
  const R = f(f(g0 * wobble(M, a)) + jag);
  const s = f(R - r);
  const basin = smoothstep(-cw, cw, s);
  const hLake = f(f(sea - 0.015) - f(hd * smoothstep(0, f(R * 0.7), s)));
  const rise = smoothstep(0, g1, -s);
  const range = f(f(smoothstep(-0.05, -g2, qy) * f(0.55 + f(0.45 * smoothstep(0.2, 0.9, Math.abs(qx))))) + f(0.35 * smoothstep(0.55, 1, Math.abs(qx))));
  const front = mix(1, 0.3, smoothstep(0.15, 0.95, qy));
  const hLand = f(f(sea + hb) + f(f(f(hl * front) + f(hp * range)) * rise));
  return mix(hLand, hLake, basin);
}
function miniComposeCPU(u, x, z, stackH01) {
  const M = readMini(u);
  if (!(M.shape > 0.5)) return stackH01;
  if ((u.uInfiniteMode?.value ?? 0) > 0.5) return stackH01;
  const half = Math.max(f(u.uBoardHalf?.value ?? 1), 1);
  const sea = f(f(u.uTerrainFormationSeaLevel?.value ?? 0) / Math.max(f(u.uHeightScale?.value ?? 1), 1));
  const px = f(f(f(x) / half) - M.frame[2]);
  const py = f(f(f(z) / half) - M.frame[3]);
  const fx = M.frame[0];
  const fy = M.frame[1];
  const qx = f(f(px * fy) - f(py * fx));
  const qy = f(f(px * fx) + f(py * fy));
  const jag = f(f(stackH01 - 0.25) * 0.5);
  let m = M.shape < 1.5 ? cove(M, qx, qy, sea, jag) : M.shape < 2.5 ? islet(M, qx, qy, sea, jag) : lake(M, qx, qy, sea, jag);
  const [dLand, dSea, steps, strength] = M.detail;
  const H = Math.max(M.heights[0], 1e-4);
  const landMask = smoothstep(sea, f(sea + f(0.12 * H)), m);
  m = f(m + f(f(stackH01 - 0.25) * mix(dSea, dLand, landMask)));
  if (strength > 0 && steps > 0.5) {
    const cliff = smoothstep(f(sea + f(0.08 * H)), f(sea + f(0.3 * H)), m);
    m = mix(m, terraceMini(m, steps), f(strength * cliff));
  }
  return Math.max(m, 0);
}
const COMMON_UNIFORMS_GLSL = (
  /* glsl */
  `
uniform vec2  uSeedOffset;     // deterministic domain offset derived from seed
uniform float uFrequency;      // base noise frequency (1/world units)
uniform float uDryCanyon;
uniform float uHeightScale;    // world-space height of h01 == 1.0
uniform float uSeaLevel;       // world-space water height
uniform float uTerrainFormationSeaLevel; // frozen wetland-generation baseline
uniform float uAmplitude;      // overall noise strength multiplier
uniform float uStackNormalize; // 0 = legacy clamp, 1 = remap by output min/max
uniform float uStackOutMin;    // raw stack height mapped to 0 when normalized
uniform float uStackOutMax;    // raw stack height mapped to 1 when normalized
uniform float uTerrainSmoothing; // spatial low-pass blend for rounded hills
uniform float uPersistence;    // FBM gain
uniform float uLacunarity;     // FBM frequency multiplier
uniform float uRidge;          // ridged-mountain intensity
uniform float uWarp;           // domain warp strength
uniform float uFalloff;        // edge falloff width (0..1)
uniform float uEdgeFalloffMode; // 0 island, 1 mountains
uniform float uInfiniteMode;   // 0 = bounded Tile terrain, 1 = streamed Infinite terrain
uniform float uBoardHalf;      // half board size in world units
uniform float uMiniTerrainBevel; // Mini corner chamfer in world units (0 elsewhere)
uniform float uMiniBevelRounded;
uniform float uChunkSize;      // internal chunk size in world units
${MINI_COMPOSITION_UNIFORMS_GLSL}
uniform vec3  uSunDir;         // normalized, pointing FROM surface TO sun
uniform vec3  uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform float uPaintEnabled;
uniform float uPaintOpacity;
uniform float uPaintBoardSize;
uniform float uPaintResolution;
uniform float uPaintBaseMult; // scales ONLY the procedural base term in heightAt() (0 = Empty Terrain)
uniform sampler2D uPaintHeightTexture;
#ifdef SURFACE_PAINT_LAYERS
uniform highp sampler2DArray uPaintBiomeTexture;
#else
uniform sampler2D uPaintBiomeTexture;
#endif
uniform sampler2D uPaintPropsTexture;
uniform float uManualSurfaceMode;
uniform float uManualBaseGenerated;
uniform vec2 uManualSurfaceOrigin;
uniform vec2 uManualSurfaceSpan;
uniform sampler2D uManualSurfaceTextureA;
uniform sampler2D uManualSurfaceTextureB;
uniform float uManualEnabled;
uniform vec2 uManualOrigin;
uniform vec2 uManualSpan;
uniform sampler2D uManualHeightTexture;
uniform float uSplineEnabled;
uniform float uSplineResolution;
uniform vec2 uSplineOrigin;
uniform vec2 uSplineSpan;
uniform sampler2D uSplineHeightTexture;
uniform sampler2D uSplineMaskTexture;
uniform sampler2D uSplineAuxTexture;

// --- Noise Stack: per-layer continuous params (declared once, used by the
// codegen-injected stackHeight2D / stackHeight3D). MUST match MAX_LAYERS in
// src/engine/terrain/noise/NoiseStack.js.
#define MAX_NOISE_LAYERS 12
uniform float uLayerStrength[MAX_NOISE_LAYERS]; // strength * opacity (and solo gate)
uniform float uLayerScale[MAX_NOISE_LAYERS];    // primary frequency lane
uniform float uLayerSeed[MAX_NOISE_LAYERS];     // per-layer domain decorrelation
uniform vec4  uLayerParamsA[MAX_NOISE_LAYERS];  // type-specific continuous lanes
uniform vec4  uLayerParamsB[MAX_NOISE_LAYERS];
uniform vec4  uLayerMaskA[MAX_NOISE_LAYERS];    // height mask (min,max,falloff,flags)
uniform vec4  uLayerMaskB[MAX_NOISE_LAYERS];    // noise mask (scale,threshold,soft,invert)
uniform vec4  uLayerMaskC[MAX_NOISE_LAYERS];    // slope mask (min,max,falloff,invert)
uniform float uNoiseDebug;                      // debug view selector (0 = off)
uniform float uTileDebugView;                   // 0 off, 1 noise, 2 height, 3 biome
uniform sampler2D uImportNoiseTex;
uniform sampler2D uImportHeightTex;
uniform sampler2D uImportBiomeTex;
uniform sampler2D uImportImageryTex;
uniform float uImportNoiseMode;                 // 0 disabled/preview, 2 replace, 3 blend
uniform float uImportHeightMode;
uniform float uImportBiomeMode;
uniform float uImportImageryMode;
uniform float uImportNoiseBlend;
uniform float uImportHeightBlend;
uniform float uImportHeightStrength;
uniform float uImportHeightOffset;
uniform float uImportHeightMeters;
uniform vec2 uImportElevationRange; // minimum elevation and span, in meters
vec2 terrainHeightEncodingRange() {
  float lo = 0.0;
  float hi = uHeightScale;
  if (uInfiniteMode < 0.5 && uImportHeightMode > 1.5 && uImportHeightMeters > 0.5) {
    float a = uImportElevationRange.x * uImportHeightStrength + uImportHeightOffset;
    float b = (uImportElevationRange.x + uImportElevationRange.y) * uImportHeightStrength + uImportHeightOffset;
    lo = min(0.0, min(a, b));
    hi = max(uHeightScale * 1.35, max(a, b));
  }
  return vec2(lo, max(hi - lo, 1e-3));
}
uniform float uImportBiomeBlend;
uniform float uImportImageryBlend;

// Zero-valued loop-unroll guard (documented with the FBM helpers below).
#ifndef TERRAIN_LOOP_GUARD
#define TERRAIN_LOOP_GUARD
uniform int uLoopGuard;
#endif

// Studio height bake region (world XZ). Single cell: origin=(-half,-half), span=boardSize.
uniform vec2 uBakeOrigin;
uniform vec2 uBakeSpan;
// Live/baked hybrid. The bake stores the exact field at texel centres; once a
// screen pixel spans a third of a texel or more, a bilinear fetch (height +
// packed normal + curvature) is visually indistinguishable from evaluating
// the procedural field, so the full noise stack is only evaluated for extreme
// close-ups. uPixelWorldPerDist = world units per pixel per
// unit of view distance; uBakeBlend = footprint/texel ratio range live→baked.
uniform float uBakeTexelWorld;
uniform float uPixelWorldPerDist;
uniform vec2 uBakeBlend;

float terrainBakeBlendWeight(float viewDistance) {
  float ratio = viewDistance * uPixelWorldPerDist / max(uBakeTexelWorld, 1e-4);
  return smoothstep(uBakeBlend.x, uBakeBlend.y, ratio);
}


// Erosion height-offset field (studio / tile mode). The terrain height is fully
// analytic — there is no stored heightmap to carve — so erosion is expressed as
// an additive, world-space SIGNED height delta (eroded - base) over the bake
// region, sampled in heightAt() exactly like the paint offset. R = delta in
// world units. uErosionEnabled == 0 makes it a free no-op everywhere.
uniform sampler2D uErosionOffsetTex;
uniform float uErosionEnabled;
// Destruction Lab stores signed crater displacement in R and persistent scorch
// intensity in G over the bounded Studio assembly.
uniform sampler2D uDestructionTexture;
uniform float uDestructionEnabled;
uniform vec2 uDestructionOrigin;
uniform vec2 uDestructionSpan;

vec2 tileUvAt(vec2 xz) { return xz / (2.0 * uBoardHalf) + vec2(0.5); }
// World rect the imported HEIGHT map covers: (originX, originZ, spanX, spanZ).
// Defaults to the single origin cell (== tileUvAt) so plain image imports are
// unchanged; real-world imports widen it to the tile-assembly union so each
// cell shows its own geography instead of a clamped edge stretch.
uniform vec4 uImportHeightRegion;
vec2 importHeightUvAt(vec2 xz) { return (xz - uImportHeightRegion.xy) / uImportHeightRegion.zw; }
float importedMapValue(sampler2D tex, vec2 uv) {
  vec3 c = textureLod(tex, clamp(uv, 0.0, 1.0), 0.0).rgb;
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// --- Tile mode (multi-cell studio assembly) ---------------------------------
// When uUseTiles > 0.5 the studio board is a grid of square cells. A small
// occupancy texture (1 = occupied) drives an edge falloff that fades ONLY at
// the assembly's outer rim, so neighbouring cells meet seamlessly. A single
// tile is handled by the legacy origin-centred path (uUseTiles stays 0), which
// keeps that case byte-identical to before.
uniform sampler2D uTileOccupancy;   // R8, uTileGridDim cells, 1 = occupied
uniform vec2  uTileGridOrigin;      // world XZ of the min-cell corner (cell 0,0)
uniform vec2  uTileGridDim;         // grid size in cells (cols, rows)
uniform float uTileCellSize;        // one cell's world size (== single board)
uniform float uUseTiles;            // 0 = legacy single board, 1 = tile assembly
uniform float uTileShape;           // 0 = square, 1 = circle
uniform float uTileDiskRadius;      // world-space disk outer radius

float rimFalloff(float t) {
  t = clamp(t, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

float stackSoftClamp(float h) {
  if (h <= 0.0) return 0.0;
  if (h <= 1.0) return h;
  return min(1.35, 1.0 + 0.35 * (1.0 - exp(-(h - 1.0) / 0.35)));
}

float finalizeStackHeight(float h) {
  if (uStackNormalize < 0.5) return clamp(h, 0.0, 1.35);
  float outMin = uStackOutMin;
  float outMax = max(uStackOutMax, outMin + 0.0001);
  return stackSoftClamp((h - outMin) / (outMax - outMin));
}

// Hard disk clip: 1 inside the rendered disk, 0 outside. Pure visibility mask —
// it does NOT attenuate height, so it never produces a half-height boundary.
float diskMask(vec2 xz) {
  return step(length(xz), uTileDiskRadius);
}

// Inward island attenuation for the disk. 1 well inside the disk, fading to 0
// EXACTLY at the perimeter over a band whose width is uFalloff cell-widths, so
// the whole fade lives inside the boundary. uFalloff == 0 disables it entirely.
float diskIsland(vec2 xz) {
  float band = uFalloff * uTileCellSize;
  if (band <= 0.0) return 1.0;
  float t = clamp((uTileDiskRadius - length(xz)) / band, 0.0, 1.0);
  return rimFalloff(t);
}

float tileOccAt(vec2 cell) {
  if (cell.x < 0.0 || cell.y < 0.0 ||
      cell.x > uTileGridDim.x - 0.5 || cell.y > uTileGridDim.y - 0.5) return 0.0;
  vec2 uv = (cell + 0.5) / uTileGridDim;
  return step(0.5, textureLod(uTileOccupancy, uv, 0.0).r);
}

// Per-cell, occupancy-aware island falloff. Each side fades toward its edge
// only when the neighbour across that edge is empty; a present neighbour keeps
// the factor at 1 across the shared edge so both cells meet at full height.
float tileFalloff(vec2 xz) {
  if (uFalloff <= 0.0) return 1.0;            // no edge attenuation
  vec2 rel = (xz - uTileGridOrigin) / uTileCellSize;
  vec2 cell = floor(rel);
  vec2 lc = (rel - cell) * 2.0 - 1.0;        // [-1,1] within the cell
  float band = uFalloff;
  float fXp = mix(smoothstep(0.0, band, 1.0 - lc.x), 1.0, tileOccAt(cell + vec2( 1.0, 0.0)));
  float fXn = mix(smoothstep(0.0, band, 1.0 + lc.x), 1.0, tileOccAt(cell + vec2(-1.0, 0.0)));
  float fZp = mix(smoothstep(0.0, band, 1.0 - lc.y), 1.0, tileOccAt(cell + vec2(0.0,  1.0)));
  float fZn = mix(smoothstep(0.0, band, 1.0 + lc.y), 1.0, tileOccAt(cell + vec2(0.0, -1.0)));
  return fXp * fXn * fZp * fZn;
}

// Vertex helper: classify a perimeter (skirt) position. A cell boundary where
// exactly one side is occupied is an OUTER edge -> becomes the diorama wall;
// a boundary between two occupied cells is an interior seam (no wall). Robust
// to the float ambiguity of points sitting exactly on a boundary by testing
// the occupancy of the two cells either side of the nearest grid line.
// Returns (onOuter, outDir.x, outDir.z) with outDir pointing toward empty space.
vec3 tileWall(vec2 xz) {
  vec2 rel = (xz - uTileGridOrigin) / uTileCellSize;
  float e = 2.0 / max(uTileCellSize, 1.0);   // ~1 world unit, in cell units
  float fx = floor(rel.x);
  float fz = floor(rel.y);
  // vertical boundary (constant X) at the nearest grid line
  float nx = floor(rel.x + 0.5);
  float onXB = step(abs(rel.x - nx), e);
  float occXL = tileOccAt(vec2(nx - 1.0, fz));
  float occXR = tileOccAt(vec2(nx, fz));
  float wallX = onXB * abs(occXL - occXR);
  // horizontal boundary (constant Z)
  float nz = floor(rel.y + 0.5);
  float onZB = step(abs(rel.y - nz), e);
  float occZD = tileOccAt(vec2(fx, nz - 1.0));
  float occZU = tileOccAt(vec2(fx, nz));
  float wallZ = onZB * abs(occZD - occZU);
  return vec3(wallX + wallZ, (occXL - occXR) * wallX, (occZD - occZU) * wallZ);
}

// 1 on a cell perimeter between two occupied cells (no wall).
float tileInteriorSeam(vec2 xz) {
  vec3 tw = tileWall(xz);
  if (tw.x > 0.5) return 0.0;
  vec2 rel = (xz - uTileGridOrigin) / uTileCellSize;
  vec2 lc = (rel - floor(rel)) * 2.0 - 1.0;
  float band = 2.0 / max(uTileCellSize, 1.0);
  return step(1.0 - band, max(abs(lc.x), abs(lc.y)));
}


// 1 when the world XZ lies inside an occupied tile cell.
float tileOccupiedAt(vec2 xz) {
  if (uUseTiles < 0.5) return 1.0;
  vec2 rel = (xz - uTileGridOrigin) / uTileCellSize;
  float occ = tileOccAt(floor(rel));
  if (uTileShape > 0.5) occ *= diskMask(xz);
  return occ;
}

// Inward island attenuation for the whole assembly (square per-cell rim or the
// circular disk profile). Clipping/visibility is handled separately by
// tileOccupiedAt / diskMask, so this never causes a half-height boundary.
float assemblyFalloff(vec2 xz) {
  float squareFalloff = tileFalloff(xz);
  float circleFalloff = diskIsland(xz);
  return mix(squareFalloff, circleFalloff, step(0.5, uTileShape));
}
`
);
const NEAR_BAKE_GLSL = (
  /* glsl */
  `
uniform sampler2D uNearBakeTex;
uniform vec2 uNearBakeOrigin;
uniform vec2 uNearBakeSpan;
uniform float uNearBakeTexelWorld;
uniform float uUseNearBake;

vec2 nearBakedUvAt(vec2 xz) {
  return (xz - uNearBakeOrigin) / max(uNearBakeSpan, vec2(1.0));
}

float terrainNearBakeBlendWeight(vec2 xz, float viewDistance) {
  if (uUseNearBake < 0.5) return 0.0;
  vec2 uv = nearBakedUvAt(xz);
  vec2 border = min(uv, 1.0 - uv) * uNearBakeSpan;
  float inside = clamp(min(border.x, border.y) / max(uNearBakeTexelWorld * 16.0, 1e-4), 0.0, 1.0);
  float ratio = viewDistance * uPixelWorldPerDist / max(uNearBakeTexelWorld, 1e-4);
  return inside * smoothstep(uBakeBlend.x, uBakeBlend.y, ratio);
}
`
);
const NEAR_BAKE_BLOCK = `#define TERRAIN_NEAR_BAKE 1
${NEAR_BAKE_GLSL}`;
const STUDIO_CLIMATE_CACHE_GLSL = (
  /* glsl */
  `
uniform sampler2D uTerrainBiomeTex;
uniform float uUseTerrainBiomeTex;

Climate terrainStudioClimateAt(vec2 xz) {
  vec2 p = xz * uFrequency + uSeedOffset;
  Climate result = Climate(0.0, 0.0, 0.0, 0.0, 0.0);
  if (uUseTerrainBiomeTex > 0.5) {
    vec4 baked = textureLod(uTerrainBiomeTex, bakedUvAt(xz), 0.0);
    result = Climate(baked.r, baked.g, baked.b, baked.a, fbm3(p * 0.700 + vec2(631.4, 199.2)));
  } else {
    result = climateAt(p);
  }
  return result;
}
`
);
const CLIMATE_CACHE_BLOCK = `#define TERRAIN_CLIMATE_CACHE 1
${STUDIO_CLIMATE_CACHE_GLSL}`;
const INFINITE_CLIMATE_GLSL = (
  /* glsl */
  `
Climate terrainInfiniteClimateAt(vec2 xz, vec4 field, float available) {
  vec2 p = xz * uFrequency + uSeedOffset;
  Climate result = Climate(0.0, 0.0, 0.0, 0.0, 0.0);
  if (available > 0.5) {
    vec2 b = p * uBiomeScale;
    result = Climate(field.g, field.b, field.a,
      fbm3(b * 0.190 + vec2(157.1, 423.7)),
      fbm3(p * 0.700 + vec2(631.4, 199.2)));
  } else {
    result = climateAt(p);
  }
  return result;
}
`
);
const MAX_FRAGMENT_SAMPLERS = 16;
const SAMPLER_DECL = /uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler\w+\s+(\w+)\s*;/g;
const FUNCTION_HEAD = /\b(?:void|float|int|uint|bool|[biu]?vec[234]|mat[234]|[A-Z]\w*)\s+(\w+)\s*\([^;{)]*\)\s*\{/g;
const IDENTIFIER = /\b[A-Za-z_]\w*\b/g;
function countReferencedSamplers(source) {
  const text = String(source).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const samplers = new Set([...text.matchAll(SAMPLER_DECL)].map((m) => m[1]));
  const bodies = /* @__PURE__ */ new Map();
  for (const head of text.matchAll(FUNCTION_HEAD)) {
    let depth = 0;
    let end = head.index + head[0].length - 1;
    for (; end < text.length; end++) {
      if (text[end] === "{") depth++;
      else if (text[end] === "}" && --depth === 0) break;
    }
    const body = text.slice(head.index + head[0].length, end);
    bodies.set(head[1], (bodies.get(head[1]) || "") + "\n" + body);
  }
  if (!bodies.has("main")) return samplers.size;
  const reached = /* @__PURE__ */ new Set(["main"]);
  const queue = ["main"];
  const used = /* @__PURE__ */ new Set();
  while (queue.length) {
    const body = bodies.get(queue.pop()) || "";
    for (const [id] of body.matchAll(IDENTIFIER)) {
      if (samplers.has(id)) used.add(id);
      else if (bodies.has(id) && !reached.has(id)) {
        reached.add(id);
        queue.push(id);
      }
    }
  }
  return used.size;
}
function fitSamplerBudget(source, maxSamplers = MAX_FRAGMENT_SAMPLERS) {
  let out = source;
  for (const block of [CLIMATE_CACHE_BLOCK, NEAR_BAKE_BLOCK]) {
    if (countReferencedSamplers(out) <= maxSamplers) break;
    if (out.includes(block)) out = out.replace(block, "");
  }
  return out;
}
const fitNearBake = fitSamplerBudget;
const TERRAIN_HEIGHT_TEX_GLSL = (
  /* glsl */
  `
uniform sampler2D uTerrainHeightTex;
uniform float uUseTerrainHeightTex;   // 1 = sample the baked texture, 0 = live field
vec2 bakedUvAt(vec2 xz) { return (xz - uBakeOrigin) / max(uBakeSpan, vec2(1.0)); }
float bakedHeightAt(vec2 xz) {
  return textureLod(uTerrainHeightTex, bakedUvAt(xz), 0.0).a * uHeightScale;
}
// Packed bake texel: R,G = geometric normal x,z (y is positive and implied),
// B = curvature ((hX + hZ) / 2 - hC) / eps, A = height / heightScale.
vec3 bakedNormalFromTexel(vec4 texel) {
  return vec3(texel.r, sqrt(max(1.0 - texel.r * texel.r - texel.g * texel.g, 0.0)), texel.g);
}
float terrainBakeWeight(float viewDistance) {
  if (uInfiniteMode > 0.5 || uUseTerrainHeightTex < 0.5) return 0.0;
  return terrainBakeBlendWeight(viewDistance);
}

`
);
const INFINITE_FIELD_CACHE_GLSL = (
  /* glsl */
  `
uniform sampler2D uInfiniteFieldTex0;
uniform sampler2D uInfiniteFieldTex1;
uniform sampler2D uInfiniteFieldTex2;
uniform vec2 uInfiniteFieldOrigin0;
uniform vec2 uInfiniteFieldOrigin1;
uniform vec2 uInfiniteFieldOrigin2;
uniform vec2 uInfiniteFieldSpan0;
uniform vec2 uInfiniteFieldSpan1;
uniform vec2 uInfiniteFieldSpan2;
uniform vec3 uInfiniteFieldReady;
uniform float uUseInfiniteFieldCache;

// Explicit bilinear filtering keeps full float height precision on devices
// without OES_texture_float_linear. UVs address texel centres exactly.
vec4 infiniteFieldBilinear(sampler2D field, vec2 uv) {
  ivec2 size = textureSize(field, 0);
  vec2 p = uv * vec2(size) - 0.5;
  ivec2 base = ivec2(floor(p));
  vec2 f = fract(p);
  ivec2 hi = size - 1;
  vec4 a = texelFetch(field, clamp(base, ivec2(0), hi), 0);
  vec4 b = texelFetch(field, clamp(base + ivec2(1, 0), ivec2(0), hi), 0);
  vec4 c = texelFetch(field, clamp(base + ivec2(0, 1), ivec2(0), hi), 0);
  vec4 d = texelFetch(field, clamp(base + ivec2(1), ivec2(0), hi), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

bool infiniteFieldUv(vec2 xz, vec2 origin, vec2 span, out vec2 uv) {
  uv = (xz - origin) / max(span, vec2(1.0));
  return all(greaterThanEqual(uv, vec2(0.0)))
    && all(lessThanEqual(uv, vec2(1.0)));
}

float infiniteFieldBlend(vec2 uv) {
  vec2 edge = min(uv, 1.0 - uv);
  return smoothstep(0.02, 0.18, min(edge.x, edge.y));
}

vec4 infiniteFieldSampleAt(vec2 xz, out float available) {
  vec2 uv = vec2(0.0);
  vec4 nearField = vec4(0.0);
  vec4 middleField = vec4(0.0);
  vec4 field = vec4(0.0);
  float nearWeight = 0.0;
  float middleWeight = 0.0;
  bool hasNear = false;
  bool hasMiddle = false;
  available = 0.0;
  if (uUseInfiniteFieldCache > 0.5) {
    if (uInfiniteFieldReady.x > 0.5
        && infiniteFieldUv(xz, uInfiniteFieldOrigin0, uInfiniteFieldSpan0, uv)) {
      hasNear = true;
      nearField = infiniteFieldBilinear(uInfiniteFieldTex0, uv);
      nearWeight = infiniteFieldBlend(uv);
    }
    // Do not fetch hidden outer levels in the high-resolution interior.
    if (nearWeight < 1.0) {
      if (uInfiniteFieldReady.y > 0.5
          && infiniteFieldUv(xz, uInfiniteFieldOrigin1, uInfiniteFieldSpan1, uv)) {
        hasMiddle = true;
        middleField = infiniteFieldBilinear(uInfiniteFieldTex1, uv);
        middleWeight = infiniteFieldBlend(uv);
      }
      if (middleWeight < 1.0 && uInfiniteFieldReady.z > 0.5
          && infiniteFieldUv(xz, uInfiniteFieldOrigin2, uInfiniteFieldSpan2, uv)) {
        field = infiniteFieldBilinear(uInfiniteFieldTex2, uv);
        available = 1.0;
      }
      if (hasMiddle) {
        field = mix(field, middleField, available > 0.5 ? middleWeight : 1.0);
        available = 1.0;
      }
    }
    if (hasNear) {
      field = mix(field, nearField, available > 0.5 ? nearWeight : 1.0);
      available = 1.0;
    }
  }
  return field;
}

float terrainCachedHeightAt(vec2 xz) {
  float available = 0.0;
  vec4 field = infiniteFieldSampleAt(xz, available);
  // Statement branch (not ?:) so the procedural fallback is skipped wherever
  // the cache covers the fragment instead of being evaluated and discarded.
  if (available > 0.5) return field.r * uHeightScale;
  return heightAt(xz);
}
`
);
const TERRAIN_CLIMATE_CACHE_GLSL = (
  /* glsl */
  `
uniform sampler2D uTerrainBiomeTex;
uniform float uUseTerrainBiomeTex;

Climate terrainCachedClimateAt(vec2 xz) {
  vec2 p = xz * uFrequency + uSeedOffset;
  float temp = 0.0;
  float moist = 0.0;
  float cont = 0.0;
  float erosion = 0.0;
  float region = 0.0;
  float cached = 0.0;
  if (uInfiniteMode < 0.5 && uUseTerrainBiomeTex > 0.5) {
    vec4 baked = textureLod(uTerrainBiomeTex, bakedUvAt(xz), 0.0);
    temp = baked.r;
    moist = baked.g;
    cont = baked.b;
    erosion = baked.a;
    region = fbm3(p * 0.700 + vec2(631.4, 199.2));
    cached = 1.0;
  } else if (uInfiniteMode > 0.5) {
    float available = 0.0;
    vec4 field = infiniteFieldSampleAt(xz, available);
    if (available > 0.5) {
      vec2 b = p * uBiomeScale;
      temp = field.g;
      moist = field.b;
      cont = field.a;
      erosion = fbm3(b * 0.190 + vec2(157.1, 423.7));
      region = fbm3(p * 0.700 + vec2(631.4, 199.2));
      cached = 1.0;
    }
  }
  if (cached < 0.5) {
    vec2 b = p * uBiomeScale;
    cont = fbm3(b * 0.085 + vec2(211.3, 57.9));
    temp = clamp(fbm3(b * 0.150 + vec2(71.7, 313.1)) * 1.5 - 0.25 + uTempBias, 0.0, 1.0);
    moist = clamp(fbm3(b * 0.130 * uMoistScale + vec2(91.7, 53.9)) * 1.5 - 0.25 + uMoistBias, 0.0, 1.0);
    erosion = fbm3(b * 0.190 + vec2(157.1, 423.7));
    region = fbm3(p * 0.700 + vec2(631.4, 199.2));
  }
  return Climate(temp, moist, cont, erosion, region);
}
`
);
const MANUAL_SURFACE_WEIGHTS_GLSL = (
  /* glsl */
  `
vec2 manualSurfaceUvAt(vec2 xz) {
  return (xz - uManualSurfaceOrigin) / max(uManualSurfaceSpan, vec2(1.0));
}

vec4 manualSurfaceWeightsAAt(vec2 xz) {
  vec2 uv = manualSurfaceUvAt(xz);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  // Manual Terrain's packed maps are bound to the existing paint biome/props
  // units while Manual mode is active. Reusing those units avoids adding a
  // second sampler pair to the terrain surface program.
  #ifdef SURFACE_PAINT_LAYERS
  return vec4(0.0);
  #else
  return textureLod(uPaintBiomeTexture, uv, 0.0);
  #endif
}

vec4 manualSurfaceWeightsBAt(vec2 xz) {
  vec2 uv = manualSurfaceUvAt(xz);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  return textureLod(uPaintPropsTexture, uv, 0.0);
}
`
);
const IMPORTED_IMAGERY_ALBEDO_GLSL = (
  /* glsl */
  `
vec3 applyImportedImageryAlbedo(vec3 baseAlbedo, vec2 xz) {
  // Keep a definitely-initialized result on every control-flow path. Some
  // ANGLE/D3D compilers warn about the conditional early-return form even
  // though the source has a fallback return.
  vec3 result = baseAlbedo;
  if (uInfiniteMode < 0.5 && uImportImageryMode > 1.5) {
    vec2 imageryUv = importHeightUvAt(xz);
    if (imageryUv.x >= 0.0 && imageryUv.x <= 1.0 && imageryUv.y >= 0.0 && imageryUv.y <= 1.0) {
      vec3 imageryColor = textureLod(uImportImageryTex, clamp(imageryUv, 0.0, 1.0), 0.0).rgb;
      result = imageryColor;
      if (uImportImageryMode > 2.5) {
        result = mix(baseAlbedo, imageryColor, uImportImageryBlend);
      }
    }
  }
  return result;
}
`
);
const WATER_DEPTH_PULL_GLSL = (
  /* glsl */
  `
uniform float uWaterDepthPull;
vec4 waterClipPosition(vec4 worldPosition) {
  vec4 viewPosition = viewMatrix * worldPosition;
  // Perspective only: scaling an orthographic view position would move it on screen.
  if (projectionMatrix[2][3] != 0.0) viewPosition.xyz *= 1.0 - uWaterDepthPull;
  return projectionMatrix * viewPosition;
}
`
);
const WATER_TILE_MASK_GLSL = (
  /* glsl */
  `
uniform float uWallThickness;

float waterTileOccupiedAt(vec2 xz) {
  if (uUseTiles < 0.5) return 1.0;
  float wall = max(uWallThickness, 0.0);
  if (uTileShape > 0.5) {
    // The circular plinth wall stays at the analytic disk radius. Expanding
    // only the water mask would create a visibly unsupported floating annulus.
    return step(length(xz), uTileDiskRadius);
  }
  vec2 rel = (xz - uTileGridOrigin) / uTileCellSize;
  vec2 cell = floor(rel);
  vec2 local = rel - cell;
  float band = wall / max(uTileCellSize, 1.0);
  float occupied = tileOccAt(cell);
  if (local.x <= band) occupied = max(occupied, tileOccAt(cell + vec2(-1.0, 0.0)));
  if (local.x >= 1.0 - band) occupied = max(occupied, tileOccAt(cell + vec2(1.0, 0.0)));
  if (local.y <= band) occupied = max(occupied, tileOccAt(cell + vec2(0.0, -1.0)));
  if (local.y >= 1.0 - band) occupied = max(occupied, tileOccAt(cell + vec2(0.0, 1.0)));
  if (local.x <= band && local.y <= band)
    occupied = max(occupied, tileOccAt(cell + vec2(-1.0, -1.0)));
  if (local.x <= band && local.y >= 1.0 - band)
    occupied = max(occupied, tileOccAt(cell + vec2(-1.0, 1.0)));
  if (local.x >= 1.0 - band && local.y <= band)
    occupied = max(occupied, tileOccAt(cell + vec2(1.0, -1.0)));
  if (local.x >= 1.0 - band && local.y >= 1.0 - band)
    occupied = max(occupied, tileOccAt(cell + vec2(1.0, 1.0)));
  return occupied;
}
`
);
const NOISE_GLSL = (
  /* glsl */
  `
// --- hash without sine precision issues (Dave Hoskins) -----------------------
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// --- quintic value noise -----------------------------------------------------
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT2 = mat2(0.80, -0.60, 0.60, 0.80);
${TERRAIN_DETAIL_GLSL}

// NOTE: OCTAVES is a #define injected by the material. Loop bounds add the
// zero-valued uLoopGuard (see below) so they are not unrolled; never add a
// break or an implicit-derivative texture lookup inside these loops.
// Loop-unroll guard. GL initializes every uniform to 0 and nothing ever sets
// this one, so trip counts are unchanged; but because the bounds are no longer
// compile-time constants, ANGLE/FXC keeps real loops instead of unrolling every
// octave of every FBM call site. That shrinks the D3D programs (much faster cold
// compiles) and also runs faster. Safe because no loop body samples a texture
// with implicit derivatives (gradient ops in dynamic loops break FXC).
#ifndef TERRAIN_LOOP_GUARD
#define TERRAIN_LOOP_GUARD
uniform int uLoopGuard;
#endif

// --- standard FBM at full octave count (rolling hills / plains) --------------
float fbm(vec2 p) {
  float amp = 0.5;
  float sum = 0.0;
  float norm = 0.0;
  for (int i = 0; i < OCTAVES + uLoopGuard; i++) {
    float keep = octaveKeep(float(i), float(OCTAVES));
    sum += amp * keep * vnoise(p);
    norm += amp * keep;
    amp *= uPersistence;
    p = ROT2 * p * uLacunarity;
  }
  return sum / max(norm, 1e-4);
}

// --- low-cost 4-octave FBM (domain warp, masks, moisture) --------------------
float fbm4(vec2 p) {
  float amp = 0.5;
  float sum = 0.0;
  float norm = 0.0;
  for (int i = 0; i < 4 + uLoopGuard; i++) {
    sum += amp * vnoise(p);
    norm += amp;
    amp *= uPersistence;
    p = ROT2 * p * uLacunarity;
  }
  return sum / max(norm, 1e-4);
}

// --- ridged multifractal (mountain chains) -----------------------------------
float ridgedFBM(vec2 p) {
  float amp = 0.5;
  float sum = 0.0;
  float norm = 0.0;
  float carry = 1.0;
  for (int i = 0; i < OCTAVES + uLoopGuard; i++) {
    float keep = octaveKeep(float(i), float(OCTAVES));
    float v = 1.0 - creaseAbs(vnoise(p) * 2.0 - 1.0);
    v = v * v;
    sum += amp * keep * v * carry;     // spectral weighting: detail follows ridges
    carry = clamp(v * 1.4, 0.0, 1.0);
    norm += amp * keep;
    amp *= uPersistence;
    p = ROT2 * p * uLacunarity;
  }
  return sum / max(norm, 1e-4);
}
`
);
function buildHeightGLSL(stackBody2D) {
  let graphFunctions = "";
  if (typeof stackBody2D === "string" && stackBody2D.includes("/*__TERRAIN_GRAPH_FUNCTIONS__*/")) {
    const [, remainder = ""] = stackBody2D.split("/*__TERRAIN_GRAPH_FUNCTIONS__*/");
    const [functions = "", body = ""] = remainder.split("/*__TERRAIN_GRAPH_BODY__*/");
    graphFunctions = functions;
    stackBody2D = body;
  }
  return (
    /* glsl */
    `
${NOISE_STACK_PRIMS2D_GLSL}
${NOISE_STACK_MASKS2D_GLSL}
${DRY_CANYON_HEIGHT_GLSL}

// Canyon/badlands strata: smooth terrace steps. C1-smooth so normals stay
// clean. Used by the legacy recipe and the Terrace modifier layer.
float terrace(float h, float steps) {
  float t = h * steps;
  float s = smoothstep(0.20, 0.80, fract(t));
  return (floor(t) + s) / steps;
}

// The original biome-coupled recipe (layers 1-6), returning h in ~0..1.35
// BEFORE island falloff and the uHeightScale multiply (the wrapper applies
// those to the whole stack). This is the legacy noise type.
float legacyShape2D(vec2 xz, Climate c) {
  if (uDryCanyon > 0.5 && uInfiniteMode < 0.5) return dryCanyonHeight(xz * uFrequency, uSeedOffset, uWarp, uRidge);
  vec2 p = xz * uFrequency + uSeedOffset;
  BiomeWeights bw = biomeWeightsAt(c);

  // layer 1: domain warp (canyons reduce warp so strata stay crisp)
  vec2 w = vec2(
    fbm4(p + vec2(13.7, 41.3)),
    fbm4(p + vec2(87.2,  9.1))
  );
  vec2 q = p + (w - 0.5) * uWarp * (1.0 - bw.canyon * 0.5);

  // layer 2: rolling base terrain, amplitude shaped per biome
  float base = fbm(q);
  float baseAmp = 0.30 * (1.0 - bw.desert * 0.45) * (1.0 - bw.wetland * 0.75);
  float h = base * baseAmp + 0.06;

  // layer 3: desert dunes — anisotropic ridge pattern, gentle amplitude
  float dune = 1.0 - abs(vnoise(vec2(q.x * 2.2 + q.y * 0.4, q.y * 0.8) + vec2(311.7, 89.1)) * 2.0 - 1.0);
  h += dune * dune * 0.05 * bw.desert;

  // layer 4: ridged mountain chains — chain noise picks WHERE within a
  // mountain-friendly climate; deserts and wetlands suppress them
  float ridge = ridgedFBM(q * 1.7 + vec2(31.4, 27.2));
  float smoothAmt = clamp(uTerrainSmoothing, 0.0, 1.0);
  float ridgeNeedle = pow(ridge, 1.35);
  float ridgeRounded = pow(ridge, 0.62) * 0.58;
  float ridgeShape = mix(ridgeNeedle, ridgeRounded, smoothAmt);
  float chain = smoothstep(0.34, 0.66, fbm4(q * 0.35 + vec2(5.1, 17.7)));
  float mountains = chain * mix(0.35, 1.0, bw.mountains)
                  * (1.0 - bw.desert * 0.85)
                  * (1.0 - bw.wetland);
  h += ridgeShape * mountains * uRidge * mix(1.15, 0.82, smoothAmt);

  // layer 5: wetlands settle just above the terrain formation baseline.
  // Live Sea Level moves only water and must not reshape existing terrain.
  float sea01 = uTerrainFormationSeaLevel / max(uHeightScale, 1.0);
  h = mix(h, sea01 + 0.012 + base * 0.03, bw.wetland * 0.85);

  // layer 6: canyon/badlands strata terracing
  h = mix(h, terrace(h, 14.0), bw.canyon * 0.75);

  return h;
}

${graphFunctions}

${MINI_COMPOSITION_GLSL}

// Codegen-injected noise stack. Accumulates h from the ordered layers; pw is
// the (possibly domain-warped) noise-domain coordinate shared by all layers.
// uAmplitude acts as a master strength multiplier for the entire stack.
float stackHeight2D(vec2 xz, Climate c) {
  vec2 pw = xz * uFrequency + uSeedOffset;
  float h = 0.0;
${stackBody2D}
  return h * uAmplitude;
}

float smoothedStackHeight2D(vec2 xz, Climate c) {
  float h = stackHeight2D(xz, c);
  float amt = clamp(uTerrainSmoothing, 0.0, 1.0);
  if (amt <= 0.0001) return h;

  float t = clamp(h / 1.35, 0.0, 1.0);
  float peakStart = 0.42;
  float peak = max(t - peakStart, 0.0);
  float peakMask = smoothstep(peakStart, 0.72, t);
  float compressed = peakStart + peak / (1.0 + amt * 3.2 * peak / (1.0 - peakStart));
  return mix(h, compressed * 1.35, peakMask * amt);
}

// Finalize: island falloff (studio board only) + clamp + world height scale.
float shapeHeight(vec2 xz, Climate c) {
  float proceduralH = smoothedStackHeight2D(xz, c);
  float h = proceduralH;
  if (uInfiniteMode < 0.5 && uImportNoiseMode > 1.5) {
    float importedNoise = importedMapValue(uImportNoiseTex, tileUvAt(xz)) * uAmplitude;
    h = (uImportNoiseMode > 2.5) ? mix(proceduralH, importedNoise, uImportNoiseBlend) : importedNoise;
  }
  if (uInfiniteMode < 0.5) {
    // rim == 1 means the terrain is unaffected at this point (full height).
    // uFalloff == 0 -> rim is 1 everywhere -> no island attenuation, no edge noise.
    float rim = 1.0;
    if (uUseTiles > 0.5) {
      // multi-cell assembly: affect only the outer rim (seamless interiors)
      rim = assemblyFalloff(xz);
    } else if (uFalloff > 0.0) {
      // island/continent falloff toward board edges (square+radial blend). The
      // fade lives entirely inside the boundary: rim hits 0 exactly at the edge.
      vec2 e = abs(xz) / uBoardHalf;
      float edge = mix(max(e.x, e.y), length(e) * 0.7071, 0.5);
      float t = clamp((1.0 - edge) / uFalloff, 0.0, 1.0);
      rim = rimFalloff(t);
    }
    if (uEdgeFalloffMode < 0.5) {
      h *= rim;
    } else {
      // Mountain edges preserve the existing terrain and add a noisy ridged
      // perimeter. uFalloff controls BOTH the band width (via rim) and the noise
      // amplitude, so a small value (0.05) is a subtle rim, not full-height peaks.
      float edgeMask = 1.0 - rim;
      vec2 edgeP = xz * uFrequency + uSeedOffset + vec2(173.7, 419.2);
      float edgeMountains = pow(ridgedFBM(edgeP * 2.35), 1.25);
      float edgeBreakup = vnoise(edgeP * 5.1 + vec2(61.4, 27.8));
      h += (edgeMountains * 0.55 + edgeBreakup * 0.12) * edgeMask * uAmplitude * clamp(uFalloff, 0.0, 1.0);
    }
  }
  float finalH01 = finalizeStackHeight(h);
  // Mini Terrain: the stack becomes the detail over a composed silhouette.
  if (uInfiniteMode < 0.5 && uMiniShape > 0.5) finalH01 = miniCompose(xz, finalH01);
  float finalH = finalH01 * uHeightScale;
  if (uInfiniteMode < 0.5 && uImportHeightMode > 1.5) {
    vec2 heightUv = clamp(importHeightUvAt(xz), 0.0, 1.0);
    float importedH = importedMapValue(uImportHeightTex, heightUv) * uHeightScale;
    if (uImportHeightMeters > 0.5) {
      // Two half-float lanes retain the low bits of normalized elevation.
      vec2 encoded = textureLod(uImportHeightTex, heightUv, 0.0).rg;
      importedH = (encoded.r + encoded.g) * uImportElevationRange.y + uImportElevationRange.x;
    }
    importedH = importedH * uImportHeightStrength + uImportHeightOffset;
    finalH = (uImportHeightMode > 2.5) ? mix(finalH, importedH, uImportHeightBlend) : importedH;
  }
  return finalH;
}

vec2 paintUvAt(vec2 xz) {
  return xz / max(uPaintBoardSize, 1.0) + vec2(0.5);
}

float paintHeightOffsetAt(vec2 xz) {
  if (uPaintEnabled < 0.5) return 0.0;
  vec2 uv = paintUvAt(xz);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  // R already carries the signed world-unit delta (HalfFloat texture) — no
  // fixed-range decode needed, matching erosionOffsetAt's convention.
  return textureLod(uPaintHeightTexture, uv, 0.0).r * uPaintOpacity;
}

vec4 paintBiomeAt(vec2 xz) {
  if (uPaintEnabled < 0.5) return vec4(0.0);
  vec2 uv = paintUvAt(xz);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  #ifdef SURFACE_PAINT_LAYERS
  return vec4(0.0);
  #else
  return textureLod(uPaintBiomeTexture, uv, 0.0) * uPaintOpacity;
  #endif
}

${MANUAL_SURFACE_WEIGHTS_GLSL}

float manualHeightOffsetAt(vec2 xz) {
#if defined(SURFACE_ARRAYS) && defined(STANDARD_PBR_DETAIL)
  // Standard terrain has no Manual height layer. Manual and hybrid projects
  // use their own variants; omit this sampler in the 16-unit PBR/detail pass.
  return 0.0;
#else
  if (uManualEnabled < 0.5) return 0.0;
  vec2 uv = (xz - uManualOrigin) / max(uManualSpan, vec2(1.0));
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  return textureLod(uManualHeightTexture, uv, 0.0).r;
#endif
}

vec2 splineUvAt(vec2 xz) { return (xz - uSplineOrigin) / max(uSplineSpan, vec2(1.0)); }
float splineHeightOffsetAt(vec2 xz) {
  if (uSplineEnabled < .5) return 0.0;
  vec2 uv = splineUvAt(xz);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  return textureLod(uSplineHeightTexture, uv, 0.0).r;
}
vec4 splineMaskAt(vec2 xz) {
  if (uSplineEnabled < .5) return vec4(0.0);
  vec2 uv = splineUvAt(xz);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  return textureLod(uSplineMaskTexture, uv, 0.0);
}

// Erosion height offset: signed world-unit delta added on top of the analytic
// field, sampled over the studio bake region [uBakeOrigin, +uBakeSpan]. Mirrors
// the paint-offset path; free and zero when disabled or outside the region. The
// base field is never mutated, so erosion stays fully non-destructive.
#define TERRAIN_HAS_EROSION_FIELD
vec4 erosionSampleAt(vec2 xz) {
  if (uErosionEnabled < 0.5) return vec4(0.0);
  vec2 uv = (xz - uBakeOrigin) / max(uBakeSpan, vec2(1.0));
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  return textureLod(uErosionOffsetTex, uv, 0.0);
}
float erosionOffsetAt(vec2 xz) {
  return erosionSampleAt(xz).r;
}

vec2 destructionUvAt(vec2 xz) {
  return (xz - uDestructionOrigin) / max(uDestructionSpan, vec2(1.0));
}
vec2 destructionSampleAt(vec2 xz) {
  if (uDestructionEnabled < 0.5) return vec2(0.0);
  vec2 uv = destructionUvAt(xz);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec2(0.0);
  return textureLod(uDestructionTexture, uv, 0.0).rg;
}
float destructionOffsetAt(vec2 xz) { return destructionSampleAt(xz).r; }
float destructionScorchAt(vec2 xz) { return destructionSampleAt(xz).g; }

float heightAtWithClimate(vec2 xz, Climate climate) {
  return shapeHeight(xz, climate) * uPaintBaseMult
    + paintHeightOffsetAt(xz) + manualHeightOffsetAt(xz)
    + splineHeightOffsetAt(xz) + erosionOffsetAt(xz) + destructionOffsetAt(xz);
}

float heightAt(vec2 xz) {
  return heightAtWithClimate(xz, climateAt(xz * uFrequency + uSeedOffset));
}

// Moisture field for biome blending — now sourced from the climate system.
float moistureAt(vec2 xz) {
  return climateAt(xz * uFrequency + uSeedOffset).moist;
}
`
  );
}
const BIOME_GLSL = (
  /* glsl */
  `
uniform float uBiomeScale;   // climate frequency multiplier (higher = smaller regions)
uniform float uTempBias;     // global temperature shift (-1 polar .. +1 hot)
uniform float uMoistScale;   // moisture field frequency multiplier
uniform float uMoistBias;    // global moisture shift
uniform float uBiomeDebug;   // 1 = visualize biome regions as flat colors

// 3-octave FBM for low-frequency climate fields. Manually unrolled with
// hardcoded gain/lacunarity so climate maps stay stable while the user
// tweaks the terrain FBM parameters (and loop bounds stay compile-time
// constant for the ANGLE D3D11 compiler).
#ifndef TERRAIN_LOOP_GUARD
#define TERRAIN_LOOP_GUARD
uniform int uLoopGuard;   // always 0 (see terrainGLSL.js)
#endif

float fbm3(vec2 p) {
  // Same sums in the same order as the straight-line form; the guarded loop
  // keeps one inlined value-noise instead of three per call site (climateAt
  // calls this five times, and it is inlined into every height sample).
  float v = 0.0;
  for (int i = 0; i < 3 + uLoopGuard; i++) {
    v += vnoise(p) * (i == 0 ? 0.55 : i == 1 ? 0.30 : 0.15);
    p = ROT2 * p * 2.13;
  }
  return v;
}

struct Climate {
  float temp;     // 0 polar .. 1 hot (sea-level temperature, no altitude lapse)
  float moist;    // 0 arid .. 1 wet
  float cont;     // continentalness: 0 coastal lowland .. 1 deep inland
  float erosion;  // 0 young & jagged .. 1 old & eroded flat
  float region;   // medium-scale jitter that keeps biome borders organic
};

// p is the noise-domain coordinate: worldXZ * uFrequency + uSeedOffset.
// Each field gets a decorrelated domain offset so they are independent.
Climate climateAt(vec2 p) {
  Climate c = Climate(0.0, 0.0, 0.0, 0.0, 0.0);
  vec2 b = p * uBiomeScale;
  c.cont    = fbm3(b * 0.085 + vec2(211.3,  57.9));
  c.temp    = clamp(fbm3(b * 0.150 + vec2( 71.7, 313.1)) * 1.5 - 0.25 + uTempBias, 0.0, 1.0);
  c.moist   = clamp(fbm3(b * 0.130 * uMoistScale + vec2( 91.7,  53.9)) * 1.5 - 0.25 + uMoistBias, 0.0, 1.0);
  c.erosion = fbm3(b * 0.190 + vec2(157.1, 423.7));
  c.region  = fbm3(p * 0.700 + vec2(631.4, 199.2));
  return c;
}

// Smooth 0..1 weights for the biome families that change terrain SHAPE.
// Weights overlap smoothly — nothing is mutually exclusive, so every border
// is a gradual blend instead of a contour line.
struct BiomeWeights {
  float desert;    // hot + dry: dune fields, low relief
  float canyon;    // dry + eroded inland: terraced mesas / badlands strata
  float wetland;   // wet coastal lowland: flat marsh pinned near sea level
  float mountains; // continental + un-eroded: ridged alpine chains allowed
};

BiomeWeights biomeWeightsAt(Climate c) {
  float j = (c.region - 0.5) * 0.16;   // organic border jitter
  float hot    = smoothstep(0.52, 0.74, c.temp + j);
  float dry    = 1.0 - smoothstep(0.30, 0.55, c.moist - j);
  float wet    = smoothstep(0.55, 0.78, c.moist + j);
  float lowC   = 1.0 - smoothstep(0.32, 0.55, c.cont);
  float eroded = smoothstep(0.40, 0.70, c.erosion + j * 0.5);

  BiomeWeights w;
  w.desert    = hot * dry * (1.0 - eroded * 0.55);
  w.canyon    = dry * eroded * smoothstep(0.30, 0.55, c.cont);
  w.wetland   = wet * lowC * (1.0 - hot * 0.4);
  w.mountains = smoothstep(0.38, 0.62, c.cont) * (1.0 - eroded * 0.7);
  return w;
}

// Vegetation density 0..1 — drives forest color now, tree/rock placement
// later. h01 = height / heightScale, slope = 1 - geometricNormal.y.
float vegetationDensity(Climate c, float h01, float slope) {
  float tempEff = c.temp - h01 * 0.55;   // altitude temperature lapse
  float warmEnough = smoothstep(0.18, 0.34, tempEff) * (1.0 - smoothstep(0.70, 0.92, tempEff));
  float wetEnough  = smoothstep(0.34, 0.62, c.moist);
  float flatGround = 1.0 - smoothstep(0.25, 0.55, slope);
  return warmEnough * wetEnough * flatGround;
}
`
);
export {
  BIOME_GLSL as B,
  COMMON_UNIFORMS_GLSL as C,
  INFINITE_FIELD_CACHE_GLSL as I,
  MANUAL_SURFACE_WEIGHTS_GLSL as M,
  NOISE_GLSL as N,
  TERRAIN_DETAIL_GLSL as T,
  WATER_DEPTH_PULL_GLSL as W,
  NOISE_STACK_PRIMS3D_GLSL as a,
  buildHeightGLSL as b,
  NEAR_BAKE_BLOCK as c,
  WATER_TILE_MASK_GLSL as d,
  IMPORTED_IMAGERY_ALBEDO_GLSL as e,
  fitNearBake as f,
  TERRAIN_HEIGHT_TEX_GLSL as g,
  CLIMATE_CACHE_BLOCK as h,
  TERRAIN_CLIMATE_CACHE_GLSL as i,
  INFINITE_CLIMATE_GLSL as j,
  miniComposeCPU as m
};
//# sourceMappingURL=biomeGLSL-DCxoroZ1.js.map
