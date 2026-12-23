import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions } from '../context/LibraryContext';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import type { PuanHedefi } from '../services/library/mutations/puanYazimi';
import { notify } from '../utils/confirmDialog';

interface PuanSecenekleri {
  /** Yüzeye özel genel hata metni; yoksa dizi/film ve bölümün ortak metinleri. */
  hataMetni?: string;
  /** Ekranın gösterdiği puan; mağazada kayıt yoksa hatada buna dönülür. */
  bilinen?: number | null;
  /** Puan geri alındığında ekranın kendi kopyası da dönsün diye. */
  geriAlindi?: (onceki: number | null) => void;
}

const metin = (tur: PuanHedefi['tur'], puan: number | null) => tur === 'episode'
  ? (puan == null ? 'common:episodeRatingRemoveError' : 'common:episodeRatingSaveError')
  : (puan == null ? 'common:ratingRemoveError' : 'common:ratingSaveError');

/**
 * Puan veren her yüzeyin ortak ucu: misafir uyarısı, yazım ve hata metni. `puan: null` siler.
 * Döner: yazıldı mı. Yazım kuralları `services/library/mutations/puanYazimi.ts`'te.
 */
export function usePuanYaz() {
  const { t } = useTranslation(['common', 'feed']);
  const { isGuest } = useAuth();
  const { puaniYaz } = useLibraryActions();

  return useCallback(async (hedef: PuanHedefi, puan: number | null, { hataMetni, bilinen, geriAlindi }: PuanSecenekleri = {}): Promise<boolean> => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return false;
    }
    const genelMetin = hataMetni ?? metin(hedef.tur, puan);
    const sonuc = await puaniYaz(hedef, puan, bilinen);
    if (sonuc.durum === 'kimliksiz') notify(t('common:error'), t(genelMetin));
    if (sonuc.durum === 'hata') {
      console.error(sonuc.hata);
      geriAlindi?.(sonuc.onceki);
      notify(t('common:error'), t(akisYazimHataAnahtari(sonuc.hata) ?? genelMetin));
    }
    return sonuc.durum === 'tamam';
  }, [isGuest, puaniYaz, t]);
}
