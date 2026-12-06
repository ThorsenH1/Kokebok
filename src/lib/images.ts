// Firestore document limit is 1 MiB. Keep total recipe images comfortably below that.
export const MAX_RECIPE_IMAGE_BYTES = 850 * 1024;
export const MAX_COVER_IMAGE_BYTES = 350 * 1024;

export function estimateBase64Bytes(dataUrl: string | null | undefined): number {
  if (!dataUrl) return 0;
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.floor(base64.length * 0.75);
}

export function getTotalImageBytes(images: string[] | null | undefined): number {
  if (!Array.isArray(images)) return 0;
  return images.reduce((sum, img) => sum + estimateBase64Bytes(img), 0);
}

export function compressImage(
  file: File,
  maxWidth = 1500,
  maxHeight = 1500,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Kunne ikke opprette bildekontekst'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Kunne ikke lese bildefilen'));
      img.src = String(event.target?.result ?? '');
    };
    reader.onerror = () => reject(new Error('Kunne ikke laste filen'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToBudget(
  file: File,
  remainingBytes: number
): Promise<string | null> {
  const presets: Array<[number, number]> = [
    [1500, 0.8],
    [1200, 0.72],
    [950, 0.65],
    [760, 0.58],
  ];

  for (const [dim, quality] of presets) {
    const dataUrl = await compressImage(file, dim, dim, quality);
    if (estimateBase64Bytes(dataUrl) <= remainingBytes) {
      return dataUrl;
    }
  }
  return null;
}
