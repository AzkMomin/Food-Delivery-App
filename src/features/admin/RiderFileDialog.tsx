// A rider's papers and details, for admins and owners. Works before the rider is approved, too.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { RiderFile } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { useToast } from '../../state/toast.tsx';
import { RiderDocuments, riderFileKey, useRiderFile } from '../shared/RiderDocuments.tsx';
import { RiderFields, type RiderValues } from '../shared/RiderFields.tsx';

export function RiderFileDialog({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const query = useRiderFile(id);
  return (
    <Modal title={`${name}: documents and details`} size="lg" onClose={onClose}>
      <h3>Documents</h3>
      <RiderDocuments riderId={id} canRemove />
      <p className="muted small">Only this rider, admins and owners can open these photos.</p>
      <h3>Details</h3>
      <Loadable query={query}>{({ file }) => <DetailsForm key={id} file={file} />}</Loadable>
    </Modal>
  );
}

function DetailsForm({ file }: { file: RiderFile }) {
  const client = useQueryClient();
  const toast = useToast();
  const [email, setEmail] = useState(file.email);
  const [values, setValues] = useState<RiderValues>({ ...file.details, vehicleType: file.vehicleType, vehicleNumber: file.vehicleNumber });
  const save = useMutation({
    mutationFn: () => api.put<{ file: RiderFile }>(`/rider-files/${file.riderId}`, { ...values, email }),
    onSuccess: (data) => {
      client.setQueryData(riderFileKey(file.riderId), data);
      void client.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success('Details saved');
    },
  });
  const errors = fieldErrors(save.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <TextField label="Mobile number" value={file.phone} readOnly disabled hint="The rider logs in with this number." />
      <TextField
        label="Email"
        optional
        type="email"
        autoComplete="off"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <RiderFields values={values} errors={errors} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />
      <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
      <div>
        <Button type="submit" loading={save.isPending}>
          Save details
        </Button>
      </div>
    </form>
  );
}
