import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

interface TimerContextValue {
  secondsLeft: number;
  running: boolean;
  label: string;
  isOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  setMinutes: (minutes: number, customLabel?: string) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  formattedTime: string;
}

const STORAGE_KEY = 'kokebok_timer_v6';
const TimerContext = createContext<TimerContextValue | null>(null);

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.25, 0.5].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.2);
    });
  } catch {
    // Audio playback blocked by browser policy
  }
}

export function formatTimerDisplay(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState('Klar');
  const [isOpen, setIsOpen] = useState(false);
  const endAtRef = useRef<number | null>(null);

  // Restore saved timer on boot
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { secondsLeft: number; running: boolean; endAt: number | null; label: string };
      if (saved.running && saved.endAt) {
        const remaining = Math.max(0, Math.ceil((saved.endAt - Date.now()) / 1000));
        if (remaining > 0) {
          endAtRef.current = saved.endAt;
          setSecondsLeft(remaining);
          setLabel(saved.label || 'Koketimer');
          setRunning(true);
        }
      } else if (saved.secondsLeft > 0) {
        setSecondsLeft(saved.secondsLeft);
        setLabel(saved.label || 'Pauset');
      }
    } catch {
      // Ignore corrupt localStorage
    }
  }, []);

  // Persist timer changes
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          secondsLeft,
          running,
          endAt: running ? endAtRef.current : null,
          label,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [secondsLeft, running, label]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (!endAtRef.current) return;
      const remaining = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        setRunning(false);
        endAtRef.current = null;
        setLabel('Ferdig!');
        playBeep();
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Koketimer ferdig!', { body: label || 'Tiden er ute.' });
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [running, label]);

  const setMinutes = (minutes: number, customLabel?: string) => {
    const secs = Math.max(1, Math.round(minutes * 60));
    setRunning(false);
    endAtRef.current = null;
    setSecondsLeft(secs);
    setLabel(customLabel || `${minutes} min`);
  };

  const start = () => {
    if (secondsLeft <= 0) return;
    endAtRef.current = Date.now() + secondsLeft * 1000;
    setRunning(true);
  };

  const pause = () => {
    if (endAtRef.current) {
      setSecondsLeft(Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000)));
    }
    endAtRef.current = null;
    setRunning(false);
  };

  const reset = () => {
    endAtRef.current = null;
    setRunning(false);
    setSecondsLeft(0);
    setLabel('Klar');
  };

  return (
    <TimerContext.Provider
      value={{
        secondsLeft,
        running,
        label,
        isOpen,
        openModal: () => setIsOpen(true),
        closeModal: () => setIsOpen(false),
        setMinutes,
        start,
        pause,
        reset,
        formattedTime: formatTimerDisplay(secondsLeft),
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer(): TimerContextValue {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimer må brukes inne i TimerProvider');
  return ctx;
}
