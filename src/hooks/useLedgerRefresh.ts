import { useState, useRef, useEffect, useCallback } from 'react';
import { playTaptic } from '../utils/haptics';

/**
 * Shared pull-to-refresh state hook for Home and Payments screens.
 * Triggers live recurring billing recalculation with tactile haptic feedback
 * and cleans up its feedback timer safely on unmount.
 */
export function useLedgerRefresh(refreshLedger: () => void) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleRefresh = useCallback(() => {
    playTaptic('medium');
    setIsRefreshing(true);
    refreshLedger();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setIsRefreshing(false);
      playTaptic('soft');
    }, 320);
  }, [refreshLedger]);

  return { isRefreshing, handleRefresh };
}
