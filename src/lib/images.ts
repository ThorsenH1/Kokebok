// Firestore hard document limit is 1 MiB (1,048,576 bytes), measured on the actual UTF-8 string length.
// Keep image budgets comfortably below that so metadata, pantry & chat history always fit safely.
export const MAX_RECIPE_IMAGE_BYTES = 700 * 1024;
export const MAX_AI_JOB_IMAGE_BYTES = 650 * 1024;
export const MAX_SINGLE_AI_IMAGE_BYTES = 260 * 1024;
export const MAX_COVER_IMAGE_BYTES = 320 * 1024;

/**
 * Returns the actual UTF-8 byte footprint of a data URL string in Firestore.
 * (Base64 data URLs are pure ASCII, so string length equals UTF-8 byte length.)
 */
export function estimateBase64Bytes(dataUrl: string | null | undefined): number {
  if (!dataUrl) return 0;
  return dataUrl.length;
}

export function getTotalImageBytes(images: string[] | null | undefined): number {
  if (!Array.isArray(images)) return 0;
  return images.reduce((sum, img) => sum + estimateBase64Bytes(img), 0);
}

export function formatFirestoreActionError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg =
    err && typeof err === 'object' && 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  const combined = `${code} ${msg}`.toLowerCase();

  if (combined.includes('exceeds the maximum') || combined.includes('too large') || combined.includes('invalid-argument')) {
    return 'Bildene ble for store for én sending. Prøv med 1–2 bilder om gangen.';
  }
  if (combined.includes('permission-denied') || combined.includes('insufficient permissions')) {
    return 'Manglende tillatelse i Firestore. Last siden på nytt (Ctrl+Shift+R) eller sjekk AI-tilgang under Admin.';
  }
  if (combined.includes('unavailable') || combined.includes('network') || combined.includes('offline')) {
    return 'Ingen kontakt med Firebase akkurat nå. Sjekk internettforbindelsen og prøv igjen.';
  }
  return fallback;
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
    [1400, 0.78],
    [1200, 0.72],
    [1000, 0.65],
    [820, 0.58],
    [680, 0.52],
    [540, 0.45],
  ];

  for (const [dim, quality] of presets) {
    const dataUrl = await compressImage(file, dim, dim, quality);
    if (estimateBase64Bytes(dataUrl) <= remainingBytes) {
      return dataUrl;
    }
  }
  return null;
}
