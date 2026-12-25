import axios from 'axios';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { onSahipUyusmadi } from '../../../services/auth/oturumOlaylari';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import * as SecureStore from '../../../utils/secureStorage';
import { isKaymakSessionToken } from '../../../services/api/traktClient';
import { getMyProfile } from './profile';
import { CACHE_TTL } from '../../../utils/cacheTTL';

// Kullanıcı Engelleme — KaymakTV'ye özel, Trakt'a hiç dokunmaz (bkz.
// docs/design/FEED_SOCIAL_PLAN.md §4). Okuma doğrudan Supabase'ten (anon key +
// RLS SELECT — diğer tüm sosyal tablolarla aynı "herkese açık oku,
// görünürlüğü client'ta filtrele" deseni, bkz. feedApi.ts); yazma
// (engelle/kaldır) Worker üzerinden (kimlik doğrulamalı, /feed/block).
const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

// ── Kendi Supabase users.id'im ──────────────────────────────────────────
// NOT: feedPublish.ts'teki `resolveMe().id` BU DEĞİL — orası yalnızca
// iyimser kart çizmek için `me-{slug}` sahte bir id kullanıyor.
// `user_blocks.blocker_id`'yi sorgulamak için GERÇEK Supabase uuid'i gerekir.
//
// 🔴 F7 — KİMLİK ARTIK TRAKT'A BAĞLI DEĞİL.
// ESKİ HÂLİ tek yoldan geçiyordu: `getMyTraktSlug()` → Trakt'a HTTP isteği →
// slug → `users` tablosunda ara. Bunun iki sonucu vardı:
//   1. Trakt'ı OLMAYAN bir kullanıcı (F8'in Google girişi) için `getMyTraktSlug()`
//      `null` döner ve kimlik HİÇ çözülemezdi — engelleme, yorum sahipliği
//      ("sil" butonu), inceleme sahipliği ve beğeni durumunun tamamı sessizce
//      çalışmazdı.
//   2. Trakt kesintisinde mevcut kullanıcı da kendi kimliğini kaybediyordu.
//
// `users.id` DEĞİŞMEYEN bir birincil anahtar, dolayısıyla diske yazmak güvenli
// ve TTL gerektirmiyor (`myIdentity.ts`'in slug için kullandığı desenin aynısı).
// Öncelik sırası: bellek → disk → (yalnızca gerekirse) Worker'ın
// `/account/profile/get` ucu — iki oturum türünde de aynı (MISAFIR-1B I-a; Trakt
// slug'ı üzerinden çözüm kalktı). Son adım diskinde henüz id olmayan hesaplar içindir.
export const MY_USER_ID_STORAGE_KEY = 'myIdentity.supabaseUserId';

let kimlikDiskIsi: Promise<unknown> = Promise.resolve();
let myUserIdCache: { id: string | null; fetchedAt: number } | null = null;
// HIZ-02 (M574): yeni girişte akış, kuyruklar ve Realtime aynı kimliği aynı anda çözüyor. Yoldaki çözüm paylaşılır.
let yoldakiKimlik: Promise<string | null> | null = null;

export function invalidateMySupabaseUserId(): void {
  myUserIdCache = null;
  yoldakiKimlik = null;
  // Disk kopyası da gitmeli: `AuthContext` bunu ÇIKIŞTA çağırıyor ve kalan
  // bir id, bir sonraki hesabın oturumunda önceki kullanıcının kimliği olarak
  // okunurdu (K2'de bulunan önbellek sınıfının aynısı, kalıcı hâli).
  // Ateşle-ve-unut: `AuthContext` bu fonksiyonu senkron çağırıyor.
  kimlikDiskIsi = kimlikDiskIsi.then(() => AsyncStorage.removeItem(MY_USER_ID_STORAGE_KEY)).catch((error) =>
    console.warn('[userBlocks] users.id diskten silinemedi:', error)
  );
}

