export interface IngredientDensity {
  id: string;
  name: string;
  category: 'baking' | 'meieri' | 'korn' | 'sott' | 'annet';
  gramsPerDl: number;
  note?: string;
}

export type MeasureUnit = 'dl' | 'g' | 'kg' | 'ml' | 'l' | 'ss' | 'ts' | 'cup' | 'oz';

export const MEASURE_UNITS: ReadonlyArray<{ id: MeasureUnit; label: string; isWeight: boolean }> = [
  { id: 'dl', label: 'dl (desiliter)', isWeight: false },
  { id: 'g', label: 'g (gram)', isWeight: true },
  { id: 'ss', label: 'ss (spiseskje, 15 ml)', isWeight: false },
  { id: 'ts', label: 'ts (teskje, 5 ml)', isWeight: false },
  { id: 'ml', label: 'ml (milliliter)', isWeight: false },
  { id: 'l', label: 'l (liter)', isWeight: false },
  { id: 'kg', label: 'kg (kilogram)', isWeight: true },
  { id: 'cup', label: 'US cup (2,4 dl)', isWeight: false },
  { id: 'oz', label: 'oz (unse, 28,3 g)', isWeight: true },
];

/**
 * Standard Norwegian culinary densities (grams per 1 dl / 100 ml).
 */
export const INGREDIENT_DENSITIES: ReadonlyArray<IngredientDensity> = [
  { id: 'hvetemel', name: 'Hvetemel', category: 'baking', gramsPerDl: 60 },
  { id: 'sammalt-mel', name: 'Sammalt mel / rugmel', category: 'baking', gramsPerDl: 55 },
  { id: 'havregryn', name: 'Havregryn', category: 'korn', gramsPerDl: 35 },
  { id: 'sukker', name: 'Sukker (hvitt)', category: 'sott', gramsPerDl: 90 },
  { id: 'melis', name: 'Melis', category: 'sott', gramsPerDl: 60 },
  { id: 'brunt-sukker', name: 'Brunt sukker (pakket)', category: 'sott', gramsPerDl: 75 },
  { id: 'smor', name: 'Smør / margarin', category: 'meieri', gramsPerDl: 95, note: '1 ss ≈ 14–15 g' },
  { id: 'olje', name: 'Matolje / olivenolje', category: 'meieri', gramsPerDl: 90 },
  { id: 'melk-vann', name: 'Melk / vann / fløte', category: 'meieri', gramsPerDl: 100 },
  { id: 'romme-yoghurt', name: 'Rømme / yoghurt / crème fraîche', category: 'meieri', gramsPerDl: 100 },
  { id: 'revet-ost', name: 'Revet ost', category: 'meieri', gramsPerDl: 40 },
  { id: 'kakao', name: 'Kakaopulver', category: 'baking', gramsPerDl: 40 },
  { id: 'potetmel', name: 'Potetmel / Maizena', category: 'baking', gramsPerDl: 65 },
  { id: 'bakepulver', name: 'Bakepulver / natron', category: 'baking', gramsPerDl: 100, note: '1 ts ≈ 5 g' },
  { id: 'salt', name: 'Salt (fint)', category: 'annet', gramsPerDl: 120, note: '1 ts ≈ 6 g · 1 ss ≈ 18 g' },
  { id: 'honning-sirup', name: 'Honning / sirup', category: 'sott', gramsPerDl: 140 },
  { id: 'ris', name: 'Ris (ukokt)', category: 'korn', gramsPerDl: 85 },
  { id: 'pasta', name: 'Pasta / makaroni (ukokt)', category: 'korn', gramsPerDl: 50 },
  { id: 'mandler', name: 'Mandler / nøtter (hele)', category: 'baking', gramsPerDl: 65 },
  { id: 'mandelmel', name: 'Mandelmel (finmalt)', category: 'baking', gramsPerDl: 50 },
  { id: 'kokosmasse', name: 'Kokosmasse', category: 'baking', gramsPerDl: 35 },
  { id: 'rosiner', name: 'Rosiner / tørket frukt', category: 'sott', gramsPerDl: 65 },
  { id: 'brodrasp', name: 'Brødrasp / griljermel', category: 'baking', gramsPerDl: 50 },
  { id: 'kanel', name: 'Kanel / malt krydder', category: 'annet', gramsPerDl: 55, note: '1 ts ≈ 3 g' },
  { id: 'kaffe', name: 'Filterkaffe (malt)', category: 'annet', gramsPerDl: 38, note: '1 ss ≈ 6 g' },
];

export interface ConversionResult {
  grams: number;
  dl: number;
  ml: number;
  ss: number;
  ts: number;
  cups: number;
  oz: number;
}

/**
 * Converts any amount + unit for a given ingredient density into all standard kitchen units.
 */
export function convertKitchenMeasure(
  amount: number,
  unit: MeasureUnit,
  gramsPerDl: number
): ConversionResult {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const density = gramsPerDl > 0 ? gramsPerDl : 100;

  let ml = 0;
  switch (unit) {
    case 'dl':
      ml = safeAmount * 100;
      break;
    case 'ml':
      ml = safeAmount;
      break;
    case 'l':
      ml = safeAmount * 1000;
      break;
    case 'ss':
      ml = safeAmount * 15;
      break;
    case 'ts':
      ml = safeAmount * 5;
      break;
    case 'cup':
      ml = safeAmount * 236.588;
      break;
    case 'g':
      ml = (safeAmount / density) * 100;
      break;
    case 'kg':
      ml = ((safeAmount * 1000) / density) * 100;
      break;
    case 'oz':
      ml = ((safeAmount * 28.3495) / density) * 100;
      break;
  }

  const dl = ml / 100;
  const grams = dl * density;

  return {
    grams,
    dl,
    ml,
    ss: ml / 15,
    ts: ml / 5,
    cups: ml / 236.588,
    oz: grams / 28.3495,
  };
}

export function fahrenheitToCelsius(f: number): number {
  return Math.round(((f - 32) * 5) / 9);
}

export function celsiusToFahrenheit(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

export function formatMeasureNumber(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 100) return String(Math.round(value));
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(value * factor) / factor;
  return String(rounded).replace('.', ',');
}
