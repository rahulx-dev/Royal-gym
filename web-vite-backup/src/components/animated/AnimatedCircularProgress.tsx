import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { NumberTicker } from './NumberTicker';

interface AnimatedCircularProgressProps {
  value: number; // 0 to 100
  size?: number;
  strokeWidth?: number;
  className?: string;
  showText?: boolean;
}

export const AnimatedCircularProgress: React.FC<AnimatedCircularProgressProps> = ({
  value,
  size = 54,
  strokeWidth = 5,
  className = '',
  showText = true,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const clampedValue = Math.min(Math.max(value, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clampedValue / 100) * circumference;

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="rotate-[-90deg]">
        <defs>
          <linearGradient id="circleProgressGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#007AFF" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>

        {/* Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
          fill="none"
          className="opacity-70"
        />

        {/* Animated Progress Arc */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="url(#circleProgressGrad)"
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={
            shouldReduceMotion
              ? { duration: 0.1 }
              : { duration: 1.2, ease: [0.23, 1, 0.32, 1] }
          }
          strokeLinecap="round"
        />
      </svg>

      {/* Center Percentage Display */}
      {showText && (
        <div className="absolute inset-0 flex items-center justify-center text-center">
          <span className="text-[12px] font-bold text-slate-800 leading-none flex items-center">
            <NumberTicker value={clampedValue} duration={900} />
            <span className="text-[9px] text-slate-500 font-medium ml-0.5">%</span>
          </span>
        </div>
      )}
    </div>
  );
};
