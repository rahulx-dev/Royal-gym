import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  TextInput,
  Platform,
} from 'react-native';
import {
  Calendar as CalendarIcon,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react-native';
import { formatDate } from '../utils/format';
import { parseFlexibleDate } from '../utils/migrations';
import { playTaptic } from '../utils/haptics';

export interface DatePickerSheetProps {
  visible: boolean;
  initialDate?: Date | string;
  onClose: () => void;
  onSelectDate: (date: Date, formattedDate: string) => void;
  title?: string;
  subtitle?: string;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const LONG_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getRelativeDateLabel(date: Date): string {
  const today = new Date();
  const todayZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const targetZero = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffTime = todayZero.getTime() - targetZero.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays === -1) return 'Tomorrow';
  if (diffDays > 1) {
    if (diffDays < 30) return `${diffDays} days ago`;
    const months = Math.floor(diffDays / 30);
    if (months < 12) return `~${months} month${months > 1 ? 's' : ''} ago`;
    const years = Math.floor(diffDays / 365);
    return `~${years} year${years > 1 ? 's' : ''} ago`;
  }
  return `In ${Math.abs(diffDays)} days`;
}

function resolveInitialDate(initialDate?: Date | string): Date {
  if (initialDate instanceof Date && !isNaN(initialDate.getTime())) {
    return initialDate;
  }
  if (typeof initialDate === 'string') {
    const parsed = parseFlexibleDate(initialDate);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

const DatePickerSheetContent: React.FC<DatePickerSheetProps> = ({
  initialDate,
  onClose,
  onSelectDate,
  title = 'Select Joining Date',
  subtitle = 'Set the exact date when this member joined the gym',
}) => {
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();

  // Initialize state once per modal opening
  const initial = useMemo(() => resolveInitialDate(initialDate), [initialDate]);

  const [selectedYear, setSelectedYear] = useState<number>(() => initial.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(() => initial.getMonth());
  const [selectedDay, setSelectedDay] = useState<number>(() => initial.getDate());
  const [manualInput, setManualInput] = useState<string>(() => {
    const dd = String(initial.getDate()).padStart(2, '0');
    const mm = String(initial.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${initial.getFullYear()}`;
  });

  // Joining dates cannot be in the future.
  const availableYears = useMemo(() => {
    const start = Math.min(2018, currentYear - 6);
    const end = currentYear;
    const years: number[] = [];
    for (let y = start; y <= end; y++) {
      years.push(y);
    }
    return years;
  }, [currentYear]);

  // Number of days in currently selected year & month
  const daysInCurrentMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth + 1, 0).getDate();
  }, [selectedYear, selectedMonth]);

  // Safely clamp day during render
  const effectiveDay = Math.min(selectedDay, daysInCurrentMonth);

  // First day of month offset (0 for Sunday)
  const firstDayOfWeek = useMemo(() => {
    return new Date(selectedYear, selectedMonth, 1).getDay();
  }, [selectedYear, selectedMonth]);

  // Active Date Object
  const activeDate = useMemo(() => {
    return new Date(selectedYear, selectedMonth, effectiveDay);
  }, [selectedYear, selectedMonth, effectiveDay]);

  const activeDateFormatted = useMemo(() => {
    return `${formatDate(activeDate)} ${activeDate.getFullYear()}`;
  }, [activeDate]);

  const weekdayName = useMemo(() => {
    return LONG_WEEKDAYS[activeDate.getDay()] || 'Monday';
  }, [activeDate]);

  const relativeLabel = useMemo(() => {
    return getRelativeDateLabel(activeDate);
  }, [activeDate]);

  // Handlers
  const handleSelectDay = (day: number) => {
    playTaptic('selection');
    if (isFutureDate(selectedYear, selectedMonth, day)) return;
    setSelectedDay(day);
    const dd = String(day).padStart(2, '0');
    const mm = String(selectedMonth + 1).padStart(2, '0');
    setManualInput(`${dd}/${mm}/${selectedYear}`);
  };

  const isFutureDate = (year: number, month: number, day: number) =>
    new Date(year, month, day).getTime() > new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

  const handleSelectMonth = (monthIdx: number) => {
    playTaptic('selection');
    if (selectedYear === currentYear && monthIdx > today.getMonth()) return;
    setSelectedMonth(monthIdx);
    const maxDays = new Date(selectedYear, monthIdx + 1, 0).getDate();
    const clampedDay = Math.min(selectedDay, maxDays);
    setSelectedDay(clampedDay);
    const dd = String(clampedDay).padStart(2, '0');
    const mm = String(monthIdx + 1).padStart(2, '0');
    setManualInput(`${dd}/${mm}/${selectedYear}`);
  };

  const handleSelectYear = (year: number) => {
    playTaptic('selection');
    if (year > currentYear) return;
    setSelectedYear(year);
    const maxDays = new Date(year, selectedMonth + 1, 0).getDate();
    const clampedDay = Math.min(selectedDay, maxDays);
    setSelectedDay(clampedDay);
    const dd = String(clampedDay).padStart(2, '0');
    const mm = String(selectedMonth + 1).padStart(2, '0');
    setManualInput(`${dd}/${mm}/${year}`);
  };

  const handlePrevMonth = () => {
    playTaptic('selection');
    if (selectedMonth === 0) {
      setSelectedYear((y) => y - 1);
      setSelectedMonth(11);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    playTaptic('selection');
    let nextYear = selectedYear;
    let nextMonth = selectedMonth + 1;
    if (selectedMonth === 11) {
      if (selectedYear >= currentYear) return;
      nextYear = selectedYear + 1;
      nextMonth = 0;
    } else if (selectedYear === currentYear && nextMonth > today.getMonth()) {
      return;
    }
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
    if (nextYear === currentYear && nextMonth === today.getMonth() && selectedDay > today.getDate()) {
      setSelectedDay(today.getDate());
      const dd = String(today.getDate()).padStart(2, '0');
      const mm = String(nextMonth + 1).padStart(2, '0');
      setManualInput(`${dd}/${mm}/${nextYear}`);
    }
  };

  // Preset Handlers
  const applyPreset = (preset: 'today' | 'yesterday' | 'firstOfThisMonth' | 'firstOfLastMonth') => {
    playTaptic('selection');
    const d = new Date();
    if (preset === 'yesterday') {
      d.setDate(d.getDate() - 1);
    } else if (preset === 'firstOfThisMonth') {
      d.setDate(1);
    } else if (preset === 'firstOfLastMonth') {
      d.setDate(1);
      d.setMonth(d.getMonth() - 1);
    }
    setSelectedYear(d.getFullYear());
    setSelectedMonth(d.getMonth());
    setSelectedDay(d.getDate());

    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    setManualInput(`${dd}/${mm}/${d.getFullYear()}`);
  };

  // Manual Input Change
  const handleManualInputChange = (text: string) => {
    setManualInput(text);
    const clean = text.replace(/[^0-9]/g, '');
    if (clean.length === 8) {
      const d = parseInt(clean.slice(0, 2), 10);
      const m = parseInt(clean.slice(2, 4), 10) - 1;
      const y = parseInt(clean.slice(4, 8), 10);

      if (y >= 2000 && y <= currentYear + 2 && m >= 0 && m <= 11) {
        const maxD = new Date(y, m + 1, 0).getDate();
        if (d >= 1 && d <= maxD) {
          if (isFutureDate(y, m, d)) return;
          setSelectedYear(y);
          setSelectedMonth(m);
          setSelectedDay(d);
          playTaptic('selection');
        }
      }
    }
  };

  const handleConfirm = () => {
    playTaptic('success');
    onSelectDate(activeDate, activeDateFormatted);
    onClose();
  };

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={styles.sheetContainer} onPress={(e) => e.stopPropagation()}>
        {/* iOS Sheet Drag Handle */}
        <View style={styles.dragHandle} />

        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerIconCircle}>
            <CalendarIcon size={18} color="#007AFF" strokeWidth={2.2} />
          </View>
          <View style={styles.headerTextCol}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Text style={styles.sheetSubtitle}>{subtitle}</Text>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={18} color="#8E8E93" />
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Quick Presets */}
          <View style={styles.presetSection}>
            <Text style={styles.sectionLabel}>QUICK SHORTCUTS</Text>
            <View style={styles.presetRow}>
              <TouchableOpacity
                style={[
                  styles.presetChip,
                  activeDate.toDateString() === today.toDateString() && styles.presetChipActive,
                ]}
                onPress={() => applyPreset('today')}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    activeDate.toDateString() === today.toDateString() &&
                      styles.presetChipTextActive,
                  ]}
                >
                  Today
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.presetChip}
                onPress={() => applyPreset('yesterday')}
              >
                <Text style={styles.presetChipText}>Yesterday</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.presetChip}
                onPress={() => applyPreset('firstOfThisMonth')}
              >
                <Text style={styles.presetChipText}>1st This Mo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.presetChip}
                onPress={() => applyPreset('firstOfLastMonth')}
              >
                <Text style={styles.presetChipText}>1st Last Mo</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Live Selection Card */}
          <View style={styles.selectionPreviewCard}>
            <View style={styles.previewTopRow}>
              <Text style={styles.previewDateText}>{activeDateFormatted}</Text>
              <View style={styles.relativePill}>
                <Text style={styles.relativePillText}>{relativeLabel}</Text>
              </View>
            </View>
            <Text style={styles.previewSubtext}>
              {weekdayName} • Joining date used for membership & fee billing
            </Text>
          </View>

          {/* Year Selector (Horizontal Pills) */}
          <View style={styles.pickerSection}>
            <Text style={styles.sectionLabel}>YEAR</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.yearScroll}
            >
              {availableYears.map((yr) => {
                const isSelected = yr === selectedYear;
                return (
                  <TouchableOpacity
                    key={yr}
                    style={[styles.yearChip, isSelected && styles.yearChipActive]}
                    onPress={() => handleSelectYear(yr)}
                  >
                    <Text style={[styles.yearChipText, isSelected && styles.yearChipTextActive]}>
                      {yr}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Month Selector (Grid) with Previous/Next Arrows */}
          <View style={styles.pickerSection}>
            <View style={styles.monthHeaderRow}>
              <Text style={styles.sectionLabel}>
                MONTH ({MONTH_NAMES[selectedMonth]} {selectedYear})
              </Text>
              <View style={styles.arrowRow}>
                <TouchableOpacity
                  style={styles.arrowBtn}
                  onPress={handlePrevMonth}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <ChevronLeft size={18} color="#007AFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.arrowBtn}
                  onPress={handleNextMonth}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <ChevronRight size={18} color="#007AFF" />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.monthGrid}>
              {MONTH_NAMES.map((mName, idx) => {
                const isSelected = idx === selectedMonth;
                return (
                  <TouchableOpacity
                    key={mName}
                    style={[styles.monthChip, isSelected && styles.monthChipActive]}
                    onPress={() => handleSelectMonth(idx)}
                  >
                    <Text
                      style={[styles.monthChipText, isSelected && styles.monthChipTextActive]}
                    >
                      {mName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Day Selector (Calendar Grid) */}
          <View style={styles.pickerSection}>
            <Text style={styles.sectionLabel}>
              DAY ({effectiveDay} {MONTH_NAMES[selectedMonth]})
            </Text>

            {/* Day of week headers */}
            <View style={styles.weekdayRow}>
              {WEEKDAY_NAMES.map((w, idx) => (
                <Text key={`${w}-${idx}`} style={styles.weekdayText}>
                  {w}
                </Text>
              ))}
            </View>

            {/* Day numbers */}
            <View style={styles.daysGrid}>
              {/* Empty padding for month start */}
              {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                <View key={`empty-${idx}`} style={styles.dayCellEmpty} />
              ))}

              {/* Actual day cells */}
              {Array.from({ length: daysInCurrentMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const isSelected = dayNum === effectiveDay;
                const disabled = isFutureDate(selectedYear, selectedMonth, dayNum);
                const isToday =
                  dayNum === today.getDate() &&
                  selectedMonth === today.getMonth() &&
                  selectedYear === today.getFullYear();

                return (
                  <TouchableOpacity
                    key={`day-${dayNum}`}
                    style={[
                      styles.dayCell,
                      isSelected && styles.dayCellActive,
                      isToday && !isSelected && styles.dayCellToday,
                      disabled && { opacity: 0.3 },
                    ]}
                    onPress={() => handleSelectDay(dayNum)}
                    disabled={disabled}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        isSelected && styles.dayTextActive,
                        isToday && !isSelected && styles.dayTextToday,
                      ]}
                    >
                      {dayNum}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Direct Input (Fallback) */}
          <View style={styles.manualInputSection}>
            <Text style={styles.manualInputLabel}>OR ENTER DATE (DD/MM/YYYY)</Text>
            <View style={styles.manualInputRow}>
              <TextInput
                style={styles.manualTextInput}
                value={manualInput}
                onChangeText={handleManualInputChange}
                placeholder="DD/MM/YYYY"
                placeholderTextColor="#8E8E93"
                keyboardType="numeric"
                maxLength={10}
              />
            </View>
          </View>
        </ScrollView>

        {/* Bottom Confirmation Action */}
        <View style={styles.bottomBar}>
          <TouchableOpacity style={styles.confirmButton} onPress={handleConfirm} activeOpacity={0.8}>
            <Check size={18} color="#FFFFFF" strokeWidth={2.8} />
            <Text style={styles.confirmButtonText}>
              Confirm Joining Date ({activeDateFormatted})
            </Text>
          </TouchableOpacity>
        </View>
      </Pressable>
    </Pressable>
  );
};

export const DatePickerSheet: React.FC<DatePickerSheetProps> = (props) => {
  if (!props.visible) return null;

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      onRequestClose={props.onClose}
    >
      <DatePickerSheetContent {...props} />
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 10,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D1D6',
    alignSelf: 'center',
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  headerIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF5FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTextCol: {
    flex: 1,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F2F2F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#636366',
    letterSpacing: 0.7,
    marginBottom: 8,
  },

  /* Presets */
  presetSection: {
    marginBottom: 14,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#F2F2F7',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  presetChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  presetChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Selection Preview Card */
  selectionPreviewCard: {
    backgroundColor: '#F8F9FA',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  previewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  previewDateText: {
    fontSize: 19,
    fontWeight: '800',
    color: '#111827',
    letterSpacing: -0.4,
  },
  relativePill: {
    backgroundColor: '#EBF5FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#B9DAFF',
  },
  relativePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#007AFF',
  },
  previewSubtext: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },

  /* Year Selector */
  pickerSection: {
    marginBottom: 16,
  },
  yearScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  yearChip: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F2F2F7',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  yearChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  yearChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  yearChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  /* Month Selector */
  monthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrowRow: {
    flexDirection: 'row',
    gap: 8,
  },
  arrowBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F2F2F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  monthChip: {
    width: '23.5%',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F2F2F7',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  monthChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  monthChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  /* Day Selector Grid */
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
    marginBottom: 6,
  },
  weekdayText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: '#8E8E93',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellEmpty: {
    width: '14.28%',
    height: 38,
  },
  dayCell: {
    width: '14.28%',
    height: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 19,
    marginVertical: 1,
  },
  dayCellActive: {
    backgroundColor: '#007AFF',
  },
  dayCellToday: {
    borderWidth: 1.5,
    borderColor: '#007AFF',
  },
  dayText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  dayTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  dayTextToday: {
    color: '#007AFF',
    fontWeight: '700',
  },

  /* Manual Input */
  manualInputSection: {
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA',
  },
  manualInputLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#8E8E93',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  manualInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  manualTextInput: {
    flex: 1,
    height: 44,
    backgroundColor: '#F2F2F7',
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '600',
    color: '#1C1C1E',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },

  /* Bottom Bar */
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA',
    backgroundColor: '#FFFFFF',
  },
  confirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
