import type { TFunction } from 'i18next';
import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { hataAskiMetni } from '../services/kuralOnayiKapisi';
import { useAuth } from '../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { fetchMediaReviews } from '../features/feed/services/feedApi';
import { getMySupabaseUserId } from '../features/feed/services/userBlocks';
import { useAkisBegenisi } from '../features/feed/hooks/useAkisBegenisi';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { publishReview, deleteReview } from '../features/feed/services/feedReviews';
import { getFeedPrivacySettings } from '../features/feed/services/feedPrivacy';
import { FeedActivity, FeedMediaType } from '../features/feed/types';

/**
 * Dizi/film detay sayfasının "KaymakTV İncelemeleri" bölümü.
 *
 * Sayfadaki tek yorum kaynağı budur: Trakt topluluğu yorumları 2026-11-18'de
 * kaldırıldı (docs/design/TRAKT_YORUM_KALDIRMA.md).
 *
 * UI/Logic ayrımı (docs/AI_RULES.md §1): ekranlar servis katmanını doğrudan
 * çağırmaz, yalnızca bu hook'u tüketir.
 */

/**
 * Hata NEDENİ kodu — metin değil. Arayüz t() ile gösterir (bkz. `incelemeHataMetni`);
 * servis/Worker metni Türkçe olduğu için ekrana sızmamalı (M490).
 */
export type IncelemeHataNedeni = 'misafir' | 'yapim_yok' | 'gonderilemedi' | 'silinemedi';

/** Neden kodunun arayüz dilindeki metni (anahtarlar düz yazılı → çeviri denetimi sınar). */
export function incelemeHataMetni(t: TFunction, neden: IncelemeHataNedeni, durum?: number): string {
  const anahtar = akisYazimHataAnahtari({ durum });
  if (anahtar) return t(anahtar);
  switch (neden) {
    case 'misafir':
      return t('media:reviewErrGuest', 'Bu işlem için giriş yapmalısın.');
    case 'yapim_yok':
      return t('media:reviewErrMediaNotReady', 'Yapım bilgisi henüz yüklenmedi, birazdan tekrar dene.');
    case 'silinemedi':
      return t('media:reviewErrDelete', 'İnceleme silinemedi, tekrar dene.');
    default:
      return t('media:reviewErrSubmit', 'İnceleme paylaşılamadı, tekrar dene.');
  }
}

export interface UseMediaReviewsResult {
  reviews: FeedActivity[];
  isLoading: boolean;
  hasError: boolean;
  isSubmitting: boolean;
  /** Kendi incelemem (varsa) — "Yaz" mı "Düzenle" mi gösterileceğini belirler. */
  myReview: FeedActivity | null;
  /** Başkalarının incelemeleri — kendiminki listeden ayrı gösterilir. */
  otherReviews: FeedActivity[];
  /** `tmdbId` henüz çözülmedi — yazma butonunun GEÇİCİ olarak pasif olduğunu ayırt eder. */
  isTmdbIdPending: boolean;
  /** Puanlarım akışta gizli (ayar okunduysa). Gizliyse puan incelemeyle gönderilmez. */
  puanGizli: boolean;
  /** Yazma penceresi açılırken puan gizliliğini tazeler. */
  puanIzniniOku: () => void;
  /** `puan`: 1–10, benim bu yapıma verdiğim puan. */
  submitReview: (body: string, spoiler: boolean, puan?: number | null) => Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number; askiMetni?: string | null }>;
  removeReview: () => Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number }>;
  toggleReviewLike: (activityId: string) => Promise<void>;
  /** `sessiz`: ekrandaki liste durur; okuma düşerse hata kutusu açılmaz. */
  refresh: (sessiz?: boolean) => Promise<void>;
}

interface UseMediaReviewsOptions {
  mediaId: number;
  mediaType: FeedMediaType;
  mediaTitle: string;
  /**
   * ZORUNLU ama geç çözülebilir: `useShowDetail` tmdbId'yi URL'den bilmiyorsa
   * Trakt özetinden öğreniyor. Çözülene kadar `undefined` — bu sürede
   * `canSubmit` false olur ve UI "İnceleme Yaz" butonunu pasif tutar
   * (bkz. docs/design/REVIEWS_PLAN.md §1.2: tmdb_id olmadan satır yazılamaz).
   */
  tmdbId?: number;
  /**
   * "S01E02" — verilirse bölüm sayfasındayız: yalnızca O BÖLÜMÜN incelemeleri
   * listelenir ve yazılan inceleme de bölüme bağlanır (ana akışa düşmez).
   */
  episodeNumber?: string;
}

