function createExportCanvas(width = 1, height = 1) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  throw new Error("Image encoding requires OffscreenCanvas or a browser canvas");
}
function exportError(value, fallback = "Export failed without an error message") {
  if (value instanceof Error) return value;
  const error = new Error(value?.message || (value == null ? fallback : String(value)));
  if (value?.code) error.code = value.code;
  return error;
}
async function serializeGlb(model, exporter) {
  try {
    if (!exporter) {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      exporter = new GLTFExporter();
    }
    const result = await exporter.parseAsync(model, { binary: true, animations: [] });
    if (!(result instanceof ArrayBuffer) || result.byteLength === 0) throw new Error("GLB encoder returned an empty or invalid model");
    return new Uint8Array(result);
  } catch (reason) {
    throw exportError(reason, "GLB serialization failed without an error message");
  }
}
async function canvasPngBytes(canvas) {
  const blob = typeof canvas.convertToBlob === "function" ? await canvas.convertToBlob({ type: "image/png" }) : await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encoding failed: the browser returned no image data");
  return new Uint8Array(await blob.arrayBuffer());
}
export {
  canvasPngBytes as a,
  createExportCanvas as c,
  exportError as e,
  serializeGlb as s
};
//# sourceMappingURL=ExportEncoding-DOxfYfK8.js.map
