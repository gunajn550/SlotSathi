import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';

export type UserRole = 'admin' | 'owner' | 'staff' | 'customer';

export type BusinessContext = {
  id: string;
  name: string;
  slug: string;
  category: string;
  timezone: string;
};

type AuthState = {
  session: Session | null;
  role: UserRole | null;
  business: BusinessContext | null;
  loading: boolean;
  error: string | null;
  setContext: (values: Partial<Pick<AuthState, 'session' | 'role' | 'business' | 'loading' | 'error'>>) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  role: null,
  business: null,
  loading: true,
  error: null,
  setContext: (values) => set(values),
}));
