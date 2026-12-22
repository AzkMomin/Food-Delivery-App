// The language is loaded first, because the screens read their texts while loading.
import { loadLanguage } from './lib/i18n.ts';

void loadLanguage().then(() => import('./start.tsx'));
