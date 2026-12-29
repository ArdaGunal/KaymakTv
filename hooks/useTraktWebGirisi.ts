import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { AuthRequest, CodeChallengeMethod, ResponseType } from 'expo-auth-session';
import { useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { koduDegis, KasaHatasi, type TraktGirisi } from '../services/api/traktKasa';
import { zorunluGirisAdresi } from '../services/auth/traktHesapKilidi';
import { oauthDonusIlkMi, oauthDonusYeniDeneme } from '../services/oauthDonus';
import { oauthStateKaydet, oauthStateTuket } from '../services/oauthState';
import { notify } from '../utils/confirmDialog';
import { logWarning } from '../utils/errorLog';

const REDIRECT_ORIGIN = 'https://kaymaktv.com';
const REDIRECT_PATH = '/settings';
const REDIRECT_URI = REDIRECT_ORIGIN + REDIRECT_PATH;
const discovery = { authorizationEndpoint: 'https://auth.trakt.tv/oauth/authorize' };
const clientId = process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID || '';

// Ekran yeniden kurulsa da sürmekte olan giriş tamamlanana kadar düğme kilitli kalır.
const donusDinleyicileri = new Set<() => void>();
let surenDonusler = 0;

function donusuIzle(dinleyici: () => void) {
  donusDinleyicileri.add(dinleyici);
  return () => { donusDinleyicileri.delete(dinleyici); };
}

function donusSuruyor() {
  return surenDonusler > 0;
}

function surenDonusleriGuncelle(fark: number) {
  surenDonusler += fark;
  for (const dinleyici of donusDinleyicileri) dinleyici();
}

export function useTraktWebGirisi(girisiTamamla: (giris: TraktGirisi) => Promise<void>) {
  const { t } = useTranslation(['settings', 'common']);
  const navigation = useNavigation<{ setParams: (parametreler: Record<string, string | undefined>) => void }>();
  const donusIsleniyor = useSyncExternalStore(donusuIzle, donusSuruyor, () => false);
  const baslatiliyor = useRef(false);
  const guncel = useRef({ onGiris: girisiTamamla, t, navigation });
  // www ayrı bir kökendir ve PKCE kaydını paylaşmaz. Web girişi kayıtlı
  // callback ile aynı kökende, yalnız https://kaymaktv.com üzerinde açılır.
  const etkin = Platform.OS === 'web' && !!clientId && typeof window !== 'undefined' &&
    window.location.origin === REDIRECT_ORIGIN;

  useEffect(() => {
    guncel.current = { onGiris: girisiTamamla, t, navigation };
  }, [girisiTamamla, t, navigation]);

  useEffect(() => {
    if (!etkin) return;
    const donusAdresi = window.location.href;
    const adres = new URL(donusAdresi);
    if (adres.pathname !== REDIRECT_PATH) return;
    const code = adres.searchParams.get('code');
    const error = adres.searchParams.get('error');
    if (!code && !error) return;

    const state = adres.searchParams.get('state');
    adres.searchParams.sort();
    const ilkDonus = oauthDonusIlkMi(state, adres.search);
    let ekranAcik = true;
    const adresiTemizle = async () => {
      // İlk adres eşitlemesinden sonra bu ekranın rota parametrelerini temizle.
      await new Promise<void>((tamam) => setTimeout(tamam, 0));
      if (!ekranAcik || window.location.href !== donusAdresi) return;
      try {
        const parametreler = Object.fromEntries(Array.from(adres.searchParams.keys(), (anahtar) => [anahtar, undefined]));
        guncel.current.navigation.setParams({ ...parametreler, '#': '' });
      } catch {
        // Adres temizliği OAuth sonucunu değiştirmez.
      }
    };

    const onGiris = (giris: TraktGirisi) => guncel.current.onGiris(giris);
    const donusuTamamla = async () => {
      if (!ilkDonus) {
        await adresiTemizle();
        return;
      }
      surenDonusleriGuncelle(1);
      try {
        const verifier = await oauthStateTuket(state);
        if (error || !code || !verifier) {
          await adresiTemizle();
          const { t } = guncel.current;
          notify(t('common:error'), t('loginCanceled'));
          return;
        }
        await onGiris(await koduDegis(code, REDIRECT_URI, verifier));
      } catch (hata) {
        await adresiTemizle();
        const { t } = guncel.current;
        const gecersiz = hata instanceof KasaHatasi && hata.kod === 'kod_gecersiz';
        logWarning('traktWebGirisi.donus', new Error(gecersiz ? 'kod_gecersiz' : 'web_girisi_tamamlanamadi'));
        notify(t('common:error'), t(gecersiz ? 'loginTokenError' : 'communicationError'));
      } finally {
        surenDonusleriGuncelle(-1);
      }
    };
    void donusuTamamla();
    return () => { ekranAcik = false; };
  }, [etkin]);

  const baslat = async (zorunluGiris: boolean) => {
    if (!etkin || donusSuruyor() || baslatiliyor.current) return;
    baslatiliyor.current = true;
    try {
      const request = new AuthRequest({
        clientId,
        redirectUri: REDIRECT_URI,
        responseType: ResponseType.Code,
        usePKCE: true,
        codeChallengeMethod: CodeChallengeMethod.S256,
      });
      const adres = await request.makeAuthUrlAsync(discovery);
      if (!request.codeVerifier) throw new Error('PKCE verifier olusturulamadi');
      await oauthStateKaydet(request.state, request.codeVerifier);
      oauthDonusYeniDeneme(request.state);
      window.location.assign(zorunluGiris ? zorunluGirisAdresi(adres) : adres);
    } catch {
      logWarning('traktWebGirisi.baslat', new Error('web_yonlendirmesi_baslatilamadi'));
      notify(t('common:error'), t('communicationError'));
    } finally {
      baslatiliyor.current = false;
    }
  };

  return { etkin, isGenerating: etkin && donusIsleniyor, baslat };
}
