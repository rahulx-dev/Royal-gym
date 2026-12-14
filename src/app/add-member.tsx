import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { useGym } from '../context/GymContext';
import { AddMemberModal } from '../components/AddMemberModal';

export default function AddMemberScreen() {
  const { addMember, isSessionUnlocked, isHydrated } = useGym();

  // Route security guard: prevent direct deep link access without verified device activation
  useEffect(() => {
    if (isHydrated && !isSessionUnlocked && Platform.OS !== 'web') {
      router.replace('/');
    }
  }, [isHydrated, isSessionUnlocked]);

  if (!isHydrated || (!isSessionUnlocked && Platform.OS !== 'web')) {
    return null;
  }

  return (
    <AddMemberModal
      visible={true}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/members'))}
      onAdd={(
        name,
        phone,
        plan,
        planFee,
        admissionFee,
        initialPaid,
        mode,
        joiningDate,
        photoUri,
        discount
      ) => {
        addMember(
          name,
          phone,
          plan,
          planFee,
          admissionFee,
          initialPaid,
          mode,
          joiningDate,
          photoUri,
          discount
        );
      }}
    />
  );
}