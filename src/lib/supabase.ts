import type { SupabaseClient } from '@supabase/supabase-js';
import { Member, PaymentTransaction, GymSettings } from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = (): boolean => {
  return (
    Boolean(supabaseUrl) &&
    Boolean(supabaseAnonKey) &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('your-project')
  );
};

let _client: SupabaseClient | null = null;

/**
 * Lazy load Supabase client only when needed so initial bundle remains lightning fast
 */
export async function getSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) return null;
  if (!_client) {
    const { createClient } = await import('@supabase/supabase-js');
    _client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }
  return _client;
}

/**
 * 1-Tap Google OAuth Sign In
 */
export async function signInWithGoogle() {
  const client = await getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env file.');
  }

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  return { data, error };
}

/**
 * Sign Out
 */
export async function signOutSupabase() {
  const client = await getSupabase();
  if (!client) return;
  await client.auth.signOut();
}

/**
 * Sync Local State to Supabase Cloud
 */
export async function syncDataToCloud(
  userId: string,
  members: Member[],
  payments: PaymentTransaction[],
  settings: GymSettings
): Promise<{ success: boolean; error?: string }> {
  const client = await getSupabase();
  if (!client) {
    return { success: false, error: 'Supabase is not configured' };
  }

  try {
    // 1. Sync Settings
    await client.from('gym_settings').upsert({
      user_id: userId,
      gym_name: settings.gymName,
      location: settings.location,
      owner_name: settings.ownerName,
      phone: settings.phone,
      monthly_fee: settings.monthlyFee,
      quarterly_fee: settings.quarterlyFee,
      admission_fee: settings.admissionFee,
      due_date_policy: settings.dueDatePolicy,
      absent_month_policy: settings.absentMonthPolicy,
      notification_reminders: settings.notificationReminders,
      daily_summary_time: settings.dailySummaryTime,
      whatsapp_template: settings.whatsAppTemplate,
      updated_at: new Date().toISOString(),
    });

    // 2. Sync Members
    if (members.length > 0) {
      const formattedMembers = members.map((m) => ({
        id: m.id,
        user_id: userId,
        full_name: m.fullName,
        phone: m.phone,
        initials: m.initials,
        status: m.status,
        due_amount: m.dueAmount,
        due_status_text: m.dueStatusText,
        plan: m.plan,
        plan_fee: m.planFee,
        total_paid: m.totalPaid,
        joined_date: m.joinedDate,
        admission_fee: m.admissionFee,
        history: m.history || [],
        updated_at: new Date().toISOString(),
      }));

      await client.from('members').upsert(formattedMembers);
    }

    // 3. Sync Payments
    if (payments.length > 0) {
      const formattedPayments = payments.map((p) => ({
        id: p.id,
        user_id: userId,
        receipt_number: p.receiptNumber,
        member_id: p.memberId,
        member_name: p.memberName,
        member_phone: p.memberPhone,
        amount: p.amount,
        mode: p.mode,
        sub_mode: p.subMode,
        date_group: p.dateGroup,
        date_str: p.dateStr,
        time: p.time,
        status: p.status,
        remaining_balance: p.remainingBalance,
        created_at: new Date().toISOString(),
      }));

      await client.from('payments').upsert(formattedPayments);
    }

    return { success: true };
  } catch (err: any) {
    console.error('Failed to sync to Supabase:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Fetch Cloud Data from Supabase
 */
export async function fetchCloudData(userId: string): Promise<{
  members?: Member[];
  payments?: PaymentTransaction[];
  settings?: Partial<GymSettings>;
} | null> {
  const client = await getSupabase();
  if (!client) return null;

  try {
    const [membersRes, paymentsRes, settingsRes] = await Promise.all([
      client.from('members').select('*').eq('user_id', userId),
      client.from('payments').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('gym_settings').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    const result: {
      members?: Member[];
      payments?: PaymentTransaction[];
      settings?: Partial<GymSettings>;
    } = {};

    if (membersRes.data && membersRes.data.length > 0) {
      result.members = membersRes.data.map((row: any) => ({
        id: row.id,
        fullName: row.full_name,
        phone: row.phone,
        initials: row.initials,
        status: row.status,
        dueAmount: Number(row.due_amount),
        dueStatusText: row.due_status_text,
        plan: row.plan,
        planFee: Number(row.plan_fee),
        totalPaid: Number(row.total_paid),
        joinedDate: row.joined_date,
        admissionFee: Number(row.admission_fee),
        admissionStatus: 'Paid',
        history: row.history || [],
      }));
    }

    if (paymentsRes.data && paymentsRes.data.length > 0) {
      result.payments = paymentsRes.data.map((row: any) => ({
        id: row.id,
        receiptNumber: row.receipt_number,
        memberId: row.member_id,
        memberName: row.member_name,
        memberPhone: row.member_phone,
        memberInitials: row.member_name
          ? row.member_name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase()
          : 'RG',
        amount: Number(row.amount),
        mode: row.mode,
        subMode: row.sub_mode,
        dateGroup: row.date_group,
        dateStr: row.date_str,
        time: row.time,
        status: row.status,
        remainingBalance: Number(row.remaining_balance),
      }));
    }

    if (settingsRes.data) {
      const s = settingsRes.data;
      result.settings = {
        gymName: s.gym_name,
        location: s.location,
        ownerName: s.owner_name,
        phone: s.phone,
        monthlyFee: Number(s.monthly_fee),
        quarterlyFee: Number(s.quarterly_fee),
        admissionFee: Number(s.admission_fee),
        dueDatePolicy: s.due_date_policy,
        absentMonthPolicy: Boolean(s.absent_month_policy),
        notificationReminders: Boolean(s.notification_reminders),
        dailySummaryTime: s.daily_summary_time,
        whatsAppTemplate: s.whatsapp_template,
      };
    }

    return result;
  } catch (err) {
    console.error('Error fetching data from Supabase:', err);
    return null;
  }
}
