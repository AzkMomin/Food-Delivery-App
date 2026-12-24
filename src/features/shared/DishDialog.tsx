// Add or edit a dish, including size and add-on choices.
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SPICE_LABELS, SPICE_LEVELS, type SpiceLevel } from '../../../shared/constants.ts';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { MenuCategory, MenuItem, OptionGroup } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, SelectField, Switch, TextAreaField, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { randomId } from '../../lib/id.ts';
import { PhotoUpload } from './PhotoUpload.tsx';
import { t } from '../../lib/i18n.ts';

interface ChoiceDraft {
  id: string;
  name: string;
  price: string;
}
interface GroupDraft {
  id: string;
  name: string;
  /** size: pick one, full prices. one: pick one, extra prices. many: add-ons. */
  kind: 'size' | 'one' | 'many';
  choices: ChoiceDraft[];
}

const newId = () => randomId().slice(0, 8);
const newChoice = (): ChoiceDraft => ({ id: newId(), name: '', price: '' });

const toDraft = (group: OptionGroup, dishPrice: number): GroupDraft => ({
  id: group.id,
  name: group.name,
  kind: group.isSize ? 'size' : group.max === 1 && group.min === 1 ? 'one' : 'many',
  choices: group.choices.map((c) => ({
    id: c.id,
    name: c.name,
    price: group.isSize ? fromPaise(dishPrice + c.price) : c.price ? fromPaise(c.price) : '',
  })),
});

