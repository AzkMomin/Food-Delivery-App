// Menu editing for one restaurant. Used by restaurant partners and admins.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { MenuCategory, MenuItem } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, Switch, TextField } from '../../components/ui/Form.tsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.tsx';
import { useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { DishDialog } from './DishDialog.tsx';
import { t } from '../../lib/i18n.ts';

type Menu = { categories: MenuCategory[] };
type Editing =
  | { type: 'category'; category?: MenuCategory }
  | { type: 'dish'; categoryId: number; item?: MenuItem }
  | { type: 'delete-category'; category: MenuCategory }
  | { type: 'delete-dish'; item: MenuItem }
  | null;

export function MenuManager({ base, pureVeg }: { base: string; pureVeg: boolean }) {
  const money = useMoney();
  const toast = useToast();
  const client = useQueryClient();
  const key = ['menu', base];
  const query = useQuery({ queryKey: key, queryFn: () => api.get<Menu>(`${base}/menu`) });
  const [editing, setEditing] = useState<Editing>(null);
  const refresh = () => client.invalidateQueries({ queryKey: key });

  const availability = useMutation({
    mutationFn: ({ item, isAvailable }: { item: MenuItem; isAvailable: boolean }) =>
      api.patch(`${base}/items/${item.id}/availability`, { isAvailable }),
    onMutate: ({ item, isAvailable }) => {
      // Flip the switch straight away; a refetch corrects it if the server disagrees.
      client.setQueryData<Menu>(
        key,
        (menu) =>
          menu && { categories: menu.categories.map((c) => ({ ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, isAvailable } : i)) })) },
      );
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  return (
    <Loadable query={query}>
      {({ categories }) => (
        <div className="menu-manager stack">
          <div>
            <Button icon={<Plus size={16} />} onClick={() => setEditing({ type: 'category' })}>
              {t('Add menu section')}
            </Button>
          </div>

          {!categories.length && (
            <EmptyState title={t('Your menu is empty')} text={t('Start with a section such as Starters or Main course, then add dishes to it.')} />
          )}

          {categories.map((category) => (
            <section key={category.id} className="panel">
              <div className="section-head">
                <h2>{category.name}</h2>
                <div className="row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Rename {0}', category.name)}
                    onClick={() => setEditing({ type: 'category', category })}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Delete {0}', category.name)}
                    onClick={() => setEditing({ type: 'delete-category', category })}
                  >
                    <Trash2 size={16} />
                  </button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Plus size={16} />}
                    onClick={() => setEditing({ type: 'dish', categoryId: category.id })}
                  >
                    {t('Add dish')}
                  </Button>
                </div>
              </div>
              <ul className="manage-list">
                {category.items.map((item) => (
                  <li key={item.id} className={item.isAvailable ? '' : 'unavailable'}>
                    <FoodArt src={item.imageUrl} name={item.name} hints={[category.name]} />
                    <div className="manage-main">
                      <strong>
                        <VegMark veg={item.isVeg} /> {item.name}
                      </strong>
                      <span className="muted">
                        {item.optionGroups.some((g) => g.isSize)
                          ? item.optionGroups
                              .find((g) => g.isSize)!
                              .choices.map((c) => `${c.name} ${money(item.price + c.price)}`)
                              .join(', ')
                          : money(item.price)}
                        {item.optionGroups.some((g) => !g.isSize) && `, ${t('with choices')}`}
                      </span>
                      {item.isBestseller && <Badge tone="amber">{t('Bestseller')}</Badge>}
                    </div>
                    <Switch
                      label={item.isAvailable ? t('Available') : t('Sold out')}
                      checked={item.isAvailable}
                      onChange={(isAvailable) => availability.mutate({ item, isAvailable })}
                    />
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('Edit {0}', item.name)}
                        onClick={() => setEditing({ type: 'dish', categoryId: category.id, item })}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('Delete {0}', item.name)}
                        onClick={() => setEditing({ type: 'delete-dish', item })}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </li>
                ))}
                {!category.items.length && <li className="muted">{t('No dishes yet.')}</li>}
              </ul>
            </section>
          ))}

          {editing?.type === 'category' && (
            <CategoryDialog base={base} category={editing.category} position={categories.length} onClose={() => setEditing(null)} onSaved={refresh} />
          )}
          {editing?.type === 'dish' && (
            <DishDialog
              base={base}
              categories={categories}
              categoryId={editing.categoryId}
              item={editing.item}
              pureVeg={pureVeg}
              onClose={() => setEditing(null)}
              onSaved={refresh}
            />
          )}
          {editing?.type === 'delete-category' && (
            <ConfirmDialog
              title={t('Delete “{0}”?', editing.category.name)}
              message={t('A section can be deleted once it has no dishes.')}
              confirmLabel={t('Delete section')}
              danger
              onClose={() => setEditing(null)}
              onConfirm={async () => {
                await api.delete(`${base}/categories/${editing.category.id}`);
                await refresh();
              }}
            />
          )}
          {editing?.type === 'delete-dish' && (
            <ConfirmDialog
              title={t('Delete “{0}”?', editing.item.name)}
              message={t('Past orders keep their record. To pause it instead, switch it to Sold out.')}
              confirmLabel={t('Delete dish')}
              danger
              onClose={() => setEditing(null)}
              onConfirm={async () => {
                await api.delete(`${base}/items/${editing.item.id}`);
                await refresh();
              }}
            />
          )}
        </div>
      )}
    </Loadable>
  );
}

function CategoryDialog({
  base,
  category,
  position,
  onClose,
  onSaved,
}: {
  base: string;
  category?: MenuCategory;
  position: number;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const save = useMutation({
    mutationFn: async () => {
      const body = { name, position: category?.position ?? position };
      await (category ? api.put(`${base}/categories/${category.id}`, body) : api.post(`${base}/categories`, body));
      await onSaved();
    },
    onSuccess: onClose,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Modal
      title={category ? t('Rename section') : t('New menu section')}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="category-form" loading={save.isPending}>
            {t('Save section')}
          </Button>
        </>
      }
    >
      <form id="category-form" className="stack" onSubmit={submit} noValidate>
        <TextField
          label={t('Section name')}
          placeholder={t('Starters')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          data-autofocus
        />
        <FormError message={save.isError ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}
