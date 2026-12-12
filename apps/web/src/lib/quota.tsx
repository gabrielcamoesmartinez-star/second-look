import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { quotaRemaining } from './api.ts';
import { useAuth } from './auth.tsx';
import { AUDITS_PER_USER_PER_DAY } from './supabase.ts';

interface Quota {
  /** null while loading or if it couldn't be read. */
  remaining: number | null;
  limit: number;
  refresh: () => void;
}

const QuotaContext = createContext<Quota>({ remaining: null, limit: AUDITS_PER_USER_PER_DAY, refresh: () => {} });

/** Today's audits left, shared by the header meter and the New audit form. */
export function QuotaProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [remaining, setRemaining] = useState<number | null>(null);
  const userId = session?.user.id ?? null;

  const refresh = useCallback(() => {
    if (!userId) {
      setRemaining(null);
      return;
    }
    quotaRemaining(AUDITS_PER_USER_PER_DAY).then(setRemaining, () => setRemaining(null));
  }, [userId]);

  useEffect(refresh, [refresh]);

  return <QuotaContext.Provider value={{ remaining, limit: AUDITS_PER_USER_PER_DAY, refresh }}>{children}</QuotaContext.Provider>;
}

export const useQuota = () => useContext(QuotaContext);
