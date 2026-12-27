import SpoilerDugmesi, { SpoilerUyarisi } from '../../components/SpoilerDugmesi';
import RatingModal from '../modals/RatingModal';
import { formatRating } from '../../utils/formatRating';
import { useSpoilerEditor } from '../../hooks/useSpoilerEditor';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Keyboard,
  Platform,
  KeyboardAvoidingView,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { X, AlertTriangle, ChevronRight } from '../icons';
import { useTranslation } from 'react-i18next';
import { incelemeHataMetni, IncelemeHataNedeni } from '../../hooks/useMediaReviews';
import { MAX_REVIEW_CHARS, MIN_REVIEW_CHARS } from '../../utils/reviewLimits';
import { confirmAsync } from '../../utils/confirmDialog';
import { styles, SPOILER_IZI } from './writeReview.styles';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';

/** Yapım sayfasının puanı: değer kütüphaneden gelir, kaydetme sayfanın kendi yoludur. */
export interface IncelemePuani {
  /** 1–10; puan yoksa boş. */
  deger: number | null | undefined;
  ver: (puan: number) => unknown;
  kaldir: () => unknown;
}

/**
 * İnceleme yazma/düzenleme ekranı.
 *
 * ⚠️ v2: TEK yazma hedefi var. Worker'ın `/feed/review` ucuna yazılır, o da
 * yalnızca `feed_posts`'e yazar — **Trakt'a hiçbir şey gitmez**
 * (bkz. docs/design/REVIEWS_PLAN.md v2 §1). Artık "iki kapı" sorunu yapısal olarak
 * imkânsız: dizi, film VE bölüm sayfalarının üçü de bu sheet'i kullanıyor
 * (bölüm incelemeleri F2'de açıldı, `episodeNumber` ile ayrışıyor ve `in_feed`
 * türetilmiş kolonu sayesinde ana akışa düşmüyor).
 *
 * Eskiden bu satırda `components/WriteCommentSheet.tsx` ile karşılaştırma
 * vardı — o dosya K1'de silindi (Trakt'a doğrudan yazan v1 yolu).
 *
 * Gönderme mantığı BURADA DEĞİL: `onSubmit` prop'u `useMediaReviews`
 * hook'undan gelir (docs/AI_RULES.md §1 — UI yalnızca gösterir).
 */

interface WriteReviewSheetProps {
  visible: boolean;
  onClose: () => void;
  isSubmitting: boolean;
  /** Düzenleme modunda mevcut inceleme metni (bizim DB'mizden). */
  initialBody?: string;
  initialSpoiler?: boolean;
  /** Bölüm incelemesi ana akışa düşmez (`in_feed`); alttaki not buna göre değişir. */
  bolumSayfasi?: boolean;
  yapimAdi: string;
  puan?: IncelemePuani;
  /** Puanlarım akışta gizli: puan satırında söylenir. */
  puanGizli?: boolean;
  onSubmit: (body: string, spoiler: boolean) => Promise<{ ok: true } | { ok: false; neden: IncelemeHataNedeni; durum?: number; askiMetni?: string | null }>;
}

