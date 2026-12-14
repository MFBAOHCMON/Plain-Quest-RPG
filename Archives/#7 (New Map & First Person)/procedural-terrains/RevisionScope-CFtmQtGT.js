import * as THREE from "three";
import { n as normalizeConfiguration, c as configurationParameters, b as createTerrainUniforms } from "./FiniteTerrainConfiguration-DWSU78oQ.js";
import { a as applyTerrainShapeUniforms, b as applyTerrainShadingUniforms } from "./generation-gKe3IrhX.js";
import { b as TerrainSource } from "./TerrainSources-CbU_2sUT.js";
const WATER_QUALITY_DEFAULTS = { waterQuality: 2, waterDetail: 1, waterReflection: 1, waterWaves: 2 };
const CLOUD_QUALITY_DEFAULTS = {
  cloudSteps: 12,
  cloudLightSteps: 2,
  cloudOctaves: 3,
  cloudDetailOctaves: 0,
  cloudRealisticSteps: 24,
  cloudRenderScale: 0.5,
  cloudMaxDistance: 6,
  cloudUseErosion: true,
  cloudSelfShadow: true,
  cloudLightMode: 0,
  cloudStepLOD: false,
  cloudFallback: "none"
};
const limits = {
  waterQuality: [0, 2, true],
  waterDetail: [0, 2],
  waterReflection: [0, 2],
  waterWaves: [0, 4],
  cloudSteps: [8, 128, true],
  cloudLightSteps: [1, 12, true],
  cloudOctaves: [1, 6, true],
  cloudDetailOctaves: [0, 5, true],
  cloudRealisticSteps: [8, 128, true],
  cloudRenderScale: [0.25, 1],
  cloudMaxDistance: [1, 20],
  cloudLightMode: [0, 1, true]
};
function effectQuality(patch = {}, base) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("quality must be an object");
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in base)) throw new TypeError("Unknown quality option " + key);
    if (typeof base[key] === "boolean") {
      if (typeof value !== "boolean") throw new TypeError(key + " must be boolean");
    } else if (key === "cloudFallback") {
      if (!["none", "lite", "off"].includes(value)) throw new TypeError("Invalid cloudFallback");
    } else {
      const [min, max, integer] = limits[key];
      if (!Number.isFinite(value) || value < min || value > max || integer && !Number.isInteger(value)) throw new RangeError("Invalid " + key);
    }
  }
  return { ...base, ...patch };
}
class EffectHost {
  constructor(renderer, world = {}) {
    if (!renderer?.isWebGLRenderer) throw new TypeError("A caller-owned THREE.WebGLRenderer is required");
    const allowed = ["mode", "size", "heightScale", "seaLevel", "sunAzimuth", "sunElevation"];
    if (!world || typeof world !== "object" || Array.isArray(world)) throw new TypeError("world must be an object");
    for (const key of Object.keys(world)) if (!allowed.includes(key)) throw new TypeError("Unknown effect world option " + key);
    this.mode = world.mode ?? "finite";
    if (!["finite", "infinite"].includes(this.mode)) throw new TypeError("Standalone effects support finite or infinite worlds; attach to a planet terrain for spherical effects");
    const size = world.size ?? 1e4;
    if (!Number.isFinite(size) || size < (this.mode === "infinite" ? 6 : 1) || size > 1e5) throw new RangeError("world.size must be 1..100000 world units (at least 6 for infinite coverage)");
    this.world = Object.freeze({
      mode: this.mode,
      size,
      heightScale: world.heightScale ?? 1e3,
      seaLevel: world.seaLevel ?? 0,
      sunAzimuth: world.sunAzimuth ?? 128,
      sunElevation: world.sunElevation ?? 46
    });
    const bed = Math.max(-6e4, Math.min(6e4, this.world.seaLevel - this.world.heightScale));
    this.configuration = normalizeConfiguration({
      layout: { chunkCount: 1, chunkSize: this.mode === "infinite" ? size / 6 : size },
      heightScale: this.world.heightScale,
      seaLevel: this.world.seaLevel,
      lighting: { sunAzimuth: this.world.sunAzimuth, sunElevation: this.world.sunElevation },
      source: { kind: "heightmap", data: [bed, bed, bed, bed], width: 2, height: 2, octaves: 3, strength: 0 }
    });
    this.configuration = Object.freeze({ ...this.configuration, layout: Object.freeze({ ...this.configuration.layout, viewRadius: 2 }) });
    this._renderer = renderer;
    this._params = configurationParameters(this.configuration);
    this._uniforms = createTerrainUniforms();
    this._textures = new Set(Object.values(this._uniforms).map((u) => u.value).filter((v) => v?.isTexture));
    this._source = new TerrainSource(this.configuration, "finite");
    this._stackGLSL = this._source.program;
    applyTerrainShapeUniforms(this._uniforms, this._params, size);
    applyTerrainShadingUniforms(this._uniforms, this._params, { size, skirtDepth: 0, wallThickness: 0 });
    this._source.install(this._uniforms);
    const az = THREE.MathUtils.degToRad(this.world.sunAzimuth), el = THREE.MathUtils.degToRad(this.world.sunElevation);
    this._uniforms.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    this.object = new THREE.Group();
    this.object.name = "standalone-effect-domain";
    this._layers = /* @__PURE__ */ new Set();
    this._revision = 0;
    this._disposed = false;
  }
  _assertAlive() {
    if (this._disposed) throw new Error("Effect disposed");
  }
  addLayer(layer) {
    this._assertAlive();
    this._layers.add(layer);
    return () => this._layers.delete(layer);
  }
  sampleHeight() {
    return this._source.minHeight;
  }
  frame(dt, camera) {
    this._assertAlive();
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError("deltaSeconds must be nonnegative");
    if (!camera?.isCamera) throw new TypeError("A THREE.Camera is required");
    camera.updateWorldMatrix(true, false);
    let view = camera;
    if (camera.parent) {
      if (this._worldCamera?.type !== camera.type) this._worldCamera = camera.clone(false);
      view = this._worldCamera;
      view.projectionMatrix.copy(camera.projectionMatrix);
      view.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      camera.matrixWorld.decompose(view.position, view.quaternion, view.scale);
      view.updateMatrixWorld(true);
    }
    this._viewCamera = view;
    this._uniforms.uTime.value += Math.min(dt, 0.1);
    return view;
  }
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._layers.clear();
    this._source.dispose();
    for (const t of this._textures) t.dispose();
    this._textures.clear();
    this.object.removeFromParent();
  }
}
function resolveEffectHost({ terrain, renderer, world }) {
  if (terrain) {
    if (renderer || world) throw new TypeError("Pass terrain, or renderer and world; do not mix effect hosts");
    terrain._assertAlive();
    return { terrain, ownsHost: false };
  }
  return { terrain: new EffectHost(renderer, world), ownsHost: true };
}
function validateParameters(patch, defaults, extra = {}) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw new TypeError("Parameters must be an object");
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in defaults) && !(key in extra)) throw new TypeError(`Unknown parameter ${key}`);
    const sample = key in defaults ? defaults[key] : extra[key];
    if (typeof sample === "number" && !Number.isFinite(value))
      throw new TypeError(`${key} must be finite`);
    if (typeof sample === "boolean" && typeof value !== "boolean")
      throw new TypeError(`${key} must be boolean`);
    if (typeof sample === "string" && typeof value !== "string")
      throw new TypeError(`${key} must be a string`);
    if (Array.isArray(sample) && (!Array.isArray(value) || value.length !== sample.length || value.some((v) => !Number.isFinite(v))))
      throw new TypeError(`Invalid ${key}`);
  }
}
class RevisionScope {
  constructor() {
    this.revision = 0;
    this.disposed = false;
    this.pending = /* @__PURE__ */ new Set();
  }
  cancel(code = "TERRAIN_SUPERSEDED") {
    for (const reject of this.pending) reject(Object.assign(new Error(code), { code }));
    this.pending.clear();
  }
  run(task, { signal } = {}) {
    if (this.disposed)
      return Promise.reject(Object.assign(new Error("Disposed"), { code: "TERRAIN_DISPOSED" }));
    signal?.throwIfAborted();
    this.cancel();
    const revision = ++this.revision;
    const check = () => {
      signal?.throwIfAborted();
      if (this.disposed || revision !== this.revision)
        throw Object.assign(new Error("Operation retired"), {
          code: this.disposed ? "TERRAIN_DISPOSED" : "TERRAIN_SUPERSEDED"
        });
    };
    let reject;
    const cancelled = new Promise((_, r) => {
      reject = r;
    });
    this.pending.add(reject);
    const abort = () => reject(Object.assign(new Error("Operation cancelled"), { code: "TERRAIN_CANCELLED" }));
    signal?.addEventListener("abort", abort, { once: true });
    return Promise.race([
      Promise.resolve().then(() => {
        check();
        return task(check);
      }),
      cancelled
    ]).finally(() => {
      this.pending.delete(reject);
      signal?.removeEventListener("abort", abort);
    });
  }
  dispose() {
    this.disposed = true;
    ++this.revision;
    this.cancel("TERRAIN_DISPOSED");
  }
}
export {
  CLOUD_QUALITY_DEFAULTS as C,
  RevisionScope as R,
  WATER_QUALITY_DEFAULTS as W,
  effectQuality as e,
  resolveEffectHost as r,
  validateParameters as v
};
//# sourceMappingURL=RevisionScope-CFtmQtGT.js.map
