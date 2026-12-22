// Business settings (name, fees, currency) loaded once from the server.
import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { formatMoney } from '../../shared/money.ts';
import type { AppConfig } from '../../shared/types.ts';
import { api, errorMessage } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Spinner } from '../components/ui/Feedback.tsx';
import { t } from '../lib/i18n.ts';

const ConfigContext = createContext<AppConfig | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<AppConfig>('/config'),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  if (query.data) return <ConfigContext.Provider value={query.data}>{children}</ConfigContext.Provider>;
  return (
    <div className="boot-screen">
      {query.isError ? (
        <>
          <h1>{t('We could not start the app')}</h1>
          <p>{errorMessage(query.error)}</p>
          <Button onClick={() => void query.refetch()} loading={query.isFetching}>
            {t('Try again')}
          </Button>
        </>
      ) : (
        <Spinner label={t('Loading')} />
      )}
    </div>
  );
}

export function useConfig(): AppConfig {
  const value = useContext(ConfigContext);
  if (!value) throw new Error('useConfig needs ConfigProvider');
  return value;
}

export function useMoney() {
  const { currency, locale } = useConfig().settings;
  return useCallback((paise: number) => formatMoney(paise, currency, locale), [currency, locale]);
}
