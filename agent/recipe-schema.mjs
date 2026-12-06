export const VALID_CATEGORIES = new Set([
  'forrett',
  'hovedrett',
  'dessert',
  'bakst',
  'supe',
  'salat',
  'fisk',
  'kjott',
  'vegetar',
  'drikke',
  'sylting',
  'jul',
  'tradisjon',
  'annet',
]);

/**
 * Validates and normalizes AI-extracted recipe data before writing to Firestore.
 */
export function normalizeParsedRecipe(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('AI-svaret mangler gyldig oppskriftsobjekt');
  }

  const name = String(raw.name ?? '').trim();
  if (!name) {
    throw new Error('AI-svaret mangler navn på oppskriften');
  }

  const rawCategory = String(raw.category ?? '').trim().toLowerCase();
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'annet';

  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients.map((l) => String(l).trim()).filter(Boolean).join('\n')
    : String(raw.ingredients ?? '').trim();

  const instructions = Array.isArray(raw.instructions)
    ? raw.instructions.map((l) => String(l).trim()).filter(Boolean).join('\n')
    : String(raw.instructions ?? '').trim();

  const tags = Array.isArray(raw.tags)
    ? Array.from(
        new Set(
          raw.tags
            .map((t) => String(t).trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 8)
        )
      )
    : [];

  return {
    name,
    category,
    source: String(raw.source ?? '').trim(),
    ingredients,
    instructions,
    servings: String(raw.servings ?? '').trim(),
    prepTime: String(raw.prepTime ?? '').trim().replace(/[^\d-]/g, ''),
    notes: String(raw.notes ?? '').trim(),
    tags,
  };
}

/**
 * Decodes a data:image/*;base64,... URL into { ext, buffer }.
 */
export function decodeImageDataUrl(dataUrl) {
  const match = String(dataUrl ?? '').match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,(.+)$/i);
  if (!match) {
    throw new Error('Ugyldig bildeformat (forventet base64 data-URL)');
  }
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    throw new Error('Tomt bilde mottatt');
  }
  return { ext, buffer };
}