/**
 * `users.id` UUID biçim kontrolü.
 *
 * 🔴 NEDEN VAR (2026-08-22, canlıda bulundu — kendi eklediğimiz kusur):
 * `setMySupabaseUserId(profile.userId)` KORUMASIZ çağrılıyordu. Worker'ın
 * `userId` döndüren sürümü DEPLOY EDİLMEDEN önce çalışan istemci
 * `profile.userId === undefined` alıyor ve bu değeri diske yazıyordu.
 * Web'de `AsyncStorage` = `localStorage`, yani diske **`"undefined"` STRING'i**
 * düştü. Sonraki her açılışta disk adımı bunu TRUTHY okuyup kimlik olarak
 * döndürdü → akış sorgusu `.in('user_id', ['undefined'])` oldu ve HİÇBİR
 * satır getirmedi. Deploy doğru yapılmıştı; zehirlenmiş önbellek onu
 * maskeliyordu — belirti "hiç düzelmemiş" gibi görünüyordu.
 *
 * Ders: kalıcı bir önbelleğe yazarken değerin GEÇERLİ olduğu doğrulanmalı.
 * Bir kez bozuk yazılan disk değeri, kaynak düzelse bile kendi kendine
 * onarılmaz. Bu yüzden kontrol İKİ yönlü: yazarken de, okurken de.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidUserId = (id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id);

/** Kimlik çözüldüğünde (giriş akışı) çağrılır — F8'in Google dalı bunu kullanacak. */
export async function setMySupabaseUserId(id: string): Promise<void> {
  // Geçersiz değer ASLA yazılmaz — yukarıdaki nota bakınız.
  if (!isValidUserId(id)) {
    console.warn('[userBlocks] Geçersiz users.id yazılmadı:', id);
    return;
  }
  myUserIdCache = { id, fetchedAt: Date.now() };
  const epoch = oturumKusagi();
  kimlikDiskIsi = kimlikDiskIsi.then(async () => {
    if (epoch === oturumKusagi()) await AsyncStorage.setItem(MY_USER_ID_STORAGE_KEY, id);
  }).catch((error) => console.warn('[userBlocks] users.id diske yazılamadı:', error));
  await kimlikDiskIsi;
}

export async function getMySupabaseUserId(): Promise<string | null> {
  if (myUserIdCache && Date.now() - myUserIdCache.fetchedAt < CACHE_TTL.SHORT) {
    return myUserIdCache.id;
  }
  if (yoldakiKimlik) return yoldakiKimlik;
  const bu: Promise<string | null> = kimligiCoz().finally(() => {
    if (yoldakiKimlik === bu) yoldakiKimlik = null;
  });
  yoldakiKimlik = bu;
  return bu;
}

async function kimligiCoz(): Promise<string | null> {
  const epoch = oturumKusagi();
  // 1) Disk — sağlayıcıdan bağımsız, ağ gerektirmez.
  try {
    await kimlikDiskIsi;
    if (epoch !== oturumKusagi()) return null;
    const stored = await AsyncStorage.getItem(MY_USER_ID_STORAGE_KEY);
    if (epoch !== oturumKusagi()) return null;
    if (isValidUserId(stored)) {
      myUserIdCache = { id: stored, fetchedAt: Date.now() };
      return stored;
    }
    if (stored) {
      // ZEHİRLENMİŞ DEĞER (ör. `"undefined"` string'i — bkz. isValidUserId'in
      // başlığı). Sil ki aşağıdaki taze çözüm yolu çalışabilsin; aksi halde
      // kaynak düzelse bile bu satır sonsuza dek bozuk değeri döndürürdü.
      console.warn('[userBlocks] Diskteki users.id geçersiz, temizleniyor:', stored);
      await AsyncStorage.removeItem(MY_USER_ID_STORAGE_KEY);
    }
  } catch (error) {
    console.warn('[userBlocks] users.id diskten okunamadı:', error);
  }

  // 2) Worker'ın kimlik doğrulamalı ucu (`/account/profile/get`) — Google-only ve Trakt'lı
  //    oturumda AYNI yol (MISAFIR-1B I-a). Eskiden Trakt'lı oturum `getMyTraktSlug()` +
  //    `users.trakt_slug` sorgusuyla çözülüyordu; Trakt adı artık istemciden hiç okunmaz
  //    (K-36, kilidi `tests/arayuz/trakt-slug-kilidi.test.mjs`).
  //
  //    ⚠️ NEDEN BURADA, giriş akışında değil: giriş akışı bunu zaten yazıyor, ama
  //    YALNIZCA ilk kayıtta. Önceden açılmış hesapların diskinde değer yok; çözümü
  //    tek bir yere (bu fonksiyona) koymak, her çağıranın kendi başına telafi
  //    etmesinden daha güvenli — "ben kimim" sorusunun TEK cevabı burası.
  const token = await SecureStore.getItemAsync('traktAccessToken');
  if (epoch !== oturumKusagi()) return null;
  // Misafir / oturumsuz: kimlik yok, ağa çıkılmaz.
  if (!token) return null;
  const googleOturumu = isKaymakSessionToken(token);
  try {
    const profile = await getMyProfile(token);
    if (epoch !== oturumKusagi()) return null;
    // 🔴 KORUMA ZORUNLU: Worker'ın `userId` döndüren sürümü deploy
    // edilmemişse bu alan `undefined` gelir. Korumasız bırakıldığında
    // diske `"undefined"` string'i yazıldı ve akış kalıcı olarak boş
    // kaldı (bkz. isValidUserId başlığı) — kusur BUYDU.
    if (!isValidUserId(profile.userId)) {
      console.warn('[userBlocks] Worker geçerli bir userId döndürmedi (deploy güncel mi?).');
      return null;
    }
    myUserIdCache = { id: profile.userId, fetchedAt: Date.now() };
    void setMySupabaseUserId(profile.userId);
    return profile.userId;
  } catch (error) {
    if (epoch !== oturumKusagi()) return null;
    console.warn('[userBlocks] Kimlik Worker\'dan çözülemedi:', error);
    // Çağıranın bugünkü davranışı korunur: Google-only oturum okunamayınca `null`
    // (önbelleğe YAZILMAZ). Trakt'lı oturumda eski yol okuma hatasında FIRLATIYORDU;
    // öyle kalır — «kimlik okunamadı» hiçbir yerde «kimse yok» diye önbelleğe düşmez.
    if (googleOturumu) return null;
    throw error;
  }
}

