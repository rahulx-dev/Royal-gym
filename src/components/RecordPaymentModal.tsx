import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  TextInput,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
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
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { RoyalAlertDialog } from './RoyalActionSheet';

interface RecordPaymentModalProps {
  visible: boolean;
  onClose: () => void;
  members: Member[];
  preSelectedMemberId?: string;
  onRecord: (memberId: string, amount: number, mode: PaymentMode, note?: string) => void;
}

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
  const [pickerFilter, setPickerFilter] = useState<'PENDING' | 'ALL'>('PENDING');

  const activeMembers = useMemo(() => {
    return members.filter((m) => !m.isArchived);
  }, [members]);

  const pendingMembers = useMemo(() => {
    return activeMembers.filter((m) => m.dueAmount > 0);
  }, [activeMembers]);

  const handleModalShow = () => {
    const targetId =
      preSelectedMemberId ||
      activeMembers.find((x) => x.dueAmount > 0)?.id ||
      activeMembers[0]?.id ||
      '';
    setSelectedMemberId(targetId);
    const m = activeMembers.find((x) => x.id === targetId);
    if (m && m.dueAmount > 0) {
      setAmountStr(m.dueAmount.toString());
    } else {
      setAmountStr('');
    }
    setSearchQuery('');
    setPickerFilter('PENDING');
    setIsPickerOpen(false);
  };

  const selectedMember = useMemo(() => {
    return activeMembers.find((m) => m.id === selectedMemberId) || activeMembers[0];
  }, [activeMembers, selectedMemberId]);

  const filteredMembers = useMemo(() => {
    const baseList = pickerFilter === 'PENDING' ? pendingMembers : activeMembers;
    if (!searchQuery.trim()) return baseList;
    const q = searchQuery.toLowerCase().trim();
    return baseList.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
    );
  }, [activeMembers, pendingMembers, pickerFilter, searchQuery]);

  const handleSelectMember = (member: Member) => {
    playTaptic('selection');
    setSelectedMemberId(member.id);
    if (member.dueAmount > 0) {
      setAmountStr(member.dueAmount.toString());
    } else {
      setAmountStr(String(member.planFee || 500));
    }
    setIsPickerOpen(false);
    setSearchQuery('');
  };

  const proceedRecord = (amount: number) => {
    if (!selectedMember) return;
    playTaptic('success');
    onRecord(selectedMember.id, amount, mode, note.trim() || undefined);
    onClose();
    setAmountStr('');
    setNote('');
  };

  const handleSubmit = () => {
    const amount = Number(amountStr);
    if (!selectedMember) {
      setAlertDialog({
        visible: true,
        title: 'Select Member',
        message: 'Please select a member to record fee payment.',
        onConfirm: () => setAlertDialog((prev) => ({ ...prev, visible: false })),
      });
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Amount',
        message: 'Please enter a valid payment amount greater than ₹0.',
        onConfirm: () => setAlertDialog((prev) => ({ ...prev, visible: false })),
      });
      return;
    }

    const memberDue = selectedMember.dueAmount ?? 0;
    if (memberDue > 0 && amount > memberDue) {
      setAlertDialog({
        visible: true,
        title: 'Overpayment Confirmation',
        message: `Entered amount (${formatRupees(amount)}) exceeds the current pending due (${formatRupees(
          memberDue
        )}). The extra ${formatRupees(amount - memberDue)} will be recorded as advance payment.\n\nDo you want to proceed?`,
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
      onShow={handleModalShow}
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

                {/* Segmented Filter Tabs */}
                <View style={styles.pickerFilterTrack}>
                  <TouchableOpacity
                    style={[styles.pickerFilterTab, pickerFilter === 'PENDING' && styles.pickerFilterTabActive]}
                    onPress={() => {
                      playTaptic('selection');
                      setPickerFilter('PENDING');
                    }}
                  >
                    <Text
                      style={[
                        styles.pickerFilterText,
                        pickerFilter === 'PENDING' && styles.pickerFilterTextActiveRed,
                      ]}
                    >
                      Pending Dues ({pendingMembers.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.pickerFilterTab, pickerFilter === 'ALL' && styles.pickerFilterTabActive]}
                    onPress={() => {
                      playTaptic('selection');
                      setPickerFilter('ALL');
                    }}
                  >
                    <Text
                      style={[
                        styles.pickerFilterText,
                        pickerFilter === 'ALL' && styles.pickerFilterTextActiveBlue,
                      ]}
                    >
                      All Active ({activeMembers.length})
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Virtualized Member List */}
                <FlatList
                  data={filteredMembers}
                  keyExtractor={(item) => item.id}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  initialNumToRender={15}
                  maxToRenderPerBatch={15}
                  windowSize={5}
                  contentContainerStyle={styles.pickerListContent}
                  ListEmptyComponent={
                    <View style={styles.emptyState}>
                      <User size={36} color="#CBD5E1" />
                      <Text style={styles.emptyStateTitle}>No members found</Text>
                      <Text style={styles.emptyStateSub}>Try searching with a different name or number</Text>
                    </View>
                  }
                  renderItem={({ item: m }) => {
                    const isSelected = m.id === selectedMember?.id;
                    return (
                      <ScalePressable
                        style={[styles.memberRowItem, isSelected && styles.memberRowItemSelected]}
                        onPress={() => handleSelectMember(m)}
                        haptic="light"
                      >
                        <View style={[styles.rowAvatar, isSelected && styles.rowAvatarSelected]}>
                          <Text style={[styles.rowAvatarText, isSelected && styles.rowAvatarTextSelected]}>
                            {m.initials}
                          </Text>
                        </View>

                        <View style={styles.rowMemberInfo}>
                          <Text style={styles.rowMemberName} numberOfLines={1}>
                            {m.fullName}
                          </Text>
                          <Text style={styles.rowMemberSub}>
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
                  }}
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
                      <View style={styles.selectedAvatar}>
                        <Text style={styles.selectedAvatarText}>{selectedMember.initials}</Text>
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
                              <View style={[styles.quickAvatarCircle, isSelected && styles.quickAvatarCircleActive]}>
                                <Text style={[styles.quickAvatarText, isSelected && styles.quickAvatarTextActive]}>
                                  {m.initials}
                                </Text>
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

                  {/* 2. CURRENT DUE BALANCE BANNER & PAY FULL SHORTCUT */}
                  {selectedMember && selectedMember.dueAmount > 0 && (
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
                  )}

                  {/* 3. AMOUNT RECEIVED (₹) */}
                  <Text style={styles.label}>AMOUNT RECEIVED (₹)</Text>
                  <View style={styles.amountInputRow}>
                    <Text style={styles.rupeePrefix}>₹</Text>
                    <TextInput
                      style={styles.amountInput}
                      keyboardType="numeric"
                      placeholder="500"
                      placeholderTextColor="#94A3B8"
                      value={amountStr}
                      onChangeText={(val) => setAmountStr(val.replace(/[^0-9]/g, ''))}
                    />
                  </View>

                  {/* Quick Amount Suggestion Chips */}
                  <View style={styles.amountChipsRow}>
                    {[500, 1000, 1500].map((amt) => (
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
                    ))}
                    {selectedMember && selectedMember.dueAmount > 0 && (
                      <TouchableOpacity
                        style={[styles.amtChip, styles.amtChipHighlight]}
                        onPress={() => {
                          playTaptic('light');
                          setAmountStr(selectedMember.dueAmount.toString());
                        }}
                      >
                        <Text style={styles.amtChipHighlightText}>Clear Due (₹{selectedMember.dueAmount})</Text>
                      </TouchableOpacity>
                    )}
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
                    placeholder="e.g. Paid for current cycle"
                    placeholderTextColor="#94A3B8"
                    value={note}
                    onChangeText={setNote}
                  />

                  {/* 6. CONFIRM BUTTON */}
                  <ScalePressable style={styles.submitBtn} onPress={handleSubmit} haptic="success">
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

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
    maxHeight: '92%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* Section Header */
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.8,
  },
  searchAllLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#007AFF',
  },

  /* Selected Member Card */
  selectedMemberCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
    marginBottom: 12,
  },
  selectedAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#D2E9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  selectedAvatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#007AFF',
  },
  selectedMemberInfo: {
    flex: 1,
    paddingRight: 8,
  },
  selectedMemberName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  selectedMemberSub: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 4,
  },
  dueBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dueAlertBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  dueAlertBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  paidBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  changeActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  changeActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#007AFF',
  },

  /* Quick Suggestions */
  quickSelectContainer: {
    marginBottom: 14,
  },
  quickSelectHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: 6,
    marginLeft: 2,
  },
  quickScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  quickChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#007AFF',
  },
  quickAvatarCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickAvatarCircleActive: {
    backgroundColor: '#007AFF',
  },
  quickAvatarText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  quickAvatarTextActive: {
    color: '#FFFFFF',
  },
  quickChipName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  quickChipNameActive: {
    color: '#007AFF',
    fontWeight: '700',
  },
  quickChipDue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EF4444',
  },
  quickChipDueActive: {
    color: '#007AFF',
  },
  moreMembersBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  moreMembersText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },

  /* Due Banner */
  dueBanner: {
    backgroundColor: '#FFF1F2',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  dueBannerLabel: {
    fontSize: 11,
    color: '#9F1239',
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  dueBannerAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: '#BE123C',
    marginTop: 2,
  },
  fillFullBtn: {
    backgroundColor: '#E11D48',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  fillFullBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  /* Amount Input */
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingHorizontal: 18,
    marginTop: 6,
  },
  rupeePrefix: {
    fontSize: 26,
    fontWeight: '800',
    color: '#64748B',
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    paddingVertical: 14,
  },
  amountChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
    marginBottom: 14,
  },
  amtChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  amtChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  amtChipHighlight: {
    backgroundColor: '#DEF7EC',
  },
  amtChipHighlightText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },

  /* Mode Row */
  modeRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
    marginBottom: 14,
  },
  modeCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  modeCardSelectedUpi: {
    borderColor: '#007AFF',
    backgroundColor: '#EFF6FF',
  },
  modeCardSelectedCash: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  modeCardText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#64748B',
  },
  modeCardTextSelectedUpi: {
    color: '#007AFF',
  },
  modeCardTextSelectedCash: {
    color: '#10B981',
  },

  /* Note Input */
  noteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#0F172A',
    marginTop: 6,
  },

  /* Submit Button */
  submitBtn: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 18,
    marginTop: 22,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },

  /* ====================================================
     IN-SHEET SEARCHABLE MEMBER PICKER STYLES
     ==================================================== */
  pickerInlineContainer: {
    maxHeight: 540,
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  pickerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  pickerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
  },
  pickerFilterTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    marginBottom: 12,
  },
  pickerFilterTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  pickerFilterTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  pickerFilterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  pickerFilterTextActiveRed: {
    color: '#DC2626',
    fontWeight: '700',
  },
  pickerFilterTextActiveBlue: {
    color: '#007AFF',
    fontWeight: '700',
  },
  pickerListContent: {
    paddingBottom: 20,
  },
  memberRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    marginBottom: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  memberRowItemSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: '#007AFF',
  },
  rowAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  rowAvatarSelected: {
    backgroundColor: '#007AFF',
  },
  rowAvatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
  },
  rowAvatarTextSelected: {
    color: '#FFFFFF',
  },
  rowMemberInfo: {
    flex: 1,
    paddingRight: 8,
  },
  rowMemberName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  rowMemberSub: {
    fontSize: 12.5,
    color: '#64748B',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowDueBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rowDueText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  rowPaidBadge: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rowPaidText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  checkIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#475569',
  },
  emptyStateSub: {
    fontSize: 13,
    color: '#94A3B8',
  },
});