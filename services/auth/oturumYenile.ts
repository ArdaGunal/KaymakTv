import axios from 'axios';
import * as SecureStore from '../../utils/secureStorage';
import { isKaymakSessionToken, oturumBelgesiYenilendi } from '../api/traktClient';
import { tekUcus } from '../../utils/tekUcus';
import { belgeKilidi, kaymakBelgeYuku } from './oturumBelgesi';
import { oturumDiskIsi, oturumKorumasiniAl } from './sessionEpoch';

/**
 * v1.0.4 · Ç7 (K-78) · Google oturum belgesinin sessiz yenilenmesi.
 *
 * Kapsam: yalnız erişim yuvasında Kaymak belgesi olan oturum (`traktAuthProvider = google`). Trakt'lı
 * hesapta `kaymakOturum` her Trakt yenilemesinde tazeleniyor; iki yazıcı yarışmasın diye dışarıda.
 * Ne zaman: açılışta ve ön plana dönüşte, belge 7 günden eskiyse. Açılışı bekletmez; arka plan görevi yok.
 * Yazma: `oturumDiskIsi` içinde, yalnız kuşak aynı VE diskteki belge hâlâ gönderilen belgeyse; tek
 * anahtar yazılır, sonra `onTokenRefreshed` olayı. `saveGoogleSession` KULLANILMAZ (kuşağı ilerletir).
 * Çevrimdışı / 429 / 5xx / 404: eski belgeyle devam; en erken 1 saat sonra (son 3 günde her ön plana
 * dönüşte) ya da sonraki açılışta. 401 burada işlenmez: `workerYanitKoruyucu` süre dolumunu ayırır.
 */
const WORKER = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';
const GUN_MS = 24 * 60 * 60 * 1000;
export const YENILEME_YASI_MS = 7 * GUN_MS;
export const ERTELEME_MS = 60 * 60 * 1000;
export const SON_GUNLER_MS = 3 * GUN_MS;

export type YenilemeSonucu = 'kapsam_disi' | 'genc' | 'ertelendi' | 'yenilendi' | 'diskten' | 'gerek_yok' | 'atildi';

let sonrakiDeneme = 0;
/** Sunucu «bu belge yenilenmez» dedi (yıllık tavan): aynı belge bir daha sorulmaz. */
let yenilenmezBelge: string | null = null;

/** Yalnız testler: süreç yeniden açılmış gibi. */
export function yenilemeDurumunuSifirla(): void {
  sonrakiDeneme = 0;
  yenilenmezBelge = null;
}

const diskBelgesi = () => oturumDiskIsi(() => SecureStore.getItemAsync('traktAccessToken'));

async function yenile(belge: string, guncel: ReturnType<typeof oturumKorumasiniAl>): Promise<YenilemeSonucu> {
  return belgeKilidi(async () => {
    // Kilit alınınca disk yeniden okunur: öbür sekme (ya da tetik) belgeyi zaten yenilediyse istek yok.
    const disk = await diskBelgesi();
    if (!guncel()) return 'atildi';
    if (disk !== belge) {
      const eski = kaymakBelgeYuku(belge);
      const yeni = kaymakBelgeYuku(disk);
      if (!eski || !yeni || eski.sub !== yeni.sub || yeni.iat <= eski.iat) return 'atildi';
      oturumBelgesiYenilendi(disk as string);
      return 'diskten';
    }
    let veri: { success?: boolean; yenilendi?: boolean; kaymakOturum?: unknown };
    try {
      ({ data: veri } = await axios.post(`${WORKER}/account/oturum-yenile`, { traktAccessToken: belge }, { timeout: 15000 }));
    } catch (hata) {
      if ((hata as { response?: { status?: number } })?.response?.status !== 401) sonrakiDeneme = Date.now() + ERTELEME_MS;
      return 'ertelendi';
    }
    if (veri?.success !== true) {
      sonrakiDeneme = Date.now() + ERTELEME_MS;
      return 'ertelendi';
    }
    const yeni = veri.yenilendi === true && isKaymakSessionToken(veri.kaymakOturum as string) ? veri.kaymakOturum as string : null;
    if (!yeni) {
      yenilenmezBelge = belge;
      return 'gerek_yok';
    }
    const yazildi = await oturumDiskIsi(async () => {
      if (!guncel() || (await SecureStore.getItemAsync('traktAccessToken')) !== belge || !guncel()) return false;
      await SecureStore.setItemAsync('traktAccessToken', yeni);
      return true;
    });
    if (!yazildi || !guncel()) return 'atildi';
    oturumBelgesiYenilendi(yeni);
    return 'yenilendi';
  });
}

const tekYenileme = tekUcus((belge: string) => belge, (belge: string) => yenile(belge, oturumKorumasiniAl()));

/** Eski web sekmesi (B1): belge reddedildi ve diskteki de aynı → yaş ve erteleme sorulmadan bir kez. */
export const belgeyiZorlaYenile = (belge: string): Promise<YenilemeSonucu> => tekYenileme(belge);

/** Açılışta ve ön plana dönüşte çağrılır; beklemesi gerekmez. */
export async function oturumuGerekirseYenile(simdi = Date.now()): Promise<YenilemeSonucu> {
  if (!WORKER) return 'kapsam_disi';
  const guncel = oturumKorumasiniAl();
  const [belge, saglayici, misafir] = await oturumDiskIsi(() => Promise.all([
    SecureStore.getItemAsync('traktAccessToken'),
    SecureStore.getItemAsync('traktAuthProvider'),
    SecureStore.getItemAsync('traktGuestMode'),
  ]));
  if (!guncel() || misafir === 'true' || saglayici !== 'google' || !belge) return 'kapsam_disi';
  const yuk = kaymakBelgeYuku(belge);
  if (!yuk) return 'kapsam_disi';
  if (simdi - yuk.iat * 1000 < YENILEME_YASI_MS) return 'genc';
  if (belge === yenilenmezBelge) return 'gerek_yok';
  const sonGunler = yuk.exp * 1000 - simdi <= SON_GUNLER_MS;
  if (simdi < sonrakiDeneme && !sonGunler) return 'ertelendi';
  return tekYenileme(belge);
}
