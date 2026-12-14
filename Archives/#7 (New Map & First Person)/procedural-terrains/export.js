import * as THREE from "three";
import { zipSync } from "fflate";
import { s as sampleMiniHeight, m as miniFootprint, i as installSurfaceMaterialBackend, c as miniBevelPoint, P as PALETTE_UNIFORMS_GLSL, T as TERRAIN_COLOR_FUNCTIONS_GLSL, S as SURFACE_TEXTURE_UNIFORMS_GLSL, a as SURFACE_TEXTURE_FUNCTIONS_GLSL, b as TerrainSource } from "./TerrainSources-CbU_2sUT.js";
import { e as exportError, s as serializeGlb, c as createExportCanvas, a as canvasPngBytes } from "./ExportEncoding-DOxfYfK8.js";
import { c as captureRendererState } from "./RendererState-BwgUc9ze.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { b as buildHeightGLSL, C as COMMON_UNIFORMS_GLSL, e as IMPORTED_IMAGERY_ALBEDO_GLSL, N as NOISE_GLSL, B as BIOME_GLSL, M as MANUAL_SURFACE_WEIGHTS_GLSL } from "./biomeGLSL-DCxoroZ1.js";
import { a as DRY_CANYON_SURFACE_GLSL } from "./dryCanyon-BqOQWDus.js";
import { g as generateStackGLSL, d as defaultLegacyStack } from "./noiseStackCodegen-0ESotjGR.js";
import { h as heightExportRange } from "./RealWorldElevation-e9fM8ZHW.js";
import { b as buildPlanetHeightGLSL, P as PLANET_UNIFORMS_GLSL, a as PLANET_NOISE_GLSL } from "./planetGLSL-aN1hmKFv.js";
import { P as PlanetHeightSampler } from "./PlanetHeightSampler-Dup5Wy3i.js";
async function readRenderTargetPixelsAsync(renderer, renderTarget, x, y, width, height, buffer = null, { textureIndex = 0, faceIndex = 0 } = {}) {
  if (!renderer || !renderTarget) throw new Error("Renderer and render target are required");
  if (renderer.isWebGLRenderer) {
    const output2 = buffer || new Uint8Array(width * height * 4);
    if (typeof renderer.readRenderTargetPixelsAsync === "function") {
      try {
        if (renderer.getContext?.()?.isContextLost?.()) throw new Error("Graphics context is lost");
        const gl = renderer.getContext?.();
        const pack = gl?.PIXEL_PACK_BUFFER_BINDING ? gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) : void 0;
        const pending = renderer.readRenderTargetPixelsAsync(
          renderTarget,
          x,
          y,
          width,
          height,
          output2,
          faceIndex,
          textureIndex
        );
        if (pack !== void 0) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
        await pending;
      } catch (reason) {
        const error = exportError(
          reason,
          "GPU readback failed without an error message (the graphics device may have been lost)"
        );
        error.code || (error.code = "GPU_READBACK_FAILED");
        throw error;
      }
    } else {
      renderer.readRenderTargetPixels(renderTarget, x, y, width, height, output2, faceIndex);
    }
    return output2;
  }
  if (typeof renderer.readRenderTargetPixelsAsync !== "function") {
    throw new Error("The active renderer does not provide asynchronous target readback");
  }
  const output = await renderer.readRenderTargetPixelsAsync(
    renderTarget,
    x,
    y,
    width,
    height,
    textureIndex,
    faceIndex
  );
  if (buffer && output !== buffer) buffer.set(output);
  return buffer || output;
}
async function withExportRenderTarget(renderer, target, operation) {
  const previous = renderer.getRenderTarget();
  const restore = typeof renderer.getViewport === "function" ? captureRendererState(renderer) : () => renderer.setRenderTarget(previous);
  let restored = false;
  const reset = () => {
    if (!restored) {
      restored = true;
      restore();
    }
  };
  try {
    renderer.setRenderTarget(target);
    const pending = operation();
    reset();
    return await pending;
  } finally {
    reset();
    target.dispose();
  }
}
function cutHash(x, y) {
  let p3x = x * 0.1031 % 1;
  let p3y = y * 0.1031 % 1;
  let p3z = x * 0.1031 % 1;
  if (p3x < 0) p3x += 1;
  if (p3y < 0) p3y += 1;
  if (p3z < 0) p3z += 1;
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  p3z += d;
  const v = (p3x + p3y) * p3z % 1;
  return v < 0 ? v + 1 : v;
}
function cutNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = cutHash(ix, iy);
  const b = cutHash(ix + 1, iy);
  const c = cutHash(ix, iy + 1);
  const d = cutHash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c + (d - c) * ux - (a + (b - a) * ux)) * uy;
}
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function miniCutAlbedoCPU(along, y, rimH, seaLevel, cut) {
  const reliefH = Math.max(cut.reliefHeight, 1);
  const t = Math.min(1, Math.max(0, (y - cut.baseY) / (reliefH * 1.15)));
  const warp = (cutNoise(along * 0.01, 3.7) - 0.5) * 0.9 + Math.sin(along * 55e-4 + 1.3) * 0.3;
  let band = (t * cut.bands + warp * 0.22) % 1;
  if (band < 0) band += 1;
  const stripe = smooth(0.3, 0.46, band) - smooth(0.8, 0.97, band);
  let col = mix3(cut.bandA, cut.bandB, stripe);
  const seam = 1 - 0.1 * (smooth(0.92, 1, band) + (1 - smooth(0, 0.08, band)));
  col = col.map((c) => c * seam);
  col = mix3(cut.deep, col, smooth(0.02, 0.32, t));
  const below = rimH - y;
  const submerged = 1 - smooth(seaLevel - 3, seaLevel + 1.5, rimH);
  const top = mix3(cut.topsoil, cut.sediment, submerged);
  const topDepth = cut.topsoilDepth * (0.75 + 0.5 * cutNoise(along * 0.03, 9.1));
  col = mix3(col, top, 1 - smooth(topDepth * 0.55, topDepth, below));
  const grain = 0.93 + 0.12 * cutNoise(along * 0.22, y * 0.3);
  return col.map((c) => c * grain);
}
function footprintEdges(res, half, bevel = 0, rounded = false, hexagon = false) {
  if (bevel > 0 || hexagon) {
    const ring = miniFootprint(half, bevel, rounded, hexagon);
    return ring.map(([x, z], index) => {
      const [nx, nz] = ring[(index + 1) % ring.length];
      const normal = new THREE.Vector3(z - nz, 0, nx - x).normalize().toArray();
      const steps = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / (2 * half) * res));
      return { normal, steps, sample: (k) => {
        const px = x + (nx - x) * k / steps;
        const pz = z + (nz - z) * k / steps;
        return {
          i: (px / (2 * half) + 0.5) * res,
          j: (pz / (2 * half) + 0.5) * res,
          x: px,
          z: pz,
          along: Math.abs(normal[0]) > Math.abs(normal[2]) ? pz : px
        };
      } };
    });
  }
  const step = 2 * half / res;
  const pos = (k) => -half + k * step;
  return [
    { normal: [0, 0, -1], sample: (k) => ({ i: k, j: 0, x: pos(k), z: -half, along: pos(k) }) },
    { normal: [0, 0, 1], sample: (k) => ({ i: res - k, j: res, x: pos(res - k), z: half, along: pos(res - k) }) },
    { normal: [-1, 0, 0], sample: (k) => ({ i: 0, j: res - k, x: -half, z: pos(res - k), along: pos(res - k) }) },
    { normal: [1, 0, 0], sample: (k) => ({ i: res, j: k, x: half, z: pos(k), along: pos(k) }) }
  ];
}
function pushQuad(indices, positions, a, b, c, d, normal) {
  const p = (n) => [positions[n * 3], positions[n * 3 + 1], positions[n * 3 + 2]];
  const [pa, pb, pc] = [p(a), p(b), p(c)];
  const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
  const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const facing = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2];
  if (facing >= 0) indices.push(a, b, c, a, c, d);
  else indices.push(a, c, b, a, d, c);
}
function buildMiniSectionWalls({ at, res, half, baseY, seaLevel, cut, rows = 40, bevel = 0, rounded = false, hexagon = false }) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const cutSpec = { ...cut, baseY };
  for (const edge of footprintEdges(res, half, bevel, rounded, hexagon)) {
    const steps = edge.steps ?? res;
    const first = positions.length / 3;
    for (let k = 0; k <= steps; k++) {
      const s = edge.sample(k);
      const rim = sampleMiniHeight(at, res, half, s.x, s.z);
      const top = Math.max(rim, baseY + 0.01);
      for (let r = 0; r <= rows; r++) {
        const f = (r / rows) ** 1.6;
        const y = top + (baseY - top) * f;
        positions.push(s.x, y, s.z);
        normals.push(...edge.normal);
        colors.push(...miniCutAlbedoCPU(s.along, y, rim, seaLevel, cutSpec));
      }
    }
    for (let k = 0; k < steps; k++) {
      for (let r = 0; r < rows; r++) {
        const a = first + k * (rows + 1) + r;
        const b = first + (k + 1) * (rows + 1) + r;
        pushQuad(indices, positions, a, b, b + 1, a + 1, edge.normal);
      }
    }
  }
  const b0 = positions.length / 3;
  const bottom = miniFootprint(half, bevel, rounded, hexagon);
  for (const [x, z] of bottom) {
    positions.push(x, baseY, z);
    normals.push(0, -1, 0);
    colors.push(...cut.deep);
  }
  for (let i = 1; i < bottom.length - 1; i++) indices.push(b0, b0 + i + 1, b0 + i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}
