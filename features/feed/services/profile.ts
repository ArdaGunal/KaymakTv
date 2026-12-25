import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import axios from 'axios';
import { kuralOnayiZorunlu } from '../../../services/kuralOnayiKapisi';
import { listeDavetiniCoz, type ListeDaveti } from '../../../utils/listeDaveti';
import { profilYamasiOnayIsterMi } from '../../../utils/kuralOnayi';
import { askiYanitiCoz, type AskiBilgisi } from '../../../utils/hesapAskisi';
import { tekUcus } from '../../../utils/tekUcus';
import { sureyleSinirla } from '../../../utils/okumaSuresi';

// Profil güncelleme (kullanıcı adı + Google profil fotoğrafı kabul/red) —
// Google-only kullanıcı onboarding'i VE Ayarlar/Hesap'tan sonraki
// düzenlemeler AYNI ucu kullanır (bkz. Worker'daki handleAccountProfile).
// Aynı KAYMAK_WORKER_URL deseni — bkz. accountDeletion.ts/feedPrivacy.ts.
const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

export interface UpdateProfilePatch {
  /** Verilmezse dokunulmaz. Sunucu trim'ler, 1-30 karakter sınırı var. */
  username?: string;
  /** `null` = fotoğrafı kaldır, `undefined` = dokunma. Yalnızca https:// kabul edilir. */
  avatarUrl?: string | null;
  /** T4 · `043`. `null` = açıklamayı kaldır, `undefined` = dokunma. Sunucu normalize eder. */
  bio?: string | null;
  /** §C24 · `053`. `null` = görünen adı kaldır, `undefined` = dokunma. Sunucu normalize eder. */
  displayName?: string | null;
  /** M492 · isim ekranındaki «Devam» — adı değiştirmeden onaylar (`063 ad_onaylandi_at`). */
  adOnayla?: boolean;
}

export interface MyProfile {
  /** Supabase `users.id` — Google-only kullanıcı için kimliğin TEK kalıcı kaynağı. */
  userId: string;
  username: string;
  avatarUrl: string | null;
  /** ISO string veya `null` — hiç değiştirilmemişse `null` (kilit yok). */
  usernameUpdatedAt: string | null;
  /** T4 · `043`. `null` = hiç yazılmamış. */
  bio: string | null;
  /** §C24 · `053`. `null` = yok → arayüz @username gösterir. */
  displayName: string | null;
  /** M492 · `063`. `false` → ilk girişte isim ekranı. Alan gelmezse (eski Worker) `true`. */
  adOnaylandi: boolean;
  /** §C29 — hesap gizliliği; iki hesap türünde de BİZİM ayarımız (Trakt değil). */
  isPrivate: boolean;
  /** Kimlik birliği Faz 2 · `066` — değişmez hesap numarası; `null` = yok (066 öncesi). */
  kaymakNo: number | null;
  /** Faz 5 (M520) · «Giriş yöntemleri» — yalnız var/yok. Eski Worker'da `false`. */
  googleBagli: boolean;
  traktBagli: boolean;
  /** v1.0.4 · `108` — liste aktarma daveti. `undefined`: eski Worker ya da 108 yok. */
  listeDaveti?: ListeDaveti;
}

const USERNAME_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

// Worker `src/lib/profileBio.js` ile AYNI sınırlar (T4 · `043`). Yalnızca
// ekrandaki sayaç/uyarı için — gerçek kural sunucuda (`estimateCooldownRetryAt`
// ile aynı duruş).
export const BIO_EN_COK = 160;
export const BIO_EN_COK_SATIR = 3;

// Worker `src/lib/usernameRules.js` ile AYNI kural (§S3/§S12, M402): YENİ ya
// da DEĞİŞEN kullanıcı adı yalnız [A-Za-z0-9_], 3–30. Burası yalnız GÖSTERGE —
// ayrılmış adlar (`me`, `admin`…) bilinçli olarak kopyalanmadı; sunucu reddeder
// ve mesajı ekranda görünür (iki yerde yaşayan bir liste ıraksardı).
export const KULLANICI_ADI_EN_AZ = 3;
export const KULLANICI_ADI_EN_COK = 30;
export type KullaniciAdiSorunu = 'kisa' | 'uzun' | 'karakter' | 'ayrilmis';