export default function WriteReviewSheet({
  visible,
  onClose,
  isSubmitting,
  initialBody,
  initialSpoiler,
  bolumSayfasi = false,
  yapimAdi,
  puan,
  puanGizli = false,
  onSubmit,
}: WriteReviewSheetProps) {
  const { t } = useTranslation(['media', 'common', 'feed']);
  const insets = useSafeAreaInsets();
  const girdiRef = useRef<TextInput>(null);
  const [puanAcik, setPuanAcik] = useState(false);
  const [klavyeAcik, setKlavyeAcik] = useState(false);
  useEffect(() => {
    const ac = Keyboard.addListener('keyboardDidShow', () => setKlavyeAcik(true));
    const kapa = Keyboard.addListener('keyboardDidHide', () => setKlavyeAcik(false));
    return () => { ac.remove(); kapa.remove(); };
  }, []);
  const [inputText, setInputText] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ⚠️ v2: Mevcut metin artık TRAKT'TAN OKUNMUYOR. v1'de `useMyMediaComment`
  // ile Trakt'taki yorum ön-doldurulurdu, çünkü inceleme oraya da yazılıyordu
  // ve kullanıcının Trakt web'den yazdığının üzerine boş kutuyla yazması
  // önlenmeliydi. Trakt'a yazmayı bıraktığımız için (docs/design/REVIEWS_PLAN.md v2)
  // tek gerçek kaynak KENDİ satırımız — çağıran onu `initialBody` ile geçiyor.
  const trimmed = inputText.trim();
  const { girdiProps, spoilerEkle, uyari, degismedi, uzunluk: charCount } = useSpoilerEditor(inputText, setInputText, girdiRef);
  const isTooShort = charCount > 0 && charCount < MIN_REVIEW_CHARS;
  const isTooLong = charCount > MAX_REVIEW_CHARS;
  const canSend = charCount >= MIN_REVIEW_CHARS && !isTooLong && !isSubmitting;

  // Sheet AÇILDIĞINDA mevcut metni yükle. Bağımlılıkta `visible` var ki
  // kullanıcı yazarken (her tuşta) sıfırlanmasın.
  useEffect(() => {
    if (visible) {
      setInputText(initialBody ?? '');
      setIsSpoiler(!!initialSpoiler);
      setErrorMessage(null);
      setPuanAcik(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleSend = async () => {
    if (!canSend) return;
    setErrorMessage(null);
    const result = await onSubmit(trimmed, isSpoiler);
    if (result.ok) {
      onClose();
      return;
    }
    // ⚠️ TÜNEL PROBLEMİ — EMEK KAYBOLMAZ.
    // Sınır 5000 karakter; kullanıcı uzun bir metin yazmış olabilir. Hata
    // durumunda sheet KAPANMAZ, metin kutuda KALIR, sebep ekranda görünür.
    // Kullanıcı ağı düzelip tekrar "Gönder"e basabilir.
    // (Sheet kapanma sıfırlaması bilinçli olarak `visible` AÇILIRKEN çalışıyor,
    // kapanırken değil — böylece burada state'i temizleyen bir yan etki yok.)
    setErrorMessage(result.askiMetni ?? incelemeHataMetni(t, result.neden, result.durum));
  };

  /**
   * Kapatma isteği — YAZILMIŞ METİN VARSA ÖNCE ONAY İSTER.
   *
   * Hata yolu yukarıda korunuyor ama emeğin kaybolduğu İKİNCİ bir yol daha
   * var: kullanıcının yanlışlıkla kapatması (X'e dokunma, Android geri tuşu).
   * 5000 karakterlik bir metin için bu, hata kadar can sıkıcı.
   */
  const handleRequestClose = async () => {
    const hasUnsavedChanges = trimmed.length > 0 && trimmed !== (initialBody ?? '').trim();
    if (!hasUnsavedChanges) {
      onClose();
      return;
    }
    const confirmed = await confirmAsync(
      t('reviewDiscardTitle', 'İncelemeden çıkılsın mı?'),
      t('reviewDiscardText', 'Yazdıkların kaydedilmeyecek.'),
      t('reviewDiscardConfirm', 'Vazgeç'),
      t('feed:keepEditing')
    );
    if (confirmed) onClose();
  };

  // Kullanıcı butonun NEDEN pasif olduğunu her an görsün (WriteCommentSheet'teki
  // `hint` deseninin aynısı — oradaki gerekçe: hatayı yalnızca gönderme
  // denemesinden sonra göstermek kullanıcıyı kör bırakıyordu).
  const hint = useMemo(() => {
    if (isTooLong) {
      return { text: t('reviewHintTooLong', { max: MAX_REVIEW_CHARS }), isError: true };
    }
    if (charCount === 0) {
      return { text: t('reviewHintEmpty', 'Ne düşündüğünü yaz.'), isError: false };
    }
    if (isTooShort) {
      return { text: t('reviewHintTooShort', { min: MIN_REVIEW_CHARS }), isError: true };
    }
    return { text: t('reviewHintCount', { chars: charCount, max: MAX_REVIEW_CHARS }), isError: false };
  }, [charCount, isTooShort, isTooLong, t]);

  const puanSec = () => {
    Keyboard.dismiss();
    setPuanAcik(true);
  };

  // onRequestClose = Android geri tuşu — o da onay akışından geçmeli.
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleRequestClose}
      // `autoFocus` Android penceresinde imleci koyuyor ama klavyeyi açmıyordu.
      onShow={() => { if (!initialBody) setTimeout(() => girdiRef.current?.focus(), 80); }}>
      {/* Android kapanan klavyeye gezinme çubuğu kadar yükseklik bildiriyor; kapalıyken pay eklenmezse boşluk kalmaz. */}
      <KeyboardAvoidingView
        behavior="padding"
        enabled={Platform.OS === 'ios' || klavyeAcik}
        style={[styles.modalOverlay, { paddingTop: insets.top + 8 }]}
      >
        <View style={[styles.sheetContainer, { paddingBottom: klavyeAcik ? 12 : insets.bottom + 16 }]}>
          <View style={styles.header}>
            <View style={styles.basliklar}>
              <Text style={styles.title}>
                {initialBody ? t('editReview', 'İncelemeni Düzenle') : t('writeReview', 'İnceleme Yaz')}
              </Text>
              <Text style={styles.yapim} numberOfLines={1}>{yapimAdi}</Text>
            </View>
            <TouchableOpacity
              onPress={handleRequestClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={t('close')}
            >
              <X color={MOBILE_PALETTE.muted} size={22} />
            </TouchableOpacity>
          </View>

          {/* Klavye açık küçük ekranda orta kısım kayar; «Paylaş» hep görünür kalır. */}
          <ScrollView style={styles.orta} contentContainerStyle={styles.ortaIcerik} keyboardShouldPersistTaps="handled">
            <TextInput
              style={[styles.textInput, hint.isError && styles.inputError]}
              placeholder={t('reviewPlaceholder', 'Bu yapım hakkında ne düşünüyorsun?')}
              placeholderTextColor={MOBILE_PALETTE.mutedDeep}
              value={inputText}
              {...girdiProps}
              multiline
              textAlignVertical="top"
              editable={!isSubmitting}
              // `maxLength` YOK — bilinçli: kullanıcı sınırı aşan metnini
              // sessizce kırpmak yerine, ne kadar aştığını ipucu satırında
              // görüp kendisi kısaltsın.
            />
            <View style={styles.hintRow}>
              <SpoilerDugmesi onPress={spoilerEkle} disabled={isSubmitting} />
              <View style={styles.hint}>
                {hint.isError && <AlertTriangle size={13} color="#ef4444" />}
                <Text style={[styles.hintText, hint.isError && styles.hintTextError]}>{hint.text}</Text>
              </View>
            </View>
            <SpoilerUyarisi gorunur={uyari} degismedi={degismedi} />

            <View style={styles.satirlar}>
              {puan && (
                <>
                  <TouchableOpacity style={styles.satir} onPress={puanSec} disabled={isSubmitting} activeOpacity={0.7} accessibilityRole="button">
                    <Text style={[styles.satirAd, styles.satirBosluk]}>{t('incelemePuanin')}</Text>
                    <Text style={[styles.satirDeger, !!puan.deger && styles.puanDeger]}>
                      {puan.deger ? `${formatRating(puan.deger)}/5` : t('incelemePuanVer')}
                    </Text>
                    <ChevronRight size={18} color={MOBILE_PALETTE.mutedDeep} />
                  </TouchableOpacity>
                  {puanGizli && !!puan.deger && <Text style={styles.gizliNot}>{t('incelemePuanGizli')}</Text>}
                  <View style={styles.cizgi} />
                </>
              )}
              {/* Switch'i TouchableOpacity ile SARMAMAK önemli (çift tetikleme). */}
              <View style={styles.satir}>
                <TouchableOpacity style={styles.satirAdAlani} onPress={() => setIsSpoiler((v) => !v)} disabled={isSubmitting} activeOpacity={0.7}>
                  <Text style={styles.satirAd}>{t('containsSpoiler')}</Text>
                </TouchableOpacity>
                <Switch value={isSpoiler} onValueChange={setIsSpoiler} disabled={isSubmitting}
                  trackColor={SPOILER_IZI} thumbColor={isSpoiler ? MOBILE_PALETTE.text : MOBILE_PALETTE.muted}
                  accessibilityLabel={t('containsSpoiler')} />
              </View>
            </View>

            {errorMessage && (
              <View style={styles.errorBox}>
                <AlertTriangle size={13} color="#ef4444" />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            )}
          </ScrollView>

          <TouchableOpacity
            style={[styles.gonder, !canSend && styles.gonderPasif]}
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSend, busy: isSubmitting }}
          >
            {isSubmitting ? <ActivityIndicator size="small" color={MOBILE_PALETTE.text} /> : (
              <Text style={[styles.gonderYazi, !canSend && styles.gonderYaziPasif]}>{initialBody ? t('common:save') : t('incelemePaylas')}</Text>
            )}
          </TouchableOpacity>
          <Text style={styles.footnote}>
            {bolumSayfasi
              ? t('reviewPublishNoteEpisode', 'İncelemen bu bölümün sayfasında yayınlanır.')
              : t('reviewPublishNote', 'İncelemen bu yapımın sayfasında yayınlanır.')}
          </Text>
        </View>
      </KeyboardAvoidingView>
      {/* Yazma penceresinin İÇİNDE: iOS'ta açık pencerenin dışındaki ikinci pencere görünmez. */}
      {puan && (
        <RatingModal visible={puanAcik} onClose={() => setPuanAcik(false)}
          userRating={puan.deger} onRate={puan.ver} onRemoveRating={puan.kaldir} />
      )}
    </Modal>
  );
}
