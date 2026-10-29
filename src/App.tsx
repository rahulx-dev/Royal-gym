import React, { useState } from 'react';
import { GymProvider, useGym } from './context/GymContext';
import { OverviewView } from './components/OverviewView';
import { MembersView } from './components/MembersView';
import { PaymentsView } from './components/PaymentsView';
import { SettingsView } from './components/SettingsView';
import { BottomTabBar } from './components/BottomTabBar';
import { RecordSheet } from './components/RecordSheet';
import { AddMemberSheet } from './components/AddMemberSheet';
import { MemberInspectionView } from './components/MemberInspectionView';
import { UndoIcon } from './components/Icons';
import { playTaptic } from './utils/haptics';

const AppContent: React.FC = () => {
  const { activeTab, hasDeletedMemberToUndo, undoDeleteMember } = useGym();
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMemberDetailId, setSelectedMemberDetailId] = useState<string | null>(null);

  const handleOpenRecord = (memberId?: string) => {
    setRecordMemberId(memberId);
    setIsRecordOpen(true);
  };

  return (
    <div className="w-full min-h-screen bg-[#E5E5EA] flex justify-center items-center">
      {/* Mobile Device Viewport Container (max-w-[420px]) */}
      <main className="w-full max-w-[420px] h-[100dvh] bg-[#F2F2F7] relative shadow-2xl overflow-hidden flex flex-col select-none">
        {/* PUSHED SCREEN: Member Inspection (replaces bottom tabs when active) */}
        {selectedMemberDetailId ? (
          <div className="w-full h-full flex flex-col bg-[#F2F2F7] z-30 overflow-y-auto no-scrollbar">
            <MemberInspectionView
              memberId={selectedMemberDetailId}
              onBack={() => setSelectedMemberDetailId(null)}
              onOpenRecord={(id) => handleOpenRecord(id)}
            />
          </div>
        ) : (
          <>
            {/* INDEPENDENT TAB SCREENS: Each screen keeps its own scroll position */}
            {/* Tab 1: Home / Overview */}
            <div
              className={`w-full h-full pb-[64px] overflow-y-auto no-scrollbar ${
                activeTab === 'overview' ? 'block' : 'hidden'
              }`}
            >
              <OverviewView
                onOpenRecord={() => handleOpenRecord()}
                onOpenAdd={() => setIsAddOpen(true)}
                onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
              />
            </div>

            {/* Tab 2: Members */}
            <div
              className={`w-full h-full pb-[64px] overflow-y-auto no-scrollbar ${
                activeTab === 'members' ? 'block' : 'hidden'
              }`}
            >
              <MembersView
                onOpenAdd={() => setIsAddOpen(true)}
                onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
              />
            </div>

            {/* Tab 3: Payments */}
            <div
              className={`w-full h-full pb-[64px] overflow-y-auto no-scrollbar ${
                activeTab === 'payments' ? 'block' : 'hidden'
              }`}
            >
              <PaymentsView
                onOpenRecord={() => handleOpenRecord()}
                onOpenMemberDetail={(id) => setSelectedMemberDetailId(id)}
              />
            </div>

            {/* Tab 4: Settings */}
            <div
              className={`w-full h-full pb-[64px] overflow-y-auto no-scrollbar ${
                activeTab === 'settings' ? 'block' : 'hidden'
              }`}
            >
              <SettingsView />
            </div>

            {/* Bottom Tab Bar (Fixed, never scrolls) */}
            <BottomTabBar />
          </>
        )}

        {/* Global Undo Snackbar for Delete Member */}
        {hasDeletedMemberToUndo && (
          <aside
            aria-live="polite"
            className="fixed bottom-[74px] left-1/2 -translate-x-1/2 z-50 bg-[#1C1C1E] text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center space-x-3 text-xs font-semibold animate-in fade-in zoom-in duration-150 border border-white/10"
          >
            <span>Member removed</span>
            <button
              onClick={() => {
                playTaptic('medium');
                undoDeleteMember();
              }}
              type="button"
              className="text-[#007AFF] font-bold flex items-center space-x-1 pl-2 border-l border-white/20 hover:underline tap-bounce"
            >
              <UndoIcon size={13} strokeWidth={2.5} />
              <span>Undo</span>
            </button>
          </aside>
        )}

        {/* Modal Action Sheets */}
        <RecordSheet
          isOpen={isRecordOpen}
          preSelectedMemberId={recordMemberId}
          onClose={() => {
            setIsRecordOpen(false);
            setRecordMemberId(undefined);
          }}
        />

        <AddMemberSheet
          isOpen={isAddOpen}
          onClose={() => setIsAddOpen(false)}
        />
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

export default App;
