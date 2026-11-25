import React, { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Users, CreditCard, Settings } from 'lucide-react-native';
import { playTaptic } from '../../utils/haptics';
import { useGym } from '../../context/GymContext';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { settings, stats, isSessionUnlocked, isHydrated } = useGym();
  const router = useRouter();

  // Route security guard: prevent direct deep link access without verified device activation
  useEffect(() => {
    if (isHydrated && !isSessionUnlocked && Platform.OS !== 'web') {
      router.replace('/');
    }
  }, [isHydrated, isSessionUnlocked, router]);

  const bottomPadding = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 12);
  const barHeight = 56 + bottomPadding;

  if (isHydrated && !isSessionUnlocked && Platform.OS !== 'web') {
    return null;
  }

  const overdueBadge =
    settings.notificationReminders && stats.pendingCount > 0 ? stats.pendingCount : undefined;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarAllowFontScaling: false,
        tabBarActiveTintColor: '#007AFF',
        tabBarInactiveTintColor: '#8E8E93',
        tabBarBackground: () => (
          <BlurView
            tint="light"
            intensity={95}
            style={StyleSheet.absoluteFill}
          />
        ),
        tabBarStyle: [
          styles.tabBar,
          {
            height: barHeight,
            paddingBottom: bottomPadding,
          },
        ],
        tabBarItemStyle: styles.tabBarItem,
        tabBarIconStyle: styles.tabBarIcon,
        tabBarLabelStyle: styles.tabBarLabel,
        animation: 'none',
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <Home size={24} color={color} strokeWidth={2.2} />,
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
      <Tabs.Screen
        name="members"
        options={{
          title: 'Members',
          tabBarBadge: overdueBadge,
          tabBarBadgeStyle: styles.badgeStyle,
          tabBarIcon: ({ color }) => <Users size={24} color={color} strokeWidth={2.2} />,
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          title: 'Payments',
          tabBarIcon: ({ color }) => <CreditCard size={24} color={color} strokeWidth={2.2} />,
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <Settings size={24} color={color} strokeWidth={2.2} />,
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Platform.OS === 'ios' ? 'transparent' : 'rgba(255, 255, 255, 0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 0, 0, 0.08)',
    paddingTop: 8,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  tabBarItem: {
    paddingVertical: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBarIcon: {
    marginBottom: 3,
  },
  tabBarLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  badgeStyle: {
    backgroundColor: '#E11D48',
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
});