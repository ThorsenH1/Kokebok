import { describe, expect, it } from 'vitest';
import {
  celsiusToFahrenheit,
  convertKitchenMeasure,
  fahrenheitToCelsius,
  INGREDIENT_DENSITIES,
} from '../src/lib/measurements';
import {
  checkIngredientsAgainstPantry,
  findMatchingRecipeByName,
} from '../src/lib/ingredients';
import type { PantryItem, Recipe } from '../src/types';

describe('Norwegian kitchen measurements converter', () => {
  it('converts dl to grams accurately per ingredient density', () => {
    const flour = INGREDIENT_DENSITIES.find((i) => i.id === 'hvetemel')!;
    const sugar = INGREDIENT_DENSITIES.find((i) => i.id === 'sukker')!;
    const oats = INGREDIENT_DENSITIES.find((i) => i.id === 'havregryn')!;

    expect(convertKitchenMeasure(2, 'dl', flour.gramsPerDl).grams).toBeCloseTo(120, 1);
    expect(convertKitchenMeasure(180, 'g', sugar.gramsPerDl).dl).toBeCloseTo(2, 1);
    expect(convertKitchenMeasure(3, 'dl', oats.gramsPerDl).grams).toBeCloseTo(105, 1);
    expect(convertKitchenMeasure(2, 'ss', 100).ml).toBeCloseTo(30, 1);
  });

  it('converts oven temperatures cleanly between Fahrenheit and Celsius', () => {
    expect(fahrenheitToCelsius(350)).toBe(177);
    expect(fahrenheitToCelsius(400)).toBe(204);
    expect(celsiusToFahrenheit(200)).toBe(392);
  });
});

describe('recipe pantry check & meal plan recipe linking', () => {
  it('identifies which recipe ingredients are already in the fridge vs missing', () => {
    const pantry: PantryItem[] = [
      { id: '1', name: 'Kyllingfilet', quantity: 500, unit: 'g', category: 'kjott_fisk' },
      { id: '2', name: 'Pasta', quantity: 1, unit: 'pk', category: 'torrvarer' },
    ];
    const check = checkIngredientsAgainstPantry(
      ['400 g kyllingfilet', '300 g pasta', '1 paprika', '2 dl matfløte', '2 dl vann'],
      pantry
    );
    expect(check.haveCount).toBe(3); // kyllingfilet, pasta, vann
    expect(check.missingLines).toEqual(['1 paprika', '2 dl matfløte']);
  });

  it('matches meal plan dish names to saved recipes even without recipeId', () => {
    const recipes: Recipe[] = [
      {
        id: 'r1',
        name: 'Kremet fajita kyllingpasta',
        category: 'hovedrett',
        bookId: null,
        source: '',
        ingredients: '',
        instructions: '',
        servings: '4',
        prepTime: '30',
        notes: '',
        tags: [],
        images: [],
      },
    ];
    expect(findMatchingRecipeByName('Fajita kyllingpasta', recipes)?.id).toBe('r1');
    expect(findMatchingRecipeByName('Fiskegrateng', recipes)).toBeUndefined();
  });
});
