import axios from 'axios';

// Tercihler RLS görünürlüğünü değiştirir. Kayıtlar kütüphanede ve kaynak tablolarda kalır.
const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

export interface FeedPrivacySettings {
  publishWatches: boolean;
  publishRatings: boolean;
  /** İnceleme ve gönderiler akışta görünsün mü (021). */
  publishManual: boolean;
}

export async function getFeedPrivacySettings(traktAccessToken: string): Promise<FeedPrivacySettings> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/privacy/get`,
    { traktAccessToken },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) {
    throw new Error(response.data?.message || 'Ayarlar okunamadı.');
  }
  // `?? true`: satır bulunamadıysa (ör. henüz senkron olmamış yeni kullanıcı)
  // GÖRÜNÜR varsay — bir kullanıcının içeriğini, ayarını hiç vermediği
  // hâlde gizlemek yanlış olurdu (eski anon-key okumasının aynı gerekçesi).
  const settings = response.data?.settings ?? {};
  return {
    publishWatches: settings.publishWatches ?? true,
    publishRatings: settings.publishRatings ?? true,
    publishManual: settings.publishManual ?? true,
  };
}

export async function updateFeedPrivacy(
  traktAccessToken: string,
  patch: Partial<FeedPrivacySettings>
): Promise<void> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/privacy`,
    { traktAccessToken, patch },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) {
    throw new Error(response.data?.message || 'İşlem başarısız.');
  }
}
