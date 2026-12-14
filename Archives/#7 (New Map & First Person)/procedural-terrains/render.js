import * as THREE from "three";
import { Pass } from "three/addons/postprocessing/Pass.js";
import { w as withRendererState } from "./RendererState-BwgUc9ze.js";
import { T, c } from "./TerrainHeightCache-DWyGNh6z.js";
import { c as applyTerrainDetailUniforms } from "./ProgramHealthGate-C9epuXyb.js";
import { D as DetailPageCache } from "./DetailPageCache-C0qhr02H.js";
function visible(object) {
  for (let o = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
const vertexShader = "varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const fragmentShader = "uniform sampler2D tColor;varying vec2 vUv;void main(){gl_FragColor=texture2D(tColor,vUv);}";
class TerrainRenderPipeline {
  constructor({ renderer, terrains = [], effects = [] }) {
    if (!renderer?.isWebGLRenderer) throw new TypeError("A THREE.WebGLRenderer is required");
    for (const terrain of terrains)
      if (terrain._renderer !== renderer)
        throw new TypeError("Pipeline and terrains must share the same renderer");
    for (const effect of effects)
      if (effect.terrain?._renderer !== renderer) throw new TypeError("Pipeline and effects must share the same renderer");
    this.effects = effects;
    this.renderer = renderer;
    this.terrains = terrains;
    this.target = null;
    this.compositeTarget = null;
    this.disposed = false;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null } },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.quad);
    this.camera = new THREE.Camera();
  }
  _target(width, height) {
    if (this.target?.width === width && this.target?.height === height) return;
    this.target?.dispose();
    this.compositeTarget?.dispose();
    this.compositeTarget = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false });
    this.target = new THREE.WebGLRenderTarget(width, height, {
      depthTexture: new THREE.DepthTexture(width, height),
      depthBuffer: true
    });
  }
  render(scene, camera, { target = null } = {}) {
    if (this.disposed) throw new Error("TerrainRenderPipeline disposed");
    const r = this.renderer;
    return withRendererState(r, () => {
      const size = target ? new THREE.Vector2(target.width, target.height) : r.getDrawingBufferSize(new THREE.Vector2());
      this._target(size.x, size.y);
      r.autoClear = true;
      r.setScissorTest(false);
      const layers = [.../* @__PURE__ */ new Set([...this.terrains.flatMap((t) => [...t._layers]), ...this.effects])].filter((l) => !l.scope?.disposed);
      const waters = layers.filter((l) => l.system && visible(l.object)), clouds = layers.filter((l) => l.layer && visible(l.object));
      const visibility = clouds.map((l) => [l.layer.mesh, l.layer.mesh.visible]);
      try {
        for (const [mesh] of visibility) mesh.visible = false;
        for (const l of layers) l.beforeRender?.();
        const hidden = [...new Set(waters.flatMap((l) => [l.object, ...l.system.auxiliaryWaterMeshes()]))].filter(Boolean).map((object) => [object, object.visible]);
        try {
          for (const [object] of hidden) object.visible = false;
          for (const l of waters) {
            l.system.capturePlanarReflection(r, scene, camera, size);
            l.system.captureSceneRefraction(r, scene, camera, size);
          }
        } finally {
          for (const [object, visible2] of hidden) object.visible = visible2;
        }
        r.setRenderTarget(this.target);
        r.clear(true, true, true);
        r.render(scene, camera);
        for (const [mesh, v] of visibility) mesh.visible = v;
        let output = this.target;
        if (clouds.length) {
          this.material.uniforms.tColor.value = this.target.texture;
          r.setRenderTarget(this.compositeTarget);
          r.render(this.scene, this.camera);
          output = this.compositeTarget;
        }
        for (const l of clouds) {
          const c2 = l.layer;
          c2.useSceneDepth(this.target.depthTexture, camera, size);
          c2.renderLowRes(r, camera, size);
          r.setRenderTarget(output);
          if (c2.usesLowRes) c2.compositeLowRes(r, this.target.depthTexture);
          else if (c2.active) {
            r.autoClear = false;
            r.render(l.group, camera);
            r.autoClear = true;
          }
        }
        for (const l of waters)
          output = l.underwater.compositeFromTarget(r, camera, {
            width: output.width,
            height: output.height,
            texture: output.texture,
            depthTexture: this.target.depthTexture
          });
        this.material.uniforms.tColor.value = output.texture;
        r.setRenderTarget(target);
        r.setViewport(0, 0, size.x, size.y);
        r.render(this.scene, this.camera);
      } finally {
        for (const [mesh, v] of visibility) mesh.visible = v;
      }
    });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.target?.dispose();
    this.compositeTarget?.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
class TerrainPass extends Pass {
  constructor(scene, camera, options) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.pipeline = new TerrainRenderPipeline(options);
    this.needsSwap = true;
  }
  render(_renderer, writeBuffer) {
    if (_renderer !== this.pipeline.renderer)
      throw new TypeError("TerrainPass and composer must share the same renderer");
    this.pipeline.render(this.scene, this.camera, {
      target: this.renderToScreen ? null : writeBuffer
    });
  }
  dispose() {
    this.pipeline.dispose();
  }
}
class TerrainDetailCache {
  constructor({ terrain, quality = 2, scale = 0.16, strength = 0.72, onError } = {}) {
    if (!Number.isInteger(quality) || quality < 1 || quality > 3 || !Number.isFinite(scale) || scale <= 0 || !Number.isFinite(strength) || strength < 0)
      throw new RangeError("Invalid detail quality, scale or strength");
    terrain._assertAlive();
    if (terrain._externalDetailCache) throw new Error("Terrain already has an explicit detail cache");
    terrain._detailPageCache?.dispose();
    terrain._detailPageCache = null;
    terrain._externalDetailCache = this;
    this.terrain = terrain;
    this.quality = quality;
    this.scale = scale;
    this.strength = strength;
    this.disposed = false;
    this.cache = new DetailPageCache({
      renderer: terrain._renderer,
      uniforms: terrain._uniforms,
      onError
    });
    this._detach = terrain.addLayer(this);
    this._apply();
  }
  _apply() {
    const u = this.terrain._uniforms;
    u.uTerrainDetailQuality.value = this.quality;
    u.uTerrainDetailScale.value = this.scale;
    u.uTerrainDetailStrength.value = this.strength;
  }
  onTerrainChanged() {
    this.cache.invalidate();
    this._apply();
  }
  update(dt, { camera }) {
    const t = this.terrain, seed = t._uniforms.uSeedOffset.value;
    withRendererState(
      t._renderer,
      () => this.cache.update({
        camera,
        mode: t.mode,
        generation: t._revision,
        scale: this.scale * (0.55 + 0.7 * this.quality / 3),
        seedX: seed.x,
        seedY: seed.y,
        active: true,
        dt
      })
    );
  }
  getDiagnostics() {
    return {
      pending: this.cache.pending.size,
      cpuPages: this.cache.cpu.size,
      ready: this.cache.hasReadyPage
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._detach();
    this.cache.dispose();
    this.terrain._externalDetailCache = null;
    applyTerrainDetailUniforms(this.terrain._uniforms, this.terrain.configuration.material);
    this.terrain._uniforms.uDetailGlobalBlend.value = 0;
    this.terrain._uniforms.uDetailPageArray.value = null;
  }
}
function createDetailCache(options) {
  return new TerrainDetailCache(options);
}
export {
  TerrainDetailCache,
  T as TerrainHeightCache,
  TerrainPass,
  TerrainRenderPipeline,
  createDetailCache,
  c as createHeightCache
};
//# sourceMappingURL=render.js.map
