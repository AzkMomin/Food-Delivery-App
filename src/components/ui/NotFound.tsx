import { Link } from 'react-router';
import { buttonClass } from './Button.tsx';
import { EmptyState } from './Feedback.tsx';

export function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      text="The link may be old or mistyped."
      action={
        <Link className={buttonClass()} to="/">
          Go to the home page
        </Link>
      }
    />
  );
}
