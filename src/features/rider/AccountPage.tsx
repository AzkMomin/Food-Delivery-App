import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { useRiderProfile } from './useRider.ts';
import { t } from '../../lib/i18n.ts';

export default function RiderAccountPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  const profile = useRiderProfile(!pending);
  usePageTitle(t('Account'), settings.appName);
  return (
    <div>
      <PageHeader
        title={t('Account')}
        subtitle={profile.data ? `${t(profile.data.profile.vehicleType)}, ${profile.data.profile.vehicleNumber || t('no number')}` : undefined}
      />
      <AccountSettings />
    </div>
  );
}
