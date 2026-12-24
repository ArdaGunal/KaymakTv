import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useOneGelince } from '../features/feed/hooks/useOneGelince';
import { getMyProfile } from '../features/feed/services/profile';
import { googleBagla, GirisYontemiHatasi } from '../services/api/girisYontemi';
import { traktBaglamaNiyetiYaz } from '../services/auth/baglamaNiyeti';
import { oturumKusagi } from '../services/auth/sessionEpoch';
import { hesapSecDurumuKoy } from '../store/hesapSecStore';
import { notify } from '../utils/confirmDialog';
import { girisYontemiHataMetni } from '../utils/girisYontemiHataMetni';
import { useBagliTraktHesabi } from './useBagliTraktHesabi';
import { useBekleyenIsOnayi } from './useBekleyenIsOnayi';

/**
 * Kimlik Faz 5 (M520) · D3 — Ayarlar → «Giriş yöntemleri».
 * Durum sunucudan (`googleBagli`/`traktBagli`); oturum türü yedek (Worker eskiyse).
 *  - Google-only → «Trakt'ı bağla»: niyet yazılır, giriş ekranında Trakt OAuth; token oturum
 *    AÇMAZ, `/bagla`'ya gider (`useTraktBaglamaTamamla`).
 *  - Trakt'lı → «Google'ı bağla» (yalnız Google girişi açıkken): ID token → `/bagla`.
 * Çakışma → Hesap Seç ekranı.
 */
export function useGirisYontemleri() {
  const { accessToken, authProvider, isGuest } = useAuth();
  const router = useRouter();
  const { t } = useTranslation(['settings', 'common']);
  /**
   * Son okumanın sonucu, ait olduğu oturumla (`veri: null` = okunamadı). Başka oturumunki
   * yok sayılır: hesap değişince eskisinin «bağlı» bilgisi görünmez, geç yanıtı da yazılmaz.
   */
  const [sonuc, setSonuc] = useState<{ kusak: number; veri: { googleBagli: boolean; traktBagli: boolean } | null } | null>(null);
  const okundu = sonuc?.kusak === oturumKusagi();
  const sunucu = okundu ? sonuc?.veri ?? null : null;
  const [calisiyor, setCalisiyor] = useState(false);
  const traktAdi = useBagliTraktHesabi(authProvider === 'trakt');
  const bekleyenIsOnayi = useBekleyenIsOnayi();

  const tazele = useCallback(() => {
    if (!accessToken || isGuest) return;
    const kusak = oturumKusagi();
    getMyProfile(accessToken)
      .then((p) => ({ googleBagli: p.googleBagli, traktBagli: p.traktBagli }))
      .catch(() => null)
      .then((veri) => { if (kusak === oturumKusagi()) setSonuc({ kusak, veri }); });
  }, [accessToken, isGuest]);
  useEffect(tazele, [tazele]);

  const traktBagli = sunucu?.traktBagli || authProvider === 'trakt';
  const googleBagli = sunucu?.googleBagli || authProvider === 'google';

  const traktBaglaBaslat = useCallback(async () => {
    // M525 (d): bağlanınca oturum yeni Trakt'a geçer (tam temizlik) — bekleyen iş varsa önce sor.
    if (!(await bekleyenIsOnayi())) return;
    await traktBaglamaNiyetiYaz();
    router.push('/(public)/settings');
  }, [router, bekleyenIsOnayi]);

  const googleIleBagla = useCallback(
    async (idToken: string, nonce?: string) => {
      if (!accessToken || calisiyor) return;
      setCalisiyor(true);
      try {
        const s = await googleBagla(accessToken, idToken, nonce);
        if (s.durum === 'cakisma') {
          hesapSecDurumuKoy({ bilet: s.bilet, yontem: s.yontem, hesaplar: s.hesaplar });
          router.push('/(protected)/hesap-sec');
        } else {
          notify(t('settings:baglandiBaslik'), t('settings:googleBaglandiMetin'));
          tazele();
        }
      } catch (e) {
        notify(t('common:error'), girisYontemiHataMetni(t, e instanceof GirisYontemiHatasi ? e.kod : 'bilinmeyen'));
      } finally {
        setCalisiyor(false);
      }
    },
    [accessToken, calisiyor, router, t, tazele]
  );

  // Bitmeden «Bağla» düğmesi çizilirse bağlı hesapta yanlış görünür.
  const yukleniyor = !okundu && !!accessToken && !isGuest;
  /** Okunamadı: oturum türünden bilinmeyen yöntem «bağlı değil» diye gösterilmez. */
  const okunamadi = okundu && !sunucu;
  const yenidenDene = useCallback(() => {
    setSonuc(null);
    tazele();
  }, [tazele]);
  useOneGelince(yenidenDene, okunamadi);

  return { traktBagli, googleBagli, yukleniyor, okunamadi, yenidenDene, traktAdi, calisiyor, traktBaglaBaslat, googleIleBagla };
}
