-- ========================================================
-- ROYAL GYM — SUPABASE POSTGRESQL PRODUCTION SCHEMA
-- Copy and run this script in Supabase Dashboard > SQL Editor
-- ========================================================

-- 1. GYM SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.gym_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  gym_name TEXT NOT NULL DEFAULT 'Royal Gym',
  location TEXT NOT NULL DEFAULT 'Chandankiyari, Bokaro, Jharkhand',
  owner_name TEXT NOT NULL DEFAULT 'Rahul (Owner)',
  phone TEXT DEFAULT '',
  monthly_fee NUMERIC NOT NULL DEFAULT 500,
  quarterly_fee NUMERIC NOT NULL DEFAULT 1400,
  admission_fee NUMERIC NOT NULL DEFAULT 300,
  due_date_policy TEXT NOT NULL DEFAULT '1st of Every Month',
  absent_month_policy BOOLEAN NOT NULL DEFAULT true,
  notification_reminders BOOLEAN NOT NULL DEFAULT true,
  daily_summary_time TEXT NOT NULL DEFAULT '09:00 PM',
  whatsapp_template TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. MEMBERS TABLE
CREATE TABLE IF NOT EXISTS public.members (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  initials TEXT NOT NULL DEFAULT 'RG',
  status TEXT NOT NULL DEFAULT 'PAID',
  due_amount NUMERIC NOT NULL DEFAULT 0,
  due_status_text TEXT NOT NULL DEFAULT 'Paid',
  plan TEXT NOT NULL DEFAULT 'Monthly Plan',
  plan_fee NUMERIC NOT NULL DEFAULT 500,
  total_paid NUMERIC NOT NULL DEFAULT 0,
  joined_date TEXT NOT NULL DEFAULT '',
  admission_fee NUMERIC NOT NULL DEFAULT 300 ,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id, user_id)
);

-- 3. PAYMENTS & TRANSACTIONS TABLE
CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL,
  member_id TEXT NOT NULL,
  member_name TEXT NOT NULL,
  member_phone TEXT DEFAULT '',
  amount NUMERIC NOT NULL,
  mode TEXT NOT NULL DEFAULT 'UPI',
  sub_mode TEXT NOT NULL DEFAULT 'UPI',
  date_group TEXT NOT NULL DEFAULT 'TODAY',
  date_str TEXT NOT NULL,
  time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PAID',
  remaining_balance NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id, user_id)
);

-- 4. ENABLE ROW LEVEL SECURITY (RLS)
ALTER TABLE public.gym_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- 5. RLS POLICIES (Users can only access their own gym data)
CREATE POLICY "Users can manage their own gym settings"
  ON public.gym_settings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can manage their own gym members"
  ON public.members
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can manage their own gym payments"
  ON public.payments
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. ENABLE REALTIME REPLICATION (Instant sync across devices)
ALTER PUBLICATION supabase_realtime ADD TABLE public.members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.gym_settings;
