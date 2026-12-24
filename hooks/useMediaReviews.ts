import type { TFunction } from 'i18next';
import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { hataAskiMetni } from '../services/kuralOnayiKapisi';
import { useAuth } from '../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { fetchMediaReviews, kendiIncelememiOku, type KendiInceleme } from '../features/feed/services/feedApi';
import { useAkisBegenisi } from '../features/feed/hooks/useAkisBegenisi';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { publishReview, deleteReview } from '../features/feed/services/feedReviews';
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

/** Eldeki okumanın tamamı: hangi oturum ve yapıma ait olduğu, başkalarının listesi ve kendi incelemem. */
interface Okunan {
  anahtar: string;
  tmdbId?: number;
  liste: FeedActivity[];
  kendi: KendiInceleme;
}

const UYE_DEGIL: KendiInceleme = { durum: 'okunamadi', kullanici: null, kart: null };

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
  /** Kendi incelemem okunamadı: yazma kapalı, «yok» sayılmaz; `refresh` yeniden dener. */
  kendiOkunamadi: boolean;
  /** Kendi kimliğim; kendi incelemem başka bir listede de çıkarsa ayıklamak için. */
  kullanici: string | null;
  submitReview: (body: string, spoiler: boolean) => Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number; askiMetni?: string | null }>;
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
  /** Yalnız kendi incelemem okunur; listeyi çağıran kendisi sayfa sayfa okur (`useIncelemeListesi`). */
  yalnizKendi?: boolean;
}

