import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface WaveBackgroundProps {
  color?: string;
  className?: string;
  duration?: number;
}

export const WaveBackground: React.FC<WaveBackgroundProps> = ({
  color = '#10B981',
  className = '',
  duration = 7,
}) => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div className={`absolute bottom-0 left-0 right-0 h-12 overflow-hidden pointer-events-none rounded-b-[inherit] ${className}`}>
      {/* Wave Layer 1 */}
      <motion.svg
        viewBox="0 0 500 60"
        preserveAspectRatio="none"
        className="absolute bottom-0 w-[200%] h-full opacity-35"
        animate={
          shouldReduceMotion
            ? undefined
            : {
                x: ['0%', '-50%'],
              }
        }
        transition={{
          repeat: Infinity,
          duration,
          ease: 'linear',
        }}
      >
        <path
          d="M0,25 C150,55 350,-5 500,25 C650,55 850,-5 1000,25 L1000,60 L0,60 Z"
          fill={color}
        />
      </motion.svg>

      {/* Wave Layer 2 (Opposite direction, subtler) */}
      <motion.svg
        viewBox="0 0 500 60"
        preserveAspectRatio="none"
        className="absolute bottom-0 w-[200%] h-8 opacity-25"
        animate={
          shouldReduceMotion
            ? undefined
            : {
                x: ['-50%', '0%'],
              }
        }
        transition={{
          repeat: Infinity,
          duration: duration * 1.3,
          ease: 'linear',
        }}
      >
        <path
          d="M0,15 C200,45 300,5 500,20 C700,45 800,5 1000,20 L1000,60 L0,60 Z"
          fill={color}
        />
      </motion.svg>
    </div>
  );
};
