import React, { useEffect } from 'react';
import { router } from 'expo-router';
import { useGym } from '../context/GymContext';
import { AddMemberModal } from '../components/AddMemberModal';

export default function AddMemberScreen() {
  const { addMember, isSessionUnlocked, isHydrated } = useGym();

  // Route security guard: prevent direct deep link access without verified device activation
  useEffect(() => {
    if (isHydrated && !isSessionUnlocked) {
      router.replace('/');
    }
  }, [isHydrated, isSessionUnlocked]);

  if (!isHydrated || !isSessionUnlocked) {
    return null;
  }

  return (
    <AddMemberModal
      visible={true}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/members'))}
      onAdd={async (
        name,
        phone,
        plan,
        planFee,
        admissionFee,
        initialPaid,
        mode,
        joiningDate,
        photoUri,
        discount,
        paidUpToToday
      ) => {
        const res = await addMember(
          name,
          phone,
          plan,
          planFee,
          admissionFee,
          initialPaid,
          mode,
          joiningDate,
          photoUri,
          discount,
          0,
          paidUpToToday
        );
        return Boolean(res);
      }}
    />
  );
}