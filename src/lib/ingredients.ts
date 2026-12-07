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
    '⅛': 0.125,
  };
  if (unicodeMap[cleaned] !== undefined) return unicodeMap[cleaned];

  const mixedUnicode = cleaned.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/);
  if (mixedUnicode) {
    return parseInt(mixedUnicode[1], 10) + (unicodeMap[mixedUnicode[2]] ?? 0);
  }

  // Handle mixed slash fractions like "1 1/2"
  const mixedSlash = cleaned.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixedSlash) {
    const whole = parseInt(mixedSlash[1], 10);
    const num = parseInt(mixedSlash[2], 10);
    const den = parseInt(mixedSlash[3], 10);
    if (den !== 0) return whole + num / den;
  }

  if (cleaned.includes('/')) {
    const [a, b] = cleaned.split('/').map((part) => parseFloat(part.trim().replace(',', '.')));
    if (!Number.isNaN(a) && !Number.isNaN(b) && b !== 0) {
      return a / b;
    }
  }

  return parseFloat(cleaned.replace(',', '.'));
}

export function formatScaledQuantity(value: number, unit?: string): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const unitLower = (unit || '').toLowerCase();

  // For larger weights/volumes in grams or ml, round cleanly to whole numbers
  if ((unitLower === 'g' || unitLower === 'gram' || unitLower === 'ml') && value >= 25) {
    return String(Math.round(value));
  }

  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 100) / 100;

  if (frac < 0.03) return String(whole || (rounded < 0.125 ? '⅛' : whole));
  if (frac > 0.97) return String(whole + 1);
  if (Math.abs(frac - 0.5) < 0.04) return whole > 0 ? `${whole}½` : '½';
  if (Math.abs(frac - 0.25) < 0.04) return whole > 0 ? `${whole}¼` : '¼';
  if (Math.abs(frac - 0.75) < 0.04) return whole > 0 ? `${whole}¾` : '¾';
  if (Math.abs(frac - 0.33) < 0.03) return whole > 0 ? `${whole}⅓` : '⅓';
  if (Math.abs(frac - 0.67) < 0.03) return whole > 0 ? `${whole}⅔` : '⅔';
  if (whole === 0 && Math.abs(frac - 0.125) < 0.03) return '⅛';

  return rounded.toFixed(1).replace(/\.0$/, '').replace('.', ',');
}

const QTY_TOKEN =
  '(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+\\s+\\d+\\s*\\/\\s*\\d+|[½¼¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?)';

const UNIT_TOKEN =
  'dl|l|ml|cl|g|kg|ss|ts|stk|kopp|kopper|gram|kilo|liter|desiliter|spiseskje|spiseskjeer|teskje|teskjeer|fedd|pk|pakke|pakker|boks|bokser|pose|poser|skive|skiver|bunt|klype|klyper|neve|never';

const RANGE_AND_QTY_REGEX = new RegExp(
  `(^|[\\s(])(${QTY_TOKEN})(?:\\s*([-–])\\s*(${QTY_TOKEN}))?\\s*(${UNIT_TOKEN})?(?=\\s|$|[.,;)])`,
  'gi'
);

const NON_INGREDIENT_UNIT_AHEAD = /^\s*(?:°\s*c|grader|min(?:utter)?|timer?|sek(?:under)?|cm|mm)\b/i;

