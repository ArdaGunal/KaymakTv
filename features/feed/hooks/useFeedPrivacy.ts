import { useCallback, useEffect, useState } from 'react';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { useTranslation } from 'react-i18next';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { useAuth } from '../../../context/AuthContext';
import { useOneGelince } from './useOneGelince';
import { akisGorunurlugunuYenile } from '../services/feedApi';
import { getFeedPrivacySettings, updateFeedPrivacy, FeedPrivacySettings } from '../services/feedPrivacy';

const DEFAULT_SETTINGS: FeedPrivacySettings = {
  publishWatches: true,
  publishRatings: true,
  publishManual: true,
};

type SavingKey = keyof FeedPrivacySettings | 'hideAll' | null;

export function useFeedPrivacy() {
  const { t } = useTranslation('feed');
  const { accessToken, isGuest } = useAuth();
  const [settings, setSettings] = useState<FeedPrivacySettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  /** Sunucudan bir kez okundu mu? Okunmadan eldeki değer yalnız varsayılandır, gerçek ayar diye gösterilmez. */
  const [okundu, setOkundu] = useState(false);
  const [deneme, setDeneme] = useState(0);
  const [savingKey, setSavingKey] = useState<SavingKey>(null);
  /**
   * Y18: kaydetme başarısız olduğunda kullanıcıya GÖSTERİLECEK mesaj.
   *
   * Eskiden catch yalnızca console.warn atıp anahtarı eski hâline döndürüyordu.
   * Kullanıcı gizle der, Worker 401/429 döner, anahtar SESSİZCE geri açılır —
   * fark etmezse aktiviteleri paylaşılmaya devam eder ve GİZLEDİĞİNİ SANIR.
   * Bir beğeni değil, bir GİZLİLİK kontrolü; burada sessizlik kabul edilemez
   * (AI_RULES §2). Optimistic UI geri alınması geri bildirim değildir.
   */
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || isGuest) {
      setIsLoading(false);
      return;
    }
    const epoch = oturumKusagi();
    let cancelled = false;
    (async () => {
      try {
        // F11/Y15: artık `accessToken`'ın kendisiyle Worker'dan okunuyor —
        // kimlik `resolveCaller` tarafında doğrulanıyor, ayrıca slug çözmeye
        // gerek yok (bkz. features/feed/services/feedPrivacy.ts).
        const current = await getFeedPrivacySettings(accessToken);
        if (!cancelled && epoch === oturumKusagi()) {
          setSettings(current);
          setOkundu(true);
        }
      } catch (error) {
        console.warn('[Feed] Gizlilik ayarları okunamadı:', error);
      } finally {
        if (!cancelled && epoch === oturumKusagi()) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isGuest, deneme]);

  const okunamadi = !isLoading && !okundu && !!accessToken && !isGuest;
  const yenidenDene = useCallback(() => {
    setIsLoading(true);
    setDeneme((n) => n + 1);
  }, []);
  useOneGelince(yenidenDene, okunamadi);

  // Tek bir alanı (İzlediklerimi Paylaş / Puanlarımı Paylaş) günceller.
  const update = useCallback(
    async (key: keyof FeedPrivacySettings, value: boolean) => {
      if (!accessToken || isGuest || savingKey) return;
      const epoch = oturumKusagi();
      const previous = settings;
      setSettings((s) => ({ ...s, [key]: value })); // iyimser (optimistic) güncelleme
      setSaveError(null);
      setSavingKey(key);
      try {
        await updateFeedPrivacy(accessToken, { [key]: value });
        if (epoch === oturumKusagi()) akisGorunurlugunuYenile();
      } catch (error) {
        if (epoch !== oturumKusagi()) return;
        setSettings(previous);
        console.warn('[Feed] Gizlilik ayarı kaydedilemedi:', error);
        // Sessiz geri alma GERİ BİLDİRİM DEĞİLDİR (AI_RULES §2) — kullanıcı
        // anahtarın kendi kendine geri açıldığını fark etmezse gizlediğini sanır.
        setSaveError(t(akisYazimHataAnahtari(error) ?? 'settings:feedPrivacySaveError'));
      } finally {
        if (epoch === oturumKusagi()) setSavingKey(null);
      }
    },
    [accessToken, isGuest, savingKey, settings, t]
  );

  // "Her Şeyi Gizle" — DB'de ayrı bir alan DEĞİL, ikisini birden tek istekte
  // değiştiren bir kısayol. Açılınca ikisini de false yapar; kapanınca
  // ikisini de true'ya döndürür (bkz. kullanıcının istediği simetrik davranış).
  const setHideAll = useCallback(
    async (hide: boolean) => {
      if (!accessToken || isGuest) return;
      const epoch = oturumKusagi();
      const previous = settings;
      const next: FeedPrivacySettings = {
        publishWatches: !hide,
        publishRatings: !hide,
        // 021: artık ÜÇÜ birden. Bu alan eklenmeden "Her Şeyi Gizle" adını
        // taşıyan anahtar incelemeleri ve gönderileri kapsamıyordu — F4'te
        // kullanıcının bulduğu kusur tam olarak buydu.
        publishManual: !hide,
      };
      setSettings(next);
      setSaveError(null);
      setSavingKey('hideAll');
      try {
        await updateFeedPrivacy(accessToken, next);
        if (epoch === oturumKusagi()) akisGorunurlugunuYenile();
      } catch (error) {
        setSettings(previous);
        console.warn('[Feed] Gizlilik ayarı kaydedilemedi:', error);
        // Sessiz geri alma GERİ BİLDİRİM DEĞİLDİR (AI_RULES §2) — kullanıcı
        // anahtarın kendi kendine geri açıldığını fark etmezse gizlediğini sanır.
        setSaveError(t(akisYazimHataAnahtari(error) ?? 'settings:feedPrivacySaveError'));
      } finally {
        if (epoch === oturumKusagi()) setSavingKey(null);
      }
    },
    [accessToken, isGuest, savingKey, settings, t]
  );

  // Türetilmiş (derived) durum — ÜÇÜ de kapalıysa "Her Şeyi Gizle" açık
  // görünür. Ayrı bir DB bayrağı yok, tek gerçek kaynak bu üç alan; biri
  // dışarıdan (ör. başka bir cihazdan) tekrar açılırsa bu değer otomatik
  // güncellenir, senkron dışı kalma riski yok (008'in modeli — genişledi ama
  // ilkesi değişmedi).
  const hideAll =
    !settings.publishWatches && !settings.publishRatings && !settings.publishManual;

  return { settings, hideAll, isLoading, okunamadi, yenidenDene, savingKey, saveError, update, setHideAll };
}
