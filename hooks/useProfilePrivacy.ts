import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useOneGelince } from '../features/feed/hooks/useOneGelince';
import { getMyProfile, setAccountPrivacy } from '../features/feed/services/profile';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { notify } from '../utils/confirmDialog';

const BELIRSIZLIK_MS = 60_000;

/**
 * Hesap gizliliği (§C29 · M406): iki hesap türü için de BİZİM ayarımız, Trakt'ınki değil.
 * Yazma iyimserdir. AÇIK ret eski değere döner ve hata fırlatır. Yanıtı gelmeyen yazma BELİRSİZDİR:
 * sunucu sonradan bitirmiş olabilir, bu yüzden ekran açık/gizli iddia etmez (`okunamadi`) ve ilk
 * 60 saniyede okunan ESKİ değer kanıt sayılmaz.
 * Açığa geçişte bekleyen istekler sunucuda onaylanır; `onaylananIstek` ekranda bildirilir.
 */
export function useProfilePrivacy() {
  const { accessToken, isGuest } = useAuth();
  const { t } = useTranslation('settings');
  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const yetkili = !!accessToken && !isGuest;
  const kapsam = useMemo(() => ({
    aktif: true, sira: 0, yaziyor: false,
    belirsiz: null as { istenen: boolean; gonderildi: number } | null,
  }), [kusak, yetkili]);
  const [deneme, setDeneme] = useState(0);
  const ilk = () => ({ kapsam, isPrivate: false, isLoading: yetkili, okundu: false, isSaving: false });
  const [durum, setDurum] = useState(ilk);
  const guncel = durum.kapsam === kapsam ? durum : ilk();
  const guncelle = (yama: Partial<typeof durum>) => setDurum((onceki) => ({
    ...(onceki.kapsam === kapsam ? onceki : ilk()), ...yama,
  }));
  const aktif = () => kapsam.aktif && kusak === oturumKusagi();

  useEffect(() => {
    kapsam.aktif = true;
    return () => { kapsam.aktif = false; };
  }, [kapsam]);

  useEffect(() => {
    if (!accessToken || isGuest || kapsam.yaziyor) return;
    let iptal = false;
    const sira = kapsam.sira;
    const gecmedi = () => !iptal && aktif() && sira === kapsam.sira;
    void (async () => {
      try {
        const profil = await getMyProfile(accessToken);
        if (!gecmedi()) return;
        const belirsiz = kapsam.belirsiz;
        if (belirsiz && profil.isPrivate !== belirsiz.istenen &&
            Date.now() - belirsiz.gonderildi < BELIRSIZLIK_MS) return;
        kapsam.belirsiz = null;
        guncelle({ isPrivate: profil.isPrivate, okundu: true });
      } catch (error) {
        if (gecmedi()) console.warn('[useProfilePrivacy] Gizlilik durumu okunamadı:', error);
      } finally {
        if (gecmedi()) guncelle({ isLoading: false });
      }
    })();
    return () => { iptal = true; };
  }, [kapsam, accessToken, isGuest, deneme]);

  const okunamadi = yetkili && (!!kapsam.belirsiz || (!guncel.isLoading && !guncel.okundu));
  const yenidenDene = useCallback(() => {
    if (!yetkili || !aktif() || kapsam.yaziyor) return;
    if (!kapsam.belirsiz) guncelle({ isLoading: true });
    setDeneme((n) => n + 1);
  }, [kapsam]);
  useOneGelince(yenidenDene, okunamadi, kapsam.belirsiz ? 1 : undefined);

  const setPrivacy = async (yeni: boolean): Promise<{ onaylananIstek: number }> => {
    if (!accessToken || isGuest) throw new Error('Giriş gerekli.');
    if (!aktif() || kapsam.yaziyor || kapsam.belirsiz) return { onaylananIstek: 0 };
    const gonderildi = Date.now();
    const onceki = guncel.isPrivate;
    kapsam.sira++;
    kapsam.yaziyor = true;
    guncelle({ isPrivate: yeni, isSaving: true });
    try {
      const sonuc = await setAccountPrivacy(accessToken, yeni);
      if (!aktif()) return { onaylananIstek: 0 };
      if (sonuc.belirsiz) {
        kapsam.belirsiz = { istenen: yeni, gonderildi };
        notify(t('settings:gizlilikBelirsizBaslik'), t('settings:gizlilikBelirsiz'));
        return { onaylananIstek: 0 };
      }
      guncelle({ isPrivate: sonuc.isPrivate, okundu: true });
      return { onaylananIstek: sonuc.onaylananIstek };
    } catch (error) {
      if (!aktif()) return { onaylananIstek: 0 };
      guncelle({ isPrivate: onceki });
      throw error;
    } finally {
      if (aktif()) {
        kapsam.yaziyor = false;
        guncelle({ isSaving: false, isLoading: false });
      }
    }
  };

  const { isPrivate, isLoading, isSaving } = guncel;
  return { isPrivate, isLoading, okunamadi, yenidenDene, isSaving, setPrivacy };
}
