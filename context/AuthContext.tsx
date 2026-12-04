import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from '../utils/secureStorage';
import { eskiCihazGecisi, onSessionExpired, onTokenRefreshed } from '../services/api/traktClient';
import {
  bekleyenPushBirakmalariniGonder, pushAgiDegisti, unregisterPushToken,
} from '../features/notifications/services/pushTokens';
import { bildirimCikisiniBaslat } from './bildirimCikisi';
import { aktarimiDurdur } from '../services/import/aktarimBaglanti';
import { setMySupabaseUserId } from '../features/feed/services/userBlocks';
import { recordPerfMark } from '../utils/perfLog';
import { getMyProfile } from '../features/feed/services/profile';
import { supabaseKimlikKaynaginiAyarla } from '../features/feed/services/supabaseKimlik';
import { onHesapGecersiz } from '../services/auth/oturumDenetimi';
import { oturumDiskIsi, oturumKusagi, oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { diskOturumunuOku, kimlikAnahtarlariniSil, misafirAnahtarlariniYaz, oturumAnahtarlariniKapat, oturumGecisiniBaslat, uyeAnahtarlariniYaz } from '../services/auth/oturumAnahtarlari';
import { onKimlikDegisti } from '../services/auth/benKimligi';
import { workerYanitKoruyucusunuKur } from '../services/api/workerYanitKoruyucu';

// M525 (b): Worker `invalid_token` (silinmiş hesabın oturum belgesi) → tam çıkış.
workerYanitKoruyucusunuKur();
import { cihazAnahtarlariniSil, gorselOnbelleginiSil, googleOturumunuKapat } from '../services/auth/cikisTemizligi';
import { kuralOnayiniUnut } from '../services/kuralOnayiKapisi';

type AuthContextType = {
  accessToken: string | null;
  isGuest: boolean;
  isLoading: boolean;
  // create_new: Google-only (Trakt'sız) bir oturum mu, yoksa gerçek bir
  // Trakt bağlantısı mı — `null` yalnızca henüz hiç oturum açılmadığında.
  authProvider: 'trakt' | 'google' | null;
  // Yalnızca `authProvider==='google'` kullanıcılar için anlamlı — Trakt
  // kullanıcılarının adı Trakt'tan senkronlanıyor (bkz. profil onboarding
  // turunun tasarım notu: bu ikisi KASITLI OLARAK ayrı, Trakt taraf hiç
  // dokunulmuyor). `users` tablosuna anon key ile "kendi satırımı" sorgulamanın
  // yolu yok (google_sub anon'a kapalı, 026) — bu yüzden değer sunucudan
  // (create_new/updateProfile yanıtı) alınıp burada yerelde tutuluyor.
  myUsername: string | null;
  myAvatarUrl: string | null;
  saveTokens: (access: string, kaymakOturum: string, userId?: string) => Promise<void>;
  saveGoogleSession: (sessionToken: string, profile?: { username?: string; avatarUrl?: string | null }) => Promise<void>;
  updateMyProfile: (patch: { username?: string; avatarUrl?: string | null }) => Promise<void>;
  loginAsGuest: () => Promise<void>;
  removeKeys: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
  accessToken: null,
  isGuest: false,
  isLoading: true,
  authProvider: null,
  myUsername: null,
  myAvatarUrl: null,
  saveTokens: async () => {},
  saveGoogleSession: async () => {},
  updateMyProfile: async () => {},
  loginAsGuest: async () => {},
  removeKeys: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [authProvider, setAuthProvider] = useState<'trakt' | 'google' | null>(null);
  const [myUsername, setMyUsername] = useState<string | null>(null);
  const [myAvatarUrl, setMyAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    loadKeys();
    void bekleyenPushBirakmalariniGonder();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void bekleyenPushBirakmalariniGonder();
    });
    const unsubscribe = NetInfo.addEventListener((state) => {
      pushAgiDegisti(state.isConnected === true && state.isInternetReachable !== false);
    });
    return () => {
      subscription.remove();
      unsubscribe();
    };
  }, []);

  useEffect(() => onSessionExpired(() => { void removeKeysRef.current("sureDoldu"); }), []);

  // M525 (b): hesabın oturum belgesi Worker'da geçersiz (hesap silindi — ör. başka cihazda
  // «Hesap Seç») → hayalet oturumda kalma; D8 tam çıkış. `removeKeys` aşağıda tanımlı → ref.
  const removeKeysRef = useRef<(neden?: "cikis" | "sureDoldu") => Promise<void>>(async () => {});
  useEffect(() => onHesapGecersiz(() => {
    console.warn('[Auth] Hesap artık yok (invalid_token) — çıkış yapılıyor.');
    void removeKeysRef.current();
  }), []);

  useEffect(() => onKimlikDegisti(() => {
    setMyUsername(null);
    setMyAvatarUrl(null);
    const pushKaydiniDevamEttir = bildirimCikisiniBaslat();
    void unregisterPushToken().finally(pushKaydiniDevamEttir);
  }), []);

  // Simetrik abonelik: token arka planda SESSİZCE yenilendiğinde de bu
  // state'in haberi olsun — aksi halde `useAuth().accessToken`'ı okuyup
  // Worker'a doğrudan gönderen kod yolları (feed sync, feed privacy) eski/
  // artık geçersiz token'ı göndermeye devam ediyordu (canlı testte bulundu).
  useEffect(() => {
    return onTokenRefreshed((newToken) => {
      if (!accessToken || isGuest) return;
      supabaseKimlikKaynaginiAyarla(newToken);
      setAccessToken(newToken);
    });
  }, [accessToken, isGuest]);

  const loadKeys = async () => {
    const startedAt = Date.now();
    const guncel = oturumKorumasiniAl();
    try {
      const oturum = await diskOturumunuOku();
      if (!oturum || !guncel()) return;
      setIsGuest(oturum.misafir);
      if (oturum.misafir) {
        await oturumDiskIsi(async () => { if (guncel()) await kimlikAnahtarlariniSil(); });
        return;
      }
      const { token, provider, username, avatarUrl } = oturum;
      if (!token) return;
      setAccessToken(token);
      setAuthProvider(provider);
      setMyUsername(username);
      setMyAvatarUrl(avatarUrl);
      if (provider === 'google' && (!username || !avatarUrl)) yerelProfiliTamamla(token);
      if (provider === 'trakt') void eskiCihazGecisi();
    } catch (error) {
      console.error('Error loading keys:', error);
    } finally {
      setIsLoading(false);
      recordPerfMark('Oturum Başlatma', 'startup', Date.now() - startedAt);
    }
  };

  const yeniOturum = () => {
    const guncel = oturumGecisiniBaslat();
    setAccessToken(null);
    setAuthProvider(null);
    setIsGuest(false);
    setMyUsername(null);
    setMyAvatarUrl(null);
    return guncel;
  };

  const uyeyiEtkinlestir = (token: string, provider: 'trakt' | 'google') => {
    supabaseKimlikKaynaginiAyarla(token);
    setAuthProvider(provider);
    setAccessToken(token);
  };

  const saveTokens = async (access: string, kaymakOturum: string, userId?: string) => {
    const guncel = yeniOturum();
    await oturumDiskIsi(async () => {
      if (!guncel()) return;
      await uyeAnahtarlariniYaz(access, kaymakOturum);
      if (!guncel()) return;
      if (userId) void setMySupabaseUserId(userId);
      uyeyiEtkinlestir(access, 'trakt');
    });
  };

  /**
   * create_new: Google-only (Trakt hesabı hiç olmayan) bir kayıt/giriş
   * sonrası çağrılır — Worker'ın `mintSessionToken`'ının ürettiği
   * `kaymak_session_v1.` önekli değeri `traktAccessToken` YUVASINA saklar
   * (Worker'ın kendi tasarım niyeti: bu alan TEK bir opak string, gerçek
   * Trakt token'ı ya da Kaymak oturum token'ı — bkz. Worker
   * `resolveCallerWithReason` başlığı). `traktRefreshToken` BİLİNÇLİ OLARAK
   * hiç yazılmaz; `services/api/traktClient.ts`'in Y23 düzeltmesi
   * `traktAuthProvider==='google'` gördüğünde bunu BEKLENEN sayıp tüm
   * oturumu kapatmadan yalnızca ilgili Trakt isteğini başarısız sayar.
   */
  const saveGoogleSession = async (sessionToken: string, profile?: { username?: string; avatarUrl?: string | null }) => {
    const guncel = yeniOturum();
    await oturumDiskIsi(async () => {
      if (!guncel()) return;
      await uyeAnahtarlariniYaz(sessionToken, null);
      if (guncel()) uyeyiEtkinlestir(sessionToken, 'google');
    });
    if (!guncel()) return;
    if (profile) await updateMyProfile(profile);
    if (guncel() && !profile?.username) yerelProfiliTamamla(sessionToken);
  };

  /**
   * `EditProfileModal`'ın (onboarding VEYA Ayarlar) `updateProfile` Worker
   * çağrısı başarılı olduktan SONRA çağrılır — yerel kopyayı sunucudaki
   * gerçek değerle senkron tutar. Yalnızca dolu gelen alanlar güncellenir.
   */
  const yerelProfiliTamamla = (token: string) => {
    const epoch = oturumKusagi();
    getMyProfile(token)
      .then((p) => {
        if (epoch === oturumKusagi()) return updateMyProfile({ username: p.username || undefined, avatarUrl: p.avatarUrl });
      })
      .catch((error) => console.warn('[Auth] Profil yerel kopyası tamamlanamadı:', error));
  };

  const updateMyProfile = async (patch: { username?: string; avatarUrl?: string | null }) => {
    const epoch = oturumKusagi();
    return oturumDiskIsi(async () => {
      if (epoch !== oturumKusagi()) return;
      if (patch.username !== undefined) {
        await SecureStore.setItemAsync('kaymakMyUsername', patch.username);
        if (epoch !== oturumKusagi()) return;
        setMyUsername(patch.username);
      }
      if (patch.avatarUrl !== undefined) {
        if (patch.avatarUrl) {
          await SecureStore.setItemAsync('kaymakMyAvatarUrl', patch.avatarUrl);
        } else {
          await SecureStore.deleteItemAsync('kaymakMyAvatarUrl');
        }
        if (epoch === oturumKusagi()) setMyAvatarUrl(patch.avatarUrl);
      }
    });
  };

  const loginAsGuest = async () => {
    const guncel = yeniOturum();
    await oturumDiskIsi(async () => {
      if (!guncel()) return;
      await misafirAnahtarlariniYaz();
      if (guncel()) setIsGuest(true);
    });
  };

  const removeKeys = async (neden: "cikis" | "sureDoldu" = "cikis") => {
    yeniOturum();
    aktarimiDurdur();
    kuralOnayiniUnut();
    const pushKaydiniDevamEttir = bildirimCikisiniBaslat();
    // Sıradaki giriş diske yazmadan önce çıkış temizliği tamamlanır.
    const pushBirakma = unregisterPushToken();
    const temizlik = oturumDiskIsi(async () => {
      await pushBirakma;
      await oturumAnahtarlariniKapat();
      if (neden === "cikis") {
        await cihazAnahtarlariniSil();
        await googleOturumunuKapat();
        await gorselOnbelleginiSil();
      }
    });
    try {
      await temizlik;
    } catch (error) {
      console.error('Error removing keys:', error);
    } finally {
      pushKaydiniDevamEttir();
    }
  };

  removeKeysRef.current = removeKeys;

  return (
    <AuthContext.Provider
      value={{
        accessToken,
        isGuest,
        isLoading,
        authProvider,
        myUsername,
        myAvatarUrl,
        saveTokens,
        saveGoogleSession,
        updateMyProfile,
        loginAsGuest,
        removeKeys: () => removeKeys(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
