import { describe, expect, it } from 'vitest';
import { decodeImageDataUrl, normalizeParsedRecipe } from '../agent/recipe-schema.mjs';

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

  it('decodes base64 JPEG data URLs and rejects invalid formats', () => {
    const sample = 'data:image/jpeg;base64,' + Buffer.from('hello').toString('base64');
    const decoded = decodeImageDataUrl(sample);
    expect(decoded.ext).toBe('jpg');
    expect(decoded.buffer.toString()).toBe('hello');
    expect(() => decodeImageDataUrl('https://evil.example/img.jpg')).toThrow();
  });
});
