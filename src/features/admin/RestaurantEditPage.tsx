// Add a restaurant (optionally with a partner login) or edit one.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, PasswordField, Switch, TextField } from '../../components/ui/Form.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { ResetPasswordDialog } from '../shared/PersonDialogs.tsx';
import { RestaurantFields, RestaurantFormShell, useRestaurantForm } from '../shared/RestaurantForm.tsx';

export default function AdminRestaurantEditPage() {
  const { id } = useParams();
  const { settings } = useConfig();
  usePageTitle(id ? 'Edit restaurant' : 'Add restaurant', settings.appName);
  const query = useQuery({
    queryKey: ['admin-restaurant', Number(id)],
    queryFn: () => api.get<{ restaurant: ManagedRestaurant }>(`/admin/restaurants/${Number(id) || 0}`),
    enabled: Boolean(id),
  });

  return (
    <div>
      <Link className={buttonClass({ variant: 'ghost', size: 'sm' })} to="/admin/restaurants">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Restaurants</span>
      </Link>
      {id ? (
        <Loadable query={query}>{({ restaurant }) => <Editor key={restaurant.id} restaurant={restaurant} />}</Loadable>
      ) : (
        <Editor />
      )}
    </div>
  );
}

const emptyPartner = { name: '', email: '', phone: '', password: '' };

function Editor({ restaurant }: { restaurant?: ManagedRestaurant }) {
  const { user } = useAuth();
  const owner = user?.role === 'owner';
  const toast = useToast();
  const client = useQueryClient();
  const navigate = useNavigate();
  const form = useRestaurantForm(restaurant);
  const [commission, setCommission] = useState(restaurant?.commissionPercent?.toString() ?? '');
  const [withPartner, setWithPartner] = useState(!restaurant);
  const [partner, setPartner] = useState(emptyPartner);

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        restaurant: form.body(),
        ...(owner ? { commissionPercent: commission.trim() === '' ? null : Number(commission) } : {}),
      };
      return restaurant
        ? api.put<{ restaurant: ManagedRestaurant }>(`/admin/restaurants/${restaurant.id}`, body)
        : api.post<{ restaurant: ManagedRestaurant }>('/admin/restaurants', { ...body, partner: withPartner ? partner : null });
    },
    onSuccess: ({ restaurant: saved }) => {
      client.setQueryData(['admin-restaurant', saved.id], { restaurant: saved });
      void client.invalidateQueries({ queryKey: ['admin-restaurants'] });
      toast.success(restaurant ? 'Restaurant saved' : 'Restaurant added and live');
      if (!restaurant) navigate(`/admin/restaurants/${saved.id}/menu`);
    },
  });
  const errors = fieldErrors(save.error);

  return (
    <>
      <PageHeader
        title={restaurant ? restaurant.name : 'Add restaurant'}
        actions={
          restaurant && (
            <Link className={buttonClass({ variant: 'secondary' })} to={`/admin/restaurants/${restaurant.id}/menu`}>
              Edit menu
            </Link>
          )
        }
      />
      <div className="panel">
        <RestaurantFormShell onSubmit={() => save.mutate()} pending={save.isPending} error={save.error} submitLabel={restaurant ? 'Save restaurant' : 'Add restaurant'}>
          <RestaurantFields form={form} error={save.error} />
          {owner && (
            <TextField
              label="Commission for this restaurant (%)"
              optional
              type="number"
              inputMode="decimal"
              min={0}
              max={90}
              step="0.5"
              hint="Leave empty to use the default from Settings."
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
            />
          )}
          {!restaurant && (
            <fieldset className="stack">
              <legend>Partner login</legend>
              <Switch label="Create a login for the restaurant" checked={withPartner} onChange={setWithPartner} />
              {withPartner && (
                <div className="form-grid">
                  <TextField label="Partner name" value={partner.name} onChange={(e) => setPartner({ ...partner, name: e.target.value })} error={errors['partner.name']} />
                  <TextField label="Partner mobile" type="tel" value={partner.phone} onChange={(e) => setPartner({ ...partner, phone: e.target.value })} error={errors['partner.phone']} />
                  <TextField label="Partner email" type="email" value={partner.email} onChange={(e) => setPartner({ ...partner, email: e.target.value })} error={errors['partner.email']} />
                  <PasswordField label="Temporary password" autoComplete="new-password" value={partner.password} onChange={(e) => setPartner({ ...partner, password: e.target.value })} error={errors['partner.password']} />
                </div>
              )}
            </fieldset>
          )}
        </RestaurantFormShell>
      </div>
      {restaurant && <PartnerPanel restaurant={restaurant} />}
    </>
  );
}

function PartnerPanel({ restaurant }: { restaurant: ManagedRestaurant }) {
  const client = useQueryClient();
  const toast = useToast();
  const [values, setValues] = useState(emptyPartner);
  const [resetting, setResetting] = useState(false);
  const create = useMutation({
    mutationFn: () => api.post<{ restaurant: ManagedRestaurant }>(`/admin/restaurants/${restaurant.id}/partner`, values),
    onSuccess: (data) => {
      client.setQueryData(['admin-restaurant', restaurant.id], data);
      void client.invalidateQueries({ queryKey: ['admin-restaurants'] });
      toast.success('Partner login created');
    },
  });
  const errors = fieldErrors(create.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <section className="panel stack">
      <h2>Partner login</h2>
      {restaurant.partner ? (
        <>
          <p>
            <strong>{restaurant.partner.name}</strong>
            <br />
            {[restaurant.partner.email, restaurant.partner.phone].filter(Boolean).join(', ')}
          </p>
          <div>
            <Button variant="secondary" onClick={() => setResetting(true)}>
              Reset password
            </Button>
          </div>
          {resetting && (
            <ResetPasswordDialog name={restaurant.partner.name} login={[restaurant.partner.phone, restaurant.partner.email].filter(Boolean).join(' or ')} path={`/admin/users/${restaurant.partner.id}/password`} onClose={() => setResetting(false)} />
          )}
        </>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          <p className="muted">This restaurant cannot log in yet.</p>
          <div className="form-grid">
            <TextField label="Partner name" value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} error={errors.name} />
            <TextField label="Partner mobile" type="tel" value={values.phone} onChange={(e) => setValues({ ...values, phone: e.target.value })} error={errors.phone} />
            <TextField label="Partner email" type="email" value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} error={errors.email} />
            <PasswordField label="Temporary password" autoComplete="new-password" value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} error={errors.password} />
          </div>
          <FormError message={create.error && !Object.keys(errors).length ? errorMessage(create.error) : null} />
          <div>
            <Button type="submit" variant="secondary" loading={create.isPending}>
              Create login
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
