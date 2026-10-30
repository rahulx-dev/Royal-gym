/**
 * Tactile Haptic Feedback (Vibration API only, ZERO Audio Clicks)
 */

export function playTaptic(type: 'light' | 'medium' | 'success' = 'light') {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      if (type === 'light') navigator.vibrate(10);
      else if (type === 'medium') navigator.vibrate(18);
      else if (type === 'success') navigator.vibrate([15, 40, 20]);
    }
  } catch {}
}
