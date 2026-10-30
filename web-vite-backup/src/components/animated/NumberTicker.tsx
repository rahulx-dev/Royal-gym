import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { formatRupees } from '../../utils/format';

interface NumberTickerProps {
  value: number;
  isCurrency?: boolean;
  className?: string;
  duration?: number; // in milliseconds
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  isCurrency = false,
  className = '',
  duration = 800,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    // If value hasn't changed, skip animation and avoid unnecessary re-renders
    if (prevValueRef.current === value && displayValue === value) {
      return;
    }

    if (shouldReduceMotion) {
      setDisplayValue(value);
      prevValueRef.current = value;
      return;
    }

    const startValue = prevValueRef.current;
    const endValue = value;
    const startTime = performance.now();

    let animationFrameId: number;

    const updateCounter = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Custom ease-out expo curve
      const easeOut = 1 - Math.pow(2, -10 * progress);
      const current = Math.round(startValue + (endValue - startValue) * easeOut);

      setDisplayValue(current);

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(updateCounter);
      } else {
        setDisplayValue(endValue);
        prevValueRef.current = endValue;
      }
    };

    animationFrameId = requestAnimationFrame(updateCounter);

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [value, duration, shouldReduceMotion]);

  return (
    <span className={`inline-block tabular-nums ${className}`}>
      {isCurrency ? formatRupees(displayValue) : displayValue.toLocaleString('en-IN')}
    </span>
  );
};
