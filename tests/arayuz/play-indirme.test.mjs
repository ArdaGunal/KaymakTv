import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const T = yardimci.baslat('PLAY-INDIR-01 · WEB INDIRME', { kokOneki: 'play-indir-' });
const page = 'app/(public)/download.web.tsx';
const parcalar = 'components/public/download/';
const catalogs = Object.fromEntries(['tr', 'en'].map((lang) =>
  [lang, { ...JSON.parse(read(`locales/${lang}/navigation.json`)), ...JSON.parse(read(`locales/${lang}/common.json`)) }],
));
const dlKeys = (catalog) => Object.keys(catalog).filter((key) => /^dl[A-Z]/.test(key)).sort();
const keys = new Set();
let language = 'tr';

const TARAYICI = {
  android: ['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', 5],
  iphone: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1', 5],
  ipad: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15', 5],
  mac: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15', 0],
  windows: ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36', 10],
  instagram: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 380.0.0.0', 5],
};
const navigator = { userAgent: '', maxTouchPoints: 0 };

const mocks = {
  react: { ...React, default: React },
  'expo-router': { Link: ({ href, className, children }) => React.createElement('a', { href, className }, children) },
  'expo-router/head': { default: React.Fragment },
  'expo-font': { useFonts: () => [true] },
  '@expo-google-fonts/outfit/600SemiBold': { Outfit_600SemiBold: 1 },
  'react-i18next': {
    useTranslation: () => ({
      i18n: { resolvedLanguage: language },
      t(key, values) {
        keys.add(key);
        return catalogs[language][key]?.replace(/{{(\w+)}}/g, (_, name) => values?.[name]);
      },
    }),
  },
  '../../components/icons': new Proxy({}, { get: () => () => null }),
  '../../icons': new Proxy({}, { get: () => () => null }),
};
const load = tsLoader(root, mocks, { navigator });
const { PLAY_STORE_URL, ILETISIM_EPOSTA } = load('utils/constants.ts');
const { INDIRME_QR } = load(`${parcalar}indirmeQr.ts`);
const { INSTAGRAM_URL, TIKTOK_URL } = load(`${parcalar}baglantilar.ts`);
const { ziyaretciBul } = load(`${parcalar}cihaz.ts`);
const Screen = load(page).default;
const app = JSON.parse(read('app.json')).expo;

const ciz = (tarayici) => {
  [navigator.userAgent, navigator.maxTouchPoints] = TARAYICI[tarayici];
  return renderToStaticMarkup(React.createElement(Screen)).replace(/<style>[\s\S]*?<\/style>/, '');
};
const baglantilar = (html) => Array.from(html.matchAll(/<a\b[^>]*>/g), (match) => match[0]);
const ana = (html) => baglantilar(html).filter((a) => a.includes('kt-dl-ana'));

for (const [ad, beklenen] of Object.entries({
  android: 'android', iphone: 'ios', ipad: 'ios', mac: 'bilgisayar', windows: 'bilgisayar', instagram: 'ios',
})) T.ok(`cihaz: ${ad} → ${beklenen}`, ziyaretciBul(...TARAYICI[ad]).cihaz === beklenen);
T.ok('uygulama ici tarayici yalniz Instagram, TikTok ve Facebook icinde',
  ['Instagram 380', 'musical_ly_40 BytedanceWebview', 'FBAN/FBIOS'].every((ua) => ziyaretciBul(ua).uygulamaIci)
  && ['android', 'iphone', 'mac', 'windows'].every((ad) => !ziyaretciBul(...TARAYICI[ad]).uygulamaIci));

