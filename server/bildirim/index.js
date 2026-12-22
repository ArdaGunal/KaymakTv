const { DAKIKA, motorKapilari, UYARI_SOGUMA_TURU, UYARI_SON_TAMAM_MS } = require('./ayar');
const { workerIstemcisi, geciciWorkerHatasi } = require('./worker');
const { arsivTakvimi, takvimiDogrula } = require('./depo');
const { sablonHavuzu } = require('./sablon');
const { filmTurleriniKur, planTuru } = require('./planTuru');
const { gonderimTuru } = require('./gonderici');
const { motorDurumuAc } = require('./durum');
const { sogumaKur } = require('./soguma');
const { yeniOkumaOlcumu } = require('./planOkuma');

let motor = null;
// Ölçüm alanları «boş tur» kararına girmez: boş aday sayfası da sayfa=1 üretir.
const OLCUM_ALANLARI = new Set(['sayfa', 'takvim_belirsiz', 'takvim_belirsiz_gecmis']);
const turBos = (sayac) => Object.entries(sayac).every(([alan, deger]) => OLCUM_ALANLARI.has(alan) || typeof deger !== 'number' || deger === 0);
const YENIDEN_DENEME_MS = 30_000;
const sirVar = (sir) => typeof sir === 'string' && sir.length >= 32;

