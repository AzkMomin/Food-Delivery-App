// Website page listing the three phone apps. Riders must use theirs; everyone else may
// use the app or the website.
import { APP_NAMES, TEST_APK, type AppKind } from '../../../shared/constants.ts';
import { buttonClass } from '../../components/ui/Button.tsx';
import { useConfig } from '../../state/config.tsx';
import { AuthShell } from '../auth/AuthShell.tsx';
import { t } from '../../lib/i18n.ts';

const ABOUT: Record<AppKind, string> = {
  customer: t('Order food and follow your delivery.'),
  rider: t('For delivery partners. Riders work only from this app.'),
  partner: t('For restaurants, admins and owners: orders, menu and sales.'),
};

export default function GetAppsPage() {
  const { settings } = useConfig();
  const android: Record<AppKind, string> = {
    customer: TEST_APK.customer,
    rider: settings.riderAppAndroidUrl || TEST_APK.rider,
    partner: TEST_APK.partner,
  };
  const iphone: Partial<Record<AppKind, string>> = { rider: settings.riderAppIosUrl || undefined };

  return (
    <AuthShell title={t('Get the app')} intro={t('Log in to any app with the same phone number you use here.')} wide>
      <ul className="app-list">
        {(Object.keys(ABOUT) as AppKind[]).map((kind) => (
          <li key={kind} className="app-row">
            <img src={`/app-icons/${kind}.png`} alt="" width={56} height={56} />
            <h2>{APP_NAMES[kind]}</h2>
            <p>{ABOUT[kind]}</p>
            <div className="app-actions">
              <a className={buttonClass({ size: 'sm' })} href={android[kind]} rel="noreferrer">
                {t('Download for Android')}
              </a>
              {iphone[kind] ? (
                <a className={buttonClass({ size: 'sm', variant: 'secondary' })} href={iphone[kind]} rel="noreferrer">
                  {t('Get it for iPhone')}
                </a>
              ) : (
                <span className="muted">{t('iPhone: use this website in Safari or Chrome')}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="muted">
        {t(
          'Android may ask you to allow installing apps from your browser. That is expected for these test versions, until the apps are on Google Play.',
        )}
      </p>
    </AuthShell>
  );
}
