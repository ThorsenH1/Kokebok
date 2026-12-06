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

export const VALID_PANTRY_CATEGORIES = new Set([
  'meieri',
  'gronnsaker',
  'kjott_fisk',
  'torrvarer',
  'krydder',
  'fryser',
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
 * Validates and normalizes AI fridge scan output before updating pantry and shopping list.
 */
export function normalizeFridgeScanResult(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('AI-svaret mangler gyldig kjøleskapresultat');
  }

  const detectedSeen = new Set();
  const detectedItems = [];
  if (Array.isArray(raw.detectedItems)) {
    for (const item of raw.detectedItems) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.name ?? '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (detectedSeen.has(key)) continue;
      detectedSeen.add(key);

      const rawCat = String(item.category ?? 'annet').trim().toLowerCase();
      detectedItems.push({
        name,
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
        unit: String(item.unit ?? 'stk').trim() || 'stk',
        category: VALID_PANTRY_CATEGORIES.has(rawCat) ? rawCat : 'annet',
      });
    }
  }

  const alreadyHaveItems = Array.isArray(raw.alreadyHaveItems)
    ? Array.from(new Set(raw.alreadyHaveItems.map((s) => String(s).trim()).filter(Boolean)))
    : [];

  const missingShoppingItems = Array.isArray(raw.missingShoppingItems)
    ? Array.from(
        new Set(
          raw.missingShoppingItems
            .map((s) => String(s).replace(/^[-•*+]\s*/, '').trim())
            .filter(Boolean)
        )
      )
    : [];

  const summary =
    String(raw.summary ?? '').trim() ||
    `Fant ${detectedItems.length} varer i kjøleskapet og ${missingShoppingItems.length} manglende varer.`;

  return {
    summary,
    detectedItems,
    alreadyHaveItems,
    missingShoppingItems,
  };
}

/**
 * Merges new missing shopping items into an existing Firestore shoppingList array without duplicates.
 */
export function mergeShoppingItems(existingList, newLines) {
  const result = [];
  const seen = new Set();

  if (Array.isArray(existingList)) {
    for (const raw of existingList) {
      const text =
        typeof raw === 'string'
          ? raw.trim()
          : String(raw?.text ?? raw?.name ?? '').trim();
      if (!text) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(
        typeof raw === 'object' && raw !== null
          ? { ...raw, text, checked: Boolean(raw.checked) }
          : { text, checked: false }
      );
    }
  }

  let addedCount = 0;
  for (const line of newLines || []) {
    const text = String(line ?? '').replace(/^[-•*+]\s*/, '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ text, checked: false, addedAt: Date.now() });
    addedCount++;
  }

  return { items: result, addedCount };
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
