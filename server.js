// 🔴 DNS — BU SATIR İLK DNS ÇAĞRISINDAN ÖNCE ÇALIŞMALI (§C30, M411, ölçüldü).
// Pi'de glibc A + AAAA sorgularını AYNI soketten paralel yolluyor; ağdaki bir
// cihaz birini düşürüyor → her `getaddrinfo` çözümleyicinin 5 sn zaman aşımını
// bekliyordu (`getent ahosts` 5.047 ms · `single-request-reopen` ile 40 ms).
// `fetch` (undici) her iki aileyi sorduğu için ayna/aktarım/backfill'in her yeni
// bağlantısı 5 sn ödüyordu; axios (`family: 4`) etkilenmiyordu. glibc bu
// seçeneği ilk çözümde `RES_OPTIONS`'tan okur. Sistem ayarına dokunmaz; ortamda
// zaten bir değer varsa ona saygı duyar.
if (!process.env.RES_OPTIONS) process.env.RES_OPTIONS = 'single-request-reopen';

require('dotenv').config();

// ⚠️ DNS GECİKMESİ (Madde 234 — ölçüldü, İKİ TURDA teşhis düzeltildi):
// İLK TEŞHİS (curl -6/-4 ile "IPv6 bağlantısı yavaş") YANLIŞ ÇIKTI — o
// bayraklar DNS çözümlemesini atlayıp tek bir aileyi zorluyor, gerçek
// darboğazı gizliyordu. Node'un varsayılan `dns.lookup()`'ı (AF_UNSPEC) HEM
// A HEM AAAA kaydını sorgulayıp İKİSİNİN DE dönmesini bekliyor — Pi'de A
// kaydı 14ms'de dönerken AAAA birkaç saniyede dönüyor (ölçüldü:
// `dns.resolve4` 14ms, `dns.resolve6` 2069ms; muhtemelen upstream DNS
// sunucusunun IPv6 sorgularını yavaş/güvenilmez yanıtlaması). Önceki turda
// denenen `dns.setDefaultResultOrder('ipv4first')` SONUÇLARIN SIRASINI
// değiştiriyor ama SORGUNUN KENDİSİNİ hızlandırmıyor — ölçümle yetersiz
// bulundu. Asıl çözüm AAAA'yı HİÇ SORGULAMAMAK: aşağıdaki axios agent'ında
// `family: 4` (ölçüldü: family:4 ile istek 298ms, olmadan 5+ saniye).
// `setDefaultResultOrder` zararsız ikincil önlem olarak bırakıldı — henüz
// keşfedilmemiş, agent'sız bir dış istek eklenirse yine de IPv4'ü önceler.
// Bilinçli olarak Pi'nin işletim sistemi/ağ ayarına DOKUNULMADI (bu
// makinede başka projeler de çalışıyor) — yalnızca BU Node sürecinin DNS
// davranışı değiştirildi.
const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const express = require('express');
const path = require('path');
const https = require('https');
const axios = require('axios');
const compression = require('compression');

// `family: 4` yukarıdaki AAAA gecikmesinin asıl çözümü — bu agent
// üzerinden yapılan bağlantılarda IPv6 kaydı hiç sorgulanmaz. `keepAlive`
// ayrıca sonraki isteklerde TCP+TLS el sıkışmasını da atlar (~0.3s ekstra
// tasarruf, ayrıca ölçüldü). Axios'un varsayılan `httpsAgent`'ını
// değiştirir; her çağrı noktasına ayrı ayrı eklemeye gerek kalmaz.
// 🆕 Paket B (M548): `timeout` — havuzda boşta bekleyen keep-alive soketleri 60 sn sonra kapanır
// (NAT/ISS kopuşunda ölü kalan soket yeni isteği yutmasın). Etkin isteklerin kendi süre sınırı var.
axios.defaults.httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 50, family: 4, timeout: 60_000 });

// Açık proxy koruması (MASTER_PLAN F16 / Y12) — gerekçeler ve beyaz listeler
// `server/security.js` içinde. Ayrı modül olmasının sebebi AI_RULES §1'in
// 400 satır sınırı; bu dosya zaten 361 satırdı.
const {
  corsMiddleware,
  traktProxyLimiter,
  traktAuthLimiter,
  traktProxyGuard,
  redirectUriGuard,
  logSecurityMode,
} = require('./server/security');

