import {
  GoogleSignin,
  statusCodes,
  isSuccessResponse,
  isErrorWithCode,
} from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { GoogleAuthUser } from '../types';
import { signInFirebaseWithGoogleIdToken, signOutFirebase } from './firebase';

let isConfigured = false;

/**
 * Configure Google Play Services Sign-In on mobile.
 */
export function configureGoogleSignIn(): void {
  if (isConfigured) return;

  const webClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '651705791571-633sif286uekulbdpb90ni16ubsgjc1t.apps.googleusercontent.com';

  try {
    GoogleSignin.configure({
      // Web Client ID is required to obtain idToken for Firebase Auth credential exchange
      ...(webClientId ? { webClientId } : {}),
      scopes: ['profile', 'email'],
      offlineAccess: false,
    });
    isConfigured = true;
  } catch (err) {
    console.warn('[GoogleAuth] Configuration warning:', err);
  }
}

export interface NativeSignInResult {
  success: boolean;
  user?: GoogleAuthUser;
  cancelled?: boolean;
  error?: string;
}

/**
 * Trigger the official native Google Account Picker dialog ("Choose an account")
 * and exchange the resulting idToken with Firebase Auth so Firestore rules succeed.
 */
export async function promptNativeGoogleSignIn(): Promise<NativeSignInResult> {
  if (Platform.OS === 'web') {
    return {
      success: false,
      error: 'Native Google Sign-In is only supported on mobile devices.',
    };
  }

  configureGoogleSignIn();

  try {
    // 1. Verify Google Play Services is available
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

    // 2. Trigger the native Google Account Picker bottom sheet
    const response = await GoogleSignin.signIn();

    if (isSuccessResponse(response)) {
      const gUser = response.data.user;
      const idToken = response.data.idToken;

      // 3. Exchange Google idToken with Firebase Authentication (`request.auth != null`)
      if (idToken) {
        try {
          await signInFirebaseWithGoogleIdToken(idToken);
        } catch (firebaseAuthErr) {
          console.warn('[GoogleAuth] Firebase credential exchange warning:', firebaseAuthErr);
        }
      }

      return {
        success: true,
        user: {
          email: gUser.email.trim().toLowerCase(),
          name: gUser.name || 'Gym Owner',
          photoUrl: gUser.photo || undefined,
        },
      };
    }

    // User dismissed/cancelled the picker
    return {
      success: false,
      cancelled: true,
    };
  } catch (error: unknown) {
    if (isErrorWithCode(error)) {
      switch (error.code) {
        case statusCodes.SIGN_IN_CANCELLED:
          return { success: false, cancelled: true };
        case statusCodes.IN_PROGRESS:
          return {
            success: false,
            error: 'Sign-in is already in progress. Please wait.',
          };
        case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          return {
            success: false,
            error: 'Google Play Services is not available or outdated on this device.',
          };
        default:
          return {
            success: false,
            error: error.message || 'Google Sign-In failed. Please try again.',
          };
      }
    }

    const fallbackMessage =
      error instanceof Error ? error.message : 'Unexpected error during Google Sign-In.';
    return {
      success: false,
      error: fallbackMessage,
    };
  }
}

/**
 * Sign out from Google Play Services and Firebase Auth on device.
 */
export async function signOutNativeGoogle(): Promise<void> {
  await signOutFirebase();
  if (Platform.OS === 'web') return;
  try {
    configureGoogleSignIn();
    await GoogleSignin.signOut();
  } catch {
    // Non-blocking
  }
}