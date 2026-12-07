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

export declare function normalizeChatAgentResult(raw: unknown): {
  reply: string;
  recipesToSave: Array<ReturnType<typeof normalizeParsedRecipe> & { bookName: string }>;
  matpratToImport: Array<{ query: string; bookName: string }>;
  shoppingToAdd: string[];
  pantryToAdd: Array<{ name: string; quantity: number; unit: string; category: string }>;
  pantryToDeduct: Array<{ name: string; amount: number; removeAll: boolean }>;
  mealPlanUpdates: Array<{ dateKey: string; mealName: string; ingredients: string }>;
  suggestedPrompts: string[];
};

export declare function computePantryDeductions(
  existingItems: Array<{ id: string; name: string; quantity: number }>,
  deductions: Array<{ name: string; amount: number; removeAll: boolean }>
): {
  toDelete: Array<{ id: string; name: string }>;
  toUpdate: Array<{ id: string; name: string; quantity: number }>;
};

export declare function decodeImageDataUrl(dataUrl: unknown): {
  ext: string;
  buffer: Buffer;
};
