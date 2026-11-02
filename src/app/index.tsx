import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useGym } from '../context/GymContext';

export default function RootIndex() {
  const router = useRouter();
  const { isHydrated, setSessionUnlocked } = useGym();

  useEffect(() => {
    if (isHydrated) {
      setSessionUnlocked(true);
      router.replace('/(tabs)');
    }
  }, [isHydrated, setSessionUnlocked, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#B38A38" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
