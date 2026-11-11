import { StyleSheet } from 'react-native';
import { Colors } from '../constants/colors';

export const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Colors.overlay.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
    maxHeight: '92%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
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
    backgroundColor: Colors.status.infoSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surface.muted,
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
    color: Colors.text.muted,
    letterSpacing: 0.8,
  },
  searchAllLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#007AFF',
  },

  /* Selected Member Card */
  selectedMemberCard: {
    backgroundColor: Colors.surface.input,
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.surface.inputBorder,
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
    color: Colors.text.primary,
    marginBottom: 2,
  },
  selectedMemberSub: {
    fontSize: 13,
    color: Colors.text.muted,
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
    backgroundColor: Colors.status.dangerLight,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  dueAlertBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.status.danger,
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
    color: Colors.status.successDark,
  },
  changeActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.status.infoSubtle,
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
    color: Colors.text.tertiary,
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
    backgroundColor: Colors.surface.muted,
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  quickChipActive: {
    backgroundColor: Colors.status.infoSubtle,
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
    color: Colors.text.inverse,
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
    backgroundColor: Colors.surface.input,
    borderWidth: 1,
    borderColor: Colors.surface.inputBorder,
  },
  moreMembersText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.text.muted,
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
    color: Colors.text.inverse,
    fontSize: 13,
    fontWeight: '700',
  },

  /* Advance Banner */
  advanceBanner: {
    backgroundColor: '#F0FDF4',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  advanceBannerLabel: {
    fontSize: 11,
    color: '#166534',
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  advanceBannerSub: {
    fontSize: 13,
    fontWeight: '600',
    color: '#15803D',
    marginTop: 2,
  },
  fillAdvanceBtn: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  fillAdvanceBtnText: {
    color: Colors.text.inverse,
    fontSize: 13,
    fontWeight: '700',
  },
  amtChipAdvance: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  amtChipAdvanceText: {
    color: '#15803D',
    fontWeight: '700',
  },

  /* Amount Input */
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface.input,
    borderWidth: 1.5,
    borderColor: Colors.surface.inputBorder,
    borderRadius: 18,
    paddingHorizontal: 18,
    marginTop: 6,
  },
  rupeePrefix: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.text.muted,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 26,
    fontWeight: '800',
    color: Colors.text.primary,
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
    backgroundColor: Colors.surface.muted,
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
    color: Colors.status.successDark,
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
    backgroundColor: Colors.surface.input,
    borderWidth: 1.5,
    borderColor: Colors.surface.inputBorder,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  modeCardSelectedUpi: {
    borderColor: '#007AFF',
    backgroundColor: Colors.status.infoSubtle,
  },
  modeCardSelectedCash: {
    borderColor: Colors.status.success,
    backgroundColor: Colors.status.successSubtle,
  },
  modeCardText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: Colors.text.muted,
  },
  modeCardTextSelectedUpi: {
    color: '#007AFF',
  },
  modeCardTextSelectedCash: {
    color: Colors.status.success,
  },

  /* Note Input */
  noteInput: {
    backgroundColor: Colors.surface.input,
    borderWidth: 1,
    borderColor: Colors.surface.inputBorder,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: Colors.text.primary,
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
    color: Colors.text.inverse,
    fontSize: 17,
    fontWeight: '700',
  },

  /* Searchable Member Picker */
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
    color: Colors.text.primary,
  },
  pickerSubtitle: {
    fontSize: 13,
    color: Colors.text.muted,
    marginTop: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface.muted,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.text.primary,
  },
  pickerFilterTrack: {
    flexDirection: 'row',
    backgroundColor: Colors.surface.muted,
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
    backgroundColor: Colors.surface.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  pickerFilterText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text.muted,
  },
  pickerFilterTextActiveRed: {
    color: Colors.status.danger,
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
    backgroundColor: Colors.surface.input,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  memberRowItemSelected: {
    backgroundColor: Colors.status.infoSubtle,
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
    color: Colors.text.inverse,
  },
  rowMemberInfo: {
    flex: 1,
    paddingRight: 8,
  },
  rowMemberName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text.primary,
    marginBottom: 2,
  },
  rowMemberSub: {
    fontSize: 12.5,
    color: Colors.text.muted,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowDueBadge: {
    backgroundColor: Colors.status.dangerLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rowDueText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.status.danger,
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
    color: Colors.status.successDark,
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
    color: Colors.text.tertiary,
  },
});

export default styles;
