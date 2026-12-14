import { Platform, ViewStyle } from 'react-native';

/**
 * Shared Liquid-Glass surface & button style tokens for Royal Gym (iOS Light Glassmorphism).
 * Includes native translucent layering + web backdropFilter specular highlights.
 */
export const GlassSurface: ViewStyle = {
  backgroundColor: Platform.select({
    ios: 'rgba(255, 255, 255, 0.78)',
    android: '#FFFFFF',
    default: 'rgba(255, 255, 255, 0.84)',
  }),
  borderWidth: 1,
  borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
  ...Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.06,
      shadowRadius: 20,
    },
    android: {
      elevation: 2,
    },
    web: {
      backdropFilter: 'blur(22px) saturate(180%)',
      boxShadow: '0 8px 26px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
    },
  }),
};

export const GlassPillButton: ViewStyle = {
  backgroundColor: Platform.select({
    ios: 'rgba(255, 255, 255, 0.74)',
    android: '#FFFFFF',
    default: 'rgba(255, 255, 255, 0.84)',
  }),
  borderWidth: 1,
  borderColor: Platform.OS === 'android' ? 'rgba(203, 213, 225, 0.75)' : 'rgba(255, 255, 255, 0.96)',
  ...Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 12,
    },
    android: {
      elevation: 1,
    },
    web: {
      backdropFilter: 'blur(16px) saturate(175%)',
      boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
      cursor: 'pointer',
    },
  }),
};

export const GlassPrimaryButton: ViewStyle = {
  backgroundColor: Platform.OS === 'android' ? '#0066FF' : 'rgba(0, 112, 255, 0.88)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.45)',
  ...Platform.select({
    ios: {
      shadowColor: '#0066FF',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.28,
      shadowRadius: 14,
    },
    android: {
      elevation: 3,
    },
    web: {
      backdropFilter: 'blur(16px) saturate(180%)',
      boxShadow: '0 8px 20px rgba(0, 102, 255, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
      cursor: 'pointer',
    },
  }),
};

export const GlassEmeraldButton: ViewStyle = {
  backgroundColor: Platform.OS === 'android' ? '#10B981' : 'rgba(16, 185, 129, 0.90)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.45)',
  ...Platform.select({
    ios: {
      shadowColor: '#10B981',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.26,
      shadowRadius: 14,
    },
    android: {
      elevation: 3,
    },
    web: {
      backdropFilter: 'blur(16px) saturate(180%)',
      boxShadow: '0 8px 20px rgba(16, 185, 129, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
      cursor: 'pointer',
    },
  }),
};

export const GlassGoldButton: ViewStyle = {
  backgroundColor: Platform.OS === 'android' ? '#C5A059' : 'rgba(197, 160, 89, 0.92)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.50)',
  ...Platform.select({
    ios: {
      shadowColor: '#B38A38',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.28,
      shadowRadius: 14,
    },
    android: {
      elevation: 3,
    },
    web: {
      backdropFilter: 'blur(16px) saturate(180%)',
      boxShadow: '0 8px 20px rgba(179, 138, 56, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
      cursor: 'pointer',
    },
  }),
};

export const GlassRoseButton: ViewStyle = {
  backgroundColor: Platform.OS === 'android' ? '#E11D48' : 'rgba(225, 29, 72, 0.90)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.45)',
  ...Platform.select({
    ios: {
      shadowColor: '#E11D48',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.26,
      shadowRadius: 14,
    },
    android: {
      elevation: 3,
    },
    web: {
      backdropFilter: 'blur(16px) saturate(180%)',
      boxShadow: '0 8px 20px rgba(225, 29, 72, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
      cursor: 'pointer',
    },
  }),
};
