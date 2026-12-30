export interface CompressedProductPhoto {
  /** Compact JPEG data URL (~240px, ~10-15 KB) suitable for IndexedDB storage. */
  thumbnailDataUrl: string;
  /** Higher-resolution JPEG blob (~800px) suitable for uploading to Open Facts. */
  uploadBlob: Blob;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode selected image.'));
    img.src = url;
  });
}

function renderResizedCanvas(
  img: HTMLImageElement,
  maxDimension: number,
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH, 1));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not compress image.'));
        }
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Compresses a user-selected product photo in the browser into:
 * - a lightweight local thumbnail (~240px JPEG data URL) for IndexedDB
 * - a sharper upload blob (~800px JPEG) for optional Open Facts sharing
 */
export async function compressProductPhoto(
  file: File,
): Promise<CompressedProductPhoto> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const thumbCanvas = renderResizedCanvas(img, 240);
    const uploadCanvas = renderResizedCanvas(img, 800);

    const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
    const uploadBlob = await canvasToBlob(uploadCanvas, 'image/jpeg', 0.82);

    return { thumbnailDataUrl, uploadBlob };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