export function scaleIngredients(ingredients: string, scale: number): string {
  const raw = ingredientsToString(ingredients);
  if (!raw || Math.abs(scale - 1) < 0.001) return raw;

  return raw
    .split('\n')
    .map((line) => {
      // Skip section headers like "Saus:" or "## Fyll"
      const trimmed = line.trim();
      if (!trimmed || trimmed.endsWith(':') || trimmed.startsWith('#')) return line;

      return line.replace(
        RANGE_AND_QTY_REGEX,
        (match, prefix: string, num1: string, dash: string | undefined, num2: string | undefined, unit: string | undefined, offset: number, fullStr: string) => {
          // Avoid scaling oven temps ("200 °C") or times ("25 min")
          const afterMatch = fullStr.slice(offset + match.length);
          if (!unit && NON_INGREDIENT_UNIT_AHEAD.test(afterMatch)) {
            return match;
          }

          const val1 = parseQuantity(num1);
          if (Number.isNaN(val1)) return match;
          const fmt1 = formatScaledQuantity(val1 * scale, unit);

          if (dash && num2) {
            const val2 = parseQuantity(num2);
            if (!Number.isNaN(val2)) {
              const fmt2 = formatScaledQuantity(val2 * scale, unit);
              return unit ? `${prefix}${fmt1}${dash}${fmt2} ${unit}` : `${prefix}${fmt1}${dash}${fmt2}`;
            }
          }

          return unit ? `${prefix}${fmt1} ${unit}` : `${prefix}${fmt1}`;
        }
      );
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
      const entry: ShoppingItem = {
        text,
        checked: Boolean(obj.checked),
      };
      if (typeof obj.addedAt === 'number' && Number.isFinite(obj.addedAt)) {
        entry.addedAt = obj.addedAt;
      }
      if (typeof obj.category === 'string' && obj.category.trim()) {
        entry.category = obj.category.trim();
      }
      normalized.push(entry);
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

export interface IngredientPantryCheckItem {
  line: string;
  have: boolean;
  pantryMatch?: PantryItem;
}

export interface IngredientPantrySummary {
  items: IngredientPantryCheckItem[];
  haveCount: number;
  missingLines: string[];
}

const BASIC_PANTRY_STAPLES = new Set(['vann', 'kaldt vann', 'varmt vann', 'kokende vann']);

export function checkIngredientsAgainstPantry(
  lines: string[],
  pantryItems: PantryItem[]
): IngredientPantrySummary {
  const pantryTokens = pantryItems
    .map((item) => ({
      item,
      lower: item.name.toLowerCase().trim(),
      words: extractIngredientKeywords(item.name),
    }))
    .filter((p) => p.lower.length >= 2);

  const items: IngredientPantryCheckItem[] = [];
  const missingLines: string[] = [];
  let haveCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const lowerLine = trimmed.toLowerCase();

    if (BASIC_PANTRY_STAPLES.has(lowerLine.replace(/^[\d.,½¼¾\s]+(dl|l|ml|ss|ts)?\s*/i, '').trim())) {
      items.push({ line: trimmed, have: true });
      haveCount++;
      continue;
    }

    const lineWords = extractIngredientKeywords(trimmed);
    const matched = pantryTokens.find(
      (p) =>
        lowerLine.includes(p.lower) ||
        p.words.some((pw) => lineWords.some((lw) => lw.includes(pw) || pw.includes(lw)))
    );

    if (matched) {
      items.push({ line: trimmed, have: true, pantryMatch: matched.item });
      haveCount++;
    } else {
      items.push({ line: trimmed, have: false });
      missingLines.push(trimmed);
    }
  }

  return { items, haveCount, missingLines };
}

export function findMatchingRecipeByName(name: string, recipes: Recipe[]): Recipe | undefined {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'o')
      .replace(/å/g, 'a')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const target = norm(name);
  if (!target) return undefined;

  const exact = recipes.find((r) => norm(r.name) === target);
  if (exact) return exact;

  const sub = recipes.find((r) => {
    const rn = norm(r.name);
    return rn.length >= 4 && (rn.includes(target) || target.includes(rn));
  });
  if (sub) return sub;

  const targetWords = target.split(/\s+/).filter((w) => w.length >= 3);
  if (targetWords.length === 0) return undefined;

  let best: Recipe | undefined;
  let bestScore = 0;
  for (const r of recipes) {
    const rWords = norm(r.name).split(/\s+/).filter((w) => w.length >= 3);
    if (rWords.length === 0) continue;
    const overlap = targetWords.filter((w) => rWords.includes(w)).length;
    const ratio = overlap / Math.max(targetWords.length, rWords.length);
    if ((overlap >= 2 || (overlap === 1 && targetWords.length === 1 && ratio >= 0.5)) && ratio > bestScore) {
      bestScore = ratio;
      best = r;
    }
  }
  return best;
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