/**
 * Worker `usernameRules.js` `AYRILMIS_ADLAR`'ın BİREBİR kopyası (büyük/küçük harf duyarsız).
 * M492: eksikti → «admin» sunucuda reddediliyor ama ekranda yalnız «Kaydedilemedi»
 * görünüyordu (cihazda bulundu). Eşitlik `tests/arayuz/ad-onayi.test.mjs`'de zorunlu.
 */
export const AYRILMIS_ADLAR = new Set([
  'me', 'user', 'users', 'profile', 'profil', 'network', 'settings', 'ayarlar', 'account', 'hesap', 'feed', 'akis',
  'explore', 'kesfet', 'shows', 'diziler', 'movies', 'filmler', 'library', 'notifications', 'bildirimler', 'search',
  'login', 'logout', 'signup', 'register', 'api', 'auth', 'download', 'edit', 'new', 'list', 'lists', 'show', 'movie',
  'episode', 'activity', 'admin', 'administrator', 'root', 'system', 'sistem', 'moderator', 'mod', 'support',
  'destek', 'help', 'yardim', 'official', 'resmi', 'staff', 'team', 'kaymak', 'kaymaktv', 'trakt', 'google',
  'security', 'guvenlik', 'null', 'undefined', 'nan', 'anonymous', 'anonim', 'guest', 'misafir',
]);

export function kullaniciAdiSorunu(ham: string): KullaniciAdiSorunu | null {
  const deger = ham.trim();
  if (deger.length < KULLANICI_ADI_EN_AZ) return 'kisa';
  if (deger.length > KULLANICI_ADI_EN_COK) return 'uzun';
  if (!/^[A-Za-z0-9_]+$/.test(deger) || !/[A-Za-z0-9]/.test(deger)) return 'karakter';
  if (AYRILMIS_ADLAR.has(deger.toLowerCase())) return 'ayrilmis';
  return null;
}

/**
 * Sunucu normalizasyonunun GÖSTERGE kopyası: boş satırlar atılır, iç boşluk
 * tekilleşir, uzunluk KOD NOKTASI sayılır (emoji 1). ⚠️ Görünmez karakter
 * temizliği yalnızca sunucuda — sayaç en kötü ihtimalle birkaç fazla gösterir.
 */
export function bioOnizle(ham: string): { deger: string; uzunluk: number; satir: number } {
  const satirlar = ham
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((s) => s.replace(/[ \t]+/g, ' ').trim())
    .filter((s) => s.length > 0);
  const deger = satirlar.join('\n');
  return { deger, uzunluk: Array.from(deger).length, satir: satirlar.length };
}

/**
 * `usernameUpdatedAt` verilince cooldown hâlâ aktifse bitiş `Date`'ini,
 * değilse `null` döner. Worker'daki `usernameCooldownRetryAt`'in İSTEMCİ
 * tarafındaki eşleniği — yalnızca EKRANDA butonu önceden pasif göstermek
 * için (kaba kuvvet gösterge), gerçek kural sunucuda: bu fonksiyon yanılsa
 * bile `updateProfile` sunucu tarafında yine 403/`cooldown` ile reddeder.
 */
export function estimateCooldownRetryAt(usernameUpdatedAt: string | null): Date | null {
  if (!usernameUpdatedAt) return null;
  const retryAt = new Date(new Date(usernameUpdatedAt).getTime() + USERNAME_COOLDOWN_MS);
  return retryAt > new Date() ? retryAt : null;
}

// M461 · Eşzamanlı çağrılar (useMyProfile + useMyTraktProfile + useProfilePrivacy
// aynı anda) tek isteği paylaşır. Anahtar token: farklı hesaplar asla karışmaz.
export const getMyProfile = tekUcus((token: string) => oturumKusagi() + ':' + token, getMyProfileTekil);

