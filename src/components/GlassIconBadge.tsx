import React from 'react';
import { View, Text, StyleSheet, ViewStyle, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Crown, Dumbbell } from 'lucide-react-native';
import { Fonts } from '../constants/typography';

export type GlassBadgeTone =
  | 'gold'
  | 'emerald'
  | 'purple'
  | 'jade'
  | 'amber'
  | 'crimson'
  | 'sapphire'
  | 'indigo'
  | 'slate'
  | 'coral';

export const TONE_ICON_COLOR: Record<GlassBadgeTone, string> = {
  gold: '#9A7024',
  emerald: '#059669',
  purple: '#7C3AED',
  jade: '#15803D',
  amber: '#B45309',
  crimson: '#E11D48',
  sapphire: '#0066FF',
  indigo: '#4F46E5',
  slate: '#1E293B',
  coral: '#EA580C',
};

const TONE_PALETTES: Record<
  GlassBadgeTone,
  {
    colors: readonly [string, string, string];
    borderColor: string;
    shadowColor: string;
  }
> = {
  gold: {
    colors: ['rgba(255, 250, 238, 0.96)', 'rgba(248, 232, 194, 0.88)', 'rgba(235, 206, 146, 0.78)'],
    borderColor: 'rgba(197, 160, 89, 0.34)',
    shadowColor: '#B38A38',
  },
  emerald: {
    colors: ['rgba(242, 253, 248, 0.96)', 'rgba(218, 249, 234, 0.88)', 'rgba(186, 240, 214, 0.78)'],
    borderColor: 'rgba(16, 185, 129, 0.28)',
    shadowColor: '#059669',
  },
  purple: {
    colors: ['rgba(248, 245, 255, 0.96)', 'rgba(235, 224, 255, 0.88)', 'rgba(218, 198, 254, 0.78)'],
    borderColor: 'rgba(139, 92, 246, 0.28)',
    shadowColor: '#7C3AED',
  },
  jade: {
    colors: ['rgba(242, 253, 245, 0.96)', 'rgba(216, 248, 224, 0.88)', 'rgba(184, 238, 198, 0.78)'],
    borderColor: 'rgba(22, 163, 74, 0.26)',
    shadowColor: '#15803D',
  },
  amber: {
    colors: ['rgba(255, 251, 238, 0.96)', 'rgba(254, 238, 198, 0.88)', 'rgba(252, 222, 156, 0.78)'],
    borderColor: 'rgba(217, 119, 6, 0.28)',
    shadowColor: '#B45309',
  },
  crimson: {
    colors: ['rgba(255, 244, 246, 0.96)', 'rgba(254, 224, 230, 0.88)', 'rgba(252, 200, 210, 0.78)'],
    borderColor: 'rgba(225, 29, 72, 0.26)',
    shadowColor: '#E11D48',
  },
  sapphire: {
    colors: ['rgba(242, 248, 255, 0.96)', 'rgba(218, 235, 255, 0.88)', 'rgba(188, 218, 255, 0.78)'],
    borderColor: 'rgba(0, 122, 255, 0.26)',
    shadowColor: '#0066FF',
  },
  indigo: {
    colors: ['rgba(243, 244, 255, 0.96)', 'rgba(224, 227, 255, 0.88)', 'rgba(202, 208, 254, 0.78)'],
    borderColor: 'rgba(79, 70, 229, 0.28)',
    shadowColor: '#4F46E5',
  },
  slate: {
    colors: ['rgba(248, 250, 252, 0.96)', 'rgba(232, 238, 246, 0.90)', 'rgba(214, 222, 234, 0.82)'],
    borderColor: 'rgba(100, 116, 139, 0.28)',
    shadowColor: '#334155',
  },
  coral: {
    colors: ['rgba(255, 247, 243, 0.96)', 'rgba(255, 232, 219, 0.88)', 'rgba(254, 212, 188, 0.78)'],
    borderColor: 'rgba(234, 88, 12, 0.28)',
    shadowColor: '#EA580C',
  },
};

interface GlassIconBadgeProps {
  tone: GlassBadgeTone;
  children: React.ReactNode;
  size?: number;
  style?: ViewStyle;
}

