import React, { useState } from 'react';
import { Link } from 'expo-router';
import Head from 'expo-router/head';
import { useFonts } from 'expo-font';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import { useTranslation } from 'react-i18next';
import { Calendar, Check, Globe, Users } from '../../components/icons';
import { DownloadCSS } from '../../components/public/download.web.styles';
import AnaEkranaEkle from '../../components/public/download/AnaEkranaEkle';
import { INSTAGRAM_URL, TIKTOK_URL } from '../../components/public/download/baglantilar';
import { ziyaretciBul } from '../../components/public/download/cihaz';
import { INDIRME_QR } from '../../components/public/download/indirmeQr';
import { InstagramSimgesi, PlaySimgesi, TikTokSimgesi } from '../../components/public/download/Simgeler';
import TelefonOnizleme from '../../components/public/download/TelefonOnizleme';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { ILETISIM_EPOSTA, PLAY_STORE_URL } from '../../utils/constants';

const ozellikler = [
  { Simge: Check, baslik: 'dlTrackingTitle', metin: 'dlTrackingDescription' },
  { Simge: Calendar, baslik: 'dlUpcomingTitle', metin: 'dlUpcomingDescription' },
  { Simge: Users, baslik: 'dlFeedTitle', metin: 'dlFeedDescription' },
] as const;

const qrBoyu = INDIRME_QR.rows.length + 8; // Her kenarda dört modül boşluk.
const qrYolu = INDIRME_QR.rows.flatMap((satir, y) =>
  Array.from(satir, (modul, x) => modul === '1' ? `M${x + 4} ${y + 4}h1v1h-1z` : ''),
).join('');

/**
 * Sosyal medyadan gelen ilk burayı görür ve çoğu telefondan gelir. Öne çıkan düğme cihaza göre:
 * Android'de Google Play, iPhone'da ve bilgisayarda web. iPhone'da ana ekrana ekleme de anlatılır.
 */
export default function DownloadScreen() {
  const { t, i18n } = useTranslation('common');
  useFonts({ Outfit_600SemiBold });
  const [{ cihaz, uygulamaIci }] = useState(() => ziyaretciBul(navigator.userAgent, navigator.maxTouchPoints));
  const ios = cihaz === 'ios';
  const aciklama = t(ios ? 'dlIntroIphone' : 'dlIntro');

  const play = (
    <a key="play" className={`kt-dl-dugme${cihaz === 'android' ? ' kt-dl-ana' : ''}`} href={PLAY_STORE_URL}
      target="_blank" rel="noopener noreferrer" aria-label={t('dlPlayLabel')}>
      <PlaySimgesi /> {t('dlPlayButton')}
    </a>
  );
  const web = (
    <Link key="web" href="/" className={`kt-dl-dugme${cihaz === 'android' ? '' : ' kt-dl-ana'}`}>
      <Globe size={18} aria-hidden /> {t('dlWebButton')}
    </Link>
  );
  const appStore = (
    <span key="ios" className="kt-dl-dugme kt-dl-yakinda">{t('dlAppStore')} <small>{t('dlSoon')}</small></span>
  );

  return (
    <>
      <Head>
        <title>{t('dlPageTitle')}</title>
        <meta name="description" content={aciklama} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={MOBILE_PALETTE.background} />
        {/* Safari'de «Ana Ekrana Ekle» diyen, sayfanın kısayolunu değil tam ekran siteyi alır
            (`start_url: /`). `app/+html.tsx`'teki aynı etiketler tek sayfalık çıktıya girmiyor. */}
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content={t('dlBrand')} />
      </Head>
      <style>{DownloadCSS}</style>
      <div className={`kt-dl kt-dl-${cihaz}`} lang={i18n.resolvedLanguage}>
        <main className="kt-dl-sayfa">
          <section className="kt-dl-ust" aria-labelledby="dl-baslik">
            <div>
              <div className="kt-dl-marka"><img src="/logo-138.png" alt="" width={46} height={46} /> {t('dlBrand')}</div>
              <h1 id="dl-baslik">{t('dlHeadline')}</h1>
              <p className="kt-dl-aciklama">{aciklama}</p>
              <div className="kt-dl-dugmeler">
                {cihaz === 'android' ? [play, web] : ios ? [web, appStore] : [web, play]}
              </div>
              {ios && <AnaEkranaEkle uygulamaIci={uygulamaIci} />}
              {cihaz === 'bilgisayar' && (
                <div className="kt-dl-qr">
                  <svg viewBox={`0 0 ${qrBoyu} ${qrBoyu}`} shapeRendering="crispEdges" role="img" aria-label={t('dlQrLabel')}>
                    <rect width={qrBoyu} height={qrBoyu} fill="white" />
                    <path d={qrYolu} fill="black" />
                  </svg>
                  <div><b>{t('dlQrTitle')}</b>{t('dlQrCaption')}</div>
                </div>
              )}
            </div>
            <TelefonOnizleme />
          </section>

          <div className="kt-dl-alt">
            <ul className="kt-dl-ozellikler">
              {ozellikler.map(({ Simge, baslik, metin }) => (
                <li key={baslik}>
                  <Simge size={22} aria-hidden />
                  <div><h2>{t(baslik)}</h2><p>{t(metin)}</p></div>
                </li>
              ))}
            </ul>
            <section className="kt-dl-takip" aria-labelledby="dl-takip">
              <h2 id="dl-takip">{t('dlFollowTitle')}</h2>
              <div className="kt-dl-dugmeler">
                <a className="kt-dl-dugme" href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
                  <InstagramSimgesi /> Instagram
                </a>
                <a className="kt-dl-dugme" href={TIKTOK_URL} target="_blank" rel="noopener noreferrer">
                  <TikTokSimgesi /> TikTok
                </a>
              </div>
            </section>
          </div>

          <footer className="kt-dl-altbilgi">
            <a href={`mailto:${ILETISIM_EPOSTA}`}>{t('dlContactEmail', { email: ILETISIM_EPOSTA })}</a>
            <Link href="/gizlilik">{t('welcomePrivacy')}</Link>
            <Link href="/kullanim-kosullari">{t('welcomeTerms')}</Link>
          </footer>
        </main>
      </div>
    </>
  );
}