function createMiniWallMaterial() {
  return new THREE.MeshStandardMaterial({
    name: "Mini_Section_Material",
    vertexColors: true,
    roughness: 0.92,
    metalness: 0
  });
}
function buildMiniWaterVolume({ at, res, half, seaLevel, baseY, bevel = 0, rounded = false, hexagon = false }) {
  const positions = [];
  const normals = [];
  const indices = [];
  const s0 = 0;
  const ring = miniFootprint(half, bevel, rounded, hexagon);
  for (const [x, z] of ring) {
    positions.push(x, seaLevel, z);
    normals.push(0, 1, 0);
  }
  for (let i = 1; i < ring.length - 1; i++) indices.push(s0, s0 + i, s0 + i + 1);
  for (const edge of footprintEdges(res, half, bevel, rounded, hexagon)) {
    const steps = edge.steps ?? res;
    const first = positions.length / 3;
    const bottoms = [];
    for (let k = 0; k <= steps; k++) {
      const s = edge.sample(k);
      const bottom = Math.min(seaLevel, Math.max(sampleMiniHeight(at, res, half, s.x, s.z), baseY));
      bottoms.push(bottom);
      positions.push(s.x, seaLevel, s.z, s.x, bottom, s.z);
      normals.push(...edge.normal, ...edge.normal);
    }
    for (let k = 0; k < steps; k++) {
      if (bottoms[k] >= seaLevel - 1e-4 && bottoms[k + 1] >= seaLevel - 1e-4) continue;
      const top0 = first + k * 2;
      const bot0 = top0 + 1;
      const top1 = first + (k + 1) * 2;
      const bot1 = top1 + 1;
      pushQuad(indices, positions, top0, top1, bot1, bot0, edge.normal);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
function createMiniWaterMaterial({ shallow, mid, deep, depthRange = 80 }) {
  const color = new THREE.Color().setRGB(...mix3(shallow, [1, 1, 1], 0.35));
  const attenuation = new THREE.Color().setRGB(...mix3(mid, deep, 0.35));
  return new THREE.MeshPhysicalMaterial({
    name: "Water_Material",
    color,
    roughness: 0.04,
    metalness: 0,
    ior: 1.333,
    transmission: 0.95,
    thickness: Math.max(1, depthRange * 0.5),
    attenuationColor: attenuation,
    attenuationDistance: Math.max(1, depthRange * 0.8),
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide
  });
}
function buildMiniSocle({ half, margin, height, topY, color, circle = false, hexagon = false }) {
  const size = 2 * (half + margin);
  const geo = circle || hexagon ? new THREE.CylinderGeometry(size / 2, size / 2, height, hexagon ? 6 : 128, 1) : new THREE.BoxGeometry(size, height, size);
  geo.translate(0, topY - height / 2, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    name: "Mini_Socle_Material",
    color: new THREE.Color().setRGB(...color),
    roughness: 0.8,
    metalness: 0
  }));
  mesh.name = "Mini_Socle";
  return mesh;
}
function tileExportFolder({ cx, cz }) {
  return `tiles/tile_${cx}_${cz}`;
}
function relativeToPackageRoot(path, packageRoot) {
  const normalized = path.replaceAll("\\", "/");
  const root = packageRoot?.replaceAll("\\", "/").replace(/\/$/, "");
  return root && normalized.startsWith(`${root}/`) ? normalized.slice(root.length + 1) : normalized;
}
function tilePackageAssetPath(tile, assetPath, options = {}) {
  const mapped = options.packagePaths?.[assetPath] ?? assetPath;
  return `${tileExportFolder(tile)}/${relativeToPackageRoot(mapped, options.packageRoot)}`;
}
function tilePackageHeightmapPath(tile, options = {}) {
  if (options.heightmapRawPath) {
    return `${tileExportFolder(tile)}/${relativeToPackageRoot(options.heightmapRawPath, options.packageRoot)}`;
  }
  return tilePackageAssetPath(tile, "textures/terrain_heightmap.png", options);
}
function createTileExportManifest(tiles, format, options = {}) {
  const modelExt = format === "obj" ? "obj" : "glb";
  return {
    version: 1,
    mode: "separate",
    tiles: tiles.map(({ cx, cz }) => ({
      cx,
      cz,
      folder: tileExportFolder({ cx, cz }),
      model: options.includeMesh === false ? null : relativeToPackageRoot(options.packagePaths?.[`terrain.${modelExt}`] ?? `terrain.${modelExt}`, options.packageRoot),
      collision: options.exportCollision ? "collision.glb" : null,
      water: options.includeMesh !== false && !!options.exportWater,
      maps: {
        color: options.bakeColor ? relativeToPackageRoot(options.packagePaths?.["textures/terrain_color.png"] ?? "textures/terrain_color.png", options.packageRoot) : null,
        normal: options.bakeNormal ? relativeToPackageRoot(options.packagePaths?.["textures/terrain_normal.png"] ?? "textures/terrain_normal.png", options.packageRoot) : null,
        heightmap: options.exportHeightmap ? relativeToPackageRoot(options.heightmapRawPath ?? options.packagePaths?.["textures/terrain_heightmap.png"] ?? "textures/terrain_heightmap.png", options.packageRoot) : null,
        splat: options.exportHeightmap && options.exportSplat ? relativeToPackageRoot(options.packagePaths?.["textures/terrain_splat.png"] ?? "textures/terrain_splat.png", options.packageRoot) : null
      }
    })).sort((a, b) => a.cz - b.cz || a.cx - b.cx)
  };
}
function decodePackedHeight01(pixels, pixelIndex) {
  const offset = pixelIndex * 4;
  return (pixels[offset] * 65536 + pixels[offset + 1] * 256 + pixels[offset + 2]) / 16777215;
}
function encodeUnityRaw16FromPackedPixels(pixels, width, height) {
  if (!(pixels instanceof Uint8Array) || pixels.length !== width * height * 4) {
    throw new Error("Packed height pixels must be an RGBA Uint8Array matching the supplied dimensions.");
  }
  const raw = new Uint8Array(width * height * 2);
  const view = new DataView(raw.buffer);
  for (let index = 0; index < width * height; index++) {
    const value = Math.round(decodePackedHeight01(pixels, index) * 65535);
    view.setUint16(index * 2, value, true);
  }
  return raw;
}
const DEFAULT_STACK_GLSL$1 = generateStackGLSL(defaultLegacyStack());
const DEFAULT_TERRAIN_GRAPH_COLOR_GLSL = (
  /* glsl */
  `
vec3 applyTerrainGraphColor(vec3 fallback, vec2 xz, float h01, float slope, float detail, float moisture) {
  return fallback;
}
`
);
const BAKE_VERTEX$1 = (
  /* glsl */
  `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
  }
`
);
const buildTerrainBakeFragment = (heightGLSL, graphColorGLSL = DEFAULT_TERRAIN_GRAPH_COLOR_GLSL) => (
  /* glsl */
  `
  precision highp float;

  ${COMMON_UNIFORMS_GLSL}
  ${IMPORTED_IMAGERY_ALBEDO_GLSL}
  ${NOISE_GLSL}
  ${BIOME_GLSL}
  ${heightGLSL}
  ${PALETTE_UNIFORMS_GLSL}
  ${TERRAIN_COLOR_FUNCTIONS_GLSL}
  ${DRY_CANYON_SURFACE_GLSL}
  ${graphColorGLSL}
  ${SURFACE_TEXTURE_UNIFORMS_GLSL}
  ${SURFACE_TEXTURE_FUNCTIONS_GLSL}

  uniform float uAO;
  uniform float uNormalStrength;
  uniform float uEps;
  uniform float uBoardSize;
  uniform vec2 uBoardSizeXZ;    // baked region size (per-axis; == uBoardSize,uBoardSize for one cell)
  uniform vec2 uCellOffset;     // world XZ of the baked region center
  uniform int uBakeMode;       // 0 = heightmap, 1 = normalmap, 2 = color, 3 = biome splat
  uniform bool uBakeLighting;
  uniform float uHeightVertexGrid; // >1 remaps height pixels to inclusive vertex samples
  uniform vec2 uExportHeightRange; // minimum height and span, independent of noise amplitude

  varying vec2 vUv;

  // Stable 24-bit float packing into RGB
  vec4 packDepth(float v) {
    float value = clamp(v, 0.0, 1.0) * 16777215.0;
    float r = floor(value / 65536.0);
    value -= r * 65536.0;
    float g = floor(value / 256.0);
    value -= g * 256.0;
    float b = floor(value);
    return vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
  }

  void main() {
    // Map UV back to world coordinates for the baked region (one cell, or the
    // whole assembly for the union-wide auxiliary maps).
    vec2 bakeUv = vUv;
    if (uBakeMode == 0 && uHeightVertexGrid > 1.5) {
      // A fragment center arrives at (i + 0.5) / resolution. Remap it to
      // i / (resolution - 1) so the first/last samples land exactly on tile
      // borders and neighboring RAW files share bit-identical edge inputs.
      bakeUv = (vUv * uHeightVertexGrid - 0.5) / (uHeightVertexGrid - 1.0);
    }
    vec2 xz = uCellOffset + (bakeUv - 0.5) * uBoardSizeXZ;

    Climate cl = climateAt(xz * uFrequency + uSeedOffset);
    BiomeWeights bw = biomeWeightsAt(cl);

    float eps = uEps;
    // Export the final authoring stack, including paint, erosion and baked
    // spline offsets, rather than only the procedural source field.
    float hC = heightAt(xz);
    float hX = heightAt(xz + vec2(eps, 0.0));
    float hZ = heightAt(xz + vec2(0.0, eps));

    if (uBakeMode == 0) {
      float h01 = clamp((hC - uExportHeightRange.x) / max(uExportHeightRange.y, 1e-3), 0.0, 1.0);
      gl_FragColor = packDepth(h01);
      return;
    }

    vec3 nGeo = normalize(vec3(-(hX - hC) / eps, 1.0, -(hZ - hC) / eps));
    vec3 n = normalize(vec3(nGeo.x * uNormalStrength, 1.0, nGeo.z * uNormalStrength));


    float slope = 1.0 - nGeo.y;
    float hRel = hC - uSeaLevel;
    float h01 = hC / max(uHeightScale, 1e-3);
    float jitter = (cl.region - 0.5) * 0.8 + (vnoise(xz * 0.045 + uSeedOffset) - 0.5) * 0.6;
    float detail = vnoise(xz * 0.35 + uSeedOffset.yx);

    TerrainColorResult tc = computeTerrainAlbedo(cl, bw, hC, hRel, h01, slope, detail, jitter, vnoise(xz * 0.9));
    applyDryCanyonSurface(tc, xz, hC, slope);
    tc.albedo = applyTerrainGraphColor(tc.albedo, xz, clamp(h01, 0.0, 1.0), slope, detail, cl.moist);
    // Match the live terrain shader: real-world satellite/topographic imagery
    // is the final albedo layer and shares the imported heightmap's geo region.
    SurfaceTexResult surface=applySurfaceMaterials(tc.albedo,n,n,nGeo,vec3(xz.x,hC,xz.y),0.0,tc,cl,bw,slope,hRel,h01,detail,jitter);
    tc.albedo = surface.albedo;
    tc.albedo = applyImportedImageryAlbedo(tc.albedo, xz);
    n=surface.normal;
    if(uBakeMode==1){
      vec3 tangent=normalize(vec3(1.0,(hX-hC)/eps,0.0));
      vec3 bitangent=normalize(cross(tangent,nGeo));
      vec3 tangentNormal=normalize(vec3(dot(n,tangent),dot(n,bitangent),dot(n,nGeo)));
      gl_FragColor=vec4(tangentNormal*0.5+0.5,1.0);return;
    }
    if(uBakeMode==4){gl_FragColor=vec4(surface.ao,surface.rough,0.0,1.0);return;}

    if (uBakeMode == 2) {
      if (uBakeLighting) {
        float concave = clamp(((hX + hZ) * 0.5 - hC) / (eps * 0.9), 0.0, 1.0);
        float valley = 1.0 - smoothstep(0.0, uHeightScale * 0.55, hC);
        float ao = 1.0 - uAO * (concave * 0.45 + valley * 0.22);
        ao = applyRidgeAccent(ao, (hC - (hX + hZ) * 0.5) / (eps * 0.9));
        vec3 viewDir = vec3(0.0, 1.0, 0.0);
        vec3 col = terrainLighting(
          tc.albedo, n, uSunDir, ao,
          tc.snow, tc.sandBand, hRel, tc.flatness, bw.wetland,
          1.0 - clamp(surface.amount, 0.0, 1.0),
          viewDir
        );
        col = pow(col, vec3(1.0 / 2.2));
        gl_FragColor = vec4(col, 1.0);
      } else {
        gl_FragColor = vec4(pow(tc.albedo, vec3(1.0 / 2.2)), 1.0);
      }
      return;
    }

    if (uBakeMode == 3) {
      // Biome weights: R=desert, G=canyon, B=wetland, A=mountains
      gl_FragColor = vec4(bw.desert, bw.canyon, bw.wetland, bw.mountains);
      return;
    }
  }
`
);
async function rtToCanvas$1(renderer, rt, w, h) {
  const pixels = new Uint8Array(w * h * 4);
  await readRenderTargetPixelsAsync(renderer, rt, 0, 0, w, h, pixels);
  const canvas = createExportCanvas();
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 4;
    const dstRow = y * w * 4;
    imgData.data.set(pixels.subarray(srcRow, srcRow + w * 4), dstRow);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
async function canvasToUint8Array(canvas) {
  return canvasPngBytes(canvas);
}
class TerrainExportBuilder {
  static async build(renderer, engineParams, engineUniforms, boardSize, options, onToast = () => {
  }, stackGLSL = DEFAULT_STACK_GLSL$1) {
    const format = options.format || "glb";
    const meshRes = parseInt(options.meshRes, 10) || 256;
    const includeMesh = options.includeMesh !== false;
    const includeSkirts = !!options.includeSkirts;
    const includeBase = !!options.includeBase;
    const bakeColor = !!options.bakeColor;
    const texRes = parseInt(options.texRes, 10) || 1024;
    const heightRes = parseInt(options.heightRes, 10) || texRes;
    const heightmapVertexGrid = options.heightmapVertexGrid === true;
    const bakeLighting = !!options.bakeLighting;
    const bakeNormal = !!options.bakeNormal;
    const exportHeightmap = !!options.exportHeightmap;
    const exportCollision = !!options.exportCollision;
    const collisionRes = parseInt(options.collisionRes, 10) || 128;
    const exportWater = !!options.exportWater;
    const runtimeTerrainExport = options.runtimeDocumentPath != null;
    const exportPreset = !!options.exportPreset && !runtimeTerrainExport;
    const cellSize = boardSize;
    const tiles = Array.isArray(options.tiles) && options.tiles.length ? options.tiles : [{ cx: 0, cz: 0 }];
    const tileShape = options.tileAssemblyShape === "circle" ? "circle" : "square";
    const tileMode = tileShape === "circle" ? "merged" : options.exportTileMode === "separate" ? "separate" : "merged";
    const diskRadiusWorld = ((Number(options.diskRadiusCells) || 0) + 0.5) * cellSize;
    const inExportDisk = (x, z) => tileShape !== "circle" || Math.hypot(x, z) <= diskRadiusWorld + 1e-6;
    const tileSet = new Set(tiles.map((t) => `${t.cx},${t.cz}`));
    const hasNeighbor = (cx, cz) => tileSet.has(`${cx},${cz}`);
    const cellCenter = (cx, cz) => ({ x: cx * cellSize, z: cz * cellSize });
    let minCX = Infinity, minCZ = Infinity, maxCX = -Infinity, maxCZ = -Infinity;
    for (const t of tiles) {
      minCX = Math.min(minCX, t.cx);
      minCZ = Math.min(minCZ, t.cz);
      maxCX = Math.max(maxCX, t.cx);
      maxCZ = Math.max(maxCZ, t.cz);
    }
    const unionCols = maxCX - minCX + 1, unionRows = maxCZ - minCZ + 1;
    const unionSpanX = unionCols * cellSize, unionSpanZ = unionRows * cellSize;
    const unionCenter = { x: (minCX + maxCX) * 0.5 * cellSize, z: (minCZ + maxCZ) * 0.5 * cellSize };
    const heightScale = engineParams.heightScale;
    const exportRange = heightExportRange(engineUniforms, heightScale);
    const exportHeightSpan = Math.max(1e-3, exportRange.max - exportRange.min);
    const seaLevel = engineParams.seaLevel;
    const meterElevation = (engineUniforms.uImportHeightMeters?.value ?? 0) > 0.5 && (engineUniforms.uImportHeightMode?.value ?? 0) > 1.5;
    const includeWater = exportWater && !options.excludeWaterFromExport && (seaLevel > 0.5 || meterElevation);
    onToast("Baking shader parameters...");
    const quadScene = new THREE.Scene();
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    quadScene.add(quadMesh);
    const bakeUniforms = {
      uBoardSize: { value: boardSize },
      uBoardSizeXZ: { value: new THREE.Vector2(boardSize, boardSize) },
      uCellOffset: { value: new THREE.Vector2(0, 0) },
      uBakeMode: { value: 0 },
      uBakeLighting: { value: bakeLighting },
      uHeightVertexGrid: { value: 0 },
      uExportHeightRange: { value: new THREE.Vector2(exportRange.min, exportHeightSpan) },
      uEps: { value: Math.max(0.35, boardSize / 4096) }
    };
    for (const key in engineUniforms) {
      const val = engineUniforms[key].value;
      if (val && typeof val.clone === "function") {
        bakeUniforms[key] = { value: val.clone() };
      } else {
        bakeUniforms[key] = { value: val };
      }
    }
    const oct = Math.round(engineParams.octaves);
    const bakeMat = new THREE.ShaderMaterial({
      defines: { OCTAVES: oct },
      uniforms: bakeUniforms,
      vertexShader: BAKE_VERTEX$1,
      fragmentShader: buildTerrainBakeFragment(buildHeightGLSL(stackGLSL.body2d), stackGLSL.colorBody || DEFAULT_TERRAIN_GRAPH_COLOR_GLSL)
    });
    installSurfaceMaterialBackend(bakeMat);
    quadMesh.material = bakeMat;
    const setRegion = (ox, oz, sx, sz) => {
      bakeUniforms.uCellOffset.value.set(ox, oz);
      bakeUniforms.uBoardSizeXZ.value.set(sx, sz);
    };
    const bakeHeightGrid = async (ox, oz, sx, sz, gx, gz) => {
      const wpx = gx + 1, hpx = gz + 1;
      const rt = new THREE.WebGLRenderTarget(wpx, hpx, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter
      });
      setRegion(ox, oz, sx, sz);
      bakeUniforms.uBakeMode.value = 0;
      bakeUniforms.uHeightVertexGrid.value = 0;
      const px = new Uint8Array(wpx * hpx * 4);
      await withExportRenderTarget(renderer, rt, async () => {
        renderer.render(quadScene, quadCam);
        await readRenderTargetPixelsAsync(renderer, rt, 0, 0, wpx, hpx, px);
      });
      const at = (i, j) => {
        const idx = (j * wpx + i) * 4;
        const h01 = (px[idx] * 65536 + px[idx + 1] * 256 + px[idx + 2]) / 16777215;
        return exportRange.min + h01 * exportHeightSpan;
      };
      return { wpx, hpx, px, at };
    };
    const bakeRegionCanvas = async (mode, ox, oz, sx, sz, res) => {
      const rt = new THREE.WebGLRenderTarget(res, res);
      setRegion(ox, oz, sx, sz);
      bakeUniforms.uBakeMode.value = mode;
      bakeUniforms.uHeightVertexGrid.value = 0;
      return withExportRenderTarget(renderer, rt, () => {
        renderer.render(quadScene, quadCam);
        return rtToCanvas$1(renderer, rt, res, res);
      });
    };
    const renderHeightPixels = async (ox, oz, sx, sz, resolution, vertexGrid = false) => {
      const visualRT = new THREE.WebGLRenderTarget(resolution, resolution, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter
      });
      setRegion(ox, oz, sx, sz);
      bakeUniforms.uBakeMode.value = 0;
      bakeUniforms.uHeightVertexGrid.value = vertexGrid ? resolution : 0;
      const pixels = new Uint8Array(resolution * resolution * 4);
      await withExportRenderTarget(renderer, visualRT, async () => {
        renderer.render(quadScene, quadCam);
        await readRenderTargetPixelsAsync(renderer, visualRT, 0, 0, resolution, resolution, pixels);
      });
      return pixels;
    };
    const bakeHeightAsset = async (ox, oz, sx, sz) => {
      const visualPixels = await renderHeightPixels(ox, oz, sx, sz, texRes, false);
      const canvas = createExportCanvas();
      canvas.width = texRes;
      canvas.height = texRes;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(texRes, texRes);
      for (let y = 0; y < texRes; y++) {
        const srcRow = (texRes - 1 - y) * texRes * 4;
        const dstRow = y * texRes * 4;
        for (let x = 0; x < texRes; x++) {
          const sIdx = srcRow + x * 4;
          const dIdx = dstRow + x * 4;
          const height01 = decodePackedHeight01(visualPixels, sIdx / 4);
          const val = Math.round(height01 * 255);
          img.data[dIdx] = val;
          img.data[dIdx + 1] = val;
          img.data[dIdx + 2] = val;
          img.data[dIdx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      let raw16 = null;
      if (options.heightmapRawPath && heightmapVertexGrid) {
        const vertexPixels = await renderHeightPixels(ox, oz, sx, sz, heightRes, true);
        raw16 = encodeUnityRaw16FromPackedPixels(vertexPixels, heightRes, heightRes);
      } else if (options.heightmapRawPath) {
        raw16 = new Uint8Array(texRes * texRes * 2);
        const rawView = new DataView(raw16.buffer);
        for (let y = 0; y < texRes; y++) {
          const srcRow = (texRes - 1 - y) * texRes;
          for (let x = 0; x < texRes; x++) {
            rawView.setUint16(
              (y * texRes + x) * 2,
              Math.round(decodePackedHeight01(visualPixels, srcRow + x) * 65535),
              true
            );
          }
        }
      }
      return { canvas, raw16 };
    };
    const mini = options.mini && tiles.length === 1 ? options.mini : null;
    const skirtDepth = Math.max(24, heightScale * 0.08);
    const baseHeight = mini ? -mini.baseDepth : exportRange.min - skirtDepth;
    const multi = tiles.length > 1;
    const separateTileExport = multi && tileShape === "square" && tileMode === "separate";
    const exportGroup = new THREE.Group();
    exportGroup.name = multi ? "Terrain_Assembly" : "Terrain_Board";
    if (includeMesh) {
      onToast(multi ? "Generating tile geometry..." : "Generating terrain geometry...");
      const slabMaterial = new THREE.MeshStandardMaterial({
        name: "Slab_Material",
        color: 2301465,
        roughness: 0.9,
        metalness: 0.05,
        side: THREE.DoubleSide
      });
      for (const cell of tiles) {
        const ctr = cellCenter(cell.cx, cell.cz);
        onToast(`Baking height / geometry for tile ${cell.cx}, ${cell.cz} (${meshRes} × ${meshRes})...`);
        const { at } = await bakeHeightGrid(ctr.x, ctr.z, cellSize, cellSize, meshRes, meshRes);
        let colorTex = null, normalTex = null, propertiesTex = null;
        if (bakeColor) {
          onToast(`Baking color for tile ${cell.cx}, ${cell.cz} (${texRes}px)...`);
          const cv = await bakeRegionCanvas(2, ctr.x, ctr.z, cellSize, cellSize, texRes);
          colorTex = new THREE.CanvasTexture(cv);
          colorTex.colorSpace = THREE.SRGBColorSpace;
        }
        if (bakeNormal) {
          onToast(`Baking normals for tile ${cell.cx}, ${cell.cz} (${texRes}px)...`);
          const nv = await bakeRegionCanvas(1, ctr.x, ctr.z, cellSize, cellSize, texRes);
          normalTex = new THREE.CanvasTexture(nv);
        }
        if (engineUniforms.uSurfaceArrayMode?.value > 0.5) propertiesTex = new THREE.CanvasTexture(await bakeRegionCanvas(4, ctr.x, ctr.z, cellSize, cellSize, texRes));
        const terrainMaterial = new THREE.MeshStandardMaterial({
          name: multi ? `Terrain_Material_${cell.cx}_${cell.cz}` : "Terrain_Material",
          map: colorTex,
          normalMap: normalTex,
          roughnessMap: propertiesTex,
          metalnessMap: propertiesTex,
          aoMap: propertiesTex,
          roughness: propertiesTex ? 1 : 0.85,
          metalness: propertiesTex ? 1 : 0.05
        });
        const positions = [], uvs = [], indices = [];
        for (let j = 0; j <= meshRes; j++) {
          const z = ctr.z + (j / meshRes - 0.5) * cellSize;
          for (let i = 0; i <= meshRes; i++) {
            const x = ctr.x + (i / meshRes - 0.5) * cellSize;
            const [px, pz] = mini ? miniBevelPoint(x, z, cellSize / 2, mini.terrainBevel, mini.rounded, mini.hexagon) : [x, z];
            positions.push(px, mini ? sampleMiniHeight(at, meshRes, cellSize / 2, px, pz) : at(i, j), pz);
            uvs.push((px - ctr.x) / cellSize + 0.5, (pz - ctr.z) / cellSize + 0.5);
          }
        }
        for (let j = 0; j < meshRes; j++) {
          for (let i = 0; i < meshRes; i++) {
            const p0 = j * (meshRes + 1) + i, p1 = p0 + 1;
            const p2 = (j + 1) * (meshRes + 1) + i, p3 = p2 + 1;
            const ax = positions[p0 * 3], az = positions[p0 * 3 + 2];
            const bx = positions[p1 * 3], bz = positions[p1 * 3 + 2];
            const cx = positions[p2 * 3], cz = positions[p2 * 3 + 2];
            const dx = positions[p3 * 3], dz = positions[p3 * 3 + 2];
            if (inExportDisk(ax, az) && inExportDisk(cx, cz) && inExportDisk(bx, bz)) indices.push(p0, p2, p1);
            if (inExportDisk(bx, bz) && inExportDisk(cx, cz) && inExportDisk(dx, dz)) indices.push(p1, p2, p3);
          }
        }
        const terrainGeo = new THREE.BufferGeometry();
        terrainGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
        terrainGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
        terrainGeo.setIndex(indices);
        terrainGeo.computeVertexNormals();
        const terrainMesh = new THREE.Mesh(terrainGeo, terrainMaterial);
        terrainMesh.name = multi ? `Terrain_Tile_${cell.cx}_${cell.cz}` : "Terrain_Surface";
        exportGroup.add(terrainMesh);
        if (mini && includeSkirts) {
          const wallGeo = buildMiniSectionWalls({
            at,
            res: meshRes,
            half: cellSize / 2,
            baseY: baseHeight,
            seaLevel,
            cut: mini.cut,
            bevel: mini.terrainBevel,
            rounded: mini.rounded,
            hexagon: mini.hexagon
          });
          if (!includeBase) {
            const index = wallGeo.getIndex();
            const bottomIndices = (miniFootprint(cellSize / 2, mini.terrainBevel, mini.rounded, mini.hexagon).length - 2) * 3;
            wallGeo.setIndex(Array.from(index.array).slice(0, index.count - bottomIndices));
          }
          const wallMesh = new THREE.Mesh(wallGeo, createMiniWallMaterial());
          wallMesh.name = "Terrain_Base_Slab";
          exportGroup.add(wallMesh);
          if (includeBase && mini.socle) {
            exportGroup.add(buildMiniSocle({
              half: cellSize / 2,
              margin: mini.socle.margin,
              height: mini.socle.height,
              topY: baseHeight,
              color: mini.socle.color,
              circle: mini.socle.circle
            }));
          }
        }
        if (includeSkirts && tileShape !== "circle" && !mini) {
          const sides = multi && tileMode === "merged" ? {
            bottom: !hasNeighbor(cell.cx, cell.cz - 1),
            top: !hasNeighbor(cell.cx, cell.cz + 1),
            left: !hasNeighbor(cell.cx - 1, cell.cz),
            right: !hasNeighbor(cell.cx + 1, cell.cz)
          } : { bottom: true, top: true, left: true, right: true };
          const sp = [], si = [];
          const addWall = (edge) => {
            const base = sp.length / 3;
            for (const { i, j } of edge) {
              const x = ctr.x + (i / meshRes - 0.5) * cellSize;
              const z = ctr.z + (j / meshRes - 0.5) * cellSize;
              sp.push(x, at(i, j), z);
              sp.push(x, baseHeight, z);
            }
            for (let k = 0; k < edge.length - 1; k++) {
              const tl = base + 2 * k, bl = tl + 1, tr = base + 2 * (k + 1), br = tr + 1;
              si.push(tl, bl, tr, tr, bl, br);
            }
          };
          const edgeI = (j) => Array.from({ length: meshRes + 1 }, (_, i) => ({ i, j }));
          const edgeJ = (i) => Array.from({ length: meshRes + 1 }, (_, j) => ({ i, j }));
          if (sides.bottom) addWall(edgeI(0));
          if (sides.top) addWall(edgeI(meshRes));
          if (sides.left) addWall(edgeJ(0));
          if (sides.right) addWall(edgeJ(meshRes));
          if (includeBase) {
            const b = sp.length / 3;
            const x0 = ctr.x - cellSize / 2, x1 = ctr.x + cellSize / 2;
            const z0 = ctr.z - cellSize / 2, z1 = ctr.z + cellSize / 2;
            sp.push(x0, baseHeight, z0, x1, baseHeight, z0, x1, baseHeight, z1, x0, baseHeight, z1);
            si.push(b, b + 1, b + 2, b, b + 2, b + 3);
          }
          if (sp.length) {
            const slabGeo = new THREE.BufferGeometry();
            slabGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(sp), 3));
            slabGeo.setIndex(si);
            slabGeo.computeVertexNormals();
            const slabMesh = new THREE.Mesh(slabGeo, slabMaterial);
            slabMesh.name = multi ? `Tile_Base_${cell.cx}_${cell.cz}` : "Terrain_Base_Slab";
            exportGroup.add(slabMesh);
          }
        }
      }
      if (includeSkirts && tileShape === "circle") {
        const seg = Math.max(64, meshRes * 2);
        const sp = [], si = [];
        for (let k = 0; k <= seg; k++) {
          const a = k / seg * Math.PI * 2;
          const x = Math.cos(a) * diskRadiusWorld;
          const z = Math.sin(a) * diskRadiusWorld;
          sp.push(x, seaLevel, z, x, baseHeight, z);
        }
        for (let k = 0; k < seg; k++) {
          const tl = k * 2, bl = tl + 1, tr = (k + 1) * 2, br = tr + 1;
          si.push(tl, bl, tr, tr, bl, br);
        }
        const wallGeo = new THREE.BufferGeometry();
        wallGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(sp), 3));
        wallGeo.setIndex(si);
        wallGeo.computeVertexNormals();
        const wallMesh = new THREE.Mesh(wallGeo, slabMaterial);
        wallMesh.name = "Circular_Base_Skirt";
        exportGroup.add(wallMesh);
      }
    }
    let heightCanvas = null;
    let heightRaw16 = null;
    if (exportHeightmap && (!separateTileExport || !runtimeTerrainExport)) {
      onToast("Baking grayscale heightmap...");
      const asset = await bakeHeightAsset(unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ);
      heightCanvas = asset.canvas;
      heightRaw16 = asset.raw16;
    }
    let splatCanvas = null;
    if (exportHeightmap && options.exportSplat && (!separateTileExport || !runtimeTerrainExport)) {
      onToast("Baking splat map...");
      splatCanvas = await bakeRegionCanvas(3, unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ, texRes);
    }
    let colorCanvas = null, normalCanvas = null;
    const propertiesCanvas = engineUniforms.uSurfaceArrayMode?.value > 0.5 ? await bakeRegionCanvas(4, unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ, texRes) : null;
    if (bakeColor) {
      onToast("Baking overview color map...");
      colorCanvas = await bakeRegionCanvas(2, unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ, texRes);
    }
    if (bakeNormal) {
      onToast("Baking overview normal map...");
      normalCanvas = await bakeRegionCanvas(1, unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ, texRes);
    }
    if (includeMesh && multi && !separateTileExport) {
      const surfaceMeshes = [];
      exportGroup.traverse((obj) => {
        if (obj.isMesh && /^Terrain_Tile_/.test(obj.name)) surfaceMeshes.push(obj);
      });
      if (surfaceMeshes.length) {
        const mergedParts = surfaceMeshes.map((mesh) => {
          const geo = mesh.geometry.clone();
          const pos = geo.getAttribute("position");
          const uv = geo.getAttribute("uv");
          for (let i = 0; i < pos.count; i++) {
            uv.setXY(
              i,
              (pos.getX(i) - (unionCenter.x - unionSpanX * 0.5)) / unionSpanX,
              (pos.getZ(i) - (unionCenter.z - unionSpanZ * 0.5)) / unionSpanZ
            );
          }
          geo.deleteAttribute("normal");
          return geo;
        });
        const joinedGeo = mergeGeometries(mergedParts);
        const combinedGeo = mergeVertices(joinedGeo);
        joinedGeo.dispose();
        combinedGeo.computeVertexNormals();
        mergedParts.forEach((geo) => geo.dispose());
        let mergedColor = null, mergedNormal = null;
        if (colorCanvas) {
          mergedColor = new THREE.CanvasTexture(colorCanvas);
          mergedColor.colorSpace = THREE.SRGBColorSpace;
        }
        if (normalCanvas) mergedNormal = new THREE.CanvasTexture(normalCanvas);
        const mergedProperties = propertiesCanvas ? new THREE.CanvasTexture(propertiesCanvas) : null;
        const mergedMaterial = new THREE.MeshStandardMaterial({
          name: "Terrain_Material",
          map: mergedColor,
          normalMap: mergedNormal,
          roughnessMap: mergedProperties,
          metalnessMap: mergedProperties,
          aoMap: mergedProperties,
          roughness: mergedProperties ? 1 : 0.85,
          metalness: mergedProperties ? 1 : 0.05
        });
        surfaceMeshes.forEach((mesh) => {
          exportGroup.remove(mesh);
          mesh.geometry.dispose();
          if (mesh.material.map) mesh.material.map.dispose();
          if (mesh.material.normalMap) mesh.material.normalMap.dispose();
          mesh.material.dispose();
        });
        const terrainMesh = new THREE.Mesh(combinedGeo, mergedMaterial);
        terrainMesh.name = "Terrain_Surface";
        exportGroup.add(terrainMesh);
        const slabMeshes = [];
        exportGroup.traverse((obj) => {
          if (obj.isMesh && (/^Tile_Base_/.test(obj.name) || obj.name === "Circular_Base_Skirt")) slabMeshes.push(obj);
        });
        if (slabMeshes.length) {
          const parts = [terrainMesh.geometry.clone(), ...slabMeshes.map((mesh) => {
            const geo = mesh.geometry.clone();
            if (!geo.getAttribute("uv")) {
              const position = geo.getAttribute("position");
              geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
            }
            return geo;
          })];
          const terrainAndSlabs = mergeGeometries(parts, true);
          parts.forEach((geo) => geo.dispose());
          const materials = [terrainMesh.material, ...slabMeshes.map((mesh) => mesh.material)];
          exportGroup.remove(terrainMesh);
          terrainMesh.geometry.dispose();
          slabMeshes.forEach((mesh) => {
            exportGroup.remove(mesh);
            mesh.geometry.dispose();
          });
          const wholeTerrain = new THREE.Mesh(terrainAndSlabs, materials);
          wholeTerrain.name = "Terrain_Surface";
          exportGroup.add(wholeTerrain);
        }
      }
    }
    if (mini && includeWater) {
      onToast("Building water volume...");
      const { at } = await bakeHeightGrid(0, 0, cellSize, cellSize, meshRes, meshRes);
      const waterMesh = new THREE.Mesh(
        buildMiniWaterVolume({ at, res: meshRes, half: cellSize / 2, seaLevel, baseY: baseHeight, bevel: mini.waterBevel, rounded: mini.rounded, hexagon: mini.hexagon }),
        createMiniWaterMaterial(mini.water)
      );
      waterMesh.name = "Water_Volume";
      exportGroup.add(waterMesh);
    }
    if (!mini && !separateTileExport && includeWater) {
      onToast("Adding water plane...");
      const waterGeo = tileShape === "circle" ? new THREE.CircleGeometry(diskRadiusWorld, 96) : new THREE.PlaneGeometry(unionSpanX, unionSpanZ);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        name: "Water_Material",
        color: 1007219,
        roughness: 0.1,
        metalness: 0.8,
        transparent: true,
        opacity: 0.6
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.name = "Water";
      waterMesh.position.set(tileShape === "circle" ? 0 : unionCenter.x, seaLevel, tileShape === "circle" ? 0 : unionCenter.z);
      exportGroup.add(waterMesh);
    }
    const buildCollisionModel = async (ox, oz, sx, sz, name = "Collision_Mesh") => {
      const { at } = await bakeHeightGrid(ox, oz, sx, sz, collisionRes, collisionRes);
      const positions = [], indices = [];
      for (let j = 0; j <= collisionRes; j++) {
        const z = oz + (j / collisionRes - 0.5) * sz;
        for (let i = 0; i <= collisionRes; i++) {
          const x = ox + (i / collisionRes - 0.5) * sx;
          const [px, pz] = mini ? miniBevelPoint(x, z, mini.half, mini.terrainBevel, mini.rounded, mini.hexagon) : [x, z];
          positions.push(px, mini ? sampleMiniHeight(at, collisionRes, mini.half, px, pz) : at(i, j), pz);
        }
      }
      for (let j = 0; j < collisionRes; j++) {
        for (let i = 0; i < collisionRes; i++) {
          const p0 = j * (collisionRes + 1) + i;
          const p1 = p0 + 1;
          const p2 = (j + 1) * (collisionRes + 1) + i;
          const p3 = p2 + 1;
          indices.push(p0, p2, p1, p1, p2, p3);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const model = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ name: "Collision_Material", wireframe: true, visible: false }));
      model.name = name;
      return model;
    };
    let collisionModel = null;
    if (exportCollision && !separateTileExport) {
      onToast("Generating collision geometry...");
      collisionModel = await buildCollisionModel(unionCenter.x, unionCenter.z, unionSpanX, unionSpanZ);
    }
    const tilePackages = [];
    if (separateTileExport) {
      onToast("Preparing individual tile packages...");
      for (const cell of tiles) {
        const ctr = cellCenter(cell.cx, cell.cz);
        const group = new THREE.Group();
        group.name = `Terrain_Tile_${cell.cx}_${cell.cz}`;
        const surface = exportGroup.getObjectByName(`Terrain_Tile_${cell.cx}_${cell.cz}`);
        const base = exportGroup.getObjectByName(`Tile_Base_${cell.cx}_${cell.cz}`);
        if (surface) group.add(surface.clone());
        if (base) group.add(base.clone());
        let water = null;
        if (includeWater) {
          const waterGeo = new THREE.PlaneGeometry(cellSize, cellSize);
          waterGeo.rotateX(-Math.PI / 2);
          water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({
            name: "Water_Material",
            color: 1007219,
            roughness: 0.1,
            metalness: 0.8,
            transparent: true,
            opacity: 0.6
          }));
          water.name = "Water";
          water.position.set(ctr.x, seaLevel, ctr.z);
          group.add(water);
        }
        const height = exportHeightmap ? await bakeHeightAsset(ctr.x, ctr.z, cellSize, cellSize) : null;
        tilePackages.push({
          cell,
          group,
          water,
          colorCanvas: bakeColor ? await bakeRegionCanvas(2, ctr.x, ctr.z, cellSize, cellSize, texRes) : null,
          normalCanvas: bakeNormal ? await bakeRegionCanvas(1, ctr.x, ctr.z, cellSize, cellSize, texRes) : null,
          heightCanvas: height?.canvas ?? null,
          heightRaw16: height?.raw16 ?? null,
          splatCanvas: exportHeightmap && options.exportSplat ? await bakeRegionCanvas(3, ctr.x, ctr.z, cellSize, cellSize, texRes) : null,
          collisionModel: exportCollision ? await buildCollisionModel(ctr.x, ctr.z, cellSize, cellSize, `Collision_Tile_${cell.cx}_${cell.cz}`) : null
        });
      }
    }
    bakeMat.dispose();
    quadMesh.geometry.dispose();
    const zipFiles = {};
    const pathFor = (path) => {
      const root = options.packageRoot;
      if (!root) return path;
      if (path === root || path.startsWith(`${root}/`)) return path;
      return options.packagePaths?.[path] ?? `${root}/${path}`;
    };
    if (meterElevation) {
      zipFiles[pathFor("elevation.json")] = new TextEncoder().encode(JSON.stringify({
        units: "meters",
        heightMin: exportRange.min,
        heightMax: exportRange.max,
        heightSpan: exportHeightSpan,
        seaLevel
      }, null, 2));
    }
    if (exportPreset) {
      const presetData = {
        app: "terrain-studio",
        version: 1,
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        params: engineParams
      };
      zipFiles[pathFor("terrain_preset.json")] = new TextEncoder().encode(JSON.stringify(presetData, null, 2));
    }
    if (colorCanvas) {
      zipFiles[pathFor("textures/terrain_color.png")] = await canvasToUint8Array(colorCanvas);
    }
    if (propertiesCanvas) zipFiles[pathFor("textures/terrain_orm.png")] = await canvasToUint8Array(propertiesCanvas);
    if (normalCanvas) {
      zipFiles[pathFor("textures/terrain_normal.png")] = await canvasToUint8Array(normalCanvas);
    }
    if (heightCanvas) {
      if (options.heightmapRawPath && heightRaw16) zipFiles[pathFor(options.heightmapRawPath)] = heightRaw16;
      else zipFiles[pathFor("textures/terrain_heightmap.png")] = await canvasToUint8Array(heightCanvas);
    }
    if (splatCanvas) {
      zipFiles[pathFor("textures/terrain_splat.png")] = await canvasToUint8Array(splatCanvas);
    }
    let exportedModel = null;
    let exportedCollision = null;
    const serializeModel = (model) => format === "glb" ? serializeGlb(model) : new TextEncoder().encode(new OBJExporter().parse(model));
    const serializeCollision = serializeGlb;
    try {
      if (includeMesh && separateTileExport) {
        for (const tile of tilePackages) {
          onToast(`Packaging tile ${tile.cell.cx}, ${tile.cell.cz}...`);
          tile.model = await serializeModel(tile.group);
        }
      } else if (includeMesh) {
        onToast(`Packaging primary ${format.toUpperCase()}...`);
        exportedModel = await serializeModel(exportGroup);
      }
      if (separateTileExport && exportCollision) {
        for (const tile of tilePackages) {
          if (tile.collisionModel) tile.collision = await serializeCollision(tile.collisionModel);
        }
      } else if (exportCollision && collisionModel) {
        onToast("Packaging collision mesh...");
        exportedCollision = await serializeCollision(collisionModel);
      }
    } finally {
      exportGroup.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry.dispose();
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          materials.forEach((material) => {
            if (material.map) material.map.dispose();
            if (material.normalMap) material.normalMap.dispose();
            if (material.roughnessMap) material.roughnessMap.dispose();
            material.dispose();
          });
        }
      });
      if (collisionModel) {
        collisionModel.geometry.dispose();
        collisionModel.material.dispose();
      }
      for (const tile of tilePackages) {
        if (tile.water) {
          tile.water.geometry.dispose();
          tile.water.material.dispose();
        }
        if (tile.collisionModel) {
          tile.collisionModel.geometry.dispose();
          tile.collisionModel.material.dispose();
        }
      }
    }
    const modelExt = format === "glb" ? "glb" : "obj";
    if (exportedModel) {
      zipFiles[pathFor(`terrain.${modelExt}`)] = exportedModel;
    }
    if (exportedCollision) {
      zipFiles[pathFor("collision.glb")] = exportedCollision;
    }
    if (separateTileExport) {
      const manifest = createTileExportManifest(tiles, format, {
        includeMesh,
        packageRoot: options.packageRoot,
        packagePaths: options.packagePaths,
        heightmapRawPath: options.heightmapRawPath,
        exportCollision,
        exportWater: includeWater,
        bakeColor,
        bakeNormal,
        exportHeightmap,
        exportSplat: options.exportSplat
      });
      zipFiles[pathFor("tiles.json")] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
      for (const tile of tilePackages) {
        if (tile.model) zipFiles[pathFor(tilePackageAssetPath(tile.cell, `terrain.${modelExt}`, options))] = tile.model;
        if (tile.collision) zipFiles[pathFor(tilePackageAssetPath(tile.cell, "collision.glb", options))] = tile.collision;
        if (tile.colorCanvas) zipFiles[pathFor(tilePackageAssetPath(tile.cell, "textures/terrain_color.png", options))] = await canvasToUint8Array(tile.colorCanvas);
        if (tile.normalCanvas) zipFiles[pathFor(tilePackageAssetPath(tile.cell, "textures/terrain_normal.png", options))] = await canvasToUint8Array(tile.normalCanvas);
        if (tile.heightCanvas) {
          const heightPath = tilePackageHeightmapPath(tile.cell, options);
          zipFiles[pathFor(heightPath)] = options.heightmapRawPath && tile.heightRaw16 ? tile.heightRaw16 : await canvasToUint8Array(tile.heightCanvas);
        }
        if (tile.splatCanvas) zipFiles[pathFor(tilePackageAssetPath(tile.cell, "textures/terrain_splat.png", options))] = await canvasToUint8Array(tile.splatCanvas);
        const waterFiles = options.tileWaterMaskFiles?.[`${tile.cell.cx},${tile.cell.cz}`];
        if (waterFiles) {
          for (const [path, data] of Object.entries(waterFiles)) {
            zipFiles[pathFor(`${tileExportFolder(tile.cell)}/${path}`)] = data;
          }
        }
        if (exportPreset) {
          zipFiles[pathFor(`${tileExportFolder(tile.cell)}/terrain_preset.json`)] = new TextEncoder().encode(JSON.stringify({
            app: "terrain-studio",
            version: 1,
            exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
            params: engineParams,
            tile: tile.cell
          }, null, 2));
        }
      }
    }
    if (options.extraZipFiles) {
      for (const [path, data] of Object.entries(options.extraZipFiles)) zipFiles[pathFor(path)] = data;
    }
    onToast("Terrain export complete");
    return { files: zipFiles, diagnostics: [], filename: `${options.exportPresetId && options.exportPresetId !== "custom" ? `${options.exportPresetId}_` : ""}terrain_export-${engineParams.seed}.zip` };
  }
}
const DEFAULT_STACK_GLSL = generateStackGLSL(defaultLegacyStack());
const FACES = [
  { name: "pos_x", o: [1, -1, -1], u: [0, 2, 0], v: [0, 0, 2] },
  { name: "neg_x", o: [-1, -1, 1], u: [0, 2, 0], v: [0, 0, -2] },
  { name: "pos_y", o: [-1, 1, -1], u: [0, 0, 2], v: [2, 0, 0] },
  { name: "neg_y", o: [-1, -1, 1], u: [0, 0, -2], v: [2, 0, 0] },
  { name: "pos_z", o: [-1, -1, 1], u: [2, 0, 0], v: [0, 2, 0] },
  { name: "neg_z", o: [1, -1, -1], u: [-2, 0, 0], v: [0, 2, 0] }
];
const BAKE_VERTEX = (
  /* glsl */
  `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position, 1.0); }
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
  ${PALETTE_UNIFORMS_GLSL}
  ${TERRAIN_COLOR_FUNCTIONS_GLSL}
  ${SURFACE_TEXTURE_UNIFORMS_GLSL}
  ${MANUAL_SURFACE_WEIGHTS_GLSL}
  ${SURFACE_TEXTURE_FUNCTIONS_GLSL}

  uniform vec3 uFaceOrigin, uFaceU, uFaceV;
  uniform float uNormalStrength, uAO;
  uniform bool uBakeLighting;
  varying vec2 vUv;

  void main() {
    vec3 cube = uFaceOrigin + vUv.x * uFaceU + vUv.y * uFaceV;
    vec3 dir = normalize(cube);

    vec3 ref = abs(dir.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0);
    vec3 t1 = normalize(cross(ref, dir));
    vec3 t2 = cross(dir, t1);
    float eps = uPlanetEps;
    vec3 dA = normalize(dir + t1 * eps);
    vec3 dB = normalize(dir + t2 * eps);
    float hC = heightAt3D(dir), hA = heightAt3D(dA), hB = heightAt3D(dB);
    vec3 pC = dir*(uPlanetRadius+hC), pA = dA*(uPlanetRadius+hA), pB = dB*(uPlanetRadius+hB);
    vec3 nGeo = normalize(cross(pA-pC, pB-pC));
    if (dot(nGeo, dir) < 0.0) nGeo = -nGeo;
    float up = clamp(dot(nGeo, dir), 0.0, 1.0);
    vec3 n = normalize(mix(dir, nGeo, uNormalStrength));

    Climate cl = planetClimateAt(dir);
    BiomeWeights bw = biomeWeightsAt(cl);
    float slope = 1.0 - up;
    float hRel = hC - uSeaLevel;
    float h01 = hC / max(uHeightScale, 1e-3);
    // triplanar color-detail (matches PlanetMaterial's live shader so baked
    // textures line up): avoids the sphere xz-projection stretching
    vec3 colP = pC;
    vec3 colBlend = abs(dir);
    colBlend /= max(colBlend.x + colBlend.y + colBlend.z, 1e-4);
    vec3 colSeed = vec3(uSeedOffset, uSeedOffset.x - uSeedOffset.y);
    float jitter = (cl.region-0.5)*0.8 + (vnoiseTri(colP*0.045+colSeed, colBlend)-0.5)*0.6;
    float detail = vnoiseTri(colP*0.35 + colSeed.yzx, colBlend);
    float microN = vnoiseTri(colP*0.9, colBlend);
    TerrainColorResult tc = computeTerrainAlbedo(cl, bw, hC, hRel, h01, slope, detail, jitter, microN);

    SurfaceTexResult surface=applySurfaceMaterials(tc.albedo,n,n,nGeo,pC,0.0,tc,cl,bw,slope,hRel,h01,detail,jitter);
    tc.albedo=surface.albedo;n=surface.normal;
    vec3 col = tc.albedo;
    if (uBakeLighting) {
      float concave = clamp(((hA+hB)*0.5 - hC) / (uHeightScale*0.02 + 1.0), 0.0, 1.0);
      float valley = 1.0 - smoothstep(0.0, uHeightScale*0.55, hC);
      float ao = 1.0 - uAO*(concave*0.45 + valley*0.22);
      ao = applyRidgeAccent(ao, (hC - (hA+hB)*0.5) / (uHeightScale*0.02 + 1.0));
      float diff = max(dot(n, uSunDir), 0.0);
      vec3 sunCol = uTerrainSunCol * uTerrainSunIntensity;
      vec3 skyAmb = uTerrainSkyAmb * 0.50 * (up*0.5+0.5);
      vec3 bounce = uTerrainBounce * 0.25 * (1.0 - up*0.5);
      col = tc.albedo * (sunCol*diff + skyAmb + bounce) * ao;
    }
    col = pow(col, vec3(1.0/2.2));
    gl_FragColor = vec4(col, 1.0);
  }
`
);
async function rtToCanvas(renderer, rt, w, h) {
  const px = new Uint8Array(w * h * 4);
  await readRenderTargetPixelsAsync(renderer, rt, 0, 0, w, h, px);
  const canvas = createExportCanvas();
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const s = (h - 1 - y) * w * 4;
    img.data.set(px.subarray(s, s + w * 4), y * w * 4);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
async function canvasToPng(canvas) {
  return canvasPngBytes(canvas);
}
class PlanetExportBuilder {
  static async build(renderer, params, uniforms, options, onToast = () => {
  }, stackGLSL = DEFAULT_STACK_GLSL, stack = null) {
    const format = options.format || "glb";
    const meshRes = parseInt(options.meshRes, 10) || 128;
    const bakeColor = options.bakeColor !== false;
    const texRes = parseInt(options.texRes, 10) || 1024;
    const bakeLighting = !!options.bakeLighting;
    const exportWater = !!options.exportWater;
    const exportPreset = !!options.exportPreset;
    const radius = params.planetRadius;
    params.heightScale;
    const seaLevel = params.seaLevel;
    const sampler = new PlanetHeightSampler(uniforms, () => ({
      octaves: Math.round(params.octaves)
    }), stack);
    const quadScene = new THREE.Scene();
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    quadScene.add(quadMesh);
    const bakeUniforms = {
      uFaceOrigin: { value: new THREE.Vector3() },
      uFaceU: { value: new THREE.Vector3() },
      uFaceV: { value: new THREE.Vector3() },
      uBakeLighting: { value: bakeLighting }
    };
    for (const key in uniforms) {
      const val = uniforms[key].value;
      bakeUniforms[key] = { value: val && typeof val.clone === "function" ? val.clone() : val };
    }
    const bakeMat = new THREE.ShaderMaterial({
      defines: { OCTAVES: Math.round(params.octaves), PLANET_MODE: 1 },
      uniforms: bakeUniforms,
      vertexShader: BAKE_VERTEX,
      fragmentShader: buildBakeFragment(buildPlanetHeightGLSL(stackGLSL.body3d))
    });
    installSurfaceMaterialBackend(bakeMat);
    quadMesh.material = bakeMat;
    const group = new THREE.Group();
    group.name = "Planet";
    const vps = meshRes + 1;
    const tmp = new THREE.Vector3();
    for (let fi = 0; fi < FACES.length; fi++) {
      const face = FACES[fi];
      onToast(`Building face ${fi + 1}/6 (${face.name})…`);
      const O = new THREE.Vector3(...face.o);
      const U = new THREE.Vector3(...face.u);
      const V = new THREE.Vector3(...face.v);
      const positions = new Float32Array(vps * vps * 3);
      const uvs = new Float32Array(vps * vps * 2);
      let p = 0, t = 0;
      for (let j = 0; j < vps; j++) {
        for (let i = 0; i < vps; i++) {
          const fu = i / meshRes, fv = j / meshRes;
          tmp.copy(O).addScaledVector(U, fu).addScaledVector(V, fv).normalize();
          const r = radius + sampler.heightAt3D(tmp.x, tmp.y, tmp.z);
          positions[p++] = tmp.x * r;
          positions[p++] = tmp.y * r;
          positions[p++] = tmp.z * r;
          uvs[t++] = fu;
          uvs[t++] = fv;
        }
      }
      const indices = [];
      for (let j = 0; j < meshRes; j++) {
        for (let i = 0; i < meshRes; i++) {
          const a = j * vps + i, b = a + 1, c = a + vps, d = c + 1;
          indices.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      let map = null;
      if (bakeColor) {
        bakeUniforms.uFaceOrigin.value.copy(O);
        bakeUniforms.uFaceU.value.copy(U);
        bakeUniforms.uFaceV.value.copy(V);
        const rt = new THREE.WebGLRenderTarget(texRes, texRes);
        const canvas = await withExportRenderTarget(renderer, rt, () => {
          renderer.render(quadScene, quadCam);
          return rtToCanvas(renderer, rt, texRes, texRes);
        });
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map._canvas = canvas;
      }
      const mat = new THREE.MeshStandardMaterial({
        name: `Planet_${face.name}`,
        map,
        roughness: 0.9,
        metalness: 0.03,
        color: map ? 16777215 : 9083498
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `Planet_${face.name}`;
      group.add(mesh);
    }
    if (exportWater && seaLevel > 0.5) {
      onToast("Adding ocean shell…");
      const waterGeo = new THREE.SphereGeometry(radius + seaLevel, 128, 96);
      const waterMat = new THREE.MeshStandardMaterial({
        name: "Planet_Ocean",
        color: 1200234,
        roughness: 0.15,
        metalness: 0.6,
        transparent: true,
        opacity: 0.75
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.name = "Planet_Ocean";
      group.add(waterMesh);
    }
    bakeMat.dispose();
    quadMesh.geometry.dispose();
    onToast(`Packaging ${format.toUpperCase()}…`);
    const zipFiles = {};
    let model = null;
    try {
      if (format === "glb") {
        model = await serializeGlb(group);
        if (model) zipFiles["planet.glb"] = model;
      } else {
        const objText = new OBJExporter().parse(group);
        zipFiles["planet.obj"] = new TextEncoder().encode(objText);
        let fi = 0;
        for (const child of group.children) {
          if (child.material?.map?._canvas) {
            zipFiles[`textures/${child.name}.png`] = await canvasToPng(child.material.map._canvas);
          }
          fi++;
        }
      }
      if (exportPreset) {
        zipFiles["planet_preset.json"] = new TextEncoder().encode(
          JSON.stringify({ app: "terrain-studio", mode: "planet", version: 1, params }, null, 2)
        );
      }
    } finally {
      group.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    if (options.extraZipFiles) Object.assign(zipFiles, options.extraZipFiles);
    onToast("Planet export complete");
    return { files: zipFiles, diagnostics: [], filename: `planet_export-${params.seed}.zip` };
  }
}
async function exportTerrain(terrain, { signal, onProgress, region, ...options } = {}) {
  terrain._assertAlive();
  signal?.throwIfAborted();
  if (options.format && !["glb", "obj"].includes(options.format))
    throw new TypeError("Export format must be glb or obj");
  for (const key of ["meshRes", "texRes", "heightRes", "collisionRes"])
    if (options[key] !== void 0 && (!Number.isInteger(options[key]) || options[key] < 2 || options[key] > (key === "meshRes" ? 1024 : 4096)))
      throw new RangeError(`Invalid ${key}`);
  const configuration = terrain.configuration, document = terrain.serialize();
  let size = configuration.layout.chunkCount * configuration.layout.chunkSize;
  if (terrain.mode === "infinite") {
    if (!region || ![region.cx, region.cz, region.size].every(Number.isFinite) || region.size <= 0 || region.size > 1e5)
      throw new TypeError(
        "Infinite exports require a finite square region {cx,cz,size} in world units"
      );
    size = region.size;
    options.tiles = [{ cx: region.cx / size, cz: region.cz / size }];
  } else if (region) throw new TypeError("region is only supported for infinite terrain");
  const uniforms = Object.fromEntries(
    Object.entries(terrain._uniforms).map(([name, u]) => [
      name,
      {
        value: u.value?.isTexture ? u.value : u.value?.clone ? u.value.clone() : Array.isArray(u.value) ? u.value.map((v) => v?.clone ? v.clone() : v) : u.value
      }
    ])
  );
  const source = new TerrainSource(configuration, terrain.mode);
  source.install(uniforms);
  uniforms.uUseTerrainHeightTex.value = 0;
  uniforms.uUseTerrainBiomeTex.value = 0;
  uniforms.uUseInfiniteFieldCache.value = 0;
  const params = { ...terrain._params, planetRadius: configuration.layout.radius };
  const progress = (message) => {
    signal?.throwIfAborted();
    terrain._assertAlive();
    onProgress?.(message);
  };
  try {
    let result;
    if (terrain.mode === "planet")
      result = await PlanetExportBuilder.build(
        terrain._renderer,
        params,
        uniforms,
        options,
        progress,
        source.program,
        source.stack
      );
    else
      result = await TerrainExportBuilder.build(
        terrain._renderer,
        params,
        uniforms,
        size,
        { ...options, mini: terrain.mini?.controller.exportSpec() },
        progress,
        source.program
      );
    signal?.throwIfAborted();
    result.files["terrain.json"] = new TextEncoder().encode(JSON.stringify(document, null, 2));
    return result;
  } finally {
    source.dispose();
  }
}
function zipTerrainExport(result, { level = 6 } = {}) {
  return zipSync(result.files, { level });
}
export {
  exportTerrain,
  zipTerrainExport
};
//# sourceMappingURL=export.js.map
