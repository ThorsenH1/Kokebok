export declare const VALID_CATEGORIES: Set<string>;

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

export declare function decodeImageDataUrl(dataUrl: unknown): {
  ext: string;
  buffer: Buffer;
};
