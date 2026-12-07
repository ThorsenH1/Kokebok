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
    ...(typeof raw.imageQuery === 'string' && raw.imageQuery.trim()
      ? { imageQuery: raw.imageQuery.trim().slice(0, 80) }
      : {}),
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
 * Validates and normalizes AI Kitchen Chat output including structured actions.
 */
export function normalizeChatAgentResult(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('AI-chat returnerte ugyldig resultat');
  }

  const reply = String(raw.reply ?? '').trim();
  if (!reply) {
    throw new Error('AI-chat returnerte tomt svar');
  }

  const recipesToSave = [];
  if (Array.isArray(raw.recipesToSave)) {
    for (const r of raw.recipesToSave) {
      try {
        recipesToSave.push({
          ...normalizeParsedRecipe(r),
          bookName: String(r?.bookName ?? '').trim(),
        });
      } catch {
        // Ignore incomplete recipe drafts
      }
    }
  }

  const matpratToImport = [];
  if (Array.isArray(raw.matpratToImport)) {
    for (const item of raw.matpratToImport) {
      if (!item || typeof item !== 'object') continue;
      const query = String(item.query ?? '').trim();
      if (!query) continue;
      matpratToImport.push({
        query,
        bookName: String(item.bookName ?? '').trim(),
      });
    }
  }

  const shoppingToAdd = Array.isArray(raw.shoppingToAdd)
    ? Array.from(
        new Set(
          raw.shoppingToAdd
            .map((s) => String(s).replace(/^[-•*+]\s*/, '').trim())
            .filter(Boolean)
        )
      )
    : [];

  const pantryToAdd = [];
  if (Array.isArray(raw.pantryToAdd)) {
    for (const item of raw.pantryToAdd) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.name ?? '').trim();
      if (!name) continue;
      const rawCat = String(item.category ?? 'annet').trim().toLowerCase();
      pantryToAdd.push({
        name,
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
        unit: String(item.unit ?? 'stk').trim() || 'stk',
        category: VALID_PANTRY_CATEGORIES.has(rawCat) ? rawCat : 'annet',
      });
    }
  }

  const pantryToDeduct = [];
  if (Array.isArray(raw.pantryToDeduct)) {
    for (const d of raw.pantryToDeduct) {
      if (!d || typeof d !== 'object') continue;
      const name = String(d.name ?? '').trim();
      if (!name) continue;
      pantryToDeduct.push({
        name,
        amount: Number(d.amount) > 0 ? Number(d.amount) : 0,
        removeAll: Boolean(d.removeAll),
      });
    }
  }

  const mealPlanUpdates = [];
  if (Array.isArray(raw.mealPlanUpdates)) {
    for (const u of raw.mealPlanUpdates) {
      if (!u || typeof u !== 'object') continue;
      const dateKey = String(u.dateKey ?? '').trim();
      const mealName = String(u.mealName ?? '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !mealName) continue;
      mealPlanUpdates.push({
        dateKey,
        mealName,
        ingredients: String(u.ingredients ?? '').trim(),
      });
    }
  }

  const suggestedPrompts = Array.isArray(raw.suggestedPrompts)
    ? raw.suggestedPrompts.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
    : [];

  return {
    reply,
    recipesToSave,
    matpratToImport,
    shoppingToAdd,
    pantryToAdd,
    pantryToDeduct,
    mealPlanUpdates,
    suggestedPrompts,
  };
}

/**
 * Computes pantry updates/deletions when deducting used ingredients.
 * Returns { toDelete: id[], toUpdate: Array<{ id, quantity, name }> }.
 */
export function computePantryDeductions(existingItems, deductions) {
  const toDelete = [];
  const toUpdate = [];
  const handledIds = new Set();

  for (const ded of deductions || []) {
    const needle = String(ded.name ?? '').trim().toLowerCase();
    if (!needle) continue;

    // Exact match first, then substring match
    const match =
      existingItems.find((p) => !handledIds.has(p.id) && p.name.toLowerCase() === needle) ||
      existingItems.find(
        (p) =>
          !handledIds.has(p.id) &&
          (p.name.toLowerCase().includes(needle) || needle.includes(p.name.toLowerCase()))
      );

    if (!match) continue;
    handledIds.add(match.id);

    const currentQty = Number(match.quantity) > 0 ? Number(match.quantity) : 1;
    const deductAmount = Number(ded.amount) > 0 ? Number(ded.amount) : currentQty;
    const remaining = Math.round((currentQty - deductAmount) * 100) / 100;

    if (ded.removeAll || remaining <= 0) {
      toDelete.push({ id: match.id, name: match.name });
    } else {
      toUpdate.push({ id: match.id, name: match.name, quantity: remaining });
    }
  }

  return { toDelete, toUpdate };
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
