// A new order waits here: approve it (the restaurant gets it at once) or decline it with a reason.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { useToast } from '../../state/toast.tsx';

/** Every list that shows orders, after one changed. */
export function useRefreshOrders() {
  const client = useQueryClient();
  return () =>
    Promise.all(['admin-live', 'admin-order', 'admin-orders', 'admin-overview'].map((key) => client.invalidateQueries({ queryKey: [key] })));
}

export function ApprovalButtons({ id, orderNo }: { id: number; orderNo: string }) {
  const toast = useToast();
  const refresh = useRefreshOrders();
  const [declining, setDeclining] = useState(false);
  const approve = useMutation({
    mutationFn: () => api.post(`/admin/orders/${id}/status`, { status: 'placed' }),
    onSuccess: () => toast.success(`Order #${orderNo} sent to the restaurant`),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  return (
    // Inside a table row that opens the order: a tap here must not open it.
    <span className="approval-buttons" onClick={(e) => e.stopPropagation()}>
      <Button size="sm" icon={<Check size={15} />} onClick={() => approve.mutate()} loading={approve.isPending}>
        Approve
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDeclining(true)} disabled={approve.isPending}>
        Decline
      </Button>
      {declining && (
        <ConfirmDialog
          title={`Decline order #${orderNo}?`}
          message="The restaurant will not get it. The customer sees your reason."
          reasonLabel="Reason"
          confirmLabel="Decline order"
          danger
          onClose={() => setDeclining(false)}
          onConfirm={async (reason) => {
            await api.post(`/admin/orders/${id}/status`, { status: 'cancelled', reason });
            await refresh();
          }}
        />
      )}
    </span>
  );
}
