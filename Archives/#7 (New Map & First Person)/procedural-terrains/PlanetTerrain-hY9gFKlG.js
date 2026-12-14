import * as THREE from "three";
import { b as buildChunkGeometry, s as setChunkBounds, a as stepTemporalLod, F as FiniteTerrain } from "./FiniteTerrain-DPFIbN3I.js";
import { P as PlanetHeightSampler } from "./PlanetHeightSampler-Dup5Wy3i.js";
import { C as COMMON_UNIFORMS_GLSL, N as NOISE_GLSL, B as BIOME_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { P as PLANET_UNIFORMS_GLSL, a as PLANET_NOISE_GLSL, d as PLANET_CLIMATE_GLSL, b as buildPlanetHeightGLSL } from "./planetGLSL-aN1hmKFv.js";
import { g as generateStackGLSL, d as defaultLegacyStack } from "./noiseStackCodegen-0ESotjGR.js";
import { c as createPlanetMaterial } from "./PlanetMaterial-BniJLcnd.js";
import { c as compileMaterial } from "./CompileMaterial-BY-NRuKS.js";
import { w as withRendererState } from "./RendererState-BwgUc9ze.js";
const FACES = [
  { o: [1, -1, -1], u: [0, 2, 0], v: [0, 0, 2] },
  // +X
  { o: [-1, -1, 1], u: [0, 2, 0], v: [0, 0, -2] },
  // -X
  { o: [-1, 1, -1], u: [0, 0, 2], v: [2, 0, 0] },
  // +Y
  { o: [-1, -1, 1], u: [0, 0, -2], v: [2, 0, 0] },
  // -Y
  { o: [-1, -1, 1], u: [2, 0, 0], v: [0, 2, 0] },
  // +Z
  { o: [1, -1, -1], u: [-2, 0, 0], v: [0, 2, 0] }
  // -Z
];
const DEFAULT_LOD_DISTANCES = [1.4, 2.6, 4.2];
class PlanetWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {() => THREE.ShaderMaterial} makeMaterial  — per-chunk material factory
   * @param {Object} opts
   * @param {number} opts.radius       — planet base radius (world units)
   * @param {number} opts.maxHeight    — terrain ceiling for bounds
   * @param {number} opts.skirtDepth   — radial skirt depth
   * @param {number} [opts.faceGrid]   — chunks per face side (default 8)
   * @param {number[]} [opts.lodSegments]  — per-LOD quads per chunk side
   * @param {number[]} [opts.lodDistances] — LOD thresholds (× chunk span)
   */
  constructor(scene, makeMaterial, opts) {
    this.scene = scene;
    this.makeMaterial = makeMaterial;
    this.radius = opts.radius;
    this.maxHeight = opts.maxHeight;
    this.skirtDepth = opts.skirtDepth;
    this.faceGrid = opts.faceGrid || 8;
    this.lodSegments = opts.lodSegments ? [...opts.lodSegments] : [64, 32, 16, 8];
    this.wireframe = false;
    this.cullingEnabled = true;
    this.horizonCulling = true;
    this.cullingAggressiveness = 1;
    this.mergeEnabled = true;
    this.mergeQuadsPerChunk = 8;
    this.mergeDistance = 4;
    this.allowRootMerge = true;
    this._faceTrees = [];
    this._mergedPatches = [];
    this._mergeGeo = /* @__PURE__ */ new Map();
    this._patchBatches = /* @__PURE__ */ new Map();
    this._patchMaterial = null;
    this._patchUploadKey = "";
    this._patchSerial = 0;
    this._instancesDirty = true;
    this._mergeDebug = false;
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
    this.chunkSpan = this.radius * 2 / this.faceGrid;
    this._baseLodThresholds = opts.lodDistances ? [...opts.lodDistances] : [...DEFAULT_LOD_DISTANCES];
    this.lodThresholds = this._baseLodThresholds.map((m) => m * this.chunkSpan);
    this._lodRebuildQueue = [];
    this._targetSegments = null;
    this.triangleBudget = 0;
    this._budgetScale = 1;
    this._budgetCheckAt = 0;
    this.group = new THREE.Group();
    this.group.name = "planet-world";
    this.scene.add(this.group);
    this.geometries = this.lodSegments.map((res, lod) => {
      const geo = buildChunkGeometry(res, lod, { morph: true });
      setChunkBounds(geo, 1, this.maxHeight, this.skirtDepth);
      return geo;
    });
    this.chunks = [];
    this.materials = [];
    this._buildChunks();
    this._buildInstancedBatches();
    this.activeChunkCount = this.chunks.length;
    this.visibleChunkCount = this.chunks.length;
    this.culledChunkCount = 0;
    this.lodCounts = [0, 0, 0, 0];
    this._frustum = new THREE.Frustum();
    this._projView = new THREE.Matrix4();
    this._tmp = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
  }
  _buildChunks() {
    const g = this.faceGrid;
    this._faceTrees = [];
    for (const face of FACES) {
      const o = new THREE.Vector3(...face.o);
      const U = new THREE.Vector3(...face.u);
      const V = new THREE.Vector3(...face.v);
      const cu = U.clone().multiplyScalar(1 / g);
      const cv = V.clone().multiplyScalar(1 / g);
      const cells = Array.from({ length: g }, () => new Array(g).fill(null));
      for (let j = 0; j < g; j++) {
        for (let i = 0; i < g; i++) {
          const origin = o.clone().addScaledVector(U, i / g).addScaledVector(V, j / g);
          const centerDir = origin.clone().addScaledVector(cu, 0.5).addScaledVector(cv, 0.5).normalize();
          const worldCenter = centerDir.clone().multiplyScalar(this.radius + this.maxHeight * 0.5);
          const boundRadius = this._patchBoundRadius(origin, cu, cv, worldCenter);
          const chunk = {
            origin,
            faceU: cu.clone(),
            faceV: cv.clone(),
            centerDir,
            worldCenter,
            boundRadius,
            lod: 3,
            merged: false,
            visible: true,
            morph: 0,
            fresh: true,
            forceLod3: false
          };
          this.chunks.push(chunk);
          cells[j][i] = chunk;
        }
      }
      let size = 1;
      while (size < g) size *= 2;
      const root = this._buildFaceNode(o, U, V, cells, 0, 0, size, 0);
      if (root) this._faceTrees.push(root);
    }
  }
  _buildInstancedBatches() {
    const capacity = Math.max(1, this.chunks.length);
    this.batches = this.geometries.map((geometry, lod) => {
      const instancedGeometry = geometry.clone();
      const origins = new Float32Array(capacity * 3);
      const faceUs = new Float32Array(capacity * 3);
      const faceVs = new Float32Array(capacity * 3);
      instancedGeometry.setAttribute("aFaceOrigin", new THREE.InstancedBufferAttribute(origins, 3));
      instancedGeometry.setAttribute("aFaceU", new THREE.InstancedBufferAttribute(faceUs, 3));
      instancedGeometry.setAttribute("aFaceV", new THREE.InstancedBufferAttribute(faceVs, 3));
      const morphs = new Float32Array(capacity);
      instancedGeometry.setAttribute("aMorphK", new THREE.InstancedBufferAttribute(morphs, 1));
      const material = this.makeMaterial();
      material.wireframe = this.wireframe;
      this.materials.push(material);
      const mesh = new THREE.InstancedMesh(instancedGeometry, material, capacity);
      mesh.name = `planet-lod-${lod}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      return { mesh, geometry: instancedGeometry, material, origins, faceUs, faceVs, morphs };
    });
    this._uploadInstancedBatches();
  }
  _uploadInstancedBatches() {
    if (!this.batches) return;
    this._instancesDirty = false;
    const counts = new Uint32Array(this.batches.length);
    for (const chunk of this.chunks) {
      if (chunk.merged || !chunk.visible) continue;
      const batch = this.batches[chunk.lod];
      const index = counts[chunk.lod]++;
      chunk.origin.toArray(batch.origins, index * 3);
      chunk.faceU.toArray(batch.faceUs, index * 3);
      chunk.faceV.toArray(batch.faceVs, index * 3);
      batch.morphs[index] = chunk.morph;
    }
    for (let lod = 0; lod < this.batches.length; lod++) {
      const batch = this.batches[lod];
      batch.mesh.count = counts[lod];
      batch.mesh.visible = counts[lod] > 0;
      for (const name of ["aFaceOrigin", "aFaceU", "aFaceV", "aMorphK"]) {
        const attribute = batch.geometry.getAttribute(name);
        attribute.needsUpdate = true;
        attribute.clearUpdateRanges?.();
        attribute.addUpdateRange?.(0, counts[lod] * attribute.itemSize);
      }
    }
  }
  // Conservative world-space bounding-sphere radius for a face rectangle
  // spanning [origin, origin+u, origin+v] projected to the displaced sphere.
  _patchBoundRadius(origin, u, v, worldCenter) {
    let br = 0;
    const cornerR = this.radius + this.maxHeight;
    for (let cy = 0; cy <= 1; cy++) {
      for (let cx = 0; cx <= 1; cx++) {
        const cw = origin.clone().addScaledVector(u, cx).addScaledVector(v, cy).normalize().multiplyScalar(cornerR);
        br = Math.max(br, cw.distanceTo(worldCenter));
      }
    }
    return br * 1.05;
  }
  // Build a quadtree node over face cells [x0,x0+size)×[z0,z0+size). Leaves wrap
  // the existing chunk; internal nodes own a lazily-built curved patch mesh.
  _buildFaceNode(O, U, V, cells, x0, z0, size, level) {
    const g = this.faceGrid;
    if (size === 1) {
      const chunk = z0 < g && x0 < g ? cells[z0][x0] : null;
      if (!chunk) return null;
      chunk.merged = false;
      return {
        leaf: true,
        chunk,
        children: null,
        chunks: [chunk],
        level,
        full: true,
        centerDir: chunk.centerDir,
        worldCenter: chunk.worldCenter,
        boundRadius: chunk.boundRadius,
        spanWorld: this.chunkSpan,
        mesh: null,
        material: null,
        merged: false
      };
    }
    const half = size / 2;
    const offs = [[x0, z0], [x0 + half, z0], [x0, z0 + half], [x0 + half, z0 + half]];
    const children = [];
    const chunks = [];
    for (const [ox, oz] of offs) {
      const child = this._buildFaceNode(O, U, V, cells, ox, oz, half, level + 1);
      if (child) {
        children.push(child);
        for (const c of child.chunks) chunks.push(c);
      }
    }
    if (!children.length) return null;
    const full = x0 + size <= g && z0 + size <= g;
    if (!full && children.length === 1) return children[0];
    const g_ = g;
    const faceOrigin = O.clone().addScaledVector(U, x0 / g_).addScaledVector(V, z0 / g_);
    const faceU = U.clone().multiplyScalar(size / g_);
    const faceV = V.clone().multiplyScalar(size / g_);
    const centerDir = faceOrigin.clone().addScaledVector(faceU, 0.5).addScaledVector(faceV, 0.5).normalize();
    const worldCenter = centerDir.clone().multiplyScalar(this.radius + this.maxHeight * 0.5);
    return {
      leaf: false,
      chunk: null,
      children,
      chunks,
      level,
      full,
      n: size,
      faceOrigin,
      faceU,
      faceV,
      centerDir,
      worldCenter,
      boundRadius: this._patchBoundRadius(faceOrigin, faceU, faceV, worldCenter),
      spanWorld: size * this.chunkSpan,
      merged: false,
      visible: false,
      patchKey: null,
      patchRes: 0,
      patchLod: 0,
      serial: null
    };
  }
  setWireframe(on) {
    this.wireframe = on;
    for (const m of this.materials) m.wireframe = on;
  }
  /** Swap the compile-time octave count on every chunk material (the program
   *  is shared and already cached, so this is instant once warmed). */
  setOctaves(oct) {
    for (const m of this.materials) {
      if (m.defines.OCTAVES !== oct) {
        m.defines.OCTAVES = oct;
        m.needsUpdate = true;
      }
    }
  }
  setLodDistances(distances) {
    this._baseLodThresholds = [...distances];
    this._recalcLodThresholds();
  }
  _recalcLodThresholds() {
    this.lodThresholds = this._baseLodThresholds.map(
      (m) => m * this.chunkSpan * this._budgetScale
    );
  }
  // --- temporal geomorph -----------------------------------------------------
  // LOD decisions are unchanged; each change is animated instead of popping.
  // chunk.lod is the rendered grid, chunk.morph (0..1) how far its odd vertices
  // have slid onto the next-coarser grid (uploaded as the aMorphK attribute).
  setMorphEnabled(enabled) {
    this.morphEnabled = !!enabled;
  }
  _stepChunkLod(chunk, target, step) {
    stepTemporalLod(chunk, target, step, this.lodSegments, this.morphEnabled !== false);
  }
  _publishMorph() {
    const u = this.materials[0]?.uniforms?.uLodGridSegments;
    if (u) u.value.set(this.lodSegments[0], this.lodSegments[1], this.lodSegments[2], this.lodSegments[3]);
  }
  /** Change per-LOD segment counts — rebuilt gradually (one level/frame). */
  setLodSegments(segments) {
    const same = segments.length === this.lodSegments.length && segments.every((s, i) => s === this.lodSegments[i]) && !this._lodRebuildQueue.length;
    if (same) return;
    this._targetSegments = [...segments];
    this._lodRebuildQueue = [3, 2, 1, 0];
  }
  _processLodRebuild() {
    if (!this._lodRebuildQueue.length || !this._targetSegments) return;
    const lod = this._lodRebuildQueue.shift();
    const res = this._targetSegments[lod];
    if (res === this.lodSegments[lod]) return;
    const geo = buildChunkGeometry(res, lod, { morph: true });
    setChunkBounds(geo, 1, this.maxHeight, this.skirtDepth);
    const old = this.geometries[lod];
    this.geometries[lod] = geo;
    this.lodSegments[lod] = res;
    if (this.batches?.[lod]) {
      const batch = this.batches[lod];
      const instancedGeometry = geo.clone();
      instancedGeometry.setAttribute("aFaceOrigin", new THREE.InstancedBufferAttribute(batch.origins, 3));
      instancedGeometry.setAttribute("aFaceU", new THREE.InstancedBufferAttribute(batch.faceUs, 3));
      instancedGeometry.setAttribute("aFaceV", new THREE.InstancedBufferAttribute(batch.faceVs, 3));
      instancedGeometry.setAttribute("aMorphK", new THREE.InstancedBufferAttribute(batch.morphs, 1));
      batch.geometry.dispose();
      batch.geometry = instancedGeometry;
      batch.mesh.geometry = instancedGeometry;
      this._instancesDirty = true;
    }
    old.dispose();
  }
  setTriangleBudget(n) {
    this.triangleBudget = n;
    if (!n) {
      this._budgetScale = 1;
      this._recalcLodThresholds();
    }
  }
  notifyTriangles(triangles) {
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
  /** Tune the merge layer (performance settings). */
  setMergeOptions({ enabled, quadsPerChunk, mergeDistance, macroEnabled } = {}) {
    if (enabled !== void 0) {
      this.mergeEnabled = !!enabled;
      if (!this.mergeEnabled) this._restoreMerge();
    }
    if (macroEnabled !== void 0) this.allowRootMerge = !!macroEnabled;
    if (mergeDistance !== void 0 && Number.isFinite(+mergeDistance)) {
      this.mergeDistance = Math.max(0.5, +mergeDistance);
    }
    if (quadsPerChunk !== void 0) {
      const v = Math.max(2, Math.round(quadsPerChunk));
      if (v !== this.mergeQuadsPerChunk) {
        this.mergeQuadsPerChunk = v;
        this._disposePatchMeshes();
      }
    }
  }
  /** Toggle the merge-debug surface tint (drives the shared uMergeDebug). */
  setMergeDebug(on) {
    this._mergeDebug = !!on;
    const u = this.materials[0]?.uniforms?.uMergeDebug;
    if (u) u.value = this._mergeDebug ? 1 : 0;
  }
  update(cameraPos, camera, debug = {}) {
    this._processLodRebuild();
    this._publishMorph();
    const nowMs = performance.now();
    const dt = this._lastUpdateAt == null ? 0 : Math.min(0.1, Math.max(0, (nowMs - this._lastUpdateAt) / 1e3));
    this._lastUpdateAt = nowMs;
    const morphStep = dt / Math.max(0.05, this.morphDuration ?? 0.4);
    for (const c of this.chunks) c.forceLod3 = false;
    const [t0, t1, t2] = this.lodThresholds;
    const counts = [0, 0, 0, 0];
    const freezeCulling = !!debug.freezeCulling;
    const freezeLod = !!debug.freezeLod;
    const camLen = this._camDir.copy(cameraPos).length();
    this._camDir.multiplyScalar(camLen > 1e-3 ? 1 / camLen : 0);
    const base = this.radius / Math.max(camLen, 1);
    const margin = 0.08 + (1 - this.cullingAggressiveness) * 0.1;
    const horizonCos = base - margin;
    if (!freezeCulling && camera) {
      this._projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projView);
    }
    if (this.mergeEnabled && !freezeLod) {
      this._mergedPatches.length = 0;
      this._hiddenByMerge = 0;
      for (const root of this._faceTrees) this._foldPass(root, cameraPos);
      this.mergedGroupCount = this._mergedPatches.length;
      this.savedDrawCalls = Math.max(0, this._hiddenByMerge - this._mergedPatches.length);
    }
    let visible = 0, culled = 0;
    let morphing = 0;
    let dirty = this._instancesDirty;
    for (const c of this.chunks) {
      if (c.merged) {
        if (c.visible) {
          c.visible = false;
          dirty = true;
        }
        continue;
      }
      const d = this._tmp.copy(c.worldCenter).sub(cameraPos).length();
      const lod = c.forceLod3 ? 3 : d < t0 ? 0 : d < t1 ? 1 : d < t2 ? 2 : 3;
      const prevLod = c.lod;
      const prevMorph = c.morph;
      if (!freezeLod) this._stepChunkLod(c, lod, morphStep);
      if (c.morph > 0 || c.lod !== lod) morphing++;
      counts[c.lod]++;
      let show = c.visible;
      if (!freezeCulling) {
        show = this._isVisible(c.centerDir, c.worldCenter, c.boundRadius, camLen, horizonCos, camera);
      }
      if (show !== c.visible || c.lod !== prevLod || c.morph !== prevMorph) dirty = true;
      c.visible = show;
      if (show) visible++;
      else culled++;
    }
    if (dirty) this._uploadInstancedBatches();
    for (const p of this._mergedPatches) {
      let show = p.visible;
      if (!freezeCulling) {
        show = this._isVisible(p.centerDir, p.worldCenter, p.boundRadius, camLen, horizonCos, camera);
      }
      p.visible = show;
      if (show) visible++;
      else culled++;
    }
    this._uploadPatchBatches();
    this.lodCounts = counts;
    this.activeChunkCount = this.chunks.length;
    this.visibleChunkCount = visible;
    this.culledChunkCount = culled;
    this.morphingChunkCount = morphing;
  }
  // Horizon (back-of-planet) + frustum visibility test for one patch/chunk.
  _isVisible(centerDir, worldCenter, boundRadius, camLen, horizonCos, camera) {
    if (!this.cullingEnabled) return true;
    if (this.horizonCulling && camLen > this.radius && this._camDir.dot(centerDir) < horizonCos) {
      return false;
    }
    if (camera && !this._frustum.intersectsSphere(_sphere.set(worldCenter, boundRadius))) {
      return false;
    }
    return true;
  }
  // --- merge traversal -----------------------------------------------------
  _foldPass(node, camPos) {
    if (node.leaf) {
      if (node.chunk.merged) {
        node.chunk.merged = false;
        this._instancesDirty = true;
      }
      return;
    }
    const canFold = node.full && (this.allowRootMerge || node.level > 0);
    if (canFold) {
      const nearest = this._tmp.copy(node.worldCenter).sub(camPos).length() - node.boundRadius;
      const foldDist = node.spanWorld * this.mergeDistance * this._budgetScale;
      const want = node.merged ? nearest > foldDist * 0.85 : nearest > foldDist;
      const ready = node.merged || this.morphEnabled === false || node.chunks.every((c) => c.lod === 3 && c.morph === 0);
      if (want && !ready) {
        for (const c of node.chunks) c.forceLod3 = true;
      }
      if (want && ready) {
        if (!node.merged) this._foldPatch(node);
        this._mergedPatches.push(node);
        this._hiddenByMerge += node.chunks.length;
        return;
      }
    }
    if (node.merged) this._unfoldPatch(node);
    for (const child of node.children) this._foldPass(child, camPos);
  }
  _foldPatch(node) {
    node.merged = true;
    if (!node.patchKey) {
      const tier = Math.max(1, Math.round(Math.log2(node.n)));
      node.patchRes = Math.min(160, Math.max(8, node.n * this.mergeQuadsPerChunk));
      node.patchLod = 3 + Math.min(5, tier);
      node.patchKey = `${node.patchRes}:${node.patchLod}`;
    }
    node.visible = true;
    this._instancesDirty = true;
    for (const c of node.chunks) {
      c.merged = true;
      c.visible = false;
    }
    this._forEachDescendantInternal(node, (d) => {
      d.merged = false;
      d.visible = false;
    });
  }
  _unfoldPatch(node) {
    node.merged = false;
    node.visible = false;
    this._instancesDirty = true;
  }
  _ensurePatchMaterial() {
    if (this._patchMaterial) return this._patchMaterial;
    const mat = this.makeMaterial();
    mat.wireframe = this.wireframe;
    const liveOct = this.materials[0]?.defines?.OCTAVES;
    if (liveOct !== void 0 && mat.defines.OCTAVES !== liveOct) {
      mat.defines.OCTAVES = liveOct;
      mat.needsUpdate = true;
    }
    this.materials.push(mat);
    this._patchMaterial = mat;
    return mat;
  }
  // Upper bound of simultaneously folded patches sharing one grid size.
  _patchCapacity(key) {
    let n = 0;
    this._forEachInternal((node) => {
      if (!node.full) return;
      const tier = Math.max(1, Math.round(Math.log2(node.n)));
      const res = Math.min(160, Math.max(8, node.n * this.mergeQuadsPerChunk));
      if (`${res}:${3 + Math.min(5, tier)}` === key) n++;
    });
    return Math.max(1, n);
  }
  _ensurePatchBatch(node) {
    let batch = this._patchBatches.get(node.patchKey);
    if (batch) return batch;
    const capacity = this._patchCapacity(node.patchKey);
    const geometry = this._mergeGeometry(node.patchRes, node.patchLod).clone();
    const origins = new Float32Array(capacity * 3);
    const faceUs = new Float32Array(capacity * 3);
    const faceVs = new Float32Array(capacity * 3);
    geometry.setAttribute("aFaceOrigin", new THREE.InstancedBufferAttribute(origins, 3));
    geometry.setAttribute("aFaceU", new THREE.InstancedBufferAttribute(faceUs, 3));
    geometry.setAttribute("aFaceV", new THREE.InstancedBufferAttribute(faceVs, 3));
    geometry.setAttribute("aMorph", new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
    geometry.setAttribute("aMorphK", new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
    const mesh = new THREE.InstancedMesh(geometry, this._ensurePatchMaterial(), capacity);
    mesh.name = `planet-patch-${node.patchKey}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    batch = { mesh, geometry, origins, faceUs, faceVs, capacity };
    this._patchBatches.set(node.patchKey, batch);
    return batch;
  }
  _uploadPatchBatches() {
    let key = "";
    for (const p of this._mergedPatches) {
      if (!p.visible) continue;
      if (p.serial == null) p.serial = ++this._patchSerial;
      key += `${p.serial},`;
    }
    if (key === this._patchUploadKey) return;
    this._patchUploadKey = key;
    const counts = /* @__PURE__ */ new Map();
    for (const p of this._mergedPatches) {
      if (!p.visible) continue;
      const batch = this._ensurePatchBatch(p);
      const index = counts.get(batch) || 0;
      if (index >= batch.capacity) continue;
      counts.set(batch, index + 1);
      p.faceOrigin.toArray(batch.origins, index * 3);
      p.faceU.toArray(batch.faceUs, index * 3);
      p.faceV.toArray(batch.faceVs, index * 3);
    }
    for (const batch of this._patchBatches.values()) {
      const count = counts.get(batch) || 0;
      batch.mesh.count = count;
      batch.mesh.visible = count > 0;
      for (const name of ["aFaceOrigin", "aFaceU", "aFaceV"]) {
        const attribute = batch.geometry.getAttribute(name);
        attribute.needsUpdate = true;
        attribute.clearUpdateRanges?.();
        attribute.addUpdateRange?.(0, count * attribute.itemSize);
      }
    }
  }
  _hidePatchBatches() {
    for (const batch of this._patchBatches.values()) {
      batch.mesh.count = 0;
      batch.mesh.visible = false;
    }
    this._patchUploadKey = "";
  }
  _disposePatchBatches() {
    for (const batch of this._patchBatches.values()) {
      this.group.remove(batch.mesh);
      batch.geometry.dispose();
    }
    this._patchBatches.clear();
    this._patchUploadKey = "";
  }
  _mergeGeometry(res, aLod) {
    const key = `${res}:${aLod}`;
    let geo = this._mergeGeo.get(key);
    if (!geo) {
      geo = buildChunkGeometry(res, aLod);
      setChunkBounds(geo, 1, this.maxHeight, this.skirtDepth);
      this._mergeGeo.set(key, geo);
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
    for (const root of this._faceTrees) rec(root);
  }
  _restoreMerge() {
    for (const c of this.chunks) {
      c.merged = false;
    }
    this._forEachInternal((n) => {
      n.merged = false;
      n.visible = false;
    });
    this._mergedPatches.length = 0;
    this._hidePatchBatches();
    this._instancesDirty = true;
    this.mergedGroupCount = 0;
    this.savedDrawCalls = 0;
  }
  _disposePatchMeshes() {
    this._disposePatchBatches();
    this._forEachInternal((n) => {
      n.merged = false;
      n.visible = false;
      n.patchKey = null;
    });
    for (const c of this.chunks) c.merged = false;
    this._mergedPatches.length = 0;
    this._instancesDirty = true;
  }
  dispose() {
    this._disposePatchBatches();
    this._patchMaterial = null;
    for (const geo of this._mergeGeo.values()) geo.dispose();
    this._mergeGeo.clear();
    this._faceTrees = [];
    this._mergedPatches.length = 0;
    for (const batch of this.batches || []) {
      this.group.remove(batch.mesh);
      batch.geometry.dispose();
    }
    this.batches = [];
    this.chunks = [];
    for (const m of this.materials) m.dispose();
    this.materials = [];
    for (const geo of this.geometries) geo.dispose();
    this.geometries = [];
    this.scene.remove(this.group);
  }
}
const _sphere = new THREE.Sphere();
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
const BAKE_VERTEX = (
  /* glsl */
  `
varying vec3 vDir;
void main() {
  vDir = position;                       // origin-centred box → position is the ray
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
);
const buildBakeFragment = (planetHeightGLSL) => (
  /* glsl */
  `
precision highp float;

${COMMON_UNIFORMS_GLSL}
${PLANET_UNIFORMS_GLSL}
${NOISE_GLSL}
${BIOME_GLSL}
${PLANET_NOISE_GLSL}
${planetHeightGLSL}

varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);

  vec3 ref = abs(dir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t1 = normalize(cross(ref, dir));
  vec3 t2 = cross(dir, t1);
  float eps = uPlanetEps;
  vec3 dA = normalize(dir + t1 * eps);
  vec3 dB = normalize(dir + t2 * eps);
  // Same single-copy sampling loop as the live planet fragment.
  vec3 samples = vec3(0.0);
  for (int sampleIndex = 0; sampleIndex < 3 + uLoopGuard; sampleIndex++) {
    vec3 sampleDir = sampleIndex == 1 ? dA : sampleIndex == 2 ? dB : dir;
    samples[sampleIndex] = heightAt3D(sampleDir);
  }
  float hC = samples.x;
  float hA = samples.y;
  float hB = samples.z;
  vec3 pC = dir * (uPlanetRadius + hC);
  vec3 pA = dA * (uPlanetRadius + hA);
  vec3 pB = dB * (uPlanetRadius + hB);
  vec3 nGeo = normalize(cross(pA - pC, pB - pC));
  if (dot(nGeo, dir) < 0.0) nGeo = -nGeo;
  float h01 = hC / max(uHeightScale, 1e-3);
  gl_FragColor = vec4(nGeo * 0.5 + 0.5, h01);
}
`
);
const CLIMATE_BAKE_FRAGMENT = (
  /* glsl */
  `
precision highp float;

${COMMON_UNIFORMS_GLSL}
${PLANET_UNIFORMS_GLSL}
${NOISE_GLSL}
${BIOME_GLSL}
${PLANET_NOISE_GLSL}
${PLANET_CLIMATE_GLSL}

varying vec3 vDir;

void main() {
  Climate c = planetClimateAt(normalize(vDir));
  gl_FragColor = vec4(c.temp, c.moist, c.cont, c.erosion);
}
`
);
class PlanetHeightBaker {
  /**
   * @param {object} opts
   * @param {THREE.WebGLRenderer} opts.renderer
   * @param {object} opts.uniforms   shared terrain uniforms (live objects)
   * @param {number} [opts.size]     cube face resolution (default 1024)
   */
  constructor({ renderer, uniforms, size = 1024, previewSize = 256, climateSize = 512, requirePrepared = false }) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    this.size = size;
    this._requirePrepared = requirePrepared;
    this.previewSize = Math.min(size, Math.max(16, previewSize));
    this.previewTarget = this._makeTarget(this.previewSize, "PlanetHeightNormalPreviewRGBA16F");
    this.target = this._makeTarget(size, "PlanetHeightNormalRGBA16F");
    this.previewCamera = new THREE.CubeCamera(0.05, 10, this.previewTarget);
    this.cubeCam = new THREE.CubeCamera(0.05, 10, this.target);
    this.bakeScene = new THREE.Scene();
    this.material = null;
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    this.mesh.frustumCulled = false;
    this.bakeScene.add(this.mesh);
    this.climateSize = Math.max(16, Math.min(size, climateSize));
    this.climateTarget = this._makeTarget(this.climateSize, "PlanetClimateRGBA16F");
    this.climateCam = new THREE.CubeCamera(0.05, 10, this.climateTarget);
    this.climateScene = new THREE.Scene();
    this.climateMaterial = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { OCTAVES: 1, PLANET_MODE: 1 },
      vertexShader: BAKE_VERTEX,
      fragmentShader: CLIMATE_BAKE_FRAGMENT,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false
    });
    this.climateMesh = new THREE.Mesh(this.mesh.geometry, this.climateMaterial);
    this.climateMesh.frustumCulled = false;
    this.climateScene.add(this.climateMesh);
    this._climatePrepared = false;
    this._climateTexture = null;
    this._octaves = -1;
    this._stackSig = null;
    this._programSerial = 0;
    this._programPrepared = false;
    this._pendingProgram = null;
    this._phase = "idle";
    this._face = 0;
    this._texture = null;
  }
  get texture() {
    return this._texture;
  }
  /** Climate cube of the last completed bake (null while re-baking). */
  get climateTexture() {
    return this._climateTexture;
  }
  get phase() {
    return this._phase;
  }
  get ready() {
    return !!this._texture;
  }
  get complete() {
    return this._phase === "complete";
  }
  _makeTarget(size, name) {
    const target = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      generateMipmaps: false
    });
    target.texture.colorSpace = THREE.NoColorSpace;
    target.texture.name = name;
    return target;
  }
  _makeProgramMaterial(octaves, stackGLSL) {
    return new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { OCTAVES: octaves, PLANET_MODE: 1 },
      vertexShader: BAKE_VERTEX,
      fragmentShader: buildBakeFragment(buildPlanetHeightGLSL(stackGLSL.body3d)),
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false
    });
  }
  _ensureMaterial(octaves, stackGLSL) {
    const programSig = stackGLSL.heightSig || stackGLSL.sig;
    if (this.material && this._octaves === octaves && this._stackSig === programSig) return;
    const next = this._makeProgramMaterial(octaves, stackGLSL);
    if (this.material) this.material.dispose();
    this.material = next;
    this.mesh.material = this.material;
    this._octaves = octaves;
    this._stackSig = programSig;
    this._programPrepared = false;
    this._programSerial++;
  }
  prepareProgram(octaves, stackGLSL = DEFAULT_STACK_GLSL) {
    const programSig = stackGLSL.heightSig || stackGLSL.sig;
    const pending = this._pendingProgram?.serial === this._programSerial ? this._pendingProgram : null;
    if (pending && pending.octaves === octaves && pending.stackSig === programSig) {
      pending.refs++;
      return this._preparedHandle(pending);
    }
    const current = this._programPrepared && this._octaves === octaves && this._stackSig === programSig;
    if (current) {
      if (pending) {
        this._programSerial++;
        this._pendingProgram = null;
      }
      return {
        serial: this._programSerial,
        current: true,
        octaves,
        stackSig: programSig,
        passes: this._climatePasses()
      };
    }
    const serial = ++this._programSerial;
    this._pendingProgram = {
      serial,
      octaves,
      stackSig: programSig,
      material: this._makeProgramMaterial(octaves, stackGLSL),
      refs: 1,
      published: false
    };
    return this._preparedHandle(this._pendingProgram);
  }
  _preparedHandle(shared) {
    const preview = this.previewSize < this.size;
    const cubeCamera = preview ? this.previewCamera : this.cubeCam;
    const renderTarget = preview ? this.previewTarget : this.target;
    if (cubeCamera.parent === null) cubeCamera.updateMatrixWorld();
    if (cubeCamera.coordinateSystem !== this.renderer.coordinateSystem) {
      cubeCamera.coordinateSystem = this.renderer.coordinateSystem;
      cubeCamera.updateCoordinateSystem();
    }
    const { serial, material, octaves, stackSig } = shared;
    return {
      serial,
      current: false,
      material,
      octaves,
      stackSig,
      shared,
      passes: [{
        scene: this.bakeScene,
        camera: cubeCamera.children[0],
        mesh: this.mesh,
        material,
        renderTarget,
        activeCubeFace: 0,
        activeMipmapLevel: 0,
        disableXr: true
      }, ...this._climatePasses()]
    };
  }
  _climatePasses() {
    if (this._climatePrepared) return [];
    if (this.climateCam.parent === null) this.climateCam.updateMatrixWorld();
    if (this.climateCam.coordinateSystem !== this.renderer.coordinateSystem) {
      this.climateCam.coordinateSystem = this.renderer.coordinateSystem;
      this.climateCam.updateCoordinateSystem();
    }
    return [{
      scene: this.climateScene,
      camera: this.climateCam.children[0],
      mesh: this.climateMesh,
      material: this.climateMaterial,
      renderTarget: this.climateTarget,
      activeCubeFace: 0,
      activeMipmapLevel: 0,
      disableXr: true
    }];
  }
  publishPrepared(handle) {
    if (!handle || handle.serial !== this._programSerial) return false;
    if (!handle.current && handle.material !== this.material) {
      const previous = this.material;
      this.material = handle.material;
      this.mesh.material = this.material;
      this._octaves = handle.octaves;
      this._stackSig = handle.stackSig;
      previous?.dispose();
    }
    handle.published = true;
    this._climatePrepared = true;
    if (handle.shared) {
      handle.shared.published = true;
      if (this._pendingProgram === handle.shared) this._pendingProgram = null;
    }
    this._programPrepared = true;
    return true;
  }
  discardPrepared(handle) {
    const shared = handle?.shared;
    if (shared) {
      shared.refs = Math.max(0, shared.refs - 1);
      if (shared.refs > 0) return;
      if (this._pendingProgram === shared) this._pendingProgram = null;
    }
    if (handle?.material && !handle.published && !shared?.published && handle.material !== this.material) {
      handle.material.dispose();
    }
  }
  /** Start a progressive bake. One call to step() renders exactly one face. */
  begin(octaves, stackGLSL = DEFAULT_STACK_GLSL) {
    const programSig = stackGLSL.heightSig || stackGLSL.sig;
    if (this._requirePrepared && (!this._programPrepared || !this.material || this._octaves !== octaves || this._stackSig !== programSig)) {
      return false;
    }
    this._ensureMaterial(octaves, stackGLSL);
    this._texture = null;
    this._climateTexture = null;
    this._phase = this.previewSize < this.size ? "preview" : "full";
    this._face = 0;
  }
  step() {
    if (this._phase === "idle" || this._phase === "complete") {
      return { updated: false, ready: this.ready, complete: this.complete, texture: this.texture };
    }
    if (this._phase === "climate") {
      this._renderFace(this.climateCam, this.climateTarget, this._face, this.climateScene);
      this._face += 1;
      if (this._face >= 6) {
        this._climateTexture = this.climateTarget.texture;
        this._phase = "complete";
      }
      return {
        updated: true,
        ready: this.ready,
        complete: this.complete,
        texture: this.texture,
        phase: this._phase,
        face: this._face
      };
    }
    const preview = this._phase === "preview";
    const cubeCamera = preview ? this.previewCamera : this.cubeCam;
    const target = preview ? this.previewTarget : this.target;
    this._renderFace(cubeCamera, target, this._face);
    this._face += 1;
    if (this._face >= 6) {
      target.texture.needsPMREMUpdate = true;
      this._texture = target.texture;
      if (preview) {
        this._phase = "full";
        this._face = 0;
      } else if (this._climatePrepared || !this._requirePrepared) {
        this._phase = "climate";
        this._face = 0;
      } else {
        this._phase = "complete";
      }
    }
    return {
      updated: true,
      ready: this.ready,
      complete: this.complete,
      texture: this.texture,
      phase: this._phase,
      face: this._face
    };
  }
  _renderFace(cubeCamera, target, face, scene = this.bakeScene) {
    const r = this.renderer;
    if (cubeCamera.parent === null) cubeCamera.updateMatrixWorld();
    if (cubeCamera.coordinateSystem !== r.coordinateSystem) {
      cubeCamera.coordinateSystem = r.coordinateSystem;
      cubeCamera.updateCoordinateSystem();
    }
    const previousTarget = r.getRenderTarget();
    const previousFace = r.getActiveCubeFace?.() ?? 0;
    const previousMip = r.getActiveMipmapLevel?.() ?? 0;
    const previousXr = r.xr?.enabled;
    try {
      if (r.xr) r.xr.enabled = false;
      r.setRenderTarget(target, face, 0);
      r.render(scene, cubeCamera.children[face]);
    } finally {
      r.setRenderTarget(previousTarget, previousFace, previousMip);
      if (r.xr && previousXr !== void 0) r.xr.enabled = previousXr;
    }
  }
  /** Compatibility helper for tools that explicitly request a blocking bake. */
  bake(octaves, stackGLSL = DEFAULT_STACK_GLSL) {
    this.begin(octaves, stackGLSL);
    while (!this.complete) this.step();
  }
  dispose() {
    this.previewTarget.dispose();
    this.target.dispose();
    this.climateTarget.dispose();
    this.climateMaterial.dispose();
    this._climateTexture = null;
    this.mesh.geometry.dispose();
    if (this.material) this.material.dispose();
    this.material = null;
  }
}
const planetAdapter = {
  mode: "planet",
  layoutDefaults: { radius: 16e3, faceGrid: 8, triangleBudget: 1e6, bakeResolution: 256 },
  validateLayout(l) {
    for (const [key, min, max] of [
      ["radius", 10, 1e8],
      ["faceGrid", 1, 32],
      ["triangleBudget", 0, 2e7],
      ["bakeResolution", 16, 2048]
    ])
      if (!Number.isFinite(l[key]) || l[key] < min || l[key] > max)
        throw new RangeError(`Invalid layout.${key}`);
    if (!Number.isInteger(l.faceGrid) || !Number.isInteger(l.bakeResolution))
      throw new TypeError("Planet grid and bake resolution must be integers");
  },
  createMaterial: (t, oct, program) => createPlanetMaterial(t._uniforms, oct, program),
  createRuntime(t) {
    return {
      world: null,
      baker: null,
      key: "",
      sampler: new PlanetHeightSampler(
        t._uniforms,
        () => ({ octaves: t.configuration.source.octaves, radius: t.configuration.layout.radius }),
        t._stack
      ),
      get group() {
        return this.world.group;
      },
      update(camera) {
        this.world.update(camera.position, camera);
      },
      diagnostics() {
        return {
          chunks: this.world.chunks.length,
          visible: this.world.visibleChunkCount,
          culled: this.world.culledChunkCount,
          lodCounts: [...this.world.lodCounts],
          bakeReady: this.baker.ready
        };
      },
      dispose() {
        if (this.world) {
          this.world.materials = [];
          this.world.dispose();
        }
        this.baker?.dispose();
      }
    };
  },
  apply(t, c) {
    const r = t._runtime, l = c.layout, u = t._uniforms, key = JSON.stringify([l.radius, l.faceGrid, l.bakeResolution, c.quality.lodSegments]);
    u.uPlanetRadius.value = l.radius;
    u.uPlanetEps.value = 2 / (l.faceGrid * 64);
    u.uSkirtDepth.value = Math.max(24, c.heightScale * 0.08) * 3;
    u.uFogDensity.value = 0;
    if (r.key !== key) {
      r.dispose();
      r.key = key;
      r.world = new PlanetWorld(t.object, () => t._material, {
        radius: l.radius,
        faceGrid: l.faceGrid,
        maxHeight: c.heightScale * 1.35 + 2,
        skirtDepth: u.uSkirtDepth.value,
        lodSegments: c.quality.lodSegments
      });
      r.baseLodDistances = [...r.world._baseLodThresholds];
      r.baker = new PlanetHeightBaker({
        renderer: t._renderer,
        uniforms: u,
        size: l.bakeResolution,
        previewSize: l.bakeResolution,
        climateSize: Math.min(128, l.bakeResolution),
        requirePrepared: true
      });
    }
    r.world.setTriangleBudget(l.triangleBudget);
    r.world.setLodDistances(r.baseLodDistances.map((d) => d * c.quality.lodDistanceScale));
    r.world.setMorphEnabled(c.quality.morphEnabled);
    r.world.setMergeOptions({ enabled: c.quality.mergeEnabled });
    r.world.cullingEnabled = c.quality.cullingEnabled;
    r.world.maxHeight = c.heightScale * 1.35 + 2;
    r.world.skirtDepth = u.uSkirtDepth.value;
  },
  async prepare(t, camera, signal, check = () => t._assertAlive()) {
    const b = t._runtime.baker, h = b.prepareProgram(t.configuration.source.octaves, t._stackGLSL);
    try {
      for (const pass of h.passes)
        await compileMaterial(t._renderer, pass.material, pass.camera ?? camera, {
          geometry: pass.mesh?.geometry.clone() ?? new THREE.BoxGeometry(2, 2, 2)
        });
      signal?.throwIfAborted();
      check();
      b.publishPrepared(h);
    } catch (e) {
      b.discardPrepared(h);
      throw e;
    }
    b.begin(t.configuration.source.octaves, t._stackGLSL);
    withRendererState(t._renderer, () => {
      while (!b.complete) b.step();
    });
    t._uniforms.uPlanetHeightTex.value = b.texture;
    t._uniforms.uUsePlanetHeightTex.value = 1;
    t._uniforms.uPlanetClimateTex.value = b.climateTexture;
    t._uniforms.uUsePlanetClimateTex.value = 1;
  },
  async sourceChanged(t, source, { signal, check, sourceChanged }) {
    t._runtime.sampler.setStack(t._stack);
    t._runtime.world.materials = t._runtime.world.materials.map(() => t._material);
    for (const b of t._runtime.world.batches) b.material = t._material;
    if (t._runtime.world._patchMaterial) t._runtime.world._patchMaterial = t._material;
    if (sourceChanged)
      await this.prepare(t, t._viewCamera ?? new THREE.PerspectiveCamera(), signal, check);
  },
  sample: (t, x, y, z) => t._runtime.sampler.heightAt3D(x, y, z),
  createProbe(t, material) {
    const geometry = t._runtime.world.batches[0].geometry.clone();
    return { geometry, mesh: new THREE.InstancedMesh(geometry, material, 1) };
  }
};
async function createPlanetTerrain(options) {
  return new FiniteTerrain({ ...options, _world: planetAdapter });
}
export {
  createPlanetTerrain as c
};
//# sourceMappingURL=PlanetTerrain-hY9gFKlG.js.map
