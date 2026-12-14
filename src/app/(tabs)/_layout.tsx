import React, { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Platform } from 'react-native';
import { Home, Users, CreditCard, Settings } from 'lucide-react-native';
import { playTaptic } from '../../utils/haptics';
import { useGym } from '../../context/GymContext';
import { GlassFloatingTabBar, GlassTabBarProps } from '../../components/GlassFloatingTabBar';

const renderGlassTabBar = (props: GlassTabBarProps) => <GlassFloatingTabBar {...props} />;

export default function TabsLayout() {
  const { settings, stats, isSessionUnlocked, isHydrated } = useGym();
  const router = useRouter();

  // Route security guard: prevent direct deep link access without verified device activation
  useEffect(() => {
    if (isHydrated && !isSessionUnlocked && Platform.OS !== 'web') {
      router.replace('/');
    }
  }, [isHydrated, isSessionUnlocked, router]);

  if (isHydrated && !isSessionUnlocked && Platform.OS !== 'web') {
    return null;
  }

  const overdueBadge =
    settings.notificationReminders && stats.pendingCount > 0 ? stats.pendingCount : undefined;

  return (
    <Tabs
      tabBar={renderGlassTabBar}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarAllowFontScaling: false,
        tabBarActiveTintColor: '#007AFF',
        tabBarInactiveTintColor: '#64748B',
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Home size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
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
          tabBarIcon: ({ color, focused }) => (
            <Users size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          title: 'Payments',
          tabBarIcon: ({ color, focused }) => (
            <CreditCard size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, focused }) => (
            <Settings size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
        listeners={{
          tabPress: () => playTaptic('selection'),
        }}
      />
    </Tabs>
  );
}