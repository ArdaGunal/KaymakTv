import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from '../utils/secureStorage';
import { eskiCihazGecisi, onSessionExpired, onTokenRefreshed, oturumBelgesiYenilendi } from '../services/api/traktClient';
import {
  bekleyenPushBirakmalariniGonder, pushAgiDegisti, unregisterPushToken,
} from '../features/notifications/services/pushTokens';
import { bildirimCikisiniBaslat } from './bildirimCikisi';
import { aktarimiDurdur } from '../services/import/aktarimBaglanti';
import { setMySupabaseUserId } from '../features/feed/services/userBlocks';
import { recordPerfMark } from '../utils/perfLog';
import { getMyProfile } from '../features/feed/services/profile';
import { supabaseKimlikKaynaginiAyarla } from '../features/feed/services/supabaseKimlik';
import { diskOturumunuDenetle, onDiskOturumuDenetle, onHesapGecersiz, onOturumSuresiDoldu } from '../services/auth/oturumDenetimi';
import { oturumuGerekirseYenile } from '../services/auth/oturumYenile';
import { sureDolduMesajiniGoster } from '../services/auth/sureDolduMesaji';
import { sekmeDinleyicisiniKur, uyumKarari } from '../services/auth/sekmeOturumu';
import { eskiSekmeKurtariciniKur, eskiSekmeOneGeldi } from '../services/auth/eskiSekme';
import { oturumDiskIsi, oturumKusagi, oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { diskOturumunuOku, kimlikAnahtarlariniSil, misafirAnahtarlariniYaz, oturumAnahtarlariniKapat, oturumGecisiniBaslat, uyeAnahtarlariniYaz } from '../services/auth/oturumAnahtarlari';
import { oturumSahibi } from '../services/auth/oturumBelgesi';
import { onKimlikDegisti } from '../services/auth/benKimligi';
import { workerYanitKoruyucusunuKur } from '../services/api/workerYanitKoruyucu';

// M525 (b): Worker `invalid_token` (silinmiş hesabın oturum belgesi) → tam çıkış.
workerYanitKoruyucusunuKur();
import { bekleyenIsSayilari, bekleyenIsSayisi, cihazAnahtarlariniSil, gorselOnbelleginiSil, googleOturumunuKapat } from '../services/auth/cikisTemizligi';
import { kuralOnayiniUnut } from '../services/kuralOnayiKapisi';
import { ilkTakipKaydiniSil } from '../store/ilkTakipStore';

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
  /** Oturumun hesabı (`users.id`, belgeden): sekmeye özel; kuyruk bunu diskteki kimlikle karşılaştırır (Ç7). */
  oturumSahibi: string | null;
  saveTokens: (access: string, kaymakOturum: string, userId?: string) => Promise<void>;
  saveGoogleSession: (sessionToken: string, profile?: { username?: string; avatarUrl?: string | null }) => Promise<void>;
  updateMyProfile: (patch: { username?: string; avatarUrl?: string | null }) => Promise<void>;
  loginAsGuest: () => Promise<void>;
  removeKeys: () => Promise<void>;
};

/** Ç7: diskteki oturumun (sahibi belgeden) bekleyen işi; sahip okunamazsa bütün kuyruklar. */
async function oturumunBekleyenIsi(): Promise<number> {
  try {
    const [token, kaymakOturum] = await Promise.all([
      SecureStore.getItemAsync('traktAccessToken'), SecureStore.getItemAsync('kaymakOturum'),
    ]);
    const sahip = oturumSahibi(token, kaymakOturum);
    return sahip ? (await bekleyenIsSayilari(sahip)).benim : await bekleyenIsSayisi();
  } catch {
    return 0;
  }
}

