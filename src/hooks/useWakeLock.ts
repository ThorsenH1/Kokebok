import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Keeps the device screen awake via the Screen Wake Lock API when `enabled` is true.
 * Automatically re-acquires the lock if the browser releases it when switching tabs.
 */
export function useWakeLock(enabled: boolean) {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  const releaseLock = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore release errors
      }
    }
    setActive(false);
  }, []);

  const requestLock = useCallback(async () => {
    if (!supported) return false;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setActive(false);
        }
      });
      return true;
    } catch {
      setActive(false);
      return false;
    }
  }, [supported]);

  useEffect(() => {
    if (!enabled) {
      void releaseLock();
      return;
    }

    let cancelled = false;
    void requestLock().then((ok) => {
      if (cancelled && ok) {
        void releaseLock();
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && enabled && !sentinelRef.current) {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseLock();
    };
  }, [enabled, requestLock, releaseLock]);

  return { supported, active };
}