export function useMediaReviews({
  mediaId,
  mediaType,
  mediaTitle,
  tmdbId,
  episodeNumber,
  yalnizKendi = false,
}: UseMediaReviewsOptions): UseMediaReviewsResult & { canSubmit: boolean } {
  const { accessToken, isGuest } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  // Eldeki listenin hangi oturum ve yapıma ait olduğu; uymuyorsa gösterilmez.
  const anahtar = `${epoch}:${mediaType}:${mediaId}:${episodeNumber ?? ''}:${isGuest}`;
  const [okunan, setOkunan] = useState<Okunan | null>(null);
  const veri = okunan?.anahtar === anahtar && !isGuest ? okunan : null;
  /** Sildiğim incelemeler: silme sürerken ya da bittikten sonra gelen eski okuma kartı geri getirmesin. */
  const [silinen, setSilinen] = useState<readonly string[]>([]);
  const { begeniler, degistir } = useAkisBegenisi();
  const guncelle = (inceleme: FeedActivity): FeedActivity[] => {
    const begeni = begeniler.get(`activity:${inceleme.id}`);
    if (begeni?.sayac === null || silinen.includes(inceleme.id)) return [];
    return [begeni ? { ...inceleme, isLikedByMe: begeni.begendim, likeCount: begeni.sayac } : inceleme];
  };
  const kendi = veri?.kendi;
  const benimMi = (inceleme: FeedActivity) => !!kendi?.kullanici && inceleme.user.id === kendi.kullanici;
  // Kendi incelemem listenin sınırına bağlı değil; listede de varsa bir kez gösterilir.
  const benimKart = kendi?.kart ?? veri?.liste.find(benimMi);
  const myReview = benimKart ? guncelle(benimKart)[0] ?? null : null;
  const otherReviews = (veri?.liste ?? []).filter((inceleme) => !benimMi(inceleme)).flatMap(guncelle);
  const reviews = myReview ? [myReview, ...otherReviews] : otherReviews;
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Yarış koruması — `useAkisSayfasi.ts`/`useMyMediaComment.ts` ile aynı desen:
  // kullanıcı A dizisinden B'ye hızlıca geçtiğinde A'nın geç dönen yanıtı
  // B'nin listesini ezmemeli.
  const requestIdRef = useRef(0);
  const yuklenen = useRef<string | null>(null);

  const load = useCallback(
    async (force = false, sessiz = false) => {
      if (epoch !== oturumKusagi()) return;
      const requestId = ++requestIdRef.current;
      const guncel = () => epoch === oturumKusagi() && requestId === requestIdRef.current;
      if (!mediaId) {
        setOkunan(null);
        setIsLoading(false);
        return;
      }

      // Liste zaten ekrandaysa yerinde kalır: bekleme simgesi sayfayı zıplatırdı.
      if (yuklenen.current !== anahtar) setIsLoading(true);
      if (!sessiz) setHasError(false);
      try {
        const uye = !!accessToken && !isGuest;
        const [liste, sonuc] = await Promise.all([
          yalnizKendi ? [] : fetchMediaReviews(mediaId, mediaType, episodeNumber, force, !uye),
          uye ? kendiIncelememiOku({ showId: mediaId, mediaType, tmdbId, episodeNumber }) : UYE_DEGIL,
        ]);
        if (!guncel()) return;
        yuklenen.current = anahtar;
        // Sessiz tazelemede yalnız kendi okumam düştüyse bilinen incelemem yerinde kalır.
        setOkunan((onceki) => ({
          anahtar, tmdbId, liste,
          kendi: sessiz && sonuc.durum === 'okunamadi' && onceki?.anahtar === anahtar && onceki.kendi.durum === 'okundu'
            ? onceki.kendi : sonuc,
        }));
        setHasError(false);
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
    [mediaId, mediaType, episodeNumber, tmdbId, yalnizKendi, epoch, accessToken, isGuest, anahtar]
  );

  useEffect(() => {
    setIsSubmitting(false);
    void load();
    return () => { requestIdRef.current++; };
  }, [load]);

  // tmdbId henüz çözülmediyse yazma engellenir — Worker da, DB CHECK'i de
  // reddederdi; kullanıcıyı butona bastırıp hata göstermek yerine erkenden
  // pasif tutmak doğru olan (üç katmanlı doğrulama, FEED_SOCIAL_PLAN §3.5).
  // Kendi incelemem kesin bilinmeden yazdırılmaz: boş pencere eskisinin üstüne yazardı.
  const canSubmit = !isGuest && !!accessToken && !!tmdbId && !!mediaTitle
    && kendi?.durum === 'okundu' && veri?.tmdbId === tmdbId;
  /** Yazım sunucuya ulaşmış olabilir: yeniden okunana dek eldeki kendi kaydıma güvenilmez. */
  const kendimiBilinmezYap = useCallback(() => setOkunan((o) =>
    o?.anahtar === anahtar ? { ...o, kendi: { ...o.kendi, durum: 'bekliyor' } } : o), [anahtar]);

  const submitReview = useCallback(
    async (body: string, spoiler: boolean): Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number; askiMetni?: string | null }> => {
      if (isGuest || !accessToken || epoch !== oturumKusagi()) return { ok: false, neden: 'misafir' };
      if (!tmdbId) return { ok: false, neden: 'yapim_yok' };

      setIsSubmitting(true);
      try {
        const result = await publishReview({
          body, spoiler, showId: mediaId, mediaType, showTitle: mediaTitle, tmdbId, episodeNumber,
        });

        // v2: tek yazma hedefi kaldığı için "kısmen yazıldı" diye bir ara durum
        // YOK — `traktOk` sinyali de bu yüzden kalktı. Hata mesajı olduğu gibi
        // yukarı geçiyor; `WriteReviewSheet` sheet'i açık bırakıp metni koruyor.
        if (epoch !== oturumKusagi()) return { ok: false, neden: 'gonderilemedi' };
        if (!result.ok) {
          console.warn('[Reviews] İnceleme paylaşılamadı:', result.message);
          // Yanıt hiç gelmediyse yazılmış olabilir (zaman aşımı); pencere kapanıp boş açılmasın.
          if (!result.durum) { kendimiBilinmezYap(); void load(true); }
          return { ok: false, neden: 'gonderilemedi', durum: result.durum, askiMetni: hataAskiMetni(result) };
        }

        // Sunucu satırını (gerçek id, sayaçlar, kullanıcı bilgisi) geri
        // okuyoruz — eksik alanlı sahte bir satır uydurmaktansa listeyi
        // tazelemek daha güvenilir (`useFeedComments.submitComment` ile aynı
        // gerekçe; inceleme sık yapılan bir eylem değil, maliyeti düşük).
        kendimiBilinmezYap();
        await load(true);
        return { ok: true };
      } finally {
        if (epoch === oturumKusagi()) setIsSubmitting(false);
      }
    },
    [isGuest, accessToken, epoch, tmdbId, mediaId, mediaType, mediaTitle, episodeNumber, load, kendimiBilinmezYap]
  );

  const removeReview = useCallback(async (): Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number }> => {
    if (isGuest || !accessToken || epoch !== oturumKusagi() || !myReview) return { ok: false, neden: 'silinemedi' };

    setIsSubmitting(true);
    const { id } = myReview;
    // İyimser: kart hemen kalksın, başarısızlıkta geri gelsin. Liste kopyası saklanmaz:
    // araya giren okuma onu bayatlatırdı.
    setSilinen((liste) => [...liste, id]);
    try {
      const result = await deleteReview(id, { showId: mediaId, mediaType, episodeNumber });
      if (epoch !== oturumKusagi()) return { ok: false, neden: 'silinemedi' };
      if (!result.ok) {
        setSilinen((liste) => liste.filter((x) => x !== id));
        console.warn('[Reviews] İnceleme silinemedi:', result.message);
        return { ok: false, neden: 'silinemedi', durum: result.durum };
      }
      return { ok: true };
    } finally {
      if (epoch === oturumKusagi()) setIsSubmitting(false);
    }
  }, [isGuest, accessToken, epoch, myReview, mediaId, mediaType, episodeNumber]);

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
    kullanici: kendi?.kullanici ?? null,
    kendiOkunamadi: !!accessToken && kendi?.durum === 'okunamadi',
    refresh: (sessiz = false) => load(true, sessiz),
  };
}
