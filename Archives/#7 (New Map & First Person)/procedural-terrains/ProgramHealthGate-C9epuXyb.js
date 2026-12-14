const CLOUD_DEFAULT_PARAMS = {
  cloudsEnabled: false,
  // Chunked cloud shell is experimental (off by default): splitting a volumetric
  // raymarch across cube-face sector meshes leaves visible seam lines at the
  // sector/face boundaries. The default is the seamless single-shell mesh with
  // in-shader empty-space skipping (same perf intent, no seams).
  cloudChunksEnabled: false,
  // shape / coverage
  cloudCoverage: 0.5,
  // 0..1 — fraction of sky covered (higher = more)
  cloudDensity: 1,
  // overall opacity / optical thickness multiplier
  cloudSoftness: 0.16,
  // edge softness of the coverage threshold
  // Shared noise character for both renderers; changes without recompilation.
  cloudNoiseVariant: "soft",
  cloudNoiseSeed: 0,
  // independent cloud pattern variation (both renderers)
  // shell geometry (world units, relative to the planet radius)
  cloudAltitude: 240,
  // height of the inner shell above the surface
  cloudThickness: 620,
  // radial thickness of the cloud shell
  // procedural noise layers (relative frequencies — scaled by radius in JS)
  cloudScale: 2.2,
  // large-scale cloud shapes
  cloudDetailScale: 7,
  // mid-scale billows
  cloudDetailStrength: 0.35,
  cloudErosionScale: 15,
  // worley erosion that carves wispy edges
  cloudErosionStrength: 0.3,
  // animation
  cloudWindDir: 45,
  // wind heading in degrees (XZ plane)
  cloudWindSpeed: 1,
  // domain drift speed
  cloudRotationSpeed: 0.35,
  // slow planet-axis rotation of the cloud field
  cloudEvolveSpeed: 1,
  // how fast clouds form / morph / dissipate in place
  // lighting
  cloudLightAbsorption: 3,
  // sun light extinction through the cloud
  cloudShadowStrength: 0.6,
  // how dark self-shadowed regions get
  cloudScatteringStrength: 1,
  cloudAtmosphereInfluence: 1,
  cloudSunResponse: 1,
  cloudAmbientResponse: 1,
  cloudSilverLining: 0.25,
  cloudShadowsEnabled: false,
  cloudShadowOpacity: 0.45,
  cloudColor: [1, 1, 1],
  cloudShadowColor: [0.42, 0.47, 0.6],
  // Rendering mode: 'legacy' = the procedural slab/shell renderer above,
  // 'realistic' = the Procedural Planets renderer (sky/realistic/),
  // 'realisticV2' = weather-map cumulus from baked, mip-mapped noise (sky/v2/;
  // flat worlds — the planet shell renders it with the realistic renderer).
  // Shape, shell, motion and colour keys above are shared; the keys below
  // drive both realistic renderers (defaults = Procedural Planets).
  cloudRenderMode: "legacy",
  cloudSystemScale: 3.2,
  // weather / formation frequency (higher = smaller clouds)
  cloudErosion: 0.7,
  // wispy bottoms / billowy tops
  cloudBillowSize: 1,
  // size of the billows
  cloudTowering: 0.55,
  // low flat decks .. tall towering cumulonimbus
  cloudShear: 0.25,
  // upper winds carry the tops downstream
  cloudForwardScatter: 1,
  // silver lining toward the sun
  cloudSkyTint: [0.78, 0.84, 0.95],
  // ambient (sky-lit) tint
  cloudExposure: 1
};
function cloudFormationDepth(thickness, worldScale = 1) {
  const natural = CLOUD_DEFAULT_PARAMS.cloudThickness * Math.max(worldScale, 1e-6);
  return Math.max(1, Math.min(thickness, natural));
}
const CLOUD_NOISE_TYPES = ["soft", "billowy", "wispy"];
function resolveCloudNoiseType(params) {
  return Math.max(0, CLOUD_NOISE_TYPES.indexOf(params?.cloudNoiseVariant));
}
function cloudNoiseOffset(seed = 0) {
  let s = Number(seed) >>> 0;
  if (!s) return [0, 0, 0];
  return [0, 1, 2].map(() => {
    s = Math.imul(s, 1664525) + 1013904223 >>> 0;
    return (s / 4294967296 - 0.5) * 64;
  });
}
const CLOUD_FALLBACK_MODES = {
  none: { label: "Full", maxSteps: Infinity, allowSelfShadow: true, disabled: false },
  lite: { label: "Lite", maxSteps: 16, allowSelfShadow: false, disabled: false },
  off: { label: "Off", maxSteps: 0, allowSelfShadow: false, disabled: true }
};
function resolveCloudQuality(config) {
  const fallback = config.cloudFallback || "none";
  const fb = CLOUD_FALLBACK_MODES[fallback] || CLOUD_FALLBACK_MODES.none;
  if (fb.disabled) {
    return {
      steps: 0,
      lightSteps: 0,
      octaves: 0,
      detailOctaves: 0,
      useErosion: false,
      selfShadow: false,
      lightMode: 0,
      stepLOD: false,
      disabled: true
    };
  }
  let steps = config.cloudSteps ?? 12;
  let lightSteps = config.cloudLightSteps ?? 6;
  const octaves = config.cloudOctaves ?? 5;
  const detailOctaves = config.cloudDetailOctaves ?? 4;
  const useErosion = config.cloudUseErosion !== false;
  steps = Math.max(8, Math.min(steps, fb.maxSteps));
  lightSteps = Math.max(1, Math.min(lightSteps, fb.allowSelfShadow ? lightSteps : 1));
  const selfShadow = config.cloudSelfShadow !== false && fb.allowSelfShadow;
  const lightMode = config.cloudLightMode ? 1 : 0;
  const stepLOD = !!config.cloudStepLOD;
  return {
    steps,
    lightSteps,
    octaves,
    detailOctaves,
    useErosion,
    selfShadow,
    lightMode,
    stepLOD,
    disabled: false
  };
}
const SKYBOX_DEFAULT_PARAMS = {
  // Master toggle: when on, the procedural sky dome surrounds the scene and
  // time-of-day drives the sky colours / sun / fog. When off, the scene falls
  // back to the flat studio backdrop + the manual Lighting sun angles.
  skyboxEnabled: true,
  // Overall brightness scale applied to the whole sky dome (sky + sun + glow).
  skyboxBrightness: 1,
  // Strength of the warm/cool haze band blended in around the horizon.
  skyboxHaze: 0.55,
  // Render the night-time star field when the sun is below the horizon.
  skyboxStars: true,
  // Optional animated time-of-day cycle. Speed 1.0 completes one loop in
  // roughly two minutes.
  skyboxDayNightCycle: false,
  skyboxCycleSpeed: 1
};
const WATER_MODES = [
  { value: "off", label: "Off" },
  { value: "legacy", label: "Legacy / Low" },
  { value: "realistic", label: "Realistic / Medium" },
  { value: "volumetric", label: "Volumetric / High" },
  { value: "cinematic", label: "Cinematic / Ultra" },
  { value: "stylized", label: "Stylized / Diorama" }
];
function isRealisticWaterMode(mode) {
  return mode === "realistic" || mode === "volumetric" || mode === "cinematic";
}
function isWaterActive(mode, seaLevel, hideAtZero = true) {
  return mode !== "off" && (hideAtZero === false || seaLevel > 0.5);
}
function resolveUnderwaterMode(params, effectiveWaterMode, perfEnabled = true) {
  if (perfEnabled === false) return "off";
  if (params.waterUnderwaterEnabled === false) return "off";
  if (!isWaterActive(effectiveWaterMode, params.seaLevel ?? 100, params.waterHideAtZero)) return "off";
  const requested = params.waterUnderwaterMode ?? "auto";
  if (requested === "off") return "off";
  const realistic = isRealisticWaterMode(effectiveWaterMode);
  if (requested === "lite") return "lite";
  if (requested === "high") return realistic ? "high" : "lite";
  return realistic ? "high" : "lite";
}
const WATER_DEFAULT_PARAMS = {
  waterEnabled: true,
  waterHideAtZero: true,
  waterMode: "legacy",
  waterQualityPreset: "legacy",
  waterAutoDowngradeInfinite: true,
  waterLegacyOnLowFps: true,
  // material — Realistic V2 interprets the legacy-compatible waterOpacity key
  // as optical density; Legacy mode retains its original transparency meaning.
  waterOpacity: 0.72,
  waterRoughness: 0.35,
  waterFresnelStrength: 1,
  // Serialized name retained for compatibility. Realistic uses it for
  // transmission clarity; Volumetric/Cinematic also use it for distortion.
  waterRefractionStrength: 0.45,
  waterSpecularStrength: 1,
  // Realistic modes: clouds mirrored on the water (0 = off). Uses the
  // top-down cloud map, so it works with every cloud renderer.
  waterCloudReflection: 1,
  waterBiomeColorEnabled: true,
  waterBiomeColorStrength: 0.55,
  // Realistic modes: 0 = palette colours only, 1 = physically plausible clear
  // water (turquoise shallows, ocean-blue depths) with per-biome variants.
  waterNaturalColor: 0.7,
  // Mini Terrain diorama / Stylized water. Defaults reproduce the original
  // stylized look; 'realistic' swaps in the classic worlds' waves and optics.
  waterDioramaShader: "stylized",
  // auto = sky + terrain with Realistic, sky only with Stylized
  waterDioramaReflections: "auto",
  waterDioramaReflectionStrength: 1,
  waterDioramaReflectionBlur: 0,
  waterDioramaReflectionDistortion: 1,
  // transparency: 0.5 keeps the authored absorption; tint only in Realistic
  waterDioramaTransparency: 0.5,
  waterDioramaTint: 1,
  waterDioramaShoreClarity: 0,
  // lighting — shared by Legacy, Realistic, Volumetric, Cinematic, and Planet.
  // Atmosphere Influence = 0 restores each shader's previous independent light.
  waterAtmosphereInfluence: 1,
  waterSunResponse: 1,
  waterAmbientResponse: 1,
  waterFoamLighting: 0.65,
  // depth
  waterDepthColorStrength: 1,
  waterDepthOpacityStrength: 1,
  waterMaxVisibleDepth: 120,
  waterDepthFalloff: 1,
  waterShallowDistance: 8,
  waterDeepDistance: 55,
  waterAbsorptionStrength: 1,
  // waves
  waterWaveSpeed: 1,
  waterWaveScale: 1,
  waterWaveStrength: 1,
  waterSmallWaveStrength: 0.65,
  waterLargeWaveStrength: 1,
  waterNormalIntensity: 1,
  waterWaveDirection: 0,
  waterAnimSpeed: 1,
  // foam
  waterFoamEnabled: true,
  waterFoamStrength: 0.75,
  waterFoamWidth: 3.2,
  waterFoamSoftness: 0.6,
  waterFoamAnimSpeed: 1,
  waterSlopeFoam: 0.25,
  waterCliffFoam: 0.3,
  // underwater (post-effect tuning — actual master toggle lives in perf.underwaterEffect)
  waterUnderwaterEnabled: true,
  // Off / Lite (legacy water, cheap) / High (realistic water, cinematic) / Auto.
  // Auto picks High with the realistic renderer, Lite with legacy water.
  waterUnderwaterMode: "auto",
  waterUnderwaterFogDensity: 1,
  waterUnderwaterVisibility: 1,
  waterUnderwaterDistortion: 0.5,
  waterUnderwaterCaustics: 0.4,
  waterUnderwaterCausticsEnabled: true,
  waterUnderwaterCausticScale: 1,
  waterUnderwaterCausticSpeed: 1,
  // Keep projected caustics away from terrain that nearly intersects the
  // surface. They fade from zero at 1 unit to full strength at 2 units.
  waterUnderwaterCausticMinDepth: 1,
  waterUnderwaterCausticMinDepthFalloff: 1,
  waterUnderwaterParticles: false,
  waterUnderwaterLightShafts: false,
  waterSurfaceTransition: 0.8,
  // performance (quality knobs — heavy ones also in perf)
  // 0–1 controls analytical sky detail. Cinematic values above 1 enable the
  // planar scene-reflection pass and scale its resolution up to 1.5.
  waterReflectionQuality: 1,
  waterRefractionQuality: 0.6,
  // distortion detail + silhouette rejection
  waterFoamQuality: 1,
  waterCausticsQuality: 0.5,
  // Serialized name retained for compatibility; procedural V2 has no normal
  // texture, so this controls micro-wave detail instead.
  waterNormalResolution: 1,
  // 1× means half-resolution refraction; 2× reaches full resolution and raises
  // the Cinematic planar-reflection target toward its quality-defined maximum.
  waterRenderScale: 1,
  // Planar reflection cadence: update every 1, 2, or 4 rendered frames.
  waterUpdateFrequency: 1,
  waterDisableExpensiveBelowFps: 42,
  // debug
  waterDebugView: "off",
  waterShowMeshBounds: false,
  waterShowPerfCost: false
  // export defaults (UI state — not serialized in params by default)
};
function migrateWaterParams(params) {
  if (!params || typeof params !== "object") return params;
  if ("waterMode" in params) return params;
  const next = { ...params };
  if (next.waterEnabled === false || next.waterHideAtZero !== false && (next.seaLevel ?? 100) <= 0.5) {
    next.waterMode = "off";
    next.waterEnabled = false;
  } else {
    next.waterMode = "legacy";
    next.waterEnabled = true;
  }
  return next;
}
function resolveEffectiveWaterMode(params, worldMode) {
  let mode = params.waterMode ?? "legacy";
  if (!params.waterEnabled) mode = "off";
  if (params.waterHideAtZero !== false && params.seaLevel <= 0.5) mode = "off";
  if (worldMode === "infinite" && params.waterAutoDowngradeInfinite) {
    if (mode === "cinematic") mode = "realistic";
    else if (mode === "volumetric") mode = "realistic";
  }
  if (worldMode === "planet" && mode === "stylized") {
    mode = "legacy";
  }
  if (worldMode === "planet" && isRealisticWaterMode(mode)) {
    mode = "legacy";
  }
  return mode;
}
const EROSION_DEFAULT_PARAMS = {
  erosionEnabled: false,
  // apply the baked offset to the terrain
  erosionPreset: "natural",
  erosionQuality: "balanced",
  erosionBackend: "auto",
  // 'auto' → WebGPU compute when available; 'cpu' forces the worker
  erosionSeed: 1,
  erosionStrength: 1,
  // master blend of the eroded result (0..1)
  erosionDroplets: 6e4,
  // hydraulic droplet count
  erosionLifetime: 30,
  // max steps per droplet
  erosionRadius: 3,
  // erosion brush radius (cells)
  erosionDeposition: 0.3,
  // deposition rate
  erosionErosionRate: 0.3,
  // erosion rate
  erosionEvaporation: 0.02,
  // water lost per step
  erosionGravity: 4,
  erosionInertia: 0.05,
  erosionSedimentCapacity: 4,
  erosionThermalStrength: 0.4,
  // loose-material slide strength
  erosionThermalIterations: 30,
  erosionTalus: 0.6,
  // talus angle factor (relative to cell size)
  erosionSmoothing: 0.1
  // final low-pass blend
};
const EROSION_PRESETS = {
  canyon: {
    params: {
      erosionStrength: 1,
      erosionDroplets: 11e4,
      erosionRadius: 2,
      erosionDeposition: 0.12,
      erosionErosionRate: 0.5,
      erosionEvaporation: 0.012,
      erosionSedimentCapacity: 6,
      erosionThermalStrength: 0.3,
      erosionThermalIterations: 25,
      erosionTalus: 0.9,
      erosionSmoothing: 0.05
    }
  }
};
const VISUAL_DEFAULT_PARAMS = {
  visualsPostEnabled: true,
  visualsExposure: 1,
  visualsContrast: 1.08,
  visualsSaturation: 1.04,
  visualsVignette: 0.18,
  visualsBloomStrength: 0.18,
  visualsBloomThreshold: 0.72,
  visualsSunRaysStrength: 0.22,
  visualsPixelatedEnabled: false,
  visualsPixelResolution: 240,
  visualsDitheringEnabled: false,
  visualsDitheringStrength: 0.65,
  visualsDitheringLevels: 8,
  visualsDitheringScale: 2,
  visualsCrtEnabled: false,
  visualsCrtStrength: 0.5,
  visualsCrtLensBend: 0.35,
  visualsCrtLineWidth: 2,
  visualsChromaticAberrationEnabled: false,
  visualsChromaticAberrationStrength: 1.5,
  visualsSkyIntensity: 1.08,
  visualsSunGlow: 1,
  visualsHorizonGlow: 0.35,
  visualsAtmosphereTint: [1, 0.98, 0.92],
  visualsTerrainColorVariation: 0.36,
  visualsTerrainHeightDetail: 0.42,
  visualsWetShoreStrength: 0.55,
  visualsRockDetail: 0.45,
  visualsSoilDetail: 0.35,
  visualsSandDetail: 0.38,
  visualsFoamBreakup: 0.45,
  visualsWetSandRange: 18,
  visualsShallowWaterSoftness: 0.38
};
const PROP_ASSET_PRESETS = Object.freeze([
  { id: "meadow-grass", name: "Meadow Grass", type: "grass", color: "#79a95b", scale: 1, width: 1.08, height: 0.9 },
  { id: "wild-grass", name: "Wild Grass", type: "grass", color: "#91a85b", scale: 1, width: 0.9, height: 1.28 },
  { id: "dry-grass", name: "Dry Grass", type: "grass", color: "#b09a58", scale: 1, width: 0.98, height: 1.05 },
  { id: "wildflowers", name: "Wildflowers", type: "flower", color: "#e8899e", scale: 1, width: 1, height: 1 },
  { id: "lavender", name: "Lavender", type: "flower", color: "#a58ada", scale: 1, width: 0.82, height: 1.2 },
  { id: "golden-flowers", name: "Golden Flowers", type: "flower", color: "#e6bd59", scale: 1, width: 1.05, height: 0.9 },
  { id: "granite-rock", name: "Granite Rock", type: "rock", color: "#77756f", scale: 1, width: 1, height: 1 },
  { id: "sandstone-rock", name: "Sandstone Rock", type: "rock", color: "#a96f49", scale: 1, width: 1.18, height: 0.82 },
  { id: "basalt-rock", name: "Basalt Rock", type: "rock", color: "#4f5558", scale: 1, width: 0.82, height: 1.22 },
  { id: "oak-tree", name: "Oak Tree", type: "broadleaf", color: "#5f8d4e", scale: 1, width: 1.12, height: 0.94 },
  { id: "birch-tree", name: "Birch Tree", type: "broadleaf", color: "#83a95d", scale: 1, width: 0.8, height: 1.16 },
  { id: "autumn-tree", name: "Autumn Tree", type: "broadleaf", color: "#b46c3d", scale: 1, width: 1.04, height: 1 },
  { id: "pine-tree", name: "Pine Tree", type: "conifer", color: "#446f51", scale: 1, width: 0.88, height: 1.12 },
  { id: "spruce-tree", name: "Spruce Tree", type: "conifer", color: "#385f4c", scale: 1, width: 1.04, height: 0.98 },
  { id: "snow-conifer", name: "Snow Conifer", type: "conifer", color: "#73918a", scale: 1, width: 0.96, height: 1.08 }
]);
const DEFAULT_PRESET_IDS = ["meadow-grass", "wildflowers", "granite-rock", "oak-tree", "pine-tree"];
function getPropAssetPreset(id) {
  return PROP_ASSET_PRESETS.find((preset) => preset.id === id) || PROP_ASSET_PRESETS[0];
}
function createPropAsset(presetId, id = null) {
  const preset = getPropAssetPreset(presetId);
  return {
    id: id || `${preset.type}-${Date.now().toString(36)}`,
    preset: preset.id,
    name: preset.name,
    type: preset.type,
    enabled: true,
    density: 1,
    scale: preset.scale,
    width: preset.width,
    height: preset.height,
    color: preset.color
  };
}
function createDefaultPropAssets() {
  return DEFAULT_PRESET_IDS.map((id) => ({ ...createPropAsset(id, id), width: 1, height: 1 }));
}
const DEFAULT_PARAMS = {
  seed: 1337,
  preset: "highlands",
  // height
  heightScale: 560,
  // world units (displayed as m)
  seaLevel: 100,
  // Frozen terrain-generation baseline used by the legacy wetland recipe.
  // The live Sea Level control moves water only; presets/new projects reset
  // this value explicitly and project saves persist it for stable reloads.
  terrainFormationSeaLevel: 100,
  // noise stack
  noiseScale: 45,
  // feature scale (bigger = more features across board)
  noiseStrength: 1,
  terrainSmoothing: 0,
  // 0 = crisp terrain, 1 = rounded low-pass hills
  octaves: 7,
  terrainDetail: 1,
  // 1 = every octave + sharp ridge creases, lower = smoother relief
  persistence: 0.5,
  lacunarity: 2.05,
  ridge: 0.65,
  // ridged mountain intensity
  warp: 0.9,
  // domain warp strength
  falloff: 0.2,
  // edge falloff width
  edgeFalloffMode: "island",
  // island | mountains rim profile
  // biome
  moistScale: 1,
  moistBias: 0,
  biomeScale: 1,
  // climate region frequency (higher = smaller regions)
  tempBias: 0,
  // global temperature shift (-1 polar .. +1 hot)
  biomeDebug: false,
  // visualize biome regions as flat colors
  snowLine: 0.7,
  // render
  normalStrength: 1.25,
  aoStrength: 0.75,
  aoRidge: 0,
  // convex ridge-crest brightening (0 = classic AO)
  chunkGrid: false,
  // material slope gates (defaults = the previously hard-coded thresholds)
  rockSlopeLo: 0.42,
  // slope where rock starts bleeding in
  rockSlopeHi: 0.72,
  // slope of full rock exposure
  snowSlopeMin: 0.3,
  // slope below which snow holds fully
  snowSlopeMax: 0.62,
  // slope above which snow sheds entirely
  // surface textures (procedural shader or uploaded custom maps)
  surfaceTextureSource: "procedural",
  // procedural | customTextures
  surfaceTextureMode: false,
  // legacy mirror: false = procedural, true = texture atlas source
  surfaceTextureAmount: 1,
  // master blend of textures over colour
  surfaceTextureTint: 0,
  // 0 = raw texture colour, 1 = recolour by palette
  surfaceTextureScale: 1,
  // custom texture tiling multiplier
  surfaceTextureBreakup: 0.5,
  // stochastic transforms / variant mixing that break visible tiling
  surfaceTextureBlend: 0.35,
  // blend neighboring terrain materials at transitions
  surfaceTextureTransition: 0.5,
  // width of terrain-driven material boundaries
  surfaceTextureRawColor: true,
  // keep uploaded albedo free of terrain palette recoloring
  surfaceTexturePaletteInfluence: 0.6,
  // optional palette recoloring when raw color is disabled
  surfaceTextureNormal: 1,
  // texture normal-relief strength
  surfaceTextureRough: 1,
  // sampled-roughness sheen amount
  surfaceTextureAO: 1,
  // sampled-AO crevice darkening
  surfaceTextureTriplanar: true,
  // triplanar projection (off = planar world-XZ)
  // Procedural V2 surface (surfaceTextureSource: 'proceduralV2')
  surfaceV2Scale: 1,
  // feature size multiplier
  surfaceV2Relief: 1,
  // surface relief (ledges, grain, ripples)
  surfaceV2Strata: 1,
  // rock bedding contrast
  surfaceV2Sandstone: 0,
  // 0 = biome rock, 1 = sandstone strata hues on all rock
  surfaceV2Variation: 1,
  // per-material tone / hue variation
  surfaceV2Breakup: 1,
  // bare earth breaking up the plant cover
  surfaceV2Shore: 1,
  // mineral ring + wet edge at the waterline
  // world (rebuild required)
  chunkCount: 16,
  chunkSize: 128,
  // planet mode: base sphere radius in world units (terrain rises above it)
  planetRadius: 16e3,
  // planet mode: chunks per cube-face side (the spherical "chunk count")
  planetFaceGrid: 8,
  wireframe: false,
  lodDebug: false,
  autoUpdate: true,
  // project settings
  sunAzimuth: 135,
  sunElevation: 42,
  fogDensity: 0.45,
  waterAnim: true,
  pixelRatio: 0,
  // 0 = auto (device)
  // procedural ground props
  propsEnabled: false,
  propsSeed: -1,
  // -1 = scatter from the terrain seed; >= 0 = own sub-seed
  propsDensity: 0.65,
  propsGrassDensity: 1,
  propsFlowers: 0.28,
  propsGrass: 1,
  propsRocks: 0.8,
  propsRockScale: 1,
  propsTreeDensity: 0.65,
  propsForest: 0,
  // 0 = open-world groves; 1 = continuous forest cover
  propsTreeScale: 1,
  propsWind: 0.6,
  propsWindSpeed: 1.6,
  propsGust: 0.45,
  propsCullDistance: 760,
  propsLodDistance: 280,
  propsAssets: createDefaultPropAssets(),
  // planet style (color layer — live shader updates, no rebuild)
  planetPreset: "earth",
  palettePreset: "earth",
  noisePreset: "default",
  // volumetric cloud shell (planet mode) — serializes with every save; old
  // saves without these keys fall back to the cloud defaults on load.
  ...CLOUD_DEFAULT_PARAMS,
  // procedural sky dome — shared by studio (Tile) + infinite world. Serializes
  // with every save; old saves without these keys fall back to the defaults.
  ...SKYBOX_DEFAULT_PARAMS,
  // scalable water pipeline — old saves without waterMode migrate to legacy.
  ...WATER_DEFAULT_PARAMS,
  // terrain erosion (Tile mode) — baked offset + masks. Old saves without these
  // keys fall back to the erosion defaults on load.
  ...EROSION_DEFAULT_PARAMS,
  // Tile-mode visual enhancement stack. Older saves inherit these defaults.
  ...VISUAL_DEFAULT_PARAMS
};
const PRESETS = {
  highlands: {
    label: "Highlands",
    params: {}
    // = defaults
  },
  archipelago: {
    label: "Archipelago",
    params: {
      heightScale: 420,
      seaLevel: 78,
      falloff: 0.75,
      ridge: 0.45,
      warp: 1.4,
      noiseScale: 60,
      moistBias: 0.25,
      snowLine: 0.9,
      tempBias: 0.25
    }
  },
  alpine: {
    label: "Alpine Peaks",
    params: {
      heightScale: 640,
      seaLevel: 24,
      ridge: 0.92,
      warp: 0.6,
      noiseScale: 38,
      persistence: 0.52,
      snowLine: 0.48,
      moistBias: -0.1,
      tempBias: -0.3
    }
  },
  dunes: {
    label: "Desert Dunes",
    params: {
      heightScale: 180,
      seaLevel: 4,
      ridge: 0.12,
      warp: 1.8,
      noiseScale: 55,
      persistence: 0.42,
      moistBias: -0.75,
      snowLine: 1,
      falloff: 0.35,
      tempBias: 0.6
    }
  },
  rolling: {
    label: "Rolling Hills",
    params: {
      heightScale: 220,
      seaLevel: 30,
      ridge: 0.22,
      warp: 1.1,
      noiseScale: 50,
      persistence: 0.46,
      moistBias: 0.3,
      snowLine: 1
    }
  },
  volcanic: {
    label: "Volcanic Island",
    params: {
      heightScale: 560,
      seaLevel: 58,
      ridge: 0.85,
      warp: 0.8,
      noiseScale: 30,
      falloff: 0.85,
      moistBias: -0.2,
      snowLine: 0.62
    }
  },
  canyon: {
    label: "Canyonlands",
    params: {
      heightScale: 380,
      seaLevel: 12,
      ridge: 0.55,
      warp: 2.4,
      noiseScale: 42,
      persistence: 0.58,
      lacunarity: 2.4,
      moistBias: -0.5,
      snowLine: 1,
      falloff: 0.3,
      tempBias: 0.35
    }
  },
  dryCanyon: {
    label: "Dry Canyon",
    params: {
      heightScale: 250,
      seaLevel: 0,
      falloff: 0,
      noiseScale: 10,
      warp: 0.88,
      ridge: 0.78,
      moistBias: -0.8,
      tempBias: 0.45,
      snowLine: 1,
      normalStrength: 1.5,
      aoStrength: 0.85,
      surfaceTextureSource: "procedural",
      surfaceTextureMode: false,
      ...EROSION_PRESETS.canyon.params,
      erosionPreset: "custom",
      erosionQuality: "high",
      erosionBackend: "cpu",
      erosionStrength: 0.55
    }
  },
  // Unified cartoon look: soft low-relief shape + the matching "Cartoon Terrain"
  // colour palette and "Simple Cartoon" noise style, all applied in one click.
  // palettePreset / noisePreset are picked up by Engine.applyPresetByKey.
  cartoon: {
    label: "Cartoon",
    palettePreset: "cartoon",
    noisePreset: "cartoon",
    params: {
      heightScale: 420,
      seaLevel: 72,
      noiseScale: 72,
      noiseStrength: 0.72,
      terrainSmoothing: 0.28,
      octaves: 4,
      persistence: 0.36,
      lacunarity: 1.85,
      ridge: 0.16,
      warp: 0.28,
      falloff: 0.35,
      biomeScale: 0.7,
      moistScale: 0.8,
      snowLine: 0.82,
      normalStrength: 0.8,
      aoStrength: 0.35
    }
  }
};
const DETAIL_FIELDS = {
  terrainDetailQuality: ["uTerrainDetailQuality", 3, 0, 3],
  terrainDetailScale: ["uTerrainDetailScale", 0.16, 0.04, 0.6],
  terrainDetailStrength: ["uTerrainDetailStrength", 0.72, 0, 1.6],
  terrainDetailNormal: ["uTerrainDetailNormalStrength", 0.42, 0, 1],
  terrainDetailNear: ["uTerrainDetailNear", 80, 10, 180],
  terrainDetailFar: ["uTerrainDetailFar", 190, 40, 420],
  terrainRockSlope: ["uTerrainRockSlope", 0.28, 0.08, 0.72],
  terrainRockSharpness: ["uTerrainRockSharpness", 0.14, 0.04, 0.35],
  terrainTriplanar: ["uTerrainTriplanar", true],
  terrainShoreRange: ["uTerrainShoreRange", 18, 2, 60],
  terrainShoreWetness: ["uTerrainShoreWetness", 0.35, 0, 1],
  terrainDetailOpacity: ["uTerrainDetailOpacity", 1, 0, 1],
  terrainMicroDetail: ["uTerrainMicroDetail", 0.6, 0, 1],
  terrainMacroVariation: ["uTerrainMacroVariation", 0.5, 0, 1]
};
const VISUAL_FIELDS = {
  visualsTerrainColorVariation: ["uVisualTerrainColorVariation", 0.36, 0, 2],
  visualsTerrainHeightDetail: ["uVisualTerrainHeightDetail", 0.42, 0, 2],
  visualsWetShoreStrength: ["uVisualWetShoreStrength", 0.55, 0, 2],
  visualsRockDetail: ["uVisualRockDetail", 0.45, 0, 2],
  visualsSoilDetail: ["uVisualSoilDetail", 0.35, 0, 2],
  visualsSandDetail: ["uVisualSandDetail", 0.38, 0, 2],
  visualsFoamBreakup: ["uVisualFoamBreakup", 0.45, 0, 2],
  visualsWetSandRange: ["uVisualWetSandRange", 18, 0, 1e3],
  visualsShallowWaterSoftness: ["uVisualShallowWaterSoftness", 0.38, 0, 2]
};
const shading = {
  biomeScale: ["uBiomeScale", 0.01, 1e3],
  moistScale: ["uMoistScale", 0.01, 1e3],
  moistBias: ["uMoistBias", -10, 10],
  tempBias: ["uTempBias", -10, 10],
  biomeDebug: ["uBiomeDebug", false],
  snowLine: ["uSnowLine", -1e5, 1e5],
  normalStrength: ["uNormalStrength", 0, 10],
  aoStrength: ["uAO", 0, 10],
  aoRidge: ["uAORidge", 0, 10],
  rockSlopeLo: ["uRockSlopeLo", 0, 2],
  rockSlopeHi: ["uRockSlopeHi", 0, 2],
  snowSlopeMin: ["uSnowSlopeMin", 0, 2],
  snowSlopeMax: ["uSnowSlopeMax", 0, 2]
};
const MATERIAL_FIELDS = { ...Object.fromEntries(Object.entries(shading).map(([key, v]) => [key, [v[0], DEFAULT_PARAMS[key] ?? (typeof v[1] === "boolean" ? v[1] : 0), ...typeof v[1] === "boolean" ? [] : v.slice(1)]])), ...DETAIL_FIELDS, ...VISUAL_FIELDS };
const MATERIAL_DEFAULTS = Object.fromEntries(Object.entries(MATERIAL_FIELDS).map(([key, v]) => [key, v[1]]));
const STYLE_DEFAULTS = {
  paletteSaturation: 1,
  paletteContrast: 1,
  paletteTint: [1, 1, 1],
  sunColor: [1, 0.94, 0.82],
  sunIntensity: 1.25,
  skyAmbient: [0.36, 0.46, 0.62],
  groundBounce: [0.2, 0.16, 0.11]
};
function terrainStyle(value = {}) {
  return Object.fromEntries(Object.keys(STYLE_DEFAULTS).filter((key) => value[key] !== void 0).map((key) => [key, structuredClone(value[key])]));
}
function terrainMaterial(value = {}) {
  return Object.fromEntries(Object.keys(MATERIAL_DEFAULTS).filter((key) => value[key] !== void 0).map((key) => [key, value[key]]));
}
function applyFields(u, values, fields) {
  for (const [key, [name, fallback]] of Object.entries(fields)) {
    const v = values[key] ?? fallback;
    if (u[name]) u[name].value = typeof v === "boolean" ? Number(v) : v;
  }
}
function applyTerrainDetailUniforms(u, values = {}) {
  applyFields(u, values, DETAIL_FIELDS);
  u.uTerrainDetailFar.value = Math.max(u.uTerrainDetailNear.value + 1, u.uTerrainDetailFar.value);
}
function applyTerrainVisualUniforms(u, values = {}) {
  applyFields(u, values, VISUAL_FIELDS);
}
const fnv1a = (text = "") => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};
const stableDefines = (defines = {}) => Object.fromEntries(
  Object.keys(defines).sort().map((key) => [key, defines[key]])
);
const withoutBenchmarkDefine = (source = "") => source.replace(
  /^[\t ]*#define[\t ]+TERRAIN_BENCHMARK_RUN[\t ]+\S+[\t ]*(?:\r?\n|$)/gm,
  ""
);
const samplerTypes = (gl) => new Set([
  gl.SAMPLER_2D,
  gl.SAMPLER_CUBE,
  gl.SAMPLER_3D,
  gl.SAMPLER_2D_SHADOW,
  gl.SAMPLER_2D_ARRAY,
  gl.SAMPLER_2D_ARRAY_SHADOW,
  gl.SAMPLER_CUBE_SHADOW,
  gl.INT_SAMPLER_2D,
  gl.INT_SAMPLER_3D,
  gl.INT_SAMPLER_CUBE,
  gl.INT_SAMPLER_2D_ARRAY,
  gl.UNSIGNED_INT_SAMPLER_2D,
  gl.UNSIGNED_INT_SAMPLER_3D,
  gl.UNSIGNED_INT_SAMPLER_CUBE,
  gl.UNSIGNED_INT_SAMPLER_2D_ARRAY
].filter((value) => value != null));
function materialProgramDescriptor(material, role = null) {
  const vertexShader = material?.vertexShader || "";
  const fragmentShader = material?.fragmentShader || "";
  const defines = material?.defines || {};
  const normalizedDefines = stableDefines(defines);
  const sourceKey = JSON.stringify({ vertexShader, fragmentShader, defines: normalizedDefines });
  const fragmentSamplerNames = [...fragmentShader.matchAll(
    /uniform\s+(?:[iu]?sampler\w+)\s+([A-Za-z_]\w*)\s*(?:\[\s*\d+\s*\])?\s*;/g
  )].map((match) => match[1]);
  return {
    role: role || material?.name || material?.type || "material",
    materialId: material?.id ?? null,
    sourceHash: fnv1a(sourceKey),
    definesHash: fnv1a(JSON.stringify(normalizedDefines)),
    vertexChars: vertexShader.length,
    fragmentChars: fragmentShader.length,
    defines: normalizedDefines,
    fragmentSamplerNames
  };
}
function inspectProgram(gl, programWrapper, descriptor = {}) {
  const program = programWrapper?.program || programWrapper;
  const checkedAt = performance.now();
  if (!gl || !program || typeof gl.getProgramParameter !== "function") {
    return { ...descriptor, ok: false, code: "PROGRAM_UNAVAILABLE", checkedAt };
  }
  try {
    programWrapper?.getUniforms?.();
  } catch {
  }
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS) === true;
  let linkedVertexSource = "";
  let linkedFragmentSource = "";
  try {
    for (const shader of gl.getAttachedShaders?.(program) || []) {
      const source = gl.getShaderSource?.(shader) || "";
      const type = gl.getShaderParameter?.(shader, gl.SHADER_TYPE);
      if (type === gl.VERTEX_SHADER) linkedVertexSource = source;
      else if (type === gl.FRAGMENT_SHADER) linkedFragmentSource = source;
    }
  } catch {
  }
  const linkedSource = `${linkedVertexSource}
${linkedFragmentSource}`;
  const productionVertexSource = withoutBenchmarkDefine(linkedVertexSource);
  const productionFragmentSource = withoutBenchmarkDefine(linkedFragmentSource);
  const productionLinkedSource = `${productionVertexSource}
${productionFragmentSource}`;
  const activeUniforms = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
  const types = samplerTypes(gl);
  let activeSamplers = 0;
  const fragmentSamplerNames = new Set(descriptor.fragmentSamplerNames || []);
  const uniforms = [];
  for (let index = 0; index < activeUniforms; index += 1) {
    const info = gl.getActiveUniform(program, index);
    if (!info) continue;
    const baseName = info.name.replace(/\[0\]$/, "");
    if (types.has(info.type) && (!fragmentSamplerNames.size || fragmentSamplerNames.has(baseName))) {
      activeSamplers += Math.max(1, info.size || 1);
    }
    uniforms.push({ name: info.name, size: info.size, type: info.type });
  }
  return {
    ...descriptor,
    ok: linked,
    code: linked ? null : "PROGRAM_LINK_FAILED",
    linked,
    linkedSourceHash: linkedVertexSource || linkedFragmentSource ? fnv1a(linkedSource) : null,
    productionLinkedSourceHash: linkedVertexSource || linkedFragmentSource ? fnv1a(productionLinkedSource) : null,
    linkedVertexChars: linkedVertexSource.length || descriptor.vertexChars || 0,
    linkedFragmentChars: linkedFragmentSource.length || descriptor.fragmentChars || 0,
    productionLinkedVertexChars: productionVertexSource.length || descriptor.vertexChars || 0,
    productionLinkedFragmentChars: productionFragmentSource.length || descriptor.fragmentChars || 0,
    activeUniforms,
    activeSamplers,
    programLog: gl.getProgramInfoLog(program) || "",
    vertexLog: programWrapper?.diagnostics?.vertexShader?.log || "",
    fragmentLog: programWrapper?.diagnostics?.fragmentShader?.log || "",
    uniforms,
    checkedAt
  };
}
const drainErrors = (gl) => {
  const errors = [];
  if (!gl?.getError) return errors;
  for (let index = 0; index < 16; index += 1) {
    const error = gl.getError();
    if (error === gl.NO_ERROR) break;
    errors.push(error);
  }
  return errors;
};
async function validatePrograms({
  renderer,
  materials,
  describe = (material) => materialProgramDescriptor(material),
  canary
} = {}) {
  const gl = renderer?.getContext?.();
  const properties = renderer?.properties;
  const diagnostics = [];
  for (const material of new Set((materials || []).filter(Boolean))) {
    const wrapper = properties?.get?.(material)?.currentProgram;
    diagnostics.push(inspectProgram(gl, wrapper, describe(material)));
  }
  const linkOk = diagnostics.length > 0 && diagnostics.every((entry) => entry.ok);
  if (!linkOk) {
    return { ok: false, code: "PROGRAM_LINK_FAILED", diagnostics, glErrors: drainErrors(gl) };
  }
  drainErrors(gl);
  let canaryError = null;
  try {
    await canary?.();
  } catch (error) {
    canaryError = error;
  }
  const glErrors = drainErrors(gl);
  const contextLost = !!gl?.isContextLost?.();
  const ok = !canaryError && !contextLost && glErrors.length === 0;
  return {
    ok,
    code: ok ? null : contextLost ? "CONTEXT_LOST" : "PROGRAM_CANARY_FAILED",
    diagnostics,
    glErrors,
    canaryError: canaryError?.message || null,
    contextLost
  };
}
function programHealthError(result) {
  const first = result?.diagnostics?.find((entry) => !entry.ok);
  const message = first ? `${first.role || "Shader"} could not be linked${first.programLog ? `: ${first.programLog}` : ""}` : "The compiled graphics program failed its offscreen health check.";
  const error = new Error(message);
  error.code = result?.code || "PROGRAM_HEALTH_FAILED";
  error.diagnostics = result;
  return error;
}
export {
  CLOUD_DEFAULT_PARAMS as C,
  DEFAULT_PARAMS as D,
  MATERIAL_DEFAULTS as M,
  PRESETS as P,
  STYLE_DEFAULTS as S,
  WATER_DEFAULT_PARAMS as W,
  WATER_MODES as a,
  terrainMaterial as b,
  applyTerrainDetailUniforms as c,
  applyTerrainVisualUniforms as d,
  MATERIAL_FIELDS as e,
  cloudNoiseOffset as f,
  resolveCloudNoiseType as g,
  cloudFormationDepth as h,
  isRealisticWaterMode as i,
  isWaterActive as j,
  resolveEffectiveWaterMode as k,
  resolveUnderwaterMode as l,
  migrateWaterParams as m,
  programHealthError as p,
  resolveCloudQuality as r,
  terrainStyle as t,
  validatePrograms as v
};
//# sourceMappingURL=ProgramHealthGate-C9epuXyb.js.map
