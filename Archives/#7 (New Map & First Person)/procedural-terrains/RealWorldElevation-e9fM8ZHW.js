import { HalfFloatType, DataUtils, UnsignedByteType } from "three";
function heightExportRange(uniforms, heightScale) {
  const meters = (uniforms.uImportHeightMeters?.value ?? 0) > 0.5 && (uniforms.uImportHeightMode?.value ?? 0) > 1.5 && (uniforms.uInfiniteMode?.value ?? 0) < 0.5;
  if (!meters) return { min: 0, max: heightScale };
  const range = uniforms.uImportElevationRange.value;
  const strength = uniforms.uImportHeightStrength.value;
  const offset = uniforms.uImportHeightOffset.value;
  const a = range.x * strength + offset;
  const b = (range.x + range.y) * strength + offset;
  return { min: Math.min(0, a, b), max: Math.max(heightScale * 1.35, a, b) };
}
function sampleImportedHeight(uniforms, x, z) {
  const texture = uniforms.uImportHeightTex?.value;
  const image = texture?.image;
  if (!image?.data || !image.width || !image.height) return null;
  const region = uniforms.uImportHeightRegion.value;
  const fx = Math.max(0, Math.min(image.width - 1, (x - region.x) / region.z * image.width - 0.5));
  const fy = Math.max(0, Math.min(image.height - 1, (z - region.y) / region.w * image.height - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(image.width - 1, x0 + 1), y1 = Math.min(image.height - 1, y0 + 1);
  const meters = (uniforms.uImportHeightMeters?.value ?? 0) > 0.5;
  const read = (px, py) => {
    const i = (py * image.width + px) * 4;
    const channel = (lane) => texture.type === HalfFloatType ? DataUtils.fromHalfFloat(image.data[i + lane]) : image.data[i + lane] / (texture.type === UnsignedByteType ? 255 : 1);
    return meters ? channel(0) + channel(1) : channel(0) * 0.2126 + channel(1) * 0.7152 + channel(2) * 0.0722;
  };
  const tx = fx - x0, ty = fy - y0;
  const top = read(x0, y0) * (1 - tx) + read(x1, y0) * tx;
  const bottom = read(x0, y1) * (1 - tx) + read(x1, y1) * tx;
  let value = top * (1 - ty) + bottom * ty;
  if (meters) value = value * uniforms.uImportElevationRange.value.y + uniforms.uImportElevationRange.value.x;
  else value *= uniforms.uHeightScale.value;
  return value * uniforms.uImportHeightStrength.value + uniforms.uImportHeightOffset.value;
}
export {
  heightExportRange as h,
  sampleImportedHeight as s
};
//# sourceMappingURL=RealWorldElevation-e9fM8ZHW.js.map
