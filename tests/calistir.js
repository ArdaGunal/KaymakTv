#!/usr/bin/env node
// ==========================================================================
// TEST KOŞUCUSU — `npm test`
// ==========================================================================
// 🔴 HER TEST DOSYASI KENDİ SÜRECİNDE ÇALIŞIR. Bu bir tercih değil,
// ZORUNLULUK: `circuitBreaker`, `tokenBucket`, `memoryCache`, `refreshQueue`,
// `paths` (LazyFetch) ve `db` (arşiv) modül seviyesinde SINGLETON — bu
// bilinçli bir tasarım, orchestrator.js ve db.js başlıklarında yazılı.
// Takımları tek süreçte çalıştırmak şu hataları üretirdi:
//   • L4'te AÇILAN devre, L7 testlerinde hâlâ açık kalır → yanlış "kaldı"
//   • L4'te tüketilen token'lar sonraki takımın kotasını çalar
//   • `paths.js`/`db.js` ilk kökü önbelleklediği için ikinci takım
//     birincinin (silinmiş) geçici köküne yazmaya çalışır
// Alt süreç ayrımı bu sızıntıların HEPSİNİ yapısal olarak imkânsız kılar.
//
// 🔴 HİÇBİR AĞ İSTEĞİ YAPILMAZ, GERÇEK SSD'YE DOKUNULMAZ. Her takım kendi
// geçici kökünü açar (`yardimci.js`), telemetri susturulur. Testler Pi'de
// canlı sunucu çalışırken de güvenle koşturulabilir.
//
// Kullanım:
//   npm test                    tüm takımlar
//   npm run test:lazyfetch      yalnızca LazyFetch (L1-L7+)
//   npm run test:arsiv          yalnızca arşiv (A1+)
//   node tests/calistir.js katalog     tek takım (ad parçası yeter)

const path = require('path');
const { spawnSync } = require('child_process');

