import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Building2,
  MapPin,
  User,
  Phone,
  Shield,
  Cloud,
  Download,
  RotateCcw,
  CheckCircle2,
  Activity,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Settings</Text>
            <Text style={styles.headerSubtitle}>Gym profile, policies & backup</Text>
          </View>
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
            <Text style={styles.saveBtnText}>Save</Text>
          </TouchableOpacity>
        </View>

        {savedSuccess && (
          <View style={styles.successBanner}>
            <CheckCircle2 size={16} color="#10B981" />
            <Text style={styles.successBannerText}>Settings saved successfully!</Text>
          </View>
        )}

        {/* Sentry Telemetry Card */}
        <View style={styles.sentryCard}>
          <View style={styles.sentryRow}>
            <View style={styles.sentryIconCircle}>
              <Activity size={18} color="#9333EA" />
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

        {/* Gym Identity Section */}
        <Text style={styles.sectionHeader}>GYM PROFILE</Text>
        <View style={styles.card}>
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Building2 size={14} color="#64748B" />
              <Text style={styles.label}>GYM NAME</Text>
            </View>
            <TextInput
              style={styles.input}
              value={gymName}
              onChangeText={setGymName}
              placeholder="Royal Gym"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <MapPin size={14} color="#64748B" />
              <Text style={styles.label}>LOCATION</Text>
            </View>
            <TextInput
              style={styles.input}
              value={location}
              onChangeText={setLocation}
              placeholder="Chandankiyari bokaro jharkhand"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <User size={14} color="#64748B" />
              <Text style={styles.label}>OWNER NAME</Text>
            </View>
            <TextInput
              style={styles.input}
              value={ownerName}
              onChangeText={setOwnerName}
              placeholder="Gym Admin"
            />
          </View>
        </View>

        {/* Fee Policies Section */}
        <Text style={styles.sectionHeader}>FEE STRUCTURE</Text>
        <View style={styles.card}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>MONTHLY FEE (₹)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={monthlyFee}
              onChangeText={setMonthlyFee}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.inputGroup}>
            <Text style={styles.label}>QUARTERLY FEE (₹)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={quarterlyFee}
              onChangeText={setQuarterlyFee}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.inputGroup}>
            <Text style={styles.label}>ADMISSION FEE (₹)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={admissionFee}
              onChangeText={setAdmissionFee}
            />
          </View>
        </View>

        {/* Policies Section */}
        <Text style={styles.sectionHeader}>ATTENDANCE & POLICY</Text>
        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.toggleTitle}>Absent Month Policy</Text>
              <Text style={styles.toggleSubtitle}>
                Allow members absent for the full calendar month to waive recurring fees.
              </Text>
            </View>
            <Switch
              value={absentPolicy}
              onValueChange={setAbsentPolicy}
              trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
            />
          </View>
        </View>

        {/* Data Management Section */}
        <Text style={styles.sectionHeader}>DATA & BACKUP</Text>
        <View style={styles.card}>
          <View style={styles.storageStatus}>
            <Shield size={16} color="#10B981" />
            <Text style={styles.storageText}>
              All member records and payments are stored safely on your phone offline.
            </Text>
          </View>

          <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
            <RotateCcw size={16} color="#EF4444" />
            <Text style={styles.resetBtnText}>Reset to Sample Data</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  saveBtn: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 12,
    borderRadius: 14,
    marginBottom: 16,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#065F46',
  },
  sentryCard: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
  },
  sentryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sentryIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3E8FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sentryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#6B21A8',
  },
  sentrySub: {
    fontSize: 12,
    color: '#7E22CE',
    marginTop: 2,
  },
  boldText: {
    fontWeight: '700',
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 6,
    elevation: 1,
  },
  inputGroup: {
    paddingVertical: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  input: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    paddingVertical: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  toggleSubtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  storageStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  storageText: {
    flex: 1,
    fontSize: 12,
    color: '#475569',
    lineHeight: 16,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  resetBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#EF4444',
  },
});
