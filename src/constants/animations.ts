/**
 * Centralized Lottie Animation Assets and Configuration
 * Boutique iOS Light Mode - Royal Gym
 */

export const ANIMATION_ASSETS = {
  confetti: require('../../assets/animations/confetti.json'),
  success: require('../../assets/animations/success.json'),
  delete: require('../../assets/animations/delete.json'),
  plane: require('../../assets/animations/plane.json'),
  toggle: require('../../assets/animations/toggle.json'),
} as const;

export type AnimationKey = keyof typeof ANIMATION_ASSETS;

export const ANIMATION_CONFIG = {
  confetti: {
    durationMs: 2000,
    loop: false,
    autoPlay: true,
  },
  success: {
    durationMs: 1500,
    size: 80,
    loop: false,
    autoPlay: true,
  },
  delete: {
    durationMs: 1200,
    size: 68,
    loop: false,
    autoPlay: true,
  },
  plane: {
    durationMs: 1000,
    size: 26,
    loop: true,
    autoPlay: true,
  },
  toggle: {
    durationMs: 800,
    size: 40,
    loop: false,
  },
} as const;
