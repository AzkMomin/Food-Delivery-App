import { PageHeader } from '../../components/ui/Misc.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { MenuManager } from '../shared/MenuManager.tsx';
import { usePartnerRestaurant } from './usePartnerRestaurant.ts';

export default function PartnerMenuPage() {
  const { settings } = useConfig();
  const restaurant = usePartnerRestaurant();
  usePageTitle('Menu', settings.appName);
  return (
    <div>
      <PageHeader title="Menu" subtitle="Changes appear to customers right away." />
      <Loadable query={restaurant}>{({ restaurant }) => <MenuManager base="/partner" pureVeg={restaurant.isPureVeg} />}</Loadable>
    </div>
  );
}
