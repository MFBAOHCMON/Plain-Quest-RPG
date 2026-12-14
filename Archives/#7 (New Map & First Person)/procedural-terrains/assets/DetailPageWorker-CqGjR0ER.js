function fract(v) {
  return v - Math.floor(v);
}
function hash12(px, py) {
  let p3x = fract(px * 0.1031);
  let p3y = fract(py * 0.1031);
  const p3z = p3x;
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  return fract((p3x + p3y) * (p3z + d));
}
function vnoise2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}
function rot2(x, y) {
  return [0.8 * x + 0.6 * y, -0.6 * x + 0.8 * y];
}
const DETAIL_PAGE_SIZE = 256;
const DETAIL_PAGE_SPAN = 128;
const clamp01 = (value) => Math.min(1, Math.max(0, value));
function detailNoise2D(x, y, scale, seedX, seedY) {
  const px = x * Math.max(scale, 1e-4) + seedX * 0.37;
  const py = y * Math.max(scale, 1e-4) + seedY * 0.37;
  const [rx, ry] = rot2(px, py);
  return clamp01(
    vnoise2(px, py) * 0.5 + vnoise2(rx * 2.73 + 19.7, ry * 2.73 + 41.1) * 0.32 + vnoise2(rx * 6.1 + 83.2, ry * 6.1 + 11.4) * 0.18
  );
}
function bakeDetailPage({ x, y, scale, seedX, seedY }) {
  const bytes = new Uint8Array(DETAIL_PAGE_SIZE * DETAIL_PAGE_SIZE * 4);
  for (let py = 0; py < DETAIL_PAGE_SIZE; py++) {
    const wy = (y + (py + 0.5) / DETAIL_PAGE_SIZE) * DETAIL_PAGE_SPAN;
    for (let px = 0; px < DETAIL_PAGE_SIZE; px++) {
      const wx = (x + (px + 0.5) / DETAIL_PAGE_SIZE) * DETAIL_PAGE_SPAN;
      const offset = (py * DETAIL_PAGE_SIZE + px) * 4;
      bytes[offset] = Math.round(detailNoise2D(wx, wy, scale, seedX, seedY) * 255);
      bytes[offset + 1] = Math.round(detailNoise2D(wx + 53, wy + 29, scale * 0.33, seedX, seedY) * 255);
      bytes[offset + 2] = Math.round(detailNoise2D(wx + 11.3, wy + 23.9, scale * 3, seedX, seedY) * 255);
      bytes[offset + 3] = Math.round(detailNoise2D(wx + 127, wy + 211, scale * 0.085, seedX, seedY) * 255);
    }
  }
  return bytes;
}
self.onmessage = ({ data }) => {
  const { id, options } = data;
  try {
    const bytes = bakeDetailPage(options);
    self.postMessage({ id, bytes }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
//# sourceMappingURL=DetailPageWorker-CqGjR0ER.js.map
