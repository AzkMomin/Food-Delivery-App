import { Link } from 'react-router';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState } from '../../components/ui/Feedback.tsx';
import { useAuth } from '../../state/auth.tsx';

export function PartnerPending() {
  const { refresh } = useAuth();
  return (
    <EmptyState
      title="Your application is being reviewed"
      text="Orders and earnings open once our team approves your restaurant. Add your menu and details meanwhile."
      action={
        <div className="row-actions">
          <Link className={buttonClass()} to="/partner/menu">
            Set up menu
          </Link>
          <Button variant="secondary" onClick={() => void refresh()}>
            Check again
          </Button>
        </div>
      }
    />
  );
}
