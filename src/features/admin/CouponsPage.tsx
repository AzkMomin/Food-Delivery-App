import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { Coupon, ManagedRestaurant } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, SelectField, Switch, TextField } from '../../components/ui/Form.tsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatDate, plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

export default function AdminCouponsPage() {
  const { settings } = useConfig();
  const money = useMoney();
  const client = useQueryClient();
  usePageTitle('Coupons', settings.appName);
  const query = useQuery({ queryKey: ['admin-coupons'], queryFn: () => api.get<{ coupons: Coupon[] }>('/admin/coupons') });
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Coupon | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ['admin-coupons'] });

  const summary = (c: Coupon) => {
    const off = c.kind === 'percent' ? `${c.value}% off${c.maxDiscount ? ` up to ${money(c.maxDiscount)}` : ''}` : `${money(c.value)} off`;
    return c.minOrder ? `${off} on food above ${money(c.minOrder)}` : off;
  };
  const state = (c: Coupon) => {
    if (!c.isActive) return <Badge tone="grey">Off</Badge>;
    if (c.endsAt && Date.parse(c.endsAt) < Date.now()) return <Badge tone="red">Expired</Badge>;
    if (Date.parse(c.startsAt) > Date.now()) return <Badge tone="amber">Starts {formatDate(c.startsAt)}</Badge>;
    return <Badge tone="green">Live</Badge>;
  };

  return (
    <div>
      <PageHeader
        title="Coupons"
        actions={
          <Button icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Add coupon
          </Button>
        }
      />
      <Loadable query={query}>
        {({ coupons }) =>
          coupons.length ? (
            <ul className="manage-list panel">
              {coupons.map((c) => (
                <li key={c.id}>
                  <div className="manage-main">
                    <strong className="code">{c.code}</strong>
                    <span>{summary(c)}</span>
                    <span className="muted small">
                      Used {plural(c.timesUsed ?? 0, 'time')}
                      {c.totalLimit ? ` of ${c.totalLimit}` : ''}
                      {c.endsAt ? `. Ends ${formatDate(c.endsAt)}` : ''}
                    </span>
                  </div>
                  {state(c)}
                  <div className="row-actions">
                    <button type="button" className="icon-btn" aria-label={`Edit ${c.code}`} onClick={() => setEditing(c)}>
                      <Pencil size={16} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Delete ${c.code}`} onClick={() => setDeleting(c)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No coupons yet" text="Create a code such as WELCOME50 for first orders." />
          )
        }
      </Loadable>

      {editing && <CouponDialog coupon={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete coupon ${deleting.code}?`}
          message="Customers can no longer use it. Past orders keep their discount."
          confirmLabel="Delete coupon"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/admin/coupons/${deleting.id}`);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

const toDateInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

function CouponDialog({ coupon, onClose, onSaved }: { coupon?: Coupon; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const toast = useToast();
  const restaurants = useQuery({ queryKey: ['admin-restaurants'], queryFn: () => api.get<{ restaurants: ManagedRestaurant[] }>('/admin/restaurants') });
  const [v, setV] = useState({
    code: coupon?.code ?? '',
    description: coupon?.description ?? '',
    kind: coupon?.kind ?? ('percent' as Coupon['kind']),
    value: coupon ? (coupon.kind === 'flat' ? fromPaise(coupon.value) : String(coupon.value)) : '',
    maxDiscount: coupon?.maxDiscount ? fromPaise(coupon.maxDiscount) : '',
    minOrder: coupon?.minOrder ? fromPaise(coupon.minOrder) : '',
    perUserLimit: String(coupon?.perUserLimit ?? 1),
    totalLimit: coupon?.totalLimit ? String(coupon.totalLimit) : '',
    firstOrderOnly: coupon?.firstOrderOnly ?? false,
    restaurantId: coupon?.restaurantId ? String(coupon.restaurantId) : '',
    startsOn: coupon && Date.parse(coupon.startsAt) > Date.now() ? toDateInput(coupon.startsAt) : '',
    endsOn: toDateInput(coupon?.endsAt ?? null),
    isActive: coupon?.isActive ?? true,
  });
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((current) => ({ ...current, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const rupees = (text: string, label: string) => {
        const paise = toPaise(text);
        if (paise === null) throw new Error(`Enter ${label} as a number.`);
        return paise;
      };
      const body = {
        code: v.code,
        description: v.description,
        kind: v.kind,
        value: v.kind === 'flat' ? rupees(v.value, 'the discount') : Math.round(Number(v.value)) || 0,
        maxDiscount: v.kind === 'percent' && v.maxDiscount ? rupees(v.maxDiscount, 'the maximum discount') : null,
        minOrder: v.minOrder ? rupees(v.minOrder, 'the minimum order') : 0,
        perUserLimit: Math.round(Number(v.perUserLimit)) || 1,
        totalLimit: v.totalLimit ? Math.round(Number(v.totalLimit)) : null,
        firstOrderOnly: v.firstOrderOnly,
        restaurantId: v.restaurantId ? Number(v.restaurantId) : null,
        startsAt: v.startsOn ? new Date(`${v.startsOn}T00:00:00`).toISOString() : (coupon?.startsAt ?? null),
        endsAt: v.endsOn ? new Date(`${v.endsOn}T23:59:59`).toISOString() : null,
        isActive: v.isActive,
      };
      await (coupon ? api.put(`/admin/coupons/${coupon.id}`, body) : api.post('/admin/coupons', body));
      await onSaved();
    },
    onSuccess: () => {
      toast.success('Coupon saved');
      onClose();
    },
  });
  const errors = fieldErrors(save.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal
      title={coupon ? `Edit ${coupon.code}` : 'New coupon'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="coupon-form" loading={save.isPending}>
            Save coupon
          </Button>
        </>
      }
    >
      <form id="coupon-form" className="form-grid" onSubmit={submit} onChange={() => save.isError && save.reset()} noValidate>
        <TextField label="Code" value={v.code} maxLength={20} autoCapitalize="characters" onChange={(e) => set('code', e.target.value.toUpperCase())} error={errors.code} />
        <SelectField label="Type" value={v.kind} onChange={(e) => set('kind', e.target.value as Coupon['kind'])}>
          <option value="percent">Percentage off</option>
          <option value="flat">Fixed amount off</option>
        </SelectField>
        <TextField
          label={v.kind === 'percent' ? 'Percent off' : 'Amount off'}
          prefix={v.kind === 'flat' ? '₹' : undefined}
          inputMode="decimal"
          value={v.value}
          onChange={(e) => set('value', e.target.value)}
          error={errors.value}
        />
        {v.kind === 'percent' && (
          <TextField label="Maximum discount" optional prefix="₹" inputMode="decimal" value={v.maxDiscount} onChange={(e) => set('maxDiscount', e.target.value)} />
        )}
        <TextField label="Minimum food total" optional prefix="₹" inputMode="decimal" value={v.minOrder} onChange={(e) => set('minOrder', e.target.value)} />
        <TextField className="span-2" label="Short description" optional maxLength={140} value={v.description} onChange={(e) => set('description', e.target.value)} />
        <TextField label="Uses per customer" type="number" min={1} inputMode="numeric" value={v.perUserLimit} onChange={(e) => set('perUserLimit', e.target.value)} />
        <TextField label="Total uses" optional type="number" min={1} inputMode="numeric" value={v.totalLimit} onChange={(e) => set('totalLimit', e.target.value)} />
        <SelectField label="Restaurant" value={v.restaurantId} onChange={(e) => set('restaurantId', e.target.value)}>
          <option value="">All restaurants</option>
          {restaurants.data?.restaurants.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
        <TextField label="Starts on" optional type="date" value={v.startsOn} onChange={(e) => set('startsOn', e.target.value)} />
        <TextField label="Ends on" optional type="date" value={v.endsOn} onChange={(e) => set('endsOn', e.target.value)} error={errors.endsAt} />
        <div className="span-2 switch-row">
          <Switch label="First order only" checked={v.firstOrderOnly} onChange={(x) => set('firstOrderOnly', x)} />
          <Switch label="Active" checked={v.isActive} onChange={(x) => set('isActive', x)} />
        </div>
        <div className="span-2">
          <FormError message={save.error ? (Object.values(errors)[0] ?? errorMessage(save.error)) : null} />
        </div>
      </form>
    </Modal>
  );
}
