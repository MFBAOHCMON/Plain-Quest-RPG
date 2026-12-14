import * as THREE from "three";
import { b as buildChunkGeometry, s as setChunkBounds, p as publishMorphUniforms, d as createCullingContext, e as cullChunks, a as stepTemporalLod, F as FiniteTerrain } from "./FiniteTerrain-DPFIbN3I.js";
import { b as buildHeightGLSL, C as COMMON_UNIFORMS_GLSL, N as NOISE_GLSL, B as BIOME_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { g as generateStackGLSL, d as defaultLegacyStack } from "./noiseStackCodegen-0ESotjGR.js";
import { d as createInfiniteTerrainMaterial } from "./FiniteTerrainConfiguration-DWSU78oQ.js";
import { c as createInfiniteWaterMaterial } from "./WaterMaterial-BGoeimCG.js";
import { c as compileMaterial } from "./CompileMaterial-BY-NRuKS.js";
import { w as withRendererState } from "./RendererState-BwgUc9ze.js";
const DEFAULT_BUDGET_MS = 1.5;
const DEFAULT_AUTO_MAX_ITEMS = 24;
const radialOffsetCache = /* @__PURE__ */ new Map();
function getRadialOffsets(radius) {
  const r = Math.max(0, Math.floor(Number(radius) || 0));
  let cached = radialOffsetCache.get(r);
  if (cached) return cached;
  const r2 = r * r;
  const offsets = [];
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const dist2 = dx * dx + dz * dz;
      if (dist2 <= r2) offsets.push(Object.freeze({ dx, dz, dist2 }));
    }
  }
  offsets.sort((a, b) => a.dist2 - b.dist2 || a.dz - b.dz || a.dx - b.dx);
  cached = Object.freeze(offsets);
  radialOffsetCache.set(r, cached);
  return cached;
}
class ChunkStreamScheduler {
  constructor({ budgetMs = DEFAULT_BUDGET_MS, autoMaxItems = DEFAULT_AUTO_MAX_ITEMS, now } = {}) {
    this.budgetMs = budgetMs;
    this.autoMaxItems = autoMaxItems;
    this._now = now || (() => performance.now());
    this._items = [];
    this._head = 0;
  }
  get pendingCount() {
    return Math.max(0, this._items.length - this._head);
  }
  reset(items = []) {
    this._items = Array.isArray(items) ? items : [...items];
    this._head = 0;
  }
  clear() {
    this._items = [];
    this._head = 0;
  }
  /**
   * Process nearest-first work until either the time or item budget is spent.
   * maxItems=0 means automatic scheduling, not unlimited work.
   */
  process(create, { budgetMs = this.budgetMs, maxItems = 0 } = {}) {
    if (typeof create !== "function" || this.pendingCount === 0) {
      return { processed: 0, created: 0, elapsedMs: 0, pendingCount: this.pendingCount };
    }
    const itemLimit = maxItems > 0 ? Math.max(1, Math.floor(maxItems)) : this.autoMaxItems;
    const timeLimit = Number.isFinite(budgetMs) && budgetMs > 0 ? budgetMs : DEFAULT_BUDGET_MS;
    const startedAt = this._now();
    let processed = 0;
    let created = 0;
    while (this._head < this._items.length && processed < itemLimit) {
      if (processed > 0 && this._now() - startedAt >= timeLimit) break;
      const item = this._items[this._head++];
      processed++;
      if (create(item) !== false) created++;
    }
    if (this._head >= this._items.length) this.clear();
    return {
      processed,
      created,
      elapsedMs: this._now() - startedAt,
      pendingCount: this.pendingCount
    };
  }
}
const LOD_COUNT = 4;
class InfiniteTerrainBatches {
  constructor({ group, material, geometries, capacity }) {
    this.group = group;
    this.material = material;
    this.geometries = geometries;
    this.capacity = Math.max(1, Math.ceil(capacity));
    this.meshes = [];
    this.counts = [0, 0, 0, 0];
    this._matrix = new THREE.Matrix4();
    this._createMeshes();
  }
  // Per-instance temporal geomorph factor (see LodMorph.stepTemporalLod).
  // The LOD geometries are owned by this batch set, so the instanced
  // attribute lives directly on them.
  _attachMorphAttribute(geometry) {
    const edge = geometry.getAttribute("aEdgeLod");
    if (!edge || edge.count < this.capacity) {
      const attribute2 = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4);
      attribute2.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("aEdgeLod", attribute2);
    }
    const current = geometry.getAttribute("aMorphK");
    if (current && current.count >= this.capacity) return current;
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aMorphK", attribute);
    return attribute;
  }
  _createMeshes() {
    this.meshes = this.geometries.map((geometry, lod) => {
      this._attachMorphAttribute(geometry);
      const mesh = new THREE.InstancedMesh(geometry, this.material, this.capacity);
      mesh.name = `infinite-terrain-lod-${lod}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    });
  }
  ensureCapacity(capacity) {
    const required = Math.max(1, Math.ceil(capacity));
    if (required <= this.capacity) return false;
    for (const mesh of this.meshes) this.group.remove(mesh);
    this.capacity = required;
    this._createMeshes();
    return true;
  }
  updateGeometry(lod, geometry) {
    this._attachMorphAttribute(geometry);
    this.geometries[lod] = geometry;
    this.meshes[lod].geometry = geometry;
  }
  /**
   * Compact visible records into their LOD batch. Matrices are uploaded only
   * when InfiniteWorld reports a topology, visibility or LOD change.
   */
  commit(chunks, chunkSize) {
    const counts = [0, 0, 0, 0];
    for (const chunk of chunks) {
      if (chunk.visible === false) continue;
      const lod = Math.min(LOD_COUNT - 1, Math.max(0, chunk.lod | 0));
      const slot = counts[lod]++;
      if (slot >= this.capacity) {
        throw new RangeError(`Infinite terrain batch ${lod} exceeded capacity ${this.capacity}`);
      }
      this._matrix.makeScale(chunkSize, chunkSize, chunkSize);
      this._matrix.setPosition(chunk.cx * chunkSize, 0, chunk.cz * chunkSize);
      this.meshes[lod].setMatrixAt(slot, this._matrix);
      const morph = this.meshes[lod].geometry.getAttribute("aMorphK");
      if (morph) morph.array[slot] = chunk.morph || 0;
      const edges = this.meshes[lod].geometry.getAttribute("aEdgeLod");
      edges.array.set(chunk.edgeLod || [lod, lod, lod, lod], slot * 4);
    }
    for (let lod = 0; lod < LOD_COUNT; lod++) {
      const mesh = this.meshes[lod];
      mesh.count = counts[lod];
      if (counts[lod] > 0 || this.counts[lod] > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        const morph = mesh.geometry.getAttribute("aMorphK");
        if (morph) morph.needsUpdate = true;
        mesh.geometry.getAttribute("aEdgeLod").needsUpdate = true;
      }
    }
    this.counts = counts;
    return counts;
  }
  setVisible(visible) {
    for (const mesh of this.meshes) mesh.visible = visible;
  }
  dispose() {
    for (const mesh of this.meshes) this.group.remove(mesh);
    this.meshes = [];
    this.counts = [0, 0, 0, 0];
  }
}
class MergeQuadtree {
  constructor(group, material) {
    this.group = group;
    this.material = material;
    this.enabled = true;
    this.quadsPerChunk = 8;
    this.mergeDistance = 4;
    this.allowRoot = true;
    this.distanceScale = 1;
    this.chunkSize = 1;
    this._geo = /* @__PURE__ */ new Map();
    this._root = null;
    this._dirty = true;
    this._gridOriginX = 0;
    this._gridOriginZ = 0;
    this.mergedNodes = [];
    this.hiddenCount = 0;
  }
  setChunkSize(cs) {
    if (cs !== this.chunkSize) {
      this.chunkSize = cs;
      this._dirty = true;
      this._disposeNodeMeshes();
    }
  }
  setOptions({ enabled, quadsPerChunk, mergeDistance, allowRoot, distanceScale } = {}) {
    if (enabled !== void 0) this.enabled = !!enabled;
    if (allowRoot !== void 0) this.allowRoot = !!allowRoot;
    if (distanceScale !== void 0 && Number.isFinite(+distanceScale)) this.distanceScale = +distanceScale;
    if (mergeDistance !== void 0 && Number.isFinite(+mergeDistance)) this.mergeDistance = Math.max(0.5, +mergeDistance);
    if (quadsPerChunk !== void 0) {
      const v = Math.max(2, Math.round(quadsPerChunk));
      if (v !== this.quadsPerChunk) {
        this.quadsPerChunk = v;
        this._disposeNodeMeshes();
      }
    }
  }
  markDirty() {
    this._dirty = true;
  }
  // Walk the tree and fold/unfold nodes for the current camera. `chunks` is any
  // iterable of the host's chunk objects ({ mesh, center, merged }).
  update(chunks, camPos) {
    if (!this.enabled) {
      this._restore(chunks);
      return;
    }
    if (this._dirty) this._rebuild(chunks);
    this.mergedNodes.length = 0;
    this.hiddenCount = 0;
    if (this._root) this._visit(this._root, camPos);
  }
  // --- tree build ----------------------------------------------------------
  _rebuild(chunks) {
    this._dirty = false;
    this._disposeNodeMeshes();
    const list = Array.isArray(chunks) ? chunks : [...chunks];
    if (!list.length) {
      this._root = null;
      return;
    }
    const cs = this.chunkSize;
    let minX = Infinity, minZ = Infinity;
    for (const c of list) {
      const x0 = c.center.x - cs / 2, z0 = c.center.z - cs / 2;
      if (x0 < minX) minX = x0;
      if (z0 < minZ) minZ = z0;
    }
    this._gridOriginX = minX;
    this._gridOriginZ = minZ;
    let gw = 0, gh = 0;
    for (const c of list) {
      c.ix = Math.round((c.center.x - cs / 2 - minX) / cs);
      c.iz = Math.round((c.center.z - cs / 2 - minZ) / cs);
      if (c.ix + 1 > gw) gw = c.ix + 1;
      if (c.iz + 1 > gh) gh = c.iz + 1;
      c.node = null;
      c.merged = false;
      c.mesh.visible = true;
    }
    let size = 1;
    while (size < Math.max(gw, gh, 1)) size *= 2;
    this._root = this._buildNode(list, 0, 0, size, 0);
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
  // --- traversal -----------------------------------------------------------
  _visit(node, camPos) {
    if (node.leaf) {
      if (node.chunk.merged) {
        node.chunk.merged = false;
        node.chunk.mesh.visible = true;
      }
      return;
    }
    const canFold = node.full && (this.allowRoot || node.level > 0);
    if (canFold) {
      const nearest = Math.hypot(node.center.x - camPos.x, camPos.y, node.center.z - camPos.z) - node.half;
      const foldDist = node.spanWorld * this.mergeDistance * this.distanceScale;
      const want = node.merged ? nearest > foldDist * 0.85 : nearest > foldDist;
      if (want) {
        if (!node.merged) this._fold(node);
        this.mergedNodes.push(node);
        this.hiddenCount += node.chunks.length;
        return;
      }
    }
    if (node.merged) this._unfold(node);
    for (const child of node.children) this._visit(child, camPos);
  }
  _fold(node) {
    node.merged = true;
    if (!node.mesh) {
      const tier = Math.max(1, Math.round(Math.log2(node.spanChunks)));
      const res = Math.min(160, Math.max(8, node.spanChunks * this.quadsPerChunk));
      const aLod = 3 + Math.min(5, tier);
      const mesh = new THREE.Mesh(this._geometry(res, aLod), this.material);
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
  _unfold(node) {
    node.merged = false;
    if (node.mesh) node.mesh.visible = false;
  }
  _geometry(res, aLod) {
    const key = `${res}:${aLod}`;
    let geo = this._geo.get(key);
    if (!geo) {
      geo = buildChunkGeometry(res, aLod);
      this._geo.set(key, geo);
    }
    return geo;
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
  _restore(chunks) {
    for (const c of chunks.values ? chunks.values() : chunks) {
      if (c.merged) {
        c.merged = false;
        c.mesh.visible = true;
      }
    }
    this._forEachInternal((n) => {
      n.merged = false;
      if (n.mesh) n.mesh.visible = false;
    });
    this.mergedNodes.length = 0;
    this.hiddenCount = 0;
  }
  _disposeNodeMeshes() {
    this._forEachInternal((n) => {
      if (n.mesh) {
        this.group.remove(n.mesh);
        n.mesh = null;
      }
      n.merged = false;
    });
    this.mergedNodes.length = 0;
  }
  dispose() {
    this._disposeNodeMeshes();
    for (const geo of this._geo.values()) geo.dispose();
    this._geo.clear();
    this._root = null;
    this._dirty = true;
    this.mergedNodes.length = 0;
    this.hiddenCount = 0;
  }
}
const LOD_RESOLUTIONS = [64, 32, 16, 8];
const DEFAULT_LOD_DISTANCES = [4, 8, 14];
const DEFAULT_MAX_CREATES = 0;
class InfiniteWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Material} terrainMaterial  — infinite-mode terrain material
   * @param {THREE.Material} waterMaterial    — infinite-mode water material
   * @param {Object} opts
   * @param {number} opts.chunkSize       — world units per chunk side
   * @param {number} opts.viewRadius      — how many chunks outward to load
   * @param {number} opts.maxHeight       — vertical ceiling for bounding boxes
   * @param {number} opts.skirtDepth      — skirt depth for geometry bounds
   * @param {number} opts.seaLevel        — water plane height
   * @param {number[]} [opts.lodSegments]  — per-LOD quads per chunk side
   * @param {number[]} [opts.lodDistances] — LOD thresholds (× chunkSize)
   * @param {number} [opts.waterDistance]  — water extent as fraction of terrain
   */
  constructor(scene, terrainMaterial, waterMaterial, opts) {
    this.scene = scene;
    this.terrainMaterial = terrainMaterial;
    this.waterMaterial = waterMaterial;
    this.chunkSize = opts.chunkSize;
    this.viewRadius = opts.viewRadius || 12;
    this.maxHeight = opts.maxHeight;
    this.skirtDepth = opts.skirtDepth;
    this.seaLevel = opts.seaLevel ?? 42;
    this.maxCreatesPerFrame = DEFAULT_MAX_CREATES;
    this.chunkStreamBudgetMs = 1.5;
    this.lodSegments = opts.lodSegments ? [...opts.lodSegments] : [...LOD_RESOLUTIONS];
    this.cullingEnabled = true;
    this.behindCameraCulling = true;
    this.cullingAggressiveness = 1;
    this.triangleBudget = 0;
    this._budgetScale = 1;
    this._lastTriangles = 0;
    this._budgetCheckAt = 0;
    this._lodRebuildQueue = [];
    this._targetSegments = null;
    this._waterDistanceFactor = opts.waterDistance ?? 1;
    this.group = new THREE.Group();
    this.group.name = "infinite-world";
    this.scene.add(this.group);
    this.waterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      this.waterMaterial
    );
    this.waterPlane.geometry.rotateX(-Math.PI / 2);
    this.waterPlane.renderOrder = 10;
    this.waterPlane.frustumCulled = false;
    this.waterPlane.position.y = this.seaLevel;
    this._updateWaterSize();
    this.scene.add(this.waterPlane);
    this.geometries = this.lodSegments.map((res, lodIndex) => {
      const geo = buildChunkGeometry(res, lodIndex, { morph: true });
      setChunkBounds(geo, this.chunkSize, this.maxHeight, this.skirtDepth);
      return geo;
    });
    this._baseLodThresholds = opts.lodDistances ? [...opts.lodDistances] : [...DEFAULT_LOD_DISTANCES];
    this._lodMultiplier = 1;
    this.lodThresholds = this._baseLodThresholds.map((m) => m * this.chunkSize);
    this._lodThresholds2 = this.lodThresholds.map((t) => t * t);
    this.morphEnabled = true;
    this.morphDuration = 0.4;
    this.morphingChunkCount = 0;
    this._lastLodStepAt = null;
    this.chunks = /* @__PURE__ */ new Map();
    this._lastPlayerCX = Infinity;
    this._lastPlayerCZ = Infinity;
    this.streamScheduler = new ChunkStreamScheduler({
      budgetMs: this.chunkStreamBudgetMs
    });
    this.merge = new MergeQuadtree(this.group, this.terrainMaterial);
    this.merge.setChunkSize(this.chunkSize);
    this.merge.setOptions({ enabled: false });
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
    this.batches = new InfiniteTerrainBatches({
      group: this.group,
      material: this.terrainMaterial,
      geometries: this.geometries,
      capacity: getRadialOffsets(this.viewRadius + 2).length
    });
    this._batchesDirty = true;
    this._cullingContext = {};
    this.activeChunkCount = 0;
    this.visibleChunkCount = 0;
    this.culledChunkCount = 0;
    this.lodCounts = [0, 0, 0, 0];
    this.pendingChunkCount = 0;
    this.createdChunkCount = 0;
    this.removedChunkCount = 0;
    this.streamTimeMs = 0;
    this.terrainDrawCallCount = 0;
  }
  /** Tune the merge layer (performance settings). */
  setMergeOptions(opts) {
    this.merge.setOptions({ ...opts, enabled: false });
  }
  /** Toggle the merge-debug surface tint (drives the shared uMergeDebug). */
  setMergeDebug(on) {
    const u = this.terrainMaterial?.uniforms?.uMergeDebug;
    if (u) u.value = on ? 1 : 0;
  }
  /**
   * Update water plane size to match terrain render distance.
   * Water extends exactly to the terrain edge (viewRadius * 2 + 1 chunks)
   * so it never renders beyond where terrain exists.
   */
  _updateWaterSize() {
    const waterSize = this.chunkSize * (this.viewRadius * 2 + 1) * this._waterDistanceFactor;
    this.waterPlane.scale.set(waterSize, 1, waterSize);
    if (this.waterMaterial.uniforms.uWaterFadeStart) {
      const fadeStart = waterSize * 0.42;
      const fadeEnd = waterSize * 0.5;
      this.waterMaterial.uniforms.uWaterFadeStart.value = fadeStart;
      this.waterMaterial.uniforms.uWaterFadeEnd.value = fadeEnd;
    }
  }
  /**
   * Change the view radius at runtime (e.g. quality preset change).
   * Recalculates chunk set, water size, and LOD thresholds without
   * rebuilding chunk geometry.
   */
  setViewRadius(r) {
    if (r === this.viewRadius) return;
    this.viewRadius = r;
    this._recalcLodThresholds();
    this._updateWaterSize();
    if (this.batches.ensureCapacity(getRadialOffsets(this.viewRadius + 2).length)) {
      this._batchesDirty = true;
    }
    this._lastPlayerCX = Infinity;
    this._lastPlayerCZ = Infinity;
  }
  /**
   * Change the LOD distance multiplier (quality preset).
   * Lower = chunks drop to low-detail sooner (better perf).
   * Higher = chunks keep high-detail further out (better visuals).
   */
  setLodMultiplier(m) {
    this._lodMultiplier = m;
    this._recalcLodThresholds();
  }
  /**
   * Change the base LOD distance thresholds (in chunk-size units).
   */
  setLodDistances(distances) {
    this._baseLodThresholds = [...distances];
    this._recalcLodThresholds();
  }
  /** Recompute LOD thresholds from base × chunkSize × multiplier × budget. */
  _recalcLodThresholds() {
    this.lodThresholds = this._baseLodThresholds.map(
      (m) => m * this.chunkSize * this._lodMultiplier * this._budgetScale
    );
    this._lodThresholds2 = this.lodThresholds.map((t) => t * t);
  }
  setMorphEnabled(enabled) {
    this.morphEnabled = !!enabled;
  }
  /**
   * Change max chunk creates per frame. 0 selects the automatic time-budgeted
   * scheduler; it no longer means unbounded work in one frame.
   */
  setMaxCreatesPerFrame(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) {
      this.maxCreatesPerFrame = DEFAULT_MAX_CREATES;
    } else if (v <= 0) {
      this.maxCreatesPerFrame = DEFAULT_MAX_CREATES;
    } else {
      this.maxCreatesPerFrame = Math.max(1, Math.round(v));
    }
  }
  setChunkStreamBudget(ms) {
    const value = Number(ms);
    if (!Number.isFinite(value) || value <= 0) return;
    this.chunkStreamBudgetMs = Math.min(8, Math.max(0.25, value));
    this.streamScheduler.budgetMs = this.chunkStreamBudgetMs;
  }
  /**
   * Change per-LOD segment counts. Geometry is rebuilt GRADUALLY — one LOD
   * level per frame in update() — so the app never freezes, and chunks keep
   * their old shared geometry until the replacement is ready.
   */
  setLodSegments(segments) {
    const same = segments.length === this.lodSegments.length && segments.every((s, i) => s === this.lodSegments[i]) && !this._lodRebuildQueue.length;
    if (same) return;
    this._targetSegments = [...segments];
    this._lodRebuildQueue = [3, 2, 1, 0];
  }
  /** Build one queued LOD geometry and swap it on the chunks using it. */
  _processLodRebuild() {
    if (!this._lodRebuildQueue.length || !this._targetSegments) return;
    const lod = this._lodRebuildQueue.shift();
    const res = this._targetSegments[lod];
    if (res === this.lodSegments[lod]) return;
    const geo = buildChunkGeometry(res, lod, { morph: true });
    setChunkBounds(geo, this.chunkSize, this.maxHeight, this.skirtDepth);
    const old = this.geometries[lod];
    this.geometries[lod] = geo;
    this.lodSegments[lod] = res;
    this.batches.updateGeometry(lod, geo);
    this._batchesDirty = true;
    old.dispose();
  }
  /**
   * Set the maximum triangle budget (0 = unlimited). Enforced by scaling
   * LOD thresholds down — cheap LOD swaps only, never a rebuild.
   */
  setTriangleBudget(n) {
    this.triangleBudget = n;
    if (!n) {
      this._budgetScale = 1;
      this._recalcLodThresholds();
    }
  }
  /**
   * Feed the renderer's triangle count (called from Engine after render).
   * Adjusts the budget scale at most twice per second.
   */
  notifyTriangles(triangles) {
    this._lastTriangles = triangles;
    if (!this.triangleBudget) return;
    const now = performance.now();
    if (now - this._budgetCheckAt < 500) return;
    this._budgetCheckAt = now;
    if (triangles > this.triangleBudget && this._budgetScale > 0.35) {
      this._budgetScale = Math.max(0.35, this._budgetScale * 0.9);
      this._recalcLodThresholds();
    } else if (triangles < this.triangleBudget * 0.7 && this._budgetScale < 1) {
      this._budgetScale = Math.min(1, this._budgetScale * 1.05);
      this._recalcLodThresholds();
    }
  }
  /**
   * Set water render distance as a fraction (0.25–1) of terrain distance.
   * Only affects the water plane — terrain is untouched.
   */
  setWaterDistanceFactor(f) {
    const clamped = Math.min(1, Math.max(0.25, f));
    if (clamped === this._waterDistanceFactor) return;
    this._waterDistanceFactor = clamped;
    this._updateWaterSize();
  }
  /**
   * Called each frame from Engine._tick(). Determines which chunks should
   * exist, creates missing ones (throttled), removes distant ones, updates
   * LOD, and culls invisible chunks.
   */
  update(playerPos, camera) {
    const cs = this.chunkSize;
    const pcx = Math.floor(playerPos.x / cs);
    const pcz = Math.floor(playerPos.z / cs);
    this.waterPlane.position.x = pcx * cs;
    this.waterPlane.position.z = pcz * cs;
    if (pcx !== this._lastPlayerCX || pcz !== this._lastPlayerCZ) {
      this._lastPlayerCX = pcx;
      this._lastPlayerCZ = pcz;
      this._recalcChunkSet(pcx, pcz);
    }
    this._createPending();
    this._processLodRebuild();
    this._updateLOD(playerPos);
    publishMorphUniforms(this.terrainMaterial?.uniforms, null, this.lodSegments, false);
    const segs = this.terrainMaterial?.uniforms?.uLodGridSegments;
    if (segs) segs.value.set(this.lodSegments[0], this.lodSegments[1], this.lodSegments[2], this.lodSegments[3]);
    if (camera) this._cull(camera);
    if (this._batchesDirty) {
      const batchCounts = this.batches.commit(this.chunks.values(), this.chunkSize);
      this.terrainDrawCallCount = batchCounts.reduce(
        (total, count) => total + (count > 0 ? 1 : 0),
        0
      );
      this._batchesDirty = false;
    }
  }
  /** Frustum + behind-camera cull for active chunks and folded node meshes. */
  _cull(camera) {
    if (!this.cullingEnabled) {
      let visibleCount = 0;
      for (const chunk of this.chunks.values()) {
        if (chunk.visible === false) {
          chunk.visible = true;
          this._batchesDirty = true;
        }
        visibleCount++;
      }
      this.visibleChunkCount = visibleCount;
      this.culledChunkCount = 0;
      return;
    }
    camera.updateMatrixWorld(true);
    createCullingContext(
      camera,
      this.chunkSize,
      this.behindCameraCulling,
      this.cullingAggressiveness,
      this._cullingContext,
      -this.skirtDepth
    );
    const chunkResult = cullChunks(
      this.chunks,
      camera,
      this.chunkSize,
      this.maxHeight,
      this.behindCameraCulling,
      this.cullingAggressiveness,
      this._cullingContext
    );
    if (chunkResult.changedCount) this._batchesDirty = true;
    this.visibleChunkCount = chunkResult.visibleCount;
    this.culledChunkCount = chunkResult.culledCount;
  }
  /**
   * Recalculate which chunks should exist around the player chunk.
   * Queue missing chunks for creation, remove ones outside radius.
   */
  _recalcChunkSet(pcx, pcz) {
    const r = this.viewRadius;
    const unloadR2 = (r + 2) * (r + 2);
    const pending = [];
    for (const { dx, dz, dist2 } of getRadialOffsets(r)) {
      const cx = pcx + dx;
      const cz = pcz + dz;
      const key = `${cx},${cz}`;
      if (!this.chunks.has(key)) pending.push({ cx, cz, dist2 });
    }
    this.streamScheduler.reset(pending);
    this.pendingChunkCount = pending.length;
    let removed = 0;
    for (const [key, chunk] of this.chunks) {
      const dx = chunk.cx - pcx;
      const dz = chunk.cz - pcz;
      if (dx * dx + dz * dz > unloadR2) {
        this.chunks.delete(key);
        removed++;
      }
    }
    this.removedChunkCount = removed;
    if (removed) this._batchesDirty = true;
  }
  /**
   * Create a batch of pending chunks (up to maxCreatesPerFrame).
   */
  _createPending() {
    const result = this.streamScheduler.process(({ cx, cz }) => {
      const key = `${cx},${cz}`;
      if (this.chunks.has(key)) return false;
      this.chunks.set(key, {
        cx,
        cz,
        centerX: cx * this.chunkSize + this.chunkSize / 2,
        centerZ: cz * this.chunkSize + this.chunkSize / 2,
        lod: 3,
        morph: 0,
        fresh: true,
        visible: true
      });
      return true;
    }, {
      budgetMs: this.chunkStreamBudgetMs,
      maxItems: this.maxCreatesPerFrame
    });
    this.createdChunkCount = result.created;
    this.pendingChunkCount = result.pendingCount;
    this.streamTimeMs = result.elapsedMs;
    if (result.created) this._batchesDirty = true;
  }
  /**
   * Update LOD level per chunk based on distance from player.
   */
  _updateLOD(playerPos) {
    const [t0, t1, t2] = this._lodThresholds2;
    const counts = [0, 0, 0, 0];
    const now = performance.now();
    const dt = this._lastLodStepAt == null ? 0 : Math.min(0.1, Math.max(0, (now - this._lastLodStepAt) / 1e3));
    this._lastLodStepAt = now;
    const step = dt / Math.max(0.05, this.morphDuration);
    let morphing = 0;
    for (const chunk of this.chunks.values()) {
      const dx = chunk.centerX - playerPos.x;
      const dy = Math.max(0, playerPos.y - this.maxHeight, -this.skirtDepth - playerPos.y);
      const dz = chunk.centerZ - playerPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const lod = d2 < t0 ? 0 : d2 < t1 ? 1 : d2 < t2 ? 2 : 3;
      if (stepTemporalLod(chunk, lod, step, this.lodSegments, this.morphEnabled)) {
        this._batchesDirty = true;
      }
      if (chunk.lod !== lod || chunk.morph > 0) morphing++;
      counts[chunk.lod]++;
    }
    const offsets = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (const chunk of this.chunks.values()) {
      const own = chunk.lod + (chunk.morph || 0);
      const edges = chunk.edgeLod || (chunk.edgeLod = [-1, -1, -1, -1]);
      for (let edge = 0; edge < 4; edge++) {
        const [dx, dz] = offsets[edge];
        const neighbour = this.chunks.get(`${chunk.cx + dx},${chunk.cz + dz}`);
        const shape = neighbour ? neighbour.lod + (neighbour.morph || 0) : own;
        const value = Math.max(own, shape);
        if (edges[edge] !== value) {
          edges[edge] = value;
          this._batchesDirty = true;
        }
      }
    }
    this.morphingChunkCount = morphing;
    this.lodCounts = counts;
    this.activeChunkCount = this.chunks.size;
  }
  /**
   * Update settings that can change while infinite mode is active.
   */
  updateSettings({ maxHeight, skirtDepth, seaLevel }) {
    if (maxHeight !== void 0) this.maxHeight = maxHeight;
    if (skirtDepth !== void 0) this.skirtDepth = skirtDepth;
    if (seaLevel !== void 0) {
      this.seaLevel = seaLevel;
      this.waterPlane.position.y = seaLevel;
      this.waterPlane.visible = seaLevel > 0.5;
    }
    for (const geo of this.geometries) {
      setChunkBounds(geo, this.chunkSize, this.maxHeight, this.skirtDepth);
    }
  }
  /**
   * Show/hide the entire infinite world.
   */
  setVisible(visible) {
    this.group.visible = visible;
    this.batches.setVisible(visible);
    this.waterPlane.visible = visible && this.seaLevel > 0.5;
  }
  /**
   * Dispose all chunks and remove from scene.
   */
  dispose() {
    this.merge.dispose();
    this.batches.dispose();
    this.chunks.clear();
    this.streamScheduler.clear();
    this._lodRebuildQueue = [];
    for (const geo of this.geometries) {
      geo.dispose();
    }
    this.geometries = [];
    this.scene.remove(this.group);
    this.scene.remove(this.waterPlane);
    this.waterPlane.geometry.dispose();
  }
}
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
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
const buildFragment = (heightGLSL) => (
  /* glsl */
  `
precision highp float;
${COMMON_UNIFORMS_GLSL}
${NOISE_GLSL}
${BIOME_GLSL}
${heightGLSL}

uniform vec2 uClipBakeOrigin;
uniform vec2 uClipBakeSpan;
varying vec2 vUv;

void main() {
  vec2 xz = uClipBakeOrigin + vUv * uClipBakeSpan;
  Climate climate = climateAt(xz * uFrequency + uSeedOffset);
  float h01 = heightAtWithClimate(xz, climate) / max(uHeightScale, 1e-3);
  gl_FragColor = vec4(h01, climate.temp, climate.moist, climate.cont);
}
`
);
const LEVEL_COUNT = 3;
class InfiniteTerrainClipmap {
  constructor({
    renderer,
    uniforms,
    chunkSize,
    viewRadius,
    octaves,
    stackGLSL = DEFAULT_STACK_GLSL,
    resolutions = [1024, 768, 512],
    requirePrepared = false
  }) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    this.chunkSize = Math.max(1, chunkSize);
    this.viewRadius = Math.max(2, viewRadius);
    this.levels = [];
    this.queue = [];
    this.generation = -1;
    this._disposed = false;
    this._requirePrepared = requirePrepared;
    const maxSpan = this.chunkSize * (this.viewRadius * 2 + 4);
    const spans = [
      this.chunkSize * 8,
      this.chunkSize * 24,
      Math.max(this.chunkSize * 32, maxSpan)
    ];
    for (let index = 0; index < LEVEL_COUNT; index++) {
      const resolution = Math.max(64, Math.round(resolutions[index] || 256));
      const target = new THREE.WebGLRenderTarget(resolution, resolution, {
        type: THREE.FloatType,
        format: THREE.RGBAFormat,
        internalFormat: "RGBA32F",
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
        generateMipmaps: false
      });
      target.texture.colorSpace = THREE.NoColorSpace;
      target.texture.name = `InfiniteTerrainFieldL${index}`;
      this.levels.push({
        index,
        resolution,
        span: spans[index],
        origin: new THREE.Vector2(),
        pendingOrigin: new THREE.Vector2(),
        ready: false,
        target
      });
      uniforms[`uInfiniteFieldTex${index}`].value = target.texture;
    }
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.material = this._makeProgramMaterial(octaves, stackGLSL);
    this._octaves = octaves;
    this._stackSig = stackGLSL.heightSig || stackGLSL.sig;
    this._programSerial = 0;
    this._programPrepared = false;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    uniforms.uUseInfiniteFieldCache.value = 1;
    this._publishReady();
  }
  _makeProgramMaterial(octaves, stackGLSL) {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.uniforms,
        uClipBakeOrigin: { value: new THREE.Vector2() },
        uClipBakeSpan: { value: new THREE.Vector2(1, 1) }
      },
      defines: { OCTAVES: octaves },
      vertexShader: VERTEX,
      fragmentShader: buildFragment(buildHeightGLSL(stackGLSL.body2d)),
      depthTest: false,
      depthWrite: false
    });
  }
  prepareProgram(octaves, stackGLSL = DEFAULT_STACK_GLSL) {
    if (this._disposed) return null;
    const serial = ++this._programSerial;
    const programSig = stackGLSL.heightSig || stackGLSL.sig;
    const current = this._programPrepared && this._octaves === octaves && this._stackSig === programSig;
    if (current) return { serial, current: true, octaves, stackSig: programSig, passes: [] };
    const material = this._makeProgramMaterial(octaves, stackGLSL);
    return {
      serial,
      current: false,
      material,
      octaves,
      stackSig: programSig,
      passes: [{
        scene: this.scene,
        camera: this.camera,
        mesh: this.mesh,
        material,
        renderTarget: this.levels[0]?.target ?? null
      }]
    };
  }
  publishPrepared(handle) {
    if (!handle || this._disposed || handle.serial !== this._programSerial) return false;
    if (!handle.current) {
      const previous = this.material;
      this.material = handle.material;
      this.mesh.material = this.material;
      this._octaves = handle.octaves;
      this._stackSig = handle.stackSig;
      handle.published = true;
      previous?.dispose();
    }
    this._programPrepared = true;
    this.generation = -1;
    this.queue.length = 0;
    for (const level of this.levels) level.ready = false;
    this._publishReady();
    return true;
  }
  discardPrepared(handle) {
    if (handle?.material && !handle.published && handle.material !== this.material) {
      handle.material.dispose();
    }
  }
  setProgram(octaves, stackGLSL = DEFAULT_STACK_GLSL) {
    if (this._disposed) return false;
    const programSig = stackGLSL.heightSig || stackGLSL.sig;
    if (this._octaves === octaves && this._stackSig === programSig && this._programPrepared) return false;
    const handle = this.prepareProgram(octaves, stackGLSL);
    this.publishPrepared(handle);
    return true;
  }
  request(center, generation) {
    if (this._disposed) return;
    const generationChanged = generation !== this.generation;
    if (generationChanged) {
      this.generation = generation;
      this.queue.length = 0;
      for (const level of this.levels) level.ready = false;
    }
    for (const level of this.levels) {
      const texel = level.span / level.resolution;
      const snappedX = Math.floor((center.x - level.span * 0.5) / texel) * texel;
      const snappedZ = Math.floor((center.z - level.span * 0.5) / texel) * texel;
      const margin = level.span * 0.22;
      const insideStableRegion = level.ready && center.x >= level.origin.x + margin && center.x <= level.origin.x + level.span - margin && center.z >= level.origin.y + margin && center.z <= level.origin.y + level.span - margin;
      if (generationChanged || !insideStableRegion) {
        level.pendingOrigin.set(snappedX, snappedZ);
        if (!this.queue.includes(level.index)) this.queue.push(level.index);
      }
    }
    this._publishReady();
  }
  update(center, generation) {
    if (this._disposed || this._requirePrepared && !this._programPrepared) return false;
    this.request(center, generation);
    if (!this.queue.length) return false;
    const index = this.queue.shift();
    const level = this.levels[index];
    const previousTarget = this.renderer.getRenderTarget();
    const u = this.material.uniforms;
    u.uClipBakeOrigin.value.copy(level.pendingOrigin);
    u.uClipBakeSpan.value.setScalar(level.span);
    try {
      this.renderer.setRenderTarget(level.target);
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(previousTarget);
    }
    level.origin.copy(level.pendingOrigin);
    level.ready = true;
    this.uniforms[`uInfiniteFieldOrigin${index}`].value.copy(level.origin);
    this.uniforms[`uInfiniteFieldSpan${index}`].value.setScalar(level.span);
    this._publishReady();
    return true;
  }
  _publishReady() {
    const ready = this.uniforms.uInfiniteFieldReady.value;
    ready.set(
      this.levels[0]?.ready ? 1 : 0,
      this.levels[1]?.ready ? 1 : 0,
      this.levels[2]?.ready ? 1 : 0
    );
  }
  diagnostics() {
    return {
      generation: this.generation,
      pendingLevels: [...this.queue],
      levels: this.levels.map((level) => ({
        resolution: level.resolution,
        span: level.span,
        ready: level.ready,
        origin: { x: level.origin.x, z: level.origin.y }
      }))
    };
  }
  dispose() {
    this._disposed = true;
    this.uniforms.uUseInfiniteFieldCache.value = 0;
    this.uniforms.uInfiniteFieldReady.value.set(0, 0, 0);
    for (const level of this.levels) level.target.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.levels = [];
    this.queue = [];
  }
}
function validate(l) {
  for (const [name, min, max] of [
    ["viewRadius", 2, 32],
    ["triangleBudget", 0, 2e7],
    ["maxCreatesPerFrame", 1, 1024],
    ["streamBudgetMs", 0.1, 20],
    ["cacheResolution", 64, 1024]
  ]) {
    if (!Number.isFinite(l[name]) || l[name] < min || l[name] > max)
      throw new RangeError(`layout.${name} must be ${min}..${max}`);
  }
  for (const key of ["viewRadius", "maxCreatesPerFrame", "cacheResolution"])
    if (!Number.isInteger(l[key])) throw new TypeError(`layout.${key} must be an integer`);
}
const infiniteAdapter = {
  mode: "infinite",
  layoutDefaults: {
    viewRadius: 8,
    triangleBudget: 1e6,
    maxCreatesPerFrame: 16,
    streamBudgetMs: 1.5,
    cacheResolution: 256
  },
  validateLayout: validate,
  createMaterial: (t, octaves, program) => createInfiniteTerrainMaterial(t._uniforms, octaves, program, {
    variant: t._surface ? "surface" : "base"
  }),
  createRuntime(t) {
    return {
      world: null,
      cache: null,
      key: "",
      get group() {
        return this.world.group;
      },
      update(camera) {
        this.world.update(camera.position, camera);
        this.world.waterPlane.visible = false;
      },
      diagnostics() {
        const w = this.world;
        return {
          chunks: w.chunks.size,
          visible: w.visibleChunkCount,
          culled: w.culledChunkCount,
          lodCounts: [...w.lodCounts],
          cache: this.cache.diagnostics()
        };
      },
      dispose() {
        this.world?.dispose();
        this.cache?.dispose();
        this.waterMaterial?.dispose();
      }
    };
  },
  apply(t, c) {
    const r = t._runtime, l = c.layout, u = t._uniforms;
    const key = JSON.stringify([l.chunkSize, l.viewRadius, l.cacheResolution]);
    if (r.key !== key) {
      r.dispose();
      r.key = key;
      r.waterMaterial = createInfiniteWaterMaterial(u, c.source.octaves, t._stackGLSL);
      r.world = new InfiniteWorld(t.object, t._material, r.waterMaterial, {
        chunkSize: l.chunkSize,
        viewRadius: l.viewRadius,
        maxHeight: c.heightScale * 1.35 + 2,
        skirtDepth: Math.max(24, c.heightScale * 0.08),
        seaLevel: 0,
        lodSegments: c.quality.lodSegments
      });
      r.world.waterPlane.visible = false;
      r.cache = new InfiniteTerrainClipmap({
        renderer: t._renderer,
        uniforms: u,
        chunkSize: l.chunkSize,
        viewRadius: l.viewRadius,
        octaves: c.source.octaves,
        stackGLSL: t._stackGLSL,
        resolutions: [l.cacheResolution, l.cacheResolution, l.cacheResolution],
        requirePrepared: true
      });
    }
    r.world.setMaxCreatesPerFrame(l.maxCreatesPerFrame);
    r.world.setChunkStreamBudget(l.streamBudgetMs);
    r.world.setTriangleBudget(l.triangleBudget);
    r.world.setLodMultiplier(c.quality.lodDistanceScale);
    r.world.setViewRadius(l.viewRadius);
    r.world.setLodSegments(c.quality.lodSegments);
    r.world.setMorphEnabled(c.quality.morphEnabled);
    r.world.setMergeOptions({ enabled: c.quality.mergeEnabled });
    r.world.cullingEnabled = c.quality.cullingEnabled;
    r.world.updateSettings({
      maxHeight: c.heightScale * 1.35 + 2,
      skirtDepth: Math.max(24, c.heightScale * 0.08),
      seaLevel: c.seaLevel
    });
    u.uUseInfiniteFieldCache.value = 1;
  },
  async prepare(t, camera, signal, check = () => t._assertAlive()) {
    const cache = t._runtime.cache;
    const h = cache.prepareProgram(t.configuration.source.octaves, t._stackGLSL);
    try {
      for (const p of h.passes ?? [{ material: h.material ?? cache.material }])
        await compileMaterial(t._renderer, p.material, p.camera ?? camera, {
          geometry: p.mesh?.geometry.clone()
        });
      signal?.throwIfAborted();
      check();
      cache.publishPrepared(h);
    } catch (e) {
      cache.discardPrepared(h);
      throw e;
    }
    withRendererState(t._renderer, () => {
      for (let i = 0; i < 3; i++) cache.update(t._cameraPosition, t._revision);
    });
  },
  async sourceChanged(t, source, { signal, check, sourceChanged }) {
    if (sourceChanged)
      await this.prepare(t, t._viewCamera ?? new THREE.PerspectiveCamera(), signal, check);
    t._runtime.world.terrainMaterial = t._material;
    t._runtime.world.merge.material = t._material;
    t._runtime.world.batches.material = t._material;
  },
  update(t) {
    withRendererState(t._renderer, () => t._runtime.cache.update(t._cameraPosition, t._revision));
  },
  createProbe(t, material) {
    const geometry = t._runtime.world.batches.meshes[0].geometry.clone();
    const mesh = new THREE.InstancedMesh(geometry, material, 1);
    return { geometry, mesh };
  }
};
async function createInfiniteTerrain(options) {
  return new FiniteTerrain({ ...options, _world: infiniteAdapter });
}
export {
  createInfiniteTerrain as c
};
//# sourceMappingURL=InfiniteTerrain-Byuzg9_A.js.map
