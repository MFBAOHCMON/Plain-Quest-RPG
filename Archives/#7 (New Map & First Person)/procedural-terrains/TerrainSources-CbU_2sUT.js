import { b as SURFACE_TEXTURE_ROLE_COUNT, a as SURFACE_TEXTURE_ROWS, c as SURFACE_TEXTURE_VARIANT_COUNT } from "./SurfaceTextureRoles-tRGhAZXG.js";
import * as THREE from "three";
import { d as defaultLegacyStack, g as generateStackGLSL, p as packStackUniforms, m as migrateStack } from "./noiseStackCodegen-0ESotjGR.js";
import { e as evaluateManualShapeSample, c as blendManualShapeHeight, d as compileTerrainGraph, n as normalizeManualTerrainDocument } from "./generation-gKe3IrhX.js";
import { zlibSync, unzlibSync } from "fflate";
const SURFACE_ARRAY_UNIFORMS = (
  /* glsl */
  `
#ifdef SURFACE_ARRAYS
uniform highp sampler2DArray uSurfDiffuse;
uniform highp sampler2DArray uSurfProps;
uniform vec4 uSurfaceRoleMap[13];
uniform vec3 uSurfaceRoleTint[13];
uniform float uSurfaceAssetSize[64];
uniform vec4 uSurfaceGraphParams[128];
#ifdef SURFACE_PAINT_LAYERS
#define uSurfacePaintArray uPaintBiomeTexture
#endif
uniform float uSurfacePaintEnabled;
uniform int uSurfaceContributions;
uniform vec4 uSurfacePaintRegion;
uniform float uSurfacePaintOpacity[32];
uniform vec4 uSurfacePaintMap[32];
uniform vec3 uSurfacePaintTint[32];
#else
uniform sampler2D uSurfDiffuse;
uniform sampler2D uSurfProps;
#endif
`
);
const SURFACE_ARRAY_FUNCTIONS = (
  /* glsl */
  `
#ifdef SURFACE_ARRAYS
vec3 pbrWorldDx;
vec3 pbrWorldDy;
vec3 pbrMapped(vec3 p,vec4 m){float c=cos(m.y),s=sin(m.y);p.xz=mat2(c,-s,s,c)*p.xz+m.zw;return p;}
float pbrPaintWeight(vec2 p,int layer){
#ifndef SURFACE_PAINT_LAYERS
return 0.0;
#else
  if(uSurfacePaintEnabled<0.5||layer<0||layer>31)return 0.0;
  vec2 uv=(p-uSurfacePaintRegion.xy)/uSurfacePaintRegion.zw;
  if(any(lessThan(uv,vec2(0)))||any(greaterThanEqual(uv,vec2(1))))return 0.0;
  vec2 pixel=uv*1024.0,tile=floor(pixel/256.0);
  float page=(tile.y*4.0+tile.x)*8.0+float(layer/4);
  vec4 weights=textureLod(uSurfacePaintArray,vec3((mod(pixel,256.0)+1.0)/258.0,page),0.0);
  int c=layer-layer/4*4;return c==0?weights.r:c==1?weights.g:c==2?weights.b:weights.a;
#endif
}
vec2 pbrHash(vec2 p) {return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
void pbrPatch(vec2 uv, vec2 dx, vec2 dy, vec2 cell, float layer, out vec4 color, out vec4 props) {
  // Offset-only patches preserve directional strata and normal-map axes.
  // A half-tile offset left most patches strongly correlated. Spread the
  // source phase over several tiles while keeping each patch orientation.
  vec2 offset=pbrHash(cell+layer*17.13)*(uSurfBreakup*4.0);
  color=textureGrad(uSurfDiffuse,vec3(uv+offset,layer),dx,dy);
  props=textureGrad(uSurfProps,vec3(uv+offset,layer),dx,dy);
}
void pbrPlane(vec2 uv,vec2 dx,vec2 dy,float layer,out vec4 color,out vec4 props) {
  if(uSurfBreakup<0.001){pbrPatch(uv,dx,dy,vec2(0),layer,color,props);return;}
  vec2 skew=vec2(uv.x-uv.y*0.57735027,uv.y*1.15470054);
  vec2 cell=floor(skew),f=fract(skew),a,b,c;vec3 weights;
  if(f.x+f.y<1.0){a=cell;b=cell+vec2(1,0);c=cell+vec2(0,1);weights=vec3(1.0-f.x-f.y,f.x,f.y);}
  else{a=cell+vec2(1);b=cell+vec2(0,1);c=cell+vec2(1,0);weights=vec3(f.x+f.y-1.0,1.0-f.x,1.0-f.y);}
  weights=weights*weights*weights;weights/=max(dot(weights,vec3(1)),0.0001);
  vec4 ca,cb,cc,pa,pb,pc;
  pbrPatch(uv,dx,dy,a,layer,ca,pa);pbrPatch(uv,dx,dy,b,layer,cb,pb);pbrPatch(uv,dx,dy,c,layer,cc,pc);
  color=ca*weights.x+cb*weights.y+cc*weights.z;
  props=pa*weights.x+pb*weights.y+pc*weights.z;
}
SurfMaterialSample pbrAsset(int layer,vec3 wp,vec3 blend,vec3 ng,float scale) {
  float metres=max(uSurfaceAssetSize[layer],0.01)*max(scale,0.01);
  float frequency=max(uSurfScale,0.01)/max(metres,0.01);
  vec3 p=wp*frequency;
  vec3 dpdx=pbrWorldDx*frequency,dpdy=pbrWorldDy*frequency;
  // Switch to a world-anchored macro sample once a detail tile approaches
  // subpixel size. The transition depends on pixel footprint, not the camera
  // origin, so it remains stable across chunks and during exports.
  float footprint=max(length(dpdx),length(dpdy));
  float macroWeight=smoothstep(0.28,0.70,footprint);
  vec3 sampleP=macroWeight>0.999?p*0.125:p;
  float sampleScale=macroWeight>0.999?0.125:1.0;
  vec4 cx,cy,cz,px,py,pz;
  pbrPlane(sampleP.zy,dpdx.zy*sampleScale,dpdy.zy*sampleScale,float(layer),cx,px);
  pbrPlane(sampleP.xz,dpdx.xz*sampleScale,dpdy.xz*sampleScale,float(layer),cy,py);
  pbrPlane(sampleP.xy,dpdx.xy*sampleScale,dpdy.xy*sampleScale,float(layer),cz,pz);
  if(macroWeight>0.001 && macroWeight<0.999){
    vec4 mx,my,mz,qx,qy,qz;vec3 macroP=p*0.125;
    pbrPlane(macroP.zy,dpdx.zy*0.125,dpdy.zy*0.125,float(layer),mx,qx);
    pbrPlane(macroP.xz,dpdx.xz*0.125,dpdy.xz*0.125,float(layer),my,qy);
    pbrPlane(macroP.xy,dpdx.xy*0.125,dpdy.xy*0.125,float(layer),mz,qz);
    cx=mix(cx,mx,macroWeight);cy=mix(cy,my,macroWeight);cz=mix(cz,mz,macroWeight);
    px=mix(px,qx,macroWeight);py=mix(py,qy,macroWeight);pz=mix(pz,qz,macroWeight);
  }
  vec2 nx=px.rg*2.0-1.0,ny=py.rg*2.0-1.0,nz=pz.rg*2.0-1.0;
  vec3 bump=vec3(0,nx.y,nx.x)*blend.x+vec3(ny.x,0,ny.y)*blend.y+vec3(nz.x,nz.y,0)*blend.z;
  bump-=ng*dot(bump,ng);bump*=mix(1.0,0.35,macroWeight);
  SurfMaterialSample s;s.albedo=cx.rgb*blend.x+cy.rgb*blend.y+cz.rgb*blend.z;
  s.normal=normalize(ng+bump);s.rough=px.b*blend.x+py.b*blend.y+pz.b*blend.z;
  s.ao=px.a*blend.x+py.a*blend.y+pz.a*blend.z;s.height=cx.a*blend.x+cy.a*blend.y+cz.a*blend.z;s.missing=0.0;return s;
}
SurfMaterialSample pbrRole(int role,vec3 wp,vec3 blend,vec3 ng) {
  vec4 mapping=uSurfaceRoleMap[role];
  SurfMaterialSample s=pbrAsset(int(mapping.x),wp,blend,ng,mapping.w);
  if(mapping.y>=0.0){
    SurfMaterialSample b=pbrAsset(int(mapping.y),wp,blend,ng,mapping.w);
    float k=smoothstep(0.3,0.7,vnoise(wp.xz*0.05));
    s.albedo=mix(s.albedo,b.albedo,k);s.normal=normalize(mix(s.normal,b.normal,k));s.rough=mix(s.rough,b.rough,k);s.ao=mix(s.ao,b.ao,k);
  }
  s.albedo*=uSurfaceRoleTint[role];s.albedo*=1.0-mapping.z*0.35;s.rough=max(0.08,s.rough*(1.0-mapping.z));return s;
}
#endif
`
);
function syncSurfaceMaterialBackend(material) {
  if (!material?.uniforms?.uSurfaceArrayMode) return;
  const enabled = material.uniforms.uSurfaceArrayMode.value > 0.5;
  const contributions = material.uniforms.uSurfaceContributions?.value || 4;
  if (material.defines?.SURFACE_CONTRIBUTIONS !== contributions) {
    material.defines || (material.defines = {});
    material.defines.SURFACE_CONTRIBUTIONS = contributions;
    material.needsUpdate = true;
  }
  const paint = enabled && material.uniforms.uSurfacePaintEnabled?.value > 0.5;
  if (Boolean(material.defines?.SURFACE_PAINT_LAYERS) !== paint) {
    material.defines || (material.defines = {});
    if (paint) material.defines.SURFACE_PAINT_LAYERS = 1;
    else delete material.defines.SURFACE_PAINT_LAYERS;
    material.needsUpdate = true;
  }
  if (paint && material.uniforms.uPaintBiomeTexture) material.uniforms.uPaintBiomeTexture.value = material.uniforms.uSurfacePaintArray.value;
  const graph = enabled && material.fragmentShader.includes("/*SURFACE_GRAPH_BEGIN*/") ? material.uniforms.uSurfaceGraphCode?.value || "" : "";
  if (material.userData.surfaceGraph !== graph || graph && !material.fragmentShader.includes(graph)) {
    material.fragmentShader = material.fragmentShader.replace(/\/\*SURFACE_GRAPH_BEGIN\*\/[\s\S]*?\/\*SURFACE_GRAPH_END\*\//, `/*SURFACE_GRAPH_BEGIN*/
${graph}
/*SURFACE_GRAPH_END*/`);
    material.defines || (material.defines = {});
    if (graph) material.defines.SURFACE_GRAPH_ACTIVE = 1;
    else delete material.defines.SURFACE_GRAPH_ACTIVE;
    material.userData.surfaceGraph = graph;
    material.needsUpdate = true;
  }
  if (Boolean(material.defines?.SURFACE_ARRAYS) === enabled) return;
  material.defines || (material.defines = {});
  if (enabled) material.defines.SURFACE_ARRAYS = 1;
  else delete material.defines.SURFACE_ARRAYS;
  material.needsUpdate = true;
}
function installSurfaceMaterialBackend(material) {
  const previous = material.onBeforeRender;
  material.onBeforeRender = function(...args) {
    syncSurfaceMaterialBackend(this);
    previous?.apply(this, args);
  };
  syncSurfaceMaterialBackend(material);
  return material;
}
function miniBevelPoint(x, z, half, bevel = 0, rounded = false, hexagon = false) {
  if (hexagon) {
    const extent = Math.max(Math.abs(x), Math.abs(x) * 0.5 + Math.abs(z) * Math.sqrt(3) / 2);
    const scale = extent > 0 ? Math.min(1, half * Math.sqrt(3) / 2 / extent) : 1;
    return [x * scale, z * scale];
  }
  if (rounded && bevel > 0) {
    const center = half - bevel;
    const qx = Math.max(Math.abs(x) - center, 0);
    const qz = Math.max(Math.abs(z) - center, 0);
    const length = Math.hypot(qx, qz);
    if (length > bevel) return [
      Math.sign(x) * (Math.min(Math.abs(x), center) + qx * bevel / length),
      Math.sign(z) * (Math.min(Math.abs(z), center) + qz * bevel / length)
    ];
    return [x, z];
  }
  const cut = Math.max(0, Math.abs(x) + Math.abs(z) - (2 * half - bevel)) * 0.5;
  return [x - Math.sign(x) * cut, z - Math.sign(z) * cut];
}
function miniFootprint(half, bevel = 0, rounded = false, hexagon = false) {
  if (hexagon) {
    const a = half * Math.sqrt(3) / 2;
    return [[0, half], [a, half / 2], [a, -half / 2], [0, -half], [-a, -half / 2], [-a, half / 2]];
  }
  const b = Math.min(half, Math.max(0, bevel));
  if (b === 0) return [[-half, half], [half, half], [half, -half], [-half, -half]];
  if (rounded) {
    const c = half - b;
    const centers = [[c, c], [c, -c], [-c, -c], [-c, c]];
    return centers.flatMap(([x, z], corner) => Array.from({ length: 17 }, (_, step) => {
      const angle = Math.PI * 0.5 - corner * Math.PI * 0.5 - step * Math.PI / 32;
      return [x + Math.cos(angle) * b, z + Math.sin(angle) * b];
    }));
  }
  return [
    [-half + b, half],
    [half - b, half],
    [half, half - b],
    [half, -half + b],
    [half - b, -half],
    [-half + b, -half],
    [-half, -half + b],
    [-half, half - b]
  ];
}
function sampleMiniHeight(at, res, half, x, z) {
  const i = Math.max(0, Math.min(res, (x / (2 * half) + 0.5) * res));
  const j = Math.max(0, Math.min(res, (z / (2 * half) + 0.5) * res));
  const i0 = Math.floor(i);
  const j0 = Math.floor(j);
  const i1 = Math.min(res, i0 + 1);
  const j1 = Math.min(res, j0 + 1);
  const a = at(i0, j0) * (1 - (i - i0)) + at(i1, j0) * (i - i0);
  const b = at(i0, j1) * (1 - (i - i0)) + at(i1, j1) * (i - i0);
  return a * (1 - (j - j0)) + b * (j - j0);
}
const MINI_BEVEL_GLSL = (
  /* glsl */
  `
uniform float uMiniHexagon;
float miniBevelDistance(vec2 p, float halfWidth, float bevel, float rounded) {
  if (uMiniHexagon > 0.5) {
    vec2 q = abs(p);
    return halfWidth * 0.866025404 - max(q.x, dot(q, vec2(0.5, 0.866025404)));
  }
  if (rounded > 0.5 && bevel > 0.0) {
    vec2 q = abs(p) - (halfWidth - bevel);
    return bevel - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
  }
  return min(halfWidth - max(abs(p.x), abs(p.y)),
    (2.0 * halfWidth - bevel - abs(p.x) - abs(p.y)) * 0.70710678);
}
vec2 miniBevelPoint(vec2 p, float halfWidth, float bevel, float rounded) {
  if (uMiniHexagon > 0.5) {
    vec2 q = abs(p);
    float extent = max(q.x, dot(q, vec2(0.5, 0.866025404)));
    return p * min(1.0, halfWidth * 0.866025404 / max(extent, 1e-6));
  }
  if (rounded > 0.5 && bevel > 0.0) {
    vec2 center = vec2(halfWidth - bevel);
    vec2 q = max(abs(p) - center, 0.0);
    float len = length(q);
    if (len > bevel) return sign(p) * (min(abs(p), center) + q * (bevel / len));
    return p;
  }
  float cut = max(0.0, abs(p.x) + abs(p.y) - (2.0 * halfWidth - bevel)) * 0.5;
  return p - sign(p) * cut;
}
`
);
const PALETTE_UNIFORMS_GLSL = (
  /* glsl */
  `
uniform float uTerrainSpecular; // geographic terrain stays matte
uniform vec3 uColDeep;
uniform vec3 uColShallow;
uniform vec3 uColSand;
uniform vec3 uColDune;
uniform vec3 uColDryGrass;
uniform vec3 uColGrass;
uniform vec3 uColForest;
uniform vec3 uColJungle;
uniform vec3 uColSwamp;
uniform vec3 uColTundra;
uniform vec3 uColRedRock;
uniform vec3 uColRedRock2;
uniform vec3 uColRock;
uniform vec3 uColRockHi;
uniform vec3 uColSnow;
uniform vec3 uColFoam;

uniform float uPaletteSaturation;
uniform float uPaletteContrast;
uniform vec3  uPaletteTint;
uniform vec3  uTerrainSunCol;
uniform float uTerrainSunIntensity;
uniform vec3  uTerrainSkyAmb;
uniform vec3  uTerrainBounce;

// Used by computeTerrainAlbedo — must be declared before TERRAIN_COLOR_FUNCTIONS_GLSL.
uniform float uSnowLine;

// Slope gates (Materials realism). Defaults reproduce the previously hard-coded
// thresholds, so scenes that never touch the sliders render identically.
uniform float uRockSlopeLo;   // slope where rock starts bleeding in   (was 0.42)
uniform float uRockSlopeHi;   // slope of full rock exposure           (was 0.72)
uniform float uSnowSlopeMin;  // slope below which snow holds fully    (was 0.30)
uniform float uSnowSlopeMax;  // slope above which snow sheds entirely (was 0.62)

// Ridge accent: brightens convex crests in the AO term. 0 (default) = off.
uniform float uAORidge;
`
);
const TERRAIN_COLOR_FUNCTIONS_GLSL = (
  /* glsl */
  `
vec3 applyPalettePost(vec3 col) {
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, uPaletteSaturation);
  col = (col - 0.5) * uPaletteContrast + 0.5;
  col *= uPaletteTint;
  return max(col, vec3(0.0));
}

// Compute terrain albedo from climate, biome weights, height, slope.
// Returns albedo before lighting; also outputs snow/shore/micro helpers.
struct TerrainColorResult {
  vec3 albedo;
  float snow;
  float sandBand;
  float flatness;
  float rockBlend;
};

// microN is the high-frequency albedo grain noise, supplied by the caller so
// the same function serves both the flat board (a plain xz value noise) and the
// planet (triplanar, to avoid sphere stretching) without forking.
TerrainColorResult computeTerrainAlbedo(
  Climate cl, BiomeWeights bw,
  float hC, float hRel, float h01, float slope, float detail, float jitter, float microN
) {
  TerrainColorResult res;
  float tempEff = clamp(cl.temp - h01 * 0.55, 0.0, 1.0);
  float veg = vegetationDensity(cl, h01, slope);
  float jt = jitter * 0.06;

  vec3 hotBand = mix(uColDune,
    mix(uColDryGrass, uColJungle, smoothstep(0.45, 0.75, cl.moist)),
    smoothstep(0.20, 0.50, cl.moist));
  vec3 midBand = mix(uColDryGrass,
    mix(uColGrass, uColForest, veg * (0.5 + 0.5 * smoothstep(0.35, 0.65, detail))),
    smoothstep(0.22, 0.52, cl.moist));
  vec3 coldBand = mix(uColTundra, mix(uColTundra, uColForest * 0.85, veg),
    smoothstep(0.30, 0.60, cl.moist));

  vec3 lowland = mix(coldBand, midBand, smoothstep(0.20, 0.38, tempEff + jt));
  lowland = mix(lowland, hotBand, smoothstep(0.55, 0.72, tempEff + jt));
  lowland = mix(lowland, uColSwamp, bw.wetland * 0.8);

  float sandBand = (mix(3.0, 9.0, smoothstep(0.30, 0.70, tempEff)) + jitter * 4.0)
                 * (1.0 - bw.wetland * 0.85);
  vec3 albedo = mix(uColSand, lowland, smoothstep(sandBand * 0.4, max(sandBand, 0.3), hRel));

  float band = fract(h01 * 14.0 + detail * 0.15);
  vec3 canyonCol = mix(uColRedRock, uColRedRock2, smoothstep(0.25, 0.75, band));
  albedo = mix(albedo, canyonCol, bw.canyon * smoothstep(1.0, 6.0, hRel));

  float highBlend = smoothstep(0.30, 0.62, h01 + jitter * 0.08);
  albedo = mix(albedo, uColRockHi, highBlend * 0.65 * (1.0 - bw.desert * 0.7));

  float rockBlend = smoothstep(uRockSlopeLo, uRockSlopeHi, slope + jitter * 0.06);
  vec3 slopeRock = mix(mix(uColRock, uColRockHi, detail), uColRedRock, bw.canyon * 0.8);
  albedo = mix(albedo, slopeRock, rockBlend);

  float snowLine01 = uSnowLine * (0.40 + 1.20 * cl.temp);
  float flatness = 1.0 - smoothstep(uSnowSlopeMin, uSnowSlopeMax, slope);
  float snow = smoothstep(snowLine01 - 0.03, snowLine01 + 0.05, h01 + jitter * 0.04) * flatness;
  snow = max(snow, (1.0 - smoothstep(0.02, 0.10, tempEff)) * (1.0 - smoothstep(0.25, 0.50, slope)));
  snow *= 1.0 - bw.desert;
  albedo = mix(albedo, uColSnow, snow);

  // Terrain owns only the physical ground albedo. Water color, absorption and
  // underwater tint are composited by the water/underwater passes. Baking a
  // uColDeep tint into terrain here made blue ground visible whenever the water
  // wet mask and a rendered LOD triangle disagreed at the shoreline.

  float micro = mix(0.20, 0.06, max(bw.desert * (1.0 - rockBlend), bw.wetland * 0.8));
  micro = mix(micro, 0.30, max(rockBlend * 0.6, bw.canyon * 0.4));
  albedo *= (1.0 - micro * 0.5) + micro * microN;

  res.albedo = applyPalettePost(albedo);
  res.snow = snow;
  res.sandBand = sandBand;
  res.flatness = flatness;
  res.rockBlend = rockBlend;
  return res;
}

// Ridge accent: convex is the positive counterpart of the concavity AO term
// (crest sticking up above its neighbours). Brightens crests so alpine ridges
// catch light; capped so lighting never blows out. uAORidge 0 = exact no-op.
float applyRidgeAccent(float ao, float convex) {
  return min(ao * (1.0 + uAORidge * clamp(convex, 0.0, 1.0) * 0.45), 1.25);
}

vec3 terrainBiomeDebugColor(BiomeWeights bw, float h01) {
  vec3 dbg = vec3(0.20, 0.50, 0.25);
  dbg = mix(dbg, uColDune, bw.desert);
  dbg = mix(dbg, uColRedRock, bw.canyon);
  dbg = mix(dbg, uColShallow, bw.wetland);
  dbg = mix(dbg, uColRockHi, bw.mountains * smoothstep(0.3, 0.6, h01));
  return applyPalettePost(dbg);
}

vec3 terrainLighting(vec3 albedo, vec3 n, vec3 sunDir, float ao,
  float snow, float sandBand, float hRel, float flatness, float bwWetland,
  float proceduralSheen, vec3 viewDir) {
  float diff = max(dot(n, sunDir), 0.0);
  vec3 sunCol = uTerrainSunCol * uTerrainSunIntensity;
  vec3 skyAmb = uTerrainSkyAmb * 0.50 * (n.y * 0.5 + 0.5);
  vec3 bounce = uTerrainBounce * 0.25 * (1.0 - n.y * 0.5);
  // Keep the 1.0.0-b lighting baseline authoritative. The later procedural
  // cloud-mask projection could suppress nearly all direct light over a tile,
  // which made a correctly baked terrain look flat and unlit.
  vec3 col = albedo * (sunCol * diff + skyAmb + bounce) * ao;

  float spec = pow(max(dot(reflect(-sunDir, n), viewDir), 0.0), 32.0);
  float shoreSheen = 1.0 - smoothstep(0.0, max(sandBand, 0.5), abs(hRel));
  col += spec * (snow * 0.30 + shoreSheen * 0.10 + bwWetland * flatness * 0.15) * proceduralSheen * uTerrainSpecular;
  return col;
}
`
);
const SURFACE_TEXTURE_UNIFORMS_GLSL = (
  /* glsl */
  `
${SURFACE_ARRAY_UNIFORMS}
uniform float uSurfMode;        // 0 = procedural colours, 1 = custom texture atlas
uniform float uSurfAmount;      // master blend of textures over colour (0..1)
uniform float uSurfReveal;      // fades prepared textures in after GPU upload
uniform float uSurfTint;        // legacy, unused by the palette-role path
uniform float uSurfPaletteInfluence; // 0 = raw texture, 1 = palette role recolour
uniform float uSurfScale;       // global texture repeat multiplier
uniform float uSurfBreakup;     // stochastic per-tile transform
uniform float uSurfBlend;       // 0 = dominant role, 1 = blend with next strongest role
uniform float uSurfTransition;  // 0 = historical mask widths, 1 = broad material transitions
uniform float uSurfNormalAmt;   // strength of texture normal relief
uniform float uSurfRoughAmt;    // how much sampled roughness drives the sheen
uniform float uSurfAOAmt;       // how much sampled AO darkens crevices
uniform float uSurfTriplanar;   // 1 = triplanar, 0 = planar world-XZ only
uniform float uSurfNear;        // full-texture distance (m)
uniform float uSurfFar;         // texture fades to colour beyond this (m)
uniform float uSurfTile[${SURFACE_TEXTURE_ROLE_COUNT}];
uniform float uSurfRolePresent[${SURFACE_TEXTURE_ROLE_COUNT}];
uniform float uSurfPresent[${SURFACE_TEXTURE_ROWS}]; // legacy/debug metadata
`
);
const SURFACE_SAMPLE_GLSL = (
  /* glsl */
  `
struct SurfMaterialSample {
  vec3 albedo;
  vec3 normal;
  float ao;
  float rough;
  float missing;
  float height;
};
SurfMaterialSample surfMixSamples(SurfMaterialSample a, SurfMaterialSample b, float k) {
  SurfMaterialSample outS;
  outS.albedo = mix(a.albedo, b.albedo, k);
  outS.normal = normalize(mix(a.normal, b.normal, k));
  outS.rough = mix(a.rough, b.rough, k);
  outS.ao = mix(a.ao, b.ao, k);
  outS.missing = mix(a.missing, b.missing, k);
  outS.height = mix(a.height, b.height, k);
  return outS;
}
SurfMaterialSample pbrHeightMix(SurfMaterialSample a,SurfMaterialSample b,float k,float contrast){
  if(k<=0.0)return a;if(k>=1.0)return b;
  float h=max(a.height+1.0-k,b.height+k)-max(contrast,0.001);
  float wa=max(0.0,a.height+1.0-k-h)*(1.0-k),wb=max(0.0,b.height+k-h)*k;
  return surfMixSamples(a,b,wb/max(wa+wb,0.0001));
}
`
);
const SURFACE_TEXTURE_FUNCTIONS_GLSL = (
  /* glsl */
  `
const int SURF_ROLE_COUNT = ${SURFACE_TEXTURE_ROLE_COUNT};
const int SURF_VARIANT_COUNT = ${SURFACE_TEXTURE_VARIANT_COUNT};
const float SURF_ROWS = ${SURFACE_TEXTURE_ROWS}.0;
const float SURF_INSET = 0.006;

struct SurfaceTexResult {
  vec3 albedo;
  vec3 normal;
  float ao;
  float rough;
  float amount;
};

${SURFACE_SAMPLE_GLSL}

${SURFACE_ARRAY_FUNCTIONS}

struct SurfRoleWeights {
  float sand;
  float dune;
  float dryGrass;
  float grass;
  float forest;
  float jungle;
  float swamp;
  float tundra;
  float redRock;
  float redRock2;
  float rock;
  float rockHi;
  float snow;
};

float surfRenderRowFi(int roleIndex) {
  return float(roleIndex * SURF_VARIANT_COUNT);
}

vec2 surfAtlasUV(float rowFi, vec2 uv) {
  float v = fract(uv.y);
  v = (rowFi + SURF_INSET + v * (1.0 - 2.0 * SURF_INSET)) / SURF_ROWS;
  return vec2(fract(uv.x), v);
}

float surfTileForRole(int roleIndex) {
  if (roleIndex == 0) return uSurfTile[0];
  if (roleIndex == 1) return uSurfTile[1];
  if (roleIndex == 2) return uSurfTile[2];
  if (roleIndex == 3) return uSurfTile[3];
  if (roleIndex == 4) return uSurfTile[4];
  if (roleIndex == 5) return uSurfTile[5];
  if (roleIndex == 6) return uSurfTile[6];
  if (roleIndex == 7) return uSurfTile[7];
  if (roleIndex == 8) return uSurfTile[8];
  if (roleIndex == 9) return uSurfTile[9];
  if (roleIndex == 10) return uSurfTile[10];
  if (roleIndex == 11) return uSurfTile[11];
  return uSurfTile[12];
}

float surfRoleReady(int roleIndex) {
  if (roleIndex == 0) return uSurfRolePresent[0];
  if (roleIndex == 1) return uSurfRolePresent[1];
  if (roleIndex == 2) return uSurfRolePresent[2];
  if (roleIndex == 3) return uSurfRolePresent[3];
  if (roleIndex == 4) return uSurfRolePresent[4];
  if (roleIndex == 5) return uSurfRolePresent[5];
  if (roleIndex == 6) return uSurfRolePresent[6];
  if (roleIndex == 7) return uSurfRolePresent[7];
  if (roleIndex == 8) return uSurfRolePresent[8];
  if (roleIndex == 9) return uSurfRolePresent[9];
  if (roleIndex == 10) return uSurfRolePresent[10];
  if (roleIndex == 11) return uSurfRolePresent[11];
  return uSurfRolePresent[12];
}

float surfTileInv(float tile) {
  return max(uSurfScale, 0.01) / max(tile, 0.01);
}

vec2 surfRandomizedUV(vec2 uv, float roleFi, float salt) {
  float amt = clamp(uSurfBreakup, 0.0, 1.0);
  if (amt < 0.001) return uv;

  vec2 cell = floor(uv);
  vec2 p = fract(uv);
  vec2 key = cell + vec2(roleFi * 19.17 + salt, roleFi * 5.83 - salt);
  float h0 = hash12(key);
  float h1 = hash12(key + vec2(17.7, 3.1));
  float h2 = hash12(key + vec2(5.9, 41.3));
  float h3 = hash12(key + vec2(29.1, 11.7));
  float h4 = hash12(key + vec2(73.4, 2.6));

  if (h0 < 0.5) p.x = 1.0 - p.x;
  if (h1 < 0.5) p.y = 1.0 - p.y;
  float rot = floor(h2 * 4.0);
  if (rot > 2.5) {
    p = vec2(1.0 - p.y, p.x);
  } else if (rot > 1.5) {
    p = vec2(1.0 - p.x, 1.0 - p.y);
  } else if (rot > 0.5) {
    p = vec2(p.y, 1.0 - p.x);
  }

  float scale = mix(1.0, mix(0.72, 1.36, h3), amt);
  vec2 offset = (vec2(h4, hash12(key + vec2(9.4, 91.2))) - 0.5) * amt;
  p = (p - 0.5) * scale + 0.5 + offset;
  return cell + p;
}

#ifndef SURFACE_ARRAYS
vec3 surfTriRole(sampler2D atlas, int roleIndex, vec3 wp, vec3 blend, float tile) {
  float inv = surfTileInv(tile);
  float roleFi = float(roleIndex);
  float rowFi = surfRenderRowFi(roleIndex);
  vec2 uvX = surfRandomizedUV(wp.zy * inv, roleFi, 1.0);
  vec2 uvY = surfRandomizedUV(wp.xz * inv, roleFi, 2.0);
  vec2 uvZ = surfRandomizedUV(wp.xy * inv, roleFi, 3.0);
  vec3 cx = texture2D(atlas, surfAtlasUV(rowFi, uvX)).rgb;
  vec3 cy = texture2D(atlas, surfAtlasUV(rowFi, uvY)).rgb;
  vec3 cz = texture2D(atlas, surfAtlasUV(rowFi, uvZ)).rgb;
  return cx * blend.x + cy * blend.y + cz * blend.z;
}

vec3 surfTriNormalRole(int roleIndex, vec3 wp, vec3 blend, float tile, vec3 nGeo) {
  float inv = surfTileInv(tile);
  float roleFi = float(roleIndex);
  float rowFi = surfRenderRowFi(roleIndex);
  vec2 uvX = surfRandomizedUV(wp.zy * inv, roleFi, 4.0);
  vec2 uvY = surfRandomizedUV(wp.xz * inv, roleFi, 5.0);
  vec2 uvZ = surfRandomizedUV(wp.xy * inv, roleFi, 6.0);
  vec2 tx = texture2D(uSurfProps, surfAtlasUV(rowFi, uvX)).rg * 2.0 - 1.0;
  vec2 ty = texture2D(uSurfProps, surfAtlasUV(rowFi, uvY)).rg * 2.0 - 1.0;
  vec2 tz = texture2D(uSurfProps, surfAtlasUV(rowFi, uvZ)).rg * 2.0 - 1.0;
  tx.y = -tx.y;
  ty.y = -ty.y;
  tz.y = -tz.y;
  vec3 wX = normalize(nGeo + vec3(0.0, tx.y, tx.x));
  vec3 wY = normalize(nGeo + vec3(ty.x, 0.0, ty.y));
  vec3 wZ = normalize(nGeo + vec3(tz.x, tz.y, 0.0));
  return normalize(wX * blend.x + wY * blend.y + wZ * blend.z);
}

vec2 surfTriPropertiesRole(int roleIndex, vec3 wp, vec3 blend, float tile) {
  float inv = surfTileInv(tile);
  float roleFi = float(roleIndex);
  float rowFi = surfRenderRowFi(roleIndex);
  vec2 uvX = surfRandomizedUV(wp.zy * inv, roleFi, 8.0);
  vec2 uvY = surfRandomizedUV(wp.xz * inv, roleFi, 9.0);
  vec2 uvZ = surfRandomizedUV(wp.xy * inv, roleFi, 10.0);
  vec2 cx = texture2D(uSurfProps, surfAtlasUV(rowFi, uvX)).ba;
  vec2 cy = texture2D(uSurfProps, surfAtlasUV(rowFi, uvY)).ba;
  vec2 cz = texture2D(uSurfProps, surfAtlasUV(rowFi, uvZ)).ba;
  return cx * blend.x + cy * blend.y + cz * blend.z;
}

#endif
vec3 surfPaletteForRole(int roleIndex) {
  if (roleIndex == 0) return applyPalettePost(uColSand);
  if (roleIndex == 1) return applyPalettePost(uColDune);
  if (roleIndex == 2) return applyPalettePost(uColDryGrass);
  if (roleIndex == 3) return applyPalettePost(uColGrass);
  if (roleIndex == 4) return applyPalettePost(uColForest);
  if (roleIndex == 5) return applyPalettePost(uColJungle);
  if (roleIndex == 6) return applyPalettePost(uColSwamp);
  if (roleIndex == 7) return applyPalettePost(uColTundra);
  if (roleIndex == 8) return applyPalettePost(uColRedRock);
  if (roleIndex == 9) return applyPalettePost(uColRedRock2);
  if (roleIndex == 10) return applyPalettePost(uColRock);
  if (roleIndex == 11) return applyPalettePost(uColRockHi);
  return applyPalettePost(uColSnow);
}

SurfMaterialSample surfSampleRole(int roleIndex, vec3 wp, vec3 blend, vec3 nGeo) {
  #ifdef SURFACE_ARRAYS
  return pbrRole(roleIndex,wp,blend,nGeo);
  #else
  SurfMaterialSample s;
  float tile = surfTileForRole(roleIndex);
  s.albedo = surfTriRole(uSurfDiffuse, roleIndex, wp, blend, tile);
  s.normal = nGeo;
  if (uSurfNormalAmt > 0.001) {
    s.normal = surfTriNormalRole(roleIndex, wp, blend, tile, nGeo);
  }
  vec2 properties = surfTriPropertiesRole(roleIndex, wp, blend, tile);
  s.rough = properties.x;
  s.ao = properties.y;
  s.height = 0.5;
  s.missing = 1.0 - step(0.5, surfRoleReady(roleIndex));

  float tintAmt = clamp(uSurfPaletteInfluence, 0.0, 1.0) * (1.0 - step(0.5, s.missing));
  float lum = dot(s.albedo, vec3(0.299, 0.587, 0.114));
  vec3 palette = surfPaletteForRole(roleIndex);
  vec3 tinted = palette * mix(0.48, 1.55, lum);
  s.albedo = mix(s.albedo, max(tinted, vec3(0.0)), tintAmt);
  return s;
  #endif
}

SurfRoleWeights surfMaterialWeights(
  TerrainColorResult tc, Climate cl, BiomeWeights bw,
  float slope, float hRel, float h01, float detail, float jitter
) {
  SurfRoleWeights w;
  // Fine procedural color grain was changing materials every few metres in
  // both texture backends. Material selection uses the broad terrain signals.
  float roleDetail = 0.5;
  float roleJitter = 0.0;
  w.sand = 0.0;
  w.dune = 0.0;
  w.dryGrass = 0.0;
  w.grass = 0.0;
  w.forest = 0.0;
  w.jungle = 0.0;
  w.swamp = 0.0;
  w.tundra = 0.0;
  w.redRock = 0.0;
  w.redRock2 = 0.0;
  w.rock = 0.0;
  w.rockHi = 0.0;
  w.snow = 0.0;

  float tempEff = clamp(cl.temp - h01 * 0.55, 0.0, 1.0);
  float transition = clamp(uSurfTransition, 0.0, 1.0);
  float jt = roleJitter * 0.06;
  float veg = vegetationDensity(cl, h01, slope);
  float snow = clamp(tc.snow, 0.0, 1.0);
  float shore = 1.0 - smoothstep(
    tc.sandBand * mix(0.4, 0.12, transition),
    max(tc.sandBand * mix(1.0, 1.5, transition), 0.3),
    max(hRel, 0.0)
  );
  float beach = shore * (1.0 - bw.wetland * 0.85);
  float desert = clamp(pow(clamp(bw.desert, 0.0, 1.0), 1.0 - transition * 0.45) * 0.95 + beach * 0.25, 0.0, 1.0);

  float highBlend = smoothstep(0.30 - transition * 0.16, 0.62 + transition * 0.16, h01 + roleJitter * 0.08) * (1.0 - bw.desert * 0.7);
  float slopeRock = smoothstep(0.42 - transition * 0.24, 0.72 + transition * 0.18, slope + roleJitter * 0.06);
  float canyon = pow(clamp(bw.canyon, 0.0, 1.0), 1.0 - transition * 0.45)
    * smoothstep(1.0 - transition, 6.0 + transition * 8.0, hRel);
  float rockTake = clamp(max(max(slopeRock, highBlend), canyon), 0.0, 1.0) * (1.0 - snow);
  float lowland = clamp((1.0 - snow) * (1.0 - rockTake * 0.82), 0.0, 1.0);

  float sandW = beach * lowland;
  float duneW = desert * (1.0 - beach * 0.55) * lowland;
  float swampW = bw.wetland * tc.flatness * (1.0 - snow) * (1.0 - rockTake);
  float vegBase = clamp(lowland * (1.0 - clamp(sandW + duneW + swampW * 0.8, 0.0, 0.95)), 0.0, 1.0);

  float cold = 1.0 - smoothstep(0.20, 0.38, tempEff + jt);
  float hot = smoothstep(0.55, 0.72, tempEff + jt);
  float moistLow = smoothstep(0.18, 0.42, cl.moist);
  float moistMid = smoothstep(0.30, 0.62, cl.moist);
  float moistHigh = smoothstep(0.55, 0.78, cl.moist);
  float forestBias = veg * moistMid * (0.5 + 0.5 * smoothstep(0.35, 0.65, roleDetail));

  w.sand = sandW;
  w.dune = duneW;
  w.swamp = swampW;
  w.tundra = vegBase * cold * (1.0 - bw.desert);
  w.jungle = vegBase * hot * moistHigh * max(veg, 0.35);
  w.forest = vegBase * forestBias * (1.0 - hot * 0.35) * (1.0 - cold * 0.55);
  w.grass = vegBase * moistLow * (1.0 - forestBias * 0.55) * (1.0 - cold * 0.35);
  w.dryGrass = vegBase * (1.0 - moistLow * 0.72) * (1.0 - cold * 0.25);

  // A wrapped fract introduced a visible material seam at every stratum.
  // The periodic signal keeps the layered geology without discontinuities.
  float redMix = smoothstep(-0.65, 0.65, sin((h01 * 14.0 + roleDetail * 0.15) * 6.2831853));
  float redTotal = canyon * (1.0 - snow);
  float neutralRock = clamp(rockTake - redTotal * 0.65, 0.0, 1.0);
  w.redRock = redTotal * (1.0 - redMix);
  w.redRock2 = redTotal * redMix;
  w.rock = neutralRock * (1.0 - smoothstep(0.35, 0.78, roleDetail));
  w.rockHi = max(highBlend * (1.0 - snow), neutralRock * smoothstep(0.30, 0.80, roleDetail));
  w.snow = snow;
  return w;
}

void surfCheckRole(int roleIndex, float weight, inout int bestI, inout int secondI,
  inout float bestW, inout float secondW, inout float thirdW) {
  float wi = max(weight, 0.0);
  if (wi > bestW) {
    thirdW = secondW;
    secondW = bestW;
    secondI = bestI;
    bestW = wi;
    bestI = roleIndex;
  } else if (wi > secondW) {
    thirdW = secondW;
    secondW = wi;
    secondI = roleIndex;
  } else if (wi > thirdW) {
    thirdW = wi;
  }
}

#ifdef SURFACE_ARRAYS

void pbrApplyPaint(inout SurfaceTexResult result,vec3 wp,vec3 ng,vec3 blend) {
#ifdef SURFACE_PAINT_LAYERS
  if(uSurfacePaintEnabled<0.5)return;
  float weights[SURFACE_CONTRIBUTIONS];int slots[SURFACE_CONTRIBUTIONS];for(int i=0;i<SURFACE_CONTRIBUTIONS;i++){weights[i]=0.0;slots[i]=0;}
  float total=0.0;
  for(int i=0;i<32;i++){
    float w=pbrPaintWeight(wp.xz,i)*uSurfacePaintOpacity[i];if(uSurfacePaintMap[i].x<0.0)w=0.0;total+=w;
    int candidate=i;for(int j=0;j<SURFACE_CONTRIBUTIONS;j++){if(w>weights[j]){float oldW=weights[j];int oldI=slots[j];weights[j]=w;slots[j]=candidate;w=oldW;candidate=oldI;}}
  }
  if(total<0.0001)return;
  vec3 color=vec3(0),normal=vec3(0);float rough=0.0,ao=0.0,kept=0.0;
  for(int j=0;j<SURFACE_CONTRIBUTIONS;j++){
    float w=weights[j];if(w<0.0001)continue;
    int slot=slots[j];vec4 mapping=uSurfacePaintMap[slot];
    SurfMaterialSample paintSample=pbrAsset(int(mapping.x),wp,blend,ng,mapping.w);
    if(mapping.y>=0.0)paintSample=surfMixSamples(paintSample,pbrAsset(int(mapping.y),wp,blend,ng,mapping.w),smoothstep(0.3,0.7,vnoise(wp.xz*0.05)));
    color+=paintSample.albedo*uSurfacePaintTint[slot]*(1.0-mapping.z*0.35)*w;normal+=paintSample.normal*w;
    rough+=paintSample.rough*(1.0-mapping.z)*w;ao+=paintSample.ao*w;kept+=w;
  }
  float coverage=min(total,1.0);kept=max(kept,0.0001);
  result.albedo=mix(result.albedo,color/kept,coverage);result.normal=normalize(mix(result.normal,normalize(normal),coverage));
  result.rough=mix(result.rough,rough/kept,coverage);result.ao=mix(result.ao,mix(1.0,ao/kept,uSurfAOAmt),coverage);result.amount=max(result.amount,coverage);
#endif
}
/*SURFACE_GRAPH_BEGIN*/
/*SURFACE_GRAPH_END*/
#endif

SurfaceTexResult applySurfaceMaterials(
  vec3 baseAlbedo, vec3 n, vec3 baseNormal, vec3 nGeo, vec3 wpos, float dist,
  TerrainColorResult tc, Climate cl, BiomeWeights bw, float slope, float hRel, float h01,
  float detail, float jitter
) {
  #ifdef SURFACE_ARRAYS
  // Take derivatives before role, graph, or paint branches diverge per pixel.
  pbrWorldDx=dFdx(wpos);
  pbrWorldDy=dFdy(wpos);
  #endif
  SurfaceTexResult res;
  res.albedo = baseAlbedo;
  res.normal = n;
  res.ao = 1.0;
  res.rough = 0.8;
  res.amount = 0.0;
  if (uSurfReveal < 0.002) return res;

  #ifdef SURFACE_ARRAYS
  float fade = 1.0;
  #else
  float fade = 1.0 - smoothstep(uSurfNear, uSurfFar, dist);
  #endif
  float baseAmount = uSurfMode * uSurfAmount * fade;
  float amount = uManualSurfaceMode > 0.5 ? fade : baseAmount;
  if (amount < 0.002) return res;

  vec3 triBlend;
  if (uSurfTriplanar > 0.5) {
    triBlend = pow(abs(nGeo), vec3(4.0));
    triBlend /= max(triBlend.x + triBlend.y + triBlend.z, 1e-4);
  } else {
    triBlend = vec3(0.0, 1.0, 0.0);
  }

  #if defined(SURFACE_ARRAYS) && defined(SURFACE_GRAPH_ACTIVE)
  SurfMaterialSample graphSample=evaluateSurfaceGraph(wpos,nGeo,triBlend,cl,bw,slope,h01);
  res.albedo=graphSample.albedo;res.normal=graphSample.normal;res.ao=mix(1.0,graphSample.ao,uSurfAOAmt);res.rough=graphSample.rough;res.amount=1.0;
  pbrApplyPaint(res,wpos,nGeo,triBlend);
  return res;
  #endif
  bool manualMode = uManualSurfaceMode > 0.5;
  #ifdef SURFACE_ARRAYS
  manualMode=manualMode && uSurfacePaintEnabled<0.5;
  #endif
  bool useManualWeights = false;
  float manualCoverage = 0.0;
  float manualWeightTotal = 0.0;
  SurfRoleWeights w;
  if (manualMode) {
    vec4 manualA = manualSurfaceWeightsAAt(wpos.xz);
    vec4 manualB = manualSurfaceWeightsBAt(wpos.xz);
    w.sand = manualA.b;
    w.dune = 0.0;
    w.dryGrass = 0.0;
    w.grass = manualA.r;
    w.forest = 0.0;
    w.jungle = 0.0;
    w.swamp = manualB.r;
    w.tundra = 0.0;
    w.redRock = manualB.g;
    w.redRock2 = manualB.b;
    w.rock = manualA.g;
    w.rockHi = 0.0;
    w.snow = manualA.a;
    manualWeightTotal =
      manualA.r + manualA.g + manualA.b + manualA.a
      + manualB.r + manualB.g + manualB.b;
    manualCoverage = clamp(manualWeightTotal, 0.0, 1.0);
    useManualWeights = manualCoverage >= 0.002;
  }
  if (!useManualWeights) {
    if (manualMode && uManualBaseGenerated < 0.5) return res;
    w = surfMaterialWeights(tc, cl, bw, slope, hRel, h01, detail, jitter);
    manualCoverage = 1.0;
    amount = baseAmount;
    // Hybrid Manual projects whose generated base uses procedural colours do
    // not have an active source atlas. Preserve that base verbatim until a
    // Manual surface stroke supplies local coverage.
    if (amount < 0.002) return res;
  }
  int bestI = 0;
  int secondI = 0;
  float bestW = 0.0;
  float secondW = 0.0;
  float thirdW = 0.0;
  surfCheckRole(0, w.sand, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(1, w.dune, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(2, w.dryGrass, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(3, w.grass, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(4, w.forest, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(5, w.jungle, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(6, w.swamp, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(7, w.tundra, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(8, w.redRock, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(9, w.redRock2, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(10, w.rock, bestI, secondI, bestW, secondW, thirdW);
  surfCheckRole(11, w.rockHi, bestI, secondI, bestW, secondW, thirdW);
  float snowCoverage = useManualWeights
    ? clamp(w.snow / max(manualWeightTotal, 1e-4), 0.0, 1.0)
    : clamp(w.snow, 0.0, 1.0);
  if (bestW < 1e-4 && snowCoverage < 1e-4) return res;

  SurfMaterialSample tex = surfSampleRole(bestW < 1e-4 ? 12 : bestI, wpos, triBlend, nGeo);
  float roleBlend = clamp(uSurfBlend, 0.0, 1.0);
  if (bestW >= 1e-4 && roleBlend > 0.001 && secondW > 1e-4 && secondI != bestI) {
    SurfMaterialSample other = surfSampleRole(secondI, wpos, triBlend, nGeo);
    #ifdef SURFACE_ARRAYS
    float sharpness = useManualWeights ? 1.0 : mix(2.0, 1.0, roleBlend);
    #else
    float sharpness = useManualWeights ? 1.0 : mix(4.0, 1.0, roleBlend);
    #endif
    float aWeight = pow(bestW, sharpness), bWeight = pow(secondW, sharpness);
    float kRole = bWeight / max(aWeight + bWeight, 1e-4);
    // The runner-up used to switch from dune to rock at a nonzero weight.
    // Taper it to zero as it approaches the third candidate, then fade the
    // new runner-up back in. Keep the mix symmetric when the two leaders tie.
    // No third texture fetch is needed.
    if (!useManualWeights) {
      float gap = max(secondW - thirdW, 0.0) / max(bestW, 1e-4);
      float width = mix(0.015, 0.35, clamp(uSurfTransition, 0.0, 1.0));
      float dominance = smoothstep(0.02, 0.18, (bestW - secondW) / max(bestW, 1e-4));
      kRole *= mix(1.0, smoothstep(0.0, width, gap), dominance);
    }
    tex = surfMixSamples(tex, other, clamp(kRole, 0.0, 0.85));
  }
  if (bestW >= 1e-4 && snowCoverage > 1e-4) {
    SurfMaterialSample snowTex = surfSampleRole(12, wpos, triBlend, nGeo);
    tex = surfMixSamples(tex, snowTex, snowCoverage);
  }

  float k = amount * manualCoverage;
  #ifdef SURFACE_ARRAYS
  // An active PBR library uses its own albedo, not a blend with biome colors.
  if (!manualMode) k = 1.0;
  #endif
  res.albedo = mix(baseAlbedo, tex.albedo, k);
  vec3 normalBase = normalize(baseNormal);
  if (uSurfNormalAmt > 0.001) {
    vec3 boostedN = normalize(nGeo + (tex.normal - nGeo) * uSurfNormalAmt);
    res.normal = normalize(mix(normalBase, boostedN, clamp(k, 0.0, 1.0)));
  } else {
    res.normal = normalBase;
  }
  res.ao = mix(1.0, tex.ao, k * uSurfAOAmt);
  res.rough = mix(0.8, tex.rough, clamp(k * uSurfRoughAmt, 0.0, 1.0));
  res.amount = k;
  #ifdef SURFACE_ARRAYS
  pbrApplyPaint(res,wpos,nGeo,triBlend);
  #endif
  return res;
}
`
);
const MANUAL_SURFACE_MATERIALS = Object.freeze([
  { id: "grass", label: "Grass", channel: 0, roleIndex: 3, roleId: "grass", assetId: "grass", color: 6662235 },
  { id: "rock", label: "Rock", channel: 1, roleIndex: 10, roleId: "rock", assetId: "rock", color: 9146263 },
  { id: "sand", label: "Sand", channel: 2, roleIndex: 0, roleId: "sand", assetId: "sand", color: 14204275 },
  { id: "snow", label: "Snow", channel: 3, roleIndex: 12, roleId: "snow", assetId: "snow", color: 15265524 },
  { id: "mud", label: "Mud", channel: 4, roleIndex: 6, roleId: "swamp", assetId: "mud", color: 7558979 },
  { id: "volcanic", label: "Volcanic", channel: 5, roleIndex: 8, roleId: "redRock", assetId: "volcanic", color: 7945780 },
  { id: "alien", label: "Alien", channel: 6, roleIndex: 9, roleId: "redRock2", assetId: "alien", color: 8084167 }
]);
new Set(MANUAL_SURFACE_MATERIALS.map((material) => material.id));
const TILE = 256, GRID = 4, GROUPS = 8, PAGE = TILE + 2;
const clamp$2 = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const encode = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
class SurfacePaintLayers {
  constructor({ origin = { x: 0, z: 0 }, span = { x: 1, z: 1 } } = {}) {
    this.origin = { ...origin };
    this.span = { ...span };
    this.layers = [];
    this.tiles = /* @__PURE__ */ new Map();
    this.revision = 0;
    this.dirty = /* @__PURE__ */ new Set();
    this.history = [];
    this.redoHistory = [];
    this.transaction = null;
    this.texture = null;
  }
  addLayer(materialInstanceId, name = materialInstanceId) {
    const slots = new Set(this.layers.map((l) => l.slot)), slot = Array.from({ length: 32 }, (_, i) => i).find((i) => !slots.has(i));
    if (slot === void 0) throw new Error("32 paint layers maximum. Remove a layer before adding another.");
    const layer = { id: crypto.randomUUID(), materialInstanceId, name, slot, visible: true, locked: false, opacity: 1 };
    this.layers.push(layer);
    this.revision++;
    return layer;
  }
  updateLayer(id, patch) {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) throw new Error(`Unknown paint layer ${id}`);
    Object.assign(layer, patch, { id: layer.id, slot: layer.slot });
    layer.opacity = clamp$2(Number(layer.opacity));
    this.revision++;
  }
  beginStroke() {
    if (!this.transaction) this.transaction = { before: /* @__PURE__ */ new Map(), layers: structuredClone(this.layers) };
  }
  endStroke() {
    if (!this.transaction) return;
    const tx = this.transaction;
    this.transaction = null;
    if (!tx.before.size) return;
    tx.after = new Map([...tx.before.keys()].map((k) => [k, this.tiles.get(k)?.slice() || null]));
    this.history.push(tx);
    this.redoHistory = [];
    while (this.history.length > 20) this.history.shift();
  }
  _restore(patches) {
    for (const [key, value] of patches) {
      if (value) this.tiles.set(key, value.slice());
      else this.tiles.delete(key);
      this.dirty.add(key);
    }
    this.revision++;
  }
  undo() {
    const tx = this.history.pop();
    if (!tx) return false;
    this._restore(tx.before);
    this.redoHistory.push(tx);
    return true;
  }
  redo() {
    const tx = this.redoHistory.pop();
    if (!tx) return false;
    this._restore(tx.after);
    this.history.push(tx);
    return true;
  }
  _key(x, y, group) {
    return `${Math.floor(x / TILE)},${Math.floor(y / TILE)},${group}`;
  }
  _offset(x, y, slot) {
    return (y % TILE * TILE + x % TILE) * 4 + slot % 4;
  }
  read(x, y, slot) {
    if (x < 0 || y < 0 || x >= 1024 || y >= 1024) return 0;
    return (this.tiles.get(this._key(x, y, slot >> 2))?.[this._offset(x, y, slot)] || 0) / 255;
  }
  write(x, y, slot, value) {
    const key = this._key(x, y, slot >> 2);
    let tile = this.tiles.get(key);
    if (this.transaction && !this.transaction.before.has(key)) this.transaction.before.set(key, tile?.slice() || null);
    if (!tile) {
      tile = new Uint8Array(TILE * TILE * 4);
      this.tiles.set(key, tile);
    }
    const offset = this._offset(x, y, slot), encoded = Math.round(clamp$2(value) * 255);
    if (tile[offset] === encoded) return;
    tile[offset] = encoded;
    this.dirty.add(key);
    const [tx, ty, g] = key.split(",").map(Number);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) if (tx + dx >= 0 && tx + dx < GRID && ty + dy >= 0 && ty + dy < GRID) this.dirty.add(`${tx + dx},${ty + dy},${g}`);
  }
  sample(x, z, slot) {
    const px = Math.floor((x - this.origin.x) / this.span.x * 1024), py = Math.floor((z - this.origin.z) / this.span.z * 1024);
    return this.read(px, py, slot);
  }
  stamp({ x, z, radius, strength = 0.45, falloff = 0.72, tool = "paint", layerId, filter }) {
    const layer = this.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked || !layer.visible) return;
    const cx = (x - this.origin.x) / this.span.x * 1024, cy = (z - this.origin.z) / this.span.z * 1024;
    const rx = radius / this.span.x * 1024, ry = radius / this.span.z * 1024;
    const minX = Math.max(0, Math.floor(cx - rx)), maxX = Math.min(1023, Math.ceil(cx + rx)), minY = Math.max(0, Math.floor(cy - ry)), maxY = Math.min(1023, Math.ceil(cy + ry));
    const smooth = tool === "blend" ? /* @__PURE__ */ new Map() : null;
    if (smooth) for (let py = minY; py <= maxY; py++) for (let px = minX; px <= maxX; px++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += this.read(px + dx, py + dy, layer.slot);
      smooth.set(py * 1024 + px, sum / 9);
    }
    for (let py = minY; py <= maxY; py++) for (let px = minX; px <= maxX; px++) {
      const distance = Math.hypot((px - cx) / rx, (py - cy) / ry);
      if (distance > 1) continue;
      const wx = this.origin.x + px / 1024 * this.span.x, wz = this.origin.z + py / 1024 * this.span.z;
      let t = clamp$2((1 - distance) / Math.max(0.02, falloff));
      const alpha = t * t * (3 - 2 * t) * clamp$2(strength) * (filter?.(wx, wz) ?? 1);
      const current = this.read(px, py, layer.slot);
      if (tool === "eraseAll") {
        for (const l of this.layers) if (!l.locked) this.write(px, py, l.slot, this.read(px, py, l.slot) * (1 - alpha));
      } else this.write(px, py, layer.slot, tool === "erase" ? current * (1 - alpha) : tool === "blend" ? current + (smooth.get(py * 1024 + px) - current) * alpha : current + (1 - current) * alpha);
    }
    this.revision++;
  }
  bind(uniforms) {
    if (!this.texture) {
      this.texture = new THREE.DataArrayTexture(new Uint8Array(PAGE * PAGE * 4 * GRID * GRID * GROUPS), PAGE, PAGE, GRID * GRID * GROUPS);
      this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
      this.texture.needsUpdate = true;
    }
    uniforms.uSurfacePaintArray.value = this.texture;
    uniforms.uSurfacePaintEnabled.value = 1;
    uniforms.uSurfacePaintRegion.value.set(this.origin.x, this.origin.z, this.span.x, this.span.z);
    uniforms.uSurfacePaintOpacity.value = Array.from({ length: 32 }, (_, slot) => {
      const l = this.layers.find((l2) => l2.slot === slot);
      return l?.visible ? l.opacity : 0;
    });
  }
  flushUploads() {
    if (!this.texture || !this.dirty.size) return false;
    for (const key of this.dirty) {
      const [tx, ty, g] = key.split(",").map(Number), page = (ty * GRID + tx) * GROUPS + g, offset = page * PAGE * PAGE * 4;
      for (let y = 0; y < PAGE; y++) for (let x = 0; x < PAGE; x++) for (let c = 0; c < 4; c++) this.texture.image.data[offset + (y * PAGE + x) * 4 + c] = Math.round(this.read(tx * TILE + x - 1, ty * TILE + y - 1, g * 4 + c) * 255);
      this.texture.addLayerUpdate(page);
    }
    this.texture.needsUpdate = true;
    this.dirty.clear();
    return true;
  }
  clear() {
    this.beginStroke();
    for (const [key, tile] of this.tiles) {
      this.transaction.before.set(key, tile.slice());
      tile.fill(0);
      this.dirty.add(key);
    }
    this.endStroke();
    this.revision++;
  }
  isEmpty() {
    for (const tile of this.tiles.values()) if (tile.some((v) => v)) return false;
    return true;
  }
  serialize() {
    return { version: 2, origin: this.origin, span: this.span, resolution: 1024, layers: structuredClone(this.layers), tiles: [...this.tiles].filter(([, v]) => v.some((n) => n)).map(([key, data]) => ({ key, data: encode(zlibSync(data)) })) };
  }
  static load(data) {
    const field = new SurfacePaintLayers(data);
    field.layers = structuredClone(data.layers || []);
    if (field.layers.length > 32 || new Set(field.layers.map((l) => l.slot)).size !== field.layers.length || field.layers.some((l) => !Number.isInteger(l.slot) || l.slot < 0 || l.slot > 31)) throw new Error("Invalid surface paint layers");
    for (const tile of data.tiles || []) {
      if (!/^[0-3],[0-3],[0-7]$/.test(tile.key)) throw new Error("Invalid paint tile");
      const bytes = unzlibSync(decode(tile.data));
      if (bytes.length !== TILE * TILE * 4) throw new Error("Invalid paint mask size");
      field.tiles.set(tile.key, bytes);
      field.dirty.add(tile.key);
    }
    return field;
  }
  static migrate(legacy) {
    const field = new SurfacePaintLayers(legacy);
    for (const material of MANUAL_SURFACE_MATERIALS) field.addLayer(`legacy:${material.id}`, material.label);
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
      const source = Math.min(legacy.resolution - 1, Math.floor(y / 1024 * legacy.resolution)) * legacy.resolution + Math.min(legacy.resolution - 1, Math.floor(x / 1024 * legacy.resolution));
      for (let c = 0; c < 7; c++) {
        const v = legacy._channelAt(source, c);
        if (v) field.write(x, y, c, v);
      }
    }
    return field;
  }
  dispose() {
    this.texture?.dispose();
  }
}
const CHANNEL_COUNT = 7;
const clamp$1 = (value, min, max) => Math.max(min, Math.min(max, value));
const smoothstep$1 = (value) => {
  const t = clamp$1(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const BOUNDS_EPSILON$1 = 1e-6;
function boundsEqual$1(originA, spanA, originB, spanB) {
  return Math.abs(originA.x - originB.x) <= BOUNDS_EPSILON$1 && Math.abs(originA.z - originB.z) <= BOUNDS_EPSILON$1 && Math.abs(spanA.x - spanB.x) <= BOUNDS_EPSILON$1 && Math.abs(spanA.z - spanB.z) <= BOUNDS_EPSILON$1;
}
function resolutionForTier$1(gpuTier) {
  if (gpuTier === "low") return 384;
  if (gpuTier === "medium") return 512;
  return 640;
}
function typedArrayToBase64$1(array) {
  let binary = "";
  const chunk = 32768;
  for (let index = 0; index < array.length; index += chunk) {
    binary += String.fromCharCode(...array.subarray(index, index + chunk));
  }
  return btoa(binary);
}
function base64ToUint8(base64) {
  if (typeof base64 !== "string" || !base64) return null;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
function makeTexture(data, resolution) {
  const texture = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
class ManualSurfacePaintField {
  constructor({ getBounds, gpuTier = "high", resolution }) {
    this.layersField = null;
    this.getBounds = getBounds;
    this.targetResolution = resolution || resolutionForTier$1(gpuTier);
    this.resolution = 1;
    this.weightsA = new Uint8Array(this.resolution * this.resolution * 4);
    this.weightsB = new Uint8Array(this.resolution * this.resolution * 4);
    this.textureA = makeTexture(this.weightsA, this.resolution);
    this.textureB = makeTexture(this.weightsB, this.resolution);
    this.origin = { x: 0, z: 0 };
    this.span = { x: 1, z: 1 };
    this.revision = 0;
    this._uploadAPending = false;
    this._uploadBPending = false;
    this._boundUniforms = null;
    this._aliasPaintTextures = false;
    this._scratchCurrent = new Float32Array(CHANNEL_COUNT);
    this._scratchNext = new Float32Array(CHANNEL_COUNT);
    this._scratchAverage = new Float32Array(CHANNEL_COUNT);
    this._scratchSample = new Float32Array(CHANNEL_COUNT);
    this._syncBounds();
  }
  enableLayers() {
    if (!this.layersField) this.layersField = this.isEmpty() ? new SurfacePaintLayers({ origin: this.origin, span: this.span }) : SurfacePaintLayers.migrate(this);
    if (this._boundUniforms) this.layersField.bind(this._boundUniforms);
    return this.layersField;
  }
  ensureAllocated() {
    if (this.resolution === this.targetResolution) return false;
    this.resolution = this.targetResolution;
    this.weightsA = new Uint8Array(this.resolution * this.resolution * 4);
    this.weightsB = new Uint8Array(this.resolution * this.resolution * 4);
    const previousTextureA = this.textureA;
    const previousTextureB = this.textureB;
    this.textureA = makeTexture(this.weightsA, this.resolution);
    this.textureB = makeTexture(this.weightsB, this.resolution);
    this.textureA.version = previousTextureA.version;
    this.textureB.version = previousTextureB.version;
    previousTextureA.dispose();
    previousTextureB.dispose();
    this._bindTexturesToUniforms();
    return true;
  }
  _bindTexturesToUniforms() {
    if (!this._boundUniforms) return;
    const uniforms = this._boundUniforms;
    if (uniforms.uManualSurfaceTextureA) uniforms.uManualSurfaceTextureA.value = this.textureA;
    if (uniforms.uManualSurfaceTextureB) uniforms.uManualSurfaceTextureB.value = this.textureB;
    if (this._aliasPaintTextures) {
      if (uniforms.uPaintBiomeTexture) uniforms.uPaintBiomeTexture.value = this.textureA;
      if (uniforms.uPaintPropsTexture) uniforms.uPaintPropsTexture.value = this.textureB;
    }
  }
  _readBounds() {
    const bounds = this.getBounds?.() ?? {};
    return {
      origin: {
        x: Number(bounds.origin?.x) || 0,
        z: Number(bounds.origin?.z) || 0
      },
      span: {
        x: Math.max(1, Number(bounds.span?.x) || 1),
        z: Math.max(1, Number(bounds.span?.z) || 1)
      }
    };
  }
  _applyBoundsToUniforms() {
    if (!this._boundUniforms) return;
    this._boundUniforms.uManualSurfaceOrigin.value.set(this.origin.x, this.origin.z);
    this._boundUniforms.uManualSurfaceSpan.value.set(this.span.x, this.span.z);
  }
  _resamplePackedField(source, sourceOrigin, sourceSpan) {
    const target = new Uint8Array(this.resolution * this.resolution * 4);
    const max = this.resolution - 1;
    if (max <= 0) return target;
    for (let py = 0; py < this.resolution; py++) {
      const worldZ = this.origin.z + py / max * this.span.z;
      const sourceY = (worldZ - sourceOrigin.z) / sourceSpan.z * max;
      if (sourceY < 0 || sourceY > max) continue;
      const y0 = Math.floor(sourceY);
      const y1 = Math.min(max, y0 + 1);
      const fy = sourceY - y0;
      for (let px = 0; px < this.resolution; px++) {
        const worldX = this.origin.x + px / max * this.span.x;
        const sourceX = (worldX - sourceOrigin.x) / sourceSpan.x * max;
        if (sourceX < 0 || sourceX > max) continue;
        const x0 = Math.floor(sourceX);
        const x1 = Math.min(max, x0 + 1);
        const fx = sourceX - x0;
        const targetIndex = (py * this.resolution + px) * 4;
        const topLeft = (y0 * this.resolution + x0) * 4;
        const topRight = (y0 * this.resolution + x1) * 4;
        const bottomLeft = (y1 * this.resolution + x0) * 4;
        const bottomRight = (y1 * this.resolution + x1) * 4;
        for (let channel = 0; channel < 4; channel++) {
          const top = source[topLeft + channel] + (source[topRight + channel] - source[topLeft + channel]) * fx;
          const bottom = source[bottomLeft + channel] + (source[bottomRight + channel] - source[bottomLeft + channel]) * fx;
          target[targetIndex + channel] = Math.round(top + (bottom - top) * fy);
        }
      }
    }
    return target;
  }
  _syncBounds() {
    const next = this._readBounds();
    const previousOrigin = this.origin;
    const previousSpan = this.span;
    const changed = !boundsEqual$1(previousOrigin, previousSpan, next.origin, next.span);
    if (changed) {
      const previousA = this.weightsA;
      const previousB = this.weightsB;
      this.origin = next.origin;
      this.span = next.span;
      this.weightsA = this._resamplePackedField(previousA, previousOrigin, previousSpan);
      this.weightsB = this._resamplePackedField(previousB, previousOrigin, previousSpan);
      this.textureA.image.data = this.weightsA;
      this.textureB.image.data = this.weightsB;
      this.textureA.needsUpdate = true;
      this.textureB.needsUpdate = true;
      this.revision++;
    }
    this._applyBoundsToUniforms();
    return changed;
  }
  syncBounds() {
    if (this.layersField) return false;
    return this._syncBounds();
  }
  bind(uniforms, { aliasPaintTextures = false } = {}) {
    if (!uniforms) return;
    this._boundUniforms = uniforms;
    this._aliasPaintTextures = aliasPaintTextures === true;
    this._bindTexturesToUniforms();
    this._applyBoundsToUniforms();
    if (this.layersField) this.layersField.bind(uniforms);
    else if (uniforms.uSurfacePaintEnabled) uniforms.uSurfacePaintEnabled.value = 0;
  }
  worldToPixel(x, z) {
    return {
      px: (x - this.origin.x) / this.span.x * (this.resolution - 1),
      py: (z - this.origin.z) / this.span.z * (this.resolution - 1)
    };
  }
  _channelAt(pixelIndex, channel, sourceA = this.weightsA, sourceB = this.weightsB) {
    const data = channel < 4 ? sourceA : sourceB;
    return data[pixelIndex * 4 + channel % 4] / 255;
  }
  _writeChannel(pixelIndex, channel, value) {
    const data = channel < 4 ? this.weightsA : this.weightsB;
    data[pixelIndex * 4 + channel % 4] = Math.round(clamp$1(value, 0, 1) * 255);
  }
  _readWeights(pixelIndex, sourceA = this.weightsA, sourceB = this.weightsB) {
    return Array.from({ length: CHANNEL_COUNT }, (_, channel) => this._channelAt(pixelIndex, channel, sourceA, sourceB));
  }
  _readWeightsInto(target, pixelIndex, sourceA = this.weightsA, sourceB = this.weightsB) {
    for (let channel = 0; channel < CHANNEL_COUNT; channel++) {
      target[channel] = this._channelAt(pixelIndex, channel, sourceA, sourceB);
    }
    return target;
  }
  _writeWeights(pixelIndex, weights) {
    let coverage = 0;
    let firstChannel = 0;
    let secondChannel = 0;
    let firstValue = -1;
    let secondValue = -1;
    for (let channel = 0; channel < CHANNEL_COUNT; channel++) {
      const value = Math.max(0, weights[channel]);
      coverage += value;
      if (value > firstValue) {
        secondValue = firstValue;
        secondChannel = firstChannel;
        firstValue = value;
        firstChannel = channel;
      } else if (value > secondValue) {
        secondValue = value;
        secondChannel = channel;
      }
    }
    coverage = clamp$1(coverage, 0, 1);
    const keptSum = Math.max(0, firstValue) + Math.max(0, secondValue);
    const scale = keptSum > 1e-6 ? coverage / keptSum : 0;
    let changedA = false;
    let changedB = false;
    for (let channel = 0; channel < CHANNEL_COUNT; channel++) {
      const next = channel === firstChannel ? Math.max(0, firstValue) * scale : channel === secondChannel ? Math.max(0, secondValue) * scale : 0;
      const data = channel < 4 ? this.weightsA : this.weightsB;
      const index = pixelIndex * 4 + channel % 4;
      const encoded = Math.round(clamp$1(next, 0, 1) * 255);
      if (data[index] === encoded) continue;
      data[index] = encoded;
      if (channel < 4) changedA = true;
      else changedB = true;
    }
    return (changedA ? 1 : 0) | (changedB ? 2 : 0);
  }
  _copyRegion(source, minX, maxX, minY, maxY) {
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const sourceStart = ((minY + y) * this.resolution + minX) * 4;
      const targetStart = y * width * 4;
      data.set(source.subarray(sourceStart, sourceStart + width * 4), targetStart);
    }
    return { data, minX, minY, width, height };
  }
  _regionPixelIndex(region, px, py) {
    const x = clamp$1(Math.round(px) - region.minX, 0, region.width - 1);
    const y = clamp$1(Math.round(py) - region.minY, 0, region.height - 1);
    return y * region.width + x;
  }
  _queueUploads(changedA, changedB) {
    this._uploadAPending || (this._uploadAPending = changedA);
    this._uploadBPending || (this._uploadBPending = changedB);
  }
  flushUploads() {
    if (this.layersField) return this.layersField.flushUploads();
    if (this._uploadAPending) this.textureA.needsUpdate = true;
    if (this._uploadBPending) this.textureB.needsUpdate = true;
    const flushed = this._uploadAPending || this._uploadBPending;
    this._uploadAPending = false;
    this._uploadBPending = false;
    return flushed;
  }
  _brushAlpha(distance, pixelRadius, falloff, strength) {
    if (distance > pixelRadius) return 0;
    const radial = 1 - distance / pixelRadius;
    return smoothstep$1(radial / Math.max(0.02, falloff)) * clamp$1(strength, 0.01, 1);
  }
  stamp({ x, z, radius, strength, falloff, tool = "paint", materialChannel = 0 }) {
    this.ensureAllocated();
    this._syncBounds();
    const center = this.worldToPixel(x, z);
    const pixelRadiusX = Math.max(1, radius / this.span.x * (this.resolution - 1));
    const pixelRadiusY = Math.max(1, radius / this.span.z * (this.resolution - 1));
    const minX = clamp$1(Math.floor(center.px - pixelRadiusX), 0, this.resolution - 1);
    const maxX = clamp$1(Math.ceil(center.px + pixelRadiusX), 0, this.resolution - 1);
    const minY = clamp$1(Math.floor(center.py - pixelRadiusY), 0, this.resolution - 1);
    const maxY = clamp$1(Math.ceil(center.py + pixelRadiusY), 0, this.resolution - 1);
    const channel = clamp$1(Math.round(materialChannel) || 0, 0, CHANNEL_COUNT - 1);
    const sampleStepX = Math.max(1, Math.round(pixelRadiusX * 0.06));
    const sampleStepY = Math.max(1, Math.round(pixelRadiusY * 0.06));
    const sourceMinX = Math.max(0, minX - sampleStepX);
    const sourceMaxX = Math.min(this.resolution - 1, maxX + sampleStepX);
    const sourceMinY = Math.max(0, minY - sampleStepY);
    const sourceMaxY = Math.min(this.resolution - 1, maxY + sampleStepY);
    const sourceA = tool === "blend" ? this._copyRegion(this.weightsA, sourceMinX, sourceMaxX, sourceMinY, sourceMaxY) : null;
    const sourceB = tool === "blend" ? this._copyRegion(this.weightsB, sourceMinX, sourceMaxX, sourceMinY, sourceMaxY) : null;
    const current = this._scratchCurrent;
    const next = this._scratchNext;
    const average = this._scratchAverage;
    const sample = this._scratchSample;
    let changedA = false;
    let changedB = false;
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const normalizedDistance = Math.hypot(
          (px - center.px) / pixelRadiusX,
          (py - center.py) / pixelRadiusY
        );
        const alpha = this._brushAlpha(normalizedDistance, 1, falloff, strength);
        if (alpha <= 0) continue;
        const pixelIndex = py * this.resolution + px;
        if (tool === "blend") {
          this._readWeightsInto(
            current,
            this._regionPixelIndex(sourceA, px, py),
            sourceA.data,
            sourceB.data
          );
        } else {
          this._readWeightsInto(current, pixelIndex);
        }
        if (tool === "erase") {
          for (let c = 0; c < CHANNEL_COUNT; c++) next[c] = current[c] * (1 - alpha);
          const changed2 = this._writeWeights(pixelIndex, next);
          changedA || (changedA = (changed2 & 1) !== 0);
          changedB || (changedB = (changed2 & 2) !== 0);
          continue;
        }
        if (tool === "blend") {
          average.fill(0);
          let count = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const sx = clamp$1(px + ox * sampleStepX, 0, this.resolution - 1);
              const sy = clamp$1(py + oy * sampleStepY, 0, this.resolution - 1);
              this._readWeightsInto(
                sample,
                this._regionPixelIndex(sourceA, sx, sy),
                sourceA.data,
                sourceB.data
              );
              for (let c = 0; c < CHANNEL_COUNT; c++) average[c] += sample[c];
              count++;
            }
          }
          for (let c = 0; c < CHANNEL_COUNT; c++) {
            next[c] = current[c] + (average[c] / count - current[c]) * alpha;
          }
          const changed2 = this._writeWeights(pixelIndex, next);
          changedA || (changedA = (changed2 & 1) !== 0);
          changedB || (changedB = (changed2 & 2) !== 0);
          continue;
        }
        for (let c = 0; c < CHANNEL_COUNT; c++) next[c] = current[c] * (1 - alpha);
        next[channel] += alpha;
        const changed = this._writeWeights(pixelIndex, next);
        changedA || (changedA = (changed & 1) !== 0);
        changedB || (changedB = (changed & 2) !== 0);
      }
    }
    this._queueUploads(changedA, changedB);
    if (changedA || changedB) this.revision++;
  }
  sampleWeights(x, z) {
    const { px, py } = this.worldToPixel(x, z);
    if (px < 0 || px > this.resolution - 1 || py < 0 || py > this.resolution - 1) {
      return new Array(CHANNEL_COUNT).fill(0);
    }
    const ix = clamp$1(Math.round(px), 0, this.resolution - 1);
    const iy = clamp$1(Math.round(py), 0, this.resolution - 1);
    return this._readWeights(iy * this.resolution + ix);
  }
  clear() {
    if (this.layersField) {
      this.layersField.clear();
      return;
    }
    this.weightsA.fill(0);
    this.weightsB.fill(0);
    this.textureA.needsUpdate = true;
    this.textureB.needsUpdate = true;
    this.revision++;
  }
  isEmpty() {
    if (this.layersField) return this.layersField.isEmpty();
    for (const value of this.weightsA) if (value !== 0) return false;
    for (const value of this.weightsB) if (value !== 0) return false;
    return true;
  }
  serialize() {
    if (this.layersField) return this.layersField.serialize();
    if (this.isEmpty()) return null;
    return {
      version: 1,
      resolution: this.resolution,
      origin: { ...this.origin },
      span: { ...this.span },
      weightsA: typedArrayToBase64$1(this.weightsA),
      weightsB: typedArrayToBase64$1(this.weightsB)
    };
  }
  load(input) {
    this.layersField?.dispose();
    this.layersField = null;
    if (input?.version === 2) {
      this.layersField = SurfacePaintLayers.load(input);
      if (this._boundUniforms) this.layersField.bind(this._boundUniforms);
      return true;
    }
    this.clear();
    if (input?.version !== 1) return false;
    const sourceA = base64ToUint8(input.weightsA);
    const sourceB = base64ToUint8(input.weightsB);
    const sourceResolution = Math.max(1, Math.round(Number(input.resolution) || 0));
    if (!sourceA || !sourceB || sourceA.length !== sourceResolution * sourceResolution * 4 || sourceB.length !== sourceA.length) {
      return false;
    }
    this.ensureAllocated();
    if (sourceResolution === this.resolution) {
      this.weightsA.set(sourceA);
      this.weightsB.set(sourceB);
    } else {
      const targetMax = this.resolution - 1;
      const sourceMax = sourceResolution - 1;
      for (let py = 0; py < this.resolution; py++) {
        const sy = clamp$1(Math.round(py / targetMax * sourceMax), 0, sourceMax);
        for (let px = 0; px < this.resolution; px++) {
          const sx = clamp$1(Math.round(px / targetMax * sourceMax), 0, sourceMax);
          const sourceIndex = (sy * sourceResolution + sx) * 4;
          const targetIndex = (py * this.resolution + px) * 4;
          this.weightsA.set(sourceA.subarray(sourceIndex, sourceIndex + 4), targetIndex);
          this.weightsB.set(sourceB.subarray(sourceIndex, sourceIndex + 4), targetIndex);
        }
      }
    }
    this._syncBounds();
    this.textureA.needsUpdate = true;
    this.textureB.needsUpdate = true;
    this.revision++;
    return true;
  }
  dispose() {
    this.layersField?.dispose();
    this.textureA.dispose();
    this.textureB.dispose();
  }
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smoothstep = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const BOUNDS_EPSILON = 1e-6;
function boundsEqual(originA, spanA, originB, spanB) {
  return Math.abs(originA.x - originB.x) <= BOUNDS_EPSILON && Math.abs(originA.z - originB.z) <= BOUNDS_EPSILON && Math.abs(spanA.x - spanB.x) <= BOUNDS_EPSILON && Math.abs(spanA.z - spanB.z) <= BOUNDS_EPSILON;
}
const hash2 = (x, y, seed) => {
  let value = Math.imul(Math.floor(x), 374761393) + Math.imul(Math.floor(y), 668265263) + Math.imul(Math.floor(seed), 1442695041);
  value = Math.imul(value ^ value >>> 13, 1274126177);
  return ((value ^ value >>> 16) >>> 0) / 4294967295;
};
const valueNoise2D = (x, y, seed) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = smoothstep(fx);
  const sy = smoothstep(fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return (top + (bottom - top) * sy) * 2 - 1;
};
const reliefNoise2D = (x, y, seed, roughness) => {
  let value = 0;
  let amplitude = 1;
  let frequency = 1;
  let weight = 0;
  const persistence = 0.25 + clamp(roughness, 0, 1) * 0.55;
  for (let octave = 0; octave < 4; octave++) {
    value += valueNoise2D(x * frequency, y * frequency, seed + octave * 1013) * amplitude;
    weight += amplitude;
    amplitude *= persistence;
    frequency *= 2.07;
  }
  return weight > 0 ? value / weight : 0;
};
function resolutionForTier(gpuTier) {
  if (gpuTier === "low") return 384;
  if (gpuTier === "medium") return 512;
  return 640;
}
function makeHeightTexture(data, resolution) {
  const texture = new THREE.DataTexture(
    data,
    resolution,
    resolution,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}
function typedArrayToBase64(array) {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let binary = "";
  const chunk = 32768;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
function base64ToFloat32(base64) {
  if (typeof base64 !== "string" || !base64) return null;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  if (bytes.byteLength % Float32Array.BYTES_PER_ELEMENT !== 0) return null;
  const copy = bytes.slice();
  return new Float32Array(copy.buffer);
}
class ManualTerrainField {
  constructor({ uniforms, getBounds, getBaseHeightAt = () => 0, gpuTier = "high", resolution }) {
    this.uniforms = uniforms;
    this.getBounds = getBounds;
    this.getBaseHeightAt = getBaseHeightAt;
    this.targetResolution = resolution || resolutionForTier(gpuTier);
    this.resolution = 1;
    this.shapeHeight = new Float32Array(this.resolution * this.resolution);
    this.sculptDelta = new Float32Array(this.resolution * this.resolution);
    this.heightDelta = new Float32Array(this.resolution * this.resolution);
    this.heightData = new Uint16Array(this.resolution * this.resolution * 4);
    this.origin = { x: 0, z: 0 };
    this.span = { x: 1, z: 1 };
    this.revision = 0;
    this.sculptRevision = 0;
    this._uploadPending = false;
    this.texture = makeHeightTexture(this.heightData, this.resolution);
    this._syncBounds();
    this._upload();
    this._bindUniforms();
  }
  ensureAllocated() {
    if (this.resolution === this.targetResolution) return false;
    this.resolution = this.targetResolution;
    this.shapeHeight = new Float32Array(this.resolution * this.resolution);
    this.sculptDelta = new Float32Array(this.resolution * this.resolution);
    this.heightDelta = new Float32Array(this.resolution * this.resolution);
    this.heightData = new Uint16Array(this.resolution * this.resolution * 4);
    const previousTexture = this.texture;
    this.texture = makeHeightTexture(this.heightData, this.resolution);
    previousTexture.dispose();
    this._bindUniforms();
    this._composeAll();
    return true;
  }
  _bindUniforms() {
    this.uniforms.uManualHeightTexture.value = this.texture;
    this.uniforms.uManualOrigin.value.set(this.origin.x, this.origin.z);
    this.uniforms.uManualSpan.value.set(this.span.x, this.span.z);
  }
  _readBounds() {
    const bounds = this.getBounds?.() ?? {};
    return {
      origin: { x: Number(bounds?.origin?.x) || 0, z: Number(bounds?.origin?.z) || 0 },
      span: {
        x: Math.max(1, Number(bounds?.span?.x) || 1),
        z: Math.max(1, Number(bounds?.span?.z) || 1)
      }
    };
  }
  _resampleScalarField(source, sourceOrigin, sourceSpan) {
    const target = new Float32Array(this.resolution * this.resolution);
    const max = this.resolution - 1;
    if (max <= 0) return target;
    for (let py = 0; py < this.resolution; py++) {
      const worldZ = this.origin.z + py / max * this.span.z;
      const sourceY = (worldZ - sourceOrigin.z) / sourceSpan.z * max;
      if (sourceY < 0 || sourceY > max) continue;
      const y0 = Math.floor(sourceY);
      const y1 = Math.min(max, y0 + 1);
      const fy = sourceY - y0;
      for (let px = 0; px < this.resolution; px++) {
        const worldX = this.origin.x + px / max * this.span.x;
        const sourceX = (worldX - sourceOrigin.x) / sourceSpan.x * max;
        if (sourceX < 0 || sourceX > max) continue;
        const x0 = Math.floor(sourceX);
        const x1 = Math.min(max, x0 + 1);
        const fx = sourceX - x0;
        const top = source[y0 * this.resolution + x0] + (source[y0 * this.resolution + x1] - source[y0 * this.resolution + x0]) * fx;
        const bottom = source[y1 * this.resolution + x0] + (source[y1 * this.resolution + x1] - source[y1 * this.resolution + x0]) * fx;
        target[py * this.resolution + px] = top + (bottom - top) * fy;
      }
    }
    return target;
  }
  _syncBounds() {
    const next = this._readBounds();
    const previousOrigin = this.origin;
    const previousSpan = this.span;
    const changed = !boundsEqual(previousOrigin, previousSpan, next.origin, next.span);
    if (changed) {
      const previousSculpt = this.sculptDelta;
      this.origin = next.origin;
      this.span = next.span;
      this.sculptDelta = this._resampleScalarField(previousSculpt, previousOrigin, previousSpan);
    }
    this.uniforms.uManualOrigin.value.set(this.origin.x, this.origin.z);
    this.uniforms.uManualSpan.value.set(this.span.x, this.span.z);
    return changed;
  }
  _composeIndex(index) {
    this.heightDelta[index] = this.shapeHeight[index] + this.sculptDelta[index];
    this.heightData[index * 4] = THREE.DataUtils.toHalfFloat(this.heightDelta[index]);
    this.heightData[index * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  _composeAll() {
    for (let index = 0; index < this.heightDelta.length; index++) this._composeIndex(index);
    this.texture.needsUpdate = true;
  }
  _queueUpload() {
    this._uploadPending = true;
  }
  flushUploads() {
    if (!this._uploadPending) return false;
    this.texture.needsUpdate = true;
    this._uploadPending = false;
    return true;
  }
  _copyHeightRegion(minX, maxX, minY, maxY) {
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const data = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      const sourceStart = (minY + y) * this.resolution + minX;
      for (let x = 0; x < width; x++) {
        const px = minX + x;
        const py = minY + y;
        data[y * width + x] = this.heightDelta[sourceStart + x] + this._baseHeightAtPixel(px, py);
      }
    }
    return { data, minX, minY, width, height };
  }
  _baseHeightAtPixel(px, py) {
    const max = Math.max(1, this.resolution - 1);
    const worldX = this.origin.x + px / max * this.span.x;
    const worldZ = this.origin.z + py / max * this.span.z;
    return Number(this.getBaseHeightAt?.(worldX, worldZ)) || 0;
  }
  _sampleRegion(region, px, py) {
    const x = clamp(Math.round(px) - region.minX, 0, region.width - 1);
    const y = clamp(Math.round(py) - region.minY, 0, region.height - 1);
    return region.data[y * region.width + x];
  }
  _upload() {
    this._composeAll();
  }
  rebuild(shapes) {
    if (shapes?.length) this.ensureAllocated();
    this._syncBounds();
    this.shapeHeight.fill(0);
    const resolution = this.resolution;
    const maxX = resolution - 1;
    const maxY = resolution - 1;
    for (const shape of shapes) {
      if (shape.enabled === false || shape.opacity <= 0) continue;
      const radius = Math.max(shape.scale.x, shape.scale.z) * 1.2;
      const minPx = clamp(Math.floor((shape.position.x - radius - this.origin.x) / this.span.x * maxX), 0, maxX);
      const maxPx = clamp(Math.ceil((shape.position.x + radius - this.origin.x) / this.span.x * maxX), 0, maxX);
      const minPy = clamp(Math.floor((shape.position.z - radius - this.origin.z) / this.span.z * maxY), 0, maxY);
      const maxPy = clamp(Math.ceil((shape.position.z + radius - this.origin.z) / this.span.z * maxY), 0, maxY);
      for (let py = minPy; py <= maxPy; py++) {
        const z = this.origin.z + py / maxY * this.span.z;
        const row = py * resolution;
        for (let px = minPx; px <= maxPx; px++) {
          const x = this.origin.x + px / maxX * this.span.x;
          const index = row + px;
          const sample = evaluateManualShapeSample(shape, x, z);
          this.shapeHeight[index] = blendManualShapeHeight(this.shapeHeight[index], shape, sample);
        }
      }
    }
    this._composeAll();
    this.revision++;
  }
  syncBounds(shapes = []) {
    if (!this._syncBounds()) return false;
    this.rebuild(shapes);
    return true;
  }
  worldToPixel(x, z) {
    return {
      px: (x - this.origin.x) / this.span.x * (this.resolution - 1),
      py: (z - this.origin.z) / this.span.z * (this.resolution - 1)
    };
  }
  _sampleArray(array, px, py) {
    const ix = clamp(Math.round(px), 0, this.resolution - 1);
    const iy = clamp(Math.round(py), 0, this.resolution - 1);
    return array[iy * this.resolution + ix];
  }
  _brushAlpha(distance, pixelRadius, falloff, strength) {
    if (distance > pixelRadius) return 0;
    const radial = 1 - distance / pixelRadius;
    const softness = Math.max(0.02, falloff);
    return smoothstep(radial / softness) * clamp(strength, 0.01, 1);
  }
  _stampErosion({
    center,
    pixelRadiusX,
    pixelRadiusY,
    minX,
    maxX,
    minY,
    maxY,
    strength,
    falloff,
    iterations,
    deposition,
    talus
  }) {
    const sourceMinX = Math.max(0, minX - 1);
    const sourceMaxX = Math.min(this.resolution - 1, maxX + 1);
    const sourceMinY = Math.max(0, minY - 1);
    const sourceMaxY = Math.min(this.resolution - 1, maxY + 1);
    const width = sourceMaxX - sourceMinX + 1;
    const height = sourceMaxY - sourceMinY + 1;
    let working = new Float32Array(width * height);
    let next = new Float32Array(width * height);
    for (let localY = 0; localY < height; localY++) {
      const sourceRow = (sourceMinY + localY) * this.resolution;
      const targetRow = localY * width;
      for (let localX = 0; localX < width; localX++) {
        const px = sourceMinX + localX;
        const py = sourceMinY + localY;
        working[targetRow + localX] = this.heightDelta[sourceRow + px] + this._baseHeightAtPixel(px, py);
      }
    }
    const passCount = clamp(Math.round(iterations) || 1, 1, 10);
    const depositRatio = clamp(deposition, 0, 1);
    const slopeThreshold = Math.max(0, Number(talus) || 0);
    for (let pass = 0; pass < passCount; pass++) {
      next.set(working);
      for (let py = minY; py <= maxY; py++) {
        const localY = py - sourceMinY;
        for (let px = minX; px <= maxX; px++) {
          const distance = Math.hypot(
            (px - center.px) / pixelRadiusX,
            (py - center.py) / pixelRadiusY
          );
          const alpha = this._brushAlpha(distance, 1, falloff, strength);
          if (alpha <= 0) continue;
          const localX = px - sourceMinX;
          const localIndex = localY * width + localX;
          const current = working[localIndex];
          let lowest = current;
          let lowestIndex = localIndex;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              if (ox === 0 && oy === 0) continue;
              const neighborX = localX + ox;
              const neighborY = localY + oy;
              if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) continue;
              const neighborIndex = neighborY * width + neighborX;
              const neighbor = working[neighborIndex];
              if (neighbor < lowest) {
                lowest = neighbor;
                lowestIndex = neighborIndex;
              }
            }
          }
          const mobileSlope = current - lowest - slopeThreshold;
          if (mobileSlope <= 0 || lowestIndex === localIndex) continue;
          const transported = Math.min(
            mobileSlope * 0.42,
            mobileSlope * alpha * (0.32 / Math.sqrt(passCount))
          );
          next[localIndex] -= transported;
          next[lowestIndex] += transported * depositRatio;
        }
      }
      [working, next] = [next, working];
    }
    for (let py = minY; py <= maxY; py++) {
      const localRow = (py - sourceMinY) * width;
      const terrainRow = py * this.resolution;
      for (let px = minX; px <= maxX; px++) {
        const distance = Math.hypot(
          (px - center.px) / pixelRadiusX,
          (py - center.py) / pixelRadiusY
        );
        if (distance > 1) continue;
        const index = terrainRow + px;
        const erodedHeight = working[localRow + px - sourceMinX];
        this.sculptDelta[index] = clamp(
          erodedHeight - this._baseHeightAtPixel(px, py) - this.shapeHeight[index],
          -3e3,
          3e3
        );
        this._composeIndex(index);
      }
    }
  }
  stamp({
    x,
    z,
    radius,
    strength,
    falloff,
    tool,
    targetHeight = 0,
    creaseWidth = 0.2,
    detailScale = 32,
    detailRoughness = 0.55,
    detailSeed = 1337,
    terraceStep = 24,
    erosionIterations = 3,
    erosionDeposition = 0.65,
    erosionTalus = 1.5
  }) {
    this.ensureAllocated();
    this._syncBounds();
    const center = this.worldToPixel(x, z);
    const pixelRadiusX = Math.max(1, radius / this.span.x * (this.resolution - 1));
    const pixelRadiusY = Math.max(1, radius / this.span.z * (this.resolution - 1));
    const minX = clamp(Math.floor(center.px - pixelRadiusX), 0, this.resolution - 1);
    const maxX = clamp(Math.ceil(center.px + pixelRadiusX), 0, this.resolution - 1);
    const minY = clamp(Math.floor(center.py - pixelRadiusY), 0, this.resolution - 1);
    const maxY = clamp(Math.ceil(center.py + pixelRadiusY), 0, this.resolution - 1);
    if (tool === "erode") {
      this._stampErosion({
        center,
        pixelRadiusX,
        pixelRadiusY,
        minX,
        maxX,
        minY,
        maxY,
        strength,
        falloff,
        iterations: erosionIterations,
        deposition: erosionDeposition,
        talus: erosionTalus
      });
      this._queueUpload();
      this.revision++;
      this.sculptRevision++;
      return;
    }
    const smoothStepX = tool === "smooth" ? Math.max(1, Math.round(pixelRadiusX * 0.07)) : 0;
    const smoothStepY = tool === "smooth" ? Math.max(1, Math.round(pixelRadiusY * 0.07)) : 0;
    const sourceTotal = tool === "smooth" ? this._copyHeightRegion(
      Math.max(0, minX - smoothStepX),
      Math.min(this.resolution - 1, maxX + smoothStepX),
      Math.max(0, minY - smoothStepY),
      Math.min(this.resolution - 1, maxY + smoothStepY)
    ) : null;
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const normalizedDistance = Math.hypot(
          (px - center.px) / pixelRadiusX,
          (py - center.py) / pixelRadiusY
        );
        const alpha = this._brushAlpha(normalizedDistance, 1, falloff, strength);
        if (alpha <= 0) continue;
        const index = py * this.resolution + px;
        const current = this.sculptDelta[index];
        let next = current;
        if (tool === "lower") {
          next = current - 16 * alpha;
        } else if (tool === "flatten") {
          const baseHeight = this._baseHeightAtPixel(px, py);
          next = current + (targetHeight - baseHeight - this.shapeHeight[index] - current) * alpha;
        } else if (tool === "smooth") {
          let sum = 0;
          let count = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const sx = clamp(px + ox * smoothStepX, 0, this.resolution - 1);
              const sy = clamp(py + oy * smoothStepY, 0, this.resolution - 1);
              sum += this._sampleRegion(sourceTotal, sx, sy);
              count++;
            }
          }
          const average = sum / Math.max(1, count);
          const desired = average - this._baseHeightAtPixel(px, py) - this.shapeHeight[index];
          next = current + (desired - current) * alpha;
        } else if (tool === "crease" || tool === "ridge") {
          const width = clamp(creaseWidth, 0.04, 0.8);
          const core = Math.exp(-4 * (normalizedDistance / width) ** 2);
          const rimCenter = width * 1.9;
          const rimWidth = Math.max(0.035, width * 0.62);
          const rim = Math.exp(-2.5 * ((normalizedDistance - rimCenter) / rimWidth) ** 2);
          const direction = tool === "ridge" ? 1 : -1;
          next = current + direction * (24 * core - 5 * rim) * alpha;
        } else if (tool === "detail") {
          const worldX = this.origin.x + px / (this.resolution - 1) * this.span.x;
          const worldZ = this.origin.z + py / (this.resolution - 1) * this.span.z;
          const frequency = 1 / Math.max(2, detailScale);
          const relief = reliefNoise2D(
            worldX * frequency,
            worldZ * frequency,
            Math.round(detailSeed),
            detailRoughness
          );
          next = current + relief * 20 * alpha;
        } else if (tool === "terrace") {
          const stepHeight = Math.max(1, terraceStep);
          const currentTotal = this._baseHeightAtPixel(px, py) + this.shapeHeight[index] + current;
          const terracedTotal = Math.round(currentTotal / stepHeight) * stepHeight;
          next = current + (terracedTotal - currentTotal) * alpha;
        } else if (tool === "erase") {
          next = current * (1 - alpha);
        } else {
          next = current + 16 * alpha;
        }
        this.sculptDelta[index] = clamp(next, -3e3, 3e3);
        this._composeIndex(index);
      }
    }
    this._queueUpload();
    this.revision++;
    this.sculptRevision++;
  }
  clearSculpt() {
    this.sculptDelta.fill(0);
    this._composeAll();
    this.revision++;
    this.sculptRevision++;
  }
  isSculptEmpty() {
    for (let index = 0; index < this.sculptDelta.length; index++) {
      if (Math.abs(this.sculptDelta[index]) > 1e-4) return false;
    }
    return true;
  }
  serializeSculpt() {
    if (this.isSculptEmpty()) return null;
    return {
      version: 1,
      resolution: this.resolution,
      data: typedArrayToBase64(this.sculptDelta)
    };
  }
  loadSculpt(input) {
    const source = input?.version === 1 ? base64ToFloat32(input.data) : null;
    if (source) this.ensureAllocated();
    this.sculptDelta.fill(0);
    const sourceResolution = Math.max(1, Math.round(Number(input?.resolution) || 0));
    if (source && source.length === sourceResolution * sourceResolution) {
      if (sourceResolution === this.resolution) {
        this.sculptDelta.set(source);
      } else {
        const targetMax = this.resolution - 1;
        const sourceMax = sourceResolution - 1;
        for (let py = 0; py < this.resolution; py++) {
          const sy = clamp(Math.round(py / targetMax * sourceMax), 0, sourceMax);
          for (let px = 0; px < this.resolution; px++) {
            const sx = clamp(Math.round(px / targetMax * sourceMax), 0, sourceMax);
            this.sculptDelta[py * this.resolution + px] = source[sy * sourceResolution + sx];
          }
        }
      }
    }
    this._composeAll();
    this.revision++;
    this.sculptRevision++;
    return !!source;
  }
  sampleHeightOffset(x, z) {
    const u = (x - this.origin.x) / this.span.x;
    const v = (z - this.origin.z) / this.span.z;
    if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
    return this._sampleArray(this.heightDelta, u * (this.resolution - 1), v * (this.resolution - 1));
  }
  dispose() {
    this.texture.dispose();
  }
}
function normalizeTerrainSource(input, base, defaults, mode = "finite") {
  const patch = input ?? {};
  const kind = patch.kind ?? base.kind;
  if (!["noise", "graph", "manual", "heightmap"].includes(kind))
    throw new TypeError("Unsupported source.kind");
  if (mode === "planet" && kind !== "noise")
    throw new TypeError("Planet worlds require a noise source with a 3D evaluator");
  if (mode === "infinite" && ["manual", "heightmap"].includes(kind))
    throw new TypeError("Bounded manual/heightmap sources require finite terrain");
  const allowed = [
    ...Object.keys(defaults),
    "stack",
    "graph",
    "document",
    "resolution",
    "data",
    "width",
    "height"
  ];
  for (const key of Object.keys(patch))
    if (!allowed.includes(key)) throw new TypeError(`Unsupported terrain option: source.${key}`);
  const next = { ...defaults, ...kind === base.kind ? base : {}, ...patch, kind };
  if (["noise", "manual"].includes(kind) && next.stack)
    next.stack = migrateStack(structuredClone(next.stack));
  if (kind === "graph") {
    if (!next.graph) throw new TypeError("A terrain graph document is required");
    const compiled = compileTerrainGraph(next.graph);
    if (!compiled.ok) throw new TypeError(compiled.diagnostics.map((d) => d.message).join("; "));
    next.graph = structuredClone(next.graph);
  }
  if (kind === "manual") {
    next.document = normalizeManualTerrainDocument(structuredClone(next.document ?? {}));
    if (next.document.baseSource === "nodes" && !next.graph)
      throw new TypeError("Manual nodes base requires source.graph");
    if (next.graph) next.graph = structuredClone(next.graph);
    if (next.document.baseSource === "nodes" && !compileTerrainGraph(next.graph).ok)
      throw new TypeError("Invalid manual base graph");
    next.resolution ?? (next.resolution = 256);
    if (!Number.isInteger(next.resolution) || next.resolution < 16 || next.resolution > 1024)
      throw new RangeError("Manual resolution must be 16..1024");
  }
  if (kind === "heightmap") {
    if (![next.width, next.height].every((v) => Number.isInteger(v) && v >= 2 && v <= 4096))
      throw new RangeError("Heightmap dimensions must be 2..4096");
    if (!next.data || next.data.length !== next.width * next.height)
      throw new TypeError("Heightmap sample count does not match its dimensions");
    next.data = Array.from(next.data);
    if (next.data.some((v) => !Number.isFinite(v) || Math.abs(v) > 6e4))
      throw new RangeError("Heightmap samples must be finite world-unit heights within ±60000");
  }
  return next;
}
function packTerrainSourceUniforms(u, packed, source = {}) {
  u.uStackNormalize.value = packed.normalize ?? source.normalizeOutput ? 1 : 0;
  u.uStackOutMin.value = packed.outMin ?? source.outputMin ?? 0;
  u.uStackOutMax.value = Math.max(
    u.uStackOutMin.value + 1e-4,
    packed.outMax ?? source.outputMax ?? 1.35
  );
  for (let i = 0; i < packed.strength.length; i++) {
    u.uLayerStrength.value[i] = packed.strength[i];
    u.uLayerScale.value[i] = packed.scale[i];
    u.uLayerSeed.value[i] = packed.seed[i];
    for (const [name, values] of [
      ["uLayerParamsA", "paramsA"],
      ["uLayerParamsB", "paramsB"],
      ["uLayerMaskA", "maskA"],
      ["uLayerMaskB", "maskB"],
      ["uLayerMaskC", "maskC"]
    ]) {
      if (u[name] && packed[values]) u[name].value[i].set(...packed[values][i]);
    }
  }
  if (packed.colorA)
    for (let i = 0; i < packed.colorA.length; i++) {
      for (const name of ["A", "B", "C", "D", "Params"])
        u[`uGraphColor${name}`].value[i].set(...packed[`color${name}`][i]);
    }
}
class TerrainSource {
  constructor(configuration, mode = "finite") {
    const source = configuration.source;
    this.kind = source.kind;
    this.stack = source.stack ?? defaultLegacyStack();
    this.hasGraph = source.kind === "graph" || source.kind === "manual" && source.document.baseSource === "nodes";
    this.hasBase = source.kind === "manual" && source.document.baseSource !== "flat";
    this.program = this.hasGraph ? compileTerrainGraph(source.graph).program : generateStackGLSL(this.stack);
    this.variant = ["manual", "heightmap"].includes(source.kind) ? "manual-empty-base" : "base";
    if (source.kind === "heightmap") this.variant = "hybrid-base";
    if (this.hasBase) this.variant = "hybrid-base";
    this.signature = `${this.variant}:${this.program.sig}:${source.octaves}`;
    this.field = null;
    this.texture = null;
    this.size = configuration.layout.chunkCount * configuration.layout.chunkSize;
    if (source.kind === "manual") {
      const uniforms = {
        uManualHeightTexture: {},
        uManualOrigin: { value: new THREE.Vector2() },
        uManualSpan: { value: new THREE.Vector2() }
      };
      this.field = new ManualTerrainField({
        uniforms,
        resolution: source.resolution,
        getBounds: () => ({
          origin: { x: -this.size / 2, z: -this.size / 2 },
          span: { x: this.size, z: this.size }
        })
      });
      this.field.rebuild(source.document.shapes);
      if (source.document.sculpt) this.field.loadSculpt(source.document.sculpt);
      this.texture = this.field.texture;
      if (source.document.surfacePaint) {
        this.paint = new ManualSurfacePaintField({
          resolution: source.resolution,
          getBounds: () => ({
            origin: { x: -this.size / 2, z: -this.size / 2 },
            span: { x: this.size, z: this.size }
          })
        });
        this.paint.load(source.document.surfacePaint);
      }
    } else if (source.kind === "heightmap") {
      this.width = source.width;
      this.height = source.height;
      this.data = source.data;
      const pixels = new Uint16Array(source.data.length * 4);
      source.data.forEach((v, i) => {
        pixels[i * 4] = THREE.DataUtils.toHalfFloat(v);
        pixels[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
      });
      this.texture = new THREE.DataTexture(
        pixels,
        source.width,
        source.height,
        THREE.RGBAFormat,
        THREE.HalfFloatType
      );
      this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
      this.texture.needsUpdate = true;
    }
    this.minHeight = 0;
    this.maxHeight = 0;
    if (this.texture) {
      const data = this.texture.image.data;
      for (let i = 0; i < data.length; i += 4) {
        const h = THREE.DataUtils.fromHalfFloat(data[i]);
        this.minHeight = Math.min(this.minHeight, h);
        this.maxHeight = Math.max(this.maxHeight, h);
      }
    }
  }
  install(uniforms, sampler) {
    uniforms.uManualEnabled.value = this.texture ? 1 : 0;
    uniforms.uPaintBaseMult.value = this.texture && !this.hasBase ? 0 : 1;
    uniforms.uManualHeightTexture.value = this.texture;
    if (this.texture) {
      uniforms.uManualOrigin.value.set(-this.size / 2, -this.size / 2);
      uniforms.uManualSpan.value.set(this.size, this.size);
    }
    packTerrainSourceUniforms(
      uniforms,
      this.hasGraph ? this.program.packUniforms() : packStackUniforms(this.stack),
      this.stack
    );
    if (this.paint) {
      this.paint.bind(uniforms);
      this.paint.flushUploads();
    } else {
      uniforms.uSurfacePaintEnabled.value = 0;
    }
    sampler?.setStack(this.stack);
    sampler?.setHeightProgram?.(this.hasGraph ? this.program : null);
  }
  sample(x, z, fallback) {
    if (this.field)
      return this.field.sampleHeightOffset(x, z) + (this.hasBase ? fallback(x, z) : 0);
    if (!this.data) return fallback(x, z);
    const px = Math.max(0, Math.min(this.width - 1, (x / this.size + 0.5) * this.width - 0.5));
    const py = Math.max(0, Math.min(this.height - 1, (z / this.size + 0.5) * this.height - 0.5));
    const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(x0 + 1, this.width - 1), y1 = Math.min(y0 + 1, this.height - 1);
    const at = (a, b) => THREE.DataUtils.fromHalfFloat(this.texture.image.data[(b * this.width + a) * 4]);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(x0, y0), at(x1, y0), px - x0),
      THREE.MathUtils.lerp(at(x0, y1), at(x1, y1), px - x0),
      py - y0
    );
  }
  dispose() {
    this.paint?.dispose();
    if (this.field) this.field.dispose();
    else this.texture?.dispose();
  }
}
export {
  MINI_BEVEL_GLSL as M,
  PALETTE_UNIFORMS_GLSL as P,
  SURFACE_TEXTURE_UNIFORMS_GLSL as S,
  TERRAIN_COLOR_FUNCTIONS_GLSL as T,
  SURFACE_TEXTURE_FUNCTIONS_GLSL as a,
  TerrainSource as b,
  miniBevelPoint as c,
  SURFACE_SAMPLE_GLSL as d,
  installSurfaceMaterialBackend as i,
  miniFootprint as m,
  normalizeTerrainSource as n,
  sampleMiniHeight as s
};
//# sourceMappingURL=TerrainSources-CbU_2sUT.js.map
