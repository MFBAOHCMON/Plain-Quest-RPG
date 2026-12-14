import { c as applyTerrainDetailUniforms, d as applyTerrainVisualUniforms, v as validatePrograms, p as programHealthError } from "./ProgramHealthGate-C9epuXyb.js";
import { D as DetailPageCache } from "./DetailPageCache-C0qhr02H.js";
import * as THREE from "three";
import { n as normalizeConfiguration, b as createTerrainUniforms, e as createTerrainMaterial, c as configurationParameters, f as applyPlanetStyleToUniforms } from "./FiniteTerrainConfiguration-DWSU78oQ.js";
import { s as setNoiseDetailCut, i as isLegacyStack, b as evalStack2D } from "./noiseStackCodegen-0ESotjGR.js";
import { m as miniComposeCPU } from "./biomeGLSL-DCxoroZ1.js";
import { s as sampleImportedHeight } from "./RealWorldElevation-e9fM8ZHW.js";
import { d as dryCanyonHeight } from "./dryCanyon-BqOQWDus.js";
import { b as TerrainSource } from "./TerrainSources-CbU_2sUT.js";
import { r as resolveSurfaceReference } from "./SurfaceGraph-UCgfk1X2.js";
import { a as applyTerrainShapeUniforms, b as applyTerrainShadingUniforms } from "./generation-gKe3IrhX.js";
const f = Math.fround;
function fract32(v) {
  return f(v - Math.floor(v));
}
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function octaveKeep32(i, n, cut) {
  return clamp(f(f(n - i) - f(cut * f(n - 1))), 0, 1);
}
function creaseAbs32(x, cut) {
  const s = f(f(cut * cut) * 0.04);
  return s > 0 ? f(f(Math.sqrt(f(f(x * x) + s))) - f(Math.sqrt(s))) : Math.abs(x);
}
function mix32(a, b, t) {
  return f(a + f(f(b - a) * t));
}
function smoothstep32(e0, e1, x) {
  const t = clamp(f(f(x - e0) / f(e1 - e0)), 0, 1);
  return f(f(t * t) * f(3 - f(2 * t)));
}
function stackSoftClamp(h) {
  if (h <= 0) return 0;
  if (h <= 1) return f(h);
  return f(Math.min(1.35, f(1 + f(0.35 * f(1 - Math.exp(f(-(h - 1) / 0.35)))))));
}
function finalizeStackHeight(h, u) {
  if ((u.uStackNormalize?.value ?? 0) < 0.5) return clamp(h, 0, 1.35);
  const outMin = f(u.uStackOutMin?.value ?? 0);
  const outMax = Math.max(f(u.uStackOutMax?.value ?? 1.35), f(outMin + 1e-4));
  return stackSoftClamp(f(f(h - outMin) / f(outMax - outMin)));
}
function rot2x(x, y) {
  return f(f(0.8 * x) + f(0.6 * y));
}
function rot2y(x, y) {
  return f(f(-0.6 * x) + f(0.8 * y));
}
function hash12(px, py) {
  let p3x = fract32(f(px * 0.1031));
  let p3y = fract32(f(py * 0.1031));
  let p3z = p3x;
  const d = f(
    f(f(p3x * f(p3y + 33.33)) + f(p3y * f(p3z + 33.33))) + f(p3z * f(p3x + 33.33))
  );
  p3x = f(p3x + d);
  p3y = f(p3y + d);
  p3z = f(p3z + d);
  return fract32(f(f(p3x + p3y) * p3z));
}
function vnoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = f(px - ix), fy = f(py - iy);
  const ux = f(f(f(fx * fx) * fx) * f(f(fx * f(f(fx * 6) - 15)) + 10));
  const uy = f(f(f(fy * fy) * fy) * f(f(fy * f(f(fy * 6) - 15)) + 10));
  const a = hash12(ix, iy);
  const b = hash12(f(ix + 1), iy);
  const c = hash12(ix, f(iy + 1));
  const d = hash12(f(ix + 1), f(iy + 1));
  return mix32(mix32(a, b, ux), mix32(c, d, ux), uy);
}
class TerrainHeightSampler {
  /**
   * @param {object} uniforms  shared terrain uniform objects (live references)
   * @param {function} getEnv  () => ({ octaves:number, infinite:boolean })
   * @param {object} [stack]   live NoiseStack (custom stacks use the f64 evaluator)
   */
  constructor(uniforms, getEnv, stack = null) {
    this.u = uniforms;
    this.getEnv = getEnv;
    this.stack = stack;
    this.heightProgram = null;
    this.erosion = null;
    this.destruction = null;
  }
  setStack(stack) {
    this.stack = stack;
  }
  setHeightProgram(program) {
    this.heightProgram = program?.kind === "graph" ? program : null;
  }
  _rimFalloff(t) {
    t = clamp(t, 0, 1);
    return f(f(t * t) * f(3 - f(2 * t)));
  }
  _applyEdgeProfile(h, x, z, rim, octaves) {
    if ((this.u.uEdgeFalloffMode?.value ?? 0) < 0.5) return f(h * rim);
    const edgeMask = f(1 - rim);
    const freq = f(this.u.uFrequency.value);
    const px = f(f(f(x * freq) + f(this.u.uSeedOffset.value.x)) + 173.7);
    const pz = f(f(f(z * freq) + f(this.u.uSeedOffset.value.y)) + 419.2);
    const mountains = f(Math.pow(this._ridgedFBM(f(px * 2.35), f(pz * 2.35), octaves), 1.25));
    const breakup = vnoise(f(f(px * 5.1) + 61.4), f(f(pz * 5.1) + 27.8));
    const added = f(f(f(mountains * 0.55) + f(breakup * 0.12)) * edgeMask);
    const fall = clamp(f(this.u.uFalloff.value), 0, 1);
    return f(h + f(f(added * f(this.u.uAmplitude.value)) * fall));
  }
  _tileOccAt(cx, cz) {
    const tex = this.u.uTileOccupancy?.value;
    const dim = this.u.uTileGridDim?.value;
    const w = Math.max(1, Math.round(dim?.x ?? 1));
    const h = Math.max(1, Math.round(dim?.y ?? 1));
    if (cx < 0 || cz < 0 || cx >= w || cz >= h) return 0;
    return (tex?.image?.data?.[cz * w + cx] ?? 0) >= 128 ? 1 : 0;
  }
  _tileFalloff(x, z) {
    if (f(this.u.uFalloff.value) <= 0) return 1;
    const cs = f(this.u.uTileCellSize?.value ?? f(this.u.uBoardHalf.value * 2));
    const ox = f(this.u.uTileGridOrigin?.value?.x ?? -f(cs * 0.5));
    const oz = f(this.u.uTileGridOrigin?.value?.y ?? -f(cs * 0.5));
    const rx = f(f(x - ox) / cs), rz = f(f(z - oz) / cs);
    const cx = Math.floor(rx), cz = Math.floor(rz);
    const lx = f(f(rx - cx) * 2 - 1), lz = f(f(rz - cz) * 2 - 1);
    const band = f(this.u.uFalloff.value);
    const fXp = mix32(smoothstep32(0, band, f(1 - lx)), 1, this._tileOccAt(cx + 1, cz));
    const fXn = mix32(smoothstep32(0, band, f(1 + lx)), 1, this._tileOccAt(cx - 1, cz));
    const fZp = mix32(smoothstep32(0, band, f(1 - lz)), 1, this._tileOccAt(cx, cz + 1));
    const fZn = mix32(smoothstep32(0, band, f(1 + lz)), 1, this._tileOccAt(cx, cz - 1));
    return f(f(fXp * fXn) * f(fZp * fZn));
  }
  _assemblyFalloff(x, z) {
    if ((this.u.uTileShape?.value ?? 0) >= 0.5) {
      const fall = f(this.u.uFalloff.value);
      if (fall <= 0) return 1;
      const radius = f(this.u.uTileDiskRadius?.value ?? this.u.uBoardHalf.value);
      const cs = f(this.u.uTileCellSize?.value ?? f(this.u.uBoardHalf.value * 2));
      const band = f(fall * cs);
      const t = clamp(f(f(radius - f(Math.hypot(x, z))) / band), 0, 1);
      return this._rimFalloff(t);
    }
    return this._tileFalloff(x, z);
  }
  // detail = false: the 4-octave warp/mask FBM, never thinned (fbm4 in GLSL)
  _fbm(px, py, octaves, detail = true) {
    const pers = f(this.u.uPersistence.value);
    const lac = f(this.u.uLacunarity.value);
    const cut = detail ? f(this.u.uTerrainDetailCut?.value ?? 0) : 0;
    let amp = 0.5, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      const w = f(amp * octaveKeep32(i, octaves, cut));
      sum = f(sum + f(w * vnoise(px, py)));
      norm = f(norm + w);
      amp = f(amp * pers);
      const nx = f(rot2x(px, py) * lac), ny = f(rot2y(px, py) * lac);
      px = nx;
      py = ny;
    }
    return f(sum / Math.max(norm, 1e-4));
  }
  _fbm4(px, py) {
    return this._fbm(px, py, 4, false);
  }
  // 3-octave climate FBM with hardcoded gain/lacunarity (matches fbm3 in GLSL)
  _fbm3(px, py) {
    let v = f(vnoise(px, py) * 0.55);
    const nx = f(rot2x(px, py) * 2.13), ny = f(rot2y(px, py) * 2.13);
    v = f(v + f(vnoise(nx, ny) * 0.3));
    const mx = f(rot2x(nx, ny) * 2.13), my = f(rot2y(nx, ny) * 2.13);
    v = f(v + f(vnoise(mx, my) * 0.15));
    return v;
  }
  _ridgedFBM(px, py, octaves) {
    const pers = f(this.u.uPersistence.value);
    const lac = f(this.u.uLacunarity.value);
    const cut = f(this.u.uTerrainDetailCut?.value ?? 0);
    let amp = 0.5, sum = 0, norm = 0, carry = 1;
    for (let i = 0; i < octaves; i++) {
      const w = f(amp * octaveKeep32(i, octaves, cut));
      let v = f(1 - creaseAbs32(f(f(vnoise(px, py) * 2) - 1), cut));
      v = f(v * v);
      sum = f(sum + f(f(w * v) * carry));
      carry = clamp(f(v * 1.4), 0, 1);
      norm = f(norm + w);
      amp = f(amp * pers);
      const nx = f(rot2x(px, py) * lac), ny = f(rot2y(px, py) * lac);
      px = nx;
      py = ny;
    }
    return f(sum / Math.max(norm, 1e-4));
  }
  _climateAt(px, py) {
    const u = this.u;
    const bs = f(u.uBiomeScale.value);
    const bx = f(px * bs), by = f(py * bs);
    const cont = this._fbm3(f(f(bx * 0.085) + 211.3), f(f(by * 0.085) + 57.9));
    const temp = clamp(f(f(f(this._fbm3(f(f(bx * 0.15) + 71.7), f(f(by * 0.15) + 313.1)) * 1.5) - 0.25) + f(u.uTempBias.value)), 0, 1);
    const ms = f(0.13 * f(u.uMoistScale.value));
    const moist = clamp(f(f(f(this._fbm3(f(f(bx * ms) + 91.7), f(f(by * ms) + 53.9)) * 1.5) - 0.25) + f(u.uMoistBias.value)), 0, 1);
    const erosion = this._fbm3(f(f(bx * 0.19) + 157.1), f(f(by * 0.19) + 423.7));
    const region = this._fbm3(f(f(px * 0.7) + 631.4), f(f(py * 0.7) + 199.2));
    return { temp, moist, cont, erosion, region };
  }
  _biomeWeights(c) {
    const j = f(f(c.region - 0.5) * 0.16);
    const hot = smoothstep32(0.52, 0.74, f(c.temp + j));
    const dry = smoothstep32(0.55, 0.3, f(c.moist - j));
    const wet = smoothstep32(0.55, 0.78, f(c.moist + j));
    const lowC = smoothstep32(0.55, 0.32, c.cont);
    const eroded = smoothstep32(0.4, 0.7, f(c.erosion + f(j * 0.5)));
    return {
      desert: f(f(hot * dry) * f(1 - f(eroded * 0.55))),
      canyon: f(f(dry * eroded) * smoothstep32(0.3, 0.55, c.cont)),
      wetland: f(f(wet * lowC) * f(1 - f(hot * 0.4))),
      mountains: f(smoothstep32(0.38, 0.62, c.cont) * f(1 - f(eroded * 0.7)))
    };
  }
  _dominantBiome(weights, overrides = null) {
    const painted = overrides ? {
      desert: clamp((weights.desert ?? 0) + (overrides.desert ?? 0), 0, 1),
      canyon: clamp((weights.canyon ?? 0) + (overrides.canyon ?? 0), 0, 1),
      wetland: clamp((weights.wetland ?? 0) + (overrides.wetland ?? 0), 0, 1),
      mountains: clamp((weights.mountains ?? 0) + (overrides.mountains ?? 0), 0, 1)
    } : weights;
    let label = "Forest";
    let score = 0.18;
    for (const [key, value] of Object.entries(painted)) {
      if (value > score) {
        score = value;
        label = key[0].toUpperCase() + key.slice(1);
      }
    }
    return { label, weights: painted };
  }
  _terrace(h, steps) {
    const t = f(h * steps);
    const s = smoothstep32(0.2, 0.8, fract32(t));
    return f(f(Math.floor(t) + s) / steps);
  }
  // ctx for the generic f64 stack evaluator. legacy2d delegates back to the
  // exact f32 legacy recipe so a legacy layer inside a custom stack matches.
  _ctx() {
    if (!this._ctxObj) {
      this._ctxObj = { uniforms: this.u, legacy2d: (x, z) => this._legacyShape2D(x, z) };
    }
    return this._ctxObj;
  }
  /** World-space terrain height at world position (x, z). */
  heightAt(x, z, { ignoreImports = false, ignoreErosion = false } = {}) {
    const u = this.u;
    const env = this.getEnv();
    let h = this._smoothedStackHeightAt(x, z);
    if (!env.infinite) {
      let rim = 1;
      if ((u.uUseTiles?.value ?? 0) > 0.5) {
        rim = this._assemblyFalloff(x, z);
      } else if (f(u.uFalloff.value) > 0) {
        const half = f(u.uBoardHalf.value);
        const ex = f(Math.abs(f(x)) / half), ey = f(Math.abs(f(z)) / half);
        const edge = mix32(Math.max(ex, ey), f(Math.hypot(ex, ey) * 0.7071), 0.5);
        const t = clamp(f(f(1 - edge) / f(u.uFalloff.value)), 0, 1);
        rim = this._rimFalloff(t);
      }
      h = this._applyEdgeProfile(h, x, z, rim, env.octaves);
    }
    let h01 = finalizeStackHeight(h, u);
    if (!env.infinite) h01 = miniComposeCPU(u, x, z, h01);
    let height = f(h01 * f(u.uHeightScale.value));
    if (!ignoreImports && !env.infinite && (u.uImportHeightMode?.value ?? 0) > 1.5) {
      const imported = sampleImportedHeight(u, x, z);
      if (imported !== null) height = u.uImportHeightMode.value > 2.5 ? mix32(height, imported, u.uImportHeightBlend.value) : f(imported);
    }
    return f(f(height + (ignoreErosion ? 0 : this._erosionOffset(x, z))) + this._destructionOffset(x, z));
  }
  _erosionOffset(x, z) {
    const e = this.erosion;
    return e && e.enabled ? f(e.offsetAt(x, z)) : 0;
  }
  _destructionOffset(x, z) {
    const field = this.destruction;
    return field && field.enabled ? f(field.offsetAt(x, z)) : 0;
  }
  shapeAt(x, z) {
    return this._smoothedStackHeightAt(x, z);
  }
  _rawStackHeightAt(x, z) {
    const u = this.u;
    if (this.heightProgram?.evaluate2D) return this.heightProgram.evaluate2D(x, z, this._ctx());
    setNoiseDetailCut(u.uTerrainDetailCut?.value ?? 0);
    return this.stack && !isLegacyStack(this.stack) ? evalStack2D(this.stack, x, z, this._ctx()) : f(this._legacyShape2D(x, z) * f(u.uAmplitude.value));
  }
  _smoothedStackHeightAt(x, z) {
    const h = this._rawStackHeightAt(x, z);
    const amt = clamp(f(this.u.uTerrainSmoothing?.value ?? 0), 0, 1);
    if (amt <= 1e-4) return h;
    const t = clamp(f(h / 1.35), 0, 1);
    const peakStart = 0.42;
    const peak = Math.max(f(t - peakStart), 0);
    const peakMask = smoothstep32(peakStart, 0.72, t);
    const compressed = f(peakStart + f(peak / f(1 + f(f(f(amt * 3.2) * peak) / f(1 - peakStart)))));
    return mix32(h, f(compressed * 1.35), f(peakMask * amt));
  }
  biomeAt(x, z, overrides = null) {
    const u = this.u;
    const freq = f(u.uFrequency.value);
    const px = f(f(f(x) * freq) + f(u.uSeedOffset.value.x));
    const py = f(f(f(z) * freq) + f(u.uSeedOffset.value.y));
    const climate = this._climateAt(px, py);
    const weights = this._biomeWeights(climate);
    return this._dominantBiome(weights, overrides);
  }
  /** Public climate at world (x,z): { temp, moist, cont, erosion, region }. */
  climateAt(x, z) {
    const u = this.u;
    const freq = f(u.uFrequency.value);
    const px = f(f(f(x) * freq) + f(u.uSeedOffset.value.x));
    const py = f(f(f(z) * freq) + f(u.uSeedOffset.value.y));
    return this._climateAt(px, py);
  }
  /** Legacy biome-coupled recipe (layers 1-6), h in ~0..1.35 (pre falloff/scale). */
  _legacyShape2D(x, z) {
    const u = this.u;
    const env = this.getEnv();
    const octaves = env.octaves;
    const freq = f(u.uFrequency.value);
    if (u.uDryCanyon?.value && !env.infinite) {
      return dryCanyonHeight(f(x * freq), f(z * freq), u.uSeedOffset.value, u.uWarp.value, u.uRidge.value);
    }
    const px = f(f(f(x) * freq) + f(u.uSeedOffset.value.x));
    const py = f(f(f(z) * freq) + f(u.uSeedOffset.value.y));
    const c = this._climateAt(px, py);
    const bw = this._biomeWeights(c);
    const wx = this._fbm4(f(px + 13.7), f(py + 41.3));
    const wy = this._fbm4(f(px + 87.2), f(py + 9.1));
    const warp = f(f(u.uWarp.value) * f(1 - f(bw.canyon * 0.5)));
    const qx = f(px + f(f(wx - 0.5) * warp));
    const qy = f(py + f(f(wy - 0.5) * warp));
    const base = this._fbm(qx, qy, octaves);
    const baseAmp = f(f(0.3 * f(1 - f(bw.desert * 0.45))) * f(1 - f(bw.wetland * 0.75)));
    let h = f(f(base * baseAmp) + 0.06);
    const dnx = f(f(f(qx * 2.2) + f(qy * 0.4)) + 311.7);
    const dny = f(f(qy * 0.8) + 89.1);
    const dune = f(1 - Math.abs(f(f(vnoise(dnx, dny) * 2) - 1)));
    h = f(h + f(f(f(dune * dune) * 0.05) * bw.desert));
    const ridge = this._ridgedFBM(f(f(qx * 1.7) + 31.4), f(f(qy * 1.7) + 27.2), octaves);
    const smoothAmt = clamp(f(u.uTerrainSmoothing?.value ?? 0), 0, 1);
    const ridgeNeedle = f(Math.pow(ridge, 1.35));
    const ridgeRounded = f(f(Math.pow(ridge, 0.62)) * 0.58);
    const ridgeShape = mix32(ridgeNeedle, ridgeRounded, smoothAmt);
    const chain = smoothstep32(0.34, 0.66, this._fbm4(f(f(qx * 0.35) + 5.1), f(f(qy * 0.35) + 17.7)));
    const mountains = f(f(f(chain * mix32(0.35, 1, bw.mountains)) * f(1 - f(bw.desert * 0.85))) * f(1 - bw.wetland));
    h = f(h + f(f(f(ridgeShape * mountains) * f(u.uRidge.value)) * mix32(1.15, 0.82, smoothAmt)));
    const formationSeaLevel = u.uTerrainFormationSeaLevel?.value ?? u.uSeaLevel.value;
    const sea01 = f(f(formationSeaLevel) / Math.max(f(u.uHeightScale.value), 1));
    h = mix32(h, f(f(sea01 + 0.012) + f(base * 0.03)), f(bw.wetland * 0.85));
    h = mix32(h, this._terrace(h, 14), f(bw.canyon * 0.75));
    return h;
  }
  /**
   * Approximate surface normal at (x, z) via central differences.
   * @returns {{x:number, y:number, z:number}} normalized
   */
  normalAt(x, z, eps = 1) {
    const hL = this.heightAt(x - eps, z);
    const hR = this.heightAt(x + eps, z);
    const hD = this.heightAt(x, z - eps);
    const hU = this.heightAt(x, z + eps);
    let nx = hL - hR, ny = 2 * eps, nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }
  sampleSurfaceInfo(x, z, {
    waterLevel = 0,
    paintHeightOffset = 0,
    paintBiomeWeights = null,
    eps = 2
  } = {}) {
    const baseHeight = this.heightAt(x, z);
    const height = baseHeight + paintHeightOffset;
    const normal = this.normalAt(x, z, eps);
    const slope = clamp(1 - normal.y, 0, 1);
    const biome = this.biomeAt(x, z, paintBiomeWeights);
    return {
      baseHeight,
      height,
      normal,
      slope,
      water: height <= waterLevel + 0.01,
      biome: biome.label,
      biomeWeights: biome.weights,
      noise: this.shapeAt(x, z)
    };
  }
}
function buildChunkGeometry(res, lodIndex, { morph = false } = {}) {
  const vps = res + 1;
  const gridCount = vps * vps;
  const ring = [];
  for (let x = 0; x < res; x++) ring.push(x);
  for (let z = 0; z < res; z++) ring.push(z * vps + res);
  for (let x = res; x > 0; x--) ring.push(res * vps + x);
  for (let z = res; z > 0; z--) ring.push(z * vps);
  const ringCount = ring.length;
  const total = gridCount + ringCount;
  const positions = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const skirt = new Float32Array(total);
  const lod = new Float32Array(total).fill(lodIndex);
  let i = 0;
  for (let z = 0; z < vps; z++) {
    for (let x = 0; x < vps; x++) {
      positions[i * 3 + 0] = x / res;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = z / res;
      uvs[i * 2 + 0] = x / res;
      uvs[i * 2 + 1] = z / res;
      i++;
    }
  }
  for (let k = 0; k < ringCount; k++) {
    const src = ring[k];
    const dst = gridCount + k;
    positions[dst * 3 + 0] = positions[src * 3 + 0];
    positions[dst * 3 + 1] = 0;
    positions[dst * 3 + 2] = positions[src * 3 + 2];
    uvs[dst * 2 + 0] = uvs[src * 2 + 0];
    uvs[dst * 2 + 1] = uvs[src * 2 + 1];
    skirt[dst] = 1;
  }
  const indices = [];
  for (let z = 0; z < res; z++) {
    for (let x = 0; x < res; x++) {
      const a = z * vps + x;
      const b = a + 1;
      const c = a + vps;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  for (let k = 0; k < ringCount; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ringCount];
    const a2 = gridCount + k;
    const b2 = gridCount + (k + 1) % ringCount;
    indices.push(a, a2, b, b, a2, b2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aSkirt", new THREE.BufferAttribute(skirt, 1));
  geo.setAttribute("aLod", new THREE.BufferAttribute(lod, 1));
  geo.setAttribute("aWall", new THREE.BufferAttribute(new Float32Array(total), 1));
  if (morph) geo.setAttribute("aMorph", new THREE.BufferAttribute(new Float32Array(total).fill(1), 1));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  return geo;
}
function setChunkBounds(geometry, chunkSize, maxHeight, skirtDepth) {
  const yMaxL = maxHeight / chunkSize;
  const yMinL = -skirtDepth / chunkSize;
  const cy = (yMaxL + yMinL) / 2;
  const radius = Math.hypot(0.5, 0.5, (yMaxL - yMinL) / 2) * 1.05;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, cy, 0.5), radius);
}
function createCullingContext(camera, chunkSize, behindCameraCulling, aggressiveness = 1, target = {}, minHeight = 0) {
  const context = target;
  context.frustum || (context.frustum = new THREE.Frustum());
  context.projScreenMatrix || (context.projScreenMatrix = new THREE.Matrix4());
  context.sphere || (context.sphere = new THREE.Sphere());
  context.camFwd || (context.camFwd = new THREE.Vector3());
  context.projScreenMatrix.multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse
  );
  context.frustum.setFromProjectionMatrix(context.projScreenMatrix);
  context.camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  context.cameraX = camera.position.x;
  context.cameraY = camera.position.y;
  context.cameraZ = camera.position.z;
  context.behindCameraCulling = !!behindCameraCulling;
  context.minHeight = minHeight;
  const protectionMargin = chunkSize * Math.max(1, 2 - aggressiveness * 0.5);
  context.protectionMargin2 = protectionMargin * protectionMargin;
  context.backMargin = chunkSize * Math.max(0.1, 0.7 - aggressiveness * 0.25);
  return context;
}
function setItemVisible(item, visible) {
  const changed = item.visible !== visible;
  item.visible = visible;
  if (item.mesh) item.mesh.visible = visible;
  return changed;
}
function cullChunks(chunks, camera, chunkSize, maxHeight, behindCameraCulling, aggressiveness = 1, sharedContext = null, minHeight = 0) {
  if (!sharedContext) camera.updateMatrixWorld(true);
  const context = sharedContext || createCullingContext(
    camera,
    chunkSize,
    behindCameraCulling,
    aggressiveness,
    {},
    minHeight
  );
  let visibleCount = 0;
  let culledCount = 0;
  let changedCount = 0;
  const values = chunks.values ? chunks.values() : chunks;
  for (const item of values) {
    const centerX = item.centerX ?? item.center?.x ?? 0;
    const centerZ = item.centerZ ?? item.center?.z ?? 0;
    const spanX = item.spanX ?? item.spanWorld ?? chunkSize;
    const spanZ = item.spanZ ?? item.spanWorld ?? chunkSize;
    const halfX = spanX * 0.5;
    const halfZ = spanZ * 0.5;
    const dx = centerX - context.cameraX;
    const dz = centerZ - context.cameraZ;
    const outsideX = Math.max(0, Math.abs(dx) - halfX);
    const outsideZ = Math.max(0, Math.abs(dz) - halfZ);
    const protectedByProximity = outsideX * outsideX + outsideZ * outsideZ <= context.protectionMargin2;
    if (protectedByProximity) {
      if (setItemVisible(item, true)) changedCount++;
      visibleCount++;
      continue;
    }
    const verticalMin = item.minHeight ?? context.minHeight ?? minHeight;
    const verticalMax = item.maxHeight ?? maxHeight;
    const verticalCenter = (verticalMin + verticalMax) * 0.5;
    const verticalHalf = Math.max(0, verticalMax - verticalMin) * 0.5;
    const radius = item.boundingRadius ?? Math.hypot(halfX, verticalHalf, halfZ) * 1.05;
    context.sphere.center.set(centerX, verticalCenter, centerZ);
    context.sphere.radius = radius;
    if (!context.frustum.intersectsSphere(context.sphere)) {
      if (setItemVisible(item, false)) changedCount++;
      culledCount++;
      continue;
    }
    if (context.behindCameraCulling) {
      const dy = verticalCenter - context.cameraY;
      const forwardDistance = dx * context.camFwd.x + dy * context.camFwd.y + dz * context.camFwd.z;
      const projectedHalfExtent = Math.abs(context.camFwd.x) * halfX + Math.abs(context.camFwd.y) * verticalHalf + Math.abs(context.camFwd.z) * halfZ;
      if (forwardDistance + projectedHalfExtent < -context.backMargin) {
        if (setItemVisible(item, false)) changedCount++;
        culledCount++;
        continue;
      }
    }
    if (setItemVisible(item, true)) changedCount++;
    visibleCount++;
  }
  return { visibleCount, culledCount, changedCount };
}
const MORPH_DISABLED = 1e9;
function planMorphBands(thresholds, halfExtent, bandFraction = 0.3) {
  const start = [];
  const end = [];
  const margin = Math.max(0, halfExtent) * 1.02;
  for (let level = 0; level < 3; level++) {
    const lower = level === 0 ? 0 : thresholds[level - 1];
    const upper = thresholds[level];
    const bandEnd = upper - margin;
    const earliest = level === 0 ? 0 : lower + margin;
    const bandStart = Math.max(earliest, bandEnd - bandFraction * (upper - lower));
    if (Number.isFinite(bandEnd) && bandEnd > bandStart + 1e-3) {
      start.push(bandStart);
      end.push(bandEnd);
    } else {
      start.push(MORPH_DISABLED);
      end.push(MORPH_DISABLED);
    }
  }
  return { start, end };
}
function publishMorphUniforms(uniforms, bands, segments, enabled = true) {
  if (!uniforms?.uLodMorphStart || !uniforms?.uLodMorphEnd) return;
  if (!enabled || !bands) {
    uniforms.uLodMorphStart.value.set(MORPH_DISABLED, MORPH_DISABLED, MORPH_DISABLED);
    uniforms.uLodMorphEnd.value.set(MORPH_DISABLED, MORPH_DISABLED, MORPH_DISABLED);
    return;
  }
  uniforms.uLodMorphStart.value.set(bands.start[0], bands.start[1], bands.start[2]);
  uniforms.uLodMorphEnd.value.set(bands.end[0], bands.end[1], bands.end[2]);
  if (uniforms.uLodGridSegments && segments?.length >= 4) {
    uniforms.uLodGridSegments.value.set(segments[0], segments[1], segments[2], segments[3]);
  }
}
function morphLadder(segments, level) {
  return level >= 0 && level < 3 && segments[level] === segments[level + 1] * 2;
}
function stepTemporalLod(chunk, target, step, segments, enabled = true) {
  const lod = chunk.lod;
  const morph = chunk.morph || 0;
  if (chunk.fresh) {
    chunk.fresh = false;
    chunk.lod = target;
    chunk.morph = 0;
  } else if (!enabled) {
    chunk.lod = target;
    chunk.morph = 0;
  } else if (target > lod) {
    if (!morphLadder(segments, lod)) {
      chunk.lod = target;
      chunk.morph = 0;
    } else {
      chunk.morph = Math.min(1, morph + step);
      if (chunk.morph >= 1) {
        chunk.lod = lod + 1;
        chunk.morph = 0;
      }
    }
  } else if (morph > 0) {
    chunk.morph = Math.max(0, morph - step);
  } else if (target < lod) {
    if (!morphLadder(segments, lod - 1)) {
      chunk.lod = target;
    } else {
      chunk.lod = lod - 1;
      chunk.morph = 1;
    }
  }
  return chunk.lod !== lod || (chunk.morph || 0) !== morph;
}
const LOD_RESOLUTIONS = [64, 32, 16, 8];
const BASE_DISTANCE_BANDS = [5.2, 9.75, 15.6];
class TerrainBoard {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.group = new THREE.Group();
    this.group.name = "terrain-board";
    this.scene.add(this.group);
    this.geometries = [];
    this.chunks = [];
    this._cells = [];
    this.lodCounts = [0, 0, 0, 0];
    this.chunkCount = 0;
    this.chunkSize = 0;
    this.boardSize = 0;
    this.activeChunkCount = 0;
    this.targetChunkCount = 0;
    this.lodThresholds = [0, 0, 0];
    this.lodSegments = [...LOD_RESOLUTIONS];
    this.morphEnabled = true;
    this.morphBands = null;
    this._distanceScale = 1;
    this._maxHeight = 0;
    this._skirtDepth = 0;
    this._circularBoundary = null;
    this._circularBoundaryGeometry = null;
    this._circularBoundarySegments = 0;
    this._lodRebuildQueue = [];
    this._targetSegments = null;
    this._buildQueue = [];
    this._building = false;
    this.cullingEnabled = true;
    this.behindCameraCulling = true;
    this.cullingAggressiveness = 1;
    this.visibleChunkCount = 0;
    this.culledChunkCount = 0;
    this._cullingContext = {};
    this._cullChunks = [];
    this.mergeEnabled = true;
    this.mergeQuadsPerChunk = 8;
    this.mergeDistance = 4;
    this.macroProxyEnabled = true;
    this._mergedGeo = /* @__PURE__ */ new Map();
    this._root = null;
    this._treeDirty = true;
    this._mergedNodes = [];
    this._hiddenByMerge = 0;
    this._boardMin = new THREE.Vector3();
    this._boardMax = new THREE.Vector3();
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
    this._mergeDebug = false;
    this._tmp = new THREE.Vector3();
    this._bootFrustum = new THREE.Frustum();
    this._bootProjection = new THREE.Matrix4();
    this._bootBounds = new THREE.Box3();
  }
  // (Re)build the chunk grid. Only called when chunk count / size changes or a
  // full reset is requested. Tile-only changes use syncCells() so already-built
  // cells stay alive and only added/removed cells are touched.
  build({ chunkCount, chunkSize, maxHeight, skirtDepth, lodSegments, cells, progressive = false, initialBatchSize = 64 }) {
    this.dispose();
    this._setLayout({ chunkCount, chunkSize, maxHeight, skirtDepth, lodSegments });
    this._createSharedGeometries();
    this._applyCellDiff({ cells, progressive, initialBatchSize });
  }
  // Incrementally match the occupied tile-cell list. If the chunk layout itself
  // changed, fall back to build(); otherwise preserve existing chunks.
  syncCells({ chunkCount, chunkSize, maxHeight, skirtDepth, lodSegments, cells, progressive = true, initialBatchSize = 64 }) {
    const needsFullBuild = !this.geometries.length || this.chunkCount !== chunkCount || this.chunkSize !== chunkSize;
    if (needsFullBuild) {
      this.build({ chunkCount, chunkSize, maxHeight, skirtDepth, lodSegments, cells, progressive, initialBatchSize });
      return { rebuilt: true, added: this._cells.length, removed: 0 };
    }
    this._maxHeight = maxHeight;
    this._skirtDepth = skirtDepth;
    if (lodSegments && !this._sameSegments(lodSegments)) this.setLodSegments(lodSegments);
    this._recalcThresholds();
    this.updateBounds(maxHeight, skirtDepth);
    return this._applyCellDiff({ cells, progressive, initialBatchSize });
  }
  _setLayout({ chunkCount, chunkSize, maxHeight, skirtDepth, lodSegments }) {
    this.chunkCount = chunkCount;
    this.chunkSize = chunkSize;
    this.boardSize = chunkCount * chunkSize;
    this._maxHeight = maxHeight;
    this._skirtDepth = skirtDepth;
    if (lodSegments) this.lodSegments = [...lodSegments];
    this._recalcThresholds();
  }
  _createSharedGeometries() {
    this.geometries = this.lodSegments.map((res, lodIndex) => {
      const geo = buildChunkGeometry(res, lodIndex, { morph: true });
      setChunkBounds(geo, this.chunkSize, this._maxHeight, this._skirtDepth);
      return geo;
    });
  }
  _sameSegments(segments) {
    return segments.length === this.lodSegments.length && segments.every((s, i) => s === this.lodSegments[i]);
  }
  _cellKey(cell) {
    return `${cell.cx},${cell.cz}`;
  }
  _normalizeCells(cells) {
    const list = cells && cells.length ? cells : [{ cx: 0, cz: 0 }];
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const cell of list) {
      const cx = Math.trunc(Number(cell?.cx));
      const cz = Math.trunc(Number(cell?.cz));
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
      const key = `${cx},${cz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ cx, cz });
    }
    return out.length ? out : [{ cx: 0, cz: 0 }];
  }
  _jobsForCell(cell) {
    const jobs = [];
    const half = this.boardSize / 2;
    const cellKey = this._cellKey(cell);
    const originX = cell.cx * this.boardSize - half;
    const originZ = cell.cz * this.boardSize - half;
    for (let cz = 0; cz < this.chunkCount; cz++) {
      for (let cx = 0; cx < this.chunkCount; cx++) {
        const x = originX + cx * this.chunkSize;
        const z = originZ + cz * this.chunkSize;
        jobs.push({
          x,
          z,
          centerX: x + this.chunkSize / 2,
          centerZ: z + this.chunkSize / 2,
          cellCx: cell.cx,
          cellCz: cell.cz,
          cellKey
        });
      }
    }
    return jobs;
  }
  _sortJobsNearestFirst(jobs) {
    jobs.sort(
      (a, b) => Math.hypot(a.centerX, a.centerZ) - Math.hypot(b.centerX, b.centerZ)
    );
  }
  _applyCellDiff({ cells, progressive = true, initialBatchSize = 64 }) {
    const nextCells = this._normalizeCells(cells);
    const nextKeys = new Set(nextCells.map((cell) => this._cellKey(cell)));
    const prevKeys = new Set(this._cells.map((cell) => this._cellKey(cell)));
    const removeKeys = new Set([...prevKeys].filter((key) => !nextKeys.has(key)));
    const addedCells = nextCells.filter((cell) => !prevKeys.has(this._cellKey(cell)));
    if (removeKeys.size) {
      this._buildQueue = this._buildQueue.filter((job) => !removeKeys.has(job.cellKey));
      const kept = [];
      for (const chunk of this.chunks) {
        if (removeKeys.has(chunk.cellKey)) {
          this.group.remove(chunk.mesh);
        } else {
          kept.push(chunk);
        }
      }
      this.chunks = kept;
      this._treeDirty = true;
      this._disposeNodeMeshes();
    }
    if (addedCells.length) {
      const jobs = addedCells.flatMap((cell) => this._jobsForCell(cell));
      this._sortJobsNearestFirst(jobs);
      this._buildQueue.push(...jobs);
    }
    this._cells = nextCells;
    this.targetChunkCount = nextCells.length * this.chunkCount * this.chunkCount;
    this.activeChunkCount = this.chunks.length;
    this._building = this._buildQueue.length > 0;
    if (addedCells.length && this._buildQueue.length) {
      const batchSize = progressive && this._buildQueue.length > initialBatchSize ? initialBatchSize : this._buildQueue.length;
      this.processBuildQueue({ maxItems: batchSize, maxMs: Infinity });
    }
    return { rebuilt: false, added: addedCells.length, removed: removeKeys.size };
  }
  get isBuilding() {
    return this._building;
  }
  get remainingChunks() {
    return this._buildQueue.length;
  }
  get buildProgress() {
    return this.targetChunkCount ? this.activeChunkCount / this.targetChunkCount : 1;
  }
  processBuildQueue({ maxItems = 16, maxMs = 6 } = {}) {
    if (!this._buildQueue.length) {
      this._building = false;
      return 0;
    }
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    let created = 0;
    while (this._buildQueue.length && created < maxItems) {
      if (maxMs !== Infinity) {
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (created > 0 && now - start >= maxMs) break;
      }
      this._createChunk(this._buildQueue.shift());
      created++;
    }
    this.activeChunkCount = this.chunks.length;
    this._building = this._buildQueue.length > 0;
    return created;
  }
  _setBootFrustum(camera) {
    camera.updateMatrixWorld(true);
    this._bootProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._bootFrustum.setFromProjectionMatrix(this._bootProjection);
  }
  _bootJobVisible(job, dependencyHalo = 1.5) {
    const halo = Math.max(0, dependencyHalo) * this.chunkSize;
    this._bootBounds.min.set(
      job.x - halo,
      -Math.max(this._skirtDepth, halo),
      job.z - halo
    );
    this._bootBounds.max.set(
      job.x + this.chunkSize + halo,
      this._maxHeight + halo,
      job.z + this.chunkSize + halo
    );
    return this._bootFrustum.intersectsBox(this._bootBounds);
  }
  /**
   * Put launch-camera contributors first without forcing the whole board to be
   * constructed before first reveal. The halo includes neighbouring shadow,
   * shoreline and reflection contributors used by the final camera pipeline.
   */
  prioritizeInitialCameraSet(camera, { dependencyHalo = 1.5 } = {}) {
    if (!camera || !this._buildQueue.length) return 0;
    this._setBootFrustum(camera);
    const visible = [];
    const deferred = [];
    for (const job of this._buildQueue) {
      (this._bootJobVisible(job, dependencyHalo) ? visible : deferred).push(job);
    }
    visible.sort((a, b) => camera.position.distanceToSquared({
      x: a.centerX,
      y: 0,
      z: a.centerZ
    }) - camera.position.distanceToSquared({
      x: b.centerX,
      y: 0,
      z: b.centerZ
    }));
    this._buildQueue = [...visible, ...deferred];
    return visible.length;
  }
  initialCameraSetReady(camera, { dependencyHalo = 1.5 } = {}) {
    if (!camera || !this._buildQueue.length) return true;
    this._setBootFrustum(camera);
    return !this._buildQueue.some((job) => this._bootJobVisible(job, dependencyHalo));
  }
  _createChunk(job) {
    const mesh = new THREE.Mesh(this.geometries[3], this.material);
    mesh.position.set(job.x, 0, job.z);
    mesh.scale.setScalar(this.chunkSize);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.updateMatrixWorld(true);
    this.group.add(mesh);
    this.chunks.push({
      mesh,
      center: new THREE.Vector3(job.centerX, 0, job.centerZ),
      lod: 3,
      cellCx: job.cellCx,
      cellCz: job.cellCz,
      cellKey: job.cellKey,
      merged: false,
      node: null
    });
    this._treeDirty = true;
  }
  _recalcThresholds() {
    this.lodThresholds = BASE_DISTANCE_BANDS.map(
      (m) => m * this.chunkSize * this._distanceScale
    );
    this.morphBands = planMorphBands(this.lodThresholds, this.chunkSize * Math.SQRT1_2);
  }
  // Distance at which every chunk vertex is already shaped like LOD3 — the
  // density of a folded node — so folding/unfolding there is invisible.
  get _losslessFoldDistance() {
    const end = this.morphBands?.end?.[2];
    return Number.isFinite(end) && end < MORPH_DISABLED ? end : this.lodThresholds[2];
  }
  // Exact nearest distance from the camera to a node's square, in the metric
  // the vertex shader morphs with (horizontal distance + camera height).
  _nodeMinDistance(node, camPos) {
    const dx = Math.max(node.minX - camPos.x, 0, camPos.x - (node.minX + node.spanX));
    const dz = Math.max(node.minZ - camPos.z, 0, camPos.z - (node.minZ + node.spanZ));
    return Math.hypot(dx, dz, camPos.y);
  }
  setMorphEnabled(enabled) {
    this.morphEnabled = !!enabled;
    this._publishMorph();
  }
  _publishMorph() {
    publishMorphUniforms(this.material?.uniforms, this.morphBands, this.lodSegments, this.morphEnabled);
  }
  // Scale the LOD distance bands (performance setting).
  setLodDistanceScale(m) {
    if (m === this._distanceScale) return;
    this._distanceScale = m;
    if (this.chunkSize) this._recalcThresholds();
  }
  // Change per-LOD segment counts. Rebuilds shared geometries gradually —
  // one LOD level per (throttled) updateLOD call, so the UI never freezes.
  setLodSegments(segments) {
    const same = segments.length === this.lodSegments.length && segments.every((s, i) => s === this.lodSegments[i]) && !this._lodRebuildQueue.length;
    if (same) return;
    this._targetSegments = [...segments];
    this._lodRebuildQueue = [3, 2, 1, 0];
  }
  _processLodRebuild() {
    if (!this._lodRebuildQueue.length || !this._targetSegments) return;
    if (!this.geometries.length) {
      this._lodRebuildQueue = [];
      return;
    }
    const lod = this._lodRebuildQueue.shift();
    const res = this._targetSegments[lod];
    if (res === this.lodSegments[lod]) return;
    const geo = buildChunkGeometry(res, lod, { morph: true });
    setChunkBounds(geo, this.chunkSize, this._maxHeight, this._skirtDepth);
    const old = this.geometries[lod];
    this.geometries[lod] = geo;
    this.lodSegments[lod] = res;
    for (const chunk of this.chunks) {
      if (chunk.lod === lod) chunk.mesh.geometry = geo;
    }
    old.dispose();
  }
  // Refresh culling bounds when the max terrain height changes.
  updateBounds(maxHeight, skirtDepth) {
    this._maxHeight = maxHeight;
    this._skirtDepth = skirtDepth;
    for (const geo of this.geometries) {
      setChunkBounds(geo, this.chunkSize, maxHeight, skirtDepth);
    }
    if (this._circularBoundaryGeometry) {
      setChunkBounds(this._circularBoundaryGeometry, this.chunkSize, maxHeight, skirtDepth);
    }
  }
  // Pick a LOD per chunk from camera distance, then (if enabled) walk the
  // quadtree and fold far blocks into single meshes. Pure view-dependent
  // detail — the height field itself is never touched.
  updateLOD(cameraPos) {
    this._processLodRebuild();
    this._publishMorph();
    if (!this.mergeEnabled) {
      this._updateChunkLOD(cameraPos, false);
      return;
    }
    if (this._treeDirty) this._rebuildTree();
    this._mergedNodes.length = 0;
    this._hiddenByMerge = 0;
    if (this._root) this._visitNode(this._root, cameraPos);
    this.mergedGroupCount = this._mergedNodes.length;
    this.savedDrawCalls = Math.max(0, this._hiddenByMerge - this._mergedNodes.length);
    this._updateChunkLOD(cameraPos, true);
  }
  setCircularBoundary(boundary = null) {
    const maxLod = Math.max(0, this.geometries.length - 1);
    const lod = Math.max(0, Math.min(
      maxLod,
      Math.round(Number(boundary?.lod) || 0)
    ));
    const next = boundary && Number.isFinite(boundary.radius) && boundary.radius > 0 ? {
      x: Number(boundary.x) || 0,
      z: Number(boundary.z) || 0,
      radius: Number(boundary.radius),
      lod,
      segments: Math.max(
        2,
        Math.round(Number(boundary.chunkSegments) || this.lodSegments[lod] || 2)
      )
    } : null;
    const prev = this._circularBoundary;
    const unchanged = !prev && !next || prev && next && prev.x === next.x && prev.z === next.z && prev.radius === next.radius && prev.lod === next.lod && prev.segments === next.segments;
    if (unchanged && (!next || this._circularBoundaryGeometry)) return false;
    const previousGeometry = this._circularBoundaryGeometry;
    this._circularBoundary = next;
    this._circularBoundaryGeometry = next ? buildChunkGeometry(next.segments, next.lod) : null;
    this._circularBoundarySegments = next?.segments ?? 0;
    if (this._circularBoundaryGeometry) {
      setChunkBounds(
        this._circularBoundaryGeometry,
        this.chunkSize,
        this._maxHeight,
        this._skirtDepth
      );
    }
    for (const chunk of this.chunks) {
      const onBoundary = !!next && this._straddlesCircularBoundary(
        chunk.center.x - this.chunkSize * 0.5,
        chunk.center.z - this.chunkSize * 0.5,
        this.chunkSize,
        this.chunkSize
      );
      if (onBoundary) {
        chunk.lod = next.lod;
        chunk.mesh.geometry = this._circularBoundaryGeometry;
      } else if (chunk.mesh.geometry === previousGeometry) {
        chunk.mesh.geometry = this.geometries[Math.min(maxLod, chunk.lod)];
      }
    }
    previousGeometry?.dispose();
    this._treeDirty = true;
    return true;
  }
  _straddlesCircularBoundary(minX, minZ, spanX, spanZ) {
    const circle = this._circularBoundary;
    if (!circle) return false;
    const maxX = minX + spanX;
    const maxZ = minZ + spanZ;
    const nearX = circle.x < minX ? minX - circle.x : circle.x > maxX ? circle.x - maxX : 0;
    const nearZ = circle.z < minZ ? minZ - circle.z : circle.z > maxZ ? circle.z - maxZ : 0;
    const farX = Math.max(Math.abs(minX - circle.x), Math.abs(maxX - circle.x));
    const farZ = Math.max(Math.abs(minZ - circle.z), Math.abs(maxZ - circle.z));
    const radiusSq = circle.radius * circle.radius;
    return nearX * nearX + nearZ * nearZ <= radiusSq && farX * farX + farZ * farZ >= radiusSq;
  }
  // Recursively decide, per node, whether to fold it into one mesh or descend
  // into its 4 children. A node folds once the camera's nearest distance to it
  // exceeds its world span × mergeDistance (3D distance, so overhead views fold
  // too), with hysteresis so it doesn't flicker at the boundary.
  _visitNode(node, camPos) {
    if (node.leaf) {
      if (node.chunk.merged) {
        node.chunk.merged = false;
        node.chunk.mesh.visible = true;
      }
      return;
    }
    const canFold = node.full && (this.macroProxyEnabled || node.level > 0) && !this._straddlesCircularBoundary(node.minX, node.minZ, node.spanX, node.spanZ);
    if (canFold) {
      const nearest = Math.hypot(node.center.x - camPos.x, camPos.y, node.center.z - camPos.z) - node.half;
      const foldDist = node.spanWorld * this.mergeDistance * this._distanceScale;
      const lossless = !this.morphEnabled || this._nodeMinDistance(node, camPos) >= this._losslessFoldDistance * (node.merged ? 1 : 1.03);
      const want = lossless && (node.merged ? nearest > foldDist * 0.85 : nearest > foldDist);
      if (want) {
        if (!node.merged) this._foldNode(node);
        this._mergedNodes.push(node);
        this._hiddenByMerge += node.chunks.length;
        return;
      }
    }
    if (node.merged) this._unfoldNode(node);
    for (const child of node.children) this._visitNode(child, camPos);
  }
  // Distance-based geometry LOD for the detailed chunks. When skipMerged is
  // true, chunks hidden by an active merge/macro state are left untouched.
  _updateChunkLOD(cameraPos, skipMerged) {
    const [t0, t1, t2] = this.lodThresholds;
    const counts = [0, 0, 0, 0];
    for (const chunk of this.chunks) {
      if (skipMerged && chunk.merged) continue;
      const d = this._tmp.copy(chunk.center).sub(cameraPos).length();
      const onCircularBoundary = this._straddlesCircularBoundary(
        chunk.center.x - this.chunkSize * 0.5,
        chunk.center.z - this.chunkSize * 0.5,
        this.chunkSize,
        this.chunkSize
      );
      const lod = onCircularBoundary ? Math.min(this.geometries.length - 1, this._circularBoundary.lod) : d < t0 ? 0 : d < t1 ? 1 : d < t2 ? 2 : 3;
      const geometry = onCircularBoundary && this._circularBoundaryGeometry ? this._circularBoundaryGeometry : this.geometries[lod];
      if (lod !== chunk.lod || chunk.mesh.geometry !== geometry) {
        chunk.lod = lod;
        chunk.mesh.geometry = geometry;
      }
      counts[lod]++;
    }
    this.lodCounts = counts;
  }
  // Tune the merge layer (performance settings).
  setMergeOptions({ enabled, quadsPerChunk, mergeDistance, macroEnabled } = {}) {
    if (enabled !== void 0 && enabled !== this.mergeEnabled) {
      this.mergeEnabled = !!enabled;
      if (!this.mergeEnabled) this._restoreAll();
    }
    if (quadsPerChunk !== void 0) {
      const v = Math.max(2, Math.round(quadsPerChunk));
      if (v !== this.mergeQuadsPerChunk) {
        this.mergeQuadsPerChunk = v;
        this._disposeNodeMeshes();
      }
    }
    if (mergeDistance !== void 0) {
      const v = Number(mergeDistance);
      if (Number.isFinite(v)) this.mergeDistance = Math.max(0.5, v);
    }
    if (macroEnabled !== void 0) this.macroProxyEnabled = !!macroEnabled;
  }
  // --- Quadtree ------------------------------------------------------------
  // Build a quadtree over the current chunks on their integer grid. Leaves are
  // single chunks; internal nodes cover a power-of-two square block. A node is
  // FULL only when every cell of its square is occupied by an existing chunk —
  // partial nodes (assembly boundary / still-streaming tiles) never fold, so a
  // merged mesh can never paint terrain across an empty gap.
  _rebuildTree() {
    this._treeDirty = false;
    this._disposeNodeMeshes();
    if (!this.chunks.length) {
      this._root = null;
      return;
    }
    const cs = this.chunkSize;
    let minX = Infinity, minZ = Infinity;
    for (const c of this.chunks) {
      const x0 = c.center.x - cs / 2, z0 = c.center.z - cs / 2;
      if (x0 < minX) minX = x0;
      if (z0 < minZ) minZ = z0;
    }
    this._gridOriginX = minX;
    this._gridOriginZ = minZ;
    let gw = 0, gh = 0;
    for (const c of this.chunks) {
      c.ix = Math.round((c.center.x - cs / 2 - minX) / cs);
      c.iz = Math.round((c.center.z - cs / 2 - minZ) / cs);
      if (c.ix + 1 > gw) gw = c.ix + 1;
      if (c.iz + 1 > gh) gh = c.iz + 1;
      c.node = null;
      c.merged = false;
      c.mesh.visible = true;
    }
    this._boardMin.set(minX, 0, minZ);
    this._boardMax.set(minX + gw * cs, 0, minZ + gh * cs);
    let size = 1;
    while (size < Math.max(gw, gh, 1)) size *= 2;
    this._root = this._buildNode(this.chunks, 0, 0, size, 0);
  }
  _buildNode(chunks, x0, z0, size, level) {
    if (!chunks.length) return null;
    if (size === 1) return this._leafNode(chunks[0], x0, z0, level);
    const half = size / 2;
    const midX = x0 + half, midZ = z0 + half;
    const q = [[], [], [], []];
    for (const c of chunks) {
      const qx = c.ix < midX ? 0 : 1;
      const qz = c.iz < midZ ? 0 : 1;
      q[qz * 2 + qx].push(c);
    }
    const offs = [[x0, z0], [midX, z0], [x0, midZ], [midX, midZ]];
    const children = [];
    for (let i = 0; i < 4; i++) {
      if (!q[i].length) continue;
      const child = this._buildNode(q[i], offs[i][0], offs[i][1], half, level + 1);
      if (child) children.push(child);
    }
    const full = chunks.length === size * size;
    if (!full && children.length === 1) return children[0];
    return this._internalNode(children, chunks, x0, z0, size, level, full);
  }
  _leafNode(chunk, x0, z0, level) {
    const cs = this.chunkSize;
    const minX = this._gridOriginX + x0 * cs, minZ = this._gridOriginZ + z0 * cs;
    const node = {
      leaf: true,
      chunk,
      children: null,
      chunks: [chunk],
      full: true,
      minX,
      minZ,
      spanX: cs,
      spanZ: cs,
      spanWorld: cs,
      spanChunks: 1,
      center: new THREE.Vector3(minX + cs / 2, 0, minZ + cs / 2),
      half: cs * 0.7072,
      level,
      mesh: null,
      merged: false
    };
    chunk.node = node;
    return node;
  }
  _internalNode(children, chunks, x0, z0, size, level, full) {
    const cs = this.chunkSize;
    const minX = this._gridOriginX + x0 * cs, minZ = this._gridOriginZ + z0 * cs;
    const span = size * cs;
    return {
      leaf: false,
      chunk: null,
      children,
      chunks,
      full,
      minX,
      minZ,
      spanX: span,
      spanZ: span,
      spanWorld: span,
      spanChunks: size,
      center: new THREE.Vector3(minX + span / 2, 0, minZ + span / 2),
      half: 0.5 * Math.SQRT2 * span,
      level,
      mesh: null,
      merged: false
    };
  }
  // Shared flat unit-grid geometry (with skirts) for a given resolution. aLod
  // encodes the merge tier so the shader can colour folded terrain by level.
  _mergedGeometry(res, aLod) {
    const key = `${res}:${aLod}`;
    let geo = this._mergedGeo.get(key);
    if (!geo) {
      geo = buildChunkGeometry(res, aLod);
      this._mergedGeo.set(key, geo);
    }
    return geo;
  }
  // Fold a node into one mesh: show its merged mesh, hide every descendant
  // (chunks + deeper node meshes). Tier (log2 of span in chunks) drives both
  // mesh resolution and the debug colour.
  _foldNode(node) {
    node.merged = true;
    if (!node.mesh) {
      const tier = Math.max(1, Math.round(Math.log2(node.spanChunks)));
      const res = Math.min(160, Math.max(8, node.spanChunks * this.mergeQuadsPerChunk));
      const aLod = 3 + Math.min(5, tier);
      const mesh = new THREE.Mesh(this._mergedGeometry(res, aLod), this.material);
      mesh.position.set(node.minX, 0, node.minZ);
      mesh.scale.set(node.spanX, 1, node.spanZ);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.updateMatrix();
      mesh.updateMatrixWorld(true);
      this.group.add(mesh);
      node.mesh = mesh;
    }
    node.mesh.visible = true;
    for (const c of node.chunks) {
      c.merged = true;
      c.mesh.visible = false;
    }
    this._forEachDescendantInternal(node, (d) => {
      d.merged = false;
      if (d.mesh) d.mesh.visible = false;
    });
  }
  // Unfold a node: hide its mesh. Children are re-evaluated in the same
  // updateLOD pass (so chunks/child meshes reappear with no one-frame blank).
  _unfoldNode(node) {
    node.merged = false;
    if (node.mesh) node.mesh.visible = false;
  }
  _forEachDescendantInternal(node, fn) {
    if (!node.children) return;
    for (const child of node.children) {
      if (child.leaf) continue;
      fn(child);
      this._forEachDescendantInternal(child, fn);
    }
  }
  _forEachInternal(fn) {
    const rec = (n) => {
      if (!n || n.leaf) return;
      fn(n);
      for (const c of n.children) rec(c);
    };
    rec(this._root);
  }
  _restoreAll() {
    for (const c of this.chunks) {
      c.merged = false;
      c.mesh.visible = true;
    }
    this._forEachInternal((n) => {
      n.merged = false;
      if (n.mesh) n.mesh.visible = false;
    });
    this._mergedNodes.length = 0;
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
  }
  _disposeNodeMeshes() {
    this._forEachInternal((n) => {
      if (n.mesh) {
        this.group.remove(n.mesh);
        n.mesh = null;
      }
      n.merged = false;
    });
    this._mergedNodes.length = 0;
  }
  // --- Debug overlay -------------------------------------------------------
  // Colour folded terrain by merge level (green = small 2x2 fold → magenta =
  // whole board) via the shared terrain shader's uMergeDebug branch. Merged
  // meshes carry aLod 4..8 (the tier) so the shader can ramp the colour.
  setMergeDebug(on) {
    this._mergeDebug = !!on;
    const u = this.material?.uniforms?.uMergeDebug;
    if (u) u.value = this._mergeDebug ? 1 : 0;
  }
  // Cull invisible terrain meshes based on the camera frustum and facing
  // direction. Detailed chunks and folded node meshes are culled separately;
  // chunks hidden by an active fold are skipped (left invisible).
  // visibleChunkCount / culledChunkCount are reported in draw calls (a folded
  // node counts as one), which is the figure the merge layer is optimising.
  cull(camera) {
    if (!this.cullingEnabled) {
      let visibleCount = 0;
      for (const chunk of this.chunks) {
        if (chunk.merged) {
          if (chunk.mesh.visible) chunk.mesh.visible = false;
          continue;
        }
        if (!chunk.mesh.visible) chunk.mesh.visible = true;
        visibleCount++;
      }
      for (const node of this._mergedNodes) {
        node.mesh.visible = true;
        visibleCount++;
      }
      this.visibleChunkCount = visibleCount;
      this.culledChunkCount = 0;
      return;
    }
    camera.updateMatrixWorld(true);
    const cullingContext = createCullingContext(
      camera,
      this.chunkSize,
      this.behindCameraCulling,
      this.cullingAggressiveness,
      this._cullingContext,
      -this._skirtDepth
    );
    this._cullChunks.length = 0;
    for (const chunk of this.chunks) {
      if (!chunk.merged) this._cullChunks.push(chunk);
    }
    const chunkResult = cullChunks(
      this._cullChunks,
      camera,
      this.chunkSize,
      this._maxHeight,
      this.behindCameraCulling,
      this.cullingAggressiveness,
      cullingContext
    );
    let visible = chunkResult.visibleCount;
    let culled = chunkResult.culledCount;
    if (this._mergedNodes.length) {
      const mergeResult = cullChunks(
        this._mergedNodes,
        camera,
        this.chunkSize,
        this._maxHeight,
        this.behindCameraCulling,
        this.cullingAggressiveness,
        cullingContext
      );
      visible += mergeResult.visibleCount;
      culled += mergeResult.culledCount;
    }
    this.visibleChunkCount = visible;
    this.culledChunkCount = culled;
  }
  dispose() {
    this._disposeNodeMeshes();
    for (const geo of this._mergedGeo.values()) geo.dispose();
    this._mergedGeo.clear();
    this._root = null;
    this._treeDirty = true;
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
    for (const chunk of this.chunks) this.group.remove(chunk.mesh);
    this._circularBoundaryGeometry?.dispose();
    this._circularBoundaryGeometry = null;
    this._circularBoundarySegments = 0;
    this._circularBoundary = null;
    for (const geo of this.geometries) geo.dispose();
    this.chunks = [];
    this._cells = [];
    this.geometries = [];
    this._lodRebuildQueue = [];
    this._buildQueue = [];
    this._building = false;
    this.activeChunkCount = 0;
    this.targetChunkCount = 0;
    this.visibleChunkCount = 0;
    this.culledChunkCount = 0;
    this._cullChunks.length = 0;
    this.lodCounts = [0, 0, 0, 0];
  }
}
function updateFiniteTerrainView(board, camera, { lod = true, cull = true } = {}) {
  if (lod && cull) camera.updateMatrixWorld(true);
  if (lod) board.updateLOD(camera.position);
  if (cull) board.cull(camera);
}
class FiniteTerrainRuntime {
  constructor(parent, material) {
    this.board = new TerrainBoard(parent, material);
  }
  get group() {
    return this.board.group;
  }
  update(camera, budget) {
    if (budget && this.board.isBuilding) this.board.processBuildQueue(budget);
    updateFiniteTerrainView(this.board, camera);
  }
  dispose() {
    this.board.dispose();
    this.board.group.removeFromParent();
  }
}
const error = (code, message) => Object.assign(new Error(message), { code });
const checkSignal = (signal) => {
  if (signal?.aborted) throw error("TERRAIN_CANCELLED", "Terrain operation cancelled");
};
class FiniteTerrain {
  constructor({ renderer, configuration = {}, signal, resources, _world = {} } = {}) {
    checkSignal(signal);
    if (!renderer?.isWebGLRenderer)
      throw new TypeError("A caller-owned THREE.WebGLRenderer is required");
    this._world = _world;
    this.mode = _world.mode ?? "finite";
    this._layers = /* @__PURE__ */ new Set();
    if (resources?.renderer && resources.renderer !== renderer)
      throw new TypeError("Resources and terrain must use the same renderer");
    this.resources = resources ?? null;
    this._surface = null;
    this._materialSurface = null;
    this._configuration = normalizeConfiguration(configuration, void 0, _world);
    this._requestedConfiguration = this._configuration;
    this._renderer = renderer;
    this._disposed = false;
    this._revision = 0;
    this._jobs = /* @__PURE__ */ new Set();
    this._compilingMaterials = /* @__PURE__ */ new Map();
    this._retiredMaterials = /* @__PURE__ */ new Set();
    this._cameraPosition = new THREE.Vector3();
    this._viewCamera = null;
    this._worldCamera = null;
    this._viewport = new THREE.Vector4();
    this._prepared = false;
    this._onContextRestored = () => this._detailPageCache?.onContextRestored();
    renderer.domElement?.addEventListener?.("webglcontextrestored", this._onContextRestored);
    this._fallback = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    this._fallback.needsUpdate = true;
    this._uniforms = createTerrainUniforms({ surfaceFallback: this._fallback });
    this._ownedTextures = new Set(
      Object.values(this._uniforms).map((u) => u.value).filter((v) => v?.isTexture)
    );
    this._source = new TerrainSource(this._configuration, this.mode);
    this._stack = this._source.stack;
    this._stackGLSL = this._source.program;
    this._material = this._makeMaterial(this._configuration.source.octaves);
    this._material.uniforms = this._uniforms;
    this.object = new THREE.Group();
    this.object.name = "procedural-terrain";
    this._runtime = _world.createRuntime?.(this) ?? new FiniteTerrainRuntime(this.object, this._material);
    this._sampler = new TerrainHeightSampler(
      this._uniforms,
      () => ({
        octaves: this._configuration.source.octaves,
        infinite: this.mode === "infinite"
      }),
      this._stack
    );
    this._apply(this._configuration);
    this._source.install(this._uniforms, this._sampler);
  }
  get configuration() {
    return this._configuration;
  }
  addLayer(layer) {
    this._assertAlive();
    this._layers.add(layer);
    return () => this._layers.delete(layer);
  }
  sampleHeight3D(x, y, z) {
    this._assertAlive();
    if (this.mode !== "planet") throw new TypeError("sampleHeight3D requires a planet terrain");
    if (![x, y, z].every(Number.isFinite) || Math.hypot(x, y, z) < 1e-9)
      throw new TypeError("A nonzero finite direction is required");
    const length = Math.hypot(x, y, z);
    return this._world.sample(this, x / length, y / length, z / length);
  }
  setImagery(texture, { blend = 1 } = {}) {
    this._assertAlive();
    if (this.mode !== "finite") throw new TypeError("Imagery requires finite terrain");
    if (texture && !texture.isTexture) throw new TypeError("A THREE.Texture is required");
    if (!Number.isFinite(blend) || blend < 0 || blend > 1)
      throw new RangeError("blend must be 0..1");
    if (this._source.variant === "manual-empty-base" && texture)
      throw new TypeError("Flat manual terrain does not support imagery; use a heightmap source");
    const size = this.configuration.layout.chunkCount * this.configuration.layout.chunkSize;
    const u = this._uniforms;
    u.uImportImageryTex.value = texture;
    u.uImportImageryMode.value = texture ? 3 : 0;
    u.uImportImageryBlend.value = blend;
    u.uImportHeightRegion.value.set(-size / 2, -size / 2, size, size);
  }
  _installSurface(surface, u = this._uniforms) {
    u.uSurfDiffuse.value = surface.diffuse;
    u.uSurfProps.value = surface.props;
    u.uSurfaceArrayMode.value = surface.backend === "array" ? 1 : 0;
    u.uSurfaceRoleMap.value = surface.mapping ?? u.uSurfaceRoleMap.value;
    u.uSurfaceRoleTint.value = surface.tints ?? u.uSurfaceRoleTint.value;
    u.uSurfaceAssetSize.value = surface.sizes ? [...surface.sizes, ...new Array(Math.max(0, 64 - surface.sizes.length)).fill(2)] : u.uSurfaceAssetSize.value;
    u.uSurfaceGraphCode.value = surface.graph?.body ?? "";
    u.uSurfaceGraphParams.value = Array.from(
      { length: 128 },
      (_, i) => new THREE.Vector4(...surface.graph?.values[i] ?? [0, 0, 0, 0])
    );
    u.uSurfaceContributions.value = surface.budget?.contributions ?? 4;
    u.uSurfPresent.value = surface.present ?? u.uSurfPresent.value;
    u.uSurfRolePresent.value = surface.rolePresent ?? u.uSurfRolePresent.value;
    u.uSurfTile.value = surface.tile ?? u.uSurfTile.value;
    if (surface.paint?.layers) {
      const items = (slot) => {
        const layer = surface.paint.layers.find((l) => l.slot === slot);
        return layer ? resolveSurfaceReference(layer.materialInstanceId, surface.document) : null;
      };
      u.uSurfacePaintMap.value = Array.from({ length: 32 }, (_, slot) => {
        const refs = items(slot);
        return refs ? new THREE.Vector4(
          surface.slots[refs[0].assetId],
          refs[1] ? surface.slots[refs[1].assetId] : -1,
          refs[0].wetness ?? 0,
          refs[0].scale ?? 1
        ) : new THREE.Vector4(-1, -1, 0, 1);
      });
      u.uSurfacePaintTint.value = Array.from(
        { length: 32 },
        (_, slot) => new THREE.Vector3(...items(slot)?.[0].tint ?? [1, 1, 1])
      );
    }
    u.uSurfMode.value = 1;
    u.uSurfAmount.value = 1;
    u.uSurfReveal.value = 1;
  }
  async setSurface(surface, options = {}) {
    this._assertAlive();
    if (surface && (!surface.diffuse?.isTexture || !surface.props?.isTexture || surface.backend !== "array"))
      throw new TypeError("A valid surface array resource is required");
    this._surface = surface;
    try {
      await this.configure({}, options);
    } catch (error2) {
      if (this._surface === surface) this._surface = this._materialSurface;
      throw error2;
    }
  }
  _assertAlive() {
    if (this._disposed) throw error("TERRAIN_DISPOSED", "Terrain has been disposed");
  }
  _assertIdentity() {
    this.object.updateWorldMatrix(true, false);
    const e = this.object.matrixWorld.elements;
    if (e.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-8)) {
      throw error(
        "TERRAIN_TRANSFORM_UNSUPPORTED",
        "Terrain worlds require an identity world transform in this release"
      );
    }
  }
  _makeMaterial(octaves, source = this._source) {
    const variant = this._surface ? source.variant === "base" ? "surface" : source.variant === "hybrid-base" ? "hybrid-surface" : "manual-surface" : source.variant;
    const cloneValue = (value) => value?.isTexture ? value : Array.isArray(value) ? value.map(cloneValue) : value?.clone ? value.clone() : value;
    const uniforms = Object.fromEntries(
      Object.entries(this._uniforms).map(([name, u]) => [name, { value: cloneValue(u.value) }])
    );
    source.install(uniforms);
    if (this._surface) this._installSurface(this._surface, uniforms);
    else {
      uniforms.uSurfaceArrayMode.value = 0;
      uniforms.uSurfMode.value = 0;
    }
    const material = this._world.createMaterial?.({ ...this, _uniforms: uniforms }, octaves, source.program) ?? createTerrainMaterial(uniforms, octaves, source.program, { variant, worldMode: "studio" });
    material.toneMapped = false;
    return material;
  }
  _apply(c, source = this._source) {
    const p = this._params = configurationParameters(c);
    const size = p.chunkCount * p.chunkSize;
    const skirtDepth = Math.max(24, p.heightScale * 0.08);
    applyTerrainShapeUniforms(this._uniforms, p, size);
    applyTerrainShadingUniforms(this._uniforms, p, {
      size,
      skirtDepth,
      wallThickness: Math.max(10, size * 6e-3)
    });
    applyTerrainDetailUniforms(this._uniforms, c.material);
    applyTerrainVisualUniforms(this._uniforms, c.material);
    this._uniforms.uBakeOrigin.value.set(-size / 2, -size / 2);
    this._uniforms.uBakeSpan.value.set(size, size);
    const az = THREE.MathUtils.degToRad(p.sunAzimuth);
    const el = THREE.MathUtils.degToRad(p.sunElevation);
    this._uniforms.uSunDir.value.set(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az)
    );
    this._uniforms.uFogDensity.value = p.fogDensity * 1e-4;
    applyPlanetStyleToUniforms(this._uniforms, { ...c.style, palette: c.palette });
    this._uniforms.uInfiniteMode.value = this.mode === "infinite" ? 1 : 0;
    if (this._world.apply) {
      this._world.apply(this, c);
      return;
    }
    const b = this._runtime.board;
    b.syncCells({
      chunkCount: p.chunkCount,
      chunkSize: p.chunkSize,
      lodSegments: c.quality.lodSegments,
      // a Mini presentation subdivides its footprint into its own LOD grid
      ...this.mini?.boardLayout?.(),
      maxHeight: Math.max(
        p.heightScale * 1.35 + 2,
        source.maxHeight + (source.hasBase ? p.heightScale * 1.35 : 0)
      ),
      skirtDepth: skirtDepth - Math.min(0, source.minHeight),
      cells: [{ cx: 0, cz: 0 }],
      progressive: false
    });
    while (b._lodRebuildQueue.length) b.updateLOD(this._cameraPosition);
    b.setMorphEnabled(c.quality.morphEnabled);
    b.setLodDistanceScale(c.quality.lodDistanceScale);
    b.setMergeOptions({ enabled: c.quality.mergeEnabled });
    b.cullingEnabled = c.quality.cullingEnabled;
  }
  _cancelJobs(code, message) {
    for (const job of this._jobs) job.cancel(error(code, message));
  }
  // Cancels the public operation immediately. Driver compilation cannot be
  // interrupted; its candidate resources are retired once it actually settles.
  _operation(task, signal) {
    checkSignal(signal);
    let cancel, reason;
    const cancelled = new Promise((_, reject) => {
      cancel = (error2) => {
        reason = error2;
        reject(error2);
      };
    });
    const job = { cancel };
    const onAbort = () => cancel(error("TERRAIN_CANCELLED", "Terrain operation cancelled"));
    signal?.addEventListener("abort", onAbort, { once: true });
    this._jobs.add(job);
    const work = Promise.resolve().then(() => {
      if (reason) throw reason;
      this._assertAlive();
      checkSignal(signal);
      return task();
    });
    return Promise.race([work, cancelled]).finally(() => {
      signal?.removeEventListener("abort", onAbort);
      this._jobs.delete(job);
    });
  }
  _retireMaterial(material) {
    if (this._compilingMaterials.has(material)) this._retiredMaterials.add(material);
    else material.dispose();
  }
  async _compile(material, camera) {
    this._compilingMaterials.set(material, (this._compilingMaterials.get(material) ?? 0) + 1);
    const probe = this._world.createProbe?.(this, material);
    const geometry = probe?.geometry ?? buildChunkGeometry(2, 0, { morph: true });
    const scene = new THREE.Scene();
    scene.add(probe?.mesh ?? new THREE.Mesh(geometry, material));
    try {
      await this._renderer.compileAsync(scene, camera);
      const health = await validatePrograms({ renderer: this._renderer, materials: [material] });
      if (!health.ok) throw programHealthError(health);
    } finally {
      geometry.dispose();
      const count = this._compilingMaterials.get(material) - 1;
      if (count) this._compilingMaterials.set(material, count);
      else {
        this._compilingMaterials.delete(material);
        if (this._retiredMaterials.delete(material)) material.dispose();
      }
    }
  }
  async prepare(camera, { signal } = {}) {
    this._assertAlive();
    this._assertIdentity();
    if (!camera?.isCamera) throw new TypeError("A THREE.Camera is required");
    this._viewCamera = camera;
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(this._cameraPosition);
    checkSignal(signal);
    const revision = this._revision;
    await this._operation(async () => {
      await this._compile(this._material, camera);
      this._assertAlive();
      checkSignal(signal);
      if (revision !== this._revision)
        throw error("TERRAIN_SUPERSEDED", "Terrain preparation superseded");
      await this._world.prepare?.(this, camera, signal, () => {
        this._assertAlive();
        checkSignal(signal);
        if (revision !== this._revision)
          throw error("TERRAIN_SUPERSEDED", "Terrain preparation superseded");
      });
      for (const layer of this._layers) await layer.prepare?.(camera, { signal });
      this._assertAlive();
      checkSignal(signal);
      if (revision !== this._revision)
        throw error("TERRAIN_SUPERSEDED", "Terrain preparation superseded");
      this._prepared = true;
    }, signal);
  }
  async configure(patch, { signal } = {}) {
    this._assertAlive();
    checkSignal(signal);
    const next = normalizeConfiguration(patch, this._requestedConfiguration, this._world);
    this._cancelJobs("TERRAIN_SUPERSEDED", "Terrain configuration superseded");
    const revision = ++this._revision;
    this._requestedConfiguration = next;
    const wasPrepared = this._prepared;
    const sameLayout = JSON.stringify(next.layout) === JSON.stringify(this._configuration.layout);
    const reuseSource = next.source === this._configuration.source && sameLayout;
    const nextSource = reuseSource ? this._source : new TerrainSource(next, this.mode);
    const sourceChanged = !reuseSource || next.heightScale !== this._configuration.heightScale || next.terrainFormationSeaLevel !== this._configuration.terrainFormationSeaLevel || ["biomeScale", "moistScale", "moistBias", "tempBias"].some(
      (key) => next.material[key] !== this._configuration.material[key]
    );
    const changedProgram = nextSource.signature !== this._source.signature || this._materialSurface !== this._surface;
    const candidate = changedProgram ? this._makeMaterial(next.source.octaves, nextSource) : null;
    let published = false, started = false;
    try {
      await this._operation(async () => {
        started = true;
        try {
          if (candidate)
            await this._compile(candidate, this._viewCamera || new THREE.PerspectiveCamera());
          this._assertAlive();
          checkSignal(signal);
          if (revision !== this._revision)
            throw error("TERRAIN_SUPERSEDED", "Terrain configuration superseded");
          this._assertIdentity();
          this._apply(next, nextSource);
          const previousSource = this._source;
          this._source = nextSource;
          this._stack = nextSource.stack;
          this._stackGLSL = nextSource.program;
          nextSource.install(this._uniforms, this._sampler);
          if (this._surface) this._installSurface(this._surface);
          else {
            this._uniforms.uSurfMode.value = 0;
            this._uniforms.uSurfaceArrayMode.value = 0;
          }
          if (candidate) {
            const old = this._material;
            if (this._runtime.board) this._runtime.board.material = candidate;
            candidate.uniforms = this._uniforms;
            this._material = candidate;
            this._runtime.group.traverse((o) => {
              if (o.isMesh && o.material === old) o.material = candidate;
            });
            this._retireMaterial(old);
          }
          this._configuration = next;
          this._materialSurface = this._surface;
          published = true;
          if (previousSource !== nextSource) previousSource.dispose();
          const check = () => {
            this._assertAlive();
            checkSignal(signal);
            if (revision !== this._revision)
              throw error("TERRAIN_SUPERSEDED", "Terrain configuration superseded");
          };
          this._prepared = false;
          await this._world.sourceChanged?.(this, nextSource, { signal, check, sourceChanged });
          check();
          for (const layer of this._layers) {
            await layer.onTerrainChanged?.({
              signal,
              sourceChanged,
              programChanged: changedProgram
            });
            check();
          }
          this._prepared = wasPrepared || !!candidate;
        } finally {
          if (!published) {
            candidate?.dispose();
            if (!reuseSource) nextSource.dispose();
          }
        }
      }, signal);
    } catch (err) {
      if (!started) {
        candidate?.dispose();
        if (!reuseSource) nextSource.dispose();
      }
      if (revision === this._revision) this._requestedConfiguration = this._configuration;
      throw err;
    }
  }
  update(deltaSeconds, { camera } = {}) {
    this._assertAlive();
    this._assertIdentity();
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0)
      throw new RangeError("deltaSeconds must be nonnegative");
    if (!camera?.isCamera) throw new TypeError("A THREE.Camera is required");
    this._viewCamera = camera;
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(this._cameraPosition);
    let view = camera;
    if (camera.parent) {
      if (!this._worldCamera || this._worldCamera.type !== camera.type)
        this._worldCamera = camera.clone(false);
      view = this._worldCamera;
      view.projectionMatrix.copy(camera.projectionMatrix);
      view.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      camera.matrixWorld.decompose(view.position, view.quaternion, view.scale);
      view.updateMatrix();
      view.updateMatrixWorld(true);
    }
    const detail = this.configuration.material;
    if (!this._externalDetailCache && detail.terrainDetailQuality > 0 && typeof Worker === "function" && this._renderer.initTexture) {
      this._detailPageCache ?? (this._detailPageCache = new DetailPageCache({ renderer: this._renderer, uniforms: this._uniforms }));
      const seed = this._uniforms.uSeedOffset.value;
      this._detailPageCache.update({
        camera: view,
        mode: this.mode === "finite" ? "studio" : this.mode,
        generation: this._revision,
        scale: detail.terrainDetailScale * (0.55 + 0.7 * Math.min(1, detail.terrainDetailQuality / 3)),
        seedX: seed.x,
        seedY: seed.y,
        active: true,
        allowUpload: !this._compilingMaterials.size,
        dt: Math.min(deltaSeconds, 0.1)
      });
    } else if (!this._externalDetailCache && this._detailPageCache) {
      this._uniforms.uDetailGlobalBlend.value = 0;
    }
    this._uniforms.uTime.value += Math.min(deltaSeconds, 0.1);
    this._runtime.update(view);
    this._world.update?.(this, view);
    for (const layer of this._layers) layer.update?.(Math.min(deltaSeconds, 0.1), { camera: view });
    const viewport = this._renderer.getCurrentViewport(this._viewport);
    this._uniforms.uPixelWorldPerDist.value = camera.isPerspectiveCamera ? 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5) / (Math.max(camera.zoom, 1e-6) * Math.max(1, viewport.w)) : 0;
  }
  sampleHeight(x, z) {
    this._assertAlive();
    this._assertIdentity();
    if (!Number.isFinite(x) || !Number.isFinite(z))
      throw new TypeError("Coordinates must be finite");
    if (this.mode === "planet") throw new TypeError("Use sampleHeight3D for planet terrains");
    const half = this._configuration.layout.chunkCount * this._configuration.layout.chunkSize / 2;
    return this.mode !== "infinite" && (Math.abs(x) > half || Math.abs(z) > half) ? null : this._source.sample(x, z, (a, b) => this._sampler.heightAt(a, b));
  }
  serialize() {
    this._assertAlive();
    return {
      format: "procedural-terrains",
      schemaVersion: 1,
      kind: this.mode,
      extensions: [...this._layers].map((layer) => layer.serialize?.()).filter(Boolean),
      configuration: JSON.parse(JSON.stringify(this._configuration))
    };
  }
  getDiagnostics() {
    const b = this._runtime.board;
    if (!b)
      return {
        disposed: this._disposed,
        prepared: this._prepared,
        revision: this._revision,
        mode: this.mode,
        ...this._runtime.diagnostics()
      };
    return {
      disposed: this._disposed,
      prepared: this._prepared,
      revision: this._revision,
      chunks: b.activeChunkCount,
      visible: b.visibleChunkCount,
      culled: b.culledChunkCount,
      lodCounts: [...b.lodCounts],
      mergedGroups: b.mergedGroupCount,
      savedDrawCalls: b.savedDrawCalls
    };
  }
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    ++this._revision;
    this._cancelJobs("TERRAIN_DISPOSED", "Terrain has been disposed");
    for (const layer of [...this._layers]) layer.dispose();
    this._layers.clear();
    this._world.dispose?.(this);
    this._runtime.dispose();
    this._source.dispose();
    this._detailPageCache?.dispose();
    this._renderer.domElement?.removeEventListener?.("webglcontextrestored", this._onContextRestored);
    this.object.removeFromParent();
    this._retireMaterial(this._material);
    for (const texture of this._ownedTextures) texture.dispose();
    this._ownedTextures.clear();
    this._viewCamera = null;
    this._worldCamera = null;
  }
}
async function createTerrain(options) {
  return new FiniteTerrain(options);
}
export {
  FiniteTerrain as F,
  stepTemporalLod as a,
  buildChunkGeometry as b,
  createTerrain as c,
  createCullingContext as d,
  cullChunks as e,
  publishMorphUniforms as p,
  setChunkBounds as s
};
//# sourceMappingURL=FiniteTerrain-DPFIbN3I.js.map
