import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { RestaurantFields, RestaurantFormShell, useRestaurantForm } from '../shared/RestaurantForm.tsx';
import { PARTNER_KEY, usePartnerRestaurant, type PartnerRestaurant } from './usePartnerRestaurant.ts';
import { t } from '../../lib/i18n.ts';

export default function PartnerRestaurantPage() {
  const { settings } = useConfig();
  const query = usePartnerRestaurant();
  usePageTitle(t('Restaurant'), settings.appName);
  return (
    <div>
      <PageHeader title={t('Restaurant details')} subtitle={t('This is what customers see.')} />
      <Loadable query={query}>{(data) => <Details key={data.restaurant.id} data={data} />}</Loadable>
    </div>
  );
}

function Details({ data }: { data: PartnerRestaurant }) {
  const client = useQueryClient();
  const toast = useToast();
  const form = useRestaurantForm(data.restaurant);
  const save = useMutation({
    mutationFn: async () => api.put<PartnerRestaurant>('/partner/restaurant', form.body()),
    onSuccess: (saved) => {
      client.setQueryData(PARTNER_KEY, saved);
      toast.success(t('Restaurant details saved'));
    },
  });
  return (
    <>
      <p className="notice">{t('Platform commission: {0}% of the food total on delivered orders.', data.commissionRate)}</p>
      <div className="panel">
        <RestaurantFormShell onSubmit={() => save.mutate()} pending={save.isPending} error={save.error} submitLabel={t('Save details')}>
          <RestaurantFields form={form} error={save.error} />
        </RestaurantFormShell>
      </div>
    </>
  );
}
