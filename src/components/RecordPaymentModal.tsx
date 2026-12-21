import React, { useState, useMemo, useEffect, useCallback, useRef, useDeferredValue, memo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import {
  IndianRupee,
  X,
  Check,
  CreditCard,
  Banknote,
  Search,
  ChevronDown,
  User,
  AlertCircle,
} from 'lucide-react-native';
import { Member, PaymentMode } from '../types';
import {
  formatRupees,
  formatDate,
  parseMoneyInput,
  sanitizeMoneyInputText,
} from '../utils/format';
import {
  getSelectablePaymentMembers,
  resolveEffectivePlanFee,
  shouldConfirmPaymentAmount,
} from '../utils/billing';
import { parseFlexibleDate } from '../utils/migrations';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { SlidingSegmentedControl } from './animated/SlidingSegmentedControl';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { MemberAvatar } from './MemberAvatar';
import { styles } from './RecordPaymentModal.styles';

interface RecordPaymentModalProps {
  visible: boolean;
  onClose: () => void;
  members: Member[];
  preSelectedMemberId?: string;
  onRecord: (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => void | boolean | Promise<void | boolean>;
}

interface PickerMemberRowProps {
  member: Member;
  isSelected: boolean;
  onSelect: (member: Member) => void;
}

const PickerMemberRow = memo<PickerMemberRowProps>(({ member: m, isSelected, onSelect }) => {
  const handlePress = useCallback(() => onSelect(m), [onSelect, m]);
  return (
    <ScalePressable
      style={[styles.memberRowItem, isSelected && styles.memberRowItemSelected]}
      onPress={handlePress}
      haptic="light"
    >
      <View style={[styles.rowAvatar, isSelected && styles.rowAvatarSelected, { overflow: 'hidden' }]}>
        <MemberAvatar
          photoUri={m.photoUri}
          initials={m.initials}
          imageStyle={{ width: '100%', height: '100%' }}
          textStyle={[styles.rowAvatarText, isSelected && styles.rowAvatarTextSelected]}
        />
      </View>

      <View style={styles.rowMemberInfo}>
        <Text style={styles.rowMemberName} numberOfLines={1}>
          {m.fullName}
        </Text>
        <Text style={styles.rowMemberSub} numberOfLines={1}>
          +91 {m.phone || 'No phone'} • {m.plan}
        </Text>
      </View>

      <View style={styles.rowRight}>
        {m.dueAmount > 0 ? (
          <View style={styles.rowDueBadge}>
            <Text style={styles.rowDueText}>{formatRupees(m.dueAmount)} Due</Text>
          </View>
        ) : (
          <View style={styles.rowPaidBadge}>
            <Text style={styles.rowPaidText}>Paid</Text>
          </View>
        )}
        {isSelected && (
          <View style={styles.checkIconCircle}>
            <Check size={14} color="#FFFFFF" strokeWidth={3} />
          </View>
        )}
      </View>
    </ScalePressable>
  );
});
PickerMemberRow.displayName = 'PickerMemberRow';

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  visible,
  onClose,
  members,
  preSelectedMemberId,
  onRecord,
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    visible: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // In-Modal Search & Picker View State (avoids nested iOS <Modal> freeze)
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [pickerFilter, setPickerFilter] = useState<'PENDING' | 'ALL'>('PENDING');

  const activeMembers = useMemo(() => {
    return getSelectablePaymentMembers(members, preSelectedMemberId);
  }, [members, preSelectedMemberId]);

  const pendingMembers = useMemo(() => {
    return activeMembers.filter((m) => m.dueAmount > 0);
  }, [activeMembers]);

  const initializeSelection = useCallback(() => {
    const targetId =
      preSelectedMemberId ||
      activeMembers.find((x) => x.dueAmount > 0)?.id ||
      activeMembers[0]?.id ||
      '';
    setSelectedMemberId(targetId);
    const m = activeMembers.find((x) => x.id === targetId);
    if (m && m.dueAmount > 0) {
      setAmountStr(m.dueAmount.toString());
    } else if (m) {
      const netPlan = Math.max(0, resolveEffectivePlanFee(m.planFee, 500) - (m.discount || 0));
      setAmountStr(String(netPlan));
    } else {
      setAmountStr('');
    }
    setSearchQuery('');
    setPickerFilter('PENDING');
    setIsPickerOpen(false);
  }, [preSelectedMemberId, activeMembers]);

  const prevVisibleRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const submitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
    };
  }, []);
  useEffect(() => {
    if (visible && !prevVisibleRef.current) {
      initializeSelection();
    }
    prevVisibleRef.current = visible;
  }, [visible, initializeSelection]);

  const selectedMember = useMemo(() => {
    return activeMembers.find((m) => m.id === selectedMemberId) || activeMembers[0];
  }, [activeMembers, selectedMemberId]);

  const filteredMembers = useMemo(() => {
    const baseList = pickerFilter === 'PENDING' ? pendingMembers : activeMembers;
    if (!deferredSearchQuery.trim()) return baseList;
    const q = deferredSearchQuery.toLowerCase().trim();
    return baseList.filter(
      (m) =>
        (m.fullName && m.fullName.toLowerCase().includes(q)) ||
        (m.phone && m.phone.toLowerCase().includes(q)) ||
        (m.id && m.id.toLowerCase().includes(q))
    );
  }, [activeMembers, pendingMembers, pickerFilter, deferredSearchQuery]);

  const handleSelectMember = useCallback((member: Member) => {
    playTaptic('selection');
    setSelectedMemberId(member.id);
    if (member.dueAmount > 0) {
      setAmountStr(member.dueAmount.toString());
    } else {
      const netPlan = Math.max(0, resolveEffectivePlanFee(member.planFee, 500) - (member.discount || 0));
      setAmountStr(String(netPlan));
    }
    setIsPickerOpen(false);
    setSearchQuery('');
  }, []);

  const proceedRecord = async (amount: number) => {
    if (!selectedMember || isSubmitting || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    playTaptic('success');
    let didSucceed = false;
    try {
      const result = await onRecord(selectedMember.id, amount, mode, note.trim() || undefined);
      didSucceed = result !== false;
    } finally {
      if (didSucceed) {
        onClose();
        setAmountStr('');
        setNote('');
        if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
        submitTimerRef.current = setTimeout(() => {
          isSubmittingRef.current = false;
          setIsSubmitting(false);
        }, 600);
      } else {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const handleSubmit = () => {
    if (isSubmitting || isSubmittingRef.current) return;
    if (!selectedMember) {
      setAlertDialog({
        visible: true,
        title: 'Select Member',
        message: 'Please select a member to record fee payment.',
        onConfirm: () => setAlertDialog((prev) => ({ ...prev, visible: false })),
      });
      return;
    }
    const amount = parseMoneyInput(amountStr, { allowZero: false });
    if (amount === null) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Amount',
        message: 'Please enter a valid payment amount between ₹1 and ₹1,00,00,000.',
        onConfirm: () => setAlertDialog((prev) => ({ ...prev, visible: false })),
      });
      return;
    }

    const memberDue = selectedMember.dueAmount ?? 0;
    const netPlanFee = Math.max(
      0,
      resolveEffectivePlanFee(selectedMember.planFee, 500) - (selectedMember.discount || 0)
    );
    if (shouldConfirmPaymentAmount({ amount, memberDue, netPlanFee })) {
      setAlertDialog({
        visible: true,
        title: memberDue > 0 ? 'Overpayment Confirmation' : 'Large Advance Confirmation',
        message:
          memberDue > 0
            ? `Entered amount (${formatRupees(amount)}) exceeds the current pending due (${formatRupees(
                memberDue
              )}). The extra ${formatRupees(amount - memberDue)} will be recorded as advance payment.\n\nDo you want to proceed?`
            : `You are about to record ${formatRupees(amount)} as advance payment for ${selectedMember.fullName} (regular fee is ${formatRupees(
                netPlanFee
              )}).\n\nDo you want to proceed?`,
        confirmText: 'Confirm & Record',
        cancelText: 'Cancel',
        onConfirm: () => {
          setAlertDialog((prev) => ({ ...prev, visible: false }));
          proceedRecord(amount);
        },
        onCancel: () => setAlertDialog((prev) => ({ ...prev, visible: false })),
      });
      return;
    }

    proceedRecord(amount);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (isPickerOpen) {
          setIsPickerOpen(false);
        } else {
          onClose();
        }
      }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.overlay} onPress={onClose}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            {/* Sheet Header Handle */}
            <View style={styles.sheetHandle} />

            {isPickerOpen ? (
              /* ========================================================
                 IN-SHEET SEARCHABLE MEMBER PICKER (No Nested iOS Modal)
                 ======================================================== */
              <View style={styles.pickerInlineContainer}>
                <View style={styles.pickerHeader}>
                  <View>
                    <Text style={styles.pickerTitle}>Select Member</Text>
                    <Text style={styles.pickerSubtitle}>Tap a member to record fee payment</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setIsPickerOpen(false)}
                    style={styles.closeBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>

                {/* Realtime Search Bar */}
                <View style={styles.searchBar}>
                  <Search size={18} color="#8E8E93" strokeWidth={2.2} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search by name, ID, or mobile number..."
                    placeholderTextColor="#8E8E93"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoFocus={false}
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <X size={16} color="#8E8E93" />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Frosted Glass Segmented Filter Tabs */}
                <SlidingSegmentedControl
                  tabs={[
                    {
                      key: 'PENDING',
                      label: 'Pending Dues',
                      count: pendingMembers.length,
                      dotColor: '#E11D48',
                    },
                    {
                      key: 'ALL',
                      label: 'All Active',
                      count: activeMembers.length,
                      dotColor: '#007AFF',
                    },
                  ]}
                  activeKey={pickerFilter}
                  onChange={(key) => setPickerFilter(key as 'PENDING' | 'ALL')}
                  style={{ marginBottom: 12 }}
                />

                {/* Virtualized Member List */}
                <FlashList
                  data={filteredMembers}
                  keyExtractor={(item) => item.id}
                  drawDistance={350}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.pickerListContent}
                  ListEmptyComponent={
                    <View style={styles.emptyState}>
                      <User size={36} color="#CBD5E1" />
                      <Text style={styles.emptyStateTitle}>No members found</Text>
                      <Text style={styles.emptyStateSub}>Try searching with a different name or number</Text>
                    </View>
                  }
                  renderItem={({ item: m }) => (
                    <PickerMemberRow
                      member={m}
                      isSelected={m.id === selectedMember?.id}
                      onSelect={handleSelectMember}
                    />
                  )}
                />
              </View>
            ) : (
              /* ========================================================
                 MAIN RECORD PAYMENT FORM
                 ======================================================== */
              <>
                <View style={styles.header}>
                  <View style={styles.titleRow}>
                    <View style={styles.iconCircle}>
                      <IndianRupee size={18} color="#007AFF" strokeWidth={2.5} />
                    </View>
                    <Text style={styles.sheetTitle}>Record Fee Payment</Text>
                  </View>
                  <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <X size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  {/* 1. USER-FRIENDLY MEMBER SELECTOR CARD */}
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.label}>SELECTED MEMBER</Text>
                    <TouchableOpacity onPress={() => setIsPickerOpen(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={styles.searchAllLink}>Search All ({activeMembers.length})</Text>
                    </TouchableOpacity>
                  </View>

                  {selectedMember ? (
                    <ScalePressable
                      style={styles.selectedMemberCard}
                      onPress={() => {
                        playTaptic('selection');
                        setIsPickerOpen(true);
                      }}
                      haptic="selection"
                    >
                      <View style={[styles.selectedAvatar, { overflow: 'hidden' }]}>
                        <MemberAvatar
                          photoUri={selectedMember.photoUri}
                          initials={selectedMember.initials}
                          imageStyle={{ width: '100%', height: '100%' }}
                          textStyle={styles.selectedAvatarText}
                        />
                      </View>

                      <View style={styles.selectedMemberInfo}>
                        <Text style={styles.selectedMemberName} numberOfLines={1}>
                          {selectedMember.fullName}
                        </Text>
                        <Text style={styles.selectedMemberSub} numberOfLines={1}>
                          +91 {selectedMember.phone || 'No phone'} • {selectedMember.plan || 'Standard'}
                        </Text>
                        <View style={styles.dueBadgeRow}>
                          {selectedMember.dueAmount > 0 ? (
                            <View style={styles.dueAlertBadge}>
                              <AlertCircle size={12} color="#DC2626" strokeWidth={2.5} />
                              <Text style={styles.dueAlertBadgeText}>
                                {formatRupees(selectedMember.dueAmount)} Due
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.paidBadge}>
                              <Check size={12} color="#16A34A" strokeWidth={3} />
                              <Text style={styles.paidBadgeText}>Fees Cleared</Text>
                            </View>
                          )}
                        </View>
                      </View>

                      <View style={styles.changeActionPill}>
                        <Search size={14} color="#007AFF" strokeWidth={2.5} />
                        <Text style={styles.changeActionText}>Change</Text>
                        <ChevronDown size={14} color="#007AFF" strokeWidth={2.5} />
                      </View>
                    </ScalePressable>
                  ) : null}

                  {/* Quick 1-Tap Suggestions for Pending Members */}
                  {pendingMembers.length > 0 && (
                    <View style={styles.quickSelectContainer}>
                      <Text style={styles.quickSelectHeader}>QUICK SELECT PENDING</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickScroll}>
                        {pendingMembers.slice(0, 5).map((m) => {
                          const isSelected = m.id === selectedMember?.id;
                          return (
                            <ScalePressable
                              key={m.id}
                              onPress={() => handleSelectMember(m)}
                              style={[styles.quickChip, isSelected && styles.quickChipActive]}
                              haptic="light"
                            >
                              <View style={[styles.quickAvatarCircle, isSelected && styles.quickAvatarCircleActive, { overflow: 'hidden' }]}>
                                <MemberAvatar
                                  photoUri={m.photoUri}
                                  initials={m.initials}
                                  imageStyle={{ width: '100%', height: '100%' }}
                                  textStyle={[styles.quickAvatarText, isSelected && styles.quickAvatarTextActive]}
                                />
                              </View>
                              <Text style={[styles.quickChipName, isSelected && styles.quickChipNameActive]}>
                                {m.fullName.split(' ')[0]}
                              </Text>
                              <Text style={[styles.quickChipDue, isSelected && styles.quickChipDueActive]}>
                                {formatRupees(m.dueAmount)}
                              </Text>
                            </ScalePressable>
                          );
                        })}
                        <TouchableOpacity
                          style={styles.moreMembersBtn}
                          onPress={() => {
                            playTaptic('selection');
                            setIsPickerOpen(true);
                          }}
                        >
                          <Text style={styles.moreMembersText}>
                            +{Math.max(0, activeMembers.length - Math.min(5, pendingMembers.length))} More
                          </Text>
                        </TouchableOpacity>
                      </ScrollView>
                    </View>
                  )}

                  {/* 2. CURRENT DUE BALANCE BANNER OR ADVANCE BANNER */}
                  {selectedMember && selectedMember.dueAmount > 0 ? (
                    <View style={styles.dueBanner}>
                      <View>
                        <Text style={styles.dueBannerLabel}>PENDING DUE BALANCE</Text>
                        <Text style={styles.dueBannerAmount}>{formatRupees(selectedMember.dueAmount)}</Text>
                      </View>
                      <ScalePressable
                        style={styles.fillFullBtn}
                        onPress={() => {
                          playTaptic('light');
                          setAmountStr(selectedMember.dueAmount.toString());
                        }}
                        haptic="light"
                      >
                        <Text style={styles.fillFullBtnText}>Pay Full Amount</Text>
                      </ScalePressable>
                    </View>
                  ) : selectedMember ? (
                    <View style={styles.advanceBanner}>
                      <View>
                        <Text style={styles.advanceBannerLabel}>FEES UP TO DATE</Text>
                        <Text style={styles.advanceBannerSub}>
                          Next cycle due:{' '}
                          {selectedMember.nextDueDate
                            ? formatDate(parseFlexibleDate(selectedMember.nextDueDate))
                            : 'Upcoming'}
                        </Text>
                      </View>
                      <ScalePressable
                        style={styles.fillAdvanceBtn}
                        onPress={() => {
                          playTaptic('light');
                          const netFee = Math.max(0, resolveEffectivePlanFee(selectedMember.planFee, 500) - (selectedMember.discount || 0));
                          setAmountStr(netFee.toString());
                        }}
                        haptic="light"
                      >
                        <Text style={styles.fillAdvanceBtnText}>Pay Advance</Text>
                      </ScalePressable>
                    </View>
                  ) : null}

                  {/* 3. AMOUNT RECEIVED (₹) */}
                  <Text style={styles.label}>AMOUNT RECEIVED (₹)</Text>
                  <View style={styles.amountInputRow}>
                    <Text style={styles.rupeePrefix}>₹</Text>
                    <TextInput
                      style={styles.amountInput}
                      keyboardType="decimal-pad"
                      placeholder="Enter amount received in ₹"
                      placeholderTextColor="#94A3B8"
                      value={amountStr}
                      onChangeText={(val) => setAmountStr(sanitizeMoneyInputText(val))}
                    />
                  </View>

                  {/* Quick Amount Suggestion Chips */}
                  <View style={styles.amountChipsRow}>
                    {(() => {
                      const baseFee = Math.max(
                        0,
                        resolveEffectivePlanFee(selectedMember?.planFee, 500) -
                          (selectedMember?.discount || 0)
                      );
                      const chips = [
                        Math.round(baseFee / 2),
                        baseFee,
                        Math.round(baseFee * 1.5),
                      ].filter((v, i, a) => v > 0 && a.indexOf(v) === i);
                      return chips.map((amt) => (
                        <TouchableOpacity
                          key={amt}
                          style={styles.amtChip}
                          onPress={() => {
                            playTaptic('light');
                            setAmountStr(amt.toString());
                          }}
                        >
                          <Text style={styles.amtChipText}>₹{amt}</Text>
                        </TouchableOpacity>
                      ));
                    })()}
                    {selectedMember && selectedMember.dueAmount > 0 ? (
                      <TouchableOpacity
                        style={[styles.amtChip, styles.amtChipHighlight]}
                        onPress={() => {
                          playTaptic('light');
                          setAmountStr(selectedMember.dueAmount.toString());
                        }}
                      >
                        <Text style={styles.amtChipHighlightText}>Clear Due (₹{selectedMember.dueAmount})</Text>
                      </TouchableOpacity>
                    ) : selectedMember ? (
                      <TouchableOpacity
                        style={[styles.amtChip, styles.amtChipAdvance]}
                        onPress={() => {
                          playTaptic('light');
                          const netFee = Math.max(0, resolveEffectivePlanFee(selectedMember.planFee, 500) - (selectedMember.discount || 0));
                          setAmountStr(netFee.toString());
                        }}
                      >
                        <Text style={styles.amtChipAdvanceText}>
                          Pay Advance (₹{Math.max(0, resolveEffectivePlanFee(selectedMember.planFee, 500) - (selectedMember.discount || 0))})
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {/* 4. PAYMENT METHOD */}
                  <Text style={styles.label}>PAYMENT METHOD</Text>
                  <View style={styles.modeRow}>
                    <ScalePressable
                      style={[styles.modeCard, mode === 'UPI' && styles.modeCardSelectedUpi]}
                      onPress={() => {
                        setMode('UPI');
                      }}
                      haptic="selection"
                    >
                      <CreditCard size={20} color={mode === 'UPI' ? '#007AFF' : '#64748B'} strokeWidth={2.2} />
                      <Text style={[styles.modeCardText, mode === 'UPI' && styles.modeCardTextSelectedUpi]}>
                        UPI / Online
                      </Text>
                    </ScalePressable>

                    <ScalePressable
                      style={[styles.modeCard, mode === 'CASH' && styles.modeCardSelectedCash]}
                      onPress={() => {
                        setMode('CASH');
                      }}
                      haptic="selection"
                    >
                      <Banknote size={20} color={mode === 'CASH' ? '#10B981' : '#64748B'} strokeWidth={2.2} />
                      <Text style={[styles.modeCardText, mode === 'CASH' && styles.modeCardTextSelectedCash]}>
                        Cash Desk
                      </Text>
                    </ScalePressable>
                  </View>

                  {/* 5. OPTIONAL NOTE */}
                  <Text style={styles.label}>OPTIONAL RECEIPT NOTE</Text>
                  <TextInput
                    style={styles.noteInput}
                    placeholder="Add receipt note or reference (optional)"
                    placeholderTextColor="#94A3B8"
                    value={note}
                    onChangeText={setNote}
                  />

                  {/* 6. CONFIRM BUTTON */}
                  <ScalePressable
                    style={[styles.submitBtn, isSubmitting && { opacity: 0.6 }]}
                    onPress={handleSubmit}
                    disabled={isSubmitting}
                    haptic="success"
                  >
                    <Check size={20} color="#FFFFFF" strokeWidth={3} />
                    <Text style={styles.submitBtnText}>
                      Confirm &amp; Issue Receipt {amountStr ? `(${formatRupees(Number(amountStr) || 0)})` : ''}
                    </Text>
                  </ScalePressable>
                </ScrollView>
              </>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>

      {/* Royal iOS Alert Dialog */}
      <RoyalAlertDialog
        inline
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        confirmText={alertDialog.confirmText}
        cancelText={alertDialog.cancelText}
        onConfirm={alertDialog.onConfirm}
        onCancel={alertDialog.onCancel}
      />
    </Modal>
  );
};