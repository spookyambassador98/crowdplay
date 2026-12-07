'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, ensureGuest, setToken, type Account, type Achievement, type Order } from './api';

interface MeResponse {
  account: Account;
  achievements: Achievement[];
  orders: Order[];
}

export function useAccount() {
  const [data, setData] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      await ensureGuest();
      setData(await api<MeResponse>('/api/me'));
      setError(null);
    } catch (e) {
      // A token from a wiped database: start a fresh guest.
      if (e instanceof ApiError && e.status === 401) {
        localStorage.removeItem('crowdplay.token');
        const { token } = await api<{ token: string }>('/api/guest', { method: 'POST', json: {} });
        setToken(token);
        setData(await api<MeResponse>('/api/me'));
        return;
      }
      setError(e instanceof Error ? e.message : 'failed');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setAccount = useCallback((account: Account) => setData((d) => (d ? { ...d, account } : d)), []);

  return { data, account: data?.account ?? null, error, refresh, setAccount };
}