// LazyFetch (docs/Lazy Down Plan/, Madde 249+) — SSD önbellek + tek-uçuş
// kilidi + grace fallback. Gerçek route mantığı `server/tmdbProxy.js`'e
// taşındı (Madde 251 — LazyFetch entegrasyonu bu dosyayı 400 satır
// sınırının üstüne çıkardı); burada yalnızca sunucu açılışında BİR KEZ
// çağrılan genel altyapı init'i kalıyor (TMDB'ye özel değil — L7'de Trakt
// da aynı `paths.js`'i paylaşacak).
const { initLazyFetchPaths } = require('./server/lazyfetch/paths');
// L6 — süpürücü zamanlayıcısı. Kendi içinde "cache kapalıysa hiç kurulma"
// kontrolü var, burada koşul yazmaya gerek yok.
const { startSweeperSchedule } = require('./server/lazyfetch/sweeper');
// A2 — Katalog Arşivi. LazyFetch'ten AYRI bir sistem (cache ≠ arşiv) ve
// AYRI bir hata alanı: arşiv açılamazsa önbellek etkilenmez, sunucu da
// çökmez (`server/archive/db.js` asla throw etmez). Arşive yazma kancası
// `orchestrator.js`'te; burada yalnızca açılışta durumu görünür kılıyoruz.
const { initArchive } = require('./server/archive/db');
// A2.5 — arşiv gece yedeği. 2026-09-02'de SSD `EIO` verip arşiv birkaç saat
// erişilemez kaldı ve tek bir kopyası yoktu (`backup.js` başlığı).
const { startBackupSchedule } = require('./server/archive/backup');
// A3/2 — arşiv backfill'inin gece turu. Kapsam %100'e ELLE çıkarıldı
// (Madde 288) ama bu bir fotoğraftı: kullanıcılar yeni yapım işaretledikçe
// düşer. Bu zamanlayıcı olmadan A4'ün dayandığı kapsam sayısı bayatlar.
const { startBackfillSchedule } = require('./server/archive/backfillSchedule');
// Faz T · T0.3 — katalog kimlik aynası (Pi → Worker → Supabase). Kullanıcı
// verisi `kaymak_id` ile bağlanacak ve Supabase o kimliği ÇÖZEBİLMELİ.
const { startMirrorSchedule } = require('./server/archive/mirrorSchedule');

// 🔴 §C22: arsivin "bir sey kayboldu mu?" organi. 2026-09-14'te `external_ids`ten
// bir satir kayboldu ve bunu BIR GUN SONRA, tesaduffen fark edebildik —
// kanit da koddan degil gece yedeklerinden cikti. Ayrinti `sayac.js` basligi.
const { startSayacSchedule } = require('./server/archive/sayac');

const app = express();

// ⚠️ ESKİDEN `cors()` idi — yani `Access-Control-Allow-Origin: *`. Artık
// yalnızca kaymaktv.com (ve geliştirmede localhost/exp://) kaynaklı tarayıcı
// istekleri CORS başlığı alır. Native istekler `Origin` göndermediği için
// bundan ETKİLENMEZ (bkz. server/security.js).
app.use(corsMiddleware);
// PERF (HISTORY Madde 235, "Pi'ye compression middleware"): etkisi sınırlı —
// Cloudflare zaten kullanıcıya brotli/zstd ile sıkıştırıyor, bu yalnızca
// cache MISS'te Pi→Cloudflare hattını rahatlatır. Düşük öncelik olarak
// kayda geçmişti, düşük risk olduğu için de eklendi.
app.use(compression());
// 🔴 Genel gövde ayrıştırıcısından ÖNCE: köprünün gövdesi Trakt anahtarı taşır, bozuk gövdede varsayılan hata
// yolu gövdeden parça yazardı. Kendi ayrıştırıcısı ve hata yanıtı var (`server/traktKopru.js` madde 5).
app.use('/api/trakt-kopru', require('./server/traktKopru'));
app.use(express.json());

// `/api/trakt-proxy`'nin dört handler'ı da (GET/POST/DELETE/PUT) aynı kapıdan
// geçer: önce dakikalık istek limiti, sonra Trakt uç noktası beyaz listesi.
// Handler tanımlarından ÖNCE bağlanması zorunlu.
app.use('/api/trakt-proxy', traktProxyLimiter, traktProxyGuard);

