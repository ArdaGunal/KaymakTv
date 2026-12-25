import axios from 'axios';
import * as SecureStore from '../../utils/secureStorage';
import { isKaymakSessionToken } from './traktClient';
import {
  BELGE_DEGISIMI_IZI, belgeDegisiyor, diskOturumunuDenetle, hesapGecersizBildir, oturumSuresiDolduBildir,
} from '../auth/oturumDenetimi';
import { belgeKilidiniBekle } from '../auth/oturumBelgesi';

/**
 * M525 (b) — Worker `invalid_token` → otomatik çıkış (yalnız KaymakTV oturum belgesi).
 *
 * Hesap silindiğinde (ör. başka cihazda «Hesap Seç», ya da hesap silme) Worker o hesabın
 * oturum belgesine her istekte `401 invalid_token` döner (satır yok). Uygulamanın otomatik
 * çıkışı yalnız Trakt API 401'ine bağlıydı → cihaz «girişli» görünüp hata üretmeye (ve
 * Discord'a telemetri göndermeye) devam ediyordu.
 *
 * Trakt token'ı burada TETİKLEMEZ: Trakt'ın kendi yenileme/çıkış yolu var (`traktClient`), ve
 * Worker'ın Trakt kaynaklı geçici hataları oturumu düşürmemeli.
 *
 * v1.0.4 · Ç7 (K-78): `neden: "sure_doldu"` (ya da bu cihazın belge değişimi izi varken gelen 401)
 * → işaretleri koruyan çıkış; `neden` yoksa bugünkü tam temizlik (K-36). Önce başka sekmenin ya da
 * bu sürecin belge işi beklenir, disk yeniden okunur: belge değiştiyse çıkış yok.
 * Eski web sekmesi (B1): isteğin taşıdığı belge diskteki değilse sekme diskteki belgeye geçer.
 */
const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';
let kuruldu = false;
const KILIT_ICI_UCLAR = ['/account/oturum-yenile', '/account/diger-cihazlardan-cik'];

/** SAF — isteğin gövdesinde giden kimlik; okunamazsa `null`. */
export function gonderilenKimlik(veri: unknown): string | null {
  try {
    const govde = typeof veri === 'string' ? JSON.parse(veri) : veri;
    const kimlik = (govde as { traktAccessToken?: unknown } | null)?.traktAccessToken;
    return typeof kimlik === 'string' ? kimlik : null;
  } catch {
    return null;
  }
}

function gonderilenBearer(headers: { Authorization?: unknown; authorization?: unknown } | undefined): string | null {
  const value = headers?.Authorization ?? headers?.authorization;
  return typeof value === 'string' ? /^Bearer ([^\s,]+)$/i.exec(value)?.[1] ?? null : null;
}

/**
 * SAF — bu yanıt «hesabın oturum belgesi artık geçersiz» mi?
 * `gonderilen`: isteğin taşıdığı belge. Diskteki belgeden farklıysa reddedilen ESKİ belgedir (Faz 6: bu
 * cihazın belgesi yenilendi): güncel oturum sağlam, çıkış yapılmaz.
 */
export function hesapGecersizYanitiMi(url: string | undefined, status: number | undefined, kod: unknown, oturum: string | null, gonderilen: string | null = null): boolean {
  // `/auth/trakt/*`: gövdedeki YENİ Trakt erişimi reddedildi; cihazdaki oturum belgesiyle ilgisi yok.
  return !!KAYMAK_WORKER_URL && !!url && url.startsWith(KAYMAK_WORKER_URL) && !url.includes('/auth/trakt/')
    && status === 401 && kod === 'invalid_token' && isKaymakSessionToken(oturum)
    && (gonderilen === null || gonderilen === oturum);
}

async function yetkisizYaniti(hata: any): Promise<void> {
  const url: string | undefined = hata?.config?.url;
  if (!KAYMAK_WORKER_URL || !url?.startsWith(KAYMAK_WORKER_URL) || url.includes('/auth/trakt/')) return;
  const r = hata.response;
  const sent = gonderilenBearer(hata?.config?.headers) ?? gonderilenKimlik(hata?.config?.data);
  // Kilit içindeki işin (yenileme, «diğer cihazlardan çık») KENDİ 401'i kilidi beklemez (kilitlenirdi);
  // aynı süreçteki başka isteklerin 401'i bekler: yenileme bitince disk yeniden okunur.
  if (!KILIT_ICI_UCLAR.some((uc) => url.includes(uc))) await belgeKilidiniBekle();
  // Bu sekme «diğer cihazlardan çık» sürüyor: yoldaki istekler eski belgeyle 401 alır, karar o işin.
  if (belgeDegisiyor()) return;
  const oturum = await SecureStore.getItemAsync('traktAccessToken');
  if (sent && sent !== oturum) {
    diskOturumunuDenetle();
    return;
  }
  if (!hesapGecersizYanitiMi(url, r.status, r.data?.code, oturum, sent)) return;
  const sureDoldu = r.data?.neden === 'sure_doldu' || (await SecureStore.getItemAsync(BELGE_DEGISIMI_IZI)) !== null;
  if (sureDoldu) oturumSuresiDolduBildir();
  else hesapGecersizBildir();
}

export function workerYanitKoruyucusunuKur(): void {
  if (kuruldu) return;
  kuruldu = true;
  axios.interceptors.response.use(undefined, async (hata) => {
    try {
      if (hata?.response?.status === 401) await yetkisizYaniti(hata);
    } catch {
      // Koruyucu asla isteğin kendi hatasını değiştirmez.
    }
    return Promise.reject(hata);
  });
}
