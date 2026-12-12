import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export function useBusinessRealtime(businessId: string | undefined) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!businessId || !supabase) return;
    const channel = supabase
      .channel(`business-${businessId}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: `business_id=eq.${businessId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['business', businessId] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'services', filter: `business_id=eq.${businessId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['business', businessId, 'services'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff', filter: `business_id=eq.${businessId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['business', businessId, 'staff'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers', filter: `business_id=eq.${businessId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['business', businessId, 'customers'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queue_entries', filter: `business_id=eq.${businessId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['business', businessId, 'queue'] });
      })
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [businessId, queryClient]);
}
