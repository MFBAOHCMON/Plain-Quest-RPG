const NOISE_STACK_MASKS2D_GLSL = (
  /* glsl */
  `
float maskHeight(float h, vec4 a) {
  float lo = smoothstep(a.x - a.z, a.x + a.z, h);
  float hi = 1.0 - smoothstep(a.y - a.z, a.y + a.z, h);
  float mm = clamp(lo * hi, 0.0, 1.0);
  if (a.w >= 0.5) mm = 1.0 - mm;
  return mm;
}
float maskNoise2(vec2 pw, vec4 b) {
  float n = vnoise(pw * b.x + vec2(53.2, 11.7));
  float mm = smoothstep(b.y - b.z, b.y + b.z, n);
  if (b.w >= 0.5) mm = 1.0 - mm;
  return mm;
}
float stackSlope(float h, float hDX, float hDZ) {
  return length(vec2(hDX - h, hDZ - h)) * max(uAmplitude, 0.0) * max(uHeightScale, 1.0) / 8.0;
}
float maskSlope(float slope, vec4 c) {
  float lo = smoothstep(c.x - c.z, c.x + c.z, slope);
  float hi = 1.0 - smoothstep(c.y - c.z, c.y + c.z, slope);
  float mm = clamp(lo * hi, 0.0, 1.0);
  if (c.w >= 0.5) mm = 1.0 - mm;
  return mm;
}
`
);
const NOISE_STACK_MASKS3D_GLSL = (
  /* glsl */
  `
float maskNoise3(vec3 pw, vec4 b) {
  float n = vnoise3(pw * b.x + vec3(53.2, 11.7, 31.3));
  float mm = smoothstep(b.y - b.z, b.y + b.z, n);
  if (b.w >= 0.5) mm = 1.0 - mm;
  return mm;
}
`
);
function evalMaskGlsl(layer, slot, is3d, slopeExpr = "0.0") {
  const masks = (layer.masks || []).filter((m) => m.enabled !== false);
  if (masks.length === 0) return "1.0";
  const parts = [];
  if (masks.some((m) => m.type === "height")) parts.push(`maskHeight(h, uLayerMaskA[${slot}])`);
  if (masks.some((m) => m.type === "noise")) {
    parts.push(is3d ? `maskNoise3(pw, uLayerMaskB[${slot}])` : `maskNoise2(pw, uLayerMaskB[${slot}])`);
  }
  if (!is3d && masks.some((m) => m.type === "slope")) parts.push(`maskSlope(${slopeExpr}, uLayerMaskC[${slot}])`);
  return parts.length ? `clamp(${parts.join(" * ")}, 0.0, 1.0)` : "1.0";
}
function evalMaskJs(layer, state) {
  const masks = (layer.masks || []).filter((m2) => m2.enabled !== false);
  if (masks.length === 0) return 1;
  let m = 1;
  const hm = masks.find((x) => x.type === "height");
  if (hm) {
    const { min = 0, max = 1.35, falloff = 0.06 } = hm.params;
    const lo = smooth(min - falloff, min + falloff, state.h);
    const hi = smooth(max + falloff, max - falloff, state.h);
    let mm = clamp01$1(lo * hi);
    if (hm.invert) mm = 1 - mm;
    m *= mm;
  }
  const sm = masks.find((x) => x.type === "slope");
  if (sm && Number.isFinite(state.slope)) {
    const { min = 0, max = 1, falloff = 0.1 } = sm.params;
    const lo = smooth(min - falloff, min + falloff, state.slope);
    const hi = smooth(max + falloff, max - falloff, state.slope);
    let mm = clamp01$1(lo * hi);
    if (sm.invert) mm = 1 - mm;
    m *= mm;
  }
  return m;
}
function smooth(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function clamp01$1(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function fract$1(v) {
  return v - Math.floor(v);
}
function hash12(px, py) {
  let p3x = fract$1(px * 0.1031);
  let p3y = fract$1(py * 0.1031);
  const p3z = p3x;
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  return fract$1((p3x + p3y) * (p3z + d));
}
function vnoise2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}
function vnoised2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx - 1) * (fx - 1);
  const duy = 30 * fy * fy * (fy - 1) * (fy - 1);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return [
    top + (bot - top) * uy,
    (b - a + (d - c - (b - a)) * uy) * dux,
    (bot - top) * duy
  ];
}
function rot2(x, y) {
  return [0.8 * x + 0.6 * y, -0.6 * x + 0.8 * y];
}
function hash13(px, py, pz) {
  let x = fract$1(px * 0.1031);
  let y = fract$1(py * 0.1031);
  let z = fract$1(pz * 0.1031);
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32);
  x += d;
  y += d;
  z += d;
  return fract$1((x + y) * z);
}
function vnoise3(px, py, pz) {
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  const fx = px - ix, fy = py - iy, fz = pz - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1, z0 = iz, z1 = iz + 1;
  const lerp = (a2, b2, t) => a2 + (b2 - a2) * t;
  const n000 = hash13(x0, y0, z0), n100 = hash13(x1, y0, z0);
  const n010 = hash13(x0, y1, z0), n110 = hash13(x1, y1, z0);
  const n001 = hash13(x0, y0, z1), n101 = hash13(x1, y0, z1);
  const n011 = hash13(x0, y1, z1), n111 = hash13(x1, y1, z1);
  const a = lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy);
  const b = lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy);
  return lerp(a, b, uz);
}
function vnoised3(px, py, pz) {
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  const fx = px - ix, fy = py - iy, fz = pz - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx - 1) * (fx - 1);
  const duy = 30 * fy * fy * (fy - 1) * (fy - 1);
  const duz = 30 * fz * fz * (fz - 1) * (fz - 1);
  const x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1, z0 = iz, z1 = iz + 1;
  const lerp = (a, b, t) => a + (b - a) * t;
  const n000 = hash13(x0, y0, z0), n100 = hash13(x1, y0, z0);
  const n010 = hash13(x0, y1, z0), n110 = hash13(x1, y1, z0);
  const n001 = hash13(x0, y0, z1), n101 = hash13(x1, y0, z1);
  const n011 = hash13(x0, y1, z1), n111 = hash13(x1, y1, z1);
  const x00 = lerp(n000, n100, ux);
  const x10 = lerp(n010, n110, ux);
  const x01 = lerp(n001, n101, ux);
  const x11 = lerp(n011, n111, ux);
  const y0v = lerp(x00, x10, uy);
  const y1v = lerp(x01, x11, uy);
  return [
    lerp(y0v, y1v, uz),
    lerp(lerp(n100 - n000, n110 - n010, uy), lerp(n101 - n001, n111 - n011, uy), uz) * dux,
    lerp(x10 - x00, x11 - x01, uz) * duy,
    (y1v - y0v) * duz
  ];
}
function rot3(x, y, z) {
  return [
    0 * x + -0.8 * y + -0.6 * z,
    0.8 * x + 0.36 * y + -0.48 * z,
    0.6 * x + -0.48 * y + 0.64 * z
  ];
}
let detailCut = 0;
function setNoiseDetailCut(cut) {
  detailCut = Number(cut) || 0;
}
function octaveKeep(i, n) {
  const k = n - i - detailCut * (n - 1);
  return k < 0 ? 0 : k > 1 ? 1 : k;
}
function creaseAbs(x) {
  const s = detailCut * detailCut * 0.04;
  return s > 0 ? Math.sqrt(x * x + s) - Math.sqrt(s) : Math.abs(x);
}
function fbm2(px, py, octaves, pers, lac, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, x2 = px, y2 = py;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * vnoise2(x2, y2);
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot2(x2, y2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, x = px, y = py;
  let dx = 0, dy = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised2(x + dx * warp, y + dy * warp);
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy));
    const k = octaveKeep(i, n);
    sum += amp * k * vd[0] * damp;
    norm += amp * k * damp;
    dx += vd[1] * amp;
    dy += vd[2] * amp;
    amp *= pers;
    const r = rot2(x, y);
    x = r[0] * lac;
    y = r[1] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function ridged2(px, py, octaves, pers, lac, sharp, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, carry2 = 1, x2 = px, y2 = py;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      let v = 1 - creaseAbs(vnoise2(x2, y2) * 2 - 1);
      v = Math.pow(v, sharp);
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * v * carry2;
      carry2 = Math.max(0, Math.min(1, v * 1.4));
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot2(x2, y2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, carry = 1, x = px, y = py;
  let dx = 0, dy = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised2(x + dx * warp, y + dy * warp);
    const raw = vd[0] * 2 - 1;
    const ridge = 1 - creaseAbs(raw);
    let v = Math.max(0, ridge);
    v = Math.pow(v, sharp);
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy));
    const k = octaveKeep(i, n);
    sum += amp * k * v * carry * damp;
    norm += amp * k * damp;
    const sign = raw < 0 ? 1 : -1;
    const dscale = sign * 2 * sharp * Math.pow(Math.max(ridge, 1e-4), sharp - 1) * amp * carry;
    dx += vd[1] * dscale;
    dy += vd[2] * dscale;
    carry = Math.max(0, Math.min(1, v * 1.4));
    amp *= pers;
    const r = rot2(x, y);
    x = r[0] * lac;
    y = r[1] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function billow2(px, py, octaves, pers, lac, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, x2 = px, y2 = py;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * creaseAbs(vnoise2(x2, y2) * 2 - 1);
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot2(x2, y2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, x = px, y = py;
  let dx = 0, dy = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised2(x + dx * warp, y + dy * warp);
    const raw = vd[0] * 2 - 1;
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy));
    const k = octaveKeep(i, n);
    sum += amp * k * creaseAbs(raw) * damp;
    norm += amp * k * damp;
    const sign = raw < 0 ? -1 : 1;
    dx += sign * 2 * vd[1] * amp;
    dy += sign * 2 * vd[2] * amp;
    amp *= pers;
    const r = rot2(x, y);
    x = r[0] * lac;
    y = r[1] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function fbm3(px, py, pz, octaves, pers, lac, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, x2 = px, y2 = py, z2 = pz;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * vnoise3(x2, y2, z2);
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot3(x2, y2, z2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
      z2 = r[2] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, x = px, y = py, z = pz;
  let dx = 0, dy = 0, dz = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised3(x + dx * warp, y + dy * warp, z + dz * warp);
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy + dz * dz));
    const k = octaveKeep(i, n);
    sum += amp * k * vd[0] * damp;
    norm += amp * k * damp;
    dx += vd[1] * amp;
    dy += vd[2] * amp;
    dz += vd[3] * amp;
    amp *= pers;
    const r = rot3(x, y, z);
    x = r[0] * lac;
    y = r[1] * lac;
    z = r[2] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function ridged3(px, py, pz, octaves, pers, lac, sharp, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, carry2 = 1, x2 = px, y2 = py, z2 = pz;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      let v = 1 - creaseAbs(vnoise3(x2, y2, z2) * 2 - 1);
      v = Math.pow(v, sharp);
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * v * carry2;
      carry2 = Math.max(0, Math.min(1, v * 1.4));
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot3(x2, y2, z2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
      z2 = r[2] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, carry = 1, x = px, y = py, z = pz;
  let dx = 0, dy = 0, dz = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised3(x + dx * warp, y + dy * warp, z + dz * warp);
    const raw = vd[0] * 2 - 1;
    const ridge = 1 - creaseAbs(raw);
    let v = Math.max(0, ridge);
    v = Math.pow(v, sharp);
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy + dz * dz));
    const k = octaveKeep(i, n);
    sum += amp * k * v * carry * damp;
    norm += amp * k * damp;
    const sign = raw < 0 ? 1 : -1;
    const dscale = sign * 2 * sharp * Math.pow(Math.max(ridge, 1e-4), sharp - 1) * amp * carry;
    dx += vd[1] * dscale;
    dy += vd[2] * dscale;
    dz += vd[3] * dscale;
    carry = Math.max(0, Math.min(1, v * 1.4));
    amp *= pers;
    const r = rot3(x, y, z);
    x = r[0] * lac;
    y = r[1] * lac;
    z = r[2] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function billow3(px, py, pz, octaves, pers, lac, erosion = 0, warp = 0) {
  if (erosion <= 0 && warp <= 0) {
    let amp2 = 0.5, sum2 = 0, norm2 = 0, x2 = px, y2 = py, z2 = pz;
    const n2 = Math.max(1, Math.min(9, octaves | 0));
    for (let i = 0; i < n2; i++) {
      const k = octaveKeep(i, n2);
      sum2 += amp2 * k * creaseAbs(vnoise3(x2, y2, z2) * 2 - 1);
      norm2 += amp2 * k;
      amp2 *= pers;
      const r = rot3(x2, y2, z2);
      x2 = r[0] * lac;
      y2 = r[1] * lac;
      z2 = r[2] * lac;
    }
    return sum2 / Math.max(norm2, 1e-4);
  }
  let amp = 0.5, sum = 0, norm = 0, x = px, y = py, z = pz;
  let dx = 0, dy = 0, dz = 0;
  const n = Math.max(1, Math.min(9, octaves | 0));
  for (let i = 0; i < n; i++) {
    const vd = vnoised3(x + dx * warp, y + dy * warp, z + dz * warp);
    const raw = vd[0] * 2 - 1;
    const damp = 1 / (1 + Math.max(0, erosion) * 4 * (dx * dx + dy * dy + dz * dz));
    const k = octaveKeep(i, n);
    sum += amp * k * creaseAbs(raw) * damp;
    norm += amp * k * damp;
    const sign = raw < 0 ? -1 : 1;
    dx += sign * 2 * vd[1] * amp;
    dy += sign * 2 * vd[2] * amp;
    dz += sign * 2 * vd[3] * amp;
    amp *= pers;
    const r = rot3(x, y, z);
    x = r[0] * lac;
    y = r[1] * lac;
    z = r[2] * lac;
  }
  return sum / Math.max(norm, 1e-4);
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
const clampOct = (v) => Math.max(1, Math.min(8, Math.round(v || 1)));
const clampWarpOct = (v) => Math.max(1, Math.min(6, Math.round(v || 1)));
const fract = (v) => v - Math.floor(v);
const fbmLoop2 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec2 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); sum += amp * keep * vnoise(q); norm += amp * keep; amp *= pa.x; q = ROT2 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec2 q = P, dsum = vec2(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec3 n = vnoised2(q + dsum * selfWarp);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * n.x * damp; norm += amp * keep * damp;
      dsum += n.yz * amp;
      amp *= pa.x; q = ROT2 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const fbmLoop3 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec3 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); sum += amp * keep * vnoise3(q); norm += amp * keep; amp *= pa.x; q = ROT3 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec3 q = P, dsum = vec3(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec4 n = vnoised3(q + dsum * selfWarp);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * n.x * damp; norm += amp * keep * damp;
      dsum += n.yzw * amp;
      amp *= pa.x; q = ROT3 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const ridgedLoop2 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0, carry = 1.0; vec2 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); float v = 1.0 - creaseAbs(vnoise(q) * 2.0 - 1.0); v = pow(v, pa.z); sum += amp * keep * v * carry; carry = clamp(v * 1.4, 0.0, 1.0); norm += amp * keep; amp *= pa.x; q = ROT2 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0, carry = 1.0; vec2 q = P, dsum = vec2(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec3 n = vnoised2(q + dsum * selfWarp);
      float raw = n.x * 2.0 - 1.0;
      float ridge = 1.0 - creaseAbs(raw);
      float v = pow(max(ridge, 0.0), pa.z);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * v * carry * damp; norm += amp * keep * damp;
      float s = raw < 0.0 ? 1.0 : -1.0;
      vec2 dv = s * 2.0 * n.yz * pa.z * pow(max(ridge, 1e-4), pa.z - 1.0);
      dsum += dv * amp * carry;
      carry = clamp(v * 1.4, 0.0, 1.0);
      amp *= pa.x; q = ROT2 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const ridgedLoop3 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0, carry = 1.0; vec3 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); float v = 1.0 - creaseAbs(vnoise3(q) * 2.0 - 1.0); v = pow(v, pa.z); sum += amp * keep * v * carry; carry = clamp(v * 1.4, 0.0, 1.0); norm += amp * keep; amp *= pa.x; q = ROT3 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0, carry = 1.0; vec3 q = P, dsum = vec3(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec4 n = vnoised3(q + dsum * selfWarp);
      float raw = n.x * 2.0 - 1.0;
      float ridge = 1.0 - creaseAbs(raw);
      float v = pow(max(ridge, 0.0), pa.z);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * v * carry * damp; norm += amp * keep * damp;
      float s = raw < 0.0 ? 1.0 : -1.0;
      vec3 dv = s * 2.0 * n.yzw * pa.z * pow(max(ridge, 1e-4), pa.z - 1.0);
      dsum += dv * amp * carry;
      carry = clamp(v * 1.4, 0.0, 1.0);
      amp *= pa.x; q = ROT3 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const billowLoop2 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec2 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); sum += amp * keep * creaseAbs(vnoise(q) * 2.0 - 1.0); norm += amp * keep; amp *= pa.x; q = ROT2 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec2 q = P, dsum = vec2(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec3 n = vnoised2(q + dsum * selfWarp);
      float raw = n.x * 2.0 - 1.0;
      float v = creaseAbs(raw);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * v * damp; norm += amp * keep * damp;
      float s = raw < 0.0 ? -1.0 : 1.0;
      dsum += s * 2.0 * n.yz * amp;
      amp *= pa.x; q = ROT2 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const billowLoop3 = (oct) => `
  if (pb.x <= 0.0 && pb.y <= 0.0) {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec3 q = P;
    for (int i = 0; i < ${oct} + uLoopGuard; i++) { float keep = octaveKeep(float(i), ${oct}.0); sum += amp * keep * creaseAbs(vnoise3(q) * 2.0 - 1.0); norm += amp * keep; amp *= pa.x; q = ROT3 * q * pa.y; }
    val = sum / max(norm, 1e-4);
  } else {
    float amp = 0.5, sum = 0.0, norm = 0.0; vec3 q = P, dsum = vec3(0.0);
    float erosionAmt = max(pb.x, 0.0), selfWarp = max(pb.y, 0.0);
    for (int i = 0; i < ${oct} + uLoopGuard; i++) {
      vec4 n = vnoised3(q + dsum * selfWarp);
      float raw = n.x * 2.0 - 1.0;
      float v = creaseAbs(raw);
      float damp = 1.0 / (1.0 + erosionAmt * 4.0 * dot(dsum, dsum));
      float keep = octaveKeep(float(i), ${oct}.0);
      sum += amp * keep * v * damp; norm += amp * keep * damp;
      float s = raw < 0.0 ? -1.0 : 1.0;
      dsum += s * 2.0 * n.yzw * amp;
      amp *= pa.x; q = ROT3 * q * pa.y;
    }
    val = sum / max(norm, 1e-4);
  }`;
const fbmAssign2 = (name, expr, oct) => `
      float ${name} = 0.0;
      {
        float amp = 0.5, norm = 0.0; vec2 q = ${expr};
        for (int i = 0; i < ${oct} + uLoopGuard; i++) {
          ${name} += amp * vnoise(q); norm += amp;
          amp *= uPersistence; q = ROT2 * q * uLacunarity;
        }
        ${name} = ${name} / max(norm, 1e-4);
      }`;
const fbmAssign3 = (name, expr, oct) => `
      float ${name} = 0.0;
      {
        float amp = 0.5, norm = 0.0; vec3 q = ${expr};
        for (int i = 0; i < ${oct} + uLoopGuard; i++) {
          ${name} += amp * vnoise3(q); norm += amp;
          amp *= uPersistence; q = ROT3 * q * uLacunarity;
        }
        ${name} = ${name} / max(norm, 1e-4);
      }`;
const domainWarp2 = (oct, coord = "pw") => `{
      vec2 WP = ${coord} * scale;
${fbmAssign2("wx", "WP + vec2(13.7, 41.3)", oct)}
${fbmAssign2("wz", "WP + vec2(87.2, 9.1)", oct)}
      ${coord} += (vec2(wx, wz) - 0.5) * eff;
    }`;
const domainWarp3 = (oct, coord = "pw") => `{
      vec3 WP = ${coord} * scale;
${fbmAssign3("wx", "WP + vec3(13.7, 41.3, 7.2)", oct)}
${fbmAssign3("wy", "WP + vec3(87.2, 9.1, 55.1)", oct)}
${fbmAssign3("wz", "WP + vec3(31.7, 5.3, 91.4)", oct)}
      ${coord} += (vec3(wx, wy, wz) - 0.5) * eff;
    }`;
const P_OCT = { key: "octaves", label: "Octaves", min: 1, max: 8, step: 1, default: 5, structural: true };
const P_WARP_OCT = { key: "octaves", label: "Octaves", min: 1, max: 6, step: 1, default: 4, structural: true, settingId: "noise.layer.domainWarpOctaves" };
const P_PERS = { key: "persistence", label: "Persistence", min: 0.15, max: 0.85, step: 0.01, default: 0.5, digits: 2 };
const P_LAC = { key: "lacunarity", label: "Lacunarity", min: 1.5, max: 3.5, step: 0.01, default: 2, digits: 2 };
const P_SCALE = { key: "scale", label: "Scale", min: 0.1, max: 20, step: 0.05, default: 1, digits: 2 };
const P_EROSION = { key: "erosion", label: "Erosion", min: 0, max: 1, step: 0.01, default: 0, digits: 2, settingId: "noise.layer.erosion" };
const P_SELF_WARP = { key: "warp", label: "Self Warp", min: 0, max: 1.5, step: 0.01, default: 0, digits: 2, settingId: "noise.layer.selfWarp" };
const NOISE_TYPES = [
  // ---------------------------------------------------------------- legacy
  {
    id: "legacy",
    label: "Classic Terrain",
    category: "height",
    badge: "BASE",
    defaultBlend: "replace",
    defaultStrength: 1,
    desc: "The original biome-coupled terrain recipe. Driven by the global Terrain/Noise/Biome sliders.",
    scaleKey: null,
    paKeys: [],
    pbKeys: [],
    params: [],
    body2d: () => `val = legacyShape2D(xz, c);`,
    body3d: () => `val = legacyShape3D(dir);`,
    eval2d: (px, pz, layer, ctx) => ctx && ctx.legacy2d ? ctx.legacy2d(px, pz) : 0,
    eval3d: (dx, dy, dz, layer, ctx) => ctx && ctx.legacy3d ? ctx.legacy3d(dx, dy, dz) : 0
  },
  // ---------------------------------------------------------------- fbm
  {
    id: "fbm",
    label: "FBM / Fractal",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.4,
    desc: "Layered value noise for general terrain variation, rolling hills, and natural detail.",
    scaleKey: "scale",
    paKeys: ["persistence", "lacunarity"],
    pbKeys: ["erosion", "warp"],
    params: [P_SCALE, P_OCT, P_PERS, P_LAC, P_EROSION, P_SELF_WARP],
    body2d: (l) => fbmLoop2(clampOct(l.params.octaves)),
    body3d: (l) => fbmLoop3(clampOct(l.params.octaves)),
    eval2d: (px, pz, l) => fbm2(px, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.erosion, l.params.warp),
    eval3d: (px, py, pz, l) => fbm3(px, py, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.erosion, l.params.warp)
  },
  // ---------------------------------------------------------------- ridged
  {
    id: "ridged",
    label: "Ridged",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.5,
    desc: "Sharp ridges and mountain chains, alpine terrain, canyon edges.",
    scaleKey: "scale",
    paKeys: ["persistence", "lacunarity", "sharpness"],
    pbKeys: ["erosion", "warp"],
    params: [
      P_SCALE,
      P_OCT,
      P_PERS,
      P_LAC,
      { key: "sharpness", label: "Ridge Sharpness", min: 0.5, max: 4, step: 0.05, default: 2, digits: 2 },
      P_EROSION,
      P_SELF_WARP
    ],
    body2d: (l) => ridgedLoop2(clampOct(l.params.octaves)),
    body3d: (l) => ridgedLoop3(clampOct(l.params.octaves)),
    eval2d: (px, pz, l) => ridged2(px, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.sharpness, l.params.erosion, l.params.warp),
    eval3d: (px, py, pz, l) => ridged3(px, py, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.sharpness, l.params.erosion, l.params.warp)
  },
  // ---------------------------------------------------------------- billow
  {
    id: "billow",
    label: "Billow",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.4,
    desc: "Soft rounded noise for hills, soft dunes, and organic or cloud-like surfaces.",
    scaleKey: "scale",
    paKeys: ["persistence", "lacunarity"],
    pbKeys: ["erosion", "warp"],
    params: [P_SCALE, P_OCT, P_PERS, P_LAC, P_EROSION, P_SELF_WARP],
    body2d: (l) => billowLoop2(clampOct(l.params.octaves)),
    body3d: (l) => billowLoop3(clampOct(l.params.octaves)),
    eval2d: (px, pz, l) => billow2(px, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.erosion, l.params.warp),
    eval3d: (px, py, pz, l) => billow3(px, py, pz, l.params.octaves, l.params.persistence, l.params.lacunarity, l.params.erosion, l.params.warp)
  },
  // ---------------------------------------------------------------- value
  {
    id: "value",
    label: "Value",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.3,
    desc: "Simple blocky base noise for broad masks, biome zones, and stylized variation.",
    scaleKey: "scale",
    paKeys: [],
    pbKeys: [],
    params: [
      P_SCALE,
      {
        key: "interp",
        label: "Interpolation",
        type: "enum",
        structural: true,
        default: 2,
        options: [{ value: 0, label: "Linear" }, { value: 1, label: "Smooth" }, { value: 2, label: "Smoother" }]
      }
    ],
    body2d: (l) => `val = valueNoise2(P, ${l.params.interp | 0});`,
    body3d: (l) => `val = valueNoise3(P, ${l.params.interp | 0});`,
    eval2d: (px, pz) => vnoise2(px, pz),
    eval3d: (px, py, pz) => vnoise3(px, py, pz)
  },
  // ---------------------------------------------------------------- white
  {
    id: "white",
    label: "White / Random",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.06,
    desc: "Fine random detail for micro variation, roughness, and mask breakup.",
    scaleKey: "scale",
    paKeys: ["smoothing"],
    pbKeys: [],
    params: [
      { ...P_SCALE, default: 8 },
      { key: "smoothing", label: "Smoothing", min: 0, max: 1, step: 0.01, default: 0, digits: 2 }
    ],
    body2d: () => `val = whiteNoise2(P, pa.x);`,
    body3d: () => `val = whiteNoise3(P, pa.x);`,
    eval2d: (px, pz, l) => {
      const blocky = hash12(Math.floor(px) + 0.5, Math.floor(pz) + 0.5);
      return blocky + (vnoise2(px, pz) - blocky) * clamp01(l.params.smoothing);
    },
    eval3d: (px, py, pz, l) => {
      const blocky = hash13(Math.floor(px) + 0.5, Math.floor(py) + 0.5, Math.floor(pz) + 0.5);
      return blocky + (vnoise3(px, py, pz) - blocky) * clamp01(l.params.smoothing);
    }
  },
  // ---------------------------------------------------------------- constant
  {
    id: "constant",
    label: "Constant",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 1,
    desc: "A flat constant value to raise or lower the whole terrain, flatten the base, or test water.",
    scaleKey: null,
    paKeys: ["value"],
    pbKeys: [],
    params: [{ key: "value", label: "Value", min: -1, max: 1, step: 0.01, default: 0.1, digits: 2 }],
    body2d: () => `val = pa.x;`,
    body3d: () => `val = pa.x;`,
    eval2d: (px, pz, l) => l.params.value,
    eval3d: (px, py, pz, l) => l.params.value
  },
  // ---------------------------------------------------------------- voronoi
  {
    id: "voronoi",
    label: "Voronoi / Cellular",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.4,
    desc: "Cell-based noise for tectonic plates, cracked deserts, ice, and alien patterns.",
    scaleKey: "scale",
    paKeys: ["jitter"],
    pbKeys: [],
    params: [
      { ...P_SCALE, default: 2 },
      { key: "jitter", label: "Jitter", min: 0, max: 1, step: 0.01, default: 1, digits: 2 },
      {
        key: "distanceMode",
        label: "Distance",
        type: "enum",
        structural: true,
        default: 0,
        options: [{ value: 0, label: "Euclidean" }, { value: 1, label: "Manhattan" }, { value: 2, label: "Chebyshev" }]
      },
      {
        key: "outputMode",
        label: "Output",
        type: "enum",
        structural: true,
        default: 2,
        options: [{ value: 0, label: "Cell Value" }, { value: 1, label: "Dist Center" }, { value: 2, label: "Dist Edge" }, { value: 3, label: "Edge Lines" }]
      }
    ],
    body2d: (l) => `val = voronoi2(P, pa.x, ${l.params.distanceMode | 0}, ${l.params.outputMode | 0});`,
    body3d: (l) => `val = voronoi3(P, pa.x, ${l.params.distanceMode | 0}, ${l.params.outputMode | 0});`,
    eval2d: (px, pz, l) => voronoiJs2(px, pz, l.params.jitter, l.params.distanceMode | 0, l.params.outputMode | 0),
    eval3d: (px, py, pz, l) => voronoiJs3(px, py, pz, l.params.jitter, l.params.distanceMode | 0, l.params.outputMode | 0)
  },
  // ---------------------------------------------------------------- crater
  {
    id: "crater",
    label: "Crater",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.5,
    desc: "Impact craters for moons, asteroids, dead planets, and sci-fi terrain.",
    scaleKey: "scale",
    paKeys: ["density", "depth", "rim", "rimWidth"],
    pbKeys: [],
    params: [
      { ...P_SCALE, default: 1.5 },
      { key: "density", label: "Density", min: 0, max: 1, step: 0.01, default: 0.55, digits: 2 },
      { key: "depth", label: "Depth", min: 0, max: 1.5, step: 0.01, default: 0.6, digits: 2 },
      { key: "rim", label: "Rim Height", min: 0, max: 1, step: 0.01, default: 0.3, digits: 2 },
      { key: "rimWidth", label: "Rim Width", min: 0.05, max: 1, step: 0.01, default: 0.35, digits: 2 }
    ],
    body2d: () => `val = crater2(P, pa.x, pa.y, pa.z, pa.w);`,
    body3d: () => `val = crater3(P, pa.x, pa.y, pa.z, pa.w);`,
    eval2d: (px, pz, l) => craterJs2(px, pz, l.params.density, l.params.depth, l.params.rim, l.params.rimWidth),
    eval3d: (px, py, pz, l) => craterJs3(px, py, pz, l.params.density, l.params.depth, l.params.rim, l.params.rimWidth)
  },
  // ---------------------------------------------------------------- dune
  {
    id: "dune",
    label: "Dune",
    category: "height",
    defaultBlend: "add",
    defaultStrength: 0.35,
    desc: "Directional wind-shaped sand dunes for deserts and dry worlds.",
    scaleKey: "scale",
    paKeys: ["windDir", "sharpness", "rippleScale", "rippleStrength"],
    pbKeys: [],
    params: [
      { ...P_SCALE, default: 1.2 },
      { key: "windDir", label: "Wind Direction", min: 0, max: 6.283, step: 0.01, default: 0.7, digits: 2 },
      { key: "sharpness", label: "Dune Sharpness", min: 0.3, max: 4, step: 0.05, default: 1.4, digits: 2 },
      { key: "rippleScale", label: "Ripple Scale", min: 0.5, max: 12, step: 0.1, default: 4, digits: 1 },
      { key: "rippleStrength", label: "Ripple Strength", min: 0, max: 0.6, step: 0.01, default: 0.12, digits: 2 }
    ],
    body2d: () => `val = dune2(P, pa.x, pa.y, pa.z, pa.w);`,
    body3d: () => `val = dune3(P, pa.x, pa.y, pa.z, pa.w);`,
    eval2d: (px, pz, l) => duneJs(px, pz, l.params),
    eval3d: (px, py, pz, l) => duneJs(px, pz, l.params)
  },
  // ---------------------------------------------------------------- flow
  {
    id: "flow",
    label: "Flow / River",
    category: "height",
    defaultBlend: "subtract",
    defaultStrength: 0.5,
    desc: "Directional flow channels for river valleys, erosion streaks, and lava flows.",
    scaleKey: "scale",
    paKeys: ["flowDir", "width", "meander", "meanderScale"],
    pbKeys: [],
    params: [
      { ...P_SCALE, default: 1 },
      { key: "flowDir", label: "Flow Direction", min: 0, max: 6.283, step: 0.01, default: 1.2, digits: 2 },
      { key: "width", label: "Channel Width", min: 0.02, max: 1.5, step: 0.01, default: 0.3, digits: 2 },
      { key: "meander", label: "Meander", min: 0, max: 4, step: 0.05, default: 1.2, digits: 2 },
      { key: "meanderScale", label: "Meander Scale", min: 0.05, max: 3, step: 0.05, default: 0.6, digits: 2 }
    ],
    body2d: () => `val = flow2(P, pa.x, pa.y, pa.z, pa.w);`,
    body3d: () => `val = flow3(P, pa.x, pa.y, pa.z, pa.w);`,
    eval2d: (px, pz, l) => flowJs(px, pz, l.params),
    eval3d: (px, py, pz, l) => flowJs(px, pz, l.params)
  },
  // ---------------------------------------------------------------- domainWarp (modifier)
  {
    id: "domainWarp",
    label: "Domain Warp",
    category: "modifier",
    badge: "MOD",
    defaultBlend: "add",
    defaultStrength: 1,
    desc: "Distorts the coordinates of the layers below to break artificial patterns and twist terrain.",
    modKind: "domain",
    scaleKey: "scale",
    paKeys: [],
    pbKeys: [],
    params: [{ key: "scale", label: "Warp Scale", min: 0.1, max: 8, step: 0.05, default: 1, digits: 2 }, P_WARP_OCT],
    mod2d: (l, coord = "pw") => domainWarp2(clampWarpOct(l.params.octaves ?? 4), coord),
    mod3d: (l, coord = "pw") => domainWarp3(clampWarpOct(l.params.octaves ?? 4), coord),
    modJs2: (state, l, eff) => {
      const s = l.params.scale;
      const oct = l.params.octaves ?? 4;
      const wx = fbm2(state.px * s + 13.7, state.pz * s + 41.3, oct, 0.5, 2);
      const wz = fbm2(state.px * s + 87.2, state.pz * s + 9.1, oct, 0.5, 2);
      state.px += (wx - 0.5) * eff;
      state.pz += (wz - 0.5) * eff;
    },
    modJs3: (state, l, eff) => {
      const s = l.params.scale;
      const oct = l.params.octaves ?? 4;
      const wx = fbm3(state.px * s + 13.7, state.py * s + 41.3, state.pz * s + 7.2, oct, 0.5, 2);
      const wy = fbm3(state.px * s + 87.2, state.py * s + 9.1, state.pz * s + 55.1, oct, 0.5, 2);
      const wz = fbm3(state.px * s + 31.7, state.py * s + 5.3, state.pz * s + 91.4, oct, 0.5, 2);
      state.px += (wx - 0.5) * eff;
      state.py += (wy - 0.5) * eff;
      state.pz += (wz - 0.5) * eff;
    }
  },
  // ---------------------------------------------------------------- terrace (modifier)
  {
    id: "terrace",
    label: "Terrace",
    category: "modifier",
    badge: "MOD",
    defaultBlend: "replace",
    defaultStrength: 1,
    desc: "Quantizes the accumulated height into stepped terraces, plateaus, cliffs, and strata.",
    modKind: "height",
    scaleKey: null,
    paKeys: ["count", "smoothness"],
    pbKeys: [],
    params: [
      { key: "count", label: "Terrace Count", min: 2, max: 40, step: 1, default: 12, digits: 0 },
      { key: "smoothness", label: "Smoothness", min: 0.02, max: 1, step: 0.01, default: 0.5, digits: 2 }
    ],
    mod2d: (l, heightVar = "h") => terraceMod(heightVar),
    mod3d: (l, heightVar = "h") => terraceMod(heightVar),
    modHeightJs: (h, l, eff, m) => {
      const steps = Math.max(1, l.params.count);
      const t = h * steps;
      const s = smoothstep(0.5 - l.params.smoothness * 0.5, 0.5 + l.params.smoothness * 0.5, fract(t));
      const terr = (Math.floor(t) + s) / steps;
      return h + (terr - h) * (eff * m);
    }
  }
];
const terraceMod = (heightVar = "h") => `{
  float steps = max(pa.x, 1.0);
  float t = ${heightVar} * steps;
  float s = smoothstep(0.5 - pa.y * 0.5, 0.5 + pa.y * 0.5, fract(t));
  float terr = (floor(t) + s) / steps;
  ${heightVar} = mix(${heightVar}, terr, eff * m);
}`;
function voronoiJs2(px, pz, jitter, dmode, omode) {
  const ipx = Math.floor(px), ipz = Math.floor(pz);
  const fpx = px - ipx, fpz = pz - ipz;
  let f1 = 8, f2 = 8, cellRnd = 0;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const ox = hash12(ipx + x, ipz + y);
    const oy = hash12(ipx + x + 41.3, ipz + y + 13.7);
    const rx = x + ox * jitter - fpx, ry = y + oy * jitter - fpz;
    const d = dmode === 0 ? rx * rx + ry * ry : dmode === 1 ? Math.abs(rx) + Math.abs(ry) : Math.max(Math.abs(rx), Math.abs(ry));
    if (d < f1) {
      f2 = f1;
      f1 = d;
      cellRnd = hash12(ipx + x + 7.1, ipz + y + 91.7);
    } else if (d < f2) {
      f2 = d;
    }
  }
  const d1 = dmode === 0 ? Math.sqrt(f1) : f1;
  const d2 = dmode === 0 ? Math.sqrt(f2) : f2;
  if (omode === 0) return clamp01(cellRnd);
  if (omode === 1) return clamp01(d1);
  if (omode === 2) return clamp01(d2 - d1);
  return clamp01(1 - (d2 - d1) * 3);
}
function voronoiJs3(px, py, pz, jitter, dmode, omode) {
  const ipx = Math.floor(px), ipy = Math.floor(py), ipz = Math.floor(pz);
  const fpx = px - ipx, fpy = py - ipy, fpz = pz - ipz;
  let f1 = 8, f2 = 8, cellRnd = 0;
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const ox = hash13(ipx + x, ipy + y, ipz + z);
    const oy = hash13(ipx + x + 41.3, ipy + y + 13.7, ipz + z + 7.1);
    const oz = hash13(ipx + x + 9.2, ipy + y + 57.1, ipz + z + 33.3);
    const rx = x + ox * jitter - fpx, ry = y + oy * jitter - fpy, rz = z + oz * jitter - fpz;
    const d = dmode === 0 ? rx * rx + ry * ry + rz * rz : dmode === 1 ? Math.abs(rx) + Math.abs(ry) + Math.abs(rz) : Math.max(Math.abs(rx), Math.abs(ry), Math.abs(rz));
    if (d < f1) {
      f2 = f1;
      f1 = d;
      cellRnd = hash13(ipx + x + 7.1, ipy + y + 91.7, ipz + z + 3.3);
    } else if (d < f2) {
      f2 = d;
    }
  }
  const d1 = dmode === 0 ? Math.sqrt(f1) : f1;
  const d2 = dmode === 0 ? Math.sqrt(f2) : f2;
  if (omode === 0) return clamp01(cellRnd);
  if (omode === 1) return clamp01(d1);
  if (omode === 2) return clamp01(d2 - d1);
  return clamp01(1 - (d2 - d1) * 3);
}
function craterJs2(px, pz, density, depth, rim, rimWidth) {
  const ipx = Math.floor(px), ipz = Math.floor(pz);
  const fpx = px - ipx, fpz = pz - ipz;
  let best = 8, rnd = 0;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const ox = hash12(ipx + x, ipz + y), oy = hash12(ipx + x + 23.7, ipz + y + 5.9);
    const dx = x + ox - fpx, dy = y + oy - fpz;
    const d = Math.hypot(dx, dy);
    if (d < best) {
      best = d;
      rnd = hash12(ipx + x + 61.1, ipz + y + 7.3);
    }
  }
  if (rnd > density) return 0;
  const radius = 0.18 + 0.28 * hash12(ipx + rnd * 17, ipz + rnd * 17);
  const t = best / Math.max(radius, 0.02);
  const bowl = -depth * (1 - smoothstep(0, 1, t));
  const rimv = rim * Math.exp(-Math.pow((t - 1) / Math.max(rimWidth, 0.02), 2));
  return bowl + rimv;
}
function craterJs3(px, py, pz, density, depth, rim, rimWidth) {
  const ipx = Math.floor(px), ipy = Math.floor(py), ipz = Math.floor(pz);
  const fpx = px - ipx, fpy = py - ipy, fpz = pz - ipz;
  let best = 8, rnd = 0;
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const ox = hash13(ipx + x, ipy + y, ipz + z), oy = hash13(ipx + x + 23.7, ipy + y + 5.9, ipz + z + 11.1), oz = hash13(ipx + x + 3.1, ipy + y + 47.7, ipz + z + 91.2);
    const dx = x + ox - fpx, dy = y + oy - fpy, dz = z + oz - fpz;
    const d = Math.hypot(dx, dy, dz);
    if (d < best) {
      best = d;
      rnd = hash13(ipx + x + 61.1, ipy + y + 7.3, ipz + z + 19.9);
    }
  }
  if (rnd > density) return 0;
  const radius = 0.18 + 0.28 * hash13(ipx + rnd * 17, ipy + rnd * 17, ipz + rnd * 17);
  const t = best / Math.max(radius, 0.02);
  const bowl = -depth * (1 - smoothstep(0, 1, t));
  const rimv = rim * Math.exp(-Math.pow((t - 1) / Math.max(rimWidth, 0.02), 2));
  return bowl + rimv;
}
function duneJs(px, pz, p) {
  const dirx = Math.cos(p.windDir), diry = Math.sin(p.windDir);
  const across = px * -diry + pz * dirx;
  const along = px * dirx + pz * diry;
  const warp = (vnoise2(px * 0.5, pz * 0.5) - 0.5) * 2;
  let dunes = 1 - Math.abs(Math.sin(across + warp));
  dunes = Math.pow(clamp01(dunes), Math.max(p.sharpness, 0.1));
  const ripples = (vnoise2(across * p.rippleScale, along * 0.3) - 0.5) * p.rippleStrength;
  return clamp01(dunes + ripples);
}
function flowJs(px, pz, p) {
  const dirx = Math.cos(p.flowDir), diry = Math.sin(p.flowDir);
  const along = px * dirx + pz * diry;
  let across = px * -diry + pz * dirx;
  across += (vnoise2(along * p.meanderScale, 13.1) - 0.5) * p.meander;
  return clamp01(Math.exp(-Math.pow(across / Math.max(p.width, 0.02), 2)));
}
const _byId = new Map(NOISE_TYPES.map((t) => [t.id, t]));
function getNoiseType(id) {
  return _byId.get(id);
}
NOISE_TYPES.map((t) => t.id);
const NOISE_STACK_VERSION = 1;
const MAX_LAYERS = 12;
let _idCounter = 0;
function makeLayerId() {
  _idCounter = _idCounter + 1 | 0;
  return `L${Date.now().toString(36)}${_idCounter.toString(36)}`;
}
function makeLayer(type, overrides = {}) {
  const def = getNoiseType(type);
  if (!def) throw new Error(`Unknown noise type: ${type}`);
  const params = {};
  for (const p of def.params) params[p.key] = p.default;
  return {
    id: makeLayerId(),
    name: overrides.name ?? def.label,
    enabled: overrides.enabled ?? true,
    type,
    blendMode: overrides.blendMode ?? def.defaultBlend ?? "add",
    strength: overrides.strength ?? def.defaultStrength ?? 1,
    opacity: overrides.opacity ?? 1,
    seedOffset: overrides.seedOffset ?? 0,
    params: { ...params, ...overrides.params || {} },
    masks: overrides.masks ? overrides.masks.map(cloneMask) : [],
    previewSolo: false,
    locked: overrides.locked ?? false
  };
}
function cloneMask(m) {
  return { ...m, params: { ...m.params || {} } };
}
function makeStack(layers = [], overrides = {}) {
  return {
    version: NOISE_STACK_VERSION,
    globalSeed: overrides.globalSeed ?? 0,
    normalizeOutput: overrides.normalizeOutput ?? false,
    outputMin: overrides.outputMin ?? 0,
    outputMax: overrides.outputMax ?? 1.35,
    layers
  };
}
function structuralSignature(stack) {
  const parts = [];
  let slot = 0;
  for (const l of stack.layers) {
    if (!l.enabled) continue;
    const def = getNoiseType(l.type);
    if (!def) continue;
    const structural = (def.params || []).filter((p) => p.structural).map((p) => `${p.key}=${l.params[p.key]}`).join(",");
    const masks = (l.masks || []).filter((m) => m.enabled !== false).map((m) => `${m.type}${m.invert ? "!" : ""}`).join("+");
    parts.push(`${slot}:${l.type}/${l.blendMode}[${structural}]{${masks}}`);
    slot++;
  }
  return `v${stack.version}|${parts.join("|")}`;
}
function isLegacyStack(stack) {
  if (!stack || !Array.isArray(stack.layers)) return true;
  const active = stack.layers.filter((l) => l.enabled);
  return active.length === 1 && active[0].type === "legacy" && active[0].blendMode === "replace" && (active[0].strength ?? 1) === 1 && (active[0].opacity ?? 1) === 1 && (active[0].masks || []).filter((m) => m.enabled !== false).length === 0;
}
function activeLayers(stack) {
  const out = [];
  let slot = 0;
  for (const l of stack.layers) {
    if (!l.enabled) continue;
    if (!getNoiseType(l.type)) continue;
    out.push({ layer: l, slot });
    slot++;
    if (slot >= MAX_LAYERS) break;
  }
  return out;
}
function migrateStack(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.layers)) {
    return defaultLegacyStack();
  }
  const layers = raw.layers.filter((l) => l && getNoiseType(l.type)).map((l) => {
    const base = makeLayer(l.type, l);
    return { ...base, ...l, id: l.id || base.id, params: { ...base.params, ...l.params || {} } };
  });
  if (layers.length === 0) return defaultLegacyStack();
  return makeStack(layers, raw);
}
function defaultLegacyStack() {
  return makeStack([makeLayer("legacy", { name: "Classic Terrain", blendMode: "replace" })]);
}
const BLEND_GLSL = {
  add: (a, v) => `(${a} + ${v})`,
  subtract: (a, v) => `(${a} - ${v})`,
  multiply: (a, v) => `(${a} * mix(1.0, ${v}, clamp(abs(${v}) > 0.0 ? 1.0 : 1.0, 0.0, 1.0)))`,
  divide: (a, v) => `(${a} / (abs(${v}) < 1e-3 ? sign(${v} + 1e-6) * 1e-3 : ${v}))`,
  max: (a, v) => `max(${a}, ${v})`,
  min: (a, v) => `min(${a}, ${v})`,
  replace: (a, v) => `(${v})`,
  difference: (a, v) => `abs(${a} - ${v})`,
  // overlay: photoshop-style, biased by existing height (artistic)
  overlay: (a, v) => `(${a} < 0.5 ? 2.0 * ${a} * ${v} : 1.0 - 2.0 * (1.0 - ${a}) * (1.0 - ${v}))`,
  // carve: subtract with a soft floor — useful for rivers/craters
  carve: (a, v) => `(${a} - max(${v}, 0.0))`,
  // flatten: ease the accumulated height toward the target value `val`
  flatten: (a, v) => `mix(${a}, ${v}, clamp(abs(${v}), 0.0, 1.0))`
};
const BLEND_GLSL_STMT = {
  // newAcc = acc * mix(1, layerRaw, strength*mask). Here `val` already folds
  // strength*mask, so treat it as the blend amount toward the raw value 1+val.
  multiply: (a, v) => `${a} = ${a} * (1.0 + ${v});`
};
const BLEND_JS = {
  add: (a, v) => a + v,
  subtract: (a, v) => a - v,
  multiply: (a, v) => a * (1 + v),
  divide: (a, v) => a / (Math.abs(v) < 1e-3 ? Math.sign(v + 1e-6) * 1e-3 : v),
  max: (a, v) => Math.max(a, v),
  min: (a, v) => Math.min(a, v),
  replace: (a, v) => v,
  difference: (a, v) => Math.abs(a - v),
  overlay: (a, v) => a < 0.5 ? 2 * a * v : 1 - 2 * (1 - a) * (1 - v),
  carve: (a, v) => a - Math.max(v, 0),
  flatten: (a, v) => a + (v - a) * Math.min(Math.abs(v), 1)
};
function blendJs(mode, acc, val) {
  const fn = BLEND_JS[mode] || BLEND_JS.add;
  return fn(acc, val);
}
function blendGlslStmt(mode, accId, valId) {
  if (BLEND_GLSL_STMT[mode]) return BLEND_GLSL_STMT[mode](accId, valId);
  const expr = (BLEND_GLSL[mode] || BLEND_GLSL.add)(accId, valId);
  return `${accId} = ${expr};`;
}
const BLEND_LABELS = {
  add: "Add",
  subtract: "Subtract",
  multiply: "Multiply",
  divide: "Divide",
  max: "Max",
  min: "Min",
  replace: "Replace",
  difference: "Difference",
  overlay: "Overlay",
  carve: "Carve",
  flatten: "Flatten"
};
const UINT32_RANGE = 4294967296;
const DOMAIN_RADIUS = 1024;
function seedDomainOffset(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const seed = Math.trunc(numeric);
  if (seed === 0) return 0;
  let hash = seed >>> 0;
  hash = Math.imul(hash ^ hash >>> 16, 2146121005);
  hash = Math.imul(hash ^ hash >>> 15, 2221713035);
  hash = (hash ^ hash >>> 16) >>> 0;
  return Math.fround(hash / UINT32_RANGE * DOMAIN_RADIUS * 2 - DOMAIN_RADIUS);
}
const SLOPE_EPS_WORLD = 8;
function layerHasSlopeMask(layer) {
  return (layer.masks || []).some((m) => m.type === "slope" && m.enabled !== false);
}
function stackHasSlopeMask(layers) {
  return layers.some(({ layer }) => layerHasSlopeMask(layer));
}
function layerBlock(layer, slot, is3d) {
  const def = getNoiseType(layer.type);
  if (!def) return "";
  const isMod = def.category === "modifier";
  const L = [];
  L.push(`  { // ${slot}: ${layer.type} (${layer.name.replace(/[\n*/]/g, " ")})`);
  L.push(`    float scale = uLayerScale[${slot}];`);
  L.push(`    float eff = uLayerStrength[${slot}];`);
  L.push(`    vec4 pa = uLayerParamsA[${slot}];`);
  L.push(`    vec4 pb = uLayerParamsB[${slot}];`);
  L.push(`    float seed = uLayerSeed[${slot}];`);
  L.push(`    float m = ${evalMaskGlsl(layer, slot, is3d)};`);
  if (isMod) {
    L.push("    " + (is3d ? def.mod3d(layer) : def.mod2d(layer)));
  } else {
    if (is3d) L.push("    vec3 P = pw * scale + vec3(seed, seed * 1.7 + 3.1, seed * 0.7 - 2.3);");
    else L.push("    vec2 P = pw * scale + vec2(seed, seed * 1.7 + 3.1);");
    L.push("    float val = 0.0;");
    L.push("    " + (is3d ? def.body3d(layer) : def.body2d(layer)));
    L.push("    " + blendGlslStmt(layer.blendMode, "h", "(val * eff * m)"));
  }
  L.push("  }");
  return L.join("\n");
}
function heightSampleBlock(layer, def, coordExpr, outVar, { xzExpr = "xz", climateExpr = "c", is3d = false } = {}) {
  if (layer.type === "legacy") {
    return is3d ? [`    float ${outVar} = legacyShape3D(dir);`] : [`    float ${outVar} = legacyShape2D(${xzExpr}, ${climateExpr});`];
  }
  const body = is3d ? def.body3d(layer) : def.body2d(layer);
  const L = [];
  L.push(`    float ${outVar} = 0.0;`);
  L.push("    {");
  if (is3d) L.push(`      vec3 P = ${coordExpr} * scale + vec3(seed, seed * 1.7 + 3.1, seed * 0.7 - 2.3);`);
  else L.push(`      vec2 P = ${coordExpr} * scale + vec2(seed, seed * 1.7 + 3.1);`);
  L.push("      float val = 0.0;");
  L.push(`      ${body}`);
  L.push(`      ${outVar} = val;`);
  L.push("    }");
  return L;
}
function layerBlock2DWithSlope(layer, slot) {
  const def = getNoiseType(layer.type);
  if (!def) return "";
  const isMod = def.category === "modifier";
  const L = [];
  L.push(`  { // ${slot}: ${layer.type} (${layer.name.replace(/[\n*/]/g, " ")})`);
  L.push(`    float scale = uLayerScale[${slot}];`);
  L.push(`    float eff = uLayerStrength[${slot}];`);
  L.push(`    vec4 pa = uLayerParamsA[${slot}];`);
  L.push(`    vec4 pb = uLayerParamsB[${slot}];`);
  L.push(`    float seed = uLayerSeed[${slot}];`);
  L.push(`    float slope = stackSlope(h, hDX, hDZ);`);
  L.push(`    float m = ${evalMaskGlsl(layer, slot, false, "slope")};`);
  if (isMod) {
    if (def.modKind === "domain") {
      L.push("    " + def.mod2d(layer, "pw"));
      L.push("    " + def.mod2d(layer, "pwDX"));
      L.push("    " + def.mod2d(layer, "pwDZ"));
    } else if (def.modKind === "height") {
      L.push("    " + def.mod2d(layer, "h"));
      L.push("    " + def.mod2d(layer, "hDX"));
      L.push("    " + def.mod2d(layer, "hDZ"));
    } else {
      L.push("    " + def.mod2d(layer));
    }
  } else {
    L.push(...heightSampleBlock(layer, def, "pw", "valC", { xzExpr: "xz", climateExpr: "c" }));
    L.push(...heightSampleBlock(layer, def, "pwDX", "valDX", { xzExpr: "xzDX", climateExpr: "cDX" }));
    L.push(...heightSampleBlock(layer, def, "pwDZ", "valDZ", { xzExpr: "xzDZ", climateExpr: "cDZ" }));
    L.push("    " + blendGlslStmt(layer.blendMode, "h", "(valC * eff * m)"));
    L.push("    " + blendGlslStmt(layer.blendMode, "hDX", "(valDX * eff * m)"));
    L.push("    " + blendGlslStmt(layer.blendMode, "hDZ", "(valDZ * eff * m)"));
  }
  L.push("  }");
  return L.join("\n");
}
function slopeBody2D(layers) {
  const hasLegacy = layers.some(({ layer }) => layer.type === "legacy");
  const prelude = [
    `  const float STACK_SLOPE_EPS_WORLD = ${SLOPE_EPS_WORLD.toFixed(1)};`,
    "  vec2 slopeStepDomain = vec2(max(uFrequency * STACK_SLOPE_EPS_WORLD, 1e-6), 0.0);",
    "  vec2 xzDX = xz + vec2(STACK_SLOPE_EPS_WORLD, 0.0);",
    "  vec2 xzDZ = xz + vec2(0.0, STACK_SLOPE_EPS_WORLD);",
    "  vec2 pwDX = pw + slopeStepDomain;",
    "  vec2 pwDZ = pw + slopeStepDomain.yx;",
    "  float hDX = 0.0;",
    "  float hDZ = 0.0;"
  ];
  if (hasLegacy) {
    prelude.push("  Climate cDX = climateAt(pwDX);");
    prelude.push("  Climate cDZ = climateAt(pwDZ);");
  }
  return [...prelude, ...layers.map(({ layer, slot }) => layerBlock2DWithSlope(layer, slot))].join("\n");
}
function generateStackGLSL(stack) {
  const layers = activeLayers(stack);
  const body2d = stackHasSlopeMask(layers) ? slopeBody2D(layers) : layers.map(({ layer, slot }) => layerBlock(layer, slot, false)).join("\n");
  const body3d = layers.map(({ layer, slot }) => layerBlock(layer, slot, true)).join("\n");
  return { sig: structuralSignature(stack), body2d, body3d };
}
function packStackUniforms(stack, { solo = null } = {}) {
  const strength = new Array(MAX_LAYERS).fill(0);
  const scale = new Array(MAX_LAYERS).fill(1);
  const seed = new Array(MAX_LAYERS).fill(0);
  const paramsA = [];
  const paramsB = [];
  const maskA = [];
  const maskB = [];
  const maskC = [];
  for (let i = 0; i < MAX_LAYERS; i++) {
    paramsA.push([0, 0, 0, 0]);
    paramsB.push([0, 0, 0, 0]);
    maskA.push([0, 0, 0, 0]);
    maskB.push([0, 0, 0, 0]);
    maskC.push([0, 0, 0, 0]);
  }
  for (const { layer, slot } of activeLayers(stack)) {
    const def = getNoiseType(layer.type);
    const soloActive = solo && solo !== layer.id;
    strength[slot] = (layer.strength ?? 1) * (layer.opacity ?? 1) * (soloActive ? 0 : 1);
    scale[slot] = def.scaleKey ? layer.params[def.scaleKey] ?? 1 : 1;
    seed[slot] = seedDomainOffset(layer.seedOffset);
    const pa = paramsA[slot];
    const pb = paramsB[slot];
    (def.paKeys || []).forEach((k, j) => {
      if (k) pa[j] = layer.params[k] ?? 0;
    });
    (def.pbKeys || []).forEach((k, j) => {
      if (k) pb[j] = layer.params[k] ?? 0;
    });
    packMaskUniforms(layer, maskA[slot], maskB[slot], maskC[slot]);
  }
  return { strength, scale, seed, paramsA, paramsB, maskA, maskB, maskC };
}
function packMaskUniforms(layer, a, b, c) {
  const masks = layer.masks || [];
  const hm = masks.find((m) => m.type === "height" && m.enabled !== false);
  const nm = masks.find((m) => m.type === "noise" && m.enabled !== false);
  const sm = masks.find((m) => m.type === "slope" && m.enabled !== false);
  if (hm) {
    a[0] = hm.params.min ?? 0;
    a[1] = hm.params.max ?? 1;
    a[2] = hm.params.falloff ?? 0.05;
    a[3] = hm.invert ? 1 : 0;
  }
  if (nm) {
    b[0] = nm.params.scale ?? 1;
    b[1] = nm.params.threshold ?? 0.5;
    b[2] = nm.params.softness ?? 0.1;
    b[3] = nm.invert ? 1 : 0;
  }
  if (sm) {
    c[0] = sm.params.min ?? 0;
    c[1] = sm.params.max ?? 1;
    c[2] = sm.params.falloff ?? 0.1;
    c[3] = sm.invert ? 1 : 0;
  }
}
function slopeFromSamples(h, hDX, hDZ, u) {
  return Math.hypot(hDX - h, hDZ - h) * Math.max(u.uAmplitude?.value ?? 1, 0) * Math.max(u.uHeightScale?.value ?? 1, 1) / SLOPE_EPS_WORLD;
}
function evalLayer2DAt(layer, def, state, ctx) {
  if (layer.type === "legacy") return def.eval2d(state.x, state.z, layer, ctx);
  const seedV = seedDomainOffset(layer.seedOffset);
  const sc = def.scaleKey ? layer.params[def.scaleKey] ?? 1 : 1;
  const P0 = state.px * sc + seedV;
  const P1 = state.pz * sc + seedV * 1.7 + 3.1;
  return def.eval2d ? def.eval2d(P0, P1, layer, ctx) : 0;
}
function evalStack2DWithSlope(layers, x, z, ctx) {
  const u = ctx.uniforms;
  const freq = u.uFrequency.value;
  const sx = u.uSeedOffset.value.x, sz = u.uSeedOffset.value.y;
  const states = [
    { x, z, px: x * freq + sx, pz: z * freq + sz },
    { x: x + SLOPE_EPS_WORLD, z, px: (x + SLOPE_EPS_WORLD) * freq + sx, pz: z * freq + sz },
    { x, z: z + SLOPE_EPS_WORLD, px: x * freq + sx, pz: (z + SLOPE_EPS_WORLD) * freq + sz }
  ];
  let h = 0, hDX = 0, hDZ = 0;
  for (const { layer } of layers) {
    const def = getNoiseType(layer.type);
    const eff = (layer.strength ?? 1) * (layer.opacity ?? 1);
    const slope = slopeFromSamples(h, hDX, hDZ, u);
    const m = evalMaskJs(layer, { h, slope });
    if (def.category === "modifier") {
      if (def.modJs2) {
        def.modJs2(states[0], layer, eff);
        def.modJs2(states[1], layer, eff);
        def.modJs2(states[2], layer, eff);
      } else if (def.modHeightJs) {
        h = def.modHeightJs(h, layer, eff, m);
        hDX = def.modHeightJs(hDX, layer, eff, m);
        hDZ = def.modHeightJs(hDZ, layer, eff, m);
      }
      continue;
    }
    const val = evalLayer2DAt(layer, def, states[0], ctx);
    const valDX = evalLayer2DAt(layer, def, states[1], ctx);
    const valDZ = evalLayer2DAt(layer, def, states[2], ctx);
    h = blendJs(layer.blendMode, h, val * eff * m);
    hDX = blendJs(layer.blendMode, hDX, valDX * eff * m);
    hDZ = blendJs(layer.blendMode, hDZ, valDZ * eff * m);
  }
  return h * (u.uAmplitude?.value ?? 1);
}
function evalStack2D(stack, x, z, ctx) {
  const u = ctx.uniforms;
  const freq = u.uFrequency.value;
  const sx = u.uSeedOffset.value.x, sz = u.uSeedOffset.value.y;
  const state = { px: x * freq + sx, pz: z * freq + sz };
  let h = 0;
  const layers = activeLayers(stack);
  if (stackHasSlopeMask(layers)) return evalStack2DWithSlope(layers, x, z, ctx);
  for (const { layer } of layers) {
    const def = getNoiseType(layer.type);
    const eff = (layer.strength ?? 1) * (layer.opacity ?? 1);
    if (def.category === "modifier") {
      if (def.modJs2) def.modJs2(state, layer, eff);
      else if (def.modHeightJs) {
        h = def.modHeightJs(h, layer, eff, 1);
      }
      continue;
    }
    const seedV = seedDomainOffset(layer.seedOffset);
    const sc = def.scaleKey ? layer.params[def.scaleKey] ?? 1 : 1;
    const P0 = state.px * sc + seedV;
    const P1 = state.pz * sc + seedV * 1.7 + 3.1;
    let val = def.eval2d ? def.eval2d(P0, P1, layer, ctx) : 0;
    if (layer.type === "legacy") val = def.eval2d(x, z, layer, ctx);
    const m = evalMaskJs(layer, { h });
    h = blendJs(layer.blendMode, h, val * eff * m);
  }
  return h * (u.uAmplitude?.value ?? 1);
}
function evalStack3D(stack, dx, dy, dz, ctx) {
  const u = ctx.uniforms;
  const s = u.uPlanetRadius.value * u.uFrequency.value;
  const sx = u.uSeedOffset.value.x, sy = u.uSeedOffset.value.y;
  const state = { px: dx * s + sx, py: dy * s + sy, pz: dz * s + (sy - sx) };
  let h = 0;
  for (const { layer } of activeLayers(stack)) {
    const def = getNoiseType(layer.type);
    const eff = (layer.strength ?? 1) * (layer.opacity ?? 1);
    if (def.category === "modifier") {
      if (def.modJs3) def.modJs3(state, layer, eff);
      else if (def.modHeightJs) {
        h = def.modHeightJs(h, layer, eff, 1);
      }
      continue;
    }
    const seedV = seedDomainOffset(layer.seedOffset);
    const sc = def.scaleKey ? layer.params[def.scaleKey] ?? 1 : 1;
    let val;
    if (layer.type === "legacy") val = def.eval3d(dx, dy, dz, layer, ctx);
    else val = def.eval3d ? def.eval3d(state.px * sc + seedV, state.py * sc + seedV * 1.7 + 3.1, state.pz * sc + seedV * 0.7 - 2.3, layer, ctx) : 0;
    const m = evalMaskJs(layer, { h });
    h = blendJs(layer.blendMode, h, val * eff * m);
  }
  return h * (u.uAmplitude?.value ?? 1);
}
export {
  BLEND_LABELS as B,
  MAX_LAYERS as M,
  NOISE_STACK_MASKS3D_GLSL as N,
  NOISE_STACK_MASKS2D_GLSL as a,
  evalStack2D as b,
  activeLayers as c,
  defaultLegacyStack as d,
  evalStack3D as e,
  getNoiseType as f,
  generateStackGLSL as g,
  blendGlslStmt as h,
  isLegacyStack as i,
  seedDomainOffset as j,
  blendJs as k,
  fbm2 as l,
  migrateStack as m,
  hash12 as n,
  NOISE_TYPES as o,
  packStackUniforms as p,
  makeLayer as q,
  makeStack as r,
  setNoiseDetailCut as s,
  vnoise2 as v
};
//# sourceMappingURL=noiseStackCodegen-0ESotjGR.js.map
