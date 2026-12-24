import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { PenLine, AlertTriangle, ChevronRight } from '../icons';
import { useTranslation } from 'react-i18next';
import { incelemeHataMetni } from '../../hooks/useMediaReviews';
import { usePuanGizli } from '../../hooks/usePuanGizli';
import { useAuth } from '../../context/AuthContext';
import { UseMediaReviewsResult } from '../../hooks/useMediaReviews';
import { notify } from '../../utils/confirmDialog';
import ReviewItem from './ReviewItem';
import IncelemeKarti from './IncelemeKarti';
import { IncelemeGirisNotu, IncelemeYazSatiri } from './IncelemeGiris';
import type { IncelemeTuru } from '../../hooks/useIncelemeYapimi';
import WriteReviewSheet, { type IncelemePuani } from './WriteReviewSheet';
import { REVIEW_LIST_LIMIT } from '../../utils/reviewLimits';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { styles } from './mediaComments.styles';

/** Mobilde yapım sayfasında görünen kart (benimki dahil); hepsi «Tümünü gör» sayfasında. */
const ILK_KART = 3;

/**
 * Dizi/film/bölüm detay sayfasının YORUMLAR bölümü — yalnız KaymakTV incelemeleri.
 *
 * Mobil ve dar web kart görünümü (`IncelemeKarti`), masaüstü web eski satır görünümü
 * (`ReviewItem`) çizer; durum, yazma ve vurgu ortaktır.
 *
 * Trakt topluluğu yorumları 2026-11-18'de kaldırıldı (kullanıcı kararı,
 * BACKLOG `TRAKT-YORUM-KALDIR`, docs/design/TRAKT_YORUM_KALDIRMA.md). Eskiden
 * bu listenin altında salt okunur bir Trakt kuyruğu ve «Tümünü Gör» penceresi
 * vardı; incelemeler zaten burada aynı 20 sınırla tam göründüğü için pencere
 * de kalktı.
 *
 * Tüm veri/mutasyon mantığı `hooks/useMediaReviews.ts`'te — bu dosya yalnızca
 * gösterir (docs/AI_RULES.md §1).
 */

interface MediaCommentsSectionProps {
  /** 'input': mobil kart görünümü · 'default': masaüstü web. */
  writeActionVariant?: 'default' | 'input';
  bolumSayfasi?: boolean;
  /** Yazma penceresinde adı ve sorusu yazılan yapım. */
  yapim: { ad: string; tur: 'dizi' | 'film' | 'bolum' };
  /** Sayfanın üstündeki puanla AYNI değer ve aynı kaydetme yolu. */
  puan?: IncelemePuani;
  /** «Tümünü gör» sayfasının adresi (`app/reviews/[tur]/[id]`); yapım sayfasıyla aynı kimliği taşır. */
  tumuAdres?: { tur: IncelemeTuru; id: string; tmdbId?: string };
  /** «Tümünü gör» sayfasının üstü: yalnız kendi kartım ya da yazma satırı. */
  yalnizBenim?: boolean;
  // ⚠️ Veri kaynağı (F12/Y6, Madde 244): `useMediaReviews` ekranda
  // (`app/{show,movie,episode}/[id].tsx`) bir kez çağrılıp buraya geçilir.
  reviewsState: UseMediaReviewsResult & { canSubmit: boolean };

  // ── C4 · Akıştan gelinen inceleme (bkz. hooks/useScrollToComment.ts) ──
  /** Vurgulanacak incelemenin id'si (`?yorum=`). */
  focusReviewId?: string | null;
  /** Vurgulanan satır çizilince çağrılır — sayfa oraya kaydırır. */
  onFocusTarget?: (node: View) => void;
  /** Üç nokta menüsünden «İnceleme Yaz» istendi (bkz. aynı kanca). */
  yazma?: { istek: boolean; acildi: () => void; yayinlandi: (bolum: View | null) => void };
}

