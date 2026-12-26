import { GRADING } from "@repo/config";

type Size = { width: number; height: number };
const LONG_SIDES = [1600, 1280, 1024, 800];
const QUALITIES = [0.85, 0.7, 0.55];

export function fitWithin(width: number, height: number, longSide: number): Size {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Lowers quality, then size, until the photo is small enough (VER-04); null if it never is. */
export async function shrinkToJpeg(
  { width, height }: Size,
  draw: (size: Size, quality: number) => Promise<Blob | null>,
): Promise<Blob | null> {
  if (width === 0 || height === 0) return null;
  for (const side of LONG_SIDES)
    for (const quality of QUALITIES) {
      const blob = await draw(fitWithin(width, height, side), quality);
      if (blob === null) return null;
      if (blob.size <= GRADING.IMAGE_MAX_BYTES) return blob;
    }
  return null;
}

/**
 * The photo as a small JPEG, or null if the browser cannot open the file. Drawing it again also
 * drops everything that is not pixels: place, time and device.
 */
export async function preparePhoto(file: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    return await shrinkToJpeg(bitmap, (size, quality) => {
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (context === null) return Promise.resolve(null);
      // A transparent PNG would turn black.
      context.fillStyle = "white";
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    });
  } finally {
    bitmap.close();
  }
}
