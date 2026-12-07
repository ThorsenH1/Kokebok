import { describe, expect, it } from 'vitest';
import {
  extractIngredientLines,
  matchRecipesWithPantry,
  normalizeShoppingList,
  parseServings,
  scaleIngredients,
} from '../src/lib/ingredients';
import type { PantryItem, Recipe } from '../src/types';

describe('ingredients scaling and parsing', () => {
  it('scales Norwegian decimal and fraction quantities cleanly', () => {
    const raw = '500 g kjøttdeig\n1/2 ts pepper\n1,5 dl melk\nSaus:\n2 ss smør';
    const doubled = scaleIngredients(raw, 2);
    expect(doubled).toContain('1000 g kjøttdeig');
    expect(doubled).toContain('1 ts pepper');
    expect(doubled).toContain('3 dl melk');
    expect(doubled).toContain('Saus:');
    expect(doubled).toContain('4 ss smør');
  });

  it('formats half-quantities nicely when halving', () => {
    const halved = scaleIngredients('1 dl fløte\n3 egg', 0.5);
    expect(halved).toContain('½ dl fløte');
    expect(halved).toContain('1½ egg');
  });

  it('scales ranges, mixed fractions, and rounds gram/ml cleanly without scaling temperatures', () => {
    const raw = '2-3 ss smør\n1 1/2 dl sukker\n400 g mel\nStekes på 200 °C i 25 min';
    const scaled = scaleIngredients(raw, 1.5);
    expect(scaled).toContain('3-4½ ss smør');
    expect(scaled).toContain('2¼ dl sukker');
    expect(scaled).toContain('600 g mel');
    expect(scaled).toContain('200 °C');
    expect(scaled).toContain('25 min');
  });

  it('scales down cleanly to 1 portion from 4 portions', () => {
    const scaled = scaleIngredients('500 g kjøttdeig\n2 dl melk\n1 ts salt', 0.25);
    expect(scaled).toContain('125 g kjøttdeig');
    expect(scaled).toContain('½ dl melk');
    expect(scaled).toContain('¼ ts salt');
  });

  it('parses servings from text or numbers', () => {
    expect(parseServings('4 porsjoner')).toBe(4);
    expect(parseServings('12 stk')).toBe(12);
    expect(parseServings('')).toBeNull();
  });

  it('extracts clean ingredient lines without bullets or headers', () => {
    const lines = extractIngredientLines('Deig:\n- 500 g mel\n• 2 dl vann\n');
    expect(lines).toEqual(['500 g mel', '2 dl vann']);
  });
});

describe('normalizeShoppingList', () => {
  it('removes empty or broken entries and deduplicates case-insensitively', () => {
    const list = normalizeShoppingList([
      { text: 'Melk', checked: false },
      { name: 'melk', checked: true },
      { checked: false },
      '  Brød  ',
      null,
      { item: 'Ost', checked: true },
    ]);

    expect(list).toEqual([
      { text: 'Melk', checked: false },
      { text: 'Brød', checked: false },
      { text: 'Ost', checked: true },
    ]);
    // Ensure zero undefined keys so Firestore setDoc never throws
    for (const item of list) {
      expect(Object.values(item)).not.toContain(undefined);
    }
  });
});

describe('matchRecipesWithPantry', () => {
  it('ranks recipes by how many ingredients match the pantry', () => {
    const recipes: Recipe[] = [
      {
        id: '1',
        name: 'Pannekaker',
        category: 'hovedrett',
        bookId: null,
        source: '',
        ingredients: '3 dl hvetemel\n4 dl melk\n3 egg',
        instructions: 'Stek pannekaker.',
        servings: '4',
        prepTime: '20',
        notes: '',
        tags: [],
        images: [],
      },
      {
        id: '2',
        name: 'Laks i ovn',
        category: 'fisk',
        bookId: null,
        source: '',
        ingredients: '600 g laks\n2 dl fløte\n1 brokkoli',
        instructions: 'Stek laks.',
        servings: '4',
        prepTime: '30',
        notes: '',
        tags: [],
        images: [],
      },
    ];

    const pantry: PantryItem[] = [
      { id: 'p1', name: 'Hvetemel', quantity: 1, unit: 'kg', category: 'torrvarer' },
      { id: 'p2', name: 'Melk', quantity: 1, unit: 'liter', category: 'meieri' },
      { id: 'p3', name: 'Egg', quantity: 6, unit: 'stk', category: 'meieri' },
    ];

    const matches = matchRecipesWithPantry(recipes, pantry);
    expect(matches).toHaveLength(1);
    expect(matches[0].recipe.name).toBe('Pannekaker');
    expect(matches[0].matchPercent).toBe(100);
    expect(matches[0].missingLines).toEqual([]);
  });
});
