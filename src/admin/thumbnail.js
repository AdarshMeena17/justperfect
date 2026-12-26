const ratios = { landscape: 16 / 9, portrait: 9 / 16, square: 1 };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Crop the largest rectangle of the requested aspect ratio, then zoom in
// around a position expressed as a percentage of the available travel.
export function thumbnailCrop(width, height, aspect, zoom, horizontal, vertical) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Video dimensions are unavailable.');
  }
  const ratio = ratios[aspect] || width / height;
  const scale = clamp(zoom, 1, 3);
  const cropWidth = Math.min(width, height * ratio) / scale;
  const cropHeight = cropWidth / ratio;
  const x = Math.max(0, width - cropWidth) * clamp(horizontal, 0, 100) / 100;
  const y = Math.max(0, height - cropHeight) * clamp(vertical, 0, 100) / 100;
  const outputScale = Math.min(1, 1280 / Math.max(cropWidth, cropHeight));
  return {
    x, y, width: cropWidth, height: cropHeight,
    outputWidth: Math.max(1, Math.round(cropWidth * outputScale)),
    outputHeight: Math.max(1, Math.round(cropHeight * outputScale)),
  };
}
