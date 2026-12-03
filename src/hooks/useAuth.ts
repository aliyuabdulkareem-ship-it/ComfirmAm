import { useState, useEffect } from 'react';
import { supabase, getProfile } from '../lib/supabase';

interface UserProfile {
  id?: string;
  fullName: string;
  phone: string;
  email: string;
  state: string;
  role: 'consumer' | 'merchant';
  scansVerified: number;
  fakesCaught: number;
  recallAlertsEnabled: boolean;
  biometricEnabled: boolean;
}

interface UseAuthReturn {
  user: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  updateUser: (updates: Partial<UserProfile>) => Promise<void>;
}

export const useAuth = (): UseAuthReturn => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check initial session
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        
        if (session?.user) {
          const profile = await getProfile(session.user.id);
          if (profile) {
            setUser({
              id: profile.id,
              fullName: profile.full_name,
              phone: profile.phone || '',
              email: profile.email || '',
              state: profile.state || '',
              role: profile.role || 'consumer',
              scansVerified: profile.scans_verified || 0,
              fakesCaught: profile.fakes_caught || 0,
              recallAlertsEnabled: profile.recall_alerts_enabled ?? true,
              biometricEnabled: profile.biometric_enabled ?? false,
            });
          }
        }
      } catch (error) {
        console.error('Session check failed:', error);
      } finally {
        setLoading(false);
      }
    };

    checkSession();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        try {
          const profile = await getProfile(session.user.id);
          if (profile) {
            setUser({
              id: profile.id,
              fullName: profile.full_name,
              phone: profile.phone || '',
              email: profile.email || '',
              state: profile.state || '',
              role: profile.role || 'consumer',
              scansVerified: profile.scans_verified || 0,
              fakesCaught: profile.fakes_caught || 0,
              recallAlertsEnabled: profile.recall_alerts_enabled ?? true,
              biometricEnabled: profile.biometric_enabled ?? false,
            });
          }
        } catch (error) {
          console.error('Profile load failed:', error);
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async () => {
    // User is already signed in via onAuthStateChange
    // This is just a placeholder for future use
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      setUser(null);
      // Clear any local storage that might contain user data
      localStorage.removeItem('confirmam_history');
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  const updateUser = async (updates: Partial<UserProfile>) => {
    if (!user?.id) return;
    
    try {
      await supabase.from('profiles').update(updates).eq('id', user.id);
      setUser(prev => prev ? { ...prev, ...updates } : null);
    } catch (error) {
      console.error('Profile update failed:', error);
    }
  };

  return { user, loading, signIn, signOut, updateUser };
};