// ── Engellenen/Engelleyen kümesi ────────────────────────────────────────
// Akış, yorumlar ve Realtime AYNI kümeyi paylaşmalı (bkz.
// docs/design/FEED_SOCIAL_PLAN.md §4.3) — "ben kimi engelledim" VEYA "beni kim
// engelledi" birleşimi, ikisi de görünürlükte aynı sonucu (karşılıklı
// görünmezlik) doğurur.
let blockedIdsCache: { ids: Set<string>; fetchedAt: number } | null = null;
// HIZ-02 (M574): girişte aynı küme aynı anda iki kez isteniyordu (4 okuma). Yoldaki okuma paylaşılır.
let yoldakiEngelOkumasi: Promise<Set<string>> | null = null;

export function invalidateBlockedUserIds(): void {
  blockedIdsCache = null;
  yoldakiEngelOkumasi = null;
}

export async function getBlockedUserIds(force = false): Promise<Set<string>> {
  if (!force) {
    if (blockedIdsCache && Date.now() - blockedIdsCache.fetchedAt < CACHE_TTL.SHORT) return blockedIdsCache.ids;
    if (yoldakiEngelOkumasi) return yoldakiEngelOkumasi;
  }
  const epoch = oturumKusagi();
  const bu: Promise<Set<string>> = engelleriOku()
    .then((ids) => {
      if (epoch !== oturumKusagi()) return new Set<string>();
      // Yolda iken geçersiz kılındıysa (engelleme, çıkış) bu sonuç eskidir: önbelleğe yazılmaz.
      if (yoldakiEngelOkumasi === bu) blockedIdsCache = { ids, fetchedAt: Date.now() };
      return ids;
    })
    .finally(() => {
      if (yoldakiEngelOkumasi === bu) yoldakiEngelOkumasi = null;
    });
  yoldakiEngelOkumasi = bu;
  return bu;
}