export function DishDialog({
  base,
  categories,
  categoryId,
  item,
  pureVeg,
  onClose,
  onSaved,
}: {
  base: string;
  categories: MenuCategory[];
  categoryId: number;
  item?: MenuItem;
  pureVeg: boolean;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [form, setForm] = useState({
    categoryId: item?.categoryId ?? categoryId,
    name: item?.name ?? '',
    description: item?.description ?? '',
    price: item ? fromPaise(item.price) : '',
    isVeg: item?.isVeg ?? true,
    isAvailable: item?.isAvailable ?? true,
    isBestseller: item?.isBestseller ?? false,
    imageUrl: item?.imageUrl ?? '',
    spice: (item?.spice ?? '') as SpiceLevel | '',
  });
  const [groups, setGroups] = useState<GroupDraft[]>(() => item?.optionGroups.map((g) => toDraft(g, item.price)) ?? []);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setGroup = (id: string, change: Partial<GroupDraft>) => setGroups((list) => list.map((g) => (g.id === id ? { ...g, ...change } : g)));

  const sizes = groups.find((g) => g.kind === 'size');

  const save = useMutation({
    mutationFn: async () => {
      // With sizes, the dish costs its cheapest size and the others add the difference.
      const sizePrices = sizes?.choices.filter((c) => c.name.trim()).map((c) => toPaise(c.price)) ?? [];
      if (sizes && sizePrices.some((p) => !p)) throw new Error(t('Enter the full price of each size.'));
      const price = sizePrices.length ? Math.min(...(sizePrices as number[])) : toPaise(form.price);
      if (price === null) throw new Error(t('Enter the price, for example 249 or 249.50.'));
      const optionGroups = groups.map((g) => {
        const choices = g.choices
          .filter((c) => c.name.trim())
          .map((c) => {
            const extra = c.price.trim() === '' ? 0 : toPaise(c.price);
            if (extra === null) throw new Error(t('Check the price of "{0}".', c.name));
            return { id: c.id, name: c.name.trim(), price: g.kind === 'size' ? extra - price : extra };
          });
        const name = g.kind === 'size' ? g.name.trim() || 'Size' : g.name.trim();
        if (!name || !choices.length) throw new Error(t('Give each option group a name and at least one choice.'));
        const one = g.kind !== 'many';
        return { id: g.id, name, min: one ? 1 : 0, max: one ? 1 : choices.length, ...(g.kind === 'size' ? { isSize: true } : {}), choices };
      });
      const body = { ...form, price, isVeg: pureVeg || form.isVeg, optionGroups };
      await (item ? api.put(`${base}/items/${item.id}`, body) : api.post(`${base}/items`, body));
      await onSaved();
    },
    onSuccess: onClose,
  });
  const errors = fieldErrors(save.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      title={item ? t('Edit dish') : t('Add dish')}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="dish-form" loading={save.isPending}>
            {item ? t('Save dish') : t('Add dish')}
          </Button>
        </>
      }
    >
      <form id="dish-form" className="form-grid" onSubmit={submit} onChange={() => save.isError && save.reset()} noValidate>
        <TextField
          className="span-2"
          label={t('Dish name')}
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
          error={errors.name}
          maxLength={80}
        />
        <TextAreaField
          className="span-2"
          label={t('Description')}
          optional
          rows={2}
          maxLength={300}
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          error={errors.description}
        />
        <TextField
          label={t('Price')}
          prefix="₹"
          inputMode="decimal"
          disabled={Boolean(sizes)}
          hint={sizes ? t('Set by the sizes below.') : undefined}
          value={sizes ? '' : form.price}
          onChange={(e) => set('price', e.target.value)}
          error={errors.price}
        />
        <SelectField label={t('Menu section')} value={form.categoryId} onChange={(e) => set('categoryId', Number(e.target.value))}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t('How spicy is it?')}
          optional
          hint={t('Helps us suggest it to customers who like that taste.')}
          value={form.spice}
          onChange={(e) => set('spice', e.target.value as SpiceLevel | '')}
        >
          <option value="">{t('Not spicy or not sure')}</option>
          {SPICE_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(SPICE_LABELS[level])}
            </option>
          ))}
        </SelectField>
        <div className="span-2 switch-row">
          {!pureVeg && <Switch label={t('Vegetarian')} checked={form.isVeg} onChange={(v) => set('isVeg', v)} />}
          <Switch label={t('Bestseller')} checked={form.isBestseller} onChange={(v) => set('isBestseller', v)} />
          <Switch label={t('Available now')} checked={form.isAvailable} onChange={(v) => set('isAvailable', v)} />
        </div>
        <div className="span-2">
          <PhotoUpload label={t('Photo')} name={form.name || 'dish'} value={form.imageUrl} onChange={(url) => set('imageUrl', url)} />
        </div>

        <fieldset className="span-2 options-editor">
          <legend>{t('Choices (size, add-ons)')}</legend>
          {groups.map((group) => (
            <div key={group.id} className="option-editor">
              <div className="option-editor-head">
                {group.kind === 'size' ? (
                  <p className="size-title">
                    <strong>{t('Sizes')}</strong>
                    <span className="muted small block">{t('Type the full price of each size. Example: Regular 150, Large 250.')}</span>
                  </p>
                ) : (
                  <TextField
                    label={t('Group name')}
                    placeholder={group.kind === 'one' ? t('Choose your bread') : t('Extras')}
                    value={group.name}
                    onChange={(e) => setGroup(group.id, { name: e.target.value })}
                    maxLength={60}
                  />
                )}
                <SelectField
                  label={t('Customer')}
                  value={group.kind}
                  onChange={(e) => setGroup(group.id, { kind: e.target.value as GroupDraft['kind'] })}
                >
                  {(group.kind === 'size' || !sizes) && <option value="size">{t('picks a size')}</option>}
                  <option value="one">{t('must pick one')}</option>
                  <option value="many">{t('can add any')}</option>
                </SelectField>
                <Button variant="ghost" size="sm" icon={<Trash2 size={16} />} onClick={() => setGroups((l) => l.filter((g) => g.id !== group.id))}>
                  {t('Remove group')}
                </Button>
              </div>
              {group.choices.map((choice, index) => (
                <div key={choice.id} className="choice-row">
                  <input
                    className="input"
                    aria-label={t('Choice {0} name', index + 1)}
                    placeholder={index === 0 ? t('Regular') : t('Large')}
                    maxLength={60}
                    value={choice.name}
                    onChange={(e) =>
                      setGroup(group.id, { choices: group.choices.map((c) => (c.id === choice.id ? { ...c, name: e.target.value } : c)) })
                    }
                  />
                  <div className="input-wrap">
                    <span className="input-prefix">{group.kind === 'size' ? '₹' : '+₹'}</span>
                    <input
                      className="input"
                      aria-label={group.kind === 'size' ? t('Size {0} full price', index + 1) : t('Choice {0} extra price', index + 1)}
                      inputMode="decimal"
                      placeholder={group.kind === 'size' ? (index === 0 ? '150' : '250') : '0'}
                      value={choice.price}
                      onChange={(e) =>
                        setGroup(group.id, { choices: group.choices.map((c) => (c.id === choice.id ? { ...c, price: e.target.value } : c)) })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('Remove choice {0}', index + 1)}
                    disabled={group.choices.length === 1}
                    onClick={() => setGroup(group.id, { choices: group.choices.filter((c) => c.id !== choice.id) })}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={16} />}
                onClick={() => setGroup(group.id, { choices: [...group.choices, newChoice()] })}
              >
                {group.kind === 'size' ? t('Add size') : t('Add choice')}
              </Button>
            </div>
          ))}
          {!sizes && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() =>
                setGroups((l) => [{ id: newId(), name: '', kind: 'size', choices: [{ ...newChoice(), price: form.price }, newChoice()] }, ...l])
              }
            >
              {t('Add sizes')}
            </Button>
          )}
          {groups.length < 8 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => setGroups((l) => [...l, { id: newId(), name: '', kind: 'many', choices: [newChoice()] }])}
            >
              {t('Add extras or choices')}
            </Button>
          )}
        </fieldset>
        <div className="span-2">
          <FormError message={save.error ? (Object.values(errors)[0] ?? errorMessage(save.error)) : null} />
        </div>
      </form>
    </Modal>
  );
}
