import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';

export default function PartnerAccountPage() {
  const { settings } = useConfig();
  usePageTitle('Account', settings.appName);
  return (
    <div>
      <PageHeader title="Account" />
      <AccountSettings />
    </div>
  );
}