async function engelleriOku(): Promise<Set<string>> {
  const guncel = oturumKorumasiniAl();
  await akisUyeBelgesiniDogrula();
  const myId = guncel() ? await getMySupabaseUserId() : null;
  if (!guncel() || !myId) throw new Error("Engel listesi için üye kimliği alınamadı");

  const [blockedByMeRes, blockingMeRes] = await Promise.all([
    supabase.from('user_blocks').select('blocked_id').eq('blocker_id', myId),
    supabase.from('user_blocks').select('blocker_id').eq('blocked_id', myId),
  ]);
  if (blockedByMeRes.error) throw blockedByMeRes.error;
  if (blockingMeRes.error) throw blockingMeRes.error;

  return new Set<string>([
    ...((blockedByMeRes.data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id),
    ...((blockingMeRes.data ?? []) as { blocker_id: string }[]).map((r) => r.blocker_id),
  ]);
}

/** Ben BU kişiyi engellemiş miyim (yönlü) — menüde "Engelle" mi "Engeli
 *  Kaldır" mı gösterileceğine karar vermek için. `getBlockedUserIds`'teki
 *  (yönsüz, "engelleyen VEYA engellenen") birleşimden FARKLI bir soru. */
export async function amIBlocking(myUserId: string, targetUserId: string): Promise<boolean> {
  const guncel = oturumKorumasiniAl();
  await akisUyeBelgesiniDogrula();
  if (!guncel()) return false;
  const { data, error } = await supabase
    .from('user_blocks')
    .select('id')
    .eq('blocker_id', myUserId)
    .eq('blocked_id', targetUserId)
    .maybeSingle();
  if (error) throw error;
  return guncel() && !!data;
}

export interface BlockedUser {
  id: string;
  username: string;
  avatarUrl: string | null;
  blockedAt: string;
}

// Ayarlar → "Engellenen Kullanıcılar" listesi — yalnızca BEN kimi
// engelledim gösterilir (beni engelleyenlerin listesi kasıtlı olarak
// gösterilmiyor, kullanıcıya "seni kim engelledi" bilgisini vermiyoruz).
export async function getMyBlockedUsers(): Promise<BlockedUser[]> {
  const guncel = oturumKorumasiniAl();
  await akisUyeBelgesiniDogrula();
  const myId = guncel() ? await getMySupabaseUserId() : null;
  if (!myId || !guncel()) return [];

  // `users`e giden İKİ FK (blocker_id, blocked_id) var — PostgREST'e hangisi
  // olduğunu `!blocked_id` ile açıkça söylüyoruz, aksi halde "belirsiz ilişki"
  // hatası verir.
  const { data, error } = await supabase
    .from('user_blocks')
    .select('created_at, blocked:users!blocked_id(id, username, avatar_url)')
    .eq('blocker_id', myId)
    .order('created_at', { ascending: false });
  if (!guncel()) return [];
  if (error) throw error;

  return ((data ?? []) as any[])
    .filter((row) => row.blocked)
    .map((row) => ({
      id: row.blocked.id,
      username: row.blocked.username,
      avatarUrl: row.blocked.avatar_url,
      blockedAt: row.created_at,
    }));
}

/**
 * Engelleme hedefi (M339 · `BACKLOG` §F6).
 *
 * 🪪 Hedef HER ZAMAN `userId`: Google-only kullanıcının Trakt slug'ı YOK. Slug'la
 * engelleme yalnız Trakt topluluğu yorumları içindi; o yorumlar 2026-11-18'de
 * istemciden kalktı (TRAKT-YORUM-KALDIR). Worker eski APK'lar için
 * slug ile engellemeyi bir süre daha kabul ediyor (docs/design/TRAKT_YORUM_KALDIRMA.md).
 *
 * ⛔ `getUserIdBySlug` bu dosyadan SİLİNDİ — tek kullanıcısı `useBlockState`'ti
 * ve artık kimlik profil ucundan geliyor.
 */
export type EngelHedefi = { userId: string };

const engelGovdesi = (traktAccessToken: string, hedef: EngelHedefi) => ({
  traktAccessToken,
  blockedUserId: hedef.userId,
});

export async function blockUser(traktAccessToken: string, hedef: EngelHedefi): Promise<void> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/block`,
    engelGovdesi(traktAccessToken, hedef),
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  invalidateBlockedUserIds();
}

export async function unblockUser(traktAccessToken: string, hedef: EngelHedefi): Promise<void> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/unblock`,
    engelGovdesi(traktAccessToken, hedef),
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  invalidateBlockedUserIds();
}

onOturumKusagiDegisti(() => {
  invalidateMySupabaseUserId();
  invalidateBlockedUserIds();
});

// Ç7 Kenar 2: kuyruk 412 aldı ya da sahibi belgedeki kişi değil → «ben» kimliği yeniden çözülür.
onSahipUyusmadi(invalidateMySupabaseUserId);
