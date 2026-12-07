export function extractDishKeywords(text: string): string[];
export function findRecipeMainImage(
  recipeName: string,
  imageQuery?: string
): Promise<{ imageUrl: string; source: string } | null>;
