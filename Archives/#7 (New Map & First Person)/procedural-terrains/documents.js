import { m as miniParamsPatch, M as MiniPresentation } from "./MiniTerrain-CcPEKaD9.js";
import { m as miniStylePatch } from "./MiniWaterMaterial-ZrWRUh0N.js";
import { t as terrainStyle, b as terrainMaterial } from "./ProgramHealthGate-C9epuXyb.js";
import { c as createTerrain } from "./FiniteTerrain-DPFIbN3I.js";
import { c as createInfiniteTerrain } from "./InfiniteTerrain-Byuzg9_A.js";
import { c as createPlanetTerrain } from "./PlanetTerrain-hY9gFKlG.js";
import { c as createWater } from "./TerrainWater-BmYsVmU3.js";
import { c as createClouds } from "./TerrainClouds-BQ231ktc.js";
async function loadTerrainDocument(document, options = {}) {
  if (document?.format !== "procedural-terrains" || document.schemaVersion !== 1)
    throw new TypeError("Unsupported terrain document");
  const factory = {
    finite: createTerrain,
    infinite: createInfiniteTerrain,
    planet: createPlanetTerrain
  }[document.kind];
  if (!factory) throw new TypeError("Unsupported world kind");
  const mini = document.extensions?.find((extension) => extension.type === "mini");
  const miniParams = mini ? miniParamsPatch(mini.state, "all") : null;
  const configuration = mini ? {
    material: terrainMaterial(miniParams),
    style: terrainStyle(miniStylePatch(mini.state.recipe, mini.state.preset)),
    terrainFormationSeaLevel: miniParams.terrainFormationSeaLevel,
    ...document.configuration
  } : document.configuration;
  const terrain = await factory({ ...options, configuration });
  try {
    for (const extension of document.extensions ?? []) {
      options.signal?.throwIfAborted();
      if (extension.type === "mini") {
        if (terrain.mode !== "finite") throw new TypeError("Mini requires finite world");
        new MiniPresentation(terrain, extension.state, { backdrop: extension.backdrop });
      } else if (extension.type === "water")
        await createWater({ ...extension, terrain, signal: options.signal });
      else if (extension.type === "clouds")
        await createClouds({ ...extension, terrain, signal: options.signal });
      else throw new TypeError(`Unsupported terrain extension: ${extension.type}`);
    }
    return terrain;
  } catch (error) {
    terrain.dispose();
    throw error;
  }
}
export {
  loadTerrainDocument
};
//# sourceMappingURL=documents.js.map
