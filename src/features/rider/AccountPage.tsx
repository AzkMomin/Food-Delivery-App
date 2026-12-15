import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { useRiderProfile } from './useRider.ts';

export default function RiderAccountPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  const profile = useRiderProfile(!pending);
  usePageTitle('Account', settings.appName);
  return (
    <div>
      <PageHeader
        title="Account"
        subtitle={profile.data ? `${profile.data.profile.vehicleType}, ${profile.data.profile.vehicleNumber || 'no number'}` : undefined}
      />
      <AccountSettings />
    </div>
  );
}
