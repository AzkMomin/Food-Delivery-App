import { Link } from 'react-router';
import { buttonClass } from './Button.tsx';
import { EmptyState } from './Feedback.tsx';
import { t } from '../../lib/i18n.ts';

export function NotFound() {
  return (
    <EmptyState
      title={t('Page not found')}
      text={t('The link may be old or mistyped.')}
      action={
        <Link className={buttonClass()} to="/">
          {t('Go to the home page')}
        </Link>
      }
    />
  );
}
