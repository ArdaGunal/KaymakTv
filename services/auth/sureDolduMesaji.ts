import i18n from '../../locales';
import { notify } from '../../utils/confirmDialog';

/**
 * v1.0.4 · Ç7: oturum süresi dolunca (Google belgesi ya da Trakt oturumu) açık uyarı; kişi sessizce
 * misafire düşmez. Bekleyen işaret yoksa yalnız ilk cümle.
 */
export function sureDolduMesajiniGoster(bekleyen: number): Promise<void> {
  return notify(i18n.t('settings:oturumSuresiDoldu'), bekleyen > 0 ? i18n.t('settings:oturumSuresiDolduBekleyen') : '');
}
