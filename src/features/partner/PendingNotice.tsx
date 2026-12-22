import { Link } from 'react-router';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState } from '../../components/ui/Feedback.tsx';
import { useAuth } from '../../state/auth.tsx';
import { t } from '../../lib/i18n.ts';

export function PartnerPending() {
  const { refresh } = useAuth();
  return (
    <EmptyState
      title={t('Your application is being reviewed')}
      text={t('Orders and earnings open once our team approves your restaurant. Add your menu and details meanwhile.')}
      action={
        <div className="row-actions">
          <Link className={buttonClass()} to="/partner/menu">
            {t('Set up menu')}
          </Link>
          <Button variant="secondary" onClick={() => void refresh()}>
            {t('Check again')}
          </Button>
        </div>
      }
    />
  );
}
