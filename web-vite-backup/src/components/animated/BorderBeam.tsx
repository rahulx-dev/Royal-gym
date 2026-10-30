import React from 'react';
import { useReducedMotion } from 'motion/react';

interface BorderBeamProps {
  className?: string;
  duration?: number;
  colorFrom?: string;
  colorTo?: string;
}

export const BorderBeam: React.FC<BorderBeamProps> = ({
  className = '',
  duration = 6,
  colorFrom = '#007AFF',
  colorTo = '#10B981',
}) => {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) return null;

  return (
    <div className={`pointer-events-none absolute -inset-[1.5px] rounded-[inherit] overflow-hidden p-[1.5px] ${className}`}>
      <div
        className="absolute inset-[-100%] aspect-square bg-[conic-gradient(from_0deg,transparent_0_310deg,var(--beam-from)_340deg,var(--beam-to)_360deg)] animate-[spin_var(--beam-duration)_linear_infinite]"
        style={
          {
            '--beam-from': colorFrom,
            '--beam-to': colorTo,
            '--beam-duration': `${duration}s`,
          } as React.CSSProperties
        }
      />
      <div className="absolute inset-[1.5px] rounded-[inherit] bg-white" />
    </div>
  );
};
