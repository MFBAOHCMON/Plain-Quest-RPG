import * as THREE from "three";
import { c as createTerrain } from "./FiniteTerrain-DPFIbN3I.js";
const TILE = 256;
const ENDPOINT = "https://elevation-tiles-prod.s3.dualstack.us-east-1.amazonaws.com/terrarium";
const SEA_FILL = "rgb(128,0,0)";
function wrapTileX(x, z) {
  const max = Math.pow(2, z);
  return (x % max + max) % max;
}
const IMAGERY_STYLES = {
  satellite: {
    id: "satellite",
    label: "Satellite",
    shortLabel: "Satellite",
    attribution: "Imagery: Esri World Imagery — Esri, Maxar, Earthstar Geographics & others",
    missingFill: "#243028",
    tileUrl(z, x, y) {
      const wx = wrapTileX(x, z);
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wx}`;
    }
  },
  opentopo: {
    id: "opentopo",
    label: "Topo Map",
    shortLabel: "OpenTopoMap",
    attribution: "Map: © OpenTopoMap (CC-BY-SA) — © OpenStreetMap contributors, SRTM",
    missingFill: "#d8d8d8",
    tileUrl(z, x, y) {
      const wx = wrapTileX(x, z);
      const hosts = [
        "https://a.tile.opentopomap.org",
        "https://b.tile.opentopomap.org",
        "https://c.tile.opentopomap.org"
      ];
      return `${hosts[(wx + y) % hosts.length]}/${z}/${wx}/${y}.png`;
    }
  }
};
const DEFAULT_IMAGERY_STYLE = "satellite";
IMAGERY_STYLES.satellite.attribution;
function resolveImageryStyle(id) {
  return IMAGERY_STYLES[id] || IMAGERY_STYLES[DEFAULT_IMAGERY_STYLE];
}
function lonToTileX(lon, z) {
  return (lon + 180) / 360 * Math.pow(2, z);
}
function latToTileY(lat, z) {
  const r = lat * Math.PI / 180;
  return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * Math.pow(2, z);
}
function createCanvas(width, height) {
  const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(width, height) : document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
async function loadTile(url, signal, fetcher = globalThis.fetch) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (typeof createImageBitmap === "function") {
    try {
      const response = await fetcher(url, { signal, mode: "cors" });
      if (!response.ok) return null;
      return await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw error;
      return null;
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    const finish = (value) => {
      signal?.removeEventListener("abort", abort);
      img.onload = img.onerror = null;
      resolve(value);
    };
    const abort = () => {
      img.src = "";
      finish(null);
    };
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    signal?.addEventListener("abort", abort, { once: true });
    img.src = url;
  });
}
function elevationTileUrl(z, x, y) {
  return `${ENDPOINT}/${z}/${wrapTileX(x, z)}/${y}.png`;
}
async function fetchBboxStitched(bbox, z, tileUrl, missingFill, { onProgress, signal, fetch: fetcher } = {}) {
  const fx0 = lonToTileX(bbox.minLon, z);
  const fx1 = lonToTileX(bbox.maxLon, z);
  const fy0 = latToTileY(bbox.maxLat, z);
  const fy1 = latToTileY(bbox.minLat, z);
  const tx0 = Math.floor(fx0), tx1 = Math.floor(fx1);
  const ty0 = Math.floor(fy0), ty1 = Math.floor(fy1);
  const nx = tx1 - tx0 + 1, ny = ty1 - ty0 + 1;
  const stitch = createCanvas(nx * TILE, ny * TILE);
  const sctx = stitch.getContext("2d", { willReadFrequently: true });
  const total = nx * ny;
  let done = 0, ok = 0;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const img = await loadTile(tileUrl(z, tx, ty), signal, fetcher);
      const dx = (tx - tx0) * TILE, dy = (ty - ty0) * TILE;
      if (img) {
        try {
          if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
          sctx.drawImage(img, dx, dy);
          ok++;
        } finally {
          img.close?.();
        }
      } else {
        sctx.fillStyle = missingFill;
        sctx.fillRect(dx, dy, TILE, TILE);
      }
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      done++;
      onProgress?.(done / total);
    }
  }
  const cropX = Math.max(0, Math.round((fx0 - tx0) * TILE));
  const cropY = Math.max(0, Math.round((fy0 - ty0) * TILE));
  const cropW = Math.min(stitch.width - cropX, Math.max(1, Math.round((fx1 - fx0) * TILE)));
  const cropH = Math.min(stitch.height - cropY, Math.max(1, Math.round((fy1 - fy0) * TILE)));
  const imageData = sctx.getImageData(cropX, cropY, cropW, cropH);
  return { imageData, width: imageData.width, height: imageData.height, ok };
}
async function fetchBboxElevation(bbox, z, { onProgress, signal, tileUrl = elevationTileUrl, fetch: fetcher } = {}) {
  const { imageData, width: W, height: H, ok } = await fetchBboxStitched(
    bbox,
    z,
    tileUrl,
    SEA_FILL,
    { onProgress, signal, fetch: fetcher }
  );
  if (ok === 0) {
    throw new Error("No elevation tiles could be loaded (network or CORS blocked).");
  }
  const data = imageData.data;
  const elev = new Float32Array(W * H);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    elev[p] = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
  }
  return { elev, width: W, height: H };
}
async function fetchBboxImagery(bbox, z, { style, onProgress, signal, tileUrl, fetch: fetcher } = {}) {
  const styleDef = resolveImageryStyle(style);
  const { imageData, width: W, height: H, ok } = await fetchBboxStitched(
    bbox,
    z,
    tileUrl ?? styleDef.tileUrl.bind(styleDef),
    styleDef.missingFill,
    { onProgress, signal, fetch: fetcher }
  );
  if (ok === 0) {
    throw new Error(`No ${styleDef.shortLabel} tiles could be loaded (network or CORS blocked).`);
  }
  return {
    rgba: new Uint8ClampedArray(imageData.data),
    width: W,
    height: H,
    style: styleDef.id
  };
}
function validateRequest({ bbox, zoom }) {
  if (!bbox || ![bbox.west, bbox.east, bbox.south, bbox.north].every(Number.isFinite) || bbox.west >= bbox.east || bbox.south >= bbox.north || bbox.west < -180 || bbox.east > 180 || bbox.south < -85 || bbox.north > 85)
    throw new TypeError("An ordered non-antimeridian bbox within Web Mercator limits is required");
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 18) throw new RangeError("zoom must be 0..18");
  const n = 2 ** zoom, merc = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  const nx = Math.floor((bbox.east + 180) / 360 * n) - Math.floor((bbox.west + 180) / 360 * n) + 1;
  const ny = Math.floor(merc(bbox.south)) - Math.floor(merc(bbox.north)) + 1;
  if (nx > 6 || ny > 6)
    throw new RangeError("Request exceeds the 6×6 tile budget; reduce zoom or bbox");
}
class TerrariumProvider {
  constructor({
    elevationTileUrl: elevationTileUrl2,
    imageryTileUrl,
    attribution,
    fetch: fetcher = globalThis.fetch?.bind(globalThis)
  } = {}) {
    if (typeof elevationTileUrl2 !== "function")
      throw new TypeError("elevationTileUrl(z,x,y) is required");
    this.elevationTileUrl = elevationTileUrl2;
    this.imageryTileUrl = imageryTileUrl;
    this.attribution = attribution ?? "";
    this.fetch = fetcher;
  }
  async loadHeightmap(request, { signal, onProgress } = {}) {
    validateRequest(request);
    const r = await fetchBboxElevation(
      {
        minLon: request.bbox.west,
        maxLon: request.bbox.east,
        minLat: request.bbox.south,
        maxLat: request.bbox.north
      },
      request.zoom,
      { signal, onProgress, tileUrl: this.elevationTileUrl, fetch: this.fetch }
    );
    return { data: r.elev, width: r.width, height: r.height, attribution: this.attribution };
  }
  async loadImagery(request, { signal, onProgress } = {}) {
    validateRequest(request);
    if (!this.imageryTileUrl) throw new Error("No imagery endpoint configured");
    return fetchBboxImagery(
      {
        minLon: request.bbox.west,
        maxLon: request.bbox.east,
        minLat: request.bbox.south,
        maxLat: request.bbox.north
      },
      request.zoom,
      { signal, onProgress, tileUrl: this.imageryTileUrl, fetch: this.fetch }
    );
  }
}
async function createRealWorldTerrain({
  provider,
  request,
  imagery = false,
  signal,
  ...options
} = {}) {
  if (!provider?.loadHeightmap) throw new TypeError("A heightmap provider is required");
  signal?.throwIfAborted();
  const map = await provider.loadHeightmap(request, { signal });
  const terrain = await createTerrain({
    ...options,
    signal,
    configuration: {
      ...options.configuration,
      source: {
        ...options.configuration?.source,
        kind: "heightmap",
        data: map.data,
        width: map.width,
        height: map.height
      }
    }
  });
  terrain.attribution = map.attribution ?? provider.attribution ?? "";
  try {
    if (imagery) {
      const image = await provider.loadImagery(request, { signal });
      signal?.throwIfAborted();
      const texture = new THREE.DataTexture(image.rgba, image.width, image.height);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      terrain.setImagery(texture);
      terrain._ownedTextures.add(texture);
    }
    return terrain;
  } catch (error) {
    terrain.dispose();
    throw error;
  }
}
export {
  TerrariumProvider,
  createRealWorldTerrain
};
//# sourceMappingURL=real-world.js.map