export const GlassIconBadge: React.FC<GlassIconBadgeProps> = ({
  tone,
  children,
  size = 42,
  style,
}) => {
  const palette = TONE_PALETTES[tone];
  const radius = Math.round(size * 0.34);

  return (
    <View
      style={[
        styles.badgeOuter,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderColor: palette.borderColor,
          shadowColor: palette.shadowColor,
        },
        style,
      ]}
    >
      <LinearGradient
        colors={palette.colors}
        start={{ x: 0.08, y: 0.04 }}
        end={{ x: 0.92, y: 0.96 }}
        style={[styles.badgeGradient, { borderRadius: Math.max(4, radius - 1) }]}
      >
        <View style={styles.iconCenter}>{children}</View>
      </LinearGradient>
    </View>
  );
};

interface RoyalCrestLogoProps {
  initials?: string;
  size?: number;
  mode?: 'monogram' | 'dumbbell';
  showCrownSeal?: boolean;
  style?: ViewStyle;
}

export const RoyalCrestLogo: React.FC<RoyalCrestLogoProps> = ({
  initials = 'RG',
  size = 62,
  mode = 'monogram',
  showCrownSeal = true,
  style,
}) => {
  const isMini = mode === 'dumbbell';
  const radius = isMini ? Math.round(size * 0.34) : Math.round(size / 2);
  const sealSize = Math.max(18, Math.round(size * 0.36));

  return (
    <View
      style={[
        styles.crestHalo,
        {
          width: size + 6,
          height: size + 6,
          borderRadius: isMini ? radius + 3 : Math.round((size + 6) / 2),
        },
        style,
      ]}
    >
      <LinearGradient
        colors={
          isMini
            ? ['#FFFFFF', '#EDF4FF', '#D6E6FF']
            : ['#334155', '#1E293B', '#0F172A']
        }
        start={{ x: 0.1, y: 0.05 }}
        end={{ x: 0.9, y: 0.95 }}
        style={[
          styles.crestBody,
          {
            width: size,
            height: size,
            borderRadius: radius,
          },
        ]}
      >
        <LinearGradient
          colors={
            isMini
              ? ['rgba(255, 255, 255, 0.78)', 'rgba(255, 255, 255, 0.0)']
              : ['rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0.0)']
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[
            styles.crestSheen,
            {
              borderTopLeftRadius: radius,
              borderTopRightRadius: radius,
            },
          ]}
          pointerEvents="none"
        />
        <View
          style={[
            styles.crestInnerRing,
            { borderRadius: Math.max(6, radius - 3) },
          ]}
          pointerEvents="none"
        />

        {mode === 'dumbbell' ? (
          <View style={styles.dumbbellStack}>
            <Dumbbell size={Math.round(size * 0.48)} color="#0066FF" strokeWidth={2.35} />
          </View>
        ) : (
          <Text
            style={[
              styles.crestInitials,
              { fontSize: Math.round(size * 0.34) },
            ]}
            allowFontScaling={false}
          >
            {initials}
          </Text>
        )}
      </LinearGradient>

      {showCrownSeal && (
        <View
          style={[
            styles.crownSeal,
            {
              width: sealSize,
              height: sealSize,
              borderRadius: sealSize / 2,
              right: isMini ? -2 : 0,
              bottom: isMini ? -2 : 0,
              backgroundColor: isMini ? '#0F172A' : '#0066FF',
            },
          ]}
          pointerEvents="none"
        >
          <Crown
            size={Math.round(sealSize * 0.54)}
            color="#FFFFFF"
            strokeWidth={2.4}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  badgeOuter: {
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.14,
        shadowRadius: 8,
      },
      android: {
        elevation: 0,
      },
      web: {
        backdropFilter: 'blur(14px) saturate(160%)',
      },
    }),
  },
  badgeGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  topSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '54%',
  },
  innerRim: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
  },
  iconCenter: {
    zIndex: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  crestHalo: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 122, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(0, 122, 255, 0.24)',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  crestBody: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    position: 'relative',
  },
  crestSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '52%',
  },
  crestInnerRing: {
    position: 'absolute',
    top: 2.5,
    left: 2.5,
    right: 2.5,
    bottom: 2.5,
    borderWidth: 0.85,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  crestInitials: {
    color: '#FFFFFF',
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.4,
    textShadowColor: 'rgba(15, 23, 42, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    zIndex: 2,
  },
  dumbbellStack: {
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crownSeal: {
    position: 'absolute',
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 3,
  },
});
