export declare function validateMatpratUrl(rawUrl: string): string;
export declare function slugToReadableTitle(url: string): string;
export declare function parseIsoDurationMinutes(iso: unknown): string;
export declare function searchMatpratCatalog(
  urls: string[],
  query: string,
  limit?: number
): Array<{ url: string; title: string; section: string }>;
export declare function parseMatpratRecipeHtml(
  html: string,
  url: string
): {
  name: string;
  category: string;
  source: string;
  ingredients: string;
  instructions: string;
  servings: string;
  prepTime: string;
  notes: string;
  tags: string[];
  images: string[];
};
