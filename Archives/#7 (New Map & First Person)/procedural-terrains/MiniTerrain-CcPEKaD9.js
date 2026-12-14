import * as THREE from "three";
import { P as PRESETS, D as DEFAULT_PARAMS, t as terrainStyle, b as terrainMaterial } from "./ProgramHealthGate-C9epuXyb.js";
import { b as buildChunkGeometry, c as createTerrain } from "./FiniteTerrain-DPFIbN3I.js";
import { M as MINI_VISUAL_PARAMS, a as MINI_LIGHTING_GLSL, b as miniLightingUniforms, c as createMiniWaterCutMaterial, m as miniStylePatch, d as miniWaterColors, e as applyMiniWaterLook, f as createMiniWaterSurfaceMaterial } from "./MiniWaterMaterial-ZrWRUh0N.js";
import { m as miniCutColor } from "./FiniteTerrainConfiguration-DWSU78oQ.js";
import { m as miniFootprint, M as MINI_BEVEL_GLSL } from "./TerrainSources-CbU_2sUT.js";
import { a as applyTerrainShapeUniforms, b as applyTerrainShadingUniforms } from "./generation-gKe3IrhX.js";
import { T as TerrainHeightCache } from "./TerrainHeightCache-DWyGNh6z.js";
import { c as compileMaterial } from "./CompileMaterial-BY-NRuKS.js";
import { w as withRendererState } from "./RendererState-BwgUc9ze.js";
const MINI_TERRAIN_VERSION = 3;
const MINI_REFERENCE_WIDTH = 1024;
const MINI_WIDTH_LIMITS = Object.freeze({ min: 512, max: 2048 });
const MINI_RELIEF_RATIO = 0.32;
const MINI_HEIGHT_RATIO = 0.6;
const MINI_FORMATION_SEA01 = 0.22;
const MINI_WATER_SWING01 = 0.16;
const MINI_QUALITY_PROFILES = Object.freeze({
  balanced: Object.freeze({ id: "balanced", label: "Balanced", segments: 128, waterMode: "volumetric" }),
  high: Object.freeze({ id: "high", label: "High", segments: 256, waterMode: "volumetric" }),
  capture: Object.freeze({ id: "capture", label: "Capture", segments: 512, waterMode: "volumetric" })
});
Object.freeze(Object.keys(MINI_QUALITY_PROFILES));
const MINI_CUT_STYLES = Object.freeze({
  strata: Object.freeze({
    id: "strata",
    label: "Layered rock",
    topsoil: [0.3, 0.22, 0.15],
    bandA: [0.6, 0.52, 0.42],
    bandB: [0.48, 0.4, 0.32],
    deep: [0.3, 0.27, 0.24],
    sediment: [0.74, 0.66, 0.5],
    bands: 9
  }),
  soil: Object.freeze({
    id: "soil",
    label: "Soil & sand",
    topsoil: [0.26, 0.19, 0.12],
    bandA: [0.66, 0.55, 0.4],
    bandB: [0.56, 0.45, 0.32],
    deep: [0.42, 0.34, 0.26],
    sediment: [0.8, 0.72, 0.55],
    bands: 6
  }),
  dark: Object.freeze({
    id: "dark",
    label: "Dark earth",
    topsoil: [0.16, 0.12, 0.09],
    bandA: [0.3, 0.25, 0.21],
    bandB: [0.24, 0.2, 0.17],
    deep: [0.13, 0.11, 0.1],
    sediment: [0.42, 0.37, 0.3],
    bands: 7
  })
});
Object.freeze(Object.keys(MINI_CUT_STYLES));
const MINI_SHAPES = Object.freeze(["square", "circle", "hexagon"]);
const MINI_CLOUD_SHAPES = Object.freeze(["circle", "square"]);
const MINI_RECIPES = Object.freeze({
  // Fully procedural diorama: no imposed composition, the relief comes from
  // a regular procedural preset (+ noise stack), only scaled to the footprint.
  procedural: Object.freeze({
    id: "procedural",
    label: "Procédural",
    labelEn: "Procedural",
    shape: 0,
    geometry: [0, 0, 0, 0],
    heights: [0, 0, 0, 0],
    detail: [0, 0, 0, 0],
    wobble: 0,
    jitter: { center: 0, angle: 0, radius: 0 },
    palette: "coast",
    cutStyle: "strata",
    water: "tropical",
    vegetation: 0.7,
    clouds: 0.75,
    climate: null
  }),
  cove: Object.freeze({
    id: "cove",
    label: "Crique aux falaises",
    labelEn: "Cliff cove",
    shape: 1,
    // radius of the sheltered bowl, ring width, opening half-angle, cliff width
    geometry: [0.44, 0.42, 0.8, 0.035],
    // land height, sea-floor depth, beach height, secondary peak (relief units)
    heights: [0.5, 0.26, 0.035, 0.12],
    // detail on land / under water, terrace steps, terrace strength
    detail: [0.3, 0.08, 11, 0.5],
    wobble: 0.2,
    jitter: { center: 0.08, angle: 0.3, radius: 0.08 },
    palette: "tropical",
    cutStyle: "strata",
    water: "tropical",
    vegetation: 0.75,
    clouds: 0.75,
    climate: { tempBias: 0.42, moistBias: 0.3 }
  }),
  islet: Object.freeze({
    id: "islet",
    label: "Îlot boisé",
    labelEn: "Wooded islet",
    shape: 2,
    // island radius, shelf width, peak offset distance, shoreline width
    geometry: [0.64, 0.85, 0.34, 0.06],
    heights: [0.4, 0.24, 0.03, 0.16],
    detail: [0.3, 0.07, 0, 0],
    wobble: 0.22,
    jitter: { center: 0.12, angle: 3.14159, radius: 0.1 },
    palette: "tropical",
    cutStyle: "soil",
    water: "tropical",
    vegetation: 0.9,
    clouds: 0.75,
    climate: { tempBias: 0.45, moistBias: 0.38 }
  }),
  lake: Object.freeze({
    id: "lake",
    label: "Lac de montagne",
    labelEn: "Mountain lake",
    shape: 3,
    // lake radius, shore width, back-range spread, shoreline width
    geometry: [0.54, 0.3, 0.85, 0.07],
    heights: [0.3, 0.14, 0.03, 0.46],
    detail: [0.42, 0.06, 0, 0],
    wobble: 0.3,
    jitter: { center: 0.1, angle: 0.45, radius: 0.08 },
    palette: "earth",
    cutStyle: "dark",
    water: "lake",
    vegetation: 0.6,
    clouds: 0.75,
    climate: { tempBias: 0.32, moistBias: 0.25 }
  })
});
const MINI_RECIPE_IDS = Object.freeze(Object.keys(MINI_RECIPES));
Object.freeze(MINI_RECIPE_IDS.filter((id) => id !== "procedural"));
const DEFAULT_MINI_RECIPE = "procedural";
const DEFAULT_MINI_PRESET = "archipelago";
Object.freeze(
  Object.entries(PRESETS).map(([id, preset]) => Object.freeze({ id, label: preset.label }))
);
const MINI_PROCEDURAL_RELIEF = 0.9;
const MINI_PROP_SCALE_LIMITS = Object.freeze({ min: 0.25, max: 3 });
const MINI_TREE_SCALE = 2.2;
const MINI_ROCK_SCALE = 2.5;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const finite = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;
function hash32(x) {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 2146121005) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2221713035) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
function deriveMiniSeeds(seed) {
  const s = Number(seed) >>> 0;
  return {
    relief: hash32(s ^ 1380273222),
    // 'RELF'
    props: hash32(s ^ 1347571536),
    // 'PROP'
    clouds: hash32(s ^ 1129074517),
    // 'CLOU'
    noise: hash32(s ^ 1313818963)
    // 'NOIS'
  };
}
function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function createMiniTerrainState({ recipe = DEFAULT_MINI_RECIPE, seed = 1337, preset = null } = {}) {
  const r = MINI_RECIPES[recipe] ?? MINI_RECIPES[DEFAULT_MINI_RECIPE];
  return normalizeMiniTerrainState({
    version: MINI_TERRAIN_VERSION,
    recipe: r.id,
    preset,
    seed,
    width: MINI_REFERENCE_WIDTH,
    quality: "high",
    relief: 1,
    waterLevel: 0.5,
    vegetation: r.vegetation,
    propScale: 1,
    clouds: r.clouds,
    cloudSpread: 100,
    cloudShape: "circle",
    cutStyle: r.cutStyle,
    shape: "square",
    socle: true,
    backdrop: [0.91, 0.89, 0.86],
    camera: null
  });
}
function normalizeMiniTerrainState(input) {
  if (!input || typeof input !== "object") return null;
  finite(input.version, 1);
  const recipe = MINI_RECIPES[input.recipe] ? input.recipe : DEFAULT_MINI_RECIPE;
  const r = MINI_RECIPES[recipe];
  const quality = MINI_QUALITY_PROFILES[input.quality] ? input.quality : "high";
  const cutStyle = MINI_CUT_STYLES[input.cutStyle] ? input.cutStyle : r.cutStyle;
  const backdrop = Array.isArray(input.backdrop) && input.backdrop.length === 3 ? input.backdrop.map((c) => clamp(finite(c, 0.9), 0, 1)) : [0.91, 0.89, 0.86];
  const camera = normalizeMiniCamera(input.camera);
  return {
    version: MINI_TERRAIN_VERSION,
    recipe,
    // procedural base preset (null for composed recipes)
    preset: recipe === "procedural" ? PRESETS[input.preset] ? input.preset : DEFAULT_MINI_PRESET : null,
    seed: finite(input.seed, 1337) >>> 0,
    width: clamp(Math.round(finite(input.width, MINI_REFERENCE_WIDTH)), MINI_WIDTH_LIMITS.min, MINI_WIDTH_LIMITS.max),
    quality,
    relief: clamp(finite(input.relief, 1), 0.4, 1.6),
    waterLevel: clamp(finite(input.waterLevel, 0.5), 0, 1),
    vegetation: clamp(finite(input.vegetation, r.vegetation), 0, 1),
    propScale: clamp(finite(input.propScale, 1), MINI_PROP_SCALE_LIMITS.min, MINI_PROP_SCALE_LIMITS.max),
    clouds: clamp(finite(input.clouds, r.clouds), 0, 1),
    // Older projects used a radius of width * 1.15 * 0.62.
    cloudSpread: clamp(finite(input.cloudSpread, 142.6), 10, 200),
    cloudShape: MINI_CLOUD_SHAPES.includes(input.cloudShape) ? input.cloudShape : "circle",
    cutStyle,
    waterEdges: clamp(finite(input.waterEdges, 1), 0, 2),
    waterBevel: clamp(finite(input.waterBevel, 0), 0, 10),
    terrainBevel: clamp(finite(input.bevelSync === true ? input.waterBevel : input.terrainBevel, 0), 0, 10),
    bevelSync: input.bevelSync === true,
    bevelStyle: input.bevelStyle === "rounded" ? "rounded" : "chamfer",
    shape: MINI_SHAPES.includes(input.shape) ? input.shape : "square",
    socle: input.socle !== false,
    backdrop,
    camera
  };
}
function normalizeMiniCamera(camera) {
  if (!camera || typeof camera !== "object") return null;
  const views = Array.isArray(camera.views) ? camera.views.slice(0, 8).map(normalizeMiniView).filter(Boolean) : [];
  return { views };
}
function normalizeMiniView(view) {
  if (!view || typeof view !== "object") return null;
  const theta = finite(view.theta, NaN);
  const phi = finite(view.phi, NaN);
  const radius = finite(view.radius, NaN);
  if (![theta, phi, radius].every(Number.isFinite)) return null;
  const target = Array.isArray(view.target) && view.target.length === 3 ? view.target.map((v) => finite(v, 0)) : [0, 0, 0];
  return {
    name: String(view.name ?? "View").slice(0, 40),
    theta,
    phi,
    radius,
    target
  };
}
function isMiniTerrainState(state) {
  return !!state && typeof state === "object" && !!MINI_RECIPES[state.recipe];
}
function resolveMiniLayout(state) {
  const s = normalizeMiniTerrainState(state) ?? createMiniTerrainState();
  const W = s.width;
  let heightScale;
  let reliefHeight;
  let formationSea;
  if (s.recipe === "procedural") {
    const pp = PRESETS[s.preset]?.params ?? {};
    const factor = W / 2048 * MINI_PROCEDURAL_RELIEF * s.relief;
    heightScale = Math.round((pp.heightScale ?? DEFAULT_PARAMS.heightScale) * factor);
    reliefHeight = heightScale * 0.5;
    formationSea = Math.round((pp.seaLevel ?? DEFAULT_PARAMS.seaLevel) * factor * 100) / 100;
  } else {
    heightScale = Math.round(W * MINI_HEIGHT_RATIO);
    reliefHeight = W * MINI_RELIEF_RATIO;
    formationSea = Math.round(MINI_FORMATION_SEA01 * reliefHeight * 100) / 100;
  }
  const seaLevel = Math.max(
    1,
    Math.round((formationSea + (s.waterLevel - 0.5) * 2 * MINI_WATER_SWING01 * reliefHeight) * 100) / 100
  );
  const segments = MINI_QUALITY_PROFILES[s.quality].segments;
  const baseDepth = Math.round(W * 0.07);
  const circle = s.shape === "circle";
  return {
    width: W,
    half: W / 2,
    heightScale,
    reliefHeight,
    // relief units -> h01 of the engine height scale
    reliefToH01: reliefHeight / heightScale,
    formationSea,
    seaLevel,
    segments,
    baseDepth,
    shape: s.shape,
    hexagon: s.shape === "hexagon",
    waterBevel: circle ? W / 2 : s.shape === "hexagon" ? 0 : W * s.waterBevel / 100,
    terrainBevel: circle ? W / 2 : s.shape === "hexagon" ? 0 : W * s.terrainBevel / 100,
    rounded: circle || s.shape === "square" && s.bevelStyle === "rounded",
    socleHeight: Math.round(W * 0.045),
    socleMargin: Math.round(W * 0.018),
    quadSize: W / segments
  };
}
function resolveMiniComposition(state) {
  const s = normalizeMiniTerrainState(state) ?? createMiniTerrainState();
  const r = MINI_RECIPES[s.recipe];
  const rand = makeRandom(deriveMiniSeeds(s.seed).relief);
  const baseAngle = 0.35;
  const angle = baseAngle + (rand() * 2 - 1) * r.jitter.angle;
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);
  const cx = (rand() * 2 - 1) * r.jitter.center;
  const cz = (rand() * 2 - 1) * r.jitter.center;
  const radiusScale = 1 + (rand() * 2 - 1) * r.jitter.radius;
  const phases = [rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2];
  const relief = s.relief;
  const k = resolveMiniLayout(s).reliefToH01;
  const [g0, g1, g2, g3] = r.geometry;
  const [hLand, hDepth, hBeach, hPeak] = r.heights;
  const [dLand, dSea, steps, terraceStrength] = r.detail;
  return {
    shape: r.shape,
    // (front dir x, front dir z, center x, center z) — centre in [-1,1] units,
    // pushed slightly AWAY from the front so the focal area stays framed.
    frame: [dirX, dirZ, cx - dirX * 0.12, cz - dirZ * 0.12],
    geometry: [g0 * radiusScale, g1, g2, g3],
    heights: [hLand * relief * k, hDepth * Math.sqrt(relief) * k, hBeach * k, hPeak * relief * k],
    wobble: [phases[0], phases[1], phases[2], r.wobble],
    detail: [dLand * relief * k, dSea * k, steps > 0 ? steps / k : 0, terraceStrength],
    cameraAzimuth: angle + 0.42
  };
}
function miniCompositionUniformValues(state) {
  if (!isMiniTerrainState(state)) {
    return { shape: 0, frame: [0, 1, 0, 0], geometry: [0, 0, 0, 0], heights: [0, 0, 0, 0], wobble: [0, 0, 0, 0], detail: [0, 0, 0, 0] };
  }
  const c = resolveMiniComposition(state);
  return { shape: c.shape, frame: c.frame, geometry: c.geometry, heights: c.heights, wobble: c.wobble, detail: c.detail };
}
const MINI_WATER_LOOKS = Object.freeze({
  tropical: {
    waterOpacity: 0.5,
    waterRoughness: 0.22,
    waterSpecularStrength: 0.8,
    waterDepthColorStrength: 0.9,
    waterDepthOpacityStrength: 0.75,
    waterMaxVisibleDepth: 70,
    waterShallowDistance: 6,
    waterDeepDistance: 38,
    waterAbsorptionStrength: 0.7,
    waterNaturalColor: 0.85,
    waterBiomeColorStrength: 0.2,
    waterWaveScale: 1.6,
    waterWaveStrength: 0.55,
    waterSmallWaveStrength: 0.45,
    waterLargeWaveStrength: 0.4,
    waterNormalIntensity: 0.7,
    waterFoamStrength: 0.5,
    waterFoamWidth: 2.2,
    waterFresnelStrength: 1,
    waterRefractionStrength: 0.5,
    waterUnderwaterCaustics: 0.32
  },
  lake: {
    waterOpacity: 0.62,
    waterRoughness: 0.32,
    waterSpecularStrength: 0.7,
    waterDepthColorStrength: 0.95,
    waterDepthOpacityStrength: 0.85,
    waterMaxVisibleDepth: 60,
    waterShallowDistance: 6,
    waterDeepDistance: 34,
    waterAbsorptionStrength: 0.85,
    waterNaturalColor: 0.75,
    waterBiomeColorStrength: 0.3,
    waterWaveScale: 1.8,
    waterWaveStrength: 0.4,
    waterSmallWaveStrength: 0.35,
    waterLargeWaveStrength: 0.3,
    waterNormalIntensity: 0.6,
    waterFoamStrength: 0.35,
    waterFoamWidth: 1.8,
    waterFresnelStrength: 1,
    waterRefractionStrength: 0.45,
    waterUnderwaterCaustics: 0.25
  }
});
function miniOctaveCap({ noiseScale, lacunarity }, segments) {
  const baseCells = Math.max(0.5, Number(noiseScale) || DEFAULT_PARAMS.noiseScale) * 0.1 * 1.7;
  const lac = Math.max(1.2, Number(lacunarity) || DEFAULT_PARAMS.lacunarity);
  const maxCells = Math.max(1, segments) / 3;
  return clamp(Math.floor(Math.log(maxCells / baseCells) / Math.log(lac)) + 1, 3, 8);
}
function miniShapeParams(s, segments) {
  const r = MINI_RECIPES[s.recipe];
  let shape;
  if (s.recipe === "procedural") {
    shape = {};
    for (const key of [
      "noiseScale",
      "noiseStrength",
      "terrainSmoothing",
      "octaves",
      "persistence",
      "lacunarity",
      "ridge",
      "warp",
      "falloff",
      "moistScale",
      "moistBias",
      "biomeScale",
      "tempBias",
      "snowLine",
      "normalStrength",
      "aoStrength",
      "aoRidge",
      "rockSlopeLo",
      "rockSlopeHi",
      "snowSlopeMin",
      "snowSlopeMax"
    ]) shape[key] = DEFAULT_PARAMS[key];
    const pp = { ...PRESETS[s.preset]?.params ?? {} };
    delete pp.heightScale;
    delete pp.seaLevel;
    Object.assign(shape, pp, { preset: s.preset, edgeFalloffMode: "island" });
    shape.ridge = Math.round(shape.ridge * 0.62 * 1e3) / 1e3;
    shape.terrainSmoothing = Math.max(shape.terrainSmoothing, 0.6);
    shape.persistence = Math.min(shape.persistence, 0.46);
  } else {
    shape = {
      // detail noise: few large features across the footprint, moderate ridges
      noiseScale: 26,
      noiseStrength: 1,
      persistence: 0.46,
      lacunarity: 2.05,
      ridge: 0.4,
      warp: 0.7,
      terrainSmoothing: 0.3,
      falloff: 0,
      edgeFalloffMode: "island",
      tempBias: r.climate.tempBias,
      moistBias: r.climate.moistBias,
      biomeScale: 0.6,
      snowLine: s.recipe === "lake" ? 0.82 : 0.95
    };
  }
  shape.octaves = Math.min(shape.octaves ?? 8, miniOctaveCap(shape, segments));
  return shape;
}
function miniParamsPatch(state, scope = "all") {
  const s = normalizeMiniTerrainState(state) ?? createMiniTerrainState();
  const r = MINI_RECIPES[s.recipe];
  const L = resolveMiniLayout(s);
  const seeds = deriveMiniSeeds(s.seed);
  const profile = MINI_QUALITY_PROFILES[s.quality];
  const W = L.width;
  const water = {
    seaLevel: L.seaLevel,
    waterEnabled: true
  };
  const quality = {
    waterMode: profile.waterMode,
    waterQualityPreset: "custom"
  };
  const landTop = s.recipe === "procedural" ? L.heightScale * 0.75 : L.formationSea + (r.heights[0] + r.heights[3]) * s.relief * L.reliefHeight;
  const clouds = {
    cloudsEnabled: s.clouds > 0.04,
    cloudCoverage: Math.round((0.18 + s.clouds * 0.42) * 1e3) / 1e3
  };
  const props = {
    propsEnabled: s.vegetation > 0.02,
    propsDensity: Math.round((0.6 + s.vegetation * 0.4) * 1e3) / 1e3,
    propsTreeDensity: Math.round((0.4 + s.vegetation * 1.6) * 1e3) / 1e3,
    propsGrassDensity: Math.round((0.3 + s.vegetation * 0.7) * 1e3) / 1e3,
    propsForest: Math.round(Math.min(1, s.vegetation * 1.1) * 1e3) / 1e3
  };
  const propScale = {
    propsTreeScale: Math.round(MINI_TREE_SCALE * s.propScale * 1e3) / 1e3,
    propsRockScale: Math.round(MINI_ROCK_SCALE * s.propScale * 1e3) / 1e3,
    propsGrass: Math.round(s.propScale * 1e3) / 1e3
  };
  const structure = {
    chunkCount: 1,
    chunkSize: W,
    heightScale: L.heightScale,
    terrainFormationSeaLevel: L.formationSea,
    ...quality
  };
  if (scope === "water") return water;
  if (scope === "clouds") return clouds;
  if (scope === "props") return props;
  if (scope === "propScale") return propScale;
  if (scope === "quality") return quality;
  if (scope === "structure") return structure;
  const shape = miniShapeParams(s, L.segments);
  if (scope === "shape") return shape;
  return {
    seed: seeds.noise,
    propsSeed: seeds.props,
    ...structure,
    ...water,
    ...MINI_WATER_LOOKS[r.water] ?? MINI_WATER_LOOKS.tropical,
    waterAnim: true,
    ...shape,
    // Studio presentation; sky and time of day remain editable after creation.
    ...MINI_VISUAL_PARAMS,
    skyboxEnabled: true,
    skyboxDayNightCycle: true,
    sunAzimuth: 128,
    sunElevation: 46,
    fogDensity: 0.02,
    aoStrength: 0.8,
    normalStrength: 1.15,
    // clouds sized from W: a few small formations above the composition
    ...clouds,
    cloudAltitude: Math.round(landTop + W * 0.12),
    cloudThickness: Math.round(W * 0.11),
    cloudScale: 3.4,
    cloudDetailScale: 9,
    cloudSoftness: 0.22,
    cloudMaxDistance: 2.5,
    cloudWindSpeed: 0.35,
    cloudEvolveSpeed: 0.6,
    cloudShadowsEnabled: true,
    cloudShadowOpacity: 0.3,
    // vegetation: distances from W so the whole diorama stays populated
    ...props,
    ...propScale,
    propsCullDistance: Math.round(W * 3.2),
    propsLodDistance: Math.round(W * 1.4)
  };
}
function resolveMiniCloudLayout(state) {
  const s = normalizeMiniTerrainState(state) ?? createMiniTerrainState();
  const L = resolveMiniLayout(s);
  return {
    extent: L.width * 1.15,
    radius: L.width * s.cloudSpread / 200,
    shape: s.cloudShape,
    center: { x: 0, z: 0 }
  };
}
const MINI_CHUNKS_PER_SIDE = 4;
function miniLodSegments(state) {
  const { segments } = resolveMiniLayout(state);
  const lod0 = Math.max(8, Math.round(segments / MINI_CHUNKS_PER_SIDE));
  return [lod0, lod0 / 2, lod0 / 4, lod0 / 8];
}
function resolveMiniFraming(state, { fov = 45, aspect = 16 / 9 } = {}) {
  const s = normalizeMiniTerrainState(state) ?? createMiniTerrainState();
  const L = resolveMiniLayout(s);
  const c = resolveMiniComposition(s);
  const phi = 58 * Math.PI / 180;
  const vFov = fov * Math.PI / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.5, aspect));
  const fitFov = Math.min(vFov, hFov);
  const extent = L.width * (s.shape === "square" ? 0.76 : 0.6);
  const radius = Math.round(extent / Math.tan(fitFov / 2) * 100) / 100;
  return {
    theta: c.cameraAzimuth,
    phi,
    radius,
    target: [0, L.seaLevel * 0.5, 0],
    minRadius: Math.round(L.width * 0.22),
    maxRadius: Math.round(L.width * 3.2),
    minPhi: 6 * Math.PI / 180,
    maxPhi: 86 * Math.PI / 180,
    panLimit: L.width * 0.45
  };
}
const BACKDROP_VERTEX = (
  /* glsl */
  `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
);
const BACKDROP_FRAGMENT = (
  /* glsl */
  `
uniform vec3 uColor;     // display (sRGB) colour at the horizon
varying vec3 vDir;
void main() {
  float y = normalize(vDir).y;
  vec3 top = uColor * 1.035;
  vec3 low = uColor * 0.90;
  vec3 col = mix(low, uColor, smoothstep(-0.55, 0.0, y));
  col = mix(col, top, smoothstep(0.05, 0.85, y));
  gl_FragColor = vec4(col, 1.0);
}
`
);
const SHADOW_VERTEX = (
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
const SHADOW_FRAGMENT = (
  /* glsl */
  `
uniform vec3 uSunDir;
uniform float uHalf;        // socle half-width
uniform float uLift;        // height of the diorama mass above the ground
uniform float uStrength;
uniform vec3 uShadowColor;  // display colour of full shadow
uniform float uHexagon;
uniform float uCircle;      // 1 = round footprint
varying vec3 vWorldPos;

float sdBox(vec2 p, vec2 b) {
  if (uHexagon > 0.5) {
    vec2 q = abs(p);
    return max(q.x, dot(q, vec2(0.5, 0.866025404))) - b.x * 0.866025404;
  }
  if (uCircle > 0.5) return length(p) - b.x;
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

void main() {
  vec3 sun = normalize(uSunDir);
  float elev = max(sun.y, 0.18);
  vec2 offset = -sun.xz / elev * uLift * 0.45;
  float soft = uHalf * 0.55 + uLift * 0.25;
  float drop = 1.0 - smoothstep(-soft * 0.35, soft, sdBox(vWorldPos.xz - offset, vec2(uHalf * 0.92)));
  float contact = 1.0 - smoothstep(0.0, uHalf * 0.12, sdBox(vWorldPos.xz, vec2(uHalf)));
  float shade = clamp(drop * 0.55 + contact * 0.45, 0.0, 1.0) * uStrength;
  gl_FragColor = vec4(uShadowColor * shade, shade);
}
`
);
const SOCLE_VERTEX = (
  /* glsl */
  `
varying vec3 vNormalW;
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
);
const SOCLE_FRAGMENT = (
  /* glsl */
  `
${MINI_LIGHTING_GLSL}
uniform vec3 uSunDir;
uniform vec3 uColor;       // linear albedo
uniform float uTopY;
uniform float uBottomY;
varying vec3 vNormalW;
varying vec3 vWorldPos;
void main() {
  vec3 n = normalize(vNormalW);
  float ndl = max(dot(n, normalize(uSunDir)), 0.0);
  float t = clamp((vWorldPos.y - uBottomY) / max(uTopY - uBottomY, 1.0), 0.0, 1.0);
  vec3 albedo = uColor * mix(0.78, 1.0, smoothstep(0.0, 0.35, t));
  // thin darker groove just under the section base
  albedo *= 1.0 - 0.18 * smoothstep(0.86, 1.0, t);
  vec3 lit = albedo * miniLighting(ndl, 1.0, 1.0);
  gl_FragColor = vec4(pow(max(lit, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}
`
);
const srgbToLinear = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
function chamferedBoxGeometry(width, height, depth, chamfer) {
  const c = Math.min(chamfer, height * 0.45, width * 0.1);
  const lower = new THREE.BoxGeometry(width, height - c, depth);
  lower.translate(0, -c / 2, 0);
  const upper = new THREE.BoxGeometry(width - c * 2, c, depth - c * 2);
  upper.translate(0, height / 2 - c / 2, 0);
  const merged = mergeGeometries([lower, upper]);
  lower.dispose();
  upper.dispose();
  return merged;
}
function chamferedDiscGeometry(radius, height, chamfer, segments = 128) {
  const c = Math.min(chamfer, height * 0.45, radius * 0.2);
  const lower = new THREE.CylinderGeometry(radius, radius, height - c, segments, 1);
  lower.translate(0, -c / 2, 0);
  const upper = new THREE.CylinderGeometry(radius - c, radius - c, c, segments, 1);
  upper.translate(0, height / 2 - c / 2, 0);
  const merged = mergeGeometries([lower, upper]);
  lower.dispose();
  upper.dispose();
  return merged;
}
function mergeGeometries(geometries) {
  const positions = [];
  const normals = [];
  const indices = [];
  let offset = 0;
  for (const geo of geometries) {
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    }
    const idx = geo.index;
    for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + offset);
    offset += pos.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  out.setIndex(indices);
  out.computeBoundingSphere();
  return out;
}
class MiniStudioStage {
  constructor(sharedUniforms) {
    this.group = new THREE.Group();
    this.group.name = "mini-studio-stage";
    this.backdropMaterial = new THREE.ShaderMaterial({
      name: "MiniBackdrop",
      uniforms: { uColor: { value: new THREE.Vector3(0.91, 0.89, 0.86) } },
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: BACKDROP_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false
    });
    this.backdrop = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.backdropMaterial);
    this.backdrop.name = "mini-backdrop";
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -100;
    this.backdrop.scale.setScalar(24e3);
    this.shadowMaterial = new THREE.ShaderMaterial({
      name: "MiniShadowCatcher",
      uniforms: {
        uSunDir: sharedUniforms.uSunDir,
        uHalf: { value: 512 },
        uLift: { value: 300 },
        uStrength: { value: 0.42 },
        uShadowColor: { value: new THREE.Vector3(0.36, 0.33, 0.3) },
        uCircle: { value: 0 },
        uHexagon: { value: 0 }
      },
      vertexShader: SHADOW_VERTEX,
      fragmentShader: SHADOW_FRAGMENT,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false
    });
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(plane, this.shadowMaterial);
    this.shadow.name = "mini-shadow-catcher";
    this.shadow.renderOrder = -50;
    this.socleMaterial = new THREE.ShaderMaterial({
      name: "MiniSocle",
      uniforms: {
        ...miniLightingUniforms(sharedUniforms),
        uSunDir: sharedUniforms.uSunDir,
        uColor: { value: new THREE.Vector3(0.6, 0.52, 0.4) },
        uTopY: { value: -70 },
        uBottomY: { value: -115 }
      },
      vertexShader: SOCLE_VERTEX,
      fragmentShader: SOCLE_FRAGMENT
    });
    this.socle = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.socleMaterial);
    this.socle.name = "mini-socle";
    this.fill = new THREE.HemisphereLight(14411765, 9076070, 3.2);
    this.fill.name = "mini-studio-fill";
    this.group.add(this.backdrop, this.shadow, this.socle, this.fill);
    this._layoutKey = "";
    this.group.visible = false;
  }
  /**
   * @param {object} layout  { half, baseY, socleHeight, socleMargin, maxHeight, socle, circle, hexagon }
   */
  setLayout({ half, baseY, socleHeight, socleMargin, maxHeight, socle = true, circle = false, hexagon = false }) {
    const key = `${half}:${baseY}:${socleHeight}:${socleMargin}:${socle}:${circle}:${hexagon}`;
    this.shadowMaterial.uniforms.uCircle.value = circle ? 1 : 0;
    this.shadowMaterial.uniforms.uHexagon.value = hexagon ? 1 : 0;
    const bottom = socle ? baseY - socleHeight : baseY;
    this.shadow.position.set(0, bottom - 0.5, 0);
    this.shadow.scale.set(half * 9, 1, half * 9);
    this.shadowMaterial.uniforms.uHalf.value = half + (socle ? socleMargin : 0);
    this.shadowMaterial.uniforms.uLift.value = Math.max(1, maxHeight - bottom);
    this.socle.visible = !!socle;
    this.socleMaterial.uniforms.uTopY.value = baseY;
    this.socleMaterial.uniforms.uBottomY.value = bottom;
    if (key === this._layoutKey) return;
    this._layoutKey = key;
    if (socle) {
      const width = (half + socleMargin) * 2;
      this.socle.geometry.dispose();
      this.socle.geometry = circle || hexagon ? chamferedDiscGeometry(width / 2, socleHeight, socleMargin * 0.9, hexagon ? 6 : 128) : chamferedBoxGeometry(width, socleHeight, width, socleMargin * 0.9);
      this.socle.position.set(0, baseY - socleHeight / 2, 0);
    }
  }
  /** Backdrop + shadow tint from a display-space [r,g,b] colour. */
  setBackdrop(rgb) {
    const [r, g, b] = rgb;
    this.backdropMaterial.uniforms.uColor.value.set(r, g, b);
    this.shadowMaterial.uniforms.uShadowColor.value.set(r * 0.38, g * 0.36, b * 0.35);
  }
  /** Socle albedo from a display-space colour. */
  setSocleColor(rgb) {
    const lin = rgb.map(srgbToLinear);
    this.socleMaterial.uniforms.uColor.value.set(lin[0], lin[1], lin[2]);
  }
  setLighting(state, skyActive) {
    this.backdrop.visible = !skyActive;
    if (!state) return;
    this.fill.color.setRGB(...state.ambientTopColor);
    this.fill.groundColor.setRGB(...state.groundBounceColor);
    this.shadowMaterial.uniforms.uStrength.value = Math.min(0.6, Math.max(...state.directLightColor, 0) * 0.6);
  }
  setVisible(visible) {
    this.group.visible = !!visible;
  }
  get materials() {
    return [this.backdropMaterial, this.shadowMaterial, this.socleMaterial];
  }
  dispose() {
    this.group.removeFromParent();
    this.backdrop.geometry.dispose();
    this.shadow.geometry.dispose();
    this.socle.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
function buildMiniWaterCutGeometry(half, bottom, top, inset = 0.5, bevel = 0, rounded = false, hexagon = false) {
  const h = Math.max(1, half - inset);
  const y0 = bottom;
  const y1 = Math.max(top, bottom + 0.01);
  const ring = miniFootprint(h, bevel, rounded, hexagon);
  const faces = ring.map(([x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    const normal = new THREE.Vector3(z - nz, 0, nx - x).normalize().toArray();
    return { n: normal, v: [[x, y0, z], [nx, y0, nz], [nx, y1, nz], [x, y1, z]] };
  });
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((face, i) => {
    for (const v of face.v) {
      positions.push(...v);
      normals.push(...face.n);
    }
    const o = i * 4;
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
class MiniWaterCut {
  constructor(sharedUniforms) {
    this.material = createMiniWaterCutMaterial(sharedUniforms);
    this.mesh = new THREE.Mesh(buildMiniWaterCutGeometry(512, -70, 70), this.material);
    this.mesh.name = "mini-water-cut";
    this.mesh.renderOrder = 11;
    this.mesh.frustumCulled = true;
    this.mesh.visible = false;
    this._key = "";
  }
  /** Update the box (half-width, section base, water level). */
  setBounds({ half, bottom, top, inset, bevel = 0, rounded = false, hexagon = false }) {
    bevel = Math.min(bevel, half - inset);
    const key = `${half}:${bottom}:${top}:${inset}:${bevel}:${rounded}:${hexagon}`;
    this.material.uniforms.uCutHalf.value = half - inset;
    this.material.uniforms.uCutBottom.value = bottom;
    this.material.uniforms.uMiniWaterBevel.value = bevel;
    if (key === this._key) return;
    this._key = key;
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildMiniWaterCutGeometry(half, bottom, top, inset, bevel, rounded, hexagon);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
const BAKE_VERTEX = (
  /* glsl */
  `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
);
const HEIGHT_FETCH = (
  /* glsl */
  `
uniform sampler2D uMiniHeightGrid;
uniform float uMiniGridSegments;
uniform float uHalf;
uniform float uMiniTerrainBevel;
uniform float uMiniBevelRounded;
uniform float uHeightScale;
float miniBakedHeight(vec2 xz) {
  vec2 g = (xz + uHalf) / max(uHalf * 2.0, 1.0) * uMiniGridSegments;
  vec2 uv = (g + 0.5) / (uMiniGridSegments + 1.0);
  return textureLod(uMiniHeightGrid, clamp(uv, 0.0, 1.0), 0.0).a * uHeightScale;
}
`
);
const BAKE_FRAGMENT = (
  /* glsl */
  `
precision highp float;
${HEIGHT_FETCH}
${MINI_BEVEL_GLSL}
uniform vec3 uSunDir;
uniform float uSoftness;
varying vec2 vUv;

void main() {
  vec2 xz = (vUv * 2.0 - 1.0) * uHalf;
  float h = miniBakedHeight(xz) + 0.6;
  vec3 sun = normalize(uSunDir);
  float horiz = max(length(sun.xz), 1e-3);
  vec2 dir = sun.xz / horiz;
  float rise = sun.y / horiz;          // ray climb per horizontal unit
  float stepLen = uHalf / 96.0;

  float occluded = 0.0;
  for (int i = 1; i <= 72; i++) {
    float t = float(i) * stepLen * (1.0 + float(i) * 0.02);
    vec2 q = xz + dir * t;
    float inside = step(0.0, miniBevelDistance(q, uHalf, uMiniTerrainBevel, uMiniBevelRounded));
    float above = miniBakedHeight(q) - (h + t * rise);
    // penumbra widens with distance to the occluder
    occluded = max(occluded, inside * smoothstep(0.0, uSoftness + t * 0.12, above));
  }

  float occ = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982 + 0.39;
    vec2 d = vec2(cos(a), sin(a));
    occ += clamp((miniBakedHeight(xz + d * 5.0) - h) / 5.0, 0.0, 1.0);
    occ += clamp((miniBakedHeight(xz + d * 16.0) - h) / 16.0, 0.0, 1.0);
    occ += clamp((miniBakedHeight(xz + d * 42.0) - h) / 42.0, 0.0, 1.0) * 0.8;
  }
  float ao = 1.0 - clamp(occ / 22.4 * 1.9, 0.0, 1.0) * 0.7;
  gl_FragColor = vec4(1.0 - occluded, ao, h - 0.6, 1.0);
}
`
);
const DECAL_VERTEX = (
  /* glsl */
  `
${HEIGHT_FETCH}
${MINI_BEVEL_GLSL}
attribute float aLod;
attribute float aMorph;
uniform vec4 uLodGridSegments;
uniform vec3 uLodMorphStart;
uniform vec3 uLodMorphEnd;
varying vec2 vXZ;

vec3 decalMorphedGrid(vec3 grid) {
  if (aMorph < 0.5 || aLod > 2.5) return grid;
  float segments = aLod < 0.5 ? uLodGridSegments.x : aLod < 1.5 ? uLodGridSegments.y : uLodGridSegments.z;
  float coarser = aLod < 0.5 ? uLodGridSegments.y : aLod < 1.5 ? uLodGridSegments.z : uLodGridSegments.w;
  if (abs(coarser * 2.0 - segments) > 0.5) return grid;
  vec4 base = modelMatrix * vec4(grid, 1.0);
  float viewDistance = length(vec3(base.x - cameraPosition.x, cameraPosition.y, base.z - cameraPosition.z));
  float morphStart = aLod < 0.5 ? uLodMorphStart.x : aLod < 1.5 ? uLodMorphStart.y : uLodMorphStart.z;
  float morphEnd = aLod < 0.5 ? uLodMorphEnd.x : aLod < 1.5 ? uLodMorphEnd.y : uLodMorphEnd.z;
  if (morphEnd <= morphStart) return grid;
  float morph = clamp((viewDistance - morphStart) / (morphEnd - morphStart), 0.0, 1.0);
  vec2 index = floor(grid.xz * segments + 0.5);
  grid.xz -= mod(index, 2.0) / segments * morph;
  return grid;
}

void main() {
  vec2 xz = (modelMatrix * vec4(decalMorphedGrid(position), 1.0)).xz;
  xz = miniBevelPoint(xz, uHalf, uMiniTerrainBevel, uMiniBevelRounded);
  vXZ = xz;
  vec4 wp = vec4(xz.x, miniBakedHeight(xz) + 0.25, xz.y, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
);
const DECAL_FRAGMENT = (
  /* glsl */
  `
precision highp float;
uniform sampler2D uMiniLightTex;
uniform float uHalf;
uniform float uShadowStrength;
uniform float uAOStrength;
uniform vec3 uShadowTint;
varying vec2 vXZ;
void main() {
  vec2 uv = vXZ / (uHalf * 2.0) + 0.5;
  vec2 light = texture2D(uMiniLightTex, uv).rg;
  float shade = (1.0 - light.r) * uShadowStrength;
  // shadowed areas keep the cool sky fill instead of turning grey
  vec3 factor = mix(vec3(1.0), uShadowTint, shade);
  factor *= mix(1.0, light.g, uAOStrength);
  gl_FragColor = vec4(factor, 1.0);
}
`
);
const COPY_FRAGMENT = (
  /* glsl */
  `
precision highp float;
uniform sampler2D uSource;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uSource, vUv);
}
`
);
class MiniLightMap {
  constructor(sharedUniforms, { size = 512 } = {}) {
    this.shared = sharedUniforms;
    this.size = size;
    this.target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false
    });
    this.target.texture.minFilter = THREE.LinearFilter;
    this.target.texture.magFilter = THREE.LinearFilter;
    this.target.texture.generateMipmaps = false;
    this.target.texture.name = "MiniLightMap";
    this.grid = null;
    const heightUniforms = {
      uMiniHeightGrid: { value: null },
      uMiniGridSegments: { value: 256 },
      uHalf: { value: 512 },
      uMiniTerrainBevel: sharedUniforms.uMiniTerrainBevel ?? { value: 0 },
      uMiniHexagon: sharedUniforms.uMiniHexagon ?? { value: 0 },
      uMiniBevelRounded: sharedUniforms.uMiniBevelRounded ?? { value: 0 },
      uHeightScale: sharedUniforms.uHeightScale
    };
    this._heightUniforms = heightUniforms;
    this.bakeMaterial = new THREE.ShaderMaterial({
      name: "MiniLightMapBake",
      uniforms: {
        ...heightUniforms,
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
        uSoftness: { value: 3 }
      },
      vertexShader: BAKE_VERTEX,
      fragmentShader: BAKE_FRAGMENT,
      depthTest: false,
      depthWrite: false
    });
    this.bakeScene = new THREE.Scene();
    this.bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bakeMaterial);
    quad.frustumCulled = false;
    this.bakeScene.add(quad);
    this._quad = quad;
    this.decalMaterial = new THREE.ShaderMaterial({
      name: "MiniLightDecal",
      uniforms: {
        ...heightUniforms,
        uLodGridSegments: sharedUniforms.uLodGridSegments ?? { value: new THREE.Vector4(64, 32, 16, 8) },
        uLodMorphStart: sharedUniforms.uLodMorphStart ?? { value: new THREE.Vector3(1e9, 1e9, 1e9) },
        uLodMorphEnd: sharedUniforms.uLodMorphEnd ?? { value: new THREE.Vector3(1e9, 1e9, 1e9) },
        uMiniLightTex: { value: this.target.texture },
        uShadowStrength: { value: 0.62 },
        uAOStrength: { value: 0.85 },
        uShadowTint: { value: new THREE.Vector3(0.6, 0.66, 0.8) }
      },
      vertexShader: DECAL_VERTEX,
      fragmentShader: DECAL_FRAGMENT,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    this.decal = new THREE.Group();
    this.decal.name = "mini-light-decal";
    this.decalProbe = new THREE.Mesh(buildChunkGeometry(2, 0, { morph: true }), this.decalMaterial);
    this.decalProbe.frustumCulled = false;
    this._segments = 256;
    this._key = "";
    this.ready = false;
    this.field = null;
    this._readTarget = null;
    this._readPending = false;
    this._readQueued = null;
    this._copyMaterial = new THREE.ShaderMaterial({
      name: "MiniLightMapCopy",
      uniforms: { uSource: { value: null } },
      vertexShader: BAKE_VERTEX,
      fragmentShader: COPY_FRAGMENT,
      depthTest: false,
      depthWrite: false
    });
  }
  /**
   * Read the current vertex-height grid back to the CPU. Resolves into
   * `this.field` = { revision, n, half, heights: Float32Array(n * n) } with
   * heights[j * n + i] = world height of the vertex at
   * (x, z) = (-half + i * step, -half + j * step), step = 2 * half / (n - 1).
   * One read in flight at a time; a newer request replaces a queued one.
   * `onReady(field)` runs when the data lands.
   */
  requestHeightField(renderer, revision, heightScale, onReady) {
    if (!renderer || !this.grid || !renderer.readRenderTargetPixelsAsync) return;
    const request = { revision, heightScale, half: this._heightUniforms.uHalf.value, onReady };
    if (this._readPending) {
      this._readQueued = request;
      return;
    }
    const n = this.grid.width;
    this._ensureReadTarget(n);
    const target = this._readTarget;
    const previous = renderer.getRenderTarget();
    try {
      this._copyMaterial.uniforms.uSource.value = this.grid.texture;
      this._quad.material = this._copyMaterial;
      renderer.setRenderTarget(target);
      renderer.render(this.bakeScene, this.bakeCamera);
    } finally {
      this._quad.material = this.bakeMaterial;
      renderer.setRenderTarget(previous);
    }
    this._readPending = true;
    const rgba = new Float32Array(n * n * 4);
    renderer.readRenderTargetPixelsAsync(target, 0, 0, n, n, rgba).then(() => {
      if (this._readTarget !== target) return;
      const heights = new Float32Array(n * n);
      for (let i = 0; i < heights.length; i++) heights[i] = rgba[i * 4 + 3] * request.heightScale;
      this.field = { revision: request.revision, n, half: request.half, heights };
      request.onReady?.(this.field);
    }).catch(() => {
    }).finally(() => {
      this._readPending = false;
      const next = this._readQueued;
      this._readQueued = null;
      if (next && this._readTarget === target) {
        this.requestHeightField(renderer, next.revision, next.heightScale, next.onReady);
      }
    });
  }
  _ensureReadTarget(n) {
    if (!this._readTarget || this._readTarget.width !== n) {
      this._readTarget?.dispose();
      this._readTarget = new THREE.WebGLRenderTarget(n, n, {
        type: THREE.FloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false
      });
      this._readTarget.texture.name = "MiniHeightFieldReadback";
    }
  }
  preparationPasses() {
    const grid = this.ensureGrid();
    this._ensureReadTarget(grid.width);
    return [
      {
        material: this.bakeMaterial,
        source: this._quad,
        camera: this.bakeCamera,
        targetScene: this.bakeScene,
        renderTarget: this.target
      },
      {
        material: this._copyMaterial,
        source: this._quad,
        camera: this.bakeCamera,
        targetScene: this.bakeScene,
        renderTarget: this._readTarget
      }
    ];
  }
  get texture() {
    return this.ready ? this.target.texture : null;
  }
  setLayout({ half, segments }) {
    this._heightUniforms.uHalf.value = half;
    this.bakeMaterial.uniforms.uSoftness.value = Math.max(1.5, half * 6e-3);
    if (segments && segments !== this._segments) {
      this._segments = segments;
      this.invalidate();
    }
  }
  /**
   * Mirror the terrain board's chunks: each decal mesh borrows its chunk's
   * current (shared) LOD geometry, transform and culled visibility. The
   * geometries belong to the board and are never disposed here.
   */
  syncChunks(chunks = []) {
    const meshes = this.decal.children;
    while (meshes.length < chunks.length) {
      const mesh = new THREE.Mesh(this.decalProbe.geometry, this.decalMaterial);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.decal.add(mesh);
    }
    while (meshes.length > chunks.length) this.decal.remove(meshes[meshes.length - 1]);
    for (let i = 0; i < chunks.length; i++) {
      const source = chunks[i].mesh;
      const mesh = meshes[i];
      mesh.geometry = source.geometry;
      mesh.visible = source.visible;
      if (!mesh.matrix.equals(source.matrix)) {
        mesh.matrix.copy(source.matrix);
        mesh.matrixWorldNeedsUpdate = true;
      }
    }
  }
  /** The vertex-height grid render target ((segments + 1)^2, half float). */
  ensureGrid() {
    const n = this._segments + 1;
    if (!this.grid || this.grid.width !== n) {
      this.grid?.dispose();
      this.grid = new THREE.WebGLRenderTarget(n, n, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false
      });
      this.grid.texture.colorSpace = THREE.NoColorSpace;
      this.grid.texture.name = "MiniVertexHeightGrid";
      this._heightUniforms.uMiniHeightGrid.value = this.grid.texture;
      this.ready = false;
      this._key = "";
    }
    this._heightUniforms.uMiniGridSegments.value = this._segments;
    return this.grid;
  }
  /** Whether the published bake was made for `key`. */
  isCurrent(key) {
    return this.ready && this._key === key;
  }
  /**
   * Re-bake when the key (terrain generation, height program, sun, footprint)
   * changed. `renderHeights(gridTarget)` fills the vertex-height grid and
   * returns false when no height program is available (nothing is changed).
   * Returns true when a bake was rendered this call.
   */
  update(renderer, key, sunDir, renderHeights) {
    if (!renderer || !renderHeights) return false;
    if (key === this._key && this.ready) return false;
    const grid = this.ensureGrid();
    if (!renderHeights(grid)) return false;
    this._key = key;
    this.bakeMaterial.uniforms.uSunDir.value.copy(sunDir);
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    try {
      renderer.autoClear = true;
      renderer.setRenderTarget(this.target);
      renderer.render(this.bakeScene, this.bakeCamera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
    }
    this.ready = true;
    return true;
  }
  invalidate() {
    this._key = "";
  }
  get materials() {
    return [this.bakeMaterial, this.decalMaterial, this._copyMaterial];
  }
  dispose() {
    this.decal.removeFromParent();
    this.decal.clear();
    this.decalProbe.geometry.dispose();
    this._quad.geometry.dispose();
    this.bakeMaterial.dispose();
    this.decalMaterial.dispose();
    this.target.dispose();
    this.grid?.dispose();
    this.grid = null;
    this._readTarget?.dispose();
    this._readTarget = null;
    this.field = null;
    this._copyMaterial.dispose();
  }
}
const FIELD_SCOPES = Object.freeze({
  waterLevel: "water",
  vegetation: "props",
  propScale: "propScale",
  clouds: "clouds",
  quality: "quality"
});
class MiniTerrainController {
  constructor(engine) {
    this.engine = engine;
    this.state = null;
    this.stage = null;
    this.waterCut = null;
    this.waterSurface = null;
    this.lightMap = null;
    this._waterEntry = null;
    this._surfaceEntry = null;
    this._registeredWaterSystem = null;
    this._presentationKey = "";
    this._homeKey = "";
    this._fieldKey = "";
    this._fieldStructure = "";
  }
  get active() {
    return !!this.state && this.engine.worldMode === "studio";
  }
  get layout() {
    return resolveMiniLayout(this.state);
  }
  serialize() {
    return this.state ? structuredClone(this.state) : null;
  }
  /** Install a (possibly null) Mini document. Never touches params. */
  install(state) {
    const next = state ? normalizeMiniTerrainState(state) : null;
    const wasActive = !!this.state;
    this.state = next;
    if (next) this._ensureObjects();
    if (wasActive && !next) this._deactivate();
    this._presentationKey = "";
    this._homeKey = "";
    return this.state;
  }
  /** Create a fresh document for a new project. */
  createState(spec = {}) {
    return createMiniTerrainState({ recipe: spec.recipe, seed: spec.seed, preset: spec.preset });
  }
  /** Params that realise the current document (scope: see miniParamsPatch). */
  paramsPatch(scope = "all") {
    return this.state ? miniParamsPatch(this.state, scope) : {};
  }
  recipe() {
    return this.state ? MINI_RECIPES[this.state.recipe] : null;
  }
  /**
   * Compute the params patch for a document change. Returns
   * { state, params, palette, composition } describing what must be
   * invalidated — relief composition, palette and water/cloud/props params
   * are separate categories so a vegetation change never rebuilds terrain.
   */
  planChange(patch = {}) {
    if (!this.state) return null;
    const prev = this.state;
    if ((patch.bevelSync ?? prev.bevelSync) && (patch.waterBevel !== void 0 || patch.terrainBevel !== void 0)) {
      const bevel = patch.waterBevel ?? patch.terrainBevel;
      patch = { ...patch, waterBevel: bevel, terrainBevel: bevel };
    }
    const next = normalizeMiniTerrainState({ ...prev, ...patch });
    const changed = Object.keys(next).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(prev[key]));
    let params = {};
    let palette = null;
    let composition = false;
    if (changed.includes("recipe") || changed.includes("preset")) {
      const r = MINI_RECIPES[next.recipe];
      next.vegetation = patch.vegetation ?? r.vegetation;
      next.clouds = patch.clouds ?? r.clouds;
      next.cutStyle = patch.cutStyle ?? r.cutStyle;
      params = miniParamsPatch(next, "all");
      palette = miniStylePatch(next.recipe, next.preset);
      composition = true;
    } else {
      if (changed.includes("seed")) {
        const all = miniParamsPatch(next, "all");
        params.seed = all.seed;
        params.propsSeed = all.propsSeed;
        composition = true;
      }
      if (changed.includes("relief")) {
        const all = miniParamsPatch(next, "all");
        const structure = miniParamsPatch(next, "structure");
        params.heightScale = structure.heightScale;
        params.terrainFormationSeaLevel = structure.terrainFormationSeaLevel;
        Object.assign(params, miniParamsPatch(next, "water"));
        params.cloudAltitude = all.cloudAltitude;
        composition = true;
      }
      if (changed.includes("width")) {
        params = { ...params, ...miniParamsPatch(next, "all") };
        composition = true;
      }
      for (const [field, scope] of Object.entries(FIELD_SCOPES)) {
        if (changed.includes(field)) Object.assign(params, miniParamsPatch(next, scope));
      }
    }
    return { state: next, changed, params, palette, composition };
  }
  // ------------------------------------------------------------------ hooks
  /** Composition + cut uniforms (shape 0 / cut 0 when not active). */
  applyUniforms(u) {
    const active = this.active;
    const c = miniCompositionUniformValues(active ? this.state : null);
    if (u.uMiniShape) u.uMiniShape.value = c.shape;
    u.uMiniFrame?.value.set(...c.frame);
    u.uMiniGeometry?.value.set(...c.geometry);
    u.uMiniHeights?.value.set(...c.heights);
    u.uMiniWobble?.value.set(...c.wobble);
    u.uMiniDetail?.value.set(...c.detail);
    if (u.uMiniCut) u.uMiniCut.value = active ? 1 : 0;
    if (u.uMiniTerrainBevel) u.uMiniTerrainBevel.value = active ? this.layout.terrainBevel : 0;
    if (u.uMiniBevelRounded) u.uMiniBevelRounded.value = active && this.layout.rounded ? 1 : 0;
    if (u.uMiniHexagon) u.uMiniHexagon.value = active && this.layout.hexagon ? 1 : 0;
    if (!active) return;
    const style = MINI_CUT_STYLES[this.state.cutStyle] ?? MINI_CUT_STYLES.strata;
    const L = this.layout;
    u.uMiniCutTopsoil?.value.set(...miniCutColor(style.topsoil));
    u.uMiniCutBandA?.value.set(...miniCutColor(style.bandA));
    u.uMiniCutBandB?.value.set(...miniCutColor(style.bandB));
    u.uMiniCutDeep?.value.set(...miniCutColor(style.deep));
    u.uMiniCutSediment?.value.set(...miniCutColor(style.sediment));
    u.uMiniCutParams?.value.set(style.bands, -L.baseDepth, Math.max(4, L.width * 0.012), L.reliefHeight);
  }
  lodSegments() {
    return miniLodSegments(this.state);
  }
  /** Cloud slab placement override (null = the classic board layout). */
  cloudLayout() {
    return this.active ? resolveMiniCloudLayout(this.state) : null;
  }
  /**
   * Plinth replacement: hide the classic box, lay out the studio stage and
   * the water cut, install the camera home. Returns true when Mini owns the
   * base (the caller skips its own plinth build).
   */
  syncPresentation() {
    const eng = this.engine;
    if (!this.active) {
      this._deactivate();
      return false;
    }
    this._ensureObjects();
    const L = this.layout;
    const p = eng.params;
    if (eng.plinth) eng.plinth.visible = false;
    if (eng.diskWall) eng.diskWall.visible = false;
    this._ownsPlinth = true;
    const maxHeight = L.formationSea + L.heightScale * 0.8;
    this.stage.setLayout({
      half: L.half,
      baseY: -L.baseDepth,
      socleHeight: L.socleHeight,
      socleMargin: L.socleMargin,
      maxHeight,
      socle: this.state.socle,
      circle: L.shape === "circle",
      hexagon: L.hexagon
    });
    this.stage.setBackdrop(this.state.backdrop);
    this.stage.setSocleColor(MINI_CUT_STYLES[this.state.cutStyle]?.sediment ?? [0.7, 0.62, 0.5]);
    this.stage.setVisible(eng._plinthWanted !== false);
    this.waterCut.setBounds({
      half: L.half,
      bottom: -L.baseDepth,
      top: p.seaLevel,
      inset: Math.max(0.35, L.width * 5e-4),
      bevel: L.waterBevel,
      rounded: L.rounded,
      hexagon: L.hexagon
    });
    this.lightMap.setLayout({ half: L.half, segments: L.segments });
    this._applyWaterLook();
    this.syncLighting();
    eng.waterSystem?.setStudioOverride(this.waterSurface);
    this._syncHome();
    return true;
  }
  _applyWaterLook() {
    if (!this.state) return;
    const L = this.layout;
    const look = {
      colors: miniWaterColors(this.state.recipe),
      params: this.engine.params,
      half: L.half,
      depthRange: L.reliefHeight * 0.32,
      edges: this.state.waterEdges,
      bevel: L.waterBevel
    };
    applyMiniWaterLook(this.waterSurface, look);
    applyMiniWaterLook(this.waterCut?.material, look);
  }
  syncLighting(state = null) {
    if (!this.active) return;
    const eng = this.engine;
    const skyActive = eng._skyActive?.() ?? false;
    this.stage?.setLighting(state ?? eng._resolveCloudLighting?.(), skyActive);
    const u = this.waterSurface?.uniforms;
    if (u) {
      const sky = eng.proceduralSky?.uniforms;
      u.uMiniEnvSky.value = skyActive && sky ? 1 : 0;
      if (sky) {
        u.uSkyZenith.value.copy(sky.uSkyZenith.value);
        u.uSkyHorizon.value.copy(sky.uSkyHorizon.value);
      }
    }
  }
  /**
   * Per-frame: re-bake the light map when the terrain or sun changed, drive
   * the water animation clock, and keep the cut faces on the water surface.
   */
  beforeRender() {
    if (!this.waterCut) return;
    const eng = this.engine;
    if (this.active && this.lightMap) {
      const sun = eng.uniforms.uSunDir.value;
      const L = this.layout;
      const structure = [this.state.recipe, this.state.seed, this.state.preset ?? "", L.half].join(":");
      const baker = eng.terrainHeightBaker;
      const program = eng._activeHeightProgram?.("studio");
      const programKey = program ? `${Math.round(eng.params.octaves)}:${program.heightSig || program.sig}` : null;
      const programReady = !!baker?.material && baker.programKey === programKey && eng._terrainSourcePendingToken == null;
      let lightValid = false;
      if (programReady) {
        const u = eng.uniforms;
        const key = [
          eng._terrainGen,
          programKey,
          u.uHeightScale.value,
          sun.x.toFixed(3),
          sun.y.toFixed(3),
          sun.z.toFixed(3),
          L.half,
          L.segments,
          L.terrainBevel,
          L.rounded,
          L.hexagon
        ].join(":");
        const renderHeights = (grid) => baker.renderHeightGrid(grid, this._gridTransform(L));
        if (this.lightMap.update(eng.renderer, key, sun, renderHeights)) eng._needsRender = true;
        lightValid = this.lightMap.isCurrent(key);
        if (lightValid) this._lightStructure = structure;
      }
      lightValid = lightValid && this._lightStructure === structure;
      const lightTex = lightValid ? this.lightMap.texture : null;
      if (lightValid && eng._miniReadbackEnabled !== false) {
        const u = eng.uniforms;
        const fieldKey = [eng._terrainGen, programKey, u.uHeightScale.value, L.half, L.segments].join(":");
        if (fieldKey !== this._fieldKey) {
          this._fieldKey = fieldKey;
          this.lightMap.requestHeightField(eng.renderer, eng._terrainGen, u.uHeightScale.value, () => {
            this._fieldStructure = structure;
            eng._needsRender = true;
          });
        }
      }
      const p = eng.params;
      const anim = p.waterAnim ? (eng.uniforms.uTime?.value ?? 0) * (p.waterAnimSpeed ?? 1) * (p.waterWaveSpeed ?? 1) : 0;
      for (const material of [this.waterSurface, this.waterCut.material]) {
        applyMiniWaterLook(material, { lightTex, animTime: anim });
      }
      this.lightMap.decal.visible = !!lightTex && this.stage?.group.visible !== false;
      if (this.lightMap.decal.visible) this.lightMap.syncChunks(eng.board?.chunks);
      const pm = eng.propsManager;
      if (pm) {
        pm.setMiniLightMap(lightTex, L.half, true);
        pm.suspended = !lightValid || !!this.lightMap.field && this._fieldStructure !== structure;
      }
    }
    const visible = this.active && !!eng.water?.visible && eng.params.seaLevel > 0.5;
    this.waterCut.mesh.visible = visible;
    if (visible) {
      const L = this.layout;
      this.waterCut.setBounds({
        half: L.half,
        bottom: -L.baseDepth,
        top: eng.params.seaLevel,
        inset: Math.max(0.35, L.width * 5e-4),
        bevel: L.waterBevel,
        rounded: L.rounded,
        hexagon: L.hexagon
      });
    }
  }
  /**
   * Vertex-height grid read back for prop placement (see
   * MiniLightMap.requestHeightField), or null when there is none for the
   * current diorama yet (the classic analytic sampler is used meanwhile).
   */
  propField() {
    if (!this.active || !this.lightMap?.field) return null;
    const structure = [this.state.recipe, this.state.seed, this.state.preset ?? "", this.layout.half].join(":");
    return this._fieldStructure === structure ? this.lightMap.field : null;
  }
  /**
   * uv transform for TerrainHeightBaker.renderHeightGrid so texel i of the
   * (segments + 1)^2 grid lands exactly on surface vertex i
   * (x = -half + i * width / segments), whatever the shared bake rectangle.
   */
  _gridTransform(L) {
    const u = this.engine.uniforms;
    const o = u.uBakeOrigin.value;
    const span = u.uBakeSpan.value;
    const sx = Math.max(span.x, 1);
    const sz = Math.max(span.y, 1);
    const step = 2 * L.half / L.segments;
    const n = L.segments + 1;
    this._gridUv || (this._gridUv = new THREE.Vector4());
    return this._gridUv.set(
      (-L.half - o.x - 0.5 * step) / sx,
      (-L.half - o.y - 0.5 * step) / sz,
      step * n / sx,
      step * n / sz
    );
  }
  setStageVisible(visible) {
    this.stage?.setVisible(visible && this.active);
    if (this.waterCut && !visible) this.waterCut.mesh.visible = false;
  }
  /** Bounded water volume for the underwater detector (null = unbounded). */
  underwaterVolume() {
    if (!this.active) return null;
    const L = this.layout;
    return { minX: -L.half, maxX: L.half, minZ: -L.half, maxZ: L.half, floorY: -L.baseDepth, bevel: L.waterBevel, rounded: L.rounded, hexagon: L.hexagon };
  }
  /** Walkable rectangle: the footprint, a step inside the cut faces. */
  walkBounds() {
    if (!this.active) return null;
    const L = this.layout;
    const m = Math.max(1.5, L.width * 4e-3);
    const bounds = { minX: -L.half + m, maxX: L.half - m, minZ: -L.half + m, maxZ: L.half - m };
    if (L.shape === "circle") bounds.radius = L.half - m;
    if (L.hexagon) bounds.hexagonHalf = L.half - m * 2 / Math.sqrt(3);
    return bounds;
  }
  framing() {
    const cam = this.engine.camera;
    return resolveMiniFraming(this.state, { fov: cam?.fov ?? 45, aspect: cam?.aspect || 16 / 9 });
  }
  /** Recentre on the composition (blend = ease, else cut). */
  frame({ blend = true } = {}) {
    if (!this.active) return;
    this._syncHome(true);
    this.engine.controls.goToView(this.engine.controls.home, { blend });
    this.engine._needsRender = true;
  }
  saveView(name) {
    if (!this.state) return null;
    const view = normalizeMiniView({ name: name || `View ${(this.state.camera?.views?.length ?? 0) + 1}`, ...this.engine.controls.getView() });
    const views = [...this.state.camera?.views ?? [], view].slice(-8);
    this.state = normalizeMiniTerrainState({ ...this.state, camera: { views } });
    return this.state;
  }
  removeView(index) {
    if (!this.state?.camera?.views) return this.state;
    const views = this.state.camera.views.filter((_, i) => i !== index);
    this.state = normalizeMiniTerrainState({ ...this.state, camera: { views } });
    return this.state;
  }
  goToView(index) {
    const view = this.state?.camera?.views?.[index];
    if (!view) return false;
    this.engine.controls.goToView(view, { blend: true });
    this.engine._needsRender = true;
    return true;
  }
  diagnostics() {
    if (!this.state) return null;
    const L = this.layout;
    return {
      active: this.active,
      recipe: this.state.recipe,
      seed: this.state.seed,
      width: L.width,
      segments: L.segments,
      surfaceTriangles: 2 * L.segments * L.segments,
      wallTriangles: 8 * L.segments,
      lightDecalTriangles: 2 * L.segments * L.segments,
      lightMapReady: !!this.lightMap?.ready,
      props: this.engine.propsManager?.getDiagnostics?.()?.instances ?? null,
      waterCutVisible: !!this.waterCut?.mesh.visible
    };
  }
  /**
   * What the exporter needs to rebuild the diorama outside the app: section
   * depth and strata, water colours (linear) and the socle. Null when off.
   */
  exportSpec() {
    if (!this.active) return null;
    const L = this.layout;
    const style = MINI_CUT_STYLES[this.state.cutStyle] ?? MINI_CUT_STYLES.strata;
    const water = miniWaterColors(this.state.recipe);
    return {
      width: L.width,
      half: L.half,
      baseDepth: L.baseDepth,
      terrainBevel: L.terrainBevel,
      waterBevel: L.waterBevel,
      rounded: L.rounded,
      hexagon: L.hexagon,
      cut: {
        topsoil: miniCutColor(style.topsoil),
        bandA: miniCutColor(style.bandA),
        bandB: miniCutColor(style.bandB),
        deep: miniCutColor(style.deep),
        sediment: miniCutColor(style.sediment),
        bands: style.bands,
        topsoilDepth: Math.max(4, L.width * 0.012),
        reliefHeight: L.reliefHeight
      },
      water: { ...water, depthRange: L.reliefHeight * 0.32 },
      socle: this.state.socle ? { height: L.socleHeight, margin: L.socleMargin, color: miniCutColor(style.sediment), circle: L.shape === "circle", hexagon: L.hexagon } : null
    };
  }
  preparationPasses(renderTarget = null) {
    if (!this.active) return [];
    const eng = this.engine;
    return [
      ...this.lightMap.preparationPasses(),
      ...[
        this.stage.backdrop,
        this.stage.shadow,
        this.stage.socle,
        this.lightMap.decalProbe,
        this.waterCut.mesh,
        eng.water && { geometry: eng.water.geometry, material: this.waterSurface }
      ].filter(Boolean).map((source) => ({
        material: source.material,
        source,
        camera: eng.camera,
        targetScene: eng.scene,
        renderTarget
      }))
    ];
  }
  /** Materials the engine should warm with the Mini scene. */
  compileMaterials() {
    return [
      this.waterSurface,
      this.waterCut?.material,
      ...this.lightMap?.materials ?? [],
      ...this.stage?.materials ?? []
    ].filter(Boolean);
  }
  dispose() {
    this._deactivate();
    this._bindWaterSystem(null);
    this._waterEntry = null;
    this._surfaceEntry = null;
    this.lightMap?.dispose();
    this.waterSurface?.dispose();
    this.stage?.dispose();
    this.waterCut?.dispose();
    this.lightMap = null;
    this.waterSurface = null;
    this.stage = null;
    this.waterCut = null;
  }
  // ---------------------------------------------------------------- internal
  _ensureObjects() {
    const eng = this.engine;
    if (!eng.scene || !eng.uniforms) return;
    if (!this.stage) {
      this.stage = new MiniStudioStage(eng.uniforms);
      eng.scene.add(this.stage.group);
    }
    if (!this.waterCut) {
      this.waterCut = new MiniWaterCut(eng.uniforms);
      eng.scene.add(this.waterCut.mesh);
      this._waterEntry = {
        mesh: this.waterCut.mesh,
        material: this.waterCut.material,
        applySettings: (params) => applyMiniWaterLook(this.waterCut?.material, { params })
      };
    }
    if (!this.waterSurface) {
      this.waterSurface = createMiniWaterSurfaceMaterial(eng.uniforms);
      this._surfaceEntry = {
        material: this.waterSurface,
        applySettings: (params) => applyMiniWaterLook(this.waterSurface, { params })
      };
    }
    if (!this.lightMap) {
      this.lightMap = new MiniLightMap(eng.uniforms);
      this.stage.group.add(this.lightMap.decal);
    }
    this._bindWaterSystem(eng.waterSystem ?? null);
  }
  _bindWaterSystem(system) {
    const previous = this._registeredWaterSystem;
    if (previous === system) return;
    for (const entry of [this._waterEntry, this._surfaceEntry]) {
      if (entry) previous?.removeAuxiliaryWater(entry);
    }
    if (previous?.studioOverride === this.waterSurface) previous.setStudioOverride(null);
    this._registeredWaterSystem = system;
    for (const entry of [this._waterEntry, this._surfaceEntry]) {
      if (entry) system?.addAuxiliaryWater(entry);
    }
  }
  _deactivate() {
    const eng = this.engine;
    if (this.stage) this.stage.setVisible(false);
    if (this.waterCut) this.waterCut.mesh.visible = false;
    eng.propsManager?.setMiniLightMap(null);
    if (eng.propsManager) eng.propsManager.suspended = false;
    this._fieldKey = "";
    if (eng.waterSystem?.studioOverride && eng.waterSystem.studioOverride === this.waterSurface) {
      eng.waterSystem.setStudioOverride(null);
    }
    if (this._ownsPlinth) {
      this._ownsPlinth = false;
      if (eng.plinth) eng.plinth.visible = eng._plinthWanted !== false;
      eng._plinthGeometryKey = null;
    }
    if (eng.controls?.home) {
      eng.controls.setHome(null);
      eng._plinthGeometryKey = null;
    }
    this._homeKey = "";
  }
  _syncHome(force = false) {
    const controls = this.engine.controls;
    if (!controls) return;
    const f = this.framing();
    const key = JSON.stringify([f.theta, f.radius, f.target, f.minRadius, f.maxRadius]);
    if (!force && key === this._homeKey && controls.home) return;
    this._homeKey = key;
    controls.setHome(f);
  }
}
const SOURCE_KEYS = [
  "seed",
  "octaves",
  "noiseScale",
  "noiseStrength",
  "terrainSmoothing",
  "terrainDetail",
  "persistence",
  "lacunarity",
  "ridge",
  "warp",
  "falloff",
  "edgeFalloffMode"
];
function configuration(state) {
  const p = { ...DEFAULT_PARAMS, ...miniParamsPatch(state, "all") }, l = resolveMiniLayout(state);
  return {
    terrainFormationSeaLevel: p.terrainFormationSeaLevel,
    material: terrainMaterial(p),
    layout: { chunkCount: 1, chunkSize: l.width },
    heightScale: l.heightScale,
    seaLevel: l.seaLevel,
    source: {
      kind: "noise",
      seed: p.seed,
      octaves: p.octaves,
      scale: p.noiseScale,
      strength: p.noiseStrength,
      smoothing: p.terrainSmoothing,
      detail: p.terrainDetail,
      persistence: p.persistence,
      lacunarity: p.lacunarity,
      ridge: p.ridge,
      warp: p.warp,
      falloff: p.falloff,
      edgeFalloffMode: p.edgeFalloffMode
    },
    quality: { mergeEnabled: false, morphEnabled: true }
  };
}
class MiniPresentation {
  constructor(terrain, state, { backdrop = false } = {}) {
    this.terrain = terrain;
    this.backdrop = backdrop;
    this.disposed = false;
    const t = terrain;
    this.context = {
      renderer: t._renderer,
      scene: t.object,
      uniforms: t._uniforms,
      worldMode: "studio",
      _miniReadbackEnabled: false,
      params: t._params,
      camera: t._viewCamera,
      get board() {
        return t._runtime?.board;
      },
      _activeHeightProgram: () => t._stackGLSL,
      _terrainGen: t._revision,
      _terrainSourcePendingToken: null
    };
    this.controller = new MiniTerrainController(this.context);
    this.controller.install(state);
    this.cache = new TerrainHeightCache({ terrain, resolution: 256, attach: false });
    this.context.terrainHeightBaker = this.cache.baker;
    this._detach = t.addLayer(this);
    t.mini = this;
    this._apply();
  }
  get state() {
    return this.controller.serialize();
  }
  /**
   * Board chunk grid. The public layout stays one footprint-sized chunk; the
   * board splits it so each chunk picks its own LOD (as in the studio).
   */
  boardLayout() {
    return {
      chunkCount: MINI_CHUNKS_PER_SIDE,
      chunkSize: this.controller.layout.width / MINI_CHUNKS_PER_SIDE,
      lodSegments: this.controller.lodSegments()
    };
  }
  _apply() {
    const t = this.terrain, l = this.controller.layout, p = t._params;
    this.context.params = { ...p, ...[...t._layers].find((layer) => layer.system)?.parameters };
    this.context._terrainGen = t._revision;
    const water = [...t._layers].find((layer) => layer.system);
    this.context.water = water?.context.mesh;
    this.context.waterSystem = water?.system;
    applyTerrainShapeUniforms(t._uniforms, p, l.width);
    applyTerrainShadingUniforms(t._uniforms, p, {
      size: l.width,
      skirtDepth: l.baseDepth,
      wallThickness: 0
    });
    this.controller.applyUniforms(t._uniforms);
    t._runtime.board.syncCells({
      ...this.boardLayout(),
      maxHeight: Math.max(p.heightScale * 1.35 + 2, t._source.maxHeight),
      skirtDepth: l.baseDepth,
      cells: [{ cx: 0, cz: 0 }],
      progressive: false
    });
    while (t._runtime.board._lodRebuildQueue.length) t._runtime.board.updateLOD(t._cameraPosition);
    t._runtime.board.setMergeOptions({ enabled: false });
    this.controller.syncPresentation();
    this.controller.stage.backdrop.visible = this.backdrop;
    t._miniCloudLayout = this.controller.cloudLayout();
    t._miniVolume = this.controller.underwaterVolume();
  }
  async configure(patch = {}, options = {}) {
    const plan = this.controller.planChange(patch);
    const state = plan.state;
    const p = { ...this.terrain._params, ...plan.params };
    const c = this.terrain.configuration;
    const next = {
      heightScale: p.heightScale,
      seaLevel: p.seaLevel,
      terrainFormationSeaLevel: p.terrainFormationSeaLevel,
      layout: { chunkCount: 1, chunkSize: state.width },
      material: terrainMaterial(plan.params),
      ...plan.palette ? { palette: plan.palette.palette, style: terrainStyle(plan.palette) } : {}
    };
    if (SOURCE_KEYS.some((key) => Object.hasOwn(plan.params, key))) {
      next.source = {
        ...c.source,
        seed: p.seed,
        octaves: p.octaves,
        scale: p.noiseScale,
        strength: p.noiseStrength,
        smoothing: p.terrainSmoothing,
        detail: p.terrainDetail,
        persistence: p.persistence,
        lacunarity: p.lacunarity,
        ridge: p.ridge,
        warp: p.warp,
        falloff: p.falloff,
        edgeFalloffMode: p.edgeFalloffMode
      };
    }
    this._nextState = state;
    try {
      await this.terrain.configure(next, options);
      for (const layer of this.terrain._layers) {
        if (!layer.system && !layer.layer) continue;
        const parameters = Object.fromEntries(Object.entries(plan.params).filter(([key]) => Object.hasOwn(layer.parameters, key) || layer.system && key === "seaLevel"));
        if (Object.keys(parameters).length) await layer.configure({
          parameters,
          ...layer.system && plan.params.waterMode ? { mode: plan.params.waterMode } : {}
        }, options);
      }
    } finally {
      if (this._nextState === state) this._nextState = null;
    }
  }
  async prepare(camera, options = {}) {
    this.context.camera = camera;
    this._apply();
    await this.cache.prepare(camera, options);
    for (const material of this.controller.compileMaterials())
      await compileMaterial(this.terrain._renderer, material, camera);
    this.beforeRender();
  }
  async onTerrainChanged(options = {}) {
    if (this._nextState) {
      this.controller.install(this._nextState);
      this._nextState = null;
    }
    this._apply();
    await this.cache.prepare(this.terrain._viewCamera ?? new THREE.PerspectiveCamera(), options);
  }
  update(_dt, { camera }) {
    this.context.camera = camera;
    this.context._terrainGen = this.terrain._revision;
  }
  beforeRender() {
    this._applyWater();
    withRendererState(this.terrain._renderer, () => this.controller.beforeRender());
  }
  _applyWater() {
    const water = [...this.terrain._layers].find((layer) => layer.system);
    if (water?.system !== this.context.waterSystem) {
      this.context.params = { ...this.terrain._params, ...water?.parameters };
      this.context.water = water?.context.mesh;
      this.context.waterSystem = water?.system;
      this.controller.syncPresentation();
      this.controller.stage.backdrop.visible = this.backdrop;
    }
  }
  framing() {
    return this.controller.framing();
  }
  serialize() {
    return { type: "mini", state: this.state, backdrop: this.backdrop };
  }
  getDiagnostics() {
    return this.controller.diagnostics();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._detach();
    this.controller.dispose();
    this.cache.dispose();
    delete this.terrain.mini;
  }
}
async function createMiniTerrain({ mini = {}, backdrop = false, ...options } = {}) {
  const state = normalizeMiniTerrainState({ ...createMiniTerrainState(mini), ...mini });
  const defaults = configuration(state);
  const look = miniStylePatch(state.recipe, state.preset);
  const custom = options.configuration ?? {};
  const terrain = await createTerrain({
    ...options,
    configuration: {
      ...defaults,
      ...custom,
      source: { ...defaults.source, ...custom.source },
      material: { ...defaults.material, ...custom.material },
      style: { ...terrainStyle(look), ...custom.style },
      palette: { ...look.palette, ...custom.palette },
      quality: { ...defaults.quality, ...custom.quality },
      layout: { chunkCount: 1, chunkSize: state.width }
    }
  });
  try {
    new MiniPresentation(terrain, state, { backdrop });
    return terrain;
  } catch (error) {
    terrain.dispose();
    throw error;
  }
}
export {
  MiniPresentation as M,
  createMiniTerrainState as a,
  resolveMiniLayout as b,
  createMiniTerrain as c,
  miniParamsPatch as m,
  normalizeMiniTerrainState as n,
  resolveMiniFraming as r
};
//# sourceMappingURL=MiniTerrain-CcPEKaD9.js.map
