import { useCallback, useEffect } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useAuth } from '../../../context/AuthContext';
import { akisListesiniOku, useFeedStore } from '../store/feedStore';
import { useMyUserIdDurumu } from './useMyUserId';
import { useAkisSayfasi } from './useAkisSayfasi';

export function useUserActivity(etkin: boolean, sekmeAcik = etkin) {
  const { accessToken, isGuest } = useAuth();
  const odakta = useIsFocused();
  const { id: yazar, bekliyor, yenidenDene } = useMyUserIdDurumu();
  const kaynak = etkin && !isGuest && yazar ? { yazar } : null;
  const anahtar = kaynak ? `profil:${kaynak.yazar}` as const : null;
  // Mobilde önceden bağlanan sekme, ancak görünürken bayat listeyi yeniler.
  const gorunur = odakta && sekmeAcik;
  const liste = useAkisSayfasi(kaynak, gorunur);
  const durum = useFeedStore((s) => anahtar ? s.listeler[anahtar] : undefined);
  const { refresh } = liste;
  useEffect(() => {
    if (!gorunur || !anahtar) return;
    const guncel = akisListesiniOku(anahtar);
    if (guncel.yenilemeGerekli && !guncel.istek && !guncel.hata) void refresh();
  }, [gorunur, anahtar, durum, refresh]);
  // Özet'ten çekerek yenileme: istek gitmez, liste bayat işaretlenir ve görünür olunca bir kez yenilenir.
  const sonraYenile = useCallback(async () => {
    if (yazar) useFeedStore.getState().profiliBayatIsaretle(yazar);
  }, [yazar]);
  const kimlikGerekli = etkin && !!accessToken && !isGuest && !yazar;
  return { ...liste, isLoading: liste.isLoading || kimlikGerekli && bekliyor,
    hasError: liste.hasError || kimlikGerekli && !bekliyor,
    refresh: !gorunur ? sonraYenile : kimlikGerekli ? async () => yenidenDene() : refresh };
}
