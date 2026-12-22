import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';
import { t } from '../../lib/i18n.ts';

export default function PartnerAccountPage() {
  const { settings } = useConfig();
  usePageTitle(t('Account'), settings.appName);
  return (
    <div>
      <PageHeader title={t('Account')} />
      <AccountSettings />
    </div>
  );
}