// 🔴 KLASÖR AYRIMI KASITLI: `lazyfetch/` ve `arsiv/` iki AYRI sistemdir
// (01_MIMARI.md "cache ≠ arşiv"). Testlerin de aynı sınırı göstermesi,
// birinin kuralının diğerine sızmasını zorlaştırır.
const TAKIMLAR = [
  { ad: 'radar-akis', grup: 'radar', dosya: 'radar/akis.test.js', aciklama: 'Sayfalama, imlec, kesisim, telafi ve kapilar' },
  { ad: 'radar-denetim', grup: 'radar', dosya: 'radar/denetim.test.js', aciklama: 'Ayna, toparlanma ve kuyruk regresyonlari' },
  { ad: 'radar-bolum-sirasi', grup: 'radar', dosya: 'radar/bolum-sirasi.test.js', aciklama: 'Sezon sirasi duzelince takvim, bildirim ve deneme araligi' },
  { ad: 'radar-takvim', grup: 'radar', dosya: 'radar/takvim.test.js', aciklama: 'Kaynak birlesimi, revizyon, ayna ve giden kutusu' },
  { ad: 'radar-ayna-bildirimi', grup: 'radar', dosya: 'radar/ayna-bildirimi.test.js', aciklama: 'Katalog onayi, ayna bildirimi kapilari ve yeniden deneme' },
  { ad: 'motor-kurallar', grup: 'motor', dosya: 'bildirimler/motor-kurallar.test.js', aciklama: 'K-52 zamanlama, gruplama, tercihler ve sablonlar' },
  { ad: 'sablon-sql', grup: 'motor', dosya: 'bildirimler/sablon-sql.test.mjs', aciklama: '099b ve 103: 120 sablon metni taslakla birebir' },
  { ad: 'motor-akis', grup: 'motor', dosya: 'bildirimler/motor-akis.test.js', aciklama: 'GNL kapilari, Worker sozlesmesi ve idempotent teslim' },
  { ad: 'motor-soguma', grup: 'motor', dosya: 'bildirimler/motor-soguma.test.js', aciklama: 'AC-KALMA: kullanici basina yazma sogumasi, kismi sayac, uyari ve saglik (kimliksiz)' },
  { ad: 'motor-tek-okuma', grup: 'motor', dosya: 'bildirimler/motor-tek-okuma.test.js', aciklama: 'AC-KALMA: dusen plan sayfasi limit=1 ile, 10 sn istek / 10 sn grup / turda 2 grup / 5 dk butce' },
  { ad: 'cekirdek', grup: 'lazyfetch', dosya: 'lazyfetch/cekirdek.test.js', aciklama: 'L1-L5: disk, tek-ucus, disiplin, SWR' },
  { ad: 'kopru', grup: 'lazyfetch', dosya: 'lazyfetch/trakt-koprusu.test.js', aciklama: 'M414: trakt-proxy beyaz listesi (arama acik, kapsam dar)' },
  { ad: 'supurucu', grup: 'lazyfetch', dosya: 'lazyfetch/supurucu.test.js', aciklama: 'L6: yalnizca cache/ silinir' },
  { ad: 'saglik', grup: 'lazyfetch', dosya: 'lazyfetch/saglik.test.js', aciklama: 'K8/M531: /api/health salt okuma, sirsiz, durumu degistirmez' },
  { ad: 'trend-arama', grup: 'lazyfetch', dosya: 'lazyfetch/trend-arama.test.js', aciklama: 'K5/M533: trend+arama onbellekten, kova doluysa dogrudan, Trakt cokunce arsivden yerel arama' },
  { ad: 'denetim-lazyfetch', grup: 'lazyfetch', dosya: 'lazyfetch/denetim-regresyon.test.js', aciklama: 'M548/M550: dis denetim R9 (HALF_OPEN bekcisi), sure sinirlari, K2, K4, parametre suzgeci' },
  { ad: 'katalog', grup: 'lazyfetch', dosya: 'lazyfetch/katalog-gecidi.test.js', aciklama: 'L7/L7+: beyaz liste, no-store, denetci' },
  { ad: 'tmdb-izin', grup: 'lazyfetch', dosya: 'lazyfetch/tmdb-izin-listesi.test.js', aciklama: 'G-11: /api/tmdb yol + parametre izin listesi (400), anahtar ayrac kacisi, TMDB anahtar surumu 2' },
  { ad: 'sema', grup: 'arsiv', dosya: 'arsiv/sema.test.js', aciklama: 'A1: sema, kimlik cozumleme, payload' },
  { ad: 'dizi-durumu', grup: 'arsiv', dosya: 'arsiv/dizi-durumu.test.js', aciklama: 'K-54: kaynak onceligi, GNL arşivi, katalog aynasi ve Radar backfill' },
  { ad: 'goc', grup: 'arsiv', dosya: 'arsiv/goc.test.js', aciklama: 'A1: sema gocu v1 -> v2 -> v3 (C16)' },
  { ad: 'sayac', grup: 'arsiv', dosya: 'arsiv/sayac.test.js', aciklama: 'A2.6: gecelik satir sayimi, dusus alarmi (C22)' },
  { ad: 'sezon-sirasi', grup: 'arsiv', dosya: 'arsiv/sezon-sirasi.test.js', aciklama: 'Trakt sezonu yeniden siralayinca numaralar duzelir' },
  { ad: 'yazici', grup: 'arsiv', dosya: 'arsiv/yazici.test.js', aciklama: 'A2: hiyerarsi acma, tek transaction, rollback' },
  { ad: 'kuyruk', grup: 'arsiv', dosya: 'arsiv/kuyruk.test.js', aciklama: 'A2: kuyruk, eszamanlilik-1, orchestrator kancasi' },
  { ad: 'aktarim', grup: 'arsiv', dosya: 'arsiv/aktarim.test.js', aciklama: 'A3/1: cache -> arsiv aktarimi (sifir ag istegi)' },
  { ad: 'yedek', grup: 'arsiv', dosya: 'arsiv/yedek.test.js', aciklama: 'A2.5: gece yedegi, ayni-disk reddi, kopya dondurme' },
  { ad: 'backfill-cokus', grup: 'arsiv', dosya: 'arsiv/backfill-cokus.test.js', aciklama: 'GNL gece turu kalici deneme ve cokus korumasi' },
  { ad: 'backfill-kaynak', grup: 'arsiv', dosya: 'arsiv/backfill-kaynak.test.js', aciklama: 'GNL Worker talebi, sayfalama ve hata atomikligi' },
  { ad: 'backfill-tamamlama', grup: 'arsiv', dosya: 'arsiv/backfill-tamamlama.test.js', aciklama: 'Arsiv tamamlama, fren ve tazelik' },
  { ad: 'tamamlama', grup: 'arsiv', dosya: 'arsiv/tamamlama.test.js', aciklama: 'A3/2: hedefler, eksik tespiti, defter ve gece kapisi' },
  { ad: 'tutarlilik', grup: 'arsiv', dosya: 'arsiv/tutarlilik.test.js', aciklama: 'Parca A+C+E: ozet > sezon listesi kilidi (3 koruma), akilli sure (yayin + 6 sa), kaynak hatasinda tur iptali, sira celiski -> akis -> en eski' },
  { ad: 'geridusus', grup: 'arsiv', dosya: 'arsiv/geri-dusus.test.js', aciklama: 'A4: saglayici cokunce arsive gerileme (karar A5)' },
  { ad: 'aktarim-tmdb', grup: 'arsiv', dosya: 'arsiv/aktarim-tmdb.test.js', aciklama: 'M534: arsiv-aktar --yalniz-tmdb (dil/esleme/tazelik kapilari, Trakt a dokunmaz)' },
  { ad: 'tmdb-arsiv', grup: 'arsiv', dosya: 'arsiv/tmdb-arsiv.test.js', aciklama: 'K4/M532: TMDB kunyesi arsive (yalniz Trakt eslemeli yapima), geri dusus, anlik aktarim yok' },
  { ad: 'ayna', grup: 'arsiv', dosya: 'arsiv/ayna.test.js', aciklama: 'C30: ayna satir bicimi + tekil aktarim esitligi' },
  { ad: 'baslik-ayna', grup: 'arsiv', dosya: 'arsiv/baslik.test.js', aciklama: 'BASLIK Adim 3: ozgun dil/ad, ceviri elemesi, ilk dolum, TMDB tazelenince ayna' },
  { ad: 'anlik', grup: 'arsiv', dosya: 'arsiv/anlik-aktarim.test.js', aciklama: 'C30: anlik aktarim kuyrugu, eksikte cekme, kapi' },
  { ad: 'denetim-arsiv', grup: 'arsiv', dosya: 'arsiv/denetim-regresyon.test.js', aciklama: 'M549/M550: dis denetim R1-R6 (kimlik birlesmesi, kanonik sorgu, tazelik, slug koku, tur kapisi)' },
  { ad: 'tmdb-tekil', grup: 'arsiv', dosya: 'arsiv/tmdb-tekil.test.js', aciklama: 'Trakt sezon ve bolumlerinde tek etkin TMDB kimligi, yedek sinamasi' },
  { ad: 'paket-de', grup: 'arsiv', dosya: 'arsiv/paket-de-regresyon.test.js', aciklama: 'M558: dis denetim R7 (sizma) + R8 (yedek) + O-2/O-4/O-10 + D-1/D-9 (once KALDI, sonra GECTI)' },
  { ad: 'ayna-zamanlayici', grup: 'arsiv', dosya: 'arsiv/ayna-zamanlayici.test.js', aciklama: 'M555: dusen ayna turu ayni sabah yeniden denenir (gunde en cok 3), yeniden baslatma sayimi korur' },
  { ad: 'kimlik-onarim', grup: 'arsiv', dosya: 'arsiv/kimlik-onarim.test.js', aciklama: 'M552: A3 onarim araci — G1/G1s/G2/G3/G5, veri kaybi yok, tekrar kosuda is yok, hata -> ROLLBACK' },
  // 029 (2026-11-12): yedek saklama, haftalik LazyFetch tar'i, geri yukleme sinamasi — `server/yedek/`.
  { ad: 'yedek-saklama', grup: 'yedek', dosya: 'yedek/saklama.test.js', aciklama: '029: gunluk 7 + haftalik 4 + aylik 4, 120 gun; yas addan, yabanci dosyaya dokunmaz' },
  { ad: 'yedek-lazyfetch', grup: 'yedek', dosya: 'yedek/lazyfetch-yedek.test.js', aciklama: '029: haftalik tar + sha256, tar -xf ile birebir, yarim dosya yedek sayilmaz, ayni disk reddi' },
  { ad: 'yedek-sinama', grup: 'yedek', dosya: 'yedek/sinama.test.js', aciklama: '029: geri yukleme sinamasi (butunluk, sayilar, coklu-aktif), sabah ek isleri, saglik ozeti' },
  { ad: 'bildirim-gocu', grup: 'bildirimler', dosya: 'bildirimler/istemci-gocu.test.mjs', aciklama: 'Yerel goc, yetenek kapisi ve kayit bilgileri' },
  { ad: 'bildirim-kutu', grup: 'bildirimler', dosya: 'bildirimler/istemci-kutu.test.mjs', aciklama: 'Sunucu kutusu, imlec, okundu, silme ve tercihler' },
  { ad: 'bildirim-izin-rota', grup: 'bildirimler', dosya: 'bildirimler/istemci-izin-rota.test.mjs', aciklama: 'Izin karti, izinli rotalar ve yorum odagi' },
  { ad: 'push-k8', grup: 'bildirimler', dosya: 'bildirimler/push-k8.test.mjs', aciklama: 'K8: kurulum kimligi, cevrimdisi cikis ve bekleyen baglar' },
  // DORDUNCU GRUP: arayuz — istemci bilesenlerinin SAF karar katmani ve
  // kaynak denetimleri (bildirimler/ ile ayni `.mjs` + TS soyma yolu).
  { ad: 'avatar', grup: 'arayuz', dosya: 'arayuz/avatar.test.mjs', aciklama: 'T4: bas harf, deterministik renk, kopya avatar denetimi' },
  { ad: 'moderasyon-istemci', grup: 'arayuz', dosya: 'arayuz/moderasyon-istemci.test.mjs', aciklama: 'Moderasyon Faz 6: gorunurluk yeniden dogrulamasi (MD06), 403 hesap_kapali kutusu, inceleme spoiler yaniti' },
  { ad: 'trakt-yorum-yok', grup: 'arayuz', dosya: 'arayuz/trakt-yorum-yok.test.mjs', aciklama: 'TRAKT-YORUM-KALDIR: Trakt yorum katmani istemciden silindi, KaymakTV yorum/inceleme dallari duruyor' },
  { ad: 'import', grup: 'arayuz', dosya: 'arayuz/traktImport.test.mjs', aciklama: 'T5.4: hata siniflandirmasi, geri cekilme, ilerleme yuzdesi' },
  { ad: 'profil', grup: 'arayuz', dosya: 'arayuz/profilIstatistik.test.mjs', aciklama: 'C17 + 2.6.8 ISTAT-01/02: yerel istatistik, ag ice aktarimi yok, ozet kutulari' },
  { ad: 'gorunen-ad', grup: 'arayuz', dosya: 'arayuz/gorunen-ad.test.mjs', aciklama: '1.0.1 Dal 1: gorunen ad kurali uc katmanda ayni (istemci + Worker vektorleri, 080 deseni, sizinti degismezi)' },
  { ad: 'isim-davranis', grup: 'arayuz', dosya: 'arayuz/isim-davranis.test.mjs', aciklama: '1.0.1 Dal 1 denetim: oneri yalniz guncel girdi+oturuma ait (bayat oneri yok), gorunen ad penceresi gorunmezle adi silmez (hook davranisi, sahte zaman + kontrollu ag)' },
  { ad: 'ayar-okunamadi', grup: 'arayuz', dosya: 'arayuz/ayar-okunamadi.test.mjs', aciklama: 'Okunamayan ayar varsayilan degeriyle gosterilmez, baglanti gelince yeniden okunur' },
  { ad: 'ilk-takip', grup: 'arayuz', dosya: 'arayuz/ilk-takip.test.mjs', aciklama: 'Ilk takip notu hesap basina bir kez; tek dolu bolum acilir, kullanici tercihi korunur' },
  { ad: 'puan-sozlesmesi', grup: 'arayuz', dosya: 'arayuz/puan-sozlesmesi.test.mjs', aciklama: 'v1.0.4: bolum puani dizi + sezon + bolum ile gider, tek yazim kapisi, hata / art arda puan / hesap degisimi, Bitirdin paneli' },
  { ad: 'akis-bos', grup: 'arayuz', dosya: 'arayuz/akis-bos.test.mjs', aciklama: 'v1.0.4 Akis bos hali: kimseyi takip etmeyene davet, Topluluga gecis, okunurken iddia yok' },
  { ad: 'puan-esitleme', grup: 'arayuz', dosya: 'arayuz/puan-esitleme.test.mjs', aciklama: 'v1.0.4: suren esitleme yeni puani ezmez; dusen yazim sunucu puanina doner, magaza ve disk ayni, hesap degisimi' },
  { ad: 'oz-denetim', grup: 'arayuz', dosya: 'arayuz/oz-denetim.test.mjs', aciklama: 'v1.0.4 oz-denetim: takipci ekrani kimligi, cift basma, engel bilgisi beklenir, web rotasi tek istek, okunamadi metinleri' },
  { ad: 'inceleme-sayfasi', grup: 'arayuz', dosya: 'arayuz/inceleme-sayfasi.test.mjs', aciklama: 'v1.0.4 «Tumunu gor» sayfasi: sayfa sayfa okuma, siralama, kendi incelemem, baglantiyla gelinen' },
  { ad: 'inceleme-bolumu', grup: 'arayuz', dosya: 'arayuz/inceleme-bolumu.test.mjs', aciklama: 'v1.0.4 mobil inceleme bolumu: puan ve gizliligi, ilk uc kart, yanit donusu, misafir, okunmadan yazma yok' },
  { ad: 'baskasinin-profili', grup: 'arayuz', dosya: 'arayuz/baskasinin-profili.test.mjs', aciklama: 'v1.0.4: Ozet/Aktiviteler/Izledikleri, ortak yapim hesabi, gizlilik ve sessiz tazeleme' },
  { ad: 'kaydirmali-sekmeler', grup: 'arayuz', dosya: 'arayuz/kaydirmali-sekmeler.test.mjs', aciklama: 'v1.0.4: seciciye art arda basma, parmakla kaydirma, yutulan dokunus' },
  { ad: 'profil-basligi', grup: 'arayuz', dosya: 'arayuz/profil-basligi.test.mjs', aciklama: '1.0.1 Dal 2: profil basligi sade (ad tekrari yok, @ad dokununca kopyalanir, paylas eylem dugmesi yaninda, Kaymak ID Profilim de)' },
  { ad: 'ad-yuzeyleri', grup: 'arayuz', dosya: 'arayuz/ad-yuzeyleri.test.mjs', aciklama: '1.0.1 Dal 2: gorunen ad akis/yorum/ag/arama/bildirimde profil basligiyla ayni kural; 083 yalniz display_name' },
  { ad: 'isaret', grup: 'arayuz', dosya: 'arayuz/isaretlemeBekleme.test.mjs', aciklama: 'M439: disk ACK oncesi yesil yok, cift dokunus kilidi' },
  { ad: 'arama', grup: 'arayuz', dosya: 'arayuz/arama.test.mjs', aciklama: 'M415: Kesfet aramasi 1 harften baslar' },
  { ad: 'ekran-kilit-detay', grup: 'arayuz', dosya: 'arayuz/ekran-kilit-detay.test.mjs', aciklama: 'Detay parcalari, onbellek ve okuma suresi' },
  { ad: 'duyurulan-sezon', grup: 'arayuz', dosya: 'arayuz/duyurulan-sezon.test.mjs', aciklama: 'U3: duyurulan sezon, isaretleme ve ilerleme' },
  { ad: 'icerik-dili', grup: 'arayuz', dosya: 'arayuz/icerik-dili.test.mjs', aciklama: 'U4: dil degisimi, detay ve afis onbellegi' },
  { ad: 'ekran-kilit-kesfet', grup: 'arayuz', dosya: 'arayuz/ekran-kilit-kesfet.test.mjs', aciklama: 'Kesfet sekmelerinin bagimsiz yuklenmesi' },
  { ad: 'ekran-kilit-gizlilik', grup: 'arayuz', dosya: 'arayuz/ekran-kilit-gizlilik.test.mjs', aciklama: 'Gizlilik yazma sonucu ve kimlik belgesi govde suresi' },
  { ad: 'film', grup: 'arayuz', dosya: 'arayuz/film-izleme.test.mjs', aciklama: 'M417: listede olmayan film isaretlenince ekranda gorunur' },
  { ad: 'atlanan', grup: 'arayuz', dosya: 'arayuz/atlanan-bolumler.test.mjs', aciklama: 'M418/M419: atlanan bolum hesabi + denetim duzeltmeleri' },
  { ad: 'plan', grup: 'arayuz', dosya: 'arayuz/isaretleme-plani.test.mjs', aciklama: 'M421: cok sezonlu plan + isaretleme denetimi onarimlari' },
  { ad: 'ilerleme', grup: 'arayuz', dosya: 'arayuz/ilerleme-kurallari.test.mjs', aciklama: 'M422: yuzde/siradaki bolum kurallari + iyimser iskelet' },
  { ad: 'istek', grup: 'arayuz', dosya: 'arayuz/takip-istegi.test.mjs', aciklama: 'M424: ret satiri siler (sessiz duvar kalkti) + 059' },
  { ad: 'takip-profil', grup: 'arayuz', dosya: 'arayuz/takip-profil.test.mjs', aciklama: 'M438: taze profil/graf yarisi + geri cekme diyalogu' },
  { ad: 'watched-outbox', grup: 'arayuz', dosya: 'arayuz/watched-outbox.test.mjs', aciklama: 'M439: kalici ACK, kill/replay, hesap izolasyonu, Trakt dedup' },
  { ad: 'watched-visibility', grup: 'arayuz', dosya: 'arayuz/watched-visibility.test.mjs', aciklama: 'M441: gecici kart kaybi, kanonik next, 429 boyunca gorunurluk' },
  { ad: 'trakt-ekran', grup: 'arayuz', dosya: 'arayuz/trakt-ekran.test.mjs', aciklama: 'v1.0.4 P3/P5: 429 suresi ve iptali, kilit/yetki nedeni, akis turu, bos esitleme yaniti, Karsilastir yok' },
  { ad: 'acilis-sorulari', grup: 'arayuz', dosya: 'arayuz/acilis-sorulari.test.mjs', aciklama: 'v1.0.4 P1: acilista tek soru (ad, kural, liste daveti, izin), davet hesapta, 5/15/45 sn yeniden deneme' },
  { ad: 'trakt-silme', grup: 'arayuz', dosya: 'arayuz/trakt-silme.test.mjs', aciklama: 'v1.0.4 denetim: POST yoldayken hesap degisirse Trakt silmesi yok, son izleme sunucu damgasiyla' },
  { ad: 'silme-sahibi', grup: 'arayuz', dosya: 'arayuz/silme-sahibi.test.mjs', aciklama: 'K-94: dogrudan silmeler beklenenSahip tasir, 412 de Trakt silmesi gitmez, Trakt silmesi eylemin hesabiyla' },
  { ad: 'son-izleme', grup: 'arayuz', dosya: 'arayuz/son-izleme.test.mjs', aciklama: 'K-94: son izlemeyi geri al hicbir kosulda toplu silmeye donmez, ekran sunucuyla esitlenir' },
  { ad: 'silme-sirasi', grup: 'arayuz', dosya: 'arayuz/silme-sirasi.test.mjs', aciklama: 'K-94: silme surerken eklenen isaret korunur, Trakt a silmeden sonra gider; hizli dokunus, zorla kapatma' },
  { ad: 'geri-alinan-is', grup: 'arayuz', dosya: 'arayuz/geri-alinan-is.test.mjs', aciklama: 'K-94: Trakt in reddettigi is geri almadan sonra yeniden gonderilmez; 1.0.3 kaydi' },
  { ad: 'takip-geri-gelir', grup: 'arayuz', dosya: 'arayuz/takip-geri-gelir.test.mjs', aciklama: 'K-85: son izleme kaldirilinca onceki takip geri gelir' },
  { ad: 'isaret-aktivite', grup: 'arayuz', dosya: 'arayuz/isaret-aktivite.test.mjs', aciklama: 'Isaretleme toplu ACK sonrasi yalniz acik kendi Aktivite listesi yenilenir' },
  { ad: 'kutuphane-yaniti', grup: 'arayuz', dosya: 'arayuz/kutuphane-yaniti.test.mjs', aciklama: 'v1.0.4 denetim: alani eksik yanit reddedilir, kirpilmis yanit eldeki ilerlemeyi azaltmaz' },
  { ad: 'kuyruk-seritleri', grup: 'arayuz', dosya: 'arayuz/kuyruk-seritleri.test.mjs', aciklama: 'v1.0.4 P2: once KaymakTV sonra Trakt, Kaymak belgesi, 423 1/6/24 saat, sayili 401, artan aralik, geri alma, gizleme' },
  { ad: 'hidden-outbox', grup: 'arayuz', dosya: 'arayuz/hidden-outbox.test.mjs', aciklama: 'M447: Birak/Geri Al disk ACK, kill/replay, ters niyet, hesap izolasyonu' },
  { ad: 'yazim-kapisi', grup: 'arayuz', dosya: 'arayuz/yazim-kapisi.test.mjs', aciklama: 'M575: Trakt yazimi yalniz cift yazim kapisindan, puan yalniz bizde' },
  { ad: 'liste-b1', grup: 'arayuz', dosya: 'arayuz/liste-b1.test.mjs', aciklama: 'KaymakTV listeleri, A9 uyelik, oturum ve aktarim' },
  { ad: 'liste-b0', grup: 'arayuz', dosya: 'arayuz/liste-b0.test.mjs', aciklama: 'K-58: Trakt kusak yalitimi ve Worker koleksiyonlari' },
  { ad: 'takip-geri-al', grup: 'arayuz', dosya: 'arayuz/takip-geri-al.test.mjs', aciklama: 'A2: dusen takip/favori istegi yalniz kendi yapimini geri alir (dort dal, art arda basma, esitleme, magaza = disk)' },
  { ad: 'gecmis-geri-al', grup: 'arayuz', dosya: 'arayuz/gecmis-geri-al.test.mjs', aciklama: 'Gecmisten Sil dusunce yalniz o yapim geri gelir (bes dilim, art arda silme, yeniden izleme, esitleme, magaza = disk)' },
  { ad: 'liste-bolumu', grup: 'arayuz', dosya: 'arayuz/liste-bolumu.test.mjs', aciklama: 'M722: profil liste bolumu basligi sabit Listelerim, basliga kota donmez' },
  { ad: 'liste-m722', grup: 'arayuz', dosya: 'arayuz/liste-m722.test.mjs', aciklama: 'M722: varsayilan acik, yerinde iyimser silme, duzenleme kipi, menu gizlilik, Listeye Ekle cekmecesi' },
  { ad: 'misafir-1b', grup: 'arayuz', dosya: 'arayuz/misafir-1b.test.mjs', aciklama: 'MISAFIR-1B: misafir profili ve acik listeler, kimlik yedegi Worker, oturum gecisi, gizli hesap Trakt uyarisi' },
  { ad: 'trakt-slug-kilidi', grup: 'arayuz', dosya: 'arayuz/trakt-slug-kilidi.test.mjs', aciklama: 'MISAFIR-1B I-b (K-36): istemci trakt_slug sutunu istemez' },
  { ad: 'surum-kapisi', grup: 'arayuz', dosya: 'arayuz/surum-kapisi.test.mjs', aciklama: 'M458: surum kapisi agi beklemez, onbellekten anlik karar' },
  { ad: 'surum-donus', grup: 'arayuz', dosya: 'arayuz/surum-donus.test.mjs', aciklama: 'K-71: arka plandan donus, sorgu araligi, ayar tazeleme ve guncelleme bandi' },
  { ad: 'kural-onayi', grup: 'arayuz', dosya: 'arayuz/kural-onayi.test.mjs', aciklama: 'YAYIN Adim 4a/4b: uc yasal belge iki dilde, icerik yazan her servis kural onayi kapisindan gecer' },
  { ad: 'tek-ucus', grup: 'arayuz', dosya: 'arayuz/tek-ucus.test.mjs', aciklama: 'M461: profil/graf eszamanli kopya istekleri birlesir' },
  { ad: 'bolum-plan', grup: 'arayuz', dosya: 'arayuz/bolum-sayfasi-plan.test.mjs', aciklama: 'M463/K2: bolum sayfasi oncekileri isaretle tam sezon listesiyle' },
  { ad: 'afis', grup: 'arayuz', dosya: 'arayuz/afis-onbellek.test.mjs', aciklama: 'K2/M531: gecici TMDB hatasi afisi oturum boyu "yok" diye saklamaz' },
  { ad: 'fragman', grup: 'arayuz', dosya: 'arayuz/fragman.test.mjs', aciklama: 'V104: fragman secimi (tur, dil, sezon, resmi, tarih), dil basina istek, oynatici sayfasi, web ayrimi' },
  { ad: 'sosyal-400', grup: 'arayuz', dosya: 'arayuz/sosyal-400.test.mjs', aciklama: 'C25/M541: yalniz cok_kisa kodlu 400 «cok kisa», digerleri genel' },
  { ad: 'telemetri', grup: 'arayuz', dosya: 'arayuz/telemetri.test.mjs', aciklama: 'M529/DISCORD-01: ayni hata tek kez, gecici ag hatasi Discorda gitmez, hesap silmede kurulum kimligi yenilenir' },
  { ad: 'oturum', grup: 'arayuz', dosya: 'arayuz/oturum-butunlugu.test.mjs', aciklama: 'M525: 401 korumasi, invalid_token cikisi, bayat ben, baglama oncesi uyari, Google oturumu' },
  { ad: 'google-oturum-sahip', grup: 'arayuz', dosya: 'arayuz/google-oturum-sahip.test.mjs', aciklama: 'C7 Kenar 2 + kabul 2-3: sure doldu isaretleri korur, beklenenSahip, 412 kuyrugu durdurur, iki sekme, baska hesap uyarisi' },
  { ad: 'google-oturum-giris', grup: 'arayuz', dosya: 'arayuz/google-oturum-giris.test.mjs', aciklama: 'C7 kabul 3: baska hesapla giriste once sorulur, vazgecilirse oturum yazilmaz (Google + Trakt)' },
  { ad: 'google-oturum-kenar1', grup: 'arayuz', dosya: 'arayuz/google-oturum-kenar1.test.mjs', aciklama: 'C7 Kenar 1: ayni anda iki yenileme, kayip yanit, gec yanit, diger cihazlardan cik (kilit + iz), kilitsiz tarayici' },
  { ad: 'google-oturum-sekme', grup: 'arayuz', dosya: 'arayuz/google-oturum-sekme.test.mjs', aciklama: 'Eski web sekmesi B (a)-(d) + C7 kabul 1 (7 gun) ve 6 (gecici hata, iki sekme)' },
  { ad: 'oturum-kusagi', grup: 'arayuz', dosya: 'arayuz/oturum-kusagi.test.mjs', aciklama: 'M538: cikis/hesap silme aninda kusak ilerler; eski oturumun gec yaniti diske/gunluge yazmaz (D8 yarisi)' },
  { ad: 'takip-istekleri-kusak', grup: 'arayuz', dosya: 'arayuz/takip-istekleri-kusak.test.mjs', aciklama: 'M725: gelen takip istekleri oturum kusagiyla etiketli; hesap degisince eskisi gorunmez, token yenilemesi listeyi bosaltmaz' },
  { ad: 'emniyet-turu', grup: 'arayuz', dosya: 'arayuz/emniyet-turu.test.mjs', aciklama: 'M725: Trakt emniyet turu ilerleme tazelemesini cagirir, kilit is bitince (basari/hata) acilir, eski oturum yeni kilide dokunmaz' },
  { ad: 'kisa-link', grup: 'arayuz', dosya: 'arayuz/kisa-link.test.mjs', aciklama: 'M522/Faz 6: kaymaktv.com/u/<KaymakNo> rota, paylasim, App Links' },
  { ad: 'hesap-sec', grup: 'arayuz', dosya: 'arayuz/hesap-sec.test.mjs', aciklama: 'M520/Faz 5: giris yontemleri, baglama niyeti, Hesap Sec + kaydirarak onay' },
  { ad: 'profil-kimlik', grup: 'arayuz', dosya: 'arayuz/profil-kimligi.test.mjs', aciklama: 'M519/PROFIL-AD-01: ad ve aciklama yalniz bizden, Trakt adi yalniz Ayarlarda' },
  { ad: 'cikis', grup: 'arayuz', dosya: 'arayuz/cikis-denetimi.test.mjs', aciklama: 'D8: cikista 3 telemetri anahtari ve surum kapisi kaydi kalir, kuyruk uyarisi' },
  { ad: 'yeni-hesap', grup: 'arayuz', dosya: 'arayuz/yeni-hesap-birak.test.mjs', aciklama: 'M515/Faz 4b: isim ekraninda Zaten hesabin var mi linki (Google acik + sunucu karari)' },
  { ad: 'dizi-sira', grup: 'arayuz', dosya: 'arayuz/dizi-sayfa-sirasi.test.mjs', aciklama: 'M587/DIZI-SAYFA-01: mobilde oyuncular, sezon, inceleme, fragman; web sirasi ayni' },
  { ad: 'push-kayit', grup: 'arayuz', dosya: 'arayuz/push-kayit.test.mjs', aciklama: 'M466: push kaydi tekrarlanamaz (Discord 429 koku)' },
  { ad: 'sezon-akis', grup: 'arayuz', dosya: 'arayuz/sezon-akis.test.mjs', aciklama: 'M467: her isaretleme yolu akisa tek temsilci olay' },
  { ad: 'aktivite-tazeleme', grup: 'arayuz', dosya: 'arayuz/aktivite-tazeleme.test.mjs', aciklama: 'M468/A1: silme sonrasi acik aktivite listesi tazelenir' },
  { ad: 'benim-profilim', grup: 'arayuz', dosya: 'arayuz/benim-profilim.test.mjs', aciklama: 'M544: kendi profilim tek store (disk aninda, tek ucus)' },
  { ad: 'supabase-yedekli-okuma', grup: 'arayuz', dosya: 'arayuz/supabase-yedekli-okuma.test.mjs', aciklama: 'M574: supabase-js okumasinda yedek istek + toplam sinir, gercek postgrest ile; kimlik/engel tek ucus' },
  { ad: 'akis-disk', grup: 'arayuz', dosya: 'arayuz/akis-disk.test.mjs', aciklama: 'M472/B-2: akis son kopyadan aninda acilir, hesap anahtarli' },
  { ad: 'akis-dil', grup: 'arayuz', dosya: 'arayuz/akis-dil.test.mjs', aciklama: 'A-3/C0: akis sistem metinleri ceviride, tekil/cogul zaman' },
  { ad: 'dil-kaydi', grup: 'arayuz', dosya: 'arayuz/dil-kaydi.test.mjs', aciklama: 'BASLIK Adim 0: dil kaydi tek kaynak, bilinmeyen dil varsayilana (Turkceye degil), sahte Almanca, iki secenekli dal yok' },
  { ad: 'arayuz/gorunen-baslik', grup: 'arayuz', dosya: 'arayuz/gorunen-baslik.test.mjs', aciklama: 'BASLIK: ekrandaki ad, buyuk harf, ikincil satir, ham ad denetimi' },
  { ad: 'arayuz/hiz-paketi', grup: 'arayuz', dosya: 'arayuz/hiz-paketi.test.mjs', aciklama: 'HIZ-02 B3 + C34: giris sirasi, takipci sayisi, hatali baglanti, server.js bolunmesi' },
  { ad: 'akis-dokunma', grup: 'arayuz', dosya: 'arayuz/akis-dokunma.test.mjs', aciklama: 'C1: kart ve maraton detay dokunuslari' },
  { ad: 'maraton-araligi', grup: 'arayuz', dosya: 'arayuz/maraton-araligi.test.mjs', aciklama: 'M728: maraton araligi bolum numarasindan (esit damga, sonda tekrar), ayni sezonda kopuksa bolum sayisi' },
  { ad: 'akis-detay', grup: 'arayuz', dosya: 'arayuz/akis-detay.test.mjs', aciklama: 'C2: yayin/sistem ayrimi, tam tarih, bolum kodu, detay baglantilari' },
  { ad: 'akis-yayin', grup: 'arayuz', dosya: 'arayuz/akis-yayin.test.mjs', aciklama: 'Gonderi yaniti, yorum sayaci ve goreceli tarih' },
  { ad: 'akis-duzenle', grup: 'arayuz', dosya: 'arayuz/akis-duzenle.test.mjs', aciklama: 'C3: kendi yayinini sil ve sistem detayindan puan duzenle' },
  { ad: 'akis-yorum', grup: 'arayuz', dosya: 'arayuz/akis-yorum.test.mjs', aciklama: 'C4: inceleme metnine dokun -> yapim sayfasinda o inceleme (kaydir + vurgula)' },
  { ad: 'akis-zaman', grup: 'arayuz', dosya: 'arayuz/akis-zaman.test.mjs', aciklama: 'C5: yerel gun ayraci etiketleri' },
  { ad: 'spoiler', grup: 'arayuz', dosya: 'arayuz/spoiler.test.mjs', aciklama: 'Satir ici spoiler, editor ve sizinti korumasi' },
  { ad: 'og', grup: 'sunucu', dosya: '../workers/og/test/og.test.mjs', aciklama: 'Paylasim etiketleri ve kullanici metni sizintisi' },
  { ad: 'akis-filtre', grup: 'arayuz', dosya: 'arayuz/akis-filtre.test.mjs', aciklama: 'v1.0.3: imzali imlec, iki sekme, oturum yalitimi ve kart donusumu' },
  { ad: 'ceviri', grup: 'arayuz', dosya: 'arayuz/ceviri.test.mjs', aciklama: 'DIL-01/03: her sistem t() anahtari TR+EN dosyalarinda var, TR/EN anahtar esitligi' },
  { ad: 'modal-geri', grup: 'arayuz', dosya: 'arayuz/modal-geri.test.mjs', aciklama: 'C7: her Modal Android geri tusuna yanit verir (onRequestClose)' },
  { ad: 'akis-realtime', grup: 'arayuz', dosya: 'arayuz/akis-realtime.test.mjs', aciklama: 'Iki INSERT aboneligi, misafir kapsami ve oturum kapanisi' },
  { ad: 'akis-iki-bolum', grup: 'arayuz', dosya: 'arayuz/akis-iki-bolum.test.mjs', aciklama: 'K-91: art arda iki bolum yalniz gosterimde tek kart; depo/disk ham, balon birlesik ilk sayfada, silme iki kimlik' },
  { ad: 'akis-iki-bolum-saglam', grup: 'arayuz', dosya: 'arayuz/akis-iki-bolum-saglam.test.mjs', aciklama: 'K-91 ekleri: 600 tohumlu rastgele liste, sunucu maratonuyla uyum, dar kural, etkilesimli kart, 6 sa siniri' },
  { ad: 'akis-gonderi-satir', grup: 'arayuz', dosya: 'arayuz/akis-gonderi-satir.test.mjs', aciklama: 'K-91: akis gonderisi 4 satiri gecince de kesilir (inceleme karti kuraliyla ayni)' },
  { ad: 'inceleme-yayin-metni', grup: 'arayuz', dosya: 'arayuz/inceleme-yayin-metni.test.mjs', aciklama: 'K-91: inceleme penceresi "yapimin sayfasinda yayinlanir" (TR, EN, yedek)' },
  { ad: 'akis-balon', grup: 'arayuz', dosya: 'arayuz/akis-balon.test.mjs', aciklama: 'AKIS-BALON: balon yalniz gercekten yeni kartta; sessiz bakis karari, zamanlama, atma ve sessiz hata' },
  { ad: 'akis-kisa', grup: 'arayuz', dosya: 'arayuz/akis-kisa.test.mjs', aciklama: 'K-94: tek sayfalik akis kisalinca silinen kart duser; cok sayfalida sonraki sayfa eksildi sayilmaz; yalniz eksilme balon acmaz' },
  { ad: 'akis-balon-denetim', grup: 'arayuz', dosya: 'arayuz/akis-balon-denetim.test.mjs', aciklama: 'AKIS-BALON denetim: en ustte sekme basina; atilan bakis isareti geri koyar, hata/yenileme/oturum koymaz' },
  { ad: 'aciklama-dili', grup: 'arayuz', dosya: 'arayuz/aciklama-dili.test.mjs', aciklama: 'K-63/4: dizi/film detay aciklamasi uygulama dilinde, yoksa Ingilizce; ayni TMDB yaniti, ek istek yok' },
  { ad: 'emniyet-bayrak', grup: 'arayuz', dosya: 'arayuz/emniyet-bayrak.test.mjs', aciklama: 'FILM-YUKLENIYOR-ACIK-KALMA: emniyet turu catch yolunda isMoviesLoading kapanir, bos Filmler iskelette kalmaz' },
  { ad: 'film-iskelet', grup: 'arayuz', dosya: 'arayuz/film-iskelet.test.mjs', aciklama: 'HIZ-PAKETI A: Filmler kayitli veriden hemen; iskelet sekme basina ve yalniz liste bosken, K1-K3, emniyet turu' },
  { ad: 'akis-balon-ag', grup: 'arayuz', dosya: 'arayuz/akis-balon-ag.test.mjs', aciklama: 'AKIS-BALON 8a/8b: gercek supabase-js + sinirliFetch ile bakis basina tek istek, ilk sayfa, seri tavani' },
  { ad: 'supabase-belge', grup: 'arayuz', dosya: 'arayuz/supabase-belge.test.mjs', aciklama: 'K-50 istemci: yenileme dusunce gecerli belge korunur, bitis cihaz saatinden bagimsiz, geri cekilme, Realtime CLOSED yeniden abonelik' },
  { ad: 'aktif-siralama', grup: 'arayuz', dosya: 'arayuz/aktif-siralama.test.mjs', aciklama: '2.6.8 SIRA-01: Aktif\'te once hazir olanlar, sonra son hareket (izleme / yayin)' },
  { ad: 'sezon-isaretle', grup: 'arayuz', dosya: 'arayuz/sezon-isaretle.test.mjs', aciklama: '2.6.8 SEZON-01/02: sezon dugmesi onceki sezonlar / yalniz bu sezon, isaretleme onayi kirmizi degil' },
  { ad: 'orta-menu', grup: 'arayuz', dosya: 'arayuz/orta-menu.test.mjs', aciklama: '2.6.8 MENU-01: secim/eylem menuleri ortada (OrtaPencere), alttan kayan yalniz izinli icerik sayfalari' },
  { ad: 'play-indir', grup: 'arayuz', dosya: 'arayuz/play-indirme.test.mjs', aciklama: 'PLAY-INDIR-01: Play baglantisi, QR hedefi, eski dagitim yolunun temizligi ve TR/EN metinleri' },
  { ad: 'indir-yonlendir', grup: 'arayuz', dosya: 'arayuz/indir-yonlendir.test.mjs', aciklama: 'QR kodundan cihaza gore yonlendirme' },
  { ad: 'bitis', grup: 'arayuz', dosya: 'arayuz/bitis-ani.test.mjs', aciklama: '2.6.8 KUTLAMA-01 + BITIS-01: duyurulmus bolum varken bitis yok; kart yerinde mavi «bitti», pencere/konfeti yok' },
  { ad: 'bolum-seridi', grup: 'arayuz', dosya: 'arayuz/bolum-seridi.test.mjs', aciklama: 'Bolum isaretleme alt seridi: kalan sayisi, cift dokunus, kayit dusmesi, bitis ani, kart / hesap degisimi' },
  { ad: 'kart-yeri', grup: 'arayuz', dosya: 'arayuz/kart-yeri.test.mjs', aciklama: 'Takip karti: serit acikken liste oynamaz, sonra kart gorunur bicimde yukari kayar (telefon + web)' },
  { ad: 'masaustu-web', grup: 'arayuz', dosya: 'arayuz/masaustu-web.test.mjs', aciklama: 'WEB-ARAYUZ-1: ust cubuk, Diziler ve Filmler (1024 ve ustu); isaretleme, hata/bos/misafir, sekme gecisi' },
  { ad: 'ara-verilenler', grup: 'arayuz', dosya: 'arayuz/ara-verilenler.test.mjs', aciklama: '2.6.5 madde 7: yeni cikan bolumu olan dizi Ara Verilenler\'e dusmez' },
  { ad: 'filtre-guncel', grup: 'arayuz', dosya: 'arayuz/filtre-guncel.test.mjs', aciklama: 'Dizi kutuphanesinde Guncel ve Bitirilenler, Google katalog tamamlama, sira ve rozet' },
  { ad: 'app-links', grup: 'arayuz', dosya: 'arayuz/app-links.test.mjs', aciklama: '2.6.5 madde 6: assetlinks.json + intentFilters paylasim yollarini kapsar' },
  { ad: 'oyuncu-penceresi', grup: 'arayuz', dosya: 'arayuz/oyuncu-penceresi.test.mjs', aciklama: '2.6.5 madde 9: oyuncu bilgisi uygulama ici pencere (TMDB, atif, geri tusu)' },
  { ad: 'trakt-cihaz', grup: 'arayuz', dosya: 'arayuz/trakt-cihaz.test.mjs', aciklama: 'M620: Trakt cihaz kodu girisi (bekleyen oturum, yoklama, Worker siniflari, temizlik)' },
  { ad: 'oauth-state', grup: 'arayuz', dosya: 'arayuz/oauth-state.test.mjs', aciklama: 'S7 (M499): Trakt OAuth donusunde state dogrulamasi, tek kullanimlik' },
  { ad: 'google-giris', grup: 'arayuz', dosya: 'arayuz/google-giris.test.mjs', aciklama: 'M501: Google giris dugmesi giris ekraninda, gizli kapi (G1) kalkti' },
  { ad: 'giris-misafir', grup: 'arayuz', dosya: 'arayuz/giris-misafir.test.mjs', aciklama: 'F3: misafir ekleme penceresi yalniz giris yolunu acar; onay kutusunun hedefi, yazisi ve baglantilari' },
  { ad: 'giris-kilidi', grup: 'arayuz', dosya: 'arayuz/giris-kilidi.test.mjs', aciklama: 'GIRIS-KILIT-01: kartin hesabi Trakt donusunde denetlenir, uyusmazlikta oturum acilmaz' },
  { ad: 'eski-anahtar-401', grup: 'arayuz', dosya: 'arayuz/eski-anahtar-401.test.mjs', aciklama: 'K-92: eski Trakt anahtarinda tek yenileme, istek basina en cok bir tekrar, dongu yok (istek sayisiyla)' },
  { ad: 'trakt-oturumu', grup: 'arayuz', dosya: 'arayuz/trakt-oturumu.test.mjs', aciklama: 'Trakt kasasi Faz 3: tek yenileme yolu, gecici hata cikisa atmaz, eski cihaz tasimasi' },
  { ad: 'trakt-kopru', grup: 'arayuz', dosya: 'sunucu/trakt-kopru.test.js', aciklama: 'Worker Trakt oturum cagrilari Pi koprusunden: sir, dar girdi, zarf, log temizligi' },
  { ad: 'trakt-kopru-oku', grup: 'sunucu', dosya: 'sunucu/trakt-kopru-oku.test.js', aciklama: 'v1.0.4 C3: 1015 alan okuma; SSRF, sifir kayit, zaman asimi, kova (gercek server.js, ag yok)' },
  { ad: 'supabase-isitma', grup: 'arayuz', dosya: 'sunucu/supabase-isitma.test.js', aciklama: 'HIZ-02: 4 dk kucuk okuma, iki yol, sir ayrimi, sayac, log temizligi' },
  // GNL-SERVER tasimasi (kaymakchat 001 D1-D8): varsayilanlar Pi'nin bugunku davranisi.
  { ad: 'gece-isleri', grup: 'sunucu', dosya: 'sunucu/gece-isleri.test.js', aciklama: 'Tasima D1: GECE_ISLERI yalniz tam 0 kapatir, bes zamanlayici tek kapidan, saglik bayragi' },
  { ad: 'dinleme', grup: 'sunucu', dosya: 'sunucu/dinleme.test.js', aciklama: 'Tasima D2: HOST yoksa tum arayuzler, HOST=127.0.0.1 gercek baglanma, CF-Connecting-IP korunur' },
  { ad: 'web-yerel', grup: 'sunucu', dosya: 'sunucu/web-yerel.test.js', aciklama: 'Tasima D5: web-yerel.sh varsayilan GNL-SERVER/kaymaktv, KAYMAK_PI ile eski Pi duzeni, KURU kip' },
  { ad: 'yayinla', grup: 'sunucu', dosya: 'sunucu/yayinla.test.js', aciklama: 'Tasima D7: yayin betigi (npm ci -> her zaman yeniden baslat, derleme duserse dist yerinde) + derleme-env' },
  { ad: 'birim-dosyasi', grup: 'sunucu', dosya: 'sunucu/birim-dosyasi.test.js', aciklama: 'Tasima D6/D8: kaymaktv.service sunucu duzeni + kodda Pi yolu/adresi kalmadi' },
  // imza/: Android derleme ayarlari (prebuild plugin'leri)
  { ad: 'gradle-yama', grup: 'imza', dosya: 'imza/gradle-yama.test.js', aciklama: 'withReleaseSigning: release imzasi, debug dokunulmaz, idempotent' },
  { ad: 'ozellik-beyani', grup: 'imza', dosya: 'imza/ozellik-beyani.test.js', aciklama: 'withOptionalFeatures: screen.portrait + wifi required=false, tek kez, izin/yonelim dokunulmaz (Play 1.0.1 reddi)' },
  { ad: 'koyu-baslangic', grup: 'imza', dosya: 'imza/koyu-baslangic.test.js', aciklama: 'withDarkFromStart: koyu tema ekran kurulmadan verilir (acik temali telefonda tuslarin arkasi beyaz kalmaz)' },
  { ad: 'kaymak-no', grup: 'arayuz', dosya: 'arayuz/kaymak-no.test.mjs', aciklama: 'Kimlik Faz 2 (066): KaymakNo #48291735 gorunumu, profil + arama baglantisi' },
  { ad: 'ad-onayi', grup: 'arayuz', dosya: 'arayuz/ad-onayi.test.mjs', aciklama: 'M492 + 1.0.1 Dal 1: isim ekrani (gorunen ad zorunlu, @kullanici_adi onerisi 300 ms, tek PATCH) + istatistik suresi' },
  { ad: 'izleme-sayisi', grup: 'arayuz', dosya: 'arayuz/izleme-sayisi.test.mjs', aciklama: '1.0.1 Dal 4: izleme sayisi/2x, iyimser tekrar damgaya bagli, son izlemeyi geri al, sure + tekrar ozeti, aylik grafik' },
  { ad: 'onay-kutusu', grup: 'arayuz', dosya: 'arayuz/onay-kutusu.test.mjs', aciklama: 'GORSEL-01: onay/bilgi kutulari koyu ConfirmHost, dogrudan Alert.alert yasak, kuyruk' },
  { ad: 'otomatik', grup: 'arayuz', dosya: 'arayuz/otomatik-aktarim.test.mjs', aciklama: 'C33: kirilmaz otomatik Trakt aktarimi (motor + kaynak denetimi)' },
];

