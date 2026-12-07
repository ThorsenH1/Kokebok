import { useMemo, useState } from 'react';
import { Flame, Scale } from 'lucide-react';
import {
  celsiusToFahrenheit,
  convertKitchenMeasure,
  fahrenheitToCelsius,
  formatMeasureNumber,
  INGREDIENT_DENSITIES,
  MEASURE_UNITS,
  type MeasureUnit,
} from '../lib/measurements';
import { Modal } from './Modal';

interface UnitConverterModalProps {
  open: boolean;
  onClose: () => void;
  initialIngredientId?: string;
}

const QUICK_AMOUNTS = [0.5, 1, 2, 3, 100, 200, 500];

export function UnitConverterModal({
  open,
  onClose,
  initialIngredientId = 'hvetemel',
}: UnitConverterModalProps) {
  const [ingredientId, setIngredientId] = useState(initialIngredientId);
  const [amountText, setAmountText] = useState('2');
  const [unit, setUnit] = useState<MeasureUnit>('dl');
  const [filter, setFilter] = useState('');
  const [ovenF, setOvenF] = useState('350');
  const [ovenC, setOvenC] = useState('177');

  const selected = useMemo(
    () => INGREDIENT_DENSITIES.find((i) => i.id === ingredientId) || INGREDIENT_DENSITIES[0],
    [ingredientId]
  );

  const visibleIngredients = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return INGREDIENT_DENSITIES;
    return INGREDIENT_DENSITIES.filter((i) => i.name.toLowerCase().includes(q));
  }, [filter]);

  const numericAmount = parseFloat(amountText.replace(',', '.')) || 0;
  const converted = useMemo(
    () => convertKitchenMeasure(numericAmount, unit, selected.gramsPerDl),
    [numericAmount, unit, selected.gramsPerDl]
  );

  return (
    <Modal open={open} title="Måleomregner (dl ↔ gram)" onClose={onClose} large>
      <div className="stack">
        {/* Ingredient Picker */}
        <div className="field">
          <label htmlFor="conv-filter">Velg matvare (1 dl {selected.name.toLowerCase()} = {selected.gramsPerDl} g)</label>
          <input
            id="conv-filter"
            className="input"
            placeholder="Søk matvare (f.eks. hvetemel, sukker, smør, havregryn, ost)..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ marginBottom: '0.5rem' }}
          />
          <div className="chip-row" style={{ maxHeight: 112, overflowY: 'auto', paddingBottom: '0.2rem' }}>
            {visibleIngredients.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${item.id === selected.id ? 'active' : ''}`}
                onClick={() => setIngredientId(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
          {selected.note && <span className="field-hint">{selected.note}</span>}
        </div>

        {/* Amount + Unit Input */}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="conv-amount">Mengde</label>
            <input
              id="conv-amount"
              type="text"
              inputMode="decimal"
              className="input tabular"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder="2"
            />
          </div>

          <div className="field">
            <label htmlFor="conv-unit">Fra enhet</label>
            <select
              id="conv-unit"
              className="select"
              value={unit}
              onChange={(e) => setUnit(e.target.value as MeasureUnit)}
            >
              {MEASURE_UNITS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="chip-row">
          {QUICK_AMOUNTS.map((val) => (
            <button
              key={val}
              type="button"
              className="chip tabular"
              onClick={() => {
                setAmountText(String(val).replace('.', ','));
                if (val >= 50 && unit !== 'g' && unit !== 'ml') setUnit('g');
                if (val <= 5 && unit === 'g') setUnit('dl');
              }}
            >
              {val >= 50 ? `${val} g` : `${String(val).replace('.', ',')} dl`}
            </button>
          ))}
        </div>

        {/* Instant Result Cards */}
        <div className="converter-result-grid tabular">
          <div className="converter-result-box primary">
            <span>Gram (g)</span>
            <strong>{formatMeasureNumber(converted.grams, 0)} g</strong>
          </div>
          <div className="converter-result-box primary">
            <span>Desiliter (dl)</span>
            <strong>{formatMeasureNumber(converted.dl, 2)} dl</strong>
          </div>
          <div className="converter-result-box">
            <span>Spiseskjeer (ss)</span>
            <strong>{formatMeasureNumber(converted.ss, 1)} ss</strong>
          </div>
          <div className="converter-result-box">
            <span>Teskjeer (ts)</span>
            <strong>{formatMeasureNumber(converted.ts, 1)} ts</strong>
          </div>
          <div className="converter-result-box">
            <span>Milliliter (ml)</span>
            <strong>{formatMeasureNumber(converted.ml, 0)} ml</strong>
          </div>
          <div className="converter-result-box">
            <span>US Cup / oz</span>
            <strong>
              {formatMeasureNumber(converted.cups, 2)} cup · {formatMeasureNumber(converted.oz, 1)} oz
            </strong>
          </div>
        </div>

        {/* Oven Temperature Quick Converter */}
        <div
          className="card card-pad"
          style={{ background: 'var(--bg-subtle)', borderStyle: 'dashed', padding: '0.85rem 1rem' }}
        >
          <div className="row" style={{ gap: '0.45rem', marginBottom: '0.55rem', fontWeight: 700, fontSize: '0.9rem' }}>
            <Flame size={15} style={{ color: 'var(--warm)' }} />
            Ovnstemperatur (°F ↔ °C)
          </div>
          <div className="row" style={{ gap: '0.6rem' }}>
            <label className="row" style={{ gap: '0.35rem', flex: 1 }}>
              <input
                type="number"
                className="input tabular"
                style={{ width: 92 }}
                value={ovenF}
                onChange={(e) => {
                  setOvenF(e.target.value);
                  const n = parseFloat(e.target.value);
                  if (Number.isFinite(n)) setOvenC(String(fahrenheitToCelsius(n)));
                }}
              />
              <span style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>°F</span>
            </label>
            <Scale size={14} style={{ color: 'var(--ink-muted)' }} />
            <label className="row" style={{ gap: '0.35rem', flex: 1 }}>
              <input
                type="number"
                className="input tabular"
                style={{ width: 92 }}
                value={ovenC}
                onChange={(e) => {
                  setOvenC(e.target.value);
                  const n = parseFloat(e.target.value);
                  if (Number.isFinite(n)) setOvenF(String(celsiusToFahrenheit(n)));
                }}
              />
              <span style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>°C</span>
            </label>
          </div>
        </div>
      </div>
    </Modal>
  );
}
