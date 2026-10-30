import React, { useState, Suspense, lazy } from 'react';
import { GymProvider, useGym } from './context/GymContext';
import { OverviewView } from './components/OverviewView';
import { BottomTabBar } from './components/BottomTabBar';
import { UndoIcon } from './components/Icons';
import { playTaptic } from './utils/haptics';
import * as Sentry from '@sentry/react-native';

Sentry.init({
  dsn: 'https://6607c0972d9c251fe4c511ed2321fccb@o4512111132213248.ingest.de.sentry.io/4512343288053840',

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: true,

  // Enable Logs
  enableLogs: true,

  // Configure Session Replay
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  integrations: [Sentry.mobileReplayIntegration(), Sentry.feedbackIntegration()],

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

// Lazy-load non-critical tabs & sheets for instant First Contentful Paint (<200ms)
const MembersView = lazy(() => import('./components/MembersView').then((m) => ({ default: m.MembersView })));
const PaymentsView = lazy(() => import('./components/PaymentsView').then((m) => ({ default: m.PaymentsView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const RecordSheet = lazy(() => import('./components/RecordSheet').then((m) => ({ default: m.RecordSheet })));
const AddMemberSheet = lazy(() => import('./components/AddMemberSheet').then((m) => ({ default: m.AddMemberSheet })));
const MemberInspectionView = lazy(() => import('./components/MemberInspectionView').then((m) => ({ default: m.MemberInspectionView })));
const LoginView = lazy(() => import('./components/LoginView').then((m) => ({ default: m.LoginView })));

// Ultra-lightweight fallback skeleton while a secondary tab/sheet loads
const TabFallback: React.FC = () => (
  <div className="w-full h-full flex items-center justify-center py-20">
    <div className="w-6 h-6 border-2 border-[#007AFF] border-t-transparent rounded-full animate-spin" />
  </div>
);

const AppContent: React.FC = () => {
  const { activeTab, hasDeletedMemberToUndo, undoDeleteMember, isAuthenticated } = useGym();
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMemberDetailId, setSelectedMemberDetailId] = useState<string | null>(null);

  const handleOpenRecord = (memberId?: string) => {
    setRecordMemberId(memberId);
    setIsRecordOpen(true);
  };

  // If user is not authenticated, show Welcome / Login Screen
  if (!isAuthenticated) {
    return (
      <div className="w-full min-h-screen bg-[#F0F2F5] flex justify-center items-center sm:py-4 md:py-6">
        <main className="w-full sm:max-w-xl md:max-w-2xl h-[100dvh] sm:h-[94vh] sm:max-h-[920px] bg-[#F2F2F7] relative sm:rounded-[36px] shadow-sm sm:shadow-2xl sm:border sm:border-black/[0.05] overflow-y-auto no-scrollbar flex flex-col select-none">
          <Suspense fallback={<TabFallback />}>
            <LoginView />
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#F0F2F5] flex justify-center items-center sm:py-4 md:py-6">
      {/* Responsive Viewport Container: Fluid on Mobile, Ergonomic on Tablet */}
      <main className="w-full sm:max-w-xl md:max-w-2xl h-[100dvh] sm:h-[94vh] sm:max-h-[920px] bg-[#F8F9FA] relative sm:rounded-[36px] shadow-sm sm:shadow-2xl sm:border sm:border-black/[0.05] overflow-hidden flex flex-col select-none">
        {/* PUSHED SCREEN: Member Inspection (replaces bottom tabs when active) */}
        {selectedMemberDetailId ? (
          <div className="w-full h-full flex flex-col bg-[#F8F9FA] z-30 overflow-y-auto no-scrollbar">
            <Suspense fallback={<TabFallback />}>
              <MemberInspectionView
                memberId={selectedMemberDetailId}
                onBack={() => setSelectedMemberDetailId(null)}
                onOpenRecord={(id) => handleOpenRecord(id)}
              />
            </Suspense>
          </div>
        ) : (
          <>
            {/* INDEPENDENT TAB SCREENS: Each screen keeps its own scroll position */}
            {/* Tab 1: Home / Overview (Instant Critical Path) */}
            <div
              className={`w-full h-full pb-[76px] overflow-y-auto no-scrollbar ${
                activeTab === 'overview' ? 'block' : 'hidden'
              }`}
            >
              <OverviewView
                onOpenRecord={() => handleOpenRecord()}
                onOpenAdd={() => setIsAddOpen(true)}
                onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
              />
            </div>

            {/* Tab 2: Members (Lazy) */}
            <div
              className={`w-full h-full pb-[76px] overflow-y-auto no-scrollbar ${
                activeTab === 'members' ? 'block' : 'hidden'
              }`}
            >
              <Suspense fallback={<TabFallback />}>
                {activeTab === 'members' && (
                  <MembersView
                    onOpenAdd={() => setIsAddOpen(true)}
                    onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
                  />
                )}
              </Suspense>
            </div>

            {/* Tab 3: Payments (Lazy) */}
            <div
              className={`w-full h-full pb-[76px] overflow-y-auto no-scrollbar ${
                activeTab === 'payments' ? 'block' : 'hidden'
              }`}
            >
              <Suspense fallback={<TabFallback />}>
                {activeTab === 'payments' && (
                  <PaymentsView
                    onOpenRecord={() => handleOpenRecord()}
                    onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
                  />
                )}
              </Suspense>
            </div>

            {/* Tab 4: Settings (Lazy) */}
            <div
              className={`w-full h-full pb-[76px] overflow-y-auto no-scrollbar ${
                activeTab === 'settings' ? 'block' : 'hidden'
              }`}
            >
              <Suspense fallback={<TabFallback />}>
                {activeTab === 'settings' && <SettingsView />}
              </Suspense>
            </div>

            {/* Bottom Tab Bar (Fixed, never scrolls, responsive across mobile & tablet) */}
            <BottomTabBar />
          </>
        )}

        {/* Global Undo Snackbar for Delete Member */}
        {hasDeletedMemberToUndo && (
          <aside
            aria-live="polite"
            className="fixed sm:absolute bottom-[84px] left-1/2 -translate-x-1/2 z-50 bg-[#1C1C1E]/95 backdrop-blur-md text-white px-4 py-2.5 rounded-full shadow-xl flex items-center space-x-3 text-xs font-medium border border-white/10"
          >
            <span>Member removed</span>
            <button
              onClick={() => {
                playTaptic('medium');
                undoDeleteMember();
              }}
              type="button"
              className="text-[#007AFF] font-semibold flex items-center space-x-1 pl-2 border-l border-white/20 hover:underline tap-bounce"
            >
              <UndoIcon size={13} strokeWidth={2.4} />
              <span>Undo</span>
            </button>
          </aside>
        )}

        {/* Modal Action Sheets (Lazy on Open) */}
        {isRecordOpen && (
          <Suspense fallback={null}>
            <RecordSheet
              isOpen={isRecordOpen}
              preSelectedMemberId={recordMemberId}
              onClose={() => {
                setIsRecordOpen(false);
                setRecordMemberId(undefined);
              }}
            />
          </Suspense>
        )}

        {isAddOpen && (
          <Suspense fallback={null}>
            <AddMemberSheet
              isOpen={isAddOpen}
              onClose={() => setIsAddOpen(false)}
            />
          </Suspense>
        )}
      </main>
    </div>
  );
};

export function App() {
  return (
    <GymProvider>
      <AppContent />
    </GymProvider>
  );
}

export default Sentry.wrap(App);