const filtreler = process.argv.slice(2);
const eslesir = (t, filtre) => t.ad.includes(filtre) || t.grup === filtre || t.dosya.includes(filtre);
const calisacak = filtreler.length
  ? TAKIMLAR.filter((t) => filtreler.some((filtre) => eslesir(t, filtre)))
  : TAKIMLAR;

const bilinmeyen = filtreler.filter((filtre) => !TAKIMLAR.some((t) => eslesir(t, filtre)));
if (bilinmeyen.length) {
  console.error(`Bilinmeyen takim/grup: "${bilinmeyen.join('", "')}"`);
  console.error('Takimlar: ' + TAKIMLAR.map((t) => t.ad).join(', '));
  console.error('Gruplar:  ' + [...new Set(TAKIMLAR.map((t) => t.grup))].join(', '));
  process.exit(2);
}

const basladi = Date.now();
const sonuclar = [];

for (const takim of calisacak) {
  const r = spawnSync(process.execPath, ['--no-warnings', path.join(__dirname, takim.dosya)], { stdio: 'inherit' });
  sonuclar.push({ ...takim, kod: r.status });
}

const basarisiz = sonuclar.filter((s) => s.kod !== 0);

console.log('\n' + '='.repeat(66));
console.log(`TEST OZETI (${((Date.now() - basladi) / 1000).toFixed(1)} sn)`);
console.log('='.repeat(66));
for (const s of sonuclar) {
  console.log(`  ${s.kod === 0 ? '[GECTI]' : '[KALDI]'}  ${(s.grup + '/' + s.ad).padEnd(20)} ${s.aciklama}`);
}
console.log('='.repeat(66));

if (basarisiz.length) {
  console.log(`\n${basarisiz.length} takim BASARISIZ. Yukaridaki "KALANLAR" listelerine bak.\n`);
  process.exit(1);
}
console.log('\nTum takimlar gecti.\n');
