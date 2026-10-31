import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getFirestore, Firestore } from 'firebase/firestore';

/**
 * Modular Firebase JS SDK v10/v11 Configuration for Royal Gym (100% Spark Free Tier).
 * Uses ONLY Cloud Firestore (no Firebase Storage / Blaze credit-card plan required).
 * Member avatars are compressed to ~30KB and stored inline as Base64 data URIs inside Firestore docs.
 */
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyRoyalGymOfflineFirstKeyPlaceholder',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'royal-gym-bokaro.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'royal-gym-bokaro',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '109283746501',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:109283746501:web:royalgym123456',
};

export const GYM_TENANT_ID = process.env.EXPO_PUBLIC_GYM_TENANT_ID || 'royal_gym';

export const isFirebaseConfigured = (): boolean => {
  const key = firebaseConfig.apiKey;
  return Boolean(key && !key.includes('Placeholder'));
};

let appInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseDb(): Firestore {
  if (!firestoreInstance) {
    firestoreInstance = getFirestore(getFirebaseApp());
  }
  return firestoreInstance;
}