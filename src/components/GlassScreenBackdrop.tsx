import React from 'react';
import { View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Atmospheric light canvas behind screens so translucent glass cards,
 * frosted pills, and floating navigation exhibit real depth and refraction.
 */
export const GlassScreenBackdrop: React.FC = () => {
  return (
    <View style={styles.container} pointerEvents="none">
      <LinearGradient
        colors={['#EEF3FB', '#F7F9FD', '#EFF3F9']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft Sapphire Ice Ambient Glow (Top) */}
      <LinearGradient
        colors={['rgba(0, 122, 255, 0.08)', 'rgba(99, 102, 241, 0.04)', 'rgba(99, 102, 241, 0)']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.topGlow}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  topGlow: {
    position: 'absolute',
    top: -40,
    left: -40,
    right: -40,
    height: 280,
  },
});
