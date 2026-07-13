import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import type { Profile } from '@/lib/types';

interface SessionState {
  session: Session | null;
  profile: Profile | null;
  /** true mientras se resuelve la sesión inicial desde SecureStore. */
  loading: boolean;
  setSession: (session: Session | null) => void;
  setProfile: (profile: Profile | null) => void;
  setLoading: (loading: boolean) => void;
}

export const useSession = create<SessionState>((set) => ({
  session: null,
  profile: null,
  loading: true,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile }),
  setLoading: (loading) => set({ loading }),
}));
