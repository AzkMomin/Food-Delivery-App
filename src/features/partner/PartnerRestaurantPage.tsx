import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { RestaurantFields, RestaurantFormShell, useRestaurantForm } from '../shared/RestaurantForm.tsx';
import { PARTNER_KEY, usePartnerRestaurant, type PartnerRestaurant } from './usePartnerRestaurant.ts';

export default function PartnerRestaurantPage() {
  const { settings } = useConfig();
  const query = usePartnerRestaurant();
  usePageTitle('Restaurant', settings.appName);
  return (
    <div>
      <PageHeader title="Restaurant details" subtitle="This is what customers see." />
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
      toast.success('Restaurant details saved');
    },
  });
  return (
    <>
      <p className="notice">
        Platform commission: <strong>{data.commissionRate}%</strong> of the food total on delivered orders.
      </p>
      <div className="panel">
        <RestaurantFormShell onSubmit={() => save.mutate()} pending={save.isPending} error={save.error} submitLabel="Save details">
          <RestaurantFields form={form} error={save.error} />
        </RestaurantFormShell>
      </div>
    </>
  );
}
