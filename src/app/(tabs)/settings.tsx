import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Switch,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Building2,
  MapPin,
  User,
  Phone,
  RotateCcw,
  CheckCircle2,
  Activity,
  ChevronRight,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { playTaptic } from '../../utils/haptics';

export default function SettingsScreen() {
  const { settings, updateSettings, resetToSampleData } = useGym();

  const [gymName, setGymName] = useState(settings.gymName);
  const [location, setLocation] = useState(settings.location);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [phone, setPhone] = useState(settings.phone);
  const [monthlyFee, setMonthlyFee] = useState(settings.monthlyFee.toString());
  const [quarterlyFee, setQuarterlyFee] = useState(settings.quarterlyFee.toString());
  const [admissionFee, setAdmissionFee] = useState(settings.admissionFee.toString());
  const [absentPolicy, setAbsentPolicy] = useState(settings.absentMonthPolicy);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = () => {
    playTaptic('success');
    updateSettings({
      gymName: gymName.trim() || 'Royal Gym',
      location: location.trim() || 'Chandankiyari bokaro jharkhand',
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      monthlyFee: Number(monthlyFee) || 500,
      quarterlyFee: Number(quarterlyFee) || 1400,
      admissionFee: Number(admissionFee) || 800,
      absentMonthPolicy: absentPolicy,
    });

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleReset = () => {
    Alert.alert(
      'Reset Gym Data',
      'This will reset members and payments back to the initial sample records. Are you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            playTaptic('warning');
            resetToSampleData();
            Alert.alert('Success', 'Gym data has been reset to sample records.');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.screenWrapper}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Settings</Text>
          <ScalePressable style={styles.saveBtn} onPress={handleSave} haptic="success">
            <Text style={styles.saveBtnText}>Save</Text>
          </ScalePressable>
        </View>

        {savedSuccess && (
          <View style={styles.successBanner}>
            <CheckCircle2 size={16} color="#16A34A" />
            <Text style={styles.successBannerText}>Settings saved successfully!</Text>
          </View>
        )}

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* Gym Profile Summary Card (Apple Inset Grouped) */}
          <View style={styles.profileSummaryCard}>
            <View style={styles.gymAvatar}>
              <Text style={styles.gymAvatarText}>👑</Text>
            </View>
            <View style={styles.profileDetails}>
              <Text style={styles.gymTitle}>{gymName || 'Royal Gym'}</Text>
              <Text style={styles.gymSubtitle} numberOfLines={1}>
                {location || 'Chandankiyari bokaro jharkhand'}
              </Text>
              <View style={styles.ownerBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.ownerBadgeText}>Active Club</Text>
              </View>
            </View>
          </View>

          {/* Sentry Telemetry Card */}
          <View style={styles.sentryCard}>
            <View style={styles.sentryRow}>
              <View style={styles.sentryIconCircle}>
                <Activity size={17} color="#9333EA" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sentryTitle}>Sentry Monitoring Active</Text>
                <Text style={styles.sentrySub}>
                  Org: <Text style={styles.boldText}>arise-r1</Text> • Project:{' '}
                  <Text style={styles.boldText}>royal-gym</Text>
                </Text>
              </View>
              <View style={styles.activeDot} />
            </View>
          </View>

          {/* Section: Gym Preferences */}
          <Text style={styles.sectionHeader}>GYM PREFERENCES</Text>
          <View style={styles.insetCard}>
            <View style={styles.inputRow}>
              <View style={styles.rowLabelGroup}>
                <Building2 size={15} color="#64748B" />
                <Text style={styles.rowLabel}>Gym Name</Text>
              </View>
              <TextInput
                style={styles.rowInput}
                value={gymName}
                onChangeText={setGymName}
                placeholder="Royal Gym"
                placeholderTextColor="#94A3B8"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <View style={styles.rowLabelGroup}>
                <MapPin size={15} color="#64748B" />
                <Text style={styles.rowLabel}>Location</Text>
              </View>
              <TextInput
                style={styles.rowInput}
                value={location}
                onChangeText={setLocation}
                placeholder="Chandankiyari bokaro"
                placeholderTextColor="#94A3B8"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <View style={styles.rowLabelGroup}>
                <User size={15} color="#64748B" />
                <Text style={styles.rowLabel}>Owner</Text>
              </View>
              <TextInput
                style={styles.rowInput}
                value={ownerName}
                onChangeText={setOwnerName}
                placeholder="Gym Owner"
                placeholderTextColor="#94A3B8"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <View style={styles.rowLabelGroup}>
                <Phone size={15} color="#64748B" />
                <Text style={styles.rowLabel}>WhatsApp/Call</Text>
              </View>
              <TextInput
                style={styles.rowInput}
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone number"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
              />
            </View>
          </View>

          {/* Section: Fee Structure */}
          <Text style={styles.sectionHeader}>FEE STRUCTURE (INR)</Text>
          <View style={styles.insetCard}>
            <View style={styles.inputRow}>
              <Text style={styles.rowLabel}>Monthly Fee</Text>
              <TextInput
                style={styles.feeInput}
                value={monthlyFee}
                onChangeText={setMonthlyFee}
                keyboardType="numeric"
                placeholder="500"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <Text style={styles.rowLabel}>Quarterly Fee</Text>
              <TextInput
                style={styles.feeInput}
                value={quarterlyFee}
                onChangeText={setQuarterlyFee}
                keyboardType="numeric"
                placeholder="1400"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <Text style={styles.rowLabel}>Admission Fee</Text>
              <TextInput
                style={styles.feeInput}
                value={admissionFee}
                onChangeText={setAdmissionFee}
                keyboardType="numeric"
                placeholder="800"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.inputRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.rowLabel}>Absent Month Policy</Text>
                <Text style={styles.subtext}>Charge ₹10 maintaining fee if absent full month</Text>
              </View>
              <Switch
                value={absentPolicy}
                onValueChange={setAbsentPolicy}
                trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
              />
            </View>
          </View>

          {/* Section: Data & Backup */}
          <Text style={styles.sectionHeader}>DATA & BACKUP</Text>
          <View style={styles.insetCard}>
            <ScalePressable style={styles.actionRow} onPress={handleReset} haptic="warning">
              <View style={styles.rowLabelGroup}>
                <RotateCcw size={15} color="#DC2626" />
                <Text style={[styles.rowLabel, { color: '#DC2626' }]}>Reset Sample Data</Text>
              </View>
              <ChevronRight size={16} color="#CBD5E1" />
            </ScalePressable>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F3F4F8',
  },
  screenWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: '#1C1C1E',
  },
  saveBtn: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 14,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  successBanner: {
    backgroundColor: '#DCFCE7',
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#16A34A',
  },
  scrollContent: {
    paddingBottom: 96,
  },

  /* Profile Summary Card */
  profileSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 1,
  },
  gymAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gymAvatarText: {
    fontSize: 22,
  },
  profileDetails: {
    flex: 1,
  },
  gymTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#1C1C1E',
  },
  gymSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 1,
  },
  ownerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  ownerBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#10B981',
  },

  /* Sentry Card */
  sentryCard: {
    backgroundColor: '#FAF5FF',
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#F3E8FF',
  },
  sentryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sentryIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3E8FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sentryTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B21A8',
  },
  sentrySub: {
    fontSize: 11,
    color: '#7E22CE',
  },
  boldText: {
    fontWeight: '700',
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },

  /* Inset Sections */
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#8E8E93',
    marginBottom: 6,
    marginLeft: 6,
    textTransform: 'uppercase',
  },
  insetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1C1C1E',
  },
  rowInput: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
    textAlign: 'right',
    flex: 1,
    marginLeft: 12,
  },
  feeInput: {
    fontSize: 15,
    fontWeight: '700',
    color: '#007AFF',
    textAlign: 'right',
  },
  subtext: {
    fontSize: 11,
    color: '#8E8E93',
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 14,
  },
});
