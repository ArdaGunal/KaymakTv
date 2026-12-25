import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { confirmAsync, notify } from '../utils/confirmDialog';
import { logError } from '../utils/errorLog';
import { digerCihazlardanCik } from '../services/api/oturumYonetimi';
import { belgeDegisimiAyarla } from '../services/auth/oturumDenetimi';
import { belgeKilidi } from '../services/auth/oturumBelgesi';
import { oturumDiskIsi } from '../services/auth/sessionEpoch';
import * as SecureStore from '../utils/secureStorage';

/**
 * Trakt kasası Faz 6 · Ayarlar satırı: onay → Worker → bu cihazın oturumunu yeni belgeye geçir.
 * Kasası kopmuş Trakt'lı hesapta bu cihaz da yeniden Trakt'a girer (K5: Trakt'sız Google oturumu yok).
 *
 * v1.0.4 · Ç7 Kenar 1: belgeyi değiştirdiği için sessiz yenilemeyle aynı kilidi kullanır (sekmeler arası
 * da). İstekten ÖNCE diske iz bırakır: yanıt kaybolur ve elimizdeki belge ölürse sonraki 401 «süre
 * doldu» yolundan gider, işaretler korunur. İz yeni belge yazılınca, sunucu yanıt verirse ya da çıkışta silinir.
 */
export function useDigerCihazlardanCik() {
  const { saveTokens, saveGoogleSession, removeKeys } = useAuth();
  const router = useRouter();
  const { t } = useTranslation(['settings', 'common']);
  const [calisiyor, setCalisiyor] = useState(false);

  const calistir = useCallback(async () => {
    if (calisiyor) return;
    const onay = await confirmAsync(
      t('settings:digerCihazlarBaslik'),
      t('settings:digerCihazlarOnay'),
      t('settings:digerCihazlarOnayDugme'),
      t('common:cancel')
    );
    if (!onay) return;
    setCalisiyor(true);
    belgeDegisimiAyarla(true);
    try {
      await belgeKilidi(async () => {
        await oturumDiskIsi(() => SecureStore.setItemAsync('kaymakBelgeDegisimi', '1'));
        let r: Awaited<ReturnType<typeof digerCihazlardanCik>>;
        try {
          r = await digerCihazlardanCik();
        } catch (e) {
          // Sunucu yanıt verdiyse (ya da istek hiç gitmediyse) sürüm artmadı: iz kalkar. Yanıt yoksa (ağ) iz kalır.
          if ((e as { kod?: string })?.kod !== 'ag') await oturumDiskIsi(() => SecureStore.deleteItemAsync('kaymakBelgeDegisimi'));
          throw e;
        }
        if (r.traktli && !r.erisim) {
          await removeKeys();
          notify(t('settings:digerCihazlarBaslik'), t('settings:digerCihazlarTraktIleGir'));
          router.replace('/(public)/settings');
          return;
        }
        if (r.erisim) await saveTokens(r.erisim, r.kaymakOturum);
        else await saveGoogleSession(r.kaymakOturum);
        notify(t('settings:digerCihazlarBaslik'), t('settings:digerCihazlarTamam'));
      });
    } catch (e) {
      logError('digerCihazlardanCik', e as Error);
      notify(t('common:error'), t('settings:digerCihazlarHata'));
    } finally {
      belgeDegisimiAyarla(false);
      setCalisiyor(false);
    }
  }, [calisiyor, t, removeKeys, saveTokens, saveGoogleSession, router]);

  return { calistir, calisiyor };
}
