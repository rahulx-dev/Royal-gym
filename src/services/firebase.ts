import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getFirestore, Firestore } from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  Auth,
} from 'firebase/auth';

/**
 * Modular Firebase JS SDK Configuration for Royal Gym (100% Spark Free Tier).
 * Uses Cloud Firestore + Firebase Auth (Google credential exchange so `request.auth != null`
 * in `firestore.rules`). Member avatars are compressed to ~30KB and stored inline as Base64 data URIs.
 */
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyBK_jMrK3NItsaNkjraMeC63hRzpvprCWU',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'royal-gym-6642b.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'royal-gym-6642b',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'royal-gym-6642b.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '651705791571',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:651705791571:web:5db82a3c1a86401aca02a6',
};

export const GYM_TENANT_ID = process.env.EXPO_PUBLIC_GYM_TENANT_ID || 'royal_gym';

export const isFirebaseConfigured = (): boolean => {
  const key = firebaseConfig.apiKey;
  const proj = firebaseConfig.projectId;
  const app = firebaseConfig.appId;

  if (!key || typeof key !== 'string') return false;
  if (!proj || typeof proj !== 'string' || proj.includes('your-')) return false;
  if (!app || typeof app !== 'string') return false;

  // Reject placeholder or masked sentinel tokens
  if (
    key.includes('Placeholder') ||
    key.includes('***') ||
    key.includes('your-api-key') ||
    key.includes('your_api_key')
  ) {
    return false;
  }

  // Standard Google Firebase Web API keys start with 'AIza' and are at least 35 characters long
  return key.startsWith('AIza') && key.length >= 35;
};

let appInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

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

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

/**
 * Exchanges native Google Sign-In idToken with Firebase Auth so Firestore rules
 * recognize `request.auth != null` and `request.auth.uid`.
 */
export async function signInFirebaseWithGoogleIdToken(idToken: string): Promise<string | null> {
  if (!isFirebaseConfigured() || !idToken) return null;
  const auth = getFirebaseAuth();
  const credential = GoogleAuthProvider.credential(idToken);
  const userCredential = await signInWithCredential(auth, credential);
  return userCredential.user?.uid || null;
}

export async function signOutFirebase(): Promise<void> {
  if (authInstance) {
    await signOut(authInstance).catch(() => {});
  }
}