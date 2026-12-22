import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const catalog = ['public-products', 'admin-products', 'product-categories', 'product-detail'];
const sales = ['admin-sales', 'today-payments', 'sale-clients', 'credits-fiado-summary',
  'customer-orders', 'customer-order', 'customer-purchases', 'admin-orders-list',
  'customer-pending-credit-requests', 'customer-pending-payments', 'customer-credit',
  'all-credit-transactions', 'credits', 'credit-transactions', 'sale-payments'];
const profiles = ['customers', 'admin-customer-profiles', 'admin-customer-profile',
  'invoice-customer-profiles', 'customer-profile', 'sale-clients'];
const business = new Set([...catalog, ...sales, ...profiles]);
const relevant = (key: string) => business.has(key) || /^(debt|ledger|supplier|report|expense|inventory|order|payment|credit|purchase|notification|stock|dashboard|exchange-rate)/.test(key);

// One listener per app. Only re-read authorized queries; never copy event rows into the cache.
export function StoreSync() {
  const client = useQueryClient();
  const { user, isStaff } = useAuth();
  const uid = user?.id;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let all = false;
    let disposed = false;
    const pending = new Set<string>();
    const schedule = (keys?: string[]) => {
      if (disposed) return;
      if (keys) keys.forEach(key => pending.add(key));
      else all = true;
      if (timer !== undefined || document.hidden) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (disposed || document.hidden) return;
        const batch = new Set(pending);
        const refreshAll = all;
        pending.clear();
        all = false;
        void client.invalidateQueries({
          predicate: q => refreshAll ? relevant(String(q.queryKey[0])) : batch.has(String(q.queryKey[0])),
          refetchType: 'active',
        });
      }, 350);
    };
    const resume = () => { if (!document.hidden) schedule(); };
    const channel = supabase.channel('store-sync-' + (uid ?? 'public'));
    const listen = (table: string, keys: string[]) => {
      channel.on('postgres_changes', {event: '*', schema: 'public', table}, () => schedule(keys));
    };
    listen('products', catalog);
    if (uid) {
      listen('sales', [...sales, ...catalog]);
      listen('customer_profiles', profiles);
      if (isStaff) listen('ledger_entries', ['ledger', 'ledger-entries', ...sales]);
    }
    let connected = false;
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        if (connected) schedule();
        connected = true;
      }
    });
    const unsubscribe = client.getMutationCache().subscribe(event => {
      if (event.type === 'updated' && event.action.type === 'success') schedule();
    });
    // Covers missed events and tables without a Realtime publication.
    const fallback = window.setInterval(resume, isStaff ? 45000 : 90000);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.clearInterval(fallback);
      unsubscribe();
      void supabase.removeChannel(channel);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [client, uid, isStaff]);
  return null;
}
