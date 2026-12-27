/**
 * Client-side image compression and EXIF stripping via offscreen canvas.
 * Outputs a validated WebP or JPEG data URL under maxChars (default 480,000 chars).
 */
export async function compressImageFile(
  file: File,
  maxDimension = 960,
  maxChars = 480_000,
): Promise<{ dataUrl: string; originalKb: number; compressedKb: number }> {
  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  if (!allowedTypes.has(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP images are supported.');
  }
  if (file.size > 10_000_000) {
    throw new Error('Image file is too large (max 10 MB before compression).');
  }

  const originalKb = Math.round(file.size / 1024);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas compression unavailable in this browser.');
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.82, 0.72, 0.6, 0.48];
    for (const mime of ['image/webp', 'image/jpeg']) {
      for (const q of qualities) {
        const out = canvas.toDataURL(mime, q);
        if (out.startsWith(`data:${mime};base64,`) && out.length <= maxChars) {
          return {
            dataUrl: out,
            originalKb,
            compressedKb: Math.round((out.length * 0.75) / 1024),
          };
        }
      }
    }
    throw new Error('Could not compress image under the cloud upload size limit (~350 KB). Try cropping closer.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
