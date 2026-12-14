import { B as BLEND_LABELS, c as activeLayers, f as getNoiseType, g as generateStackGLSL, m as migrateStack, h as blendGlslStmt, p as packStackUniforms, j as seedDomainOffset, k as blendJs, v as vnoise2, b as evalStack2D, l as fbm2, n as hash12 } from "./noiseStackCodegen-0ESotjGR.js";
import { S as SURFACE_NODE_DEFINITIONS, a as compileSurfaceGraph } from "./SurfaceGraph-UCgfk1X2.js";
import { d as dryCanyonHeight, c as canyonBasinRelief, b as canyonHeadwall, e as canyonTributaries, f as canyonMainWash, g as canyonDomain } from "./dryCanyon-BqOQWDus.js";
function mulberry32(a) {
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function terrainSeedOffset(seed) {
  const rng = mulberry32(seed >>> 0);
  return { x: rng() * 2048 - 1024, y: rng() * 2048 - 1024 };
}
function applyTerrainShapeUniforms(u, p, size) {
  const offset = terrainSeedOffset(p.seed);
  u.uSeedOffset.value.set(offset.x, offset.y);
  u.uFrequency.value = p.noiseScale * 0.1 / size;
  if (u.uDryCanyon) u.uDryCanyon.value = p.preset === "dryCanyon" ? 1 : 0;
  u.uHeightScale.value = p.heightScale;
  u.uSeaLevel.value = p.seaLevel;
  u.uTerrainFormationSeaLevel.value = p.terrainFormationSeaLevel;
  u.uAmplitude.value = p.noiseStrength;
  u.uTerrainSmoothing.value = p.terrainSmoothing ?? 0;
  if (u.uTerrainDetailCut) u.uTerrainDetailCut.value = 1 - Math.min(1, Math.max(0, p.terrainDetail ?? 1));
  u.uPersistence.value = p.persistence;
  u.uLacunarity.value = p.lacunarity;
  u.uRidge.value = p.ridge;
  u.uWarp.value = p.warp;
  u.uFalloff.value = p.falloff;
  u.uEdgeFalloffMode.value = p.edgeFalloffMode === "mountains" ? 1 : 0;
  u.uBoardHalf.value = size / 2;
  u.uChunkSize.value = p.chunkSize;
}
function applyTerrainShadingUniforms(u, p, { size, skirtDepth, wallThickness }) {
  u.uMoistScale.value = p.moistScale;
  u.uMoistBias.value = p.moistBias;
  u.uBiomeScale.value = p.biomeScale;
  u.uTempBias.value = p.tempBias;
  u.uBiomeDebug.value = p.biomeDebug ? 1 : 0;
  u.uSnowLine.value = p.snowLine;
  u.uNormalStrength.value = p.normalStrength;
  u.uAO.value = p.aoStrength;
  u.uAORidge.value = p.aoRidge ?? 0;
  {
    const rockLo = p.rockSlopeLo ?? 0.42;
    const snowMin = p.snowSlopeMin ?? 0.3;
    u.uRockSlopeLo.value = rockLo;
    u.uRockSlopeHi.value = Math.max(p.rockSlopeHi ?? 0.72, rockLo + 0.01);
    u.uSnowSlopeMin.value = snowMin;
    u.uSnowSlopeMax.value = Math.max(p.snowSlopeMax ?? 0.62, snowMin + 0.01);
  }
  u.uGrid.value = p.chunkGrid ? 1 : 0;
  u.uLodDebug.value = p.lodDebug ? 1 : 0;
  u.uEps.value = Math.max(0.35, size / 4096);
  u.uSkirtDepth.value = skirtDepth;
  u.uPlinthBaseY.value = -skirtDepth;
  u.uWallThickness.value = wallThickness;
}
const TERRAIN_GRADIENT_PRESETS = Object.freeze({
  alpine: Object.freeze({
    label: "Alpine satellite",
    description: "Cool valley greens, weathered stone, pale granite, and restrained snow.",
    colors: Object.freeze(["#25362f", "#59634e", "#766f62", "#b7b0a2"]),
    points: Object.freeze([0, 0.28, 0.62, 0.86]),
    variation: 0.16,
    macroScale: 0.42
  }),
  temperate: Object.freeze({
    label: "Temperate highlands",
    description: "Deep forest, muted grass, exposed earth, and lichen-grey summits.",
    colors: Object.freeze(["#1e3128", "#40563b", "#746b52", "#aaa596"]),
    points: Object.freeze([0, 0.25, 0.58, 0.88]),
    variation: 0.2,
    macroScale: 0.36
  }),
  arid: Object.freeze({
    label: "Arid plateau",
    description: "Dusty basin sediment, ochre shelves, iron-rich rock, and sun-bleached caps.",
    colors: Object.freeze(["#6b5844", "#927055", "#8a5841", "#c0aa8b"]),
    points: Object.freeze([0, 0.3, 0.63, 0.9]),
    variation: 0.18,
    macroScale: 0.5
  }),
  volcanic: Object.freeze({
    label: "Volcanic field",
    description: "Basalt lowlands, charcoal lava, oxidized scoria, and ash-grey ridges.",
    colors: Object.freeze(["#171a18", "#2d302c", "#55443a", "#928b7f"]),
    points: Object.freeze([0, 0.32, 0.64, 0.9]),
    variation: 0.22,
    macroScale: 0.55
  }),
  coastal: Object.freeze({
    label: "Coastal range",
    description: "Damp coastal scrub, dense foothills, cool stone, and high cloud-washed rock.",
    colors: Object.freeze(["#34483e", "#4d6049", "#74766c", "#aaa99f"]),
    points: Object.freeze([0, 0.27, 0.6, 0.87]),
    variation: 0.18,
    macroScale: 0.38
  }),
  river: Object.freeze({
    label: "River valley",
    description: "Dark wet channels, silty banks, muted floodplain vegetation, and cool weathered uplands.",
    colors: Object.freeze(["#183a38", "#536448", "#81745a", "#9b9b91"]),
    points: Object.freeze([0, 0.22, 0.58, 0.88]),
    variation: 0.2,
    macroScale: 0.34
  }),
  canyon: Object.freeze({
    label: "Sedimentary canyon",
    description: "Shadowed canyon floors, oxidized sandstone walls, pale shelves, and sun-bleached rims.",
    colors: Object.freeze(["#3a302b", "#76503c", "#a06d48", "#c4a57f"]),
    points: Object.freeze([0, 0.24, 0.64, 0.9]),
    variation: 0.22,
    macroScale: 0.48
  }),
  dunes: Object.freeze({
    label: "Windblown desert",
    description: "Cool trough shadow, warm dune bodies, ochre slip faces, and pale sunlit crests.",
    colors: Object.freeze(["#6a5541", "#a47b50", "#c79a62", "#e0c18e"]),
    points: Object.freeze([0, 0.24, 0.62, 0.88]),
    variation: 0.16,
    macroScale: 0.56
  })
});
const TERRAIN_GRADIENT_OPTIONS = Object.freeze(Object.entries(TERRAIN_GRADIENT_PRESETS).map(([value, preset]) => Object.freeze({ value, label: preset.label })));
function getTerrainGradientPreset(id) {
  return TERRAIN_GRADIENT_PRESETS[id] || TERRAIN_GRADIENT_PRESETS.alpine;
}
const ANALYTIC_HEIGHT = "analytic-height";
const ANALYTIC_COLOR = "analytic-color";
const GRAPH_CAPACITY = 12;
const GRAPH_COLOR_CAPACITY = 8;
const input = (id, label, required = true, type = ANALYTIC_HEIGHT) => ({ id, label, type, required });
const output = (id = "height", label = "Height", type = ANALYTIC_HEIGHT) => ({ id, label, type });
const colorInput = (id = "color", label = "Color", required = true) => input(id, label, required, ANALYTIC_COLOR);
const colorOutput = (id = "color", label = "Color") => output(id, label, ANALYTIC_COLOR);
const number = (key, label, min, max, step, value, extra = {}) => ({
  key,
  label,
  type: "number",
  min,
  max,
  step,
  default: value,
  ...extra
});
const color = (key, label, value, extra = {}) => ({ key, label, type: "color", default: value, ...extra });
const select = (key, label, options, value, extra = {}) => ({
  key,
  label,
  type: "enum",
  options,
  default: value,
  structural: true,
  ...extra
});
const execute = (kind) => (context) => context[kind]();
const SOURCE_TYPES = ["fbm", "ridged", "billow", "value", "white", "constant", "voronoi", "crater", "dune", "flow"];
const MOUNTAIN_STYLE_OPTIONS = [
  { value: "basic", label: "Basic" },
  { value: "eroded", label: "Eroded" },
  { value: "old", label: "Old" },
  { value: "alpine", label: "Alpine" },
  { value: "strata", label: "Strata" }
];
const MOUNTAIN_BULK_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" }
];
const CANYON_STYLE_OPTIONS = [
  { value: "classic", label: "Classic" },
  { value: "eroded", label: "Eroded" },
  { value: "eroded2", label: "Eroded 2" },
  { value: "strata", label: "Strata" },
  { value: "both", label: "Both" }
];
const DUNE_TYPE_OPTIONS = [
  { value: "transverse", label: "Transverse" },
  { value: "barchan", label: "Barchan" },
  { value: "seif", label: "Seif" },
  { value: "star", label: "Star" }
];
const AMOUNT_OPTIONS = [
  { value: "none", label: "None" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" }
];
function sourceDefinition(type) {
  const noise = getNoiseType(type);
  const inspector = [
    number("strength", "Strength", -2, 2, 0.01, noise.defaultStrength ?? 1),
    number("seedOffset", "Seed Offset", -999, 999, 1, 0),
    ...(noise.params || []).map((param) => ({ type: param.type || "number", ...param }))
  ];
  return {
    id: type,
    label: type === "crater" ? "Crater Field" : noise.label,
    description: noise.desc,
    category: "Noise",
    executionKind: "analytical",
    inputs: [],
    outputs: [output()],
    inspector,
    defaults: Object.fromEntries(inspector.map((field) => [field.key, field.default])),
    structuralParams: inspector.filter((field) => field.structural).map((field) => field.key),
    uniformSlots: () => 1,
    glslCompiler: execute("source"),
    cpuEvaluator: execute("source"),
    noiseType: type,
    color: type === "ridged" || type === "crater" ? "amber" : "green"
  };
}
function deterministicNoiseDefinition() {
  const inspector = [
    number("strength", "Amplitude", 0, 2, 0.01, 0.8, { section: "Output" }),
    number("seed", "Seed", 0, 999999, 1, 1337, { section: "Variation" }),
    number("scale", "Scale", 0.1, 20, 0.05, 1, { section: "Fractal" }),
    number("octaves", "Octaves", 1, 8, 1, 6, { structural: true, section: "Fractal" }),
    number("persistence", "Persistence", 0.15, 0.85, 0.01, 0.5, { section: "Fractal" }),
    number("lacunarity", "Lacunarity", 1.5, 3.5, 0.01, 2, { section: "Fractal" }),
    number("erosion", "Erosion", 0, 1, 0.01, 0.08, { section: "Character" }),
    number("warp", "Self Warp", 0, 1.5, 0.01, 0.12, { section: "Character" })
  ];
  return {
    id: "deterministicNoise",
    label: "Deterministic Noise",
    category: "Base",
    color: "green",
    description: "A seeded fractal source that produces the same terrain for the same seed on every build.",
    executionKind: "analytical",
    inputs: [],
    outputs: [output()],
    inspector,
    defaults: Object.fromEntries(inspector.map((field) => [field.key, field.default])),
    structuralParams: ["octaves"],
    uniformSlots: () => 1,
    glslCompiler: execute("source"),
    cpuEvaluator: execute("source"),
    noiseType: "fbm",
    seedParam: "seed"
  };
}
const terrainNode = ({ id, label, description, color: color2 = "green", inspector, inputs = [], outputs = [output()] }) => ({
  id,
  label,
  description,
  category: "Landforms",
  color: color2,
  executionKind: "analytical",
  inputs,
  outputs,
  inspector,
  defaults: Object.fromEntries(inspector.map((field) => [field.key, field.default])),
  structuralParams: inspector.filter((field) => field.structural).map((field) => field.key),
  uniformSlots: () => 1,
  glslCompiler: execute(id),
  cpuEvaluator: execute(id),
  terrainOnly: true,
  workspaceModes: ["terrain"],
  landform: true
});
const LANDFORM_DEFINITIONS = [
  terrainNode({
    id: "canyonDomain",
    label: "Canyon Domain",
    color: "amber",
    description: "Sets the tile-relative scale and seeded rock variation shared by the drainage and headwall.",
    outputs: [output("domain", "Domain", "domain")],
    inspector: [
      number("scale", "Channel Scale", 0.4, 2.5, 0.01, 1),
      number("seed", "Seed", 0, 999999, 1, 1337, { control: "seed" })
    ]
  }),
  terrainNode({
    id: "mainWash",
    label: "Main Wash",
    color: "amber",
    description: "Lays out the winding main channel. Connect Channel directly to Basin Relief for a single wash.",
    inputs: [input("domain", "Domain", true, "domain")],
    outputs: [output("channel", "Channel", "channel")],
    inspector: [
      number("warp", "Channel Warp", 0, 2, 0.01, 0.88),
      number("meander", "Meander Amplitude", 0, 0.2, 1e-3, 0.064)
    ]
  }),
  terrainNode({
    id: "tributaryChannels",
    label: "Tributary Channels",
    color: "amber",
    description: "Adds side valleys that drain toward the main wash. Bank spacing is measured in fractions of the scaled tile width.",
    inputs: [input("channel", "Channel", true, "channel")],
    outputs: [output("channel", "Channel", "channel")],
    inspector: [
      number("leftSpacing", "Left Bank Spacing", 0.05, 1, 0.01, 0.29),
      number("rightSpacing", "Right Bank Spacing", 0.05, 1, 0.01, 0.37)
    ]
  }),
  terrainNode({
    id: "basinHeadwall",
    label: "Basin Headwall",
    color: "amber",
    description: "Closes the upstream end of the basin. Setback positions the wall and rise controls its steepness.",
    inputs: [input("domain", "Domain", true, "domain")],
    outputs: [output("headwall", "Headwall", "headwall")],
    inspector: [number("setback", "Setback", 0, 0.5, 0.01, 0.21), number("rise", "Rise", 0, 2, 0.01, 0.95)]
  }),
  terrainNode({
    id: "basinRelief",
    label: "Basin Relief",
    color: "amber",
    description: "Builds valley walls, rims and flutes around the channel network. Leave Headwall unplugged for an open valley.",
    inputs: [input("channel", "Channel", true, "channel"), input("headwall", "Headwall", false, "headwall")],
    inspector: [
      number("height", "Relief", 10, 1e3, 1, 250, { unit: " m" }),
      number("ridge", "Rim Strength", 0, 2, 0.01, 0.78),
      number("fluting", "Fluting Depth", 0, 0.3, 1e-3, 0.095)
    ]
  }),
  terrainNode({
    id: "dryCanyon",
    label: "Dry Canyon",
    color: "amber",
    description: "A seeded dry wash with branching tributaries and a scalloped headwall. Connect Height to Terrain Output.",
    inspector: [
      number("height", "Relief", 10, 1e3, 1, 250, { unit: " m", tier: "essential" }),
      number("scale", "Channel Scale", 0.4, 2.5, 0.01, 1, { tier: "essential" }),
      number("warp", "Channel Warp", 0, 2, 0.01, 0.88),
      number("ridge", "Rim Strength", 0, 2, 0.01, 0.78),
      number("seed", "Seed", 0, 999999, 1, 1337, { control: "seed" })
    ]
  }),
  terrainNode({
    id: "mountain",
    label: "Mountain",
    description: "Builds a seeded multi-peak massif from organically distorted cellular structure, with branching ridges, drainage valleys, and natural foothills.",
    inspector: [
      select("style", "Style", MOUNTAIN_STYLE_OPTIONS, "alpine", { section: "Mountain", tier: "essential", control: "segmented", help: "Changes the geological character without rebuilding the whole graph." }),
      select("bulk", "Bulk", MOUNTAIN_BULK_OPTIONS, "medium", { section: "Mountain", tier: "essential", control: "segmented", help: "Controls how much high-altitude mass survives later erosion." }),
      number("scale", "Scale", 0.1, 4, 0.01, 0.62, { section: "Mountain", tier: "essential", help: "Sets the mountain footprint." }),
      number("height", "Height", 0, 2.5, 0.01, 1.25, { section: "Mountain", tier: "essential", help: "Controls vertical relief before output normalization." }),
      { key: "reduceDetails", label: "Reduce Details", type: "boolean", default: false, section: "Mountain", tier: "essential", help: "Keeps the primitive broad when later nodes will provide the surface detail." },
      number("seed", "Seed", 0, 999999, 1, 1201, { section: "Variation", control: "seed", help: "Generates a deterministic variation of the same settings." }),
      number("x", "X", -2, 2, 0.01, 0, { section: "Placement" }),
      number("y", "Y", -2, 2, 0.01, 0, { section: "Placement" })
    ]
  }),
  terrainNode({
    id: "mountainRange",
    label: "Mountain Range",
    description: "Builds a connected mountain chain with direction, span, ridge width, and seeded variation.",
    inspector: [
      number("height", "Height", 0, 2.5, 0.01, 1.2, { section: "Form" }),
      number("scale", "Scale", 0.1, 4, 0.01, 0.65, { section: "Form" }),
      number("direction", "Direction", 0, 6.283, 0.01, 0.7, { section: "Form" }),
      number("width", "Range Width", 0.1, 2, 0.01, 0.42, { section: "Form" }),
      number("length", "Range Length", 0.4, 5, 0.01, 2.4, { section: "Form" }),
      number("sharpness", "Ridge Sharpness", 0.5, 4, 0.01, 1.8, { section: "Surface" }),
      number("roughness", "Breakup", 0, 1.5, 0.01, 0.65, { section: "Surface" }),
      number("octaves", "Detail Octaves", 1, 8, 1, 6, { structural: true, section: "Surface" }),
      number("persistence", "Persistence", 0.15, 0.85, 0.01, 0.5, { section: "Surface" }),
      number("lacunarity", "Lacunarity", 1.5, 3.5, 0.01, 2.1, { section: "Surface" }),
      number("seed", "Seed", 0, 999999, 1, 2201, { section: "Variation" })
    ]
  }),
  terrainNode({
    id: "ridge",
    label: "Ridge",
    color: "amber",
    description: "Creates a long directional ridge with adjustable width, crest sharpness, and natural breakup.",
    inspector: [
      number("height", "Height", 0, 2.5, 0.01, 0.95, { section: "Form" }),
      number("scale", "Scale", 0.1, 4, 0.01, 0.8, { section: "Form" }),
      number("direction", "Direction", 0, 6.283, 0.01, 1.15, { section: "Form" }),
      number("width", "Width", 0.05, 1.5, 0.01, 0.28, { section: "Form" }),
      number("sharpness", "Crest Sharpness", 0.5, 6, 0.01, 2.2, { section: "Form" }),
      number("breakup", "Crest Breakup", 0, 4, 0.01, 1.3, { section: "Surface" }),
      number("roughness", "Roughness", 0, 1, 0.01, 0.45, { section: "Surface" }),
      number("octaves", "Detail Octaves", 1, 8, 1, 5, { structural: true, section: "Surface" }),
      number("persistence", "Persistence", 0.15, 0.85, 0.01, 0.48, { section: "Surface" }),
      number("lacunarity", "Lacunarity", 1.5, 3.5, 0.01, 2.05, { section: "Surface" }),
      number("seed", "Seed", 0, 999999, 1, 3301, { section: "Variation" })
    ]
  }),
  terrainNode({
    id: "island",
    label: "Island",
    color: "cyan",
    description: "Generates a finite island with a seeded interior, plateau control, and a softened coastline.",
    inspector: [
      number("height", "Height", 0, 2.5, 0.01, 1.05, { section: "Form" }),
      number("scale", "Scale", 0.1, 4, 0.01, 0.7, { section: "Form" }),
      number("radius", "Island Radius", 0.2, 4, 0.01, 1.35, { section: "Form" }),
      number("coast", "Coast Falloff", 0.02, 0.8, 0.01, 0.28, { section: "Form" }),
      number("plateau", "Plateau", 0, 1, 0.01, 0.32, { section: "Surface" }),
      number("roughness", "Interior Roughness", 0, 1, 0.01, 0.72, { section: "Surface" }),
      number("octaves", "Detail Octaves", 1, 8, 1, 6, { structural: true, section: "Surface" }),
      number("persistence", "Persistence", 0.15, 0.85, 0.01, 0.5, { section: "Surface" }),
      number("lacunarity", "Lacunarity", 1.5, 3.5, 0.01, 2, { section: "Surface" }),
      number("seed", "Seed", 0, 999999, 1, 4401, { section: "Variation" })
    ]
  }),
  terrainNode({
    id: "singleCrater",
    label: "Crater",
    color: "amber",
    description: "Cuts one impact bowl with a raised rim and seeded surface damage for combining into a base terrain.",
    inspector: [
      number("depth", "Depth", 0, 2, 0.01, 0.75, { section: "Impact" }),
      number("scale", "Scale", 0.1, 4, 0.01, 0.85, { section: "Impact" }),
      number("radius", "Radius", 0.2, 2, 0.01, 0.9, { section: "Impact" }),
      number("rimHeight", "Rim Height", 0, 1, 0.01, 0.42, { section: "Rim" }),
      number("rimWidth", "Rim Width", 0.03, 0.6, 0.01, 0.18, { section: "Rim" }),
      number("roughness", "Damage", 0, 1, 0.01, 0.2, { section: "Surface" }),
      number("octaves", "Detail Octaves", 1, 8, 1, 4, { structural: true, section: "Surface" }),
      number("seed", "Seed", 0, 999999, 1, 5501, { section: "Variation" })
    ]
  }),
  terrainNode({
    id: "canyon",
    label: "Canyon",
    color: "amber",
    description: "Builds a drainage-led canyon with a meandering slot, broad valley shoulders, branching gullies, eroded walls, and optional strata.",
    inspector: [
      select("style", "Style", CANYON_STYLE_OPTIONS, "both", { section: "Structure", tier: "essential", control: "segmented", help: "Selects clean, eroded, stratified, or combined wall character." }),
      number("scale", "Scale", 0.15, 4, 0.01, 0.72, { section: "Structure", tier: "essential" }),
      number("slot", "Slot", 0.05, 1.5, 0.01, 0.34, { section: "Carving", tier: "essential", help: "Controls the tight deepest cut at the canyon floor." }),
      number("valley", "Valley", 0.2, 4, 0.01, 1.65, { section: "Carving", tier: "essential", help: "Controls the width of the broader canyon shoulders." }),
      number("surrounding", "Surrounding", 0, 1, 0.01, 0.72, { section: "Carving", help: "Blends the carved channel into the surrounding plateau." }),
      number("depth", "Depth", 0, 2.5, 0.01, 1.12, { section: "Carving", tier: "essential" }),
      number("structuralWarp", "Structural Warp", 0, 2, 0.01, 0.68, { section: "Formation", help: "Adds large bends without breaking the drainage path." }),
      number("formation", "Formation", 0, 1, 0.01, 0.62, { section: "Formation", help: "Controls wall breakup and tributary gullies." }),
      number("detailWarp", "Detail Warp", 0, 1, 0.01, 0.34, { section: "Formation" }),
      number("alternateStyle", "Alternate Style", 0, 1, 0.01, 0.28, { section: "Formation" }),
      number("seed", "Seed", 0, 999999, 1, 6101, { section: "Variation", control: "seed" })
    ]
  }),
  terrainNode({
    id: "duneSea",
    label: "Dune Sea",
    color: "amber",
    description: "Creates broad wind-shaped dune fields with asymmetric slip faces, macro undulation, controlled chaos, and fine sand ripples.",
    inspector: [
      select("duneType", "Dune Type", DUNE_TYPE_OPTIONS, "barchan", { section: "Dune Sea", tier: "essential", control: "segmented" }),
      select("chaos", "Chaos", AMOUNT_OPTIONS, "medium", { section: "Dune Sea", tier: "essential", control: "segmented" }),
      select("undulation", "Undulation", AMOUNT_OPTIONS, "medium", { section: "Dune Sea", tier: "essential", control: "segmented" }),
      number("scale", "Scale", 0.15, 6, 0.01, 1.05, { section: "Form", tier: "essential" }),
      number("direction", "Direction", 0, 6.283, 0.01, 0.72, { section: "Wind", tier: "essential" }),
      number("height", "Height", 0, 2.5, 0.01, 0.82, { section: "Form", tier: "essential" }),
      number("softness", "Softness", 0, 1, 0.01, 0.46, { section: "Profile" }),
      number("sharpness", "Sharpness", 0.3, 5, 0.01, 2.15, { section: "Profile" }),
      number("seed", "Seed", 0, 999999, 1, 7101, { section: "Variation", control: "seed" })
    ]
  })
];
const BLEND_OPTIONS = [
  ...Object.entries(BLEND_LABELS).map(([value, label]) => ({ value, label })),
  { value: "mix", label: "Mix" }
];
const MATH_OPTIONS = [
  ["add", "Add"],
  ["subtract", "Subtract"],
  ["multiply", "Multiply"],
  ["divide", "Divide"],
  ["power", "Power"],
  ["absolute", "Absolute"],
  ["negate", "Negate"],
  ["invert", "Invert"],
  ["clamp", "Clamp"]
].map(([value, label]) => ({ value, label }));
const definitions = [
  {
    id: "currentTerrain",
    label: "Current Terrain",
    category: "Sources",
    color: "green",
    description: "A frozen compatibility snapshot of the Noise Stack that was active when Nodes was opened.",
    executionKind: "analytical",
    inputs: [],
    outputs: [output()],
    inspector: [],
    defaults: {},
    structuralParams: ["stack"],
    uniformSlots: (node) => activeLayers(node?.params?.stack || { layers: [] }).length,
    glslCompiler: execute("currentTerrain"),
    cpuEvaluator: execute("currentTerrain"),
    hiddenFromPalette: true,
    singleton: true
  },
  {
    id: "classicTerrain",
    label: "Classic Terrain",
    category: "Sources",
    color: "green",
    description: "The original biome-aware terrain generator, driven by the global Terrain controls.",
    executionKind: "analytical",
    inputs: [],
    outputs: [output()],
    inspector: [],
    defaults: {},
    structuralParams: [],
    uniformSlots: () => 0,
    glslCompiler: execute("classicTerrain"),
    cpuEvaluator: execute("classicTerrain"),
    hiddenFromPalette: true
  },
  deterministicNoiseDefinition(),
  ...SOURCE_TYPES.map(sourceDefinition),
  ...LANDFORM_DEFINITIONS,
  {
    id: "domainWarp",
    label: "Organic Warp",
    category: "Transform",
    color: "cyan",
    description: "Uses a seeded vector field to bend terrain into broad organic forms without directional tearing.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("scale", "Size", 0.1, 8, 0.05, 1, { section: "Vector Field", tier: "essential", help: "Sets the size of the broad bends." }),
      number("strength", "Strength", 0, 4, 0.01, 0.7, { section: "Vector Field", tier: "essential", help: "Controls displacement without changing elevation directly." }),
      number("perturbation", "Perturbation", 0, 1, 0.01, 0.28, { section: "Vector Field", tier: "essential", help: "Breaks symmetry in the vector field." }),
      number("octaves", "Complexity", 1, 6, 1, 4, { structural: true, section: "Detail" }),
      number("roughness", "Roughness", 0.2, 0.8, 0.01, 0.5, { section: "Detail" }),
      number("seedOffset", "Seed", -999, 999, 1, 0, { section: "Variation" })
    ],
    defaults: { strength: 0.7, scale: 1, perturbation: 0.28, octaves: 4, roughness: 0.5, seedOffset: 0 },
    structuralParams: ["octaves"],
    uniformSlots: () => 1,
    glslCompiler: execute("domainWarp"),
    cpuEvaluator: execute("domainWarp")
  },
  {
    id: "shaper",
    label: "Shaper",
    category: "Adjust",
    color: "violet",
    description: "Adds or removes large-scale body before erosion while retaining the source terrain's fine structure.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("shape", "Shape", -1, 1, 0.01, 0.38, { section: "Mass", tier: "essential", help: "Positive values bulk up peaks; negative values carve mass away." }),
      number("strength", "Strength", 0, 1, 0.01, 0.8, { section: "Mass", tier: "essential" }),
      number("featureScale", "Body Scale", 5, 150, 1, 42, { section: "Scale", tier: "essential", digits: 0, help: "Sets the neighborhood used to build the large-scale body." }),
      number("detailPreservation", "Preserve Fine Details", 0, 1, 0.01, 0.82, { section: "Detail", help: "Restores the source microstructure after mass shaping." })
    ],
    defaults: { shape: 0.38, strength: 0.8, featureScale: 42, detailPreservation: 0.82 },
    structuralParams: [],
    uniformSlots: () => 1,
    glslCompiler: execute("shaper"),
    cpuEvaluator: execute("shaper"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "riverCarve",
    label: "River Carve",
    category: "Simulate",
    color: "cyan",
    description: "Cuts a continuous meandering river, converging tributaries, and a softly graded floodplain into an existing terrain.",
    executionKind: "analytical",
    inputs: [input("source", "Terrain")],
    outputs: [output()],
    inspector: [
      number("water", "Headwater Flow", 0, 2, 0.01, 0.88, { section: "River", tier: "essential", help: "Controls how strongly tributaries feed the main channel." }),
      number("width", "River Width", 0.02, 1.2, 0.01, 0.16, { section: "River", tier: "essential" }),
      number("depth", "River Depth", 0, 1.5, 0.01, 0.34, { section: "River", tier: "essential" }),
      number("downcutting", "Downcutting", 0, 2, 0.01, 0.72, { section: "Carving", tier: "essential", help: "Controls how deeply water cuts through rock and soil." }),
      number("valleyWidth", "River Valley Width", 0.5, 5, 0.05, 2.4, { section: "Carving", tier: "essential", help: "Widens the surrounding valley without widening the water channel." }),
      number("headwaters", "Headwaters", 1, 8, 1, 5, { section: "Network", digits: 0 }),
      number("direction", "Flow Direction", 0, 6.283, 0.01, 1.05, { section: "Network" }),
      number("meander", "Meander", 0, 3, 0.01, 0.92, { section: "Network" }),
      number("seed", "Seed", 0, 999999, 1, 8101, { section: "Variation", control: "seed" })
    ],
    defaults: { water: 0.88, width: 0.16, depth: 0.34, downcutting: 0.72, valleyWidth: 2.4, headwaters: 5, direction: 1.05, meander: 0.92, seed: 8101 },
    structuralParams: [],
    uniformSlots: () => 1,
    glslCompiler: execute("riverCarve"),
    cpuEvaluator: execute("riverCarve"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "combine",
    label: "Combine",
    category: "Combine",
    color: "blue",
    description: "Combines two terrain signals using the Noise Stack blend operations or Mix.",
    executionKind: "analytical",
    inputs: [input("a", "A"), input("b", "B")],
    outputs: [output()],
    inspector: [select("operation", "Operation", BLEND_OPTIONS, "add"), number("mix", "Mix", 0, 1, 0.01, 0.5)],
    defaults: { operation: "add", mix: 0.5 },
    structuralParams: ["operation"],
    uniformSlots: () => 1,
    glslCompiler: execute("combine"),
    cpuEvaluator: execute("combine")
  },
  {
    id: "math",
    label: "Math",
    category: "Adjust",
    color: "violet",
    description: "Applies a scalar math operation to a terrain signal.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      select("operation", "Operation", MATH_OPTIONS, "multiply"),
      number("value", "Value", -8, 8, 0.01, 1),
      number("min", "Minimum", -4, 4, 0.01, 0),
      number("max", "Maximum", -4, 4, 0.01, 1)
    ],
    defaults: { operation: "multiply", value: 1, min: 0, max: 1 },
    structuralParams: ["operation"],
    uniformSlots: () => 1,
    glslCompiler: execute("math"),
    cpuEvaluator: execute("math")
  },
  {
    id: "remap",
    label: "Remap",
    category: "Adjust",
    color: "violet",
    description: "Maps an input range to a new output range.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("inMin", "Input Min", -4, 4, 0.01, 0),
      number("inMax", "Input Max", -4, 4, 0.01, 1),
      number("outMin", "Output Min", -4, 4, 0.01, 0),
      number("outMax", "Output Max", -4, 4, 0.01, 1),
      { key: "clamp", label: "Clamp", type: "boolean", default: true, structural: true }
    ],
    defaults: { inMin: 0, inMax: 1, outMin: 0, outMax: 1, clamp: true },
    structuralParams: ["clamp"],
    uniformSlots: () => 1,
    glslCompiler: execute("remap"),
    cpuEvaluator: execute("remap")
  },
  {
    id: "terrace",
    label: "Terrace",
    category: "Adjust",
    color: "amber",
    description: "Quantizes terrain into controllable stepped plateaus.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("count", "Terrace Count", 2, 40, 1, 12),
      number("smoothness", "Smoothness", 0.02, 1, 0.01, 0.5),
      number("strength", "Strength", 0, 1, 0.01, 1)
    ],
    defaults: { count: 12, smoothness: 0.5, strength: 1 },
    structuralParams: [],
    uniformSlots: () => 1,
    glslCompiler: execute("terrace"),
    cpuEvaluator: execute("terrace")
  },
  {
    id: "stratify",
    label: "Stratify",
    category: "Surface",
    color: "amber",
    description: "Cuts localized, broken, non-linear rock layers into the source instead of quantizing the whole terrain into terraces.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("spacing", "Spacing", 0.02, 0.4, 5e-3, 0.11, { section: "Layers", tier: "essential", digits: 3, help: "Distance between geological bands." }),
      number("intensity", "Intensity", 0, 1, 0.01, 0.42, { section: "Layers", tier: "essential", help: "How strongly layers affect exposed rock." }),
      number("shape", "Layer Shape", 0, 1, 0.01, 0.62, { section: "Layers", tier: "essential", help: "Moves from soft beds to sharper broken strata." }),
      number("tilt", "Tilt", -1, 1, 0.01, 0.16, { section: "Orientation" }),
      number("direction", "Direction", 0, 6.283, 0.01, 0.7, { section: "Orientation" }),
      number("octaves", "Breakup Octaves", 1, 6, 1, 4, { structural: true, section: "Breakup" }),
      number("seed", "Seed", 0, 999999, 1, 7603, { section: "Variation", control: "seed" })
    ],
    defaults: { spacing: 0.11, intensity: 0.42, shape: 0.62, tilt: 0.16, direction: 0.7, octaves: 4, seed: 7603 },
    structuralParams: ["octaves"],
    uniformSlots: () => 1,
    glslCompiler: execute("stratify"),
    cpuEvaluator: execute("stratify"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "geologyDetail",
    label: "Geology Detail",
    category: "Surface",
    color: "amber",
    description: "Adds multi-scale rock structure, broken strata, and restrained ridge detail without flattening the base landform.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("strength", "Detail Strength", 0, 0.45, 5e-3, 0.1, { section: "Rock Structure" }),
      number("scale", "Detail Scale", 0.25, 12, 0.05, 3.2, { section: "Rock Structure" }),
      number("roughness", "Ridge Breakup", 0, 1, 0.01, 0.58, { section: "Rock Structure" }),
      number("strata", "Strata", 0, 1, 0.01, 0.24, { section: "Stratification" }),
      number("strataScale", "Layer Frequency", 1, 32, 0.25, 11, { section: "Stratification" }),
      number("octaves", "Detail Octaves", 2, 7, 1, 5, { structural: true, section: "Fractal" }),
      number("persistence", "Persistence", 0.2, 0.8, 0.01, 0.48, { section: "Fractal" }),
      number("lacunarity", "Lacunarity", 1.5, 3.2, 0.01, 2.15, { section: "Fractal" }),
      number("seed", "Seed", 0, 999999, 1, 7103, { section: "Variation" })
    ],
    defaults: { strength: 0.1, scale: 3.2, roughness: 0.58, strata: 0.24, strataScale: 11, octaves: 5, persistence: 0.48, lacunarity: 2.15, seed: 7103 },
    structuralParams: ["octaves"],
    uniformSlots: () => 1,
    glslCompiler: execute("geologyDetail"),
    cpuEvaluator: execute("geologyDetail")
  },
  {
    id: "thermalErosion",
    label: "Thermal Erosion",
    category: "Simulate",
    color: "amber",
    description: "Relaxes slopes above a talus angle, moves loose material downslope, and balances settling against sediment removal.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("duration", "Duration", 1, 40, 1, 12, { section: "General", tier: "essential", digits: 0, help: "Increases the amount of slope relaxation." }),
      number("strength", "Strength", 0, 1, 0.01, 0.58, { section: "General", tier: "essential" }),
      number("featureScale", "Feature Scale", 2, 160, 1, 30, { section: "General", tier: "essential", digits: 0, help: "Controls the size of talus and scree features." }),
      number("talusAngle", "Talus Angle", 15, 60, 0.5, 35, { section: "Material", digits: 1, unit: "°", help: "Material moves when the local slope exceeds this angle." }),
      number("anisotropy", "Anisotropy", 0, 1, 0.01, 0.16, { section: "Material", help: "Adds directional bias to the material flow." }),
      number("settling", "Settling", 0, 1, 0.01, 0.72, { section: "Sediment" }),
      number("sedimentRemoval", "Sediment Removal", 0, 1, 0.01, 0.18, { section: "Sediment" }),
      number("seed", "Seed", 0, 999999, 1, 9103, { section: "Variation", control: "seed" })
    ],
    defaults: { duration: 12, strength: 0.58, featureScale: 30, talusAngle: 35, anisotropy: 0.16, settling: 0.72, sedimentRemoval: 0.18, seed: 9103 },
    structuralParams: [],
    uniformSlots: () => 1,
    glslCompiler: execute("thermalErosion"),
    cpuEvaluator: execute("thermalErosion"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "naturalErosion",
    label: "Natural Erosion",
    category: "Simulate",
    color: "cyan",
    description: "Softens unstable crests, deposits material in shallow basins, and carves fine drainage channels using an analytical neighborhood pass.",
    executionKind: "analytical",
    inputs: [input("source", "Source")],
    outputs: [output()],
    inspector: [
      number("strength", "Weathering", 0, 1, 0.01, 0.38, { section: "Erosion" }),
      number("radius", "Talus Radius", 2, 180, 1, 34, { section: "Erosion", digits: 0 }),
      number("talus", "Talus Preservation", 0, 1, 0.01, 0.62, { section: "Erosion" }),
      number("channels", "Channel Carving", 0, 1, 0.01, 0.28, { section: "Drainage" }),
      number("channelScale", "Channel Scale", 0.25, 8, 0.05, 1.4, { section: "Drainage" }),
      number("deposition", "Deposition", 0, 1, 0.01, 0.22, { section: "Drainage" }),
      number("seed", "Seed", 0, 999999, 1, 8209, { section: "Variation" })
    ],
    defaults: { strength: 0.38, radius: 34, talus: 0.62, channels: 0.28, channelScale: 1.4, deposition: 0.22, seed: 8209 },
    structuralParams: [],
    uniformSlots: () => 1,
    glslCompiler: execute("naturalErosion"),
    cpuEvaluator: execute("naturalErosion")
  },
  {
    id: "terrainGradient",
    label: "Terrain Gradient",
    category: "Colorize",
    color: "rose",
    description: "Maps rendered elevation through a curated satellite-style gradient with large-scale mineral and vegetation variation.",
    executionKind: "analytical",
    inputs: [],
    outputs: [colorOutput()],
    preview: "gradient",
    inspector: [
      select("preset", "Terrain Family", TERRAIN_GRADIENT_OPTIONS, "alpine", { section: "Gradient" }),
      number("lowPoint", "Lowland End", 0.05, 0.5, 0.01, 0.28, { section: "Elevation Bands" }),
      number("highPoint", "Highland Start", 0.3, 0.82, 0.01, 0.62, { section: "Elevation Bands" }),
      number("summitPoint", "Summit / Snow", 0.58, 1, 0.01, 0.86, { section: "Elevation Bands" }),
      number("variation", "Natural Variation", 0, 0.5, 0.01, 0.16, { section: "Surface Detail" }),
      number("macroScale", "Patch Scale", 0.05, 2, 0.01, 0.42, { section: "Surface Detail" })
    ],
    defaults: { preset: "alpine", lowPoint: 0.28, highPoint: 0.62, summitPoint: 0.86, variation: 0.16, macroScale: 0.42 },
    structuralParams: [],
    uniformSlots: () => 0,
    colorUniformSlots: () => 1,
    glslCompiler: execute("terrainGradient"),
    cpuEvaluator: execute("terrainGradient"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "slopeTint",
    label: "Slope Rock",
    category: "Colorize",
    color: "rose",
    description: "Exposes believable rock on steep faces while keeping flatter ledges and valleys tied to the incoming terrain color.",
    executionKind: "analytical",
    inputs: [colorInput("base", "Base Color")],
    outputs: [colorOutput()],
    preview: "color",
    inspector: [
      color("rockColor", "Rock Color", "#6f6b63", { section: "Rock" }),
      number("slopeStart", "Exposure Start", 0.04, 0.8, 0.01, 0.2, { section: "Rock" }),
      number("slopeEnd", "Full Exposure", 0.08, 1, 0.01, 0.56, { section: "Rock" }),
      number("strength", "Rock Amount", 0, 1, 0.01, 0.72, { section: "Rock" }),
      number("variation", "Mineral Variation", 0, 0.5, 0.01, 0.12, { section: "Surface Detail" }),
      number("scale", "Mineral Scale", 0.05, 4, 0.01, 0.78, { section: "Surface Detail" })
    ],
    defaults: { rockColor: "#6f6b63", slopeStart: 0.2, slopeEnd: 0.56, strength: 0.72, variation: 0.12, scale: 0.78 },
    structuralParams: [],
    uniformSlots: () => 0,
    colorUniformSlots: () => 1,
    glslCompiler: execute("slopeTint"),
    cpuEvaluator: execute("slopeTint"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "moistureTint",
    label: "Moisture Tint",
    category: "Colorize",
    color: "rose",
    description: "Uses the terrain climate field to introduce dry soil and damp vegetation variation at geographic scale.",
    executionKind: "analytical",
    inputs: [colorInput("base", "Base Color")],
    outputs: [colorOutput()],
    preview: "color",
    inspector: [
      color("dryColor", "Dry Tint", "#8c7458", { section: "Climate" }),
      color("wetColor", "Wet Tint", "#314a39", { section: "Climate" }),
      number("amount", "Climate Amount", 0, 1, 0.01, 0.3, { section: "Climate" }),
      number("balance", "Wet / Dry Balance", 0.1, 0.9, 0.01, 0.5, { section: "Climate" }),
      number("softness", "Transition", 0.02, 0.5, 0.01, 0.18, { section: "Climate" })
    ],
    defaults: { dryColor: "#8c7458", wetColor: "#314a39", amount: 0.3, balance: 0.5, softness: 0.18 },
    structuralParams: [],
    uniformSlots: () => 0,
    colorUniformSlots: () => 1,
    glslCompiler: execute("moistureTint"),
    cpuEvaluator: execute("moistureTint"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "colorGrade",
    label: "Color Grade",
    category: "Colorize",
    color: "rose",
    description: "Finishes the terrain albedo with restrained saturation, contrast, exposure, and warm/cool balance.",
    executionKind: "analytical",
    inputs: [colorInput("base", "Base Color")],
    outputs: [colorOutput()],
    preview: "color",
    inspector: [
      number("saturation", "Saturation", 0, 2, 0.01, 0.92, { section: "Grade" }),
      number("contrast", "Contrast", 0.5, 1.8, 0.01, 1.04, { section: "Grade" }),
      number("exposure", "Exposure", 0.5, 1.5, 0.01, 0.96, { section: "Grade" }),
      number("warmth", "Warmth", -1, 1, 0.01, 0.02, { section: "Grade" })
    ],
    defaults: { saturation: 0.92, contrast: 1.04, exposure: 0.96, warmth: 0.02 },
    structuralParams: [],
    uniformSlots: () => 0,
    colorUniformSlots: () => 1,
    glslCompiler: execute("colorGrade"),
    cpuEvaluator: execute("colorGrade"),
    terrainOnly: true,
    workspaceModes: ["terrain"]
  },
  {
    id: "terrainOutput",
    label: "Terrain Output",
    category: "Output",
    color: "output",
    description: "Connect height and optional surface color here. Unconnected height stays flat; unconnected color uses the project palette.",
    executionKind: "analytical",
    inputs: [input("height", "Height", false), colorInput("color", "Color", false), input("surface", "Surface", false, "surface")],
    outputs: [],
    inspector: [
      { key: "normalize", label: "Normalize Output", type: "boolean", default: false },
      number("outMin", "Output Min", -4, 4, 0.01, 0),
      number("outMax", "Output Max", -4, 4, 0.01, 1.35)
    ],
    defaults: { normalize: false, outMin: 0, outMax: 1.35 },
    structuralParams: [],
    uniformSlots: () => 0,
    glslCompiler: execute("terrainOutput"),
    cpuEvaluator: execute("terrainOutput"),
    hiddenFromPalette: true,
    singleton: true,
    permanent: true
  }
];
definitions.push(...SURFACE_NODE_DEFINITIONS);
const registry = new Map(definitions.map((definition) => [definition.id, Object.freeze(definition)]));
function getGraphNodeDefinition(type) {
  return registry.get(type) || null;
}
function nodeDefaults(type) {
  const definition = getGraphNodeDefinition(type);
  return definition ? structuredClone(definition.defaults) : {};
}
const GRAPH_DOCUMENT_VERSION = 4;
const TERRAIN_OUTPUT_ID = "terrain-output";
const GRAPH_MODES = Object.freeze(["noise", "terrain"]);
const uid = (prefix) => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
const graphMode = (mode, fallback = "terrain") => GRAPH_MODES.includes(mode) ? mode : fallback;
class GraphValidationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "GraphValidationError";
    this.code = code;
    this.details = details;
  }
}
function makeGraphNode(type, position = { x: 0, y: 0 }, overrides = {}) {
  const definition = getGraphNodeDefinition(type);
  if (!definition) throw new GraphValidationError("unknown-node", `Unknown terrain node type “${type}”.`);
  const id = overrides.id || (type === "terrainOutput" ? TERRAIN_OUTPUT_ID : uid("node"));
  return {
    ...overrides,
    id,
    type,
    label: overrides.label || definition.label,
    position: { x: Number(position.x) || 0, y: Number(position.y) || 0 },
    params: { ...nodeDefaults(type), ...overrides.params || {} }
  };
}
function createBlankGraph(mode = "terrain") {
  return {
    version: GRAPH_DOCUMENT_VERSION,
    mode: graphMode(mode),
    nodes: [makeGraphNode("terrainOutput", { x: 520, y: 90 })],
    edges: [],
    groups: []
  };
}
function findOutputNode(graph) {
  return graph.nodes.find((node) => node.type === "terrainOutput") || null;
}
function inputEdge(graph, nodeId, handleId) {
  return graph.edges.find((edge) => edge.target === nodeId && edge.targetHandle === handleId) || null;
}
function reachableNodeIds(graph) {
  const output2 = findOutputNode(graph);
  if (!output2) return /* @__PURE__ */ new Set();
  const incoming = /* @__PURE__ */ new Map();
  for (const edge of graph.edges) {
    if (!incoming.has(edge.target)) incoming.set(edge.target, []);
    incoming.get(edge.target).push(edge.source);
  }
  const seen = /* @__PURE__ */ new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const source of incoming.get(id) || []) visit(source);
  };
  visit(output2.id);
  return seen;
}
function topologicalSort(graph, { reachableOnly = false } = {}) {
  const allowed = reachableOnly ? reachableNodeIds(graph) : new Set(graph.nodes.map((node) => node.id));
  const indegree = new Map([...allowed].map((id) => [id, 0]));
  const outgoing = new Map([...allowed].map((id) => [id, []]));
  for (const edge of graph.edges) {
    if (!allowed.has(edge.source) || !allowed.has(edge.target)) continue;
    indegree.set(edge.target, (indegree.get(edge.target) || 0) + 1);
    outgoing.get(edge.source).push(edge.target);
  }
  const queue = graph.nodes.filter((node) => allowed.has(node.id) && indegree.get(node.id) === 0).map((node) => node.id);
  const sorted = [];
  while (queue.length) {
    const id = queue.shift();
    sorted.push(id);
    for (const target of outgoing.get(id) || []) {
      indegree.set(target, indegree.get(target) - 1);
      if (indegree.get(target) === 0) queue.push(target);
    }
  }
  if (sorted.length !== allowed.size) throw new GraphValidationError("cycle", "Terrain graphs cannot contain cycles.");
  return sorted;
}
function graphCapacity(graph) {
  const reachable = reachableNodeIds(graph);
  return graph.nodes.reduce((sum, node) => {
    if (!reachable.has(node.id)) return sum;
    return sum + (getGraphNodeDefinition(node.type)?.uniformSlots?.(node) || 0);
  }, 0);
}
function graphColorCapacity(graph) {
  const reachable = reachableNodeIds(graph);
  return graph.nodes.reduce((sum, node) => {
    if (!reachable.has(node.id)) return sum;
    return sum + (getGraphNodeDefinition(node.type)?.colorUniformSlots?.(node) || 0);
  }, 0);
}
function validateGraph(graph, { requireInputs = true, enforceCapacity = true } = {}) {
  const diagnostics = [];
  const nodes = /* @__PURE__ */ new Map();
  let outputCount = 0;
  for (const node of graph?.nodes || []) {
    const definition = getGraphNodeDefinition(node.type);
    if (!definition) diagnostics.push({ code: "unknown-node", nodeId: node.id, message: `Unknown node “${node.type}”.` });
    if (nodes.has(node.id)) diagnostics.push({ code: "duplicate-node-id", nodeId: node.id, message: `Duplicate node id “${node.id}”.` });
    nodes.set(node.id, node);
    if (node.type === "terrainOutput") outputCount++;
  }
  if (outputCount !== 1) diagnostics.push({ code: "duplicate-output", message: "A graph must contain exactly one Terrain Output." });
  const incoming = /* @__PURE__ */ new Set();
  for (const edge of graph?.edges || []) {
    const source = nodes.get(edge.source), target = nodes.get(edge.target);
    if (!source || !target) {
      diagnostics.push({ code: "dangling-edge", edgeId: edge.id, message: "A connection references a missing node." });
      continue;
    }
    if (source.id === target.id) diagnostics.push({ code: "self-link", edgeId: edge.id, message: "A node cannot connect to itself." });
    const sourcePort = getGraphNodeDefinition(source.type)?.outputs.find((port) => port.id === edge.sourceHandle);
    const targetPort = getGraphNodeDefinition(target.type)?.inputs.find((port) => port.id === edge.targetHandle);
    if (!sourcePort || !targetPort || sourcePort.type !== targetPort.type || edge.type !== targetPort.type) {
      diagnostics.push({ code: "incompatible-port", edgeId: edge.id, message: "These ports are not compatible." });
    }
    const inputKey = `${edge.target}:${edge.targetHandle}`;
    if (incoming.has(inputKey)) diagnostics.push({ code: "multiple-input", edgeId: edge.id, message: "An input accepts only one connection." });
    incoming.add(inputKey);
  }
  try {
    topologicalSort(graph);
  } catch (error) {
    diagnostics.push({ code: "cycle", message: error.message });
  }
  if (requireInputs) {
    const reachable = reachableNodeIds(graph);
    for (const node of graph?.nodes || []) {
      if (!reachable.has(node.id)) continue;
      for (const port of getGraphNodeDefinition(node.type)?.inputs || []) {
        if (port.required && !inputEdge(graph, node.id, port.id)) diagnostics.push({ code: "missing-input", nodeId: node.id, portId: port.id, message: `${node.label || node.type} requires ${port.label}.` });
      }
    }
  }
  if (enforceCapacity) {
    const capacity = graphCapacity(graph);
    if (capacity > GRAPH_CAPACITY) diagnostics.push({ code: "capacity", message: `This graph needs ${capacity} parameter slots; the realtime limit is ${GRAPH_CAPACITY}.` });
    const colorCapacity = graphColorCapacity(graph);
    if (colorCapacity > GRAPH_COLOR_CAPACITY) diagnostics.push({ code: "color-capacity", message: `This graph needs ${colorCapacity} color slots; the realtime limit is ${GRAPH_COLOR_CAPACITY}.` });
  }
  return { ok: diagnostics.length === 0, diagnostics };
}
const GRAPH_FUNCTIONS_MARKER = "/*__TERRAIN_GRAPH_FUNCTIONS__*/";
const GRAPH_BODY_MARKER = "/*__TERRAIN_GRAPH_BODY__*/";
const GRAPH_COLOR_FUNCTIONS_MARKER = "/*__TERRAIN_GRAPH_COLOR_FUNCTIONS__*/";
const SHADER_SOURCE_CACHE_LIMIT = 32;
const shaderSourceCache = /* @__PURE__ */ new Map();
function cacheShaderSource(sig, source) {
  if (shaderSourceCache.has(sig)) shaderSourceCache.delete(sig);
  shaderSourceCache.set(sig, source);
  if (shaderSourceCache.size > SHADER_SOURCE_CACHE_LIMIT) {
    shaderSourceCache.delete(shaderSourceCache.keys().next().value);
  }
  return source;
}
const vec4 = () => [0, 0, 0, 0];
const safe = (id) => `graph_${String(id).replace(/[^a-zA-Z0-9_]/g, "_")}`;
const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const glsl = (value) => `${num(value).toFixed(6)}`;
const MOUNTAIN_STYLE_TUNING = {
  basic: { ridge: 0.76, valley: 0.62, detail: 0.68, strata: 0, cell: 0.88, envelope: 1, roughness: 0.48 },
  eroded: { ridge: 0.94, valley: 1.18, detail: 0.62, strata: 0, cell: 1.02, envelope: 0.92, roughness: 0.44 },
  old: { ridge: 0.56, valley: 0.76, detail: 0.38, strata: 0.012, cell: 0.8, envelope: 1.18, roughness: 0.34 },
  alpine: { ridge: 1.16, valley: 1.04, detail: 1, strata: 0, cell: 1.12, envelope: 0.78, roughness: 0.62 },
  strata: { ridge: 0.84, valley: 0.8, detail: 0.7, strata: 0.052, cell: 0.94, envelope: 0.94, roughness: 0.48 }
};
const MOUNTAIN_BULK_TUNING = {
  low: { radius: 1.02, mass: 0.88, spread: 0.62 },
  medium: { radius: 1.25, mass: 1, spread: 0.78 },
  high: { radius: 1.48, mass: 1.14, spread: 0.94 }
};
const CANYON_STYLE_TUNING = {
  classic: { erosion: 0.18, strata: 0, sharpness: 1.05 },
  eroded: { erosion: 0.72, strata: 0.05, sharpness: 0.92 },
  eroded2: { erosion: 1, strata: 0.08, sharpness: 0.84 },
  strata: { erosion: 0.28, strata: 0.9, sharpness: 1.12 },
  both: { erosion: 0.82, strata: 0.72, sharpness: 0.94 }
};
const AMOUNT_TUNING = { none: 0, low: 0.28, medium: 0.58, high: 0.92 };
const DUNE_TYPE_INDEX = { transverse: 0, barchan: 1, seif: 2, star: 3 };
function mountainStyle(node) {
  const legacy = { weathered: "old" }[node.params.formation] || node.params.formation;
  const requested = node.params.style;
  const migrated = requested || legacy || "alpine";
  return { key: MOUNTAIN_STYLE_TUNING[migrated] ? migrated : "alpine", ...MOUNTAIN_STYLE_TUNING[migrated] || MOUNTAIN_STYLE_TUNING.alpine };
}
function mountainBulk(node) {
  const key = MOUNTAIN_BULK_TUNING[node.params.bulk] ? node.params.bulk : "medium";
  return { key, ...MOUNTAIN_BULK_TUNING[key] };
}
function mountainParams(node) {
  const style = mountainStyle(node), bulk = mountainBulk(node);
  const reduced = node.params.reduceDetails === true || num(node.params.reduceDetails) > 0.5;
  return {
    style,
    bulk,
    reduced,
    radius: Math.max(num(node.params.radius, bulk.radius), 1e-3),
    sharpness: Math.max(num(node.params.sharpness, style.envelope), 0.01),
    roughness: num(node.params.roughness, style.roughness) * (reduced ? 0.24 : 1),
    ridgeStrength: num(node.params.ridgeStrength, 0.96),
    valleyDepth: num(node.params.valleyDepth, 0.78),
    foothills: num(node.params.foothills, 0.36),
    peakSpread: num(node.params.peakSpread, bulk.spread),
    persistence: num(node.params.persistence, 0.5),
    lacunarity: num(node.params.lacunarity, 2.03),
    x: num(node.params.x),
    y: num(node.params.y)
  };
}
function canyonStyle(node) {
  const key = CANYON_STYLE_TUNING[node.params.style] ? node.params.style : "both";
  return { key, ...CANYON_STYLE_TUNING[key] };
}
function amountValue(value, fallback = "medium") {
  return AMOUNT_TUNING[value] ?? AMOUNT_TUNING[fallback];
}
function duneTypeIndex(node) {
  return DUNE_TYPE_INDEX[node.params.duneType] ?? DUNE_TYPE_INDEX.barchan;
}
function thermalParams(node) {
  const hasAngle = Number.isFinite(Number(node.params.talusAngle));
  return {
    duration: Math.max(num(node.params.duration, node.params.iterations ?? 12), 1),
    featureScale: Math.max(num(node.params.featureScale, node.params.radius ?? 30), 1),
    talus: Math.max(hasAngle ? num(node.params.talusAngle, 35) / 500 : num(node.params.talus, 0.07), 1e-4),
    anisotropy: Math.max(0, Math.min(1, num(node.params.anisotropy, 0.16))),
    settling: Math.max(0, Math.min(1, num(node.params.settling, node.params.deposition ?? 0.72))),
    sedimentRemoval: Math.max(0, Math.min(1, num(node.params.sedimentRemoval, 0.18)))
  };
}
function emptyPack() {
  return {
    strength: new Array(12).fill(0),
    scale: new Array(12).fill(1),
    seed: new Array(12).fill(0),
    paramsA: Array.from({ length: 12 }, vec4),
    paramsB: Array.from({ length: 12 }, vec4),
    maskA: Array.from({ length: 12 }, vec4),
    maskB: Array.from({ length: 12 }, vec4),
    maskC: Array.from({ length: 12 }, vec4),
    colorA: Array.from({ length: 8 }, vec4),
    colorB: Array.from({ length: 8 }, vec4),
    colorC: Array.from({ length: 8 }, vec4),
    colorD: Array.from({ length: 8 }, vec4),
    colorParams: Array.from({ length: 8 }, vec4)
  };
}
function rgb(value, fallback = "#808080") {
  const raw = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return [
    parseInt(raw.slice(1, 3), 16) / 255,
    parseInt(raw.slice(3, 5), 16) / 255,
    parseInt(raw.slice(5, 7), 16) / 255
  ];
}
function sourceLayer(node) {
  const definition = getGraphNodeDefinition(node.type);
  const seedKey = definition?.seedParam || "seedOffset";
  return {
    id: node.id,
    type: definition.noiseType,
    enabled: true,
    name: node.label,
    blendMode: "replace",
    strength: num(node.params.strength, 1),
    opacity: 1,
    seedOffset: num(node.params[seedKey]),
    params: { ...node.params },
    masks: []
  };
}
function glslFbm(name, expression, octaves, persistence = "0.5", lacunarity = "2.0") {
  return `float ${name}=0.0;
  { float amp=0.5, norm=0.0; vec2 q=${expression};
    for(int i=0;i<${octaves};i++){ ${name}+=amp*vnoise(q); norm+=amp; amp*=${persistence}; q=ROT2*q*${lacunarity}; }
    ${name}/=max(norm,1e-4); }`;
}
function sourceFunction(node, slot) {
  const layer = sourceLayer(node);
  const def = getNoiseType(layer.type);
  return `float ${safe(node.id)}(vec2 xz, Climate c) {
  float scale = uLayerScale[${slot}];
  float eff = uLayerStrength[${slot}];
  float seed = uLayerSeed[${slot}];
  vec4 pa = uLayerParamsA[${slot}];
  vec4 pb = uLayerParamsB[${slot}];
  vec2 P = (xz * uFrequency + uSeedOffset) * scale + vec2(seed, seed * 1.7 + 3.1);
  float val = 0.0;
  ${def.body2d(layer)}
  return val * eff;
}`;
}
function currentTerrainFunction(node) {
  const stack = migrateStack(node.params?.stack);
  const generated = generateStackGLSL(stack);
  return `float ${safe(node.id)}(vec2 xz, Climate c) {
  vec2 pw = xz * uFrequency + uSeedOffset;
  float h = 0.0;
  ${generated.body2d}
  return h;
}`;
}
function upstream(graph, node, port) {
  const edge = inputEdge(graph, node.id, port);
  return edge ? safe(edge.source) : null;
}
function nodeFunction(graph, node, slot) {
  const fn = safe(node.id);
  const a = upstream(graph, node, "a");
  const b = upstream(graph, node, "b");
  const source = upstream(graph, node, "source");
  const sample = (port) => {
    const parent = upstream(graph, node, port);
    return parent ? `${parent}(xz, c)` : "0.0";
  };
  const definition = getGraphNodeDefinition(node.type);
  const compiler = {
    currentTerrain: () => currentTerrainFunction(node),
    classicTerrain: () => `float ${fn}(vec2 xz, Climate c) { return legacyShape2D(xz, c); }`,
    source: () => sourceFunction(node, slot),
    mountain: () => {
      const { style, bulk, reduced } = mountainParams(node);
      const cellularHelper = reduced ? "" : `void ${fn}_cellular(vec2 p, float seed, out float cellF1, out float cellF2) {
  vec2 base=floor(p), local=fract(p); cellF1=1e6; cellF2=1e6;
  for(int iy=-1;iy<=1;iy++) { for(int ix=-1;ix<=1;ix++) {
    vec2 lattice=base+vec2(float(ix),float(iy));
    vec2 jitter=vec2(hash12(lattice+vec2(seed*0.071+11.3,seed*0.037+29.1)),hash12(lattice+vec2(-seed*0.043+47.7,seed*0.059+3.9)));
    vec2 delta=vec2(float(ix),float(iy))+mix(vec2(0.5),jitter,0.82)-local;
    float distance2=dot(delta,delta);
    if(distance2<cellF1){cellF2=cellF1;cellF1=distance2;}else if(distance2<cellF2){cellF2=distance2;}
  } }
}`;
      const cellularFields = reduced ? `// reduced-details fast path: broad cellular character without the 3x3 Worley stencil
  vec2 reducedCellP=q/max(radius*0.68,0.001)*${glsl(style.cell)};
  float reducedCellA=vnoise(reducedCellP+vec2(seed*0.071+11.3,seed*0.037+29.1));
  float reducedCellB=vnoise(ROT2*reducedCellP*0.83+vec2(-seed*0.043+47.7,seed*0.059+3.9));
  float cellCenter=pow(max(1.0-abs(reducedCellA*2.0-1.0),0.0),0.72);
  float cellBorder=pow(max(1.0-abs(reducedCellB*2.0-1.0),0.0),1.65);` : `float cellF1,cellF2;
  ${fn}_cellular(q/max(radius*0.68,0.001)*${glsl(style.cell)},seed,cellF1,cellF2);
  float cellCenter=exp(-cellF1*2.35);
  float cellBorder=1.0-smoothstep(0.035,0.31,sqrt(max(cellF2,0.0))-sqrt(max(cellF1,0.0)));`;
      const detailField = reduced ? "float detail=mix(structure,macro,0.38);" : glslFbm("detail", "q*5.4+vec2(seed*0.191+7.1,seed*0.061+31.7)", 3, "pb.x", "pb.y");
      const macroOctaves = reduced ? 2 : 3;
      const structureOctaves = reduced ? 2 : 5;
      return `${cellularHelper}

float ${fn}(vec2 xz, Climate c) {
  float height=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}], pc=uLayerMaskA[${slot}];
  vec2 p=xz*uFrequency*scale-vec2(pa.z,pa.w)*2.0;
  float radius=max(pa.x,0.001), turn=seed*0.0137+0.73;
  vec2 dir=vec2(cos(turn),sin(turn)), side=vec2(-dir.y,dir.x);
  vec2 q=vec2(dot(p,dir),dot(p,side));
  float warpA=(vnoise(q*0.61+vec2(seed*0.17,seed*0.037))-0.5)*2.0;
  float warpB=(vnoise(q*0.49+vec2(seed*0.019+17.3,-seed*0.041+8.7))-0.5)*2.0;
  q+=vec2(warpA*radius*0.31,warpB*radius*0.25);
  float irregularEdge=(vnoise(q*0.72+vec2(seed*0.11,seed*0.29+37.0))-0.5)*0.22;
  float radial=length(vec2(q.x/(radius*1.08),q.y/(radius*0.9)))+irregularEdge;
  float envelope=pow(max(1.0-smoothstep(0.68,1.24,radial),0.0),max(pc.z,0.2));
  float spread=clamp(pc.y,0.15,1.25);
  vec2 d0=vec2((q.x+radius*0.12*spread)/(radius*0.7),(q.y-radius*0.03*spread)/(radius*0.56));
  vec2 d1=vec2((q.x-radius*0.46*spread)/(radius*0.5),(q.y+radius*0.26*spread)/(radius*0.4));
  vec2 d2=vec2((q.x+radius*0.39*spread)/(radius*0.43),(q.y-radius*0.37*spread)/(radius*0.36));
  float peak0=exp(-pow(length(d0),1.46));
  float peak1=0.82*exp(-pow(length(d1),1.58));
  float peak2=0.7*exp(-pow(length(d2),1.64));
  float saddle=0.48*exp(-pow(length(vec2(q.x/(radius*0.92),(q.y+radius*0.08)/(radius*0.38))),1.72));
  ${glslFbm("macro", "q*0.83+vec2(seed*0.073,seed*0.111+19.7)", macroOctaves, "0.55", "2.03")}
  float massif=pow(max(max(peak0,peak1),max(peak2,saddle)),0.82)*mix(0.74,1.27,macro)*${glsl(bulk.mass)};
  ${cellularFields}
  ${glslFbm("structure", "q*1.72+vec2(seed*0.1,seed*0.17+3.1)", structureOctaves, "pb.x", "pb.y")}
  float fractured=pow(max(1.0-abs(structure*2.0-1.0),0.0),0.78);
  float ridgeNetwork=pow(clamp(cellCenter*0.53+fractured*0.62,0.0,1.0),1.28);
  float drainageNetwork=pow(clamp(cellBorder*(0.58+0.42*(1.0-structure)),0.0,1.0),2.15);
  float body=envelope*(0.1+0.9*massif);
  body*=0.54+ridgeNetwork*pb.z*0.72*${glsl(style.ridge)};
  body+=ridgeNetwork*pb.z*${glsl(style.ridge)}*envelope*(0.035+0.13*massif)*smoothstep(0.08,0.94,radial);
  body-=drainageNetwork*pb.w*${glsl(style.valley)}*body*smoothstep(0.12,1.02,radial)*0.36;
  float foothillGate=smoothstep(0.46,0.96,radial)*(1.0-smoothstep(1.0,1.23,radial));
  float foothillRidges=pow(max(1.0-abs(macro*2.0-1.0),0.0),1.7);
  body+=envelope*foothillGate*pc.x*(0.035+foothillRidges*0.1);
  ${detailField}
  float surfaceGate=envelope*smoothstep(0.04,0.82,max(body,0.0));
  body+=(detail-0.5)*pa.y*${glsl(style.detail)}*(0.035+0.12*fractured)*surfaceGate;
  float brokenStrata=sin((body*11.0+dot(q,vec2(0.22,-0.13))+(structure-0.5)*0.9)*6.2831853);
  body+=brokenStrata*pa.y*${glsl(style.strata)}*surfaceGate*smoothstep(0.3,0.72,macro);
  return height*max(body,0.0);
}`;
    },
    mountainRange: () => {
      const oct = Math.max(1, Math.min(8, Math.round(num(node.params.octaves, 6))));
      return `float ${fn}(vec2 xz, Climate c) {
  float height=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale;
  vec2 dir=vec2(cos(pa.x),sin(pa.x)), side=vec2(-dir.y,dir.x);
  float along=dot(p,dir), across=dot(p,side);
  across+=(vnoise(vec2(along*1.25+seed,seed*0.37))-0.5)*pb.x;
  float envelope=exp(-pow(abs(across)/max(pa.y,0.01),2.0))*exp(-pow(abs(along)/max(pa.z,0.01),4.0));
  ${glslFbm("detail", "vec2(along*0.75,across*3.2)+vec2(seed,seed*1.7+3.1)", oct, "pb.y", "pb.z")}
  float ridge=pow(max(1.0-abs(detail*2.0-1.0),0.0),max(pa.w,0.01));
  return height*envelope*mix(0.42,1.18,ridge);
}`;
    },
    ridge: () => {
      const oct = Math.max(1, Math.min(8, Math.round(num(node.params.octaves, 5))));
      return `float ${fn}(vec2 xz, Climate c) {
  float height=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale;
  vec2 dir=vec2(cos(pa.x),sin(pa.x)), side=vec2(-dir.y,dir.x);
  float along=dot(p,dir), across=dot(p,side);
  float bend=(vnoise(vec2(along*max(pa.w,0.01)+seed,seed*0.41))-0.5)*pb.x;
  float crest=exp(-pow(abs(across+bend)/max(pa.y,0.01),max(pa.z,0.5)));
  ${glslFbm("detail", "p*3.0+vec2(seed,seed*1.7+3.1)", oct, "pb.y", "pb.z")}
  return height*crest*mix(0.62,1.18,detail);
}`;
    },
    island: () => {
      const oct = Math.max(1, Math.min(8, Math.round(num(node.params.octaves, 6))));
      return `float ${fn}(vec2 xz, Climate c) {
  float height=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale;
  float radius=max(pa.x,0.01), coast=clamp(pa.y,0.01,0.95);
  float mask=1.0-smoothstep(radius*(1.0-coast),radius,length(p));
  ${glslFbm("detail", "p*1.85+vec2(seed,seed*1.7+3.1)", oct, "pb.x", "pb.y")}
  float interior=mix(1.0,pa.z+(1.0-pa.z)*detail,clamp(pa.w,0.0,1.0));
  return height*mask*max(interior,0.0);
}`;
    },
    singleCrater: () => {
      const oct = Math.max(1, Math.min(8, Math.round(num(node.params.octaves, 4))));
      return `float ${fn}(vec2 xz, Climate c) {
  float depth=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}];
  vec2 p=xz*uFrequency*scale;
  float r=length(p)/max(pa.x,0.01);
  float bowl=-pow(max(1.0-r,0.0),1.65);
  float rim=pa.y*exp(-pow((r-1.0)/max(pa.z,0.01),2.0));
  ${glslFbm("damage", "p*4.0+vec2(seed,seed*1.7+3.1)", oct)}
  float breakup=(damage-0.5)*pa.w*(1.0-smoothstep(1.0,1.4,r));
  return depth*(bowl+rim+breakup);
}`;
    },
    canyonDomain: () => `CanyonDomain ${fn}(vec2 xz, Climate c) {
  return canyonDomain(xz * (uLayerScale[${slot}] / max(2.0 * uBoardHalf, 1.0)), uLayerParamsA[${slot}].xy);
}`,
    mainWash: () => `CanyonChannel ${fn}(vec2 xz, Climate c) {
  return canyonMainWash(${sample("domain")}, uLayerParamsA[${slot}].x, uLayerParamsA[${slot}].y);
}`,
    tributaryChannels: () => `CanyonChannel ${fn}(vec2 xz, Climate c) {
  return canyonTributaries(${sample("channel")}, uLayerParamsA[${slot}].x, uLayerParamsA[${slot}].y);
}`,
    basinHeadwall: () => `float ${fn}(vec2 xz, Climate c) {
  return canyonHeadwall(${sample("domain")}, uLayerParamsA[${slot}].x, uLayerParamsA[${slot}].y);
}`,
    basinRelief: () => `#ifndef GRAPH_CANYON_RELIEF
#define GRAPH_CANYON_RELIEF
#endif
float ${fn}(vec2 xz, Climate c) {
  return canyonBasinRelief(${sample("channel")}, ${sample("headwall")}, uLayerParamsA[${slot}].x, uLayerParamsA[${slot}].y)
    * uLayerStrength[${slot}] / max(uHeightScale, 1.0);
}`,
    dryCanyon: () => `#ifndef GRAPH_CANYON_RELIEF
#define GRAPH_CANYON_RELIEF
#endif
float ${fn}(vec2 xz, Climate c) {
  vec4 p = uLayerParamsA[${slot}];
  vec2 uv = xz * (uLayerScale[${slot}] / max(2.0 * uBoardHalf, 1.0));
  return dryCanyonHeight(uv, p.xy, p.z, p.w) * uLayerStrength[${slot}] / max(uHeightScale, 1.0);
}`,
    canyon: () => {
      const style = canyonStyle(node);
      return `float ${fn}(vec2 xz, Climate c) {
  float depth=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale;
  float turn=seed*0.0131+0.57;
  vec2 dir=vec2(cos(turn),sin(turn)), side=vec2(-dir.y,dir.x);
  float along=dot(p,dir), across=dot(p,side);
  float macroBend=(vnoise(vec2(along*0.31+seed*0.07,seed*0.17+19.0))-0.5)*2.0;
  float secondaryBend=(vnoise(vec2(along*0.83-seed*0.03,seed*0.11+73.0))-0.5)*2.0;
  across+=macroBend*pa.w+secondaryBend*pb.y*0.22;
  float slotWidth=max(pa.x,0.025), valleyWidth=max(slotWidth*pa.y+0.16,slotWidth*1.4);
  float distanceToRiver=abs(across);
  float slot=exp(-pow(distanceToRiver/slotWidth,2.0));
  float valley=exp(-pow(distanceToRiver/valleyWidth,1.45));
  float branchWarp=(vnoise(vec2(along*0.67+seed*0.19,seed*0.23+41.0))-0.5)*pb.y*0.42;
  float tributaryA=exp(-pow(abs(across+along*0.46-0.68+branchWarp)/max(slotWidth*0.72,0.025),2.0))*smoothstep(-2.2,-0.15,along)*(1.0-smoothstep(0.42,1.15,along));
  float tributaryB=exp(-pow(abs(across-along*0.38+0.72-branchWarp)/max(slotWidth*0.62,0.025),2.0))*smoothstep(-1.5,0.1,along)*(1.0-smoothstep(0.55,1.35,along));
  float tributaries=max(tributaryA,tributaryB)*pb.x;
  ${glslFbm("plateauNoise", "p*0.38+vec2(seed*0.07,seed*0.13+11.0)", 3, "0.54", "2.03")}
  ${glslFbm("wallNoise", "vec2(along*1.15,across*3.2)+vec2(seed*0.17,seed*0.29+7.0)", 4, "0.5", "2.08")}
  float plateau=mix(0.78,0.58+plateauNoise*0.48,clamp(pa.z,0.0,1.0));
  float wallZone=valley*(1.0-slot);
  float erodedRibs=pow(max(1.0-abs(wallNoise*2.0-1.0),0.0),1.55);
  float carved=slot*0.68+valley*0.38+tributaries*0.36;
  float h=plateau-depth*carved;
  h-=wallZone*(erodedRibs-0.42)*depth*pb.x*${glsl(style.erosion)}*0.16;
  float strataWave=sin((h*12.0+along*0.34+(wallNoise-0.5)*1.4)*6.2831853);
  h+=strataWave*wallZone*depth*${glsl(style.strata)}*(0.022+pb.z*0.018);
  float shoulder=pow(max(1.0-valley,0.0),${glsl(style.sharpness)});
  h+=shoulder*(plateauNoise-0.5)*0.08*pb.z;
  return h;
}`;
    },
    duneSea: () => {
      const type = duneTypeIndex(node);
      const typeExpression = [
        "duneA",
        "duneA*mix(0.72,1.08,0.5+0.5*sin(along*0.62+macro*3.0))",
        "max(duneA*0.82,duneB*0.72)",
        "max(duneA,max(duneB*0.78,duneC*0.64))"
      ][type];
      return `float ${fn}(vec2 xz, Climate c) {
  float height=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale;
  vec2 dir=vec2(cos(pa.x),sin(pa.x)), side=vec2(-dir.y,dir.x);
  float along=dot(p,dir), across=dot(p,side);
  ${glslFbm("macro", "p*0.21+vec2(seed*0.11,seed*0.17+31.0)", 3, "0.54", "2.03")}
  ${glslFbm("chaosField", "p*0.54+vec2(seed*0.07+17.0,seed*0.19+5.0)", 3, "0.5", "2.11")}
  float phase=across*3.25+(chaosField-0.5)*pa.w*4.8+sin(along*0.38+macro*2.7)*pa.w*1.3;
  float waveA=0.5+0.5*sin(phase);
  float duneA=pow(smoothstep(0.04,mix(0.88,0.48,pa.y),waveA),max(pa.z,0.3));
  float phaseB=(across*0.72+along*0.58)*3.05+(chaosField-0.5)*pa.w*4.1+1.7;
  float duneB=pow(smoothstep(0.05,mix(0.9,0.52,pa.y),0.5+0.5*sin(phaseB)),max(pa.z*0.86,0.3));
  float phaseC=(across*0.55-along*0.74)*2.82+(macro-0.5)*pa.w*3.6+4.1;
  float duneC=pow(smoothstep(0.05,mix(0.9,0.54,pa.y),0.5+0.5*sin(phaseC)),max(pa.z*0.78,0.3));
  float dune=${typeExpression};
  float slipFace=pow(max(dune,0.0),mix(0.72,1.8,clamp(1.0-pa.y,0.0,1.0)));
  float undulation=(macro-0.5)*pb.x*0.24;
  float ripple=sin(across*24.0+along*0.9+(chaosField-0.5)*5.0)*0.012*(0.28+0.72*dune);
  float windShadow=smoothstep(0.18,0.82,chaosField)*pa.w*0.045;
  // A raised sand sheet keeps troughs continuous and avoids the zero-height
  // walls that made the old template look like clipped mountain ribbons.
  return height*max(0.12+undulation+slipFace*0.56+ripple-windShadow,0.055);
}`;
    },
    domainWarp: () => {
      const oct = Math.max(1, Math.min(6, Math.round(num(node.params.octaves, 4))));
      return `float ${fn}(vec2 xz, Climate c) {
  float scale=uLayerScale[${slot}], eff=uLayerStrength[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}];
  vec2 pw = xz * uFrequency + uSeedOffset + vec2(seed, seed * 1.7 + 3.1);
  vec2 WP = pw * scale;
  vec2 perturb=vec2(vnoise(WP*0.47+vec2(19.1,73.7)),vnoise(WP*0.47+vec2(91.3,7.9)))-0.5;
  WP+=perturb*pa.x;
  float wx = 0.0, wz = 0.0;
  { float amp = 0.5, norm = 0.0; vec2 q = WP + vec2(13.7, 41.3); for (int i=0;i<${oct};i++){ wx += amp*vnoise(q); norm+=amp; amp*=pa.y; q=ROT2*q*2.0; } wx/=max(norm,1e-4); }
  { float amp = 0.5, norm = 0.0; vec2 q = WP + vec2(87.2, 9.1); for (int i=0;i<${oct};i++){ wz += amp*vnoise(q); norm+=amp; amp*=pa.y; q=ROT2*q*2.0; } wz/=max(norm,1e-4); }
  vec2 warped = pw + (vec2(wx,wz)-0.5)*eff;
  vec2 warpedXZ = (warped - uSeedOffset - vec2(seed, seed * 1.7 + 3.1)) / max(uFrequency, 1e-6);
  return ${source}(warpedXZ, climateAt(warped));
}`;
    },
    shaper: () => {
      return `float ${fn}(vec2 xz, Climate c) {
  float strength=uLayerStrength[${slot}], bodyScale=max(uLayerScale[${slot}]*0.01,0.05);
  vec4 pa=uLayerParamsA[${slot}];
  float h=${source}(xz,c);
  float exponent=pa.x>=0.0?mix(1.0,0.58,pa.x):mix(1.0,1.68,-pa.x);
  float shapedBody=sign(h)*pow(max(abs(h)/bodyScale,1e-6),exponent)*bodyScale;
  float preservedDetail=mix(shapedBody,h+(shapedBody-h)*0.45,clamp(pa.y,0.0,1.0));
  return mix(h,preservedDetail,clamp(strength,0.0,1.0));
}`;
    },
    riverCarve: () => {
      return `float ${fn}(vec2 xz, Climate c) {
  float depth=uLayerStrength[${slot}], width=max(uLayerScale[${slot}],0.02), seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  float h=${source}(xz,c);
  vec2 p=xz*uFrequency;
  vec2 dir=vec2(cos(pb.x),sin(pb.x)), side=vec2(-dir.y,dir.x);
  float along=dot(p,dir), across=dot(p,side);
  float bend=(vnoise(vec2(along*0.42+seed*0.13,seed*0.19+17.0))-0.5)*2.0*pb.y;
  bend+=sin(along*0.51+seed*0.07)*pb.y*0.18;
  float riverX=across+bend;
  float channel=exp(-pow(abs(riverX)/width,2.0));
  float valleyWidth=max(width*pa.y+0.16,width*1.8);
  float floodplain=exp(-pow(abs(riverX)/valleyWidth,1.55));
  float branchNoise=(vnoise(vec2(along*0.71+seed*0.23,seed*0.31+61.0))-0.5)*pb.y*0.32;
  float tribA=exp(-pow(abs(riverX+along*0.43-0.68+branchNoise)/max(width*0.7,0.02),2.0))*smoothstep(-2.4,-0.25,along)*(1.0-smoothstep(0.35,1.25,along));
  float tribB=exp(-pow(abs(riverX-along*0.36+0.74-branchNoise)/max(width*0.64,0.02),2.0))*smoothstep(-1.8,-0.05,along)*(1.0-smoothstep(0.5,1.45,along));
  float tribC=exp(-pow(abs(riverX+along*0.24+0.92+branchNoise)/max(width*0.52,0.02),2.0))*smoothstep(-2.0,-0.35,along)*(1.0-smoothstep(0.1,0.9,along));
  float activeB=smoothstep(2.0,3.0,pa.w), activeC=smoothstep(4.0,5.0,pa.w);
  float tributaries=max(tribA,max(tribB*activeB,tribC*activeC))*clamp(pa.z,0.0,2.0);
  float tributaryValley=pow(clamp(tributaries,0.0,1.0),0.34);
  float waterway=max(channel,tributaries);
  float valleyMask=max(floodplain,tributaryValley*0.52);
  float downcut=clamp(pa.x,0.0,2.0);
  float channelCut=depth*waterway*(0.62+downcut*0.46);
  float valleyCut=depth*valleyMask*downcut*0.16;
  float bank=exp(-pow((abs(riverX)-width*2.1)/max(width*1.25,0.03),2.0))*(1.0-channel)*depth*0.045;
  return h-channelCut-valleyCut+bank;
}`;
    },
    combine: () => {
      const operation = node.params.operation || "add";
      const statement = operation === "mix" ? `h = mix(h, rhs, clamp(uLayerParamsA[${slot}].x, 0.0, 1.0));` : blendGlslStmt(operation, "h", "rhs");
      return `float ${fn}(vec2 xz, Climate c) { float h=${a}(xz,c); float rhs=${b}(xz,c); ${statement} return h; }`;
    },
    math: () => {
      const p = `uLayerParamsA[${slot}]`;
      const expressions = {
        add: `h + ${p}.x`,
        subtract: `h - ${p}.x`,
        multiply: `h * ${p}.x`,
        divide: `h / (abs(${p}.x)<1e-4?1e-4:${p}.x)`,
        power: `pow(max(abs(h),1e-6), ${p}.x) * sign(h)`,
        absolute: "abs(h)",
        negate: "-h",
        invert: "1.0-h",
        clamp: `clamp(h, min(${p}.y,${p}.z), max(${p}.y,${p}.z))`
      };
      return `float ${fn}(vec2 xz, Climate c) { float h=${source}(xz,c); return ${expressions[node.params.operation] || expressions.multiply}; }`;
    },
    remap: () => {
      const p = `uLayerParamsA[${slot}]`;
      const t = `(h-${p}.x)/max(${p}.y-${p}.x,1e-6)`;
      return `float ${fn}(vec2 xz, Climate c) { float h=${source}(xz,c); float t=${node.params.clamp === false ? t : `clamp(${t},0.0,1.0)`}; return mix(${p}.z,${p}.w,t); }`;
    },
    terrace: () => {
      const p = `uLayerParamsA[${slot}]`;
      return `float ${fn}(vec2 xz, Climate c) { float h=${source}(xz,c); float steps=max(${p}.x,1.0); float t=h*steps; float s=smoothstep(0.5-${p}.y*0.5,0.5+${p}.y*0.5,fract(t)); float terr=(floor(t)+s)/steps; return mix(h,terr,clamp(${p}.z,0.0,1.0)); }`;
    },
    stratify: () => {
      const oct = Math.max(1, Math.min(6, Math.round(num(node.params.octaves, 4))));
      return `float ${fn}(vec2 xz, Climate c) {
  float h=${source}(xz,c), intensity=uLayerStrength[${slot}], spacing=max(uLayerScale[${slot}],0.002), seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}];
  vec2 p=xz*uFrequency;
  vec2 direction=vec2(cos(pa.z),sin(pa.z));
  ${glslFbm("broken", "p*2.35+vec2(seed*0.13,seed*0.19+31.0)", oct, "0.52", "2.07")}
  float zones=vnoise(p*0.43+vec2(seed*0.031+71.0,seed*0.047+9.0));
  float phase=(h+dot(p,direction)*pa.y*0.34+(broken-0.5)*spacing*2.2)/spacing;
  float wave=sin(phase*6.2831853)+sin(phase*12.5663706+broken*2.7)*0.28;
  wave=clamp(wave/1.28,-1.0,1.0);
  float profile=sign(wave)*pow(max(abs(wave),1e-5),mix(1.72,0.42,clamp(pa.x,0.0,1.0)));
  float localZone=smoothstep(0.28,0.72,zones)*smoothstep(0.08,0.58,broken);
  float elevationGate=smoothstep(0.025,0.28,abs(h));
  float layered=h+profile*intensity*spacing*0.54*localZone*elevationGate;
  return max(layered,min(h,0.0));
}`;
    },
    geologyDetail: () => {
      const oct = Math.max(2, Math.min(7, Math.round(num(node.params.octaves, 5))));
      return `float ${fn}(vec2 xz, Climate c) {
  float h=${source}(xz,c), strength=uLayerStrength[${slot}], scale=uLayerScale[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  vec2 p=xz*uFrequency*scale+vec2(seed,seed*1.7+3.1);
  ${glslFbm("rock", "p", oct, "pa.w", "pb.x")}
  float ridge=1.0-abs(rock*2.0-1.0);
  float strata=sin((h*pa.z+(rock-0.5)*0.65)*6.2831853);
  float structure=mix(rock-0.5,ridge-0.5,clamp(pa.x,0.0,1.0));
  structure+=strata*0.18*pa.y;
  float elevationGate=smoothstep(0.04,0.38,abs(h));
  return h+structure*strength*elevationGate;
}`;
    },
    thermalErosion: () => {
      return `float ${fn}(vec2 xz, Climate c) {
  float strength=uLayerStrength[${slot}], radius=max(uLayerScale[${slot}],1.0), seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}], pb=uLayerParamsB[${slot}];
  float h=${source}(xz,c);
  float talus=max(pa.x,0.0001), passGain=1.0-exp(-max(pa.y,1.0)*0.22);
  float sedimentRemoval=clamp(pa.w,0.0,1.0), anisotropy=clamp(pb.x,0.0,1.0);
  float turn=seed*0.017+0.31;
  vec2 direction=vec2(cos(turn),sin(turn)), side=vec2(-direction.y,direction.x);
  vec2 terrainP=xz*uFrequency*max(140.0/radius,0.35)+vec2(seed,seed*1.7+3.1);
  vec2 talusP=vec2(dot(terrainP,direction),dot(terrainP,side)*mix(1.0,0.42,anisotropy));
  float directionalTalus=1.0-abs(vnoise(talusP)*2.0-1.0);
  float screeField=vnoise(talusP*0.43+vec2(71.0,19.0));
  float reliefProxy=max(h,0.0)*(0.08+directionalTalus*0.16+abs(screeField-0.5)*0.08);
  float activity=smoothstep(talus*0.42,talus*2.6,reliefProxy);
  float released=max(reliefProxy-talus*0.42,0.0)*mix(0.22,0.36,sedimentRemoval);
  float midSlope=smoothstep(talus*0.5,talus*6.0,max(h,0.0))*(1.0-smoothstep(0.52,1.05,max(h,0.0)));
  float screeDeposit=(1.0-directionalTalus)*midSlope*clamp(pa.z,0.0,1.0)*(1.0-sedimentRemoval)*0.018;
  float creep=max(h,0.0)*activity*mix(0.012,0.006,sedimentRemoval);
  float relaxed=h-(released+creep)*strength*passGain+screeDeposit*strength*passGain;
  float sedimentTexture=(screeField-0.5)*(1.0-sedimentRemoval)*0.012*strength*activity;
  return max(relaxed+sedimentTexture,min(h,0.0));
}`;
    },
    naturalErosion: () => {
      return `float ${fn}(vec2 xz, Climate c) {
  float amount=uLayerStrength[${slot}], seed=uLayerSeed[${slot}];
  vec4 pa=uLayerParamsA[${slot}];
  float h=${source}(xz,c);
  float featureScale=max(pa.x/34.0,0.2);
  vec2 p=(xz*uFrequency*uLayerScale[${slot}]/featureScale)+vec2(seed,seed*1.7+3.1);
  float primary=1.0-abs(vnoise(p)*2.0-1.0);
  float tributary=1.0-abs(vnoise(p*0.47+vec2(37.1,91.7))*2.0-1.0);
  float drainage=pow(clamp(primary*0.72+tributary*0.28,0.0,1.0),5.0);
  float valley=1.0-smoothstep(0.18,0.82,clamp(h,0.0,1.0));
  float exposed=smoothstep(pa.y*0.035,pa.y*0.18+0.08,max(h,0.0));
  float weathering=amount*exposed*(0.0025+drainage*0.006);
  float channelCut=drainage*pa.z*amount*valley*0.055;
  float sediment=vnoise(p*0.29+vec2(113.0,17.0));
  float deposit=smoothstep(0.48,0.82,sediment)*(1.0-drainage)*valley*pa.w*amount*0.018;
  return h-weathering-channelCut+deposit;
}`;
    },
    terrainOutput: () => {
      const height = upstream(graph, node, "height");
      return `float ${fn}(vec2 xz, Climate c) { return ${height ? `${height}(xz,c)` : "0.0"}; }`;
    }
  };
  return definition?.glslCompiler?.(compiler) || "";
}
function colorUpstream(graph, node, port) {
  const edge = inputEdge(graph, node.id, port);
  return edge ? safe(edge.source) : null;
}
function colorNodeFunction(graph, node, slot) {
  const fn = safe(node.id);
  const base = colorUpstream(graph, node, "base");
  const definition = getGraphNodeDefinition(node.type);
  const compiler = {
    terrainGradient: () => `vec3 ${fn}(vec2 xz, float h01, float slope, float detail, float moisture, vec3 fallback) {
  vec4 low=uGraphColorA[${slot}], mid=uGraphColorB[${slot}], high=uGraphColorC[${slot}], summit=uGraphColorD[${slot}];
  vec4 gp=uGraphColorParams[${slot}];
  float macro=sin(xz.x*0.0017*gp.y+xz.y*0.0011*gp.y+sin(xz.y*0.00073*gp.y)*2.1)*0.5+0.5;
  float fine=fract(sin(dot(floor(xz*0.018),vec2(12.9898,78.233)))*43758.5453);
  float band=clamp(h01+(macro-0.5)*gp.x*0.16+(detail-0.5)*gp.x*0.08,0.0,1.0);
  vec3 col=mix(low.rgb,mid.rgb,smoothstep(0.0,max(low.a,0.01),band));
  col=mix(col,high.rgb,smoothstep(max(low.a,0.01),max(mid.a,low.a+0.01),band));
  col=mix(col,summit.rgb,smoothstep(max(mid.a,low.a+0.01),max(high.a,mid.a+0.01),band));
  col*=mix(1.0-gp.x*0.24,1.0+gp.x*0.18,fine*0.55+macro*0.45);
  return max(col,vec3(0.0));
}`,
    slopeTint: () => `vec3 ${fn}(vec2 xz, float h01, float slope, float detail, float moisture, vec3 fallback) {
  vec3 col=${base}(xz,h01,slope,detail,moisture,fallback);
  vec4 rock=uGraphColorA[${slot}], gp=uGraphColorParams[${slot}];
  float mineral=sin(xz.x*0.013*gp.w+xz.y*0.009*gp.w+detail*5.0)*0.5+0.5;
  vec3 rockCol=rock.rgb*mix(1.0-gp.z,1.0+gp.z*0.7,mineral);
  float exposure=smoothstep(gp.x,max(gp.y,gp.x+0.001),slope+(detail-0.5)*0.05);
  return mix(col,rockCol,exposure*rock.a);
}`,
    moistureTint: () => `vec3 ${fn}(vec2 xz, float h01, float slope, float detail, float moisture, vec3 fallback) {
  vec3 col=${base}(xz,h01,slope,detail,moisture,fallback);
  vec4 dry=uGraphColorA[${slot}], wet=uGraphColorB[${slot}];
  float wetness=smoothstep(max(dry.a-wet.a,0.0),min(dry.a+wet.a,1.0),moisture+(detail-0.5)*0.08);
  vec3 tint=mix(dry.rgb,wet.rgb,wetness);
  float climateAmount=uGraphColorParams[${slot}].x*(1.0-smoothstep(0.38,0.82,slope));
  return mix(col,col*tint*1.75,climateAmount);
}`,
    colorGrade: () => `vec3 ${fn}(vec2 xz, float h01, float slope, float detail, float moisture, vec3 fallback) {
  vec3 col=${base}(xz,h01,slope,detail,moisture,fallback);
  vec4 grade=uGraphColorParams[${slot}];
  float luma=dot(col,vec3(0.299,0.587,0.114));
  col=mix(vec3(luma),col,grade.x);
  col=(col-0.5)*grade.y+0.5;
  col*=grade.z;
  col*=vec3(1.0+grade.w*0.09,1.0+grade.w*0.015,1.0-grade.w*0.08);
  return max(col,vec3(0.0));
}`
  };
  return definition?.glslCompiler?.(compiler) || "";
}
function graphColorSource(graph, ordered, colorSlotById) {
  const output2 = findOutputNode(graph);
  const colorEdge = inputEdge(graph, output2.id, "color");
  if (!colorEdge) return "";
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const functions = ordered.filter((id) => getGraphNodeDefinition(nodes.get(id)?.type)?.outputs?.some((port) => port.type === "analytic-color")).map((id) => colorNodeFunction(graph, nodes.get(id), colorSlotById.get(id))).filter(Boolean).join("\n\n");
  return `${GRAPH_COLOR_FUNCTIONS_MARKER}
#define MAX_GRAPH_COLOR_NODES 8
uniform vec4 uGraphColorA[MAX_GRAPH_COLOR_NODES];
uniform vec4 uGraphColorB[MAX_GRAPH_COLOR_NODES];
uniform vec4 uGraphColorC[MAX_GRAPH_COLOR_NODES];
uniform vec4 uGraphColorD[MAX_GRAPH_COLOR_NODES];
uniform vec4 uGraphColorParams[MAX_GRAPH_COLOR_NODES];
${functions}
vec3 applyTerrainGraphColor(vec3 fallback, vec2 xz, float h01, float slope, float detail, float moisture) {
  return ${safe(colorEdge.source)}(xz,h01,slope,detail,moisture,fallback);
}`;
}
function structuralSignature(graph, ordered, slotById, colorSlotById) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const parts = [];
  for (const id of ordered) {
    const node = nodes.get(id);
    const definition = getGraphNodeDefinition(node.type);
    if (definition?.executionKind === "surface") continue;
    const structuralParams = node.type === "mountain" ? [.../* @__PURE__ */ new Set([...definition.structuralParams || [], "reduceDetails"])] : definition.structuralParams || [];
    const params = structuralParams.map((key) => key === "stack" ? generateStackGLSL(migrateStack(node.params?.stack)).sig : `${key}=${JSON.stringify(node.params?.[key])}`).join(",");
    const links = (definition.inputs || []).filter((port) => port.type !== "surface").map((port) => `${port.id}<-${inputEdge(graph, id, port.id)?.source || "?"}`).join(",");
    parts.push(`${node.type}@${slotById.get(id) ?? "-"}:${colorSlotById.get(id) ?? "-"}[${params}](${links})`);
  }
  return `graph-v2|${parts.join("|")}`;
}
const heightFieldTypes = /* @__PURE__ */ new Set(["analytic-height", "domain", "channel", "headwall"]);
const isHeightPort = (port) => heightFieldTypes.has(port.type);
function heightStructuralSignature(graph, ordered, slotById) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const parts = [];
  for (const id of ordered) {
    const node = nodes.get(id);
    const definition = getGraphNodeDefinition(node.type);
    const isHeightNode = node.type === "terrainOutput" || definition?.outputs?.some(isHeightPort);
    if (!isHeightNode) continue;
    const structuralParams = node.type === "mountain" ? [.../* @__PURE__ */ new Set([...definition.structuralParams || [], "reduceDetails"])] : definition.structuralParams || [];
    const params = structuralParams.map((key) => key === "stack" ? generateStackGLSL(migrateStack(node.params?.stack)).sig : `${key}=${JSON.stringify(node.params?.[key])}`).join(",");
    const links = (definition.inputs || []).filter(isHeightPort).map((port) => `${port.id}<-${inputEdge(graph, id, port.id)?.source || "?"}`).join(",");
    parts.push(`${node.type}@${slotById.get(id) ?? "-"}[${params}](${links})`);
  }
  return `graph-height-v1|${parts.join("|")}`;
}
function packUniforms(graph, ordered, slotById, colorSlotById) {
  const packed = emptyPack();
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const id of ordered) {
    const node = nodes.get(id);
    const slot = slotById.get(id);
    const colorSlot = colorSlotById.get(id);
    const definition = getGraphNodeDefinition(node.type);
    if (node.type === "currentTerrain") {
      const stackPack = packStackUniforms(migrateStack(node.params?.stack));
      const count = activeLayers(migrateStack(node.params?.stack)).length;
      for (let i = 0; i < count; i++) for (const key of ["strength", "scale", "seed", "paramsA", "paramsB", "maskA", "maskB", "maskC"]) packed[key][slot + i] = structuredClone(stackPack[key][i]);
      continue;
    }
    if (colorSlot != null) {
      if (node.type === "terrainGradient") {
        const preset = getTerrainGradientPreset(node.params.preset);
        const colors = preset.colors.map((value) => rgb(value));
        packed.colorA[colorSlot] = [...colors[0], num(node.params.lowPoint, preset.points[1])];
        packed.colorB[colorSlot] = [...colors[1], num(node.params.highPoint, preset.points[2])];
        packed.colorC[colorSlot] = [...colors[2], num(node.params.summitPoint, preset.points[3])];
        packed.colorD[colorSlot] = [...colors[3], 1];
        packed.colorParams[colorSlot] = [num(node.params.variation, preset.variation), num(node.params.macroScale, preset.macroScale), 0, 0];
      } else if (node.type === "slopeTint") {
        packed.colorA[colorSlot] = [...rgb(node.params.rockColor, "#6f6b63"), num(node.params.strength, 0.72)];
        packed.colorParams[colorSlot] = [num(node.params.slopeStart, 0.2), num(node.params.slopeEnd, 0.56), num(node.params.variation, 0.12), num(node.params.scale, 0.78)];
      } else if (node.type === "moistureTint") {
        packed.colorA[colorSlot] = [...rgb(node.params.dryColor, "#8c7458"), num(node.params.balance, 0.5)];
        packed.colorB[colorSlot] = [...rgb(node.params.wetColor, "#314a39"), num(node.params.softness, 0.18)];
        packed.colorParams[colorSlot] = [num(node.params.amount, 0.3), 0, 0, 0];
      } else if (node.type === "colorGrade") {
        packed.colorParams[colorSlot] = [num(node.params.saturation, 0.92), num(node.params.contrast, 1.04), num(node.params.exposure, 0.96), num(node.params.warmth, 0.02)];
      }
    }
    if (slot == null) continue;
    if (getGraphNodeDefinition(node.type)?.noiseType) {
      const one = packStackUniforms({ layers: [sourceLayer(node)] });
      for (const key of ["strength", "scale", "seed", "paramsA", "paramsB", "maskA", "maskB", "maskC"]) packed[key][slot] = structuredClone(one[key][0]);
    } else if (definition?.landform) {
      packed.scale[slot] = num(node.params.scale, 1);
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      if (node.type === "mountain") {
        const params = mountainParams(node);
        packed.strength[slot] = num(node.params.height, 1.25);
        packed.paramsA[slot] = [params.radius, params.roughness, params.x, params.y];
        packed.paramsB[slot] = [params.persistence, params.lacunarity, params.ridgeStrength, params.valleyDepth];
        packed.maskA[slot] = [params.foothills, params.peakSpread, params.sharpness, params.bulk.mass];
      } else if (node.type === "mountainRange") {
        packed.strength[slot] = num(node.params.height, 1.2);
        packed.paramsA[slot] = [num(node.params.direction, 0.7), num(node.params.width, 0.42), num(node.params.length, 2.4), num(node.params.sharpness, 1.8)];
        packed.paramsB[slot] = [num(node.params.roughness, 0.65), num(node.params.persistence, 0.5), num(node.params.lacunarity, 2.1), 0];
      } else if (node.type === "ridge") {
        packed.strength[slot] = num(node.params.height, 0.95);
        packed.paramsA[slot] = [num(node.params.direction, 1.15), num(node.params.width, 0.28), num(node.params.sharpness, 2.2), num(node.params.breakup, 1.3)];
        packed.paramsB[slot] = [num(node.params.roughness, 0.45), num(node.params.persistence, 0.48), num(node.params.lacunarity, 2.05), 0];
      } else if (node.type === "island") {
        packed.strength[slot] = num(node.params.height, 1.05);
        packed.paramsA[slot] = [num(node.params.radius, 1.35), num(node.params.coast, 0.28), num(node.params.plateau, 0.32), num(node.params.roughness, 0.72)];
        packed.paramsB[slot] = [num(node.params.persistence, 0.5), num(node.params.lacunarity, 2), 0, 0];
      } else if (node.type === "singleCrater") {
        packed.strength[slot] = num(node.params.depth, 0.75);
        packed.paramsA[slot] = [num(node.params.radius, 0.9), num(node.params.rimHeight, 0.42), num(node.params.rimWidth, 0.18), num(node.params.roughness, 0.2)];
      } else if (node.type === "canyonDomain") {
        const seed = terrainSeedOffset(node.params.seed);
        packed.paramsA[slot] = [seed.x, seed.y, 0, 0];
      } else if (node.type === "mainWash") {
        packed.paramsA[slot] = [node.params.warp, node.params.meander, 0, 0];
      } else if (node.type === "tributaryChannels") {
        packed.paramsA[slot] = [node.params.leftSpacing, node.params.rightSpacing, 0, 0];
      } else if (node.type === "basinHeadwall") {
        packed.paramsA[slot] = [node.params.setback, node.params.rise, 0, 0];
      } else if (node.type === "basinRelief") {
        packed.strength[slot] = node.params.height;
        packed.paramsA[slot] = [node.params.ridge, node.params.fluting, 0, 0];
      } else if (node.type === "dryCanyon") {
        const seed = terrainSeedOffset(node.params.seed);
        packed.strength[slot] = node.params.height;
        packed.paramsA[slot] = [seed.x, seed.y, node.params.warp, node.params.ridge];
      } else if (node.type === "canyon") {
        packed.strength[slot] = num(node.params.depth, 1.12);
        packed.paramsA[slot] = [num(node.params.slot, 0.34), num(node.params.valley, 1.65), num(node.params.surrounding, 0.72), num(node.params.structuralWarp, 0.68)];
        packed.paramsB[slot] = [num(node.params.formation, 0.62), num(node.params.detailWarp, 0.34), num(node.params.alternateStyle, 0.28), 0];
      } else if (node.type === "duneSea") {
        packed.strength[slot] = num(node.params.height, 0.82);
        packed.paramsA[slot] = [num(node.params.direction, 0.72), num(node.params.softness, 0.46), num(node.params.sharpness, 2.15), amountValue(node.params.chaos)];
        packed.paramsB[slot] = [amountValue(node.params.undulation), duneTypeIndex(node), 0, 0];
      }
    } else if (node.type === "domainWarp") {
      packed.strength[slot] = num(node.params.strength, 0.7);
      packed.scale[slot] = num(node.params.scale, 1);
      packed.seed[slot] = seedDomainOffset(node.params.seedOffset);
      packed.paramsA[slot] = [num(node.params.perturbation, 0.28), num(node.params.roughness, 0.5), 0, 0];
    } else if (node.type === "shaper") {
      packed.strength[slot] = num(node.params.strength, 0.8);
      packed.scale[slot] = num(node.params.featureScale, 42);
      packed.paramsA[slot] = [num(node.params.shape, 0.38), num(node.params.detailPreservation, 0.82), 0, 0];
    } else if (node.type === "riverCarve") {
      packed.strength[slot] = num(node.params.depth, 0.34);
      packed.scale[slot] = num(node.params.width, 0.16);
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      packed.paramsA[slot] = [num(node.params.downcutting, 0.72), num(node.params.valleyWidth, 2.4), num(node.params.water, 0.88), num(node.params.headwaters, 5)];
      packed.paramsB[slot] = [num(node.params.direction, 1.05), num(node.params.meander, 0.92), 0, 0];
    } else if (node.type === "combine") packed.paramsA[slot][0] = num(node.params.mix, 0.5);
    else if (node.type === "math") packed.paramsA[slot] = [num(node.params.value, 1), num(node.params.min), num(node.params.max, 1), 0];
    else if (node.type === "remap") packed.paramsA[slot] = [num(node.params.inMin), num(node.params.inMax, 1), num(node.params.outMin), num(node.params.outMax, 1)];
    else if (node.type === "terrace") packed.paramsA[slot] = [num(node.params.count, 12), num(node.params.smoothness, 0.5), num(node.params.strength, 1), 0];
    else if (node.type === "stratify") {
      packed.strength[slot] = num(node.params.intensity, 0.42);
      packed.scale[slot] = num(node.params.spacing, 0.11);
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      packed.paramsA[slot] = [num(node.params.shape, 0.62), num(node.params.tilt, 0.16), num(node.params.direction, 0.7), 0];
    } else if (node.type === "geologyDetail") {
      packed.strength[slot] = num(node.params.strength, 0.1);
      packed.scale[slot] = num(node.params.scale, 3.2);
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      packed.paramsA[slot] = [num(node.params.roughness, 0.58), num(node.params.strata, 0.24), num(node.params.strataScale, 11), num(node.params.persistence, 0.48)];
      packed.paramsB[slot] = [num(node.params.lacunarity, 2.15), 0, 0, 0];
    } else if (node.type === "thermalErosion") {
      const params = thermalParams(node);
      packed.strength[slot] = num(node.params.strength, 0.58);
      packed.scale[slot] = params.featureScale;
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      packed.paramsA[slot] = [params.talus, params.duration, params.settling, params.sedimentRemoval];
      packed.paramsB[slot] = [params.anisotropy, 0, 0, 0];
    } else if (node.type === "naturalErosion") {
      packed.strength[slot] = num(node.params.strength, 0.38);
      packed.scale[slot] = num(node.params.channelScale, 1.4);
      packed.seed[slot] = seedDomainOffset(node.params.seed);
      packed.paramsA[slot] = [num(node.params.radius, 34), num(node.params.talus, 0.62), num(node.params.channels, 0.28), num(node.params.deposition, 0.22)];
    }
  }
  const output2 = findOutputNode(graph);
  return { ...packed, normalize: output2?.params?.normalize === true, outMin: num(output2?.params?.outMin), outMax: num(output2?.params?.outMax, 1.35) };
}
function cpuEvaluator(graph) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const canyonSeeds = new Map(graph.nodes.filter((n) => n.type === "dryCanyon" || n.type === "canyonDomain").map((n) => [n.id, terrainSeedOffset(n.params.seed)]));
  const output2 = findOutputNode(graph);
  const evalNode = (id, x, z, ctx) => {
    const node = nodes.get(id);
    const get = (port, px = x, pz = z) => {
      const edge = inputEdge(graph, id, port);
      return edge ? evalNode(edge.source, px, pz, ctx) : 0;
    };
    const definition = getGraphNodeDefinition(node.type);
    const u = ctx.uniforms;
    const point = () => {
      const scale = num(node.params.scale, 1);
      return {
        px: x * u.uFrequency.value * scale,
        pz: z * u.uFrequency.value * scale,
        seed: seedDomainOffset(node.params.seed)
      };
    };
    const fractal = (px, pz, octaves = node.params.octaves, persistence = node.params.persistence, lacunarity = node.params.lacunarity) => fbm2(px, pz, octaves, num(persistence, 0.5), num(lacunarity, 2));
    const smoothstep2 = (edge0, edge1, value) => {
      const t = Math.max(0, Math.min(1, (value - edge0) / Math.max(edge1 - edge0, 1e-6)));
      return t * t * (3 - 2 * t);
    };
    const evaluator = {
      currentTerrain: () => evalStack2D(migrateStack(node.params?.stack), x, z, { ...ctx, uniforms: { ...ctx.uniforms, uAmplitude: { value: 1 } } }),
      classicTerrain: () => ctx.legacy2d?.(x, z) || 0,
      source: () => {
        const def = getNoiseType(definition.noiseType), layer = sourceLayer(node);
        const sx = u.uSeedOffset.value.x, sz = u.uSeedOffset.value.y, freq = u.uFrequency.value;
        const seed = seedDomainOffset(node.params[definition.seedParam || "seedOffset"]), scale = def.scaleKey ? num(node.params[def.scaleKey], 1) : 1;
        return (def.eval2d?.((x * freq + sx) * scale + seed, (z * freq + sz) * scale + seed * 1.7 + 3.1, layer, ctx) || 0) * num(node.params.strength, 1);
      },
      mountain: () => {
        const { px, pz, seed } = point();
        const params = mountainParams(node);
        const { style, bulk, reduced, radius, sharpness, roughness, ridgeStrength, valleyDepth, foothills } = params;
        const spread = Math.max(0.15, Math.min(1.25, params.peakSpread));
        const turn = seed * 0.0137 + 0.73, dx = Math.cos(turn), dz = Math.sin(turn);
        const shiftedX = px - params.x * 2, shiftedZ = pz - params.y * 2;
        let qx = shiftedX * dx + shiftedZ * dz, qz = shiftedX * -dz + shiftedZ * dx;
        const warpA = (vnoise2(qx * 0.61 + seed * 0.17, qz * 0.61 + seed * 0.037) - 0.5) * 2;
        const warpB = (vnoise2(qx * 0.49 + seed * 0.019 + 17.3, qz * 0.49 - seed * 0.041 + 8.7) - 0.5) * 2;
        qx += warpA * radius * 0.31;
        qz += warpB * radius * 0.25;
        const irregularEdge = (vnoise2(qx * 0.72 + seed * 0.11, qz * 0.72 + seed * 0.29 + 37) - 0.5) * 0.22;
        const radial = Math.hypot(qx / (radius * 1.08), qz / (radius * 0.9)) + irregularEdge;
        const envelope = Math.pow(Math.max(1 - smoothstep2(0.68, 1.24, radial), 0), Math.max(sharpness, 0.2));
        const peak = (cx, cz, sx, sz, power) => Math.exp(-Math.pow(Math.hypot((qx - cx) / (radius * sx), (qz - cz) / (radius * sz)), power));
        const peak0 = peak(-radius * 0.12 * spread, radius * 0.03 * spread, 0.7, 0.56, 1.46);
        const peak1 = 0.82 * peak(radius * 0.46 * spread, -radius * 0.26 * spread, 0.5, 0.4, 1.58);
        const peak2 = 0.7 * peak(-radius * 0.39 * spread, radius * 0.37 * spread, 0.43, 0.36, 1.64);
        const saddle = 0.48 * peak(0, -radius * 0.08, 0.92, 0.38, 1.72);
        const macro = fractal(qx * 0.83 + seed * 0.073, qz * 0.83 + seed * 0.111 + 19.7, reduced ? 2 : 3, 0.55, 2.03);
        const massif = Math.pow(Math.max(peak0, peak1, peak2, saddle), 0.82) * (0.74 + (1.27 - 0.74) * macro) * bulk.mass;
        const cellular = (cellX2, cellZ2) => {
          const baseX = Math.floor(cellX2), baseZ = Math.floor(cellZ2), localX = cellX2 - baseX, localZ = cellZ2 - baseZ;
          let cellF1 = 1e6, cellF2 = 1e6;
          for (let iy = -1; iy <= 1; iy += 1) for (let ix = -1; ix <= 1; ix += 1) {
            const latticeX = baseX + ix, latticeZ = baseZ + iy;
            const randomX = hash12(latticeX + seed * 0.071 + 11.3, latticeZ + seed * 0.037 + 29.1);
            const randomZ = hash12(latticeX - seed * 0.043 + 47.7, latticeZ + seed * 0.059 + 3.9);
            const deltaX = ix + 0.5 + (randomX - 0.5) * 0.82 - localX;
            const deltaZ = iy + 0.5 + (randomZ - 0.5) * 0.82 - localZ;
            const distance2 = deltaX * deltaX + deltaZ * deltaZ;
            if (distance2 < cellF1) {
              cellF2 = cellF1;
              cellF1 = distance2;
            } else if (distance2 < cellF2) cellF2 = distance2;
          }
          return [cellF1, cellF2];
        };
        const cellX = qx / Math.max(radius * 0.68, 1e-3) * style.cell;
        const cellZ = qz / Math.max(radius * 0.68, 1e-3) * style.cell;
        let cellCenter, cellBorder;
        if (reduced) {
          const reducedCellA = vnoise2(cellX + seed * 0.071 + 11.3, cellZ + seed * 0.037 + 29.1);
          const rotatedCellX = (0.8 * cellX + 0.6 * cellZ) * 0.83;
          const rotatedCellZ = (-0.6 * cellX + 0.8 * cellZ) * 0.83;
          const reducedCellB = vnoise2(rotatedCellX - seed * 0.043 + 47.7, rotatedCellZ + seed * 0.059 + 3.9);
          cellCenter = Math.pow(Math.max(1 - Math.abs(reducedCellA * 2 - 1), 0), 0.72);
          cellBorder = Math.pow(Math.max(1 - Math.abs(reducedCellB * 2 - 1), 0), 1.65);
        } else {
          const [cellF1, cellF2] = cellular(cellX, cellZ);
          cellCenter = Math.exp(-cellF1 * 2.35);
          cellBorder = 1 - smoothstep2(0.035, 0.31, Math.sqrt(Math.max(cellF2, 0)) - Math.sqrt(Math.max(cellF1, 0)));
        }
        const structure = fractal(qx * 1.72 + seed * 0.1, qz * 1.72 + seed * 0.17 + 3.1, reduced ? 2 : 5, params.persistence, params.lacunarity);
        const fractured = Math.pow(Math.max(1 - Math.abs(structure * 2 - 1), 0), 0.78);
        const ridgeNetwork = Math.pow(Math.max(0, Math.min(1, cellCenter * 0.53 + fractured * 0.62)), 1.28);
        const drainageNetwork = Math.pow(Math.max(0, Math.min(1, cellBorder * (0.58 + 0.42 * (1 - structure)))), 2.15);
        let body = envelope * (0.1 + 0.9 * massif);
        body *= 0.54 + ridgeNetwork * ridgeStrength * 0.72 * style.ridge;
        body += ridgeNetwork * ridgeStrength * style.ridge * envelope * (0.035 + 0.13 * massif) * smoothstep2(0.08, 0.94, radial);
        body -= drainageNetwork * valleyDepth * style.valley * body * smoothstep2(0.12, 1.02, radial) * 0.36;
        const foothillGate = smoothstep2(0.46, 0.96, radial) * (1 - smoothstep2(1, 1.23, radial));
        const foothillRidges = Math.pow(Math.max(1 - Math.abs(macro * 2 - 1), 0), 1.7);
        body += envelope * foothillGate * foothills * (0.035 + foothillRidges * 0.1);
        const detail = reduced ? structure + (macro - structure) * 0.38 : fractal(qx * 5.4 + seed * 0.191 + 7.1, qz * 5.4 + seed * 0.061 + 31.7, 3, params.persistence, params.lacunarity);
        const surfaceGate = envelope * smoothstep2(0.04, 0.82, Math.max(body, 0));
        body += (detail - 0.5) * roughness * style.detail * (0.035 + 0.12 * fractured) * surfaceGate;
        const brokenStrata = Math.sin((body * 11 + qx * 0.22 - qz * 0.13 + (structure - 0.5) * 0.9) * Math.PI * 2);
        body += brokenStrata * roughness * style.strata * surfaceGate * smoothstep2(0.3, 0.72, macro);
        return num(node.params.height, 1.25) * Math.max(body, 0);
      },
      mountainRange: () => {
        const { px, pz, seed } = point(), direction = num(node.params.direction, 0.7);
        const dx = Math.cos(direction), dz = Math.sin(direction);
        const along = px * dx + pz * dz;
        let across = px * -dz + pz * dx;
        across += (vnoise2(along * 1.25 + seed, seed * 0.37) - 0.5) * num(node.params.roughness, 0.65);
        const envelope = Math.exp(-Math.pow(Math.abs(across) / Math.max(num(node.params.width, 0.42), 0.01), 2)) * Math.exp(-Math.pow(Math.abs(along) / Math.max(num(node.params.length, 2.4), 0.01), 4));
        const detail = fractal(along * 0.75 + seed, across * 3.2 + seed * 1.7 + 3.1);
        const ridge = Math.pow(Math.max(1 - Math.abs(detail * 2 - 1), 0), Math.max(num(node.params.sharpness, 1.8), 0.01));
        return num(node.params.height, 1.2) * envelope * (0.42 + (1.18 - 0.42) * ridge);
      },
      ridge: () => {
        const { px, pz, seed } = point(), direction = num(node.params.direction, 1.15);
        const dx = Math.cos(direction), dz = Math.sin(direction);
        const along = px * dx + pz * dz;
        const across = px * -dz + pz * dx;
        const bend = (vnoise2(along * Math.max(num(node.params.breakup, 1.3), 0.01) + seed, seed * 0.41) - 0.5) * num(node.params.roughness, 0.45);
        const crest = Math.exp(-Math.pow(Math.abs(across + bend) / Math.max(num(node.params.width, 0.28), 0.01), Math.max(num(node.params.sharpness, 2.2), 0.5)));
        const detail = fractal(px * 3 + seed, pz * 3 + seed * 1.7 + 3.1);
        return num(node.params.height, 0.95) * crest * (0.62 + (1.18 - 0.62) * detail);
      },
      island: () => {
        const { px, pz, seed } = point();
        const radius = Math.max(num(node.params.radius, 1.35), 0.01), coast = Math.max(0.01, Math.min(0.95, num(node.params.coast, 0.28)));
        const mask = 1 - smoothstep2(radius * (1 - coast), radius, Math.hypot(px, pz));
        const detail = fractal(px * 1.85 + seed, pz * 1.85 + seed * 1.7 + 3.1);
        const shaped = num(node.params.plateau, 0.32) + (1 - num(node.params.plateau, 0.32)) * detail;
        const interior = 1 + (shaped - 1) * num(node.params.roughness, 0.72);
        return num(node.params.height, 1.05) * mask * Math.max(interior, 0);
      },
      singleCrater: () => {
        const { px, pz, seed } = point();
        const radius = Math.max(num(node.params.radius, 0.9), 0.01), r = Math.hypot(px, pz) / radius;
        const bowl = -Math.pow(Math.max(1 - r, 0), 1.65);
        const rim = num(node.params.rimHeight, 0.42) * Math.exp(-Math.pow((r - 1) / Math.max(num(node.params.rimWidth, 0.18), 0.01), 2));
        const damage = fractal(px * 4 + seed, pz * 4 + seed * 1.7 + 3.1, node.params.octaves, 0.5, 2);
        const breakup = (damage - 0.5) * num(node.params.roughness, 0.2) * (1 - smoothstep2(1, 1.4, r));
        return num(node.params.depth, 0.75) * (bowl + rim + breakup);
      },
      canyonDomain: () => {
        const scale = node.params.scale / Math.max(2 * u.uBoardHalf.value, 1);
        return canyonDomain(x * scale, z * scale, canyonSeeds.get(id));
      },
      mainWash: () => canyonMainWash(get("domain"), node.params.warp, node.params.meander),
      tributaryChannels: () => canyonTributaries(get("channel"), node.params.leftSpacing, node.params.rightSpacing),
      basinHeadwall: () => canyonHeadwall(get("domain"), node.params.setback, node.params.rise),
      basinRelief: () => canyonBasinRelief(get("channel"), get("headwall"), node.params.ridge, node.params.fluting) * node.params.height / Math.max(u.uHeightScale.value, 1),
      dryCanyon: () => {
        const scale = node.params.scale / Math.max(2 * u.uBoardHalf.value, 1);
        return dryCanyonHeight(x * scale, z * scale, canyonSeeds.get(id), node.params.warp, node.params.ridge) * node.params.height / Math.max(u.uHeightScale.value, 1);
      },
      canyon: () => {
        const { px, pz, seed } = point(), style = canyonStyle(node);
        const turn = seed * 0.0131 + 0.57, dirX = Math.cos(turn), dirZ = Math.sin(turn);
        const sideX = -dirZ, sideZ = dirX;
        const along = px * dirX + pz * dirZ;
        let across = px * sideX + pz * sideZ;
        const structuralWarp = num(node.params.structuralWarp, 0.68), detailWarp = num(node.params.detailWarp, 0.34);
        const macroBend = (vnoise2(along * 0.31 + seed * 0.07, seed * 0.17 + 19) - 0.5) * 2;
        const secondaryBend = (vnoise2(along * 0.83 - seed * 0.03, seed * 0.11 + 73) - 0.5) * 2;
        across += macroBend * structuralWarp + secondaryBend * detailWarp * 0.22;
        const slotWidth = Math.max(num(node.params.slot, 0.34), 0.025);
        const valleyWidth = Math.max(slotWidth * num(node.params.valley, 1.65) + 0.16, slotWidth * 1.4);
        const distanceToRiver = Math.abs(across);
        const slot = Math.exp(-Math.pow(distanceToRiver / slotWidth, 2));
        const valley = Math.exp(-Math.pow(distanceToRiver / valleyWidth, 1.45));
        const formation = num(node.params.formation, 0.62);
        const branchWarp = (vnoise2(along * 0.67 + seed * 0.19, seed * 0.23 + 41) - 0.5) * detailWarp * 0.42;
        const tributaryA = Math.exp(-Math.pow(Math.abs(across + along * 0.46 - 0.68 + branchWarp) / Math.max(slotWidth * 0.72, 0.025), 2)) * smoothstep2(-2.2, -0.15, along) * (1 - smoothstep2(0.42, 1.15, along));
        const tributaryB = Math.exp(-Math.pow(Math.abs(across - along * 0.38 + 0.72 - branchWarp) / Math.max(slotWidth * 0.62, 0.025), 2)) * smoothstep2(-1.5, 0.1, along) * (1 - smoothstep2(0.55, 1.35, along));
        const tributaries = Math.max(tributaryA, tributaryB) * formation;
        const plateauNoise = fractal(px * 0.38 + seed * 0.07, pz * 0.38 + seed * 0.13 + 11, 3, 0.54, 2.03);
        const wallNoise = fractal(along * 1.15 + seed * 0.17, across * 3.2 + seed * 0.29 + 7, 4, 0.5, 2.08);
        const surrounding = Math.max(0, Math.min(1, num(node.params.surrounding, 0.72)));
        const plateau = 0.78 + (0.58 + plateauNoise * 0.48 - 0.78) * surrounding;
        const wallZone = valley * (1 - slot);
        const erodedRibs = Math.pow(Math.max(1 - Math.abs(wallNoise * 2 - 1), 0), 1.55);
        const depth = num(node.params.depth, 1.12);
        let h = plateau - depth * (slot * 0.68 + valley * 0.38 + tributaries * 0.36);
        h -= wallZone * (erodedRibs - 0.42) * depth * formation * style.erosion * 0.16;
        const strataWave = Math.sin((h * 12 + along * 0.34 + (wallNoise - 0.5) * 1.4) * Math.PI * 2);
        const alternate = num(node.params.alternateStyle, 0.28);
        h += strataWave * wallZone * depth * style.strata * (0.022 + alternate * 0.018);
        const shoulder = Math.pow(Math.max(1 - valley, 0), style.sharpness);
        h += shoulder * (plateauNoise - 0.5) * 0.08 * alternate;
        return h;
      },
      duneSea: () => {
        const { px, pz, seed } = point();
        const direction = num(node.params.direction, 0.72), dirX = Math.cos(direction), dirZ = Math.sin(direction);
        const along = px * dirX + pz * dirZ, across = px * -dirZ + pz * dirX;
        const macro = fractal(px * 0.21 + seed * 0.11, pz * 0.21 + seed * 0.17 + 31, 3, 0.54, 2.03);
        const chaosField = fractal(px * 0.54 + seed * 0.07 + 17, pz * 0.54 + seed * 0.19 + 5, 3, 0.5, 2.11);
        const chaos = amountValue(node.params.chaos), softness = num(node.params.softness, 0.46), sharpness = Math.max(num(node.params.sharpness, 2.15), 0.3);
        const duneProfile = (phase, sharp = sharpness) => Math.pow(smoothstep2(0.04, 0.88 + (0.48 - 0.88) * softness, 0.5 + 0.5 * Math.sin(phase)), Math.max(sharp, 0.3));
        const duneA = duneProfile(across * 3.25 + (chaosField - 0.5) * chaos * 4.8 + Math.sin(along * 0.38 + macro * 2.7) * chaos * 1.3);
        const duneB = duneProfile((across * 0.72 + along * 0.58) * 3.05 + (chaosField - 0.5) * chaos * 4.1 + 1.7, sharpness * 0.86);
        const duneC = duneProfile((across * 0.55 - along * 0.74) * 2.82 + (macro - 0.5) * chaos * 3.6 + 4.1, sharpness * 0.78);
        const type = duneTypeIndex(node);
        const dunes = [
          duneA,
          duneA * (0.72 + (1.08 - 0.72) * (0.5 + 0.5 * Math.sin(along * 0.62 + macro * 3))),
          Math.max(duneA * 0.82, duneB * 0.72),
          Math.max(duneA, duneB * 0.78, duneC * 0.64)
        ][type];
        const slipFace = Math.pow(Math.max(dunes, 0), 0.72 + (1.8 - 0.72) * Math.max(0, Math.min(1, 1 - softness)));
        const undulation = (macro - 0.5) * amountValue(node.params.undulation) * 0.24;
        const ripple = Math.sin(across * 24 + along * 0.9 + (chaosField - 0.5) * 5) * 0.012 * (0.28 + 0.72 * dunes);
        const windShadow = smoothstep2(0.18, 0.82, chaosField) * chaos * 0.045;
        return num(node.params.height, 0.82) * Math.max(0.12 + undulation + slipFace * 0.56 + ripple - windShadow, 0.055);
      },
      domainWarp: () => {
        const seed = seedDomainOffset(node.params.seedOffset), freq = u.uFrequency.value;
        const pwX = x * freq + u.uSeedOffset.value.x + seed, pwZ = z * freq + u.uSeedOffset.value.y + seed * 1.7 + 3.1;
        const scale = num(node.params.scale, 1), perturbation = num(node.params.perturbation, 0.28);
        let fieldX = pwX * scale, fieldZ = pwZ * scale;
        fieldX += (vnoise2(fieldX * 0.47 + 19.1, fieldZ * 0.47 + 73.7) - 0.5) * perturbation;
        fieldZ += (vnoise2(pwX * scale * 0.47 + 91.3, pwZ * scale * 0.47 + 7.9) - 0.5) * perturbation;
        const octaves = Math.max(1, Math.min(6, Math.round(num(node.params.octaves, 4))));
        const roughness = num(node.params.roughness, 0.5);
        const wx = fractal(fieldX + 13.7, fieldZ + 41.3, octaves, roughness, 2);
        const wz = fractal(fieldX + 87.2, fieldZ + 9.1, octaves, roughness, 2);
        const warpedX = pwX + (wx - 0.5) * num(node.params.strength, 0.7);
        const warpedZ = pwZ + (wz - 0.5) * num(node.params.strength, 0.7);
        return get("source", (warpedX - u.uSeedOffset.value.x - seed) / freq, (warpedZ - u.uSeedOffset.value.y - seed * 1.7 - 3.1) / freq);
      },
      shaper: () => {
        const h = get("source"), bodyScale = Math.max(num(node.params.featureScale, 42) * 0.01, 0.05);
        const shape = Math.max(-1, Math.min(1, num(node.params.shape, 0.38)));
        const exponent = shape >= 0 ? 1 + (0.58 - 1) * shape : 1 + (1.68 - 1) * -shape;
        const shapedBody = Math.sign(h) * Math.pow(Math.max(Math.abs(h) / bodyScale, 1e-6), exponent) * bodyScale;
        const preserve = Math.max(0, Math.min(1, num(node.params.detailPreservation, 0.82)));
        const preservedDetail = shapedBody + (h + (shapedBody - h) * 0.45 - shapedBody) * preserve;
        return h + (preservedDetail - h) * Math.max(0, Math.min(1, num(node.params.strength, 0.8)));
      },
      riverCarve: () => {
        const h = get("source"), freq = u.uFrequency.value, seed = seedDomainOffset(node.params.seed);
        const px = x * freq, pz = z * freq, direction = num(node.params.direction, 1.05);
        const dirX = Math.cos(direction), dirZ = Math.sin(direction), sideX = -dirZ, sideZ = dirX;
        const along = px * dirX + pz * dirZ, across = px * sideX + pz * sideZ;
        const meander = num(node.params.meander, 0.92);
        let bend = (vnoise2(along * 0.42 + seed * 0.13, seed * 0.19 + 17) - 0.5) * 2 * meander;
        bend += Math.sin(along * 0.51 + seed * 0.07) * meander * 0.18;
        const riverX = across + bend, width = Math.max(num(node.params.width, 0.16), 0.02);
        const channel = Math.exp(-Math.pow(Math.abs(riverX) / width, 2));
        const valleyWidth = Math.max(width * num(node.params.valleyWidth, 2.4) + 0.16, width * 1.8);
        const floodplain = Math.exp(-Math.pow(Math.abs(riverX) / valleyWidth, 1.55));
        const branchNoise = (vnoise2(along * 0.71 + seed * 0.23, seed * 0.31 + 61) - 0.5) * meander * 0.32;
        const tribA = Math.exp(-Math.pow(Math.abs(riverX + along * 0.43 - 0.68 + branchNoise) / Math.max(width * 0.7, 0.02), 2)) * smoothstep2(-2.4, -0.25, along) * (1 - smoothstep2(0.35, 1.25, along));
        const tribB = Math.exp(-Math.pow(Math.abs(riverX - along * 0.36 + 0.74 - branchNoise) / Math.max(width * 0.64, 0.02), 2)) * smoothstep2(-1.8, -0.05, along) * (1 - smoothstep2(0.5, 1.45, along));
        const tribC = Math.exp(-Math.pow(Math.abs(riverX + along * 0.24 + 0.92 + branchNoise) / Math.max(width * 0.52, 0.02), 2)) * smoothstep2(-2, -0.35, along) * (1 - smoothstep2(0.1, 0.9, along));
        const headwaters = num(node.params.headwaters, 5), water = Math.max(0, Math.min(2, num(node.params.water, 0.88)));
        const tributaries = Math.max(tribA, tribB * smoothstep2(2, 3, headwaters), tribC * smoothstep2(4, 5, headwaters)) * water;
        const tributaryValley = Math.pow(Math.max(0, Math.min(1, tributaries)), 0.34);
        const waterway = Math.max(channel, tributaries), valleyMask = Math.max(floodplain, tributaryValley * 0.52);
        const downcutting = Math.max(0, Math.min(2, num(node.params.downcutting, 0.72))), depth = num(node.params.depth, 0.34);
        const channelCut = depth * waterway * (0.62 + downcutting * 0.46);
        const valleyCut = depth * valleyMask * downcutting * 0.16;
        const bank = Math.exp(-Math.pow((Math.abs(riverX) - width * 2.1) / Math.max(width * 1.25, 0.03), 2)) * (1 - channel) * depth * 0.045;
        return h - channelCut - valleyCut + bank;
      },
      combine: () => {
        const av = get("a"), bv = get("b");
        return node.params.operation === "mix" ? av + (bv - av) * num(node.params.mix, 0.5) : blendJs(node.params.operation, av, bv);
      },
      math: () => {
        const h = get("source"), v = num(node.params.value, 1);
        const ops = { add: () => h + v, subtract: () => h - v, multiply: () => h * v, divide: () => h / (Math.abs(v) < 1e-4 ? 1e-4 : v), power: () => Math.sign(h) * Math.pow(Math.max(Math.abs(h), 1e-6), v), absolute: () => Math.abs(h), negate: () => -h, invert: () => 1 - h, clamp: () => Math.min(Math.max(h, Math.min(num(node.params.min), num(node.params.max, 1))), Math.max(num(node.params.min), num(node.params.max, 1))) };
        return (ops[node.params.operation] || ops.multiply)();
      },
      remap: () => {
        const h = get("source"), lo = num(node.params.inMin), hi = num(node.params.inMax, 1);
        let t = (h - lo) / Math.max(hi - lo, 1e-6);
        if (node.params.clamp !== false) t = Math.min(1, Math.max(0, t));
        return num(node.params.outMin) + (num(node.params.outMax, 1) - num(node.params.outMin)) * t;
      },
      terrace: () => {
        const h = get("source"), steps = Math.max(1, num(node.params.count, 12)), t = h * steps, f = t - Math.floor(t), e0 = 0.5 - num(node.params.smoothness, 0.5) * 0.5, e1 = 0.5 + num(node.params.smoothness, 0.5) * 0.5, q = Math.min(1, Math.max(0, (f - e0) / Math.max(e1 - e0, 1e-6))), s = q * q * (3 - 2 * q), terr = (Math.floor(t) + s) / steps;
        return h + (terr - h) * num(node.params.strength, 1);
      },
      stratify: () => {
        const h = get("source"), spacing = Math.max(num(node.params.spacing, 0.11), 2e-3), seed = seedDomainOffset(node.params.seed);
        const px = x * u.uFrequency.value, pz = z * u.uFrequency.value;
        const direction = num(node.params.direction, 0.7), dirX = Math.cos(direction), dirZ = Math.sin(direction);
        const octaves = Math.max(1, Math.min(6, Math.round(num(node.params.octaves, 4))));
        const broken = fractal(px * 2.35 + seed * 0.13, pz * 2.35 + seed * 0.19 + 31, octaves, 0.52, 2.07);
        const zones = vnoise2(px * 0.43 + seed * 0.031 + 71, pz * 0.43 + seed * 0.047 + 9);
        const phase = (h + (px * dirX + pz * dirZ) * num(node.params.tilt, 0.16) * 0.34 + (broken - 0.5) * spacing * 2.2) / spacing;
        let wave = Math.sin(phase * Math.PI * 2) + Math.sin(phase * Math.PI * 4 + broken * 2.7) * 0.28;
        wave = Math.max(-1, Math.min(1, wave / 1.28));
        const exponent = 1.72 + (0.42 - 1.72) * Math.max(0, Math.min(1, num(node.params.shape, 0.62)));
        const profile = Math.sign(wave) * Math.pow(Math.max(Math.abs(wave), 1e-5), exponent);
        const localZone = smoothstep2(0.28, 0.72, zones) * smoothstep2(0.08, 0.58, broken);
        const layered = h + profile * num(node.params.intensity, 0.42) * spacing * 0.54 * localZone * smoothstep2(0.025, 0.28, Math.abs(h));
        return Math.max(layered, Math.min(h, 0));
      },
      geologyDetail: () => {
        const h = get("source");
        const scale = num(node.params.scale, 3.2), seed = seedDomainOffset(node.params.seed);
        const rock = fractal(x * u.uFrequency.value * scale + seed, z * u.uFrequency.value * scale + seed * 1.7 + 3.1, node.params.octaves, node.params.persistence, node.params.lacunarity);
        const ridge = 1 - Math.abs(rock * 2 - 1);
        const strata = Math.sin((h * num(node.params.strataScale, 11) + (rock - 0.5) * 0.65) * Math.PI * 2);
        const structure = rock - 0.5 + (ridge - 0.5 - (rock - 0.5)) * num(node.params.roughness, 0.58) + strata * 0.18 * num(node.params.strata, 0.24);
        return h + structure * num(node.params.strength, 0.1) * smoothstep2(0.04, 0.38, Math.abs(h));
      },
      thermalErosion: () => {
        const h = get("source");
        const params = thermalParams(node), radius = params.featureScale, seed = seedDomainOffset(node.params.seed);
        const turn = seed * 0.017 + 0.31;
        const talus = params.talus;
        const strength = num(node.params.strength, 0.58), passGain = 1 - Math.exp(-params.duration * 0.22);
        const directionX = Math.cos(turn), directionZ = Math.sin(turn);
        const sideX = -directionZ, sideZ = directionX;
        const sedimentScale = Math.max(140 / radius, 0.35);
        const terrainX = x * u.uFrequency.value * sedimentScale + seed;
        const terrainZ = z * u.uFrequency.value * sedimentScale + seed * 1.7 + 3.1;
        const talusX = terrainX * directionX + terrainZ * directionZ;
        const talusZ = (terrainX * sideX + terrainZ * sideZ) * (1 + (0.42 - 1) * params.anisotropy);
        const directionalTalus = 1 - Math.abs(vnoise2(talusX, talusZ) * 2 - 1);
        const screeField = vnoise2(talusX * 0.43 + 71, talusZ * 0.43 + 19);
        const reliefProxy = Math.max(h, 0) * (0.08 + directionalTalus * 0.16 + Math.abs(screeField - 0.5) * 0.08);
        const active = smoothstep2(talus * 0.42, talus * 2.6, reliefProxy);
        const released = Math.max(reliefProxy - talus * 0.42, 0) * (0.22 + (0.36 - 0.22) * params.sedimentRemoval);
        const midSlope = smoothstep2(talus * 0.5, talus * 6, Math.max(h, 0)) * (1 - smoothstep2(0.52, 1.05, Math.max(h, 0)));
        const screeDeposit = (1 - directionalTalus) * midSlope * params.settling * (1 - params.sedimentRemoval) * 0.018;
        const creep = Math.max(h, 0) * active * (0.012 + (6e-3 - 0.012) * params.sedimentRemoval);
        const relaxed = h - (released + creep) * strength * passGain + screeDeposit * strength * passGain;
        const sedimentTexture = (screeField - 0.5) * (1 - params.sedimentRemoval) * 0.012 * strength * active;
        return Math.max(relaxed + sedimentTexture, Math.min(h, 0));
      },
      naturalErosion: () => {
        const h = get("source");
        const amount = num(node.params.strength, 0.38);
        const featureScale = Math.max(num(node.params.radius, 34) / 34, 0.2);
        const scale = num(node.params.channelScale, 1.4), seed = seedDomainOffset(node.params.seed);
        const px = x * u.uFrequency.value * scale / featureScale + seed;
        const pz = z * u.uFrequency.value * scale / featureScale + seed * 1.7 + 3.1;
        const primary = 1 - Math.abs(vnoise2(px, pz) * 2 - 1);
        const tributary = 1 - Math.abs(vnoise2(px * 0.47 + 37.1, pz * 0.47 + 91.7) * 2 - 1);
        const drainage = Math.pow(Math.max(0, Math.min(1, primary * 0.72 + tributary * 0.28)), 5);
        const valley = 1 - smoothstep2(0.18, 0.82, Math.max(0, Math.min(1, h)));
        const talus = num(node.params.talus, 0.62);
        const exposed = smoothstep2(talus * 0.035, talus * 0.18 + 0.08, Math.max(h, 0));
        const weathering = amount * exposed * (25e-4 + drainage * 6e-3);
        const channelCut = drainage * num(node.params.channels, 0.28) * amount * valley * 0.055;
        const sediment = vnoise2(px * 0.29 + 113, pz * 0.29 + 17);
        const deposit = smoothstep2(0.48, 0.82, sediment) * (1 - drainage) * valley * num(node.params.deposition, 0.22) * amount * 0.018;
        return h - weathering - channelCut + deposit;
      },
      terrainOutput: () => get("height")
    };
    return definition?.cpuEvaluator?.(evaluator) ?? 0;
  };
  return (x, z, ctx) => evalNode(output2.id, x, z, ctx) * (ctx.uniforms.uAmplitude?.value ?? 1);
}
function compileTerrainGraph(graph) {
  const validation = validateGraph(graph);
  if (!validation.ok) return { ok: false, diagnostics: validation.diagnostics, program: null };
  let surface;
  try {
    surface = compileSurfaceGraph(graph);
  } catch (error) {
    return { ok: false, diagnostics: [{ code: "surface-graph", message: error.message }], program: null };
  }
  const ordered = topologicalSort(graph, { reachableOnly: true });
  const reachable = reachableNodeIds(graph);
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const slotById = /* @__PURE__ */ new Map();
  let slot = 0;
  const colorSlotById = /* @__PURE__ */ new Map();
  let colorSlot = 0;
  const slotOrder = [
    ...ordered.filter((id) => nodes.get(id)?.type === "currentTerrain"),
    ...ordered.filter((id) => nodes.get(id)?.type !== "currentTerrain")
  ];
  for (const id of slotOrder) {
    const node = nodes.get(id);
    const count = getGraphNodeDefinition(node.type)?.uniformSlots?.(node) || 0;
    if (count) {
      slotById.set(id, slot);
      slot += count;
    }
    const colorCount = getGraphNodeDefinition(node.type)?.colorUniformSlots?.(node) || 0;
    if (colorCount) {
      colorSlotById.set(id, colorSlot);
      colorSlot += colorCount;
    }
  }
  const output2 = findOutputNode(graph);
  const sig = structuralSignature(graph, ordered, slotById, colorSlotById);
  const heightSig = heightStructuralSignature(graph, ordered, slotById);
  let shaderSource = shaderSourceCache.get(sig);
  if (!shaderSource) {
    const functions = ordered.filter((id) => {
      if (!reachable.has(id)) return false;
      const node = nodes.get(id);
      const definition = getGraphNodeDefinition(node?.type);
      return node?.type === "terrainOutput" || definition?.outputs?.some(isHeightPort);
    }).map((id) => nodeFunction(graph, nodes.get(id), slotById.get(id))).join("\n\n");
    shaderSource = cacheShaderSource(sig, {
      body2d: `${GRAPH_FUNCTIONS_MARKER}
${functions}
${GRAPH_BODY_MARKER}
  h = ${safe(output2.id)}(xz, c);`,
      body3d: "",
      colorBody: graphColorSource(graph, ordered, colorSlotById)
    });
  }
  const program = {
    kind: "graph",
    sig: surface?.procedural ? sig + "|" + surface.body : sig,
    heightSig,
    surface,
    heightInputKey: JSON.stringify([heightSig, ...ordered.filter((id) => slotById.has(id) || id === output2.id).map((id) => nodes.get(id).params)]),
    body2d: shaderSource.body2d,
    body3d: shaderSource.body3d,
    colorBody: shaderSource.colorBody,
    packUniforms: () => packUniforms(graph, ordered, slotById, colorSlotById),
    evaluate2D: cpuEvaluator(graph),
    graph: structuredClone(graph),
    diagnostics: [],
    slotCount: slot,
    colorSlotCount: colorSlot
  };
  return { ok: true, diagnostics: [], program };
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finiteNumber = (value, fallback = 0) => {
  const number2 = Number(value);
  return Number.isFinite(number2) ? number2 : fallback;
};
const smoothstep = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const MANUAL_BLEND_MODES = Object.freeze([
  { id: "add", name: "Add" },
  { id: "subtract", name: "Subtract" },
  { id: "max", name: "Max" },
  { id: "min", name: "Min" },
  { id: "replace", name: "Replace" },
  { id: "average", name: "Average" }
]);
const MANUAL_MASK_TYPES = Object.freeze([
  { id: "none", name: "None" },
  { id: "radial", name: "Radial" },
  { id: "box", name: "Box" },
  { id: "noise", name: "Noise" }
]);
const BLEND_MODE_IDS = new Set(MANUAL_BLEND_MODES.map((mode) => mode.id));
const MASK_TYPE_IDS = new Set(MANUAL_MASK_TYPES.map((mask) => mask.id));
const MANUAL_SHAPE_CATALOG = Object.freeze([
  {
    id: "mountain",
    name: "Mountain",
    category: "Mountains",
    description: "A broad, ridged peak for the main terrain silhouette.",
    size: { x: 520, z: 520 },
    height: 320,
    detail: 0.42
  },
  {
    id: "sharp-peak",
    name: "Sharp Peak",
    category: "Mountains",
    description: "A steep summit that layers well over larger massifs.",
    size: { x: 280, z: 280 },
    height: 250,
    detail: 0.3
  },
  {
    id: "ridge",
    name: "Ridge",
    category: "Mountains",
    description: "An elongated mountain spine controlled by rotation and scale.",
    size: { x: 650, z: 180 },
    height: 210,
    detail: 0.48
  },
  {
    id: "valley",
    name: "Wide Valley",
    category: "Valleys",
    description: "A soft negative landform for broad passes and basins.",
    size: { x: 600, z: 360 },
    height: -170,
    detail: 0.18
  },
  {
    id: "canyon",
    name: "Canyon",
    category: "Valleys",
    description: "A narrow, deep cut with gently widening banks.",
    size: { x: 720, z: 145 },
    height: -230,
    detail: 0.34
  },
  {
    id: "plateau",
    name: "Plateau",
    category: "Plateaus",
    description: "A flat-topped mesa with a controllable broken rim.",
    size: { x: 460, z: 390 },
    height: 190,
    detail: 0.24
  },
  {
    id: "crater",
    name: "Crater",
    category: "Features",
    description: "A raised circular rim surrounding a carved bowl.",
    size: { x: 360, z: 360 },
    height: 180,
    detail: 0.2
  }
]);
const CATALOG_BY_ID = new Map(MANUAL_SHAPE_CATALOG.map((entry) => [entry.id, entry]));
const MAX_MANUAL_SHAPE_LAYERS = 8;
const MANUAL_SHAPE_LAYER_CATALOG = Object.freeze([
  {
    id: "detail",
    name: "Noise Detail",
    description: "Adds deterministic multi-scale relief inside the selected shape.",
    params: { strength: 0.22, scale: 6, roughness: 0.55 },
    controls: [
      { id: "strength", label: "Strength", min: 0, max: 1, step: 0.01, digits: 2 },
      { id: "scale", label: "Scale", min: 1, max: 24, step: 0.25, digits: 2 },
      { id: "roughness", label: "Roughness", min: 0, max: 1, step: 0.01, digits: 2 }
    ]
  },
  {
    id: "ridges",
    name: "Rock Ridges",
    description: "Breaks the silhouette into deterministic radial rock spines.",
    params: { strength: 0.24, frequency: 7, sharpness: 2.1 },
    controls: [
      { id: "strength", label: "Strength", min: 0, max: 1, step: 0.01, digits: 2 },
      { id: "frequency", label: "Ridge Count", min: 2, max: 18, step: 1, digits: 0, integer: true },
      { id: "sharpness", label: "Sharpness", min: 0.5, max: 5, step: 0.05, digits: 2 }
    ]
  },
  {
    id: "terraces",
    name: "Terraces",
    description: "Quantizes the current profile into shelves while preserving later detail layers.",
    params: { strength: 0.8, steps: 7, softness: 0.16 },
    controls: [
      { id: "strength", label: "Strength", min: 0, max: 1, step: 0.01, digits: 2 },
      { id: "steps", label: "Steps", min: 2, max: 24, step: 1, digits: 0, integer: true },
      { id: "softness", label: "Softness", min: 0, max: 1, step: 0.01, digits: 2 }
    ]
  },
  {
    id: "weathering",
    name: "Weathering",
    description: "Carves broken drainage channels into exposed parts of the shape.",
    params: { strength: 0.34, scale: 4, channels: 0.58 },
    controls: [
      { id: "strength", label: "Strength", min: 0, max: 1, step: 0.01, digits: 2 },
      { id: "scale", label: "Feature Scale", min: 1, max: 14, step: 0.25, digits: 2 },
      { id: "channels", label: "Channels", min: 0, max: 1, step: 0.01, digits: 2 }
    ]
  }
]);
const SHAPE_LAYER_BY_ID = new Map(MANUAL_SHAPE_LAYER_CATALOG.map((entry) => [entry.id, entry]));
function getManualShapeLayerDefinition(type) {
  return SHAPE_LAYER_BY_ID.get(type) ?? SHAPE_LAYER_BY_ID.get("detail");
}
function normalizeManualShapeLayer(input2 = {}, index = 0) {
  const definition = getManualShapeLayerDefinition(input2.type);
  const sourceParams = input2.params && typeof input2.params === "object" ? input2.params : {};
  const params = {};
  for (const control of definition.controls) {
    const fallback = definition.params[control.id];
    const value = clamp(finiteNumber(sourceParams[control.id], fallback), control.min, control.max);
    params[control.id] = control.integer ? Math.round(value) : value;
  }
  return {
    id: String(input2.id || `shape-layer-${index + 1}`),
    name: String(input2.name || definition.name).slice(0, 80),
    type: definition.id,
    enabled: input2.enabled !== false,
    opacity: clamp(finiteNumber(input2.opacity, 1), 0, 1),
    seedOffset: clamp(Math.round(finiteNumber(input2.seedOffset, index * 1013)), 0, 2147483647),
    params
  };
}
function getManualShapeDefinition(type) {
  return CATALOG_BY_ID.get(type) ?? CATALOG_BY_ID.get("mountain");
}
function normalizeManualShape(input2 = {}, index = 0) {
  const definition = getManualShapeDefinition(input2.type);
  const scale = input2.scale && typeof input2.scale === "object" ? input2.scale : {};
  const position = input2.position && typeof input2.position === "object" ? input2.position : {};
  const mask = input2.mask && typeof input2.mask === "object" ? input2.mask : {};
  const layers = Array.isArray(input2.layers) ? input2.layers.slice(0, MAX_MANUAL_SHAPE_LAYERS).map(normalizeManualShapeLayer) : [];
  const height = Number(input2.height);
  return {
    id: String(input2.id || `shape-${index + 1}`),
    name: String(input2.name || definition.name).slice(0, 80),
    type: definition.id,
    position: {
      x: clamp(finiteNumber(position.x), -1e5, 1e5),
      z: clamp(finiteNumber(position.z), -1e5, 1e5)
    },
    rotation: clamp(finiteNumber(input2.rotation), -Math.PI * 8, Math.PI * 8),
    scale: {
      x: clamp(Math.abs(Number(scale.x)) || definition.size.x, 8, 1e4),
      z: clamp(Math.abs(Number(scale.z)) || definition.size.z, 8, 1e4)
    },
    height: clamp(Number.isFinite(height) ? height : definition.height, -3e3, 3e3),
    detail: clamp(Number(input2.detail) || 0, 0, 1),
    enabled: input2.enabled !== false,
    opacity: clamp(finiteNumber(input2.opacity, 1), 0, 1),
    blendMode: BLEND_MODE_IDS.has(input2.blendMode) ? input2.blendMode : "add",
    sharpness: clamp(finiteNumber(input2.sharpness, 1), 0.2, 4),
    terraces: clamp(Math.round(finiteNumber(input2.terraces, 0)), 0, 16),
    mask: {
      type: MASK_TYPE_IDS.has(mask.type) ? mask.type : "none",
      invert: mask.invert === true,
      feather: clamp(finiteNumber(mask.feather, 0.32), 0.02, 1),
      strength: clamp(finiteNumber(mask.strength, 1), 0, 1)
    },
    layers,
    seed: clamp(Math.round(Number(input2.seed) || 0), 0, 2147483647)
  };
}
function normalizeManualTerrainDocument(input2) {
  const source = input2 && typeof input2 === "object" ? input2 : {};
  const baseSource = source.baseSource === "procedural" || source.baseSource === "nodes" ? source.baseSource : "flat";
  const shapes = Array.isArray(source.shapes) ? source.shapes.slice(0, 256).map(normalizeManualShape) : [];
  return {
    version: 5,
    baseSource,
    shapes,
    sculpt: source.sculpt && typeof source.sculpt === "object" ? source.sculpt : null,
    surfacePaint: source.surfacePaint && typeof source.surfacePaint === "object" ? source.surfacePaint : null
  };
}
function detailNoise(x, z, seed) {
  const s = seed * 173e-6;
  const a = Math.sin(x * 11.73 + z * 7.91 + s * 37.1);
  const b = Math.sin(x * -21.17 + z * 16.31 + s * 91.7);
  const c = Math.sin((x + z) * 34.13 + s * 17.3);
  return a * 0.5 + b * 0.32 + c * 0.18;
}
function applyManualShapeLayers(profile, shape, x, z, radial, edge) {
  let current = profile;
  for (let index = 0; index < (shape.layers?.length ?? 0); index++) {
    const layer = shape.layers[index];
    if (layer.enabled === false || layer.opacity <= 0) continue;
    const params = layer.params ?? {};
    const seed = shape.seed + layer.seedOffset + index * 1619;
    let target = current;
    if (layer.type === "detail") {
      const scale = Math.max(1, params.scale);
      const coarse = detailNoise(x * scale, z * scale, seed);
      const fine = detailNoise(x * scale * 2.07, z * scale * 2.07, seed + 4099);
      const noise = lerp(coarse, coarse * 0.62 + fine * 0.38, clamp(params.roughness, 0, 1));
      const amplitude = params.strength * (0.1 + Math.abs(current) * 0.34) * edge;
      target = current + noise * amplitude;
    } else if (layer.type === "ridges") {
      const frequency = Math.max(2, Math.round(params.frequency));
      const bend = detailNoise(x * 2.1, z * 2.1, seed) * 0.24;
      const wave = Math.sin((Math.atan2(z, x) + bend) * frequency);
      const ridge = Math.pow(Math.max(0, 1 - Math.abs(wave)), Math.max(0.5, params.sharpness));
      const radialEnvelope = smoothstep(radial / 0.2) * edge;
      target = current * (1 + (ridge - 0.24) * params.strength * radialEnvelope);
    } else if (layer.type === "terraces") {
      const steps = Math.max(2, Math.round(params.steps));
      const stepped = Math.round(current * steps) / steps;
      const softened = lerp(stepped, current, clamp(params.softness, 0, 1));
      target = lerp(current, softened, clamp(params.strength, 0, 1));
    } else if (layer.type === "weathering") {
      const scale = Math.max(1, params.scale);
      const flow = detailNoise(x * scale, z * scale, seed);
      const channels = Math.pow(Math.max(0, 1 - Math.abs(flow)), lerp(3.2, 0.85, clamp(params.channels, 0, 1)));
      const exposed = smoothstep(radial / 0.16) * edge;
      const erosion = params.strength * channels * exposed * (0.08 + Math.abs(current) * 0.28);
      target = current - Math.sign(current || 1) * Math.min(Math.abs(current) * 0.78, erosion);
    }
    current = lerp(current, target, clamp(layer.opacity, 0, 1));
  }
  return current;
}
function evaluateShapeMask(shape, x, z, radial) {
  const mask = shape.mask ?? {};
  let value = 1;
  if (mask.type === "radial") {
    value = smoothstep((1 - radial) / Math.max(0.02, mask.feather));
  } else if (mask.type === "box") {
    value = smoothstep((1 - Math.max(Math.abs(x), Math.abs(z))) / Math.max(0.02, mask.feather));
  } else if (mask.type === "noise") {
    const noise = detailNoise(x * 0.72, z * 0.72, shape.seed + 7919) * 0.5 + 0.5;
    const lo = 0.5 - Math.max(0.02, mask.feather) * 0.5;
    const hi = 0.5 + Math.max(0.02, mask.feather) * 0.5;
    value = smoothstep((noise - lo) / Math.max(1e-3, hi - lo));
  }
  if (mask.invert) value = 1 - value;
  return lerp(1, value, clamp(finiteNumber(mask.strength, 1), 0, 1));
}
function evaluateManualShapeSample(shape, worldX, worldZ) {
  if (shape.enabled === false) return { height: 0, influence: 0 };
  const dx = worldX - shape.position.x;
  const dz = worldZ - shape.position.z;
  const cos = Math.cos(shape.rotation);
  const sin = Math.sin(shape.rotation);
  const x = (dx * cos + dz * sin) / Math.max(1, shape.scale.x);
  const z = (-dx * sin + dz * cos) / Math.max(1, shape.scale.z);
  const radial = Math.hypot(x, z);
  if (Math.abs(x) > 1.12 || Math.abs(z) > 1.12 || radial > 1.16) return { height: 0, influence: 0 };
  const edge = smoothstep((1 - radial) / 0.18);
  const mask = evaluateShapeMask(shape, x, z, radial);
  const noise = detailNoise(x, z, shape.seed) * shape.detail;
  let profile = 0;
  switch (shape.type) {
    case "sharp-peak":
      profile = Math.pow(Math.max(0, 1 - radial), 1.75);
      profile *= 1 + noise * 0.28;
      break;
    case "ridge": {
      const lengthFade = smoothstep((1 - Math.abs(x)) / 0.18);
      const spine = Math.pow(Math.max(0, 1 - Math.abs(z)), 1.75);
      profile = spine * lengthFade * (1 + noise * 0.34);
      break;
    }
    case "valley":
      profile = Math.pow(Math.max(0, 1 - radial), 1.45) * (1 + noise * 0.12);
      break;
    case "canyon": {
      const lengthFade = smoothstep((1 - Math.abs(x)) / 0.2);
      const channel = Math.pow(Math.max(0, 1 - Math.abs(z)), 3.2);
      profile = channel * lengthFade * (1 + noise * 0.16);
      break;
    }
    case "plateau": {
      const top = 1 - smoothstep((radial - 0.58) / 0.38);
      profile = top * edge * (1 + noise * 0.12 * smoothstep((radial - 0.4) / 0.5));
      break;
    }
    case "crater": {
      const rim = Math.exp(-Math.pow((radial - 0.68) / 0.14, 2));
      const bowl = Math.exp(-Math.pow(radial / 0.48, 2));
      profile = (rim - bowl * 0.72) * edge * (1 + noise * 0.16);
      break;
    }
    case "mountain":
    default: {
      const cone = Math.pow(Math.max(0, 1 - radial), 1.15);
      const ridges = 1 + Math.sin(Math.atan2(z, x) * 7 + shape.seed * 0.01) * shape.detail * 0.12 * radial;
      profile = cone * ridges * (1 + noise * 0.3);
      break;
    }
  }
  profile = applyManualShapeLayers(profile, shape, x, z, radial, edge);
  const signed = Math.sign(profile);
  let shapedProfile = Math.pow(Math.abs(profile), shape.sharpness ?? 1) * signed;
  if (shape.terraces > 0) {
    const steps = Math.max(1, shape.terraces);
    shapedProfile = Math.round(shapedProfile * steps) / steps;
  }
  return {
    height: shapedProfile * edge * mask * shape.height,
    influence: clamp(edge * mask, 0, 1)
  };
}
function blendManualShapeHeight(current, shape, sample) {
  if (!sample?.influence || shape.enabled === false) return current;
  const opacity = clamp(finiteNumber(shape.opacity, 1), 0, 1);
  if (opacity <= 0) return current;
  const contribution = sample.height;
  switch (shape.blendMode) {
    case "subtract":
      return current - Math.abs(contribution) * opacity;
    case "max":
      return lerp(current, Math.max(current, contribution), opacity);
    case "min":
      return lerp(current, Math.min(current, contribution), opacity);
    case "replace":
      return lerp(current, contribution, opacity * sample.influence);
    case "average":
      return lerp(current, (current + contribution) * 0.5, opacity * sample.influence);
    case "add":
    default:
      return current + contribution * opacity;
  }
}
export {
  applyTerrainShapeUniforms as a,
  applyTerrainShadingUniforms as b,
  blendManualShapeHeight as c,
  compileTerrainGraph as d,
  evaluateManualShapeSample as e,
  createBlankGraph as f,
  makeGraphNode as m,
  normalizeManualTerrainDocument as n
};
//# sourceMappingURL=generation-gKe3IrhX.js.map
