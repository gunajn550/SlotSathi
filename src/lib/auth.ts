import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { useAuthStore, type BusinessContext, type UserRole } from '@/store/auth';

export async function loadAuthContext(session: Session | null) {
  const setContext = useAuthStore.getState().setContext;
  if (!session) {
    setContext({ session: null, role: null, business: null, loading: false, error: null });
    return;
  }
  if (!supabase) {
    setContext({ session: null, role: null, business: null, loading: false, error: 'Supabase is not configured.' });
    return;
  }

  const currentContext = useAuthStore.getState();
  const sameUser = currentContext.session?.user.id === session.user.id;
  setContext({ session, loading: currentContext.loading || !sameUser, error: null });
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', session.user.id)
    .maybeSingle();

  if (profileError) {
    setContext({ loading: false, error: profileError.message });
    throw profileError;
  }

  let business: BusinessContext | null = null;
  let role = (profile?.role as UserRole | undefined) ?? null;
  const { data: ownedBusiness, error: ownedBusinessError } = await supabase
    .from('businesses')
    .select('id, name, slug, category, timezone')
    .eq('owner_id', session.user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (ownedBusinessError) {
    setContext({ loading: false, error: ownedBusinessError.message });
    throw ownedBusinessError;
  }
  if (ownedBusiness) {
    business = ownedBusiness as BusinessContext;
    if (role !== 'admin') role = 'owner';
  } else if (role === 'staff') {
    const { data: membership, error: membershipError } = await supabase
      .from('business_members')
      .select('business_id')
      .eq('profile_id', session.user.id)
      .eq('active', true)
      .limit(1)
      .maybeSingle();
    if (membershipError) {
      setContext({ loading: false, error: membershipError.message });
      throw membershipError;
    }
    if (membership?.business_id) {
      const { data, error } = await supabase
        .from('businesses')
        .select('id, name, slug, category, timezone')
        .eq('id', membership.business_id)
        .maybeSingle();
      if (error) {
        setContext({ loading: false, error: error.message });
        throw error;
      }
      business = data as BusinessContext | null;
    }
  }

  setContext({
    session,
    role,
    business,
    loading: false,
    error: null,
  });
}

export async function createBusiness(input: {
  name: string;
  category: string;
  phone: string;
  city: string;
}) {
  if (!supabase) throw new Error('Supabase is not configured. Add the project URL and anon key to .env.');
  const client = supabase;
  const findOwnedBusinessId = async () => {
    const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) throw new Error('Sign in before creating a business.');
    const { data, error } = await client
      .from('businesses')
      .select('id')
      .eq('owner_id', session.user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data?.id ?? null;
  };

  const existingBusinessId = await findOwnedBusinessId();
  if (existingBusinessId) return existingBusinessId;

  const { data, error } = await client.rpc('create_business_for_current_user', {
    p_name: input.name.trim(),
    p_category: input.category,
    p_phone: input.phone.trim() || null,
    p_city: input.city.trim() || null,
  });
  if (error) {
    const businessIdAfterConflict = await findOwnedBusinessId();
    if (businessIdAfterConflict) return businessIdAfterConflict;
    throw error;
  }
  return data as string;
}

export function authErrorMessage(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : '';
  if (/email.*rate.?limit|over_email_send_rate_limit/i.test(`${message} ${code}`)) {
    return 'Supabase temporarily blocked this email because its sending limit was reached. Wait before retrying. If you already registered, try signing in; for repeated testing, configure custom SMTP in Supabase Auth settings.';
  }
  return message || 'Something went wrong. Please try again.';
}
