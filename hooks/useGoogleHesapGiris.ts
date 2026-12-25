import { useState, useRef, useLayoutEffect, type RefObject } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { checkGoogleAccount, createGoogleOnlyAccount, type GoogleBagliHesap } from '../services/api/googleAuth';
import { useAuth } from '../context/AuthContext';
import { logError } from '../utils/errorLog';
import { googleGirisAdimi } from '../utils/googleGirisKarari';
import { googleOturumunuKapat } from '../services/auth/cikisTemizligi';
import { useBaskaHesapOnayi } from './useBekleyenIsOnayi';
import { kaymakBelgeYuku } from '../services/auth/oturumBelgesi';

export type GoogleGirisDurumu = 'bos' | 'calisiyor' | 'trakt_ile_gir';

/**
 * Google ile giriş — giriş ekranındaki düğmenin mantığı.
 *
 * Kimlik birliği Faz 3 (M509, `docs/design/KIMLIK_BIRLIGI_PLANI.md`): ÖNCE `check`.
 *   • Trakt'lı hesabın kasası sağlam → tek dokunuş, Trakt sorulmaz (Trakt kasası Faz 4).
 *   • Google-only hesap → doğrudan oturum.
 *   • Trakt'lı hesaba bağlı → OTURUM YOK, `trakt_ile_gir` (D2: «Trakt hesabınız var onunla giriş
 *     yapın… trakt ile gir butonu çıksın»). Worker da bu satıra Google oturumu vermiyor.
 *   • Bağlı değil → soru sormadan yeni hesap (D4); yeni hesap ilk girişte isim ekranını görür.
 * ⚠️ M501'de düğme doğrudan `create_new` çağırıyordu → Trakt'lı kişi Google'a basınca ikinci,
 * boş hesap açılıyordu (M502'de kapatıldı).
 */
export function useGoogleHesapGiris(onay: RefObject<boolean>) {
  const aktif = useRef(false);
  const mesgul = useRef(false);
  useLayoutEffect(() => {
    aktif.current = true;
    return () => { aktif.current = false; };
  }, []);
  const { saveGoogleSession, saveTokens } = useAuth();
  const baskaHesapOnayi = useBaskaHesapOnayi();
  const router = useRouter();
  const { t } = useTranslation('common');
  const [durum, setDurum] = useState<GoogleGirisDurumu>('bos');
  const [hata, setHata] = useState<string | null>(null);
  // GIRIS-TASARIM-01 (M536): «Trakt ile devam et» kutusunda gösterilen kendi profil (@ad, #no).
  const [bagliHesap, setBagliHesap] = useState<GoogleBagliHesap | null>(null);

  const oturumAc = async (sessionToken: string, profil?: { username?: string; avatarUrl?: string | null }) => {
    await saveGoogleSession(sessionToken, profil);
    router.replace('/(protected)/(tabs)/explore');
  };

  // Web penceresi ve native hesap seçicisi, açıldıkları andaki onayı kullanamaz.
  const onayGecerli = () => {
    if (!aktif.current) return false;
    if (onay.current) return true;
    setDurum('bos');
    // Kutu boşken ortak onay açıklamasını ekran gösterir. Eski bir hata bırakma.
    setHata(null);
    return false;
  };

  const girisYap = async (idToken: string, nonce?: string) => {
    if (mesgul.current || !onayGecerli()) return;
    mesgul.current = true;
    setHata(null);
    setDurum('calisiyor');
    try {
      // Native nonce ÜRETEMİYOR (`useGoogleNativeSignIn.ts`); Worker o durumda yalnız imza + süre
      // doğrular. Aynı belge `check` + `create_new` için kullanılabilir (sunucuda tek kullanım yok).
      const kontrol = await checkGoogleAccount(idToken, nonce ?? '', true);
      const adim = googleGirisAdimi(kontrol);
      // M525 (e): oturum açılmadı → yerel Google oturumu da kapansın; «Vazgeç» + tekrar Google
      // hesap seçtirmeden aynı hesabı almasın (D8 ile aynı ilke). Ekran kapanmış olsa da kapatılır.
      if (adim === 'trakt_ile_gir') void googleOturumunuKapat();
      if (!onayGecerli()) return;
      // Ç7: cihazda başka hesabın gönderilmemiş işi varsa oturum yazılmadan ÖNCE sorulur; vazgeçişte giriş yok.
      const sahip = kontrol.status !== 'linked' ? 'yeni'
        : kontrol.userId ?? kaymakBelgeYuku(kontrol.kasaGirisi?.kaymakOturum ?? kontrol.sessionToken)?.sub;
      if (adim !== 'trakt_ile_gir' && !(await baskaHesapOnayi(sahip))) {
        if (onayGecerli()) setDurum('bos');
        return;
      }
      if (!onayGecerli()) return;
      if (adim === 'kasa' && kontrol.status === 'linked' && kontrol.kasaGirisi) {
        await saveTokens(kontrol.kasaGirisi.erisim, kontrol.kasaGirisi.kaymakOturum, kontrol.userId);
        router.replace('/(protected)/(tabs)/explore');
        return;
      }
      if (adim === 'trakt_ile_gir') {
        setBagliHesap(kontrol.status === 'linked' ? kontrol.hesap ?? null : null);
        setDurum('trakt_ile_gir');
        return;
      }
      if (adim === 'oturum' && kontrol.status === 'linked') {
        await oturumAc(kontrol.sessionToken);
        return;
      }
      if (!onayGecerli()) return;
      const sonuc = await createGoogleOnlyAccount(idToken, nonce ?? '');
      if (!onayGecerli()) return;
      await oturumAc(sonuc.sessionToken, { username: sonuc.username, avatarUrl: sonuc.avatarUrl });
    } catch (error: any) {
      const traktIleGir = error?.code === 'trakt_ile_gir';
      // Önce günlük ve temizlik, sonra ekran: ekran kapandıysa da hata kaybolmaz (AI_RULES §2).
      if (traktIleGir) void googleOturumunuKapat();
      else logError('googleGiris.girisYap', error);
      if (!onayGecerli()) return;
      if (traktIleGir) {
        setDurum('trakt_ile_gir');
        return;
      }
      setHata(t('accountCreateError', 'Hesap oluşturulamadı, tekrar dene.'));
      setDurum('bos');
    } finally {
      mesgul.current = false;
    }
  };

  /**
   * «Başka bir hesapla dene» — kutudan çıkıp temiz giriş ekranına dön. Yerel Google oturumu
   * `trakt_ile_gir` anında zaten kapatıldı (M525 e); burada da kapatılır ki bir sonraki
   * Google basışı hesap seçiciyi AÇSIN, aynı hesabı sessizce yeniden almasın.
   */
  const sifirla = () => {
    void googleOturumunuKapat();
    setHata(null);
    setBagliHesap(null);
    setDurum('bos');
  };

  return { girisYap, durum, hata, sifirla, bagliHesap };
}
