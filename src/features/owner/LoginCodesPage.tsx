// While no SMS service is set up, OTPs cannot reach phones. The owner reads them here.
import { useQuery } from '@tanstack/react-query';
import { ROLE_LABELS } from '../../../shared/constants.ts';
import type { LoginCode } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatTime } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';

export default function LoginCodesPage() {
  const { settings } = useConfig();
  usePageTitle('Login codes', settings.appName);
  const query = useQuery({
    queryKey: ['owner-login-codes'],
    queryFn: () => api.get<{ smsReady: boolean; codes: LoginCode[] }>('/owner/login-codes'),
    refetchInterval: 3000,
  });
  return (
    <div>
      <PageHeader title="Login codes" subtitle="Updates every 3 seconds." />
      <Loadable query={query}>
        {({ smsReady, codes }) =>
          smsReady ? (
            <EmptyState title="OTPs go by SMS" text="An SMS service is set up, so codes are sent to phones and are not shown here." />
          ) : (
            <div className="stack">
              <p className="notice notice-amber">
                For testing only. No SMS service is set up, so OTPs show here instead of going to the phone. Give a code only to the person whose number it is.
              </p>
              {codes.length ? (
                <ul className="manage-list panel">
                  {codes.map((c) => (
                    <li key={`${c.role}-${c.phone}`}>
                      <div className="manage-main">
                        <strong>+91 {c.phone}</strong>
                        <span className="muted">
                          {ROLE_LABELS[c.role]}, {c.name ?? 'new number'}
                        </span>
                        <span className="muted small">Valid until {formatTime(c.expiresAt)}</span>
                      </div>
                      <strong className="login-code">{c.code}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No codes waiting" text="Codes appear here when someone enters their phone number. They work for 3 minutes." />
              )}
            </div>
          )
        }
      </Loadable>
    </div>
  );
}
