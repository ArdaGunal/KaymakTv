import { gecerliYoutubeKimligi } from './fragmanSec';

/**
 * YouTube, uygulama içi oynatıcıdan kimlik ister; WebView'de Referer kendiliğinden BOŞ gider → «Hata 153».
 * Kimlik, uygulama kimliğinden kurulan HTTPS adresidir (`WebView` `baseUrl`'i + `origin`).
 * https://developers.google.com/youtube/terms/required-minimum-functionality
 */
export const FRAGMAN_KOKENI = 'https://com.ardagnl.kaymak';

export type OynaticiMesaji =
  | { tur: 'hazir' }
  | { tur: 'hata'; kod: number }
  | { tur: 'ag' }
  | { tur: 'konum'; sn: number }
  | { tur: 'tamEkran'; acik: boolean };

export const oynaticiMesajiOku = (ham: string): OynaticiMesaji | null => {
  try {
    const m = JSON.parse(ham);
    if (m?.tur === 'hazir' || m?.tur === 'ag') return { tur: m.tur };
    if (m?.tur === 'hata') return { tur: 'hata', kod: Number(m.kod) || 0 };
    if (m?.tur === 'konum') return { tur: 'konum', sn: Math.max(0, Math.floor(Number(m.sn) || 0)) };
    if (m?.tur === 'tamEkran') return { tur: 'tamEkran', acik: m.acik === true };
  } catch {}
  return null;
};

/** Uygulamadan sayfaya komutlar (`injectJavaScript`). */
export const DURAKLAT = 'window.duraklat && window.duraklat(); true;';
export const TAM_EKRANDAN_CIK = 'window.tamEkrandanCik && window.tamEkrandanCik(); true;';

/**
 * Oynatıcının küçük sayfası. Kimlik desene uymuyorsa boş döner (HTML'e dışarıdan metin girmez).
 * `basla` / `otomatik`: arka planda kapanan oynatıcı kaldığı yerde, DURAKLATILMIŞ kurulur.
 */
export function fragmanHtml(key: string, basla = 0, otomatik = true): string {
  if (!gecerliYoutubeKimligi(key)) return '';
  const koken = encodeURIComponent(FRAGMAN_KOKENI);
  const adres = `https://www.youtube.com/embed/${key}?enablejsapi=1&autoplay=${otomatik ? 1 : 0}&start=${Math.max(0, Math.floor(basla) || 0)}&playsinline=1&rel=0&origin=${koken}&widget_referrer=${koken}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style>
</head><body>
<iframe id="oynatici" src="${adres}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
<script>
var oynatici = null;
function gonder(m) { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
window.duraklat = function () { try { if (oynatici && oynatici.pauseVideo) { oynatici.pauseVideo(); gonder({ tur: 'konum', sn: oynatici.getCurrentTime() }); } } catch (e) {} };
window.tamEkrandanCik = function () { try { document.fullscreenElement && document.exitFullscreen(); } catch (e) {} };
document.addEventListener('fullscreenchange', function () { gonder({ tur: 'tamEkran', acik: !!document.fullscreenElement }); });
document.addEventListener('visibilitychange', function () { if (document.hidden) window.duraklat(); });
function onYouTubeIframeAPIReady() {
  oynatici = new YT.Player('oynatici', { events: {
    onReady: function () { gonder({ tur: 'hazir' }); },
    onError: function (e) { gonder({ tur: 'hata', kod: e.data }); }
  } });
}
</script>
<script src="https://www.youtube.com/iframe_api" onerror="gonder({ tur: 'ag' })"></script>
</body></html>`;
}

/**
 * Son emniyet: WebView'in ANA sayfası bizim küçük sayfamızdan ayrıldı mı? Dokunuşlar normalde
 * açılmadan yakalanır; buraya düşen adres dışarıda açılır, oynatıcı yeniden kurulur.
 */
export const oynaticidanAyrildiMi = (url: string): boolean =>
  /^https?:/i.test(url) && url.replace(/\/$/, '') !== FRAGMAN_KOKENI;

/** Tam sayfa YouTube bağlantısı mı (başlığa/«YouTube'da izle»ye dokunma)? Bunlar WebView içinde değil dışarıda açılır. */
export const youtubeSayfasiMi = (url: string): boolean =>
  /^https:\/\/(?:(?:www|m)\.youtube\.com\/(?:watch|shorts\/|channel\/|c\/|user\/|@|playlist|redirect|results|$)|youtu\.be\/)/.test(url);
