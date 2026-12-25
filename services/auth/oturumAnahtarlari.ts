import * as SecureStore from '../../utils/secureStorage';
import { supabaseKimlikKaynaginiAyarla } from '../../features/feed/services/supabaseKimlik';
import { oturumDiskIsi, oturumKorumasiniAl, oturumKusaginiIlerlet } from './sessionEpoch';
import { oturumSahibi } from './oturumBelgesi';

export async function diskOturumunuOku() {
  const guncel = oturumKorumasiniAl();
  const [token, guestStatus, providerRaw, username, avatarUrl, kaymakOturum] = await oturumDiskIsi(() => Promise.all([
    SecureStore.getItemAsync('traktAccessToken'),
    SecureStore.getItemAsync('traktGuestMode'),
    SecureStore.getItemAsync('traktAuthProvider'),
    SecureStore.getItemAsync('kaymakMyUsername'),
    SecureStore.getItemAsync('kaymakMyAvatarUrl'),
    SecureStore.getItemAsync('kaymakOturum'),
  ]));
  if (!guncel()) return null;
  const misafir = guestStatus === 'true';
  supabaseKimlikKaynaginiAyarla(misafir ? null : token);
  if (misafir) return { misafir, token: null, provider: null, username: null, avatarUrl: null, sahip: null };
  const provider = providerRaw === 'google' ? 'google' : 'trakt';
  return { misafir, token, provider, username, avatarUrl, sahip: oturumSahibi(token, kaymakOturum) } as const;
}

export async function kimlikAnahtarlariniSil() {
  await SecureStore.deleteItemAsync('traktAccessToken');
  await SecureStore.deleteItemAsync('traktRefreshToken');
  await SecureStore.deleteItemAsync('kaymakOturum');
  await SecureStore.deleteItemAsync('traktAuthProvider');
  await SecureStore.deleteItemAsync('kaymakMyUsername');
  await SecureStore.deleteItemAsync('kaymakMyAvatarUrl');
  await SecureStore.deleteItemAsync('traktCihazOturumu');
  await SecureStore.deleteItemAsync('kaymakBelgeDegisimi');
}

export async function uyeAnahtarlariniYaz(token: string, kaymakOturum: string | null) {
  await SecureStore.deleteItemAsync('traktAccessToken');
  await SecureStore.deleteItemAsync('traktGuestMode');
  await SecureStore.deleteItemAsync('traktRefreshToken');
  await SecureStore.deleteItemAsync('kaymakMyUsername');
  await SecureStore.deleteItemAsync('kaymakMyAvatarUrl');
  // Yeni belge yazılıyor: «diğer cihazlardan çık» izi artık geçersiz (Ç7 Kenar 1).
  await SecureStore.deleteItemAsync('kaymakBelgeDegisimi');
  if (kaymakOturum !== null) await SecureStore.setItemAsync('kaymakOturum', kaymakOturum);
  else await SecureStore.deleteItemAsync('kaymakOturum');
  await SecureStore.setItemAsync('traktAuthProvider', kaymakOturum === null ? 'google' : 'trakt');
  await SecureStore.setItemAsync('traktAccessToken', token);
}

export function oturumGecisiniBaslat() {
  supabaseKimlikKaynaginiAyarla(null);
  oturumKusaginiIlerlet();
  return oturumKorumasiniAl();
}

export async function oturumAnahtarlariniKapat() {
  await kimlikAnahtarlariniSil();
  await SecureStore.deleteItemAsync('traktGuestMode');
}

export async function misafirAnahtarlariniYaz() {
  await SecureStore.setItemAsync('traktGuestMode', 'true');
  await kimlikAnahtarlariniSil();
}
