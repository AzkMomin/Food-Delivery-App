// Terms, privacy and refund pages. The owner writes the text in Settings.
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { api, ApiError } from '../../api/client.ts';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { NotFound } from '../../components/ui/NotFound.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { t } from '../../lib/i18n.ts';

export default function PolicyPage() {
  const { slug = '' } = useParams();
  const { settings } = useConfig();
  const query = useQuery({
    queryKey: ['policy', slug],
    queryFn: () => api.get<{ title: string; text: string }>(`/policies/${encodeURIComponent(slug)}`),
  });
  usePageTitle(query.data?.title ?? t('Policy'), settings.appName);
  if (query.error instanceof ApiError && query.error.status === 404) return <NotFound />;
  return (
    <Loadable query={query}>
      {({ title, text }) => (
        <article className="policy">
          <h1>{title}</h1>
          <p>{text}</p>
        </article>
      )}
    </Loadable>
  );
}
