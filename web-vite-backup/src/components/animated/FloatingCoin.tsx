import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface FloatingCoinProps {
  theme?: 'green' | 'pink' | 'gold';
  size?: number;
  className?: string;
  delay?: number;
}

export const FloatingCoin: React.FC<FloatingCoinProps> = ({
  theme = 'green',
  size = 36,
  className = '',
  delay = 0,
}) => {
  const shouldReduceMotion = useReducedMotion();

  const themes = {
    green: {
      outerBg: 'from-emerald-400 to-teal-600',
      innerBg: 'from-emerald-300 to-emerald-500',
      rim: 'border-emerald-200/60',
      text: 'text-white',
      glow: 'shadow-[0_4px_16px_rgba(16,185,129,0.35)]',
    },
    pink: {
      outerBg: 'from-rose-400 to-pink-600',
      innerBg: 'from-rose-300 to-rose-500',
      rim: 'border-rose-200/60',
      text: 'text-white',
      glow: 'shadow-[0_4px_16px_rgba(244,63,94,0.35)]',
    },
    gold: {
      outerBg: 'from-amber-400 via-yellow-500 to-amber-600',
      innerBg: 'from-yellow-200 to-amber-400',
      rim: 'border-amber-200/80',
      text: 'text-amber-950',
      glow: 'shadow-[0_4px_16px_rgba(245,158,11,0.35)]',
    },
  };

  const currentTheme = themes[theme];

  return (
    <motion.div
      animate={
        shouldReduceMotion
          ? undefined
          : {
              y: [-2, -6, -2],
              rotate: [0, 3, -2, 0],
            }
      }
      transition={{
        duration: 3.5,
        repeat: Infinity,
        ease: 'easeInOut',
        delay,
      }}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Outer Coin Edge with Bevel */}
      <div
        className={`w-full h-full rounded-full bg-gradient-to-br ${currentTheme.outerBg} p-[2px] ${currentTheme.glow} border ${currentTheme.rim}`}
      >
        {/* Inner Coin Face */}
        <div
          className={`w-full h-full rounded-full bg-gradient-to-tr ${currentTheme.innerBg} flex items-center justify-center relative overflow-hidden`}
        >
          {/* Top Coin Highlight Reflection */}
          <div className="absolute top-0 left-0 right-0 h-1/2 bg-white/25 rounded-t-full pointer-events-none" />

          {/* Currency Symbol ₹ */}
          <span
            className={`font-bold font-sans ${currentTheme.text} leading-none drop-shadow-xs`}
            style={{ fontSize: size * 0.48 }}
          >
            ₹
          </span>
        </div>
      </div>
    </motion.div>
  );
};
