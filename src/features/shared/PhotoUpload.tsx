import { ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { errorMessage } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { uploadPhoto } from '../../lib/image.ts';
import { t } from '../../lib/i18n.ts';

export function PhotoUpload({ label, value, onChange, name }: { label: string; value: string; onChange: (url: string) => void; name: string }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange(await uploadPhoto(file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`field photo-field ${error ? 'has-error' : ''}`}>
      <span className="label">{label}</span>
      <div className="photo-row">
        <FoodArt src={value} name={name || label} />
        <div className="photo-actions">
          <label htmlFor={id} className={`btn btn-secondary btn-sm ${busy ? 'disabled' : ''}`}>
            <ImagePlus size={16} aria-hidden="true" />
            <span>{busy ? t('Uploading…') : value ? t('Change photo') : t('Upload photo')}</span>
          </label>
          <input id={id} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} disabled={busy} />
          {value && (
            <Button variant="ghost" size="sm" icon={<Trash2 size={16} />} onClick={() => onChange('')}>
              {t('Remove')}
            </Button>
          )}
        </div>
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
