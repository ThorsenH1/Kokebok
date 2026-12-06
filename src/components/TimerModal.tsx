import { useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Modal } from './Modal';
import { useTimer } from '../contexts/TimerContext';

const PRESETS = [1, 3, 5, 10, 15, 20, 30, 45, 60];

export function TimerModal() {
  const timer = useTimer();
  const [customMinutes, setCustomMinutes] = useState('');

  const handleSetCustom = () => {
    const val = parseFloat(customMinutes);
    if (!Number.isNaN(val) && val > 0 && val <= 999) {
      timer.setMinutes(val);
      setCustomMinutes('');
    }
  };

  return (
    <Modal open={timer.isOpen} title="Koketimer" onClose={timer.closeModal}>
      <div className="stack" style={{ alignItems: 'center' }}>
        <div
          className="tabular"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '3.4rem',
            fontWeight: 600,
            color: timer.running ? 'var(--accent)' : 'var(--ink)',
            lineHeight: 1.1,
            marginTop: '0.25rem',
          }}
        >
          {timer.formattedTime}
        </div>
        <div style={{ color: 'var(--ink-muted)', fontSize: '0.9rem' }}>{timer.label}</div>

        <div className="row" style={{ justifyContent: 'center', marginTop: '0.5rem' }}>
          {!timer.running ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={timer.start}
              disabled={timer.secondsLeft <= 0}
            >
              <Play size={16} /> Start
            </button>
          ) : (
            <button type="button" className="btn btn-warm" onClick={timer.pause}>
              <Pause size={16} /> Pause
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={timer.reset}>
            <RotateCcw size={16} /> Nullstill
          </button>
        </div>

        <div style={{ width: '100%', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: '0.6rem' }}>
            Hurtigvalg
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
            {PRESETS.map((min) => (
              <button
                key={min}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => timer.setMinutes(min)}
              >
                {min === 60 ? '1 time' : `${min} min`}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ width: '100%' }}>
          <input
            type="number"
            className="input"
            placeholder="Egendefinerte minutter..."
            min="1"
            max="999"
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSetCustom()}
            style={{ flex: 1 }}
          />
          <button type="button" className="btn btn-secondary" onClick={handleSetCustom}>
            Sett
          </button>
        </div>
      </div>
    </Modal>
  );
}
