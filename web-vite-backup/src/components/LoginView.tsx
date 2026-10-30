import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { RoyalLogo } from './RoyalLogo';
import { GoogleIcon, ShieldIcon, CheckIcon } from './Icons';
import { isSupabaseConfigured, signInWithGoogle } from '../lib/supabase';

export const LoginView: React.FC = () => {
  const { settings, login } = useGym();
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleConnect = async () => {
    playTaptic('medium');
    setIsConnectingGoogle(true);
    setAuthError(null);

    if (isSupabaseConfigured()) {
      try {
        const { error } = await signInWithGoogle();
        if (error) {
          setAuthError(error.message);
          setIsConnectingGoogle(false);
        }
      } catch (err: any) {
        setAuthError(err.message || 'Failed to initialize Google Sign In');
        setIsConnectingGoogle(false);
      }
    } else {
      // Graceful offline demo fallback
      setTimeout(() => {
        setIsConnectingGoogle(false);
        setGoogleConnected(true);
        playTaptic('success');
        setTimeout(() => {
          login();
        }, 700);
      }, 1100);
    }
  };

  const handleDirectEnter = () => {
    playTaptic('light');
    login();
  };

  return (
    <div className="w-full min-h-screen bg-[#F2F2F7] flex flex-col justify-between items-center px-5 py-8 select-none">
      {/* Top Blank Spacer */}
      <div className="w-full max-w-sm flex justify-end pt-2">
        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
          OWNER PORTAL
        </span>
      </div>

      {/* Main Center Content */}
      <div className="w-full max-w-sm flex flex-col items-center text-center my-auto">
        {/* 1. Premium Royal Gym Logo */}
        <div className="flex flex-col items-center justify-center mb-6">
          <RoyalLogo size={110} />
        </div>

        {/* 2. Title & Location Subtitle */}
        <div className="px-2 mb-8">
          <h1 className="text-[28px] sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight mb-2">
            Welcome to {settings.gymName}
          </h1>
          <p className="text-sm font-medium text-[#007AFF] tracking-tight mb-3">
            {settings.location}
          </p>
          <p className="text-[14px] leading-relaxed text-slate-500 max-w-xs mx-auto">
            Your member fees and records stay safe on this phone. Connect Google once to keep a cloud backup.
          </p>
        </div>

        {/* 3. Google Connect Card */}
        <div className="w-full mb-5">
          <div className="bg-white rounded-3xl p-5 card-shadow border border-slate-200/60 flex flex-col items-center gap-3">
            <button
              onClick={handleGoogleConnect}
              disabled={isConnectingGoogle || googleConnected}
              className="w-full py-3.5 px-4 bg-[#F2F2F7] hover:bg-[#E5E5EA] active:scale-[0.985] rounded-2xl flex items-center justify-center gap-3 transition-all duration-150 cursor-pointer tap-bounce"
              id="google-connect-btn"
              type="button"
            >
              {googleConnected ? (
                <>
                  <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                    <CheckIcon size={14} strokeWidth={3} />
                  </div>
                  <span className="text-[15px] font-semibold text-emerald-600">
                    Google Connected!
                  </span>
                </>
              ) : isConnectingGoogle ? (
                <>
                  <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-[15px] font-semibold text-blue-600">
                    Connecting Google Account...
                  </span>
                </>
              ) : (
                <>
                  <GoogleIcon size={20} />
                  <span className="text-[15px] font-semibold text-[#007AFF]">
                    Connect Google for Backup
                  </span>
                </>
              )}
            </button>

            {authError && (
              <p className="text-xs text-rose-500 font-medium text-center">
                {authError}
              </p>
            )}

            <p className="text-xs text-slate-400 text-center">
              Optional — takes 10 seconds, only once.
            </p>
          </div>
        </div>

        {/* 4. Primary Enter Button */}
        <button
          onClick={handleDirectEnter}
          type="button"
          className="w-full h-13 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-[16px] font-semibold shadow-xs flex items-center justify-center btn-primary-interactive cursor-pointer mb-3"
        >
          <span>Enter Gym Management</span>
        </button>

        {/* 5. Skip Action */}
        <div className="flex justify-center">
          <button
            onClick={handleDirectEnter}
            type="button"
            className="inline-flex items-center justify-center py-2 px-4 text-[14px] font-medium text-slate-500 hover:text-blue-600 active:opacity-60 transition-colors cursor-pointer"
          >
            <span>Skip for now →</span>
          </button>
        </div>
      </div>

      {/* 6. Bottom Reassurance */}
      <div className="w-full max-w-sm flex items-center justify-center gap-1.5 text-xs text-slate-400 text-center pt-4">
        <ShieldIcon size={14} className="text-slate-400 shrink-0" />
        <span>Your data works 100% offline. Backup is only a copy.</span>
      </div>
    </div>
  );
};
