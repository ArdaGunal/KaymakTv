import type { TFunction } from 'i18next';
import { KaymakListeHatasi } from '../services/api/kaymakListeler';

/** `kalan`: istek sınırının bitmesine kalan süre metni (`useKalanSure`); boşsa süresiz metin. */
export function listeHataMetni(t: TFunction, hata: unknown, kalan = '') {
  const kod = hata instanceof KaymakListeHatasi ? hata.code : 'bilinmeyen';
  switch (kod) {
    case 'liste_limit': return t('media:listeKotaHatasi');
    case 'oge_limit': return t('media:listeOgeKotaHatasi');
    case 'izleme_limit': {
      const { toplam, sinir } = (hata as KaymakListeHatasi).ayrinti;
      return t('media:listeIzlemeKotaHatasi', { toplam, sinir });
    }
    case 'liste_bulunamadi': case 'hedef_yok': return t('media:listeBulunamadi');
    case 'yetki_yok': return t('media:listeYetkiYok');
    case 'oturum_gerekli': return t('common:guestRestrictedMessage');
    case 'liste_ad_bos': case 'liste_ad_uzun': case 'liste_aciklama_uzun': return t('media:listeMetinSiniri');
    case 'iceal_kararsiz': return t('media:listeAktarKararsiz');
    case 'liste_cok_buyuk': return t('media:listeAktarCokBuyuk', { sinir: (hata as KaymakListeHatasi).ayrinti.sinir });
    case 'trakt_hata': case 'trakt_ag': return t('media:listeAktarTraktHatasi');
    case 'iceal_degisti': return t('media:listeAktarDegisti');
    case 'iceal_eski': return t('media:listeAktarBaskaCihaz');
    case 'trakt_yetki': case 'trakt_gerekli': case 'trakt_hesap_uyusmuyor': return t('media:listeAktarYetki');
    case 'cok_istek': case 'trakt_limit': return kalan ? t('common:sinirDene', { sure: kalan }) : t('media:listeCokIstek');
    case '55000': case 'katalog_gecici': return t('media:listeBakim');
    case 'katalogda_yok': return t('media:listeYapimYok');
    default: return t('common:actionFailedMessage');
  }
}
