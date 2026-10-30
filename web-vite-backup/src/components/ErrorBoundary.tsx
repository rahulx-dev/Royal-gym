import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RoyalLogo } from './RoyalLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Royal Gym caught runtime error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleExportEmergencyBackup = () => {
    try {
      const backupData = {
        timestamp: new Date().toISOString(),
        members: JSON.parse(localStorage.getItem('royal_gym_members_v3') || '[]'),
        payments: JSON.parse(localStorage.getItem('royal_gym_payments_v3') || '[]'),
        settings: JSON.parse(localStorage.getItem('royal_gym_settings_v3') || '{}'),
      };
      const blob = new Blob([JSON.stringify(backupData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `royal_gym_emergency_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      alert('Unable to extract emergency backup.');
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex flex-col items-center justify-center p-6 bg-[#F8F9FA] text-[#1C1C1E] select-none text-center">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 sm:p-8 card-shadow border border-slate-100 flex flex-col items-center">
            <RoyalLogo size={72} className="mb-4" />

            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Royal Gym Encountered an Issue
            </h1>

            <p className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed">
              Don&apos;t worry — your gym member fees and payment records are 100% safe in storage.
            </p>

            <div className="w-full space-y-2.5 mt-6">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-2xl text-sm shadow-xs tap-bounce cursor-pointer"
              >
                Reload Royal Gym
              </button>

              <button
                type="button"
                onClick={this.handleExportEmergencyBackup}
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-2xl text-xs tap-bounce cursor-pointer"
              >
                Download Emergency Backup
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
