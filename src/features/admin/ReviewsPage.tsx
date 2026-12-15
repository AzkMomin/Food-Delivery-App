import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Review } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader, RatingPill } from '../../components/ui/Misc.tsx';
import { formatDate } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

export default function AdminReviewsPage() {
  const { settings } = useConfig();
  const toast = useToast();
  const client = useQueryClient();
  usePageTitle('Reviews', settings.appName);
  const query = useQuery({ queryKey: ['admin-reviews'], queryFn: () => api.get<{ reviews: Review[] }>('/admin/reviews') });
  const toggle = useMutation({
    mutationFn: (review: Review) => api.patch(`/admin/reviews/${review.id}`, { isHidden: !review.isHidden }),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () => client.invalidateQueries({ queryKey: ['admin-reviews'] }),
  });

  return (
    <div>
      <PageHeader title="Reviews" subtitle="Hidden reviews are not shown and do not count towards ratings." />
      <Loadable query={query}>
        {({ reviews }) =>
          reviews.length ? (
            <ul className="manage-list panel">
              {reviews.map((review) => (
                <li key={review.id}>
                  <RatingPill rating={review.rating} count={1} />
                  <div className="manage-main">
                    <strong>{review.restaurantName}</strong>
                    {review.isHidden && <Badge tone="red">Hidden</Badge>}
                    <span>{review.comment || <span className="muted">No comment</span>}</span>
                    <span className="muted small">
                      {review.customerName}, order #{review.orderId}, {formatDate(review.createdAt)}
                      {review.riderRating ? `. Rider rated ${review.riderRating}/5` : ''}
                    </span>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => toggle.mutate(review)} loading={toggle.isPending && toggle.variables?.id === review.id}>
                    {review.isHidden ? 'Show' : 'Hide'}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No reviews yet" text="Customers can rate an order after it is delivered." />
          )
        }
      </Loadable>
    </div>
  );
}
