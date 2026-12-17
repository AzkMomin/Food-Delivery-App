// Wipes the test orders, restaurants and accounts before launch. Owners, admins and Settings stay.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { plural } from '../../lib/format.ts';
import { useToast } from '../../state/toast.tsx';

interface Counts {
  orders: number;
  restaurants: number;
  customers: number;
  riders: number;
  partners: number;
  coupons: number;
}

export function TestDataPanel() {
  const client = useQueryClient();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const counts = useQuery({
    queryKey: ['owner-test-data'],
    queryFn: () => api.get<{ counts: Counts }>('/owner/test-data'),
  });
  const clear = useMutation({
    mutationFn: () =>
      api.post<{ deleted: Counts }>('/owner/test-data/clear', {
        confirm: typed,
      }),
    onSuccess: async () => {
      setTyped('');
      toast.success('Test data deleted');
      await client.invalidateQueries();
    },
  });
  const c = counts.data?.counts;
  const total = c ? c.orders + c.restaurants + c.customers + c.riders + c.partners + c.coupons : 0;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim().toUpperCase() === 'DELETE') clear.mutate();
  };

  return (
    <section className="panel stack danger-zone" aria-labelledby="test-data-title">
      <h2 id="test-data-title">Start fresh after testing</h2>
      <p className="muted">
        Deletes every order, restaurant, coupon and payout record, and every customer, rider and restaurant account. Owners, admins and these settings
        stay. This cannot be undone.
      </p>
      {c && (
        <p className="small">
          {total
            ? `Now there are ${[
                plural(c.orders, 'order'),
                plural(c.restaurants, 'restaurant'),
                plural(c.customers, 'customer'),
                plural(c.riders, 'rider'),
                plural(c.partners, 'restaurant login'),
                plural(c.coupons, 'coupon'),
              ].join(', ')}.`
            : 'There is nothing to delete.'}
        </p>
      )}
      {total > 0 && (
        <form className="row-actions wrap align-end" onSubmit={submit}>
          <TextField
            label="Type DELETE to confirm"
            autoComplete="off"
            autoCapitalize="characters"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button
            type="submit"
            variant="danger"
            icon={<Trash2 size={16} />}
            disabled={typed.trim().toUpperCase() !== 'DELETE'}
            loading={clear.isPending}
          >
            Delete test data
          </Button>
        </form>
      )}
      <FormError message={clear.isError ? errorMessage(clear.error) : null} />
    </section>
  );
}