function motoruBaslat({
  ortam = process.env, gunluk = console, saat = Date.now, istemci = workerIstemcisi,
  takvimOku = arsivTakvimi, durumAc = motorDurumuAc, aralik = setInterval, ilk = setImmediate, aralikSil = clearInterval,
  zamanAsimi = setTimeout, zamanAsimiSil = clearTimeout,
} = {}) {
  const kapilar = motorKapilari(ortam);
  if (!kapilar.planla) return null;
  if (motor) return motor;
  let workerUrl;
  try {
    const url = new URL(ortam.EXPO_PUBLIC_KAYMAK_WORKER_URL);
    if (url.protocol === 'https:' && !url.username && !url.password) workerUrl = url.origin;
  } catch { /* Eksik URL ile çağrı yapılmaz. */ }
  if (!workerUrl || !sirVar(ortam.MOTOR_SIR)) {
    gunluk.warn('[Bildirim] Worker adresi veya MOTOR_SIR eksik, motor kapalı.');
    return null;
  }
  const gonder = kapilar.gonder && sirVar(ortam.ICPUSH_SIR);
  if (kapilar.gonder && !gonder) gunluk.warn('[Bildirim] ICPUSH_SIR eksik, yalnız planlama açık.');
  const worker = istemci({ workerUrl, motorSir: ortam.MOTOR_SIR, pushSir: ortam.ICPUSH_SIR, saat });
  let tmdbCek;
  if (ortam.TMDB_API_KEY) {
    const { createTmdbFetcher } = require('../lazyfetch/providers/tmdb');
    const { radarCek } = require('../radar/akis');
    const fetcher = createTmdbFetcher(ortam.TMDB_API_KEY);
    tmdbCek = (id, dur) => radarCek('tmdb', fetcher, `/movie/${id}/release_dates`, {}, () => {
      if (dur()) throw new Error('motor_duruyor');
    });
  }
  const filmTurleriniCoz = filmTurleriniKur(tmdbCek, saat);
  const sablonlar = sablonHavuzu(async () => (await worker.sablonlar()).satirlar, saat);
  // atlanan: uçuş sürerken gelen ve başlamayan tetik (çakışma atlaması); tur satırında okunup sıfırlanır.
  const durum = { zamanlayicilar: [], ucuslar: new Map(), atlanan: {}, duruyor: false, aralikSil, yenidenDenemeyiSil };
  // Plan turu açık kalma (MOTOR_AC_KALMA_COZUM §1, §4): soğuma haritası ve kimliksiz durum motorla yaşar.
  durum.soguma = sogumaKur();
  durum.planla = { son_sonuc: null, art_arda_hata: 0, ertelenen: 0, son_tamam_an: null, toplam_son: 0, uyari: [] };
  const motorBasi = saat();
  let yenidenDeneme = null;
  motor = durum;

  function yenidenDenemeyiSil() {
    if (yenidenDeneme === null) return;
    zamanAsimiSil(yenidenDeneme);
    yenidenDeneme = null;
  }

  // 104b §3.11 (K-66/K-67): her başlayan tur için tek ölçüm satırı; yalnız toplam sayılar, kimlik yok.
  function turSatiri(ad, basladi, deneme, { sonuc, sayac, olcum: tur$olcum }) {
    const atlanan = durum.atlanan[ad] ?? 0;
    durum.atlanan[ad] = 0;
    const sayi = (alan) => (Number.isInteger(sayac?.[alan]) ? sayac[alan] : 0);
    const olcum = ad === 'gonder'
      ? ` sayfa=${sayi('sayfa')} takvim_belirsiz=${sayi('takvim_belirsiz')} takvim_belirsiz_gecmis=${sayi('takvim_belirsiz_gecmis')}`
      : planlaOlcumu(tur$olcum);
    gunluk.log(`[Bildirim] tur ad=${ad} bas=${new Date(basladi).toISOString()} sure=${saat() - basladi} sonuc=${sonuc}`
      + ` atlanan=${atlanan}${olcum} ic_hata=${sayi('hata')} deneme=${deneme}`);
  }

  function planlaOlcumu(o) {
    const s = (alan) => (Number.isInteger(o?.[alan]) ? o[alan] : 0);
    return ` islenen=${s('islenen')} ertelenen=${s('ertelenen')} soguma=${durum.soguma.boyut()} tek_okuma=${s('tek_okuma')}`
      + ` tek_okuma_dusme=${s('tek_okuma_dusme')} tek_okuma_butce=${s('tek_okuma_butce')}`
      + ` tek_okuma_ms_encok=${s('tek_okuma_ms_encok')} toplam_son=${durum.planla.toplam_son}`;
  }

  // §4 uyarıları: yalnız günlük satırı ve sağlık alanı (kullanıcı kararı 2026-12-22); kimlik yok, sayı var.
  function planlaIzle({ sonuc, sayac, olcum }) {
    if (!['tamam', 'bos', 'hata'].includes(sonuc)) return;
    const p = durum.planla;
    p.son_sonuc = sonuc;
    p.ertelenen = olcum.ertelenen;
    if (sonuc === 'hata') {
      p.art_arda_hata++;
    } else {
      p.art_arda_hata = 0;
      p.son_tamam_an = saat();
      p.toplam_son = Number.isInteger(sayac?.kullanici) ? sayac.kullanici : 0;
    }
    const uyari = {
      art_arda_hata: p.art_arda_hata >= 2 ? p.art_arda_hata : 0,
      tek_okuma_dusme: olcum.tek_okuma_dusme,
      tek_okuma_butce: olcum.tek_okuma_butce,
      kalici_soguma: durum.soguma.kalici(UYARI_SOGUMA_TURU),
      son_tamam_dk: saat() - (p.son_tamam_an ?? motorBasi) > UYARI_SON_TAMAM_MS
        ? Math.floor((saat() - (p.son_tamam_an ?? motorBasi)) / DAKIKA) : 0,
    };
    const acik = Object.entries(uyari).filter(([, deger]) => deger > 0);
    p.uyari = acik.map(([alan]) => alan);
    if (acik.length) gunluk.warn(`[Bildirim] UYARI planla ${acik.map(([alan, deger]) => `${alan}=${deger}`).join(' ')}`);
  }

  function kur(ad, ms, tur) {
    const planlama = ad === 'planla';
    const dur = () => {
      const kapilar = motorKapilari(ortam);
      if (durum.duruyor || !kapilar.planla) yenidenDenemeyiSil();
      return durum.duruyor || !kapilar[ad];
    };
    function calis(deneme) {
      if (dur()) return durum.ucuslar.get(ad);
      if (durum.ucuslar.has(ad)) {
        durum.atlanan[ad] = (durum.atlanan[ad] ?? 0) + 1;
        return durum.ucuslar.get(ad);
      }
      if (planlama && yenidenDeneme !== null) return;
      const basladi = saat();
      const tur$ = { sonuc: 'tamam', sayac: null, olcum: { islenen: 0, ertelenen: 0, ...yeniOkumaOlcumu() } };
      const ucus = Promise.resolve().then(() => {
        if (dur()) { tur$.sonuc = 'durdu'; return null; }
        durum.kilit ??= durumAc(ortam, saat());
        if (!durum.kilit) { tur$.sonuc = 'kilitsiz'; return null; }
        return tur({ dur, worker, saat, motorBaslangic: durum.kilit.baslangic, olcum: tur$.olcum });
      }).then((sonuc) => {
        if (sonuc) {
          tur$.sayac = sonuc;
          tur$.sonuc = dur() ? 'durdu' : turBos(sonuc) ? 'bos' : 'tamam';
        }
        if (sonuc && !dur() && (ad === 'planla' || sonuc.istek || sonuc.iptal || sonuc.hata)) {
          gunluk.log(`[Bildirim] ${ad} ${JSON.stringify(sonuc)}`);
        }
      }).catch((hata) => {
        tur$.sonuc = 'hata';
        // Kısmi toplamlar (ör. 2. sayfada hata): kimliksiz sayaç kopyası; yoksa satır sıfır yazar.
        if (hata?.kismiSayac && typeof hata.kismiSayac === 'object') tur$.sayac = hata.kismiSayac;
        const kod = Number.isInteger(hata?.status) ? `http_${hata.status}` : hata?.ag ??
          (hata?.message === 'worker_sayfa' ? 'worker_sayfa' : 'tur_hatasi');
        const nedenKodu = hata?.cause?.code ?? hata?.code;
        const neden = typeof nedenKodu === 'string' && /^[A-Z0-9_]{2,40}$/.test(nedenKodu) ? nedenKodu : '-';
        gunluk.warn(`[Bildirim] ${ad} ${kod} uc=${hata?.uc ?? '-'} sure=${hata?.sure ?? saat() - basladi} deneme=${deneme} neden=${neden}`);
        // Gönderim çift push riski nedeniyle yalnız kendi periyodunda çalışır.
        if (planlama && deneme === 1 && geciciWorkerHatasi(hata) && !dur()) {
          yenidenDeneme = zamanAsimi(() => {
            yenidenDeneme = null;
            return calis(2);
          }, YENIDEN_DENEME_MS);
          yenidenDeneme?.unref?.();
        }
      }).finally(() => {
        durum.ucuslar.delete(ad);
        if (planlama) planlaIzle(tur$);
        turSatiri(ad, basladi, deneme, tur$);
      });
      durum.ucuslar.set(ad, ucus);
      return ucus;
    }
    const normalTur = () => calis(1);
    const zamanlayici = aralik(normalTur, ms);
    durum.zamanlayicilar.push(zamanlayici);
    zamanlayici?.unref?.();
    ilk(normalTur)?.unref?.();
    return normalTur;
  }

  const planla = kur('planla', 15 * DAKIKA, (baglam) => planTuru({
    ...baglam, arsivTakvimi: takvimOku, filmTurleriniCoz, soguma: durum.soguma,
  }));
  if (gonder) kur('gonder', DAKIKA, async (baglam) => {
    const sonuc = await gonderimTuru({
      ...baglam, takvimiDogrula: (uyeler) => takvimiDogrula(uyeler, takvimOku), sablonlar,
    });
    if (sonuc.yenidenPlanla && !baglam.dur()) ilk(planla)?.unref?.();
    return sonuc;
  });
  return motor;
}

async function motoruDurdur() {
  if (!motor) return;
  const durum = motor;
  durum.duruyor = true;
  durum.yenidenDenemeyiSil();
  for (const zamanlayici of durum.zamanlayicilar) durum.aralikSil(zamanlayici);
  await Promise.allSettled(durum.ucuslar.values());
  if (motor === durum) {
    durum.kilit?.kapat();
    motor = null;
  }
}

/**
 * Sağlık ucu için plan turu durumu; motor kapalıysa null. /api/health herkese açık ve girişsiz olduğundan
 * kullanıcı sayısı vermez: toplam yalnız tur satırında (sunucu günlüğü), ertelenen ve soğuma var/yok.
 */
function motorSagligi() {
  if (!motor?.planla) return null;
  const p = motor.planla;
  return {
    son_sonuc: p.son_sonuc, art_arda_hata: p.art_arda_hata, ertelenen: p.ertelenen > 0, soguma: motor.soguma.boyut() > 0,
    son_tamam_an: p.son_tamam_an === null ? null : new Date(p.son_tamam_an).toISOString(), uyari: [...p.uyari],
  };
}

module.exports = { motoruBaslat, motoruDurdur, motorSagligi };