export default function MediaCommentsSection({
  reviewsState,
  focusReviewId,
  onFocusTarget,
  yazma,
  writeActionVariant = 'default',
  bolumSayfasi,
  yapim,
  puan,
  tumuAdres,
  yalnizBenim = false,
}: MediaCommentsSectionProps) {
  const { t } = useTranslation(['media', 'common']);
  const router = useRouter();
  const { isGuest } = useAuth();
  const [sheetVisible, setSheetVisible] = useState(false);
  const bolumRef = useRef<View>(null);
  const menuden = useRef(false);
  useEffect(() => {
    if (!yazma?.istek) return;
    menuden.current = true;
    setSheetVisible(true);
    yazma.acildi();
  }, [yazma]);
  const mobil = writeActionVariant === 'input';
  // C4 · Vurgu birkaç saniye sonra söner (kalıcı bir çerçeve dikkat dağıtırdı).
  const [vurguAcik, setVurguAcik] = useState(!!focusReviewId);
  const vurguRef = useRef<View>(null);
  useEffect(() => {
    if (!focusReviewId) return;
    setVurguAcik(true);
    const z = setTimeout(() => setVurguAcik(false), 3500);
    return () => clearTimeout(z);
  }, [focusReviewId]);

  /** Odaktaki incelemeyi vurgu çerçevesine sarar ve sayfaya konumunu bildirir. */
  const sar = (reviewId: string, node: React.ReactNode) =>
    reviewId === focusReviewId ? (
      <View
        key={reviewId}
        ref={vurguRef}
        onLayout={() => vurguRef.current && onFocusTarget?.(vurguRef.current)}
        style={[mobil ? styles.focusKart : styles.focusWrap, vurguAcik && (mobil ? styles.focusKartOn : styles.focusOn)]}
      >
        {node}
      </View>
    ) : (
      <React.Fragment key={reviewId}>{node}</React.Fragment>
    );

  const {
    myReview,
    otherReviews,
    reviews,
    isLoading,
    hasError,
    isSubmitting,
    canSubmit,
    isTmdbIdPending,
    submitReview,
    removeReview,
    toggleReviewLike,
    refresh,
    kendiOkunamadi,
  } = reviewsState;

  // Yalnız puanı olan kendi incelemem ya da açık yazma penceresi için sorulur.
  const puanGizli = usePuanGizli(mobil && !!puan?.deger && (!!myReview || sheetVisible));

  // Yanıt sayfasından dönünce yanıt sayısı (ya da silinen inceleme) güncellensin.
  const yanitaGidildi = useRef(false);
  const yenile = useRef(refresh);
  yenile.current = refresh;
  useFocusEffect(useCallback(() => {
    if (!yanitaGidildi.current) return;
    yanitaGidildi.current = false;
    void yenile.current(true);
  }, []));
  const yanitAc = (id: string, yanitVar: boolean) => {
    yanitaGidildi.current = true;
    router.push((`/activity/${id}` + (yanitVar || isGuest ? '' : '?yorum=1')) as any);
  };

  const tumunuAc = (yorum?: string) => {
    if (!tumuAdres) return;
    yanitaGidildi.current = true;
    const { tur, id, tmdbId } = tumuAdres;
    router.push({ pathname: '/reviews/[tur]/[id]', params: { tur, id, ...(tmdbId ? { tmdbId } : {}), ...(yorum ? { yorum } : {}) } } as any);
  };
  const ilkKartlar = otherReviews.slice(0, myReview ? ILK_KART - 1 : ILK_KART);
  // Bağlantıyla gelinen inceleme burada görünmüyorsa (geride ya da ilk 20'nin dışında) tüm liste onunla açılır.
  const odakGizli = mobil && !yalnizBenim && !isGuest && !!focusReviewId && !isLoading && !hasError
    && myReview?.id !== focusReviewId && !ilkKartlar.some((r) => r.id === focusReviewId)
    && (reviews.length >= REVIEW_LIST_LIMIT || otherReviews.some((r) => r.id === focusReviewId));
  const acilanOdak = useRef<string | null>(null);
  useEffect(() => {
    if (!odakGizli || !focusReviewId || acilanOdak.current === focusReviewId) return;
    acilanOdak.current = focusReviewId;
    tumunuAc(focusReviewId);
  }, [odakGizli, focusReviewId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ⚠️ v2: Burada eskiden `onPublished?.()` çağrısı vardı — ekranın Trakt
  // verisini tazelemesi için. İki gerekçesi de düştü: (1) inceleme artık
  // Trakt'a yazılmıyor, yani Trakt listesi bayatlamıyor; (2) bu bölümün kendi
  // listesi `useMediaReviews` içinde zaten `load(true)` ile tazeleniyor.
  // Kalan tek etkisi, ekranın özet/sezon/benzer yapımları GEREKSİZ yere
  // yeniden çekmesiydi (bkz. MASTER_PLAN "SONRADAN BULUNANLAR" Y1).
  const handleSubmit: typeof submitReview = async (body, spoiler) => {
    const sonuc = await submitReview(body, spoiler);
    if (sonuc.ok && menuden.current) yazma?.yayinlandi(bolumRef.current);
    return sonuc;
  };

  const handleDelete = async () => {
    const result = await removeReview();
    if (!result.ok) {
      // Sessiz başarısızlık YASAK — kart geri geldi, sebebi de görünmeli.
      notify(t('common:error'), incelemeHataMetni(t, result.neden, result.durum));
    }
  };

  const hataKutusu = (metin: string) => (
    <View style={styles.errorBox}>
      <AlertTriangle size={15} color="#f87171" />
      <Text style={styles.errorText}>{metin}</Text>
      <TouchableOpacity onPress={() => void refresh()} style={styles.retryBtn} activeOpacity={0.8}>
        <Text style={styles.retryText}>{t('common:retry')}</Text>
      </TouchableOpacity>
    </View>
  );

  const duzenle = canSubmit ? () => setSheetVisible(true) : undefined;

  const renderWriteAction = () => {
    if (isGuest) return <IncelemeGirisNotu />;
    if (mobil) {
      // Liste okunmadan yazma satırı çıkmaz: benim incelemem varsa yerini kartı alacak.
      if (isLoading || hasError || myReview) return null;
      // Kendi incelemem okunamadı: «yok» denmez, yazma açılmaz (boş pencere eskisinin üstüne yazardı).
      if (kendiOkunamadi) return hataKutusu(t('incelemenOkunamadi'));
      const soru = { dizi: 'incelemeSorDizi', film: 'incelemeSorFilm', bolum: 'incelemeSorBolum' }[yapim.tur];
      return <IncelemeYazSatiri soru={t(soru)} onPress={() => setSheetVisible(true)} disabled={!canSubmit} />;
    }

    return (
      <TouchableOpacity
        style={[styles.writeBtn, !canSubmit && styles.writeBtnDisabled]}
        onPress={() => setSheetVisible(true)}
        disabled={!canSubmit}
        activeOpacity={0.8}
        accessibilityRole="button"
      >
        <PenLine size={16} color={canSubmit ? MOBILE_PALETTE.steel : MOBILE_PALETTE.mutedDeep} />
        <Text style={[styles.writeBtnText, !canSubmit && styles.writeBtnTextDisabled]}>
          {myReview ? t('editReview', 'İncelemeni Düzenle') : t('writeReview', 'İnceleme Yaz')}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderBody = () => {
    if (isGuest || (yalnizBenim && !myReview)) return null;
    if (isLoading) {
      return <ActivityIndicator size="small" style={styles.loader} />;
    }

    // "Yüklenemedi" ile "henüz yok" AYRI durumlar — ikisini aynı boş ekranla
    // göstermek sessiz bir yalan olurdu (docs/AI_RULES.md §2, Madde 142'de
    // Akış için çözülen aynı sorun).
    if (hasError) return hataKutusu(t('reviewsError', 'İncelemeler yüklenemedi.'));

    if (reviews.length === 0) {
      // «İlk incelemeyi sen yaz» demek, benimkini okuyamamışken yanlış olurdu.
      if (mobil && kendiOkunamadi) return null;
      // Bugünkü ölçekte neredeyse HER yapımda bu dal çalışacak. Bu yüzden
      // hata gibi DEĞİL, davet gibi görünmeli (docs/design/REVIEWS_PLAN.md §7).
      return (
        <Text style={styles.emptyText}>
          {mobil ? t('incelemeIlk') : t('reviewsEmpty', 'Henüz kimse inceleme yazmadı. İlk sen ol!')}
        </Text>
      );
    }

    if (mobil) {
      const gorunen = yalnizBenim ? [] : ilkKartlar;
      return (
        <View style={styles.kartlar}>
          {myReview && sar(myReview.id, (
            <IncelemeKarti
              review={myReview}
              isOwn
              puan={puan ? puan.deger : myReview.rating}
              puanGizli={puanGizli}
              onToggleLike={() => toggleReviewLike(myReview.id)}
              onYanit={() => yanitAc(myReview.id, myReview.commentCount > 0)}
              onEdit={duzenle}
              onDelete={handleDelete}
            />
          ))}
          {gorunen.map((review) => sar(review.id, (
            <IncelemeKarti
              review={review}
              isOwn={false}
              puan={review.rating}
              onToggleLike={() => toggleReviewLike(review.id)}
              onYanit={() => yanitAc(review.id, review.commentCount > 0)}
              onEngellendi={() => void refresh(true)}
            />
          )))}
          {!yalnizBenim && gorunen.length < otherReviews.length && (
            <TouchableOpacity style={styles.tumuBtn} onPress={() => tumunuAc()} activeOpacity={0.8} accessibilityRole="button">
              <Text style={styles.tumuYazi}>{t('incelemeTumu', { sayi: toplam })}</Text>
              <ChevronRight size={17} color={MOBILE_PALETTE.steel} />
            </TouchableOpacity>
          )}
        </View>
      );
    }

    return (
      <View>
        {/* Kendi incelemem HER ZAMAN en üstte — kullanıcı kendi yazdığını
            listede aramak zorunda kalmasın. */}
        {myReview &&
          sar(
            myReview.id,
            <ReviewItem
              review={myReview}
              isOwn
              onToggleLike={() => toggleReviewLike(myReview.id)}
              onEdit={duzenle}
              onDelete={handleDelete}
            />
          )}
        {otherReviews.map((review) =>
          sar(
            review.id,
            <ReviewItem review={review} isOwn={false} onToggleLike={() => toggleReviewLike(review.id)} />
          )
        )}
      </View>
    );
  };

  const toplam = reviews.length >= REVIEW_LIST_LIMIT ? `${REVIEW_LIST_LIMIT}+` : reviews.length;

  return (
    <View ref={bolumRef} style={yalnizBenim ? undefined : styles.section}>
      {!yalnizBenim && <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>
          {t('kaymakReviewsTitle', 'İncelemeler')}
        </Text>
        {reviews.length > 0 && <Text style={styles.count}>{toplam}</Text>}
      </View>}

      {renderWriteAction()}

      {/* tmdbId henüz çözülmediyse buton pasif — kullanıcı NEDEN pasif
          olduğunu görmeli, yoksa "bozuk" sanır. */}
      {!isGuest && !canSubmit && isTmdbIdPending && (
        <Text style={styles.pendingNote}>
          {t('reviewTmdbPending', 'Yapım bilgisi yükleniyor…')}
        </Text>
      )}

      {renderBody()}

      {/* Mevcut metin BİZİM satırımızdan geliyor (v2). */}
      <WriteReviewSheet
        visible={sheetVisible}
        onClose={() => { menuden.current = false; setSheetVisible(false); }}
        isSubmitting={isSubmitting}
        initialBody={myReview?.note ?? undefined}
        initialSpoiler={myReview?.noteSpoiler}
        bolumSayfasi={bolumSayfasi}
        yapimAdi={yapim.ad}
        puan={puan}
        puanGizli={puanGizli}
        onSubmit={handleSubmit}
      />
    </View>
  );
}
