import { describe, expect, it } from 'vitest';
import {
  computePantryDeductions,
  decodeImageDataUrl,
  mergeShoppingItems,
  normalizeChatAgentResult,
  normalizeFridgeScanResult,
  normalizeParsedRecipe,
} from '../agent/recipe-schema.mjs';

describe('T3 Code AI recipe-schema normalizer', () => {
  it('normalizes valid parsed recipe and falls back invalid categories to annet', () => {
    const out = normalizeParsedRecipe({
      name: '  Bestemors Vafler ',
      category: 'ukjent_kat',
      source: 'Mormor',
      ingredients: ['4 dl mel', '3 dl melk'],
      instructions: ['1. Rør sammen.', '2. Stek gylne.'],
      servings: '10 plater',
      prepTime: '25 min',
      notes: 'La røra svelle',
      tags: ['Vafler', 'vafler', 'Bakst'],
    });

    expect(out.name).toBe('Bestemors Vafler');
    expect(out.category).toBe('annet');
    expect(out.ingredients).toBe('4 dl mel\n3 dl melk');
    expect(out.instructions).toBe('1. Rør sammen.\n2. Stek gylne.');
    expect(out.prepTime).toBe('25');
    expect(out.tags).toEqual(['vafler', 'bakst']);
  });

  it('throws when recipe name is missing', () => {
    expect(() => normalizeParsedRecipe({ name: '   ' })).toThrow();
  });

  it('normalizes fridge scan output and deduplicates detected & missing items', () => {
    const out = normalizeFridgeScanResult({
      summary: 'Fant 2 varer, mangler 2 til taco.',
      detectedItems: [
        { name: 'Melk', quantity: 1, unit: 'liter', category: 'meieri' },
        { name: 'melk', quantity: 2, unit: 'liter', category: 'meieri' },
        { name: 'Gulrot', quantity: 4, unit: 'stk', category: 'ukjent' },
      ],
      alreadyHaveItems: ['Melk', 'Melk'],
      missingShoppingItems: ['- 400 g kjøttdeig', '1 pk tacolefser', '400 g kjøttdeig'],
    });

    expect(out.detectedItems).toHaveLength(2);
    expect(out.detectedItems[1].category).toBe('annet');
    expect(out.alreadyHaveItems).toEqual(['Melk']);
    expect(out.missingShoppingItems).toEqual(['400 g kjøttdeig', '1 pk tacolefser']);
  });

  it('merges missing items into shopping list without duplicating existing entries', () => {
    const merged = mergeShoppingItems(
      [{ text: 'Melk', checked: false }, { text: '400 g kjøttdeig', checked: true }],
      ['400 g kjøttdeig', '1 pk tacolefser', 'Avokado']
    );

    expect(merged.addedCount).toBe(2);
    expect(merged.items.map((i) => i.text)).toEqual([
      'Melk',
      '400 g kjøttdeig',
      '1 pk tacolefser',
      'Avokado',
    ]);
  });

  it('decodes base64 JPEG data URLs and rejects invalid formats', () => {
    const sample = 'data:image/jpeg;base64,' + Buffer.from('hello').toString('base64');
    const decoded = decodeImageDataUrl(sample);
    expect(decoded.ext).toBe('jpg');
    expect(decoded.buffer.toString()).toBe('hello');
    expect(() => decodeImageDataUrl('https://evil.example/img.jpg')).toThrow();
  });

  it('normalizes chat agent result and computes pantry deductions cleanly', () => {
    const chat = normalizeChatAgentResult({
      reply: 'Her er en rask omelett!',
      recipesToSave: [
        {
          name: 'Omelett',
          category: 'hovedrett',
          source: 'Kjøkken-AI',
          ingredients: '3 egg\n1 dl melk',
          instructions: '1. Pisk og stek.',
          servings: '2',
          prepTime: '10',
          notes: '',
          tags: ['rask'],
          bookName: 'Hverdagsmat',
        },
      ],
      matpratToImport: [{ query: 'pinnekjøtt', bookName: 'Julemat' }],
      shoppingToAdd: ['- 1 pk ost'],
      pantryToAdd: [],
      pantryToDeduct: [
        { name: 'egg', amount: 3, removeAll: false },
        { name: 'fløte', amount: 1, removeAll: true },
      ],
      mealPlanUpdates: [{ dateKey: '2026-12-08', mealName: 'Omelett', ingredients: '3 egg' }],
      suggestedPrompts: ['Lag dessert'],
    });

    expect(chat.recipesToSave).toHaveLength(1);
    expect(chat.recipesToSave[0].bookName).toBe('Hverdagsmat');
    expect(chat.matpratToImport).toEqual([{ query: 'pinnekjøtt', bookName: 'Julemat' }]);
    expect(chat.shoppingToAdd).toEqual(['1 pk ost']);
    expect(chat.mealPlanUpdates).toHaveLength(1);

    const diff = computePantryDeductions(
      [
        { id: '1', name: 'Egg', quantity: 6 },
        { id: '2', name: 'Matfløte', quantity: 3 },
      ],
      chat.pantryToDeduct
    );
    expect(diff.toUpdate).toEqual([{ id: '1', name: 'Egg', quantity: 3 }]);
    expect(diff.toDelete).toEqual([{ id: '2', name: 'Matfløte' }]);
  });
});