export function useMediaReviews({
  mediaId,
  mediaType,
  mediaTitle,
  tmdbId,
  episodeNumber,
}: UseMediaReviewsOptions): UseMediaReviewsResult & { canSubmit: boolean } {
  const { accessToken, isGuest } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  // Eldeki listenin hangi oturum ve yapıma ait olduğu; uymuyorsa gösterilmez.
  const anahtar = `${epoch}:${mediaType}:${mediaId}:${episodeNumber ?? ''}:${isGuest}`;
  const [veriAnahtari, setVeriAnahtari] = useState<string | null>(null);
  const yuklenen = useRef<string | null>(null);
  const [sakliIncelemeler, setReviews] = useState<FeedActivity[]>([]);
  const { begeniler, degistir } = useAkisBegenisi();
  const reviews = veriAnahtari === anahtar && !isGuest ? sakliIncelemeler.flatMap((inceleme) => {
    const begeni = begeniler.get(`activity:${inceleme.id}`);
    if (begeni?.sayac === null) return [];
    return [begeni ? { ...inceleme, isLikedByMe: begeni.begendim, likeCount: begeni.sayac } : inceleme];
  }) : [];
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Yarış koruması — `useAkisSayfasi.ts`/`useMyMediaComment.ts` ile aynı desen:
  // kullanıcı A dizisinden B'ye hızlıca geçtiğinde A'nın geç dönen yanıtı
  // B'nin listesini ezmemeli.
  const requestIdRef = useRef(0);

  const [puanGizli, setPuanGizli] = useState(false);
  const puanIzni = useRef<Promise<boolean | null> | null>(null);
  /** `true` paylaşılır, `false` gizli, `null` okunamadı. */
  const puanIzniniOku = useCallback((): Promise<boolean | null> => {
    if (!accessToken || isGuest) return Promise.resolve(null);
    const soz = getFeedPrivacySettings(accessToken).then((ayar) => ayar.publishRatings, () => null);
    puanIzni.current = soz;
    void soz.then((izin) => { if (puanIzni.current === soz) setPuanGizli(izin === false); });
    return soz;
  }, [accessToken, isGuest]);
  useEffect(() => () => { puanIzni.current = null; setPuanGizli(false); }, [epoch]);

  const load = useCallback(
    async (force = false, sessiz = false) => {
      if (epoch !== oturumKusagi()) return;
      const requestId = ++requestIdRef.current;
      const guncel = () => epoch === oturumKusagi() && requestId === requestIdRef.current;
      if (!mediaId) {
        setReviews([]);
        setIsLoading(false);
        return;
      }

      // Liste zaten ekrandaysa yerinde kalır: bekleme simgesi sayfayı zıplatırdı.
      if (yuklenen.current !== anahtar) setIsLoading(true);
      if (!sessiz) setHasError(false);
      try {
        // Misafirde `getMySupabaseUserId` null döner — liste yine de
        // gösterilmeli (okuma herkese açık, bkz. REVIEWS_PLAN §4.5). Bu yüzden
        // ikisi PARALEL ve kimlik hatası listeyi düşürmüyor.
        const [list, id] = await Promise.all([
          fetchMediaReviews(mediaId, mediaType, episodeNumber, force, isGuest || !accessToken),
          accessToken && !isGuest ? getMySupabaseUserId().catch(() => null) : null,
        ]);
        if (!guncel()) return;
        setReviews(list);
        yuklenen.current = anahtar;
        setVeriAnahtari(anahtar);
        setHasError(false);
        setMyUserId(id);
      } catch (error) {
        if (!guncel()) return;
        // Sessizce boş liste göstermek YASAK (docs/AI_RULES.md §2) — "henüz
        // inceleme yok" ile "yüklenemedi" farklı şeyler, UI ikisini ayrı
        // gösterir ve ikincisinde "Tekrar Dene" sunar.
        console.warn('[Reviews] İncelemeler yüklenemedi:', error);
        if (!sessiz || yuklenen.current !== anahtar) setHasError(true);
      } finally {
        if (guncel()) setIsLoading(false);
      }
    },
    [mediaId, mediaType, episodeNumber, epoch, accessToken, isGuest, anahtar]
  );

  useEffect(() => {
    setIsSubmitting(false);
    void load();
    return () => { requestIdRef.current++; };
  }, [load]);

  const myReview = myUserId ? reviews.find((r) => r.user.id === myUserId) ?? null : null;
  const otherReviews = myUserId ? reviews.filter((r) => r.user.id !== myUserId) : reviews;

  // tmdbId henüz çözülmediyse yazma engellenir — Worker da, DB CHECK'i de
  // reddederdi; kullanıcıyı butona bastırıp hata göstermek yerine erkenden
  // pasif tutmak doğru olan (üç katmanlı doğrulama, FEED_SOCIAL_PLAN §3.5).
  // Liste okunmadan yazdırılmaz: eski incelemem bilinmezken boş pencere onun üstüne yazardı.
  const canSubmit = !isGuest && !!accessToken && !!tmdbId && !!mediaTitle && veriAnahtari === anahtar;

  const submitReview = useCallback(
    async (body: string, spoiler: boolean, puan?: number | null): Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number; askiMetni?: string | null }> => {
      if (isGuest || !accessToken || epoch !== oturumKusagi()) return { ok: false, neden: 'misafir' };
      if (!tmdbId) return { ok: false, neden: 'yapim_yok' };

      setIsSubmitting(true);
      try {
        // Ayar okunamazsa puan GÖNDERİLMEZ: gizlenmiş bir puan yanlışlıkla yayılmasın.
        const izin = puan ? await (puanIzni.current ?? puanIzniniOku()) : null;
        if (epoch !== oturumKusagi()) return { ok: false, neden: 'gonderilemedi' };
        const result = await publishReview({
          body, spoiler, showId: mediaId, mediaType, showTitle: mediaTitle, tmdbId, episodeNumber,
          rating: puan && izin === true ? puan : undefined,
        });

        // v2: tek yazma hedefi kaldığı için "kısmen yazıldı" diye bir ara durum
        // YOK — `traktOk` sinyali de bu yüzden kalktı. Hata mesajı olduğu gibi
        // yukarı geçiyor; `WriteReviewSheet` sheet'i açık bırakıp metni koruyor.
        if (epoch !== oturumKusagi()) return { ok: false, neden: 'gonderilemedi' };
        if (!result.ok) {
          console.warn('[Reviews] İnceleme paylaşılamadı:', result.message);
          return { ok: false, neden: 'gonderilemedi', durum: result.durum, askiMetni: hataAskiMetni(result) };
        }

        // Sunucu satırını (gerçek id, sayaçlar, kullanıcı bilgisi) geri
        // okuyoruz — eksik alanlı sahte bir satır uydurmaktansa listeyi
        // tazelemek daha güvenilir (`useFeedComments.submitComment` ile aynı
        // gerekçe; inceleme sık yapılan bir eylem değil, maliyeti düşük).
        await load(true);
        return { ok: true };
      } finally {
        if (epoch === oturumKusagi()) setIsSubmitting(false);
      }
    },
    [isGuest, accessToken, epoch, tmdbId, mediaId, mediaType, mediaTitle, episodeNumber, load, puanIzniniOku]
  );

  const removeReview = useCallback(async (): Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number }> => {
    if (isGuest || !accessToken || epoch !== oturumKusagi() || !myReview) return { ok: false, neden: 'silinemedi' };

    setIsSubmitting(true);
    const previous = reviews;
    // İyimser: kart hemen kalksın. Başarısızlıkta geri alınır (akıştaki
    // silme deseniyle aynı).
    setReviews((list) => list.filter((r) => r.id !== myReview.id));
    try {
      const result = await deleteReview(myReview.id, { showId: mediaId, mediaType, episodeNumber });
      if (epoch !== oturumKusagi()) return { ok: false, neden: 'silinemedi' };
      if (!result.ok) {
        setReviews(previous);
        console.warn('[Reviews] İnceleme silinemedi:', result.message);
        return { ok: false, neden: 'silinemedi', durum: result.durum };
      }
      return { ok: true };
    } finally {
      if (epoch === oturumKusagi()) setIsSubmitting(false);
    }
  }, [isGuest, accessToken, epoch, myReview, reviews, mediaId, mediaType, episodeNumber]);

  const toggleReviewLike = async (activityId: string) => {
    const hedef = reviews.find((r) => r.id === activityId);
    if (hedef) await degistir('activity', hedef.id, hedef.isLikedByMe ?? false, hedef.likeCount);
  };

  return {
    reviews,
    myReview,
    otherReviews,
    isLoading,
    hasError,
    isSubmitting,
    canSubmit,
    // MediaCommentsSection'ın "yükleniyor" notu İÇİN: `canSubmit=false`
    // birden fazla sebepten olabilir (misafir, token yok, tmdbId gecikmesi)
    // — yalnızca SONUNCUSU geçici, UI bu ikisini ayırt edebilmeli.
    isTmdbIdPending: !tmdbId,
    submitReview,
    removeReview,
    toggleReviewLike,
    puanGizli,
    puanIzniniOku: () => void puanIzniniOku(),
    refresh: (sessiz = false) => load(true, sessiz),
  };
}