async function getMyProfileTekil(traktAccessToken: string): Promise<MyProfile> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/account/profile/get`,
    { traktAccessToken },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) {
    throw new Error(response.data?.message || 'Profil okunamadı.');
  }
  return {
    userId: response.data.userId,
    username: response.data.username,
    avatarUrl: response.data.avatarUrl ?? null,
    usernameUpdatedAt: response.data.usernameUpdatedAt ?? null,
    bio: response.data.bio ?? null,
    displayName: response.data.displayName ?? null,
    adOnaylandi: response.data.adOnaylandi !== false,
    isPrivate: !!response.data.isPrivate,
    kaymakNo: typeof response.data.kaymakNo === 'number' ? response.data.kaymakNo : null,
    googleBagli: response.data.googleBagli === true,
    traktBagli: response.data.traktBagli === true,
    listeDaveti: listeDavetiniCoz(response.data),
  };
}

/**
 * §C29 · G2 — hesabı gizli/açık yapar (`POST /account/privacy`). Açığa
 * geçişte bekleyen takip istekleri sunucuda TEK işlemde onaylanır (kullanıcı
 * kararı A); dönen sayı ekranda bildirmek için.
 */
export async function setAccountPrivacy(
  traktAccessToken: string,
  isPrivate: boolean
): Promise<{ isPrivate: boolean; onaylananIstek: number; belirsiz?: false } | { belirsiz: true; onaylananIstek: 0 }> {
  const sureMs = 30_000;
  const belirsiz = { belirsiz: true, onaylananIstek: 0 } as const;
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  let response;
  try {
    response = await sureyleSinirla(axios.post(
      `${KAYMAK_WORKER_URL}/account/privacy`,
      { traktAccessToken, isPrivate },
      { headers: { 'Content-Type': 'application/json' }, timeout: sureMs }
    ), sureMs);
  } catch (error: any) {
    // Yanıt yoksa istek sunucuda tamamlanmış olabilir: ne başarı ne ret denir.
    if (!error?.response) return belirsiz;
    response = error.response;
  }
  const { status, data } = response;
  if ((status >= 400 && status < 500 && status !== 408) || (status === 200 && data?.success === false)) {
    throw new Error(response.data?.message || 'Gizlilik ayarı kaydedilemedi.');
  }
  if (status !== 200 || data?.success !== true || typeof data.isPrivate !== 'boolean') return belirsiz;
  return { isPrivate: data.isPrivate, onaylananIstek: Number(data.onaylananIstek) || 0 };
}

export class ProfileUpdateError extends Error {
  /** `taken` · `cooldown` · `kullanici_adi_{kisa|uzun|karakter|ayrilmis}` … — metne `kullaniciAdiHataMetni` çevirir. */
  code?: string;
  retryAt?: string;
  /** M613 · `403 hesap_askida` ise askı bilgisi (arayüz `hataAskiMetni` ile açıklar). */
  aski?: AskiBilgisi | null;
  constructor(message: string, code?: string, retryAt?: string, aski?: AskiBilgisi | null) {
    super(message);
    this.code = code;
    this.retryAt = retryAt;
    this.aski = aski ?? null;
  }
}

/**
 * 1.0.1 Dal 1 (K4) — isim ekranındaki `@kullanıcı_adı` önerisi: görünen addan türetilmiş,
 * şu an BOŞTA olan ad (`POST /account/kullanici-adi-onerisi`). Kural ve benzersizlik
 * Worker'da; istemcide kopya yok. `signal` ile eski istek iptal edilir (bayat yanıt yazılmaz).
 */
export async function kullaniciAdiOnerisiAl(traktAccessToken: string, displayName: string, signal?: AbortSignal): Promise<string> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/account/kullanici-adi-onerisi`,
    { traktAccessToken, displayName },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000, signal }
  );
  const ad = response.data?.username;
  if (!response.data?.success || typeof ad !== 'string') throw new Error('Kullanıcı adı önerisi alınamadı.');
  return ad;
}

export async function updateProfile(traktAccessToken: string, patch: UpdateProfilePatch): Promise<void> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  // Adım 4b (M609): başkalarının göreceği profil METNİ (ad, görünen ad, açıklama) kural onayı ister.
  if (profilYamasiOnayIsterMi(patch)) await kuralOnayiZorunlu();
  let response;
  try {
    response = await axios.post(
      `${KAYMAK_WORKER_URL}/account/profile`,
      { traktAccessToken, ...patch },
      { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
    );
  } catch (error: any) {
    // Worker hata durumlarında da JSON gövde döner (`{success:false, code, message}`)
    // — axios 4xx/5xx'i exception'a çeviriyor ama gövde `error.response.data`'da duruyor.
    // (bkz. services/api/googleAuth.ts'teki aynı desen.)
    if (error?.response?.data) {
      response = error.response;
    } else {
      throw error;
    }
  }
  if (!response.data?.success) {
    throw new ProfileUpdateError(
      response.data?.message || 'İşlem başarısız.',
      response.data?.code,
      response.data?.retryAt,
      askiYanitiCoz(response.status, response.data)
    );
  }
}
