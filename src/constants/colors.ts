/**
 * Royal Gym Design System Tokens — iOS Light Theme
 * Unified color palette based on Apple Human Interface Guidelines and
 * Royal Gym boutique luxury aesthetics (White, Charcoal, Champagne Gold, Emerald).
 */

export const Colors = {
  // Brand & VIP Accents
  gold: {
    primary: '#C5A059',
    dark: '#B38A38',
    deep: '#926A18',
    light: '#FFFDF5',
    subtle: '#FFFBEB',
    border: '#E8D5A7',
    borderAlpha: 'rgba(197, 160, 89, 0.35)',
  },

  // Primary Neutral Surfaces
  surface: {
    background: '#F8F9FA',
    card: '#FFFFFF',
    elevated: '#FFFFFF',
    muted: '#F1F5F9',
    input: '#F8FAFC',
    inputBorder: '#E2E8F0',
    divider: '#E5E5EA',
    border: '#E5E7EB',
  },

  // Typography Hierarchy
  text: {
    primary: '#0F172A',
    secondary: '#475569',
    muted: '#64748B',
    tertiary: '#94A3B8',
    inverse: '#FFFFFF',
  },

  // Functional Status Colors
  status: {
    success: '#10B981',
    successDark: '#16A34A',
    successLight: '#DCFCE7',
    successSubtle: '#F0FDF4',

    danger: '#DC2626',
    dangerDark: '#B91C1C',
    dangerLight: '#FEE2E2',
    dangerSubtle: '#FEF2F2',

    warning: '#F59E0B',
    warningDark: '#D97706',
    warningLight: '#FEF3C7',
    warningSubtle: '#FFFBEB',

    info: '#0066FF',
    infoDark: '#0050D8',
    infoLight: '#E0EDFF',
    infoSubtle: '#EFF6FF',
  },

  // Overlays
  overlay: {
    backdrop: 'rgba(0, 0, 0, 0.45)',
    cardShadow: 'rgba(0, 0, 0, 0.05)',
  },
} as const;

export default Colors;
