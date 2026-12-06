export declare const VALID_CATEGORIES: Set<string>;
export declare const VALID_PANTRY_CATEGORIES: Set<string>;

export declare function normalizeParsedRecipe(raw: unknown): {
  name: string;
  category: string;
  source: string;
  ingredients: string;
  instructions: string;
  servings: string;
  prepTime: string;
  notes: string;
  tags: string[];
};

export declare function normalizeFridgeScanResult(raw: unknown): {
  summary: string;
  detectedItems: Array<{
    name: string;
    quantity: number;
    unit: string;
    category: string;
  }>;
  alreadyHaveItems: string[];
  missingShoppingItems: string[];
};

export declare function mergeShoppingItems(
  existingList: unknown,
  newLines: string[]
): {
  items: Array<{ text: string; checked: boolean; addedAt?: number }>;
  addedCount: number;
};

export declare function decodeImageDataUrl(dataUrl: unknown): {
  ext: string;
  buffer: Buffer;
};
