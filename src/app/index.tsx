import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Shield, ArrowRight, Cloud } from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from '../components/animated/ScalePressable';
import { useGym } from '../context/GymContext';

const ACTIVATION_STORAGE_KEY = '@royal_gym_activated_v1';

export default function Index() {
  const router = useRouter();
  const { settings } = useGym();
  const [checking, setChecking] = useState(true);
  const [isActivating, setIsActivating] = useState(false);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const activated = await AsyncStorage.getItem(ACTIVATION_STORAGE_KEY);
        if (activated === 'true') {
          router.replace('/(tabs)');
          return;
        }
      } catch {
        // Fallback to showing activation
      } finally {
        if (isMounted) {
          setChecking(false);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [router]);

  const handleActivate = async (mode: 'google' | 'skip') => {
    playTaptic('selection');
    setIsActivating(true);

    try {
      if (mode === 'google') {
        // Simulate quick 1-tap Google Drive / Cloud authorization
        await new Promise((res) => setTimeout(res, 600));
      }
      await AsyncStorage.setItem(ACTIVATION_STORAGE_KEY, 'true');
      playTaptic('success');
      router.replace('/(tabs)');
    } catch {
      Alert.alert('Activation Error', 'Could not complete device activation. Please try again.');
    } finally {
      setIsActivating(false);
    }
  };

  if (checking) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color="#007AFF" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Spacer / App Icon */}
        <View style={styles.iconContainer}>
          <View style={styles.appIconBox}>
            <Text style={styles.appIconText}>
              {settings.gymName
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() || 'KF'}
            </Text>
          </View>
        </View>

        {/* Title & Subtitle */}
        <View style={styles.textContainer}>
          <Text style={styles.titleText}>Welcome to {settings.gymName}</Text>
          <Text style={styles.subtitleText}>
            Your member fees and records stay safe on this phone. Connect Google once to keep a backup.
          </Text>
        </View>

        {/* Google Connect Card */}
        <View style={styles.connectCard}>
          <ScalePressable
            style={styles.googleBtn}
            onPress={() => handleActivate('google')}
            disabled={isActivating}
            haptic="medium"
          >
            {isActivating ? (
              <ActivityIndicator size="small" color="#007AFF" />
            ) : (
              <>
                <View style={styles.cloudIconCircle}>
                  <Cloud size={18} color="#007AFF" strokeWidth={2.4} />
                </View>
                <Text style={styles.googleBtnText}>Connect Google for Backup</Text>
              </>
            )}
          </ScalePressable>
          <Text style={styles.optionalNote}>Optional — takes 10 seconds, only once.</Text>
        </View>

        {/* Skip Action */}
        <TouchableOpacity
          style={styles.skipBtn}
          onPress={() => handleActivate('skip')}
          disabled={isActivating}
          activeOpacity={0.7}
        >
          <Text style={styles.skipBtnText}>Skip for now</Text>
          <ArrowRight size={16} color="#007AFF" strokeWidth={2.4} />
        </TouchableOpacity>

        {/* Bottom Reassurance */}
        <View style={styles.footerRow}>
          <Shield size={15} color="#8E8E93" strokeWidth={2.2} />
          <Text style={styles.footerText}>Your data works offline. Backup is only a copy.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  appIconBox: {
    width: 96,
    height: 96,
    borderRadius: 28,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  appIconText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  textContainer: {
    alignItems: 'center',
    marginBottom: 36,
    paddingHorizontal: 16,
  },
  titleText: {
    fontSize: 27,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 12,
  },
  subtitleText: {
    fontSize: 15,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  connectCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: 20,
  },
  googleBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#F2F2F7',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  cloudIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E5F1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    color: '#007AFF',
    fontSize: 15.5,
    fontWeight: '600',
  },
  optionalNote: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 10,
    textAlign: 'center',
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: 40,
  },
  skipBtnText: {
    color: '#007AFF',
    fontSize: 15.5,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontSize: 12.5,
    color: '#8E8E93',
  },
});
