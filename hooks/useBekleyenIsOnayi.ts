import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmAsync } from '../utils/confirmDialog';
import { baskaSahibinIzleriniSil, bekleyenIsSayilari, bekleyenIsSayisi } from '../services/auth/cikisTemizligi';

/**
 * M525 (d) — hesap değişecekse (Trakt bağlama → oturum yeni Trakt'a geçer, Hesap Seç → bir hesap
 * silinir/oturum geçer) ve cihazda gönderilmemiş işaretleme varsa ÖNCE sor. D11 ile aynı karar:
 * *«kullanıcının çevrimdışı emeklerini sessizce silmek… sinirlendirir»*. Dönüş: devam edilsin mi.
 */
export function useBekleyenIsOnayi() {
  const { t } = useTranslation(['settings', 'common']);
  return useCallback(async (): Promise<boolean> => {
    const n = await bekleyenIsSayisi();
    if (n === 0) return true;
    return confirmAsync(
      t('settings:cikisBekleyenBaslik'),
      t('settings:hesapDegisimBekleyenMetin', { n }),
      t('settings:yineDeDevam'),
      t('common:cancel')
    );
  }, [t]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * v1.0.4 · Ç7 · Girişten (ve yeni hesap açılmadan) ÖNCE: cihazda BAŞKA hesabın gönderilmemiş işi varsa
 * sorulur (D11: sessizce silmek sinirlendirir). Onayda öbür hesapların izleri silinir; vazgeçilirse giriş
 * yapılmaz, kuyruk durur. `sahip` = giriş yanıtındaki `users.id`; `'yeni'` = açılacak hesap (hepsi başka).
 * Sahip bilinmiyorsa sorulmaz ve silinmez: başka hesabın işi diskte sahibinin anahtarında görünmeden kalır.
 */
export function useBaskaHesapOnayi() {
  const { t } = useTranslation(['settings', 'common']);
  return useCallback(async (sahip: string | null | undefined | 'yeni'): Promise<boolean> => {
    if (sahip !== 'yeni' && !(typeof sahip === 'string' && UUID.test(sahip))) return true;
    const kim = sahip === 'yeni' ? null : sahip;
    const { baska } = await bekleyenIsSayilari(kim);
    if (baska === 0) return true;
    const onay = await confirmAsync(
      t('settings:cikisBekleyenBaslik'),
      t('settings:hesapDegisimBekleyenMetin', { n: baska }),
      t('settings:yineDeDevam'),
      t('common:cancel')
    );
    if (onay) await baskaSahibinIzleriniSil(kim);
    return onay;
  }, [t]);
}