const AuthContext = createContext<AuthContextType>({
  accessToken: null,
  isGuest: false,
  isLoading: true,
  authProvider: null,
  myUsername: null,
  myAvatarUrl: null,
  oturumSahibi: null,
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
  // Bellekteki oturum (sekmeye özel) ve hesabı: diskle karşılaştırmak için (karar 5d).
  // Sekmenin bellekteki oturumu: durum yazıldığı anda güncellenir (diskle karşılaştırma çizimi beklemez).
  const bellek = useRef({ token: null as string | null, misafir: false, yukleniyor: true });
  const belgeDurumu = (t: string | null) => { bellek.current.token = t; setAccessToken(t); };
  const misafirDurumu = (m: boolean) => { bellek.current.misafir = m; setIsGuest(m); };
  const yuklemeDurumu = (y: boolean) => { bellek.current.yukleniyor = y; setIsLoading(y); };
  const bellekSahibi = useRef<string | null>(null);

  useEffect(() => {
    loadKeys();
    void bekleyenPushBirakmalariniGonder();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void bekleyenPushBirakmalariniGonder();
      // Ç7: belge 7 günden eskiyse sessiz yenileme (yalnız Google oturumu; kendisi süzer).
      void oturumuGerekirseYenile();
      // Eski web sekmesi (B1): sekme öne gelince önce diskteki belge okunur (yalnız web).
      eskiSekmeOneGeldi();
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
  useEffect(() => onOturumSuresiDoldu(() => { void removeKeysRef.current("sureDoldu"); }), []);

  // Karar 5d · eski web sekmesi: bellekteki oturum diskle uyuşmuyorsa sekme diskteki oturuma geçer.
  const diskleUyumlaRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => onDiskOturumuDenetle(() => { void diskleUyumlaRef.current(); }), []);
  useEffect(() => sekmeDinleyicisiniKur(diskOturumunuDenetle), []);
  useEffect(() => eskiSekmeKurtariciniKur(), []);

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
  // v1.0.4: koşul bellekteki oturumdan okunur (abonelik yenilenene dek eski durumla karar verilmez).
  useEffect(() => {
    return onTokenRefreshed((newToken) => {
      if (!bellek.current.token || bellek.current.misafir) return;
      supabaseKimlikKaynaginiAyarla(newToken);
      belgeDurumu(newToken);
    });
  }, []);

  const loadKeys = async () => {
    const startedAt = Date.now();
    const guncel = oturumKorumasiniAl();
    try {
      const oturum = await diskOturumunuOku();
      if (!oturum || !guncel()) return;
      misafirDurumu(oturum.misafir);
      if (oturum.misafir) {
        await oturumDiskIsi(async () => { if (guncel()) await kimlikAnahtarlariniSil(); });
        return;
      }
      const { token, provider, username, avatarUrl, sahip } = oturum;
      if (!token) return;
      bellekSahibi.current = sahip;
      belgeDurumu(token);
      setAuthProvider(provider);
      setMyUsername(username);
      setMyAvatarUrl(avatarUrl);
      if (provider === 'google' && (!username || !avatarUrl)) yerelProfiliTamamla(token);
      if (provider === 'trakt') void eskiCihazGecisi();
      else void oturumuGerekirseYenile();
    } catch (error) {
      console.error('Error loading keys:', error);
    } finally {
      yuklemeDurumu(false);
      recordPerfMark('Oturum Başlatma', 'startup', Date.now() - startedAt);
    }
  };

  /** Bellek diskle uyuşmuyorsa: aynı hesabın yeni belgesini al ya da sekmeyi diskteki oturuma geçir. */
  const diskleUyumla = async () => {
    if (bellek.current.yukleniyor) return;
    const guncel = oturumKorumasiniAl();
    const [token, misafir, kaymakOturum] = await oturumDiskIsi(() => Promise.all([
      SecureStore.getItemAsync('traktAccessToken'),
      SecureStore.getItemAsync('traktGuestMode'),
      SecureStore.getItemAsync('kaymakOturum'),
    ]));
    if (!guncel()) return;
    const disk = { token, misafir: misafir === 'true', sahip: oturumSahibi(token, kaymakOturum) };
    const karar = uyumKarari({ ...bellek.current, sahip: bellekSahibi.current }, disk);
    if (karar === 'belge') oturumBelgesiYenilendi(token as string);
    if (karar !== 'gecis') return;
    // Disk temizliği öbür sekmenin işi; burada yalnız bellek ve kuşak.
    yeniOturum();
    await loadKeys();
  };
  diskleUyumlaRef.current = diskleUyumla;

  const yeniOturum = () => {
    bellekSahibi.current = null;
    const guncel = oturumGecisiniBaslat();
    belgeDurumu(null);
    setAuthProvider(null);
    misafirDurumu(false);
    setMyUsername(null);
    setMyAvatarUrl(null);
    return guncel;
  };

  const uyeyiEtkinlestir = (token: string, provider: 'trakt' | 'google', kaymakOturum: string | null = null) => {
    bellekSahibi.current = oturumSahibi(token, kaymakOturum);
    supabaseKimlikKaynaginiAyarla(token);
    setAuthProvider(provider);
    belgeDurumu(token);
  };

  const saveTokens = async (access: string, kaymakOturum: string, userId?: string) => {
    const guncel = yeniOturum();
    await oturumDiskIsi(async () => {
      if (!guncel()) return;
      await uyeAnahtarlariniYaz(access, kaymakOturum);
      if (!guncel()) return;
      if (userId) void setMySupabaseUserId(userId);
      uyeyiEtkinlestir(access, 'trakt', kaymakOturum);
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
      if (guncel()) misafirDurumu(true);
    });
  };

  const removeKeys = async (neden: "cikis" | "sureDoldu" = "cikis") => {
    yeniOturum();
    aktarimiDurdur();
    kuralOnayiniUnut();
    const pushKaydiniDevamEttir = bildirimCikisiniBaslat();
    // Sıradaki giriş diske yazmadan önce çıkış temizliği tamamlanır.
    const pushBirakma = unregisterPushToken();
    let bekleyen = 0;
    const temizlik = oturumDiskIsi(async () => {
      // Ç7: süre dolumunda kuyruk kalır; uyarı bu oturumun bekleyen işini söyler (anahtarlar silinmeden sayılır).
      if (neden === "sureDoldu") bekleyen = await oturumunBekleyenIsi();
      await pushBirakma;
      await oturumAnahtarlariniKapat();
      if (neden === "cikis") {
        await cihazAnahtarlariniSil();
        await ilkTakipKaydiniSil();
        await googleOturumunuKapat();
        await gorselOnbelleginiSil();
      } else {
        // Ç7: yerel Google oturumu da kapanır → yeniden girişte hesap seçici çıkar.
        await googleOturumunuKapat();
      }
    });
    try {
      await temizlik;
    } catch (error) {
      console.error('Error removing keys:', error);
    } finally {
      pushKaydiniDevamEttir();
    }
    if (neden === "sureDoldu") void sureDolduMesajiniGoster(bekleyen);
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
        oturumSahibi: accessToken && !isGuest ? bellekSahibi.current : null,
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
