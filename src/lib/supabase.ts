import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to Vercel.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: localStorage,
    storageKey: 'confirmam-auth-token',
  },
});

// Helper: Get current user
export const getCurrentUser = async () => {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
};

// Helper: Get user profile
export const getProfile = async (userId: string) => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  
  if (error) throw error;
  return data;
};

// Helper: Update profile
export const updateProfile = async (userId: string, updates: Partial<{
  full_name: string;
  phone: string;
  email: string;
  state: string;
  role: string;
  recall_alerts_enabled: boolean;
  biometric_enabled: boolean;
}>) => {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select()
    .single();
  
  if (error) throw error;
  return data;
};

// Helper: Save verification to history
export const saveVerification = async (userId: string, record: {
  input: string;
  input_type: 'nafdac' | 'barcode';
  product_name: string;
  status: 'safe' | 'warning' | 'counterfeit' | 'pending';
  confidence: number;
}) => {
  const { data, error } = await supabase
    .from('verification_history')
    .insert([{ user_id: userId, ...record }])
    .select()
    .single();
  
  if (error) throw error;
  return data;
};

// Helper: Get user's verification history
export const getHistory = async (userId: string, limit = 50) => {
  const { data, error } = await supabase
    .from('verification_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  
  if (error) throw error;
  return data || [];
};

// Helper: Submit counterfeit report
export const submitReport = async (userId: string | null, report: {
  ticket_id: string;
  product_name: string;
  nafdac_number?: string;
  anomalies?: string[];
  state?: string;
  market_spot?: string;
  location_lat?: number;
  location_lng?: number;
  location_address?: string;
  is_anonymous: boolean;
  whistle_phone?: string;
}) => {
  const { data, error } = await supabase
    .from('reports')
    .insert([{ user_id: userId, ...report }])
    .select()
    .single();
  
  if (error) throw error;
  return data;
};