// ==========================================
// BAŞLANGIÇ ORTAM DEĞİŞKENİ KONTROLÜ
// Eksik/yanlış .env sessizce 500'e düşmesin, terminalde hemen görünsün.
// ==========================================
const REQUIRED_ENV_VARS = ['TRAKT_CLIENT_SECRET', 'EXPO_PUBLIC_TRAKT_CLIENT_ID'];
const missingEnvVars = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
if (missingEnvVars.length > 0) {
  console.warn('==========================================');
  console.warn('⚠️  UYARI: Eksik ortam değişkenleri tespit edildi:');
  missingEnvVars.forEach((key) => console.warn(`   - ${key}`));
  console.warn(`   .env dosyası bu makinede (${__dirname}) mevcut mu ve doğru mu kontrol edin.`);
  console.warn('   /api/trakt istekleri bu değişkenler ayarlanana kadar 500 dönecektir.');
  console.warn('==========================================');
}

// Sunucu açılışında BİR KEZ çağrılır — `paths.js`'in kendi lazy-init'i zaten
// ilk istekte otomatik tetiklenirdi, ama o zaman "LazyFetch etkin mi"
// logunu görmek için ilk TMDB isteğini beklemek gerekirdi. Burada erken
// çağırmak yalnızca operasyonel görünürlük için — davranışı değiştirmez.
initLazyFetchPaths();
// Erken çağrı yalnızca operasyonel görünürlük için: olmasaydı arşivin
// durumu ilk yazım denemesine kadar log'a düşmezdi (`isArchiveEnabled`
// zaten tembel başlatıyor). Davranışı değiştirmez.
initArchive();
// 🔴 GECE ZAMANLAYICILARI tek kapıdan (`GECE_ISLERI`, taşıma D1): yalnız TAM `'0'` hiçbirini
// kurmaz (taşıma provası — gerekçe `server/geceIsleri.js`); yoksa beşi de bugünkü sırayla kurulur.
// SIRA ÖNEMLİ DEĞİL (hepsi yalnızca zamanlayıcı kurar, iş yapmaz) ama PENCERELER önemli ve
// çakışmıyor: backfill 02-04, süpürücü 04-06, yedek 05-07, AYNA 07-09, sayaç 09-11. Gerekçesi
// `backfillSchedule.js` ve `mirrorSchedule.js` başlıklarında.
// Ayna backfill'den SONRA: gecenin backfill'i 04:00'te biter, ayna 07:00'de onu da alır — yeni
// veri AYNI SABAH aynalanır (T0'ın "ayna gecikmesi < 24 saat" ölçütü). Sayaç hepsinden SONRA:
// gecenin tüm yazmaları bittikten sonraki sayı anlamlı olan.
require('./server/geceIsleri').geceIsleriniBaslat({
  baslaticilar: [
    ['supurucu', startSweeperSchedule],
    ['yedek', startBackupSchedule],
    ['backfill', startBackfillSchedule],
    ['ayna', startMirrorSchedule],
    ['sayac', startSayacSchedule],
  ],
});
require('./server/radar').radariBaslat();
require('./server/bildirim').motoruBaslat();
require('./server/supabaseIsitma').startSupabaseIsitma(); // HIZ-02: soğuk Supabase bağlantısı

// ==========================================
// TMDB PROXY ENDPOINT — server/tmdbProxy.js'e taşındı (Madde 251, 400 satır
// sınırı). Davranış BİREBİR aynı, yalnızca dosya değişti.
// ==========================================
app.use('/api/tmdb', require('./server/tmdbProxy'));

// Trakt katalog geçidi (L7). ⚠️ `/api/trakt-proxy` ile KARIŞTIRILMAMALI —
// zıt güvenlik sözleşmeleri; gerekçe: server/traktCatalog.js başlığı.
app.use('/api/trakt-catalog', require('./server/traktCatalog'));

// Worker'ın sırlı iç kapısı: §C30 eksikte çekme. (Trakt köprüsü yukarıda, `express.json()`'dan önce.)
app.use('/api/katalog-cek', require('./server/katalogCek'));

// K8 (M531) — LazyFetch + arşiv sağlık ucu (salt okuma, sırsız; gerekçe dosya başlığında).
app.use('/api/health', require('./server/saglik'));

// K1(b) (M532) — TMDB afişi yoksa arşivdeki Trakt afiş adresi (salt okuma, ağa çıkmaz).
app.use('/api/afis-yedek', require('./server/afisYedek'));

