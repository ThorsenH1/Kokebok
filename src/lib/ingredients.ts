import type { PantryItem, Recipe, ShoppingItem } from '../types';

export function ingredientsToString(ingredients: unknown): string {
  if (!ingredients) return '';
  if (Array.isArray(ingredients)) return ingredients.map(String).join('\n');
  if (typeof ingredients === 'object') return Object.values(ingredients as Record<string, unknown>).map(String).join('\n');
  return String(ingredients);
}

export function parseServings(servingsStr: string | number | null | undefined): number | null {
  if (servingsStr === null || servingsStr === undefined) return null;
  const match = String(servingsStr).match(/(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

export function parseQuantity(str: string): number {
  const cleaned = str.trim();
  if (!cleaned) return NaN;

  // Handle unicode fractions
  const unicodeMap: Record<string, number> = {
    '½': 0.5,
    '¼': 0.25,
    '¾': 0.75,
    '⅓': 1 / 3,
    '⅔': 2 / 3,
  };
  if (unicodeMap[cleaned] !== undefined) return unicodeMap[cleaned];

  const mixedUnicode = cleaned.match(/^(\d+)\s*([½¼¾⅓⅔])$/);
  if (mixedUnicode) {
    return parseInt(mixedUnicode[1], 10) + (unicodeMap[mixedUnicode[2]] ?? 0);
  }

  if (cleaned.includes('/')) {
    const [a, b] = cleaned.split('/').map((part) => parseFloat(part.trim().replace(',', '.')));
    if (!Number.isNaN(a) && !Number.isNaN(b) && b !== 0) {
      return a / b;
    }
  }

  return parseFloat(cleaned.replace(',', '.'));
}

export function formatScaledQuantity(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 100) / 100;

  if (frac === 0) return String(whole);
  if (Math.abs(frac - 0.5) < 0.03) return whole > 0 ? `${whole}½` : '½';
  if (Math.abs(frac - 0.25) < 0.03) return whole > 0 ? `${whole}¼` : '¼';
  if (Math.abs(frac - 0.75) < 0.03) return whole > 0 ? `${whole}¾` : '¾';

  return rounded.toFixed(1).replace(/\.0$/, '').replace('.', ',');
}

const SCALE_REGEX =
  /(^|[\s(])(\d+\s*[½¼¾⅓⅔]|[½¼¾⅓⅔]|\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(dl|l|ml|g|kg|ss|ts|stk|kopp|kopper|gram|kilo|liter|desiliter|spiseskje|teskje|fedd|pk|boks|bokser)?(?=\s|$|[.,;)])/gi;

export function scaleIngredients(ingredients: string, scale: number): string {
  const raw = ingredientsToString(ingredients);
  if (!raw || scale === 1) return raw;

  return raw
    .split('\n')
    .map((line) => {
      // Skip section headers like "Saus:" or "## Fyll"
      const trimmed = line.trim();
      if (!trimmed || trimmed.endsWith(':') || trimmed.startsWith('#')) return line;

      return line.replace(SCALE_REGEX, (match, prefix: string, num: string, unit?: string) => {
        const value = parseQuantity(num);
        if (Number.isNaN(value)) return match;
        const formatted = formatScaledQuantity(value * scale);
        return unit ? `${prefix}${formatted} ${unit}` : `${prefix}${formatted}`;
      });
    })
    .join('\n');
}

export function getShoppingItemText(item: unknown): string {
  if (item === null || item === undefined) return '';
  if (typeof item === 'string' || typeof item === 'number') return String(item).trim();
  if (typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    for (const key of ['text', 'name', 'item', 'title', 'ingredient', 'product', 'value']) {
      const val = obj[key];
      if (val !== null && val !== undefined) {
        const s = String(val).trim();
        if (s) return s;
      }
    }
  }
  return '';
}

export function normalizeShoppingList(list: unknown): ShoppingItem[] {
  if (!Array.isArray(list)) return [];
  const normalized: ShoppingItem[] = [];
  const seen = new Set<string>();

  for (const raw of list) {
    const text = getShoppingItemText(raw);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      normalized.push({
        text,
        checked: Boolean(obj.checked),
        addedAt: typeof obj.addedAt === 'number' ? obj.addedAt : undefined,
        category: typeof obj.category === 'string' ? obj.category : undefined,
      });
    } else {
      normalized.push({ text, checked: false });
    }
  }
  return normalized;
}

export function extractIngredientLines(ingredients: string): string[] {
  return ingredientsToString(ingredients)
    .split('\n')
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter((line) => line.length > 0 && !line.endsWith(':') && !line.startsWith('#'));
}

const IGNORED_MATCH_WORDS = new Set([
  'vann', 'salt', 'pepper', 'olje', 'smør', 'sukker',
  'dl', 'ml', 'cl', 'kg', 'ss', 'ts', 'stk', 'ca', 'litt', 'frisk', 'fersk',
  'finhakket', 'hakket', 'revet', 'skivet', 'til', 'med', 'eller', 'av', 'og', 'i',
]);

function extractIngredientKeywords(line: string): string[] {
  return line
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !IGNORED_MATCH_WORDS.has(w));
}

export interface RecipePantryMatch {
  recipe: Recipe;
  matchedCount: number;
  totalIngredients: number;
  matchPercent: number;
  matchedNames: string[];
  missingLines: string[];
}

export function matchRecipesWithPantry(
  recipes: Recipe[],
  pantryItems: PantryItem[]
): RecipePantryMatch[] {
  if (pantryItems.length === 0) return [];

  const pantryTokens = pantryItems
    .map((item) => ({
      name: item.name,
      lower: item.name.toLowerCase().trim(),
      words: extractIngredientKeywords(item.name),
    }))
    .filter((p) => p.lower.length >= 2);

  const matches: RecipePantryMatch[] = [];

  for (const recipe of recipes) {
    const lines = extractIngredientLines(recipe.ingredients);
    if (lines.length === 0) continue;

    const matchedNames: string[] = [];
    const missingLines: string[] = [];

    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      const lineWords = extractIngredientKeywords(line);

      const found = pantryTokens.find(
        (p) =>
          lowerLine.includes(p.lower) ||
          p.words.some((pw) => lineWords.some((lw) => lw.includes(pw) || pw.includes(lw)))
      );

      if (found) {
        matchedNames.push(found.name);
      } else {
        missingLines.push(line);
      }
    }

    if (matchedNames.length > 0) {
      const matchPercent = Math.round((matchedNames.length / lines.length) * 100);
      matches.push({
        recipe,
        matchedCount: matchedNames.length,
        totalIngredients: lines.length,
        matchPercent,
        matchedNames: Array.from(new Set(matchedNames)),
        missingLines,
      });
    }
  }

  return matches.sort((a, b) => b.matchPercent - a.matchPercent || b.matchedCount - a.matchedCount);
}
