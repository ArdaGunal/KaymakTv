import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import {
  approveIncomingRequest,
  denyIncomingRequest,
  fetchIncomingRequests,
  GelenIstek,
  KaymakAramaHatasi,
} from '../services/api/kaymakSocial';
import { notify } from '../utils/confirmDialog';
import { useFollowStore } from '../store/followStore';
import { logError } from '../utils/errorLog';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';

/**
 * Bana gelen takip istekleri — **BİZİM** graftan (Faz T · T3.3, M338).
 *
 * ⛔ ESKİDEN TRAKT'IN İSTEK KUYRUĞUNU OKUYORDU (`getFollowRequests`). Bizim
 * grafta atılan istekler orada HİÇ yoktu; Bildirimler ekranı bölümü boşken
 * gizlediği için kullanıcı "isteği attım ama kabul edilecek yer yok" durumuna
 * düştü (canlıda raporlandı, 2026-09-11).
 *
 * 🔑 Anahtar `userId` (Trakt'ın sayısal istek `id`'si DEĞİL) — bizde istek
 * `(requester_id, target_id)` bileşik anahtarlı, ayrı bir kimliği yok.
 *
 * `useProfilePrivacy.ts` ile AYNI desen: mount'ta guest/token korumalı fetch,
 * iyimser kaldırma + hata olursa rollback + `notify()`.
 */
const BOS: GelenIstek[] = [];
type Guncelleme = GelenIstek[] | ((onceki: GelenIstek[]) => GelenIstek[]);

export function useFollowRequests() {
  const { accessToken, isGuest } = useAuth();
  const { t } = useTranslation('common');
  // Liste yazıldığı oturum kuşağıyla etiketli: hesap değişince (çıkış kuşağı ilerletir) önceki hesabın
  // istekleri, yeni okuma bitmeden ya da okuma düşse bile görünmez (M725). Token yenilemesi kuşağı değiştirmez.
  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [etiketli, setEtiketli] = useState<{ kusak: number; liste: GelenIstek[] }>(() => ({ kusak, liste: BOS }));
  const requests = etiketli.kusak === kusak ? etiketli.liste : BOS;
  const setRequests = useCallback((yeni: Guncelleme) => {
    const simdi = oturumKusagi();
    setEtiketli((e) => {
      const onceki = e.kusak === simdi ? e.liste : BOS;
      return { kusak: simdi, liste: typeof yeni === 'function' ? yeni(onceki) : yeni };
    });
  }, []);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!accessToken || isGuest) {
      setRequests([]);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const guncel = oturumKorumasiniAl();
    (async () => {
      try {
        const data = await fetchIncomingRequests();
        if (cancelled || !guncel()) return;
        setRequests(data);
        // Rozet, grafın sayımıyla bu listenin arasında kaymasın.
        useFollowStore.getState().setIncomingRequestCount(data.length);
      } catch (error) {
        // 🔴 SESSİZ KAYIP OLMASIN (AI_RULES §2): bölüm boşken gizlendiği için
        // okunamayan bir liste "bekleyen istek yok" ile AYNI görünüyor.
        // Kullanıcıya gösterecek yer yok ama iz bırakılmalı.
        if (!cancelled && guncel()) logError('useFollowRequests.fetch', error);
      } finally {
        if (!cancelled && guncel()) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isGuest, setRequests]);

  // Pull-to-refresh (bildirimler ekranı) için: `isLoading`'e DOKUNMAZ —
  // aksi hâlde her "aşağı çekme" jesti listeyi kısa süreliğine boşaltıp
  // iskelet gösterirdi, ki bu RefreshControl'ün kendi döner göstergesiyle
  // ÇAKIŞIR.
  const refetch = useCallback(async () => {
    if (!accessToken || isGuest) return;
    const guncel = oturumKorumasiniAl();
    try {
      const data = await fetchIncomingRequests();
      if (!guncel()) return;
      setRequests(data);
      useFollowStore.getState().setIncomingRequestCount(data.length);
    } catch (error) {
      if (guncel()) logError('useFollowRequests.refetch', error);
    }
  }, [accessToken, isGuest, setRequests]);

  const resolve = useCallback(
    async (userId: string, action: (userId: string) => Promise<void>) => {
      const previous = requests;
      const guncel = oturumKorumasiniAl();
      setRequests((prev) => prev.filter((r) => r.userId !== userId));
      try {
        await action(userId);
        if (!guncel()) return;
        useFollowStore.getState().setIncomingRequestCount(previous.length - 1);
      } catch (error) {
        if (!guncel()) return;
        // 🔑 `istek_yok` (409) HATA DEĞİL, SONUÇ: istek geri çekilmiş ya da
        // araya bir engelleme girmiş. Listeden düşmüş olması DOĞRU hâl —
        // geri alıp hata göstermek, kullanıcıya artık var olmayan bir isteği
        // yeniden sunmak olurdu.
        if (error instanceof KaymakAramaHatasi && error.tur === 'istek_yok') {
          useFollowStore.getState().setIncomingRequestCount(previous.length - 1);
          return;
        }

        logError('useFollowRequests.resolve', error);
        setRequests(previous);
        notify(
          t('error', 'Hata'),
          t('actionFailedMessage', 'İşlem gerçekleştirilemedi. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.'),
        );
      }
    },
    [requests, setRequests, t],
  );

  const accept = useCallback((userId: string) => resolve(userId, approveIncomingRequest), [resolve]);
  const reject = useCallback((userId: string) => resolve(userId, denyIncomingRequest), [resolve]);

  return { requests, isLoading, accept, reject, refetch };
}
