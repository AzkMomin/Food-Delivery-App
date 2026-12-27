// Photos of a rider's papers: Aadhaar, vehicle RC, PAN and licence. The rider and the office can
// add them. The pictures are private, so each one is fetched with the login, not from a link.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CircleAlert, CircleCheck, Eye, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { RIDER_DOCUMENTS, type RiderDocumentKind } from '../../../shared/constants.ts';
import type { RiderFile } from '../../../shared/types.ts';
import { api, errorMessage, request, requestBlob } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { formatDate } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { shrinkPhoto } from '../../lib/image.ts';
import { useToast } from '../../state/toast.tsx';

export const riderFileKey = (id: number) => ['rider-file', id];
export const useRiderFile = (id: number) =>
  useQuery({ queryKey: riderFileKey(id), queryFn: () => api.get<{ file: RiderFile }>(`/rider-files/${id}`) });

/** Text on a card must stay readable, so these are kept larger than other photos. */
const DOCUMENT_SIDE = 1600;

export function RiderDocuments({ riderId, canRemove = false }: { riderId: number; canRemove?: boolean }) {
  const query = useRiderFile(riderId);
  const [viewing, setViewing] = useState<{ kind: RiderDocumentKind; label: string } | null>(null);
  return (
    <Loadable query={query}>
      {({ file }) => (
        <>
          <ul className="document-list">
            {RIDER_DOCUMENTS.map(({ kind, label }) => (
              <DocumentRow
                key={kind}
                riderId={riderId}
                kind={kind}
                label={t(label)}
                uploadedAt={file.documents.find((d) => d.kind === kind)?.uploadedAt ?? null}
                canRemove={canRemove}
                onView={() => setViewing({ kind, label: t(label) })}
              />
            ))}
          </ul>
          {viewing && <DocumentViewer riderId={riderId} kind={viewing.kind} label={viewing.label} onClose={() => setViewing(null)} />}
        </>
      )}
    </Loadable>
  );
}

function DocumentRow({
  riderId,
  kind,
  label,
  uploadedAt,
  canRemove,
  onView,
}: {
  riderId: number;
  kind: RiderDocumentKind;
  label: string;
  uploadedAt: string | null;
  canRemove: boolean;
  onView: () => void;
}) {
  const id = useId();
  const client = useQueryClient();
  const toast = useToast();
  const path = `/rider-files/${riderId}/documents/${kind}`;
  const onSaved = (data: { file: RiderFile }) => {
    client.setQueryData(riderFileKey(riderId), data);
    client.removeQueries({ queryKey: ['rider-document', riderId, kind] });
    void client.invalidateQueries({ queryKey: ['admin-users'] });
  };
  const upload = useMutation({
    mutationFn: async (file: File) => request<{ file: RiderFile }>(path, { method: 'PUT', file: await shrinkPhoto(file, DOCUMENT_SIDE) }),
    onSuccess: (data) => {
      onSaved(data);
      toast.success(t('{0} saved', label));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => api.delete<{ file: RiderFile }>(path),
    onSuccess: onSaved,
    onError: (error) => toast.error(errorMessage(error)),
  });
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) upload.mutate(file);
  };
  return (
    <li>
      {uploadedAt ? (
        <CircleCheck className="document-ok" size={20} aria-hidden="true" />
      ) : (
        <CircleAlert className="document-missing" size={20} aria-hidden="true" />
      )}
      <div>
        <strong>{label}</strong>
        <span className="muted small">{uploadedAt ? t('Uploaded on {0}', formatDate(uploadedAt)) : t('Not uploaded yet')}</span>
      </div>
      <div className="document-actions">
        {uploadedAt && (
          <Button size="sm" variant="secondary" icon={<Eye size={15} />} onClick={onView} aria-label={t('See {0}', label)}>
            {t('See')}
          </Button>
        )}
        <label htmlFor={id} className={`btn btn-sm ${uploadedAt ? 'btn-secondary' : 'btn-primary'} ${upload.isPending ? 'disabled' : ''}`}>
          <Camera size={15} aria-hidden="true" />
          <span>{upload.isPending ? t('Uploading…') : uploadedAt ? t('Change photo') : t('Upload photo')}</span>
        </label>
        <input
          id={id}
          className="sr-only"
          type="file"
          accept="image/*"
          aria-label={t('Photo of {0}', label)}
          onChange={pick}
          disabled={upload.isPending}
        />
        {uploadedAt && canRemove && (
          <Button size="sm" variant="ghost" icon={<Trash2 size={15} />} onClick={() => remove.mutate()} loading={remove.isPending}>
            {t('Remove')}
          </Button>
        )}
      </div>
    </li>
  );
}

function DocumentViewer({ riderId, kind, label, onClose }: { riderId: number; kind: RiderDocumentKind; label: string; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['rider-document', riderId, kind],
    queryFn: () => requestBlob(`/rider-files/${riderId}/documents/${kind}`),
    gcTime: 0, // private: not kept once the window is closed
    staleTime: 0,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const made = URL.createObjectURL(query.data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [query.data]);
  return (
    <Modal title={label} onClose={onClose} size="lg">
      <Loadable query={query}>
        {() => (url ? <img className="document-photo" src={url} alt={label} /> : <Skeleton className="document-photo" />)}
      </Loadable>
    </Modal>
  );
}
