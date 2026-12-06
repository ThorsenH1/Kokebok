import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, ListChecks, X } from 'lucide-react';
import { useTimer } from '../contexts/TimerContext';
import { extractIngredientLines, scaleIngredients } from '../lib/ingredients';
import type { Recipe } from '../types';

interface CookingModeModalProps {
  open: boolean;
  recipe: Recipe;
  scale: number;
  onClose: () => void;
}

export function CookingModeModal({ open, recipe, scale, onClose }: CookingModeModalProps) {
  const timer = useTimer();
  const [stepIdx, setStepIdx] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [checkedIng, setCheckedIng] = useState<Set<number>>(new Set());

  const steps = useMemo(() => {
    const raw = recipe.instructions.trim();
    if (!raw) return ['Ingen fremgangsmåte registrert ennå.'];
    const lines = raw
      .split(/\n+/)
      .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean);
    return lines.length > 0 ? lines : [raw];
  }, [recipe.instructions]);

  const ingredients = useMemo(
    () => extractIngredientLines(scaleIngredients(recipe.ingredients, scale)),
    [recipe.ingredients, scale]
  );

  // Keep screen awake while cooking if browser supports Wake Lock
  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock?.request('screen').then((lock) => {
      wakeLock = lock;
    }).catch(() => {});

    return () => {
      wakeLock?.release().catch(() => {});
    };
  }, [open]);

  if (!open) return null;

  const toggleIng = (idx: number) => {
    setCheckedIng((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="cook-mode-overlay" role="dialog" aria-modal="true" aria-label="Kokemodus">
      <header className="cook-mode-header">
        <div>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>
            {recipe.name}
          </strong>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            Steg {stepIdx + 1} av {steps.length} • Skjerm holdes våken
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowIngredients((v) => !v)}
          >
            <ListChecks size={16} />
            {showIngredients ? 'Skjul ingredienser' : 'Ingredienser'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={timer.openModal}>
            <Clock size={16} />
            {timer.secondsLeft > 0 ? <span className="tabular">{timer.formattedTime}</span> : 'Timer'}
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Avslutt kokemodus">
            <X size={20} />
          </button>
        </div>
      </header>

      <div className="cook-mode-body">
        {showIngredients ? (
          <div className="card card-pad">
            <h3 style={{ marginBottom: '0.75rem' }}>Ingredienser ({scale === 1 ? '1×' : `${scale}×`})</h3>
            <ul className="ingredient-list">
              {ingredients.map((line, i) => (
                <li
                  key={i}
                  className={checkedIng.has(i) ? 'checked' : ''}
                  onClick={() => toggleIng(i)}
                  style={{ cursor: 'pointer' }}
                >
                  <input type="checkbox" checked={checkedIng.has(i)} onChange={() => {}} />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <div style={{ color: 'var(--accent)', fontWeight: 700, fontSize: '0.92rem' }}>
              Steg {stepIdx + 1} av {steps.length}
            </div>
            <p className="cook-mode-step">{steps[stepIdx]}</p>
          </>
        )}
      </div>

      <footer className="cook-mode-footer">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={stepIdx === 0}
          onClick={() => {
            setShowIngredients(false);
            setStepIdx((i) => Math.max(0, i - 1));
          }}
        >
          <ChevronLeft size={18} /> Forrige
        </button>

        {stepIdx < steps.length - 1 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowIngredients(false);
              setStepIdx((i) => Math.min(steps.length - 1, i + 1));
            }}
          >
            Neste steg <ChevronRight size={18} />
          </button>
        ) : (
          <button type="button" className="btn btn-warm" onClick={onClose}>
            Ferdig laget
          </button>
        )}
      </footer>
    </div>
  );
}