const { paylasimRouter } = require('./server/paylasim/router');
app.use('/api/paylasim', paylasimRouter({
    afisDizini: process.env.OG_AFIS_DIZINI || path.join(require('node:os').tmpdir(), 'kaymaktv-og'),
    ogSir: process.env.OG_ORIGIN_KEY,
}));

// Trakt köprü yolları (GET/POST/DELETE/PUT + OAuth): `server/traktProxyYollari.js`.
require('./server/traktProxyYollari')(app, { traktAuthLimiter, redirectUriGuard });

// G-09a · ZORUNLU CSP (Report-Only'den geçiş). Kaynaklar dist paketi, istemci
// kodu ve canlı misafir gezintisindeki ihlal envanterinden çıkarıldı.
// - script-src: satır içi script YOK (index.html yalnız entry paketini yükler);
//   'unsafe-inline' / 'unsafe-eval' bilerek yok. static.cloudflareinsights.com:
//   Cloudflare kenarı Web Analytics beacon'ını her HTML yanıtına enjekte ediyor
//   (canlıdaki tek ihlal); veriyi aynı origin'e (/cdn-cgi/rum) yollar.
// - style-src 'unsafe-inline': Expo/RN Web stilleri çalışma anında <style> ve
//   style="" olarak basar; index.html'de de expo-reset <style> bloğu var.
// - img-src *.trakt.tv: TMDB afişi yoksa Trakt CDN yedeği (services/afisYedek.ts)
//   ve Trakt avatarları; secure.gravatar.com: Trakt'ın varsayılan avatar adresi;
//   *.googleusercontent.com: Google profil fotoğrafı. Yerel fontlar aynı origin.
const CSP_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self' https://accounts.google.com/gsi/client https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "frame-src 'self' https://accounts.google.com/gsi/",
  [
    "img-src 'self' data: https://image.tmdb.org https://img.youtube.com https://flagcdn.com",
    'https://*.googleusercontent.com https://*.trakt.tv https://secure.gravatar.com',
  ].join(' '),
  "font-src 'self'",
  [
    "connect-src 'self' https://kaymaktv.com https://api.trakt.tv",
    'https://accounts.google.com/gsi/ https://kaymaktv-feedback-worker.kaymaktv-feedback.workers.dev',
    'https://omgjrsgginbiwyndvlxo.supabase.co wss://omgjrsgginbiwyndvlxo.supabase.co',
  ].join(' '),
].join('; ');

function setWebSecurityHeaders(res) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Strict-Transport-Security': 'max-age=15552000',
    'Content-Security-Policy': CSP_POLICY,
  });
}

// ==========================================
// ANDROID APP LINKS (2.6.5 madde 6)
// ==========================================
// Paylaşım bağlantıları (`/show|movie|episode|activity/…`) uygulamada açılsın
// diye Android bu dosyayı doğrular (app.json intentFilters, autoVerify).
// `express.static` noktalı klasörleri (`.well-known`) varsayılan olarak yok
// sayar → eskiden SPA `index.html` dönüyordu ve doğrulama düşüyordu.
// Parmak izi: yayın APK'sının imzası (EAS keystore), apksigner ile ölçüldü.
app.get('/.well-known/assetlinks.json', (req, res) => {
  setWebSecurityHeaders(res);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/json').sendFile(path.join(__dirname, 'server', 'assetlinks.json'));
});

