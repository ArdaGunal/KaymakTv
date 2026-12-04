import { useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { notify } from '../../../utils/confirmDialog';
import { akisDiskiniTemizle } from '../store/feedDiskCache';
import { invalidateFeedCache } from '../services/feedApi';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { begenilereAboneOl, begenileriOku, begeniyiDegistir } from '../services/begeniKuyrugu';
import { setLike, type LikeTargetType } from '../services/feedSocial';

export function useAkisBegenisi() {
  const { accessToken, isGuest } = useAuth();
  const { t } = useTranslation(['feed', 'common']);
  const begeniler = useSyncExternalStore(begenilereAboneOl, begenileriOku);
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const degistir = useCallback(async (tip: LikeTargetType, id: string, begendim: boolean, sayac: number | null) => {
    if (!accessToken || isGuest || epoch !== oturumKusagi()) return;
    try {
      const sonuc = await begeniyiDegistir(`${tip}:${id}`, { begendim, sayac }, (niyet) => setLike(accessToken, tip, id, niyet));
      if (sonuc && epoch === oturumKusagi()) {
        if (tip === "activity" && sonuc.sayac === null) invalidateFeedCache();
        else if (tip === 'activity') void akisDiskiniTemizle();
      }
    } catch (hata) {
      if (epoch !== oturumKusagi()) return;
      if (tip === 'activity') void akisDiskiniTemizle();
      notify(t('common:error'), t(akisYazimHataAnahtari(hata) ?? 'feed:likeSaveError'));
    }
  }, [accessToken, isGuest, epoch, t]);
  return { begeniler, degistir, uye: !!accessToken && !isGuest };
}
