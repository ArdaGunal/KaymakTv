import * as SecureStore from '../../utils/secureStorage';
import { kaymakBelgeYuku } from '../auth/oturumBelgesi';
import { oturumDiskIsi } from '../auth/sessionEpoch';

/**
 * v1.0.4 · P2 (Q2) · Kuyruklar KaymakTV'ye Kaymak oturum belgesiyle yazar. Worker'da Trakt erişimi
 * `/users/settings` ile doğrulandığı için Trakt kapalıyken ya da hesap kilitliyken işaret de yazılamıyordu.
 * Geri almak için `false`: istek yine oturumun erişimiyle gider.
 *
 * Belge sahibinin değilse kullanılmaz. Belge REDDEDİLİRSE (401) erişime geri düşülmez; «diğer cihazlardan
 * çık» ile iptal edilen oturum yazamamalı.
 */
export const KAYMAK_BELGESIYLE_YAZ = true;

/** Trakt'lı oturumda Worker'a gidecek kimlik (Google-only oturumda erişim zaten belgedir, çağrılmaz). */
export async function kuyrukKimligi(erisim: string, sahip: string): Promise<string> {
  if (!KAYMAK_BELGESIYLE_YAZ) return erisim;
  const belge = await oturumDiskIsi(() => SecureStore.getItemAsync('kaymakOturum'));
  return belge && kaymakBelgeYuku(belge)?.sub === sahip.toLowerCase() ? belge : erisim;
}
