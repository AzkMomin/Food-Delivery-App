// On the website, riders are sent to the Rider app: it keeps sharing their
// location while the phone is locked, which a website cannot do.
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { useSignOut } from '../../components/layout/AccountMenu.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { AuthShell } from '../auth/AuthShell.tsx';
import { t } from '../../lib/i18n.ts';

export default function GetRiderApp() {
  const { user } = useAuth();
  const { settings } = useConfig();
  const signOut = useSignOut();
  const { riderAppAndroidUrl: android, riderAppIosUrl: ios } = settings;

  return (
    <AuthShell title={t('Riders use the Wahh! Zaika Rider app')}>
      <div className="get-app">
        <img src="/app-icons/rider.png" alt="" width={52} height={52} className="get-app-icon" />
        <p>
          {t('The app keeps sharing your location while your phone is locked, so customers can follow their food. Install it and log in with the same phone number.')}
</p>
      </div>
      <div className="stack tight">
        {android ? (
          <a className={buttonClass({ size: 'lg', block: true })} href={android} rel="noreferrer">
            {t('Download for Android')}
</a>
        ) : (
          <p className="notice">{t('Android: ask your manager for the download link.')}</p>
        )}
        {ios ? (
          <a className={buttonClass({ variant: 'secondary', size: 'lg', block: true })} href={ios} rel="noreferrer">
            {t('Get it for iPhone')}
</a>
        ) : (
          <p className="notice">{t('On an iPhone, no app is needed: open this website on the iPhone and log in as a delivery rider.')}</p>
        )}
      </div>
      {user?.role === 'rider' && (
        <Button variant="ghost" onClick={() => void signOut()}>
          {t('Log out')}
</Button>
      )}
    </AuthShell>
  );
}