// ==========================================
// STATIC FILES & SPA FALLBACK
// ==========================================
function isWebRequest(req) {
  return (req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api/');
}

// Dosya yanıtları, dizin yönlendirmeleri ve SPA gezinmeleri aynı başlıkları alır.
app.use((req, res, next) => {
  if (isWebRequest(req)) setWebSecurityHeaders(res);
  next();
});

app.get('/indir', require('./server/indirYonlendir'));

app.use(express.static(path.join(__dirname, 'dist'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html')) {
      // index.html asla önbelleğe alınmamalı, her zaman sunucuya sorulmalı
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else {
      // JS, CSS, resim gibi statik dosyalar kalıcı olarak önbelleğe alınabilir (1 yıl)
      // Çünkü Expo isimlerine hash ekliyor (entry-123.js gibi), değişirse yeni dosya istenir.
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

app.use((req, res) => {
  // ⚠️ KRİTİK (bkz. docs/HISTORY.md Madde 132): Bu fallback ESKİDEN metoda ve
  // yola BAKMADAN her isteğe `200 + index.html` döndürüyordu. Sonucu gerçek ve
  // sinsi bir hataydı: sunucuda karşılığı olmayan bir API isteği (ör. henüz
  // deploy edilmemiş `PUT /api/trakt-proxy`) hata DEĞİL, BAŞARI olarak
  // dönüyordu — axios 2xx gördüğü için istemci "kaydedildi" sanıyor, oysa
  // istek Trakt'a hiç ulaşmamış oluyordu. Kullanıcı "profil açıklamam
  // kaydedilmiyor ama hata da vermiyor" diye bildirdi; kök neden buydu.
  //
  // Artık SPA fallback YALNIZCA gerçek sayfa gezinmelerine (GET/HEAD) hizmet
  // eder ve `/api/*` altındaki hiçbir yolu ASLA yutmaz — eşleşmeyen her API
  // isteği dürüstçe JSON 404 döner (docs/AI_RULES.md § sessiz başarısızlık yasak).
  if (!isWebRequest(req)) {
    return res.status(404).json({
      error: 'Not Found',
      details: `${req.method} ${req.path} bu sunucuda tanımlı değil.`,
    });
  }

  // SPA Fallback (örneğin /settings adresine direkt gidildiğinde)
  // index.html gönderilirken aynı önbellek kuralları geçerli olmalı
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

// ==========================================
// START SERVER
// ==========================================
// `HOST` yoksa tüm arayüzler (bugünkü davranış); GNL-SERVER'da `127.0.0.1` (taşıma D2, `server/dinleme.js`).
const { dinlemeAyari, adresMetni } = require('./server/dinleme');
const dinleme = dinlemeAyari();
const sunucu = app.listen(dinleme.port, dinleme.host, () => {
  console.log(`==========================================`);
  console.log(`🚀 Kaymak Server is running on ${adresMetni(sunucu.address())}`);
  console.log(`🌐 Local URL: http://${dinleme.host || 'localhost'}:${sunucu.address().port}`);
  logSecurityMode();
  console.log(`==========================================`);
});

// ==========================================
// 🆕 DÜZGÜN KAPANIŞ — Paket E (M558 · dış denetim O-10)
// ==========================================
// Servis sık yeniden başlatılıyor (`kaymakbaslat`, `Restart=always`) ve eskiden SIGTERM'de arşiv
// kuyruğundaki yazımlar ve açık işlem sessizce kayboluyordu. Artık: yeni bağlantı alma → arşiv kuyruğunu
// ve yazım zincirini en çok 8 sn boşalt → bağlantıyı kapat (WAL işlenir) → çık. Anlık aktarımın
// bekleyenleri gece aynasıyla zaten taşınır (zaman damgası) — yalnız sayısı loglanır.
let kapaniyor = false;
async function duzgunKapan(sinyal) {
  if (kapaniyor) return;
  kapaniyor = true;
  const { archiveQueue } = require('./server/archive/queue');
  const { anlikAktarim } = require('./server/archive/anlikAktarim');
  const { yazimlarBitsin, closeArchive } = require('./server/archive/db');
  const bas = Date.now();
  console.log(`[Kapanis] ${sinyal} — yeni istek alinmiyor; arsiv kuyrugu bosaltiliyor (kuyruk ${archiveQueue.getStats().bekleyen}, anlik aktarim ${anlikAktarim.getStats().bekleyen}).`);
  try { sunucu.close(); } catch (_) { /* zaten kapali */ }
  const sinir = new Promise((r) => { const t = setTimeout(r, 8000); if (t.unref) t.unref(); });
  const radarBitti = require('./server/radar').radariDurdur();
  const motorBitti = require('./server/bildirim').motoruDurdur();
  const bosalt = () => archiveQueue.drain().then(() => yazimlarBitsin());
  await Promise.race([Promise.all([radarBitti, motorBitti, bosalt()]).then(bosalt), sinir]);
  const kalan = archiveQueue.getStats().bekleyen;
  try { closeArchive(); } catch (_) { /* kapanırken hata çıkışı engellemez */ }
  console.log(`[Kapanis] tamam (${Date.now() - bas} ms${kalan ? `, ${kalan} yazim YETISMEDI` : ''}).`);
  process.exit(0);
}
process.on('SIGTERM', () => { duzgunKapan('SIGTERM'); });
process.on('SIGINT', () => { duzgunKapan('SIGINT'); });
