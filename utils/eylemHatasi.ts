import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import i18n from '../locales/index';
import { notify } from './confirmDialog';
import { KaymakListeHatasi } from '../services/api/kaymakListeler';
import { listeHataMetni } from './listeHataMetni';

export function eylemHatasiniBildir(error: unknown) {
  notify(i18n.t('common:error'), error instanceof KaymakListeHatasi
    ? listeHataMetni(i18n.t, error) : i18n.t(akisYazimHataAnahtari(error) ?? 'common:actionFailedMessage'));
}

/**
 * Kullanıcının başlattığı kütüphane yazımı düşerse görünür hata verir (AI_RULES: sessiz
 * başarısızlık yasak; M575: ağ kesintisinde film işareti sessizce geri dönüyordu).
 * Teknik iz mutasyon katmanında `logError` ile kalır.
 */
export const eylemHatasiGoster = (islem: Promise<unknown>): Promise<void> => {
  const guncel = oturumKorumasiniAl();
  return islem.then(
    () => undefined,
    (error) => {
      if (guncel()) eylemHatasiniBildir(error);
    },
  );
};
