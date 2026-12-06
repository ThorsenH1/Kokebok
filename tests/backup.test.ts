import { describe, expect, it } from 'vitest';
import {
  createCookbookExport,
  createFullBackup,
  generatePrintableBookHtml,
  parseCookbookImport,
  parseFullBackup,
} from '../src/lib/backup';
import type { Cookbook, Recipe } from '../src/types';

const sampleBook: Cookbook = {
  id: 'book-1',
  name: 'Bestemors <Bok>',
  description: 'Gamle oppskrifter',
  owner: 'Oldemor Kari',
  year: '1952',
  coverImage: null,
};

const sampleRecipe: Recipe = {
  id: 'rec-1',
  name: 'Kjøttkaker & Saus',
  category: 'tradisjon',
  bookId: 'book-1',
  source: 'Kari',
  ingredients: '500 g kjøttdeig',
  instructions: 'Stek godt.',
  servings: '4',
  prepTime: '45',
  notes: '<script>alert(1)</script>',
  tags: ['tradisjon'],
  images: [],
};

describe('backup and cookbook export/import', () => {
  it('round-trips full backup cleanly', () => {
    const payload = createFullBackup({
      categories: [{ id: 'tradisjon', name: 'Tradisjonsmat', icon: '📜' }],
      recipes: [sampleRecipe],
      books: [sampleBook],
      pantryItems: [],
    });

    const parsed = parseFullBackup(JSON.stringify(payload));
    expect(parsed.recipes).toHaveLength(1);
    expect(parsed.books).toHaveLength(1);
    expect(parsed.categories).toHaveLength(1);
  });

  it('round-trips single cookbook export/import', () => {
    const exported = createCookbookExport(sampleBook, [sampleRecipe]);
    const imported = parseCookbookImport(JSON.stringify(exported));
    expect(imported.book.name).toBe('Bestemors <Bok>');
    expect(imported.recipes).toHaveLength(1);
  });

  it('escapes HTML safely in printable book export', () => {
    const html = generatePrintableBookHtml(sampleBook, [sampleRecipe]);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Bestemors &lt;Bok&gt;');
  });
});
