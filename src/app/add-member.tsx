import React from 'react';
import { router } from 'expo-router';
import { useGym } from '../context/GymContext';
import { AddMemberModal } from '../components/AddMemberModal';

export default function AddMemberScreen() {
  const { addMember } = useGym();

  return (
    <AddMemberModal
      visible={true}
      onClose={() => router.back()}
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