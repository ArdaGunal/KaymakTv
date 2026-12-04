import { useCallback, useEffect, useState } from 'react';
import { onOturumKusagiDegisti, oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { invalidateFeedCache } from '../features/feed/services/feedApi';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { takipDurumunuDegistir, useFollowStore } from '../store/followStore';
import { recordMutationResult } from '../utils/metrics';
import { confirmAsync, notify } from '../utils/confirmDialog';

export type ConnectionState = 'none' | 'following' | 'pending';

// Follow/unfollow başarısız olduğunda kullanıcıya görünür bir uyarı gösterir
// (bkz. "takip isteği gitmiyor" bug raporu — öncesinde hata yalnızca
// console.warn ile sessizce yutuluyordu). `notify()` (utils/confirmDialog.ts)
// projedeki TEK web/native Alert kaynağı — burada kendi kopyasını yazmak
// yerine o kullanılıyor (bkz. useProfilePrivacy.ts'te de aynı desen).
const showFollowErrorAlert = (t: (key: string, fallback: string) => string) => {
  notify(
    t('error', 'Hata'),
    t('actionFailedMessage', 'İşlem gerçekleştirilemedi. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.')
  );
};

/**
 * useFollowState — **BİZİM** takip grafımızı saran paylaşımlı hook.
 *
 * ==========================================================================
 * 🪪 ARTIK TRAKT'A GİTMİYOR (Faz T · T3.3, M337)
 * ==========================================================================
 * ⛔ ESKİ HÂLİ `followTraktUser`/`unfollowTraktUser` çağırıyordu ve YALNIZCA
 * `isGuest`'e bakıyordu, `authProvider`'a BAKMIYORDU. Sonucu: Google-only
 * kullanıcı "Takip Et"e basınca Kaymak oturum token'ı Trakt'a gidiyor ve
 * **401** dönüyordu (`FAZ_T3_TASLAK` §1.1 — M324'teki puanlama hatasının
 * AYNI SINIFI). Bu hook artık `/social/follow` · `/social/unfollow`
 * kullanıyor; sağlayıcıya göre dallanma YOK çünkü grafın tek otoritesi biz
 * olduk (karar §5.1).
 *
 * 🔑 PARAMETRE ARTIK `userId` (UUID), slug DEĞİL. Slug sosyal kimlik değil
 * ("EVRENSEL KAYMAK KİMLİĞİ") ve Google-only kullanıcıda HİÇ YOK.
 *
 * Zustand tabanlı `followStore` ile Optimistic UI ve uygulama genelinde
 * "Takip Ediliyor" durumunun senkron kalması (Stale Cache engeli)
 * hedefleniyor. Arayüzün yalan söylememesi için mutasyonlarda Rollback var.
 */
export function useFollowState(
  targetUserId: string | null,
  skipFetch: boolean = false,
  initialConnectionState: ConnectionState = 'none'
) {
  const { accessToken, isGuest } = useAuth();
  const { t } = useTranslation('common');
  
  // Seçici (selector) ile abone olunuyor: `useFollowStore()` (parametresiz)
  // TÜM store'a abone olurdu — bir kullanıcının takip durumu değiştiğinde
  // ekrandaki (arama sonucu, takipçi/takip edilen listesi vb.) HER
  // useFollowState örneği gereksiz yere yeniden render olurdu. Yalnızca BU
  // kimliğin değerine abone olunca her kart yalnızca kendi durumu
  // değiştiğinde render olur — takipçi sayısı yüksek listelerde performans
  // farkı büyük.
  const storeConnectionState = useFollowStore(
    useCallback((s) => (targetUserId ? s.connectionStates[targetUserId] : undefined), [targetUserId])
  );
  const isFetched = useFollowStore((s) => s.isFetched);
  const fetchFollowGraph = useFollowStore((s) => s.fetchFollowGraph);

  let connectionState: ConnectionState = initialConnectionState;
  if (targetUserId) {
     if (storeConnectionState !== undefined) {
         connectionState = storeConnectionState;
     } else if (isFetched) {
         // Graf tamamen çekildiyse ve bu kimlik listede YOKSA, takip edilmiyor
         connectionState = 'none';
     }
  }

  const [isLoadingConnection, setIsLoadingConnection] = useState(!skipFetch);
  const [isFollowPending, setIsFollowPending] = useState(false);

  useEffect(() => {
    if (skipFetch) return;
    
    if (!targetUserId || !accessToken || isGuest) {
      setIsLoadingConnection(false);
      return;
    }

    if (!isFetched) {
      setIsLoadingConnection(true);
      fetchFollowGraph().finally(() => {
         setIsLoadingConnection(false);
      });
    } else {
      setIsLoadingConnection(false);
    }
  }, [targetUserId, accessToken, isGuest, skipFetch, isFetched, fetchFollowGraph]);

  useEffect(() => onOturumKusagiDegisti(() => setIsFollowPending(false)), []);

  const degistir = useCallback(async (userId: string, takipEt: boolean) => {
    const guncel = oturumKorumasiniAl();
    const olay = takipEt ? "followUser" : "unfollowUser";
    setIsFollowPending(true);
    try {
      const sonuc = await takipDurumunuDegistir(userId, takipEt);
      if (!guncel() || !sonuc) return;
      if (sonuc.akisDegisti) invalidateFeedCache();
      recordMutationResult(olay, true);
    } catch (error) {
      if (!guncel()) return;
      console.warn("[useFollowState] Takip değiştirilemedi:", error);
      recordMutationResult(olay, false);
      showFollowErrorAlert(t);
    } finally {
      if (guncel()) setIsFollowPending(false);
    }
  }, [t]);

  const toggleFollow = useCallback(async () => {
    if (!targetUserId || isFollowPending) return;
    const guncel = oturumKorumasiniAl();

    if (!accessToken || isGuest) {
      notify(t('error', 'Hata'), t('guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }

    if (connectionState !== 'none') {
      // Takipten Çıkma Onayı — `utils/confirmDialog.ts`'teki merkezi
      // `confirmAsync` (uygulamanın koyu kutusu, kökteki ConfirmHost — GORSEL-01)
      // — burada elle Platform.OS dallanması
      // YAZILMIYOR, o dosyanın kendi amacı zaten bunu önlemekti.
      const previousState = connectionState;
      const isRequest = previousState === 'pending';
      const confirmed = await confirmAsync(
        isRequest ? t('withdrawRequestTitle', 'İsteği Geri Çek') : t('unfollowTitle', 'Takipten Çık'),
        isRequest ? t('withdrawRequestMessage', 'Takip isteğini geri çekmek istediğine emin misin?') : t('unfollowMessage', 'Takipten çıkmak istediğinize emin misiniz?'),
        isRequest ? t('withdrawRequestConfirm', 'Geri Çek') : t('unfollowConfirm', 'Çık'),
        t('cancel', 'İptal')
      );
      if (confirmed && guncel()) {
        await degistir(targetUserId, false);
      }
      return;
    }

    await degistir(targetUserId, true);
  }, [targetUserId, connectionState, isFollowPending, accessToken, isGuest, t, degistir]);

  return { connectionState, isLoadingConnection, isFollowPending, toggleFollow };
}
