import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmAsync } from '../utils/confirmDialog';
import { baskaSahibinIzleriniSil, bekleyenIsDokumu } from '../services/auth/cikisTemizligi';

/** Bekleyen işin uyarı metni; bekleyen yoksa `null`. */
export function bekleyenIsMetni(
  t: (anahtar: string, secenek: { n: number }) => string,
  { kaymak, trakt }: { kaymak: number; trakt: number },
  anahtar: 'cikisBekleyenMetin' | 'hesapDegisimBekleyenMetin',
): string | null {
  return [
    kaymak > 0 ? t(`settings:${anahtar}`, { n: kaymak }) : null,
    trakt > 0 ? t('settings:traktBekleyenMetin', { n: trakt }) : null,
  ].filter(Boolean).join('\n\n') || null;
}

/**
 * M525 (d) — hesap değişecekse (Trakt bağlama → oturum yeni Trakt'a geçer, Hesap Seç → bir hesap
 * silinir/oturum geçer) ve cihazda gönderilmemiş işaretleme varsa ÖNCE sor. D11 ile aynı karar:
 * *«kullanıcının çevrimdışı emeklerini sessizce silmek… sinirlendirir»*. Dönüş: devam edilsin mi.
 */
export function useBekleyenIsOnayi() {
  const { t } = useTranslation(['settings', 'common']);
  return useCallback(async (): Promise<boolean> => {
    const metin = bekleyenIsMetni(t, await bekleyenIsDokumu(), 'hesapDegisimBekleyenMetin');
    if (!metin) return true;
    return confirmAsync(
      t('settings:cikisBekleyenBaslik'),
      metin,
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
    const metin = bekleyenIsMetni(t, await bekleyenIsDokumu(kim), 'hesapDegisimBekleyenMetin');
    if (!metin) {
      // Not temizliği girişi durdurmaz: kayıt sahibine bağlı, başka hesapta okunmaz.
      await baskaSahibinIzleriniSil(kim, true).catch(() => {});
      return true;
    }
    const onay = await confirmAsync(
      t('settings:cikisBekleyenBaslik'),
      metin,
      t('settings:yineDeDevam'),
      t('common:cancel')
    );
    if (onay) await baskaSahibinIzleriniSil(kim);
    return onay;
  }, [t]);
}