for (language of ['tr', 'en']) {
  keys.clear();
  const catalog = catalogs[language];
  const html = Object.fromEntries(Object.keys(TARAYICI).map((ad) => [ad, ciz(ad)]));
  const { android, iphone, instagram, windows } = html;

  T.ok(`${language}: dis baglantilar yalniz Play, Instagram ve TikTok; yeni sekmede acilir`, [android, windows].every((sayfa) => {
    const dis = baglantilar(sayfa).filter((a) => /href="https?:/.test(a));
    return dis.length === 3 && [PLAY_STORE_URL, INSTAGRAM_URL, TIKTOK_URL].every((url) => dis.some((a) => a.includes(`href="${url}"`)))
      && dis.every((a) => a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'));
  }) && new URL(PLAY_STORE_URL).searchParams.get('id') === app.android.package);
  T.ok(`${language}: one cikan tek dugme Android'de Play, digerlerinde web`, Object.entries(html).every(([ad, sayfa]) =>
    ana(sayfa).length === 1 && ana(sayfa)[0].includes(ad === 'android' ? `href="${PLAY_STORE_URL}"` : 'href="/"'))
    && android.includes('href="/"'));
  T.ok(`${language}: iPhone'da Play yok, App Store «yakinda» ve tiklanmaz`, [iphone, html.ipad, instagram].every((sayfa) =>
    !sayfa.includes(PLAY_STORE_URL) && /<span class="[^"]*kt-dl-yakinda/.test(sayfa) && sayfa.includes(catalog.dlSoon)
    && sayfa.includes(catalog.dlIntroIphone))
    && [android, windows].every((sayfa) => !sayfa.includes('kt-dl-yakinda') && !sayfa.includes(catalog.dlIntroIphone)));
  T.ok(`${language}: ana ekrana ekleme yalniz iPhone/iPad'de; Safari adimi yalniz uygulama icinde`,
    [iphone, html.ipad].every((sayfa) => (sayfa.match(/<li><i/g) || []).length === 3 && !sayfa.includes(catalog.dlHomeStepSafari))
    && (instagram.match(/<li><i/g) || []).length === 4 && instagram.includes(catalog.dlHomeStepSafari)
    && [android, windows, html.mac].every((sayfa) => !sayfa.includes('kt-dl-ekle')));
  T.ok(`${language}: QR yalniz bilgisayarda`, [windows, html.mac].every((sayfa) => sayfa.includes('class="kt-dl-qr"'))
    && [android, iphone, html.ipad, instagram].every((sayfa) => !sayfa.includes('class="kt-dl-qr"')));
  T.ok(`${language}: SSS yok, destek adresi ve yasal sayfalar var`, Object.values(html).every((sayfa) =>
    !sayfa.includes('<details') && sayfa.includes(`href="mailto:${ILETISIM_EPOSTA}"`)
    && sayfa.includes('href="/gizlilik"') && sayfa.includes('href="/kullanim-kosullari"')));
  T.ok(`${language}: ana ekrandan tam ekran acilma etiketleri var`, iphone.includes('rel="manifest" href="/manifest.json"')
    && iphone.includes('rel="apple-touch-icon" href="/apple-touch-icon.png"') && iphone.includes('name="apple-mobile-web-app-capable" content="yes"'));
  T.ok(`${language}: tum dl anahtarlari dolu, kullanimla birebir ve diger dille es`,
    JSON.stringify([...keys].filter((key) => /^dl[A-Z]/.test(key)).sort()) === JSON.stringify(dlKeys(catalog))
    && [...keys].every((key) => typeof catalog[key] === 'string')
    && JSON.stringify(dlKeys(catalogs.tr)) === JSON.stringify(dlKeys(catalogs.en))
    && dlKeys(catalog).every((key) => typeof catalog[key] === 'string' && catalog[key].trim()));
  T.ok(`${language}: APK, GitHub veya beta metni yok`, dlKeys(catalog).every((key) => !/\b(?:APK|GitHub|beta)\b/i.test(catalog[key]))
    && Object.values(html).every((sayfa) => !/github|\/releases\/|\.apk\b|\bbeta\b/i.test(sayfa)));
}
T.ok('Secilen basliklar aynen', catalogs.tr.dlHeadline === 'İzlediklerin bir arada.'
  && catalogs.en.dlHeadline === 'Everything you watch, in one place.');

// Matris gerçekten bu adresi mi taşıyor: aynı kodlayıcıyla yeniden üretilip karşılaştırılır.
const require = createRequire(import.meta.url);
const QRCode = require('qrcode-terminal/vendor/QRCode');
const duzey = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const qr = new QRCode(-1, duzey.M);
qr.addData('https://kaymaktv.com/indir');
qr.make();
T.ok('QR /indir yonlendirme adresini tasir', INDIRME_QR.address === 'https://kaymaktv.com/indir'
  && INDIRME_QR.rows.length === qr.getModuleCount()
  && INDIRME_QR.rows.every((satir, y) => satir === INDIRME_QR.rows.map((_, x) => (qr.isDark(y, x) ? '1' : '0')).join('')));

const manifest = JSON.parse(read('public/manifest.json'));
T.ok('Ana ekrandan acilan site karsilamadan, tam ekran baslar', manifest.start_url === '/' && manifest.display === 'standalone'
  && ['public/logo-138.png', 'public/apple-touch-icon.png'].every((file) => fs.existsSync(path.join(root, file))));
T.ok('Eski dagitim modulleri, baglantisi ve izin kaldirildi',
  ['hooks/useBetaSurumu.ts', 'services/github.ts', 'tests/arayuz/apk-indirme.test.mjs'].every((file) =>
    !fs.existsSync(path.join(root, file)))
  && !/GITHUB_RELEASES_URL|useBetaSurumu|services\/github|Linking\.openURL|fetch\(/.test(read(page))
  && !/GITHUB_RELEASES_URL/.test(read('utils/constants.ts'))
  && !/https:\/\/api\.github\.com/.test(read('server.js')));

T.bitir();
