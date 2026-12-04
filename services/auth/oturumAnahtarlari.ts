import * as SecureStore from '../../utils/secureStorage';
import { supabaseKimlikKaynaginiAyarla } from '../../features/feed/services/supabaseKimlik';
import { oturumDiskIsi, oturumKorumasiniAl, oturumKusaginiIlerlet } from './sessionEpoch';

export async function diskOturumunuOku() {
  const guncel = oturumKorumasiniAl();
  const [token, guestStatus, providerRaw, username, avatarUrl] = await oturumDiskIsi(() => Promise.all([
    SecureStore.getItemAsync('traktAccessToken'),
    SecureStore.getItemAsync('traktGuestMode'),
    SecureStore.getItemAsync('traktAuthProvider'),
    SecureStore.getItemAsync('kaymakMyUsername'),
    SecureStore.getItemAsync('kaymakMyAvatarUrl'),
  ]));
  if (!guncel()) return null;
  const misafir = guestStatus === 'true';
  supabaseKimlikKaynaginiAyarla(misafir ? null : token);
  if (misafir) return { misafir, token: null, provider: null, username: null, avatarUrl: null };
  const provider = providerRaw === 'google' ? 'google' : 'trakt';
  return { misafir, token, provider, username, avatarUrl } as const;
}

export async function kimlikAnahtarlariniSil() {
  await SecureStore.deleteItemAsync('traktAccessToken');
  await SecureStore.deleteItemAsync('traktRefreshToken');
  await SecureStore.deleteItemAsync('kaymakOturum');
  await SecureStore.deleteItemAsync('traktAuthProvider');
  await SecureStore.deleteItemAsync('kaymakMyUsername');
  await SecureStore.deleteItemAsync('kaymakMyAvatarUrl');
  await SecureStore.deleteItemAsync('traktCihazOturumu');
}

export async function uyeAnahtarlariniYaz(token: string, kaymakOturum: string | null) {
  await SecureStore.deleteItemAsync('traktAccessToken');
  await SecureStore.deleteItemAsync('traktGuestMode');
  await SecureStore.deleteItemAsync('traktRefreshToken');
  await SecureStore.deleteItemAsync('kaymakMyUsername');
  await SecureStore.deleteItemAsync('kaymakMyAvatarUrl');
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
