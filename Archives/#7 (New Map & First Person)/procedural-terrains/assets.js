import { c as createSurfaceDocument, a as compileSurfaceGraph, b as collectSurfaceAssets, s as surfaceResourceBudget, r as resolveSurfaceReference } from "./SurfaceGraph-UCgfk1X2.js";
import * as THREE from "three";
import { unzlibSync } from "fflate";
import { S as SURFACE_TEXTURE_ROLES, a as SURFACE_TEXTURE_ROWS } from "./SurfaceTextureRoles-tRGhAZXG.js";
class TerrainResources {
  constructor({
    renderer,
    resolveAsset,
    fetch: fetcher = globalThis.fetch?.bind(globalThis)
  } = {}) {
    this.renderer = renderer;
    this.resolveAsset = resolveAsset;
    this.fetch = fetcher;
    this._leases = /* @__PURE__ */ new Map();
    this._disposed = false;
  }
  async read(id, { signal } = {}) {
    if (this._disposed) throw new Error("TerrainResources disposed");
    signal?.throwIfAborted();
    if (!this.resolveAsset) throw new Error("Provide resolveAsset to load external assets");
    const result = await this.resolveAsset(id, { signal });
    signal?.throwIfAborted();
    return result;
  }
  acquire(key, create, destroy = (value) => value.dispose()) {
    if (this._disposed) throw new Error("TerrainResources disposed");
    let entry = this._leases.get(key);
    if (!entry) {
      entry = { value: create(), refs: 0, destroy };
      this._leases.set(key, entry);
    }
    entry.refs++;
    let released = false;
    return {
      value: entry.value,
      release: () => {
        if (released) return;
        released = true;
        if (--entry.refs === 0) {
          this._leases.delete(key);
          entry.destroy(entry.value);
        }
      }
    };
  }
  dispose() {
    if (this._disposed) return;
    if (this._leases.size)
      throw new Error("Release active terrain resource leases before disposing resources");
    this._disposed = true;
  }
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function buildBrush(width, height, radius) {
  const offsets = [];
  const weights = [];
  let weightSum = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const sqDist = dx * dx + dy * dy;
      if (sqDist >= radius * radius) continue;
      const w = 1 - Math.sqrt(sqDist) / radius;
      offsets.push([dx, dy]);
      weights.push(w);
      weightSum += w;
    }
  }
  for (let i = 0; i < weights.length; i++) weights[i] /= weightSum || 1;
  return { offsets, weights, width, height };
}
function heightAndGradient(map, width, height, posX, posY) {
  const cx = Math.floor(posX);
  const cy = Math.floor(posY);
  const x = posX - cx;
  const y = posY - cy;
  const nw = cy * width + cx;
  const heightNW = map[nw];
  const heightNE = map[nw + 1];
  const heightSW = map[nw + width];
  const heightSE = map[nw + width + 1];
  const gradientX = (heightNE - heightNW) * (1 - y) + (heightSE - heightSW) * y;
  const gradientY = (heightSW - heightNW) * (1 - x) + (heightSE - heightNE) * x;
  const value = heightNW * (1 - x) * (1 - y) + heightNE * x * (1 - y) + heightSW * (1 - x) * y + heightSE * x * y;
  return { value, gradientX, gradientY };
}
function erode({ width, height, heightmap, params, onProgress }) {
  const p = { ...DEFAULT_SIM_PARAMS, ...params };
  const N = width * height;
  const base = heightmap;
  const map = Float32Array.from(base);
  const flow = new Float32Array(N);
  const erosionMask = new Float32Array(N);
  const depositionMask = new Float32Array(N);
  const rand = mulberry32(p.seed | 0 || 1);
  const brush = buildBrush(width, height, Math.max(1, Math.round(p.erosionRadius)));
  const droplets = Math.max(0, Math.round(p.droplets));
  const reportEvery = Math.max(1, Math.floor(droplets / 50));
  for (let iter = 0; iter < droplets; iter++) {
    let posX = rand() * (width - 1);
    let posY = rand() * (height - 1);
    let dirX = 0, dirY = 0;
    let speed = p.initialSpeed;
    let water = p.initialWater;
    let sediment = 0;
    for (let life = 0; life < p.maxLifetime; life++) {
      const nodeX = Math.floor(posX);
      const nodeY = Math.floor(posY);
      const cellIdx = nodeY * width + nodeX;
      const offX = posX - nodeX;
      const offY = posY - nodeY;
      const hg = heightAndGradient(map, width, height, posX, posY);
      dirX = dirX * p.inertia - hg.gradientX * (1 - p.inertia);
      dirY = dirY * p.inertia - hg.gradientY * (1 - p.inertia);
      const len = Math.hypot(dirX, dirY);
      if (len !== 0) {
        dirX /= len;
        dirY /= len;
      }
      posX += dirX;
      posY += dirY;
      flow[cellIdx] += water;
      if (dirX === 0 && dirY === 0 || posX < 0 || posX >= width - 1 || posY < 0 || posY >= height - 1) break;
      const newHeight = heightAndGradient(map, width, height, posX, posY).value;
      const deltaHeight = newHeight - hg.value;
      const capacity = Math.max(-deltaHeight, p.minSlope) * speed * water * p.sedimentCapacity;
      if (sediment > capacity || deltaHeight > 0) {
        const deposit = deltaHeight > 0 ? Math.min(deltaHeight, sediment) : (sediment - capacity) * p.depositionRate;
        sediment -= deposit;
        map[cellIdx] += deposit * (1 - offX) * (1 - offY);
        map[cellIdx + 1] += deposit * offX * (1 - offY);
        map[cellIdx + width] += deposit * (1 - offX) * offY;
        map[cellIdx + width + 1] += deposit * offX * offY;
        depositionMask[cellIdx] += deposit;
      } else {
        const erodeAmt = Math.min((capacity - sediment) * p.erosionRate, -deltaHeight);
        for (let b = 0; b < brush.offsets.length; b++) {
          const [bx, by] = brush.offsets[b];
          const ex = nodeX + bx, ey = nodeY + by;
          if (ex < 0 || ex >= width || ey < 0 || ey >= height) continue;
          const ei = ey * width + ex;
          const w = erodeAmt * brush.weights[b];
          const removed = map[ei] < w ? map[ei] : w;
          map[ei] -= removed;
          sediment += removed;
          erosionMask[ei] += removed;
        }
      }
      speed = Math.sqrt(Math.max(0, speed * speed + -deltaHeight * p.gravity));
      water *= 1 - p.evaporation;
    }
    if (onProgress && iter % reportEvery === 0) {
      onProgress(droplets ? iter / droplets : 1, "hydraulic");
    }
  }
  const thermalIters = Math.max(0, Math.round(p.thermalIterations));
  if (thermalIters > 0 && p.thermalStrength > 0) {
    const delta = new Float32Array(N);
    for (let it = 0; it < thermalIters; it++) {
      delta.fill(0);
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * width + x;
          const h = map[i];
          let maxDiff = 0, target = -1;
          const nb = [i - 1, i + 1, i - width, i + width];
          for (let k = 0; k < 4; k++) {
            const diff = h - map[nb[k]];
            if (diff > maxDiff) {
              maxDiff = diff;
              target = nb[k];
            }
          }
          if (target >= 0 && maxDiff > p.talus) {
            const move = (maxDiff - p.talus) * 0.5 * p.thermalStrength;
            delta[i] -= move;
            delta[target] += move;
          }
        }
      }
      for (let i = 0; i < N; i++) map[i] += delta[i];
      if (onProgress && it % Math.max(1, thermalIters / 25 | 0) === 0) {
        onProgress(it / thermalIters, "thermal");
      }
    }
  }
  const result = finalizeErosion({ width, height, base, map, flow, erosionMask, depositionMask, params: p });
  if (onProgress) onProgress(1, "done");
  return result;
}
function finalizeErosion({ width, height, base, map, flow, erosionMask, depositionMask, params }) {
  const p = { ...DEFAULT_SIM_PARAMS, ...params };
  const N = width * height;
  if (p.smoothing > 0) {
    const src = Float32Array.from(map);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const avg = (src[i] + src[i - 1] + src[i + 1] + src[i - width] + src[i + width]) / 5;
        map[i] = src[i] + (avg - src[i]) * p.smoothing;
      }
    }
  }
  const strength = Math.max(0, Math.min(1, p.strength));
  const eroded = new Float32Array(N);
  const sedimentMap = new Float32Array(N);
  const slopeMap = new Float32Array(N);
  let flowMax = 1e-6, eroMax = 1e-6, depMax = 1e-6, slopeMax = 1e-6;
  for (let i = 0; i < N; i++) {
    eroded[i] = base[i] + (map[i] - base[i]) * strength;
    sedimentMap[i] = depositionMask[i];
    if (flow[i] > flowMax) flowMax = flow[i];
    if (erosionMask[i] > eroMax) eroMax = erosionMask[i];
    if (depositionMask[i] > depMax) depMax = depositionMask[i];
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const xl = x > 0 ? eroded[i - 1] : eroded[i];
      const xr = x < width - 1 ? eroded[i + 1] : eroded[i];
      const yl = y > 0 ? eroded[i - width] : eroded[i];
      const yr = y < height - 1 ? eroded[i + width] : eroded[i];
      const s = Math.hypot(xr - xl, yr - yl);
      slopeMap[i] = s;
      if (s > slopeMax) slopeMax = s;
    }
  }
  for (let i = 0; i < N; i++) {
    flow[i] /= flowMax;
    erosionMask[i] /= eroMax;
    depositionMask[i] /= depMax;
    slopeMap[i] /= slopeMax;
  }
  let sedMax = 1e-6;
  for (let i = 0; i < N; i++) if (sedimentMap[i] > sedMax) sedMax = sedimentMap[i];
  for (let i = 0; i < N; i++) sedimentMap[i] /= sedMax;
  return { eroded, flow, erosionMask, depositionMask, sedimentMap, slopeMap };
}
const DEFAULT_SIM_PARAMS = {
  seed: 1,
  strength: 1,
  droplets: 6e4,
  maxLifetime: 30,
  inertia: 0.05,
  sedimentCapacity: 4,
  minSlope: 0.01,
  depositionRate: 0.3,
  erosionRate: 0.3,
  erosionRadius: 3,
  evaporation: 0.02,
  gravity: 4,
  initialSpeed: 1,
  initialWater: 1,
  thermalIterations: 30,
  thermalStrength: 0.4,
  talus: 0.6,
  smoothing: 0.1
};
class TerrainCompute {
  constructor({ workerFactory } = {}) {
    this.workerFactory = workerFactory;
    this.jobs = /* @__PURE__ */ new Set();
    this.disposed = false;
  }
  erode(input, { signal, onProgress } = {}) {
    if (this.disposed) return Promise.reject(new Error("TerrainCompute disposed"));
    signal?.throwIfAborted();
    if (!this.workerFactory && typeof Worker === "undefined") {
      return Promise.resolve().then(() => {
        signal?.throwIfAborted();
        if (this.disposed) throw new Error("TerrainCompute disposed");
        const out = erode({ ...input, heightmap: input.heightmap.slice(), onProgress });
        const delta = out.eroded.map((v, i) => v - input.heightmap[i]);
        const { eroded, ...fields } = out;
        return { type: "result", id: 1, delta, ...fields };
      });
    }
    const worker = this.workerFactory?.("erosion") || new Worker(new URL(
      /* @vite-ignore */
      "" + new URL("assets/erosion.worker-BjbbybpK.js", import.meta.url).href,
      import.meta.url
    ), {
      type: "module"
    });
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (reason, value) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", abort);
        worker.terminate();
        this.jobs.delete(abort);
        reason ? reject(reason) : resolve(value);
      };
      const abort = () => finish(signal?.reason || new Error("Terrain compute cancelled"));
      this.jobs.add(abort);
      signal?.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }) => {
        if (data.type === "progress") {
          try {
            onProgress?.(data.progress, data.phase);
          } catch (error) {
            finish(error);
          }
        } else if (data.type === "error") finish(new Error(data.message));
        else if (data.type === "result") finish(null, data);
      };
      worker.onerror = (e) => finish(new Error(e.message || "Terrain compute worker failed"));
      worker.onmessageerror = () => finish(new Error("Terrain compute message could not be decoded"));
      const heightmap = input.heightmap.slice();
      try {
        worker.postMessage({ ...input, heightmap, type: "erode", id: 1 }, [heightmap.buffer]);
      } catch (error) {
        finish(error);
      }
    });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const abort of [...this.jobs]) abort();
  }
}
async function imagePixels(url, size) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Texture HTTP ${response.status}: ${url}`);
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  try {
    const canvas = new OffscreenCanvas(size, size), ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  } finally {
    bitmap.close();
  }
}
async function prepareSurfaceMaps(maps, size, { normalConvention = "GL" } = {}) {
  if (!maps.albedo) throw new Error("Albedo map required");
  const loaded = {};
  for (const [key, url] of Object.entries(maps)) {
    if (url) loaded[key] = await imagePixels(url, size);
  }
  let color = new Uint8Array(size * size * 4), props = new Uint8Array(color.length);
  for (let i = 0; i < color.length; i += 4) {
    color.set(loaded.albedo.subarray(i, i + 3), i);
    color[i + 3] = loaded.height?.[i] ?? 128;
    props[i] = loaded.normal?.[i] ?? 128;
    props[i + 1] = loaded.normal ? normalConvention === "DX" ? 255 - loaded.normal[i + 1] : loaded.normal[i + 1] : 128;
    props[i + 2] = loaded.roughness?.[i] ?? 230;
    props[i + 3] = loaded.ao?.[i] ?? 255;
  }
  const levels = [];
  const linear = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const srgb = (v) => Math.round(255 * (v <= 31308e-7 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  for (let n = size; n >= 1; n /= 2) {
    levels.push({ size: n, color, props });
    if (n === 1) break;
    const next = n / 2, c = new Uint8Array(next * next * 4), p = new Uint8Array(c.length);
    for (let y = 0; y < next; y++) for (let x = 0; x < next; x++) {
      const out = (y * next + x) * 4, indices = [(y * 2 * n + x * 2) * 4, (y * 2 * n + x * 2 + 1) * 4, ((y * 2 + 1) * n + x * 2) * 4, ((y * 2 + 1) * n + x * 2 + 1) * 4];
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < 3; k++) c[out + k] = srgb(indices.reduce((s, i) => s + linear(color[i + k]), 0) / 4);
      c[out + 3] = Math.round(indices.reduce((s, i) => s + color[i + 3], 0) / 4);
      for (const i of indices) {
        const a = props[i] / 127.5 - 1, b = props[i + 1] / 127.5 - 1;
        nx += a;
        ny += b;
        nz += Math.sqrt(Math.max(0, 1 - a * a - b * b));
      }
      const length = Math.hypot(nx, ny, nz) || 1;
      p[out] = Math.round((nx / length + 1) * 127.5);
      p[out + 1] = Math.round((ny / length + 1) * 127.5);
      for (let k = 2; k < 4; k++) p[out + k] = Math.round(indices.reduce((s, i) => s + props[i + k], 0) / 4);
    }
    color = c;
    props = p;
  }
  return levels;
}
const SURFACE_PACK_URL = "/textures/terrain/pbr/";
let catalogPromise;
const preparedChains = /* @__PURE__ */ new Map();
const MAX_PREPARED_CHAINS = 8;
function cachedChain(key, prepare, cache = preparedChains) {
  if (cache !== preparedChains) {
    if (cache.has(key)) return Promise.resolve(cache.get(key));
    return Promise.resolve().then(prepare).then((chain2) => {
      cache.set(key, chain2);
      while (cache.size > MAX_PREPARED_CHAINS) cache.delete(cache.keys().next().value);
      return chain2;
    });
  }
  if (cache.has(key)) {
    const chain2 = cache.get(key);
    cache.delete(key);
    cache.set(key, chain2);
    return chain2;
  }
  const chain = Promise.resolve().then(prepare).catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, chain);
  while (cache.size > MAX_PREPARED_CHAINS) cache.delete(cache.keys().next().value);
  return chain;
}
function loadSurfaceCatalog(provider, signal) {
  if (provider?.loadCatalog) return provider.loadCatalog({ signal });
  return catalogPromise || (catalogPromise = fetch(`${SURFACE_PACK_URL}catalog.json`).then((r) => {
    if (!r.ok) throw new Error(`Material pack unavailable (${r.status})`);
    return r.json();
  }).catch((e) => {
    catalogPromise = null;
    throw e;
  }));
}
function decodeSurfaceMipChain(bytes, resolution) {
  const raw = unzlibSync(bytes), levels = [];
  let offset = 0;
  for (let size = resolution; size >= 1; size /= 2) {
    const count = size * size * 4;
    levels.push({ size, color: raw.subarray(offset, offset + count), props: raw.subarray(offset + count, offset + count * 2) });
    offset += count * 2;
  }
  if (offset !== raw.length) throw new Error("Invalid PBR mip chain");
  return levels;
}
function createMipArray(chains, key, colorSpace = THREE.NoColorSpace) {
  const mipmaps = chains[0].map((level, index) => {
    const data = new Uint8Array(level.size ** 2 * 4 * chains.length);
    chains.forEach((chain, layer) => data.set(chain[index][key], layer * level.size ** 2 * 4));
    return { width: level.size, height: level.size, data };
  });
  const texture = new THREE.CompressedArrayTexture(mipmaps, mipmaps[0].width, mipmaps[0].height, chains.length, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = colorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
async function buildSurfaceResources({ document: input, signal, references, extraReferences = [], graph, paint, provider } = {}) {
  const document = createSurfaceDocument({ ...input, ...paint ? { layers: paint.layers } : {} }), catalog = await loadSurfaceCatalog(provider, signal);
  extraReferences = [...extraReferences, ...(paint?.layers || []).map((l) => l.materialInstanceId)];
  const graphPlan = compileSurfaceGraph(graph, document);
  if (graphPlan) extraReferences = [...extraReferences, ...graphPlan.assets];
  const ids = collectSurfaceAssets(document, [...references || Object.values(document.roles), ...extraReferences]);
  const budget = surfaceResourceBudget(ids.length, document.settings.profile, paint?.layers?.length ? 36 * 1024 ** 2 : 0);
  const chains = [];
  for (const id of ids) {
    signal?.throwIfAborted();
    const asset = catalog.assets.find((a) => a.id === id);
    if (id.startsWith("legacy:")) {
      const name = id.slice(7), base = `${provider?.legacyBaseUrl ?? "/textures/terrain"}/${name}/base/${name}`;
      chains.push(await cachedChain(`${id}:${budget.resolution}`, () => prepareSurfaceMaps({ albedo: base + "_diffuse.jpg", normal: base + "_normal_dx.jpg", roughness: base + "_roughness.jpg", ao: base + "_ao.jpg" }, budget.resolution, { normalConvention: "DX" }), provider?.cache));
      continue;
    }
    if (id.startsWith("user:")) {
      const local = document.assets[id];
      if (!local) throw new Error(`Missing local material ${id}`);
      const contentKey = JSON.stringify([budget.resolution, local.normalConvention, Object.entries(local.maps).map(([slot, ref]) => [slot, ref.hash]).sort()]);
      chains.push(await cachedChain(`user:${contentKey}`, async () => {
        if (!provider?.loadUserAsset) throw new Error("Provide loadUserAsset for local surface maps");
        const urls = {};
        try {
          for (const [slot, ref] of Object.entries(local.maps)) {
            const blob = await provider.loadUserAsset(ref.hash, { signal });
            if (!blob) throw new Error(`Missing local map ${local.name}: ${slot}`);
            urls[slot] = URL.createObjectURL(blob);
          }
          return await prepareSurfaceMaps(urls, budget.resolution, { normalConvention: local.normalConvention });
        } finally {
          Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
        }
      }, provider?.cache));
      continue;
    }
    if (!asset) throw new Error(`Material files unavailable: ${id}`);
    const file = asset.resolutions[budget.resolution];
    chains.push(await cachedChain(`${file.sha256}:${budget.resolution}`, async () => {
      const response = await (provider?.fetch ?? fetch)(provider?.resolveUrl ? provider.resolveUrl(file.path) : `${SURFACE_PACK_URL}${file.path}`, { signal });
      if (!response.ok) throw new Error(`${asset.name}: HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
      if (digest !== file.sha256) throw new Error(`${asset.name}: pack hash mismatch`);
      return decodeSurfaceMipChain(bytes, budget.resolution);
    }, provider?.cache));
  }
  signal?.throwIfAborted();
  const diffuse = createMipArray(chains, "color", THREE.SRGBColorSpace);
  let props;
  try {
    props = createMipArray(chains, "props");
  } catch (e) {
    diffuse.dispose();
    throw e;
  }
  const slots = Object.fromEntries(ids.map((id, i) => [id, i]));
  const roleData = SURFACE_TEXTURE_ROLES.map((role) => resolveSurfaceReference(document.roles[role.id], document));
  const mapping = roleData.map((items) => new THREE.Vector4(slots[items[0].assetId], items[1] ? slots[items[1].assetId] : -1, items[0].wetness || 0, items[0].scale || 1));
  const tints = roleData.map((items) => new THREE.Vector3(...items[0].tint));
  const sizes = ids.map((id) => catalog.assets.find((a) => a.id === id)?.physicalSize?.[0] || 2);
  return {
    backend: "array",
    document,
    paint,
    graph: compileSurfaceGraph(graph, document, slots),
    diffuse,
    props,
    slots,
    ids,
    mapping,
    tints,
    sizes,
    budget,
    present: new Array(SURFACE_TEXTURE_ROWS).fill(1),
    rolePresent: SURFACE_TEXTURE_ROLES.map(() => 1),
    tile: SURFACE_TEXTURE_ROLES.map(() => 12),
    anyPresent: true,
    bakedAt: Date.now(),
    coverage: { diffuseReady: ids.length, total: ids.length, missingDiffuse: 0, missingOptional: ids.filter((id) => catalog.assets.find((a) => a.id === id)?.missingOptional?.length).length },
    layers: ids.map((id) => ({ id, hasDiffuse: true }))
  };
}
class TerrainSurfaceProvider {
  constructor({
    baseUrl,
    legacyBaseUrl,
    loadUserAsset,
    fetch: fetcher = globalThis.fetch?.bind(globalThis)
  } = {}) {
    if (!baseUrl) throw new Error("An explicit material pack baseUrl is required");
    this.baseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    this.legacyBaseUrl = legacyBaseUrl;
    this.loadUserAsset = loadUserAsset;
    this.fetch = fetcher;
    this.cache = /* @__PURE__ */ new Map();
    this._catalog = null;
  }
  resolveUrl(path) {
    return new URL(path, this.baseUrl).href;
  }
  async loadCatalog({ signal } = {}) {
    if (this._catalog) return this._catalog;
    const r = await this.fetch(this.resolveUrl("catalog.json"), { signal });
    if (!r.ok) throw new Error(`Surface catalog HTTP ${r.status}`);
    this._catalog = await r.json();
    return this._catalog;
  }
  dispose() {
    this.cache.clear();
    this._catalog = null;
  }
}
async function createSurfaceResources(options) {
  if (!options?.provider) throw new Error("An explicit surface provider is required");
  if (JSON.stringify(options.document ?? {}).includes("legacy:") && !options.provider.legacyBaseUrl)
    throw new Error("Explicit legacyBaseUrl required for legacy maps");
  const surface = await buildSurfaceResources(options);
  let disposed = false;
  surface.dispose = () => {
    if (disposed) return;
    disposed = true;
    surface.diffuse.dispose();
    surface.props.dispose();
  };
  return surface;
}
const configureTexture = (texture, srgb) => {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
};
function materializePreparedSurface(prepared) {
  const { textures, ...metadata } = prepared;
  let diffuse;
  let props;
  if (textures.kind === "array") {
    const makeArray = (mipmaps, srgb) => {
      const first = mipmaps[0];
      const texture = new THREE.CompressedArrayTexture(
        mipmaps,
        first.width,
        first.height,
        textures.depth,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      );
      texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      return texture;
    };
    diffuse = makeArray(textures.color, true);
    props = makeArray(textures.properties, false);
    metadata.mapping = metadata.mapping.map((value) => new THREE.Vector4(...value));
    metadata.tints = metadata.tints.map((value) => new THREE.Vector3(...value));
  } else {
    diffuse = configureTexture(new THREE.Texture(textures.color), true);
    props = configureTexture(new THREE.Texture(textures.properties), false);
  }
  return { ...metadata, diffuse, props };
}
class TerrainSurfaceWorker {
  constructor({ workerFactory } = {}) {
    this.workerFactory = workerFactory;
    this.jobs = /* @__PURE__ */ new Set();
    this.disposed = false;
  }
  prepare(options, { signal } = {}) {
    if (this.disposed) return Promise.reject(new Error("TerrainSurfaceWorker disposed"));
    signal?.throwIfAborted();
    const worker = this.workerFactory?.() ?? new Worker(new URL(
      /* @vite-ignore */
      "" + new URL("assets/SurfacePreparation.worker-C2_w0rsp.js", import.meta.url).href,
      import.meta.url
    ), { type: "module" });
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", abort);
        this.jobs.delete(abort);
        worker.terminate();
        error ? reject(error) : resolve(result);
      };
      const abort = () => finish(signal?.reason ?? new Error("Surface preparation cancelled"));
      this.jobs.add(abort);
      signal?.addEventListener("abort", abort, { once: true });
      worker.onerror = (e) => finish(new Error(e.message || "Surface worker failed"));
      worker.onmessageerror = () => finish(new Error("Surface worker message could not be decoded"));
      worker.onmessage = ({ data }) => {
        if (settled) return;
        if (data.error) {
          finish(Object.assign(new Error(data.error.message), { code: data.error.code }));
          return;
        }
        try {
          const surface = materializePreparedSurface(data.result);
          let disposed = false;
          surface.dispose = () => {
            if (disposed) return;
            disposed = true;
            surface.diffuse.dispose();
            surface.props.dispose();
          };
          finish(null, surface);
        } catch (error) {
          finish(error);
        }
      };
      try {
        worker.postMessage({ options });
      } catch (error) {
        finish(error);
      }
    });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const cancel of [...this.jobs]) cancel();
  }
}
export {
  TerrainCompute,
  TerrainResources,
  TerrainSurfaceProvider,
  TerrainSurfaceWorker,
  createSurfaceDocument,
  createSurfaceResources
};
//# sourceMappingURL=assets.js.map
