import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

interface AnimatedCircularProgressProps {
  value: number; // 0 to 100
  size?: number;
}

export const AnimatedCircularProgress: React.FC<AnimatedCircularProgressProps> = ({
  value,
  size = 56,
}) => {
  const clamped = Math.min(Math.max(value, 0), 100);
  const strokeWidth = 5;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* Background Ring */}
      <View
        style={[
          styles.track,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: strokeWidth,
            borderColor: '#E2E8F0',
          },
        ]}
      />
      {/* Indicator Arc */}
      <View
        style={[
          styles.indicator,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: strokeWidth,
            borderColor: clamped > 70 ? '#10B981' : clamped > 30 ? '#007AFF' : '#F59E0B',
            borderRightColor: 'transparent',
            borderBottomColor: 'transparent',
            transform: [{ rotate: `${(clamped / 100) * 360}deg` }],
          },
        ]}
      />
      {/* Center Label */}
      <View style={styles.centerTextContainer}>
        <Text style={styles.percentText}>{clamped}%</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  track: {
    position: 'absolute',
  },
  indicator: {
    position: 'absolute',
  },
  centerTextContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
    fontVariant: ['tabular-nums'],
  },
});
