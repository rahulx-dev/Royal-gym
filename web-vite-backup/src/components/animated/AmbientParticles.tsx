import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface Particle {
  id: number;
  x: string;
  y: string;
  size: number;
  color: string;
  duration: number;
  delay: number;
}

const PARTICLES: Particle[] = [
  { id: 1, x: '18%', y: '24%', size: 4, color: '#007AFF', duration: 6, delay: 0 },
  { id: 2, x: '78%', y: '32%', size: 5, color: '#10B981', duration: 7, delay: 1.2 },
  { id: 3, x: '45%', y: '72%', size: 3, color: '#C5A059', duration: 8, delay: 2.5 },
  { id: 4, x: '88%', y: '80%', size: 4, color: '#007AFF', duration: 6.5, delay: 0.8 },
];

export const AmbientParticles: React.FC<{ className?: string }> = ({ className = '' }) => {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) return null;

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`}>
      {PARTICLES.map((p) => (
        <motion.div
          key={p.id}
          className="absolute rounded-full blur-[0.5px]"
          style={{
            left: p.x,
            top: p.y,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
          }}
          animate={{
            y: [-4, 6, -4],
            x: [-2, 3, -2],
            opacity: [0.15, 0.45, 0.15],
            scale: [0.9, 1.2, 0.9],
          }}
          transition={{
            duration: p.duration,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: p.delay,
          }}
        />
      ))}
    </div>
  );
};
