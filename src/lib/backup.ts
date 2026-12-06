import type { Category, Cookbook, PantryItem, Recipe } from '../types';

export interface KokebokBackupPayload {
  version: string;
  exportedAt: string;
  categories: Category[];
  recipes: Recipe[];
  books: Cookbook[];
  pantryItems?: PantryItem[];
}

export interface CookbookExportPayload {
  type: 'kokebok_single_book';
  version: string;
  exportedAt: string;
  book: Omit<Cookbook, 'id'>;
  recipes: Omit<Recipe, 'id' | 'bookId'>[];
}

export function createFullBackup(data: {
  categories: Category[];
  recipes: Recipe[];
  books: Cookbook[];
  pantryItems: PantryItem[];
}): KokebokBackupPayload {
  return {
    version: '6.0.0',
    exportedAt: new Date().toISOString(),
    categories: data.categories,
    recipes: data.recipes,
    books: data.books,
    pantryItems: data.pantryItems,
  };
}

export function parseFullBackup(rawText: string): {
  categories: Category[];
  recipes: Partial<Recipe>[];
  books: Partial<Cookbook>[];
  pantryItems: Partial<PantryItem>[];
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ugyldig backup-fil');
  }

  const categories = Array.isArray(parsed.categories) ? (parsed.categories as Category[]) : [];
  const recipes = Array.isArray(parsed.recipes) ? (parsed.recipes as Partial<Recipe>[]) : [];
  const books = Array.isArray(parsed.books) ? (parsed.books as Partial<Cookbook>[]) : [];
  const pantryItems = Array.isArray(parsed.pantryItems)
    ? (parsed.pantryItems as Partial<PantryItem>[])
    : [];

  if (recipes.length === 0 && books.length === 0 && categories.length === 0 && pantryItems.length === 0) {
    throw new Error('Backup-filen inneholder ingen kjente kokebok-data');
  }

  return { categories, recipes, books, pantryItems };
}

export function createCookbookExport(book: Cookbook, recipes: Recipe[]): CookbookExportPayload {
  const { id: _bookId, createdAt: _c, updatedAt: _u, ...bookData } = book;
  return {
    type: 'kokebok_single_book',
    version: '6.0.0',
    exportedAt: new Date().toISOString(),
    book: bookData,
    recipes: recipes.map(({ id: _rid, bookId: _bid, createdAt: _rc, updatedAt: _ru, ...r }) => r),
  };
}

export function parseCookbookImport(rawText: string): {
  book: Partial<Cookbook>;
  recipes: Partial<Recipe>[];
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ugyldig kokebok-fil');
  }

  const book = (parsed.book || parsed.cookbook) as Partial<Cookbook> | undefined;
  const recipes = Array.isArray(parsed.recipes) ? (parsed.recipes as Partial<Recipe>[]) : [];

  if (!book || typeof book.name !== 'string' || !book.name.trim()) {
    throw new Error('Kokebok-filen mangler boknavn');
  }

  return { book, recipes };
}

export function escapeHtmlForPrint(text: string | null | undefined): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generatePrintableBookHtml(book: Cookbook, recipes: Recipe[]): string {
  const recipeSections = recipes
    .map(
      (r) => `
      <article class="recipe">
        <h2>${escapeHtmlForPrint(r.name)}</h2>
        ${r.source ? `<p class="source">Fra: ${escapeHtmlForPrint(r.source)}</p>` : ''}
        <div class="meta">
          ${r.servings ? `<span>${escapeHtmlForPrint(r.servings)} porsjoner</span>` : ''}
          ${r.prepTime ? `<span>${escapeHtmlForPrint(r.prepTime)} min</span>` : ''}
        </div>
        <div class="cols">
          <div class="ing">
            <h3>Ingredienser</h3>
            <pre>${escapeHtmlForPrint(r.ingredients)}</pre>
          </div>
          <div class="inst">
            <h3>Fremgangsmåte</h3>
            <pre>${escapeHtmlForPrint(r.instructions)}</pre>
          </div>
        </div>
        ${r.notes ? `<p class="notes"><strong>Notater:</strong> ${escapeHtmlForPrint(r.notes)}</p>` : ''}
      </article>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="no">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlForPrint(book.name)}</title>
  <style>
    body { font-family: Georgia, serif; color: #1A221E; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.6; }
    .cover { text-align: center; padding: 64px 20px; border-bottom: 2px solid #235347; margin-bottom: 48px; page-break-after: always; }
    .cover h1 { font-size: 2.6rem; color: #235347; margin-bottom: 8px; }
    .recipe { margin-bottom: 48px; padding-bottom: 32px; border-bottom: 1px solid #ddd; page-break-inside: avoid; }
    .recipe h2 { color: #235347; margin-bottom: 4px; }
    .source { font-style: italic; color: #57635C; margin-top: 0; }
    .meta { display: flex; gap: 16px; font-family: system-ui, sans-serif; font-size: 0.9rem; color: #57635C; margin-bottom: 16px; }
    .cols { display: grid; grid-template-columns: 1fr 1.6fr; gap: 28px; }
    pre { white-space: pre-wrap; font-family: system-ui, sans-serif; font-size: 0.95rem; margin: 0; }
    .notes { background: #FAF8F4; padding: 12px 16px; border-left: 3px solid #B45309; margin-top: 16px; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <header class="cover">
    <h1>${escapeHtmlForPrint(book.name)}</h1>
    ${book.owner ? `<p>${escapeHtmlForPrint(book.owner)}</p>` : ''}
    ${book.year ? `<p>${escapeHtmlForPrint(book.year)}</p>` : ''}
    ${book.description ? `<p>${escapeHtmlForPrint(book.description)}</p>` : ''}
    <p>${recipes.length} oppskrifter</p>
  </header>
  ${recipeSections}
</body>
</html>`;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
