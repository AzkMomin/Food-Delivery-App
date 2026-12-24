// Choose size and add-ons before adding a dish to the cart.
import { useState } from 'react';
import type { MenuItem, OptionGroup } from '../../../shared/types.ts';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Stepper } from '../../components/ui/Misc.tsx';
import { useMoney } from '../../state/config.tsx';
import type { NewCartLine } from '../../state/cart.tsx';
import { t } from '../../lib/i18n.ts';

function groupHint(group: OptionGroup) {
  if (group.min === 1 && group.max === 1) return t('Required');
  if (group.min > 0) return t('Choose at least {0}', group.min);
  return group.max >= group.choices.length ? t('Optional') : t('Choose up to {0}', group.max);
}

export function ItemDialog({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (line: NewCartLine) => void }) {
  const money = useMoney();
  const [quantity, setQuantity] = useState(1);
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(item.optionGroups.map((g) => [g.id, g.min === 1 && g.max === 1 && g.choices[0] ? [g.choices[0].id] : []])),
  );

  const chosen = item.optionGroups.map((group) => ({
    group,
    choices: group.choices.filter((c) => picked[group.id]?.includes(c.id)),
  }));
  const unitPrice = item.price + chosen.flatMap((c) => c.choices).reduce((sum, c) => sum + c.price, 0);
  const sized = item.optionGroups.some((g) => g.isSize);
  const complete = chosen.every(({ group, choices }) => choices.length >= group.min && choices.length <= group.max);

  function toggle(group: OptionGroup, choiceId: string) {
    setPicked((current) => {
      const now = current[group.id] ?? [];
      if (group.max === 1) return { ...current, [group.id]: now.includes(choiceId) && group.min === 0 ? [] : [choiceId] };
      return { ...current, [group.id]: now.includes(choiceId) ? now.filter((id) => id !== choiceId) : [...now, choiceId] };
    });
  }

  function add() {
    onAdd({
      menuItemId: item.id,
      name: item.name,
      isVeg: item.isVeg,
      unitPrice,
      quantity,
      options: chosen.flatMap((c) => c.choices.map((choice) => choice.name)),
      selections: chosen.filter((c) => c.choices.length).map((c) => ({ groupId: c.group.id, choiceIds: c.choices.map((x) => x.id) })),
    });
    onClose();
  }

  return (
    <Modal
      title={item.name}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Stepper value={quantity} onChange={setQuantity} min={1} label={item.name} />
          <Button onClick={add} disabled={!complete}>
            {t('Add for {0}', money(unitPrice * quantity))}
          </Button>
        </>
      }
    >
      <p className="muted">
        <VegMark veg={item.isVeg} /> {item.description || (sized ? '' : money(item.price))}
      </p>
      {item.optionGroups.map((group) => (
        <fieldset key={group.id} className="option-group">
          <legend>
            {group.isSize ? t('Choose a size') : group.name} <span className="muted">{groupHint(group)}</span>
          </legend>
          {group.choices.map((choice) => {
            const checked = picked[group.id]?.includes(choice.id) ?? false;
            const single = group.max === 1;
            const full = !single && !checked && (picked[group.id]?.length ?? 0) >= group.max;
            return (
              <label key={choice.id} className="option">
                <input
                  type={single && group.min === 1 ? 'radio' : 'checkbox'}
                  name={group.id}
                  checked={checked}
                  disabled={full}
                  onChange={() => toggle(group, choice.id)}
                />
                <span>{choice.name}</span>
                <span className="price">{group.isSize ? money(item.price + choice.price) : choice.price > 0 ? `+${money(choice.price)}` : ''}</span>
              </label>
            );
          })}
        </fieldset>
      ))}
    </Modal>
  );
}
